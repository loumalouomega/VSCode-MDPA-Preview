//! VTK XML writers (`.vtu` UnstructuredGrid / `.vtp` PolyData, roadmap item 87,
//! XML-writer phase).
//!
//! Mirrors `src/parser/writers/vtkXmlWriter.ts` byte for byte: inline-ASCII
//! DataArrays, the polyhedra fold-back (`foldPolyhedra` in polyhedralLayout.ts)
//! for VTU, apex-node pruning, and the VTP section routing by cell category.
//! The cell layout is the legacy writer's shared `build_layout`.

use crate::fxhash::FxHashMap;
use crate::num_fmt::push_num;
use crate::vtk_writer::{build_layout, CellLayout, FieldDataIn, FieldMeta, LaidOutCell, BlockData, BlockMeta};

#[derive(Debug, Clone)]
pub struct PolyhedraArrays {
    pub count: usize,
    pub nodes: Vec<i32>,
    pub face_offsets: Vec<i32>,
    pub cell_offsets: Vec<i32>,
    pub child_offsets: Vec<i32>,
    pub child_ids: Vec<i32>,
    pub apex_node_ids: Vec<i32>,
}

#[derive(Debug, Clone)]
pub struct XmlFieldMeta {
    pub name: String,
    pub kind: String,
    pub components: usize,
    /// `kratosNumericType` value ("float" | "integer" | "unknown"), or None.
    pub numeric_type: Option<String>,
}

pub struct VtkXmlWriter {
    pub node_count: usize,
    pub blocks_meta: Vec<BlockMeta>,
    pub fields_meta: Vec<XmlFieldMeta>,
    pub node_ids: Vec<i32>,
    pub coords: Vec<f32>,
    pub blocks: Vec<BlockData>,
    pub fields: Vec<FieldDataIn>,
    pub polyhedra: Option<PolyhedraArrays>,
}

const VTK_TETRA: u32 = 10;
const VTK_POLYHEDRON: u32 = 42;

fn num_string(x: f64) -> String {
    let mut out: Vec<u8> = Vec::new();
    push_num(&mut out, x);
    String::from_utf8(out).unwrap()
}

fn escape_name(name: &str) -> String {
    name.replace('&', "&amp;")
        .replace('<', "&lt;")
        .replace('>', "&gt;")
        .replace('"', "&quot;")
}

fn data_array(
    lines: &mut Vec<String>,
    name: Option<&str>,
    ty: &str,
    values: &[f64],
    comps: usize,
    indent: &str,
    numeric_type: Option<&str>,
) {
    let mut attrs = String::new();
    attrs.push_str(&format!("type=\"{}\"", ty));
    if let Some(nt) = numeric_type {
        attrs.push_str(&format!(" kratosNumericType=\"{}\"", nt));
    }
    if let Some(n) = name {
        attrs.push_str(&format!(" Name=\"{}\"", escape_name(n)));
    }
    if comps > 1 {
        attrs.push_str(&format!(" NumberOfComponents=\"{}\"", comps));
    }
    attrs.push_str(" format=\"ascii\"");
    lines.push(format!("{}<DataArray {}>", indent, attrs));
    let nums: Vec<String> = values.iter().map(|&v| num_string(v)).collect();
    lines.push(format!("{}  {}", indent, nums.join(" ")));
    lines.push(format!("{}</DataArray>", indent));
}

/// Keeps the entries of a per-node array whose node is not dropped (`keep`).
fn keep_nodes(values: &[f64], comps: usize, keep: Option<&[u8]>) -> Vec<f64> {
    match keep {
        None => values.to_vec(),
        Some(keep) => {
            let mut out: Vec<f64> = Vec::new();
            for (i, &k) in keep.iter().enumerate() {
                if k != 0 {
                    out.extend_from_slice(&values[i * comps..(i + 1) * comps]);
                }
            }
            out
        }
    }
}

fn point_field_array(
    field_idx: usize,
    fields: &[FieldDataIn],
    id_to_index: &FxHashMap<i32, usize>,
    node_count: usize,
    comp: usize,
) -> Vec<f64> {
    let mut out = vec![0.0f64; node_count * comp];
    let data = &fields[field_idx];
    for (rec, id) in data.ids.iter().enumerate() {
        let Some(&idx) = id_to_index.get(id) else { continue };
        for k in 0..comp {
            out[idx * comp + k] = data.values[rec * comp + k];
        }
    }
    out
}

fn cell_field_array(
    field_idx: usize,
    fields: &[FieldDataIn],
    kind: &str,
    layout: &CellLayout,
    comp: usize,
) -> Vec<f64> {
    let mut out = vec![0.0f64; layout.cells.len() * comp];
    let data = &fields[field_idx];
    let map = if kind == "Conditional" {
        &layout.condition_to_cell
    } else {
        &layout.element_to_cell
    };
    for (rec, id) in data.ids.iter().enumerate() {
        let Some(&cell) = map.get(id) else { continue };
        for k in 0..comp {
            out[cell * comp + k] = data.values[rec * comp + k];
        }
    }
    out
}

impl VtkXmlWriter {
    fn points_block(&self, indent: &str, keep: Option<&[u8]>) -> Vec<String> {
        let coords: Vec<f64> = self.coords.iter().map(|&v| v as f64).collect();
        let kept = keep_nodes(&coords, 3, keep);
        let mut lines = vec![format!("{}<Points>", indent)];
        data_array(&mut lines, None, "Float32", &kept, 3, &format!("{}  ", indent), None);
        lines.push(format!("{}</Points>", indent));
        lines
    }

    fn point_data_block(&self, layout: &CellLayout, indent: &str, keep: Option<&[u8]>) -> Vec<String> {
        let nodal: Vec<usize> = (0..self.fields_meta.len())
            .filter(|&i| self.fields_meta[i].kind == "Nodal")
            .collect();
        if nodal.is_empty() || self.node_count == 0 {
            return Vec::new();
        }
        let mut lines = vec![format!("{}<PointData>", indent)];
        for fi in nodal {
            let meta = &self.fields_meta[fi];
            let arr = point_field_array(fi, &self.fields, &layout.id_to_index, self.node_count, meta.components);
            let kept = keep_nodes(&arr, meta.components, keep);
            data_array(
                &mut lines,
                Some(&meta.name),
                if meta.numeric_type.as_deref() == Some("integer") { "Int64" } else { "Float64" },
                &kept,
                meta.components,
                &format!("{}  ", indent),
                meta.numeric_type.as_deref(),
            );
        }
        lines.push(format!("{}</PointData>", indent));
        lines
    }

    fn cell_data_block(&self, layout: &CellLayout, indent: &str) -> Vec<String> {
        let cell_fields: Vec<usize> = (0..self.fields_meta.len())
            .filter(|&i| self.fields_meta[i].kind != "Nodal")
            .collect();
        if cell_fields.is_empty() || layout.cells.is_empty() {
            return Vec::new();
        }
        let mut lines = vec![format!("{}<CellData>", indent)];
        for fi in cell_fields {
            let meta = &self.fields_meta[fi];
            let arr = cell_field_array(fi, &self.fields, &meta.kind, layout, meta.components);
            data_array(
                &mut lines,
                Some(&meta.name),
                if meta.numeric_type.as_deref() == Some("integer") { "Int64" } else { "Float64" },
                &arr,
                meta.components,
                &format!("{}  ", indent),
                meta.numeric_type.as_deref(),
            );
        }
        lines.push(format!("{}</CellData>", indent));
        lines
    }

    /// Mirror of `foldPolyhedra` (polyhedralLayout.ts) on the shared layout.
    fn fold_polyhedra(&self, layout: CellLayout) -> (CellLayout, FxHashMap<usize, Vec<Vec<usize>>>, usize) {
        let Some(poly) = &self.polyhedra else {
            return (layout, FxHashMap::default(), 0usize);
        };
        if poly.count == 0 {
            return (layout, FxHashMap::default(), 0usize);
        }
        let id_to_index = &layout.id_to_index;
        let mut drop: Vec<bool> = vec![false; layout.cells.len()];
        let mut rep: FxHashMap<usize, Vec<Vec<usize>>> = FxHashMap::default();
        for p in 0..poly.count {
            let mut ok = poly.child_offsets[p + 1] > poly.child_offsets[p];
            let mut cells_of: Vec<usize> = Vec::new();
            for k in poly.child_offsets[p]..poly.child_offsets[p + 1] {
                if !ok {
                    break;
                }
                match layout.element_to_cell.get(&poly.child_ids[k as usize]) {
                    Some(&c) if layout.cells[c].ty == VTK_TETRA => cells_of.push(c),
                    _ => ok = false,
                }
            }
            let mut faces: Vec<Vec<usize>> = Vec::new();
            let mut f = poly.cell_offsets[p];
            while ok && f < poly.cell_offsets[p + 1] {
                let mut face: Vec<usize> = Vec::new();
                let mut face_ok = true;
                for k in poly.face_offsets[f as usize]..poly.face_offsets[(f + 1) as usize] {
                    match id_to_index.get(&poly.nodes[k as usize]) {
                        Some(&idx) => face.push(idx),
                        None => {
                            face_ok = false;
                            break;
                        }
                    }
                }
                if !face_ok {
                    ok = false;
                    break;
                }
                faces.push(face);
                f += 1;
            }
            if !ok || faces.len() < 4 {
                continue;
            }
            rep.insert(cells_of[0], faces);
            for &c in &cells_of[1..] {
                drop[c] = true;
            }
        }
        if rep.is_empty() {
            return (layout, FxHashMap::default(), 0usize);
        }
        let folded_count = rep.len();
        let mut old_to_new = vec![-1i32; layout.cells.len()];
        let mut cells: Vec<LaidOutCell> = Vec::new();
        let mut face_map: FxHashMap<usize, Vec<Vec<usize>>> = FxHashMap::default();
        for (i, cell) in layout.cells.iter().enumerate() {
            if drop[i] {
                continue;
            }
            old_to_new[i] = cells.len() as i32;
            match rep.get(&i) {
                Some(faces) => {
                    let mut unique: Vec<usize> = Vec::new();
                    let mut seen: Vec<usize> = Vec::new();
                    for face in faces {
                        for &n in face {
                            if !seen.contains(&n) {
                                seen.push(n);
                                unique.push(n);
                            }
                        }
                    }
                    face_map.insert(cells.len(), faces.clone());
                    cells.push(LaidOutCell { ty: VTK_POLYHEDRON, nodes: unique, kind: cell.kind, block_index: cell.block_index });
                }
                None => cells.push(cell.clone()),
            }
        }
        let remap = |m: &FxHashMap<i32, usize>| -> FxHashMap<i32, usize> {
            let mut out: FxHashMap<i32, usize> = FxHashMap::default();
            for (&id, &c) in m.iter() {
                if old_to_new[c] >= 0 {
                    out.insert(id, old_to_new[c] as usize);
                }
            }
            out
        };
        let folded_layout = CellLayout {
            cells,
            element_to_cell: remap(&layout.element_to_cell),
            condition_to_cell: remap(&layout.condition_to_cell),
            geometry_to_cell: remap(&layout.geometry_to_cell),
            id_to_index: layout.id_to_index.clone(),
        };
        (folded_layout, face_map, folded_count)
    }

    pub fn build_vtu(&self) -> String {
        let layout = build_layout(&self.node_ids, &self.blocks_meta, &self.blocks);
        let (layout, faces_map, folded) = self.fold_polyhedra(layout);

        // Apex pruning (mirror of writeVtu).
        let mut keep: Option<Vec<u8>> = None;
        let mut new_index: Option<Vec<i32>> = None;
        if folded > 0 {
            if let Some(poly) = &self.polyhedra {
                if !poly.apex_node_ids.is_empty() {
                    let mut used = vec![0u8; self.node_count];
                    for cell in &layout.cells {
                        for &n in &cell.nodes {
                            used[n] = 1;
                        }
                    }
                    let apex: std::collections::HashSet<i32> = poly.apex_node_ids.iter().copied().collect();
                    let mut keepv = vec![1u8; self.node_count];
                    let mut newidx = vec![0i32; self.node_count];
                    let mut next: i32 = 0;
                    for i in 0..self.node_count {
                        if apex.contains(&self.node_ids[i]) && used[i] == 0 {
                            keepv[i] = 0;
                        } else {
                            newidx[i] = next;
                            next += 1;
                        }
                    }
                    if next as usize != self.node_count {
                        keep = Some(keepv);
                        new_index = Some(newidx);
                    }
                }
            }
        }
        let at = |n: usize| -> i64 {
            match &new_index {
                Some(ix) => ix[n] as i64,
                None => n as i64,
            }
        };
        let node_total: usize = match &keep {
            Some(k) => k.iter().map(|&v| v as usize).sum(),
            None => self.node_count,
        };

        let mut connectivity: Vec<f64> = Vec::new();
        let mut offsets: Vec<f64> = Vec::new();
        let mut types: Vec<f64> = Vec::new();
        let mut faces: Vec<f64> = Vec::new();
        let mut face_offsets: Vec<f64> = Vec::new();
        for (c, cell) in layout.cells.iter().enumerate() {
            for &n in &cell.nodes {
                connectivity.push(at(n) as f64);
            }
            offsets.push(connectivity.len() as f64);
            types.push(cell.ty as f64);
            if let Some(cell_faces) = faces_map.get(&c) {
                faces.push(cell_faces.len() as f64);
                for face in cell_faces {
                    faces.push(face.len() as f64);
                    for &n in face {
                        faces.push(at(n) as f64);
                    }
                }
                face_offsets.push(faces.len() as f64);
            } else {
                face_offsets.push(-1.0);
            }
        }

        let mut lines: Vec<String> = vec![
            "<?xml version=\"1.0\"?>".to_string(),
            "<VTKFile type=\"UnstructuredGrid\" version=\"1.0\" byte_order=\"LittleEndian\">".to_string(),
            "  <UnstructuredGrid>".to_string(),
            format!(
                "    <Piece NumberOfPoints=\"{}\" NumberOfCells=\"{}\">",
                node_total,
                layout.cells.len()
            ),
        ];
        lines.extend(self.points_block("      ", keep.as_deref()));
        lines.push("      <Cells>".to_string());
        data_array(&mut lines, Some("connectivity"), "Int32", &connectivity, 1, "        ", None);
        data_array(&mut lines, Some("offsets"), "Int32", &offsets, 1, "        ", None);
        data_array(&mut lines, Some("types"), "UInt8", &types, 1, "        ", None);
        if !faces_map.is_empty() {
            data_array(&mut lines, Some("faces"), "Int32", &faces, 1, "        ", None);
            data_array(&mut lines, Some("faceoffsets"), "Int32", &face_offsets, 1, "        ", None);
        }
        lines.push("      </Cells>".to_string());
        lines.extend(self.point_data_block(&layout, "      ", keep.as_deref()));
        lines.extend(self.cell_data_block(&layout, "      "));
        lines.push("    </Piece>".to_string());
        lines.push("  </UnstructuredGrid>".to_string());
        lines.push("</VTKFile>".to_string());
        let mut out = lines.join("\n");
        out.push('\n');
        out
    }

    pub fn build_vtp(&self) -> String {
        #[derive(Default)]
        struct Section {
            conn: Vec<f64>,
            offs: Vec<f64>,
        }
        let mut verts = Section::default();
        let mut lines_sec = Section::default();
        let mut polys = Section::default();
        let emit = |sec: &mut Section, nodes: &[usize]| {
            for &n in nodes {
                sec.conn.push(n as f64);
            }
            sec.offs.push(sec.conn.len() as f64);
        };
        let mut id_to_index: FxHashMap<i32, usize> = FxHashMap::default();
        for (i, id) in self.node_ids.iter().enumerate() {
            id_to_index.insert(*id, i);
        }
        for (bi, meta) in self.blocks_meta.iter().enumerate() {
            let Some(ty) = meta.vtk_cell_type else { continue };
            let cat = cell_category(ty);
            let corners = corner_count(ty);
            let corners = if corners == 0 { meta.stride } else { corners.min(meta.stride) };
            let data = &self.blocks[bi];
            for c in 0..meta.count {
                let mut nodes: Vec<usize> = Vec::with_capacity(corners);
                let mut ok = true;
                for k in 0..corners {
                    match id_to_index.get(&data.connectivity[c * meta.stride + k]) {
                        Some(&idx) => nodes.push(idx),
                        None => {
                            ok = false;
                            break;
                        }
                    }
                }
                if !ok {
                    continue;
                }
                match cat {
                    "point" => emit(&mut verts, &nodes),
                    "line" => emit(&mut lines_sec, &nodes),
                    "surface" => emit(&mut polys, &nodes),
                    _ => {}
                }
            }
        }

        let section_xml = |tag: &str, s: &Section, indent: &str| -> Vec<String> {
            let mut lines = vec![format!("{}<{}>", indent, tag)];
            data_array(&mut lines, Some("connectivity"), "Int32", &s.conn, 1, &format!("{}  ", indent), None);
            data_array(&mut lines, Some("offsets"), "Int32", &s.offs, 1, &format!("{}  ", indent), None);
            lines.push(format!("{}</{}>", indent, tag));
            lines
        };

        let layout = build_layout(&self.node_ids, &self.blocks_meta, &self.blocks);
        let mut lines: Vec<String> = vec![
            "<?xml version=\"1.0\"?>".to_string(),
            "<VTKFile type=\"PolyData\" version=\"1.0\" byte_order=\"LittleEndian\">".to_string(),
            "  <PolyData>".to_string(),
            format!(
                "    <Piece NumberOfPoints=\"{}\" NumberOfVerts=\"{}\" NumberOfLines=\"{}\" NumberOfStrips=\"0\" NumberOfPolys=\"{}\">",
                self.node_count,
                verts.offs.len(),
                lines_sec.offs.len(),
                polys.offs.len()
            ),
        ];
        lines.extend(self.points_block("      ", None));
        lines.extend(self.point_data_block(&layout, "      ", None));
        lines.extend(section_xml("Verts", &verts, "      "));
        lines.extend(section_xml("Lines", &lines_sec, "      "));
        lines.extend(section_xml("Polys", &polys, "      "));
        lines.push("    </Piece>".to_string());
        lines.push("  </PolyData>".to_string());
        lines.push("</VTKFile>".to_string());
        let mut out = lines.join("\n");
        out.push('\n');
        out
    }
}

fn cell_category(ty: u32) -> &'static str {
    match ty {
        1 => "point",
        3 | 21 => "line",
        5 | 22 | 9 | 23 | 28 => "surface",
        10 | 24 | 12 | 25 | 29 | 13 | 26 | 14 | 27 => "volume",
        _ => "unknown",
    }
}

fn corner_count(ty: u32) -> usize {
    match ty {
        1 => 1,
        3 | 21 => 2,
        5 | 22 => 3,
        9 | 23 | 28 | 10 | 24 => 4,
        14 | 27 => 5,
        13 | 26 => 6,
        12 | 25 | 29 => 8,
        _ => 0,
    }
}

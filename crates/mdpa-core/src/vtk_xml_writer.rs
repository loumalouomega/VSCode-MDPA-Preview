//! VTK XML writers (`.vtu` UnstructuredGrid / `.vtp` PolyData, roadmap item 87,
//! XML-writer phase).
//!
//! Mirrors `src/parser/writers/vtkXmlWriter.ts` byte for byte: inline-ASCII
//! DataArrays, the polyhedra fold-back (`foldPolyhedra` in polyhedralLayout.ts)
//! for VTU, apex-node pruning, and the VTP section routing by cell category.
//! The cell layout is the legacy writer's shared `build_layout`.

use crate::fxhash::{FxHashMap, NodeIndex};
use crate::num_fmt::TextOut;
use crate::vtk_writer::{build_layout, positional, BlockData, BlockMeta, CellLayout, EntityCells, FieldDataIn, LaidOutCell};
use std::fmt::Write as _;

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

fn escape_name(name: &str) -> String {
    name.replace('&', "&amp;")
        .replace('<', "&lt;")
        .replace('>', "&gt;")
        .replace('"', "&quot;")
}

/// One ASCII `<DataArray>`; `body` writes its space-separated values.
fn data_array(
    out: &mut TextOut,
    name: Option<&str>,
    ty: &str,
    comps: usize,
    indent: &str,
    numeric_type: Option<&str>,
    body: impl FnOnce(&mut TextOut),
) {
    out.str(indent);
    out.str("<DataArray type=\"");
    out.str(ty);
    out.byte(b'"');
    if let Some(nt) = numeric_type {
        let _ = write!(out, " kratosNumericType=\"{}\"", nt);
    }
    if let Some(n) = name {
        let _ = write!(out, " Name=\"{}\"", escape_name(n));
    }
    if comps > 1 {
        let _ = write!(out, " NumberOfComponents=\"{}\"", comps);
    }
    out.str(" format=\"ascii\">\n");
    out.str(indent);
    out.str("  ");
    body(out);
    out.byte(b'\n');
    out.line(format_args!("{}</DataArray>", indent));
}

/// The rows of a per-node array whose node is not dropped (`keep`).
fn kept_nodes<'a, T: Copy + Into<f64>>(
    values: &'a [T],
    comps: usize,
    keep: Option<&'a [u8]>,
) -> impl Iterator<Item = f64> + 'a {
    values
        .iter()
        .enumerate()
        .filter(move |(i, _)| keep.map_or(true, |k| k[i / comps] != 0))
        .map(|(_, &v)| v.into())
}

impl VtkXmlWriter {
    fn points_block(&self, out: &mut TextOut, keep: Option<&[u8]>) {
        out.str("      <Points>\n");
        data_array(out, None, "Float32", 3, "        ", None, |o| o.nums(kept_nodes(&self.coords, 3, keep)));
        out.str("      </Points>\n");
    }

    fn field_array(&self, out: &mut TextOut, fi: usize, values: &[f64], keep: Option<&[u8]>) {
        let meta = &self.fields_meta[fi];
        let numeric = meta.numeric_type.as_deref();
        let ty = if numeric == Some("integer") { "Int64" } else { "Float64" };
        data_array(out, Some(&meta.name), ty, meta.components, "        ", numeric, |o| {
            o.nums(kept_nodes(values, meta.components, keep))
        });
    }

    fn point_data_block(&self, out: &mut TextOut, layout: &CellLayout, keep: Option<&[u8]>) {
        let nodal: Vec<usize> =
            (0..self.fields_meta.len()).filter(|&i| self.fields_meta[i].kind == "Nodal").collect();
        if nodal.is_empty() || self.node_count == 0 {
            return;
        }
        out.str("      <PointData>\n");
        for fi in nodal {
            let comp = self.fields_meta[fi].components;
            let arr = positional(&self.fields[fi], comp, self.node_count, |id| layout.id_to_index.at(id));
            self.field_array(out, fi, &arr, keep);
        }
        out.str("      </PointData>\n");
    }

    fn cell_data_block(&self, out: &mut TextOut, layout: &CellLayout) {
        let cell_fields: Vec<usize> =
            (0..self.fields_meta.len()).filter(|&i| self.fields_meta[i].kind != "Nodal").collect();
        if cell_fields.is_empty() || layout.cells.is_empty() {
            return;
        }
        out.str("      <CellData>\n");
        for fi in cell_fields {
            let meta = &self.fields_meta[fi];
            let map = if meta.kind == "Conditional" { &layout.condition_to_cell } else { &layout.element_to_cell };
            let arr = positional(&self.fields[fi], meta.components, layout.cells.len(), |id| map.get(id));
            self.field_array(out, fi, &arr, None);
        }
        out.str("      </CellData>\n");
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
                match layout.element_to_cell.get(poly.child_ids[k as usize]) {
                    Some(c) if layout.cells[c].ty == VTK_TETRA => cells_of.push(c),
                    _ => ok = false,
                }
            }
            let mut faces: Vec<Vec<usize>> = Vec::new();
            let mut f = poly.cell_offsets[p];
            while ok && f < poly.cell_offsets[p + 1] {
                let mut face: Vec<usize> = Vec::new();
                let mut face_ok = true;
                for k in poly.face_offsets[f as usize]..poly.face_offsets[(f + 1) as usize] {
                    match id_to_index.at(poly.nodes[k as usize]) {
                        Some(idx) => face.push(idx),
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
        let mut nodes: Vec<u32> = Vec::with_capacity(layout.nodes.len());
        let mut face_map: FxHashMap<usize, Vec<Vec<usize>>> = FxHashMap::default();
        for (i, cell) in layout.cells.iter().enumerate() {
            if drop[i] {
                continue;
            }
            old_to_new[i] = cells.len() as i32;
            match rep.get(&i) {
                Some(faces) => {
                    let start = nodes.len();
                    for &n in faces.iter().flatten() {
                        if !nodes[start..].contains(&(n as u32)) {
                            nodes.push(n as u32);
                        }
                    }
                    face_map.insert(cells.len(), faces.clone());
                    let len = (nodes.len() - start) as u32;
                    cells.push(LaidOutCell { ty: VTK_POLYHEDRON, start: start as u32, len, ..*cell });
                }
                None => {
                    cells.push(LaidOutCell { start: nodes.len() as u32, ..*cell });
                    nodes.extend_from_slice(layout.nodes_of(cell));
                }
            }
        }
        let remap = |m: &EntityCells| {
            EntityCells::new(
                m.iter().filter(|&(_, c)| old_to_new[c] >= 0).map(|(id, c)| (id, old_to_new[c] as u32)).collect(),
            )
        };
        let folded_layout = CellLayout {
            cells,
            nodes,
            element_to_cell: remap(&layout.element_to_cell),
            condition_to_cell: remap(&layout.condition_to_cell),
            geometry_to_cell: remap(&layout.geometry_to_cell),
            id_to_index: layout.id_to_index,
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
                    for &n in &layout.nodes {
                        used[n as usize] = 1;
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

        let mut out = TextOut::default();
        out.buf.reserve(node_total * 30 + layout.nodes.len() * 8 + layout.cells.len() * 11 + 2048);
        out.str("<?xml version=\"1.0\"?>\n");
        out.str("<VTKFile type=\"UnstructuredGrid\" version=\"1.0\" byte_order=\"LittleEndian\">\n");
        out.str("  <UnstructuredGrid>\n");
        out.line(format_args!(
            "    <Piece NumberOfPoints=\"{}\" NumberOfCells=\"{}\">",
            node_total,
            layout.cells.len()
        ));
        self.points_block(&mut out, keep.as_deref());
        out.str("      <Cells>\n");
        let cells = &layout.cells;
        let pad = "        ";
        data_array(&mut out, Some("connectivity"), "Int32", 1, pad, None, |o| {
            o.ints(layout.nodes.iter().map(|&n| at(n as usize)))
        });
        data_array(&mut out, Some("offsets"), "Int32", 1, pad, None, |o| {
            o.ints(cells.iter().map(|c| (c.start + c.len) as i64))
        });
        data_array(&mut out, Some("types"), "UInt8", 1, pad, None, |o| o.ints(cells.iter().map(|c| c.ty as i64)));
        if !faces_map.is_empty() {
            let mut faces: Vec<i64> = Vec::new();
            let mut face_offsets: Vec<i64> = Vec::with_capacity(cells.len());
            for c in 0..cells.len() {
                let Some(cell_faces) = faces_map.get(&c) else {
                    face_offsets.push(-1);
                    continue;
                };
                faces.push(cell_faces.len() as i64);
                for face in cell_faces {
                    faces.push(face.len() as i64);
                    faces.extend(face.iter().map(|&n| at(n)));
                }
                face_offsets.push(faces.len() as i64);
            }
            data_array(&mut out, Some("faces"), "Int32", 1, pad, None, |o| o.ints(faces));
            data_array(&mut out, Some("faceoffsets"), "Int32", 1, pad, None, |o| o.ints(face_offsets));
        }
        out.str("      </Cells>\n");
        self.point_data_block(&mut out, &layout, keep.as_deref());
        self.cell_data_block(&mut out, &layout);
        out.str("    </Piece>\n  </UnstructuredGrid>\n</VTKFile>\n");
        out.finish()
    }

    pub fn build_vtp(&self) -> String {
        #[derive(Default)]
        struct Section {
            conn: Vec<i64>,
            offs: Vec<i64>,
        }
        let mut verts = Section::default();
        let mut lines_sec = Section::default();
        let mut polys = Section::default();
        let emit = |sec: &mut Section, nodes: &[i64]| {
            sec.conn.extend_from_slice(nodes);
            sec.offs.push(sec.conn.len() as i64);
        };
        let id_to_index = NodeIndex::new(&self.node_ids);
        for (bi, meta) in self.blocks_meta.iter().enumerate() {
            let Some(ty) = meta.vtk_cell_type else { continue };
            let cat = cell_category(ty);
            let corners = corner_count(ty);
            let corners = if corners == 0 { meta.stride } else { corners.min(meta.stride) };
            let data = &self.blocks[bi];
            let mut nodes: Vec<i64> = Vec::with_capacity(corners);
            for c in 0..meta.count {
                nodes.clear();
                let mut ok = true;
                for k in 0..corners {
                    match id_to_index.at(data.connectivity[c * meta.stride + k]) {
                        Some(idx) => nodes.push(idx as i64),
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

        let section_xml = |out: &mut TextOut, tag: &str, s: &Section| {
            out.line(format_args!("      <{}>", tag));
            data_array(out, Some("connectivity"), "Int32", 1, "        ", None, |o| o.ints(s.conn.iter().copied()));
            data_array(out, Some("offsets"), "Int32", 1, "        ", None, |o| o.ints(s.offs.iter().copied()));
            out.line(format_args!("      </{}>", tag));
        };

        let layout = build_layout(&self.node_ids, &self.blocks_meta, &self.blocks);
        let mut out = TextOut::default();
        out.str("<?xml version=\"1.0\"?>\n");
        out.str("<VTKFile type=\"PolyData\" version=\"1.0\" byte_order=\"LittleEndian\">\n");
        out.str("  <PolyData>\n");
        out.line(format_args!(
            "    <Piece NumberOfPoints=\"{}\" NumberOfVerts=\"{}\" NumberOfLines=\"{}\" NumberOfStrips=\"0\" NumberOfPolys=\"{}\">",
            self.node_count,
            verts.offs.len(),
            lines_sec.offs.len(),
            polys.offs.len()
        ));
        self.points_block(&mut out, None);
        self.point_data_block(&mut out, &layout, None);
        section_xml(&mut out, "Verts", &verts);
        section_xml(&mut out, "Lines", &lines_sec);
        section_xml(&mut out, "Polys", &polys);
        out.str("    </Piece>\n  </PolyData>\n</VTKFile>\n");
        out.finish()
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

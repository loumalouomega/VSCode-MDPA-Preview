//! Legacy ASCII VTK writer (roadmap item 87, legacy-VTK writer phase).
//!
//! Mirrors `src/parser/writers/vtkLegacyWriter.ts` byte for byte: the cell
//! layout (kind ordering, 0-based node remapping, skipped-cell rules), the
//! positional FIELD emission for point/cell data, and `num()` formatting via
//! `num_fmt` (the same 7-significant-digit semantics the mdpa writer uses).
//! Polyhedra are written as their decomposed tetrahedra, exactly like the TS
//! writer (the legacy format has no polyhedron cell, and the TS writer does
//! not consult the side channel).

use crate::fxhash::FxHashMap;
use crate::num_fmt::push_num;

#[derive(Debug, Clone)]
pub struct BlockMeta {
    pub kind: i32, // 0 Elements, 1 Conditions, 2 Geometries (stable sort order)
    pub vtk_cell_type: Option<u32>,
    pub stride: usize,
    pub count: usize,
}

#[derive(Debug, Clone)]
pub struct FieldMeta {
    pub name: String,
    pub kind: String, // "Nodal" | "Elemental" | "Conditional"
    pub components: usize,
}

#[derive(Debug, Clone)]
pub struct BlockData {
    pub entity_ids: Vec<i32>,
    pub connectivity: Vec<i32>,
}

#[derive(Debug, Clone)]
pub struct FieldDataIn {
    pub ids: Vec<i32>,
    pub values: Vec<f64>,
}

pub struct VtkLegacyWriter {
    pub node_count: usize,
    pub blocks_meta: Vec<BlockMeta>,
    pub fields_meta: Vec<FieldMeta>,
    pub node_ids: Vec<i32>,
    pub coords: Vec<f32>,
    pub blocks: Vec<BlockData>,
    pub fields: Vec<FieldDataIn>,
}

fn sanitize_name(name: &str) -> String {
    let mut out = String::new();
    let mut in_ws = false;
    for c in name.chars() {
        if c.is_whitespace() {
            if !in_ws {
                out.push('_');
                in_ws = true;
            }
        } else {
            out.push(c);
            in_ws = false;
        }
    }
    if out.is_empty() {
        "field".to_string()
    } else {
        out
    }
}

fn num_string(x: f64) -> String {
    let mut out: Vec<u8> = Vec::new();
    push_num(&mut out, x);
    String::from_utf8(out).unwrap()
}

#[derive(Debug, Clone)]
pub struct LaidOutCell {
    pub ty: u32,
    pub nodes: Vec<usize>,
    pub kind: i32,
    /// Index into the kind-sorted block list (TS `blockIndex`).
    pub block_index: usize,
}

/// The shared cell layout (`buildCellLayout` in writerCommon.ts): kind-ordered
/// blocks flattened to cells with 0-based node indices, typeless blocks and
/// dangling-node cells skipped, per-kind entity→cell maps.
pub struct CellLayout {
    pub cells: Vec<LaidOutCell>,
    pub element_to_cell: FxHashMap<i32, usize>,
    pub condition_to_cell: FxHashMap<i32, usize>,
    pub geometry_to_cell: FxHashMap<i32, usize>,
    pub id_to_index: FxHashMap<i32, usize>,
}

pub fn build_layout(
    node_ids: &[i32],
    blocks_meta: &[BlockMeta],
    blocks: &[BlockData],
) -> CellLayout {
    let mut id_to_index: FxHashMap<i32, usize> = FxHashMap::default();
    for (i, id) in node_ids.iter().enumerate() {
        id_to_index.insert(*id, i);
    }
    let mut order: Vec<usize> = (0..blocks_meta.len()).collect();
    order.sort_by_key(|&bi| blocks_meta[bi].kind);

    let mut cells: Vec<LaidOutCell> = Vec::new();
    let mut element_to_cell: FxHashMap<i32, usize> = FxHashMap::default();
    let mut condition_to_cell: FxHashMap<i32, usize> = FxHashMap::default();
    let mut geometry_to_cell: FxHashMap<i32, usize> = FxHashMap::default();
    for (order_pos, &bi) in order.iter().enumerate() {
        let meta = &blocks_meta[bi];
        let Some(ty) = meta.vtk_cell_type else { continue };
        let data = &blocks[bi];
        for c in 0..meta.count {
            let mut nodes: Vec<usize> = Vec::with_capacity(meta.stride);
            let mut ok = true;
            for k in 0..meta.stride {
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
            let cell_index = cells.len();
            let entity_id = data.entity_ids[c];
            match meta.kind {
                0 => {
                    element_to_cell.insert(entity_id, cell_index);
                }
                1 => {
                    condition_to_cell.insert(entity_id, cell_index);
                }
                _ => {
                    geometry_to_cell.insert(entity_id, cell_index);
                }
            }
            cells.push(LaidOutCell { ty, nodes, kind: meta.kind, block_index: order_pos });
        }
    }
    CellLayout {
        cells,
        element_to_cell,
        condition_to_cell,
        geometry_to_cell,
        id_to_index,
    }
}

impl VtkLegacyWriter {
    pub fn build(&self) -> String {
        let layout = build_layout(&self.node_ids, &self.blocks_meta, &self.blocks);
        let id_to_index = &layout.id_to_index;
        let cells = &layout.cells;
        let element_to_cell = &layout.element_to_cell;
        let condition_to_cell = &layout.condition_to_cell;

        let mut lines: Vec<String> = vec![
            "# vtk DataFile Version 3.0".to_string(),
            "Exported by Kratos MDPA Preview".to_string(),
            "ASCII".to_string(),
            "DATASET UNSTRUCTURED_GRID".to_string(),
        ];
        lines.push(format!("POINTS {} float", self.node_count));
        for i in 0..self.node_count {
            lines.push(format!(
                "{} {} {}",
                num_string(self.coords[i * 3] as f64),
                num_string(self.coords[i * 3 + 1] as f64),
                num_string(self.coords[i * 3 + 2] as f64)
            ));
        }
        let n_cells = cells.len();
        let int_total: usize = cells.iter().map(|c| c.nodes.len() + 1).sum();
        lines.push(format!("CELLS {} {}", n_cells, int_total));
        for cell in cells.iter() {
            let mut line = cell.nodes.len().to_string();
            for n in &cell.nodes {
                line.push(' ');
                line.push_str(&n.to_string());
            }
            lines.push(line);
        }
        lines.push(format!("CELL_TYPES {}", n_cells));
        for cell in cells.iter() {
            lines.push(cell.ty.to_string());
        }

        let row_major = |values: &[f64], comp: usize| -> String {
            let mut rows: Vec<String> = Vec::new();
            if comp == 0 {
                return String::new();
            }
            for chunk in values.chunks(comp) {
                let row: Vec<String> = chunk.iter().map(|&v| num_string(v)).collect();
                rows.push(row.join(" "));
            }
            rows.join("\n")
        };

        let nodal: Vec<usize> = (0..self.fields_meta.len())
            .filter(|&i| self.fields_meta[i].kind == "Nodal")
            .collect();
        if !nodal.is_empty() && self.node_count > 0 {
            lines.push(format!("POINT_DATA {}", self.node_count));
            lines.push(format!("FIELD FieldData {}", nodal.len()));
            for &fi in &nodal {
                let meta = &self.fields_meta[fi];
                let comp = meta.components;
                let mut arr = vec![0.0f64; self.node_count * comp];
                let data = &self.fields[fi];
                for (rec, id) in data.ids.iter().enumerate() {
                    let Some(&idx) = id_to_index.get(id) else { continue };
                    for k in 0..comp {
                        arr[idx * comp + k] = data.values[rec * comp + k];
                    }
                }
                lines.push(format!("{} {} {} float", sanitize_name(&meta.name), comp, self.node_count));
                lines.push(row_major(&arr, comp));
            }
        }

        let cell_fields: Vec<usize> = (0..self.fields_meta.len())
            .filter(|&i| self.fields_meta[i].kind != "Nodal")
            .collect();
        if !cell_fields.is_empty() && n_cells > 0 {
            lines.push(format!("CELL_DATA {}", n_cells));
            lines.push(format!("FIELD FieldData {}", cell_fields.len()));
            for &fi in &cell_fields {
                let meta = &self.fields_meta[fi];
                let comp = meta.components;
                let mut arr = vec![0.0f64; n_cells * comp];
                let data = &self.fields[fi];
                let map = if meta.kind == "Conditional" { &condition_to_cell } else { &element_to_cell };
                for (rec, id) in data.ids.iter().enumerate() {
                    let Some(&cell) = map.get(id) else { continue };
                    for k in 0..comp {
                        arr[cell * comp + k] = data.values[rec * comp + k];
                    }
                }
                lines.push(format!("{} {} {} float", sanitize_name(&meta.name), comp, n_cells));
                lines.push(row_major(&arr, comp));
            }
        }

        let mut out = lines.join("\n");
        out.push('\n');
        out
    }
}

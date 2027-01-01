//! Legacy ASCII VTK writer (roadmap item 87, legacy-VTK writer phase).
//!
//! Mirrors `src/parser/writers/vtkLegacyWriter.ts` byte for byte: the cell
//! layout (kind ordering, 0-based node remapping, skipped-cell rules), the
//! positional FIELD emission for point/cell data, and `num()` formatting via
//! `num_fmt` (the same 7-significant-digit semantics the mdpa writer uses).
//! Polyhedra are written as their decomposed tetrahedra, exactly like the TS
//! writer (the legacy format has no polyhedron cell, and the TS writer does
//! not consult the side channel).

use crate::fxhash::NodeIndex;
use crate::num_fmt::TextOut;

#[derive(Debug, Clone)]
pub struct BlockMeta {
    pub kind: i32, // 0 Elements, 1 Conditions, 2 Geometries (stable sort order)
    pub vtk_cell_type: Option<u32>,
    pub stride: usize,
    pub count: usize,
}

impl BlockMeta {
    pub fn parse_all(meta: &serde_json::Value) -> Vec<BlockMeta> {
        let size = |v: &serde_json::Value| v.as_u64().unwrap_or(0) as usize;
        let blocks = meta["blocks"].as_array().into_iter().flatten();
        blocks
            .map(|b| BlockMeta {
                kind: b["kind"].as_i64().unwrap_or(0) as i32,
                vtk_cell_type: b["vtkCellType"].as_u64().map(|v| v as u32),
                stride: size(&b["stride"]),
                count: size(&b["count"]),
            })
            .collect()
    }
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

#[derive(Debug, Clone, Copy)]
pub struct LaidOutCell {
    pub ty: u32,
    /// Range of `CellLayout::nodes`.
    pub start: u32,
    pub len: u32,
    pub kind: i32,
    /// Index into the kind-sorted block list (TS `blockIndex`).
    pub block_index: u32,
}

/// Entity id -> cell position; a repeated id keeps its last cell, as a JS `Map`
/// filled in order does.
pub struct EntityCells {
    index: NodeIndex,
    pairs: Vec<(i32, u32)>,
}

impl EntityCells {
    pub fn new(pairs: Vec<(i32, u32)>) -> Self {
        let ids: Vec<i32> = pairs.iter().map(|p| p.0).collect();
        EntityCells { index: NodeIndex::new(&ids), pairs }
    }

    #[inline]
    pub fn get(&self, id: i32) -> Option<usize> {
        self.index.at(id).map(|i| self.pairs[i].1 as usize)
    }

    /// `(id, cell)` for each distinct id, in cell order.
    pub fn iter(&self) -> impl Iterator<Item = (i32, usize)> + '_ {
        self.pairs
            .iter()
            .enumerate()
            .filter(|(i, p)| self.index.at(p.0) == Some(*i))
            .map(|(_, p)| (p.0, p.1 as usize))
    }
}

/// The shared cell layout (`buildCellLayout` in writerCommon.ts): kind-ordered
/// blocks flattened to cells with 0-based node indices, typeless blocks and
/// dangling-node cells skipped, per-kind entity→cell maps.
pub struct CellLayout {
    pub cells: Vec<LaidOutCell>,
    /// Node positions of every cell, back to back in cell order.
    pub nodes: Vec<u32>,
    pub element_to_cell: EntityCells,
    pub condition_to_cell: EntityCells,
    pub geometry_to_cell: EntityCells,
    pub id_to_index: NodeIndex,
}

impl CellLayout {
    #[inline]
    pub fn nodes_of(&self, cell: &LaidOutCell) -> &[u32] {
        &self.nodes[cell.start as usize..(cell.start + cell.len) as usize]
    }
}

pub fn build_layout(
    node_ids: &[i32],
    blocks_meta: &[BlockMeta],
    blocks: &[BlockData],
) -> CellLayout {
    let id_to_index = NodeIndex::new(node_ids);
    let mut order: Vec<usize> = (0..blocks_meta.len()).collect();
    order.sort_by_key(|&bi| blocks_meta[bi].kind);

    let typed = || blocks_meta.iter().filter(|m| m.vtk_cell_type.is_some());
    let mut cells: Vec<LaidOutCell> = Vec::with_capacity(typed().map(|m| m.count).sum());
    let mut nodes: Vec<u32> = Vec::with_capacity(typed().map(|m| m.count * m.stride).sum());
    let mut by_kind: [Vec<(i32, u32)>; 3] = Default::default();
    for (order_pos, &bi) in order.iter().enumerate() {
        let meta = &blocks_meta[bi];
        let Some(ty) = meta.vtk_cell_type else { continue };
        let data = &blocks[bi];
        let entities = &mut by_kind[match meta.kind { 0 => 0, 1 => 1, _ => 2 }];
        entities.reserve_exact(meta.count);
        for c in 0..meta.count {
            let start = nodes.len();
            for k in 0..meta.stride {
                match id_to_index.get(data.connectivity[c * meta.stride + k]) {
                    Some(idx) => nodes.push(idx),
                    None => break,
                }
            }
            if nodes.len() - start != meta.stride {
                nodes.truncate(start);
                continue;
            }
            entities.push((data.entity_ids[c], cells.len() as u32));
            cells.push(LaidOutCell {
                ty,
                start: start as u32,
                len: meta.stride as u32,
                kind: meta.kind,
                block_index: order_pos as u32,
            });
        }
    }
    let [elements, conditions, geometries] = by_kind;
    CellLayout {
        cells,
        nodes,
        element_to_cell: EntityCells::new(elements),
        condition_to_cell: EntityCells::new(conditions),
        geometry_to_cell: EntityCells::new(geometries),
        id_to_index,
    }
}

/// Values of a field laid out by position (`position_of` its entity ids), gaps 0.
pub fn positional(
    data: &FieldDataIn,
    comp: usize,
    count: usize,
    position_of: impl Fn(i32) -> Option<usize>,
) -> Vec<f64> {
    let mut out = vec![0.0f64; count * comp];
    for (rec, &id) in data.ids.iter().enumerate() {
        let Some(at) = position_of(id) else { continue };
        out[at * comp..(at + 1) * comp].copy_from_slice(&data.values[rec * comp..(rec + 1) * comp]);
    }
    out
}

impl VtkLegacyWriter {
    pub fn build(&self) -> String {
        let layout = build_layout(&self.node_ids, &self.blocks_meta, &self.blocks);
        let cells = &layout.cells;
        let n_cells = cells.len();

        let mut out = TextOut::default();
        out.buf.reserve(self.node_count * 30 + layout.nodes.len() * 8 + n_cells * 5 + 256);
        out.str("# vtk DataFile Version 3.0\nExported by Kratos MDPA Preview\nASCII\nDATASET UNSTRUCTURED_GRID\n");
        out.line(format_args!("POINTS {} float", self.node_count));
        for p in self.coords[..self.node_count * 3].chunks_exact(3) {
            out.nums(p.iter().map(|&v| v as f64));
            out.byte(b'\n');
        }
        out.line(format_args!("CELLS {} {}", n_cells, layout.nodes.len() + n_cells));
        for cell in cells {
            out.int(cell.len as i64);
            for &n in layout.nodes_of(cell) {
                out.byte(b' ');
                out.int(n as i64);
            }
            out.byte(b'\n');
        }
        out.line(format_args!("CELL_TYPES {}", n_cells));
        for cell in cells {
            out.int(cell.ty as i64);
            out.byte(b'\n');
        }

        let is_nodal = |i: &usize| self.fields_meta[*i].kind == "Nodal";
        let nodal: Vec<usize> = (0..self.fields_meta.len()).filter(is_nodal).collect();
        if !nodal.is_empty() && self.node_count > 0 {
            out.line(format_args!("POINT_DATA {}", self.node_count));
            out.line(format_args!("FIELD FieldData {}", nodal.len()));
            for fi in nodal {
                let comp = self.fields_meta[fi].components;
                let arr = positional(&self.fields[fi], comp, self.node_count, |id| layout.id_to_index.at(id));
                self.field(&mut out, fi, &arr, self.node_count);
            }
        }

        let cell_fields: Vec<usize> = (0..self.fields_meta.len()).filter(|i| !is_nodal(i)).collect();
        if !cell_fields.is_empty() && n_cells > 0 {
            out.line(format_args!("CELL_DATA {}", n_cells));
            out.line(format_args!("FIELD FieldData {}", cell_fields.len()));
            for fi in cell_fields {
                let meta = &self.fields_meta[fi];
                let map = if meta.kind == "Conditional" { &layout.condition_to_cell } else { &layout.element_to_cell };
                let arr = positional(&self.fields[fi], meta.components, n_cells, |id| map.get(id));
                self.field(&mut out, fi, &arr, n_cells);
            }
        }
        out.finish()
    }

    fn field(&self, out: &mut TextOut, fi: usize, values: &[f64], count: usize) {
        let meta = &self.fields_meta[fi];
        out.line(format_args!("{} {} {} float", sanitize_name(&meta.name), meta.components, count));
        if values.is_empty() {
            out.byte(b'\n');
            return;
        }
        for row in values.chunks(meta.components) {
            out.nums(row.iter().copied());
            out.byte(b'\n');
        }
    }
}

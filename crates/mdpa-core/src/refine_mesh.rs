//! Mesh refinement, one level at a time, mirroring `src/parser/refineMesh.ts`
//! (roadmap item 87 follow-up): every cell into same-type children, or only the
//! selected triangles and tetrahedra with a red/green closure around them.

use crate::fxhash::{FxHashMap, NodeIndex};
use crate::mesh_edit::{
    edit_api, js_at, kind_index, slice_rows, IdSet, MeshEdit, OutBlock, OutField, PartIds, SourceField, NODAL,
};
use crate::refine_shared::{Children, EdgeSet, SharedNodes};
use serde_json::{json, Value};
use wasm_bindgen::prelude::*;

const REFINE_GREEN: &str = "REFINE_GREEN";

static LINE_EDGES: [[u8; 2]; 1] = [[0, 1]];
static TRI_EDGES: [[u8; 2]; 3] = [[0, 1], [1, 2], [2, 0]];
static QUAD_EDGES: [[u8; 2]; 4] = [[0, 1], [1, 2], [2, 3], [3, 0]];
static TET_EDGES: [[u8; 2]; 6] = [[0, 1], [1, 2], [2, 0], [0, 3], [1, 3], [2, 3]];
static HEX_EDGES: [[u8; 2]; 12] = [
    [0, 1], [1, 2], [2, 3], [3, 0],
    [4, 5], [5, 6], [6, 7], [7, 4],
    [0, 4], [1, 5], [2, 6], [3, 7],
];
static WEDGE_EDGES: [[u8; 2]; 9] = [
    [0, 1], [1, 2], [2, 0],
    [3, 4], [4, 5], [5, 3],
    [0, 3], [1, 4], [2, 5],
];
static PYRAMID_EDGES: [[u8; 2]; 8] = [
    [0, 1], [1, 2], [2, 3], [3, 0],
    [0, 4], [1, 4], [2, 4], [3, 4],
];

static NO_FACES: &[&[u8]] = &[];
static QUAD_FACES: &[&[u8]] = &[&[0, 1, 2, 3]];
static HEX_FACES: &[&[u8]] = &[
    &[0, 1, 2, 3],
    &[4, 5, 6, 7],
    &[0, 1, 5, 4],
    &[1, 2, 6, 5],
    &[2, 3, 7, 6],
    &[3, 0, 4, 7],
];
static WEDGE_FACES: &[&[u8]] = &[&[0, 1, 4, 3], &[1, 2, 5, 4], &[2, 0, 3, 5]];

static LINE_CHILDREN: &[&[u8]] = &[&[0, 2], &[2, 1]];
static TRI_CHILDREN: &[&[u8]] = &[
    &[0, 3, 5],
    &[3, 1, 4],
    &[5, 4, 2],
    &[3, 4, 5],
];
static QUAD_CHILDREN: &[&[u8]] = &[
    &[0, 4, 8, 7],
    &[4, 1, 5, 8],
    &[8, 5, 2, 6],
    &[7, 8, 6, 3],
];
static TET_CHILDREN: &[&[u8]] = &[
    &[0, 4, 6, 7],
    &[4, 1, 5, 8],
    &[6, 5, 2, 9],
    &[7, 8, 9, 3],
    &[4, 5, 6, 8],
    &[4, 6, 7, 8],
    &[6, 7, 8, 9],
    &[5, 6, 8, 9],
];
static HEX_CHILDREN: &[&[u8]] = &[
    &[0, 8, 20, 11, 16, 22, 26, 25],
    &[8, 1, 9, 20, 22, 17, 23, 26],
    &[20, 9, 2, 10, 26, 23, 18, 24],
    &[11, 20, 10, 3, 25, 26, 24, 19],
    &[16, 22, 26, 25, 4, 12, 21, 15],
    &[22, 17, 23, 26, 12, 5, 13, 21],
    &[26, 23, 18, 24, 21, 13, 6, 14],
    &[25, 26, 24, 19, 15, 21, 14, 7],
];
static WEDGE_CHILDREN: &[&[u8]] = &[
    &[0, 6, 8, 12, 15, 17],
    &[6, 1, 7, 15, 13, 16],
    &[8, 7, 2, 17, 16, 14],
    &[6, 7, 8, 15, 16, 17],
    &[12, 15, 17, 3, 9, 11],
    &[15, 13, 16, 9, 4, 10],
    &[17, 16, 14, 11, 10, 5],
    &[15, 16, 17, 9, 10, 11],
];

static TET_EDGE_CORNERS: [[u8; 2]; 6] = [
    [0, 1], [1, 2], [2, 0], [0, 3], [1, 3], [2, 3],
];
static TRI_EDGE_CORNERS: [[u8; 2]; 3] = [[0, 1], [1, 2], [2, 0]];
static TET_FACE_MASKS: [u32; 4] = [0b000111, 0b011001, 0b101100, 0b110010];
static TET_OPPOSITE_MASKS: [u32; 3] = [0b100001, 0b001010, 0b010100];
static TET_FACE_CORNERS: [[u8; 4]; 4] = [
    [0, 1, 2, 3],
    [1, 0, 3, 2],
    [0, 2, 3, 1],
    [2, 1, 3, 0],
];

#[derive(Clone, Copy)]
struct Geom {
    edges: &'static [[u8; 2]],
    faces: &'static [&'static [u8]],
    body_center: bool,
}

fn geom_for(cell_type: i32) -> Option<Geom> {
    match cell_type {
        3 => Some(Geom { edges: &LINE_EDGES, faces: NO_FACES, body_center: false }),
        5 => Some(Geom { edges: &TRI_EDGES, faces: NO_FACES, body_center: false }),
        9 => Some(Geom { edges: &QUAD_EDGES, faces: QUAD_FACES, body_center: false }),
        10 => Some(Geom { edges: &TET_EDGES, faces: NO_FACES, body_center: false }),
        12 => Some(Geom { edges: &HEX_EDGES, faces: HEX_FACES, body_center: true }),
        13 => Some(Geom { edges: &WEDGE_EDGES, faces: WEDGE_FACES, body_center: false }),
        _ => None,
    }
}

fn cell_edges(cell_type: Option<i32>) -> Option<&'static [[u8; 2]]> {
    match cell_type? {
        3 | 21 => Some(&LINE_EDGES),
        5 | 22 => Some(&TRI_EDGES),
        9 | 23 => Some(&QUAD_EDGES),
        10 | 24 => Some(&TET_EDGES),
        12 | 25 => Some(&HEX_EDGES),
        13 | 26 => Some(&WEDGE_EDGES),
        14 | 27 => Some(&PYRAMID_EDGES),
        _ => None,
    }
}

fn child_templates(cell_type: i32) -> &'static [&'static [u8]] {
    match cell_type {
        3 => LINE_CHILDREN,
        5 => TRI_CHILDREN,
        9 => QUAD_CHILDREN,
        10 => TET_CHILDREN,
        12 => HEX_CHILDREN,
        13 => WEDGE_CHILDREN,
        _ => &[],
    }
}

fn is_simplex_cell(cell_type: i32) -> bool {
    matches!(cell_type, 3 | 5 | 10)
}

fn full_mask(edges: usize) -> u32 {
    if edges >= 31 {
        u32::MAX
    } else {
        (1u32 << edges) - 1
    }
}

/// The smallest split pattern with a template that covers `mask`.
fn promote_mask(cell_type: i32, mask: u32) -> u32 {
    if cell_type != 10
        || mask.count_ones() <= 1
        || TET_OPPOSITE_MASKS.contains(&mask)
        || TET_FACE_MASKS.contains(&mask)
    {
        return mask;
    }
    let face = TET_FACE_MASKS.iter().find(|&&face| mask.count_ones() == 2 && mask & face == mask);
    face.copied().unwrap_or(0b111111)
}

/// The tetrahedron `cell` cut in two at the midpoint of one of its edges.
fn tet_bisect(cell: &[u8], edge: usize) -> Vec<Vec<u8>> {
    let middle = (4 + edge) as u8;
    let without = |corner: u8| cell.iter().map(|&x| if x == corner { middle } else { x }).collect();
    TET_EDGE_CORNERS[edge].map(without).into()
}

fn tet_mid_of(u: u8, v: u8) -> u8 {
    for (i, [a, b]) in TET_EDGE_CORNERS.iter().enumerate() {
        if (*a == u && *b == v) || (*a == v && *b == u) {
            return (4 + i) as u8;
        }
    }
    0
}

fn tet_face_split(a: u8, b: u8, c: u8, d: u8) -> Vec<Vec<u8>> {
    let mab = tet_mid_of(a, b);
    let mbc = tet_mid_of(b, c);
    let mca = tet_mid_of(c, a);
    vec![
        vec![a, mab, mca, d],
        vec![mab, b, mbc, d],
        vec![mca, mbc, c, d],
        vec![mab, mbc, mca, d],
    ]
}

/// The quad left by two split triangle edges is cut along its shorter diagonal;
/// `ends` are its corners, and a tie goes to the diagonal with the lower node id.
fn prefer_diagonal(ctx: &BuildCtx, local: &[i32], [a, c, b, d]: [u8; 4]) -> bool {
    let get = |i: u8| -> i32 { local.get(i as usize).copied().unwrap_or(i32::MIN) };
    let ab = ctx.dist2(get(a), get(b));
    let cd = ctx.dist2(get(c), get(d));
    if ab != cd {
        ab < cd
    } else {
        get(a).min(get(b)) <= get(c).min(get(d))
    }
}

/// The quad that two split triangle edges leave, if that is what `mask` splits.
fn triangle_quad(cell_type: i32, mask: u32) -> Option<[u8; 4]> {
    match (cell_type, mask) {
        (5, 0b011) => Some([0, 3, 4, 2]),
        (5, 0b110) => Some([0, 1, 4, 5]),
        (5, 0b101) => Some([3, 1, 2, 5]),
        _ => None,
    }
}

/// Children of a cell with some of its edges split, as positions in the corner
/// and midpoint list. `first_diagonal` is the answer of `prefer_diagonal`.
fn split_children(cell_type: i32, mask: u32, first_diagonal: bool) -> Vec<Vec<u8>> {
    if let Some([p, q, r, s]) = triangle_quad(cell_type, mask) {
        let corner = match mask {
            0b011 => vec![3, 1, 4],
            0b110 => vec![4, 2, 5],
            _ => vec![0, 3, 5],
        };
        return if first_diagonal {
            vec![corner, vec![p, q, r], vec![p, r, s]]
        } else {
            vec![corner, vec![p, q, s], vec![q, r, s]]
        };
    }
    match cell_type {
        5 => {
            let edge = mask.trailing_zeros() as usize;
            let [u, v] = TRI_EDGE_CORNERS[edge];
            let m = (3 + edge) as u8;
            let w = 3 - u - v;
            vec![vec![u, m, w], vec![m, v, w]]
        }
        10 if mask.count_ones() == 1 => tet_bisect(&[0, 1, 2, 3], mask.trailing_zeros() as usize),
        10 if TET_OPPOSITE_MASKS.contains(&mask) => {
            let first = tet_bisect(&[0, 1, 2, 3], mask.trailing_zeros() as usize);
            let last = 31 - mask.leading_zeros() as usize;
            first.iter().flat_map(|cell| tet_bisect(cell, last)).collect()
        }
        10 => match TET_FACE_MASKS.iter().position(|&m| m == mask) {
            Some(face) => {
                let [a, b, c, d] = TET_FACE_CORNERS[face];
                tet_face_split(a, b, c, d)
            }
            None => Vec::new(),
        },
        _ => Vec::new(),
    }
}


/// The mesh being built: the source nodes, then one per split edge, face or cell.
struct BuildCtx {
    node_index: NodeIndex,
    out_node_ids: Vec<i32>,
    out_coords: Vec<f32>,
    source_len: usize,
    first_new_row: usize,
    first_new_id: i64,
    /// Coordinates of the new nodes before rounding to `f32`, for `dist2`.
    exact: Vec<f64>,
    keep_exact: bool,
    next_id: i64,
    next_entity_id: i64,
    shared: SharedNodes,
    parents_records: Vec<(i32, u32, u8)>,
    parents_data: Vec<i32>,
}

impl BuildCtx {
    fn new(edit: &mut MeshEdit, keep_exact: bool) -> Self {
        let count = edit.node_count.min(edit.node_ids.len());
        let max_entity = edit.blocks.iter().flat_map(|b| &b.entity_ids).fold(0, |max, &id| max.max(id));
        let first_new_id = match edit.node_ids.iter().max() {
            Some(&max) if edit.node_count > 0 => max as i64 + 1,
            _ => 1,
        };
        BuildCtx {
            node_index: NodeIndex::new(&edit.node_ids[..count]),
            source_len: edit.coords.len(),
            first_new_row: edit.node_ids.len(),
            first_new_id,
            out_node_ids: std::mem::take(&mut edit.node_ids),
            out_coords: std::mem::take(&mut edit.coords),
            exact: Vec::new(),
            keep_exact,
            next_id: first_new_id,
            next_entity_id: max_entity as i64 + 1,
            shared: SharedNodes::default(),
            parents_records: Vec::new(),
            parents_data: Vec::new(),
        }
    }

    /// A node at the average of `parents`.
    fn create(&mut self, parents: &[i32]) {
        let id = self.next_id as i32;
        self.next_id += 1;
        let start = self.parents_data.len() as u32;
        self.parents_data.extend_from_slice(parents);
        self.parents_records.push((id, start, parents.len().min(255) as u8));
        let source = &self.out_coords[..self.source_len];
        let mut acc = [0.0f64; 3];
        for &p in parents {
            match self.node_index.at(p) {
                Some(row) => {
                    for (a, sum) in acc.iter_mut().enumerate() {
                        *sum += source.get(row * 3 + a).copied().unwrap_or(f32::NAN) as f64;
                    }
                }
                None => acc = [f64::NAN; 3],
            }
        }
        let at = acc.map(|sum| sum / parents.len() as f64);
        self.out_node_ids.push(id);
        self.out_coords.extend(at.map(|v| v as f32));
        if self.keep_exact {
            self.exact.extend(at);
        }
    }

    #[inline]
    fn node_for(&mut self, parents: &[i32]) -> i32 {
        let (id, added) = self.shared.get_or(parents, self.next_id as i32);
        if added {
            self.create(parents);
        }
        id
    }

    fn row_of(&self, id: i32) -> Option<usize> {
        self.node_index.at(id).or_else(|| {
            let row = self.first_new_row + usize::try_from(id as i64 - self.first_new_id).ok()?;
            (row < self.out_node_ids.len()).then_some(row)
        })
    }

    fn dist2(&self, p: i32, q: i32) -> f64 {
        let (Some(p), Some(q)) = (self.row_of(p), self.row_of(q)) else {
            return f64::NAN;
        };
        let at = |i: usize| match i.checked_sub(self.source_len) {
            Some(new) => self.exact.get(new).copied().unwrap_or(f64::NAN),
            None => self.out_coords[i] as f64,
        };
        let [dx, dy, dz] = [0, 1, 2].map(|k| at(p * 3 + k) - at(q * 3 + k));
        dx * dx + dy * dy + dz * dz
    }

    /// The new nodes, each with the nodes it is the average of.
    fn new_nodes(&self) -> impl Iterator<Item = (i32, &[i32])> {
        self.parents_records.iter().map(|&(id, start, len)| {
            (id, &self.parents_data[start as usize..start as usize + len as usize])
        })
    }

    /// Append the interpolated records of a nodal field for the new nodes whose
    /// parents all have one; whether there were any.
    fn extend_nodal(&self, components: usize, ids: &mut Vec<i32>, values: &mut Vec<f64>) -> bool {
        let index = NodeIndex::new(ids);
        let (source_ids, source_values) = (ids.len(), values.len());
        let mut rows: Vec<usize> = Vec::with_capacity(8);
        for (id, parents) in self.new_nodes() {
            rows.clear();
            rows.extend(parents.iter().map_while(|&p| index.at(p)));
            if rows.len() < parents.len() {
                continue;
            }
            ids.push(id);
            for k in 0..components {
                let at = |row: usize| match row * components + k {
                    i if i < source_values => values[i],
                    _ => f64::NAN,
                };
                let sum = rows.iter().fold(0.0f64, |sum, &row| sum + at(row));
                values.push(sum / parents.len() as f64);
            }
        }
        ids.len() > source_ids
    }
}

/// The two nodes of a cell edge.
#[inline]
fn ends(cell: &[i32], [a, b]: [u8; 2]) -> (i32, i32) {
    let at = |i: u8| cell.get(i as usize).copied().unwrap_or(0);
    (at(a), at(b))
}

/// Bit per edge of the cell that is being refined.
#[inline]
fn refined_mask(edges: &[[u8; 2]], cell: &[i32], refined: &EdgeSet) -> u32 {
    let mut mask = 0u32;
    for (i, &edge) in edges.iter().enumerate() {
        let (a, b) = ends(cell, edge);
        mask |= (refined.contains(a, b) as u32) << i;
    }
    mask
}

/// `ids` with each refined entity replaced by its children.
fn replicate(ids: &[i32], children: &Children) -> Vec<i32> {
    let mut out = Vec::with_capacity(ids.len());
    for &id in ids {
        match children.get(id) {
            Some(kids) => out.extend_from_slice(kids),
            None => out.push(id),
        }
    }
    out
}

fn sorted_set(mut ids: Vec<i32>) -> Vec<i32> {
    ids.sort_unstable();
    ids.dedup();
    ids
}

/// `3 cell(s) of "A", ...` for the blocks with a count.
fn named_counts(counts: &[(&str, u32)], show: impl Fn(&str, u32) -> String) -> String {
    let mut by_name: Vec<(&str, u32)> = Vec::new();
    for &(name, count) in counts.iter().filter(|(_, count)| *count > 0) {
        match by_name.iter_mut().find(|(known, _)| *known == name) {
            Some((_, total)) => *total += count,
            None => by_name.push((name, count)),
        }
    }
    by_name.iter().map(|&(name, count)| show(name, count)).collect::<Vec<_>>().join(", ")
}

struct Refinement {
    edit: MeshEdit,
    /// Position of the `REFINE_GREEN` field of the elements and of the conditions.
    green_field: [Option<usize>; 2],
    selection: Option<[Vec<i32>; 3]>,
    error_message: Option<String>,
    green_ids: [Vec<i32>; 2],
    next_selected: [Vec<i32>; 3],
}

/// What the closure of a selection found out.
#[derive(Default)]
struct Closure {
    passes: u32,
    refinable_cells: u64,
    selected_count: u64,
}

impl Refinement {
    fn new(meta_json: &str, node_ids: Vec<i32>, coords: Vec<f32>) -> Result<Refinement, JsValue> {
        let (edit, _) = MeshEdit::new(meta_json, node_ids, coords)?;
        Ok(Refinement {
            edit,
            green_field: [None; 2],
            selection: None,
            error_message: None,
            green_ids: Default::default(),
            next_selected: Default::default(),
        })
    }

    fn add_field(&mut self, kind: &str, variable: &str, components: usize, ids: Vec<i32>, values: Vec<f64>) {
        let index = self.edit.fields.len();
        let kind = match kind {
            "Nodal" => NODAL,
            "Elemental" => 1,
            "Conditional" => 2,
            _ => 3,
        };
        if variable == REFINE_GREEN && matches!(kind, 1 | 2) {
            self.green_field[kind as usize - 1].get_or_insert(index);
        }
        self.edit.fields.push(SourceField { kind, components, ids, values, fixed: None });
    }

    /// Entities that an earlier level split only partly.
    fn green_before(&self) -> [Vec<i32>; 2] {
        self.green_field.map(|index| {
            let Some(field) = index.map(|i| &self.edit.fields[i]) else {
                return Vec::new();
            };
            let green = |row: &usize| field.values.get(row * field.components).is_some_and(|&v| v > 0.5);
            (0..field.ids.len()).filter(green).map(|row| field.ids[row]).collect()
        })
    }

    /// The selected cells' edges, grown until every touched cell has a template.
    fn close_selection(
        &mut self,
        geoms: &[Option<Geom>],
        was_green: &[IdSet; 2],
        refined: &mut EdgeSet,
    ) -> Option<Closure> {
        let blocks = &self.edit.blocks;
        let refinable = blocks.iter().zip(geoms).filter(|(_, geom)| geom.is_some());
        let mut closure = Closure {
            refinable_cells: refinable.map(|(block, _)| block.count as u64).sum(),
            ..Default::default()
        };
        let Some(selection) = &self.selection else {
            return Some(closure);
        };
        let selected = selection.each_ref().map(|ids| IdSet::of(ids));
        closure.selected_count = selected.iter().map(|set| set.len() as u64).sum();

        let mut unsupported: Vec<(&str, u32)> = Vec::new();
        for (block, geom) in blocks.iter().zip(geoms) {
            let Some(selected) = kind_index(&block.kind).map(|kind| &selected[kind]) else {
                continue;
            };
            let simplex = geom.filter(|_| is_simplex_cell(block.vtk_type.unwrap_or(-1)));
            let mut skipped = 0;
            for c in (0..block.count).filter(|&c| selected.contains(block.id(c))) {
                match simplex {
                    None => skipped += 1,
                    Some(geom) => {
                        for &edge in geom.edges {
                            let (a, b) = ends(block.cell(c), edge);
                            refined.insert(a, b);
                        }
                    }
                }
            }
            unsupported.push((&block.name, skipped));
        }
        let named = named_counts(&unsupported, |name, n| format!("{n} in \"{name}\""));
        if !named.is_empty() {
            self.error_message = Some(format!(
                "refine: selective refinement splits triangles and tetrahedra only, and the selection includes cells that are neither ({named}). Run Simplexify first, or narrow the selection."
            ));
            return None;
        }

        let mut changed = true;
        while changed {
            changed = false;
            closure.passes += 1;
            for (block, geom) in blocks.iter().zip(geoms) {
                let vtk = block.vtk_type.unwrap_or(-1);
                let Some(geom) = geom.filter(|_| is_simplex_cell(vtk)) else {
                    continue;
                };
                let was_green = kind_index(&block.kind).and_then(|kind| was_green.get(kind));
                for c in 0..block.count {
                    let cell = block.cell(c);
                    let mask = refined_mask(geom.edges, cell, refined);
                    let missing = split_mask(vtk, mask, &geom, || was_green.is_some_and(|g| g.contains(block.id(c)))) & !mask;
                    for (_, &edge) in geom.edges.iter().enumerate().filter(|(i, _)| missing >> i & 1 != 0) {
                        let (a, b) = ends(cell, edge);
                        changed |= refined.insert(a, b);
                    }
                }
            }
        }
        Some(closure)
    }

    /// Refine once. `selective` also reports what a selection led to.
    fn finish(&mut self, selective: bool) {
        if !self.edit.start() {
            return;
        }
        let geoms: Vec<Option<Geom>> =
            self.edit.blocks.iter().map(|b| b.vtk_type.and_then(geom_for)).collect();
        let green_before = self.green_before();
        let was_green = green_before.each_ref().map(|ids| IdSet::of(ids));
        let by_selection = self.selection.is_some();

        let mut refined_edges = EdgeSet::default();
        let Some(closure) = self.close_selection(&geoms, &was_green, &mut refined_edges) else {
            return;
        };
        // Without a selection every edge of these blocks is refined, and only a
        // block that cannot be split asks which.
        if !by_selection && geoms.iter().any(Option::is_none) {
            for (block, geom) in self.edit.blocks.iter().zip(&geoms) {
                for c in 0..block.count {
                    for &edge in geom.map_or(&[][..], |g| g.edges) {
                        let (a, b) = ends(block.cell(c), edge);
                        refined_edges.insert(a, b);
                    }
                }
            }
        }

        let mut ctx = BuildCtx::new(&mut self.edit, by_selection);
        let blocks = &self.edit.blocks;
        let mut block_refined = vec![false; blocks.len()];
        let mut out_blocks: Vec<OutBlock> = Vec::with_capacity(blocks.len());
        let mut skipped_blocks: Vec<&str> = Vec::new();
        let mut stranded: Vec<(&str, u32)> = Vec::new();
        let mut children: [Children; 3] = Default::default();
        let mut new_green: [Vec<i32>; 2] = Default::default();
        let (mut red_cells, mut green_cells, mut produced_cells) = (0u64, 0u64, 0u64);

        for (b_idx, block) in blocks.iter().enumerate() {
            let vtk = block.vtk_type.unwrap_or(-1);
            let Some(geom) = geoms[b_idx].filter(|_| !by_selection || is_simplex_cell(vtk)) else {
                skipped_blocks.push(&block.name);
                if let Some(edges) = cell_edges(block.vtk_type).filter(|_| !refined_edges.is_empty()) {
                    let hit = |&c: &usize| {
                        let cell = block.cell(c);
                        edges.iter().any(|&edge| {
                            let (a, b) = ends(cell, edge);
                            refined_edges.contains(a, b)
                        })
                    };
                    stranded.push((&block.name, (0..block.count).filter(hit).count() as u32));
                }
                out_blocks.push(OutBlock::default());
                continue;
            };
            let full = full_mask(geom.edges.len());
            let red = child_templates(vtk);
            let cells = block.count.saturating_mul(red.len());
            let mut out = OutBlock {
                entity_ids: Vec::with_capacity(cells),
                connectivity: Vec::with_capacity(cells.saturating_mul(block.stride)),
                property_ids: Vec::with_capacity(if block.has_prop { cells } else { 0 }),
            };
            let kind = kind_index(&block.kind);
            let block_green = kind.and_then(|kind| was_green.get(kind));
            // Partial splits by mask and, for a triangle's quad, by diagonal.
            let mut partial: FxHashMap<(u32, bool), Vec<Vec<u8>>> = FxHashMap::default();
            let mut nodes: Vec<i32> = Vec::with_capacity(27);
            let mut kids: Vec<i32> = Vec::with_capacity(8);
            for c in 0..block.count {
                // Corners, then one entry per edge, face and cell centre.
                nodes.clear();
                nodes.extend_from_slice(block.cell(c));
                nodes.resize(block.stride, 0);
                let parent_id = block.id(c);
                let mask = if by_selection {
                    let mask = refined_mask(geom.edges, &nodes, &refined_edges);
                    split_mask(vtk, mask, &geom, || block_green.is_some_and(|g| g.contains(parent_id)))
                } else {
                    full
                };
                if mask == 0 {
                    out.entity_ids.push(parent_id);
                    if block.has_prop {
                        out.property_ids.push(block.property(c));
                    }
                    out.connectivity.extend_from_slice(&nodes);
                    continue;
                }
                for (i, &edge) in geom.edges.iter().enumerate() {
                    let split = mask >> i & 1 != 0;
                    let (a, b) = ends(&nodes, edge);
                    nodes.push(if split { ctx.node_for(&[a, b]) } else { -1 });
                }
                if mask == full {
                    for face in geom.faces {
                        let mut parents = [0i32; 4];
                        for (p, &corner) in parents.iter_mut().zip(*face) {
                            *p = nodes[corner as usize];
                        }
                        nodes.push(ctx.node_for(&parents[..face.len()]));
                    }
                    if geom.body_center {
                        nodes.push(ctx.node_for(&nodes[..block.stride]));
                    }
                }

                kids.clear();
                let diagonal = triangle_quad(vtk, mask).is_some_and(|quad| prefer_diagonal(&ctx, &nodes, quad));
                let next_entity_id = &mut ctx.next_entity_id;
                let mut add_child = |template: &[u8]| {
                    let id = if kids.is_empty() {
                        parent_id
                    } else {
                        *next_entity_id += 1;
                        (*next_entity_id - 1) as i32
                    };
                    kids.push(id);
                    out.entity_ids.push(id);
                    if block.has_prop {
                        out.property_ids.push(block.property(c));
                    }
                    let at = |&i: &u8| nodes.get(i as usize).copied().unwrap_or(0);
                    out.connectivity.extend(template.iter().map(at));
                };
                if mask == full {
                    red_cells += 1;
                    red.iter().for_each(|template| add_child(template));
                } else {
                    green_cells += 1;
                    if let Some(green) = kind.and_then(|kind| new_green.get_mut(kind)) {
                        green.push(parent_id);
                    }
                    let templates = partial
                        .entry((mask, diagonal))
                        .or_insert_with(|| split_children(vtk, mask, diagonal));
                    templates.iter().for_each(|template| add_child(template));
                }
                produced_cells += kids.len() as u64;
                if let Some(kind) = kind {
                    children[kind].add(parent_id, &kids);
                }
            }
            block_refined[b_idx] = true;
            out_blocks.push(out);
        }
        children.iter_mut().for_each(Children::seal);

        let named = named_counts(&stranded, |name, n| format!("{n} cell(s) of \"{name}\""));
        if !named.is_empty() {
            self.error_message = Some(format!(
                "refine: {named} cannot be split into same-type children, yet share a refined edge — refining would leave a hanging node inside them. Run Simplexify first, or narrow the selection."
            ));
            return;
        }

        let refined_cells = red_cells + green_cells;
        let mut report = json!({
            "refinedCells": refined_cells,
            "redCells": red_cells,
            "producedCells": produced_cells,
            "addedNodes": if refined_cells == 0 { 0 } else { ctx.out_node_ids.len() as i64 - self.edit.node_count as i64 },
            "skippedBlocks": skipped_blocks,
            "blocksRefined": block_refined,
            "fieldOrder": [],
        });
        if selective {
            report["greenCells"] = json!(green_cells);
            report["closurePasses"] = json!(closure.passes);
            report["refinableCells"] = json!(closure.refinable_cells);
            report["selectedCount"] = json!(closure.selected_count);
            report["degeneratedToUniform"] = json!(
                by_selection
                    && refined_cells > 0
                    && closure.selected_count > 0
                    && closure.selected_count < closure.refinable_cells
                    && refined_cells == closure.refinable_cells
            );
        }
        if refined_cells > 0 {
            report["fieldOrder"] = self.refine_fields(&ctx, &children, green_before, new_green);
            self.refine_parts(&ctx, &children);
            if let Some(selection) = &self.selection {
                for (kind, next) in self.next_selected.iter_mut().enumerate() {
                    *next = sorted_set(replicate(&selection[kind], &children[kind]));
                }
            }
        }
        self.edit.report_json = report.to_string();
        self.edit.out_blocks = out_blocks;
        self.edit.out_node_ids = ctx.out_node_ids;
        self.edit.out_coords = ctx.out_coords;
    }

    /// Carry the fields over, and say in which order they go back to the model:
    /// the source fields without the green marks, then the new green marks.
    fn refine_fields(
        &mut self,
        ctx: &BuildCtx,
        children: &[Children; 3],
        green_before: [Vec<i32>; 2],
        new_green: [Vec<i32>; 2],
    ) -> Value {
        let mut order: Vec<Value> = Vec::new();
        for (index, field) in self.edit.fields.iter_mut().enumerate() {
            let mut out = OutField::default();
            if !self.green_field.contains(&Some(index)) {
                let mut changed = true;
                if field.kind == NODAL {
                    out.ids = std::mem::take(&mut field.ids);
                    out.values = std::mem::take(&mut field.values);
                    changed = ctx.extend_nodal(field.components, &mut out.ids, &mut out.values);
                } else {
                    let children = &children[if field.kind == 1 { 0 } else { 1 }];
                    let count = |&id: &i32| children.get(id).map_or(1, <[i32]>::len);
                    let records: usize = field.ids.iter().map(count).sum();
                    out.ids.reserve_exact(records);
                    let mut rows: Vec<usize> = Vec::with_capacity(records);
                    for (row, &id) in field.ids.iter().enumerate() {
                        let itself = [id];
                        let kids = children.get(id).unwrap_or(&itself);
                        out.ids.extend_from_slice(kids);
                        rows.resize(out.ids.len(), row);
                    }
                    out.values = slice_rows(&field.values, &rows, field.components, f64::NAN);
                }
                order.push(json!({ "kind": "source", "index": index, "changed": changed }));
            }
            self.edit.out_fields.push(out);
        }
        for (kind, (before, new)) in green_before.iter().zip(new_green).enumerate() {
            let mut ids = replicate(before, &children[kind]);
            ids.extend(new);
            self.green_ids[kind] = sorted_set(ids);
            if !self.green_ids[kind].is_empty() {
                let location = ["Elemental", "Conditional"][kind];
                order.push(json!({ "kind": "green", "location": location }));
            }
        }
        Value::Array(order)
    }

    /// A part keeps its members' children, and gets the nodes between its own.
    fn refine_parts(&mut self, ctx: &BuildCtx, children: &[Children; 3]) {
        for part in std::mem::take(&mut self.edit.parts) {
            let owned = NodeIndex::new(&part.node_ids);
            let mut node_ids = part.node_ids;
            let between = ctx.new_nodes().filter(|(_, parents)| parents.iter().all(|&p| owned.contains(p)));
            node_ids.extend(between.map(|(id, _)| id));
            self.edit.out_parts.push(PartIds {
                node_ids,
                element_ids: replicate(&part.element_ids, &children[0]),
                condition_ids: replicate(&part.condition_ids, &children[1]),
                geometry_ids: replicate(&part.geometry_ids, &children[2]),
                constraint_ids: Vec::new(),
            });
        }
    }
}

/// The edges to split in a cell of which `mask` are refined. A cell that came
/// from a partial split is split fully, so its shape gets no worse.
#[inline]
fn split_mask(cell_type: i32, mask: u32, geom: &Geom, was_green: impl FnOnce() -> bool) -> u32 {
    if mask == 0 {
        0
    } else if was_green() {
        full_mask(geom.edges.len())
    } else {
        promote_mask(cell_type, mask)
    }
}

/// The two classes differ only in the selection and in what they report.
macro_rules! refine_class {
    ($ty:ident, $selective:literal) => {
        #[wasm_bindgen]
        pub struct $ty {
            job: Refinement,
        }

        edit_api!($ty.job: error);
        edit_api!($ty.job.edit:
            add_block result nodes
            block_entity_ids block_property_ids block_connectivity
            fields part_nodes part_entities);

        #[wasm_bindgen]
        impl $ty {
            #[wasm_bindgen(constructor)]
            pub fn new(meta_json: String, node_ids: Vec<i32>, coords: Vec<f32>) -> Result<$ty, JsValue> {
                Ok($ty { job: Refinement::new(&meta_json, node_ids, coords)? })
            }

            #[wasm_bindgen(js_name = addPart)]
            pub fn add_part(
                &mut self,
                node_ids: Vec<i32>,
                element_ids: Vec<i32>,
                condition_ids: Vec<i32>,
                geometry_ids: Vec<i32>,
            ) {
                let constraint_ids = Vec::new();
                let part = PartIds { node_ids, element_ids, condition_ids, geometry_ids, constraint_ids };
                self.job.edit.parts.push(part);
            }

            #[wasm_bindgen(js_name = addField)]
            pub fn add_field(
                &mut self,
                kind: &str,
                variable: &str,
                components: usize,
                ids: Vec<i32>,
                values: Vec<f64>,
            ) {
                self.job.add_field(kind, variable, components, ids, values);
            }

            #[wasm_bindgen(js_name = finish)]
            pub fn finish(&mut self) {
                self.job.finish($selective);
            }

            #[wasm_bindgen(js_name = greenIds)]
            pub fn green_ids(&self, kind_index: usize) -> js_sys::Int32Array {
                js_at!(Int32Array, self.job.green_ids, kind_index, |ids| ids)
            }
        }
    };
}

refine_class!(WasmRefineUniform, false);
refine_class!(WasmRefineSelective, true);

#[wasm_bindgen]
impl WasmRefineSelective {
    #[wasm_bindgen(js_name = setSelection)]
    pub fn set_selection(&mut self, elements: Vec<i32>, conditions: Vec<i32>, geometries: Vec<i32>) {
        self.job.selection = Some([elements, conditions, geometries]);
    }

    #[wasm_bindgen(js_name = nextSelected)]
    pub fn next_selected(&self, kind_index: usize) -> js_sys::Int32Array {
        js_at!(Int32Array, self.job.next_selected, kind_index, |ids| ids)
    }
}

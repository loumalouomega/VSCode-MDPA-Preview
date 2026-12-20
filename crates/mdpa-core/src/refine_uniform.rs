//! Uniform same-type mesh refinement (one level), mirroring the uniform path
//! of `refineModel` in `src/parser/refineMesh.ts` (roadmap item 87 follow-up).

use crate::fxhash::{FxHashMap, FxHashSet, NodeIndex};
use serde_json::json;
use std::collections::hash_map::Entry;
use wasm_bindgen::prelude::*;

const ID_PACK: i64 = 67_108_864;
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

fn kind_index(kind: &str) -> Option<usize> {
    match kind {
        "Elements" => Some(0),
        "Conditions" => Some(1),
        "Geometries" => Some(2),
        _ => None,
    }
}

#[derive(Clone, PartialEq, Eq, Hash)]
enum SimplexKey {
    Num(i64),
    Str(String),
}

fn edge_key(a: i32, b: i32, packable: bool) -> SimplexKey {
    if packable {
        let (p, q) = if a < b { (a, b) } else { (b, a) };
        SimplexKey::Num(p as i64 * ID_PACK + q as i64)
    } else if a < b {
        SimplexKey::Str(format!("{},{}", a, b))
    } else {
        SimplexKey::Str(format!("{},{}", b, a))
    }
}

struct SourceBlock {
    kind: String,
    name: String,
    vtk_type: Option<i32>,
    count: usize,
    stride: usize,
    entity_ids: Vec<i32>,
    connectivity: Vec<i32>,
    has_prop: bool,
    property_ids: Vec<i32>,
}

struct SourcePart {
    node_ids: Vec<i32>,
    element_ids: Vec<i32>,
    condition_ids: Vec<i32>,
    geometry_ids: Vec<i32>,
}

struct SourceField {
    kind: String,
    variable: String,
    components: usize,
    ids: Vec<i32>,
    values: Vec<f64>,
}

struct OutBlock {
    entity_ids: Vec<i32>,
    connectivity: Vec<i32>,
    property_ids: Vec<i32>,
}

struct OutField {
    ids: Vec<i32>,
    values: Vec<f64>,
}

struct OutPart {
    node_ids: Vec<i32>,
    element_ids: Vec<i32>,
    condition_ids: Vec<i32>,
    geometry_ids: Vec<i32>,
}

struct BuildCtx<'a> {
    node_index: NodeIndex,
    source_coords: &'a [f32],
    out_node_ids: Vec<i32>,
    out_coords: Vec<f32>,
    next_id: i64,
    next_entity_id: i64,
    packable: bool,
    shared_edge: FxHashMap<i64, i32>,
    shared_node: FxHashMap<String, i32>,
    parents_records: Vec<(i32, u32, u8)>,
    parents_data: Vec<i32>,
}

impl<'a> BuildCtx<'a> {
    fn create(&mut self, parents: &[i32]) -> i32 {
        let id = self.next_id as i32;
        self.next_id += 1;
        let start = self.parents_data.len() as u32;
        self.parents_data.extend_from_slice(parents);
        self.parents_records
            .push((id, start, parents.len().min(255) as u8));
        let mut acc = [0.0f64; 3];
        for &p in parents {
            match self.node_index.get(p) {
                Some(idx) => {
                    let o = idx as usize * 3;
                    for a in 0..3 {
                        acc[a] += self
                            .source_coords
                            .get(o + a)
                            .copied()
                            .unwrap_or(f32::NAN) as f64;
                    }
                }
                None => {
                    acc = [f64::NAN; 3];
                }
            }
        }
        let len = parents.len() as f64;
        self.out_node_ids.push(id);
        for a in 0..3 {
            self.out_coords.push((acc[a] / len) as f32);
        }
        id
    }

    fn node_for(&mut self, parents: &[i32]) -> i32 {
        if self.packable && parents.len() == 2 {
            let p = parents[0];
            let q = parents[1];
            let ek = if p < q {
                p as i64 * ID_PACK + q as i64
            } else {
                q as i64 * ID_PACK + p as i64
            };
            if let Some(&hit) = self.shared_edge.get(&ek) {
                return hit;
            }
            let nid = self.create(parents);
            self.shared_edge.insert(ek, nid);
            return nid;
        }
        let mut sorted = parents.to_vec();
        sorted.sort();
        let key = sorted
            .iter()
            .map(|v| v.to_string())
            .collect::<Vec<_>>()
            .join(",");
        if let Some(&hit) = self.shared_node.get(&key) {
            return hit;
        }
        let nid = self.create(parents);
        self.shared_node.insert(key, nid);
        nid
    }
}

fn children_lookup(
    maps: &[FxHashMap<i32, (u32, u32)>; 3],
    data: &[Vec<i32>; 3],
    kind_idx: usize,
    id: i32,
) -> Option<Vec<i32>> {
    maps[kind_idx].get(&id).map(|&(start, len)| {
        data[kind_idx][start as usize..(start + len) as usize].to_vec()
    })
}

#[wasm_bindgen]
pub struct WasmRefineUniform {
    node_count: usize,
    node_ids: Vec<i32>,
    coords: Vec<f32>,
    blocks: Vec<SourceBlock>,
    parts: Vec<SourcePart>,
    fields: Vec<SourceField>,
    error_message: Option<String>,
    report_json: String,
    out_node_ids: Vec<i32>,
    out_coords: Vec<f32>,
    block_refined: Vec<bool>,
    out_blocks: Vec<Option<OutBlock>>,
    out_fields: Vec<Option<OutField>>,
    green_ids: [Vec<i32>; 2],
    out_parts: Vec<OutPart>,
    finished: bool,
}

#[wasm_bindgen]
impl WasmRefineUniform {
    #[wasm_bindgen(constructor)]
    pub fn new(
        meta_json: String,
        node_ids: &[i32],
        coords: &[f32],
    ) -> Result<WasmRefineUniform, JsValue> {
        let meta: serde_json::Value =
            serde_json::from_str(&meta_json).map_err(|e| JsValue::from_str(&e.to_string()))?;
        let node_count = meta["nodeCount"].as_u64().unwrap_or(node_ids.len() as u64) as usize;
        Ok(WasmRefineUniform {
            node_count,
            node_ids: node_ids.to_vec(),
            coords: coords.to_vec(),
            blocks: Vec::new(),
            parts: Vec::new(),
            fields: Vec::new(),
            error_message: None,
            report_json: "{}".to_string(),
            out_node_ids: Vec::new(),
            out_coords: Vec::new(),
            block_refined: Vec::new(),
            out_blocks: Vec::new(),
            out_fields: Vec::new(),
            green_ids: [Vec::new(), Vec::new()],
            out_parts: Vec::new(),
            finished: false,
        })
    }

    #[wasm_bindgen(js_name = addBlock)]
    pub fn add_block(
        &mut self,
        kind: &str,
        name: &str,
        vtk_type: i32,
        count: usize,
        stride: usize,
        entity_ids: &[i32],
        connectivity: &[i32],
        has_property_ids: bool,
        property_ids: &[i32],
    ) {
        self.blocks.push(SourceBlock {
            kind: kind.to_string(),
            name: name.to_string(),
            vtk_type: if vtk_type < 0 { None } else { Some(vtk_type) },
            count,
            stride,
            entity_ids: entity_ids.to_vec(),
            connectivity: connectivity.to_vec(),
            has_prop: has_property_ids,
            property_ids: property_ids.to_vec(),
        });
    }

    #[wasm_bindgen(js_name = addPart)]
    pub fn add_part(
        &mut self,
        node_ids: &[i32],
        element_ids: &[i32],
        condition_ids: &[i32],
        geometry_ids: &[i32],
    ) {
        self.parts.push(SourcePart {
            node_ids: node_ids.to_vec(),
            element_ids: element_ids.to_vec(),
            condition_ids: condition_ids.to_vec(),
            geometry_ids: geometry_ids.to_vec(),
        });
    }

    #[wasm_bindgen(js_name = addField)]
    pub fn add_field(
        &mut self,
        kind: &str,
        variable: &str,
        components: usize,
        ids: &[i32],
        values: &[f64],
    ) {
        self.fields.push(SourceField {
            kind: kind.to_string(),
            variable: variable.to_string(),
            components,
            ids: ids.to_vec(),
            values: values.to_vec(),
        });
    }

    #[wasm_bindgen(js_name = finish)]
    pub fn finish(&mut self) {
        if self.finished {
            return;
        }
        self.finished = true;
        let blocks = &self.blocks;
        let mut packable = self.node_count > 0;
        if packable {
            for i in 0..self.node_count {
                match self.node_ids.get(i).copied() {
                    Some(v) if v >= 0 && (v as i64) < ID_PACK => {}
                    _ => {
                        packable = false;
                        break;
                    }
                }
            }
        }
        if packable {
            for b in blocks {
                for &v in &b.connectivity {
                    if !(v >= 0 && (v as i64) < ID_PACK) {
                        packable = false;
                        break;
                    }
                }
                if !packable {
                    break;
                }
            }
        }

        let geoms: Vec<Option<Geom>> = blocks
            .iter()
            .map(|b| b.vtk_type.and_then(geom_for))
            .collect();
        let mut refined_edges: FxHashSet<SimplexKey> = FxHashSet::default();
        for (b_idx, block) in blocks.iter().enumerate() {
            let Some(geom) = geoms[b_idx] else {
                continue;
            };
            for c in 0..block.count {
                let base = c.saturating_mul(block.stride);
                for e in geom.edges.iter() {
                    let u = block
                        .connectivity
                        .get(base + e[0] as usize)
                        .copied()
                        .unwrap_or(0);
                    let v = block
                        .connectivity
                        .get(base + e[1] as usize)
                        .copied()
                        .unwrap_or(0);
                    refined_edges.insert(edge_key(u, v, packable));
                }
            }
        }

        let node_index = NodeIndex::new(
            &self.node_ids[..self.node_count.min(self.node_ids.len())],
        );
        let mut max_node_id = i32::MIN;
        for &v in &self.node_ids {
            if v > max_node_id {
                max_node_id = v;
            }
        }
        let next_id = if self.node_count > 0 {
            max_node_id as i64 + 1
        } else {
            1
        };
        let mut max_entity_id = 0i32;
        for b in blocks {
            for &id in &b.entity_ids {
                if id > max_entity_id {
                    max_entity_id = id;
                }
            }
        }
        let mut ctx = BuildCtx {
            node_index,
            source_coords: &self.coords,
            out_node_ids: self.node_ids.clone(),
            out_coords: self.coords.clone(),
            next_id,
            next_entity_id: max_entity_id as i64 + 1,
            packable,
            shared_edge: FxHashMap::default(),
            shared_node: FxHashMap::default(),
            parents_records: Vec::new(),
            parents_data: Vec::new(),
        };
        let mut block_refined = vec![false; blocks.len()];
        let mut out_blocks: Vec<Option<OutBlock>> = (0..blocks.len()).map(|_| None).collect();
        let mut skipped_blocks: Vec<String> = Vec::new();
        let mut stranded: Vec<(String, u32)> = Vec::new();
        let mut stranded_slot: FxHashMap<String, usize> = FxHashMap::default();
        let mut children_maps: [FxHashMap<i32, (u32, u32)>; 3] = [
            FxHashMap::default(),
            FxHashMap::default(),
            FxHashMap::default(),
        ];
        let mut children_data: [Vec<i32>; 3] = [Vec::new(), Vec::new(), Vec::new()];
        let mut refined_cells = 0u64;
        let mut produced_cells = 0u64;

        for (b_idx, block) in blocks.iter().enumerate() {
            let vtk_opt = block.vtk_type;
            let Some(geom) = geoms[b_idx] else {
                skipped_blocks.push(block.name.clone());
                if !refined_edges.is_empty() {
                    if let Some(edges) = cell_edges(vtk_opt) {
                        for c in 0..block.count {
                            let base = c.saturating_mul(block.stride);
                            let mut hit = false;
                            for e in edges.iter() {
                                let a = block
                                    .connectivity
                                    .get(base + e[0] as usize)
                                    .copied()
                                    .unwrap_or(0);
                                let bb = block
                                    .connectivity
                                    .get(base + e[1] as usize)
                                    .copied()
                                    .unwrap_or(0);
                                if refined_edges.contains(&edge_key(a, bb, packable)) {
                                    hit = true;
                                    break;
                                }
                            }
                            if hit {
                                match stranded_slot.entry(block.name.clone()) {
                                    Entry::Occupied(e) => {
                                        stranded[*e.get()].1 += 1;
                                    }
                                    Entry::Vacant(e) => {
                                        let idx = stranded.len();
                                        stranded.push((block.name.clone(), 1));
                                        e.insert(idx);
                                    }
                                }
                            }
                        }
                    }
                }
                continue;
            };
            let templates = child_templates(vtk_opt.unwrap_or(-1));
            let mut entity_ids_out = Vec::with_capacity(
                block.count.saturating_mul(templates.len()),
            );
            let mut connectivity_out = Vec::with_capacity(
                block
                    .count
                    .saturating_mul(templates.len().saturating_mul(block.stride)),
            );
            let mut prop_out = Vec::with_capacity(if block.has_prop {
                block.count.saturating_mul(templates.len())
            } else {
                0
            });
            let kind_idx = kind_index(&block.kind);
            for c in 0..block.count {
                let base = c.saturating_mul(block.stride);
                let mut cell_nodes = Vec::with_capacity(block.stride);
                for k in 0..block.stride {
                    cell_nodes.push(
                        block
                            .connectivity
                            .get(base + k)
                            .copied()
                            .unwrap_or(0),
                    );
                }
                let mut local = cell_nodes.clone();
                for e in geom.edges.iter() {
                    let a = cell_nodes[e[0] as usize];
                    let bb = cell_nodes[e[1] as usize];
                    let mid = ctx.node_for(&[a, bb]);
                    local.push(mid);
                }
                for face in geom.faces.iter() {
                    let parents: Vec<i32> = face
                        .iter()
                        .map(|&li| cell_nodes[li as usize])
                        .collect();
                    let center = ctx.node_for(&parents);
                    local.push(center);
                }
                if geom.body_center {
                    let center = ctx.node_for(&cell_nodes);
                    local.push(center);
                }
                let parent_id = block.entity_ids.get(c).copied().unwrap_or(0);
                let mut kids: Vec<i32> = Vec::with_capacity(templates.len());
                for (s_idx, tpl) in templates.iter().enumerate() {
                    let child_id = if s_idx == 0 {
                        parent_id
                    } else {
                        let id = ctx.next_entity_id as i32;
                        ctx.next_entity_id += 1;
                        id
                    };
                    kids.push(child_id);
                    entity_ids_out.push(child_id);
                    if block.has_prop {
                        prop_out.push(block.property_ids.get(c).copied().unwrap_or(0));
                    }
                    for &li in tpl.iter() {
                        connectivity_out.push(local.get(li as usize).copied().unwrap_or(0));
                    }
                }
                if let Some(ki) = kind_idx {
                    let start = children_data[ki].len() as u32;
                    let len = kids.len() as u32;
                    children_data[ki].extend_from_slice(&kids);
                    children_maps[ki].insert(parent_id, (start, len));
                }
                refined_cells += 1;
                produced_cells += templates.len() as u64;
            }
            block_refined[b_idx] = true;
            out_blocks[b_idx] = Some(OutBlock {
                entity_ids: entity_ids_out,
                connectivity: connectivity_out,
                property_ids: prop_out,
            });
        }

        if !stranded.is_empty() {
            let named = stranded
                .iter()
                .map(|(name, n)| format!("{} cell(s) of \"{}\"", n, name))
                .collect::<Vec<_>>()
                .join(", ");
            self.error_message = Some(format!(
                "refine: {} cannot be split into same-type children, yet share a refined edge — refining would leave a hanging node inside them. Run Simplexify first, or narrow the selection.",
                named
            ));
            return;
        }

        if refined_cells == 0 {
            self.report_json = json!({
                "refinedCells": 0u64,
                "redCells": 0u64,
                "producedCells": 0u64,
                "addedNodes": 0i64,
                "skippedBlocks": skipped_blocks,
                "blocksRefined": block_refined,
                "fieldOrder": [],
            })
            .to_string();
            self.out_node_ids = ctx.out_node_ids;
            self.out_coords = ctx.out_coords;
            self.block_refined = block_refined;
            self.out_blocks = out_blocks;
            return;
        }

        // ---- fields -------------------------------------------------------
        let mut was_green: [FxHashSet<i32>; 2] = [FxHashSet::default(), FxHashSet::default()];
        for ki in 0..2 {
            let location = if ki == 0 { "Elemental" } else { "Conditional" };
            if let Some(f) = self
                .fields
                .iter()
                .find(|f| f.kind == location && f.variable == REFINE_GREEN)
            {
                for i in 0..f.ids.len() {
                    let v = f
                        .values
                        .get(i * f.components)
                        .copied()
                        .unwrap_or(f64::NAN);
                    if v > 0.5 {
                        was_green[ki].insert(f.ids[i]);
                    }
                }
            }
        }
        let mut order: Vec<usize> = (0..self.fields.len()).collect();
        for ki in 0..2 {
            let location = if ki == 1 { "Conditional" } else { "Elemental" };
            if let Some(pos) = order.iter().position(|&idx| {
                self.fields[idx].kind == location && self.fields[idx].variable == REFINE_GREEN
            }) {
                order.remove(pos);
            }
        }
        let mut out_fields: Vec<Option<OutField>> = (0..self.fields.len()).map(|_| None).collect();
        let mut field_meta: Vec<serde_json::Value> = Vec::new();
        for &orig_idx in &order {
            let f = &self.fields[orig_idx];
            if f.kind == "Nodal" {
                let comps = f.components;
                let index = NodeIndex::new(&f.ids);
                let mut extra_ids: Vec<i32> = Vec::new();
                let mut extra_vals: Vec<f64> = Vec::new();
                for &(id, start, len) in &ctx.parents_records {
                    let parents = &ctx.parents_data[start as usize..start as usize + len as usize];
                    let mut ok = true;
                    for &p in parents {
                        if index.get(p).is_none() {
                            ok = false;
                            break;
                        }
                    }
                    if !ok {
                        continue;
                    }
                    extra_ids.push(id);
                    for k in 0..comps {
                        let mut sum = 0.0f64;
                        for &p in parents {
                            let row = index.get(p).unwrap() as usize;
                            let v = f
                                .values
                                .get(row * comps + k)
                                .copied()
                                .unwrap_or(f64::NAN);
                            sum += v;
                        }
                        extra_vals.push(sum / parents.len() as f64);
                    }
                }
                let changed = !extra_ids.is_empty();
                if changed {
                    let mut ids = f.ids.clone();
                    ids.extend_from_slice(&extra_ids);
                    let mut values = f.values.clone();
                    values.extend_from_slice(&extra_vals);
                    out_fields[orig_idx] = Some(OutField { ids, values });
                }
                field_meta.push(json!({
                    "kind": "source",
                    "index": orig_idx,
                    "changed": changed,
                }));
            } else {
                let kind_idx = if f.kind == "Elemental" { 0usize } else { 1usize };
                let comps = f.components;
                let mut ids: Vec<i32> = Vec::new();
                let mut values: Vec<f64> = Vec::new();
                for i in 0..f.ids.len() {
                    let id = f.ids[i];
                    let kids: Vec<i32> = match children_lookup(
                        &children_maps,
                        &children_data,
                        kind_idx,
                        id,
                    ) {
                        Some(k) => k,
                        None => vec![id],
                    };
                    for kid in kids {
                        ids.push(kid);
                        for k in 0..comps {
                            values.push(
                                f.values
                                    .get(i * comps + k)
                                    .copied()
                                    .unwrap_or(f64::NAN),
                            );
                        }
                    }
                }
                out_fields[orig_idx] = Some(OutField { ids, values });
                field_meta.push(json!({
                    "kind": "source",
                    "index": orig_idx,
                    "changed": true,
                }));
            }
        }
        let mut green_ids: [Vec<i32>; 2] = [Vec::new(), Vec::new()];
        for ki in 0..2 {
            let location = if ki == 1 { "Conditional" } else { "Elemental" };
            let mut carried: FxHashSet<i32> = FxHashSet::default();
            for &id in &was_green[ki] {
                match children_lookup(&children_maps, &children_data, ki, id) {
                    Some(kids) => {
                        for kid in kids {
                            carried.insert(kid);
                        }
                    }
                    None => {
                        carried.insert(id);
                    }
                }
            }
            let mut ids: Vec<i32> = carried.into_iter().collect();
            ids.sort();
            if !ids.is_empty() {
                green_ids[ki] = ids;
                field_meta.push(json!({
                    "kind": "green",
                    "location": location,
                }));
            }
        }

        // ---- SubModelParts ------------------------------------------------
        let mut out_parts: Vec<OutPart> = Vec::with_capacity(self.parts.len());
        for part in &self.parts {
            let owned: FxHashSet<i32> = part.node_ids.iter().copied().collect();
            let mut extra_nodes: Vec<i32> = Vec::new();
            for &(id, start, len) in &ctx.parents_records {
                let parents = &ctx.parents_data[start as usize..start as usize + len as usize];
                if parents.iter().all(|p| owned.contains(p)) {
                    extra_nodes.push(id);
                }
            }
            let mut node_ids = part.node_ids.clone();
            node_ids.extend_from_slice(&extra_nodes);
            let replicate = |ids: &[i32], ki: usize| -> Vec<i32> {
                let mut out = Vec::new();
                for &id in ids {
                    match children_lookup(&children_maps, &children_data, ki, id) {
                        Some(kids) => out.extend_from_slice(&kids),
                        None => out.push(id),
                    }
                }
                out
            };
            out_parts.push(OutPart {
                node_ids,
                element_ids: replicate(&part.element_ids, 0),
                condition_ids: replicate(&part.condition_ids, 1),
                geometry_ids: replicate(&part.geometry_ids, 2),
            });
        }

        let added_nodes = ctx.out_node_ids.len() as i64 - self.node_count as i64;
        self.report_json = json!({
            "refinedCells": refined_cells,
            "redCells": refined_cells,
            "producedCells": produced_cells,
            "addedNodes": added_nodes,
            "skippedBlocks": skipped_blocks,
            "blocksRefined": block_refined,
            "fieldOrder": field_meta,
        })
        .to_string();
        self.out_node_ids = ctx.out_node_ids;
        self.out_coords = ctx.out_coords;
        self.block_refined = block_refined;
        self.out_blocks = out_blocks;
        self.out_fields = out_fields;
        self.green_ids = green_ids;
        self.out_parts = out_parts;
    }

    #[wasm_bindgen(js_name = errorMessage)]
    pub fn error_message(&self) -> String {
        self.error_message.clone().unwrap_or_default()
    }

    #[wasm_bindgen(js_name = resultJson)]
    pub fn result_json(&self) -> String {
        self.report_json.clone()
    }

    #[wasm_bindgen(js_name = nodeIds)]
    pub fn node_ids(&self) -> js_sys::Int32Array {
        js_sys::Int32Array::from(self.out_node_ids.as_slice())
    }

    #[wasm_bindgen(js_name = coords)]
    pub fn coords(&self) -> js_sys::Float32Array {
        js_sys::Float32Array::from(self.out_coords.as_slice())
    }

    #[wasm_bindgen(js_name = blockEntityIds)]
    pub fn block_entity_ids(&self, index: usize) -> js_sys::Int32Array {
        js_sys::Int32Array::from(
            self.out_blocks
                .get(index)
                .and_then(|b| b.as_ref())
                .map(|b| b.entity_ids.as_slice())
                .unwrap_or(&[]),
        )
    }

    #[wasm_bindgen(js_name = blockConnectivity)]
    pub fn block_connectivity(&self, index: usize) -> js_sys::Int32Array {
        js_sys::Int32Array::from(
            self.out_blocks
                .get(index)
                .and_then(|b| b.as_ref())
                .map(|b| b.connectivity.as_slice())
                .unwrap_or(&[]),
        )
    }

    #[wasm_bindgen(js_name = blockPropertyIds)]
    pub fn block_property_ids(&self, index: usize) -> js_sys::Int32Array {
        js_sys::Int32Array::from(
            self.out_blocks
                .get(index)
                .and_then(|b| b.as_ref())
                .map(|b| b.property_ids.as_slice())
                .unwrap_or(&[]),
        )
    }

    #[wasm_bindgen(js_name = fieldIds)]
    pub fn field_ids(&self, index: usize) -> js_sys::Int32Array {
        js_sys::Int32Array::from(
            self.out_fields
                .get(index)
                .and_then(|f| f.as_ref())
                .map(|f| f.ids.as_slice())
                .unwrap_or(&[]),
        )
    }

    #[wasm_bindgen(js_name = fieldValues)]
    pub fn field_values(&self, index: usize) -> js_sys::Float64Array {
        js_sys::Float64Array::from(
            self.out_fields
                .get(index)
                .and_then(|f| f.as_ref())
                .map(|f| f.values.as_slice())
                .unwrap_or(&[]),
        )
    }

    #[wasm_bindgen(js_name = greenIds)]
    pub fn green_ids(&self, kind_index: usize) -> js_sys::Int32Array {
        js_sys::Int32Array::from(
            self.green_ids
                .get(kind_index)
                .map(|v| v.as_slice())
                .unwrap_or(&[]),
        )
    }

    #[wasm_bindgen(js_name = partNodeIds)]
    pub fn part_node_ids(&self, index: usize) -> js_sys::Int32Array {
        js_sys::Int32Array::from(
            self.out_parts
                .get(index)
                .map(|p| p.node_ids.as_slice())
                .unwrap_or(&[]),
        )
    }

    #[wasm_bindgen(js_name = partElementIds)]
    pub fn part_element_ids(&self, index: usize) -> js_sys::Int32Array {
        js_sys::Int32Array::from(
            self.out_parts
                .get(index)
                .map(|p| p.element_ids.as_slice())
                .unwrap_or(&[]),
        )
    }

    #[wasm_bindgen(js_name = partConditionIds)]
    pub fn part_condition_ids(&self, index: usize) -> js_sys::Int32Array {
        js_sys::Int32Array::from(
            self.out_parts
                .get(index)
                .map(|p| p.condition_ids.as_slice())
                .unwrap_or(&[]),
        )
    }

    #[wasm_bindgen(js_name = partGeometryIds)]
    pub fn part_geometry_ids(&self, index: usize) -> js_sys::Int32Array {
        js_sys::Int32Array::from(
            self.out_parts
                .get(index)
                .map(|p| p.geometry_ids.as_slice())
                .unwrap_or(&[]),
        )
    }
}

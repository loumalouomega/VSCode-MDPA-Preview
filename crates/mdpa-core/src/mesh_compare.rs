//! Structural mesh comparison (nodes, entities, blocks, SubModelParts),
//! mirroring the structural half of `compareMeshes` in `src/parser/meshCompare.ts`.

use wasm_bindgen::prelude::*;
use crate::fxhash::{FxHashMap, FxHashSet, NodeIndex};

#[derive(Clone)]
struct BlockMeta {
    kind: usize,
    name: String,
    vtk_cell_type: Option<i32>,
    count: usize,
    stride: usize,
}

#[derive(Clone, Copy)]
struct CellRef {
    vtk_type: Option<i32>,
    start: u32,
    len: u32,
}

#[derive(Default)]
struct PartEntry {
    nodes: Vec<i32>,
    elements: Vec<i32>,
    conditions: Vec<i32>,
    geometries: Vec<i32>,
    constraints: Vec<i32>,
}

fn within(a: f64, b: f64, atol: f64, rtol: f64) -> bool {
    a == b || (a - b).abs() <= atol + rtol * b.abs()
}

fn set_diff_counts(a: &[i32], b: &[i32]) -> (usize, usize) {
    let sa: FxHashSet<i32> = a.iter().copied().collect();
    let sb: FxHashSet<i32> = b.iter().copied().collect();
    let only_a = sa.iter().filter(|v| !sb.contains(v)).count();
    let only_b = sb.iter().filter(|v| !sa.contains(v)).count();
    (only_a, only_b)
}

fn kind_name(k: usize) -> &'static str {
    match k { 0 => "Elements", 1 => "Conditions", _ => "Geometries" }
}

#[wasm_bindgen]
pub struct WasmMeshCompare {
    atol: f64,
    rtol: f64,
    a_node_ids: Vec<i32>,
    a_coords: Vec<f32>,
    b_node_ids: Vec<i32>,
    b_coords: Vec<f32>,
    blocks_a: Vec<BlockMeta>,
    blocks_b: Vec<BlockMeta>,
    cells_a: [FxHashMap<i32, CellRef>; 3],
    cells_b: [FxHashMap<i32, CellRef>; 3],
    cell_nodes_a: Vec<i32>,
    cell_nodes_b: Vec<i32>,
    a_part_order: Vec<String>,
    a_part_map: FxHashMap<String, usize>,
    a_parts: Vec<PartEntry>,
    b_part_order: Vec<String>,
    b_part_map: FxHashMap<String, usize>,
    b_parts: Vec<PartEntry>,
    result_json: Option<String>,
}

fn parse_blocks(meta: &serde_json::Value, key: &str) -> Vec<BlockMeta> {
    let mut out = Vec::new();
    if let Some(arr) = meta[key].as_array() {
        for b in arr {
            let kind = b["kind"].as_u64().unwrap_or(0) as usize;
            let name = b["name"].as_str().unwrap_or("").to_string();
            let vtk_cell_type = if b["vtkCellType"].is_null() {
                None
            } else {
                b["vtkCellType"].as_i64().map(|v| v as i32)
            };
            let count = b["count"].as_u64().unwrap_or(0) as usize;
            let stride = b["stride"].as_u64().unwrap_or(0) as usize;
            out.push(BlockMeta { kind, name, vtk_cell_type, count, stride });
        }
    }
    out
}

fn parse_parts(meta: &serde_json::Value, key: &str) -> (Vec<String>, FxHashMap<String, usize>, Vec<PartEntry>) {
    let mut order = Vec::new();
    let mut map = FxHashMap::default();
    let mut entries = Vec::new();
    if let Some(arr) = meta[key].as_array() {
        for p in arr {
            let path = p.as_str().unwrap_or("").to_string();
            if let Some(&idx) = map.get(&path) {
                let _ = idx;
                continue;
            }
            let idx = order.len();
            map.insert(path.clone(), idx);
            order.push(path);
            entries.push(PartEntry::default());
        }
    }
    (order, map, entries)
}

#[wasm_bindgen]
impl WasmMeshCompare {
    #[wasm_bindgen(constructor)]
    pub fn new(
        meta_json: String,
        a_node_ids: &[i32],
        a_coords: &[f32],
        b_node_ids: &[i32],
        b_coords: &[f32],
        atol: f64,
        rtol: f64,
    ) -> Result<WasmMeshCompare, JsValue> {
        let meta: serde_json::Value =
            serde_json::from_str(&meta_json).map_err(|e| JsValue::from_str(&e.to_string()))?;
        let blocks_a = parse_blocks(&meta, "blocksA");
        let blocks_b = parse_blocks(&meta, "blocksB");
        let (a_part_order, a_part_map, a_parts) = parse_parts(&meta, "partsA");
        let (b_part_order, b_part_map, b_parts) = parse_parts(&meta, "partsB");
        Ok(WasmMeshCompare {
            atol,
            rtol,
            a_node_ids: a_node_ids.to_vec(),
            a_coords: a_coords.to_vec(),
            b_node_ids: b_node_ids.to_vec(),
            b_coords: b_coords.to_vec(),
            blocks_a,
            blocks_b,
            cells_a: [FxHashMap::default(), FxHashMap::default(), FxHashMap::default()],
            cells_b: [FxHashMap::default(), FxHashMap::default(), FxHashMap::default()],
            cell_nodes_a: Vec::new(),
            cell_nodes_b: Vec::new(),
            a_part_order,
            a_part_map,
            a_parts,
            b_part_order,
            b_part_map,
            b_parts,
            result_json: None,
        })
    }

    #[wasm_bindgen(js_name = addBlock)]
    pub fn add_block(
        &mut self,
        side: u32,
        index: usize,
        entity_ids: &[i32],
        connectivity: &[i32],
    ) {
        let meta = if side == 0 {
            self.blocks_a.get(index).cloned()
        } else {
            self.blocks_b.get(index).cloned()
        };
        let Some(meta) = meta else { return; };
        let kind = meta.kind.min(2);
        let (cells, cell_nodes) = if side == 0 {
            (&mut self.cells_a[kind], &mut self.cell_nodes_a)
        } else {
            (&mut self.cells_b[kind], &mut self.cell_nodes_b)
        };
        for c in 0..meta.count {
            let eid = entity_ids.get(c).copied().unwrap_or(0);
            let base = c.saturating_mul(meta.stride);
            let start = cell_nodes.len() as u32;
            let mut len = 0u32;
            if base < connectivity.len() {
                let end = base.saturating_add(meta.stride).min(connectivity.len());
                cell_nodes.extend_from_slice(&connectivity[base..end]);
                len = (end - base) as u32;
            }
            cells.insert(eid, CellRef { vtk_type: meta.vtk_cell_type, start, len });
        }
    }

    #[wasm_bindgen(js_name = addPart)]
    pub fn add_part(
        &mut self,
        side: u32,
        index: usize,
        node_ids: &[i32],
        element_ids: &[i32],
        condition_ids: &[i32],
        geometry_ids: &[i32],
        constraint_ids: &[i32],
    ) {
        let entries = if side == 0 { &mut self.a_parts } else { &mut self.b_parts };
        if let Some(e) = entries.get_mut(index) {
            e.nodes = node_ids.to_vec();
            e.elements = element_ids.to_vec();
            e.conditions = condition_ids.to_vec();
            e.geometries = geometry_ids.to_vec();
            e.constraints = constraint_ids.to_vec();
        }
    }

    #[wasm_bindgen(js_name = finish)]
    pub fn finish(&mut self) {
        if self.result_json.is_some() { return; }
        let idx_b = NodeIndex::new(&self.b_node_ids);
        let mut common = 0usize;
        let mut moved = 0usize;
        let mut max_coord_diff = 0.0f64;
        let mut worst_id: Option<i32> = None;
        let mut exact_nodes = true;
        for i in 0..self.a_node_ids.len() {
            let id = self.a_node_ids[i];
            let Some(j) = idx_b.get(id) else { continue; };
            let j = j as usize;
            common += 1;
            let mut row_moved = false;
            for k in 0..3 {
                let va = self.a_coords.get(i * 3 + k).copied().unwrap_or(f32::NAN) as f64;
                let vb = self.b_coords.get(j * 3 + k).copied().unwrap_or(f32::NAN) as f64;
                let d = (va - vb).abs();
                if d > max_coord_diff {
                    max_coord_diff = d;
                    worst_id = Some(id);
                }
                if va != vb { exact_nodes = false; }
                if !within(va, vb, self.atol, self.rtol) { row_moved = true; }
            }
            if row_moved { moved += 1; }
        }
        let only_in_a_nodes = self.a_node_ids.len() - common;
        let only_in_b_nodes = self.b_node_ids.len() - common;

        struct EntStats { count_a: usize, count_b: usize, common: usize, only_a: usize, only_b: usize, conn_changed: usize, type_changed: usize }
        let mut entities_json = serde_json::Map::new();
        let mut structure_exact = exact_nodes && only_in_a_nodes == 0 && only_in_b_nodes == 0;
        let mut structure_within = moved == 0 && only_in_a_nodes == 0 && only_in_b_nodes == 0;
        for kind in 0..3 {
            let ca = &self.cells_a[kind];
            let cb = &self.cells_b[kind];
            let mut comm = 0usize;
            let mut connectivity_changed = 0usize;
            let mut type_changed = 0usize;
            for (id, ra) in ca {
                let Some(rb) = cb.get(id) else { continue; };
                comm += 1;
                if ra.vtk_type != rb.vtk_type {
                    type_changed += 1;
                } else {
                    let sa = &self.cell_nodes_a[ra.start as usize..(ra.start + ra.len) as usize];
                    let sb = &self.cell_nodes_b[rb.start as usize..(rb.start + rb.len) as usize];
                    if sa.len() != sb.len() || sa.iter().zip(sb.iter()).any(|(a, b)| a != b) {
                        connectivity_changed += 1;
                    }
                }
            }
            let stats = EntStats {
                count_a: ca.len(),
                count_b: cb.len(),
                common: comm,
                only_a: ca.len() - comm,
                only_b: cb.len() - comm,
                conn_changed: connectivity_changed,
                type_changed,
            };
            if stats.only_a > 0 || stats.only_b > 0 || stats.conn_changed > 0 || stats.type_changed > 0 {
                structure_exact = false;
                structure_within = false;
            }
            entities_json.insert(kind_name(kind).to_string(), serde_json::json!({
                "countA": stats.count_a,
                "countB": stats.count_b,
                "common": stats.common,
                "onlyInA": stats.only_a,
                "onlyInB": stats.only_b,
                "connectivityChanged": stats.conn_changed,
                "typeChanged": stats.type_changed,
            }));
        }

        // Block names: unique, first-occurrence order.
        fn unique_names(blocks: &[BlockMeta]) -> Vec<String> {
            let mut seen: FxHashSet<&str> = FxHashSet::default();
            let mut out = Vec::new();
            for b in blocks {
                if seen.insert(b.name.as_str()) { out.push(b.name.clone()); }
            }
            out
        }
        let names_a = unique_names(&self.blocks_a);
        let names_b = unique_names(&self.blocks_b);
        let set_a: FxHashSet<&str> = names_a.iter().map(|s| s.as_str()).collect();
        let set_b: FxHashSet<&str> = names_b.iter().map(|s| s.as_str()).collect();
        let only_blocks_a: Vec<&str> = names_a.iter().filter(|n| !set_b.contains(n.as_str())).map(|s| s.as_str()).collect();
        let only_blocks_b: Vec<&str> = names_b.iter().filter(|n| !set_a.contains(n.as_str())).map(|s| s.as_str()).collect();
        if !only_blocks_a.is_empty() || !only_blocks_b.is_empty() {
            structure_exact = false;
            structure_within = false;
        }

        // SubModelParts.
        let mut differing_json = Vec::new();
        for (idx, path) in self.a_part_order.iter().enumerate() {
            let Some(&bi) = self.b_part_map.get(path) else { continue; };
            let pa = &self.a_parts[idx];
            let pb = &self.b_parts[bi];
            let lists: [(&str, &Vec<i32>, &Vec<i32>); 5] = [
                ("nodes", &pa.nodes, &pb.nodes),
                ("elements", &pa.elements, &pb.elements),
                ("conditions", &pa.conditions, &pb.conditions),
                ("geometries", &pa.geometries, &pb.geometries),
                ("constraints", &pa.constraints, &pb.constraints),
            ];
            let mut diffs = Vec::new();
            for (list, la, lb) in lists {
                let (oa, ob) = set_diff_counts(la, lb);
                if oa > 0 || ob > 0 {
                    diffs.push(serde_json::json!({"list": list, "onlyInA": oa, "onlyInB": ob}));
                }
            }
            if !diffs.is_empty() {
                differing_json.push(serde_json::json!({"path": path, "differences": diffs}));
            }
        }
        let only_parts_a: Vec<&String> = self.a_part_order.iter().filter(|p| !self.b_part_map.contains_key(p.as_str())).collect();
        let only_parts_b: Vec<&String> = self.b_part_order.iter().filter(|p| !self.a_part_map.contains_key(p.as_str())).collect();
        if !only_parts_a.is_empty() || !only_parts_b.is_empty() || !differing_json.is_empty() {
            structure_exact = false;
            structure_within = false;
        }

        let nodes_json = serde_json::json!({
            "countA": self.a_node_ids.len(),
            "countB": self.b_node_ids.len(),
            "common": common,
            "onlyInA": only_in_a_nodes,
            "onlyInB": only_in_b_nodes,
            "moved": moved,
            "maxCoordDiff": max_coord_diff,
            "worstId": worst_id,
        });
        let result = serde_json::json!({
            "nodes": nodes_json,
            "entities": serde_json::Value::Object(entities_json),
            "blocks": {"onlyInA": only_blocks_a, "onlyInB": only_blocks_b},
            "subModelParts": {"onlyInA": only_parts_a, "onlyInB": only_parts_b, "differing": differing_json},
            "structureExact": structure_exact,
            "structureWithin": structure_within,
        });
        self.result_json = Some(result.to_string());
    }

    #[wasm_bindgen(js_name = resultJson)]
    pub fn result_json(&self) -> String {
        self.result_json.clone().unwrap_or_else(|| "{}".to_string())
    }
}

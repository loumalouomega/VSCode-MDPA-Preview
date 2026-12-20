//! Revolved (axisymmetric) field integrals for planar xy meshes, mirroring
//! `integrateRevolved` in `src/parser/revolvedIntegrate.ts`.

use wasm_bindgen::prelude::*;
use crate::fxhash::{FxHashMap, FxHashSet, NodeIndex};

const TWO_PI: f64 = 2.0 * std::f64::consts::PI;
static TRI_TRIS: &[[u8; 3]] = &[[0, 1, 2]];
static QUAD_TRIS: &[[u8; 3]] = &[[0, 1, 2], [0, 2, 3]];

#[derive(Clone)]
struct BlockMeta {
    kind: usize,
    name: String,
    vtk_cell_type: Option<i32>,
    count: usize,
    stride: usize,
}

struct BlockRec {
    meta: BlockMeta,
    entity_ids: Vec<i32>,
}

struct PartRec {
    path: String,
    elements: Vec<i32>,
    conditions: Vec<i32>,
    children: Vec<usize>,
}

struct NwCell {
    start: u32,
    len: u32,
}

#[derive(Default)]
struct NwMap {
    index: FxHashMap<i32, u32>,
    keys: Vec<i32>,
    entries: Vec<NwCell>,
}

struct NwData {
    ids: Vec<i32>,
    w: Vec<f64>,
}

impl NwMap {
    fn insert(&mut self, id: i32, ids: &[i32], w: &[f64], data: &mut NwData) {
        let start = data.ids.len() as u32;
        data.ids.extend_from_slice(ids);
        data.w.extend_from_slice(w);
        let cell = NwCell { start, len: ids.len() as u32 };
        if let Some(&existing) = self.index.get(&id) {
            self.entries[existing as usize] = cell;
        } else {
            let pos = self.entries.len() as u32;
            self.keys.push(id);
            self.entries.push(cell);
            self.index.insert(id, pos);
        }
    }
}

#[derive(Default)]
struct WMap {
    index: FxHashMap<i32, u32>,
    keys: Vec<i32>,
    vals: Vec<f64>,
}

impl WMap {
    fn insert(&mut self, id: i32, value: f64) {
        if let Some(&existing) = self.index.get(&id) {
            self.vals[existing as usize] = value;
        } else {
            let idx = self.keys.len() as u32;
            self.keys.push(id);
            self.vals.push(value);
            self.index.insert(id, idx);
        }
    }
    fn get(&self, id: i32) -> Option<f64> {
        self.index.get(&id).map(|&idx| self.vals[idx as usize])
    }
}

struct FieldRec {
    kind: u8, // 0 Nodal, 1 Elemental, 2 Conditional
    variable: String,
    components: usize,
    ids: Vec<i32>,
    values: Vec<f64>,
}

struct Totals {
    num_cells: u64,
    num_skipped: u64,
    total: Vec<f64>,
    measure: Vec<f64>,
}

fn cell_category(vtk: Option<i32>) -> u8 {
    match vtk {
        Some(3) | Some(21) => 1, // line
        Some(5) | Some(22) | Some(9) | Some(23) | Some(28) => 2, // surface
        _ => 0,
    }
}

fn decomp_tris(vtk: Option<i32>) -> (usize, Option<&'static [[u8; 3]]>) {
    match vtk {
        Some(5) | Some(22) => (3, Some(TRI_TRIS)),
        Some(9) | Some(23) | Some(28) => (4, Some(QUAD_TRIS)),
        _ => (0, None),
    }
}

fn num_json(v: f64) -> serde_json::Value {
    if v.is_finite() {
        serde_json::Value::from(v)
    } else {
        serde_json::Value::Null
    }
}

fn num_vec_json(vals: &[f64]) -> serde_json::Value {
    serde_json::Value::Array(vals.iter().map(|&v| num_json(v)).collect())
}

struct OrderedSet {
    seen: FxHashSet<i32>,
    ids: Vec<i32>,
}

impl OrderedSet {
    fn new() -> Self {
        OrderedSet { seen: FxHashSet::default(), ids: Vec::new() }
    }
    fn insert(&mut self, id: i32) {
        if self.seen.insert(id) {
            self.ids.push(id);
        }
    }
}

#[wasm_bindgen]
pub struct WasmRevolvedIntegrate {
    axis_label: String,
    r_off: usize,
    node_index: NodeIndex,
    coords: Vec<f32>,
    block_metas: Vec<BlockMeta>,
    blocks: Vec<BlockRec>,
    top_dim: [u8; 2],
    parts: Vec<PartRec>,
    weights: [WMap; 2],
    node_weights: [NwMap; 2],
    nw_data: NwData,
    fields: Vec<FieldRec>,
    result_json: String,
    done: bool,
}

impl WasmRevolvedIntegrate {
    fn pt(&self, id: i32) -> Option<[f64; 3]> {
        let idx = self.node_index.get(id)? as usize;
        let o = idx * 3;
        Some([
            self.coords.get(o).copied()? as f64,
            self.coords.get(o + 1).copied()? as f64,
            self.coords.get(o + 2).copied()? as f64,
        ])
    }

    fn regions_for(&self, kind: usize) -> Vec<(String, Vec<i32>)> {
        let mut out = Vec::new();
        let mut names: Vec<String> = Vec::new();
        let mut name_idx: FxHashMap<String, usize> = FxHashMap::default();
        let mut sets: Vec<OrderedSet> = Vec::new();
        for b in &self.blocks {
            if b.meta.kind != kind { continue; }
            let idx = if let Some(&i) = name_idx.get(&b.meta.name) {
                i
            } else {
                let i = names.len();
                name_idx.insert(b.meta.name.clone(), i);
                names.push(b.meta.name.clone());
                sets.push(OrderedSet::new());
                i
            };
            for &id in &b.entity_ids {
                sets[idx].insert(id);
            }
        }
        for (name, set) in names.into_iter().zip(sets.into_iter()) {
            out.push((name, set.ids));
        }
        for pi in 0..self.parts.len() {
            let mut set = OrderedSet::new();
            self.collect_part(pi, kind, &mut set);
            out.push((self.parts[pi].path.clone(), set.ids));
        }
        out
    }

    fn collect_part(&self, pi: usize, kind: usize, set: &mut OrderedSet) {
        let p = &self.parts[pi];
        if kind == 0 {
            for &id in &p.elements { set.insert(id); }
        } else {
            for &id in &p.conditions { set.insert(id); }
        }
        for &child in &p.children {
            self.collect_part(child, kind, set);
        }
    }

    fn accumulate_nodal(&self, field: &FieldRec, rows: &NodeIndex, kinds: usize, cell_indices: &[u32]) -> Totals {
        let comps = field.components;
        let mut total = vec![0.0f64; comps];
        let mut measure = vec![0.0f64; comps];
        let mut num_cells = 0u64;
        let mut num_skipped = 0u64;
        let nw = &self.node_weights[kinds];
        for &entry_idx in cell_indices {
            let entry = &nw.entries[entry_idx as usize];
            num_cells += 1;
            let mut any = false;
            let start = entry.start as usize;
            let len = entry.len as usize;
            for j in 0..len {
                let nid = self.nw_data.ids[start + j];
                let Some(row) = rows.get(nid) else { continue; };
                let row = row as usize;
                let w = self.nw_data.w[start + j];
                for k in 0..comps {
                    let v = field.values.get(row * comps + k).copied().unwrap_or(f64::NAN);
                    if !v.is_finite() { continue; }
                    total[k] += v * w;
                    measure[k] += w;
                    any = true;
                }
            }
            if !any { num_skipped += 1; }
        }
        Totals { num_cells, num_skipped, total, measure }
    }

    fn accumulate_cells(&self, field: &FieldRec, rows: &NodeIndex, kinds: usize, ids: &[i32]) -> Totals {
        let comps = field.components;
        let wmap = &self.weights[kinds];
        let mut total = vec![0.0f64; comps];
        let mut measure = vec![0.0f64; comps];
        let mut num_cells = 0u64;
        let mut num_skipped = 0u64;
        for &id in ids {
            let Some(w) = wmap.get(id) else { continue; };
            num_cells += 1;
            let Some(row) = rows.get(id) else {
                num_skipped += 1;
                continue;
            };
            let row = row as usize;
            for k in 0..comps {
                let v = field.values.get(row * comps + k).copied().unwrap_or(f64::NAN);
                if !v.is_finite() || !w.is_finite() { continue; }
                total[k] += v * w;
                measure[k] += w;
            }
        }
        Totals { num_cells, num_skipped, total, measure }
    }

    fn totals_json(t: &Totals) -> serde_json::Value {
        let mean: Vec<f64> = t.total.iter().zip(t.measure.iter()).map(|(&tot, &m)| {
            if m > 0.0 { tot / m } else { f64::NAN }
        }).collect();
        serde_json::json!({
            "numCells": t.num_cells,
            "numSkipped": t.num_skipped,
            "total": num_vec_json(&t.total),
            "mean": num_vec_json(&mean),
            "measure": num_vec_json(&t.measure),
        })
    }

    fn finish_inner(&mut self) {
        let mut result = Vec::new();
        for fi in 0..self.fields.len() {
            let kind = self.fields[fi].kind;
            let comps = self.fields[fi].components;
            let variable = self.fields[fi].variable.clone();
            let field_ids = self.fields[fi].ids.clone();
            let rows = NodeIndex::new(&field_ids);
            let (kinds, domain, regions) = if kind == 0 {
                let k = if !self.node_weights[0].keys.is_empty() { 0usize } else { 1usize };
                let nw = &self.node_weights[k];
                let domain_indices: Vec<u32> = nw.keys.iter().filter_map(|id| nw.index.get(id).copied()).collect();
                let domain = self.accumulate_nodal(&self.fields[fi], &rows, k, &domain_indices);
                let mut regions_out = Vec::new();
                for (name, ids) in self.regions_for(k) {
                    let indices: Vec<u32> = ids.iter().filter_map(|id| nw.index.get(id).copied()).collect();
                    let t = self.accumulate_nodal(&self.fields[fi], &rows, k, &indices);
                    if t.num_cells > 0 {
                        let mut v = Self::totals_json(&t);
                        v["name"] = serde_json::Value::String(name);
                        regions_out.push(v);
                    }
                }
                (k, domain, regions_out)
            } else {
                let k = if kind == 1 { 0usize } else { 1usize };
                let domain_ids = self.weights[k].keys.clone();
                let domain = self.accumulate_cells(&self.fields[fi], &rows, k, &domain_ids);
                let mut regions_out = Vec::new();
                for (name, ids) in self.regions_for(k) {
                    let t = self.accumulate_cells(&self.fields[fi], &rows, k, &ids);
                    if t.num_cells > 0 {
                        let mut v = Self::totals_json(&t);
                        v["name"] = serde_json::Value::String(name);
                        regions_out.push(v);
                    }
                }
                (k, domain, regions_out)
            };
            let _ = kinds;
            result.push(serde_json::json!({
                "variable": variable,
                "components": comps,
                "domain": Self::totals_json(&domain),
                "regions": regions,
                "revolvedAbout": self.axis_label,
            }));
        }
        self.result_json = serde_json::Value::Array(result).to_string();
    }
}

#[wasm_bindgen]
impl WasmRevolvedIntegrate {
    #[wasm_bindgen(constructor)]
    pub fn new(meta_json: String, node_ids: &[i32], coords: &[f32]) -> Result<WasmRevolvedIntegrate, JsValue> {
        let meta: serde_json::Value =
            serde_json::from_str(&meta_json).map_err(|e| JsValue::from_str(&e.to_string()))?;
        let axis_label = meta["axis"].as_str().unwrap_or("y").to_string();
        let r_off = if axis_label == "y" { 0 } else { 1 };
        let mut block_metas = Vec::new();
        let mut top_dim = [0u8; 2];
        if let Some(arr) = meta["blocks"].as_array() {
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
                if kind < 2 {
                    let d = cell_category(vtk_cell_type);
                    if d > top_dim[kind] { top_dim[kind] = d; }
                }
                block_metas.push(BlockMeta { kind, name, vtk_cell_type, count, stride });
            }
        }
        let mut parts: Vec<PartRec> = Vec::new();
        let mut parent_of: Vec<i32> = Vec::new();
        if let Some(arr) = meta["parts"].as_array() {
            for p in arr {
                let path = p["path"].as_str().unwrap_or("").to_string();
                let parent = p["parent"].as_i64().unwrap_or(-1) as i32;
                parts.push(PartRec { path, elements: Vec::new(), conditions: Vec::new(), children: Vec::new() });
                parent_of.push(parent);
            }
        }
        for i in 0..parts.len() {
            let parent = parent_of[i];
            if parent >= 0 && (parent as usize) < parts.len() {
                parts[parent as usize].children.push(i);
            }
        }
        Ok(WasmRevolvedIntegrate {
            axis_label,
            r_off,
            node_index: NodeIndex::new(node_ids),
            coords: coords.to_vec(),
            block_metas,
            blocks: Vec::new(),
            top_dim,
            parts,
            weights: [WMap::default(), WMap::default()],
            node_weights: [NwMap::default(), NwMap::default()],
            nw_data: NwData { ids: Vec::new(), w: Vec::new() },
            fields: Vec::new(),
            result_json: "[]".to_string(),
            done: false,
        })
    }

    #[wasm_bindgen(js_name = addPart)]
    pub fn add_part(&mut self, index: usize, element_ids: &[i32], condition_ids: &[i32]) {
        if let Some(p) = self.parts.get_mut(index) {
            p.elements = element_ids.to_vec();
            p.conditions = condition_ids.to_vec();
        }
    }

    #[wasm_bindgen(js_name = addField)]
    pub fn add_field(
        &mut self,
        kind: u32,
        variable: &str,
        components: u32,
        ids: &[i32],
        values: &[f64],
    ) {
        self.fields.push(FieldRec {
            kind: kind.min(2) as u8,
            variable: variable.to_string(),
            components: components as usize,
            ids: ids.to_vec(),
            values: values.to_vec(),
        });
    }

    #[wasm_bindgen(js_name = addBlock)]
    pub fn add_block(&mut self, index: usize, entity_ids: &[i32], connectivity: &[i32]) {
        let Some(meta) = self.block_metas.get(index).cloned() else { return; };
        let kind = meta.kind;
        let d = cell_category(meta.vtk_cell_type);
        if kind < 2 && d > 0 && d == self.top_dim[kind] && meta.stride > 0 {
            let (dec_corners, tris) = decomp_tris(meta.vtk_cell_type);
            let corners = if dec_corners == 0 { meta.stride } else { dec_corners };
            let mut ids: Vec<i32> = Vec::with_capacity(corners);
            let mut nw: Vec<f64> = Vec::with_capacity(corners);
            for c in 0..meta.count {
                ids.clear();
                let base = c * meta.stride;
                let mut ok = true;
                for k in 0..corners {
                    let Some(&id) = connectivity.get(base + k) else { ok = false; break; };
                    if self.node_index.get(id).is_none() { ok = false; break; }
                    ids.push(id);
                }
                if !ok { continue; }
                nw.clear();
                nw.resize(ids.len(), 0.0);
                let mut w = 0.0f64;
                if d == 2 {
                    if let Some(tris) = tris {
                        for t in tris {
                            let (Some(a), Some(bb), Some(cc)) = (
                                self.pt(ids[t[0] as usize]),
                                self.pt(ids[t[1] as usize]),
                                self.pt(ids[t[2] as usize]),
                            ) else { continue; };
                            let area = 0.5 * ((bb[0] - a[0]) * (cc[1] - a[1]) - (cc[0] - a[0]) * (bb[1] - a[1])).abs();
                            let ra = a[self.r_off];
                            let rb = bb[self.r_off];
                            let rc = cc[self.r_off];
                            w += (area * (ra + rb + rc)) / 3.0;
                            let sum = ra + rb + rc;
                            let tw = [
                                (TWO_PI * area * (sum + ra)) / 12.0,
                                (TWO_PI * area * (sum + rb)) / 12.0,
                                (TWO_PI * area * (sum + rc)) / 12.0,
                            ];
                            for j in 0..3 {
                                nw[t[j] as usize] += tw[j];
                            }
                        }
                    } else {
                        continue;
                    }
                } else if d == 1 {
                    if ids.len() < 2 { continue; }
                    let (Some(a), Some(e)) = (self.pt(ids[0]), self.pt(ids[1])) else { continue; };
                    let len = ((e[0] - a[0]).powi(2) + (e[1] - a[1]).powi(2)).sqrt();
                    let ra = a[self.r_off];
                    let re = e[self.r_off];
                    w = (len * (ra + re)) / 2.0;
                    nw[0] = (TWO_PI * len * (2.0 * ra + re)) / 6.0;
                    nw[1] = (TWO_PI * len * (ra + 2.0 * re)) / 6.0;
                } else {
                    continue;
                }
                let eid = entity_ids.get(c).copied().unwrap_or(0);
                self.weights[kind].insert(eid, TWO_PI * w);
                self.node_weights[kind].insert(eid, &ids, &nw, &mut self.nw_data);
            }
        }
        self.blocks.push(BlockRec { meta, entity_ids: entity_ids.to_vec() });
    }

    #[wasm_bindgen(js_name = finish)]
    pub fn finish(&mut self) {
        if self.done { return; }
        self.done = true;
        self.finish_inner();
    }

    #[wasm_bindgen(js_name = resultJson)]
    pub fn result_json(&self) -> String {
        self.result_json.clone()
    }
}

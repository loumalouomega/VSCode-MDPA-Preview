//! Length / area / volume measures for the whole model and every SubModelPart,
//! mirroring `src/parser/partMeasures.ts`.

use wasm_bindgen::prelude::*;
use crate::fxhash::{FxHashMap, FxHashSet, NodeIndex};

const TWO_PI: f64 = 2.0 * std::f64::consts::PI;

static TRI_TRIS: &[[u8; 3]] = &[[0, 1, 2]];
static QUAD_TRIS: &[[u8; 3]] = &[[0, 1, 2], [0, 2, 3]];
static TET_TETS: &[[u8; 4]] = &[[0, 1, 2, 3]];
static PYRAMID_TETS: &[[u8; 4]] = &[[0, 1, 2, 4], [0, 2, 3, 4]];
static WEDGE_TETS: &[[u8; 4]] = &[[0, 1, 2, 3], [1, 2, 3, 4], [2, 3, 4, 5]];
static HEX_TETS: &[[u8; 4]] = &[
    [0, 1, 2, 6], [0, 2, 3, 6], [0, 3, 7, 6],
    [0, 7, 4, 6], [0, 4, 5, 6], [0, 5, 1, 6],
];
static NO_TRIS: &[[u8; 3]] = &[];
static NO_TETS: &[[u8; 4]] = &[];

struct Decomp {
    dim: u8,
    corners: usize,
    tris: &'static [[u8; 3]],
    tets: &'static [[u8; 4]],
}

fn decomp(t: i32) -> Decomp {
    match t {
        5 | 22 => Decomp { dim: 2, corners: 3, tris: TRI_TRIS, tets: NO_TETS },
        9 | 23 | 28 => Decomp { dim: 2, corners: 4, tris: QUAD_TRIS, tets: NO_TETS },
        10 | 24 => Decomp { dim: 3, corners: 4, tris: NO_TRIS, tets: TET_TETS },
        14 | 27 => Decomp { dim: 3, corners: 5, tris: NO_TRIS, tets: PYRAMID_TETS },
        13 | 26 => Decomp { dim: 3, corners: 6, tris: NO_TRIS, tets: WEDGE_TETS },
        12 | 25 | 29 => Decomp { dim: 3, corners: 8, tris: NO_TRIS, tets: HEX_TETS },
        3 | 21 => Decomp { dim: 1, corners: 0, tris: NO_TRIS, tets: NO_TETS },
        42 => Decomp { dim: 3, corners: 0, tris: NO_TRIS, tets: NO_TETS },
        _ => Decomp { dim: 0, corners: 0, tris: NO_TRIS, tets: NO_TETS },
    }
}

struct MeasuredCell { value: f64, dim: u8 }
struct PartMeta { path: String, children: Vec<usize> }
struct PartOwn { elements: Vec<i32>, conditions: Vec<i32>, geometries: Vec<i32> }

struct PartMeasureResult {
    total: Option<(f64, u8)>,
    boundary: Option<(f64, u8)>,
    parts: Vec<(String, Option<(f64, u8)>)>,
    axis: u8,
}

struct HandleState {
    axis: u8,
    index: NodeIndex,
    coords: Vec<f32>,
    cells: [Vec<MeasuredCell>; 3],
    by_id: [FxHashMap<i32, u32>; 3],
    parts: Vec<PartMeta>,
    own: Vec<PartOwn>,
    result: Option<PartMeasureResult>,
}

fn tet_volume(a: [f64; 3], b: [f64; 3], c: [f64; 3], d: [f64; 3]) -> f64 {
    let u = [b[0] - a[0], b[1] - a[1], b[2] - a[2]];
    let v = [c[0] - a[0], c[1] - a[1], c[2] - a[2]];
    let w = [d[0] - a[0], d[1] - a[1], d[2] - a[2]];
    (u[0] * (v[1] * w[2] - v[2] * w[1]) - u[1] * (v[0] * w[2] - v[2] * w[0])
        + u[2] * (v[0] * w[1] - v[1] * w[0]))
        .abs()
        / 6.0
}

fn tri_area(a: [f64; 3], b: [f64; 3], c: [f64; 3]) -> f64 {
    let u = [b[0] - a[0], b[1] - a[1], b[2] - a[2]];
    let v = [c[0] - a[0], c[1] - a[1], c[2] - a[2]];
    let x = u[1] * v[2] - u[2] * v[1];
    let y = u[2] * v[0] - u[0] * v[2];
    let z = u[0] * v[1] - u[1] * v[0];
    0.5 * (x * x + y * y + z * z).sqrt()
}

fn dist(a: [f64; 3], b: [f64; 3]) -> f64 {
    let x = b[0] - a[0];
    let y = b[1] - a[1];
    let z = b[2] - a[2];
    (x * x + y * y + z * z).sqrt()
}

#[wasm_bindgen]
pub struct WasmPartMeasures {
    inner: HandleState,
}

impl HandleState {
    fn finish_inner(&mut self) {
        if self.result.is_some() { return; }
        let mut total: Option<(f64, u8)> = None;
        let mut top_dim: u8 = 0;
        for c in &self.cells[0] {
            if c.dim > top_dim { top_dim = c.dim; }
        }
        if top_dim > 0 {
            let mut sum = 0.0f64;
            for c in &self.cells[0] {
                if c.dim == top_dim { sum += c.value; }
            }
            total = Some((sum, top_dim));
        }
        let mut boundary = None;
        if top_dim == 3 {
            let mut sum = 0.0f64;
            let mut any = false;
            for c in &self.cells[1] {
                if c.dim == 2 { sum += c.value; any = true; }
            }
            if any { boundary = Some((sum, 2)); }
        }
        fn collect(own: &[PartOwn], parts: &[PartMeta], idx: usize, sets: &mut [FxHashSet<i32>; 3]) {
            let o = &own[idx];
            for &id in &o.elements { sets[0].insert(id); }
            for &id in &o.conditions { sets[1].insert(id); }
            for &id in &o.geometries { sets[2].insert(id); }
            for &ch in &parts[idx].children {
                collect(own, parts, ch, sets);
            }
        }
        let mut out_parts: Vec<(String, Option<(f64, u8)>)> = Vec::with_capacity(self.parts.len());
        for pi in 0..self.parts.len() {
            let mut sets: [FxHashSet<i32>; 3] = [FxHashSet::default(), FxHashSet::default(), FxHashSet::default()];
            collect(&self.own, &self.parts, pi, &mut sets);
            let mut dim: u8 = 0;
            for kind in 0..3 {
                for id in &sets[kind] {
                    if let Some(&ci) = self.by_id[kind].get(id) {
                        let d = self.cells[kind][ci as usize].dim;
                        if d > dim { dim = d; }
                    }
                }
            }
            let measure = if dim == 0 {
                None
            } else {
                let mut sum = 0.0f64;
                for kind in 0..3 {
                    for id in &sets[kind] {
                        if let Some(&ci) = self.by_id[kind].get(id) {
                            let c = &self.cells[kind][ci as usize];
                            if c.dim == dim { sum += c.value; }
                        }
                    }
                }
                Some((sum, dim))
            };
            out_parts.push((self.parts[pi].path.clone(), measure));
        }
        self.result = Some(PartMeasureResult {
            total,
            boundary,
            parts: out_parts,
            axis: self.axis,
        });
    }
}

#[wasm_bindgen]
impl WasmPartMeasures {
    #[wasm_bindgen(constructor)]
    pub fn new(meta_json: String, node_ids: &[i32], coords: &[f32]) -> Result<WasmPartMeasures, JsValue> {
        let meta: serde_json::Value =
            serde_json::from_str(&meta_json).map_err(|e| JsValue::from_str(&e.to_string()))?;
        let axis = meta["axis"].as_u64().unwrap_or(0) as u8; // 0 none, 1 x, 2 y
        let mut parts = Vec::new();
        if let Some(arr) = meta["parts"].as_array() {
            for p in arr {
                let path = p["path"].as_str().unwrap_or("").to_string();
                let children = p["children"].as_array().map(|a| {
                    a.iter().filter_map(|v| v.as_u64().map(|x| x as usize)).collect()
                }).unwrap_or_default();
                parts.push(PartMeta { path, children });
            }
        }
        let own = (0..parts.len()).map(|_| PartOwn {
            elements: Vec::new(),
            conditions: Vec::new(),
            geometries: Vec::new(),
        }).collect();
        let index = NodeIndex::new(node_ids);
        Ok(WasmPartMeasures {
            inner: HandleState {
                axis,
                index,
                coords: coords.to_vec(),
                cells: [Vec::new(), Vec::new(), Vec::new()],
                by_id: [FxHashMap::default(), FxHashMap::default(), FxHashMap::default()],
                parts,
                own,
                result: None,
            },
        })
    }

    #[wasm_bindgen(js_name = addBlock)]
    pub fn add_block(
        &mut self,
        kind: u32,
        vtk_type: i32,
        count: usize,
        stride: usize,
        entity_ids: &[i32],
        connectivity: &[i32],
    ) {
        if kind >= 3 || count == 0 || stride == 0 { return; }
        let k = kind as usize;
        let dec = decomp(vtk_type);
        if dec.dim == 0 { return; }
        let corners = if dec.corners == 0 { stride } else { dec.corners };
        let axis = self.inner.axis;
        for c in 0..count {
            let base = c * stride;
            if base + corners > connectivity.len() { continue; }
            let mut ids: Vec<u32> = Vec::with_capacity(corners);
            let mut ok = true;
            for kk in 0..corners {
                match self.inner.index.get(connectivity[base + kk]) {
                    Some(idx) => ids.push(idx),
                    None => { ok = false; break; }
                }
            }
            if !ok { continue; }
            let pt = |idx: u32| -> [f64; 3] {
                let o = idx as usize * 3;
                if o + 2 < self.inner.coords.len() {
                    [self.inner.coords[o] as f64, self.inner.coords[o + 1] as f64, self.inner.coords[o + 2] as f64]
                } else {
                    [0.0, 0.0, 0.0]
                }
            };
            let mut m = 0.0f64;
            let mut out_dim = dec.dim;
            if axis != 0 && dec.dim == 3 { continue; }
            if axis != 0 && dec.dim == 2 && !dec.tris.is_empty() {
                for t in dec.tris {
                    let a = pt(ids[t[0] as usize]);
                    let b = pt(ids[t[1] as usize]);
                    let cc = pt(ids[t[2] as usize]);
                    let axis_sum = if axis == 1 {
                        a[1] + b[1] + cc[1]
                    } else {
                        a[0] + b[0] + cc[0]
                    };
                    m += tri_area(a, b, cc) * TWO_PI * (axis_sum / 3.0).abs();
                }
                out_dim = 3;
            } else if axis != 0 && dec.dim == 1 {
                if ids.len() < 2 { continue; }
                let a = pt(ids[0]);
                let e = pt(ids[1]);
                let axis_sum = if axis == 1 { a[1] + e[1] } else { a[0] + e[0] };
                m = dist(a, e) * TWO_PI * (axis_sum / 2.0).abs();
                out_dim = 2;
            } else if dec.dim == 3 && !dec.tets.is_empty() {
                for t in dec.tets {
                    m += tet_volume(
                        pt(ids[t[0] as usize]), pt(ids[t[1] as usize]),
                        pt(ids[t[2] as usize]), pt(ids[t[3] as usize]),
                    );
                }
            } else if dec.dim == 2 && !dec.tris.is_empty() {
                for t in dec.tris {
                    m += tri_area(pt(ids[t[0] as usize]), pt(ids[t[1] as usize]), pt(ids[t[2] as usize]));
                }
            } else if dec.dim == 1 {
                if ids.len() < 2 { continue; }
                m = dist(pt(ids[0]), pt(ids[1]));
            } else {
                continue;
            }
            let eid = entity_ids.get(c).copied().unwrap_or(0);
            if let Some(&idx) = self.inner.by_id[k].get(&eid) {
                let cell = &mut self.inner.cells[k][idx as usize];
                cell.value = m;
                cell.dim = out_dim;
            } else {
                let idx = self.inner.cells[k].len() as u32;
                self.inner.cells[k].push(MeasuredCell { value: m, dim: out_dim });
                self.inner.by_id[k].insert(eid, idx);
            }
        }
    }

    #[wasm_bindgen(js_name = addPart)]
    pub fn add_part(&mut self, index: usize, element_ids: &[i32], condition_ids: &[i32], geometry_ids: &[i32]) {
        if index >= self.inner.own.len() { return; }
        self.inner.own[index] = PartOwn {
            elements: element_ids.to_vec(),
            conditions: condition_ids.to_vec(),
            geometries: geometry_ids.to_vec(),
        };
    }

    #[wasm_bindgen(js_name = finish)]
    pub fn finish(&mut self) {
        self.inner.finish_inner();
    }

    #[wasm_bindgen(js_name = resultJson)]
    pub fn result_json(&self) -> String {
        let Some(r) = &self.inner.result else { return "{}".to_string(); };
        let measure_json = |m: &Option<(f64, u8)>| -> serde_json::Value {
            match m {
                Some((v, d)) => serde_json::json!({ "value": *v, "dimension": *d }),
                None => serde_json::Value::Null,
            }
        };
        let parts: Vec<serde_json::Value> = r.parts.iter().map(|(path, m)| {
            serde_json::json!({ "path": path, "measure": measure_json(m) })
        }).collect();
        let mut obj = serde_json::Map::new();
        obj.insert("total".into(), measure_json(&r.total));
        obj.insert("boundary".into(), measure_json(&r.boundary));
        obj.insert("parts".into(), serde_json::Value::Array(parts));
        if r.axis == 1 {
            obj.insert("revolvedAbout".into(), serde_json::Value::String("x".into()));
        } else if r.axis == 2 {
            obj.insert("revolvedAbout".into(), serde_json::Value::String("y".into()));
        }
        serde_json::Value::Object(obj).to_string()
    }
}

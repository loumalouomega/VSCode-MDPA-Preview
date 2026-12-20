//! Load-case geometry hashing, linear combination and per-entity envelopes,
//! mirroring `computeMeshGeometryHash`, `combineLoadCases` and
//! `computeLoadEnvelope` in `src/parser/loadCaseCombine.ts` (roadmap item 87
//! follow-up): FNV-1a hash over node ids/float64 coordinate bits, id-indexed
//! term sums with gap propagation, and max/min/absMax envelopes naming the
//! 1-based governing source.

use crate::fxhash::NodeIndex;
use serde_json::{json, Value};
use wasm_bindgen::prelude::*;

const FNV_OFFSET: u64 = 0xcbf29ce484222325;
const FNV_PRIME: u64 = 0x100000001b3;

#[inline]
fn mix_byte(h: &mut u64, b: u8) {
    *h ^= b as u64;
    *h = h.wrapping_mul(FNV_PRIME);
}

fn mix_u32(h: &mut u64, n: u32) {
    for shift in [0u32, 8, 16, 24] {
        mix_byte(h, (n >> shift) as u8);
    }
}

fn mix_f64(h: &mut u64, v: f64) {
    let v = if v == 0.0 {
        0.0
    } else if v.is_nan() {
        f64::NAN
    } else {
        v
    };
    for &b in v.to_bits().to_le_bytes().iter() {
        mix_byte(h, b);
    }
}

/// Deterministic 64-bit FNV-1a hex hash of node count, node ids and coordinates.
#[wasm_bindgen(js_name = meshGeometryHash)]
pub fn mesh_geometry_hash(node_count: u32, node_ids: &[i32], coords: &[f32]) -> String {
    let mut h = FNV_OFFSET;
    mix_u32(&mut h, node_count);
    let n = node_count as usize;
    for i in 0..n {
        let id = node_ids.get(i).copied().unwrap_or(0);
        mix_u32(&mut h, id as u32);
        for k in 0..3 {
            let c = coords
                .get(i.saturating_mul(3).saturating_add(k))
                .copied()
                .unwrap_or(f32::NAN) as f64;
            mix_f64(&mut h, c);
        }
    }
    format!("{:016x}", h)
}

struct SourceField {
    index: NodeIndex,
    values: Vec<f64>,
    factor: f64,
}

#[wasm_bindgen]
pub struct WasmLoadCaseTarget {
    ref_ids: Vec<i32>,
    components: usize,
    operation: u8, // 0 combine, 1 envelope
    mode: String,
    sources: Vec<SourceField>,
    out_values: Vec<f64>,
    out_governing: Vec<f64>,
    report_json: String,
    finished: bool,
}

#[inline]
fn get_value(values: &[f64], idx: usize) -> f64 {
    values.get(idx).copied().unwrap_or(f64::NAN)
}

#[wasm_bindgen]
impl WasmLoadCaseTarget {
    #[wasm_bindgen(constructor)]
    pub fn new(meta_json: String, ref_ids: &[i32]) -> Result<WasmLoadCaseTarget, JsValue> {
        let meta: Value =
            serde_json::from_str(&meta_json).map_err(|e| JsValue::from_str(&e.to_string()))?;
        Ok(WasmLoadCaseTarget {
            ref_ids: ref_ids.to_vec(),
            components: meta["components"].as_u64().unwrap_or(0) as usize,
            operation: meta["operation"].as_u64().unwrap_or(0) as u8,
            mode: meta["mode"].as_str().unwrap_or("").to_string(),
            sources: Vec::new(),
            out_values: Vec::new(),
            out_governing: Vec::new(),
            report_json: "{}".to_string(),
            finished: false,
        })
    }

    #[wasm_bindgen(js_name = addSource)]
    pub fn add_source(&mut self, ids: &[i32], values: &[f64], factor: f64) {
        self.sources.push(SourceField {
            index: NodeIndex::new(ids),
            values: values.to_vec(),
            factor,
        });
    }

    #[wasm_bindgen(js_name = finish)]
    pub fn finish(&mut self) {
        if self.finished {
            return;
        }
        self.finished = true;
        let comp = self.components;
        let rows = self.ref_ids.len();
        if self.operation == 0 {
            let mut out = vec![0.0f64; rows.saturating_mul(comp)];
            let mut gaps = 0u64;
            for i in 0..rows {
                let id = self.ref_ids[i];
                for c in 0..comp {
                    let mut sum = 0.0f64;
                    let mut has_gap = false;
                    for src in &self.sources {
                        let Some(row) = src.index.get(id) else {
                            has_gap = true;
                            break;
                        };
                        let idx = (row as usize)
                            .saturating_mul(comp)
                            .saturating_add(c);
                        let v = get_value(&src.values, idx);
                        if !v.is_finite() {
                            has_gap = true;
                            break;
                        }
                        sum += src.factor * v;
                    }
                    let out_idx = i.saturating_mul(comp).saturating_add(c);
                    if has_gap {
                        if let Some(slot) = out.get_mut(out_idx) {
                            *slot = f64::NAN;
                        }
                        gaps += 1;
                    } else if let Some(slot) = out.get_mut(out_idx) {
                        *slot = sum;
                    }
                }
            }
            self.out_values = out;
            self.out_governing = Vec::new();
            self.report_json = json!({ "gaps": gaps }).to_string();
            return;
        }

        let is_min = self.mode == "min";
        let is_max = self.mode == "max";
        let is_abs = self.mode == "absMax";
        let mut out = vec![0.0f64; rows.saturating_mul(comp)];
        let mut gov = vec![0.0f64; rows];
        let mut gaps = 0u64;
        for i in 0..rows {
            let id = self.ref_ids[i];
            let mut best_norm = if is_min {
                f64::INFINITY
            } else {
                f64::NEG_INFINITY
            };
            let mut best_src = 0usize;
            for (s, src) in self.sources.iter().enumerate() {
                let Some(row) = src.index.get(id) else {
                    continue;
                };
                let row = row as usize;
                let mut sq = 0.0f64;
                let mut finite = true;
                for c in 0..comp {
                    let idx = row.saturating_mul(comp).saturating_add(c);
                    let v = get_value(&src.values, idx);
                    if !v.is_finite() {
                        finite = false;
                        break;
                    }
                    sq += v * v;
                }
                if !finite {
                    continue;
                }
                let metric = if comp == 1 {
                    let v = get_value(&src.values, row);
                    if is_abs {
                        v.abs()
                    } else {
                        v
                    }
                } else {
                    sq.sqrt()
                };
                if is_min {
                    if metric < best_norm {
                        best_norm = metric;
                        best_src = s + 1;
                    }
                } else if metric > best_norm {
                    best_norm = metric;
                    best_src = s + 1;
                }
            }
            if best_src == 0 {
                gov[i] = f64::NAN;
                for c in 0..comp {
                    let idx = i.saturating_mul(comp).saturating_add(c);
                    if let Some(slot) = out.get_mut(idx) {
                        *slot = f64::NAN;
                    }
                    gaps += 1;
                }
            } else {
                gov[i] = best_src as f64;
                for c in 0..comp {
                    let mut extreme = if is_min {
                        f64::INFINITY
                    } else {
                        f64::NEG_INFINITY
                    };
                    let mut abs_val = 0.0f64;
                    let mut abs_mag = -1.0f64;
                    let mut any_finite = false;
                    for src in &self.sources {
                        let Some(row) = src.index.get(id) else {
                            continue;
                        };
                        let idx = (row as usize)
                            .saturating_mul(comp)
                            .saturating_add(c);
                        let v = get_value(&src.values, idx);
                        if !v.is_finite() {
                            continue;
                        }
                        any_finite = true;
                        if is_min {
                            if v < extreme {
                                extreme = v;
                            }
                        } else if is_max {
                            if v > extreme {
                                extreme = v;
                            }
                        } else {
                            let av = v.abs();
                            if av > abs_mag {
                                abs_mag = av;
                                abs_val = v;
                            }
                        }
                    }
                    let value = if !any_finite {
                        f64::NAN
                    } else if is_abs {
                        abs_val
                    } else {
                        extreme
                    };
                    let out_idx = i.saturating_mul(comp).saturating_add(c);
                    if let Some(slot) = out.get_mut(out_idx) {
                        *slot = value;
                    }
                }
            }
        }
        self.out_values = out;
        self.out_governing = gov;
        self.report_json = json!({ "gaps": gaps }).to_string();
    }

    #[wasm_bindgen(js_name = resultJson)]
    pub fn result_json(&self) -> String {
        self.report_json.clone()
    }

    #[wasm_bindgen(js_name = values)]
    pub fn values(&self) -> js_sys::Float64Array {
        js_sys::Float64Array::from(self.out_values.as_slice())
    }

    #[wasm_bindgen(js_name = governing)]
    pub fn governing(&self) -> js_sys::Float64Array {
        js_sys::Float64Array::from(self.out_governing.as_slice())
    }
}

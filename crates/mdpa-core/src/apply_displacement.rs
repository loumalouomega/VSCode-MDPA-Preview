//! Nodal displacement application and bounds recomputation, mirroring the
//! coordinate loop of `applyDisplacementModel` in
//! `src/parser/applyDisplacement.ts` (roadmap item 87 follow-up). The host keeps
//! validation, inversion reporting and metadata.

use crate::fxhash::NodeIndex;
use serde_json::{json, Value};
use wasm_bindgen::prelude::*;

#[wasm_bindgen]
pub struct WasmApplyDisplacement {
    out_coords: Vec<f32>,
    bounds_min: [f64; 3],
    bounds_max: [f64; 3],
    report_json: String,
}

#[wasm_bindgen]
impl WasmApplyDisplacement {
    #[wasm_bindgen(constructor)]
    pub fn new(
        meta_json: String,
        node_ids: &[i32],
        coords: &[f32],
        field_ids: &[i32],
        field_values: &[f64],
        scale: f64,
    ) -> Result<WasmApplyDisplacement, JsValue> {
        let meta: Value =
            serde_json::from_str(&meta_json).map_err(|e| JsValue::from_str(&e.to_string()))?;
        let node_count = meta["nodeCount"].as_u64().unwrap_or(0) as usize;
        let components = meta["components"].as_u64().unwrap_or(0) as usize;
        let field_index = NodeIndex::new(field_ids);
        let mut out_coords = vec![0.0f32; node_count.saturating_mul(3)];
        let mut min = [f64::INFINITY; 3];
        let mut max = [f64::NEG_INFINITY; 3];
        let mut missing_count = 0usize;
        let mut first_missing: Vec<i32> = Vec::new();
        for i in 0..node_count {
            let Some(&id) = node_ids.get(i) else {
                missing_count += 1;
                continue;
            };
            let Some(row) = field_index.get(id) else {
                missing_count += 1;
                if first_missing.len() < 5 {
                    first_missing.push(id);
                }
                continue;
            };
            let row = row as usize;
            for k in 0..3 {
                let d = if k < components {
                    field_values
                        .get(row * components + k)
                        .copied()
                        .unwrap_or(f64::NAN)
                } else {
                    0.0
                };
                let base = coords
                    .get(i * 3 + k)
                    .copied()
                    .map(|v| v as f64)
                    .unwrap_or(f64::NAN);
                let p = base + scale * d;
                out_coords[i * 3 + k] = p as f32;
                if p < min[k] {
                    min[k] = p;
                }
                if p > max[k] {
                    max[k] = p;
                }
            }
        }
        if node_count == 0 {
            min = [0.0; 3];
            max = [0.0; 3];
        }
        Ok(WasmApplyDisplacement {
            out_coords,
            bounds_min: min,
            bounds_max: max,
            report_json: json!({
                "missingCount": missing_count,
                "firstMissing": first_missing,
            })
            .to_string(),
        })
    }

    #[wasm_bindgen(js_name = finish)]
    pub fn finish(&mut self) {}

    #[wasm_bindgen(js_name = resultJson)]
    pub fn result_json(&self) -> String {
        self.report_json.clone()
    }

    #[wasm_bindgen(js_name = coords)]
    pub fn coords(&self) -> js_sys::Float32Array {
        js_sys::Float32Array::from(self.out_coords.as_slice())
    }

    #[wasm_bindgen(js_name = boundsMin)]
    pub fn bounds_min(&self) -> js_sys::Float64Array {
        js_sys::Float64Array::from(self.bounds_min.as_slice())
    }

    #[wasm_bindgen(js_name = boundsMax)]
    pub fn bounds_max(&self) -> js_sys::Float64Array {
        js_sys::Float64Array::from(self.bounds_max.as_slice())
    }
}

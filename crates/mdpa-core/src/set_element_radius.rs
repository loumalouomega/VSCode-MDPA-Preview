//! Sphere/particle element radius setting/rescaling (`setElementRadius`),
//! mirroring the candidate collection, existing-RADIUS merge/overwrite and
//! ascending output ordering of `src/parser/setElementRadius.ts` (roadmap item
//! 87 follow-up).

use crate::fxhash::{FxHashMap, FxHashSet};
use serde_json::{json, Value};
use wasm_bindgen::prelude::*;

#[wasm_bindgen]
pub struct WasmSetElementRadius {
    multiply: bool,
    value: f64,
    has_existing: bool,
    scope: Option<FxHashSet<i32>>,
    values: FxHashMap<i32, Option<f64>>,
    candidates: FxHashSet<i32>,
    out_ids: Vec<i32>,
    out_values: Vec<f64>,
    changed: u64,
    report_json: String,
    finished: bool,
}

#[wasm_bindgen]
impl WasmSetElementRadius {
    #[wasm_bindgen(constructor)]
    pub fn new(
        meta_json: String,
        value: f64,
        has_scope: bool,
        scoped_ids: &[i32],
        has_existing: bool,
        existing_ids: &[i32],
        existing_values: &[f64],
    ) -> Result<WasmSetElementRadius, JsValue> {
        let meta: Value =
            serde_json::from_str(&meta_json).map_err(|e| JsValue::from_str(&e.to_string()))?;
        let multiply = meta["multiply"].as_bool().unwrap_or(false);
        let scope = if has_scope {
            let mut set: FxHashSet<i32> = FxHashSet::default();
            set.reserve(scoped_ids.len());
            for &id in scoped_ids {
                set.insert(id);
            }
            Some(set)
        } else {
            None
        };
        let mut values: FxHashMap<i32, Option<f64>> = FxHashMap::default();
        if has_existing {
            values.reserve(existing_ids.len());
            for r in 0..existing_ids.len() {
                values.insert(existing_ids[r], existing_values.get(r).copied());
            }
        }
        Ok(WasmSetElementRadius {
            multiply,
            value,
            has_existing,
            scope,
            values,
            candidates: FxHashSet::default(),
            out_ids: Vec::new(),
            out_values: Vec::new(),
            changed: 0,
            report_json: "{}".to_string(),
            finished: false,
        })
    }

    #[wasm_bindgen(js_name = addBlock)]
    pub fn add_block(&mut self, entity_ids: &[i32]) {
        self.candidates.reserve(entity_ids.len());
        for &id in entity_ids {
            if self
                .scope
                .as_ref()
                .map_or(true, |scope| scope.contains(&id))
            {
                self.candidates.insert(id);
            }
        }
    }

    #[wasm_bindgen(js_name = finish)]
    pub fn finish(&mut self) {
        if self.finished {
            return;
        }
        self.finished = true;
        let mut changed = 0u64;
        if self.multiply {
            if self.has_existing {
                for &id in &self.candidates {
                    if let Some(slot) = self.values.get_mut(&id) {
                        if let Some(prior) = *slot {
                            *slot = Some(prior * self.value);
                            changed += 1;
                        }
                    }
                }
            }
        } else {
            for &id in &self.candidates {
                self.values.insert(id, Some(self.value));
                changed += 1;
            }
        }
        if changed > 0 {
            let mut keys: Vec<i32> = self.values.keys().copied().collect();
            keys.sort_unstable();
            let mut vals: Vec<f64> = Vec::with_capacity(keys.len());
            for id in &keys {
                vals.push(match self.values.get(id) {
                    Some(Some(v)) => *v,
                    _ => f64::NAN,
                });
            }
            self.out_ids = keys;
            self.out_values = vals;
        } else {
            self.out_ids.clear();
            self.out_values.clear();
        }
        self.changed = changed;
        self.report_json = json!({ "changed": changed }).to_string();
    }

    #[wasm_bindgen(js_name = resultJson)]
    pub fn result_json(&self) -> String {
        self.report_json.clone()
    }

    #[wasm_bindgen(js_name = ids)]
    pub fn ids(&self) -> js_sys::Int32Array {
        js_sys::Int32Array::from(self.out_ids.as_slice())
    }

    #[wasm_bindgen(js_name = values)]
    pub fn values(&self) -> js_sys::Float64Array {
        js_sys::Float64Array::from(self.out_values.as_slice())
    }
}

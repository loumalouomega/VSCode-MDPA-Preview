//! Kinematic-pressure unit conversion (`convertFieldUnits`): multiply each
//! source row by a scalar density or by a same-kind positive density field,
//! preserving the source-id / density-id insertion order and duplicate
//! last-wins / gap semantics of `src/parser/fieldDimensions.ts` (roadmap item 87
//! follow-up).

use crate::fxhash::FxHashMap;
use wasm_bindgen::prelude::*;

#[wasm_bindgen]
pub struct WasmFieldConvertUnits {
    ids: Vec<i32>,
    values: Vec<f64>,
}

#[wasm_bindgen]
impl WasmFieldConvertUnits {
    #[wasm_bindgen(constructor)]
    pub fn new(
        use_field: bool,
        density: f64,
        src_ids: &[i32],
        src_values: &[f64],
        density_ids: &[i32],
        density_values: &[f64],
    ) -> WasmFieldConvertUnits {
        if !use_field {
            let mut row_of: FxHashMap<i32, usize> = FxHashMap::default();
            let mut order: Vec<i32> = Vec::new();
            for r in 0..src_ids.len() {
                let id = src_ids[r];
                let before = row_of.len();
                row_of.insert(id, r);
                if row_of.len() != before {
                    order.push(id);
                }
            }
            let mut ids = Vec::with_capacity(order.len());
            let mut values = Vec::with_capacity(order.len());
            for id in order {
                ids.push(id);
                let row = row_of[&id];
                let v = src_values.get(row).copied().unwrap_or(f64::NAN);
                values.push(v * density);
            }
            return WasmFieldConvertUnits { ids, values };
        }

        let mut row_of: FxHashMap<i32, usize> = FxHashMap::default();
        for r in 0..src_ids.len() {
            row_of.insert(src_ids[r], r);
        }
        let mut rho: FxHashMap<i32, f64> = FxHashMap::default();
        let mut rho_order: Vec<i32> = Vec::new();
        for r in 0..density_ids.len() {
            let v = density_values.get(r).copied().unwrap_or(f64::NAN);
            if !(v.is_finite() && v > 0.0) {
                continue;
            }
            let id = density_ids[r];
            let before = rho.len();
            rho.insert(id, v);
            if rho.len() != before {
                rho_order.push(id);
            }
        }
        let mut ids = Vec::new();
        let mut values = Vec::new();
        for id in rho_order {
            let Some(&row) = row_of.get(&id) else {
                continue;
            };
            let Some(&value) = rho.get(&id) else {
                continue;
            };
            let src_v = src_values.get(row).copied().unwrap_or(f64::NAN);
            ids.push(id);
            values.push(src_v * value);
        }
        WasmFieldConvertUnits { ids, values }
    }

    #[wasm_bindgen(js_name = ids)]
    pub fn ids(&self) -> js_sys::Int32Array {
        js_sys::Int32Array::from(self.ids.as_slice())
    }

    #[wasm_bindgen(js_name = values)]
    pub fn values(&self) -> js_sys::Float64Array {
        js_sys::Float64Array::from(self.values.as_slice())
    }
}

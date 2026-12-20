//! Shared-id field comparison statistics, mirroring `compareFieldData` in
//! `src/parser/meshCompare.ts`.

use wasm_bindgen::prelude::*;
use crate::fxhash::{FxHashSet, NodeIndex};

fn within(a: f64, b: f64, atol: f64, rtol: f64) -> bool {
    a == b || (a - b).abs() <= atol + rtol * b.abs()
}

#[wasm_bindgen]
pub struct WasmCompareField {
    result_json: String,
}

#[wasm_bindgen]
impl WasmCompareField {
    #[wasm_bindgen(constructor)]
    pub fn new(
        components: u32,
        atol: f64,
        rtol: f64,
        a_ids: &[i32],
        a_values: &[f64],
        b_ids: &[i32],
        b_values: &[f64],
    ) -> WasmCompareField {
        let c = (components as usize).max(1);
        let row_b = NodeIndex::new(b_ids);
        let mut compared = 0usize;
        let mut only_in_a = 0usize;
        let mut only_in_b = 0usize;
        let mut max_abs = 0.0f64;
        let mut worst_id: Option<i32> = None;
        let mut sum = 0.0f64;
        let mut sum_sq = 0.0f64;
        let mut max_rel = 0.0f64;
        let mut exceeding = 0usize;
        let mut exact = true;
        let mut seen: FxHashSet<i32> = FxHashSet::default();
        for i in 0..a_ids.len() {
            let id = a_ids[i];
            let Some(j) = row_b.get(id) else {
                only_in_a += 1;
                continue;
            };
            let j = j as usize;
            seen.insert(id);
            let mut d2 = 0.0f64;
            let mut nb2 = 0.0f64;
            let mut ok = true;
            let mut same = true;
            for k in 0..c {
                let va = a_values.get(i * c + k).copied().unwrap_or(f64::NAN);
                let vb = b_values.get(j * c + k).copied().unwrap_or(f64::NAN);
                if !va.is_finite() || !vb.is_finite() {
                    ok = false;
                    break;
                }
                d2 += (va - vb) * (va - vb);
                nb2 += vb * vb;
                if va != vb { same = false; }
            }
            if !ok {
                only_in_a += 1;
                continue;
            }
            compared += 1;
            let d = d2.sqrt();
            let nb = nb2.sqrt();
            if !same { exact = false; }
            if d > max_abs {
                max_abs = d;
                worst_id = Some(id);
            }
            sum += d;
            sum_sq += d2;
            if nb > 0.0 {
                let rel = d / nb;
                if rel > max_rel { max_rel = rel; }
            }
            let mut row_within = true;
            for k in 0..c {
                let va = a_values.get(i * c + k).copied().unwrap_or(f64::NAN);
                let vb = b_values.get(j * c + k).copied().unwrap_or(f64::NAN);
                if !within(va, vb, atol, rtol) { row_within = false; }
            }
            if !row_within { exceeding += 1; }
        }
        for &id in b_ids {
            if !seen.contains(&id) { only_in_b += 1; }
        }
        let (mean_abs, rms) = if compared > 0 {
            (sum / compared as f64, (sum_sq / compared as f64).sqrt())
        } else {
            (0.0, 0.0)
        };
        let result = serde_json::json!({
            "compared": compared,
            "onlyInAIds": only_in_a,
            "onlyInBIds": only_in_b,
            "maxAbs": max_abs,
            "worstId": worst_id,
            "meanAbs": mean_abs,
            "rms": rms,
            "maxRel": max_rel,
            "exceeding": exceeding,
            "exact": exact,
        });
        WasmCompareField { result_json: result.to_string() }
    }

    #[wasm_bindgen(js_name = resultJson)]
    pub fn result_json(&self) -> String {
        self.result_json.clone()
    }
}

//! Predicted-vs-reference field comparison statistics and bounded sample rows,
//! mirroring the numeric core of `comparePredictionModels` in
//! `src/parser/predictedField.ts`.

use wasm_bindgen::prelude::*;
use crate::fxhash::{FxHashSet, NodeIndex};

fn field_value(values: &[f64], row: usize, component: usize, comps: usize) -> Option<f64> {
    let idx = row.checked_mul(comps)?.checked_add(component)?;
    let v = *values.get(idx)?;
    if v.is_finite() { Some(v) } else { None }
}

#[wasm_bindgen]
pub struct WasmPredictionCompare {
    result_json: String,
}

#[wasm_bindgen]
impl WasmPredictionCompare {
    #[wasm_bindgen(constructor)]
    pub fn new(
        components: u32,
        limit: u32,
        ref_ids: &[i32],
        ref_values: &[f64],
        pred_ids: &[i32],
        pred_values: &[f64],
    ) -> WasmPredictionCompare {
        let comps = components as usize;
        let limit = limit as usize;
        let pred_rows = NodeIndex::new(pred_ids);
        let mut ref_id_set: FxHashSet<i32> = FxHashSet::default();
        for &id in ref_ids { ref_id_set.insert(id); }
        let mut extra_set: FxHashSet<i32> = FxHashSet::default();
        for &id in pred_ids {
            if !ref_id_set.contains(&id) { extra_set.insert(id); }
        }
        let extra_predicted_entities = extra_set.len();
        let mut matched_entities = 0usize;
        let mut finite_pairs = 0usize;
        let mut missing_predicted_entities = 0usize;
        let mut non_finite_pairs = 0usize;
        let mut sum_error = 0.0f64;
        let mut sum_abs_error = 0.0f64;
        let mut max_abs_error = 0.0f64;
        let mut sum_error_sq = 0.0f64;
        let mut sum_ref_sq = 0.0f64;
        let mut sum_ref = 0.0f64;
        let mut samples: Vec<serde_json::Value> = Vec::new();
        for ref_row in 0..ref_ids.len() {
            let id = ref_ids[ref_row];
            let Some(pred_row) = pred_rows.get(id) else {
                missing_predicted_entities += 1;
                if samples.len() < limit {
                    let refs: Vec<Option<f64>> = (0..comps).map(|c| field_value(ref_values, ref_row, c, comps)).collect();
                    let preds: Vec<Option<f64>> = vec![None; comps];
                    let errs: Vec<Option<f64>> = vec![None; comps];
                    samples.push(serde_json::json!({
                        "entityId": id,
                        "status": "missing-predicted",
                        "reference": refs,
                        "predicted": preds,
                        "error": errs,
                    }));
                }
                continue;
            };
            let pred_row = pred_row as usize;
            matched_entities += 1;
            let mut refs: Vec<Option<f64>> = Vec::with_capacity(comps);
            let mut preds: Vec<Option<f64>> = Vec::with_capacity(comps);
            let mut errs: Vec<Option<f64>> = Vec::with_capacity(comps);
            let mut row_finite = true;
            for c in 0..comps {
                let r = field_value(ref_values, ref_row, c, comps);
                let p = field_value(pred_values, pred_row, c, comps);
                refs.push(r);
                preds.push(p);
                match (r, p) {
                    (Some(rv), Some(pv)) => {
                        let err = pv - rv;
                        errs.push(Some(err));
                        finite_pairs += 1;
                        sum_error += err;
                        sum_abs_error += err.abs();
                        sum_error_sq += err * err;
                        sum_ref_sq += rv * rv;
                        sum_ref += rv;
                        if err.abs() > max_abs_error { max_abs_error = err.abs(); }
                    }
                    _ => {
                        errs.push(None);
                        non_finite_pairs += 1;
                        row_finite = false;
                    }
                }
            }
            if samples.len() < limit {
                samples.push(serde_json::json!({
                    "entityId": id,
                    "status": if row_finite { "matched" } else { "nonfinite" },
                    "reference": refs,
                    "predicted": preds,
                    "error": errs,
                }));
            }
        }
        let reference_mean = if finite_pairs > 0 { Some(sum_ref / finite_pairs as f64) } else { None };
        let mut sum_ref_sq_dev = 0.0f64;
        if let Some(mean) = reference_mean {
            if finite_pairs > 0 {
                for ref_row in 0..ref_ids.len() {
                    let id = ref_ids[ref_row];
                    let Some(pred_row) = pred_rows.get(id) else { continue; };
                    let pred_row = pred_row as usize;
                    for c in 0..comps {
                        let r = field_value(ref_values, ref_row, c, comps);
                        let p = field_value(pred_values, pred_row, c, comps);
                        if r.is_none() || p.is_none() { continue; }
                        let d = r.unwrap() - mean;
                        sum_ref_sq_dev += d * d;
                    }
                }
            }
        }
        let result = serde_json::json!({
            "matchedEntities": matched_entities,
            "finitePairs": finite_pairs,
            "missingPredictedEntities": missing_predicted_entities,
            "extraPredictedEntities": extra_predicted_entities,
            "nonFinitePairs": non_finite_pairs,
            "sumError": sum_error,
            "sumAbsError": sum_abs_error,
            "maxAbsError": max_abs_error,
            "sumErrorSq": sum_error_sq,
            "sumRefSq": sum_ref_sq,
            "sumRef": sum_ref,
            "sumRefSqDev": sum_ref_sq_dev,
            "samples": samples,
        });
        WasmPredictionCompare { result_json: result.to_string() }
    }

    #[wasm_bindgen(js_name = resultJson)]
    pub fn result_json(&self) -> String {
        self.result_json.clone()
    }
}

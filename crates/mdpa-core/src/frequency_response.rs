//! Peak complex displacement/acceleration and modal phase over a nodal
//! amplitude/imaginary field pair, mirroring `displacementPeak` in
//! `src/parser/frequencyResponse.ts` (roadmap item 87 follow-up).

use crate::fxhash::NodeIndex;
use serde_json::Value;
use wasm_bindgen::prelude::*;

#[wasm_bindgen]
pub struct WasmFrequencyPeak {
    disp: f64,
    accel: f64,
    has_phase: bool,
    phase: f64,
}

#[wasm_bindgen]
impl WasmFrequencyPeak {
    #[wasm_bindgen(constructor)]
    pub fn new(
        meta_json: String,
        omega: f64,
        re_ids: &[i32],
        re_values: &[f64],
        im_ids: &[i32],
        im_values: &[f64],
        phase_ids: &[i32],
        phase_values: &[f64],
        scope_ids: &[i32],
    ) -> Result<WasmFrequencyPeak, JsValue> {
        let meta: Value =
            serde_json::from_str(&meta_json).map_err(|e| JsValue::from_str(&e.to_string()))?;
        let w = meta["reComponents"].as_i64().unwrap_or(0);
        let wi = meta["imComponents"].as_i64().unwrap_or(w);
        let phase_components = meta["phaseComponents"].as_i64().unwrap_or(0);
        let has_im = meta["hasIm"].as_bool().unwrap_or(false);
        let has_phase = meta["hasPhase"].as_bool().unwrap_or(false);
        let has_scope = meta["hasNodeSet"].as_bool().unwrap_or(false);
        let im_index = if has_im {
            Some(NodeIndex::new(im_ids))
        } else {
            None
        };
        let phase_index = if has_phase {
            Some(NodeIndex::new(phase_ids))
        } else {
            None
        };
        let scope_index = if has_scope {
            Some(NodeIndex::new(scope_ids))
        } else {
            None
        };
        let w_count = if w > 0 { w as usize } else { 0 };
        let mut best = 0.0f64;
        let mut best_phase: Option<f64> = None;
        for i in 0..re_ids.len() {
            let id = re_ids[i];
            if let Some(scope) = &scope_index {
                if scope.get(id).is_none() {
                    continue;
                }
            }
            let mut s = 0.0f64;
            let mut dom_comp: i64 = 0;
            let mut dom_val: f64 = -1.0;
            let base = (i as i64).saturating_mul(w);
            for c in 0..w_count {
                let c64 = c as i64;
                let ridx = base.saturating_add(c64);
                let rv = if ridx >= 0 && (ridx as usize) < re_values.len() {
                    re_values[ridx as usize]
                } else {
                    0.0
                };
                let ivv = if has_im {
                    let row = im_index
                        .as_ref()
                        .and_then(|ix| ix.get(id))
                        .map(|r| r as i64)
                        .unwrap_or(-1);
                    let iidx = row.saturating_mul(wi).saturating_add(c64);
                    if iidx >= 0 && (iidx as usize) < im_values.len() {
                        im_values[iidx as usize]
                    } else {
                        0.0
                    }
                } else {
                    0.0
                };
                s += rv * rv + ivv * ivv;
                let arv = rv.abs();
                if arv > dom_val {
                    dom_val = arv;
                    dom_comp = c64;
                }
            }
            let amp = s.sqrt();
            if amp > best {
                best = amp;
                if has_phase {
                    let pi = phase_index
                        .as_ref()
                        .and_then(|ix| ix.get(id))
                        .map(|r| r as i64)
                        .unwrap_or(-1);
                    let pv = if pi >= 0 {
                        let pidx = pi
                            .saturating_mul(phase_components)
                            .saturating_add(dom_comp);
                        if pidx >= 0 && (pidx as usize) < phase_values.len() {
                            Some(phase_values[pidx as usize])
                        } else {
                            None
                        }
                    } else {
                        None
                    };
                    best_phase = match pv {
                        Some(v) if v.is_finite() => Some(v),
                        _ => None,
                    };
                }
            }
        }
        Ok(WasmFrequencyPeak {
            disp: best,
            accel: omega * omega * best,
            has_phase: has_phase && best_phase.is_some(),
            phase: best_phase.unwrap_or(0.0),
        })
    }

    #[wasm_bindgen(js_name = disp)]
    pub fn disp(&self) -> f64 {
        self.disp
    }

    #[wasm_bindgen(js_name = accel)]
    pub fn accel(&self) -> f64 {
        self.accel
    }

    #[wasm_bindgen(js_name = hasPhase)]
    pub fn has_phase(&self) -> bool {
        self.has_phase
    }

    #[wasm_bindgen(js_name = phaseRad)]
    pub fn phase_rad(&self) -> f64 {
        self.phase
    }
}

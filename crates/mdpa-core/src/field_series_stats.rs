//! Streaming per-entity temporal statistics over field frames, mirroring the
//! accumulation and finalisation loops of `temporalStatisticsSeries` in
//! `src/parser/fieldSeriesStats.ts` (roadmap item 87 follow-up): entity-first
//! insertion order, finite-only scalar/magnitude/component selection,
//! time-weighted sums, min/max/timeOfMax, gaps and mean/std/rms outputs.

use kkss_common::field_component::Component;
use crate::mesh_edit::{edit_api, getters, parse_json};
use crate::fxhash::FxHashMap;
use serde_json::json;
use wasm_bindgen::prelude::*;

struct EntityAccum {
    id: i32,
    min: f64,
    max: f64,
    time_of_max: f64,
    w_sum: f64,
    w_val_sum: f64,
    w_val_sq_sum: f64,
    present: u64,
}

#[wasm_bindgen]
pub struct WasmTemporalStats {
    component: Component,
    slots: FxHashMap<i32, u32>,
    accums: Vec<EntityAccum>,
    out_ids: Vec<i32>,
    out_min: Vec<f64>,
    out_max: Vec<f64>,
    out_time_of_max: Vec<f64>,
    out_mean: Vec<f64>,
    out_std: Vec<f64>,
    out_rms: Vec<f64>,
    out_gaps: Vec<f64>,
    report_json: String,
    finished: bool,
}

edit_api!(WasmTemporalStats: result);

getters!(WasmTemporalStats {
    ids: Int32Array = out_ids,
    minValues: Float64Array = out_min,
    maxValues: Float64Array = out_max,
    timeOfMaxValues: Float64Array = out_time_of_max,
    meanValues: Float64Array = out_mean,
    stdValues: Float64Array = out_std,
    rmsValues: Float64Array = out_rms,
    gapsValues: Float64Array = out_gaps,
});

#[wasm_bindgen]
impl WasmTemporalStats {
    #[wasm_bindgen(constructor)]
    pub fn new(meta_json: String) -> Result<WasmTemporalStats, JsValue> {
        let meta = parse_json(&meta_json)?;
        let component = Component::parse(meta["component"].as_str().unwrap_or("mag"));
        Ok(WasmTemporalStats {
            component,
            slots: FxHashMap::default(),
            accums: Vec::new(),
            out_ids: Vec::new(),
            out_min: Vec::new(),
            out_max: Vec::new(),
            out_time_of_max: Vec::new(),
            out_mean: Vec::new(),
            out_std: Vec::new(),
            out_rms: Vec::new(),
            out_gaps: Vec::new(),
            report_json: "{}".to_string(),
            finished: false,
        })
    }

    #[wasm_bindgen(js_name = addFrame)]
    pub fn add_frame(
        &mut self,
        components: i32,
        time: f64,
        weight: f64,
        ids: &[i32],
        values: &[f64],
    ) {
        if self.finished {
            return;
        }
        if self.slots.is_empty() && !ids.is_empty() {
            self.slots.reserve(ids.len());
            self.accums.reserve(ids.len());
        }
        let value = self.component.of_rows(components.max(0) as usize);
        for i in 0..ids.len() {
            let id = ids[i];
            let val = value.at(values, i);
            if !val.is_finite() {
                continue;
            }
            let slot = match self.slots.get(&id) {
                Some(&s) => s as usize,
                None => {
                    let s = self.accums.len();
                    self.accums.push(EntityAccum {
                        id,
                        min: val,
                        max: val,
                        time_of_max: time,
                        w_sum: 0.0,
                        w_val_sum: 0.0,
                        w_val_sq_sum: 0.0,
                        present: 0,
                    });
                    self.slots.insert(id, s as u32);
                    s
                }
            };
            let acc = &mut self.accums[slot];
            if val < acc.min {
                acc.min = val;
            }
            if val > acc.max {
                acc.max = val;
                acc.time_of_max = time;
            }
            acc.w_sum += weight;
            acc.w_val_sum += weight * val;
            acc.w_val_sq_sum += weight * val * val;
            acc.present += 1;
        }
    }

    #[wasm_bindgen(js_name = finish)]
    pub fn finish(&mut self, frames_processed: u32, missing_field_frames: u32) {
        if self.finished {
            return;
        }
        self.finished = true;
        let n = self.accums.len();
        let mut ids = Vec::with_capacity(n);
        let mut min_arr = vec![0.0f64; n];
        let mut max_arr = vec![0.0f64; n];
        let mut time_arr = vec![0.0f64; n];
        let mut mean_arr = vec![0.0f64; n];
        let mut std_arr = vec![0.0f64; n];
        let mut rms_arr = vec![0.0f64; n];
        let mut gaps_arr = vec![0.0f64; n];
        let fp = frames_processed as f64;
        let mf = missing_field_frames as f64;
        let mut total_gaps = mf * n as f64;
        for (i, acc) in self.accums.iter().enumerate() {
            ids.push(acc.id);
            let present = acc.present as f64;
            let entity_gaps = (fp - present).max(0.0);
            total_gaps += (fp - mf - present).max(0.0);
            gaps_arr[i] = entity_gaps;
            if acc.present == 0 || !(acc.w_sum > 0.0) {
                min_arr[i] = f64::NAN;
                max_arr[i] = f64::NAN;
                time_arr[i] = f64::NAN;
                mean_arr[i] = f64::NAN;
                std_arr[i] = f64::NAN;
                rms_arr[i] = f64::NAN;
                continue;
            }
            let mean = acc.w_val_sum / acc.w_sum;
            let mean_sq = acc.w_val_sq_sum / acc.w_sum;
            let variance = (mean_sq - mean * mean).max(0.0);
            min_arr[i] = acc.min;
            max_arr[i] = acc.max;
            time_arr[i] = acc.time_of_max;
            mean_arr[i] = mean;
            std_arr[i] = variance.sqrt();
            rms_arr[i] = mean_sq.max(0.0).sqrt();
        }
        self.out_ids = ids;
        self.out_min = min_arr;
        self.out_max = max_arr;
        self.out_time_of_max = time_arr;
        self.out_mean = mean_arr;
        self.out_std = std_arr;
        self.out_rms = rms_arr;
        self.out_gaps = gaps_arr;
        self.report_json = json!({ "gapCount": total_gaps }).to_string();
    }
}

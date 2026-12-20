//! Streaming per-entity temporal statistics over field frames, mirroring the
//! accumulation and finalisation loops of `temporalStatisticsSeries` in
//! `src/parser/fieldSeriesStats.ts` (roadmap item 87 follow-up): entity-first
//! insertion order, finite-only scalar/magnitude/component selection,
//! time-weighted sums, min/max/timeOfMax, gaps and mean/std/rms outputs.

use crate::fxhash::FxHashMap;
use serde_json::{json, Value};
use wasm_bindgen::prelude::*;

#[derive(Clone, Copy)]
enum CompSpec {
    Mag,
    Num(f64),
}

#[derive(Clone, Copy)]
enum Kind {
    Scalar,
    Mag,
    Column { offset: i64 },
    ConstZero,
    AllNan,
}

fn parse_component(text: &str) -> CompSpec {
    if text == "mag" {
        return CompSpec::Mag;
    }
    let v = match text {
        "Infinity" => f64::INFINITY,
        "-Infinity" => f64::NEG_INFINITY,
        "NaN" => f64::NAN,
        other => other.parse::<f64>().unwrap_or(f64::NAN),
    };
    CompSpec::Num(v)
}

fn make_kind(components: i32, comp: CompSpec) -> Kind {
    if components <= 1 {
        return Kind::Scalar;
    }
    match comp {
        CompSpec::Mag => Kind::Mag,
        CompSpec::Num(v) => {
            if v.is_nan() || v >= components as f64 {
                Kind::ConstZero
            } else if !v.is_finite() || v.fract() != 0.0 || v < i64::MIN as f64 {
                Kind::AllNan
            } else {
                Kind::Column {
                    offset: v as i64,
                }
            }
        }
    }
}

#[inline(always)]
fn get_value(values: &[f64], idx: i64) -> f64 {
    if idx < 0 || (idx as u64) >= values.len() as u64 {
        return f64::NAN;
    }
    values[idx as usize]
}

#[inline(always)]
fn scalar_at(kind: Kind, values: &[f64], c: usize, i: usize) -> f64 {
    match kind {
        Kind::Scalar => get_value(values, i as i64),
        Kind::Mag => {
            let base = (i as i64).saturating_mul(c as i64);
            let mut sum = 0.0f64;
            for k in 0..c {
                let v = get_value(values, base.saturating_add(k as i64));
                sum += v * v;
            }
            sum.sqrt()
        }
        Kind::Column { offset } => {
            let idx = (i as i64).saturating_mul(c as i64).saturating_add(offset);
            get_value(values, idx)
        }
        Kind::ConstZero => 0.0,
        Kind::AllNan => f64::NAN,
    }
}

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
    comp_spec: CompSpec,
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

#[wasm_bindgen]
impl WasmTemporalStats {
    #[wasm_bindgen(constructor)]
    pub fn new(meta_json: String) -> Result<WasmTemporalStats, JsValue> {
        let meta: Value =
            serde_json::from_str(&meta_json).map_err(|e| JsValue::from_str(&e.to_string()))?;
        let comp_spec = parse_component(meta["component"].as_str().unwrap_or("mag"));
        Ok(WasmTemporalStats {
            comp_spec,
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
        let kind = make_kind(components, self.comp_spec);
        let c = components as usize;
        for i in 0..ids.len() {
            let id = ids[i];
            let val = scalar_at(kind, values, c, i);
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

    #[wasm_bindgen(js_name = resultJson)]
    pub fn result_json(&self) -> String {
        self.report_json.clone()
    }

    #[wasm_bindgen(js_name = ids)]
    pub fn ids(&self) -> js_sys::Int32Array {
        js_sys::Int32Array::from(self.out_ids.as_slice())
    }

    #[wasm_bindgen(js_name = minValues)]
    pub fn min_values(&self) -> js_sys::Float64Array {
        js_sys::Float64Array::from(self.out_min.as_slice())
    }

    #[wasm_bindgen(js_name = maxValues)]
    pub fn max_values(&self) -> js_sys::Float64Array {
        js_sys::Float64Array::from(self.out_max.as_slice())
    }

    #[wasm_bindgen(js_name = timeOfMaxValues)]
    pub fn time_of_max_values(&self) -> js_sys::Float64Array {
        js_sys::Float64Array::from(self.out_time_of_max.as_slice())
    }

    #[wasm_bindgen(js_name = meanValues)]
    pub fn mean_values(&self) -> js_sys::Float64Array {
        js_sys::Float64Array::from(self.out_mean.as_slice())
    }

    #[wasm_bindgen(js_name = stdValues)]
    pub fn std_values(&self) -> js_sys::Float64Array {
        js_sys::Float64Array::from(self.out_std.as_slice())
    }

    #[wasm_bindgen(js_name = rmsValues)]
    pub fn rms_values(&self) -> js_sys::Float64Array {
        js_sys::Float64Array::from(self.out_rms.as_slice())
    }

    #[wasm_bindgen(js_name = gapsValues)]
    pub fn gaps_values(&self) -> js_sys::Float64Array {
        js_sys::Float64Array::from(self.out_gaps.as_slice())
    }
}

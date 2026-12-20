//! Field value conditioning (`clamp` / `normalize` / `standardize`) over a
//! component or vector magnitude scope, mirroring the values/stats loops of
//! `conditionFieldModel` in `src/parser/fieldManage.ts` (roadmap item 87
//! follow-up): finite-only statistics with two-pass population variance,
//! per-component / magnitude transforms, NaN ignore/replace/fail policies and
//! output buffers (including gaps and undefined tail rows).

use serde_json::{json, Value};
use wasm_bindgen::prelude::*;

#[derive(Clone, Copy)]
struct Stat {
    min: f64,
    max: f64,
    mean: f64,
    std: f64,
}

const CONST_NORMALIZE_NOTE: &str =
    "A constant (or all non-finite) input has no range to normalize; the target lower bound was written.";
const ZERO_STD_NOTE: &str = "Zero standard deviation; 0 was written.";

fn finish(values: &[f64]) -> Stat {
    if values.is_empty() {
        return Stat {
            min: f64::NAN,
            max: f64::NAN,
            mean: f64::NAN,
            std: f64::NAN,
        };
    }
    let mut min = f64::INFINITY;
    let mut max = f64::NEG_INFINITY;
    let mut sum = 0.0f64;
    for &v in values {
        if v < min {
            min = v;
        }
        if v > max {
            max = v;
        }
        sum += v;
    }
    let n = values.len() as f64;
    let mean = sum / n;
    let mut ss = 0.0f64;
    for &v in values {
        let d = v - mean;
        ss += d * d;
    }
    Stat {
        min,
        max,
        mean,
        std: (ss / n).sqrt(),
    }
}

fn push_transform_note(mode: u8, stat: &Stat, notes: &mut Vec<String>) {
    if mode == 1 && !(stat.max - stat.min > 0.0) {
        notes.push(CONST_NORMALIZE_NOTE.to_string());
    } else if mode == 2 && !(stat.std > 0.0) {
        notes.push(ZERO_STD_NOTE.to_string());
    }
}

fn js_max(a: f64, b: f64) -> f64 {
    if a.is_nan() || b.is_nan() {
        f64::NAN
    } else if a == 0.0 && b == 0.0 {
        if a.is_sign_positive() || b.is_sign_positive() {
            0.0
        } else {
            -0.0
        }
    } else if a > b {
        a
    } else {
        b
    }
}

fn js_min(a: f64, b: f64) -> f64 {
    if a.is_nan() || b.is_nan() {
        f64::NAN
    } else if a == 0.0 && b == 0.0 {
        if a.is_sign_negative() || b.is_sign_negative() {
            -0.0
        } else {
            0.0
        }
    } else if a < b {
        a
    } else {
        b
    }
}

fn apply_transform(mode: u8, x: f64, stat: &Stat, lo: f64, hi: f64) -> f64 {
    match mode {
        0 => js_min(js_max(x, lo), hi),
        1 => {
            let span = stat.max - stat.min;
            if !(span > 0.0) {
                lo
            } else {
                lo + ((x - stat.min) / span) * (hi - lo)
            }
        }
        2 => {
            if !(stat.std > 0.0) {
                0.0
            } else {
                (x - stat.mean) / stat.std
            }
        }
        _ => x,
    }
}

fn get_value(values: &[f64], idx: usize) -> f64 {
    values.get(idx).copied().unwrap_or(f64::NAN)
}

fn write_out(out: &mut [f64], idx: usize, value: f64) {
    if let Some(slot) = out.get_mut(idx) {
        *slot = value;
    }
}

#[wasm_bindgen]
pub struct WasmConditionField {
    out: Vec<f64>,
    stats_flat: Vec<f64>,
    notes: Vec<String>,
    fail_index: Option<u64>,
}

#[wasm_bindgen]
impl WasmConditionField {
    #[wasm_bindgen(constructor)]
    pub fn new(meta_json: String, values: &[f64]) -> Result<WasmConditionField, JsValue> {
        let meta: Value =
            serde_json::from_str(&meta_json).map_err(|e| JsValue::from_str(&e.to_string()))?;
        let rows = meta["rows"].as_u64().unwrap_or(0) as usize;
        let c = meta["components"].as_u64().unwrap_or(1).max(1) as usize;
        let mode = meta["mode"].as_u64().unwrap_or(0) as u8;
        let lo = meta["lo"].as_f64().unwrap_or(0.0);
        let hi = meta["hi"].as_f64().unwrap_or(1.0);
        let as_magnitude = meta["asMagnitude"].as_bool().unwrap_or(false);
        let policy = meta["nanPolicy"].as_u64().unwrap_or(0) as u8;
        let repl = meta["nanReplacement"].as_f64().unwrap_or(0.0);

        if policy == 2 {
            let total = rows.saturating_mul(c);
            for idx in 0..total {
                if !get_value(values, idx).is_finite() {
                    return Ok(WasmConditionField {
                        out: Vec::new(),
                        stats_flat: Vec::new(),
                        notes: Vec::new(),
                        fail_index: Some(idx as u64),
                    });
                }
            }
        }

        let mut out = vec![0.0f64; values.len()];
        let mut notes: Vec<String> = Vec::new();
        let mut stats: Vec<Stat> = Vec::new();

        if as_magnitude {
            let mut mags = vec![0.0f64; rows];
            let mut row_finite = vec![false; rows];
            let mut finite: Vec<f64> = Vec::new();
            for i in 0..rows {
                let base = i.saturating_mul(c);
                let mut s = 0.0f64;
                let mut ok = true;
                for k in 0..c {
                    let v = get_value(values, base.saturating_add(k));
                    if !v.is_finite() {
                        ok = false;
                    }
                    s += v * v;
                }
                row_finite[i] = ok;
                mags[i] = s.sqrt();
                if ok {
                    finite.push(mags[i]);
                }
            }
            let stat = finish(&finite);
            stats.push(stat);
            push_transform_note(mode, &stat, &mut notes);
            for i in 0..rows {
                let base = i.saturating_mul(c);
                for k in 0..c {
                    let idx = base.saturating_add(k);
                    let v = get_value(values, idx);
                    let value = if !row_finite[i] {
                        if policy == 1 && !v.is_finite() {
                            repl
                        } else {
                            v
                        }
                    } else if mags[i] > 0.0 {
                        v * (apply_transform(mode, mags[i], &stat, lo, hi) / mags[i])
                    } else {
                        0.0
                    };
                    write_out(&mut out, idx, value);
                }
            }
        } else {
            for k in 0..c {
                let mut col: Vec<f64> = Vec::new();
                for i in 0..rows {
                    let v = get_value(values, i.saturating_mul(c).saturating_add(k));
                    if v.is_finite() {
                        col.push(v);
                    }
                }
                let stat = finish(&col);
                stats.push(stat);
                push_transform_note(mode, &stat, &mut notes);
                for i in 0..rows {
                    let idx = i.saturating_mul(c).saturating_add(k);
                    let v = get_value(values, idx);
                    let value = if v.is_finite() {
                        apply_transform(mode, v, &stat, lo, hi)
                    } else if policy == 1 {
                        repl
                    } else {
                        v
                    };
                    write_out(&mut out, idx, value);
                }
            }
        }

        let mut stats_flat = Vec::with_capacity(stats.len() * 4);
        for s in &stats {
            stats_flat.push(s.min);
            stats_flat.push(s.max);
            stats_flat.push(s.mean);
            stats_flat.push(s.std);
        }

        Ok(WasmConditionField {
            out,
            stats_flat,
            notes,
            fail_index: None,
        })
    }

    #[wasm_bindgen(js_name = conditionedValues)]
    pub fn conditioned_values(&self) -> js_sys::Float64Array {
        js_sys::Float64Array::from(self.out.as_slice())
    }

    #[wasm_bindgen(js_name = statsValues)]
    pub fn stats_values(&self) -> js_sys::Float64Array {
        js_sys::Float64Array::from(self.stats_flat.as_slice())
    }

    #[wasm_bindgen(js_name = reportJson)]
    pub fn report_json(&self) -> String {
        json!({
            "failIndex": self.fail_index,
            "notes": self.notes,
        })
        .to_string()
    }
}

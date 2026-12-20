//! Field histogram binning (`computeFieldHistogram`), mirroring the range and
//! equal-width bin loops of `src/parser/fieldHistogram.ts` (roadmap item 87
//! follow-up): scalar / vector-magnitude / component selection, finite-only
//! range, one-bin constant fields, gaps and edges.

use serde_json::{json, Value};
use wasm_bindgen::prelude::*;

#[wasm_bindgen]
pub struct WasmFieldHistogram {
    result_json: String,
    edges: Vec<f64>,
    counts: Vec<f64>,
}

#[derive(Clone, Copy)]
enum Kind {
    Scalar,
    Mag,
    Column { offset: i64 },
    ConstZero,
    AllNan,
}

fn make_kind(c: usize, component: &Value) -> Kind {
    if c <= 1 {
        return Kind::Scalar;
    }
    match component.as_str() {
        Some("mag") | None => Kind::Mag,
        Some(text) => {
            let comp = match text {
                "Infinity" => f64::INFINITY,
                "-Infinity" => f64::NEG_INFINITY,
                "NaN" => f64::NAN,
                other => other.parse::<f64>().unwrap_or(f64::NAN),
            };
            if comp.is_nan() || comp >= c as f64 {
                Kind::ConstZero
            } else if !comp.is_finite() || comp.fract() != 0.0 {
                Kind::AllNan
            } else if comp < i64::MIN as f64 {
                Kind::AllNan
            } else {
                Kind::Column {
                    offset: comp as i64,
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

fn run_all<F: Fn(usize) -> f64>(
    rows: usize,
    n_bins: usize,
    scalar_at: F,
) -> (f64, f64, Vec<f64>, Vec<f64>, u64, u64) {
    let mut min = f64::INFINITY;
    let mut max = f64::NEG_INFINITY;
    for i in 0..rows {
        let s = scalar_at(i);
        if !s.is_finite() {
            continue;
        }
        if s < min {
            min = s;
        }
        if s > max {
            max = s;
        }
    }
    if !min.is_finite() {
        min = 0.0;
        max = 0.0;
    }

    let mut total = 0u64;
    let mut gaps = 0u64;
    let mut edges: Vec<f64>;
    let mut counts: Vec<f64>;
    if !(max > min) {
        for i in 0..rows {
            if scalar_at(i).is_finite() {
                total += 1;
            } else {
                gaps += 1;
            }
        }
        edges = vec![min, max];
        counts = vec![total as f64];
    } else {
        counts = vec![0.0; n_bins];
        let width = (max - min) / n_bins as f64;
        for i in 0..rows {
            let s = scalar_at(i);
            if !s.is_finite() {
                gaps += 1;
                continue;
            }
            total += 1;
            let raw = ((s - min) / width).floor();
            let b = if raw < 0.0 {
                0usize
            } else if raw >= n_bins as f64 {
                n_bins - 1
            } else {
                raw as usize
            };
            counts[b] += 1.0;
        }
        edges = Vec::with_capacity(n_bins + 1);
        for i in 0..=n_bins {
            edges.push(min + (width * i as f64));
        }
        edges[n_bins] = max;
    }
    (min, max, edges, counts, total, gaps)
}

#[wasm_bindgen]
impl WasmFieldHistogram {
    #[wasm_bindgen(constructor)]
    pub fn new(meta_json: String, values: &[f64]) -> Result<WasmFieldHistogram, JsValue> {
        let meta: Value =
            serde_json::from_str(&meta_json).map_err(|e| JsValue::from_str(&e.to_string()))?;
        let rows = meta["rows"].as_u64().unwrap_or(0) as usize;
        let c = meta["components"].as_u64().unwrap_or(1) as usize;
        let component = meta.get("component").cloned().unwrap_or(json!("mag"));
        let kind = make_kind(c, &component);
        let n_bins = meta["nBins"].as_u64().unwrap_or(40).max(1) as usize;
        let n_bins = n_bins.min(200);

        let (min, max, edges, counts, total, gaps) = match kind {
            Kind::Scalar => run_all(rows, n_bins, |i| {
                values.get(i).copied().unwrap_or(f64::NAN)
            }),
            Kind::Mag => {
                let c64 = c as i64;
                run_all(rows, n_bins, |i| {
                    let base = (i as i64).saturating_mul(c64);
                    let mut sum = 0.0f64;
                    for k in 0..c {
                        let v = get_value(values, base.saturating_add(k as i64));
                        sum += v * v;
                    }
                    sum.sqrt()
                })
            }
            Kind::Column { offset } => {
                let c64 = c as i64;
                run_all(rows, n_bins, |i| {
                    let idx = (i as i64).saturating_mul(c64).saturating_add(offset);
                    get_value(values, idx)
                })
            }
            Kind::ConstZero => run_all(rows, n_bins, |_| 0.0),
            Kind::AllNan => run_all(rows, n_bins, |_| f64::NAN),
        };
        let report = json!({
            "min": min,
            "max": max,
            "total": total,
            "gaps": gaps,
        });
        Ok(WasmFieldHistogram {
            result_json: report.to_string(),
            edges,
            counts,
        })
    }

    #[wasm_bindgen(js_name = resultJson)]
    pub fn result_json(&self) -> String {
        self.result_json.clone()
    }

    #[wasm_bindgen(js_name = edges)]
    pub fn edges(&self) -> js_sys::Float64Array {
        js_sys::Float64Array::from(self.edges.as_slice())
    }

    #[wasm_bindgen(js_name = counts)]
    pub fn counts(&self) -> js_sys::Float64Array {
        js_sys::Float64Array::from(self.counts.as_slice())
    }
}

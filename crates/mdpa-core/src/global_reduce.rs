//! Field global reductions (min/max/abs extremes/mean/std/sum/count/median
//! quantiles) over scalar fields or vector magnitudes, mirroring `reduceValues`
//! and the field-series side of `computeGlobal` in `src/parser/globalReduce.ts`
//! (roadmap item 87 follow-up).

use std::cmp::Ordering;
use wasm_bindgen::prelude::*;

#[inline(always)]
fn get_value(values: &[f64], idx: usize) -> f64 {
    values.get(idx).copied().unwrap_or(f64::NAN)
}

#[inline(always)]
fn min_better(v: f64, m: f64) -> bool {
    v < m || (v == 0.0 && m == 0.0 && v.is_sign_negative())
}

#[inline(always)]
fn max_better(v: f64, m: f64) -> bool {
    v > m || (v == 0.0 && m == 0.0 && m.is_sign_negative())
}

fn for_each_scalar<F: FnMut(f64)>(
    rows: usize,
    components: i32,
    values: &[f64],
    mut visit: F,
) {
    if components <= 1 {
        for i in 0..rows {
            let v = get_value(values, i);
            if v.is_finite() {
                visit(v);
            }
        }
        return;
    }
    let c = components as usize;
    for i in 0..rows {
        let base = i.saturating_mul(c);
        let mut sum = 0.0f64;
        let mut ok = true;
        for k in 0..c {
            let v = get_value(values, base.saturating_add(k));
            if !v.is_finite() {
                ok = false;
                break;
            }
            sum += v * v;
        }
        if ok {
            let m = sum.sqrt();
            if m.is_finite() {
                visit(m);
            }
        }
    }
}

fn quantile_sorted(sorted: &[f64], q: f64) -> f64 {
    let idx = q * (sorted.len() as f64 - 1.0);
    let lo = idx.floor();
    let hi = idx.ceil();
    let lo_i = lo as usize;
    let hi_i = hi as usize;
    if lo == hi {
        sorted[lo_i]
    } else {
        sorted[lo_i] + (idx - lo) * (sorted[hi_i] - sorted[lo_i])
    }
}

fn sorted_finite(rows: usize, components: i32, values: &[f64]) -> Vec<f64> {
    let mut finite: Vec<f64> = Vec::new();
    for_each_scalar(rows, components, values, |v| finite.push(v));
    finite.sort_by(|a, b| a.partial_cmp(b).unwrap_or(Ordering::Equal));
    finite
}

#[wasm_bindgen(js_name = reduceFieldValues)]
pub fn reduce_field_values(
    rows: u32,
    components: i32,
    values: &[f64],
    reduction: &str,
) -> f64 {
    let rows = rows as usize;
    match reduction {
        "count" => {
            let mut n = 0u64;
            for_each_scalar(rows, components, values, |_| n += 1);
            n as f64
        }
        "sum" => {
            let mut n = 0u64;
            let mut sum = 0.0f64;
            for_each_scalar(rows, components, values, |v| {
                n += 1;
                sum += v;
            });
            if n == 0 {
                f64::NAN
            } else {
                sum
            }
        }
        "mean" => {
            let mut n = 0u64;
            let mut sum = 0.0f64;
            for_each_scalar(rows, components, values, |v| {
                n += 1;
                sum += v;
            });
            if n == 0 {
                f64::NAN
            } else {
                sum / n as f64
            }
        }
        "min" => {
            let mut m = f64::INFINITY;
            for_each_scalar(rows, components, values, |v| {
                if min_better(v, m) {
                    m = v;
                }
            });
            if m == f64::INFINITY {
                f64::NAN
            } else {
                m
            }
        }
        "max" => {
            let mut m = f64::NEG_INFINITY;
            for_each_scalar(rows, components, values, |v| {
                if max_better(v, m) {
                    m = v;
                }
            });
            if m == f64::NEG_INFINITY {
                f64::NAN
            } else {
                m
            }
        }
        "minAbs" => {
            let mut m = f64::INFINITY;
            for_each_scalar(rows, components, values, |v| {
                let a = v.abs();
                if min_better(a, m) {
                    m = a;
                }
            });
            if m == f64::INFINITY {
                f64::NAN
            } else {
                m
            }
        }
        "maxAbs" => {
            let mut m = f64::NEG_INFINITY;
            for_each_scalar(rows, components, values, |v| {
                let a = v.abs();
                if max_better(a, m) {
                    m = a;
                }
            });
            if m == f64::NEG_INFINITY {
                f64::NAN
            } else {
                m
            }
        }
        "std" => {
            let mut finite: Vec<f64> = Vec::new();
            for_each_scalar(rows, components, values, |v| finite.push(v));
            if finite.is_empty() {
                return f64::NAN;
            }
            let mut sum = 0.0f64;
            for &v in &finite {
                sum += v;
            }
            let mean = sum / finite.len() as f64;
            let mut sq = 0.0f64;
            for &v in &finite {
                let d = v - mean;
                sq += d * d;
            }
            (sq / finite.len() as f64).sqrt()
        }
        "median" | "q1" | "q3" => {
            let sorted = sorted_finite(rows, components, values);
            if sorted.is_empty() {
                return f64::NAN;
            }
            let q = if reduction == "median" {
                0.5
            } else if reduction == "q1" {
                0.25
            } else {
                0.75
            };
            quantile_sorted(&sorted, q)
        }
        "iqr" => {
            let sorted = sorted_finite(rows, components, values);
            if sorted.is_empty() {
                return f64::NAN;
            }
            quantile_sorted(&sorted, 0.75) - quantile_sorted(&sorted, 0.25)
        }
        _ => f64::NAN,
    }
}

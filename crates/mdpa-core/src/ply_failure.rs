//! Per-ply composite failure indices (max-stress, Tsai-Wu, reserve factors),
//! mirroring the row loop of `plyFailureModel` in `src/parser/plyFailure.ts`
//! (roadmap item 87 follow-up): symmetric tensor extraction from an explicit
//! layout/shear, ply-angle stress rotation, ply strength constants and all
//! three output arrays across every ply.

use serde_json::Value;
use wasm_bindgen::prelude::*;

struct PlyData {
    c: f64,
    s: f64,
    xt: f64,
    xc: f64,
    yt: f64,
    yc: f64,
    shear_strength: f64,
    f1: f64,
    f2: f64,
    f11: f64,
    f22: f64,
    f66: f64,
    f12: f64,
}

#[wasm_bindgen]
pub struct WasmPlyFailure {
    out_max: Vec<Vec<f64>>,
    out_tw: Vec<Vec<f64>>,
    out_rf: Vec<Vec<f64>>,
}

#[wasm_bindgen]
impl WasmPlyFailure {
    #[wasm_bindgen(constructor)]
    pub fn new(meta_json: String, field_values: &[f64]) -> Result<WasmPlyFailure, JsValue> {
        let meta: Value =
            serde_json::from_str(&meta_json).map_err(|e| JsValue::from_str(&e.to_string()))?;
        let components = meta["components"].as_u64().unwrap_or(0) as usize;
        let layout_kind = meta["layoutKind"].as_u64().unwrap_or(0) as u8;
        let row_count = meta["rowCount"].as_u64().unwrap_or(0) as usize;
        let shear_factor = meta["shear"].as_f64().unwrap_or(1.0);
        let mut indices = [-1i32; 6];
        if let Some(arr) = meta["indices"].as_array() {
            for k in 0..indices.len().min(arr.len()) {
                indices[k] = arr[k].as_i64().unwrap_or(-1) as i32;
            }
        }
        let mut plies: Vec<PlyData> = Vec::new();
        if let Some(arr) = meta["plies"].as_array() {
            for p in arr {
                let c = p["c"].as_f64().unwrap_or(0.0);
                let s = p["s"].as_f64().unwrap_or(0.0);
                let xt = p["Xt"].as_f64().unwrap_or(0.0);
                let xc = p["Xc"].as_f64().unwrap_or(0.0);
                let yt = p["Yt"].as_f64().unwrap_or(0.0);
                let yc = p["Yc"].as_f64().unwrap_or(0.0);
                let ss = p["S"].as_f64().unwrap_or(0.0);
                let f1 = 1.0 / xt - 1.0 / xc;
                let f2 = 1.0 / yt - 1.0 / yc;
                let f11 = 1.0 / (xt * xc);
                let f22 = 1.0 / (yt * yc);
                let f66 = 1.0 / (ss * ss);
                let f12 = -0.5 / (xt * xc * yt * yc).sqrt();
                plies.push(PlyData {
                    c,
                    s,
                    xt,
                    xc,
                    yt,
                    yc,
                    shear_strength: ss,
                    f1,
                    f2,
                    f11,
                    f22,
                    f66,
                    f12,
                });
            }
        }
        let ply_count = plies.len();
        let mut out_max: Vec<Vec<f64>> = (0..ply_count)
            .map(|_| vec![f64::NAN; row_count])
            .collect();
        let mut out_tw: Vec<Vec<f64>> = (0..ply_count)
            .map(|_| vec![f64::NAN; row_count])
            .collect();
        let mut out_rf: Vec<Vec<f64>> = (0..ply_count)
            .map(|_| vec![f64::NAN; row_count])
            .collect();

        let layout_valid = match layout_kind {
            1 => components == 9,
            2 => components == 4,
            _ => indices
                .iter()
                .all(|&idx| idx < 0 || (idx as usize) < components),
        };
        if layout_valid {
            let w = components;
            let f = shear_factor;
            for i in 0..row_count {
                let base = i.saturating_mul(w);
                let get = |idx: i32| -> f64 {
                    if idx < 0 {
                        0.0
                    } else {
                        field_values
                            .get(base + idx as usize)
                            .copied()
                            .unwrap_or(f64::NAN)
                    }
                };
                let xx = get(indices[0]);
                let yy = get(indices[1]);
                let zz = get(indices[2]);
                let xy = get(indices[3]) * f;
                let yz = get(indices[4]) * f;
                let xz = get(indices[5]) * f;
                let fin = xx.is_finite()
                    && yy.is_finite()
                    && zz.is_finite()
                    && xy.is_finite()
                    && yz.is_finite()
                    && xz.is_finite();
                if !fin {
                    continue;
                }
                for (k, ply) in plies.iter().enumerate() {
                    let c = ply.c;
                    let s = ply.s;
                    let sx = xx;
                    let sy = yy;
                    let txy = xy;
                    let s1 = sx * c * c + sy * s * s + 2.0 * txy * s * c;
                    let s2 = sx * s * s + sy * c * c - 2.0 * txy * s * c;
                    let t12 = (sy - sx) * s * c + txy * (c * c - s * s);
                    let x_allow = if s1 >= 0.0 { ply.xt } else { ply.xc };
                    let y_allow = if s2 >= 0.0 { ply.yt } else { ply.yc };
                    let m = (s1 / x_allow)
                        .max(s2 / y_allow)
                        .max(t12.abs() / ply.shear_strength);
                    out_max[k][i] = m;
                    let lin = ply.f1 * s1 + ply.f2 * s2;
                    let quad = ply.f11 * s1 * s1
                        + ply.f22 * s2 * s2
                        + 2.0 * ply.f12 * s1 * s2
                        + ply.f66 * t12 * t12;
                    out_tw[k][i] = lin + quad;
                    let rf = if quad > 1e-300 {
                        let disc = lin * lin + 4.0 * quad;
                        if disc >= 0.0 {
                            (-lin + disc.sqrt()) / (2.0 * quad)
                        } else {
                            f64::NAN
                        }
                    } else if lin > 0.0 {
                        1.0 / lin
                    } else {
                        f64::NAN
                    };
                    out_rf[k][i] = rf;
                }
            }
        }
        Ok(WasmPlyFailure {
            out_max,
            out_tw,
            out_rf,
        })
    }

    #[wasm_bindgen(js_name = finish)]
    pub fn finish(&mut self) {}

    #[wasm_bindgen(js_name = maxValues)]
    pub fn max_values(&self, ply: usize) -> js_sys::Float64Array {
        js_sys::Float64Array::from(
            self.out_max
                .get(ply)
                .map(|v| v.as_slice())
                .unwrap_or(&[]),
        )
    }

    #[wasm_bindgen(js_name = twaiwuValues)]
    pub fn twaiwu_values(&self, ply: usize) -> js_sys::Float64Array {
        js_sys::Float64Array::from(
            self.out_tw
                .get(ply)
                .map(|v| v.as_slice())
                .unwrap_or(&[]),
        )
    }

    #[wasm_bindgen(js_name = reserveValues)]
    pub fn reserve_values(&self, ply: usize) -> js_sys::Float64Array {
        js_sys::Float64Array::from(
            self.out_rf
                .get(ply)
                .map(|v| v.as_slice())
                .unwrap_or(&[]),
        )
    }
}

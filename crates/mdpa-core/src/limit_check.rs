//! Safety-factor and utilisation stress checks, mirroring the field-row loop of
//! `limitCheckModel` in `src/parser/limitCheck.ts` (roadmap item 87 follow-up):
//! allowable map assembly from SubModelPart/Properties rules, tensor layout and
//! shear extraction, equivalent stress measures (von Mises/principalMax/tresca),
//! cap/gap/exceeding counts, and output field buffers.

use crate::fxhash::FxHashMap;
use serde_json::{json, Value};
use wasm_bindgen::prelude::*;

type V3 = [f64; 3];

fn principal_values(t: &[f64; 9]) -> V3 {
    let a = t[0];
    let b = t[4];
    let c = t[8];
    let d = t[1];
    let e = t[5];
    let f = t[2];
    let p1 = d * d + f * f + e * e;
    if p1 == 0.0 {
        let mut v = [a, b, c];
        v.sort_by(|x, y| y.partial_cmp(x).unwrap_or(std::cmp::Ordering::Equal));
        return v;
    }
    let q = (a + b + c) / 3.0;
    let p2 = (a - q) * (a - q) + (b - q) * (b - q) + (c - q) * (c - q) + 2.0 * p1;
    let p = (p2 / 6.0).sqrt();
    let big_b = [
        (a - q) / p, d / p, f / p,
        d / p, (b - q) / p, e / p,
        f / p, e / p, (c - q) / p,
    ];
    let det_b = big_b[0] * (big_b[4] * big_b[8] - big_b[5] * big_b[7])
        - big_b[1] * (big_b[3] * big_b[8] - big_b[5] * big_b[6])
        + big_b[2] * (big_b[3] * big_b[7] - big_b[4] * big_b[6]);
    let r = (det_b / 2.0).max(-1.0).min(1.0);
    let phi = r.acos() / 3.0;
    let e1 = q + 2.0 * p * phi.cos();
    let e3 = q + 2.0 * p * (phi + 2.0 * std::f64::consts::PI / 3.0).cos();
    [e1, 3.0 * q - e1 - e3, e3]
}

fn invariant_of(t: &[f64; 9], measure: u8) -> f64 {
    match measure {
        0 => {
            // vonMises
            let tr = t[0] + t[4] + t[8];
            let m = tr / 3.0;
            let dev = [
                t[0] - m, t[1], t[2],
                t[3], t[4] - m, t[5],
                t[6], t[7], t[8] - m,
            ];
            let mut dd = 0.0;
            for v in dev {
                dd += v * v;
            }
            (1.5 * dd).sqrt()
        }
        1 => principal_values(t)[0],
        2 => {
            let v = principal_values(t);
            v[0] - v[2]
        }
        _ => f64::NAN,
    }
}

fn assign_min(map: &mut FxHashMap<i32, f64>, id: i32, val: f64) {
    match map.get(&id) {
        Some(&prev) if !(val < prev) => {}
        _ => {
            map.insert(id, val);
        }
    }
}

#[wasm_bindgen]
pub struct WasmLimitCheck {
    field_kind: u8,
    components: usize,
    layout_kind: u8, // 0 explicit, 1 full3x3, 2 full2x2
    layout_name: String,
    indices: [i32; 6],
    shear_factor: f64,
    measure: u8,
    cap: f64,
    field_ids: Vec<i32>,
    field_values: Vec<f64>,
    prop_map: FxHashMap<i32, f64>,
    allowable_by_id: FxHashMap<i32, f64>,
    finished: bool,
    report_json: String,
    out_safety: Vec<f64>,
    out_utilisation: Vec<f64>,
}

impl WasmLimitCheck {
    fn layout_error(&self) -> Option<String> {
        match self.layout_kind {
            1 => {
                if self.components != 9 {
                    return Some(format!(
                        "Tensor layout {} needs a 9-component field; this field has {}.",
                        self.layout_name, self.components
                    ));
                }
            }
            2 => {
                if self.components != 4 {
                    return Some(format!(
                        "Tensor layout {} needs a 4-component field; this field has {}.",
                        self.layout_name, self.components
                    ));
                }
            }
            _ => {
                for &idx in &self.indices {
                    if idx >= 0 && idx as usize >= self.components {
                        return Some(format!(
                            "Tensor component index {} is outside this {}-component field.",
                            idx, self.components
                        ));
                    }
                }
            }
        }
        None
    }
}

#[wasm_bindgen]
impl WasmLimitCheck {
    #[wasm_bindgen(constructor)]
    pub fn new(
        meta_json: String,
        field_ids: &[i32],
        field_values: &[f64],
    ) -> Result<WasmLimitCheck, JsValue> {
        let meta: Value =
            serde_json::from_str(&meta_json).map_err(|e| JsValue::from_str(&e.to_string()))?;
        let field_kind = meta["fieldKind"].as_u64().unwrap_or(0) as u8;
        let components = meta["components"].as_u64().unwrap_or(0) as usize;
        let layout_kind = meta["layoutKind"].as_u64().unwrap_or(0) as u8;
        let layout_name = meta["layoutName"].as_str().unwrap_or("").to_string();
        let mut indices = [-1i32; 6];
        if let Some(arr) = meta["indices"].as_array() {
            for k in 0..indices.len().min(arr.len()) {
                indices[k] = arr[k].as_i64().unwrap_or(-1) as i32;
            }
        }
        let shear_factor = meta["shear"].as_f64().unwrap_or(1.0);
        let measure = meta["measure"].as_u64().unwrap_or(0) as u8;
        let cap = meta["cap"].as_f64().unwrap_or(15.0);
        let mut prop_map: FxHashMap<i32, f64> = FxHashMap::default();
        if let (Some(ids), Some(allows)) = (
            meta["propIds"].as_array(),
            meta["propAllows"].as_array(),
        ) {
            for (id, allow) in ids.iter().zip(allows.iter()) {
                if let (Some(id), Some(allow)) = (id.as_i64(), allow.as_f64()) {
                    prop_map.insert(id as i32, allow);
                }
            }
        }
        Ok(WasmLimitCheck {
            field_kind,
            components,
            layout_kind,
            layout_name,
            indices,
            shear_factor,
            measure,
            cap,
            field_ids: field_ids.to_vec(),
            field_values: field_values.to_vec(),
            prop_map,
            allowable_by_id: FxHashMap::default(),
            finished: false,
            report_json: "{}".to_string(),
            out_safety: Vec::new(),
            out_utilisation: Vec::new(),
        })
    }

    #[wasm_bindgen(js_name = addSmpAllowable)]
    pub fn add_smp_allowable(
        &mut self,
        allow: f64,
        node_ids: &[i32],
        element_ids: &[i32],
        condition_ids: &[i32],
        geometry_ids: &[i32],
    ) {
        match self.field_kind {
            0 => {
                for &id in node_ids {
                    assign_min(&mut self.allowable_by_id, id, allow);
                }
            }
            1 => {
                for &id in element_ids {
                    assign_min(&mut self.allowable_by_id, id, allow);
                }
                for &id in geometry_ids {
                    assign_min(&mut self.allowable_by_id, id, allow);
                }
            }
            2 => {
                for &id in condition_ids {
                    assign_min(&mut self.allowable_by_id, id, allow);
                }
            }
            _ => {}
        }
    }

    #[wasm_bindgen(js_name = addBlock)]
    pub fn add_block(
        &mut self,
        block_kind: u8,
        count: usize,
        stride: usize,
        entity_ids: &[i32],
        connectivity: &[i32],
        property_ids: &[i32],
    ) {
        if self.prop_map.is_empty() {
            return;
        }
        let eligible = if self.field_kind == 1 {
            block_kind == 0 || block_kind == 2
        } else if self.field_kind == 2 {
            block_kind == 1
        } else {
            true
        };
        if !eligible {
            return;
        }
        let len = count.min(property_ids.len());
        for i in 0..len {
            let Some(&allow) = self.prop_map.get(&property_ids[i]) else {
                continue;
            };
            if self.field_kind == 0 {
                let base = i.saturating_mul(stride);
                for k in 0..stride {
                    if let Some(&id) = connectivity.get(base + k) {
                        assign_min(&mut self.allowable_by_id, id, allow);
                    }
                }
            } else if let Some(&id) = entity_ids.get(i) {
                assign_min(&mut self.allowable_by_id, id, allow);
            }
        }
    }

    #[wasm_bindgen(js_name = finish)]
    pub fn finish(&mut self) {
        if self.finished {
            return;
        }
        self.finished = true;
        let n = self.field_ids.len();
        let w = self.components;
        let mut sf_values = vec![0.0f64; n];
        let mut util_values = vec![0.0f64; n];
        let mut computed = 0u64;
        let mut capped = 0u64;
        let mut gaps = 0u64;
        let mut exceeding = 0u64;
        let mut min_sf = f64::INFINITY;
        let mut max_util = f64::NEG_INFINITY;
        let mut layout_checked = false;
        let mut problem: Option<String> = None;
        for i in 0..n {
            let id = self.field_ids[i];
            let Some(&allow) = self.allowable_by_id.get(&id) else {
                sf_values[i] = f64::NAN;
                util_values[i] = f64::NAN;
                gaps += 1;
                continue;
            };
            if !layout_checked {
                if let Some(err) = self.layout_error() {
                    problem = Some(err);
                    break;
                }
                layout_checked = true;
            }
            let base = i.saturating_mul(w);
            let get = |idx: i32| -> f64 {
                if idx < 0 {
                    0.0
                } else {
                    self.field_values
                        .get(base + idx as usize)
                        .copied()
                        .unwrap_or(f64::NAN)
                }
            };
            let f = self.shear_factor;
            let xx = get(self.indices[0]);
            let yy = get(self.indices[1]);
            let zz = get(self.indices[2]);
            let xy = get(self.indices[3]) * f;
            let yz = get(self.indices[4]) * f;
            let xz = get(self.indices[5]) * f;
            let t = [xx, xy, xz, xy, yy, yz, xz, yz, zz];
            if !t.iter().all(|v| v.is_finite()) {
                sf_values[i] = f64::NAN;
                util_values[i] = f64::NAN;
                gaps += 1;
                continue;
            }
            let eq = invariant_of(&t, self.measure);
            if !eq.is_finite() || eq <= 0.0 {
                sf_values[i] = f64::NAN;
                util_values[i] = f64::NAN;
                gaps += 1;
                continue;
            }
            let raw_sf = allow / eq;
            let sf = if raw_sf > self.cap { self.cap } else { raw_sf };
            if raw_sf > self.cap {
                capped += 1;
            }
            let util = eq / allow;
            sf_values[i] = sf;
            util_values[i] = util;
            computed += 1;
            if util > 1.0 {
                exceeding += 1;
            }
            if sf < min_sf {
                min_sf = sf;
            }
            if util > max_util {
                max_util = util;
            }
        }
        self.report_json = json!({
            "problem": problem,
            "computed": computed,
            "capped": capped,
            "gaps": gaps,
            "exceeding": exceeding,
            "minSafetyFactor": if min_sf.is_finite() { json!(min_sf) } else { Value::Null },
            "maxUtilisation": if max_util.is_finite() { json!(max_util) } else { Value::Null },
        })
        .to_string();
        self.out_safety = sf_values;
        self.out_utilisation = util_values;
    }

    #[wasm_bindgen(js_name = resultJson)]
    pub fn result_json(&self) -> String {
        self.report_json.clone()
    }

    #[wasm_bindgen(js_name = safetyFactors)]
    pub fn safety_factors(&self) -> js_sys::Float64Array {
        js_sys::Float64Array::from(self.out_safety.as_slice())
    }

    #[wasm_bindgen(js_name = utilisations)]
    pub fn utilisations(&self) -> js_sys::Float64Array {
        js_sys::Float64Array::from(self.out_utilisation.as_slice())
    }
}

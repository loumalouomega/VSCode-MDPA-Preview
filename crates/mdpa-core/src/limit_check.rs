//! Safety-factor and utilisation stress checks, mirroring the field-row loop of
//! `limitCheckModel` in `src/parser/limitCheck.ts` (roadmap item 87 follow-up):
//! allowable map assembly from SubModelPart/Properties rules, tensor layout and
//! shear extraction, equivalent stress measures (von Mises/principalMax/tresca),
//! cap/gap/exceeding counts, and output field buffers.

use crate::mesh_edit::TensorField;
use kkss_common::tensor::{principal_values, von_mises, Tensor};
use crate::mesh_edit::{edit_api, getters, parse_json};
use crate::fxhash::FxHashMap;
use serde_json::{json, Value};
use wasm_bindgen::prelude::*;

fn invariant_of(t: &Tensor, measure: u8) -> f64 {
    match measure {
        0 => von_mises(t),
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
    tensor: TensorField,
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

edit_api!(WasmLimitCheck: result);

getters!(WasmLimitCheck {
    safetyFactors: Float64Array = out_safety,
    utilisations: Float64Array = out_utilisation,
});

#[wasm_bindgen]
impl WasmLimitCheck {
    #[wasm_bindgen(constructor)]
    pub fn new(
        meta_json: String,
        field_ids: Vec<i32>,
        field_values: Vec<f64>,
    ) -> Result<WasmLimitCheck, JsValue> {
        let meta = parse_json(&meta_json)?;
        let field_kind = meta["fieldKind"].as_u64().unwrap_or(0) as u8;
        let components = meta["components"].as_u64().unwrap_or(0) as usize;
        let tensor = TensorField::parse(&meta, components);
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
            tensor,
            measure,
            cap,
            field_ids,
            field_values,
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
                if let Some(err) = self.tensor.problem() {
                    problem = Some(err);
                    break;
                }
                layout_checked = true;
            }
            let Some(t) = self.tensor.row(&self.field_values, i) else {
                sf_values[i] = f64::NAN;
                util_values[i] = f64::NAN;
                gaps += 1;
                continue;
            };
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
}

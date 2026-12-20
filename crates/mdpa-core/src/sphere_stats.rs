//! Particle/sphere block statistics (`sphereStats`): one-node (VTK_VERTEX)
//! block counts, unique entity/node coverage and scalar RADIUS field range,
//! mirroring `src/parser/sphereElements.ts` (roadmap item 87 follow-up).

use crate::fxhash::FxHashSet;
use serde_json::Value;
use wasm_bindgen::prelude::*;

#[wasm_bindgen]
pub struct WasmSphereStats {
    has_field: bool,
    is_nodal: bool,
    field_ids: Vec<i32>,
    field_values: Vec<f64>,
    entity_ids: FxHashSet<i32>,
    node_ids: FxHashSet<i32>,
    blocks: u64,
    cells: u64,
    with_radius: f64,
    radius_min: f64,
    radius_max: f64,
    finished: bool,
}

#[wasm_bindgen]
impl WasmSphereStats {
    #[wasm_bindgen(constructor)]
    pub fn new(
        meta_json: String,
        field_ids: &[i32],
        field_values: &[f64],
    ) -> Result<WasmSphereStats, JsValue> {
        let meta: Value =
            serde_json::from_str(&meta_json).map_err(|e| JsValue::from_str(&e.to_string()))?;
        let has_field = meta["hasField"].as_bool().unwrap_or(false);
        let is_nodal = meta["isNodal"].as_bool().unwrap_or(false);
        let (field_ids, field_values) = if has_field {
            (field_ids.to_vec(), field_values.to_vec())
        } else {
            (Vec::new(), Vec::new())
        };
        Ok(WasmSphereStats {
            has_field,
            is_nodal,
            field_ids,
            field_values,
            entity_ids: FxHashSet::default(),
            node_ids: FxHashSet::default(),
            blocks: 0,
            cells: 0,
            with_radius: 0.0,
            radius_min: 0.0,
            radius_max: 0.0,
            finished: false,
        })
    }

    #[wasm_bindgen(js_name = addBlock)]
    pub fn add_block(&mut self, count: usize, entity_ids: &[i32], connectivity: &[i32]) {
        self.blocks += 1;
        self.cells += count as u64;
        self.entity_ids.reserve(entity_ids.len());
        for &id in entity_ids {
            self.entity_ids.insert(id);
        }
        self.node_ids.reserve(connectivity.len());
        for &id in connectivity {
            self.node_ids.insert(id);
        }
    }

    #[wasm_bindgen(js_name = finish)]
    pub fn finish(&mut self) {
        if self.finished {
            return;
        }
        self.finished = true;
        let mut with_radius = 0u64;
        let mut min = f64::INFINITY;
        let mut max = f64::NEG_INFINITY;
        if self.has_field {
            for i in 0..self.field_ids.len() {
                let id = self.field_ids[i];
                let contained = if self.is_nodal {
                    self.node_ids.contains(&id)
                } else {
                    self.entity_ids.contains(&id)
                };
                if !contained {
                    continue;
                }
                with_radius += 1;
                let v = self.field_values.get(i).copied().unwrap_or(f64::NAN);
                if v < min {
                    min = v;
                }
                if v > max {
                    max = v;
                }
            }
        }
        self.with_radius = with_radius as f64;
        if with_radius > 0 {
            self.radius_min = min;
            self.radius_max = max;
        } else {
            self.radius_min = 0.0;
            self.radius_max = 0.0;
        }
    }

    #[wasm_bindgen(js_name = blockCount)]
    pub fn block_count(&self) -> f64 {
        self.blocks as f64
    }

    #[wasm_bindgen(js_name = cells)]
    pub fn cells(&self) -> f64 {
        self.cells as f64
    }

    #[wasm_bindgen(js_name = withRadius)]
    pub fn with_radius(&self) -> f64 {
        self.with_radius
    }

    #[wasm_bindgen(js_name = radiusMin)]
    pub fn radius_min(&self) -> f64 {
        self.radius_min
    }

    #[wasm_bindgen(js_name = radiusMax)]
    pub fn radius_max(&self) -> f64 {
        self.radius_max
    }
}

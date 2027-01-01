//! Element length/area/volume measures (`elementMeasures`), matching
//! `src/parser/selectCells.ts` (roadmap item 87 follow-up).

use kkss_common::cells::decomposition::decomposition;
use crate::mesh_edit::{edit_api, getters, parse_json};
use kkss_common::jsmath::hypot3_scaled_nan as hypot3;
use kkss_common::vec3::sub;
use crate::fxhash::NodeIndex;
use serde_json::json;
use wasm_bindgen::prelude::*;

type Vec3 = [f64; 3];

struct SourceBlock {
    vtk_type: i32,
    count: usize,
    stride: usize,
    entity_ids: Vec<i32>,
    connectivity: Vec<i32>,
}

#[wasm_bindgen]
pub struct WasmElementMeasures {
    node_count: usize,
    node_ids: Vec<i32>,
    coords: Vec<f32>,
    revolve: Option<bool>, // Some(true) = x (use y), Some(false) = y (use x)
    blocks: Vec<SourceBlock>,
    finished: bool,
    report_json: String,
    out_ids: Vec<i32>,
    out_measures: Vec<f64>,
}

edit_api!(WasmElementMeasures: result);

getters!(WasmElementMeasures {
    entityIds: Int32Array = out_ids,
    measureValues: Float64Array = out_measures,
});

#[wasm_bindgen]
impl WasmElementMeasures {
    #[wasm_bindgen(constructor)]
    pub fn new(
        meta_json: String,
        node_ids: Vec<i32>,
        coords: Vec<f32>,
    ) -> Result<WasmElementMeasures, JsValue> {
        let meta = parse_json(&meta_json)?;
        let node_count = meta["nodeCount"]
            .as_u64()
            .unwrap_or(node_ids.len() as u64) as usize;
        let revolve = match meta["revolve"].as_str() {
            Some("x") => Some(true),
            Some("y") => Some(false),
            _ => None,
        };
        Ok(WasmElementMeasures {
            node_count,
            node_ids,
            coords,
            revolve,
            blocks: Vec::new(),
            finished: false,
            report_json: "{}".to_string(),
            out_ids: Vec::new(),
            out_measures: Vec::new(),
        })
    }

    #[wasm_bindgen(js_name = addBlock)]
    pub fn add_block(
        &mut self,
        vtk_type: i32,
        count: usize,
        stride: usize,
        entity_ids: Vec<i32>,
        connectivity: Vec<i32>,
    ) {
        self.blocks.push(SourceBlock {
            vtk_type,
            count,
            stride,
            entity_ids,
            connectivity,
        });
    }

    #[wasm_bindgen(js_name = finish)]
    pub fn finish(&mut self) {
        if self.finished {
            return;
        }
        self.finished = true;
        let limit = self.node_count.min(self.node_ids.len());
        let index = NodeIndex::new(&self.node_ids[..limit]);
        let coord = |id: i32| -> Option<Vec3> {
            let row = index.get(id)? as usize;
            let base = row * 3;
            Some([
                self.coords.get(base).copied().unwrap_or(f32::NAN) as f64,
                self.coords.get(base + 1).copied().unwrap_or(f32::NAN) as f64,
                self.coords.get(base + 2).copied().unwrap_or(f32::NAN) as f64,
            ])
        };

        let mut dimension: u8 = 0;
        for block in &self.blocks {
            let cat = decomposition(block.vtk_type).dim;
            if cat > dimension {
                dimension = cat;
            }
        }

        let mut out_ids: Vec<i32> = Vec::new();
        let mut out_measures: Vec<f64> = Vec::new();
        for block in &self.blocks {
            let cat = decomposition(block.vtk_type).dim;
            if cat != dimension || dimension == 0 {
                continue;
            }
            let d = dimension as usize;
            let dec = decomposition(block.vtk_type);
            let corners = if dec.corners > 0 {
                dec.corners
            } else {
                block.stride
            };
            for c in 0..block.count {
                let base = c.saturating_mul(block.stride);
                let mut ids: Vec<i32> = Vec::with_capacity(corners);
                for k in 0..corners {
                    match block.connectivity.get(base + k).copied() {
                        Some(id) => ids.push(id),
                        None => {
                            ids.push(i32::MIN);
                        }
                    }
                }
                if ids.iter().any(|&id| index.get(id).is_none()) {
                    continue;
                }
                let mut m = 0.0f64;
                if d == 3 && !dec.tets.is_empty() {
                    for t in dec.tets {
                        let a = coord(ids[t[0] as usize]).unwrap_or([f64::NAN; 3]);
                        let b = coord(ids[t[1] as usize]).unwrap_or([f64::NAN; 3]);
                        let cc = coord(ids[t[2] as usize]).unwrap_or([f64::NAN; 3]);
                        let dd = coord(ids[t[3] as usize]).unwrap_or([f64::NAN; 3]);
                        let u = sub(b, a);
                        let v = sub(cc, a);
                        let w = sub(dd, a);
                        let expr = u[0] * (v[1] * w[2] - v[2] * w[1])
                            - u[1] * (v[0] * w[2] - v[2] * w[0])
                            + u[2] * (v[0] * w[1] - v[1] * w[0]);
                        m += expr.abs() / 6.0;
                    }
                } else if d == 2 && !dec.tris.is_empty() {
                    for t in dec.tris {
                        let a = coord(ids[t[0] as usize]).unwrap_or([f64::NAN; 3]);
                        let b = coord(ids[t[1] as usize]).unwrap_or([f64::NAN; 3]);
                        let cc = coord(ids[t[2] as usize]).unwrap_or([f64::NAN; 3]);
                        let u = sub(b, a);
                        let v = sub(cc, a);
                        let cx = u[1] * v[2] - u[2] * v[1];
                        let cy = u[2] * v[0] - u[0] * v[2];
                        let cz = u[0] * v[1] - u[1] * v[0];
                        let area = 0.5 * hypot3(cx, cy, cz);
                        if let Some(use_y) = self.revolve {
                            let sum = if use_y {
                                0.0 + a[1] + b[1] + cc[1]
                            } else {
                                0.0 + a[0] + b[0] + cc[0]
                            };
                            let radius = (sum / 3.0).abs();
                            m += area * 2.0 * std::f64::consts::PI * radius;
                        } else {
                            m += area;
                        }
                    }
                } else if d == 1 {
                    let a = coord(ids[0]).unwrap_or([f64::NAN; 3]);
                    let b = coord(ids[1]).unwrap_or([f64::NAN; 3]);
                    let mut len = hypot3(b[0] - a[0], b[1] - a[1], b[2] - a[2]);
                    if let Some(use_y) = self.revolve {
                        let sum = if use_y {
                            0.0 + a[1] + b[1]
                        } else {
                            0.0 + a[0] + b[0]
                        };
                        let radius = (sum / 2.0).abs();
                        len *= 2.0 * std::f64::consts::PI * radius;
                    }
                    m = len;
                }
                out_ids.push(block.entity_ids.get(c).copied().unwrap_or(0));
                out_measures.push(m);
            }
        }
        let reported_dim = if self.revolve.is_some() && dimension > 0 {
            dimension + 1
        } else {
            dimension
        };
        self.report_json = json!({ "dimension": reported_dim }).to_string();
        self.out_ids = out_ids;
        self.out_measures = out_measures;
    }
}

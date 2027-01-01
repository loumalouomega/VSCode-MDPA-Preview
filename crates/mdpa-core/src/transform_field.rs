//! Vector/tensor field coordinate-frame transformation, mirroring the row loop
//! of `transformFieldModel` in `src/parser/transformField.ts` (roadmap item 87
//! follow-up): cartesian/cylindrical frame bases, Nodal/Elemental/Conditional
//! entity positions, vector dot transforms, symmetric tensor layout/shear
//! conversion and basis rotation, gap accounting and tensor-layout errors.

use crate::mesh_edit::{add_centroids, cylinder, TensorField};
use kkss_common::tensor::{rotate, six_components, Basis, Cylinder};
use crate::mesh_edit::parse_json;
use crate::fxhash::FxHashMap;
use kkss_common::cells::nodes::Nodes;
use serde_json::json;
use wasm_bindgen::prelude::*;

type V3 = [f64; 3];

#[derive(Clone)]
enum Frame {
    Cartesian(Basis),
    Cylindrical(Cylinder),
}

#[derive(Clone)]
struct Meta {
    components: usize,
    out_components: usize,
    is_tensor: bool,
    kind: u8,
    tensor: TensorField,
    frame: Frame,
}

#[wasm_bindgen]
pub struct WasmTransformField {
    meta: Meta,
    nodes: Nodes,
    field_ids: Vec<i32>,
    field_values: Vec<f64>,
    centroids: FxHashMap<i32, V3>,
    finished: bool,
    problem: Option<String>,
    transformed: u32,
    gaps: u32,
    out_values: Vec<f64>,
}

#[wasm_bindgen]
impl WasmTransformField {
    #[wasm_bindgen(constructor)]
    pub fn new(
        meta_json: String,
        node_ids: &[i32],
        coords: Vec<f32>,
    ) -> Result<WasmTransformField, JsValue> {
        let v = parse_json(&meta_json)?;
        let components = v["components"].as_u64().unwrap_or(0) as usize;
        let out_components = v["outComponents"].as_u64().unwrap_or(0) as usize;
        let is_tensor = v["isTensor"].as_bool().unwrap_or(false);
        let kind = v["kind"].as_u64().unwrap_or(0) as u8;
        let tensor = TensorField::parse(&v, components);
        let frame = if v["frame"]["type"].as_u64().unwrap_or(1) == 0 {
            let mut b = [[0.0f64; 3]; 3];
            if let Some(arr) = v["frame"]["basis"].as_array() {
                for i in 0..3 {
                    for j in 0..3 {
                        b[i][j] = arr
                            .get(i * 3 + j)
                            .and_then(|x| x.as_f64())
                            .unwrap_or(0.0);
                    }
                }
            }
            Frame::Cartesian(b)
        } else {
            Frame::Cylindrical(cylinder(&v["frame"]))
        };
        Ok(WasmTransformField {
            meta: Meta {
                components,
                out_components,
                is_tensor,
                kind,
                tensor,
                frame,
            },
            nodes: Nodes::new(node_ids, coords),
            field_ids: Vec::new(),
            field_values: Vec::new(),
            centroids: FxHashMap::default(),
            finished: false,
            problem: None,
            transformed: 0,
            gaps: 0,
            out_values: Vec::new(),
        })
    }

    #[wasm_bindgen(js_name = setField)]
    pub fn set_field(&mut self, ids: Vec<i32>, values: Vec<f64>) {
        self.field_ids = ids;
        self.field_values = values;
    }

    #[wasm_bindgen(js_name = addBlock)]
    pub fn add_block(
        &mut self,
        block_kind: u8,
        count: usize,
        stride: usize,
        entity_ids: &[i32],
        connectivity: &[i32],
    ) {
        let kind = self.meta.kind;
        let eligible = if kind == 1 {
            block_kind == 0 || block_kind == 2
        } else if kind == 2 {
            block_kind == 1
        } else {
            false
        };
        if !eligible || stride == 0 {
            return;
        }
        add_centroids(&mut self.centroids, &self.nodes, count, stride, entity_ids, connectivity);
    }

    #[wasm_bindgen(js_name = finish)]
    pub fn finish(&mut self) {
        if self.finished {
            return;
        }
        self.finished = true;
        let meta = self.meta.clone();
        let n = self.field_ids.len();
        let w = meta.components;
        let out_c = meta.out_components;
        let mut out = vec![0.0f64; n.saturating_mul(out_c)];
        let mut transformed = 0u32;
        let mut gaps = 0u32;
        let mut problem: Option<String> = None;
        let mut layout_checked = false;
        for i in 0..n {
            let base = i * w;
            let out_base = i * out_c;
            let basis: Basis = match &meta.frame {
                Frame::Cartesian(b) => *b,
                Frame::Cylindrical(cylinder) => {
                    let pos_opt = if meta.kind == 0 {
                        self.nodes.get(self.field_ids[i])
                    } else {
                        self.centroids.get(&self.field_ids[i]).copied()
                    };
                    let Some(pos) = pos_opt else {
                        out[out_base..out_base + out_c].fill(f64::NAN);
                        gaps += 1;
                        continue;
                    };
                    match cylinder.basis_at(pos) {
                        Ok(b) => b,
                        Err(msg) => {
                            problem = Some(msg);
                            break;
                        }
                    }
                }
            };
            if meta.is_tensor {
                if !layout_checked {
                    if let Some(err) = meta.tensor.problem() {
                        problem = Some(err);
                        break;
                    }
                    layout_checked = true;
                }
                let Some(t) = meta.tensor.row(&self.field_values, i) else {
                    out[out_base..out_base + out_c].fill(f64::NAN);
                    gaps += 1;
                    continue;
                };
                let rot = rotate(&t, &basis);
                if out_c == 9 {
                    out[out_base..out_base + 9].copy_from_slice(&rot);
                } else {
                    out[out_base..out_base + 6].copy_from_slice(&six_components(&rot));
                }
                transformed += 1;
            } else {
                let vx = self
                    .field_values
                    .get(base)
                    .copied()
                    .unwrap_or(f64::NAN);
                let vy = self
                    .field_values
                    .get(base + 1)
                    .copied()
                    .unwrap_or(f64::NAN);
                let vz = if w == 3 {
                    self.field_values
                        .get(base + 2)
                        .copied()
                        .unwrap_or(f64::NAN)
                } else {
                    0.0
                };
                if !vx.is_finite() || !vy.is_finite() || !vz.is_finite() {
                    out[out_base..out_base + out_c].fill(f64::NAN);
                    gaps += 1;
                    continue;
                }
                let dot = |b: &V3| vx * b[0] + vy * b[1] + vz * b[2];
                out[out_base] = dot(&basis[0]);
                out[out_base + 1] = dot(&basis[1]);
                out[out_base + 2] = dot(&basis[2]);
                transformed += 1;
            }
        }
        self.problem = problem;
        self.transformed = transformed;
        self.gaps = gaps;
        self.out_values = out;
    }

    #[wasm_bindgen(js_name = resultJson)]
    pub fn result_json(&self) -> String {
        json!({
            "problem": self.problem,
            "transformed": self.transformed,
            "gaps": self.gaps,
        })
        .to_string()
    }

    #[wasm_bindgen(js_name = values)]
    pub fn values(&self) -> js_sys::Float64Array {
        js_sys::Float64Array::from(self.out_values.as_slice())
    }
}

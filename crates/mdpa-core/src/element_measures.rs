//! Element length/area/volume measures (`elementMeasures`), matching
//! `src/parser/selectCells.ts` (roadmap item 87 follow-up).

use crate::fxhash::NodeIndex;
use serde_json::{json, Value};
use wasm_bindgen::prelude::*;

const VTX_VERTEX: i32 = 1;
const VTX_LINE: i32 = 3;
const VTX_TRIANGLE: i32 = 5;
const VTX_QUAD: i32 = 9;
const VTX_TETRA: i32 = 10;
const VTX_HEXAHEDRON: i32 = 12;
const VTX_WEDGE: i32 = 13;
const VTX_PYRAMID: i32 = 14;
const VTX_QUADRATIC_EDGE: i32 = 21;
const VTX_QUADRATIC_TRIANGLE: i32 = 22;
const VTX_QUADRATIC_QUAD: i32 = 23;
const VTX_QUADRATIC_TETRA: i32 = 24;
const VTX_QUADRATIC_HEXAHEDRON: i32 = 25;
const VTX_QUADRATIC_WEDGE: i32 = 26;
const VTX_QUADRATIC_PYRAMID: i32 = 27;
const VTX_BIQUADRATIC_QUAD: i32 = 28;
const VTX_TRIQUADRATIC_HEXAHEDRON: i32 = 29;
const VTX_POLYHEDRON: i32 = 42;

static TET_TETS: [[u8; 4]; 1] = [[0, 1, 2, 3]];
static PYRAMID_TETS: [[u8; 4]; 2] = [[0, 1, 2, 4], [0, 2, 3, 4]];
static WEDGE_TETS: [[u8; 4]; 3] = [[0, 1, 2, 3], [1, 2, 3, 4], [2, 3, 4, 5]];
static HEX_TETS: [[u8; 4]; 6] = [
    [0, 1, 2, 6],
    [0, 2, 3, 6],
    [0, 3, 7, 6],
    [0, 7, 4, 6],
    [0, 4, 5, 6],
    [0, 5, 1, 6],
];
static TRI_TRIS: [[u8; 3]; 1] = [[0, 1, 2]];
static QUAD_TRIS: [[u8; 3]; 2] = [[0, 1, 2], [0, 2, 3]];
const NO_TETS: &[[u8; 4]] = &[];
const NO_TRIS: &[[u8; 3]] = &[];

fn category(cell_type: Option<i32>) -> u8 {
    match cell_type.unwrap_or(-1) {
        VTX_VERTEX => 0, // point / dimension 0
        VTX_LINE | VTX_QUADRATIC_EDGE => 1,
        VTX_TRIANGLE
        | VTX_QUADRATIC_TRIANGLE
        | VTX_QUAD
        | VTX_QUADRATIC_QUAD
        | VTX_BIQUADRATIC_QUAD => 2,
        VTX_TETRA
        | VTX_QUADRATIC_TETRA
        | VTX_HEXAHEDRON
        | VTX_QUADRATIC_HEXAHEDRON
        | VTX_TRIQUADRATIC_HEXAHEDRON
        | VTX_WEDGE
        | VTX_QUADRATIC_WEDGE
        | VTX_PYRAMID
        | VTX_QUADRATIC_PYRAMID
        | VTX_POLYHEDRON => 3,
        _ => 0,
    }
}

struct Decomp {
    corners: usize,
    tets: &'static [[u8; 4]],
    tris: &'static [[u8; 3]],
}

fn decomposition(cell_type: i32) -> Decomp {
    match cell_type {
        VTX_TRIANGLE | VTX_QUADRATIC_TRIANGLE => Decomp {
            corners: 3,
            tets: NO_TETS,
            tris: &TRI_TRIS,
        },
        VTX_QUAD | VTX_QUADRATIC_QUAD | VTX_BIQUADRATIC_QUAD => Decomp {
            corners: 4,
            tets: NO_TETS,
            tris: &QUAD_TRIS,
        },
        VTX_TETRA | VTX_QUADRATIC_TETRA => Decomp {
            corners: 4,
            tets: &TET_TETS,
            tris: NO_TRIS,
        },
        VTX_PYRAMID | VTX_QUADRATIC_PYRAMID => Decomp {
            corners: 5,
            tets: &PYRAMID_TETS,
            tris: NO_TRIS,
        },
        VTX_WEDGE | VTX_QUADRATIC_WEDGE => Decomp {
            corners: 6,
            tets: &WEDGE_TETS,
            tris: NO_TRIS,
        },
        VTX_HEXAHEDRON
        | VTX_QUADRATIC_HEXAHEDRON
        | VTX_TRIQUADRATIC_HEXAHEDRON => Decomp {
            corners: 8,
            tets: &HEX_TETS,
            tris: NO_TRIS,
        },
        _ => Decomp {
            corners: 0,
            tets: NO_TETS,
            tris: NO_TRIS,
        },
    }
}

type Vec3 = [f64; 3];

fn sub(a: Vec3, b: Vec3) -> Vec3 {
    [a[0] - b[0], a[1] - b[1], a[2] - b[2]]
}

fn hypot3(a: f64, b: f64, c: f64) -> f64 {
    let x = a.abs();
    let y = b.abs();
    let z = c.abs();
    if x.is_nan() || y.is_nan() || z.is_nan() {
        return f64::NAN;
    }
    let max = x.max(y).max(z);
    if max == f64::INFINITY {
        return f64::INFINITY;
    }
    if max == 0.0 {
        return 0.0;
    }
    let sx = x / max;
    let sy = y / max;
    let sz = z / max;
    max * (sx * sx + sy * sy + sz * sz).sqrt()
}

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

#[wasm_bindgen]
impl WasmElementMeasures {
    #[wasm_bindgen(constructor)]
    pub fn new(
        meta_json: String,
        node_ids: &[i32],
        coords: &[f32],
    ) -> Result<WasmElementMeasures, JsValue> {
        let meta: Value =
            serde_json::from_str(&meta_json).map_err(|e| JsValue::from_str(&e.to_string()))?;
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
            node_ids: node_ids.to_vec(),
            coords: coords.to_vec(),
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
        entity_ids: &[i32],
        connectivity: &[i32],
    ) {
        self.blocks.push(SourceBlock {
            vtk_type,
            count,
            stride,
            entity_ids: entity_ids.to_vec(),
            connectivity: connectivity.to_vec(),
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
            let cat = category(Some(block.vtk_type));
            if cat > dimension {
                dimension = cat;
            }
        }

        let mut out_ids: Vec<i32> = Vec::new();
        let mut out_measures: Vec<f64> = Vec::new();
        for block in &self.blocks {
            let cat = category(Some(block.vtk_type));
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

    #[wasm_bindgen(js_name = resultJson)]
    pub fn result_json(&self) -> String {
        self.report_json.clone()
    }

    #[wasm_bindgen(js_name = entityIds)]
    pub fn entity_ids(&self) -> js_sys::Int32Array {
        js_sys::Int32Array::from(self.out_ids.as_slice())
    }

    #[wasm_bindgen(js_name = measureValues)]
    pub fn measure_values(&self) -> js_sys::Float64Array {
        js_sys::Float64Array::from(self.out_measures.as_slice())
    }
}

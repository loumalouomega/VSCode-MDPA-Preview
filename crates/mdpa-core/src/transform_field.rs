//! Vector/tensor field coordinate-frame transformation, mirroring the row loop
//! of `transformFieldModel` in `src/parser/transformField.ts` (roadmap item 87
//! follow-up): cartesian/cylindrical frame bases, Nodal/Elemental/Conditional
//! entity positions, vector dot transforms, symmetric tensor layout/shear
//! conversion and basis rotation, gap accounting and tensor-layout errors.

use crate::fxhash::{FxHashMap, NodeIndex};
use serde_json::{json, Value};
use wasm_bindgen::prelude::*;

type V3 = [f64; 3];
type Basis = [V3; 3];

#[derive(Clone)]
enum Frame {
    Cartesian(Basis),
    Cylindrical {
        axis: V3,
        origin: V3,
        reference: Option<V3>,
    },
}

#[derive(Clone)]
struct Meta {
    components: usize,
    out_components: usize,
    is_tensor: bool,
    shear_factor: f64,
    kind: u8,
    layout_kind: u8, // 0 explicit, 1 full3x3, 2 full2x2
    layout_name: String,
    indices: [i32; 6], // xx, yy, zz, xy, yz, xz (-1 absent)
    frame: Frame,
}

fn hypot3(x: f64, y: f64, z: f64) -> f64 {
    (x * x + y * y + z * z).sqrt()
}

fn norm3(v: V3) -> Result<V3, String> {
    let n = hypot3(v[0], v[1], v[2]);
    if !(n > 0.0) {
        return Err("Cylindrical axis/reference vector must be non-zero.".to_string());
    }
    Ok([v[0] / n, v[1] / n, v[2] / n])
}

fn cross3(a: V3, b: V3) -> V3 {
    [
        a[1] * b[2] - a[2] * b[1],
        a[2] * b[0] - a[0] * b[2],
        a[0] * b[1] - a[1] * b[0],
    ]
}

fn cylindrical_basis(
    pos: V3,
    axis: V3,
    origin: V3,
    reference: Option<V3>,
) -> Result<Basis, String> {
    let ez = norm3(axis)?;
    let dx = pos[0] - origin[0];
    let dy = pos[1] - origin[1];
    let dz = pos[2] - origin[2];
    let axial = dx * ez[0] + dy * ez[1] + dz * ez[2];
    let rx = dx - axial * ez[0];
    let ry = dy - axial * ez[1];
    let rz = dz - axial * ez[2];
    let r_len = hypot3(rx, ry, rz);
    let er = if r_len > 1e-12 {
        [rx / r_len, ry / r_len, rz / r_len]
    } else {
        let reference = reference.unwrap_or_else(|| {
            if ez[0].abs() < 0.9 {
                [1.0, 0.0, 0.0]
            } else {
                [0.0, 1.0, 0.0]
            }
        });
        let proj = reference[0] * ez[0] + reference[1] * ez[1] + reference[2] * ez[2];
        norm3([
            reference[0] - proj * ez[0],
            reference[1] - proj * ez[1],
            reference[2] - proj * ez[2],
        ])?
    };
    let etheta = norm3(cross3(ez, er))?;
    Ok([er, etheta, ez])
}

fn rotate_tensor_basis(t: [f64; 9], basis: &Basis) -> [f64; 9] {
    let r = [
        basis[0][0], basis[0][1], basis[0][2],
        basis[1][0], basis[1][1], basis[1][2],
        basis[2][0], basis[2][1], basis[2][2],
    ];
    let mut m = [0.0f64; 9];
    for i in 0..3 {
        for j in 0..3 {
            m[i * 3 + j] =
                r[i * 3] * t[j] + r[i * 3 + 1] * t[3 + j] + r[i * 3 + 2] * t[6 + j];
        }
    }
    let mut out = [0.0f64; 9];
    for i in 0..3 {
        for j in 0..3 {
            out[i * 3 + j] =
                m[i * 3] * r[j * 3] + m[i * 3 + 1] * r[j * 3 + 1] + m[i * 3 + 2] * r[j * 3 + 2];
        }
    }
    out
}

fn parse_vec3(v: &Value, default: V3) -> V3 {
    let Some(a) = v.as_array() else {
        return default;
    };
    let get = |i: usize| a.get(i).and_then(|x| x.as_f64()).unwrap_or(default[i]);
    [get(0), get(1), get(2)]
}

#[wasm_bindgen]
pub struct WasmTransformField {
    meta: Meta,
    node_index: NodeIndex,
    coords: Vec<f32>,
    field_ids: Vec<i32>,
    field_values: Vec<f64>,
    centroids: FxHashMap<i32, V3>,
    finished: bool,
    problem: Option<String>,
    transformed: u32,
    gaps: u32,
    out_values: Vec<f64>,
}

impl WasmTransformField {
    fn layout_error(&self) -> Option<String> {
        let meta = &self.meta;
        match meta.layout_kind {
            1 => {
                if meta.components != 9 {
                    return Some(format!(
                        "Tensor layout {} needs a 9-component field; this field has {}.",
                        meta.layout_name, meta.components
                    ));
                }
            }
            2 => {
                if meta.components != 4 {
                    return Some(format!(
                        "Tensor layout {} needs a 4-component field; this field has {}.",
                        meta.layout_name, meta.components
                    ));
                }
            }
            _ => {
                for &idx in &meta.indices {
                    if idx >= 0 && idx as usize >= meta.components {
                        return Some(format!(
                            "Tensor component index {} is outside this {}-component field.",
                            idx, meta.components
                        ));
                    }
                }
            }
        }
        None
    }
}

#[wasm_bindgen]
impl WasmTransformField {
    #[wasm_bindgen(constructor)]
    pub fn new(
        meta_json: String,
        node_ids: &[i32],
        coords: &[f32],
    ) -> Result<WasmTransformField, JsValue> {
        let v: Value =
            serde_json::from_str(&meta_json).map_err(|e| JsValue::from_str(&e.to_string()))?;
        let components = v["components"].as_u64().unwrap_or(0) as usize;
        let out_components = v["outComponents"].as_u64().unwrap_or(0) as usize;
        let is_tensor = v["isTensor"].as_bool().unwrap_or(false);
        let shear_factor = v["shear"].as_f64().unwrap_or(1.0);
        let kind = v["kind"].as_u64().unwrap_or(0) as u8;
        let layout_kind = v["layoutKind"].as_u64().unwrap_or(0) as u8;
        let layout_name = v["layoutName"].as_str().unwrap_or("").to_string();
        let mut indices = [-1i32; 6];
        if let Some(arr) = v["indices"].as_array() {
            for k in 0..indices.len().min(arr.len()) {
                indices[k] = arr[k].as_i64().unwrap_or(-1) as i32;
            }
        }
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
            let f = &v["frame"];
            Frame::Cylindrical {
                axis: parse_vec3(&f["axis"], [0.0, 0.0, 1.0]),
                origin: parse_vec3(&f["origin"], [0.0, 0.0, 0.0]),
                reference: if f["reference"].is_null() {
                    None
                } else {
                    Some(parse_vec3(&f["reference"], [1.0, 0.0, 0.0]))
                },
            }
        };
        Ok(WasmTransformField {
            meta: Meta {
                components,
                out_components,
                is_tensor,
                shear_factor,
                kind,
                layout_kind,
                layout_name,
                indices,
                frame,
            },
            node_index: NodeIndex::new(node_ids),
            coords: coords.to_vec(),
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
    pub fn set_field(&mut self, ids: &[i32], values: &[f64]) {
        self.field_ids = ids.to_vec();
        self.field_values = values.to_vec();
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
        for e in 0..count.min(entity_ids.len()) {
            let base = e.saturating_mul(stride);
            let mut sx = 0.0f64;
            let mut sy = 0.0f64;
            let mut sz = 0.0f64;
            let mut n = 0usize;
            for k in 0..stride {
                let Some(&id) = connectivity.get(base + k) else {
                    continue;
                };
                if let Some(idx) = self.node_index.get(id) {
                    let off = idx as usize * 3;
                    sx += self
                        .coords
                        .get(off)
                        .copied()
                        .map(|v| v as f64)
                        .unwrap_or(f64::NAN);
                    sy += self
                        .coords
                        .get(off + 1)
                        .copied()
                        .map(|v| v as f64)
                        .unwrap_or(f64::NAN);
                    sz += self
                        .coords
                        .get(off + 2)
                        .copied()
                        .map(|v| v as f64)
                        .unwrap_or(f64::NAN);
                    n += 1;
                }
            }
            if n > 0 {
                self.centroids
                    .insert(entity_ids[e], [sx / n as f64, sy / n as f64, sz / n as f64]);
            }
        }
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
                Frame::Cylindrical {
                    axis,
                    origin,
                    reference,
                } => {
                    let pos_opt = if meta.kind == 0 {
                        self.node_index.get(self.field_ids[i]).and_then(|idx| {
                            let off = idx as usize * 3;
                            let x = self.coords.get(off).copied()? as f64;
                            let y = self.coords.get(off + 1).copied()? as f64;
                            let z = self.coords.get(off + 2).copied()? as f64;
                            Some([x, y, z])
                        })
                    } else {
                        self.centroids.get(&self.field_ids[i]).copied()
                    };
                    let Some(pos) = pos_opt else {
                        for k in 0..out_c {
                            out[out_base + k] = f64::NAN;
                        }
                        gaps += 1;
                        continue;
                    };
                    match cylindrical_basis(pos, *axis, *origin, *reference) {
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
                    if let Some(err) = self.layout_error() {
                        problem = Some(err);
                        break;
                    }
                    layout_checked = true;
                }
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
                let f = meta.shear_factor;
                let xx = get(meta.indices[0]);
                let yy = get(meta.indices[1]);
                let zz = get(meta.indices[2]);
                let xy = get(meta.indices[3]) * f;
                let yz = get(meta.indices[4]) * f;
                let xz = get(meta.indices[5]) * f;
                let t = [xx, xy, xz, xy, yy, yz, xz, yz, zz];
                if !t.iter().all(|v| v.is_finite()) {
                    for k in 0..out_c {
                        out[out_base + k] = f64::NAN;
                    }
                    gaps += 1;
                    continue;
                }
                let rot = rotate_tensor_basis(t, &basis);
                if out_c == 9 {
                    out[out_base..out_base + 9].copy_from_slice(&rot);
                } else {
                    out[out_base] = rot[0];
                    out[out_base + 1] = rot[4];
                    out[out_base + 2] = rot[8];
                    out[out_base + 3] = rot[1];
                    out[out_base + 4] = rot[5];
                    out[out_base + 5] = rot[2];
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
                    for k in 0..out_c {
                        out[out_base + k] = f64::NAN;
                    }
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

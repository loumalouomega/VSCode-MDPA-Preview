//! Tensor invariants, cylindrical transforms and principal-direction glyphs,
//! mirroring `src/parser/tensorInvariants.ts`.

use wasm_bindgen::prelude::*;
use crate::fxhash::{FxHashMap, NodeIndex};

type V3 = [f64; 3];

#[derive(Clone)]
struct CylFrame { axis: V3, origin: V3, reference: Option<V3> }

struct TensorMeta {
    components: usize,
    indices: [i32; 6], // xx, yy, zz, xy, yz, xz (-1 = absent)
    shear_factor: f64,
    invariants: Vec<u8>,
    cylindrical: Option<CylFrame>,
    include_glyphs: bool,
    kind: u8, // 0 Nodal, 1 Elemental, 2 Conditional
}

struct TensorResult {
    invariant_buffers: Vec<Vec<f64>>,
    cylindrical: Option<Vec<f64>>,
    glyph_points: Vec<f32>,
    glyph_axes: Vec<f32>,
    glyph_values: Vec<f32>,
}

struct PrincipalDirections {
    values: V3,
    vectors: [V3; 3],
}

fn parse_vec3(v: &serde_json::Value, default: V3) -> V3 {
    let Some(a) = v.as_array() else { return default; };
    let get = |i: usize| a.get(i).and_then(|x| x.as_f64()).unwrap_or(default[i]);
    [get(0), get(1), get(2)]
}

fn hypot3(x: f64, y: f64, z: f64) -> f64 {
    (x * x + y * y + z * z).sqrt()
}

impl WasmTensorInvariants {
    fn norm3(v: V3) -> Result<V3, JsValue> {
        let n = hypot3(v[0], v[1], v[2]);
        if !(n > 0.0) {
            return Err(JsValue::from_str("Cylindrical axis/reference vector must be non-zero."));
        }
        Ok([v[0] / n, v[1] / n, v[2] / n])
    }

    fn cylindrical_basis(pos: V3, frame: &CylFrame) -> Result<[V3; 3], JsValue> {
        let ez = Self::norm3(frame.axis)?;
        let dx = pos[0] - frame.origin[0];
        let dy = pos[1] - frame.origin[1];
        let dz = pos[2] - frame.origin[2];
        let axial = dx * ez[0] + dy * ez[1] + dz * ez[2];
        let rx = dx - axial * ez[0];
        let ry = dy - axial * ez[1];
        let rz = dz - axial * ez[2];
        let r_len = hypot3(rx, ry, rz);
        let er = if r_len > 1e-12 {
            [rx / r_len, ry / r_len, rz / r_len]
        } else {
            let reference = frame.reference.unwrap_or_else(|| if ez[0].abs() < 0.9 { [1.0, 0.0, 0.0] } else { [0.0, 1.0, 0.0] });
            let proj = reference[0] * ez[0] + reference[1] * ez[1] + reference[2] * ez[2];
            Self::norm3([
                reference[0] - proj * ez[0],
                reference[1] - proj * ez[1],
                reference[2] - proj * ez[2],
            ])?
        };
        let etheta = Self::norm3([
            ez[1] * er[2] - ez[2] * er[1],
            ez[2] * er[0] - ez[0] * er[2],
            ez[0] * er[1] - ez[1] * er[0],
        ])?;
        Ok([er, etheta, ez])
    }

    fn transform_cylindrical(t: &[f64; 9], pos: V3, frame: &CylFrame) -> Result<[f64; 9], JsValue> {
        let [er, et, ez] = Self::cylindrical_basis(pos, frame)?;
        let r = [
            er[0], er[1], er[2],
            et[0], et[1], et[2],
            ez[0], ez[1], ez[2],
        ];
        let mut m = [0.0f64; 9];
        for i in 0..3 {
            for j in 0..3 {
                m[i * 3 + j] = r[i * 3] * t[j] + r[i * 3 + 1] * t[3 + j] + r[i * 3 + 2] * t[6 + j];
            }
        }
        let mut out = [0.0f64; 9];
        for i in 0..3 {
            for j in 0..3 {
                out[i * 3 + j] =
                    m[i * 3] * r[j * 3] + m[i * 3 + 1] * r[j * 3 + 1] + m[i * 3 + 2] * r[j * 3 + 2];
            }
        }
        Ok(out)
    }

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

    fn invariant_of(t: &[f64; 9], code: u8) -> f64 {
        let tr = t[0] + t[4] + t[8];
        let m = tr / 3.0;
        let dev = [
            t[0] - m, t[1], t[2],
            t[3], t[4] - m, t[5],
            t[6], t[7], t[8] - m,
        ];
        let mut dd = 0.0;
        for v in dev { dd += v * v; }
        match code {
            0 => tr,
            1 => m,
            2 => (1.5 * dd).sqrt(),
            3 => {
                let vm = (1.5 * dd).sqrt();
                if tr < 0.0 { -vm } else { vm }
            }
            4 => {
                let v = Self::principal_values(t);
                v[0] - v[2]
            }
            5 => dd / 2.0,
            6 => dd.sqrt(),
            7 => Self::principal_values(t)[0],
            8 => Self::principal_values(t)[1],
            9 => Self::principal_values(t)[2],
            10 => {
                let v = Self::principal_values(t);
                (v[0] - v[2]) / 2.0
            }
            _ => f64::NAN,
        }
    }

    fn principal_directions(t: &[f64; 9]) -> PrincipalDirections {
        let mut a = [t[0], t[1], t[2], t[1], t[4], t[5], t[2], t[5], t[8]];
        let mut v = [1.0, 0.0, 0.0, 0.0, 1.0, 0.0, 0.0, 0.0, 1.0];
        let scale = 1.0f64.max(
            a[0].abs() + a[4].abs() + a[8].abs() + a[1].abs() + a[2].abs() + a[5].abs()
        );
        let tol = 1e-13 * scale;
        for _ in 0..50 {
            let mut p = 0usize;
            let mut q = 1usize;
            let mut max_off = a[1].abs();
            if a[2].abs() > max_off { p = 0; q = 2; max_off = a[2].abs(); }
            if a[5].abs() > max_off { p = 1; q = 2; max_off = a[5].abs(); }
            if max_off <= tol { break; }
            let app = a[p * 3 + p];
            let aqq = a[q * 3 + q];
            let apq = a[p * 3 + q];
            let tau = (aqq - app) / (2.0 * apq);
            let t_rot = if tau >= 0.0 {
                1.0 / (tau + (1.0 + tau * tau).sqrt())
            } else {
                -1.0 / (-tau + (1.0 + tau * tau).sqrt())
            };
            let c = 1.0 / (1.0 + t_rot * t_rot).sqrt();
            let s = t_rot * c;
            a[p * 3 + p] = app - t_rot * apq;
            a[q * 3 + q] = aqq + t_rot * apq;
            a[p * 3 + q] = 0.0;
            a[q * 3 + p] = 0.0;
            let r = 3 - p - q;
            let arp = a[r * 3 + p];
            let arq = a[r * 3 + q];
            a[r * 3 + p] = c * arp - s * arq;
            a[p * 3 + r] = a[r * 3 + p];
            a[r * 3 + q] = s * arp + c * arq;
            a[q * 3 + r] = a[r * 3 + q];
            for i in 0..3 {
                let vip = v[i * 3 + p];
                let viq = v[i * 3 + q];
                v[i * 3 + p] = c * vip - s * viq;
                v[i * 3 + q] = s * vip + c * viq;
            }
        }
        let mut pairs: Vec<(f64, V3)> = (0..3).map(|col| {
            let vx = v[col];
            let vy = v[3 + col];
            let vz = v[6 + col];
            let n = hypot3(vx, vy, vz);
            let n = if n == 0.0 { 1.0 } else { n };
            (a[col * 3 + col], [vx / n, vy / n, vz / n])
        }).collect();
        pairs.sort_by(|x, y| y.0.partial_cmp(&x.0).unwrap_or(std::cmp::Ordering::Equal));
        PrincipalDirections {
            values: [pairs[0].0, pairs[1].0, pairs[2].0],
            vectors: [pairs[0].1, pairs[1].1, pairs[2].1],
        }
    }

    fn compute_result(&mut self) -> Result<TensorResult, JsValue> {
        let n = self.field_ids.len();
        let w = self.meta.components;
        let need_positions = self.meta.cylindrical.is_some() || self.meta.include_glyphs;
        let positions: Vec<f64> = if need_positions {
            let mut p = vec![0.0f64; n * 3];
            if self.meta.kind == 0 {
                for i in 0..n {
                    if let Some(idx) = self.node_index.get(self.field_ids[i]) {
                        let off = idx as usize * 3;
                        if off + 2 < self.coords.len() {
                            p[i * 3] = self.coords[off] as f64;
                            p[i * 3 + 1] = self.coords[off + 1] as f64;
                            p[i * 3 + 2] = self.coords[off + 2] as f64;
                        }
                    }
                }
            } else {
                for i in 0..n {
                    if let Some(c) = self.centroids.get(&self.field_ids[i]) {
                        p[i * 3] = c[0];
                        p[i * 3 + 1] = c[1];
                        p[i * 3 + 2] = c[2];
                    }
                }
            }
            p
        } else {
            Vec::new()
        };
        let inv_count = self.meta.invariants.len();
        let mut inv_buffers: Vec<Vec<f64>> = (0..inv_count).map(|_| vec![0.0f64; n]).collect();
        let mut cyl_buf: Option<Vec<f64>> = self.meta.cylindrical.as_ref().map(|_| vec![0.0f64; n * 6]);
        let mut glyph_points: Vec<f32> = Vec::new();
        let mut glyph_axes: Vec<f32> = Vec::new();
        let mut glyph_values: Vec<f32> = Vec::new();
        let idx = self.meta.indices;
        let factor = self.meta.shear_factor;
        for i in 0..n {
            let get = |k: i32| -> f64 {
                if k < 0 { return 0.0; }
                let off = i * w + k as usize;
                self.field_values.get(off).copied().unwrap_or(f64::NAN)
            };
            let xx = get(idx[0]);
            let yy = get(idx[1]);
            let zz = get(idx[2]);
            let xy = get(idx[3]) * factor;
            let yz = get(idx[4]) * factor;
            let xz = get(idx[5]) * factor;
            let mut t = [xx, xy, xz, xy, yy, yz, xz, yz, zz];
            if !t.iter().all(|v| v.is_finite()) {
                for buf in &mut inv_buffers { buf[i] = f64::NAN; }
                if let Some(buf) = &mut cyl_buf {
                    for k in 0..6 { buf[i * 6 + k] = f64::NAN; }
                }
                continue;
            }
            if let Some(frame) = &self.meta.cylindrical {
                let pos = [positions[i * 3], positions[i * 3 + 1], positions[i * 3 + 2]];
                t = Self::transform_cylindrical(&t, pos, frame)?;
                if let Some(buf) = &mut cyl_buf {
                    buf[i * 6] = t[0];
                    buf[i * 6 + 1] = t[4];
                    buf[i * 6 + 2] = t[8];
                    buf[i * 6 + 3] = t[1];
                    buf[i * 6 + 4] = t[5];
                    buf[i * 6 + 5] = t[2];
                }
            }
            for (k, &code) in self.meta.invariants.iter().enumerate() {
                inv_buffers[k][i] = Self::invariant_of(&t, code);
            }
            if self.meta.include_glyphs {
                let pd = Self::principal_directions(&t);
                let px = positions[i * 3] as f32;
                let py = positions[i * 3 + 1] as f32;
                let pz = positions[i * 3 + 2] as f32;
                for d in 0..3 {
                    let val = pd.values[d];
                    if !val.is_finite() || val == 0.0 { continue; }
                    let vec = pd.vectors[d];
                    glyph_points.extend_from_slice(&[px, py, pz]);
                    glyph_axes.extend_from_slice(&[vec[0] as f32, vec[1] as f32, vec[2] as f32]);
                    glyph_values.push(val as f32);
                }
            }
        }
        Ok(TensorResult {
            invariant_buffers: inv_buffers,
            cylindrical: cyl_buf,
            glyph_points,
            glyph_axes,
            glyph_values,
        })
    }
}

#[wasm_bindgen]
pub struct WasmTensorInvariants {
    meta: TensorMeta,
    node_index: NodeIndex,
    node_ids: Vec<i32>,
    coords: Vec<f32>,
    field_ids: Vec<i32>,
    field_values: Vec<f64>,
    centroids: FxHashMap<i32, V3>,
    result: Option<TensorResult>,
}

#[wasm_bindgen]
impl WasmTensorInvariants {
    #[wasm_bindgen(constructor)]
    pub fn new(meta_json: String, node_ids: &[i32], coords: &[f32]) -> Result<WasmTensorInvariants, JsValue> {
        let meta_v: serde_json::Value =
            serde_json::from_str(&meta_json).map_err(|e| JsValue::from_str(&e.to_string()))?;
        let components = meta_v["components"].as_u64().unwrap_or(0) as usize;
        let mut indices = [-1i32; 6];
        if let Some(arr) = meta_v["indices"].as_array() {
            for k in 0..indices.len().min(arr.len()) {
                indices[k] = arr[k].as_i64().unwrap_or(-1) as i32;
            }
        }
        let shear_factor = meta_v["shear"].as_f64().unwrap_or(1.0);
        let invariants: Vec<u8> = meta_v["invariants"].as_array().map(|a| {
            a.iter().filter_map(|v| v.as_u64().map(|x| x as u8)).collect()
        }).unwrap_or_default();
        let cylindrical = if meta_v["cylindrical"].is_null() {
            None
        } else {
            let c = &meta_v["cylindrical"];
            Some(CylFrame {
                axis: parse_vec3(&c["axis"], [0.0, 0.0, 1.0]),
                origin: parse_vec3(&c["origin"], [0.0, 0.0, 0.0]),
                reference: if c["reference"].is_null() {
                    None
                } else {
                    Some(parse_vec3(&c["reference"], [1.0, 0.0, 0.0]))
                },
            })
        };
        let include_glyphs = meta_v["includePrincipalGlyphs"].as_bool().unwrap_or(false);
        let kind = meta_v["kind"].as_u64().unwrap_or(0) as u8;
        Ok(WasmTensorInvariants {
            meta: TensorMeta {
                components, indices, shear_factor, invariants, cylindrical, include_glyphs, kind,
            },
            node_index: NodeIndex::new(node_ids),
            node_ids: node_ids.to_vec(),
            coords: coords.to_vec(),
            field_ids: Vec::new(),
            field_values: Vec::new(),
            centroids: FxHashMap::default(),
            result: None,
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
        block_kind: u32,
        count: usize,
        stride: usize,
        entity_ids: &[i32],
        connectivity: &[i32],
    ) {
        if self.meta.kind == 0 || stride == 0 { return; }
        let expected = if self.meta.kind == 1 { 0 } else { 1 };
        if block_kind != expected { return; }
        let _ = &self.node_ids;
        for e in 0..count.min(entity_ids.len()) {
            let base = e * stride;
            if base >= connectivity.len() { continue; }
            let end = (base + stride).min(connectivity.len());
            let (mut sx, mut sy, mut sz) = (0.0f64, 0.0f64, 0.0f64);
            let mut found = 0usize;
            for k in base..end {
                if let Some(idx) = self.node_index.get(connectivity[k]) {
                    let off = idx as usize * 3;
                    if off + 2 < self.coords.len() {
                        sx += self.coords[off] as f64;
                        sy += self.coords[off + 1] as f64;
                        sz += self.coords[off + 2] as f64;
                        found += 1;
                    }
                }
            }
            if found > 0 {
                self.centroids.insert(entity_ids[e], [sx / found as f64, sy / found as f64, sz / found as f64]);
            }
        }
    }

    #[wasm_bindgen(js_name = finish)]
    pub fn finish(&mut self) -> Result<(), JsValue> {
        if self.result.is_some() { return Ok(()); }
        let result = self.compute_result()?;
        self.result = Some(result);
        Ok(())
    }

    #[wasm_bindgen(js_name = invariantBuffer)]
    pub fn invariant_buffer(&self, k: usize) -> js_sys::Float64Array {
        match &self.result {
            Some(r) => match r.invariant_buffers.get(k) {
                Some(buf) => js_sys::Float64Array::from(buf.as_slice()),
                None => js_sys::Float64Array::new_with_length(0),
            },
            None => js_sys::Float64Array::new_with_length(0),
        }
    }

    #[wasm_bindgen(js_name = cylindricalBuffer)]
    pub fn cylindrical_buffer(&self) -> js_sys::Float64Array {
        match &self.result {
            Some(r) => match &r.cylindrical {
                Some(buf) => js_sys::Float64Array::from(buf.as_slice()),
                None => js_sys::Float64Array::new_with_length(0),
            },
            None => js_sys::Float64Array::new_with_length(0),
        }
    }

    #[wasm_bindgen(js_name = glyphPoints)]
    pub fn glyph_points(&self) -> js_sys::Float32Array {
        match &self.result {
            Some(r) => js_sys::Float32Array::from(r.glyph_points.as_slice()),
            None => js_sys::Float32Array::new_with_length(0),
        }
    }

    #[wasm_bindgen(js_name = glyphAxes)]
    pub fn glyph_axes(&self) -> js_sys::Float32Array {
        match &self.result {
            Some(r) => js_sys::Float32Array::from(r.glyph_axes.as_slice()),
            None => js_sys::Float32Array::new_with_length(0),
        }
    }

    #[wasm_bindgen(js_name = glyphValues)]
    pub fn glyph_values(&self) -> js_sys::Float32Array {
        match &self.result {
            Some(r) => js_sys::Float32Array::from(r.glyph_values.as_slice()),
            None => js_sys::Float32Array::new_with_length(0),
        }
    }

    #[wasm_bindgen(js_name = glyphCount)]
    pub fn glyph_count(&self) -> u32 {
        self.result.as_ref().map(|r| r.glyph_values.len() as u32).unwrap_or(0)
    }
}

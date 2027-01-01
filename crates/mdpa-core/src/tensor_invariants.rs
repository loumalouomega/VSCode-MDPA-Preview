//! Tensor invariants, cylindrical transforms and principal-direction glyphs,
//! mirroring `src/parser/tensorInvariants.ts`.

use std::cell::OnceCell;
use crate::mesh_edit::{add_centroids, cylinder, TensorField};
use kkss_common::vec3::norm;
use kkss_common::tensor::{deviator_squared, principal_values, rotate, six_components, trace, von_mises, Cylinder, Tensor};
use crate::mesh_edit::parse_json;
use wasm_bindgen::prelude::*;
use crate::fxhash::FxHashMap;
use kkss_common::cells::nodes::Nodes;

type V3 = [f64; 3];

struct TensorMeta {
    tensor: TensorField,
    invariants: Vec<u8>,
    cylindrical: Option<Cylinder>,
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

/// Invariants by the codes the caller sends. Several share the principal values,
/// so `principal` works them out at most once per tensor.
#[inline]
fn invariant_of(t: &Tensor, code: u8, principal: &OnceCell<V3>) -> f64 {
    let v = |k: usize| principal.get_or_init(|| principal_values(t))[k];
    match code {
        0 => trace(t),
        1 => trace(t) / 3.0,
        2 => von_mises(t),
        3 if trace(t) < 0.0 => -von_mises(t),
        3 => von_mises(t),
        4 => v(0) - v(2),
        5 => deviator_squared(t) / 2.0,
        6 => deviator_squared(t).sqrt(),
        7 | 8 | 9 => v(code as usize - 7),
        10 => (v(0) - v(2)) / 2.0,
        _ => f64::NAN,
    }
}

impl WasmTensorInvariants {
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
            let n = norm([vx, vy, vz]);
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
        let need_positions = self.meta.cylindrical.is_some() || self.meta.include_glyphs;
        let positions: Vec<f64> = if need_positions {
            let at = |id: &i32| match self.meta.kind {
                0 => self.nodes.get(*id),
                _ => self.centroids.get(id).copied(),
            };
            self.field_ids.iter().flat_map(|id| at(id).unwrap_or_default()).collect()
        } else {
            Vec::new()
        };
        let inv_count = self.meta.invariants.len();
        let mut inv_buffers: Vec<Vec<f64>> = (0..inv_count).map(|_| vec![0.0f64; n]).collect();
        let mut cyl_buf: Option<Vec<f64>> = self.meta.cylindrical.as_ref().map(|_| vec![0.0f64; n * 6]);
        let mut glyph_points: Vec<f32> = Vec::new();
        let mut glyph_axes: Vec<f32> = Vec::new();
        let mut glyph_values: Vec<f32> = Vec::new();
        for i in 0..n {
            let Some(row) = self.meta.tensor.row(&self.field_values, i) else {
                for buf in &mut inv_buffers { buf[i] = f64::NAN; }
                if let Some(buf) = &mut cyl_buf { buf[i * 6..i * 6 + 6].fill(f64::NAN); }
                continue;
            };
            let rotated;
            let mut t = &row;
            if let (Some(frame), Some(buf)) = (&self.meta.cylindrical, &mut cyl_buf) {
                let pos = [positions[i * 3], positions[i * 3 + 1], positions[i * 3 + 2]];
                rotated = rotate(t, &frame.basis_at(pos).map_err(|e| JsValue::from_str(&e))?);
                t = &rotated;
                buf[i * 6..i * 6 + 6].copy_from_slice(&six_components(t));
            }
            let principal = OnceCell::new();
            for (buf, &code) in inv_buffers.iter_mut().zip(&self.meta.invariants) {
                buf[i] = invariant_of(t, code, &principal);
            }
            if self.meta.include_glyphs {
                let pd = Self::principal_directions(t);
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
    nodes: Nodes,
    field_ids: Vec<i32>,
    field_values: Vec<f64>,
    centroids: FxHashMap<i32, V3>,
    result: Option<TensorResult>,
}

#[wasm_bindgen]
impl WasmTensorInvariants {
    #[wasm_bindgen(constructor)]
    pub fn new(meta_json: String, node_ids: &[i32], coords: Vec<f32>) -> Result<WasmTensorInvariants, JsValue> {
        let meta_v = parse_json(&meta_json)?;
        let components = meta_v["components"].as_u64().unwrap_or(0) as usize;
        let tensor = TensorField::parse(&meta_v, components);
        let invariants: Vec<u8> = meta_v["invariants"].as_array().map(|a| {
            a.iter().filter_map(|v| v.as_u64().map(|x| x as u8)).collect()
        }).unwrap_or_default();
        let cylindrical = if meta_v["cylindrical"].is_null() {
            None
        } else {
            Some(cylinder(&meta_v["cylindrical"]))
        };
        let include_glyphs = meta_v["includePrincipalGlyphs"].as_bool().unwrap_or(false);
        let kind = meta_v["kind"].as_u64().unwrap_or(0) as u8;
        Ok(WasmTensorInvariants {
            meta: TensorMeta {
                tensor, invariants, cylindrical, include_glyphs, kind,
            },
            nodes: Nodes::new(node_ids, coords),
            field_ids: Vec::new(),
            field_values: Vec::new(),
            centroids: FxHashMap::default(),
            result: None,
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
        block_kind: u32,
        count: usize,
        stride: usize,
        entity_ids: &[i32],
        connectivity: &[i32],
    ) {
        if self.meta.kind == 0 || stride == 0 { return; }
        let expected = if self.meta.kind == 1 { 0 } else { 1 };
        if block_kind != expected { return; }
        add_centroids(&mut self.centroids, &self.nodes, count, stride, entity_ids, connectivity);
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

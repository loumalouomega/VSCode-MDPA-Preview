//! Beam/section drawing data, mirroring `buildBeamDrawing` and
//! `beamLocalAxes` in `src/parser/render/sections.ts` (roadmap item 87
//! follow-up): glyph midpoint/axis/profile arrays (including rectangular and
//! I-beam dimension solving from section inertias), and local beam frames
//! from default Kratos rules / `LOCAL_AXIS_2` / `ANG_ROT`.

use crate::fxhash::{FxHashMap, NodeIndex};
use serde_json::Value;
use wasm_bindgen::prelude::*;

fn hypot3(a: f64, b: f64, c: f64) -> f64 {
    if a.is_infinite() || b.is_infinite() || c.is_infinite() {
        return f64::INFINITY;
    }
    if a.is_nan() || b.is_nan() || c.is_nan() {
        return f64::NAN;
    }
    let m = a.abs().max(b.abs()).max(c.abs());
    if m == 0.0 {
        return 0.0;
    }
    let x = a / m;
    let y = b / m;
    let z = c / m;
    m * (x * x + y * y + z * z).sqrt()
}

fn cross(a: [f64; 3], b: [f64; 3]) -> [f64; 3] {
    [
        a[1] * b[2] - a[2] * b[1],
        a[2] * b[0] - a[0] * b[2],
        a[0] * b[1] - a[1] * b[0],
    ]
}

fn normalize(v: [f64; 3]) -> Option<[f64; 3]> {
    let len = hypot3(v[0], v[1], v[2]);
    if len > 0.0 && len.is_finite() {
        Some([v[0] / len, v[1] / len, v[2] / len])
    } else {
        None
    }
}

fn default_beam_frame(x: [f64; 3], ang_rot: f64) -> ([f64; 3], [f64; 3]) {
    let eps = f64::EPSILON;
    let (v2, v3);
    if (x[2] - 1.0).abs() < eps {
        v2 = [0.0, 1.0, 0.0];
        v3 = [-1.0, 0.0, 0.0];
    } else if (x[2] + 1.0).abs() < eps {
        v2 = [0.0, 1.0, 0.0];
        v3 = [1.0, 0.0, 0.0];
    } else {
        let up = [0.0, 0.0, 1.0];
        v2 = normalize(cross(up, x)).unwrap_or([0.0, 1.0, 0.0]);
        let mut v3_raw = cross(x, v2);
        let l3 = hypot3(v3_raw[0], v3_raw[1], v3_raw[2]);
        v3_raw = [v3_raw[0] / l3, v3_raw[1] / l3, v3_raw[2] / l3];
        v3 = v3_raw;
    }
    if ang_rot.abs() > 0.0 {
        let c = ang_rot.cos();
        let s = ang_rot.sin();
        let y = [
            v2[0] * c + v3[0] * s,
            v2[1] * c + v3[1] * s,
            v2[2] * c + v3[2] * s,
        ];
        let z = [
            v3[0] * c - v2[0] * s,
            v3[1] * c - v2[1] * s,
            v3[2] * c - v2[2] * s,
        ];
        let ly = hypot3(y[0], y[1], y[2]);
        let lz = hypot3(z[0], z[1], z[2]);
        (
            [y[0] / ly, y[1] / ly, y[2] / ly],
            [z[0] / lz, z[1] / lz, z[2] / lz],
        )
    } else {
        (v2, v3)
    }
}

fn rect_dims(area: f64, i22: f64, i33: f64) -> Option<(f64, f64)> {
    if !(area > 0.0) || !(i22 > 0.0) || !(i33 > 0.0) {
        return None;
    }
    if !(area.is_finite() && i22.is_finite() && i33.is_finite()) {
        return None;
    }
    let w = ((12.0 * i22) / area).sqrt();
    let h = ((12.0 * i33) / area).sqrt();
    if !(w.is_finite() && w > 0.0 && h.is_finite() && h > 0.0) {
        return None;
    }
    if ((w * h - area) / area).abs() > 0.25 {
        return None;
    }
    Some((h, w))
}

fn i_beam_residuals(area: f64, i22: f64, i33: f64, h: f64, w: f64) -> (f64, f64) {
    let disc = (2.0 * w + h) * (2.0 * w + h) - 8.0 * area;
    if !(disc > 0.0) {
        return (f64::INFINITY, f64::NAN);
    }
    let t = ((2.0 * w + h) - disc.sqrt()) / 4.0;
    if !(t > 0.0) || !(2.0 * t < h) || !(t < w) {
        return (f64::INFINITY, f64::NAN);
    }
    let a = 2.0 * w * t + (h - 2.0 * t) * t;
    let iz = (w * h.powi(3) - (w - t) * (h - 2.0 * t).powi(3)) / 12.0;
    let iy = (2.0 * t * w.powi(3) + (h - 2.0 * t) * t.powi(3)) / 12.0;
    if !(iz > 0.0) || !(iy > 0.0) {
        return (f64::INFINITY, f64::NAN);
    }
    let ry = (iy - i22) / i22;
    let rz = (iz - i33) / i33;
    let ra = (a - area) / area;
    (ry * ry + rz * rz + ra * ra, t)
}

fn i_beam_dims(area: f64, i22: f64, i33: f64) -> Option<(f64, f64)> {
    if !(area > 0.0) || !(i22 > 0.0) || !(i33 > 0.0) {
        return None;
    }
    if !(area.is_finite() && i22.is_finite() && i33.is_finite()) {
        return None;
    }
    let rect = rect_dims(area, i22, i33);
    let mut h = rect.map(|(h, _)| h).unwrap_or_else(|| (area * 2.0).sqrt());
    let mut w = rect.map(|(_, w)| w).unwrap_or_else(|| (area / 2.0).sqrt());
    let mut best = i_beam_residuals(area, i22, i33, h, w).0;
    if !best.is_finite() {
        h = (area * 2.0).sqrt();
        w = (area / 2.0).sqrt();
        best = i_beam_residuals(area, i22, i33, h, w).0;
    }
    let mut step = 0.25;
    let mut iter = 0;
    while iter < 500 && step > 1e-9 {
        let mut improved = false;
        // Coordinate descent over h, then w, probing +step and -step exactly
        // in the TypeScript oracle's order.
        for dir in [1.0f64, -1.0f64] {
            let v0 = h;
            h = v0 * (1.0 + dir * step);
            let r = i_beam_residuals(area, i22, i33, h, w).0;
            if r < best {
                best = r;
                improved = true;
            } else {
                h = v0;
            }
        }
        for dir in [1.0f64, -1.0f64] {
            let v0 = w;
            w = v0 * (1.0 + dir * step);
            let r = i_beam_residuals(area, i22, i33, h, w).0;
            if r < best {
                best = r;
                improved = true;
            } else {
                w = v0;
            }
        }
        if !improved {
            step *= 0.5;
        }
        if best < 1e-12 {
            break;
        }
        iter += 1;
    }
    if !(best < 0.0025) {
        return None;
    }
    let (_, t) = i_beam_residuals(area, i22, i33, h, w);
    if !(t > 0.0) || !(2.0 * t < h) || !(t < w) {
        return None;
    }
    Some((h, w))
}

#[derive(Clone, Copy)]
struct DrawingProperty {
    area: f64,
    i22: f64,
    i33: f64,
    shape: u8,
}

impl Default for DrawingProperty {
    fn default() -> Self {
        DrawingProperty {
            area: f64::NAN,
            i22: f64::NAN,
            i33: f64::NAN,
            shape: 0,
        }
    }
}

/// Glyph centers/axes plus per-cell section profile arrays, mirroring
/// `buildBeamDrawing` in `src/parser/render/sections.ts`.
#[wasm_bindgen]
pub struct WasmBeamDrawing {
    node_index: NodeIndex,
    coords: Vec<f32>,
    field_values: FxHashMap<i32, f64>,
    property_dense: Vec<DrawingProperty>,
    property_sparse: FxHashMap<i32, DrawingProperty>,
    fallback_diameter: f64,
    centers: Vec<f32>,
    axes: Vec<f32>,
    profile_shape: Vec<u8>,
    profile_h: Vec<f64>,
    profile_w: Vec<f64>,
    profile_equivalent: Vec<u8>,
    equivalent: u64,
    skipped: u64,
}

#[wasm_bindgen]
impl WasmBeamDrawing {
    #[wasm_bindgen(constructor)]
    pub fn new(
        meta_json: String,
        fallback_diameter: f64,
        node_count: u32,
        node_ids: &[i32],
        coords: &[f32],
        field_ids: &[i32],
        field_values: &[f64],
    ) -> Result<WasmBeamDrawing, JsValue> {
        let meta: Value =
            serde_json::from_str(&meta_json).map_err(|e| JsValue::from_str(&e.to_string()))?;
        let has_field = meta["hasField"].as_bool().unwrap_or(false);
        let n = (node_count as usize).min(node_ids.len());
        let mut by_id: FxHashMap<i32, f64> = FxHashMap::default();
        if has_field {
            by_id.reserve(field_ids.len());
            for i in 0..field_ids.len() {
                let v = field_values.get(i).copied().unwrap_or(f64::NAN);
                by_id.insert(field_ids[i], v);
            }
        }
        Ok(WasmBeamDrawing {
            node_index: NodeIndex::new(&node_ids[..n]),
            coords: coords.to_vec(),
            field_values: by_id,
            property_dense: Vec::new(),
            property_sparse: FxHashMap::default(),
            fallback_diameter,
            centers: Vec::new(),
            axes: Vec::new(),
            profile_shape: Vec::new(),
            profile_h: Vec::new(),
            profile_w: Vec::new(),
            profile_equivalent: Vec::new(),
            equivalent: 0,
            skipped: 0,
        })
    }

    #[wasm_bindgen(js_name = addProperty)]
    pub fn add_property(&mut self, id: i32, area: f64, i22: f64, i33: f64, shape: u32) {
        let prop = DrawingProperty {
            area,
            i22,
            i33,
            shape: shape as u8,
        };
        if id >= 0 && (id as u32) <= 1_048_576 {
            let idx = id as usize;
            if idx >= self.property_dense.len() {
                self.property_dense.resize(idx + 1, DrawingProperty::default());
            }
            self.property_dense[idx] = prop;
        } else {
            self.property_sparse.insert(id, prop);
        }
    }

    fn property_at(&self, id: i32) -> DrawingProperty {
        if id >= 0 && (id as usize) < self.property_dense.len() {
            self.property_dense[id as usize]
        } else {
            self.property_sparse
                .get(&id)
                .copied()
                .unwrap_or_default()
        }
    }

    fn coord_at(&self, node_id: Option<i32>) -> Option<[f64; 3]> {
        let row = self.node_index.get(node_id?)? as usize;
        let base = row.saturating_mul(3);
        let get = |k: usize| -> f64 {
            self.coords
                .get(base.saturating_add(k))
                .copied()
                .map(|v| v as f64)
                .unwrap_or(f64::NAN)
        };
        Some([get(0), get(1), get(2)])
    }

    #[wasm_bindgen(js_name = addBlock)]
    pub fn add_block(
        &mut self,
        count: usize,
        stride: i32,
        entity_ids: &[i32],
        has_property_ids: bool,
        connectivity: &[i32],
        property_ids: &[i32],
    ) {
        self.centers.reserve(count.saturating_mul(3));
        self.axes.reserve(count.saturating_mul(3));
        self.profile_shape.reserve(count);
        self.profile_h.reserve(count);
        self.profile_w.reserve(count);
        self.profile_equivalent.reserve(count);
        for i in 0..count {
            let base = (i as i64).saturating_mul(stride as i64);
            let n0 = if base >= 0 && (base as usize) < connectivity.len() {
                Some(connectivity[base as usize])
            } else {
                None
            };
            let n1_idx = base.saturating_add(1);
            let n1 = if n1_idx >= 0 && (n1_idx as usize) < connectivity.len() {
                Some(connectivity[n1_idx as usize])
            } else {
                None
            };
            let Some(a) = self.coord_at(n0) else {
                self.skipped += 1;
                continue;
            };
            let Some(c) = self.coord_at(n1) else {
                self.skipped += 1;
                continue;
            };
            let dx = c[0] - a[0];
            let dy = c[1] - a[1];
            let dz = c[2] - a[2];
            if !(dx.abs() + dy.abs() + dz.abs() > 0.0) {
                self.skipped += 1;
                continue;
            }
            let pid = if has_property_ids {
                property_ids.get(i).copied()
            } else {
                None
            };
            let prop = pid.map(|id| self.property_at(id)).unwrap_or_default();
            let mut area: Option<f64> = None;
            if prop.area.is_finite() && prop.area > 0.0 {
                area = Some(prop.area);
            }
            if area.is_none() {
                if let Some(&eid) = entity_ids.get(i) {
                    if let Some(&v) = self.field_values.get(&eid) {
                        if v.is_finite() && v > 0.0 {
                            area = Some(v);
                        }
                    }
                }
            }
            let (shape, h, w, is_equivalent) = match area {
                None => (0u8, self.fallback_diameter, self.fallback_diameter, true),
                Some(a_value) => {
                    let mut solved: Option<(u8, f64, f64)> = None;
                    if prop.shape == 1
                        && prop.i22.is_finite()
                        && prop.i22 > 0.0
                        && prop.i33.is_finite()
                        && prop.i33 > 0.0
                    {
                        if let Some((rh, rw)) = rect_dims(a_value, prop.i22, prop.i33) {
                            solved = Some((1, rh, rw));
                        }
                    } else if prop.shape == 2
                        && prop.i22.is_finite()
                        && prop.i22 > 0.0
                        && prop.i33.is_finite()
                        && prop.i33 > 0.0
                    {
                        if let Some((ih, iw)) = i_beam_dims(a_value, prop.i22, prop.i33) {
                            solved = Some((2, ih, iw));
                        }
                    }
                    match solved {
                        Some((s, ph, pw)) => (s, ph, pw, false),
                        None => {
                            let d = 2.0 * (a_value / std::f64::consts::PI).sqrt();
                            (0u8, d, d, true)
                        }
                    }
                }
            };
            if is_equivalent {
                self.equivalent += 1;
            }
            self.centers.push(((a[0] + c[0]) / 2.0) as f32);
            self.centers.push(((a[1] + c[1]) / 2.0) as f32);
            self.centers.push(((a[2] + c[2]) / 2.0) as f32);
            self.axes.push(dx as f32);
            self.axes.push(dy as f32);
            self.axes.push(dz as f32);
            self.profile_shape.push(shape);
            self.profile_h.push(h);
            self.profile_w.push(w);
            self.profile_equivalent.push(if is_equivalent { 1 } else { 0 });
        }
    }

    #[wasm_bindgen(js_name = centers)]
    pub fn centers(&self) -> js_sys::Float32Array {
        js_sys::Float32Array::from(self.centers.as_slice())
    }

    #[wasm_bindgen(js_name = axes)]
    pub fn axes(&self) -> js_sys::Float32Array {
        js_sys::Float32Array::from(self.axes.as_slice())
    }

    #[wasm_bindgen(js_name = profileShape)]
    pub fn profile_shape(&self) -> js_sys::Uint8Array {
        js_sys::Uint8Array::from(self.profile_shape.as_slice())
    }

    #[wasm_bindgen(js_name = profileH)]
    pub fn profile_h(&self) -> js_sys::Float64Array {
        js_sys::Float64Array::from(self.profile_h.as_slice())
    }

    #[wasm_bindgen(js_name = profileW)]
    pub fn profile_w(&self) -> js_sys::Float64Array {
        js_sys::Float64Array::from(self.profile_w.as_slice())
    }

    #[wasm_bindgen(js_name = profileEquivalent)]
    pub fn profile_equivalent(&self) -> js_sys::Uint8Array {
        js_sys::Uint8Array::from(self.profile_equivalent.as_slice())
    }

    #[wasm_bindgen(js_name = equivalent)]
    pub fn equivalent(&self) -> f64 {
        self.equivalent as f64
    }

    #[wasm_bindgen(js_name = skipped)]
    pub fn skipped(&self) -> f64 {
        self.skipped as f64
    }
}

fn axis2_map(has: bool, ids: &[i32], values: &[f64]) -> FxHashMap<i32, [f64; 3]> {
    let mut map = FxHashMap::default();
    if !has {
        return map;
    }
    map.reserve(ids.len());
    for i in 0..ids.len() {
        let base = i.saturating_mul(3);
        let get = |k: usize| -> f64 {
            values
                .get(base.saturating_add(k))
                .copied()
                .unwrap_or(f64::NAN)
        };
        map.insert(ids[i], [get(0), get(1), get(2)]);
    }
    map
}

/// Per-cell local beam axes plus mapping back to source blocks/cells,
/// mirroring `beamLocalAxes` in `src/parser/render/sections.ts`.
#[wasm_bindgen]
pub struct WasmBeamLocalAxes {
    node_index: NodeIndex,
    coords: Vec<f32>,
    ang_dense: Vec<f64>,
    ang_sparse: FxHashMap<i32, f64>,
    elemental_axis2: FxHashMap<i32, [f64; 3]>,
    conditional_axis2: FxHashMap<i32, [f64; 3]>,
    xs: Vec<f32>,
    ys: Vec<f32>,
    zs: Vec<f32>,
    order_blocks: Vec<u32>,
    order_indices: Vec<u32>,
    unresolvable: u64,
}

#[wasm_bindgen]
impl WasmBeamLocalAxes {
    #[wasm_bindgen(constructor)]
    pub fn new(
        node_count: u32,
        node_ids: &[i32],
        coords: &[f32],
        has_elemental_axis2: bool,
        elemental_ids: &[i32],
        elemental_values: &[f64],
        has_conditional_axis2: bool,
        conditional_ids: &[i32],
        conditional_values: &[f64],
    ) -> WasmBeamLocalAxes {
        let n = (node_count as usize).min(node_ids.len());
        WasmBeamLocalAxes {
            node_index: NodeIndex::new(&node_ids[..n]),
            coords: coords.to_vec(),
            ang_dense: Vec::new(),
            ang_sparse: FxHashMap::default(),
            elemental_axis2: axis2_map(has_elemental_axis2, elemental_ids, elemental_values),
            conditional_axis2: axis2_map(
                has_conditional_axis2,
                conditional_ids,
                conditional_values,
            ),
            xs: Vec::new(),
            ys: Vec::new(),
            zs: Vec::new(),
            order_blocks: Vec::new(),
            order_indices: Vec::new(),
            unresolvable: 0,
        }
    }

    #[wasm_bindgen(js_name = addProperty)]
    pub fn add_property(&mut self, id: i32, angle: f64) {
        if id >= 0 && (id as u32) <= 1_048_576 {
            let idx = id as usize;
            if idx >= self.ang_dense.len() {
                self.ang_dense.resize(idx + 1, f64::NAN);
            }
            self.ang_dense[idx] = angle;
        } else {
            self.ang_sparse.insert(id, angle);
        }
    }

    fn angle_at(&self, id: i32) -> f64 {
        if id >= 0 && (id as usize) < self.ang_dense.len() {
            let v = self.ang_dense[id as usize];
            if v.is_nan() { 0.0 } else { v }
        } else {
            self.ang_sparse.get(&id).copied().unwrap_or(0.0)
        }
    }

    fn coord_at(&self, node_id: Option<i32>) -> Option<[f64; 3]> {
        let row = self.node_index.get(node_id?)? as usize;
        let base = row.saturating_mul(3);
        let get = |k: usize| -> f64 {
            self.coords
                .get(base.saturating_add(k))
                .copied()
                .map(|v| v as f64)
                .unwrap_or(f64::NAN)
        };
        Some([get(0), get(1), get(2)])
    }

    #[wasm_bindgen(js_name = addBlock)]
    #[allow(clippy::too_many_arguments)]
    pub fn add_block(
        &mut self,
        block_ordinal: u32,
        is_elements: bool,
        count: usize,
        stride: i32,
        entity_ids: &[i32],
        has_property_ids: bool,
        connectivity: &[i32],
        property_ids: &[i32],
    ) {
        self.xs.reserve(count.saturating_mul(3));
        self.ys.reserve(count.saturating_mul(3));
        self.zs.reserve(count.saturating_mul(3));
        self.order_blocks.reserve(count);
        self.order_indices.reserve(count);
        for i in 0..count {
            let base = (i as i64).saturating_mul(stride as i64);
            let n0 = if base >= 0 && (base as usize) < connectivity.len() {
                Some(connectivity[base as usize])
            } else {
                None
            };
            let n1_idx = base.saturating_add(1);
            let n1 = if n1_idx >= 0 && (n1_idx as usize) < connectivity.len() {
                Some(connectivity[n1_idx as usize])
            } else {
                None
            };
            let (Some(a), Some(c)) = (self.coord_at(n0), self.coord_at(n1)) else {
                self.unresolvable += 1;
                continue;
            };
            let dir = normalize([c[0] - a[0], c[1] - a[1], c[2] - a[2]]);
            let Some(dir) = dir else {
                self.unresolvable += 1;
                continue;
            };
            let ang_rot = if has_property_ids {
                property_ids.get(i).map(|&pid| self.angle_at(pid)).unwrap_or(0.0)
            } else {
                0.0
            };
            let given = entity_ids.get(i).and_then(|&eid| {
                if is_elements {
                    self.elemental_axis2.get(&eid).copied()
                } else {
                    self.conditional_axis2.get(&eid).copied()
                }
            });
            let (y, z) = if let Some(g) = given {
                if let Some(zn) = normalize(cross(dir, g)) {
                    if let Some(yn) = normalize(cross(zn, dir)) {
                        (yn, zn)
                    } else {
                        default_beam_frame(dir, ang_rot)
                    }
                } else {
                    default_beam_frame(dir, ang_rot)
                }
            } else {
                default_beam_frame(dir, ang_rot)
            };
            self.xs.push(dir[0] as f32);
            self.xs.push(dir[1] as f32);
            self.xs.push(dir[2] as f32);
            self.ys.push(y[0] as f32);
            self.ys.push(y[1] as f32);
            self.ys.push(y[2] as f32);
            self.zs.push(z[0] as f32);
            self.zs.push(z[1] as f32);
            self.zs.push(z[2] as f32);
            self.order_blocks.push(block_ordinal);
            self.order_indices.push(i as u32);
        }
    }

    #[wasm_bindgen(js_name = x)]
    pub fn x(&self) -> js_sys::Float32Array {
        js_sys::Float32Array::from(self.xs.as_slice())
    }

    #[wasm_bindgen(js_name = y)]
    pub fn y(&self) -> js_sys::Float32Array {
        js_sys::Float32Array::from(self.ys.as_slice())
    }

    #[wasm_bindgen(js_name = z)]
    pub fn z(&self) -> js_sys::Float32Array {
        js_sys::Float32Array::from(self.zs.as_slice())
    }

    #[wasm_bindgen(js_name = orderBlock)]
    pub fn order_block(&self) -> js_sys::Uint32Array {
        js_sys::Uint32Array::from(self.order_blocks.as_slice())
    }

    #[wasm_bindgen(js_name = orderIndex)]
    pub fn order_index(&self) -> js_sys::Uint32Array {
        js_sys::Uint32Array::from(self.order_indices.as_slice())
    }

    #[wasm_bindgen(js_name = unresolvable)]
    pub fn unresolvable(&self) -> f64 {
        self.unresolvable as f64
    }
}

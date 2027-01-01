//! Beam/section drawing data, mirroring `buildBeamDrawing` and
//! `beamLocalAxes` in `src/parser/render/sections.ts` (roadmap item 87
//! follow-up): glyph midpoint/axis/profile arrays (including rectangular and
//! I-beam dimension solving from section inertias), and local beam frames
//! from default Kratos rules / `LOCAL_AXIS_2` / `ANG_ROT`.

use crate::mesh_edit::{getters, parse_json};
use kkss_common::jsmath::hypot3_scaled as hypot3;
use crate::beam_elements::{ends_of, first_nodes, positive, BeamLines, SectionAreas};
use crate::fxhash::{FxHashMap, IdMap};
use kkss_common::cells::nodes::Nodes;
use kkss_common::vec3::cross;
use wasm_bindgen::prelude::*;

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
    lines: BeamLines,
    areas: SectionAreas,
    properties: IdMap<DrawingProperty>,
    fallback_diameter: f64,
    profile_shape: Vec<u8>,
    profile_h: Vec<f64>,
    profile_w: Vec<f64>,
    profile_equivalent: Vec<u8>,
    equivalent: u64,
}

getters!(WasmBeamDrawing {
    centers: Float32Array = lines.centers,
    axes: Float32Array = lines.axes,
    profileShape: Uint8Array = profile_shape,
    profileH: Float64Array = profile_h,
    profileW: Float64Array = profile_w,
    profileEquivalent: Uint8Array = profile_equivalent,
});

#[wasm_bindgen]
impl WasmBeamDrawing {
    #[wasm_bindgen(constructor)]
    pub fn new(
        meta_json: String,
        fallback_diameter: f64,
        node_count: u32,
        node_ids: &[i32],
        coords: Vec<f32>,
        field_ids: &[i32],
        field_values: &[f64],
    ) -> Result<WasmBeamDrawing, JsValue> {
        let meta = parse_json(&meta_json)?;
        let has_field = meta["hasField"].as_bool().unwrap_or(false);
        Ok(WasmBeamDrawing {
            lines: BeamLines::new(node_count, node_ids, coords),
            areas: SectionAreas::new(has_field, field_ids, field_values),
            properties: IdMap::default(),
            fallback_diameter,
            profile_shape: Vec::new(),
            profile_h: Vec::new(),
            profile_w: Vec::new(),
            profile_equivalent: Vec::new(),
            equivalent: 0,
        })
    }

    #[wasm_bindgen(js_name = addProperty)]
    pub fn add_property(&mut self, id: i32, area: f64, i22: f64, i33: f64, shape: u32) {
        self.properties.insert(id, DrawingProperty { area, i22, i33, shape: shape as u8 });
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
        self.lines.reserve(count);
        self.profile_shape.reserve(count);
        self.profile_h.reserve(count);
        self.profile_w.reserve(count);
        self.profile_equivalent.reserve(count);
        let property_ids = if has_property_ids { property_ids } else { &[] };
        for i in 0..count {
            if !self.lines.add(i, stride, connectivity) {
                continue;
            }
            let prop = property_ids.get(i).and_then(|&p| self.properties.get(p)).unwrap_or_default();
            let area = self.areas.get(Some(prop.area), entity_ids.get(i));
            let solved = area.and_then(|a| {
                let (i22, i33) = (positive(prop.i22)?, positive(prop.i33)?);
                let dims = match prop.shape {
                    1 => rect_dims(a, i22, i33),
                    2 => i_beam_dims(a, i22, i33),
                    _ => None,
                };
                dims.map(|(h, w)| (prop.shape, h, w))
            });
            let is_equivalent = solved.is_none();
            let (shape, h, w) = solved.unwrap_or_else(|| {
                let d = area.map_or(self.fallback_diameter, |a| {
                    2.0 * (a / std::f64::consts::PI).sqrt()
                });
                (0, d, d)
            });
            if is_equivalent {
                self.equivalent += 1;
            }
            self.profile_shape.push(shape);
            self.profile_h.push(h);
            self.profile_w.push(w);
            self.profile_equivalent.push(if is_equivalent { 1 } else { 0 });
        }
    }

    #[wasm_bindgen(js_name = equivalent)]
    pub fn equivalent(&self) -> f64 {
        self.equivalent as f64
    }

    #[wasm_bindgen(js_name = skipped)]
    pub fn skipped(&self) -> f64 {
        self.lines.skipped as f64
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
    nodes: Nodes,
    angles: IdMap<f64>,
    elemental_axis2: FxHashMap<i32, [f64; 3]>,
    conditional_axis2: FxHashMap<i32, [f64; 3]>,
    xs: Vec<f32>,
    ys: Vec<f32>,
    zs: Vec<f32>,
    order_blocks: Vec<u32>,
    order_indices: Vec<u32>,
    unresolvable: u64,
}

getters!(WasmBeamLocalAxes {
    x: Float32Array = xs,
    y: Float32Array = ys,
    z: Float32Array = zs,
    orderBlock: Uint32Array = order_blocks,
    orderIndex: Uint32Array = order_indices,
});

#[wasm_bindgen]
impl WasmBeamLocalAxes {
    #[wasm_bindgen(constructor)]
    pub fn new(
        node_count: u32,
        node_ids: &[i32],
        coords: Vec<f32>,
        has_elemental_axis2: bool,
        elemental_ids: &[i32],
        elemental_values: &[f64],
        has_conditional_axis2: bool,
        conditional_ids: &[i32],
        conditional_values: &[f64],
    ) -> WasmBeamLocalAxes {
        WasmBeamLocalAxes {
            nodes: first_nodes(node_count, node_ids, coords),
            angles: IdMap::default(),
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
        self.angles.insert(id, angle);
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
        let property_ids = if has_property_ids { property_ids } else { &[] };
        let axis2 = if is_elements { &self.elemental_axis2 } else { &self.conditional_axis2 };
        for i in 0..count {
            let dir = ends_of(&self.nodes, i, stride, connectivity)
                .and_then(|(a, c)| normalize([c[0] - a[0], c[1] - a[1], c[2] - a[2]]));
            let Some(dir) = dir else {
                self.unresolvable += 1;
                continue;
            };
            let angle = property_ids.get(i).and_then(|&p| self.angles.get(p)).filter(|v| !v.is_nan());
            let (y, z) = entity_ids
                .get(i)
                .and_then(|eid| axis2.get(eid))
                .and_then(|&given| {
                    let z = normalize(cross(dir, given))?;
                    Some((normalize(cross(z, dir))?, z))
                })
                .unwrap_or_else(|| default_beam_frame(dir, angle.unwrap_or(0.0)));
            self.xs.extend(dir.map(|v| v as f32));
            self.ys.extend(y.map(|v| v as f32));
            self.zs.extend(z.map(|v| v as f32));
            self.order_blocks.push(block_ordinal);
            self.order_indices.push(i as u32);
        }
    }

    #[wasm_bindgen(js_name = unresolvable)]
    pub fn unresolvable(&self) -> f64 {
        self.unresolvable as f64
    }
}

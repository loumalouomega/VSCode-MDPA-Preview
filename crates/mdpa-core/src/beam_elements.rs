//! Beam/line element section statistics and default display radius, mirroring
//! `beamStats` and `defaultBeamRadius` in `src/parser/beamElements.ts`
//! (roadmap item 87 follow-up).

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

#[wasm_bindgen]
pub struct WasmBeamStats {
    field_values: FxHashMap<i32, f64>,
    property_areas: FxHashMap<i32, f64>,
    property_dense: Vec<f64>,
    blocks: u64,
    cells: u64,
    with_section: f64,
    elements_with_section: f64,
    radius_min: f64,
    radius_max: f64,
    finished: bool,
}

#[wasm_bindgen]
impl WasmBeamStats {
    #[wasm_bindgen(constructor)]
    pub fn new(
        meta_json: String,
        field_ids: &[i32],
        field_values: &[f64],
    ) -> Result<WasmBeamStats, JsValue> {
        let meta: Value =
            serde_json::from_str(&meta_json).map_err(|e| JsValue::from_str(&e.to_string()))?;
        let has_field = meta["hasField"].as_bool().unwrap_or(false);
        let mut by_id: FxHashMap<i32, f64> = FxHashMap::default();
        if has_field {
            by_id.reserve(field_ids.len());
            for i in 0..field_ids.len() {
                let v = field_values.get(i).copied().unwrap_or(f64::NAN);
                by_id.insert(field_ids[i], v);
            }
        }
        Ok(WasmBeamStats {
            field_values: by_id,
            property_areas: FxHashMap::default(),
            property_dense: Vec::new(),
            blocks: 0,
            cells: 0,
            with_section: 0.0,
            elements_with_section: 0.0,
            radius_min: f64::INFINITY,
            radius_max: f64::NEG_INFINITY,
            finished: false,
        })
    }

    #[wasm_bindgen(js_name = addProperty)]
    pub fn add_property(&mut self, id: i32, area: f64) {
        if id >= 0 && (id as u32) <= 1_048_576 {
            let idx = id as usize;
            if idx >= self.property_dense.len() {
                self.property_dense.resize(idx + 1, f64::NAN);
            }
            self.property_dense[idx] = area;
        } else {
            self.property_areas.insert(id, area);
        }
    }

    #[wasm_bindgen(js_name = addBlock)]
    pub fn add_block(
        &mut self,
        is_elements: bool,
        count: usize,
        entity_ids: &[i32],
        has_property_ids: bool,
        property_ids: &[i32],
    ) {
        self.blocks += 1;
        self.cells += count as u64;
        for i in 0..count {
            let mut area: Option<f64> = None;
            if has_property_ids {
                if let Some(&pid) = property_ids.get(i) {
                    let candidate = if pid >= 0 && (pid as usize) < self.property_dense.len() {
                        Some(self.property_dense[pid as usize])
                    } else {
                        self.property_areas.get(&pid).copied()
                    };
                    if let Some(a) = candidate {
                        if a.is_finite() && a > 0.0 {
                            area = Some(a);
                        }
                    }
                }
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
            if let Some(a) = area {
                self.with_section += 1.0;
                if is_elements {
                    self.elements_with_section += 1.0;
                }
                let r = (a / std::f64::consts::PI).sqrt();
                if r < self.radius_min {
                    self.radius_min = r;
                }
                if r > self.radius_max {
                    self.radius_max = r;
                }
            }
        }
    }

    #[wasm_bindgen(js_name = finish)]
    pub fn finish(&mut self) {
        if self.finished {
            return;
        }
        self.finished = true;
        if self.with_section == 0.0 {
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

    #[wasm_bindgen(js_name = withSection)]
    pub fn with_section(&self) -> f64 {
        self.with_section
    }

    #[wasm_bindgen(js_name = elementsWithSection)]
    pub fn elements_with_section(&self) -> f64 {
        self.elements_with_section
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

struct LineBlock {
    count: usize,
    stride: usize,
    connectivity: Vec<i32>,
}

#[wasm_bindgen]
pub struct WasmDefaultBeamRadius {
    node_index: NodeIndex,
    coords: Vec<f32>,
    bounds_min: [f64; 3],
    bounds_max: [f64; 3],
    blocks: Vec<LineBlock>,
    result: f64,
    finished: bool,
}

#[wasm_bindgen]
impl WasmDefaultBeamRadius {
    #[wasm_bindgen(constructor)]
    pub fn new(
        node_count: u32,
        node_ids: &[i32],
        coords: &[f32],
        min_x: f64,
        min_y: f64,
        min_z: f64,
        max_x: f64,
        max_y: f64,
        max_z: f64,
    ) -> WasmDefaultBeamRadius {
        let n = node_count as usize;
        let slice = if n <= node_ids.len() {
            &node_ids[..n]
        } else {
            node_ids
        };
        WasmDefaultBeamRadius {
            node_index: NodeIndex::new(slice),
            coords: coords.to_vec(),
            bounds_min: [min_x, min_y, min_z],
            bounds_max: [max_x, max_y, max_z],
            blocks: Vec::new(),
            result: 1.0,
            finished: false,
        }
    }

    #[wasm_bindgen(js_name = addBlock)]
    pub fn add_block(&mut self, count: usize, stride: usize, connectivity: &[i32]) {
        self.blocks.push(LineBlock {
            count,
            stride,
            connectivity: connectivity.to_vec(),
        });
    }

    #[wasm_bindgen(js_name = finish)]
    pub fn finish(&mut self) {
        if self.finished {
            return;
        }
        self.finished = true;
        let diag = hypot3(
            self.bounds_max[0] - self.bounds_min[0],
            self.bounds_max[1] - self.bounds_min[1],
            self.bounds_max[2] - self.bounds_min[2],
        );
        let usable_diag = diag.is_finite() && diag > 0.0;
        let fallback = if usable_diag { diag * 0.01 } else { 1.0 };
        let mut lengths: Vec<f64> = Vec::new();
        for block in &self.blocks {
            for i in 0..block.count {
                let base = i.saturating_mul(block.stride);
                let Some(&n1) = block.connectivity.get(base) else {
                    continue;
                };
                let Some(&n2) = block.connectivity.get(base.saturating_add(1)) else {
                    continue;
                };
                let Some(r1) = self.node_index.get(n1) else {
                    continue;
                };
                let Some(r2) = self.node_index.get(n2) else {
                    continue;
                };
                let b1 = (r1 as usize).saturating_mul(3);
                let b2 = (r2 as usize).saturating_mul(3);
                let ax = self.coords.get(b1).copied().unwrap_or(f32::NAN) as f64;
                let ay = self
                    .coords
                    .get(b1.saturating_add(1))
                    .copied()
                    .unwrap_or(f32::NAN) as f64;
                let az = self
                    .coords
                    .get(b1.saturating_add(2))
                    .copied()
                    .unwrap_or(f32::NAN) as f64;
                let cx = self.coords.get(b2).copied().unwrap_or(f32::NAN) as f64;
                let cy = self
                    .coords
                    .get(b2.saturating_add(1))
                    .copied()
                    .unwrap_or(f32::NAN) as f64;
                let cz = self
                    .coords
                    .get(b2.saturating_add(2))
                    .copied()
                    .unwrap_or(f32::NAN) as f64;
                let len = hypot3(cx - ax, cy - ay, cz - az);
                if len > 0.0 && len.is_finite() {
                    lengths.push(len);
                }
            }
        }
        if lengths.is_empty() {
            self.result = fallback;
            return;
        }
        lengths.sort_by(|a, b| a.partial_cmp(b).unwrap_or(std::cmp::Ordering::Equal));
        let median = lengths[lengths.len() >> 1];
        let r = median * (1.0 / 20.0);
        self.result = if r.is_finite() && r > 0.0 { r } else { fallback };
    }

    #[wasm_bindgen(js_name = result)]
    pub fn result(&self) -> f64 {
        self.result
    }
}

/// Per-cell midpoint/axis/radius arrays for drawing beam glyphs, mirroring
/// `buildBeamSegments` in `src/parser/beamElements.ts` (roadmap item 87
/// follow-up). Blocks are pre-filtered to line cells by the caller; cells with
/// missing endpoints or zero length are skipped. The custom `coordOf` callback
/// and deformed-warp path stay in TypeScript.
#[wasm_bindgen]
pub struct WasmBeamSegments {
    node_index: NodeIndex,
    coords: Vec<f32>,
    field_values: FxHashMap<i32, f64>,
    property_areas: FxHashMap<i32, f64>,
    property_dense: Vec<f64>,
    fallback_radius: f64,
    centers: Vec<f32>,
    axes: Vec<f32>,
    radii: Vec<f32>,
    skipped: u64,
}

#[wasm_bindgen]
impl WasmBeamSegments {
    #[wasm_bindgen(constructor)]
    pub fn new(
        meta_json: String,
        fallback_radius: f64,
        node_count: u32,
        node_ids: &[i32],
        coords: &[f32],
        field_ids: &[i32],
        field_values: &[f64],
    ) -> Result<WasmBeamSegments, JsValue> {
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
        Ok(WasmBeamSegments {
            node_index: NodeIndex::new(&node_ids[..n]),
            coords: coords.to_vec(),
            field_values: by_id,
            property_areas: FxHashMap::default(),
            property_dense: Vec::new(),
            fallback_radius: fallback_radius as f32 as f64,
            centers: Vec::new(),
            axes: Vec::new(),
            radii: Vec::new(),
            skipped: 0,
        })
    }

    #[wasm_bindgen(js_name = addProperty)]
    pub fn add_property(&mut self, id: i32, area: f64) {
        if id >= 0 && (id as u32) <= 1_048_576 {
            let idx = id as usize;
            if idx >= self.property_dense.len() {
                self.property_dense.resize(idx + 1, f64::NAN);
            }
            self.property_dense[idx] = area;
        } else {
            self.property_areas.insert(id, area);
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

    #[inline]
    fn find_property_area(&self, pid: i32) -> Option<f64> {
        if pid >= 0 && (pid as usize) < self.property_dense.len() {
            Some(self.property_dense[pid as usize])
        } else {
            self.property_areas.get(&pid).copied()
        }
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
        self.radii.reserve(count);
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
            let mut area: Option<f64> = None;
            if has_property_ids {
                if let Some(&pid) = property_ids.get(i) {
                    if let Some(a_value) = self.find_property_area(pid) {
                        if a_value.is_finite() && a_value > 0.0 {
                            area = Some(a_value);
                        }
                    }
                }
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
            let radius = match area {
                Some(a_value) => (a_value / std::f64::consts::PI).sqrt(),
                None => self.fallback_radius,
            };
            self.centers.push(((a[0] + c[0]) / 2.0) as f32);
            self.centers.push(((a[1] + c[1]) / 2.0) as f32);
            self.centers.push(((a[2] + c[2]) / 2.0) as f32);
            self.axes.push(dx as f32);
            self.axes.push(dy as f32);
            self.axes.push(dz as f32);
            self.radii.push(radius as f32);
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

    #[wasm_bindgen(js_name = radii)]
    pub fn radii(&self) -> js_sys::Float32Array {
        js_sys::Float32Array::from(self.radii.as_slice())
    }

    #[wasm_bindgen(js_name = count)]
    pub fn count(&self) -> f64 {
        self.radii.len() as f64
    }

    #[wasm_bindgen(js_name = skipped)]
    pub fn skipped(&self) -> f64 {
        self.skipped as f64
    }
}

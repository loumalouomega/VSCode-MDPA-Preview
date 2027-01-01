//! Beam/line element section statistics and default display radius, mirroring
//! `beamStats` and `defaultBeamRadius` in `src/parser/beamElements.ts`
//! (roadmap item 87 follow-up).

use crate::fxhash::{FxHashMap, IdMap};
use crate::mesh_edit::{getters, parse_json};
use kkss_common::cells::nodes::Nodes;
use kkss_common::jsmath::hypot3_scaled as hypot3;
use wasm_bindgen::prelude::*;

/// The section area of each cell: its property's when that is positive, or else
/// the value an area field gives it.
pub struct SectionAreas {
    by_entity: FxHashMap<i32, f64>,
}

pub fn positive(v: f64) -> Option<f64> {
    (v.is_finite() && v > 0.0).then_some(v)
}

impl SectionAreas {
    pub fn new(has_field: bool, ids: &[i32], values: &[f64]) -> SectionAreas {
        let value = |(i, &id): (usize, &i32)| (id, values.get(i).copied().unwrap_or(f64::NAN));
        let ids = if has_field { ids } else { &[] };
        SectionAreas { by_entity: ids.iter().enumerate().map(value).collect() }
    }

    pub fn get(&self, of_property: Option<f64>, entity: Option<&i32>) -> Option<f64> {
        of_property
            .and_then(positive)
            .or_else(|| self.by_entity.get(entity?).copied().and_then(positive))
    }
}

/// The midpoint and axis of each line cell. A cell without both end nodes or
/// with no length is skipped.
pub struct BeamLines {
    pub nodes: Nodes,
    pub centers: Vec<f32>,
    pub axes: Vec<f32>,
    pub skipped: u64,
}

impl BeamLines {
    pub fn new(node_count: u32, node_ids: &[i32], coords: Vec<f32>) -> BeamLines {
        BeamLines {
            nodes: first_nodes(node_count, node_ids, coords),
            centers: Vec::new(),
            axes: Vec::new(),
            skipped: 0,
        }
    }

    pub fn reserve(&mut self, count: usize) {
        self.centers.reserve(count * 3);
        self.axes.reserve(count * 3);
    }

    /// Adds cell `i` of a block. Returns whether it was drawn.
    pub fn add(&mut self, i: usize, stride: i32, connectivity: &[i32]) -> bool {
        let Some((a, c)) = ends_of(&self.nodes, i, stride, connectivity).filter(|(a, c)| {
            (c[0] - a[0]).abs() + (c[1] - a[1]).abs() + (c[2] - a[2]).abs() > 0.0
        }) else {
            self.skipped += 1;
            return false;
        };
        self.centers.extend([0, 1, 2].map(|k| ((a[k] + c[k]) / 2.0) as f32));
        self.axes.extend([0, 1, 2].map(|k| (c[k] - a[k]) as f32));
        true
    }
}

/// The first `count` nodes.
pub fn first_nodes(count: u32, ids: &[i32], coords: Vec<f32>) -> Nodes {
    Nodes::new(&ids[..ids.len().min(count as usize)], coords)
}

/// Both end points of cell `i`, when the block has them.
pub fn ends_of(
    nodes: &Nodes,
    i: usize,
    stride: i32,
    connectivity: &[i32],
) -> Option<([f64; 3], [f64; 3])> {
    let start = usize::try_from(i as i64 * stride as i64).ok()?;
    let point = |k: usize| nodes.get(*connectivity.get(start + k)?);
    Some((point(0)?, point(1)?))
}

/// The diagonal of the model's bounds when usable, and the display size used when
/// there is nothing better to go by.
pub fn default_size(min: [f64; 3], max: [f64; 3]) -> (Option<f64>, f64) {
    let diagonal = positive(hypot3(max[0] - min[0], max[1] - min[1], max[2] - min[2]));
    (diagonal, diagonal.map_or(1.0, |d| d * 0.01))
}

#[wasm_bindgen]
pub struct WasmBeamStats {
    areas: SectionAreas,
    properties: IdMap<f64>,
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
        let meta = parse_json(&meta_json)?;
        let has_field = meta["hasField"].as_bool().unwrap_or(false);
        Ok(WasmBeamStats {
            areas: SectionAreas::new(has_field, field_ids, field_values),
            properties: IdMap::default(),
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
        self.properties.insert(id, area);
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
        let property_ids = if has_property_ids { property_ids } else { &[] };
        for i in 0..count {
            let of_property = property_ids.get(i).and_then(|&p| self.properties.get(p));
            let Some(area) = self.areas.get(of_property, entity_ids.get(i)) else {
                continue;
            };
            self.with_section += 1.0;
            if is_elements {
                self.elements_with_section += 1.0;
            }
            let r = (area / std::f64::consts::PI).sqrt();
            self.radius_min = self.radius_min.min(r);
            self.radius_max = self.radius_max.max(r);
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
    stride: i32,
    connectivity: Vec<i32>,
}

#[wasm_bindgen]
pub struct WasmDefaultBeamRadius {
    nodes: Nodes,
    bounds: [[f64; 3]; 2],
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
        coords: Vec<f32>,
        min_x: f64,
        min_y: f64,
        min_z: f64,
        max_x: f64,
        max_y: f64,
        max_z: f64,
    ) -> WasmDefaultBeamRadius {
        WasmDefaultBeamRadius {
            nodes: first_nodes(node_count, node_ids, coords),
            bounds: [[min_x, min_y, min_z], [max_x, max_y, max_z]],
            blocks: Vec::new(),
            result: 1.0,
            finished: false,
        }
    }

    #[wasm_bindgen(js_name = addBlock)]
    pub fn add_block(&mut self, count: usize, stride: i32, connectivity: Vec<i32>) {
        self.blocks.push(LineBlock {
            count,
            stride,
            connectivity,
        });
    }

    #[wasm_bindgen(js_name = finish)]
    pub fn finish(&mut self) {
        if self.finished {
            return;
        }
        self.finished = true;
        let (_, fallback) = default_size(self.bounds[0], self.bounds[1]);
        let mut lengths: Vec<f64> = Vec::new();
        for block in &self.blocks {
            lengths.extend((0..block.count).filter_map(|i| {
                let (a, c) = ends_of(&self.nodes, i, block.stride, &block.connectivity)?;
                positive(hypot3(c[0] - a[0], c[1] - a[1], c[2] - a[2]))
            }));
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
    lines: BeamLines,
    areas: SectionAreas,
    properties: IdMap<f64>,
    fallback_radius: f64,
    radii: Vec<f32>,
}

getters!(WasmBeamSegments {
    centers: Float32Array = lines.centers,
    axes: Float32Array = lines.axes,
    radii: Float32Array = radii,
});

#[wasm_bindgen]
impl WasmBeamSegments {
    #[wasm_bindgen(constructor)]
    pub fn new(
        meta_json: String,
        fallback_radius: f64,
        node_count: u32,
        node_ids: &[i32],
        coords: Vec<f32>,
        field_ids: &[i32],
        field_values: &[f64],
    ) -> Result<WasmBeamSegments, JsValue> {
        let meta = parse_json(&meta_json)?;
        let has_field = meta["hasField"].as_bool().unwrap_or(false);
        Ok(WasmBeamSegments {
            lines: BeamLines::new(node_count, node_ids, coords),
            areas: SectionAreas::new(has_field, field_ids, field_values),
            properties: IdMap::default(),
            fallback_radius: fallback_radius as f32 as f64,
            radii: Vec::new(),
        })
    }

    #[wasm_bindgen(js_name = addProperty)]
    pub fn add_property(&mut self, id: i32, area: f64) {
        self.properties.insert(id, area);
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
        self.radii.reserve(count);
        let property_ids = if has_property_ids { property_ids } else { &[] };
        for i in 0..count {
            if !self.lines.add(i, stride, connectivity) {
                continue;
            }
            let of_property = property_ids.get(i).and_then(|&p| self.properties.get(p));
            let area = self.areas.get(of_property, entity_ids.get(i));
            let radius = area.map_or(self.fallback_radius, |a| (a / std::f64::consts::PI).sqrt());
            self.radii.push(radius as f32);
        }
    }

    #[wasm_bindgen(js_name = count)]
    pub fn count(&self) -> f64 {
        self.radii.len() as f64
    }

    #[wasm_bindgen(js_name = skipped)]
    pub fn skipped(&self) -> f64 {
        self.lines.skipped as f64
    }
}

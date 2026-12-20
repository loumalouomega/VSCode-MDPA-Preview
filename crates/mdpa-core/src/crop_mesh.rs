//! Crop-to-bbox/half-space (with orphan-node cleanup) and standalone orphan
//! node removal, mirroring `cropMesh.ts` / `removeOrphanNodes.ts` (roadmap
//! item 87 follow-up).

use crate::fxhash::{FxHashSet, NodeIndex};
use serde_json::{json, Value};
use wasm_bindgen::prelude::*;

enum IdSet {
    Dense {
        min: i64,
        bits: Vec<u8>,
        count: usize,
        extra: FxHashSet<i32>,
    },
    Sparse(FxHashSet<i32>),
}

impl IdSet {
    fn from_range(min: i64, max: i64, hint: usize) -> Self {
        if min == i64::MAX || max < min {
            return IdSet::Dense {
                min: 0,
                bits: Vec::new(),
                count: 0,
                extra: FxHashSet::default(),
            };
        }
        let span = max - min + 1;
        if span > 0
            && span as u64
                <= (hint as u64)
                    .saturating_mul(2)
                    .saturating_add(1024)
        {
            IdSet::Dense {
                min,
                bits: vec![0; span as usize],
                count: 0,
                extra: FxHashSet::default(),
            }
        } else {
            IdSet::Sparse(FxHashSet::with_capacity_and_hasher(
                hint.min(1 << 20),
                Default::default(),
            ))
        }
    }

    fn from_node_ids(node_ids: &[i32], node_count: usize) -> Self {
        let limit = node_count.min(node_ids.len());
        let mut min = i64::MAX;
        let mut max = i64::MIN;
        for &id in &node_ids[..limit] {
            let v = id as i64;
            if v < min {
                min = v;
            }
            if v > max {
                max = v;
            }
        }
        IdSet::from_range(min, max, limit)
    }

    #[inline]
    fn insert(&mut self, id: i32) {
        match self {
            IdSet::Dense {
                min,
                bits,
                count,
                extra,
            } => {
                let rel = id as i64 - *min;
                if rel >= 0 && (rel as usize) < bits.len() {
                    let idx = rel as usize;
                    if bits[idx] == 0 {
                        bits[idx] = 1;
                        *count += 1;
                    }
                } else if extra.insert(id) {
                    *count += 1;
                }
            }
            IdSet::Sparse(set) => {
                set.insert(id);
            }
        }
    }

    #[inline]
    fn contains(&self, id: i32) -> bool {
        match self {
            IdSet::Dense {
                min,
                bits,
                extra,
                ..
            } => {
                let rel = id as i64 - *min;
                if rel >= 0 && (rel as usize) < bits.len() {
                    bits[rel as usize] != 0
                } else {
                    extra.contains(&id)
                }
            }
            IdSet::Sparse(set) => set.contains(&id),
        }
    }

    fn len(&self) -> usize {
        match self {
            IdSet::Dense { count, .. } => *count,
            IdSet::Sparse(set) => set.len(),
        }
    }
}

#[derive(Clone, Copy)]
struct CropParams {
    plane: bool,
    all_mode: bool,
    lo: [f64; 3],
    hi: [f64; 3],
    point: [f64; 3],
    normal: [f64; 3],
}

fn read_vec3(v: &Value) -> [f64; 3] {
    let arr = v.as_array();
    let at = |i: usize| -> f64 {
        arr.and_then(|a| a.get(i))
            .and_then(|x| x.as_f64())
            .unwrap_or(0.0)
    };
    [at(0), at(1), at(2)]
}

impl CropParams {
    fn parse(meta: &Value) -> Self {
        CropParams {
            plane: meta["kind"].as_str().unwrap_or("bbox") == "plane",
            all_mode: meta["mode"].as_str().unwrap_or("all") == "all",
            lo: read_vec3(&meta["lo"]),
            hi: read_vec3(&meta["hi"]),
            point: read_vec3(&meta["point"]),
            normal: read_vec3(&meta["normal"]),
        }
    }

    #[inline]
    fn inside(&self, x: f64, y: f64, z: f64) -> bool {
        if !self.plane {
            x >= self.lo[0]
                && x <= self.hi[0]
                && y >= self.lo[1]
                && y <= self.hi[1]
                && z >= self.lo[2]
                && z <= self.hi[2]
        } else {
            (x - self.point[0]) * self.normal[0]
                + (y - self.point[1]) * self.normal[1]
                + (z - self.point[2]) * self.normal[2]
                >= 0.0
        }
    }
}

struct NodeInside {
    index: NodeIndex,
    flags: Vec<bool>,
}

impl NodeInside {
    fn new(
        node_ids: &[i32],
        coords: &[f32],
        node_count: usize,
        params: &CropParams,
    ) -> Self {
        let limit = node_count.min(node_ids.len());
        let index = NodeIndex::new(&node_ids[..limit]);
        let mut flags = Vec::with_capacity(limit);
        for i in 0..limit {
            let o = i * 3;
            let x = coords.get(o).copied().unwrap_or(f32::NAN) as f64;
            let y = coords.get(o + 1).copied().unwrap_or(f32::NAN) as f64;
            let z = coords.get(o + 2).copied().unwrap_or(f32::NAN) as f64;
            flags.push(params.inside(x, y, z));
        }
        NodeInside { index, flags }
    }

    #[inline]
    fn get(&self, id: i32) -> bool {
        match self.index.get(id) {
            Some(row) => self.flags.get(row as usize).copied().unwrap_or(false),
            None => false,
        }
    }
}

fn target_kind_index(kind: &str) -> usize {
    match kind {
        "Elements" => 0,
        "Conditions" => 1,
        _ => 2,
    }
}

struct SourceBlock {
    kind: String,
    count: usize,
    stride: usize,
    entity_ids: Vec<i32>,
    connectivity: Vec<i32>,
    has_prop: bool,
    property_ids: Vec<i32>,
}

struct SourcePart {
    node_ids: Vec<i32>,
    element_ids: Vec<i32>,
    condition_ids: Vec<i32>,
    geometry_ids: Vec<i32>,
    constraint_ids: Vec<i32>,
}

struct SourceField {
    kind: u8,
    components: usize,
    ids: Vec<i32>,
    values: Vec<f64>,
    fixed: Option<Vec<u8>>,
}

struct OutBlock {
    entity_ids: Vec<i32>,
    property_ids: Vec<i32>,
    connectivity: Vec<i32>,
}

struct OutField {
    ids: Vec<i32>,
    values: Vec<f64>,
    fixed: Option<Vec<u8>>,
}

struct OutPart {
    node_ids: Vec<i32>,
    element_ids: Vec<i32>,
    condition_ids: Vec<i32>,
    geometry_ids: Vec<i32>,
    constraint_ids: Vec<i32>,
}

fn slice_rows(field: &SourceField, rows: &[usize]) -> OutField {
    let comps = field.components;
    let mut ids = Vec::with_capacity(rows.len());
    let mut values = Vec::with_capacity(rows.len().saturating_mul(comps));
    let mut fixed = field
        .fixed
        .as_ref()
        .map(|_| Vec::with_capacity(rows.len()));
    for &src in rows {
        ids.push(field.ids.get(src).copied().unwrap_or(0));
        for k in 0..comps {
            values.push(
                field
                    .values
                    .get(src * comps + k)
                    .copied()
                    .unwrap_or(0.0),
            );
        }
        if let (Some(fx), Some(out)) = (&field.fixed, &mut fixed) {
            out.push(fx.get(src).copied().unwrap_or(0));
        }
    }
    OutField {
        ids,
        values,
        fixed,
    }
}

fn value_to_i64(v: &Value) -> Option<i64> {
    if let Some(i) = v.as_i64() {
        return Some(i);
    }
    if let Some(u) = v.as_u64() {
        return i64::try_from(u).ok();
    }
    if let Some(f) = v.as_f64() {
        if f.is_finite()
            && f.fract() == 0.0
            && f >= i64::MIN as f64
            && f <= i64::MAX as f64
        {
            return Some(f as i64);
        }
    }
    None
}

fn row_node_ids(row: &Value) -> Vec<i32> {
    let mut out = Vec::new();
    for key in ["slaveIds", "masterIds"] {
        if let Some(arr) = row.get(key).and_then(|v| v.as_array()) {
            for v in arr {
                if let Some(id) = value_to_i64(v).and_then(|x| i32::try_from(x).ok()) {
                    out.push(id);
                } else {
                    // Non-i32 node ids cannot match an Int32 node id/inside map.
                    out.push(i32::MIN);
                }
            }
        }
    }
    out
}

fn defined_constraint_ids(blocks: &[Value]) -> Vec<i64> {
    let mut out = Vec::new();
    for block in blocks {
        if let Some(rows) = block.get("rows").and_then(|v| v.as_array()) {
            for row in rows {
                if row.get("kind").and_then(|v| v.as_str()) == Some("linear") {
                    if let Some(id) = row.get("id").and_then(value_to_i64) {
                        out.push(id);
                    }
                }
            }
        }
    }
    out
}

fn filter_constraints_by_node(
    blocks: &[Value],
    inside: &NodeInside,
) -> (Option<Vec<Value>>, i64) {
    let mut kept_blocks: Vec<Value> = Vec::new();
    let mut dropped = 0i64;
    for block in blocks {
        let mut rows_out = Vec::new();
        let rows = block
            .get("rows")
            .and_then(|v| v.as_array())
            .cloned()
            .unwrap_or_default();
        for row in rows {
            let kind = row.get("kind").and_then(|v| v.as_str()).unwrap_or("");
            if kind == "raw" {
                rows_out.push(row);
                continue;
            }
            let ids = row_node_ids(&row);
            let ok = ids.iter().all(|&id| inside.get(id));
            if !ok {
                dropped += 1;
                continue;
            }
            rows_out.push(row);
        }
        if !rows_out.is_empty() {
            let mut nb = block.clone();
            nb["rows"] = Value::Array(rows_out);
            kept_blocks.push(nb);
        }
    }
    (
        if kept_blocks.is_empty() {
            None
        } else {
            Some(kept_blocks)
        },
        dropped,
    )
}

fn survivor_geometry(
    node_ids: &[i32],
    coords: &[f32],
    node_count: usize,
    used: &IdSet,
) -> (
    Vec<i32>,
    Vec<f32>,
    [f64; 3],
    [f64; 3],
) {
    let limit = node_count.min(node_ids.len());
    let index = NodeIndex::new(&node_ids[..limit]);
    let mut out_ids = Vec::with_capacity(limit);
    let mut out_coords = Vec::with_capacity(limit * 3);
    let mut min = [f64::INFINITY; 3];
    let mut max = [f64::NEG_INFINITY; 3];
    for i in 0..node_count {
        let id = node_ids.get(i).copied().unwrap_or(0);
        if !used.contains(id) {
            continue;
        }
        out_ids.push(id);
        let row = index.get(id).map(|r| r as usize);
        for k in 0..3 {
            let v = row
                .and_then(|r| coords.get(r * 3 + k).copied())
                .unwrap_or(f32::NAN);
            out_coords.push(v);
            let vd = v as f64;
            if vd < min[k] {
                min[k] = vd;
            }
            if vd > max[k] {
                max[k] = vd;
            }
        }
    }
    if out_ids.is_empty() {
        min = [0.0; 3];
        max = [0.0; 3];
    }
    (out_ids, out_coords, min, max)
}

#[wasm_bindgen]
pub struct WasmCropMesh {
    node_count: usize,
    node_ids: Vec<i32>,
    coords: Vec<f32>,
    params: CropParams,
    has_constraints: bool,
    constraints_json: String,
    blocks: Vec<SourceBlock>,
    parts: Vec<SourcePart>,
    fields: Vec<SourceField>,
    finished: bool,
    report_json: String,
    out_blocks: Vec<Option<OutBlock>>,
    out_block_counts: Vec<usize>,
    out_fields: Vec<Option<OutField>>,
    field_alive: Vec<bool>,
    out_parts: Vec<OutPart>,
    out_constraints_json: String,
    has_constraints_out: bool,
    out_node_ids: Vec<i32>,
    out_coords: Vec<f32>,
}

#[wasm_bindgen]
impl WasmCropMesh {
    #[wasm_bindgen(constructor)]
    pub fn new(
        meta_json: String,
        node_ids: &[i32],
        coords: &[f32],
    ) -> Result<WasmCropMesh, JsValue> {
        let meta: Value =
            serde_json::from_str(&meta_json).map_err(|e| JsValue::from_str(&e.to_string()))?;
        let node_count = meta["nodeCount"]
            .as_u64()
            .unwrap_or(node_ids.len() as u64) as usize;
        let has_constraints = meta["hasConstraints"].as_bool().unwrap_or(false);
        Ok(WasmCropMesh {
            node_count,
            node_ids: node_ids.to_vec(),
            coords: coords.to_vec(),
            params: CropParams::parse(&meta),
            has_constraints,
            constraints_json: "[]".to_string(),
            blocks: Vec::new(),
            parts: Vec::new(),
            fields: Vec::new(),
            finished: false,
            report_json: "{}".to_string(),
            out_blocks: Vec::new(),
            out_block_counts: Vec::new(),
            out_fields: Vec::new(),
            field_alive: Vec::new(),
            out_parts: Vec::new(),
            out_constraints_json: "null".to_string(),
            has_constraints_out: false,
            out_node_ids: Vec::new(),
            out_coords: Vec::new(),
        })
    }

    #[wasm_bindgen(js_name = setConstraints)]
    pub fn set_constraints(&mut self, json: String) {
        self.constraints_json = json;
    }

    #[wasm_bindgen(js_name = addBlock)]
    pub fn add_block(
        &mut self,
        kind: &str,
        _name: &str,
        _vtk_type: i32,
        count: usize,
        stride: usize,
        entity_ids: &[i32],
        connectivity: &[i32],
        has_property_ids: bool,
        property_ids: &[i32],
    ) {
        self.blocks.push(SourceBlock {
            kind: kind.to_string(),
            count,
            stride,
            entity_ids: entity_ids.to_vec(),
            connectivity: connectivity.to_vec(),
            has_prop: has_property_ids,
            property_ids: property_ids.to_vec(),
        });
    }

    #[wasm_bindgen(js_name = addPart)]
    pub fn add_part(
        &mut self,
        node_ids: &[i32],
        element_ids: &[i32],
        condition_ids: &[i32],
        geometry_ids: &[i32],
        constraint_ids: &[i32],
    ) {
        self.parts.push(SourcePart {
            node_ids: node_ids.to_vec(),
            element_ids: element_ids.to_vec(),
            condition_ids: condition_ids.to_vec(),
            geometry_ids: geometry_ids.to_vec(),
            constraint_ids: constraint_ids.to_vec(),
        });
    }

    #[wasm_bindgen(js_name = addField)]
    pub fn add_field(
        &mut self,
        kind: u8,
        components: usize,
        ids: &[i32],
        values: &[f64],
        has_fixed: bool,
        fixed: &[u8],
    ) {
        self.fields.push(SourceField {
            kind,
            components,
            ids: ids.to_vec(),
            values: values.to_vec(),
            fixed: if has_fixed { Some(fixed.to_vec()) } else { None },
        });
    }

    #[wasm_bindgen(js_name = finish)]
    pub fn finish(&mut self) {
        if self.finished {
            return;
        }
        self.finished = true;
        let inside = NodeInside::new(
            &self.node_ids,
            &self.coords,
            self.node_count,
            &self.params,
        );

        // Keep sets, one per target kind (Elements / Conditions / Geometries).
        let mut ranges = [(i64::MAX, i64::MIN, 0usize); 3];
        for block in &self.blocks {
            let ki = target_kind_index(&block.kind);
            for c in 0..block.count {
                let id = block.entity_ids.get(c).copied().unwrap_or(0);
                let v = id as i64;
                let r = &mut ranges[ki];
                if v < r.0 {
                    r.0 = v;
                }
                if v > r.1 {
                    r.1 = v;
                }
                r.2 += 1;
            }
        }
        let mut keep_sets = [
            IdSet::from_range(ranges[0].0, ranges[0].1, ranges[0].2),
            IdSet::from_range(ranges[1].0, ranges[1].1, ranges[1].2),
            IdSet::from_range(ranges[2].0, ranges[2].1, ranges[2].2),
        ];

        let mut kept_cells = 0u64;
        let mut dropped_cells = 0u64;
        for block in &self.blocks {
            let ki = target_kind_index(&block.kind);
            for c in 0..block.count {
                let base = c.saturating_mul(block.stride);
                let mut inside_count = 0usize;
                for k in 0..block.stride {
                    if let Some(&id) = block.connectivity.get(base + k) {
                        if inside.get(id) {
                            inside_count += 1;
                        }
                    }
                }
                let keep = if self.params.all_mode {
                    inside_count == block.stride
                } else {
                    inside_count > 0
                };
                if keep {
                    keep_sets[ki].insert(block.entity_ids.get(c).copied().unwrap_or(0));
                    kept_cells += 1;
                } else {
                    dropped_cells += 1;
                }
            }
        }
        if kept_cells == 0 || dropped_cells == 0 {
            self.report_json = json!({
                "keptCells": kept_cells,
                "droppedCells": dropped_cells,
                "removedNodes": 0u64,
                "droppedConstraints": 0u64,
                "orphanEarly": false,
                "blockCounts": Vec::<usize>::new(),
                "fieldAlive": Vec::<bool>::new(),
                "hasConstraintsOut": false,
            })
            .to_string();
            return;
        }

        // Sliced blocks (sliceBlock keeps every row whose entity id is in the
        // kind's keep set).
        let mut out_blocks: Vec<Option<OutBlock>> = Vec::with_capacity(self.blocks.len());
        let mut out_block_counts: Vec<usize> = Vec::with_capacity(self.blocks.len());
        let mut used = IdSet::from_node_ids(&self.node_ids, self.node_count);
        for block in &self.blocks {
            let ki = target_kind_index(&block.kind);
            let mut rows: Vec<usize> = Vec::new();
            for c in 0..block.count {
                let id = block.entity_ids.get(c).copied().unwrap_or(0);
                if keep_sets[ki].contains(id) {
                    rows.push(c);
                }
            }
            if rows.is_empty() {
                out_blocks.push(None);
                out_block_counts.push(0);
                continue;
            }
            let mut entity_ids = Vec::with_capacity(rows.len());
            let mut property_ids = Vec::with_capacity(if block.has_prop { rows.len() } else { 0 });
            let mut connectivity = Vec::with_capacity(rows.len().saturating_mul(block.stride));
            for &src in &rows {
                entity_ids.push(block.entity_ids.get(src).copied().unwrap_or(0));
                if block.has_prop {
                    property_ids.push(block.property_ids.get(src).copied().unwrap_or(0));
                }
                let base = src.saturating_mul(block.stride);
                for k in 0..block.stride {
                    connectivity.push(
                        block.connectivity.get(base + k).copied().unwrap_or(0),
                    );
                }
            }
            for &id in &connectivity {
                used.insert(id);
            }
            out_block_counts.push(rows.len());
            out_blocks.push(Some(OutBlock {
                entity_ids,
                property_ids,
                connectivity,
            }));
        }

        // Filtered constraints + their id set for part constraint lists.
        let mut dropped_constraints = 0i64;
        let mut constraint_blocks_out: Option<Vec<Value>> = None;
        let mut keep_constraints: FxHashSet<i64> = FxHashSet::default();
        if self.has_constraints {
            let parsed: Value =
                serde_json::from_str(&self.constraints_json).unwrap_or(Value::Array(Vec::new()));
            let blocks = parsed.as_array().cloned().unwrap_or_default();
            let (kept, dropped) = filter_constraints_by_node(&blocks, &inside);
            dropped_constraints = dropped;
            if let Some(kept) = kept {
                for id in defined_constraint_ids(&kept) {
                    keep_constraints.insert(id);
                }
                constraint_blocks_out = Some(kept);
            }
            if let Some(blocks) = &constraint_blocks_out {
                for block in blocks {
                    if let Some(rows) = block.get("rows").and_then(|v| v.as_array()) {
                        for row in rows {
                            if row.get("kind").and_then(|v| v.as_str()) == Some("linear") {
                                for id in row_node_ids(row) {
                                    if id != i32::MIN {
                                        used.insert(id);
                                    }
                                }
                            }
                        }
                    }
                }
            }
        }
        self.has_constraints_out = constraint_blocks_out.is_some();
        self.out_constraints_json = if let Some(blocks) = &constraint_blocks_out {
            serde_json::to_string(&Value::Array(blocks.clone()))
                .unwrap_or_else(|_| "null".to_string())
        } else {
            "null".to_string()
        };

        // Filtered SubModelParts + node ids contributed to `used`.
        let mut out_parts: Vec<OutPart> = Vec::with_capacity(self.parts.len());
        for part in &self.parts {
            let node_ids: Vec<i32> = part
                .node_ids
                .iter()
                .copied()
                .filter(|&id| inside.get(id))
                .collect();
            for &id in &node_ids {
                used.insert(id);
            }
            let element_ids: Vec<i32> = part
                .element_ids
                .iter()
                .copied()
                .filter(|&id| keep_sets[0].contains(id))
                .collect();
            let condition_ids: Vec<i32> = part
                .condition_ids
                .iter()
                .copied()
                .filter(|&id| keep_sets[1].contains(id))
                .collect();
            let geometry_ids: Vec<i32> = part
                .geometry_ids
                .iter()
                .copied()
                .filter(|&id| keep_sets[2].contains(id))
                .collect();
            let constraint_ids: Vec<i32> = if self.has_constraints {
                part.constraint_ids
                    .iter()
                    .copied()
                    .filter(|&id| keep_constraints.contains(&(id as i64)))
                    .collect()
            } else {
                part.constraint_ids.clone()
            };
            out_parts.push(OutPart {
                node_ids,
                element_ids,
                condition_ids,
                geometry_ids,
                constraint_ids,
            });
        }
        self.out_parts = out_parts;

        let orphan_early = used.len() >= self.node_count;
        let mut removed_nodes = 0i64;
        let mut bounds_json: Option<Value> = None;
        if !orphan_early {
            let (out_ids, out_coords, min, max) = survivor_geometry(
                &self.node_ids,
                &self.coords,
                self.node_count,
                &used,
            );
            removed_nodes = self.node_count as i64 - out_ids.len() as i64;
            bounds_json = Some(json!({ "min": min, "max": max }));
            self.out_node_ids = out_ids;
            self.out_coords = out_coords;
        }

        // Fields: crop slices non-Nodal fields by keep sets always, and slices
        // Nodal fields by the orphan `used` set unless removeOrphan early-outs.
        let mut out_fields: Vec<Option<OutField>> = Vec::with_capacity(self.fields.len());
        let mut field_alive: Vec<bool> = Vec::with_capacity(self.fields.len());
        for field in &self.fields {
            if field.kind == 0 {
                field_alive.push(true);
                if orphan_early {
                    out_fields.push(None);
                } else {
                    let mut rows = Vec::new();
                    for (i, &id) in field.ids.iter().enumerate() {
                        if used.contains(id) {
                            rows.push(i);
                        }
                    }
                    out_fields.push(Some(slice_rows(field, &rows)));
                }
            } else {
                let keep = if field.kind == 1 {
                    &keep_sets[0]
                } else {
                    &keep_sets[1]
                };
                let mut rows = Vec::new();
                for (i, &id) in field.ids.iter().enumerate() {
                    if keep.contains(id) {
                        rows.push(i);
                    }
                }
                if rows.is_empty() {
                    field_alive.push(false);
                    out_fields.push(None);
                } else {
                    field_alive.push(true);
                    out_fields.push(Some(slice_rows(field, &rows)));
                }
            }
        }
        self.out_fields = out_fields;
        self.field_alive = field_alive.clone();
        self.out_blocks = out_blocks;
        self.out_block_counts = out_block_counts.clone();
        self.report_json = json!({
            "keptCells": kept_cells,
            "droppedCells": dropped_cells,
            "removedNodes": removed_nodes,
            "droppedConstraints": dropped_constraints,
            "orphanEarly": orphan_early,
            "bounds": bounds_json,
            "blockCounts": out_block_counts,
            "fieldAlive": field_alive,
            "hasConstraintsOut": self.has_constraints_out,
        })
        .to_string();
    }

    #[wasm_bindgen(js_name = resultJson)]
    pub fn result_json(&self) -> String {
        self.report_json.clone()
    }

    #[wasm_bindgen(js_name = constraintsJson)]
    pub fn constraints_json(&self) -> String {
        self.out_constraints_json.clone()
    }

    #[wasm_bindgen(js_name = nodeIds)]
    pub fn node_ids(&self) -> js_sys::Int32Array {
        js_sys::Int32Array::from(self.out_node_ids.as_slice())
    }

    #[wasm_bindgen(js_name = coords)]
    pub fn coords(&self) -> js_sys::Float32Array {
        js_sys::Float32Array::from(self.out_coords.as_slice())
    }

    #[wasm_bindgen(js_name = blockEntityIds)]
    pub fn block_entity_ids(&self, index: usize) -> js_sys::Int32Array {
        js_sys::Int32Array::from(
            self.out_blocks
                .get(index)
                .and_then(|b| b.as_ref())
                .map(|b| b.entity_ids.as_slice())
                .unwrap_or(&[]),
        )
    }

    #[wasm_bindgen(js_name = blockPropertyIds)]
    pub fn block_property_ids(&self, index: usize) -> js_sys::Int32Array {
        js_sys::Int32Array::from(
            self.out_blocks
                .get(index)
                .and_then(|b| b.as_ref())
                .map(|b| b.property_ids.as_slice())
                .unwrap_or(&[]),
        )
    }

    #[wasm_bindgen(js_name = blockConnectivity)]
    pub fn block_connectivity(&self, index: usize) -> js_sys::Int32Array {
        js_sys::Int32Array::from(
            self.out_blocks
                .get(index)
                .and_then(|b| b.as_ref())
                .map(|b| b.connectivity.as_slice())
                .unwrap_or(&[]),
        )
    }

    #[wasm_bindgen(js_name = fieldIds)]
    pub fn field_ids(&self, index: usize) -> js_sys::Int32Array {
        js_sys::Int32Array::from(
            self.out_fields
                .get(index)
                .and_then(|f| f.as_ref())
                .map(|f| f.ids.as_slice())
                .unwrap_or(&[]),
        )
    }

    #[wasm_bindgen(js_name = fieldValues)]
    pub fn field_values(&self, index: usize) -> js_sys::Float64Array {
        js_sys::Float64Array::from(
            self.out_fields
                .get(index)
                .and_then(|f| f.as_ref())
                .map(|f| f.values.as_slice())
                .unwrap_or(&[]),
        )
    }

    #[wasm_bindgen(js_name = fieldFixed)]
    pub fn field_fixed(&self, index: usize) -> js_sys::Uint8Array {
        js_sys::Uint8Array::from(
            self.out_fields
                .get(index)
                .and_then(|f| f.as_ref())
                .and_then(|f| f.fixed.as_ref())
                .map(|v| v.as_slice())
                .unwrap_or(&[]),
        )
    }

    #[wasm_bindgen(js_name = partNodeIds)]
    pub fn part_node_ids(&self, index: usize) -> js_sys::Int32Array {
        js_sys::Int32Array::from(
            self.out_parts
                .get(index)
                .map(|p| p.node_ids.as_slice())
                .unwrap_or(&[]),
        )
    }

    #[wasm_bindgen(js_name = partElementIds)]
    pub fn part_element_ids(&self, index: usize) -> js_sys::Int32Array {
        js_sys::Int32Array::from(
            self.out_parts
                .get(index)
                .map(|p| p.element_ids.as_slice())
                .unwrap_or(&[]),
        )
    }

    #[wasm_bindgen(js_name = partConditionIds)]
    pub fn part_condition_ids(&self, index: usize) -> js_sys::Int32Array {
        js_sys::Int32Array::from(
            self.out_parts
                .get(index)
                .map(|p| p.condition_ids.as_slice())
                .unwrap_or(&[]),
        )
    }

    #[wasm_bindgen(js_name = partGeometryIds)]
    pub fn part_geometry_ids(&self, index: usize) -> js_sys::Int32Array {
        js_sys::Int32Array::from(
            self.out_parts
                .get(index)
                .map(|p| p.geometry_ids.as_slice())
                .unwrap_or(&[]),
        )
    }

    #[wasm_bindgen(js_name = partConstraintIds)]
    pub fn part_constraint_ids(&self, index: usize) -> js_sys::Int32Array {
        js_sys::Int32Array::from(
            self.out_parts
                .get(index)
                .map(|p| p.constraint_ids.as_slice())
                .unwrap_or(&[]),
        )
    }
}

#[wasm_bindgen]
pub struct WasmRemoveOrphanNodes {
    node_count: usize,
    node_ids: Vec<i32>,
    coords: Vec<f32>,
    block_connectivities: Vec<Vec<i32>>,
    part_node_ids: Vec<Vec<i32>>,
    constraint_nodes: Vec<i32>,
    fields: Vec<SourceField>,
    finished: bool,
    report_json: String,
    out_node_ids: Vec<i32>,
    out_coords: Vec<f32>,
    out_fields: Vec<OutField>,
}

#[wasm_bindgen]
impl WasmRemoveOrphanNodes {
    #[wasm_bindgen(constructor)]
    pub fn new(
        meta_json: String,
        node_ids: &[i32],
        coords: &[f32],
    ) -> Result<WasmRemoveOrphanNodes, JsValue> {
        let meta: Value =
            serde_json::from_str(&meta_json).map_err(|e| JsValue::from_str(&e.to_string()))?;
        let node_count = meta["nodeCount"]
            .as_u64()
            .unwrap_or(node_ids.len() as u64) as usize;
        Ok(WasmRemoveOrphanNodes {
            node_count,
            node_ids: node_ids.to_vec(),
            coords: coords.to_vec(),
            block_connectivities: Vec::new(),
            part_node_ids: Vec::new(),
            constraint_nodes: Vec::new(),
            fields: Vec::new(),
            finished: false,
            report_json: "{}".to_string(),
            out_node_ids: Vec::new(),
            out_coords: Vec::new(),
            out_fields: Vec::new(),
        })
    }

    #[wasm_bindgen(js_name = addBlock)]
    pub fn add_block(&mut self, connectivity: &[i32]) {
        self.block_connectivities.push(connectivity.to_vec());
    }

    #[wasm_bindgen(js_name = addPart)]
    pub fn add_part(&mut self, node_ids: &[i32]) {
        self.part_node_ids.push(node_ids.to_vec());
    }

    #[wasm_bindgen(js_name = setConstraintNodes)]
    pub fn set_constraint_nodes(&mut self, ids: &[i32]) {
        self.constraint_nodes = ids.to_vec();
    }

    #[wasm_bindgen(js_name = addField)]
    pub fn add_field(
        &mut self,
        components: usize,
        ids: &[i32],
        values: &[f64],
        has_fixed: bool,
        fixed: &[u8],
    ) {
        self.fields.push(SourceField {
            kind: 0,
            components,
            ids: ids.to_vec(),
            values: values.to_vec(),
            fixed: if has_fixed { Some(fixed.to_vec()) } else { None },
        });
    }

    #[wasm_bindgen(js_name = finish)]
    pub fn finish(&mut self) {
        if self.finished {
            return;
        }
        self.finished = true;
        let mut used = IdSet::from_node_ids(&self.node_ids, self.node_count);
        for conn in &self.block_connectivities {
            for &id in conn {
                used.insert(id);
            }
        }
        for part in &self.part_node_ids {
            for &id in part {
                used.insert(id);
            }
        }
        for &id in &self.constraint_nodes {
            used.insert(id);
        }
        if used.len() >= self.node_count {
            self.report_json = json!({
                "early": true,
                "removed": 0u64,
                "bounds": null,
            })
            .to_string();
            return;
        }
        let (out_ids, out_coords, min, max) = survivor_geometry(
            &self.node_ids,
            &self.coords,
            self.node_count,
            &used,
        );
        let removed = self.node_count as i64 - out_ids.len() as i64;
        let mut out_fields = Vec::with_capacity(self.fields.len());
        for field in &self.fields {
            let mut rows = Vec::new();
            for (i, &id) in field.ids.iter().enumerate() {
                if used.contains(id) {
                    rows.push(i);
                }
            }
            out_fields.push(slice_rows(field, &rows));
        }
        self.out_node_ids = out_ids;
        self.out_coords = out_coords;
        self.out_fields = out_fields;
        self.report_json = json!({
            "early": false,
            "removed": removed,
            "bounds": { "min": min, "max": max },
        })
        .to_string();
    }

    #[wasm_bindgen(js_name = resultJson)]
    pub fn result_json(&self) -> String {
        self.report_json.clone()
    }

    #[wasm_bindgen(js_name = nodeIds)]
    pub fn node_ids(&self) -> js_sys::Int32Array {
        js_sys::Int32Array::from(self.out_node_ids.as_slice())
    }

    #[wasm_bindgen(js_name = coords)]
    pub fn coords(&self) -> js_sys::Float32Array {
        js_sys::Float32Array::from(self.out_coords.as_slice())
    }

    #[wasm_bindgen(js_name = fieldIds)]
    pub fn field_ids(&self, index: usize) -> js_sys::Int32Array {
        js_sys::Int32Array::from(
            self.out_fields
                .get(index)
                .map(|f| f.ids.as_slice())
                .unwrap_or(&[]),
        )
    }

    #[wasm_bindgen(js_name = fieldValues)]
    pub fn field_values(&self, index: usize) -> js_sys::Float64Array {
        js_sys::Float64Array::from(
            self.out_fields
                .get(index)
                .map(|f| f.values.as_slice())
                .unwrap_or(&[]),
        )
    }

    #[wasm_bindgen(js_name = fieldFixed)]
    pub fn field_fixed(&self, index: usize) -> js_sys::Uint8Array {
        js_sys::Uint8Array::from(
            self.out_fields
                .get(index)
                .and_then(|f| f.fixed.as_ref())
                .map(|v| v.as_slice())
                .unwrap_or(&[]),
        )
    }
}

fn idset_from_values(values: &[i32]) -> IdSet {
    if values.is_empty() {
        return IdSet::from_range(i64::MAX, i64::MIN, 0);
    }
    let mut min = i64::MAX;
    let mut max = i64::MIN;
    for &id in values {
        let v = id as i64;
        if v < min {
            min = v;
        }
        if v > max {
            max = v;
        }
    }
    let mut set = IdSet::from_range(min, max, values.len());
    for &id in values {
        set.insert(id);
    }
    set
}

fn filter_constraints_by_set(
    blocks: &[Value],
    keep: &IdSet,
) -> (Option<Vec<Value>>, i64) {
    let mut kept_blocks: Vec<Value> = Vec::new();
    let mut dropped = 0i64;
    for block in blocks {
        let mut rows_out = Vec::new();
        let rows = block
            .get("rows")
            .and_then(|v| v.as_array())
            .cloned()
            .unwrap_or_default();
        for row in rows {
            let kind = row.get("kind").and_then(|v| v.as_str()).unwrap_or("");
            if kind == "raw" {
                rows_out.push(row);
                continue;
            }
            let ids = row_node_ids(&row);
            if !ids.iter().all(|&id| keep.contains(id)) {
                dropped += 1;
                continue;
            }
            rows_out.push(row);
        }
        if !rows_out.is_empty() {
            let mut nb = block.clone();
            nb["rows"] = Value::Array(rows_out);
            kept_blocks.push(nb);
        }
    }
    (
        if kept_blocks.is_empty() {
            None
        } else {
            Some(kept_blocks)
        },
        dropped,
    )
}

#[wasm_bindgen]
pub struct WasmSelectCells {
    node_count: usize,
    node_ids: Vec<i32>,
    coords: Vec<f32>,
    mode: u8, // 0 = cells, 1 = elements, 2 = delete
    has_constraints: bool,
    constraints_json: String,
    keep_input: [Vec<i32>; 3],
    dead_input: [Vec<i32>; 3],
    blocks: Vec<SourceBlock>,
    parts: Vec<SourcePart>,
    fields: Vec<SourceField>,
    finished: bool,
    report_json: String,
    out_blocks: Vec<Option<OutBlock>>,
    out_block_counts: Vec<usize>,
    out_fields: Vec<Option<OutField>>,
    field_alive: Vec<bool>,
    out_parts: Vec<OutPart>,
    out_constraints_json: String,
    has_constraints_out: bool,
    out_node_ids: Vec<i32>,
    out_coords: Vec<f32>,
}

#[wasm_bindgen]
impl WasmSelectCells {
    #[wasm_bindgen(constructor)]
    pub fn new(
        meta_json: String,
        node_ids: &[i32],
        coords: &[f32],
    ) -> Result<WasmSelectCells, JsValue> {
        let meta: Value =
            serde_json::from_str(&meta_json).map_err(|e| JsValue::from_str(&e.to_string()))?;
        let node_count = meta["nodeCount"]
            .as_u64()
            .unwrap_or(node_ids.len() as u64) as usize;
        let mode = match meta["mode"].as_str().unwrap_or("cells") {
            "elements" => 1,
            "delete" => 2,
            _ => 0,
        };
        let has_constraints = meta["hasConstraints"].as_bool().unwrap_or(false);
        Ok(WasmSelectCells {
            node_count,
            node_ids: node_ids.to_vec(),
            coords: coords.to_vec(),
            mode,
            has_constraints,
            constraints_json: "[]".to_string(),
            keep_input: [Vec::new(), Vec::new(), Vec::new()],
            dead_input: [Vec::new(), Vec::new(), Vec::new()],
            blocks: Vec::new(),
            parts: Vec::new(),
            fields: Vec::new(),
            finished: false,
            report_json: "{}".to_string(),
            out_blocks: Vec::new(),
            out_block_counts: Vec::new(),
            out_fields: Vec::new(),
            field_alive: Vec::new(),
            out_parts: Vec::new(),
            out_constraints_json: "null".to_string(),
            has_constraints_out: false,
            out_node_ids: Vec::new(),
            out_coords: Vec::new(),
        })
    }

    #[wasm_bindgen(js_name = setConstraints)]
    pub fn set_constraints(&mut self, json: String) {
        self.constraints_json = json;
    }

    #[wasm_bindgen(js_name = setKeep)]
    pub fn set_keep(&mut self, kind: u8, ids: &[i32]) {
        if (kind as usize) < 3 {
            self.keep_input[kind as usize] = ids.to_vec();
        }
    }

    #[wasm_bindgen(js_name = setDead)]
    pub fn set_dead(&mut self, kind: u8, ids: &[i32]) {
        if (kind as usize) < 3 {
            self.dead_input[kind as usize] = ids.to_vec();
        }
    }

    #[wasm_bindgen(js_name = addBlock)]
    pub fn add_block(
        &mut self,
        kind: &str,
        _name: &str,
        _vtk_type: i32,
        count: usize,
        stride: usize,
        entity_ids: &[i32],
        connectivity: &[i32],
        has_property_ids: bool,
        property_ids: &[i32],
    ) {
        self.blocks.push(SourceBlock {
            kind: kind.to_string(),
            count,
            stride,
            entity_ids: entity_ids.to_vec(),
            connectivity: connectivity.to_vec(),
            has_prop: has_property_ids,
            property_ids: property_ids.to_vec(),
        });
    }

    #[wasm_bindgen(js_name = addPart)]
    pub fn add_part(
        &mut self,
        node_ids: &[i32],
        element_ids: &[i32],
        condition_ids: &[i32],
        geometry_ids: &[i32],
        constraint_ids: &[i32],
    ) {
        self.parts.push(SourcePart {
            node_ids: node_ids.to_vec(),
            element_ids: element_ids.to_vec(),
            condition_ids: condition_ids.to_vec(),
            geometry_ids: geometry_ids.to_vec(),
            constraint_ids: constraint_ids.to_vec(),
        });
    }

    #[wasm_bindgen(js_name = addField)]
    pub fn add_field(
        &mut self,
        kind: u8,
        components: usize,
        ids: &[i32],
        values: &[f64],
        has_fixed: bool,
        fixed: &[u8],
    ) {
        self.fields.push(SourceField {
            kind,
            components,
            ids: ids.to_vec(),
            values: values.to_vec(),
            fixed: if has_fixed { Some(fixed.to_vec()) } else { None },
        });
    }

    #[wasm_bindgen(js_name = finish)]
    pub fn finish(&mut self) {
        if self.finished {
            return;
        }
        self.finished = true;

        // ---- resolve per-kind keep sets ----------------------------------
        let keep_sets: [IdSet; 3] = match self.mode {
            1 => {
                let elem_set = idset_from_values(&self.keep_input[0]);
                let mut elem_used = IdSet::from_node_ids(&self.node_ids, self.node_count);
                for block in &self.blocks {
                    if block.kind != "Elements" {
                        continue;
                    }
                    for c in 0..block.count {
                        let id = block.entity_ids.get(c).copied().unwrap_or(0);
                        if !elem_set.contains(id) {
                            continue;
                        }
                        let base = c.saturating_mul(block.stride);
                        for k in 0..block.stride {
                            if let Some(&nid) = block.connectivity.get(base + k) {
                                elem_used.insert(nid);
                            }
                        }
                    }
                }
                let mut cond_set = IdSet::from_range(i64::MAX, i64::MIN, 0);
                let mut geo_set = IdSet::from_range(i64::MAX, i64::MIN, 0);
                for block in &self.blocks {
                    if block.kind == "Elements" {
                        continue;
                    }
                    let ki = target_kind_index(&block.kind);
                    for c in 0..block.count {
                        let base = c.saturating_mul(block.stride);
                        let mut all = true;
                        for k in 0..block.stride {
                            match block.connectivity.get(base + k) {
                                Some(&nid) => {
                                    if !elem_used.contains(nid) {
                                        all = false;
                                        break;
                                    }
                                }
                                None => {
                                    all = false;
                                    break;
                                }
                            }
                        }
                        if all {
                            let id = block.entity_ids.get(c).copied().unwrap_or(0);
                            if ki == 1 {
                                cond_set.insert(id);
                            } else {
                                geo_set.insert(id);
                            }
                        }
                    }
                }
                [elem_set, cond_set, geo_set]
            }
            2 => {
                let dead_sets = [
                    idset_from_values(&self.dead_input[0]),
                    idset_from_values(&self.dead_input[1]),
                    idset_from_values(&self.dead_input[2]),
                ];
                let mut ranges = [(i64::MAX, i64::MIN, 0usize); 3];
                for block in &self.blocks {
                    let ki = target_kind_index(&block.kind);
                    for &id in &block.entity_ids {
                        let v = id as i64;
                        let r = &mut ranges[ki];
                        if v < r.0 {
                            r.0 = v;
                        }
                        if v > r.1 {
                            r.1 = v;
                        }
                        r.2 += 1;
                    }
                }
                let mut sets = [
                    IdSet::from_range(ranges[0].0, ranges[0].1, ranges[0].2),
                    IdSet::from_range(ranges[1].0, ranges[1].1, ranges[1].2),
                    IdSet::from_range(ranges[2].0, ranges[2].1, ranges[2].2),
                ];
                for block in &self.blocks {
                    let ki = target_kind_index(&block.kind);
                    for &id in &block.entity_ids {
                        if !dead_sets[ki].contains(id) {
                            sets[ki].insert(id);
                        }
                    }
                }
                sets
            }
            _ => [
                idset_from_values(&self.keep_input[0]),
                idset_from_values(&self.keep_input[1]),
                idset_from_values(&self.keep_input[2]),
            ],
        };

        // ---- keep counts + cell-used node set -----------------------------
        let mut used_nodes = IdSet::from_node_ids(&self.node_ids, self.node_count);
        let mut kept_elements = 0u64;
        let mut kept_conditions = 0u64;
        let mut dropped_elements = 0u64;
        for block in &self.blocks {
            let ki = target_kind_index(&block.kind);
            for c in 0..block.count {
                let id = block.entity_ids.get(c).copied().unwrap_or(0);
                if keep_sets[ki].contains(id) {
                    let base = c.saturating_mul(block.stride);
                    for k in 0..block.stride {
                        if let Some(&nid) = block.connectivity.get(base + k) {
                            used_nodes.insert(nid);
                        }
                    }
                    if ki == 0 {
                        kept_elements += 1;
                    } else if ki == 1 {
                        kept_conditions += 1;
                    }
                } else if ki == 0 {
                    dropped_elements += 1;
                }
            }
        }

        // ---- sliced blocks -------------------------------------------------
        let mut out_blocks: Vec<Option<OutBlock>> = Vec::with_capacity(self.blocks.len());
        let mut out_block_counts: Vec<usize> = Vec::with_capacity(self.blocks.len());
        for block in &self.blocks {
            let ki = target_kind_index(&block.kind);
            let mut rows: Vec<usize> = Vec::new();
            for c in 0..block.count {
                let id = block.entity_ids.get(c).copied().unwrap_or(0);
                if keep_sets[ki].contains(id) {
                    rows.push(c);
                }
            }
            if rows.is_empty() {
                out_blocks.push(None);
                out_block_counts.push(0);
                continue;
            }
            let mut entity_ids = Vec::with_capacity(rows.len());
            let mut property_ids = Vec::with_capacity(if block.has_prop { rows.len() } else { 0 });
            let mut connectivity = Vec::with_capacity(rows.len().saturating_mul(block.stride));
            for &src in &rows {
                entity_ids.push(block.entity_ids.get(src).copied().unwrap_or(0));
                if block.has_prop {
                    property_ids.push(block.property_ids.get(src).copied().unwrap_or(0));
                }
                let base = src.saturating_mul(block.stride);
                for k in 0..block.stride {
                    connectivity.push(block.connectivity.get(base + k).copied().unwrap_or(0));
                }
            }
            out_block_counts.push(rows.len());
            out_blocks.push(Some(OutBlock {
                entity_ids,
                property_ids,
                connectivity,
            }));
        }

        // ---- constraints + filtered parts ---------------------------------
        let mut dropped_constraints = 0i64;
        let mut constraint_blocks_out: Option<Vec<Value>> = None;
        let mut keep_constraints: FxHashSet<i64> = FxHashSet::default();
        if self.has_constraints {
            let parsed: Value =
                serde_json::from_str(&self.constraints_json).unwrap_or(Value::Array(Vec::new()));
            let blocks = parsed.as_array().cloned().unwrap_or_default();
            let (kept, dropped) = filter_constraints_by_set(&blocks, &used_nodes);
            dropped_constraints = dropped;
            if let Some(kept) = kept {
                for id in defined_constraint_ids(&kept) {
                    keep_constraints.insert(id);
                }
                constraint_blocks_out = Some(kept);
            }
        }
        self.has_constraints_out = constraint_blocks_out.is_some();
        self.out_constraints_json = if let Some(blocks) = &constraint_blocks_out {
            serde_json::to_string(&Value::Array(blocks.clone()))
                .unwrap_or_else(|_| "null".to_string())
        } else {
            "null".to_string()
        };
        let mut out_parts: Vec<OutPart> = Vec::with_capacity(self.parts.len());
        for part in &self.parts {
            let node_ids: Vec<i32> = part
                .node_ids
                .iter()
                .copied()
                .filter(|&id| used_nodes.contains(id))
                .collect();
            let element_ids: Vec<i32> = part
                .element_ids
                .iter()
                .copied()
                .filter(|&id| keep_sets[0].contains(id))
                .collect();
            let condition_ids: Vec<i32> = part
                .condition_ids
                .iter()
                .copied()
                .filter(|&id| keep_sets[1].contains(id))
                .collect();
            let geometry_ids: Vec<i32> = part
                .geometry_ids
                .iter()
                .copied()
                .filter(|&id| keep_sets[2].contains(id))
                .collect();
            let constraint_ids: Vec<i32> = if self.has_constraints {
                part.constraint_ids
                    .iter()
                    .copied()
                    .filter(|&id| keep_constraints.contains(&(id as i64)))
                    .collect()
            } else {
                part.constraint_ids.clone()
            };
            out_parts.push(OutPart {
                node_ids,
                element_ids,
                condition_ids,
                geometry_ids,
                constraint_ids,
            });
        }
        self.out_parts = out_parts;

        // ---- orphan cleanup decision + survivor geometry ------------------
        let orphan_early = used_nodes.len() >= self.node_count;
        let mut removed_nodes = 0i64;
        let mut bounds_json: Option<Value> = None;
        if !orphan_early {
            let (out_ids, out_coords, min, max) = survivor_geometry(
                &self.node_ids,
                &self.coords,
                self.node_count,
                &used_nodes,
            );
            removed_nodes = self.node_count as i64 - out_ids.len() as i64;
            bounds_json = Some(json!({ "min": min, "max": max }));
            self.out_node_ids = out_ids;
            self.out_coords = out_coords;
        }

        // ---- fields --------------------------------------------------------
        let mut out_fields: Vec<Option<OutField>> = Vec::with_capacity(self.fields.len());
        let mut field_alive: Vec<bool> = Vec::with_capacity(self.fields.len());
        for field in &self.fields {
            if field.kind == 0 {
                field_alive.push(true);
                if orphan_early {
                    out_fields.push(None);
                } else {
                    let mut rows = Vec::new();
                    for (i, &id) in field.ids.iter().enumerate() {
                        if used_nodes.contains(id) {
                            rows.push(i);
                        }
                    }
                    out_fields.push(Some(slice_rows(field, &rows)));
                }
            } else {
                let keep = if field.kind == 1 {
                    &keep_sets[0]
                } else {
                    &keep_sets[1]
                };
                let mut rows = Vec::new();
                for (i, &id) in field.ids.iter().enumerate() {
                    if keep.contains(id) {
                        rows.push(i);
                    }
                }
                if rows.is_empty() {
                    field_alive.push(false);
                    out_fields.push(None);
                } else {
                    field_alive.push(true);
                    out_fields.push(Some(slice_rows(field, &rows)));
                }
            }
        }
        self.out_fields = out_fields;
        self.field_alive = field_alive.clone();
        self.out_blocks = out_blocks;
        self.out_block_counts = out_block_counts.clone();
        self.report_json = json!({
            "keptElements": kept_elements,
            "keptConditions": kept_conditions,
            "droppedElements": dropped_elements,
            "droppedConstraints": dropped_constraints,
            "removedNodes": removed_nodes,
            "orphanEarly": orphan_early,
            "bounds": bounds_json,
            "blockCounts": out_block_counts,
            "fieldAlive": field_alive,
            "hasConstraintsOut": self.has_constraints_out,
        })
        .to_string();
    }

    #[wasm_bindgen(js_name = resultJson)]
    pub fn result_json(&self) -> String {
        self.report_json.clone()
    }

    #[wasm_bindgen(js_name = constraintsJson)]
    pub fn constraints_json(&self) -> String {
        self.out_constraints_json.clone()
    }

    #[wasm_bindgen(js_name = nodeIds)]
    pub fn node_ids(&self) -> js_sys::Int32Array {
        js_sys::Int32Array::from(self.out_node_ids.as_slice())
    }

    #[wasm_bindgen(js_name = coords)]
    pub fn coords(&self) -> js_sys::Float32Array {
        js_sys::Float32Array::from(self.out_coords.as_slice())
    }

    #[wasm_bindgen(js_name = blockEntityIds)]
    pub fn block_entity_ids(&self, index: usize) -> js_sys::Int32Array {
        js_sys::Int32Array::from(
            self.out_blocks
                .get(index)
                .and_then(|b| b.as_ref())
                .map(|b| b.entity_ids.as_slice())
                .unwrap_or(&[]),
        )
    }

    #[wasm_bindgen(js_name = blockPropertyIds)]
    pub fn block_property_ids(&self, index: usize) -> js_sys::Int32Array {
        js_sys::Int32Array::from(
            self.out_blocks
                .get(index)
                .and_then(|b| b.as_ref())
                .map(|b| b.property_ids.as_slice())
                .unwrap_or(&[]),
        )
    }

    #[wasm_bindgen(js_name = blockConnectivity)]
    pub fn block_connectivity(&self, index: usize) -> js_sys::Int32Array {
        js_sys::Int32Array::from(
            self.out_blocks
                .get(index)
                .and_then(|b| b.as_ref())
                .map(|b| b.connectivity.as_slice())
                .unwrap_or(&[]),
        )
    }

    #[wasm_bindgen(js_name = fieldIds)]
    pub fn field_ids(&self, index: usize) -> js_sys::Int32Array {
        js_sys::Int32Array::from(
            self.out_fields
                .get(index)
                .and_then(|f| f.as_ref())
                .map(|f| f.ids.as_slice())
                .unwrap_or(&[]),
        )
    }

    #[wasm_bindgen(js_name = fieldValues)]
    pub fn field_values(&self, index: usize) -> js_sys::Float64Array {
        js_sys::Float64Array::from(
            self.out_fields
                .get(index)
                .and_then(|f| f.as_ref())
                .map(|f| f.values.as_slice())
                .unwrap_or(&[]),
        )
    }

    #[wasm_bindgen(js_name = fieldFixed)]
    pub fn field_fixed(&self, index: usize) -> js_sys::Uint8Array {
        js_sys::Uint8Array::from(
            self.out_fields
                .get(index)
                .and_then(|f| f.as_ref())
                .and_then(|f| f.fixed.as_ref())
                .map(|v| v.as_slice())
                .unwrap_or(&[]),
        )
    }

    #[wasm_bindgen(js_name = partNodeIds)]
    pub fn part_node_ids(&self, index: usize) -> js_sys::Int32Array {
        js_sys::Int32Array::from(
            self.out_parts
                .get(index)
                .map(|p| p.node_ids.as_slice())
                .unwrap_or(&[]),
        )
    }

    #[wasm_bindgen(js_name = partElementIds)]
    pub fn part_element_ids(&self, index: usize) -> js_sys::Int32Array {
        js_sys::Int32Array::from(
            self.out_parts
                .get(index)
                .map(|p| p.element_ids.as_slice())
                .unwrap_or(&[]),
        )
    }

    #[wasm_bindgen(js_name = partConditionIds)]
    pub fn part_condition_ids(&self, index: usize) -> js_sys::Int32Array {
        js_sys::Int32Array::from(
            self.out_parts
                .get(index)
                .map(|p| p.condition_ids.as_slice())
                .unwrap_or(&[]),
        )
    }

    #[wasm_bindgen(js_name = partGeometryIds)]
    pub fn part_geometry_ids(&self, index: usize) -> js_sys::Int32Array {
        js_sys::Int32Array::from(
            self.out_parts
                .get(index)
                .map(|p| p.geometry_ids.as_slice())
                .unwrap_or(&[]),
        )
    }

    #[wasm_bindgen(js_name = partConstraintIds)]
    pub fn part_constraint_ids(&self, index: usize) -> js_sys::Int32Array {
        js_sys::Int32Array::from(
            self.out_parts
                .get(index)
                .map(|p| p.constraint_ids.as_slice())
                .unwrap_or(&[]),
        )
    }
}

#[wasm_bindgen]
pub struct WasmDeleteSubModelPart {
    node_count: usize,
    node_ids: Vec<i32>,
    coords: Vec<f32>,
    has_constraints: bool,
    constraints_json: String,
    blocks: Vec<SourceBlock>,
    parts: Vec<SourcePart>,
    part_deleted: Vec<bool>,
    fields: Vec<SourceField>,
    finished: bool,
    report_json: String,
    out_block_modes: Vec<u8>,
    out_block_counts: Vec<usize>,
    out_blocks: Vec<Option<OutBlock>>,
    out_field_changed: Vec<bool>,
    out_fields: Vec<Option<OutField>>,
    out_part_constraints: Vec<Vec<i32>>,
    out_constraints_json: String,
    has_constraints_out: bool,
    out_node_ids: Vec<i32>,
    out_coords: Vec<f32>,
}

#[wasm_bindgen]
impl WasmDeleteSubModelPart {
    #[wasm_bindgen(constructor)]
    pub fn new(
        meta_json: String,
        node_ids: &[i32],
        coords: &[f32],
    ) -> Result<WasmDeleteSubModelPart, JsValue> {
        let meta: Value =
            serde_json::from_str(&meta_json).map_err(|e| JsValue::from_str(&e.to_string()))?;
        let node_count = meta["nodeCount"]
            .as_u64()
            .unwrap_or(node_ids.len() as u64) as usize;
        let has_constraints = meta["hasConstraints"].as_bool().unwrap_or(false);
        Ok(WasmDeleteSubModelPart {
            node_count,
            node_ids: node_ids.to_vec(),
            coords: coords.to_vec(),
            has_constraints,
            constraints_json: "[]".to_string(),
            blocks: Vec::new(),
            parts: Vec::new(),
            part_deleted: Vec::new(),
            fields: Vec::new(),
            finished: false,
            report_json: "{}".to_string(),
            out_block_modes: Vec::new(),
            out_block_counts: Vec::new(),
            out_blocks: Vec::new(),
            out_field_changed: Vec::new(),
            out_fields: Vec::new(),
            out_part_constraints: Vec::new(),
            out_constraints_json: "null".to_string(),
            has_constraints_out: false,
            out_node_ids: Vec::new(),
            out_coords: Vec::new(),
        })
    }

    #[wasm_bindgen(js_name = setConstraints)]
    pub fn set_constraints(&mut self, json: String) {
        self.constraints_json = json;
    }

    #[wasm_bindgen(js_name = addBlock)]
    pub fn add_block(
        &mut self,
        kind: &str,
        count: usize,
        stride: usize,
        entity_ids: &[i32],
        connectivity: &[i32],
        has_property_ids: bool,
        property_ids: &[i32],
    ) {
        self.blocks.push(SourceBlock {
            kind: kind.to_string(),
            count,
            stride,
            entity_ids: entity_ids.to_vec(),
            connectivity: connectivity.to_vec(),
            has_prop: has_property_ids,
            property_ids: property_ids.to_vec(),
        });
    }

    #[wasm_bindgen(js_name = addPart)]
    pub fn add_part(
        &mut self,
        node_ids: &[i32],
        element_ids: &[i32],
        condition_ids: &[i32],
        geometry_ids: &[i32],
        constraint_ids: &[i32],
        deleted: bool,
    ) {
        self.parts.push(SourcePart {
            node_ids: node_ids.to_vec(),
            element_ids: element_ids.to_vec(),
            condition_ids: condition_ids.to_vec(),
            geometry_ids: geometry_ids.to_vec(),
            constraint_ids: constraint_ids.to_vec(),
        });
        self.part_deleted.push(deleted);
    }

    #[wasm_bindgen(js_name = addField)]
    pub fn add_field(
        &mut self,
        kind: u8,
        components: usize,
        ids: &[i32],
        values: &[f64],
        has_fixed: bool,
        fixed: &[u8],
    ) {
        self.fields.push(SourceField {
            kind,
            components,
            ids: ids.to_vec(),
            values: values.to_vec(),
            fixed: if has_fixed { Some(fixed.to_vec()) } else { None },
        });
    }

    #[wasm_bindgen(js_name = finish)]
    pub fn finish(&mut self) {
        if self.finished {
            return;
        }
        self.finished = true;

        // Collect remove sets from the deleted part subtree and the constraint
        // claims still held by surviving parts.
        let mut remove_elems: Vec<i32> = Vec::new();
        let mut remove_conds: Vec<i32> = Vec::new();
        let mut remove_geos: Vec<i32> = Vec::new();
        let mut remove_constraints: FxHashSet<i64> = FxHashSet::default();
        let mut still_claimed: FxHashSet<i64> = FxHashSet::default();
        let mut surviving_part_nodes: Vec<i32> = Vec::new();
        for (i, part) in self.parts.iter().enumerate() {
            let deleted = self.part_deleted.get(i).copied().unwrap_or(false);
            if deleted {
                remove_elems.extend_from_slice(&part.element_ids);
                remove_conds.extend_from_slice(&part.condition_ids);
                remove_geos.extend_from_slice(&part.geometry_ids);
                for &id in &part.constraint_ids {
                    remove_constraints.insert(id as i64);
                }
            } else {
                for &id in &part.constraint_ids {
                    still_claimed.insert(id as i64);
                }
                surviving_part_nodes.extend_from_slice(&part.node_ids);
            }
        }
        let remove_elem_set = idset_from_values(&remove_elems);
        let remove_cond_set = idset_from_values(&remove_conds);
        let remove_geo_set = idset_from_values(&remove_geos);

        // ---- blocks (filterBlock semantics) --------------------------------
        let mut used = IdSet::from_node_ids(&self.node_ids, self.node_count);
        let mut out_block_modes = vec![0u8; self.blocks.len()];
        let mut out_block_counts = vec![0usize; self.blocks.len()];
        let mut out_blocks: Vec<Option<OutBlock>> = (0..self.blocks.len()).map(|_| None).collect();
        for (bi, block) in self.blocks.iter().enumerate() {
            let remove = match target_kind_index(&block.kind) {
                0 => &remove_elem_set,
                1 => &remove_cond_set,
                _ => &remove_geo_set,
            };
            let mut rows: Vec<usize> = Vec::new();
            for i in 0..block.count {
                let id = block.entity_ids.get(i).copied().unwrap_or(0);
                if !remove.contains(id) {
                    rows.push(i);
                }
            }
            if rows.len() == block.count {
                out_block_modes[bi] = 0;
                out_block_counts[bi] = block.count;
                for &id in &block.connectivity {
                    used.insert(id);
                }
            } else if rows.is_empty() {
                out_block_modes[bi] = 2;
                out_block_counts[bi] = 0;
            } else {
                out_block_modes[bi] = 1;
                out_block_counts[bi] = rows.len();
                let mut entity_ids = Vec::with_capacity(rows.len());
                let mut property_ids =
                    Vec::with_capacity(if block.has_prop { rows.len() } else { 0 });
                let mut connectivity =
                    Vec::with_capacity(rows.len().saturating_mul(block.stride));
                for &src in &rows {
                    entity_ids.push(block.entity_ids.get(src).copied().unwrap_or(0));
                    if block.has_prop {
                        property_ids.push(block.property_ids.get(src).copied().unwrap_or(0));
                    }
                    let base = src.saturating_mul(block.stride);
                    for k in 0..block.stride {
                        connectivity.push(
                            block.connectivity.get(base + k).copied().unwrap_or(0),
                        );
                    }
                }
                for &id in &connectivity {
                    used.insert(id);
                }
                out_blocks[bi] = Some(OutBlock {
                    entity_ids,
                    property_ids,
                    connectivity,
                });
            }
        }
        for &id in &surviving_part_nodes {
            used.insert(id);
        }

        // ---- fields (filterField) ------------------------------------------
        let mut out_field_changed = vec![false; self.fields.len()];
        let mut out_fields: Vec<Option<OutField>> =
            (0..self.fields.len()).map(|_| None).collect();
        for (fi, field) in self.fields.iter().enumerate() {
            if field.kind == 0 {
                continue;
            }
            let remove = if field.kind == 1 {
                &remove_elem_set
            } else {
                &remove_cond_set
            };
            let mut rows: Vec<usize> = Vec::new();
            for i in 0..field.ids.len() {
                let id = field.ids.get(i).copied().unwrap_or(0);
                if !remove.contains(id) {
                    rows.push(i);
                }
            }
            if rows.len() == field.ids.len() {
                out_field_changed[fi] = false;
            } else {
                out_field_changed[fi] = true;
                out_fields[fi] = Some(slice_rows(field, &rows));
            }
        }

        // ---- constraints ----------------------------------------------------
        let mut constraints_state: Option<Vec<Value>> = if self.has_constraints {
            let parsed: Value =
                serde_json::from_str(&self.constraints_json).unwrap_or(Value::Array(Vec::new()));
            Some(parsed.as_array().cloned().unwrap_or_default())
        } else {
            None
        };
        if constraints_state.is_some() && !remove_constraints.is_empty() {
            let blocks = constraints_state.as_ref().unwrap();
            let mut kept_blocks: Vec<Value> = Vec::new();
            for block in blocks {
                let mut rows_out = Vec::new();
                let rows = block
                    .get("rows")
                    .and_then(|v| v.as_array())
                    .cloned()
                    .unwrap_or_default();
                for row in rows {
                    let kind = row.get("kind").and_then(|v| v.as_str()).unwrap_or("");
                    if kind == "raw" {
                        rows_out.push(row);
                        continue;
                    }
                    let keep = match row.get("id").and_then(value_to_i64) {
                        Some(id) => {
                            !remove_constraints.contains(&id)
                                || still_claimed.contains(&id)
                        }
                        None => true,
                    };
                    if keep {
                        rows_out.push(row);
                    }
                }
                if !rows_out.is_empty() {
                    let mut nb = block.clone();
                    nb["rows"] = Value::Array(rows_out);
                    kept_blocks.push(nb);
                }
            }
            constraints_state = if kept_blocks.is_empty() {
                None
            } else {
                Some(kept_blocks)
            };
        }
        let had_constraints_truthy = constraints_state.is_some();
        let mut keep_constraints: FxHashSet<i64> = FxHashSet::default();
        if let Some(blocks) = constraints_state.clone() {
            let (kept, _dropped) = filter_constraints_by_set(&blocks, &used);
            if let Some(kept) = kept {
                for id in defined_constraint_ids(&kept) {
                    keep_constraints.insert(id);
                }
                constraints_state = Some(kept);
            } else {
                constraints_state = None;
            }
        }
        self.has_constraints_out = constraints_state.is_some();
        self.out_constraints_json = if let Some(blocks) = &constraints_state {
            serde_json::to_string(&Value::Array(blocks.clone()))
                .unwrap_or_else(|_| "null".to_string())
        } else {
            "null".to_string()
        };

        // ---- surviving-part constraint list output -------------------------
        let mut out_part_constraints: Vec<Vec<i32>> = Vec::with_capacity(self.parts.len());
        for (i, part) in self.parts.iter().enumerate() {
            let deleted = self.part_deleted.get(i).copied().unwrap_or(false);
            if deleted {
                out_part_constraints.push(Vec::new());
                continue;
            }
            if had_constraints_truthy {
                let mut out = Vec::new();
                for &id in &part.constraint_ids {
                    if keep_constraints.contains(&(id as i64)) {
                        out.push(id);
                    }
                }
                out_part_constraints.push(out);
            } else {
                out_part_constraints.push(part.constraint_ids.clone());
            }
        }
        self.out_part_constraints = out_part_constraints;

        // ---- orphan decision, survivor geometry, Nodal fields --------------
        let orphan_early = used.len() >= self.node_count;
        let mut bounds_json: Option<Value> = None;
        if !orphan_early {
            let (out_ids, out_coords, min, max) = survivor_geometry(
                &self.node_ids,
                &self.coords,
                self.node_count,
                &used,
            );
            bounds_json = Some(json!({ "min": min, "max": max }));
            self.out_node_ids = out_ids;
            self.out_coords = out_coords;
            for (fi, field) in self.fields.iter().enumerate() {
                if field.kind != 0 {
                    continue;
                }
                let mut rows = Vec::new();
                for (i, &id) in field.ids.iter().enumerate() {
                    if used.contains(id) {
                        rows.push(i);
                    }
                }
                out_fields[fi] = Some(slice_rows(field, &rows));
            }
        }
        self.out_block_modes = out_block_modes.clone();
        self.out_block_counts = out_block_counts.clone();
        self.out_blocks = out_blocks;
        self.out_field_changed = out_field_changed.clone();
        self.out_fields = out_fields;
        self.report_json = json!({
            "blockModes": out_block_modes,
            "blockCounts": out_block_counts,
            "fieldChanged": out_field_changed,
            "orphanEarly": orphan_early,
            "bounds": bounds_json,
            "hasConstraintsOut": self.has_constraints_out,
        })
        .to_string();
    }

    #[wasm_bindgen(js_name = resultJson)]
    pub fn result_json(&self) -> String {
        self.report_json.clone()
    }

    #[wasm_bindgen(js_name = constraintsJson)]
    pub fn constraints_json(&self) -> String {
        self.out_constraints_json.clone()
    }

    #[wasm_bindgen(js_name = nodeIds)]
    pub fn node_ids(&self) -> js_sys::Int32Array {
        js_sys::Int32Array::from(self.out_node_ids.as_slice())
    }

    #[wasm_bindgen(js_name = coords)]
    pub fn coords(&self) -> js_sys::Float32Array {
        js_sys::Float32Array::from(self.out_coords.as_slice())
    }

    #[wasm_bindgen(js_name = blockEntityIds)]
    pub fn block_entity_ids(&self, index: usize) -> js_sys::Int32Array {
        js_sys::Int32Array::from(
            self.out_blocks
                .get(index)
                .and_then(|b| b.as_ref())
                .map(|b| b.entity_ids.as_slice())
                .unwrap_or(&[]),
        )
    }

    #[wasm_bindgen(js_name = blockPropertyIds)]
    pub fn block_property_ids(&self, index: usize) -> js_sys::Int32Array {
        js_sys::Int32Array::from(
            self.out_blocks
                .get(index)
                .and_then(|b| b.as_ref())
                .map(|b| b.property_ids.as_slice())
                .unwrap_or(&[]),
        )
    }

    #[wasm_bindgen(js_name = blockConnectivity)]
    pub fn block_connectivity(&self, index: usize) -> js_sys::Int32Array {
        js_sys::Int32Array::from(
            self.out_blocks
                .get(index)
                .and_then(|b| b.as_ref())
                .map(|b| b.connectivity.as_slice())
                .unwrap_or(&[]),
        )
    }

    #[wasm_bindgen(js_name = fieldIds)]
    pub fn field_ids(&self, index: usize) -> js_sys::Int32Array {
        js_sys::Int32Array::from(
            self.out_fields
                .get(index)
                .and_then(|f| f.as_ref())
                .map(|f| f.ids.as_slice())
                .unwrap_or(&[]),
        )
    }

    #[wasm_bindgen(js_name = fieldValues)]
    pub fn field_values(&self, index: usize) -> js_sys::Float64Array {
        js_sys::Float64Array::from(
            self.out_fields
                .get(index)
                .and_then(|f| f.as_ref())
                .map(|f| f.values.as_slice())
                .unwrap_or(&[]),
        )
    }

    #[wasm_bindgen(js_name = fieldFixed)]
    pub fn field_fixed(&self, index: usize) -> js_sys::Uint8Array {
        js_sys::Uint8Array::from(
            self.out_fields
                .get(index)
                .and_then(|f| f.as_ref())
                .and_then(|f| f.fixed.as_ref())
                .map(|v| v.as_slice())
                .unwrap_or(&[]),
        )
    }

    #[wasm_bindgen(js_name = partConstraintIds)]
    pub fn part_constraint_ids(&self, index: usize) -> js_sys::Int32Array {
        js_sys::Int32Array::from(
            self.out_part_constraints
                .get(index)
                .map(|v| v.as_slice())
                .unwrap_or(&[]),
        )
    }
}

fn linear_meta(cell_type: i32) -> Option<(i32, usize)> {
    match cell_type {
        21 => Some((3, 2)),
        22 => Some((5, 3)),
        23 | 28 => Some((9, 4)),
        24 => Some((10, 4)),
        25 | 29 => Some((12, 8)),
        26 => Some((13, 6)),
        27 => Some((14, 5)),
        _ => None,
    }
}

struct LinBlock {
    vtk_type: i32,
    count: usize,
    stride: usize,
    connectivity: Vec<i32>,
}

#[wasm_bindgen]
pub struct WasmLinearize {
    node_count: usize,
    node_ids: Vec<i32>,
    coords: Vec<f32>,
    has_constraints: bool,
    constraints_json: String,
    blocks: Vec<LinBlock>,
    parts_node_ids: Vec<Vec<i32>>,
    fields: Vec<SourceField>,
    finished: bool,
    report_json: String,
    out_block_converted: Vec<bool>,
    out_block_types: Vec<i32>,
    out_block_corners: Vec<usize>,
    out_block_conns: Vec<Option<Vec<i32>>>,
    out_fields: Vec<OutField>,
    out_constraints_json: String,
    has_constraints_out: bool,
    out_node_ids: Vec<i32>,
    out_coords: Vec<f32>,
}

#[wasm_bindgen]
impl WasmLinearize {
    #[wasm_bindgen(constructor)]
    pub fn new(
        meta_json: String,
        node_ids: &[i32],
        coords: &[f32],
    ) -> Result<WasmLinearize, JsValue> {
        let meta: Value =
            serde_json::from_str(&meta_json).map_err(|e| JsValue::from_str(&e.to_string()))?;
        let node_count = meta["nodeCount"]
            .as_u64()
            .unwrap_or(node_ids.len() as u64) as usize;
        let has_constraints = meta["hasConstraints"].as_bool().unwrap_or(false);
        Ok(WasmLinearize {
            node_count,
            node_ids: node_ids.to_vec(),
            coords: coords.to_vec(),
            has_constraints,
            constraints_json: "[]".to_string(),
            blocks: Vec::new(),
            parts_node_ids: Vec::new(),
            fields: Vec::new(),
            finished: false,
            report_json: "{}".to_string(),
            out_block_converted: Vec::new(),
            out_block_types: Vec::new(),
            out_block_corners: Vec::new(),
            out_block_conns: Vec::new(),
            out_fields: Vec::new(),
            out_constraints_json: "null".to_string(),
            has_constraints_out: false,
            out_node_ids: Vec::new(),
            out_coords: Vec::new(),
        })
    }

    #[wasm_bindgen(js_name = setConstraints)]
    pub fn set_constraints(&mut self, json: String) {
        self.constraints_json = json;
    }

    #[wasm_bindgen(js_name = addBlock)]
    pub fn add_block(
        &mut self,
        vtk_type: i32,
        count: usize,
        stride: usize,
        connectivity: &[i32],
    ) {
        self.blocks.push(LinBlock {
            vtk_type,
            count,
            stride,
            connectivity: connectivity.to_vec(),
        });
    }

    #[wasm_bindgen(js_name = addPart)]
    pub fn add_part(&mut self, node_ids: &[i32]) {
        self.parts_node_ids.push(node_ids.to_vec());
    }

    #[wasm_bindgen(js_name = addField)]
    pub fn add_field(
        &mut self,
        components: usize,
        ids: &[i32],
        values: &[f64],
        has_fixed: bool,
        fixed: &[u8],
    ) {
        self.fields.push(SourceField {
            kind: 0,
            components,
            ids: ids.to_vec(),
            values: values.to_vec(),
            fixed: if has_fixed { Some(fixed.to_vec()) } else { None },
        });
    }

    #[wasm_bindgen(js_name = finish)]
    pub fn finish(&mut self) {
        if self.finished {
            return;
        }
        self.finished = true;
        let mut used = IdSet::from_node_ids(&self.node_ids, self.node_count);
        let mut converted_flags = Vec::with_capacity(self.blocks.len());
        let mut linear_types = Vec::with_capacity(self.blocks.len());
        let mut corners_out = Vec::with_capacity(self.blocks.len());
        let mut conns: Vec<Option<Vec<i32>>> = Vec::with_capacity(self.blocks.len());
        let mut converted_cells = 0u64;
        for block in &self.blocks {
            match linear_meta(block.vtk_type) {
                Some((lin_type, corners)) => {
                    let mut out = Vec::with_capacity(block.count.saturating_mul(corners));
                    for c in 0..block.count {
                        let base = c.saturating_mul(block.stride);
                        for k in 0..corners {
                            out.push(block.connectivity.get(base + k).copied().unwrap_or(0));
                        }
                    }
                    for &id in &out {
                        used.insert(id);
                    }
                    converted_cells += block.count as u64;
                    converted_flags.push(true);
                    linear_types.push(lin_type);
                    corners_out.push(corners);
                    conns.push(Some(out));
                }
                None => {
                    for &id in &block.connectivity {
                        used.insert(id);
                    }
                    converted_flags.push(false);
                    linear_types.push(-1);
                    corners_out.push(block.stride);
                    conns.push(None);
                }
            }
        }
        for part in &self.parts_node_ids {
            for &id in part {
                used.insert(id);
            }
        }

        let mut dropped_constraints = 0i64;
        let mut constraints_out: Option<Vec<Value>> = None;
        if self.has_constraints {
            let parsed: Value =
                serde_json::from_str(&self.constraints_json).unwrap_or(Value::Array(Vec::new()));
            let blocks = parsed.as_array().cloned().unwrap_or_default();
            let (kept, dropped) = filter_constraints_by_set(&blocks, &used);
            dropped_constraints = dropped;
            constraints_out = kept;
        }
        self.has_constraints_out = constraints_out.is_some();
        self.out_constraints_json = if let Some(blocks) = &constraints_out {
            serde_json::to_string(&Value::Array(blocks.clone()))
                .unwrap_or_else(|_| "null".to_string())
        } else {
            "null".to_string()
        };

        let orphan_early = used.len() >= self.node_count;
        let mut removed_nodes = 0i64;
        let mut bounds_json: Option<Value> = None;
        if !orphan_early {
            let (out_ids, out_coords, min, max) = survivor_geometry(
                &self.node_ids,
                &self.coords,
                self.node_count,
                &used,
            );
            removed_nodes = self.node_count as i64 - out_ids.len() as i64;
            bounds_json = Some(json!({ "min": min, "max": max }));
            self.out_node_ids = out_ids;
            self.out_coords = out_coords;
            let mut out_fields = Vec::with_capacity(self.fields.len());
            for field in &self.fields {
                let mut rows = Vec::new();
                for (i, &id) in field.ids.iter().enumerate() {
                    if used.contains(id) {
                        rows.push(i);
                    }
                }
                out_fields.push(slice_rows(field, &rows));
            }
            self.out_fields = out_fields;
        }
        self.out_block_converted = converted_flags.clone();
        self.out_block_types = linear_types.clone();
        self.out_block_corners = corners_out.clone();
        self.out_block_conns = conns;
        self.report_json = json!({
            "blockConverted": converted_flags,
            "linearTypes": linear_types,
            "blockCorners": corners_out,
            "convertedCells": converted_cells,
            "droppedConstraints": dropped_constraints,
            "hasConstraintsOut": self.has_constraints_out,
            "orphanEarly": orphan_early,
            "removedNodes": removed_nodes,
            "bounds": bounds_json,
        })
        .to_string();
    }

    #[wasm_bindgen(js_name = resultJson)]
    pub fn result_json(&self) -> String {
        self.report_json.clone()
    }

    #[wasm_bindgen(js_name = constraintsJson)]
    pub fn constraints_json(&self) -> String {
        self.out_constraints_json.clone()
    }

    #[wasm_bindgen(js_name = nodeIds)]
    pub fn node_ids(&self) -> js_sys::Int32Array {
        js_sys::Int32Array::from(self.out_node_ids.as_slice())
    }

    #[wasm_bindgen(js_name = coords)]
    pub fn coords(&self) -> js_sys::Float32Array {
        js_sys::Float32Array::from(self.out_coords.as_slice())
    }

    #[wasm_bindgen(js_name = blockConnectivity)]
    pub fn block_connectivity(&self, index: usize) -> js_sys::Int32Array {
        js_sys::Int32Array::from(
            self.out_block_conns
                .get(index)
                .and_then(|v| v.as_ref())
                .map(|v| v.as_slice())
                .unwrap_or(&[]),
        )
    }

    #[wasm_bindgen(js_name = fieldIds)]
    pub fn field_ids(&self, index: usize) -> js_sys::Int32Array {
        js_sys::Int32Array::from(
            self.out_fields
                .get(index)
                .map(|f| f.ids.as_slice())
                .unwrap_or(&[]),
        )
    }

    #[wasm_bindgen(js_name = fieldValues)]
    pub fn field_values(&self, index: usize) -> js_sys::Float64Array {
        js_sys::Float64Array::from(
            self.out_fields
                .get(index)
                .map(|f| f.values.as_slice())
                .unwrap_or(&[]),
        )
    }

    #[wasm_bindgen(js_name = fieldFixed)]
    pub fn field_fixed(&self, index: usize) -> js_sys::Uint8Array {
        js_sys::Uint8Array::from(
            self.out_fields
                .get(index)
                .and_then(|f| f.fixed.as_ref())
                .map(|v| v.as_slice())
                .unwrap_or(&[]),
        )
    }
}

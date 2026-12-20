//! Pure id relabelling (`renumberModel`): per-kind gapless id maps, node/entity
//! connectivity and field relabeling, SubModelPart list remapping, constraint
//! node/id relabeling and the exact counting/no-op rules of
//! `src/parser/renumberMesh.ts` (roadmap item 87 follow-up).

use crate::fxhash::{FxHashMap, FxHashSet};
use serde_json::{json, Value};
use wasm_bindgen::prelude::*;

enum MapStorage {
    Dense { min: i64, targets: Vec<i64> },
    Sparse(FxHashMap<i32, i64>),
}

struct IdMap {
    storage: MapStorage,
    len: usize,
    changed: i64,
    max_before: i32,
    max_after: i64,
    duplicates: Vec<i32>,
}

impl IdMap {
    fn identity() -> Self {
        IdMap {
            storage: MapStorage::Dense {
                min: 0,
                targets: Vec::new(),
            },
            len: 0,
            changed: 0,
            max_before: 0,
            max_after: 0,
            duplicates: Vec::new(),
        }
    }

    fn allocate(count: usize, min_seen: i64, max_seen: i64) -> Self {
        if count == 0 {
            return IdMap::identity();
        }
        let span = max_seen - min_seen + 1;
        let storage = if span > 0
            && span as u64 <= (count as u64).saturating_mul(2).saturating_add(16)
        {
            MapStorage::Dense {
                min: min_seen,
                // New ids start at >= 1, so 0 marks an absent key.
                targets: vec![0; span as usize],
            }
        } else {
            MapStorage::Sparse(FxHashMap::with_capacity_and_hasher(
                count,
                Default::default(),
            ))
        };
        IdMap {
            storage,
            len: 0,
            changed: 0,
            max_before: 0,
            max_after: 0,
            duplicates: Vec::new(),
        }
    }

    fn build_from_ids(ids: &[i32], start: i64) -> Self {
        let count = ids.len();
        if count == 0 {
            return IdMap::identity();
        }
        let mut min_seen = i64::MAX;
        let mut max_seen = i64::MIN;
        for &id in ids {
            let v = id as i64;
            if v < min_seen {
                min_seen = v;
            }
            if v > max_seen {
                max_seen = v;
            }
        }
        let mut out = IdMap::allocate(count, min_seen, max_seen);
        let mut next = start;
        for &id in ids {
            out.record(id, &mut next);
        }
        out.max_after = if next - start == 0 { 0 } else { next - 1 };
        out
    }

    fn build_from_blocks(blocks: &[SourceBlock], kind: u8, start: i64) -> Self {
        let mut count = 0usize;
        let mut min_seen = i64::MAX;
        let mut max_seen = i64::MIN;
        for block in blocks.iter().filter(|b| b.kind == kind) {
            count += block.entity_ids.len();
            for &id in &block.entity_ids {
                let v = id as i64;
                if v < min_seen {
                    min_seen = v;
                }
                if v > max_seen {
                    max_seen = v;
                }
            }
        }
        if count == 0 {
            return IdMap::identity();
        }
        let mut out = IdMap::allocate(count, min_seen, max_seen);
        let mut next = start;
        for block in blocks.iter().filter(|b| b.kind == kind) {
            for &id in &block.entity_ids {
                out.record(id, &mut next);
            }
        }
        out.max_after = if next - start == 0 { 0 } else { next - 1 };
        out
    }

    fn record(&mut self, id: i32, next: &mut i64) {
        if id > self.max_before {
            self.max_before = id;
        }
        if self.contains_key(id) {
            self.duplicates.push(id);
            return;
        }
        let to = *next;
        *next += 1;
        if to != id as i64 {
            self.changed += 1;
        }
        match &mut self.storage {
            MapStorage::Dense { min, targets } => {
                let rel = id as i64 - *min;
                targets[rel as usize] = to;
            }
            MapStorage::Sparse(map) => {
                map.insert(id, to);
            }
        }
        self.len += 1;
    }

    #[inline]
    fn contains_key(&self, id: i32) -> bool {
        self.get(id).is_some()
    }

    #[inline]
    fn get(&self, id: i32) -> Option<i64> {
        match &self.storage {
            MapStorage::Dense { min, targets } => {
                let rel = id as i64 - *min;
                if rel < 0 || rel as usize >= targets.len() {
                    return None;
                }
                let v = targets[rel as usize];
                if v == 0 { None } else { Some(v) }
            }
            MapStorage::Sparse(map) => map.get(&id).copied(),
        }
    }

    #[inline]
    fn is_empty(&self) -> bool {
        self.len == 0
    }
}

struct SourceBlock {
    kind: u8,
    entity_ids: Vec<i32>,
    connectivity: Vec<i32>,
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

struct OutPart {
    node_ids: Vec<i32>,
    element_ids: Vec<i32>,
    condition_ids: Vec<i32>,
    geometry_ids: Vec<i32>,
    constraint_ids: Vec<i32>,
}

struct OutField {
    ids: Vec<i32>,
    values: Vec<f64>,
    fixed: Option<Vec<u8>>,
}

#[wasm_bindgen]
pub struct WasmRenumber {
    node_count: usize,
    node_ids: Vec<i32>,
    do_nodes: bool,
    do_entities: bool,
    start: i64,
    has_constraints: bool,
    constraints_json: String,
    blocks: Vec<SourceBlock>,
    parts: Vec<SourcePart>,
    fields: Vec<SourceField>,
    finished: bool,
    report_json: String,
    out_node_ids: Vec<i32>,
    out_block_entity_ids: Vec<Vec<i32>>,
    out_block_connectivity: Vec<Vec<i32>>,
    out_fields: Vec<OutField>,
    out_parts: Vec<OutPart>,
    out_constraints_json: String,
    has_constraints_out: bool,
    field_mapped: Vec<bool>,
    field_all_kept: Vec<bool>,
}

#[wasm_bindgen]
impl WasmRenumber {
    #[wasm_bindgen(constructor)]
    pub fn new(
        meta_json: String,
        node_ids: &[i32],
    ) -> Result<WasmRenumber, JsValue> {
        let meta: Value =
            serde_json::from_str(&meta_json).map_err(|e| JsValue::from_str(&e.to_string()))?;
        let node_count = meta["nodeCount"]
            .as_u64()
            .unwrap_or(node_ids.len() as u64) as usize;
        let do_nodes = meta["doNodes"].as_bool().unwrap_or(true);
        let do_entities = meta["doEntities"].as_bool().unwrap_or(true);
        let start = meta["start"].as_i64().unwrap_or(1);
        let has_constraints = meta["hasConstraints"].as_bool().unwrap_or(false);
        Ok(WasmRenumber {
            node_count,
            node_ids: node_ids.to_vec(),
            do_nodes,
            do_entities,
            start,
            has_constraints,
            constraints_json: "[]".to_string(),
            blocks: Vec::new(),
            parts: Vec::new(),
            fields: Vec::new(),
            finished: false,
            report_json: "{}".to_string(),
            out_node_ids: Vec::new(),
            out_block_entity_ids: Vec::new(),
            out_block_connectivity: Vec::new(),
            out_fields: Vec::new(),
            out_parts: Vec::new(),
            out_constraints_json: "null".to_string(),
            has_constraints_out: false,
            field_mapped: Vec::new(),
            field_all_kept: Vec::new(),
        })
    }

    #[wasm_bindgen(js_name = setConstraints)]
    pub fn set_constraints(&mut self, json: String) {
        self.constraints_json = json;
    }

    #[wasm_bindgen(js_name = addBlock)]
    pub fn add_block(
        &mut self,
        kind: u8,
        entity_ids: &[i32],
        connectivity: &[i32],
    ) {
        self.blocks.push(SourceBlock {
            kind,
            entity_ids: entity_ids.to_vec(),
            connectivity: connectivity.to_vec(),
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
        let start = self.start;

        let node_map = if self.do_nodes {
            IdMap::build_from_ids(&self.node_ids, start)
        } else {
            IdMap::identity()
        };
        let entity_maps: [IdMap; 3] = if self.do_entities {
            [
                IdMap::build_from_blocks(&self.blocks, 0, start),
                IdMap::build_from_blocks(&self.blocks, 1, start),
                IdMap::build_from_blocks(&self.blocks, 2, start),
            ]
        } else {
            [
                IdMap::identity(),
                IdMap::identity(),
                IdMap::identity(),
            ]
        };

        let entities_changed = [
            entity_maps[0].changed,
            entity_maps[1].changed,
            entity_maps[2].changed,
        ];
        let total_entity_changes = entity_maps[0].changed
            + entity_maps[1].changed
            + entity_maps[2].changed;

        // ---- constraint space ------------------------------------------------
        let mut defined_before: FxHashSet<i64> = FxHashSet::default();
        let mut raw_rows = 0i64;
        let mut constraint_blocks: Option<Vec<Value>> = if self.has_constraints {
            let parsed: Value =
                serde_json::from_str(&self.constraints_json).unwrap_or(Value::Array(Vec::new()));
            let blocks = parsed.as_array().cloned().unwrap_or_default();
            for block in &blocks {
                if let Some(rows) = block.get("rows").and_then(|v| v.as_array()) {
                    for row in rows {
                        let kind = row.get("kind").and_then(|v| v.as_str()).unwrap_or("");
                        if kind == "linear" {
                            if let Some(id) = row.get("id").and_then(value_to_i64) {
                                defined_before.insert(id);
                            }
                        } else {
                            raw_rows += 1;
                        }
                    }
                }
            }
            Some(blocks)
        } else {
            None
        };

        let mut constraints_dropped = 0i64;
        if constraint_blocks.is_some() && self.do_nodes && !node_map.is_empty() {
            let (mapped, dropped) =
                map_constraint_nodes(constraint_blocks.as_ref().unwrap(), &node_map);
            constraints_dropped = dropped;
            constraint_blocks = if mapped.is_empty() { None } else { Some(mapped) };
        }

        let constraint_survivors: FxHashSet<i64> = constraint_blocks
            .as_deref()
            .map(defined_constraint_ids)
            .unwrap_or_default()
            .into_iter()
            .collect();

        let renumber_constraints =
            self.do_entities && !defined_before.is_empty() && raw_rows == 0;
        let mut constraint_relabel: FxHashMap<i64, i64> = FxHashMap::default();
        if renumber_constraints {
            let mut next = start;
            if let Some(blocks) = &constraint_blocks {
                for id in defined_constraint_ids(blocks) {
                    constraint_relabel.insert(id, next);
                    next += 1;
                }
            }
        }
        let constraints_renumbered = constraint_relabel
            .iter()
            .filter(|(&from, &to)| from != to)
            .count() as i64;
        if constraints_renumbered > 0 {
            if let Some(blocks) = &constraint_blocks {
                constraint_blocks = Some(remap_constraint_ids(blocks, &constraint_relabel));
            }
        }

        let changed = node_map.changed != 0
            || total_entity_changes != 0
            || constraints_renumbered != 0
            || constraints_dropped != 0;

        let mut dangling_refs = 0i64;
        let mut constraint_ids_remapped = 0i64;
        let mut constraint_ids_left_undefined = 0i64;
        let mut field_mapped = vec![false; self.fields.len()];
        let mut field_all_kept = vec![true; self.fields.len()];

        if !changed {
            let mut count = 0i64;
            for p in &self.parts {
                for &id in &p.constraint_ids {
                    if !defined_before.contains(&(id as i64)) {
                        count += 1;
                    }
                }
            }
            constraint_ids_left_undefined = count;
        } else {
            // ---- node ids ----------------------------------------------------
            if self.do_nodes {
                let mut out = Vec::with_capacity(self.node_count);
                for i in 0..self.node_count {
                    let id = self.node_ids.get(i).copied().unwrap_or(0);
                    let to = node_map.get(id).unwrap_or(id as i64);
                    out.push(to as i32);
                }
                if !node_map.duplicates.is_empty() {
                    let mut next = start + node_map.len as i64;
                    let mut seen: FxHashSet<i32> = FxHashSet::default();
                    for v in out.iter_mut() {
                        if !seen.insert(*v) {
                            *v = next as i32;
                            next += 1;
                        }
                    }
                }
                self.out_node_ids = out;
            }

            // ---- blocks ------------------------------------------------------
            let mut out_block_eids = Vec::with_capacity(self.blocks.len());
            let mut out_block_conn = Vec::with_capacity(self.blocks.len());
            for block in &self.blocks {
                let emap = &entity_maps[(block.kind as usize).min(2)];
                let needs_entity = !emap.is_empty();
                let mut eout = Vec::new();
                if needs_entity {
                    eout.reserve(block.entity_ids.len());
                    for &id in &block.entity_ids {
                        let to = emap.get(id).unwrap_or(id as i64);
                        eout.push(to as i32);
                    }
                }
                out_block_eids.push(eout);
                let mut cout = Vec::new();
                if self.do_nodes {
                    cout.reserve(block.connectivity.len());
                    if node_map.is_empty() {
                        cout.extend_from_slice(&block.connectivity);
                    } else {
                        for &id in &block.connectivity {
                            if let Some(to) = node_map.get(id) {
                                cout.push(to as i32);
                            } else {
                                dangling_refs += 1;
                                cout.push(0);
                            }
                        }
                    }
                }
                out_block_conn.push(cout);
            }
            self.out_block_entity_ids = out_block_eids;
            self.out_block_connectivity = out_block_conn;

            // ---- fields ------------------------------------------------------
            let mut out_fields = Vec::with_capacity(self.fields.len());
            for (fi, f) in self.fields.iter().enumerate() {
                let map = match f.kind {
                    0 => Some(&node_map),
                    1 => Some(&entity_maps[0]),
                    2 => Some(&entity_maps[1]),
                    _ => None,
                };
                let Some(map) = map else {
                    out_fields.push(OutField {
                        ids: Vec::new(),
                        values: Vec::new(),
                        fixed: None,
                    });
                    continue;
                };
                if map.is_empty() {
                    out_fields.push(OutField {
                        ids: Vec::new(),
                        values: Vec::new(),
                        fixed: None,
                    });
                    continue;
                }
                field_mapped[fi] = true;
                let mut rows: Vec<usize> = Vec::new();
                let mut raw_ids: Vec<i64> = Vec::new();
                for (i, &id) in f.ids.iter().enumerate() {
                    if let Some(to) = map.get(id) {
                        rows.push(i);
                        raw_ids.push(to);
                    } else {
                        dangling_refs += 1;
                    }
                }
                let all_kept = rows.len() == f.ids.len();
                field_all_kept[fi] = all_kept;
                let ids: Vec<i32> = raw_ids.into_iter().map(|v| v as i32).collect();
                if all_kept {
                    out_fields.push(OutField {
                        ids,
                        values: Vec::new(),
                        fixed: None,
                    });
                } else {
                    let mut vals = Vec::with_capacity(rows.len() * f.components);
                    for &src in &rows {
                        for k in 0..f.components {
                            vals.push(
                                f.values
                                    .get(src * f.components + k)
                                    .copied()
                                    .unwrap_or(0.0),
                            );
                        }
                    }
                    let fixed = f.fixed.as_ref().map(|fx| {
                        let mut out = Vec::with_capacity(rows.len());
                        for &src in &rows {
                            out.push(fx.get(src).copied().unwrap_or(0));
                        }
                        out
                    });
                    out_fields.push(OutField {
                        ids,
                        values: vals,
                        fixed,
                    });
                }
            }
            self.out_fields = out_fields;
            self.field_mapped = field_mapped.clone();
            self.field_all_kept = field_all_kept.clone();

            // ---- SubModelParts ----------------------------------------------
            let mut out_parts = Vec::with_capacity(self.parts.len());
            for part in &self.parts {
                let node_ids =
                    relabel_list(&node_map, &part.node_ids, &mut dangling_refs);
                let element_ids =
                    relabel_list(&entity_maps[0], &part.element_ids, &mut dangling_refs);
                let condition_ids =
                    relabel_list(&entity_maps[1], &part.condition_ids, &mut dangling_refs);
                let geometry_ids =
                    relabel_list(&entity_maps[2], &part.geometry_ids, &mut dangling_refs);
                let constraint_ids = relabel_constraint_list(
                    &part.constraint_ids,
                    &defined_before,
                    &constraint_survivors,
                    &constraint_relabel,
                    &mut constraint_ids_left_undefined,
                    &mut constraint_ids_remapped,
                );
                out_parts.push(OutPart {
                    node_ids,
                    element_ids,
                    condition_ids,
                    geometry_ids,
                    constraint_ids,
                });
            }
            self.out_parts = out_parts;
        }

        self.has_constraints_out = constraint_blocks.is_some();
        self.out_constraints_json = if let Some(blocks) = &constraint_blocks {
            serde_json::to_string(&Value::Array(blocks.clone()))
                .unwrap_or_else(|_| "null".to_string())
        } else {
            "null".to_string()
        };

        let mk_span = |m: &IdMap| -> [i64; 2] {
            [m.max_before as i64, m.max_after]
        };
        self.report_json = json!({
            "changed": changed,
            "nodesRenumbered": node_map.changed,
            "entitiesRenumbered": entities_changed,
            "spans": {
                "nodes": mk_span(&node_map),
                "Elements": mk_span(&entity_maps[0]),
                "Conditions": mk_span(&entity_maps[1]),
                "Geometries": mk_span(&entity_maps[2]),
            },
            "constraintsRenumbered": constraints_renumbered,
            "constraintIdsRemapped": constraint_ids_remapped,
            "constraintIdsLeftUndefined": constraint_ids_left_undefined,
            "constraintsDropped": constraints_dropped,
            "danglingRefs": dangling_refs,
            "duplicates": {
                "node": node_map.duplicates,
                "Elements": entity_maps[0].duplicates,
                "Conditions": entity_maps[1].duplicates,
                "Geometries": entity_maps[2].duplicates,
            },
            "rawRows": raw_rows,
            "definedBeforeSize": defined_before.len(),
            "renumberConstraints": renumber_constraints,
            "nodeMapped": !node_map.is_empty(),
            "entityMapped": [
                !entity_maps[0].is_empty(),
                !entity_maps[1].is_empty(),
                !entity_maps[2].is_empty(),
            ],
            "fieldMapped": field_mapped,
            "fieldAllKept": field_all_kept,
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

    #[wasm_bindgen(js_name = blockEntityIds)]
    pub fn block_entity_ids(&self, index: usize) -> js_sys::Int32Array {
        js_sys::Int32Array::from(
            self.out_block_entity_ids
                .get(index)
                .map(|v| v.as_slice())
                .unwrap_or(&[]),
        )
    }

    #[wasm_bindgen(js_name = blockConnectivity)]
    pub fn block_connectivity(&self, index: usize) -> js_sys::Int32Array {
        js_sys::Int32Array::from(
            self.out_block_connectivity
                .get(index)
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

fn relabel_list(map: &IdMap, ids: &[i32], dangling: &mut i64) -> Vec<i32> {
    if map.is_empty() {
        return ids.to_vec();
    }
    let mut out: Vec<i64> = Vec::with_capacity(ids.len());
    for &id in ids {
        if let Some(to) = map.get(id) {
            out.push(to);
        } else {
            *dangling += 1;
        }
    }
    out.sort_unstable();
    out.into_iter().map(|v| v as i32).collect()
}

fn relabel_constraint_list(
    ids: &[i32],
    defined_before: &FxHashSet<i64>,
    survivors: &FxHashSet<i64>,
    relabel: &FxHashMap<i64, i64>,
    left_undefined: &mut i64,
    remapped: &mut i64,
) -> Vec<i32> {
    if defined_before.is_empty() {
        *left_undefined += ids.len() as i64;
        return ids.to_vec();
    }
    let mut out: Vec<i64> = Vec::new();
    for &raw_id in ids {
        let id = raw_id as i64;
        if !defined_before.contains(&id) {
            *left_undefined += 1;
            out.push(id);
            continue;
        }
        if !survivors.contains(&id) {
            continue;
        }
        let to = relabel.get(&id).copied().unwrap_or(id);
        if to != id {
            *remapped += 1;
        }
        out.push(to);
    }
    out.sort_unstable();
    out.into_iter().map(|v| v as i32).collect()
}

fn value_to_i64(v: &Value) -> Option<i64> {
    if let Some(i) = v.as_i64() {
        return Some(i);
    }
    if let Some(u) = v.as_u64() {
        return i64::try_from(u).ok();
    }
    if let Some(f) = v.as_f64() {
        if f.is_finite() && f.fract() == 0.0 && f >= i64::MIN as f64 && f <= i64::MAX as f64 {
            return Some(f as i64);
        }
    }
    None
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

/// `mapConstraintNodes(constraints, id => nodeMap.get(id))`.
fn map_constraint_nodes(blocks: &[Value], node_map: &IdMap) -> (Vec<Value>, i64) {
    let mut out = Vec::new();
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
            let mut new_row = row.clone();
            let map_list = |key: &str| -> Option<Vec<Value>> {
                let mut arr_out = Vec::new();
                if let Some(arr) = row.get(key).and_then(|v| v.as_array()) {
                    for v in arr {
                        let old = value_to_i64(v)?;
                        let old_i32 = i32::try_from(old).ok()?;
                        let to = node_map.get(old_i32)?;
                        arr_out.push(json!(to));
                    }
                }
                Some(arr_out)
            };
            let slave_vals = match map_list("slaveIds") {
                Some(v) => v,
                None => {
                    dropped += 1;
                    continue;
                }
            };
            let master_vals = match map_list("masterIds") {
                Some(v) => v,
                None => {
                    dropped += 1;
                    continue;
                }
            };
            new_row["slaveIds"] = Value::Array(slave_vals);
            new_row["masterIds"] = Value::Array(master_vals);
            rows_out.push(new_row);
        }
        if !rows_out.is_empty() {
            let mut nb = block.clone();
            nb["rows"] = Value::Array(rows_out);
            out.push(nb);
        }
    }
    (out, dropped)
}

/// `remapConstraintIds(blocks, map)`: relabel each linear row's own id.
fn remap_constraint_ids(blocks: &[Value], relabel: &FxHashMap<i64, i64>) -> Vec<Value> {
    let mut out = Vec::new();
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
            let mut new_row = row.clone();
            if let Some(old) = row.get("id").and_then(value_to_i64) {
                if let Some(&to) = relabel.get(&old) {
                    new_row["id"] = json!(to);
                }
            }
            rows_out.push(new_row);
        }
        if !rows_out.is_empty() {
            let mut nb = block.clone();
            nb["rows"] = Value::Array(rows_out);
            out.push(nb);
        }
    }
    out
}

//! Pure id relabelling (`renumberModel`): per-kind gapless id maps, node/entity
//! connectivity and field relabeling, SubModelPart list remapping, constraint
//! node/id relabeling and the exact counting/no-op rules of
//! `src/parser/renumberMesh.ts` (roadmap item 87 follow-up).

use crate::fxhash::{FxHashMap, FxHashSet};
use crate::mesh_edit::{
    defined_constraint_ids, edit_api, edit_constraints, map_row_nodes, value_to_i32, value_to_i64, MeshEdit,
    OutBlock, OutField, PartIds,
};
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

#[wasm_bindgen]
pub struct WasmRenumber {
    edit: MeshEdit,
    do_nodes: bool,
    do_entities: bool,
    start: i64,
    blocks: Vec<SourceBlock>,
}

edit_api!(WasmRenumber.edit:
    add_part add_field constraints result
    block_entity_ids block_connectivity
    fields fixed part_nodes part_entities part_constraints);

#[wasm_bindgen]
impl WasmRenumber {
    #[wasm_bindgen(constructor)]
    pub fn new(meta_json: String, node_ids: Vec<i32>) -> Result<WasmRenumber, JsValue> {
        let (edit, meta) = MeshEdit::new(&meta_json, node_ids, Vec::new())?;
        Ok(WasmRenumber {
            edit,
            do_nodes: meta["doNodes"].as_bool().unwrap_or(true),
            do_entities: meta["doEntities"].as_bool().unwrap_or(true),
            start: meta["start"].as_i64().unwrap_or(1),
            blocks: Vec::new(),
        })
    }

    #[wasm_bindgen(js_name = nodeIds)]
    pub fn node_ids(&self) -> js_sys::Int32Array {
        js_sys::Int32Array::from(self.edit.out_node_ids.as_slice())
    }

    #[wasm_bindgen(js_name = addBlock)]
    pub fn add_block(&mut self, kind: u8, entity_ids: Vec<i32>, connectivity: Vec<i32>) {
        self.blocks.push(SourceBlock { kind, entity_ids, connectivity });
    }

    #[wasm_bindgen(js_name = finish)]
    pub fn finish(&mut self) {
        if !self.edit.start() {
            return;
        }
        let start = self.start;

        let node_map = if self.do_nodes {
            IdMap::build_from_ids(&self.edit.node_ids, start)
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
        let mut constraint_blocks = self.edit.constraints();
        if let Some(blocks) = &constraint_blocks {
            for block in blocks {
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
        }

        let mut constraints_dropped = 0i64;
        if self.do_nodes && !node_map.is_empty() {
            // `mapConstraintNodes(constraints, id => nodeMap.get(id))`.
            constraint_blocks = constraint_blocks.and_then(|blocks| {
                edit_constraints(blocks, |row| {
                    let to = |v: &Value| value_to_i32(v).and_then(|id| node_map.get(id)).map(Value::from);
                    let kept = map_row_nodes(row, to).is_some();
                    constraints_dropped += !kept as i64;
                    kept
                })
            });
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
            // `remapConstraintIds(blocks, map)`: relabel each linear row's own id.
            constraint_blocks = constraint_blocks.and_then(|blocks| {
                edit_constraints(blocks, |row| {
                    if let Some(to) = row.get("id").and_then(value_to_i64).and_then(|id| constraint_relabel.get(&id)) {
                        row["id"] = json!(to);
                    }
                    true
                })
            });
        }

        let changed = node_map.changed != 0
            || total_entity_changes != 0
            || constraints_renumbered != 0
            || constraints_dropped != 0;

        let mut dangling_refs = 0i64;
        let mut constraint_ids_remapped = 0i64;
        let mut constraint_ids_left_undefined = 0i64;
        let mut field_mapped = vec![false; self.edit.fields.len()];
        let mut field_all_kept = vec![true; self.edit.fields.len()];

        if !changed {
            let mut count = 0i64;
            for p in &self.edit.parts {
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
                let mut out = Vec::with_capacity(self.edit.node_count);
                for i in 0..self.edit.node_count {
                    let id = self.edit.node_ids.get(i).copied().unwrap_or(0);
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
                self.edit.out_node_ids = out;
            }

            // ---- blocks ------------------------------------------------------
            let mut out_blocks = Vec::with_capacity(self.blocks.len());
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
                out_blocks.push(OutBlock { entity_ids: eout, connectivity: cout, ..Default::default() });
            }
            self.edit.out_blocks = out_blocks;

            // ---- fields ------------------------------------------------------
            let mut out_fields = Vec::with_capacity(self.edit.fields.len());
            for (fi, f) in self.edit.fields.iter().enumerate() {
                let map = match f.kind {
                    0 => Some(&node_map),
                    1 => Some(&entity_maps[0]),
                    2 => Some(&entity_maps[1]),
                    _ => None,
                };
                let Some(map) = map.filter(|m| !m.is_empty()) else {
                    out_fields.push(OutField::default());
                    continue;
                };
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
                // A field that keeps every record keeps its values, so only ids go back.
                let sliced = if all_kept { OutField::default() } else { f.slice(&rows) };
                out_fields.push(OutField { ids, ..sliced });
            }
            self.edit.out_fields = out_fields;

            // ---- SubModelParts ----------------------------------------------
            let mut out_parts = Vec::with_capacity(self.edit.parts.len());
            for part in &self.edit.parts {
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
                out_parts.push(PartIds {
                    node_ids,
                    element_ids,
                    condition_ids,
                    geometry_ids,
                    constraint_ids,
                });
            }
            self.edit.out_parts = out_parts;
        }

        self.edit.set_out_constraints(&constraint_blocks);

        let mk_span = |m: &IdMap| -> [i64; 2] {
            [m.max_before as i64, m.max_after]
        };
        self.edit.report_json = json!({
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
            "hasConstraintsOut": self.edit.has_constraints_out,
        })
        .to_string();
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

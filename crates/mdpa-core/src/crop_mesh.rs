//! Crop-to-bbox/half-space (with orphan-node cleanup) and standalone orphan
//! node removal, mirroring `cropMesh.ts` / `removeOrphanNodes.ts` (roadmap
//! item 87 follow-up).

use crate::fxhash::{FxHashSet, NodeIndex};
use crate::mesh_edit::{
    defined_constraint_ids, edit_api, edit_constraints, js_at, json_vec3, row_node_ids, value_to_i64, IdSet,
    MeshEdit, NodeFlags, OutBlock, OutField, PartIds, SourceBlock, ELEMENTAL, NODAL,
};
use serde_json::{json, Value};
use wasm_bindgen::prelude::*;

#[derive(Clone, Copy)]
struct CropParams {
    plane: bool,
    all_mode: bool,
    lo: [f64; 3],
    hi: [f64; 3],
    point: [f64; 3],
    normal: [f64; 3],
}

impl CropParams {
    fn parse(meta: &Value) -> Self {
        CropParams {
            plane: meta["kind"].as_str().unwrap_or("bbox") == "plane",
            all_mode: meta["mode"].as_str().unwrap_or("all") == "all",
            lo: json_vec3(&meta["lo"], [0.0; 3]),
            hi: json_vec3(&meta["hi"], [0.0; 3]),
            point: json_vec3(&meta["point"], [0.0; 3]),
            normal: json_vec3(&meta["normal"], [0.0; 3]),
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

/// Which nodes are inside the crop region.
fn nodes_inside(edit: &MeshEdit, params: &CropParams) -> NodeFlags {
    let ids = &edit.node_ids[..edit.node_count.min(edit.node_ids.len())];
    let at = |i: usize| edit.coords.get(i).copied().unwrap_or(f32::NAN) as f64;
    NodeFlags {
        index: NodeIndex::new(ids),
        flags: (0..ids.len()).map(|i| params.inside(at(i * 3), at(i * 3 + 1), at(i * 3 + 2))).collect(),
    }
}

/// `{...common, ...own}` as report text.
fn report(mut common: Value, own: Value) -> String {
    if let (Value::Object(all), Value::Object(own)) = (&mut common, own) {
        all.extend(own);
    }
    common.to_string()
}

#[wasm_bindgen]
pub struct WasmCropMesh {
    edit: MeshEdit,
    params: CropParams,
}

edit_api!(WasmCropMesh.edit:
    add_block add_part add_field constraints result nodes
    block_entity_ids block_property_ids block_connectivity
    fields fixed part_nodes part_entities part_constraints);

#[wasm_bindgen]
impl WasmCropMesh {
    #[wasm_bindgen(constructor)]
    pub fn new(
        meta_json: String,
        node_ids: Vec<i32>,
        coords: Vec<f32>,
    ) -> Result<WasmCropMesh, JsValue> {
        let (edit, meta) = MeshEdit::new(&meta_json, node_ids, coords)?;
        Ok(WasmCropMesh { edit, params: CropParams::parse(&meta) })
    }

    #[wasm_bindgen(js_name = finish)]
    pub fn finish(&mut self) {
        let edit = &mut self.edit;
        if !edit.start() {
            return;
        }
        let inside = nodes_inside(edit, &self.params);
        let mut keep = edit.empty_entity_sets();
        let mut kept_cells = 0u64;
        let mut dropped_cells = 0u64;
        for block in &edit.blocks {
            let keep = &mut keep[block.set_index()];
            for c in 0..block.count {
                let inside_count = block.cell(c).iter().filter(|&&id| inside.get(id)).count();
                let keep_cell = if self.params.all_mode {
                    inside_count == block.stride
                } else {
                    inside_count > 0
                };
                if keep_cell {
                    keep.insert(block.id(c));
                    kept_cells += 1;
                } else {
                    dropped_cells += 1;
                }
            }
        }
        if kept_cells == 0 || dropped_cells == 0 {
            edit.report_json = json!({
                "keptCells": kept_cells,
                "droppedCells": dropped_cells,
                "removedNodes": 0u64,
                "droppedConstraints": 0u64,
                "orphanEarly": false,
                "blockCounts": [],
                "fieldAlive": [],
                "hasConstraintsOut": false,
            })
            .to_string();
            return;
        }

        let block_counts = edit.slice_blocks(&keep);
        let mut used = edit.empty_used_set();
        for block in &edit.out_blocks {
            block.connectivity.iter().for_each(|&id| used.insert(id));
        }
        let common = edit.keep_cells(&keep, used, Some(&inside));
        edit.report_json = report(
            common,
            json!({
                "keptCells": kept_cells,
                "droppedCells": dropped_cells,
                "blockCounts": block_counts,
            }),
        );
    }
}

#[wasm_bindgen]
pub struct WasmRemoveOrphanNodes {
    edit: MeshEdit,
    used: IdSet,
}

edit_api!(WasmRemoveOrphanNodes.edit: add_nodal_field result nodes fields fixed);

#[wasm_bindgen]
impl WasmRemoveOrphanNodes {
    #[wasm_bindgen(constructor)]
    pub fn new(
        meta_json: String,
        node_ids: Vec<i32>,
        coords: Vec<f32>,
    ) -> Result<WasmRemoveOrphanNodes, JsValue> {
        let (edit, _) = MeshEdit::new(&meta_json, node_ids, coords)?;
        Ok(WasmRemoveOrphanNodes { used: edit.empty_used_set(), edit })
    }

    #[wasm_bindgen(js_name = addBlock)]
    pub fn add_block(&mut self, connectivity: Vec<i32>) {
        connectivity.iter().for_each(|&id| self.used.insert(id));
    }

    #[wasm_bindgen(js_name = addPart)]
    pub fn add_part(&mut self, node_ids: Vec<i32>) {
        node_ids.iter().for_each(|&id| self.used.insert(id));
    }

    #[wasm_bindgen(js_name = setConstraintNodes)]
    pub fn set_constraint_nodes(&mut self, ids: Vec<i32>) {
        ids.iter().for_each(|&id| self.used.insert(id));
    }

    #[wasm_bindgen(js_name = finish)]
    pub fn finish(&mut self) {
        if !self.edit.start() {
            return;
        }
        let orphans = self.edit.drop_orphans(&self.used);
        self.edit.report_json = json!({
            "early": orphans.none,
            "removed": orphans.removed,
            "bounds": orphans.bounds,
        })
        .to_string();
    }
}

#[wasm_bindgen]
pub struct WasmSelectCells {
    edit: MeshEdit,
    mode: u8, // 0 = cells, 1 = elements, 2 = delete
    keep_input: [Vec<i32>; 3],
    dead_input: [Vec<i32>; 3],
}

edit_api!(WasmSelectCells.edit:
    add_block add_part add_field constraints result nodes
    block_entity_ids block_property_ids block_connectivity
    fields fixed part_nodes part_entities part_constraints);

impl WasmSelectCells {
    /// The selected elements, and every other cell lying wholly on their nodes.
    fn elements_and_covered_cells(&self) -> [IdSet; 3] {
        let mut keep = [&self.keep_input[0][..], &[], &[]].map(IdSet::of);
        let mut used = self.edit.empty_used_set();
        for block in self.edit.blocks.iter().filter(|b| b.kind == "Elements") {
            for c in (0..block.count).filter(|&c| keep[0].contains(block.id(c))) {
                block.cell(c).iter().for_each(|&id| used.insert(id));
            }
        }
        for block in self.edit.blocks.iter().filter(|b| b.kind != "Elements") {
            let keep = &mut keep[block.set_index()];
            for c in 0..block.count {
                let nodes = block.cell(c);
                if nodes.len() == block.stride && nodes.iter().all(|&id| used.contains(id)) {
                    keep.insert(block.id(c));
                }
            }
        }
        keep
    }

    /// Every cell but the ones listed.
    fn all_but_dead(&self) -> [IdSet; 3] {
        let dead = self.dead_input.each_ref().map(|ids| IdSet::of(ids));
        let mut keep = self.edit.empty_entity_sets();
        for block in &self.edit.blocks {
            let kind = block.set_index();
            for &id in block.entity_ids.iter().filter(|&&id| !dead[kind].contains(id)) {
                keep[kind].insert(id);
            }
        }
        keep
    }
}

#[wasm_bindgen]
impl WasmSelectCells {
    #[wasm_bindgen(constructor)]
    pub fn new(
        meta_json: String,
        node_ids: Vec<i32>,
        coords: Vec<f32>,
    ) -> Result<WasmSelectCells, JsValue> {
        let (edit, meta) = MeshEdit::new(&meta_json, node_ids, coords)?;
        let mode = match meta["mode"].as_str().unwrap_or("cells") {
            "elements" => 1,
            "delete" => 2,
            _ => 0,
        };
        Ok(WasmSelectCells { edit, mode, keep_input: Default::default(), dead_input: Default::default() })
    }

    #[wasm_bindgen(js_name = setKeep)]
    pub fn set_keep(&mut self, kind: u8, ids: Vec<i32>) {
        if let Some(keep) = self.keep_input.get_mut(kind as usize) {
            *keep = ids;
        }
    }

    #[wasm_bindgen(js_name = setDead)]
    pub fn set_dead(&mut self, kind: u8, ids: Vec<i32>) {
        if let Some(dead) = self.dead_input.get_mut(kind as usize) {
            *dead = ids;
        }
    }

    #[wasm_bindgen(js_name = finish)]
    pub fn finish(&mut self) {
        if !self.edit.start() {
            return;
        }
        let keep = match self.mode {
            1 => self.elements_and_covered_cells(),
            2 => self.all_but_dead(),
            _ => self.keep_input.each_ref().map(|ids| IdSet::of(ids)),
        };
        let edit = &mut self.edit;
        let mut used = edit.empty_used_set();
        let mut kept = [0u64; 3];
        let mut dropped = [0u64; 3];
        for block in &edit.blocks {
            let kind = block.set_index();
            for c in 0..block.count {
                if keep[kind].contains(block.id(c)) {
                    block.cell(c).iter().for_each(|&id| used.insert(id));
                    kept[kind] += 1;
                } else {
                    dropped[kind] += 1;
                }
            }
        }
        let block_counts = edit.slice_blocks(&keep);
        let common = edit.keep_cells(&keep, used, None);
        edit.report_json = report(
            common,
            json!({
                "keptElements": kept[0],
                "keptConditions": kept[1],
                "droppedElements": dropped[0],
                "blockCounts": block_counts,
            }),
        );
    }
}

#[wasm_bindgen]
pub struct WasmDeleteSubModelPart {
    edit: MeshEdit,
    part_deleted: Vec<bool>,
}

edit_api!(WasmDeleteSubModelPart.edit:
    add_field constraints result nodes
    block_entity_ids block_property_ids block_connectivity
    fields fixed part_constraints);

#[wasm_bindgen]
impl WasmDeleteSubModelPart {
    #[wasm_bindgen(constructor)]
    pub fn new(
        meta_json: String,
        node_ids: Vec<i32>,
        coords: Vec<f32>,
    ) -> Result<WasmDeleteSubModelPart, JsValue> {
        let (edit, _) = MeshEdit::new(&meta_json, node_ids, coords)?;
        Ok(WasmDeleteSubModelPart { edit, part_deleted: Vec::new() })
    }

    #[wasm_bindgen(js_name = addBlock)]
    pub fn add_block(
        &mut self,
        kind: String,
        count: usize,
        stride: usize,
        entity_ids: Vec<i32>,
        connectivity: Vec<i32>,
        has_property_ids: bool,
        property_ids: Vec<i32>,
    ) {
        self.edit.blocks.push(SourceBlock {
            kind,
            name: String::new(),
            vtk_type: None,
            count,
            stride,
            entity_ids,
            connectivity,
            has_prop: has_property_ids,
            property_ids,
        });
    }

    #[wasm_bindgen(js_name = addPart)]
    pub fn add_part(
        &mut self,
        node_ids: Vec<i32>,
        element_ids: Vec<i32>,
        condition_ids: Vec<i32>,
        geometry_ids: Vec<i32>,
        constraint_ids: Vec<i32>,
        deleted: bool,
    ) {
        self.edit.parts.push(PartIds {
            node_ids,
            element_ids,
            condition_ids,
            geometry_ids,
            constraint_ids,
        });
        self.part_deleted.push(deleted);
    }

    #[wasm_bindgen(js_name = finish)]
    pub fn finish(&mut self) {
        let edit = &mut self.edit;
        if !edit.start() {
            return;
        }

        // What the deleted subtree owned, and what the surviving parts still claim.
        let mut remove: [Vec<i32>; 3] = Default::default();
        let mut remove_constraints: FxHashSet<i64> = FxHashSet::default();
        let mut still_claimed: FxHashSet<i64> = FxHashSet::default();
        for (part, &deleted) in edit.parts.iter().zip(&self.part_deleted) {
            let constraint_ids = part.constraint_ids.iter().map(|&id| id as i64);
            if deleted {
                remove[0].extend_from_slice(&part.element_ids);
                remove[1].extend_from_slice(&part.condition_ids);
                remove[2].extend_from_slice(&part.geometry_ids);
                remove_constraints.extend(constraint_ids);
            } else {
                still_claimed.extend(constraint_ids);
            }
        }
        let remove = remove.map(|ids| IdSet::of(&ids));

        // ---- blocks (filterBlock semantics) --------------------------------
        let mut used = edit.empty_used_set();
        let mut block_modes = Vec::with_capacity(edit.blocks.len()); // 0 unchanged, 1 sliced, 2 emptied
        let mut block_counts = Vec::with_capacity(edit.blocks.len());
        for block in &edit.blocks {
            let remove = &remove[block.set_index()];
            let rows: Vec<usize> = (0..block.count).filter(|&c| !remove.contains(block.id(c))).collect();
            block_counts.push(rows.len());
            if rows.len() == block.count {
                block_modes.push(0u8);
                block.connectivity.iter().for_each(|&id| used.insert(id));
                edit.out_blocks.push(OutBlock::default());
            } else {
                block_modes.push(if rows.is_empty() { 2 } else { 1 });
                let out = block.slice(&rows, &block.connectivity);
                out.connectivity.iter().for_each(|&id| used.insert(id));
                edit.out_blocks.push(out);
            }
        }
        for (part, _) in edit.parts.iter().zip(&self.part_deleted).filter(|(_, &deleted)| !deleted) {
            part.node_ids.iter().for_each(|&id| used.insert(id));
        }

        // ---- constraints ----------------------------------------------------
        let mut constraints = edit.constraints();
        if !remove_constraints.is_empty() {
            constraints = constraints.and_then(|blocks| {
                edit_constraints(blocks, |row| match row.get("id").and_then(value_to_i64) {
                    Some(id) => !remove_constraints.contains(&id) || still_claimed.contains(&id),
                    None => true,
                })
            });
        }
        let had_constraints = constraints.is_some();
        constraints = constraints
            .and_then(|blocks| edit_constraints(blocks, |row| row_node_ids(row).all(|id| used.contains(id))));
        let defined = defined_constraint_ids(constraints.as_deref().unwrap_or_default());
        let defined: FxHashSet<i64> = defined.into_iter().collect();
        edit.set_out_constraints(&constraints);
        for (part, &deleted) in edit.parts.iter().zip(&self.part_deleted) {
            let ids = part.constraint_ids.iter().copied();
            let keep = |&id: &i32| !deleted && (!had_constraints || defined.contains(&(id as i64)));
            edit.out_parts.push(PartIds { constraint_ids: ids.filter(keep).collect(), ..Default::default() });
        }

        // ---- orphans, then the fields of the remaining entities -------------
        let orphans = edit.drop_orphans(&used);
        edit.out_fields.resize_with(edit.fields.len(), OutField::default);
        let mut field_changed = Vec::with_capacity(edit.fields.len());
        for (out, field) in edit.out_fields.iter_mut().zip(&edit.fields) {
            let mut changed = false;
            if field.kind != NODAL {
                let remove = &remove[if field.kind == ELEMENTAL { 0 } else { 1 }];
                let rows = field.rows(|id| !remove.contains(id));
                changed = rows.len() != field.ids.len();
                if changed {
                    *out = field.slice(&rows);
                }
            }
            field_changed.push(changed);
        }
        edit.report_json = json!({
            "blockModes": block_modes,
            "blockCounts": block_counts,
            "fieldChanged": field_changed,
            "orphanEarly": orphans.none,
            "bounds": orphans.bounds,
            "hasConstraintsOut": edit.has_constraints_out,
        })
        .to_string();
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

#[wasm_bindgen]
pub struct WasmLinearize {
    edit: MeshEdit,
    used: IdSet,
    linear_types: Vec<i32>,
    block_corners: Vec<usize>,
    converted_cells: u64,
    connectivities: Vec<Vec<i32>>,
}

edit_api!(WasmLinearize.edit: add_nodal_field constraints result nodes fields fixed);

#[wasm_bindgen]
impl WasmLinearize {
    #[wasm_bindgen(constructor)]
    pub fn new(
        meta_json: String,
        node_ids: Vec<i32>,
        coords: Vec<f32>,
    ) -> Result<WasmLinearize, JsValue> {
        let (edit, _) = MeshEdit::new(&meta_json, node_ids, coords)?;
        Ok(WasmLinearize {
            used: edit.empty_used_set(),
            edit,
            linear_types: Vec::new(),
            block_corners: Vec::new(),
            converted_cells: 0,
            connectivities: Vec::new(),
        })
    }

    #[wasm_bindgen(js_name = addBlock)]
    pub fn add_block(&mut self, vtk_type: i32, count: usize, stride: usize, connectivity: Vec<i32>) {
        let Some((linear_type, corners)) = linear_meta(vtk_type) else {
            connectivity.iter().for_each(|&id| self.used.insert(id));
            self.linear_types.push(-1);
            self.block_corners.push(stride);
            self.connectivities.push(Vec::new());
            return;
        };
        let mut out = Vec::with_capacity(count.saturating_mul(corners));
        for c in 0..count {
            let base = c.saturating_mul(stride);
            for k in 0..corners {
                let id = connectivity.get(base + k).copied().unwrap_or(0);
                self.used.insert(id);
                out.push(id);
            }
        }
        self.converted_cells += count as u64;
        self.linear_types.push(linear_type);
        self.block_corners.push(corners);
        self.connectivities.push(out);
    }

    #[wasm_bindgen(js_name = addPart)]
    pub fn add_part(&mut self, node_ids: Vec<i32>) {
        node_ids.iter().for_each(|&id| self.used.insert(id));
    }

    #[wasm_bindgen(js_name = finish)]
    pub fn finish(&mut self) {
        let edit = &mut self.edit;
        if !edit.start() {
            return;
        }
        let used = &self.used;
        let mut dropped_constraints = 0i64;
        let constraints = edit.constraints().and_then(|blocks| {
            edit_constraints(blocks, |row| {
                let ok = row_node_ids(row).all(|id| used.contains(id));
                dropped_constraints += !ok as i64;
                ok
            })
        });
        edit.set_out_constraints(&constraints);
        let orphans = edit.drop_orphans(used);
        edit.report_json = json!({
            "blockConverted": self.linear_types.iter().map(|&t| t >= 0).collect::<Vec<_>>(),
            "linearTypes": self.linear_types,
            "blockCorners": self.block_corners,
            "convertedCells": self.converted_cells,
            "droppedConstraints": dropped_constraints,
            "hasConstraintsOut": edit.has_constraints_out,
            "orphanEarly": orphans.none,
            "removedNodes": orphans.removed,
            "bounds": orphans.bounds,
        })
        .to_string();
    }

    #[wasm_bindgen(js_name = blockConnectivity)]
    pub fn block_connectivity(&self, index: usize) -> js_sys::Int32Array {
        js_at!(Int32Array, self.connectivities, index, |v| v)
    }
}

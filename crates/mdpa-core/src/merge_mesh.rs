//! Multi-mesh merge core mirrored from `src/parser/mergeMesh.ts` (roadmap item
//! 87 follow-up): per-kind node/entity/constraint offsets, shifted node ids,
//! block entity/connectivity/property-id mapping, field concatenation, offset
//! SubModelPart id lists, final node/coord arrays and bounds. Metadata,
//! diagnostics, constraints and field compatibility decisions stay in the TS
//! host around the returned bulk arrays.

use crate::fxhash::{FxHashMap, FxHashSet};
use wasm_bindgen::prelude::*;

fn max_id(ids: &[i32]) -> i32 {
    let mut max = 0i32;
    for &id in ids {
        if id > max {
            max = id;
        }
    }
    max
}

fn shift_ids(ids: &[i32], by: i32) -> Vec<i32> {
    if by == 0 {
        return ids.to_vec();
    }
    let mut out = Vec::with_capacity(ids.len());
    for &id in ids {
        out.push(id.wrapping_add(by));
    }
    out
}

fn concat_fixed(
    existing: Option<Vec<u8>>,
    existing_records: usize,
    incoming: Option<Vec<u8>>,
    incoming_records: usize,
) -> Option<Vec<u8>> {
    if existing.is_none() && incoming.is_none() {
        return None;
    }
    let total = existing_records.saturating_add(incoming_records);
    let mut out = vec![0u8; total];
    if let Some(a) = &existing {
        let take = a.len().min(existing_records);
        out[..take].copy_from_slice(&a[..take]);
    }
    if let Some(b) = &incoming {
        let take = b.len().min(incoming_records);
        out[existing_records..existing_records + take].copy_from_slice(&b[..take]);
    }
    Some(out)
}

struct MergeField {
    ids: Vec<i32>,
    values: Vec<f64>,
    fixed: Option<Vec<u8>>,
}

#[wasm_bindgen]
pub struct WasmMergeMesh {
    node_ids: Vec<i32>,
    coords: Vec<f32>,
    node_max: i32,
    kind_max: [i32; 3],
    source_node_offset: i32,
    source_kind_offsets: [i32; 3],
    source_node_start: usize,
    source_node_len: usize,
    source_wrapper_kind_ids: [Vec<i32>; 3],
    source_unmapped_prop_ids: FxHashSet<i32>,
    prop_map: FxHashMap<i32, i32>,
    last_block_entity_ids: Vec<i32>,
    last_block_connectivity: Vec<i32>,
    last_block_property_ids: Vec<i32>,
    last_part_node_ids: Vec<i32>,
    last_part_element_ids: Vec<i32>,
    last_part_condition_ids: Vec<i32>,
    last_part_geometry_ids: Vec<i32>,
    last_part_constraint_ids: Vec<i32>,
    fields: Vec<MergeField>,
    group_union_enabled: bool,
    group_union_nodes: FxHashSet<i32>,
    group_union_kinds: [FxHashSet<i32>; 3],
    group_union_constraints: FxHashSet<i32>,
    finished: bool,
    bounds_min: [f64; 3],
    bounds_max: [f64; 3],
}

#[wasm_bindgen]
impl WasmMergeMesh {
    #[wasm_bindgen(constructor)]
    pub fn new(base_node_ids: &[i32], base_coords: &[f32]) -> WasmMergeMesh {
        WasmMergeMesh {
            node_ids: base_node_ids.to_vec(),
            coords: base_coords.to_vec(),
            node_max: max_id(base_node_ids),
            kind_max: [0; 3],
            source_node_offset: 0,
            source_kind_offsets: [0; 3],
            source_node_start: 0,
            source_node_len: 0,
            source_wrapper_kind_ids: std::array::from_fn(|_| Vec::new()),
            source_unmapped_prop_ids: FxHashSet::default(),
            prop_map: FxHashMap::default(),
            last_block_entity_ids: Vec::new(),
            last_block_connectivity: Vec::new(),
            last_block_property_ids: Vec::new(),
            last_part_node_ids: Vec::new(),
            last_part_element_ids: Vec::new(),
            last_part_condition_ids: Vec::new(),
            last_part_geometry_ids: Vec::new(),
            last_part_constraint_ids: Vec::new(),
            fields: Vec::new(),
            group_union_enabled: false,
            group_union_nodes: FxHashSet::default(),
            group_union_kinds: std::array::from_fn(|_| FxHashSet::default()),
            group_union_constraints: FxHashSet::default(),
            finished: false,
            bounds_min: [f64::INFINITY; 3],
            bounds_max: [f64::NEG_INFINITY; 3],
        }
    }

    #[wasm_bindgen(js_name = addBaseBlock)]
    pub fn add_base_block(&mut self, kind: u8, entity_ids: &[i32]) {
        let k = (kind as usize).min(2);
        let m = max_id(entity_ids);
        if m > self.kind_max[k] {
            self.kind_max[k] = m;
        }
    }

    #[wasm_bindgen(js_name = addBaseField)]
    pub fn add_base_field(
        &mut self,
        ids: &[i32],
        values: &[f64],
        has_fixed: bool,
        fixed: &[u8],
    ) {
        self.fields.push(MergeField {
            ids: ids.to_vec(),
            values: values.to_vec(),
            fixed: if has_fixed { Some(fixed.to_vec()) } else { None },
        });
    }

    #[wasm_bindgen(js_name = beginSource)]
    pub fn begin_source(&mut self, node_ids: &[i32], coords: &[f32]) {
        self.source_node_offset = self.node_max;
        self.source_kind_offsets = self.kind_max;
        self.source_node_start = self.node_ids.len();
        self.source_node_len = node_ids.len();
        self.node_ids.reserve(node_ids.len());
        for &id in node_ids {
            let v = id.wrapping_add(self.source_node_offset);
            self.node_ids.push(v);
            if v > self.node_max {
                self.node_max = v;
            }
            if self.group_union_enabled {
                self.group_union_nodes.insert(v);
            }
        }
        self.coords.extend_from_slice(coords);
        self.source_wrapper_kind_ids = std::array::from_fn(|_| Vec::new());
        self.source_unmapped_prop_ids.clear();
        self.prop_map.clear();
    }

    #[wasm_bindgen(js_name = sourceNodeOffset)]
    pub fn source_node_offset(&self) -> i32 {
        self.source_node_offset
    }

    #[wasm_bindgen(js_name = enableGroupUnion)]
    pub fn enable_group_union(&mut self, enabled: bool) {
        self.group_union_enabled = enabled;
        if enabled {
            self.group_union_nodes.clear();
            for set in &mut self.group_union_kinds {
                set.clear();
            }
            self.group_union_constraints.clear();
        }
    }

    #[wasm_bindgen(js_name = addGroupConstraintIds)]
    pub fn add_group_constraint_ids(&mut self, ids: &[i32]) {
        if self.group_union_enabled {
            for &id in ids {
                self.group_union_constraints.insert(id);
            }
        }
    }

    #[wasm_bindgen(js_name = setPropertyMap)]
    pub fn set_property_map(&mut self, from: &[i32], to: &[i32]) {
        self.prop_map.clear();
        for (a, b) in from.iter().zip(to.iter()) {
            self.prop_map.insert(*a, *b);
        }
    }

    #[wasm_bindgen(js_name = addSourceBlock)]
    pub fn add_source_block(
        &mut self,
        kind: u8,
        entity_ids: &[i32],
        connectivity: &[i32],
        has_property_ids: bool,
        property_ids: &[i32],
    ) {
        let k = (kind as usize).min(2);
        let entity_out = shift_ids(entity_ids, self.source_kind_offsets[k]);
        let m = max_id(&entity_out);
        if m > self.kind_max[k] {
            self.kind_max[k] = m;
        }
        self.source_wrapper_kind_ids[k].extend_from_slice(&entity_out);
        if self.group_union_enabled {
            for &id in &entity_out {
                self.group_union_kinds[k].insert(id);
            }
        }
        let conn_out = shift_ids(connectivity, self.source_node_offset);
        let mut props_out = Vec::new();
        if has_property_ids {
            props_out.reserve(property_ids.len());
            for &p in property_ids {
                if let Some(&mapped) = self.prop_map.get(&p) {
                    props_out.push(mapped);
                } else {
                    props_out.push(p);
                    self.source_unmapped_prop_ids.insert(p);
                }
            }
        }
        self.last_block_entity_ids = entity_out;
        self.last_block_connectivity = conn_out;
        self.last_block_property_ids = props_out;
    }

    #[wasm_bindgen(js_name = lastBlockEntityIds)]
    pub fn last_block_entity_ids(&self) -> js_sys::Int32Array {
        js_sys::Int32Array::from(self.last_block_entity_ids.as_slice())
    }

    #[wasm_bindgen(js_name = lastBlockConnectivity)]
    pub fn last_block_connectivity(&self) -> js_sys::Int32Array {
        js_sys::Int32Array::from(self.last_block_connectivity.as_slice())
    }

    #[wasm_bindgen(js_name = lastBlockPropertyIds)]
    pub fn last_block_property_ids(&self) -> js_sys::Int32Array {
        js_sys::Int32Array::from(self.last_block_property_ids.as_slice())
    }

    #[wasm_bindgen(js_name = sourceUnmappedPropertyIds)]
    pub fn source_unmapped_property_ids(&self) -> js_sys::Int32Array {
        let mut ids: Vec<i32> = self.source_unmapped_prop_ids.iter().copied().collect();
        ids.sort_unstable();
        js_sys::Int32Array::from(ids.as_slice())
    }

    #[wasm_bindgen(js_name = sourceNodeIds)]
    pub fn source_node_ids(&self) -> js_sys::Int32Array {
        let start = self.source_node_start.min(self.node_ids.len());
        let end = start
            .saturating_add(self.source_node_len)
            .min(self.node_ids.len());
        js_sys::Int32Array::from(&self.node_ids[start..end])
    }

    #[wasm_bindgen(js_name = sourceKindIds)]
    pub fn source_kind_ids(&self, kind: u8) -> js_sys::Int32Array {
        let k = (kind as usize).min(2);
        js_sys::Int32Array::from(self.source_wrapper_kind_ids[k].as_slice())
    }

    #[wasm_bindgen(js_name = groupNodeIds)]
    pub fn group_node_ids(&self) -> js_sys::Int32Array {
        let mut ids: Vec<i32> = self.group_union_nodes.iter().copied().collect();
        ids.sort_unstable();
        js_sys::Int32Array::from(ids.as_slice())
    }

    #[wasm_bindgen(js_name = groupKindIds)]
    pub fn group_kind_ids(&self, kind: u8) -> js_sys::Int32Array {
        let k = (kind as usize).min(2);
        let mut ids: Vec<i32> = self.group_union_kinds[k].iter().copied().collect();
        ids.sort_unstable();
        js_sys::Int32Array::from(ids.as_slice())
    }

    #[wasm_bindgen(js_name = groupConstraintIds)]
    pub fn group_constraint_ids(&self) -> js_sys::Int32Array {
        let mut ids: Vec<i32> = self.group_union_constraints.iter().copied().collect();
        ids.sort_unstable();
        js_sys::Int32Array::from(ids.as_slice())
    }

    #[wasm_bindgen(js_name = addSourceField)]
    pub fn add_source_field(
        &mut self,
        kind: u8,
        ids: &[i32],
        values: &[f64],
        has_fixed: bool,
        fixed: &[u8],
        merge_target: i32,
    ) {
        let by = if kind == 0 {
            self.source_node_offset
        } else if kind == 1 {
            self.source_kind_offsets[0]
        } else {
            self.source_kind_offsets[1]
        };
        let shifted = shift_ids(ids, by);
        if merge_target < 0 {
            self.fields.push(MergeField {
                ids: shifted,
                values: values.to_vec(),
                fixed: if has_fixed { Some(fixed.to_vec()) } else { None },
            });
            return;
        }
        if let Some(existing) = self.fields.get_mut(merge_target as usize) {
            let na = existing.ids.len();
            let nb = shifted.len();
            existing.ids.extend_from_slice(&shifted);
            existing.values.extend_from_slice(values);
            let old_fixed = existing.fixed.take();
            let new_fixed = if has_fixed { Some(fixed.to_vec()) } else { None };
            existing.fixed = concat_fixed(old_fixed, na, new_fixed, nb);
        }
    }

    #[wasm_bindgen(js_name = offsetPart)]
    pub fn offset_part(
        &mut self,
        node_ids: &[i32],
        element_ids: &[i32],
        condition_ids: &[i32],
        geometry_ids: &[i32],
        constraint_ids: &[i32],
        constraint_offset: i32,
    ) {
        self.last_part_node_ids = shift_ids(node_ids, self.source_node_offset);
        self.last_part_element_ids = shift_ids(element_ids, self.source_kind_offsets[0]);
        self.last_part_condition_ids = shift_ids(condition_ids, self.source_kind_offsets[1]);
        self.last_part_geometry_ids = shift_ids(geometry_ids, self.source_kind_offsets[2]);
        self.last_part_constraint_ids = shift_ids(constraint_ids, constraint_offset);
    }

    #[wasm_bindgen(js_name = lastPartNodeIds)]
    pub fn last_part_node_ids(&self) -> js_sys::Int32Array {
        js_sys::Int32Array::from(self.last_part_node_ids.as_slice())
    }

    #[wasm_bindgen(js_name = lastPartElementIds)]
    pub fn last_part_element_ids(&self) -> js_sys::Int32Array {
        js_sys::Int32Array::from(self.last_part_element_ids.as_slice())
    }

    #[wasm_bindgen(js_name = lastPartConditionIds)]
    pub fn last_part_condition_ids(&self) -> js_sys::Int32Array {
        js_sys::Int32Array::from(self.last_part_condition_ids.as_slice())
    }

    #[wasm_bindgen(js_name = lastPartGeometryIds)]
    pub fn last_part_geometry_ids(&self) -> js_sys::Int32Array {
        js_sys::Int32Array::from(self.last_part_geometry_ids.as_slice())
    }

    #[wasm_bindgen(js_name = lastPartConstraintIds)]
    pub fn last_part_constraint_ids(&self) -> js_sys::Int32Array {
        js_sys::Int32Array::from(self.last_part_constraint_ids.as_slice())
    }

    #[wasm_bindgen(js_name = finish)]
    pub fn finish(&mut self) {
        if self.finished {
            return;
        }
        self.finished = true;
        if self.coords.is_empty() {
            self.bounds_min = [0.0; 3];
            self.bounds_max = [0.0; 3];
            return;
        }
        let mut min = [f64::INFINITY; 3];
        let mut max = [f64::NEG_INFINITY; 3];
        let mut i = 0usize;
        while i < self.coords.len() {
            for k in 0..3 {
                let v = self
                    .coords
                    .get(i + k)
                    .copied()
                    .map(|x| x as f64)
                    .unwrap_or(f64::NAN);
                if v < min[k] {
                    min[k] = v;
                }
                if v > max[k] {
                    max[k] = v;
                }
            }
            i += 3;
        }
        self.bounds_min = min;
        self.bounds_max = max;
    }

    #[wasm_bindgen(js_name = nodeIds)]
    pub fn node_ids(&self) -> js_sys::Int32Array {
        js_sys::Int32Array::from(self.node_ids.as_slice())
    }

    #[wasm_bindgen(js_name = coords)]
    pub fn coords(&self) -> js_sys::Float32Array {
        js_sys::Float32Array::from(self.coords.as_slice())
    }

    #[wasm_bindgen(js_name = boundsMin)]
    pub fn bounds_min(&self) -> js_sys::Float64Array {
        js_sys::Float64Array::from(self.bounds_min.as_slice())
    }

    #[wasm_bindgen(js_name = boundsMax)]
    pub fn bounds_max(&self) -> js_sys::Float64Array {
        js_sys::Float64Array::from(self.bounds_max.as_slice())
    }

    #[wasm_bindgen(js_name = fieldIds)]
    pub fn field_ids(&self, index: usize) -> js_sys::Int32Array {
        js_sys::Int32Array::from(
            self.fields
                .get(index)
                .map(|f| f.ids.as_slice())
                .unwrap_or(&[]),
        )
    }

    #[wasm_bindgen(js_name = fieldValues)]
    pub fn field_values(&self, index: usize) -> js_sys::Float64Array {
        js_sys::Float64Array::from(
            self.fields
                .get(index)
                .map(|f| f.values.as_slice())
                .unwrap_or(&[]),
        )
    }

    #[wasm_bindgen(js_name = fieldFixed)]
    pub fn field_fixed(&self, index: usize) -> js_sys::Uint8Array {
        js_sys::Uint8Array::from(
            self.fields
                .get(index)
                .and_then(|f| f.fixed.as_ref())
                .map(|v| v.as_slice())
                .unwrap_or(&[]),
        )
    }

    #[wasm_bindgen(js_name = fieldHasFixed)]
    pub fn field_has_fixed(&self, index: usize) -> bool {
        self.fields
            .get(index)
            .map(|f| f.fixed.is_some())
            .unwrap_or(false)
    }
}

//! What the mesh-editing kernels share: the model they are given, the edited
//! model they hand back, and the steps they have in common (slicing blocks and
//! fields, filtering constraints, dropping orphan nodes).
//!
//! `edit_api!` generates the matching wasm-bindgen methods, so every class
//! offers the same accessors without repeating them.

use kkss_common::cells::nodes::Nodes;
use kkss_common::tensor::{Cylinder, Tensor, TensorLayout};
use crate::fxhash::{FxHashMap, FxHashSet, NodeIndex};
use serde_json::{json, Value};
use wasm_bindgen::prelude::*;

/// A set of `i32` ids, kept as a byte per id while the ids are close together.
pub enum IdSet {
    Dense {
        min: i64,
        bits: Vec<u8>,
        count: usize,
        extra: FxHashSet<i32>,
    },
    Sparse(FxHashSet<i32>),
}

impl IdSet {
    pub fn from_range(min: i64, max: i64, hint: usize) -> Self {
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

    pub fn from_node_ids(node_ids: &[i32], node_count: usize) -> Self {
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
    pub fn insert(&mut self, id: i32) {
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
    pub fn contains(&self, id: i32) -> bool {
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

    pub fn len(&self) -> usize {
        match self {
            IdSet::Dense { count, .. } => *count,
            IdSet::Sparse(set) => set.len(),
        }
    }

    pub fn of(values: &[i32]) -> IdSet {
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
}

/// Entity kind of a block: 0 Elements, 1 Conditions, 2 Geometries.
pub fn kind_index(kind: &str) -> Option<usize> {
    match kind {
        "Elements" => Some(0),
        "Conditions" => Some(1),
        "Geometries" => Some(2),
        _ => None,
    }
}

pub struct SourceBlock {
    pub kind: String,
    pub name: String,
    pub vtk_type: Option<i32>,
    pub count: usize,
    pub stride: usize,
    pub entity_ids: Vec<i32>,
    pub connectivity: Vec<i32>,
    pub has_prop: bool,
    pub property_ids: Vec<i32>,
}

impl SourceBlock {
    /// Index of this block's keep set; an unknown kind counts as Geometries.
    pub fn set_index(&self) -> usize {
        kind_index(&self.kind).unwrap_or(2)
    }

    #[inline]
    pub fn id(&self, cell: usize) -> i32 {
        self.entity_ids.get(cell).copied().unwrap_or(0)
    }

    #[inline]
    pub fn property(&self, cell: usize) -> i32 {
        self.property_ids.get(cell).copied().unwrap_or(0)
    }

    /// The cell's nodes; shorter than `stride` only when connectivity is truncated.
    #[inline]
    pub fn cell(&self, cell: usize) -> &[i32] {
        let end = self.connectivity.len();
        let base = cell.saturating_mul(self.stride).min(end);
        &self.connectivity[base..base.saturating_add(self.stride).min(end)]
    }

    /// The cells at `rows`, with their nodes read from `connectivity`.
    pub fn slice(&self, rows: &[usize], connectivity: &[i32]) -> OutBlock {
        OutBlock {
            entity_ids: rows.iter().map(|&r| self.id(r)).collect(),
            property_ids: if self.has_prop {
                rows.iter().map(|&r| self.property(r)).collect()
            } else {
                Vec::new()
            },
            connectivity: slice_rows(connectivity, rows, self.stride, 0),
        }
    }
}

#[derive(Default)]
pub struct OutBlock {
    pub entity_ids: Vec<i32>,
    pub property_ids: Vec<i32>,
    pub connectivity: Vec<i32>,
}

/// Member ids of one SubModelPart.
#[derive(Default)]
pub struct PartIds {
    pub node_ids: Vec<i32>,
    pub element_ids: Vec<i32>,
    pub condition_ids: Vec<i32>,
    pub geometry_ids: Vec<i32>,
    pub constraint_ids: Vec<i32>,
}

pub const NODAL: u8 = 0;
pub const ELEMENTAL: u8 = 1;

pub struct SourceField {
    /// 0 Nodal, 1 Elemental, 2 Conditional.
    pub kind: u8,
    pub components: usize,
    pub ids: Vec<i32>,
    pub values: Vec<f64>,
    pub fixed: Option<Vec<u8>>,
}

#[derive(Default)]
pub struct OutField {
    pub ids: Vec<i32>,
    pub values: Vec<f64>,
    pub fixed: Option<Vec<u8>>,
}

impl SourceField {
    pub fn slice(&self, rows: &[usize]) -> OutField {
        OutField {
            ids: slice_rows(&self.ids, rows, 1, 0),
            values: slice_rows(&self.values, rows, self.components, 0.0),
            fixed: self.fixed.as_ref().map(|fixed| slice_rows(fixed, rows, 1, 0)),
        }
    }

    /// Positions of the records whose id passes `keep`.
    pub fn rows(&self, mut keep: impl FnMut(i32) -> bool) -> Vec<usize> {
        let ids = self.ids.iter().enumerate();
        ids.filter(|&(_, &id)| keep(id)).map(|(i, _)| i).collect()
    }

    /// One record per distinct `rep(id)`, in first-seen order. The record of the
    /// representative itself wins over those merged into it; an id without a
    /// representative is written as 0.
    pub fn merge_onto(&self, mut rep: impl FnMut(i32) -> Option<i32>) -> OutField {
        let mut slots: crate::fxhash::FxHashMap<Option<i32>, usize> = Default::default();
        let mut ids: Vec<i32> = Vec::new();
        let mut rows: Vec<usize> = Vec::new();
        for (row, &id) in self.ids.iter().enumerate() {
            let to = rep(id);
            match slots.entry(to) {
                std::collections::hash_map::Entry::Vacant(slot) => {
                    slot.insert(rows.len());
                    ids.push(to.unwrap_or(0));
                    rows.push(row);
                }
                std::collections::hash_map::Entry::Occupied(slot) => {
                    if to == Some(id) {
                        rows[*slot.get()] = row;
                    }
                }
            }
        }
        OutField { ids, ..self.slice(&rows) }
    }
}

/// `width` values per row, `missing` where the source ends early.
pub fn slice_rows<T: Copy>(from: &[T], rows: &[usize], width: usize, missing: T) -> Vec<T> {
    if width == 1 {
        return rows.iter().map(|&row| from.get(row).copied().unwrap_or(missing)).collect();
    }
    let mut out = Vec::with_capacity(rows.len().saturating_mul(width));
    for &row in rows {
        let base = row.saturating_mul(width);
        match from.get(base..base.saturating_add(width)) {
            Some(values) => out.extend_from_slice(values),
            None => out.extend((0..width).map(|k| from.get(base + k).copied().unwrap_or(missing))),
        }
    }
    out
}

/// Which nodes pass a test, looked up by node id.
pub struct NodeFlags {
    pub index: NodeIndex,
    pub flags: Vec<bool>,
}

impl NodeFlags {
    #[inline]
    pub fn get(&self, id: i32) -> bool {
        self.index
            .get(id)
            .is_some_and(|row| self.flags.get(row as usize).copied().unwrap_or(false))
    }
}

pub fn value_to_i64(v: &Value) -> Option<i64> {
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

/// A JSON array as three numbers; what is missing comes from `default`.
pub fn json_vec3(v: &Value, default: [f64; 3]) -> [f64; 3] {
    let Some(values) = v.as_array() else {
        return default;
    };
    [0, 1, 2].map(|i| values.get(i).and_then(Value::as_f64).unwrap_or(default[i]))
}

pub fn value_to_i32(v: &Value) -> Option<i32> {
    value_to_i64(v).and_then(|id| i32::try_from(id).ok())
}

pub fn parse_constraints(json: &str) -> Vec<Value> {
    match serde_json::from_str(json) {
        Ok(Value::Array(blocks)) => blocks,
        _ => Vec::new(),
    }
}

/// Edit every readable row in place, dropping those for which `edit` is false.
/// Rows kept verbatim ("raw") are left alone, and a block without rows goes.
pub fn edit_constraints(
    blocks: Vec<Value>,
    mut edit: impl FnMut(&mut Value) -> bool,
) -> Option<Vec<Value>> {
    let mut out = blocks;
    out.retain_mut(|block| {
        let Some(rows) = block.get_mut("rows").and_then(Value::as_array_mut) else {
            return false;
        };
        rows.retain_mut(|row| row.get("kind").and_then(Value::as_str) == Some("raw") || edit(row));
        !rows.is_empty()
    });
    if out.is_empty() { None } else { Some(out) }
}

/// The slave and master node ids of a row. One that is not an `i32` reads as
/// `i32::MIN`, which names no node.
pub fn row_node_ids(row: &Value) -> impl Iterator<Item = i32> + '_ {
    ["slaveIds", "masterIds"]
        .into_iter()
        .filter_map(|key| row.get(key).and_then(Value::as_array))
        .flatten()
        .map(|v| value_to_i32(v).unwrap_or(i32::MIN))
}

/// Map a row's slave and master ids; `None` when one of them has no image.
pub fn map_row_nodes(row: &mut Value, mut to: impl FnMut(&Value) -> Option<Value>) -> Option<()> {
    let mut mapped = [Vec::new(), Vec::new()];
    for (out, key) in mapped.iter_mut().zip(["slaveIds", "masterIds"]) {
        if let Some(ids) = row.get(key).and_then(Value::as_array) {
            *out = ids.iter().map(&mut to).collect::<Option<_>>()?;
        }
    }
    let [slaves, masters] = mapped;
    row["slaveIds"] = Value::Array(slaves);
    row["masterIds"] = Value::Array(masters);
    Some(())
}

/// Whether a slave node of the row is also one of its masters.
pub fn is_self_referential(row: &Value) -> bool {
    let ids = |key: &str| {
        let ids = row.get(key).and_then(Value::as_array);
        ids.into_iter().flatten().filter_map(value_to_i64)
    };
    let slaves: FxHashSet<i64> = ids("slaveIds").collect();
    ids("masterIds").any(|id| slaves.contains(&id))
}

/// Ids of the linear constraint rows, in order.
pub fn defined_constraint_ids(blocks: &[Value]) -> Vec<i64> {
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

pub fn survivor_geometry(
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

/// The model an editing kernel reads, and the one it returns.
#[derive(Default)]
pub struct MeshEdit {
    pub node_count: usize,
    pub node_ids: Vec<i32>,
    pub coords: Vec<f32>,
    pub has_constraints: bool,
    pub constraints_json: String,
    pub blocks: Vec<SourceBlock>,
    pub parts: Vec<PartIds>,
    pub fields: Vec<SourceField>,
    finished: bool,
    pub report_json: String,
    pub out_node_ids: Vec<i32>,
    pub out_coords: Vec<f32>,
    pub out_blocks: Vec<OutBlock>,
    pub out_fields: Vec<OutField>,
    pub out_parts: Vec<PartIds>,
    pub out_constraints_json: String,
    pub has_constraints_out: bool,
}

/// What dropping the unused nodes did.
pub struct Orphans {
    /// Every node is used, so the nodes and nodal fields are left alone.
    pub none: bool,
    pub removed: i64,
    pub bounds: Value,
}

impl MeshEdit {
    /// The edit and its parsed options.
    pub fn new(
        meta_json: &str,
        node_ids: Vec<i32>,
        coords: Vec<f32>,
    ) -> Result<(MeshEdit, Value), JsValue> {
        let meta: Value =
            serde_json::from_str(meta_json).map_err(|e| JsValue::from_str(&e.to_string()))?;
        let edit = MeshEdit {
            node_count: meta["nodeCount"].as_u64().unwrap_or(node_ids.len() as u64) as usize,
            has_constraints: meta["hasConstraints"].as_bool().unwrap_or(false),
            node_ids,
            coords,
            constraints_json: "[]".to_string(),
            report_json: "{}".to_string(),
            out_constraints_json: "null".to_string(),
            ..Default::default()
        };
        Ok((edit, meta))
    }

    /// True the first time only.
    pub fn start(&mut self) -> bool {
        !std::mem::replace(&mut self.finished, true)
    }

    pub fn constraints(&self) -> Option<Vec<Value>> {
        self.has_constraints.then(|| parse_constraints(&self.constraints_json))
    }

    pub fn set_out_constraints(&mut self, blocks: &Option<Vec<Value>>) {
        self.has_constraints_out = blocks.is_some();
        self.out_constraints_json =
            serde_json::to_string(blocks).unwrap_or_else(|_| "null".to_string());
    }

    pub fn empty_used_set(&self) -> IdSet {
        IdSet::from_node_ids(&self.node_ids, self.node_count)
    }

    /// An empty set sized for the entity ids of each kind.
    pub fn empty_entity_sets(&self) -> [IdSet; 3] {
        let mut ranges = [(i64::MAX, i64::MIN, 0usize); 3];
        for block in &self.blocks {
            let range = &mut ranges[block.set_index()];
            for &id in &block.entity_ids {
                range.0 = range.0.min(id as i64);
                range.1 = range.1.max(id as i64);
            }
            range.2 += block.entity_ids.len();
        }
        ranges.map(|(min, max, hint)| IdSet::from_range(min, max, hint))
    }

    /// Remove the nodes outside `used`, with their nodal field records.
    pub fn drop_orphans(&mut self, used: &IdSet) -> Orphans {
        if used.len() >= self.node_count {
            return Orphans { none: true, removed: 0, bounds: Value::Null };
        }
        let (ids, coords, min, max) =
            survivor_geometry(&self.node_ids, &self.coords, self.node_count, used);
        let removed = self.node_count as i64 - ids.len() as i64;
        self.out_node_ids = ids;
        self.out_coords = coords;
        self.out_fields.resize_with(self.fields.len(), OutField::default);
        for (out, field) in self.out_fields.iter_mut().zip(&self.fields) {
            if field.kind == NODAL {
                *out = field.slice(&field.rows(|id| used.contains(id)));
            }
        }
        Orphans { none: false, removed, bounds: json!({ "min": min, "max": max }) }
    }

    /// Keep the cells whose id is in the set of their kind; cells left per block.
    pub fn slice_blocks(&mut self, keep: &[IdSet; 3]) -> Vec<usize> {
        self.out_blocks = Vec::with_capacity(self.blocks.len());
        let mut counts = Vec::with_capacity(self.blocks.len());
        for block in &self.blocks {
            let keep = &keep[block.set_index()];
            let rows: Vec<usize> = (0..block.count).filter(|&c| keep.contains(block.id(c))).collect();
            counts.push(rows.len());
            self.out_blocks.push(block.slice(&rows, &block.connectivity));
        }
        counts
    }

    /// Everything that follows from a choice of cells and nodes: constraints,
    /// SubModelParts, orphan nodes and fields. `inside` limits the nodes that
    /// constraints and parts may still name; without it that is `used`, the
    /// nodes of the kept cells. Returns the report entries common to both.
    pub fn keep_cells(
        &mut self,
        keep: &[IdSet; 3],
        mut used: IdSet,
        inside: Option<&NodeFlags>,
    ) -> Value {
        let mut dropped_constraints = 0i64;
        let constraints = self.constraints().and_then(|blocks| {
            edit_constraints(blocks, |row| {
                let ok = row_node_ids(row).all(|id| match inside {
                    Some(flags) => flags.get(id),
                    None => used.contains(id),
                });
                dropped_constraints += !ok as i64;
                ok
            })
        });
        self.set_out_constraints(&constraints);
        let constraint_ids: FxHashSet<i64> =
            defined_constraint_ids(constraints.as_deref().unwrap_or_default()).into_iter().collect();
        if let Some(flags) = inside {
            for row in linear_rows(constraints.as_deref().unwrap_or_default()) {
                row_node_ids(row).filter(|&id| id != i32::MIN).for_each(|id| used.insert(id));
            }
            for part in &self.parts {
                part.node_ids.iter().filter(|&&id| flags.get(id)).for_each(|&id| used.insert(id));
            }
        }
        let only = |ids: &[i32], keep: &IdSet| -> Vec<i32> {
            ids.iter().copied().filter(|&id| keep.contains(id)).collect()
        };
        self.out_parts = self
            .parts
            .iter()
            .map(|part| PartIds {
                node_ids: match inside {
                    Some(flags) => part.node_ids.iter().copied().filter(|&id| flags.get(id)).collect(),
                    None => only(&part.node_ids, &used),
                },
                element_ids: only(&part.element_ids, &keep[0]),
                condition_ids: only(&part.condition_ids, &keep[1]),
                geometry_ids: only(&part.geometry_ids, &keep[2]),
                constraint_ids: if self.has_constraints {
                    let ids = part.constraint_ids.iter().copied();
                    ids.filter(|&id| constraint_ids.contains(&(id as i64))).collect()
                } else {
                    part.constraint_ids.clone()
                },
            })
            .collect();

        let orphans = self.drop_orphans(&used);
        self.out_fields.resize_with(self.fields.len(), OutField::default);
        let mut field_alive = Vec::with_capacity(self.fields.len());
        for (out, field) in self.out_fields.iter_mut().zip(&self.fields) {
            if field.kind != NODAL {
                let keep = &keep[if field.kind == ELEMENTAL { 0 } else { 1 }];
                *out = field.slice(&field.rows(|id| keep.contains(id)));
            }
            field_alive.push(field.kind == NODAL || !out.ids.is_empty());
        }
        json!({
            "droppedConstraints": dropped_constraints,
            "removedNodes": orphans.removed,
            "orphanEarly": orphans.none,
            "bounds": orphans.bounds,
            "fieldAlive": field_alive,
            "hasConstraintsOut": self.has_constraints_out,
        })
    }
}

/// The readable rows of every constraint block.
fn linear_rows(blocks: &[Value]) -> impl Iterator<Item = &Value> {
    blocks
        .iter()
        .filter_map(|block| block.get("rows").and_then(Value::as_array))
        .flatten()
        .filter(|row| row.get("kind").and_then(Value::as_str) == Some("linear"))
}

/// What TypeScript says about a cell block: `kind` 0 Elements, 1 Conditions, 2 Geometries.
#[derive(Clone)]
pub struct CellBlock {
    pub kind: usize,
    pub name: String,
    pub vtk_cell_type: Option<i32>,
    pub count: usize,
    pub stride: usize,
}

impl CellBlock {
    pub fn parse_all(blocks: &Value) -> Vec<CellBlock> {
        let size = |v: &Value| v.as_u64().unwrap_or(0) as usize;
        let blocks = blocks.as_array().into_iter().flatten();
        blocks
            .map(|b| CellBlock {
                kind: size(&b["kind"]),
                name: b["name"].as_str().unwrap_or("").to_string(),
                vtk_cell_type: b["vtkCellType"].as_i64().map(|v| v as i32),
                count: size(&b["count"]),
                stride: size(&b["stride"]),
            })
            .collect()
    }
}

/// A SubModelPart's own entities and the positions of its children.
#[derive(Default)]
pub struct EntityPart {
    pub path: String,
    pub elements: Vec<i32>,
    pub conditions: Vec<i32>,
    pub children: Vec<usize>,
}

impl EntityPart {
    pub fn parse_all(meta: &Value) -> Vec<EntityPart> {
        let Some(list) = meta.as_array() else {
            return Vec::new();
        };
        let path = |p: &Value| p["path"].as_str().unwrap_or("").to_string();
        let mut parts: Vec<EntityPart> =
            list.iter().map(|p| EntityPart { path: path(p), ..Default::default() }).collect();
        for (i, p) in list.iter().enumerate() {
            let parent = p["parent"].as_i64().and_then(|v| usize::try_from(v).ok());
            if let Some(parent) = parent.and_then(|v| parts.get_mut(v)) {
                parent.children.push(i);
            }
        }
        parts
    }
}

/// Records the mean corner position of each cell of a block by entity id.
pub fn add_centroids(
    centroids: &mut FxHashMap<i32, [f64; 3]>,
    nodes: &Nodes,
    count: usize,
    stride: usize,
    entity_ids: &[i32],
    connectivity: &[i32],
) {
    for (id, cell) in entity_ids.iter().take(count).zip(connectivity.chunks(stride.max(1))) {
        if let Some(p) = nodes.mean(cell) {
            centroids.insert(*id, p);
        }
    }
}

/// The axis, origin and optional reference direction of a cylindrical frame.
pub fn cylinder(v: &Value) -> Cylinder {
    Cylinder {
        axis: json_vec3(&v["axis"], [0.0, 0.0, 1.0]),
        origin: json_vec3(&v["origin"], [0.0; 3]),
        reference: (!v["reference"].is_null()).then(|| json_vec3(&v["reference"], [1.0, 0.0, 0.0])),
    }
}

/// The tensor layout of a field, as the TypeScript callers describe it.
#[derive(Clone)]
pub struct TensorField {
    layout: TensorLayout,
    /// 9 or 4 when the named layout needs exactly that many components.
    exactly: Option<usize>,
    name: String,
    components: usize,
}

impl TensorField {
    pub fn parse(meta: &Value, components: usize) -> TensorField {
        let index = |k: usize| meta["indices"][k].as_i64().unwrap_or(-1) as i32;
        TensorField {
            layout: TensorLayout {
                indices: [0, 1, 2, 3, 4, 5].map(index),
                shear_factor: meta["shear"].as_f64().unwrap_or(1.0),
            },
            exactly: match meta["layoutKind"].as_u64() {
                Some(1) => Some(9),
                Some(2) => Some(4),
                _ => None,
            },
            name: meta["layoutName"].as_str().unwrap_or("").to_string(),
            components,
        }
    }

    /// Why this field cannot hold the layout, if it cannot.
    pub fn problem(&self) -> Option<String> {
        let c = self.components;
        if let Some(n) = self.exactly {
            return (c != n).then(|| {
                format!("Tensor layout {} needs a {n}-component field; this field has {c}.", self.name)
            });
        }
        let outside = self.layout.indices.iter().find(|&&i| i >= 0 && i as usize >= c)?;
        Some(format!("Tensor component index {outside} is outside this {c}-component field."))
    }

    /// The tensor of a field row, or `None` when it has a gap.
    #[inline]
    pub fn row(&self, values: &[f64], row: usize) -> Option<Tensor> {
        let start = row * self.components;
        self.layout.read(values.get(start..).unwrap_or_default())
    }
}

/// Parses a constructor's JSON argument.
pub fn parse_json(text: &str) -> Result<Value, JsValue> {
    serde_json::from_str(text).map_err(|e| JsValue::from_str(&e.to_string()))
}

/// Typed-array getters over `Vec` fields: `getters!(Class { jsName: Float64Array = field })`.
macro_rules! getters {
    ($ty:ident { $($name:ident: $array:ident = $($field:ident).+),+ $(,)? }) => {
        #[wasm_bindgen]
        #[allow(non_snake_case)]
        impl $ty {
            $(pub fn $name(&self) -> js_sys::$array {
                js_sys::$array::from(self.$($field).+.as_slice())
            })+
        }
    };
}

/// Element `index` of `$list` as a typed array, empty when there is none.
macro_rules! js_at {
    ($array:ident, $list:expr, $index:expr, |$item:ident| $slice:expr) => {
        js_sys::$array::from($list.get($index).map_or(&[][..], |$item| &$slice[..]))
    };
}

/// wasm-bindgen methods shared by several classes: `edit_api!(Class.edit: result nodes)`
/// where `edit` is the class's `MeshEdit`, or `edit_api!(Class: result)` when the
/// class holds the named fields itself.
macro_rules! edit_api {
    ($ty:ident $(.$at:ident)*: $first:ident $($rest:ident)*) => {
        $crate::mesh_edit::edit_api!(@$first $ty $($at)*);
        $crate::mesh_edit::edit_api!($ty $(.$at)*: $($rest)*);
    };
    ($ty:ident $(.$at:ident)*:) => {};

    (@result $ty:ident $($at:ident)*) => {
        #[wasm_bindgen]
        impl $ty {
            #[wasm_bindgen(js_name = resultJson)]
            pub fn result_json(&self) -> String {
                self$(.$at)*.report_json.clone()
            }
        }
    };
    (@error $ty:ident $($at:ident)*) => {
        #[wasm_bindgen]
        impl $ty {
            #[wasm_bindgen(js_name = errorMessage)]
            pub fn error_message(&self) -> String {
                self$(.$at)*.error_message.clone().unwrap_or_default()
            }
        }
    };
    (@nodes $ty:ident $($at:ident)*) => {
        #[wasm_bindgen]
        impl $ty {
            #[wasm_bindgen(js_name = nodeIds)]
            pub fn node_ids(&self) -> js_sys::Int32Array {
                js_sys::Int32Array::from(self$(.$at)*.out_node_ids.as_slice())
            }

            #[wasm_bindgen(js_name = coords)]
            pub fn coords(&self) -> js_sys::Float32Array {
                js_sys::Float32Array::from(self$(.$at)*.out_coords.as_slice())
            }
        }
    };
    (@constraints $ty:ident $($at:ident)*) => {
        #[wasm_bindgen]
        impl $ty {
            #[wasm_bindgen(js_name = setConstraints)]
            pub fn set_constraints(&mut self, json: String) {
                self$(.$at)*.constraints_json = json;
            }

            #[wasm_bindgen(js_name = constraintsJson)]
            pub fn constraints_json(&self) -> String {
                self$(.$at)*.out_constraints_json.clone()
            }
        }
    };
    (@add_block $ty:ident $($at:ident)*) => {
        #[wasm_bindgen]
        impl $ty {
            #[wasm_bindgen(js_name = addBlock)]
            pub fn add_block(
                &mut self,
                kind: String,
                name: String,
                vtk_type: i32,
                count: usize,
                stride: usize,
                entity_ids: Vec<i32>,
                connectivity: Vec<i32>,
                has_property_ids: bool,
                property_ids: Vec<i32>,
            ) {
                self$(.$at)*.blocks.push($crate::mesh_edit::SourceBlock {
                    kind,
                    name,
                    vtk_type: (vtk_type >= 0).then_some(vtk_type),
                    count,
                    stride,
                    entity_ids,
                    connectivity,
                    has_prop: has_property_ids,
                    property_ids,
                });
            }
        }
    };
    (@add_part $ty:ident $($at:ident)*) => {
        #[wasm_bindgen]
        impl $ty {
            #[wasm_bindgen(js_name = addPart)]
            pub fn add_part(
                &mut self,
                node_ids: Vec<i32>,
                element_ids: Vec<i32>,
                condition_ids: Vec<i32>,
                geometry_ids: Vec<i32>,
                constraint_ids: Vec<i32>,
            ) {
                self$(.$at)*.parts.push($crate::mesh_edit::PartIds {
                    node_ids,
                    element_ids,
                    condition_ids,
                    geometry_ids,
                    constraint_ids,
                });
            }
        }
    };
    (@add_part_nodes $ty:ident $($at:ident)*) => {
        #[wasm_bindgen]
        impl $ty {
            #[wasm_bindgen(js_name = addPart)]
            pub fn add_part(&mut self, node_ids: Vec<i32>) {
                let part = $crate::mesh_edit::PartIds { node_ids, ..Default::default() };
                self$(.$at)*.parts.push(part);
            }
        }
    };
    (@add_field $ty:ident $($at:ident)*) => {
        #[wasm_bindgen]
        impl $ty {
            #[wasm_bindgen(js_name = addField)]
            pub fn add_field(
                &mut self,
                kind: u8,
                components: usize,
                ids: Vec<i32>,
                values: Vec<f64>,
                has_fixed: bool,
                fixed: Vec<u8>,
            ) {
                let fixed = has_fixed.then_some(fixed);
                let field = $crate::mesh_edit::SourceField { kind, components, ids, values, fixed };
                self$(.$at)*.fields.push(field);
            }
        }
    };
    (@add_nodal_field $ty:ident $($at:ident)*) => {
        #[wasm_bindgen]
        impl $ty {
            #[wasm_bindgen(js_name = addField)]
            pub fn add_field(
                &mut self,
                components: usize,
                ids: Vec<i32>,
                values: Vec<f64>,
                has_fixed: bool,
                fixed: Vec<u8>,
            ) {
                let kind = $crate::mesh_edit::NODAL;
                let fixed = has_fixed.then_some(fixed);
                let field = $crate::mesh_edit::SourceField { kind, components, ids, values, fixed };
                self$(.$at)*.fields.push(field);
            }
        }
    };
    (@block_connectivity $ty:ident $($at:ident)*) => {
        #[wasm_bindgen]
        impl $ty {
            #[wasm_bindgen(js_name = blockConnectivity)]
            pub fn block_connectivity(&self, index: usize) -> js_sys::Int32Array {
                $crate::mesh_edit::js_at!(Int32Array, self$(.$at)*.out_blocks, index, |b| b.connectivity)
            }
        }
    };
    (@block_entity_ids $ty:ident $($at:ident)*) => {
        #[wasm_bindgen]
        impl $ty {
            #[wasm_bindgen(js_name = blockEntityIds)]
            pub fn block_entity_ids(&self, index: usize) -> js_sys::Int32Array {
                $crate::mesh_edit::js_at!(Int32Array, self$(.$at)*.out_blocks, index, |b| b.entity_ids)
            }
        }
    };
    (@block_property_ids $ty:ident $($at:ident)*) => {
        #[wasm_bindgen]
        impl $ty {
            #[wasm_bindgen(js_name = blockPropertyIds)]
            pub fn block_property_ids(&self, index: usize) -> js_sys::Int32Array {
                $crate::mesh_edit::js_at!(Int32Array, self$(.$at)*.out_blocks, index, |b| b.property_ids)
            }
        }
    };
    (@fields $ty:ident $($at:ident)*) => {
        #[wasm_bindgen]
        impl $ty {
            #[wasm_bindgen(js_name = fieldIds)]
            pub fn field_ids(&self, index: usize) -> js_sys::Int32Array {
                $crate::mesh_edit::js_at!(Int32Array, self$(.$at)*.out_fields, index, |f| f.ids)
            }

            #[wasm_bindgen(js_name = fieldValues)]
            pub fn field_values(&self, index: usize) -> js_sys::Float64Array {
                $crate::mesh_edit::js_at!(Float64Array, self$(.$at)*.out_fields, index, |f| f.values)
            }
        }
    };
    (@fixed $ty:ident $($at:ident)*) => {
        #[wasm_bindgen]
        impl $ty {
            #[wasm_bindgen(js_name = fieldFixed)]
            pub fn field_fixed(&self, index: usize) -> js_sys::Uint8Array {
                let fixed = self$(.$at)*.out_fields.get(index).and_then(|f| f.fixed.as_deref());
                js_sys::Uint8Array::from(fixed.unwrap_or_default())
            }
        }
    };
    (@part_nodes $ty:ident $($at:ident)*) => {
        #[wasm_bindgen]
        impl $ty {
            #[wasm_bindgen(js_name = partNodeIds)]
            pub fn part_node_ids(&self, index: usize) -> js_sys::Int32Array {
                $crate::mesh_edit::js_at!(Int32Array, self$(.$at)*.out_parts, index, |p| p.node_ids)
            }
        }
    };
    (@part_entities $ty:ident $($at:ident)*) => {
        #[wasm_bindgen]
        impl $ty {
            #[wasm_bindgen(js_name = partElementIds)]
            pub fn part_element_ids(&self, index: usize) -> js_sys::Int32Array {
                $crate::mesh_edit::js_at!(Int32Array, self$(.$at)*.out_parts, index, |p| p.element_ids)
            }

            #[wasm_bindgen(js_name = partConditionIds)]
            pub fn part_condition_ids(&self, index: usize) -> js_sys::Int32Array {
                $crate::mesh_edit::js_at!(Int32Array, self$(.$at)*.out_parts, index, |p| p.condition_ids)
            }

            #[wasm_bindgen(js_name = partGeometryIds)]
            pub fn part_geometry_ids(&self, index: usize) -> js_sys::Int32Array {
                $crate::mesh_edit::js_at!(Int32Array, self$(.$at)*.out_parts, index, |p| p.geometry_ids)
            }
        }
    };
    (@part_constraints $ty:ident $($at:ident)*) => {
        #[wasm_bindgen]
        impl $ty {
            #[wasm_bindgen(js_name = partConstraintIds)]
            pub fn part_constraint_ids(&self, index: usize) -> js_sys::Int32Array {
                $crate::mesh_edit::js_at!(Int32Array, self$(.$at)*.out_parts, index, |p| p.constraint_ids)
            }
        }
    };
}
pub(crate) use {edit_api, getters, js_at};

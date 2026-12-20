//! Coincident-node welding (`mergeNodes`): tolerance-grid grouping, the
//! representative map and the full model rewiring (`applyNodeMergeMap`) in
//! one pass, mirroring `src/parser/mergeNodes.ts` exactly (roadmap item 87
//! follow-up).

use crate::fxhash::{FxHashMap, FxHashSet, NodeIndex};
use serde_json::{json, Value};
use std::hash::{Hash, Hasher};
use wasm_bindgen::prelude::*;

#[derive(Clone, Copy, PartialEq, Eq)]
struct GridKey(u64, u64, u64);

/// Finalize the three coordinate keys before handing them to the Fx hasher.
/// Rounding integer-valued doubles leaves long zero runs in the low bits of
/// their bit patterns, which made raw FxHash cluster badly in the table.
impl Hash for GridKey {
    fn hash<H: Hasher>(&self, state: &mut H) {
        fn mix(mut x: u64) -> u64 {
            x ^= x >> 30;
            x = x.wrapping_mul(0xbf58_476d_1ce4_e5b9);
            x ^= x >> 27;
            x = x.wrapping_mul(0x94d0_49bb_1331_11eb);
            x ^ (x >> 31)
        }
        let h = mix(self.0) ^ mix(self.1).rotate_left(21) ^ mix(self.2).rotate_left(42);
        state.write_u64(mix(h));
    }
}

/// `Math.round(x)` as seen through the JS string key: integer-valued Numbers
/// are uniquely identified by their canonical bits (`-0` and `0` both stringify
/// as `"0"`, every NaN as `"NaN"`), so no string formatting is needed.
fn round_key(x: f64) -> u64 {
    let r = if !x.is_finite() || x == 0.0 {
        x
    } else {
        let f = x.floor();
        let frac = x - f;
        if frac < 0.5 {
            f
        } else {
            f + 1.0
        }
    };
    if r.is_nan() {
        f64::NAN.to_bits()
    } else if r == 0.0 {
        0
    } else {
        r.to_bits()
    }
}

fn grid_key(x: f32, y: f32, z: f32, tol: f64) -> GridKey {
    GridKey(
        round_key(x as f64 / tol),
        round_key(y as f64 / tol),
        round_key(z as f64 / tol),
    )
}

const ABSENT: i32 = 0; // paired with the `present` check below via Option-like encoding

// Dense table entries use an explicit presence bitmap: node ids span the full
// i32 range in principle, so no sentinel value can stand in for "absent".
struct DenseRep {
    min: i64,
    targets: Vec<i32>,
    present: Vec<u8>,
}

enum Table {
    Dense(DenseRep),
    Sparse(FxHashMap<i32, i32>),
}

impl Table {
    fn new(node_count: usize, node_ids: &[i32]) -> Self {
        let mut min = i64::MAX;
        let mut max = i64::MIN;
        for i in 0..node_count {
            let id = node_ids.get(i).copied().unwrap_or(0);
            if (id as i64) < min {
                min = id as i64;
            }
            if (id as i64) > max {
                max = id as i64;
            }
        }
        if node_count == 0 {
            return Table::Dense(DenseRep {
                min: 0,
                targets: Vec::new(),
                present: Vec::new(),
            });
        }
        let span = max - min + 1;
        if span > 0 && span as u64 <= (node_count as u64).saturating_mul(2).saturating_add(16) {
            let len = span as usize;
            Table::Dense(DenseRep {
                min,
                targets: vec![ABSENT; len],
                present: vec![0; len],
            })
        } else {
            Table::Sparse(FxHashMap::with_capacity_and_hasher(
                node_count,
                Default::default(),
            ))
        }
    }

    #[inline]
    fn set(&mut self, id: i32, target: i32) {
        match self {
            Table::Dense(d) => {
                let rel = id as i64 - d.min;
                if rel >= 0 && (rel as usize) < d.targets.len() {
                    let idx = rel as usize;
                    d.targets[idx] = target;
                    d.present[idx] = 1;
                }
            }
            Table::Sparse(map) => {
                map.insert(id, target);
            }
        }
    }

    /// Pre-resolves every stored key so later lookups are one probe.
    fn finalize(&mut self) {
        match self {
            Table::Dense(d) => {
                let old_targets = std::mem::take(&mut d.targets);
                let old_present = std::mem::take(&mut d.present);
                let mut resolved = vec![ABSENT; old_targets.len()];
                let mut present = vec![0u8; old_targets.len()];
                for i in 0..old_targets.len() {
                    if old_present[i] == 0 {
                        continue;
                    }
                    // Resolve against the old table snapshot.
                    let mut cur = old_targets[i];
                    loop {
                        let rel = cur as i64 - d.min;
                        if rel < 0
                            || (rel as usize) >= old_targets.len()
                            || old_present[rel as usize] == 0
                        {
                            break;
                        }
                        let next = old_targets[rel as usize];
                        if next == cur {
                            resolved[i] = cur;
                            present[i] = 1;
                            break;
                        }
                        cur = next;
                    }
                }
                d.targets = resolved;
                d.present = present;
            }
            Table::Sparse(map) => {
                let old = std::mem::take(map);
                let mut resolved = FxHashMap::with_capacity_and_hasher(old.len(), Default::default());
                for (&id, _) in old.iter() {
                    // resolve against old map
                    let mut cur = match old.get(&id).copied() {
                        Some(v) => v,
                        None => continue,
                    };
                    loop {
                        match old.get(&cur).copied() {
                            Some(next) if next != cur => cur = next,
                            Some(_) => {
                                resolved.insert(id, cur);
                                break;
                            }
                            None => break,
                        }
                    }
                }
                *map = resolved;
            }
        }
    }

    #[inline]
    fn get(&self, id: i32) -> Option<i32> {
        match self {
            Table::Dense(d) => {
                let rel = id as i64 - d.min;
                if rel < 0 || rel as usize >= d.targets.len() {
                    return None;
                }
                let idx = rel as usize;
                if d.present[idx] == 0 {
                    None
                } else {
                    Some(d.targets[idx])
                }
            }
            Table::Sparse(map) => map.get(&id).copied(),
        }
    }

    fn count_unique_resolved(&self, ids: &[i32]) -> usize {
        match self {
            Table::Dense(d) => {
                let mut seen = vec![0u8; d.targets.len()];
                let mut seen_none = false;
                let mut count = 0usize;
                for &id in ids {
                    match self.get(id) {
                        Some(v) => {
                            let rel = v as i64 - d.min;
                            if rel >= 0 && (rel as usize) < seen.len() {
                                let idx = rel as usize;
                                if seen[idx] == 0 {
                                    seen[idx] = 1;
                                    count += 1;
                                }
                            } else {
                                // Resolved values are inserted node ids, so this
                                // is only reachable for malformed models; keep
                                // a safe fallback by not overcounting.
                                if !seen_none {
                                    seen_none = true;
                                    count += 1;
                                }
                            }
                        }
                        None => {
                            if !seen_none {
                                seen_none = true;
                                count += 1;
                            }
                        }
                    }
                }
                count
            }
            Table::Sparse(_) => {
                let mut set: FxHashSet<Option<i32>> = FxHashSet::default();
                for &id in ids {
                    set.insert(self.get(id));
                }
                set.len()
            }
        }
    }
}

struct Resolver {
    table: Table,
}

impl Resolver {
    fn from_table(mut table: Table) -> Self {
        table.finalize();
        Resolver { table }
    }

    #[inline]
    fn get(&self, id: i32) -> Option<i32> {
        self.table.get(id)
    }
}

struct SourceField {
    components: usize,
    ids: Vec<i32>,
    values: Vec<f64>,
    fixed: Option<Vec<u8>>,
}

struct OutField {
    ids: Vec<i32>,
    values: Vec<f64>,
    fixed: Option<Vec<u8>>,
}

#[wasm_bindgen]
pub struct WasmMergeNodes {
    node_count: usize,
    node_ids: Vec<i32>,
    coords: Vec<f32>,
    tolerance: f64,
    has_constraints: bool,
    constraints_json: String,
    block_connectivities: Vec<Vec<i32>>,
    parts: Vec<Vec<i32>>,
    fields: Vec<SourceField>,
    finished: bool,
    report_json: String,
    out_node_ids: Vec<i32>,
    out_coords: Vec<f32>,
    out_block_conns: Vec<Vec<i32>>,
    out_fields: Vec<OutField>,
    out_parts: Vec<Vec<i32>>,
    out_constraints_json: String,
}

#[wasm_bindgen]
impl WasmMergeNodes {
    #[wasm_bindgen(constructor)]
    pub fn new(
        meta_json: String,
        node_ids: &[i32],
        coords: &[f32],
    ) -> Result<WasmMergeNodes, JsValue> {
        let meta: Value =
            serde_json::from_str(&meta_json).map_err(|e| JsValue::from_str(&e.to_string()))?;
        let node_count = meta["nodeCount"]
            .as_u64()
            .unwrap_or(node_ids.len() as u64) as usize;
        let tolerance = meta["tolerance"].as_f64().unwrap_or(1e-6);
        let has_constraints = meta["hasConstraints"].as_bool().unwrap_or(false);
        Ok(WasmMergeNodes {
            node_count,
            node_ids: node_ids.to_vec(),
            coords: coords.to_vec(),
            tolerance,
            has_constraints,
            constraints_json: "[]".to_string(),
            block_connectivities: Vec::new(),
            parts: Vec::new(),
            fields: Vec::new(),
            finished: false,
            report_json: "{}".to_string(),
            out_node_ids: Vec::new(),
            out_coords: Vec::new(),
            out_block_conns: Vec::new(),
            out_fields: Vec::new(),
            out_parts: Vec::new(),
            out_constraints_json: "null".to_string(),
        })
    }

    #[wasm_bindgen(js_name = setConstraints)]
    pub fn set_constraints(&mut self, json: String) {
        self.constraints_json = json;
    }

    #[wasm_bindgen(js_name = addBlock)]
    pub fn add_block(&mut self, connectivity: &[i32]) {
        self.block_connectivities.push(connectivity.to_vec());
    }

    #[wasm_bindgen(js_name = addPart)]
    pub fn add_part(&mut self, node_ids: &[i32]) {
        self.parts.push(node_ids.to_vec());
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
        let tol = if self.tolerance > 0.0 {
            self.tolerance
        } else {
            1e-6
        };
        let node_limit = self.node_count.min(self.node_ids.len());
        let node_slice = &self.node_ids[..node_limit];

        // Tolerance-grid grouping, exactly as TS builds `groupRep` + `rep`.
        let mut group_rep: FxHashMap<GridKey, i32> =
            FxHashMap::with_capacity_and_hasher(self.node_count, Default::default());
        let mut rep_table = Table::new(self.node_count, &self.node_ids);
        for i in 0..self.node_count {
            let id = self.node_ids.get(i).copied().unwrap_or(0);
            let s = i.saturating_mul(3);
            let x = self.coords.get(s).copied().unwrap_or(f32::NAN);
            let y = self.coords.get(s + 1).copied().unwrap_or(f32::NAN);
            let z = self.coords.get(s + 2).copied().unwrap_or(f32::NAN);
            let key = grid_key(x, y, z, tol);
            match group_rep.get(&key).copied() {
                Some(existing) => {
                    let r = existing.min(id);
                    group_rep.insert(key, r);
                    rep_table.set(id, r);
                }
                None => {
                    group_rep.insert(key, id);
                    rep_table.set(id, id);
                }
            }
        }

        // `const merged = nodeCount - new Set([...nodeIds].map(resolve)).size;`
        let merged = self.node_count as i64 - rep_table.count_unique_resolved(&self.node_ids) as i64;
        if merged == 0 {
            self.report_json = json!({
                "merged": 0i64,
                "constraintsDropped": 0u64,
                "bounds": { "min": [0.0, 0.0, 0.0], "max": [0.0, 0.0, 0.0] },
            })
            .to_string();
            return;
        }

        let resolver = Resolver::from_table(rep_table);
        let survivor_index = NodeIndex::new(node_slice);

        // Survivors = representatives in original order.
        let mut survivors: Vec<i32> = Vec::with_capacity(node_limit);
        let mut is_survivor: FxHashSet<i32> = FxHashSet::default();
        for &id in node_slice.iter() {
            if resolver.get(id) == Some(id) && !is_survivor.contains(&id) {
                is_survivor.insert(id);
                survivors.push(id);
            }
        }
        let out_node_ids = survivors;
        let mut out_coords = Vec::with_capacity(out_node_ids.len() * 3);
        let mut min = [f64::INFINITY; 3];
        let mut max = [f64::NEG_INFINITY; 3];
        for &id in &out_node_ids {
            let row = survivor_index.get(id).map(|r| r as usize);
            for k in 0..3 {
                let v = row
                    .and_then(|r| self.coords.get(r * 3 + k).copied())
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
        let bounds_json = json!({ "min": min, "max": max });

        // Blocks: rewire every connectivity entry.
        let mut out_block_conns: Vec<Vec<i32>> = Vec::with_capacity(self.block_connectivities.len());
        for conn in &self.block_connectivities {
            let mut out = Vec::with_capacity(conn.len());
            for &id in conn {
                out.push(resolver.get(id).unwrap_or(0));
            }
            out_block_conns.push(out);
        }

        // SubModelPart node lists: remap then dedupe preserving first order.
        let mut out_parts: Vec<Vec<i32>> = Vec::with_capacity(self.parts.len());
        for ids in &self.parts {
            let mut seen: FxHashSet<Option<i32>> = FxHashSet::default();
            let mut out = Vec::new();
            for &id in ids {
                let r = resolver.get(id);
                if seen.insert(r) {
                    out.push(r.unwrap_or(0));
                }
            }
            out_parts.push(out);
        }

        // Nodal fields collapse onto representatives (representative record wins).
        let mut out_fields: Vec<OutField> = Vec::with_capacity(self.fields.len());
        for f in &self.fields {
            let comps = f.components;
            let mut chosen: FxHashMap<Option<i32>, usize> = FxHashMap::default();
            let mut order: Vec<Option<i32>> = Vec::new();
            let mut vals: Vec<f64> = Vec::new();
            let mut fixed_out: Vec<u8> = Vec::new();
            let has_fixed = f.fixed.is_some();
            for i in 0..f.ids.len() {
                let orig = f.ids[i];
                let r = resolver.get(orig);
                let fixed_val = f
                    .fixed
                    .as_ref()
                    .and_then(|fx| fx.get(i).copied())
                    .unwrap_or(0);
                if r == Some(orig) || !chosen.contains_key(&r) {
                    if let Some(&slot) = chosen.get(&r) {
                        for k in 0..comps {
                            vals[slot * comps + k] = f
                                .values
                                .get(i * comps + k)
                                .copied()
                                .unwrap_or(0.0);
                        }
                        if has_fixed {
                            fixed_out[slot] = fixed_val;
                        }
                    } else {
                        let slot = order.len();
                        chosen.insert(r, slot);
                        order.push(r);
                        for k in 0..comps {
                            vals.push(
                                f.values
                                    .get(i * comps + k)
                                    .copied()
                                    .unwrap_or(0.0),
                            );
                        }
                        if has_fixed {
                            fixed_out.push(fixed_val);
                        }
                    }
                }
            }
            let ids = order.into_iter().map(|r| r.unwrap_or(0)).collect();
            out_fields.push(OutField {
                ids,
                values: vals,
                fixed: if has_fixed { Some(fixed_out) } else { None },
            });
        }

        // Constraints: map every node id, drop rows with unmapped nodes, then
        // drop rows made self-referential (slave resolves to a master).
        let mut constraints_dropped = 0u64;
        let mut constraints_out_json = "null".to_string();
        if self.has_constraints {
            let (blocks_out, dropped) =
                map_constraints(&self.constraints_json, &resolver);
            constraints_dropped = dropped;
            if let Some(blocks) = blocks_out {
                constraints_out_json = serde_json::to_string(&Value::Array(blocks))
                    .unwrap_or_else(|_| "null".to_string());
            }
        }

        self.out_node_ids = out_node_ids;
        self.out_coords = out_coords;
        self.out_block_conns = out_block_conns;
        self.out_fields = out_fields;
        self.out_parts = out_parts;
        self.out_constraints_json = constraints_out_json;
        self.report_json = json!({
            "merged": merged,
            "constraintsDropped": constraints_dropped,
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
                .map(|v| v.as_slice())
                .unwrap_or(&[]),
        )
    }
}

fn value_to_i32(v: &Value) -> Option<i32> {
    if let Some(i) = v.as_i64() {
        return i32::try_from(i).ok();
    }
    if let Some(u) = v.as_u64() {
        return i32::try_from(u).ok();
    }
    if let Some(f) = v.as_f64() {
        if f.is_finite()
            && f.fract() == 0.0
            && f >= i32::MIN as f64
            && f <= i32::MAX as f64
        {
            return Some(f as i32);
        }
    }
    None
}

fn map_constraints(json_text: &str, resolver: &Resolver) -> (Option<Vec<Value>>, u64) {
    let parsed: Value = serde_json::from_str(json_text).unwrap_or(Value::Array(Vec::new()));
    let blocks = parsed.as_array().cloned().unwrap_or_default();
    let mut kept_blocks: Vec<Value> = Vec::new();
    let mut dropped = 0u64;
    for block in blocks {
        let mut rows_out: Vec<Value> = Vec::new();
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
                let mut out = Vec::new();
                if let Some(arr) = row.get(key).and_then(|v| v.as_array()) {
                    for v in arr {
                        let mapped = value_to_i32(v).and_then(|id| resolver.get(id));
                        match mapped {
                            Some(m) => out.push(json!(m)),
                            None => return None,
                        }
                    }
                }
                Some(out)
            };
            let slave_vals = match map_list("slaveIds") {
                Some(v) => v,
                None => continue,
            };
            let master_vals = match map_list("masterIds") {
                Some(v) => v,
                None => continue,
            };
            let slaves: FxHashSet<i32> = slave_vals
                .iter()
                .filter_map(value_to_i32)
                .collect();
            let degenerate = master_vals
                .iter()
                .filter_map(value_to_i32)
                .any(|m| slaves.contains(&m));
            if degenerate {
                dropped += 1;
                continue;
            }
            new_row["slaveIds"] = Value::Array(slave_vals);
            new_row["masterIds"] = Value::Array(master_vals);
            rows_out.push(new_row);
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

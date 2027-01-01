//! Coincident-node welding (`mergeNodes`): tolerance-grid grouping, the
//! representative map and the full model rewiring (`applyNodeMergeMap`) in
//! one pass, mirroring `src/parser/mergeNodes.ts` exactly (roadmap item 87
//! follow-up).

use crate::fxhash::{FxHashMap, FxHashSet, NodeIndex};
use crate::mesh_edit::{
    edit_api, edit_constraints, is_self_referential, map_row_nodes, value_to_i32, MeshEdit, OutBlock, PartIds,
};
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

#[wasm_bindgen]
pub struct WasmMergeNodes {
    edit: MeshEdit,
    tolerance: f64,
    block_connectivities: Vec<Vec<i32>>,
}

edit_api!(WasmMergeNodes.edit:
    add_part_nodes add_nodal_field constraints result nodes
    block_connectivity fields fixed part_nodes);

#[wasm_bindgen]
impl WasmMergeNodes {
    #[wasm_bindgen(constructor)]
    pub fn new(
        meta_json: String,
        node_ids: Vec<i32>,
        coords: Vec<f32>,
    ) -> Result<WasmMergeNodes, JsValue> {
        let (edit, meta) = MeshEdit::new(&meta_json, node_ids, coords)?;
        let tolerance = meta["tolerance"].as_f64().unwrap_or(1e-6);
        Ok(WasmMergeNodes { edit, tolerance, block_connectivities: Vec::new() })
    }

    #[wasm_bindgen(js_name = addBlock)]
    pub fn add_block(&mut self, connectivity: Vec<i32>) {
        self.block_connectivities.push(connectivity);
    }

    #[wasm_bindgen(js_name = finish)]
    pub fn finish(&mut self) {
        let edit = &mut self.edit;
        if !edit.start() {
            return;
        }
        let tol = if self.tolerance > 0.0 {
            self.tolerance
        } else {
            1e-6
        };
        let node_limit = edit.node_count.min(edit.node_ids.len());
        let node_slice = &edit.node_ids[..node_limit];

        // Tolerance-grid grouping, exactly as TS builds `groupRep` + `rep`.
        let mut group_rep: FxHashMap<GridKey, i32> =
            FxHashMap::with_capacity_and_hasher(edit.node_count, Default::default());
        let mut rep_table = Table::new(edit.node_count, &edit.node_ids);
        for i in 0..edit.node_count {
            let id = edit.node_ids.get(i).copied().unwrap_or(0);
            let s = i.saturating_mul(3);
            let x = edit.coords.get(s).copied().unwrap_or(f32::NAN);
            let y = edit.coords.get(s + 1).copied().unwrap_or(f32::NAN);
            let z = edit.coords.get(s + 2).copied().unwrap_or(f32::NAN);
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
        let merged = edit.node_count as i64 - rep_table.count_unique_resolved(&edit.node_ids) as i64;
        if merged == 0 {
            edit.report_json = json!({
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
                    .and_then(|r| edit.coords.get(r * 3 + k).copied())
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

        // Blocks: rewire every connectivity entry, in place.
        let rewired = std::mem::take(&mut self.block_connectivities).into_iter().map(|mut connectivity| {
            for id in &mut connectivity {
                *id = resolver.get(*id).unwrap_or(0);
            }
            OutBlock { connectivity, ..Default::default() }
        });
        edit.out_blocks = rewired.collect();

        // SubModelPart node lists: remap then dedupe preserving first order.
        let mut out_parts = Vec::with_capacity(edit.parts.len());
        for part in &edit.parts {
            let mut seen: FxHashSet<Option<i32>> = FxHashSet::default();
            let mut out = Vec::new();
            for &id in &part.node_ids {
                let r = resolver.get(id);
                if seen.insert(r) {
                    out.push(r.unwrap_or(0));
                }
            }
            out_parts.push(PartIds { node_ids: out, ..Default::default() });
        }

        // Nodal fields collapse onto representatives (representative record wins).
        edit.out_fields = edit.fields.iter().map(|f| f.merge_onto(|id| resolver.get(id))).collect();

        // Constraints: map every node id, drop rows with unmapped nodes, then
        // drop rows made self-referential (slave resolves to a master). Only the
        // latter are counted.
        let mut constraints_dropped = 0u64;
        let constraints = edit.constraints().and_then(|blocks| {
            edit_constraints(blocks, |row| {
                let to = |v: &Value| value_to_i32(v).and_then(|id| resolver.get(id)).map(Value::from);
                if map_row_nodes(row, to).is_none() {
                    return false;
                }
                let degenerate = is_self_referential(row);
                constraints_dropped += degenerate as u64;
                !degenerate
            })
        });
        edit.set_out_constraints(&constraints);

        edit.out_node_ids = out_node_ids;
        edit.out_coords = out_coords;
        edit.out_parts = out_parts;
        edit.report_json = json!({
            "merged": merged,
            "constraintsDropped": constraints_dropped,
            "bounds": bounds_json,
        })
        .to_string();
    }
}

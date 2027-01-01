//! Collapse degenerate tetrahedra/triangles below fraction * median by their
//! shortest edge, mirroring `collapseSlivers` in
//! `src/parser/collapseSlivers.ts` (roadmap item 87 follow-up), including the
//! model tail: dropping collapsed cells, slicing Elemental/Conditional fields,
//! rewiring blocks/parts/nodal fields/constraints under the merge map and
//! computing survivor coordinates/bounds. The host only reconstructs model
//! metadata around the returned bulk arrays.

use kkss_common::cells::decomposition::decomposition;
use kkss_common::jsmath::hypot3_scaled_nan as hypot3;
use kkss_common::vec3::{sub, dot, cross};
use crate::fxhash::{FxHashMap, FxHashSet, NodeIndex};
use crate::mesh_edit::{ELEMENTAL, MeshEdit, NODAL, OutBlock, OutField, PartIds, SourceBlock, defined_constraint_ids, edit_api, edit_constraints, getters, is_self_referential, map_row_nodes, value_to_i32};
use serde_json::{json, Value};
use wasm_bindgen::prelude::*;

const VTX_VERTEX: i32 = 1;
const VTX_LINE: i32 = 3;
const VTX_TRIANGLE: i32 = 5;
const VTX_QUAD: i32 = 9;
const VTX_TETRA: i32 = 10;
const VTX_HEXAHEDRON: i32 = 12;
const VTX_WEDGE: i32 = 13;
const VTX_PYRAMID: i32 = 14;

fn is_linear_type(cell_type: Option<i32>) -> bool {
    matches!(
        cell_type.unwrap_or(-1),
        VTX_VERTEX
            | VTX_LINE
            | VTX_TRIANGLE
            | VTX_QUAD
            | VTX_TETRA
            | VTX_HEXAHEDRON
            | VTX_WEDGE
            | VTX_PYRAMID
    )
}

type Vec3 = [f64; 3];

fn norm(a: Vec3) -> f64 {
    hypot3(a[0], a[1], a[2])
}

fn tet_volume(a: Vec3, b: Vec3, c: Vec3, d: Vec3) -> f64 {
    dot(cross(sub(b, a), sub(c, a)), sub(d, a)) / 6.0
}

fn tri_area(a: Vec3, b: Vec3, c: Vec3) -> f64 {
    norm(cross(sub(b, a), sub(c, a))) / 2.0
}

struct Oriented {
    volumes: Vec<f64>,
    normals: Vec<Vec3>,
}

fn oriented_measures(cell_type: Option<i32>, corners: &[Vec3]) -> Option<Oriented> {
    let dec = decomposition(cell_type.unwrap_or(-1));
    if dec.corners == 0 || corners.len() < dec.corners {
        return None;
    }
    let pts = &corners[..dec.corners];
    if !dec.tets.is_empty() {
        let volumes = dec
            .tets
            .iter()
            .map(|t| {
                tet_volume(
                    pts[t[0] as usize],
                    pts[t[1] as usize],
                    pts[t[2] as usize],
                    pts[t[3] as usize],
                )
            })
            .collect();
        return Some(Oriented {
            volumes,
            normals: Vec::new(),
        });
    }
    if !dec.tris.is_empty() {
        let normals = dec
            .tris
            .iter()
            .map(|t| {
                cross(
                    sub(pts[t[1] as usize], pts[t[0] as usize]),
                    sub(pts[t[2] as usize], pts[t[0] as usize]),
                )
            })
            .collect();
        return Some(Oriented {
            volumes: Vec::new(),
            normals,
        });
    }
    Some(Oriented {
        volumes: Vec::new(),
        normals: Vec::new(),
    })
}

fn median(values: &mut Vec<f64>) -> f64 {
    if values.is_empty() {
        return 0.0;
    }
    values.sort_by(|a, b| a.partial_cmp(b).unwrap_or(std::cmp::Ordering::Equal));
    let m = values.len() >> 1;
    if values.len() % 2 == 1 {
        values[m]
    } else {
        (values[m - 1] + values[m]) / 2.0
    }
}

fn resolve_id(rep: &mut FxHashMap<i32, i32>, id: i32) -> i32 {
    let mut r = rep.get(&id).copied().unwrap_or(id);
    loop {
        let next = rep.get(&r).copied().unwrap_or(r);
        if next == r {
            break;
        }
        r = next;
    }
    rep.insert(id, r);
    r
}

fn coord_of(
    node_index: &NodeIndex,
    coords: &[f32],
    id: i32,
) -> Option<Vec3> {
    let row = node_index.get(id)? as usize;
    let base = row * 3;
    Some([
        coords.get(base).copied().unwrap_or(f32::NAN) as f64,
        coords.get(base + 1).copied().unwrap_or(f32::NAN) as f64,
        coords.get(base + 2).copied().unwrap_or(f32::NAN) as f64,
    ])
}

struct Candidate {
    block: usize,
    index: usize,
    id: i32,
    measure: f64,
    is_tet: bool,
}

struct CollapsedCell {
    block: usize,
    index: usize,
    id: i32,
}

struct RefusedCell {
    kind: String,
    id: i32,
    reason: String,
}

/// Constraint rows under the merge map, without those it makes self-referential.
fn map_and_prune_constraints(
    blocks: Vec<Value>,
    rep: &mut FxHashMap<i32, i32>,
) -> (Option<Vec<Value>>, i64) {
    let mut dropped = 0i64;
    let kept = edit_constraints(blocks, |row| {
        // An id that is no `i32` names no node, and stays as it is.
        let to = |v: &Value| Some(value_to_i32(v).map_or_else(|| v.clone(), |id| json!(resolve_id(rep, id))));
        map_row_nodes(row, to);
        let degenerate = is_self_referential(row);
        dropped += degenerate as i64;
        !degenerate
    });
    (kept, dropped)
}

enum Adjacency {
    Dense {
        min: i64,
        table: Vec<Vec<u64>>,
    },
    Sparse(FxHashMap<i32, Vec<u64>>),
}

impl Adjacency {
    fn new(blocks: &[SourceBlock], node_ids: &[i32], node_count: usize) -> Self {
        let mut min = i64::MAX;
        let mut max = i64::MIN;
        let mut touch = |id: i32| {
            let v = id as i64;
            if v < min {
                min = v;
            }
            if v > max {
                max = v;
            }
        };
        for i in 0..node_count {
            touch(node_ids.get(i).copied().unwrap_or(0));
        }
        for b in blocks {
            for c in 0..b.count {
                let base = c.saturating_mul(b.stride);
                for k in 0..b.stride {
                    if let Some(&id) = b.connectivity.get(base + k) {
                        touch(id);
                    }
                }
            }
        }
        if min == i64::MAX {
            return Adjacency::Dense {
                min: 292,
                table: Vec::new(),
            };
        }
        let span = max - min + 1;
        if span > 0
            && span as u64
                <= (node_count as u64)
                    .saturating_mul(2)
                    .saturating_add(1024)
        {
            Adjacency::Dense {
                min,
                table: vec![Vec::new(); span as usize],
            }
        } else {
            Adjacency::Sparse(FxHashMap::with_capacity_and_hasher(
                node_count.min(1 << 20),
                Default::default(),
            ))
        }
    }

    #[inline]
    fn link(&mut self, node: i32, ref_key: u64) {
        match self {
            Adjacency::Dense { min, table } => {
                let rel = node as i64 - *min;
                if rel >= 0 && (rel as usize) < table.len() {
                    table[rel as usize].push(ref_key);
                }
            }
            Adjacency::Sparse(map) => {
                map.entry(node).or_default().push(ref_key);
            }
        }
    }

    fn get_refs(&self, node: i32) -> &[u64] {
        match self {
            Adjacency::Dense { min, table } => {
                let rel = node as i64 - *min;
                if rel >= 0 && (rel as usize) < table.len() {
                    &table[rel as usize]
                } else {
                    &[]
                }
            }
            Adjacency::Sparse(map) => map.get(&node).map(|v| v.as_slice()).unwrap_or(&[]),
        }
    }

    fn take_refs(&mut self, node: i32) -> Option<Vec<u64>> {
        match self {
            Adjacency::Dense { min, table } => {
                let rel = node as i64 - *min;
                if rel >= 0 && (rel as usize) < table.len() {
                    let v = std::mem::take(&mut table[rel as usize]);
                    if v.is_empty() { None } else { Some(v) }
                } else {
                    None
                }
            }
            Adjacency::Sparse(map) => {
                let v = map.remove(&node)?;
                if v.is_empty() { None } else { Some(v) }
            }
        }
    }

    fn get_mut_or_insert(&mut self, node: i32) -> Option<&mut Vec<u64>> {
        match self {
            Adjacency::Dense { min, table } => {
                let rel = node as i64 - *min;
                if rel >= 0 && (rel as usize) < table.len() {
                    Some(&mut table[rel as usize])
                } else {
                    None
                }
            }
            Adjacency::Sparse(map) => Some(map.entry(node).or_default()),
        }
    }

    fn union_loser(&mut self, survivor: i32, loser: i32) {
        let Some(loser_set) = self.take_refs(loser) else {
            return;
        };
        if survivor == loser {
            return;
        }
        if let Some(winner_set) = self.get_mut_or_insert(survivor) {
            for r in loser_set {
                if !winner_set.contains(&r) {
                    winner_set.push(r);
                }
            }
        }
    }
}

#[wasm_bindgen]
pub struct WasmCollapseSlivers {
    edit: MeshEdit,
    fraction: f64,
    rep_from: Vec<i32>,
    rep_to: Vec<i32>,
    out_bounds_min: [f64; 3],
    out_bounds_max: [f64; 3],
}

edit_api!(WasmCollapseSlivers.edit:
    add_block add_field constraints result nodes
    block_entity_ids block_property_ids block_connectivity
    fields fixed part_nodes part_constraints);

getters!(WasmCollapseSlivers {
    repFrom: Int32Array = rep_from,
    repTo: Int32Array = rep_to,
    boundsMin: Float64Array = out_bounds_min,
    boundsMax: Float64Array = out_bounds_max,
});

#[wasm_bindgen]
impl WasmCollapseSlivers {
    #[wasm_bindgen(constructor)]
    pub fn new(
        meta_json: String,
        node_ids: Vec<i32>,
        coords: Vec<f32>,
    ) -> Result<WasmCollapseSlivers, JsValue> {
        let (edit, meta) = MeshEdit::new(&meta_json, node_ids, coords)?;
        Ok(WasmCollapseSlivers {
            edit,
            fraction: meta["fraction"].as_f64().unwrap_or(0.05),
            rep_from: Vec::new(),
            rep_to: Vec::new(),
            out_bounds_min: [f64::INFINITY; 3],
            out_bounds_max: [f64::NEG_INFINITY; 3],
        })
    }

    #[wasm_bindgen(js_name = addPart)]
    pub fn add_part(&mut self, node_ids: Vec<i32>, constraint_ids: Vec<i32>) {
        self.edit.parts.push(PartIds { node_ids, constraint_ids, ..Default::default() });
    }

    #[wasm_bindgen(js_name = finish)]
    pub fn finish(&mut self) {
        if !self.edit.start() {
            return;
        }
        let node_limit = self.edit.node_count.min(self.edit.node_ids.len());
        let node_index = NodeIndex::new(&self.edit.node_ids[..node_limit]);
        let fraction = self.fraction;

        // ---- candidates + medians --------------------------------------------
        let mut candidates: Vec<Candidate> = Vec::new();
        let mut volumes: Vec<f64> = Vec::new();
        let mut areas: Vec<f64> = Vec::new();
        for (bi, block) in self.edit.blocks.iter().enumerate() {
            let Some(vtk) = block.vtk_type else {
                continue;
            };
            if vtk != VTX_TETRA && vtk != VTX_TRIANGLE {
                continue;
            }
            let is_tet = vtk == VTX_TETRA;
            let corners = if is_tet { 4 } else { 3 };
            for c in 0..block.count {
                let base = c.saturating_mul(block.stride);
                let mut pts: Vec<Vec3> = Vec::with_capacity(corners);
                let mut skip = false;
                for k in 0..corners {
                    let id = block.connectivity.get(base + k).copied();
                    let p = id.and_then(|id| coord_of(&node_index, &self.edit.coords, id));
                    match p {
                        Some(p) => pts.push(p),
                        None => {
                            skip = true;
                            break;
                        }
                    }
                }
                if skip || pts.len() != corners {
                    continue;
                }
                let measure = if is_tet {
                    tet_volume(pts[0], pts[1], pts[2], pts[3]).abs()
                } else {
                    tri_area(pts[0], pts[1], pts[2])
                };
                if is_tet {
                    volumes.push(measure);
                } else {
                    areas.push(measure);
                }
                candidates.push(Candidate {
                    block: bi,
                    index: c,
                    id: block.entity_ids.get(c).copied().unwrap_or(0),
                    measure,
                    is_tet,
                });
            }
        }
        let median_volume = median(&mut volumes);
        let median_area = median(&mut areas);

        let mut slivers: Vec<Candidate> = candidates
            .into_iter()
            .filter(|c| {
                let threshold = if c.is_tet {
                    fraction * median_volume
                } else {
                    fraction * median_area
                };
                threshold > 0.0 && c.measure < threshold
            })
            .collect();
        slivers.sort_by(|a, b| {
            let ord = a
                .measure
                .partial_cmp(&b.measure)
                .unwrap_or(std::cmp::Ordering::Equal);
            if ord != std::cmp::Ordering::Equal {
                ord
            } else {
                (a.id as i64).cmp(&(b.id as i64))
            }
        });

        // ---- working state ----------------------------------------------------
        let mut working: Vec<Vec<i32>> = self
            .edit
            .blocks
            .iter()
            .map(|b| b.connectivity.clone())
            .collect();
        let mut rep: FxHashMap<i32, i32> = FxHashMap::default();
        for &id in &self.edit.node_ids {
            rep.insert(id, id);
        }
        let mut adjacency = Adjacency::new(&self.edit.blocks, &self.edit.node_ids, self.edit.node_count);
        for (bi, block) in self.edit.blocks.iter().enumerate() {
            for c in 0..block.count {
                let ref_key = ((bi as u64) << 32) | (c as u64);
                let base = c.saturating_mul(block.stride);
                for k in 0..block.stride {
                    let Some(&node) = block.connectivity.get(base + k) else {
                        continue;
                    };
                    let mut duplicate = false;
                    for j in 0..k {
                        if block.connectivity.get(base + j).copied() == Some(node) {
                            duplicate = true;
                            break;
                        }
                    }
                    if !duplicate {
                        adjacency.link(node, ref_key);
                    }
                }
            }
        }
        let mut consumed: FxHashSet<u64> = FxHashSet::default();
        let mut collapsed: Vec<CollapsedCell> = Vec::new();
        let mut refused: Vec<RefusedCell> = Vec::new();

        for cand in slivers {
            let cand_key = ((cand.block as u64) << 32) | (cand.index as u64);
            if consumed.contains(&cand_key) {
                continue;
            }
            let block = &self.edit.blocks[cand.block];
            let kind = block.kind.clone();
            let corners = if block.vtk_type == Some(VTX_TETRA) { 4 } else { 3 };
            let base = cand.index.saturating_mul(block.stride);
            let mut ids: Vec<i32> = Vec::with_capacity(corners);
            let mut missing_corner = false;
            for k in 0..corners {
                let Some(&raw) = block.connectivity.get(base + k) else {
                    missing_corner = true;
                    break;
                };
                ids.push(resolve_id(&mut rep, raw));
            }
            if missing_corner || ids.iter().any(|&id| node_index.get(id).is_none()) {
                refused.push(RefusedCell {
                    kind,
                    id: cand.id,
                    reason: "a corner node is missing".to_string(),
                });
                continue;
            }
            // Shortest edge; survivor is the lower id.
            let mut p = ids[0];
            let mut q = ids.get(1).copied().unwrap_or(p);
            let mut best = f64::INFINITY;
            for i in 0..ids.len() {
                let a = coord_of(&node_index, &self.edit.coords, ids[i])
                    .unwrap_or([f64::NAN; 3]);
                for j in (i + 1)..ids.len() {
                    let b = coord_of(&node_index, &self.edit.coords, ids[j])
                        .unwrap_or([f64::NAN; 3]);
                    let d = norm(sub(a, b));
                    if d < best {
                        best = d;
                        p = ids[i];
                        q = ids[j];
                    }
                }
            }
            let survivor = p.min(q);
            let loser = p.max(q);

            // Sharers of either endpoint through current representatives.
            let mut sharers: Vec<u64> = Vec::new();
            let mut seen_sharers: FxHashSet<u64> = FxHashSet::default();
            for n in [
                resolve_id(&mut rep, survivor),
                resolve_id(&mut rep, loser),
            ] {
                for &r in adjacency.get_refs(n) {
                    if consumed.contains(&r) {
                        continue;
                    }
                    if seen_sharers.insert(r) {
                        sharers.push(r);
                    }
                }
            }

            let mut refusal: Option<String> = None;
            for &ref_key in &sharers {
                if ref_key == cand_key {
                    continue;
                }
                let ref_block = (ref_key >> 32) as usize;
                let ref_index = (ref_key as u32) as usize;
                let b = &self.edit.blocks[ref_block];
                if !is_linear_type(b.vtk_type) {
                    let label = if b.name.is_empty() {
                        &b.kind
                    } else {
                        &b.name
                    };
                    refusal = Some(format!("touches a non-linear {} cell", label));
                    break;
                }
                let dec = decomposition(b.vtk_type.unwrap_or(-1));
                let n = if dec.corners > 0 {
                    dec.corners.min(b.stride)
                } else {
                    b.stride
                };
                let ref_base = ref_index.saturating_mul(b.stride);
                let mut before_ids: Vec<i32> = Vec::with_capacity(n);
                for k in 0..n {
                    let raw = working[ref_block]
                        .get(ref_base + k)
                        .copied()
                        .unwrap_or(0);
                    before_ids.push(resolve_id(&mut rep, raw));
                }
                let after_ids: Vec<i32> = before_ids
                    .iter()
                    .map(|&id| {
                        let r = resolve_id(&mut rep, id);
                        if r == loser { survivor } else { r }
                    })
                    .collect();
                let before_unique: FxHashSet<i32> =
                    before_ids.iter().copied().collect();
                let after_unique: FxHashSet<i32> =
                    after_ids.iter().copied().collect();
                if after_unique.len() < after_ids.len()
                    && before_unique.len() == before_ids.len()
                {
                    refusal = Some(format!(
                        "would degenerate neighbour {} {}",
                        b.kind,
                        b.entity_ids.get(ref_index).copied().unwrap_or(0)
                    ));
                    break;
                }
                let before_pts: Vec<Vec3> = before_ids
                    .iter()
                    .map(|&id| {
                        coord_of(&node_index, &self.edit.coords, id)
                            .unwrap_or([f64::NAN; 3])
                    })
                    .collect();
                let after_pts: Vec<Vec3> = after_ids
                    .iter()
                    .map(|&id| {
                        coord_of(&node_index, &self.edit.coords, id)
                            .unwrap_or([f64::NAN; 3])
                    })
                    .collect();
                let om_before = oriented_measures(b.vtk_type, &before_pts);
                let om_after = oriented_measures(b.vtk_type, &after_pts);
                let (Some(om_before), Some(om_after)) = (om_before, om_after) else {
                    continue;
                };
                let mut before_mags: Vec<f64> = Vec::new();
                for &v in &om_before.volumes {
                    before_mags.push(v.abs());
                }
                for &nrm in &om_before.normals {
                    before_mags.push(norm(nrm));
                }
                let mut l = 0.0f64;
                let mut has_nan = false;
                for i in 0..before_pts.len() {
                    for j in (i + 1)..before_pts.len() {
                        let d = norm(sub(before_pts[i], before_pts[j]));
                        if d.is_nan() {
                            has_nan = true;
                        } else if d > l {
                            l = d;
                        }
                    }
                }
                let l = if has_nan { f64::NAN } else { l };
                let max_l = if l.is_nan() {
                    f64::NAN
                } else if l > 1e-300 {
                    l
                } else {
                    1e-300
                };
                let exponent = if !om_before.volumes.is_empty() { 3 } else { 2 };
                let eps = 1e-12 * max_l.powi(exponent);
                if before_mags.is_empty() || !before_mags.iter().all(|&m| m > eps) {
                    continue;
                }
                if !om_before.volumes.is_empty() {
                    let mut bad = false;
                    for (i, &v) in om_after.volumes.iter().enumerate() {
                        let bv = om_before
                            .volumes
                            .get(i)
                            .copied()
                            .unwrap_or(f64::NAN);
                        if v.abs() <= eps || v * bv < 0.0 {
                            bad = true;
                            break;
                        }
                    }
                    if bad {
                        refusal = Some(format!(
                            "would invert neighbour {} {}",
                            b.kind,
                            b.entity_ids.get(ref_index).copied().unwrap_or(0)
                        ));
                        break;
                    }
                } else {
                    let mut bad = false;
                    for (i, &nrm) in om_after.normals.iter().enumerate() {
                        let nb = om_before
                            .normals
                            .get(i)
                            .copied()
                            .unwrap_or([f64::NAN; 3]);
                        if norm(nrm) <= eps || dot(nrm, nb) < 0.0 {
                            bad = true;
                            break;
                        }
                    }
                    if bad {
                        refusal = Some(format!(
                            "would fold neighbour {} {}",
                            b.kind,
                            b.entity_ids.get(ref_index).copied().unwrap_or(0)
                        ));
                        break;
                    }
                }
            }
            if let Some(reason) = refusal {
                refused.push(RefusedCell {
                    kind,
                    id: cand.id,
                    reason,
                });
                continue;
            }

            // Accept: remap loser in every sharer, union adjacency, retire cell.
            for &ref_key in &sharers {
                let ref_block = (ref_key >> 32) as usize;
                let ref_index = (ref_key as u32) as usize;
                let stride = self.edit.blocks[ref_block].stride;
                let ref_base = ref_index.saturating_mul(stride);
                for k in 0..stride {
                    let pos = ref_base + k;
                    let Some(&raw) = working[ref_block].get(pos) else {
                        continue;
                    };
                    let r = resolve_id(&mut rep, raw);
                    if r == loser {
                        working[ref_block][pos] = survivor;
                    }
                }
            }
            rep.insert(loser, survivor);
            adjacency.union_loser(survivor, loser);
            consumed.insert(cand_key);
            collapsed.push(CollapsedCell {
                block: cand.block,
                index: cand.index,
                id: cand.id,
            });
        }

        // Final representative map over the original node list (for the host's
        // applyNodeMergeMap tail) and the merged count used by that early-out.
        let mut rep_from: Vec<i32> = Vec::new();
        let mut rep_to: Vec<i32> = Vec::new();
        let mut unique_resolved: FxHashSet<i32> = FxHashSet::default();
        for &id in &self.edit.node_ids {
            let r = resolve_id(&mut rep, id);
            unique_resolved.insert(r);
            if r != id {
                rep_from.push(id);
                rep_to.push(r);
            }
        }
        let merged = self.edit.node_count as i64 - unique_resolved.len() as i64;

        // ---- model tail: drop collapsed cells, slice fields, apply merge map ---
        let mut drop_by_kind: FxHashMap<String, FxHashSet<i32>> = FxHashMap::default();
        for c in &collapsed {
            drop_by_kind
                .entry(self.edit.blocks[c.block].kind.clone())
                .or_default()
                .insert(c.id);
        }
        let is_merge = merged != 0;

        // Blocks: drop consumed cells in kinds that had collapses, slice fields
        // and rewire connectivity to surviving representatives on a merge.
        let block_count = self.edit.blocks.len();
        let mut out_block_modes = vec![0u8; block_count]; // 0 dropped, 1 passthrough, 2 sliced
        let mut out_block_counts = vec![0usize; block_count];
        let mut out_blocks: Vec<OutBlock> = Vec::with_capacity(block_count);
        for (bi, block) in self.edit.blocks.iter().enumerate() {
            let mut out = match drop_by_kind.get(&block.kind) {
                Some(drop) => {
                    let mut keep: FxHashSet<i32> = FxHashSet::default();
                    for c in 0..block.count {
                        let key = ((bi as u64) << 32) | (c as u64);
                        let id = block.id(c);
                        if !(consumed.contains(&key) && drop.contains(&id)) {
                            keep.insert(id);
                        }
                    }
                    let rows: Vec<usize> = (0..block.count).filter(|&c| keep.contains(&block.id(c))).collect();
                    out_block_modes[bi] = if rows.is_empty() { 0 } else { 2 };
                    out_block_counts[bi] = rows.len();
                    block.slice(&rows, &working[bi])
                }
                None => {
                    out_block_modes[bi] = 1;
                    out_block_counts[bi] = block.count;
                    OutBlock { connectivity: std::mem::take(&mut working[bi]), ..Default::default() }
                }
            };
            if is_merge {
                for id in &mut out.connectivity {
                    *id = resolve_id(&mut rep, *id);
                }
            }
            out_blocks.push(out);
        }

        // Fields:
        //   0 = leave original object untouched (Nodal, no merge),
        //   1 = sliced Elemental/Conditional field,
        //   2 = merged Nodal field,
        //   3 = dropped field.
        let field_count = self.edit.fields.len();
        let mut out_field_modes = vec![3u8; field_count];
        let mut out_fields: Vec<OutField> = Vec::with_capacity(field_count);
        for (mode, field) in out_field_modes.iter_mut().zip(&self.edit.fields) {
            let out = if field.kind == NODAL {
                *mode = if is_merge { 2 } else { 0 };
                if is_merge { field.merge_onto(|id| Some(resolve_id(&mut rep, id))) } else { OutField::default() }
            } else {
                let drop = drop_by_kind.get(if field.kind == ELEMENTAL { "Elements" } else { "Conditions" });
                let rows = field.rows(|id| !drop.is_some_and(|d| d.contains(&id)));
                *mode = if rows.is_empty() { 3 } else { 1 };
                field.slice(&rows)
            };
            out_fields.push(out);
        }

        // Constraints follow the merge map; self-referential rows are dropped.
        let mut constraints_out: Option<Vec<Value>> = None;
        let mut constraints_dropped = 0i64;
        if let Some(blocks) = is_merge.then(|| self.edit.constraints()).flatten() {
            (constraints_out, constraints_dropped) = map_and_prune_constraints(blocks, &mut rep);
        }
        self.edit.set_out_constraints(&constraints_out);

        // SubModelPart node lists follow the merge map; constraint ids are
        // pruned only when a constraint row was actually dropped.
        let mut out_parts: Vec<PartIds> = Vec::with_capacity(self.edit.parts.len());
        if is_merge {
            let defined_keep: Option<FxHashSet<i64>> = (constraints_dropped > 0).then(|| {
                defined_constraint_ids(constraints_out.as_deref().unwrap_or_default()).into_iter().collect()
            });
            for part in &self.edit.parts {
                let mut seen: FxHashSet<i32> = FxHashSet::default();
                let mut ids = Vec::new();
                for &id in &part.node_ids {
                    let r = resolve_id(&mut rep, id);
                    if seen.insert(r) {
                        ids.push(r);
                    }
                }
                let cids = match &defined_keep {
                    Some(keep) => part
                        .constraint_ids
                        .iter()
                        .copied()
                        .filter(|&id| keep.contains(&(id as i64)))
                        .collect(),
                    None => part.constraint_ids.clone(),
                };
                out_parts.push(PartIds { node_ids: ids, constraint_ids: cids, ..Default::default() });
            }
        }

        // Surviving nodes, coordinates and bounds when a merge happened.
        let mut out_node_ids: Vec<i32> = Vec::new();
        let mut out_coords: Vec<f32> = Vec::new();
        let mut bounds_min = [f64::INFINITY; 3];
        let mut bounds_max = [f64::NEG_INFINITY; 3];
        if is_merge {
            let mut is_survivor: FxHashSet<i32> = FxHashSet::default();
            for i in 0..self.edit.node_count {
                let Some(&id) = self.edit.node_ids.get(i) else {
                    continue;
                };
                let r = resolve_id(&mut rep, id);
                if r == id && is_survivor.insert(id) {
                    out_node_ids.push(id);
                    let row = node_index.get(id).map(|r| r as usize);
                    for k in 0..3 {
                        let v = row
                            .and_then(|r| self.edit.coords.get(r * 3 + k).copied())
                            .map(|x| x as f64)
                            .unwrap_or(f64::NAN);
                        out_coords.push(v as f32);
                        if v < bounds_min[k] {
                            bounds_min[k] = v;
                        }
                        if v > bounds_max[k] {
                            bounds_max[k] = v;
                        }
                    }
                }
            }
        }

        let collapsed_json: Vec<serde_json::Value> = collapsed
            .iter()
            .map(|c| {
                json!({
                    "kind": self.edit.blocks[c.block].kind,
                    "id": c.id,
                    "block": c.block,
                    "index": c.index,
                })
            })
            .collect();
        let refused_json: Vec<serde_json::Value> = refused
            .iter()
            .map(|r| {
                json!({
                    "kind": r.kind,
                    "id": r.id,
                    "reason": r.reason,
                })
            })
            .collect();
        self.edit.report_json = json!({
            "medianVolume": median_volume,
            "medianArea": median_area,
            "collapsed": collapsed_json,
            "refused": refused_json,
            "merged": merged,
            "blockModes": out_block_modes,
            "blockCounts": out_block_counts,
            "fieldModes": out_field_modes,
            "constraintsDropped": constraints_dropped,
            "hasConstraintsOut": self.edit.has_constraints_out,
        })
        .to_string();
        self.edit.out_blocks = out_blocks;
        self.edit.out_fields = out_fields;
        self.edit.out_parts = out_parts;
        self.edit.out_node_ids = out_node_ids;
        self.edit.out_coords = out_coords;
        self.out_bounds_min = bounds_min;
        self.out_bounds_max = bounds_max;
        self.rep_from = rep_from;
        self.rep_to = rep_to;
    }
}

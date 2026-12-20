//! Collapse degenerate tetrahedra/triangles below fraction * median by their
//! shortest edge, mirroring the core of `collapseSlivers` in
//! `src/parser/collapseSlivers.ts` (roadmap item 87 follow-up). The host keeps
//! the model rewire tail (`applyNodeMergeMap`, field/block slicing) in the
//! TypeScript module so the oracle's tail semantics are shared verbatim.

use crate::fxhash::{FxHashMap, FxHashSet, NodeIndex};
use serde_json::json;
use wasm_bindgen::prelude::*;

const VTX_VERTEX: i32 = 1;
const VTX_LINE: i32 = 3;
const VTX_TRIANGLE: i32 = 5;
const VTX_QUAD: i32 = 9;
const VTX_TETRA: i32 = 10;
const VTX_HEXAHEDRON: i32 = 12;
const VTX_WEDGE: i32 = 13;
const VTX_PYRAMID: i32 = 14;
const VTX_QUADRATIC_TRIANGLE: i32 = 22;
const VTX_QUADRATIC_QUAD: i32 = 23;
const VTX_QUADRATIC_TETRA: i32 = 24;
const VTX_QUADRATIC_HEXAHEDRON: i32 = 25;
const VTX_QUADRATIC_WEDGE: i32 = 26;
const VTX_QUADRATIC_PYRAMID: i32 = 27;
const VTX_BIQUADRATIC_QUAD: i32 = 28;
const VTX_TRIQUADRATIC_HEXAHEDRON: i32 = 29;

static TET_TETS: [[u8; 4]; 1] = [[0, 1, 2, 3]];
static PYRAMID_TETS: [[u8; 4]; 2] = [[0, 1, 2, 4], [0, 2, 3, 4]];
static WEDGE_TETS: [[u8; 4]; 3] = [[0, 1, 2, 3], [1, 2, 3, 4], [2, 3, 4, 5]];
static HEX_TETS: [[u8; 4]; 6] = [
    [0, 1, 2, 6],
    [0, 2, 3, 6],
    [0, 3, 7, 6],
    [0, 7, 4, 6],
    [0, 4, 5, 6],
    [0, 5, 1, 6],
];
static TRI_TRIS: [[u8; 3]; 1] = [[0, 1, 2]];
static QUAD_TRIS: [[u8; 3]; 2] = [[0, 1, 2], [0, 2, 3]];

struct Decomp {
    corners: usize,
    tets: &'static [[u8; 4]],
    tris: &'static [[u8; 3]],
}

const NO_TETS: &[[u8; 4]] = &[];
const NO_TRIS: &[[u8; 3]] = &[];

fn decomposition(cell_type: i32) -> Decomp {
    match cell_type {
        VTX_TRIANGLE | VTX_QUADRATIC_TRIANGLE => Decomp {
            corners: 3,
            tets: NO_TETS,
            tris: &TRI_TRIS,
        },
        VTX_QUAD | VTX_QUADRATIC_QUAD | VTX_BIQUADRATIC_QUAD => Decomp {
            corners: 4,
            tets: NO_TETS,
            tris: &QUAD_TRIS,
        },
        VTX_TETRA | VTX_QUADRATIC_TETRA => Decomp {
            corners: 4,
            tets: &TET_TETS,
            tris: NO_TRIS,
        },
        VTX_PYRAMID | VTX_QUADRATIC_PYRAMID => Decomp {
            corners: 5,
            tets: &PYRAMID_TETS,
            tris: NO_TRIS,
        },
        VTX_WEDGE | VTX_QUADRATIC_WEDGE => Decomp {
            corners: 6,
            tets: &WEDGE_TETS,
            tris: NO_TRIS,
        },
        VTX_HEXAHEDRON
        | VTX_QUADRATIC_HEXAHEDRON
        | VTX_TRIQUADRATIC_HEXAHEDRON => Decomp {
            corners: 8,
            tets: &HEX_TETS,
            tris: NO_TRIS,
        },
        _ => Decomp {
            corners: 0,
            tets: NO_TETS,
            tris: NO_TRIS,
        },
    }
}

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

fn sub(a: Vec3, b: Vec3) -> Vec3 {
    [a[0] - b[0], a[1] - b[1], a[2] - b[2]]
}

fn cross(a: Vec3, b: Vec3) -> Vec3 {
    [
        a[1] * b[2] - a[2] * b[1],
        a[2] * b[0] - a[0] * b[2],
        a[0] * b[1] - a[1] * b[0],
    ]
}

fn dot(a: Vec3, b: Vec3) -> f64 {
    a[0] * b[0] + a[1] * b[1] + a[2] * b[2]
}

/// Spec-shaped `Math.hypot(a, b, c)`: scale by the largest magnitude, sum the
/// squares, multiply back.
fn hypot3(a: f64, b: f64, c: f64) -> f64 {
    let x = a.abs();
    let y = b.abs();
    let z = c.abs();
    if x.is_nan() || y.is_nan() || z.is_nan() {
        return f64::NAN;
    }
    let max = x.max(y).max(z);
    if max == f64::INFINITY {
        return f64::INFINITY;
    }
    if max == 0.0 {
        return 0.0;
    }
    let sx = x / max;
    let sy = y / max;
    let sz = z / max;
    max * (sx * sx + sy * sy + sz * sz).sqrt()
}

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

struct SourceBlock {
    kind: String,
    name: String,
    vtk_type: Option<i32>,
    count: usize,
    stride: usize,
    entity_ids: Vec<i32>,
    connectivity: Vec<i32>,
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
    node_count: usize,
    node_ids: Vec<i32>,
    coords: Vec<f32>,
    fraction: f64,
    blocks: Vec<SourceBlock>,
    finished: bool,
    report_json: String,
    out_connectivities: Vec<Vec<i32>>,
    rep_from: Vec<i32>,
    rep_to: Vec<i32>,
}

#[wasm_bindgen]
impl WasmCollapseSlivers {
    #[wasm_bindgen(constructor)]
    pub fn new(
        meta_json: String,
        node_ids: &[i32],
        coords: &[f32],
    ) -> Result<WasmCollapseSlivers, JsValue> {
        let meta: serde_json::Value =
            serde_json::from_str(&meta_json).map_err(|e| JsValue::from_str(&e.to_string()))?;
        let node_count = meta["nodeCount"]
            .as_u64()
            .unwrap_or(node_ids.len() as u64) as usize;
        let fraction = meta["fraction"].as_f64().unwrap_or(0.05);
        Ok(WasmCollapseSlivers {
            node_count,
            node_ids: node_ids.to_vec(),
            coords: coords.to_vec(),
            fraction,
            blocks: Vec::new(),
            finished: false,
            report_json: "{}".to_string(),
            out_connectivities: Vec::new(),
            rep_from: Vec::new(),
            rep_to: Vec::new(),
        })
    }

    #[wasm_bindgen(js_name = addBlock)]
    pub fn add_block(
        &mut self,
        kind: &str,
        name: &str,
        vtk_type: i32,
        count: usize,
        stride: usize,
        entity_ids: &[i32],
        connectivity: &[i32],
    ) {
        self.blocks.push(SourceBlock {
            kind: kind.to_string(),
            name: name.to_string(),
            vtk_type: if vtk_type < 0 { None } else { Some(vtk_type) },
            count,
            stride,
            entity_ids: entity_ids.to_vec(),
            connectivity: connectivity.to_vec(),
        });
    }

    #[wasm_bindgen(js_name = finish)]
    pub fn finish(&mut self) {
        if self.finished {
            return;
        }
        self.finished = true;
        let node_limit = self.node_count.min(self.node_ids.len());
        let node_index = NodeIndex::new(&self.node_ids[..node_limit]);
        let fraction = self.fraction;

        // ---- candidates + medians --------------------------------------------
        let mut candidates: Vec<Candidate> = Vec::new();
        let mut volumes: Vec<f64> = Vec::new();
        let mut areas: Vec<f64> = Vec::new();
        for (bi, block) in self.blocks.iter().enumerate() {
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
                    let p = id.and_then(|id| coord_of(&node_index, &self.coords, id));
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
            .blocks
            .iter()
            .map(|b| b.connectivity.clone())
            .collect();
        let mut rep: FxHashMap<i32, i32> = FxHashMap::default();
        for &id in &self.node_ids {
            rep.insert(id, id);
        }
        let mut adjacency = Adjacency::new(&self.blocks, &self.node_ids, self.node_count);
        for (bi, block) in self.blocks.iter().enumerate() {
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
            let block = &self.blocks[cand.block];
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
                let a = coord_of(&node_index, &self.coords, ids[i])
                    .unwrap_or([f64::NAN; 3]);
                for j in (i + 1)..ids.len() {
                    let b = coord_of(&node_index, &self.coords, ids[j])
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
                let b = &self.blocks[ref_block];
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
                        coord_of(&node_index, &self.coords, id)
                            .unwrap_or([f64::NAN; 3])
                    })
                    .collect();
                let after_pts: Vec<Vec3> = after_ids
                    .iter()
                    .map(|&id| {
                        coord_of(&node_index, &self.coords, id)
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
                let stride = self.blocks[ref_block].stride;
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
        for &id in &self.node_ids {
            let r = resolve_id(&mut rep, id);
            unique_resolved.insert(r);
            if r != id {
                rep_from.push(id);
                rep_to.push(r);
            }
        }
        let merged = self.node_count as i64 - unique_resolved.len() as i64;

        let collapsed_json: Vec<serde_json::Value> = collapsed
            .iter()
            .map(|c| {
                json!({
                    "kind": self.blocks[c.block].kind,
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
        self.report_json = json!({
            "medianVolume": median_volume,
            "medianArea": median_area,
            "collapsed": collapsed_json,
            "refused": refused_json,
            "merged": merged,
        })
        .to_string();
        self.out_connectivities = working;
        self.rep_from = rep_from;
        self.rep_to = rep_to;
    }

    #[wasm_bindgen(js_name = resultJson)]
    pub fn result_json(&self) -> String {
        self.report_json.clone()
    }

    #[wasm_bindgen(js_name = blockConnectivity)]
    pub fn block_connectivity(&self, index: usize) -> js_sys::Int32Array {
        js_sys::Int32Array::from(
            self.out_connectivities
                .get(index)
                .map(|v| v.as_slice())
                .unwrap_or(&[]),
        )
    }

    #[wasm_bindgen(js_name = repFrom)]
    pub fn rep_from(&self) -> js_sys::Int32Array {
        js_sys::Int32Array::from(self.rep_from.as_slice())
    }

    #[wasm_bindgen(js_name = repTo)]
    pub fn rep_to(&self) -> js_sys::Int32Array {
        js_sys::Int32Array::from(self.rep_to.as_slice())
    }
}

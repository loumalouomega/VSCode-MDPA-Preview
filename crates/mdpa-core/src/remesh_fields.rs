//! Field transfer across a remesh/split: builds the source volume and surface
//! locators, maps Nodal (barycentric), Elemental (containing cell) and
//! Conditional (containing surface cell) fields onto the target mesh,
//! mirroring `remapFieldsOntoRemesh` in `src/parser/remeshFields.ts`
//! (roadmap item 87 follow-up).

use crate::cell_locator::{Buckets, js_max, js_min, tet_weights, tri_weights};
use crate::fxhash::{FxHashMap, NodeIndex};
use crate::nearest::NearestPoint;
use serde_json::json;
use std::cell::OnceCell;
use wasm_bindgen::prelude::*;

type V3 = [f64; 3];

const CONTAIN_EPS: f64 = 1e-9;

static TRI_TRIS: &[[u8; 3]] = &[[0, 1, 2]];
static QUAD_TRIS: &[[u8; 3]] = &[[0, 1, 2], [0, 2, 3]];
static TET_TETS: &[[u8; 4]] = &[[0, 1, 2, 3]];
static PYRAMID_TETS: &[[u8; 4]] = &[[0, 1, 2, 4], [0, 2, 3, 4]];
static WEDGE_TETS: &[[u8; 4]] = &[[0, 1, 2, 3], [1, 2, 3, 4], [2, 3, 4, 5]];
static HEX_TETS: &[[u8; 4]] = &[
    [0, 1, 2, 6],
    [0, 2, 3, 6],
    [0, 3, 7, 6],
    [0, 7, 4, 6],
    [0, 4, 5, 6],
    [0, 5, 1, 6],
];

enum RDecomp {
    Tris(&'static [[u8; 3]]),
    Tets(&'static [[u8; 4]]),
}

fn r_decomp_for(cell_type: Option<i32>) -> Option<RDecomp> {
    match cell_type? {
        5 | 22 => Some(RDecomp::Tris(TRI_TRIS)),
        9 | 23 | 28 => Some(RDecomp::Tris(QUAD_TRIS)),
        10 | 24 => Some(RDecomp::Tets(TET_TETS)),
        14 | 27 => Some(RDecomp::Tets(PYRAMID_TETS)),
        13 | 26 => Some(RDecomp::Tets(WEDGE_TETS)),
        12 | 25 | 29 => Some(RDecomp::Tets(HEX_TETS)),
        _ => None,
    }
}

#[derive(Clone)]
struct RSimplex {
    p: [f64; 12],
    min: V3,
    max: V3,
    ids: [i32; 4],
    len: u8,
    cell: u32,
}

fn push_rsimplex(
    list: &mut Vec<RSimplex>,
    corner_pts: &[V3],
    corner_ids: &[i32],
    table: &[u8],
    cell: u32,
) {
    let len = table.len();
    let mut p = [0.0f64; 12];
    let mut min = [f64::INFINITY; 3];
    let mut max = [f64::NEG_INFINITY; 3];
    let mut ids = [0i32; 4];
    for (j, &k) in table.iter().enumerate() {
        let idx = k as usize;
        let pt = corner_pts.get(idx).copied().unwrap_or([f64::NAN; 3]);
        let id = corner_ids.get(idx).copied().unwrap_or(0);
        p[j * 3] = pt[0];
        p[j * 3 + 1] = pt[1];
        p[j * 3 + 2] = pt[2];
        ids[j] = id;
        for a in 0..3 {
            if !(pt[a] >= min[a]) {
                min[a] = pt[a];
            }
            if !(pt[a] <= max[a]) {
                max[a] = pt[a];
            }
        }
    }
    list.push(RSimplex {
        p,
        min,
        max,
        ids,
        len: len as u8,
        cell,
    });
}

struct SourceCell {
    entity_id: i32,
    centroid: V3,
}

#[derive(Clone)]
struct TargetCell {
    entity_id: i32,
    centroid: V3,
}

struct RLocator {
    cell: f64,
    min: V3,
    nx: i64,
    ny: i64,
    nz: i64,
    buckets: Buckets,
    diag: f64,
    /// Every simplex is a tetrahedron, so one that contains a point also lies next to it.
    /// (A triangle "contains" any point that projects into it, however far off.)
    all_tets: bool,
    /// Simplex centroids, built the first time a point turns out to lie in no simplex.
    nearest: OnceCell<NearestPoint>,
}

impl RLocator {
    fn build(simplices: &[RSimplex]) -> Option<RLocator> {
        if simplices.is_empty() {
            return None;
        }
        let mut bmin = [f64::INFINITY; 3];
        let mut bmax = [f64::NEG_INFINITY; 3];
        for s in simplices {
            for a in 0..3 {
                if s.min[a] < bmin[a] {
                    bmin[a] = s.min[a];
                }
                if s.max[a] > bmax[a] {
                    bmax[a] = s.max[a];
                }
            }
        }
        let ext = [
            bmax[0] - bmin[0],
            bmax[1] - bmin[1],
            bmax[2] - bmin[2],
        ];
        let vol = js_max(ext[0] * ext[1] * ext[2], 0.0);
        let diag = (ext[0] * ext[0] + ext[1] * ext[1] + ext[2] * ext[2]).sqrt();
        let count = simplices.len() as f64;
        let mut h = if vol > 0.0 { (vol / count).cbrt() } else { 0.0 };
        if !(h > 0.0) {
            let area = js_max(ext[0] * ext[1], js_max(ext[1] * ext[2], ext[0] * ext[2]));
            h = if area > 0.0 { (area / count).sqrt() } else { diag };
        }
        if !(h > 0.0) {
            return None;
        }
        let nx = js_max(1.0, (ext[0] / h).ceil()) as i64;
        let ny = js_max(1.0, (ext[1] / h).ceil()) as i64;
        let nz = js_max(1.0, (ext[2] / h).ceil()) as i64;
        let boxes = simplices.iter().map(|s| (&s.min, &s.max));
        let buckets = Buckets::build(boxes, simplices.len(), bmin, h, [nx, ny, nz]);
        Some(RLocator {
            cell: h,
            min: bmin,
            nx,
            ny,
            nz,
            buckets,
            diag,
            all_tets: simplices.iter().all(|s| s.len == 4),
            nearest: OnceCell::new(),
        })
    }

    fn candidate_bucket(&self, p: V3) -> Option<&[u32]> {
        let ix_f = js_min(
            (self.nx - 1) as f64,
            js_max(0.0, ((p[0] - self.min[0]) / self.cell).floor()),
        );
        let iy_f = js_min(
            (self.ny - 1) as f64,
            js_max(0.0, ((p[1] - self.min[1]) / self.cell).floor()),
        );
        let iz_f = js_min(
            (self.nz - 1) as f64,
            js_max(0.0, ((p[2] - self.min[2]) / self.cell).floor()),
        );
        if ix_f.is_nan() || iy_f.is_nan() || iz_f.is_nan() {
            return None;
        }
        let key = (ix_f as i64 * self.ny + iy_f as i64) * self.nz + iz_f as i64;
        self.buckets.get(key)
    }

    /// The simplices that can hold `p`, ascending, when its own grid cell has none:
    /// the neighbouring cells', since containment tolerates only a tiny overshoot.
    /// `None` = that shortcut is not valid here, so every simplex must be tried.
    fn neighbourhood(&self, p: V3, tolerance: f64) -> Option<Vec<u32>> {
        if !self.all_tets || !(tolerance < self.cell) || !p.iter().all(|x| x.is_finite()) {
            return None;
        }
        let dims = [self.nx, self.ny, self.nz];
        let mut c = [0i64; 3];
        for a in 0..3 {
            c[a] = ((p[a] - self.min[a]) / self.cell).floor().clamp(0.0, (dims[a] - 1) as f64) as i64;
        }
        let mut out = Vec::new();
        for ix in (c[0] - 1).max(0)..=(c[0] + 1).min(self.nx - 1) {
            for iy in (c[1] - 1).max(0)..=(c[1] + 1).min(self.ny - 1) {
                for iz in (c[2] - 1).max(0)..=(c[2] + 1).min(self.nz - 1) {
                    if let Some(b) = self.buckets.get((ix * self.ny + iy) * self.nz + iz) {
                        out.extend_from_slice(b);
                    }
                }
            }
        }
        out.sort_unstable();
        out.dedup();
        Some(out)
    }

    fn nearest(&self, simplices: &[RSimplex], p: V3) -> Option<usize> {
        self.nearest
            .get_or_init(|| NearestPoint::build(simplices.iter().map(centroid_of).collect()))
            .find(p)
    }
}

fn contains_simplex(s: &RSimplex, p: V3) -> Option<([f64; 4], u8)> {
    if s.len == 4 {
        let a = [s.p[0], s.p[1], s.p[2]];
        let b = [s.p[3], s.p[4], s.p[5]];
        let c = [s.p[6], s.p[7], s.p[8]];
        let d = [s.p[9], s.p[10], s.p[11]];
        let w = tet_weights(p, a, b, c, d)?;
        if !w.iter().all(|x| *x >= -CONTAIN_EPS) {
            return None;
        }
        Some((w, 4))
    } else if s.len == 3 {
        let a = [s.p[0], s.p[1], s.p[2]];
        let b = [s.p[3], s.p[4], s.p[5]];
        let c = [s.p[6], s.p[7], s.p[8]];
        let w3 = tri_weights(p, a, b, c)?;
        if !w3.iter().all(|x| *x >= -CONTAIN_EPS) {
            return None;
        }
        Some(([w3[0], w3[1], w3[2], 0.0], 3))
    } else {
        None
    }
}

fn centroid_of(s: &RSimplex) -> V3 {
    let n = s.len as usize;
    let mut x = 0.0f64;
    let mut y = 0.0f64;
    let mut z = 0.0f64;
    for i in 0..n {
        x += s.p[i * 3];
        y += s.p[i * 3 + 1];
        z += s.p[i * 3 + 2];
    }
    [x / n as f64, y / n as f64, z / n as f64]
}

fn dist2(a: V3, b: V3) -> f64 {
    let dx = a[0] - b[0];
    let dy = a[1] - b[1];
    let dz = a[2] - b[2];
    dx * dx + dy * dy + dz * dz
}

struct VolumeHit {
    weights: [f64; 4],
    len: u8,
    ids: [i32; 4],
    cell: u32,
    nearest: bool,
}

fn locate_volume(loc: &RLocator, simplices: &[RSimplex], p: V3, snap2: f64) -> Option<VolumeHit> {
    let n = simplices.len();
    let around;
    let mut bucket = loc.candidate_bucket(p);
    if bucket.is_none() {
        around = loc.neighbourhood(p, snap2.sqrt());
        bucket = around.as_deref();
    }
    let cand_len = bucket.map_or(n, |b| b.len());
    for idx in 0..cand_len {
        let si = match bucket {
            Some(b) => b[idx] as usize,
            None => idx,
        };
        let s = &simplices[si];
        for i in 0..s.len as usize {
            let dx = p[0] - s.p[i * 3];
            let dy = p[1] - s.p[i * 3 + 1];
            let dz = p[2] - s.p[i * 3 + 2];
            if dx * dx + dy * dy + dz * dz <= snap2 {
                let mut weights = [0.0f64; 4];
                weights[i] = 1.0;
                return Some(VolumeHit {
                    weights,
                    len: s.len,
                    ids: s.ids,
                    cell: s.cell,
                    nearest: false,
                });
            }
        }
    }
    for idx in 0..cand_len {
        let si = match bucket {
            Some(b) => b[idx] as usize,
            None => idx,
        };
        let s = &simplices[si];
        if let Some((weights, len)) = contains_simplex(s, p) {
            return Some(VolumeHit {
                weights,
                len,
                ids: s.ids,
                cell: s.cell,
                nearest: false,
            });
        }
    }
    let best = loc.nearest(simplices, p)?;
    let s = &simplices[best];
    let mut raw = [0.0f64; 4];
    if let Some((w, _)) = contains_simplex(s, p) {
        raw = w;
    } else {
        let n_len = s.len as usize;
        let inv = 1.0 / n_len as f64;
        for j in 0..n_len {
            raw[j] = inv;
        }
    }
    let mut clamped = [0.0f64; 4];
    let mut sum = 0.0f64;
    for j in 0..s.len as usize {
        let c = js_max(0.0, raw[j]);
        clamped[j] = c;
        sum += c;
    }
    let denom = if sum == 0.0 || sum.is_nan() { 1.0 } else { sum };
    for j in 0..s.len as usize {
        clamped[j] /= denom;
    }
    Some(VolumeHit {
        weights: clamped,
        len: s.len,
        ids: s.ids,
        cell: s.cell,
        nearest: true,
    })
}

struct SurfaceHit {
    cell: u32,
    nearest: bool,
}

fn locate_surface(
    loc: &RLocator,
    simplices: &[RSimplex],
    p: V3,
    snap2: f64,
) -> Option<SurfaceHit> {
    let n = simplices.len();
    let bucket = loc.candidate_bucket(p);
    let cand_len = bucket.map_or(n, |b| b.len());
    for idx in 0..cand_len {
        let si = match bucket {
            Some(b) => b[idx] as usize,
            None => idx,
        };
        let s = &simplices[si];
        if s.len == 2 {
            let a = [s.p[0], s.p[1], s.p[2]];
            let b = [s.p[3], s.p[4], s.p[5]];
            let ab = [b[0] - a[0], b[1] - a[1], b[2] - a[2]];
            let len2 = ab[0] * ab[0] + ab[1] * ab[1] + ab[2] * ab[2];
            if len2 > 0.0 {
                let ap = [p[0] - a[0], p[1] - a[1], p[2] - a[2]];
                let t = js_min(
                    1.0,
                    js_max(
                        0.0,
                        (ap[0] * ab[0] + ap[1] * ab[1] + ap[2] * ab[2]) / len2,
                    ),
                );
                let proj = [
                    a[0] + ab[0] * t,
                    a[1] + ab[1] * t,
                    a[2] + ab[2] * t,
                ];
                let tol = js_max(snap2, 1e-18 * js_max(loc.diag * loc.diag, 0.0));
                if dist2(p, proj) <= tol {
                    return Some(SurfaceHit {
                        cell: s.cell,
                        nearest: false,
                    });
                }
            } else if dist2(p, a) <= snap2 {
                return Some(SurfaceHit {
                    cell: s.cell,
                    nearest: false,
                });
            }
            continue;
        }
        if contains_simplex(s, p).is_some() {
            return Some(SurfaceHit {
                cell: s.cell,
                nearest: false,
            });
        }
    }
    let best = loc.nearest(simplices, p)?;
    Some(SurfaceHit {
        cell: simplices[best].cell,
        nearest: true,
    })
}

struct Lookup {
    index: NodeIndex,
    values: Vec<f64>,
    components: usize,
}

impl Lookup {
    fn has(&self, id: i32) -> bool {
        self.index.get(id).is_some()
    }

    fn get(&self, id: i32, k: usize) -> f64 {
        match self.index.get(id) {
            Some(row) => {
                let r = row as usize;
                self.values
                    .get(r * self.components + k)
                    .copied()
                    .unwrap_or(f64::NAN)
            }
            None => f64::NAN,
        }
    }
}

struct FieldRec {
    kind: String,
    components: usize,
    key: String,
}

struct FieldResult {
    transferred: bool,
    reason: Option<String>,
    ids: Vec<i32>,
    values: Vec<f64>,
}

struct ComputeOutcome {
    fields: Vec<FieldResult>,
    nearest: u64,
}

#[wasm_bindgen]
pub struct WasmRemeshFields {
    snap2: f64,
    source_node_index: NodeIndex,
    source_coords: Vec<f32>,
    target_node_index: NodeIndex,
    target_node_ids: Vec<i32>,
    target_coords: Vec<f32>,
    source_cells: Vec<SourceCell>,
    target_elemental_cells: Vec<TargetCell>,
    target_conditional_cells: Vec<TargetCell>,
    volume_simplices: Vec<RSimplex>,
    surface_simplices: Vec<RSimplex>,
    fields: Vec<FieldRec>,
    value_maps: FxHashMap<String, Lookup>,
    results: Vec<FieldResult>,
    report_json: String,
    finished: bool,
}

impl WasmRemeshFields {
    fn target_coord(&self, id: i32) -> V3 {
        match self.target_node_index.get(id) {
            Some(idx) => {
                let o = idx as usize * 3;
                [
                    self.target_coords.get(o).copied().unwrap_or(f32::NAN) as f64,
                    self.target_coords
                        .get(o + 1)
                        .copied()
                        .unwrap_or(f32::NAN) as f64,
                    self.target_coords
                        .get(o + 2)
                        .copied()
                        .unwrap_or(f32::NAN) as f64,
                ]
            }
            None => [f64::NAN, f64::NAN, f64::NAN],
        }
    }

    fn compute(&self) -> ComputeOutcome {
        let volume_loc = if !self.volume_simplices.is_empty() {
            RLocator::build(&self.volume_simplices)
        } else {
            None
        };
        let surface_loc = if !self.surface_simplices.is_empty() {
            RLocator::build(&self.surface_simplices)
        } else {
            None
        };
        let mut results = Vec::with_capacity(self.fields.len());
        let mut nearest_fallbacks = 0u64;
        let mut covered_cache: FxHashMap<String, Vec<u32>> = FxHashMap::default();

        for f in &self.fields {
            let dropped = |reason: &str| FieldResult {
                transferred: false,
                reason: Some(reason.to_string()),
                ids: Vec::new(),
                values: Vec::new(),
            };
            let key = &f.key;
            match f.kind.as_str() {
                "Nodal" => {
                    let Some(loc) = volume_loc.as_ref() else {
                        results.push(dropped("the source has no mappable domain cells"));
                        continue;
                    };
                    let src = self.value_maps.get(key);
                    let comps = f.components;
                    let mut values =
                        vec![0.0f64; self.target_node_ids.len().saturating_mul(comps)];
                    for i in 0..self.target_node_ids.len() {
                        let id = self.target_node_ids[i];
                        let p = self.target_coord(id);
                        let Some(hit) =
                            locate_volume(loc, &self.volume_simplices, p, self.snap2)
                        else {
                            for k in 0..comps {
                                if let Some(slot) = values.get_mut(i * comps + k) {
                                    *slot = f64::NAN;
                                }
                            }
                            continue;
                        };
                        if hit.nearest {
                            nearest_fallbacks += 1;
                        }
                        for k in 0..comps {
                            let mut v = 0.0f64;
                            for j in 0..hit.len as usize {
                                let w = hit.weights[j];
                                let val = src.map_or(f64::NAN, |s| s.get(hit.ids[j], k));
                                v += w * val;
                            }
                            if let Some(slot) = values.get_mut(i * comps + k) {
                                *slot = v;
                            }
                        }
                    }
                    if values.iter().any(|v| v.is_nan()) {
                        results.push(dropped(
                            "some nodes reference data the source does not cover",
                        ));
                    } else {
                        results.push(FieldResult {
                            transferred: true,
                            reason: None,
                            ids: Vec::new(),
                            values,
                        });
                    }
                }
                "Elemental" | "Conditional" => {
                    let is_conditional = f.kind == "Conditional";
                    let loc = if is_conditional {
                        surface_loc.as_ref()
                    } else {
                        volume_loc.as_ref()
                    };
                    let Some(loc) = loc else {
                        results.push(dropped(if is_conditional {
                            "the source has no mappable Conditions"
                        } else {
                            "the source has no mappable domain cells"
                        }));
                        continue;
                    };
                    let target_cells = if is_conditional {
                        &self.target_conditional_cells
                    } else {
                        &self.target_elemental_cells
                    };
                    if target_cells.is_empty() {
                        results.push(dropped(if is_conditional {
                            "the remeshed mesh has no Conditions to receive it"
                        } else {
                            "the remeshed mesh has no cells to receive it"
                        }));
                        continue;
                    }
                    let covered = covered_cache.entry(key.clone()).or_insert_with(|| {
                        let mut list = Vec::new();
                        if let Some(lookup) = self.value_maps.get(key) {
                            for (ci, cell) in self.source_cells.iter().enumerate() {
                                if lookup.has(cell.entity_id) {
                                    list.push(ci as u32);
                                }
                            }
                        }
                        list
                    });
                    if covered.is_empty() {
                        results.push(dropped("the source covers no cell with this field"));
                        continue;
                    }
                    let src = self.value_maps.get(key);
                    let comps = f.components;
                    let mut ids: Vec<i32> = Vec::new();
                    let mut values: Vec<f64> = Vec::new();
                    let mut covered_nearest: Option<NearestPoint> = None;
                    for t in target_cells {
                        let mut ci: i32 = -1;
                        let mut nearest = false;
                        if is_conditional {
                            if let Some(hit) = locate_surface(
                                loc,
                                &self.surface_simplices,
                                t.centroid,
                                self.snap2,
                            ) {
                                ci = hit.cell as i32;
                                nearest = hit.nearest;
                            }
                        } else if let Some(hit) = locate_volume(
                            loc,
                            &self.volume_simplices,
                            t.centroid,
                            self.snap2,
                        ) {
                            ci = hit.cell as i32;
                            nearest = hit.nearest;
                        }
                        let mut ref_id = if ci >= 0 {
                            self.source_cells[ci as usize].entity_id
                        } else {
                            -1
                        };
                        let has_ref = ci >= 0 && src.map_or(false, |s| s.has(ref_id));
                        if !has_ref {
                            let index = covered_nearest.get_or_insert_with(|| {
                                NearestPoint::build(
                                    covered.iter().map(|&cj| self.source_cells[cj as usize].centroid).collect(),
                                )
                            });
                            let Some(at) = index.find(t.centroid) else {
                                continue;
                            };
                            ref_id = self.source_cells[covered[at] as usize].entity_id;
                            nearest = true;
                        }
                        if nearest {
                            nearest_fallbacks += 1;
                        }
                        ids.push(t.entity_id);
                        for k in 0..comps {
                            let v = src.map_or(f64::NAN, |s| s.get(ref_id, k));
                            values.push(v);
                        }
                    }
                    if ids.is_empty() {
                        results.push(dropped("no target cell resolved to a covered source cell"));
                    } else {
                        results.push(FieldResult {
                            transferred: true,
                            reason: None,
                            ids,
                            values,
                        });
                    }
                }
                other => {
                    results.push(FieldResult {
                        transferred: false,
                        reason: Some(format!("kind \"{}\" has no mapping", other)),
                        ids: Vec::new(),
                        values: Vec::new(),
                    });
                }
            }
        }
        ComputeOutcome {
            fields: results,
            nearest: nearest_fallbacks,
        }
    }
}

#[wasm_bindgen]
impl WasmRemeshFields {
    #[wasm_bindgen(constructor)]
    pub fn new(
        meta_json: String,
        source_node_ids: &[i32],
        source_coords: &[f32],
        target_node_ids: &[i32],
        target_coords: &[f32],
    ) -> Result<WasmRemeshFields, JsValue> {
        let meta: serde_json::Value =
            serde_json::from_str(&meta_json).map_err(|e| JsValue::from_str(&e.to_string()))?;
        let snap2 = meta["snap2"].as_f64().unwrap_or(0.0);
        Ok(WasmRemeshFields {
            snap2,
            source_node_index: NodeIndex::new(source_node_ids),
            source_coords: source_coords.to_vec(),
            target_node_index: NodeIndex::new(target_node_ids),
            target_node_ids: target_node_ids.to_vec(),
            target_coords: target_coords.to_vec(),
            source_cells: Vec::new(),
            target_elemental_cells: Vec::new(),
            target_conditional_cells: Vec::new(),
            volume_simplices: Vec::new(),
            surface_simplices: Vec::new(),
            fields: Vec::new(),
            value_maps: FxHashMap::default(),
            results: Vec::new(),
            report_json: "{}".to_string(),
            finished: false,
        })
    }

    #[wasm_bindgen(js_name = addSourceBlock)]
    pub fn add_source_block(
        &mut self,
        kind: &str,
        vtk_type: i32,
        count: usize,
        stride: usize,
        entity_ids: &[i32],
        connectivity: &[i32],
    ) {
        let is_conditions = kind == "Conditions";
        let vtk_opt = if vtk_type < 0 { None } else { Some(vtk_type) };
        self.source_cells.reserve(count);
        self.volume_simplices.reserve(count);
        let mut corner_ids: Vec<i32> = Vec::with_capacity(stride);
        let mut corner_pts: Vec<V3> = Vec::with_capacity(stride);
        for c in 0..count {
            let base = c.saturating_mul(stride);
            corner_ids.clear();
            corner_pts.clear();
            let mut sum = [0.0f64; 3];
            for k in 0..stride {
                let id = connectivity.get(base + k).copied();
                let pt = match id.and_then(|id| self.source_node_index.get(id)) {
                    Some(idx) => {
                        let o = idx as usize * 3;
                        [
                            self.source_coords.get(o).copied().unwrap_or(f32::NAN) as f64,
                            self.source_coords
                                .get(o + 1)
                                .copied()
                                .unwrap_or(f32::NAN) as f64,
                            self.source_coords
                                .get(o + 2)
                                .copied()
                                .unwrap_or(f32::NAN) as f64,
                        ]
                    }
                    None => [f64::NAN, f64::NAN, f64::NAN],
                };
                corner_ids.push(id.unwrap_or(0));
                corner_pts.push(pt);
                sum[0] += pt[0];
                sum[1] += pt[1];
                sum[2] += pt[2];
            }
            let n = corner_pts.len().max(1) as f64;
            let ci = self.source_cells.len() as u32;
            self.source_cells.push(SourceCell {
                entity_id: entity_ids.get(c).copied().unwrap_or(0),
                centroid: [sum[0] / n, sum[1] / n, sum[2] / n],
            });
            if corner_pts.iter().any(|p| !p[0].is_finite()) {
                continue;
            }
            match r_decomp_for(vtk_opt) {
                Some(RDecomp::Tets(table)) => {
                    for t in table.iter() {
                        push_rsimplex(
                            &mut self.volume_simplices,
                            &corner_pts,
                            &corner_ids,
                            t,
                            ci,
                        );
                    }
                }
                Some(RDecomp::Tris(table)) => {
                    for t in table.iter() {
                        push_rsimplex(
                            &mut self.volume_simplices,
                            &corner_pts,
                            &corner_ids,
                            t,
                            ci,
                        );
                        if is_conditions {
                            push_rsimplex(
                                &mut self.surface_simplices,
                                &corner_pts,
                                &corner_ids,
                                t,
                                ci,
                            );
                        }
                    }
                }
                None => {
                    if is_conditions
                        && (vtk_type == 3 || vtk_type < 0)
                        && corner_pts.len() == 2
                    {
                        push_rsimplex(
                            &mut self.surface_simplices,
                            &corner_pts,
                            &corner_ids,
                            &[0, 1],
                            ci,
                        );
                    }
                }
            }
        }
    }

    #[wasm_bindgen(js_name = addTargetBlock)]
    pub fn add_target_block(
        &mut self,
        kind: &str,
        count: usize,
        stride: usize,
        entity_ids: &[i32],
        connectivity: &[i32],
    ) {
        let is_conditions = kind == "Conditions";
        self.target_elemental_cells.reserve(count);
        if is_conditions {
            self.target_conditional_cells.reserve(count);
        }
        for c in 0..count {
            let base = c.saturating_mul(stride);
            let mut sum = [0.0f64; 3];
            let mut n = 0usize;
            for k in 0..stride {
                let id = connectivity.get(base + k).copied().unwrap_or(i32::MIN);
                let p = self.target_coord(id);
                if !p[0].is_finite() {
                    continue;
                }
                sum[0] += p[0];
                sum[1] += p[1];
                sum[2] += p[2];
                n += 1;
            }
            if n == 0 {
                continue;
            }
            let cell = TargetCell {
                entity_id: entity_ids.get(c).copied().unwrap_or(0),
                centroid: [sum[0] / n as f64, sum[1] / n as f64, sum[2] / n as f64],
            };
            self.target_elemental_cells.push(cell.clone());
            if is_conditions {
                self.target_conditional_cells.push(cell);
            }
        }
    }

    #[wasm_bindgen(js_name = addField)]
    pub fn add_field(
        &mut self,
        kind: &str,
        variable: &str,
        components: usize,
        ids: &[i32],
        values: Vec<f64>,
    ) {
        let key = format!("{}:{}", kind, variable);
        self.value_maps.insert(
            key.clone(),
            Lookup {
                index: NodeIndex::new(ids),
                values,
                components,
            },
        );
        self.fields.push(FieldRec {
            kind: kind.to_string(),
            components,
            key,
        });
    }

    #[wasm_bindgen(js_name = finish)]
    pub fn finish(&mut self) {
        if self.finished {
            return;
        }
        self.finished = true;
        let outcome = self.compute();
        let fields_json: Vec<serde_json::Value> = outcome
            .fields
            .iter()
            .map(|r| {
                if r.transferred {
                    json!({ "transferred": true })
                } else {
                    json!({
                        "transferred": false,
                        "reason": r.reason.clone().unwrap_or_default(),
                    })
                }
            })
            .collect();
        self.report_json = json!({
            "nearestFallbacks": outcome.nearest,
            "fields": fields_json,
        })
        .to_string();
        self.results = outcome.fields;
    }

    #[wasm_bindgen(js_name = resultJson)]
    pub fn result_json(&self) -> String {
        self.report_json.clone()
    }

    #[wasm_bindgen(js_name = fieldIds)]
    pub fn field_ids(&self, index: usize) -> js_sys::Int32Array {
        js_sys::Int32Array::from(
            self.results
                .get(index)
                .map(|r| r.ids.as_slice())
                .unwrap_or(&[]),
        )
    }

    #[wasm_bindgen(js_name = fieldValues)]
    pub fn field_values(&self, index: usize) -> js_sys::Float64Array {
        js_sys::Float64Array::from(
            self.results
                .get(index)
                .map(|r| r.values.as_slice())
                .unwrap_or(&[]),
        )
    }
}

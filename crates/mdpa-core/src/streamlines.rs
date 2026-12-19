//! Steady streamline tracing (cell locator + RK4 arc-length integration),
//! mirroring `traceStreamlines` / `cellLocator.ts` in
//! `src/parser/streamlines.ts` (roadmap item 87 follow-up).

use crate::fxhash::{FxHashMap, NodeIndex};
use wasm_bindgen::prelude::*;

type V3 = [f64; 3];

const CONTAIN_EPS: f64 = 1e-9;
const MAX_HALVINGS: usize = 6;

const TERM_MAX_LENGTH: u32 = 0;
const TERM_MAX_STEPS: u32 = 1;
const TERM_LEFT_DOMAIN: u32 = 2;
const TERM_STAGNATION: u32 = 3;
const TERM_MISSING_DATA: u32 = 4;
const TERM_SEED_OUTSIDE: u32 = 5;
const TERM_IMMEDIATE_STOP: u32 = 6;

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

enum Decomp {
    Tris(&'static [[u8; 3]]),
    Tets(&'static [[u8; 4]]),
}

fn decomp_for(cell_type: Option<i32>) -> Option<Decomp> {
    match cell_type? {
        5 | 22 => Some(Decomp::Tris(TRI_TRIS)),
        9 | 23 | 28 => Some(Decomp::Tris(QUAD_TRIS)),
        10 | 24 => Some(Decomp::Tets(TET_TETS)),
        14 | 27 => Some(Decomp::Tets(PYRAMID_TETS)),
        13 | 26 => Some(Decomp::Tets(WEDGE_TETS)),
        12 | 25 | 29 => Some(Decomp::Tets(HEX_TETS)),
        _ => None,
    }
}

fn sub(a: V3, b: V3) -> V3 {
    [a[0] - b[0], a[1] - b[1], a[2] - b[2]]
}
fn dot(a: V3, b: V3) -> f64 {
    a[0] * b[0] + a[1] * b[1] + a[2] * b[2]
}
fn cross(a: V3, b: V3) -> V3 {
    [
        a[1] * b[2] - a[2] * b[1],
        a[2] * b[0] - a[0] * b[2],
        a[0] * b[1] - a[1] * b[0],
    ]
}
fn hypot3(a: f64, b: f64, c: f64) -> f64 {
    a.hypot(b).hypot(c)
}

fn tet_weights(p: V3, a: V3, b: V3, c: V3, d: V3) -> Option<[f64; 4]> {
    let v0 = sub(b, a);
    let v1 = sub(c, a);
    let v2 = sub(d, a);
    let det = dot(v0, cross(v1, v2));
    if !(det.abs() > 0.0) {
        return None;
    }
    let vp = sub(p, a);
    let w1 = dot(vp, cross(v1, v2)) / det;
    let w2 = dot(v0, cross(vp, v2)) / det;
    let w3 = dot(v0, cross(v1, vp)) / det;
    Some([1.0 - w1 - w2 - w3, w1, w2, w3])
}

fn tri_weights(p: V3, a: V3, b: V3, c: V3) -> Option<[f64; 3]> {
    let n = cross(sub(b, a), sub(c, a));
    let nn = dot(n, n);
    if !(nn > 0.0) {
        return None;
    }
    let w0 = dot(cross(sub(b, p), sub(c, p)), n) / nn;
    let w1 = dot(cross(sub(c, p), sub(a, p)), n) / nn;
    Some([w0, w1, 1.0 - w0 - w1])
}

#[derive(Clone)]
struct Simplex {
    p: [f64; 12],
    min: V3,
    max: V3,
    diag2: f64,
    ids: [i32; 4],
    len: u8,
}

struct Locator {
    cell: f64,
    min: V3,
    nx: i64,
    ny: i64,
    nz: i64,
    buckets: FxHashMap<i64, Vec<u32>>,
}

impl Locator {
    #[inline]
    fn key(&self, ix: i64, iy: i64, iz: i64) -> i64 {
        (ix * self.ny + iy) * self.nz + iz
    }
}

fn js_max(a: f64, b: f64) -> f64 {
    if a.is_nan() || b.is_nan() {
        f64::NAN
    } else if a > b {
        a
    } else {
        b
    }
}

fn js_min(a: f64, b: f64) -> f64 {
    if a.is_nan() || b.is_nan() {
        f64::NAN
    } else if a < b {
        a
    } else {
        b
    }
}

#[derive(Clone, Copy)]
struct BlockMeta {
    vtk: Option<i32>,
    count: usize,
    stride: usize,
}

#[derive(Clone, Copy, PartialEq, Eq)]
enum SampleStatus {
    Ok,
    Outside,
    Missing,
}

#[derive(Clone, Copy, PartialEq, Eq)]
enum TangentStatus {
    Ok,
    Outside,
    Missing,
    Stagnant,
}

#[wasm_bindgen]
pub struct WasmStreamlineTracer {
    node_index: NodeIndex,
    coords: Vec<f32>,
    field_row: NodeIndex,
    field_values: Vec<f64>,
    field_components: usize,
    block_metas: Vec<BlockMeta>,
    tets: Vec<Simplex>,
    tris: Vec<Simplex>,
    locator: Option<Locator>,
    simplex_count: usize,
    max_steps: usize,
    max_length: f64,
    step_fraction: f64,
    speed_tolerance: f64,
    v: V3,
    cell_size: f64,
    last_is_line: bool,
    last_termination: u32,
    last_points: Vec<f64>,
    last_speed: Vec<f64>,
    last_velocity: Vec<f64>,
    last_arclength: Vec<f64>,
    error_message: Option<String>,
    finished: bool,
}

impl WasmStreamlineTracer {
    fn build_simplex(corners: &[i32], pts: &[V3], t: &[u8], out: &mut Vec<Simplex>) {
        let len = t.len();
        let mut p = [0.0f64; 12];
        let mut min = [f64::INFINITY; 3];
        let mut max = [f64::NEG_INFINITY; 3];
        let mut ids = [0i32; 4];
        for (j, &k) in t.iter().enumerate() {
            let idx = k as usize;
            let pt = pts[idx];
            p[j * 3] = pt[0];
            p[j * 3 + 1] = pt[1];
            p[j * 3 + 2] = pt[2];
            ids[j] = corners[idx];
            for a in 0..3 {
                if pt[a] < min[a] {
                    min[a] = pt[a];
                }
                if pt[a] > max[a] {
                    max[a] = pt[a];
                }
            }
        }
        let diag2 = (max[0] - min[0]).powi(2)
            + (max[1] - min[1]).powi(2)
            + (max[2] - min[2]).powi(2);
        out.push(Simplex {
            p,
            min,
            max,
            diag2,
            ids,
            len: len as u8,
        });
    }

    fn build_locator_from_simplices(simplices: &[Simplex]) -> Result<Locator, String> {
        if simplices.is_empty() {
            return Err("The mesh has no cell with an interior (triangle, quad or volume cell) to interpolate in.".to_string());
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
            return Err("The mesh has no cell with an interior (triangle, quad or volume cell) to interpolate in.".to_string());
        }
        let nx = js_max(1.0, (ext[0] / h).ceil()) as i64;
        let ny = js_max(1.0, (ext[1] / h).ceil()) as i64;
        let nz = js_max(1.0, (ext[2] / h).ceil()) as i64;
        let mut loc = Locator {
            cell: h,
            min: bmin,
            nx,
            ny,
            nz,
            buckets: FxHashMap::with_capacity_and_hasher(simplices.len(), Default::default()),
        };
        for (si, s) in simplices.iter().enumerate() {
            let lo = [
                js_max(0.0, ((s.min[0] - bmin[0]) / h).floor()) as i64,
                js_max(0.0, ((s.min[1] - bmin[1]) / h).floor()) as i64,
                js_max(0.0, ((s.min[2] - bmin[2]) / h).floor()) as i64,
            ];
            let hi = [
                js_min((nx - 1) as f64, ((s.max[0] - bmin[0]) / h).floor()) as i64,
                js_min((ny - 1) as f64, ((s.max[1] - bmin[1]) / h).floor()) as i64,
                js_min((nz - 1) as f64, ((s.max[2] - bmin[2]) / h).floor()) as i64,
            ];
            if lo[0] > hi[0] || lo[1] > hi[1] || lo[2] > hi[2] {
                continue;
            }
            for ix in lo[0]..=hi[0] {
                for iy in lo[1]..=hi[1] {
                    for iz in lo[2]..=hi[2] {
                        let k = loc.key(ix, iy, iz);
                        loc.buckets.entry(k).or_default().push(si as u32);
                    }
                }
            }
        }
        Ok(loc)
    }

    fn collect_block(
        &mut self,
        vtk_type: Option<i32>,
        count: usize,
        stride: usize,
        connectivity: &[i32],
    ) {
        let Some(decomp) = decomp_for(vtk_type) else {
            return;
        };
        if stride == 0 {
            return;
        }
        for c in 0..count {
            let base = c * stride;
            let mut corners = [0i32; 8];
            let mut pts = [[0.0f64; 3]; 8];
            let mut ok = true;
            for k in 0..stride {
                let Some(&id) = connectivity.get(base + k) else {
                    ok = false;
                    break;
                };
                let Some(idx) = self.node_index.get(id) else {
                    ok = false;
                    break;
                };
                let o = idx as usize * 3;
                let p = [
                    self.coords.get(o).copied().unwrap_or(f32::NAN) as f64,
                    self.coords.get(o + 1).copied().unwrap_or(f32::NAN) as f64,
                    self.coords.get(o + 2).copied().unwrap_or(f32::NAN) as f64,
                ];
                if k < 8 {
                    corners[k] = id;
                    pts[k] = p;
                }
            }
            if !ok {
                continue;
            }
            match &decomp {
                Decomp::Tets(table) => {
                    for t in table.iter() {
                        Self::build_simplex(&corners, &pts, t, &mut self.tets);
                    }
                }
                Decomp::Tris(table) => {
                    for t in table.iter() {
                        Self::build_simplex(&corners, &pts, t, &mut self.tris);
                    }
                }
            }
        }
    }

    fn locate_hit(&self, p: V3) -> Option<(usize, [f64; 4], u8)> {
        let loc = self.locator.as_ref()?;
        for a in 0..3 {
            if !p[a].is_finite() {
                return None;
            }
        }
        let slack = loc.cell * 1e-6;
        let lim = [loc.nx as f64, loc.ny as f64, loc.nz as f64];
        for a in 0..3 {
            if p[a] < loc.min[a] - slack || p[a] > loc.min[a] + lim[a] * loc.cell + slack {
                return None;
            }
        }
        let ix = js_min(
            (loc.nx - 1) as f64,
            js_max(0.0, ((p[0] - loc.min[0]) / loc.cell).floor()),
        ) as i64;
        let iy = js_min(
            (loc.ny - 1) as f64,
            js_max(0.0, ((p[1] - loc.min[1]) / loc.cell).floor()),
        ) as i64;
        let iz = js_min(
            (loc.nz - 1) as f64,
            js_max(0.0, ((p[2] - loc.min[2]) / loc.cell).floor()),
        ) as i64;
        let key = loc.key(ix, iy, iz);
        let bucket = loc.buckets.get(&key)?;
        let simplices = if self.tets.is_empty() {
            &self.tris
        } else {
            &self.tets
        };
        for &si in bucket {
            let s = &simplices[si as usize];
            let len = s.len as usize;
            let a = [s.p[0], s.p[1], s.p[2]];
            let b = [s.p[3], s.p[4], s.p[5]];
            let c = [s.p[6], s.p[7], s.p[8]];
            let weights = if len == 4 {
                let d = [s.p[9], s.p[10], s.p[11]];
                let Some(w) = tet_weights(p, a, b, c, d) else {
                    continue;
                };
                if !w.iter().all(|x| *x >= -CONTAIN_EPS) {
                    continue;
                }
                w
            } else if len == 3 {
                let Some(w3) = tri_weights(p, a, b, c) else {
                    continue;
                };
                if !w3.iter().all(|x| *x >= -CONTAIN_EPS) {
                    continue;
                }
                [w3[0], w3[1], w3[2], 0.0]
            } else {
                continue;
            };
            return Some((si as usize, weights, len as u8));
        }
        None
    }

    fn sample(&mut self, p: V3) -> SampleStatus {
        let Some((si, weights, len)) = self.locate_hit(p) else {
            return SampleStatus::Outside;
        };
        let simplices = if self.tets.is_empty() {
            &self.tris
        } else {
            &self.tets
        };
        let s = &simplices[si];
        let ids = s.ids;
        let diag2 = s.diag2;
        let c = self.field_components;
        let mut x = 0.0f64;
        let mut y = 0.0f64;
        let mut z = 0.0f64;
        for k in 0..len as usize {
            let id = ids[k];
            let Some(row) = self.field_row.get(id) else {
                return SampleStatus::Missing;
            };
            let row = row as usize;
            let a = self.field_values.get(row * c).copied().unwrap_or(f64::NAN);
            let b = self
                .field_values
                .get(row * c + 1)
                .copied()
                .unwrap_or(f64::NAN);
            let d = if c == 3 {
                self.field_values
                    .get(row * c + 2)
                    .copied()
                    .unwrap_or(f64::NAN)
            } else {
                0.0
            };
            if !a.is_finite() || !b.is_finite() || !d.is_finite() {
                return SampleStatus::Missing;
            }
            let w = weights[k];
            x += w * a;
            y += w * b;
            z += w * d;
        }
        self.v = [x, y, z];
        self.cell_size = diag2.sqrt();
        SampleStatus::Ok
    }

    fn tangent(&mut self, p: V3, sign: f64, out: &mut V3) -> TangentStatus {
        match self.sample(p) {
            SampleStatus::Outside => return TangentStatus::Outside,
            SampleStatus::Missing => return TangentStatus::Missing,
            SampleStatus::Ok => {}
        }
        let v = self.v;
        let speed = hypot3(v[0], v[1], v[2]);
        if !(speed > self.speed_tolerance) || speed == 0.0 {
            return TangentStatus::Stagnant;
        }
        out[0] = (sign * v[0]) / speed;
        out[1] = (sign * v[1]) / speed;
        out[2] = (sign * v[2]) / speed;
        TangentStatus::Ok
    }

    fn trace_seed_inner(&mut self, sign: i32, seed: V3) {
        self.last_is_line = false;
        self.last_points.clear();
        self.last_speed.clear();
        self.last_velocity.clear();
        self.last_arclength.clear();
        let start = self.sample(seed);
        if start != SampleStatus::Ok {
            self.last_termination = if start == SampleStatus::Outside {
                TERM_SEED_OUTSIDE
            } else {
                TERM_MISSING_DATA
            };
            return;
        }
        let speed0 = hypot3(self.v[0], self.v[1], self.v[2]);
        if !(speed0 > self.speed_tolerance) {
            self.last_termination = TERM_IMMEDIATE_STOP;
            return;
        }
        let mut pts: Vec<f64> = vec![seed[0], seed[1], seed[2]];
        let mut spd: Vec<f64> = vec![speed0];
        let mut vel: Vec<f64> = vec![self.v[0], self.v[1], self.v[2]];
        let mut arc: Vec<f64> = vec![0.0];
        let mut p = seed;
        let mut length = 0.0f64;
        let mut steps = 0usize;
        let termination: u32;
        let sign_f = sign as f64;
        loop {
            if steps >= self.max_steps {
                termination = TERM_MAX_STEPS;
                break;
            }
            if length >= self.max_length * (1.0 - 1e-12) {
                termination = TERM_MAX_LENGTH;
                break;
            }
            let _ = self.sample(p);
            let h0 = js_min(
                self.step_fraction * self.cell_size,
                self.max_length - length,
            );
            let mut h = h0;
            let mut failure = TangentStatus::Ok;
            let mut done = false;
            let mut h_used = 0.0f64;
            let mut next_p = [0.0f64; 3];
            let mut attempt = 0usize;
            while attempt <= MAX_HALVINGS && !done {
                let mut k1 = [0.0f64; 3];
                let mut k2 = [0.0f64; 3];
                let mut k3 = [0.0f64; 3];
                let mut k4 = [0.0f64; 3];
                let t1 = self.tangent(p, sign_f, &mut k1);
                failure = t1;
                if t1 != TangentStatus::Ok {
                    break;
                }
                let probe2 = [
                    p[0] + 0.5 * h * k1[0],
                    p[1] + 0.5 * h * k1[1],
                    p[2] + 0.5 * h * k1[2],
                ];
                let t2 = self.tangent(probe2, sign_f, &mut k2);
                failure = t2;
                if t2 == TangentStatus::Ok {
                    let probe3 = [
                        p[0] + 0.5 * h * k2[0],
                        p[1] + 0.5 * h * k2[1],
                        p[2] + 0.5 * h * k2[2],
                    ];
                    let t3 = self.tangent(probe3, sign_f, &mut k3);
                    failure = t3;
                    if t3 == TangentStatus::Ok {
                        let probe4 = [
                            p[0] + h * k3[0],
                            p[1] + h * k3[1],
                            p[2] + h * k3[2],
                        ];
                        let t4 = self.tangent(probe4, sign_f, &mut k4);
                        failure = t4;
                        if t4 == TangentStatus::Ok {
                            next_p = [
                                p[0] + (h / 6.0) * (k1[0] + 2.0 * k2[0] + 2.0 * k3[0] + k4[0]),
                                p[1] + (h / 6.0) * (k1[1] + 2.0 * k2[1] + 2.0 * k3[1] + k4[1]),
                                p[2] + (h / 6.0) * (k1[2] + 2.0 * k2[2] + 2.0 * k3[2] + k4[2]),
                            ];
                            let end = self.sample(next_p);
                            if end != SampleStatus::Ok {
                                failure = match end {
                                    SampleStatus::Outside => TangentStatus::Outside,
                                    SampleStatus::Missing => TangentStatus::Missing,
                                    SampleStatus::Ok => TangentStatus::Ok,
                                };
                            } else {
                                done = true;
                                h_used = h;
                            }
                        }
                    }
                }
                attempt += 1;
                h /= 2.0;
            }
            if !done {
                termination = match failure {
                    TangentStatus::Outside => TERM_LEFT_DOMAIN,
                    TangentStatus::Missing => TERM_MISSING_DATA,
                    _ => TERM_STAGNATION,
                };
                break;
            }
            length += h_used;
            steps += 1;
            p = next_p;
            let s = hypot3(self.v[0], self.v[1], self.v[2]);
            pts.push(p[0]);
            pts.push(p[1]);
            pts.push(p[2]);
            spd.push(s);
            vel.push(self.v[0]);
            vel.push(self.v[1]);
            vel.push(self.v[2]);
            arc.push(length);
            if !(s > self.speed_tolerance) {
                termination = TERM_STAGNATION;
                break;
            }
        }
        if pts.len() < 6 {
            self.last_termination = termination;
            return;
        }
        self.last_is_line = true;
        self.last_termination = termination;
        self.last_points = pts;
        self.last_speed = spd;
        self.last_velocity = vel;
        self.last_arclength = arc;
    }
}

#[wasm_bindgen]
impl WasmStreamlineTracer {
    #[wasm_bindgen(constructor)]
    pub fn new(
        meta_json: String,
        node_ids: &[i32],
        coords: &[f32],
        field_ids: &[i32],
        field_values: &[f64],
    ) -> Result<WasmStreamlineTracer, JsValue> {
        let meta: serde_json::Value =
            serde_json::from_str(&meta_json).map_err(|e| JsValue::from_str(&e.to_string()))?;
        let field_components = meta["fieldComponents"].as_u64().unwrap_or(1) as usize;
        let max_steps = meta["maxSteps"].as_u64().unwrap_or(2000) as usize;
        let max_length = meta["maxLength"].as_f64().unwrap_or(1.0);
        let step_fraction = meta["stepFraction"].as_f64().unwrap_or(0.25);
        let speed_tolerance = meta["speedTolerance"].as_f64().unwrap_or(0.0);
        let mut block_metas = Vec::new();
        let mut tet_cap = 0usize;
        let mut tri_cap = 0usize;
        if let Some(arr) = meta["blocks"].as_array() {
            for b in arr {
                let vtk = if b["vtkCellType"].is_null() {
                    None
                } else {
                    b["vtkCellType"].as_i64().map(|v| v as i32)
                };
                let count = b["count"].as_u64().unwrap_or(0) as usize;
                let stride = b["stride"].as_u64().unwrap_or(0) as usize;
                if let Some(d) = decomp_for(vtk) {
                    match d {
                        Decomp::Tets(t) => {
                            tet_cap =
                                tet_cap.saturating_add(count.saturating_mul(t.len()));
                        }
                        Decomp::Tris(t) => {
                            tri_cap =
                                tri_cap.saturating_add(count.saturating_mul(t.len()));
                        }
                    }
                }
                block_metas.push(BlockMeta {
                    vtk,
                    count,
                    stride,
                });
            }
        }
        Ok(WasmStreamlineTracer {
            node_index: NodeIndex::new(node_ids),
            coords: coords.to_vec(),
            field_row: NodeIndex::new(field_ids),
            field_values: field_values.to_vec(),
            field_components,
            block_metas,
            tets: Vec::with_capacity(tet_cap),
            tris: Vec::with_capacity(tri_cap),
            locator: None,
            simplex_count: 0,
            max_steps,
            max_length,
            step_fraction,
            speed_tolerance,
            v: [0.0, 0.0, 0.0],
            cell_size: 0.0,
            last_is_line: false,
            last_termination: TERM_MAX_STEPS,
            last_points: Vec::new(),
            last_speed: Vec::new(),
            last_velocity: Vec::new(),
            last_arclength: Vec::new(),
            error_message: None,
            finished: false,
        })
    }

    #[wasm_bindgen(js_name = addBlock)]
    pub fn add_block(&mut self, index: usize, connectivity: &[i32]) {
        let Some(meta) = self.block_metas.get(index).copied() else {
            return;
        };
        self.collect_block(meta.vtk, meta.count, meta.stride, connectivity);
    }

    #[wasm_bindgen(js_name = finish)]
    pub fn finish(&mut self) {
        if self.finished {
            return;
        }
        self.finished = true;
        let use_tets = !self.tets.is_empty();
        let simplices = if use_tets { &self.tets } else { &self.tris };
        self.simplex_count = simplices.len();
        match Self::build_locator_from_simplices(simplices) {
            Ok(loc) => {
                self.locator = Some(loc);
            }
            Err(e) => {
                self.error_message = Some(e);
            }
        }
    }

    #[wasm_bindgen(js_name = errorMessage)]
    pub fn error_message(&self) -> String {
        self.error_message.clone().unwrap_or_default()
    }

    #[wasm_bindgen(js_name = traceSeed)]
    pub fn trace_seed(&mut self, sign: i32, sx: f64, sy: f64, sz: f64) -> u32 {
        self.trace_seed_inner(sign, [sx, sy, sz]);
        if self.last_is_line {
            1
        } else {
            0
        }
    }

    #[wasm_bindgen(js_name = lastTermination)]
    pub fn last_termination(&self) -> u32 {
        self.last_termination
    }

    #[wasm_bindgen(js_name = linePoints)]
    pub fn line_points(&self) -> js_sys::Float64Array {
        js_sys::Float64Array::from(self.last_points.as_slice())
    }

    #[wasm_bindgen(js_name = lineSpeed)]
    pub fn line_speed(&self) -> js_sys::Float64Array {
        js_sys::Float64Array::from(self.last_speed.as_slice())
    }

    #[wasm_bindgen(js_name = lineVelocity)]
    pub fn line_velocity(&self) -> js_sys::Float64Array {
        js_sys::Float64Array::from(self.last_velocity.as_slice())
    }

    #[wasm_bindgen(js_name = lineArclength)]
    pub fn line_arclength(&self) -> js_sys::Float64Array {
        js_sys::Float64Array::from(self.last_arclength.as_slice())
    }
}

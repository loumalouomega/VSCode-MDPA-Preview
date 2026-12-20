//! Transient particle tracing (pathlines and streaklines) across a time series
//! of frames, mirroring `traceParticles` in `src/parser/particleTrace.ts`
//! (roadmap item 87 follow-up).

use crate::cell_locator::{
    collect_block, hypot3, js_max, js_min, parse_block_metas, BlockMeta, Locator, Simplex, V3,
};
use crate::fxhash::NodeIndex;
use wasm_bindgen::prelude::*;

const TERM_MAX_LENGTH: u32 = 0;
const TERM_LEFT_DOMAIN: u32 = 2;
const TERM_MISSING_DATA: u32 = 4;
const TERM_SEED_OUTSIDE: u32 = 5;

const NO_LOCATOR_ERROR: &str =
    "The mesh has no cell with an interior (triangle, quad or volume cell) to interpolate in.";

#[derive(Clone, Copy, PartialEq, Eq)]
enum SampleStatus {
    Outside,
    Missing,
}

struct ParticleFrame {
    time: f64,
    field_components: usize,
    field_row: NodeIndex,
    field_values: Vec<f64>,
    simplices: Vec<Simplex>,
    locator: Locator,
}

impl ParticleFrame {
    fn sample_velocity(&self, p: V3) -> Result<V3, SampleStatus> {
        let Some((si, weights, len)) = self.locator.locate(&self.simplices, p) else {
            return Err(SampleStatus::Outside);
        };
        let s = &self.simplices[si];
        let c = self.field_components;
        let mut vx = 0.0f64;
        let mut vy = 0.0f64;
        let mut vz = 0.0f64;
        for k in 0..len as usize {
            let id = s.ids[k];
            let Some(row) = self.field_row.get(id) else {
                return Err(SampleStatus::Missing);
            };
            let row = row as usize;
            let ux = self
                .field_values
                .get(row * c)
                .copied()
                .unwrap_or(f64::NAN);
            let uy = self
                .field_values
                .get(row * c + 1)
                .copied()
                .unwrap_or(f64::NAN);
            let uz = if c > 2 {
                self.field_values
                    .get(row * c + 2)
                    .copied()
                    .unwrap_or(f64::NAN)
            } else {
                0.0
            };
            if !ux.is_finite() || !uy.is_finite() || !uz.is_finite() {
                return Err(SampleStatus::Missing);
            }
            let w = weights[k];
            vx += w * ux;
            vy += w * uy;
            vz += w * uz;
        }
        Ok([vx, vy, vz])
    }
}

struct PendingFrame {
    time: f64,
    node_index: NodeIndex,
    coords: Vec<f32>,
    field_components: usize,
    field_row: NodeIndex,
    field_values: Vec<f64>,
    block_metas: Vec<BlockMeta>,
    tets: Vec<Simplex>,
    tris: Vec<Simplex>,
}

enum FrameSlot {
    Empty,
    Pending(PendingFrame),
    Ready(ParticleFrame),
}

struct PathState {
    seed_index: usize,
    pos: V3,
    active: bool,
    termination: u32,
    pts: Vec<f64>,
    rel: Vec<f64>,
    ages: Vec<f64>,
    spd: Vec<f64>,
    vel: Vec<f64>,
}

struct StreakParticle {
    seed_index: usize,
    release_idx: usize,
    release_time: f64,
    pos: V3,
    vel: V3,
    active: bool,
    spawned: bool,
}

struct LineOut {
    seed_index: usize,
    termination: u32,
    points: Vec<f64>,
    release_time: Vec<f64>,
    age: Vec<f64>,
    speed: Vec<f64>,
    velocity: Vec<f64>,
}

fn alpha_at(t: f64, a_time: f64, span: f64) -> f64 {
    if span > 0.0 {
        js_max(0.0, js_min(1.0, (t - a_time) / span))
    } else {
        0.0
    }
}

fn sample_velocity_at_time(
    a: &ParticleFrame,
    b: &ParticleFrame,
    alpha: f64,
    p: V3,
) -> Result<V3, SampleStatus> {
    let va = a.sample_velocity(p)?;
    let vb = b.sample_velocity(p)?;
    let w_a = 1.0 - alpha;
    Ok([
        w_a * va[0] + alpha * vb[0],
        w_a * va[1] + alpha * vb[1],
        w_a * va[2] + alpha * vb[2],
    ])
}

fn rk4_step_time(
    a: &ParticleFrame,
    b: &ParticleFrame,
    t0: f64,
    dt: f64,
    p: V3,
) -> Result<(V3, V3), SampleStatus> {
    let span = b.time - a.time;
    let alpha = |t: f64| alpha_at(t, a.time, span);

    let k1 = sample_velocity_at_time(a, b, alpha(t0), p)?;
    let p2 = [
        p[0] + 0.5 * dt * k1[0],
        p[1] + 0.5 * dt * k1[1],
        p[2] + 0.5 * dt * k1[2],
    ];
    let k2 = sample_velocity_at_time(a, b, alpha(t0 + 0.5 * dt), p2)?;
    let p3 = [
        p[0] + 0.5 * dt * k2[0],
        p[1] + 0.5 * dt * k2[1],
        p[2] + 0.5 * dt * k2[2],
    ];
    let k3 = sample_velocity_at_time(a, b, alpha(t0 + 0.5 * dt), p3)?;
    let p4 = [
        p[0] + dt * k3[0],
        p[1] + dt * k3[1],
        p[2] + dt * k3[2],
    ];
    let k4 = sample_velocity_at_time(a, b, alpha(t0 + dt), p4)?;
    let next_p = [
        p[0] + (dt / 6.0) * (k1[0] + 2.0 * k2[0] + 2.0 * k3[0] + k4[0]),
        p[1] + (dt / 6.0) * (k1[1] + 2.0 * k2[1] + 2.0 * k3[1] + k4[1]),
        p[2] + (dt / 6.0) * (k1[2] + 2.0 * k2[2] + 2.0 * k3[2] + k4[2]),
    ];
    let next_v = sample_velocity_at_time(a, b, alpha(t0 + dt), next_p)?;
    Ok((next_p, next_v))
}

fn step_pathline_inner(
    a: &ParticleFrame,
    b: &ParticleFrame,
    states: &mut [PathState],
    t_cur: f64,
    t_next: f64,
    dt: f64,
    t0: f64,
) {
    for st in states.iter_mut() {
        if !st.active {
            continue;
        }
        match rk4_step_time(a, b, t_cur, dt, st.pos) {
            Ok((next_p, next_v)) => {
                st.pos = next_p;
                st.pts
                    .extend_from_slice(&[next_p[0], next_p[1], next_p[2]]);
                st.rel.push(t0);
                st.ages.push(t_next - t0);
                st.spd.push(hypot3(next_v[0], next_v[1], next_v[2]));
                st.vel.extend_from_slice(&next_v);
            }
            Err(status) => {
                st.active = false;
                st.termination = if status == SampleStatus::Outside {
                    TERM_LEFT_DOMAIN
                } else {
                    TERM_MISSING_DATA
                };
            }
        }
    }
}

fn step_streakline_inner(
    a: &ParticleFrame,
    b: &ParticleFrame,
    particles: &mut [StreakParticle],
    t_cur: f64,
    t_next: f64,
    dt: f64,
) {
    let span = b.time - a.time;
    let a_time = a.time;
    for pt in particles.iter_mut() {
        if !pt.active {
            continue;
        }
        if !pt.spawned {
            if pt.release_time <= t_next + 1e-12 {
                pt.spawned = true;
                let alpha = alpha_at(pt.release_time, a_time, span);
                match sample_velocity_at_time(a, b, alpha, pt.pos) {
                    Ok(v) => pt.vel = v,
                    Err(_) => {
                        pt.active = false;
                        continue;
                    }
                }
                let rem_dt = t_next - pt.release_time;
                if rem_dt > 1e-12 {
                    match rk4_step_time(a, b, pt.release_time, rem_dt, pt.pos) {
                        Ok((next_p, next_v)) => {
                            pt.pos = next_p;
                            pt.vel = next_v;
                        }
                        Err(_) => {
                            pt.active = false;
                            continue;
                        }
                    }
                }
            }
            continue;
        }
        match rk4_step_time(a, b, t_cur, dt, pt.pos) {
            Ok((next_p, next_v)) => {
                pt.pos = next_p;
                pt.vel = next_v;
            }
            Err(_) => {
                pt.active = false;
                continue;
            }
        }
    }
}

#[wasm_bindgen]
pub struct WasmParticleTracer {
    slot0: FrameSlot,
    slot1: FrameSlot,
    path_states: Vec<PathState>,
    path_t0: f64,
    streak_particles: Vec<StreakParticle>,
    streak_seed_count: usize,
    lines: Vec<LineOut>,
}

#[wasm_bindgen]
impl WasmParticleTracer {
    #[wasm_bindgen(constructor)]
    pub fn new() -> WasmParticleTracer {
        WasmParticleTracer {
            slot0: FrameSlot::Empty,
            slot1: FrameSlot::Empty,
            path_states: Vec::new(),
            path_t0: 0.0,
            streak_particles: Vec::new(),
            streak_seed_count: 0,
            lines: Vec::new(),
        }
    }

    #[wasm_bindgen(js_name = beginFrame)]
    pub fn begin_frame(
        &mut self,
        slot: u32,
        time: f64,
        node_ids: &[i32],
        coords: &[f32],
        field_components: u32,
        field_ids: &[i32],
        field_values: &[f64],
        blocks_json: &str,
    ) {
        let blocks: serde_json::Value =
            serde_json::from_str(blocks_json).unwrap_or(serde_json::Value::Null);
        let (block_metas, tet_cap, tri_cap) = parse_block_metas(Some(&blocks));
        let pending = PendingFrame {
            time,
            node_index: NodeIndex::new(node_ids),
            coords: coords.to_vec(),
            field_components: field_components as usize,
            field_row: NodeIndex::new(field_ids),
            field_values: field_values.to_vec(),
            block_metas,
            tets: Vec::with_capacity(tet_cap),
            tris: Vec::with_capacity(tri_cap),
        };
        let dest = if slot == 0 {
            &mut self.slot0
        } else {
            &mut self.slot1
        };
        *dest = FrameSlot::Pending(pending);
    }

    #[wasm_bindgen(js_name = addBlock)]
    pub fn add_block(&mut self, slot: u32, index: usize, connectivity: &[i32]) {
        let dest = if slot == 0 {
            &mut self.slot0
        } else {
            &mut self.slot1
        };
        let FrameSlot::Pending(p) = dest else {
            return;
        };
        let Some(meta) = p.block_metas.get(index).copied() else {
            return;
        };
        collect_block(
            meta.vtk,
            meta.count,
            meta.stride,
            connectivity,
            &p.node_index,
            &p.coords,
            &mut p.tets,
            &mut p.tris,
        );
    }

    #[wasm_bindgen(js_name = finishFrame)]
    pub fn finish_frame(&mut self, slot: u32) -> String {
        let dest = if slot == 0 {
            &mut self.slot0
        } else {
            &mut self.slot1
        };
        if !matches!(dest, FrameSlot::Pending(_)) {
            return "Particle frame was not initialized.".to_string();
        }
        let FrameSlot::Pending(p) = std::mem::replace(dest, FrameSlot::Empty) else {
            return "Particle frame was not initialized.".to_string();
        };
        let PendingFrame {
            time,
            field_components,
            field_row,
            field_values,
            tets,
            tris,
            ..
        } = p;
        let simplices = if !tets.is_empty() { tets } else { tris };
        if simplices.is_empty() {
            return NO_LOCATOR_ERROR.to_string();
        }
        match Locator::build(&simplices) {
            Ok(locator) => {
                *dest = FrameSlot::Ready(ParticleFrame {
                    time,
                    field_components,
                    field_row,
                    field_values,
                    simplices,
                    locator,
                });
                String::new()
            }
            Err(e) => e,
        }
    }

    #[wasm_bindgen(js_name = advanceFrame)]
    pub fn advance_frame(&mut self) {
        std::mem::swap(&mut self.slot0, &mut self.slot1);
    }

    #[wasm_bindgen(js_name = initPathline)]
    pub fn init_pathline(&mut self, seeds: &[f64], t0: f64) {
        let FrameSlot::Ready(frame) = &self.slot0 else {
            return;
        };
        let count = seeds.len() / 3;
        let mut states = Vec::with_capacity(count);
        for idx in 0..count {
            let seed = [seeds[idx * 3], seeds[idx * 3 + 1], seeds[idx * 3 + 2]];
            match frame.sample_velocity(seed) {
                Ok(v0) => {
                    let sp = hypot3(v0[0], v0[1], v0[2]);
                    states.push(PathState {
                        seed_index: idx,
                        pos: seed,
                        active: true,
                        termination: TERM_MAX_LENGTH,
                        pts: vec![seed[0], seed[1], seed[2]],
                        rel: vec![t0],
                        ages: vec![0.0],
                        spd: vec![sp],
                        vel: vec![v0[0], v0[1], v0[2]],
                    });
                }
                Err(status) => {
                    states.push(PathState {
                        seed_index: idx,
                        pos: seed,
                        active: false,
                        termination: if status == SampleStatus::Outside {
                            TERM_SEED_OUTSIDE
                        } else {
                            TERM_MISSING_DATA
                        },
                        pts: Vec::new(),
                        rel: Vec::new(),
                        ages: Vec::new(),
                        spd: Vec::new(),
                        vel: Vec::new(),
                    });
                }
            }
        }
        self.path_states = states;
        self.path_t0 = t0;
    }

    #[wasm_bindgen(js_name = stepPathline)]
    pub fn step_pathline(&mut self, t_cur: f64, t_next: f64, dt: f64) {
        let t0 = self.path_t0;
        let (FrameSlot::Ready(a), FrameSlot::Ready(b)) = (&self.slot0, &self.slot1) else {
            return;
        };
        step_pathline_inner(a, b, &mut self.path_states, t_cur, t_next, dt, t0);
    }

    #[wasm_bindgen(js_name = collectPathline)]
    pub fn collect_pathline(&mut self) {
        let states = std::mem::take(&mut self.path_states);
        let mut lines = Vec::new();
        for st in states {
            if st.pts.len() < 6 {
                continue;
            }
            lines.push(LineOut {
                seed_index: st.seed_index,
                termination: st.termination,
                points: st.pts,
                release_time: st.rel,
                age: st.ages,
                speed: st.spd,
                velocity: st.vel,
            });
        }
        self.lines = lines;
    }

    #[wasm_bindgen(js_name = initStreakline)]
    pub fn init_streakline(
        &mut self,
        seeds: &[f64],
        t_start: f64,
        t_end: f64,
        release_count: u32,
    ) {
        let rc = release_count as usize;
        if rc < 2 {
            return;
        }
        let seed_count = seeds.len() / 3;
        let mut particles = Vec::with_capacity(seed_count.saturating_mul(rc));
        for si in 0..seed_count {
            let seed = [seeds[si * 3], seeds[si * 3 + 1], seeds[si * 3 + 2]];
            for r in 0..rc {
                let tr = t_start + (r as f64 / (rc - 1) as f64) * (t_end - t_start);
                particles.push(StreakParticle {
                    seed_index: si,
                    release_idx: r,
                    release_time: tr,
                    pos: seed,
                    vel: [0.0, 0.0, 0.0],
                    active: true,
                    spawned: false,
                });
            }
        }
        self.streak_particles = particles;
        self.streak_seed_count = seed_count;
    }

    #[wasm_bindgen(js_name = stepStreakline)]
    pub fn step_streakline(&mut self, t_cur: f64, t_next: f64, dt: f64) {
        let (FrameSlot::Ready(a), FrameSlot::Ready(b)) = (&self.slot0, &self.slot1) else {
            return;
        };
        step_streakline_inner(a, b, &mut self.streak_particles, t_cur, t_next, dt);
    }

    #[wasm_bindgen(js_name = collectStreakline)]
    pub fn collect_streakline(&mut self, last_t: f64) {
        let particles = std::mem::take(&mut self.streak_particles);
        let seed_count = self.streak_seed_count;
        let mut lines = Vec::new();
        for si in 0..seed_count {
            let mut group: Vec<&StreakParticle> = particles
                .iter()
                .filter(|p| p.seed_index == si && p.spawned && p.active)
                .collect();
            group.sort_by_key(|p| p.release_idx);
            if group.len() < 2 {
                continue;
            }
            let n = group.len();
            let mut points = Vec::with_capacity(n * 3);
            let mut rel = Vec::with_capacity(n);
            let mut ages = Vec::with_capacity(n);
            let mut spd = Vec::with_capacity(n);
            let mut vel = Vec::with_capacity(n * 3);
            for p in group {
                points.extend_from_slice(&p.pos);
                rel.push(p.release_time);
                ages.push(js_max(0.0, last_t - p.release_time));
                spd.push(hypot3(p.vel[0], p.vel[1], p.vel[2]));
                vel.extend_from_slice(&p.vel);
            }
            lines.push(LineOut {
                seed_index: si,
                termination: TERM_MAX_LENGTH,
                points,
                release_time: rel,
                age: ages,
                speed: spd,
                velocity: vel,
            });
        }
        self.lines = lines;
    }

    #[wasm_bindgen(js_name = lineCount)]
    pub fn line_count(&self) -> u32 {
        self.lines.len() as u32
    }

    #[wasm_bindgen(js_name = lineSeedIndex)]
    pub fn line_seed_index(&self, index: usize) -> i32 {
        self.lines.get(index).map(|l| l.seed_index as i32).unwrap_or(-1)
    }

    #[wasm_bindgen(js_name = lineTermination)]
    pub fn line_termination(&self, index: usize) -> u32 {
        self.lines.get(index).map(|l| l.termination).unwrap_or(0)
    }

    #[wasm_bindgen(js_name = linePoints)]
    pub fn line_points(&self, index: usize) -> js_sys::Float64Array {
        js_sys::Float64Array::from(
            self.lines
                .get(index)
                .map(|l| l.points.as_slice())
                .unwrap_or(&[]),
        )
    }

    #[wasm_bindgen(js_name = lineReleaseTime)]
    pub fn line_release_time(&self, index: usize) -> js_sys::Float64Array {
        js_sys::Float64Array::from(
            self.lines
                .get(index)
                .map(|l| l.release_time.as_slice())
                .unwrap_or(&[]),
        )
    }

    #[wasm_bindgen(js_name = lineAge)]
    pub fn line_age(&self, index: usize) -> js_sys::Float64Array {
        js_sys::Float64Array::from(
            self.lines
                .get(index)
                .map(|l| l.age.as_slice())
                .unwrap_or(&[]),
        )
    }

    #[wasm_bindgen(js_name = lineSpeed)]
    pub fn line_speed(&self, index: usize) -> js_sys::Float64Array {
        js_sys::Float64Array::from(
            self.lines
                .get(index)
                .map(|l| l.speed.as_slice())
                .unwrap_or(&[]),
        )
    }

    #[wasm_bindgen(js_name = lineVelocity)]
    pub fn line_velocity(&self, index: usize) -> js_sys::Float64Array {
        js_sys::Float64Array::from(
            self.lines
                .get(index)
                .map(|l| l.velocity.as_slice())
                .unwrap_or(&[]),
        )
    }
}

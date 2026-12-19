//! Steady streamline tracing (cell locator + RK4 arc-length integration),
//! mirroring `traceStreamlines` / `cellLocator.ts` in
//! `src/parser/streamlines.ts` (roadmap item 87 follow-up).

use crate::cell_locator::{
    collect_block, hypot3, js_min, parse_block_metas, BlockMeta, Locator, Simplex, V3,
};
use crate::fxhash::NodeIndex;
use wasm_bindgen::prelude::*;

const MAX_HALVINGS: usize = 6;

const TERM_MAX_LENGTH: u32 = 0;
const TERM_MAX_STEPS: u32 = 1;
const TERM_LEFT_DOMAIN: u32 = 2;
const TERM_STAGNATION: u32 = 3;
const TERM_MISSING_DATA: u32 = 4;
const TERM_SEED_OUTSIDE: u32 = 5;
const TERM_IMMEDIATE_STOP: u32 = 6;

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
    fn sample(&mut self, p: V3) -> SampleStatus {
        let Some(loc) = self.locator.as_ref() else {
            return SampleStatus::Outside;
        };
        let simplices = if self.tets.is_empty() {
            &self.tris
        } else {
            &self.tets
        };
        let Some((si, weights, len)) = loc.locate(simplices, p) else {
            return SampleStatus::Outside;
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
        let (block_metas, tet_cap, tri_cap) = parse_block_metas(meta.get("blocks"));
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
        collect_block(
            meta.vtk,
            meta.count,
            meta.stride,
            connectivity,
            &self.node_index,
            &self.coords,
            &mut self.tets,
            &mut self.tris,
        );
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
        match Locator::build(simplices) {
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

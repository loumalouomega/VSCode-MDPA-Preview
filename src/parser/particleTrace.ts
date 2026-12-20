/**
 * Transient particle tracing through a time series: pathlines and streaklines
 * (roadmap item 51).
 *
 * Integrates dx/dt = v(x, t) by classical RK4 with linear interpolation of
 * velocity between adjacent frames [t_k, t_{k+1}], reading at most two frames
 * into memory at a time via a `ParticleFrameProvider`. When a frame carries
 * Nodal `MESH_DISPLACEMENT`, its displaced coordinates are used and
 * `usedMovingMesh` is reported.
 *
 * Pure module: no vscode / DOM / fs / wasm imports.
 */

import { buildCellLocator, CellLocator, Vec3 } from "./cellLocator";
import { finalizeModel } from "./modelBuilder";
import { VtkCellType } from "./geometryMap";
import {
  requireVelocityField,
  resolveSeeds,
  STREAM_DEFAULT_MAX_SEEDS,
  STREAM_MAX_SEEDS_LIMIT,
  STREAM_TERMINATION,
  StreamSeeds,
  StreamTermination,
} from "./streamlines";
import type { EntityBlock, FieldData, MdpaDiagnostic, MdpaModel } from "./types";

export type ParticleTraceMode = "pathline" | "streakline";

export interface ParticleFrameProvider {
  /** Strictly increasing physical times, one per frame (at least 2). */
  times: number[];
  /** Loads frame `index` on demand; caller holds at most two adjacent frames. */
  loadFrame: (index: number, signal?: AbortSignal) => Promise<MdpaModel>;
}

export interface ParticleTraceParams {
  mode: ParticleTraceMode;
  /** Nodal vector field (2 or 3 components). */
  variable: string;
  seeds: StreamSeeds;
  /** RK4 substeps per frame interval [t_k, t_{k+1}] (default 10). */
  substepsPerFrame?: number;
  /** Streaklines only: particles released per seed over [t_0, t_end] (default 2 * frameCount, min 8). */
  releaseCount?: number;
  maxSeeds?: number;
}

export interface ParticleTraceOptions {
  signal?: AbortSignal;
  onProgress?: (done: number, total: number) => void;
}

export interface ParticleTraceSession {
  setFrame(slot: 0 | 1, model: MdpaModel, field: FieldData, time: number): void;
  advanceFrame(): void;
  initPathline(seeds: Vec3[], t0: number): void;
  stepPathline(tCur: number, tNext: number, dt: number): void;
  collectPathline(): ParticleTraceLine[];
  initStreakline(seeds: Vec3[], tStart: number, tEnd: number, releaseCount: number): void;
  stepStreakline(tCur: number, tNext: number, dt: number): void;
  collectStreakline(lastT: number): ParticleTraceLine[];
  free?(): void;
}

/** Runtime-agnostic transient particle-tracing kernel seam (roadmap item 87 follow-up). */
export interface ParticleTraceKernel {
  createSession(): ParticleTraceSession;
}

export interface ParticleTraceLine {
  seedIndex: number;
  termination: StreamTermination;
  /** Vertices, flat xyz. */
  points: Float64Array;
  /** Release time at each vertex. */
  releaseTime: Float64Array;
  /** Age (t - releaseTime) at each vertex. */
  age: Float64Array;
  /** |v| at each vertex. */
  speed: Float64Array;
  /** v at each vertex, flat xyz. */
  velocity: Float64Array;
}

export interface ParticleTraceResult {
  mode: ParticleTraceMode;
  variable: string;
  components: number;
  seeds: Vec3[];
  lines: ParticleTraceLine[];
  cancelled: boolean;
  usedMovingMesh: boolean;
  times: [number, number];
}

interface PreparedFrame {
  time: number;
  model: MdpaModel;
  locator: CellLocator;
  field: FieldData;
  rowOf: Map<number, number>;
  usedMovingMesh: boolean;
}

function displaceModelIfPresent(model: MdpaModel): { model: MdpaModel; moved: boolean } {
  const disp = model.fields.find(
    (f) => f.kind === "Nodal" && f.variable === "MESH_DISPLACEMENT" && (f.components === 2 || f.components === 3)
  );
  if (!disp) return { model, moved: false };
  const rowOf = new Map<number, number>();
  for (let i = 0; i < disp.ids.length; i++) rowOf.set(disp.ids[i], i);
  const coords = new Float32Array(model.coords.length);
  let minX = Infinity, minY = Infinity, minZ = Infinity;
  let maxX = -Infinity, maxY = -Infinity, maxZ = -Infinity;
  const c = disp.components;
  for (let i = 0; i < model.nodeCount; i++) {
    const r = rowOf.get(model.nodeIds[i]);
    const dx = r !== undefined ? disp.values[r * c] : 0;
    const dy = r !== undefined ? disp.values[r * c + 1] : 0;
    const dz = r !== undefined && c > 2 ? disp.values[r * c + 2] : 0;
    const x = model.coords[i * 3] + (Number.isFinite(dx) ? dx : 0);
    const y = model.coords[i * 3 + 1] + (Number.isFinite(dy) ? dy : 0);
    const z = model.coords[i * 3 + 2] + (Number.isFinite(dz) ? dz : 0);
    coords[i * 3] = x;
    coords[i * 3 + 1] = y;
    coords[i * 3 + 2] = z;
    if (x < minX) minX = x;
    if (y < minY) minY = y;
    if (z < minZ) minZ = z;
    if (x > maxX) maxX = x;
    if (y > maxY) maxY = y;
    if (z > maxZ) maxZ = z;
  }
  const bounds = Number.isFinite(minX)
    ? { min: [minX, minY, minZ] as Vec3, max: [maxX, maxY, maxZ] as Vec3 }
    : model.bounds;
  return { model: { ...model, coords, bounds }, moved: true };
}

interface PreparedParticleFrameMeta {
  time: number;
  model: MdpaModel;
  field: FieldData;
  usedMovingMesh: boolean;
}

function prepareParticleFrameMeta(raw: MdpaModel, time: number, variable: string): PreparedParticleFrameMeta {
  const { model, moved } = displaceModelIfPresent(raw);
  const field = requireVelocityField(model, variable);
  return { time, model, field, usedMovingMesh: moved };
}

function prepareFrame(raw: MdpaModel, time: number, variable: string): PreparedFrame {
  const meta = prepareParticleFrameMeta(raw, time, variable);
  const locator = buildCellLocator(meta.model);
  if (!locator) {
    throw new Error("The mesh has no cell with an interior (triangle, quad or volume cell) to interpolate in.");
  }
  const rowOf = new Map<number, number>();
  for (let i = 0; i < meta.field.ids.length; i++) rowOf.set(meta.field.ids[i], i);
  return {
    time,
    model: meta.model,
    locator,
    field: meta.field,
    rowOf,
    usedMovingMesh: meta.usedMovingMesh,
  };
}

function sampleVelocityInFrame(
  frame: PreparedFrame,
  p: Vec3,
  out: [number, number, number]
): "ok" | "outside" | "missing" {
  const hit = frame.locator.locate(p);
  if (!hit) return "outside";
  const c = frame.field.components;
  let vx = 0, vy = 0, vz = 0;
  for (let k = 0; k < hit.simplex.ids.length; k++) {
    const r = frame.rowOf.get(hit.simplex.ids[k]);
    if (r === undefined) return "missing";
    const w = hit.weights[k];
    const ux = frame.field.values[r * c];
    const uy = frame.field.values[r * c + 1];
    const uz = c > 2 ? frame.field.values[r * c + 2] : 0;
    if (!Number.isFinite(ux) || !Number.isFinite(uy) || !Number.isFinite(uz)) return "missing";
    vx += w * ux;
    vy += w * uy;
    vz += w * uz;
  }
  out[0] = vx;
  out[1] = vy;
  out[2] = vz;
  return "ok";
}

function sampleVelocityAtTime(
  a: PreparedFrame,
  b: PreparedFrame,
  alpha: number,
  p: Vec3,
  out: [number, number, number]
): "ok" | "outside" | "missing" {
  const va: [number, number, number] = [0, 0, 0];
  const vb: [number, number, number] = [0, 0, 0];
  const sa = sampleVelocityInFrame(a, p, va);
  if (sa !== "ok") return sa;
  const sb = sampleVelocityInFrame(b, p, vb);
  if (sb !== "ok") return sb;
  const wA = 1 - alpha;
  out[0] = wA * va[0] + alpha * vb[0];
  out[1] = wA * va[1] + alpha * vb[1];
  out[2] = wA * va[2] + alpha * vb[2];
  return "ok";
}

function rk4StepTime(
  a: PreparedFrame,
  b: PreparedFrame,
  t0: number,
  dt: number,
  p: Vec3,
  nextP: Vec3,
  nextV: [number, number, number]
): "ok" | "outside" | "missing" {
  const span = b.time - a.time;
  const alphaAt = (t: number): number => (span > 0 ? Math.max(0, Math.min(1, (t - a.time) / span)) : 0);

  const k1: [number, number, number] = [0, 0, 0];
  const k2: [number, number, number] = [0, 0, 0];
  const k3: [number, number, number] = [0, 0, 0];
  const k4: [number, number, number] = [0, 0, 0];

  const s1 = sampleVelocityAtTime(a, b, alphaAt(t0), p, k1);
  if (s1 !== "ok") return s1;

  const p2: Vec3 = [p[0] + 0.5 * dt * k1[0], p[1] + 0.5 * dt * k1[1], p[2] + 0.5 * dt * k1[2]];
  const s2 = sampleVelocityAtTime(a, b, alphaAt(t0 + 0.5 * dt), p2, k2);
  if (s2 !== "ok") return s2;

  const p3: Vec3 = [p[0] + 0.5 * dt * k2[0], p[1] + 0.5 * dt * k2[1], p[2] + 0.5 * dt * k2[2]];
  const s3 = sampleVelocityAtTime(a, b, alphaAt(t0 + 0.5 * dt), p3, k3);
  if (s3 !== "ok") return s3;

  const p4: Vec3 = [p[0] + dt * k3[0], p[1] + dt * k3[1], p[2] + dt * k3[2]];
  const s4 = sampleVelocityAtTime(a, b, alphaAt(t0 + dt), p4, k4);
  if (s4 !== "ok") return s4;

  nextP[0] = p[0] + (dt / 6) * (k1[0] + 2 * k2[0] + 2 * k3[0] + k4[0]);
  nextP[1] = p[1] + (dt / 6) * (k1[1] + 2 * k2[1] + 2 * k3[1] + k4[1]);
  nextP[2] = p[2] + (dt / 6) * (k1[2] + 2 * k2[2] + 2 * k3[2] + k4[2]);

  const sn = sampleVelocityAtTime(a, b, alphaAt(t0 + dt), nextP, nextV);
  if (sn !== "ok") return sn;
  return "ok";
}

const yieldToLoop = (): Promise<void> => new Promise((resolve) => setTimeout(resolve, 0));

/**
 * Traces transient pathlines or streaklines across a time series using RK4 and
 * linear velocity interpolation between adjacent frames.
 */
export async function traceParticlesTs(
  provider: ParticleFrameProvider,
  params: ParticleTraceParams,
  opts: ParticleTraceOptions = {}
): Promise<ParticleTraceResult> {
  const times = provider.times;
  if (times.length < 2) {
    throw new Error("Pathlines and streaklines require a time series with at least 2 frames.");
  }
  for (let i = 1; i < times.length; i++) {
    if (!(times[i] > times[i - 1])) {
      throw new Error("Frame times must be strictly increasing for particle tracing.");
    }
  }
  const substeps = params.substepsPerFrame ?? 10;
  if (!Number.isInteger(substeps) || substeps < 1 || substeps > 1000) {
    throw new Error("substepsPerFrame must be an integer from 1 to 1000.");
  }
  const maxSeeds = params.maxSeeds ?? STREAM_DEFAULT_MAX_SEEDS;
  if (!Number.isInteger(maxSeeds) || maxSeeds < 1 || maxSeeds > STREAM_MAX_SEEDS_LIMIT) {
    throw new Error(`maxSeeds must be an integer from 1 to ${STREAM_MAX_SEEDS_LIMIT}.`);
  }

  let frameA = prepareFrame(await provider.loadFrame(0, opts.signal), times[0], params.variable);
  const seeds = resolveSeeds(frameA.model, params.seeds, maxSeeds);
  let usedMovingMesh = frameA.usedMovingMesh;
  const totalSteps = (times.length - 1) * substeps;
  let cancelled = false;

  if (params.mode === "pathline") {
    interface PathState {
      seedIndex: number;
      pos: Vec3;
      active: boolean;
      termination: StreamTermination;
      pts: number[];
      rel: number[];
      ages: number[];
      spd: number[];
      vel: number[];
    }
    const states: PathState[] = seeds.map((seed, idx) => {
      const v0: [number, number, number] = [0, 0, 0];
      const st = sampleVelocityInFrame(frameA, seed, v0);
      if (st !== "ok") {
        return {
          seedIndex: idx,
          pos: [...seed],
          active: false,
          termination: st === "outside" ? STREAM_TERMINATION.seedOutside : STREAM_TERMINATION.missingData,
          pts: [],
          rel: [],
          ages: [],
          spd: [],
          vel: [],
        };
      }
      const sp = Math.hypot(v0[0], v0[1], v0[2]);
      return {
        seedIndex: idx,
        pos: [seed[0], seed[1], seed[2]],
        active: true,
        termination: STREAM_TERMINATION.maxLength,
        pts: [seed[0], seed[1], seed[2]],
        rel: [times[0]],
        ages: [0],
        spd: [sp],
        vel: [v0[0], v0[1], v0[2]],
      };
    });

    let done = 0;
    for (let k = 0; k < times.length - 1; k++) {
      if (opts.signal?.aborted) {
        cancelled = true;
        break;
      }
      const frameB = prepareFrame(await provider.loadFrame(k + 1, opts.signal), times[k + 1], params.variable);
      if (frameB.usedMovingMesh) usedMovingMesh = true;
      const dt = (frameB.time - frameA.time) / substeps;
      for (let s = 0; s < substeps; s++) {
        if (opts.signal?.aborted) {
          cancelled = true;
          break;
        }
        const tCur = frameA.time + s * dt;
        const tNext = frameA.time + (s + 1) * dt;
        for (const p of states) {
          if (!p.active) continue;
          const nextP: Vec3 = [0, 0, 0];
          const nextV: [number, number, number] = [0, 0, 0];
          const res = rk4StepTime(frameA, frameB, tCur, dt, p.pos, nextP, nextV);
          if (res !== "ok") {
            p.active = false;
            p.termination = res === "outside" ? STREAM_TERMINATION.leftDomain : STREAM_TERMINATION.missingData;
            continue;
          }
          p.pos = nextP;
          p.pts.push(nextP[0], nextP[1], nextP[2]);
          p.rel.push(times[0]);
          p.ages.push(tNext - times[0]);
          p.spd.push(Math.hypot(nextV[0], nextV[1], nextV[2]));
          p.vel.push(nextV[0], nextV[1], nextV[2]);
        }
        done++;
        opts.onProgress?.(done, totalSteps);
        await yieldToLoop();
      }
      if (cancelled) break;
      frameA = frameB;
    }

    const lines: ParticleTraceLine[] = states
      .filter((s) => s.pts.length >= 6)
      .map((s) => ({
        seedIndex: s.seedIndex,
        termination: s.termination,
        points: Float64Array.from(s.pts),
        releaseTime: Float64Array.from(s.rel),
        age: Float64Array.from(s.ages),
        speed: Float64Array.from(s.spd),
        velocity: Float64Array.from(s.vel),
      }));

    return {
      mode: "pathline",
      variable: params.variable,
      components: frameA.field.components,
      seeds,
      lines,
      cancelled,
      usedMovingMesh,
      times: [times[0], times[times.length - 1]],
    };
  }

  // Streaklines: release particles continuously from each seed over [t_0, t_end]
  // and connect their positions at t_end in release-time order.
  const releaseCount = params.releaseCount ?? Math.max(8, times.length * 2);
  if (!Number.isInteger(releaseCount) || releaseCount < 2) {
    throw new Error("releaseCount must be an integer of at least 2.");
  }
  const tStart = times[0];
  const tEnd = times[times.length - 1];
  interface StreakParticle {
    seedIndex: number;
    releaseIdx: number;
    releaseTime: number;
    pos: Vec3;
    vel: [number, number, number];
    active: boolean;
    spawned: boolean;
  }
  const particles: StreakParticle[] = [];
  for (let si = 0; si < seeds.length; si++) {
    for (let r = 0; r < releaseCount; r++) {
      const tr = tStart + (r / (releaseCount - 1)) * (tEnd - tStart);
      particles.push({
        seedIndex: si,
        releaseIdx: r,
        releaseTime: tr,
        pos: [seeds[si][0], seeds[si][1], seeds[si][2]],
        vel: [0, 0, 0],
        active: true,
        spawned: false,
      });
    }
  }

  let done = 0;
  let lastT = tStart;
  for (let k = 0; k < times.length - 1; k++) {
    if (opts.signal?.aborted) {
      cancelled = true;
      break;
    }
    const frameB = prepareFrame(await provider.loadFrame(k + 1, opts.signal), times[k + 1], params.variable);
    if (frameB.usedMovingMesh) usedMovingMesh = true;
    const dt = (frameB.time - frameA.time) / substeps;
    for (let s = 0; s < substeps; s++) {
      if (opts.signal?.aborted) {
        cancelled = true;
        break;
      }
      const tCur = frameA.time + s * dt;
      const tNext = frameA.time + (s + 1) * dt;
      const span = frameB.time - frameA.time;

      for (const pt of particles) {
        if (!pt.active) continue;
        if (!pt.spawned) {
          if (pt.releaseTime <= tNext + 1e-12) {
            pt.spawned = true;
            const alpha = span > 0 ? Math.max(0, Math.min(1, (pt.releaseTime - frameA.time) / span)) : 0;
            const st = sampleVelocityAtTime(frameA, frameB, alpha, pt.pos, pt.vel);
            if (st !== "ok") {
              pt.active = false;
              continue;
            }
            const remDt = tNext - pt.releaseTime;
            if (remDt > 1e-12) {
              const nextP: Vec3 = [0, 0, 0];
              const nextV: [number, number, number] = [0, 0, 0];
              const res = rk4StepTime(frameA, frameB, pt.releaseTime, remDt, pt.pos, nextP, nextV);
              if (res !== "ok") {
                pt.active = false;
                continue;
              }
              pt.pos = nextP;
              pt.vel = nextV;
            }
          }
          continue;
        }
        const nextP: Vec3 = [0, 0, 0];
        const nextV: [number, number, number] = [0, 0, 0];
        const res = rk4StepTime(frameA, frameB, tCur, dt, pt.pos, nextP, nextV);
        if (res !== "ok") {
          pt.active = false;
          continue;
        }
        pt.pos = nextP;
        pt.vel = nextV;
      }

      lastT = tNext;
      done++;
      opts.onProgress?.(done, totalSteps);
      await yieldToLoop();
    }
    if (cancelled) break;
    frameA = frameB;
  }

  const lines: ParticleTraceLine[] = [];
  for (let si = 0; si < seeds.length; si++) {
    const group = particles
      .filter((p) => p.seedIndex === si && p.spawned && p.active)
      .sort((a, b) => a.releaseIdx - b.releaseIdx);
    if (group.length < 2) continue;
    const pts = new Float64Array(group.length * 3);
    const rel = new Float64Array(group.length);
    const ages = new Float64Array(group.length);
    const spd = new Float64Array(group.length);
    const vel = new Float64Array(group.length * 3);
    for (let i = 0; i < group.length; i++) {
      const p = group[i];
      pts[i * 3] = p.pos[0];
      pts[i * 3 + 1] = p.pos[1];
      pts[i * 3 + 2] = p.pos[2];
      rel[i] = p.releaseTime;
      ages[i] = Math.max(0, lastT - p.releaseTime);
      spd[i] = Math.hypot(p.vel[0], p.vel[1], p.vel[2]);
      vel[i * 3] = p.vel[0];
      vel[i * 3 + 1] = p.vel[1];
      vel[i * 3 + 2] = p.vel[2];
    }
    lines.push({
      seedIndex: si,
      termination: STREAM_TERMINATION.maxLength,
      points: pts,
      releaseTime: rel,
      age: ages,
      speed: spd,
      velocity: vel,
    });
  }

  return {
    mode: "streakline",
    variable: params.variable,
    components: frameA.field.components,
    seeds,
    lines,
    cancelled,
    usedMovingMesh,
    times: [tStart, lastT],
  };
}

export async function traceParticlesWithKernel(
  provider: ParticleFrameProvider,
  params: ParticleTraceParams,
  opts: ParticleTraceOptions,
  kernel: ParticleTraceKernel
): Promise<ParticleTraceResult> {
  const times = provider.times;
  if (times.length < 2) {
    throw new Error("Pathlines and streaklines require a time series with at least 2 frames.");
  }
  for (let i = 1; i < times.length; i++) {
    if (!(times[i] > times[i - 1])) {
      throw new Error("Frame times must be strictly increasing for particle tracing.");
    }
  }
  const substeps = params.substepsPerFrame ?? 10;
  if (!Number.isInteger(substeps) || substeps < 1 || substeps > 1000) {
    throw new Error("substepsPerFrame must be an integer from 1 to 1000.");
  }
  const maxSeeds = params.maxSeeds ?? STREAM_DEFAULT_MAX_SEEDS;
  if (!Number.isInteger(maxSeeds) || maxSeeds < 1 || maxSeeds > STREAM_MAX_SEEDS_LIMIT) {
    throw new Error(`maxSeeds must be an integer from 1 to ${STREAM_MAX_SEEDS_LIMIT}.`);
  }

  const session = kernel.createSession();
  try {
    let frameMeta = prepareParticleFrameMeta(await provider.loadFrame(0, opts.signal), times[0], params.variable);
    session.setFrame(0, frameMeta.model, frameMeta.field, frameMeta.time);
    const seeds = resolveSeeds(frameMeta.model, params.seeds, maxSeeds);
    let usedMovingMesh = frameMeta.usedMovingMesh;
    const totalSteps = (times.length - 1) * substeps;
    let cancelled = false;

    if (params.mode === "pathline") {
      session.initPathline(seeds, times[0]);
      let done = 0;
      for (let k = 0; k < times.length - 1; k++) {
        if (opts.signal?.aborted) {
          cancelled = true;
          break;
        }
        const frameB = prepareParticleFrameMeta(await provider.loadFrame(k + 1, opts.signal), times[k + 1], params.variable);
        session.setFrame(1, frameB.model, frameB.field, frameB.time);
        if (frameB.usedMovingMesh) usedMovingMesh = true;
        const dt = (frameB.time - frameMeta.time) / substeps;
        for (let s = 0; s < substeps; s++) {
          if (opts.signal?.aborted) {
            cancelled = true;
            break;
          }
          const tCur = frameMeta.time + s * dt;
          const tNext = frameMeta.time + (s + 1) * dt;
          session.stepPathline(tCur, tNext, dt);
          done++;
          opts.onProgress?.(done, totalSteps);
          await yieldToLoop();
        }
        if (cancelled) break;
        session.advanceFrame();
        frameMeta = frameB;
      }
      const lines = session.collectPathline();
      return {
        mode: "pathline",
        variable: params.variable,
        components: frameMeta.field.components,
        seeds,
        lines,
        cancelled,
        usedMovingMesh,
        times: [times[0], times[times.length - 1]],
      };
    }

    const releaseCount = params.releaseCount ?? Math.max(8, times.length * 2);
    if (!Number.isInteger(releaseCount) || releaseCount < 2) {
      throw new Error("releaseCount must be an integer of at least 2.");
    }
    const tStart = times[0];
    const tEnd = times[times.length - 1];
    session.initStreakline(seeds, tStart, tEnd, releaseCount);
    let done = 0;
    let lastT = tStart;
    for (let k = 0; k < times.length - 1; k++) {
      if (opts.signal?.aborted) {
        cancelled = true;
        break;
      }
      const frameB = prepareParticleFrameMeta(await provider.loadFrame(k + 1, opts.signal), times[k + 1], params.variable);
      session.setFrame(1, frameB.model, frameB.field, frameB.time);
      if (frameB.usedMovingMesh) usedMovingMesh = true;
      const dt = (frameB.time - frameMeta.time) / substeps;
      for (let s = 0; s < substeps; s++) {
        if (opts.signal?.aborted) {
          cancelled = true;
          break;
        }
        const tCur = frameMeta.time + s * dt;
        const tNext = frameMeta.time + (s + 1) * dt;
        session.stepStreakline(tCur, tNext, dt);
        lastT = tNext;
        done++;
        opts.onProgress?.(done, totalSteps);
        await yieldToLoop();
      }
      if (cancelled) break;
      session.advanceFrame();
      frameMeta = frameB;
    }
    const lines = session.collectStreakline(lastT);
    return {
      mode: "streakline",
      variable: params.variable,
      components: frameMeta.field.components,
      seeds,
      lines,
      cancelled,
      usedMovingMesh,
      times: [tStart, lastT],
    };
  } finally {
    session.free?.();
  }
}

export async function traceParticles(
  provider: ParticleFrameProvider,
  params: ParticleTraceParams,
  opts: ParticleTraceOptions = {},
  kernel?: ParticleTraceKernel
): Promise<ParticleTraceResult> {
  if (!kernel) return traceParticlesTs(provider, params, opts);
  return traceParticlesWithKernel(provider, params, opts, kernel);
}

/**
 * Converts a `ParticleTraceResult` into a polyline `MdpaModel` with
 * `PARTICLE_ID`, `RELEASE_TIME`, `AGE`, `SPEED`, and `VELOCITY` Nodal fields.
 */
export function pathlinesToModel(r: ParticleTraceResult, diagnostics: MdpaDiagnostic[] = []): MdpaModel {
  let totalNodes = 0;
  let totalSegs = 0;
  for (const line of r.lines) {
    const n = line.points.length / 3;
    if (n < 2) continue;
    totalNodes += n;
    totalSegs += n - 1;
  }

  const nodeIds = new Int32Array(totalNodes);
  const coords = new Float32Array(totalNodes * 3);
  const particleIdVals = new Float64Array(totalNodes);
  const releaseTimeVals = new Float64Array(totalNodes);
  const ageVals = new Float64Array(totalNodes);
  const speedVals = new Float64Array(totalNodes);
  const velVals = new Float64Array(totalNodes * 3);

  const entityIds = new Int32Array(totalSegs);
  const conn = new Int32Array(totalSegs * 2);

  let ni = 0;
  let ei = 0;
  for (const line of r.lines) {
    const n = line.points.length / 3;
    if (n < 2) continue;
    const startNodeId = ni + 1;
    for (let k = 0; k < n; k++) {
      nodeIds[ni] = ni + 1;
      coords[ni * 3] = line.points[k * 3];
      coords[ni * 3 + 1] = line.points[k * 3 + 1];
      coords[ni * 3 + 2] = line.points[k * 3 + 2];
      particleIdVals[ni] = line.seedIndex + 1;
      releaseTimeVals[ni] = line.releaseTime[k];
      ageVals[ni] = line.age[k];
      speedVals[ni] = line.speed[k];
      velVals[ni * 3] = line.velocity[k * 3];
      velVals[ni * 3 + 1] = line.velocity[k * 3 + 1];
      velVals[ni * 3 + 2] = line.velocity[k * 3 + 2];
      if (k > 0) {
        entityIds[ei] = ei + 1;
        conn[ei * 2] = startNodeId + k - 1;
        conn[ei * 2 + 1] = startNodeId + k;
        ei++;
      }
      ni++;
    }
  }

  const blocks: EntityBlock[] = totalSegs > 0
    ? [{
        kind: "Elements",
        name: "Line3D2N",
        vtkCellType: VtkCellType.LINE,
        count: totalSegs,
        stride: 2,
        entityIds,
        connectivity: conn,
      }]
    : [];

  const fields: FieldData[] = totalNodes > 0
    ? [
        { kind: "Nodal", variable: "PARTICLE_ID", components: 1, ids: new Int32Array(nodeIds), values: particleIdVals },
        { kind: "Nodal", variable: "RELEASE_TIME", components: 1, ids: new Int32Array(nodeIds), values: releaseTimeVals },
        { kind: "Nodal", variable: "AGE", components: 1, ids: new Int32Array(nodeIds), values: ageVals },
        { kind: "Nodal", variable: "SPEED", components: 1, ids: new Int32Array(nodeIds), values: speedVals },
        { kind: "Nodal", variable: r.variable, components: 3, ids: new Int32Array(nodeIds), values: velVals },
      ]
    : [];

  return finalizeModel({
    nodeCount: totalNodes,
    nodeIds,
    coords,
    blocks,
    subModelParts: [],
    fields,
    diagnostics,
  });
}

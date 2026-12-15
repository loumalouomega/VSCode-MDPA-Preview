// Pure 3D geometry and ray-interaction math for the VTK-wasm interactive clip
// plane handle (RPlaneWidget). No DOM, no WebGL, no VTK — Node-tested directly.

import type { Bounds6, DisplayGeometry, Vec3 } from "./types";

export interface Ray3 {
  origin: Vec3;
  dir: Vec3;
}

export type PlaneWidgetHit = "translate" | "rotate";

export interface PlaneWidgetFrame {
  origin: Vec3;
  normal: Vec3;
  u: Vec3;
  v: Vec3;
  halfExtent: number;
  arrowLen: number;
  tipRadius: number;
}

function dot(a: Vec3, b: Vec3): number {
  return a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
}

function cross(a: Vec3, b: Vec3): Vec3 {
  return [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
}

function sub(a: Vec3, b: Vec3): Vec3 {
  return [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
}

function add(a: Vec3, b: Vec3): Vec3 {
  return [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
}

function scale(a: Vec3, s: number): Vec3 {
  return [a[0] * s, a[1] * s, a[2] * s];
}

function norm(a: Vec3): number {
  return Math.hypot(a[0], a[1], a[2]);
}

export function unitVec3(v: Vec3, fallback: Vec3 = [1, 0, 0]): Vec3 {
  const l = norm(v);
  return l > 1e-12 ? [v[0] / l, v[1] / l, v[2] / l] : [...fallback];
}

/** Invert a row-major 4x4 matrix; returns undefined when singular. */
export function invertMat4(m: ArrayLike<number>): number[] | undefined {
  const a00 = m[0], a01 = m[1], a02 = m[2], a03 = m[3];
  const a10 = m[4], a11 = m[5], a12 = m[6], a13 = m[7];
  const a20 = m[8], a21 = m[9], a22 = m[10], a23 = m[11];
  const a30 = m[12], a31 = m[13], a32 = m[14], a33 = m[15];

  const b00 = a00 * a11 - a01 * a10;
  const b01 = a00 * a12 - a02 * a10;
  const b02 = a00 * a13 - a03 * a10;
  const b03 = a01 * a12 - a02 * a11;
  const b04 = a01 * a13 - a03 * a11;
  const b05 = a02 * a13 - a03 * a12;
  const b06 = a20 * a31 - a21 * a30;
  const b07 = a20 * a32 - a22 * a30;
  const b08 = a20 * a33 - a23 * a30;
  const b09 = a21 * a32 - a22 * a31;
  const b10 = a21 * a33 - a23 * a31;
  const b11 = a22 * a33 - a23 * a32;

  const det = b00 * b11 - b01 * b10 + b02 * b09 + b03 * b08 - b04 * b07 + b05 * b06;
  if (!Number.isFinite(det) || Math.abs(det) < 1e-18) return undefined;
  const inv = 1 / det;
  return [
    (a11 * b11 - a12 * b10 + a13 * b09) * inv,
    (a02 * b10 - a01 * b11 - a03 * b09) * inv,
    (a31 * b05 - a32 * b04 + a33 * b03) * inv,
    (a22 * b04 - a21 * b05 - a23 * b03) * inv,
    (a12 * b08 - a10 * b11 - a13 * b07) * inv,
    (a00 * b11 - a02 * b08 + a03 * b07) * inv,
    (a32 * b02 - a30 * b05 - a33 * b01) * inv,
    (a20 * b05 - a22 * b02 + a23 * b01) * inv,
    (a10 * b10 - a11 * b08 + a13 * b06) * inv,
    (a01 * b08 - a00 * b10 - a03 * b06) * inv,
    (a30 * b04 - a31 * b02 + a33 * b00) * inv,
    (a21 * b02 - a20 * b04 - a23 * b00) * inv,
    (a11 * b07 - a10 * b09 - a12 * b06) * inv,
    (a00 * b09 - a01 * b07 + a02 * b06) * inv,
    (a31 * b01 - a30 * b03 - a32 * b00) * inv,
    (a20 * b03 - a21 * b01 + a22 * b00) * inv,
  ];
}

function unprojectPoint(invM: number[], nx: number, ny: number, nz: number): Vec3 | undefined {
  const w = invM[12] * nx + invM[13] * ny + invM[14] * nz + invM[15];
  if (!Number.isFinite(w) || Math.abs(w) < 1e-12) return undefined;
  return [
    (invM[0] * nx + invM[1] * ny + invM[2] * nz + invM[3]) / w,
    (invM[4] * nx + invM[5] * ny + invM[6] * nz + invM[7]) / w,
    (invM[8] * nx + invM[9] * ny + invM[10] * nz + invM[11]) / w,
  ];
}

/**
 * Build a world-space ray from normalized device coordinates `nx, ny` in `[-1, 1]`
 * given a row-major 4x4 composite projection matrix.
 */
export function unprojectRay(compositeMat: ArrayLike<number>, nx: number, ny: number): Ray3 | undefined {
  const inv = invertMat4(compositeMat);
  if (!inv) return undefined;
  const near = unprojectPoint(inv, nx, ny, -1);
  const far = unprojectPoint(inv, nx, ny, 1);
  if (!near || !far) return undefined;
  const dir = sub(far, near);
  if (norm(dir) < 1e-12) return undefined;
  return { origin: near, dir: unitVec3(dir) };
}

/** Orthonormal frame and handle dimensions for a plane widget inside `bounds`. */
export function planeWidgetFrame(origin: Vec3, normal: Vec3, bounds: Bounds6): PlaneWidgetFrame {
  const n = unitVec3(normal);
  const ref: Vec3 = Math.abs(n[0]) < 0.9 ? [1, 0, 0] : [0, 1, 0];
  const u = unitVec3(cross(n, ref));
  const v = unitVec3(cross(n, u));
  const diag = Math.hypot(bounds[1] - bounds[0], bounds[3] - bounds[2], bounds[5] - bounds[4]);
  const size = diag > 1e-9 ? diag : 1;
  return {
    origin: [...origin],
    normal: n,
    u,
    v,
    halfExtent: size * 0.45,
    arrowLen: size * 0.35,
    tipRadius: size * 0.08,
  };
}

/** Hit-test a world ray against the normal arrow tip (rotate) or plane quad (translate). */
export function hitTestPlaneWidget(ray: Ray3, frame: PlaneWidgetFrame): PlaneWidgetHit | undefined {
  const tip = add(frame.origin, scale(frame.normal, frame.arrowLen));
  const toTip = sub(tip, ray.origin);
  const tTip = dot(toTip, ray.dir);
  if (tTip > 0) {
    const closest = add(ray.origin, scale(ray.dir, tTip));
    if (norm(sub(closest, tip)) <= frame.tipRadius) return "rotate";
  }
  const denom = dot(ray.dir, frame.normal);
  if (Math.abs(denom) > 1e-7) {
    const t = dot(sub(frame.origin, ray.origin), frame.normal) / denom;
    if (t > 0) {
      const p = add(ray.origin, scale(ray.dir, t));
      const d = sub(p, frame.origin);
      if (Math.abs(dot(d, frame.u)) <= frame.halfExtent && Math.abs(dot(d, frame.v)) <= frame.halfExtent) {
        return "translate";
      }
    }
  }
  return undefined;
}

/** Closest parameter `s` along the line `origin + s * axis` to `ray`. */
export function closestLineParam(ray: Ray3, origin: Vec3, axis: Vec3): number | undefined {
  const w0 = sub(origin, ray.origin);
  const b = dot(axis, ray.dir);
  const denom = 1 - b * b;
  if (denom < 1e-8) return undefined;
  const d = dot(axis, w0);
  const e = dot(ray.dir, w0);
  return (b * e - d) / denom;
}

/** Clamp `origin` along `normal` so it stays within `bounds`. */
export function clampOriginToBounds(origin: Vec3, normal: Vec3, bounds: Bounds6): Vec3 {
  const n = unitVec3(normal);
  let tMin = Infinity;
  let tMax = -Infinity;
  for (let ix = 0; ix < 2; ix++) {
    for (let iy = 0; iy < 2; iy++) {
      for (let iz = 0; iz < 2; iz++) {
        const p: Vec3 = [bounds[ix], bounds[2 + iy], bounds[4 + iz]];
        const proj = dot(p, n);
        if (proj < tMin) tMin = proj;
        if (proj > tMax) tMax = proj;
      }
    }
  }
  const cur = dot(origin, n);
  const clamped = Math.max(tMin, Math.min(tMax, cur));
  return add(origin, scale(n, clamped - cur));
}

/** Update the plane normal by intersecting the pointer ray with the camera-facing plane through the arrow tip. */
export function dragRotateNormal(ray: Ray3, origin: Vec3, tipStart: Vec3, viewDir: Vec3): Vec3 | undefined {
  const nPlane = unitVec3(viewDir);
  const denom = dot(ray.dir, nPlane);
  if (Math.abs(denom) < 1e-7) return undefined;
  const t = dot(sub(tipStart, ray.origin), nPlane) / denom;
  if (t <= 0) return undefined;
  const p = add(ray.origin, scale(ray.dir, t));
  const dir = sub(p, origin);
  if (norm(dir) < 1e-9) return undefined;
  return unitVec3(dir);
}

/** Build display geometries (translucent quad, border outline, normal arrow) for the handle. */
export function planeWidgetGeometries(frame: PlaneWidgetFrame): {
  quad: DisplayGeometry;
  border: DisplayGeometry;
  arrow: DisplayGeometry;
} {
  const { origin: o, normal: n, u, v, halfExtent: h, arrowLen: len } = frame;
  const c0 = add(o, add(scale(u, -h), scale(v, -h)));
  const c1 = add(o, add(scale(u, h), scale(v, -h)));
  const c2 = add(o, add(scale(u, h), scale(v, h)));
  const c3 = add(o, add(scale(u, -h), scale(v, h)));
  const quadPts = new Float32Array([...c0, ...c1, ...c2, ...c3]);
  const quad: DisplayGeometry = { points: quadPts, polys: new Uint32Array([4, 0, 1, 2, 3]) };
  const border: DisplayGeometry = { points: new Float32Array(quadPts), lines: new Uint32Array([5, 0, 1, 2, 3, 0]) };

  const tip = add(o, scale(n, len));
  const coneBase = add(o, scale(n, len * 0.78));
  const r = len * 0.09;
  const sides = 8;
  const arrowPts: number[] = [...o, ...tip];
  for (let i = 0; i < sides; i++) {
    const a = (i / sides) * Math.PI * 2;
    const p = add(coneBase, add(scale(u, Math.cos(a) * r), scale(v, Math.sin(a) * r)));
    arrowPts.push(...p);
  }
  const polys: number[] = [];
  for (let i = 0; i < sides; i++) {
    const i0 = 2 + i;
    const i1 = 2 + ((i + 1) % sides);
    polys.push(3, 1, i0, i1);
  }
  const arrow: DisplayGeometry = {
    points: new Float32Array(arrowPts),
    lines: new Uint32Array([2, 0, 1]),
    polys: new Uint32Array(polys),
  };
  return { quad, border, arrow };
}

/** 12-edge bounding box wireframe geometry for volume/slice views. */
export function boundingBoxGeometry(b: Bounds6): DisplayGeometry {
  const pts = new Float32Array([
    b[0], b[2], b[4], b[1], b[2], b[4], b[1], b[3], b[4], b[0], b[3], b[4],
    b[0], b[2], b[5], b[1], b[2], b[5], b[1], b[3], b[5], b[0], b[3], b[5],
  ]);
  const lines = new Uint32Array([
    2, 0, 1, 2, 1, 2, 2, 2, 3, 2, 3, 0,
    2, 4, 5, 2, 5, 6, 2, 6, 7, 2, 7, 4,
    2, 0, 4, 2, 1, 5, 2, 2, 6, 2, 3, 7,
  ]);
  return { points: pts, lines };
}

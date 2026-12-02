// Pure (no vscode/DOM/vtk) camera interpolation for keyframed recordings.
// The camera's offset from its focal point is interpolated by direction (slerp)
// and distance (linear), so the camera orbits the model rather than cutting
// through it; the focal point and parallel scale are linear; view-up is slerped
// and re-orthogonalised against the new view direction.

import type { CameraState } from "./cameraState";

type V3 = [number, number, number];

const sub = (a: V3, b: V3): V3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const add = (a: V3, b: V3): V3 => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
const mul = (a: V3, s: number): V3 => [a[0] * s, a[1] * s, a[2] * s];
const dot = (a: V3, b: V3): number => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const len = (a: V3): number => Math.hypot(a[0], a[1], a[2]);
const lerp = (a: number, b: number, t: number): number => a + (b - a) * t;

function unit(a: V3, fallback: V3): V3 {
  const l = len(a);
  return l > 1e-12 ? mul(a, 1 / l) : fallback;
}

/** Any unit vector perpendicular to `a` (used for an antipodal slerp). */
function perpendicular(a: V3): V3 {
  const axis: V3 = Math.abs(a[0]) < 0.9 ? [1, 0, 0] : [0, 1, 0];
  return unit(cross(a, axis), [0, 0, 1]);
}

/** Spherical interpolation of two unit vectors. */
export function slerpUnit(a: V3, b: V3, t: number): V3 {
  const d = Math.max(-1, Math.min(1, dot(a, b)));
  if (d > 1 - 1e-9) return unit(add(mul(a, 1 - t), mul(b, t)), a);
  if (d < -1 + 1e-9) {
    // Antipodal: turn through an arbitrary perpendicular, deterministically.
    const p = perpendicular(a);
    const ang = Math.PI * t;
    return add(mul(a, Math.cos(ang)), mul(p, Math.sin(ang)));
  }
  const theta = Math.acos(d);
  const s = Math.sin(theta);
  return add(mul(a, Math.sin((1 - t) * theta) / s), mul(b, Math.sin(t * theta) / s));
}

/** The camera at parameter `t` in [0, 1] between `a` and `b`; exact at both ends. */
export function interpolateCamera(a: CameraState, b: CameraState, t: number): CameraState {
  if (!(t > 0)) return cloneCamera(a);
  if (!(t < 1)) return cloneCamera(b);
  const focalPoint = add(mul(a.focalPoint, 1 - t), mul(b.focalPoint, t)) as V3;
  const offA = sub(a.position, a.focalPoint);
  const offB = sub(b.position, b.focalPoint);
  const dist = lerp(len(offA), len(offB), t);
  const dir = slerpUnit(unit(offA, [0, 0, 1]), unit(offB, [0, 0, 1]), t);
  const position = add(focalPoint, mul(dir, dist));
  const upRaw = slerpUnit(unit(a.viewUp, [0, 1, 0]), unit(b.viewUp, [0, 1, 0]), t);
  // Remove the component along the view direction so up stays perpendicular.
  const upPerp = sub(upRaw, mul(dir, dot(upRaw, dir)));
  const viewUp = unit(upPerp, perpendicular(dir));
  return { position, focalPoint, viewUp, parallelScale: lerp(a.parallelScale, b.parallelScale, t) };
}

export function cloneCamera(c: CameraState): CameraState {
  return {
    position: [...c.position],
    focalPoint: [...c.focalPoint],
    viewUp: [...c.viewUp],
    parallelScale: c.parallelScale,
  };
}

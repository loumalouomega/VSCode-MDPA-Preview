// Backend-neutral camera operations shared by the orientation cube, the
// Standard Views shortcuts (1–6, i) and anything else that snaps a pane's view.

import type { RView, Vec3 } from "./backend";

/**
 * Snaps the camera to look along `normal` (one of the 6 axis directions, or any
 * unit vector for an isometric-style view), keeping the current focal point
 * and distance. Clicking a cube face and pressing a shortcut land on identical
 * views because both come here.
 */
export function snapCamera(view: RView, normal: ArrayLike<number>, render: () => void): void {
  const camera = view.getActiveCamera();
  const focal: Vec3 = camera.getFocalPoint();
  const dist = camera.getDistance();

  camera.setPosition(focal[0] + normal[0] * dist, focal[1] + normal[1] * dist, focal[2] + normal[2] * dist);

  // When looking along ±Y the default [0,1,0] viewUp is parallel to the view
  // direction, so switch to ±Z instead.
  if (Math.abs(normal[1]) > 0.9) {
    camera.setViewUp(0, 0, normal[1] > 0 ? -1 : 1);
  } else {
    camera.setViewUp(0, 1, 0);
  }

  view.resetCameraClippingRange();
  render();
}

const dot = (a: ArrayLike<number>, b: ArrayLike<number>): number => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const unit = (v: ArrayLike<number>): Vec3 => {
  const n = Math.hypot(v[0], v[1], v[2]) || 1;
  return [v[0] / n, v[1] / n, v[2] / n];
};

/** Spherical interpolation between two unit vectors; falls back to a normalised lerp when they are (anti)parallel. */
function slerpUnit(a: Vec3, b: Vec3, t: number): Vec3 {
  const d = Math.max(-1, Math.min(1, dot(a, b)));
  const theta = Math.acos(d);
  if (theta < 1e-4 || Math.abs(Math.PI - theta) < 1e-3) return unit([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t]);
  const s = Math.sin(theta);
  const wa = Math.sin((1 - t) * theta) / s;
  const wb = Math.sin(t * theta) / s;
  return [a[0] * wa + b[0] * wb, a[1] * wa + b[1] * wb, a[2] * wa + b[2] * wb];
}

/**
 * Eases the camera from its current view to the one `snapCamera` would jump to
 * (or, with `up`, rolls to that up vector at the same direction), over a short
 * fixed time. Returns a cancel function; the camera stays wherever it was when
 * cancelled. Reduced-motion users get the jump. Each frame goes through the
 * same camera setters, so linking, autosave and rendering behave as before.
 */
export function animateSnapCamera(
  view: RView,
  normal: ArrayLike<number>,
  render: () => void,
  up?: ArrayLike<number>,
  durationMs = 350,
): () => void {
  const camera = view.getActiveCamera();
  const focal: Vec3 = camera.getFocalPoint();
  const dist = camera.getDistance();
  const pos = camera.getPosition();
  const fromDir = unit([pos[0] - focal[0], pos[1] - focal[1], pos[2] - focal[2]]);
  const fromUp = unit(camera.getViewUp());
  const toDir = up ? fromDir : unit(normal);
  const toUp = up ? unit(up) : Math.abs(toDir[1]) > 0.9 ? ([0, 0, toDir[1] > 0 ? -1 : 1] as Vec3) : ([0, 1, 0] as Vec3);
  const reduced = typeof matchMedia === "function" && matchMedia("(prefers-reduced-motion: reduce)").matches;
  const apply = (d: Vec3, u: Vec3): void => {
    camera.setPosition(focal[0] + d[0] * dist, focal[1] + d[1] * dist, focal[2] + d[2] * dist);
    camera.setViewUp(u[0], u[1], u[2]);
    view.resetCameraClippingRange();
    render();
  };
  if (reduced || durationMs <= 0 || (dot(fromDir, toDir) > 0.99999 && dot(fromUp, toUp) > 0.99999)) {
    apply(toDir, toUp);
    return () => {};
  }
  let frame = 0;
  const t0 = performance.now();
  const step = (now: number): void => {
    const t = Math.min(1, (now - t0) / durationMs);
    if (t >= 1) {
      frame = 0;
      apply(toDir, toUp);
      return;
    }
    const e = t * t * (3 - 2 * t);
    apply(slerpUnit(fromDir, toDir, e), slerpUnit(fromUp, toUp, e));
    frame = requestAnimationFrame(step);
  };
  frame = requestAnimationFrame(step);
  return () => {
    if (frame) cancelAnimationFrame(frame);
    frame = 0;
  };
}

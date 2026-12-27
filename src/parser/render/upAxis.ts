import type { Vec3 } from "./types";
export type UpAxis = "y" | "z";

// CAD rotates Z-up geometry -90° about X for display. Mesh keeps geometry in
// solver space and uses the inverse rotation on camera directions instead.
export function modelVector(v: ArrayLike<number>, axis: UpAxis): Vec3 {
  return axis === "z" ? [v[0], -v[2], v[1]] : [v[0], v[1], v[2]];
}
export function displayVector(v: ArrayLike<number>, axis: UpAxis): Vec3 {
  return axis === "z" ? [v[0], v[2], -v[1]] : [v[0], v[1], v[2]];
}
export function snapUp(normal: ArrayLike<number>, axis: UpAxis): Vec3 {
  return modelVector(Math.abs(normal[1]) > 0.9 ? [0, 0, normal[1] > 0 ? -1 : 1] : [0, 1, 0], axis);
}

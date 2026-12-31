/** The bounding box of a mesh's nodes. Pure module. */
import type { MdpaModel } from "./types";

export function boundsOf(coords: Float32Array, n: number): MdpaModel["bounds"] {
  const min: [number, number, number] = [Infinity, Infinity, Infinity];
  const max: [number, number, number] = [-Infinity, -Infinity, -Infinity];
  for (let i = 0; i < n; i++) {
    for (let k = 0; k < 3; k++) {
      const v = coords[i * 3 + k];
      if (v < min[k]) min[k] = v;
      if (v > max[k]) max[k] = v;
    }
  }
  return n === 0 ? { min: [0, 0, 0], max: [0, 0, 0] } : { min, max };
}

import type { Point } from "./profile";

export type AreaKernel = typeof import("kkss-common/node").signedDoubleAreas;
type Tri = [number, number, number];

/** Pack all cells once. Never cross the Wasm boundary per triangle. */
export function triangleAreas(points: Point[], triangles: Tri[], kernel: AreaKernel): Float64Array | undefined {
  // signed() halves each determinant before adding. Scaling the sum by 1/2
  // is equivalent unless an intermediate underflows or overflows. Keep
  // coordinates well inside that range, including cancellation in products.
  for (let i = 0; i < points.length; i++) {
    const x = Math.abs(points[i][0]), y = Math.abs(points[i][1]);
    if ((x !== 0 && x < 1e-100) || (y !== 0 && y < 1e-100) || x > 1e100 || y > 1e100) return;
  }
  const xy = new Float64Array(6 * triangles.length);
  const offsets = new Uint32Array(triangles.length + 1);
  for (let i = 0; i < triangles.length; i++) {
    const t = triangles[i], a = points[t[0]], b = points[t[1]], c = points[t[2]];
    const k = 6 * i;
    xy[k] = a[0];
    xy[k + 1] = a[1];
    xy[k + 2] = b[0];
    xy[k + 3] = b[1];
    xy[k + 4] = c[0];
    xy[k + 5] = c[1];
    offsets[i + 1] = 3 * (i + 1);
  }
  try {
    const areas = kernel(xy, offsets);
    for (let i = 0; i < areas.length; i++) areas[i] /= 2;
    return areas;
  } catch {
    return undefined;
  }
}

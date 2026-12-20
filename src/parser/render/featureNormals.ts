/**
 * Feature-angle point normals for display-only smooth shading (roadmap item
 * 71c). vtk.js `PolyDataNormals` averages the normals of every cell at a point,
 * which rounds off the hard edges of a mechanical part. This splits a point
 * into one copy per group of incident faces whose normals agree within
 * `featureDeg`, each copy with its own angle-weighted normal.
 *
 * Contract that keeps the rest of the viewer untouched:
 *  - cell order and count are unchanged, so pick maps and per-cell scalars
 *    still line up;
 *  - the first group at a point keeps the original index, extra groups are
 *    APPENDED after the original points, so lines and verts (which reference
 *    original indices) stay valid;
 *  - `pointSource[i]` is the original point of output point `i`, for copying
 *    point scalars.
 *
 * Pure: no DOM, no vtk.js.
 */

export interface FeatureNormalsResult {
  /** Original points followed by the split copies (xyz triples). */
  points: Float32Array;
  /** vtk cell-array format `[n, i0..., n, ...]`, re-indexed. */
  polys: Uint32Array;
  /** One unit normal per output point (xyz triples). */
  normals: Float32Array;
  /** Original point index for every output point. */
  pointSource: Uint32Array;
  /** Number of points added by splitting. */
  splitCount: number;
}

interface Cluster {
  nx: number;
  ny: number;
  nz: number;
  /** Output point index for this group. */
  index: number;
}

export interface FeatureNormalsKernel {
  compute(points: Float32Array, polys: Uint32Array, featureDeg: number): FeatureNormalsResult;
}

export function computeFeatureNormals(
  points: Float32Array,
  polys: Uint32Array,
  featureDeg: number,
  kernel?: FeatureNormalsKernel
): FeatureNormalsResult {
  if (!kernel) return computeFeatureNormalsTs(points, polys, featureDeg);
  if (!points || !polys || points.length % 3 !== 0) {
    return computeFeatureNormalsTs(points, polys, featureDeg);
  }
  return kernel.compute(points, polys, featureDeg);
}

/** Pure TypeScript oracle/fallback for `computeFeatureNormals`. */
export function computeFeatureNormalsTs(
  points: Float32Array,
  polys: Uint32Array,
  featureDeg: number
): FeatureNormalsResult {
  const nPts = Math.floor(points.length / 3);
  const cosT = Math.cos((Math.max(0, Math.min(180, featureDeg)) * Math.PI) / 180);

  // Pass 1: per-cell unit normal (Newell) and the cell start offsets.
  const cellStart: number[] = [];
  const cellNormal: number[] = [];
  for (let p = 0; p < polys.length; ) {
    const n = polys[p];
    cellStart.push(p);
    let nx = 0;
    let ny = 0;
    let nz = 0;
    for (let k = 0; k < n; k++) {
      const a = polys[p + 1 + k] * 3;
      const b = polys[p + 1 + ((k + 1) % n)] * 3;
      const ax = points[a], ay = points[a + 1], az = points[a + 2];
      const bx = points[b], by = points[b + 1], bz = points[b + 2];
      nx += (ay - by) * (az + bz);
      ny += (az - bz) * (ax + bx);
      nz += (ax - bx) * (ay + by);
    }
    const len = Math.hypot(nx, ny, nz);
    if (len > 0) {
      nx /= len; ny /= len; nz /= len;
    } else {
      nx = ny = nz = 0; // degenerate cell: contributes nothing, never NaN
    }
    cellNormal.push(nx, ny, nz);
    p += n + 1;
  }

  // Pass 2: cluster the corners at each point, in cell order (deterministic).
  const clusters: Cluster[][] = new Array(nPts);
  const outPolys = new Uint32Array(polys.length);
  const baseNormals = new Float64Array(nPts * 3);
  const extraNormals: number[] = [];
  const extraSource: number[] = [];

  const addTo = (c: Cluster, wx: number, wy: number, wz: number): void => {
    c.nx += wx; c.ny += wy; c.nz += wz;
    if (c.index < nPts) {
      baseNormals[c.index * 3] += wx;
      baseNormals[c.index * 3 + 1] += wy;
      baseNormals[c.index * 3 + 2] += wz;
    } else {
      const o = (c.index - nPts) * 3;
      extraNormals[o] += wx;
      extraNormals[o + 1] += wy;
      extraNormals[o + 2] += wz;
    }
  };

  for (let ci = 0; ci < cellStart.length; ci++) {
    const p = cellStart[ci];
    const n = polys[p];
    outPolys[p] = n;
    const fx = cellNormal[ci * 3], fy = cellNormal[ci * 3 + 1], fz = cellNormal[ci * 3 + 2];
    for (let k = 0; k < n; k++) {
      const pt = polys[p + 1 + k];
      // Corner angle at this vertex weights the contribution.
      const prev = polys[p + 1 + ((k + n - 1) % n)] * 3;
      const next = polys[p + 1 + ((k + 1) % n)] * 3;
      const c0 = pt * 3;
      const e1x = points[prev] - points[c0], e1y = points[prev + 1] - points[c0 + 1], e1z = points[prev + 2] - points[c0 + 2];
      const e2x = points[next] - points[c0], e2y = points[next + 1] - points[c0 + 1], e2z = points[next + 2] - points[c0 + 2];
      const l1 = Math.hypot(e1x, e1y, e1z);
      const l2 = Math.hypot(e2x, e2y, e2z);
      let w = 0;
      if (l1 > 0 && l2 > 0) {
        const cs = Math.max(-1, Math.min(1, (e1x * e2x + e1y * e2y + e1z * e2z) / (l1 * l2)));
        w = Math.acos(cs);
      }
      const list = clusters[pt] ?? (clusters[pt] = []);
      let chosen: Cluster | undefined;
      if (fx !== 0 || fy !== 0 || fz !== 0) {
        for (const c of list) {
          const cl = Math.hypot(c.nx, c.ny, c.nz);
          if (cl === 0) continue;
          if ((c.nx * fx + c.ny * fy + c.nz * fz) / cl >= cosT - 1e-9) {
            chosen = c;
            break;
          }
        }
      }
      if (!chosen) {
        let index = pt;
        if (list.length > 0) {
          index = nPts + extraSource.length;
          extraSource.push(pt);
          extraNormals.push(0, 0, 0);
        }
        chosen = { nx: 0, ny: 0, nz: 0, index };
        list.push(chosen);
      }
      addTo(chosen, fx * w, fy * w, fz * w);
      outPolys[p + 1 + k] = chosen.index;
    }
  }

  const total = nPts + extraSource.length;
  const outPoints = new Float32Array(total * 3);
  outPoints.set(points.subarray(0, nPts * 3));
  const pointSource = new Uint32Array(total);
  for (let i = 0; i < nPts; i++) pointSource[i] = i;
  for (let j = 0; j < extraSource.length; j++) {
    const s = extraSource[j];
    pointSource[nPts + j] = s;
    outPoints[(nPts + j) * 3] = points[s * 3];
    outPoints[(nPts + j) * 3 + 1] = points[s * 3 + 1];
    outPoints[(nPts + j) * 3 + 2] = points[s * 3 + 2];
  }

  const normals = new Float32Array(total * 3);
  const put = (i: number, x: number, y: number, z: number): void => {
    const len = Math.hypot(x, y, z);
    if (len > 0) {
      normals[i * 3] = x / len;
      normals[i * 3 + 1] = y / len;
      normals[i * 3 + 2] = z / len;
    }
  };
  for (let i = 0; i < nPts; i++) put(i, baseNormals[i * 3], baseNormals[i * 3 + 1], baseNormals[i * 3 + 2]);
  for (let j = 0; j < extraSource.length; j++) put(nPts + j, extraNormals[j * 3], extraNormals[j * 3 + 1], extraNormals[j * 3 + 2]);

  return { points: outPoints, polys: outPolys, normals, pointSource, splitCount: extraSource.length };
}

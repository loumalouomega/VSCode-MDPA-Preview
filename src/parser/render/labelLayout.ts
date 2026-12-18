// Screen-space labelling as data (roadmap item 22 F). Projection and
// declutter are plain typed-array maths so Node can test them and so a label
// pass over 100 000 nodes allocates nothing per point.

/** The pane's rectangle in CSS pixels, y measured from the TOP of the canvas. */
export interface TileRect {
  left: number;
  top: number;
  width: number;
  height: number;
}

export interface ProjectedPoints {
  /** CSS pixels from the canvas's left edge. */
  x: Float32Array;
  /** CSS pixels from the canvas's top edge. */
  y: Float32Array;
  /** NDC depth, -1 near .. 1 far. */
  z: Float32Array;
  /** 1 when the point is in front of the far plane and inside the tile. */
  inside: Uint8Array;
}

/**
 * Project world points through a row-major 4x4 composite (view x projection)
 * matrix — the layout vtk.js's `getCompositeProjectionMatrix` returns — into a
 * tile. A point behind the camera (w <= 0) is never inside.
 */
export function projectPoints(matrix: ArrayLike<number>, points: Float32Array, tile: TileRect): ProjectedPoints {
  const n = Math.floor(points.length / 3);
  const x = new Float32Array(n);
  const y = new Float32Array(n);
  const z = new Float32Array(n);
  const inside = new Uint8Array(n);
  const m = matrix;
  for (let i = 0; i < n; i++) {
    const px = points[i * 3];
    const py = points[i * 3 + 1];
    const pz = points[i * 3 + 2];
    const w = m[12] * px + m[13] * py + m[14] * pz + m[15];
    if (!(w > 0)) continue;
    const nx = (m[0] * px + m[1] * py + m[2] * pz + m[3]) / w;
    const ny = (m[4] * px + m[5] * py + m[6] * pz + m[7]) / w;
    const nz = (m[8] * px + m[9] * py + m[10] * pz + m[11]) / w;
    x[i] = tile.left + (nx * 0.5 + 0.5) * tile.width;
    y[i] = tile.top + (1 - (ny * 0.5 + 0.5)) * tile.height;
    z[i] = nz;
    if (nx >= -1 && nx <= 1 && ny >= -1 && ny <= 1 && nz >= -1 && nz <= 1) inside[i] = 1;
  }
  return { x, y, z, inside };
}

export interface LayoutOptions {
  /** Hard cap on labels returned. */
  maxLabels: number;
  /** Minimum spacing between kept labels, CSS pixels (declutter grid cell). */
  cell: number;
  /** Points to skip, 1 = hidden behind a surface (parallel to the projection). */
  hidden?: Uint8Array;
  /**
   * When set, the point nearest the camera (smallest NDC depth) wins each grid
   * square instead of the first in index order, so zooming in always reveals
   * the labels closest to the viewer. One pass, no sort.
   */
  nearestFirst?: boolean;
}

/**
 * The indices to label: inside the tile, not hidden, one per `cell`-sized grid
 * square (the first in index order wins, so the choice is stable across camera
 * moves that do not change which squares are occupied), at most `maxLabels`.
 */
export function layoutLabels(p: ProjectedPoints, tile: TileRect, o: LayoutOptions): number[] {
  const cell = Math.max(1, o.cell);
  const cols = Math.max(1, Math.ceil(tile.width / cell));
  const rows = Math.max(1, Math.ceil(tile.height / cell));
  if (o.nearestFirst) {
    const best = new Int32Array(cols * rows).fill(-1);
    for (let i = 0; i < p.inside.length; i++) {
      if (!p.inside[i] || (o.hidden && o.hidden[i])) continue;
      const c = Math.floor((p.x[i] - tile.left) / cell);
      const r = Math.floor((p.y[i] - tile.top) / cell);
      if (c < 0 || c >= cols || r < 0 || r >= rows) continue;
      const k = r * cols + c;
      if (best[k] < 0 || p.z[i] < p.z[best[k]]) best[k] = i;
    }
    const out: number[] = [];
    for (let k = 0; k < best.length && out.length < o.maxLabels; k++) if (best[k] >= 0) out.push(best[k]);
    return out;
  }
  const taken = new Uint8Array(cols * rows);
  const keep: number[] = [];
  for (let i = 0; i < p.inside.length && keep.length < o.maxLabels; i++) {
    if (!p.inside[i] || (o.hidden && o.hidden[i])) continue;
    const c = Math.floor((p.x[i] - tile.left) / cell);
    const r = Math.floor((p.y[i] - tile.top) / cell);
    if (c < 0 || c >= cols || r < 0 || r >= rows) continue;
    const k = r * cols + c;
    if (taken[k]) continue;
    taken[k] = 1;
    keep.push(i);
  }
  return keep;
}

/**
 * Occlusion against a depth snapshot: a point is hidden when something nearer
 * was drawn at its pixel. `depth` holds the buffer's NDC depth per device
 * pixel (row 0 at the BOTTOM, as GL returns it); `scale` converts CSS to device
 * pixels. `eps` absorbs the depth buffer's quantisation.
 */
export function occludedPoints(
  p: ProjectedPoints,
  depth: Float32Array,
  depthWidth: number,
  depthHeight: number,
  scale: number,
  canvasCssHeight: number,
  eps: number
): Uint8Array {
  const hidden = new Uint8Array(p.inside.length);
  for (let i = 0; i < p.inside.length; i++) {
    if (!p.inside[i]) continue;
    const dx = Math.floor(p.x[i] * scale);
    const dy = Math.floor((canvasCssHeight - p.y[i]) * scale);
    if (dx < 0 || dx >= depthWidth || dy < 0 || dy >= depthHeight) continue;
    if (p.z[i] > depth[dy * depthWidth + dx] + eps) hidden[i] = 1;
  }
  return hidden;
}


export interface ScreenLabelPick {
  index: number;
  x: number;
  y: number;
}

export interface PickScreenLabelsOptions {
  maxLabels: number;
  cell: number;
  nearestFirst?: boolean;
  /** Depth buffer of the rendered frame (CSS pixels scaled by `scale`), matching occludedPoints. */
  depth?: {
    /** Decoded NDC depth per device pixel, OR raw vtk.js RGBA depth texels. */
    depth?: Float32Array;
    texels?: Uint8Array;
    width: number;
    height: number;
    scale: number;
    canvasCssHeight: number;
    eps: number;
  };
}

/**
 * Stateful projection / occlusion / declutter pass for large label sets
 * (roadmap item 60). `step(maxPoints)` scans the next slice of points within
 * the caller's frame budget and `result()` returns the same picks as the
 * one-shot `pickScreenLabels`: projects each point, tests the depth buffer and
 * declutters on the grid without allocating per-point x/y/z/inside arrays.
 */
export interface ScreenLabelPickSession {
  /** Scans at most `maxPoints` more points; true once nothing is left to scan. */
  step(maxPoints: number): boolean;
  /** Picks (capped by maxLabels, in grid order for nearestFirst) and occlusion count. */
  result(): { picked: ScreenLabelPick[]; occluded: number };
}

export function createScreenLabelPickSession(
  matrix: ArrayLike<number>,
  points: Float32Array,
  tile: TileRect,
  o: PickScreenLabelsOptions
): ScreenLabelPickSession {
  const n = Math.floor(points.length / 3);
  const cell = Math.max(1, o.cell);
  const cols = Math.max(1, Math.ceil(tile.width / cell));
  const rows = Math.max(1, Math.ceil(tile.height / cell));
  const m = matrix;
  const m0 = m[0], m1 = m[1], m2 = m[2], m3 = m[3];
  const m4 = m[4], m5 = m[5], m6 = m[6], m7 = m[7];
  const m8 = m[8], m9 = m[9], m10 = m[10], m11 = m[11];
  const m12 = m[12], m13 = m[13], m14 = m[14], m15 = m[15];
  const depth = o.depth;
  const depthData = depth?.depth;
  const texels = depth?.texels;
  const dw = depth?.width ?? 0;
  const dh = depth?.height ?? 0;
  const dscale = depth?.scale ?? 1;
  const dheight = depth?.canvasCssHeight ?? 0;
  const deps = depth?.eps ?? 0;
  const hasDepth = !!(depthData || texels);
  const maxLabels = o.maxLabels;
  const left = tile.left, top = tile.top;
  const halfW = tile.width * 0.5, halfH = tile.height * 0.5;
  const invCell = 1 / cell;
  let occluded = 0;
  let cursor = 0;
  let done = n === 0;
  const nextEnd = (maxPoints: number): number => {
    if (!(maxPoints > 0)) return cursor;
    if (maxPoints === Infinity) return n;
    const limit = cursor + Math.floor(maxPoints);
    return limit > n ? n : limit;
  };
  if (!o.nearestFirst) {
    const taken = new Uint8Array(cols * rows);
    const picked: ScreenLabelPick[] = [];
    const scan = (end: number): void => {
      for (let i = cursor, pi = cursor * 3; i < end && picked.length < maxLabels; i++, pi += 3) {
        const px = points[pi], py = points[pi + 1], pz = points[pi + 2];
        const w = m12 * px + m13 * py + m14 * pz + m15;
        if (!(w > 0)) continue;
        const cx = m0 * px + m1 * py + m2 * pz + m3;
        if (!(cx >= -w && cx <= w)) continue;
        const cy = m4 * px + m5 * py + m6 * pz + m7;
        if (!(cy >= -w && cy <= w)) continue;
        const cz = m8 * px + m9 * py + m10 * pz + m11;
        if (!(cz >= -w && cz <= w)) continue;
        const invW = 1 / w;
        const x = left + (cx * invW + 1) * halfW;
        const y = top + (1 - cy * invW) * halfH;
        const c = ((x - left) * invCell) | 0;
        const r = ((y - top) * invCell) | 0;
        if (c < 0 || c >= cols || r < 0 || r >= rows) continue;
        const k = r * cols + c;
        if (taken[k]) continue;
        if (hasDepth) {
          const dx = (x * dscale) | 0;
          const dy = ((dheight - y) * dscale) | 0;
          if (dx >= 0 && dx < dw && dy >= 0 && dy < dh) {
            const nz = cz * invW;
            const oi = (dy * dw + dx) * 4;
            const hidden = texels
              ? (nz - deps + 1) * 32767.5 > texels[oi] * 256 + texels[oi + 1]
              : nz > depthData![dy * dw + dx] + deps;
            if (hidden) {
              occluded++;
              continue;
            }
          }
        }
        taken[k] = 1;
        picked.push({ index: i, x, y });
      }
    };
    return {
      step(maxPoints) {
        if (done) return true;
        const end = nextEnd(maxPoints);
        if (end > cursor) {
          scan(end);
          cursor = end;
        }
        if (cursor >= n || picked.length >= maxLabels) done = true;
        return done;
      },
      result() {
        return { picked, occluded };
      },
    };
  }
  const best = new Int32Array(cols * rows).fill(-1);
  const bestZ = new Float32Array(cols * rows);
  const bestX = new Float32Array(cols * rows);
  const bestY = new Float32Array(cols * rows);
  const scan = (end: number): void => {
    for (let i = cursor, pi = cursor * 3; i < end; i++, pi += 3) {
      const px = points[pi], py = points[pi + 1], pz = points[pi + 2];
      const w = m12 * px + m13 * py + m14 * pz + m15;
      if (!(w > 0)) continue;
      const cx = m0 * px + m1 * py + m2 * pz + m3;
      if (!(cx >= -w && cx <= w)) continue;
      const cy = m4 * px + m5 * py + m6 * pz + m7;
      if (!(cy >= -w && cy <= w)) continue;
      const cz = m8 * px + m9 * py + m10 * pz + m11;
      if (!(cz >= -w && cz <= w)) continue;
      const invW = 1 / w;
      const x = left + (cx * invW + 1) * halfW;
      const y = top + (1 - cy * invW) * halfH;
      const c = ((x - left) * invCell) | 0;
      const r = ((y - top) * invCell) | 0;
      if (c < 0 || c >= cols || r < 0 || r >= rows) continue;
      const k = r * cols + c;
      const nz = cz * invW;
      // The nearest candidate seen so far already wins this square, so a farther
      // point cannot change the result and skips the depth-buffer texel lookup.
      if (best[k] >= 0 && nz >= bestZ[k]) continue;
      if (hasDepth) {
        const dx = (x * dscale) | 0;
        const dy = ((dheight - y) * dscale) | 0;
        if (dx >= 0 && dx < dw && dy >= 0 && dy < dh) {
          const oi = (dy * dw + dx) * 4;
          const hidden = texels
            ? (nz - deps + 1) * 32767.5 > texels[oi] * 256 + texels[oi + 1]
            : nz > depthData![dy * dw + dx] + deps;
          if (hidden) {
            occluded++;
            continue;
          }
        }
      }
      best[k] = i;
      bestZ[k] = nz;
      bestX[k] = x;
      bestY[k] = y;
    }
  };
  return {
    step(maxPoints) {
      if (done) return true;
      const end = nextEnd(maxPoints);
      if (end > cursor) {
        scan(end);
        cursor = end;
      }
      if (cursor >= n) done = true;
      return done;
    },
    result() {
      const picked: ScreenLabelPick[] = [];
      for (let k = 0; k < best.length && picked.length < maxLabels; k++) {
        if (best[k] >= 0) picked.push({ index: best[k], x: bestX[k], y: bestY[k] });
      }
      return { picked, occluded };
    },
  };
}

/**
 * One pass for large label sets: projects each point, tests the depth buffer
 * and declutters on the grid without allocating per-point x/y/z/inside arrays.
 * The kept labels carry their screen position; the result is identical to
 * projectPoints -> occludedPoints -> layoutLabels (tested in labelLayout.test).
 */
export function pickScreenLabels(
  matrix: ArrayLike<number>,
  points: Float32Array,
  tile: TileRect,
  o: PickScreenLabelsOptions
): { picked: ScreenLabelPick[]; occluded: number } {
  const session = createScreenLabelPickSession(matrix, points, tile, o);
  session.step(Infinity);
  return session.result();
}

/** Project one point to a tile, matching projectPoints for reused (pinned) labels. */
export function projectSinglePoint(
  matrix: ArrayLike<number>,
  points: Float32Array,
  index: number,
  tile: TileRect
): { x: number; y: number; inside: boolean } {
  const px = points[index * 3], py = points[index * 3 + 1], pz = points[index * 3 + 2];
  const w = matrix[12] * px + matrix[13] * py + matrix[14] * pz + matrix[15];
  if (!(w > 0)) return { x: 0, y: 0, inside: false };
  const nx = (matrix[0] * px + matrix[1] * py + matrix[2] * pz + matrix[3]) / w;
  const ny = (matrix[4] * px + matrix[5] * py + matrix[6] * pz + matrix[7]) / w;
  const nz = (matrix[8] * px + matrix[9] * py + matrix[10] * pz + matrix[11]) / w;
  return {
    x: tile.left + (nx * 0.5 + 0.5) * tile.width,
    y: tile.top + (1 - (ny * 0.5 + 0.5)) * tile.height,
    inside: nx >= -1 && nx <= 1 && ny >= -1 && ny <= 1 && nz >= -1 && nz <= 1,
  };
}

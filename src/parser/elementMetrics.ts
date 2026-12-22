/**
 * WASM-accelerated wrapper over `elementMetricsCore.ts` (roadmap item 87, Phase 2).
 * Pure TS implementations live in `elementMetricsCore.ts` so browser/webview bundles
 * can import them without pulling Node-only `mdpaWasm.ts`.
 */

import { MdpaModel } from "./types";
import { decompositionFor } from "./cellDecomposition";
import { MetricResult, finalize } from "./meshQuality";
import { freeQuietly, loadMdpaWasm, wasmOrFallback, type MdpaWasmModule } from "./mdpaWasm";
import {
  SOLVER_METRIC_KEYS,
  SOLVER_SPECS,
  SolverMetricKey,
  Vec3,
  computeSolverMetricsTs,
  measure,
  median,
  scaledJacobian,
  shapeOf,
  skewness,
  taper,
  warpage,
} from "./elementMetricsCore";

export * from "./elementMetricsCore";

/** Flat decomposition tables handed to the Rust kernel, cached per cell type. */
const decompCache = new Map<number, { kind: number; flat: Int32Array }>();
function flatDecomposition(cellType: number | undefined): { kind: number; flat: Int32Array } {
  const ct = cellType ?? -1;
  let hit = decompCache.get(ct);
  if (!hit) {
    const d = decompositionFor(cellType);
    const rows = d.tets ?? d.tris;
    hit = { kind: d.tets ? 2 : d.tris ? 1 : 0, flat: Int32Array.from(rows ? rows.flat() : []) };
    decompCache.set(ct, hit);
  }
  return hit;
}

/**
 * Same result as `computeSolverMetricsTs`, with the per-cell kernels run in the
 * Rust/WASM crate when it is available (roadmap item 87, Phase 2). Banding,
 * block medians and `finalize` stay here, so only raw values cross the boundary.
 */
export function computeSolverMetrics(model: MdpaModel, keys: readonly SolverMetricKey[] = SOLVER_METRIC_KEYS): MetricResult[] {
  const wasm = loadMdpaWasm();
  if (!wasm?.WasmMetricsMesh) return computeSolverMetricsTs(model, keys);
  const Mesh = wasm.WasmMetricsMesh;
  return wasmOrFallback(() => computeSolverMetricsWasm(model, keys, Mesh), () => computeSolverMetricsTs(model, keys));
}

function computeSolverMetricsWasm(
  model: MdpaModel,
  keys: readonly SolverMetricKey[],
  Mesh: NonNullable<MdpaWasmModule["WasmMetricsMesh"]>
): MetricResult[] {
  const wanted = new Set(keys);
  let blocks = model.blocks.filter((b) => b.kind === "Elements");
  if (blocks.length === 0) blocks = model.blocks.filter((b) => decompositionFor(b.vtkCellType).corners > 0);

  // One slot per cell at most, so the values never grow an array.
  const capacity = blocks.reduce((n, b) => n + b.count, 0);
  const values = {} as Record<SolverMetricKey, Float64Array>;
  const filled = {} as Record<SolverMetricKey, number>;
  for (const k of SOLVER_METRIC_KEYS) {
    values[k] = new Float64Array(wanted.has(k) ? capacity : 0);
    filled[k] = 0;
  }
  const bad: Record<SolverMetricKey, { id: number; value: number }[]> = {
    scaledJacobian: [], skewness: [], warpage: [], taper: [], radiusRatio: [], volumeRatio: [],
  };
  const push = (k: SolverMetricKey, v: number, id: number): void => {
    if (!Number.isFinite(v) || !wanted.has(k)) return;
    values[k][filled[k]++] = v;
    const spec = SOLVER_SPECS[k];
    const acceptable = spec.thresholds[1]; // better than this is good or acceptable
    if (!(spec.higherIsBetter ? v > acceptable || v > spec.thresholds[0] : v < acceptable || v < spec.thresholds[0])) bad[k].push({ id, value: v });
  };
  const slots: SolverMetricKey[] = ["scaledJacobian", "skewness", "warpage", "taper", "radiusRatio"];

  const mesh = new Mesh(model.nodeIds.subarray(0, model.nodeCount), model.coords.subarray(0, model.nodeCount * 3));
  try {
    for (const block of blocks) {
      const shape = shapeOf(block.vtkCellType);
      const dec = decompositionFor(block.vtkCellType);
      if (!shape && !dec.corners) continue;
      const need = shape ? Math.max(shape.corners, ...(shape.mids ? [...shape.mids.values()].map((m) => m + 1) : [0])) : dec.corners;
      if (shape && shape.id > 9) {
        const nodeIndex = new Map<number, number>();
        for (let i = 0; i < model.nodeCount; i++) nodeIndex.set(model.nodeIds[i], i);
        const cells: { id: number; pts: Vec3[]; vol: number }[] = [];
        for (let i = 0; i < block.count; i++) {
          const base = i * block.stride;
          const pts: Vec3[] = [];
          let ok = block.stride >= need || block.stride >= shape.corners;
          for (let k = 0; ok && k < Math.min(block.stride, need); k++) {
            const idx = nodeIndex.get(block.connectivity[base + k]);
            if (idx === undefined) { ok = false; break; }
            pts.push([model.coords[idx * 3], model.coords[idx * 3 + 1], model.coords[idx * 3 + 2]]);
          }
          if (!ok) continue;
          const id = block.entityIds[i];
          const sj = scaledJacobian(pts, shape); if (sj !== undefined) push("scaledJacobian", sj, id);
          const sk = skewness(pts, shape); if (sk !== undefined) push("skewness", sk, id);
          const wp = warpage(pts, shape); if (wp !== undefined) push("warpage", wp, id);
          const tp = taper(pts, shape); if (tp !== undefined) push("taper", tp, id);
          if (dec.corners > 0) cells.push({ id, pts, vol: measure(pts, block.vtkCellType ?? 0) });
        }
        if (wanted.has("volumeRatio") && cells.length > 1) {
          const med = median(cells.map((c) => c.vol).filter((v) => v > 0));
          for (const c of cells) {
            if (med <= 0) break;
            push("volumeRatio", c.vol > 0 ? Math.max(c.vol / med, med / c.vol) : Infinity, c.id);
          }
        }
        continue;
      }
      const fd = flatDecomposition(block.vtkCellType);
      const raw = mesh.block(block.connectivity, block.count, block.stride, shape ? shape.id : 0, need, fd.kind, fd.flat);
      const volIds = new Int32Array(block.count);
      const vols = new Float64Array(block.count);
      let volCount = 0;
      for (let i = 0; i < block.count; i++) {
        const o = i * 6;
        const id = block.entityIds[i];
        for (let s = 0; s < 5; s++) if (!Number.isNaN(raw[o + s])) push(slots[s], raw[o + s], id);
        if (dec.corners > 0 && !Number.isNaN(raw[o + 5])) { volIds[volCount] = id; vols[volCount++] = raw[o + 5]; }
      }
      if (wanted.has("volumeRatio") && volCount > 1) {
        const med = median(vols.subarray(0, volCount).filter((v) => v > 0));
        if (med > 0) {
          for (let i = 0; i < volCount; i++) {
            push("volumeRatio", vols[i] > 0 ? Math.max(vols[i] / med, med / vols[i]) : Infinity, volIds[i]);
          }
        }
      }
    }
  } finally {
    freeQuietly(mesh);
  }

  const out: MetricResult[] = [];
  for (const k of SOLVER_METRIC_KEYS) {
    if (!wanted.has(k) || filled[k] === 0) continue;
    out.push(finalize(SOLVER_SPECS[k], values[k].subarray(0, filled[k]), bad[k]));
  }
  return out;
}

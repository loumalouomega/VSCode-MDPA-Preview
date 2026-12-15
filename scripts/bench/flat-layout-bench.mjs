#!/usr/bin/env node
/**
 * Prototype measurement for roadmap item 87's flat-layout follow-up: can
 * `modelToMeshio` skip the per-cell layout objects by consuming flat typed
 * arrays straight from the Rust `build_layout`? On the Phase 3d model
 * (212k nodes / 1,009,490 tets) measures, median of 3:
 *   - TS `buildCellLayout` alone (today's layout cost);
 *   - TS layout + the grouping/fill replica of modelToMeshio's cell loops
 *     (group by block, fill connectivity, build carriers cellKind/cellId
 *     from the entity maps) — today's layout+group segment;
 *   - Rust flat extraction alone (finish + flat arrays + map pairs);
 *   - Rust flat + a flat consumer: contiguous-run grouping by blockIndex,
 *     connectivity by typed-array range copy, carriers from pair arrays —
 *     no cell objects, no blockCellIdx arrays, no Map materialization;
 *   - full `modelToMeshio(..., {carriers:true})` for reference.
 * The flat consumer's output is checksum-compared against the TS replica.
 *
 * Usage: npm run build:tests && npm run build:mdpa-wasm && \
 *        node scripts/bench/flat-layout-bench.mjs
 */
import { createRequire } from "node:module";
import * as path from "node:path";
import { fileURLToPath } from "node:url";

const require = createRequire(import.meta.url);
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const R = path.join(root, "out/parser/");
const { modelToMeshio } = require(R + "meshioConvert.js");
const { buildCellLayout } = require(R + "writers/writerCommon.js");
const { loadMdpaWasm } = require(R + "mdpaWasm.js");

// The Phase 3d bench model: 60x60x59 nodes, ~1M tets (as pipeline-eval).
const nx = 60, ny = 60, nz = 59;
const id = (i, j, k) => 1 + i + nx * (j + ny * k);
const N = nx * ny * nz;
const nodeIds = new Int32Array(N), coords = new Float32Array(N * 3);
for (let k = 0; k < nz; k++)
  for (let j = 0; j < ny; j++)
    for (let i = 0; i < nx; i++) {
      const n = id(i, j, k) - 1;
      nodeIds[n] = n + 1;
      coords.set([i * 0.1 + 0.013, j * 0.1, k * 0.1], n * 3);
    }
const conn = [];
for (let k = 0; k < nz - 1; k++)
  for (let j = 0; j < ny - 1; j++)
    for (let i = 0; i < nx - 1; i++) {
      const n = [id(i, j, k), id(i + 1, j, k), id(i + 1, j + 1, k), id(i, j + 1, k), id(i, j, k + 1), id(i + 1, j, k + 1), id(i + 1, j + 1, k + 1), id(i, j + 1, k + 1)];
      for (const t of [[0, 1, 2, 5], [0, 2, 3, 7], [0, 4, 5, 7], [6, 5, 2, 7], [0, 5, 2, 7]])
        for (const x of t) conn.push(n[x]);
    }
const count = conn.length / 4;
const model = {
  nodeCount: N, nodeIds, coords,
  blocks: [{
    kind: "Elements", name: "E", vtkCellType: 10, count, stride: 4,
    entityIds: Int32Array.from({ length: count }, (_, i) => i + 1),
    connectivity: Int32Array.from(conn),
  }],
  subModelParts: [], meta: [],
  fields: [{ kind: "Nodal", variable: "T", components: 1, ids: nodeIds, values: Float64Array.from(nodeIds, (v) => v * 0.37) }],
  diagnostics: [], is3D: true, bounds: { min: [0, 0, 0], max: [6, 6, 6] },
};
console.log(`model: ${N.toLocaleString()} nodes, ${count.toLocaleString()} tets`);

const median = (xs) => [...xs].sort((a, b) => a - b)[Math.floor(xs.length / 2)];
async function time(label, fn) {
  const warm = await fn();
  const runs = [];
  for (let i = 0; i < 3; i++) {
    const t0 = performance.now();
    await fn();
    runs.push(performance.now() - t0);
  }
  console.log(`${label}: ${median(runs).toFixed(1)} ms`);
  return { ms: median(runs), warm };
}
const checksum = (a) => { let s = 0; for (let i = 0; i < a.length; i += 9973) s = (s + a[i] * (i + 1)) | 0; return s; };

// --- TS replica of modelToMeshio's cell loops (single tet block) ---
function tsGroupFill(layout) {
  const blockCellIdx = [[]];
  const byKey = new Map();
  for (let ci = 0; ci < layout.cells.length; ci++) {
    const cell = layout.cells[ci];
    const key = String(cell.blockIndex);
    let bi = byKey.get(key);
    if (bi === undefined) { bi = 0; byKey.set(key, bi); }
    blockCellIdx[bi].push(ci);
  }
  const idx = blockCellIdx[0];
  const stride = 4;
  const data = new Int32Array(idx.length * stride);
  for (let c = 0; c < idx.length; c++) {
    const nodes = layout.cells[idx[c]].nodes;
    for (let k = 0; k < stride; k++) data[c * stride + k] = nodes[k];
  }
  const cellKind = new Uint8Array(layout.cells.length).fill(255);
  const cellId = new Int32Array(layout.cells.length);
  for (const [eid, ci] of layout.elementIdToCell) { cellKind[ci] = 0; cellId[ci] = eid; }
  return { data, cellKind, cellId };
}

// --- Rust flat extraction ---
const wasm = loadMdpaWasm();
if (!wasm?.WasmLayoutBuilder) throw new Error("WasmLayoutBuilder missing — rebuild wasm (npm run build:mdpa-wasm)");
function rustFlat() {
  const meta = { blocks: model.blocks.map((b) => ({ kind: 0, vtkCellType: b.vtkCellType, stride: b.stride, count: b.count, name: b.name })) };
  const b = new wasm.WasmLayoutBuilder(JSON.stringify(meta));
  try {
    b.setNodes(model.nodeIds.subarray(0, model.nodeCount));
    for (const blk of model.blocks) b.addBlock(blk.entityIds, blk.connectivity);
    b.finish();
    return {
      types: b.cellTypes(), blockIndex: b.cellBlockIndex(), offsets: b.cellOffsets(), nodes: b.cellNodes(),
      eIds: b.elementMapIds(), eCells: b.elementMapCells(),
      cIds: b.conditionMapIds(), cCells: b.conditionMapCells(),
      gIds: b.geometryMapIds(), gCells: b.geometryMapCells(),
    };
  } finally { b.free(); }
}

// --- Flat consumer: contiguous runs (Rust emits block-by-block) ---
function flatGroupFill(f) {
  const n = f.types.length;
  // Run scan by blockIndex; tetra has no perm, so connectivity is a range copy.
  const data = new Int32Array(f.nodes.length);
  data.set(f.nodes.subarray(f.offsets[0], f.offsets[n]));
  const cellKind = new Uint8Array(n).fill(255);
  const cellId = new Int32Array(n);
  for (let i = 0; i < f.eIds.length; i++) { cellKind[f.eCells[i]] = 0; cellId[f.eCells[i]] = f.eIds[i]; }
  for (let i = 0; i < f.cIds.length; i++) { cellKind[f.cCells[i]] = 1; cellId[f.cCells[i]] = f.cIds[i]; }
  for (let i = 0; i < f.gIds.length; i++) { cellKind[f.gCells[i]] = 2; cellId[f.gCells[i]] = f.gIds[i]; }
  return { data, cellKind, cellId };
}

const tsLayout = await time("TS buildCellLayout only", async () => buildCellLayout(model, []));
const tsFull = await time("TS layout + group/fill replica", async () => tsGroupFill(buildCellLayout(model, [])));
const rustOnly = await time("Rust flat extraction only", async () => rustFlat());
const rustFull = await time("Rust flat + flat consumer", async () => flatGroupFill(rustFlat()));
await time("modelToMeshio carriers (production today)", async () => modelToMeshio(model, [], { carriers: true }));

const a = tsFull.warm, b = rustFull.warm;
const sameData = a.data.length === b.data.length && checksum(a.data) === checksum(b.data);
const sameKind = checksum(a.cellKind) === checksum(b.cellKind) && checksum(a.cellId) === checksum(b.cellId);
console.log(`flat output matches TS replica: data=${sameData} carriers=${sameKind}`);
console.log(`layout+group segment: TS ${tsFull.ms.toFixed(1)} ms vs Rust-flat ${rustFull.ms.toFixed(1)} ms (${(tsFull.ms / rustFull.ms).toFixed(2)}x)`);
console.log(`layout alone: TS ${tsLayout.ms.toFixed(1)} ms vs Rust extract ${rustOnly.ms.toFixed(1)} ms (${(tsLayout.ms / rustOnly.ms).toFixed(2)}x)`);

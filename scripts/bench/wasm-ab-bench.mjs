#!/usr/bin/env node
/**
 * A/B timing of two builds of the Rust/WASM core over the same tetrahedral mesh.
 *
 * The per-port benches compare TypeScript with Rust; this one compares Rust with
 * Rust, so a change to the crate or its build flags can be judged on its own.
 * Both builds are loaded into one process and run alternately, so a slow spell of the
 * machine hits both, and every result is hashed: a build that changes an output fails.
 *
 * Usage (after npm run build:tests):
 *   node scripts/bench/wasm-ab-bench.mjs --a <old mdpa-core dir> [--b <new dir>]
 *        [--n 34] [--rounds 9] [--only skin,iso] [--shuffle]
 * --b defaults to src/parser/wasm/mdpa-core.
 */
import { createRequire } from "node:module";
import { createHash } from "node:crypto";
import * as path from "node:path";
import { fileURLToPath } from "node:url";

const require = createRequire(import.meta.url);
const self = fileURLToPath(import.meta.url);
const root = path.resolve(path.dirname(self), "../..");
const shipped = path.join(root, "src/parser/wasm/mdpa-core");
const arg = (name, dflt) => {
  const i = process.argv.indexOf(`--${name}`);
  return i < 0 ? dflt : process.argv[i + 1];
};

/** Order-sensitive digest of a result; typed arrays by bytes, the rest by JSON. */
function digest(value) {
  const h = createHash("sha1");
  const walk = (v) => {
    if (ArrayBuffer.isView(v)) h.update(new Uint8Array(v.buffer, v.byteOffset, v.byteLength));
    else if (v instanceof Map || v instanceof Set) walk([...v]);
    else if (Array.isArray(v)) { h.update(`[${v.length}`); if (typeof v[0] === "number") h.update(Float64Array.from(v)); else v.forEach(walk); }
    else if (v && typeof v === "object") for (const k of Object.keys(v)) { h.update(k); walk(v[k]); }
    else h.update(String(v));
  };
  walk(value);
  return h.digest("hex").slice(0, 12);
}

function tetModel(n, shuffled) {
  const N = n * n * n;
  // --shuffle: random node numbering and cell order, the worst case for any
  // table that relies on neighbouring cells naming neighbouring nodes.
  let state = 1;
  const permutation = (len) => {
    const p = Int32Array.from({ length: len }, (_, i) => i);
    if (shuffled) for (let i = len - 1; i > 0; i--) {
      state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
      const j = Math.floor((state / 2 ** 32) * (i + 1));
      [p[i], p[j]] = [p[j], p[i]];
    }
    return p;
  };
  const nodeAt = permutation(N);
  const id = (i, j, k) => 1 + nodeAt[i + n * (j + n * k)];
  const nodeIds = Int32Array.from({ length: N }, (_, i) => i + 1);
  const coords = new Float32Array(N * 3);
  for (let k = 0; k < n; k++) for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) coords.set([i * 0.1, j * 0.1, k * 0.1], (id(i, j, k) - 1) * 3);
  const count = 5 * (n - 1) ** 3;
  const connectivity = new Int32Array(count * 4);
  const cellAt = permutation(count);
  let cell = 0;
  for (let k = 0; k < n - 1; k++) for (let j = 0; j < n - 1; j++) for (let i = 0; i < n - 1; i++) {
    const c = [id(i, j, k), id(i + 1, j, k), id(i + 1, j + 1, k), id(i, j + 1, k), id(i, j, k + 1), id(i + 1, j, k + 1), id(i + 1, j + 1, k + 1), id(i, j + 1, k + 1)];
    for (const t of [[0, 1, 2, 5], [0, 2, 3, 7], [0, 4, 5, 7], [6, 5, 2, 7], [0, 5, 2, 7]]) { const o = cellAt[cell++] * 4; t.forEach((x, q) => { connectivity[o + q] = c[x]; }); }
  }
  const top = (n - 1) * 0.1;
  return {
    nodeCount: N, nodeIds, coords,
    blocks: [{ kind: "Elements", name: "Element3D4N", vtkCellType: 10, count, stride: 4, entityIds: Int32Array.from({ length: count }, (_, i) => i + 1), propertyIds: new Int32Array(count), connectivity }],
    subModelParts: [], meta: [],
    fields: [
      { kind: "Nodal", variable: "TEMP", components: 1, ids: nodeIds, values: Float64Array.from({ length: N }, (_, i) => coords[i * 3] + 2 * coords[i * 3 + 1]), fixed: new Uint8Array(N) },
      { kind: "Nodal", variable: "DISPLACEMENT", components: 3, ids: nodeIds, values: Float64Array.from({ length: N * 3 }, (_, i) => Math.sin(i)), fixed: new Uint8Array(N) },
    ],
    diagnostics: [], is3D: true, bounds: { min: [0, 0, 0], max: [top, top, top] },
  };
}

/**
 * The same mesh with a SubModelPart, elemental data and many constraints, for the
 * editing kernels. Ids leave gaps, as a mesh that was already edited has.
 */
function editModel(model) {
  const b = model.blocks[0];
  const half = b.count >> 1;
  const partNodes = Int32Array.from(new Set(b.connectivity.subarray(0, half * 4))).sort();
  const rows = Array.from({ length: Math.min(20000, model.nodeCount >> 1) }, (_, i) => ({
    kind: "linear", id: i + 1, constant: 0, weights: [0.5, 0.5],
    slaveIds: [model.nodeIds[i * 2]], masterIds: [model.nodeIds[i * 2 + 1], model.nodeIds[model.nodeCount - 1 - i]],
  }));
  return {
    ...model,
    constraints: [{ name: "LinearMasterSlaveConstraint", variables: ["DISPLACEMENT_X"], rows }],
    fields: [...model.fields, { kind: "Elemental", variable: "STRESS", components: 6, ids: b.entityIds, values: Float64Array.from({ length: b.count * 6 }, (_, i) => Math.cos(i)) }],
    subModelParts: [{
      name: "Half", path: "Half", nodeIds: partNodes, elementIds: b.entityIds.slice(0, half), conditionIds: new Int32Array(0), geometryIds: new Int32Array(0),
      constraintIds: Int32Array.from(rows, (r) => r.id), children: [], tableIds: [], data: {},
    }],
  };
}

const MODULES = ["collapseSliversHost.js", "cropMeshHost.js", "deleteSubModelPartHost.js", "linearizeHost.js", "removeOrphanNodesHost.js", "renumberMeshHost.js", "selectCellsHost.js", "elementMetrics.js", "fieldCalcHost.js", "flowBalanceHost.js", "sectionResultantHost.js", "tensorInvariantsHost.js", "extractSkin.js", "geomKernels.js", "mdpaWasm.js", "mergeNodesHost.js", "meshGeometryHost.js", "meshNormalsHost.js", "planeCutHost.js", "refineMeshHost.js", "remeshFieldsHost.js", "streamlinesHost.js", "render/displayGeometry.js", "surfaceDefectsHost.js", "writers/mdpaWriter.js", "writers/meshWriter.js", "writers/surfaceTrianglesHost.js"];

/** One build with its own copy of the compiled TypeScript that dispatches to it. */
function load(dir, model) {
  for (const k of Object.keys(require.cache)) if (k.startsWith(path.join(root, "out"))) delete require.cache[k];
  // Seed the module cache, so the ordinary loader picks this build up.
  const real = path.join(shipped, "mdpa_core.js");
  const file = path.resolve(dir, "mdpa_core.js");
  delete require.cache[real];
  delete require.cache[file];
  let memory;
  const Instance = WebAssembly.Instance;
  WebAssembly.Instance = function (m, imports) { const i = new Instance(m, imports); memory = i.exports.memory; return i; };
  const mod = require(file);
  WebAssembly.Instance = Instance;
  require.cache[real] = { id: real, filename: real, loaded: true, exports: mod };
  const cached = new Map();
  const P = (m) => { if (!cached.has(m)) throw new Error(`${m} was not preloaded`); return cached.get(m); };
  for (const m of MODULES) cached.set(m, require(path.join(root, "out/parser", m)));
  const wasm = P("mdpaWasm.js").loadMdpaWasm();
  if (wasm !== mod) throw new Error("the requested build was not the one loaded");
  const geom = P("geomKernels.js");
  const display = P("render/displayGeometry.js");
  const text = Buffer.from(P("writers/mdpaWriter.js").writeMdpaTs(model));
  const write = P("writers/meshWriter.js").writeMeshFile;
  const parser = P("mdpaWasm.js");
  const prep = display.prepareNodes(model);
  const b = model.blocks[0];
  const cells = Array.from({ length: b.count }, (_, i) => ({ cellType: 10, nodeIds: b.connectivity.subarray(i * 4, i * 4 + 4), entityId: b.entityIds[i] }));
  const mid = model.bounds.max[0] / 2 + 0.013;
  const edit = editModel(model);
  const odd = b.entityIds.filter((id) => id % 2);
  const loose = { ...edit, blocks: [{ ...b, count: b.count >> 1, entityIds: b.entityIds.subarray(0, b.count >> 1), propertyIds: b.propertyIds.subarray(0, b.count >> 1), connectivity: b.connectivity.subarray(0, (b.count >> 1) * 4) }], subModelParts: [], constraints: undefined };
  const cases = {
    parse: () => { const h = wasm.parseMdpaBytes(text); const r = [h.metaJson(), h.nodeIds(), h.coords(), h.blockConnectivity(0), h.fieldValues(0), h.fieldValues(1)]; h.free(); return r; },
    summary: () => { const s = new wasm.WasmMdpaSummaryScanner(); s.feedChunk(text); const r = s.finishJson(); s.free(); return r; },
    writeMdpa: () => write(model, ".mdpa"),
    writeVtk: () => write(model, ".vtk"),
    writeVtu: () => write(model, ".vtu"),
    writePly: () => write(model, ".ply"),
    skin: () => P("extractSkin.js").extractSkinModel(model).model.blocks,
    surfaceTris: () => P("writers/surfaceTrianglesHost.js").surfaceTriangles(model),
    defects: () => P("surfaceDefectsHost.js").surfaceDefects({ ...model, blocks: [{ ...b, vtkCellType: 9 }] }),
    planeCut: () => P("planeCutHost.js").computePlaneCut(model, [mid, mid, mid], [0.6, 0.64, 0.48]),
    quality: () => P("meshGeometryHost.js").computeMeshQuality(model),
    size: () => P("meshGeometryHost.js").computeMeshSize(model),
    metrics: () => P("elementMetrics.js").computeSolverMetrics(model),
    display: () => display.buildDisplayGeometry(prep, cells, undefined, undefined, geom.displayKernel(wasm.WasmDisplayBuilder)).geometry,
    iso: () => geom.isoKernel(wasm.WasmIsoExtractor).contour(model, model.fields[0], 3.9),
    normals: () => P("meshNormalsHost.js").computeMeshNormals(model),
    refine: () => P("refineMeshHost.js").refineModel(model, 1),
    streamlines: () => P("streamlinesHost.js").traceStreamlines(model, { variable: "DISPLACEMENT", seeds: { kind: "points", points: Array.from({ length: 40 }, (_, i) => [mid * (0.3 + i * 0.03), mid, mid]) }, maxSteps: 200 }),
    // The target is the same mesh grown by 0.4 %, so its boundary nodes lie just outside the source.
    remeshFields: () => P("remeshFieldsHost.js").remapFieldsOntoRemesh({ ...model, fields: [], coords: model.coords.map((x) => mid + (x - mid) * 1.004) }, model),
    mergeNodes: () => P("mergeNodesHost.js").mergeNodes(model, 0.15),
    mergeEdit: () => P("mergeNodesHost.js").mergeNodes(edit, 0.15),
    crop: () => P("cropMeshHost.js").cropModel(edit, { kind: "plane", point: [mid, mid, mid], normal: [1, 0.2, 0.1], mode: "all" }),
    deleteCells: () => P("selectCellsHost.js").deleteEntities(edit, { Elements: odd }),
    deletePart: () => P("deleteSubModelPartHost.js").deleteSubModelPart(edit, "Half"),
    linearize: () => P("linearizeHost.js").linearize({ ...edit, blocks: [{ ...b, vtkCellType: 22, stride: 6, count: Math.floor((b.count * 4) / 6) }] }),
    orphans: () => P("removeOrphanNodesHost.js").removeOrphanNodes(loose),
    renumber: () => P("renumberMeshHost.js").renumberModel(edit, { start: 7 }),
    collapse: () => P("collapseSliversHost.js").collapseSlivers(edit, { fraction: 0.6 }),
    refineEdit: () => P("refineMeshHost.js").refineModel({ ...edit, constraints: undefined }, 1),
    refineSome: () => P("refineMeshHost.js").refineModel({ ...edit, constraints: undefined }, { levels: 1, select: { by: "ids", kind: "Elements", ids: Array.from(b.entityIds).filter((id) => id % 50 === 0) } }),
    toElements: () => P("fieldCalcHost.js").averageField(edit, { variable: "DISPLACEMENT", direction: "nodalToElemental" }).model.fields,
    toNodes: () => P("fieldCalcHost.js").averageField(edit, { variable: "STRESS", direction: "elementalToNodal" }).model.fields,
    fieldCalc: () => P("fieldCalcHost.js").fieldCalcModel(edit, { expr: "x + y * z", location: "Elemental", output: "E" }).model.fields,
    exterior: () => P("flowBalanceHost.js").exteriorQuadrature(edit, "Half"),
    tensors: () => P("tensorInvariantsHost.js").computeTensorInvariants(edit, { variable: "STRESS", kind: "Elemental", invariants: ["vonMises", "principalMax", "tresca"] }),
    section: () => P("sectionResultantHost.js").computeSectionResultant(edit, { variable: "STRESS", source: "solidStress", origin: [mid, mid, mid], normal: [0.6, 0.64, 0.48] }),
  };
  return { cases, memoryMb: () => memory.buffer.byteLength / 2 ** 20 };
}

const median = (xs) => [...xs].sort((x, y) => x - y)[xs.length >> 1];
const dirs = { a: arg("a"), b: arg("b", shipped) };
if (!dirs.a) { console.error("--a <mdpa-core dir> is required"); process.exit(2); }
const model = tetModel(Number(arg("n", "34")), process.argv.includes("--shuffle"));
const builds = { a: load(dirs.a, model), b: load(dirs.b, model) };
const only = arg("only")?.split(",");
const rounds = Number(arg("rounds", "9"));
let bad = 0;
console.log("case            A ms      B ms     A/B  output");
for (const name of Object.keys(builds.a.cases)) {
  if (only && !only.includes(name)) continue;
  const ms = { a: [], b: [] };
  const hash = {};
  for (let r = -1; r < rounds; r++) {
    for (const k of r % 2 ? ["b", "a"] : ["a", "b"]) {
      const t0 = performance.now();
      const value = await builds[k].cases[name]();
      const t = performance.now() - t0;
      if (r >= 0) ms[k].push(t); // round -1 pays for tier-up and memory growth
      else hash[k] = digest(value);
    }
  }
  const same = hash.a === hash.b;
  if (!same) bad++;
  const [ta, tb] = [median(ms.a), median(ms.b)];
  // The paired ratio: both members of a pair ran back to back.
  const ratio = median(ms.a.map((t, i) => t / ms.b[i]));
  console.log(`${name.padEnd(12)}${ta.toFixed(1).padStart(8)}${tb.toFixed(1).padStart(10)}${ratio.toFixed(2).padStart(8)}  ${same ? "same" : "DIFFERS"}`);
}
console.log(`peak wasm MB  A ${builds.a.memoryMb().toFixed(0)}  B ${builds.b.memoryMb().toFixed(0)}`);
if (bad) process.exit(1);

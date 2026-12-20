import { test } from "node:test";
import assert from "node:assert/strict";
import { computeMeshNormals, computeMeshNormalsTs } from "../parser/meshNormalsHost";
import { isMdpaWasmAvailable, loadMdpaWasm } from "../parser/mdpaWasm";
import { parseMdpaTs } from "../parser/mdpaParser";
import { VtkCellType as C } from "../parser/geometryMap";
import type { MdpaModel } from "../parser/types";

// The Rust/WASM face-normal kernel must agree with the pure TypeScript oracle.
const available = isMdpaWasmAvailable() && !!loadMdpaWasm()?.WasmMeshNormals;
const opts = { skip: available ? false : "mdpa-core WASM with WasmMeshNormals not built" };

function near(a: ArrayLike<number>, b: ArrayLike<number>, label: string): void {
  assert.equal(a.length, b.length, `${label} length`);
  for (let i = 0; i < a.length; i++) {
    const tol = 1e-9 * Math.max(1, Math.abs(a[i]), Math.abs(b[i]));
    assert.ok(Math.abs(a[i] - b[i]) <= tol, `${label}[${i}]: ${a[i]} vs ${b[i]}`);
  }
}

function same(model: MdpaModel, label: string): void {
  const got = computeMeshNormals(model);
  const want = computeMeshNormalsTs(model);
  assert.equal(got.count, want.count, `${label} count`);
  assert.equal(got.inconsistent, want.inconsistent, `${label} inconsistent`);
  assert.equal(got.degenerate, want.degenerate, `${label} degenerate`);
  assert.deepEqual(got.inconsistentIds, want.inconsistentIds, `${label} inconsistentIds`);
  near(got.centroids, want.centroids, `${label} centroids`);
  near(got.normals, want.normals, `${label} normals`);
}

function model(coords: number[][], blocks: MdpaModel["blocks"]): MdpaModel {
  const nodeIds = Int32Array.from({ length: coords.length }, (_, i) => i + 1);
  const flat = new Float32Array(coords.length * 3);
  coords.forEach((p, i) => flat.set(p, i * 3));
  return {
    nodeCount: coords.length,
    nodeIds,
    coords: flat,
    blocks,
    subModelParts: [],
    meta: [],
    fields: [],
    diagnostics: [],
    is3D: true,
    bounds: { min: [0, 0, 0], max: [1, 1, 1] },
  };
}

function block(name: string, vtkCellType: number | undefined, stride: number, cells: number[][]): MdpaModel["blocks"][number] {
  const count = cells.length;
  return {
    kind: "Elements",
    name,
    vtkCellType,
    count,
    stride,
    entityIds: Int32Array.from({ length: count }, (_, i) => i + 1),
    propertyIds: new Int32Array(count),
    connectivity: Int32Array.from(cells.flat()),
  };
}

test("mesh normals WASM matches the TS oracle on mixed surface/volume cells", opts, () => {
  const coords = [
    [0, 0, 0], [1, 0, 0], [1, 1, 0], [0, 1, 0],
    [0, 0, 1], [1, 0, 1], [1, 1, 1], [0, 1, 1],
    [0, 0, 2], [1, 0, 2], [1, 1, 2], [0, 1, 2],
  ];
  const m = model(coords, [
    block("surface", C.TRIANGLE, 3, [[0, 1, 2], [0, 2, 3]]),
    block("hex", C.HEXAHEDRON, 8, [[0, 1, 2, 3, 4, 5, 6, 7], [4, 5, 6, 7, 8, 9, 10, 11]]),
    block("tet", C.TETRA, 4, [[0, 1, 2, 4]]),
    block("quad", C.QUAD, 4, [[0, 1, 2, 3]]),
    block("degenerate", C.TRIANGLE, 3, [[0, 0, 1]]),
    block("missing", C.TRIANGLE, 3, [[0, 1, 99]]),
  ]);
  same(m, "mixed");
});

test("mesh normals WASM matches the TS oracle for inconsistent winding", opts, () => {
  const coords = [[0, 0, 0], [1, 0, 0], [1, 1, 0], [0, 1, 0]];
  const m = model(coords, [block("flipped", C.TRIANGLE, 3, [[0, 1, 2], [1, 3, 2]])]);
  same(m, "flipped");
});

test("mesh normals WASM matches the TS oracle on committed fixtures", opts, () => {
  const fs = require("node:fs") as typeof import("node:fs");
  const path = require("node:path") as typeof import("node:path");
  const root = path.resolve(__dirname, "../../src/test/fixtures");
  const walk = (dir: string, out: string[]): void => {
    for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
      const f = path.join(dir, e.name);
      if (e.isDirectory()) walk(f, out);
      else if (e.name.endsWith(".mdpa")) out.push(f);
    }
  };
  const files: string[] = [];
  walk(root, files);
  for (const f of files.slice(0, 40)) same(parseMdpaTs(fs.readFileSync(f, "utf8")), path.relative(root, f));
});

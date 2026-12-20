import { test } from "node:test";
import assert from "node:assert/strict";
import * as fs from "node:fs";
import * as path from "node:path";
import { computePartMeasures } from "../parser/partMeasuresHost";
import { computePartMeasures as computePartMeasuresTs } from "../parser/partMeasures";
import { isMdpaWasmAvailable, loadMdpaWasm } from "../parser/mdpaWasm";
import { parseMdpaTs } from "../parser/mdpaParser";
import { VtkCellType as C } from "../parser/geometryMap";
import type { MdpaModel } from "../parser/types";

// The Rust/WASM part-measure builder must agree with the pure TypeScript oracle.
const available = isMdpaWasmAvailable() && !!loadMdpaWasm()?.WasmPartMeasures;
const opts = { skip: available ? false : "mdpa-core WASM with WasmPartMeasures not built" };

function near(a: unknown, b: unknown, where: string): void {
  if (typeof a === "number" && typeof b === "number") {
    if (Number.isNaN(a) && Number.isNaN(b)) return;
    if (a === b) return;
    const tol = 1e-9 * Math.max(1, Math.abs(a), Math.abs(b));
    assert.ok(Math.abs(a - b) <= tol, `${where}: ${a} vs ${b}`);
    return;
  }
  if (a && b && typeof a === "object" && typeof b === "object") {
    const ka = Object.keys(a as object);
    const kb = Object.keys(b as object);
    assert.deepEqual(ka, kb, `${where}: keys`);
    for (const k of ka) near((a as Record<string, unknown>)[k], (b as Record<string, unknown>)[k], `${where}.${k}`);
    return;
  }
  assert.deepEqual(a, b, where);
}

function check(model: MdpaModel, options = {}, label = "model"): void {
  near(computePartMeasures(model, options), computePartMeasuresTs(model, options), label);
}

function fixtureModel(): MdpaModel {
  const coords = [
    0, 0, 0, 1, 0, 0, 1, 1, 0, 0, 1, 0,
    0, 0, 1, 1, 0, 1, 1, 1, 1, 0, 1, 1,
    0, 0, 2, 1, 0, 2, 1, 1, 2, 0, 1, 2,
  ];
  const nodeIds = Int32Array.from({ length: coords.length / 3 }, (_, i) => i + 1);
  const empty = new Int32Array(0);
  const block = (
    kind: "Elements" | "Conditions" | "Geometries",
    name: string,
    vtkCellType: number,
    stride: number,
    cells: number[][],
    baseId = 1
  ): MdpaModel["blocks"][number] => ({
    kind,
    name,
    vtkCellType,
    count: cells.length,
    stride,
    entityIds: Int32Array.from({ length: cells.length }, (_, i) => baseId + i),
    propertyIds: kind === "Geometries" ? undefined : new Int32Array(cells.length),
    connectivity: Int32Array.from(cells.flat()),
  });
  return {
    nodeCount: nodeIds.length,
    nodeIds,
    coords: Float32Array.from(coords),
    blocks: [
      block("Elements", "Hex", C.HEXAHEDRON, 8, [[1, 2, 3, 4, 5, 6, 7, 8]], 10),
      block("Elements", "Tet", C.TETRA, 4, [[5, 6, 7, 10]], 20),
      block("Elements", "Wedge", C.WEDGE, 6, [[1, 2, 3, 5, 6, 7]], 30),
      block("Elements", "Pyramid", C.PYRAMID, 5, [[1, 2, 3, 4, 5]], 40),
      block("Elements", "Quad", C.QUAD, 4, [[1, 2, 3, 4]], 50),
      block("Elements", "Line", C.LINE, 2, [[1, 5]], 60),
      block("Conditions", "Tri", C.TRIANGLE, 3, [[1, 2, 3], [4, 1, 5]], 100),
      block("Conditions", "LineCond", C.LINE, 2, [[1, 5]], 110),
      block("Geometries", "Poly", C.TRIANGLE, 3, [[1, 2, 3]], 200),
    ],
    subModelParts: [
      {
        name: "All", path: "All",
        nodeIds: nodeIds.slice(0, 4), elementIds: Int32Array.from([10, 20, 30]), conditionIds: Int32Array.from([100]),
        geometryIds: new Int32Array(0), constraintIds: empty,
        children: [
          {
            name: "Left", path: "All/Left",
            nodeIds: empty, elementIds: Int32Array.from([10]), conditionIds: empty,
            geometryIds: new Int32Array(0), constraintIds: empty, children: [],
          },
        ],
      },
      {
        name: "Empty", path: "Empty",
        nodeIds: empty, elementIds: empty, conditionIds: empty, geometryIds: empty, constraintIds: empty, children: [],
      },
    ],
    meta: [], fields: [], diagnostics: [], is3D: true,
    bounds: { min: [0, 0, 0], max: [1, 1, 2] },
  };
}

function planarModel(): MdpaModel {
  const coords = [0, 0, 0, 1, 0, 0, 1, 1, 0, 0, 1, 0];
  const nodeIds = Int32Array.from({ length: 4 }, (_, i) => i + 1);
  const empty = new Int32Array(0);
  return {
    nodeCount: 4,
    nodeIds,
    coords: Float32Array.from(coords),
    blocks: [
      {
        kind: "Elements", name: "Quad", vtkCellType: C.QUAD, count: 1, stride: 4,
        entityIds: Int32Array.of(1), propertyIds: Int32Array.of(0),
        connectivity: Int32Array.of(1, 2, 3, 4),
      },
      {
        kind: "Conditions", name: "Edge", vtkCellType: C.LINE, count: 1, stride: 2,
        entityIds: Int32Array.of(10), propertyIds: Int32Array.of(0),
        connectivity: Int32Array.of(1, 2),
      },
    ],
    subModelParts: [{
      name: "Body", path: "Body", nodeIds, elementIds: Int32Array.of(1),
      conditionIds: Int32Array.of(10), geometryIds: empty, constraintIds: empty, children: [],
    }],
    meta: [], fields: [], diagnostics: [], is3D: false,
    bounds: { min: [0, 0, 0], max: [1, 1, 0] },
  };
}

test("part measures WASM matches the TS oracle on mixed cells and parts", opts, () => {
  const m = fixtureModel();
  check(m, {}, "mixed");
  check(planarModel(), {}, "planar");
  check(planarModel(), { revolveAbout: "x" }, "planar x");
  check(planarModel(), { revolveAbout: "y" }, "planar y");
  check(fixtureModel(), {}, "missing relative to planar");
});

test("part measures WASM rejects invalid revolution options with the TS messages", opts, () => {
  assert.throws(
    () => computePartMeasures(planarModel(), { revolveAbout: "z" as "x" }),
    /in-plane axis "x" or "y"/
  );
  const lifted = fixtureModel();
  assert.throws(() => computePartMeasures(lifted, { revolveAbout: "y" }), /planar mesh/);
});

test("part measures WASM matches the TS oracle on committed fixtures", opts, () => {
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
  for (const f of files) check(parseMdpaTs(fs.readFileSync(f, "utf8")), {}, path.relative(root, f));
});

import { test } from "node:test";
import assert from "node:assert/strict";
import * as fs from "node:fs";
import * as path from "node:path";
import { linearToQuadratic, linearToQuadraticTs } from "../parser/linearToQuadratic";
import { isMdpaWasmAvailable, loadMdpaWasm } from "../parser/mdpaWasm";
import { parseMdpaTs } from "../parser/mdpaParser";
import { VtkCellType as C } from "../parser/geometryMap";
import type { EntityBlock, MdpaModel } from "../parser/types";

// Roadmap item 87, Phase 3b: the Rust mid-edge kernel must give the same model
// as the TypeScript one, which stays as the oracle and the fallback.

const available = isMdpaWasmAvailable() && !!loadMdpaWasm()?.WasmQuadraticBuilder;
const opts = { skip: available ? false : "mdpa-core WASM with WasmQuadraticBuilder not built" };

const REPO_ROOT = path.resolve(__dirname, "../..");

function fixtures(): string[] {
  const out: string[] = [];
  const walk = (dir: string): void => {
    if (!fs.existsSync(dir)) return;
    for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
      const full = path.join(dir, e.name);
      if (e.isDirectory()) walk(full);
      else if (e.name.toLowerCase().endsWith(".mdpa")) out.push(full);
    }
  };
  walk(path.join(REPO_ROOT, "src/test/fixtures"));
  walk(path.join(REPO_ROOT, "example/MDPA"));
  return out.sort();
}

function same(model: MdpaModel, label: string): void {
  assert.deepStrictEqual(linearToQuadratic(model), linearToQuadraticTs(model), label);
}

function block(name: string, vtkCellType: number | undefined, stride: number, connectivity: number[], kind: EntityBlock["kind"] = "Elements"): EntityBlock {
  const count = Math.floor(connectivity.length / stride);
  return {
    kind, name, vtkCellType, count, stride,
    entityIds: Int32Array.from({ length: count }, (_, i) => i + 1),
    propertyIds: undefined,
    connectivity: Int32Array.from(connectivity),
  };
}

function model(nodeIds: number[], blocks: EntityBlock[], extra: Partial<MdpaModel> = {}): MdpaModel {
  return {
    nodeCount: nodeIds.length,
    nodeIds: Int32Array.from(nodeIds),
    coords: Float32Array.from(nodeIds.flatMap((id) => [id * 0.1, Math.sin(id), 1 / (id + 3)])),
    blocks,
    subModelParts: [],
    meta: [],
    fields: [],
    diagnostics: [],
    is3D: true,
    bounds: { min: [0, 0, 0], max: [1, 1, 1] },
    ...extra,
  };
}

test("every committed .mdpa fixture converts identically", opts, () => {
  for (const f of fixtures()) same(parseMdpaTs(fs.readFileSync(f, "utf8")), path.basename(f));
});

test("all seven cell types, shared edges across blocks, skipped blocks", opts, () => {
  const ids = Array.from({ length: 12 }, (_, i) => i + 1);
  same(model(ids, [
    block("Line2D2", C.LINE, 2, [1, 2, 2, 3]),
    block("Triangle2D3", C.TRIANGLE, 3, [1, 2, 3, 2, 3, 4], "Conditions"),
    block("Quad", C.QUAD, 4, [1, 2, 5, 6]),
    block("Tet", C.TETRA, 4, [1, 2, 3, 7, 2, 3, 4, 7]),
    block("Hex", C.HEXAHEDRON, 8, [1, 2, 3, 4, 5, 6, 7, 8]),
    block("Wedge", C.WEDGE, 6, [1, 2, 3, 9, 10, 11]),
    block("Pyramid", C.PYRAMID, 5, [1, 2, 3, 4, 12]),
    block("AlreadyQuad", C.QUADRATIC_TRIANGLE, 6, [1, 2, 3, 4, 5, 6]),
    block("Untyped", undefined, 2, [1, 2]),
  ]), "mixed");
});

test("missing and duplicate node ids, partial fields, SubModelParts", opts, () => {
  // 99 is referenced but not defined (NaN midpoints); 5 appears twice (last row wins).
  const m = model([5, 1, 2, 3, 5, 4], [block("Tet", C.TETRA, 4, [1, 2, 3, 99, 2, 3, 4, 5])], {
    fields: [
      { kind: "Nodal", variable: "T", components: 1, ids: Int32Array.from([1, 2, 3, 2]), values: Float64Array.from([1, 2, 3, 20]) },
      { kind: "Nodal", variable: "V", components: 3, ids: Int32Array.from([1, 2, 3, 4, 5]), values: Float64Array.from({ length: 15 }, (_, i) => i * 0.5), fixed: Uint8Array.from([1, 0, 1, 0, 1]) },
      { kind: "Elemental", variable: "E", components: 1, ids: Int32Array.from([1]), values: Float64Array.from([7]) },
    ],
    subModelParts: [{
      name: "P", path: "P", nodeIds: Int32Array.from([1, 2, 3]), elementIds: Int32Array.from([1]),
      conditionIds: new Int32Array(0), geometryIds: new Int32Array(0), constraintIds: new Int32Array(0),
      children: [{ name: "Q", path: "P/Q", nodeIds: Int32Array.from([2, 3]), elementIds: new Int32Array(0),
        conditionIds: new Int32Array(0), geometryIds: new Int32Array(0), constraintIds: new Int32Array(0), children: [] }],
    }],
  });
  same(m, "edge cases");
});

test("a block shorter than its count goes to the TypeScript kernel", opts, () => {
  const b = block("Tet", C.TETRA, 4, [1, 2, 3, 4, 1, 2]);
  b.count = 2;
  same(model([1, 2, 3, 4], [b]), "short block");
});

test("an empty mesh and a mesh with nothing convertible", opts, () => {
  same(model([], []), "empty");
  same(model([1, 2, 3], [block("Q", C.QUADRATIC_EDGE, 3, [1, 2, 3])]), "nothing to convert");
});

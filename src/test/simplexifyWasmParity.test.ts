import { test } from "node:test";
import assert from "node:assert/strict";
import * as fs from "node:fs";
import * as path from "node:path";
import { simplexifyModel } from "../parser/simplexifyHost";
import { simplexifyModelTs } from "../parser/simplexify";
import { isMdpaWasmAvailable, loadMdpaWasm } from "../parser/mdpaWasm";
import { parseMdpaTs } from "../parser/mdpaParser";
import { VtkCellType as C } from "../parser/geometryMap";
import type { EntityBlock, MdpaModel } from "../parser/types";

const available = isMdpaWasmAvailable() && !!loadMdpaWasm()?.WasmSimplexify;
const opts = { skip: available ? false : "mdpa-core WASM with WasmSimplexify not built" };

const HEX_SRC = `Begin Properties 3
End Properties

Begin Nodes
1 0.0 0.0 0.0
2 1.0 0.0 0.0
3 1.0 1.0 0.0
4 0.0 1.0 0.0
5 0.0 0.0 1.0
6 1.0 0.0 1.0
7 1.0 1.0 1.0
8 0.0 1.0 1.0
End Nodes

Begin Elements Element3D8N
1 3 1 2 3 4 5 6 7 8
2 3 1 2 3 4 5 6 7 8
End Elements

Begin Conditions SurfaceCondition3D4N
1 3 1 2 3 4
End Conditions

Begin ElementalData MAT
1 42.0
2 43.0
End ElementalData
Begin ConditionalData LOAD
1 7.0
End ConditionalData
Begin NodalData TEMP
1 0 10.0
2 0 20.0
End NodalData

Begin SubModelPart Body
  Begin SubModelPartData
    FLAG true
  End SubModelPartData
  Begin SubModelPartElements
  1
  2
  End SubModelPartElements
  Begin SubModelPartConditions
  1
  End SubModelPartConditions
  Begin SubModelPart Nested
    Begin SubModelPartElements
    1
    End SubModelPartElements
  End SubModelPart
End SubModelPart
`;

function check(model: MdpaModel, label: string): void {
  const before = JSON.stringify(model);
  const got = simplexifyModel(model);
  const want = simplexifyModelTs(model);
  assert.deepEqual(got, want, label);
  assert.equal(JSON.stringify(model), before, `${label}: input mutated`);
}

function block(
  kind: EntityBlock["kind"],
  name: string,
  vtkCellType: number | undefined,
  stride: number,
  count: number,
  connectivity: Int32Array,
  opts: { prop?: boolean; baseId?: number } = {}
): EntityBlock {
  const base = opts.baseId ?? 1;
  return {
    kind,
    name,
    ...(vtkCellType === undefined ? {} : { vtkCellType }),
    count,
    stride,
    entityIds: Int32Array.from({ length: count }, (_, i) => base + i),
    ...(opts.prop ? { propertyIds: Int32Array.from({ length: count }, (_, i) => 5 + i) } : {}),
    connectivity,
  };
}

function mixedModel(): MdpaModel {
  const nodes = 16;
  const nodeIds = Int32Array.from({ length: nodes }, (_, i) => i + 1);
  const coords = new Float32Array(nodes * 3);
  for (let i = 0; i < nodes; i++) coords.set([i, i * 0.5, i * 0.25], i * 3);
  const conn = (cells: number, stride: number) =>
    Int32Array.from({ length: cells * stride }, (_, i) => 1 + (i % nodes));
  const blocks: EntityBlock[] = [
    block("Elements", "Hex8", C.HEXAHEDRON, 8, 2, conn(2, 8), { prop: true, baseId: 10 }),
    block("Elements", "Tet4", C.TETRA, 4, 1, conn(1, 4), { prop: false, baseId: 20 }),
    block("Elements", "Wedge6", C.WEDGE, 6, 1, conn(1, 6), { prop: true, baseId: 30 }),
    block("Elements", "Pyr5", C.PYRAMID, 5, 1, conn(1, 5), { baseId: 40 }),
    block("Elements", "Quad9", C.QUADRATIC_QUAD, 9, 2, conn(2, 9), { prop: true, baseId: 50 }),
    block("Elements", "Quad8", C.BIQUADRATIC_QUAD, 8, 1, conn(1, 8), { baseId: 60 }),
    block("Elements", "Tri6", C.QUADRATIC_TRIANGLE, 6, 1, conn(1, 6), { baseId: 70 }),
    block("Elements", "QuadTri", C.TRIQUADRATIC_HEXAHEDRON, 27, 1, conn(1, 27), { baseId: 80 }),
    block("Elements", "Tet10", C.QUADRATIC_TETRA, 10, 1, conn(1, 10), { baseId: 90 }),
    block("Elements", "Wedge15", C.QUADRATIC_WEDGE, 15, 1, conn(1, 15), { baseId: 100 }),
    block("Elements", "Pyr13", C.QUADRATIC_PYRAMID, 13, 1, conn(1, 13), { baseId: 110 }),
    block("Elements", "NoDigits", -1, 2, 2, conn(2, 2), { baseId: 120 }),
    block("Elements", "Line2N", undefined, 2, 1, conn(1, 2), { baseId: 130 }),
    // Duplicate parent id in the same kind: last block wins, and its children
    // still consume minted ids.
    block("Elements", "Tri3Dup", C.TRIANGLE, 3, 1, conn(1, 3), { baseId: 10 }),
    block("Conditions", "QuadCond", C.QUAD, 4, 2, conn(2, 4), { prop: true, baseId: 1 }),
    block("Conditions", "TetCond", C.TETRA, 4, 1, conn(1, 4), { baseId: 10 }),
    block("Geometries", "TriGeom", C.TRIANGLE, 3, 1, conn(1, 3), { baseId: 1 }),
  ];
  const count = 4;
  const elementIds = Int32Array.from({ length: count }, (_, i) => 10 + i);
  const conditionIds = Int32Array.of(1, 10);
  const geometryIds = Int32Array.of(1);
  return {
    nodeCount: nodes,
    nodeIds,
    coords,
    blocks,
    subModelParts: [
      {
        name: "Body",
        path: "Body",
        nodeIds,
        elementIds,
        conditionIds,
        geometryIds,
        constraintIds: Int32Array.of(1),
        data: [{ key: "K", value: "V" }],
        children: [
          {
            name: "Child",
            path: "Body/Child",
            nodeIds: Int32Array.of(1, 2),
            elementIds: Int32Array.of(10, 20, 999),
            conditionIds: Int32Array.of(1),
            geometryIds: Int32Array.of(1),
            constraintIds: new Int32Array(0),
            children: [],
          },
        ],
      },
    ],
    meta: [],
    fields: [
      {
        kind: "Nodal",
        variable: "TEMP",
        components: 1,
        ids: Int32Array.of(1, 2),
        values: Float64Array.of(10, 20),
      },
      {
        kind: "Elemental",
        variable: "MAT",
        components: 2,
        ids: Int32Array.of(10, 20, 50, 999),
        values: Float64Array.of(1, 2, 3, 4, 5, 6, 7, 8),
        dimensions: { exponents: [0, 1, 0, 0, 0, 0, 0], reference: "gauge" },
        numericType: "float",
      },
      {
        kind: "Conditional",
        variable: "LOAD",
        components: 1,
        ids: Int32Array.of(1, 10, 77),
        values: Float64Array.of(9, 8, 7),
      },
    ],
    diagnostics: [],
    is3D: true,
    bounds: { min: [0, 0, 0], max: [1, 1, 1] },
    properties: [],
  };
}

test("simplexify WASM matches TS on parsed hex model, fields and nested parts", opts, () => {
  const model = parseMdpaTs(HEX_SRC);
  check(model, "hex");
  const got = simplexifyModel(model);
  assert.equal(got.splitCells, 3);
  assert.equal(got.producedSimplices, 14);
  assert.equal(got.model.fields.find((f) => f.variable === "TEMP"), model.fields.find((f) => f.variable === "TEMP"));
});

test("simplexify WASM matches TS across all cell families, quadratic strides and id spaces", opts, () => {
  const model = mixedModel();
  check(model, "mixed");
  const got = simplexifyModel(model);
  assert.equal(got.model.fields[0], model.fields[0]);
  assert.ok(got.skippedBlocks.includes("NoDigits"));
  assert.ok(got.skippedBlocks.includes("Line2N"));
});

test("simplexify WASM no-op on already-simplex meshes returns the input model", opts, () => {
  const model = parseMdpaTs(`Begin Nodes
1 0 0 0
2 1 0 0
3 0 1 0
4 0 0 1
End Nodes
Begin Elements Element3D4N
1 0 1 2 3 4
End Elements
Begin Conditions SurfaceCondition3D3N
1 0 1 2 3
End Conditions
`);
  const got = simplexifyModel(model);
  assert.equal(got.splitCells, 0);
  assert.equal(got.producedSimplices, 2);
  assert.equal(got.model, model);
  assert.deepEqual(got.skippedBlocks, []);
  assert.deepEqual(got, simplexifyModelTs(model));
});

test("simplexify WASM matches TS on committed .mdpa fixtures", opts, () => {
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
  files.sort();
  let checked = 0;
  for (const f of files) {
    if (fs.statSync(f).size > 300_000) continue;
    const model = parseMdpaTs(fs.readFileSync(f, "utf8"));
    check(model, path.relative(root, f));
    if (++checked >= 60) break;
  }
  assert.ok(checked > 0);
});

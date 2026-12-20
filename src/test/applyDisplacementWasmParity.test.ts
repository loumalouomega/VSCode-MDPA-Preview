import { test } from "node:test";
import assert from "node:assert/strict";
import {
  applyDisplacementModel,
  applyDisplacementModelTs,
  type ApplyDisplacementParams,
} from "../parser/applyDisplacementHost";
import type { EntityBlock, FieldData, MdpaModel } from "../parser/types";
import { isMdpaWasmAvailable, loadMdpaWasm } from "../parser/mdpaWasm";

const available =
  isMdpaWasmAvailable() && !!loadMdpaWasm()?.WasmApplyDisplacement;
const opts = {
  skip: available ? false : "mdpa-core WASM with WasmApplyDisplacement not built",
};

function snapshot(model: MdpaModel): string {
  return JSON.stringify({
    nodeCount: model.nodeCount,
    nodeIds: Array.from(model.nodeIds),
    coords: Array.from(model.coords),
    blocks: model.blocks.map((b) => ({
      kind: b.kind,
      name: b.name,
      vtkCellType: b.vtkCellType,
      count: b.count,
      stride: b.stride,
      entityIds: Array.from(b.entityIds),
      connectivity: Array.from(b.connectivity),
    })),
    fields: model.fields.map((f) => ({
      kind: f.kind,
      variable: f.variable,
      components: f.components,
      ids: Array.from(f.ids),
      values: Array.from(f.values),
    })),
    diagnostics: model.diagnostics,
    bounds: model.bounds,
  });
}

function check(model: MdpaModel, params: ApplyDisplacementParams): void {
  const before = snapshot(model);
  const got = applyDisplacementModel(model, params);
  const want = applyDisplacementModelTs(model, params);
  assert.deepStrictEqual(got, want);
  assert.equal(snapshot(model), before, "input mutated");
}

function block(
  kind: EntityBlock["kind"],
  name: string,
  vtkCellType: number,
  stride: number,
  connectivity: number[],
  entityIds: number[]
): EntityBlock {
  return {
    kind,
    name,
    vtkCellType,
    count: entityIds.length,
    stride,
    entityIds: Int32Array.from(entityIds),
    connectivity: Int32Array.from(connectivity),
  };
}

function makeModel(
  coords: number[],
  fields: FieldData[],
  opts: { nodeIds?: number[]; blocks?: EntityBlock[]; nodeCount?: number } = {}
): MdpaModel {
  const n = opts.nodeCount ?? coords.length / 3;
  return {
    nodeCount: n,
    nodeIds: Int32Array.from(
      opts.nodeIds ?? Array.from({ length: n }, (_, i) => i + 1)
    ),
    coords: Float32Array.from(coords),
    blocks: opts.blocks ?? [],
    subModelParts: [],
    meta: [{ label: "Meta", lineCount: 1 }],
    fields,
    diagnostics: [{ line: 1, message: "source" }],
    constraints: [],
    globals: { max_T: { variable: "T", kind: "Nodal", reduction: "max" } },
    is3D: true,
    bounds: { min: [-1, -1, -1], max: [1, 1, 1] },
  };
}

test("applyDisplacement WASM matches TS for 2/3-component vectors, scales, duplicate ids and empty models", opts, () => {
  const coords = [
    0, 0, 0,
    1, 2, 3,
    -4, 5.5, -6.25,
    1e-7, 1e8, -1e-7,
    2, -3, 4,
  ];
  const model = makeModel(coords, [
    {
      kind: "Nodal",
      variable: "U",
      components: 3,
      ids: Int32Array.from([1, 2, 3, 4, 5]),
      values: Float64Array.from([
        0.5, -0.25, 0.125,
        1, 2, 3,
        -1.5, 0.75, 2.25,
        0.1, 0.2, 0.3,
        4, -5, 6,
      ]),
    },
    {
      kind: "Nodal",
      variable: "V2",
      components: 2,
      ids: Int32Array.from([1, 2, 3, 4, 5]),
      values: Float64Array.from([
        1, 2,
        -1, 0.5,
        3, -2,
        0.25, 0.75,
        -4, 5,
      ]),
    },
    {
      kind: "Elemental",
      variable: "U",
      components: 3,
      ids: Int32Array.from([1]),
      values: Float64Array.from([9, 9, 9]),
    },
  ]);
  check(model, { variable: "U" });
  check(model, { variable: "U", scale: 2 });
  check(model, { variable: "U", scale: -0.5 });
  check(model, { variable: "U", scale: -0 });
  check(model, { variable: "V2", scale: 10 });
  check(model, { variable: "V2", scale: -0.125 });

  // Duplicate field ids: last row wins; duplicate node ids share that row.
  const duplicate = makeModel(
    [1, 2, 3, 4, 5, 6],
    [
      {
        kind: "Nodal",
        variable: "D",
        components: 3,
        ids: Int32Array.from([1, 2, 1]),
        values: Float64Array.from([
          0.1, 0.2, 0.3,
          0.4, 0.5, 0.6,
          1.5, -1.5, 2.5,
        ]),
      },
    ],
    { nodeIds: [1, 2, 1] }
  );
  check(duplicate, { variable: "D", scale: 3 });

  const empty = makeModel([], []);
  const emptyRes = applyDisplacementModel(empty, { variable: "U" });
  assert.ok("problem" in emptyRes);
  // With a field present on an empty model, bounds become zeroes.
  const emptyWithField = makeModel([], [
    {
      kind: "Nodal",
      variable: "E",
      components: 3,
      ids: new Int32Array(0),
      values: new Float64Array(0),
    },
  ]);
  check(emptyWithField, { variable: "E", scale: 2 });
});

test("applyDisplacement WASM matches TS for inversion and fold reporting on real cells", opts, () => {
  const coords = [0, 0, 0, 2, 0, 0, 1, 0, 1, 1, 2, 0];
  const model = makeModel(coords, [
    {
      kind: "Nodal",
      variable: "U",
      components: 3,
      ids: Int32Array.from([1, 2, 3, 4]),
      values: Float64Array.from([
        0, 0, 0,
        0, 0, 0,
        0, 0, -1,
        0, 0, 0,
      ]),
    },
  ], {
    blocks: [
      block("Elements", "Tri", 5, 3, [1, 2, 3, 2, 4, 3], [1, 2]),
    ],
  });
  // Safe upward move.
  const safe = applyDisplacementModel(model, { variable: "U", scale: -2 });
  assert.ok(!("problem" in safe));
  if (!("problem" in safe)) {
    assert.doesNotMatch(safe.result.summary, /Warning/);
  }
  check(model, { variable: "U", scale: -2 });
  // Fold/invert the tent: scale 3 moves node 3 to z=-2.
  const folded = applyDisplacementModel(model, { variable: "U", scale: 3 });
  assert.ok(!("problem" in folded));
  if (!("problem" in folded)) {
    assert.match(folded.result.summary, /Warning: .*fold|Warning: .*invert/i);
    assert.equal(folded.model.coords[2 * 3 + 2], 1 - 3);
  }
  check(model, { variable: "U", scale: 3 });

  // Volume cells inversion warning path.
  const tet = makeModel(
    [0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0, 1],
    [
      {
        kind: "Nodal",
        variable: "W",
        components: 3,
        ids: Int32Array.from([1, 2, 3, 4]),
        values: Float64Array.from([0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, -2]),
      },
    ],
    { blocks: [block("Elements", "Tet", 10, 4, [1, 2, 3, 4], [1])] }
  );
  check(tet, { variable: "W", scale: 2 });
  check(tet, { variable: "W", scale: 0.5 });
});

test("applyDisplacement WASM matches TS for missing-node refusals and validation errors", opts, () => {
  const base = makeModel(
    [0, 0, 0, 1, 0, 0, 0, 1, 0, 1, 1, 0, 2, 0, 0, 0, 2, 0, 3, 3, 3],
    [
      {
        kind: "Nodal",
        variable: "U",
        components: 3,
        ids: Int32Array.from([1, 3, 4]),
        values: Float64Array.from([1, 2, 3, 4, 5, 6, 7, 8, 9]),
      },
      {
        kind: "Nodal",
        variable: "S",
        components: 1,
        ids: Int32Array.from([1, 2]),
        values: Float64Array.from([1, 2]),
      },
    ]
  );
  // Missing 2,5,6,7 => first five shown, no ellipsis.
  const missing = applyDisplacementModel(base, { variable: "U" });
  assert.ok("problem" in missing);
  if ("problem" in missing) {
    assert.match(missing.problem, /4 node\(s\)/);
    assert.match(missing.problem, /first: 2, 5, 6, 7/);
    assert.doesNotMatch(missing.problem, /…/);
  }
  check(base, { variable: "U" });

  const many = makeModel(
    [0, 0, 0, 1, 0, 0, 2, 0, 0, 3, 0, 0, 4, 0, 0, 5, 0, 0, 6, 0, 0],
    [
      {
        kind: "Nodal",
        variable: "U",
        components: 3,
        ids: Int32Array.from([7]),
        values: Float64Array.from([1, 2, 3]),
      },
    ]
  );
  const manyResult = applyDisplacementModel(many, { variable: "U" });
  assert.ok("problem" in manyResult);
  if ("problem" in manyResult) {
    assert.match(manyResult.problem, /6 node\(s\)/);
    assert.match(manyResult.problem, /first: 1, 2, 3, 4, 5, …/);
  }
  check(many, { variable: "U" });

  // Validation refusals: scalar field, unknown variable, non-finite scale.
  check(base, { variable: "S" });
  check(base, { variable: "NOPE" });
  check(base, { variable: "U", scale: Number.NaN });
  check(base, { variable: "U", scale: Number.POSITIVE_INFINITY });
  check(base, { variable: "U", scale: Number.NEGATIVE_INFINITY });

  // 2-component vector only touches x/y and leaves z unchanged.
  const twoComp = makeModel(
    [1, 2, 3, 4, 5, 6],
    [
      {
        kind: "Nodal",
        variable: "V",
        components: 2,
        ids: Int32Array.from([1, 2]),
        values: Float64Array.from([0.5, -0.25, 1, 2]),
      },
    ]
  );
  const got2 = applyDisplacementModel(twoComp, { variable: "V", scale: 2 });
  assert.ok(!("problem" in got2));
  if (!("problem" in got2)) {
    assert.deepEqual(Array.from(got2.model.coords), [2, 1.5, 3, 6, 9, 6]);
  }
  check(twoComp, { variable: "V", scale: 2 });
});

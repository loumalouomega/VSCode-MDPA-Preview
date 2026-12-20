import { test } from "node:test";
import assert from "node:assert/strict";
import {
  scaleCoords,
  scaleCoordsTs,
  translateCoords,
  translateCoordsTs,
  rotateCoords,
  rotateCoordsTs,
  type Axis,
} from "../parser/transformCoordsHost";
import type { EntityBlock, FieldData, MdpaModel, SubModelPart } from "../parser/types";
import { isMdpaWasmAvailable, loadMdpaWasm } from "../parser/mdpaWasm";

const available =
  isMdpaWasmAvailable() && !!loadMdpaWasm()?.WasmTransformCoords;
const opts = {
  skip: available ? false : "mdpa-core WASM with WasmTransformCoords not built",
};

function snapshot(model: MdpaModel): string {
  return JSON.stringify({
    nodeIds: Array.from(model.nodeIds),
    coords: Array.from(model.coords),
    blocks: model.blocks,
    fields: model.fields.map((f) => ({
      ids: Array.from(f.ids),
      values: Array.from(f.values),
    })),
    diagnostics: model.diagnostics,
    bounds: model.bounds,
  });
}

function check(
  label: string,
  got: MdpaModel,
  want: MdpaModel,
  before: string,
  source: MdpaModel
): void {
  assert.deepStrictEqual(got, want, label);
  assert.equal(snapshot(source), before, `${label}: input mutated`);
}

function makeModel(
  coords: number[],
  nodeIds?: number[],
  extras: {
    blocks?: EntityBlock[];
    fields?: FieldData[];
    parts?: SubModelPart[];
  } = {}
): MdpaModel {
  const nodeCount = coords.length / 3;
  return {
    nodeCount,
    nodeIds: Int32Array.from(nodeIds ?? Array.from({ length: nodeCount }, (_, i) => i + 1)),
    coords: Float32Array.from(coords),
    blocks: extras.blocks ?? [],
    subModelParts: extras.parts ?? [],
    meta: [{ label: "Begin ModelPartData", lineCount: 2 }],
    properties: [{ id: 7, variables: {}, tables: [] }],
    globals: { max_T: { variable: "T", kind: "Nodal", reduction: "max" } },
    fields: extras.fields ?? [],
    diagnostics: [{ line: 3, message: "source diag" }],
    derived: {
      nodalH: {
        kind: "Nodal",
        variable: "NODAL_H",
        components: 1,
        ids: Int32Array.from([1]),
        values: Float64Array.from([1]),
      },
    },
    is3D: true,
    bounds: { min: [0, 0, 0], max: [1, 1, 1] },
  };
}

test("transformCoords WASM matches TS for full scale/translate/rotate on every axis and center", opts, () => {
  const model = makeModel(
    [
      0, 0, 0,
      1, 0, 0,
      0, 1, 0,
      0, 0, 1,
      1, 2, 3,
      -4, 5.5, -6.25,
      1e-7, 1e8, -1e-7,
    ],
    undefined,
    {
      blocks: [
        {
          kind: "Elements",
          name: "Tet4",
          vtkCellType: 10,
          count: 1,
          stride: 4,
          entityIds: Int32Array.from([1]),
          connectivity: Int32Array.from([1, 2, 3, 4]),
        },
      ],
      fields: [
        {
          kind: "Nodal",
          variable: "T",
          components: 1,
          ids: Int32Array.from([1, 2, 3]),
          values: Float64Array.from([1, 2, 3]),
          fixed: Uint8Array.from([1, 0, 1]),
        },
      ],
      parts: [
        {
          name: "All",
          path: "All",
          nodeIds: Int32Array.from([1, 2, 3, 4]),
          elementIds: Int32Array.from([1]),
          conditionIds: Int32Array.from([]),
          geometryIds: Int32Array.from([]),
          constraintIds: Int32Array.from([]),
          children: [],
        },
      ],
    }
  );
  const before = snapshot(model);
  const cases: [string, () => MdpaModel, () => MdpaModel][] = [
    [
      "scale",
      () => scaleCoords(model, 2, -3, 0.5),
      () => scaleCoordsTs(model, 2, -3, 0.5),
    ],
    [
      "translate",
      () => translateCoords(model, 1.25, -2.5, 3.75),
      () => translateCoordsTs(model, 1.25, -2.5, 3.75),
    ],
  ];
  for (const axis of ["x", "y", "z"] as Axis[]) {
    cases.push([
      `rotate-${axis}`,
      () => rotateCoords(model, axis, 37.5, 1.5, -2, 3),
      () => rotateCoordsTs(model, axis, 37.5, 1.5, -2, 3),
    ]);
    cases.push([
      `rotate-${axis}-quarter`,
      () => rotateCoords(model, axis, 90),
      () => rotateCoordsTs(model, axis, 90),
    ]);
  }
  for (const [label, gotFn, wantFn] of cases) {
    const got = gotFn();
    const want = wantFn();
    check(label, got, want, before, model);
    assert.deepStrictEqual(got.diagnostics, []);
    assert.equal(got.meta, model.meta);
    assert.equal(got.properties, model.properties);
    assert.equal(got.globals, model.globals);
    assert.equal((got as MdpaModel & { derived?: unknown }).derived, (model as MdpaModel & { derived?: unknown }).derived);
  }
});

test("transformCoords WASM matches TS for partial selections, sparse ids, bounds and empty models", opts, () => {
  const model = makeModel(
    [
      0, -0, 0,
      1, 0, 0,
      0, 1, 0,
      0, 0, 1,
      1, 2, 3,
      -4, 5.5, -6.25,
    ],
    [1, 10, 100, 1_000_000, 200_000_000, 300_000_000]
  );
  const before = snapshot(model);
  const subsets: [string, ReadonlySet<number> | undefined][] = [
    ["none", undefined],
    ["dense", new Set([1, 10, 100])],
    ["with-unknown", new Set([10, 999, 300_000_000])],
    ["empty", new Set()],
    ["all", new Set([1, 10, 100, 1_000_000, 200_000_000, 300_000_000])],
  ];
  for (const [name, set] of subsets) {
    const cases: [string, () => MdpaModel, () => MdpaModel][] = [
      [
        `scale-${name}`,
        () => scaleCoords(model, -2, 3, 0.25, set),
        () => scaleCoordsTs(model, -2, 3, 0.25, set),
      ],
      [
        `translate-${name}`,
        () => translateCoords(model, 1.5, -2, 3, set),
        () => translateCoordsTs(model, 1.5, -2, 3, set),
      ],
    ];
    for (const axis of ["x", "y", "z"] as Axis[]) {
      cases.push([
        `rotate-${axis}-${name}`,
        () => rotateCoords(model, axis, -45, 1, 2, -3, set),
        () => rotateCoordsTs(model, axis, -45, 1, 2, -3, set),
      ]);
    }
    for (const [label, gotFn, wantFn] of cases) {
      const got = gotFn();
      const want = wantFn();
      check(label, got, want, before, model);
    }
  }

  // Signed-zero parameters preserve IEEE sign in both paths.
  const z = makeModel([0, 0, 0, 1, 2, 3]);
  const beforeZ = snapshot(z);
  check(
    "scale-neg-zero",
    scaleCoords(z, -0, 1, 1),
    scaleCoordsTs(z, -0, 1, 1),
    beforeZ,
    z
  );

  const empty = makeModel([]);
  const beforeEmpty = snapshot(empty);
  const cases: [string, () => MdpaModel, () => MdpaModel][] = [
    [
      "empty-scale",
      () => scaleCoords(empty, 2, 3, 4),
      () => scaleCoordsTs(empty, 2, 3, 4),
    ],
    [
      "empty-translate-part",
      () => translateCoords(empty, 1, 2, 3, new Set([1])),
      () => translateCoordsTs(empty, 1, 2, 3, new Set([1])),
    ],
    [
      "empty-rotate",
      () => rotateCoords(empty, "z", 45, 1, 2, 3),
      () => rotateCoordsTs(empty, "z", 45, 1, 2, 3),
    ],
  ];
  for (const [label, gotFn, wantFn] of cases) {
    const got = gotFn();
    const want = wantFn();
    check(label, got, want, beforeEmpty, empty);
    assert.deepStrictEqual(got.bounds, { min: [0, 0, 0], max: [0, 0, 0] });
  }
});

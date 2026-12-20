import { test } from "node:test";
import assert from "node:assert/strict";
import {
  collapseSlivers,
  collapseSliversTs,
  type CollapseSliversOptions,
  type CollapseSliversResult,
} from "../parser/collapseSliversHost";
import type {
  EntityBlock,
  FieldData,
  MdpaModel,
  SubModelPart,
} from "../parser/types";
import type { ConstraintBlock } from "../parser/constraintsParser";
import { isMdpaWasmAvailable, loadMdpaWasm } from "../parser/mdpaWasm";

const available =
  isMdpaWasmAvailable() && !!loadMdpaWasm()?.WasmCollapseSlivers;
const opts = {
  skip: available ? false : "mdpa-core WASM with WasmCollapseSlivers not built",
};

function near(a: number, b: number, label: string, tol = 1e-9): void {
  if (Number.isNaN(a) && Number.isNaN(b)) return;
  if (a === b) return;
  const scale = Math.max(1, Math.abs(a), Math.abs(b));
  assert.ok(Math.abs(a - b) <= tol * scale, `${label}: ${a} vs ${b}`);
}

function check(
  model: MdpaModel,
  params: CollapseSliversOptions = {}
): CollapseSliversResult | { problem: string } {
  const before = JSON.stringify({
    nodeIds: Array.from(model.nodeIds),
    coords: Array.from(model.coords),
    blocks: model.blocks.map((b) => ({
      entityIds: Array.from(b.entityIds),
      connectivity: Array.from(b.connectivity),
      propertyIds: b.propertyIds ? Array.from(b.propertyIds) : undefined,
    })),
    fields: model.fields.map((f) => ({
      ids: Array.from(f.ids),
      values: Array.from(f.values),
      fixed: f.fixed ? Array.from(f.fixed) : undefined,
    })),
    constraints: model.constraints,
    parts: model.subModelParts,
  });
  const got = collapseSlivers(model, params);
  const want = collapseSliversTs(model, params);
  if ("problem" in got || "problem" in want) {
    assert.deepStrictEqual(got, want);
  } else {
    assert.equal(got.collapsed, want.collapsed);
    assert.equal(got.refused, want.refused);
    near(got.medianVolume, want.medianVolume, "medianVolume");
    near(got.medianArea, want.medianArea, "medianArea");
    assert.deepStrictEqual(got.collapsedIds, want.collapsedIds);
    assert.deepStrictEqual(got.refusedIds, want.refusedIds);
    assert.deepStrictEqual(got.model, want.model);
  }
  assert.equal(
    JSON.stringify({
      nodeIds: Array.from(model.nodeIds),
      coords: Array.from(model.coords),
      blocks: model.blocks.map((b) => ({
        entityIds: Array.from(b.entityIds),
        connectivity: Array.from(b.connectivity),
        propertyIds: b.propertyIds ? Array.from(b.propertyIds) : undefined,
      })),
      fields: model.fields.map((f) => ({
        ids: Array.from(f.ids),
        values: Array.from(f.values),
        fixed: f.fixed ? Array.from(f.fixed) : undefined,
      })),
      constraints: model.constraints,
      parts: model.subModelParts,
    }),
    before,
    "input mutated"
  );
  return got;
}

function block(
  kind: EntityBlock["kind"],
  name: string,
  vtkCellType: number,
  stride: number,
  connectivity: number[],
  entityIds: number[],
  propertyIds?: number[]
): EntityBlock {
  return {
    kind,
    name,
    vtkCellType,
    count: entityIds.length,
    stride,
    entityIds: Int32Array.from(entityIds),
    ...(propertyIds ? { propertyIds: Int32Array.from(propertyIds) } : {}),
    connectivity: Int32Array.from(connectivity),
  };
}

function makeTriModel(
  nodes: number[][],
  tris: number[][],
  extras: {
    nodeIds?: number[];
    fields?: FieldData[];
    parts?: SubModelPart[];
    constraints?: ConstraintBlock[];
    blocks?: EntityBlock[];
  } = {}
): MdpaModel {
  const nodeIds = extras.nodeIds ?? nodes.map((_, i) => i + 1);
  const coords = new Float32Array(nodes.length * 3);
  nodes.forEach((p, i) => coords.set([p[0], p[1], p[2] ?? 0], i * 3));
  const ids = tris.map((_, i) => i + 1);
  const parts: SubModelPart[] = extras.parts ?? [
    {
      name: "All",
      path: "All",
      nodeIds: Int32Array.from(nodeIds),
      elementIds: Int32Array.from(ids),
      conditionIds: Int32Array.from([]),
      geometryIds: Int32Array.from([]),
      constraintIds: Int32Array.from([]),
      children: [],
    },
  ];
  return {
    nodeCount: nodeIds.length,
    nodeIds: Int32Array.from(nodeIds),
    coords,
    blocks:
      extras.blocks ??
      [
        block(
          "Elements",
          "Element2D3N",
          5,
          3,
          tris.flat(),
          ids,
          ids.map(() => 1)
        ),
      ],
    subModelParts: parts,
    meta: [{ label: "Begin ModelPartData", lineCount: 2 }],
    properties: [{ id: 0, variables: {}, tables: [] }],
    globals: { max_T: { variable: "T", kind: "Nodal", reduction: "max" } },
    constraints: extras.constraints,
    fields: extras.fields ?? [
      {
        kind: "Elemental",
        variable: "TAG",
        components: 1,
        ids: Int32Array.from(ids),
        values: Float64Array.from(ids.map((i) => i * 10)),
      },
    ],
    diagnostics: [{ line: 1, message: "source" }],
    is3D: false,
    bounds: { min: [0, 0, 0], max: [1, 1, 1] },
  };
}

function bigTriangles(firstNode: number): { nodes: number[][]; tris: number[][] } {
  const nodes: number[][] = [];
  const tris: number[][] = [];
  for (let k = 0; k < 5; k++) {
    const ox = 10 + k * 5;
    nodes.push([ox, 10], [ox + 0.2, 10], [ox, 10.2]);
    tris.push([firstNode + k * 3, firstNode + k * 3 + 1, firstNode + k * 3 + 2]);
  }
  return { nodes, tris };
}

const SLIVER = [[0, 0], [1, 0], [1, 0.0001]];

test("collapseSlivers WASM matches TS on collapsed sliver, nested parts, fields and constraints", opts, () => {
  const big = bigTriangles(4);
  const nodes = [...SLIVER, ...big.nodes];
  const nodeIds = nodes.map((_, i) => i + 1);
  const coords = new Float32Array(nodes.length * 3);
  nodes.forEach((p, i) => coords.set([p[0], p[1], p[2] ?? 0], i * 3));
  const tris = [[1, 2, 3], ...big.tris];
  const entityIds = tris.map((_, i) => i + 1);
  const fields: FieldData[] = [
    {
      kind: "Nodal",
      variable: "T",
      components: 2,
      ids: Int32Array.from(nodeIds),
      values: Float64Array.from(nodeIds.flatMap((id) => [id, id * 0.5])),
      fixed: Uint8Array.from(nodeIds.map((_, i) => i % 2)),
      dimensions: { exponents: [0, 0, 0, 1, 0, 0, 0] },
      numericType: "float",
      provenance: "source",
    },
    {
      kind: "Elemental",
      variable: "TAG",
      components: 1,
      ids: Int32Array.from(entityIds),
      values: Float64Array.from(entityIds.map((i) => i * 10)),
      dimensions: { exponents: [1, -1, -2, 0, 0, 0, 0] },
      numericType: "integer",
    },
    {
      kind: "Conditional",
      variable: "FLUX",
      components: 1,
      ids: Int32Array.from([7, 8]),
      values: Float64Array.from([70, 80]),
      fixed: Uint8Array.from([1, 0]),
      provenance: "condition",
    },
    {
      kind: "Elemental",
      variable: "EMPTY",
      components: 1,
      ids: new Int32Array(0),
      values: new Float64Array(0),
    },
  ];
  const constraints: ConstraintBlock[] = [
    {
      name: "LinearMasterSlaveConstraint",
      variables: ["DISPLACEMENT_X"],
      rows: [
        { kind: "linear", id: 5, constant: 0, weights: [1], slaveIds: [3], masterIds: [4] },
        { kind: "linear", id: 6, constant: 0, weights: [1], slaveIds: [2], masterIds: [3] },
        { kind: "raw", text: "raw kept row" },
      ],
    },
  ];
  const parts: SubModelPart[] = [
    {
      name: "Body",
      path: "Body",
      nodeIds: Int32Array.from([3, 2, 4, 3]),
      elementIds: Int32Array.from(entityIds),
      conditionIds: Int32Array.from([7]),
      geometryIds: Int32Array.from([]),
      constraintIds: Int32Array.from([5, 6, 7]),
      data: [{ key: "note", value: "kept" }],
      children: [
        {
          name: "Inner",
          path: "Body/Inner",
          nodeIds: Int32Array.from([2, 3]),
          elementIds: Int32Array.from([1, 2]),
          conditionIds: Int32Array.from([]),
          geometryIds: Int32Array.from([]),
          constraintIds: Int32Array.from([6]),
          children: [],
        },
      ],
    },
  ];
  const model = makeTriModel(nodes, tris, {
    nodeIds,
    fields,
    parts,
    constraints,
  });
  const r = check(model, { fraction: 0.05 }) as CollapseSliversResult;
  assert.equal(r.collapsed, 1);
  assert.equal(r.refused, 0);
  assert.deepEqual(r.collapsedIds, [{ kind: "Elements", id: 1 }]);
  assert.equal(r.model.nodeCount, model.nodeCount - 1);
  assert.equal(r.model.fields.some((f) => f.variable === "EMPTY"), false);
  // A rerun on the collapsed mesh is a no-op and still matches the oracle.
  const again = check(r.model, { fraction: 0.05 }) as CollapseSliversResult;
  assert.equal(again.collapsed, 0);
  check(model, { fraction: 1 });
});

test("collapseSlivers WASM matches TS on refusal reasons, non-linear neighbours and tetra collapse", opts, () => {
  const big = bigTriangles(6);
  // Fold refusal: E R S straddles the Q-E collapse.
  const fold = makeTriModel(
    [...SLIVER, [-50, 0.00005], [50, 0.00005], ...big.nodes],
    [[1, 2, 3], [3, 4, 5], ...big.tris]
  );
  const rf = check(fold, { fraction: 0.05 }) as CollapseSliversResult;
  assert.equal(rf.collapsed, 0);
  assert.equal(rf.refused, 1);
  assert.match(rf.refusedIds[0].reason, /fold|invert/);

  // Degenerate-neighbour refusal: neighbour shares the collapsed Q-E edge.
  const bigDeg = bigTriangles(5);
  const degenerate = makeTriModel(
    [...SLIVER, [100, 50], ...bigDeg.nodes],
    [[1, 2, 3], [2, 3, 4], ...bigDeg.tris]
  );
  const rd = check(degenerate, { fraction: 0.05 }) as CollapseSliversResult;
  assert.equal(rd.collapsed, 0);
  assert.equal(rd.refused, 1);
  assert.match(rd.refusedIds[0].reason, /degenerate|fold|invert/);

  // Non-linear neighbour: quadratic triangle block sharing nodes with sliver.
  // With one triangle the threshold is its own 5%; make the element block a
  // sliver against big triangles while the quadratic block shares node 2.
  const bigNl = bigTriangles(4);
  const nonlinearModel = makeTriModel([...SLIVER, ...bigNl.nodes], [], {
    blocks: [
      block("Elements", "Element2D3N", 5, 3, [[1, 2, 3], ...bigNl.tris].flat(), [1, 2, 3, 4, 5, 6]),
      block("Conditions", "Tri6", 22, 6, [1, 2, 3, 1, 2, 3], [1]),
    ],
  });
  const rn = check(nonlinearModel, { fraction: 0.05 }) as CollapseSliversResult;
  assert.equal(rn.collapsed, 0);
  assert.equal(rn.refused, 1);
  assert.match(rn.refusedIds[0].reason, /non-linear/);

  // Accepted tetrahedron collapse: five far-away healthy tets set the median,
  // a single isolated sliver tet collapses its shortest edge.
  const tets: number[][] = [];
  const nodesTet: number[][] = [
    // sliver tet: node 4 is 1e-4 from node 2
    [0, 0, 0], [1, 0, 0], [0, 1, 0], [1, 0, 0.0001],
  ];
  tets.push([1, 2, 3, 4]);
  let nextNode = 5;
  for (let k = 0; k < 5; k++) {
    const ox = 20 + k * 5;
    nodesTet.push([ox, 0, 0], [ox + 1, 0, 0], [ox, 1, 0], [ox, 0, 1]);
    tets.push([nextNode, nextNode + 1, nextNode + 2, nextNode + 3]);
    nextNode += 4;
  }
  const tetModel: MdpaModel = {
    nodeCount: nodesTet.length,
    nodeIds: Int32Array.from(nodesTet.map((_, i) => i + 1)),
    coords: Float32Array.from(nodesTet.flat()),
    blocks: [
      block(
        "Elements",
        "Tet4",
        10,
        4,
        tets.flat(),
        tets.map((_, i) => i + 1),
        tets.map(() => 0)
      ),
    ],
    subModelParts: [],
    meta: [],
    fields: [
      {
        kind: "Nodal",
        variable: "T",
        components: 1,
        ids: Int32Array.from(nodesTet.map((_, i) => i + 1)),
        values: Float64Array.from(nodesTet.map((_, i) => i + 1)),
      },
      {
        kind: "Elemental",
        variable: "E",
        components: 1,
        ids: Int32Array.from(tets.map((_, i) => i + 1)),
        values: Float64Array.from(tets.map((_, i) => i + 1)),
      },
    ],
    diagnostics: [],
    is3D: true,
    bounds: { min: [0, 0, 0], max: [50, 1, 1] },
  };
  const rt = check(tetModel, { fraction: 0.05 }) as CollapseSliversResult;
  assert.equal(rt.collapsed, 1);
  check(tetModel, { fraction: 1 });
});

test("collapseSlivers WASM matches TS for sparse adjacency ids, invalid fractions and empty models", opts, () => {
  const big = bigTriangles(4);
  const nodes = [...SLIVER, ...big.nodes];
  // Huge id gaps force the sparse adjacency fallback.
  const nodeIds = nodes.map((_, i) => (i + 1) * 100_000_000);
  const tris = [[1, 2, 3], ...big.tris].map((t) => t.map((i) => nodeIds[i - 1]));
  const entityIds = [7, 9, 11, 13, 15, 17];
  const fields: FieldData[] = [
    {
      kind: "Nodal",
      variable: "T",
      components: 1,
      ids: Int32Array.from(nodeIds),
      values: Float64Array.from(nodeIds.map((id) => id * 0.001)),
      fixed: Uint8Array.from(nodeIds.map(() => 1)),
    },
    {
      kind: "Elemental",
      variable: "E",
      components: 1,
      ids: Int32Array.from(entityIds),
      values: Float64Array.from(entityIds.map((id) => id * 0.5)),
    },
  ];
  const sparse = makeTriModel(nodes, tris, {
    nodeIds,
    fields,
    blocks: [
      block("Elements", "Element2D3N", 5, 3, tris.flat(), entityIds, entityIds.map(() => 0)),
    ],
  });
  const rs = check(sparse, { fraction: 0.05 }) as CollapseSliversResult;
  assert.equal(rs.collapsed, 1);

  for (const fraction of [-1, 0, Number.NaN, Number.POSITIVE_INFINITY]) {
    const r = check(sparse, { fraction });
    assert.ok("problem" in r);
    assert.equal(r.problem, "collapseSlivers needs a positive fraction.");
  }

  const empty: MdpaModel = {
    nodeCount: 2,
    nodeIds: Int32Array.from([1, 4]),
    coords: new Float32Array(6),
    blocks: [
      block("Elements", "Empty", 5, 3, [], [], []),
    ],
    subModelParts: [],
    meta: [],
    fields: [
      {
        kind: "Nodal",
        variable: "T",
        components: 1,
        ids: Int32Array.from([1]),
        values: Float64Array.from([5]),
      },
      {
        kind: "Elemental",
        variable: "E",
        components: 1,
        ids: new Int32Array(0),
        values: new Float64Array(0),
      },
    ],
    diagnostics: [],
    is3D: false,
    bounds: { min: [0, 0, 0], max: [0, 0, 0] },
  };
  check(empty);
});

test("collapseSlivers WASM matches TS when whole blocks drop, conditions collapse and constraints prune parts", opts, () => {
  // Two disjoint slivers (one Element, one Condition) plus ten healthy
  // triangles set the per-kind medians. Each sliver block loses its only cell,
  // so sliceBlock returns undefined and those blocks disappear.
  const big = bigTriangles(7);
  const nodes = [
    [0, 0], [1, 0], [1, 0.0001],
    [10, 0], [11, 0], [11, 0.0001],
    ...big.nodes,
  ];
  const nodeIds = nodes.map((_, i) => i + 1);
  const bigTris = big.tris;
  const blocks: EntityBlock[] = [
    block("Elements", "SliverOnly", 5, 3, [1, 2, 3], [1], [9]),
    block(
      "Elements",
      "Big",
      5,
      3,
      bigTris.flat(),
      bigTris.map((_, i) => i + 2),
      bigTris.map((_, i) => i + 1)
    ),
    block("Conditions", "CondSliver", 5, 3, [4, 5, 6], [11], [3]),
    block(
      "Conditions",
      "CondBig",
      5,
      3,
      bigTris.flat(),
      bigTris.map((_, i) => i + 12),
      undefined
    ),
  ];
  const fields: FieldData[] = [
    {
      kind: "Nodal",
      variable: "REVERSED",
      components: 2,
      // Put the loser (3) before its representative (2) to exercise
      // representative-wins Map ordering.
      ids: Int32Array.from([1, 3, 2, ...nodeIds.slice(3)]),
      values: Float64Array.from(
        [1, 3, 2, ...nodeIds.slice(3)].flatMap((id) => [id, -id])
      ),
      fixed: Uint8Array.from([1, 0, 1, ...nodeIds.slice(3).map(() => 0)]),
      dimensions: { exponents: [0, 0, 0, 1, 0, 0, 0] },
      numericType: "float",
      provenance: "source",
    },
    {
      kind: "Elemental",
      variable: "E2",
      components: 2,
      ids: Int32Array.from([1, ...bigTris.map((_, i) => i + 2)]),
      values: Float64Array.from(
        [1, ...bigTris.map((_, i) => i + 2)].flatMap((id) => [id, id * 10])
      ),
      fixed: Uint8Array.from([1, ...bigTris.map(() => 0)]),
      dimensions: { exponents: [1, 0, 0, 0, 0, 0, 0] },
      numericType: "integer",
    },
    {
      kind: "Elemental",
      variable: "DROPPED",
      components: 1,
      ids: Int32Array.from([1]),
      values: Float64Array.from([42]),
    },
    {
      kind: "Conditional",
      variable: "C2",
      components: 1,
      ids: Int32Array.from([11, ...bigTris.map((_, i) => i + 12)]),
      values: Float64Array.from([11, ...bigTris.map((_, i) => i + 12)]),
      fixed: Uint8Array.from([1, ...bigTris.map(() => 1)]),
      provenance: "condition",
    },
  ];
  const constraints: ConstraintBlock[] = [
    {
      name: "LinearMasterSlaveConstraint",
      variables: ["DISPLACEMENT_X"],
      rows: [
        { kind: "linear", id: 5, constant: 0, weights: [1], slaveIds: [3], masterIds: [4] },
        { kind: "linear", id: 6, constant: 0, weights: [1], slaveIds: [2], masterIds: [3] },
        { kind: "raw", text: "raw kept row" },
      ],
    },
  ];
  const parts: SubModelPart[] = [
    {
      name: "Body",
      path: "Body",
      nodeIds: Int32Array.from([3, 2, 4, 6, 5, 3, 1]),
      elementIds: Int32Array.from([1, 2]),
      conditionIds: Int32Array.from([11]),
      geometryIds: Int32Array.from([]),
      constraintIds: Int32Array.from([5, 6, 7, 999]),
      children: [
        {
          name: "Inner",
          path: "Body/Inner",
          nodeIds: Int32Array.from([6, 5, 6]),
          elementIds: Int32Array.from([2]),
          conditionIds: Int32Array.from([]),
          geometryIds: Int32Array.from([]),
          constraintIds: Int32Array.from([6, 5, 5]),
          children: [],
        },
      ],
    },
  ];
  const make = (
    c: ConstraintBlock[] | undefined,
    f: FieldData[] = fields
  ): MdpaModel => {
    const coords = new Float32Array(nodes.length * 3);
    nodes.forEach((p, i) => coords.set([p[0], p[1], p[2] ?? 0], i * 3));
    return {
      nodeCount: nodeIds.length,
      nodeIds: Int32Array.from(nodeIds),
      coords,
      blocks,
      subModelParts: parts,
      meta: [{ label: "Begin ModelPartData", lineCount: 2 }],
      properties: [{ id: 0, variables: {}, tables: [] }],
      globals: { max_T: { variable: "T", kind: "Nodal", reduction: "max" } },
      constraints: c,
      fields: f,
      diagnostics: [{ line: 1, message: "source" }],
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
  };

  const withConstraints = check(make(constraints)) as CollapseSliversResult;
  assert.equal(withConstraints.collapsed, 2);
  assert.equal(withConstraints.model.blocks.length, 2);
  assert.deepEqual(
    withConstraints.model.blocks.map((b) => b.name),
    ["Big", "CondBig"]
  );
  assert.deepStrictEqual(withConstraints.model.blocks[0].propertyIds, Int32Array.from([1, 2, 3, 4, 5]));
  assert.equal(withConstraints.model.blocks[1].propertyIds, undefined);
  assert.deepStrictEqual(withConstraints.model.subModelParts[0].constraintIds, Int32Array.from([5]));
  assert.deepStrictEqual(withConstraints.model.subModelParts[0].children[0].constraintIds, Int32Array.from([5, 5]));
  assert.equal(withConstraints.model.fields.some((f) => f.variable === "DROPPED"), false);
  assert.equal(withConstraints.model.fields[0].numericType, undefined);

  const withoutConstraints = check(make(undefined)) as CollapseSliversResult;
  assert.equal(withoutConstraints.model.constraints, undefined);
  assert.deepStrictEqual(
    withoutConstraints.model.subModelParts[0].constraintIds,
    Int32Array.from([5, 6, 7, 999])
  );

  const emptyConstraints = check(make([])) as CollapseSliversResult;
  assert.equal(emptyConstraints.model.constraints, undefined);
  assert.deepStrictEqual(
    emptyConstraints.model.subModelParts[0].constraintIds,
    Int32Array.from([5, 6, 7, 999])
  );

  const rawOnly = check(
    make([
      { name: "", variables: [], rows: [{ kind: "raw", text: "raw only" }] },
    ])
  ) as CollapseSliversResult;
  assert.deepEqual(rawOnly.model.constraints, [
    { name: "", variables: [], rows: [{ kind: "raw", text: "raw only" }] },
  ]);
  assert.deepStrictEqual(
    rawOnly.model.subModelParts[0].constraintIds,
    Int32Array.from([5, 6, 7, 999])
  );
});

test("collapseSlivers WASM matches TS on a no-collapse merge-free run with metadata and part pass-through", opts, () => {
  const big = bigTriangles(4);
  const nodes = [...big.nodes];
  const nodeIds = nodes.map((_, i) => i + 1);
  const tris = big.tris;
  const coords = new Float32Array(nodes.length * 3);
  nodes.forEach((p, i) => coords.set([p[0], p[1], p[2] ?? 0], i * 3));
  const model: MdpaModel = {
    nodeCount: nodeIds.length,
    nodeIds: Int32Array.from(nodeIds),
    coords,
    blocks: [{
      kind: "Elements",
      name: "Big",
      vtkCellType: 5,
      count: tris.length,
      stride: 3,
      entityIds: Int32Array.from(tris.map((_, i) => i + 1)),
      propertyIds: Int32Array.from(tris.map((_, i) => i + 1)),
      connectivity: Int32Array.from(tris.flat()),
    }],
    subModelParts: [{
      name: "All",
      path: "All",
      nodeIds: Int32Array.from(nodeIds),
      elementIds: Int32Array.from(tris.map((_, i) => i + 1)),
      conditionIds: Int32Array.from([]),
      geometryIds: Int32Array.from([]),
      constraintIds: Int32Array.from([77]),
      children: [],
    }],
    meta: [],
    fields: [
      {
        kind: "Nodal",
        variable: "T",
        components: 1,
        ids: Int32Array.from(nodeIds),
        values: Float64Array.from(nodeIds),
        fixed: Uint8Array.from(nodeIds.map(() => 1)),
        dimensions: { exponents: [0, 0, 0, 1, 0, 0, 0] },
        numericType: "float",
        provenance: "source",
      },
      {
        kind: "Elemental",
        variable: "E",
        components: 1,
        ids: Int32Array.from(tris.map((_, i) => i + 1)),
        values: Float64Array.from(tris.map((_, i) => i + 1)),
        fixed: Uint8Array.from(tris.map((_, i) => i % 2)),
        dimensions: { exponents: [1, 0, 0, 0, 0, 0, 0] },
        numericType: "integer",
        provenance: "source",
      },
    ],
    constraints: [{ name: "Raw", variables: [], rows: [{ kind: "raw", text: "carried" }] }],
    diagnostics: [{ line: 1, message: "source" }],
    derived: {
      nodalH: {
        kind: "Nodal",
        variable: "NODAL_H",
        components: 1,
        ids: Int32Array.from([1]),
        values: Float64Array.from([1]),
      },
    },
    is3D: false,
    bounds: { min: [0, 0, 0], max: [1, 1, 0] },
  };
  const r = check(model) as CollapseSliversResult;
  assert.equal(r.collapsed, 0);
  assert.equal(r.refused, 0);
  assert.equal("derived" in r.model, true);
  assert.equal(r.model.diagnostics.length, 1);
  // Nodal field untouched by the merge-free path keeps its numericType.
  assert.equal(r.model.fields[0].numericType, "float");
  // Elemental field is reconstructed by sliceField (dimensions only).
  assert.equal(r.model.fields[1].numericType, undefined);
  assert.equal(r.model.fields[1].provenance, undefined);
});

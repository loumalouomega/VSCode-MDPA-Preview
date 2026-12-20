import { test } from "node:test";
import assert from "node:assert/strict";
import {
  renumberModel,
  renumberModelTs,
  type RenumberParams,
} from "../parser/renumberMeshHost";
import { parseMdpa } from "../parser/mdpaParser";
import type { MdpaModel } from "../parser/types";
import { isMdpaWasmAvailable, loadMdpaWasm } from "../parser/mdpaWasm";

const available = isMdpaWasmAvailable() && !!loadMdpaWasm()?.WasmRenumber;
const opts = { skip: available ? false : "mdpa-core WASM with WasmRenumber not built" };

const GAPPY = `Begin Properties 0
End Properties

Begin Nodes
5  0.0 0.0 0.0
11 1.0 0.0 0.0
40 0.0 1.0 0.0
41 1.0 1.0 0.0
End Nodes

Begin Elements Element2D3N
7 0 5 11 40
End Elements

Begin Conditions LineCondition2D2N
3 0 5 11
9 0 11 40
End Conditions

Begin NodalData TEMPERATURE
5  10.0
11 20.0
40 30.0
End NodalData

Begin ElementalData DENSITY
7 2.5
End ElementalData

Begin SubModelPart Inlet
  Begin SubModelPartNodes
  5
  11
  End SubModelPartNodes
  Begin SubModelPartConditions
  3
  End SubModelPartConditions
  Begin SubModelPart Deep
    Begin SubModelPartNodes
    11
    End SubModelPartNodes
    Begin SubModelPartElements
    7
    End SubModelPartElements
  End SubModelPart
End SubModelPart
`;

function check(
  model: MdpaModel,
  params: RenumberParams = {}
): ReturnType<typeof renumberModel> {
  const snapshot = JSON.stringify({
    nodeIds: Array.from(model.nodeIds),
    blocks: model.blocks.map((b) => ({
      entityIds: Array.from(b.entityIds),
      connectivity: Array.from(b.connectivity),
    })),
    fields: model.fields.map((f) => ({
      ids: Array.from(f.ids),
      values: Array.from(f.values),
      fixed: f.fixed ? Array.from(f.fixed) : undefined,
    })),
    constraints: model.constraints,
    parts: model.subModelParts,
  });
  const got = renumberModel(model, params);
  const want = renumberModelTs(model, params);
  assert.deepStrictEqual(got, want);
  assert.equal(JSON.stringify({
    nodeIds: Array.from(model.nodeIds),
    blocks: model.blocks.map((b) => ({
      entityIds: Array.from(b.entityIds),
      connectivity: Array.from(b.connectivity),
    })),
    fields: model.fields.map((f) => ({
      ids: Array.from(f.ids),
      values: Array.from(f.values),
      fixed: f.fixed ? Array.from(f.fixed) : undefined,
    })),
    constraints: model.constraints,
    parts: model.subModelParts,
  }), snapshot, "input mutated");
  return got;
}

test("renumber WASM matches TS across targets, start offsets and no-op compact mesh", opts, () => {
  for (const params of [
    {},
    { target: "nodes" as const },
    { target: "entities" as const },
    { target: "all" as const, start: 100 },
    { target: "all" as const, start: 0 },
    { target: "nodes" as const, start: -5 },
  ]) {
    const r = check(parseMdpa(GAPPY), params);
    assert.equal(r.nodesRenumbered > 0, params.target !== "entities");
  }

  const compact = parseMdpa(`Begin Properties 0
End Properties

Begin Nodes
1 0.0 0.0 0.0
2 1.0 0.0 0.0
3 0.0 1.0 0.0
End Nodes

Begin Elements Element2D3N
1 0 1 2 3
End Elements
`);
  const r = renumberModel(compact, { target: "all" });
  assert.equal(r.model, compact);
  assert.equal(r.nodesRenumbered, 0);
  const want = renumberModelTs(compact, { target: "all" });
  assert.deepStrictEqual(r, want);
});

test("renumber WASM matches TS for nested parts, fields, fixed flags, sparse ids and metadata", opts, () => {
  const model = parseMdpa(`Begin Nodes
5 0.0 0.0 0.0
9 1.0 0.0 0.0
20 0.0 1.0 0.0
21 1.0 1.0 0.0
End Nodes

Begin Elements Element2D3N
10 0 5 9 20
20 0 9 21 20
End Elements

Begin Conditions LineCondition2D2N
30 0 5 9
End Conditions

Begin NodalData DISPLACEMENT_X
5 1 1.5
9 0 2.5
40 1 9.5
End NodalData

Begin ElementalData DENSITY
10 2.5
99 9.5
End ElementalData

Begin ConditionalData HEAT_FLUX
30 3.5
77 8.5
End ConditionalData

Begin SubModelPart Outer
  Begin SubModelPartNodes
  5
  9
  777
  End SubModelPartNodes
  Begin SubModelPartElements
  10
  99
  End SubModelPartElements
  Begin SubModelPartConditions
  30
  77
  End SubModelPartConditions
  Begin SubModelPartConstraints
  4
  8
  End SubModelPartConstraints
  Begin SubModelPart Inner
    Begin SubModelPartNodes
    20
    21
    End SubModelPartNodes
    Begin SubModelPartElements
    20
    End SubModelPartElements
  End SubModelPart
End SubModelPart
`);
  model.fields[0].dimensions = { exponents: [0, 0, 0, 1, 0, 0, 0] };
  model.fields[0].numericType = "float";
  model.fields[1].provenance = "test";
  model.derived = {
    nodalH: {
      kind: "Nodal",
      variable: "NODAL_H",
      components: 1,
      ids: Int32Array.from([5]),
      values: Float64Array.from([1]),
    },
  };
  for (const params of [
    { target: "all" as const, start: 100 },
    { target: "nodes" as const },
    { target: "entities" as const },
  ]) {
    const r = check(model, params);
    assert.equal("derived" in r.model, false);
  }
});

test("renumber WASM matches TS for constraints compaction, raw rows, drops and undefined lists", opts, () => {
  const src = `Begin Nodes
10 0.0 0.0 0.0
20 1.0 0.0 0.0
30 0.0 1.0 0.0
40 1.0 1.0 0.0
End Nodes

Begin Elements Element2D3N
5 0 10 20 30
End Elements

Begin Constraints LinearMasterSlaveConstraint DISPLACEMENT_X
7 0.0 [1.0] 10 20
9 0.0 [1.0] 20 30
12 0.0 [1.0] 10 999
End Constraints

Begin SubModelPart Tied
  Begin SubModelPartConstraints
  7
  9
  12
  99
  End SubModelPartConstraints
End SubModelPart
`;
  const base = parseMdpa(src);
  const r = check(base, { target: "all", start: 1 });
  assert.equal(r.constraintsDropped, 1);
  assert.equal(r.constraintsRenumbered, 2);
  assert.equal(r.constraintIdsLeftUndefined, 1);
  assert.deepStrictEqual(r.model.subModelParts[0].constraintIds, Int32Array.from([1, 2, 99]));

  // Target entities with a raw row stops the constraint id renumbering.
  const withRaw: MdpaModel = {
    ...base,
    constraints: base.constraints!.map((b, i) =>
      i === 0 ? { ...b, rows: [...b.rows, { kind: "raw" as const, text: "who knows" }] } : b
    ),
  };
  const rr = check(withRaw, { target: "entities" });
  assert.equal(rr.constraintsRenumbered, 0);
  assert.ok(rr.diagnostics.some((d) => /could not be parsed/.test(d.message)));

  // SubModelPart lists constraint ids but no block defines the ids.
  const undefinedLists = parseMdpa(GAPPY.replace(
    "  End SubModelPartConditions",
    `  End SubModelPartConditions
  Begin SubModelPartConstraints
  4
  8
  End SubModelPartConstraints`
  ));
  const ru = check(undefinedLists, { target: "all" });
  assert.equal(ru.constraintIdsLeftUndefined, 2);
  assert.ok(ru.diagnostics.some((d) => /constraint id/i.test(d.message)));

  // No constraints at all: lists survive untouched via target nodes.
  const noConstraints = parseMdpa(`Begin Nodes
1 0 0 0
2 1 0 0
End Nodes
Begin SubModelPart P
  Begin SubModelPartNodes
  1
  2
  End SubModelPartNodes
  Begin SubModelPartConstraints
  5
  End SubModelPartConstraints
End SubModelPart
`);
  check(noConstraints, { target: "nodes" });
});

test("renumber WASM matches TS for duplicate node/entity ids and dangling references", opts, () => {
  const duplicate = parseMdpa(`Begin Nodes
5 0.0 0.0 0.0
5 1.0 0.0 0.0
8 0.0 1.0 0.0
End Nodes

Begin Elements Element2D3N
7 0 5 5 8
7 0 8 5 5
End Elements

Begin Conditions LineCondition2D2N
3 0 5 5
End Conditions

Begin NodalData T
5 0 1.0
8 0 2.0
End NodalData
`);
  const r = check(duplicate);
  assert.equal(r.danglingRefs, 0);
  assert.ok(r.diagnostics.some((d) => /Node id 5 appears more than once/.test(d.message)));
  assert.ok(r.diagnostics.some((d) => /Elements id 7 appears more than once/.test(d.message)));

  const dangling = parseMdpa(`Begin Properties 0
End Properties

Begin Nodes
5 0.0 0.0 0.0
11 1.0 0.0 0.0
End Nodes

Begin Elements Element2D3N
7 0 5 11 99
End Elements

Begin NodalData T
5 0 1.0
888 0 2.0
End NodalData

Begin SubModelPart Ghosts
  Begin SubModelPartNodes
  5
  777
  End SubModelPartNodes
End SubModelPart
`);
  const rd = check(dangling);
  assert.equal(rd.danglingRefs, 3);
  assert.deepStrictEqual(rd.model.blocks[0].connectivity, Int32Array.from([1, 2, 0]));
  assert.deepStrictEqual(rd.model.fields[0].ids, Int32Array.from([1]));
  assert.deepStrictEqual(rd.model.fields[0].values, Float64Array.from([1]));
});

test("renumber WASM matches TS for negative and large ids and empty models", opts, () => {
  const model = parseMdpa(`Begin Nodes
-5 0.0 0.0 0.0
100 1.0 0.0 0.0
100000 0.0 1.0 0.0
End Nodes
Begin Elements Element2D3N
-9 0 -5 100 100000
End Elements
`);
  check(model, { target: "all", start: 7 });
  check(model, { target: "nodes" });

  const empty: MdpaModel = {
    nodeCount: 0,
    nodeIds: new Int32Array(0),
    coords: new Float32Array(0),
    blocks: [],
    subModelParts: [],
    meta: [],
    fields: [],
    diagnostics: [],
    is3D: true,
    bounds: { min: [0, 0, 0], max: [0, 0, 0] },
  };
  check(empty, { target: "all" });
  check(empty, { target: "nodes" });
});

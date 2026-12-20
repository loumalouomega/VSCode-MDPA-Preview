import { test } from "node:test";
import assert from "node:assert/strict";
import {
  rebuildModel,
  rebuildModelTs,
  type Harvest,
  type SideInfo,
} from "../parser/remeshHost";
import type {
  Cat,
  RefInfo,
  Staged,
  StagedCat,
} from "../parser/remesh";
import type { EntityBlock, MdpaModel, SubModelPart } from "../parser/types";
import { isMdpaWasmAvailable, loadMdpaWasm } from "../parser/mdpaWasm";

const available =
  isMdpaWasmAvailable() && !!loadMdpaWasm()?.WasmRemeshRebuild;
const opts = {
  skip: available ? false : "mdpa-core WASM with WasmRemeshRebuild not built",
};

function block(
  kind: EntityBlock["kind"],
  name: string,
  vtkCellType: number,
  stride: number,
  count: number
): EntityBlock {
  return {
    kind,
    name,
    vtkCellType,
    count,
    stride,
    entityIds: Int32Array.from({ length: count }, (_, i) => i + 1),
    connectivity: Int32Array.from({ length: count * stride }, (_, i) => (i % 4) + 1),
  };
}

function part(
  name: string,
  path: string,
  children: SubModelPart[] = []
): SubModelPart {
  return {
    name,
    path,
    nodeIds: Int32Array.from([1]),
    elementIds: Int32Array.from([1]),
    conditionIds: Int32Array.from([1]),
    geometryIds: Int32Array.from([1]),
    constraintIds: Int32Array.from([1]),
    children,
  };
}

function makeModel(blocks: EntityBlock[], parts: SubModelPart[], np: number): MdpaModel {
  const coords = new Float32Array(np * 3);
  for (let i = 0; i < np; i++) {
    coords[i * 3] = i;
    coords[i * 3 + 1] = i * 0.5;
    coords[i * 3 + 2] = i % 2;
  }
  return {
    nodeCount: np,
    nodeIds: Int32Array.from({ length: np }, (_, i) => i + 1),
    coords,
    blocks,
    subModelParts: parts,
    meta: [{ label: "SourceMeta", lineCount: 3 }],
    fields: [],
    diagnostics: [{ line: 1, message: "source" }],
    globals: { max_T: { variable: "T", kind: "Nodal", reduction: "max" } },
    is3D: false,
    bounds: { min: [0, 0, 0], max: [1, 1, 1] },
  };
}

function emptyCats(): Record<Cat, StagedCat> {
  const empty = () => ({
    conn: new Int32Array(0),
    refs: new Int32Array(0),
  });
  return { tets: empty(), tris: empty(), quads: empty(), edges: empty(), prisms: empty() };
}

function makeStaged(
  kind: Staged["kind"],
  refInfo: [number, RefInfo][],
  maxRef = refInfo.length
): Staged {
  return {
    kind,
    np: 0,
    coords: new Float64Array(0),
    origIds: new Int32Array(0),
    cats: emptyCats(),
    refInfo: new Map(refInfo),
    maxRef,
    z0: 0,
    warnings: [],
  };
}

function makeHarvest(
  np: number,
  cats: Partial<
    Record<Cat, { conn: number[]; refs: number[] }>
  >
): Harvest {
  const coords = new Float64Array(np * 3);
  for (let i = 0; i < np; i++) {
    coords[i * 3] = i * 0.25;
    coords[i * 3 + 1] = i * 0.5;
    coords[i * 3 + 2] = i % 3;
  }
  const out: Harvest["cats"] = {};
  for (const cat of Object.keys(cats) as Cat[]) {
    const data = cats[cat]!;
    out[cat] = {
      conn: Int32Array.from(data.conn),
      refs: Int32Array.from(data.refs),
    };
  }
  return { np, coords, cats: out };
}

function snapshot(
  model: MdpaModel,
  staged: Staged,
  harvest: Harvest
): string {
  return JSON.stringify({
    model: {
      nodeIds: Array.from(model.nodeIds),
      coords: Array.from(model.coords),
      blocks: model.blocks.map((b) => ({
        kind: b.kind,
        name: b.name,
        vtk: b.vtkCellType,
        count: b.count,
        stride: b.stride,
        ids: Array.from(b.entityIds),
        conn: Array.from(b.connectivity),
      })),
      parts: model.subModelParts,
      globals: model.globals,
    },
    staged: {
      kind: staged.kind,
      refs: [...staged.refInfo.entries()].map(([ref, info]) => ({
        ref,
        block: model.blocks.indexOf(info.block),
        paths: info.smpPaths,
      })),
      maxRef: staged.maxRef,
    },
    harvest: {
      np: harvest.np,
      coords: Array.from(harvest.coords),
      cats: Object.fromEntries(
        (Object.keys(harvest.cats) as Cat[]).map((cat) => [
          cat,
          {
            conn: Array.from(harvest.cats[cat]!.conn),
            refs: Array.from(harvest.cats[cat]!.refs),
          },
        ])
      ),
    },
  });
}

function check(
  model: MdpaModel,
  staged: Staged,
  harvest: Harvest,
  isoref?: number,
  sides?: Map<number, SideInfo>
): { model: MdpaModel; counts: Record<Cat, number> } {
  const before = snapshot(model, staged, harvest);
  const got = rebuildModel(model, staged, harvest, isoref, sides);
  const want = rebuildModelTs(model, staged, harvest, isoref, sides);
  assert.deepStrictEqual(got, want);
  assert.equal(snapshot(model, staged, harvest), before, "input mutated");
  return got;
}

test("remesh rebuild WASM matches TS for original blocks, new blocks, nested parts and node closures", opts, () => {
  const np = 6;
  const b0 = block("Elements", "TetA", 10, 4, 2);
  const b1 = block("Conditions", "Boundary", 5, 3, 1);
  const model = makeModel(
    [b0, b1],
    [
      part("Body", "Body", [
        part("Skin", "Body/Skin"),
        part("Empty", "Body/Empty"),
      ]),
    ],
    np
  );
  const staged = makeStaged(
    "mmg3d",
    [
      [1, { block: b0, smpPaths: ["Body"] }],
      [2, { block: b1, smpPaths: ["Body", "Body/Skin"] }],
      [3, { block: b0, smpPaths: ["Body"] }],
    ],
    3
  );
  const harvest = makeHarvest(np, {
    tets: {
      conn: [1, 2, 3, 4, 2, 3, 4, 5, 1, 2, 4, 6],
      refs: [1, 3, 1],
    },
    tris: {
      conn: [1, 2, 3, 3, 4, 5, 2, 3, 6, 1, 4, 5],
      refs: [2, 0, 1, 200],
    },
  });
  const got = check(model, staged, harvest);
  assert.deepEqual(got.counts, {
    tets: 3,
    tris: 2,
    quads: 0,
    edges: 0,
    prisms: 0,
  });
  assert.deepEqual(
    got.model.blocks.map((b) => [b.kind, b.name, b.vtkCellType, b.count, b.stride]),
    [
      ["Elements", "TetA", 10, 3, 4],
      ["Conditions", "Boundary", 5, 1, 3],
      ["Conditions", "MMG_Triangle_200", 5, 1, 3],
    ]
  );
  assert.deepEqual(Array.from(got.model.blocks[0].entityIds), [1, 2, 3]);
  assert.deepEqual(Array.from(got.model.blocks[0].connectivity), [
    1, 2, 3, 4, 2, 3, 4, 5, 1, 2, 4, 6,
  ]);
  assert.deepEqual(Array.from(got.model.blocks[1].entityIds), [1]);
  assert.deepEqual(Array.from(got.model.blocks[1].connectivity), [1, 2, 3]);
  const body = got.model.subModelParts[0];
  assert.deepEqual(Array.from(body.elementIds), [1, 2, 3]);
  assert.deepEqual(Array.from(body.nodeIds), [1, 2, 3, 4, 5, 6]);
  assert.deepEqual(Array.from(body.children[0].conditionIds), [1]);
  assert.deepEqual(Array.from(body.children[1].nodeIds), []);
  assert.deepEqual(got.model.fields, []);
  assert.deepEqual(got.model.meta, []);
  assert.equal(got.model.globals?.max_T.reduction, "max");
});

test("remesh rebuild WASM matches TS for level-set generated blocks, multi-material sides and all categories", opts, () => {
  const np = 8;
  const b0 = block("Elements", "Volume", 10, 4, 2);
  const model = makeModel(
    [b0],
    [
      part("MMG_Domain_Inside", "MMG_Domain_Inside", [
        part("Region", "MMG_Domain_Inside/Region"),
      ]),
      part("MMG_Tetrahedra_10", "MMG_Tetrahedra_10"),
    ],
    np
  );
  const info0: RefInfo = {
    block: b0,
    smpPaths: ["MMG_Domain_Inside", "MMG_Domain_Inside/Region"],
  };
  const staged = makeStaged("mmg3d", [[1, info0]], 1);
  const sides = new Map<number, SideInfo>([
    [
      200,
      { info: info0, side: "Inside" },
    ],
    [
      201,
      { info: info0, side: "Outside" },
    ],
  ]);
  const harvest = makeHarvest(np, {
    tets: {
      conn: [
        1, 2, 3, 4,
        2, 3, 4, 5,
        3, 4, 5, 6,
        4, 5, 6, 7,
      ],
      refs: [1, 200, 201, 10],
    },
    prisms: {
      conn: [1, 2, 3, 4, 5, 6],
      refs: [300],
    },
    tris: {
      conn: [1, 2, 3, 2, 3, 4, 3, 4, 5, 4, 5, 6],
      refs: [500, 0, 1, 600],
    },
    quads: {
      conn: [1, 2, 3, 4, 2, 3, 4, 5],
      refs: [700, 200],
    },
    edges: {
      conn: [1, 2, 2, 3, 3, 4, 4, 5],
      refs: [500, 1500, 0, 1],
    },
  });
  const got = check(model, staged, harvest, 500, sides);
  assert.deepEqual(got.counts, {
    tets: 4,
    tris: 2,
    quads: 1,
    edges: 2,
    prisms: 1,
  });
  const byName = new Map(got.model.blocks.map((b) => [b.name, b]));
  assert.deepEqual(Array.from(byName.get("Volume")!.entityIds), [1, 2, 3]);
  assert.equal(byName.get("MMG_Tetrahedra_10")!.kind, "Elements");
  assert.equal(byName.get("MMG_Prism_300")!.kind, "Elements");
  assert.equal(byName.get("MMG_Interface")!.kind, "Conditions");
  assert.equal(byName.get("MMG_Triangle_600")!.kind, "Conditions");
  assert.equal(byName.get("MMG_Interface_Edges")!.kind, "Conditions");
  assert.equal(byName.get("MMG_Quadrilateral_700")!.kind, "Conditions");
  assert.equal(byName.get("MMG_Line_1500")!.kind, "Conditions");
  assert.deepEqual(
    got.model.subModelParts.map((p) => p.path),
    [
      "MMG_Domain_Inside",
      "MMG_Tetrahedra_10",
      "MMG_Domain_Inside_2",
      "MMG_Domain_Outside",
      "MMG_Tetrahedra_10_2",
      "MMG_Prism_300",
      "MMG_Interface",
      "MMG_Triangle_600",
      "MMG_Quadrilateral_700",
      "MMG_Interface_Edges",
      "MMG_Line_1500",
    ]
  );
  assert.deepEqual(
    got.model.subModelParts[0].children.map((p) => p.path),
    ["MMG_Domain_Inside/Region"]
  );
  const sideInside = got.model.subModelParts[2];
  assert.deepEqual(Array.from(sideInside.elementIds), [2]);
  assert.deepEqual(Array.from(sideInside.nodeIds), [2, 3, 4, 5]);
  const sideOutside = got.model.subModelParts[3];
  assert.deepEqual(Array.from(sideOutside.elementIds), [3]);
  assert.deepEqual(Array.from(sideOutside.nodeIds), [3, 4, 5, 6]);
  const interfacePart = got.model.subModelParts[6];
  assert.deepEqual(Array.from(interfacePart.conditionIds), [1]);
  const trianglePart = got.model.subModelParts[7];
  assert.deepEqual(Array.from(trianglePart.conditionIds), [2]);
  const interfaceEdges = got.model.subModelParts[9];
  assert.deepEqual(Array.from(interfaceEdges.conditionIds), [4]);
});

test("remesh rebuild WASM matches TS for mmg2d interface grouping, empty harvests and repeated paths", opts, () => {
  const np = 5;
  const b0 = block("Elements", "Surf", 5, 3, 2);
  const model = makeModel(
    [b0],
    [
      part("MMG_Interface", "MMG_Interface"),
      part("Duplicate", "Duplicate"),
      part("Duplicate", "Duplicate"),
    ],
    np
  );
  const staged = makeStaged("mmg2d", [[1, { block: b0, smpPaths: ["MMG_Interface"] }]], 1);
  const harvest = makeHarvest(np, {
    tris: {
      conn: [1, 2, 3, 2, 3, 4, 1, 2, 3],
      refs: [900, 1, 2],
    },
    quads: {
      conn: [1, 2, 3, 4],
      refs: [3],
    },
    edges: {
      conn: [1, 2, 2, 3, 3, 4],
      refs: [900, 2, 0],
    },
  });
  const got = check(model, staged, harvest, 900);
  assert.deepEqual(got.counts, {
    tets: 0,
    tris: 3,
    quads: 1,
    edges: 2,
    prisms: 0,
  });
  const interfacePart = got.model.subModelParts.find(
    (p) => p.name === "MMG_Interface_2"
  )!;
  assert.ok(interfacePart);
  assert.deepEqual(interfacePart.path, "MMG_Interface_2");
  // tris ref=900 gets id 1 and edges ref=900 gets id 5 (both Elements with
  // hasVolume=false), grouped under one interface part.
  assert.deepEqual(Array.from(interfacePart.elementIds), [1, 5]);
  assert.deepEqual(Array.from(interfacePart.nodeIds), [1, 2, 3]);
  const duplicateParts = got.model.subModelParts.filter((p) => p.path === "Duplicate");
  assert.equal(duplicateParts.length, 2);
  assert.deepEqual(Array.from(duplicateParts[0].nodeIds), []);
  assert.deepEqual(Array.from(duplicateParts[1].elementIds), []);

  const emptyHarvest = makeHarvest(np, {});
  check(model, staged, emptyHarvest, undefined);
  check(model, staged, emptyHarvest, 900);
});

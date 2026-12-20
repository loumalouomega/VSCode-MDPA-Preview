import { test } from "node:test";
import assert from "node:assert/strict";
import {
  stageModel,
  localEdgeSizes,
  remeshModel,
  levelsetModel,
} from "../parser/remeshHost";
import {
  stageModelTs,
  localEdgeSizesTs,
  remeshModel as remeshModelTs,
  levelsetModel as levelsetModelTs,
  type MmgModuleChoice,
  type Staged,
} from "../parser/remesh";
import { parseMdpa } from "../parser/mdpaParser";
import type { EntityBlock, MdpaModel, SubModelPart } from "../parser/types";
import { isMdpaWasmAvailable, loadMdpaWasm } from "../parser/mdpaWasm";

const available =
  isMdpaWasmAvailable() && !!loadMdpaWasm()?.WasmRemeshStage;
const opts = {
  skip: available ? false : "mdpa-core WASM with WasmRemeshStage not built",
};

function block(
  kind: EntityBlock["kind"],
  name: string,
  vtkCellType: number | undefined,
  stride: number,
  connectivity: number[],
  entityIds: number[],
  count = entityIds.length
): EntityBlock {
  return {
    kind,
    name,
    ...(vtkCellType === undefined ? {} : { vtkCellType }),
    count,
    stride,
    entityIds: Int32Array.from(entityIds),
    connectivity: Int32Array.from(connectivity),
  };
}

function part(
  name: string,
  path: string,
  ids: {
    nodes?: number[];
    elements?: number[];
    conditions?: number[];
    geometries?: number[];
    constraints?: number[];
  } = {},
  children: SubModelPart[] = []
): SubModelPart {
  return {
    name,
    path,
    nodeIds: Int32Array.from(ids.nodes ?? []),
    elementIds: Int32Array.from(ids.elements ?? []),
    conditionIds: Int32Array.from(ids.conditions ?? []),
    geometryIds: Int32Array.from(ids.geometries ?? []),
    constraintIds: Int32Array.from(ids.constraints ?? []),
    children,
  };
}

function makeModel(input: {
  coords: number[];
  nodeIds?: number[];
  nodeCount?: number;
  blocks: EntityBlock[];
  parts?: SubModelPart[];
  bounds?: { min: [number, number, number]; max: [number, number, number] };
}): MdpaModel {
  const nodeCount = input.nodeCount ?? input.coords.length / 3;
  const min: [number, number, number] = [Infinity, Infinity, Infinity];
  const max: [number, number, number] = [-Infinity, -Infinity, -Infinity];
  for (let i = 0; i < input.coords.length; i += 3) {
    for (let k = 0; k < 3; k++) {
      const v = input.coords[i + k];
      if (v < min[k]) min[k] = v;
      if (v > max[k]) max[k] = v;
    }
  }
  if (input.coords.length === 0) {
    min[0] = min[1] = min[2] = 0;
    max[0] = max[1] = max[2] = 0;
  }
  return {
    nodeCount,
    nodeIds: Int32Array.from(
      input.nodeIds ??
        Array.from({ length: nodeCount }, (_, i) => i + 1)
    ),
    coords: Float32Array.from(input.coords),
    blocks: input.blocks,
    subModelParts: input.parts ?? [],
    meta: [],
    fields: [],
    diagnostics: [],
    is3D: true,
    bounds: input.bounds ?? { min, max },
  };
}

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
    parts: model.subModelParts,
    bounds: model.bounds,
  });
}

function assertSizesNear(got: Float64Array, want: Float64Array): void {
  assert.equal(got.length, want.length);
  for (let i = 0; i < got.length; i++) {
    const a = got[i];
    const b = want[i];
    if (Number.isNaN(a) || Number.isNaN(b)) {
      assert.equal(Number.isNaN(a), Number.isNaN(b), `edge size ${i}`);
      continue;
    }
    const scale = Math.max(1, Math.abs(a), Math.abs(b));
    assert.ok(
      Math.abs(a - b) <= 1e-12 * scale,
      `edge size ${i}: ${a} vs ${b}`
    );
  }
}

function checkStage(
  model: MdpaModel,
  choice: MmgModuleChoice,
  refBase = 1
): Staged | string {
  const before = snapshot(model);
  const got = stageModel(model, choice, refBase);
  const want = stageModelTs(model, choice, refBase);
  assert.deepStrictEqual(got, want);
  if (typeof got === "string") {
    assert.equal(typeof want, "string");
  } else {
    if (typeof want === "string") assert.fail(want);
    const sizes = localEdgeSizes(got);
    const wantSizes = localEdgeSizesTs(want);
    assertSizesNear(sizes, wantSizes);
    // The host wrapper falls back to the oracle for a TS-created staged mesh.
    assertSizesNear(localEdgeSizes(want), wantSizes);
    assert.equal(sizes.length, got.np);
  }
  assert.equal(snapshot(model), before, "input mutated");
  return got;
}

test("remesh stage WASM matches TS across every cell category, dropped points, nested ref signatures and edge sizes", opts, () => {
  const model = makeModel({
    coords: [
      0, 0, 0,
      1, 0, 0,
      0, 1, 0,
      0, 0, 1,
      1, 2, -0.5,
      2, 1, 0.3,
      0.25, 0.5, 0.75,
      3.5, -2.25, 1.125,
    ],
    blocks: [
      block(
        "Elements",
        "Tets",
        10,
        4,
        [1, 2, 3, 4, 2, 3, 4, 5, 1, 2, 4, 6],
        [10, 11, 12]
      ),
      block("Elements", "Tris", 5, 3, [1, 2, 3, 2, 3, 4], [20, 21]),
      block("Conditions", "Quads", 9, 4, [1, 2, 3, 4], [30]),
      block("Conditions", "Lines", 3, 2, [1, 2, 5, 6], [40, 41]),
      block("Geometries", "Prisms", 13, 6, [1, 2, 3, 4, 5, 6], [50]),
      block("Elements", "Points", 1, 1, [1, 8], [60, 61]),
    ],
    parts: [
      part(
        "Zeta",
        "Zeta",
        {
          nodes: [1],
          elements: [10, 11, 20],
          conditions: [30, 40],
          geometries: [50],
        },
        [
          part("alpha", "Zeta/alpha", {
            elements: [10],
            conditions: [30],
            geometries: [50],
          }),
          part("DupPath", "Zeta/alpha", { elements: [10] }),
        ]
      ),
      part("Beta", "Beta", { elements: [10, 11], conditions: [40, 41] }),
    ],
  });
  const staged = checkStage(model, "auto");
  if (typeof staged === "string") assert.fail(staged);
  assert.equal(staged.kind, "mmg3d");
  assert.equal(staged.np, 6);
  assert.deepEqual(staged.warnings, [
    'Dropped point block "Points" (2 vertex cell(s)).',
  ]);
  assert.deepEqual(Array.from(staged.origIds), [1, 2, 3, 4, 5, 6]);
  assert.equal(staged.cats.tets.conn.length, 12);
  assert.equal(staged.cats.tets.refs.length, 3);
  assert.equal(staged.cats.tris.conn.length, 6);
  assert.equal(staged.cats.quads.conn.length, 4);
  assert.equal(staged.cats.edges.conn.length, 4);
  assert.equal(staged.cats.prisms.conn.length, 6);
  assert.equal(staged.refInfo.size, staged.maxRef);
  const manyRef = staged.cats.tets.refs[0];
  assert.deepEqual(staged.refInfo.get(manyRef)?.smpPaths, [
    "Beta",
    "Zeta",
    "Zeta/alpha",
    "Zeta/alpha",
  ]);
  assert.equal(staged.refInfo.get(manyRef)?.block, model.blocks[0]);
  const zeroRef = staged.cats.tets.refs[2];
  assert.deepEqual(staged.refInfo.get(zeroRef)?.smpPaths, []);
  const dupRef = staged.cats.tets.refs[1];
  assert.deepEqual(staged.refInfo.get(dupRef)?.smpPaths, [
    "Beta",
    "Zeta",
  ]);
});

test("remesh stage WASM matches TS for module selection, planar/surface modes, refBase and every refusal", opts, () => {
  const planar = makeModel({
    coords: [0, 0, 2, 1, 0, 2, 1, 1, 2, 0, 1, 2, 2, 0, 2],
    blocks: [
      block("Elements", "Tri", 5, 3, [1, 2, 3, 2, 4, 5], [1, 2]),
    ],
    parts: [part("All", "All", { elements: [1, 2] })],
  });
  const autoPlanar = checkStage(planar, "auto");
  if (typeof autoPlanar === "string") assert.fail(autoPlanar);
  assert.equal(autoPlanar.kind, "mmg2d");
  assert.equal(autoPlanar.z0, 2);
  const explicitMmg2d = checkStage(planar, "mmg2d", 100);
  if (typeof explicitMmg2d === "string") assert.fail(explicitMmg2d);
  assert.equal(explicitMmg2d.maxRef, 100);
  assert.deepEqual(Array.from(explicitMmg2d.cats.tris.refs), [100, 100]);
  checkStage(planar, "mmg3d");
  checkStage(planar, "mmgs");

  const planarQuads = makeModel({
    coords: [0, 0, 1, 1, 0, 1, 1, 1, 1, 0, 1, 1],
    blocks: [
      block("Elements", "Tri", 5, 3, [1, 2, 3], [1]),
      block("Elements", "Quad", 9, 4, [1, 2, 3, 4], [2]),
    ],
  });
  const planarQuad = checkStage(planarQuads, "auto");
  if (typeof planarQuad === "string") assert.fail(planarQuad);
  assert.equal(planarQuad.kind, "mmg2d");
  assert.equal(planarQuad.cats.quads.refs.length, 1);

  const surface = makeModel({
    coords: [0, 0, 0, 1, 0, 0.2, 1, 1, 0.4, 0, 1, 0.6],
    blocks: [
      block("Elements", "Tri", 5, 3, [1, 2, 3, 2, 4, 3], [1, 2]),
    ],
  });
  const autoSurface = checkStage(surface, "auto");
  if (typeof autoSurface === "string") assert.fail(autoSurface);
  assert.equal(autoSurface.kind, "mmgs");
  checkStage(surface, "mmg2d");

  const surfaceQuad = makeModel({
    coords: Array.from(surface.coords),
    blocks: [
      block("Elements", "Tri", 5, 3, [1, 2, 3], [1]),
      block("Elements", "Quad", 9, 4, [1, 2, 3, 4], [2]),
    ],
  });
  const quadRefusal = checkStage(surfaceQuad, "auto");
  if (typeof quadRefusal === "string") assert.match(quadRefusal, /quadrilaterals/);

  const tets = makeModel({
    coords: [0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0, 1],
    blocks: [block("Elements", "Tet", 10, 4, [1, 2, 3, 4], [1])],
  });
  checkStage(tets, "mmg3d");
  const tetRefusal = checkStage(tets, "mmgs");
  assert.match(tetRefusal as string, /contains tetrahedra/);

  const noCells = makeModel({
    coords: [0, 0, 0, 1, 0, 0],
    blocks: [
      block("Elements", "Point", 1, 1, [1], [1]),
      block("Conditions", "Line", 3, 2, [1, 2], [1]),
    ],
  });
  const noCellsResult = checkStage(noCells, "auto");
  assert.match(noCellsResult as string, /no tetrahedra or triangles/);

  const unsupported = makeModel({
    coords: [0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0, 1],
    blocks: [
      block("Elements", "Points", 1, 1, [1], [1]),
      block("Elements", "Hex", 12, 8, [1, 2, 3, 4, 1, 2, 3, 4], [2]),
    ],
  });
  const unsupportedResult = checkStage(unsupported, "auto");
  assert.match(unsupportedResult as string, /block "Hex" is not remeshable/);

  const wrongStride = makeModel({
    coords: [0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0, 1],
    blocks: [block("Elements", "BadTet", 10, 5, [1, 2, 3, 4, 1], [1])],
  });
  assert.match(checkStage(wrongStride, "auto") as string, /BadTet/);

  const missingNode = makeModel({
    coords: [0, 0, 0, 1, 0, 0, 0, 1, 0],
    blocks: [block("Elements", "Tet", 10, 4, [1, 2, 3, 99], [1])],
  });
  assert.match(
    checkStage(missingNode, "mmg3d") as string,
    /Node 99 is referenced by a cell but not defined/
  );
});

test("remesh stage WASM matches TS for duplicate node ids, non-finite coordinates and edge-size mean fallback", opts, () => {
  const duplicate = makeModel({
    coords: [
      0, 0, 0,
      1, 0, 0,
      9, 9, 9,
      0, 1, 0,
      0.1, 0.2, 0.3,
    ],
    nodeIds: [1, 2, 2, 4, 5],
    blocks: [
      block("Elements", "Tri", 5, 3, [1, 2, 4], [1]),
      block("Conditions", "Line", 3, 2, [2, 5], [2]),
    ],
  });
  const duplicateStaged = checkStage(duplicate, "auto");
  if (typeof duplicateStaged === "string") assert.fail(duplicateStaged);
  assert.equal(duplicateStaged.kind, "mmgs");
  assert.deepEqual(Array.from(duplicateStaged.coords), [
    0, 0, 0,
    9, 9, 9,
    0, 1, 0,
    Math.fround(0.1), Math.fround(0.2), Math.fround(0.3),
  ]);

  // NaN coordinates leave the planar/non-finite diagnostics deterministic and
  // edge sizes preserve NaN/finite behavior exactly like the oracle.
  const withNaN = makeModel({
    coords: [0, 0, Number.NaN, 1, 0, 0, 0, 1, 0, 2, 3, 4],
    nodeIds: [1, 2, 3, 4],
    blocks: [
      block("Elements", "Tri", 5, 3, [1, 2, 3], [1]),
      block("Elements", "Tet", 10, 4, [1, 2, 3, 4], [2]),
    ],
  });
  checkStage(withNaN, "auto");
  checkStage(withNaN, "mmg2d");
});

const CUBE = `Begin Nodes
1 0.0 0.0 0.0
2 1.0 0.0 0.0
3 1.0 1.0 0.0
4 0.0 1.0 0.0
5 0.0 0.0 1.0
6 1.0 0.0 1.0
7 1.0 1.0 1.0
8 0.0 1.0 1.0
End Nodes

Begin Elements Element3D4N
1 0 1 2 3 7
2 0 1 3 4 7
3 0 1 4 8 7
4 0 1 8 5 7
5 0 1 5 6 7
6 0 1 6 2 7
End Elements

Begin SubModelPart Lower
  Begin SubModelPartNodes
    1
    2
  End SubModelPartNodes
  Begin SubModelPartElements
    1
    2
  End SubModelPartElements
End SubModelPart

Begin NodalData DISTANCE
1 0 -0.5
2 0 0.5
3 0 0.5
4 0 -0.5
5 0 -0.5
6 0 0.5
7 0 0.5
8 0 -0.5
End NodalData
`;

test("remeshHost routes remeshModel and levelsetModel through WASM staging with full result parity", opts, async () => {
  const m = parseMdpa(CUBE);
  const before = snapshot(m);
  const rw = await remeshModel(m, { mode: "factor", factor: 0.5 });
  const rt = await remeshModelTs(m, { mode: "factor", factor: 0.5 });
  assert.deepStrictEqual(rw, rt);
  assert.equal(rw.noop, undefined);
  const lw = await levelsetModel(m, { variable: "DISTANCE" });
  const lt = await levelsetModelTs(m, { variable: "DISTANCE" });
  assert.deepStrictEqual(lw, lt);
  assert.equal(lw.noop, undefined);
  const bad = await remeshModel(m, { mode: "expr", sizeExpr: "bogus" });
  const badTs = await remeshModelTs(m, { mode: "expr", sizeExpr: "bogus" });
  assert.deepStrictEqual(bad, badTs);
  assert.equal(bad.noop, true);
  assert.equal(snapshot(m), before, "input mutated");
});

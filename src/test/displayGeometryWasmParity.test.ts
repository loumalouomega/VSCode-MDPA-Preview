import { test } from "node:test";
import assert from "node:assert/strict";
import { parseMdpa } from "../parser/mdpaParser";
import {
  Cell,
  buildDisplayGeometry,
  buildDisplayGeometryTs,
  prepareNodes,
} from "../parser/render/displayGeometry";
import { displayKernel } from "../parser/geomKernels";
import { loadMdpaWasm, isMdpaWasmAvailable } from "../parser/mdpaWasm";
import type { MdpaModel } from "../parser/types";
import type { BuiltDisplayGeometry } from "../parser/render/types";

// Exact parity between the Rust linear display builder (roadmap item 87,
// display phase) and the TS oracle: welded point order, verts/lines/polys
// content and order (boundary faces in first-seen order), scalar arrays
// and pick maps. Curved builds must fall through to the TS path.
const SRC = `Begin Properties 1
  DENSITY 2700.0
End Properties
Begin Nodes
1 0.0 0.0 0.0
2 1.5 0.25 0.0
3 1.0 1.0 0.5
4 0.0 1.0 0.0
5 0.25 0.25 1.0
End Nodes
Begin Elements Element3D4N
1 1 1 2 3 5
2 1 1 3 4 5
End Elements
Begin Elements Element2D3N
3 1 2 3 5
End Elements
Begin Conditions SurfaceCondition3D3N
1 1 2 3 5
End Conditions
`;

function collectCells(model: MdpaModel): Cell[] {
  const cells: Cell[] = [];
  for (const block of model.blocks) {
    for (let i = 0; i < block.count; i++) {
      cells.push({
        cellType: block.vtkCellType,
        nodeIds: block.connectivity.subarray(i * block.stride, (i + 1) * block.stride),
        entityId: block.entityIds[i],
      });
    }
  }
  return cells;
}

function shape(built: BuiltDisplayGeometry | null) {
  if (!built) return null;
  const g = built.geometry;
  return {
    points: [...g.points],
    polys: g.polys ? [...g.polys] : undefined,
    lines: g.lines ? [...g.lines] : undefined,
    verts: g.verts ? [...g.verts] : undefined,
    pointScalars: g.pointScalars ? [g.pointScalars.name, [...g.pointScalars.values]] : undefined,
    cellScalars: g.cellScalars ? [g.cellScalars.name, [...g.cellScalars.values]] : undefined,
    pointGlobalIds: built.pointGlobalIds ? [...built.pointGlobalIds] : undefined,
    cellEntityIds: built.cellEntityIds ? [...built.cellEntityIds] : undefined,
  };
}

test("WASM display builder is exactly identical to the TS oracle (linear path)", { skip: !isMdpaWasmAvailable() }, () => {
  const Ctor = loadMdpaWasm()?.WasmDisplayBuilder;
  assert.ok(Ctor, "WasmDisplayBuilder built");
  const kernel = displayKernel(Ctor);

  const model = parseMdpa(SRC) as unknown as MdpaModel;
  const prep = prepareNodes(model);
  const cells = collectCells(model);

  // Plain build + pick maps.
  for (const opts of [undefined, { wantPickMaps: true }]) {
    const expected = buildDisplayGeometryTs(prep, cells, undefined, opts);
    const actual = buildDisplayGeometry(prep, cells, undefined, opts, kernel);
    assert.deepEqual(shape(actual), shape(expected));
  }

  // Point-scalar attach (partial: NaN where the callback says undefined).
  const pointAttach = {
    name: "TEMPERATURE",
    pointScalar: (nid: number) => (nid === 2 ? 22.5 : nid === 5 ? -1.25 : undefined as unknown as number),
  };
  assert.deepEqual(
    shape(buildDisplayGeometry(prep, cells, pointAttach, undefined, kernel)),
    shape(buildDisplayGeometryTs(prep, cells, pointAttach))
  );

  // Cell-scalar attach.
  const cellAttach = {
    name: "PRESSURE",
    cellScalar: (eid: number | undefined) => (eid === undefined ? NaN : eid * 10.5),
  };
  assert.deepEqual(
    shape(buildDisplayGeometry(prep, cells, cellAttach, { wantPickMaps: true }, kernel)),
    shape(buildDisplayGeometryTs(prep, cells, cellAttach, { wantPickMaps: true }))
  );

  // Mixed odd cells: unknown type, undefined type, dangling node, point/line.
  const oddCells: Cell[] = [
    ...cells,
    { cellType: 999, nodeIds: Int32Array.from([1, 2]), entityId: 42 },
    { nodeIds: Int32Array.from([3]), entityId: 43 },
    { cellType: 5, nodeIds: Int32Array.from([1, 2, 424242]), entityId: 44 },
    { cellType: 1, nodeIds: Int32Array.from([4]), entityId: 45 },
    { cellType: 3, nodeIds: Int32Array.from([1, 5]) },
  ];
  assert.deepEqual(
    shape(buildDisplayGeometry(prep, oddCells, cellAttach, { wantPickMaps: true }, kernel)),
    shape(buildDisplayGeometryTs(prep, oddCells, cellAttach, { wantPickMaps: true }))
  );

  // Empty build -> null both ways.
  assert.equal(buildDisplayGeometry(prep, [], undefined, undefined, kernel), null);
  assert.equal(buildDisplayGeometryTs(prep, []), null);

  // Curved opts bypass the kernel to the TS path (still identical output).
  const curvedModel = parseMdpa(
    SRC.replace("Element3D4N", "Element3D4N")
  ) as unknown as MdpaModel;
  const curvedPrep = prepareNodes(curvedModel);
  const curved = buildDisplayGeometry(curvedPrep, collectCells(curvedModel), undefined, { curved: { level: 1 } }, kernel);
  const curvedTs = buildDisplayGeometryTs(curvedPrep, collectCells(curvedModel), undefined, { curved: { level: 1 } });
  assert.deepEqual(shape(curved), shape(curvedTs));
});

import { test } from "node:test";
import assert from "node:assert/strict";
import { parseMdpa } from "../parser/mdpaParser";
import { writeObj, writeObjTs } from "../parser/writers/objWriter";
import { writePly, writePlyTs } from "../parser/writers/plyWriter";
import { isMdpaWasmAvailable } from "../parser/mdpaWasm";
import type { MdpaModel } from "../parser/types";

// Byte-identical parity between the Rust OBJ/PLY writers (roadmap item 87,
// OBJ+PLY writer phase) and the TS oracles, on models exercising the volume
// boundary group, f/l/p routing, dangling-cell skips, and PLY scalar-field
// alignment/sanitization.
const TETS = `Begin Properties 1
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
Begin NodalData TEMPERATURE
1 0 100.123456789
3 0 300.0
End NodalData
Begin NodalData DISPLACEMENT
1 0 (1.0,2.0,3.0)
2 1 (4.0,5.0,6.0)
End NodalData
`;

function mixedModel(): MdpaModel {
  return {
    nodeCount: 5,
    nodeIds: Int32Array.from([10, 20, 30, 40, 50]),
    coords: Float32Array.from([0, 0, 0, 1, 0, 0, 1, 1, 0, 0, 1, 0, 0.25, 0.25, 1]),
    blocks: [
      {
        kind: "Elements", name: "My Tri Block", vtkCellType: 5, count: 2, stride: 3,
        entityIds: Int32Array.from([1, 2]),
        connectivity: Int32Array.from([10, 20, 30, 10, 20, 999]),
      },
      {
        kind: "Elements", name: "Edges", vtkCellType: 3, count: 1, stride: 2,
        entityIds: Int32Array.from([3]),
        connectivity: Int32Array.from([20, 40]),
      },
      {
        kind: "Elements", name: "Pts", vtkCellType: 1, count: 1, stride: 1,
        entityIds: Int32Array.from([4]),
        connectivity: Int32Array.from([50]),
      },
      {
        kind: "Elements", name: "Quad", vtkCellType: 9, count: 1, stride: 4,
        entityIds: Int32Array.from([5]),
        connectivity: Int32Array.from([10, 20, 30, 40]),
      },
    ],
    subModelParts: [],
    meta: [],
    fields: [
      {
        kind: "Nodal", variable: "wall temp!", components: 1,
        ids: Int32Array.from([20, 50]),
        values: Float64Array.from([2.5, -1.25]),
      },
      {
        kind: "Nodal", variable: "VEC", components: 3,
        ids: Int32Array.from([10]),
        values: Float64Array.from([1, 2, 3]),
      },
    ],
    diagnostics: [],
    is3D: true,
    bounds: { min: [0, 0, 0], max: [1, 1, 1] },
  } as unknown as MdpaModel;
}

test("WASM OBJ/PLY writers are byte-identical to the TS oracles", { skip: !isMdpaWasmAvailable() }, () => {
  const volume = parseMdpa(TETS) as unknown as MdpaModel;
  const mixed = mixedModel();
  // Volume-type block whose only cell dangles: no boundary group in OBJ.
  const emptySkin: MdpaModel = {
    ...mixed,
    blocks: [
      {
        kind: "Elements", name: "Ghost", vtkCellType: 10, count: 1, stride: 4,
        entityIds: Int32Array.from([9]),
        connectivity: Int32Array.from([10, 20, 30, 999]),
      },
    ],
  };

  for (const m of [volume, mixed, emptySkin]) {
    assert.equal(writeObj(m), writeObjTs(m));
    assert.equal(writePly(m), writePlyTs(m));
  }
  assert.match(writeObj(volume), /\ng boundary\n/);
  assert.doesNotMatch(writeObj(mixed), /boundary/);
  assert.doesNotMatch(writeObj(emptySkin), /boundary/);
  assert.match(writePly(mixed), /property float wall_temp_/);
  assert.match(writePly(mixed), /element edge 1\n/);
});

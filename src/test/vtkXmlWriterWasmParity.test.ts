import { test } from "node:test";
import assert from "node:assert/strict";
import { parseMdpa } from "../parser/mdpaParser";
import { writeVtu, writeVtuTs, writeVtp, writeVtpTs } from "../parser/writers/vtkXmlWriter";
import { isMdpaWasmAvailable } from "../parser/mdpaWasm";
import type { MdpaModel } from "../parser/types";

// Byte-identical parity between the Rust VTK XML writers (roadmap item 87,
// XML-writer phase) and the TS oracles, on models exercising the layout rules:
// kind ordering, skipped typeless/dangling cells, field alignment, integer
// field typing, VTP section routing, and the polyhedra fold-back.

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
Begin NodalData TEMPERATURE
1 0 100.123456789
3 0 300.0
End NodalData
Begin NodalData DISPLACEMENT
1 0 (1.0,2.0,3.0)
2 1 (4.0,5.0,6.0)
End NodalData
Begin ElementalData PRESSURE
1 -2.5
2 7.25
End ElementalData
Begin ConditionalData TRACTION
1 (0.5,0.5,0.5)
End ConditionalData
`;

function polyhedronModel(): MdpaModel {
  // A unit cube (corners 1-8) decomposed into 6 tets around centre node 9,
  // with the side channel recording the 6 quad faces and apex node 9.
  const corners: [number, number, number][] = [
    [0, 0, 0], [1, 0, 0], [1, 1, 0], [0, 1, 0],
    [0, 0, 1], [1, 0, 1], [1, 1, 1], [0, 1, 1],
  ];
  const nodeIds = Int32Array.from([1, 2, 3, 4, 5, 6, 7, 8, 9]);
  const coords = new Float32Array([...corners.flat(), 0.5, 0.5, 0.5]);
  const tets = [
    [9, 1, 2, 6], [9, 2, 7, 6], [9, 7, 3, 2],
    [9, 3, 4, 8], [9, 4, 1, 5], [9, 5, 8, 4],
  ];
  const faces = [
    [1, 4, 3, 2], [5, 6, 7, 8], [1, 2, 6, 5],
    [2, 3, 7, 6], [3, 4, 8, 7], [4, 1, 5, 8],
  ];
  const faceOffsets = [0];
  const nodes: number[] = [];
  for (const f of faces) {
    nodes.push(...f);
    faceOffsets.push(nodes.length);
  }
  return {
    nodeCount: 9,
    nodeIds,
    coords,
    blocks: [{
      kind: "Elements",
      name: "Element3D4N",
      vtkCellType: 10,
      count: tets.length,
      stride: 4,
      entityIds: Int32Array.from(tets.map((_, i) => i + 1)),
      connectivity: Int32Array.from(tets.flat()),
    }],
    subModelParts: [],
    meta: [],
    fields: [{
      kind: "Elemental",
      variable: "STRAIN",
      components: 1,
      ids: Int32Array.from(tets.map((_, i) => i + 1)),
      values: Float64Array.from(tets.map((_, i) => i + 1)),
    }],
    diagnostics: [],
    is3D: true,
    bounds: { min: [0, 0, 0], max: [1, 1, 1] },
    polyhedra: {
      count: 1,
      nodes: Int32Array.from(nodes),
      faceOffsets: Int32Array.from(faceOffsets),
      cellOffsets: Int32Array.from([0, 6]),
      childOffsets: Int32Array.from([0, 6]),
      childIds: Int32Array.from(tets.map((_, i) => i + 1)),
      apexNodeIds: Int32Array.from([9]),
    },
  } as unknown as MdpaModel;
}

test("WASM VTU/VTP writers are byte-identical to the TS oracles", { skip: !isMdpaWasmAvailable() }, () => {
  const base = parseMdpa(SRC) as unknown as MdpaModel;
  const withSkips: MdpaModel = {
    ...base,
    blocks: [
      ...base.blocks,
      {
        kind: "Elements",
        name: "Mystery",
        count: 1,
        stride: 3,
        entityIds: Int32Array.from([99]),
        connectivity: Int32Array.from([1, 2, 3]),
      },
      {
        kind: "Elements",
        name: "Element3D4N",
        vtkCellType: 10,
        count: 1,
        stride: 4,
        entityIds: Int32Array.from([98]),
        connectivity: Int32Array.from([1, 2, 3, 424242]),
      },
    ],
  };
  for (const m of [base, withSkips, polyhedronModel()]) {
    assert.equal(writeVtu(m), writeVtuTs(m));
    assert.equal(writeVtp(m), writeVtpTs(m));
  }
  // The folded polyhedron really is one VTK_POLYHEDRON cell and the apex node is pruned.
  const vtu = writeVtu(polyhedronModel());
  assert.match(vtu, /<Piece NumberOfPoints="8" NumberOfCells="1">/);
  assert.match(vtu, /^\s+42\s*$/m);
});

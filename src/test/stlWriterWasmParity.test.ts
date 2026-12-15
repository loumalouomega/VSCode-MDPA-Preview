import { test } from "node:test";
import assert from "node:assert/strict";
import { parseMdpa } from "../parser/mdpaParser";
import { writeStl, writeStlTs } from "../parser/writers/stlWriter";
import { isMdpaWasmAvailable } from "../parser/mdpaWasm";
import type { MdpaModel } from "../parser/types";

// Byte-identical parity between the Rust STL formatter (roadmap item 87,
// STL-writer phase) and the TS oracle. The `num()` 7-digit output absorbs
// any sub-ulp hypot difference; these fixtures pin that down, including a
// degenerate facet (zero-area normal through the `|| 1` guard).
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
`;

const SURFACE = `Begin Nodes
1 0.0 0.0 0.0
2 1.0 0.0 0.0
3 1.0 1.0 0.0
4 0.0 1.0 0.0
End Nodes
Begin Elements Element2D3N
1 1 1 2 3
2 1 1 3 4
End Elements
`;

test("WASM STL writer is byte-identical to the TS oracle", { skip: !isMdpaWasmAvailable() }, () => {
  const volume = parseMdpa(TETS) as unknown as MdpaModel;
  const surface = parseMdpa(SURFACE) as unknown as MdpaModel;

  assert.equal(writeStl(volume), writeStlTs(volume));
  assert.equal(writeStl(surface), writeStlTs(surface));
  assert.equal(writeStl(volume, "part A"), writeStlTs(volume, "part A"));

  const degenerate: MdpaModel = {
    ...surface,
    coords: Float32Array.from([0, 0, 0, 1, 0, 0, 1, 0, 0, 0, 1, 0]),
    blocks: [
      {
        kind: "Elements",
        name: "Element2D3N",
        vtkCellType: 5,
        count: 2,
        stride: 3,
        entityIds: Int32Array.from([1, 2]),
        connectivity: Int32Array.from([1, 2, 3, 1, 1, 1]),
      },
    ],
  };
  assert.equal(writeStl(degenerate), writeStlTs(degenerate));
});

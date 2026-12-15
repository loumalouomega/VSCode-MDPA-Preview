import { test } from "node:test";
import assert from "node:assert/strict";
import { parseMdpa } from "../parser/mdpaParser";
import { writeVtkLegacy, writeVtkLegacyTs } from "../parser/writers/vtkLegacyWriter";
import { isMdpaWasmAvailable } from "../parser/mdpaWasm";
import type { MdpaModel } from "../parser/types";

// Byte-identical parity between the Rust legacy-VTK writer (roadmap item 87,
// legacy-VTK writer phase) and the TS oracle, on models exercising the layout
// rules: kind ordering, skipped typeless blocks, dangling-node cells, field
// alignment by entity id, and name sanitization.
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

test("WASM legacy VTK writer is byte-identical to the TS oracle", { skip: !isMdpaWasmAvailable() }, () => {
  const base = parseMdpa(SRC) as unknown as MdpaModel;

  const cases: MdpaModel[] = [base];

  // Typeless block skipped + dangling-node cell skipped.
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
  cases.push(withSkips);

  // Field name needing sanitization (whitespace runs become underscores).
  const spaced: MdpaModel = {
    ...base,
    fields: base.fields.map((f) => (f.variable === "TEMPERATURE" ? { ...f, variable: "wall  temp" } : f)),
  };
  cases.push(spaced);

  for (const m of cases) {
    assert.equal(writeVtkLegacy(m), writeVtkLegacyTs(m));
  }
});

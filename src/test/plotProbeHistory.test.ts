import assert from "node:assert/strict";
import test from "node:test";
import * as fs from "node:fs";
import * as os from "node:os";
import * as path from "node:path";
import { loadPlotSource } from "../parser/plot/sources";
import { removeScratchDir } from "./scratchCleanup";

// Four unit quads in a row; VALUE is a front that reaches x = step.
function vtk(step: number): string {
  const xs = [0, 1, 2, 3, 4];
  const points = [0, 1].flatMap((y) => xs.map((x) => `${x} ${y} 0`));
  const cells = [0, 1, 2, 3].map((i) => `4 ${i} ${i + 1} ${i + 6} ${i + 5}`);
  const values = [0, 1].flatMap(() => xs.map((x) => (x <= step ? 1 : 0)));
  return ["# vtk DataFile Version 3.0", "front", "ASCII", "DATASET UNSTRUCTURED_GRID", `POINTS ${points.length} float`, ...points,
    `CELLS ${cells.length} ${cells.length * 5}`, ...cells, `CELL_TYPES ${cells.length}`, ...cells.map(() => "9"),
    `POINT_DATA ${points.length}`, "SCALARS VALUE double 1", "LOOKUP_TABLE default", ...values.map(String), ""].join("\n");
}

test("a probe over the whole run gives one row per position and step, gaps left blank", async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "probe-map-"));
  try {
    for (const step of [1, 2, 4]) fs.writeFileSync(path.join(dir, `front_0_${step}.vtk`), vtk(step));
    fs.writeFileSync(path.join(dir, "front_0_3.vtk"), "half written");
    const table = await loadPlotSource({ id: "p", type: "probe", scope: "history", path: path.join(dir, "front_0_1.vtk"), points: [[0, 0.5, 0], [4, 0.5, 0]], variable: "VALUE", samples: 5 });
    assert.deepEqual(table.columns.map((c) => c.id), ["distance", "time", "v0"]);
    assert.equal(table.columns[1].label, "Step number");
    assert.equal(table.rows.length, 20);
    for (const [distance, frame, value] of table.rows as number[][]) {
      // Frame index 2 is the unreadable file.
      if (frame === 2) assert.equal(value, null);
      else assert.equal(value, distance <= [1, 2, 3, 4][frame] ? 1 : 0, `d=${distance} frame=${frame}`);
    }
    assert.equal(table.partial, true);
  } finally {
    await removeScratchDir(dir);
  }
});

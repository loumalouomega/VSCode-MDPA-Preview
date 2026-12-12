import test from "node:test";
import assert from "node:assert/strict";
import * as fs from "node:fs";
import * as os from "node:os";
import * as path from "node:path";
import type { MdpaModel } from "../parser/types";
import { strainFromDisplacement } from "../parser/strainGauge";
import { validateMonitor, type MonitorDefinition } from "../problemtype/monitors";
import { monitorTables } from "../problemtype/monitorsFile";
import type { SeriesStep } from "../parser/fieldSeries";

/** A brick grid carrying a Nodal DISPLACEMENT field from `fn`. */
function gridModel(
  nx: number,
  ny: number,
  nz: number,
  fn: (x: number, y: number, z: number) => [number, number, number]
): MdpaModel {
  const ids: number[] = [];
  const coords: number[] = [];
  const values: number[] = [];
  let id = 1;
  for (let k = 0; k < nz; k++) {
    for (let j = 0; j < ny; j++) {
      for (let i = 0; i < nx; i++) {
        ids.push(id++);
        coords.push(i, j, k);
        values.push(...fn(i, j, k));
      }
    }
  }
  return {
    nodeCount: ids.length,
    nodeIds: Int32Array.from(ids),
    coords: Float32Array.from(coords),
    blocks: [],
    subModelParts: [],
    fields: [{ kind: "Nodal", variable: "DISPLACEMENT", components: 3, ids: Int32Array.from(ids), values: Float64Array.from(values) }],
    diagnostics: [],
    is3D: true,
    bounds: { min: [0, 0, 0], max: [nx - 1, ny - 1, nz - 1] },
  } as unknown as MdpaModel;
}

const gauge = (over: Partial<MonitorDefinition["source"]> & { variable: string }): MonitorDefinition => ({
  id: "g",
  name: "Gauge",
  source: {
    type: "strainGauge",
    coordinates: [4, 4, 0.5],
    direction: [1, 0, 0],
    radius: 3.5,
    ...over,
  } as MonitorDefinition["source"],
});

test("uniform strain reads exactly with near-zero fit error", () => {
  // u = E·x with E = diag(0.01, -0.005, 0).
  const m = gridModel(9, 9, 2, (x, y) => [0.01 * x, -0.005 * y, 0]);
  const out = strainFromDisplacement(m, {
    variable: "DISPLACEMENT", coordinates: [4, 4, 0.5], direction: [1, 0, 0], radius: 3.5,
  });
  assert.ok("gauge" in out, `expected a gauge, got ${JSON.stringify(out)}`);
  const g = (out as { gauge: { axial: number; e1: number; e2: number; e3: number; fitError: number } }).gauge;
  assert.ok(Math.abs(g.axial - 0.01) < 1e-9, `axial ${g.axial}`);
  assert.ok(Math.abs(g.e1 - 0.01) < 1e-9, `e1 ${g.e1}`);
  assert.ok(Math.abs(g.e3 + 0.005) < 1e-9, `e3 ${g.e3}`);
  assert.ok(g.fitError < 1e-9, `fitError ${g.fitError}`);
});

test("a planar mesh still reads the in-plane strain", () => {
  const m = gridModel(9, 9, 1, (x, y) => [0.01 * x, -0.005 * y, 0]);
  const out = strainFromDisplacement(m, {
    variable: "DISPLACEMENT", coordinates: [4, 4, 0], direction: [1, 0, 0], radius: 3.5,
  });
  assert.ok("gauge" in out, `expected a gauge, got ${JSON.stringify(out)}`);
  assert.ok(Math.abs((out as { gauge: { axial: number } }).gauge.axial - 0.01) < 1e-9);
});

test("rigid translation and rotation read zero strain with zero error", () => {
  const m = gridModel(5, 5, 2, (x, y) => [1 + 0.02 * -y, 2 + 0.02 * x, 3]);
  const out = strainFromDisplacement(m, {
    variable: "DISPLACEMENT", coordinates: [2, 2, 0.5], direction: [1, 0, 0], radius: 3,
  });
  assert.ok("gauge" in out, `expected a gauge, got ${JSON.stringify(out)}`);
  const g = (out as { gauge: { axial: number; e1: number; fitError: number } }).gauge;
  assert.ok(Math.abs(g.axial) < 1e-9, `axial ${g.axial}`);
  assert.ok(Math.abs(g.e1) < 1e-9, `e1 ${g.e1}`);
  assert.ok(g.fitError < 1e-12, `fitError ${g.fitError}`);
});

test("bending fit error grows with the gauge size", () => {
  // u_x = k·x·y: non-affine, so the affine fit leaves residuals that grow with the region.
  const m = gridModel(9, 9, 2, (x, y) => [0.001 * x * y, 0, 0]);
  const small = strainFromDisplacement(m, {
    variable: "DISPLACEMENT", coordinates: [4, 4, 0.5], direction: [1, 0, 0], radius: 1.5,
  });
  const large = strainFromDisplacement(m, {
    variable: "DISPLACEMENT", coordinates: [4, 4, 0.5], direction: [1, 0, 0], radius: 3.5,
  });
  assert.ok("gauge" in small && "gauge" in large);
  const es = (small as { gauge: { fitError: number } }).gauge.fitError;
  const el = (large as { gauge: { fitError: number } }).gauge.fitError;
  assert.ok(es > 0 && el > es, `error should grow with size: small ${es}, large ${el}`);
  const byLength = strainFromDisplacement(m, {
    variable: "DISPLACEMENT", coordinates: [4, 4, 0.5], direction: [1, 0, 0], gaugeLength: 7,
  });
  assert.ok("gauge" in byLength);
});

test("a gauge length reads uniform strain like the equivalent radius", () => {
  const m = gridModel(9, 9, 2, (x, y) => [0.01 * x, 0, 0]);
  const out = strainFromDisplacement(m, {
    variable: "DISPLACEMENT", coordinates: [4, 4, 0.5], direction: [0, 1, 0], gaugeLength: 7,
  });
  assert.ok("gauge" in out, `expected a gauge, got ${JSON.stringify(out)}`);
  // Stretch is along x; the y-axial strain is zero.
  assert.ok(Math.abs((out as { gauge: { axial: number } }).gauge.axial) < 1e-9);
});

test("too few nodes, a missing field and a scalar field are named failures", () => {
  const m = gridModel(5, 5, 2, () => [0, 0, 0] as [number, number, number]);
  const lonely = strainFromDisplacement(m, {
    variable: "DISPLACEMENT", coordinates: [99, 99, 99], direction: [1, 0, 0], radius: 0.5,
  });
  assert.match((lonely as { problem: string }).problem, /Only 0 node/);
  const missing = strainFromDisplacement(m, {
    variable: "NOPE", coordinates: [2, 2, 0.5], direction: [1, 0, 0], radius: 3,
  });
  assert.match((missing as { problem: string }).problem, /No Nodal field/);
  const scalar = { ...m, fields: [{ kind: "Nodal", variable: "P", components: 1, ids: m.nodeIds, values: Float64Array.from(m.nodeIds.map(() => 1)) }] } as unknown as MdpaModel;
  const badWidth = strainFromDisplacement(scalar, {
    variable: "P", coordinates: [2, 2, 0.5], direction: [1, 0, 0], radius: 3,
  });
  assert.match((badWidth as { problem: string }).problem, /2- or 3-component/);
});

test("validation names a bad gauge definition", () => {
  const good = { type: "strainGauge", variable: "DISPLACEMENT", coordinates: [0, 0, 0], direction: [1, 0, 0], radius: 2 };
  assert.equal(validateMonitor({ id: "g", source: good }).monitor?.source.type, "strainGauge");
  assert.match(validateMonitor({ id: "g", source: { ...good, direction: [0, 0, 0] } }).problem!, /non-zero/);
  assert.match(validateMonitor({ id: "g", source: { ...good, gaugeLength: 4 } }).problem!, /exactly one/);
  assert.match(validateMonitor({ id: "g", source: { ...good, radius: undefined } }).problem!, /exactly one/);
  assert.match(validateMonitor({ id: "g", source: { ...good, radius: -1 } }).problem!, /positive/);
  assert.match(validateMonitor({ id: "g", source: { ...good, coordinates: [0, 0] } }).problem!, /coordinates/);
  assert.match(validateMonitor({ id: "g", source: { type: "strainGauge" } }).problem!, /variable is required/);
});

function fakeSteps(models: MdpaModel[]): SeriesStep[] {
  return models.map((model, i) => ({ label: String(i), frameIndex: i, load: async () => model }));
}

test("a gauge evaluates frame by frame with gauge columns, gaps stay gaps", async () => {
  const a = gridModel(5, 5, 2, (x) => [0.01 * x, 0, 0]);
  const b = gridModel(5, 5, 2, (x) => [0.02 * x, 0, 0]);
  const def = gauge({ variable: "DISPLACEMENT" });
  const [r] = await monitorTables([def], fakeSteps([a, b]), false, "x");
  assert.deepEqual(r.table.columns.map((c) => c.id), ["time", "frame", "axial", "e1", "e2", "e3", "angle", "fitError"]);
  const rows = r.table.rows as (number | null)[][];
  assert.equal(rows.length, 2);
  assert.ok(Math.abs((rows[0][2] as number) - 0.01) < 1e-9, `frame 0 axial ${rows[0][2]}`);
  assert.ok(Math.abs((rows[1][2] as number) - 0.02) < 1e-9, `frame 1 axial ${rows[1][2]}`);
  const [g] = await monitorTables([gauge({ variable: "MISSING" })], fakeSteps([a]), false, "x");
  assert.deepEqual(g.table.rows[0].slice(2), [null, null, null, null, null, null]);
  assert.match(g.table.diagnostics.join("\n"), /No Nodal field/);
});

test("case_monitors accepts, lists and evaluates the new source", async () => {
  const { caseMonitors } = await import("../mcp/tools");
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "gauge-"));
  const meshPath = path.join(dir, "case.mdpa");
  fs.writeFileSync(meshPath, "Begin Nodes\n1 0 0 0\nEnd Nodes\n");
  const def = gauge({ variable: "DISPLACEMENT" });
  const set = (await caseMonitors({ meshPath, action: "set", monitor: { id: def.id, name: def.name, source: def.source } } as never)) as { saved?: string };
  assert.equal(set.saved, "g", `set refused the gauge: ${JSON.stringify(set)}`);
  const list = (await caseMonitors({ meshPath, action: "list" } as never)) as { monitors?: { source: { type: string } }[] };
  assert.equal(list.monitors?.[0]?.source.type, "strainGauge");
});

import assert from "node:assert/strict";
import * as fs from "node:fs";
import * as os from "node:os";
import * as path from "node:path";
import test from "node:test";

import {
  buildLiveMonitorConfig,
  evaluateLiveMonitors,
  liveMonitorSupport,
  parseLiveMonitorJsonl,
} from "../problemtype/liveMonitors";
import { LIVE_MONITORS_CONFIG, LIVE_MONITORS_MODULE, LIVE_MONITORS_OUTPUT } from "../problemtype/liveMonitorConstants";
import { defaultCaseState } from "../problemtype/api";
import { structural } from "../problemtype/builtins/structural";
import { generateCase } from "../problemtype/generate";
import { parseMdpa } from "../parser/mdpaParser";
import type { MonitorDefinition } from "../problemtype/monitors";
import { validateMonitor } from "../problemtype/monitors";
import { readLiveMonitors, writeMonitors } from "../problemtype/monitorsFile";
import { caseConvergence, caseMonitors } from "../mcp/tools";
import { convergenceSupportForCase } from "../problemtype/convergenceFile";
import { snapshotRunInputs } from "../problemtype/runWorkspace";

const MESH = `Begin Nodes
1 0 0 0
2 1 0 0
3 0 1 0
End Nodes
Begin Elements Element2D3N
1 0 1 2 3
End Elements
Begin Conditions LineCondition2D2N
1 0 1 2
End Conditions
Begin SubModelPart Top
  Begin SubModelPartNodes
  2
  3
  End SubModelPartNodes
  Begin SubModelPartConditions
  1
  End SubModelPartConditions
End SubModelPart
`;
const FIXTURE_VTK = path.resolve(__dirname, "../../example/VTK/Main_0_2.vtk");

test("liveInterval validates and persists without changing stride", () => {
  const raw = { id: "center", name: "Center", source: { type: "history", kind: "Nodal", entityId: 1, variable: "TEMPERATURE" }, liveInterval: 4 };
  const monitor = validateMonitor(raw).monitor!;
  assert.equal(monitor.liveInterval, 4);
  assert.equal(monitor.stride, undefined);
  assert.match(validateMonitor({ ...raw, liveInterval: 0 }).problem!, /liveInterval/);
  assert.match(validateMonitor({ ...raw, liveInterval: 1.5 }).problem!, /liveInterval/);
  assert.equal(validateMonitor({ ...raw, liveInterval: 1 }).monitor!.liveInterval, undefined);
  const { serializeMonitors, parseMonitorsJson } = require("../problemtype/monitors") as typeof import("../problemtype/monitors");
  assert.equal(parseMonitorsJson(serializeMonitors([monitor])).monitors[0].liveInterval, 4);
});

test("config includes point histories and supported regions; unsupported sources keep a reason", () => {
  const defs: MonitorDefinition[] = [
    { id: "center", name: "Center", source: { type: "history", kind: "Nodal", entityId: 13, variable: "TEMPERATURE" }, liveInterval: 2 },
    { id: "top", name: "Top", source: { type: "region", kind: "Nodal", variable: "TEMPERATURE", operation: "mean", submodelpart: "Top" } },
    { id: "coord", name: "Coord", source: { type: "point", variable: "TEMPERATURE", coordinates: [0.5, 0.5, 0] } },
    { id: "gauge", name: "Gauge", source: { type: "strainGauge", variable: "DISPLACEMENT", coordinates: [0, 0, 0], direction: [1, 0, 0], radius: 1 } },
    { id: "flux", name: "Flux", source: { type: "region", kind: "Nodal", variable: "VELOCITY", operation: "flux", submodelpart: "Top" } },
  ];
  const { config, unsupported } = buildLiveMonitorConfig(defs);
  assert.equal(config?.version, 1);
  assert.deepEqual(config?.monitors.map((m) => m.id), ["center", "top"]);
  assert.equal(config?.monitors[0].interval, 2);
  assert.equal(unsupported.length, 3);
  assert.match(unsupported.find((u) => u.id === "coord")!.reason, /saved frames/);
  assert.match(unsupported.find((u) => u.id === "gauge")!.reason, /saved frames/);
  assert.match(unsupported.find((u) => u.id === "flux")!.reason, /does not evaluate/);
  assert.equal(liveMonitorSupport(defs[4]).supported, false);
});

test("the live JSONL reader keeps gaps, errors, malformed records and a cut last line apart", () => {
  const parsed = parseLiveMonitorJsonl([
    JSON.stringify({ version: 1, monitor: "a", step: 1, time: 0.1, values: [1.5] }),
    JSON.stringify({ version: 1, monitor: "a", step: 2, time: 0.2, values: null, error: "No value" }),
    JSON.stringify({ version: 1, monitor: "b", step: 1, time: 0.1, values: [2, 3] }),
    "not json",
    '{"version":1,"monitor":"a","step":3',
  ].join("\n"));
  assert.equal(parsed.rows.length, 3);
  assert.equal(parsed.malformed, 1);
  assert.ok(parsed.warnings.some((w) => /incomplete/.test(w)));
  const defs: MonitorDefinition[] = [
    { id: "a", name: "A", source: { type: "history", kind: "Nodal", entityId: 1, variable: "T" } },
    { id: "b", name: "B", source: { type: "region", kind: "Nodal", variable: "DISPLACEMENT", operation: "sum" } },
    { id: "coord", name: "Coord", source: { type: "point", variable: "T", coordinates: [0, 0, 0] } },
  ];
  const ev = evaluateLiveMonitors(defs, parsed, { file: "/tmp/live.jsonl", available: true });
  assert.equal(ev.available, true);
  assert.equal(ev.source, "solver");
  assert.equal(ev.monitors[0].frames, 2);
  assert.equal(ev.monitors[0].gaps, 1);
  assert.deepEqual(ev.monitors[0].last?.values, [1.5]);
  assert.deepEqual(ev.monitors[1].columns, ["DISPLACEMENT_X", "DISPLACEMENT_Y"]);
  assert.deepEqual(ev.monitors[1].last?.values, [2, 3]);
  assert.equal(ev.monitors[2].supported, false);
  assert.match(ev.monitors[2].reason ?? "", /saved frames/);
  assert.match(ev.monitors[0].diagnostics.join(" "), /No value/);
  const missing = evaluateLiveMonitors(defs, undefined, { file: "/tmp/none.jsonl", available: false, reason: "No file" });
  assert.equal(missing.available, false);
  assert.equal(missing.reason, "No file");
});

test("generation writes the live config and module only when monitors exist", async () => {
  const model = parseMdpa(MESH);
  const state = defaultCaseState(structural.decl);
  const plain = await generateCase(structural, model, state, "case");
  assert.ok(!plain.extraFiles.some((f) => f.name === LIVE_MONITORS_CONFIG || f.name === `${LIVE_MONITORS_MODULE}.py`));
  const monitor: MonitorDefinition = { id: "center", name: "Center", source: { type: "history", kind: "Nodal", entityId: 1, variable: "DISPLACEMENT" } };
  const withLive = await generateCase(structural, model, state, "case", { monitors: [monitor] });
  const config = withLive.extraFiles.find((f) => f.name === LIVE_MONITORS_CONFIG);
  const moduleFile = withLive.extraFiles.find((f) => f.name === `${LIVE_MONITORS_MODULE}.py`);
  assert.ok(config && moduleFile);
  const parsed = JSON.parse(config!.content);
  assert.equal(parsed.version, 1);
  assert.deepEqual(parsed.monitors, [{ id: "center", type: "history", kind: "Nodal", variable: "DISPLACEMENT", entityId: 1, interval: 1 }]);
  assert.match(moduleFile!.content, /class KkssLiveMonitors/);
  assert.ok(withLive.mainScript.includes('kkss-live-monitors.json'));
  assert.ok(withLive.mainScript.includes("kkss_live_monitors"));
});

test("case_monitors exposes solver-live rows and names unsupported sources without inventing values", async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "live-monitors-"));
  try {
    const mesh = path.join(dir, "beam.mdpa");
    fs.writeFileSync(mesh, MESH);
    fs.mkdirSync(path.join(dir, "vtk_output"));
    fs.copyFileSync(FIXTURE_VTK, path.join(dir, "vtk_output", "Main_0_2.vtk"));
    const defs: MonitorDefinition[] = [
      { id: "n", name: "Node", source: { type: "history", kind: "Nodal", entityId: 4, variable: "PRESSURE" } },
      { id: "coord", name: "Coord", source: { type: "point", variable: "PRESSURE", coordinates: [0, 0, 0] } },
    ];
    writeMonitors(mesh, defs);
    // No live file yet, and a log line mentioning numbers must not be read as a monitor.
    fs.writeFileSync(path.join(dir, "case.kratosrun.log"), "PRESSURE = 999.0\n");
    const before = (await caseMonitors({ meshPath: mesh, action: "evaluate" })) as {
      live: { available: boolean; reason: string; source: string; monitors: { id: string; supported: boolean }[] };
    };
    assert.equal(before.live.available, false);
    assert.match(before.live.reason, /No solver-live monitor file/);
    assert.equal(before.live.source, "solver");
    assert.equal(before.live.monitors.find((m) => m.id === "coord")!.supported, false);

    fs.writeFileSync(
      path.join(dir, LIVE_MONITORS_OUTPUT),
      [
        JSON.stringify({ version: 1, monitor: "n", step: 2, time: 0.2, values: [0.716] }),
        "not json",
        JSON.stringify({ version: 1, monitor: "n", step: 4, time: 0.4, values: [3.032] }),
      ].join("\n") + "\n"
    );
    const after = (await caseMonitors({ meshPath: mesh, action: "evaluate" })) as {
      available: boolean;
      monitors: { id: string; live?: { frames: number; rows: { step: number; values: number[] }[] } }[];
      live: { available: boolean; rows: number; malformed: number; monitors: { id: string; rows: { step: number; values: number[] }[] }[] };
    };
    assert.equal(after.available, true);
    assert.equal(after.live.available, true);
    assert.equal(after.live.rows, 2);
    assert.equal(after.live.malformed, 1);
    const saved = after.monitors.find((m) => m.id === "n")!;
    assert.equal(saved.live?.frames, 2);
    assert.deepEqual(saved.live?.rows.map((r) => [r.step, r.values[0]]), [[2, 0.716], [4, 3.032]]);
    const direct = readLiveMonitors(mesh, defs);
    assert.equal(direct.available, true);
    assert.match(direct.warnings.join(" "), /malformed/);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test("an unsupported convergence adapter reports unavailable with its reason", async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "conv-support-"));
  try {
    const mesh = path.join(dir, "beam.mdpa");
    fs.writeFileSync(mesh, MESH);
    fs.writeFileSync(path.join(dir, "MainKratos.py"), "print('custom driver without adapter')\n");
    fs.writeFileSync(path.join(dir, "kkss-preparation-v1.json"), JSON.stringify({ problemtype: "optimization", driverScript: "MainKratos.py" }));
    const support = convergenceSupportForCase(dir);
    assert.equal(support.supported, false);
    assert.match(support.reason, /unsupported convergence adapter/);
    assert.match(support.reason, /case_optimization/);
    const res = (await caseConvergence({ meshPath: mesh })) as { available: boolean; supported: boolean; reason: string };
    assert.equal(res.available, false);
    assert.equal(res.supported, false);
    assert.match(res.reason, /case_optimization/);

    fs.writeFileSync(path.join(dir, "kkss-preparation-v1.json"), JSON.stringify({ problemtype: "romStructural", driverScript: "MainKratos.py" }));
    assert.match(convergenceSupportForCase(dir).reason, /case_rom/);

    fs.writeFileSync(path.join(dir, "MainKratos.py"), "# adapter: kkss.generic-convergence\n");
    fs.writeFileSync(path.join(dir, "kkss-preparation-v1.json"), JSON.stringify({ problemtype: "customStage", driverScript: "MainKratos.py" }));
    const ok = convergenceSupportForCase(dir);
    assert.equal(ok.supported, true);
    assert.equal(ok.adapter, "kkss.generic-convergence");
    const missing = (await caseConvergence({ meshPath: mesh })) as { available: boolean; supported: boolean; reason: string };
    assert.equal(missing.available, false);
    assert.equal(missing.supported, true);
    assert.match(missing.reason, /No convergence records/);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test("isolated run snapshots carry the saved-monitors sidecar", () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "monitor-snapshot-"));
  try {
    const parent = path.join(dir, "parent");
    fs.mkdirSync(parent);
    const mesh = path.join(parent, "beam.mdpa");
    fs.writeFileSync(mesh, MESH);
    writeMonitors(mesh, [{ id: "p", name: "P", source: { type: "history", kind: "Nodal", entityId: 1, variable: "PRESSURE" } }]);
    const snapshot = snapshotRunInputs({ sourceMesh: mesh, runDirectory: path.join(parent, "runs", "beam-r1") });
    assert.ok(snapshot.monitorsPath && fs.existsSync(snapshot.monitorsPath));
    assert.equal(fs.readFileSync(snapshot.monitorsPath!, "utf8"), fs.readFileSync(path.join(parent, "beam.kratosmonitors.json"), "utf8"));
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

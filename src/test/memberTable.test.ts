import { strict as assert } from "node:assert";
import { promises as fs } from "node:fs";
import * as os from "node:os";
import * as path from "node:path";
import { test } from "node:test";
import { plotPreset, plotTableRead } from "../mcp/tools";
import { parsePlotTable } from "../parser/plot/importTable";
import { memberForcesPreset } from "../parser/plot/presets";

/** Kratos-style quarter-point samples of straight members along x, `force(x)` being [N, Vy, Mz]. */
function run(ends: number[], force: (x: number) => number[], factors = [1]): string {
  const node = (i: number) => ({ id: i + 1, x: [ends[i], 0, 0], u: [0, 0, 0], r: [0, 0, 0] });
  const frames = factors.map((f, k) => JSON.stringify({
    step: k + 1, time: k + 1,
    members: ends.slice(1).map((b, i) => ({
      element: i + 1, property: 1, source: "test", nodes: [node(i), node(i + 1)],
      samples: [0.25, 0.5, 0.75].map((t) => { const x = ends[i] + t * (b - ends[i]); return { x: [x, 0, 0], values: force(x).map((v) => v * f) }; }),
    })),
  }));
  return [JSON.stringify({ version: 1, form: "CrLinearBeamElement", dimension: 2, sections: [{ name: "Beam", design: null }] }), ...frames].join("\n") + "\n";
}
const F = 1000, L = 2;
const simple = (x: number) => (x < L / 2 ? [0, -F / 2, (F * x) / 2] : [0, F / 2, (F * (L - x)) / 2]);
const cantilever = (x: number) => [0, F, -F * (L - x)];
const column = (t: { columns: { id: string }[]; rows: unknown[][] }, id: string) => { const i = t.columns.findIndex((c) => c.id === id); return t.rows.map((r) => r[i]); };

test("member forces reach the ends: FL/4 under a central load and FL at a clamp", () => {
  const s = parsePlotTable(run([0, 0.5, 1, 1.5, 2], simple));
  assert.ok(Math.abs(Math.max(...(column(s, "Mz") as number[])) - (F * L) / 4) < 1e-6);
  assert.ok(s.diagnostics.some((d) => /^Largest Mz: 500 N·m at element 2, 1 m along member 1, at its end\.$/.test(d)), s.diagnostics.join("\n"));
  const c = parsePlotTable(run([0, 1, 2], cantilever));
  const at = (column(c, "station") as number[]).indexOf(0);
  assert.ok(Math.abs((column(c, "Mz")[at] as number) + F * L) < 1e-6);
  assert.equal(column(c, "place")[at], "end (extended)");
  assert.deepEqual(c.columns.slice(-3).map((x) => [x.id, (x as { unit?: string }).unit]), [["N", "N"], ["Vy", "N"], ["Mz", "N·m"]]);
});

test("a jump in shear stays a jump, and a curved moment is followed exactly", () => {
  const s = parsePlotTable(run([0, 1, 2], simple));
  const v = column(s, "Vy") as number[], x = column(s, "station") as number[];
  const middle = x.flatMap((value, i) => (Math.abs(value - 1) < 1e-9 ? [v[i]] : []));
  assert.equal(middle.length, 2);
  assert.ok(Math.abs(middle[0] + 500) < 1e-6 && Math.abs(middle[1] - 500) < 1e-6);
  const q = parsePlotTable(run([0, 2], (at) => [0, 0, at * (L - at)]));
  const ends = (column(q, "Mz") as number[]).filter((_, i) => column(q, "place")[i] !== "station");
  assert.ok(ends.length === 2 && ends.every((m) => Math.abs(m) < 1e-9));
});

test("the plot tools read a saved run, one frame of it or all", async () => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), "members-"));
  try {
    const file = path.join(dir, "beam-results.jsonl");
    await fs.writeFile(file, run([0, 1, 2], simple, [0.5, 1]));
    const all = await plotTableRead({ path: file }) as any, last = await plotTableRead({ path: file, options: { frame: "last" } }) as any;
    assert.equal(all.rowCount, 20);
    assert.equal(last.rowCount, 10);
    const plot = await plotPreset({ preset: "memberForces", params: { path: file, component: "Mz" }, evaluate: true }) as any;
    assert.equal(plot.series.length, 1);
    assert.equal(plot.series[0].points.length, 10);
    assert.ok(Math.abs(Math.max(...plot.series[0].points.map((p: { y: number }) => p.y)) - 500) < 1e-6);
    const first = await plotPreset({ preset: "memberForces", params: { path: file, component: "Mz", frame: 1, member: 1 }, evaluate: true }) as any;
    assert.ok(Math.abs(Math.max(...first.series[0].points.map((p: { y: number }) => p.y)) - 250) < 1e-6);
    await assert.rejects(plotTableRead({ path: file, options: { frame: 9 } }), /Frame 9 does not exist; the run has 2/);
  } finally { await fs.rm(dir, { recursive: true, force: true }); }
});

test("results without section forces say what to request", async () => {
  assert.throws(() => memberForcesPreset({ path: "result.vtu", component: "Mz" }), /beam-results\.jsonl.*request AXIAL_FORCE, SHEAR_FORCE and BENDING_MOMENT.*not rebuilt from displacements/);
  assert.throws(() => memberForcesPreset({ path: "beam-results.jsonl", component: "M" }), /N, Vy, Vz, T, My, Mz/);
  const [header, frame] = run([0, 1], simple).split("\n");
  const bare = JSON.parse(frame);
  bare.members[0].samples = [];
  assert.throws(() => parsePlotTable(`${header}\n${JSON.stringify(bare)}`), /Request FORCE and MOMENT/);
  assert.throws(() => parsePlotTable("a,b\n1,2\n", { frame: 1 }), /beam-results\.jsonl/);
});

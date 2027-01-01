import assert from "node:assert/strict";
import test from "node:test";

import { VtkCellType } from "../parser/geometryMap";
import { finalizeModel } from "../parser/modelBuilder";
import { STREAM_TERMINATION, describeStreamlines, resolveSeeds, type Streamline } from "../parser/streamlines";
import { stressFieldNames, traceStressLines } from "../parser/stressLines";
import type { FieldData, MdpaModel } from "../parser/types";
import { tetBar } from "./fixtures/shapes";

type P2 = [number, number];

/** Quads over an (i, j) lattice placed by `at`; `wrap` joins the last column to the first. */
function sheet(nx: number, ny: number, at: (u: number, v: number) => P2, stress: (x: number, y: number) => [number, number, number], wrap = false): MdpaModel {
  const cols = wrap ? nx : nx + 1;
  const coords: number[] = [];
  const values: number[] = [];
  for (let j = 0; j <= ny; j++) for (let i = 0; i < cols; i++) {
    const [x, y] = at(i / nx, j / ny);
    coords.push(x, y, 0);
    values.push(...stress(x, y));
  }
  const id = (i: number, j: number): number => j * cols + (i % cols) + 1;
  const conn: number[] = [];
  for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) conn.push(id(i, j), id(i + 1, j), id(i + 1, j + 1), id(i, j + 1));
  const n = coords.length / 3;
  const nodeIds = Int32Array.from({ length: n }, (_, i) => i + 1);
  return finalizeModel({
    nodeCount: n, coords: Float32Array.from(coords), nodeIds, diagnostics: [],
    blocks: [{ kind: "Elements", name: "Element2D4N", vtkCellType: VtkCellType.QUAD, count: nx * ny, stride: 4, entityIds: Int32Array.from({ length: nx * ny }, (_, i) => i + 1), connectivity: Int32Array.from(conn) }],
    fields: [{ kind: "Nodal", variable: "CAUCHY_STRESS_TENSOR", components: 3, ids: nodeIds, values: Float64Array.from(values) }],
  });
}
const S = "CAUCHY_STRESS_TENSOR";
const at = (l: Streamline, i: number): P2 => [l.points[i * 3], l.points[i * 3 + 1]];
const count = (l: Streamline): number => l.speed.length;

/** Kirsch: a hole of radius 1 in a wide plate pulled along x with 1. */
function kirsch(x: number, y: number): [number, number, number] {
  const r = Math.hypot(x, y), th = Math.atan2(y, x), k = 1 / (r * r);
  const [c, s] = [Math.cos(2 * th), Math.sin(2 * th)];
  const rr = (1 - k) / 2 + ((1 - 4 * k + 3 * k * k) / 2) * c;
  const tt = (1 + k) / 2 - ((1 + 3 * k * k) / 2) * c;
  const rt = (-(1 + 2 * k - 3 * k * k) / 2) * s;
  const [C, Z] = [Math.cos(th), Math.sin(th)];
  return [rr * C * C + tt * Z * Z - 2 * rt * C * Z, rr * Z * Z + tt * C * C + 2 * rt * C * Z, (rr - tt) * C * Z + rt * (C * C - Z * Z)];
}
/** Rings from the hole to a square of half-side 5. */
const plate = (nt: number, nr: number): MdpaModel => sheet(nt, nr, (u, v) => {
  const a = 2 * Math.PI * u, square = 5 / Math.max(Math.abs(Math.cos(a)), Math.abs(Math.sin(a)));
  const r = 1 + (square - 1) * v ** 1.5;
  return [r * Math.cos(a), r * Math.sin(a)];
}, kirsch, true);

/** Height of the line through (x0, y0) at `x`, from both halves. */
function heightAt(lines: Streamline[], x: number): number {
  for (const l of lines) for (let i = 1; i < count(l); i++) {
    const [a, b] = [at(l, i - 1), at(l, i)];
    if ((a[0] - x) * (b[0] - x) <= 0 && a[0] !== b[0]) return a[1] + ((x - a[0]) / (b[0] - a[0])) * (b[1] - a[1]);
  }
  return NaN;
}

test("a strip under plain tension gives straight parallel lines along the load", async () => {
  const strip = sheet(20, 6, (u, v) => [10 * u, 2 * v], () => [5, 0, 0]);
  const r = await traceStressLines(strip, { variable: S, stress: "both", seeds: { kind: "line", from: [4.9, 0.3, 0], to: [4.9, 1.7, 0], count: 5 } });
  assert.deepEqual(r.stress, { family: "both", averaged: false, tension: 10, compression: 0, skipped: 0 });
  for (const l of r.lines) {
    for (let i = 0; i < count(l); i++) {
      assert.ok(Math.abs(at(l, i)[1] - at(l, 0)[1]) < 1e-6);
      assert.ok(Math.abs(l.speed[i] - 5) < 1e-9);
    }
    const reached = at(l, count(l) - 1)[0];
    assert.ok(reached < 0.05 || reached > 9.95, `the line stops at ${reached}`);
    assert.equal(l.termination, STREAM_TERMINATION.leftDomain);
  }
});

test("pushing the strip turns them into compression lines", async () => {
  const strip = sheet(20, 6, (u, v) => [10 * u, 2 * v], () => [-5, 0, 0]);
  const seeds = { kind: "points" as const, points: [[4.9, 1.1, 0] as [number, number, number]] };
  const r = await traceStressLines(strip, { variable: S, stress: "both", seeds });
  assert.deepEqual([r.stress?.tension, r.stress?.compression], [0, 2]);
  assert.ok(r.lines.every((l) => l.speed.every((v) => v < 0)));
  const none = await traceStressLines(strip, { variable: S, stress: "tension", seeds });
  assert.equal(none.lines.length, 0);
  assert.equal(none.rejected[0].termination, STREAM_TERMINATION.smallStress);
});

test("lines bend around a hole and mirror each other within one element", async () => {
  const mesh = plate(96, 24);
  const ys = [0.4, 1, 1.6, 2.4];
  for (const y of ys) {
    const from = async (sy: number): Promise<Streamline[]> =>
      (await traceStressLines(mesh, { variable: S, stress: "tension", seeds: { kind: "points", points: [[-4.8, sy, 0]] } })).lines;
    const [up, down] = [await from(y), await from(-y)];
    const [top, left, right] = [heightAt(up, 0), heightAt(up, -3), heightAt(up, 3)];
    assert.ok(top > Math.max(1, y), `the line from ${y} passes the hole at ${top}`);
    assert.ok(Math.abs(top + heightAt(down, 0)) < 0.07, "mirrored across the load axis");
    assert.ok(Math.abs(left - right) < 0.2, `symmetric about the hole: ${left} and ${right}`);
  }
  // Closer to the hole the lines crowd: their spacing over the hole is smaller than far away.
  const tops = await Promise.all([1, 1.6].map(async (y) => heightAt((await traceStressLines(mesh, { variable: S, stress: "tension", seeds: { kind: "points", points: [[-4.8, y, 0]] } })).lines, 0)));
  assert.ok(tops[1] - tops[0] < 0.6);
});

test("the hoop lines of a pressurised ring are closed circles", async () => {
  // Lame, inner radius 1 under a pressure of 1, outer radius 2.
  const ring = sheet(144, 24, (u, v) => [(1 + v) * Math.cos(2 * Math.PI * u), (1 + v) * Math.sin(2 * Math.PI * u)], (x, y) => {
    const r2 = x * x + y * y, rr = (1 - 4 / r2) / 3, tt = (1 + 4 / r2) / 3;
    return [(rr * x * x + tt * y * y) / r2, (rr * y * y + tt * x * x) / r2, ((rr - tt) * x * y) / r2];
  }, true);
  const r = await traceStressLines(ring, { variable: S, stress: "both", seeds: { kind: "points", points: [[1.43, 0.02, 0]] } });
  const [hoop] = r.lines.filter((l) => l.speed[0] > 0);
  assert.equal(r.stress?.tension, 1, "a closed line is not followed a second time");
  assert.equal(hoop.termination, STREAM_TERMINATION.closed);
  const drift = Math.max(...Array.from({ length: count(hoop) }, (_, i) => Math.abs(Math.hypot(...at(hoop, i)) - 1.43)));
  assert.ok(drift < 0.01, `drifts by ${drift}`);
  const radial = r.lines.filter((l) => l.speed[0] < 0);
  assert.equal(radial.length, 2);
  for (const l of radial) for (let i = 0; i < count(l); i++) assert.ok(Math.abs(Math.atan2(at(l, i)[1], at(l, i)[0]) - 0.014) < 0.01);
});

test("equal pressure from all sides gives no lines and says why", async () => {
  const bar = tetBar(5);
  const uniform: FieldData = { kind: "Elemental", variable: S, components: 6, ids: bar.blocks[0].entityIds, values: Float64Array.from(Array.from(bar.blocks[0].entityIds).flatMap(() => [-3, -3, -3, 0, 0, 0])) };
  const r = await traceStressLines({ ...bar, fields: [uniform] }, { variable: S, stress: "both", seeds: { kind: "mesh", count: 10 } });
  assert.equal(r.lines.length, 0);
  assert.ok(r.stress?.averaged);
  assert.ok(r.rejected.length > 0 && r.rejected.every((x) => x.termination === STREAM_TERMINATION.equalPrincipals));
  assert.match(describeStreamlines(r), /principal stresses are equal/);
});

test("a line is drawn once when many spread seeds lie on it", async () => {
  const strip = sheet(40, 8, (u, v) => [10 * u, 2 * v], () => [5, 0, 0]);
  const r = await traceStressLines(strip, { variable: S, stress: "both", seeds: { kind: "mesh", count: 100 } });
  const heights = new Set(r.lines.map((l) => at(l, 0)[1].toFixed(3)));
  assert.ok(r.stress!.skipped > 60, `${r.stress!.skipped} skipped`);
  assert.equal(r.lines.length, 2 * heights.size);
  assert.equal(r.stress!.skipped + heights.size, r.seeds.length);
});

test("seeds spread over the mesh stay inside it and below the count", () => {
  const mesh = plate(48, 12);
  const seeds = resolveSeeds(mesh, { kind: "mesh", count: 60 }, 1000);
  assert.ok(seeds.length > 30 && seeds.length <= 60, String(seeds.length));
  assert.ok(seeds.every(([x, y]) => Math.hypot(x, y) > 0.99 && Math.max(Math.abs(x), Math.abs(y)) < 5));
});

test("only tensor fields can be followed", async () => {
  const strip = sheet(2, 2, (u, v) => [u, v], () => [1, 0, 0]);
  strip.fields.push({ ...strip.fields[0], variable: "DISPLACEMENT" });
  assert.deepEqual(stressFieldNames(strip), [S]);
  await assert.rejects(traceStressLines(strip, { variable: "DISPLACEMENT", stress: "both", seeds: { kind: "mesh", count: 4 } }), /not a stress tensor.*CAUCHY_STRESS_TENSOR/);
});

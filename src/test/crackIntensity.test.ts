import test from "node:test";
import assert from "node:assert/strict";
import { parseMdpa } from "../parser/mdpaParser";
import type { FieldData, MdpaModel } from "../parser/types";
import { crackIntensity, crackParts, describeIntensity, withResults, type IntensityParams } from "../parser/crackIntensity";
import { insertCrack } from "../parser/insertCrack";
import { linearToQuadraticTs } from "../parser/linearToQuadratic";
import { runMeshAnalysis } from "../meshAnalysis";
import { runCrackIntensityInWorker } from "../analysisWorkerClient";

const E = 1000, nu = 0.3, mu = E / (2 * (1 + nu)), strip = E / (1 - nu * nu);

/** A block of tetrahedra, 2 × 1 × 2, cracked behind x = 0 on z = 0. */
function cracked(quadratic: boolean): MdpaModel {
  const [nx, ny, nz] = [8, 4, 8];
  const id = (i: number, j: number, k: number): number => 1 + i + (nx + 1) * (j + (ny + 1) * k);
  const nodes: string[] = [], tets: string[] = [];
  for (let k = 0; k <= nz; k++) for (let j = 0; j <= ny; j++) for (let i = 0; i <= nx; i++) nodes.push(`${id(i, j, k)} ${i / 4 - 1} ${j / 4} ${k / 4 - 1}`);
  for (let k = 0; k < nz; k++) for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) for (const [p, odd] of [[[0, 1, 2], 0], [[0, 2, 1], 1], [[1, 0, 2], 1], [[1, 2, 0], 0], [[2, 0, 1], 0], [[2, 1, 0], 1]] as [number[], number][]) {
    const c: [number, number, number] = [i, j, k], t = [id(...c)];
    for (const a of p) { c[a]++; t.push(id(...c)); }
    if (odd) [t[1], t[2]] = [t[2], t[1]];
    tets.push(`${tets.length + 1} 1 ${t.join(" ")}`);
  }
  const model = parseMdpa(`Begin Properties 1\nEnd Properties\nBegin Nodes\n${nodes.join("\n")}\nEnd Nodes\nBegin Elements SmallDisplacementElement3D4N\n${tets.join("\n")}\nEnd Elements\n`);
  const r = insertCrack(model, { shape: "straight", center: [0, 0.5, 0], normal: [0, 0, 1], direction: [1, 0, 0], size: 0.06, radius: 0.3 }).model;
  return quadratic ? linearToQuadraticTs(r).model : r;
}

/** The exact displacements around a crack tip in plane strain, for given K. */
function solved(mesh: MdpaModel, [k1, k2, k3]: number[]): MdpaModel {
  const lower = new Set(mesh.subModelParts.find((p) => p.name === "Crack")!.children.find((c) => c.name === "Lower")!.nodeIds);
  const values = new Float64Array(mesh.nodeCount * 3), kappa = 3 - 4 * nu;
  for (let i = 0; i < mesh.nodeCount; i++) {
    const x = mesh.coords[3 * i], z = mesh.coords[3 * i + 2], r = Math.hypot(x, z);
    let a = Math.atan2(z, x);
    if (Math.abs(z) < 1e-6 && x < 0) a = lower.has(mesh.nodeIds[i]) ? -Math.PI : Math.PI;
    const f = Math.sqrt(r / (2 * Math.PI)) / (2 * mu), c = Math.cos(a / 2), s = Math.sin(a / 2);
    values[3 * i] = f * (k1 * c * (kappa - 1 + 2 * s * s) + k2 * s * (kappa + 1 + 2 * c * c));
    // Across the front: the third direction is up × ahead.
    values[3 * i + 1] = 4 * f * k3 * s;
    values[3 * i + 2] = f * (k1 * s * (kappa + 1 - 2 * c * c) - k2 * c * (kappa - 1 - 2 * s * s));
  }
  const field: FieldData = { kind: "Nodal", variable: "DISPLACEMENT", components: 3, ids: Int32Array.from(mesh.nodeIds), values };
  return { ...mesh, fields: [field] };
}

const params: IntensityParams = { crack: "Crack", young: E, poisson: nu };
const near = (got: number, want: number, share: number, what: string): void => assert.ok(Math.abs(got - want) <= share * Math.abs(want), `${what}: ${got}, expected ${want}`);

for (const quadratic of [false, true]) test(`both estimates read the exact field of a crack tip (${quadratic ? "quadratic" : "linear"} elements)`, () => {
  const mesh = cracked(quadratic);
  for (const [k1, k2, k3] of [[2, 0, 0], [2, 1, 0], [2, 0, 1]]) {
    const r = crackIntensity(solved(mesh, [k1, k2, k3]), params);
    assert.equal(r.closed, false);
    near(r.frontLength, 1, 1e-4, "front length");
    const g = (k1 * k1 + k2 * k2) / strip + (k3 * k3) / (2 * mu);
    const inner = r.points.filter((p) => !p.nearSurface);
    assert.ok(inner.length > 3 && inner.length < r.points.length, "the ends of the front are marked");
    for (const p of inner) {
      near(p.g, g, quadratic ? 0.03 : 0.08, `energy at ${p.s}`);
      near(p.k1!, k1, 0.03, "opening");
      near(Math.abs(p.k2!) + k1, k2 + k1, 0.03, "sliding");
      near(Math.abs(p.k3!) + k1, k3 + k1, 0.03, "tearing");
    }
    assert.ok(r.radiusSpread < 0.1);
  }
});

test("the toughness decides the verdict", () => {
  const m = solved(cracked(true), [2, 0, 0]);
  assert.equal(crackIntensity(m, params).verdict, undefined);
  const below = crackIntensity(m, { ...params, toughness: 3 });
  assert.equal(below.verdict, "below");
  assert.match(describeIntensity(below), /Highest stress intensity (1\.9|2|2\.0)\d* at node \d+.*does not grow/);
  assert.equal(crackIntensity(m, { ...params, toughness: 1.5 }).verdict, "above");
});

test("results without parts are read on the case's mesh", () => {
  const mesh = cracked(false), full = solved(mesh, [2, 0, 0]);
  // A results file: solids only, numbered from another start.
  const results: MdpaModel = {
    ...full, subModelParts: [], blocks: full.blocks.filter((b) => b.kind === "Elements"), nodeIds: Int32Array.from(full.nodeIds, (n) => n + 1000),
    fields: full.fields.map((f) => ({ ...f, ids: Int32Array.from(f.ids, (n) => n + 1000) })),
  };
  assert.deepEqual(crackParts(results.subModelParts), []);
  assert.deepEqual(crackParts(mesh.subModelParts), ["Crack"]);
  assert.throws(() => crackIntensity(results, params), /no SubModelPart "Crack"/);
  assert.equal(crackIntensity(withResults(mesh, results), params).highest.kEnergy, crackIntensity(full, params).highest.kEnergy);
  const moved = { ...results, coords: Float32Array.from(results.coords, (v) => v + 0.1) };
  assert.throws(() => withResults(mesh, moved), /not those of the mesh/);
  assert.throws(() => withResults(cracked(true), results), /Choose the mesh this case was solved on/);
});

test("results the method does not hold for are refused", () => {
  const m = solved(cracked(false), [2, 0, 0]);
  const extra = (f: Partial<FieldData>): MdpaModel => ({ ...m, fields: [...m.fields, { kind: "Elemental", variable: "EQUIVALENT_PLASTIC_STRAIN", components: 1, ids: Int32Array.of(1), values: Float64Array.of(0.01), ...f }] });
  assert.throws(() => crackIntensity(extra({}), params), /did not stay elastic/);
  assert.doesNotThrow(() => crackIntensity(extra({ values: Float64Array.of(0) }), params), "a plastic field that stayed at zero is fine");
  assert.throws(() => crackIntensity({ ...m, fields: m.fields.map((f) => ({ ...f, values: f.values.map((v) => v * 100) })) }, params), /deforms too much/);
  assert.throws(() => crackIntensity({ ...m, fields: [] }, params), /no nodal field "DISPLACEMENT"/);
  assert.throws(() => crackIntensity(m, { ...params, poisson: 0.5 }), /Poisson/);
});

test("the panel's analysis equals the direct call, also in the worker, and answers a refusal", async () => {
  const m = solved(cracked(false), [2, 0, 0]), want = crackIntensity(m, params);
  assert.equal((await runCrackIntensityInWorker(m, params)).highest.kEnergy, want.highest.kEnergy);
  const ok = (await runMeshAnalysis({ type: "meshAnalysis", kind: "crackIntensity", crack: params, seq: 4 }, m)) as { seq: number; intensity: typeof want };
  assert.equal(ok.seq, 4);
  assert.equal(ok.intensity.highest.kEnergy, want.highest.kEnergy);
  const no = (await runMeshAnalysis({ type: "meshAnalysis", kind: "crackIntensity", crack: { ...params, crack: "Nope" }, seq: 5 }, m)) as { seq: number; message: string };
  assert.equal(no.seq, 5);
  assert.match(no.message, /no SubModelPart "Nope"/);
});

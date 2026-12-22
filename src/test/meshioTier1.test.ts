/**
 * Roadmap item 111 over the real WASM: reassembling partitions, surface
 * denoising, field smoothing, surface subdivision and mass properties.
 */

import assert from "node:assert/strict";
import * as fs from "node:fs";
import * as os from "node:os";
import * as path from "node:path";
import test from "node:test";

import { massPropertiesReport } from "../parser/analysisOps";
import { parseMdpa } from "../parser/mdpaParser";
import { mergePartitions } from "../parser/mergePartitions";
import { applyOpAsync, opRecordFromMessage } from "../parser/operations";
import { partitionParts } from "../parser/partitionExport";
import { MdpaModel } from "../parser/types";
import { writeMdpa } from "../parser/writers/mdpaWriter";
import { meshCriticalPoints, meshGeodesicPath, meshMassProperties, meshQuality } from "../mcp/tools";
import { criticalPoints, geodesicPath } from "../parser/surfaceAnalysis";
import { icosphere, tetBar } from "./fixtures/shapes";

const cellCount = (m: MdpaModel) => m.blocks.reduce((a, b) => a + b.count, 0);
const sortedIds = (m: MdpaModel) => [...m.nodeIds].sort((a, b) => a - b);
const run = (model: MdpaModel, msg: Record<string, unknown>) => {
  const rec = opRecordFromMessage(msg, model);
  assert.ok(rec, `record refused: ${JSON.stringify(msg)}`);
  return applyOpAsync(model, rec);
};
const close = (a: number, b: number, tol = 1e-9) => assert.ok(Math.abs(a - b) <= tol, `${a} != ${b}`);

test("partitions written with ghost layers reassemble to the original ids, cells and parts", async () => {
  const bar = tetBar(4);
  const { parts } = await partitionParts(bar, { nparts: 3, ghostLayers: 1 });
  const r = mergePartitions({ model: parts[0].model, name: "p0" }, parts.slice(1).map((p, i) => ({ model: p.model, name: `p${i + 1}` })));
  assert.deepEqual(sortedIds(r.model), sortedIds(bar));
  assert.equal(cellCount(r.model), cellCount(bar));
  assert.ok(r.sharedNodes > 0 && r.duplicateEntities > 0);
  assert.ok(!r.model.fields.some((f) => f.variable === "PARTITION_GHOST"));
  const names = r.model.subModelParts.map((p) => p.name);
  assert.ok(names.includes("Left") && names.includes("Right"), names.join(","));
  assert.equal(r.model.subModelParts.find((p) => p.name === "Left")!.elementIds.length, 12);
});

test("meshes that disagree about an id are not partitions and are refused", () => {
  const a = tetBar(1);
  const moved = { ...a, coords: a.coords.map((v) => v + 1) };
  assert.throws(() => mergePartitions({ model: a, name: "a" }, [{ model: moved, name: "b" }]), /node/i);
});

test("the mergePartitions op reads the other files, and an unreadable one is a noop", async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "mpart-"));
  const { parts } = await partitionParts(tetBar(4), { nparts: 2 });
  const other = path.join(dir, "p1.mdpa");
  fs.writeFileSync(other, writeMdpa(parts[1].model));
  const ok = await run(parts[0].model, { op: "mergePartitions", paths: [other] });
  assert.ok(!ok.noop, ok.message);
  assert.equal(cellCount(ok.model), cellCount(tetBar(4)));
  const bad = await run(parts[0].model, { op: "mergePartitions", paths: [path.join(dir, "missing.mdpa")] });
  assert.ok(bad.noop);
  assert.equal(opRecordFromMessage({ op: "mergePartitions", paths: [] }), undefined);
});

test("denoiseSurface moves only coordinates", async () => {
  const sphere = icosphere(1, 2);
  const noisy = { ...sphere, coords: sphere.coords.map((v, i) => v * (1 + 0.03 * Math.sin(i * 12.9898))) };
  const out = await run(noisy, { op: "denoiseSurface" });
  assert.ok(!out.noop, out.message);
  assert.deepEqual(sortedIds(out.model), sortedIds(noisy));
  assert.equal(cellCount(out.model), cellCount(noisy));
  const volume = await run(tetBar(1), { op: "denoiseSurface" });
  assert.ok(volume.noop);
});

test("smoothField writes a new nodal field, keeping a constant constant", async () => {
  const sphere = icosphere(1, 2);
  const one: MdpaModel = { ...sphere, fields: [{ kind: "Nodal", variable: "T", components: 1, ids: Int32Array.from(sphere.nodeIds), values: new Float64Array(sphere.nodeCount).fill(7) }] };
  const out = await run(one, { op: "smoothField", variable: "T", length: 0.5 });
  assert.ok(!out.noop, out.message);
  const smooth = out.model.fields.find((f) => f.variable === "T_SMOOTH")!;
  assert.equal(smooth.values.length, sphere.nodeCount);
  for (const v of smooth.values) close(v, 7, 1e-6);
  assert.ok((await run(tetBar(1), { op: "smoothField", variable: "T", length: 0.5 })).noop);
  assert.equal(opRecordFromMessage({ op: "smoothField", variable: "T" }), undefined);
});

test("subdivideSurface quadruples a triangulated surface and keeps the midpoints in its parts", async () => {
  const sphere = icosphere(1, 1);
  const elements = sphere.blocks[0];
  const part = { name: "All", path: "All", nodeIds: Int32Array.from(sphere.nodeIds), elementIds: elements.kind === "Elements" ? Int32Array.from(elements.entityIds) : new Int32Array(0), conditionIds: elements.kind === "Conditions" ? Int32Array.from(elements.entityIds) : new Int32Array(0), geometryIds: new Int32Array(0), constraintIds: new Int32Array(0), children: [] };
  const out = await run({ ...sphere, subModelParts: [part] }, { op: "subdivideSurface" });
  assert.ok(!out.noop, out.message);
  assert.equal(cellCount(out.model), 4 * cellCount(sphere));
  assert.equal(out.model.subModelParts[0].nodeIds.length, out.model.nodeCount);
  assert.equal(new Set(out.model.blocks.flatMap((b) => [...b.entityIds])).size, cellCount(out.model));
  const solid = await run(tetBar(1), { op: "subdivideSurface" });
  assert.ok(solid.noop, solid.message);
});

test("mass properties of a tetrahedral bar: volume, centre, density sources and parts", async () => {
  const bar = tetBar(2);
  const unit = await massPropertiesReport(bar);
  close(unit.total.measure, 2);
  close(unit.total.mass, 2);
  close(unit.total.centre[0], 1);
  close(unit.total.centre[1], 0.5);
  assert.deepEqual(unit.parts.map((p) => p.part).sort(), ["Left", "Right"]);
  close(unit.parts.find((p) => p.part === "Right")!.centre[0], 1.5);
  // Solid box 2 x 1 x 1 of unit density: Ixx = m (b^2 + c^2) / 12.
  close(unit.total.inertia[0], (2 * 2) / 12);
  close(unit.total.inertia[1], (2 * 5) / 12);

  close((await massPropertiesReport(bar, { density: 3 })).total.mass, 6);
  const props = parseMdpa("Begin Properties 1\nDENSITY 7850.0\nEnd Properties\n").properties;
  const steel = await massPropertiesReport({ ...bar, properties: props });
  assert.match(steel.densitySource, /Properties/);
  close(steel.total.mass, 15700, 1e-6);
  const field = await massPropertiesReport(bar, { densityField: "C", part: "Left", perPart: false });
  assert.match(field.densitySource, /field C/);
  assert.ok(field.total.mass > 100);
  await assert.rejects(massPropertiesReport(bar, { part: "Nope" }), /Nope/);
  await assert.rejects(massPropertiesReport(bar, { density: -1 }), /positive/);
});

test("mass properties of a closed surface, a shell and an open surface", async () => {
  const sphere = icosphere(1, 4);
  const solid = await massPropertiesReport(sphere);
  assert.ok(Math.abs(solid.total.measure - (4 / 3) * Math.PI) < 0.02, String(solid.total.measure));
  const shell = await massPropertiesReport(sphere, { thickness: 0.01 });
  assert.equal(shell.kind, "shell");
  assert.ok(Math.abs(shell.total.measure - 4 * Math.PI) < 0.05, String(shell.total.measure));
  const open = icosphere(1, 2, false, (p) => p[2] > 0);
  await assert.rejects(massPropertiesReport(open));
});

test("mesh_mass_properties reads a file", async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "mass-"));
  const file = path.join(dir, "bar.mdpa");
  fs.writeFileSync(file, writeMdpa(tetBar(2)));
  const r = (await meshMassProperties({ path: file, density: 2 })) as { total: { mass: number }; parts: unknown[] };
  close(r.total.mass, 4, 1e-6);
  assert.equal(r.parts.length, 2);
});

// --- morphing (roadmap item 114) ---------------------------------------------

const xyz = (m: MdpaModel, id: number): number[] => {
  const i = m.nodeIds.indexOf(id);
  return [m.coords[3 * i], m.coords[3 * i + 1], m.coords[3 * i + 2]];
};

test("deformFfd bends the lattice corner and keeps the data contract", async () => {
  const bar = tetBar(2);
  const out = await run(bar, { op: "deformFfd", moves: [[1, 0, 0, 0, 0, 0.2]] });
  assert.ok(!out.noop, out.message);
  assert.deepEqual(sortedIds(out.model), sortedIds(bar));
  assert.equal(out.model.fields.length, bar.fields.length);
  assert.equal(out.model.subModelParts.length, bar.subModelParts.length);
  // The corner under control point (1,0,0) is x = max, y = min, z = min.
  const corner = [...bar.nodeIds].find((id) => xyz(bar, id).join() === "2,0,0")!;
  close(xyz(out.model, corner)[2], 0.2, 1e-6);
  const origin = [...bar.nodeIds].find((id) => xyz(bar, id).join() === "0,0,0")!;
  close(xyz(out.model, origin)[2], 0);
  assert.ok((await run(bar, { op: "deformFfd", moves: [[5, 0, 0, 0, 0, 1]] })).noop);
});

test("deformFfd on a part moves only its nodes, and a text form is accepted", async () => {
  const bar = tetBar(2);
  const out = await run(bar, { op: "deformFfd", grid: "2 2 2", moves: "0 0 0 0 0 -0.1; 1 0 0 0 0 -0.1", part: "Left" });
  assert.ok(!out.noop, out.message);
  const moved = [...bar.nodeIds].filter((id) => xyz(out.model, id).join() !== xyz(bar, id).join());
  assert.ok(moved.length > 0);
  assert.ok(moved.every((id) => xyz(bar, id)[0] <= 1), "only the Left half moves");
});

test("deformRbf moves a part, pins the fixed one exactly, and can refuse inversions", async () => {
  const bar = tetBar(4);
  // The two end faces as parts.
  const face = (name: string, x: number) => ({ name, path: name, nodeIds: Int32Array.from([...bar.nodeIds].filter((id) => xyz(bar, id)[0] === x)), elementIds: new Int32Array(0), conditionIds: new Int32Array(0), geometryIds: new Int32Array(0), constraintIds: new Int32Array(0), children: [] });
  const model = { ...bar, subModelParts: [...bar.subModelParts, face("Start", 0), face("End", 4)] };
  const out = await run(model, { op: "deformRbf", movedParts: [["End", 0, 0, 0.3]], fixedParts: ["Start"] });
  assert.ok(!out.noop, out.message);
  for (const id of model.subModelParts[model.subModelParts.length - 2].nodeIds) assert.deepEqual(xyz(out.model, id), xyz(model, id));
  for (const id of model.subModelParts[model.subModelParts.length - 1].nodeIds) close(xyz(out.model, id)[2] - xyz(model, id)[2], 0.3, 1e-5);
  const mid = [...bar.nodeIds].find((id) => xyz(bar, id).join() === "2,0,0")!;
  const dz = xyz(out.model, mid)[2];
  assert.ok(dz > 0.05 && dz < 0.25, String(dz));
  const folded = await run(model, { op: "deformRbf", movedParts: [["End", -6, 0, 0]], fixedParts: ["Start"], onInversion: "refuse" });
  assert.ok(folded.noop, folded.message);
  assert.match(folded.message!, /inverted/);
});

test("deformRbf on a flat mesh drops the linear term instead of failing", async () => {
  const flat = parseMdpa("Begin Nodes\n1 0 0 0\n2 1 0 0\n3 1 1 0\n4 0 1 0\nEnd Nodes\nBegin Elements Element2D3N\n1 0 1 2 3\n2 0 1 3 4\nEnd Elements\n");
  const out = await run(flat, { op: "deformRbf", controls: "0 0 0 0 0 0; 1 0 0 0 0 0; 1 1 0 0.2 0 0; 0 1 0 0 0 0" });
  assert.ok(!out.noop, out.message);
  close(xyz(out.model, 3)[0], 1.2, 1e-5);
  assert.equal(opRecordFromMessage({ op: "deformRbf" }), undefined);
  assert.equal(opRecordFromMessage({ op: "deformRbf", movedParts: "End 1 2" }), undefined);
});

// --- surface paths, critical points and FVM quality (roadmap item 113) -------

/** A unit square of n x n quads split into triangles, with a nodal field. */
function plate(n: number, f?: (x: number, y: number) => number): MdpaModel {
  const nodes: string[] = [];
  const cells: string[] = [];
  for (let j = 0; j <= n; j++) for (let i = 0; i <= n; i++) nodes.push(`${j * (n + 1) + i + 1} ${i / n} ${j / n} 0`);
  let e = 0;
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
    const a = j * (n + 1) + i + 1;
    cells.push(`${++e} 0 ${a} ${a + 1} ${a + n + 2}`, `${++e} 0 ${a} ${a + n + 2} ${a + n + 1}`);
  }
  const model = parseMdpa(`Begin Nodes\n${nodes.join("\n")}\nEnd Nodes\nBegin Elements Element2D3N\n${cells.join("\n")}\nEnd Elements\n`);
  if (!f) return model;
  return { ...model, fields: [{ kind: "Nodal", variable: "F", components: 1, ids: Int32Array.from(model.nodeIds), values: Float64Array.from(model.nodeIds, (_, i) => f(model.coords[3 * i], model.coords[3 * i + 1])) }] };
}

test("geodesicPath follows edges and faces and samples a field", async () => {
  const model = plate(4, (x) => x);
  const r = await geodesicPath(model, { from: 1, to: 25, variable: "F" });
  close(r.euclidean, Math.SQRT2, 1e-6);
  close(r.length, Math.SQRT2, 1e-6);
  assert.equal(r.nodeIds![0], 1);
  assert.equal(r.nodeIds![r.nodeIds!.length - 1], 25);
  close(r.distance[0], 0);
  assert.equal(r.values![r.values!.length - 1], 1);
  const corner = await geodesicPath(model, { from: 5, to: 21 });
  assert.ok(corner.length > corner.euclidean + 0.1, "the other diagonal has no edges to follow");
  const across = await geodesicPath(model, { from: 5, to: 21, method: "heat_trace" });
  assert.ok(across.length < corner.length, `${across.length} vs ${corner.length}`);
  await assert.rejects(geodesicPath(model, { from: 1, to: 99 }), /not on the surface/);
  await assert.rejects(geodesicPath(model, { from: 1, to: 1 }), /different/);
  // A solid is measured on its skin.
  const bar = await geodesicPath(tetBar(2), { from: 1, to: 9 });
  close(bar.length, 2, 1e-6);
});

test("criticalPoints finds the extrema and saddles of a field", async () => {
  const bowl = criticalPoints(plate(8, (x, y) => (x - 0.5) ** 2 + (y - 0.5) ** 2), { variable: "F" });
  assert.deepEqual(bowl.points.filter((p) => p.type === "minimum").map((p) => p.position.slice(0, 2)), [[0.5, 0.5]]);
  assert.equal(bowl.numSaddles, 0);
  const saddle = criticalPoints(plate(8, (x, y) => (x - 0.5) ** 2 - (y - 0.5) ** 2), { variable: "F" });
  assert.deepEqual(saddle.points.filter((p) => p.type === "saddle").map((p) => p.position.slice(0, 2)), [[0.5, 0.5]]);
  const flat = criticalPoints(plate(4, () => 3), { variable: "F" });
  assert.equal(flat.numMinima, 1);
  assert.equal(flat.numMaxima, 1);
  const linear = criticalPoints(tetBar(3), { variable: "T" });
  assert.equal(linear.numMinima, 1);
  assert.equal(linear.numMaxima, 1);
  assert.equal(linear.numSaddles, 0);
  assert.throws(() => criticalPoints(plate(2), { variable: "F" }), /No Nodal field/);
});

test("geodesicVoronoi labels regions and makes one part per seed", async () => {
  const out = await run(plate(8), { op: "geodesicVoronoi", seeds: "1 81" });
  assert.ok(!out.noop, out.message);
  const region = out.model.fields.find((f) => f.variable === "GEODESIC_REGION")!;
  assert.equal(region.values[0], 1);
  assert.equal(region.values[80], 2);
  const parts = out.model.subModelParts;
  assert.deepEqual(parts.map((p) => p.name), ["Voronoi_1", "Voronoi_2"]);
  assert.equal(parts[0].elementIds.length + parts[1].elementIds.length, 128);
  assert.ok((await run(plate(2), { op: "geodesicVoronoi", seeds: [1, 999] })).noop);
});

test("fvm quality writes elemental fields and is reported by mesh_quality", async () => {
  const bar = tetBar(3);
  const out = await run(bar, { op: "fvmQuality" });
  assert.ok(!out.noop, out.message);
  const f = out.model.fields.find((x) => x.variable === "FVM_NON_ORTHOGONALITY")!;
  assert.equal(f.ids.length, 18);
  assert.ok(f.values.every((v) => v >= 0 && v < 90));
  assert.ok((await run(plate(2), { op: "fvmQuality" })).noop);

  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "fvm-"));
  const file = path.join(dir, "bar.mdpa");
  fs.writeFileSync(file, writeMdpa(bar));
  const q = (await meshQuality({ path: file })) as { fvm: { numCells: number; skewness: { worst: unknown[] } } };
  assert.equal(q.fvm.numCells, 18);
  assert.ok(q.fvm.skewness.worst.length > 0);
  const geo = (await meshGeodesicPath({ path: file, from: 1, to: 9 })) as { length: number };
  assert.ok(geo.length >= 1);
  const crit = (await meshCriticalPoints({ path: file, variable: "T" })) as { numMinima: number };
  assert.equal(crit.numMinima, 1);
});

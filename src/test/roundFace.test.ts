import { test } from "node:test";
import assert from "node:assert/strict";
import { parseMdpa } from "../parser/mdpaParser";
import { roundFaceAt, roundFaceOfPart } from "../parser/roundFace";
import { cutSurfaceWithShape, unrollCut, type Vec3 } from "../parser/shapeCut";
import type { MdpaModel } from "../parser/types";

/** A block of hexahedra n1 x n2 x n3 whose nodes are placed by `at` (closed in the second direction when `ring`). */
function block(n: [number, number, number], ring: boolean, at: (i: number, j: number, k: number) => Vec3, extra = "", tets = false): MdpaModel {
  const nj = ring ? n[1] : n[1] + 1;
  const id = (i: number, j: number, k: number) => 1 + i + (j % nj) * (n[0] + 1) + k * (n[0] + 1) * nj;
  const nodes: string[] = [], cells: string[] = [], values: string[] = [];
  for (let k = 0; k <= n[2]; k++) for (let j = 0; j < nj; j++) for (let i = 0; i <= n[0]; i++) {
    const p = at(i, j, k);
    nodes[id(i, j, k) - 1] = `${id(i, j, k)} ${p.join(" ")}`;
    values[id(i, j, k) - 1] = `${id(i, j, k)} 0 ${2 * p[0] - 3 * p[1] + 5 * p[2] + 1}`;
  }
  for (let k = 0; k < n[2]; k++) for (let j = 0; j < n[1]; j++) for (let i = 0; i < n[0]; i++) {
    const c = [id(i, j, k), id(i + 1, j, k), id(i + 1, j + 1, k), id(i, j + 1, k), id(i, j, k + 1), id(i + 1, j, k + 1), id(i + 1, j + 1, k + 1), id(i, j + 1, k + 1)];
    const parts = tets ? [[0, 1, 2, 6], [0, 2, 3, 6], [0, 3, 7, 6], [0, 7, 4, 6], [0, 4, 5, 6], [0, 5, 1, 6]].map((t) => t.map((v) => c[v])) : [c];
    for (const p of parts) cells.push(`${cells.length + 1} 0 ${p.join(" ")}`);
  }
  return parseMdpa(
    `Begin Nodes\n${nodes.join("\n")}\nEnd Nodes\nBegin Elements ${tets ? "Element3D4N" : "Element3D8N"}\n${cells.join("\n")}\nEnd Elements\n` +
    `Begin NodalData LIN\n${values.join("\n")}\nEnd NodalData\n${extra}`
  );
}

// A tube of inner radius 2 and outer radius 3, tilted and moved away from the origin.
const AXIS: Vec3 = [2 / 3, 1 / 3, 2 / 3], U: Vec3 = [1 / Math.SQRT2, 0, -1 / Math.SQRT2];
const V: Vec3 = [AXIS[1] * U[2] - AXIS[2] * U[1], AXIS[2] * U[0] - AXIS[0] * U[2], AXIS[0] * U[1] - AXIS[1] * U[0]];
const place = (r: number, a: number, z: number): Vec3 => [0, 1, 2].map((k) => [10, -4, 7][k] + r * (Math.cos(a) * U[k] + Math.sin(a) * V[k]) + z * AXIS[k]) as Vec3;
const tube = (tets: boolean, extra = "") => block([2, 32, 3], true, (i, j, k) => place(2 + i / 2, (2 * Math.PI * j) / 32, k), extra, tets);

for (const tets of [false, true]) {
  test(`a click in a tilted hole finds its axis and radius (${tets ? "tetrahedra" : "hexahedra"})`, () => {
    const model = tube(tets);
    const inner = roundFaceAt(model, place(1.99, 0.1, 1.5));
    assert.equal(inner.shape.kind, "cylinder");
    if (inner.shape.kind !== "cylinder") return;
    assert.ok(Math.abs(inner.shape.radius - 2) < 1e-5, `radius ${inner.shape.radius}`);
    assert.ok(Math.abs(Math.abs(inner.shape.axis.reduce((s, v, k) => s + v * AXIS[k], 0)) - 1) < 1e-9);
    assert.equal(inner.hole, true, "the material is outside a hole");
    assert.equal(inner.faces, 32 * 3 * (tets ? 2 : 1), "the whole hole and nothing else");
    const outer = roundFaceAt(model, place(3, 2, 1.5));
    assert.equal(outer.hole, false);
    assert.ok(outer.shape.kind === "cylinder" && Math.abs(outer.shape.radius - 3) < 1e-5);
    assert.throws(() => roundFaceAt(model, place(2.5, 0, 0)), /flat/);
  });
}

test("a fillet does not spread into the flat faces it joins smoothly", () => {
  // Quarter fillet of radius 1 between two flat runs, extruded along z.
  const profile: [number, number][] = [];
  for (let i = 0; i <= 6; i++) profile.push([-1, 4 - i * 0.5]);
  for (let i = 1; i <= 10; i++) { const a = Math.PI + (i / 10) * (Math.PI / 2); profile.push([Math.cos(a), 1 + Math.sin(a)]); }
  for (let i = 1; i <= 6; i++) profile.push([i * 0.5, 0]);
  const model = block([profile.length - 1, 1, 4], false, (i, j, k) => {
    const [x, y] = profile[i];
    const n = i <= 6 ? [-1, 0] : i >= 16 ? [0, -1] : [x, y - 1];
    return [x + j * n[0], y + j * n[1], k];
  });
  const r = roundFaceAt(model, [Math.cos(1.25 * Math.PI), 1 + Math.sin(1.25 * Math.PI), 2]);
  assert.ok(r.shape.kind === "cylinder" && Math.abs(r.shape.radius - 1) < 1e-5);
  assert.deepEqual(r.shape.kind === "cylinder" && r.shape.axis, [0, 0, 1]);
  assert.equal(r.faces, 10 * 4);
  assert.throws(() => roundFaceAt(model, [-1, 3.9, 2]), /flat|neither/);
});

test("a ball is a sphere, not a cylinder, and a cone is neither", () => {
  const shell = block([1, 40, 20], true, (i, j, k) => {
    const [r, a, b] = [1 + i, (2 * Math.PI * j) / 40, 0.6 + (k / 20) * 1.9];
    return [r * Math.sin(b) * Math.cos(a), r * Math.sin(b) * Math.sin(a), 3 + r * Math.cos(b)];
  });
  const s = roundFaceAt(shell, [2, 0, 3]);
  assert.ok(s.shape.kind === "sphere" && Math.abs(s.shape.radius - 2) < 1e-5 && Math.abs(s.shape.center[2] - 3) < 1e-5);
  assert.equal(s.faces, 40 * 20);
  const cone = block([1, 40, 10], true, (i, j, k) => {
    const [r, a] = [2 + i - k * 0.1, (2 * Math.PI * j) / 40];
    return [r * Math.cos(a), r * Math.sin(a), k * 0.5];
  });
  assert.throws(() => roundFaceAt(cone, [2.5, 0, 2.5]), /neither a cylinder nor a sphere/);
});

test("a SubModelPart on a hole gives the same cylinder, and a flat one is refused", () => {
  const n = 3, nj = 32;
  const inner: number[] = [], cap: number[] = [];
  for (let k = 0; k <= 3; k++) for (let j = 0; j < nj; j++) for (let i = 0; i < n; i++) {
    const id = 1 + i + j * n + k * n * nj;
    if (i === 0) inner.push(id);
    if (k === 0) cap.push(id);
  }
  const part = (name: string, ids: number[]) => `Begin SubModelPart ${name}\nBegin SubModelPartNodes\n${ids.join("\n")}\nEnd SubModelPartNodes\nEnd SubModelPart\n`;
  const model = tube(false, part("Hole", inner) + part("Cap", cap));
  const r = roundFaceOfPart(model, "Hole");
  assert.ok(Math.abs(r.shape.radius - 2) < 1e-5 && r.hole);
  assert.throws(() => roundFaceOfPart(model, "Cap"), /neither/);
  assert.throws(() => roundFaceOfPart(model, "Nope"), /not found/);
});

test("the cut around a picked hole lies on its cylinder, keeps a linear field exact and unrolls without a seam", () => {
  const model = tube(true);
  const hole = roundFaceAt(model, place(2, 0.1, 1.5)).shape;
  assert.ok(hole.kind === "cylinder");
  if (hole.kind !== "cylinder") return;
  const shape = { ...hole, radius: 2.25 };
  const cut = cutSurfaceWithShape(model, shape);
  const exact = 2 * Math.PI * 2.25 * 3;
  assert.ok(Math.abs(cut.area - exact) / exact < 0.02, `area ${cut.area} against ${exact}`);
  const field = model.fields.find((f) => f.variable === "LIN")!;
  const value = new Map(Array.from(field.ids).map((id, i) => [id, field.values[i]]));
  for (let i = 0; i < cut.points.length / 3; i++) {
    const p = [0, 1, 2].map((k) => cut.points[i * 3 + k]);
    const d = p.map((v, k) => v - shape.origin[k]), z = d.reduce((s, v, k) => s + v * shape.axis[k], 0);
    assert.ok(Math.abs(Math.hypot(...d.map((v, k) => v - z * shape.axis[k])) - 2.25) < 1e-5, "every point is on the cylinder");
    const [a, b] = [value.get(cut.edgeNodeA[i])!, value.get(cut.edgeNodeB[i])!];
    assert.ok(Math.abs(a + cut.edgeT[i] * (b - a) - (2 * p[0] - 3 * p[1] + 5 * p[2] + 1)) < 1e-4);
  }
  const flat = unrollCut(cut, shape);
  assert.ok(Math.abs(flat.lengthRange[1] - flat.lengthRange[0] - 3) < 1e-4);
  let area = 0;
  for (let t = 0; t < cut.polyCount; t++) {
    const [a0, a1, a2] = flat.angles.subarray(t * 3, t * 3 + 3), [l0, l1, l2] = flat.lengths.subarray(t * 3, t * 3 + 3);
    assert.ok(Math.max(a0, a1, a2) - Math.min(a0, a1, a2) < 30, "no triangle is stretched across the plot");
    area += Math.abs((a1 - a0) * (l2 - l0) - (a2 - a0) * (l1 - l0)) / 2;
  }
  assert.ok(Math.abs(area - 360 * 3) < 1, `the unrolled triangles cover the whole plot once: ${area}`);
});

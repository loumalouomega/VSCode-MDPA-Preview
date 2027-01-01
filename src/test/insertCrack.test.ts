import test from "node:test";
import assert from "node:assert/strict";
import { parseMdpa } from "../parser/mdpaParser";
import type { MdpaModel } from "../parser/types";
import { describeCrack, insertCrack, type CrackParams } from "../parser/insertCrack";

/** The cube [-1, 1]³ in 6n³ tetrahedra, two halves by x as parts, its x = -1 face as conditions and as a part of nodes. */
function cube(n: number, shift = 0): MdpaModel {
  const id = (i: number, j: number, k: number): number => 1 + i + (n + 1) * (j + (n + 1) * k);
  const at = (i: number): number => (2 * i) / n - 1;
  const nodes: string[] = [], temps: string[] = [], tets: string[] = [], halves: number[][] = [[], []], tris: string[] = [], held: number[] = [], thick: string[] = [];
  for (let k = 0; k <= n; k++) for (let j = 0; j <= n; j++) for (let i = 0; i <= n; i++) {
    const inner = i > 0 && i < n && j > 0 && j < n && k > 0 && k < n && 2 * i !== n;
    const p = [at(i), at(j), at(k)].map((v, c) => v + (inner ? shift * Math.sin(12.9 * i + 78.2 * j + 37.7 * k + c) : 0));
    nodes.push(`${id(i, j, k)} ${p.join(" ")}`);
    temps.push(`${id(i, j, k)} 0 ${p[0] + 2 * p[1] - p[2]}`);
    if (i === 0) held.push(id(i, j, k));
  }
  for (let k = 0; k < n; k++) for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) for (const [p, odd] of [[[0, 1, 2], 0], [[0, 2, 1], 1], [[1, 0, 2], 1], [[1, 2, 0], 0], [[2, 0, 1], 0], [[2, 1, 0], 1]] as [number[], number][]) {
    const c: [number, number, number] = [i, j, k], t = [id(...c)];
    for (const a of p) { c[a]++; t.push(id(...c)); }
    if (odd) [t[1], t[2]] = [t[2], t[1]];
    tets.push(`${tets.length + 1} 1 ${t.join(" ")}`);
    halves[2 * i < n ? 0 : 1].push(tets.length);
    thick.push(`${tets.length} ${2 * i < n ? 1 : 2}`);
  }
  for (let k = 0; k < n; k++) for (let j = 0; j < n; j++) {
    const [a, b, c, d] = [id(0, j, k), id(0, j + 1, k), id(0, j + 1, k + 1), id(0, j, k + 1)];
    tris.push(`${tris.length + 1} 1 ${a} ${c} ${b}`, `${tris.length + 2} 1 ${a} ${d} ${c}`);
  }
  const part = (name: string, lists: Record<string, (number | string)[]>): string => `Begin SubModelPart ${name}\n${Object.entries(lists).map(([w, l]) => `Begin SubModelPart${w}\n${l.join("\n")}\nEnd SubModelPart${w}`).join("\n")}\nEnd SubModelPart`;
  const all = (list: number[]): number[] => [...new Set(list.flatMap((e) => tets[e - 1].split(" ").slice(2).map(Number)))];
  return parseMdpa(`Begin Properties 1\nEnd Properties\nBegin Nodes\n${nodes.join("\n")}\nEnd Nodes\nBegin Elements SmallDisplacementElement3D4N\n${tets.join("\n")}\nEnd Elements\nBegin Conditions SurfaceLoadCondition3D3N\n${tris.join("\n")}\nEnd Conditions\nBegin NodalData TEMPERATURE\n${temps.join("\n")}\nEnd NodalData\nBegin ElementalData THICKNESS\n${thick.join("\n")}\nEnd ElementalData\n${part("Left", { Nodes: all(halves[0]), Elements: halves[0] })}\n${part("Right", { Nodes: all(halves[1]), Elements: halves[1] })}\n${part("Load", { Nodes: held, Conditions: tris.map((_, i) => i + 1) })}\n${part("Held", { Nodes: held })}\n`);
}

function survey(m: MdpaModel) {
  const at = new Map<number, number[]>();
  for (let i = 0; i < m.nodeCount; i++) at.set(m.nodeIds[i], [m.coords[3 * i], m.coords[3 * i + 1], m.coords[3 * i + 2]]);
  const faces = new Map<string, number>(), volumes = new Map<number, number>();
  for (const b of m.blocks) if (b.kind === "Elements") for (let c = 0; c < b.count; c++) {
    const t = Array.from(b.connectivity.subarray(4 * c, 4 * c + 4)), [p, q, r, s] = t.map((n) => at.get(n)!);
    const [u, v, w] = [q, r, s].map((x) => x.map((y, k) => y - p[k]));
    volumes.set(b.entityIds[c], (u[0] * (v[1] * w[2] - v[2] * w[1]) - u[1] * (v[0] * w[2] - v[2] * w[0]) + u[2] * (v[0] * w[1] - v[1] * w[0])) / 6);
    for (let k = 0; k < 4; k++) { const key = t.filter((_, i) => i !== k).sort((x, y) => x - y).join("_"); faces.set(key, (faces.get(key) ?? 0) + 1); }
  }
  const total = (ids: Iterable<number>): number => { let v = 0; for (const id of ids) v += volumes.get(id)!; return v; };
  return { at, faces, volumes, total };
}

/** What every inserted crack must satisfy. */
function check(before: MdpaModel, params: CrackParams): ReturnType<typeof insertCrack> {
  const r = insertCrack(before, params), m = r.model, s = survey(m);
  assert.ok(Math.abs(s.total(s.volumes.keys()) - 8) < 1e-4, "the volume is unchanged");
  assert.ok([...s.volumes.values()].every((v) => v > 0), "no element turned over");
  assert.ok([...s.faces.values()].every((n) => n <= 2));
  const crack = m.subModelParts.find((p) => p.path === r.part)!;
  const [upper, lower, front] = crack.children;
  // Open faces are the cube's own six sides and the two sides of the crack, nothing else: the mesh conforms.
  const conditions = m.blocks[m.blocks.length - 1];
  const crackFaces = new Set<string>();
  for (let c = 0; c < conditions.count; c++) crackFaces.add(Array.from(conditions.connectivity.subarray(3 * c, 3 * c + 3)).sort((x, y) => x - y).join("_"));
  for (const [key, n] of s.faces) if (n === 1 && !crackFaces.has(key)) {
    const p = key.split("_").map((x) => s.at.get(Number(x))!);
    assert.ok([0, 1, 2].some((k) => p.every((q) => Math.abs(Math.abs(q[k]) - 1) < 1e-6)), "an open face inside the cube");
  }
  for (const key of crackFaces) assert.equal(s.faces.get(key), 1, "each crack face belongs to one element");
  // Front nodes are single; every other node of the crack is double.
  const tips = new Set(front.nodeIds);
  const place = (n: number): string => s.at.get(n)!.join(" ");
  const twins = new Map([...lower.nodeIds].map((n) => [place(n), n]));
  assert.equal(upper.nodeIds.length, lower.nodeIds.length);
  for (const n of upper.nodeIds) assert.equal(twins.get(place(n)) === n, tips.has(n));
  assert.equal(r.doubled, upper.nodeIds.length - tips.size);
  assert.equal(new Set(m.nodeIds).size, m.nodeCount);
  for (const b of m.blocks) assert.equal(new Set(b.entityIds).size, b.count);
  assert.ok(r.quality.after > 0.1, `quality ${r.quality.after}`);
  return r;
}

for (const shift of [0, 0.04]) test(`a circle inside the part has a closed front (${shift ? "irregular" : "regular"} mesh)`, () => {
  const r = check(cube(6, shift), { shape: "ellipse", center: [0, 0, 0.05], normal: [0, 0, 1], a: 0.3 });
  assert.equal(r.closed, true);
  assert.ok(Math.abs(r.area - Math.PI * 0.09) < 0.005);
  const s = survey(r.model);
  for (const n of r.model.subModelParts.slice(-1)[0].children[2].nodeIds) {
    const [x, y, z] = s.at.get(n)!;
    assert.ok(Math.abs(Math.hypot(x, y) - 0.3) < 1e-5 && Math.abs(z - 0.05) < 1e-6, "the front lies on the circle");
  }
});

test("parts keep their volume, conditions and fields across a crack that crosses them", () => {
  const before = cube(6);
  const r = check(before, { shape: "ellipse", center: [-1, 0, 0.05], normal: [0, 0, 1], a: 1.3, b: 0.4, size: 0.1 });
  assert.equal(r.closed, false);
  const { model } = r, s = survey(model);
  const [left, right, load, held] = model.subModelParts;
  for (const half of [left, right]) {
    assert.ok(Math.abs(s.total(half.elementIds) - 4) < 1e-4, `${half.name} keeps its volume`);
    const nodes = new Set(half.nodeIds), used = new Set<number>(), own = new Set(half.elementIds);
    for (const b of model.blocks) if (b.kind === "Elements") for (let c = 0; c < b.count; c++) if (own.has(b.entityIds[c])) for (let k = 0; k < 4; k++) used.add(b.connectivity[4 * c + k]);
    assert.deepEqual([...nodes].sort((a, b) => a - b), [...used].sort((a, b) => a - b), `${half.name} holds the nodes of its elements`);
  }
  // The loaded face is still tiled by its conditions, and the part of nodes covers it.
  const loads = model.blocks.find((b) => b.name === "SurfaceLoadCondition3D3N")!;
  let area = 0;
  for (let c = 0; c < loads.count; c++) {
    const t = Array.from(loads.connectivity.subarray(3 * c, 3 * c + 3)), [p, q, w] = t.map((n) => s.at.get(n)!);
    area += Math.abs((q[1] - p[1]) * (w[2] - p[2]) - (q[2] - p[2]) * (w[1] - p[1])) / 2;
    assert.equal(s.faces.get([...t].sort((a, b) => a - b).join("_")), 1, "each condition is the face of one element");
    assert.ok(t.every((n) => new Set(held.nodeIds).has(n)));
  }
  assert.ok(Math.abs(area - 4) < 1e-5);
  assert.equal(load.conditionIds.length, loads.count);
  assert.ok([...held.nodeIds].every((n) => Math.abs(s.at.get(n)![0] + 1) < 1e-6));
  const thick = model.fields.find((f) => f.variable === "THICKNESS")!, isLeft = new Set(left.elementIds);
  assert.equal(thick.ids.length, s.volumes.size);
  thick.ids.forEach((id, i) => assert.equal(thick.values[i], isLeft.has(id) ? 1 : 2));
});

test("a linear nodal field stays linear, also at nodes that were moved", () => {
  const { model } = insertCrack(cube(6), { shape: "ellipse", center: [0, 0, 0.05], normal: [0, 0, 1], a: 0.3 });
  const f = model.fields.find((x) => x.variable === "TEMPERATURE")!, s = survey(model);
  assert.equal(f.ids.length, model.nodeCount);
  const value = new Map([...f.ids].map((id, i) => [id, f.values[i]]));
  let worst = 0;
  for (const [id, [x, y, z]] of s.at) worst = Math.max(worst, Math.abs(value.get(id)! - (x + 2 * y - z)));
  assert.ok(worst < 1e-3, `off by ${worst}`);
});

test("an edge crack and a rectangle", () => {
  const edge = check(cube(6), { shape: "straight", center: [-0.4, 0, 0.05], normal: [0, 0, 1], direction: [1, 0, 0], size: 0.12 });
  assert.ok(Math.abs(edge.area - 1.2) < 1e-4);
  assert.ok(Math.abs(edge.frontLength - 2) < 1e-4);
  const box = check(cube(6), { shape: "rectangle", center: [0, 0, 0.05], normal: [0, 0, 1], a: 0.4, b: 0.25, name: "Flaw" });
  assert.equal(box.part, "Flaw");
  assert.ok(Math.abs(box.area - 0.4) < 1e-3, "square corners");
  assert.match(describeCrack(box), /area 0\.4 as "Flaw", with a closed front/);
});

test("cracks that cannot be made are refused in plain words", () => {
  const m = cube(4), plane = { normal: [0, 0, 1] as [number, number, number] };
  const refuse = (p: Partial<CrackParams>, why: RegExp): void => assert.throws(() => insertCrack(m, { shape: "ellipse", center: [0, 0, 0.05], ...plane, a: 0.3, ...p }), why);
  refuse({ center: [0, 0, 3] }, /does not reach the part/);
  refuse({ center: [0, 0, 1] }, /lies on the part's surface/);
  refuse({ a: 3 }, /all the way through/);
  refuse({ shape: "rectangle", b: 3 }, /more than two places/);
  refuse({ size: 0.2 }, /too large for a crack this small/);
  refuse({ direction: [0, 0, 2] }, /lie in its plane/);
  refuse({ shape: "straight" }, /needs a direction/);
  const hex = parseMdpa("Begin Nodes\n1 0 0 0\n2 1 0 0\n3 1 1 0\n4 0 1 0\n5 0 0 1\n6 1 0 1\n7 1 1 1\n8 0 1 1\nEnd Nodes\nBegin Elements Element3D8N\n1 0 1 2 3 4 5 6 7 8\nEnd Elements\n");
  assert.throws(() => insertCrack(hex, { shape: "ellipse", center: [0.5, 0.5, 0.5], ...plane, a: 0.2 }), /Simplexify/);
});

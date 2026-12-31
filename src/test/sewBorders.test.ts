import test from "node:test";
import assert from "node:assert/strict";
import { parseMdpa } from "../parser/mdpaParser";
import type { MdpaModel } from "../parser/types";
import { describeSewing, findBorderPairs, sewBorders } from "../parser/sewBorders";

type P = [number, number, number];

interface Patch { nx: number; ny: number; at: (u: number, v: number) => P; quads?: boolean; name: string }

/** Grids of shells, each with its own nodes, an ELEMENTAL value per patch and a SubModelPart; line conditions on the v=0 and v=1 sides. */
function shells(patches: Patch[]): MdpaModel {
  const nodes: string[] = [], tris: string[] = [], quads: string[] = [], lines: string[] = [], values: string[] = [], parts: string[] = [], temps: string[] = [];
  let nid = 0, eid = 0;
  patches.forEach((p, w) => {
    const first = nid + 1, start = eid + 1, line = lines.length + 1;
    for (let j = 0; j <= p.ny; j++) for (let i = 0; i <= p.nx; i++) { const q = p.at(i / p.nx, j / p.ny); nodes.push(`${++nid} ${q.join(" ")}`); temps.push(`${nid} 0 ${q[0]}`); }
    const id = (i: number, j: number): number => first + j * (p.nx + 1) + i;
    for (let j = 0; j < p.ny; j++) for (let i = 0; i < p.nx; i++) {
      const c = [id(i, j), id(i + 1, j), id(i + 1, j + 1), id(i, j + 1)];
      if (p.quads) quads.push(`${++eid} 1 ${c.join(" ")}`);
      else tris.push(`${++eid} 1 ${c[0]} ${c[1]} ${c[2]}`, `${++eid} 1 ${c[0]} ${c[2]} ${c[3]}`);
    }
    for (const j of [0, p.ny]) for (let i = 0; i < p.nx; i++) lines.push(`${lines.length + 1} 1 ${id(i, j)} ${id(i + 1, j)}`);
    for (let e = start; e <= eid; e++) values.push(`${e} ${w + 1}`);
    const range = (a: number, b: number): string => Array.from({ length: b - a + 1 }, (_, k) => a + k).join("\n");
    parts.push(`Begin SubModelPart ${p.name}\nBegin SubModelPartNodes\n${range(first, nid)}\nEnd SubModelPartNodes\nBegin SubModelPartElements\n${range(start, eid)}\nEnd SubModelPartElements\nBegin SubModelPartConditions\n${range(line, lines.length)}\nEnd SubModelPartConditions\nEnd SubModelPart`);
  });
  const block = (name: string, l: string[]): string => (l.length ? `Begin Elements ${name}\n${l.join("\n")}\nEnd Elements\n` : "");
  return parseMdpa(`Begin Properties 1\nEnd Properties\nBegin Nodes\n${nodes.join("\n")}\nEnd Nodes\n${block("ShellThinElement3D3N", tris)}${block("ShellThinElement3D4N", quads)}Begin Conditions LineLoadCondition3D2N\n${lines.join("\n")}\nEnd Conditions\nBegin NodalData TEMPERATURE\n${temps.join("\n")}\nEnd NodalData\nBegin ElementalData THICKNESS\n${values.join("\n")}\nEnd ElementalData\n${parts.join("\n")}\n`);
}

function survey(m: MdpaModel) {
  const at = new Map<number, P>();
  for (let i = 0; i < m.nodeCount; i++) at.set(m.nodeIds[i], [m.coords[3 * i], m.coords[3 * i + 1], m.coords[3 * i + 2]]);
  const edges = new Map<string, number[]>();
  let area = 0, worst = 1;
  for (const b of m.blocks) if (b.stride >= 3) for (let c = 0; c < b.count; c++) {
    const f = Array.from(b.connectivity.subarray(c * b.stride, (c + 1) * b.stride));
    const p = f.map((n) => at.get(n)!);
    let cell = 0;
    for (let k = 1; k + 1 < p.length; k++) {
      const [u, v] = [p[k], p[k + 1]].map((q) => q.map((x, i) => x - p[0][i]));
      const a = Math.hypot(u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]) / 2;
      cell += a;
    }
    area += cell;
    worst = Math.min(worst, cell);
    f.forEach((n, k) => { const o = f[(k + 1) % f.length], key = n < o ? `${n}_${o}` : `${o}_${n}`; edges.set(key, [...(edges.get(key) ?? []), b.entityIds[c]]); });
  }
  const on = (test: (p: P) => boolean, faces: number): number =>
    [...edges].filter(([k, l]) => l.length === faces && k.split("_").every((n) => test(at.get(Number(n))!))).length;
  return { area, worst, edges, on, at, most: Math.max(...[...edges.values()].map((l) => l.length)) };
}

const flat = (y0: number, y1: number, x0 = 0, x1 = 1) => (u: number, v: number): P => [x0 + u * (x1 - x0), y0 + v * (y1 - y0), 0];
const strips = (gap = 0, quads = false): MdpaModel => shells([
  { nx: 4, ny: 2, at: flat(-1, 0), quads, name: "Lower" },
  { nx: 6, ny: 3, at: flat(gap, 1 + gap), quads, name: "Upper" },
]);

for (const quads of [false, true]) {
  test(`strips with four and six edges share eight (${quads ? "quadrilaterals" : "triangles"})`, () => {
    const model = strips(0, quads);
    const before = survey(model);
    const r = sewBorders(model);
    const s = survey(r.model);
    assert.equal(r.joined, 1);
    assert.equal(r.sharedEdges, 8);
    assert.equal(s.on((p) => p[1] === 0, 2), 8, "eight edges with two faces");
    assert.equal(s.on((p) => p[1] === 0, 1), 0, "none open");
    assert.ok(Math.abs(s.area - before.area) < 1e-6);
    assert.ok(s.worst > 1e-3, "no slivers");
    assert.equal(s.most, 2);
    assert.equal(r.merged, 3, "both ends and the middle");
    const ids = r.model.blocks.filter((b) => b.kind === "Elements").flatMap((b) => [...b.entityIds]);
    assert.equal(new Set(ids).size, ids.length);
  });
}

test("parts, conditions and fields follow the split cells", () => {
  const { model } = sewBorders(strips());
  const elements = model.blocks.filter((b) => b.kind === "Elements").flatMap((b) => [...b.entityIds]);
  const field = model.fields.find((f) => f.variable === "THICKNESS")!;
  assert.deepEqual([...field.ids].sort((a, b) => a - b), elements.sort((a, b) => a - b));
  const known = new Set(model.nodeIds);
  let members = 0;
  model.subModelParts.forEach((p, w) => {
    members += p.elementIds.length;
    const nodes = new Set(p.nodeIds);
    for (const n of nodes) assert.ok(known.has(n));
    for (const b of model.blocks) for (let c = 0; c < b.count; c++) {
      if (!(b.kind === "Elements" ? p.elementIds : p.conditionIds).includes(b.entityIds[c])) continue;
      for (let k = 0; k < b.stride; k++) assert.ok(nodes.has(b.connectivity[c * b.stride + k]), `${p.name} holds the nodes of its cells`);
    }
    for (const id of p.elementIds) assert.equal(field.values[field.ids.indexOf(id)], w + 1);
  });
  assert.equal(members, elements.length);
  const lines = model.blocks.find((b) => b.kind === "Conditions")!;
  assert.equal(lines.count, 4 + 8 + 8 + 6, "the loads on the seam are split too");
  const temperature = model.fields.find((f) => f.variable === "TEMPERATURE")!;
  assert.equal(temperature.ids.length, model.nodeCount);
});

for (const [fixed, y] of [["first", 0], ["second", 0.02], ["middle", 0.01]] as const) {
  test(`a gap closes onto the chosen side (${fixed})`, () => {
    const model = strips(0.02);
    assert.equal(sewBorders(model, { tolerance: 0.01 }).joined, 0);
    const r = sewBorders(model, { tolerance: 0.03, fixed });
    const s = survey(r.model);
    assert.equal(r.sharedEdges, 8);
    assert.equal(s.on((p) => Math.abs(p[1] - y) < 1e-6, 2), 8);
    assert.ok(Math.abs(r.maxMove - (fixed === "middle" ? 0.01 : 0.02)) < 1e-6);
  });
}

test("borders farther apart are listed and left alone", () => {
  const model = strips(0.2);
  const found = findBorderPairs(model, 0.05);
  assert.equal(found.pairs.length, 0);
  assert.equal(found.apart.length, 2);
  const r = sewBorders(model, { tolerance: 0.05 });
  assert.equal(r.model, model);
  assert.match(describeSewing(r), /No open borders lie within 0\.05 .*2 open border\(s\) left alone; the nearest gap is 0\.2/);
});

test("pairs can be picked", () => {
  const model = shells([
    { nx: 4, ny: 2, at: flat(-1, 0), name: "A" },
    { nx: 6, ny: 2, at: flat(0, 1), name: "B" },
    { nx: 5, ny: 2, at: flat(1, 2), name: "C" },
  ]);
  assert.deepEqual(findBorderPairs(model).pairs.map((p) => p.id), [1, 2]);
  const one = sewBorders(model, { pairs: [2] });
  assert.equal(one.joined, 1);
  assert.equal(one.sharedEdges, 10);
  const s = survey(one.model);
  assert.equal(s.on((p) => p[1] === 0, 2), 0);
  assert.equal(s.on((p) => p[1] === 1, 2), 10);
  const all = sewBorders(model);
  assert.equal(all.joined, 2);
  assert.equal(survey(all.model).on((p) => p[1] === 0 || p[1] === 1, 1), 0);
});

test("a shorter border joins part of a longer one", () => {
  const r = sewBorders(shells([{ nx: 4, ny: 1, at: flat(-1, 0), name: "A" }, { nx: 3, ny: 1, at: flat(0, 1, 0.3, 0.6), name: "B" }]));
  const s = survey(r.model);
  assert.equal(s.on((p) => p[1] === 0 && p[0] > 0.29 && p[0] < 0.61, 2), 3, "0.3, 0.4, 0.5 and 0.6; both have a node at 0.5");
  assert.equal(s.on((p) => p[1] === 0 && p[0] > 0.29 && p[0] < 0.61, 1), 0);
  assert.equal(s.on((p) => p[1] === 0, 1), 4, "the rest stays open");
});

test("a folded corner and a curved seam join", () => {
  const fold = sewBorders(shells([{ nx: 4, ny: 2, at: flat(-1, 0), name: "A" }, { nx: 7, ny: 2, at: (u, v) => [u, 0, v], name: "B" }]));
  assert.equal(survey(fold.model).on((p) => p[1] === 0 && p[2] === 0, 1), 0);
  // Two rings of a cylinder, 24 and 31 nodes around: chords differ by up to 0.009.
  const tube = (z0: number) => (u: number, v: number): P => [Math.cos(u * Math.PI), Math.sin(u * Math.PI), z0 + v];
  const r = sewBorders(shells([{ nx: 12, ny: 4, at: tube(0), name: "A" }, { nx: 17, ny: 5, at: tube(1), name: "B" }]), { tolerance: 0.02, fixed: "middle" });
  const s = survey(r.model);
  assert.equal(r.refused.length, 0);
  assert.equal(s.on((p) => Math.abs(p[2] - 1) < 1e-6, 1), 0);
  assert.equal(r.sharedEdges, 26, "12 + 17 - 1, less two pairs of nodes within a tenth of an edge");
});

test("a slit in one shell closes up to its tip", () => {
  // One sheet cut along y=0 for x<0.5: the lips are parts of the same border.
  const model = shells([{ nx: 8, ny: 4, at: flat(-1, 0), name: "A" }, { nx: 8, ny: 4, at: flat(0, 1), name: "B" }]);
  const half = sewBorders(shells([{ nx: 4, ny: 4, at: flat(-1, 0, 0.5, 1), name: "A" }, { nx: 6, ny: 4, at: flat(0, 1, 0.5, 1), name: "B" }]));
  assert.equal(half.joined, 1);
  assert.equal(sewBorders(model).merged, 9);
  // Join the right half only, by narrowing the upper sheet's lower edge there.
  const lifted = shells([{ nx: 8, ny: 4, at: flat(-1, 0), name: "A" }, { nx: 12, ny: 4, at: (u, v) => [u, v + (1 - v) * 0.02 * Math.max(0, 1 - 2 * u), 0], name: "B" }]);
  const first = sewBorders(lifted, { tolerance: 1e-4 });
  assert.equal(first.joined, 1);
  const slit = findBorderPairs(first.model, 0.03);
  assert.equal(slit.pairs.length, 1, "one border, facing itself");
  const closed = sewBorders(first.model, { tolerance: 0.03 });
  assert.equal(survey(closed.model).on((p) => Math.abs(p[1]) < 0.015, 1), 0);
});

test("solids, curved cells and folds are refused in plain words", () => {
  const hex = parseMdpa("Begin Nodes\n1 0 0 0\n2 1 0 0\n3 1 1 0\n4 0 1 0\n5 0 0 1\n6 1 0 1\n7 1 1 1\n8 0 1 1\nEnd Nodes\nBegin Elements Element3D8N\n1 0 1 2 3 4 5 6 7 8\nEnd Elements\n");
  assert.throws(() => sewBorders(hex), /surface meshes.*mesh tying/);
  // The sheets overlap by more than the thin one's single row: moving its border would turn that row over.
  const thin = shells([{ nx: 4, ny: 1, at: flat(-0.01, 0), name: "A" }, { nx: 6, ny: 1, at: flat(-0.02, 1), name: "B" }]);
  assert.throws(() => sewBorders(thin, { tolerance: 0.025, fixed: "second" }), /flatten or turn over/);
});

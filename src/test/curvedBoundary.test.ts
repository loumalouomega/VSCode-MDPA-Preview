import test from "node:test";
import assert from "node:assert/strict";
import type { EntityBlock, MdpaModel, SubModelPart } from "../parser/types";
import { VtkCellType } from "../parser/geometryMap";
import { applyOp, applyOpAsync, opRecordFromMessage } from "../parser/operations";
import { findRounding, followSurfaces } from "../parser/curvedBoundary";
import { refineModelTs } from "../parser/refineMesh";
import { refineModel } from "../parser/refineMeshHost";

import type { RoundOption } from "../parser/curvedBoundary";

type P = [number, number, number];

function mesh(points: P[], cells: number[][], type: number, name: string): MdpaModel {
  const n = cells[0].length;
  const block: EntityBlock = {
    kind: "Elements", name, vtkCellType: type, count: cells.length, stride: n,
    entityIds: Int32Array.from(cells, (_, i) => i + 1),
    propertyIds: new Int32Array(cells.length).fill(1),
    connectivity: Int32Array.from(cells.flat(), (v) => v + 1),
  };
  const lo = [0, 1, 2].map((k) => Math.min(...points.map((p) => p[k]))) as P, hi = [0, 1, 2].map((k) => Math.max(...points.map((p) => p[k]))) as P;
  return {
    nodeCount: points.length, nodeIds: Int32Array.from(points, (_, i) => i + 1), coords: Float32Array.from(points.flat()),
    blocks: [block], subModelParts: [], fields: [], diagnostics: [], bounds: { min: lo, max: hi },
  } as unknown as MdpaModel;
}

const ring = (sides: number, r: number, z: number, turn = 0): P[] =>
  Array.from({ length: sides }, (_, i) => { const a = turn + (2 * Math.PI * i) / sides; return [r * Math.cos(a), r * Math.sin(a), z]; });

/** A solid cylinder of wedges around its axis. `top` gives the height of a point of the upper end. */
function cylinder(sides: number, top: (p: P) => number = () => 1, layers = 1): MdpaModel {
  const pts: P[] = [], cells: number[][] = [];
  for (let l = 0; l <= layers; l++) for (const p of [[0, 0, 0] as P, ...ring(sides, 1, 0)]) pts.push([p[0], p[1], (top(p) * l) / layers]);
  const n = sides + 1;
  for (let l = 0; l < layers; l++) for (let i = 0; i < sides; i++) {
    const a = l * n, b = 1 + i, c = 1 + ((i + 1) % sides);
    cells.push([a, a + b, a + c, a + n, a + n + b, a + n + c]);
  }
  return mesh(pts, cells, VtkCellType.WEDGE, "Element3D6N");
}

/** A tube of hexahedra, `radii` from the inside out. */
function tube(sides: number, radii: number[], heights = [0, 1]): MdpaModel {
  const pts: P[] = [], cells: number[][] = [];
  for (const z of heights) for (const r of radii) pts.push(...ring(sides, r, z));
  const at = (k: number, r: number, i: number): number => (k * radii.length + r) * sides + (i % sides);
  for (let k = 0; k + 1 < heights.length; k++) for (let r = 0; r + 1 < radii.length; r++) for (let i = 0; i < sides; i++) {
    cells.push([at(k, r, i), at(k, r + 1, i), at(k, r + 1, i + 1), at(k, r, i + 1), at(k + 1, r, i), at(k + 1, r + 1, i), at(k + 1, r + 1, i + 1), at(k + 1, r, i + 1)]);
  }
  return mesh(pts, cells, VtkCellType.HEXAHEDRON, "Element3D8N");
}

const at = (m: MdpaModel, i: number): P => [m.coords[3 * i], m.coords[3 * i + 1], m.coords[3 * i + 2]];

/** Volume by splitting into tetrahedra; also counts the ones turned inside out. */
function volume(m: MdpaModel): { total: number; bad: number } {
  const s = applyOp(m, { op: "simplexify" }).model;
  let total = 0, bad = 0;
  for (const b of s.blocks) if (b.vtkCellType === VtkCellType.TETRA) for (let c = 0; c < b.count; c++) {
    const [p, q, r, t] = [0, 1, 2, 3].map((k) => at(s, b.connectivity[c * 4 + k] - 1));
    const d = (u: P): P => [u[0] - p[0], u[1] - p[1], u[2] - p[2]];
    const [a, e, f] = [d(q), d(r), d(t)];
    const v = (a[0] * (e[1] * f[2] - e[2] * f[1]) - a[1] * (e[0] * f[2] - e[2] * f[0]) + a[2] * (e[0] * f[1] - e[1] * f[0])) / 6;
    total += v; if (v <= 0) bad++;
  }
  return { total, bad };
}

function area(m: MdpaModel): number {
  let sum = 0;
  for (const b of m.blocks) for (let c = 0; c < b.count; c++) {
    const p = Array.from({ length: b.stride }, (_, k) => at(m, b.connectivity[c * b.stride + k] - 1));
    for (let k = 0; k < p.length; k++) { const q = p[(k + 1) % p.length]; sum += (p[k][0] * q[1] - p[k][1] * q[0]) / 2; }
  }
  return sum;
}

function refineRound(model: MdpaModel, levels: number, option: RoundOption = true, files?: Map<string, MdpaModel>, run = refineModel) {
  const start = findRounding(model, option, files);
  let next = () => start;
  const steps: ReturnType<typeof followSurfaces>[] = [];
  const r = run(model, { levels, afterLevel: (before, after) => { const s = followSurfaces(before, after, next()); steps.push(s); next = s.next; return s.model; } });
  return { model: r.model, steps, labels: start.labels };
}
const tetrahedra = (m: MdpaModel): MdpaModel => applyOp(m, { op: "simplexify" }).model;
const near = (value: number, target: number, tolerance: number, what: string): void =>
  assert.ok(Math.abs(value - target) <= tolerance, `${what}: ${value}, expected ${target}`);
/** Share of a circle a polygon of n sides covers. */
const polygon = (n: number): number => (n / (2 * Math.PI)) * Math.sin((2 * Math.PI) / n);

for (const [name, make] of [["wedges", () => cylinder(8)], ["tetrahedra", () => tetrahedra(cylinder(8))]] as const) {
  test(`two refinements of an eight-sided cylinder give 32 sides (${name})`, () => {
    const model = make();
    near(volume(applyOp(model, { op: "refine", levels: 2 }).model).total / Math.PI, polygon(8), 1e-6, "without rounding");
    const out = applyOp(model, { op: "refine", levels: 2, round: true });
    const v = volume(out.model);
    near(v.total / Math.PI, polygon(32), 1e-6, "rounded");
    assert.equal(v.bad, 0);
    assert.match(out.message ?? "", /cylinder of radius 1/);
    // Original nodes stay, and the flat ends stay flat.
    assert.deepEqual([...out.model.coords.slice(0, model.nodeCount * 3)], [...model.coords.slice(0, model.nodeCount * 3)]);
    for (let i = 0; i < out.model.nodeCount; i++) { const p = at(out.model, i); assert.ok(p[2] >= 0 && p[2] <= 1); }
  });
}

test("both refinement kernels round alike", () => {
  const model = tetrahedra(cylinder(8));
  const a = refineRound(model, 2, true, undefined, refineModel).model, b = refineRound(model, 2, true, undefined, refineModelTs).model;
  assert.deepEqual(a.coords, b.coords);
});

test("a sloped end stays in its plane while its rim follows the cylinder", () => {
  const { model } = refineRound(cylinder(8, (p) => 1 + 0.5 * p[0]), 2);
  near(volume(model).total / Math.PI, polygon(32), 1e-5, "volume");
  let rim = 0;
  for (let i = 0; i < model.nodeCount; i++) {
    const p = at(model, i);
    if (Math.abs(p[2] - 1 - 0.5 * p[0]) > 1e-5 || Math.hypot(p[0], p[1]) < 0.95) continue;
    near(Math.hypot(p[0], p[1]), 1, 1e-5, "rim radius");
    rim++;
  }
  assert.equal(rim, 32);
});

for (const t of [0.5, 0.02]) {
  test(`a tube of wall ${t} bends without folding`, () => {
    const model = tube(8, [1 - t, 1]);
    const { model: out, steps } = refineRound(model, 3);
    const v = volume(out);
    near(v.total / (Math.PI * (1 - (1 - t) ** 2)), polygon(64), 1e-4, "volume");
    assert.equal(v.bad, 0);
    assert.ok(steps.every((s) => s.heldBack === 0));
    // Thinner than the bulge: the nodes inside have to come along.
    assert.equal(steps.some((s) => s.followed > 0), t < 0.1);
  });
}

test("a move that would fold a cell is reduced and reported", () => {
  const model = tetrahedra(tube(8, [0.5, 0.51, 1], [0, 0.02, 0.5]));
  const out = applyOp(model, { op: "refine", levels: 2, round: true });
  assert.equal(volume(out.model).bad, 0);
  assert.match(out.message ?? "", /node\(s\) stopped short of the surface/);
});

test("a ball keeps its shape", () => {
  const N = 12, M = 6, pts: P[] = [[0, 0, 0], [0, 0, 1], [0, 0, -1]], cells: number[][] = [];
  for (let j = 1; j < M; j++) pts.push(...ring(N, Math.sin((j * Math.PI) / M), Math.cos((j * Math.PI) / M)));
  const id = (j: number, i: number): number => 3 + (j - 1) * N + (i % N);
  for (let i = 0; i < N; i++) {
    cells.push([0, 1, id(1, i), id(1, i + 1)], [0, 2, id(M - 1, i + 1), id(M - 1, i)]);
    for (let j = 1; j < M - 1; j++) cells.push([0, id(j, i), id(j + 1, i), id(j + 1, i + 1)], [0, id(j, i), id(j + 1, i + 1), id(j, i + 1)]);
  }
  const r = refineRound(mesh(pts, cells, VtkCellType.TETRA, "Element3D4N"), 2);
  assert.deepEqual(r.labels, ["sphere of radius 1"]);
  assert.ok(volume(r.model).total / ((4 * Math.PI) / 3) > 0.992);
});

test("shapes that only look round are left alone", () => {
  const prism = (poly: [number, number][]): MdpaModel => {
    const n = poly.length;
    return mesh([[0, 0, 0], ...poly.map(([x, y]) => [x, y, 0] as P), [0, 0, 1], ...poly.map(([x, y]) => [x, y, 1] as P)],
      poly.map((_, i) => [0, 1 + i, 1 + ((i + 1) % n), n + 1, n + 2 + i, n + 2 + ((i + 1) % n)]), VtkCellType.WEDGE, "Element3D6N");
  };
  const chamfered = (w: number, h: number, c: number): [number, number][] => [[w - c, -h], [w, c - h], [w, h - c], [w - c, h], [c - w, h], [-w, h - c], [-w, c - h], [c - w, -h]];
  assert.deepEqual(findRounding(prism(chamfered(1, 1, 0.2)), true).labels, []);
  assert.deepEqual(findRounding(prism(chamfered(2, 1, 0.5)), true).labels, []);
  assert.deepEqual(findRounding(cylinder(4), true).labels, []);
  const ellipse = Array.from({ length: 32 }, (_, i) => [2 * Math.cos((i * Math.PI) / 16), Math.sin((i * Math.PI) / 16)] as [number, number]);
  assert.deepEqual(findRounding(prism(ellipse), true).labels, []);
  const box = applyOp(cylinder(4), { op: "refine", levels: 1, round: true });
  assert.match(box.message ?? "", /No round surface was found/);
  near(volume(box.model).total, 2, 1e-6, "box");
});

const disc = (): MdpaModel =>
  mesh([[0, 0, 0], ...ring(8, 1, 0)], Array.from({ length: 8 }, (_, i) => [0, 1 + i, 1 + ((i + 1) % 8)]), VtkCellType.TRIANGLE, "Element2D3N");

test("a flat mesh follows the arcs of its outline", () => {
  const r = refineRound(disc(), 2);
  assert.deepEqual(r.labels, ["arc of radius 1"]);
  near(area(r.model) / Math.PI, polygon(32), 1e-6, "area");
});

test("a finer mesh gives the surface, and one that does not match is refused", () => {
  const files = new Map([["fine.vtk", tetrahedra(tube(128, [0.5, 1]))], ["other.vtk", tube(128, [0.5, 1.1])]]);
  const coarse = tube(8, [0.5, 1]);
  const { model } = refineRound(coarse, 2, [{ path: "fine.vtk" }], files);
  near(volume(model).total / (Math.PI * 0.75), polygon(32), 1e-4, "volume");
  assert.throws(() => findRounding(coarse, [{ path: "other.vtk" }], files), /a node is 0\.1 away|a node is 0\.099\d* away/);
});

const withPart = (m: MdpaModel, name: string, keep: (p: P) => boolean): MdpaModel => {
  const nodeIds = Int32Array.from([...m.nodeIds].filter((_, i) => keep(at(m, i))));
  const part = { name, path: name, nodeIds, elementIds: new Int32Array(), conditionIds: new Int32Array(), geometryIds: new Int32Array(), constraintIds: new Int32Array(), children: [] } as unknown as SubModelPart;
  return { ...m, subModelParts: [...m.subModelParts, part] };
};

test("a named part is followed alone, or refused with its distance", () => {
  const tubes = withPart(tube(8, [0.5, 1]), "Hole", (p) => Math.hypot(p[0], p[1]) < 0.6);
  const r = refineRound(tubes, 1, [{ part: "Hole" }]);
  assert.deepEqual(r.labels, ["hole of radius 0.5"]);
  near(volume(r.model).total / Math.PI, polygon(8) - 0.25 * polygon(16), 1e-6, "only the hole");
  const oval = tube(16, [0.5, 1]);
  for (let i = 0; i < oval.nodeCount; i++) oval.coords[3 * i] *= 1.2;
  const out = applyOp(withPart(oval, "Hole", (p) => Math.hypot(p[0] / 1.2, p[1]) < 0.6), { op: "refine", round: [{ part: "Hole" }] });
  assert.equal(out.noop, true);
  assert.match(out.message ?? "", /neither a cylinder nor a sphere\. The closest \w+ misses a node by 0\.0/);
});

test("eight curved triangles cover 99.9% of the circle", () => {
  const out = applyOp(disc(), { op: "linearToQuadratic", round: true });
  assert.match(out.message ?? "", /Curved 8 edge\(s\) to follow: arc of radius 1/);
  const b = out.model.blocks[0];
  let total = 0;
  const cr = (u: P, v: P): number => u[0] * v[1] - u[1] * v[0];
  for (let c = 0; c < b.count; c++) {
    const p = [0, 3, 1, 4, 2, 5].map((k) => at(out.model, b.connectivity[c * 6 + k] - 1));
    for (let e = 0; e < 3; e++) {
      const [s, m, t] = [p[2 * e], p[2 * e + 1], p[(2 * e + 2) % 6]];
      const d = (u: P): P => [u[0] - s[0], u[1] - s[1], 0];
      total += cr(s, t) / 2 + (2 / 3) * cr(d(m), d(t)); // the chord plus the parabola's segment
    }
  }
  assert.ok(total / Math.PI > 0.999, `${total / Math.PI}`);
});

test("quadratic edges that would fold a cell stay straight and are counted", () => {
  const thin = tetrahedra(tube(8, [0.98, 1]));
  const out = applyOp(thin, { op: "linearToQuadratic", round: true });
  assert.match(out.message ?? "", /Curved 24 edge\(s\).* 40 edge\(s\) were kept straight/);
  const thick = applyOp(tube(8, [0.5, 1]), { op: "linearToQuadratic", round: true });
  assert.match(thick.message ?? "", /Curved 32 edge\(s\)/);
  assert.doesNotMatch(thick.message ?? "", /straight/);
});

test("the option survives forms, commands and recipes, and a missing file is refused", async () => {
  assert.deepEqual(opRecordFromMessage({ op: "refine", levels: 2, round: true }), { op: "refine", levels: 2, round: true });
  assert.deepEqual(opRecordFromMessage({ op: "linearToQuadratic", round: [{ part: "Hole" }] }), { op: "linearToQuadratic", round: [{ part: "Hole" }] });
  assert.deepEqual(opRecordFromMessage({ op: "linearToQuadratic" }), { op: "linearToQuadratic" });
  assert.equal(opRecordFromMessage({ op: "refine", round: [{}] }), undefined);
  const out = await applyOpAsync(tube(8, [0.5, 1]), { op: "refine", round: [{ path: "/nowhere/fine.stl" }] });
  assert.equal(out.noop, true);
  assert.match(out.message ?? "", /Could not read/);
});

import { test } from "node:test";
import * as assert from "node:assert/strict";
import { parseMdpa } from "../parser/mdpaParser";
import { refineModelTs as refineModel, type RefineResult } from "../parser/refineMesh";
import { addHangingNodeConstraints, findHangingNodes, HANGING_PART } from "../parser/hangingNodes";
import { closeMarks, knownTies, tiesOf } from "../parser/refineTied";
import { VtkCellType } from "../parser/geometryMap";
import { volumeFaces } from "../parser/writers/writerCommon";
import { findRounding, roundingHook } from "../parser/curvedBoundary";
import { applyOp, opRecordFromMessage } from "../parser/operations";
import type { MdpaModel } from "../parser/types";

// Refining part of a hexahedral, quadrilateral or wedge mesh: cells split whole,
// and the nodes left on unsplit neighbours are tied to their corners.

interface Cells { name: string; kind?: "Elements" | "Conditions" | "Geometries"; rows: number[][]; first?: number }

function mdpa(points: number[][], blocks: Cells[], parts = ""): MdpaModel {
  return parseMdpa(
    `Begin Properties 0\nEnd Properties\n\nBegin Nodes\n${points.map((p, i) => `${i + 1} ${p.join(" ")}`).join("\n")}\nEnd Nodes\n\n` +
      blocks.map(({ name, kind = "Elements", rows, first = 1 }) => `Begin ${kind} ${name}\n${rows.map((r, i) => `${i + first} ${kind === "Geometries" ? "" : "0 "}${r.join(" ")}`).join("\n")}\nEnd ${kind}\n`).join("\n") +
      parts
  );
}

/** n × n × n unit cubes with the faces on x = 0 as conditions; `bend` moves the nodes. */
function block(n: number, bend: (p: number[]) => number[] = (p) => p): MdpaModel {
  const id = (i: number, j: number, k: number): number => 1 + i + (n + 1) * (j + (n + 1) * k);
  const points: number[][] = [];
  for (let k = 0; k <= n; k++) for (let j = 0; j <= n; j++) for (let i = 0; i <= n; i++) points.push(bend([i, j, k]));
  const hexes: number[][] = [], faces: number[][] = [];
  for (let k = 0; k < n; k++) for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
    hexes.push([id(i, j, k), id(i + 1, j, k), id(i + 1, j + 1, k), id(i, j + 1, k), id(i, j, k + 1), id(i + 1, j, k + 1), id(i + 1, j + 1, k + 1), id(i, j + 1, k + 1)]);
    if (i === 0) faces.push([id(0, j, k), id(0, j, k + 1), id(0, j + 1, k + 1), id(0, j + 1, k)]);
  }
  const side = [...new Set(faces.flat())].sort((a, b) => a - b);
  return mdpa(points, [{ name: "Element3D8N", rows: hexes }, { name: "SurfaceCondition3D4N", kind: "Conditions", rows: faces }],
    `Begin SubModelPart Side\n  Begin SubModelPartNodes\n${side.join("\n")}\n  End SubModelPartNodes\n  Begin SubModelPartConditions\n${faces.map((_, i) => i + 1).join("\n")}\n  End SubModelPartConditions\nEnd SubModelPart\n`);
}

function plate(nx: number, ny: number): MdpaModel {
  const id = (i: number, j: number): number => 1 + i + (nx + 1) * j;
  const points: number[][] = [], quads: number[][] = [];
  for (let j = 0; j <= ny; j++) for (let i = 0; i <= nx; i++) points.push([i, j, 0]);
  for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) quads.push([id(i, j), id(i + 1, j), id(i + 1, j + 1), id(i, j + 1)]);
  return mdpa(points, [{ name: "Element2D4N", rows: quads }]);
}

const position = (m: MdpaModel): Map<number, number[]> => new Map(Array.from(m.nodeIds, (id, i) => [id, Array.from(m.coords.subarray(3 * i, 3 * i + 3))]));
const cells = (m: MdpaModel, type: number, kind = "Elements"): { id: number; nodes: number[] }[] =>
  m.blocks.filter((b) => b.kind === kind && b.vtkCellType === type).flatMap((b) => Array.from(b.entityIds, (id, c) => ({ id, nodes: Array.from(b.connectivity.subarray(c * b.stride, (c + 1) * b.stride)) })));
const byIds = (ids: number[], kind: "Elements" | "Conditions" = "Elements") => ({ by: "ids" as const, kind, ids });

/** Volume from the divergence theorem over bilinear faces, which add up exactly between neighbours. */
function volume(m: MdpaModel): number {
  const at = position(m);
  let six = 0;
  for (const { nodes } of cells(m, VtkCellType.HEXAHEDRON)) {
    for (const f of volumeFaces(VtkCellType.HEXAHEDRON)!) {
      const [a, b, c, d] = f.map((k) => at.get(nodes[k])!);
      const det = (p: number[], q: number[], r: number[]): number => p[0] * (q[1] * r[2] - q[2] * r[1]) - p[1] * (q[0] * r[2] - q[2] * r[0]) + p[2] * (q[0] * r[1] - q[1] * r[0]);
      six += (det(a, b, c) + det(a, c, d) + det(a, b, d) + det(b, c, d)) / 2;
    }
  }
  return Math.abs(six) / 6;
}

/** The ties of a mesh as "node: masters", from its constraints. */
function ties(m: MdpaModel, variable: string): string[] {
  const part = m.subModelParts.find((p) => p.path === HANGING_PART);
  const own = new Set(part?.constraintIds ?? []);
  return (m.constraints ?? []).filter((b) => b.variables[0] === variable).flatMap((b) => b.rows.flatMap((r) => (r.kind === "linear" && own.has(r.id) ? [`${r.slaveIds[0]}: ${r.masterIds.join(" ")}`] : []))).sort();
}
const geometricTies = (m: MdpaModel): string[] => findHangingNodes(m).nodes.map((h) => `${h.node}: ${h.masters.join(" ")}`).sort();

/** Every condition must be a whole face of an element, and no master may hang itself. */
function sound(r: RefineResult): void {
  const m = r.model;
  const faces = new Set(cells(m, VtkCellType.HEXAHEDRON).flatMap(({ nodes }) => volumeFaces(VtkCellType.HEXAHEDRON)!.map((f) => f.map((k) => nodes[k]).sort((a, b) => a - b).join())));
  for (const c of cells(m, VtkCellType.QUAD, "Conditions")) assert.ok(faces.has([...c.nodes].sort((a, b) => a - b).join()), `condition ${c.id} lies on no element`);
  const known = knownTies(m);
  const slaves = new Set(known.middle.map((t) => t.node));
  assert.equal(known.other.length, 0);
  for (const t of known.middle) for (const id of t.masters) assert.ok(!slaves.has(id), `master ${id} hangs itself`);
}

test("five refinements at one corner keep the volume, the shape and one level between neighbours", () => {
  let model = block(4);
  for (let pass = 1; pass <= 5; pass++) {
    const at = position(model);
    const corner = cells(model, VtkCellType.HEXAHEDRON).find(({ nodes }) => nodes.some((id) => at.get(id)!.every((v) => v === 0)))!;
    const r = refineModel(model, { select: byIds([corner.id]) });
    sound(r);
    model = r.model;
    assert.equal(volume(model), 64);
    // Every cell is still a cube, and the ties are the ones geometry shows.
    const p = position(model);
    for (const { nodes } of cells(model, VtkCellType.HEXAHEDRON)) {
      const [o, x, , y, z] = nodes.map((id) => p.get(id)!);
      const size = x[0] - o[0];
      assert.deepEqual([x[1], x[2], y[0], z[0], z[1]], [o[1], o[2], o[0], o[0], o[1]]);
      assert.ok(size >= 2 ** -pass && y[1] - o[1] === size && z[2] - o[2] === size);
    }
    assert.deepEqual(ties(model, "DISPLACEMENT_X"), geometricTies(model));
    assert.ok(r.hangingNodes! > 0);
  }
  const count = cells(model, VtkCellType.HEXAHEDRON).length;
  assert.ok(count < 64 * 8, `${count} cells, against ${64 * 8 ** 5} for five full refinements`);
});

test("scattered selections over several passes leave only tied nodes, also in a distorted mesh", () => {
  // The distorted mesh gives the same ties as the straight one: they come from the cells, not from positions.
  const bend = ([x, y, z]: number[]): number[] => [x + 0.15 * Math.sin(y + 2 * z), y + 0.1 * Math.cos(x * z), z + 0.05 * x * y];
  let straight = block(3), bent = block(3, bend);
  let seed = 7;
  const random = (): number => (seed = (seed * 16807) % 2147483647) / 2147483647;
  for (let pass = 0; pass < 4; pass++) {
    const ids = cells(straight, VtkCellType.HEXAHEDRON).filter(() => random() < 0.12).map((c) => c.id);
    const [a, b] = [straight, bent].map((m) => refineModel(m, { select: byIds(ids) }));
    sound(a);
    sound(b);
    assert.deepEqual(ties(a.model, "DISPLACEMENT_Y"), geometricTies(a.model));
    assert.deepEqual(ties(b.model, "DISPLACEMENT_Y"), ties(a.model, "DISPLACEMENT_Y"));
    straight = a.model;
    bent = b.model;
    assert.ok(Math.abs(volume(straight) - 27) < 1e-4);
  }
});

test("several levels at once split the selected cells' children, and maxLevel stops them", () => {
  const two = refineModel(block(3), { levels: 2, select: byIds([14]) });
  sound(two);
  assert.deepEqual(ties(two.model, "DISPLACEMENT_Z"), geometricTies(two.model));
  // The middle cell in 64, and the 18 neighbours that share a face or an edge with it in 8.
  // The other 8 touch it at a corner, where nothing hangs.
  assert.equal(cells(two.model, VtkCellType.HEXAHEDRON).length, 64 + 18 * 8 + 8);
  const levels = two.model.fields.find((f) => f.variable === "REFINE_LEVEL" && f.kind === "Elemental")!;
  assert.equal(Math.max(...levels.values), 2);
  const marked = block(3);
  const field = { ...levels, variable: "MARK", ids: Int32Array.from([14]), values: Float64Array.from([1]) };
  const capped = refineModel({ ...marked, fields: [field] }, { levels: 3, select: { by: "field", variable: "MARK", maxLevel: 1 } });
  assert.equal(cells(capped.model, VtkCellType.HEXAHEDRON).length, 26 + 8);
});

test("quadrilaterals split the same way, with two masters at every hanging node", () => {
  const r = refineModel(plate(4, 3), { levels: 2, select: byIds([6]), tie: ["TEMPERATURE"] });
  assert.deepEqual(r.tied, ["TEMPERATURE"]);
  assert.deepEqual(ties(r.model, "TEMPERATURE"), geometricTies(r.model));
  assert.ok(ties(r.model, "TEMPERATURE").every((t) => t.split(" ").length === 3));
  // A later pass keeps the variables, and the default for a flat mesh has two components.
  assert.deepEqual(refineModel(r.model, { select: byIds([1]) }).tied, ["TEMPERATURE"]);
  assert.deepEqual(refineModel(plate(2, 2), { select: byIds([1]) }).tied, ["DISPLACEMENT_X", "DISPLACEMENT_Y"]);
});

test("a selected face stands for its element, and conditions, parts and fields follow the split", () => {
  const model = block(3);
  const r = refineModel(model, { select: { by: "part", path: "Side" } });
  sound(r);
  assert.equal(cells(r.model, VtkCellType.HEXAHEDRON).length, 9 * 8 + 18);
  assert.equal(cells(r.model, VtkCellType.QUAD, "Conditions").length, 9 * 4);
  const side = r.model.subModelParts.find((p) => p.path === "Side")!;
  assert.equal(side.conditionIds.length, 36);
  assert.equal(side.nodeIds.length, 49);
  const at = position(r.model);
  assert.ok(Array.from(side.nodeIds).every((id) => at.get(id)![0] === 0));
});

test("a cell that catches up takes over the nodes that hung on it", () => {
  const first = refineModel(block(2), { select: byIds([1]) });
  const rest = refineModel(first.model, { select: byIds([2, 3, 4, 5, 6, 7, 8]) });
  const full = refineModel(block(2), 1);
  assert.equal(rest.hangingNodes, 0);
  assert.equal(rest.model.nodeCount, full.model.nodeCount, "no node is made twice");
  assert.equal(rest.model.subModelParts.some((p) => p.path === HANGING_PART), false);
  assert.equal(rest.model.constraints, undefined);
  const side = (r: RefineResult): number => r.model.subModelParts.find((p) => p.path === "Side")!.nodeIds.length;
  assert.equal(side(rest), side(full));
});

test("refining everything again keeps the ties of a partly refined mesh up to date", () => {
  const first = refineModel(block(2), { select: byIds([1]) });
  const again = refineModel(first.model, 1);
  sound(again);
  assert.deepEqual(ties(again.model, "DISPLACEMENT_X"), geometricTies(again.model));
  assert.equal(new Set([...position(again.model).values()].map(String)).size, again.model.nodeCount, "no two nodes in one place");
});

test("hanging nodes that nobody tied yet are recognised, but a second body that touches is left alone", () => {
  const partly = refineModel(block(2), { select: byIds([1]) }).model;
  const loose: MdpaModel = { ...partly, constraints: undefined, subModelParts: partly.subModelParts.filter((p) => p.path !== HANGING_PART) };
  const r = refineModel(loose, { select: byIds([8]) });
  assert.deepEqual(ties(r.model, "DISPLACEMENT_X"), geometricTies(r.model));
  // One cube on top of four smaller ones, with their own nodes.
  const cube = (o: number[], s: number): number[][] => [[0, 0, 0], [1, 0, 0], [1, 1, 0], [0, 1, 0], [0, 0, 1], [1, 0, 1], [1, 1, 1], [0, 1, 1]].map((c) => c.map((v, k) => o[k] + s * v));
  const small = refineModel(mdpa(cube([0, 0, 0], 1), [{ name: "Element3D8N", rows: [[1, 2, 3, 4, 5, 6, 7, 8]] }]), 1).model;
  const below = cells(small, VtkCellType.HEXAHEDRON);
  const all = [...position(small).values(), ...cube([0, 0, 1], 1)];
  const two = mdpa(all, [{ name: "Element3D8N", rows: [...below.map((c) => c.nodes), [1, 2, 3, 4, 5, 6, 7, 8].map((i) => i + small.nodeCount)] }]);
  assert.ok(findHangingNodes(two).nodes.length > 0, "by position the small cubes hang on the large one");
  const split = refineModel(two, { select: byIds([1]) });
  assert.ok(ties(split.model, "DISPLACEMENT_X").every((t) => !t.match(new RegExp(`\\b(${[1, 2, 3, 4, 5, 6, 7, 8].map((i) => i + small.nodeCount).join("|")})\\b`))));
});

test("wedges, pyramids and tetrahedra beside the region are tied, and a pyramid that would have to split is named", () => {
  // A cube, a pyramid on its right face, and a wedge on its top.
  const points = [[0, 0, 0], [1, 0, 0], [1, 1, 0], [0, 1, 0], [0, 0, 1], [1, 0, 1], [1, 1, 1], [0, 1, 1], [1.7, 0.5, 0.5], [0, 0.5, 1.8], [1, 0.5, 1.8]];
  const model = mdpa(points, [
    { name: "Element3D8N", rows: [[1, 2, 3, 4, 5, 6, 7, 8]] },
    { name: "Element3D5N", rows: [[2, 3, 7, 6, 9]], first: 2 },
    { name: "Element3D6N", rows: [[5, 8, 10, 6, 7, 11]], first: 3 },
  ]);
  const r = refineModel(model, { select: byIds([1]) });
  // Right face: 4 edges and the centre; top face: 3 more edges and the centre.
  assert.equal(r.hangingNodes, 9);
  assert.throws(() => refineModel(model, { select: byIds([2]) }), /Element3D5N.*cannot be split/);
  // A second level needs the pyramid to split first.
  assert.throws(() => refineModel(r.model, { select: byIds([1]) , levels: 2 }), /Element3D5N.*would have to be split/);
  // The wedge can.
  const wedge = refineModel(model, { select: byIds([3]) });
  assert.equal(wedge.hangingNodes, 5);
});

test("hanging nodes over more than one level are refused beside the selection and kept elsewhere", () => {
  // A plate with two quarters in one corner: node 9 sits at a quarter of the edge 2-3.
  const points = [[0, 0, 0], [2, 0, 0], [2, 4, 0], [0, 4, 0], [3, 0, 0], [3, 1, 0], [3, 4, 0], [2, 1, 0], [-2, 0, 0], [-2, 4, 0]];
  const model = addHangingNodeConstraints(mdpa(points, [{ name: "Element2D4N", rows: [[1, 2, 3, 4], [2, 5, 6, 8], [8, 6, 7, 3], [9, 1, 4, 10]] }])).model;
  assert.deepEqual(knownTies(model).other.map((t) => [t.node, t.masters, t.weights]), [[8, [2, 3], [0.75, 0.25]]]);
  for (const id of [1, 2, 3]) assert.throws(() => refineModel(model, { select: byIds([id]) }), /not in the middle/);
  const r = refineModel(model, { select: byIds([4]) });
  assert.equal(r.hangingNodes, 2);
  assert.ok(ties(r.model, "DISPLACEMENT_X").includes("8: 2 3"));
});

test("a selection of triangles or tetrahedra keeps its transition cells", () => {
  const model = mdpa([[0, 0, 0], [1, 0, 0], [0, 1, 0], [0, 0, 1], [1, 1, 1]], [{ name: "Element3D4N", rows: [[1, 2, 3, 4], [2, 3, 4, 5]] }]);
  const r = refineModel(model, { select: byIds([1]) });
  assert.equal(r.hangingNodes, undefined);
  assert.equal(r.greenCells, 1);
  assert.equal(r.model.constraints, undefined);
});

test("the closure and the ties are callable on their own", () => {
  const model = block(2);
  const known = knownTies(model);
  assert.deepEqual(known, { middle: [], other: [], variables: [] });
  const { marks } = closeMarks(model, { Elements: new Set([1]), Conditions: new Set(), Geometries: new Set() }, known, () => true);
  assert.deepEqual(marks.map((m) => Array.from(m).reduce((a, b) => a + b, 0)), [1, 1]);
  assert.deepEqual(tiesOf(model, new Map([[999, [1, 2]]]), []).map((t) => t.masters), [[1, 2]]);
});

test("new nodes follow a round hole, and the hanging ones wait on the straight edge until their neighbour splits", () => {
  // A ring of 12 × 1 × 2 hexahedra, inner radius 1, outer radius 2.
  const n = 12, points: number[][] = [], hexes: number[][] = [];
  const id = (a: number, r: number, z: number): number => 1 + (a % n) + n * (r + 2 * z);
  for (let z = 0; z <= 2; z++) for (let r = 0; r < 2; r++) for (let a = 0; a < n; a++) points.push([(1 + r) * Math.cos((2 * Math.PI * a) / n), (1 + r) * Math.sin((2 * Math.PI * a) / n), z]);
  for (let z = 0; z < 2; z++) for (let a = 0; a < n; a++) hexes.push([id(a, 0, z), id(a, 1, z), id(a + 1, 1, z), id(a + 1, 0, z), id(a, 0, z + 1), id(a, 1, z + 1), id(a + 1, 1, z + 1), id(a + 1, 0, z + 1)]);
  const model = mdpa(points, [{ name: "Element3D8N", rows: hexes }]);
  const hook = roundingHook(model, findRounding(model, true));
  const r = refineModel(model, { levels: 2, select: byIds([1, 2]), afterLevel: hook.afterLevel });
  sound(r);
  const at = position(r.model);
  const known = knownTies(r.model).middle;
  const hanging = new Map(known.map((t) => [t.node, t.masters]));
  let onHole = 0;
  for (const [node, p] of at) {
    const masters = hanging.get(node);
    if (masters) {
      for (let k = 0; k < 3; k++) assert.ok(Math.abs(p[k] - masters.reduce((s, m) => s + at.get(m)![k], 0) / masters.length) < 1e-6, `node ${node} left the middle of its masters`);
    }
  }
  const skin = new Set(cells(r.model, VtkCellType.HEXAHEDRON).flatMap(({ nodes }) => [0, 3, 7, 4].map((k) => nodes[k]).filter((_, __, face) => face.every((m) => Math.hypot(at.get(m)![0], at.get(m)![1]) < 1.001))));
  for (const node of skin) {
    if (hanging.has(node)) continue;
    onHole++;
    assert.ok(Math.abs(Math.hypot(at.get(node)![0], at.get(node)![1]) - 1) < 1e-6, `node ${node} is off the hole`);
  }
  assert.ok(onHole > 30);
  assert.ok(volume(r.model) > 0);
  assert.throws(() => refineModel(r.model, { select: byIds([1]), afterLevel: hook.afterLevel }), /already has hanging nodes/);
});

test("the refine operation takes the variables to tie and says what it tied", () => {
  const rec = opRecordFromMessage({ op: "refine", levels: 1, select: { by: "ids", kind: "Elements", ids: [1] }, tie: "TEMPERATURE, PRESSURE" })!;
  assert.deepEqual(rec, { op: "refine", levels: 1, select: { by: "ids", kind: "Elements", ids: [1] }, tie: ["TEMPERATURE", "PRESSURE"] });
  const r = applyOp(block(2), rec);
  // Node 14 is the centre of the block: three unsplit neighbours touch the small cell there.
  const inner = cells(r.model, VtkCellType.HEXAHEDRON).find((c) => c.nodes.includes(14) && c.nodes.some((n) => n > 27))!.id;
  const again = applyOp(r.model, { op: "refine", levels: 1, select: byIds([inner]) });
  assert.match(again.message!, / [2-9]\d* of them were not selected: faces on the split cells, or neighbours/);
  assert.match(r.message!, /^Refined 2 cell\(s\) into 12 \(\+\d+ node\(s\)\)\. 1 of them were not selected: [^.]+\. \d+ node\(s\) lie on .* in TEMPERATURE, PRESSURE \(SubModelPart "HangingNodes"\)\.$/);
  assert.equal(opRecordFromMessage({ op: "refine", levels: 1, tie: ["NOT A NAME"] }), undefined);
});

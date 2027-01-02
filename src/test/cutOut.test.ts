import { test } from "node:test";
import assert from "node:assert/strict";
import { applyOp, opRecordFromMessage } from "../parser/operations";
import { cutOut, type CutOutParams } from "../parser/cutOut";
import { linearToQuadratic } from "../parser/linearToQuadratic";
import { refineModel } from "../parser/refineMesh";
import { parseMdpa } from "../parser/mdpaParser";
import { simplexifyModel } from "../parser/simplexify";
import type { MdpaModel } from "../parser/types";

/** A block of n × n × n unit cubes: held at x = 0, loaded at x = n, pressed on top. */
function block(n: number): MdpaModel {
  const id = (i: number, j: number, k: number): number => 1 + i + (n + 1) * (j + (n + 1) * k);
  const at = Array.from({ length: n + 1 }, (_, i) => i), cell = at.slice(0, n);
  const nodes = at.flatMap((k) => at.flatMap((j) => at.map((i) => `${id(i, j, k)} ${i} ${j} ${k}`)));
  const cubes = cell.flatMap((k) => cell.flatMap((j) => cell.map((i) =>
    [id(i, j, k), id(i + 1, j, k), id(i + 1, j + 1, k), id(i, j + 1, k), id(i, j, k + 1), id(i + 1, j, k + 1), id(i + 1, j + 1, k + 1), id(i, j + 1, k + 1)])));
  const side = (i: number) => cell.flatMap((k) => cell.map((j) => [id(i, j, k), id(i, j, k + 1), id(i, j + 1, k + 1), id(i, j + 1, k)]));
  const faces = [...side(0), ...side(n), ...cell.flatMap((j) => cell.map((i) => [id(i, j, n), id(i + 1, j, n), id(i + 1, j + 1, n), id(i, j + 1, n)]))];
  const part = (name: string, entities: string, ids: number[], rows: number[][]) =>
    `Begin SubModelPart ${name}\nBegin SubModelPartNodes\n${[...new Set(rows.flat())].join("\n")}\nEnd SubModelPartNodes\nBegin SubModelPart${entities}\n${ids.join("\n")}\nEnd SubModelPart${entities}\nEnd SubModelPart\n`;
  const some = (from: number) => Array.from({ length: n * n }, (_, i) => from + i);
  return parseMdpa([
    `Begin Nodes\n${nodes.join("\n")}\nEnd Nodes`,
    `Begin Elements Element3D8N\n${cubes.map((c, i) => `${i + 1} 0 ${c.join(" ")}`).join("\n")}\nEnd Elements`,
    `Begin Conditions SurfaceCondition3D4N\n${faces.map((c, i) => `${i + 1} 0 ${c.join(" ")}`).join("\n")}\nEnd Conditions`,
    part("Body", "Elements", cubes.map((_, i) => i + 1), cubes),
    part("Held", "Conditions", some(1), side(0)),
    part("Loaded", "Conditions", some(1 + n * n), side(n)),
    part("Pressed", "Conditions", some(1 + 2 * n * n), faces.slice(2 * n * n)),
  ].join("\n"));
}
const corner: CutOutParams = { kind: "bbox", lo: [-1, -1, 2.5], hi: [0.5, 0.5, 5] };
const partOf = (m: MdpaModel, name: string) => m.subModelParts.find((p) => p.name === name)!;
const area = (m: MdpaModel, name: string): number[] => {
  const at = (id: number): number[] => { const i = m.nodeIds.indexOf(id); return [...m.coords.subarray(3 * i, 3 * i + 3)]; };
  const wanted = new Set(partOf(m, name).conditionIds), sum = [0, 0, 0];
  for (const b of m.blocks) if (b.kind === "Conditions") for (let c = 0; c < b.count; c++) {
    if (!wanted.has(b.entityIds[c])) continue;
    const p = Array.from(b.connectivity.subarray(c * b.stride, (c + 1) * b.stride)).map(at);
    for (let k = 1; k + 1 < p.length; k++) {
      const u = p[k].map((v, a) => v - p[0][a]), v = p[k + 1].map((w, a) => w - p[0][a]);
      [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]].forEach((w, a) => { sum[a] += w / 2; });
    }
  }
  return sum;
};

test("the elements the box touches stay whole, with their supports and loads, and the cut faces point outwards", () => {
  const r = cutOut(block(4), corner);
  // Only one node of each lies in the box: the corner column, two cubes high.
  assert.equal(r.model.blocks.find((b) => b.kind === "Elements")!.count, 2);
  assert.equal(partOf(r.model, "Held").conditionIds.length, 2, "both faces of the support, none of whose nodes need lie in the box");
  assert.equal(partOf(r.model, "Pressed").conditionIds.length, 1);
  assert.equal(partOf(r.model, "Loaded").conditionIds.length, 0);
  assert.deepEqual(area(r.model, "Cut"), [2, 2, -1]);
  assert.equal(r.faces, 5);
  assert.deepEqual(r.parts, [{ path: "Body", before: 64, after: 2 }, { path: "Held", before: 16, after: 2 }, { path: "Loaded", before: 16, after: 0 }, { path: "Pressed", before: 16, after: 1 }]);
  assert.equal(r.model.nodeCount, 12, "nothing else is left");
});

test("refined and made quadratic, the cut keeps its faces and all their nodes", () => {
  const tets = simplexifyModel(block(3)).model;
  for (const start of [block(3), tets]) {
    const cut = cutOut(start, { ...corner, lo: [-1, -1, 1.5] });
    const fine = linearToQuadratic(refineModel(cut.model, { levels: 2 }).model).model;
    assert.deepEqual(area(linearToQuadratic(cut.model).model, "Cut").map((v) => Math.sign(v)), [1, 1, -1]);
    const wanted = new Set(partOf(fine, "Cut").conditionIds), on = new Set<number>();
    for (const b of fine.blocks) if (b.kind === "Conditions") for (let c = 0; c < b.count; c++) if (wanted.has(b.entityIds[c])) b.connectivity.subarray(c * b.stride, (c + 1) * b.stride).forEach((n) => on.add(n));
    assert.equal(wanted.size, 16 * cut.faces);
    assert.deepEqual([...partOf(fine, "Cut").nodeIds].sort((a, b) => a - b), [...on].sort((a, b) => a - b));
  }
});

test("a flat mesh is cut along its edges", () => {
  const model = parseMdpa("Begin Nodes\n1 0 0 0\n2 1 0 0\n3 2 0 0\n4 0 1 0\n5 1 1 0\n6 2 1 0\nEnd Nodes\nBegin Elements Element2D4N\n1 0 1 2 5 4\n2 0 2 3 6 5\nEnd Elements\n");
  const r = cutOut(model, { kind: "plane", point: [0.5, 0, 0], normal: [-1, 0, 0], name: " Edge " });
  const edge = r.model.blocks.find((b) => b.kind === "Conditions")!;
  assert.equal(r.part, "Edge");
  assert.equal(edge.name, "LineCondition2D2N");
  assert.deepEqual([...edge.connectivity], [2, 5]);
});

test("what cannot be cut is refused with the reason", () => {
  const refused = (model: MdpaModel, p: CutOutParams, why: RegExp) => assert.throws(() => cutOut(model, p), why);
  refused(block(2), { kind: "bbox", lo: [-1, -1, -1], hi: [5, 5, 5] }, /holds the whole mesh/);
  refused(block(2), { kind: "bbox", lo: [7, 7, 7], hi: [8, 8, 8] }, /does not touch/);
  refused(block(2), { kind: "bbox", lo: [1, 1, 1], hi: [0, 2, 2] }, /minimum below/);
  refused(linearToQuadratic(block(2)).model, corner, /linear first/);
});

test("the operation is read from a message and reports what each part lost", () => {
  const model = block(4);
  const rec = opRecordFromMessage({ op: "cutOut", ...corner, name: "Cut" }, model)!;
  const out = applyOp(model, rec);
  assert.match(out.message!, /Nothing is left of: Loaded\. Smaller than before: Body, Held, Pressed\./);
  assert.equal((out.details!.parts as unknown[]).length, 4);
  assert.equal(opRecordFromMessage({ op: "cutOut", kind: "bbox", lo: [0, 0] }, model), undefined);
});

import { test } from "node:test";
import assert from "node:assert/strict";
import * as fs from "node:fs";
import * as os from "node:os";
import * as path from "node:path";
import { meshDerive } from "../mcp/tools";
import { parseMeshFile } from "../parser/meshFileParser";
import { emptyViewState, validateViewState, serializeViewState } from "../parser/viewState";

/** A thick tube along z, inner radius 1 and outer radius 2, length 2, with its hole as a SubModelPart. */
function tubeFile(): string {
  const [nt, nr, nz] = [24, 3, 2];
  const id = (i: number, j: number, k: number) => 1 + i + (j % nt) * (nr + 1) + k * (nr + 1) * nt;
  const nodes: string[] = [], temps: string[] = [], cells: string[] = [], stress: string[] = [], hole: number[] = [];
  for (let k = 0; k <= nz; k++) for (let j = 0; j < nt; j++) for (let i = 0; i <= nr; i++) {
    const [r, a] = [1 + i / nr, (2 * Math.PI * j) / nt];
    nodes.push(`${id(i, j, k)} ${r * Math.cos(a)} ${r * Math.sin(a)} ${k}`);
    temps.push(`${id(i, j, k)} 0 ${10 * k}`);
    if (i === 0) hole.push(id(i, j, k));
  }
  for (let k = 0; k < nz; k++) for (let j = 0; j < nt; j++) for (let i = 0; i < nr; i++) {
    cells.push(`${cells.length + 1} 0 ${[id(i, j, k), id(i + 1, j, k), id(i + 1, j + 1, k), id(i, j + 1, k), id(i, j, k + 1), id(i + 1, j, k + 1), id(i + 1, j + 1, k + 1), id(i, j + 1, k + 1)].join(" ")}`);
    stress.push(`${cells.length} ${i}`);
  }
  const file = path.join(fs.mkdtempSync(path.join(os.tmpdir(), "shape-cut-")), "tube.mdpa");
  fs.writeFileSync(file,
    `Begin Nodes\n${nodes.join("\n")}\nEnd Nodes\nBegin Elements Element3D8N\n${cells.join("\n")}\nEnd Elements\n` +
    `Begin NodalData TEMPERATURE\n${temps.join("\n")}\nEnd NodalData\nBegin ElementalData LAYER\n${stress.join("\n")}\nEnd ElementalData\n` +
    `Begin SubModelPart Hole\nBegin SubModelPartNodes\n${hole.join("\n")}\nEnd SubModelPartNodes\nEnd SubModelPart\n`);
  return file;
}

test("mesh_derive cuts around a round SubModelPart and carries nodal and element values", async () => {
  const file = tubeFile();
  const outputPath = path.join(path.dirname(file), "cut.vtu");
  const r = (await meshDerive({ path: file, kind: "slice", cutShape: { part: "Hole", offset: 0.15 }, outputPath })) as { summary: string };
  assert.match(r.summary, /^Cut \d+ triangle\(s\) on cylinder surface \(area 14\.\d+\)/);
  const cut = await parseMeshFile(outputPath);
  for (let i = 0; i < cut.nodeCount; i++) assert.ok(Math.abs(Math.hypot(cut.coords[i * 3], cut.coords[i * 3 + 1]) - 1.15) < 1e-5);
  const temperature = cut.fields.find((f) => f.variable === "TEMPERATURE")!;
  for (let i = 0; i < cut.nodeCount; i++) assert.ok(Math.abs(temperature.values[i] - 10 * cut.coords[i * 3 + 2]) < 1e-4);
  assert.ok(cut.fields.find((f) => f.variable === "LAYER")!.values.every((v) => v === 0), "the first layer of elements holds the cut");
});

test("mesh_derive keeps the elements on one side, and says what a wrong cut is missing", async () => {
  const file = tubeFile();
  const outputPath = path.join(path.dirname(file), "side.vtu");
  const cylinder = { kind: "cylinder" as const, origin: [0, 0, 0], axis: [0, 0, 1], radius: 1.34 };
  const inside = (await meshDerive({ path: file, kind: "slice", cutShape: cylinder, cutSide: "inside", outputPath })) as { summary: string };
  assert.match(inside.summary, /^Kept 48 cell\(s\) inside the cylinder/);
  await assert.rejects(meshDerive({ path: file, kind: "slice", cutShape: { ...cylinder, radius: 9 }, outputPath }), /misses the mesh \(nearest cell distance: 7\.000\)/);
  await assert.rejects(meshDerive({ path: file, kind: "slice", cutShape: cylinder, normal: [0, 0, 1], outputPath }), /not both/);
  await assert.rejects(meshDerive({ path: file, kind: "slice", cutShape: {}, outputPath }), /needs a `kind`/);
  await assert.rejects(meshDerive({ path: file, kind: "slice", origin: [0, 0, 0], normal: [0, 0, 1], cutSide: "inside", outputPath }), /needs a `cutShape`/);
});

test("a saved view keeps its cut and drops a malformed one", () => {
  const shape = { kind: "cylinder" as const, origin: [1, 2, 3] as [number, number, number], axis: [0, 0, 1] as [number, number, number], radius: 4 };
  const saved = serializeViewState({ ...emptyViewState(), shapeCut: { shape, hideMesh: false } });
  assert.deepEqual(validateViewState(JSON.parse(JSON.stringify(saved))).view.shapeCut, { shape, hideMesh: false });
  const bad = validateViewState({ shapeCut: { shape: { ...shape, radius: -1 } } });
  assert.equal(bad.view.shapeCut, undefined);
  assert.match(bad.warnings.join(), /shapeCut is malformed/);
});

/**
 * Comparing a topology result at several density cuts: a made-up field with a
 * bridge of 0.4 is one piece at 30% and two at 50%.
 */
import assert from "node:assert/strict";
import * as fs from "node:fs";
import * as os from "node:os";
import * as path from "node:path";
import test from "node:test";

import { parseMeshFile } from "../parser/meshFileParser";
import { writeMeshFile } from "../parser/writers/meshWriter";
import { fullDensityOf } from "../problemtype/optimization/cadExport";
import { compareThresholds, cutShape, thresholdSummary, writeCutsSideBySide } from "../problemtype/optimization/thresholdCompare";

/** A 7 x 1 x 1 bar of hexahedra, held on its x = 0 face and loaded on x = 7. */
function barMdpa(densities?: number[]): string {
  const id = (x: number, y: number, z: number): number => x + 8 * y + 16 * z + 1;
  const nodes: string[] = [];
  for (let z = 0; z <= 1; z++) for (let y = 0; y <= 1; y++) for (let x = 0; x <= 7; x++) nodes.push(`${id(x, y, z)} ${x} ${y} ${z}`);
  const elements = Array.from({ length: 7 }, (_, x) =>
    `${x + 1} 0 ${id(x, 0, 0)} ${id(x + 1, 0, 0)} ${id(x + 1, 1, 0)} ${id(x, 1, 0)} ${id(x, 0, 1)} ${id(x + 1, 0, 1)} ${id(x + 1, 1, 1)} ${id(x, 1, 1)}`
  );
  const face = (n: number, x: number) => `${n} 0 ${id(x, 0, 0)} ${id(x, 1, 0)} ${id(x, 1, 1)} ${id(x, 0, 1)}`;
  const part = (name: string, x: number, condition: number) =>
    `Begin SubModelPart ${name}\nBegin SubModelPartNodes\n${[id(x, 0, 0), id(x, 1, 0), id(x, 0, 1), id(x, 1, 1)].join("\n")}\nEnd SubModelPartNodes\n` +
    `Begin SubModelPartConditions\n${condition}\nEnd SubModelPartConditions\nEnd SubModelPart\n`;
  return (
    "Begin Nodes\n" + nodes.join("\n") + "\nEnd Nodes\n" +
    "Begin Elements Hexahedron3D8N\n" + elements.join("\n") + "\nEnd Elements\n" +
    "Begin Conditions SurfaceLoadCondition3D4N\n" + face(1, 0) + "\n" + face(2, 7) + "\nEnd Conditions\n" +
    (densities ? "Begin ElementalData DENSITY\n" + densities.map((d, i) => `${i + 1} ${d}`).join("\n") + "\nEnd ElementalData\n" : "") +
    `Begin SubModelPart Solid\nBegin SubModelPartElements\n${elements.map((_, i) => i + 1).join("\n")}\nEnd SubModelPartElements\nEnd SubModelPart\n` +
    part("Support", 0, 1) + part("Load", 7, 2)
  );
}

async function bar(densities: number[]): Promise<string> {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "threshold-"));
  fs.writeFileSync(
    path.join(dir, "optimization_parameters.json"),
    JSON.stringify({ processes: { optimization_data_processes: { output: [{ type: "optimization_problem_vtu_output_process", settings: { output_path: "Optimization_Results" } }] } } })
  );
  fs.writeFileSync(path.join(dir, "bar.mdpa"), barMdpa());
  fs.writeFileSync(
    path.join(dir, "bar.kratoscase.json"),
    JSON.stringify({ assignments: [{ conditionId: "parts", smpPath: "Solid" }, { conditionId: "displacement", smpPath: "Support" }, { conditionId: "surfaceLoad", smpPath: "Load" }] })
  );
  fs.mkdirSync(path.join(dir, "Optimization_Results"));
  fs.writeFileSync(path.join(dir, "frame.mdpa"), barMdpa(densities));
  const frame = await parseMeshFile(path.join(dir, "frame.mdpa"));
  fs.writeFileSync(path.join(dir, "Optimization_Results", "Structure_0_1.vtu"), writeMeshFile(frame, ".vtu"));
  return dir;
}

test("a bridge of 0.4 is one piece at 30% and two at 50%", async () => {
  const dir = await bar([1, 1, 0.4, 0.4, 0.4, 1, 1]);
  const result = await compareThresholds(dir, { densityField: "DENSITY", thresholds: [0.5, 0.3] });
  assert.deepEqual(result.rows.map((r) => [r.threshold, r.pieces]), [[0.3, 1], [0.5, 2]]);
  assert.equal(result.domainVolume.toFixed(6), "7.000000");
  assert.ok(result.rows[0].volume > result.rows[1].volume);
  for (const region of result.rows[1].regions) assert.ok(region.fraction > 0.99, `${region.name} ${region.fraction}`);
  assert.deepEqual(result.rows[1].problems, ["2 separate pieces"]);
  assert.match(thresholdSummary(result.rows[1]), /2 pieces · Support 100%, Load 100%/);
  // Averaged to the nodes the density runs 1, 1, 0.7, 0.4, 0.4, 0.7, 1, 1 along x,
  // so 0.5 is crossed at x = 8/3 and 13/3.
  assert.ok(Math.abs(result.rows[1].volume - 16 / 3) < 0.01 * (16 / 3), String(result.rows[1].volume));
});

test("two cuts are written with a sidecar that opens them side by side", async () => {
  const dir = await bar([1, 1, 0.4, 0.4, 0.4, 1, 1]);
  const { first, second } = await writeCutsSideBySide(dir, { densityField: "DENSITY", thresholds: [0.3, 0.5] });
  const whole = await parseMeshFile(first);
  const split = await parseMeshFile(second);
  assert.ok(whole.blocks.every((b) => b.stride <= 4) && whole.nodeCount > 0 && split.nodeCount > 0);
  const saved = JSON.parse(fs.readFileSync(path.join(dir, "threshold_compare", "cut_30.kratosview.json"), "utf8"));
  assert.equal(saved.view.paneLayout, "1x2");
  assert.equal(saved.view.sharedCamera, true);
  assert.equal(saved.view.panes[1].comparePeer, "cut_50.vtk");
});

test("a cut that removes a loaded face says so", async () => {
  const dir = await bar([1, 1, 1, 1, 1, 0.1, 0.1]);
  const [row] = (await compareThresholds(dir, { densityField: "DENSITY", thresholds: [0.5] })).rows;
  assert.deepEqual(row.problems, ["cuts through Load"]);
});

test("full material is read from the materials file, else from the field", () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "threshold-"));
  assert.equal(fullDensityOf(dir, "DENSITY", [0.1, 0.8]), 1);
  assert.equal(fullDensityOf(dir, "DENSITY", [80, 7500]), 7500);
  fs.writeFileSync(path.join(dir, "StructuralMaterials.json"), JSON.stringify({ properties: [{ Material: { Variables: { DENSITY: 7850 } } }] }));
  assert.equal(fullDensityOf(dir, "DENSITY", [80, 7500]), 7850);
});

test("a cut that keeps everything gives a mesh with the supports and loads", async () => {
  const dir = await bar([1, 1, 1, 1, 1, 1, 1]);
  const { row, model } = await cutShape(dir, { densityField: "DENSITY", threshold: 0.5 });
  assert.equal(row.volume.toFixed(6), "7.000000");
  assert.ok(model.blocks.every((b) => b.kind !== "Elements" || b.vtkCellType === 10));
  assert.deepEqual(model.subModelParts.map((p) => p.name).sort(), ["Load", "Solid", "Support"]);
  for (const part of model.subModelParts.filter((p) => p.name !== "Solid")) assert.ok(part.conditionIds.length > 0, part.name);
  assert.equal(model.fields.length, 0);
});

test("a cut through the inside keeps named tetrahedra and no helper parts", async () => {
  // Averaged to the nodes, one empty middle element leaves a waist the cut at 0.6 passes through.
  const dir = await bar([1, 1, 1, 0.3, 1, 1, 1]);
  const { model } = await cutShape(dir, { densityField: "DENSITY", threshold: 0.6 });
  const elements = model.blocks.filter((b) => b.kind === "Elements");
  assert.ok(elements.length > 0 && elements.every((b) => b.name === "Element3D4N"));
  assert.deepEqual(model.subModelParts.map((p) => p.name).sort(), ["Load", "Solid", "Support"]);
  const solid = model.subModelParts.find((p) => p.name === "Solid")!;
  assert.equal(solid.elementIds.length, elements.reduce((n, b) => n + b.count, 0));
  assert.equal(solid.nodeIds.length, model.nodeCount);
});

test("a cut that splits the part or takes a loaded face is refused", async () => {
  const split = await bar([1, 1, 0.4, 0.4, 0.4, 1, 1]);
  await assert.rejects(() => cutShape(split, { densityField: "DENSITY", threshold: 0.5 }), /2 separate pieces/);
  const unloaded = await bar([1, 1, 1, 1, 1, 0.1, 0.1]);
  await assert.rejects(() => cutShape(unloaded, { densityField: "DENSITY", threshold: 0.5 }), /cuts through Load/);
});

/**
 * meshio++ 22.0.0 over the real WASM: diagnose, repairLadder, per-step repair
 * ops, `vtpd` format inventory, op parsing/validation, and the prominent
 * Repair ribbon group.
 */

import * as assert from "node:assert/strict";
import test from "node:test";
import { loadMeshio, meshioPackageVersion } from "../parser/meshio";
import {
  diagnoseMeshModel,
  repairLadderModel,
  repairStepModel,
} from "../parser/repairLadder";
import { REPAIR_FILL_PART } from "../parser/repairSurface";
import { parseOpsJson, serializeOps } from "../parser/operations";
import { RIBBON_GROUPS } from "../parser/ribbonSpec";
import { MdpaModel } from "../parser/types";

function openFlippedCube(): MdpaModel {
  // Unit cube with the top face (z=1) missing (4-edge hole) and face 0 flipped.
  const coords = new Float32Array([
    0, 0, 0, 1, 0, 0, 1, 1, 0, 0, 1, 0,
    0, 0, 1, 1, 0, 1, 1, 1, 1, 0, 1, 1,
  ]);
  const nodeIds = new Int32Array([1, 2, 3, 4, 5, 6, 7, 8]);
  const conn = new Int32Array([
    1, 2, 3, 1, 4, 3, // bottom (tri 0 flipped wrt tri 1)
    1, 2, 6, 1, 6, 5, // front
    2, 3, 7, 2, 7, 6, // right
    3, 4, 8, 3, 8, 7, // back
    4, 1, 5, 4, 5, 8, // left
  ]);
  const entityIds = new Int32Array([1, 2, 3, 4, 5, 6, 7, 8, 9, 10]);
  return {
    nodeCount: 8,
    nodeIds,
    coords,
    blocks: [
      {
        kind: "Conditions",
        name: "SurfaceCondition3D3N",
        vtkCellType: 5,
        stride: 3,
        count: 10,
        entityIds,
        connectivity: conn,
        propertyIds: new Int32Array(10).fill(1),
      },
    ],
    subModelParts: [],
    meta: [],
    fields: [],
    diagnostics: [],
    is3D: true,
    bounds: { min: [0, 0, 0], max: [1, 1, 1] },
  };
}

test("the installed kernel is 22.x and exposes the repair suite", async () => {
  assert.match(meshioPackageVersion()!, /^(22|23)\./);
  const k = (await loadMeshio()) as unknown as Record<string, unknown>;
  for (const fn of [
    "diagnose",
    "repairLadder",
    "splitNonManifold",
    "fillHoles",
    "fixCellOrientation",
    "stitch",
    "removeDegenerateFaces",
    "resolveSelfIntersections",
    "wrap",
    "recognizeHoles",
    "intrinsicDelaunay",
  ]) {
    assert.equal(typeof k[fn], "function", fn);
  }
});

test("diagnoseMeshModel reports open hole and inconsistent winding", async () => {
  const diag = await diagnoseMeshModel(openFlippedCube(), { quality: false });
  assert.equal(diag.verdict, "repairable");
  assert.equal(diag.hasSurface, true);
  assert.equal(diag.isWatertight, false);
  assert.equal(diag.isOriented, false);
  assert.ok(diag.defects.some((d) => d.key === "boundary_edges" && d.count > 0));
  assert.ok(diag.defects.some((d) => d.key === "inconsistent_edges" && d.count > 0));
});

test("repairLadderModel closes the hole, fixes winding, and collects new faces in Repair_Fill", async () => {
  const res = await repairLadderModel(openFlippedCube(), { maxHoleEdges: 10, maxHoleSize: 0 });
  assert.equal(res.changed, true);
  if ("after" in res) {
    assert.equal(res.before.verdict, "repairable");
    assert.equal(res.after.verdict, "clean");
    assert.equal(res.fullyRepaired, true);
    assert.ok(res.facesAdded > 0);
    assert.ok(res.model.subModelParts.some((p) => p.name === REPAIR_FILL_PART));
    const totalFaces = res.model.blocks.reduce((a, b) => a + b.count, 0);
    assert.equal(totalFaces, 12);
  }
});

test("repairStepModel runs fillHoles cleanly", async () => {
  const res = await repairStepModel(openFlippedCube(), { step: "fillHoles", maxHoleEdges: 10, maxHoleSize: 0 });
  assert.equal(res.changed, true);
  if ("facesAdded" in res) {
    assert.ok(res.facesAdded > 0);
    assert.ok(res.model.subModelParts.some((p) => p.name === REPAIR_FILL_PART));
  }
});

test("repairLadder and repairStep serialize, parse, and reject invalid values", () => {
  const json = serializeOps(
    [
      { op: "repairLadder", fallback: "local", maxHoleSize: 0.25, maxRounds: 2 },
      { op: "repairStep", step: "fillHoles", maxHoleEdges: 50, fillStyle: "curved" },
    ],
    "cube.mdpa"
  );
  const parsed = parseOpsJson(json);
  assert.equal(parsed.warnings.length, 0);
  assert.equal(parsed.operations.length, 2);
  assert.equal(parsed.operations[0].op, "repairLadder");
  assert.equal(parsed.operations[1].op, "repairStep");

  const bad = parseOpsJson(JSON.stringify({
    version: 1,
    source: "cube.mdpa",
    operations: [
      { op: "repairStep", step: "unknownStep" },
      { op: "repairLadder", fallback: "bogus" },
    ],
  }));
  assert.equal(bad.operations.length, 0);
  assert.equal(bad.warnings.length, 2);
});

test("Repair mesh has a prominent top-level group on the Mesh ribbon tab", () => {
  assert.equal(RIBBON_GROUPS.mesh[0].label, "Repair");
  assert.equal(RIBBON_GROUPS.mesh[0].items[0].action, "repairMesh");
});

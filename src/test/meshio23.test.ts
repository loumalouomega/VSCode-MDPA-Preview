/**
 * meshio++ 23.0.0 over the real WASM: `delaunay3d` (mesh_derive / kernelOps)
 * and `adaptSurface` (adopting mesh_transform op).
 */

import * as assert from "node:assert/strict";
import test from "node:test";
import { loadMeshio, meshioPackageVersion } from "../parser/meshio";
import { deriveMesh } from "../parser/deriveMesh";
import { applyOpAsync, parseOpsJson } from "../parser/operations";
import { MdpaModel } from "../parser/types";

function unitCubePoints(): MdpaModel {
  const coords = new Float32Array([
    0, 0, 0, 1, 0, 0, 1, 1, 0, 0, 1, 0,
    0, 0, 1, 1, 0, 1, 1, 1, 1, 0, 1, 1,
  ]);
  return {
    nodeIds: new Int32Array([1, 2, 3, 4, 5, 6, 7, 8]),
    coords,
    nodeCount: 8,
    meta: [],
    is3D: true,
    bounds: { min: [0, 0, 0], max: [1, 1, 1] },
    blocks: [],
    subModelParts: [],
    fields: [],
    diagnostics: [],
  };
}

function unitSquareSurface(): MdpaModel {
  // Two large triangles covering [0, 2] x [0, 2] in the xy plane.
  return {
    nodeIds: new Int32Array([1, 2, 3, 4]),
    coords: new Float32Array([
      0, 0, 0,
      2, 0, 0,
      2, 2, 0,
      0, 2, 0,
    ]),
    nodeCount: 4,
    meta: [],
    is3D: false,
    bounds: { min: [0, 0, 0], max: [2, 2, 0] },
    blocks: [{
      kind: "Elements",
      name: "Triangle2D3N",
      vtkCellType: 5,
      count: 2,
      stride: 3,
      connectivity: new Int32Array([1, 2, 3, 1, 3, 4]),
      entityIds: new Int32Array([1, 2]),
      propertyIds: new Int32Array([1, 1]),
    }],
    subModelParts: [{
      name: "Skin",
      path: "Skin",
      nodeIds: new Int32Array([1, 2, 3, 4]),
      elementIds: new Int32Array([1, 2]),
      conditionIds: new Int32Array([]),
      geometryIds: new Int32Array([]),
      constraintIds: new Int32Array([]),
      children: [],
    }],
    fields: [],
    diagnostics: [],
  };
}

test("the installed kernel is 23.x and exposes delaunay3d and adaptSurface", async () => {
  assert.match(meshioPackageVersion()!, /^23\./);
  const k = (await loadMeshio()) as unknown as Record<string, unknown>;
  assert.equal(typeof k.delaunay3d, "function");
  assert.equal(typeof k.adaptSurface, "function");
});

test("delaunay3d derives a tetrahedral volume mesh from 3D points", async () => {
  const out = await deriveMesh(unitCubePoints(), { kind: "delaunay3d" });
  const tetBlocks = out.model.blocks.filter((b) => b.vtkCellType === 10);
  const tetCount = tetBlocks.reduce((s, b) => s + b.entityIds.length, 0);
  assert.ok(tetCount >= 5, `expected >= 5 tetrahedra, got ${tetCount}`);
  assert.match(out.summary, /Delaunay tetrahedralization:/);
});

test("adaptSurface refines a coarse triangle surface in place via applyOpAsync", async () => {
  const parsed = parseOpsJson(JSON.stringify({
    version: 1,
    source: "square.mdpa",
    operations: [{ op: "adaptSurface", hmax: 0.6, hmin: 0.1 }],
  }));
  assert.equal(parsed.warnings.length, 0, parsed.warnings.join("; "));
  assert.equal(parsed.operations.length, 1);
  const out = await applyOpAsync(unitSquareSurface(), parsed.operations[0]);
  assert.ok(!out.noop, `expected adaptSurface to refine, got noop: ${out.message}`);
  const triCount = out.model.blocks.reduce((s, b) => s + b.entityIds.length, 0);
  assert.ok(triCount > 2, `expected > 2 triangles after refinement, got ${triCount}`);
  assert.match(out.message ?? "", /Adapted 2 →/);
});

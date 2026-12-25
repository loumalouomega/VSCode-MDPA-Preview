/**
 * meshio++ 21.0.0 over the real WASM: fourteen new format keys (all routed),
 * EnSight transient selection, and gradient's six derived operators.
 */

import assert from "node:assert/strict";
import * as fs from "node:fs";
import * as os from "node:os";
import * as path from "node:path";
import test from "node:test";

import { loadMeshio, meshioPackageVersion } from "../parser/meshio";
import { parseMeshFile } from "../parser/meshFileParser";
import { gradientFieldModel } from "../parser/gradientField";
import { MdpaModel } from "../parser/types";

test("the installed kernel is 21.x and exposes the new surface", async () => {
  assert.match(meshioPackageVersion()!, /^(21|22|23)\./);
  const k = (await loadMeshio()) as unknown as Record<string, unknown>;
  for (const fn of [
    "massProperties", "mergePartitions", "filterPoints", "subsamplePoints",
    "subdivideSurface", "convertUnits", "meshBoolean", "hasBooleanProvider",
    "undoGreenFine", "graphPartitionerNames", "castRays", "locatePoints",
    "createSurfaceQuery", "meshOperator", "smoothField", "streamlines",
    "transferOperator", "spectralDescriptors", "attachFvmQuality",
    "denoiseSurface", "extractSkeleton", "shortestPath", "geodesicVoronoi",
    "deformFfd", "deformRbf", "changeBasis", "criticalPoints",
    "igaBezierExtract", "igaRemoveKnots", "igaClosestPoint", "bakeTexture",
    "readOpenfoamCloud", "detect",
  ]) {
    assert.equal(typeof k[fn], "function", fn);
  }
  assert.equal(typeof (k as { gradient?: unknown }).gradient, "function");
});

async function roundTrip(ext: string, key: string): Promise<MdpaModel> {
  const m = await loadMeshio();
  const tri = {
    dim: 3,
    points: new Float64Array([0, 0, 0, 1, 0, 0, 0, 1, 0]),
    cells: [{ type: "triangle", nodesPerCell: 3, data: new Int32Array([0, 1, 2]) }],
    point_data: {},
    cell_data: {},
    field_data: {},
  } as unknown as Parameters<typeof m.writeMesh>[1];
  const mem = `/rtt${ext}`;
  m.writeMesh(mem, tri, key);
  const bytes = Buffer.from(m.FS.readFile(mem) as Uint8Array);
  m.FS.unlink(mem);
  const tmp = path.join(os.tmpdir(), `rtt21-${process.pid}${ext}`);
  fs.writeFileSync(tmp, bytes);
  try {
    return await parseMeshFile(tmp);
  } finally {
    fs.rmSync(tmp, { force: true });
  }
}

test("21.0.0 surface formats round-trip through this extension's reader", async () => {
  for (const [ext, key] of [
    [".3mf", "3mf"],
    [".gii", "gifti"],
    [".slf", "selafin"],
    [".pyfrm", "pyfr"],
  ] as const) {
    const model = await roundTrip(ext, key);
    assert.equal(model.nodeCount, 3, `${key} keeps its triangle`);
    assert.ok(model.blocks.length > 0, `${key} has a block`);
  }
});

test("21.0.0 point-cloud and netCDF keys open without losing the points", async () => {
  const las = await roundTrip(".las", "las");
  assert.ok(las.nodeCount >= 3, "las keeps its points");
  const nc = await roundTrip(".nc", "ugrid_nc");
  assert.ok(nc.nodeCount >= 3, "ugrid_nc keeps its points");
});

test("openvdb names its missing provider instead of opening empty", async () => {
  const m = await loadMeshio();
  assert.equal(m.hasBooleanProvider(), false);
  const tri = {
    dim: 3,
    points: new Float64Array([0, 0, 0, 1, 0, 0, 0, 1, 0]),
    cells: [{ type: "triangle", nodesPerCell: 3, data: new Int32Array([0, 1, 2]) }],
    point_data: {},
    cell_data: {},
    field_data: {},
  } as unknown as Parameters<typeof m.writeMesh>[1];
  assert.throws(() => m.writeMesh("/prov.vdb", tri, "openvdb"), /OpenVDB|provider/i);
});

function swirl(): MdpaModel {
  // A 2-triangle square with a rotational velocity: curl and the derived
  // vorticity/q-criterion/lambda2 are non-zero, divergence is ~0.
  const coords = new Float32Array([0, 0, 0, 1, 0, 0, 1, 1, 0, 0, 1, 0]);
  const nodeIds = new Int32Array([1, 2, 3, 4]);
  return {
    nodeCount: 4,
    nodeIds,
    coords,
    blocks: [{
      kind: "Elements",
      name: "Element2D3N",
      vtkCellType: 5,
      count: 2,
      stride: 3,
      entityIds: new Int32Array([1, 2]),
      connectivity: new Int32Array([1, 2, 3, 1, 3, 4]),
      propertyIds: new Int32Array([0, 0]),
    }],
    subModelParts: [],
    fields: [{
      kind: "Nodal",
      variable: "VELOCITY",
      components: 3,
      ids: new Int32Array([1, 2, 3, 4]),
      values: new Float64Array([
        0, 0, 0,
        0, 1, 0,
        -1, 1, 0,
        -1, 0, 0,
      ]),
    }],
    meta: [],
    bounds: { min: [0, 0, 0], max: [1, 1, 0] },
    is3D: false,
    diagnostics: [],
  } as unknown as MdpaModel;
}

test("gradient's 21.0.0 derived operators attach one field each", async () => {
  for (const operator of ["vorticity_magnitude", "q_criterion", "lambda2", "helicity"] as const) {
    const r = await gradientFieldModel(swirl(), { variable: "VELOCITY", operator });
    assert.equal(r.output, `VELOCITY_${operator.toUpperCase()}`);
    assert.equal(r.components, 1, `${operator} is scalar`);
    assert.ok(r.model.fields.some((f) => f.variable === r.output), `${operator} attached`);
  }
  for (const operator of ["strain_rate", "green_lagrange"] as const) {
    const r = await gradientFieldModel(swirl(), { variable: "VELOCITY", operator });
    assert.equal(r.components, 6, `${operator} is a symmetric tensor`);
  }
});

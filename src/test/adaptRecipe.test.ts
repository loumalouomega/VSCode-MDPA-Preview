import * as assert from "node:assert/strict";
import * as fs from "node:fs/promises";
import * as os from "node:os";
import * as path from "node:path";
import { test } from "node:test";
import { meshAdapt } from "../mcp/tools";
import { adaptToResultRecipe } from "../parser/adaptRecipe";
import type { MdpaModel } from "../parser/types";
import { writeMdpa } from "../parser/writers/mdpaWriter";

function makeLShapedTriMesh(n = 6): MdpaModel {
  // Unit square [0,1]^2 minus [0.5,1]x[0.5,1] (L-shaped domain with re-entrant corner at (0.5, 0.5))
  const step = 1 / n;
  const half = Math.floor(n / 2);
  const nodeMap = new Map<string, number>();
  const nodeIds: number[] = [];
  const coords: number[] = [];
  const fieldVals: number[] = [];

  const getNode = (ix: number, iy: number): number => {
    const k = `${ix},${iy}`;
    let id = nodeMap.get(k);
    if (id !== undefined) return id;
    id = nodeIds.length + 1;
    nodeMap.set(k, id);
    const x = ix * step;
    const y = iy * step;
    nodeIds.push(id);
    coords.push(x, y, 0);
    // Singular-like solution peaking in curvature at re-entrant corner (0.5, 0.5)
    const r = Math.hypot(x - 0.5, y - 0.5) + 0.02;
    fieldVals.push(Math.pow(r, 0.5));
    return id;
  };

  const triIds: number[] = [];
  const triConn: number[] = [];
  const edgeIds: number[] = [];
  const edgeConn: number[] = [];
  let eid = 1;
  let cid = 1;

  for (let iy = 0; iy < n; iy++) {
    for (let ix = 0; ix < n; ix++) {
      if (ix >= half && iy >= half) continue; // cutout
      const n00 = getNode(ix, iy);
      const n10 = getNode(ix + 1, iy);
      const n11 = getNode(ix + 1, iy + 1);
      const n01 = getNode(ix, iy + 1);
      triIds.push(eid++, eid++);
      triConn.push(n00, n10, n11, n00, n11, n01);

      if (iy === 0) {
        edgeIds.push(cid++);
        edgeConn.push(n00, n10);
      }
    }
  }

  return {
    nodeIds: Int32Array.from(nodeIds),
    coords: Float32Array.from(coords),
    nodeCount: nodeIds.length,
    blocks: [
      {
        kind: "Elements",
        name: "Element2D3N",
        entityIds: Int32Array.from(triIds),
        propertyIds: new Int32Array(triIds.length).fill(1),
        connectivity: Int32Array.from(triConn),
        count: triIds.length,
        stride: 3,
      },
      {
        kind: "Conditions",
        name: "LineCondition2D2N",
        entityIds: Int32Array.from(edgeIds),
        propertyIds: new Int32Array(edgeIds.length).fill(1),
        connectivity: Int32Array.from(edgeConn),
        count: edgeIds.length,
        stride: 2,
      },
    ],
    subModelParts: [
      {
        name: "Bottom",
        path: "Bottom",
        nodeIds: Int32Array.from([]),
        elementIds: Int32Array.from([]),
        conditionIds: Int32Array.from(edgeIds),
        geometryIds: Int32Array.from([]),
        constraintIds: Int32Array.from([]),
        children: [],
      },
    ],
    meta: [],
    is3D: false,
    fields: [
      {
        kind: "Nodal",
        variable: "TEMP",
        components: 1,
        ids: Int32Array.from(nodeIds),
        values: Float64Array.from(fieldVals),
      },
    ],
    constraints: [],
    diagnostics: [],
    bounds: { min: [0, 0, 0], max: [1, 1, 0] },
  };
}

test("adaptToResultRecipe concentrates elements at re-entrant corner and preserves boundary parts", async () => {
  const m = makeLShapedTriMesh(6);
  const res = await adaptToResultRecipe(m, {
    variable: "TEMP",
    mode: "error",
    hMin: 0.04,
    hMax: 0.3,
    targetElements: 120,
    sourceResultHash: "deadbeef",
  });

  assert.ok(res.metricBounds.actualMin >= 0.04 - 1e-9);
  assert.ok(res.metricBounds.actualMax <= 0.3 + 1e-9);
  assert.equal(res.sourceResultHash, "deadbeef");
  assert.equal(res.sizeMap.kind, "cad-preview-size-map");
  assert.equal(res.sizeMap.points.length, m.nodeCount);

  // Check size map concentrates smaller sizes near (0.5, 0.5) than at (0.0, 0.0)
  const nearCorner = res.sizeMap.points.find((p) => Math.hypot(p.x - 0.5, p.y - 0.5) < 0.05)!;
  const farCorner = res.sizeMap.points.find((p) => Math.hypot(p.x, p.y) < 0.05)!;
  assert.ok(nearCorner && farCorner);
  assert.ok(nearCorner.h <= farCorner.h, `expected nearCorner.h (${nearCorner.h}) <= farCorner.h (${farCorner.h})`);

  // Boundary SubModelPart survives non-empty
  const bottom = res.subModelParts.find((s) => s.path === "Bottom");
  assert.ok(bottom && bottom.conditions > 0, "Bottom boundary SubModelPart must survive non-empty");
  assert.ok(res.elementCounts.after > 0);
});

test("mesh_adapt MCP tool writes adapted mesh and CAD-Preview size map with hash", async () => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), "adapt-recipe-"));
  const inPath = path.join(dir, "lshape.mdpa");
  const outPath = path.join(dir, "lshape_adapted.mdpa");
  const sizeMapPath = path.join(dir, "lshape.sizemap.json");
  await fs.writeFile(inPath, writeMdpa(makeLShapedTriMesh(6)), "utf8");

  const res = (await meshAdapt({
    path: inPath,
    outputPath: outPath,
    variable: "TEMP",
    hMin: 0.04,
    hMax: 0.3,
    targetElements: 100,
    sizeMapPath,
  })) as {
    outputPath: string;
    sizeMapPath: string;
    sourceResultHash: string;
    elementCounts: { before: number; after: number; target?: number };
    subModelParts: Array<{ path: string; conditions: number }>;
  };

  assert.ok(res.sourceResultHash && res.sourceResultHash.length === 64);
  const adaptedStat = await fs.stat(res.outputPath);
  assert.ok(adaptedStat.size > 0);
  const sizeMap = JSON.parse(await fs.readFile(res.sizeMapPath, "utf8"));
  assert.equal(sizeMap.kind, "cad-preview-size-map");
  assert.equal(sizeMap.sourceResultHash, res.sourceResultHash);

  await fs.rm(dir, { recursive: true, force: true });
});

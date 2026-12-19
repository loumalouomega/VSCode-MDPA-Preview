/** Block-wise bounded MDPA preview reader (roadmap item 2). */
import assert from "node:assert/strict";
import * as fs from "node:fs";
import * as os from "node:os";
import * as path from "node:path";
import test from "node:test";

import { streamMdpaPreview } from "../parser/mdpaBlockReader";
import { parseMdpaFile } from "../parser/mdpaParser";
import { summarizeMeshFile } from "../parser/meshSummary";
import { lodSurface } from "../parser/lodSurface";

function withTmp(fn: (dir: string) => Promise<void>): Promise<void> {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "mdpa-block-reader-"));
  return fn(dir).finally(() => fs.rmSync(dir, { recursive: true, force: true }));
}

function writeHexGrid(p: string, n: number): void {
  const fd = fs.openSync(p, "w");
  const idx = (i: number, j: number, k: number) => i + j * (n + 1) + k * (n + 1) * (n + 1) + 1;
  fs.writeSync(fd, "Begin Nodes\n");
  for (let k = 0; k <= n; k++) {
    for (let j = 0; j <= n; j++) {
      for (let i = 0; i <= n; i++) fs.writeSync(fd, `${idx(i, j, k)} ${i} ${j} ${k}\n`);
    }
  }
  fs.writeSync(fd, "End Nodes\nBegin Elements Element3D8N\n");
  let c = 1;
  for (let k = 0; k < n; k++) {
    for (let j = 0; j < n; j++) {
      for (let i = 0; i < n; i++, c++) {
        const q = [
          idx(i, j, k), idx(i + 1, j, k), idx(i + 1, j + 1, k), idx(i, j + 1, k),
          idx(i, j, k + 1), idx(i + 1, j, k + 1), idx(i + 1, j + 1, k + 1), idx(i, j + 1, k + 1),
        ];
        fs.writeSync(fd, `${c} 0 ${q.join(" ")}\n`);
      }
    }
  }
  fs.writeSync(fd, "End Elements\n");
  fs.closeSync(fd);
}

const RICH_MDPA = `Begin ModelPartData
// a comment whose block markers must not count
VALUE 1
End ModelPartData
Begin Properties 0
  Begin Table 3 CONSTANT
    TIME VALUE
    0.0 1.0
  End Table
End Properties
Begin Nodes
1 0 0 0
2 1 0 0
3 1 1 0
4 0 1 0
5 0 0 1
6 1 0 1
7 1 1 1
8 0 1 1
End Nodes
Begin Elements Element3D8N
1 0 1 2 3 4 5 6 7 8
End Elements
Begin Elements Element3D8N
2 0 1 2 3 4 5 6 7 8
End Elements
Begin Conditions LineCondition2D2N
10 0 1 2
End Conditions
Begin Geometries Geometry2D2N
20 1 2
End Geometries
Begin NodalData TEMP
1 0 1.5
2 1 2.5
End NodalData
Begin ElementalData STRESS
1 3.5
2 4.5
End ElementalData
Begin SubModelPart body
  Begin SubModelPartData
  INLET true
  End SubModelPartData
  Begin SubModelPartNodes
  1
  2
  End SubModelPartNodes
  Begin SubModelPart body_child
    Begin SubModelPartElements
    1
    End SubModelPartElements
  End SubModelPart
End SubModelPart
Begin Constraints
1
10 0 1 0 2
End Constraints
`;

test("block-wise reader matches the summary oracle and the full parse on a rich MDPA", async () => {
  await withTmp(async (dir) => {
    const p = path.join(dir, "rich.mdpa");
    fs.writeFileSync(p, RICH_MDPA);
    const full = await parseMdpaFile(p);
    const oracle = await summarizeMeshFile(p);
    const visitsSeen: string[] = [];
    const result = await streamMdpaPreview(p, {
      maxSampleCells: 100,
      maxSampleNodes: 100,
      onBlock: (v) => visitsSeen.push(`${v.type}:${v.rows}:${v.sampledRows}`),
    });

    // The summary is the same shape and numbers the header summary reports.
    assert.equal(result.totalNodes, full.nodeCount);
    assert.equal(result.summary.nodeCount, oracle.nodeCount);
    assert.equal(result.summary.cellCount, oracle.cellCount);
    assert.deepEqual(result.summary.blocks, oracle.blocks);
    assert.deepEqual(result.summary.pointDataNames, oracle.pointDataNames);
    assert.deepEqual(result.summary.cellDataNames, oracle.cellDataNames);
    assert.deepEqual(result.summary.fieldDataNames, oracle.fieldDataNames);
    assert.deepEqual(result.summary.regions, oracle.regions);
    assert.deepEqual(result.summary.notes, oracle.notes);
    assert.equal(result.summary.exact, true);
    assert.equal(result.truncated, false);

    // Top-level blocks are visited in file order and the Properties-nested
    // Table did not become a block of its own.
    assert.deepEqual(result.visits.map((v) => v.type), [
      "ModelPartData", "Properties", "Nodes", "Elements", "Elements",
      "Conditions", "Geometries", "NodalData", "ElementalData", "SubModelPart", "Constraints",
    ]);
    assert.deepEqual(visitsSeen, [
      "ModelPartData:1:0", "Properties:2:0", "Nodes:8:8", "Elements:1:1", "Elements:1:1",
      "Conditions:1:1", "Geometries:1:1", "NodalData:2:0", "ElementalData:2:0",
      "SubModelPart:4:0", "Constraints:2:0",
    ]);
    assert.ok(!result.visits.some((v) => v.type === "Table"), "the nested Table is not a top-level block");
    for (const v of result.visits) assert.ok(v.bytesRead > 0);

    // Sampled geometry keeps the full parse's cell arrays and referenced rows.
    const sampled = result.model;
    assert.ok(sampled);
    assert.equal(result.sampledCells, full.blocks.reduce((n, b) => n + b.count, 0));
    assert.equal(result.sampledNodes, sampled.nodeCount);
    assert.equal(sampled.nodeCount, full.nodeCount);
    for (let i = 0; i < full.blocks.length; i++) {
      const got: import("../parser/types").EntityBlock = sampled.blocks[i];
      const want: import("../parser/types").EntityBlock = full.blocks[i];
      assert.equal(got.kind, want.kind);
      assert.equal(got.name, want.name);
      assert.equal(got.count, want.count);
      assert.equal(got.stride, want.stride);
      assert.deepEqual([...got.entityIds], [...want.entityIds]);
      assert.deepEqual([...got.connectivity], [...want.connectivity]);
    }
    assert.deepEqual([...sampled.nodeIds], [...full.nodeIds]);
    assert.deepEqual([...sampled.coords], [...full.coords]);
  });
});

test("block-wise reader caps sample rows but counts every cell and node", async () => {
  await withTmp(async (dir) => {
    const p = path.join(dir, "grid.mdpa");
    writeHexGrid(p, 8);
    const full = await parseMdpaFile(p);
    const result = await streamMdpaPreview(p, { maxSampleCells: 25, maxSampleNodes: 100_000 });
    const totalCells = full.blocks.reduce((n, b) => n + b.count, 0);
    assert.equal(result.totalNodes, full.nodeCount);
    assert.equal(result.totalCells, totalCells);
    assert.equal(result.summary.cellCount, totalCells);
    assert.ok(result.truncated, "the sample cap must report truncation");
    assert.ok(result.sampledCells > 0 && result.sampledCells <= 25);
    assert.ok(result.model);
    assert.ok(result.model!.blocks[0].count <= 25);
    // Sampled cells are the leading rows of the full block.
    assert.deepEqual(
      [...result.model!.blocks[0].entityIds],
      [...full.blocks[0].entityIds.subarray(0, result.sampledCells)]
    );
    assert.deepEqual(
      [...result.model!.blocks[0].connectivity],
      [...full.blocks[0].connectivity.subarray(0, result.sampledCells * 8)]
    );
    const elementsVisit = result.visits.find((v) => v.type === "Elements")!;
    assert.equal(elementsVisit.rows, totalCells);
    assert.equal(elementsVisit.sampledRows, 25);
    assert.equal(result.visits.find((v) => v.type === "Nodes")!.sampledRows, full.nodeCount);
  });
});

test("node cap truncates node sample independently of cell counts", async () => {
  await withTmp(async (dir) => {
    const p = path.join(dir, "grid.mdpa");
    writeHexGrid(p, 8);
    const full = await parseMdpaFile(p);
    const result = await streamMdpaPreview(p, { maxSampleCells: 512, maxSampleNodes: 20 });
    assert.equal(result.totalNodes, full.nodeCount);
    assert.equal(result.totalCells, 512);
    assert.equal(result.truncated, true);
    const nodesVisit = result.visits.find((v) => v.type === "Nodes")!;
    assert.equal(nodesVisit.rows, full.nodeCount);
    assert.equal(nodesVisit.sampledRows, 20);
  });
});

test("block-wise reader reports progress and cancels between chunks", async () => {
  await withTmp(async (dir) => {
    const p = path.join(dir, "grid.mdpa");
    writeHexGrid(p, 12);
    const finalProgress: number[] = [];
    const result = await streamMdpaPreview(p, {
      chunkBytes: 2048,
      progressEveryBytes: 1024,
      onProgress: (read, total) => finalProgress.push(read === total ? read : -1),
    });
    assert.equal(result.bytesRead, fs.statSync(p).size);
    assert.equal(result.fileSize, fs.statSync(p).size);
    assert.ok(finalProgress[finalProgress.length - 1] > 0, "final progress reports the whole file");

    const ac = new AbortController();
    await assert.rejects(
      streamMdpaPreview(p, {
        chunkBytes: 1024,
        progressEveryBytes: 1024,
        onProgress: () => ac.abort(),
        signal: ac.signal,
      }),
      /cancelled/
    );
    await assert.rejects(streamMdpaPreview(p, { signal: AbortSignal.abort() }), /cancelled/);
  });
});

test("the sampled geometry feeds the real LOD decimator", async () => {
  await withTmp(async (dir) => {
    const p = path.join(dir, "grid.mdpa");
    writeHexGrid(p, 6);
    const result = await streamMdpaPreview(p, { maxSampleCells: 100, maxSampleNodes: 10_000 });
    assert.ok(result.model);
    const lod = await lodSurface(result.model!);
    assert.ok(lod.sourceFaces > 0);
    assert.ok(lod.keptFaces > 0);
    assert.ok(lod.triangles.length % 3 === 0);
    assert.ok(lod.points.length % 3 === 0);
  });
});

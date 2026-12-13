import { test } from "node:test";
import assert from "node:assert/strict";
import * as fs from "node:fs";
import * as path from "node:path";
import { surfaceDefects } from "../parser/surfaceDefectsHost";
import { surfaceDefects as surfaceDefectsTs } from "../parser/surfaceDefects";
import { isMdpaWasmAvailable, loadMdpaWasm } from "../parser/mdpaWasm";
import { parseMdpaTs } from "../parser/mdpaParser";
import { VtkCellType as C } from "../parser/geometryMap";
import type { EntityBlock, MdpaModel } from "../parser/types";

// Roadmap item 87, Phase 3d: the Rust defect walk must return exactly what the
// TypeScript walk does (same edges, same order, same flagged faces).

const available = isMdpaWasmAvailable() && !!loadMdpaWasm()?.WasmSurfaceDefects;
const opts = { skip: available ? false : "mdpa-core WASM with WasmSurfaceDefects not built" };

function block(kind: EntityBlock["kind"], type: number, stride: number, conn: number[], firstId = 1): EntityBlock {
  const count = conn.length / stride;
  return {
    kind, name: `${kind}${type}`, vtkCellType: type, count, stride,
    entityIds: Int32Array.from({ length: count }, (_, i) => firstId + i),
    propertyIds: undefined, connectivity: Int32Array.from(conn),
  };
}

function model(pts: number[][], blocks: EntityBlock[]): MdpaModel {
  const coords = new Float32Array(pts.length * 3);
  pts.forEach((p, i) => coords.set(p, i * 3));
  return {
    nodeCount: pts.length, nodeIds: Int32Array.from({ length: pts.length }, (_, i) => i + 1), coords, blocks,
    subModelParts: [], meta: [], fields: [], diagnostics: [], is3D: true, bounds: { min: [0, 0, 0], max: [3, 3, 1] },
  };
}

const grid: number[][] = [];
for (let j = 0; j < 4; j++) for (let i = 0; i < 4; i++) grid.push([i, j, 0]);
const id = (i: number, j: number): number => j * 4 + i + 1;

test("surface defects WASM matches TS: open sheet, flipped, non-manifold, degenerate", opts, () => {
  const tris: number[] = [];
  for (let j = 0; j < 3; j++) for (let i = 0; i < 3; i++) tris.push(id(i, j), id(i + 1, j), id(i + 1, j + 1), id(i, j), id(i + 1, j + 1), id(i, j + 1));
  const flipped = [...tris];
  flipped.splice(0, 3, id(0, 0), id(1, 1), id(1, 0)); // one triangle wound the other way
  const extra = [id(0, 0), id(1, 0), id(0, 0)]; // repeated node + zero area
  const fin = [id(0, 0), id(1, 0), id(1, 1)]; // third face on an existing edge (non-manifold)
  for (const [name, conn] of [["clean", tris], ["flipped", flipped], ["extra", [...tris, ...extra, ...fin]]] as const) {
    const m = model(grid, [block("Elements", C.TRIANGLE, 3, conn as number[])]);
    assert.deepEqual(surfaceDefects(m), surfaceDefectsTs(m), name);
  }
});

test("surface defects WASM matches TS: quads, mixed kinds, missing nodes, collinear", opts, () => {
  const m = model(grid, [
    block("Elements", C.QUAD, 4, [id(0, 0), id(1, 0), id(1, 1), id(0, 1), id(1, 0), id(2, 0), id(2, 1), id(1, 1)]),
    block("Conditions", C.TRIANGLE, 3, [id(0, 0), id(1, 0), id(2, 0), id(0, 0), id(99, 0) > 16 ? 99 : 1, id(1, 1)], 10),
    block("Conditions", C.QUADRATIC_TRIANGLE, 6, [id(2, 2), id(3, 2), id(3, 3), id(1, 1), id(1, 2), id(1, 3)], 40),
    block("Elements", C.TETRA, 4, [1, 2, 3, 6]),
  ]);
  assert.deepEqual(surfaceDefects(m), surfaceDefectsTs(m));
  const empty = model(grid, [block("Elements", C.TETRA, 4, [1, 2, 3, 6])]);
  assert.deepEqual(surfaceDefects(empty), surfaceDefectsTs(empty));
});

test("surface defects WASM matches TS on committed fixtures", opts, () => {
  const root = path.resolve(__dirname, "../../src/test/fixtures");
  const walk = (dir: string, out: string[]): string[] => {
    for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
      const f = path.join(dir, e.name);
      if (e.isDirectory()) walk(f, out);
      else if (e.name.endsWith(".mdpa")) out.push(f);
    }
    return out;
  };
  for (const f of walk(root, [])) {
    const m = parseMdpaTs(fs.readFileSync(f, "utf8"));
    assert.deepEqual(surfaceDefects(m), surfaceDefectsTs(m), f);
  }
});

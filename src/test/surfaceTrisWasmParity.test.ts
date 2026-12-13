import { test } from "node:test";
import assert from "node:assert/strict";
import * as fs from "node:fs";
import * as path from "node:path";
import { surfaceTriangles } from "../parser/writers/surfaceTrianglesHost";
import { surfaceTrianglesTs } from "../parser/writers/writerCommon";
import { isMdpaWasmAvailable, loadMdpaWasm } from "../parser/mdpaWasm";
import { parseMdpaTs } from "../parser/mdpaParser";
import { VtkCellType as C } from "../parser/geometryMap";
import type { EntityBlock, MdpaDiagnostic, MdpaModel } from "../parser/types";

// Roadmap item 87, Phase 3d: the Rust boundary walk must return exactly the
// triangles `surfaceTrianglesTs` does, in the same order.

const available = isMdpaWasmAvailable() && !!loadMdpaWasm()?.WasmSurfaceTris;
const opts = { skip: available ? false : "mdpa-core WASM with WasmSurfaceTris not built" };

function same(model: MdpaModel, o: { volumeOnly?: boolean }, where: string): void {
  const d1: MdpaDiagnostic[] = [];
  const d2: MdpaDiagnostic[] = [];
  assert.deepEqual(surfaceTriangles(model, d1, o), surfaceTrianglesTs(model, d2, o), where);
  assert.deepEqual(d1, d2, `${where} diagnostics`);
}

function block(kind: EntityBlock["kind"], type: number, stride: number, conn: number[]): EntityBlock {
  const count = conn.length / stride;
  return {
    kind, name: `${kind}${type}`, vtkCellType: type, count, stride,
    entityIds: Int32Array.from({ length: count }, (_, i) => i + 1),
    propertyIds: undefined, connectivity: Int32Array.from(conn),
  };
}

function model(nodes: number, blocks: EntityBlock[]): MdpaModel {
  const coords = new Float32Array(nodes * 3);
  for (let i = 0; i < nodes; i++) coords.set([i % 5, (i * 7) % 3, (i * 3) % 4], i * 3);
  return {
    nodeCount: nodes, nodeIds: Int32Array.from({ length: nodes }, (_, i) => i + 1), coords, blocks,
    subModelParts: [], meta: [], fields: [], diagnostics: [], is3D: true, bounds: { min: [0, 0, 0], max: [4, 2, 3] },
  };
}

test("surface triangles WASM matches TS: tets, hexes, wedges, pyramids, quadratic", opts, () => {
  const m = model(60, [
    block("Elements", C.TETRA, 4, [1, 2, 3, 4, 2, 3, 4, 5, 3, 4, 5, 6]),
    block("Elements", C.HEXAHEDRON, 8, [10, 11, 12, 13, 14, 15, 16, 17, 11, 18, 19, 12, 15, 20, 21, 16]),
    block("Elements", C.WEDGE, 6, [30, 31, 32, 33, 34, 35, 31, 32, 36, 34, 35, 37]),
    block("Elements", C.PYRAMID, 5, [40, 41, 42, 43, 44, 41, 42, 45, 46, 44]),
    block("Elements", C.QUADRATIC_TETRA, 10, [1, 2, 3, 4, 50, 51, 52, 53, 54, 55]),
  ]);
  same(m, {}, "volume");
  same(m, { volumeOnly: true }, "volume only");
});

test("surface triangles WASM matches TS: surface cells covering a volume boundary", opts, () => {
  const m = model(20, [
    block("Elements", C.TETRA, 4, [1, 2, 3, 4, 2, 3, 4, 5]),
    block("Conditions", C.TRIANGLE, 3, [1, 3, 2, 2, 3, 4, 7, 8, 9]),
    block("Conditions", C.QUAD, 4, [10, 11, 12, 13, 13, 12, 11, 10]),
    block("Conditions", C.QUADRATIC_TRIANGLE, 6, [1, 2, 3, 14, 15, 16]),
  ]);
  same(m, {}, "overlap");
  same(m, { volumeOnly: true }, "overlap volumeOnly");
});

test("surface triangles WASM matches TS: missing nodes, empty and non-surface blocks", opts, () => {
  const m = model(10, [
    block("Elements", C.TETRA, 4, [1, 2, 3, 99, 1, 2, 3, 4]),
    block("Elements", C.LINE, 2, [1, 2]),
    block("Elements", C.VERTEX, 1, [3]),
  ]);
  same(m, {}, "missing");
  same(model(5, [block("Elements", C.LINE, 2, [1, 2])]), {}, "no facets");
  same(model(0, []), {}, "empty");
});

test("surface triangles WASM matches TS on committed fixtures", opts, () => {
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
    same(m, {}, f);
    same(m, { volumeOnly: true }, `${f} volumeOnly`);
  }
});

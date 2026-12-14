import { test } from "node:test";
import assert from "node:assert/strict";
import {
  Cell,
  buildDisplayGeometry,
  buildDisplayGeometryTs,
  prepareNodes,
} from "../parser/render/displayGeometry";
import { displayKernel } from "../parser/geomKernels";
import { loadMdpaWasm, isMdpaWasmAvailable } from "../parser/mdpaWasm";
import { VtkCellType } from "../parser/geometryMap";
import type { MdpaModel } from "../parser/types";
import type { BuiltDisplayGeometry } from "../parser/render/types";

// Exact parity between the Rust curved display builder (roadmap item 87,
// curved-display phase) and the TS oracle: tessellation weights in the same
// float order, weld keys, faceFull capture, fallthrough to the linear
// skeleton. Builders mirror curvedDisplay.test.ts.
function prep(pts: number[][]) {
  const coords = new Float32Array(pts.flat());
  return prepareNodes({ nodeCount: pts.length, nodeIds: pts.map((_, i) => i + 1), coords } as unknown as MdpaModel);
}

function shape(built: BuiltDisplayGeometry | null) {
  if (!built) return null;
  const g = built.geometry;
  return {
    points: [...g.points],
    polys: g.polys ? [...g.polys] : undefined,
    lines: g.lines ? [...g.lines] : undefined,
    verts: g.verts ? [...g.verts] : undefined,
    pointScalars: g.pointScalars ? [g.pointScalars.name, [...g.pointScalars.values]] : undefined,
    cellScalars: g.cellScalars ? [g.cellScalars.name, [...g.cellScalars.values]] : undefined,
    pointGlobalIds: built.pointGlobalIds ? [...built.pointGlobalIds] : undefined,
    cellEntityIds: built.cellEntityIds ? [...built.cellEntityIds] : undefined,
  };
}

function tet10(offset: number[]): number[][] {
  const c = [[0, 0, 0], [1, 0, 0], [0, 1, 0], [0, 0, 1]].map((p) => p.map((v, i) => v + offset[i]));
  const e = [[0, 1], [1, 2], [2, 0], [0, 3], [1, 3], [2, 3]].map(([a, b]) => c[a].map((v, i) => (v + c[b][i]) / 2));
  return [...c, ...e];
}

test("WASM curved display builder is exactly identical to the TS oracle", { skip: !isMdpaWasmAvailable() }, () => {
  const Ctor = loadMdpaWasm()?.WasmDisplayBuilder;
  assert.ok(Ctor, "WasmDisplayBuilder built");
  const kernel = displayKernel(Ctor);

  const cases: { prep: ReturnType<typeof prep>; cells: Cell[]; attach?: never; opts: { curved: { level: number }; wantPickMaps?: boolean } }[] = [];

  // Quadratic edge bulge.
  cases.push({
    prep: prep([[0, 0, 0], [2, 0, 0], [1, 1, 0]]),
    cells: [{ cellType: VtkCellType.QUADRATIC_EDGE, nodeIds: [1, 2, 3] }],
    opts: { curved: { level: 1 } },
  });
  // Curved tri6 surface.
  cases.push({
    prep: prep([[0, 0, 0], [2, 0, 0], [0, 2, 0], [1, 0, 0.5], [1, 1, 0], [0, 1, 0]]),
    cells: [{ cellType: VtkCellType.QUADRATIC_TRIANGLE, nodeIds: [1, 2, 3, 4, 5, 6] }],
    opts: { curved: { level: 2 } },
  });
  // Quad8 and quad9 surfaces.
  {
    const quad8 = [
      [0, 0, 0], [2, 0, 0], [2, 2, 0], [0, 2, 0],
      [1, 0, 0.4], [2, 1, 0], [1, 2, 0.2], [0, 1, 0],
    ];
    cases.push({
      prep: prep(quad8),
      cells: [{ cellType: VtkCellType.QUADRATIC_QUAD, nodeIds: [1, 2, 3, 4, 5, 6, 7, 8] }],
      opts: { curved: { level: 2 } },
    });
    const quad9 = [...quad8, [1, 1, 0.7]];
    cases.push({
      prep: prep(quad9),
      cells: [{ cellType: VtkCellType.BIQUADRATIC_QUAD, nodeIds: [1, 2, 3, 4, 5, 6, 7, 8, 9] }],
      opts: { curved: { level: 1 } },
    });
  }
  // Single tet10 volume (faceFull tessellation of the skin).
  {
    const pts = tet10([0, 0, 0]);
    cases.push({
      prep: prep(pts),
      cells: [{ cellType: VtkCellType.QUADRATIC_TETRA, nodeIds: pts.map((_, i) => i + 1) }],
      opts: { curved: { level: 2 } },
    });
  }
  // Level clamping: 0 -> level 1, fractional floor, 9 -> level 3.
  for (const level of [0, 1.7, 9]) {
    const pts = tet10([0, 0, 0]);
    cases.push({
      prep: prep(pts),
      cells: [{ cellType: VtkCellType.QUADRATIC_TETRA, nodeIds: pts.map((_, i) => i + 1) }],
      opts: { curved: { level } },
    });
  }

  for (const c of cases) {
    assert.deepEqual(
      shape(buildDisplayGeometry(c.prep, c.cells, c.attach, c.opts, kernel)),
      shape(buildDisplayGeometryTs(c.prep, c.cells, c.attach, c.opts))
    );
  }

  // Curved tri6 with point scalars + pick maps (weighted scalar sums).
  {
    const pts = [[0, 0, 0], [2, 0, 0], [0, 2, 0], [1, 0, 0.5], [1, 1, 0], [0, 1, 0]];
    const f = [0, 4, 4, 2, 4, 2];
    const attach = { name: "f", pointScalar: (id: number) => f[id - 1] };
    const cells: Cell[] = [{ cellType: VtkCellType.QUADRATIC_TRIANGLE, nodeIds: [1, 2, 3, 4, 5, 6], entityId: 7 }];
    assert.deepEqual(
      shape(buildDisplayGeometry(prep(pts), cells, attach, { curved: { level: 1 }, wantPickMaps: true }, kernel)),
      shape(buildDisplayGeometryTs(prep(pts), cells, attach, { curved: { level: 1 }, wantPickMaps: true }))
    );
  }

  // Two tet10 sharing a face: interior face cancels, boundary welds.
  {
    const pts: number[][] = [];
    const keyed = new Map<string, number>();
    const node = (p: number[], key: string): number => {
      const known = keyed.get(key);
      if (known !== undefined) return known;
      pts.push(p);
      keyed.set(key, pts.length);
      return pts.length;
    };
    const corner = (i: number, p: number[]) => node(p, `c${i}`);
    const mid = (a: number[], b: number[], ia: number, ib: number) => node(a.map((v, i) => (v + b[i]) / 2), `m${Math.min(ia, ib)}-${Math.max(ia, ib)}`);
    const cell = (cs: number[][], ids: number[]): number[] => {
      const n = cs.map((c, i) => corner(ids[i], c));
      const edges = [[0, 1], [1, 2], [2, 0], [0, 3], [1, 3], [2, 3]];
      return [...n, ...edges.map(([a, b]) => mid(cs[a], cs[b], ids[a], ids[b]))];
    };
    const A = cell([[0, 0, 0], [1, 0, 0], [0, 1, 0], [0, 0, 1]], [0, 1, 2, 3]);
    const B = cell([[0, 0, 0], [1, 0, 0], [0, 1, 0], [0, 0, -1]], [0, 1, 2, 4]);
    const cells: Cell[] = [
      { cellType: VtkCellType.QUADRATIC_TETRA, nodeIds: A },
      { cellType: VtkCellType.QUADRATIC_TETRA, nodeIds: B },
    ];
    assert.deepEqual(
      shape(buildDisplayGeometry(prep(pts), cells, undefined, { curved: { level: 2 } }, kernel)),
      shape(buildDisplayGeometryTs(prep(pts), cells, undefined, { curved: { level: 2 } }))
    );
  }

  // Fallthrough: curved surface cell with a dangling mid node -> linear.
  {
    const pts = [[0, 0, 0], [2, 0, 0], [0, 2, 0], [1, 0, 0.5], [1, 1, 0], [0, 1, 0]];
    const cells: Cell[] = [{ cellType: VtkCellType.QUADRATIC_TRIANGLE, nodeIds: [1, 2, 3, 4, 5, 999] }];
    assert.deepEqual(
      shape(buildDisplayGeometry(prep(pts), cells, undefined, { curved: { level: 1 } }, kernel)),
      shape(buildDisplayGeometryTs(prep(pts), cells, undefined, { curved: { level: 1 } }))
    );
  }
});

import { test } from "node:test";
import assert from "node:assert/strict";
import {
  defaultSphereRadius,
  defaultSphereRadiusTs,
} from "../parser/sphereElementsHost";
import type { EntityBlock, MdpaModel } from "../parser/types";
import { isMdpaWasmAvailable, loadMdpaWasm } from "../parser/mdpaWasm";

const available =
  isMdpaWasmAvailable() && !!loadMdpaWasm()?.WasmDefaultSphereRadius;
const opts = {
  skip: available ? false : "mdpa-core WASM with WasmDefaultSphereRadius not built",
};

function near(a: number, b: number, where: string, tol = 1e-12): void {
  if (Number.isNaN(a) && Number.isNaN(b)) return;
  if (Object.is(a, b)) return;
  const scale = Math.max(1, Math.abs(a), Math.abs(b));
  assert.ok(Math.abs(a - b) <= tol * scale, `${where}: ${a} vs ${b}`);
}

function block(
  kind: EntityBlock["kind"],
  vtkCellType: number | undefined,
  connectivity: number[],
  count?: number
): EntityBlock {
  const ids = connectivity.map((_, i) => i + 1);
  return {
    kind,
    name: "cells",
    ...(vtkCellType === undefined ? {} : { vtkCellType }),
    count: count ?? connectivity.length,
    stride: 1,
    entityIds: Int32Array.from(ids),
    connectivity: Int32Array.from(connectivity),
  };
}

function particles(
  coords: number[],
  choice: {
    blocks?: EntityBlock[];
    nodeIds?: number[];
    bounds?: { min: [number, number, number]; max: [number, number, number] };
  } = {}
): MdpaModel {
  const n = Math.floor(coords.length / 3);
  const ids = Int32Array.from({ length: n }, (_, i) => i + 1);
  const min: [number, number, number] = [Infinity, Infinity, Infinity];
  const max: [number, number, number] = [-Infinity, -Infinity, -Infinity];
  for (let i = 0; i < n; i++) {
    for (let k = 0; k < 3; k++) {
      min[k] = Math.min(min[k], coords[i * 3 + k]);
      max[k] = Math.max(max[k], coords[i * 3 + k]);
    }
  }
  return {
    nodeCount: n,
    nodeIds: Int32Array.from(choice.nodeIds ?? ids),
    coords: Float32Array.from(coords),
    blocks: choice.blocks ?? [block("Elements", 1, Array.from(ids))],
    subModelParts: [],
    meta: [],
    fields: [],
    diagnostics: [],
    is3D: min[2] !== max[2],
    bounds: choice.bounds ?? { min, max },
  };
}

function snapshot(m: MdpaModel): string {
  return JSON.stringify({
    nodeCount: m.nodeCount,
    nodeIds: Array.from(m.nodeIds),
    coords: Array.from(m.coords),
    blocks: m.blocks.map((b) => ({
      kind: b.kind,
      count: b.count,
      vtk: b.vtkCellType,
      conn: Array.from(b.connectivity),
    })),
    bounds: m.bounds,
  });
}

function check(m: MdpaModel, label: string): number {
  const before = snapshot(m);
  const got = defaultSphereRadius(m);
  const want = defaultSphereRadiusTs(m);
  near(got, want, label);
  assert.equal(snapshot(m), before, `${label}: input mutated`);
  return got;
}

function latticeCoords(nx: number, ny: number, nz: number, spacing = 1): number[] {
  const out: number[] = [];
  for (let k = 0; k < nz; k++) {
    for (let j = 0; j < ny; j++) {
      for (let i = 0; i < nx; i++) {
        out.push(i * spacing, j * spacing, k * spacing);
      }
    }
  }
  return out;
}

test("defaultSphereRadius WASM matches TS for lattices, fallbacks, multi-block/missing-node anchors and duplicate node ids", opts, () => {
  const unit = check(particles(latticeCoords(3, 3, 3, 1)), "3x3x3 unit lattice");
  assert.equal(unit, 0.5);
  const quarter = check(particles(latticeCoords(3, 3, 3, 0.25)), "3x3x3 quarter lattice");
  near(quarter, 0.125, "quarter spacing", 1e-9);

  // Fallbacks: empty, single particle, degenerate bbox, non-finite bounds.
  for (const m of [
    particles([]),
    particles([0, 0, 0]),
    particles([1, 1, 1, 1, 1, 1]),
    particles([0, 0, 0, 1, 0, 0], {
      bounds: { min: [NaN, 0, 0], max: [1, 1, 1] },
    }),
    particles([0, 0, 0, 1, 0, 0], {
      bounds: { min: [0, 0, 0], max: [Infinity, 1, 1] },
    }),
  ]) {
    const value = check(m, "fallback");
    assert.ok(Number.isFinite(value) && value > 0);
  }

  // Vertex blocks in Conditions count; non-vertex blocks are ignored; missing
  // connectivity nodes are skipped; count may exceed connectivity length.
  const mixed = particles(
    [0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0, 1, 1, 1, 1],
    {
      blocks: [
        block("Elements", 1, [1, 2, 3, 4, 99, 5], 7),
        block("Conditions", 1, [1, 2], 2),
        block("Elements", 5, [1, 2, 3], 3),
        block("Geometries", undefined, [1, 2], 2),
      ],
    }
  );
  check(mixed, "mixed blocks");

  // Duplicate node ids: nodeIndexMap keeps the last coordinate row.
  const dupNodes = particles([0, 0, 0, 1, 0, 0, 0, 1, 0, 9, 9, 9], {
    nodeIds: [1, 2, 3, 1],
    blocks: [block("Elements", 1, [1, 2, 3], 3)],
    bounds: { min: [0, 0, 0], max: [1, 1, 0] },
  });
  check(dupNodes, "duplicate node ids");
});

test("defaultSphereRadius WASM matches TS for sampled large clouds, irregular spacing and immutability", opts, () => {
  // Above the 2000-sample threshold: exercises stride > 1 and the spatial hash.
  const cloud = particles(latticeCoords(40, 40, 25, 1));
  const got = check(cloud, "40k cloud");
  assert.equal(got, 0.5);

  // Irregular cloud around origin, small enough to remain fast in tests.
  const coords: number[] = [];
  for (let i = 0; i < 500; i++) {
    const x = i * 0.1 + Math.sin(i * 0.37) * 0.03;
    const y = Math.cos(i * 0.21) * 0.4;
    const z = Math.sin(i * 0.11) * 0.2;
    coords.push(x, y, z);
  }
  const irregular = check(particles(coords), "irregular cloud");
  assert.ok(Number.isFinite(irregular) && irregular > 0);

  // Negative extents and a translated lattice.
  const shifted = particles(
    latticeCoords(4, 4, 4, 1).map((v, i) => v + (i % 3 === 0 ? -10 : i % 3 === 1 ? 20 : -4))
  );
  check(shifted, "shifted lattice");

  // Missing node ids and no vertex connectivity on a non-empty model fall back.
  const noAnchors = particles([0, 0, 0, 1, 0, 0], {
    blocks: [block("Elements", 1, [99, 100], 2)],
  });
  check(noAnchors, "missing anchor nodes");
});

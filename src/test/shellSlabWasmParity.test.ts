import { test } from "node:test";
import assert from "node:assert/strict";
import {
  buildShellSlab,
  buildShellSlabTs,
  type CoordOf,
  type SlabOptions,
} from "../parser/render/shellSlabHost";
import type { EntityBlock } from "../parser/types";
import type { ShellCell } from "../parser/render/sections";
import { isMdpaWasmAvailable, loadMdpaWasm } from "../parser/mdpaWasm";

const available =
  isMdpaWasmAvailable() && !!loadMdpaWasm()?.WasmShellSlab;
const opts = {
  skip: available ? false : "mdpa-core WASM with WasmShellSlab not built",
};

function equalNumber(a: number, b: number, where: string, tol: number): void {
  if (Number.isNaN(a) && Number.isNaN(b)) return;
  if (Object.is(a, b)) return;
  const scale = Math.max(1, Math.abs(a), Math.abs(b));
  assert.ok(Math.abs(a - b) <= tol * scale, `${where}: ${a} vs ${b}`);
}

const block: EntityBlock = {
  kind: "Elements",
  name: "Shell",
  vtkCellType: 9,
  count: 8,
  stride: 4,
  entityIds: Int32Array.from({ length: 8 }, (_, i) => i + 1),
  connectivity: new Int32Array(0),
};

function cell(
  index: number,
  corners: number[],
  thickness = 0.01,
  offset = 0.002
): ShellCell {
  return {
    block,
    index,
    entityId: index + 1,
    corners,
    normal: [0, 0, 1],
    thickness,
    offset,
  };
}

function check(
  cells: readonly ShellCell[],
  fallbackCoordOf: CoordOf,
  options: SlabOptions,
  label: string
): { geometry: { points: Float32Array; polys?: Uint32Array }; skipped: number } {
  const got = buildShellSlab(cells, fallbackCoordOf, options);
  const want = buildShellSlabTs(cells, fallbackCoordOf, options);
  assert.equal(got.skipped, want.skipped, `${label}: skipped`);
  assert.equal(got.geometry.points.length, want.geometry.points.length, `${label}: points length`);
  assert.equal(got.geometry.polys?.length, want.geometry.polys?.length, `${label}: polys length`);
  for (let i = 0; i < want.geometry.points.length; i++) {
    equalNumber(got.geometry.points[i], want.geometry.points[i], `${label}: point[${i}]`, 1e-6);
  }
  const gp = got.geometry.polys!;
  const wp = want.geometry.polys!;
  for (let i = 0; i < wp.length; i++) {
    assert.equal(gp[i], wp[i], `${label}: poly[${i}]`);
  }
  return got;
}

test("shellSlab WASM matches TS for quads/triangles, offsets, winding, exaggeration and coordOf precedence", opts, () => {
  const coords = new Map<number, readonly [number, number, number]>([
    [1, [0, 0, 0]],
    [2, [1, 0, 0]],
    [3, [1, 1, 0]],
    [4, [0, 1, 0]],
    [5, [0, 0, 1]],
    [6, [1, 0, 1]],
    [7, [1, 1, 1]],
    [8, [0, 1, 1]],
  ]);
  const coordOf: CoordOf = (id) => coords.get(id);
  const cells = [
    cell(0, [1, 2, 3, 4], 0.01, 0.002),
    cell(1, [1, 2, 5], 0.2, -0.05),
    // Reversed winding yields a flipped normal but a closed prism either way.
    cell(2, [4, 3, 2, 1], 0.05, 0.0),
    // Non-planar quad checks Newell normal from the placed points.
    cell(3, [5, 6, 7, 8], 0.03, 0.01),
  ];
  check(cells, coordOf, {}, "default exaggeration");
  check(cells, coordOf, { exaggeration: 2.5 }, "custom exaggeration");
  check(cells, coordOf, { exaggeration: 0 }, "zero exaggeration fallback");
  check(cells, coordOf, { exaggeration: -3 }, "negative exaggeration fallback");
  check(cells, coordOf, { exaggeration: Number.NaN }, "NaN exaggeration fallback");
  check(cells, coordOf, { exaggeration: Number.POSITIVE_INFINITY }, "infinite exaggeration fallback");
  // Custom opts.coordOf wins over fallbackCoordOf; values may be f64 non-f32.
  const custom: CoordOf = (id) => {
    const p = coords.get(id);
    return p ? [p[0] * 0.1, p[1] * 0.2 + 1e-9, p[2] * 0.3] : undefined;
  };
  check(cells, () => undefined, { coordOf: custom, exaggeration: 1.5 }, "opts.coordOf precedence");
});

test("shellSlab WASM matches TS for missing nodes, short corners, duplicate corners, NaN offsets and malformed fallbacks", opts, () => {
  const coords = new Map<number, readonly [number, number, number]>([
    [1, [0, 0, 0]],
    [2, [1, 0, 0]],
    [3, [1, 1, 0]],
    [4, [0, 1, 0]],
  ]);
  const coordOf: CoordOf = (id) => (id === 4 ? undefined : coords.get(id));
  const cells = [
    cell(0, [1, 2, 3, 4], 0.01, 0),
    cell(1, [1, 2, 99, 3], 0.02, 0),
    cell(2, [1, 2], 0.03, 0),
    cell(3, [1, 1, 1], 0.04, 0),
    cell(4, [1, 2, 3, Number.NaN], 0.05, Number.NaN),
  ];
  check(cells, coordOf, {}, "missing and short cells");
  // Empty cells and a 5-corner cell fall back to TS exactly.
  check([], coordOf, {}, "empty cells");
  check([cell(0, [1, 2, 3, 4, 1])], coordOf, {}, "five-corner cell fallback");
});

test("shellSlab WASM matches TS for curved grids, multi-cell thickness/offset mixes and immutability", opts, () => {
  const nx = 21;
  const ny = 15;
  const coords = new Float32Array(nx * ny * 3);
  for (let i = 0; i < nx * ny; i++) {
    const x = i % nx;
    const y = Math.floor(i / nx);
    coords[i * 3] = x * 0.3;
    coords[i * 3 + 1] = y * 0.4;
    coords[i * 3 + 2] = 0.15 * Math.sin(x * 0.4) * Math.cos(y * 0.3);
  }
  const cells: ShellCell[] = [];
  for (let y = 0; y < ny - 1; y++) {
    for (let x = 0; x < nx - 1; x++) {
      const i = y * nx + x;
      const quad = (x + y) % 2 === 0;
      cells.push(
        cell(
          cells.length,
          quad ? [i + 1, i + 2, i + nx + 2, i + nx + 1] : [i + 1, i + 2, i + nx + 2],
          0.01 + (cells.length % 3) * 0.02,
          -0.05 + (cells.length % 5) * 0.01
        )
      );
    }
  }
  const before = JSON.stringify(cells.map((c) => ({
    index: c.index,
    entityId: c.entityId,
    corners: c.corners,
    normal: c.normal,
    thickness: c.thickness,
    offset: c.offset,
  })));
  const coordOf: CoordOf = (id) => {
    const o = (id - 1) * 3;
    return [coords[o], coords[o + 1], coords[o + 2]];
  };
  const out = check(cells, coordOf, { exaggeration: 1.25 }, "curved mixed grid");
  assert.ok(out.geometry.points.length > 0);
  assert.equal(
    JSON.stringify(cells.map((c) => ({
      index: c.index,
      entityId: c.entityId,
      corners: c.corners,
      normal: c.normal,
      thickness: c.thickness,
      offset: c.offset,
    }))),
    before,
    "cells mutated"
  );
});

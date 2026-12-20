import { test } from "node:test";
import assert from "node:assert/strict";
import {
  detectLattice,
  detectLatticeTs,
  type Lattice,
} from "../parser/render/imageLatticeHost";
import type { EntityBlock, FieldData, MdpaModel } from "../parser/types";
import { isMdpaWasmAvailable, loadMdpaWasm } from "../parser/mdpaWasm";

const available =
  isMdpaWasmAvailable() && !!loadMdpaWasm()?.WasmDetectLattice;
const opts = {
  skip: available ? false : "mdpa-core WASM with WasmDetectLattice not built",
};

function equalNumber(a: number, b: number, where: string): void {
  if (Number.isNaN(a) && Number.isNaN(b)) return;
  if (Object.is(a, b)) return;
  const scale = Math.max(1, Math.abs(a), Math.abs(b));
  assert.ok(Math.abs(a - b) <= 1e-12 * scale, `${where}: ${a} vs ${b}`);
}

function snapshot(m: MdpaModel): string {
  return JSON.stringify({
    nodeCount: m.nodeCount,
    nodeIds: Array.from(m.nodeIds),
    coords: Array.from(m.coords),
    blocks: m.blocks.map((b) => ({
      kind: b.kind,
      type: b.vtkCellType,
      count: b.count,
      stride: b.stride,
      conn: Array.from(b.connectivity),
    })),
    fields: m.fields.map((f) => ({
      kind: f.kind,
      variable: f.variable,
      components: f.components,
      ids: Array.from(f.ids),
      values: Array.from(f.values),
    })),
  });
}

function compareLattice(
  got: Lattice | undefined,
  want: Lattice | undefined,
  label: string
): void {
  if (want === undefined) {
    assert.equal(got, undefined, `${label}: expected undefined`);
    return;
  }
  assert.ok(got !== undefined, `${label}: expected a lattice`);
  assert.deepEqual(got.dims, want.dims, `${label}: dims`);
  for (let i = 0; i < 3; i++) {
    equalNumber(got.origin[i], want.origin[i], `${label}: origin[${i}]`);
    equalNumber(got.spacing[i], want.spacing[i], `${label}: spacing[${i}]`);
  }
  assert.equal(got.scalars.length, want.scalars.length, `${label}: scalar count`);
  for (let si = 0; si < want.scalars.length; si++) {
    const g: { name: string; values: Float32Array; range: [number, number] } = got.scalars[si];
    const w: { name: string; values: Float32Array; range: [number, number] } = want.scalars[si];
    assert.equal(g.name, w.name, `${label}: scalar[${si}].name`);
    equalNumber(g.range[0], w.range[0], `${label}: scalar[${si}].min`);
    equalNumber(g.range[1], w.range[1], `${label}: scalar[${si}].max`);
    assert.equal(g.values.length, w.values.length, `${label}: scalar[${si}].length`);
    for (let i = 0; i < w.values.length; i++) {
      equalNumber(g.values[i], w.values[i], `${label}: scalar[${si}][${i}]`);
    }
  }
}

function check(
  m: MdpaModel,
  maxPoints: number | undefined,
  label: string
): Lattice | undefined {
  const before = snapshot(m);
  const got = maxPoints === undefined ? detectLattice(m) : detectLattice(m, maxPoints);
  const want =
    maxPoints === undefined ? detectLatticeTs(m) : detectLatticeTs(m, maxPoints);
  compareLattice(got, want, label);
  assert.equal(snapshot(m), before, `${label}: input mutated`);
  return got;
}

interface LatticeOptions {
  cellType?: number;
  kind?: EntityBlock["kind"];
  blocks?: number;
  order?: number[];
  nodeIdsOffset?: number;
  nodeIdsStep?: number;
}

function lattice(
  nx: number,
  ny: number,
  nz: number,
  overrides: LatticeOptions = {},
  fieldOverrides?: {
    variable?: string;
    values?: (slot: number, p: number) => number;
    components?: number;
    kind?: FieldData["kind"];
  },
  extraFields: FieldData[] = []
): MdpaModel {
  const n = nx * ny * nz;
  const perm = overrides.order ?? Array.from({ length: n }, (_, i) => i);
  const coords = new Float32Array(n * 3);
  const values = new Float64Array(n);
  for (let p = 0; p < n; p++) {
    const s = perm[p];
    const ix = s % nx;
    const iy = Math.floor(s / nx) % ny;
    const iz = Math.floor(s / (nx * ny));
    coords[p * 3] = 1 + 0.5 * ix;
    coords[p * 3 + 1] = 2 + 0.25 * iy;
    coords[p * 3 + 2] = 3 + 2 * iz;
    values[p] = fieldOverrides?.values ? fieldOverrides.values(s, p) : s;
  }
  const at = (ix: number, iy: number, iz: number): number =>
    perm.indexOf(ix + nx * (iy + ny * iz)) + 1;
  const conn: number[] = [];
  for (let k = 0; k < nz - 1; k++) {
    for (let j = 0; j < ny - 1; j++) {
      for (let i = 0; i < nx - 1; i++) {
        conn.push(
          at(i, j, k),
          at(i + 1, j, k),
          at(i + 1, j + 1, k),
          at(i, j + 1, k),
          at(i, j, k + 1),
          at(i + 1, j, k + 1),
          at(i + 1, j + 1, k + 1),
          at(i, j + 1, k + 1)
        );
      }
    }
  }
  const cellCount = (nx - 1) * (ny - 1) * (nz - 1);
  const offset = overrides.nodeIdsOffset ?? 0;
  const step = overrides.nodeIdsStep ?? 1;
  const nodeIds = Array.from({ length: n }, (_, i) => offset + i * step + 1);
  const idOf = (p: number): number => offset + p * step + 1;
  const quantities = [
    fieldOverrides
      ? {
          kind: fieldOverrides.kind ?? ("Nodal" as const),
          variable: fieldOverrides.variable ?? "D",
          components: fieldOverrides.components ?? 1,
          ids: Int32Array.from({ length: n }, (_, p) => idOf(p)),
          values,
        }
      : {
          kind: "Nodal" as const,
          variable: "D",
          components: 1,
          ids: Int32Array.from({ length: n }, (_, p) => idOf(p)),
          values,
        },
    ...extraFields,
  ];
  const blockCount = overrides.blocks ?? 1;
  const blocks: EntityBlock[] = [];
  let remaining = cellCount;
  for (let b = 0; b < blockCount; b++) {
    const count = b === blockCount - 1 ? remaining : Math.floor(cellCount / blockCount);
    remaining -= count;
    blocks.push({
      kind: overrides.kind ?? "Elements",
      name: "h",
      vtkCellType: overrides.cellType ?? 12,
      count,
      stride: 8,
      entityIds: Int32Array.from({ length: count }, (_, i) => i + 1),
      connectivity: Int32Array.from(conn),
    });
  }
  return {
    nodeCount: n,
    nodeIds: Int32Array.from(nodeIds),
    coords,
    blocks,
    subModelParts: [],
    meta: [],
    fields: quantities,
    diagnostics: [],
    is3D: true,
    bounds: { min: [0, 0, 0], max: [1, 1, 1] },
  };
}

test("detectLattice WASM matches TS for HEX/VOXEL lattices, permuted/non-sequential ids, multiple blocks and maxPoints", opts, () => {
  const hex = check(lattice(4, 3, 2), undefined, "hex 4x3x2");
  assert.deepEqual(hex?.dims, [4, 3, 2]);
  assert.deepEqual(hex?.origin, [1, 2, 3]);
  assert.deepEqual(hex?.spacing, [0.5, 0.25, 2]);
  assert.deepEqual(Array.from(hex!.scalars[0].values), Array.from({ length: 24 }, (_, i) => i));
  assert.deepEqual(hex?.scalars[0].range, [0, 23]);

  check(lattice(3, 3, 2, { cellType: 11 }), undefined, "voxel type 11");
  check(
    lattice(4, 3, 2, { order: Array.from({ length: 24 }, (_, i) => (i * 7) % 24) }),
    undefined,
    "permuted node numbering"
  );
  // Non-sequential node ids force the id-to-index map in both implementations.
  check(
    lattice(4, 3, 2, { nodeIdsOffset: 1000, nodeIdsStep: 3 }),
    undefined,
    "non-sequential node ids"
  );
  // Several blocks with the same stride/type split the expected cell count.
  check(lattice(4, 3, 2, { blocks: 3 }), undefined, "multiple blocks");
  // maxPoints boundary checks.
  check(lattice(4, 3, 2), 24, "maxPoints equal");
  check(lattice(4, 3, 2), 23, "maxPoints below");
  check(lattice(4, 3, 2), 64_000_000, "maxPoints default-like");

  // Multiple fields: valid scalar, non-finite range handling, invalid kind/
  // components/length skipped; all-NaN scalar skipped but valid one survives.
  const multi = lattice(
    4, 3, 2,
    {},
    { variable: "TEMP", values: (slot, p) => (slot % 5 === 0 ? Number.NaN : slot * 0.25 + p) },
    [
      {
        kind: "Nodal",
        variable: "NEG",
        components: 1,
        ids: Int32Array.from({ length: 24 }, (_, i) => i + 1),
        values: Float64Array.from({ length: 24 }, (_, i) => (i % 7 === 0 ? Number.POSITIVE_INFINITY : -i * 0.5)),
      },
      {
        kind: "Elemental",
        variable: "SKIP_KIND",
        components: 1,
        ids: Int32Array.from({ length: 24 }, (_, i) => i + 1),
        values: new Float64Array(24).fill(1),
      },
      {
        kind: "Nodal",
        variable: "SKIP_COMP",
        components: 2,
        ids: Int32Array.from({ length: 24 }, (_, i) => i + 1),
        values: new Float64Array(48).fill(2),
      },
      {
        kind: "Nodal",
        variable: "SKIP_LEN",
        components: 1,
        ids: Int32Array.from({ length: 23 }, (_, i) => i + 1),
        values: new Float64Array(23).fill(3),
      },
      {
        kind: "Nodal",
        variable: "ALL_NAN",
        components: 1,
        ids: Int32Array.from({ length: 24 }, (_, i) => i + 1),
        values: new Float64Array(24).fill(Number.NaN),
      },
    ]
  );
  check(multi, undefined, "multiple fields and nonfinite ranges");
});

test("detectLattice WASM matches TS for refusals, malformed arrays and boundary cases", opts, () => {
  const good = lattice(3, 3, 3);
  // Count/shape rejections.
  check({ ...good, nodeCount: 4 }, undefined, "too few nodes");
  check({ ...good, blocks: [] }, undefined, "no blocks");
  check(
    { ...good, blocks: [{ ...good.blocks[0], vtkCellType: 10 }] },
    undefined,
    "non-hex block type"
  );
  check(
    { ...good, blocks: [{ ...good.blocks[0], stride: 6 }] },
    undefined,
    "nonzero/incorrect stride"
  );
  check(
    { ...good, blocks: [{ ...good.blocks[0], count: 7 }] },
    undefined,
    "cell count mismatch"
  );
  // Flat 2D lattice (no z extent).
  check(lattice(4, 4, 1), undefined, "flat lattice");
  // Bent/moved and nonfinite coordinates.
  const bent = { ...good, coords: Float32Array.from(good.coords) };
  bent.coords[3 * 5] += 0.2;
  check(bent, undefined, "bent coordinates");
  const nan = { ...good, coords: Float32Array.from(good.coords) };
  nan.coords[0] = Number.NaN;
  check(nan, undefined, "NaN coordinate");
  const inf = { ...good, coords: Float32Array.from(good.coords) };
  inf.coords[3] = Number.POSITIVE_INFINITY;
  check(inf, undefined, "infinite coordinate");
  // Short coordinates fall back to TS and agree.
  check({ ...good, coords: good.coords.subarray(0, 12) }, undefined, "short coords");
  // Fields with invalid ids or all-nonfinite values produce no scalar.
  const badField: FieldData = {
    kind: "Nodal",
    variable: "BAD",
    components: 1,
    ids: Int32Array.from({ length: 27 }, (_, i) => (i === 3 ? 0 : i + 1)),
    values: new Float64Array(27).fill(1),
  };
  check({ ...good, fields: [badField] }, undefined, "invalid field id");
  const allNan: FieldData = {
    kind: "Nodal",
    variable: "NAN",
    components: 1,
    ids: Int32Array.from({ length: 27 }, (_, i) => i + 1),
    values: new Float64Array(27).fill(Number.NaN),
  };
  check({ ...good, fields: [allNan] }, undefined, "all-NaN field");
  // A field with short values still maps present rows and leaves NaNs.
  check(
    {
      ...good,
      fields: [
        {
          kind: "Nodal",
          variable: "SHORT",
          components: 1,
          ids: Int32Array.from({ length: 27 }, (_, i) => i + 1),
          values: Float64Array.from([1, 2, 3, 4]),
        },
      ],
    },
    undefined,
    "short field values"
  );
  // Non-sequential nodeIds with a short nodeIds array: kernel/TS must agree.
  const nonSeq = lattice(3, 3, 3, { nodeIdsOffset: 50, nodeIdsStep: 2 });
  check(
    { ...nonSeq, nodeIds: nonSeq.nodeIds.subarray(0, 20) },
    undefined,
    "short non-sequential nodeIds"
  );
  // Duplicate node ids: last id row wins in the map in both implementations.
  const dupIds = Int32Array.from({ length: 27 }, (_, i) => i + 1);
  dupIds[5] = dupIds[2];
  const dupField: FieldData = {
    kind: "Nodal",
    variable: "DUP",
    components: 1,
    ids: Int32Array.from({ length: 27 }, (_, i) => i + 1),
    values: Float64Array.from({ length: 27 }, (_, i) => i + 10),
  };
  check({ ...good, nodeIds: dupIds, fields: [dupField] }, undefined, "duplicate node ids");
  // Additional scalar values with an invalid id after a valid field: the
  // valid scalar stays, the invalid one is dropped.
  const mixedField: FieldData = {
    kind: "Nodal",
    variable: "MIXED",
    components: 1,
    ids: Int32Array.from({ length: 27 }, (_, i) => (i === 26 ? 999 : i + 1)),
    values: Float64Array.from({ length: 27 }, (_, i) => i),
  };
  check(
    {
      ...good,
      fields: [
        {
          kind: "Nodal",
          variable: "OK",
          components: 1,
          ids: Int32Array.from({ length: 27 }, (_, i) => i + 1),
          values: Float64Array.from({ length: 27 }, (_, i) => i),
        },
        mixedField,
      ],
    },
    undefined,
    "valid plus invalid field"
  );
  // Stride check on a lattice that would otherwise pass.
  check(
    {
      ...good,
      blocks: [{ ...good.blocks[0], stride: 8 }, { ...good.blocks[0], kind: "Conditions", stride: 7 }],
    },
    undefined,
    "one bad stride among blocks"
  );
});

test("detectLattice WASM matches TS for non-finite field values, permuted slots and immutability", opts, () => {
  const values = (slot: number): number =>
    slot === 0
      ? -1e40
      : slot === 1
        ? 1e-45
        : slot % 4 === 0
          ? Number.NaN
          : slot % 5 === 0
            ? Number.POSITIVE_INFINITY
            : slot * 1.5;
  const m = lattice(4, 3, 2, { order: Array.from({ length: 24 }, (_, i) => (i * 5) % 24) }, { values });
  const out = check(m, undefined, "nonfinite field values");
  assert.equal(out?.scalars[0].range[0], -1e40);
  assert.equal(out?.scalars[0].range[1], 23 * 1.5);
  // Immutability helper covers all four cases; repeat an explicit check on a
  // model with extra fields and non-sequential ids.
  const rich = lattice(3, 3, 2, { nodeIdsOffset: -10, nodeIdsStep: 3, blocks: 2 });
  check(rich, undefined, "rich model immutability");
});

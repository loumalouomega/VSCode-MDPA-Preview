import { test } from "node:test";
import assert from "node:assert/strict";
import {
  plyFailureModel,
  plyFailureModelTs,
  type PlyFailureParams,
  type PlyStrength,
} from "../parser/plyFailureHost";
import type { EntityBlock, FieldData, MdpaModel } from "../parser/types";
import { isMdpaWasmAvailable, loadMdpaWasm } from "../parser/mdpaWasm";

const available =
  isMdpaWasmAvailable() && !!loadMdpaWasm()?.WasmPlyFailure;
const opts = {
  skip: available ? false : "mdpa-core WASM with WasmPlyFailure not built",
};

function near(a: number, b: number, where: string, tol = 1e-11): void {
  if (Number.isNaN(a) && Number.isNaN(b)) return;
  if (a === b) return;
  const scale = Math.max(1, Math.abs(a), Math.abs(b));
  assert.ok(Math.abs(a - b) <= tol * scale, `${where}: ${a} vs ${b}`);
}

function snapshot(model: MdpaModel): string {
  return JSON.stringify({
    nodeCount: model.nodeCount,
    nodeIds: Array.from(model.nodeIds),
    coords: Array.from(model.coords),
    blocks: model.blocks.map((b) => ({
      kind: b.kind,
      name: b.name,
      vtk: b.vtkCellType,
      count: b.count,
      stride: b.stride,
      ids: Array.from(b.entityIds),
      conn: Array.from(b.connectivity),
    })),
    fields: model.fields.map((f) => ({
      kind: f.kind,
      variable: f.variable,
      components: f.components,
      ids: Array.from(f.ids),
      values: Array.from(f.values),
      numericType: f.numericType,
      dimensions: f.dimensions,
      provenance: f.provenance,
    })),
    diagnostics: model.diagnostics,
  });
}

function check(model: MdpaModel, params: PlyFailureParams): void {
  const before = snapshot(model);
  const got = plyFailureModel(model, params);
  const want = plyFailureModelTs(model, params);
  if ("problem" in got || "problem" in want) {
    assert.deepStrictEqual(got, want);
  } else {
    assert.deepStrictEqual(got.result, want.result);
    assert.equal(got.model.fields.length, want.model.fields.length);
    for (let fi = 0; fi < want.model.fields.length; fi++) {
      const g: FieldData = got.model.fields[fi];
      const w: FieldData = want.model.fields[fi];
      assert.equal(g.kind, w.kind);
      assert.equal(g.variable, w.variable);
      assert.equal(g.components, w.components);
      assert.equal(g.numericType, w.numericType);
      assert.deepStrictEqual(g.dimensions, w.dimensions);
      assert.equal(g.provenance, w.provenance);
      assert.deepStrictEqual(Array.from(g.ids), Array.from(w.ids));
      assert.equal(g.values.length, w.values.length);
      for (let i = 0; i < w.values.length; i++) {
        near(g.values[i], w.values[i], `${w.variable}[${i}]`);
      }
    }
    assert.deepStrictEqual(got.model.diagnostics, model.diagnostics);
  }
  assert.equal(snapshot(model), before, "input mutated");
}

const VOIGT = { xx: 0, yy: 1, zz: 2, xy: 3, yz: 4, xz: 5 } as const;

function strength(
  Xt: number,
  Xc: number,
  Yt: number,
  Yc: number,
  S: number
): PlyStrength {
  return { Xt, Xc, Yt, Yc, S };
}

function stressValues(rows: number): number[] {
  const out: number[] = [];
  for (let i = 0; i < rows; i++) {
    const k = i + 1;
    out.push(
      100 * k,
      -20 * k + (i % 3) * 5,
      10 + i,
      15 * (i % 5) - 7,
      -4 * (i % 3) + 1,
      2 * (i % 7) - 3
    );
  }
  return out;
}

function field(
  kind: FieldData["kind"],
  variable: string,
  components: number,
  rows: number,
  values: number[]
): FieldData {
  return {
    kind,
    variable,
    components,
    ids: Int32Array.from({ length: rows }, (_, i) => i + 1),
    values: Float64Array.from(values),
    numericType: "integer",
    dimensions: { exponents: [1, -1, -2, 0, 0, 0, 0], reference: "gauge" },
    provenance: "source",
  };
}

function model(fields: FieldData[], nodeCount = 8): MdpaModel {
  return {
    nodeCount,
    nodeIds: Int32Array.from({ length: nodeCount }, (_, i) => i + 1),
    coords: new Float32Array(nodeCount * 3),
    blocks: [],
    subModelParts: [],
    meta: [],
    fields,
    diagnostics: [{ line: 1, message: "source" }],
    constraints: [],
    is3D: true,
    bounds: { min: [0, 0, 0], max: [1, 1, 1] },
  };
}

test("plyFailure WASM matches TS for multi-ply angles/strengths, layouts/shears, field kinds and metadata", opts, () => {
  const rows = 8;
  const stress = stressValues(rows);
  const angles = [0, 45, -30, 90];
  const strengths = [
    strength(1000, 800, 100, 120, 60),
    strength(900, 700, 80, 110, 55),
    strength(1100, 600, 120, 90, 70),
    strength(750, 950, 95, 130, 45),
  ];
  const nodal = model([field("Nodal", "S", 6, rows, stress)]);
  check(nodal, {
    variable: "S",
    layout: VOIGT,
    angles,
    strengths,
  });
  check(nodal, {
    variable: "S",
    layout: VOIGT,
    angles: [0, 45],
    strengths: strengths.slice(0, 2),
    shear: "engineering",
    prefix: "Composite-1!",
  });
  check(nodal, {
    variable: "S",
    layout: { xx: 0, yy: 1, xy: 3, xz: 5, yz: 4 },
    angles: [15, -75],
    strengths: [strength(1200, 900, 150, 140, 80), strength(800, 600, 70, 90, 40)],
    prefix: "  ",
  });

  // Full 3x3 / full 2x2 layouts and Elemental/Conditional field kinds.
  const full3 = field("Elemental", "F3", 9, rows, Array.from({ length: rows * 9 }, (_, i) => (i % 17) - 8));
  check(model([full3]), {
    variable: "F3",
    layout: "full3x3",
    angles: [0, 30],
    strengths: strengths.slice(0, 2),
  });
  const full2 = field("Conditional", "F2", 4, rows, Array.from({ length: rows * 4 }, (_, i) => (i % 11) - 5));
  check(model([full2]), {
    variable: "F2",
    layout: "full2x2",
    angles: [90, -45],
    strengths: strengths.slice(0, 2),
  });

  // Existing output fields are replaced; unrelated fields and diagnostics kept.
  const withExisting = model([
    field("Nodal", "S", 6, rows, stress),
    {
      kind: "Nodal",
      variable: "PLY_MAX_1",
      components: 1,
      ids: Int32Array.from([1]),
      values: Float64Array.from([1]),
    },
    {
      kind: "Elemental",
      variable: "PLY_MAX_1",
      components: 1,
      ids: Int32Array.from([1]),
      values: Float64Array.from([2]),
    },
  ]);
  check(withExisting, {
    variable: "S",
    layout: VOIGT,
    angles: [0, 45],
    strengths: strengths.slice(0, 2),
  });
});

test("plyFailure WASM matches TS for nonfinite/zero rows, invalid layouts, empty fields and extreme strengths", opts, () => {
  const base = field("Nodal", "S", 6, 5, [
    100, 50, 10, 5, 2, 1,
    Number.NaN, 0, 0, 0, 0, 0,
    0, 0, 0, 0, 0, 0,
    Number.POSITIVE_INFINITY, 1, 1, 1, 1, 1,
    -80, 20, -10, -4, 2, -1,
  ]);
  const m = model([base]);
  check(m, {
    variable: "S",
    layout: VOIGT,
    angles: [0, 45],
    strengths: [strength(1000, 800, 100, 120, 60), strength(900, 700, 80, 110, 55)],
  });

  // Invalid tensor layouts are caught per row as gaps (all NaN), not problems.
  check(m, {
    variable: "S",
    layout: "full3x3",
    angles: [0],
    strengths: [strength(1000, 800, 100, 120, 60)],
  });
  check(m, {
    variable: "S",
    layout: "full2x2",
    angles: [0],
    strengths: [strength(1000, 800, 100, 120, 60)],
  });
  check(m, {
    variable: "S",
    layout: { xx: 0, yy: 1, xy: 2, xz: 9 },
    angles: [0, 90],
    strengths: [strength(1000, 800, 100, 120, 60), strength(1000, 800, 100, 120, 60)],
  });

  // Short values array: out-of-range rows become NaN.
  const shortValues: FieldData = {
    ...field("Nodal", "SHORT", 6, 4, [1, 2, 3, 4, 5, 6]),
    values: Float64Array.from([100, 50, 10, 5, 2, 1]),
  };
  check(model([shortValues]), {
    variable: "SHORT",
    layout: VOIGT,
    angles: [0],
    strengths: [strength(1000, 800, 100, 120, 60)],
  });

  // Null stress row exercises the max/tw zero and reserve NaN branch.
  const zero = model([field("Nodal", "Z", 6, 1, [0, 0, 0, 0, 0, 0])]);
  const zr = plyFailureModel(zero, {
    variable: "Z",
    layout: VOIGT,
    angles: [0],
    strengths: [strength(1000, 800, 100, 120, 60)],
  });
  assert.ok(!("problem" in zr));
  if (!("problem" in zr)) {
    assert.equal(zr.model.fields.find((f) => f.variable === "PLY_MAX_1")!.values[0], 0);
    assert.equal(zr.model.fields.find((f) => f.variable === "PLY_TSAIWU_1")!.values[0], 0);
    assert.ok(
      Number.isNaN(
        zr.model.fields.find((f) => f.variable === "PLY_RESERVE_1")!.values[0]
      )
    );
  }
  check(zero, {
    variable: "Z",
    layout: VOIGT,
    angles: [0],
    strengths: [strength(1000, 800, 100, 120, 60)],
  });

  // Huge strengths: quadratic Tsai-Wu term underflows below 1e-300 and the
  // reserve factor uses the linear branch.
  const tinyStress = model([field("Nodal", "T", 6, 2, [1, 0, 0, 0, 0, 0, 2, 0, 0, 0, 0, 0])]);
  check(tinyStress, {
    variable: "T",
    layout: VOIGT,
    angles: [0],
    strengths: [strength(1e200, 1e200, 1e200, 1e200, 1e200)],
  });

  // Zero-row field.
  const empty = model([
    {
      kind: "Nodal",
      variable: "E",
      components: 6,
      ids: new Int32Array(0),
      values: new Float64Array(0),
    },
  ]);
  check(empty, {
    variable: "E",
    layout: VOIGT,
    angles: [0, 45],
    strengths: [strength(1000, 800, 100, 120, 60), strength(900, 700, 80, 110, 55)],
  });
});

test("plyFailure WASM matches TS for validation refusals and ambiguous fields", opts, () => {
  const rows = 2;
  const base = model([
    field("Nodal", "S", 6, rows, stressValues(rows)),
    field("Elemental", "S", 6, rows, stressValues(rows)),
  ]);
  const okStrength = [strength(1000, 800, 100, 120, 60)];
  const cases: PlyFailureParams[] = [
    { variable: "", layout: VOIGT, angles: [0], strengths: okStrength },
    {
      variable: "S",
      layout: { xx: 0 } as never,
      angles: [0],
      strengths: okStrength,
    },
    { variable: "S", layout: VOIGT, angles: [], strengths: [] },
    { variable: "S", layout: VOIGT, angles: [Number.NaN], strengths: okStrength },
    { variable: "S", layout: VOIGT, angles: [0, 45], strengths: okStrength },
    { variable: "S", layout: VOIGT, angles: [0], strengths: [] },
    {
      variable: "S",
      layout: VOIGT,
      angles: [0],
      strengths: [strength(0, 800, 100, 120, 60)],
    },
    {
      variable: "S",
      layout: VOIGT,
      angles: [0],
      strengths: [strength(1000, -1, 100, 120, 60)],
    },
    {
      variable: "S",
      layout: VOIGT,
      angles: [0],
      strengths: [strength(1000, 800, Number.NaN, 120, 60)],
    },
    {
      variable: "S",
      layout: VOIGT,
      angles: [0],
      strengths: [strength(1000, 800, 100, Number.POSITIVE_INFINITY, 60)],
    },
    {
      variable: "S",
      layout: VOIGT,
      angles: [0],
      strengths: [strength(1000, 800, 100, 120, 0)],
    },
    {
      variable: "NOPE",
      layout: VOIGT,
      angles: [0],
      strengths: okStrength,
    },
    {
      variable: "S",
      layout: VOIGT,
      angles: [0],
      strengths: okStrength,
      shear: "bad" as never,
    },
  ];
  for (const params of cases) check(base, params);
  // Ambiguous S resolved by kind, and outcome matches prefix sanitization.
  check(base, {
    variable: "S",
    kind: "Elemental",
    layout: VOIGT,
    angles: [0],
    strengths: okStrength,
    prefix: "A B/C",
  });
});

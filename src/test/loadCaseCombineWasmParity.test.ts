import { test } from "node:test";
import assert from "node:assert/strict";
import {
  computeMeshGeometryHash,
  computeMeshGeometryHashTs,
  combineLoadCases,
  combineLoadCasesTs,
  computeLoadEnvelope,
  computeLoadEnvelopeTs,
  type CombineResult,
  type EnvelopeDef,
  type EnvelopeResult,
  type LoadCombinationDef,
  type LoadedLoadCase,
} from "../parser/loadCaseCombineHost";
import type { FieldData, MdpaModel } from "../parser/types";
import { isMdpaWasmAvailable, loadMdpaWasm } from "../parser/mdpaWasm";

const available =
  isMdpaWasmAvailable() &&
  !!loadMdpaWasm()?.meshGeometryHash &&
  !!loadMdpaWasm()?.WasmLoadCaseTarget;
const opts = {
  skip: available ? false : "mdpa-core WASM with meshGeometryHash/WasmLoadCaseTarget not built",
};

function near(a: number, b: number, where: string, tol = 1e-13): void {
  if (Number.isNaN(a) && Number.isNaN(b)) return;
  if (a === b) return;
  const scale = Math.max(1, Math.abs(a), Math.abs(b));
  assert.ok(Math.abs(a - b) <= tol * scale, `${where}: ${a} vs ${b}`);
}

function field(
  kind: FieldData["kind"],
  variable: string,
  components: number,
  ids: number[],
  values: number[]
): FieldData {
  return {
    kind,
    variable,
    components,
    ids: Int32Array.from(ids),
    values: Float64Array.from(values),
  };
}

function model(fields: FieldData[], coords?: number[], nodeIds?: number[]): MdpaModel {
  const ids = nodeIds ?? [1, 2, 3, 4];
  const c = coords ?? [0, 0, 0, 1, 0, 0, 1, 1, 0, 0, 1, 0];
  return {
    nodeCount: c.length / 3,
    nodeIds: Int32Array.from(ids),
    coords: Float32Array.from(c),
    blocks: [],
    subModelParts: [],
    meta: [],
    diagnostics: [],
    is3D: false,
    bounds: { min: [0, 0, 0], max: [1, 1, 1] },
    fields,
  };
}

function loaded(
  label: string,
  filePath: string,
  m: MdpaModel,
  hash = computeMeshGeometryHashTs(m),
  isNonlinear = false
): LoadedLoadCase {
  return {
    label,
    path: filePath,
    model: m,
    meshHash: hash,
    isNonlinear,
    analysisType: isNonlinear ? "non_linear" : "linear",
  };
}

function compareFields(
  got: FieldData[],
  want: FieldData[],
  label: string
): void {
  assert.equal(got.length, want.length, `${label}: fields length`);
  for (let i = 0; i < want.length; i++) {
    const g = got[i];
    const w = want[i];
    assert.equal(g.kind, w.kind, `${label}: field[${i}].kind`);
    assert.equal(g.variable, w.variable, `${label}: field[${i}].variable`);
    assert.equal(g.components, w.components, `${label}: field[${i}].components`);
    assert.deepStrictEqual(Array.from(g.ids), Array.from(w.ids), `${label}: field[${i}].ids`);
    assert.equal(g.values.length, w.values.length, `${label}: field[${i}].values length`);
    for (let k = 0; k < w.values.length; k++) {
      near(g.values[k], w.values[k], `${label}: field[${i}].values[${k}]`);
    }
  }
}

function compareCombine(
  got: CombineResult,
  want: CombineResult,
  label: string
): void {
  assert.equal(got.name, want.name, `${label}: name`);
  assert.equal(got.baseHash, want.baseHash, `${label}: baseHash`);
  assert.deepStrictEqual(got.sources, want.sources, `${label}: sources`);
  assert.deepStrictEqual(got.linearityWarnings, want.linearityWarnings, `${label}: warnings`);
  assert.equal(got.gaps, want.gaps, `${label}: gaps`);
  assert.equal(got.summary, want.summary, `${label}: summary`);
  compareFields(got.fields, want.fields, label);
}

function compareEnvelope(
  got: EnvelopeResult,
  want: EnvelopeResult,
  label: string
): void {
  assert.equal(got.name, want.name, `${label}: name`);
  assert.equal(got.mode, want.mode, `${label}: mode`);
  assert.equal(got.baseHash, want.baseHash, `${label}: baseHash`);
  assert.deepStrictEqual(got.sources, want.sources, `${label}: sources`);
  assert.deepStrictEqual(got.linearityWarnings, want.linearityWarnings, `${label}: warnings`);
  assert.equal(got.gaps, want.gaps, `${label}: gaps`);
  assert.equal(got.summary, want.summary, `${label}: summary`);
  compareFields(got.fields, want.fields, `${label}: fields`);
  compareFields(got.governingFields, want.governingFields, `${label}: governing`);
}

function snapshotModel(m: MdpaModel): string {
  return JSON.stringify({
    nodeCount: m.nodeCount,
    nodeIds: Array.from(m.nodeIds),
    coords: Array.from(m.coords),
    fields: m.fields.map((f) => ({
      kind: f.kind,
      variable: f.variable,
      components: f.components,
      ids: Array.from(f.ids),
      values: Array.from(f.values),
    })),
  });
}

test("mesh geometry hash WASM matches TS for ids, coordinates, -0, NaN and infinities", opts, () => {
  const cases: Array<{ m: MdpaModel; label: string }> = [
    {
      m: model([], [0, 0, 0, 1, 0, 0, 1, 1, 0, 0, 1, 0], [1, 2, 3, 4]),
      label: "simple",
    },
    {
      m: model(
        [],
        [0, -0, 1.4e-45, 1e-40, -1e-40, 3.4028235e38, -3.4028235e38, 1.5, -2.25],
        [7, -3, 2147483647]
      ),
      label: "subnormal/boundary ids",
    },
    {
      m: model(
        [],
        [NaN, Infinity, -Infinity, 0, -0, 1.25, -1.25, 0, 0, 2, 3, 4],
        [1, 2, 3, 4]
      ),
      label: "non-finite coords",
    },
    {
      m: model([], [], []),
      label: "empty",
    },
  ];
  for (const { m, label } of cases) {
    const before = snapshotModel(m);
    assert.equal(computeMeshGeometryHash(m), computeMeshGeometryHashTs(m), label);
    assert.equal(snapshotModel(m), before, `${label}: mutated`);
  }
  // Changing any component changes the hash.
  const a = model([], [0, 0, 0]);
  const b = model([], [0, -0, 0]);
  const c = model([], [0, 1, 0]);
  assert.equal(computeMeshGeometryHash(a), computeMeshGeometryHashTs(a));
  assert.equal(computeMeshGeometryHash(b), computeMeshGeometryHashTs(b));
  assert.equal(computeMeshGeometryHash(c), computeMeshGeometryHashTs(c));
  assert.notEqual(computeMeshGeometryHash(a), computeMeshGeometryHash(c));
});

test("load-case combine WASM matches TS for multiple terms, vector/scalar fields, gaps, duplicate/missing ids, filters and warnings", opts, () => {
  const coords = [
    0, 0, 0, 1, 0, 0, 1, 1, 0, 0, 1, 0,
    2, 0, 0, 2, 1, 0,
  ];
  const refIds = [10, 20, 30, 40, 20, 50];
  const base = model(
    [
      field("Nodal", "U", 3, refIds, [
        1, 2, 3,
        4, 5, 6,
        7, 8, 9,
        10, 11, 12,
        13, 14, 15,
        16, 17, 18,
      ]),
      field("Elemental", "S", 2, [1, 2, 3], [1, 2, 3, 4, 5, 6]),
    ],
    coords
  );
  const caseB = model(
    [
      // Duplicate id 20: last row wins; id 30 stored as non-finite; id 50 missing.
      field("Nodal", "U", 3, [10, 20, 40, 20], [
        10, 20, 30,
        -1, -2, -3,
        40, 50, 60,
        100, 200, 300,
      ]),
      field("Elemental", "S", 2, [1, 2, 3], [10, 20, 30, 40, 50, 60]),
    ],
    coords
  );
  const caseC = model(
    [
      field("Nodal", "U", 3, [10, 20, 30, 40, 50], [
        1, 1, 1,
        2, 2, 2,
        Number.NaN, 3, 3,
        4, 4, 4,
        5, 5, 5,
      ]),
      field("Elemental", "S", 2, [1, 2], [7, 8, 9, 10]),
    ],
    coords
  );
  const baseHash = computeMeshGeometryHash(base);
  const cA = loaded("A", "a.vtu", base, baseHash);
  const cB = loaded("B", "b.vtu", caseB, baseHash, true);
  const cC = loaded("C", "c.vtu", caseC, baseHash);
  const terms = [
    { term: { path: "a.vtu", factor: 2, label: "A" }, caseData: cA },
    { term: { path: "b.vtu", factor: -0.5 }, caseData: cB },
    { term: { path: "c.vtu", factor: 0 }, caseData: cC },
  ];
  const defs: LoadCombinationDef[] = [
    {
      name: "2A-0.5B",
      terms: [
        { path: "a.vtu", factor: 2 },
        { path: "b.vtu", factor: -0.5 },
        { path: "c.vtu", factor: 0 },
      ],
    },
    {
      name: "OnlyS",
      terms: [{ path: "a.vtu", factor: 1 }],
      fields: ["S", "U"],
    },
  ];
  const beforeBase = snapshotModel(base);
  const beforeB = snapshotModel(caseB);
  const beforeC = snapshotModel(caseC);
  for (const def of defs) {
    const got = combineLoadCases(base, terms, def);
    const want = combineLoadCasesTs(base, terms, def);
    compareCombine(got, want, def.name);
    if (def.name === "2A-0.5B") {
      assert.ok(got.gaps > 0);
      assert.equal(got.fields.length, 2);
      assert.equal(got.linearityWarnings.length, 1);
      // Output ids copy the reference field, including duplicates and order.
      assert.deepStrictEqual(Array.from(got.fields[0].ids), refIds);
      assert.notEqual(got.fields[0].ids, base.fields[0].ids);
    } else {
      assert.equal(got.fields.length, 2);
    }
  }
  assert.equal(snapshotModel(base), beforeBase, "base mutated");
  assert.equal(snapshotModel(caseB), beforeB, "case B mutated");
  assert.equal(snapshotModel(caseC), beforeC, "case C mutated");

  // A subset of common fields is selected, and an all-finite single-term sum works.
  const single = {
    name: "Single",
    terms: [{ path: "a.vtu", factor: 1 }],
  };
  compareCombine(
    combineLoadCases(base, [{ term: { path: "a.vtu", factor: 1 }, caseData: cA }], single),
    combineLoadCasesTs(base, [{ term: { path: "a.vtu", factor: 1 }, caseData: cA }], single),
    "single"
  );

  // Error parity: empty terms, mismatched mesh, requested missing field.
  const errCases: Array<() => unknown> = [
    () => combineLoadCases(base, [], single),
    () =>
      combineLoadCases(
        base,
        [
          { term: { path: "a.vtu", factor: 1 }, caseData: cA },
          { term: { path: "b.vtu", factor: 1 }, caseData: loaded("Bad", "bad.vtu", caseB, "ffffffffffffffff") },
        ],
        single
      ),
    () => combineLoadCases(base, [{ term: { path: "a.vtu", factor: 1 }, caseData: cA }], { name: "Missing", terms: [{ path: "a", factor: 1 }], fields: ["NOPE"] }),
  ];
  const errTs: Array<() => unknown> = [
    () => combineLoadCasesTs(base, [], single),
    () =>
      combineLoadCasesTs(
        base,
        [
          { term: { path: "a.vtu", factor: 1 }, caseData: cA },
          { term: { path: "b.vtu", factor: 1 }, caseData: loaded("Bad", "bad.vtu", caseB, "ffffffffffffffff") },
        ],
        single
      ),
    () => combineLoadCasesTs(base, [{ term: { path: "a.vtu", factor: 1 }, caseData: cA }], { name: "Missing", terms: [{ path: "a", factor: 1 }], fields: ["NOPE"] }),
  ];
  for (let i = 0; i < errCases.length; i++) {
    let gotMsg = "";
    let wantMsg = "";
    assert.throws(errCases[i], (e: Error) => ((gotMsg = e.message), true));
    assert.throws(errTs[i], (e: Error) => ((wantMsg = e.message), true));
    assert.equal(gotMsg, wantMsg, `error[${i}]`);
  }
});

test("load-case envelope WASM matches TS for max/min/absMax ties, gaps, governing indices, filters and errors", opts, () => {
  const coords = [0, 0, 0, 1, 0, 0, 2, 0, 0, 3, 0, 0];
  const ids = [1, 2, 3, 4, 2];
  const f1 = model(
    [
      field("Nodal", "V", 3, ids, [
        1, 0, 0,
        5, 1, 0,
        -2, 0, 4,
        0, Number.NaN, 0,
        3, 3, 3,
      ]),
      field("Nodal", "T", 1, ids, [1, -4, 3, 0, 2]),
    ],
    coords
  );
  const f2 = model(
    [
      field("Nodal", "V", 3, ids, [
        -1, 0, 0,
        2, 0, 0,
        -9, 0, 3,
        0, Number.NaN, 0,
        3, 3, 3,
      ]),
      field("Nodal", "T", 1, [1, 2, 4, 2], [-1, 4, 0, 2]),
    ],
    coords
  );
  const f3 = model(
    [
      field("Nodal", "V", 3, ids, [
        2, 0, 0,
        3, 0, 0,
        6, 0, 10,
        Number.NaN, 0, 0,
        -3, -3, -3,
      ]),
      field("Nodal", "T", 1, ids, [2, 3, 6, -1, -2]),
    ],
    coords
  );
  const baseHash = computeMeshGeometryHash(f1);
  const sources = [
    loaded("C1", "c1.vtu", f1, baseHash),
    loaded("C2", "c2.vtu", f2, baseHash, true),
    loaded("C3", "c3.vtu", f3, baseHash),
  ];
  const before = sources.map((s) => snapshotModel(s.model));
  for (const mode of ["max", "min", "absMax"] as const) {
    const def: EnvelopeDef = {
      name: `Env_${mode}`,
      mode,
      sources: [{ path: "c1.vtu" }, { path: "c2.vtu" }, { path: "c3.vtu" }],
    };
    const got = computeLoadEnvelope(f1, sources, def);
    const want = computeLoadEnvelopeTs(f1, sources, def);
    compareEnvelope(got, want, mode);
    assert.equal(got.fields.length, 2);
    assert.equal(got.governingFields.length, 2);
    assert.equal(got.governingFields[0].variable, "V_GOVERNING");
    assert.equal(got.governingFields[1].variable, "T_GOVERNING");
    assert.deepStrictEqual(got.governingFields[0].ids, got.fields[0].ids);
    assert.notEqual(got.governingFields[0].ids, got.fields[0].ids);
    assert.ok(got.gaps > 0);
    assert.equal(got.linearityWarnings.length, 1);
  }
  // Field filter selects only T.
  const filtered: EnvelopeDef = {
    name: "Filtered",
    mode: "absMax",
    sources: [{ path: "c1.vtu" }, { path: "c2.vtu" }],
    fields: ["T"],
  };
  compareEnvelope(
    computeLoadEnvelope(f1, sources.slice(0, 2), filtered),
    computeLoadEnvelopeTs(f1, sources.slice(0, 2), filtered),
    "filtered"
  );
  for (let i = 0; i < sources.length; i++) {
    assert.equal(snapshotModel(sources[i].model), before[i], `source[${i}] mutated`);
  }

  // Error parity: empty sources, mismatched hash, requested missing field.
  const calls: Array<[() => unknown, () => unknown]> = [
    [
      () => computeLoadEnvelope(f1, [], { ...filtered, sources: [] }),
      () => computeLoadEnvelopeTs(f1, [], { ...filtered, sources: [] }),
    ],
    [
      () =>
        computeLoadEnvelope(f1, [sources[0], loaded("Bad", "bad.vtu", f2, "0000000000000000")], filtered),
      () =>
        computeLoadEnvelopeTs(f1, [sources[0], loaded("Bad", "bad.vtu", f2, "0000000000000000")], filtered),
    ],
    [
      () => computeLoadEnvelope(f1, [sources[0]], { ...filtered, fields: ["NOPE"] }),
      () => computeLoadEnvelopeTs(f1, [sources[0]], { ...filtered, fields: ["NOPE"] }),
    ],
  ];
  for (let i = 0; i < calls.length; i++) {
    let gotMsg = "";
    let wantMsg = "";
    assert.throws(calls[i][0], (e: Error) => ((gotMsg = e.message), true));
    assert.throws(calls[i][1], (e: Error) => ((wantMsg = e.message), true));
    assert.equal(gotMsg, wantMsg, `envelope error[${i}]`);
  }
});

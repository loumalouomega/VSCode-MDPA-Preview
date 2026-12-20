import { test } from "node:test";
import assert from "node:assert/strict";
import { computeTensorInvariants, resolveDerivedTensorForProbe } from "../parser/tensorInvariantsHost";
import {
  computeTensorInvariantsTs,
  resolveDerivedTensorForProbe as resolveDerivedTensorForProbeTs,
  type TensorInvariantsParams,
} from "../parser/tensorInvariants";
import { isMdpaWasmAvailable, loadMdpaWasm } from "../parser/mdpaWasm";
import { flowDuct } from "./fixtures/shapes";
import type { FieldData, MdpaModel } from "../parser/types";

const available = isMdpaWasmAvailable() && !!loadMdpaWasm()?.WasmTensorInvariants;
const opts = { skip: available ? false : "mdpa-core WASM with WasmTensorInvariants not built" };

function nearNumber(a: number, b: number, tol: number, where: string): void {
  if (Number.isNaN(a) && Number.isNaN(b)) return;
  if (a === b) return;
  const scale = Math.max(1, Math.abs(a), Math.abs(b));
  assert.ok(Math.abs(a - b) <= tol * scale, `${where}: ${a} vs ${b}`);
}

function nearResult(got: ReturnType<typeof computeTensorInvariants>, want: ReturnType<typeof computeTensorInvariants>, label: string): void {
  assert.equal(got.summary, want.summary, `${label} summary`);
  assert.equal(got.fields.length, want.fields.length, `${label} field count`);
  for (let f = 0; f < want.fields.length; f++) {
    const g = got.fields[f];
    const w = want.fields[f];
    assert.equal(g.kind, w.kind, `${label} field ${f} kind`);
    assert.equal(g.components, w.components, `${label} field ${f} components`);
    assert.equal(g.variable, w.variable, `${label} field ${f} variable`);
    assert.deepEqual(g.ids, w.ids, `${label} field ${f} ids`);
    assert.deepEqual(g.dimensions, w.dimensions, `${label} field ${f} dims`);
    assert.equal(g.values.length, w.values.length, `${label} field ${f} length`);
    for (let i = 0; i < w.values.length; i++) {
      nearNumber(g.values[i], w.values[i], 1e-11, `${label} field ${w.variable}[${i}]`);
    }
  }
  if (want.principalGlyphs) {
    assert.ok(got.principalGlyphs, `${label} missing glyphs`);
    const g = got.principalGlyphs;
    const w = want.principalGlyphs;
    assert.equal(g.count, w.count, `${label} glyph count`);
    assert.equal(g.points.length, w.points.length, `${label} glyph points length`);
    assert.equal(g.axes.length, w.axes.length, `${label} glyph axes length`);
    assert.equal(g.values.length, w.values.length, `${label} glyph values length`);
    for (let i = 0; i < w.points.length; i++) nearNumber(g.points[i], w.points[i], 1e-6, `${label} point[${i}]`);
    for (let i = 0; i < w.axes.length; i++) nearNumber(g.axes[i], w.axes[i], 1e-6, `${label} axis[${i}]`);
    for (let i = 0; i < w.values.length; i++) nearNumber(g.values[i], w.values[i], 1e-6, `${label} glyph value[${i}]`);
  } else {
    assert.equal(got.principalGlyphs, undefined, `${label} unexpected glyphs`);
  }
  // Derived fields are attached to the returned model in the same order.
  const gf = got.model.fields.filter((f) => f.kind === want.fields[0]?.kind && f.variable.startsWith(want.fields[0]?.variable.split("_").slice(0, -1).join("_") ?? "\u0000"));
  assert.ok(gf.length >= want.fields.length, `${label} model fields`);
}

function withField(
  model: MdpaModel,
  kind: FieldData["kind"],
  variable: string,
  components: number,
  ids: Int32Array,
  fill: (id: number, index: number) => number[]
): MdpaModel {
  const values = new Float64Array(ids.length * components);
  for (let i = 0; i < ids.length; i++) values.set(fill(ids[i], i), i * components);
  model.fields.push({ kind, variable, components, ids, values });
  return model;
}

function stressField(): MdpaModel {
  const model = flowDuct();
  return withField(
    model,
    "Nodal",
    "STRESS",
    6,
    new Int32Array(model.nodeIds),
    (_id, i) => {
      const x = model.coords[i * 3];
      const y = model.coords[i * 3 + 1];
      const z = model.coords[i * 3 + 2];
      return [2 + x, -1 + 0.5 * y, 0.25 * z, 0.3 + x * y, -0.2 - y * z, 0.7 * x - z];
    }
  );
}

const ALL_INVARIANTS: TensorInvariantsParams["invariants"] = [
  "trace",
  "hydrostatic",
  "vonMises",
  "signedVonMises",
  "tresca",
  "j2",
  "deviatoricNorm",
  "principalMax",
  "principalMid",
  "principalMin",
  "maxShear",
];

test("tensor invariants WASM matches the TS oracle on nodal fields, all invariants and glyphs", opts, () => {
  const model = stressField();
  const params: TensorInvariantsParams = {
    variable: "STRESS",
    invariants: ALL_INVARIANTS,
    includePrincipalGlyphs: true,
  };
  nearResult(computeTensorInvariants(model, params), computeTensorInvariantsTs(model, params), "nodal all");
});

test("tensor invariants WASM matches cylindrical transforms and layout/shear variants", opts, () => {
  const model = stressField();
  const cases: { label: string; params: TensorInvariantsParams; model?: MdpaModel }[] = [
    {
      label: "cyl z",
      params: {
        variable: "STRESS",
        invariants: ["vonMises", "principalMax"],
        cylindrical: { axis: [0, 0, 1], origin: [1, 1, 0], reference: [1, 0, 0] },
        includePrincipalGlyphs: true,
      },
    },
    {
      label: "cyl tilted axis",
      params: {
        variable: "STRESS",
        invariants: ["vonMises"],
        cylindrical: { axis: [1, 2, 3], origin: [0.2, -0.1, 0.5], reference: [0, 0, 1] },
      },
    },
    {
      label: "cyl self reference",
      params: {
        variable: "STRESS",
        invariants: ["trace"],
        cylindrical: { axis: [1, 0, 0], origin: [0, 0, 0] },
      },
    },
    {
      label: "engineering shear",
      params: {
        variable: "STRESS",
        shear: "engineering",
        invariants: ["vonMises", "tresca", "maxShear"],
      },
    },
  ];
  for (const c of cases) {
    const m = c.model ?? model;
    nearResult(computeTensorInvariants(m, c.params), computeTensorInvariantsTs(m, c.params), c.label);
  }
});

test("tensor invariants WASM matches element/condition centroids and 2D/9/4 layouts", opts, () => {
  const base = flowDuct();
  const elemIds = new Int32Array(base.blocks.find((b) => b.kind === "Elements")!.entityIds);
  const elem = structuredClone(base);
  elem.fields = [];
  withField(elem, "Elemental", "STRESS", 6, elemIds, (id) => [id, -id, 0.5 * id, 1, 2, 3]);
  const elemParams: TensorInvariantsParams = {
    variable: "STRESS",
    kind: "Elemental",
    invariants: ["trace", "vonMises"],
    cylindrical: { axis: [0, 1, 0] },
    includePrincipalGlyphs: true,
  };
  nearResult(computeTensorInvariants(elem, elemParams), computeTensorInvariantsTs(elem, elemParams), "elemental");

  const condIds = new Int32Array(base.blocks.find((b) => b.kind === "Conditions")!.entityIds);
  const cond = structuredClone(base);
  cond.fields = [];
  withField(cond, "Conditional", "STRESS", 6, condIds, (id) => [-id, 0, id, 0.5, -0.5, 0]);
  const condParams: TensorInvariantsParams = {
    variable: "STRESS",
    kind: "Conditional",
    invariants: ["tresca", "principalMid"],
    cylindrical: { axis: [0, 1, 0], origin: [0, 0, 0] },
    includePrincipalGlyphs: true,
  };
  nearResult(computeTensorInvariants(cond, condParams), computeTensorInvariantsTs(cond, condParams), "conditional");

  const layouts: { components: number; params: TensorInvariantsParams }[] = [
    { components: 9, params: { variable: "T", invariants: ["vonMises", "principalMax"] } },
    { components: 4, params: { variable: "T", invariants: ["trace", "tresca"] } },
    { components: 3, params: { variable: "T", invariants: ["vonMises", "principalMin"] } },
    {
      components: 7,
      params: {
        variable: "T",
        layout: { xx: 6, yy: 5, zz: 4, xy: 3, yz: 2, xz: 1 },
        shear: "engineering",
        invariants: ["vonMises", "maxShear"],
      },
    },
  ];
  for (const l of layouts) {
    const m = flowDuct();
    m.fields = [];
    const ids = new Int32Array(m.nodeIds);
    withField(m, "Nodal", "T", l.components, ids, (_id, i) =>
      Array.from({ length: l.components }, (_, k) => (i + 1) * 0.1 * (k + 1) - 0.3 * k)
    );
    nearResult(
      computeTensorInvariants(m, l.params),
      computeTensorInvariantsTs(m, l.params),
      `layout ${l.components}`
    );
  }
});

test("tensor invariants WASM propagates validation errors like the TS oracle", opts, () => {
  const model = flowDuct();
  const check = (params: TensorInvariantsParams, message: RegExp) => {
    assert.throws(() => computeTensorInvariants(model, params), message);
    assert.throws(() => computeTensorInvariantsTs(model, params), message);
  };
  check({ variable: "MISSING" }, /No Nodal field/);
  model.fields.push({
    kind: "Nodal",
    variable: "SHORT",
    components: 2,
    ids: new Int32Array(model.nodeIds),
    values: new Float64Array(model.nodeIds.length * 2),
  });
  check({ variable: "SHORT" }, /supply an explicit tensor layout/);
});

test("derived tensor probe resolution uses the WASM kernel path like the TS oracle", opts, () => {
  const model = stressField();
  const got = resolveDerivedTensorForProbe(model, "STRESS:vonMises");
  const want = resolveDerivedTensorForProbeTs(model, "STRESS:vonMises");
  assert.equal(got.variable, want.variable);
  const gf = got.model.fields.find((f) => f.kind === "Nodal" && f.variable === got.variable)!;
  const wf = want.model.fields.find((f) => f.kind === "Nodal" && f.variable === want.variable)!;
  assert.deepEqual(gf.ids, wf.ids);
  for (let i = 0; i < wf.values.length; i++) nearNumber(gf.values[i], wf.values[i], 1e-11, `derived[${i}]`);
});

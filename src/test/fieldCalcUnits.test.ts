import { test } from "node:test";
import assert from "node:assert/strict";
import * as fs from "node:fs";
import * as os from "node:os";
import * as path from "node:path";
import { checkFormulaUnits, parseUnitsText, unitSentence } from "../parser/fieldCalcUnits";
import { applyOp } from "../parser/operations";
import { parseMdpa } from "../parser/mdpaParser";
import { meshFormulaPreview } from "../mcp/tools";

const MESH = `Begin Nodes
1 0 0 0
2 1 0 0
3 0 1 0
End Nodes
Begin Elements Element2D3N
1 0 1 2 3
End Elements
Begin NodalData VON_MISES_STRESS
1 0 100
2 0 125
3 0 250
End NodalData
`;

test("a ratio of two stresses with their units is dimensionless", async () => {
  const model = parseMdpa(MESH);
  const units = parseUnitsText("VON_MISES_STRESS=MPa, yield=250 MPa");
  const check = checkFormulaUnits(model, "yield / VON_MISES_STRESS", "Nodal", units);
  assert.equal(check.units, "checked");
  assert.equal(unitSentence(check), "Units checked: the result is dimensionless.");
  const done = applyOp(model, { op: "fieldCalc", expr: "yield / VON_MISES_STRESS", location: "Nodal", output: "SF", units });
  const field = done.model.fields.find((f) => f.variable === "SF")!;
  assert.deepEqual(Array.from(field.values), [2.5, 2, 1]);
  assert.deepEqual(field.dimensions?.exponents, [0, 0, 0, 0, 0, 0, 0]);
});

test("incompatible units are refused and nothing is added", async () => {
  const model = parseMdpa(MESH);
  const units = { VON_MISES_STRESS: "Pa", x: "m" };
  assert.throws(() => checkFormulaUnits(model, "VON_MISES_STRESS + x", "Nodal", units), /cannot add Pa and m/);
  const done = applyOp(model, { op: "fieldCalc", expr: "VON_MISES_STRESS + x", location: "Nodal", output: "BAD", units });
  assert.equal(done.noop, true);
  assert.match(done.message ?? "", /Incompatible units/);
});

test("a name without a unit is reported as unchecked", async () => {
  const model = parseMdpa(MESH);
  const check = checkFormulaUnits(model, "VON_MISES_STRESS * x + 1e5", "Nodal", { x: "mm" });
  assert.equal(check.units, "unchecked");
  assert.deepEqual(check.missing, ["von_mises_stress"]);
  assert.match(check.expr, /\(x\*0\.001\) \+ 1e5$/);
  assert.throws(() => checkFormulaUnits(model, "x", "Nodal", { x: "mPa" }), /ambiguous/);
  assert.throws(() => checkFormulaUnits(model, "x", "Nodal", { nothing: "m" }), /no "nothing"/);
});

test("mesh_formula_preview evaluates without writing", async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "units-"));
  const file = path.join(dir, "m.mdpa");
  fs.writeFileSync(file, MESH);
  const out = (await meshFormulaPreview({ path: file, expr: "yield / VON_MISES_STRESS", units: { VON_MISES_STRESS: "MPa", yield: "250 MPa" } })) as Record<string, unknown>;
  assert.deepEqual([out.units, out.unit, out.count, out.min, out.max], ["checked", "1", 3, 1, 2.5]);
  assert.equal(fs.readFileSync(file, "utf8"), MESH);
});

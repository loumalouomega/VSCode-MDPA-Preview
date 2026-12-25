import { test } from "node:test";
import assert from "node:assert/strict";
import * as fs from "node:fs";
import * as os from "node:os";
import * as path from "node:path";
import { importPresetFile } from "../problemtype/materialLibrary";

// Made-up values in the FreeCAD card layout; no FreeCAD data is copied here.
const parent = `---
General:
  UUID: "aaaa"
  Name: "Base"
Models:
  Thermal:
    UUID: 'x'
    SpecificHeat: "0.5 kJ/kg/K"
    ThermalConductivity: "10 W/m/K"
`;
const child = `---
General:
  UUID: "bbbb"
  Author: "A. Author"
  License: "CC-BY-3.0"
  Name: "Test Alloy"
Inherits:
  Base:
    UUID: "aaaa"
Models:
  Father:
    Father: "Metal"
  LinearElastic:
    Density: "5000 kg/m^3"
    PoissonRatio: "0.25"
    YoungsModulus: "100 GPa"
  Thermal:
    ThermalConductivity: "20 W/m/K"
  Costs:
    SpecificPrice: "3"
  Fluid:
    DynamicViscosity: "2 lb/ft/s"
AppearanceModels:
  BasicRendering:
    DiffuseColor: "(1, 0, 0, 1)"
`;

const workspace = () => {
  // Nested, so one test's cards are never another's neighbours.
  const dir = path.join(fs.mkdtempSync(path.join(os.tmpdir(), "fcmat-")), "library", "cards");
  fs.mkdirSync(dir, { recursive: true });
  const card = (name: string, text: string) => {
    const file = path.join(dir, name);
    fs.writeFileSync(file, text);
    return file;
  };
  return { dir, card };
};

test("a card imports with converted units, inherited values, author and licence", () => {
  const { dir, card } = workspace();
  card("base.FCMat", parent);
  const r = importPresetFile(card("alloy.FCMat", child), [dir], []);
  const [preset] = r.presets;
  assert.deepEqual(preset.values, { SPECIFIC_HEAT: 500, CONDUCTIVITY: 20, DENSITY: 5000, POISSON_RATIO: 0.25, YOUNG_MODULUS: 1e11 });
  assert.match(preset.source.name, /"Test Alloy" by A\. Author/);
  assert.match(preset.source.note ?? "", /CC-BY-3\.0/);
  assert.ok(preset.laws.includes("thermal") && preset.laws.includes("linear_elastic_3d"));
  assert.ok(r.warnings.some((w) => /DynamicViscosity "2 lb\/ft\/s".*unit/.test(w)));
  assert.ok(r.warnings.some((w) => /nothing is read from Costs/.test(w)));
  assert.ok(fs.existsSync(r.written));
});

test("a missing parent is named; a card with no source needs one from the user", () => {
  const { dir, card } = workspace();
  const bare = card("bare.FCMat", child.replace(/  Author.*\n  License.*\n/, ""));
  assert.throws(() => importPresetFile(bare, [dir], []), /names no source/);
  const r = importPresetFile(bare, [dir], [], "Supplier sheet 12");
  assert.equal(r.presets[0].source.name, "Supplier sheet 12");
  assert.ok(r.warnings.some((w) => /parent card "Base" was not found/.test(w)));
});

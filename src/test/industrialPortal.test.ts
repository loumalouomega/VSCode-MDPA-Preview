import { defaultCaseState } from "../problemtype/api";
import { structural } from "../problemtype/builtins/structural";
import { parseMdpa } from "../parser/mdpaParser";
import { planCaseMesh } from "../problemtype/caseMesh";
import { generateCase } from "../problemtype/generate";

import { test } from "node:test";
import assert from "node:assert/strict";
import { geometry, portalCase, portalDefaults, portalLoads, actions, design } from "../problemtype/sections/portal";

for (const spatial of [false, true])
  test("Industrial portal tributary loads " + (spatial ? "3D" : "2D"), () => {
    const p = { ...portalDefaults, spatial };
    const m = geometry(p);
    const { loads } = portalLoads(p, m, Object.fromEntries(Object.keys(p.sections).map((k) => [k, 0])));
    const total = (key: string, i: number) => loads[key].reduce((sum, f) => sum + f[i], 0);
    const width = p.spacing * (spatial ? p.bays : 1);
    assert.equal(m.supports.length, spatial ? 12 : 2);
    assert.equal(actions(p).length, spatial ? 25 : 19);
    assert.equal(total("Q", 1), -p.span * width * p.live * 1000);
    assert.equal(total("SL", 1), 0.75 * total("S", 1));
    assert.equal(total("SR", 1), total("SL", 1));
    assert.ok(Math.abs(total("WXp", 0) + total("WXm", 0)) < 1e-6);
    if (spatial) {
      assert.equal(m.bars.filter((b) => b.family === "Braces").length, 16);
      assert.ok(
        Math.abs(total("WZp", 2) - p.wind * 1000 * (p.pressure + p.suction) * p.span * (p.height + p.rise / 2)) < 1e-6,
      );
    }
  });
test("Mono pitch, end overrides, stepped sections and invalid inputs", () => {
  const p = { ...portalDefaults, ridge: 1, haunch: 0.2, endSections: { Rafters: "IPE 500" } };
  const m = geometry(p);
  assert.ok(m.bars.some((b) => b.group === "EndRaftersStep2"));
  assert.match(design(p, "EndRaftersStep2").name, /IPE 500/);
  assert.equal(m.nodes[m.ridge[0] - 1][0], p.span);
  assert.throws(() => geometry({ ...p, division: 0 }));
  assert.throws(() => geometry({ ...p, bays: 40, division: 40 }));
});

test("Regeneration preserves axial braces and hooks the independent load steps", async () => {
  const p = { ...portalDefaults, bays: 1, division: 1, roofPanels: 2, wallPanels: 2 };
  const { mesh, state } = portalCase(p, defaultCaseState(structural.decl));
  const plan = planCaseMesh(structural, parseMdpa(mesh), state, "mesh", true);
  assert.ok(plan.caseModel.blocks.some((b) => b.name === "TrussLinearElement3D2N"));
  const out = await generateCase(structural, plan.caseModel, state, plan.caseStem);
  assert.match(out.mainScript, /_apply_portal\(self\._GetSolver/);
  assert.match(out.mainScript, /portal-|_portal_collect/);
  assert.match(out.materials!, /TrussConstitutiveLaw/);
  assert.equal(JSON.parse(out.projectParameters).solver_settings.move_mesh_flag, false);
});

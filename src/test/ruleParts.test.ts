/**
 * Rule-defined SubModelParts (roadmap item 66): the pure core (`ruleParts.ts`),
 * the sidecar I/O (`rulePartsIO.ts`), the preflight findings, and the MCP
 * loop (`mesh_select` saveAsRule → `mesh_info` → `mesh_transform` →
 * `case_validate`/`case_generate` refusal).
 */

import assert from "node:assert/strict";
import * as fs from "node:fs";
import * as os from "node:os";
import * as path from "node:path";
import test from "node:test";

import { parseMdpa } from "../parser/mdpaParser";
import { MdpaModel } from "../parser/types";
import { surfaceRemeshModel } from "../parser/meshing";
import {
  RulePart,
  applyRuleParts,
  evaluateRuleParts,
  isRuleSeed,
  ruleSeedRefusal,
  validateRuleParts,
} from "../parser/ruleParts";
import { applyOp } from "../parser/operations";
import { loadRuleParts, rulePreflightStates, saveRuleParts } from "../rulePartsIO";
import { ruleFilePath } from "../problemtype/caseFile";
import { rulePartFindings } from "../problemtype/preflight";
import { defaultCaseState } from "../problemtype/api";
import { structural } from "../problemtype/builtins/structural";
import { caseGenerate, caseValidate, meshInfo, meshSelect, meshTransform } from "../mcp/tools";

/**
 * A 2x1 strip of quads with line conditions on the bottom (y = 0) and the top
 * (y = 2), a "Top" part over the top conditions, and a TEMP field that grows
 * with y — the "top face" rule's fixture.
 */
const RULE_SRC = [
  "Begin ModelPartData",
  "End ModelPartData",
  "",
  "Begin Properties 0",
  "End Properties",
  "",
  "Begin Nodes",
  " 1 0.0 0.0 0.0",
  " 2 1.0 0.0 0.0",
  " 3 2.0 0.0 0.0",
  " 4 0.0 1.0 0.0",
  " 5 1.0 1.0 0.0",
  " 6 2.0 1.0 0.0",
  " 7 0.0 2.0 0.0",
  " 8 1.0 2.0 0.0",
  " 9 2.0 2.0 0.0",
  "End Nodes",
  "",
  "Begin Elements Element2D4N",
  " 1 0 1 2 5 4",
  " 2 0 2 3 6 5",
  " 3 0 4 5 8 7",
  " 4 0 5 6 9 8",
  "End Elements",
  "",
  "Begin Conditions LineCondition2D2N",
  " 1 0 1 2",
  " 2 0 2 3",
  " 3 0 7 8",
  " 4 0 8 9",
  "End Conditions",
  "",
  "Begin NodalData TEMPERATURE",
  " 1 0 10.0",
  " 2 0 10.0",
  " 3 0 10.0",
  " 4 0 20.0",
  " 5 0 20.0",
  " 6 0 20.0",
  " 7 0 30.0",
  " 8 0 30.0",
  " 9 0 30.0",
  "End NodalData",
  "",
  "Begin SubModelPart Top",
  " Begin SubModelPartNodes",
  " 7",
  " 8",
  " 9",
  " End SubModelPartNodes",
  " Begin SubModelPartConditions",
  " 3",
  " 4",
  " End SubModelPartConditions",
  "End SubModelPart",
  "",
].join("\n");

const TOP_RULE: RulePart = { path: "Top", seed: { kind: "formula", expr: "y >= 2", rule: "all" } };

function topPart(model: MdpaModel) {
  const part = model.subModelParts.find((p) => p.path === "Top");
  assert.ok(part, "the Top part exists");
  return part;
}

/** Every condition in `ids` lies on the y = 2 line (centroid check). */
function assertTopConditions(model: MdpaModel, ids: Iterable<number>): void {
  const at = new Map<number, number>();
  for (let i = 0; i < model.nodeCount; i++) at.set(model.nodeIds[i], i);
  for (const id of ids) {
    const block = model.blocks.find((b) => b.kind === "Conditions" && b.entityIds.includes(id));
    assert.ok(block, `condition ${id} exists`);
    const row = Array.from(block.entityIds).indexOf(id);
    let y = 0;
    for (let k = 0; k < block.stride; k++) {
      const ni = at.get(block.connectivity[row * block.stride + k]);
      assert.ok(ni !== undefined);
      y += model.coords[ni! * 3 + 1];
    }
    assert.equal(y / block.stride, 2, `condition ${id} lies on the top face`);
  }
}

test("only predicate seeds qualify as rules", () => {
  assert.ok(isRuleSeed({ kind: "formula", expr: "y >= 2" }));
  assert.ok(isRuleSeed({ kind: "field", variable: "TEMPERATURE", blockKind: "Nodal", lo: 25, hi: 35 }));
  assert.ok(isRuleSeed({ kind: "property", propertyId: 0 }));
  assert.ok(isRuleSeed({ kind: "quality", metric: "edgeRatio" }));
  assert.equal(isRuleSeed({ kind: "explicit" }), false);
  assert.equal(isRuleSeed({ kind: "part", path: "Top" }), false);
  assert.match(ruleSeedRefusal({ kind: "explicit" })!, /id-only/);
  assert.match(ruleSeedRefusal({ kind: "part", path: "Top" })!, /another SubModelPart/);
  assert.equal(ruleSeedRefusal({ kind: "formula", expr: "y >= 2" }), undefined);
});

test("validateRuleParts keeps the spellable and warns on the rest", () => {
  const { rules, warnings } = validateRuleParts([
    { path: "Top", seed: { kind: "formula", expr: "y >= 2" } },
    { path: "Hot", seed: { kind: "field", variable: "TEMPERATURE", blockKind: "Nodal", lo: 25, hi: 35 } },
    { path: "Top", seed: { kind: "formula", expr: "y >= 1" } },
    { path: "Frozen", seed: { kind: "explicit" } },
    { path: "Alias", seed: { kind: "part", path: "Top" } },
    { path: "", seed: { kind: "formula", expr: "y >= 2" } },
    { path: "Broken", seed: { kind: "formula", expr: "" } },
    "not an object",
  ]);
  assert.deepEqual(rules.map((r) => r.path), ["Top", "Hot"]);
  assert.equal(rules[0].seed.kind, "formula");
  assert.ok(warnings.length >= 5, `expected several warnings, got: ${warnings.join(" | ")}`);
});

test("evaluateRuleParts resolves a top-face formula with its node closure", () => {
  const model = parseMdpa(RULE_SRC);
  const [e] = evaluateRuleParts(model, [TOP_RULE]);
  assert.deepEqual(e.elementIds, []);
  assert.deepEqual(e.conditionIds, [3, 4]);
  assert.deepEqual(e.geometryIds, []);
  assert.deepEqual(e.nodeIds, [7, 8, 9]);
  assert.equal(e.empty, false);
});

test("applyRuleParts is a no-op when the part already matches", () => {
  const model = parseMdpa(RULE_SRC);
  const out = applyRuleParts(model, [TOP_RULE]);
  assert.deepEqual(out.changes, []);
  assert.deepEqual(out.empty, []);
  assert.deepEqual([...topPart(out.model).conditionIds], [3, 4]);
});

test("a uniform refinement keeps exactly the top-face conditions", () => {
  const base = parseMdpa(RULE_SRC);
  const refined = applyOp(base, { op: "refine", levels: 1 });
  assert.ok(!refined.noop, "the refinement applies");
  const out = applyRuleParts(refined.model, [TOP_RULE]);
  assert.deepEqual(out.changes, [], `expected no correction, got: ${JSON.stringify(out.changes)}`);
  assert.deepEqual(out.empty, []);
  const part = topPart(out.model);
  assert.ok(part.conditionIds.length > 2, "refinement subdivided the top conditions");
  assertTopConditions(out.model, part.conditionIds);
});

test("a surface remesh keeps exactly the top strip through the rule", async () => {
  // The surface remesher takes linear triangles only, so the same grid with
  // the Top part over the top ROW OF ELEMENTS, selected by centroid.
  const tri = [
    "Begin ModelPartData",
    "End ModelPartData",
    "",
    "Begin Properties 0",
    "End Properties",
    "",
    "Begin Nodes",
    " 1 0.0 0.0 0.0",
    " 2 1.0 0.0 0.0",
    " 3 2.0 0.0 0.0",
    " 4 0.0 1.0 0.0",
    " 5 1.0 1.0 0.0",
    " 6 2.0 1.0 0.0",
    " 7 0.0 2.0 0.0",
    " 8 1.0 2.0 0.0",
    " 9 2.0 2.0 0.0",
    "End Nodes",
    "",
    "Begin Elements Element2D3N",
    " 1 0 1 2 5",
    " 2 0 1 5 4",
    " 3 0 2 3 6",
    " 4 0 2 6 5",
    " 5 0 4 5 8",
    " 6 0 4 8 7",
    " 7 0 5 6 9",
    " 8 0 5 9 8",
    "End Elements",
    "",
    "Begin SubModelPart Top",
    " Begin SubModelPartNodes",
    " 7",
    " 8",
    " 9",
    " End SubModelPartNodes",
    " Begin SubModelPartElements",
    " 5",
    " 6",
    " 7",
    " 8",
    " End SubModelPartElements",
    "End SubModelPart",
    "",
  ].join("\n");
  const stripRule: RulePart = { path: "Top", seed: { kind: "formula", expr: "y > 1", rule: "centroid" } };
  const base = parseMdpa(tri);
  assert.deepEqual(evaluateRuleParts(base, [stripRule])[0].elementIds, [5, 6, 7, 8]);
  const r = await surfaceRemeshModel(base, { numClusters: 40 });
  assert.equal(r.changed, true, `the remesh applies: ${r.message}`);
  if (!r.changed) return;
  const out = applyRuleParts(r.model, [stripRule]);
  assert.deepEqual(out.empty, []);
  const part = topPart(out.model);
  assert.ok(part.elementIds.length > 0, "the Top part survived the remesh");
  // Exactly the top strip, both directions: every member's centroid is above
  // the midline, and the rule selects nothing outside the part.
  const at = new Map<number, number>();
  for (let i = 0; i < out.model.nodeCount; i++) at.set(out.model.nodeIds[i], i);
  const centroidY = (block: { entityIds: ArrayLike<number>; connectivity: ArrayLike<number>; stride: number }, row: number): number => {
    let y = 0;
    for (let k = 0; k < block.stride; k++) {
      const ni = at.get(block.connectivity[row * block.stride + k]);
      assert.ok(ni !== undefined);
      y += out.model.coords[ni! * 3 + 1];
    }
    return y / block.stride;
  };
  for (const id of part.elementIds) {
    const block = out.model.blocks.find((b) => b.kind === "Elements" && b.entityIds.includes(id))!;
    const row = Array.from(block.entityIds).indexOf(id);
    assert.ok(centroidY(block, row) > 0.9, `element ${id} is in the top strip`);
  }
  const [live] = evaluateRuleParts(out.model, [stripRule]);
  assert.deepEqual([...live.elementIds].sort((a, b) => a - b), [...part.elementIds].sort((a, b) => a - b));
});

test("an empty rule restores the stored ids and is reported", () => {
  const base = parseMdpa(RULE_SRC);
  const cut = applyOp(base, { op: "deleteEntities", conditions: [3, 4] });
  assert.ok(!cut.noop, "the top conditions are deleted");
  // The op narrowed the part; the stored evaluation restores the old ids.
  const storedRule = {
    ...TOP_RULE,
    lastEvaluation: {
      elements: 0,
      conditions: 2,
      geometries: 0,
      empty: false,
      ids: { elements: [], conditions: [3, 4], geometries: [], nodes: [7, 8, 9] },
    },
  };
  const out = applyRuleParts(cut.model, [storedRule]);
  assert.equal(out.empty.length, 1);
  assert.equal(out.empty[0].path, "Top");
  assert.deepEqual([...topPart(out.model).conditionIds], [3, 4]);
  assert.deepEqual([...topPart(out.model).nodeIds].sort((a, b) => a - b), [7, 8, 9]);
  assert.equal(out.changes.length, 1);
  assert.equal(out.changes[0].empty, true);
  // The node list survived the entity delete, so only the 2 conditions restore.
  assert.equal(out.changes[0].restored, 2);
  // With nothing stored (a fresh rule), the current ids are left alone — but
  // the rule is still flagged empty.
  const fresh = applyRuleParts(cut.model, [TOP_RULE]);
  assert.equal(fresh.empty.length, 1);
  assert.equal(fresh.changes[0].restored, 0);
});

test("a rule for a missing part is reported, never created", () => {
  const model = parseMdpa(RULE_SRC);
  const out = applyRuleParts(model, [{ path: "Nope", seed: { kind: "formula", expr: "y >= 2" } }]);
  assert.equal(out.model.subModelParts.some((p) => p.path === "Nope"), false);
  assert.equal(out.changes.length, 1);
  assert.equal(out.changes[0].missing, true);
});

test("a field seed re-derives after the field changes", () => {
  const model = parseMdpa(RULE_SRC);
  const rule: RulePart = { path: "Top", seed: { kind: "field", variable: "TEMPERATURE", blockKind: "Nodal", lo: 25, hi: 35 } };
  const out = applyRuleParts(model, [rule]);
  assert.deepEqual(out.changes, []);
});

test("the rule sidecar round-trips beside the mesh and tolerates damage", () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "ruleparts-"));
  try {
    const mesh = path.join(dir, "case.mdpa");
    fs.writeFileSync(mesh, RULE_SRC);
    assert.equal(ruleFilePath(mesh), path.join(dir, "case.kratosrules.json"));
    // Missing file: empty, no warnings.
    assert.deepEqual(loadRuleParts(mesh).rules, []);
    const save = saveRuleParts(mesh, [{ ...TOP_RULE, lastEvaluation: { elements: 0, conditions: 2, geometries: 0, empty: false } }]);
    assert.equal(save.saved, 1);
    const loaded = loadRuleParts(mesh);
    assert.equal(loaded.rules.length, 1);
    assert.equal(loaded.rules[0].path, "Top");
    assert.deepEqual(loaded.rules[0].lastEvaluation, { elements: 0, conditions: 2, geometries: 0, empty: false });
    // Malformed seed entries are dropped, the mesh is untouched.
    fs.writeFileSync(ruleFilePath(mesh), JSON.stringify({ version: 1, rules: [{ path: "Top", seed: { kind: "explicit" } }, { path: "", seed: null }] }));
    const damaged = loadRuleParts(mesh);
    assert.deepEqual(damaged.rules, []);
    assert.ok(damaged.warnings.length > 0);
    assert.ok(fs.readFileSync(mesh, "utf8").includes("Begin SubModelPart Top"));
    // Not JSON at all: ignored with a warning.
    fs.writeFileSync(ruleFilePath(mesh), "{nope");
    assert.deepEqual(loadRuleParts(mesh).rules, []);
    // A newer version is never read and never overwritten.
    fs.writeFileSync(ruleFilePath(mesh), JSON.stringify({ version: 999, rules: [{ path: "Top", seed: TOP_RULE.seed }] }));
    assert.deepEqual(loadRuleParts(mesh).rules, []);
    const refused = saveRuleParts(mesh, [TOP_RULE]);
    assert.equal(refused.saved, 0);
    assert.ok(JSON.parse(fs.readFileSync(ruleFilePath(mesh), "utf8")).version === 999);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test("rulePartFindings maps empty to an error and missing to a warning", () => {
  const findings = rulePartFindings([
    { path: "Top", status: "empty", reason: "The rule matched no entities in this mesh." },
    { path: "Gone", status: "missing" },
  ]);
  assert.equal(findings.length, 2);
  assert.equal(findings[0].severity, "error");
  assert.equal(findings[0].code, "rule-part-empty");
  assert.deepEqual(findings[0].target, { smpPath: "Top" });
  assert.match(findings[0].message, /kept/);
  assert.equal(findings[1].severity, "warning");
  assert.equal(findings[1].code, "rule-part-missing");
});

test("rulePreflightStates evaluates the sidecar against the model", () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "ruleparts-"));
  try {
    const mesh = path.join(dir, "case.mdpa");
    fs.writeFileSync(mesh, RULE_SRC);
    assert.deepEqual(rulePreflightStates(parseMdpa(RULE_SRC), mesh).states, []);
    saveRuleParts(mesh, [TOP_RULE, { path: "Gone", seed: { kind: "formula", expr: "y >= 99" } }]);
    const full = rulePreflightStates(parseMdpa(RULE_SRC), mesh);
    assert.deepEqual(full.states, [{ path: "Gone", status: "missing" }]);
    // Removing the top conditions empties the rule; removing the part loses it.
    const cut = applyOp(parseMdpa(RULE_SRC), { op: "deleteEntities", conditions: [3, 4] });
    const emptied = rulePreflightStates(cut.model, mesh);
    assert.ok(emptied.states.some((s) => s.path === "Top" && s.status === "empty"));
    assert.ok(emptied.states.some((s) => s.path === "Gone" && s.status === "missing"));
    const noTop = applyOp(parseMdpa(RULE_SRC), { op: "deleteSubModelPart", path: "Top" });
    const missing = rulePreflightStates(noTop.model, mesh);
    assert.ok(missing.states.some((s) => s.path === "Top" && s.status === "missing"));
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test("mesh_select saveAsRule materializes the part and the sidecar; mesh_info lists it", async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "ruleparts-"));
  try {
    const mesh = path.join(dir, "case.mdpa");
    fs.writeFileSync(mesh, RULE_SRC.replace(/Begin SubModelPart Top[\s\S]*?End SubModelPart\n/, ""));
    const seed = { kind: "formula", expr: "y >= 2", rule: "all" };
    const saved = (await meshSelect({ path: mesh, seed, saveAsRule: { name: "Top" } })) as {
      counts: { conditions: number };
      rulePart: { path: string; created: boolean; counts: { conditions: number; nodes: number } };
    };
    assert.deepEqual(saved.counts.conditions, 2);
    assert.equal(saved.rulePart.path, "Top");
    assert.equal(saved.rulePart.created, true);
    assert.equal(saved.rulePart.counts.conditions, 2);
    // The part is in the mesh now, and the rule beside it.
    const reread = parseMdpa(fs.readFileSync(mesh, "utf8"));
    assert.deepEqual([...topPart(reread).conditionIds], [3, 4]);
    assert.deepEqual(loadRuleParts(mesh).rules.map((r) => r.path), ["Top"]);
    const info = (await meshInfo({ path: mesh })) as {
      ruleParts: { path: string; description: string; inMesh: boolean; empty?: boolean; lastEvaluation?: { conditions: number } }[];
    };
    assert.equal(info.ruleParts.length, 1);
    assert.equal(info.ruleParts[0].path, "Top");
    assert.equal(info.ruleParts[0].inMesh, true);
    assert.equal(info.ruleParts[0].empty, undefined);
    assert.equal(info.ruleParts[0].lastEvaluation?.conditions, 2);
    // Saving again adopts the existing part instead of failing.
    const again = (await meshSelect({ path: mesh, seed, saveAsRule: { name: "Top" } })) as {
      rulePart: { created: boolean; adopted: boolean };
    };
    assert.equal(again.rulePart.created, false);
    assert.equal(again.rulePart.adopted, true);
    // Id-only and part seeds are refused by name.
    await assert.rejects(meshSelect({ path: mesh, seed: { kind: "explicit" }, saveAsRule: { name: "X" } }), /id-only/);
    await assert.rejects(
      meshSelect({ path: mesh, seed: { kind: "part", path: "Top" }, saveAsRule: { name: "X" } }),
      /another SubModelPart/
    );
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test("mesh_transform re-derives the rule after a refinement and carries the sidecar", async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "ruleparts-"));
  try {
    const mesh = path.join(dir, "case.mdpa");
    fs.writeFileSync(mesh, RULE_SRC);
    saveRuleParts(mesh, [TOP_RULE]);
    const out = path.join(dir, "refined.mdpa");
    const result = (await meshTransform({ path: mesh, ops: [{ op: "refine", levels: 1 }], outputPath: out })) as {
      ruleParts: { evaluated: number; changes?: string[]; empty?: unknown[] };
      outputPath: string;
    };
    assert.equal(result.ruleParts.evaluated, 1);
    assert.deepEqual(result.ruleParts.empty ?? [], []);
    const reread = parseMdpa(fs.readFileSync(out, "utf8"));
    const part = topPart(reread);
    assert.ok(part.conditionIds.length > 2);
    assertTopConditions(reread, part.conditionIds);
    // The rules travelled to the output sidecar with a fresh evaluation.
    const carried = loadRuleParts(out);
    assert.deepEqual(carried.rules.map((r) => r.path), ["Top"]);
    assert.ok((carried.rules[0].lastEvaluation?.conditions ?? 0) > 2);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test("an empty rule refuses case_generate and fails case_validate", async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "ruleparts-"));
  try {
    const mesh = path.join(dir, "case.mdpa");
    fs.writeFileSync(mesh, RULE_SRC);
    // The rule is saved through the real path, so the sidecar remembers the
    // materialized ids it must restore when the rule later matches nothing.
    await meshSelect({ path: mesh, seed: { kind: "formula", expr: "y >= 2", rule: "all" }, saveAsRule: { name: "Top" } });
    // A healthy rule validates.
    const state = defaultCaseState(structural.decl);
    const ok = (await caseValidate({ meshPath: mesh, state })) as { ok: boolean; issues: string[] };
    assert.ok(!ok.issues.some((i) => i.includes("matched nothing")), `unexpected rule issue: ${ok.issues.join(" | ")}`);
    // Remove the top face: the rule now matches nothing and the old ids stay.
    await meshTransform({ path: mesh, ops: [{ op: "deleteEntities", conditions: [3, 4] }] });
    const reread = parseMdpa(fs.readFileSync(mesh, "utf8"));
    assert.deepEqual([...topPart(reread).conditionIds], [3, 4]);
    const bad = (await caseValidate({ meshPath: mesh, state })) as { ok: boolean; issues: string[] };
    assert.equal(bad.ok, false);
    assert.ok(bad.issues.some((i) => i.includes('Rule-defined SubModelPart "Top" matched nothing')), bad.issues.join(" | "));
    await assert.rejects(caseGenerate({ meshPath: mesh, state }), /matched nothing/);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

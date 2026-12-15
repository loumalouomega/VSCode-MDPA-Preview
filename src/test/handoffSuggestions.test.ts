import * as assert from "node:assert/strict";
import * as fs from "node:fs/promises";
import * as os from "node:os";
import * as path from "node:path";
import { test } from "node:test";
import { caseGenerate, caseValidate } from "../mcp/tools";
import { writeMdpa } from "../parser/writers/mdpaWriter";
import type { MdpaModel } from "../parser/types";
import { BUILTIN_PROBLEMTYPES } from "../problemtype/builtins";
import { parseHandoff } from "../problemtype/handoff";
import {
  applyHandoffSuggestions,
  suggestHandoffAssignments,
} from "../problemtype/handoffSuggestions";
import { defaultCaseState } from "../problemtype/api";

const getBuiltinProblemtype = (id: string) => BUILTIN_PROBLEMTYPES.find((p) => p.decl.id === id)?.decl;

function makeFluidMesh(): MdpaModel {
  return {
    nodeIds: Int32Array.from([1, 2, 3, 4]),
    coords: Float32Array.from([
      0, 0, 0,
      1, 0, 0,
      1, 1, 0,
      0, 1, 0,
    ]),
    nodeCount: 4,
    blocks: [
      {
        kind: "Elements",
        name: "Element2D3N",
        entityIds: Int32Array.from([1, 2]),
        propertyIds: Int32Array.from([1, 1]),
        connectivity: Int32Array.from([1, 2, 3, 1, 3, 4]),
        count: 2,
        stride: 3,
      },
      {
        kind: "Conditions",
        name: "LineCondition2D2N",
        entityIds: Int32Array.from([10, 11, 12]),
        propertyIds: Int32Array.from([1, 1, 1]),
        connectivity: Int32Array.from([4, 1, 2, 3, 1, 2]),
        count: 3,
        stride: 2,
      },
    ],
    subModelParts: [
      {
        name: "FluidBody",
        path: "FluidBody",
        nodeIds: Int32Array.from([1, 2, 3, 4]),
        elementIds: Int32Array.from([1, 2]),
        conditionIds: Int32Array.from([]),
        geometryIds: Int32Array.from([]),
        constraintIds: Int32Array.from([]),
        children: [],
      },
      {
        name: "Inlet",
        path: "Inlet",
        nodeIds: Int32Array.from([4, 1]),
        elementIds: Int32Array.from([]),
        conditionIds: Int32Array.from([10]),
        geometryIds: Int32Array.from([]),
        constraintIds: Int32Array.from([]),
        children: [],
      },
      {
        name: "Outlet",
        path: "Outlet",
        nodeIds: Int32Array.from([2, 3]),
        elementIds: Int32Array.from([]),
        conditionIds: Int32Array.from([11]),
        geometryIds: Int32Array.from([]),
        constraintIds: Int32Array.from([]),
        children: [],
      },
      {
        name: "Walls",
        path: "Walls",
        nodeIds: Int32Array.from([1, 2]),
        elementIds: Int32Array.from([]),
        conditionIds: Int32Array.from([12]),
        geometryIds: Int32Array.from([]),
        constraintIds: Int32Array.from([]),
        children: [],
      },
    ],
    meta: [],
    is3D: false,
    fields: [],
    constraints: [],
    diagnostics: [],
    bounds: { min: [0, 0, 0], max: [1, 1, 0] },
  };
}

function makeHandoffJson(extra: Record<string, unknown> = {}): string {
  return JSON.stringify({
    version: 1,
    kind: "cad-preview-handoff",
    source: { path: "duct.step", format: "step", sha256: "abc123" },
    replay: { fingerprint: "fp1" },
    unit: { unit: "m", scaleFactor: 1 },
    mesh: { nodeCount: 4, elementCount: 5 },
    outputs: [{ path: "duct.mdpa", format: "mdpa", sha256: "" }],
    parts: [
      { name: "FluidBody", status: "resolved", groups: [], role: "domain" },
      { name: "Inlet", status: "resolved", groups: [], role: "inlet" },
      { name: "Outlet", status: "resolved", groups: [], role: "outlet" },
      { name: "Walls", status: "resolved", groups: [], role: "wall" },
    ],
    coverage: {
      emptyParts: [],
      unresolvedParts: [],
      unassignedSurfaceCount: 0,
      unassignedSurfaceTags: [],
      overlaps: [],
    },
    notes: [],
    ...extra,
  });
}

test("legacy handoff manifest without simulation-intent fields produces no suggestions", () => {
  const legacy = parseHandoff(
    JSON.stringify({
      version: 1,
      kind: "cad-preview-handoff",
      source: { path: "a.step", format: "step", sha256: "abc" },
      replay: { fingerprint: "" },
      unit: { unit: "m", scaleFactor: 1 },
      mesh: { nodeCount: 4, elementCount: 2 },
      outputs: [],
      parts: [{ name: "Inlet", status: "resolved", groups: [] }],
      coverage: { emptyParts: [], unresolvedParts: [], unassignedSurfaceCount: 0, unassignedSurfaceTags: [], overlaps: [] },
      notes: [],
    })
  );
  assert.ok(legacy);
  const decl = getBuiltinProblemtype("fluid")!;
  const state = defaultCaseState(decl);
  const report = suggestHandoffAssignments(legacy, decl, makeFluidMesh(), state);
  assert.equal(report.suggestions.length, 0);
  assert.equal(report.unusedRoles.length, 0);
});

test("handoff suggestions map fluid roles and match material by name with density mismatch check", () => {
  const manifest = parseHandoff(
    makeHandoffJson({
      material: { name: "Water (20 °C)", density: 1200 },
    })
  )!;
  assert.ok(manifest);
  const decl = getBuiltinProblemtype("fluid")!;
  const state = defaultCaseState(decl);
  const report = suggestHandoffAssignments(manifest, decl, makeFluidMesh(), state);
  assert.equal(report.suggestions.length, 5); // parts, inlet, outlet, noSlip, material
  const mat = report.suggestions.find((s) => s.kind === "material");
  assert.ok(mat && mat.kind === "material");
  assert.equal(mat.part, "FluidBody");
  assert.ok(mat.densityMismatch, "should flag 1200 vs ~998 density mismatch");

  const applied = applyHandoffSuggestions(state, decl, report);
  assert.equal(applied.applied.length, 5);
  assert.equal(applied.state.assignments.length, 4);
  assert.equal(applied.state.materials.length, 1);
});

test("unmapped roles are listed in unusedRoles, not dropped", () => {
  const manifest = parseHandoff(
    makeHandoffJson({
      parts: [
        { name: "Inlet", status: "resolved", groups: [], role: "inlet" },
        { name: "Mount", status: "resolved", groups: [], role: "fixedSupport" },
      ],
    })
  )!;
  const decl = getBuiltinProblemtype("fluid")!;
  const report = suggestHandoffAssignments(manifest, decl, makeFluidMesh(), defaultCaseState(decl));
  assert.equal(report.unusedRoles.length, 1);
  assert.equal(report.unusedRoles[0].part, "Mount");
  assert.equal(report.unusedRoles[0].role, "fixedSupport");
});

test("case_validate returns suggestions and case_generate applies them with applyHandoffSuggestions", async () => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), "handoff-sugg-"));
  const meshPath = path.join(dir, "duct.mdpa");
  const model = makeFluidMesh();
  await fs.writeFile(meshPath, writeMdpa(model), "utf8");
  await fs.writeFile(
    `${meshPath}.handoff.json`,
    makeHandoffJson({ material: { name: "Water (20 °C)" } }),
    "utf8"
  );
  const decl = getBuiltinProblemtype("fluid")!;
  const emptyState = defaultCaseState(decl);

  const val = (await caseValidate({
    meshPath,
    problemtype: "fluid",
    state: emptyState,
  })) as { handoffSuggestions?: { suggestions: unknown[]; unusedRoles: unknown[] } };
  assert.ok(val.handoffSuggestions);
  assert.equal(val.handoffSuggestions.suggestions.length, 5);

  const gen = (await caseGenerate({
    meshPath,
    problemtype: "fluid",
    state: emptyState,
    applyHandoffSuggestions: true,
  })) as {
    appliedHandoffSuggestions?: { applied: unknown[]; skipped: string[] };
    written: string[];
  };
  assert.ok(gen.appliedHandoffSuggestions);
  assert.equal(gen.appliedHandoffSuggestions.applied.length, 5);
  assert.ok(gen.written.some((w) => w.endsWith("ProjectParameters.json")));

  await fs.rm(dir, { recursive: true, force: true });
});

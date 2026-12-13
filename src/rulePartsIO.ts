/**
 * Host-side persistence for rule-defined SubModelParts (roadmap item 66).
 *
 * The `<stem>.kratosrules.json` sidecar lives beside the mesh (see
 * `caseFile.ts`'s `ruleFilePath`, the one authority for where sidecars live).
 * Reads are tolerant — a missing, malformed or newer-version file yields an
 * empty rule list with warnings, leaving the mesh with its ordinary parts.
 * Writes carry only the rules and their last evaluation; they never touch the
 * mesh bytes, the operation history or the dirty marker. A file written by a
 * NEWER version is never overwritten: reading it yields nothing usable, and
 * saving over it would silently downgrade it.
 *
 * Host-only (node:fs/path): the webview never imports this module. Rule seeds
 * ride `postMessage` as plain JSON through the existing op records.
 */

import * as fs from "node:fs";

import { ruleFilePath } from "./problemtype/caseFile";
import {
  RULE_SIDECAR_VERSION,
  RuleEvaluationSummary,
  RulePart,
  SavedRulePart,
  applyRuleParts,
  summarizeRuleIds,
  validateRuleParts,
} from "./parser/ruleParts";
import { QualityReport } from "./parser/meshQuality";
import { computeMeshQuality } from "./parser/meshGeometryHost";
import { findSubModelPart } from "./parser/subModelPartExtract";
import { MdpaModel } from "./parser/types";

function isRecord(v: unknown): v is Record<string, unknown> {
  return typeof v === "object" && v !== null && !Array.isArray(v);
}

function cleanSummary(v: unknown): RuleEvaluationSummary | undefined {
  if (!isRecord(v)) return undefined;
  const num = (x: unknown): number | undefined =>
    typeof x === "number" && Number.isInteger(x) && x >= 0 ? x : undefined;
  const elements = num(v.elements);
  const conditions = num(v.conditions);
  const geometries = num(v.geometries);
  if (elements === undefined || conditions === undefined || geometries === undefined) return undefined;
  if (typeof v.empty !== "boolean") return undefined;
  const reason = v.reason === undefined || typeof v.reason === "string" ? v.reason : undefined;
  if (reason === undefined && v.reason !== undefined) return undefined;
  const idList = (x: unknown): number[] | undefined => {
    if (x === undefined) return undefined;
    if (!Array.isArray(x)) return undefined;
    const out: number[] = [];
    for (const n of x) {
      if (typeof n !== "number" || !Number.isInteger(n) || n <= 0) return undefined;
      out.push(n);
    }
    return out;
  };
  const eIds = idList(v.ids === undefined ? undefined : (v.ids as Record<string, unknown>).elements);
  const cIds = idList(v.ids === undefined ? undefined : (v.ids as Record<string, unknown>).conditions);
  const gIds = idList(v.ids === undefined ? undefined : (v.ids as Record<string, unknown>).geometries);
  const nIds = idList(v.ids === undefined ? undefined : (v.ids as Record<string, unknown>).nodes);
  if (v.ids !== undefined && (eIds === undefined || cIds === undefined || gIds === undefined || nIds === undefined)) {
    return undefined;
  }
  return {
    elements,
    conditions,
    geometries,
    empty: v.empty,
    ...(reason !== undefined ? { reason } : {}),
    ...(v.ids !== undefined ? { ids: { elements: eIds!, conditions: cIds!, geometries: gIds!, nodes: nIds! } } : {}),
  };
}

/**
 * Loads the rules for `meshFsPath`; missing/unreadable/malformed → empty with
 * warnings. `lastEvaluation` rides along when it is well-formed, and is
 * otherwise dropped (the rule itself stays).
 */
export function loadRuleParts(meshFsPath: string): { rules: SavedRulePart[]; warnings: string[] } {
  let text: string;
  try {
    text = fs.readFileSync(ruleFilePath(meshFsPath), "utf8");
  } catch {
    return { rules: [], warnings: [] };
  }
  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch {
    return { rules: [], warnings: ["The rule sidecar is not valid JSON and was ignored."] };
  }
  if (!isRecord(parsed) || !Array.isArray(parsed.rules)) {
    return { rules: [], warnings: ["The rule sidecar has no rule list and was ignored."] };
  }
  if (typeof parsed.version === "number" && parsed.version > RULE_SIDECAR_VERSION) {
    return {
      rules: [],
      warnings: [
        `The rule sidecar was written by a newer version (${parsed.version}) and was ignored.`,
      ],
    };
  }
  const { rules, warnings } = validateRuleParts(parsed.rules);
  const saved: SavedRulePart[] = [];
  const byPath = new Map<string, unknown>();
  for (const entry of parsed.rules) {
    if (isRecord(entry) && typeof entry.path === "string" && !byPath.has(entry.path)) {
      byPath.set(entry.path, entry.lastEvaluation);
    }
  }
  for (const rule of rules) {
    const summary = cleanSummary(byPath.get(rule.path));
    saved.push(summary ? { ...rule, lastEvaluation: summary } : rule);
  }
  return { rules: saved, warnings };
}

/**
 * Writes `rules` wholesale. A sidecar from a newer version is left untouched
 * (`saved: 0` + a warning) rather than downgraded.
 */
export function saveRuleParts(
  meshFsPath: string,
  rules: readonly SavedRulePart[]
): { saved: number; warnings: string[] } {
  try {
    const text = fs.readFileSync(ruleFilePath(meshFsPath), "utf8");
    const parsed = JSON.parse(text) as unknown;
    if (
      isRecord(parsed) &&
      typeof parsed.version === "number" &&
      parsed.version > RULE_SIDECAR_VERSION
    ) {
      return {
        saved: 0,
        warnings: [`The rule sidecar was written by a newer version (${parsed.version}) and was left unchanged.`],
      };
    }
  } catch {
    // No sidecar yet, or not JSON: writing a fresh one is the repair.
  }
  const body = { version: RULE_SIDECAR_VERSION, rules };
  try {
    fs.writeFileSync(ruleFilePath(meshFsPath), JSON.stringify(body, null, 2));
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    return { saved: 0, warnings: [`Could not save the rule sidecar: ${message}`] };
  }
  return { saved: rules.length, warnings: [] };
}

/**
 * Loads the rules for `meshFsPath` and re-derives their parts against
 * `model`. Never writes: the caller decides whether the corrected model is
 * posted (viewer render funnels), written (MCP tools) or only inspected
 * (preflight/generate checks).
 */
export function refreshRuleParts(
  model: MdpaModel,
  meshFsPath: string,
  qualityReport?: QualityReport
): {
  model: MdpaModel;
  rules: RulePart[];
  changes: import("./parser/ruleParts").RuleChange[];
  empty: { path: string; reason: string }[];
  warnings: string[];
} {
  const loaded = loadRuleParts(meshFsPath);
  if (loaded.rules.length === 0) {
    return { model, rules: [], changes: [], empty: [], warnings: loaded.warnings };
  }
  let report: QualityReport | undefined = qualityReport;
  if (!report && loaded.rules.some((r) => r.seed.kind === "quality")) {
    // Lazy: only a quality rule pays for the quality pass, and only when the
    // caller did not already compute one.
    report = computeMeshQuality(model);
  }
  const applied = applyRuleParts(model, loaded.rules, report);
  return { model: applied.model, rules: loaded.rules, changes: applied.changes, empty: applied.empty, warnings: loaded.warnings };
}

/**
 * The `PreflightOptions["ruleParts"]` value for `model`: every rule beside
 * `meshFsPath` evaluated once. Shared by the sidebar (`PtController`) and the
 * MCP `case_validate` tool, so both report the same verdict.
 */
export function rulePreflightStates(
  model: MdpaModel,
  meshFsPath: string,
  qualityReport?: QualityReport
): {
  states: { path: string; status: "empty" | "missing"; reason?: string }[];
  warnings: string[];
} {
  // `refreshRuleParts` is pure (the corrected model is discarded here): it
  // already evaluates every rule, so the states are just its empty + missing.
  const r = refreshRuleParts(model, meshFsPath, qualityReport);
  const states: { path: string; status: "empty" | "missing"; reason?: string }[] = [
    ...r.empty.map((e) => ({ path: e.path, status: "empty" as const, reason: e.reason })),
    ...r.changes
      .filter((c) => c.missing)
      .map((c) => ({ path: c.path, status: "missing" as const })),
  ];
  return { states, warnings: r.warnings };
}

/**
 * Re-derives `rules` against `model` and persists them (with the fresh
 * evaluation) beside `destMeshPath`. For writers: `mesh_transform` and the
 * batch routes correct the model before writing and carry the rules to the
 * output, so the chain stays alive across files.
 */
export function applyRulesAndPersist(
  model: MdpaModel,
  rules: readonly SavedRulePart[],
  destMeshPath: string,
  qualityReport?: QualityReport
): {
  model: MdpaModel;
  changes: import("./parser/ruleParts").RuleChange[];
  empty: { path: string; reason: string }[];
} {
  const applied = applyRuleParts(model, rules, qualityReport);
  const countsOf = (path: string): RuleEvaluationSummary => {
    const part = findSubModelPart(applied.model, path);
    const isEmpty = applied.empty.some((e) => e.path === path);
    const reason = applied.empty.find((e) => e.path === path)?.reason;
    if (!part) return { elements: 0, conditions: 0, geometries: 0, empty: isEmpty, ...(reason !== undefined ? { reason } : {}) };
    const { counts, ids } = summarizeRuleIds(part);
    return { ...counts, empty: isEmpty, ...(reason !== undefined ? { reason } : {}), ids };
  };
  const saved: SavedRulePart[] = rules.map((r) => ({ ...r, lastEvaluation: countsOf(r.path) }));
  saveRuleParts(destMeshPath, saved);
  return { model: applied.model, changes: applied.changes, empty: applied.empty };
}

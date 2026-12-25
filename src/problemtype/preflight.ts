/**
 * Case preflight (former roadmap item 6, delivered 2026-10-19 (first increment)): everything worth telling
 * the user about a case BEFORE it is generated, as structured findings.
 *
 * Pure module: no vscode / DOM / fs imports, so the sidebar (through
 * `PtController`) and the MCP `case_validate` tool share one rulebook and one
 * answer, the way `timeStepEstimate.ts` and `validateMaterialAssignment` do.
 *
 * The guarantee is ONE-DIRECTIONAL, and by construction: the core of the report
 * is a dry run of `planCaseMesh` + `generateCase` (both pure — nothing is
 * written), so a report with no `error` finding is a case that generates.
 * The converse does not hold on purpose: preflight is stricter than Generate
 * for a handful of things Generate only warns about (a SubModelPart that is not
 * in the mesh, a condition the problemtype does not declare — Generate skips
 * it), because those are almost never what the user meant.
 *
 * The extra layers deliberately stay clear of what the dry run already
 * reports (material rulebook, time stepping, domain/interface problems, the
 * `validate` hook), so the same problem never appears twice in two wordings.
 */

import { partDirection } from "../parser/partDirection";
import { SECTION_SHAPE } from "./beamSection";
import { enabledState, switchedOffNote } from "./enabled";
import { collectionProblems } from "./collections";
import { EntityKind, MdpaModel, SubModelPart } from "../parser/types";
import { computeMeshQuality } from "../parser/meshGeometryHost";
import { findIsolatedNodeIds } from "../parser/isolatedNodes";
import { surfaceDefects } from "../parser/surfaceDefectsHost";
import { constraintNodeIds } from "../parser/constraintsParser";
import { subModelPartNodeIds } from "../parser/subModelPartExtract";
import { CaseState, AdditionalSettingsOverride, FieldRequirement, ProblemtypeRuntime } from "./types";
import { fieldDefault, flattenValues } from "./api";
import { checkAdditionalSettings, previewValue, withoutInvalidAdditionalSettings } from "./additionalSettings";
import { adviseLinearSolver, solverFindings } from "./solverAdvice";
import { isFieldVisible } from "./layout";
import { planCaseMesh } from "./caseMesh";
import { sharedNodeConflicts } from "./nodeConflicts";
import { ransPeriodicIdProblems } from "./periodicCheck";
import { contactPairProblems, type ContactPairProblem } from "./interfaceCheck";
import { FLUID_NOT_BOUNDARY, NO_SKIN } from "./builtins/fluid";
import { handoffFindings, type HandoffRead } from "./handoff";
import {
  domainOfCondition,
  domainOfLaw,
  generateCase,
  partsConditionIds,
  resolveDomainSize,
  subModelPartPaths,
} from "./generate";

export type FindingSeverity = "error" | "warning" | "info";

/** What a finding is about, so a UI can point at it and an agent can act on it. */
export interface FindingTarget {
  /** Slash-separated SubModelPart path. */
  smpPath?: string;
  conditionId?: string;
  lawId?: string;
  /** A Properties id of the mesh. */
  propertyId?: number;
  entityKind?: EntityKind;
  /** A bounded sample of entity ids (the full list stays in `mesh_quality`). */
  entityIds?: number[];
  /** The node ids a target names, for a selection rather than a scroll (`entityIds` stays the bounded sample). */
  nodeIds?: number[];
  /**
   * A second card the same finding implicates (roadmap item 81). Used by the
   * shared-node conflict badge, which sits on both condition cards: the target
   * above names the earlier process, `related*` names the later one.
   */
  relatedSmpPath?: string;
  relatedConditionId?: string;
  /** How many nodes the two parts share (the full count; `nodeIds` lists them all, `entityIds` is sampled). */
  sharedNodeCount?: number;
  /** 1-based position in the generated `constraints_process_list`. */
  appliedOrder?: number;
  /** The related card's position in the same list. */
  relatedAppliedOrder?: number;
  /** True when the two processes fix different values; false when they agree. */
  valuesDiffer?: boolean;
}

export interface Finding {
  severity: FindingSeverity;
  /** Stable machine-readable code, e.g. `smp-missing`. */
  code: string;
  message: string;
  target?: FindingTarget;
}

export interface PreflightReport {
  /** True when no finding is an `error`: such a case generates. */
  ok: boolean;
  counts: Record<FindingSeverity, number>;
  /** Most severe first; stable within a severity. */
  findings: Finding[];
  /** The Kratos applications the case needs (from the dry run); absent when it was refused. */
  applications?: string[];
  /** Plain Python modules the case needs (item 77); absent when none/refused. */
  pythonModules?: string[];
  /** Paths the case's additional settings override (roadmap item 80); absent when none. */
  overrides?: AdditionalSettingsOverride[];
}

export interface PreflightOptions {
  /** Whether the source mesh is an `.mdpa` (selects the case-mesh policy). Default true. */
  isMdpaSource?: boolean;
  /** Run the mesh-quality checks (default true). */
  quality?: boolean;
  /** Skip the quality checks above this many cells, with an `info` finding (default 200 000). */
  qualityMaxElements?: number;
  /**
   * The CAD handoff beside the source mesh, when the caller read one
   * (`readHandoff` in `handoffFile.ts`, former roadmap item 6, delivered 2026-10-19). Passed in rather than
   * read here, so this module stays fs-free; omitted for an in-memory model.
   */
  handoff?: HandoffRead;
  /**
   * Why the restart source cannot be used (`checkRestart` in `restartFile.ts`),
   * one string per reason; each becomes an error finding `restart-source`. The
   * caller passes the state with the unusable source removed so the dry run does
   * not repeat the same reason in another wording.
   */
  restartProblems?: string[];
  /**
   * Rule-defined SubModelParts evaluated against this model (roadmap item 66).
   * The caller (sidebar, `case_validate`) resolves the sidecar rules and
   * passes the outcome; an `empty` rule keeps its old ids and is an error
   * (the case refuses to generate), a `missing` one only a warning.
   */
  ruleParts?: { path: string; status: "empty" | "missing"; reason?: string }[];
}

export const DEFAULT_QUALITY_MAX_ELEMENTS = 200_000;
/** Names listed in one aggregated finding before it says "and N more". */
const LIST_LIMIT = 10;
const SAMPLE_IDS = 8;

const SEVERITY_ORDER: Record<FindingSeverity, number> = { error: 0, warning: 1, info: 2 };

function listNames(names: string[]): string {
  const shown = names.slice(0, LIST_LIMIT).map((n) => `"${n}"`).join(", ");
  return names.length > LIST_LIMIT ? `${shown} and ${names.length - LIST_LIMIT} more` : shown;
}

function indexParts(parts: SubModelPart[]): Map<string, SubModelPart> {
  const out = new Map<string, SubModelPart>();
  const walk = (p: SubModelPart): void => {
    out.set(p.path, p);
    p.children.forEach(walk);
  };
  parts.forEach(walk);
  return out;
}

type PartList = "nodeIds" | "elementIds" | "conditionIds" | "geometryIds";

/** Whether the part or any descendant carries an entity in one of `lists` (short-circuits). */
function partHas(part: SubModelPart, lists: PartList[]): boolean {
  if (lists.some((l) => part[l].length > 0)) return true;
  return part.children.some((c) => partHas(c, lists));
}

/** A material at `materialPath` covers `partPath` when it is that part or one of its ancestors. */
function covers(materialPath: string, partPath: string): boolean {
  return partPath === materialPath || partPath.startsWith(`${materialPath}/`);
}

/** Related by ancestry in either direction. */
function related(a: string, b: string): boolean {
  return covers(a, b) || covers(b, a);
}

/**
 * Findings for rule-defined SubModelParts evaluated against the model
 * (roadmap item 66). An empty rule keeps its previous ids — so the part still
 * lists entities, and the `part-empty` checks above stay quiet — but the case
 * cannot generate until the rule matches again: that is the error. A rule
 * whose part is missing (deleted, or never created) only warns: there is
 * nothing to solve with, but also nothing stale to protect.
 */
export function rulePartFindings(
  states: NonNullable<PreflightOptions["ruleParts"]>
): Finding[] {
  const out: Finding[] = [];
  for (const s of states) {
    if (s.status === "empty") {
      out.push({
        severity: "error",
        code: "rule-part-empty",
        message:
          `Rule-defined SubModelPart "${s.path}" matched nothing${s.reason ? ` (${s.reason})` : ""} — ` +
          `its previous ids were kept, and the case cannot generate until the rule matches again.`,
        target: { smpPath: s.path },
      });
    } else {
      out.push({
        severity: "warning",
        code: "rule-part-missing",
        message: `Rule "${s.path}" names a SubModelPart that is not in the mesh — the rule was kept.`,
        target: { smpPath: s.path },
      });
    }
  }
  return out;
}

/** Splits `generateCase`'s "...:\n- a\n- b" refusal into its individual problems. */
function refusalLines(message: string): string[] {
  const bullets = message
    .split("\n")
    .filter((l) => l.startsWith("- "))
    .map((l) => l.slice(2).trim())
    .filter((l) => l.length > 0);
  return bullets.length > 0 ? bullets : [message.trim()];
}

/** The domain size the generated case will use (the model's, clamped to the declaration's). */
function domainSizeOf(model: MdpaModel, runtime: ProblemtypeRuntime, formulation?: unknown): 2 | 3 {
  return resolveDomainSize(runtime, model, [], formulation as never);
}

/** Generator warnings the structural layer reports itself, with a target. */
const COVERED_GENERATOR_WARNING = [/ is not in the mesh\.$/, /^Unknown condition /];

/** Quality findings depend on the model alone, so repeat runs over one model (every form edit) reuse them. */
const qualityCache = new WeakMap<MdpaModel, { cap: number; findings: Finding[] }>();

function qualityFindings(model: MdpaModel, cap: number): Finding[] {
  const hit = qualityCache.get(model);
  if (hit && hit.cap === cap) return hit.findings;
  const out: Finding[] = [];
  const add = (severity: FindingSeverity, code: string, message: string, target?: FindingTarget): void => {
    out.push(target ? { severity, code, message, target } : { severity, code, message });
  };
  const cells = model.blocks.reduce((n, b) => n + b.count, 0);
  if (cells > cap) {
    add("info", "quality-skipped", `Mesh quality was not checked: ${cells} cells exceeds the preflight limit of ${cap}. Run mesh_quality or the Quality panel for the full report.`);
  } else if (cells > 0) {
    const report = computeMeshQuality(model);
    for (const metric of report.metrics) {
      if (!metric.failed) continue;
      const bad = metric.bandPct.bad + metric.bandPct.unacceptable;
      add("warning", "quality-metric",
        `Mesh-wide ${metric.label}: ${bad.toFixed(1)}% of ${metric.perElement ? "elements" : "nodes"} are in the bad or unacceptable bands (worst ${metric.higherIsBetter ? metric.min : metric.max}${metric.unit ? ` ${metric.unit}` : ""}).`,
        metric.perElement ? { entityIds: metric.badEntityIds.slice(0, SAMPLE_IDS) } : undefined);
    }
    const isolated = findIsolatedNodeIds(model);
    if (isolated.length > 0) {
      add("info", "isolated-nodes", `${isolated.length} node(s) belong to no cell.`, { entityIds: isolated.slice(0, SAMPLE_IDS) });
    }
    const defects = surfaceDefects(model);
    // Boundary edges are NOT reported: an open shell is a legitimate structural mesh.
    if (defects.inconsistentFaces.length > 0) {
      add("warning", "surface-orientation",
        `${defects.inconsistentFaces.length} surface face(s) are wound against a neighbour, so their normals disagree.`,
        { entityIds: defects.inconsistentFaces.slice(0, SAMPLE_IDS).map((f) => f.id) });
    }
    if (defects.degenerateFaces.length > 0) {
      add("warning", "surface-degenerate",
        `${defects.degenerateFaces.length} surface face(s) have zero area.`,
        { entityIds: defects.degenerateFaces.slice(0, SAMPLE_IDS).map((f) => f.id) });
    }
  }
  qualityCache.set(model, { cap, findings: out });
  return out;
}

/**
 * Constraint findings. A constraint naming a node no cell uses is dead weight
 * (Kratos adds the constraint to a part that has no equation for it), and a
 * slave that a `constraints`-list condition also fixes is over-determined: the
 * Dirichlet value and the master-slave relation both claim the same dof.
 */
function constraintFindings(model: MdpaModel, state: CaseState, conditions: { id: string; label: string; list: string }[]): Finding[] {
  const out: Finding[] = [];
  if (!model.constraints || model.constraints.length === 0) return out;
  const used = new Set<number>();
  for (const b of model.blocks) for (const n of b.connectivity) if (n > 0) used.add(n);
  const unused = new Set<number>();
  const slaves = new Set<number>();
  for (const block of model.constraints) {
    for (const row of block.rows) {
      if (row.kind !== "linear") continue;
      for (const n of constraintNodeIds(row)) if (!used.has(n)) unused.add(n);
      for (const n of row.slaveIds) slaves.add(n);
    }
  }
  if (unused.size > 0) {
    out.push({
      severity: "warning",
      code: "constraint-unused-node",
      message: `${unused.size} node(s) named by a constraint belong to no cell, so the constraint has nothing to act on.`,
      target: { entityIds: [...unused].sort((a, b) => a - b).slice(0, SAMPLE_IDS) },
    });
  }
  const fixing = new Map(conditions.map((c) => [c.id, c]));
  for (const a of state.assignments) {
    const cond = fixing.get(a.conditionId);
    if (!cond || cond.list !== "constraints_process_list") continue;
    const nodes = subModelPartNodeIds(model, a.smpPath);
    if (!nodes) continue;
    const both = [...slaves].filter((n) => nodes.has(n));
    if (both.length > 0) {
      out.push({
        severity: "warning",
        code: "constraint-slave-fixed",
        message: `"${cond.label}" on "${a.smpPath}" fixes ${both.length} node(s) that are also slaves of a multi-point constraint; the two would over-determine them.`,
        target: { smpPath: a.smpPath, conditionId: a.conditionId, entityIds: both.sort((x, y) => x - y).slice(0, SAMPLE_IDS) },
      });
    }
  }
  return out;
}

export async function preflightCase(
  runtime: ProblemtypeRuntime,
  model: MdpaModel,
  state: CaseState,
  stem: string,
  opts: PreflightOptions = {}
): Promise<PreflightReport> {
  const findings: Finding[] = [];
  const add = (severity: FindingSeverity, code: string, message: string, target?: FindingTarget): void => {
    findings.push(target ? { severity, code, message, target } : { severity, code, message });
  };
  const decl = runtime.decl;
  const off = switchedOffNote(state);
  if (off) add("info", "conditions-off", off);
  state = enabledState(state);
  const parts = indexParts(model.subModelParts);
  const knownPaths = new Set(subModelPartPaths(model.subModelParts));
  const partIds = new Set(partsConditionIds(decl));

  // Roadmap item 80: parse the patches before the dry run, so a bad one has its
  // own finding and the rest of the report still runs. Invalid entries are
  // removed from the dry-run state to avoid a duplicate `generate-refused`.
  const patchCheck = checkAdditionalSettings(decl, state);
  for (const p of patchCheck.problems) add("error", "additional-settings-invalid", p.message);
  const dryState = patchCheck.problems.length > 0 ? withoutInvalidAdditionalSettings(state, patchCheck) : state;

  let applications: string[] | undefined;
  let pythonModules: string[] | undefined;
  let generatedParameters: string | undefined;
  const overrides: AdditionalSettingsOverride[] = [];
  // --- 1. Dry run of the generator: everything it refuses on is an error. ---
  try {
    const plan = planCaseMesh(runtime, model, dryState, stem, opts.isMdpaSource ?? true);
    for (const w of plan.warnings) add("warning", "plan-warning", w);
    const out = await generateCase(runtime, plan.caseModel, dryState, plan.caseStem);
    applications = out.applications;
    pythonModules = out.pythonModules;
    generatedParameters = out.projectParameters;
    for (const document of out.additionalSettings?.documents ?? []) {
      for (const change of document.changes) {
        if (change.existing) {
          overrides.push({ document: change.document, path: change.path, action: change.action });
          add("warning", "additional-settings-override",
            `Additional settings ${change.action === "remove" ? "remove" : "override"} \`${change.path}\` in \`${change.document}\`, which Generate already writes; the patch wins.`);
        } else {
          add("info", "additional-settings",
            `Additional settings add \`${change.path}\` = ${previewValue(change.value)} to \`${change.document}\`.`);
        }
      }
    }
    for (const w of out.warnings) {
      if (COVERED_GENERATOR_WARNING.some((re) => re.test(w))) continue;
      // A dimension mismatch in a typed value has its own code so the card can group it.
      add("warning", /unit-mismatch:/.test(w) ? "unit-mismatch" : "generate-warning", w);
    }
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    // A collection problem keeps its own code and the part it names, so the
    // card can frame it; the wording is the generator's, so it is not repeated.
    const byMessage = new Map(collectionProblems(decl, state, [...knownPaths]).map((p) => [p.message, p]));
    const contactMessage = (p: ContactPairProblem): string => p.message;
    const byContactMessage = new Map(
      contactPairProblems(model, state.contact, domainSizeOf(model, runtime, state.values.problem?.elementBase)).map((p) => [contactMessage(p), p])
    );
    for (const line of refusalLines(message)) {
      const contact = byContactMessage.get(line);
      if (contact) {
        add("error", contact.code, line, contact.target ? { ...contact.target } : undefined);
        continue;
      }
      const problem = byMessage.get(line);
      if (problem) add("error", problem.code, line, problem.smpPath ? { smpPath: problem.smpPath } : undefined);
      else add("error", "generate-refused", line);
    }
  }

  for (const problem of opts.restartProblems ?? []) add("error", "restart-source", problem);

  // Contact pair problems that do not refuse (nodes-only sides, far-apart
  // sides) are deterministic, so they are added directly with their code and
  // target; the errors of the same list arrived through the refusal above.
  for (const p of contactPairProblems(model, state.contact, domainSizeOf(model, runtime, state.values.problem?.elementBase))) {
    if (p.severity === "error") continue;
    add(p.severity, p.code, p.message, p.target ? { ...p.target } : undefined);
  }

  // --- 2. Assignments and materials against the mesh and the declaration. ---
  const seen = new Set<string>();
  for (const a of state.assignments) {
    const cond = decl.conditions.find((c) => c.id === a.conditionId);
    if (!cond) {
      add("error", "condition-undeclared",
        `Assignment on "${a.smpPath}": condition "${a.conditionId}" is not declared by "${decl.id}" (Generate would skip it).`,
        { smpPath: a.smpPath, conditionId: a.conditionId });
    }
    if (!knownPaths.has(a.smpPath)) {
      add("error", "smp-missing",
        `Assignment "${a.conditionId}": SubModelPart "${a.smpPath}" is not in the mesh.`,
        { smpPath: a.smpPath, conditionId: a.conditionId });
    }
    const key = `${a.conditionId}\u0000${a.smpPath}`;
    if (seen.has(key)) {
      add("warning", "assignment-duplicate",
        `"${cond?.label ?? a.conditionId}" is assigned to "${a.smpPath}" more than once.`,
        { smpPath: a.smpPath, conditionId: a.conditionId });
    }
    seen.add(key);
  }
  for (const m of state.materials) {
    if (!knownPaths.has(m.smpPath)) {
      add("error", "smp-missing",
        `Material "${m.lawId}": SubModelPart "${m.smpPath}" is not in the mesh.`,
        { smpPath: m.smpPath, lawId: m.lawId });
    }
    if (decl.domains && decl.domains.length > 0 && decl.materialLaws.some((l) => l.id === m.lawId) && !domainOfLaw(decl, m.lawId)) {
      add("warning", "law-no-domain",
        `Material law "${m.lawId}" on "${m.smpPath}" belongs to no domain, so it is written to no materials file.`,
        { smpPath: m.smpPath, lawId: m.lawId });
    }
  }

  // --- 2b. RANS periodic: the formulation's own condition ids must not meet the mesh's. ---
  if (decl.id === "rans" && state.assignments.some((a) => a.conditionId === "periodic")) {
    const skinPaths = state.assignments
      .filter((a) => a.conditionId !== "parts" && !a.conditionId.startsWith("initial") && !FLUID_NOT_BOUNDARY.has(a.conditionId) && !NO_SKIN.has(a.conditionId))
      .map((a) => a.smpPath);
    for (const message of ransPeriodicIdProblems(model, state.assignments, skinPaths)) add("warning", "periodic-condition-ids", message);
  }

  // A beam or truss left at the form's 1.0 m² / 1.0 m⁴ runs and is far too stiff.
  for (const m of state.materials) {
    const law = decl.materialLaws.find((l) => l.id === m.lawId);
    if (!law?.variables.some((v) => v.id === SECTION_SHAPE) || (m.values[SECTION_SHAPE] ?? "custom") !== "custom") continue;
    const untouched = law.variables.filter((v) => ["CROSS_AREA", "I22", "I33", "TORSIONAL_INERTIA"].includes(v.id) && (m.values[v.id] ?? v.default) === 1).map((v) => v.id);
    if (untouched.length > 0) {
      add("warning", "section-untouched", `"${m.smpPath}": ${untouched.join(", ")} still at the default 1.0 — choose a section shape or type the section's values.`);
    }
  }

  // A direction read from the mesh goes stale when the mesh changes under it.
  for (const a of state.assignments) {
    const from = a.directionFrom;
    if (!from || JSON.stringify(a.values.direction) !== JSON.stringify(from.vector)) continue;
    const now = partDirection(model, a.smpPath, from.kind);
    const sign = from.reversed ? -1 : 1;
    if ("reason" in now) add("warning", "direction-source", `The direction of "${a.smpPath}" was read from it, but ${now.reason}`);
    else if (now.direction.some((v, i) => Math.abs(sign * v - from.vector[i]) > 0.02)) {
      add("warning", "direction-source", `"${a.smpPath}" now points along [${now.direction.map((v) => sign * v + 0).join(", ")}], but the case still has [${from.vector.join(", ")}].`);
    }
  }

  // --- 3. Computing parts and their materials. ---
  const computing = state.assignments.filter((a) => partIds.has(a.conditionId));
  const lawsOf = (domainId: string | undefined): string[] =>
    decl.materialLaws.filter((l) => (decl.domains ? l.domain === domainId : true)).map((l) => l.id);
  for (const a of computing) {
    const domain = domainOfCondition(decl, a.conditionId);
    const laws = lawsOf(domain?.id);
    if (laws.length === 0 || (domain && domain.materialsFileName === undefined)) continue;
    const hasMaterial = state.materials.some(
      (m) => laws.includes(m.lawId) && covers(m.smpPath, a.smpPath)
    );
    if (!hasMaterial) {
      add("warning", "part-no-material",
        `Computing part "${a.smpPath}"${domain ? ` (${domain.label})` : ""} has no material assigned.`,
        { smpPath: a.smpPath });
    }
  }
  if (computing.length > 0) {
    for (const m of state.materials) {
      const lawDomain = domainOfLaw(decl, m.lawId);
      const own = computing.filter((a) => (lawDomain ? domainOfCondition(decl, a.conditionId)?.id === lawDomain.id : true));
      if (own.length > 0 && !own.some((a) => related(m.smpPath, a.smpPath))) {
        add("warning", "material-outside-parts",
          `Material "${m.lawId}" on "${m.smpPath}"${lawDomain ? ` (${lawDomain.label})` : ""} is not on any computing part of its domain.`,
          { smpPath: m.smpPath, lawId: m.lawId });
      }
    }
  }

  // --- 4. Parts and their entities. ---
  const assignedPaths = new Set<string>([
    ...state.assignments.map((a) => a.smpPath),
    ...state.materials.map((m) => m.smpPath),
  ]);
  const ALL: PartList[] = ["nodeIds", "elementIds", "conditionIds", "geometryIds"];
  const emptyAssigned = new Set<string>();
  for (const p of assignedPaths) {
    const part = parts.get(p);
    if (part && !partHas(part, ALL)) {
      emptyAssigned.add(p);
      add("warning", "part-empty", `SubModelPart "${p}" is assigned but contains no nodes or entities.`, { smpPath: p });
    }
  }
  for (const a of state.assignments) {
    const cond = decl.conditions.find((c) => c.id === a.conditionId);
    const part = parts.get(a.smpPath);
    if (!cond || !part || emptyAssigned.has(a.smpPath)) continue;
    const need: Record<string, PartList[]> = {
      nodes: ["nodeIds"],
      volume: ["elementIds"],
      surface: ["conditionIds", "geometryIds", "elementIds"],
    };
    const lists = need[cond.target];
    // An emitted load is synthesized from the part's own entities, so a part
    // the plain target check rejects may still feed the emitter.
    const emittable =
      cond.emit !== undefined &&
      partHas(part, cond.emit.source === "nodes" ? ["nodeIds", "conditionIds"] : ["elementIds", "conditionIds"]);
    if (lists && !partHas(part, lists) && !emittable) {
      const what = cond.target === "nodes" ? "nodes" : cond.target === "volume" ? "elements" : "conditions or elements";
      add("warning", "part-wrong-kind",
        `"${cond.label}" targets ${cond.target === "nodes" ? "nodes" : cond.target}, but "${a.smpPath}" has no ${what}, so it would have nothing to act on.`,
        { smpPath: a.smpPath, conditionId: a.conditionId });
    }
  }
  const unusedPaths: string[] = [];
  const emptyUnassigned: string[] = [];
  for (const [p, part] of parts) {
    if (!partHas(part, ALL)) {
      if (!assignedPaths.has(p)) emptyUnassigned.push(p);
      continue;
    }
    if (![...assignedPaths].some((a) => related(a, p))) unusedPaths.push(p);
  }
  if (emptyUnassigned.length > 0) {
    add("info", "part-empty", `${emptyUnassigned.length} SubModelPart(s) are empty: ${listNames(emptyUnassigned)}.`);
  }
  if (state.assignments.length + state.materials.length > 0 && unusedPaths.length > 0) {
    add("info", "part-unused", `${unusedPaths.length} SubModelPart(s) are not used by any assignment or material: ${listNames(unusedPaths)}.`);
  }

  // --- 4b. Rule-defined SubModelParts (roadmap item 66): the caller resolved
  // the sidecar rules against this model. An empty rule is an error (the case
  // refuses to generate); a missing one only warns.
  if (opts.ruleParts) findings.push(...rulePartFindings(opts.ruleParts));

  // --- 5. Properties references. ---
  if (model.properties !== undefined) {
    const defined = new Set(model.properties.map((s) => s.id));
    const used = new Map<number, Set<string>>();
    for (const b of model.blocks) {
      if (!b.propertyIds) continue;
      const n = Math.min(b.propertyIds.length, b.count);
      for (let i = 0; i < n; i++) {
        const id = b.propertyIds[i];
        if (id === 0) continue; // 0 is the "default Properties" convention
        let blocks = used.get(id);
        if (!blocks) used.set(id, (blocks = new Set()));
        blocks.add(b.name);
      }
    }
    for (const [id, blocks] of [...used].sort((a, b) => a[0] - b[0])) {
      if (!defined.has(id)) {
        add("warning", "property-undefined",
          `Properties ${id} is referenced by ${listNames([...blocks])} but the mesh does not define it.`,
          { propertyId: id });
      }
    }
    const unused = model.properties.filter((s) => s.id !== 0 && !used.has(s.id)).map((s) => String(s.id));
    if (unused.length > 0) {
      add("info", "property-unused", `Properties defined but used by no entity: ${unused.slice(0, LIST_LIMIT).join(", ")}${unused.length > LIST_LIMIT ? ` and ${unused.length - LIST_LIMIT} more` : ""}.`);
    }
  }

  // --- 5b. Multi-point constraints (former roadmap item 23). ---
  findings.push(...constraintFindings(model, state, decl.conditions));
  // --- 5c. Different conditions fixing the same variable on shared nodes (item 41). ---
  if (generatedParameters) findings.push(...sharedNodeConflicts(model, generatedParameters, state.assignments, decl.conditions));

  // --- 5d. Linear solver visibility (item 43): advice only, the JSON is untouched. ---
  const solverAdvice = adviseLinearSolver(decl.id, flattenValues(decl, state), model.nodeIds.length, model.is3D);
  for (const f of solverFindings(solverAdvice, model.is3D)) add(f.severity, f.code, f.message);

  // --- 6. Mesh quality (mesh-wide; the metrics have no per-part split). ---
  if (opts.quality !== false) {
    findings.push(...qualityFindings(model, opts.qualityMaxElements ?? DEFAULT_QUALITY_MAX_ELEMENTS));
  }

  // --- 7. Mesh fields the declaration expects (advisory: Generate does not refuse on them). ---
  const have = new Map<string, MdpaModel["fields"]>();
  for (const f of model.fields) have.set(f.variable, [...(have.get(f.variable) ?? []), f]);
  const checkRequirement = (r: FieldRequirement, owner: string, target?: FindingTarget): void => {
    const found = have.get(r.variable);
    const want = `${r.kind ? `${r.kind} ` : ""}${r.components === 1 ? "scalar" : r.components === 3 ? "vector" : "field"} "${r.variable}"`;
    if (!found) {
      add("warning", "field-missing", r.message ?? `${owner} expects a ${want}, but the mesh has no field of that name.`, target);
      return;
    }
    const fits = found.some((f) => (r.kind === undefined || f.kind === r.kind) && (r.components === undefined || f.components === r.components));
    if (!fits) {
      const have_ = found.map((f) => `${f.kind} ${f.components === 1 ? "scalar" : `${f.components}-component`}`).join(", ");
      add("warning", "field-shape", `${owner} expects a ${want}; the mesh has "${r.variable}" as ${have_}.`, target);
    }
  };
  for (const section of decl.sections) {
    if (!section.requiresFields?.length) continue;
    const values: Record<string, unknown> = {};
    for (const f of section.fields) values[f.id] = state.values[section.id]?.[f.id] ?? fieldDefault(f);
    for (const r of section.requiresFields) {
      if (!isFieldVisible({ visibleWhen: r.when }, values)) continue;
      checkRequirement(r, `Section "${section.label}"`);
    }
  }
  const reported = new Set<string>();
  for (const a of state.assignments) {
    const cond = decl.conditions.find((c) => c.id === a.conditionId);
    for (const r of cond?.requiresFields ?? []) {
      const key = `${a.conditionId}\0${a.smpPath}\0${r.variable}`;
      if (reported.has(key)) continue;
      reported.add(key);
      checkRequirement(r, `Condition "${cond!.label}" on "${a.smpPath}"`, { smpPath: a.smpPath, conditionId: a.conditionId });
    }
  }

  // --- 8. The CAD export this mesh came from (former roadmap item 6, delivered 2026-10-19): a handoff
  // receipt beside the mesh says which Parts became which groups, and whether
  // the mesh still is the export it describes. Reported here, at the case
  // level, because that is where the assignments it can invalidate live.
  if (opts.handoff) {
    const surfaceConditions = new Set(decl.conditions.filter((c) => c.target === "surface").map((c) => c.id));
    findings.push(...handoffFindings(opts.handoff, model, state, { surfaceConditionIds: surfaceConditions }));
  }

  const ordered = findings
    .map((f, i) => ({ f, i }))
    .sort((a, b) => SEVERITY_ORDER[a.f.severity] - SEVERITY_ORDER[b.f.severity] || a.i - b.i)
    .map((x) => x.f);
  const counts: Record<FindingSeverity, number> = { error: 0, warning: 0, info: 0 };
  for (const f of ordered) counts[f.severity]++;
  return { ok: counts.error === 0, counts, findings: ordered, ...(applications ? { applications } : {}), ...(pythonModules ? { pythonModules } : {}), ...(overrides.length > 0 ? { overrides } : {}) };
}

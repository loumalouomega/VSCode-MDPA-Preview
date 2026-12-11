/**
 * Rule-defined SubModelParts (roadmap item 66): a SubModelPart that keeps a
 * selector beside its ids and is re-evaluated after topology-changing
 * operations and reloads from disk.
 *
 * A plain SubModelPart is a list of ids, so every remesh, refinement or
 * re-export from CAD invalidates boundary assignments that were made by
 * picking. A rule part instead materializes as an ORDINARY SubModelPart in
 * the mesh (the `.mdpa` stays plain Kratos input) whose membership is
 * corrected by re-resolving its seed — the same `resolveSeed` the selection
 * sets use — against each new model. The rule itself lives in the
 * `<stem>.kratosrules.json` sidecar (see `rulePartsIO.ts`), never in the mesh.
 *
 * Pure module (no vscode / DOM / fs / wasm): the same Node-testable tier as
 * `selectionCore.ts`, which this composes. The host half (sidecar reads and
 * writes) is `rulePartsIO.ts`; the correction call sites are the providers'
 * render funnels (viewer), `mesh_transform`/`mesh_select` (MCP) and the
 * preflight/generate pair (reporting and refusal).
 *
 * Only predicate seeds can be rules. An `explicit` seed has nothing to
 * re-derive — that part "behaves as today" — and a `part` seed would point
 * one part at another, which is a snapshot, not a definition.
 */

import { EntityKind, MdpaModel } from "./types";
import { QualityReport } from "./meshQuality";
import {
  SelectionSeed,
  entityUniverses,
  resolveSeed,
  validateSelectionSeed,
} from "./selectionCore";
import { findSubModelPart } from "./subModelPartExtract";
import {
  SmpEntityKind,
  addSubModelPartEntities,
  removeSubModelPartEntities,
} from "./subModelPartTree";

/** The sidecar format version `rulePartsIO.ts` reads and writes. */
export const RULE_SIDECAR_VERSION = 1;

/** A seed that can define a rule: every predicate seed except `part`. */
export type RuleSeed = Extract<
  SelectionSeed,
  { kind: "formula" } | { kind: "field" } | { kind: "property" } | { kind: "quality" }
>;

/** True for the seeds a rule part may keep; `explicit` and `part` never qualify. */
export function isRuleSeed(seed: SelectionSeed): seed is RuleSeed {
  return (
    seed.kind === "formula" ||
    seed.kind === "field" ||
    seed.kind === "property" ||
    seed.kind === "quality"
  );
}

/**
 * Why `seed` cannot be a rule, or undefined when it can. The two refusals
 * name the alternative: id-only parts behave as today (no rule, no
 * correction), and a part-to-part pointer is resolved once, not kept.
 */
export function ruleSeedRefusal(seed: SelectionSeed): string | undefined {
  if (isRuleSeed(seed)) return undefined;
  if (seed.kind === "explicit")
    return "An id-only SubModelPart has no rule to keep: it behaves as today and is never re-evaluated.";
  return 'A rule cannot point at another SubModelPart ("part" seed): it would freeze one part to another instead of defining it.';
}

/** One rule: the part it defines and the selector that re-derives it. */
export interface RulePart {
  /** Slash-separated SubModelPart path, e.g. `"Top"` or `"Assembly/Inlet"`. */
  path: string;
  seed: RuleSeed;
}

/** A defensive bound: the sidecar is an annotation, not a mesh export. */
export const MAX_RULE_PART_IDS = 50_000;

/** Per-kind id lists, ascending. */
export interface RuleIds {
  elements: number[];
  conditions: number[];
  geometries: number[];
  nodes: number[];
}

/** The stored form of one rule, with its last evaluation when one ran. */
export interface SavedRulePart extends RulePart {
  lastEvaluation?: RuleEvaluationSummary;
}

/** Counts of one evaluation, kept beside the rule for `mesh_info`. */
export interface RuleEvaluationSummary {
  elements: number;
  conditions: number;
  geometries: number;
  /** True when the seed matched nothing: the old ids were kept. */
  empty: boolean;
  /** Why nothing matched, when `empty` is true. */
  reason?: string;
  /**
   * The materialized membership (capped per kind at `MAX_RULE_PART_IDS`):
   * restored into the part when a later evaluation matches nothing, so the
   * boundary assignment survives instead of being silently dropped. Counts
   * above stay exact regardless of this cap.
   */
  ids?: RuleIds;
}

function isRecord(v: unknown): v is Record<string, unknown> {
  return typeof v === "object" && v !== null && !Array.isArray(v);
}

function cleanPath(v: unknown): string | undefined {
  return typeof v === "string" && v.length > 0 && v.length < 1024 && !v.startsWith("/") && !v.endsWith("/")
    ? v
    : undefined;
}

/**
 * Reads a rule list back. Tolerant like every other sidecar: anything it
 * cannot spell is dropped with a warning rather than failing the load, and
 * duplicate paths keep the FIRST entry (a re-save rewrites the file whole,
 * so the survivor is what the next load sees).
 */
export function validateRuleParts(raw: unknown): { rules: RulePart[]; warnings: string[] } {
  const warnings: string[] = [];
  if (!Array.isArray(raw)) return { rules: [], warnings: [] };
  const rules: RulePart[] = [];
  const seen = new Set<string>();
  for (let i = 0; i < raw.length; i++) {
    const entry = raw[i];
    if (!isRecord(entry)) {
      warnings.push(`Rule entry ${i} is not an object and was skipped.`);
      continue;
    }
    const rulePath = cleanPath(entry.path);
    if (rulePath === undefined) {
      warnings.push(`Rule entry ${i} has no usable part path and was skipped.`);
      continue;
    }
    if (seen.has(rulePath)) {
      warnings.push(`Duplicate rule for SubModelPart "${rulePath}" — keeping the first entry.`);
      continue;
    }
    const seed = validateSelectionSeed(entry.seed);
    if (!seed) {
      warnings.push(`Rule for "${rulePath}" has an unrecognized seed and was skipped.`);
      continue;
    }
    if (!isRuleSeed(seed)) {
      warnings.push(`Rule for "${rulePath}" was skipped: ${ruleSeedRefusal(seed) ?? "it is not a predicate seed."}`);
      continue;
    }
    seen.add(rulePath);
    rules.push({ path: rulePath, seed });
  }
  return { rules, warnings };
}

/** One rule's resolution against a model, with its node closure. */
export interface RuleEvaluation {
  rule: RulePart;
  elementIds: number[];
  conditionIds: number[];
  geometryIds: number[];
  /** Nodes of the selected cells' connectivity (the part's node list follows its cells). */
  nodeIds: number[];
  /** True when the seed matched nothing: the caller keeps the old ids. */
  empty: boolean;
  /** Why nothing matched, when `empty` is true. */
  reason?: string;
}

function sortedIds(set: ReadonlySet<number>): number[] {
  return set.size === 0 ? [] : Array.from(set).sort((a, b) => a - b);
}

/** Resolves every rule against `model` without changing anything. */
export function evaluateRuleParts(
  model: MdpaModel,
  rules: readonly RulePart[],
  qualityReport?: QualityReport
): RuleEvaluation[] {
  return rules.map((rule) => {
    const r = resolveSeed(model, rule.seed, qualityReport);
    if (r.reason) {
      return { rule, elementIds: [], conditionIds: [], geometryIds: [], nodeIds: [], empty: true, reason: r.reason };
    }
    const elementIds = sortedIds(r.kinds.Elements);
    const conditionIds = sortedIds(r.kinds.Conditions);
    const geometryIds = sortedIds(r.kinds.Geometries);
    // The node closure rides the cells (the same rule the
    // `createSubModelPartFromSelection` op applies): a part with elements but
    // no node list is unreadable by the mdpa reader.
    const picked = new Set<number>([...elementIds, ...conditionIds, ...geometryIds]);
    const nodeSet = new Set<number>();
    if (picked.size > 0) {
      const want = new Map<EntityKind, Set<number>>();
      for (const k of ["Elements", "Conditions", "Geometries"] as EntityKind[]) {
        want.set(k, new Set(k === "Elements" ? elementIds : k === "Conditions" ? conditionIds : geometryIds));
      }
      for (const b of model.blocks) {
        const ids = want.get(b.kind);
        if (!ids || ids.size === 0) continue;
        for (let i = 0; i < b.count; i++) {
          if (!ids.has(b.entityIds[i])) continue;
          for (let k = 0; k < b.stride; k++) nodeSet.add(b.connectivity[i * b.stride + k]);
        }
      }
    }
    const empty = elementIds.length + conditionIds.length + geometryIds.length === 0;
    return {
      rule,
      elementIds,
      conditionIds,
      geometryIds,
      nodeIds: Array.from(nodeSet).sort((a, b) => a - b),
      empty,
      ...(empty ? { reason: "The rule matched no entities in this mesh." } : {}),
    };
  });
}

/** What correcting one rule did — the unit the call sites report. */
export interface RuleChange {
  path: string;
  added: { elements: number; conditions: number; geometries: number };
  removed: { elements: number; conditions: number; geometries: number };
  /** True when the part is missing from the mesh (the rule is kept, nothing changed). */
  missing?: boolean;
  /** True when the seed matched nothing (the old ids were kept). */
  empty?: boolean;
  /** Why nothing matched, when `empty` is true. */
  reason?: string;
  /** Ids restored from the stored evaluation when `empty` is true (0 when there was nothing stored). */
  restored?: number;
}

/** Ascending, capped: the sidecar remembers the membership, not the mesh. */
function cappedIds(ids: Iterable<number>): number[] {
  const out = Array.from(new Set(ids)).filter((v) => Number.isInteger(v) && v > 0).sort((a, b) => a - b);
  return out.length > MAX_RULE_PART_IDS ? out.slice(0, MAX_RULE_PART_IDS) : out;
}

/** The membership `mesh_info` and the writers store beside a rule. */
export function summarizeRuleIds(part: {
  elementIds: Iterable<number>;
  conditionIds: Iterable<number>;
  geometryIds: Iterable<number>;
  nodeIds: Iterable<number>;
}): { counts: { elements: number; conditions: number; geometries: number }; ids: RuleIds } {
  const elements = Array.from(part.elementIds);
  const conditions = Array.from(part.conditionIds);
  const geometries = Array.from(part.geometryIds);
  return {
    counts: { elements: elements.length, conditions: conditions.length, geometries: geometries.length },
    ids: {
      elements: cappedIds(elements),
      conditions: cappedIds(conditions),
      geometries: cappedIds(geometries),
      nodes: cappedIds(part.nodeIds),
    },
  };
}

/**
 * Re-derives every rule's part membership against `model`. A rule whose seed
 * matches nothing NEVER empties its part: the stored evaluation's ids are
 * restored (or, with nothing stored yet, the current ids are left alone) and
 * the rule is reported as empty, so the case preflight can refuse to generate
 * instead of solving with a silently dropped boundary. A rule whose part is
 * missing (deleted, or never created) is reported and skipped — re-evaluation
 * does not create parts.
 */
export function applyRuleParts(
  model: MdpaModel,
  rules: readonly SavedRulePart[],
  qualityReport?: QualityReport
): { model: MdpaModel; changes: RuleChange[]; empty: { path: string; reason: string }[] } {
  const evaluations = evaluateRuleParts(model, rules, qualityReport);
  const changes: RuleChange[] = [];
  const empty: { path: string; reason: string }[] = [];
  for (const e of evaluations) {
    const part = findSubModelPart(model, e.rule.path);
    if (!part) {
      changes.push({
        path: e.rule.path,
        added: { elements: 0, conditions: 0, geometries: 0 },
        removed: { elements: 0, conditions: 0, geometries: 0 },
        missing: true,
      });
      continue;
    }
    if (e.empty) {
      const reason = e.reason ?? "The rule matched no entities in this mesh.";
      empty.push({ path: e.rule.path, reason });
      // Restore the last materialized membership: the topology op that got us
      // here already narrowed the part, so "keeps the old ids" needs the
      // sidecar's memory, not the model's present.
      const stored = (e.rule as SavedRulePart).lastEvaluation?.ids;
      let restored = 0;
      if (stored) {
        // Misses are computed up front: every add returns a new model, so the
        // `part` snapshot below would go stale mid-loop.
        const current: Record<"elements" | "conditions" | "geometries" | "nodes", Set<number>> = {
          elements: new Set<number>(part.elementIds),
          conditions: new Set<number>(part.conditionIds),
          geometries: new Set<number>(part.geometryIds),
          nodes: new Set<number>(part.nodeIds),
        };
        const kinds: { smp: SmpEntityKind; ids: number[]; key: "elements" | "conditions" | "geometries" }[] = [
          { smp: "elements", ids: stored.elements, key: "elements" },
          { smp: "conditions", ids: stored.conditions, key: "conditions" },
          { smp: "geometries", ids: stored.geometries, key: "geometries" },
        ];
        const added = { elements: 0, conditions: 0, geometries: 0 };
        for (const { smp, ids, key } of kinds) {
          const miss = ids.filter((id) => !current[key].has(id));
          if (miss.length > 0) {
            model = addSubModelPartEntities(model, e.rule.path, smp, miss).model;
            added[key] += miss.length;
            restored += miss.length;
          }
        }
        const missNodes = stored.nodes.filter((id) => !current.nodes.has(id));
        if (missNodes.length > 0) {
          model = addSubModelPartEntities(model, e.rule.path, "nodes", missNodes).model;
          restored += missNodes.length;
        }
        if (restored > 0) {
          changes.push({
            path: e.rule.path,
            added,
            removed: { elements: 0, conditions: 0, geometries: 0 },
            empty: true,
            reason,
            restored,
          });
          continue;
        }
      }
      changes.push({
        path: e.rule.path,
        added: { elements: 0, conditions: 0, geometries: 0 },
        removed: { elements: 0, conditions: 0, geometries: 0 },
        empty: true,
        reason,
        restored: 0,
      });
      continue;
    }
    const universes = entityUniverses(model);
    // Belt and braces with the op layer: ids the mesh no longer defines can
    // never be written into a part (a stale selection would otherwise plant
    // phantom entities Kratos cannot read back).
    const fresh = {
      Elements: e.elementIds.filter((id) => universes.Elements.has(id)),
      Conditions: e.conditionIds.filter((id) => universes.Conditions.has(id)),
      Geometries: e.geometryIds.filter((id) => universes.Geometries.has(id)),
    };
    const kinds: { kind: EntityKind; smp: SmpEntityKind; ids: number[]; current: Int32Array }[] = [
      { kind: "Elements", smp: "elements", ids: fresh.Elements, current: part.elementIds },
      { kind: "Conditions", smp: "conditions", ids: fresh.Conditions, current: part.conditionIds },
      { kind: "Geometries", smp: "geometries", ids: fresh.Geometries, current: part.geometryIds },
    ];
    let changed = false;
    const added = { elements: 0, conditions: 0, geometries: 0 };
    const removed = { elements: 0, conditions: 0, geometries: 0 };
    const lower = (k: EntityKind): "elements" | "conditions" | "geometries" =>
      k === "Elements" ? "elements" : k === "Conditions" ? "conditions" : "geometries";
    for (const { kind, smp, ids, current } of kinds) {
      const want = new Set(ids);
      const have = new Set(current);
      const drop = [...have].filter((id) => !want.has(id));
      const add = [...want].filter((id) => !have.has(id));
      if (drop.length > 0) {
        model = removeSubModelPartEntities(model, e.rule.path, smp, drop).model;
        removed[lower(kind)] += drop.length;
        changed = true;
      }
      if (add.length > 0) {
        model = addSubModelPartEntities(model, e.rule.path, smp, add).model;
        added[lower(kind)] += add.length;
        changed = true;
      }
    }
    // Nodes follow the cells exactly: rule-defined means the rule wins, so a
    // node list that drifted (a manual edit, a structural carry) is reset to
    // the closure rather than merged.
    const live = findSubModelPart(model, e.rule.path);
    if (live) {
      const wantNodes = new Set(e.nodeIds);
      const haveNodes = new Set(live.nodeIds);
      const dropNodes = [...haveNodes].filter((id) => !wantNodes.has(id));
      const addNodes = [...wantNodes].filter((id) => !haveNodes.has(id));
      if (dropNodes.length > 0) {
        model = removeSubModelPartEntities(model, e.rule.path, "nodes", dropNodes).model;
        changed = true;
      }
      if (addNodes.length > 0) {
        model = addSubModelPartEntities(model, e.rule.path, "nodes", addNodes).model;
        changed = true;
      }
    }
    if (changed) changes.push({ path: e.rule.path, added, removed });
  }
  return { model, changes, empty };
}

/** One human line per change, for toasts and MCP replies. */
export function describeRuleChange(c: RuleChange): string {
  if (c.missing) return `Rule part "${c.path}" is not in the mesh — the rule was kept.`;
  if (c.empty) {
    const kept = c.restored !== undefined && c.restored > 0 ? ` ${c.restored} previous id(s) restored.` : "";
    return `Rule part "${c.path}" matched nothing — its previous ids were kept (${c.reason ?? "no reason given"}).${kept}`;
  }
  const bits: string[] = [];
  const names = { elements: "element(s)", conditions: "condition(s)", geometries: "geometry(ies)" } as const;
  for (const k of ["elements", "conditions", "geometries"] as const) {
    const a = c.added[k], r = c.removed[k];
    if (a === 0 && r === 0) continue;
    bits.push(`${a > 0 ? `+${a}` : ""}${a > 0 && r > 0 ? "/" : ""}${r > 0 ? `−${r}` : ""} ${names[k]}`);
  }
  return `Rule part "${c.path}": ${bits.join(", ")}.`;
}

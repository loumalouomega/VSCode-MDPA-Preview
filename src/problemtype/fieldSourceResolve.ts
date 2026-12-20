/**
 * Sampling condition fields from source result files (roadmap items 58, 92).
 *
 * Owning fs + the parsers so `generateCase` stays pure: the caller (MCP
 * `case_generate`, `PtController.generate`) resolves the field sources its
 * state names, writes the augmented case mesh, then generates — never the
 * other way round. The source file is read once here; the run never sees it.
 * Its hash joins the preparation record so staleness is detectable.
 */

import * as fs from "node:fs";
import * as path from "node:path";
import { createHash } from "node:crypto";

import type { FieldData, MdpaModel } from "../parser/types";
import { parseMdpa } from "../parser/mdpaParser";
import { parseMeshFile } from "../parser/meshFileParser";
import { sampleNodalFieldAt } from "../parser/meshCompareHost";
import { subModelPartNodeIds } from "../parser/subModelPartExtract";
import type { CaseState, ProblemtypeDeclaration } from "./types";
import { collectFieldSources, type FieldSourceUse } from "./fieldSource";

export interface FieldSourceStat {
  conditionId: string;
  smpPath: string;
  fieldId: string;
  targetVariable: string;
  file: string;
  sourceField: string;
  match: "same" | "spatial";
  covered: number;
  total: number;
  uncovered: number;
  uncoveredFraction: number;
  revision: string;
}

export interface FieldSourceResolution {
  /** The case model with the sampled Nodal fields merged in. */
  model: MdpaModel;
  /** Per-assignment mapping statistics (also what `case_validate` reports). */
  stats: FieldSourceStat[];
  /** Source files with their SHA-256, for the preparation record. */
  files: { file: string; revision: string }[];
  warnings: string[];
}

const sha = (b: Buffer | string): string => createHash("sha256").update(b).digest("hex");

async function loadSource(abs: string): Promise<{ model: MdpaModel; revision: string }> {
  let raw: Buffer;
  try {
    raw = fs.readFileSync(abs);
  } catch {
    throw new Error(`Field source file not found: ${abs}.`);
  }
  const revision = sha(raw);
  if (abs.toLowerCase().endsWith(".mdpa")) {
    return { model: parseMdpa(raw.toString("utf8")), revision };
  }
  const model = await parseMeshFile(abs);
  return { model, revision };
}

function findNodalField(model: MdpaModel, variable: string): FieldData | undefined {
  return model.fields.find((f) => f.kind === "Nodal" && f.variable === variable);
}

function scalarView(field: FieldData, component: number): FieldData {
  if (field.components === 1) {
    if (component !== 0) throw new Error(`Field "${field.variable}" is scalar, so component must be 0.`);
    return field;
  }
  if (component < 0 || component >= field.components) {
    throw new Error(`Field "${field.variable}" has ${field.components} components, so component ${component} is out of range.`);
  }
  const n = field.ids.length;
  const values = new Float64Array(n);
  for (let i = 0; i < n; i++) values[i] = field.values[i * field.components + component];
  return { kind: "Nodal", variable: field.variable, components: 1, ids: field.ids, values };
}

/** Nodes of one assigned part in model order (stable for sampling and writes). */
function partNodesInOrder(model: MdpaModel, smpPath: string): { ids: number[]; coords: Float64Array } | undefined {
  const set = subModelPartNodeIds(model, smpPath);
  if (!set || set.size === 0) return undefined;
  const indexOf = new Map<number, number>();
  for (let i = 0; i < model.nodeCount; i++) indexOf.set(model.nodeIds[i], i);
  const ids: number[] = [];
  for (let i = 0; i < model.nodeCount; i++) {
    const id = model.nodeIds[i];
    if (set.has(id)) ids.push(id);
  }
  const coords = new Float64Array(ids.length * 3);
  for (let i = 0; i < ids.length; i++) {
    const at = indexOf.get(ids[i])!;
    coords[i * 3] = model.coords[at * 3];
    coords[i * 3 + 1] = model.coords[at * 3 + 1];
    coords[i * 3 + 2] = model.coords[at * 3 + 2];
  }
  return { ids, coords };
}

/**
 * Resolves every field source the state's initial assignments name against the
 * target (case) model: samples the source Nodal field onto the assigned part's
 * nodes and merges the values as NodalData. Refuses a source that does not
 * cover the part above the stated fraction, an unknown source field, a
 * component mismatch and a coupled problemtype (one mesh per domain has no
 * single case model to write into yet).
 */
export async function resolveFieldSources(
  caseDir: string,
  target: MdpaModel,
  state: CaseState,
  decl: ProblemtypeDeclaration
): Promise<FieldSourceResolution> {
  const uses = collectFieldSources(decl, state);
  if (uses.length === 0) return { model: target, stats: [], files: [], warnings: [] };
  if (decl.domains && decl.domains.length > 0 && !decl.sharedMesh) {
    throw new Error("Conditions from a field are not yet supported for coupled problemtypes (one mesh per domain has no single case model to write into).");
  }
  const cache = new Map<string, { model: MdpaModel; revision: string }>();
  const stats: FieldSourceStat[] = [];
  const warnings: string[] = [];
  // targetVariable → (nodeId → values). One entry per variable merges the
  // assignments that share it (two parts with one temperature, say); an overlap
  // keeps the later assignment's value and is warned about once.
  const merged = new Map<string, { components: number; byId: Map<number, number[]>; overlapped: boolean }>();

  for (const use of uses) {
    const abs = path.isAbsolute(use.spec.file) ? use.spec.file : path.resolve(caseDir, use.spec.file);
    let src = cache.get(abs);
    if (!src) {
      src = await loadSource(abs);
      cache.set(abs, src);
    }
    const found = findNodalField(src.model, use.spec.field);
    if (!found) {
      const have = src.model.fields.filter((f) => f.kind === "Nodal").map((f) => f.variable);
      throw new Error(
        `${use.where}: source file "${use.spec.file}" has no Nodal field "${use.spec.field}"${have.length > 0 ? ` (it carries: ${have.join(", ")})` : " (it carries no Nodal fields)"}.`
      );
    }
    const part = partNodesInOrder(target, use.smpPath);
    if (!part) {
      warnings.push(`${use.where}: SubModelPart "${use.smpPath}" has no nodes in the mesh, so no values were sampled.`);
      continue;
    }
    const maxFrac = use.spec.maxUnmatchedFraction ?? 0.05;
    const total = part.ids.length;
    let ids: number[] = [];
    let flat: number[] = [];
    let uncovered = 0;

    if (use.spec.match === "same") {
      if (use.targetComponents !== 1 && found.components !== use.targetComponents) {
        throw new Error(
          `${use.where}: source field "${found.variable}" has ${found.components} components but the target needs ${use.targetComponents}.`
        );
      }
      const view = use.spec.component !== undefined ? scalarView(found, use.spec.component) : found;
      if (use.targetComponents === 1 && view.components !== 1) {
        throw new Error(`${use.where}: source field "${found.variable}" is a ${found.components}-component vector but the target is scalar — name a component.`);
      }
      const rowOf = new Map<number, number>();
      for (let i = 0; i < view.ids.length; i++) rowOf.set(view.ids[i], i);
      const c = view.components;
      for (const id of part.ids) {
        const r = rowOf.get(id);
        if (r === undefined) {
          uncovered++;
          continue;
        }
        let ok = true;
        for (let k = 0; k < c; k++) if (!Number.isFinite(view.values[r * c + k])) ok = false;
        if (!ok) {
          uncovered++;
          continue;
        }
        ids.push(id);
        for (let k = 0; k < c; k++) flat.push(view.values[r * c + k]);
      }
    } else {
      // Spatial: pointwise barycentric sampling, exact on linear fields. The
      // conservative remap (transferField.ts) is deliberately not used here:
      // its nodal path smooths across incident cells, so a half-resolution
      // linear field would come back blurred, failing this item's acceptance.
      if (use.targetComponents !== 1 && found.components !== use.targetComponents) {
        throw new Error(
          `${use.where}: source field "${found.variable}" has ${found.components} components but the target needs ${use.targetComponents}.`
        );
      }
      const view = use.spec.component !== undefined ? scalarView(found, use.spec.component) : found;
      if (use.targetComponents === 1 && view.components !== 1) {
        throw new Error(`${use.where}: source field "${found.variable}" is a ${found.components}-component vector but the target is scalar — name a component.`);
      }
      const { values, covered } = await sampleNodalFieldAt(src.model, view, part.coords);
      const c = view.components;
      for (let i = 0; i < part.ids.length; i++) {
        if (!covered[i]) {
          uncovered++;
          continue;
        }
        ids.push(part.ids[i]);
        for (let k = 0; k < c; k++) flat.push(values[i * c + k]);
      }
    }

    const uncoveredFraction = total === 0 ? 0 : uncovered / total;
    if (uncoveredFraction > maxFrac) {
      const pct = (uncoveredFraction * 100).toFixed(1);
      throw new Error(
        `${use.where}: source "${use.spec.file}" leaves ${uncovered}/${total} nodes uncovered (${pct}% exceeds the allowed ${(maxFrac * 100).toFixed(1)}%) — the source does not cover the part.`
      );
    }
    if (uncovered > 0) {
      warnings.push(`${use.where}: ${uncovered}/${total} nodes lie outside "${use.spec.file}" and keep no initial value.`);
    }
    const slot = merged.get(use.targetVariable) ?? { components: viewComponents(use, found), byId: new Map(), overlapped: false };
    const c = slot.components;
    for (let i = 0; i < ids.length; i++) {
      const id = ids[i];
      if (slot.byId.has(id)) slot.overlapped = true;
      slot.byId.set(id, flat.slice(i * c, (i + 1) * c));
    }
    merged.set(use.targetVariable, slot);
    stats.push({
      conditionId: use.conditionId,
      smpPath: use.smpPath,
      fieldId: use.fieldId,
      targetVariable: use.targetVariable,
      file: use.spec.file,
      sourceField: use.spec.field,
      match: use.spec.match,
      covered: ids.length,
      total,
      uncovered,
      uncoveredFraction,
      revision: src.revision,
    });
  }

  for (const [, slot] of merged) if (slot.overlapped) warnings.push("Two field sources write the same node; the later assignment's value wins.");

  let model = target;
  for (const [variable, slot] of merged) {
    const c = slot.components;
    const ids = Int32Array.from([...slot.byId.keys()].sort((a, b) => a - b));
    const values = new Float64Array(ids.length * c);
    for (let i = 0; i < ids.length; i++) {
      const row = slot.byId.get(ids[i])!;
      for (let k = 0; k < c; k++) values[i * c + k] = row[k];
    }
    const incoming: FieldData = { kind: "Nodal", variable, components: c as 1 | 3, ids, values };
    model = mergeNodalField(model, incoming);
  }
  const files = [...cache.entries()].map(([abs, src]) => ({ file: path.basename(abs), revision: src.revision }));
  return { model, stats, files, warnings };
}

function viewComponents(use: FieldSourceUse, found: FieldData): number {
  if (use.targetComponents !== 1) return use.targetComponents;
  if (use.spec.component !== undefined) return 1;
  return found.components;
}

/** Merges one sampled Nodal field into the model (existing rows keep their values off the sampled ids). */
function mergeNodalField(model: MdpaModel, incoming: FieldData): MdpaModel {
  const at = model.fields.findIndex((f) => f.kind === "Nodal" && f.variable === incoming.variable);
  if (at < 0) return { ...model, fields: [...model.fields, incoming] };
  const prev = model.fields[at];
  if (prev.components !== incoming.components) {
    // A mesh that already carries the variable at another width is replaced —
    // two widths of one variable cannot coexist in NodalData.
    const fields = [...model.fields];
    fields[at] = incoming;
    return { ...model, fields };
  }
  const c = prev.components;
  const byId = new Map<number, number[]>();
  for (let i = 0; i < prev.ids.length; i++) byId.set(prev.ids[i], [...prev.values.slice(i * c, (i + 1) * c)]);
  for (let i = 0; i < incoming.ids.length; i++) byId.set(incoming.ids[i], [...incoming.values.slice(i * c, (i + 1) * c)]);
  const ids = Int32Array.from([...byId.keys()].sort((a, b) => a - b));
  const values = new Float64Array(ids.length * c);
  for (let i = 0; i < ids.length; i++) {
    const row = byId.get(ids[i])!;
    for (let k = 0; k < c; k++) values[i * c + k] = row[k];
  }
  const fields = [...model.fields];
  fields[at] = { ...prev, ids, values };
  return { ...model, fields };
}

/** Dry-run mapping statistics for `case_validate` (no mesh is written). */
export async function dryRunFieldSources(
  caseDir: string,
  target: MdpaModel,
  state: CaseState,
  decl: ProblemtypeDeclaration
): Promise<FieldSourceStat[]> {
  return (await resolveFieldSources(caseDir, target, state, decl)).stats;
}

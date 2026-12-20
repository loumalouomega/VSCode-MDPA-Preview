/**
 * Apply a displacement field to the coordinates (roadmap item 106): the
 * deformed shape as the next mesh — a formed part, a springback check, a
 * pre-stressed geometry.
 *
 * Pure module (no vscode / DOM / wasm): moves every node by a scale times a
 * chosen Nodal vector field and recomputes the bounds. Ids, blocks,
 * SubModelParts, fields and constraints follow untouched, exactly like a
 * translate; only the coordinates change. Inverted cells are reported with
 * the same check the deform ops use (cellInversion.ts), never silently.
 *
 * A node without a value in the field is a refusal naming the count: a gap is
 * not zero, and a silent zero would fold the mesh where the field is missing.
 */

import { describeInverted, invertedCells } from "./cellInversionHost";
import type { FieldData, MdpaModel } from "./types";

export interface ApplyDisplacementParams {
  /** Nodal vector field (2 or 3 components) to displace along. */
  variable: string;
  /** Multiplier on the field (default 1). */
  scale?: number;
}

export interface ApplyDisplacementResult {
  moved: number;
  /** Nodes of the model missing from the field — a refusal, not a result. */
  missing: number[];
  /** Human sentence for the op history and the MCP reply. */
  summary: string;
}

function fieldByName(model: MdpaModel, variable: string): FieldData | undefined {
  return model.fields.find((f) => f.kind === "Nodal" && f.variable === variable);
}

/** Validate the request against the model; returns the field or the refusal. */
export function checkApplyDisplacement(
  model: MdpaModel,
  params: ApplyDisplacementParams
): { field: FieldData; scale: number } | { problem: string } {
  const scale = params.scale ?? 1;
  if (!Number.isFinite(scale)) return { problem: "applyDisplacement needs a finite scale." };
  const field = fieldByName(model, params.variable);
  if (!field) {
    return { problem: `No Nodal field "${params.variable}" to displace along.` };
  }
  if (field.components !== 2 && field.components !== 3) {
    return {
      problem: `"${params.variable}" has ${field.components} component(s); applyDisplacement needs a 2- or 3-component Nodal vector field.`,
    };
  }
  return { field, scale };
}

/**
 * Moves every node by scale * field(node). Companion to translateCoords:
 * the input is never mutated, a fresh MdpaModel is returned, and only the
 * coordinates (plus the recomputed bounds) differ.
 */
export interface ApplyDisplacementKernel {
  displace(
    model: MdpaModel,
    field: FieldData,
    scale: number
  ): {
    coords: Float32Array;
    bounds: { min: [number, number, number]; max: [number, number, number] };
    missingCount: number;
    firstMissing: number[];
  };
}

export function applyDisplacementModel(
  model: MdpaModel,
  params: ApplyDisplacementParams,
  kernel?: ApplyDisplacementKernel
): { model: MdpaModel; result: ApplyDisplacementResult } | { problem: string } {
  if (!kernel) return applyDisplacementModelTs(model, params);
  const checked = checkApplyDisplacement(model, params);
  if ("problem" in checked) return checked;
  const { field, scale } = checked;
  const out = kernel.displace(model, field, scale);
  if (out.missingCount > 0) {
    return {
      problem:
        `${out.missingCount} node(s) have no "${field.variable}" value` +
        ` (first: ${out.firstMissing.join(", ")}${out.missingCount > 5 ? ", …" : ""}); refusing rather than folding them to zero.`,
    };
  }
  const moved = { ...model, coords: out.coords, bounds: out.bounds, diagnostics: [] };
  const inv = invertedCells(model, moved);
  const invNote = inv.volume + inv.surface > 0 ? ` ${describeInverted(inv)}` : "";
  return {
    model: moved,
    result: {
      moved: model.nodeCount,
      missing: [],
      summary: `Moved ${model.nodeCount} node(s) by ${scale} × "${field.variable}".${invNote}`,
    },
  };
}

export function applyDisplacementModelTs(
  model: MdpaModel,
  params: ApplyDisplacementParams
): { model: MdpaModel; result: ApplyDisplacementResult } | { problem: string } {
  const checked = checkApplyDisplacement(model, params);
  if ("problem" in checked) return checked;
  const { field, scale } = checked;
  const byId = new Map<number, number>();
  for (let i = 0; i < field.ids.length; i++) byId.set(field.ids[i], i);
  const missing: number[] = [];
  const coords = new Float32Array(model.nodeCount * 3);
  const min: [number, number, number] = [Infinity, Infinity, Infinity];
  const max: [number, number, number] = [-Infinity, -Infinity, -Infinity];
  for (let i = 0; i < model.nodeCount; i++) {
    const id = model.nodeIds[i];
    const row = byId.get(id);
    if (row === undefined) {
      missing.push(id);
      continue;
    }
    for (let k = 0; k < 3; k++) {
      const d = k < field.components ? field.values[row * field.components + k] : 0;
      const p = model.coords[i * 3 + k] + scale * d;
      coords[i * 3 + k] = p;
      if (p < min[k]) min[k] = p;
      if (p > max[k]) max[k] = p;
    }
  }
  if (missing.length > 0) {
    return {
      problem:
        `${missing.length} node(s) have no "${field.variable}" value` +
        ` (first: ${missing.slice(0, 5).join(", ")}${missing.length > 5 ? ", …" : ""}); refusing rather than folding them to zero.`,
    };
  }
  if (model.nodeCount === 0) {
    min[0] = min[1] = min[2] = 0;
    max[0] = max[1] = max[2] = 0;
  }
  const moved = { ...model, coords, bounds: { min, max }, diagnostics: [] };
  const inv = invertedCells(model, moved);
  const invNote = inv.volume + inv.surface > 0 ? ` ${describeInverted(inv)}` : "";
  return {
    model: moved,
    result: {
      moved: model.nodeCount,
      missing: [],
      summary: `Moved ${model.nodeCount} node(s) by ${scale} × "${field.variable}".${invNote}`,
    },
  };
}

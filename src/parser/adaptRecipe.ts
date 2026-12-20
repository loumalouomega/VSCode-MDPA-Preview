/**
 * Adaptive remeshing loop as a recipe (roadmap item 67).
 *
 * Joins error estimation (`estimateErrorModel`), Hessian curvature
 * (`hessianFieldModel`), MMG adaptation (`remeshModel`), and rule-defined
 * SubModelParts (`applyRuleParts`) into one single-step "adapt to result"
 * recipe, and emits a CAD-Preview-readable size map alongside the adapted mesh.
 */

import { estimateErrorModel } from "./errorEstimate";
import { hessianFieldModel } from "./hessianField";
import { computeMeshSize } from "./meshGeometryHost";
import { remeshModel } from "./remeshHost";
import { applyRuleParts, type RuleChange, type SavedRulePart } from "./ruleParts";
import type { MdpaModel } from "./types";

export type AdaptMode = "error" | "hessian";

export interface AdaptRecipeParams {
  /** Nodal field name to adapt to. */
  variable: string;
  /** "error" (Zienkiewicz-Zhu indicator, default) or "hessian" (curvature). */
  mode?: AdaptMode;
  /** Minimum target element size (> 0). */
  hMin: number;
  /** Maximum target element size (>= hMin). */
  hMax: number;
  /** Optional target element count (used to scale the size field). */
  targetElements?: number;
  /** Optional rule-defined SubModelParts (item 66) to re-evaluate after adaptation. */
  rules?: readonly SavedRulePart[];
  /** SHA-256 of the source result file, recorded in the recipe output and size map. */
  sourceResultHash?: string;
}

export interface CadSizeMap {
  version: 1;
  kind: "cad-preview-size-map";
  sourceResultHash?: string;
  variable: string;
  mode: AdaptMode;
  hMin: number;
  hMax: number;
  targetElements?: number;
  points: Array<{ x: number; y: number; z: number; h: number }>;
}

export interface AdaptRecipeResult {
  model: MdpaModel;
  sizeMap: CadSizeMap;
  metricBounds: {
    hMin: number;
    hMax: number;
    actualMin: number;
    actualMax: number;
  };
  elementCounts: {
    before: number;
    after: number;
    target?: number;
  };
  subModelParts: Array<{
    path: string;
    nodes: number;
    elements: number;
    conditions: number;
  }>;
  ruleChanges: RuleChange[];
  emptyRules: Array<{ path: string; reason: string }>;
  sourceResultHash?: string;
  summary: string;
}

function clamp(v: number, lo: number, hi: number): number {
  return v < lo ? lo : v > hi ? hi : v;
}

function medianPositive(vals: ArrayLike<number>): number {
  const pos: number[] = [];
  for (let i = 0; i < vals.length; i++) {
    const v = vals[i];
    if (Number.isFinite(v) && v > 0) pos.push(v);
  }
  if (pos.length === 0) return 1;
  pos.sort((a, b) => a - b);
  return pos[Math.floor(pos.length / 2)];
}

export async function adaptToResultRecipe(
  model: MdpaModel,
  params: AdaptRecipeParams
): Promise<AdaptRecipeResult> {
  const mode: AdaptMode = params.mode ?? "error";
  if (!params.variable || typeof params.variable !== "string") {
    throw new Error("adaptToResult needs a Nodal field variable name.");
  }
  const sourceField = model.fields.find(
    (f) => f.kind === "Nodal" && f.variable === params.variable
  );
  if (!sourceField) {
    throw new Error(`No Nodal field named "${params.variable}" to adapt to.`);
  }
  if (!Number.isFinite(params.hMin) || params.hMin <= 0) {
    throw new Error("hMin must be a finite positive number.");
  }
  if (!Number.isFinite(params.hMax) || params.hMax < params.hMin) {
    throw new Error("hMax must be >= hMin.");
  }
  if (
    params.targetElements !== undefined &&
    (!Number.isFinite(params.targetElements) || params.targetElements <= 0)
  ) {
    throw new Error("targetElements must be a finite positive number.");
  }

  const beforeElements = model.blocks.reduce(
    (n, b) => (b.kind === "Elements" ? n + b.count : n),
    0
  );
  if (beforeElements === 0 || model.nodeCount === 0) {
    throw new Error("Cannot adapt an empty mesh.");
  }

  const meshSize = computeMeshSize(model);
  const nodalHField = meshSize.nodalH;
  const elemSizeField = meshSize.elementSize;

  const nodeIndex = new Map<number, number>();
  for (let i = 0; i < model.nodeCount; i++) nodeIndex.set(model.nodeIds[i], i);

  const nodalH = new Float64Array(model.nodeCount);
  if (nodalHField) {
    for (let i = 0; i < nodalHField.ids.length; i++) {
      const idx = nodeIndex.get(nodalHField.ids[i]);
      if (idx !== undefined) nodalH[idx] = nodalHField.values[i];
    }
  }
  const fallbackH = medianPositive(nodalH) || (params.hMin + params.hMax) * 0.5;
  for (let i = 0; i < model.nodeCount; i++) {
    if (!Number.isFinite(nodalH[i]) || nodalH[i] <= 0) nodalH[i] = fallbackH;
  }

  const nodalStrength = new Float64Array(model.nodeCount);
  if (mode === "error") {
    const errRes = await estimateErrorModel(model, { variable: params.variable });
    const errField = errRes.model.fields.find(
      (f) => f.kind === "Elemental" && f.variable === errRes.output
    );
    const errByEid = new Map<number, number>();
    if (errField) {
      for (let i = 0; i < errField.ids.length; i++) {
        const v = errField.values[i];
        if (Number.isFinite(v) && v >= 0) errByEid.set(errField.ids[i], v);
      }
    }
    const sumErr = new Float64Array(model.nodeCount);
    const cntErr = new Int32Array(model.nodeCount);
    for (const block of model.blocks) {
      if (block.kind !== "Elements") continue;
      for (let i = 0; i < block.count; i++) {
        const ev = errByEid.get(block.entityIds[i]);
        if (ev === undefined) continue;
        const base = i * block.stride;
        for (let k = 0; k < block.stride; k++) {
          const idx = nodeIndex.get(block.connectivity[base + k]);
          if (idx !== undefined) {
            sumErr[idx] += ev;
            cntErr[idx]++;
          }
        }
      }
    }
    for (let i = 0; i < model.nodeCount; i++) {
      nodalStrength[i] = cntErr[i] > 0 ? sumErr[i] / cntErr[i] : 0;
    }
  } else {
    if (sourceField.components !== 1) {
      throw new Error(
        `Hessian adaptation requires a scalar Nodal field; "${params.variable}" has ${sourceField.components} components.`
      );
    }
    const hessRes = await hessianFieldModel(model, { variable: params.variable });
    const hessField = hessRes.model.fields.find(
      (f) => f.kind === "Nodal" && f.variable === hessRes.output
    );
    if (hessField) {
      for (let i = 0; i < hessField.ids.length; i++) {
        const idx = nodeIndex.get(hessField.ids[i]);
        if (idx === undefined) continue;
        let sq = 0;
        const base = i * hessField.components;
        for (let c = 0; c < hessField.components; c++) {
          const v = hessField.values[base + c];
          if (Number.isFinite(v)) sq += v * v;
        }
        nodalStrength[idx] = Math.sqrt(sq);
      }
    }
  }

  const refStrength = Math.max(medianPositive(nodalStrength), 1e-12);
  const hRaw = new Float64Array(model.nodeCount);
  for (let i = 0; i < model.nodeCount; i++) {
    const ratio = Math.max(nodalStrength[i] / refStrength, 0.05);
    hRaw[i] = nodalH[i] / Math.sqrt(ratio);
  }

  // Optional binary search on alpha to hit targetElements
  let alpha = 1;
  if (params.targetElements !== undefined) {
    const dim = model.is3D ? 3 : 2;
    const elemSizeByEid = new Map<number, number>();
    if (elemSizeField) {
      for (let i = 0; i < elemSizeField.ids.length; i++) {
        elemSizeByEid.set(elemSizeField.ids[i], elemSizeField.values[i]);
      }
    }
    const elemInfos: Array<{ hCurr: number; hTargetRaw: number }> = [];
    for (const block of model.blocks) {
      if (block.kind !== "Elements") continue;
      for (let i = 0; i < block.count; i++) {
        const eid = block.entityIds[i];
        const hCurr = elemSizeByEid.get(eid) ?? fallbackH;
        let sumRaw = 0;
        let cnt = 0;
        const base = i * block.stride;
        for (let k = 0; k < block.stride; k++) {
          const idx = nodeIndex.get(block.connectivity[base + k]);
          if (idx !== undefined) {
            sumRaw += hRaw[idx];
            cnt++;
          }
        }
        elemInfos.push({
          hCurr: hCurr > 0 ? hCurr : fallbackH,
          hTargetRaw: cnt > 0 ? sumRaw / cnt : fallbackH,
        });
      }
    }
    const predictCount = (a: number): number => {
      let total = 0;
      for (const el of elemInfos) {
        const ht = clamp(a * el.hTargetRaw, params.hMin, params.hMax);
        total += Math.pow(el.hCurr / ht, dim);
      }
      return total;
    };
    let lo = 1e-6;
    let hi = 1e6;
    for (let iter = 0; iter < 48; iter++) {
      const mid = Math.sqrt(lo * hi);
      if (predictCount(mid) > params.targetElements) {
        lo = mid;
      } else {
        hi = mid;
      }
    }
    alpha = Math.sqrt(lo * hi);
  }

  const ADAPT_VAR = "ADAPT_SIZE";
  const adaptValues = new Float64Array(model.nodeCount);
  let actualMin = Infinity;
  let actualMax = -Infinity;
  const points: CadSizeMap["points"] = [];
  for (let i = 0; i < model.nodeCount; i++) {
    const h = clamp(alpha * hRaw[i], params.hMin, params.hMax);
    adaptValues[i] = h;
    if (h < actualMin) actualMin = h;
    if (h > actualMax) actualMax = h;
    points.push({
      x: model.coords[i * 3],
      y: model.coords[i * 3 + 1],
      z: model.coords[i * 3 + 2],
      h,
    });
  }

  const withAdaptSize: MdpaModel = {
    ...model,
    fields: [
      ...model.fields.filter((f) => !(f.kind === "Nodal" && f.variable === ADAPT_VAR)),
      {
        kind: "Nodal",
        variable: ADAPT_VAR,
        components: 1,
        numericType: "float",
        ids: new Int32Array(model.nodeIds),
        values: adaptValues,
      },
    ],
  };

  const remeshed = await remeshModel(withAdaptSize, {
    mode: "expr",
    sizeExpr: ADAPT_VAR,
    hmin: params.hMin,
    hmax: params.hMax,
  });

  let adapted = remeshed.model;
  let ruleChanges: RuleChange[] = [];
  let emptyRules: Array<{ path: string; reason: string }> = [];
  if (params.rules && params.rules.length > 0) {
    const applied = applyRuleParts(adapted, params.rules);
    adapted = applied.model;
    ruleChanges = applied.changes;
    emptyRules = applied.empty;
  }

  const afterElements = adapted.blocks.reduce(
    (n, b) => (b.kind === "Elements" ? n + b.count : n),
    0
  );
  const subModelParts = adapted.subModelParts.map((s) => ({
    path: s.path,
    nodes: s.nodeIds.length,
    elements: s.elementIds.length,
    conditions: s.conditionIds.length,
  }));

  const sizeMap: CadSizeMap = {
    version: 1,
    kind: "cad-preview-size-map",
    ...(params.sourceResultHash ? { sourceResultHash: params.sourceResultHash } : {}),
    variable: params.variable,
    mode,
    hMin: params.hMin,
    hMax: params.hMax,
    ...(params.targetElements !== undefined ? { targetElements: params.targetElements } : {}),
    points,
  };

  const summary =
    `Adapted mesh from ${beforeElements} to ${afterElements} element(s)` +
    ` (${mode} on "${params.variable}", size [${actualMin.toFixed(4)}, ${actualMax.toFixed(4)}]` +
    `${params.targetElements !== undefined ? `, target ${params.targetElements}` : ""}).`;

  return {
    model: adapted,
    sizeMap,
    metricBounds: {
      hMin: params.hMin,
      hMax: params.hMax,
      actualMin,
      actualMax,
    },
    elementCounts: {
      before: beforeElements,
      after: afterElements,
      ...(params.targetElements !== undefined ? { target: params.targetElements } : {}),
    },
    subModelParts,
    ruleChanges,
    emptyRules,
    ...(params.sourceResultHash ? { sourceResultHash: params.sourceResultHash } : {}),
    summary,
  };
}

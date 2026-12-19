/**
 * Predicted-field loading and comparison (roadmap item 11).
 *
 * A surrogate prediction is a separate source, never merged into or presented
 * as solver output: the reply labels the reference `solver-output` and the
 * prediction `predicted`, reports both models' metadata and computes explicit
 * comparison metrics only over entities present in both fields. Companion-only
 * predicted formats (`.pmsh`, `.zarr`, `.usd`) are read through the optional
 * Python companion (converted to a temporary `.vtu` for the existing parser),
 * and missing companion dependencies are named by the companion error.
 */
import * as fs from "node:fs/promises";
import * as path from "node:path";
import * as os from "node:os";
import { createHash } from "node:crypto";
import { parseMeshFile } from "./meshFileParser";
import type { FieldBlockKind, FieldData, MdpaModel } from "./types";
import { companionMeshConvert, resolveCompanionPython } from "../problemtype/companion";

export interface PredictedComparisonSpec {
  variable: string;
  predictedVariable?: string;
  kind?: FieldBlockKind;
  limit?: number;
}

export interface ModelMetadata {
  path: string;
  format: string;
  revision: string;
  bytes?: number;
  nodeCount: number;
  cellCount: number;
  bounds: { min: [number, number, number]; max: [number, number, number] };
  fields: { kind: FieldBlockKind; variable: string; components: number; rows: number }[];
}

export interface ComparisonMetrics {
  matchedEntities: number;
  finitePairs: number;
  missingPredictedEntities: number;
  extraPredictedEntities: number;
  nonFinitePairs: number;
  bias: number | null;
  mae: number | null;
  rmse: number | null;
  maxAbsError: number | null;
  relativeL2: number | null;
  r2: number | null;
}

export interface PredictedComparison {
  comparison: {
    comparable: boolean;
    reason?: string;
    metrics: ComparisonMetrics | null;
    diagnostics: string[];
  };
  reference: { path: string; variable: string; kind: FieldBlockKind; components: number; association: "solver-output"; label: string };
  predicted: { path: string; variable: string; kind: FieldBlockKind; components: number; association: "predicted"; label: string; convertedFromCompanionFormat?: string; companionWarnings?: string[] };
  models: { reference: ModelMetadata; predicted: ModelMetadata };
  labelled: { reference: string; predicted: string };
  samples: { entityId: number; status: "matched" | "missing-predicted" | "nonfinite"; reference: (number | null)[]; predicted: (number | null)[]; error: (number | null)[] }[];
  jsonLimit: number;
}

const COMPANION_ONLY_EXTENSIONS = new Set([".pmsh", ".zarr", ".usd", ".usda", ".usdc"]);

async function hashFileInto(hash: import("node:crypto").Hash, file: string): Promise<number> {
  const handle = await fs.open(file, "r");
  try {
    const buffer = Buffer.allocUnsafe(1024 * 1024);
    let size = 0, count: number;
    while ((count = (await handle.read(buffer, 0, buffer.length, null)).bytesRead) > 0) {
      hash.update(buffer.subarray(0, count));
      size += count;
    }
    return size;
  } finally { await handle.close(); }
}

async function artifactRevision(file: string): Promise<{ revision: string; bytes?: number }> {
  const hash = createHash("sha256");
  const stat = await fs.stat(file);
  if (stat.isFile()) {
    const bytes = await hashFileInto(hash, file);
    return { revision: `sha256:${hash.digest("hex")}`, bytes };
  }
  const files: string[] = [];
  const walk = async (dir: string): Promise<void> => {
    const entries = await fs.readdir(dir, { withFileTypes: true });
    for (const entry of entries.sort((a, b) => a.name.localeCompare(b.name))) {
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) await walk(full);
      else if (entry.isFile()) files.push(full);
    }
  };
  await walk(file);
  let bytes = 0;
  for (const entry of files) {
    const rel = path.relative(file, entry).split(path.sep).join("/");
    const size = (await fs.stat(entry)).size;
    hash.update(rel + "\0" + size + "\0");
    const read = await hashFileInto(hash, entry);
    bytes += read;
  }
  return { revision: `sha256:${hash.digest("hex")}`, bytes };
}

function cellCount(model: MdpaModel): number {
  return model.blocks.reduce((n, b) => n + b.count, 0);
}

function metadata(file: string, model: MdpaModel, revision: string, bytes?: number): ModelMetadata {
  return {
    path: file,
    format: path.extname(file).slice(1).toLowerCase() || "unknown",
    revision,
    ...(bytes !== undefined ? { bytes } : {}),
    nodeCount: model.nodeCount,
    cellCount: cellCount(model),
    bounds: { min: [...model.bounds.min] as [number, number, number], max: [...model.bounds.max] as [number, number, number] },
    fields: model.fields.map(f => ({ kind: f.kind, variable: f.variable, components: f.components, rows: f.ids.length })),
  };
}

function findField(model: MdpaModel, kind: FieldBlockKind, variable: string, label: string): FieldData {
  const matches = model.fields.filter(f => f.kind === kind && f.variable === variable);
  if (!matches.length) {
    const available = model.fields.map(f => `${f.kind}:${f.variable}`).sort();
    throw new Error(`${label} has no ${kind} field "${variable}". Available fields: ${available.length ? available.join(", ") : "(none)"}.`);
  }
  if (matches.length > 1) throw new Error(`${label} has ${matches.length} ambiguous ${kind} fields named "${variable}".`);
  return matches[0];
}

function fieldValue(field: FieldData, row: number, component: number): number | null {
  const value = field.values[row * field.components + component];
  return typeof value === "number" && Number.isFinite(value) ? value : null;
}

/** Pure comparison over two parsed models. */
export interface PredictionCompareSample {
  entityId: number;
  status: "matched" | "missing-predicted" | "nonfinite";
  reference: (number | null)[];
  predicted: (number | null)[];
  error: (number | null)[];
}

export interface PredictionCompareKernelOutput {
  matchedEntities: number;
  finitePairs: number;
  missingPredictedEntities: number;
  extraPredictedEntities: number;
  nonFinitePairs: number;
  sumError: number;
  sumAbsError: number;
  maxAbsError: number;
  sumErrorSq: number;
  sumRefSq: number;
  sumRef: number;
  sumRefSqDev: number;
  samples: PredictionCompareSample[];
}

/** Runtime-agnostic prediction-comparison kernel seam (roadmap item 87 follow-up). */
export interface PredictionCompareKernel {
  comparePredictionData(referenceField: FieldData, predictedField: FieldData, components: number, limit: number): PredictionCompareKernelOutput;
}

type PredictionSpec = { variable: string; predictedVariable?: string; kind?: FieldBlockKind; referencePath?: string; predictedPath?: string; limit?: number; predictedMeta?: { convertedFromCompanionFormat?: string; companionWarnings?: string[] } };

export function comparePredictionModels(
  reference: MdpaModel, predicted: MdpaModel,
  spec: PredictionSpec,
  kernel?: PredictionCompareKernel
): PredictedComparison {
  if (!kernel) return comparePredictionModelsTs(reference, predicted, spec);
  const kind = spec.kind ?? "Nodal";
  if (!["Nodal", "Elemental", "Conditional"].includes(kind)) throw new Error("Prediction comparison kind must be Nodal, Elemental or Conditional.");
  const predictedVariable = spec.predictedVariable ?? `${spec.variable}_pred`;
  const referenceField = findField(reference, kind, spec.variable, "Reference model");
  const predictedField = findField(predicted, kind, predictedVariable, "Predicted model");
  if (referenceField.components !== predictedField.components) {
    throw new Error(`Field component mismatch: reference ${spec.variable} has ${referenceField.components}, predicted ${predictedVariable} has ${predictedField.components}.`);
  }
  const components = referenceField.components;
  const limit = Math.min(10000, Math.max(1, Math.floor(spec.limit ?? 100)));
  const out = kernel.comparePredictionData(referenceField, predictedField, components, limit);
  const { matchedEntities, finitePairs, missingPredictedEntities, extraPredictedEntities, nonFinitePairs, sumError, sumAbsError, maxAbsError, sumErrorSq, sumRefSq, sumRefSqDev, samples } = out;
  const diagnostics: string[] = [];
  if (matchedEntities === 0) diagnostics.push("No entity IDs matched between the reference and predicted fields; no metrics are claimed.");
  if (missingPredictedEntities) diagnostics.push(`${missingPredictedEntities} reference entities have no predicted value; they are gaps, not zeros.`);
  if (extraPredictedEntities) diagnostics.push(`${extraPredictedEntities} predicted entities are absent from the reference field; they are excluded.`);
  if (nonFinitePairs) diagnostics.push(`${nonFinitePairs} non-finite component values are gaps, not zeros.`);
  if (finitePairs && !(sumRefSqDev > 0)) diagnostics.push("R² is undefined because the reference values are constant; report null instead of an arbitrary score.");
  if (finitePairs && !(sumRefSq > 0)) diagnostics.push("Relative L2 is undefined because the reference norm is zero; report null.");
  const comparable = matchedEntities > 0 && finitePairs > 0;
  const metrics: ComparisonMetrics | null = finitePairs ? {
    matchedEntities, finitePairs, missingPredictedEntities, extraPredictedEntities, nonFinitePairs,
    bias: sumError / finitePairs,
    mae: sumAbsError / finitePairs,
    rmse: Math.sqrt(sumErrorSq / finitePairs),
    maxAbsError,
    relativeL2: sumRefSq > 0 ? Math.sqrt(sumErrorSq / sumRefSq) : null,
    r2: sumRefSqDev > 0 ? 1 - sumErrorSq / sumRefSqDev : null,
  } : null;
  return {
    comparison: {
      comparable, ...(comparable ? {} : { reason: matchedEntities === 0 ? "No matched entities between reference and predicted fields." : "No finite matched values between reference and predicted fields." }),
      metrics, diagnostics,
    },
    reference: { path: spec.referencePath ?? "", variable: spec.variable, kind, components, association: "solver-output", label: "solver output reference" },
    predicted: {
      path: spec.predictedPath ?? "", variable: predictedVariable, kind, components, association: "predicted",
      label: "predicted field (separate source; not solver output)",
      ...(spec.predictedMeta?.convertedFromCompanionFormat ? { convertedFromCompanionFormat: spec.predictedMeta.convertedFromCompanionFormat } : {}),
      ...(spec.predictedMeta?.companionWarnings?.length ? { companionWarnings: spec.predictedMeta.companionWarnings } : {}),
    },
    models: {
      reference: metadata(spec.referencePath ?? "", reference, ""),
      predicted: metadata(spec.predictedPath ?? "", predicted, ""),
    },
    labelled: { reference: "solver-output reference", predicted: "predicted field, not solver output" },
    samples,
    jsonLimit: limit,
  };
}

export function comparePredictionModelsTs(
  reference: MdpaModel, predicted: MdpaModel,
  spec: { variable: string; predictedVariable?: string; kind?: FieldBlockKind; referencePath?: string; predictedPath?: string; limit?: number; predictedMeta?: { convertedFromCompanionFormat?: string; companionWarnings?: string[] } }
): PredictedComparison {
  const kind = spec.kind ?? "Nodal";
  if (!["Nodal", "Elemental", "Conditional"].includes(kind)) throw new Error("Prediction comparison kind must be Nodal, Elemental or Conditional.");
  const predictedVariable = spec.predictedVariable ?? `${spec.variable}_pred`;
  const referenceField = findField(reference, kind, spec.variable, "Reference model");
  const predictedField = findField(predicted, kind, predictedVariable, "Predicted model");
  if (referenceField.components !== predictedField.components) {
    throw new Error(`Field component mismatch: reference ${spec.variable} has ${referenceField.components}, predicted ${predictedVariable} has ${predictedField.components}.`);
  }
  const components = referenceField.components;
  const predictedRows = new Map<number, number>();
  for (let row = 0; row < predictedField.ids.length; row++) predictedRows.set(predictedField.ids[row], row);
  const referenceIds = new Set<number>();
  for (let row = 0; row < referenceField.ids.length; row++) referenceIds.add(referenceField.ids[row]);
  let extraPredictedEntities = 0;
  for (const id of predictedRows.keys()) if (!referenceIds.has(id)) extraPredictedEntities++;
  let matchedEntities = 0, finitePairs = 0, missingPredictedEntities = 0, nonFinitePairs = 0;
  let sumError = 0, sumAbsError = 0, maxAbsError = 0, sumErrorSq = 0, sumRefSq = 0, sumRef = 0, sumRefSqDev = 0;
  const limit = Math.min(10000, Math.max(1, Math.floor(spec.limit ?? 100)));
  const samples: PredictedComparison["samples"] = [];
  for (let refRow = 0; refRow < referenceField.ids.length; refRow++) {
    const id = referenceField.ids[refRow];
    const predRow = predictedRows.get(id);
    if (predRow === undefined) {
      missingPredictedEntities++;
      if (samples.length < limit) {
        const refVals = Array.from({ length: components }, (_, c) => fieldValue(referenceField, refRow, c));
        samples.push({ entityId: id, status: "missing-predicted", reference: refVals, predicted: new Array(components).fill(null), error: new Array(components).fill(null) });
      }
      continue;
    }
    matchedEntities++;
    const refVals: (number | null)[] = [], predVals: (number | null)[] = [], errVals: (number | null)[] = [];
    let rowFinite = true;
    for (let c = 0; c < components; c++) {
      const r = fieldValue(referenceField, refRow, c), p = fieldValue(predictedField, predRow, c);
      refVals.push(r); predVals.push(p);
      if (r === null || p === null) {
        errVals.push(null); nonFinitePairs++; rowFinite = false; continue;
      }
      const err = p - r;
      errVals.push(err); finitePairs++;
      sumError += err; sumAbsError += Math.abs(err); sumErrorSq += err * err; sumRefSq += r * r; sumRef += r;
      if (Math.abs(err) > maxAbsError) maxAbsError = Math.abs(err);
    }
    if (samples.length < limit) samples.push({ entityId: id, status: rowFinite ? "matched" : "nonfinite", reference: refVals, predicted: predVals, error: errVals });
  }
  const referenceMean = finitePairs ? sumRef / finitePairs : null;
  if (referenceMean !== null && finitePairs) {
    // SS_tot needs the mean first: one streaming second pass over matched
    // pairs reads values without allocating any pair arrays.
    for (let refRow = 0; refRow < referenceField.ids.length; refRow++) {
      const predRow = predictedRows.get(referenceField.ids[refRow]);
      if (predRow === undefined) continue;
      for (let c = 0; c < components; c++) {
        const r = fieldValue(referenceField, refRow, c), p = fieldValue(predictedField, predRow, c);
        if (r === null || p === null) continue;
        const d = r - referenceMean; sumRefSqDev += d * d;
      }
    }
  }
  const diagnostics: string[] = [];
  if (matchedEntities === 0) diagnostics.push("No entity IDs matched between the reference and predicted fields; no metrics are claimed.");
  if (missingPredictedEntities) diagnostics.push(`${missingPredictedEntities} reference entities have no predicted value; they are gaps, not zeros.`);
  if (extraPredictedEntities) diagnostics.push(`${extraPredictedEntities} predicted entities are absent from the reference field; they are excluded.`);
  if (nonFinitePairs) diagnostics.push(`${nonFinitePairs} non-finite component values are gaps, not zeros.`);
  if (referenceMean !== null && finitePairs && !(sumRefSqDev > 0)) diagnostics.push("R² is undefined because the reference values are constant; report null instead of an arbitrary score.");
  if (finitePairs && !(sumRefSq > 0)) diagnostics.push("Relative L2 is undefined because the reference norm is zero; report null.");
  const comparable = matchedEntities > 0 && finitePairs > 0;
  const metrics: ComparisonMetrics | null = finitePairs ? {
    matchedEntities, finitePairs, missingPredictedEntities, extraPredictedEntities, nonFinitePairs,
    bias: sumError / finitePairs,
    mae: sumAbsError / finitePairs,
    rmse: Math.sqrt(sumErrorSq / finitePairs),
    maxAbsError,
    relativeL2: sumRefSq > 0 ? Math.sqrt(sumErrorSq / sumRefSq) : null,
    r2: sumRefSqDev > 0 ? 1 - sumErrorSq / sumRefSqDev : null,
  } : null;
  return {
    comparison: {
      comparable, ...(comparable ? {} : { reason: matchedEntities === 0 ? "No matched entities between reference and predicted fields." : "No finite matched values between reference and predicted fields." }),
      metrics, diagnostics,
    },
    reference: { path: spec.referencePath ?? "", variable: spec.variable, kind, components, association: "solver-output", label: "solver output reference" },
    predicted: {
      path: spec.predictedPath ?? "", variable: predictedVariable, kind, components, association: "predicted",
      label: "predicted field (separate source; not solver output)",
      ...(spec.predictedMeta?.convertedFromCompanionFormat ? { convertedFromCompanionFormat: spec.predictedMeta.convertedFromCompanionFormat } : {}),
      ...(spec.predictedMeta?.companionWarnings?.length ? { companionWarnings: spec.predictedMeta.companionWarnings } : {}),
    },
    models: {
      reference: metadata(spec.referencePath ?? "", reference, ""),
      predicted: metadata(spec.predictedPath ?? "", predicted, ""),
    },
    labelled: { reference: "solver-output reference", predicted: "predicted field, not solver output" },
    samples,
    jsonLimit: limit,
  };
}

/** Loads both sources, converting companion-only predicted formats through the optional Python companion. */
export async function comparePredictedField(args: {
  path: string;
  predictedPath: string;
  variable: string;
  predictedVariable?: string;
  kind?: FieldBlockKind;
  limit?: number;
  companionPython?: string;
}, execution: { signal?: AbortSignal; kernel?: PredictionCompareKernel } = {}): Promise<PredictedComparison> {
  if (!args.path?.trim() || !args.predictedPath?.trim()) throw new Error("Compare prediction needs both a reference path and a predictedPath.");
  if (!args.variable?.trim()) throw new Error("Compare prediction needs the reference `variable`.");
  const referencePath = path.resolve(args.path);
  const predictedPath = path.resolve(args.predictedPath);
  const [referenceReal, predictedReal] = await Promise.all([
    fs.realpath(referencePath).catch(() => referencePath),
    fs.realpath(predictedPath).catch(() => predictedPath),
  ]);
  if (referenceReal === predictedReal) throw new Error("Prediction and reference must be distinct files; a solver result is not labelled as its own prediction.");
  const refStat = await fs.stat(referencePath).catch(() => undefined);
  if (!refStat) throw new Error(`Reference path does not exist: ${referencePath}`);
  const predStat = await fs.stat(predictedPath).catch(() => undefined);
  if (!predStat) throw new Error(`Predicted path does not exist: ${predictedPath}`);
  const referenceModel = await parseMeshFile(referencePath, undefined, { signal: execution.signal });
  const predictedExt = path.extname(predictedPath).toLowerCase();
  let predictedModel: MdpaModel;
  let predictedMeta: { convertedFromCompanionFormat?: string; companionWarnings?: string[] } = {};
  let actualPredictedPath = predictedPath;
  let temporaryDirectory: string | undefined;
  try {
    if (COMPANION_ONLY_EXTENSIONS.has(predictedExt)) {
      temporaryDirectory = await fs.mkdtemp(path.join(os.tmpdir(), "mdpa-predicted-"));
      const converted = await companionMeshConvert({
        path: predictedPath,
        outputPath: path.join(temporaryDirectory, "predicted.vtu"),
        companionPython: args.companionPython ?? resolveCompanionPython(),
      }, { signal: execution.signal });
      predictedMeta = { convertedFromCompanionFormat: predictedExt.slice(1), companionWarnings: converted.warnings };
      predictedModel = await parseMeshFile(converted.output, undefined, { signal: execution.signal });
      actualPredictedPath = predictedPath;
    } else {
      predictedModel = await parseMeshFile(predictedPath, undefined, { signal: execution.signal });
    }
  } finally {
    if (temporaryDirectory) await fs.rm(temporaryDirectory, { recursive: true, force: true }).catch(() => undefined);
  }
  const result = comparePredictionModels(referenceModel, predictedModel, {
    variable: args.variable,
    predictedVariable: args.predictedVariable,
    kind: args.kind,
    referencePath,
    predictedPath: actualPredictedPath,
    limit: args.limit,
    predictedMeta,
  }, execution.kernel);
  const [refRev, predRev] = await Promise.all([artifactRevision(referencePath), artifactRevision(predictedPath)]);
  result.models.reference = metadata(referencePath, referenceModel, refRev.revision, refRev.bytes);
  result.models.predicted = metadata(predictedPath, predictedModel, predRev.revision, predRev.bytes);
  if (predictedMeta.companionWarnings?.length) result.comparison.diagnostics.push(...predictedMeta.companionWarnings);
  return result;
}

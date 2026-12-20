/**
 * Host-only dispatcher over `selectionCore.ts`: seed resolution and predicate
 * re-evaluation dispatch formula predicates through the Rust/WASM core when
 * present (roadmap item 87 follow-up), with the pure TypeScript implementation
 * as oracle/fallback.
 */
import { MdpaModel } from "./types";
import type { QualityReport } from "./meshQuality";
import { loadMdpaWasm, wasmOrFallback } from "./mdpaWasm";
import { formulaCellsKernel } from "./geomKernels";
import {
  refreshSelection as refreshSelectionWithKernel,
  resolveSeed as resolveSeedWithKernel,
  type SelectionPruneReport,
  type SelectionSeed,
  type SelectionSet,
  type SeedResolution,
} from "./selectionCore";

export type {
  SelectionPruneReport,
  SelectionSeed,
  SelectionSet,
  SeedResolution,
};

function activeFormulaKernel() {
  const Ctor = loadMdpaWasm()?.WasmFormulaSelect;
  return Ctor ? formulaCellsKernel(Ctor) : undefined;
}

export function resolveSeed(
  model: MdpaModel,
  seed: SelectionSeed,
  qualityReport?: QualityReport
): SeedResolution {
  const kernel = activeFormulaKernel();
  if (!kernel) return resolveSeedWithKernel(model, seed, qualityReport);
  return wasmOrFallback(
    () => resolveSeedWithKernel(model, seed, qualityReport, kernel),
    () => resolveSeedWithKernel(model, seed, qualityReport)
  );
}

export function refreshSelection(
  model: MdpaModel,
  sets: readonly SelectionSet[],
  qualityReport?: QualityReport
): { sets: SelectionSet[]; changed: boolean; reports: SelectionPruneReport[] } {
  const kernel = activeFormulaKernel();
  if (!kernel) return refreshSelectionWithKernel(model, sets, qualityReport);
  return wasmOrFallback(
    () => refreshSelectionWithKernel(model, sets, qualityReport, kernel),
    () => refreshSelectionWithKernel(model, sets, qualityReport)
  );
}

/**
 * Host-only dispatcher over `loadCaseCombine.ts`: geometry FNV-1a hashing and
 * per-target linear-combination/envelope loops run in the Rust/WASM core when
 * present (roadmap item 87 follow-up), with the pure TypeScript implementation
 * as oracle/fallback.
 */
import { MdpaModel } from "./types";
import { loadMdpaWasm, wasmOrFallback } from "./mdpaWasm";
import { loadCaseCombineKernel } from "./geomKernels";
import {
  computeMeshGeometryHash as computeMeshGeometryHashWithKernel,
  computeMeshGeometryHashTs,
  combineLoadCases as combineLoadCasesWithKernel,
  combineLoadCasesTs,
  computeLoadEnvelope as computeLoadEnvelopeWithKernel,
  computeLoadEnvelopeTs,
  detectNonlinearAnalysisType,
  type CombinationTerm,
  type CombineResult,
  type CombineKernelSource,
  type EnvelopeDef,
  type EnvelopeKernelSource,
  type EnvelopeMode,
  type EnvelopeResult,
  type GeometryHashKernel,
  type LoadCaseCombineKernel,
  type LoadCaseHashInfo,
  type LoadCombinationDef,
  type LoadedLoadCase,
} from "./loadCaseCombine";

export {
  computeMeshGeometryHashTs,
  combineLoadCasesTs,
  computeLoadEnvelopeTs,
  detectNonlinearAnalysisType,
};
export type {
  CombinationTerm,
  CombineResult,
  CombineKernelSource,
  EnvelopeDef,
  EnvelopeKernelSource,
  EnvelopeMode,
  EnvelopeResult,
  GeometryHashKernel,
  LoadCaseCombineKernel,
  LoadCaseHashInfo,
  LoadCombinationDef,
  LoadedLoadCase,
};

function activeKernel(): LoadCaseCombineKernel | null {
  const mod = loadMdpaWasm();
  const hashFn = mod?.meshGeometryHash;
  const TargetCtor = mod?.WasmLoadCaseTarget;
  if (!hashFn || !TargetCtor) return null;
  return loadCaseCombineKernel((n, ids, coords) => hashFn(n, ids, coords), TargetCtor);
}

export function computeMeshGeometryHash(model: MdpaModel): string {
  const mod = loadMdpaWasm();
  const hashFn = mod?.meshGeometryHash;
  if (!hashFn) return computeMeshGeometryHashTs(model);
  const kernel: GeometryHashKernel = {
    geometryHash: (n, ids, coords) => hashFn(n, ids, coords),
  };
  return wasmOrFallback(
    () => computeMeshGeometryHashWithKernel(model, kernel),
    () => computeMeshGeometryHashTs(model)
  );
}

export function combineLoadCases(
  baseModel: MdpaModel,
  loadedTerms: readonly { term: CombinationTerm; caseData: LoadedLoadCase }[],
  def: LoadCombinationDef
): CombineResult {
  const kernel = activeKernel();
  if (!kernel) return combineLoadCasesTs(baseModel, loadedTerms, def);
  return wasmOrFallback(
    () => combineLoadCasesWithKernel(baseModel, loadedTerms, def, kernel),
    () => combineLoadCasesTs(baseModel, loadedTerms, def)
  );
}

export function computeLoadEnvelope(
  baseModel: MdpaModel,
  loadedSources: readonly LoadedLoadCase[],
  def: EnvelopeDef
): EnvelopeResult {
  const kernel = activeKernel();
  if (!kernel) return computeLoadEnvelopeTs(baseModel, loadedSources, def);
  return wasmOrFallback(
    () => computeLoadEnvelopeWithKernel(baseModel, loadedSources, def, kernel),
    () => computeLoadEnvelopeTs(baseModel, loadedSources, def)
  );
}

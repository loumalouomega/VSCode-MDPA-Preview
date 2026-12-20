/**
 * Host-only dispatcher over `sectionResultant.ts`: section-force/moment
 * resultants and the solid-stress plane-cut + Gauss-integration branch run in
 * the Rust/WASM core when present (roadmap item 87 follow-up), with the pure
 * TypeScript implementation as oracle and fallback.
 */
import { MdpaModel } from "./types";
import { isWasmFault, loadMdpaWasm, retireMdpaWasm, wasmOrFallback } from "./mdpaWasm";
import { sectionResultantKernel, stressLinearizationKernel } from "./geomKernels";
import {
  computeSectionResultant as computeSectionResultantWithKernel,
  computeSectionResultantTs,
  linearizeStressAlongPathWithKernel,
  linearizeStressAlongPathTs,
  sectionResultantToCsv,
  stressLinearizationToCsv,
  type ResolvedStressLinearization,
  type SectionResultantOptions,
  type SectionResultantReport,
  type StressLinearizationKernel,
  type StressLinearizationParams,
  type StressLinearizationReport,
} from "./sectionResultant";

export {
  computeSectionResultantTs,
  linearizeStressAlongPathTs,
  sectionResultantToCsv,
  stressLinearizationToCsv,
};
export type {
  ResolvedStressLinearization,
  SectionResultantOptions,
  SectionResultantReport,
  StressLinearizationKernel,
  StressLinearizationParams,
  StressLinearizationReport,
};

export function computeSectionResultant(
  model: MdpaModel,
  opts: SectionResultantOptions
): SectionResultantReport {
  const wasm = loadMdpaWasm();
  const Ctor = wasm?.WasmSectionResultant;
  const PlaneCtor = wasm?.WasmPlaneCut;
  const SolidCtor = wasm?.WasmSolidSectionResultant;
  if (opts.sectionForceField ? !Ctor : !SolidCtor) return computeSectionResultantTs(model, opts);
  return wasmOrFallback(
    () => computeSectionResultantWithKernel(model, opts, sectionResultantKernel(Ctor, PlaneCtor, SolidCtor)),
    () => computeSectionResultantTs(model, opts)
  );
}

export async function linearizeStressAlongPath(
  model: MdpaModel,
  params: StressLinearizationParams
): Promise<StressLinearizationReport> {
  const Ctor = loadMdpaWasm()?.WasmStressLinearization;
  if (!Ctor) return linearizeStressAlongPathTs(model, params);
  try {
    return await linearizeStressAlongPathWithKernel(model, params, stressLinearizationKernel(Ctor));
  } catch (err) {
    if (!isWasmFault(err)) throw err;
    retireMdpaWasm(err);
    return await linearizeStressAlongPathTs(model, params);
  }
}

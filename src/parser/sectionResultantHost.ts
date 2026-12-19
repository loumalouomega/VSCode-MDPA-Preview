/**
 * Host-only dispatcher over `sectionResultant.ts`: section-force/moment
 * resultants and the solid-stress plane-cut + Gauss-integration branch run in
 * the Rust/WASM core when present (roadmap item 87 follow-up), with the pure
 * TypeScript implementation as oracle and fallback.
 */
import { MdpaModel } from "./types";
import { loadMdpaWasm, wasmOrFallback } from "./mdpaWasm";
import { sectionResultantKernel } from "./geomKernels";
import {
  computeSectionResultant as computeSectionResultantWithKernel,
  computeSectionResultantTs,
  linearizeStressAlongPath,
  sectionResultantToCsv,
  stressLinearizationToCsv,
  type SectionResultantOptions,
  type SectionResultantReport,
  type StressLinearizationParams,
  type StressLinearizationReport,
} from "./sectionResultant";

export {
  computeSectionResultantTs,
  linearizeStressAlongPath,
  sectionResultantToCsv,
  stressLinearizationToCsv,
};
export type {
  SectionResultantOptions,
  SectionResultantReport,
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

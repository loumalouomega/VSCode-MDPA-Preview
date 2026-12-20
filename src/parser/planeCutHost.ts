/**
 * Host-only dispatcher over `planeCut.ts`: extracts the welded plane cut in
 * the Rust/WASM core when present (roadmap item 87 follow-up), with the pure
 * TypeScript implementation as oracle and fallback.
 */
import { MdpaModel } from "./types";
import { loadMdpaWasm, wasmOrFallback } from "./mdpaWasm";
import { planeCutKernel } from "./geomKernels";
import {
  computePlaneCut as computePlaneCutWithKernel,
  computePlaneCutTs,
  type PlaneCutKernel,
  type PlaneCutResult,
  type Vec3,
} from "./planeCut";

export { computePlaneCutTs, type PlaneCutKernel, type PlaneCutResult, type Vec3 };

export function computePlaneCut(model: MdpaModel, origin: Vec3, normal: Vec3): PlaneCutResult {
  const Ctor = loadMdpaWasm()?.WasmPlaneCut;
  if (!Ctor) return computePlaneCutTs(model, origin, normal);
  return wasmOrFallback(
    () => computePlaneCutWithKernel(model, origin, normal, planeCutKernel(Ctor)),
    () => computePlaneCutTs(model, origin, normal)
  );
}

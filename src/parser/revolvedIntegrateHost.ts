/**
 * Host-only dispatcher over `revolvedIntegrate.ts`: integrates axisymmetric
 * fields in the Rust/WASM core when present (roadmap item 87 follow-up), with
 * the pure TypeScript implementation as oracle and fallback.
 */
import { MdpaModel } from "./types";
import { loadMdpaWasm, wasmOrFallback } from "./mdpaWasm";
import { revolvedIntegrateKernel } from "./geomKernels";
import {
  integrateRevolved as integrateRevolvedWithKernel,
  integrateRevolvedTs,
  type RevolvedIntegrateKernel,
  type RevolveAxis,
} from "./revolvedIntegrate";
import type { FieldIntegral } from "./fieldIntegrate";

export { integrateRevolvedTs, type RevolvedIntegrateKernel, type RevolveAxis };

export async function integrateRevolved(
  model: MdpaModel,
  variables: string[],
  axisIn: unknown
): Promise<FieldIntegral[]> {
  const Ctor = loadMdpaWasm()?.WasmRevolvedIntegrate;
  if (!Ctor) return integrateRevolvedTs(model, variables, axisIn);
  return await wasmOrFallback(
    () => integrateRevolvedWithKernel(model, variables, axisIn, revolvedIntegrateKernel(Ctor)),
    () => integrateRevolvedTs(model, variables, axisIn)
  );
}

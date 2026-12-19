/**
 * Host-only dispatcher over `tensorInvariants.ts`: computes invariant,
 * cylindrical and principal-glyph buffers in the Rust/WASM core when present
 * (roadmap item 87 follow-up), with the pure TypeScript implementation as
 * oracle and fallback.
 */
import { MdpaModel } from "./types";
import { loadMdpaWasm, wasmOrFallback } from "./mdpaWasm";
import { tensorInvariantsKernel } from "./geomKernels";
import {
  computeTensorInvariants as computeTensorInvariantsTs,
  resolveDerivedTensorForProbe as resolveDerivedTensorForProbeTs,
  type TensorInvariantsParams,
  type TensorInvariantsResult,
} from "./tensorInvariants";

export { computeTensorInvariantsTs };

export function computeTensorInvariants(
  model: MdpaModel,
  params: TensorInvariantsParams
): TensorInvariantsResult {
  const Ctor = loadMdpaWasm()?.WasmTensorInvariants;
  if (!Ctor) return computeTensorInvariantsTs(model, params);
  return wasmOrFallback(
    () => computeTensorInvariantsTs(model, params, tensorInvariantsKernel(Ctor)),
    () => computeTensorInvariantsTs(model, params)
  );
}

export function resolveDerivedTensorForProbe(model: MdpaModel, variable: string) {
  const Ctor = loadMdpaWasm()?.WasmTensorInvariants;
  if (!Ctor) return resolveDerivedTensorForProbeTs(model, variable);
  return wasmOrFallback(
    () => resolveDerivedTensorForProbeTs(model, variable, tensorInvariantsKernel(Ctor)),
    () => resolveDerivedTensorForProbeTs(model, variable)
  );
}

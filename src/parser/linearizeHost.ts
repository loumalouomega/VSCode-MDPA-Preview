/**
 * Host-only dispatcher over `linearize.ts`: quadratic-to-linear connectivity
 * narrowing, constraint node filtering, part constraint pruning and orphan
 * cleanup run in the Rust/WASM core when present (roadmap item 87 follow-up),
 * with the pure TypeScript implementation as oracle and fallback.
 */
import { MdpaModel } from "./types";
import { loadMdpaWasm, wasmOrFallback } from "./mdpaWasm";
import { linearizeKernel } from "./geomKernels";
import {
  linearize as linearizeWithKernel,
  linearizeTs,
  type LinearizeKernel,
  type LinearizeResult,
} from "./linearize";

export { linearizeTs, type LinearizeKernel, type LinearizeResult };

export function linearize(model: MdpaModel): LinearizeResult {
  const Ctor = loadMdpaWasm()?.WasmLinearize;
  if (!Ctor) return linearizeTs(model);
  return wasmOrFallback(
    () => linearizeWithKernel(model, linearizeKernel(Ctor)),
    () => linearizeTs(model)
  );
}

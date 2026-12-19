/**
 * Host-only dispatcher over `simplexify.ts`: splits mixed cells and replicates
 * ids/fields/parts in the Rust/WASM core when present (roadmap item 87
 * follow-up), with the pure TypeScript implementation as oracle and fallback.
 */
import { MdpaModel } from "./types";
import { loadMdpaWasm, wasmOrFallback } from "./mdpaWasm";
import { simplexifyKernel } from "./geomKernels";
import {
  simplexifyModel as simplexifyModelTs,
  type SimplexifyResult,
  type SimplexifyKernel,
} from "./simplexify";

export { simplexifyModelTs, type SimplexifyResult, type SimplexifyKernel };

export function simplexifyModel(model: MdpaModel): SimplexifyResult {
  const Ctor = loadMdpaWasm()?.WasmSimplexify;
  if (!Ctor) return simplexifyModelTs(model);
  return wasmOrFallback(
    () => simplexifyModelTs(model, simplexifyKernel(Ctor)),
    () => simplexifyModelTs(model)
  );
}

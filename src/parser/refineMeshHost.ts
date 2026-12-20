/**
 * Host-only dispatcher over `refineMesh.ts`: uniform refinement runs in the
 * Rust/WASM core when present (roadmap item 87 follow-up), with the pure
 * TypeScript implementation as oracle and fallback. Selective refinement keeps
 * using the TypeScript closure path.
 */
import { MdpaModel } from "./types";
import { loadMdpaWasm, wasmOrFallback } from "./mdpaWasm";
import { refineUniformKernel } from "./geomKernels";
import {
  refineModel as refineModelWithKernel,
  refineModelTs,
  type RefineParams,
  type RefineResult,
  type RefineUniformKernel,
  type RefineUniformLevelResult,
} from "./refineMesh";

export {
  refineModelTs,
  type RefineParams,
  type RefineResult,
  type RefineUniformKernel,
  type RefineUniformLevelResult,
};

export function refineModel(
  model: MdpaModel,
  levelsOrParams: number | RefineParams = 1
): RefineResult {
  const Ctor = loadMdpaWasm()?.WasmRefineUniform;
  if (!Ctor) return refineModelTs(model, levelsOrParams);
  return wasmOrFallback(
    () => refineModelWithKernel(model, levelsOrParams, refineUniformKernel(Ctor)),
    () => refineModelTs(model, levelsOrParams)
  );
}

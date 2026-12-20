/**
 * Host-only dispatcher over `refineMesh.ts`: uniform and selective red/green
 * refinement run in the Rust/WASM core when present (roadmap item 87
 * follow-up), with the pure TypeScript implementation as oracle and fallback.
 */
import { MdpaModel } from "./types";
import { loadMdpaWasm, wasmOrFallback } from "./mdpaWasm";
import { refineSelectiveKernel, refineUniformKernel } from "./geomKernels";
import {
  refineModelWithKernels,
  refineModelTs,
  refineSelectiveWithKernel,
  type RefineKernelSet,
  type RefineParams,
  type RefineResult,
  type RefineSelectiveKernel,
  type RefineSelectedCells,
  type RefineSelectiveLevelResult,
  type RefineUniformKernel,
  type RefineUniformLevelResult,
} from "./refineMesh";

export {
  refineModelTs,
  refineSelectiveWithKernel,
  type RefineKernelSet,
  type RefineParams,
  type RefineResult,
  type RefineSelectiveKernel,
  type RefineSelectedCells,
  type RefineSelectiveLevelResult,
  type RefineUniformKernel,
  type RefineUniformLevelResult,
};

export function refineModel(
  model: MdpaModel,
  levelsOrParams: number | RefineParams = 1
): RefineResult {
  const mod = loadMdpaWasm();
  const uniformCtor = mod?.WasmRefineUniform;
  const selectiveCtor = mod?.WasmRefineSelective;
  const kernels: RefineKernelSet = {};
  if (uniformCtor) kernels.uniform = refineUniformKernel(uniformCtor);
  if (selectiveCtor) kernels.selective = refineSelectiveKernel(selectiveCtor);
  if (!kernels.uniform && !kernels.selective) {
    return refineModelTs(model, levelsOrParams);
  }
  return wasmOrFallback(
    () => refineModelWithKernels(model, levelsOrParams, kernels),
    () => refineModelTs(model, levelsOrParams)
  );
}

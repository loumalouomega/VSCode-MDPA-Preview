/**
 * Host-only dispatcher over `cropMesh.ts`: bbox/half-space cell filtering,
 * field/subpart/constraint narrowing and the orphan-node cleanup run in the
 * Rust/WASM core when present (roadmap item 87 follow-up), with the pure
 * TypeScript implementation as oracle and fallback.
 */
import { MdpaModel } from "./types";
import { loadMdpaWasm, wasmOrFallback } from "./mdpaWasm";
import { cropMeshKernel } from "./geomKernels";
import {
  cropModel as cropModelWithKernel,
  cropModelTs,
  type CropKernel,
  type CropParams,
  type CropResult,
} from "./cropMesh";

export { cropModelTs, type CropKernel, type CropParams, type CropResult };

export function cropModel(model: MdpaModel, params: CropParams): CropResult {
  const Ctor = loadMdpaWasm()?.WasmCropMesh;
  if (!Ctor) return cropModelTs(model, params);
  return wasmOrFallback(
    () => cropModelWithKernel(model, params, cropMeshKernel(Ctor)),
    () => cropModelTs(model, params)
  );
}

/**
 * Host-only dispatcher over `renumberMesh.ts`: gapless per-kind id relabelling
 * runs in the Rust/WASM core when present (roadmap item 87 follow-up), with the
 * pure TypeScript implementation as oracle and fallback.
 */
import { MdpaModel } from "./types";
import { loadMdpaWasm, wasmOrFallback } from "./mdpaWasm";
import { renumberMeshKernel } from "./geomKernels";
import {
  renumberModel as renumberModelWithKernel,
  renumberModelTs,
  type RenumberKernel,
  type RenumberParams,
  type RenumberResult,
} from "./renumberMesh";

export { renumberModelTs, type RenumberKernel, type RenumberParams, type RenumberResult };

export function renumberModel(
  model: MdpaModel,
  params: RenumberParams = {}
): RenumberResult {
  const start =
    Number.isInteger(params.start) && (params.start as number) >= 1
      ? (params.start as number)
      : 1;
  if (!Number.isSafeInteger(start) || start > 2_147_483_647) {
    return renumberModelTs(model, params);
  }
  const Ctor = loadMdpaWasm()?.WasmRenumber;
  if (!Ctor) return renumberModelTs(model, params);
  return wasmOrFallback(
    () => renumberModelWithKernel(model, params, renumberMeshKernel(Ctor)),
    () => renumberModelTs(model, params)
  );
}

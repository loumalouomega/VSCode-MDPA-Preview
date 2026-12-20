/**
 * Host-only dispatcher over `deleteSubModelPart.ts`: subtree entity
 * collection, block/field/constraint filtering, constraint pruning and orphan
 * cleanup run in the Rust/WASM core when present (roadmap item 87 follow-up),
 * with the pure TypeScript implementation as oracle and fallback.
 */
import { MdpaModel } from "./types";
import { loadMdpaWasm, wasmOrFallback } from "./mdpaWasm";
import { deleteSubModelPartKernel } from "./geomKernels";
import {
  deleteSubModelPart as deleteSubModelPartWithKernel,
  deleteSubModelPartTs,
  type DeleteSubModelPartKernel,
  type DeleteSubModelPartResult,
} from "./deleteSubModelPart";

export {
  deleteSubModelPartTs,
  type DeleteSubModelPartKernel,
  type DeleteSubModelPartResult,
};

export function deleteSubModelPart(
  model: MdpaModel,
  path: string
): DeleteSubModelPartResult {
  const Ctor = loadMdpaWasm()?.WasmDeleteSubModelPart;
  if (!Ctor) return deleteSubModelPartTs(model, path);
  return wasmOrFallback(
    () =>
      deleteSubModelPartWithKernel(
        model,
        path,
        deleteSubModelPartKernel(Ctor)
      ),
    () => deleteSubModelPartTs(model, path)
  );
}

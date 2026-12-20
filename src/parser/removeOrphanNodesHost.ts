/**
 * Host-only dispatcher over `removeOrphanNodes.ts`: used-node collection,
 * survivor extraction and Nodal-field slicing run in the Rust/WASM core when
 * present (roadmap item 87 follow-up), with the pure TypeScript implementation
 * as oracle and fallback.
 */
import { MdpaModel } from "./types";
import { loadMdpaWasm, wasmOrFallback } from "./mdpaWasm";
import { removeOrphanNodesKernel } from "./geomKernels";
import {
  removeOrphanNodes as removeOrphanNodesWithKernel,
  removeOrphanNodesTs,
  type RemoveOrphanNodesKernel,
  type RemoveOrphanNodesResult,
} from "./removeOrphanNodes";

export {
  removeOrphanNodesTs,
  type RemoveOrphanNodesKernel,
  type RemoveOrphanNodesResult,
};

export function removeOrphanNodes(model: MdpaModel): RemoveOrphanNodesResult {
  const Ctor = loadMdpaWasm()?.WasmRemoveOrphanNodes;
  if (!Ctor) return removeOrphanNodesTs(model);
  return wasmOrFallback(
    () => removeOrphanNodesWithKernel(model, removeOrphanNodesKernel(Ctor)),
    () => removeOrphanNodesTs(model)
  );
}

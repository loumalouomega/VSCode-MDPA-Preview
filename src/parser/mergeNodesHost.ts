/**
 * Host-only dispatcher over `mergeNodes.ts`: coincident-node welding runs in
 * the Rust/WASM core when present (roadmap item 87 follow-up), with the pure
 * TypeScript implementation as oracle and fallback.
 */
import { MdpaModel } from "./types";
import { loadMdpaWasm, wasmOrFallback } from "./mdpaWasm";
import { mergeNodesKernel } from "./geomKernels";
import {
  mergeNodes as mergeNodesWithKernel,
  mergeNodesTs,
  type MergeNodesKernel,
  type MergeNodesResult,
} from "./mergeNodes";

export { mergeNodesTs, type MergeNodesKernel, type MergeNodesResult };

export function mergeNodes(model: MdpaModel, tolerance: number): MergeNodesResult {
  const Ctor = loadMdpaWasm()?.WasmMergeNodes;
  if (!Ctor) return mergeNodesTs(model, tolerance);
  return wasmOrFallback(
    () => mergeNodesWithKernel(model, tolerance, mergeNodesKernel(Ctor)),
    () => mergeNodesTs(model, tolerance)
  );
}

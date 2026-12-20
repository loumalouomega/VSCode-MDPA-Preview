/**
 * Host-only dispatcher over `mergeMesh.ts`: the no-weld multi-mesh offsetting,
 * array concatenation, property remapping, field merging, SubModelPart part
 * offsetting and bounds pass run in the Rust/WASM core when present (roadmap
 * item 87 follow-up), with the pure TypeScript implementation as oracle and
 * fallback. The optional weld pass still runs through `mergeNodesHost`.
 */
import { MdpaModel } from "./types";
import { loadMdpaWasm, wasmOrFallback } from "./mdpaWasm";
import { mergeMeshKernel } from "./geomKernels";
import {
  mergeManyModels as mergeManyModelsWithKernel,
  mergeManyModelsTs,
  mergeModels as mergeModelsWithKernel,
  mergeModelsTs,
  type MergeMeshKernel,
  type MergeMeshParams,
  type MergeSource,
  type MergeManyResult,
  type MergeMeshResult,
} from "./mergeMesh";

export {
  mergeManyModelsTs,
  mergeModelsTs,
  type MergeMeshKernel,
  type MergeMeshParams,
  type MergeSource,
  type MergeManyResult,
  type MergeMeshResult,
};

export function mergeManyModels(
  base: MdpaModel,
  sources: MergeSource[],
  params: MergeMeshParams = {}
): MergeManyResult {
  const Ctor = loadMdpaWasm()?.WasmMergeMesh;
  if (!Ctor) return mergeManyModelsTs(base, sources, params);
  return wasmOrFallback(
    () =>
      mergeManyModelsWithKernel(
        base,
        sources,
        params,
        mergeMeshKernel(Ctor)
      ),
    () => mergeManyModelsTs(base, sources, params)
  );
}

export function mergeModels(
  base: MdpaModel,
  other: MdpaModel,
  params: MergeMeshParams = {}
): MergeMeshResult {
  const Ctor = loadMdpaWasm()?.WasmMergeMesh;
  if (!Ctor) return mergeModelsTs(base, other, params);
  return wasmOrFallback(
    () => mergeModelsWithKernel(base, other, params, mergeMeshKernel(Ctor)),
    () => mergeModelsTs(base, other, params)
  );
}

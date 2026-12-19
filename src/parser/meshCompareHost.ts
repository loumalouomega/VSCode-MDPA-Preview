/**
 * Host-only dispatcher over `meshCompare.ts`: compares mesh structure
 * (nodes/entities/blocks/SubModelParts) in the Rust/WASM core when present
 * (roadmap item 87 follow-up), with the pure TypeScript implementation as
 * oracle and fallback.
 */
import { MdpaModel } from "./types";
import { loadMdpaWasm, wasmOrFallback } from "./mdpaWasm";
import { meshCompareKernel } from "./geomKernels";
import {
  compareMeshes as compareMeshesWithKernel,
  compareMeshesTs,
  type CompareOptions,
  type MeshComparison,
  type MeshStructuralResult,
} from "./meshCompare";

export { compareMeshesTs, type CompareOptions, type MeshComparison, type MeshStructuralResult };

export function compareMeshes(a: MdpaModel, b: MdpaModel, opts: CompareOptions = {}): MeshComparison {
  const wasm = loadMdpaWasm();
  const Ctor = wasm?.WasmMeshCompare;
  const FieldCtor = wasm?.WasmCompareField;
  if (!Ctor || !FieldCtor) return compareMeshesTs(a, b, opts);
  return wasmOrFallback(
    () => compareMeshesWithKernel(a, b, opts, meshCompareKernel(Ctor, FieldCtor)),
    () => compareMeshesTs(a, b, opts)
  );
}

/**
 * Host-only dispatcher over `meshCompare.ts`: structural mesh comparison,
 * spatial Nodal field sampling and spatial field comparison run in the
 * Rust/WASM core when present (roadmap item 87 follow-up), with the pure
 * TypeScript implementation as oracle and fallback.
 */
import { MdpaModel, FieldData } from "./types";
import { isWasmFault, loadMdpaWasm, retireMdpaWasm, wasmOrFallback } from "./mdpaWasm";
import { meshCompareKernel, nodalSampleKernel } from "./geomKernels";
import {
  compareMeshes as compareMeshesWithKernel,
  compareMeshesTs,
  compareFieldModel as compareFieldModelWithKernel,
  sampleNodalFieldAtTs,
  sampleNodalFieldAtWithKernel,
  type CompareOptions,
  type CompareFieldParams,
  type CompareFieldResult,
  type MeshComparison,
  type MeshStructuralResult,
  type SampleNodalFieldKernel,
  type SampleNodalFieldOutput,
} from "./meshCompare";

export {
  compareMeshesTs,
  sampleNodalFieldAtTs,
  type CompareOptions,
  type CompareFieldParams,
  type CompareFieldResult,
  type MeshComparison,
  type MeshStructuralResult,
  type SampleNodalFieldKernel,
  type SampleNodalFieldOutput,
};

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

export async function sampleNodalFieldAt(
  source: MdpaModel,
  field: FieldData,
  points: Float64Array
): Promise<SampleNodalFieldOutput> {
  const Ctor = loadMdpaWasm()?.WasmNodalFieldSample;
  if (!Ctor) return sampleNodalFieldAtTs(source, field, points);
  try {
    return await sampleNodalFieldAtWithKernel(source, field, points, nodalSampleKernel(Ctor));
  } catch (err) {
    if (!isWasmFault(err)) throw err;
    retireMdpaWasm(err);
    return await sampleNodalFieldAtTs(source, field, points);
  }
}

export async function compareFieldModel(
  a: MdpaModel,
  b: MdpaModel,
  params: CompareFieldParams
): Promise<CompareFieldResult> {
  const Ctor = loadMdpaWasm()?.WasmNodalFieldSample;
  if (!Ctor) return compareFieldModelWithKernel(a, b, params);
  try {
    return await compareFieldModelWithKernel(a, b, params, nodalSampleKernel(Ctor));
  } catch (err) {
    if (!isWasmFault(err)) throw err;
    retireMdpaWasm(err);
    return await compareFieldModelWithKernel(a, b, params);
  }
}

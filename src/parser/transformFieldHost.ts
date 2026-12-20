/**
 * Host-only dispatcher over `transformField.ts`: the vector/tensor row loop,
 * cartesian/cylindrical frame bases, entity positions, tensor layout/shear
 * conversion and basis rotation run in the Rust/WASM core when present
 * (roadmap item 87 follow-up), with the pure TypeScript implementation as
 * oracle and fallback.
 */
import { MdpaModel } from "./types";
import { loadMdpaWasm, wasmOrFallback } from "./mdpaWasm";
import { transformFieldKernel } from "./geomKernels";
import {
  transformFieldModel as transformFieldModelWithKernel,
  transformFieldModelTs,
  validateCoordinateFrame,
  type CartesianFrame,
  type CylindricalUserFrame,
  type CoordinateFrame,
  type TransformFieldKernel,
  type TransformFieldParams,
  type TransformFieldResult,
} from "./transformField";

export { transformFieldModelTs, validateCoordinateFrame };
export type {
  CartesianFrame,
  CylindricalUserFrame,
  CoordinateFrame,
  TransformFieldKernel,
  TransformFieldParams,
  TransformFieldResult,
};

export function transformFieldModel(
  model: MdpaModel,
  params: TransformFieldParams
): { model: MdpaModel; result: TransformFieldResult } | { problem: string } {
  const Ctor = loadMdpaWasm()?.WasmTransformField;
  if (!Ctor) return transformFieldModelTs(model, params);
  return wasmOrFallback(
    () =>
      transformFieldModelWithKernel(
        model,
        params,
        transformFieldKernel(Ctor)
      ),
    () => transformFieldModelTs(model, params)
  );
}

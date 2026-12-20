/**
 * Host-only dispatcher over `fieldCalc.ts`: field expression evaluation and
 * nodal <-> elemental/conditional averaging run in the Rust/WASM core when
 * present (roadmap item 87 follow-up), with the pure TypeScript implementation
 * as oracle and fallback.
 */
import { MdpaModel } from "./types";
import { loadMdpaWasm, wasmOrFallback } from "./mdpaWasm";
import { averageFieldKernel, fieldCalcKernel } from "./geomKernels";
import {
  averageField as averageFieldWithKernel,
  averageFieldTs,
  fieldCalcModel as fieldCalcModelWithKernel,
  fieldCalcModelTs,
  type AverageFieldKernel,
  type AverageFieldKernelInput,
  type AverageFieldKernelOutput,
  type AverageFieldParams,
  type AverageFieldResult,
  type AverageDirection,
  type CellBlockKind,
  type FieldCalcKernel,
  type FieldCalcKernelInput,
  type FieldCalcKernelOutput,
  type FieldCalcParams,
  type FieldCalcResult,
} from "./fieldCalc";

export {
  averageFieldTs,
  fieldCalcModelTs,
  type AverageFieldKernel,
  type AverageFieldKernelInput,
  type AverageFieldKernelOutput,
  type AverageFieldParams,
  type AverageFieldResult,
  type AverageDirection,
  type CellBlockKind,
  type FieldCalcKernel,
  type FieldCalcKernelInput,
  type FieldCalcKernelOutput,
  type FieldCalcParams,
  type FieldCalcResult,
};

export function averageField(model: MdpaModel, params: AverageFieldParams): AverageFieldResult {
  const Ctor = loadMdpaWasm()?.WasmAverageField;
  if (!Ctor) return averageFieldTs(model, params);
  return wasmOrFallback(
    () => averageFieldWithKernel(model, params, averageFieldKernel(Ctor)),
    () => averageFieldTs(model, params)
  );
}

export function fieldCalcModel(model: MdpaModel, params: FieldCalcParams): FieldCalcResult {
  const Ctor = loadMdpaWasm()?.WasmFieldCalc;
  if (!Ctor) return fieldCalcModelTs(model, params);
  return wasmOrFallback(
    () => fieldCalcModelWithKernel(model, params, fieldCalcKernel(Ctor)),
    () => fieldCalcModelTs(model, params)
  );
}

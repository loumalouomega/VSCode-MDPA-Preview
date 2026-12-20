/**
 * Host-only dispatcher over `fieldCalc.ts`: nodal <-> elemental/conditional
 * field averaging runs in the Rust/WASM core when present (roadmap item 87
 * follow-up), with the pure TypeScript implementation as oracle and fallback.
 */
import { MdpaModel } from "./types";
import { loadMdpaWasm, wasmOrFallback } from "./mdpaWasm";
import { averageFieldKernel } from "./geomKernels";
import {
  averageField as averageFieldWithKernel,
  averageFieldTs,
  type AverageFieldKernel,
  type AverageFieldKernelInput,
  type AverageFieldKernelOutput,
  type AverageFieldParams,
  type AverageFieldResult,
  type AverageDirection,
  type CellBlockKind,
} from "./fieldCalc";

export {
  averageFieldTs,
  type AverageFieldKernel,
  type AverageFieldKernelInput,
  type AverageFieldKernelOutput,
  type AverageFieldParams,
  type AverageFieldResult,
  type AverageDirection,
  type CellBlockKind,
};

export function averageField(model: MdpaModel, params: AverageFieldParams): AverageFieldResult {
  const Ctor = loadMdpaWasm()?.WasmAverageField;
  if (!Ctor) return averageFieldTs(model, params);
  return wasmOrFallback(
    () => averageFieldWithKernel(model, params, averageFieldKernel(Ctor)),
    () => averageFieldTs(model, params)
  );
}

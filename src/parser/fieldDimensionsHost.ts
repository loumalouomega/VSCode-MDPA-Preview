/**
 * Host-only dispatcher over `fieldDimensions.ts`: kinematic-pressure to Pa
 * conversion (`convertFieldUnits`) runs in the Rust/WASM core when present
 * (roadmap item 87 follow-up), with the pure TypeScript implementation as
 * oracle/fallback.
 */
import { FieldData } from "./types";
import { loadMdpaWasm, wasmOrFallback } from "./mdpaWasm";
import { fieldConvertUnitsKernel } from "./geomKernels";
import {
  convertFieldUnits as convertFieldUnitsWithKernel,
  convertFieldUnitsTs,
  type ConvertFieldUnitsKernel,
  type ConvertFieldUnitsOutcome,
  type ConvertFieldUnitsParams,
} from "./fieldDimensions";

export { convertFieldUnitsTs };
export type {
  ConvertFieldUnitsKernel,
  ConvertFieldUnitsOutcome,
  ConvertFieldUnitsParams,
};

export function convertFieldUnits(
  fields: readonly FieldData[],
  params: ConvertFieldUnitsParams
): ConvertFieldUnitsOutcome {
  const Ctor = loadMdpaWasm()?.WasmFieldConvertUnits;
  if (!Ctor) return convertFieldUnitsTs(fields, params);
  return wasmOrFallback(
    () =>
      convertFieldUnitsWithKernel(
        fields,
        params,
        fieldConvertUnitsKernel(Ctor)
      ),
    () => convertFieldUnitsTs(fields, params)
  );
}

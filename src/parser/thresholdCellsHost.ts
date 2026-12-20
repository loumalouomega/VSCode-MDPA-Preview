/**
 * Host-only dispatcher over `thresholdCells.ts`: inclusive-window cell
 * selection runs in the Rust/WASM core when present (roadmap item 87
 * follow-up), with the pure TypeScript implementation as oracle/fallback.
 */
import { FieldData, MdpaModel } from "./types";
import type { FieldComponent } from "./fieldScalars";
import { loadMdpaWasm, wasmOrFallback } from "./mdpaWasm";
import { thresholdCellsKernel } from "./geomKernels";
import {
  thresholdCells as thresholdCellsWithKernel,
  thresholdCellsTs,
  type ThresholdCellsKernel,
  type ThresholdResult,
  type ThresholdRule,
} from "./thresholdCells";

export { thresholdCellsTs };
export type { ThresholdCellsKernel, ThresholdResult, ThresholdRule };

export function thresholdCells(
  model: MdpaModel,
  field: FieldData,
  component: FieldComponent,
  range: [number, number],
  rule: ThresholdRule = "all"
): ThresholdResult {
  const Ctor = loadMdpaWasm()?.WasmThresholdCells;
  if (!Ctor) return thresholdCellsTs(model, field, component, range, rule);
  return wasmOrFallback(
    () =>
      thresholdCellsWithKernel(
        model,
        field,
        component,
        range,
        rule,
        thresholdCellsKernel(Ctor)
      ),
    () => thresholdCellsTs(model, field, component, range, rule)
  );
}

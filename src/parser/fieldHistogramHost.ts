/**
 * Host-only dispatcher over `fieldHistogram.ts`: histogram range/bin counting
 * runs in the Rust/WASM core when present (roadmap item 87 follow-up), with the
 * pure TypeScript implementation as oracle/fallback. The webview's pure module
 * stays free of host-loader imports and routes through `webview/wasmCore.ts`.
 */
import { FieldData } from "./types";
import type { FieldComponent } from "./fieldScalars";
import { loadMdpaWasm, wasmOrFallback } from "./mdpaWasm";
import { fieldHistogramKernel } from "./geomKernels";
import {
  computeFieldHistogram as computeFieldHistogramWithKernel,
  computeFieldHistogramTs,
  outsideCounts,
  valueFraction,
  type FieldHistogram,
  type FieldHistogramKernel,
} from "./fieldHistogram";

export { computeFieldHistogramTs, outsideCounts, valueFraction };
export type { FieldComponent, FieldHistogram, FieldHistogramKernel };

export function computeFieldHistogram(
  field: FieldData,
  component: FieldComponent = "mag",
  bins = 40
): FieldHistogram {
  const Ctor = loadMdpaWasm()?.WasmFieldHistogram;
  if (!Ctor) return computeFieldHistogramTs(field, component, bins);
  return wasmOrFallback(
    () =>
      computeFieldHistogramWithKernel(
        field,
        component,
        bins,
        fieldHistogramKernel(Ctor)
      ),
    () => computeFieldHistogramTs(field, component, bins)
  );
}

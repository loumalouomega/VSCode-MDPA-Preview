/**
 * Host-only dispatcher over `partMeasures.ts`: runs the cell/part measurement
 * pass in the Rust/WASM core when present (roadmap item 87 follow-up), with
 * the pure TypeScript implementation as oracle and fallback.
 */
import { MdpaModel } from "./types";
import { loadMdpaWasm, wasmOrFallback } from "./mdpaWasm";
import { partMeasuresKernel } from "./geomKernels";
import {
  computePartMeasures as computePartMeasuresTs,
  type MeasureOptions,
  type PartMeasures,
} from "./partMeasures";

export { computePartMeasuresTs };

export function computePartMeasures(model: MdpaModel, options: MeasureOptions = {}): PartMeasures {
  const Ctor = loadMdpaWasm()?.WasmPartMeasures;
  if (!Ctor) return computePartMeasuresTs(model, options);
  return wasmOrFallback(
    () => computePartMeasuresTs(model, options, partMeasuresKernel(Ctor)),
    () => computePartMeasuresTs(model, options)
  );
}

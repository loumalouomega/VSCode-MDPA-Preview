/**
 * Host-only dispatcher over `selectCells.ts`'s `elementMeasures`: per-element
 * length/area/volume (and Pappus revolution measures) run in the Rust/WASM
 * core when present (roadmap item 87 follow-up), with the pure TypeScript
 * implementation as oracle and fallback.
 */
import { MdpaModel } from "./types";
import { loadMdpaWasm, wasmOrFallback } from "./mdpaWasm";
import { elementMeasuresKernel } from "./geomKernels";
import {
  elementMeasures as elementMeasuresWithKernel,
  elementMeasuresTs,
  type ElementMeasuresKernel,
  type ElementMeasuresResult,
} from "./selectCells";

export {
  elementMeasuresTs,
  type ElementMeasuresKernel,
  type ElementMeasuresResult,
};

export function elementMeasures(
  model: MdpaModel,
  revolveAbout?: "x" | "y"
): ElementMeasuresResult {
  const Ctor = loadMdpaWasm()?.WasmElementMeasures;
  if (!Ctor) return elementMeasuresTs(model, revolveAbout);
  return wasmOrFallback(
    () =>
      elementMeasuresWithKernel(
        model,
        revolveAbout,
        elementMeasuresKernel(Ctor)
      ),
    () => elementMeasuresTs(model, revolveAbout)
  );
}

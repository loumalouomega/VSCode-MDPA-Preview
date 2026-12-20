/**
 * Host-only dispatcher over `plot/region.ts`: samples regional plot
 * quantities using the Rust/WASM boundary/exterior quadrature kernels when
 * available (roadmap item 87 follow-up), with the TypeScript fallback.
 */
import { MdpaModel } from "../types";
import { loadMdpaWasm, wasmOrFallback } from "../mdpaWasm";
import { elementMeasuresKernel, flowQuadratureKernel } from "../geomKernels";
import { sampleRegion as sampleRegionTs, type RegionSample } from "./region";
import type { PlotRegionSource } from "./types";

export function sampleRegion(model: MdpaModel, spec: PlotRegionSource): RegionSample {
  const mod = loadMdpaWasm();
  const FlowCtor = mod?.WasmFlowBalance;
  const MeasureCtor = mod?.WasmElementMeasures;
  if (!FlowCtor && !MeasureCtor) return sampleRegionTs(model, spec);
  return wasmOrFallback(
    () =>
      sampleRegionTs(
        model,
        spec,
        FlowCtor ? flowQuadratureKernel(FlowCtor) : undefined,
        MeasureCtor ? elementMeasuresKernel(MeasureCtor) : undefined
      ),
    () => sampleRegionTs(model, spec)
  );
}

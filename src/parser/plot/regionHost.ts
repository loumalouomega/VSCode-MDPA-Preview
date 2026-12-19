/**
 * Host-only dispatcher over `plot/region.ts`: samples regional plot
 * quantities using the Rust/WASM boundary/exterior quadrature kernels when
 * available (roadmap item 87 follow-up), with the TypeScript fallback.
 */
import { MdpaModel } from "../types";
import { loadMdpaWasm, wasmOrFallback } from "../mdpaWasm";
import { flowQuadratureKernel } from "../geomKernels";
import { sampleRegion as sampleRegionTs, type RegionSample } from "./region";
import type { PlotRegionSource } from "./types";

export function sampleRegion(model: MdpaModel, spec: PlotRegionSource): RegionSample {
  const Ctor = loadMdpaWasm()?.WasmFlowBalance;
  if (!Ctor) return sampleRegionTs(model, spec);
  return wasmOrFallback(
    () => sampleRegionTs(model, spec, flowQuadratureKernel(Ctor)),
    () => sampleRegionTs(model, spec)
  );
}

/**
 * Host-only dispatcher over `flowBalance.ts`: runs boundary/exterior
 * quadrature and the flow-balance section kernel in the Rust/WASM core when
 * present (roadmap item 87 follow-up), with the pure TypeScript oracle and
 * fallback.
 */
import { MdpaModel } from "./types";
import { loadMdpaWasm, wasmOrFallback } from "./mdpaWasm";
import { flowBalanceKernel, flowQuadratureKernel } from "./geomKernels";
import type { SeriesStep } from "./fieldSeries";
import {
  boundaryQuadrature as boundaryQuadratureWithKernel,
  boundaryQuadratureTs,
  exteriorQuadrature as exteriorQuadratureWithKernel,
  exteriorQuadratureTs,
  flowBalance as flowBalanceWithKernel,
  flowBalanceTs,
  flowBalanceSeries as flowBalanceSeriesWithRunner,
  describeFlowBalance,
  FLOW_DEFAULT_VELOCITY,
  FLOW_DEFAULT_PRESSURE,
  type BoundaryQuadrature,
  type FlowBalance,
  type FlowBalanceCore,
  type FlowBalanceKernel,
  type FlowBalanceSectionCore,
  type FlowBalanceSpec,
  type FlowOrientation,
  type FlowQuadratureKernel,
  type FlowSeries,
  type FlowSeriesRow,
  type QuadratureSample,
  type ResolvedFlowBalanceInputs,
  type RevolveAxis,
} from "./flowBalance";
import type {
  FlowPressureConversion,
  FlowSection,
  FlowSectionSpec,
} from "./flowBalance";

export {
  boundaryQuadratureTs,
  exteriorQuadratureTs,
  flowBalanceTs,
  describeFlowBalance,
  FLOW_DEFAULT_VELOCITY,
  FLOW_DEFAULT_PRESSURE,
  type BoundaryQuadrature,
  type FlowBalance,
  type FlowBalanceCore,
  type FlowBalanceKernel,
  type FlowBalanceSectionCore,
  type FlowBalanceSpec,
  type FlowOrientation,
  type FlowPressureConversion,
  type FlowQuadratureKernel,
  type FlowSection,
  type FlowSectionSpec,
  type FlowSeries,
  type FlowSeriesRow,
  type QuadratureSample,
  type ResolvedFlowBalanceInputs,
  type RevolveAxis,
};

export function boundaryQuadrature(
  model: MdpaModel,
  partPath: string,
  orientation?: FlowOrientation,
  revolveAbout?: RevolveAxis
): BoundaryQuadrature {
  const Ctor = loadMdpaWasm()?.WasmFlowBalance;
  if (!Ctor) return boundaryQuadratureTs(model, partPath, orientation, revolveAbout);
  return wasmOrFallback(
    () =>
      boundaryQuadratureWithKernel(
        model,
        partPath,
        orientation,
        revolveAbout,
        flowQuadratureKernel(Ctor)
      ),
    () => boundaryQuadratureTs(model, partPath, orientation, revolveAbout)
  );
}

export function exteriorQuadrature(
  model: MdpaModel,
  partPath?: string,
  opts: { interface?: "exclude" | "region" } = {}
): BoundaryQuadrature {
  const Ctor = loadMdpaWasm()?.WasmFlowBalance;
  if (!Ctor) return exteriorQuadratureTs(model, partPath, opts);
  return wasmOrFallback(
    () => exteriorQuadratureWithKernel(model, partPath, opts, flowQuadratureKernel(Ctor)),
    () => exteriorQuadratureTs(model, partPath, opts)
  );
}

export function flowBalance(model: MdpaModel, spec: FlowBalanceSpec): FlowBalance {
  const Ctor = loadMdpaWasm()?.WasmFlowBalance;
  if (!Ctor) return flowBalanceTs(model, spec);
  return wasmOrFallback(
    () => flowBalanceWithKernel(model, spec, flowBalanceKernel(Ctor)),
    () => flowBalanceTs(model, spec)
  );
}

export async function flowBalanceSeries(
  steps: SeriesStep[],
  spec: FlowBalanceSpec,
  opts: { signal?: AbortSignal; onProgress?(done: number, total: number, label: string): void } = {}
): Promise<FlowSeries> {
  return flowBalanceSeriesWithRunner(steps, spec, opts, (model, s) => flowBalance(model, s));
}

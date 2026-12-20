/**
 * Host-only dispatcher over `fieldSeriesStats.ts`: per-entity temporal
 * statistics accumulation and finalisation run in the Rust/WASM core when
 * present (roadmap item 87 follow-up), with the pure TypeScript implementation
 * as oracle/fallback.
 */
import { isWasmFault, loadMdpaWasm, retireMdpaWasm } from "./mdpaWasm";
import { temporalStatsKernel } from "./geomKernels";
import {
  temporalStatisticsSeries as temporalStatisticsSeriesWithKernel,
  temporalStatisticsSeriesTs,
  type TemporalStatsArrays,
  type TemporalStatsKernel,
  type TemporalStatsResult,
  type TemporalStatsSession,
  type TemporalStatsSpec,
} from "./fieldSeriesStats";
import type { FieldComponent } from "./fieldScalars";
import type { SeriesStep } from "./fieldSeries";

export { temporalStatisticsSeriesTs };
export type {
  FieldComponent,
  TemporalStatsArrays,
  TemporalStatsKernel,
  TemporalStatsResult,
  TemporalStatsSession,
  TemporalStatsSpec,
};

export async function temporalStatisticsSeries(
  steps: SeriesStep[],
  spec: TemporalStatsSpec,
  opts: {
    signal?: AbortSignal;
    onProgress?(done: number, total: number, label: string): void;
  } = {}
): Promise<TemporalStatsResult> {
  const Ctor = loadMdpaWasm()?.WasmTemporalStats;
  if (!Ctor) return temporalStatisticsSeriesTs(steps, spec, opts);
  try {
    return await temporalStatisticsSeriesWithKernel(
      steps,
      spec,
      opts,
      temporalStatsKernel(Ctor)
    );
  } catch (err) {
    if (!isWasmFault(err)) throw err;
    retireMdpaWasm(err);
    return await temporalStatisticsSeriesTs(steps, spec, opts);
  }
}

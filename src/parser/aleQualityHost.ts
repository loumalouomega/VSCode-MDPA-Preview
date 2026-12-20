/**
 * Host-only dispatcher over `aleQuality.ts`: per-frame deformed element measure
 * and quality measurement plus reference comparison run in the Rust/WASM core
 * when present (roadmap item 87 follow-up), with the pure TypeScript
 * implementation as oracle/fallback.
 */
import { isWasmFault, loadMdpaWasm, retireMdpaWasm } from "./mdpaWasm";
import { aleQualityKernel } from "./geomKernels";
import {
  aleQualitySeries as aleQualitySeriesWithKernel,
  aleQualitySeriesTs,
  type AleMeasureOutcome,
  type AleQualityKernel,
  type AleQualitySession,
  type AleSeries,
} from "./aleQuality";
import type { SeriesStep } from "./fieldSeries";

export {
  ALE_DEFAULT_VARIABLE,
  aleQualitySeriesTs,
  compareToReference,
} from "./aleQuality";
export type { AleFrame, AleMeasureOutcome, AleQualityKernel, AleQualitySession, AleSeries } from "./aleQuality";

export async function aleQualitySeries(
  steps: SeriesStep[],
  opts: { variable?: string; signal?: AbortSignal; onProgress?(done: number, total: number, label: string): void } = {}
): Promise<AleSeries> {
  const Ctor = loadMdpaWasm()?.WasmAleQuality;
  if (!Ctor) return aleQualitySeriesTs(steps, opts);
  try {
    return await aleQualitySeriesWithKernel(
      steps,
      opts,
      aleQualityKernel(Ctor)
    );
  } catch (err) {
    if (!isWasmFault(err)) throw err;
    retireMdpaWasm(err);
    return await aleQualitySeriesTs(steps, opts);
  }
}

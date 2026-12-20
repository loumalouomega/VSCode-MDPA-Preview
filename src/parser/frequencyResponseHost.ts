/**
 * Host-only dispatcher over `frequencyResponse.ts`: per-frame peak complex
 * displacement/acceleration (and modal phase) evaluation runs in the
 * Rust/WASM core when present (roadmap item 87 follow-up), with the pure
 * TypeScript implementation as oracle/fallback.
 */
import { loadMdpaWasm, wasmOrFallback } from "./mdpaWasm";
import { frequencyResponseKernel } from "./geomKernels";
import {
  frequencyResponseTable as frequencyResponseTableWithKernel,
  frequencyResponseTableTs,
  type FrequencyFrame,
  type FrequencyPeakRow,
  type FrequencyRegionResult,
  type FrequencyResponseKernel,
  type FrequencyResponseOptions,
} from "./frequencyResponse";

export { frequencyResponseTableTs };
export type {
  FrequencyFrame,
  FrequencyPeakRow,
  FrequencyRegionResult,
  FrequencyResponseKernel,
  FrequencyResponseOptions,
};

export function frequencyResponseTable(
  frames: FrequencyFrame[],
  opts: FrequencyResponseOptions = {}
): FrequencyRegionResult[] {
  const Ctor = loadMdpaWasm()?.WasmFrequencyPeak;
  if (!Ctor) return frequencyResponseTableTs(frames, opts);
  return wasmOrFallback(
    () =>
      frequencyResponseTableWithKernel(
        frames,
        opts,
        frequencyResponseKernel(Ctor)
      ),
    () => frequencyResponseTableTs(frames, opts)
  );
}

/**
 * Host-only dispatcher over `predictedField.ts`: compares predicted and
 * reference fields in the Rust/WASM core when present (roadmap item 87
 * follow-up), with the pure TypeScript implementation as oracle and fallback.
 */
import { loadMdpaWasm, wasmOrFallback, isWasmFault, retireMdpaWasm } from "./mdpaWasm";
import { predictionCompareKernel } from "./geomKernels";
import {
  comparePredictionModels as comparePredictionModelsWithKernel,
  comparePredictionModelsTs,
  comparePredictedField as comparePredictedFieldTs,
  type ComparisonMetrics,
  type ModelMetadata,
  type PredictedComparison,
  type PredictionCompareKernel,
  type PredictionCompareKernelOutput,
  type PredictionCompareSample,
} from "./predictedField";

export {
  comparePredictionModelsTs,
  comparePredictedFieldTs,
  type ComparisonMetrics,
  type ModelMetadata,
  type PredictedComparison,
  type PredictionCompareKernel,
  type PredictionCompareKernelOutput,
  type PredictionCompareSample,
};

export function comparePredictionModels(
  reference: Parameters<typeof comparePredictionModelsTs>[0],
  predicted: Parameters<typeof comparePredictionModelsTs>[1],
  spec: Parameters<typeof comparePredictionModelsTs>[2]
): PredictedComparison {
  const Ctor = loadMdpaWasm()?.WasmPredictionCompare;
  if (!Ctor) return comparePredictionModelsTs(reference, predicted, spec);
  return wasmOrFallback(
    () => comparePredictionModelsWithKernel(reference, predicted, spec, predictionCompareKernel(Ctor)),
    () => comparePredictionModelsTs(reference, predicted, spec)
  );
}

export async function comparePredictedField(
  args: Parameters<typeof comparePredictedFieldTs>[0],
  execution: Parameters<typeof comparePredictedFieldTs>[1] = {}
): Promise<PredictedComparison> {
  const Ctor = loadMdpaWasm()?.WasmPredictionCompare;
  if (!Ctor) return comparePredictedFieldTs(args, execution);
  try {
    return await comparePredictedFieldTs(args, { ...execution, kernel: predictionCompareKernel(Ctor) });
  } catch (err) {
    if (!isWasmFault(err)) throw err;
    retireMdpaWasm(err);
    return await comparePredictedFieldTs(args, { signal: execution.signal });
  }
}

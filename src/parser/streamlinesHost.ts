/**
 * Host-only dispatcher over `streamlines.ts`: traces steady streamlines in the
 * Rust/WASM core when present (roadmap item 87 follow-up), with the pure
 * TypeScript implementation as oracle and fallback.
 */
import { MdpaModel } from "./types";
import { isWasmFault, loadMdpaWasm, retireMdpaWasm } from "./mdpaWasm";
import { streamlineKernel } from "./geomKernels";
import { stressFieldNames, traceStressLines } from "./stressLines";
import {
  traceStreamlinesTs,
  traceStreamlinesWithKernel,
  describeStreamlines,
  streamlinePolylines,
  streamlinesToModel,
  resolveSeeds,
  requireVelocityField,
  velocityFieldNames,
  STREAM_TERMINATION,
  STREAM_TERMINATION_LABELS,
  STREAM_DEFAULT_MAX_STEPS,
  STREAM_MAX_STEPS_LIMIT,
  STREAM_DEFAULT_MAX_SEEDS,
  STREAM_MAX_SEEDS_LIMIT,
  STREAM_MAX_POINTS,
  STREAM_DEFAULT_STEP_FRACTION,
  STREAM_DEFAULT_MIN_SPEED,
  type StreamTermination,
  type StreamSeeds,
  type Streamline,
  type StreamlineKernel,
  type StreamlineKernelField,
  type StreamlineKernelInput,
  type StreamlineKernelResult,
  type StreamlineOptions,
  type StreamlineParams,
  type StreamlineResult,
  type StreamlineTracer,
  type StressLineFamily,
  type RejectedSeed,
} from "./streamlines";

export {
  stressFieldNames,
  traceStreamlinesTs,
  describeStreamlines,
  streamlinePolylines,
  streamlinesToModel,
  resolveSeeds,
  requireVelocityField,
  velocityFieldNames,
  STREAM_TERMINATION,
  STREAM_TERMINATION_LABELS,
  STREAM_DEFAULT_MAX_STEPS,
  STREAM_MAX_STEPS_LIMIT,
  STREAM_DEFAULT_MAX_SEEDS,
  STREAM_MAX_SEEDS_LIMIT,
  STREAM_MAX_POINTS,
  STREAM_DEFAULT_STEP_FRACTION,
  STREAM_DEFAULT_MIN_SPEED,
};
export type {
  StreamTermination,
  StreamSeeds,
  Streamline,
  StreamlineKernel,
  StreamlineKernelField,
  StreamlineKernelInput,
  StreamlineKernelResult,
  StreamlineOptions,
  StreamlineParams,
  StreamlineResult,
  StreamlineTracer,
  StressLineFamily,
  RejectedSeed,
};

/** Runs a trace with the given kernel; may spread the seeds over threads. */
export type StreamlineRunner = (
  model: MdpaModel,
  params: StreamlineParams,
  opts: StreamlineOptions,
  kernel: StreamlineKernel
) => Promise<StreamlineResult>;

let runner: StreamlineRunner = traceStreamlinesWithKernel;

/** Installs the threaded runner (src/streamlinePool.ts); plain Node and tests keep the single-threaded default. */
export function configureStreamlineRunner(next: StreamlineRunner): void {
  runner = next;
}

export async function traceStreamlines(
  model: MdpaModel,
  params: StreamlineParams,
  opts: StreamlineOptions = {}
): Promise<StreamlineResult> {
  if (params.stress) return traceStressLines(model, params, opts);
  const Ctor = loadMdpaWasm()?.WasmStreamlineTracer;
  if (!Ctor) return traceStreamlinesTs(model, params, opts);
  try {
    return await runner(model, params, opts, streamlineKernel(Ctor));
  } catch (err) {
    if (!isWasmFault(err)) throw err;
    retireMdpaWasm(err);
    return await traceStreamlinesTs(model, params, opts);
  }
}

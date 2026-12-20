/**
 * Host-only dispatcher over `particleTrace.ts`: transient pathline/streakline
 * tracing runs in the Rust/WASM core when present (roadmap item 87 follow-up),
 * with the pure TypeScript implementation as oracle and fallback.
 */
import { isWasmFault, loadMdpaWasm, retireMdpaWasm } from "./mdpaWasm";
import { particleTraceKernel } from "./geomKernels";
import {
  traceParticlesTs,
  traceParticlesWithKernel,
  pathlinesToModel,
  type ParticleFrameProvider,
  type ParticleTraceKernel,
  type ParticleTraceLine,
  type ParticleTraceMode,
  type ParticleTraceOptions,
  type ParticleTraceParams,
  type ParticleTraceResult,
  type ParticleTraceSession,
} from "./particleTrace";

export {
  traceParticlesTs,
  traceParticlesWithKernel,
  pathlinesToModel,
};
export type {
  ParticleFrameProvider,
  ParticleTraceKernel,
  ParticleTraceLine,
  ParticleTraceMode,
  ParticleTraceOptions,
  ParticleTraceParams,
  ParticleTraceResult,
  ParticleTraceSession,
};

export async function traceParticles(
  provider: ParticleFrameProvider,
  params: ParticleTraceParams,
  opts: ParticleTraceOptions = {}
): Promise<ParticleTraceResult> {
  const Ctor = loadMdpaWasm()?.WasmParticleTracer;
  if (!Ctor) return traceParticlesTs(provider, params, opts);
  try {
    return await traceParticlesWithKernel(provider, params, opts, particleTraceKernel(Ctor));
  } catch (err) {
    if (!isWasmFault(err)) throw err;
    retireMdpaWasm(err);
    return await traceParticlesTs(provider, params, opts);
  }
}

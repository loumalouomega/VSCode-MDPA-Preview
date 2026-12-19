/**
 * Node-side series adapter for transient particle tracing (`traceParticles`):
 * discovers the frames of a file/series with `discoverSeriesSteps`, derives
 * strictly increasing frame times (using `step.time` when available, else
 * `frameIndex`), and loads frames on demand with a small bounded LRU cache of
 * at most two adjacent frames.
 */

import { discoverSeriesSteps } from "./fieldSeriesScan";
import {
  ParticleFrameProvider,
  ParticleTraceOptions,
  ParticleTraceParams,
  ParticleTraceResult,
  traceParticles,
} from "./particleTraceHost";
import type { MdpaModel } from "./types";

export async function traceParticlesFromPath(
  fsPath: string,
  params: ParticleTraceParams,
  opts: ParticleTraceOptions = {}
): Promise<ParticleTraceResult> {
  const { steps } = await discoverSeriesSteps(fsPath, opts.signal);
  if (steps.length < 2) {
    throw new Error("Pathlines and streaklines require a time series with at least 2 frames.");
  }

  // Derive strictly increasing physical times: use numeric label when available and
  // strictly increasing, otherwise fall back to 0..steps.length - 1.
  let times = steps.map((s, i) => {
    const t = s.label.trim() !== "" ? Number(s.label) : NaN;
    return Number.isFinite(t) ? t : i;
  });
  let strictlyIncreasing = true;
  for (let i = 1; i < times.length; i++) {
    if (!(times[i] > times[i - 1])) {
      strictlyIncreasing = false;
      break;
    }
  }
  if (!strictlyIncreasing) {
    times = steps.map((_, i) => i);
  }

  // Bounded 2-frame cache so a long series never holds all frames in memory.
  const cache = new Map<number, MdpaModel>();
  const provider: ParticleFrameProvider = {
    times,
    loadFrame: async (index: number, signal?: AbortSignal): Promise<MdpaModel> => {
      const hit = cache.get(index);
      if (hit) return hit;
      const model = await steps[index].load(signal);
      if (cache.size >= 2) {
        const oldest = cache.keys().next().value;
        if (oldest !== undefined) cache.delete(oldest);
      }
      cache.set(index, model);
      return model;
    },
  };

  return traceParticles(provider, params, opts);
}

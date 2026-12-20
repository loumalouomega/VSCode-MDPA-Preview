/**
 * Host-only dispatcher over `beamElements.ts`: beam/line section statistics
 * and default display radius run in the Rust/WASM core when present (roadmap
 * item 87 follow-up), with the pure TypeScript implementation as
 * oracle/fallback.
 */
import { MdpaModel } from "./types";
import { loadMdpaWasm, wasmOrFallback } from "./mdpaWasm";
import { beamSegmentsKernel, beamStatsKernel, defaultBeamRadiusKernel } from "./geomKernels";
import {
  beamStats as beamStatsWithKernel,
  beamStatsTs,
  defaultBeamRadius as defaultBeamRadiusWithKernel,
  defaultBeamRadiusTs,
  buildBeamSegments as buildBeamSegmentsWithKernel,
  buildBeamSegmentsTs,
  type BeamSegments,
  type BeamSegmentsKernel,
  type BeamSegmentOptions,
  type BeamStats,
  type BeamStatsKernel,
  type DefaultBeamRadiusKernel,
} from "./beamElements";

export { beamStatsTs, buildBeamSegmentsTs, defaultBeamRadiusTs };
export type {
  BeamSegments,
  BeamSegmentsKernel,
  BeamSegmentOptions,
  BeamStats,
  BeamStatsKernel,
  DefaultBeamRadiusKernel,
};

export function beamStats(model: MdpaModel): BeamStats {
  const Ctor = loadMdpaWasm()?.WasmBeamStats;
  if (!Ctor) return beamStatsTs(model);
  return wasmOrFallback(
    () => beamStatsWithKernel(model, beamStatsKernel(Ctor)),
    () => beamStatsTs(model)
  );
}

export function defaultBeamRadius(model: MdpaModel): number {
  const Ctor = loadMdpaWasm()?.WasmDefaultBeamRadius;
  if (!Ctor) return defaultBeamRadiusTs(model);
  return wasmOrFallback(
    () => defaultBeamRadiusWithKernel(model, defaultBeamRadiusKernel(Ctor)),
    () => defaultBeamRadiusTs(model)
  );
}

export function buildBeamSegments(
  model: MdpaModel,
  opts: BeamSegmentOptions
): BeamSegments {
  if (opts.coordOf) return buildBeamSegmentsTs(model, opts);
  const Ctor = loadMdpaWasm()?.WasmBeamSegments;
  if (!Ctor) return buildBeamSegmentsTs(model, opts);
  return wasmOrFallback(
    () => buildBeamSegmentsWithKernel(model, opts, beamSegmentsKernel(Ctor)),
    () => buildBeamSegmentsTs(model, opts)
  );
}

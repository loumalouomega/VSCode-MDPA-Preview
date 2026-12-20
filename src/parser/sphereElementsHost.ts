/**
 * Host-only dispatcher over `sphereElements.ts`: particle block counts and
 * RADIUS coverage/range run in the Rust/WASM core when present (roadmap item
 * 87 follow-up), with the pure TypeScript implementation as oracle/fallback.
 */
import { MdpaModel } from "./types";
import { loadMdpaWasm, wasmOrFallback } from "./mdpaWasm";
import { defaultSphereRadiusKernel, sphereStatsKernel } from "./geomKernels";
import {
  defaultSphereRadius as defaultSphereRadiusWithKernel,
  defaultSphereRadiusTs,
  sphereStats as sphereStatsWithKernel,
  sphereStatsTs,
  type DefaultSphereRadiusKernel,
  type SphereStats,
  type SphereStatsKernel,
} from "./sphereElements";

export { defaultSphereRadiusTs, sphereStatsTs };
export type { DefaultSphereRadiusKernel, SphereStats, SphereStatsKernel };

export function sphereStats(model: MdpaModel): SphereStats {
  const Ctor = loadMdpaWasm()?.WasmSphereStats;
  if (!Ctor) return sphereStatsTs(model);
  return wasmOrFallback(
    () => sphereStatsWithKernel(model, sphereStatsKernel(Ctor)),
    () => sphereStatsTs(model)
  );
}

export function defaultSphereRadius(model: MdpaModel): number {
  const Ctor = loadMdpaWasm()?.WasmDefaultSphereRadius;
  if (!Ctor) return defaultSphereRadiusTs(model);
  return wasmOrFallback(
    () =>
      defaultSphereRadiusWithKernel(
        model,
        defaultSphereRadiusKernel(Ctor)
      ),
    () => defaultSphereRadiusTs(model)
  );
}

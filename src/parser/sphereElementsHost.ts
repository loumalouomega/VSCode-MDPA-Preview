/**
 * Host-only dispatcher over `sphereElements.ts`: particle block counts and
 * RADIUS coverage/range run in the Rust/WASM core when present (roadmap item
 * 87 follow-up), with the pure TypeScript implementation as oracle/fallback.
 */
import { MdpaModel } from "./types";
import { loadMdpaWasm, wasmOrFallback } from "./mdpaWasm";
import { sphereStatsKernel } from "./geomKernels";
import {
  sphereStats as sphereStatsWithKernel,
  sphereStatsTs,
  type SphereStats,
  type SphereStatsKernel,
} from "./sphereElements";

export { sphereStatsTs };
export type { SphereStats, SphereStatsKernel };

export function sphereStats(model: MdpaModel): SphereStats {
  const Ctor = loadMdpaWasm()?.WasmSphereStats;
  if (!Ctor) return sphereStatsTs(model);
  return wasmOrFallback(
    () => sphereStatsWithKernel(model, sphereStatsKernel(Ctor)),
    () => sphereStatsTs(model)
  );
}

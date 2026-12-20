/**
 * Host-only dispatcher over `shellSlab.ts`: shell slab prism generation runs
 * in the Rust/WASM core when present (roadmap item 87 follow-up), with the
 * pure TypeScript implementation as oracle/fallback.
 */
import { loadMdpaWasm, wasmOrFallback } from "../mdpaWasm";
import { shellSlabKernel } from "../geomKernels";
import {
  buildShellSlab as buildShellSlabWithKernel,
  buildShellSlabTs,
  type CoordOf,
  type SlabOptions,
  type ShellSlabKernel,
} from "./shellSlab";
import type { ShellCell } from "./sections";
import type { DisplayGeometry } from "./types";

export { buildShellSlabTs };
export type { CoordOf, SlabOptions, ShellSlabKernel };

export function buildShellSlab(
  cells: readonly ShellCell[],
  fallbackCoordOf: CoordOf,
  opts: SlabOptions = {}
): { geometry: DisplayGeometry; skipped: number } {
  const Ctor = loadMdpaWasm()?.WasmShellSlab;
  if (!Ctor) return buildShellSlabTs(cells, fallbackCoordOf, opts);
  return wasmOrFallback(
    () =>
      buildShellSlabWithKernel(
        cells,
        fallbackCoordOf,
        opts,
        shellSlabKernel(Ctor)
      ),
    () => buildShellSlabTs(cells, fallbackCoordOf, opts)
  );
}

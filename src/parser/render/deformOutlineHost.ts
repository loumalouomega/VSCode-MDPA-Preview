/**
 * Host-only dispatcher over `deformOutline.ts`: undeformed outline extraction
 * runs in the Rust/WASM core when present (roadmap item 87 follow-up), with
 * the pure TypeScript implementation as oracle/fallback.
 */
import { loadMdpaWasm, wasmOrFallback } from "../mdpaWasm";
import { deformOutlineKernel } from "../geomKernels";
import {
  deformOutlineLines as deformOutlineLinesWithKernel,
  deformOutlineLinesTs,
  type DeformOutline,
  type DeformOutlineKernel,
  type DeformOutlineOptions,
} from "./deformOutline";
import type { Cell, PreparedNodes } from "./displayGeometry";

export { deformOutlineLinesTs };
export type { DeformOutline, DeformOutlineKernel, DeformOutlineOptions };

export function deformOutlineLines(
  cells: readonly Cell[],
  prep: PreparedNodes,
  opts: DeformOutlineOptions = {}
): DeformOutline {
  const Ctor = loadMdpaWasm()?.WasmDeformOutline;
  if (!Ctor) return deformOutlineLinesTs(cells, prep, opts);
  return wasmOrFallback(
    () =>
      deformOutlineLinesWithKernel(
        cells,
        prep,
        opts,
        deformOutlineKernel(Ctor)
      ),
    () => deformOutlineLinesTs(cells, prep, opts)
  );
}

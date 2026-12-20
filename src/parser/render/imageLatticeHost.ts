/**
 * Host-only dispatcher over `imageLattice.ts`: dense regular-lattice detection
 * runs in the Rust/WASM core when present (roadmap item 87 follow-up), with
 * the pure TypeScript implementation as oracle/fallback.
 */
import type { MdpaModel } from "../types";
import { loadMdpaWasm, wasmOrFallback } from "../mdpaWasm";
import { detectLatticeKernel } from "../geomKernels";
import {
  detectLattice as detectLatticeWithKernel,
  detectLatticeTs,
  type DetectLatticeKernel,
  type Lattice,
} from "./imageLattice";

export { detectLatticeTs };
export type { DetectLatticeKernel, Lattice };

export function detectLattice(
  model: MdpaModel,
  maxPoints = 64_000_000
): Lattice | undefined {
  const Ctor = loadMdpaWasm()?.WasmDetectLattice;
  if (!Ctor) return detectLatticeTs(model, maxPoints);
  return wasmOrFallback(
    () => detectLatticeWithKernel(model, maxPoints, detectLatticeKernel(Ctor)),
    () => detectLatticeTs(model, maxPoints)
  );
}

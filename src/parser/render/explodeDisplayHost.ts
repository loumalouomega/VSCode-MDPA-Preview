/**
 * Host-only dispatcher over `explodeDisplay.ts`: exploded-view expansion runs
 * in the Rust/WASM core when present (roadmap item 87 follow-up), with the
 * pure TypeScript implementation as oracle/fallback.
 */
import { loadMdpaWasm, wasmOrFallback } from "../mdpaWasm";
import { explodeKernel } from "../geomKernels";
import {
  explodeExpand as explodeExpandWithKernel,
  explodeExpandTs,
  type ExplodeKernel,
  type ExplodeResult,
  type ExplodeSpec,
} from "./explodeDisplay";
import type { MdpaModel } from "../types";

export { explodeExpandTs };
export type { ExplodeKernel, ExplodeResult, ExplodeSpec };

export function explodeExpand(model: MdpaModel, spec: ExplodeSpec): ExplodeResult {
  const Ctor = loadMdpaWasm()?.WasmExplode;
  if (!Ctor) return explodeExpandTs(model, spec);
  return wasmOrFallback(
    () => explodeExpandWithKernel(model, spec, explodeKernel(Ctor)),
    () => explodeExpandTs(model, spec)
  );
}

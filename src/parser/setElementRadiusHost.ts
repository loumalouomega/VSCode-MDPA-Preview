/**
 * Host-only dispatcher over `setElementRadius.ts`: sphere-element RADIUS
 * creation/rescaling runs in the Rust/WASM core when present (roadmap item 87
 * follow-up), with the pure TypeScript implementation as oracle/fallback.
 */
import { FieldData, MdpaModel } from "./types";
import { loadMdpaWasm, wasmOrFallback } from "./mdpaWasm";
import { setElementRadiusKernel } from "./geomKernels";
import {
  setElementRadius as setElementRadiusWithKernel,
  setElementRadiusTs,
  type RadiusMode,
  type SetElementRadiusKernel,
  type SetElementRadiusResult,
} from "./setElementRadius";

export { setElementRadiusTs };
export type { RadiusMode, SetElementRadiusKernel, SetElementRadiusResult };

export function setElementRadius(
  model: MdpaModel,
  value: number,
  mode: RadiusMode,
  target?: string
): SetElementRadiusResult {
  const Ctor = loadMdpaWasm()?.WasmSetElementRadius;
  if (!Ctor) return setElementRadiusTs(model, value, mode, target);
  return wasmOrFallback(
    () =>
      setElementRadiusWithKernel(
        model,
        value,
        mode,
        target,
        setElementRadiusKernel(Ctor)
      ),
    () => setElementRadiusTs(model, value, mode, target)
  );
}

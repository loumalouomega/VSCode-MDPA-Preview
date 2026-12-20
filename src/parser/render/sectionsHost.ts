/**
 * Host-only dispatcher over `sections.ts`: beam drawing profiles and local
 * beam axes run in the Rust/WASM core when present (roadmap item 87
 * follow-up), with the pure TypeScript implementation as oracle/fallback.
 * Custom `coordOf` callbacks (deformed-warp geometry) stay on the TS path.
 */
import { loadMdpaWasm, wasmOrFallback } from "../mdpaWasm";
import { beamDrawingKernel, beamLocalAxesKernel } from "../geomKernels";
import {
  beamLocalAxes as beamLocalAxesWithKernel,
  beamLocalAxesTs,
  buildBeamDrawing as buildBeamDrawingWithKernel,
  buildBeamDrawingTs,
  type BeamAxesOptions,
  type BeamDrawing,
  type BeamDrawingKernel,
  type BeamDrawingOptions,
  type BeamLocalAxesKernel,
  type BeamLocalAxesResult,
  type BeamProfile,
} from "./sections";
import type { MdpaModel } from "../types";

export { beamLocalAxesTs, buildBeamDrawingTs };
export type {
  BeamAxesOptions,
  BeamDrawing,
  BeamDrawingKernel,
  BeamDrawingOptions,
  BeamLocalAxesKernel,
  BeamLocalAxesResult,
  BeamProfile,
};

export function buildBeamDrawing(
  model: MdpaModel,
  opts: BeamDrawingOptions = {}
): BeamDrawing {
  if (opts.coordOf) return buildBeamDrawingTs(model, opts);
  const Ctor = loadMdpaWasm()?.WasmBeamDrawing;
  if (!Ctor) return buildBeamDrawingTs(model, opts);
  return wasmOrFallback(
    () => buildBeamDrawingWithKernel(model, opts, beamDrawingKernel(Ctor)),
    () => buildBeamDrawingTs(model, opts)
  );
}

export function beamLocalAxes(
  model: MdpaModel,
  opts: BeamAxesOptions = {}
): BeamLocalAxesResult {
  if (opts.coordOf) return beamLocalAxesTs(model, opts);
  const Ctor = loadMdpaWasm()?.WasmBeamLocalAxes;
  if (!Ctor) return beamLocalAxesTs(model, opts);
  return wasmOrFallback(
    () => beamLocalAxesWithKernel(model, opts, beamLocalAxesKernel(Ctor)),
    () => beamLocalAxesTs(model, opts)
  );
}

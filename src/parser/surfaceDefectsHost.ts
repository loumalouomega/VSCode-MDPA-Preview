/**
 * Host-only `surfaceDefects`: the edge/face walk runs in the Rust/WASM crate
 * when it is built (roadmap item 87, Phase 3d). `surfaceDefects.ts` stays the
 * pure TypeScript walk (oracle and fallback) because the webview bundles it.
 */

import { MdpaModel } from "./types";
import { loadMdpaWasm, wasmOrFallback } from "./mdpaWasm";
import { SurfaceDefects, surfaceDefects as surfaceDefectsTs } from "./surfaceDefects";
import { surfaceDefectsWith } from "./geomKernels";

export type { SurfaceDefects };
export { surfaceDefectsSummary } from "./surfaceDefects";

export function surfaceDefects(model: MdpaModel): SurfaceDefects {
  const Walker = loadMdpaWasm()?.WasmSurfaceDefects;
  if (!Walker) return surfaceDefectsTs(model);
  return wasmOrFallback(() => surfaceDefectsWith(Walker, model), () => surfaceDefectsTs(model));
}

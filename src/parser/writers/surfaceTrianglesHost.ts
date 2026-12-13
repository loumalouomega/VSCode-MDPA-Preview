/**
 * Host-only `surfaceTriangles`: the boundary walk runs in the Rust/WASM crate
 * when it is built (roadmap item 87, Phase 3d). `writerCommon.ts` keeps the
 * TypeScript walk (`surfaceTrianglesTs`, the oracle and the fallback) because
 * the webview bundles that file and cannot load the Node-targeted wasm.
 */

import { MdpaDiagnostic, MdpaModel } from "../types";
import { freeQuietly, loadMdpaWasm, wasmOrFallback } from "../mdpaWasm";
import { cellCategory, cornerCount, surfaceTrianglesTs, volumeFaces } from "./writerCommon";

export function surfaceTriangles(
  model: MdpaModel,
  diagnostics: MdpaDiagnostic[],
  opts: { volumeOnly?: boolean } = {}
): number[] {
  const Walker = loadMdpaWasm()?.WasmSurfaceTris;
  if (!Walker) return surfaceTrianglesTs(model, diagnostics, opts);
  return wasmOrFallback(
    () => {
      const walker = new Walker(model.nodeIds.subarray(0, model.nodeCount));
      try {
        for (const block of model.blocks) {
          const type = block.vtkCellType;
          const cat = cellCategory(type);
          if (cat !== "surface" && cat !== "volume") continue;
          const corners = Math.min(cornerCount(type) || block.stride, block.stride);
          const faces = cat === "volume" ? Int32Array.from((volumeFaces(type) ?? []).flatMap((f) => [f.length, ...f])) : new Int32Array(0);
          walker.addBlock(cat === "volume", corners, faces, block.stride, block.connectivity, block.count);
        }
        const tris = Array.from(walker.finish(!!opts.volumeOnly));
        if (tris.length === 0 && model.blocks.length > 0) {
          diagnostics.push({ line: 0, message: "No surface facets could be extracted for this format." });
        }
        return tris;
      } finally {
        freeQuietly(walker);
      }
    },
    () => surfaceTrianglesTs(model, diagnostics, opts)
  );
}

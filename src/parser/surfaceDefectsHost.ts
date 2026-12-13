/**
 * Host-only `surfaceDefects`: the edge/face walk runs in the Rust/WASM crate
 * when it is built (roadmap item 87, Phase 3d). `surfaceDefects.ts` stays the
 * pure TypeScript walk (oracle and fallback) because the webview bundles it.
 */

import { EntityKind, MdpaModel } from "./types";
import { freeQuietly, loadMdpaWasm, wasmOrFallback } from "./mdpaWasm";
import { SurfaceDefects, surfaceDefects as surfaceDefectsTs } from "./surfaceDefects";
import { cellCategory, cornerCount } from "./writers/writerCommon";

export type { SurfaceDefects };
export { surfaceDefectsSummary } from "./surfaceDefects";

export function surfaceDefects(model: MdpaModel): SurfaceDefects {
  const Walker = loadMdpaWasm()?.WasmSurfaceDefects;
  if (!Walker) return surfaceDefectsTs(model);
  return wasmOrFallback(
    () => {
      const walker = new Walker(model.nodeIds.subarray(0, model.nodeCount), model.coords.subarray(0, model.nodeCount * 3));
      try {
        const blocks = model.blocks.filter((b) => cellCategory(b.vtkCellType) === "surface");
        for (const block of blocks) {
          const corners = Math.min(cornerCount(block.vtkCellType) || block.stride, block.stride);
          walker.addBlock(corners, block.stride, block.connectivity, block.count);
        }
        const pairs = (a: Int32Array): [number, number][] => {
          const out: [number, number][] = [];
          for (let i = 0; i + 1 < a.length; i += 2) out.push([a[i], a[i + 1]]);
          return out;
        };
        const faces = (a: Uint32Array): { kind: EntityKind; id: number }[] => {
          const out: { kind: EntityKind; id: number }[] = [];
          for (let i = 0; i + 1 < a.length; i += 2) {
            const b = blocks[a[i]];
            out.push({ kind: b.kind, id: b.entityIds[a[i + 1]] });
          }
          return out;
        };
        return {
          surfaceCellCount: walker.faceCount(),
          boundaryEdges: pairs(walker.boundaryEdges()),
          nonManifoldEdges: pairs(walker.nonManifoldEdges()),
          inconsistentFaces: faces(walker.inconsistentFaces()),
          degenerateFaces: faces(walker.degenerateFaces()),
        };
      } finally {
        freeQuietly(walker);
      }
    },
    () => surfaceDefectsTs(model)
  );
}

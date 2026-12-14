/**
 * Runtime-agnostic glue between the pure TypeScript geometry modules and the
 * Rust/WASM kernels (roadmap item 87). It never loads WebAssembly itself: the
 * caller hands in a mesh/walker handle (the nodejs build on the host, the web
 * build in the webview), so this file is bundled by both runtimes.
 */

import { EntityKind, MdpaModel } from "./types";
import type { MdpaWasmModule } from "./mdpaWasm";
import { IsoKernel } from "./isoSurface";
import { QualityKernel, Topo } from "./meshQuality";
import { SizeKernel } from "./meshSize";
import { SurfaceDefects } from "./surfaceDefects";
import { cellCategory, cornerCount } from "./writers/writerCommon";

export type GeomMeshHandle = InstanceType<NonNullable<MdpaWasmModule["WasmGeomMesh"]>>;
export type GeomMeshCtor = NonNullable<MdpaWasmModule["WasmGeomMesh"]>;
export type DefectsWalkerCtor = NonNullable<MdpaWasmModule["WasmSurfaceDefects"]>;
export type IsoExtractorCtor = NonNullable<MdpaWasmModule["WasmIsoExtractor"]>;

const CATEGORY: Record<string, number> = { line: 0, surface: 1, volume: 2 };

function flatFaces(t: Topo): Int32Array {
  const out: number[] = [];
  for (const f of t.faces ?? []) out.push(f.length, ...f);
  return Int32Array.from(out);
}

export function newGeomMesh(Mesh: GeomMeshCtor, model: MdpaModel): GeomMeshHandle {
  return new Mesh(model.nodeIds.subarray(0, model.nodeCount), model.coords.subarray(0, model.nodeCount * 3));
}

export function qualityKernel(mesh: GeomMeshHandle): QualityKernel {
  return {
    block: (b, t) => mesh.qualityBlock(CATEGORY[t.category], t.corners, flatFaces(t), b.stride, b.connectivity, b.count),
    gradation: () => mesh.gradation(),
  };
}

export function sizeKernel(mesh: GeomMeshHandle): SizeKernel {
  return {
    block: (b, t) => mesh.sizeBlock(CATEGORY[t.category], t.corners, flatFaces(t), b.stride, b.connectivity, b.count),
    nodalH: () => mesh.nodalHByPosition(),
  };
}

/** Run the surface-defect walk on `Walker`; the caller frees nothing (done here). */
export function surfaceDefectsWith(Walker: DefectsWalkerCtor, model: MdpaModel): SurfaceDefects {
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
    try {
      walker.free();
    } catch {
      /* a trapped handle stays borrowed */
    }
  }
}

/** The whole contouring run on a `WasmIsoExtractor` (roadmap item 87). */
export function isoKernel(Extractor: IsoExtractorCtor): IsoKernel {
  return {
    contour: (model, field, isoValue) => {
      const meta = {
        isoValue,
        components: field.components,
        blocks: model.blocks.map((b) => ({
          vtkCellType: b.vtkCellType ?? null,
          stride: b.stride,
          count: b.count,
        })),
      };
      const extractor = new Extractor(JSON.stringify(meta));
      try {
        extractor.setNodes(
          model.nodeIds.subarray(0, model.nodeCount),
          model.coords.subarray(0, model.nodeCount * 3)
        );
        for (const b of model.blocks) extractor.addBlock(b.connectivity);
        extractor.setField(field.ids, field.values);
        extractor.finish();
        return {
          points: extractor.points(),
          triangles: extractor.triangles(),
          lines: extractor.lines(),
          is2D: extractor.is2d(),
        };
      } finally {
        try {
          extractor.free();
        } catch {
          /* a trapped handle stays borrowed */
        }
      }
    },
  };
}

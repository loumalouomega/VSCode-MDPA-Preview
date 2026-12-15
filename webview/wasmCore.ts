/**
 * The Rust core in the webview (roadmap item 87, Phase 4). The pure TypeScript
 * geometry modules stay the oracle and the fallback: until the `--target web`
 * build has been fetched and compiled — or if the CSP, the fetch or the module
 * refuses, or a call traps — every wrapper below runs the TypeScript path.
 */

import initWasm, { initSync, WasmDisplayBuilder, WasmGeomMesh, WasmIsoExtractor, WasmSurfaceDefects } from "../src/parser/wasm/mdpa-core-web/mdpa_core";
import { displayKernel, isoKernel, newGeomMesh, qualityKernel, sizeKernel, surfaceDefectsWith } from "../src/parser/geomKernels";
import type { DefectsWalkerCtor, DisplayBuilderCtor, GeomMeshCtor, IsoExtractorCtor } from "../src/parser/geomKernels";
import { BuildDisplayGeometryOptions, Cell, FieldAttach, PreparedNodes, buildDisplayGeometry } from "../src/parser/render/displayGeometry";
import { BuiltDisplayGeometry } from "../src/parser/render/types";
import { FieldData, MdpaModel } from "../src/parser/types";
import { QualityReport, computeMeshQuality } from "../src/parser/meshQuality";
import { MeshSizeResult, computeMeshSize } from "../src/parser/meshSize";
import { SurfaceDefects, surfaceDefects } from "../src/parser/surfaceDefects";
import { IsoSurfaceResult, computeIsoSurface } from "../src/parser/isoSurface";

void initWasm; // default export is the async initializer we deliberately do not use

let ready = false;
let retired = false;

export function wasmCoreActive(): boolean {
  return ready && !retired;
}

export async function initWasmCore(baseUri: string | undefined): Promise<void> {
  if (!baseUri || ready || typeof WebAssembly === "undefined") return;
  try {
    const res = await fetch(`${baseUri}/mdpa_core_bg.wasm`);
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    initSync({ module: await res.arrayBuffer() });
    ready = true;
  } catch (err) {
    console.warn("[mdpa-core] webview WASM unavailable, using TypeScript:", err instanceof Error ? err.message : err);
  }
}

function guarded<T>(run: () => T, fallback: () => T): T {
  if (!wasmCoreActive()) return fallback();
  try {
    return run();
  } catch (err) {
    // A trapped instance's allocator is not trustworthy: stop using it.
    retired = true;
    console.warn("[mdpa-core] WASM fault, using TypeScript from now on:", err instanceof Error ? err.message : err);
    return fallback();
  }
}

export function computeMeshQualityW(model: MdpaModel): QualityReport {
  return guarded(
    () => {
      const mesh = newGeomMesh(WasmGeomMesh as unknown as GeomMeshCtor, model);
      try {
        return computeMeshQuality(model, qualityKernel(mesh));
      } finally {
        mesh.free();
      }
    },
    () => computeMeshQuality(model)
  );
}

export function computeMeshSizeW(model: MdpaModel): MeshSizeResult {
  return guarded(
    () => {
      const mesh = newGeomMesh(WasmGeomMesh as unknown as GeomMeshCtor, model);
      try {
        return computeMeshSize(model, sizeKernel(mesh));
      } finally {
        mesh.free();
      }
    },
    () => computeMeshSize(model)
  );
}

export function computeIsoSurfaceW(model: MdpaModel, field: FieldData, isoValue: number): IsoSurfaceResult {
  return guarded(
    () => computeIsoSurface(model, field, isoValue, isoKernel(WasmIsoExtractor as unknown as IsoExtractorCtor)),
    () => computeIsoSurface(model, field, isoValue)
  );
}

export function buildDisplayGeometryW(
  prep: PreparedNodes,
  cells: Cell[],
  attach?: FieldAttach,
  opts?: BuildDisplayGeometryOptions
): BuiltDisplayGeometry | null {
  return guarded(
    () =>
      buildDisplayGeometry(
        prep,
        cells,
        attach,
        opts,
        displayKernel(WasmDisplayBuilder as unknown as DisplayBuilderCtor)
      ),
    () => buildDisplayGeometry(prep, cells, attach, opts)
  );
}

export function surfaceDefectsW(model: MdpaModel): SurfaceDefects {
  return guarded(
    () => surfaceDefectsWith(WasmSurfaceDefects as unknown as DefectsWalkerCtor, model),
    () => surfaceDefects(model)
  );
}

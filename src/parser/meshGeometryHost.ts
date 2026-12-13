/**
 * Host-only (Node) wrappers over `meshQuality.ts` / `meshSize.ts` that run the
 * per-cell geometry in the Rust/WASM crate when it is available (roadmap item
 * 87, Phase 3c). The pure modules stay wasm-free because the webview bundles
 * them; this file must never be imported from `webview/`.
 */

import { MdpaModel } from "./types";
import { MdpaWasmModule, freeQuietly, loadMdpaWasm, wasmOrFallback } from "./mdpaWasm";
import { newGeomMesh, qualityKernel, sizeKernel } from "./geomKernels";
import { QualityReport, computeMeshQuality as computeMeshQualityTs } from "./meshQuality";
import { MeshSizeResult, computeMeshSize as computeMeshSizeTs } from "./meshSize";


function withMesh<R>(
  model: MdpaModel,
  run: (mesh: InstanceType<NonNullable<MdpaWasmModule["WasmGeomMesh"]>>) => R,
  fallback: () => R
): R {
  const wasm = loadMdpaWasm();
  if (!wasm?.WasmGeomMesh) return fallback();
  const Mesh = wasm.WasmGeomMesh;
  return wasmOrFallback(
    () => {
      const mesh = newGeomMesh(Mesh, model);
      try {
        return run(mesh);
      } finally {
        freeQuietly(mesh);
      }
    },
    fallback
  );
}

export function computeMeshQuality(model: MdpaModel): QualityReport {
  return withMesh(
    model,
    (mesh) => {
      return computeMeshQualityTs(model, qualityKernel(mesh));
    },
    () => computeMeshQualityTs(model)
  );
}

export function computeMeshSize(model: MdpaModel): MeshSizeResult {
  return withMesh(
    model,
    (mesh) => {
      return computeMeshSizeTs(model, sizeKernel(mesh));
    },
    () => computeMeshSizeTs(model)
  );
}

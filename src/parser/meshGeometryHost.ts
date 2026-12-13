/**
 * Host-only (Node) wrappers over `meshQuality.ts` / `meshSize.ts` that run the
 * per-cell geometry in the Rust/WASM crate when it is available (roadmap item
 * 87, Phase 3c). The pure modules stay wasm-free because the webview bundles
 * them; this file must never be imported from `webview/`.
 */

import { MdpaModel } from "./types";
import { MdpaWasmModule, freeQuietly, loadMdpaWasm, wasmOrFallback } from "./mdpaWasm";
import { QualityKernel, QualityReport, Topo, computeMeshQuality as computeMeshQualityTs } from "./meshQuality";
import { MeshSizeResult, SizeKernel, computeMeshSize as computeMeshSizeTs } from "./meshSize";


const CATEGORY: Record<string, number> = { line: 0, surface: 1, volume: 2 };

function flatFaces(t: Topo): Int32Array {
  const out: number[] = [];
  for (const f of t.faces ?? []) {
    out.push(f.length, ...f);
  }
  return Int32Array.from(out);
}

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
      const mesh = new Mesh(model.nodeIds.subarray(0, model.nodeCount), model.coords.subarray(0, model.nodeCount * 3));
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
      const kernel: QualityKernel = {
        block: (b, t) => mesh.qualityBlock(CATEGORY[t.category], t.corners, flatFaces(t), b.stride, b.connectivity, b.count),
        gradation: () => mesh.gradation(),
      };
      return computeMeshQualityTs(model, kernel);
    },
    () => computeMeshQualityTs(model)
  );
}

export function computeMeshSize(model: MdpaModel): MeshSizeResult {
  return withMesh(
    model,
    (mesh) => {
      const kernel: SizeKernel = {
        block: (b, t) => mesh.sizeBlock(CATEGORY[t.category], t.corners, flatFaces(t), b.stride, b.connectivity, b.count),
        nodalH: () => mesh.nodalHByPosition(),
      };
      return computeMeshSizeTs(model, kernel);
    },
    () => computeMeshSizeTs(model)
  );
}

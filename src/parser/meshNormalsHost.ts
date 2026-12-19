/**
 * Host-only dispatcher over `meshNormals.ts`: runs the face-normal/winding
 * walk in the Rust/WASM core when present (roadmap item 87 follow-up), with
 * the pure TypeScript implementation as oracle and fallback.
 */
import { MdpaModel } from "./types";
import { loadMdpaWasm, wasmOrFallback } from "./mdpaWasm";
import { meshNormalsKernel } from "./geomKernels";
import { computeMeshNormals as computeMeshNormalsTs, type MeshNormals } from "./meshNormals";

export { computeMeshNormalsTs };

export function computeMeshNormals(model: MdpaModel): MeshNormals {
  const wasm = loadMdpaWasm();
  const Ctor = wasm?.WasmMeshNormals;
  if (!Ctor) return computeMeshNormalsTs(model);
  return wasmOrFallback(
    () => computeMeshNormalsTs(model, meshNormalsKernel(Ctor)),
    () => computeMeshNormalsTs(model)
  );
}

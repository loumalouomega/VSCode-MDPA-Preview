/**
 * Host-only dispatcher over `featureNormals.ts`: feature-angle smooth normal
 * splitting runs in the Rust/WASM core when present (roadmap item 87
 * follow-up), with the pure TypeScript implementation as oracle/fallback.
 */
import { loadMdpaWasm, wasmOrFallback } from "../mdpaWasm";
import { featureNormalsKernel } from "../geomKernels";
import {
  computeFeatureNormals as computeFeatureNormalsWithKernel,
  computeFeatureNormalsTs,
  type FeatureNormalsKernel,
  type FeatureNormalsResult,
} from "./featureNormals";

export { computeFeatureNormalsTs };
export type { FeatureNormalsKernel, FeatureNormalsResult };

export function computeFeatureNormals(
  points: Float32Array,
  polys: Uint32Array,
  featureDeg: number
): FeatureNormalsResult {
  const Ctor = loadMdpaWasm()?.WasmFeatureNormals;
  if (!Ctor) return computeFeatureNormalsTs(points, polys, featureDeg);
  return wasmOrFallback(
    () =>
      computeFeatureNormalsWithKernel(
        points,
        polys,
        featureDeg,
        featureNormalsKernel(Ctor)
      ),
    () => computeFeatureNormalsTs(points, polys, featureDeg)
  );
}

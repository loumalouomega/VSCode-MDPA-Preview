/**
 * Host-only dispatcher over `polyhedronDecompose.ts`: decomposes polyhedral
 * cells into tetrahedra in the Rust/WASM core when present (roadmap item 87
 * follow-up), with the pure TypeScript implementation as oracle and fallback.
 */
import { loadMdpaWasm, wasmOrFallback } from "./mdpaWasm";
import { polyhedronDecomposeKernel } from "./geomKernels";
import {
  decomposePolyhedronBlock as decomposePolyhedronBlockTs,
  type PolyhedronDecomposition,
  type PolyhedronDecomposeKernel,
  type RaggedPolyhedronBlock,
} from "./polyhedronDecompose";

export {
  decomposePolyhedronBlockTs,
  type PolyhedronDecomposition,
  type PolyhedronDecomposeKernel,
  type RaggedPolyhedronBlock,
};

export function decomposePolyhedronBlock(
  block: RaggedPolyhedronBlock,
  points: Float64Array,
  dim: number,
  firstNewIndex: number
): PolyhedronDecomposition {
  const Ctor = loadMdpaWasm()?.WasmPolyhedronDecompose;
  if (!Ctor) return decomposePolyhedronBlockTs(block, points, dim, firstNewIndex);
  return wasmOrFallback(
    () => decomposePolyhedronBlockTs(block, points, dim, firstNewIndex, polyhedronDecomposeKernel(Ctor)),
    () => decomposePolyhedronBlockTs(block, points, dim, firstNewIndex)
  );
}

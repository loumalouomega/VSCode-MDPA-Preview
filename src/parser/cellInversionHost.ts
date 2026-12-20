/**
 * Host-only dispatcher over `cellInversion.ts`: the before/after cell
 * orientation comparison (tetrahedron volume signs / triangle normal dot
 * products across decomposition tables) runs in the Rust/WASM core when present
 * (roadmap item 87 follow-up), with the pure TypeScript implementation as
 * oracle and fallback.
 */
import { MdpaModel } from "./types";
import { loadMdpaWasm, wasmOrFallback } from "./mdpaWasm";
import { cellInversionKernel } from "./geomKernels";
import {
  invertedCells as invertedCellsWithKernel,
  invertedCellsTs,
  describeInverted,
  type CellInversionKernel,
  type InvertedCells,
} from "./cellInversion";

export { invertedCellsTs, describeInverted };
export type { CellInversionKernel, InvertedCells };

export function invertedCells(
  before: MdpaModel,
  after: MdpaModel,
  limit = 1000
): InvertedCells {
  const Ctor = loadMdpaWasm()?.WasmCellInversion;
  if (!Ctor) return invertedCellsTs(before, after, limit);
  return wasmOrFallback(
    () =>
      invertedCellsWithKernel(
        before,
        after,
        limit,
        cellInversionKernel(Ctor)
      ),
    () => invertedCellsTs(before, after, limit)
  );
}

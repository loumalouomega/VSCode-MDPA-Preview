/**
 * Host-only dispatcher over `selectCells.ts`: explicit cell selection,
 * element-derived selection and entity deletion run in the Rust/WASM core when
 * present (roadmap item 87 follow-up), with the pure TypeScript implementation
 * as oracle and fallback.
 */
import { MdpaModel } from "./types";
import { loadMdpaWasm, wasmOrFallback } from "./mdpaWasm";
import { selectCellsKernel } from "./geomKernels";
import {
  deleteEntities as deleteEntitiesWithKernel,
  deleteEntitiesTs,
  restrictToCells as restrictToCellsWithKernel,
  restrictToCellsTs,
  restrictToElements as restrictToElementsWithKernel,
  restrictToElementsTs,
  type CellSelection,
  type SelectCellsKernel,
  type SelectCellsResult,
} from "./selectCells";

export {
  deleteEntitiesTs,
  restrictToCellsTs,
  restrictToElementsTs,
  type CellSelection,
  type SelectCellsKernel,
  type SelectCellsResult,
};

export function restrictToCells(
  model: MdpaModel,
  keep: CellSelection
): SelectCellsResult {
  const Ctor = loadMdpaWasm()?.WasmSelectCells;
  if (!Ctor) return restrictToCellsTs(model, keep);
  return wasmOrFallback(
    () =>
      restrictToCellsWithKernel(
        model,
        keep,
        selectCellsKernel(Ctor)
      ),
    () => restrictToCellsTs(model, keep)
  );
}

export function restrictToElements(
  model: MdpaModel,
  keepElements: ReadonlySet<number>
): SelectCellsResult {
  const Ctor = loadMdpaWasm()?.WasmSelectCells;
  if (!Ctor) return restrictToElementsTs(model, keepElements);
  return wasmOrFallback(
    () =>
      restrictToElementsWithKernel(
        model,
        keepElements,
        selectCellsKernel(Ctor)
      ),
    () => restrictToElementsTs(model, keepElements)
  );
}

export function deleteEntities(
  model: MdpaModel,
  ids: {
    Elements?: readonly number[];
    Conditions?: readonly number[];
    Geometries?: readonly number[];
  }
): SelectCellsResult {
  const Ctor = loadMdpaWasm()?.WasmSelectCells;
  if (!Ctor) return deleteEntitiesTs(model, ids);
  return wasmOrFallback(
    () => deleteEntitiesWithKernel(model, ids, selectCellsKernel(Ctor)),
    () => deleteEntitiesTs(model, ids)
  );
}

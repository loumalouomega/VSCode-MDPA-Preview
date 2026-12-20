/**
 * Host-only dispatcher over `transformCoords.ts`: scale/translate/rotate
 * coordinate mapping and bounds recomputation run in the Rust/WASM core when
 * present (roadmap item 87 follow-up), with the pure TypeScript implementation
 * as oracle and fallback.
 */
import { MdpaModel } from "./types";
import { loadMdpaWasm, wasmOrFallback } from "./mdpaWasm";
import { transformCoordsKernel } from "./geomKernels";
import {
  scaleCoords as scaleCoordsWithKernel,
  translateCoords as translateCoordsWithKernel,
  rotateCoords as rotateCoordsWithKernel,
  scaleCoordsTs,
  translateCoordsTs,
  rotateCoordsTs,
  type Axis,
  type TransformCoordsKernel,
} from "./transformCoords";

export {
  scaleCoordsTs,
  translateCoordsTs,
  rotateCoordsTs,
  type Axis,
  type TransformCoordsKernel,
};

export function scaleCoords(
  model: MdpaModel,
  sx: number,
  sy: number,
  sz: number,
  nodeIds?: ReadonlySet<number>
): MdpaModel {
  const Ctor = loadMdpaWasm()?.WasmTransformCoords;
  if (!Ctor) return scaleCoordsTs(model, sx, sy, sz, nodeIds);
  return wasmOrFallback(
    () =>
      scaleCoordsWithKernel(
        model,
        sx,
        sy,
        sz,
        nodeIds,
        transformCoordsKernel(Ctor)
      ),
    () => scaleCoordsTs(model, sx, sy, sz, nodeIds)
  );
}

export function translateCoords(
  model: MdpaModel,
  dx: number,
  dy: number,
  dz: number,
  nodeIds?: ReadonlySet<number>
): MdpaModel {
  const Ctor = loadMdpaWasm()?.WasmTransformCoords;
  if (!Ctor) return translateCoordsTs(model, dx, dy, dz, nodeIds);
  return wasmOrFallback(
    () =>
      translateCoordsWithKernel(
        model,
        dx,
        dy,
        dz,
        nodeIds,
        transformCoordsKernel(Ctor)
      ),
    () => translateCoordsTs(model, dx, dy, dz, nodeIds)
  );
}

export function rotateCoords(
  model: MdpaModel,
  axis: Axis,
  angleDeg: number,
  cx = 0,
  cy = 0,
  cz = 0,
  nodeIds?: ReadonlySet<number>
): MdpaModel {
  const Ctor = loadMdpaWasm()?.WasmTransformCoords;
  if (!Ctor) return rotateCoordsTs(model, axis, angleDeg, cx, cy, cz, nodeIds);
  return wasmOrFallback(
    () =>
      rotateCoordsWithKernel(
        model,
        axis,
        angleDeg,
        cx,
        cy,
        cz,
        nodeIds,
        transformCoordsKernel(Ctor)
      ),
    () => rotateCoordsTs(model, axis, angleDeg, cx, cy, cz, nodeIds)
  );
}

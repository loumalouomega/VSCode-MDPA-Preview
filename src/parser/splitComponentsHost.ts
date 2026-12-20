/**
 * Host-only dispatcher over `splitComponents.ts`: runs the union-find pass in
 * the Rust/WASM core when present (roadmap item 87 follow-up), with the pure
 * TypeScript implementation as oracle and fallback.
 */
import { MdpaModel } from "./types";
import { loadMdpaWasm, wasmOrFallback } from "./mdpaWasm";
import { connectedComponentsKernel } from "./geomKernels";
import {
  connectedComponents as connectedComponentsTs,
  markComponentsModel as markComponentsModelTs,
  splitModel as splitModelTs,
  type ComponentsResult,
  type ConnectedComponentsKernel,
  type MarkComponentsParams,
  type MarkComponentsResult,
  type SplitResult,
  type SplitSpec,
} from "./splitComponents";

export {
  connectedComponentsTs,
  markComponentsModelTs,
  splitModelTs,
  type ComponentsResult,
  type MarkComponentsParams,
  type MarkComponentsResult,
  type SplitResult,
  type SplitSpec,
};

function withKernel<R>(
  run: (kernel?: ConnectedComponentsKernel) => R,
  fallback: () => R
): R {
  const Ctor = loadMdpaWasm()?.WasmConnectedComponents;
  if (!Ctor) return fallback();
  return wasmOrFallback(() => run(connectedComponentsKernel(Ctor)), fallback);
}

export function connectedComponents(model: MdpaModel, fragmentFraction = 0.01): ComponentsResult {
  return withKernel(
    (kernel) => connectedComponentsTs(model, fragmentFraction, kernel),
    () => connectedComponentsTs(model, fragmentFraction)
  );
}

export function markComponentsModel(model: MdpaModel, params: MarkComponentsParams = {}): MarkComponentsResult {
  return withKernel(
    (kernel) => markComponentsModelTs(model, params, kernel),
    () => markComponentsModelTs(model, params)
  );
}

export function splitModel(model: MdpaModel, spec: SplitSpec): SplitResult {
  return withKernel(
    (kernel) => splitModelTs(model, spec, kernel),
    () => splitModelTs(model, spec)
  );
}

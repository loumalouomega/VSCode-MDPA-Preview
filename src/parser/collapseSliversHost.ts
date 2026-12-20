/**
 * Host-only dispatcher over `collapseSlivers.ts`: the sliver candidate
 * medians, adjacency walk and shortest-edge collapse loop run in the
 * Rust/WASM core when present (roadmap item 87 follow-up), with the pure
 * TypeScript implementation as oracle and fallback.
 */
import { MdpaModel } from "./types";
import { loadMdpaWasm, wasmOrFallback } from "./mdpaWasm";
import { collapseSliversKernel } from "./geomKernels";
import {
  collapseSlivers as collapseSliversWithKernel,
  collapseSliversTs,
  type CollapseSliversKernel,
  type CollapseSliversOptions,
  type CollapseSliversResult,
  type CollapsedRefusal,
} from "./collapseSlivers";

export {
  collapseSliversTs,
  type CollapseSliversKernel,
  type CollapseSliversOptions,
  type CollapseSliversResult,
  type CollapsedRefusal,
};

export function collapseSlivers(
  model: MdpaModel,
  opts: CollapseSliversOptions = {}
): CollapseSliversResult | { problem: string } {
  const Ctor = loadMdpaWasm()?.WasmCollapseSlivers;
  if (!Ctor) return collapseSliversTs(model, opts);
  return wasmOrFallback(
    () => collapseSliversWithKernel(model, opts, collapseSliversKernel(Ctor)),
    () => collapseSliversTs(model, opts)
  );
}

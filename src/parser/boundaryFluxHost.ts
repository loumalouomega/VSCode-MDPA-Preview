/**
 * Host-only dispatcher over `boundaryFlux.ts`: runs the boundary-mass flux
 * recovery in the Rust/WASM core when present (roadmap item 87 follow-up),
 * with the pure TypeScript implementation as oracle and fallback.
 */
import { MdpaModel } from "./types";
import { loadMdpaWasm, wasmOrFallback } from "./mdpaWasm";
import { boundaryFluxKernel } from "./geomKernels";
import {
  recoverBoundaryFlux as recoverBoundaryFluxWithKernel,
  recoverBoundaryFluxTs,
  type RecoverBoundaryFluxKernel,
  type RecoverFluxKernelInput,
  type RecoverFluxKernelOutput,
  type RecoverFluxParams,
  type RecoverFluxResult,
  type RecoveredFlux,
} from "./boundaryFlux";

export {
  recoverBoundaryFluxTs,
  type RecoverBoundaryFluxKernel,
  type RecoverFluxKernelInput,
  type RecoverFluxKernelOutput,
  type RecoverFluxParams,
  type RecoverFluxResult,
  type RecoveredFlux,
};

export function recoverBoundaryFlux(model: MdpaModel, params: RecoverFluxParams): RecoverFluxResult {
  const Ctor = loadMdpaWasm()?.WasmBoundaryFlux;
  if (!Ctor) return recoverBoundaryFluxTs(model, params);
  return wasmOrFallback(
    () => recoverBoundaryFluxWithKernel(model, params, boundaryFluxKernel(Ctor)),
    () => recoverBoundaryFluxTs(model, params)
  );
}

export function recoverBoundaryFluxField(model: MdpaModel, params: RecoverFluxParams): RecoveredFlux {
  const { model: out, ...report } = recoverBoundaryFlux(model, { ...params, refuseExisting: true });
  const field = out.fields.find((f) => f.kind === "Nodal" && f.variable === report.output)!;
  return { ...report, field };
}

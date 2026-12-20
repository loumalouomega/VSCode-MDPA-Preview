/**
 * Host-only dispatcher over `remeshFields.ts`: carries the source mesh's Nodal,
 * Elemental and Conditional fields onto a remeshed/split target in the
 * Rust/WASM core when present (roadmap item 87 follow-up), with the pure
 * TypeScript implementation as oracle and fallback.
 */
import { MdpaModel, MdpaDiagnostic } from "./types";
import { isWasmFault, loadMdpaWasm, retireMdpaWasm } from "./mdpaWasm";
import { remeshFieldKernel } from "./geomKernels";
import {
  remapFieldsOntoRemeshTs,
  remapFieldsOntoRemeshWithKernel,
  type DroppedField,
  type RemapFieldsResult,
  type RemappedField,
  type RemeshFieldOutput,
  type RemeshFieldsKernel,
  type RemeshMappedFieldResult,
} from "./remeshFields";

export { remapFieldsOntoRemeshTs };
export type {
  DroppedField,
  RemapFieldsResult,
  RemappedField,
  RemeshFieldOutput,
  RemeshFieldsKernel,
  RemeshMappedFieldResult,
};

export async function remapFieldsOntoRemesh(
  target: MdpaModel,
  source: MdpaModel,
  diagnostics: MdpaDiagnostic[] = []
): Promise<RemapFieldsResult> {
  const Ctor = loadMdpaWasm()?.WasmRemeshFields;
  if (!Ctor || source.fields.length === 0) return remapFieldsOntoRemeshTs(target, source, diagnostics);
  try {
    return await remapFieldsOntoRemeshWithKernel(target, source, diagnostics, remeshFieldKernel(Ctor));
  } catch (err) {
    if (!isWasmFault(err)) throw err;
    retireMdpaWasm(err);
    return await remapFieldsOntoRemeshTs(target, source, diagnostics);
  }
}

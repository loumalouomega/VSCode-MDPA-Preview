/**
 * Host-only dispatcher for the pure staging half of `remesh.ts`: block
 * classification, node compaction, SubModelPart ref signatures and local
 * incident-edge sizes run in the Rust/WASM core when present (roadmap item 87
 * follow-up), with the MMG call and model rebuild kept in TypeScript and the
 * pure TypeScript staging kept as oracle/fallback.
 */
import { MdpaModel } from "./types";
import {
  isWasmFault,
  loadMdpaWasm,
  retireMdpaWasm,
} from "./mdpaWasm";
import { remeshStageKernel } from "./geomKernels";
import {
  levelsetModel as levelsetModelWithKernel,
  localEdgeSizes as localEdgeSizesWithKernel,
  localEdgeSizesTs,
  remeshModel as remeshModelWithKernel,
  stageModel as stageModelWithKernel,
  stageModelTs,
  type Cat,
  type EntitySelector,
  type FrozenSelector,
  type LevelsetParams,
  type LocalSizeOverride,
  type MmgKind,
  type MmgModuleChoice,
  type MmgProgress,
  type RefInfo,
  type RemeshCommonParams,
  type RemeshParams,
  type RemeshResult,
  type RemeshStageKernel,
  type SizePartOverride,
  type Staged,
  type StagedCat,
} from "./remesh";

export {
  configureMmg,
  localEdgeSizesTs,
  stageModelTs,
} from "./remesh";
export type {
  Cat,
  EntitySelector,
  FrozenSelector,
  LevelsetParams,
  LocalSizeOverride,
  MmgKind,
  MmgModuleChoice,
  MmgProgress,
  RefInfo,
  RemeshCommonParams,
  RemeshParams,
  RemeshResult,
  RemeshStageKernel,
  SizePartOverride,
  Staged,
  StagedCat,
};

export function stageModel(
  model: MdpaModel,
  choice: MmgModuleChoice,
  refBase = 1
): Staged | string {
  const Ctor = loadMdpaWasm()?.WasmRemeshStage;
  if (!Ctor) return stageModelTs(model, choice, refBase);
  const kernel = remeshStageKernel(Ctor);
  try {
    return stageModelWithKernel(model, choice, refBase, kernel);
  } catch (err) {
    if (!isWasmFault(err)) throw err;
    retireMdpaWasm(err);
    return stageModelTs(model, choice, refBase);
  }
}

export function localEdgeSizes(s: Staged): Float64Array {
  const Ctor = loadMdpaWasm()?.WasmRemeshStage;
  if (!Ctor) return localEdgeSizesTs(s);
  const kernel = remeshStageKernel(Ctor);
  try {
    return localEdgeSizesWithKernel(s, kernel);
  } catch (err) {
    if (isWasmFault(err)) {
      retireMdpaWasm(err);
      return localEdgeSizesTs(s);
    }
    if (err instanceof Error && err.message === "remesh stage edge-size cache miss") {
      return localEdgeSizesTs(s);
    }
    throw err;
  }
}

export async function remeshModel(
  model: MdpaModel,
  params: RemeshParams,
  onProgress?: MmgProgress
): Promise<RemeshResult> {
  const Ctor = loadMdpaWasm()?.WasmRemeshStage;
  if (!Ctor) return remeshModelWithKernel(model, params, onProgress);
  const kernel = remeshStageKernel(Ctor);
  try {
    return await remeshModelWithKernel(model, params, onProgress, kernel);
  } catch (err) {
    if (!isWasmFault(err)) throw err;
    retireMdpaWasm(err);
    return remeshModelWithKernel(model, params, onProgress);
  }
}

export async function levelsetModel(
  model: MdpaModel,
  params: LevelsetParams,
  onProgress?: MmgProgress
): Promise<RemeshResult> {
  const Ctor = loadMdpaWasm()?.WasmRemeshStage;
  if (!Ctor) return levelsetModelWithKernel(model, params, onProgress);
  const kernel = remeshStageKernel(Ctor);
  try {
    return await levelsetModelWithKernel(model, params, onProgress, kernel);
  } catch (err) {
    if (!isWasmFault(err)) throw err;
    retireMdpaWasm(err);
    return levelsetModelWithKernel(model, params, onProgress);
  }
}

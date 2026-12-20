/**
 * Host-only dispatcher for `remesh.ts`: block classification, node compaction,
 * SubModelPart ref signatures, local incident-edge sizes and MMG harvest
 * regrouping/model rebuild run in the Rust/WASM core when present (roadmap
 * item 87 follow-up), with the MMG call kept in TypeScript and the pure
 * TypeScript staging/rebuild kept as oracle/fallback.
 */
import { MdpaModel } from "./types";
import {
  isWasmFault,
  loadMdpaWasm,
  retireMdpaWasm,
} from "./mdpaWasm";
import { remeshRebuildKernel, remeshStageKernel } from "./geomKernels";
import {
  levelsetModel as levelsetModelWithKernel,
  localEdgeSizes as localEdgeSizesWithKernel,
  localEdgeSizesTs,
  rebuildModel as rebuildModelWithKernel,
  rebuildModelTs,
  remeshModel as remeshModelWithKernel,
  stageModel as stageModelWithKernel,
  stageModelTs,
  type Cat,
  type EntitySelector,
  type FrozenSelector,
  type Harvest,
  type LevelsetParams,
  type LocalSizeOverride,
  type MmgKind,
  type MmgModuleChoice,
  type MmgProgress,
  type RefInfo,
  type RemeshCommonParams,
  type RemeshModelKernel,
  type RemeshParams,
  type RemeshRebuildKernel,
  type RemeshResult,
  type RemeshStageKernel,
  type SideInfo,
  type SizePartOverride,
  type Staged,
  type StagedCat,
} from "./remesh";

export {
  configureMmg,
  localEdgeSizesTs,
  rebuildModelTs,
  stageModelTs,
} from "./remesh";
export type {
  Cat,
  EntitySelector,
  FrozenSelector,
  Harvest,
  LevelsetParams,
  LocalSizeOverride,
  MmgKind,
  MmgModuleChoice,
  MmgProgress,
  RefInfo,
  RemeshCommonParams,
  RemeshModelKernel,
  RemeshParams,
  RemeshRebuildKernel,
  RemeshResult,
  RemeshStageKernel,
  SideInfo,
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

function activeRemeshKernel(): RemeshModelKernel | undefined {
  const mod = loadMdpaWasm();
  const stageCtor = mod?.WasmRemeshStage;
  if (!stageCtor) return undefined;
  const stage = remeshStageKernel(stageCtor);
  const rebuildCtor = mod?.WasmRemeshRebuild;
  if (!rebuildCtor) return stage;
  const rebuild = remeshRebuildKernel(rebuildCtor);
  return {
    ...stage,
    rebuildModel(model, staged, harvest, isoref, sides) {
      try {
        return rebuild.rebuildModel(model, staged, harvest, isoref, sides);
      } catch (err) {
        if (!isWasmFault(err)) throw err;
        retireMdpaWasm(err);
        return rebuildModelTs(model, staged, harvest, isoref, sides);
      }
    },
  };
}

export function rebuildModel(
  model: MdpaModel,
  staged: Staged,
  harvest: Harvest,
  isoref?: number,
  sides?: Map<number, SideInfo>
): { model: MdpaModel; counts: Record<Cat, number> } {
  const Ctor = loadMdpaWasm()?.WasmRemeshRebuild;
  if (!Ctor) return rebuildModelTs(model, staged, harvest, isoref, sides);
  const kernel = remeshRebuildKernel(Ctor);
  try {
    return rebuildModelWithKernel(model, staged, harvest, isoref, sides, kernel);
  } catch (err) {
    if (!isWasmFault(err)) throw err;
    retireMdpaWasm(err);
    return rebuildModelTs(model, staged, harvest, isoref, sides);
  }
}

export async function remeshModel(
  model: MdpaModel,
  params: RemeshParams,
  onProgress?: MmgProgress
): Promise<RemeshResult> {
  const kernel = activeRemeshKernel();
  if (!kernel) return remeshModelWithKernel(model, params, onProgress);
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
  const kernel = activeRemeshKernel();
  if (!kernel) return levelsetModelWithKernel(model, params, onProgress);
  try {
    return await levelsetModelWithKernel(model, params, onProgress, kernel);
  } catch (err) {
    if (!isWasmFault(err)) throw err;
    retireMdpaWasm(err);
    return levelsetModelWithKernel(model, params, onProgress);
  }
}

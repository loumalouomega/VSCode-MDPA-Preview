import { combineSubModelParts } from "./subModelPartTree";
/**
 * The pure operation-history core: a serializable operation record, a dispatcher
 * that applies one op to a model, a replay that folds a whole op list from a base
 * model, and JSON recipe (de)serialization.
 *
 * Pure module: no vscode / DOM / vtk.js imports so it stays Node-testable. Every
 * op maps to one of the pure model→model transforms; because those are
 * deterministic and parameterless-or-recorded-param, an op list is a fully
 * replayable recipe. Used by the host-side OperationHistory manager (src/opHistory.ts).
 */

import { MdpaDiagnostic, MdpaModel, FieldBlockKind, EntityKind, SubModelPart } from "./types";
import { meshExtname, meshStem } from "./meshFormats";
import { OpName, OP_LABELS } from "./opLabels";
import { linearToQuadratic } from "./linearToQuadratic";
import { removeOrphanNodes } from "./removeOrphanNodesHost";
import { describeCrack, insertCrack, type CrackParams } from "./insertCrack";
import { cutOut, describeCutOut, type CutOutParams } from "./cutOut";
import { mergeNodes } from "./mergeNodesHost";
import { describePairs, describeSewing, findBorderPairs, sewBorders, type SewParams } from "./sewBorders";
import { collapseSlivers } from "./collapseSliversHost";
import { scaleCoords, translateCoords, rotateCoords, Axis } from "./transformCoordsHost";
import { applyDisplacementModel } from "./applyDisplacementHost";
import { limitCheckModel, LIMIT_CHECK_MEASURES, type LimitCheckMeasure } from "./limitCheckHost";
import { plyFailureModel } from "./plyFailureHost";
import { transformFieldModel, validateCoordinateFrame, type CoordinateFrame } from "./transformFieldHost";
import { validateTensorSpec, type TensorLayout, type TensorShear } from "./tensorInvariants";
import { extractSubModelPart, findSubModelPart, subModelPartNodeIds } from "./subModelPartExtract";
import { skinDistanceSurface } from "./extractSkin";
import { deleteSubModelPart } from "./deleteSubModelPartHost";
import {
  remeshModel,
  levelsetModel,
  RemeshParams,
  LevelsetParams,
  RemeshResult,
  MmgProgress,
  FrozenSelector,
  LocalSizeOverride,
} from "./remeshHost";
import { renameSubModelPart } from "./renameSubModelPart";
import {
  addSubModelPartEntities,
  createSubModelPart,
  mergeSubModelParts,
  moveSubModelPart,
  removeSubModelPartEntities,
  SmpEntityKind,
  SMP_ENTITY_KINDS,
} from "./subModelPartTree";
import { writeMeshSizeFields, MeshSizeTarget } from "./meshSize";
import { setElementRadius, RadiusMode } from "./setElementRadiusHost";
import { assignProperty, cloneProperty, createProperty, deleteProperty, setProperty } from "./propertyOps";
import { SelectionSeed, ENTITY_KINDS, entityUniverses } from "./selectionCore";
import { resolveSeed } from "./selectionCoreHost";
import { PropertyValue } from "./propertiesParser";
import { deleteEntities } from "./selectCellsHost";
import { smoothModel, SmoothMethod, SmoothParams } from "./smoothMesh";
import { reorderModel, ReorderMethod, REORDER_METHODS } from "./reorderMesh";
import { partitionModel, PartitionMethod, PARTITION_VARIABLE } from "./partitionMesh";
import { SEGMENT_VARIABLE, segmentModel, refinePatchesModel, segmentProblem, refinePatchesProblem, SegmentParams, RefinePatchesParams } from "./segmentMesh";
import { linearize } from "./linearizeHost";
import { refineModel } from "./refineMeshHost";
import { describeRounding, findRounding, followSurfaces, parseRoundOption, roundingFiles, roundingHook, type RoundOption } from "./curvedBoundary";
import { RefineSelector, REFINE_COMPARES, REFINE_CRITERIA, RefineCriterion, RefineCompare } from "./refineSelect";
import { simplexifyModel } from "./simplexifyHost";
import { CropParams } from "./cropMesh";
import { cropModel } from "./cropMeshHost";
import {
  FieldCalcParams,
  AverageFieldParams,
  AverageDirection,
  CellBlockKind,
  scopeVariables as fieldScopeVariables,
} from "./fieldCalc";
import { averageField, fieldCalcModel } from "./fieldCalcHost";
import { checkFormulaUnits, unitSentence } from "./fieldCalcUnits";
import { convertFieldUnits, ConvertFieldUnitsParams } from "./fieldDimensionsHost";
import { conditionFieldModel } from "./fieldManageHost";
import {
  renameFieldModel,
  dropFieldsModel,
  keepFieldsModel,
  isValidFieldName,
  CONDITION_MODES,
  CONDITION_SCOPES,
  NAN_POLICIES,
  RenameFieldParams,
  FieldSelectParams,
  ConditionFieldParams,
} from "./fieldManage";
import { repairSurfaceModel, RepairSurfaceParams } from "./repairSurface";
import { repairLadderModel, repairStepModel, RepairLadderParams, RepairStepParams, RepairStepName } from "./repairLadder";
import { tessellateModel, TessellateParams, TESSELLATE_MAX_LEVELS } from "./tessellate";
import { OPS_181, is181Op, parse181, apply181, Op181Record } from "./meshio181";
import { thicknessModel, describeThickness, THICKNESS_DIRECTIONS, THICKNESS_METHODS, ThicknessParams, ThicknessDirection, ThicknessMethod } from "./thickness";
import { selectRegionModel, describeSelectRegion, hasSelectRegionCriterion, SELECT_REGION_KINDS, SELECT_REGION_MODES, SelectRegionParams } from "./selectRegion";
import { curvatureModel, gaussBonnetResidual, CurvatureParams, CURVATURE_DUAL_AREAS, CurvatureDualArea } from "./curvature";
import { projectToCadModel, describeProjectToCad, ProjectToCadParams } from "./projectCad";
import { shrinkwrapModel, sobolevDeformModel, describeInverted, ShrinkwrapParams, SobolevParams } from "./deform";
import { CompareFieldParams, CORRESPONDENCES, Correspondence } from "./meshCompare";
import { compareFieldModel } from "./meshCompareHost";
import { markComponentsModel } from "./splitComponentsHost";
import { MarkComponentsParams } from "./splitComponents";
import {
  surfaceRemeshModel,
  volumeMeshModel,
  optimizeVolumeModel,
  adaptVolumeModel,
  adaptVolumeFromMessage,
  adaptVolumeProblem,
  AdaptVolumeParams,
  adaptSurfaceModel,
  adaptSurfaceFromMessage,
  adaptSurfaceProblem,
  AdaptSurfaceParams,
  SurfaceRemeshParams,
  VolumeMeshParams,
  OptimizeVolumeParams,
  SURFACE_REMESH_METRICS,
} from "./meshing";
import { mergeManyModels, MergeMeshParams, MergeSource } from "./mergeMeshHost";
import { mergePartitions, type PartitionPiece } from "./mergePartitions";
import {
  decimateModel,
  decimateVolumeModel,
  decimateFromMessage,
  decimateProblem,
  DecimateOpParams,
} from "./decimate";
import { HANGING_PART, addHangingNodeConstraints } from "./hangingNodes";
import { createConstraintModel, deleteConstraintsModel } from "./constraintOps";
import { RENUMBER_TARGETS, RenumberParams, RenumberTarget } from "./renumberMesh";
import { renumberModel } from "./renumberMeshHost";
import {
  gradientFieldModel,
  GradientParams,
  GRADIENT_METHODS,
  GRADIENT_OPERATORS,
  GradientMethod,
  GradientOperator,
} from "./gradientField";
import { HessianParams, hessianFieldModel } from "./hessianField";
import { SdfParams, SDF_SIGNS, SdfSign, sdfFieldModel } from "./sdfField";
import { remapFieldsOntoRemesh } from "./remeshFieldsHost";
import {
  TransferFieldParams,
  TRANSFER_CONFLICTS,
  TRANSFER_PRESERVES,
  TransferOnConflict,
  TransferPreserve,
  transferFieldModel,
} from "./transferField";
import {
  ErrorEstimateParams,
  ErrorMarking,
  ERROR_MARKINGS,
  estimateErrorModel,
} from "./errorEstimate";
import { parseMeshFile } from "./meshFileParser";
import { parseMdpa } from "./mdpaParser";
import {
  validateSizeExpr,
  validateSizeExprLenient,
  remeshSizeExprVars,
  SIZE_EXPR_VARIABLES,
  REMESH_DISTANCE_VAR,
} from "kkss-common/sizeExpr";
import {
  GLOBAL_REDUCTIONS,
  GlobalReduction,
  GlobalSpec,
  computeGlobal,
  globalValueCount,
  defaultGlobalName,
} from "./globalReduceHost";
import * as fs from "node:fs";
import * as path from "node:path";
import { trackEngine } from "../engineActivity";

/**
 * mergeMesh's `path` is picked from the same "Mesh files" dialog as File ▸
 * Open (`.mdpa` listed first — see `pickMergeMeshFile` in meshExport.ts), but
 * `parseMeshFile` (meshFileParser.ts) is deliberately the dispatcher for the
 * *other* formats only — `.mdpa` is text, parsed by `parseMdpa` everywhere
 * else in the extension (loadMesh in mcp/tools.ts, both editor providers).
 * Without this, merging a `.mdpa` file — the single most likely pick for a
 * Kratos user — would throw "Unsupported mesh file extension \".mdpa\"".
 */
async function parseMergeSource(fsPath: string): Promise<MdpaModel> {
  if (meshExtname(fsPath) === ".mdpa") {
    return parseMdpa(fs.readFileSync(fsPath, "utf8"));
  }
  return parseMeshFile(fsPath);
}

/**
 * A merged-in file's stem names the SubModelPart wrapping its geometry, so the
 * merge module itself never has to know about the filesystem. mdpa part names
 * are whitespace-delimited tokens, so whitespace collapses to `_`.
 */
function smpNameFromPath(fsPath: string): string {
  const stem = meshStem(fsPath).trim().replace(/\s+/g, "_");
  return stem.length > 0 ? stem : "MergedMesh";
}

/** Entities of one kind across every block (the outcome messages' counts). */
function countOfKind(model: MdpaModel, kind: EntityKind): number {
  let n = 0;
  for (const b of model.blocks) if (b.kind === kind) n += b.count;
  return n;
}

/**
 * The entity id lists a `createSubModelPartFromSelection` record brings: the
 * explicit per-kind arrays (the webview posts these), or — spelt as a `seed` —
 * the seed resolved AGAINST the model at apply time (the headless/recipe
 * spelling, also what makes the op chainable inside one mesh_transform array).
 */
function resolveSelectionIds(
  model: MdpaModel,
  rec: Extract<OpRecord, { op: "createSubModelPartFromSelection" }>
): { kinds: Record<EntityKind, number[]>; nodes?: number[]; reason?: string } {
  if (rec.seed) {
    const r = resolveSeed(model, rec.seed);
    if (r.reason) return { kinds: { Elements: [], Conditions: [], Geometries: [] }, reason: r.reason };
    return {
      kinds: {
        Elements: r.kinds.Elements.size ? Array.from(r.kinds.Elements).sort((a, b) => a - b) : [],
        Conditions: r.kinds.Conditions.size ? Array.from(r.kinds.Conditions).sort((a, b) => a - b) : [],
        Geometries: r.kinds.Geometries.size ? Array.from(r.kinds.Geometries).sort((a, b) => a - b) : [],
      },
    };
  }
  const clean = (xs?: number[]) => (Array.isArray(xs) ? xs.filter((v) => Number.isFinite(v)).sort((a, b) => a - b) : []);
  const kinds: Record<EntityKind, number[]> = { Elements: clean(rec.elements), Conditions: clean(rec.conditions), Geometries: clean(rec.geometries) };
  // A pick may name an entity that no longer exists (stale state between a
  // model change and this apply). It is pruned, not carried — an id the mesh
  // does not define would write a part listing phantom entities.
  const universes = entityUniverses(model);
  for (const kind of ENTITY_KINDS) {
    const before = kinds[kind].length;
    kinds[kind] = kinds[kind].filter((id) => universes[kind].has(id));
    if (before !== kinds[kind].length)
      return { kinds: { Elements: [], Conditions: [], Geometries: [] }, reason: "the selection names entities that are not in the mesh — refresh the selection and try again." };
  }
  let nodes: number[] | undefined;
  if (Array.isArray(rec.nodes) && rec.nodes.length > 0) {
    const known = new Set<number>(model.nodeIds);
    nodes = clean(rec.nodes);
    if (nodes.some((id) => !known.has(id)))
      return { kinds: { Elements: [], Conditions: [], Geometries: [] }, reason: "the selection names nodes that are not in the mesh — refresh the selection and try again." };
  }
  return nodes ? { kinds, nodes } : { kinds };
}

/**
 * The files a mergeMesh record names. `paths` is today's shape; a single `path`
 * is the pre-N-ary spelling and is still honoured, because saved recipes and
 * problem archives on disk can predate the extension that reads them.
 */
function mergeSourcePaths(rec: Extract<OpRecord, { op: "mergeMesh" }>): string[] {
  if (rec.paths && rec.paths.length > 0) return rec.paths;
  return rec.path ? [rec.path] : [];
}

export type OpRecord =
  | { op: "regionAlgebra"; operation: "union" | "intersection" | "difference"; inputs: string[]; output: string }
  | { op: "linearToQuadratic"; round?: RoundOption }
  | { op: "removeOrphanNodes" }
  | { op: "mergeNodes"; tolerance: number }
  // `list` only names the pairs that would be joined.
  | ({ op: "sewBorders"; list?: boolean } & SewParams)
  | ({ op: "insertCrack" } & CrackParams)
  | ({ op: "cutOut" } & CutOutParams)
  // Collapses tetrahedra/triangles below fraction × the per-kind median by
  // their shortest edge (see collapseSlivers.ts).
  | { op: "collapseSlivers"; fraction?: number }
  | { op: "scale"; sx: number; sy: number; sz: number; part?: string }
  | { op: "translate"; dx: number; dy: number; dz: number; part?: string }
  | { op: "rotate"; axis: Axis; angle: number; cx?: number; cy?: number; cz?: number; part?: string }
  // Displaces every node by scale * a Nodal vector field (see applyDisplacement.ts).
  | { op: "applyDisplacement"; variable: string; scale?: number }
  // Safety factor and utilisation fields from a stress tensor field (see limitCheck.ts).
  | {
      op: "limitCheck";
      variable: string;
      kind?: FieldBlockKind;
      layout: TensorLayout;
      shear?: TensorShear;
      measure?: LimitCheckMeasure;
      allowables?: Record<string, number>;
      propertiesAllowables?: Record<string, number>;
      cap?: number;
      safetyField?: string;
      utilisationField?: string;
    }
  // Re-express a vector or 3x3 tensor field in a user coordinate system (see transformField.ts).
  | {
      op: "transformField";
      variable: string;
      frame: CoordinateFrame;
      kind?: FieldBlockKind;
      layout?: TensorLayout;
      shear?: TensorShear;
      output?: string;
    }
  // Per-ply failure indices from a stress tensor field (see plyFailure.ts).
  | {
      op: "plyFailure";
      variable: string;
      kind?: FieldBlockKind;
      layout: TensorLayout;
      shear?: TensorShear;
      angles: number[];
      strengths: { Xt: number; Xc: number; Yt: number; Yc: number; S: number }[];
      prefix?: string;
    }
  | { op: "deleteSubModelPart"; path: string }
  | { op: "renameSubModelPart"; path: string; newName: string }
  | { op: "createSubModelPart"; parentPath: string; name: string }
  | { op: "moveSubModelPart"; path: string; newParentPath: string }
  | { op: "mergeSubModelParts"; sourcePath: string; targetPath: string }
  | { op: "addSubModelPartEntities"; path: string; kind: SmpEntityKind; ids: number[]; closure?: boolean }
  | { op: "removeSubModelPartEntities"; path: string; kind: SmpEntityKind; ids: number[] }
  | { op: "writeMeshSizeFields"; target: MeshSizeTarget }
  | { op: "setElementRadius"; value: number; mode: RadiusMode; target?: string }
  // Properties authoring (propertyOps.ts) — pure, sync, native. Never writes a
  // field: a Properties value and an Elemental CROSS_AREA are two sources of
  // truth, and the beam renderer reads the former by design (see beamElements.ts).
  | { op: "setProperty"; propertyId: number; name: string; value: PropertyValue }
  | { op: "createProperty"; id?: number; name?: string; value?: PropertyValue }
  | { op: "cloneProperty"; propertyId: number; newId?: number }
  | { op: "deleteProperty"; propertyId: number }
  // `kind`+`ids` or `part` scope the rewrite; Geometries carry no propertyIds
  // and are refused (flat fields rather than a nested scope: recipes are JSON).
  | { op: "assignProperty"; propertyId: number; kind?: EntityKind; ids?: number[]; part?: string }
  // A SubModelPart built from what is selected: explicit per-kind id lists
  // (the webview's picks) or a `seed` predicate resolved AGAINST the model at
  // apply time (the headless/recipe spelling — also what makes the op
  // chainable inside one mesh_transform array). Exactly one must resolve to
  // something, or the op is a noop by name rather than an empty part.
  | {
      op: "createSubModelPartFromSelection";
      parentPath: string;
      name: string;
      elements?: number[];
      conditions?: number[];
      geometries?: number[];
      /** Extra NODE ids picked directly (explicit picks only; not combinable with a seed). */
      nodes?: number[];
      seed?: SelectionSeed;
    }
  // DELETE the selected entities (the complement of a selection-driven export:
  // the same restrictToCells machinery, run with keep = universe − ids, so
  // conditions on surviving ground stay, constraints vanish with their nodes,
  // fields slice and SubModelParts narrow — the shipped rules, not new ones).
  | {
      op: "deleteEntities";
      elements?: number[];
      conditions?: number[];
      geometries?: number[];
    }
  | ({ op: "smooth" } & SmoothParams)
  | { op: "reorder"; method: ReorderMethod }
  | { op: "partition"; nparts: number; method?: PartitionMethod; createParts?: boolean }
  | ({ op: "segment" } & SegmentParams)
  | ({ op: "refinePatches" } & RefinePatchesParams)
  | { op: "linearize" }
  | { op: "refine"; levels?: number; select?: RefineSelector; round?: RoundOption; tie?: string[] }
  | { op: "simplexify" }
  | ({ op: "crop" } & CropParams)
  | ({ op: "fieldCalc" } & FieldCalcParams)
  | ({ op: "averageField" } & AverageFieldParams)
  // Field management (fieldManage.ts): native, sync, lossless.
  | ({ op: "renameField" } & RenameFieldParams)
  | ({ op: "keepFields" } & FieldSelectParams)
  | ({ op: "dropFields" } & FieldSelectParams)
  | ({ op: "conditionField" } & ConditionFieldParams)
  // Explicit kinematic-pressure -> Pa conversion with a supplied density (fieldDimensions.ts).
  | ({ op: "convertFieldUnits" } & ConvertFieldUnitsParams)
  // Native, sync: each Element's connected-component index as a field (see splitComponents.ts).
  | ({ op: "markComponents" } & MarkComponentsParams)
  // Adopting meshio++ ops (see adoptOp.ts): the result replaces the mesh.
  | ({ op: "repairSurface" } & RepairSurfaceParams)
  | ({ op: "repairLadder" } & RepairLadderParams)
  | ({ op: "repairStep" } & RepairStepParams)
  // Curved (quadratic) cells -> linear simplices, ADOPTED in place (see tessellate.ts).
  | ({ op: "tessellate" } & TessellateParams)
  // meshio++ surface/volume meshing, ADOPTED in place with an explicit cell-identity policy (see meshing.ts).
  | ({ op: "surfaceRemesh" } & SurfaceRemeshParams)
  | ({ op: "volumeMesh" } & VolumeMeshParams)
  | ({ op: "optimizeVolume" } & OptimizeVolumeParams)
  | ({ op: "adaptVolume" } & AdaptVolumeParams)
  | ({ op: "adaptSurface" } & AdaptSurfaceParams)
  // Edge-collapse simplification (decimate.ts): meshio++ returnMaps rebuilds surviving ids/kinds/fields/parts natively.
  | ({ op: "decimate" } & DecimateOpParams)
  // meshio++ as an ORACLE (see curvature.ts): per-node curvature fields, cells untouched.
  | ({ op: "curvature" } & CurvatureParams)
  // meshio++ 18.0.0 oracles: wall thickness per facet (thickness.ts) and a region picked by geometry / data / a grown patch (selectRegion.ts).
  | ({ op: "thickness" } & ThicknessParams)
  | ({ op: "selectRegion" } & SelectRegionParams)
  // meshio++ 18.1.0 oracles (meshio181.ts): untangle, morph, registerRigid, geodesicDistance, laplacianEigenmodes, convertCoordinates, prepareMetric.
  | Op181Record
  // Coordinate-only meshio++ oracles (see deform.ts). shrinkwrap names its
  // target surface exactly like sdfDistance: a file, a SubModelPart of this
  // mesh, or its own skin — exactly one.
  | ({ op: "shrinkwrap"; path?: string; part?: string; skin?: boolean } & ShrinkwrapParams)
  | ({ op: "sobolevDeform" } & SobolevParams)
  // Moves CAD-tagged surface nodes back onto the B-rep of `path` (a .cad.json or STEP/IGES file); see projectCad.ts.
  | ({ op: "projectToCad"; path: string } & ProjectToCadParams)
  // Compares one of THIS mesh's fields with the same field of another file and
  // writes <base>_DIFF/_ABS/_REL (see meshCompare.ts). Async: it reads the file.
  | ({ op: "compareField"; path: string } & CompareFieldParams)
  // A global (scalar) variable: one reduction of a field's values, stored as
  // a SPEC on `model.globals` (see globalReduce.ts) and recomputed from the
  // current fields by every formula scope — never a stored value that could
  // go stale. Sync: reductions are one O(n) pass over values already in hand.
  | { op: "reduceField"; variable: string; kind: FieldBlockKind; reduction: GlobalReduction; output: string }
  | ({ op: "fieldGradient" } & GradientParams)
  | ({ op: "fieldHessian" } & HessianParams)
  | ({ op: "estimateError" } & ErrorEstimateParams)
  // `path`/`part`/`skin` mirror remesh's `distanceSurfacePath`/
  // `distanceSurfacePart`/`distanceSurfaceSkin` split and are mutually
  // exclusive for the same reason: `path` reads a second file off disk, `part`
  // extracts a SubModelPart already in THIS model (extractSubModelPart — no
  // file, no I/O), `skin` is the mesh's own exterior skin (the one File ▸
  // Export skin… writes — see skinDistanceSurface). Exactly one is required.
  | ({ op: "sdfDistance"; path?: string; part?: string; skin?: boolean } & SdfParams)
  | ({ op: "transferField"; path: string } & TransferFieldParams)
  | ({ op: "renumber" } & RenumberParams)
  // Multi-point constraints (roadmap item 23). `addHangingNodeConstraints` ties every
  // hanging node of a hexahedral/quad mesh to its edge or face masters.
  | { op: "addHangingNodeConstraints"; variables?: string[] }
  | { op: "createConstraint"; slave: number; masters: number[]; weights: number[]; variable: string; masterVariables?: string[]; constant?: number; part?: string }
  | { op: "deleteConstraint"; ids: number[] }
  // `path` is the pre-N-ary spelling, kept optional so an old recipe still
  // type-checks on its way through parseOpsJson; mergeSourcePaths resolves both.
  | ({ op: "mergeMesh"; paths?: string[]; path?: string } & MergeMeshParams)
  // Reassembles the other ranks of a distributed run by global id (mergePartitions.ts).
  | { op: "mergePartitions"; paths: string[] }
  // `distanceSurfacePath`/`distanceSurfacePart` are the two recipe-safe
  // spellings of RemeshParams' `distanceSurface` (an in-memory MdpaModel,
  // never persisted — see remesh.ts); `Omit` keeps that field itself
  // unreachable on a stored record. `distanceSurfacePath` reads a SECOND file
  // off disk (the split sdfDistance/transferField/mergeMesh already use);
  // `distanceSurfacePart` instead extracts a SubModelPart ALREADY IN the model
  // being remeshed (e.g. an existing skin/boundary group) via
  // `extractSubModelPart` — no second file needed. Mutually exclusive
  // (`validateParams` refuses both set); applyOpAsync resolves whichever is
  // given into a real model right before running. Kept for scripted/recipe
  // use (mesh_transform, an old saved recipe) even though the Remesh sidebar
  // form no longer offers a dedicated picker for either — the interactive
  // equivalent is computing a variable via the Variables panel (or
  // `sdfDistance` directly) and referencing it by name, which the `expr`
  // scope's field widening (see `remesh.ts`) already covers with no
  // remesh-specific wiring needed. `distanceSurfaceSkin` is the third
  // spelling: the model's own exterior skin (skinDistanceSurface).
  | ({
      op: "remesh";
      distanceSurfacePath?: string;
      distanceSurfacePart?: string;
      distanceSurfaceSkin?: boolean;
    } & Omit<
      RemeshParams,
      "distanceSurface"
    >)
  | ({ op: "levelset" } & LevelsetParams);

// OpName/OP_LABELS live in opLabels.ts (a fs/path-free leaf module) so the
// webview bundle can import them without pulling in this file's node:fs
// import; re-exported here so every existing import site is unaffected.
export type { OpName };
export { OP_LABELS };

/**
 * Ops that run through the (async, comparatively slow) MMG WASM pipeline.
 * They must go through applyOpAsync/replayOpsAsync, and the history keeps a
 * snapshot after them so undo/redo of later ops never re-runs the remesher.
 */
export function isAsyncOp(op: OpName): boolean {
  return ASYNC_OPS.has(op);
}

/**
 * Operations that run through WASM and must therefore be awaited.
 *
 * Two families, both async for the same mechanical reason (`applyOp` is
 * synchronous) but with different UX weight: the MMG ops are slow enough to
 * need live progress and cancellation, while the meshio++ ones are a single
 * in-process call with neither. They share the gate because the gate is about
 * awaitability, and it also earns them history snapshotting — worth having for
 * any op you would rather not re-run on every undo.
 */
const ASYNC_OPS = new Set<OpName>([
  "repairSurface",
  "repairLadder",
  "repairStep",
  "tessellate",
  "surfaceRemesh",
  "volumeMesh",
  "optimizeVolume",
  "adaptVolume",
  "adaptSurface",
  "decimate",
  "curvature",
  "thickness",
  ...OPS_181,
  "selectRegion",
  "shrinkwrap",
  "sobolevDeform",
  "projectToCad",
  "compareField",
  "remesh",
  "levelset",
  "smooth",
  "reorder",
  "partition",
  "segment",
  "refinePatches",
  "mergeMesh",
  "mergePartitions",
  "fieldGradient",
  "fieldHessian",
  "estimateError",
  "sdfDistance",
  "transferField",
]);

/** Live-progress + cancellation hooks threaded down to the MMG runner. */
export interface MmgRunOptions {
  onProgress?: MmgProgress;
  /** Honoured by the worker runner (thread terminated); the in-process default cannot abort a running WASM call. */
  signal?: AbortSignal;
  /**
   * Pass over the ASYNC_OPS during a replay instead of running them.
   *
   * Exists for stepping a VTK timeline: every frame change re-bases the history
   * and replays it, and re-running a remesh (or any meshio++ oracle) on every
   * arrow-key press would make the timeline unusable. The skipped ops stay in
   * the stack, marked, and a Re-apply runs them deliberately.
   */
  skipAsyncOps?: boolean;
  /**
   * Called with each op's own outcome as a replay walks the stack.
   *
   * `replayOpsAsync` has always computed this and thrown it away, which is why
   * a REDO could advance the cursor over an operation that no longer applies
   * without a word — unlike `replayOntoBase`, which marks every op it runs.
   * Optional and unread by every other caller, so `current()`'s contract is
   * unchanged for them.
   */
  onOutcome?: (index: number, rec: OpRecord, out: { noop?: boolean; message?: string }) => void;
}

/** How the MMG ops execute; swappable so the extension can run them in a worker thread. */
export type MmgRunner = (
  op: "remesh" | "levelset",
  model: MdpaModel,
  params: RemeshParams | LevelsetParams,
  opts?: MmgRunOptions
) => Promise<RemeshResult>;

let mmgRunner: MmgRunner = (op, model, params, opts) =>
  op === "remesh"
    ? remeshModel(model, params as RemeshParams, opts?.onProgress)
    : levelsetModel(model, params as LevelsetParams, opts?.onProgress);

/**
 * Replaces the in-process MMG runner (the default, used by plain-Node tests).
 * `extension.ts` installs the worker-thread client at activation so remeshes
 * never block the extension host and can be cancelled.
 */
export function configureMmgRunner(runner: MmgRunner): void {
  mmgRunner = runner;
}

/**
 * The one call site both MMG ops go through, so the status bar's engine line
 * (`engineActivity.ts`) sees every run — worker or in-process — without either
 * runner knowing about it.
 */
function runMmg(
  op: "remesh" | "levelset",
  model: MdpaModel,
  params: RemeshParams | LevelsetParams,
  opts?: MmgRunOptions
): Promise<RemeshResult> {
  return trackEngine("mmg", () => mmgRunner(op, model, params, opts));
}

/**
 * The meshio++ "oracle" and adopting operations: each is ONE synchronous wasm
 * call (plus native bookkeeping) that on the extension host freezes every
 * panel for its duration. They go through `OracleRunner` the same way MMG goes
 * through `MmgRunner`, so the extension can install a worker-thread client
 * (`oracleOpWorkerClient.ts`) that makes the progress bar's Cancel real while
 * plain Node (tests, the default) keeps running them in-process.
 *
 * Deliberately NOT in this set: `remesh`/`levelset` (their own `MmgRunner`) and
 * `mergeMesh` (native JS; its only wasm use is reading the files to merge).
 */
const ORACLE_OPS: ReadonlySet<OpName> = new Set<OpName>([
  "repairSurface",
  "repairLadder",
  "repairStep",
  "tessellate",
  "surfaceRemesh",
  "volumeMesh",
  "optimizeVolume",
  "adaptVolume",
  "adaptSurface",
  "decimate",
  "curvature",
  "thickness",
  ...OPS_181,
  "selectRegion",
  "shrinkwrap",
  "sobolevDeform",
  "projectToCad",
  "compareField",
  "smooth",
  "reorder",
  "partition",
  "segment",
  "refinePatches",
  "fieldGradient",
  "fieldHessian",
  "estimateError",
  "sdfDistance",
  "transferField",
]);

export function isOracleOp(op: string): boolean {
  return ORACLE_OPS.has(op as OpName);
}

/** The op names routed through `OracleRunner`, for tests and capability listings. */
export const ORACLE_OPS_FOR_TEST: readonly string[] = [...ORACLE_OPS];

/** How the oracle ops execute; swappable so the extension can run them in a worker thread. */
export type OracleRunner = (
  model: MdpaModel,
  rec: OpRecord,
  opts?: MmgRunOptions
) => Promise<OpOutcome>;

let oracleRunner: OracleRunner = (model, rec, opts) => applyOracleOp(model, rec, opts);

/**
 * Replaces the in-process oracle runner (the default, used by plain-Node
 * tests). `extension.ts` and the MCP server install the worker-thread client.
 */
export function configureOracleRunner(runner: OracleRunner): void {
  oracleRunner = runner;
}

/**
 * The one call site every oracle op goes through, so the status bar's engine
 * line sees each run (the worker has its own `engineActivity` singleton) and a
 * cancellation becomes the same "cancelled" no-op outcome MMG reports. Any
 * other failure propagates with its original message, as it always did.
 */
async function runOracle(model: MdpaModel, rec: OpRecord, opts?: MmgRunOptions): Promise<OpOutcome> {
  try {
    return await trackEngine("meshio", () => oracleRunner(model, rec, opts));
  } catch (err) {
    if (err instanceof Error && err.message === "cancelled") {
      return { model, noop: true, message: `${OP_LABELS[rec.op]} cancelled.` };
    }
    throw err;
  }
}

export interface OpApplied {
  model: MdpaModel;
  /** Nodes the preview should highlight (e.g. new quadratic mid nodes). */
  highlightNodes?: number[];
  /** True when the op left the model unchanged (nothing to do). */
  noop?: boolean;
}

/** A short summary of an op's effect for the result toast. */
export interface OpOutcome extends OpApplied {
  message?: string;
  /** What the message sums up, for a caller that acts on it. */
  details?: Record<string, unknown>;
}

/**
 * Whether a global output name survives into formula scopes: it must not
 * collide with a reserved sizing variable (h/x/y/z/stats/d) or with an
 * existing field name of any kind (fields win — per-entity lookup stays
 * primary). Mirrors the filter `remeshSizeExprVars` and `expressionSizes`
 * apply independently; kept here so the `reduceField` message can warn at
 * creation time instead of letting an unusable global pass silently (a global
 * exists ONLY for formulas, unlike a field, so silence would be worse).
 */
function isScopeUsableGlobalName(output: string, model: MdpaModel): boolean {
  const name = output.toLowerCase();
  if ([...SIZE_EXPR_VARIABLES, REMESH_DISTANCE_VAR].includes(name)) return false;
  return !model.fields.some((f) => f.variable.toLowerCase() === name);
}

/** Worker crash / cancellation → a noop outcome, shared by both MMG ops. */
function mmgFailureOutcome(op: "remesh" | "levelset", model: MdpaModel, err: unknown): OpOutcome {  const why = err instanceof Error ? err.message : String(err);
  return {
    model,
    noop: true,
    message: why === "cancelled" ? `${OP_LABELS[op]} cancelled.` : `${OP_LABELS[op]} failed: ${why}`,
  };
}

/**
 * Carries the pre-remesh model's data fields onto a successful MMG result
 * (remesh or levelset — both rebuild through `rebuildModel`, which returns
 * `fields: []`). Runs host-side in `applyOpAsync`, AFTER `mmgRunner` resolves,
 * so the worker thread only ever sees geometry and plain-Node/MCP callers get
 * the identical behavior through the default in-process runner. Nodal values
 * are barycentric-interpolated (exact for P1-on-simplex fields, bit-exact on
 * an identical mesh), cell values come from the containing source cell.
 *
 * Mapping failure degrades to the legacy drop message and can never fail (or
 * noop) a good remesh: the worst case is exactly yesterday's behavior. A
 * field-less source passes through untouched.
 */
async function withRemappedFields(
  prevModel: MdpaModel,
  outcome: OpOutcome,
  op: "remesh" | "levelset",
  opts?: MmgRunOptions
): Promise<OpOutcome> {
  if (outcome.noop || prevModel.fields.length === 0) return outcome;
  const product = op === "remesh" ? "remeshed" : "split";
  opts?.onProgress?.(`Mapping ${prevModel.fields.length} field(s) onto the ${product} mesh…`);
  const diagnostics: MdpaDiagnostic[] = [];
  try {
    const r = await remapFieldsOntoRemesh(outcome.model, prevModel, diagnostics);
    const tail: string[] = [];
    if (r.transferred.length > 0) {
      tail.push(
        `Mapped ${r.transferred.length} field(s) onto the new mesh ` +
          `(${r.transferred.map((t) => t.name).join(", ")}).`
      );
    }
    for (const d of r.dropped) tail.push(`Dropped ${d.name} (${d.reason}).`);
    if (r.fixedDropped) {
      tail.push("Nodal fixity flags were not carried (new nodes have no fixity).");
    }
    if (r.nearestFallbacks > 0) {
      tail.push(
        `${r.nearestFallbacks} node(s)/cell(s) took the nearest source value ` +
          `(outside any source cell — MMG only drifts the surface, so a large count means a bad mesh).`
      );
    }
    return {
      ...outcome,
      model: r.model,
      message: [outcome.message, ...tail].filter(Boolean).join(" "),
    };
  } catch (err) {
    const why = err instanceof Error ? err.message : String(err);
    return {
      ...outcome,
      message:
        `${outcome.message ?? ""} ${prevModel.fields.length} data field(s) were dropped ` +
        `(field mapping failed: ${why}).`,
    };
  }
}

/** True when a cell outside the part touches one of `scope`'s nodes. */
function sharedWithOutside(model: MdpaModel, scope: ReadonlySet<number>, path: string): boolean {
  const part = findSubModelPart(model, path);
  if (!part) return false;
  const inside = new Set<number>();
  const walk = (p: SubModelPart): void => {
    for (const id of p.elementIds) inside.add(id);
    for (const id of p.conditionIds) inside.add(id);
    for (const id of p.geometryIds) inside.add(id);
    p.children.forEach(walk);
  };
  walk(part);
  // Ids collide across kinds, so a per-kind check would be stricter; this is an advisory hint only.
  for (const block of model.blocks) {
    if (block.kind !== "Elements") continue;
    for (let c = 0; c < block.count; c++) {
      if (inside.has(block.entityIds[c])) continue;
      for (let k = 0; k < block.stride; k++) {
        if (scope.has(block.connectivity[c * block.stride + k])) return true;
      }
    }
  }
  return false;
}

/**
 * Applies a single operation to `model` (pure; input never mutated). `files`
 * holds the surface files a `round` option names, which `applyOpAsync` reads.
 */
export function applyOp(model: MdpaModel, rec: OpRecord, files?: ReadonlyMap<string, MdpaModel>): OpOutcome {
  switch (rec.op) {
    case "linearToQuadratic": {
      const r = linearToQuadratic(model);
      if (r.convertedCells === 0) return { model, noop: true, message: "No linear cells to convert." };
      const message = `Converted ${r.convertedCells} cell(s) to quadratic (+${r.addedNodes} node(s)).`;
      if (rec.round === undefined) return { model: r.model, highlightNodes: r.addedNodeIds, message };
      let rounding;
      try {
        rounding = findRounding(model, rec.round, files);
      } catch (err) {
        return { model, noop: true, message: err instanceof Error ? err.message : String(err) };
      }
      const curved = followSurfaces(model, r.model, rounding, true);
      return {
        model: curved.model,
        highlightNodes: r.addedNodeIds,
        message: `${message} ${describeRounding({ ...curved, labels: rounding.labels }, true)}`,
      };
    }
    case "removeOrphanNodes": {
      const r = removeOrphanNodes(model);
      if (r.removed === 0) return { model, noop: true, message: "No orphan nodes to remove." };
      return { model: r.model, message: `Removed ${r.removed} orphan node(s).` };
    }
    case "mergeNodes": {
      const r = mergeNodes(model, rec.tolerance);
      if (r.merged === 0) return { model, noop: true, message: "No coincident nodes to merge." };
      const dropped =
        r.constraintsDropped > 0
          ? ` Dropped ${r.constraintsDropped} constraint(s) the weld made self-referential.`
          : "";
      return { model: r.model, message: `Merged ${r.merged} coincident node(s).${dropped}` };
    }
    case "insertCrack": {
      try {
        const r = insertCrack(model, rec);
        return { model: r.model, message: describeCrack(r) };
      } catch (err) {
        return { model, noop: true, message: err instanceof Error ? err.message : String(err) };
      }
    }
    case "cutOut": {
      try {
        const { model: cut, ...details } = cutOut(model, rec);
        return { model: cut, message: describeCutOut({ model: cut, ...details }), details };
      } catch (err) {
        return { model, noop: true, message: err instanceof Error ? err.message : String(err) };
      }
    }
    case "sewBorders": {
      try {
        if (rec.list) return { model, noop: true, message: describePairs(findBorderPairs(model, rec.tolerance)) };
        const r = sewBorders(model, rec);
        const message = describeSewing(r);
        return r.joined === 0 ? { model, noop: true, message } : { model: r.model, message };
      } catch (err) {
        return { model, noop: true, message: err instanceof Error ? err.message : String(err) };
      }
    }
    case "collapseSlivers": {
      const r = collapseSlivers(model, { fraction: rec.fraction });
      if ("problem" in r) return { model, noop: true, message: r.problem };
      if (r.collapsed === 0) {
        const why = r.refused > 0 ? ` ${r.refused} candidate(s) refused (inversion or non-linear neighbourhood).` : "";
        return { model, noop: true, message: `No slivers below the threshold.${why}` };
      }
      const refused = r.refused > 0 ? ` ${r.refused} refused and counted.` : "";
      return { model: r.model, message: `Collapsed ${r.collapsed} sliver(s).${refused}` };
    }
    case "scale":
    case "translate":
    case "rotate": {
      let scope: Set<number> | undefined;
      let where = "";
      if (rec.part) {
        scope = subModelPartNodeIds(model, rec.part);
        if (!scope) return { model, noop: true, message: `SubModelPart "${rec.part}" not found.` };
        if (scope.size === 0) return { model, noop: true, message: `SubModelPart "${rec.part}" has no nodes.` };
        where = ` (${scope.size} node${scope.size === 1 ? "" : "s"} of "${rec.part}")`;
      }
      let out: MdpaModel;
      let what: string;
      if (rec.op === "scale") {
        out = scaleCoords(model, rec.sx, rec.sy, rec.sz, scope);
        what = `Scaled by (${rec.sx}, ${rec.sy}, ${rec.sz})`;
      } else if (rec.op === "translate") {
        out = translateCoords(model, rec.dx, rec.dy, rec.dz, scope);
        what = `Translated by (${rec.dx}, ${rec.dy}, ${rec.dz})`;
      } else {
        const cx = rec.cx ?? 0, cy = rec.cy ?? 0, cz = rec.cz ?? 0;
        out = rotateCoords(model, rec.axis, rec.angle, cx, cy, cz, scope);
        what = `Rotated ${rec.angle}° about ${rec.axis.toUpperCase()} through (${cx}, ${cy}, ${cz})`;
      }
      let note = "";
      if (scope && sharedWithOutside(model, scope, rec.part!)) {
        note = " Some moved nodes are shared with cells outside the part, which will stretch.";
      }
      return { model: out, message: `${what}${where}.${note}` };
    }
    case "applyDisplacement": {
      const r = applyDisplacementModel(model, { variable: rec.variable, scale: rec.scale });
      if ("problem" in r) return { model, noop: true, message: r.problem };
      return { model: r.model, message: r.result.summary };
    }
    case "limitCheck": {
      const r = limitCheckModel(model, {
        variable: rec.variable,
        kind: rec.kind,
        layout: rec.layout,
        shear: rec.shear,
        measure: rec.measure,
        allowables: rec.allowables,
        propertiesAllowables: rec.propertiesAllowables,
        cap: rec.cap,
        safetyField: rec.safetyField,
        utilisationField: rec.utilisationField,
      });
      if ("problem" in r) return { model, noop: true, message: r.problem };
      return { model: r.model, message: r.result.summary };
    }
    case "plyFailure": {
      const r = plyFailureModel(model, {
        variable: rec.variable,
        kind: rec.kind,
        layout: rec.layout,
        shear: rec.shear,
        angles: rec.angles,
        strengths: rec.strengths,
        prefix: rec.prefix,
      });
      if ("problem" in r) return { model, noop: true, message: r.problem };
      return { model: r.model, message: r.result.summary };
    }
    case "transformField": {
      const r = transformFieldModel(model, {
        variable: rec.variable,
        frame: rec.frame,
        kind: rec.kind,
        layout: rec.layout,
        shear: rec.shear,
        output: rec.output,
      });
      if ("problem" in r) return { model, noop: true, message: r.problem };
      return { model: r.model, message: r.result.summary };
    }
    case "deleteSubModelPart": {
      const r = deleteSubModelPart(model, rec.path);
      if (!r.deleted) return { model, noop: true, message: `SubModelPart "${rec.path}" not found.` };
      return { model: r.model, message: `Deleted SubModelPart "${rec.path}".` };
    }
    case "renameSubModelPart": {
      const r = renameSubModelPart(model, rec.path, rec.newName);
      if (!r.renamed) return { model, noop: true, message: `Could not rename SubModelPart "${rec.path}".` };
      return { model: r.model, message: `Renamed SubModelPart "${rec.path}" → "${rec.newName}".` };
    }
    case "createSubModelPart": {
      const r = createSubModelPart(model, rec.parentPath, rec.name);
      if (!r.created) return { model, noop: true, message: r.message ?? "Could not create the SubModelPart." };
      const where = rec.parentPath ? `"${rec.parentPath}"` : "the model";
      return { model: r.model, message: `Created SubModelPart "${rec.name}" under ${where}.` };
    }
    case "moveSubModelPart": {
      const r = moveSubModelPart(model, rec.path, rec.newParentPath);
      if (!r.moved) return { model, noop: true, message: r.message ?? "Could not move the SubModelPart." };
      // The propagation is Kratos' own AddNode behaviour, but it changes parts
      // the user did not name — so it is reported rather than done silently.
      const extra = r.propagated > 0 ? ` ${r.propagated} entity id(s) added to the new ancestors.` : "";
      return {
        model: r.model,
        message: `Moved "${rec.path}" under ${rec.newParentPath ? `"${rec.newParentPath}"` : "the model"}.${extra}`,
      };
    }
    case "regionAlgebra": return { model: combineSubModelParts(model, rec.operation, rec.inputs, rec.output), message: `Created ${rec.output} by ${rec.operation}.` };
    case "mergeSubModelParts": {
      const r = mergeSubModelParts(model, rec.sourcePath, rec.targetPath);
      if (!r.merged) return { model, noop: true, message: r.message ?? "Could not merge the SubModelParts." };
      const up = r.propagated > 0 ? `, ${r.propagated} added to its ancestors` : "";
      return {
        model: r.model,
        message: `Merged "${rec.sourcePath}" into "${rec.targetPath}" (+${r.gained} entity id(s)${up}).`,
      };
    }
    case "addSubModelPartEntities": {
      // `closure`: the entities' nodes ride in first (a part with elements but no
      // node list is unreadable to Kratos), exactly as createSubModelPartFromSelection does.
      let base = model;
      let nodesAdded = 0;
      if (rec.closure && rec.kind !== "nodes" && rec.kind !== "constraints") {
        const blockKind: EntityKind = rec.kind === "elements" ? "Elements" : rec.kind === "conditions" ? "Conditions" : "Geometries";
        const wanted = new Set(rec.ids);
        const nodeSet = new Set<number>();
        for (const b of model.blocks) {
          if (b.kind !== blockKind) continue;
          for (let c = 0; c < b.count; c++) {
            if (!wanted.has(b.entityIds[c])) continue;
            for (let k = 0; k < b.stride; k++) nodeSet.add(b.connectivity[c * b.stride + k]);
          }
        }
        if (nodeSet.size > 0) {
          const w = addSubModelPartEntities(model, rec.path, "nodes", Array.from(nodeSet).sort((a, b) => a - b));
          base = w.model;
          nodesAdded = w.changed;
        }
      }
      const r = addSubModelPartEntities(base, rec.path, rec.kind, rec.ids);
      if (r.changed === 0 && r.propagated === 0 && nodesAdded === 0) {
        return { model, noop: true, message: r.message ?? `"${rec.path}" already has those ${rec.kind}.` };
      }
      const extra = r.propagated > 0 ? `, ${r.propagated} added to its ancestors` : "";
      const nodeNote = nodesAdded > 0 ? ` (+${nodesAdded} node${nodesAdded === 1 ? "" : "s"} of their cells)` : "";
      return { model: r.model, message: `Added ${r.changed} ${rec.kind}${nodeNote} to "${rec.path}"${extra}.` };
    }
    case "removeSubModelPartEntities": {
      const r = removeSubModelPartEntities(model, rec.path, rec.kind, rec.ids);
      if (r.changed === 0 && r.propagated === 0) {
        return { model, noop: true, message: r.message ?? `"${rec.path}" has none of those ${rec.kind}.` };
      }
      const extra = r.propagated > 0 ? `, ${r.propagated} from its descendants` : "";
      return { model: r.model, message: `Removed ${r.changed} ${rec.kind} from "${rec.path}"${extra}.` };
    }
    case "writeMeshSizeFields": {
      const r = writeMeshSizeFields(model, rec.target);
      if (r.added === 0) return { model, noop: true, message: "No mesh-size fields to write." };
      const what =
        rec.target === "both" ? "NODAL_H + ELEMENT_H" : rec.target === "nodal" ? "NODAL_H" : "ELEMENT_H";
      return { model: r.model, message: `Wrote mesh-size field(s): ${what}.` };
    }
    case "setElementRadius": {
      const r = setElementRadius(model, rec.value, rec.mode, rec.target);
      if (r.changed === 0) {
        return {
          model,
          noop: true,
          message:
            rec.mode === "multiply"
              ? "No existing RADIUS to scale."
              : "No sphere (one-node) elements to set a radius on.",
        };
      }
      const where = rec.target ? ` in "${rec.target}"` : "";
      const what =
        rec.mode === "multiply" ? `scaled by ${rec.value}` : `set to ${rec.value}`;
      return {
        model: r.model,
        message: `Radius ${what} on ${r.changed} element(s)${where}${r.created ? " (field created)" : ""}.`,
      };
    }
    case "setProperty": {
      const r = setProperty(model, rec.propertyId, rec.name, rec.value);
      return r.changed ? { model: r.model, message: r.message ?? `Set ${rec.name} on Properties ${rec.propertyId}.` } : { model, noop: true, message: r.message };
    }
    case "createProperty": {
      const r = createProperty(model, rec);
      return r.changed ? { model: r.model, message: r.message ?? `Created Properties ${rec.id}.` } : { model, noop: true, message: r.message };
    }
    case "cloneProperty": {
      const r = cloneProperty(model, rec.propertyId, rec.newId);
      return r.changed ? { model: r.model, message: r.message } : { model, noop: true, message: r.message };
    }
    case "deleteProperty": {
      const r = deleteProperty(model, rec.propertyId);
      return r.changed ? { model: r.model, message: r.message } : { model, noop: true, message: r.message };
    }
    case "assignProperty": {
      const scope = rec.part ? { part: rec.part } : { kind: rec.kind as EntityKind, ids: rec.ids ?? [] };
      const r = assignProperty(model, scope, rec.propertyId);
      return r.changed ? { model: r.model, message: r.message } : { model, noop: true, message: r.message };
    }
    case "createSubModelPartFromSelection": {
      const { kinds, nodes: pickedNodes, reason } = resolveSelectionIds(model, rec);
      const total = kinds.Elements.length + kinds.Conditions.length + kinds.Geometries.length + (pickedNodes?.length ?? 0);
      if (total === 0) {
        return {
          model,
          noop: true,
          message: reason ?? "The selection resolved to no entities — nothing to put in a SubModelPart.",
        };
      }
      const created = createSubModelPart(model, rec.parentPath, rec.name);
      if (!created.created) return { model, noop: true, message: created.message ?? "Could not create the SubModelPart." };
      const childPath = rec.parentPath ? `${rec.parentPath}/${rec.name}` : rec.name;
      let withEntities = created.model;
      let added = 0;
      let propagated = 0;
      const KINDS: { kind: EntityKind; smp: SmpEntityKind }[] = [
        { kind: "Elements", smp: "elements" },
        { kind: "Conditions", smp: "conditions" },
        { kind: "Geometries", smp: "geometries" },
      ];
      // NODES first: a selection's node closure rides in as an extra kind so
      // the subset rule holds for the whole tree (Kratos' AddNode cascade
      // only pushes adds UP, and a part with elements but no node list is
      // unreadable by the mdpa reader).
      const nodeSet = new Set<number>(pickedNodes ?? []);
      for (const b of model.blocks) {
        const ids = kinds[b.kind];
        if (!ids.length) continue;
        const idSet = new Set(ids);
        for (let i = 0; i < b.count; i++) {
          if (!idSet.has(b.entityIds[i])) continue;
          for (let k = 0; k < b.stride; k++) nodeSet.add(b.connectivity[i * b.stride + k]);
        }
      }
      if (nodeSet.size > 0) {
        const w = addSubModelPartEntities(withEntities, childPath, "nodes", Array.from(nodeSet).sort((a, b) => a - b));
        propagated += w.propagated;
        withEntities = w.model;
      }
      for (const { kind, smp } of KINDS) {
        if (kinds[kind].length === 0) continue;
        const w = addSubModelPartEntities(withEntities, childPath, smp, kinds[kind]);
        added += w.changed;
        propagated += w.propagated;
        withEntities = w.model;
      }
      const where = rec.parentPath ? `"${rec.parentPath}"` : "the model";
      const parts = KINDS.filter((k) => kinds[k.kind].length > 0).map((k) => `${kinds[k.kind].length} ${k.smp}`).join(", ");
      const nodes = nodeSet.size > 0 ? `${nodeSet.size} node(s), ` : "";
      const up = propagated > 0 ? ` (+${propagated} added to its ancestors)` : "";
      return { model: withEntities, message: `Created SubModelPart "${rec.name}" under ${where} from the selection — ${nodes}${added} entities (${parts})${up}.` };
    }
    case "deleteEntities": {
      // Nothing explicit = illegal, caught at the record level; ids not in the
      // mesh are counted so a stale explicit set is visible rather than silent.
      const clean = (xs?: number[]) => (Array.isArray(xs) ? xs.filter((v) => Number.isFinite(v)) : []);
      const asked = { Elements: clean(rec.elements), Conditions: clean(rec.conditions), Geometries: clean(rec.geometries) };
      const total = asked.Elements.length + asked.Conditions.length + asked.Geometries.length;
      if (total === 0) return { model, noop: true, message: "No entity ids to delete." };
      const universes = entityUniverses(model);
      const before: Record<EntityKind, number> = { Elements: 0, Conditions: 0, Geometries: 0 };
      let matched = 0;
      for (const kind of ["Elements", "Conditions", "Geometries"] as EntityKind[]) {
        for (const id of asked[kind]) if (universes[kind].has(id)) matched++;
      }
      if (matched === 0)
        return { model, noop: true, message: "None of the ids to delete is in the mesh — refresh the selection." };
      const r = deleteEntities(model, asked);
      const dropped: Record<EntityKind, number> = {
        Elements: countOfKind(model, "Elements") - countOfKind(r.model, "Elements"),
        Conditions: countOfKind(model, "Conditions") - countOfKind(r.model, "Conditions"),
        Geometries: countOfKind(model, "Geometries") - countOfKind(r.model, "Geometries"),
      };
      const parts = (["Elements", "Conditions", "Geometries"] as EntityKind[])
        .filter((k) => dropped[k] > 0 || asked[k].length > 0)
        .map((k) => `${dropped[k]}/${asked[k].length} ${k.toLowerCase()}`);
      const extra = r.droppedConstraints > 0 ? `, ${r.droppedConstraints} constraint(s) lost their nodes` : "";
      return {
        model: r.model,
        message: `Deleted ${matched} entity(ies) ${parts.length ? `(${parts.join(", ")})` : ""}${extra}.`,
      };
    }
    case "linearize": {
      const r = linearize(model);
      if (r.convertedCells === 0) return { model, noop: true, message: "No quadratic cells to linearize." };
      return {
        model: r.model,
        message:
          `Linearized ${r.convertedCells} cell(s) (-${r.removedNodes} node(s)).` +
          (r.droppedConstraints > 0
            ? ` Dropped ${r.droppedConstraints} constraint(s) on the removed mid-side nodes.`
            : ""),
      };
    }
    case "refine": {
      let hook: ReturnType<typeof roundingHook> | undefined;
      if (rec.round !== undefined) {
        try {
          hook = roundingHook(model, findRounding(model, rec.round, files));
        } catch (err) {
          return { model, noop: true, message: err instanceof Error ? err.message : String(err) };
        }
      }
      const r = refineModel(model, { levels: rec.levels ?? 1, select: rec.select, tie: rec.tie, afterLevel: hook?.afterLevel });
      if (r.refinedCells === 0) {
        return { model, noop: true, message: r.problem ?? "No cells could be refined." };
      }
      const parts = [
        rec.select && r.hangingNodes === undefined
          ? `Refined ${r.selectedCells} selected + ${r.refinedCells - r.selectedCells} closure cell(s)` +
            ` into ${r.producedCells} (+${r.addedNodes} node(s)), ${r.closurePasses} closure pass(es).`
          : `Refined ${r.refinedCells} cell(s) into ${r.producedCells} (+${r.addedNodes} node(s)).` +
            (rec.select && r.refinedCells > r.selectedCells
              ? ` ${r.refinedCells - r.selectedCells} of them were not selected: faces on the split cells, or neighbours that would differ by more than one level.`
              : ""),
      ];
      if (r.hangingNodes) {
        parts.push(
          `${r.hangingNodes} node(s) lie on the edges and faces of neighbours that were not split. They are tied to the ` +
            `corners there in ${r.tied!.join(", ")} (SubModelPart "${HANGING_PART}").`
        );
      }
      if (r.greenCells > 0) {
        parts.push(
          `${r.greenCells} transitional cell(s) are flagged REFINE_GREEN; a later refine splits ` +
            `them fully rather than partially again.`
        );
      }
      if (r.degeneratedToUniform) {
        parts.push("The closure grew the selection to every cell — this is uniform refinement.");
      }
      if (r.unresolvedSelectionIds > 0) {
        parts.push(
          `${r.unresolvedSelectionIds} id(s) in the selector's field name no cell of that kind.`
        );
      }
      // Computed since this op shipped and never surfaced — a block passed
      // through untouched is exactly what a reader needs to know about.
      if (r.skippedBlocks.length > 0) {
        parts.push(`Left untouched: ${r.skippedBlocks.join(", ")}.`);
      }
      if (hook) parts.push(describeRounding(hook.report));
      return { model: r.model, message: parts.join(" ") };
    }
    case "simplexify": {
      const r = simplexifyModel(model);
      if (r.splitCells === 0) return { model, noop: true, message: "No cells needed splitting into simplices." };
      return {
        model: r.model,
        message: `Split ${r.splitCells} cell(s) into ${r.producedSimplices} simplices.`,
      };
    }
    case "addHangingNodeConstraints": {
      const r = addHangingNodeConstraints(model, { variables: rec.variables });
      if (r.hanging === 0 && r.replaced === 0) {
        return { model, noop: true, message: "No hanging nodes found (hexahedra and quadrilaterals are examined) — nothing to tie." };
      }
      const chain = r.chained > 0 ? `, ${r.chained} resolved through another hanging node` : "";
      const again = r.replaced > 0 ? ` Replaced ${r.replaced} constraint(s) of an earlier run.` : "";
      return { model: r.model, message: `Tied ${r.hanging} hanging node(s) with ${r.constraints} constraint(s) in SubModelPart "HangingNodes"${chain}.${again}` };
    }
    case "createConstraint": {
      const r = createConstraintModel(model, rec);
      return { model: r.model, message: `Created constraint ${r.id} on ${rec.variable}: node ${rec.slave} ← ${rec.masters.length} master(s).` };
    }
    case "deleteConstraint": {
      const r = deleteConstraintsModel(model, rec.ids);
      if (r.deleted === 0) return { model, noop: true, message: "None of those constraint ids is defined." };
      return { model: r.model, message: `Deleted ${r.deleted} constraint(s).` };
    }
    case "renumber": {
      const r = renumberModel(model, rec);
      const parts: string[] = [];
      if (r.nodesRenumbered > 0) {
        parts.push(`${r.nodesRenumbered} node(s) (max id ${r.spans.nodes[0]} → ${r.spans.nodes[1]})`);
      }
      for (const kind of ["Elements", "Conditions", "Geometries"] as const) {
        const n = r.entitiesRenumbered[kind];
        if (n > 0) parts.push(`${n} ${kind.toLowerCase()} (max id ${r.spans[kind][0]} → ${r.spans[kind][1]})`);
      }
      if (r.constraintsRenumbered > 0) parts.push(`${r.constraintsRenumbered} constraint(s)`);
      if (parts.length === 0) {
        return { model, noop: true, message: "Ids are already consecutive — nothing to compact." };
      }
      const notes: string[] = [];
      if (r.danglingRefs > 0) notes.push(`${r.danglingRefs} dangling reference(s) dropped`);
      if (r.constraintsDropped > 0) {
        notes.push(`${r.constraintsDropped} constraint(s) dropped with their nodes`);
      }
      if (r.constraintIdsLeftUndefined > 0) {
        notes.push(
          `${r.constraintIdsLeftUndefined} constraint id(s) left as-is (no block defines them)`
        );
      }
      return {
        model: r.model,
        message: `Renumbered ${parts.join(" and ")}.${notes.length ? ` ${notes.join("; ")}.` : ""}`,
      };
    }
    case "crop": {
      const r = cropModel(model, rec);
      if (r.droppedCells === 0) return { model, noop: true, message: "Nothing outside the crop region." };
      return {
        model: r.model,
        message:
          `Kept ${r.keptCells} cell(s), dropped ${r.droppedCells} (-${r.removedNodes} node(s)).` +
          (r.droppedConstraints > 0
            ? ` Dropped ${r.droppedConstraints} constraint(s) reaching outside the region.`
            : ""),
      };
    }
    case "fieldCalc": {
      let checked;
      try {
        checked = rec.units ? checkFormulaUnits(model, rec.expr, rec.location, rec.units) : undefined;
      } catch (error) {
        return { model, noop: true, message: (error as Error).message };
      }
      const r = fieldCalcModel(model, checked ? { ...rec, expr: checked.expr } : rec);
      if (r.computed === 0) return { model, noop: true, message: "The expression produced no values." };
      const message = `Computed ${rec.output} for ${r.computed} entit(y/ies).`;
      if (!checked) return { model: r.model, message };
      // The new field carries its unit; an unchecked one records none.
      const dimensions = checked.exponents ? { exponents: checked.exponents } : undefined;
      return {
        model: { ...r.model, fields: r.model.fields.map((f) => (f.kind === rec.location && f.variable === rec.output && dimensions ? { ...f, dimensions } : f)) },
        message: `${message} ${unitSentence(checked)}`,
      };
    }
    case "averageField": {
      const r = averageField(model, rec);
      if (r.computed === 0) {
        return { model, noop: true, message: `No "${rec.variable}" field to average.` };
      }
      const to = rec.direction === "nodalToElemental" ? "Elemental" : "Nodal";
      return { model: r.model, message: `Averaged ${rec.variable} onto ${r.computed} ${to} record(s).` };
    }
    case "renameField": {
      const r = renameFieldModel(model, rec);
      if (!r.renamed) return { model, noop: true, message: r.message };
      return {
        model: r.model,
        message:
          `Renamed ${rec.kind}:${rec.variable} to ${rec.newName}.` +
          (r.globalsUpdated > 0 ? ` ${r.globalsUpdated} global reduction(s) now read the new name.` : ""),
      };
    }
    case "dropFields":
    case "keepFields": {
      const r = (rec.op === "dropFields" ? dropFieldsModel : keepFieldsModel)(model, rec);
      if (r.removed.length === 0) {
        return {
          model,
          noop: true,
          message:
            rec.op === "dropFields"
              ? `No field matched ${rec.variables.map((v) => `"${v}"`).join(", ")}.`
              : "Every field at that location is already in the keep list.",
        };
      }
      const tail: string[] = [];
      if (r.missing.length > 0) tail.push(`Not found: ${r.missing.join(", ")}.`);
      if (r.orphanedGlobals.length > 0) {
        tail.push(`${r.orphanedGlobals.length} global reduction(s) (${r.orphanedGlobals.join(", ")}) lost their source field.`);
      }
      return {
        model: r.model,
        message: [`Removed ${r.removed.length} field(s): ${r.removed.join(", ")}.`, ...tail].join(" "),
      };
    }
    case "markComponents": {
      const r = markComponentsModel(model, rec);
      if (r.components === 0) return { model, noop: true, message: "The mesh has no Elements to group." };
      if (r.components === 1) {
        return { model, noop: true, message: `The mesh is a single connected component (${r.sizes[0]} element(s)); nothing to mark.` + (r.looseNodes ? ` ${r.looseNodes} loose node(s) belong to no element.` : "") };
      }
      const top = r.sizes.slice(0, 5).join(", ") + (r.sizes.length > 5 ? ", …" : "");
      return {
        model: r.model,
        message:
          `Marked ${r.components} connected components in ${rec.output ?? "COMPONENT_INDEX"} (0 = the largest). Elements per component: ${top}.` +
          (r.isolated > 0 ? ` ${r.isolated} are isolated fragments (under ${100 * (rec.fragmentFraction ?? 0.01)}% of the largest).` : "") +
          (r.looseNodes ? ` ${r.looseNodes} loose node(s) belong to no element.` : ""),
      };
    }
    case "convertFieldUnits": {
      const r = convertFieldUnits(model.fields, rec);
      if (!r.changed) return { model, noop: true, message: r.message };
      return { model: { ...model, fields: r.fields }, message: r.message };
    }
    case "conditionField": {
      const r = conditionFieldModel(model, rec);
      if (r.conditioned === 0) return { model, noop: true, message: r.message };
      const rangeText =
        rec.mode === "clamp"
          ? ` to [${rec.lo ?? 0}, ${rec.hi ?? 1}]`
          : rec.mode === "normalize"
            ? ` onto [${rec.lo ?? 0}, ${rec.hi ?? 1}]`
            : " to zero mean and unit deviation";
      return {
        model: r.model,
        message:
          `${rec.mode === "clamp" ? "Clamped" : rec.mode === "normalize" ? "Normalized" : "Standardized"} ` +
          `${rec.kind}:${rec.variable}${rangeText}${(rec.scope ?? "component") === "magnitude" ? " by magnitude" : ""} ` +
          `(${r.conditioned} record(s)${rec.output ? ` → ${rec.output}` : ""}).` +
          (r.message ? ` ${r.message}` : ""),
      };
    }
    case "reduceField": {
      const spec: GlobalSpec = { variable: rec.variable, kind: rec.kind, reduction: rec.reduction };
      const value = computeGlobal(model, spec);
      if (!Number.isFinite(value)) {
        return { model, noop: true, message: `No usable "${rec.variable}" values to reduce.` };
      }
      const n = globalValueCount(model, spec);
      const globals = { ...(model.globals ?? {}), [rec.output]: spec };
      const tail = isScopeUsableGlobalName(rec.output, { ...model, globals })
        ? ""
        : ` Note: "${rec.output}" is not usable in formulas (reserved or shadowed name).`;
      return {
        model: { ...model, globals },
        message: `Computed ${rec.output} = ${value} (${rec.kind} ${rec.variable}, n=${n}).${tail}`,
      };
    }
    case "remesh":
    case "levelset":
    case "repairSurface":
    case "repairLadder":
    case "repairStep":
    case "tessellate":
    case "surfaceRemesh":
    case "volumeMesh":
    case "optimizeVolume":
    case "adaptVolume":
    case "adaptSurface":
    case "decimate":
    case "curvature":
    case "thickness":
    case "selectRegion":
    case "shrinkwrap":
    case "sobolevDeform":
    case "projectToCad":
    case "compareField":
    case "smooth":
    case "reorder":
    case "partition":
    case "segment":
    case "refinePatches":
    case "mergeMesh":
    case "mergePartitions":
    case "fieldGradient":
    case "fieldHessian":
    case "estimateError":
    case "sdfDistance":
    case "transferField":
      // Loud failure instead of a silent skip: these ops are async-only (WASM,
      // or in mergeMesh's case reading a second file off disk).
      throw new Error(`Operation "${rec.op}" must run through applyOpAsync.`);
    default: {
      if (is181Op((rec as { op: string }).op)) throw new Error(`Operation "${(rec as { op: string }).op}" must run through applyOpAsync.`);
      // Exhaustiveness guard for unknown op names coming from a loaded recipe.
      return { model, noop: true, message: `Unknown operation.` };
    }
  }
}

/** Applies a single operation, including the async MMG ones (pure; input never mutated). */
/**
 * The second surface an op works against, named one of three ways — `path`
 * reads a SECOND file off disk (mergeMesh's pattern, including its rule that an
 * unreadable file is a noop, never a throw), `part` extracts a SubModelPart
 * already in THIS model via `extractSubModelPart` (no file, no I/O), `skin` uses
 * the mesh's own exterior skin. The caller has already refused more or fewer
 * than one being set. `purpose` finishes the "not found" sentence.
 */
async function resolveSurfaceSource(
  model: MdpaModel,
  rec: { path?: string; part?: string; skin?: boolean },
  purpose: string
): Promise<{ surface: MdpaModel; from: string } | { failure: string }> {
  if (rec.path) {
    try {
      return { surface: await parseMergeSource(rec.path), from: `"${rec.path}"` };
    } catch (err) {
      const why = err instanceof Error ? err.message : String(err);
      return { failure: `Could not read "${rec.path}" (${why}).` };
    }
  }
  if (rec.skin) {
    const skin = skinDistanceSurface(model);
    if (!skin.surface) return { failure: skin.reason! };
    return { surface: skin.surface, from: "the mesh skin" };
  }
  const part = extractSubModelPart(model, rec.part!);
  if (!part) return { failure: `SubModelPart "${rec.part}" not found — nothing to ${purpose}.` };
  return { surface: part, from: `SubModelPart "${rec.part}"` };
}

export async function applyOpAsync(
  model: MdpaModel,
  rec: OpRecord,
  opts?: MmgRunOptions
): Promise<OpOutcome> {
  const out = isOracleOp(rec.op) ? await runOracle(model, rec, opts) : await applyAsyncOpInProcess(model, rec, opts);
  // The NURBS side channel (`model.nurbs`) describes the patches the SOURCE
  // file was sampled from; a mesh an operation changed is no longer their
  // sampling, so any applied non-oracle op drops it — the one funnel every
  // edit (UI history, replay, MCP mesh_transform) goes through, which is what
  // makes "never carried through ops" enforceable in one place. It matches
  // upstream's own contract: the side-channel writer "refuses a mesh moved or
  // edited since". Oracle ops only produce reports and a noop changed
  // nothing, so both keep the channel.
  if (out.model.nurbs && !isOracleOp(rec.op) && !out.noop) {
    delete out.model.nurbs;
  }
  // The polyhedra side channel (`model.polyhedra`) names the tetrahedra a read
  // polyhedron was decomposed into and the nodes it invented; it is only valid
  // while those cells and nodes are exactly as read. Unlike the NURBS channel
  // the oracle ops do NOT keep it (several of them adopt a new topology), so
  // it survives only the ops that cannot change a cell id, a node id or a
  // connectivity row.
  if (out.model.polyhedra && !out.noop && !preservesPolyhedra(rec)) {
    delete out.model.polyhedra;
  }
  return out;
}

/** Ops that leave every cell, node id and connectivity row alone (and move nodes rigidly or not at all). */
const POLYHEDRA_PRESERVING_OPS: ReadonlySet<string> = new Set([
  "fieldCalc", "averageField", "renameField", "keepFields", "dropFields", "conditionField",
  "convertFieldUnits", "reduceField", "writeMeshSizeFields", "setProperty", "createProperty", "cloneProperty",
]);
const POLYHEDRA_TRANSFORM_OPS: ReadonlySet<string> = new Set(["translate", "scale", "rotate", "applyDisplacement"]);

function preservesPolyhedra(rec: OpRecord): boolean {
  if (POLYHEDRA_PRESERVING_OPS.has(rec.op)) return true;
  // A scoped transform moves only some nodes, so a polyhedron straddling the scope would tear.
  return POLYHEDRA_TRANSFORM_OPS.has(rec.op) && !(rec as { part?: string }).part;
}

/**
 * Runs one oracle/adopting op in the CURRENT thread. This is what the default
 * `OracleRunner` calls and what `oracleOpWorker.ts` calls inside its thread;
 * it is not routed back through the runner, so a worker never spawns a worker.
 */
export async function applyOracleOp(
  model: MdpaModel,
  rec: OpRecord,
  opts?: MmgRunOptions
): Promise<OpOutcome> {
  if (!isOracleOp(rec.op)) throw new Error(`"${rec.op}" is not an oracle operation.`);
  return applyAsyncOpInProcess(model, rec, opts);
}

async function applyAsyncOpInProcess(
  model: MdpaModel,
  rec: OpRecord,
  opts?: MmgRunOptions
): Promise<OpOutcome> {
  if (is181Op(rec.op)) {
    return apply181(model, rec as Op181Record, { loadTarget: parseMergeSource });
  }
  switch (rec.op) {
    case "refine":
    case "linearToQuadratic": {
      const files = new Map<string, MdpaModel>();
      for (const p of roundingFiles(rec.round)) {
        try {
          files.set(p, await parseMergeSource(p));
        } catch (err) {
          return { model, noop: true, message: `Could not read "${p}" (${err instanceof Error ? err.message : String(err)}).` };
        }
      }
      return applyOp(model, rec, files);
    }
    case "mergePartitions": {
      const pieces: PartitionPiece[] = [];
      for (const p of rec.paths) {
        try {
          pieces.push({ model: await parseMergeSource(p), name: smpNameFromPath(p) });
        } catch (err) {
          // Unlike a merge, a missing rank would silently leave a hole.
          return { model, noop: true, message: `Could not read "${p}" (${err instanceof Error ? err.message : String(err)}); nothing was merged.` };
        }
      }
      try {
        const r = mergePartitions({ model, name: "open mesh" }, pieces);
        if (r.addedNodes === 0 && r.addedCells === 0) return { model, noop: true, message: "The partition file(s) add nothing to this mesh." };
        const notes = r.diagnostics.length ? ` ${r.diagnostics.map((d) => d.message).join(" ")}` : "";
        return {
          model: r.model,
          message: `Reassembled ${rec.paths.length + 1} partitions: added ${r.addedCells} cell(s) and ${r.addedNodes} node(s); ${r.sharedNodes} interface node(s) and ${r.duplicateEntities} duplicated cell(s) kept once.${notes}`,
        };
      } catch (err) {
        return { model, noop: true, message: err instanceof Error ? err.message : String(err) };
      }
    }
    case "mergeMesh": {
      const paths = mergeSourcePaths(rec);
      if (paths.length === 0) return { model, noop: true, message: "No file to merge." };
      const sources: MergeSource[] = [];
      const failed: string[] = [];
      for (const p of paths) {
        try {
          sources.push({ model: await parseMergeSource(p), name: smpNameFromPath(p) });
        } catch (err) {
          const why = err instanceof Error ? err.message : String(err);
          failed.push(`"${p}" (${why})`);
        }
      }
      // A file we cannot read is a noop, never a throw — but one bad file out of
      // several should not discard the ones that did read.
      if (sources.length === 0) {
        return { model, noop: true, message: `Could not read ${failed.join("; ")}` };
      }
      const r = mergeManyModels(model, sources, rec);
      if (r.addedNodes === 0 && r.addedCells === 0) {
        return { model, noop: true, message: "The file(s) to merge were empty." };
      }
      const from =
        paths.length === 1 ? `"${paths[0]}"` : `${r.wrapperPaths.length} file(s)`;
      const weld = r.welded > 0 ? `, welded ${r.welded} coincident node(s)` : "";
      const skipped = r.skipped > 0 ? ` ${r.skipped} empty file(s) skipped.` : "";
      const unread = failed.length > 0 ? ` Could not read ${failed.join("; ")}.` : "";
      return {
        model: r.model,
        message:
          `Merged ${r.addedCells} cell(s) and ${r.addedNodes} node(s) from ${from}${weld}.` +
          `${skipped}${unread}`,
      };
    }
    case "sdfDistance": {
      // Resolved one of two ways, mirroring remesh's distanceSurfacePath /
      // distanceSurfacePart split: `path` reads a SECOND file off disk —
      // mergeMesh's pattern, including its rule that an unreadable file is a
      // noop, never a throw; `part` instead extracts a SubModelPart already
      // in THIS model (e.g. an existing skin/boundary group) via
      // `extractSubModelPart` — no file, no I/O; `skin` measures to the mesh's
      // own exterior skin. `validateParams` already refused more/fewer than
      // one being set.
      const resolved = await resolveSurfaceSource(model, rec, "measure distance to");
      if ("failure" in resolved) return { model, noop: true, message: resolved.failure };
      const { surface, from } = resolved;
      const r = await sdfFieldModel(model, surface, rec);
      if (!r.output) return { model, noop: true, message: "Nothing to measure." };
      const banded = r.numBanded > 0 ? `, ${r.numBanded} clamped by the band` : "";
      return {
        model: r.model,
        message:
          `Computed ${r.output} from ${from} — ${r.numInside} of ` +
          `${model.nodeCount} node(s) inside${banded}.`,
      };
    }
    case "transferField": {
      let source: MdpaModel;
      try {
        source = await parseMergeSource(rec.path);
      } catch (err) {
        const why = err instanceof Error ? err.message : String(err);
        return { model, noop: true, message: `Could not read "${rec.path}" (${why}).` };
      }
      const diagnostics: MdpaDiagnostic[] = [];
      const r = await transferFieldModel(model, source, rec, diagnostics);
      if (r.transferred.length === 0) {
        const why =
          r.dropped.length > 0
            ? ` ${r.dropped.length} array(s) did not survive the internal ` +
              `simplexification and were dropped: ${r.dropped.join(", ")}.`
            : "";
        return { model, noop: true, message: `No field was transferred.${why}` };
      }
      const lost =
        r.dropped.length > 0 ? ` Dropped ${r.dropped.join(", ")} (entity count changed).` : "";
      const n = (v: number) => (Number.isFinite(v) ? Number(v.toPrecision(4)).toString() : "none");
      const ranges = r.report
        .map((x) => {
          const base =
            x.preserve === "total"
              ? `${x.variable} total ${n(x.sourceTotal)} → ${n(x.targetTotal)} (range ${n(x.min)}…${n(x.max)})`
              : `${x.variable} ${n(x.sourceMin)}…${n(x.sourceMax)} → ${n(x.min)}…${n(x.max)}`;
          const cov = x.uncovered ? ` (${x.uncovered} of ${x.total} without source)` : "";
          const hint =
            x.preserve === "range" && x.suggestedPreserve === "total"
              ? ` [tip: use preserve="total" if this is a source/mass quantity]`
              : "";
          return `${base}${cov}${hint}`;
        })
        .join("; ");
      return {
        model: r.model,
        message: `Transferred ${r.transferred.join(", ")} from "${rec.path}". ${ranges}.${lost}`,
      };
    }
    case "levelset":
      try {
        const outcome = await runMmg(rec.op, model, rec, opts);
        return await withRemappedFields(model, outcome, rec.op, opts);
      } catch (err) {
        return mmgFailureOutcome("levelset", model, err);
      }
    case "remesh": {
      // A distance surface is resolved here, one of two ways, and folded into
      // the RemeshParams bundle that crosses (possibly into the worker thread)
      // as one unit, since MmgRunner takes a single serializable `params`. The
      // resolved model is never written back onto `rec`, so a saved recipe
      // still only ever carries `distanceSurfacePath`/`distanceSurfacePart`.
      // `distanceSurfacePath` reads a SECOND file off disk — mergeMesh's
      // pattern, including its rule: an unreadable file is a noop, never a
      // throw. `distanceSurfacePart` instead extracts a SubModelPart already
      // in the CURRENT model (e.g. an existing skin/boundary group) via
      // `extractSubModelPart` — no file, no I/O, and the same "not found is a
      // noop" rule applies since `validateParams` already refused both being
      // set at once.
      let params: RemeshParams = rec;
      if (rec.distanceSurfacePath) {
        try {
          params = { ...rec, distanceSurface: await parseMergeSource(rec.distanceSurfacePath) };
        } catch (err) {
          const why = err instanceof Error ? err.message : String(err);
          return { model, noop: true, message: `Could not read "${rec.distanceSurfacePath}" (${why}).` };
        }
      } else if (rec.distanceSurfacePart) {
        const surface = extractSubModelPart(model, rec.distanceSurfacePart);
        if (!surface) {
          return {
            model,
            noop: true,
            message: `SubModelPart "${rec.distanceSurfacePart}" not found — nothing to measure distance to.`,
          };
        }
        params = { ...rec, distanceSurface: surface };
      } else if (rec.distanceSurfaceSkin) {
        const skin = skinDistanceSurface(model);
        if (!skin.surface) return { model, noop: true, message: skin.reason! };
        params = { ...rec, distanceSurface: skin.surface };
      }
      try {
        const outcome = await runMmg("remesh", model, params, opts);
        return await withRemappedFields(model, outcome, "remesh", opts);
      } catch (err) {
        return mmgFailureOutcome("remesh", model, err);
      }
    }
    case "shrinkwrap": {
      const resolved = await resolveSurfaceSource(model, rec, "project onto");
      if ("failure" in resolved) return { model, noop: true, message: resolved.failure };
      const r = await shrinkwrapModel(model, resolved.surface, rec);
      if (r.message) return { model, noop: true, message: r.message };
      if (r.numProjected === 0) {
        return {
          model,
          noop: true,
          message: `No node was projected (${r.numMissed} beyond the maximum distance, ${r.numSkipped} not selected to move).`,
        };
      }
      const parts = [
        `Projected ${r.numProjected} node(s) onto ${resolved.from} (a projection, not a collision-free fit); ` +
          `max displacement ${r.maxDisplacement.toPrecision(4)}.`,
      ];
      if (r.numMissed > 0) parts.push(`${r.numMissed} node(s) beyond the maximum distance were left in place.`);
      if (r.numSkipped > 0) parts.push(`${r.numSkipped} node(s) not selected to move.`);
      if (!r.targetWatertight && (rec.offset ?? 0) !== 0) {
        parts.push("The target is not closed, so a non-zero offset may land on different sides near its defects.");
      }
      const inv = describeInverted(r.inverted);
      if (inv) parts.push(inv);
      return { model: r.model, message: parts.join(" ") };
    }
    case "compareField": {
      let other: MdpaModel;
      try {
        other = await parseMergeSource(rec.path);
      } catch (err) {
        const why = err instanceof Error ? err.message : String(err);
        return { model, noop: true, message: `Could not read "${rec.path}" (${why}).` };
      }
      const r = await compareFieldModel(model, other, rec);
      if (r.written.length === 0) return { model, noop: true, message: r.message ?? "Nothing to compare." };
      const c = r.comparison!;
      const how = (rec.correspondence ?? "id") === "spatial" ? "sampled at this mesh's nodes" : "by id";
      const parts = [
        `Compared ${rec.kind}:${rec.variable} with "${rec.path}" (${how}): ${c.compared} entit(y/ies) compared, ` +
          `max |a−b| = ${c.maxAbs.toPrecision(4)}${c.worstId !== undefined ? ` (id ${c.worstId})` : ""}, ` +
          `RMS ${c.rms.toPrecision(4)}, mean ${c.meanAbs.toPrecision(4)}` +
          (c.maxRel > 0 ? `, max relative ${c.maxRel.toPrecision(4)}` : "") + ".",
      ];
      if ((rec.atol ?? 0) > 0 || (rec.rtol ?? 0) > 0) {
        parts.push(`${c.exceeding} outside the tolerance (atol ${rec.atol ?? 0}, rtol ${rec.rtol ?? 0}).`);
      }
      if (r.uncovered > 0) {
        parts.push(`${r.uncovered} entit(y/ies) of this mesh have no counterpart and are left as gaps, not 0.`);
      }
      if (c.onlyInBIds > 0) parts.push(`${c.onlyInBIds} value(s) exist only in the other mesh.`);
      if (r.message) parts.push(r.message);
      parts.push(`Wrote ${r.written.map((w) => w.replace(/^[A-Za-z]+:/, "")).join(", ")}.`);
      return { model: r.model, message: parts.join(" ") };
    }
    case "projectToCad": {
      let brepModel: MdpaModel;
      try {
        brepModel = await parseMergeSource(rec.path);
      } catch (err) {
        const why = err instanceof Error ? err.message : String(err);
        return { model, noop: true, message: `Could not read "${rec.path}" (${why}).` };
      }
      if (!brepModel.nurbs || brepModel.nurbs.format !== "cad_json") {
        return {
          model,
          noop: true,
          message: `"${rec.path}" carries no CAD B-rep (it must be a .cad.json, or a STEP/IGES file read on the full build).`,
        };
      }
      const r = await projectToCadModel(model, { info: brepModel.nurbs.info }, rec);
      if (r.message) return { model, noop: true, message: r.message };
      if (r.numProjected === 0) {
        return { model, noop: true, message: `No node was projected (${r.numTooFar} too far, ${r.numFailed} failed, ${r.numHeld} not selected to move).` };
      }
      return { model: r.model, message: describeProjectToCad(r, `"${rec.path}"`) };
    }
    case "sobolevDeform": {
      const r = await sobolevDeformModel(model, rec);
      if (r.message) return { model, noop: true, message: r.message };
      if (!(r.maxDisplacement > 0)) {
        return { model, noop: true, message: "The smoothed displacement is zero everywhere, so nothing moved." };
      }
      const parts = [
        `Deformed by "${rec.variable}" (length scale ${rec.lengthScale}): ` +
          (rec.lengthScale === 0
            ? "applied unfiltered"
            : `${r.numIterations} iteration(s), relative residual ${r.residual.toExponential(2)}`) +
          `; max displacement ${r.maxDisplacement.toPrecision(4)}.`,
      ];
      if (!r.converged) {
        parts.push(
          `Did NOT converge (relative residual ${r.residual.toExponential(2)}): the last iterate was kept — raise max iterations or lower the length scale.`
        );
      }
      if (r.numFixed > 0) parts.push(`${r.numFixed} node(s) pinned.`);
      if (r.numIsolated > 0) parts.push(`${r.numIsolated} node(s) in no top-dimensional cell received their raw displacement.`);
      if (r.numUncovered > 0) parts.push(`${r.numUncovered} node(s) had no value in the field and moved by 0.`);
      const inv = describeInverted(r.inverted);
      if (inv) parts.push(inv);
      return { model: r.model, message: parts.join(" ") };
    }
    case "curvature": {
      const r = await curvatureModel(model, rec);
      if (r.written.length === 0) {
        return { model, noop: true, message: r.message ?? "Every node's curvature is undefined (boundary or unreferenced nodes)." };
      }
      const range = (key: string): string => {
        const s = r.stats[key];
        return s && s.count > 0 ? `[${s.min.toPrecision(4)}, ${s.max.toPrecision(4)}]` : "undefined";
      };
      const prefix = rec.outputPrefix ?? "CURVATURE";
      const parts = [`Wrote ${r.written.map((k) => k.replace(/^Nodal:/, "")).join(", ")}.`];
      if (r.stats[`Nodal:${prefix}_MEAN`]) parts.push(`Mean curvature ∈ ${range(`Nodal:${prefix}_MEAN`)}.`);
      if (r.stats[`Nodal:${prefix}_GAUSSIAN`]) parts.push(`Gaussian curvature ∈ ${range(`Nodal:${prefix}_GAUSSIAN`)}.`);
      const gb = gaussBonnetResidual(r);
      if (gb !== undefined) {
        parts.push(
          `Gauss–Bonnet: Σ angle defect = ${r.totalAngleDefect.toPrecision(6)} vs 2πχ = ${(2 * Math.PI * r.eulerCharacteristic).toPrecision(6)}.`
        );
      }
      parts.push(...r.warnings);
      return { model: r.model, message: parts.join(" ") };
    }
    case "surfaceRemesh": {
      const r = await surfaceRemeshModel(model, rec);
      return r.changed ? { model: r.model, message: r.message } : { model, noop: true, message: r.message };
    }
    case "volumeMesh": {
      const r = await volumeMeshModel(model, rec);
      return r.changed ? { model: r.model, message: r.message } : { model, noop: true, message: r.message };
    }
    case "optimizeVolume": {
      const r = await optimizeVolumeModel(model, rec);
      return r.changed ? { model: r.model, message: r.message } : { model, noop: true, message: r.message };
    }
    case "adaptVolume": {
      const { op: _op, ...params } = rec;
      const r = await adaptVolumeModel(model, params);
      return r.changed ? { model: r.model, message: r.message } : { model, noop: true, message: r.message };
    }
    case "adaptSurface": {
      const { op: _op, ...params } = rec;
      const r = await adaptSurfaceModel(model, params);
      return r.changed ? { model: r.model, message: r.message } : { model, noop: true, message: r.message };
    }
    case "decimate": {
      const { op: _op, mode, ...params } = rec;
      const r = mode === "volume" ? await decimateVolumeModel(model, params) : await decimateModel(model, params);
      if (r.facesAfter >= r.facesBefore) {
        return { model, noop: true, message: `No collapses applied (kept ${r.facesBefore} cell(s)).${r.warnings.length ? " " + r.warnings.join(" ") : ""}` };
      }
      const pct = Math.round(r.reduction * 1000) / 10;
      const note = r.warnings.length ? ` ${r.warnings.join(" ")}` : "";
      return {
        model: r.model,
        message: `Decimated ${r.facesBefore} -> ${r.facesAfter} cell(s) (-${pct}%, rel. error ${r.relativeError.toPrecision(3)}).${note}`,
      };
    }
    case "tessellate": {
      const r = await tessellateModel(model, rec);
      return r.changed ? { model: r.model, message: r.message } : { model, noop: true, message: r.message };
    }
    case "repairSurface": {
      const r = await repairSurfaceModel(model, rec);
      if (!r.changed) return { model, noop: true, message: r.message };
      return { model: r.model, message: r.message };
    }
    case "repairLadder": {
      const r = await repairLadderModel(model, rec);
      if (!r.changed) return { model, noop: true, message: r.message };
      return { model: r.model, message: r.message };
    }
    case "repairStep": {
      const r = await repairStepModel(model, rec);
      if (!r.changed) return { model, noop: true, message: r.message };
      return { model: r.model, message: r.message };
    }
    case "smooth": {
      const r = await smoothModel(model, rec);
      if (r.numNodesMoved === 0) {
        return { model, noop: true, message: "No nodes could be moved (all pinned)." };
      }
      const skipped = r.numSkippedInversion > 0
        ? `, ${r.numSkippedInversion} move(s) skipped to avoid inverting a cell`
        : "";
      return {
        model: r.model,
        message:
          `Smoothed ${r.numNodesMoved} node(s), max displacement ` +
          `${r.maxDisplacement.toPrecision(3)}${skipped}.`,
      };
    }
    case "fieldGradient": {
      const r = await gradientFieldModel(model, rec);
      if (!r.output) {
        return { model, noop: true, message: `No "${rec.variable}" field to differentiate.` };
      }
      // NaN rows and least-squares fallbacks are reported rather than hidden: a
      // partly-NaN field looks clean in the field picker and is not.
      const notes: string[] = [];
      if (r.numSkipped > 0) notes.push(`${r.numSkipped} cell(s) could not be differentiated`);
      if (r.numFallback > 0) notes.push(`${r.numFallback} fell back to Green-Gauss`);
      return {
        model: r.model,
        message:
          `Computed ${r.output} (${r.components} component(s))` +
          (notes.length > 0 ? ` — ${notes.join(", ")}` : "") +
          ".",
      };
    }
    case "fieldHessian": {
      const r = await hessianFieldModel(model, rec);
      if (!r.output) {
        return { model, noop: true, message: `No "${rec.variable}" field to differentiate.` };
      }
      // Same honesty as fieldGradient: a partly-NaN field looks clean in the
      // field picker, and the composition falls back on a poor neighbourhood.
      const notes: string[] = [];
      if (r.numSkipped > 0) notes.push(`${r.numSkipped} node(s) could not be differentiated`);
      if (r.numFallback > 0) notes.push(`${r.numFallback} fell back to Green-Gauss`);
      return {
        model: r.model,
        message:
          `Computed ${r.output} (${r.components} component(s))` +
          (notes.length > 0 ? ` — ${notes.join(", ")}` : "") +
          ".",
      };
    }
    case "estimateError": {
      const r = await estimateErrorModel(model, rec);
      if (!r.output) {
        return { model, noop: true, message: `No "${rec.variable}" field to estimate from.` };
      }
      if (r.relativeErrorPercent !== undefined) {
        return {
          model: r.model,
          message:
            `Computed ${r.output}; relative energy-norm error ${r.relativeErrorPercent.toFixed(2)}%` +
            ` (${r.numSkipped} skipped). ${r.advice ?? ""}`.trim(),
        };
      }
      const notes: string[] = [];
      if (r.marked) notes.push(`${r.numMarked} cell(s) marked as ${r.marked}`);
      if (r.numSkipped > 0) notes.push(`${r.numSkipped} cell(s) could not be evaluated (NaN)`);
      return {
        model: r.model,
        message:
          `Computed ${r.output}; global error ${r.globalError.toExponential(3)}` +
          (notes.length > 0 ? ` — ${notes.join(", ")}` : "") +
          ".",
      };
    }
    case "reorder": {
      const r = await reorderModel(model, rec.method);
      if (r.moved === 0) return { model, noop: true, message: "Node order already optimal." };
      // Report the outcome honestly: RCM on an already well-numbered mesh can
      // come out worse, and the space-filling methods optimize locality rather
      // than bandwidth, so a rise is expected there rather than a failure.
      const delta =
        r.bandwidthAfter < r.bandwidthBefore
          ? ""
          : rec.method === "rcm"
            ? " — no improvement; the original numbering was already good"
            : " (this method optimizes cache locality, not bandwidth)";
      return {
        model: r.model,
        message:
          `Reordered ${r.moved} node(s) — bandwidth ${r.bandwidthBefore} → ` +
          `${r.bandwidthAfter}${delta}.`,
      };
    }
    case "segment": {
      const { op: _op, ...params } = rec;
      const r = await segmentModel(model, params);
      if (r.labelled === 0) return { model, noop: true, message: "No surface cells to segment." };
      return {
        model: r.model,
        message:
          `Segmented ${r.labelled} surface cell(s) into ${r.numPatches} patch(es) as ${SEGMENT_VARIABLE} ` +
          `(${r.details}).${params.createParts ? " One Patch_<k> SubModelPart per patch." : ""}`,
      };
    }
    case "refinePatches": {
      const { op: _op, ...params } = rec;
      const r = await refinePatchesModel(model, params);
      if (r.labelled === 0) return { model, noop: true, message: r.details || "No segmented surface cells to refine." };
      return {
        model: r.model,
        message: `Refined ${r.labelled} labelled cell(s) into ${r.numPatches} patch(es) (${r.details}).`,
      };
    }
    case "thickness": {
      const r = await thicknessModel(model, rec);
      if (r.written.length === 0) return { model, noop: true, message: r.message ?? "No thickness could be measured." };
      return { model: r.model, message: describeThickness(r, rec.threshold) };
    }
    case "selectRegion": {
      const r = await selectRegionModel(model, rec);
      const total = r.kinds.Elements.length + r.kinds.Conditions.length + r.kinds.Geometries.length + r.nodes.length;
      if (total === 0) return { model, noop: true, message: r.message ?? "The criteria selected nothing." };
      // The ids become a SubModelPart through the ordinary selection path: node closure, subset rule, name checks.
      const made = applyOp(model, {
        op: "createSubModelPartFromSelection",
        parentPath: "",
        name: rec.name.trim(),
        elements: r.kinds.Elements,
        conditions: r.kinds.Conditions,
        geometries: r.kinds.Geometries,
        nodes: r.nodes,
      } as Extract<OpRecord, { op: "createSubModelPartFromSelection" }>);
      if (made.noop) return { model, noop: true, message: made.message };
      return { model: made.model, message: describeSelectRegion(rec.name.trim(), r) };
    }
    case "partition": {
      const r = await partitionModel(model, rec);
      if (r.assigned === 0) return { model, noop: true, message: "No cells to partition." };
      return {
        model: r.model,
        message:
          `Partitioned ${r.assigned} cell(s) into ${r.sizes.length} part(s) ` +
          `(${r.sizes.join(" / ")}) as ${PARTITION_VARIABLE}` +
          ` using ${r.method === "kahip" ? "KaHIP" : "a space-filling curve"}.`,
      };
    }
    default:
      return applyOp(model, rec);
  }
}

/** Folds `ops` over `base`, returning the final model + the last op's highlight. */
export function replayOps(base: MdpaModel, ops: OpRecord[]): OpApplied {
  let model = base;
  let highlightNodes: number[] | undefined;
  for (const rec of ops) {
    const out = applyOp(model, rec);
    model = out.model;
    highlightNodes = out.noop ? highlightNodes : out.highlightNodes;
  }
  return { model, highlightNodes };
}

/** Async replay: like replayOps but able to run the MMG operations. */
export async function replayOpsAsync(
  base: MdpaModel,
  ops: OpRecord[],
  opts?: MmgRunOptions
): Promise<OpApplied> {
  let model = base;
  let highlightNodes: number[] | undefined;
  for (let i = 0; i < ops.length; i++) {
    const rec = ops[i];
    if (opts?.signal?.aborted) break;
    // Left out entirely rather than run — see MmgRunOptions.skipAsyncOps. The
    // model passes through untouched, exactly as a noop would.
    if (opts?.skipAsyncOps && isAsyncOp(rec.op)) continue;
    const out = await applyOpAsync(model, rec, opts);
    opts?.onOutcome?.(i, rec, out);
    model = out.model;
    highlightNodes = out.noop ? highlightNodes : out.highlightNodes;
  }
  return { model, highlightNodes };
}

const RECIPE_VERSION = 1;
const KNOWN_OPS = new Set<OpName>([
  "linearToQuadratic",
  "removeOrphanNodes",
  "mergeNodes",
  "sewBorders",
  "insertCrack",
  "cutOut",
  "collapseSlivers",
  "scale",
  "translate",
  "rotate",
  "applyDisplacement",
  "limitCheck",
  "transformField",
  "plyFailure",
  "deleteSubModelPart",
  "renameSubModelPart",
  "createSubModelPart",
  "moveSubModelPart",
  "regionAlgebra",
  "mergeSubModelParts",
  "addSubModelPartEntities",
  "removeSubModelPartEntities",
  "writeMeshSizeFields",
  "setElementRadius",
  "setProperty",
  "createProperty",
  "cloneProperty",
  "deleteProperty",
  "assignProperty",
  "createSubModelPartFromSelection",
  "deleteEntities",
  "smooth",
  "reorder",
  "renumber",
  "addHangingNodeConstraints",
  "createConstraint",
  "deleteConstraint",
  "partition",
  "segment",
  "refinePatches",
  "linearize",
  "refine",
  "simplexify",
  "crop",
  "fieldCalc",
  "averageField",
  "renameField",
  "keepFields",
  "dropFields",
  "conditionField",
  "convertFieldUnits",
  "markComponents",
  "repairSurface",
  "repairLadder",
  "repairStep",
  "tessellate",
  "surfaceRemesh",
  "volumeMesh",
  "optimizeVolume",
  "adaptVolume",
  "adaptSurface",
  "decimate",
  "curvature",
  "thickness",
  ...OPS_181,
  "selectRegion",
  "shrinkwrap",
  "sobolevDeform",
  "projectToCad",
  "compareField",
  "reduceField",
  "fieldGradient",
  "fieldHessian",
  "estimateError",
  "sdfDistance",
  "transferField",
  "mergeMesh",
  "mergePartitions",
  "remesh",
  "levelset",
]);

const MMG_MODULES = new Set(["auto", "mmg3d", "mmgs", "mmg2d"]);
const REMESH_MODES = new Set(["factor", "hsiz", "optimize", "expr", "aniso", "wall"]);
const FROZEN_KINDS = new Set(["block", "part"]);
const MESH_SIZE_TARGETS = new Set<MeshSizeTarget>(["nodal", "element", "both"]);
const RADIUS_MODES = new Set<RadiusMode>(["absolute", "multiply"]);
const SMOOTH_METHODS = new Set<SmoothMethod>(["laplacian", "taubin", "odt"]);
const PARTITION_METHODS = new Set<PartitionMethod>(["sfc", "kahip", "auto"]);
const CROP_MODES = new Set(["all", "any"]);
function isUnitRecord(value: unknown): value is Record<string, string> {
  return typeof value === "object" && value !== null && !Array.isArray(value) && Object.values(value).every((v) => typeof v === "string");
}

const FIELD_LOCATIONS = new Set(["Nodal", "Elemental", "Conditional"]);
const CELL_BLOCK_KINDS = new Set(["Elements", "Conditions"]);
const AVERAGE_DIRECTIONS = new Set(["nodalToElemental", "elementalToNodal"]);

/**
 * Coerces a message's raw JSON into a `PropertyValue` — a plain number/bool/
 * string or array is accepted too (the webview's property form does not need
 * to know the tagged union), while a malformed structured value is refused
 * rather than degraded, since silent data surgery here would be invisible
 * until the written file surprised the solver.
 */
/**
 * Structural-only value check for RECIPE records (parseOpsJson hands these
 * over after JSON ingest, so the tagged shape is spelled exactly); `undefined`
 * passes, because `createProperty` legitimately builds an empty set.
 */
function isPropertyValueShape(v: unknown): v is PropertyValue {
  if (v === undefined || v === null) return true;
  if (typeof v === "number" || typeof v === "boolean" || typeof v === "string") return true;
  if (Array.isArray(v) && v.every((x) => typeof x === "number" && Number.isFinite(x))) return true;
  if (Array.isArray(v) && v.length > 0 && v.every((row) => Array.isArray(row) && row.every((x) => typeof x === "number" && Number.isFinite(x)))) return true;
  if (v && typeof v === "object") {
    const kind = (v as { kind?: unknown }).kind;
    if (kind === "number" && Number.isFinite((v as { value?: number }).value)) return true;
    if (kind === "bool") return true;
    if (kind === "string") return true;
    if (kind === "vector") return isPropertyValueShape((v as { values?: unknown }).values);
    if (kind === "matrix") {
      const rows = (v as { rows?: unknown }).rows;
      return Array.isArray(rows) && rows.length > 0 && rows.every((row) => isPropertyValueShape(row));
    }
  }
  return false;
}

/** Shape-less message forms (number/bool/string/array) accept the wrapped shape. */
function propertyValueFromMessage(raw: unknown): PropertyValue | undefined {
  if (typeof raw === "number") return Number.isFinite(raw) ? { kind: "number", value: raw } : undefined;
  if (typeof raw === "boolean") return { kind: "bool", value: raw };
  if (typeof raw === "string") return { kind: "string", value: raw };
  if (Array.isArray(raw) && raw.every((v) => typeof v === "number" && Number.isFinite(v)))
    return { kind: "vector", values: raw as number[] };
  if (
    Array.isArray(raw) &&
    raw.length > 0 &&
    raw.every((row) => Array.isArray(row) && row.every((v) => typeof v === "number" && Number.isFinite(v)))
  )
    return { kind: "matrix", rows: raw as number[][] };
  if (raw && typeof raw === "object") {
    const tag = (raw as { kind?: unknown }).kind;
    if (tag === "number" || tag === "bool" || tag === "string") {
      const v = (raw as { value?: unknown }).value;
      if (tag === "number") return typeof v === "number" && Number.isFinite(v) ? (raw as PropertyValue) : undefined;
      return typeof v === typeof (tag === "bool" ? true : "s") ? (raw as PropertyValue) : undefined;
    }
    if (tag === "vector" && Array.isArray((raw as { values?: unknown }).values)) return propertyValueFromMessage((raw as { values: unknown }).values);
    if (tag === "matrix" && Array.isArray((raw as { rows?: unknown }).rows)) return propertyValueFromMessage((raw as { rows: unknown }).rows);
  }
  return undefined;
}

/**
 * A record's selection seed: `undefined` when absent, `null` when present but
 * unusable (a malformed seed must refuse the op, not degrade to "no seed").
 */
function selectionSeedFromMessage(raw: unknown): SelectionSeed | null | undefined {
  if (raw === undefined || raw === null || raw === "") return undefined;
  if (!raw || typeof raw !== "object") return null;
  const seed = raw as Record<string, unknown>;
  const fin = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v);
  const str = (v: unknown): string => (typeof v === "string" ? v.trim() : "");
  switch (seed.kind) {
    case "explicit":
      return { kind: "explicit" };
    case "part": {
      const path = str(seed.path);
      return path ? { kind: "part", path } : null;
    }
    case "field": {
      const variable = str(seed.variable);
      const blockKind = seed.blockKind;
      const lo = seed.lo, hi = seed.hi;
      const component = seed.component === undefined ? undefined : seed.component === "mag" ? "mag" : Number(seed.component);
      if (!variable) return null;
      if (typeof blockKind !== "string" || !FIELD_LOCATIONS.has(blockKind)) return null;
      if (!fin(lo) || !fin(hi)) return null;
      if (component !== undefined && component !== "mag" && !Number.isFinite(Number(component))) return null;
      const rule = seed.rule === undefined ? undefined : seed.rule;
      if (rule !== undefined && rule !== "all" && rule !== "any") return null;
      const out: Extract<SelectionSeed, { kind: "field" }> = {
        kind: "field",
        variable,
        blockKind: blockKind as "Nodal" | "Elemental" | "Conditional",
        lo,
        hi,
      };
      if (component !== undefined) out.component = component as "mag" | number;
      if (rule) out.rule = rule;
      return out;
    }
    case "quality": {
      const metric = str(seed.metric);
      return metric ? { kind: "quality", metric } : null;
    }
    case "property": {
      const propertyId = Number(seed.propertyId);
      return Number.isInteger(propertyId) && propertyId > 0 ? { kind: "property", propertyId } : null;
    }
    case "formula": {
      const expr = str(seed.expr);
      const rule = seed.rule;
      if (!expr || expr.length > 1000) return null;
      if (rule !== undefined && rule !== "all" && rule !== "any" && rule !== "centroid") return null;
      return { kind: "formula", expr, ...(rule ? { rule } : {}) };
    }
    default:
      return null;
  }
}

/** Dof variable names from a list or from text with commas or spaces; undefined when one is not a name. */
function variableNames(raw: unknown): string[] | undefined {
  if (raw === undefined || raw === null || raw === "") return [];
  const names = (Array.isArray(raw) ? raw : String(raw).split(/[\s,]+/)).map((v) => String(v).trim()).filter(Boolean);
  return names.every((v) => /^[A-Za-z_][A-Za-z0-9_]*$/.test(v)) ? names : undefined;
}

/**
 * Builds a validated OpRecord from a raw webview `applyOp` message (which now
 * carries any numeric parameters entered in the sidebar). Returns undefined on a
 * missing/invalid op or param so the host can ignore it.
 *
 * `model` is OPTIONAL and used only by remesh's `expr` mode, to widen its
 * sizing-formula's allowed variables with the mesh's own existing Nodal field
 * names (see `remeshSizeExprVars`) — every OTHER caller here stays model-free
 * by design, since `applyBatch`'s queued records and a saved recipe's
 * `validateParams` (see below) cannot assume today's model is the one an op
 * will eventually run against. Passed by `opApply.ts`/MCP's `mesh_transform`,
 * both of which already hold the live model at the call site.
 */
export function opRecordFromMessage(
  msg: Record<string, unknown>,
  model?: MdpaModel
): OpRecord | undefined {
  const op = msg.op;
  const num = (k: string, dflt?: number): number => {
    const v = Number(msg[k]);
    return Number.isFinite(v) ? v : dflt ?? NaN;
  };
  /** Optional SubModelPart scope: "" when absent, null when present but not a string. */
  const partField = (): string | null => {
    const v = msg.part;
    if (v === undefined || v === null) return "";
    return typeof v === "string" ? v.trim() : null;
  };
  if (is181Op(op)) return parse181(op, msg);
  switch (op) {
    case "linearToQuadratic": {
      const round = parseRoundOption(msg.round);
      if (msg.round !== undefined && msg.round !== false && round === undefined) return undefined;
      return round === undefined ? { op } : { op, round };
    }
    case "removeOrphanNodes":
      return { op };
    case "mergeNodes": {
      const tolerance = num("tolerance");
      return tolerance > 0 ? { op, tolerance } : undefined;
    }
    case "insertCrack": {
      const triple = (v: unknown): [number, number, number] | undefined => {
        const list = (Array.isArray(v) ? v : typeof v === "string" ? v.split(",") : []).map(Number);
        return list.length === 3 && list.every(Number.isFinite) ? (list as [number, number, number]) : undefined;
      };
      const shape = msg.shape === undefined ? "ellipse" : msg.shape;
      const center = triple(msg.center), normal = triple(msg.normal);
      if ((shape !== "ellipse" && shape !== "rectangle" && shape !== "straight") || !center || !normal) return undefined;
      const rec: Extract<OpRecord, { op: "insertCrack" }> = { op, shape, center, normal };
      if (msg.direction !== undefined) {
        const direction = triple(msg.direction);
        if (!direction) return undefined;
        rec.direction = direction;
      }
      for (const k of ["a", "b", "size", "radius"] as const) {
        if (msg[k] === undefined || msg[k] === "") continue;
        const v = Number(msg[k]);
        if (!(v > 0) && !(k === "radius" && v === 0)) return undefined;
        rec[k] = v;
      }
      if (typeof msg.name === "string" && msg.name.trim()) rec.name = msg.name.trim();
      return rec;
    }
    case "sewBorders": {
      const rec: Extract<OpRecord, { op: "sewBorders" }> = { op };
      if (msg.tolerance !== undefined && msg.tolerance !== "") {
        const tolerance = Number(msg.tolerance);
        if (!(tolerance > 0)) return undefined;
        rec.tolerance = tolerance;
      }
      if (msg.fixed !== undefined && msg.fixed !== "") {
        if (msg.fixed !== "first" && msg.fixed !== "second" && msg.fixed !== "middle") return undefined;
        rec.fixed = msg.fixed;
      }
      if (msg.pairs !== undefined) {
        const pairs = (Array.isArray(msg.pairs) ? msg.pairs : String(msg.pairs).split(",")).map(Number);
        if (pairs.length === 0 || pairs.some((n) => !Number.isInteger(n) || n < 1)) return undefined;
        rec.pairs = pairs;
      }
      if (msg.list === true || msg.list === "true") rec.list = true;
      return rec;
    }
    case "collapseSlivers": {
      const fraction = msg.fraction === undefined ? undefined : num("fraction", NaN);
      if (fraction !== undefined && (!Number.isFinite(fraction) || fraction <= 0)) return undefined;
      return fraction === undefined ? { op } : { op, fraction };
    }
    case "scale": {
      const sx = num("sx", 1), sy = num("sy", 1), sz = num("sz", 1);
      const part = partField();
      return [sx, sy, sz].every(Number.isFinite) && part !== null
        ? { op, sx, sy, sz, ...(part ? { part } : {}) }
        : undefined;
    }
    case "translate": {
      const dx = num("dx", 0), dy = num("dy", 0), dz = num("dz", 0);
      const part = partField();
      return [dx, dy, dz].every(Number.isFinite) && part !== null
        ? { op, dx, dy, dz, ...(part ? { part } : {}) }
        : undefined;
    }
    case "applyDisplacement": {
      const variable = typeof msg.variable === "string" && msg.variable.length > 0 ? msg.variable : undefined;
      const scale = msg.scale === undefined ? 1 : num("scale", NaN);
      return variable !== undefined && Number.isFinite(scale)
        ? { op, variable, ...(msg.scale === undefined ? {} : { scale }) }
        : undefined;
    }
    case "limitCheck": {
      const variable = typeof msg.variable === "string" && msg.variable.length > 0 ? msg.variable : undefined;
      if (!variable) return undefined;
      let kind: FieldBlockKind | undefined;
      if (msg.kind !== undefined) {
        if (msg.kind !== "Nodal" && msg.kind !== "Elemental" && msg.kind !== "Conditional") return undefined;
        kind = msg.kind;
      }
      let layoutRaw: unknown = msg.layout;
      if (typeof layoutRaw === "string" && layoutRaw.trim().startsWith("{")) {
        try { layoutRaw = JSON.parse(layoutRaw); } catch { return undefined; }
      }
      let shear: TensorShear | undefined;
      if (msg.shear !== undefined) {
        if (msg.shear !== "tensor" && msg.shear !== "engineering") return undefined;
        shear = msg.shear;
      }
      if (validateTensorSpec({ layout: layoutRaw, invariant: "vonMises", ...(shear ? { shear } : {}) })) {
        return undefined;
      }
      const layout = layoutRaw as TensorLayout;
      let measure: LimitCheckMeasure | undefined;
      if (msg.measure !== undefined) {
        if (!LIMIT_CHECK_MEASURES.includes(msg.measure as LimitCheckMeasure)) return undefined;
        measure = msg.measure as LimitCheckMeasure;
      }
      const parseAllowables = (raw: unknown): Record<string, number> | undefined | null => {
        if (raw === undefined) return undefined;
        let obj: unknown = raw;
        if (typeof obj === "string") {
          try { obj = JSON.parse(obj); } catch { return null; }
        }
        if (!obj || typeof obj !== "object" || Array.isArray(obj)) return null;
        const out: Record<string, number> = {};
        for (const [k, v] of Object.entries(obj as Record<string, unknown>)) {
          const val = typeof v === "number" ? v : Number(v);
          if (!Number.isFinite(val) || val <= 0) return null;
          out[k] = val;
        }
        return out;
      };
      const allowables = parseAllowables(msg.allowables);
      if (allowables === null) return undefined;
      const propertiesAllowables = parseAllowables(msg.propertiesAllowables);
      if (propertiesAllowables === null) return undefined;
      if (propertiesAllowables) {
        for (const k of Object.keys(propertiesAllowables)) {
          const id = Number(k);
          if (!Number.isInteger(id) || id < 0) return undefined;
        }
      }
      if ((!allowables || Object.keys(allowables).length === 0) && (!propertiesAllowables || Object.keys(propertiesAllowables).length === 0)) {
        return undefined;
      }
      let cap: number | undefined;
      if (msg.cap !== undefined) {
        cap = num("cap", NaN);
        if (!Number.isFinite(cap) || cap <= 0) return undefined;
      }
      const safetyField = typeof msg.safetyField === "string" && msg.safetyField.trim().length > 0 ? msg.safetyField.trim() : undefined;
      const utilisationField = typeof msg.utilisationField === "string" && msg.utilisationField.trim().length > 0 ? msg.utilisationField.trim() : undefined;
      if (msg.safetyField !== undefined && !safetyField) return undefined;
      if (msg.utilisationField !== undefined && !utilisationField) return undefined;
      return {
        op,
        variable,
        ...(kind ? { kind } : {}),
        layout,
        ...(shear ? { shear } : {}),
        ...(measure ? { measure } : {}),
        ...(allowables && Object.keys(allowables).length > 0 ? { allowables } : {}),
        ...(propertiesAllowables && Object.keys(propertiesAllowables).length > 0 ? { propertiesAllowables } : {}),
        ...(cap !== undefined ? { cap } : {}),
        ...(safetyField ? { safetyField } : {}),
        ...(utilisationField ? { utilisationField } : {}),
      };
    }
    case "plyFailure": {
      const variable = typeof msg.variable === "string" && msg.variable.length > 0 ? msg.variable : undefined;
      if (!variable) return undefined;
      let kind: FieldBlockKind | undefined;
      if (msg.kind !== undefined) {
        if (msg.kind !== "Nodal" && msg.kind !== "Elemental" && msg.kind !== "Conditional") return undefined;
        kind = msg.kind;
      }
      let layoutRaw: unknown = msg.layout;
      if (typeof layoutRaw === "string" && layoutRaw.trim().startsWith("{")) {
        try { layoutRaw = JSON.parse(layoutRaw); } catch { return undefined; }
      }
      let shear: TensorShear | undefined;
      if (msg.shear !== undefined) {
        if (msg.shear !== "tensor" && msg.shear !== "engineering") return undefined;
        shear = msg.shear;
      }
      if (validateTensorSpec({ layout: layoutRaw, invariant: "vonMises", ...(shear ? { shear } : {}) })) return undefined;
      const layout = layoutRaw as TensorLayout;
      const parseNums = (raw: unknown): number[] | undefined => {
        let arr: unknown = raw;
        if (typeof arr === "string") { try { arr = JSON.parse(arr); } catch { return undefined; } }
        if (!Array.isArray(arr) || arr.length === 0) return undefined;
        const nums = arr.map((v) => (typeof v === "number" ? v : Number(v)));
        return nums.every((v) => Number.isFinite(v)) ? nums : undefined;
      };
      const angles = parseNums(msg.angles);
      if (!angles) return undefined;
      let strengthsRaw: unknown = msg.strengths;
      if (typeof strengthsRaw === "string") { try { strengthsRaw = JSON.parse(strengthsRaw); } catch { return undefined; } }
      if (!Array.isArray(strengthsRaw) || strengthsRaw.length !== angles.length) return undefined;
      const strengths: { Xt: number; Xc: number; Yt: number; Yc: number; S: number }[] = [];
      for (const s of strengthsRaw) {
        if (!s || typeof s !== "object") return undefined;
        const rec = s as Record<string, unknown>;
        const one = (k: string): number => (typeof rec[k] === "number" ? (rec[k] as number) : Number(rec[k]));
        const st = { Xt: one("Xt"), Xc: one("Xc"), Yt: one("Yt"), Yc: one("Yc"), S: one("S") };
        if (Object.values(st).some((v) => !(v > 0) || !Number.isFinite(v))) return undefined;
        strengths.push(st);
      }
      const prefix = typeof msg.prefix === "string" && msg.prefix.trim().length > 0 ? msg.prefix.trim() : undefined;
      if (msg.prefix !== undefined && !prefix) return undefined;
      return {
        op,
        variable,
        ...(kind ? { kind } : {}),
        layout,
        ...(shear ? { shear } : {}),
        angles,
        strengths,
        ...(prefix ? { prefix } : {}),
      };
    }
    case "transformField": {
      const variable = typeof msg.variable === "string" && msg.variable.length > 0 ? msg.variable : undefined;
      if (!variable) return undefined;
      let frameRaw: unknown = msg.frame;
      if (typeof frameRaw === "string") {
        try { frameRaw = JSON.parse(frameRaw); } catch { return undefined; }
      }
      if (validateCoordinateFrame(frameRaw)) return undefined;
      const frame = frameRaw as CoordinateFrame;
      let kind: FieldBlockKind | undefined;
      if (msg.kind !== undefined) {
        if (msg.kind !== "Nodal" && msg.kind !== "Elemental" && msg.kind !== "Conditional") return undefined;
        kind = msg.kind;
      }
      let shear: TensorShear | undefined;
      if (msg.shear !== undefined) {
        if (msg.shear !== "tensor" && msg.shear !== "engineering") return undefined;
        shear = msg.shear;
      }
      let layout: TensorLayout | undefined;
      if (msg.layout !== undefined) {
        let layoutRaw: unknown = msg.layout;
        if (typeof layoutRaw === "string" && layoutRaw.trim().startsWith("{")) {
          try { layoutRaw = JSON.parse(layoutRaw); } catch { return undefined; }
        }
        if (validateTensorSpec({ layout: layoutRaw, invariant: "vonMises", ...(shear ? { shear } : {}) })) {
          return undefined;
        }
        layout = layoutRaw as TensorLayout;
      }
      const output = typeof msg.output === "string" && msg.output.trim().length > 0 ? msg.output.trim() : undefined;
      if (msg.output !== undefined && !output) return undefined;
      return {
        op,
        variable,
        frame,
        ...(kind ? { kind } : {}),
        ...(layout !== undefined ? { layout } : {}),
        ...(shear ? { shear } : {}),
        ...(output ? { output } : {}),
      };
    }
    case "rotate": {
      const axis = msg.axis;
      const angle = num("angle", 0);
      const cx = num("cx", 0), cy = num("cy", 0), cz = num("cz", 0);
      const part = partField();
      return (axis === "x" || axis === "y" || axis === "z") &&
        [angle, cx, cy, cz].every(Number.isFinite) &&
        part !== null
        ? { op, axis, angle, cx, cy, cz, ...(part ? { part } : {}) }
        : undefined;
    }
    case "deleteSubModelPart": {
      const path = msg.path;
      return typeof path === "string" && path.length > 0 ? { op, path } : undefined;
    }
    case "renameSubModelPart": {
      const path = msg.path;
      const newName = msg.newName;
      return typeof path === "string" && path.length > 0 &&
        typeof newName === "string" && newName.length > 0
        ? { op, path, newName }
        : undefined;
    }
    case "createSubModelPart": {
      const parentPath = msg.parentPath;
      const name = msg.name;
      // parentPath "" is legal — it means the top level.
      return typeof parentPath === "string" && typeof name === "string" && name.trim().length > 0
        ? { op, parentPath, name: name.trim() }
        : undefined;
    }
    case "moveSubModelPart": {
      const path = msg.path;
      const newParentPath = msg.newParentPath;
      return typeof path === "string" && path.length > 0 && typeof newParentPath === "string"
        ? { op, path, newParentPath }
        : undefined;
    }
    case "regionAlgebra": {
      const { operation, inputs, output } = msg;
      if (!["union", "intersection", "difference"].includes(String(operation)) || !Array.isArray(inputs) || inputs.length < 2 || !inputs.every(p => typeof p === "string" && p.length > 0) || typeof output !== "string" || !output.trim()) return undefined;
      return { op, operation: operation as "union" | "intersection" | "difference", inputs, output };
    }
    case "mergeSubModelParts": {
      const sourcePath = msg.sourcePath;
      const targetPath = msg.targetPath;
      return typeof sourcePath === "string" && sourcePath.length > 0 &&
        typeof targetPath === "string" && targetPath.length > 0
        ? { op, sourcePath, targetPath }
        : undefined;
    }
    case "addSubModelPartEntities":
    case "removeSubModelPartEntities": {
      const path = msg.path;
      const kind = msg.kind;
      const ids = msg.ids;
      if (typeof path !== "string" || path.length === 0) return undefined;
      if (typeof kind !== "string" || !SMP_ENTITY_KINDS.includes(kind as SmpEntityKind)) {
        return undefined;
      }
      if (!Array.isArray(ids) || ids.length === 0) return undefined;
      const clean = ids.filter((v): v is number => typeof v === "number" && Number.isFinite(v));
      if (clean.length !== ids.length) return undefined;
      if (op === "addSubModelPartEntities" && msg.closure === true) {
        return { op, path, kind: kind as SmpEntityKind, ids: clean, closure: true };
      }
      return { op, path, kind: kind as SmpEntityKind, ids: clean };
    }
    case "writeMeshSizeFields": {
      const target = msg.target;
      return typeof target === "string" && MESH_SIZE_TARGETS.has(target as MeshSizeTarget)
        ? { op, target: target as MeshSizeTarget }
        : undefined;
    }
    case "setElementRadius": {
      const value = num("value");
      const mode = msg.mode;
      if (!(value > 0)) return undefined; // a zero or negative radius draws nothing
      if (typeof mode !== "string" || !RADIUS_MODES.has(mode as RadiusMode)) return undefined;
      const target = msg.target;
      // An absent/empty target means the whole mesh; anything else must name a part.
      if (target !== undefined && typeof target !== "string") return undefined;
      const rec: Extract<OpRecord, { op: "setElementRadius" }> = {
        op,
        value,
        mode: mode as RadiusMode,
      };
      if (typeof target === "string" && target.length > 0) rec.target = target;
      return rec;
    }
    case "setProperty": {
      const propertyId = num("propertyId");
      if (!Number.isInteger(propertyId) || propertyId <= 0) return undefined;
      const name = typeof msg.name === "string" ? msg.name.trim() : "";
      if (!name || /\s/.test(name)) return undefined;
      const value = propertyValueFromMessage(msg.value);
      return value ? { op, propertyId, name, value } : undefined;
    }
    case "createProperty": {
      const rec: Extract<OpRecord, { op: "createProperty" }> = { op };
      if (msg.id !== undefined && msg.id !== "") {
        const id = num("id");
        if (!Number.isInteger(id) || id <= 0) return undefined;
        rec.id = id;
      }
      if (msg.name !== undefined) {
        const name = typeof msg.name === "string" ? msg.name.trim() : "";
        if (!name || /\s/.test(name)) return undefined;
        rec.name = name;
      }
      if (msg.value !== undefined) {
        const value = propertyValueFromMessage(msg.value);
        if (!value) return undefined;
        rec.value = value;
      }
      if (rec.name !== undefined && rec.value === undefined) return undefined;
      return rec;
    }
    case "cloneProperty": {
      const propertyId = num("propertyId");
      if (!Number.isInteger(propertyId) || propertyId <= 0) return undefined;
      const rec: Extract<OpRecord, { op: "cloneProperty" }> = { op, propertyId };
      if (msg.newId !== undefined && msg.newId !== "") {
        const newId = num("newId");
        if (!Number.isInteger(newId) || newId <= 0) return undefined;
        rec.newId = newId;
      }
      return rec;
    }
    case "deleteProperty": {
      const propertyId = num("propertyId");
      return Number.isInteger(propertyId) && propertyId > 0 ? { op, propertyId } : undefined;
    }
    case "assignProperty": {
      const propertyId = num("propertyId");
      if (!Number.isInteger(propertyId) || propertyId <= 0) return undefined;
      const kind = msg.kind;
      const part = typeof msg.part === "string" ? msg.part.trim() : "";
      const ids = msg.ids;
      if (part.length > 0) return { op, propertyId, part };
      if (typeof kind === "string" && ENTITY_KINDS.includes(kind as EntityKind)) {
        const clean = Array.isArray(ids) ? ids.filter((v): v is number => typeof v === "number" && Number.isFinite(v)) : [];
        if (clean.length === 0 || clean.length !== (Array.isArray(ids) ? ids.length : -1)) return undefined;
        return { op, propertyId, kind: kind as EntityKind, ids: clean };
      }
      return undefined;
    }
    case "createSubModelPartFromSelection": {
      const parentPath = msg.parentPath;
      const name = typeof msg.name === "string" ? msg.name.trim() : "";
      if (typeof parentPath !== "string" || !name) return undefined;
      const rec: Extract<OpRecord, { op: "createSubModelPartFromSelection" }> = { op, parentPath, name };
      if (Array.isArray(msg.elements)) {
        const clean = msg.elements.filter((v): v is number => typeof v === "number" && Number.isFinite(v));
        if (clean.length !== msg.elements.length) return undefined;
        rec.elements = clean;
      }
      if (Array.isArray(msg.conditions)) {
        const clean = msg.conditions.filter((v): v is number => typeof v === "number" && Number.isFinite(v));
        if (clean.length !== msg.conditions.length) return undefined;
        rec.conditions = clean;
      }
      if (Array.isArray(msg.geometries)) {
        const clean = msg.geometries.filter((v): v is number => typeof v === "number" && Number.isFinite(v));
        if (clean.length !== msg.geometries.length) return undefined;
        rec.geometries = clean;
      }
      if (Array.isArray(msg.nodes)) {
        const clean = msg.nodes.filter((v): v is number => typeof v === "number" && Number.isFinite(v));
        if (clean.length !== msg.nodes.length) return undefined;
        if (clean.length > 0) rec.nodes = clean;
      }
      const seed = selectionSeedFromMessage(msg.seed);
      if (seed === null) return undefined;
      if (seed) rec.seed = seed;
      const pickCount = (rec.elements?.length ?? 0) + (rec.conditions?.length ?? 0) + (rec.geometries?.length ?? 0) + (rec.nodes?.length ?? 0);
      if (seed && pickCount > 0) return undefined; // one source, not both
      if (!seed && pickCount === 0) return undefined;
      return rec;
    }
    case "deleteEntities": {
      const rec: Extract<OpRecord, { op: "deleteEntities" }> = { op };
      let total = 0;
      for (const key of ["elements", "conditions", "geometries"] as const) {
        const raw = msg[key];
        if (!Array.isArray(raw)) continue;
        const clean: number[] = [];
        for (const v of raw) {
          if (typeof v !== "number" || !Number.isFinite(v)) return undefined;
          clean.push(v);
        }
        rec[key] = clean;
        total += clean.length;
      }
      return total > 0 ? rec : undefined;
    }
    case "shrinkwrap": {
      const path = typeof msg.path === "string" ? msg.path.trim() : "";
      const part = typeof msg.part === "string" ? msg.part.trim() : "";
      const skin = msg.skin === true;
      if ([path, part, skin].filter(Boolean).length !== 1) return undefined;
      const rec: Extract<OpRecord, { op: "shrinkwrap" }> = path ? { op, path } : skin ? { op, skin: true } : { op, part };
      for (const k of ["offset", "blend"] as const) {
        if (msg[k] === undefined || msg[k] === "") continue;
        const v = Number(msg[k]);
        if (!Number.isFinite(v)) return undefined;
        rec[k] = v;
      }
      if (msg.maxDistance !== undefined && msg.maxDistance !== "") {
        const v = Number(msg.maxDistance);
        if (!Number.isFinite(v) || v < 0) return undefined;
        rec.maxDistance = v;
      }
      for (const k of ["movePart", "pinPart"] as const) {
        const v = msg[k];
        if (typeof v === "string" && v.trim().length > 0) rec[k] = v.trim();
      }
      const nw = msg.normalWeight;
      if (nw !== undefined && nw !== "") {
        if (nw !== "angle" && nw !== "area") return undefined;
        rec.normalWeight = nw;
      }
      if (msg.recordDistance !== undefined) rec.recordDistance = Boolean(msg.recordDistance);
      return rec;
    }
    case "compareField": {
      const path = typeof msg.path === "string" ? msg.path.trim() : "";
      const variable = typeof msg.variable === "string" ? msg.variable.trim() : "";
      const kind = msg.kind;
      if (!path || !variable) return undefined;
      if (typeof kind !== "string" || !FIELD_LOCATIONS.has(kind)) return undefined;
      const rec: Extract<OpRecord, { op: "compareField" }> = { op, path, variable, kind: kind as FieldBlockKind };
      const sv = msg.sourceVariable;
      if (typeof sv === "string" && sv.trim().length > 0) rec.sourceVariable = sv.trim();
      const co = msg.correspondence;
      if (co !== undefined && co !== "") {
        if (typeof co !== "string" || !(CORRESPONDENCES as readonly string[]).includes(co)) return undefined;
        rec.correspondence = co as Correspondence;
      }
      const output = msg.output;
      if (typeof output === "string" && output.trim().length > 0) {
        if (!isValidFieldName(output.trim())) return undefined;
        rec.output = output.trim();
      }
      for (const k of ["atol", "rtol"] as const) {
        if (msg[k] === undefined || msg[k] === "") continue;
        const v = Number(msg[k]);
        if (!Number.isFinite(v) || v < 0) return undefined;
        rec[k] = v;
      }
      return rec;
    }
    case "projectToCad": {
      const path = typeof msg.path === "string" ? msg.path.trim() : "";
      if (!path) return undefined;
      const rec: Extract<OpRecord, { op: "projectToCad" }> = { op, path };
      for (const k of ["faceField", "edgeField", "movePart", "pinPart"] as const) {
        const v = msg[k];
        if (typeof v === "string" && v.trim().length > 0) rec[k] = v.trim();
      }
      if (msg.maxDistance !== undefined && msg.maxDistance !== "") {
        const v = Number(msg.maxDistance);
        if (!Number.isFinite(v) || v < 0) return undefined;
        rec.maxDistance = v;
      }
      if (msg.trimSamples !== undefined && msg.trimSamples !== "") {
        const v = Number(msg.trimSamples);
        if (!Number.isInteger(v) || v < 1) return undefined;
        rec.trimSamples = v;
      }
      return rec;
    }
    case "sobolevDeform": {
      const variable = typeof msg.variable === "string" ? msg.variable.trim() : "";
      if (!variable) return undefined;
      const lengthScale = Number(msg.lengthScale);
      if (msg.lengthScale === undefined || msg.lengthScale === "" || !Number.isFinite(lengthScale) || lengthScale < 0) {
        return undefined;
      }
      const rec: Extract<OpRecord, { op: "sobolevDeform" }> = { op, variable, lengthScale };
      const fixedPart = msg.fixedPart;
      if (typeof fixedPart === "string" && fixedPart.trim().length > 0) rec.fixedPart = fixedPart.trim();
      if (msg.fixBoundary !== undefined) rec.fixBoundary = Boolean(msg.fixBoundary);
      if (msg.maxIterations !== undefined && msg.maxIterations !== "") {
        const v = Number(msg.maxIterations);
        if (!Number.isFinite(v) || v < 1) return undefined;
        rec.maxIterations = Math.floor(v);
      }
      if (msg.tolerance !== undefined && msg.tolerance !== "") {
        const v = Number(msg.tolerance);
        if (!Number.isFinite(v) || !(v > 0)) return undefined;
        rec.tolerance = v;
      }
      return rec;
    }
    case "curvature": {
      const rec: Extract<OpRecord, { op: "curvature" }> = { op };
      for (const k of ["mean", "gaussian", "principal", "area", "includeBoundary"] as const) {
        if (msg[k] !== undefined) rec[k] = Boolean(msg[k]);
      }
      const da = msg.dualArea;
      if (da !== undefined && da !== "") {
        if (typeof da !== "string" || !(CURVATURE_DUAL_AREAS as readonly string[]).includes(da)) return undefined;
        rec.dualArea = da as CurvatureDualArea;
      }
      const prefix = msg.outputPrefix;
      if (typeof prefix === "string" && prefix.trim().length > 0) {
        if (!isValidFieldName(prefix.trim())) return undefined;
        rec.outputPrefix = prefix.trim();
      }
      return rec;
    }
    case "thickness": {
      const rec: Extract<OpRecord, { op: "thickness" }> = { op };
      if (msg.direction !== undefined && msg.direction !== "") {
        if (typeof msg.direction !== "string" || !(THICKNESS_DIRECTIONS as readonly string[]).includes(msg.direction)) return undefined;
        rec.direction = msg.direction as ThicknessDirection;
      }
      for (const k of ["maxDistance", "threshold", "coneAngle", "coneRays", "maxNormalDeviation"] as const) {
        if (msg[k] === undefined || msg[k] === "") continue;
        const v = Number(msg[k]);
        if (!Number.isFinite(v) || v < 0) return undefined;
        rec[k] = v;
      }
      if (msg.method !== undefined && msg.method !== "") {
        if (typeof msg.method !== "string" || !(THICKNESS_METHODS as readonly string[]).includes(msg.method)) return undefined;
        if (msg.method !== "ray") rec.method = msg.method as ThicknessMethod;
      }
      if (msg.twoSided === true || msg.twoSided === "true") rec.twoSided = true;
      if (typeof msg.output === "string" && msg.output.trim()) {
        if (!isValidFieldName(msg.output.trim())) return undefined;
        rec.output = msg.output.trim();
      }
      return rec;
    }
    case "selectRegion": {
      const name = typeof msg.name === "string" ? msg.name.trim() : "";
      if (!name || name.includes("/")) return undefined;
      const rec: Extract<OpRecord, { op: "selectRegion" }> = { op, name };
      if (msg.kind !== undefined && msg.kind !== "") {
        if (!(SELECT_REGION_KINDS as readonly string[]).includes(String(msg.kind))) return undefined;
        rec.kind = msg.kind as SelectRegionParams["kind"];
      }
      if (msg.mode !== undefined && msg.mode !== "") {
        if (!(SELECT_REGION_MODES as readonly string[]).includes(String(msg.mode))) return undefined;
        rec.mode = msg.mode as SelectRegionParams["mode"];
      }
      for (const [k, n] of [["box", 6], ["plane", 6], ["sphere", 4], ["seed", 3]] as const) {
        if (msg[k] === undefined || msg[k] === null || msg[k] === "") continue;
        const a = msg[k];
        if (!Array.isArray(a) || a.length !== n || a.some((x) => typeof x !== "number" || !Number.isFinite(x))) return undefined;
        rec[k] = a as number[];
      }
      for (const k of ["where", "quality"] as const) {
        if (msg[k] === undefined || msg[k] === null || msg[k] === "") continue;
        const a = msg[k];
        if (!Array.isArray(a) || a.length !== 3 || typeof a[0] !== "string" || typeof a[1] !== "string" || typeof a[2] !== "number" || !Number.isFinite(a[2])) return undefined;
        rec[k] = [a[0], a[1], a[2]];
      }
      for (const k of ["component", "featureAngle", "normalTolerance"] as const) {
        if (msg[k] === undefined || msg[k] === "") continue;
        const v = Number(msg[k]);
        if (!Number.isFinite(v) || v < 0 || (k === "component" && !Number.isInteger(v))) return undefined;
        rec[k] = v;
      }
      return hasSelectRegionCriterion(rec) ? rec : undefined;
    }
    case "surfaceRemesh": {
      const rec: Extract<OpRecord, { op: "surfaceRemesh" }> = { op };
      if (msg.numClusters !== undefined && msg.numClusters !== "") {
        const v = Number(msg.numClusters);
        if (!Number.isFinite(v) || v < 4) return undefined;
        rec.numClusters = Math.floor(v);
      }
      const metric = msg.metric;
      if (metric !== undefined && metric !== "") {
        if (typeof metric !== "string" || !(SURFACE_REMESH_METRICS as readonly string[]).includes(metric)) return undefined;
        rec.metric = metric as SurfaceRemeshParams["metric"];
      }
      for (const k of ["gradation", "maxAnisotropy"] as const) {
        if (msg[k] === undefined || msg[k] === "") continue;
        const v = Number(msg[k]);
        if (!Number.isFinite(v) || v < 0) return undefined;
        rec[k] = v;
      }
      if (rec.maxAnisotropy !== undefined && (rec.metric ?? "isotropic") !== "anisotropic") return undefined;
      if (msg.preserveBoundary !== undefined) rec.preserveBoundary = Boolean(msg.preserveBoundary);
      return rec;
    }
    case "volumeMesh": {
      const rec: Extract<OpRecord, { op: "volumeMesh" }> = { op };
      if (msg.cellSize !== undefined && msg.cellSize !== "") {
        const v = Number(msg.cellSize);
        if (!Number.isFinite(v) || !(v > 0)) return undefined;
        rec.cellSize = v;
      }
      if (msg.resolution !== undefined && msg.resolution !== "") {
        const r = Array.isArray(msg.resolution) ? msg.resolution.map(Number) : String(msg.resolution).split(/[ ,x×]+/).filter(Boolean).map(Number);
        if (r.length !== 3 || !r.every((n) => Number.isInteger(n) && n >= 1)) return undefined;
        rec.resolution = [r[0], r[1], r[2]];
      }
      if ((rec.cellSize === undefined) === (rec.resolution === undefined)) return undefined;
      for (const k of ["paddingRelative", "warpFraction"] as const) {
        if (msg[k] === undefined || msg[k] === "") continue;
        const v = Number(msg[k]);
        if (!Number.isFinite(v) || v < 0) return undefined;
        rec[k] = v;
      }
      if (msg.maxTets !== undefined && msg.maxTets !== "") {
        const v = Number(msg.maxTets);
        if (!Number.isFinite(v) || v < 1) return undefined;
        rec.maxTets = Math.floor(v);
      }
      if (msg.keepSurface !== undefined) rec.keepSurface = Boolean(msg.keepSurface);
      return rec;
    }
    case "adaptVolume": {
      const params = adaptVolumeFromMessage(msg);
      return params ? ({ op, ...params } as OpRecord) : undefined;
    }
    case "adaptSurface": {
      const params = adaptSurfaceFromMessage(msg);
      return params ? ({ op, ...params } as OpRecord) : undefined;
    }
    case "decimate": {
      const params = decimateFromMessage(msg);
      return params ? ({ op, ...params } as OpRecord) : undefined;
    }
    case "optimizeVolume": {
      const rec: Extract<OpRecord, { op: "optimizeVolume" }> = { op };
      if (msg.maxIterations !== undefined && msg.maxIterations !== "") {
        const v = Number(msg.maxIterations);
        if (!Number.isFinite(v) || v < 1) return undefined;
        rec.maxIterations = Math.floor(v);
      }
      if (msg.minImprovement !== undefined && msg.minImprovement !== "") {
        const v = Number(msg.minImprovement);
        if (!Number.isFinite(v) || v < 0) return undefined;
        rec.minImprovement = v;
      }
      for (const k of ["relocate", "flip", "preserveBoundary"] as const) if (msg[k] !== undefined) rec[k] = Boolean(msg[k]);
      if (msg.objective !== undefined && msg.objective !== "") {
        if (msg.objective !== "worst" && msg.objective !== "energy") return undefined;
        rec.objective = msg.objective;
      }
      if (msg.maxRingSize !== undefined && msg.maxRingSize !== "") {
        const v = Number(msg.maxRingSize);
        if (!Number.isInteger(v) || v < 3) return undefined;
        rec.maxRingSize = v;
      }
      return rec;
    }
    case "tessellate": {
      const rec: Extract<OpRecord, { op: "tessellate" }> = { op };
      if (msg.levels !== undefined && msg.levels !== "") {
        const v = Number(msg.levels);
        if (!Number.isInteger(v) || v < 0 || v > TESSELLATE_MAX_LEVELS) return undefined;
        rec.levels = v;
      }
      return rec;
    }
    case "repairSurface": {
      const rec: Extract<OpRecord, { op: "repairSurface" }> = { op };
      for (const k of ["fixOrientation", "orientOutward", "fillHoles", "splitNonManifold"] as const) {
        if (msg[k] !== undefined) rec[k] = Boolean(msg[k]);
      }
      for (const k of ["maxHoleEdges", "weldTolerance"] as const) {
        if (msg[k] === undefined || msg[k] === "") continue;
        const v = Number(msg[k]);
        if (!Number.isFinite(v) || v < 0) return undefined;
        rec[k] = k === "maxHoleEdges" ? Math.floor(v) : v;
      }
      if (msg.fillStyle !== undefined && msg.fillStyle !== "") {
        if (msg.fillStyle !== "fan" && msg.fillStyle !== "flat" && msg.fillStyle !== "curved") return undefined;
        if (msg.fillStyle !== "fan") rec.fillStyle = msg.fillStyle;
      }
      return rec;
    }
    case "repairLadder": {
      const rec: Extract<OpRecord, { op: "repairLadder" }> = { op };
      for (const k of ["relative", "checkIntersections", "resolveSelfIntersections", "removeIslands", "fallbackSharpEdges"] as const) {
        if (msg[k] !== undefined) rec[k] = Boolean(msg[k]);
      }
      for (const k of ["maxRounds", "maxHoleEdges", "ring"] as const) {
        if (msg[k] === undefined || msg[k] === "") continue;
        const v = Number(msg[k]);
        if (!Number.isFinite(v) || v < 0) return undefined;
        rec[k] = Math.floor(v);
      }
      for (const k of ["weldTolerance", "stitchTolerance", "maxHoleSize", "needleRatio", "capAngle", "featureAngle", "minIslandDiagonal", "fallbackCellSize"] as const) {
        if (msg[k] === undefined || msg[k] === "") continue;
        const v = Number(msg[k]);
        if (!Number.isFinite(v) || v < 0) return undefined;
        rec[k] = v;
      }
      if (msg.fillStyle !== undefined && msg.fillStyle !== "") {
        if (msg.fillStyle !== "fan" && msg.fillStyle !== "flat" && msg.fillStyle !== "curved") return undefined;
        rec.fillStyle = msg.fillStyle;
      }
      if (msg.fallback !== undefined && msg.fallback !== "") {
        if (msg.fallback !== "none" && msg.fallback !== "local" && msg.fallback !== "full") return undefined;
        rec.fallback = msg.fallback;
      }
      return rec;
    }
    case "repairStep": {
      const validSteps: readonly RepairStepName[] = [
        "splitNonManifold", "fillHoles", "fixCellOrientation", "stitch",
        "removeDegenerateFaces", "resolveSelfIntersections", "wrap",
      ];
      if (typeof msg.step !== "string" || !validSteps.includes(msg.step as RepairStepName)) return undefined;
      const rec: Extract<OpRecord, { op: "repairStep" }> = { op, step: msg.step as RepairStepName };
      for (const k of ["vertices", "edges", "relative", "refine", "tJunctions", "onlyWithinComponent", "preserveBoundary", "preserveFeatures", "project", "sharpEdges", "transferData", "local"] as const) {
        if (msg[k] !== undefined) rec[k] = Boolean(msg[k]);
      }
      for (const k of ["maxHoleEdges", "maxIterations", "ring", "maxCells", "rings"] as const) {
        if (msg[k] === undefined || msg[k] === "") continue;
        const v = Number(msg[k]);
        if (!Number.isFinite(v) || v < 0) return undefined;
        rec[k] = Math.floor(v);
      }
      for (const k of ["maxHoleSize", "density", "tolerance", "needleRatio", "capAngle", "featureAngle", "cellSize", "offset", "isovalue", "closeGaps"] as const) {
        if (msg[k] === undefined || msg[k] === "") continue;
        const v = Number(msg[k]);
        if (!Number.isFinite(v)) return undefined;
        rec[k] = v;
      }
      if (msg.fillStyle !== undefined && msg.fillStyle !== "") {
        if (msg.fillStyle !== "fan" && msg.fillStyle !== "flat" && msg.fillStyle !== "curved") return undefined;
        rec.fillStyle = msg.fillStyle;
      }
      return rec;
    }
    case "smooth": {
      const rec: Extract<OpRecord, { op: "smooth" }> = { op };
      const method = msg.method;
      if (typeof method === "string") {
        if (!SMOOTH_METHODS.has(method as SmoothMethod)) return undefined;
        rec.method = method as SmoothMethod;
      }
      const iterations = num("iterations", 10);
      if (!(iterations > 0)) return undefined;
      rec.iterations = Math.floor(iterations);
      // lambda/mu are validated by meshio++ itself (it throws on an out-of-band
      // pair, with a message naming the constraint); only pass them when set so
      // an omitted value keeps the method's own default.
      for (const k of ["lambda", "mu", "featureAngle"] as const) {
        if (msg[k] !== undefined && msg[k] !== "") {
          const v = Number(msg[k]);
          if (!Number.isFinite(v)) return undefined;
          rec[k] = v;
        }
      }
      for (const k of ["fixBoundary", "preserveFeatures", "guardInversion"] as const) {
        if (msg[k] !== undefined) rec[k] = Boolean(msg[k]);
      }
      return rec;
    }
    case "reorder": {
      const method = msg.method;
      return typeof method === "string" && REORDER_METHODS.includes(method as ReorderMethod)
        ? { op, method: method as ReorderMethod }
        : undefined;
    }
    case "partition": {
      const nparts = num("nparts");
      if (!(nparts >= 1)) return undefined;
      const rec: Extract<OpRecord, { op: "partition" }> = { op, nparts: Math.floor(nparts) };
      const method = msg.method;
      if (typeof method === "string") {
        if (!PARTITION_METHODS.has(method as PartitionMethod)) return undefined;
        rec.method = method as PartitionMethod;
      }
      if (msg.createParts !== undefined) rec.createParts = Boolean(msg.createParts);
      return rec;
    }
    case "segment": {
      const rec: Extract<OpRecord, { op: "segment" }> = { op };
      for (const k of ["featureAngle", "normalTolerance", "curvatureTolerance", "tolerance"] as const) {
        if (msg[k] === undefined || msg[k] === "") continue;
        const v = Number(msg[k]);
        if (!Number.isFinite(v)) return undefined;
        rec[k] = v;
      }
      if (msg.minPatchCells !== undefined && msg.minPatchCells !== "") {
        const v = Number(msg.minPatchCells);
        if (!Number.isFinite(v)) return undefined;
        rec.minPatchCells = Math.floor(v);
      }
      if (typeof msg.method === "string" && msg.method !== "") rec.method = msg.method as SegmentParams["method"];
      if (typeof msg.part === "string" && msg.part.trim() !== "") rec.part = msg.part.trim();
      if (msg.createParts !== undefined) rec.createParts = Boolean(msg.createParts);
      return segmentProblem(rec) ? undefined : rec;
    }
    case "refinePatches": {
      const rec: Extract<OpRecord, { op: "refinePatches" }> = { op };
      for (const k of ["tolerance", "normalWeight", "epsilon", "featureAngle", "ransacSeed"] as const) {
        if (msg[k] === undefined || msg[k] === "") continue;
        const v = Number(msg[k]);
        if (!Number.isFinite(v)) return undefined;
        rec[k] = v;
      }
      for (const k of ["maxIterations", "minPatchCells"] as const) {
        if (msg[k] === undefined || msg[k] === "") continue;
        const v = Number(msg[k]);
        if (!Number.isFinite(v)) return undefined;
        rec[k] = Math.floor(v);
      }
      for (const k of ["relative", "allowSplit", "allowMerge", "createParts"] as const) {
        if (msg[k] !== undefined) rec[k] = Boolean(msg[k]);
      }
      if (msg.types !== undefined && msg.types !== "") {
        rec.types = (Array.isArray(msg.types) ? msg.types : String(msg.types).split(/[ ,]+/).filter(Boolean)) as RefinePatchesParams["types"];
      }
      return refinePatchesProblem(rec) ? undefined : rec;
    }
    case "linearize":
      return { op };
    case "refine": {
      const levels = num("levels", 1);
      if (levels <= 0) return undefined;
      const follow = parseRoundOption(msg.round);
      if (msg.round !== undefined && msg.round !== false && follow === undefined) return undefined;
      const tie = variableNames(msg.tie);
      if (tie === undefined) return undefined;
      const extra = { ...(follow === undefined ? {} : { round: follow }), ...(tie.length ? { tie } : {}) };
      const raw = msg.select as Record<string, unknown> | undefined;
      if (!raw || typeof raw !== "object") return { op, levels: Math.floor(levels), ...extra };
      const by = String(raw.by ?? "");
      if (by === "part") {
        const path = String(raw.path ?? "").trim();
        return path ? { op, levels: Math.floor(levels), select: { by, path }, ...extra } : undefined;
      }
      if (by === "ids") {
        const kind = String(raw.kind ?? "Elements");
        if (kind !== "Elements" && kind !== "Conditions" && kind !== "Geometries") return undefined;
        const ids = Array.isArray(raw.ids)
          ? raw.ids.map((x) => Number(x)).filter((x) => Number.isFinite(x))
          : [];
        return ids.length > 0
          ? { op, levels: Math.floor(levels), select: { by, kind, ids }, ...extra }
          : undefined;
      }
      if (by === "field") {
        const compare = String(raw.compare ?? ">") as RefineCompare;
        if (!REFINE_COMPARES.includes(compare)) return undefined;
        const location = String(raw.location ?? "Elemental");
        if (location !== "Elemental" && location !== "Conditional" && location !== "Nodal") {
          return undefined;
        }
        const value = Number(raw.value ?? 0.5);
        if (!Number.isFinite(value)) return undefined;
        return {
          op,
          levels: Math.floor(levels),
          select: {
            by,
            variable: raw.variable ? String(raw.variable) : undefined,
            compare,
            value,
            location,
            ...(REFINE_CRITERIA.includes(raw.criterion as RefineCriterion) && raw.criterion !== "value"
              ? { criterion: raw.criterion as RefineCriterion }
              : {}),
            ...(raw.skipGaps === true ? { skipGaps: true } : {}),
            ...(Number(raw.minSize) > 0 ? { minSize: Number(raw.minSize) } : {}),
          },
          ...extra,
        };
      }
      return undefined;
    }
    case "simplexify":
      return { op };
    case "crop":
    case "cutOut": {
      const kind = msg.kind;
      const mode = msg.mode;
      if (mode !== undefined && !(typeof mode === "string" && CROP_MODES.has(mode))) return undefined;
      const modeVal = mode as "all" | "any" | undefined;
      const named = typeof msg.name === "string" && msg.name.trim() ? { name: msg.name.trim() } : {};
      const vec3 = (v: unknown): [number, number, number] | undefined =>
        Array.isArray(v) && v.length === 3 && v.every((x) => Number.isFinite(Number(x)))
          ? (v.map(Number) as [number, number, number])
          : undefined;
      if (kind === "bbox") {
        const lo = vec3(msg.lo);
        const hi = vec3(msg.hi);
        if (!lo || !hi) return undefined;
        return op === "crop" ? { op, kind, lo, hi, mode: modeVal } : { op, kind, lo, hi, ...named };
      }
      if (kind === "plane") {
        const point = vec3(msg.point);
        const normal = vec3(msg.normal);
        if (!point || !normal) return undefined;
        return op === "crop" ? { op, kind, point, normal, mode: modeVal } : { op, kind, point, normal, ...named };
      }
      return undefined;
    }
    case "fieldCalc": {
      const expr = msg.expr;
      const location = msg.location;
      const output = msg.output;
      return typeof expr === "string" &&
        expr.length > 0 &&
        typeof location === "string" &&
        FIELD_LOCATIONS.has(location) &&
        typeof output === "string" &&
        output.length > 0
        ? { op, expr, location: location as Extract<OpRecord, { op: "fieldCalc" }>["location"], output, ...(isUnitRecord(msg.units) ? { units: msg.units } : {}) }
        : undefined;
    }
    case "fieldGradient": {
      const variable = msg.variable;
      if (typeof variable !== "string" || variable.length === 0) return undefined;
      const rec: Extract<OpRecord, { op: "fieldGradient" }> = { op, variable };
      const operator = msg.operator;
      if (operator !== undefined) {
        if (!GRADIENT_OPERATORS.includes(operator as GradientOperator)) return undefined;
        rec.operator = operator as GradientOperator;
      }
      const method = msg.method;
      if (method !== undefined) {
        if (!GRADIENT_METHODS.includes(method as GradientMethod)) return undefined;
        rec.method = method as GradientMethod;
      }
      const output = msg.output;
      if (typeof output === "string" && output.trim().length > 0) rec.output = output.trim();
      return rec;
    }
    case "fieldHessian": {
      const variable = msg.variable;
      if (typeof variable !== "string" || variable.length === 0) return undefined;
      const rec: Extract<OpRecord, { op: "fieldHessian" }> = { op, variable };
      const method = msg.method;
      if (method !== undefined) {
        if (!GRADIENT_METHODS.includes(method as GradientMethod)) return undefined;
        rec.method = method as GradientMethod;
      }
      const output = msg.output;
      if (typeof output === "string" && output.trim().length > 0) rec.output = output.trim();
      return rec;
    }
    case "estimateError": {
      const variable = msg.variable;
      if (typeof variable !== "string" || variable.length === 0) return undefined;
      const rec: Extract<OpRecord, { op: "estimateError" }> = { op, variable };
      if (msg.preset !== undefined && msg.preset !== "") {
        if (msg.preset !== "zz" && msg.preset !== "stressError") return undefined;
        rec.preset = msg.preset;
      }
      const marking = msg.marking;
      if (marking !== undefined && marking !== "") {
        if (!ERROR_MARKINGS.includes(marking as ErrorMarking)) return undefined;
        rec.marking = marking as ErrorMarking;
      }
      // Only "fraction"/"dorfler" constrain the value to (0, 1]; "absolute" is
      // an indicator threshold, so any finite number is legitimate there. The
      // range check itself lives in estimateErrorModel, which owns the meaning.
      if (msg.markingValue !== undefined && msg.markingValue !== "") {
        const v = Number(msg.markingValue);
        if (!Number.isFinite(v)) return undefined;
        rec.markingValue = v;
      }
      const output = msg.output;
      if (typeof output === "string" && output.trim().length > 0) rec.output = output.trim();
      if (msg.materials !== undefined) {
        let mRaw: unknown = msg.materials;
        if (typeof mRaw === "string") {
          try { mRaw = JSON.parse(mRaw); } catch { return undefined; }
        }
        if (!mRaw || typeof mRaw !== "object" || Array.isArray(mRaw)) return undefined;
        const mats: Record<string, { youngModulus: number; poissonRatio: number }> = {};
        for (const [k, v] of Object.entries(mRaw as Record<string, unknown>)) {
          if (!v || typeof v !== "object") return undefined;
          const mv = v as Record<string, unknown>;
          const E = Number(mv.youngModulus);
          const nu = Number(mv.poissonRatio);
          if (!Number.isFinite(E) || E <= 0 || !Number.isFinite(nu) || nu <= -1 || nu >= 0.5) return undefined;
          mats[k] = { youngModulus: E, poissonRatio: nu };
        }
        rec.materials = mats;
      }
      if (msg.planeStrain !== undefined) {
        if (typeof msg.planeStrain === "boolean") rec.planeStrain = msg.planeStrain;
        else if (msg.planeStrain === "true" || msg.planeStrain === "false") rec.planeStrain = msg.planeStrain === "true";
        else return undefined;
      }
      if (msg.cornerShareThreshold !== undefined && msg.cornerShareThreshold !== "") {
        const t = Number(msg.cornerShareThreshold);
        if (!Number.isFinite(t) || t <= 0 || t > 1) return undefined;
        rec.cornerShareThreshold = t;
      }
      return rec;
    }
    case "sdfDistance": {
      const path = typeof msg.path === "string" ? msg.path.trim() : "";
      const part = typeof msg.part === "string" ? msg.part.trim() : "";
      const skin = msg.skin === true;
      // Mutually exclusive, like remesh's distanceSurfacePath/distanceSurfacePart/
      // distanceSurfaceSkin — the sidebar enforces this itself, so a message
      // naming more than one (or none) is malformed input.
      if ([path, part, skin].filter(Boolean).length !== 1) return undefined;
      const rec: Extract<OpRecord, { op: "sdfDistance" }> = path
        ? { op, path }
        : skin
          ? { op, skin: true }
          : { op, part };
      const sign = msg.sign;
      if (sign !== undefined && sign !== "") {
        if (!SDF_SIGNS.includes(sign as SdfSign)) return undefined;
        rec.sign = sign as SdfSign;
      }
      if (msg.band !== undefined && msg.band !== "") {
        const v = Number(msg.band);
        if (!Number.isFinite(v) || v < 0) return undefined;
        rec.band = v;
      }
      const output = msg.output;
      if (typeof output === "string" && output.trim().length > 0) rec.output = output.trim();
      return rec;
    }
    case "transferField": {
      const path = msg.path;
      if (typeof path !== "string" || path.length === 0) return undefined;
      const rec: Extract<OpRecord, { op: "transferField" }> = { op, path };
      const arrays = msg.arrays;
      if (arrays !== undefined) {
        // A comma-separated string is what the sidebar's text input produces;
        // an array is what a recipe carries. Both mean the same thing.
        const list =
          typeof arrays === "string"
            ? arrays.split(",")
            : Array.isArray(arrays)
              ? arrays
              : undefined;
        if (!list) return undefined;
        const names = list.map((x) => String(x).trim()).filter((x) => x.length > 0);
        if (names.length > 0) rec.arrays = names;
      }
      const onConflict = msg.onConflict;
      if (onConflict !== undefined && onConflict !== "") {
        if (!TRANSFER_CONFLICTS.includes(onConflict as TransferOnConflict)) return undefined;
        rec.onConflict = onConflict as TransferOnConflict;
      }
      if (msg.fill !== undefined && msg.fill !== "") {
        const fill = Number(msg.fill);
        if (!Number.isFinite(fill)) return undefined;
        rec.fill = fill;
      }
      const preserve = msg.preserve;
      if (preserve !== undefined && preserve !== "") {
        if (!TRANSFER_PRESERVES.includes(preserve as TransferPreserve)) return undefined;
        rec.preserve = preserve as TransferPreserve;
      }
      return rec;
    }
    case "averageField": {
      const variable = msg.variable;
      const direction = msg.direction;
      if (typeof variable !== "string" || variable.length === 0) return undefined;
      if (typeof direction !== "string" || !AVERAGE_DIRECTIONS.has(direction)) return undefined;
      const rec: Extract<OpRecord, { op: "averageField" }> = {
        op,
        variable,
        direction: direction as AverageDirection,
      };
      const target = msg.target;
      if (target !== undefined) {
        if (typeof target !== "string" || !CELL_BLOCK_KINDS.has(target)) return undefined;
        rec.target = target as CellBlockKind;
      }
      const output = msg.output;
      if (typeof output === "string" && output.length > 0) rec.output = output;
      return rec;
    }
    case "renameField": {
      const kind = msg.kind;
      const variable = msg.variable;
      const newName = typeof msg.newName === "string" ? msg.newName.trim() : "";
      if (typeof kind !== "string" || !FIELD_LOCATIONS.has(kind)) return undefined;
      if (typeof variable !== "string" || variable.length === 0) return undefined;
      if (!isValidFieldName(newName)) return undefined;
      const rec: Extract<OpRecord, { op: "renameField" }> = { op, kind: kind as FieldBlockKind, variable, newName };
      const oc = msg.onConflict;
      if (oc !== undefined && oc !== "") {
        if (oc !== "error" && oc !== "overwrite") return undefined;
        rec.onConflict = oc;
      }
      return rec;
    }
    case "keepFields":
    case "dropFields": {
      const raw = msg.variables;
      const list = typeof raw === "string" ? raw.split(",") : Array.isArray(raw) ? raw : undefined;
      if (!list) return undefined;
      const variables = list.map((x) => String(x).trim()).filter((x) => x.length > 0);
      if (variables.length === 0) return undefined;
      const rec: Extract<OpRecord, { op: "keepFields" | "dropFields" }> = { op, variables };
      const kind = msg.kind;
      if (kind !== undefined && kind !== "") {
        if (typeof kind !== "string" || !FIELD_LOCATIONS.has(kind)) return undefined;
        rec.kind = kind as FieldBlockKind;
      }
      return rec;
    }
    case "markComponents": {
      const rec: Extract<OpRecord, { op: "markComponents" }> = { op };
      const output = msg.output;
      if (typeof output === "string" && output.trim().length > 0) {
        if (!isValidFieldName(output.trim())) return undefined;
        rec.output = output.trim();
      }
      if (msg.fragmentFraction !== undefined && msg.fragmentFraction !== "") {
        const v = Number(msg.fragmentFraction);
        if (!Number.isFinite(v) || v < 0 || v > 1) return undefined;
        rec.fragmentFraction = v;
      }
      return rec;
    }
    case "convertFieldUnits": {
      const variable = msg.variable;
      if (typeof variable !== "string" || variable.length === 0) return undefined;
      const rec: Extract<OpRecord, { op: "convertFieldUnits" }> = { op, variable };
      const hasDensity = msg.density !== undefined && msg.density !== "";
      const df = msg.densityField;
      const hasField =
        (typeof df === "string" && df.length > 0) ||
        (typeof df === "object" && df !== null && typeof (df as { variable?: unknown }).variable === "string");
      if (hasDensity === hasField) return undefined;
      if (hasDensity) {
        const density = Number(msg.density);
        if (!(Number.isFinite(density) && density > 0)) return undefined;
        rec.density = density;
      } else if (typeof df === "string") {
        rec.densityField = { variable: df };
      } else {
        const dv = (df as { variable: unknown }).variable;
        if (typeof dv !== "string" || dv.length === 0) return undefined;
        const dk = (df as { kind?: unknown }).kind;
        if (dk !== undefined && dk !== "") {
          if (typeof dk !== "string" || !FIELD_LOCATIONS.has(dk)) return undefined;
          rec.densityField = { variable: dv, kind: dk as FieldBlockKind };
        } else {
          rec.densityField = { variable: dv };
        }
      }
      const kind = msg.kind;
      if (kind !== undefined && kind !== "") {
        if (typeof kind !== "string" || !FIELD_LOCATIONS.has(kind)) return undefined;
        rec.kind = kind as FieldBlockKind;
      }
      const output = typeof msg.output === "string" ? msg.output.trim() : "";
      if (output) {
        if (!isValidFieldName(output)) return undefined;
        rec.output = output;
      }
      const ref = msg.reference;
      if (ref !== undefined && ref !== "") {
        if (ref !== "gauge" && ref !== "absolute") return undefined;
        rec.reference = ref;
      }
      return rec;
    }
    case "conditionField": {
      const kind = msg.kind;
      const variable = msg.variable;
      const mode = msg.mode;
      if (typeof kind !== "string" || !FIELD_LOCATIONS.has(kind)) return undefined;
      if (typeof variable !== "string" || variable.length === 0) return undefined;
      if (typeof mode !== "string" || !(CONDITION_MODES as readonly string[]).includes(mode)) return undefined;
      const rec: Extract<OpRecord, { op: "conditionField" }> = {
        op,
        kind: kind as FieldBlockKind,
        variable,
        mode: mode as ConditionFieldParams["mode"],
      };
      for (const key of ["lo", "hi", "nanReplacement"] as const) {
        const v = msg[key];
        if (v === undefined || v === "") continue;
        const n = Number(v);
        if (!Number.isFinite(n)) return undefined;
        rec[key] = n;
      }
      if (rec.mode === "clamp" && rec.lo !== undefined && rec.hi !== undefined && rec.lo > rec.hi) return undefined;
      if (rec.mode === "normalize" && (rec.lo ?? 0) >= (rec.hi ?? 1)) return undefined;
      const scope = msg.scope;
      if (scope !== undefined && scope !== "") {
        if (typeof scope !== "string" || !(CONDITION_SCOPES as readonly string[]).includes(scope)) return undefined;
        rec.scope = scope as ConditionFieldParams["scope"];
      }
      const nan = msg.nanPolicy;
      if (nan !== undefined && nan !== "") {
        if (typeof nan !== "string" || !(NAN_POLICIES as readonly string[]).includes(nan)) return undefined;
        rec.nanPolicy = nan as ConditionFieldParams["nanPolicy"];
      }
      const output = msg.output;
      if (typeof output === "string" && output.trim().length > 0) {
        if (!isValidFieldName(output.trim())) return undefined;
        rec.output = output.trim();
      }
      return rec;
    }
    case "reduceField": {
      const variable = msg.variable;
      if (typeof variable !== "string" || variable.length === 0) return undefined;
      const kind =
        typeof msg.kind === "string" && FIELD_LOCATIONS.has(msg.kind)
          ? (msg.kind as FieldBlockKind)
          : "Nodal";
      const reduction = msg.reduction;
      if (typeof reduction !== "string" || !(GLOBAL_REDUCTIONS as readonly string[]).includes(reduction)) {
        return undefined;
      }
      const output =
        typeof msg.output === "string" && msg.output.trim().length > 0
          ? msg.output.trim()
          : defaultGlobalName(variable, reduction as GlobalReduction);
      return { op, variable, kind, reduction: reduction as GlobalReduction, output };
    }
    case "addHangingNodeConstraints": {
      const rec: Extract<OpRecord, { op: "addHangingNodeConstraints" }> = { op };
      const vars = variableNames(msg.variables);
      if (vars === undefined) return undefined;
      if (vars.length) rec.variables = vars;
      return rec;
    }
    case "createConstraint": {
      const nums = (v: unknown): number[] | undefined => {
        const raw = Array.isArray(v) ? v : typeof v === "string" ? v.split(/[\s,]+/).filter(Boolean) : undefined;
        if (!raw) return undefined;
        const out = raw.map(Number);
        return out.every(Number.isFinite) ? out : undefined;
      };
      const slave = Number(msg.slave);
      const masters = nums(msg.masters);
      const weights = nums(msg.weights);
      const variable = typeof msg.variable === "string" ? msg.variable.trim() : "";
      if (!Number.isInteger(slave) || !masters || !weights || !variable) return undefined;
      const rec: Extract<OpRecord, { op: "createConstraint" }> = { op, slave, masters, weights, variable };
      if (msg.masterVariables !== undefined) {
        const vars = typeof msg.masterVariables === "string" ? msg.masterVariables.split(/[,\s]+/) : msg.masterVariables;
        if (!Array.isArray(vars) || vars.length !== masters.length || !vars.every(v => typeof v === "string" && v.trim())) return undefined;
        rec.masterVariables = vars.map(v => v.trim());
      }
      if (msg.constant !== undefined && msg.constant !== "") {
        const c = Number(msg.constant);
        if (!Number.isFinite(c)) return undefined;
        rec.constant = c;
      }
      if (typeof msg.part === "string" && msg.part.trim()) rec.part = msg.part.trim();
      return rec;
    }
    case "deleteConstraint": {
      const raw = Array.isArray(msg.ids) ? msg.ids : typeof msg.ids === "string" ? msg.ids.split(/[\s,]+/).filter(Boolean) : undefined;
      const ids = raw?.map(Number);
      if (!ids || ids.length === 0 || !ids.every((v) => Number.isInteger(v) && v > 0)) return undefined;
      return { op, ids };
    }
    case "renumber": {
      const rec: Extract<OpRecord, { op: "renumber" }> = { op };
      const target = msg.target;
      if (target !== undefined) {
        if (typeof target !== "string" || !RENUMBER_TARGETS.has(target as RenumberTarget)) {
          return undefined;
        }
        rec.target = target as RenumberTarget;
      }
      if (msg.start !== undefined) {
        const s = num("start");
        if (!Number.isInteger(s) || s < 1) return undefined;
        rec.start = s;
      }
      return rec;
    }
    case "mergeMesh": {
      // `paths` is today's shape; a lone `path` is the pre-N-ary spelling.
      const raw = Array.isArray(msg.paths) ? msg.paths : msg.path !== undefined ? [msg.path] : [];
      const paths = raw.filter((p): p is string => typeof p === "string" && p.length > 0);
      if (paths.length === 0 || paths.length !== raw.length) return undefined;
      const rec: Extract<OpRecord, { op: "mergeMesh" }> = { op, paths };
      if (msg.weld !== undefined) rec.weld = Boolean(msg.weld);
      if (msg.tolerance !== undefined) {
        const t = num("tolerance");
        if (!(t > 0)) return undefined;
        rec.tolerance = t;
      }
      if (typeof msg.name === "string" && msg.name.length > 0) rec.name = msg.name;
      return rec;
    }
    case "mergePartitions": {
      const raw = Array.isArray(msg.paths) ? msg.paths : [];
      const paths = raw.filter((p): p is string => typeof p === "string" && p.length > 0);
      return paths.length > 0 && paths.length === raw.length ? { op, paths } : undefined;
    }
    case "remesh": {
      const mode = typeof msg.mode === "string" && REMESH_MODES.has(msg.mode) ? msg.mode : "factor";
      const rec: Extract<OpRecord, { op: "remesh" }> = {
        op,
        mode: mode as "factor" | "hsiz" | "optimize" | "expr" | "aniso" | "wall",
      };
      const distanceSurfacePath =
        typeof msg.distanceSurfacePath === "string" ? msg.distanceSurfacePath.trim() : "";
      const distanceSurfacePart =
        typeof msg.distanceSurfacePart === "string" ? msg.distanceSurfacePart.trim() : "";
      // Mutually exclusive — the sidebar enforces this itself (picking one
      // clears the other), so a message naming both is malformed input.
      const distanceSurfaceSkin = msg.distanceSurfaceSkin === true;
      if ([distanceSurfacePath, distanceSurfacePart, distanceSurfaceSkin].filter(Boolean).length > 1) {
        return undefined;
      }
      if (distanceSurfacePath) rec.distanceSurfacePath = distanceSurfacePath;
      if (distanceSurfacePart) rec.distanceSurfacePart = distanceSurfacePart;
      if (distanceSurfaceSkin) rec.distanceSurfaceSkin = true;
      // `model` (when the caller has one — see this function's own doc
      // comment) widens the sizing formula's scope with the mesh's own
      // existing Nodal field names, so a variable computed via the Variables
      // panel (or fieldCalc/sdfDistance directly) is usable here too.
      const fieldVars = model
        ? fieldScopeVariables(
            model.fields.filter((f) => f.kind === "Nodal"),
            false
          )
        : [];
      const globalVars = model ? Object.keys(model.globals ?? {}).map((n) => n.toLowerCase()) : [];
      const allowedVars = remeshSizeExprVars(
        Boolean(distanceSurfacePath || distanceSurfacePart || distanceSurfaceSkin),
        fieldVars,
        globalVars
      );
      if (mode === "factor") {
        const factor = num("factor", 1);
        if (!(factor > 0)) return undefined;
        rec.factor = factor;
      } else if (mode === "hsiz") {
        const hsiz = num("hsiz");
        if (!(hsiz > 0)) return undefined;
        rec.hsiz = hsiz;
      } else if (mode === "expr") {
        const sizeExpr = typeof msg.sizeExpr === "string" ? msg.sizeExpr.trim() : "";
        if (!sizeExpr || validateSizeExpr(sizeExpr, allowedVars) !== undefined) return undefined;
        rec.sizeExpr = sizeExpr;
        const parts = parseSizeParts(msg.sizeParts, allowedVars);
        if (parts.length) rec.sizeParts = parts;
      } else if (mode === "aniso") {
        const variable = typeof msg.variable === "string" ? msg.variable.trim() : "";
        if (!variable) return undefined;
        rec.variable = variable;
        if (msg.method !== undefined && msg.method !== "") {
          if (!GRADIENT_METHODS.includes(msg.method as GradientMethod)) return undefined;
          rec.method = msg.method as GradientMethod;
        }
      } else if (mode === "wall") {
        const variable = typeof msg.variable === "string" ? msg.variable.trim() : "";
        if (!variable) return undefined;
        rec.variable = variable;
        const firstHeight = Number(msg.firstHeight);
        if (!(Number.isFinite(firstHeight) && firstHeight > 0)) return undefined;
        rec.firstHeight = firstHeight;
        const wallBounds: Record<"growth" | "tangentialSize" | "tangentialGrowth" | "maxAspect", (v: number) => boolean> = {
          growth: (v) => v >= 1,
          tangentialSize: (v) => v > 0,
          tangentialGrowth: (v) => v >= 0,
          maxAspect: (v) => v >= 1,
        };
        for (const k of Object.keys(wallBounds) as (keyof typeof wallBounds)[]) {
          if (msg[k] === undefined || msg[k] === "") continue;
          const v = Number(msg[k]);
          if (!(Number.isFinite(v) && wallBounds[k](v))) return undefined;
          rec[k] = v;
        }
        if (msg.method !== undefined && msg.method !== "") {
          if (!GRADIENT_METHODS.includes(msg.method as GradientMethod)) return undefined;
          rec.method = msg.method as GradientMethod;
        }
        const cap = typeof msg.sizeExpr === "string" ? msg.sizeExpr.trim() : "";
        if (cap) {
          if (validateSizeExpr(cap, allowedVars) !== undefined) return undefined;
          rec.sizeExpr = cap;
        }
      }
      const frozen = parseFrozen(msg.frozen);
      if (frozen) rec.frozen = frozen;
      else if (msg.frozen !== undefined) return undefined;
      const localSizes = parseLocalSizes(msg.localSizes);
      if (localSizes) rec.localSizes = localSizes;
      else if (msg.localSizes !== undefined) return undefined;
      copyMmgTuning(msg, rec);
      const angle = Number(msg.angleDetection);
      if (Number.isFinite(angle)) rec.angleDetection = angle;
      for (const k of ["nosurf", "noinsert", "noswap", "nomove"] as const) {
        if (msg[k]) rec[k] = true;
      }
      return rec;
    }
    case "levelset": {
      const variable = msg.variable;
      if (typeof variable !== "string" || variable.length === 0) return undefined;
      const rec: Extract<OpRecord, { op: "levelset" }> = { op, variable };
      const isovalue = Number(msg.isovalue);
      if (Number.isFinite(isovalue) && isovalue !== 0) rec.isovalue = isovalue;
      if (msg.isosurf) rec.isosurf = true;
      // MMG accepts any rmc without complaint and a value above a real domain's
      // volume fraction silently deletes that domain, so the range is checked here.
      if (msg.rmc !== undefined && msg.rmc !== "") {
        const rmc = Number(msg.rmc);
        if (!(Number.isFinite(rmc) && rmc > 0 && rmc < 1)) return undefined;
        rec.rmc = rmc;
      }
      if (msg.keepMaterials) rec.keepMaterials = true;
      const noSplit = parseFrozen(msg.noSplit);
      if (noSplit) {
        if (noSplit.length > 0) {
          rec.noSplit = noSplit;
          rec.keepMaterials = true; // no-split is only meaningful with a material map
        }
      } else if (msg.noSplit !== undefined) return undefined;
      const baseRefs = parseFrozen(msg.baseRefs);
      if (baseRefs) {
        if (baseRefs.length > 0) rec.baseRefs = baseRefs;
      } else if (msg.baseRefs !== undefined) return undefined;
      copyMmgTuning(msg, rec);
      return rec;
    }
    default:
      return undefined;
  }
}

/**
 * Validates a raw `frozen` value into `{kind, target}[]`. Rows with an unknown
 * kind or an empty target are dropped (the `parseSizeParts` convention);
 * a non-array value is invalid.
 */
function parseFrozen(raw: unknown): FrozenSelector[] | undefined {
  if (raw === undefined) return undefined;
  if (!Array.isArray(raw)) return undefined;
  const out: FrozenSelector[] = [];
  for (const entry of raw) {
    const e = entry as { kind?: unknown; target?: unknown };
    const kind = typeof e?.kind === "string" ? e.kind : "";
    const target = typeof e?.target === "string" ? e.target.trim() : "";
    if (target && FROZEN_KINDS.has(kind)) {
      out.push({ kind: kind as FrozenSelector["kind"], target });
    }
  }
  return out;
}

/**
 * Validates a raw `localSizes` value. Every row needs a known kind, a
 * non-empty target and all three positive bounds (a missing bound has no MMG
 * "unset" spelling worth guessing at).
 */
function parseLocalSizes(raw: unknown): LocalSizeOverride[] | undefined {
  if (raw === undefined) return undefined;
  if (!Array.isArray(raw)) return undefined;
  const out: LocalSizeOverride[] = [];
  for (const entry of raw) {
    const e = entry as { kind?: unknown; target?: unknown; hmin?: unknown; hmax?: unknown; hausd?: unknown };
    const kind = typeof e?.kind === "string" ? e.kind : "";
    const target = typeof e?.target === "string" ? e.target.trim() : "";
    const hmin = Number(e?.hmin);
    const hmax = Number(e?.hmax);
    const hausd = Number(e?.hausd);
    if (!target || !FROZEN_KINDS.has(kind)) return undefined;
    if (!(hmin > 0 && hmax > 0 && hausd > 0)) return undefined;
    out.push({ kind: kind as LocalSizeOverride["kind"], target, hmin, hmax, hausd });
  }
  return out;
}

/**
 * Validates a raw `sizeParts` value into `{path, expr}[]`, keeping only entries
 * with a non-empty path and a parseable expression (invalid rows are dropped).
 * `allowedVars` mirrors whatever the global expression was validated against
 * (see `remeshSizeExprVars`), so a `d` override is only accepted alongside a
 * distance surface.
 */
function parseSizeParts(
  raw: unknown,
  allowedVars: readonly string[] = SIZE_EXPR_VARIABLES
): { path: string; expr: string }[] {
  if (!Array.isArray(raw)) return [];
  const out: { path: string; expr: string }[] = [];
  for (const entry of raw) {
    const e = entry as { path?: unknown; expr?: unknown };
    const path = typeof e?.path === "string" ? e.path.trim() : "";
    const expr = typeof e?.expr === "string" ? e.expr.trim() : "";
    if (path && expr && validateSizeExpr(expr, allowedVars) === undefined) out.push({ path, expr });
  }
  return out;
}

/** Copies the optional positive MMG tuning params (hmin/hmax/hausd/hgrad/module). */
function copyMmgTuning(
  msg: Record<string, unknown>,
  rec: { hmin?: number; hmax?: number; hausd?: number; hgrad?: number; module?: "auto" | "mmg3d" | "mmgs" | "mmg2d" }
): void {
  for (const k of ["hmin", "hmax", "hausd", "hgrad"] as const) {
    const v = Number(msg[k]);
    if (Number.isFinite(v) && v > 0) rec[k] = v;
  }
  if (typeof msg.module === "string" && MMG_MODULES.has(msg.module) && msg.module !== "auto") {
    rec.module = msg.module as "mmg3d" | "mmgs" | "mmg2d";
  }
}

/** Serializes an op list to a JSON recipe string. */
export function serializeOps(
  ops: OpRecord[],
  source: string,
  /**
   * Optional header naming what wrote the recipe (former roadmap item 6, delivered 2026-10-01). `parseOpsJson`
   * reads only `operations`, so an old reader ignores it and `RECIPE_VERSION`
   * stays 1. Machine-local solver status never belongs here.
   */
  provenance?: { kernel?: string; tool?: string }
): string {
  return JSON.stringify(
    { version: RECIPE_VERSION, source, ...(provenance ? { provenance } : {}), operations: ops },
    null,
    2
  );
}

/** Parses a JSON recipe, keeping only well-formed known ops; collects warnings. */
export function parseOpsJson(text: string): { operations: OpRecord[]; warnings: string[] } {
  const warnings: string[] = [];
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    return { operations: [], warnings: ["File is not valid JSON."] };
  }
  const obj = raw as { operations?: unknown };
  if (!obj || !Array.isArray(obj.operations)) {
    return { operations: [], warnings: ["No \"operations\" array in the recipe."] };
  }
  const operations: OpRecord[] = [];
  for (const entry of obj.operations) {
    const rec = entry as { op?: unknown };
    const name = rec?.op;
    if (typeof name !== "string" || !KNOWN_OPS.has(name as OpName)) {
      warnings.push(`Skipped unknown operation "${String(name)}".`);
      continue;
    }
    if (!validateParams(rec as OpRecord, warnings)) continue;
    operations.push(normalizeRecord(rec as OpRecord));
  }
  return { operations, warnings };
}

/**
 * Recipe tolerance: rewrites a legacy/shorthand record into today's canonical
 * shape. Deliberately NOT `opRecordFromMessage`, which would also apply every
 * op's defaults and so silently rewrite records that were already fine (a
 * `rotate` with no centre would gain an explicit `cx/cy/cz` of 0).
 */
function normalizeRecord(rec: OpRecord): OpRecord {
  if (rec.op === "mergeMesh" && !(rec.paths && rec.paths.length > 0) && rec.path) {
    const { path: legacy, ...rest } = rec;
    return { ...rest, paths: [legacy] };
  }
  return rec;
}

/** Verifies an op record carries the params its type requires. */
function validateParams(rec: OpRecord, warnings: string[]): boolean {
  const bad = (why: string): boolean => {
    warnings.push(`Skipped "${rec.op}": ${why}.`);
    return false;
  };
  const nums = (keys: string[]): boolean =>
    keys.every((k) => typeof (rec as unknown as Record<string, unknown>)[k] === "number");
  if (is181Op(rec.op)) return parse181(rec.op, rec as Record<string, unknown>) ? true : bad("missing or invalid parameter");
  switch (rec.op) {
    case "linearToQuadratic":
      return rec.round === undefined || parseRoundOption(rec.round) !== undefined ? true : bad("invalid round");
    case "mergeNodes":
      return typeof rec.tolerance === "number" && rec.tolerance > 0
        ? true
        : bad("missing/invalid tolerance");
    case "insertCrack": {
      const triple = (v: unknown): boolean => Array.isArray(v) && v.length === 3 && v.every((x) => typeof x === "number" && Number.isFinite(x));
      if (!["ellipse", "rectangle", "straight"].includes(rec.shape)) return bad("invalid shape");
      if (!triple(rec.center) || !triple(rec.normal) || (rec.direction !== undefined && !triple(rec.direction))) return bad("center, normal and direction are three numbers each");
      for (const k of ["a", "b", "size"] as const) if (rec[k] !== undefined && !(typeof rec[k] === "number" && rec[k]! > 0)) return bad(`invalid ${k}`);
      return rec.radius === undefined || (typeof rec.radius === "number" && rec.radius >= 0) ? true : bad("invalid radius");
    }
    case "sewBorders":
      if (rec.tolerance !== undefined && !(typeof rec.tolerance === "number" && rec.tolerance > 0)) return bad("invalid tolerance");
      if (rec.fixed !== undefined && !["first", "second", "middle"].includes(rec.fixed)) return bad("invalid fixed");
      return rec.pairs === undefined || (Array.isArray(rec.pairs) && rec.pairs.every((n) => Number.isInteger(n) && n > 0)) ? true : bad("invalid pairs");
    case "collapseSlivers":
      return rec.fraction === undefined || (typeof rec.fraction === "number" && rec.fraction > 0)
        ? true
        : bad("missing/invalid fraction");
    case "scale":
      if (rec.part !== undefined && typeof rec.part !== "string") return bad("invalid part");
      return nums(["sx", "sy", "sz"]) ? true : bad("missing/invalid scale factors");
    case "translate":
      if (rec.part !== undefined && typeof rec.part !== "string") return bad("invalid part");
      return nums(["dx", "dy", "dz"]) ? true : bad("missing/invalid translation");
    case "applyDisplacement":
      if (typeof rec.variable !== "string" || rec.variable.length === 0) return bad("missing/invalid variable");
      if (rec.scale !== undefined && typeof rec.scale !== "number") return bad("missing/invalid scale");
      return true;
    case "limitCheck": {
      if (typeof rec.variable !== "string" || rec.variable.length === 0) return bad("missing/invalid variable");
      if (validateTensorSpec({ layout: rec.layout, invariant: "vonMises", ...(rec.shear ? { shear: rec.shear } : {}) })) {
        return bad("missing/invalid layout");
      }
      const hasSmp = rec.allowables && typeof rec.allowables === "object" && Object.keys(rec.allowables).length > 0;
      const hasProp = rec.propertiesAllowables && typeof rec.propertiesAllowables === "object" && Object.keys(rec.propertiesAllowables).length > 0;
      if (!hasSmp && !hasProp) return bad("missing allowables");
      return true;
    }
    case "plyFailure": {
      if (typeof rec.variable !== "string" || rec.variable.length === 0) return bad("missing/invalid variable");
      if (validateTensorSpec({ layout: rec.layout, invariant: "vonMises", ...(rec.shear ? { shear: rec.shear } : {}) })) {
        return bad("missing/invalid layout");
      }
      if (!Array.isArray(rec.angles) || rec.angles.length === 0 || !rec.angles.every((a) => typeof a === "number" && Number.isFinite(a))) {
        return bad("missing/invalid angles");
      }
      if (!Array.isArray(rec.strengths) || rec.strengths.length !== rec.angles.length) return bad("one strength set per ply required");
      return true;
    }
    case "transformField": {
      if (typeof rec.variable !== "string" || rec.variable.length === 0) return bad("missing/invalid variable");
      if (validateCoordinateFrame(rec.frame)) return bad("missing/invalid frame");
      if (rec.layout !== undefined && validateTensorSpec({ layout: rec.layout, invariant: "vonMises", ...(rec.shear ? { shear: rec.shear } : {}) })) {
        return bad("invalid layout");
      }
      return true;
    }
    case "rotate": {
      if (rec.part !== undefined && typeof rec.part !== "string") return bad("invalid part");
      const centerOk = (["cx", "cy", "cz"] as const).every(
        (k) => rec[k] === undefined || typeof rec[k] === "number"
      );
      return (rec.axis === "x" || rec.axis === "y" || rec.axis === "z") &&
        typeof rec.angle === "number" &&
        centerOk
        ? true
        : bad("missing/invalid axis/angle/center");
    }
    case "deleteSubModelPart":
      return typeof rec.path === "string" && rec.path.length > 0
        ? true
        : bad("missing path");
    case "renameSubModelPart":
      return typeof rec.path === "string" && rec.path.length > 0 &&
        typeof rec.newName === "string" && rec.newName.length > 0
        ? true
        : bad("missing path/newName");
    case "createSubModelPart":
      // An empty parentPath is the top level, so only the NAME must be non-empty.
      return typeof rec.parentPath === "string" &&
        typeof rec.name === "string" && rec.name.trim().length > 0
        ? true
        : bad("missing parentPath/name");
    case "moveSubModelPart":
      return typeof rec.path === "string" && rec.path.length > 0 &&
        typeof rec.newParentPath === "string"
        ? true
        : bad("missing path/newParentPath");
    case "regionAlgebra":
      return ["union", "intersection", "difference"].includes(rec.operation) && Array.isArray(rec.inputs) && rec.inputs.length >= 2 && rec.inputs.every(p => typeof p === "string" && p.length > 0) && typeof rec.output === "string" && !!rec.output.trim() ? true : bad("invalid region algebra");
    case "mergeSubModelParts":
      return typeof rec.sourcePath === "string" && rec.sourcePath.length > 0 &&
        typeof rec.targetPath === "string" && rec.targetPath.length > 0
        ? true
        : bad("missing sourcePath/targetPath");
    case "addSubModelPartEntities":
    case "removeSubModelPartEntities": {
      if (typeof rec.path !== "string" || rec.path.length === 0) return bad("missing path");
      if (!SMP_ENTITY_KINDS.includes(rec.kind)) return bad("invalid kind");
      return Array.isArray(rec.ids) &&
        rec.ids.length > 0 &&
        rec.ids.every((v) => typeof v === "number" && Number.isFinite(v))
        ? true
        : bad("missing/invalid ids");
    }
    case "writeMeshSizeFields":
      return MESH_SIZE_TARGETS.has(rec.target) ? true : bad("missing/invalid target");
    case "setElementRadius": {
      if (!(typeof rec.value === "number" && rec.value > 0)) return bad("missing/invalid value");
      if (!RADIUS_MODES.has(rec.mode)) return bad("missing/invalid mode");
      return rec.target === undefined || typeof rec.target === "string"
        ? true
        : bad("invalid target");
    }
    case "setProperty": {
      if (!Number.isInteger(rec.propertyId) || rec.propertyId <= 0) return bad("missing/invalid propertyId");
      if (typeof rec.name !== "string" || !rec.name || /\s/.test(rec.name)) return bad("missing/invalid name");
      return isPropertyValueShape(rec.value) ? true : bad("missing/invalid property value");
    }
    case "createProperty": {
      if (rec.id !== undefined && !(Number.isInteger(rec.id) && rec.id > 0)) return bad("invalid id");
      if (rec.name !== undefined) {
        if (typeof rec.name !== "string" || !rec.name || /\s/.test(rec.name)) return bad("invalid name");
        if (rec.value === undefined) return bad("a named variable needs its value");
      }
      if (rec.value !== undefined && rec.name === undefined) return bad("a value needs its variable name");
      return isPropertyValueShape(rec.value) ? true : bad("missing/invalid property value");
    }
    case "cloneProperty": {
      if (!Number.isInteger(rec.propertyId) || rec.propertyId <= 0) return bad("missing/invalid propertyId");
      return rec.newId === undefined || (Number.isInteger(rec.newId) && rec.newId > 0) ? true : bad("invalid newId");
    }
    case "deleteProperty":
      return Number.isInteger(rec.propertyId) && rec.propertyId > 0 ? true : bad("missing/invalid propertyId");
    case "assignProperty": {
      if (!Number.isInteger(rec.propertyId) || rec.propertyId <= 0) return bad("missing/invalid propertyId");
      if (typeof rec.part === "string" && rec.part.length > 0) return true;
      if (ENTITY_KINDS.includes(rec.kind as EntityKind)) {
        if (!Array.isArray(rec.ids) || rec.ids.some((v) => !Number.isFinite(v))) return bad("missing/invalid ids");
        return true;
      }
      return bad("exactly one of part or kind+ids is required");
    }
    case "createSubModelPartFromSelection": {
      if (typeof rec.parentPath !== "string") return bad("missing parentPath");
      if (typeof rec.name !== "string" || !rec.name) return bad("missing name");
      const seedOK =
        rec.seed === undefined ||
        (rec.seed.kind === "explicit" ||
          (rec.seed.kind === "part" && rec.seed.path.length > 0) ||
          (rec.seed.kind === "field" && rec.seed.variable.length > 0 && Number.isFinite(rec.seed.lo) && Number.isFinite(rec.seed.hi) && FIELD_LOCATIONS.has(rec.seed.blockKind)) ||
          (rec.seed.kind === "quality" && rec.seed.metric.length > 0) ||
          (rec.seed.kind === "property" && Number.isInteger(rec.seed.propertyId) && rec.seed.propertyId > 0) ||
          (rec.seed.kind === "formula" && typeof rec.seed.expr === "string" && rec.seed.expr.length > 0));
      if (!seedOK) return bad("invalid seed");
      const hasSeed = rec.seed !== undefined;
      const pickCount =
        (Array.isArray(rec.elements) ? rec.elements.length : 0) +
        (Array.isArray(rec.conditions) ? rec.conditions.length : 0) +
        (Array.isArray(rec.geometries) ? rec.geometries.length : 0) +
        (Array.isArray(rec.nodes) ? rec.nodes.length : 0);
      if (hasSeed && pickCount > 0) return bad("a seed and explicit id lists are mutually exclusive");
      if (!hasSeed && pickCount === 0) return bad("no selection given (id lists or a seed)");
      return true;
    }
    case "deleteEntities": {
      const count =
        (Array.isArray(rec.elements) ? rec.elements.length : 0) +
        (Array.isArray(rec.conditions) ? rec.conditions.length : 0) +
        (Array.isArray(rec.geometries) ? rec.geometries.length : 0);
      if (count === 0) return bad("no entity ids given");
      for (const list of [rec.elements, rec.conditions, rec.geometries] as (number[] | undefined)[]) {
        if (list && list.some((v) => !Number.isFinite(v))) return bad("missing/invalid ids");
      }
      return true;
    }
    case "shrinkwrap": {
      if ([rec.path, rec.part, rec.skin].filter(Boolean).length !== 1) return bad("exactly one of path/part/skin is required");
      for (const k of ["offset", "blend"] as const) {
        if (rec[k] !== undefined && !Number.isFinite(rec[k])) return bad(`invalid ${k}`);
      }
      if (rec.maxDistance !== undefined && !(Number.isFinite(rec.maxDistance) && rec.maxDistance >= 0)) return bad("invalid maxDistance");
      if (rec.normalWeight !== undefined && rec.normalWeight !== "angle" && rec.normalWeight !== "area") return bad("invalid normalWeight");
      return true;
    }
    case "compareField": {
      if (typeof rec.path !== "string" || rec.path.length === 0) return bad("missing path");
      if (typeof rec.variable !== "string" || rec.variable.length === 0) return bad("missing variable");
      if (!FIELD_LOCATIONS.has(rec.kind)) return bad("missing/invalid kind");
      if (rec.correspondence !== undefined && !(CORRESPONDENCES as readonly string[]).includes(rec.correspondence)) {
        return bad("invalid correspondence");
      }
      if (rec.output !== undefined && (typeof rec.output !== "string" || !isValidFieldName(rec.output))) return bad("invalid output");
      for (const k of ["atol", "rtol"] as const) {
        if (rec[k] !== undefined && !(Number.isFinite(rec[k]) && (rec[k] as number) >= 0)) return bad(`invalid ${k}`);
      }
      return true;
    }
    case "projectToCad": {
      if (typeof rec.path !== "string" || rec.path.length === 0) return bad("missing path");
      for (const k of ["faceField", "edgeField"] as const) {
        if (rec[k] !== undefined && (typeof rec[k] !== "string" || !isValidFieldName(rec[k] as string))) return bad(`invalid ${k}`);
      }
      if (rec.maxDistance !== undefined && !(Number.isFinite(rec.maxDistance) && rec.maxDistance >= 0)) return bad("invalid maxDistance");
      if (rec.trimSamples !== undefined && !(Number.isInteger(rec.trimSamples) && rec.trimSamples >= 1)) return bad("invalid trimSamples");
      return true;
    }
    case "sobolevDeform": {
      if (typeof rec.variable !== "string" || rec.variable.length === 0) return bad("missing variable");
      if (!(typeof rec.lengthScale === "number" && Number.isFinite(rec.lengthScale) && rec.lengthScale >= 0)) {
        return bad("missing/invalid lengthScale");
      }
      if (rec.maxIterations !== undefined && !(Number.isFinite(rec.maxIterations) && rec.maxIterations >= 1)) return bad("invalid maxIterations");
      if (rec.tolerance !== undefined && !(Number.isFinite(rec.tolerance) && rec.tolerance > 0)) return bad("invalid tolerance");
      return true;
    }
    case "curvature": {
      if (rec.dualArea !== undefined && !(CURVATURE_DUAL_AREAS as readonly string[]).includes(rec.dualArea)) {
        return bad("invalid dualArea");
      }
      if (rec.outputPrefix !== undefined && (typeof rec.outputPrefix !== "string" || !isValidFieldName(rec.outputPrefix))) {
        return bad("invalid outputPrefix");
      }
      return true;
    }
    case "thickness": {
      if (rec.direction !== undefined && !(THICKNESS_DIRECTIONS as readonly string[]).includes(rec.direction)) return bad("invalid direction");
      for (const k of ["maxDistance", "threshold", "coneAngle", "coneRays", "maxNormalDeviation"] as const) if (rec[k] !== undefined && !(Number.isFinite(rec[k]) && (rec[k] as number) >= 0)) return bad(`invalid ${k}`);
      if (rec.method !== undefined && !(THICKNESS_METHODS as readonly string[]).includes(rec.method)) return bad("invalid method");
      if (rec.output !== undefined && (typeof rec.output !== "string" || !isValidFieldName(rec.output))) return bad("invalid output");
      return true;
    }
    case "selectRegion": {
      if (typeof rec.name !== "string" || !rec.name.trim() || rec.name.includes("/")) return bad("missing/invalid name");
      if (rec.kind !== undefined && !(SELECT_REGION_KINDS as readonly string[]).includes(rec.kind)) return bad("invalid kind");
      if (rec.mode !== undefined && !(SELECT_REGION_MODES as readonly string[]).includes(rec.mode)) return bad("invalid mode");
      return hasSelectRegionCriterion(rec) ? true : bad("needs at least one criterion");
    }
    case "surfaceRemesh": {
      if (rec.numClusters !== undefined && !(Number.isFinite(rec.numClusters) && rec.numClusters >= 4)) return bad("invalid numClusters");
      if (rec.metric !== undefined && !(SURFACE_REMESH_METRICS as readonly string[]).includes(rec.metric)) return bad("invalid metric");
      for (const k of ["gradation", "maxAnisotropy"] as const) if (rec[k] !== undefined && !(Number.isFinite(rec[k]) && (rec[k] as number) >= 0)) return bad(`invalid ${k}`);
      if (rec.maxAnisotropy !== undefined && (rec.metric ?? "isotropic") !== "anisotropic") return bad("maxAnisotropy needs metric anisotropic");
      return true;
    }
    case "volumeMesh": {
      if ((rec.cellSize === undefined) === (rec.resolution === undefined)) return bad("give exactly one of cellSize / resolution");
      if (rec.cellSize !== undefined && !(Number.isFinite(rec.cellSize) && rec.cellSize > 0)) return bad("invalid cellSize");
      if (rec.resolution !== undefined && !(Array.isArray(rec.resolution) && rec.resolution.length === 3 && rec.resolution.every((n) => Number.isInteger(n) && n >= 1))) return bad("invalid resolution");
      for (const k of ["paddingRelative", "warpFraction"] as const) if (rec[k] !== undefined && !(Number.isFinite(rec[k]) && (rec[k] as number) >= 0)) return bad(`invalid ${k}`);
      if (rec.maxTets !== undefined && !(Number.isFinite(rec.maxTets) && rec.maxTets >= 1)) return bad("invalid maxTets");
      return true;
    }
    case "adaptVolume": {
      const problem = adaptVolumeProblem(rec);
      return problem ? bad(problem) : true;
    }
    case "adaptSurface": {
      const problem = adaptSurfaceProblem(rec);
      return problem ? bad(problem) : true;
    }
    case "decimate": {
      const problem = decimateProblem(rec);
      return problem ? bad(problem) : true;
    }
    case "optimizeVolume": {
      if (rec.maxIterations !== undefined && !(Number.isFinite(rec.maxIterations) && rec.maxIterations >= 1)) return bad("invalid maxIterations");
      if (rec.minImprovement !== undefined && !(Number.isFinite(rec.minImprovement) && rec.minImprovement >= 0)) return bad("invalid minImprovement");
      if (rec.objective !== undefined && rec.objective !== "worst" && rec.objective !== "energy") return bad("objective must be worst or energy");
      if (rec.maxRingSize !== undefined && !(Number.isInteger(rec.maxRingSize) && rec.maxRingSize >= 3)) return bad("invalid maxRingSize");
      return true;
    }
    case "tessellate": {
      if (rec.levels !== undefined && !(Number.isInteger(rec.levels) && rec.levels >= 0 && rec.levels <= TESSELLATE_MAX_LEVELS)) {
        return bad(`invalid levels (0-${TESSELLATE_MAX_LEVELS})`);
      }
      return true;
    }
    case "repairSurface": {
      for (const k of ["maxHoleEdges", "weldTolerance"] as const) {
        if (rec[k] !== undefined && !(typeof rec[k] === "number" && Number.isFinite(rec[k]) && (rec[k] as number) >= 0)) {
          return bad(`invalid ${k}`);
        }
      }
      if (rec.fillStyle !== undefined && rec.fillStyle !== "fan" && rec.fillStyle !== "flat" && rec.fillStyle !== "curved") return bad("invalid fillStyle");
      return true;
    }
    case "repairLadder": {
      if (rec.fillStyle !== undefined && rec.fillStyle !== "fan" && rec.fillStyle !== "flat" && rec.fillStyle !== "curved") return bad("invalid fillStyle");
      if (rec.fallback !== undefined && rec.fallback !== "none" && rec.fallback !== "local" && rec.fallback !== "full") return bad("invalid fallback");
      return true;
    }
    case "repairStep": {
      const validSteps: readonly string[] = [
        "splitNonManifold", "fillHoles", "fixCellOrientation", "stitch",
        "removeDegenerateFaces", "resolveSelfIntersections", "wrap",
      ];
      if (!validSteps.includes(rec.step)) return bad("invalid step");
      if (rec.fillStyle !== undefined && rec.fillStyle !== "fan" && rec.fillStyle !== "flat" && rec.fillStyle !== "curved") return bad("invalid fillStyle");
      return true;
    }
    case "smooth": {
      if (rec.method !== undefined && !SMOOTH_METHODS.has(rec.method)) {
        return bad("invalid method");
      }
      if (rec.iterations !== undefined && !(typeof rec.iterations === "number" && rec.iterations > 0)) {
        return bad("invalid iterations");
      }
      return true;
    }
    case "reorder":
      return REORDER_METHODS.includes(rec.method) ? true : bad("missing/invalid method");
    case "partition": {
      if (!(typeof rec.nparts === "number" && rec.nparts >= 1)) return bad("missing/invalid nparts");
      return rec.method === undefined || PARTITION_METHODS.has(rec.method)
        ? true
        : bad("invalid method");
    }
    case "segment": {
      const problem = segmentProblem(rec);
      return problem ? bad(problem) : true;
    }
    case "refinePatches": {
      const problem = refinePatchesProblem(rec);
      return problem ? bad(problem) : true;
    }
    case "linearize":
    case "simplexify":
      return true;
    case "refine": {
      if (rec.levels !== undefined && !(typeof rec.levels === "number" && rec.levels > 0)) {
        return bad("invalid levels");
      }
      if (rec.round !== undefined && parseRoundOption(rec.round) === undefined) return bad("refine: invalid round");
      if (rec.tie !== undefined && !(Array.isArray(rec.tie) && variableNames(rec.tie) !== undefined)) return bad("refine: invalid tie");
      const sel = rec.select;
      if (sel === undefined) return true;
      if (sel.by === "part") return sel.path ? true : bad("refine: select.path is required");
      if (sel.by === "ids") {
        return Array.isArray(sel.ids) && sel.ids.length > 0
          ? true
          : bad("refine: select.ids is required");
      }
      if (sel.by === "field") {
        if (sel.criterion !== undefined && !REFINE_CRITERIA.includes(sel.criterion)) return bad("refine: invalid select.criterion");
        return sel.compare === undefined || REFINE_COMPARES.includes(sel.compare)
          ? true
          : bad("refine: invalid select.compare");
      }
      return bad("refine: unknown select.by");
    }
    case "crop":
    case "cutOut": {
      const vec3ok = (v: unknown): boolean => Array.isArray(v) && v.length === 3;
      if (rec.op === "crop" && rec.mode !== undefined && !CROP_MODES.has(rec.mode)) return bad("invalid mode");
      if (rec.kind === "bbox") return vec3ok(rec.lo) && vec3ok(rec.hi) ? true : bad("invalid lo/hi");
      if (rec.kind === "plane") {
        return vec3ok(rec.point) && vec3ok(rec.normal) ? true : bad("invalid point/normal");
      }
      return bad("invalid kind");
    }
    case "fieldCalc":
      return typeof rec.expr === "string" &&
        rec.expr.length > 0 &&
        FIELD_LOCATIONS.has(rec.location) &&
        typeof rec.output === "string" &&
        rec.output.length > 0 &&
        (rec.units === undefined || isUnitRecord(rec.units))
        ? true
        : bad("missing/invalid expr/location/output/units");
    case "averageField": {
      if (typeof rec.variable !== "string" || rec.variable.length === 0) return bad("missing variable");
      if (!AVERAGE_DIRECTIONS.has(rec.direction)) return bad("missing/invalid direction");
      if (rec.target !== undefined && !CELL_BLOCK_KINDS.has(rec.target)) return bad("invalid target");
      return true;
    }
    case "renameField": {
      if (!FIELD_LOCATIONS.has(rec.kind)) return bad("missing/invalid kind");
      if (typeof rec.variable !== "string" || rec.variable.length === 0) return bad("missing variable");
      if (typeof rec.newName !== "string" || !isValidFieldName(rec.newName)) return bad("missing/invalid newName");
      if (rec.onConflict !== undefined && rec.onConflict !== "error" && rec.onConflict !== "overwrite") {
        return bad("invalid onConflict");
      }
      return true;
    }
    case "keepFields":
    case "dropFields": {
      if (!Array.isArray(rec.variables) || rec.variables.length === 0 || rec.variables.some((v) => typeof v !== "string" || v.length === 0)) {
        return bad("missing/invalid variables");
      }
      if (rec.kind !== undefined && !FIELD_LOCATIONS.has(rec.kind)) return bad("invalid kind");
      return true;
    }
    case "markComponents": {
      if (rec.output !== undefined && (typeof rec.output !== "string" || !isValidFieldName(rec.output))) return bad("invalid output");
      if (rec.fragmentFraction !== undefined && !(Number.isFinite(rec.fragmentFraction) && rec.fragmentFraction >= 0 && rec.fragmentFraction <= 1)) {
        return bad("invalid fragmentFraction");
      }
      return true;
    }
    case "convertFieldUnits": {
      if (typeof rec.variable !== "string" || rec.variable.length === 0) return bad("missing variable");
      const hasDensity = rec.density !== undefined;
      const hasField = rec.densityField !== undefined;
      if (hasDensity === hasField) return bad("pass either a density or a densityField, not both or neither");
      if (hasDensity && !(Number.isFinite(rec.density) && (rec.density as number) > 0)) return bad("density must be a finite positive number");
      if (hasField) {
        const df = rec.densityField as { variable?: unknown; kind?: unknown };
        if (typeof df.variable !== "string" || df.variable.length === 0) return bad("densityField needs a variable");
        if (df.kind !== undefined && !FIELD_LOCATIONS.has(df.kind as string)) return bad("invalid densityField kind");
      }
      if (rec.kind !== undefined && !FIELD_LOCATIONS.has(rec.kind)) return bad("invalid kind");
      if (rec.output !== undefined && (typeof rec.output !== "string" || !isValidFieldName(rec.output))) return bad("invalid output");
      if (rec.reference !== undefined && rec.reference !== "gauge" && rec.reference !== "absolute") return bad("invalid reference");
      return true;
    }
    case "conditionField": {
      if (!FIELD_LOCATIONS.has(rec.kind)) return bad("missing/invalid kind");
      if (typeof rec.variable !== "string" || rec.variable.length === 0) return bad("missing variable");
      if (!(CONDITION_MODES as readonly string[]).includes(rec.mode)) return bad("missing/invalid mode");
      for (const key of ["lo", "hi", "nanReplacement"] as const) {
        if (rec[key] !== undefined && !Number.isFinite(rec[key])) return bad(`invalid ${key}`);
      }
      if (rec.mode === "clamp" && (rec.lo ?? 0) > (rec.hi ?? 1)) return bad("lo must not exceed hi");
      if (rec.mode === "normalize" && (rec.lo ?? 0) >= (rec.hi ?? 1)) return bad("lo must be below hi");
      if (rec.scope !== undefined && !(CONDITION_SCOPES as readonly string[]).includes(rec.scope)) return bad("invalid scope");
      if (rec.nanPolicy !== undefined && !(NAN_POLICIES as readonly string[]).includes(rec.nanPolicy)) return bad("invalid nanPolicy");
      if (rec.output !== undefined && (typeof rec.output !== "string" || !isValidFieldName(rec.output))) return bad("invalid output");
      return true;
    }
    case "reduceField": {
      if (typeof rec.variable !== "string" || rec.variable.length === 0) return bad("missing variable");
      if (!FIELD_LOCATIONS.has(rec.kind)) return bad("missing/invalid kind");
      if (!(GLOBAL_REDUCTIONS as readonly string[]).includes(rec.reduction)) {
        return bad("missing/invalid reduction");
      }
      return typeof rec.output === "string" && rec.output.length > 0 ? true : bad("missing output");
    }
    case "fieldGradient": {
      if (typeof rec.variable !== "string" || rec.variable.length === 0) return bad("missing variable");
      if (rec.operator !== undefined && !GRADIENT_OPERATORS.includes(rec.operator)) {
        return bad("invalid operator");
      }
      if (rec.method !== undefined && !GRADIENT_METHODS.includes(rec.method)) {
        return bad("invalid method");
      }
      if (rec.output !== undefined && (typeof rec.output !== "string" || rec.output.length === 0)) {
        return bad("invalid output");
      }
      return true;
    }
    case "fieldHessian": {
      if (typeof rec.variable !== "string" || rec.variable.length === 0) return bad("missing variable");
      if (rec.method !== undefined && !GRADIENT_METHODS.includes(rec.method)) {
        return bad("invalid method");
      }
      if (rec.output !== undefined && (typeof rec.output !== "string" || rec.output.length === 0)) {
        return bad("invalid output");
      }
      return true;
    }
    case "estimateError": {
      if (typeof rec.variable !== "string" || rec.variable.length === 0) return bad("missing variable");
      if (rec.marking !== undefined && !ERROR_MARKINGS.includes(rec.marking)) {
        return bad("invalid marking");
      }
      if (rec.markingValue !== undefined && !Number.isFinite(rec.markingValue)) {
        return bad("invalid markingValue");
      }
      if (rec.output !== undefined && (typeof rec.output !== "string" || rec.output.length === 0)) {
        return bad("invalid output");
      }
      return true;
    }
    case "sdfDistance": {
      const hasPath = typeof rec.path === "string" && rec.path.length > 0;
      const hasPart = typeof rec.part === "string" && rec.part.length > 0;
      const hasSkin = rec.skin === true;
      if (rec.skin !== undefined && typeof rec.skin !== "boolean") return bad("invalid skin");
      if (!hasPath && !hasPart && !hasSkin) return bad("missing path, part or skin");
      if ([hasPath, hasPart, hasSkin].filter(Boolean).length > 1) {
        return bad("path, part and skin are mutually exclusive");
      }
      if (rec.sign !== undefined && !SDF_SIGNS.includes(rec.sign)) return bad("invalid sign");
      if (rec.band !== undefined && !(typeof rec.band === "number" && rec.band >= 0)) {
        return bad("invalid band");
      }
      if (rec.output !== undefined && (typeof rec.output !== "string" || rec.output.length === 0)) {
        return bad("invalid output");
      }
      return true;
    }
    case "transferField": {
      if (typeof rec.path !== "string" || rec.path.length === 0) return bad("missing path");
      if (
        rec.arrays !== undefined &&
        !(Array.isArray(rec.arrays) && rec.arrays.every((x: unknown) => typeof x === "string"))
      ) {
        return bad("invalid arrays");
      }
      if (rec.fill !== undefined && !Number.isFinite(rec.fill)) return bad("invalid fill");
      if (rec.preserve !== undefined && !TRANSFER_PRESERVES.includes(rec.preserve)) {
        return bad("invalid preserve");
      }
      return rec.onConflict === undefined || TRANSFER_CONFLICTS.includes(rec.onConflict)
        ? true
        : bad("invalid onConflict");
    }
    case "addHangingNodeConstraints": {
      return rec.variables === undefined || (Array.isArray(rec.variables) && variableNames(rec.variables) !== undefined) ? true : bad("invalid variables");
    }
    case "createConstraint": {
      if (!Number.isInteger(rec.slave)) return bad("missing/invalid slave");
      if (!Array.isArray(rec.masters) || rec.masters.length === 0 || !rec.masters.every(Number.isFinite)) return bad("missing/invalid masters");
      if (!Array.isArray(rec.weights) || rec.weights.length !== rec.masters.length || !rec.weights.every(Number.isFinite)) return bad("one weight per master is required");
      if (rec.masterVariables !== undefined && (!Array.isArray(rec.masterVariables) || rec.masterVariables.length !== rec.masters.length || !rec.masterVariables.every(v => typeof v === "string" && v.length))) return bad("one variable per master is required");
      if (rec.constant !== undefined && !Number.isFinite(rec.constant)) return bad("invalid constant");
      return typeof rec.variable === "string" && rec.variable.length > 0 ? true : bad("missing variable");
    }
    case "deleteConstraint": {
      return Array.isArray(rec.ids) && rec.ids.length > 0 && rec.ids.every((v) => Number.isInteger(v) && v > 0) ? true : bad("missing/invalid ids");
    }
    case "renumber": {
      if (rec.target !== undefined && !RENUMBER_TARGETS.has(rec.target)) return bad("invalid target");
      return rec.start === undefined || (Number.isInteger(rec.start) && rec.start >= 1)
        ? true
        : bad("invalid start");
    }
    case "mergeMesh": {
      if (Array.isArray(rec.paths)) {
        return rec.paths.length > 0 && rec.paths.every((p) => typeof p === "string" && p.length > 0)
          ? true
          : bad("missing/invalid paths");
      }
      // A recipe written before mergeMesh became N-ary; normalizeRecord folds it.
      return typeof rec.path === "string" && rec.path.length > 0 ? true : bad("missing paths");
    }
    case "mergePartitions":
      return Array.isArray(rec.paths) && rec.paths.length > 0 && rec.paths.every((p) => typeof p === "string" && p.length > 0) ? true : bad("missing/invalid paths");
    case "remesh": {
      if (!REMESH_MODES.has(rec.mode)) return bad("missing/invalid mode");
      if (
        rec.distanceSurfacePath !== undefined &&
        !(typeof rec.distanceSurfacePath === "string" && rec.distanceSurfacePath.length > 0)
      ) {
        return bad("invalid distanceSurfacePath");
      }
      if (
        rec.distanceSurfacePart !== undefined &&
        !(typeof rec.distanceSurfacePart === "string" && rec.distanceSurfacePart.length > 0)
      ) {
        return bad("invalid distanceSurfacePart");
      }
      if (rec.distanceSurfaceSkin !== undefined && typeof rec.distanceSurfaceSkin !== "boolean") {
        return bad("invalid distanceSurfaceSkin");
      }
      const distanceSources = [
        rec.distanceSurfacePath,
        rec.distanceSurfacePart,
        rec.distanceSurfaceSkin,
      ].filter(Boolean).length;
      if (distanceSources > 1) {
        return bad("distanceSurfacePath, distanceSurfacePart and distanceSurfaceSkin are mutually exclusive");
      }
      const hasDistance = distanceSources > 0;
      if (rec.mode === "factor" && !(typeof rec.factor === "number" && rec.factor > 0)) {
        return bad("missing/invalid factor");
      }
      if (rec.mode === "hsiz" && !(typeof rec.hsiz === "number" && rec.hsiz > 0)) {
        return bad("missing/invalid hsiz");
      }
      if (rec.mode === "expr") {
        // Lenient, not the strict SIZE_EXPR_VARIABLES-only check: a recipe is
        // model-free by design (it may replay against a different mesh than
        // the one it was authored on), so a formula referencing a real Nodal
        // field name it cannot see here must not be rejected outright — only
        // `d` (fully derivable from the record itself) is still gated. Full
        // "unknown name" resolution happens at replay time, in expressionSizes.
        if (
          typeof rec.sizeExpr !== "string" ||
          validateSizeExprLenient(rec.sizeExpr, hasDistance) !== undefined
        ) {
          return bad("missing/invalid sizeExpr");
        }
        if (rec.sizeParts !== undefined) {
          const partsOk =
            Array.isArray(rec.sizeParts) &&
            rec.sizeParts.every(
              (p) =>
                typeof p?.path === "string" &&
                p.path.length > 0 &&
                typeof p?.expr === "string" &&
                validateSizeExprLenient(p.expr, hasDistance) === undefined
            );
          if (!partsOk) return bad("invalid sizeParts");
        }
      }
      if (rec.mode === "aniso") {
        if (typeof rec.variable !== "string" || rec.variable.length === 0) {
          return bad("missing/invalid variable");
        }
        if (rec.method !== undefined && !GRADIENT_METHODS.includes(rec.method)) {
          return bad("invalid method");
        }
      }
      if (rec.mode === "wall") {
        if (typeof rec.variable !== "string" || rec.variable.length === 0) return bad("missing/invalid variable");
        if (!(typeof rec.firstHeight === "number" && rec.firstHeight > 0)) return bad("missing/invalid firstHeight");
        for (const k of ["growth", "maxAspect"] as const) {
          if (rec[k] !== undefined && !(typeof rec[k] === "number" && (rec[k] as number) >= 1)) return bad(`invalid ${k}`);
        }
        for (const k of ["tangentialSize"] as const) {
          if (rec[k] !== undefined && !(typeof rec[k] === "number" && (rec[k] as number) > 0)) return bad(`invalid ${k}`);
        }
        if (rec.tangentialGrowth !== undefined && !(typeof rec.tangentialGrowth === "number" && rec.tangentialGrowth >= 0)) {
          return bad("invalid tangentialGrowth");
        }
        if (rec.method !== undefined && !GRADIENT_METHODS.includes(rec.method)) return bad("invalid method");
        if (rec.sizeExpr !== undefined) {
          if (typeof rec.sizeExpr !== "string" || validateSizeExprLenient(rec.sizeExpr, false) !== undefined) return bad("invalid sizeExpr");
        }
      }
      if (rec.frozen !== undefined) {
        if (!Array.isArray(rec.frozen) || !rec.frozen.every((f) => selectorOk(f))) {
          return bad("invalid frozen");
        }
      }
      if (rec.localSizes !== undefined) {
        const localsOk =
          Array.isArray(rec.localSizes) &&
          rec.localSizes.every(
            (o) =>
              typeof o?.target === "string" &&
              o.target.length > 0 &&
              (o?.kind === "block" || o?.kind === "part") &&
              typeof o?.hmin === "number" &&
              (o.hmin as number) > 0 &&
              typeof o?.hmax === "number" &&
              (o.hmax as number) > 0 &&
              typeof o?.hausd === "number" &&
              (o.hausd as number) > 0
          );
        if (!localsOk) return bad("invalid localSizes");
      }
      return mmgTuningOk(rec) ? true : bad("invalid MMG tuning parameter");
    }
    case "levelset": {
      if (typeof rec.variable !== "string" || rec.variable.length === 0) {
        return bad("missing variable");
      }
      if (rec.isovalue !== undefined && typeof rec.isovalue !== "number") {
        return bad("invalid isovalue");
      }
      if (
        rec.rmc !== undefined &&
        !(typeof rec.rmc === "number" && rec.rmc > 0 && rec.rmc < 1)
      ) {
        return bad("invalid rmc");
      }
      for (const key of ["noSplit", "baseRefs"] as const) {
        const v = rec[key];
        if (v === undefined) continue;
        if (!Array.isArray(v) || !v.every((e) => selectorOk(e))) return bad(`invalid ${key}`);
      }
      return mmgTuningOk(rec) ? true : bad("invalid MMG tuning parameter");
    }
    default:
      return true; // parameterless ops
  }
}

/** One `{kind, target}` entity selector, as `frozen`/`noSplit`/`baseRefs` carry. */
function selectorOk(e: unknown): boolean {
  const sel = e as { kind?: unknown; target?: unknown };
  return (
    typeof sel?.kind === "string" &&
    FROZEN_KINDS.has(sel.kind) &&
    typeof sel.target === "string" &&
    sel.target.length > 0
  );
}

/** Optional MMG tuning params must be positive numbers / a known module. */
function mmgTuningOk(rec: {
  hmin?: number;
  hmax?: number;
  hausd?: number;
  hgrad?: number;
  module?: string;
}): boolean {
  const numsOk = (["hmin", "hmax", "hausd", "hgrad"] as const).every(
    (k) => rec[k] === undefined || (typeof rec[k] === "number" && (rec[k] as number) > 0)
  );
  return numsOk && (rec.module === undefined || MMG_MODULES.has(rec.module));
}

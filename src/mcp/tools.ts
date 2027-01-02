import type { CutMode, CutShape } from "../parser/shapeCut";
import { roundFaceOfPart } from "../parser/roundFace";
import { fieldExtremes } from "../parser/fieldScalars";
import { topologyChecks } from "../parser/topologyChecks";
import { fieldCalcModel } from "../parser/fieldCalcHost";
import { describeExponents } from "../parser/fieldDimensions";
import { checkFormulaUnits, unitSentence } from "../parser/fieldCalcUnits";
import { openFoamCaseDir } from "../parser/openfoamCase";
import { listOpenFoamClouds } from "../parser/openfoamCloud";
import { computePartMeasures } from "../parser/partMeasuresHost";
import { measureName, PartMeasures } from "../parser/partMeasures";
import { runPlotWorker } from "../plotWorkerClient";
import { PLOT_CAPABILITIES, emptyPlotRecipe, validatePlotRecipe } from "../parser/plot/recipe";
import { buildPlotPreset, checkThreshold, sectionDifference, type SectionDifference, type ThresholdCheck } from "../parser/plot/presets";
import { writePlotCsv } from "../parser/plot/files";
import type { ImportOptions, PlotDataset, PlotExecution, PlotRecipe, PlotTable, PlotRunBinding } from "../parser/plot/types";
import type { PlotTimeCursorRequest, PlotRunResolution } from "../parser/plot/runs";
import type { PlotRunTargetRequest, PlotRunTarget } from "../parser/plot/navigation";
import {
  BATCH_MANIFEST_NAME,
  BatchManifest,
  parseBatchManifest,
  planBatch,
  recipeHash,
  runBatch,
  serializeBatchManifest,
} from "../parser/batchPlan";
import { RecipePreset, findRecipePreset } from "../parser/recipePresets";
import {
  DEFAULT_RECIPE_PRESET_PATHS,
  discoverRecipePresets,
} from "../recipePresetLibrary";
import { sequenceSource, exportResampled, ResampleSourceOptions } from "../parser/resampleFiles";
import type { ResampleOptions } from "../parser/resampleSequence";
import { cellCategory } from "../parser/writers/writerCommon";
import { hotSpotsAcross } from "../parser/hotspots";
import { geodesicPath, criticalPoints, fvmQuality, fvmStats } from "../parser/surfaceAnalysis";
import { qualityGate, hausdorff, periodicNodes, findIntersectionsReport, checkTetrahedraReport, massPropertiesReport, contactPairsReport, PeriodicOptions } from "../parser/analysisOps";
import { assertFreshElmerDestination } from "../parser/caeFiles";
/**
 * The MCP tool handler core: path-based tools over the pure parser/mesh
 * modules. Every handler takes plain-JSON args, does its own fs I/O, and
 * returns a plain-JSON summary (never a raw MdpaModel — its typed arrays would
 * be mangled by JSON.stringify).
 *
 * Pure-ish module: no vscode / DOM / vtk.js and no MCP-SDK imports, so it
 * compiles under tsconfig.test.json and the tests call the handlers directly.
 * The SDK/zod wiring lives in src/mcp/register.ts; the stdio entry in
 * src/mcpServer.ts.
 */

import * as fs from "node:fs";
import * as path from "node:path";
import { pathToFileURL } from "node:url";
import { defaultPythonPath } from "../results/python";
import { createHash, randomUUID } from "node:crypto";
import { MdpaModel, EntityBlock, SubModelPart, EntityKind, FieldData } from "../parser/types";
import { parseMdpa } from "../parser/mdpaParser";
import { isMdpaWasmAvailable, mdpaWasmRetiredReason } from "../parser/mdpaWasm";
import { surfaceDefects } from "../parser/surfaceDefectsHost";
import { curvatureModel, gaussBonnetResidual } from "../parser/curvature";
import { meshGraph, graphFormatOf, GRAPH_KINDS, GRAPH_FORMATS, type GraphKind, type GraphFormat } from "../parser/meshGraph";
import { fitPrimitivesReport } from "../parser/primitiveReport";
import { measureReport, symmetryPlaneReport, fitCadIterateModel } from "../parser/scanTools";
import { aleQualitySeries } from "../parser/aleQualityHost";
import { collectModalMass } from "../parser/modalMass";
import { frequencyResponseRecipe } from "../parser/frequencyResponse";
import { frequencyResponseTable } from "../parser/frequencyResponseHost";
import { recoverBoundaryFlux } from "../parser/boundaryFluxHost";
import { describeZoomCheck, zoomCheck, type ZoomCheckParams } from "../parser/zoomCheck";
import { crackIntensity, describeIntensity, intensityCsv, withResults, type IntensityParams } from "../parser/crackIntensity";
import { segmentModel, SEGMENT_VARIABLE } from "../parser/segmentMesh";
import { compareMeshes } from "../parser/meshCompareHost";
import { compareFieldModel } from "../parser/meshCompareHost";
import { fieldUnitLabel } from "../parser/fieldDimensions";
import { DeriveSpec, DERIVE_KINDS, DERIVE_STANDALONE_KINDS, recordedDeriveParameters } from "../parser/deriveMesh";
import { GENERATOR_SHAPES, GeneratorShape, cadSurfaceOptionsFrom, CadSurfaceOptionsInput } from "../parser/kernelMeshes";
import { KERNEL_OP_KINDS, KernelOpKind } from "../parser/kernelOps";
import type { StreamSeeds, StressLineFamily } from "../parser/streamlines";
import { pathlinesToModel } from "../parser/particleTrace";
import { traceParticlesFromPath } from "../parser/particleSeries";
import { writeRawMeshioBytes, type MeshioCadReadOptions } from "../parser/meshio";
import { writeMeditSol } from "../parser/meditSol";
import {
  findHeadlessBrowser,
  resolveRenderSize,
  resolveRenderView,
  renderPageHtml,
  taggedJson,
  fileMediaBase,
  makeRenderDir,
  findMediaDir,
  HEADLESS_THEME_VARS,
} from "../parser/headlessRender";
import { renderPageToPng, browserOrUnsupported } from "../viewRenderHost";
import type { SeriesSource } from "../parser/fieldSeriesScan";
import type { SeriesStep } from "../parser/fieldSeries";
import { serializeGroup } from "../seriesScanJob";
import { poolSeriesSteps } from "../seriesStepPool";
import { RevolvedCircle, probeAlongPath, probeAroundAxis, probeIntegrationPointsAlongPath, probeToCsv } from "../parser/pathProbe";
import { checkProbeHeatmapBudget, parsePhysicalTimeLabel } from "../parser/probeTimeMap";
import { computeFlowMeshScorecard, type FlowScorecardLimits } from "../parser/flowMeshScorecard";
import { probeCompanion } from "kkss-common/companionProbe";
import { companionExportDataset as runCompanionExportDataset, companionMeshConvert as runCompanionMeshConvert } from "../results/companion";
import { comparePredictedField } from "../parser/predictedFieldHost";
import {
  computeSectionResultant,
  linearizeStressAlongPath,
  sectionResultantToCsv,
  stressLinearizationToCsv,
} from "../parser/sectionResultantHost";
import {
  combineLoadCases,
  computeLoadEnvelope,
  type EnvelopeMode,
} from "../parser/loadCaseCombineHost";
import { loadCaseFromFile } from "../loadCaseHost";
import { integrationFieldMeanPerElement } from "../parser/gaussPoints";
import { partitionManifest } from "../parser/partitionExport";
import { deriveMeshOffThread, partitionPartsOffThread } from "../parser/derivedRunner";
import { splitModel } from "../parser/splitComponentsHost";
import { resolveDerivedTensorForProbe } from "../parser/tensorInvariantsHost";
import type { CylindricalFrame, TensorInvariant, TensorLayout, TensorShear } from "../parser/tensorInvariants";
import { temporalStatisticsSeries } from "../parser/fieldSeriesStatsHost";
import {
  parseMeshFile,
  readMeshMetadata,
  readMeshTimeSteps,
  statMeshSource,
} from "../parser/meshFileParser";
import { summarizeMeshFile } from "../parser/meshSummary";
import {
  HEADER_METADATA_EXTENSIONS,
  IN_FILE_TIMELINE_EXTENSIONS,
  meshExtname,
  meshStem,
  SUPPORTED_MESH_EXTENSIONS,
  VTK_XML_EXTENSIONS,
} from "../parser/meshFormats";
import {
  isMeshioReadExtension,
  MESHIO_READ_EXTENSIONS,
} from "../parser/meshioFormats";
import {
  OP_LABELS,
  applyOpAsync,
  isAsyncOp,
  opRecordFromMessage,
  parseOpsJson,
} from "../parser/operations";
import { writeMeshFileAsync } from "../parser/writers/meshWriter";
import { wouldOverwriteOpenFoamCase } from "../parser/openfoamCase";
import {
  applyInPlacePlan,
  describeInPlaceRefusals,
  planOpenFoamInPlaceSave,
  refuseWriteIntoSourceCase,
} from "../parser/openfoamOwnership";
import {
  ExportReport,
  ProvenanceMode,
  PROVENANCE_MODES,
  buildExportReport,
  buildUnverifiedReport,
  serializeReport,
  finalizeReport,
  observeExport,
  provenanceRequest,
  verifyReport,
} from "../parser/exportReport";
import { isNativeExportExtension } from "../parser/writers/exportFormats";
import { meshioPackageSource, meshioPackageVersion } from "../parser/meshio";
import {
  EXPORTABLE_EXTENSIONS,
  isExportableExtension,
} from "../parser/writers/exportFormats";
import { exportEligibility } from "../parser/writers/exportEligibility";
import { extractSubModelPart, findSubModelPart } from "../parser/subModelPartExtract";
import { freeMotions, type Support } from "../parser/freeMotions";
import { extractSkinModel } from "../parser/extractSkin";
import { TABLE_KINDS, csvChunks, isTableKind, prepareTable } from "../parser/dataTable";
import { FieldSeriesSpec, seriesToCsv, type FieldSeries } from "../parser/fieldSeries";
import { COMPLEX_NAME_RULES, COMPLEX_VIEWS, complexField, pairComplexFields, type ComplexView } from "../parser/render/modeAnimation";
import { packXdmfSeries } from "../parser/meshio";
import {
  collectFieldSeries,
  discoverSeriesFiles,
  packStepsFromFiles,
  packStepsFromInFile,
  discoverSeriesSteps,
  seriesFilesInDir,
} from "../parser/fieldSeriesScan";
import { packPvdSeries, PackPvdResult, pvdOutputClash, pvdPieceDir } from "../parser/packPvd";
import { buildMembershipIndex } from "../parser/smpMembership";
import { getMeshCapabilities } from "../parser/meshCapabilities";
import { discoverViewTemplates } from "../viewTemplatesIO";
import { getRuntimeWiring } from "../parser/runtimeWiring";
import { writeXlsx } from "../parser/writers/xlsxWriter";
import { computeMeshQuality } from "../parser/meshGeometryHost";
import { computeSolverMetrics, SOLVER_METRIC_KEYS, SolverMetricKey } from "../parser/elementMetrics";
import { SelectionSeed, describeSeed } from "../parser/selectionCore";
import { resolveSeed } from "../parser/selectionCoreHost";
import { createSubModelPart } from "../parser/subModelPartTree";
import { computeGlobal, GLOBAL_REDUCTIONS, reduceValues, type GlobalReduction } from "../parser/globalReduceHost";
import { computeMeshSize } from "../parser/meshGeometryHost";
import { watertightReport } from "../parser/watertight";
import { integrateFields } from "../parser/fieldIntegrate";
import { describeFlowBalance, flowBalance, flowBalanceSeries, FlowBalanceSpec } from "../parser/flowBalanceHost";
import { flowBalanceToCsv, flowSeriesToCsv } from "../parser/analysisExport";
import { defaultSphereRadius, sphereStats } from "../parser/sphereElementsHost";
import { PropertySet } from "../parser/propertiesParser";
import {
  ConstraintBlock,
  countConstraints,
  definedConstraintIds,
  undefinedConstraintIds,
} from "../parser/constraintsParser";
import { beamStats, defaultBeamRadius } from "../parser/beamElementsHost";
import { sectionRecords } from "../parser/render/sections";
import { beamLocalAxes, shellCells } from "../parser/render/sectionsHost";
import { findIsolatedNodeIds } from "../parser/isolatedNodes";
import {
  RuleChange,
  SavedRulePart,
  applyRuleParts,
  describeRuleChange,
  evaluateRuleParts,
  isRuleSeed,
  ruleSeedRefusal,
  summarizeRuleIds,
} from "../parser/ruleParts";
import { applyRulesAndPersist, loadRuleParts, saveRuleParts } from "../rulePartsIO";
import { writeMdpa } from "../parser/writers/mdpaWriter";
import {
  PROBLEM_MANIFEST_NAME,
  buildProblemZip,
  parseProblemZip,
  isSafeEntryName,
} from "../parser/problemZip";
import { collectProblemFiles } from "../problemFiles";
import { maxOf, minOf } from "../parser/arrayExtent";
import { readRun } from "../sections/results";
import { casesOf, checkSteel, parseCombinations, steelCheckCsv, type Combination, type LoadCase, type SteelCheckOptions } from "../sections/steelCheck";
import { describeWeld, readWeldSymbols } from "../sections/steelWeld";

// --- progress -------------------------------------------------------------

let progressSink: ((line: string) => void) | undefined;

/** Routes MMG progress lines somewhere (the server entry sends MCP log messages). */
export function setProgressSink(sink: ((line: string) => void) | undefined): void {
  progressSink = sink;
}

// --- model cache ------------------------------------------------------------

interface CachedMesh {
  /**
   * What "unchanged" means for this path. Usually the opened file's
   * mtime+size; for an OpenFOAM case the polyMesh files', because the `.foam`
   * marker is 0 bytes and never changes when the mesh does.
   */
  stamp: string;
  model: MdpaModel;
  /** Original text, kept for .mdpa only (lossless ModelPartData/Table round-trips). */
  sourceText?: string;
}

const CACHE_MAX = 4;
const meshCache = new Map<string, CachedMesh>();

export function invalidateCache(fsPath: string): void {
  meshCache.delete(path.resolve(fsPath));
}

/** Throws the error every cancelled MCP request surfaces (matched by /cancelled/ in tests). */
export function throwIfCancelled(signal: AbortSignal | undefined): void {
  if (signal?.aborted) throw new Error("cancelled");
}

/**
 * Parses a mesh file (any supported format incl. .mdpa) with an mtime-keyed LRU.
 *
 * `inputFormat` forces a meshio++ reader key (e.g. "ansys", "freefem",
 * "ansysinp"), which no extension defaults to. `timeStep` selects a step of a
 * multi-step mesh (Exodus since 8.6.0, MED since 9.9.0, GiD postprocess, XDMF,
 * OpenFOAM time directories); 0 is the first
 * step, so it is treated the same as "unset" for cache purposes. `piece`/
 * `dropGhosts` (roadmap item 3) select one piece of a parallel/partitioned
 * VTK XML file (.pvtu/.pvtp) and drop its ghost cells, following the same
 * cache-bypass rule as inputFormat/timeStep — the cache key cannot
 * distinguish them either. `region` (roadmap item 3, Step 5) selects one
 * region of a multi-region OpenFOAM case instead of merging every region —
 * same bypass rule, same reason. Any of the five bypasses the cache in both
 * directions: the key is path+mtime+size and distinguishes none of them, so
 * a cached parse under different ones must not be served — nor stored,
 * where it would shadow the default.
 */
export async function loadMesh(
  fsPath: string,
  inputFormat?: string,
  timeStep?: number,
  piece?: number,
  dropGhosts?: boolean,
  region?: string,
  /**
   * Cancels the read (a cancelled MCP request). With the meshio++ read worker
   * installed (mcpServer.ts) a running wasm read is terminated; the native
   * parsers check it only between stages. Rejects "cancelled", and a cancelled
   * read is never cached.
   */
  signal?: AbortSignal,
  /** Selective field read (meshio++ formats only); bypasses the cache like `piece`. */
  fields?: string[],
  /** STEP/IGES read controls (meshio++ 18.3.0, full artifact); bypasses the cache like `piece`. */
  cadRead?: MeshioCadReadOptions
): Promise<{ model: MdpaModel; ext: string; sourceText?: string }> {
  if (signal?.aborted) throw new Error("cancelled");
  const abs = path.resolve(fsPath);
  const ext = meshExtname(abs);
  let stat: fs.Stats;
  try {
    stat = fs.statSync(abs);
  } catch {
    throw new Error(`File not found: ${abs}`);
  }
  if (inputFormat && !isMeshioReadExtension(ext) && inputFormat !== "elmer") {
    // Rather than silently parse with the extension's own parser: only the
    // meshio++ formats have a selectable reader.
    throw new Error(
      `inputFormat="${inputFormat}" does not apply to "${ext}", which has its own parser. ` +
        `It is only accepted for the extended formats: ${MESHIO_READ_EXTENSIONS.join(", ")}`
    );
  }
  if (timeStep !== undefined && !isMeshioReadExtension(ext)) {
    throw new Error(
      `timeStep is only accepted for the extended formats with a time series ` +
        `(Exodus, MED, GiD postprocess, CGNS/Tecplot, XDMF, OpenFOAM): ${MESHIO_READ_EXTENSIONS.join(", ")}`
    );
  }
  if (region !== undefined && ext !== ".foam") {
    throw new Error(`region is only accepted for OpenFOAM cases (.foam), not "${ext}".`);
  }
  if (fields !== undefined && !isMeshioReadExtension(ext)) {
    throw new Error(`fields is only accepted for the extended (meshio++) formats, not "${ext}".`);
  }
  if (cadRead !== undefined && ![".step", ".stp", ".iges", ".igs"].includes(ext) && inputFormat !== "step" && inputFormat !== "iges") {
    throw new Error(`cadRead is only accepted for STEP/IGES files, not "${ext}".`);
  }
  const bypassCache =
    fields !== undefined ||
    cadRead !== undefined ||
    Boolean(inputFormat) ||
    (timeStep !== undefined && timeStep !== 0) ||
    piece !== undefined ||
    dropGhosts !== undefined ||
    region !== undefined;
  // Keyed on every file a READ would open, not just the one named: an OpenFOAM
  // marker is 0 bytes, a GiD `.post.msh` does not change when its `.post.res`
  // gains a step, and an `.xmf` does not change when its `.h5` is rewritten —
  // each of which would otherwise serve a stale model forever.
  const { stamp } = await statMeshSource(abs);
  const hit = bypassCache ? undefined : meshCache.get(abs);
  if (hit && hit.stamp === stamp) {
    meshCache.delete(abs); // refresh LRU order
    meshCache.set(abs, hit);
    return { model: hit.model, ext, sourceText: hit.sourceText };
  }
  let model: MdpaModel;
  let sourceText: string | undefined;
  if (ext === ".mdpa") {
    sourceText = fs.readFileSync(abs, "utf8");
    model = parseMdpa(sourceText);
  } else if (SUPPORTED_MESH_EXTENSIONS.includes(ext) || inputFormat === "elmer") {
    model = await parseMeshFile(abs, undefined, {
      meshioFormat: inputFormat,
      timeStep,
      piece,
      dropGhosts,
      foamRegion: region,
      fields,
      cadRead,
      signal,
    });
  } else {
    throw new Error(
      `Unsupported mesh format "${ext}". Supported: .mdpa, ${SUPPORTED_MESH_EXTENSIONS.join(", ")}`
    );
  }
  if (bypassCache) return { model, ext, sourceText };
  meshCache.set(abs, { stamp, model, sourceText });
  while (meshCache.size > CACHE_MAX) {
    const oldest = meshCache.keys().next().value as string;
    meshCache.delete(oldest);
  }
  return { model, ext, sourceText };
}

// --- summaries --------------------------------------------------------------

/**
 * One parsed Properties block, flattened for JSON.
 *
 * Values are unwrapped from the `PropertyValue` union into plain JSON — a
 * number, a boolean, an array, an array of arrays, or a string — because an
 * agent reading this wants the value, not the tag. The tag is recoverable from
 * the JSON type in every case, and `mesh_transform` does not consume this.
 */
function propertySummary(set: PropertySet): object {
  const values: Record<string, unknown> = {};
  for (const name of Object.keys(set.variables)) {
    const v = set.variables[name];
    values[name] =
      v.kind === "vector" ? v.values : v.kind === "matrix" ? v.rows : v.value;
  }
  return {
    id: set.id,
    values,
    ...(set.tables.length > 0
      ? { tables: set.tables.map((t) => ({ columns: t.args, rows: t.rows.length })) }
      : {}),
  };
}

/**
 * One parsed `Begin Constraints` block, flattened for JSON.
 *
 * Rows are summarised rather than listed: a real MPC mesh carries tens of
 * thousands of them, and the questions an agent asks here are "does this mesh
 * have constraints, of what kind, over which id range" — `mesh_export_table`
 * and `mesh_find_entity` are the tools for individual values. `verbatimRows`
 * counts rows this extension could not decompose: they round-trip, but no
 * operation can maintain them, so an agent about to renumber wants to know.
 */
function constraintBlockSummary(b: ConstraintBlock): object {
  const ids = definedConstraintIds([b]);
  const { raw } = countConstraints([b]);
  return {
    name: b.name,
    variables: b.variables,
    count: b.rows.length,
    ...(raw > 0 ? { verbatimRows: raw } : {}),
    ...(ids.length > 0 ? { idRange: [minOf(ids), maxOf(ids)] } : {}),
  };
}

function blockSummary(b: EntityBlock): object {
  return { kind: b.kind, name: b.name, count: b.count, stride: b.stride, vtkCellType: b.vtkCellType };
}

function subModelPartPaths(parts: SubModelPart[]): string[] {
  return parts.flatMap(part => [part.path, ...subModelPartPaths(part.children)]);
}

function smpTree(p: SubModelPart, measures?: PartMeasures): object {
  const m = measures?.parts[p.path];
  return {
    name: p.name,
    path: p.path,
    // Length / area / volume of the part's subtree (mesh units); omitted when it has no measurable cells.
    ...(m ? { measure: { kind: measureName(m.dimension).toLowerCase(), value: m.value } } : {}),
    counts: {
      nodes: p.nodeIds.length,
      elements: p.elementIds.length,
      conditions: p.conditionIds.length,
      geometries: p.geometryIds.length,
      // Unconditional, unlike the top-level `constraints` section: `counts` is
      // a fixed-shape object where a 0 is an answer.
      constraints: p.constraintIds.length,
    },
    children: p.children.map((c) => smpTree(c, measures)),
  };
}

function countByKind(model: MdpaModel, kind: EntityKind): number {
  return model.blocks.filter((b) => b.kind === kind).reduce((n, b) => n + b.count, 0);
}

const DIAG_LIMIT = 20;

/**
 * The shape `mesh_info` already returned — {total, first} over a model's
 * parse diagnostics — applied uniformly across every tool that hands back a
 * model, so a caller does not have to know which tools happen to report
 * diagnostics and which silently drop them.
 */
function diagnosticsBlock(model: MdpaModel): { total: number; first: MdpaModel["diagnostics"] } {
  return { total: model.diagnostics.length, first: model.diagnostics.slice(0, DIAG_LIMIT) };
}

// --- mesh tools -------------------------------------------------------------

export async function meshHeaderInfo(fsPath: string, inputFormat?: string): Promise<object> {
  const abs = path.resolve(fsPath);
  try {
    fs.statSync(abs);
  } catch {
    throw new Error(`File not found: ${abs}`);
  }
  const ext = meshExtname(abs);
  if (!isMeshioReadExtension(ext)) {
    throw new Error(
      `Header-only preview is not available for "${ext}", which has its own parser — parse it. ` +
        `It is only offered for the meshio++ formats whose reader stays header-only: ${HEADER_METADATA_EXTENSIONS.join(", ")}. ` +
        `Or pass summary:true, which works for every supported format and reports what it cost.`
    );
  }
  // Defense in depth, in this order: the static table refuses the known
  // full-read formats without paying for one, and the result gate below
  // catches whatever the table did not foresee (an ambiguous extension
  // holding another format's bytes, a future wasm bump changing a reader).
  // Either way a "fast" path never serves a full read at header price.
  if (!HEADER_METADATA_EXTENSIONS.includes(ext) && !inputFormat) {
    throw new Error(
      `Header-only preview is not available for "${ext}": its reader falls back to a full ` +
        `read, so metadataOnly would cost the same as parsing. Eligible: ${HEADER_METADATA_EXTENSIONS.join(", ")}. ` +
        `Omit metadataOnly to parse it, or pass summary:true, which works for every supported format and reports what it cost.`
    );
  }
  const { metadata } = await readMeshMetadata(abs, inputFormat);
  if (metadata.fellBackToFullRead) {
    throw new Error(
      `Header-only preview is not available for this "${ext}" file (reader "${metadata.format}" ` +
        `fell back to a full read). Omit metadataOnly to parse it.`
    );
  }
  return {
    path: abs,
    format: ext,
    metadataOnly: true,
    resolvedFormat: metadata.format,
    nodeCount: metadata.numPoints,
    pointDim: metadata.pointDim,
    cellCount: metadata.numCells,
    cellBlocks: metadata.cellBlocks,
    pointDataNames: metadata.pointDataNames,
    cellDataNames: metadata.cellDataNames,
    fieldDataNames: metadata.fieldDataNames,
    // Empty on most native header-only paths (upstream maps no regions
    // there) — present so the shape is stable. Since 11.5.0 gmsh maps the
    // block Cell regions; full part membership still needs a parse, see
    // mesh_info without metadataOnly.
    regions: metadata.regions,
    // Omitted — never null — when the reader computed no bounding box, which
    // is every native header-only path: "not computed" must not read as a box
    // at the origin.
    ...(metadata.bboxMin !== undefined && metadata.bboxMax !== undefined
      ? { bounds: { min: metadata.bboxMin, max: metadata.bboxMax } }
      : {}),
    ...(metadata.timeValues.length > 0 ? { timeValues: metadata.timeValues } : {}),
  };
}

/**
 * Rule-defined SubModelParts (roadmap item 66) for the read-only tools: the
 * sidecar rules beside `meshPath`, evaluated against `model`. The quality
 * pass runs only when a quality rule needs it.
 */
export function evaluatedRules(
  model: MdpaModel,
  meshPath: string
): {
  rules: SavedRulePart[];
  warnings: string[];
  empty: { path: string; reason: string }[];
  missing: { path: string }[];
} {
  const loaded = loadRuleParts(meshPath);
  if (loaded.rules.length === 0) return { rules: [], warnings: loaded.warnings, empty: [], missing: [] };
  const report = loaded.rules.some((r) => r.seed.kind === "quality") ? computeMeshQuality(model) : undefined;
  const live = evaluateRuleParts(model, loaded.rules, report);
  const empty: { path: string; reason: string }[] = [];
  const missing: { path: string }[] = [];
  for (const e of live) {
    if (!findSubModelPart(model, e.rule.path)) missing.push({ path: e.rule.path });
    else if (e.empty) empty.push({ path: e.rule.path, reason: e.reason ?? "The rule matched no entities in this mesh." });
  }
  return { rules: loaded.rules, warnings: loaded.warnings, empty, missing };
}

/** The `mesh_info` section for rule-defined parts: rule, live membership and last evaluation. */
function rulePartsSection(model: MdpaModel, meshPath: string): object {
  const { rules, warnings, empty } = evaluatedRules(model, meshPath);
  if (rules.length === 0) return {};
  const emptyPaths = new Set(empty.map((e) => e.path));
  return {
    ruleParts: rules.map((r) => {
      const part = findSubModelPart(model, r.path);
      return {
        path: r.path,
        seed: r.seed,
        description: describeSeed(r.seed),
        inMesh: part !== undefined,
        ...(part
          ? {
              counts: {
                elements: part.elementIds.length,
                conditions: part.conditionIds.length,
                geometries: part.geometryIds.length,
                nodes: part.nodeIds.length,
              },
            }
          : {}),
        ...(emptyPaths.has(r.path) ? { empty: true } : {}),
        ...(r.lastEvaluation
      ? {
          lastEvaluation: {
            elements: r.lastEvaluation.elements,
            conditions: r.lastEvaluation.conditions,
            geometries: r.lastEvaluation.geometries,
            empty: r.lastEvaluation.empty,
            ...(r.lastEvaluation.reason !== undefined ? { reason: r.lastEvaluation.reason } : {}),
          },
        }
      : {}),
      };
    }),
    ...(warnings.length > 0 ? { rulePartWarnings: warnings } : {}),
  };
}

export async function meshInfo(args: {
  path: string;
  inputFormat?: string;
  /**
   * Revolve the (planar, xy) part measures about this in-plane axis: lengths
   * become swept areas and areas become volumes (roadmap item 44). Explicit,
   * never inferred; the reply says "revolvedAbout" beside the value.
   */
  revolveAbout?: "x" | "y";
  /** Selects a step of a multi-step mesh (Exodus, MED, GiD postprocess, CGNS/Tecplot, XDMF, OpenFOAM time directories). */
  timeStep?: number;
  /**
   * Report the file header only (counts, block shapes, data-array names,
   * regions, bbox) without parsing the mesh. Only the formats in
   * HEADER_METADATA_EXTENSIONS, whose `readMetadata` stays header-only — a
   * format that falls back to a full read is refused rather than served at
   * header price. Bypasses the model cache in both directions (a summary must
   * never shadow, or be shadowed by, a parsed model). Cannot be combined with
   * `timeStep`, which names a frame to parse.
   */
  metadataOnly?: boolean;
  /**
   * Report what is in the file WITHOUT parsing it, for every supported format —
   * the universal counterpart of `metadataOnly`, which is the meshio++
   * header-price contract and refuses anything it cannot serve cheaply.
   *
   * This never refuses for ineligibility; it reports `cost` instead, which is
   * the whole difference. `"header"` is a bounded read, `"scan"` streams the
   * file without building arrays (`.mdpa` declares no counts, so it has no
   * choice), `"buffered"` holds the file plus siblings in memory, and `"read"`
   * means the reader parsed the mesh to answer. Check `cost` before assuming a
   * summary of a huge file was cheap; `bytesRead` says what it actually took.
   */
  summary?: boolean;
  /** Selects one piece of a .pvtu/.pvtp file instead of merging every piece (0-based). */
  piece?: number;
  /** Drop ghost/duplicate cells at partition seams (.pvtu/.pvtp; defaults to true for them). */
  dropGhosts?: boolean;
  /** Selects one region of a multi-region OpenFOAM case (.foam) instead of merging every region. */
  region?: string;
  /** Read only these point/cell data arrays (meshio++ formats; upstream names, case-sensitive). */
  fields?: string[];
  /** STEP/IGES read controls (triangulation deflection, shape healing). */
  cadRead?: MeshioCadReadOptions;
}, execution: PlotExecution = {}): Promise<object> {
  if (args.summary === true) {
    // Two combination errors only — never an ineligibility refusal.
    if (args.metadataOnly === true) {
      throw new Error(
        "summary cannot be combined with metadataOnly: summary works for every supported format and reports its cost, metadataOnly is the meshio++ header-only contract and refuses anything else."
      );
    }
    if (args.timeStep !== undefined) {
      throw new Error("summary cannot be combined with timeStep: one reports the file's shape, the other parses a frame.");
    }
    const s = await summarizeMeshFile(args.path, { meshioFormat: args.inputFormat });
    return {
      path: s.path,
      format: s.ext,
      summary: true,
      cost: s.cost,
      method: s.method,
      fileSize: s.fileSize,
      bytesRead: s.bytesRead,
      exact: s.exact,
      ...(s.datasetType ? { datasetType: s.datasetType } : {}),
      ...(s.nodeCount !== undefined ? { nodeCount: s.nodeCount } : {}),
      ...(s.cellCount !== undefined ? { cellCount: s.cellCount } : {}),
      blocks: s.blocks,
      pointDataNames: s.pointDataNames,
      cellDataNames: s.cellDataNames,
      fieldDataNames: s.fieldDataNames,
      regions: s.regions,
      // Omitted, never null/empty-as-an-answer — see `unknown`.
      ...(s.bounds ? { bounds: s.bounds } : {}),
      ...(s.extent ? { extent: s.extent } : {}),
      ...(s.children ? { children: s.children } : {}),
      ...(s.timeValues.length > 0 ? { timeValues: s.timeValues } : {}),
      /** What this format's header genuinely cannot say — not "none". */
      unknown: s.unknown,
      ...(s.notes.length > 0 ? { notes: s.notes } : {}),
    };
  }
  if (args.metadataOnly === true) {
    if (args.timeStep !== undefined) {
      throw new Error("metadataOnly cannot be combined with timeStep: one reports the file header, the other parses a frame.");
    }
    return meshHeaderInfo(args.path, args.inputFormat);
  }
  const { model, ext } = await loadMesh(
    args.path,
    args.inputFormat,
    args.timeStep,
    args.piece,
    args.dropGhosts,
    args.region,
    execution.signal,
    args.fields,
    args.cadRead
  );
  // Gated on IN_FILE_TIMELINE_EXTENSIONS, not every meshio format: Exodus's
  // readMetadata always falls back to a full read
  // (no native metadata path), so calling it for the other ~38 meshio
  // formats — none of which carry a time series — would double the read
  // cost of every meshInfo call for no benefit. MED accepts a `timeStep`
  // since meshio++ 9.9.0 but is not a metadata reader upstream, so it would
  // pay that doubled cost and still report [] — see meshFormats.ts. OpenFOAM
  // answers from a directory listing, which is cheap either way.
  const timeValues = IN_FILE_TIMELINE_EXTENSIONS.includes(ext)
    ? await readMeshTimeSteps(args.path, execution.signal)
    : [];
  // One pass each; both sections are reported only for a mesh that has the
  // cells in question, so every other report is unchanged.
  const spheres = sphereStats(model);
  const beams = beamStats(model);
  const sections = sectionRecords(model);
  const shellData = shellCells(model);
  const infoRevolve = args.revolveAbout;
  const measures = computePartMeasures(model, infoRevolve ? { revolveAbout: infoRevolve } : {});
  // Nodes referenced by no cell connectivity (connectivity-only: a node listed
  // in a SubModelPart but in no block still counts — see isolatedNodes.ts).
  // Reported only when non-empty, like `spheres`/`beams` below. Ids are capped
  // so a mesh that is mostly strays does not flood the agent's context.
  const isolatedIds = findIsolatedNodeIds(model);
  const ISOLATED_ID_LIMIT = 1000;
  return {
    path: path.resolve(args.path),
    format: ext,
    nodeCount: model.nodeCount,
    elementCount: countByKind(model, "Elements"),
    conditionCount: countByKind(model, "Conditions"),
    geometryCount: countByKind(model, "Geometries"),
    is3D: model.is3D,
    bounds: model.bounds,
    blocks: model.blocks.map(blockSummary),
    subModelParts: model.subModelParts.map((p) => smpTree(p, measures)),
    // Lagrangian clouds of an OpenFOAM case, each opened through an empty `<case>/<name>.foamcloud` marker file.
    ...(ext === ".foam"
      ? (() => {
          const caseDir = openFoamCaseDir(args.path);
          const clouds = listOpenFoamClouds(caseDir);
          return clouds.length ? { lagrangianClouds: clouds.map((c) => ({ ...c, path: path.resolve(caseDir, `${c.name}.foamcloud`) })) } : {};
        })()
      : {}),
    ...(measures.total
      ? {
          measure: {
            kind: measureName(measures.total.dimension).toLowerCase(),
            value: measures.total.value,
            ...(measures.revolvedAbout ? { revolvedAbout: measures.revolvedAbout } : {}),
            ...(measures.boundary ? { boundaryArea: measures.boundary.value } : {}),
          },
        }
      : {}),
    // Real/imaginary pairs by the listed name rules only (roadmap item 48); omitted when none.
    ...(() => {
      const pairs = pairComplexFields(model.fields.map((f) => f.variable));
      return pairs.length > 0 ? { complexPairs: pairs, complexNameRules: COMPLEX_NAME_RULES.map(([re, im]) => ({ real: re, imag: im })) } : {};
    })(),
    fields: model.fields.map((f) => {
      // True extremes (magnitude for vectors) and the entity ids holding them.
      const ex = fieldExtremes(f, "mag");
      return {
      variable: f.variable,
      kind: f.kind,
      components: f.components,
      count: f.ids.length,
      ...(ex ? { min: { value: ex.min.value, id: ex.min.id }, max: { value: ex.max.value, id: ex.max.id } } : {}),
      // Only when the source stated them (an OpenFOAM `dimensions [..]`); absent = UNKNOWN,
      // never dimensionless (former roadmap item 12).
      ...(f.dimensions ? { dimensions: f.dimensions, unit: fieldUnitLabel(f) } : {}),
      };
    }),
    ...(model.integrationFields && model.integrationFields.length > 0
      ? {
          integrationFields: model.integrationFields.map((gp) => ({
            variable: gp.variable,
            components: gp.components,
            elementCount: gp.elementIds.length,
            rule: {
              name: gp.rule.name,
              elemType: gp.rule.elemType,
              pointsPerElement: gp.rule.pointsPerElement,
            },
          })),
        }
      : {}),
    // Global (scalar) variable SPECS with their live values, recomputed from
    // the current fields (see globalReduce.ts) — conditional like `fields`,
    // so a mesh with none reports nothing new.
    ...(model.globals && Object.keys(model.globals).length > 0
      ? {
          globals: Object.entries(model.globals).map(([name, spec]) => ({
            name,
            variable: spec.variable,
            kind: spec.kind,
            reduction: spec.reduction,
            value: computeGlobal(model, spec),
          })),
        }
      : {}),
    ...(timeValues.length > 0 ? { timeStep: args.timeStep ?? 0, timeValues } : {}),
    // The parsed `Begin Properties <id>` values, when the source was a .mdpa
    // that declared any (see propertiesParser.ts). Conditional like `spheres`
    // below, so every other format's report is unchanged. This is the id space
    // `blocks[].propertyIds` points into — the join an agent needs to answer
    // "what section does this element have?" without reading the file itself.
    ...(model.properties && model.properties.length > 0
      ? { properties: model.properties.map(propertySummary) }
      : {}),
    // The parsed `Begin Constraints` blocks — Kratos master/slave constraints —
    // when the source was a .mdpa that declared any. Conditional like
    // `properties`, so every other format's report is unchanged. This is the id
    // space `subModelParts[].counts.constraints` points into; `undefinedIds`
    // names the ids a SubModelPart lists that no block defines, which is a file
    // Kratos cannot read back and is invisible from the counts alone.
    ...(model.constraints && model.constraints.length > 0
      ? {
          constraints: {
            blocks: model.constraints.map(constraintBlockSummary),
            total: countConstraints(model.constraints).linear,
            verbatimRows: countConstraints(model.constraints).raw,
            undefinedIds: undefinedConstraintIds(model.constraints, model.subModelParts),
          },
        }
      : {}),
    // Source-format metadata with no home elsewhere in the model — today
    // only MED (mesh name, description, units). Conditional like `properties`
    // /`constraints`, so every other format's report is unchanged.
    ...(model.source ? { source: model.source } : {}),
    // The NURBS side channel (meshio++ >= 16.42.0/17.2.0): counts ONLY — the
    // info itself holds typed arrays and must never be JSON-serialized (see
    // MdpaModel.nurbs). mesh_derive kinds igaRefine/igaSample run on it while
    // the model is unedited.
    ...(model.nurbs
      ? { nurbs: { format: model.nurbs.format, patches: model.nurbs.patches, faces: model.nurbs.faces } }
      : {}),
    // Reported only when the mesh actually has particles, so ordinary meshes
    // are unchanged. Present so an agent can decide whether to reach for
    // setElementRadius without a second call: `radiusField: false` on a
    // non-zero `cells` is the Exodus SPHERE case that has no radius at all.
    ...(spheres.cells > 0
      ? {
          spheres: {
            blocks: spheres.blocks,
            cells: spheres.cells,
            radiusField: spheres.withRadius > 0,
            radiusCoverage: spheres.withRadius,
            radiusMin: spheres.radiusMin,
            radiusMax: spheres.radiusMax,
            suggestedRadius: defaultSphereRadius(model),
          },
        }
      : {}),
    // Reported only for a file whose polyhedra were decomposed on read and are
    // still intact (see MdpaModel.polyhedra): counts only, never the arrays.
    // The `.vtu` writer emits these as VTK_POLYHEDRON cells; every other format
    // writes the tetrahedra, and any edit that changes the mesh drops the channel.
    ...(model.polyhedra
      ? {
          polyhedra: {
            count: model.polyhedra.count,
            tetrahedra: model.polyhedra.childIds.length,
            apexNodes: model.polyhedra.apexNodeIds.length,
            preservedOn: [".vtu"],
          },
        }
      : {}),
    // The 1D counterpart of `spheres`. `sectioned` on a non-zero `cells` is
    // what separates a beam frame from a 2D boundary skin or an imported
    // wireframe, which are the same line cells with nothing attached — see
    // beamElements.ts. `elementsSectioned` is the stricter count the viewer
    // gates its automatic rendering on, since a boundary condition may
    // legitimately share a structural part's Properties id.
    ...(beams.cells > 0
      ? {
          beams: {
            blocks: beams.blocks,
            cells: beams.cells,
            sectioned: beams.withSection,
            elementsSectioned: beams.elementsWithSection,
            radiusMin: beams.radiusMin,
            radiusMax: beams.radiusMax,
            suggestedRadius: defaultBeamRadius(model),
          },
        }
      : {}),
    // Per-Properties section data plus the elements no local frame can be
    // built for (roadmap item 59): the headless counterpart of the Shell
    // sections and Local axes panels. Reported when the mesh carries any
    // section variable or any beam/shell cell to take an axis from.
    ...(() => {
      const axes = beamLocalAxes(model);
      const hasAxesCells = axes.order.length + shellData.cells.length > 0;
      if (sections.length === 0 && !hasAxesCells) return {};
      return {
        sections: {
          ...(sections.length > 0
            ? {
                properties: sections.map((s) => ({
                  propertyId: s.propertyId,
                  ...(s.thickness !== undefined ? { thickness: s.thickness } : {}),
                  ...(s.shellOffset !== 0 ? { shellOffset: s.shellOffset } : {}),
                  ...(s.crossArea !== undefined ? { crossArea: s.crossArea } : {}),
                  ...(s.i22 !== undefined ? { i22: s.i22 } : {}),
                  ...(s.i33 !== undefined ? { i33: s.i33 } : {}),
                  ...(s.torsionalInertia !== undefined ? { torsionalInertia: s.torsionalInertia } : {}),
                  ...(s.angRot !== 0 ? { angRot: s.angRot } : {}),
                  shape: s.shape,
                })),
              }
            : {}),
          ...(shellData.cells.length > 0 || shellData.skipped > 0
            ? { shellCells: shellData.cells.length, ...(shellData.skipped > 0 ? { shellSkipped: shellData.skipped } : {}) }
            : {}),
          ...(hasAxesCells ? { unresolvableLocalAxes: axes.unresolvable } : {}),
        },
      };
    })(),
    ...(isolatedIds.length > 0
      ? {
          isolatedNodes: {
            count: isolatedIds.length,
            ids: isolatedIds.slice(0, ISOLATED_ID_LIMIT),
            ...(isolatedIds.length > ISOLATED_ID_LIMIT ? { truncated: true } : {}),
          },
        }
      : {}),
    // Rule-defined SubModelParts (roadmap item 66): the part's rule, its live
    // membership and the stored last evaluation. Reported only when the
    // mesh's sidecar carries rules, so every other report is unchanged.
    ...rulePartsSection(model, args.path),
    diagnostics: diagnosticsBlock(model),
  };
}

export async function meshQuality(args: {
  path: string;
  require?: string;
  maxInverted?: number;
  maxDegenerate?: number;
  badIdLimit?: number;
  defectLimit?: number;
  metrics?: string[];
}, execution: PlotExecution = {}): Promise<object> {
  const { model } = await loadMesh(args.path, undefined, undefined, undefined, undefined, undefined, execution.signal);
  const limit = args.badIdLimit ?? 20;
  const extraKeys = (args.metrics ?? []) as SolverMetricKey[];
  for (const k of extraKeys) {
    if (!(SOLVER_METRIC_KEYS as readonly string[]).includes(k)) {
      throw new Error(`Unknown metric "${k}". Available: ${SOLVER_METRIC_KEYS.join(", ")}.`);
    }
  }
  const defectLimit = args.defectLimit ?? 50;
  const defects = surfaceDefects(model);
  const report = computeMeshQuality(model);
  if (extraKeys.length > 0) report.metrics = [...report.metrics, ...computeSolverMetrics(model, extraKeys)];
  return {
    gate: args.require !== undefined ? await qualityGate(model, args.require, args.maxInverted, args.maxDegenerate) : undefined,
    overallOk: report.overallOk,
    elementCount: report.elementCount,
    analyzedCount: report.analyzedCount,
    elementTypes: report.elementTypes,
    metrics: report.metrics.map((m) => ({
      key: m.key,
      label: m.label,
      unit: m.unit,
      min: m.min,
      mean: m.mean,
      max: m.max,
      higherIsBetter: m.higherIsBetter,
      thresholds: m.thresholds,
      bandPct: m.bandPct,
      failed: m.failed,
      badEntityIds: m.badEntityIds.slice(0, limit),
      badEntityTotal: m.badEntityIds.length,
    })),
    // Faults the shape metrics cannot see (no case here: the whole boundary).
    topologyChecks: topologyChecks(model).map((c) => ({
      key: c.key,
      label: c.label,
      count: c.elements.length + c.conditions.length,
      elementIds: c.elements.slice(0, limit),
      conditionIds: c.conditions.slice(0, limit),
    })),
    // Finite-volume face quality (meshio++ >= 21.0.0), for meshes with volume Elements.
    fvm: model.blocks.some((b) => b.kind === "Elements" && b.count > 0 && cellCategory(b.vtkCellType) === "volume")
      ? await fvmQuality(model)
          .then((q) => ({ numCells: q.numCells, numInteriorFaces: q.numInteriorFaces, numNegativePyramids: q.numNegativePyramids, ...fvmStats(q, limit) }))
          .catch(() => undefined)
      : undefined,
    // meshio++ >= 10.4.0. Geometric quality says whether each element is
    // well-shaped; this says whether the boundary they form is closed. Both are
    // "is this mesh fit to solve on", so an agent should not need a second call
    // to learn the surface has holes. Undefined for a mesh with no cells.
    watertight: await watertightReport(model).catch(() => undefined),
    // WHERE the surface defects are, for the mesh's own surface (triangle/quad)
    // cells: the node-id pairs of hole-rim and non-manifold edges and the ids of
    // wound-against-a-neighbour and zero-area faces, each capped at
    // `defectLimit` with the true total beside it. `surfaceCellCount` 0 means
    // "nothing to check" (a solid's boundary is not a surface a repair changes).
    surfaceDefects: {
      surfaceCellCount: defects.surfaceCellCount,
      boundaryEdges: { total: defects.boundaryEdges.length, edges: defects.boundaryEdges.slice(0, defectLimit) },
      nonManifoldEdges: { total: defects.nonManifoldEdges.length, edges: defects.nonManifoldEdges.slice(0, defectLimit) },
      inconsistentFaces: { total: defects.inconsistentFaces.length, faces: defects.inconsistentFaces.slice(0, defectLimit) },
      degenerateFaces: { total: defects.degenerateFaces.length, faces: defects.degenerateFaces.slice(0, defectLimit) },
    },
  };
}


/** Evaluates a field-calculator formula with its units checked, writing nothing. */
export async function meshFormulaPreview(args: {
  path: string;
  expr: string;
  location?: "Nodal" | "Elemental" | "Conditional";
  units?: Record<string, string>;
}, execution: PlotExecution = {}): Promise<object> {
  const { model } = await loadMesh(args.path, undefined, undefined, undefined, undefined, undefined, execution.signal);
  const location = args.location ?? "Nodal";
  const check = checkFormulaUnits(model, args.expr, location, args.units ?? {});
  const result = fieldCalcModel(model, { expr: check.expr, location, output: "__preview" });
  const values = result.computed ? result.model.fields.find((f) => f.kind === location && f.variable === "__preview")!.values : new Float64Array();
  let min = Infinity, max = -Infinity;
  for (const v of values) {
    if (v < min) min = v;
    if (v > max) max = v;
  }
  return {
    path: args.path,
    location,
    units: check.units,
    ...(check.exponents ? { unit: describeExponents(check.exponents) } : {}),
    missingUnits: check.missing,
    count: result.computed,
    ...(result.computed ? { min, max } : {}),
    summary: unitSentence(check),
  };
}

/**
 * mesh_field_integrate: the cell-measure-weighted total and mean of the
 * Elemental/Conditional fields, for the whole mesh and per named region (one
 * per block and per SubModelPart, so this is the per-part breakdown).
 * Read-only — the mesh is never modified.
 */
export async function meshFieldIntegrate(args: {
  path: string;
  variables?: string[];
  revolveAbout?: string;
}, execution: PlotExecution = {}): Promise<object> {
  const { model } = await loadMesh(args.path, undefined, undefined, undefined, undefined, undefined, execution.signal);
  const revolveAbout = args.revolveAbout;
  const integrals = await integrateFields(model, args.variables ?? [], [], { revolveAbout });
  return {
    path: args.path,
    frame:
      revolveAbout === undefined
        ? "plane integral (cell area/length weighted, NOT revolved)"
        : `revolved about ${revolveAbout} (each cell weighted by 2*pi*r, Nodal fields by lumped nodal weights; planar xy mesh)`,
    integrals,
    // Regions are not a partition — a cell in two of them contributes fully to
    // both — so the region totals need not sum to the domain total. Said here
    // because it otherwise reads as an arithmetic error.
    note:
      "Regions overlap: a cell belonging to two regions contributes fully to " +
      "each, so region totals need not sum to the domain total.",
  };
}

/**
 * Runs `scan` over `steps`, reading the files of a long filename series ahead on
 * extra worker threads (src/seriesStepPool.ts). `offset` is where a window of the
 * series starts. Steps that do not come from separate files are passed through.
 */
async function overSeries<T>(
  files: Awaited<ReturnType<typeof discoverSeriesSteps>>["files"],
  steps: SeriesStep[],
  scan: (steps: SeriesStep[]) => Promise<T>,
  offset = 0
): Promise<T> {
  const pooled = poolSeriesSteps(
    files && { kind: "group", group: serializeGroup(files.group), dir: files.dir, rank: files.rank },
    steps,
    { offset }
  );
  try {
    return await scan(pooled.steps);
  } finally {
    pooled.close();
  }
}

/**
 * mesh_flow_balance: signed volumetric flux through named SubModelPart
 * boundaries (positive OUT of the domain), area-weighted pressure on them, the
 * net/imbalance across them and an optional pressure drop — see flowBalance.ts
 * for the conventions. Read-only; `allSteps` repeats it over the time series
 * one model at a time, like mesh_probe.
 */
export async function meshFlowBalance(args: {
  path: string;
  sections: { name?: string; part: string }[];
  velocity?: string;
  pressure?: string;
  density?: number;
  orientation?: "outward" | "winding";
  pressureDrop?: { from: string; to: string };
  pressureDensity?: number;
  pressureReference?: "gauge" | "absolute";
  revolveAbout?: "x" | "y";
  timeStep?: number;
  allSteps?: boolean;
  outputPath?: string;
}, execution: PlotExecution = {}): Promise<object> {
  const flowRevolve = args.revolveAbout;
  const spec: FlowBalanceSpec = {
    sections: args.sections,
    velocity: args.velocity,
    pressure: args.pressure,
    density: args.density,
    orientation: args.orientation,
    pressureDrop: args.pressureDrop,
    pressureDensity: args.pressureDensity,
    pressureReference: args.pressureReference,
    ...(flowRevolve ? { revolveAbout: flowRevolve } : {}),
  };
  if (args.allSteps && args.timeStep !== undefined) throw new Error("Choose either allSteps or a single timeStep, not both.");
  let written: string | undefined;
  const writeCsv = (csv: string): void => {
    if (!args.outputPath) return;
    const out = path.resolve(args.outputPath);
    if (path.extname(out).toLowerCase() !== ".csv") throw new Error(`Cannot write a flow balance as "${path.extname(out)}" — supported: .csv`);
    fs.writeFileSync(out, csv, "utf8");
    written = out;
  };
  if (!args.allSteps) {
    const { model } = await loadMesh(args.path, undefined, args.timeStep, undefined, undefined, undefined, execution.signal);
    const result = flowBalance(model, spec);
    writeCsv(flowBalanceToCsv(result));
    return { path: path.resolve(args.path), summary: describeFlowBalance(result), ...result, outputPath: written };
  }
  const abs = path.resolve(args.path);
  if (!fs.existsSync(abs)) throw new Error(`File not found: ${abs}`);
  const { steps, source, files } = await discoverSeriesSteps(abs, execution.signal);
  // A lone file is not a series; `parseMeshFile` does not read .mdpa, so it goes through loadMesh like every other tool.
  const loadable = source === "single" ? steps.map((s) => ({ ...s, load: async () => (await loadMesh(abs, undefined, undefined, undefined, undefined, undefined, execution.signal)).model })) : steps;
  const series = await overSeries(files, loadable, (ahead) => flowBalanceSeries(ahead, spec, { signal: execution.signal }));
  throwIfCancelled(execution.signal);
  writeCsv(flowSeriesToCsv(series));
  return {
    path: abs,
    source,
    totalSteps: steps.length,
    steps: series.rows.map((r) => ({ label: r.label, ...(r.result ? { summary: describeFlowBalance(r.result), sections: r.result.sections, netFlux: r.result.netFlux, imbalance: r.result.imbalance, pressureDrop: r.result.pressureDrop, warnings: r.result.warnings } : { error: r.error }) })),
    outputPath: written,
  };
}

/**
 * mesh_recover_flux (roadmap item 45): a per-area traction / heat flux on the
 * faces of a SubModelPart recovered from nodal reactions by a consistent
 * boundary-mass projection, with its integral and the reaction sum.
 */
export async function meshCrackIntensity(args: IntensityParams & {
  path: string;
  meshPath?: string;
  timeStep?: number;
  outputPath?: string;
}, execution: PlotExecution = {}): Promise<object> {
  const { path: file, meshPath, timeStep, outputPath, ...params } = args;
  const results = (await loadMesh(file, undefined, timeStep, undefined, undefined, undefined, execution.signal)).model;
  const mesh = meshPath ? (await loadMesh(meshPath, undefined, undefined, undefined, undefined, undefined, execution.signal)).model : results;
  const r = crackIntensity(withResults(mesh, results), params);
  const rows = r.points.map((p) => ({ node: p.node, s: p.s, x: p.at[0], y: p.at[1], z: p.at[2], kEnergy: p.kEnergy, g: p.g, kOpening: p.kOpening, k1: p.k1, k2: p.k2, k3: p.k3, nearSurface: p.nearSurface }));
  if (outputPath) {
    if (!/\.csv$/i.test(outputPath)) throw new Error("outputPath must end in .csv");
    fs.writeFileSync(outputPath, intensityCsv(r));
  }
  // The table is thinned for a long front; the .csv holds every node.
  const step = Math.ceil(rows.length / 60);
  return {
    path: file, message: describeIntensity(r), closed: r.closed, frontLength: r.frontLength, elementSize: r.elementSize, radii: r.radii,
    highest: rows[r.points.indexOf(r.highest)], radiusSpread: r.radiusSpread, estimatesGap: r.gap, verdict: r.verdict, warnings: r.warnings,
    frontNodes: rows.length, front: rows.filter((_, i) => i % step === 0), ...(outputPath ? { outputPath } : {}),
  };
}

/** What solving a region cut out of a mesh (cutOut) has changed against the run of the whole part. */
export async function meshZoomCheck(args: ZoomCheckParams & { path: string; meshPath: string; wholePath: string; timeStep?: number }, execution: PlotExecution = {}): Promise<object> {
  const { path: file, meshPath, wholePath, timeStep, ...params } = args;
  const load = async (name: string): Promise<MdpaModel> => (await loadMesh(name, undefined, name === meshPath ? undefined : timeStep, undefined, undefined, undefined, execution.signal)).model;
  const r = await zoomCheck(await load(meshPath), await load(file), await load(wholePath), params);
  return { path: file, message: describeZoomCheck(r), ...r };
}

export async function meshRecoverFlux(args: {
  path: string;
  part: string;
  variable: string;
  output?: string;
  outputPath?: string;
  provenance?: ProvenanceMode;
  verify?: boolean;
}, execution: PlotExecution = {}): Promise<object> {
  const loaded = await loadMesh(args.path, undefined, undefined, undefined, undefined, undefined, execution.signal);
  const r = recoverBoundaryFlux(loaded.model, { part: args.part, variable: args.variable, output: args.output });
  const out: Record<string, unknown> = {
    path: args.path,
    output: r.output,
    recovered: true,
    faces: r.faces,
    nodes: r.nodes,
    area: r.area,
    reactionSum: r.reactionSum,
    integral: r.integral,
    integralError: r.integralError,
    iterations: r.iterations,
    residual: r.residual,
    range: r.range,
    nodesWithoutLoad: r.nodesWithoutLoad,
    message: r.message,
  };
  if (args.outputPath) {
    const warnings: string[] = [];
    const written = await writeModelReported(r.model, args.outputPath, loaded.sourceText, undefined, warnings, { sourceFile: args.path, ops: [{ op: "recoverBoundaryFlux" }], provenance: args.provenance, verify: args.verify });
    out.outputPath = written.path;
    out.report = written.report;
    out.warnings = warnings;
  }
  return out;
}

/**
 * case_modes (roadmap item 89): effective modal mass per mode and direction
 * over an eigen result's frames, with excitation-band flags. Mass-normalised
 * eigenvectors (the structural eigensolver's
 * normalize_eigenvectors_with_mass_matrix) give Γ² fractions; anything else
 * reports no mass columns with the reason. Read-only; .csv outputPath writes
 * the table.
 */
export async function caseModes(args: {
  path: string;
  variable?: string;
  density?: number;
  band?: [number, number];
  bandMargin?: number;
  threshold?: number;
  outputPath?: string;
}, execution: PlotExecution = {}): Promise<object> {
  const abs = path.resolve(args.path);
  if (!fs.existsSync(abs)) throw new Error(`File not found: ${abs}`);
  if (args.outputPath && path.extname(args.outputPath).toLowerCase() !== ".csv") throw new Error("outputPath must end in .csv.");
  if (args.density !== undefined && !(args.density > 0)) throw new Error("density must be a positive number.");
  if (args.band && (!(args.band[0] >= 0) || !(args.band[1] > args.band[0]))) throw new Error("band must be [lo, hi] in Hz with hi > lo.");
  const { steps, source, files } = await discoverSeriesSteps(abs, execution.signal);
  const loadable = source === "single" ? steps.map((s) => ({ ...s, load: async () => (await loadMesh(abs, undefined, undefined, undefined, undefined, undefined, execution.signal)).model })) : steps;
  const result = await overSeries(files, loadable, (ahead) => collectModalMass(ahead, {
    ...(args.variable ? { variable: args.variable } : {}),
    ...(args.density !== undefined ? { density: args.density } : {}),
    ...(args.band ? { band: args.band } : {}),
    ...(args.bandMargin !== undefined ? { bandMargin: args.bandMargin } : {}),
    ...(args.threshold !== undefined ? { threshold: args.threshold } : {}),
  }, { signal: execution.signal }));
  throwIfCancelled(execution.signal);
  let written: string | undefined;
  if (args.outputPath) {
    written = path.resolve(args.outputPath);
    const rows = ["frame,label,frequency_hz,modal_mass_norm,normalised,mass_x,mass_y,mass_z,fraction_x,fraction_y,fraction_z,cumulative_x,cumulative_y,cumulative_z,in_band,reason"];
    for (const m of result.modes) {
      rows.push([
        m.frameIndex, JSON.stringify(m.label), m.frequencyHz ?? "", m.modalMassNorm ?? "", String(m.normalised),
        m.effectiveMass?.[0] ?? "", m.effectiveMass?.[1] ?? "", m.effectiveMass?.[2] ?? "",
        m.fraction?.[0] ?? "", m.fraction?.[1] ?? "", m.fraction?.[2] ?? "",
        m.cumulative?.[0] ?? "", m.cumulative?.[1] ?? "", m.cumulative?.[2] ?? "",
        String(m.inBand), JSON.stringify(m.reason ?? ""),
      ].join(","));
    }
    fs.writeFileSync(written, rows.join("\n") + "\n", "utf8");
  }
  return {
    path: abs,
    source,
    variable: result.variable,
    totalMass: result.totalMass,
    densitySource: result.densitySource,
    modes: result.modes,
    warnings: result.warnings,
    outputPath: written,
  };
}

/**
 * mesh_frequency_response (roadmap item 110): peak displacement/acceleration
 * (and von Mises amplitude when a tensor layout is supplied) per frequency
 * over a harmonic sweep's real/imaginary result frames. Read-only; .csv
 * outputPath writes the peak table.
 */
export async function meshFrequencyResponse(args: {
  path: string;
  variable?: string;
  phaseVariable?: string;
  stressVariable?: string;
  regions?: string[];
  layout?: unknown;
  shear?: "tensor" | "engineering";
  eigenFrequencies?: number[];
  frequencies?: number[];
  outputPath?: string;
}, execution: PlotExecution = {}): Promise<object> {
  const abs = path.resolve(args.path);
  if (!fs.existsSync(abs)) throw new Error(`File not found: ${abs}`);
  if (args.outputPath && path.extname(args.outputPath).toLowerCase() !== ".csv") throw new Error("outputPath must end in .csv.");
  const { steps, source, files } = await discoverSeriesSteps(abs, execution.signal);
  const loadable = source === "single" ? steps.map((s) => ({ ...s, load: async () => (await loadMesh(abs, undefined, undefined, undefined, undefined, undefined, execution.signal)).model })) : steps;
  const results = await overSeries(files, loadable, (ahead) => frequencyResponseSeries(ahead, args, execution.signal));
  throwIfCancelled(execution.signal);
  let written: string | undefined;
  if (args.outputPath) {
    written = path.resolve(args.outputPath);
    const rows = ["region,frame,label,frequency_hz,displacement_peak,acceleration_peak,von_mises_peak,nearest_eigen_hz,phase_peak_rad"];
    for (const r of results) {
      for (const m of r.rows) {
        rows.push([JSON.stringify(r.region), m.frameIndex, JSON.stringify(m.label), m.frequencyHz ?? "", m.displacementPeak ?? "", m.accelerationPeak ?? "", m.vonMisesPeak ?? "", m.nearestEigenHz ?? "", m.phasePeakRad ?? ""].join(","));
      }
    }
    fs.writeFileSync(written, rows.join("\n") + "\n", "utf8");
  }
  return {
    path: abs,
    source,
    regions: results.map((r) => ({ region: r.region, peak: r.peak, beyondHighestMode: r.beyondHighestMode, notes: r.notes })),
    tables: results.map((r) => ({ region: r.region, rows: r.rows })),
    outputPath: written,
  };
}

/** Loads every series frame and evaluates the frequency-response table. */
async function frequencyResponseSeries(
  steps: Awaited<ReturnType<typeof discoverSeriesSteps>>["steps"],
  args: { variable?: string; phaseVariable?: string; stressVariable?: string; regions?: string[]; layout?: unknown; shear?: "tensor" | "engineering"; eigenFrequencies?: number[]; frequencies?: number[] },
  signal?: AbortSignal
): Promise<ReturnType<typeof frequencyResponseTable>> {
  const frames = [];
  for (const s of steps) {
    if (signal?.aborted) throw new Error("cancelled");
    frames.push({ label: s.label, frameIndex: s.frameIndex, model: await s.load(signal) });
  }
  return frequencyResponseTable(frames, {
    ...(args.variable ? { variable: args.variable } : {}),
    ...(args.phaseVariable ? { phaseVariable: args.phaseVariable } : {}),
    ...(args.stressVariable ? { stressVariable: args.stressVariable } : {}),
    ...(args.regions?.length ? { regions: args.regions } : {}),
    ...(args.layout !== undefined ? { layout: args.layout as never } : {}),
    ...(args.shear ? { shear: args.shear } : {}),
    ...(args.eigenFrequencies?.length ? { eigenFrequencies: args.eigenFrequencies } : {}),
    ...(args.frequencies?.length ? { frequencies: args.frequencies } : {}),
  });
}

/**
 * mesh_ale_quality (roadmap item 46): per frame, the quality of every Element on
 * its deformed coordinates (coords + the nodal displacement) relative to the same
 * element at the first frame, the count of inverted elements and the worst frame.
 */
export async function meshAleQuality(args: {
  path: string;
  variable?: string;
  outputPath?: string;
}, execution: PlotExecution = {}): Promise<object> {
  const abs = path.resolve(args.path);
  if (!fs.existsSync(abs)) throw new Error(`File not found: ${abs}`);
  if (args.outputPath && path.extname(args.outputPath).toLowerCase() !== ".csv") throw new Error("outputPath must end in .csv.");
  const { steps, source, files } = await discoverSeriesSteps(abs, execution.signal);
  const loadable = source === "single" ? steps.map((s) => ({ ...s, load: async () => (await loadMesh(abs, undefined, undefined, undefined, undefined, undefined, execution.signal)).model })) : steps;
  const series = await overSeries(files, loadable, (ahead) => aleQualitySeries(ahead, { variable: args.variable, signal: execution.signal }));
  throwIfCancelled(execution.signal);
  let written: string | undefined;
  if (args.outputPath) {
    written = path.resolve(args.outputPath);
    const rows = ["frame,label,elements,inverted,minMeasureRatio,minShapeRatio,worstElementId,error"];
    for (const f of series.frames) rows.push([f.frameIndex, JSON.stringify(f.label), f.elements ?? "", f.inverted ?? "", f.minMeasureRatio ?? "", f.minShapeRatio ?? "", f.worstElementId ?? "", JSON.stringify(f.error ?? "")].join(","));
    fs.writeFileSync(written, rows.join("\n") + "\n", "utf8");
  }
  const worst = series.worstFrame !== undefined ? series.frames[series.worstFrame] : undefined;
  return {
    path: abs,
    source,
    variable: series.variable,
    referenceFrame: series.referenceLabel,
    totalSteps: steps.length,
    anyInverted: series.frames.some((f) => (f.inverted ?? 0) > 0),
    ...(worst ? { worstFrame: { label: worst.label, frameIndex: worst.frameIndex, minShapeRatio: worst.minShapeRatio, minMeasureRatio: worst.minMeasureRatio, worstElementId: worst.worstElementId, inverted: worst.inverted } } : {}),
    frames: series.frames,
    outputPath: written,
  };
}

/**
 * Evaluate one explicitly selected scalar from a solver result using the
 * parser's existing field/reduction routines. The app stores this versioned
 * definition with its source run; this tool never guesses units or mutates a
 * result file.
 */
export async function caseEvaluateQuantity(args: {
  path: string;
  runId: string;
  field: string;
  kind?: "Nodal" | "Elemental" | "Conditional" | "integrationPoint";
  location?: "Nodal" | "Elemental" | "Conditional" | "integrationPoint";
  component: "scalar" | "x" | "y" | "z" | "magnitude";
  region?: string;
  timeStep?: number;
  /** Explicit physical time for a selected per-step result file without embedded series metadata. */
  time?: number;
  reduction: GlobalReduction;
  unit: string;
}, execution: PlotExecution = {}): Promise<object> {
  const sourcePath = path.resolve(args.path);
  const unit = args.unit.trim();
  const effectiveLocation = args.location ?? args.kind;
  if (!effectiveLocation) throw new Error("kind (or location) is required.");
  if (!args.runId.trim()) throw new Error("runId is required.");
  if (!unit) throw new Error("unit is required; result units are never inferred.");
  if (args.time !== undefined && !Number.isFinite(args.time)) throw new Error("time must be finite.");
  if (args.time !== undefined && args.timeStep !== undefined) throw new Error("Choose either an explicit time or a time-series step index, not both.");
  if (!(GLOBAL_REDUCTIONS as readonly string[]).includes(args.reduction)) throw new Error(`Unsupported reduction: ${args.reduction}`);
  const { model, ext } = await loadMesh(sourcePath, undefined, args.timeStep, undefined, undefined, undefined, execution.signal);
  let field: FieldData | undefined;
  let integrationPointReduction: string | undefined;
  if (effectiveLocation === "integrationPoint") {
    const gp = model.integrationFields?.find((v) => v.variable === args.field);
    if (!gp) throw new Error(`No integrationPoint field named ${args.field} exists in ${sourcePath}.`);
    field = integrationFieldMeanPerElement(gp);
    integrationPointReduction = "elementMean";
  } else {
    field = model.fields.find((value) => value.variable === args.field && value.kind === effectiveLocation);
    if (!field) throw new Error(`No ${effectiveLocation} field named ${args.field} exists in ${sourcePath}.`);
  }

  let included: Set<number> | undefined;
  const region = args.region?.trim() || "global";
  if (region !== "global") {
    const selected = findSubModelPart(model, region);
    if (!selected) throw new Error(`No SubModelPart named ${region} exists in ${sourcePath}.`);
    included = new Set<number>();
    const collect = (part: SubModelPart): void => {
      const ids = field!.kind === "Nodal" ? part.nodeIds : field!.kind === "Elemental" ? part.elementIds : part.conditionIds;
      for (const id of ids) included!.add(id);
      for (const child of part.children) collect(child);
    };
    collect(selected);
  }

  const componentIndex = args.component === "x" ? 0 : args.component === "y" ? 1 : args.component === "z" ? 2 : -1;
  if (args.component === "scalar" && field.components !== 1) throw new Error(`${args.field} has ${field.components} components; choose x, y, z or magnitude.`);
  if (args.component !== "scalar" && field.components === 1) throw new Error(`${args.field} is scalar; choose component "scalar".`);
  if (componentIndex >= field.components) throw new Error(`${args.field} has only ${field.components} components; component ${args.component} is unavailable.`);

  const values: number[] = [];
  for (let row = 0; row < field.ids.length; row++) {
    if (included && !included.has(field.ids[row])) continue;
    if (args.component === "magnitude") {
      let square = 0;
      for (let component = 0; component < field.components; component++) {
        const value = field.values[row * field.components + component];
        if (!Number.isFinite(value)) { square = NaN; break; }
        square += value * value;
      }
      values.push(Math.sqrt(square));
    } else if (args.component === "scalar") values.push(field.values[row]);
    else values.push(field.values[row * field.components + componentIndex]);
  }

  const timeValues = IN_FILE_TIMELINE_EXTENSIONS.includes(ext) ? await readMeshTimeSteps(sourcePath, execution.signal) : [];
  const requestedStep = args.timeStep ?? 0;
  const normalizedStep = requestedStep < 0 ? timeValues.length + requestedStep : requestedStep;
  const time = timeValues.length ? timeValues[normalizedStep] : args.time ?? 0;
  if (timeValues.length && !Number.isFinite(time)) throw new Error(`No time step ${requestedStep} exists in ${sourcePath}.`);
  const revision = artifactRevision(sourcePath);
  if (!revision) throw new Error(`Could not fingerprint the selected result file: ${sourcePath}`);
  const value = reduceValues(values, args.reduction);
  return {
    ...(integrationPointReduction ? { integrationPointReduction } : {}),
    version: 1,
    runId: args.runId,
    source: { path: sourcePath, revision },
    evaluation: { field: field.variable, kind: field.kind, component: args.component, region, time, reduction: args.reduction, unit },
    quantity: {
      field: field.variable, kind: field.kind, component: args.component, region, time, reduction: args.reduction,
      unit, value: Number.isFinite(value) ? value : null, runId: args.runId,
    },
  };
}

/**
 * mesh_curvature: the read-only counterpart of mesh_transform's `curvature` op —
 * per-field statistics, the Gauss–Bonnet check and the orientation warnings,
 * without writing any field. Same core (`curvatureModel`), so the two cannot
 * disagree.
 */
/**
 * mesh_graph: the connectivity graph of a mesh (meshio++ >= 18.1.0) — degree statistics and bandwidth, and with
 * `outputPath` a METIS (.graph) or Scotch (.grf) file for a partitioner. Read-only; the mesh is never written.
 */
export async function meshGraphTool(args: {
  path: string;
  kind?: GraphKind;
  outputPath?: string;
  outputFormat?: GraphFormat;
}, execution: PlotExecution = {}): Promise<object> {
  const { model } = await loadMesh(args.path, undefined, undefined, undefined, undefined, undefined, execution.signal);
  const format = args.outputPath ? (args.outputFormat ?? graphFormatOf(path.extname(args.outputPath))) : undefined;
  if (args.outputPath && !format) throw new Error(`Cannot tell the graph format of "${args.outputPath}": use a .graph (METIS) or .grf (Scotch) extension, or pass outputFormat (${GRAPH_FORMATS.join(" | ")}).`);
  const g = await meshGraph(model, args.kind ?? "node", format);
  let written: string | undefined;
  if (args.outputPath && g.file) {
    const abs = path.resolve(args.outputPath);
    fs.mkdirSync(path.dirname(abs), { recursive: true });
    fs.writeFileSync(abs, g.file.data);
    written = abs;
  }
  return {
    path: args.path,
    kind: g.kind,
    vertices: g.vertices,
    edges: g.edges,
    degree: { min: g.minDegree, max: g.maxDegree, mean: +g.meanDegree.toFixed(3) },
    bandwidth: g.bandwidth,
    numbering: g.kind === "cell" ? "0-based, cells in block-major storage order" : "0-based positions in the stored node order (not Kratos ids)",
    ...(written ? { outputPath: written, format: g.file?.format } : {}),
  };
}

export async function meshCurvature(args: {
  path: string;
  mean?: boolean;
  gaussian?: boolean;
  principal?: boolean;
  dualArea?: "mixed-voronoi" | "barycentric";
  includeBoundary?: boolean;
}, execution: PlotExecution = {}): Promise<object> {
  const { model } = await loadMesh(args.path, undefined, undefined, undefined, undefined, undefined, execution.signal);
  const { path: _path, ...params } = args;
  const r = await curvatureModel(model, { ...params, area: false });
  if (r.written.length === 0) {
    return { path: args.path, computed: false, message: r.message ?? "Every node's curvature is undefined." };
  }
  const gb = gaussBonnetResidual(r);
  return {
    path: args.path,
    computed: true,
    // Keyed by the field name the op would write (CURVATURE_MEAN, …). `count` is
    // the number of nodes with a defined value; the rest are gaps.
    fields: Object.fromEntries(Object.entries(r.stats).map(([k, s]) => [k.replace(/^Nodal:/, ""), s])),
    nodeCount: model.nodeCount,
    numBoundary: r.numBoundary,
    numIsolated: r.numIsolated,
    numDegenerate: r.numDegenerate,
    totalAngleDefect: r.totalAngleDefect,
    eulerCharacteristic: r.eulerCharacteristic,
    // angle-defect sum minus 2*pi*chi; ~0 for a sound closed surface. Absent for
    // an open or non-manifold one, where the theorem does not apply.
    gaussBonnetResidual: gb,
    watertight: r.quality,
    warnings: r.warnings,
  };
}

/**
 * mesh_intersections: where a surface intersects itself, or (`otherPath`) where two surfaces interpenetrate
 * or touch (meshio++ >= 18.0.0, exact triangle-triangle tests). Read-only; the same core as the Mesh-analysis
 * panel's "Find intersections". Entity ids are capped by `idLimit` (the totals are not).
 */
export async function meshIntersections(args: {
  path: string;
  otherPath?: string;
  maxPairs?: number;
  idLimit?: number;
  includeSegments?: boolean;
}, execution: PlotExecution = {}): Promise<object> {
  const { model } = await loadMesh(args.path, undefined, undefined, undefined, undefined, undefined, execution.signal);
  const other = args.otherPath ? (await loadMesh(args.otherPath, undefined, undefined, undefined, undefined, undefined, execution.signal)).model : undefined;
  const r = await findIntersectionsReport(model, { other, maxPairs: args.maxPairs, segments: args.includeSegments ?? false });
  const limit = Math.max(0, args.idLimit ?? 100);
  const cut = (c: { Elements: number[]; Conditions: number[]; Geometries: number[]; total: number }) => ({
    Elements: c.Elements.slice(0, limit), Conditions: c.Conditions.slice(0, limit), Geometries: c.Geometries.slice(0, limit), total: c.total,
  });
  return {
    path: args.path,
    ...(args.otherPath ? { otherPath: args.otherPath } : {}),
    mode: r.mode, clean: r.clean, numPairs: r.numPairs, numTrianglePairs: r.numTrianglePairs, numCoplanar: r.numCoplanar,
    numSegments: r.numSegments, truncated: r.truncated, warnings: r.warnings,
    cells: cut(r.cells), ...(r.otherCells ? { otherCells: cut(r.otherCells) } : {}),
    ...(args.includeSegments && r.segments ? { segments: r.segments } : {}),
  };
}

/**
 * mesh_check_tetrahedra: inverted, degenerate and overlapping tetrahedra (meshio++ >= 19.0.0). Read-only; the
 * same core as the Mesh-analysis panel's "Check tetrahedra".
 */
export async function meshCheckTetrahedra(args: { path: string; zeroVolumeFactor?: number }, execution: PlotExecution = {}): Promise<object> {
  const { model } = await loadMesh(args.path, undefined, undefined, undefined, undefined, undefined, execution.signal);
  const r = await checkTetrahedraReport(model, { zeroVolumeFactor: args.zeroVolumeFactor });
  return { path: args.path, ...r };
}

/**
 * mesh_mass_properties: volume, mass, centre of mass and inertia tensor, total and per SubModelPart
 * (meshio++ >= 21.0.0). Read-only; the same core as the Mesh-analysis panel's "Mass properties".
 */
export async function meshMassProperties(
  args: { path: string; density?: number; densityField?: string; part?: string; perPart?: boolean; thickness?: number; about?: "centroid" | "origin" },
  execution: PlotExecution = {}
): Promise<object> {
  const { model } = await loadMesh(args.path, undefined, undefined, undefined, undefined, undefined, execution.signal);
  return { path: args.path, ...(await massPropertiesReport(model, args)) };
}

/**
 * mesh_geodesic_path: the shortest path along the surface between two nodes (meshio++ >= 21.0.0). Read-only.
 */
export async function meshGeodesicPath(
  args: { path: string; from: number; to: number; method?: "dijkstra" | "heat_trace"; variable?: string },
  execution: PlotExecution = {}
): Promise<object> {
  const { model } = await loadMesh(args.path, undefined, undefined, undefined, undefined, undefined, execution.signal);
  return { path: args.path, ...(await geodesicPath(model, args)) };
}

/** mesh_critical_points: piecewise-linear minima, maxima and saddles of a Nodal field. Read-only. */
export async function meshCriticalPoints(
  args: {
    path: string; variable: string; component?: number; limit?: number;
    hotSpots?: { distance?: number; drop?: number; limit?: number; refinedPaths?: string[]; matchDistance?: number; tolerance?: number };
  },
  execution: PlotExecution = {}
): Promise<object> {
  const { model } = await loadMesh(args.path, undefined, undefined, undefined, undefined, undefined, execution.signal);
  if (args.hotSpots) {
    const { refinedPaths = [], matchDistance, tolerance, ...grouping } = args.hotSpots;
    const finer: MdpaModel[] = [];
    for (const file of refinedPaths) finer.push((await loadMesh(file, undefined, undefined, undefined, undefined, undefined, execution.signal)).model);
    const params = { variable: args.variable, component: args.component, ...grouping };
    return { path: args.path, ...hotSpotsAcross(model, finer, params, { matchDistance, tolerance }) };
  }
  const r = criticalPoints(model, args);
  const limit = args.limit ?? 200;
  return { path: args.path, ...r, points: r.points.slice(0, limit), truncated: r.points.length > limit };
}

/**
 * mesh_contact_pairs: slave node to master facet pairing between two SubModelParts (meshio++ >= 20.1.0 contactPairs).
 * Read-only; with `outputPath` (.json or .csv) the pairs are also written, uncapped.
 */
export async function meshContactPairs(args: {
  path: string;
  slavePart: string;
  masterPart: string;
  tolerance?: number;
  requireComplete?: boolean;
  limit?: number;
  outputPath?: string;
}, execution: PlotExecution = {}): Promise<object> {
  const { model } = await loadMesh(args.path, undefined, undefined, undefined, undefined, undefined, execution.signal);
  const r = await contactPairsReport(model, args);
  let written: string | undefined;
  if (args.outputPath) {
    const ext = path.extname(args.outputPath).toLowerCase();
    if (ext === ".csv") {
      const rows = ["slaveNode,masterKind,masterEntity,masterFacet,masterSubfacet,gap,closestX,closestY,closestZ,normalX,normalY,normalZ"];
      for (const p of r.pairs) rows.push([p.slaveNode, p.masterKind, p.masterEntity, p.masterFacet, p.masterSubfacet, p.gap, ...p.closestPoint, ...p.normal].join(","));
      await fs.promises.writeFile(args.outputPath, rows.join("\n") + "\n", "utf8");
    } else if (ext === ".json") {
      await fs.promises.writeFile(args.outputPath, JSON.stringify(r, null, 2) + "\n", "utf8");
    } else {
      throw new Error("outputPath must end in .json or .csv.");
    }
    written = args.outputPath;
  }
  const limit = args.limit ?? 200;
  return { path: args.path, ...r, pairs: r.pairs.slice(0, limit), pairsReturned: Math.min(limit, r.pairs.length), ...(written ? { outputPath: written } : {}) };
}

/**
 * mesh_free_motions (roadmap item 150): the rigid motions each connected body
 * still has under the given supports, and optionally a mesh carrying one
 * displacement field per motion for the mode animation. Nothing is solved.
 */
export async function meshFreeMotions(args: {
  path: string;
  supports: Support[];
  outputPath?: string;
  provenance?: ProvenanceMode;
  verify?: boolean;
}, execution: PlotExecution = {}): Promise<object> {
  const loaded = await loadMesh(args.path, undefined, undefined, undefined, undefined, undefined, execution.signal);
  const r = freeMotions(loaded.model, args.supports);
  let written: string | undefined;
  const warnings: string[] = [];
  if (args.outputPath && r.fields.length > 0) {
    const names = new Set(r.fields.map((f) => f.variable));
    const model = { ...loaded.model, fields: [...loaded.model.fields.filter((f) => !names.has(f.variable)), ...r.fields] };
    ({ path: written } = await writeModelReported(model, args.outputPath, loaded.sourceText, undefined, warnings, { sourceFile: args.path, ops: [], provenance: args.provenance, verify: args.verify }));
  }
  let field = 0;
  return {
    path: args.path,
    bodies: r.bodies.map((b) => ({ nodes: b.nodes, motions: b.motions.map((m) => ({ ...m, field: r.fields[field++].variable })) })),
    unread: r.unread,
    note: "These are the motions the supports allow, not a solved result. A mechanism inside a body is not detected.",
    ...(written ? { outputPath: written } : {}),
    ...(warnings.length ? { warnings } : {}),
  };
}

/**
 * mesh_flow_scorecard (roadmap item 160): evaluate flow mesh resolution against
 * practical CFD limits (wall cell size, cells across thinnest part, first-layer
 * height, neighbour growth, near-field, wake, and y+ wall-area bands).
 */
export async function meshFlowScorecard(args: {
  path: string;
  bodyPart?: string;
  flowDirection?: number[];
  yPlusVariable?: string;
  limits?: Partial<FlowScorecardLimits>;
}, execution: PlotExecution = {}): Promise<object> {
  const loaded = await loadMesh(args.path, undefined, undefined, undefined, undefined, undefined, execution.signal);
  const flowDirection =
    args.flowDirection && args.flowDirection.length === 3
      ? ([args.flowDirection[0], args.flowDirection[1], args.flowDirection[2]] as [number, number, number])
      : undefined;
  const r = computeFlowMeshScorecard(loaded.model, {
    bodyPart: args.bodyPart,
    flowDirection,
    yPlusVariable: args.yPlusVariable,
    limits: args.limits,
  });
  return { path: path.resolve(args.path), ...r };
}

/**
 * mesh_fit_primitives (roadmap item 31): segment a SURFACE mesh into smooth
 * patches (unless it already carries SEGMENT_PATCH) and report, per patch, the
 * plane/sphere/cylinder/cone/torus it matches, its parameters and the fit
 * residual — "these four patches are cylinders of radius 5". With `outputPath`
 * the mesh is written carrying the integer FIT_PRIMITIVE field.
 */
export async function meshFitPrimitives(args: {
  path: string;
  featureAngle?: number;
  method?: "angle" | "primitive";
  tolerance?: number;
  relative?: boolean;
  minInlierFraction?: number;
  types?: ("plane" | "sphere" | "cylinder" | "cone" | "torus")[];
  usedPoints?: "auto" | "all" | "3sigma" | "2sigma" | "1sigma";
  criterion?: "least_squares" | "minimum_zone" | "min_circumscribed" | "max_inscribed";
  outputPath?: string;
  provenance?: ProvenanceMode;
  verify?: boolean;
}, execution: PlotExecution = {}): Promise<object> {
  const loaded = await loadMesh(args.path, undefined, undefined, undefined, undefined, undefined, execution.signal);
  let model = loaded.model;
  let segmented: { numPatches: number; labelled: number; details: string } | undefined;
  if (!model.fields.some((f) => f.variable === SEGMENT_VARIABLE)) {
    const seg = await segmentModel(model, { featureAngle: args.featureAngle, method: args.method });
    model = seg.model;
    segmented = { numPatches: seg.numPatches, labelled: seg.labelled, details: seg.details };
  }
  const r = await fitPrimitivesReport(model, {
    tolerance: args.tolerance,
    relative: args.relative,
    minInlierFraction: args.minInlierFraction,
    types: args.types,
    usedPoints: args.usedPoints,
    criterion: args.criterion,
    writeField: args.outputPath !== undefined,
  });
  const out: Record<string, unknown> = { path: args.path, ...(segmented ? { segmented } : {}), counts: r.counts, patches: r.patches, message: r.message };
  if (args.outputPath && r.patches.length > 0) {
    const warnings: string[] = [];
    const written = await writeModelReported(r.model, args.outputPath, loaded.sourceText, undefined, warnings, { sourceFile: args.path, ops: [{ op: "fitPrimitives" }], provenance: args.provenance, verify: args.verify });
    out.outputPath = written.path;
    out.report = written.report;
    out.warnings = warnings;
  }
  return out;
}

/**
 * mesh_measure (meshio++ >= 20.0.0): elements fitted from regions, seeds or
 * patches (or constructed / literal), then dimensions and GD&T tolerances, by a
 * JSON spec. Read-only; the report is the kernel's own.
 */
export async function meshMeasure(args: { path: string; spec?: object | string; specPath?: string }, execution: PlotExecution = {}): Promise<object> {
  let spec = args.spec;
  if (spec === undefined && args.specPath) spec = fs.readFileSync(path.resolve(args.specPath), "utf8");
  if (spec === undefined) throw new Error("Give spec (an object or its JSON text) or specPath (a JSON file).");
  const { model } = await loadMesh(args.path, undefined, undefined, undefined, undefined, undefined, execution.signal);
  const r = await measureReport(model, spec);
  return { path: args.path, numFail: r.numFail, report: r.report, warnings: r.warnings };
}

/** mesh_symmetry_plane (meshio++ >= 20.0.0): the plane a scan is most nearly symmetric about. */
export async function meshSymmetryPlane(args: { path: string; seedOrigin?: number[]; seedNormal?: number[]; tolerance?: number; minShare?: number; maxSamples?: number; maxIterations?: number }, execution: PlotExecution = {}): Promise<object> {
  const { model } = await loadMesh(args.path, undefined, undefined, undefined, undefined, undefined, execution.signal);
  const { path: _p, ...options } = args;
  void _p;
  return { path: args.path, ...(await symmetryPlaneReport(model, options)) };
}

/** mesh_fit_cad_iterate (meshio++ >= 20.0.0): a solid fitted to a scan in rounds towards a target; optionally written as a mesh. */
export async function meshFitCadIterate(args: { path: string; options?: Record<string, unknown>; outputPath?: string; provenance?: ProvenanceMode; verify?: boolean }, execution: PlotExecution = {}): Promise<object> {
  const loaded = await loadMesh(args.path, undefined, undefined, undefined, undefined, undefined, execution.signal);
  const r = await fitCadIterateModel(loaded.model, args.options ?? {});
  const out: Record<string, unknown> = { path: args.path, summary: r.summary, targetMet: r.targetMet, stopReason: r.stopReason, rounds: r.rounds };
  if (args.outputPath) {
    const warnings: string[] = [];
    const written = await writeModelReported(r.model, args.outputPath, loaded.sourceText, undefined, warnings, { sourceFile: args.path, ops: [{ op: "fitCadIterate" }], provenance: args.provenance, verify: args.verify });
    out.outputPath = written.path;
    out.report = written.report;
    out.warnings = warnings;
  }
  return out;
}

/** mesh_adapt (roadmap item 67): adapt a mesh to a Nodal result field and write the adapted mesh + optional CAD-Preview size map. */
export async function meshAdapt(
  args: {
    path: string;
    outputPath: string;
    variable: string;
    mode?: "error" | "hessian";
    hMin: number;
    hMax: number;
    targetElements?: number;
    sizeMapPath?: string;
    provenance?: ProvenanceMode;
    verify?: boolean;
  },
  execution: PlotExecution = {}
): Promise<object> {
  const { adaptToResultRecipe } = await import("../parser/adaptRecipe");
  const crypto = await import("node:crypto");
  const absIn = path.resolve(args.path);
  const sourceResultHash = crypto.createHash("sha256").update(fs.readFileSync(absIn)).digest("hex");
  const loaded = await loadMesh(absIn, undefined, undefined, undefined, undefined, undefined, execution.signal);
  const ruleEval = evaluatedRules(loaded.model, absIn);
  const r = await adaptToResultRecipe(loaded.model, {
    variable: args.variable,
    mode: args.mode,
    hMin: args.hMin,
    hMax: args.hMax,
    targetElements: args.targetElements,
    rules: ruleEval.rules,
    sourceResultHash,
  });
  const warnings: string[] = [...ruleEval.warnings];
  const written = await writeModelReported(
    r.model,
    args.outputPath,
    loaded.sourceText,
    undefined,
    warnings,
    {
      sourceFile: args.path,
      ops: [{ op: "adapt", parameters: { variable: args.variable, mode: args.mode ?? "error", hMin: args.hMin, hMax: args.hMax } }],
      provenance: args.provenance,
      verify: args.verify,
    }
  );
  let sizeMapPath: string | undefined;
  if (args.sizeMapPath) {
    sizeMapPath = path.resolve(args.sizeMapPath);
    fs.mkdirSync(path.dirname(sizeMapPath), { recursive: true });
    fs.writeFileSync(sizeMapPath, JSON.stringify(r.sizeMap, null, 2), "utf8");
  }
  return {
    path: args.path,
    outputPath: written.path,
    ...(sizeMapPath ? { sizeMapPath } : {}),
    sourceResultHash,
    metricBounds: r.metricBounds,
    elementCounts: r.elementCounts,
    subModelParts: r.subModelParts,
    ruleChanges: r.ruleChanges,
    emptyRules: r.emptyRules,
    summary: r.summary,
    report: written.report,
    warnings,
  };
}

/**
 * mesh_compare: how two meshes differ, structurally and per field, matched by
 * ENTITY ID (see meshCompare.ts for why this is native rather than meshio++'s
 * `diff`). With `variable` it also compares that one field — by id, or, for two
 * different discretizations of the same domain, by spatial point sampling — and
 * with `outputPath` it writes mesh A carrying the `<base>_DIFF`/`_ABS`/`_REL`
 * fields (the difference mesh), exactly what mesh_transform's `compareField`
 * op would produce.
 */
export async function meshCompare(args: {
  pathA: string;
  pathB: string;
  hausdorff?: boolean;
  faceSamples?: number;
  atol?: number;
  rtol?: number;
  variable?: string;
  kind?: "Nodal" | "Elemental" | "Conditional";
  sourceVariable?: string;
  correspondence?: "id" | "spatial";
  output?: string;
  outputPath?: string;
  provenance?: string;
  verify?: boolean;
}, execution: PlotExecution = {}): Promise<object> {
  const a = await loadMesh(args.pathA, undefined, undefined, undefined, undefined, undefined, execution.signal);
  const b = await loadMesh(args.pathB, undefined, undefined, undefined, undefined, undefined, execution.signal);
  const comparison = compareMeshes(a.model, b.model, { atol: args.atol, rtol: args.rtol });
  const out: Record<string, unknown> = { pathA: args.pathA, pathB: args.pathB, comparison };
  if (args.hausdorff) out.hausdorff = await hausdorff(a.model, b.model, args.faceSamples);
  if (args.outputPath && !args.variable) throw new Error("outputPath needs a `variable` to write difference fields for.");
  if (args.variable) {
    const r = await compareFieldModel(a.model, b.model, {
      variable: args.variable,
      kind: args.kind ?? "Nodal",
      sourceVariable: args.sourceVariable,
      correspondence: args.correspondence,
      output: args.output,
      atol: args.atol,
      rtol: args.rtol,
    });
    out.fieldComparison = r.comparison ?? null;
    out.uncovered = r.uncovered;
    out.written = r.written;
    if (r.message) out.message = r.message;
    if (args.outputPath && r.written.length > 0) {
      const warnings: string[] = [];
      const written = await writeModelReported(r.model, args.outputPath, a.sourceText, undefined, warnings, { sourceFile: args.pathA, ops: [{ op: "compareField" }], provenance: args.provenance, verify: args.verify });
      out.outputPath = written.path;
      out.report = written.report;
      out.warnings = warnings;
    }
  }
  return out;
}

/**
 * mesh_size: nodal size (Kratos NODAL_H = min distance to a node sharing an
 * element) + element size (mean edge length), with the element-size
 * box-whisker statistics and the IQR-outlier small/large element ids.
 */
export async function meshSize(args: {
  path: string;
  outlierLimit?: number;
}, execution: PlotExecution = {}): Promise<object> {
  const { model } = await loadMesh(args.path, undefined, undefined, undefined, undefined, undefined, execution.signal);
  const limit = args.outlierLimit ?? 50;
  const r = computeMeshSize(model);
  const nodalValues = Array.from(r.nodalH.values);
  const elementValues = Array.from(r.elementSize.values);
  const summarize = (vals: number[], stats: typeof r.elementStats) => ({
    count: stats.count,
    min: stats.min,
    q1: stats.q1,
    median: stats.median,
    q3: stats.q3,
    max: stats.max,
    mean: stats.mean,
    std: stats.std,
    whiskerLo: stats.whiskerLo,
    whiskerHi: stats.whiskerHi,
  });
  return {
    elementCount: r.elementCount,
    analyzedCount: r.analyzedCount,
    elementTypes: r.elementTypes,
    nodalSize: summarize(nodalValues, r.nodalStats),
    elementSize: summarize(elementValues, r.elementStats),
    smallElementIds: r.smallElementIds.slice(0, limit),
    smallElementTotal: r.smallElementIds.length,
    bigElementIds: r.bigElementIds.slice(0, limit),
    bigElementTotal: r.bigElementIds.length,
  };
}

/** Serializes MMG runs: remesh.ts's progress listener is module-level. */
let mmgChain: Promise<unknown> = Promise.resolve();

function withMmgLock<T>(fn: () => Promise<T>): Promise<T> {
  const run = mmgChain.then(fn, fn);
  mmgChain = run.catch(() => undefined);
  return run;
}

/** What `writeModelReported` needs beyond the write itself; every field is optional. */
interface WriteInfo {
  /** The mesh (or recipe target) this model came from, for the report's source line. */
  sourceFile?: string;
  /** Applied operations, in order. */
  ops?: import("../parser/exportReport").ReportOperation[];
  /** `auto` (default) embeds where the format has a header slot, `sidecar` also writes the report beside the file, `none` records nothing. */
  provenance?: string;
  /** Re-read the written file and grade every claim in the report against it. */
  verify?: boolean;
  /**
   * The write is an in-place save onto `sourceFile` (`mesh_transform` without
   * `outputPath`, `mesh_convert` onto its own input). Only then may an OpenFOAM
   * case be rewritten, and only through the ownership plan (former roadmap item 13, delivered 2026-10-19).
   */
  inPlace?: boolean;
  /** Numeric time directory index the model was read at (OpenFOAM in-place saves). */
  timeStep?: number;
  /**
   * The `.step` export's fit controls (meshio.ts's writeStepModel): `false`
   * skips fitting and writes the faceted solid; an object rides upstream's
   * FitCadOptions verbatim (unknown keys are refused by the kernel itself);
   * undefined takes the kernel's own defaults. Every other format ignores it.
   * Deliberately NOT the upstream type: `stepPath` is the extension's own
   * MEMFS scratch path and is always forced, so callers never set it.
   */
  fitCad?: StepFitOptions | false;
}

/**
 * The fit controls `mesh_convert` accepts for a `.step` output, in plain-JSON
 * MCP-arg form. Same keys and meanings as upstream's FitCadOptions minus
 * `stepPath`, which the write always sets itself (the harvest reads that
 * exact path back, so a caller-supplied one would strand the solid in MEMFS).
 */
export interface StepFitOptions {
  /** The largest distance a face may lie from the skin; <= 0 is automatic. */
  tolerance?: number;
  /** Try the exact intersection of two analytic surfaces first (default true). */
  exactEdges?: boolean;
  /** The accepted primitive types that become analytic faces (default: all five). */
  types?: Array<"plane" | "sphere" | "cylinder" | "cone" | "torus">;
  /** The re-meshed solid's chordal deflection; <= 0 takes tolerance / 4. */
  meshDeflection?: number;
  /** Rounds of demoting failed faces before every patch is faceted (default 8). */
  maxDemotionRounds?: number;
  /** Try a freeform B-spline face where no primitive fits (default true). */
  freeform?: boolean;
  /** The freeform B-spline's highest degree, 3 to 8 (default 3). */
  freeformDegree?: number;
  /** The most grid points per direction a freeform fit samples (default 64). */
  freeformMaxControl?: number;
  /** Split a freeform patch that folds over every flattening (default true). */
  freeformSplit?: boolean;
  /** Try fillets, blends, chamfers and vertex blends (default true). */
  fillets?: boolean;
  /** Try thread faces, tapered and of varying pitch included (default true). */
  threads?: boolean;
  /**
   * Measure the fitted solid against the skin it was fitted from (meshio++
   * 17.11.0). ON by default here: the export then states the measured
   * deviation and whether the solid is closed. `false` switches the
   * measurement off.
   */
  faceDeviation?: boolean;
  /** meshio++ 17.13.0: how patches no primitive explains are treated (default "legacy", every output as before). */
  freeformMode?: "legacy" | "adaptive" | "network" | "auto";
  /** Refine the patches before fitting (meshio++ 17.11.0) — the first thing to try on a rough or organic skin. */
  refineSegmentation?: boolean;
  /** With `refineSegmentation`: the refinement tolerance as a fraction of the bounding-box diagonal (kernel default 1e-3). */
  refineTolerance?: number;
  freeformParameterization?: "auto" | "projection" | "lscm" | "harmonic";
  /** A patch network's continuity at an extraordinary vertex (default "g1x"). */
  extraordinaryVertex?: "g0" | "g1" | "g1x" | "g1xx";
  localRefine?: "knots" | "thb";
  freeformG1ToleranceDeg?: number;
  freeformMaxControlPoints?: number;
  layoutTargetPatchSize?: number;
  layoutMaxValenceDeviation?: number;
  resegmentRounds?: number;
  layoutSnapToFeatures?: boolean;
  validateBySurfaceSampling?: boolean;
}

function provenanceModeOf(v: string | undefined): ProvenanceMode {
  if (v === undefined) return "auto";
  if ((PROVENANCE_MODES as readonly string[]).includes(v)) return v as ProvenanceMode;
  throw new Error(`provenance must be one of ${PROVENANCE_MODES.join(", ")} (got "${v}").`);
}

/** `writeModelReported` for an OpenFOAM case written back onto itself. */
async function writeOpenFoamInPlace(
  model: MdpaModel,
  abs: string,
  warnings: string[],
  mode: ProvenanceMode,
  info: WriteInfo
): Promise<{ path: string; report: ExportReport }> {
  const plan = await planOpenFoamInPlaceSave({ markerPath: abs, model, timeStep: info.timeStep });
  if (!plan.ok) throw new Error(describeInPlaceRefusals(plan.refusals));
  await applyInPlacePlan(abs, plan);
  invalidateCache(abs);
  for (const d of plan.diagnostics) warnings.push(d.message);
  const sourceName = path.basename(abs);
  const built = buildExportReport({
    model,
    ext: ".foam",
    targetFile: sourceName,
    companions: plan.writes.map((w) => w.name),
    sourceFile: sourceName,
    sourceFormat: ".foam",
    ops: info.ops,
    warnings: [...warnings],
    kernelVersion: meshioPackageVersion(),
  });
  const done = finalizeReport(built, mode, false, true);
  if (done.sidecar) fs.writeFileSync(path.join(path.dirname(abs), done.sidecar.name), done.sidecar.text);
  return { path: abs, report: done.report };
}

/**
 * The write every mesh-writing tool shares, returning the export report next to
 * the path. Mirrors the extension's `writeModelFile` (src/meshExport.ts) through
 * the same `buildExportReport`/`finalizeReport`, so the two describe one export
 * identically. Exported for the viewer batch command, which runs the same
 * load/apply/write pipeline as `mesh_batch_transform`.
 */
export async function writeModelReported(
  model: MdpaModel,
  outPath: string,
  sourceText: string | undefined,
  format?: string,
  /**
   * Collects the writer's advisory messages (today: verbatim `.mdpa`
   * Constraints copied onto renumbered nodes) so the tool can report them
   * instead of writing a quietly-degraded file and saying nothing.
   */
  warningsOut?: string[],
  info: WriteInfo = {}
): Promise<{ path: string; report: ExportReport }> {
  // The report carries every advisory too, so it needs a list even when the
  // caller did not ask for one.
  const warnings = warningsOut ?? [];
  const mode = provenanceModeOf(info.provenance);
  const abs = path.resolve(outPath);
  const ext = meshExtname(abs);
  // An OpenFOAM case is a directory: a write landing in the case the model was
  // read from is either the approved in-place save or a refusal, never the
  // ordinary six-file rewrite (which would silently strand `system/`, time
  // directories, `faceZones` …).
  if (info.sourceFile && wouldOverwriteOpenFoamCase(info.sourceFile, abs)) {
    if (!info.inPlace || path.resolve(info.sourceFile) !== abs) {
      throw new Error(refuseWriteIntoSourceCase(info.sourceFile, abs) as string);
    }
    return writeOpenFoamInPlace(model, abs, warnings, mode, info);
  }
  if (!isExportableExtension(ext) && !format) {
    throw new Error(
      `Cannot write "${ext}" — exportable formats: ${EXPORTABLE_EXTENSIONS.join(", ")}`
    );
  }
  // DOLFIN/TetGen/EnSight throw part-way through the write if the mesh has
  // no representable cells; refuse with the actual reason before that
  // happens (same check the extension host runs — exportEligibility.ts).
  const eligibility = exportEligibility(model, ext);
  if (eligibility && !eligibility.ok) {
    throw new Error(eligibility.reason as string);
  }
  for (const w of eligibility?.warnings ?? []) warnings?.push(w);
  const elmer = ext === ".elmer" || format === "elmer";
  const caseDir = elmer ? abs : path.dirname(abs);
  if (elmer) await assertFreshElmerDestination(caseDir);
  const outputStem = elmer ? path.basename(abs, ext === ".elmer" ? ext : "") : undefined;
  const sourceName = info.sourceFile ? path.basename(info.sourceFile) : undefined;
  const sourceFormat = info.sourceFile ? meshExtname(info.sourceFile) : undefined;
  const { data, companions, provenance } = await writeMeshFileAsync(model, ext, {
    sourceText: ext === ".mdpa" ? sourceText : undefined,
    name: outputStem ?? path.basename(abs, ext),
    format,
    fitCad: info.fitCad,
    onWarning: (m) => warnings.push(m),
    provenance: provenanceRequest(mode, {
      sourceFile: sourceName,
      sourceFormat,
      ops: info.ops,
      tool: "Kratos MDPA Preview MCP server",
      kernelVersion: meshioPackageVersion(),
    }),
  });
  // Uint8Array (the binary meshio++ formats) is written raw; a string as utf8.
  fs.mkdirSync(caseDir, { recursive: true });
  const markerPath = elmer ? path.join(caseDir, `${outputStem || path.basename(caseDir)}.elmer`) : abs;
  fs.writeFileSync(markerPath, data);
  // XDMF references its companion .h5 by name — the main file is useless alone;
  // an OpenFOAM `.foam` marker is 0 bytes and its companions ARE the mesh. Both
  // give a companion a relative path, whose folders may not exist yet.
  for (const c of companions) {
    const dest = path.join(caseDir, c.name);
    fs.mkdirSync(path.dirname(dest), { recursive: true });
    fs.writeFileSync(dest, c.data);
  }
  invalidateCache(abs);
  const built = buildExportReport({
    model,
    ext,
    format,
    targetFile: path.basename(markerPath),
    companions: companions.map((c) => c.name),
    sourceFile: sourceName,
    sourceFormat,
    ops: info.ops,
    warnings: [...warnings],
    kernelVersion: meshioPackageVersion(),
  });
  const done = finalizeReport(built, mode, provenance?.embedded === true, !isNativeExportExtension(ext) || !!format);
  let report = done.report;
  if (done.sidecar) fs.writeFileSync(path.join(path.dirname(markerPath), done.sidecar.name), done.sidecar.text);
  if (info.verify) {
    try {
      const reread = await parseMeshFile(markerPath, undefined, format ? { meshioFormat: format } : undefined);
      report = verifyReport(report, observeExport(model, reread));
    } catch (e) {
      report = { ...report, unexpected: [`the written file could not be re-read: ${e instanceof Error ? e.message : String(e)}`] };
    }
  }
  return { path: markerPath, report };
}

/**
 * Runs op records one at a time against the ROLLING model, not the mesh as
 * originally opened — this is what lets a later remesh `expr` step see a field
 * an EARLIER step in the same sequence just computed (e.g. sdfDistance's own
 * "d"). Shared by `mesh_transform` and `mesh_batch_transform`, and exported for
 * the viewer batch command, which runs the same rolling-model loop.
 */
export async function applyRecipeToModel(
  start: MdpaModel,
  raw: unknown[],
  signal?: AbortSignal,
  /** Per-request progress (step index, step count, line): the MCP `notifications/progress` hook. */
  report?: (done: number, total: number, line: string) => void
): Promise<{ model: MdpaModel; operations: { op: string; label: string }[]; outcomes: { op: string; label: string; noop: boolean; message?: string; details?: Record<string, unknown> }[] }> {
  let model = start;
  const outcomes: { op: string; label: string; noop: boolean; message?: string; details?: Record<string, unknown> }[] = [];
  const operations: { op: string; label: string }[] = [];
  for (let i = 0; i < raw.length; i++) {
    if (signal?.aborted) throw new Error("cancelled");
    report?.(i, raw.length, `Step ${i + 1}/${raw.length}`);
    const entry = raw[i];
    const rec = opRecordFromMessage((entry ?? {}) as Record<string, unknown>, model);
    if (!rec) {
      const opName = (entry as { op?: unknown } | null)?.op;
      throw new Error(
        `ops[${i}]: invalid or unknown operation ${JSON.stringify(opName)}. ` +
          `Known ops: ${Object.keys(OP_LABELS).join(", ")}`
      );
    }
    const out = isAsyncOp(rec.op)
      ? await withMmgLock(() =>
          applyOpAsync(model, rec, {
            signal,
            onProgress: (m) => {
              progressSink?.(m);
              report?.(i, raw.length, m);
            },
          })
        )
      : await applyOpAsync(model, rec);
    outcomes.push({ op: rec.op, label: OP_LABELS[rec.op], noop: out.noop === true, message: out.message, ...(out.details ? { details: out.details } : {}) });
    operations.push({ ...rec, label: OP_LABELS[rec.op] });
    model = out.model;
  }
  return { model, outcomes, operations };
}

export async function meshTransform(args: {
  path: string;
  ops?: unknown[];
  recipePath?: string;
  outputPath?: string;
  provenance?: string;
  verify?: boolean;
}, execution: PlotExecution = {}): Promise<object> {
  const src = await loadMesh(args.path, undefined, undefined, undefined, undefined, undefined, execution.signal);
  const warnings: string[] = [];
  let raw = args.ops;
  if (args.recipePath) {
    if (raw?.length) throw new Error("Provide either `ops` or `recipePath`, not both.");
    const parsed = parseOpsJson(fs.readFileSync(args.recipePath, "utf8"));
    warnings.push(...parsed.warnings);
    raw = parsed.operations;
  }
  if (!raw || raw.length === 0) {
    throw new Error("No operations: provide `ops` (array of op records) or `recipePath`.");
  }
  const applied = await applyRecipeToModel(src.model, raw, execution.signal, execution.progress);
  // Rule-defined SubModelParts (roadmap item 66): the recipe's topology ops
  // carry parts structurally; the rules re-derive them exactly, and the
  // corrected membership is what gets written. The rules travel to the output
  // sidecar so the chain stays alive across files.
  const destPath = args.outputPath ?? args.path;
  const ruleLoaded = loadRuleParts(args.path);
  let model = applied.model;
  let ruleChanges: RuleChange[] = [];
  let ruleEmpty: { path: string; reason: string }[] = [];
  if (ruleLoaded.rules.length > 0) {
    const needsQuality = ruleLoaded.rules.some((r) => r.seed.kind === "quality");
    const persisted = applyRulesAndPersist(
      model,
      ruleLoaded.rules,
      destPath,
      needsQuality ? computeMeshQuality(model) : undefined
    );
    model = persisted.model;
    ruleChanges = persisted.changes;
    ruleEmpty = persisted.empty;
  }
  const outcomes = applied.outcomes;
  const { path: written, report } = await writeModelReported(
    model,
    args.outputPath ?? args.path,
    src.sourceText,
    undefined,
    warnings,
    {
      sourceFile: args.path,
      ops: applied.operations,
      provenance: args.provenance,
      verify: args.verify,
      inPlace: true,
    }
  );
  return {
    outputPath: written,
    report,
    outcomes,
    warnings: [...warnings, ...ruleLoaded.warnings],
    ...(ruleLoaded.rules.length > 0
      ? {
          ruleParts: {
            evaluated: ruleLoaded.rules.length,
            ...(ruleChanges.length > 0 ? { changes: ruleChanges.map(describeRuleChange) } : {}),
            ...(ruleEmpty.length > 0 ? { empty: ruleEmpty } : {}),
          },
        }
      : {}),
    diagnostics: diagnosticsBlock(model),
    nodeCount: { before: src.model.nodeCount, after: model.nodeCount },
    elementCount: { before: countByKind(src.model, "Elements"), after: countByKind(model, "Elements") },
    bounds: model.bounds,
  };
}

/**
 * Applies one recipe to many meshes (former roadmap item 5, delivered 2026-10-09). Explicit and sequential:
 * one file is loaded, transformed, written and released before the next, so a
 * long series never holds more than one model. The plan is refused as a whole
 * when any output would overwrite an input or another output; a per-file
 * failure is recorded and never stops the rest; `<outputDir>/kkss-batch.json`
 * records every file so `resume` skips those already done.
 */
/** size:mtime of a file, or undefined when it cannot be statted. Shared with the viewer batch command. */
export function stampOfPath(fsPath: string): string | undefined {
  try {
    const st = fs.statSync(fsPath);
    return `${st.size}:${st.mtimeMs}`;
  } catch {
    return undefined;
  }
}

/** Persists the batch manifest atomically (tmp + rename). Shared with the viewer batch command. */
export function saveBatchManifestAtomic(manifestPath: string, manifest: BatchManifest): void {
  const tmp = `${manifestPath}.${process.pid}.${randomUUID()}.tmp`;
  fs.writeFileSync(tmp, serializeBatchManifest(manifest), { flag: "wx" });
  fs.renameSync(tmp, manifestPath);
}

export async function meshBatchTransform(args: {
  paths?: string[];
  seriesOf?: string;
  ops?: unknown[];
  recipePath?: string;
  /** Name of a recipe preset from `.kratos/recipes` (alternative to `ops`/`recipePath`). */
  recipePreset?: string;
  /** Extra directories searched for presets (absolute, or relative to the working directory). */
  recipePresetDirs?: string[];
  recipeName?: string;
  outputDir: string;
  naming?: string;
  outputExt?: string;
  overwrite?: boolean;
  resume?: boolean;
  dryRun?: boolean;
  provenance?: string;
}, execution: PlotExecution = {}): Promise<object> {
  const warnings: string[] = [];
  let raw = args.ops;
  let recipeText: string;
  let preset: RecipePreset | undefined;
  const sources = [raw?.length ? "ops" : "", args.recipePath ? "recipePath" : "", args.recipePreset ? "recipePreset" : ""].filter(
    Boolean
  );
  if (sources.length > 1) {
    throw new Error(`Provide only one of \`ops\`, \`recipePath\`, \`recipePreset\` (got ${sources.join(", ")}).`);
  }
  if (args.recipePreset) {
    const found = discoverRecipePresets([process.cwd()], [...DEFAULT_RECIPE_PRESET_PATHS, ...(args.recipePresetDirs ?? [])]);
    for (const p of found.problems) warnings.push(`${p.file}: ${p.message}`);
    preset = findRecipePreset(found.presets, args.recipePreset);
    if (!preset) {
      const known = found.presets.map((p) => p.name).join(", ");
      throw new Error(
        `Unknown recipe preset "${args.recipePreset}". Known presets: ${known || "(none)"}. ` +
          `Presets live in ${DEFAULT_RECIPE_PRESET_PATHS.join(", ")} under the working directory (or \`recipePresetDirs\`).`
      );
    }
    raw = preset.ops;
    recipeText = JSON.stringify(preset.ops);
  } else if (args.recipePath) {
    if (raw?.length) throw new Error("Provide either `ops` or `recipePath`, not both.");
    recipeText = fs.readFileSync(args.recipePath, "utf8");
    const parsed = parseOpsJson(recipeText);
    warnings.push(...parsed.warnings);
    raw = parsed.operations;
  } else {
    recipeText = JSON.stringify(raw ?? []);
  }
  if (!raw || raw.length === 0) {
    throw new Error("No operations: provide `ops` (array of op records) or `recipePath`.");
  }
  if (!!args.paths?.length === !!args.seriesOf) {
    throw new Error("Provide exactly one of `paths` (explicit files) or `seriesOf` (a series file or folder).");
  }
  let inputs: string[];
  if (args.seriesOf) {
    const abs = path.resolve(args.seriesOf);
    const files = fs.statSync(abs).isDirectory() ? await seriesFilesInDir(abs, execution.signal) : await discoverSeriesFiles(abs, execution.signal);
    if (files.length === 0) throw new Error(`No filename series found at ${abs}.`);
    inputs = files.map((f) => f.fsPath);
  } else {
    inputs = args.paths!.map((p) => path.resolve(p));
  }
  const recipeName =
    args.recipeName ?? (args.recipePath ? path.basename(args.recipePath).replace(/\.ops\.json$|\.json$/i, "") : preset?.name ?? "batch");
  const outputDir = path.resolve(args.outputDir);
  const manifestPath = path.join(outputDir, BATCH_MANIFEST_NAME);
  const hash = recipeHash(recipeText);
  let resume: BatchManifest | undefined;
  if (args.resume && fs.existsSync(manifestPath)) {
    const parsed = parseBatchManifest(fs.readFileSync(manifestPath, "utf8"));
    warnings.push(...parsed.warnings);
    resume = parsed.manifest;
  }
  const planned = planBatch({
    inputs,
    outputDir,
    recipeName,
    naming: args.naming ?? preset?.naming,
    outputExt: args.outputExt ?? preset?.outputExt,
    overwrite: args.overwrite ?? preset?.overwrite ?? false,
    // A resumed run legitimately meets its own earlier outputs.
    exists: (p) => !resume && fs.existsSync(p),
  });
  if (planned.problems.length > 0) {
    throw new Error(`Batch refused, nothing written:\n- ${planned.problems.join("\n- ")}`);
  }
  if (args.dryRun) {
    return {
      dryRun: true,
      recipeName,
      ...(preset ? { recipePreset: preset.name, recipePresetFile: preset.file } : {}),
      outputDir,
      manifestPath,
      plan: planned.entries,
      warnings: [...warnings, ...planned.warnings],
    };
  }
  fs.mkdirSync(outputDir, { recursive: true });
  const result = await runBatch(
    planned.entries,
    {
      stampOf: stampOfPath,
      save: (m) => saveBatchManifestAtomic(manifestPath, m),
      process: async (entry, signal) => {
        const src = await loadMesh(entry.input, undefined, undefined, undefined, undefined, undefined, signal);
        const applied = await applyRecipeToModel(src.model, raw!, signal);
        // Rule-defined parts (roadmap item 66), same as mesh_transform: the
        // corrected membership is what gets written, and the rules travel to
        // the output sidecar.
        const ruleLoaded = loadRuleParts(entry.input);
        let model = applied.model;
        if (ruleLoaded.rules.length > 0) {
          const needsQuality = ruleLoaded.rules.some((r) => r.seed.kind === "quality");
          model = applyRulesAndPersist(
            model,
            ruleLoaded.rules,
            entry.output,
            needsQuality ? computeMeshQuality(model) : undefined
          ).model;
        }
        const w: string[] = [...ruleLoaded.warnings];
        const { report } = await writeModelReported(model, entry.output, src.sourceText, undefined, w, {
          sourceFile: entry.input,
          ops: applied.operations,
          provenance: args.provenance,
        });
        const lossy = report.warnings?.length ?? w.length;
        return { report, message: `${applied.outcomes.length} op(s) applied${lossy ? `, ${lossy} writer warning(s)` : ""}` };
      },
    },
    {
      recipeName,
      recipeHash: hash,
      resume,
      signal: execution.signal,
      onProgress: (d, t, e) => {
        const line = `Batch ${d}/${t}: ${path.basename(e.input)} ${e.status}`;
        progressSink?.(line);
        execution.progress?.(d, t, line);
      },
    }
  );
  return {
    recipeName,
    ...(preset ? { recipePreset: preset.name, recipePresetFile: preset.file } : {}),
    outputDir,
    manifestPath,
    done: result.done,
    failed: result.failed,
    skipped: result.skipped,
    cancelled: result.cancelled,
    resumeNote: result.resumeNote,
    entries: result.manifest.entries,
    warnings,
  };
}

export async function meshConvert(args: {
  path: string;
  outputPath: string;
  inputFormat?: string;
  outputFormat?: string;
  /** Selects a step of a multi-step input file (Exodus, MED, GiD postprocess, CGNS/Tecplot, XDMF, OpenFOAM time directories). */
  timeStep?: number;
  /** Selects one piece of a .pvtu/.pvtp input instead of merging every piece (0-based). */
  piece?: number;
  /** Drop ghost/duplicate cells at partition seams (.pvtu/.pvtp; defaults to true for them). */
  dropGhosts?: boolean;
  /** Selects one region of a multi-region OpenFOAM input case (.foam) instead of merging every region. */
  region?: string;
  /** Read only these point/cell data arrays (meshio++ formats; upstream names, case-sensitive). */
  fields?: string[];
  /** STEP/IGES read controls (triangulation deflection, shape healing). */
  cadRead?: MeshioCadReadOptions;
  /** The `.step` target's fit controls (see StepFitOptions); `false` writes the faceted solid only. Other targets ignore it. */
  fitCad?: StepFitOptions | false;
  /**
   * Medit targets only (`.mesh`/`.meshb`): also write the Nodal fields as the
   * `<stem>.sol` companion (MMG's metric/level-set route). Other targets refuse it.
   */
  meditSol?: boolean;
  provenance?: string;
  verify?: boolean;
}, execution: PlotExecution = {}): Promise<object> {
  const src = await loadMesh(
    args.path,
    args.inputFormat,
    args.timeStep,
    args.piece,
    args.dropGhosts,
    args.region,
    execution.signal,
    args.fields,
    args.cadRead
  );
  const warnings: string[] = [];
  const { path: written, report } = await writeModelReported(
    src.model,
    args.outputPath,
    src.sourceText,
    args.outputFormat,
    warnings,
    { sourceFile: args.path, provenance: args.provenance, verify: args.verify, inPlace: true, timeStep: args.timeStep, fitCad: args.fitCad }
  );
  const targetExt = meshExtname(written);
  let solPath: string | undefined;
  if (args.meditSol !== undefined && args.meditSol !== false) {
    if (targetExt !== ".mesh" && targetExt !== ".meshb") {
      throw new Error(`meditSol writes a Medit companion file and needs a .mesh or .meshb output, got "${targetExt}".`);
    }
    const { text, names, skipped } = writeMeditSol(src.model.fields, src.model.is3D ? 3 : 2);
    solPath = path.join(path.dirname(written), `${path.basename(written, targetExt)}.sol`);
    fs.writeFileSync(solPath, text, "latin1");
    for (const s of skipped) warnings.push(`${path.basename(solPath)}: ${s}.`);
    warnings.push(`${path.basename(solPath)}: wrote ${names.length} Nodal field(s) (${names.join(", ")}) as SolAtVertices.`);
  }
  return {
    outputPath: written,
    ...(solPath ? { solPath } : {}),
    report,
    sourceFormat: src.ext,
    targetFormat: meshExtname(written),
    nodeCount: src.model.nodeCount,
    elementCount: countByKind(src.model, "Elements"),
    conditionCount: countByKind(src.model, "Conditions"),
    warnings,
    diagnostics: diagnosticsBlock(src.model),
  };
}

export async function meshExtractSubModelPart(args: {
  path: string;
  submodelpart: string;
  outputPath: string;
  provenance?: string;
  verify?: boolean;
}, execution: PlotExecution = {}): Promise<object> {
  const src = await loadMesh(args.path, undefined, undefined, undefined, undefined, undefined, execution.signal);
  const extracted = extractSubModelPart(src.model, args.submodelpart);
  if (!extracted) {
    throw new Error(
      `SubModelPart "${args.submodelpart}" not found. Available: ` +
        subModelPartPaths(src.model.subModelParts).join(", ")
    );
  }
  const warnings: string[] = [];
  const { path: written, report } = await writeModelReported(extracted, args.outputPath, undefined, undefined, warnings, {
    sourceFile: args.path,
    provenance: args.provenance,
    verify: args.verify,
  });
  return {
    outputPath: written,
    report,
    submodelpart: args.submodelpart,
    nodeCount: extracted.nodeCount,
    blocks: extracted.blocks.map(blockSummary),
    warnings,
    diagnostics: diagnosticsBlock(extracted),
  };
}

const KIND_OF_ENTITY: Record<string, EntityKind> = {
  Element: "Elements",
  Condition: "Conditions",
  Geometry: "Geometries",
};

export async function meshExtractSkin(args: {
  path: string;
  outputPath: string;
  provenance?: string;
  verify?: boolean;
}, execution: PlotExecution = {}): Promise<object> {
  const src = await loadMesh(args.path, undefined, undefined, undefined, undefined, undefined, execution.signal);
  const { model: skin, faces } = extractSkinModel(src.model);
  if (faces === 0) {
    throw new Error("No boundary faces found — the mesh has no volume or surface cells to skin.");
  }
  const warnings: string[] = [];
  const { path: written, report } = await writeModelReported(skin, args.outputPath, undefined, undefined, warnings, {
    sourceFile: args.path,
    provenance: args.provenance,
    verify: args.verify,
  });
  return {
    outputPath: written,
    report,
    faces,
    nodeCount: skin.nodeCount,
    blocks: skin.blocks.map(blockSummary),
    warnings,
    diagnostics: diagnosticsBlock(skin),
  };
}

/**
 * mesh_derive: a NEW mesh computed from the opened one — a slice, an isosurface
 * or a threshold region — written to `outputPath`. Not an edit (nothing is
 * undoable and nothing is written back to the input), so it lives beside
 * mesh_extract_skin rather than in mesh_transform. Same core as the UI's
 * Export slice / Export isosurface / Export region: `deriveMesh`.
 */
export async function meshDerive(args: {
  /** Optional only for kind "grid", which is made from nothing. */
  path?: string;
  provenance?: string;
  verify?: boolean;
  kind:
    | "featureEdges"
    | "slice"
    | "isosurface"
    | "threshold"
    | "decimate"
    | "decimateVolume"
    | "tessellate"
    | "grid"
    | "voxelize"
    | "sdfVolume"
    | "streamlines"
    | "igaRefine"
    | "igaSample"
    | "generate"
    | "octreeMesh"
    | "octree"
    | "cadSurface"
    | "extrude"
    | "revolve"
    | "mirror"
    | "boundaryLayer"
    | "tetrahedralize"
    | "errorSize"
    | "checkConformity"
    | "findInterface"
    | "splitInterface"
    | "regionAdjacency"
    | "adapt"
    | "flowQuantities"
    | "tensorInvariants"
    | "discretizeLevelset"
    | "meshDomain"
    | "metricFromHessian"
    | "findIntersections"
    | "tetToPoly"
    | "convexHull"
    | "delaunay2d"
    | "delaunay3d"
    | "reconstructSurface"
    | "estimateNormals"
    | "parameterize"
    | "cutLevelSet"
    | "cutQuadrature"
    | "sections"
    | "silhouette"
    | "fitCurves"
    | "clip"
    | "thicken"
    | "hollow"
    | "exaggerate"
    | "colorize"
    | "profileSolid"
    | "pathlines"
    | "particleSeed";
  outputPath: string;
  outputFormat?: string;
  /** Read this step of a multi-step file instead of the first (the frame every kind works on). */
  timeStep?: number;
  seedPoints?: number[][];
  seedLine?: { from: number[]; to: number[]; count: number };
  seedPlane?: { origin: number[]; u: number[]; v: number[]; nu: number; nv: number };
  seedPart?: string;
  seedPartFaces?: { path: string; count: number; seed?: number };
  /** streamlines: about this many seeds spread over the whole mesh. */
  seedMesh?: number;
  /** streamlines: follow the principal stress of the tensor `variable`. */
  stress?: StressLineFamily;
  part?: string;
  count?: number;
  radius?: number;
  radiusField?: string;
  seed?: number;
  minDistanceFactor?: number;
  maxAttempts?: number;
  substepsPerFrame?: number;
  direction?: "forward" | "backward" | "both";
  maxSteps?: number;
  maxLength?: number;
  stepFraction?: number;
  minSpeed?: number;
  maxSeeds?: number;
  origin?: number[];
  normal?: number[];
  /** slice: a cylinder, sphere or box instead of a plane; `part` takes a round SubModelPart's own shape. */
  cutShape?: { kind?: "cylinder" | "sphere" | "box"; origin?: number[]; axis?: number[]; center?: number[]; radius?: number; halfExtents?: number[]; part?: string; offset?: number };
  cutSide?: CutMode;
  /** slice: cut only these SubModelParts (paths, subtree included) instead of the whole mesh. */
  parts?: string[];
  variable?: string;
  values?: number[];
  component?: number | "mag";
  fieldKind?: "Nodal" | "Elemental" | "Conditional";
  range?: number[];
  normalizedRange?: number[];
  referenceRange?: number[] | "frame";
  rule?: "all" | "any";
  output?: "region" | "skin";
  ratio?: number;
  targetFaces?: number;
  maxError?: number;
  placement?: "optimal" | "midpoint" | "endpoint";
  preserveBoundary?: boolean;
  preserveFeatures?: boolean;
  featureAngle?: number;
  feature?: boolean;
  boundary?: boolean;
  nonManifold?: boolean;
  inconsistent?: boolean;
  frozenPart?: string;
  chain?: boolean;
  minLength?: number;
  maxDeviation?: number;
  coverage?: number;
  maxFaces?: number;
  /** tessellate: divisions per axis / recursive splits (0-5, default 2). */
  levels?: number;
  dims?: number[];
  spacing?: number[];
  resolution?: number[];
  cellSize?: number;
  bounds?: number[];
  padding?: number;
  paddingRelative?: number;
  fill?: "all" | "surface" | "inside";
  sign?: "pseudonormal" | "winding-number" | "unsigned";
  attachOccupancy?: boolean;
  /** voxelize: the plane of a planar surface, auto (default) | xy | xz | yz. */
  plane?: "auto" | "xy" | "xz" | "yz";
  structure?: "voxel" | "octree";
  location?: "corner" | "center";
  band?: number;
  rootResolution?: number;
  maxDepth?: number;
  /** IGA refinement (kind igaRefine): subdivisions and degree elevation per knot span/direction. */
  subdivisions?: number | number[];
  elevate?: number | number[];
  /** IGA sampling (kind igaSample): cells per knot span and direction; 0 is automatic. */
  sampleSubdivisions?: number;
  /** B-rep trimming: points per knot span a trimming curve is sampled at (2..4096). */
  trimSamples?: number;
  /** B-rep: sample the edges that have a 3-D curve. */
  edges?: boolean;
  /** B-rep: keep only the cells inside the trimming loops. */
  trim?: boolean;
  /** generate: which procedural mesh, and its arguments by name (see GENERATORS in kernelMeshes.ts). */
  shape?: string;
  params?: Record<string, unknown>;
  /** octreeMesh: tie the hexahedral leaves' hanging nodes with LinearMasterSlaveConstraints (true, or the variables). */
  hangingConstraints?: boolean | string[];
  /** octreeMesh: upstream's OctreeMeshOptions verbatim (the kernel validates keys and ranges). */
  options?: Record<string, unknown>;
  /** octree (17.8.0): the root lattice, level range and balance rule. */
  rootCells?: number[];
  minLevel?: number;
  maxLevel?: number;
  balance?: string;
  /** cadSurface (17.13.0): the target edge length and the optional controls. */
  targetSize?: number;
  maxChordalDeviation?: number;
  minPointsPerEdge?: number;
  tolerance?: number;
  recordFaceIds?: boolean;
  strict?: boolean;
  /** cadSurface (17.19.0–17.21.0): angle bound, order, size controls and the rest; `backgroundPath` names a mesh file read as the size field. */
  cadOptions?: CadSurfaceOptionsInput;
}, execution: PlotExecution = {}): Promise<object> {
  if (!args.path && !DERIVE_STANDALONE_KINDS.includes(args.kind)) throw new Error(`kind "${args.kind}" needs a \`path\`.`);
  const src = args.path
    ? await loadMesh(args.path, undefined, args.timeStep, undefined, undefined, undefined, execution.signal)
    : { model: parseMdpa("") };
  const pair = (v: number[] | undefined, what: string): [number, number] => {
    if (!v || v.length !== 2) throw new Error(`${what} must be [lo, hi].`);
    return [v[0], v[1]];
  };
  const triple = (v: number[] | undefined, what: string): [number, number, number] => {
    if (!v || v.length !== 3) throw new Error(`${what} must be [x, y, z].`);
    return [v[0], v[1], v[2]];
  };
  let spec: DeriveSpec;
  if (args.kind !== "slice" && (args.cutShape || args.cutSide)) throw new Error("`cutShape` and `cutSide` belong to kind \"slice\".");
  if (args.kind === "slice" && args.cutShape) {
    if (args.origin || args.normal || args.chain) throw new Error("Give a `cutShape` or a plane (`origin` and `normal`), not both.");
    const c = args.cutShape;
    let shape: CutShape;
    if (c.part) {
      const round = roundFaceOfPart(src.model, c.part);
      const offset = c.offset ?? round.edge / 2;
      shape = { ...round.shape, radius: round.shape.radius + (round.hole ? offset : -offset) };
    } else if (c.kind === "cylinder") shape = { kind: "cylinder", origin: triple(c.origin, "cutShape.origin"), axis: triple(c.axis, "cutShape.axis"), radius: c.radius ?? 0 };
    else if (c.kind === "sphere") shape = { kind: "sphere", center: triple(c.center, "cutShape.center"), radius: c.radius ?? 0 };
    else if (c.kind === "box") shape = { kind: "box", center: triple(c.center, "cutShape.center"), halfExtents: triple(c.halfExtents, "cutShape.halfExtents") };
    else throw new Error("`cutShape` needs a `kind` (cylinder, sphere or box) or a round `part`.");
    spec = { kind: "slice", shape, mode: args.cutSide, ...(args.parts && args.parts.length > 0 ? { parts: args.parts } : {}) };
  } else if (args.kind === "slice") {
    if (args.cutSide) throw new Error("`cutSide` needs a `cutShape`.");
    spec = { kind: "slice", origin: triple(args.origin, "origin"), normal: triple(args.normal, "normal"), ...(args.chain ? { chain: true, minLength: args.minLength } : {}), ...(args.parts && args.parts.length > 0 ? { parts: args.parts } : {}) };
  } else if (args.kind === "isosurface") {
    if (!args.variable) throw new Error("An isosurface needs a `variable`.");
    spec = { kind: "isosurface", variable: args.variable, values: args.values ?? [], component: args.component };
  } else if (args.kind === "threshold") {
    if (!args.variable) throw new Error("A threshold needs a `variable`.");
    spec = {
      kind: "threshold",
      variable: args.variable,
      fieldKind: args.fieldKind ?? "Nodal",
      component: args.component,
      range: args.range ? pair(args.range, "range") : undefined,
      normalized: args.normalizedRange
        ? {
            range: pair(args.normalizedRange, "normalizedRange"),
            reference: args.referenceRange === "frame" ? "frame" : pair(args.referenceRange as number[] | undefined, "referenceRange"),
          }
        : undefined,
      rule: args.rule,
      output: args.output,
    };
  } else if (args.kind === "decimateVolume") {
    spec = {
      kind: "decimateVolume",
      ratio: args.ratio,
      targetFaces: args.targetFaces,
      maxError: args.maxError,
      placement: args.placement,
      preserveBoundary: args.preserveBoundary,
      preserveFeatures: args.preserveFeatures,
      featureAngle: args.featureAngle,
      frozenPart: args.frozenPart,
    };
  } else if (args.kind === "decimate") {
    spec = {
      kind: "decimate",
      ratio: args.ratio,
      targetFaces: args.targetFaces,
      maxError: args.maxError,
      placement: args.placement,
      preserveBoundary: args.preserveBoundary,
      preserveFeatures: args.preserveFeatures,
      featureAngle: args.featureAngle,
      frozenPart: args.frozenPart,
      maxDeviation: args.maxDeviation,
      coverage: args.coverage,
      maxFaces: args.maxFaces,
    };
  } else if (args.kind === "tessellate") {
    spec = { kind: "tessellate", levels: args.levels };
  } else if (args.kind === "grid") {
    spec = {
      kind: "grid",
      dims: (args.dims ?? []) as [number, number, number],
      origin: args.origin as [number, number, number] | undefined,
      spacing: args.spacing as [number, number, number] | undefined,
    };
  } else if (args.kind === "voxelize" || args.kind === "sdfVolume") {
    const lattice = {
      resolution: args.resolution as [number, number, number] | undefined,
      cellSize: args.cellSize,
      bounds: args.bounds,
      padding: args.padding,
      paddingRelative: args.paddingRelative,
      sign: args.sign,
    };
    spec =
      args.kind === "voxelize"
        ? { kind: "voxelize", ...lattice, fill: args.fill, attachOccupancy: args.attachOccupancy, plane: args.plane }
        : { kind: "sdfVolume", ...lattice, structure: args.structure, location: args.location, band: args.band, rootResolution: args.rootResolution, maxDepth: args.maxDepth };
  } else if (args.kind === "streamlines" || args.kind === "pathlines") {
    if (!args.variable) throw new Error(`${args.kind === "pathlines" ? "Pathlines" : "Streamlines"} need a \`variable\` (${args.stress ? "a stress tensor field" : "a Nodal vector field"}).`);
    const given = [args.seedPoints, args.seedLine, args.seedPlane, args.seedPart, args.seedPartFaces, args.seedMesh].filter((x) => x !== undefined).length;
    if (given !== 1) throw new Error("Give exactly one of seedPoints, seedLine, seedPlane, seedPart, seedPartFaces and seedMesh.");
    const seeds: StreamSeeds = args.seedPoints
      ? { kind: "points", points: args.seedPoints.map((p) => triple(p, "every seed point")) }
      : args.seedLine
        ? { kind: "line", from: triple(args.seedLine.from, "seedLine.from"), to: triple(args.seedLine.to, "seedLine.to"), count: args.seedLine.count }
        : args.seedPlane
          ? { kind: "plane", origin: triple(args.seedPlane.origin, "seedPlane.origin"), u: triple(args.seedPlane.u, "seedPlane.u"), v: triple(args.seedPlane.v, "seedPlane.v"), nu: args.seedPlane.nu, nv: args.seedPlane.nv }
          : args.seedPartFaces
            ? { kind: "partFaces", path: args.seedPartFaces.path, count: args.seedPartFaces.count, seed: args.seedPartFaces.seed }
            : args.seedMesh !== undefined
              ? { kind: "mesh", count: args.seedMesh }
              : { kind: "part", path: args.seedPart! };
    if (args.kind === "pathlines") {
      if (args.stress) throw new Error('`stress` needs kind "streamlines": stress lines are drawn in one frame.');
      if (!args.path) throw new Error('kind "pathlines" needs a `path`.');
      let lastPct = -1;
      const result = await traceParticlesFromPath(
        path.resolve(args.path),
        {
          mode: "pathline",
          variable: args.variable,
          seeds,
          substepsPerFrame: args.substepsPerFrame,
          maxSeeds: args.maxSeeds,
        },
        {
          signal: execution.signal,
          onProgress: (done, total) => {
            const pct = total > 0 ? Math.floor((100 * done) / total) : 100;
            if (pct >= lastPct + 10 || done >= total) {
              lastPct = pct;
              execution.progress?.(done, total, `Pathlines ${done}/${total}`);
            }
          },
        }
      );
      const modelOut = pathlinesToModel(result);
      const warnings: string[] = [];
      const r = await writeModelReported(modelOut, args.outputPath, undefined, args.outputFormat, warnings, {
        sourceFile: args.path,
        ops: [{ op: "derive:pathlines", parameters: { variable: args.variable, substepsPerFrame: args.substepsPerFrame } }],
        provenance: args.provenance,
        verify: args.verify,
      });
      return {
        kind: "pathlines",
        outputPath: r.path,
        lines: result.lines.length,
        seeds: result.seeds.length,
        cancelled: result.cancelled,
        usedMovingMesh: result.usedMovingMesh,
        times: result.times,
        warnings,
        report: r.report,
      };
    }
    spec = {
      kind: "streamlines",
      variable: args.variable,
      stress: args.stress,
      seeds,
      direction: args.direction,
      maxSteps: args.maxSteps,
      maxLength: args.maxLength,
      stepFraction: args.stepFraction,
      minSpeed: args.minSpeed,
      maxSeeds: args.maxSeeds,
      frame: args.path ? `${path.basename(args.path)}${args.timeStep !== undefined ? `, step ${args.timeStep}` : ""}` : undefined,
    };
  } else if (args.kind === "generate") {
    if (!args.shape) throw new Error(`generate needs a \`shape\` (${GENERATOR_SHAPES.join(", ")}).`);
    if (!(GENERATOR_SHAPES as string[]).includes(args.shape)) throw new Error(`shape must be one of ${GENERATOR_SHAPES.join(", ")}.`);
    spec = { kind: "generate", shape: args.shape as GeneratorShape, params: args.params };
  } else if (KERNEL_OP_KINDS.includes(args.kind as KernelOpKind)) {
    spec = { kind: args.kind as KernelOpKind, options: args.options };
  } else if (args.kind === "flowQuantities") {
    const opts = (args.options ?? {}) as Record<string, unknown>;
    spec = {
      kind: "flowQuantities",
      quantities: (opts.quantities ?? []) as never,
      velocityField: typeof opts.velocityField === "string" ? opts.velocityField : undefined,
      pressureField: typeof opts.pressureField === "string" ? opts.pressureField : undefined,
      refPressure: typeof opts.refPressure === "number" ? opts.refPressure : undefined,
      density: typeof opts.density === "number" ? opts.density : undefined,
      refSpeed: typeof opts.refSpeed === "number" ? opts.refSpeed : undefined,
      viscosity: typeof opts.viscosity === "number" ? opts.viscosity : undefined,
      wallPart: typeof opts.wallPart === "string" ? opts.wallPart : undefined,
      wallFunctionActive: typeof opts.wallFunctionActive === "boolean" ? opts.wallFunctionActive : undefined,
    };
  } else if (args.kind === "tensorInvariants") {
    const opts = (args.options ?? {}) as Record<string, unknown>;
    const variable = typeof args.variable === "string" ? args.variable : typeof opts.variable === "string" ? opts.variable : "";
    if (!variable) throw new Error('tensorInvariants needs a `variable` (name of the tensor field).');
    spec = {
      kind: "tensorInvariants",
      variable,
      fieldKind: (args.fieldKind ?? opts.fieldKind) as "Nodal" | "Elemental" | "Conditional" | undefined,
      invariants: Array.isArray(opts.invariants) ? (opts.invariants as TensorInvariant[]) : undefined,
      layout: opts.layout as TensorLayout | undefined,
      shear: opts.shear as TensorShear | undefined,
      cylindrical: opts.cylindrical as CylindricalFrame | undefined,
      rupture: opts.rupture as { strain: string; alpha: number; beta?: number } | undefined,
      concrete: opts.concrete as { yieldStrength?: number; cohesion?: number; frictionAngle?: number } | undefined,
      prefix: typeof opts.prefix === "string" ? opts.prefix : undefined,
    };
  } else if (args.kind === "particleSeed") {
    if (!args.part) throw new Error('particleSeed needs a `part` (the volume SubModelPart to fill).');
    if (args.count === undefined) throw new Error("particleSeed needs a `count` (target sphere count).");
    spec = {
      kind: "particleSeed",
      part: args.part,
      count: args.count,
      ...(args.radius !== undefined ? { radius: args.radius } : {}),
      ...(args.radiusField ? { radiusField: args.radiusField } : {}),
      ...(args.seed !== undefined ? { seed: args.seed } : {}),
      ...(args.minDistanceFactor !== undefined ? { minDistanceFactor: args.minDistanceFactor } : {}),
      ...(args.maxAttempts !== undefined ? { maxAttempts: args.maxAttempts } : {}),
    };
  } else if (args.kind === "octreeMesh") {
    spec = { kind: "octreeMesh", options: args.options, hangingConstraints: args.hangingConstraints };
  } else if (args.kind === "octree") {
    spec = {
      kind: "octree",
      rootCells: args.rootCells,
      minLevel: args.minLevel,
      maxLevel: args.maxLevel,
      bounds: args.bounds,
      padding: args.padding,
      paddingRelative: args.paddingRelative,
      balance: args.balance,
      fill: args.fill,
      sign: args.sign,
    };
  } else if (args.kind === "cadSurface") {
    if (args.targetSize === undefined) throw new Error("cadSurface needs a `targetSize` (the edge length to mesh to).");
    const { backgroundPath, metricBackgroundPath, ...cad } = cadSurfaceOptionsFrom(args.cadOptions);
    let backgroundModel: MdpaModel | undefined;
    if (backgroundPath) backgroundModel = (await loadMesh(backgroundPath, undefined, undefined, undefined, undefined, undefined, execution.signal)).model;
    let metricBackgroundModel: MdpaModel | undefined;
    if (metricBackgroundPath) metricBackgroundModel = (await loadMesh(metricBackgroundPath, undefined, undefined, undefined, undefined, undefined, execution.signal)).model;
    spec = {
      ...cad,
      // The flat arguments predate `cadOptions` and win when both name a control.
      ...Object.fromEntries(
        Object.entries({
          maxChordalDeviation: args.maxChordalDeviation,
          minPointsPerEdge: args.minPointsPerEdge,
          tolerance: args.tolerance,
          recordFaceIds: args.recordFaceIds,
          edges: args.edges,
          strict: args.strict,
        }).filter(([, v]) => v !== undefined)
      ),
      kind: "cadSurface",
      targetSize: args.targetSize,
      ...(backgroundModel ? { backgroundModel, backgroundLabel: path.basename(backgroundPath as string) } : {}),
      ...(metricBackgroundModel ? { metricBackgroundModel, metricBackgroundLabel: path.basename(metricBackgroundPath as string) } : {}),
    };
  } else if (args.kind === "igaRefine" || args.kind === "igaSample") {
    // Both run on the model's NURBS side channel (model.nurbs); a mesh
    // without one is refused inside deriveMesh with the formats that carry
    // one. The args mirror upstream's IgaOptions (+refine's subdivisions/
    // elevate); the kernel itself validates ranges.
    spec =
      args.kind === "igaRefine"
        ? {
            kind: "igaRefine",
            subdivisions: args.subdivisions,
            elevate: args.elevate,
            edges: args.edges,
            trim: args.trim,
          }
        : {
            kind: "igaSample",
            sampleSubdivisions: args.sampleSubdivisions,
            trimSamples: args.trimSamples,
            edges: args.edges,
            trim: args.trim,
          };
  } else {
    throw new Error(`kind must be one of ${DERIVE_KINDS.join(", ")}.`);
  }
  // A streamline trace reports per-seed progress as MCP log lines (throttled to
  // whole percents — a 1000-seed run must not emit 1000 lines); every other
  // kind ignores the callback.
  let lastPct = -1;
  // Every kind but a streamline trace runs in dist/derivedWorker.js when the
  // server installed it, so a client cancel terminates the thread; a trace keeps
  // its in-process per-seed progress and stops between seeds.
  const derived = await deriveMeshOffThread(src.model, spec, [], {
    signal: execution.signal,
    streamOpts: {
    signal: execution.signal,
    onProgress: (done, total) => {
      const pct = total > 0 ? Math.floor((100 * done) / total) : 100;
      if (pct >= lastPct + 10 || done >= total) {
        lastPct = pct;
        progressSink?.(`Streamlines ${done}/${total} seeds`);
        execution.progress?.(done, total, `Streamlines ${done}/${total} seeds`);
      }
    },
    },
  });
  const warnings: string[] = [];
  let written: string;
  let report: ExportReport | undefined;
  const deriveOps = [{ op: `derive:${spec.kind}`, parameters: recordedDeriveParameters(spec) }];
  if (meshExtname(path.resolve(args.outputPath)) === ".vti") {
    // The one container our unstructured writers cannot produce: a dense lattice, written straight from meshio++'s own mesh.
    if (!derived.raw || !derived.denseLattice) {
      throw new Error(".vti holds a dense regular lattice: use kind \"grid\", an sdfVolume with structure \"voxel\", or a voxelize with fill \"all\" — any partial lattice must be written as .vtu or another cell format.");
    }
    const abs = path.resolve(args.outputPath);
    const mode = provenanceModeOf(args.provenance);
    const sourceFile = args.path ? path.basename(args.path) : undefined;
    const sourceFormat = args.path ? meshExtname(args.path) : undefined;
    const raw = await writeRawMeshioBytes(derived.raw, ".vti", "vti", { stem: path.basename(abs, ".vti"), provenance: provenanceRequest(mode, { sourceFile, sourceFormat, ops: deriveOps, tool: "Kratos MDPA Preview MCP server", kernelVersion: meshioPackageVersion() }) });
    fs.mkdirSync(path.dirname(abs), { recursive: true });
    fs.writeFileSync(abs, raw.data);
    for (const c of raw.companions) {
      const dest = path.join(path.dirname(abs), c.name);
      fs.mkdirSync(path.dirname(dest), { recursive: true });
      fs.writeFileSync(dest, c.data);
    }
    invalidateCache(abs);
    written = abs;
    const done = finalizeReport(buildUnverifiedReport({ model: derived.model, ext: ".vti", format: "vti", targetFile: path.basename(abs), sourceFile, sourceFormat, ops: deriveOps, companions: raw.companions.map((c) => c.name), kernelVersion: meshioPackageVersion() }, "structured lattice writer; single-mesh fidelity measurements do not cover this path"), mode, raw.provenance?.embedded === true, true);
    report = done.report;
    if (args.verify) {
      try { report = verifyReport(report, observeExport(derived.model, await parseMeshFile(abs))); }
      catch (e) { report.warnings.push(`Verification could not re-read the output: ${e instanceof Error ? e.message : String(e)}`); }
    }
    if (done.sidecar) fs.writeFileSync(path.join(path.dirname(abs), done.sidecar.name), serializeReport(report));
  } else {
    // No sourceText: the result is new geometry or a restriction, so the input's
    // verbatim Properties/Table blocks do not apply.
    const r = await writeModelReported(derived.model, args.outputPath, undefined, args.outputFormat, warnings, {
      sourceFile: args.path,
      ops: deriveOps,
      provenance: args.provenance,
      verify: args.verify,
    });
    written = r.path;
    report = r.report;
  }
  return {
    outputPath: written,
    ...(report ? { report } : {}),
    kind: args.kind,
    summary: derived.summary,
    nodeCount: derived.model.nodeCount,
    blocks: derived.model.blocks.map(blockSummary),
    fields: derived.model.fields.map((f) => ({ kind: f.kind, variable: f.variable, components: f.components, count: f.ids.length })),
    ...(derived.streamlines ? { streamlines: derived.streamlines } : {}),
    ...(derived.cadSurface ? { cadSurface: derived.cadSurface } : {}),
    warnings,
    diagnostics: diagnosticsBlock(derived.model),
  };
}

/**
 * mesh_probe: a nodal field along a polyline — distance-versus-value rows, a gap
 * (null) wherever the path leaves the mesh or crosses a region the field was
 * never written, optionally across EVERY step of a time series.
 */
export async function meshProbe(args: {
  path: string;
  points?: number[][];
  /** Revolved-circle probe (roadmap item 30 tail); exactly one of points/circle. */
  circle?: RevolvedCircle;
  variable: string;
  location?: "Nodal" | "integrationPoint";
  samples?: number;
  allSteps?: boolean;
  outputPath?: string;
}, execution: PlotExecution = {}): Promise<object> {
  if (!!args.points === !!args.circle) throw new Error("mesh_probe needs exactly one of `points` (a polyline) or `circle` (a revolved probe circle).");
  if (args.circle && args.location === "integrationPoint") throw new Error("A circle probe reads a Nodal field; integrationPoint location needs a polyline `points` path.");
  const params = { points: (args.points ?? []) as [number, number, number][], samples: args.samples ?? 101, variable: args.variable };
  let written: string | undefined;
  const writeCsv = (csv: string): void => {
    if (!args.outputPath) return;
    const out = path.resolve(args.outputPath);
    if (path.extname(out).toLowerCase() !== ".csv") throw new Error(`Cannot write a probe as "${path.extname(out)}" — supported: .csv`);
    fs.writeFileSync(out, csv, "utf8");
    written = out;
  };
  const probeModel = async (m: MdpaModel) => {
    if (args.location === "integrationPoint") {
      return probeIntegrationPointsAlongPath(m, params);
    }
    const resolved = resolveDerivedTensorForProbe(m, args.variable);
    if (args.circle) return probeAroundAxis(resolved.model, { circle: args.circle, samples: args.samples ?? 360, variable: resolved.variable });
    return probeAlongPath(resolved.model, { ...params, variable: resolved.variable });
  };
  if (!args.allSteps) {
    const src = await loadMesh(args.path, undefined, undefined, undefined, undefined, undefined, execution.signal);
    const r = await probeModel(src.model);
    writeCsv(probeToCsv(r));
    return { path: path.resolve(args.path), ...r, outputPath: written };
  }
  const abs = path.resolve(args.path);
  if (!fs.existsSync(abs)) throw new Error(`File not found: ${abs}`);
  const { steps, source, files } = await discoverSeriesSteps(abs, execution.signal);
  // Enforce the 65,536-cell heatmap budget before reading any step file (roadmap item 148).
  const budget = checkProbeHeatmapBudget(params.samples, steps.length);
  if (!budget.ok) {
    throw new Error(budget.message!);
  }
  const results: { label: string; frameIndex: number; time: number | null; result?: Awaited<ReturnType<typeof probeAlongPath>>; error?: string }[] = [];
  // One model at a time, like the series scan; a long file series is read ahead by a few steps.
  await overSeries(files, steps, async (ahead) => {
    for (const step of ahead) {
      throwIfCancelled(execution.signal);
      const time = parsePhysicalTimeLabel(step.label);
      try {
        // A lone file is not a series; `parseMeshFile` does not read .mdpa, so it goes through loadMesh like every other tool.
        const model = source === "single" ? (await loadMesh(abs, undefined, undefined, undefined, undefined, undefined, execution.signal)).model : await step.load(execution.signal);
        results.push({ label: step.label, frameIndex: step.frameIndex, time, result: await probeModel(model) });
      } catch (err) {
        // A cancel is not a bad step: it must end the scan, not be recorded and skipped.
        throwIfCancelled(execution.signal);
        // A half-written file from a running solver is the normal case; one bad step must not lose the rest.
        results.push({ label: step.label, frameIndex: step.frameIndex, time, error: err instanceof Error ? err.message : String(err) });
      }
    }
  });
  const first = results.find((x) => x.result)?.result;
  if (first) {
    const angleCol = first.anglesDegrees ? ["angle_deg"] : [];
    // The step labels of a series that records its times in the file are those times.
    const timed = source === "inFile" && results.every((r) => r.label.trim() !== "" && Number.isFinite(Number(r.label)));
    const lines = [["step", ...(timed ? ["time"] : []), ...angleCol, "distance", "x", "y", "z", ...first.columns].join(",")];
    for (const r of results) {
      if (!r.result) continue;
      r.result.rows.forEach((row, rowIndex) => {
        lines.push([JSON.stringify(r.label), ...(timed ? [Number(r.label)] : []), ...(r.result!.anglesDegrees ? [r.result!.anglesDegrees[rowIndex]] : []), row.distance, ...row.position, ...row.values.map((v) => (v === null ? "" : v))].join(","));
      });
    }
    writeCsv(lines.join("\n") + "\n");
  }
  return { path: abs, source, totalSteps: steps.length, steps: results, outputPath: written };
}

export async function meshSectionResultant(args: {
  path: string;
  origin: number[];
  normal: number[];
  stressField?: string;
  sectionForceField?: string;
  sectionMomentField?: string;
  referencePoint?: number[];
  parts?: string[];
  timeStep?: number;
  outputPath?: string;
}, execution: PlotExecution = {}): Promise<object> {
  if (args.origin.length !== 3 || args.normal.length !== 3) {
    throw new Error("origin and normal must each be [x, y, z].");
  }
  if (args.referencePoint && args.referencePoint.length !== 3) {
    throw new Error("referencePoint must be [x, y, z].");
  }
  const src = await loadMesh(args.path, undefined, args.timeStep, undefined, undefined, undefined, execution.signal);
  const report = computeSectionResultant(src.model, {
    origin: args.origin as [number, number, number],
    normal: args.normal as [number, number, number],
    stressField: args.stressField,
    sectionForceField: args.sectionForceField,
    sectionMomentField: args.sectionMomentField,
    referencePoint: args.referencePoint as [number, number, number] | undefined,
    parts: args.parts,
  });
  let written: string | undefined;
  if (args.outputPath) {
    const out = path.resolve(args.outputPath);
    if (path.extname(out).toLowerCase() !== ".csv") {
      throw new Error(`Cannot write section resultant as "${path.extname(out)}" — supported: .csv`);
    }
    fs.writeFileSync(out, sectionResultantToCsv(report), "utf8");
    written = out;
  }
  return { path: path.resolve(args.path), ...report, outputPath: written };
}

export async function meshLinearizeStress(args: {
  path: string;
  points: number[][];
  variable: string;
  samples?: number;
  timeStep?: number;
  outputPath?: string;
}, execution: PlotExecution = {}): Promise<object> {
  if (args.points.length !== 2 || args.points[0].length !== 3 || args.points[1].length !== 3) {
    throw new Error("points must be exactly two [x, y, z] endpoints.");
  }
  const src = await loadMesh(args.path, undefined, args.timeStep, undefined, undefined, undefined, execution.signal);
  const report = await linearizeStressAlongPath(src.model, {
    points: [args.points[0] as [number, number, number], args.points[1] as [number, number, number]],
    variable: args.variable,
    samples: args.samples,
  });
  let written: string | undefined;
  if (args.outputPath) {
    const out = path.resolve(args.outputPath);
    if (path.extname(out).toLowerCase() !== ".csv") {
      throw new Error(`Cannot write stress linearisation as "${path.extname(out)}" — supported: .csv`);
    }
    fs.writeFileSync(out, stressLinearizationToCsv(report), "utf8");
    written = out;
  }
  return { meshPath: path.resolve(args.path), ...report, outputPath: written };
}

export async function meshCombine(args: {
  name?: string;
  terms?: Array<{ path: string; frame?: number; factor: number; label?: string }>;
  envelope?: {
    mode: EnvelopeMode;
    sources: Array<{ path: string; frame?: number; label?: string }>;
  };
  fields?: string[];
  outputPath: string;
}, execution: PlotExecution = {}): Promise<object> {
  if (!args.terms?.length && !args.envelope?.sources?.length) {
    throw new Error("Provide either terms (for a linear combination) or envelope (with sources).");
  }
  if (args.terms?.length && args.envelope?.sources?.length) {
    throw new Error("Provide either terms or envelope, not both.");
  }

  let outModel;
  let baseHash: string;
  let sources;
  let linearityWarnings: string[];
  let gaps: number;
  let summary: string;
  let writtenFieldNames: string[];
  let sourceFile: string;

  if (args.terms?.length) {
    const loadedTerms = await Promise.all(
      args.terms.map(async (term) => ({
        term,
        caseData: await loadCaseFromFile(term.path, { frame: term.frame, label: term.label, signal: execution.signal }),
      }))
    );
    const base = loadedTerms[0].caseData.model;
    sourceFile = loadedTerms[0].caseData.path;
    const res = combineLoadCases(base, loadedTerms, {
      name: args.name?.trim() || "combination",
      terms: args.terms,
      fields: args.fields,
    });
    outModel = { ...base, fields: res.fields };
    baseHash = res.baseHash;
    sources = res.sources;
    linearityWarnings = res.linearityWarnings;
    gaps = res.gaps;
    summary = res.summary;
    writtenFieldNames = res.fields.map((f) => `${f.kind}:${f.variable}`);
  } else {
    const env = args.envelope!;
    const loadedSources = await Promise.all(
      env.sources.map((src) => loadCaseFromFile(src.path, { frame: src.frame, label: src.label, signal: execution.signal }))
    );
    const base = loadedSources[0].model;
    sourceFile = loadedSources[0].path;
    const res = computeLoadEnvelope(base, loadedSources, {
      name: args.name?.trim() || `envelope_${env.mode}`,
      mode: env.mode,
      sources: env.sources,
      fields: args.fields,
    });
    const combinedFields = [...res.fields, ...res.governingFields];
    outModel = { ...base, fields: combinedFields };
    baseHash = res.baseHash;
    sources = res.sources;
    linearityWarnings = res.linearityWarnings;
    gaps = res.gaps;
    summary = res.summary;
    writtenFieldNames = combinedFields.map((f) => `${f.kind}:${f.variable}`);
  }

  const warnings: string[] = [...linearityWarnings];
  const { path: written, report } = await writeModelReported(
    outModel,
    args.outputPath,
    undefined,
    undefined,
    warnings,
    { sourceFile }
  );
  return {
    outputPath: written,
    baseHash,
    sources,
    fields: writtenFieldNames,
    gaps,
    linearityWarnings,
    warnings,
    summary,
    report,
  };
}

/**
 * mesh_split: one input mesh -> SEVERAL files. `by: "partition"` writes N
 * per-part meshes (optionally with ghost layers) for a distributed run;
 * `"component"`, `"type"` and `"field"` split into connected bodies, element
 * types or the distinct values of an elemental field. Every part keeps the
 * SOURCE's own ids, kinds, Properties, SubModelParts and fields (see
 * partitionExport.ts / splitComponents.ts), and a manifest is written beside
 * them and returned.
 */
export async function meshSplit(args: {
  path: string;
  by: "partition" | "component" | "type" | "field";
  outputDir: string;
  format?: string;
  outputFormat?: string;
  nparts?: number;
  method?: "sfc" | "kahip" | "auto";
  imbalance?: number;
  seed?: number;
  ghostLayers?: number;
  weights?: string;
  variable?: string;
  fragmentFraction?: number;
  provenance?: string;
  verify?: boolean;
}, execution: PlotExecution = {}): Promise<object> {
  const src = await loadMesh(args.path, undefined, undefined, undefined, undefined, undefined, execution.signal);
  const abs = path.resolve(args.path);
  const stem = meshStem(abs);
  const ext = (args.format ?? (isExportableExtension(meshExtname(abs)) ? meshExtname(abs) : ".vtu")).toLowerCase();
  if (!isExportableExtension(ext)) throw new Error(`Cannot write "${ext}" — exportable formats: ${EXPORTABLE_EXTENSIONS.join(", ")}`);
  const dir = path.resolve(args.outputDir);
  fs.mkdirSync(dir, { recursive: true });
  const warnings: string[] = [];
  const files: string[] = [];
  const reports: ExportReport[] = [];
  const write = async (m: MdpaModel, key: string): Promise<string> => {
    const out = path.join(dir, `${stem}_${key}${ext}`);
    const written = await writeModelReported(m, out, undefined, args.outputFormat, undefined, { sourceFile: abs, ops: [{ op: `split:${args.by}` }], provenance: args.provenance, verify: args.verify });
    reports.push(written.report);
    warnings.push(...written.report.warnings);
    return out;
  };

  if (args.by === "partition") {
    if (args.nparts === undefined) throw new Error("`nparts` is required for by: \"partition\".");
    const r = await partitionPartsOffThread(src.model, {
      nparts: args.nparts,
      method: args.method,
      imbalance: args.imbalance,
      seed: args.seed,
      ghostLayers: args.ghostLayers,
      weights: args.weights,
    }, [], { signal: execution.signal });
    for (const p of r.parts) files.push(await write(p.model, `part${p.partId}`));
    const manifest = partitionManifest(abs, r, files.map((f) => path.basename(f)), { reports });
    const manifestPath = path.join(dir, `${stem}.partitions.json`);
    fs.writeFileSync(manifestPath, JSON.stringify(manifest, null, 2), "utf8");
    return { by: "partition", manifestPath, ...(manifest as object), warnings: [...(r.warnings), ...warnings] };
  }

  const spec =
    args.by === "component"
      ? ({ by: "component", fragmentFraction: args.fragmentFraction } as const)
      : args.by === "type"
        ? ({ by: "type" } as const)
        : args.by === "field"
          ? (args.variable ? ({ by: "field", variable: args.variable } as const) : undefined)
          : undefined;
  if (!spec) throw new Error(args.by === "field" ? "`variable` is required for by: \"field\"." : `by must be one of partition, component, type, field.`);
  const r = splitModel(src.model, spec);
  const groups: object[] = [];
  for (const g of r.groups) {
    const f = await write(g.model, g.key);
    files.push(f);
    groups.push({ key: g.key, file: path.basename(f), elements: g.elements, conditions: g.conditions, nodes: g.nodes, ...(g.isolated !== undefined ? { isolated: g.isolated } : {}) });
  }
  const manifest = {
    source: abs,
    by: args.by,
    idsPreserved: true,
    groups,
    reports,
    unassignedConditions: r.unassignedConditions,
    looseNodes: r.looseNodes,
    warnings: [...r.warnings, ...warnings],
  };
  const manifestPath = path.join(dir, `${stem}.split.json`);
  fs.writeFileSync(manifestPath, JSON.stringify(manifest, null, 2), "utf8");
  return { manifestPath, ...manifest };
}

/** JSON mode returns rows inline, so it is bounded: an agent asking for a
 *  five-million-row mesh would otherwise flood its own context. */
const TABLE_JSON_DEFAULT = 100;
const TABLE_JSON_MAX = 10_000;

const TABLE_WRITE_EXTENSIONS = [".csv", ".xlsx"];

/**
 * The data table: every node/element/condition/geometry as a row of plain
 * values — coordinates or connectivity, plus every field defined there.
 *
 * The parity counterpart of the webview's Data table panel, and the only tool
 * that reports field VALUES: `mesh_info` reports field metadata alone, and
 * `mesh_find_entity` answers for one id. Both modes build the table through
 * the same `prepareTable` the panel uses.
 */
export async function meshExportTable(args: {
  path: string;
  kind: string;
  outputPath?: string;
  submodelpart?: string;
  membership?: boolean;
  nodeColumns?: boolean;
  limit?: number;
  offset?: number;
  inputFormat?: string;
  timeStep?: number;
}, execution: PlotExecution = {}): Promise<object> {
  if (!isTableKind(args.kind)) {
    throw new Error(`Unknown kind "${args.kind}" — expected one of ${TABLE_KINDS.join(", ")}.`);
  }
  const { model } = await loadMesh(args.path, args.inputFormat, args.timeStep, undefined, undefined, undefined, execution.signal);
  const opts = {
    membership: args.membership,
    submodelpart: args.submodelpart,
    nodeColumns: args.nodeColumns,
  };
  const view = prepareTable(
    model,
    args.kind,
    opts,
    args.membership ? buildMembershipIndex(model.subModelParts) : undefined
  );

  if (args.outputPath) {
    const abs = path.resolve(args.outputPath);
    const ext = path.extname(abs).toLowerCase();
    // Deliberately NOT writeModel: that is the mesh-writer path and knows only
    // mesh formats, so its error would name the wrong list of extensions.
    if (!TABLE_WRITE_EXTENSIONS.includes(ext)) {
      throw new Error(
        `Cannot write a table as "${ext}" — supported: ${TABLE_WRITE_EXTENSIONS.join(", ")}`
      );
    }
    let truncated = 0;
    if (ext === ".xlsx") {
      const result = writeXlsx(view, args.kind);
      fs.writeFileSync(abs, result.data);
      truncated = result.truncated;
    } else {
      const out = fs.openSync(abs, "w");
      try {
        for (const chunk of csvChunks(view)) fs.writeSync(out, chunk);
      } finally {
        fs.closeSync(out);
      }
    }
    return {
      outputPath: abs,
      kind: args.kind,
      columns: view.columns,
      rowCount: view.rowCount,
      ...(truncated > 0 ? { truncated } : {}),
    };
  }

  const offset = Math.max(0, Math.floor(args.offset ?? 0));
  const limit = Math.min(Math.max(1, Math.floor(args.limit ?? TABLE_JSON_DEFAULT)), TABLE_JSON_MAX);
  const end = Math.min(view.rowCount, offset + limit);
  const rows: (number | string | null)[][] = [];
  for (let i = offset; i < end; i++) {
    // A blank is null rather than undefined: JSON.stringify drops undefined
    // from an array position, which would shift every later column.
    rows.push(view.row(i).map((v) => (v === undefined ? null : v)));
  }
  return {
    kind: args.kind,
    columns: view.columns,
    rowCount: view.rowCount,
    offset,
    rows,
  };
}

/**
 * Headless rendering of a saved view (roadmap item 64): given a mesh or
 * result path plus an optional saved view (inline object, `.kratosview.json`
 * sidecar, or a named view template), render one PNG in a headless Chromium.
 *
 * Write-class: writes a PNG. This is a rendering of a view, not an editor
 * mirror, so it sits outside the standing exclusion of MCP tools for embedded
 * editors: no other tool can produce an image. Without a Chromium on the
 * machine the tool answers `supported: false` with the reason, never an
 * error — never download one.
 */
export async function viewRender(args: {
  path: string;
  /** PNG to write (`.png` only). Refuses an existing file unless `overwrite`. */
  outputPath: string;
  overwrite?: boolean;
  inputFormat?: string;
  /** In-file series step (Exodus, MED, GiD, CGNS/Tecplot, XDMF, OpenFOAM). One of `timeStep` or `frame`. */
  timeStep?: number;
  /** Series frame, 0-based; defaults to the last step (the money shot of a run). One of `timeStep` or `frame`. */
  frame?: number;
  piece?: number;
  dropGhosts?: boolean;
  region?: string;
  fields?: string[];
  cadRead?: MeshioCadReadOptions;
  /** An inline view state object, as stored under a sidecar's `view` key. */
  viewState?: unknown;
  /** Explicit `.kratosview.json` sidecar to restore. */
  viewPath?: string;
  /** A named view template (item 65's remainder rides this tool). */
  template?: string;
  /** Template search roots; defaults to the mesh's folder. */
  workspaceDirs?: string[];
  /** Capture width in px (default 1280). */
  width?: number;
  /** Capture height in px (default 720). */
  height?: number;
  /** Explicit Chromium binary (else auto-detected, else `KRATOS_VIEW_RENDER_BROWSER`). */
  browserPath?: string;
  /** Give up after this long (default 120 s — a cold software rasterizer is slow). */
  timeoutMs?: number;
}, execution: PlotExecution = {}): Promise<object> {
  const outAbs = path.resolve(args.outputPath);
  if (!outAbs.toLowerCase().endsWith(".png")) {
    throw new Error(`view_render writes a PNG; "${args.outputPath}" does not end in .png.`);
  }
  if (fs.existsSync(outAbs) && !args.overwrite) {
    throw new Error(`Refusing to overwrite existing file: ${outAbs}. Pass overwrite: true or choose another path.`);
  }
  if (args.timeStep !== undefined && args.frame !== undefined) {
    throw new Error("Pass one of timeStep or frame — not both.");
  }
  const abs = path.resolve(args.path);
  const view = resolveRenderView({
    meshPath: abs,
    ...(args.viewState !== undefined ? { viewState: args.viewState } : {}),
    ...(args.viewPath !== undefined ? { viewPath: args.viewPath } : {}),
    ...(args.template !== undefined ? { template: args.template, ...(args.workspaceDirs ? { workspaceDirs: args.workspaceDirs } : {}) } : {}),
  });
  const size = resolveRenderSize(args.width, args.height);
  const browser = browserOrUnsupported(findHeadlessBrowser(args.browserPath));
  if (!browser.ok) return browser;
  // The frame: an explicit in-file step, a discovered series step (default:
  // the last), or the lone file.
  let model: MdpaModel;
  let stepLabel = "";
  let seriesSource: SeriesSource = "single";
  let frameIndex = 0;
  let stepCount = 1;
  let stepFile = abs;
  if (args.timeStep !== undefined) {
    const loaded = await loadMesh(abs, args.inputFormat, args.timeStep, args.piece, args.dropGhosts, args.region, execution.signal, args.fields, args.cadRead);
    model = loaded.model;
  } else {
    const { steps, source } = await discoverSeriesSteps(abs, execution.signal);
    seriesSource = source;
    stepCount = steps.length;
    frameIndex = args.frame ?? steps.length - 1;
    if (!Number.isInteger(frameIndex) || frameIndex < 0 || frameIndex >= steps.length) {
      throw new Error(`Frame ${String(args.frame)} is out of range: "${args.path}" has ${steps.length} step(s).`);
    }
    if (source === "single") {
      const loaded = await loadMesh(abs, args.inputFormat, undefined, args.piece, args.dropGhosts, args.region, execution.signal, args.fields, args.cadRead);
      model = loaded.model;
    } else {
      model = await steps[frameIndex].load(execution.signal);
      stepLabel = steps[frameIndex].label;
      const stepPath = steps[frameIndex].path;
      if (stepPath) stepFile = stepPath;
    }
  }
  const startDir = typeof __dirname !== "undefined" ? __dirname : process.cwd();
  const mediaDir = findMediaDir(startDir);
  if (!mediaDir) {
    throw new Error("The preview bundle (media/webview.js) was not found next to the server; reinstall the extension.");
  }
  const fileName = path.basename(stepFile);
  const messages = [
    {
      type: "documentInfo",
      name: fileName,
      path: fileName,
      format: fileName.includes(".") ? fileName.slice(fileName.indexOf(".") + 1).toLowerCase() : null,
      dirty: false,
      unsavedEdits: 0,
    },
    { type: "engineStatus", state: { meshio: "idle", mmg: "idle" } },
    { type: "model", model, fileName },
    ...(view.view ? [{ type: "viewLayers", layers: [], view: view.view }] : [{ type: "viewLayers", layers: [] }]),
  ];
  const renderDir = makeRenderDir();
  try {
    const html = renderPageHtml({
      messages: { inlineJson: taggedJson(messages) },
      mediaBase: fileMediaBase(mediaDir),
      themeVars: HEADLESS_THEME_VARS,
      title: `MDPA Preview render`,
      bare: true,
    });
    const pageFile = path.join(renderDir, "index.html");
    fs.writeFileSync(pageFile, html);
    const pngFile = "render.png";
    const { pngPath, consoleErrors } = await renderPageToPng({
      chromiumPath: browser.path,
      pageUrl: pathToFileURL(pageFile).href,
      outDir: renderDir,
      outFile: pngFile,
      width: size.width,
      height: size.height,
      ...(args.timeoutMs !== undefined ? { timeoutMs: args.timeoutMs } : {}),
      ...(execution.signal ? { signal: execution.signal } : {}),
    });
    fs.mkdirSync(path.dirname(outAbs), { recursive: true });
    fs.copyFileSync(pngPath, outAbs);
    const stat = fs.statSync(outAbs);
    return {
      supported: true,
      outputPath: outAbs,
      bytes: stat.size,
      width: size.width,
      height: size.height,
      view: { source: view.source, warnings: view.warnings },
      series: { source: seriesSource, frame: frameIndex, steps: stepCount, ...(stepLabel ? { label: stepLabel } : {}) },
      nodeCount: model.nodeCount,
      ...(consoleErrors.length > 0 ? { consoleErrors } : {}),
    };
  } finally {
    try {
      fs.rmSync(renderDir, { recursive: true, force: true });
    } catch {
      /* best effort */
    }
  }
}

/** JSON mode is bounded: a 5 000-step run must not be one unbounded call. */
const SERIES_DEFAULT_LIMIT = 200;
const SERIES_MAX_LIMIT = 5_000;

/** entityType -> the FieldData kind that entity's values live under. */
const SERIES_FIELD_KIND: Record<string, FieldSeriesSpec["kind"]> = {
  Node: "Nodal",
  Element: "Elemental",
  Condition: "Conditional",
};

/**
 * One entity's value for one variable across every step of a time series —
 * the headless mirror of the viewer's "Plot over time".
 *
 * The only tool that reads a value ACROSS steps: `mesh_info` reports field
 * metadata, `mesh_export_table` reads one step, and `mesh_find_entity` reads
 * one id. Step discovery is the same code the VTK preview uses, so a sibling
 * `<prefix>_<rank>_<step>` series is found from any one of its files.
 *
 * It deliberately does NOT go through `loadMesh`: that 4-entry LRU is keyed
 * path+mtime+size, a non-zero `timeStep` bypasses it in both directions
 * anyway, and a 200-step scan would evict everything else fifty times over.
 */
export async function meshFieldSeries(args: {
  path: string;
  entityType: string;
  entityId?: number;
  variable: string;
  outputPath?: string;
  offset?: number;
  limit?: number;
  statistics?: boolean | { component?: "mag" | number };
  /** Complex pair view (roadmap item 48): `variable` names the pair's base, e.g. DISPLACEMENT for DISPLACEMENT_REAL/_IMAG. */
  complexView?: ComplexView;
  /** Phase in radians for complexView "atPhase" (default 0). */
  phase?: number;
}, execution: PlotExecution = {}): Promise<object> {
  throwIfCancelled(execution.signal);
  const kind = SERIES_FIELD_KIND[args.entityType];
  if (!kind) {
    // Geometries are refused by name rather than returning a series of nulls:
    // FieldBlockKind has no geometric member, so there is nothing to sample.
    throw new Error(
      `entityType must be one of ${Object.keys(SERIES_FIELD_KIND).join(", ")} ` +
        `— "${args.entityType}" carries no field values.`
    );
  }
  if (!args.variable) throw new Error("variable is required.");
  const abs = path.resolve(args.path);
  if (!fs.existsSync(abs)) throw new Error(`File not found: ${abs}`);

  const { steps, source, files } = await discoverSeriesSteps(abs, execution.signal);
  const offset = Math.max(0, Math.floor(args.offset ?? 0));
  const limit = Math.min(
    Math.max(1, Math.floor(args.limit ?? SERIES_DEFAULT_LIMIT)),
    SERIES_MAX_LIMIT
  );
  const window = steps.slice(offset, offset + limit);

  if (args.statistics) {
    const comp = typeof args.statistics === "object" && args.statistics.component !== undefined
      ? args.statistics.component
      : "mag";
    const variable = args.variable;
    const stats = await overSeries(files, window, (ahead) => temporalStatisticsSeries(
      ahead,
      { kind, variable, component: comp },
      { signal: execution.signal, onProgress: (done, total, label) => execution.progress?.(done, total, label) }
    ), offset);
    throwIfCancelled(execution.signal);
    const entitySummary =
      args.entityId !== undefined
        ? (() => {
            const idx = stats.fields[0]?.ids.indexOf(args.entityId) ?? -1;
            if (idx < 0) return null;
            const out: Record<string, number> = {};
            for (const f of stats.fields) {
              const key = f.variable.slice((`${args.variable}_`).length);
              out[key] = f.values[idx];
            }
            return out;
          })()
        : undefined;
    return {
      path: abs,
      source,
      totalSteps: steps.length,
      offset,
      limit,
      kind,
      variable: args.variable,
      component: comp,
      frameCount: stats.frameCount,
      times: stats.times,
      gapCount: stats.gapCount,
      missingFieldFrames: stats.missingFieldFrames,
      summary: stats.summary,
      ...(entitySummary !== undefined ? { entityId: args.entityId, entityStatistics: entitySummary } : {}),
      fields: stats.fields.map((f) => ({
        variable: f.variable,
        count: f.ids.length,
        min: f.values.length ? minOf(Array.from(f.values).filter(Number.isFinite)) : null,
        max: f.values.length ? maxOf(Array.from(f.values).filter(Number.isFinite)) : null,
      })),
    };
  }

  if (args.entityId === undefined) throw new Error("entityId is required unless statistics is true.");
  const entityId = args.entityId;
  if (args.complexView !== undefined || args.phase !== undefined) {
    const view: ComplexView = args.complexView ?? "atPhase";
    if (!COMPLEX_VIEWS.includes(view)) throw new Error(`complexView must be one of ${COMPLEX_VIEWS.join(", ")}.`);
    const rules = COMPLEX_NAME_RULES.map(([re, im]) => [args.variable + re, args.variable + im] as const);
    const opts = { signal: execution.signal, onProgress: (done: number, total: number, label: string) => execution.progress?.(done, total, label) };
    let pair: { re: FieldSeries; im: FieldSeries } | undefined;
    for (const [reName, imName] of rules) {
      const re = await overSeries(files, window, (ahead) => collectFieldSeries(ahead, { kind, variable: reName, entityId }, opts), offset);
      if (re.present === 0 && re.missingField === window.length) continue;
      const im = await overSeries(files, window, (ahead) => collectFieldSeries(ahead, { kind, variable: imName, entityId }, opts), offset);
      if (im.present === 0 && im.missingField === window.length) {
        throw new Error(`Incomplete complex pair: "${reName}" is present but "${imName}" is not written.`);
      }
      pair = { re, im };
      break;
    }
    throwIfCancelled(execution.signal);
    if (!pair) throw new Error(`No complex pair "${args.variable}" found; pairing follows the name rules ${rules.map((r) => r.join("/")).join(", ")} only.`);
    const values = pair.re.values.map((r, i) => {
      const m = pair!.im.values[i];
      if (!r || !m) return null;
      return Array.from(complexField(r, m, view, args.phase ?? 0));
    });
    return {
      path: abs, source, entityType: args.entityType, entityId: args.entityId, variable: args.variable,
      complexView: view, ...(view === "atPhase" ? { phase: args.phase ?? 0 } : {}),
      components: pair.re.components, componentNames: pair.re.componentNames,
      totalSteps: steps.length, offset, labels: pair.re.labels, frameIndices: pair.re.frameIndices, values,
      present: values.filter((v) => v !== null).length, real: pair.re.variable, imag: pair.im.variable,
      errors: [...pair.re.errors, ...pair.im.errors],
    };
  }
  const variable = args.variable;
  const series = await overSeries(files, window, (ahead) => collectFieldSeries(ahead, { kind, variable, entityId }, {
    signal: execution.signal,
    onProgress: (done, total, label) => execution.progress?.(done, total, label),
  }), offset);
  // The scan returns its partial series on abort; a tool call must not present that as the answer.
  throwIfCancelled(execution.signal);

  let written: string | undefined;
  if (args.outputPath) {
    const out = path.resolve(args.outputPath);
    const ext = path.extname(out).toLowerCase();
    if (ext !== ".csv") {
      throw new Error(`Cannot write a series as "${ext}" — supported: .csv`);
    }
    fs.writeFileSync(out, seriesToCsv(series), "utf8");
    written = out;
  }

  return {
    path: abs,
    // Tells an agent that pointed at a static file that it got one point, not
    // a series — otherwise a length-1 result looks like a broken timeline.
    source,
    entityType: args.entityType,
    entityId: args.entityId,
    variable: args.variable,
    components: series.components,
    componentNames: series.componentNames,
    totalSteps: steps.length,
    offset,
    labels: series.labels,
    frameIndices: series.frameIndices,
    // A gap is null, never 0 — the variable or the id is absent at that step.
    values: series.values,
    present: series.present,
    missingField: series.missingField,
    missingId: series.missingId,
    ...(series.topologyChangedAt !== undefined
      ? { topologyChangedAt: series.topologyChangedAt }
      : {}),
    errors: series.errors,
    ...(written ? { outputPath: written } : {}),
  };
}

/**
 * Packs a run's per-step mesh files into one time-series container.
 *
 * `target` picks the container, and the DEFAULT is the one that was always
 * there: a single XDMF, which cannot represent a series whose mesh changes
 * between steps. The refusal for that case names `.pvd`, which can — the same
 * two options the extension's Pack… dialog offers.
 */
export async function meshPackSeries(args: {
  path: string;
  outputPath: string;
  target?: "xdmf" | "pvd";
  provenance?: string;
}, execution: PlotExecution = {}): Promise<object> {
  throwIfCancelled(execution.signal);
  const onProgress = (done: number, total: number): void => execution.progress?.(done, total, "Packing");
  const mode = provenanceModeOf(args.provenance);
  const abs = path.resolve(args.path);
  if (!fs.existsSync(abs)) throw new Error(`File not found: ${abs}`);
  if (!args.outputPath) throw new Error("outputPath is required.");
  const container = args.target ?? "xdmf";
  const out = path.resolve(args.outputPath);
  const outExt = path.extname(out).toLowerCase();
  // Not routed through writeModel: that is the mesh-writer path and its error
  // would name thirty single-mesh formats, none of which can hold a series.
  if (container === "xdmf" ? outExt !== ".xdmf" && outExt !== ".xmf" : outExt !== ".pvd") {
    throw new Error(
      `Cannot pack a series as "${outExt}" for target "${container}" — ` +
        (container === "xdmf"
          ? `supported: .xdmf, .xmf (a single file, so the mesh must be the same at every step).`
          : `supported: .pvd (an index plus one file per step, each with its own mesh).`)
    );
  }

  const isDir = fs.statSync(abs).isDirectory();
  const files = isDir ? await seriesFilesInDir(abs, execution.signal) : await discoverSeriesFiles(abs, execution.signal);
  if (files.length === 0) {
    // No filename series. A format carrying its own steps is already one file —
    // but a .pvd can still take it apart, one file per step, which is the whole
    // point for an adaptive run. XDMF has nothing to combine and stays refused.
    const found = await discoverSeriesSteps(abs, execution.signal);
    if (container === "xdmf" || found.source !== "inFile") {
      throw new Error(
        `No multi-step series at ${abs}. Packing combines a run's per-step files ` +
          `(<prefix>_<rank>_<step>.<ext>); a single file, or a format that already ` +
          `carries its own steps, has nothing to combine for an XDMF. ` +
          (container === "xdmf"
            ? `Pass target "pvd" to repack such a source as one file per step.`
            : ``)
      );
    }
    const result = await packPvdSeries(packStepsFromInFile(found.steps), {
      signal: execution.signal,
      onProgress,
      stem: meshStem(path.basename(out)),
      provenance: mode,
      kernelVersion: meshioPackageVersion(),
    });
    const written = writePvdOutput(out, result);
    invalidateCache(out);
    return {
      outputPath: out,
      target: container,
      companionDirectory: path.dirname(written[0]),
      files: written,
      steps: result.steps,
      times: found.steps.map((s, i) => (Number.isFinite(Number(s.label)) ? Number(s.label) : i)),
      sourceFiles: [abs],
      warnings: result.warnings,
      reports: result.reports,
      ...(result.sidecar ? { reportSidecar: result.sidecar.name } : {}),
    };
  }

  const outStem = meshStem(path.basename(out));
  const beforeRead = (): void => throwIfCancelled(execution.signal);
  if (container === "pvd") {
    const result = await packPvdSeries(
      packStepsFromFiles(files, { byteFormats: VTK_XML_EXTENSIONS, beforeRead }),
      { signal: execution.signal, onProgress, stem: outStem, provenance: mode, kernelVersion: meshioPackageVersion() }
    );
    const written = writePvdOutput(out, result);
    invalidateCache(out);
    return {
      outputPath: out,
      target: container,
      companionDirectory: path.dirname(written[0]),
      files: written,
      steps: result.steps,
      times: result.times,
      sourceFiles: files.map((f) => f.fsPath),
      warnings: result.warnings,
      reports: result.reports,
      ...(result.sidecar ? { reportSidecar: result.sidecar.name } : {}),
    };
  }

  const result = await packXdmfSeries(packStepsFromFiles(files, { beforeRead, signal: execution.signal }), { beforeRead, signal: execution.signal, onProgress, stem: outStem, targetFile: path.basename(out), provenance: mode });

  const outDir = path.dirname(out);
  fs.mkdirSync(outDir, { recursive: true });
  fs.writeFileSync(out, result.data);
  // The `.h5` is not an extra: an `.xdmf` written without it is unreadable.
  const companions: string[] = [];
  for (const c of result.companions) {
    const to = path.join(outDir, c.name);
    fs.mkdirSync(path.dirname(to), { recursive: true });
    fs.writeFileSync(to, c.data);
    companions.push(to);
  }
  invalidateCache(out);
  if (result.sidecar) fs.writeFileSync(path.join(outDir, result.sidecar.name), result.sidecar.text);

  return {
    outputPath: out,
    target: container,
    companions,
    steps: result.steps,
    times: files.map((f, i) => (Number.isFinite(Number(f.label)) ? Number(f.label) : i)),
    sourceFiles: files.map((f) => f.fsPath),
    warnings: result.warnings,
    reports: result.reports,
    ...(result.sidecar ? { reportSidecar: result.sidecar.name } : {}),
  };
}

/**
 * Writes a `.pvd` and its step files beside it. Pieces first, then the index:
 * an index naming files that are not there yet reads as an empty series, so a
 * failure part-way through leaves nothing published rather than a broken one.
 * The destination rule (refuse, never overwrite a directory this pack owns) is
 * `packPvd.ts`'s, so it cannot drift from what the extension's own Pack… does.
 */
function writePvdOutput(out: string, result: PackPvdResult): string[] {
  const pieceDir = pvdPieceDir(out);
  const clash = pvdOutputClash(
    out,
    fs.existsSync(out),
    fs.existsSync(pieceDir) && fs.readdirSync(pieceDir).length > 0
  );
  if (clash) throw new Error(clash);
  fs.mkdirSync(pieceDir, { recursive: true });
  const written: string[] = [];
  for (const piece of result.pieces) {
    const to = path.join(pieceDir, piece.name);
    fs.writeFileSync(to, piece.data);
    written.push(to);
  }
  try {
    fs.writeFileSync(out, result.data, { flag: "wx" });
  } catch (err) {
    // Nothing else had claimed that directory name (checked above), so taking
    // it back down leaves the destination exactly as it was found.
    fs.rmSync(pieceDir, { recursive: true, force: true });
    throw err;
  }
  written.unshift(out);
  if (result.sidecar) {
    const dest = path.join(path.dirname(out), result.sidecar.name);
    fs.writeFileSync(dest, result.sidecar.text);
    written.push(dest);
  }
  return written;
}

export async function meshFindEntity(args: {
  path: string;
  entityType: "Node" | "Element" | "Condition" | "Geometry";
  entityId: number;
}, execution: PlotExecution = {}): Promise<object> {
  const { model } = await loadMesh(args.path, undefined, undefined, undefined, undefined, undefined, execution.signal);
  const id = args.entityId;
  const owningParts = (member: (p: SubModelPart) => boolean): string[] => {
    const out: string[] = [];
    const walk = (p: SubModelPart): void => {
      if (member(p)) out.push(p.path);
      p.children.forEach(walk);
    };
    model.subModelParts.forEach(walk);
    return out;
  };
  if (args.entityType === "Node") {
    const idx = model.nodeIds.indexOf(id);
    if (idx < 0) throw new Error(`Node ${id} not found.`);
    return {
      entityType: "Node",
      entityId: id,
      coordinates: [model.coords[idx * 3], model.coords[idx * 3 + 1], model.coords[idx * 3 + 2]],
      subModelParts: owningParts((p) => p.nodeIds.includes(id)),
    };
  }
  const kind = KIND_OF_ENTITY[args.entityType];
  if (!kind) throw new Error(`Unknown entityType "${args.entityType}".`);
  for (const b of model.blocks) {
    if (b.kind !== kind) continue;
    const idx = b.entityIds.indexOf(id);
    if (idx < 0) continue;
    const memberKey =
      kind === "Elements" ? "elementIds" : kind === "Conditions" ? "conditionIds" : "geometryIds";
    return {
      entityType: args.entityType,
      entityId: id,
      block: b.name,
      nodeIds: Array.from(b.connectivity.slice(idx * b.stride, (idx + 1) * b.stride)),
      subModelParts: owningParts((p) => p[memberKey].includes(id)),
    };
  }
  throw new Error(`${args.entityType} ${id} not found.`);
}

/**
 * Evaluates a selection predicate over a mesh file, returning the entity ids
 * per KIND (Elements/Conditions/Geometries each have their own id space) —
 * the headless half of the preview's selection sets, and the feed for
 * `mesh_transform`'s `assignProperty`/`createSubModelPartFromSelection`.
 * Read-only. The seed shape is selectionCore's `SelectionSeed`, validated
 * loosely here (the op layer refuses malformed records by name).
 */
export async function meshSelect(args: {
  path: string;
  seed: Record<string, unknown>;
  timeStep?: number;
  /** Per-kind id cap in the reply (default 10000; `total` beside each list). */
  limit?: number;
  /** Writes the ids as JSON (uncapped) instead of only returning them. */
  outputPath?: string;
  /**
   * Saves the selection as a rule-defined SubModelPart (roadmap item 66):
   * the part is materialized in the mesh (written back in place) and the
   * seed is kept as its rule in the `<stem>.kratosrules.json` sidecar, so a
   * remesh, refinement or re-export re-derives the membership instead of
   * invalidating it. Only predicate seeds qualify (`formula`, `field`,
   * `property`, `quality`); `explicit` and `part` seeds are refused by name.
   * Cannot target a series step.
   */
  saveAsRule?: { name: string; parentPath?: string };
}, execution: PlotExecution = {}): Promise<object> {
  const src = await loadMesh(args.path, undefined, args.timeStep, undefined, undefined, undefined, execution.signal);
  const raw = args.seed as { kind?: unknown } | null;
  const kind = raw?.kind;
  if (typeof kind !== "string") throw new Error('seed.kind is required: "part" | "field" | "quality" | "property" | "formula".');
  let seed: SelectionSeed;
  try {
    seed = JSON.parse(JSON.stringify(raw)) as SelectionSeed;
  } catch {
    throw new Error("seed is not valid JSON data.");
  }
  if (args.saveAsRule !== undefined) {
    if (args.timeStep !== undefined) {
      throw new Error("saveAsRule cannot target a series step: open the step's own file instead.");
    }
    const refusal = ruleSeedRefusal(seed);
    if (refusal) throw new Error(`saveAsRule refused: ${refusal}`);
    if (!isRuleSeed(seed)) throw new Error("saveAsRule refused: the seed is not a predicate seed.");
  }
  const report = kind === "quality" ? computeMeshQuality(src.model) : undefined;
  const r = resolveSeed(src.model, seed, report);
  if (r.reason) throw new Error(`Seed resolved to nothing: ${r.reason}`);
  const limit = args.limit ?? 10000;
  const slice = (set: Set<number>): { total: number; ids: number[] } => {
    const ids = Array.from(set).sort((a, b) => a - b);
    return { total: ids.length, ids: ids.length > limit ? ids.slice(0, limit) : ids };
  };
  const elements = slice(r.kinds.Elements);
  const conditions = slice(r.kinds.Conditions);
  const geometries = slice(r.kinds.Geometries);
  const result = {
    path: args.path,
    timeStep: args.timeStep,
    seed: seed,
    counts: {
      elements: elements.total,
      conditions: conditions.total,
      geometries: geometries.total,
      total: elements.total + conditions.total + geometries.total,
    },
    elementIds: elements.ids,
    conditionIds: conditions.ids,
    geometryIds: geometries.ids,
    truncated: [elements, conditions, geometries].some((s) => s.total > s.ids.length),
  };
  if (args.outputPath) {
    const abs = path.isAbsolute(args.outputPath)
      ? args.outputPath
      : path.join(path.dirname(path.resolve(args.path)), args.outputPath);
    fs.mkdirSync(path.dirname(abs), { recursive: true });
    fs.writeFileSync(abs, JSON.stringify({ ...result, elementIds: Array.from(r.kinds.Elements).sort((a, b) => a - b), conditionIds: Array.from(r.kinds.Conditions).sort((a, b) => a - b), geometryIds: Array.from(r.kinds.Geometries).sort((a, b) => a - b) }, null, 2));
    if (!args.saveAsRule) return { ...result, outputPath: abs };
    const saved = await saveSelectionAsRule(args.path, src, seed, args.saveAsRule);
    return { ...result, outputPath: abs, ...saved };
  }
  if (!args.saveAsRule) return result;
  return { ...result, ...(await saveSelectionAsRule(args.path, src, seed, args.saveAsRule)) };
}

/**
 * Materializes a selection as a rule-defined SubModelPart (roadmap item 66):
 * the part is created when missing (adopted when present — its membership is
 * reset to what the rule selects now), the mesh is written back in place, and
 * the seed is kept as the part's rule in the sidecar.
 */
async function saveSelectionAsRule(
  meshPath: string,
  src: { model: MdpaModel; sourceText?: string },
  seed: SelectionSeed,
  saveAs: { name: string; parentPath?: string }
): Promise<object> {
  if (!isRuleSeed(seed)) throw new Error("saveAsRule refused: the seed is not a predicate seed.");
  if (typeof saveAs.name !== "string" || saveAs.name.length === 0) {
    throw new Error("saveAsRule.name is required.");
  }
  const parentPath = saveAs.parentPath ?? "";
  if (typeof parentPath !== "string") throw new Error("saveAsRule.parentPath must be a string.");
  const childPath = parentPath ? `${parentPath}/${saveAs.name}` : saveAs.name;
  let model = src.model;
  const existed = findSubModelPart(model, childPath) !== undefined;
  if (!existed) {
    if (parentPath && !findSubModelPart(model, parentPath)) {
      throw new Error(`No SubModelPart at "${parentPath}".`);
    }
    const created = createSubModelPart(model, parentPath, saveAs.name);
    if (!created.created) throw new Error(created.message ?? `Could not create SubModelPart "${saveAs.name}".`);
    model = created.model;
  }
  // Re-derived through the rule rather than written from the resolved ids, so
  // an adopted hand-built part is rule-defined from here on.
  const applied = applyRuleParts(model, [{ path: childPath, seed }]);
  model = applied.model;
  const part = findSubModelPart(model, childPath);
  const counts = {
    elements: part?.elementIds.length ?? 0,
    conditions: part?.conditionIds.length ?? 0,
    geometries: part?.geometryIds.length ?? 0,
    nodes: part?.nodeIds.length ?? 0,
  };
  const writeWarnings: string[] = [];
  await writeModelReported(model, meshPath, src.sourceText, undefined, writeWarnings, {
    sourceFile: meshPath,
    ops: [{ op: "createSubModelPartFromSelection", label: OP_LABELS.createSubModelPartFromSelection }],
    inPlace: true,
  });
  invalidateCache(meshPath);
  const loaded = loadRuleParts(meshPath);
  const kept = loaded.rules.filter((x) => x.path !== childPath);
  const stored = summarizeRuleIds(part ?? { elementIds: [], conditionIds: [], geometryIds: [], nodeIds: [] });
  const save = saveRuleParts(meshPath, [...kept, { path: childPath, seed, lastEvaluation: { ...stored.counts, empty: false, ids: stored.ids } }]);
  const warnings = [...loaded.warnings, ...writeWarnings, ...save.warnings];
  return {
    rulePart: {
      path: childPath,
      created: !existed,
      ...(existed ? { adopted: true } : {}),
      counts,
      description: describeSeed(seed),
      ...(applied.changes.length > 0 ? { changes: applied.changes.map(describeRuleChange) } : {}),
      ...(warnings.length > 0 ? { warnings } : {}),
    },
  };
}

/**
 * The meshio++ capability inventory: what the installed WASM build can read,
 * write, select and enumerate, and which of it this extension routes. Takes
 * no arguments — the answer is a property of the installed package, not of a
 * file. UI-exempt features have no entry here; every mesh tool's format
 * vocabulary does.
 */
export async function meshCapabilities(args: { companionPython?: string } = {}): Promise<object> {
  const viewTemplates = discoverViewTemplates([process.cwd()], DEFAULT_RECIPE_PRESET_PATHS);
  const caps = await getMeshCapabilities();
  // Optional Python companion discovery (roadmap item 11): what the
  // configured Python can import beyond the WASM build, and which writers
  // only it has. Absence is reported, never dressed up as availability.
  const companionPython = args.companionPython || process.env.MDPA_PYTHON_COMPANION || defaultPythonPath(process.platform);
  const companion = await probeCompanion({ python: companionPython });
  const companionWriters = [...new Set([...(companion.meshio?.writers ?? []), ...(companion.meshioplusplus?.writers ?? [])])].sort();
  const companionReaders = [...new Set([...(companion.meshio?.readers ?? []), ...(companion.meshioplusplus?.readers ?? [])])].sort();
  const wasmWriters = new Set(caps.live.writers);
  const wasmReaders = new Set((caps.live as { readers?: string[] }).readers ?? []);
  return {
    ...caps,
    pythonCompanion: {
      executable: companionPython,
      ...(companion.python ? { python: companion.python } : {}),
      available: companion.available,
      ...(companion.unavailable ? { unavailable: companion.unavailable } : {}),
      ...(companion.meshio ? { meshio: companion.meshio } : {}),
      ...(companion.meshioplusplus ? { meshioplusplus: companion.meshioplusplus } : {}),
      ...(companion.zarr ? { zarr: companion.zarr } : {}),
      ...(companion.dependencies ? { dependencies: companion.dependencies } : {}),
      ...(companion.missingDependencies ? { missingDependencies: companion.missingDependencies } : {}),
      onlyCompanionWriters: companionWriters.filter((w) => !wasmWriters.has(w)),
      onlyCompanionReaders: companionReaders.filter((w) => !wasmReaders.has(w)),
    },
    // Named view templates found under <cwd>/.kratos/recipes/views (item 65).
    viewTemplates: {
      directory: `${DEFAULT_RECIPE_PRESET_PATHS[0]}/views`,
      templates: viewTemplates.templates.map((t) => ({ name: t.name, description: t.description, file: t.file })),
      problems: viewTemplates.problems,
    },
    // What this process actually wired (workers found beside the bundle, the
    // kernel tree's location): a packaged distribution that lost a file falls
    // back silently, and this is where that becomes visible.
    runtime: {
      ...getRuntimeWiring(),
      meshio: meshioPackageSource() ?? null,
      mdpaBackend: isMdpaWasmAvailable() ? "rust-wasm" : "typescript",
      ...(mdpaWasmRetiredReason() !== undefined ? { mdpaBackendRetired: mdpaWasmRetiredReason() } : {}),
    },
    plotting: PLOT_CAPABILITIES,
    modeAnimation: {
      complexNameRules: COMPLEX_NAME_RULES.map(([real, imag]) => ({ real, imag })),
      complexViews: COMPLEX_VIEWS,
    },
  };
}

/** Optional Python companion: streaming dataset export of run/explicit results (roadmap item 11). */
export async function companionExportDataset(args: {
  outputPath: string; format?: "parquet" | "zarr" | "hdf5"; paths?: string[]; pattern?: string;
  resultPath?: string; run?: PlotRunBinding; location?: "point" | "cell"; meshId?: "stem" | "index"; companionPython?: string;
}, execution: PlotExecution = {}): Promise<object> {
  return runCompanionExportDataset(args, { signal: execution.signal });
}
/** Optional Python companion: mesh conversion to/from Python-only formats (roadmap item 11). */
export async function companionMeshConvert(args: { path: string; outputPath: string; companionPython?: string }, execution: PlotExecution = {}): Promise<object> {
  return runCompanionMeshConvert(args, { signal: execution.signal });
}
/** Predicted-field loading and comparison, labelled separately from solver output (roadmap item 11). */
export async function companionComparePrediction(args: {
  path: string; predictedPath: string; variable: string; predictedVariable?: string;
  kind?: "Nodal" | "Elemental" | "Conditional"; limit?: number; companionPython?: string;
}, execution: PlotExecution = {}): Promise<object> {
  return comparePredictedField(args, { signal: execution.signal });
}

/** General tables deliberately do not masquerade as meshes. JSON is bounded; CSV is not downsampled. */
export async function plotTableRead(args: { path: string; options?: ImportOptions; offset?: number; limit?: number }, execution: PlotExecution = {}): Promise<object> {
  const source = { id: "table", type: "table" as const, path: path.resolve(args.path), options: args.options };
  validatePlotRecipe(emptyPlotRecipe(source));
  const result = await runPlotWorker({ source }, execution) as PlotTable;
  const offset = Math.max(0, Math.floor(args.offset ?? 0)), limit = Math.min(10000, Math.max(1, Math.floor(args.limit ?? 100)));
  return { ...result, path: source.path, rowCount: result.rows.length, offset, rows: result.rows.slice(offset, offset + limit) };
}

export interface SteelMemberCheckArgs extends Omit<SteelCheckOptions, "welds"> {
  welds?: boolean | { gammaM2?: number; ultimate?: number; symbols?: string; symbolScale?: number };
  runs: string | { path: string; name?: string; frame?: number | "last" }[];
  combinations?: string | Combination[];
  member?: string;
  limit?: number;
  outputPath?: string;
}

/** Steel members of one or more beam runs against EN 1993-1-1 (`steel_member_check`). */
export async function steelMemberCheck({ runs, combinations, member, limit, outputPath, welds, ...options }: SteelMemberCheckArgs): Promise<object> {
  const list = typeof runs === "string" ? [{ path: runs }] : runs;
  if (outputPath && path.extname(outputPath).toLowerCase() !== ".csv") throw new Error("The member table needs a .csv path.");
  const cases: LoadCase[] = [];
  for (const entry of list as { path: string; name?: string; frame?: number | "last" }[]) {
    const file = path.resolve(entry.path);
    let run;
    try {
      run = readRun(await fs.promises.readFile(file, "utf8"));
    } catch (error) {
      throw new Error(`${file}: ${error instanceof Error ? error.message : String(error)}`);
    }
    if (entry.frame === undefined) {
      cases.push(...casesOf(run, entry.name));
      continue;
    }
    const all = casesOf(run), at = entry.frame === "last" ? all.length : entry.frame;
    if (!all[at - 1]) throw new Error(`${file}: frame ${at} does not exist, the run has ${all.length}.`);
    cases.push({ ...all[at - 1], id: entry.name ?? all[at - 1].id });
  }
  const report = checkSteel(cases, typeof combinations === "string" ? parseCombinations(combinations) : combinations, {
    ...options, ...(welds ? { welds: welds === true ? {} : { gammaM2: welds.gammaM2, ultimate: welds.ultimate, ...(welds.symbols ? { symbols: readWeldSymbols(await fs.promises.readFile(path.resolve(welds.symbols), "utf8"), welds.symbolScale) } : {}) } } : {}),
  });
  if (outputPath) await fs.promises.writeFile(path.resolve(outputPath), steelCheckCsv(report));
  const { members, ...rest } = report;
  const order = [...members].sort((a, b) => (b.utilisation ?? Infinity) - (a.utilisation ?? Infinity));
  if (member !== undefined) {
    const found = members.find((m) => m.id === member || m.name === member || m.elements.includes(Number(member)));
    if (!found) throw new Error(`No member "${member}". Members: ${members.slice(0, 12).map((m) => `${m.id} (${m.name})`).join(", ")}.`);
    return { loadCases: cases.map((c) => c.id), ...rest, member: found };
  }
  const shown = order.slice(0, Math.min(1000, limit ?? 50));
  return {
    loadCases: cases.map((c) => c.id), ...rest, memberCount: members.length,
    members: shown.map(({ checks, elements, welds: ends, ...m }) => ({ ...m, ...(ends ? { welds: ends.map(describeWeld) } : {}), elements: elements.length > 12 ? `${elements.length} elements, ${elements[0]} to ${elements[elements.length - 1]}` : elements, checks: checks.map((c) => `${c.name} (${c.clause}) ${Number(c.utilisation.toPrecision(4))}`) })),
    ...(outputPath ? { outputPath: path.resolve(outputPath) } : {}),
  };
}

export async function plotRuns(args:{paths:string[]},execution:PlotExecution={}):Promise<object> {
  return await runPlotWorker({runs:args.paths},execution);
}
export async function plotRunBind(args:{recordPath:string;path:string},execution:PlotExecution={}):Promise<PlotRunBinding> {
  return await runPlotWorker({bindRun:{recordPath:path.resolve(args.recordPath),path:path.resolve(args.path)}},execution) as PlotRunBinding;
}
export async function plotRunResolve(args:{path:string;recordPath?:string},execution:PlotExecution={}):Promise<PlotRunResolution> {
  return await runPlotWorker({resolveRun:{path:path.resolve(args.path),...(args.recordPath?{recordPath:path.resolve(args.recordPath)}:{})}},execution) as PlotRunResolution;
}
export async function plotTimeCursor(args:PlotTimeCursorRequest,execution:PlotExecution={}):Promise<object> {
  validatePlotRecipe(emptyPlotRecipe({id:"cursor",type:"mesh",kind:"Nodes",path:args.path,run:args.run}));
  return await runPlotWorker({timeCursor:args},execution);
}
export async function plotRunTarget(args:PlotRunTargetRequest,execution:PlotExecution={}):Promise<PlotRunTarget> {
  return await runPlotWorker({runTarget:args},execution) as PlotRunTarget;
}

export async function plotDataset(args: { recipe: unknown; outputPath?: string; limit?: number; cacheDir?: string }, execution: PlotExecution = {}): Promise<object> {
  const recipe = validatePlotRecipe(args.recipe);
  const result = await runPlotWorker({ recipe, ...(args.cacheDir ? { cacheDir: path.resolve(args.cacheDir) } : {}) }, execution) as PlotDataset;
  if (args.outputPath) {
    const out = path.resolve(args.outputPath);
    if (path.extname(out).toLowerCase() !== ".csv") throw new Error("Plot numeric export requires a .csv path.");
    await writePlotCsv(out,result,execution.signal);
  }
  const limit = Math.min(10000, Math.max(1, Math.floor(args.limit ?? 100)));
  const inline = recipe.sources.some(s=>s.type==="inline");
  return { ...result, recipe:inline?undefined:result.recipe, ...(inline?{inlineDataInRequest:true,recipeMetadata:{...recipe,sources:recipe.sources.map(s=>s.type==="inline"?{id:s.id,type:s.type,columns:s.table.columns,rowCount:s.table.rows.length,revision:s.table.revision}:s)}}:{}), outputPath: args.outputPath, jsonLimit: limit, series: result.series.map(s => ({ ...s, totalPoints: s.points.length, points: s.points.slice(0, limit), original: s.original.slice(0, limit) })) };
}

export async function plotPreset(args: { preset: string; params: unknown; evaluate?: boolean; threshold?: { limit: number; direction: "above" | "below"; series?: string }; differences?: { from: string; to: string }[]; outputPath?: string; limit?: number; cacheDir?: string }, execution: PlotExecution = {}): Promise<object> {
  let recipe: PlotRecipe;
  let pairNotes: string[] = [];
  if (args.preset === "frequencyResponse") {
    // The sweep frames are evaluated first, then the
    // peaks ride an inline log-log recipe (roadmap item 110).
    const p = (args.params ?? {}) as { path?: unknown; variable?: unknown; stressVariable?: unknown; regions?: unknown; layout?: unknown; shear?: unknown; eigenFrequencies?: unknown };
    if (typeof p.path !== "string" || !p.path) throw new Error("frequencyResponse needs params.path (mesh or result file).");
    const abs = path.resolve(p.path);
    if (!fs.existsSync(abs)) throw new Error(`File not found: ${abs}`);
    const { steps, source, files } = await discoverSeriesSteps(abs, execution.signal);
    const loadable = source === "single" ? steps.map((s) => ({ ...s, load: async () => (await loadMesh(abs, undefined, undefined, undefined, undefined, undefined, execution.signal)).model })) : steps;
    const table = await overSeries(files, loadable, (ahead) => frequencyResponseSeries(ahead, {
      variable: typeof p.variable === "string" ? p.variable : undefined,
      stressVariable: typeof p.stressVariable === "string" ? p.stressVariable : undefined,
      regions: Array.isArray(p.regions) ? (p.regions as string[]) : undefined,
      layout: p.layout,
      shear: p.shear === "tensor" || p.shear === "engineering" ? p.shear : undefined,
      eigenFrequencies: Array.isArray(p.eigenFrequencies) ? (p.eigenFrequencies as number[]) : undefined,
    }, execution.signal));
    const built = frequencyResponseRecipe(table);
    recipe = built.recipe;
    pairNotes = [...built.notes, ...table.flatMap((r) => r.notes)];
  } else {
    recipe = buildPlotPreset(args.preset, args.params);
  }
  if (!args.evaluate && !args.threshold && !args.differences) return { preset: args.preset, recipe, ...(pairNotes.length > 0 ? { notes: pairNotes } : {}) };
  const dataset = await runPlotWorker({ recipe, ...(args.cacheDir ? { cacheDir: path.resolve(args.cacheDir) } : {}) }, execution) as PlotDataset;
  if (args.outputPath) {
    const out = path.resolve(args.outputPath);
    if (path.extname(out).toLowerCase() !== ".csv") throw new Error("Plot numeric export requires a .csv path.");
    await writePlotCsv(out, dataset, execution.signal);
  }
  let threshold: ThresholdCheck[] | undefined;
  if (args.threshold) {
    const chosen = args.threshold.series ? dataset.series.filter(s => s.id === args.threshold!.series) : dataset.series;
    if (!chosen.length) throw new Error(`No evaluated series ${args.threshold.series}.`);
    threshold = chosen.map(s => checkThreshold(s, args.threshold!.limit, args.threshold!.direction));
  }
  let differences: SectionDifference[] | undefined;
  if (args.differences?.length) differences = args.differences.map(d => {
    const a = dataset.series.find(s => s.id === d.from), b = dataset.series.find(s => s.id === d.to);
    if (!a || !b) throw new Error(`No evaluated series ${!a ? d.from : d.to}.`);
    return sectionDifference(a, b);
  });
  let worstPart: { region: string; utilisation: number } | undefined;
  if (args.preset === "worstUtilisation") {
    let bestVal = -Infinity;
    for (const s of dataset.series) {
      for (const pt of s.points) {
        if (pt.y !== null && Number.isFinite(pt.y) && pt.y > bestVal) {
          bestVal = pt.y;
          worstPart = { region: s.name, utilisation: pt.y };
        }
      }
    }
  }
  const limit = Math.min(10000, Math.max(1, Math.floor(args.limit ?? 100)));
  return { preset: args.preset, recipe, ...(pairNotes.length > 0 ? { notes: pairNotes } : {}), ...(worstPart ? { worstPart } : {}), ...(dataset.comparisons ? { comparisons: dataset.comparisons } : {}), diagnostics: dataset.diagnostics, partial: dataset.partial, ...(threshold ? { threshold } : {}), ...(differences ? { differences: differences.map(d => ({ ...d, totalPoints: d.points.length, points: d.points.slice(0, limit) })) } : {}), outputPath: args.outputPath, jsonLimit: limit, series: dataset.series.map(s => ({ id: s.id, name: s.name, statistics: s.statistics, diagnostics: s.diagnostics, totalPoints: s.points.length, points: s.points.slice(0, limit) })) };
}

export async function problemPack(args: {
  meshPath: string;
  outputPath?: string;
  recipePath?: string;
  provenance?: string;
}): Promise<object> {
  const abs = path.resolve(args.meshPath);
  const dir = path.dirname(abs);
  const stem = meshStem(abs);
  const warnings: string[] = [];

  // The ops recipe: an explicit recipePath wins; else the conventional
  // `<stem>.ops.json` next to the mesh (what the sidebar's Save operations…
  // writes). Validated through parseOpsJson so a broken recipe is not bundled.
  let opsJson: string | undefined;
  const recipePath = args.recipePath
    ? path.resolve(args.recipePath)
    : path.join(dir, `${stem}.ops.json`);
  try {
    opsJson = fs.readFileSync(recipePath, "utf8");
  } catch (err) {
    if (args.recipePath) {
      throw new Error(
        `Cannot read recipe: ${err instanceof Error ? err.message : String(err)}`
      );
    }
  }
  if (opsJson !== undefined) {
    const parsed = parseOpsJson(opsJson);
    warnings.push(...parsed.warnings);
    if (parsed.operations.length === 0) {
      warnings.push(`Recipe ${path.basename(recipePath)} has no valid operations; not bundled.`);
      opsJson = undefined;
    }
  }

  let collected;
  try {
    collected = await collectProblemFiles(abs, opsJson, provenanceModeOf(args.provenance));
  } catch (err) {
    throw new Error(`Cannot read mesh: ${err instanceof Error ? err.message : String(err)}`);
  }
  const outputPath = args.outputPath
    ? path.resolve(args.outputPath)
    : path.join(dir, `${stem}.kratosproblem.zip`);
  fs.writeFileSync(outputPath, buildProblemZip(collected.manifest, collected.files));
  return {
    archivePath: outputPath,
    files: collected.files.map((f) => f.name),
    manifest: collected.manifest,
    warnings,
  };
}

export async function problemUnpack(args: {
  archivePath: string;
  destDir?: string;
  overwrite?: boolean;
}): Promise<object> {
  const abs = path.resolve(args.archivePath);
  const parsed = parseProblemZip(fs.readFileSync(abs));
  const warnings = [...parsed.warnings];
  const destDir = path.resolve(args.destDir ?? path.dirname(abs));

  // The manifest is archive metadata, not a problem file — don't extract it.
  const toWrite = parsed.entries.filter(
    (e) => e.name !== PROBLEM_MANIFEST_NAME && !e.name.endsWith("/")
  );
  const unsafe = toWrite.filter((e) => !isSafeEntryName(e.name));
  if (unsafe.length > 0) {
    warnings.push(`Skipped unsafe entry path(s): ${unsafe.map((e) => e.name).join(", ")}`);
  }
  const safe = toWrite.filter((e) => isSafeEntryName(e.name));
  if (safe.length === 0) throw new Error("The archive contains no extractable files.");

  if (!args.overwrite) {
    const conflicts = safe
      .map((e) => e.name)
      .filter((n) => fs.existsSync(path.join(destDir, n)));
    if (conflicts.length > 0) {
      throw new Error(
        `Refusing to overwrite existing file(s): ${conflicts.join(", ")}. ` +
          `Pass overwrite: true or a different destDir.`
      );
    }
  }
  fs.mkdirSync(destDir, { recursive: true });
  for (const entry of safe) {
    const target = path.join(destDir, entry.name);
    fs.mkdirSync(path.dirname(target), { recursive: true });
    fs.writeFileSync(target, entry.data);
    invalidateCache(target);
  }
  return {
    destDir,
    meshPath: parsed.mesh ? path.join(destDir, parsed.mesh) : undefined,
    // The extension replays this automatically on load; over MCP, apply it
    // with mesh_transform's recipePath.
    opsRecipePath: parsed.ops ? path.join(destDir, parsed.ops) : undefined,
    extracted: safe.map((e) => e.name),
    warnings,
  };
}

export async function meshPeriodic(args: PeriodicOptions & { path: string; outputPath?: string }, execution: PlotExecution = {}): Promise<object> {
  const { model } = await loadMesh(args.path, undefined, undefined, undefined, undefined, undefined, execution.signal);
  const report = await periodicNodes(model, args);
  if (args.outputPath) fs.writeFileSync(args.outputPath, 'slave,master\n' + report.pairs.map(p => `${p.slave},${p.master}`).join('\n') + '\n');
  return report;
}

export async function meshResample(args: ResampleOptions & ResampleSourceOptions & { path: string; outputPath: string; provenance?: string }): Promise<object> {
  return exportResampled(await sequenceSource(args.path,args),args,args.outputPath,undefined,provenanceModeOf(args.provenance));
}

export function artifactRevision(file: string): string | undefined {
  let fd: number | undefined;
  try {
    fd = fs.openSync(file, "r");
    const hash = createHash("sha256");
    const buffer = Buffer.allocUnsafe(1024 * 1024);
    let count: number;
    while ((count = fs.readSync(fd, buffer, 0, buffer.length, null)) > 0) hash.update(buffer.subarray(0, count));
    return `sha256:${hash.digest("hex")}`;
  } catch {
    return undefined;
  } finally {
    if (fd !== undefined) fs.closeSync(fd);
  }
}

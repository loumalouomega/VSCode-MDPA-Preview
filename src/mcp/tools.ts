import { fieldExtremes } from "../parser/fieldScalars";
import { topologyChecks } from "../parser/topologyChecks";
import { fieldCalcModel } from "../parser/fieldCalcHost";
import { describeExponents } from "../parser/fieldDimensions";
import { checkFormulaUnits, unitSentence } from "../parser/fieldCalcUnits";
import { openFoamCaseDir } from "../parser/openfoamCase";
import { listOpenFoamClouds } from "../parser/openfoamCloud";
import { preparedRestart, preparedValues } from "../problemtype/preparation";
import { loadShareReached } from "../problemtype/loadSteps";
import { checkRestart, resolveStateRestart, restartIdentity } from "../problemtype/restartFile";
import { computePartMeasures } from "../parser/partMeasuresHost";
import { measureName, PartMeasures } from "../parser/partMeasures";
import { discoverOutputs } from '../problemtype/outputDiscovery';
import { exportCaseResults, normalizeExportFormats } from "../problemtype/resultExport";
import { boundSteps, convergenceToCsv, summarizeConvergence, type ConvergenceStep } from '../problemtype/convergence';
import { convergenceSupportForCase, readConvergence } from '../problemtype/convergenceFile';
import { optimizationFormulation, optimizationSummaryToCsv, summarizeOptimization } from "../problemtype/optimization/summaryLog";
import { readOptimization } from "../problemtype/optimization/summaryLogFile";
import { compareThresholds } from "../problemtype/optimization/thresholdCompare";
import { buildOptimizedCad } from "../problemtype/optimization/cadExport";
import { romStatus } from "../problemtype/rom/romResults";
import { isRomCase, readRomResults } from "../problemtype/rom/romResultsFile";
import { runQuantity, runQuantityToCsv } from '../problemtype/runQuantity';
import { MonitorDefinition, monitorsToCsv, upsertMonitor, validateMonitor } from '../problemtype/monitors';
import { monitorPairPlot } from '../problemtype/monitorPair';
import { evaluateMonitors, readLiveMonitors, readMonitors, writeMonitors } from '../problemtype/monitorsFile';
import { runPlotWorker } from "../plotWorkerClient";
import { PLOT_CAPABILITIES, emptyPlotRecipe, validatePlotRecipe } from "../parser/plot/recipe";
import { buildPlotPreset, checkThreshold, sectionDifference, type SectionDifference, type ThresholdCheck } from "../parser/plot/presets";
import { writePlotCsv } from "../parser/plot/files";
import type { ImportOptions, PlotDataset, PlotExecution, PlotRecipe, PlotTable, PlotRunBinding } from "../parser/plot/types";
import type { PlotTimeCursorRequest, PlotRunResolution } from "../parser/plot/runs";
import type { PlotRunTargetRequest, PlotRunTarget } from "../parser/plot/navigation";
import { solverArgv } from '../problemtype/threadControl';
import { estimateTimeStep } from "../problemtype/timeStepEstimate";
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
 * The MCP tool handler core: path-based tools over the pure parser/problemtype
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
import { randomUUID } from "node:crypto";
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
import { segmentModel, SEGMENT_VARIABLE } from "../parser/segmentMesh";
import { compareMeshes } from "../parser/meshCompareHost";
import { compareFieldModel } from "../parser/meshCompareHost";
import { fieldUnitLabel } from "../parser/fieldDimensions";
import { DeriveSpec, DERIVE_KINDS, DERIVE_STANDALONE_KINDS, recordedDeriveParameters } from "../parser/deriveMesh";
import { GENERATOR_SHAPES, GeneratorShape, cadSurfaceOptionsFrom, CadSurfaceOptionsInput } from "../parser/kernelMeshes";
import { KERNEL_OP_KINDS, KernelOpKind } from "../parser/kernelOps";
import type { StreamSeeds } from "../parser/streamlines";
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
import { formulationRevolveAxis } from "../problemtype/revolveAxis";
import { probeCompanion } from "../problemtype/companionProbe";
import { companionExportDataset as runCompanionExportDataset, companionMeshConvert as runCompanionMeshConvert } from "../problemtype/companion";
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
import { CaseState, FieldSpec, JsonValue, MaterialAssignment, ProblemtypeRuntime, ProblemtypeSource } from "../problemtype/types";
import { CONTACT_FORMULATIONS, supportsContact } from "../problemtype/contact";
import { stageChoices, supportsStages } from "../problemtype/multistage";
import { BUILTIN_PROBLEMTYPES } from "../problemtype/builtins";
import { generateCase, subModelPartPaths } from "../problemtype/generate";
import { solverDocumentNames } from "../problemtype/documentNames";
import { preflightCase, rulePartFindings } from "../problemtype/preflight";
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
import { publishRecommendedSize, readHandoff } from "../problemtype/handoffFile";
import { handoffIdentity } from "../problemtype/handoff";
import { materializeExtraFileRefs, preparedNames, preparedApplications, preparedPythonModules, writePreparedCase, isRunIdentity, type PreparationRun } from "../problemtype/preparation";
import { planRunWorkspace, snapshotRunInputs } from "../problemtype/runWorkspace";
import { compareRuns } from "../problemtype/runCompare";
import { probeKratosApplications } from "../problemtype/kratosAppProbe";
import { describeMissingApplications } from "../problemtype/applications";
import { defaultCaseState, flattenValues } from "../problemtype/api";
import { adviseLinearSolver } from "../problemtype/solverAdvice";
import { adviseElementSize, adviseWavelengthSize } from "../problemtype/sizeAdvice";
import { unitOfField } from "../problemtype/materialCatalog";
import { runQuantityPlotRecipe } from "../problemtype/runQuantityPlot";
import { planCaseMesh } from "../problemtype/caseMesh";
import { resolveFieldSources } from "../problemtype/fieldSourceResolve";
import {
  BUILTIN_PRESETS,
  MaterialPreset,
  MaterialPresetSnapshot,
  findPreset,
  presetsForLaw,
  resolvePresetValues,
  serializePresetFile,
  snapshotOf,
  validateMaterialAssignment,
  materialContents,
} from "../problemtype/materialCatalog";
import {
  DEFAULT_MATERIAL_LIBRARY_PATHS,
  MaterialLibrary,
  discoverMaterialLibrary,
  importPresetFile,
} from "../problemtype/materialLibrary";
import { writeMdpa } from "../parser/writers/mdpaWriter";
import {
  caseFilePath,
  runFilePath,
  runLogPath,
  parseCaseJson,
  serializeCase,
} from "../problemtype/caseFile";
import { RunRecord, caseKeyFor, latestResultFile, stopMessage } from "../problemtype/runCore";
import { parseRunJson, reconcileStatus, serializeRun, sidecarFromRecord } from "../problemtype/runFile";
import {
  GUARD_TICK_MS,
  GuardId,
  evaluateGuards,
  guardStopSentence,
  plateauSeriesFromMonitorResults,
  readResidualSeries,
  validateGuardInput,
} from "../problemtype/runGuards";
import { EXECUTION_FILE, executionFilePath, type ExecutionArtifact, type ExecutionReceipt } from "../problemtype/runReceipt";
import {
  artifactRevision,
  collectExecutionArtifacts,
  executionReceiptForRun,
  executionState,
  readExecution,
  updateExecution,
  writeExecution,
  type OwnedRun,
} from "../problemtype/runReceiptWriter";
import { isPidAlive, processStartTicks, spawnRun, stopPid, stopRungFromOutcome } from "../problemtype/runProcess";
import { prepareStopSentinel, removeStopFile, writeStopFile } from "../problemtype/stopSentinel";
import { computeKratosEnv, defaultPythonPath, resolveKratosInstall } from "../problemtype/kratosEnv";
import {
  PROBLEM_MANIFEST_NAME,
  buildProblemZip,
  parseProblemZip,
  isSafeEntryName,
} from "../parser/problemZip";
import { collectProblemFiles } from "../problemFiles";
import { planWindTunnel, summarizePlan, unitScale } from "../problemtype/windTunnel/plan";
import { planTunnelBodies } from "../problemtype/windTunnel/bodies";
import type { WindTunnelParams, WindTunnelPlan } from "../problemtype/windTunnel/plan";
import { runWindTunnel } from "../problemtype/windTunnel/run";
import { windTunnelCase } from "../problemtype/windTunnel/caseState";
import { maxOf, minOf } from "../parser/arrayExtent";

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

function invalidateCache(fsPath: string): void {
  meshCache.delete(path.resolve(fsPath));
}

/** Throws the error every cancelled MCP request surfaces (matched by /cancelled/ in tests). */
function throwIfCancelled(signal: AbortSignal | undefined): void {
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
function evaluatedRules(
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
  const infoRevolve = args.revolveAbout ?? formulationDefaultRevolve(args.path);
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
    ...(infoRevolve && !args.revolveAbout ? { revolveAboutSource: "case formulation" } : {}),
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

/**
 * The revolution axis named by the mesh's saved case formulation, when the
 * caller did not pass one (roadmap item 44 tail): the axisymmetric
 * formulations above each imply their axis in Kratos' own sources (see
 * `formulationRevolveAxis`). `undefined` when there is no case file, the
 * problemtype is not a built-in, or the formulation is not axisymmetric —
 * the caller then keeps its plain reading, never a guessed axis.
 */
function formulationDefaultRevolve(meshPath: string): "x" | "y" | undefined {
  const read = readState({ meshPath });
  const state = read.state;
  if (!state) return undefined;
  const runtime = BUILTIN_PROBLEMTYPES.find((r) => r.decl.id === state.problemtypeId);
  if (!runtime) return undefined;
  return formulationRevolveAxis(runtime.decl.id, flattenValues(runtime.decl, state));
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
  const fromFormulation = args.revolveAbout === undefined ? formulationDefaultRevolve(args.path) : undefined;
  const revolveAbout = args.revolveAbout ?? fromFormulation;
  const integrals = await integrateFields(model, args.variables ?? [], [], { revolveAbout });
  return {
    path: args.path,
    ...(fromFormulation ? { revolveAboutSource: "case formulation" } : {}),
    frame:
      revolveAbout === undefined
        ? "plane integral (cell area/length weighted, NOT revolved)"
        : `revolved about ${revolveAbout}${fromFormulation ? " (axis named by the case formulation)" : ""} (each cell weighted by 2*pi*r, Nodal fields by lumped nodal weights; planar xy mesh)`,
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
  const flowRevolve = args.revolveAbout ?? formulationDefaultRevolve(args.path);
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
    return { path: path.resolve(args.path), summary: describeFlowBalance(result), ...result, ...(flowRevolve && !args.revolveAbout ? { revolveAboutSource: "case formulation" } : {}), outputPath: written };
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
    ...(flowRevolve && !args.revolveAbout ? { revolveAboutSource: "case formulation" } : {}),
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
): Promise<{ model: MdpaModel; operations: { op: string; label: string }[]; outcomes: { op: string; label: string; noop: boolean; message?: string }[] }> {
  let model = start;
  const outcomes: { op: string; label: string; noop: boolean; message?: string }[] = [];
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
    outcomes.push({ op: rec.op, label: OP_LABELS[rec.op], noop: out.noop === true, message: out.message });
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
  if (args.kind === "slice") {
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
    if (!args.variable) throw new Error(`${args.kind === "pathlines" ? "Pathlines" : "Streamlines"} need a \`variable\` (a Nodal vector field).`);
    const given = [args.seedPoints, args.seedLine, args.seedPlane, args.seedPart, args.seedPartFaces].filter((x) => x !== undefined).length;
    if (given !== 1) throw new Error("Give exactly one of seedPoints, seedLine, seedPlane, seedPart and seedPartFaces.");
    const seeds: StreamSeeds = args.seedPoints
      ? { kind: "points", points: args.seedPoints.map((p) => triple(p, "every seed point")) }
      : args.seedLine
        ? { kind: "line", from: triple(args.seedLine.from, "seedLine.from"), to: triple(args.seedLine.to, "seedLine.to"), count: args.seedLine.count }
        : args.seedPlane
          ? { kind: "plane", origin: triple(args.seedPlane.origin, "seedPlane.origin"), u: triple(args.seedPlane.u, "seedPlane.u"), v: triple(args.seedPlane.v, "seedPlane.v"), nu: args.seedPlane.nu, nv: args.seedPlane.nv }
          : args.seedPartFaces
            ? { kind: "partFaces", path: args.seedPartFaces.path, count: args.seedPartFaces.count, seed: args.seedPartFaces.seed }
            : { kind: "part", path: args.seedPart! };
    if (args.kind === "pathlines") {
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
    { type: "engineStatus", state: { meshio: "idle", mmg: "idle", pyodide: "idle" } },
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
    windTunnel: {
      tools: ["wind_tunnel_plan", "wind_tunnel_generate"],
      modes: ["bodyFitted", "embedded"],
      ground: ["free", "slip", "noslip", "moving"],
      turbulence: ["none", "k_epsilon", "k_omega", "k_omega_sst"],
      frame: "flow along +X, up along +Z",
      wallLayer: "stretched tetrahedra from an anisotropic metric (remesh mode \"wall\"), not prisms",
      limits: "the carve follows a sharp edge to about 1% of the body length; the report states the measured gap",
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
  if (args.preset === "monitorPair") {
    // The only async preset: both monitors are evaluated first (a mesh read),
    // then paired into an inline recipe the shared tail can run like any other.
    // Without `evaluate` the paired recipe is returned as-is for plot_dataset.
    const p = (args.params ?? {}) as { path?: unknown; monitorA?: unknown; monitorB?: unknown; basis?: unknown; title?: unknown };
    if (typeof p.path !== "string" || !p.path) throw new Error("monitorPair needs params.path (mesh or result file).");
    const { monitor: monitorA, problem: problemA } = validateMonitor(p.monitorA);
    if (problemA || !monitorA) throw new Error(problemA ?? "monitorPair needs params.monitorA (a monitor definition).");
    const { monitor: monitorB, problem: problemB } = validateMonitor(p.monitorB);
    if (problemB || !monitorB) throw new Error(problemB ?? "monitorPair needs params.monitorB (a monitor definition).");
    const basis = p.basis === undefined ? "step" : p.basis;
    if (basis !== "step" && basis !== "time") throw new Error(`monitorPair basis must be "step" or "time", not ${JSON.stringify(p.basis)}.`);
    const title = p.title === undefined ? undefined : String(p.title);
    const evaluation = await evaluateMonitors(p.path, [monitorA, monitorB], { signal: execution.signal });
    const ra = evaluation.results.find((r) => r.def.id === monitorA.id);
    const rb = evaluation.results.find((r) => r.def.id === monitorB.id);
    if (!ra || !rb) throw new Error(`One of the monitors evaluated to nothing (${evaluation.results.map((r) => r.def.id).join(", ") || "none"} came back).`);
    const paired = monitorPairPlot(ra, rb, { basis, title });
    recipe = paired.recipe;
    pairNotes = [...evaluation.notes, ...paired.notes];
  } else if (args.preset === "frequencyResponse") {
    // Async like monitorPair: the sweep frames are evaluated first, then the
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

// --- problemtype catalog ------------------------------------------------------

export interface CatalogEntry {
  runtime?: ProblemtypeRuntime;
  source: ProblemtypeSource;
  error?: string;
  fileName?: string;
}

/**
 * Built-ins plus workspace-authored problemtypes. For each dir the scan mirrors
 * the extension's convention: `<dir>/.kratos/problemtypes/*.{js,py}` when that
 * folder exists, else `<dir>/*.{js,py}` (so a problemtypes folder can be passed
 * directly). Load failures become entries carrying `error`.
 */
export async function loadProblemtypeCatalog(workspaceDirs?: string[]): Promise<CatalogEntry[]> {
  const entries: CatalogEntry[] = BUILTIN_PROBLEMTYPES.map((runtime) => ({
    runtime,
    source: runtime.source,
  }));
  for (const dir of workspaceDirs ?? []) {
    const conventional = path.join(dir, ".kratos", "problemtypes");
    const scanDir = fs.existsSync(conventional) ? conventional : dir;
    let names: string[];
    try {
      names = fs.readdirSync(scanDir);
    } catch {
      continue;
    }
    for (const name of names) {
      if (!name.endsWith(".js") && !name.endsWith(".py")) continue;
      const file = path.join(scanDir, name);
      const source: ProblemtypeSource = name.endsWith(".py") ? "py" : "js";
      try {
        const code = fs.readFileSync(file, "utf8");
        let runtimes: ProblemtypeRuntime[];
        if (source === "js") {
          const { loadJsProblemtypes } = await import("../problemtype/jsLoader");
          runtimes = loadJsProblemtypes(code, name);
        } else {
          const { loadPyProblemtypes } = await import("../problemtype/pyRuntime");
          runtimes = await loadPyProblemtypes(code, name);
        }
        entries.push(...runtimes.map((runtime) => ({ runtime, source, fileName: name })));
      } catch (err) {
        entries.push({
          source,
          error: err instanceof Error ? err.message : String(err),
          fileName: name,
        });
      }
    }
  }
  return entries;
}

/**
 * The driver the case was last generated with, from its preparation record. A
 * record from before a problemtype could name its own, or no record at all, means
 * the single-physics default.
 */
function generatedDriverScript(caseDir: string): string {
  return preparedNames(caseDir).driverScript;
}

async function resolveRuntime(
  id: string,
  workspaceDirs?: string[]
): Promise<ProblemtypeRuntime> {
  const catalog = await loadProblemtypeCatalog(workspaceDirs);
  const entry = catalog.find((e) => e.runtime?.decl.id === id);
  if (!entry?.runtime) {
    const known = catalog.filter((e) => e.runtime).map((e) => e.runtime!.decl.id);
    throw new Error(`Unknown problemtype "${id}". Available: ${known.join(", ")}`);
  }
  return entry.runtime;
}

export async function problemtypeList(args: {
  workspaceDirs?: string[];
}): Promise<object> {
  const catalog = await loadProblemtypeCatalog(args.workspaceDirs);
  return {
    problemtypes: catalog.map((e) => ({
      id: e.runtime?.decl.id,
      name: e.runtime?.decl.name,
      description: e.runtime?.decl.description,
      family: e.runtime?.decl.family,
      domains: e.runtime?.decl.domains?.map((d) => ({ id: d.id, label: d.label, mdpaSuffix: d.mdpaSuffix, materialsFileName: d.materialsFileName })),
      source: e.source,
      fileName: e.fileName,
      error: e.error,
    })),
  };
}

export async function problemtypeDescribe(args: {
  problemtype: string;
  workspaceDirs?: string[];
}): Promise<object> {
  const runtime = await resolveRuntime(args.problemtype, args.workspaceDirs);
  // The declaration is JSON-able by design; the default CaseState is the
  // skeleton a client edits and feeds to case_write_state / case_generate.
  // The unit each numeric field really takes (a declared `unit`, a bracket in the label or a known Kratos
  // variable), so a client can write `10[mm]` or a parameter expression knowing what it will be converted to.
  const unitsOf = (fields: readonly FieldSpec[] | undefined): Record<string, string> => {
    const out: Record<string, string> = {};
    for (const f of fields ?? []) {
      if (f.type !== "number" && f.type !== "int" && f.type !== "vector3") continue;
      const u = unitOfField(f);
      if (u) out[f.id] = u;
    }
    return out;
  };
  const d = runtime.decl;
  const fieldUnits = {
    sections: Object.fromEntries(d.sections.map((x) => [x.id, unitsOf(x.fields)])),
    conditions: Object.fromEntries(d.conditions.map((c) => [c.id, unitsOf(c.fields)])),
    materialLaws: Object.fromEntries(d.materialLaws.map((l) => [l.id, unitsOf(l.variables)])),
  };
  // Roadmap item 56: which assignment fields take a Kratos function of x/y/z/t
  // and which take a time table, so a client authors values the solver parses.
  const temporalFields = Object.fromEntries(
    d.conditions
      .map((c) => {
        const functions = (c.fields ?? []).filter((f) => f.temporal && (f.type === "number" || f.type === "int" || f.type === "vector3")).map((f) => f.id);
        const tables = (c.fields ?? []).filter((f) => f.table && (f.type === "number" || f.type === "int" || f.type === "vector3")).map((f) => f.id);
        return functions.length > 0 || tables.length > 0 ? [c.id, { functions, tables }] : undefined;
      })
      .filter((x) => x !== undefined)
  );
  // Roadmap item 58: initial conditions also take a field source,
  // `{"fieldSource": {"file", "field", "match": "same"|"spatial", ...}}`, written as NodalData in the case mesh.
  const initialFromField = d.conditions
    .filter((c) => c.category === "initial")
    .map((c) => c.id);
  return {
    declaration: runtime.decl,
    defaultState: defaultCaseState(runtime.decl),
    solverDocuments: solverDocumentNames(runtime.decl),
    fieldUnits,
    ...(Object.keys(temporalFields).length > 0 ? { temporalFields } : {}),
    ...(initialFromField.length > 0 ? { initialFromField } : {}),
    ...(supportsContact(d.id)
      ? {
          contactFormulations: [...CONTACT_FORMULATIONS],
          contact: "CaseState.contact.pairs author structural contact (roadmap item 55): each pair {slave, master, formulation: tie|frictionless|frictional|penalty, frictionCoefficient?, tieVariable?, staticCondensation?, searchFactor?}. Generate writes solver_settings.contact_settings (mortar_type) and processes.contact_process_list; eigenvalue, harmonic and MPI-parallel cases are refused.",
        }
      : {}),
    ...(supportsStages(d.id)
      ? {
          stages: {
            note: "CaseState.stages (at least two) run in order on one shared model (roadmap item 57): each {label?, solverType?, analysisType?, startTime?, endTime?, activeConditions?: conditionId[], output?: {controlType, interval}}; an absent key inherits the case's. Each stage writes vtk_output_<label>/. CaseState.stageCheckpoints saves between stages. Restart, contact, MPI, eigenvalue and harmonic cases are refused.",
            choices: Object.fromEntries(stageChoices(d.id).map((c) => [c.key, { field: c.field, values: [...c.options] }])),
          },
        }
      : {}),
    expressions: "Numeric and vector3 fields accept a number, a unit-suffixed value (10[mm], 20[degC]) or an expression over the case's `parameters` table ({name, expr} entries in the case state); they are resolved to numbers in the field's unit at generation.",
  };
}

// --- case tools ---------------------------------------------------------------

/** Normalizes an inline state object / case file into a CaseState (+ warnings). */
function readState(args: {
  meshPath: string;
  state?: unknown;
  casePath?: string;
}): { state?: CaseState; warnings: string[]; from: string } {
  if (args.state !== undefined) {
    const parsed = parseCaseJson(JSON.stringify(args.state));
    return { state: parsed.state, warnings: parsed.warnings, from: "inline state" };
  }
  const casePath = args.casePath ?? caseFilePath(args.meshPath);
  let text: string;
  try {
    text = fs.readFileSync(casePath, "utf8");
  } catch {
    return { warnings: [], from: casePath };
  }
  const parsed = parseCaseJson(text);
  return { state: parsed.state, warnings: parsed.warnings, from: casePath };
}

export async function caseValidate(args: {
  meshPath: string;
  problemtype?: string;
  state?: unknown;
  casePath?: string;
  workspaceDirs?: string[];
  /** Run the mesh-quality checks (default true). */
  quality?: boolean;
  /** Skip the quality checks above this many cells (default 200 000). */
  qualityMaxElements?: number;
  /** Also ask the configured Python which required Kratos applications it cannot import. */
  checkInstall?: boolean;
  python?: string;
  installPath?: string;
  extraEnv?: Record<string, string>;
  /** Wave resolution rule inputs (never inferred from the case): a wavelength, or a frequency with a wave speed. */
  wavelength?: number;
  frequency?: number;
  waveSpeed?: number;
  /** Points per wavelength for the rule h <= lambda / n (default 5). */
  pointsPerWavelength?: number;
}, execution: PlotExecution = {}): Promise<object> {
  const { model } = await loadMesh(args.meshPath, undefined, undefined, undefined, undefined, undefined, execution.signal);
  const { state, warnings, from } = readState(args);
  if (!state) {
    throw new Error(
      `No usable case state (${from}). ${warnings.join(" ")} ` +
        `Pass \`state\` inline or write one with case_write_state.`
    );
  }
  const ptId = args.problemtype ?? state.problemtypeId;
  const runtime = await resolveRuntime(ptId, args.workspaceDirs);
  // One rulebook with the sidebar's Preflight card: a dry run of the generator
  // plus the structural, entity, Properties and mesh-quality checks.
  const restartCheck = checkRestart(path.dirname(path.resolve(args.meshPath)), meshStem(args.meshPath), path.resolve(args.meshPath), state);
  // Rule-defined SubModelParts (roadmap item 66): the sidecar rules evaluated
  // against this model. An empty rule is an error finding (the case refuses
  // to generate); a missing one only warns.
  const ruleEval = evaluatedRules(model, args.meshPath);
  warnings.push(...ruleEval.warnings);
  const report = await preflightCase(runtime, model, restartCheck.state, meshStem(args.meshPath), {
    restartProblems: restartCheck.problems,
    isMdpaSource: meshExtname(args.meshPath) === ".mdpa",
    quality: args.quality,
    qualityMaxElements: args.qualityMaxElements,
    // The handoff receipt beside an exported CAD mesh: Part/group coverage,
    // staleness after a remesh, and the export's units.
    handoff: readHandoff(args.meshPath),
    ruleParts: [
      ...ruleEval.empty.map((e) => ({ path: e.path, status: "empty" as const, reason: e.reason })),
      ...ruleEval.missing.map((m) => ({ path: m.path, status: "missing" as const })),
    ],
  });
  let install: object | undefined;
  if (args.checkInstall && report.applications) {
    let installPath = args.installPath ?? "";
    if (installPath) installPath = resolveKratosInstall(installPath, fs.existsSync, process.platform).root ?? installPath;
    const envDelta = computeKratosEnv({
      platform: process.platform,
      installPath,
      extraEnv: args.extraEnv ?? {},
      base: process.env as Record<string, string>,
    });
    const probe = await probeKratosApplications({
      python: args.python || defaultPythonPath(process.platform),
      envDelta,
      applications: report.applications,
      modules: report.pythonModules ?? [],
    });
    install = {
      checked: probe.unavailable === undefined,
      missingApplications: probe.missing,
      ...(probe.unavailable ? { unavailable: probe.unavailable } : {}),
      ...(probe.missing.length > 0 ? { message: describeMissingApplications(probe.missing) } : {}),
    };
  }
  const solverInfo = adviseLinearSolver(runtime.decl.id, flattenValues(runtime.decl, state), model.nodeIds.length, model.is3D);
  // Initial conditions sampled from a field (roadmap item 58): mapping
  // statistics without writing anything, so a missing file, an unknown field
  // or an uncovered part is an `issue` here, not a surprise at Generate.
  let fieldSources: import("../problemtype/fieldSourceResolve").FieldSourceStat[] | undefined;
  let fieldSourceIssues: string[] = [];
  try {
    const { dryRunFieldSources } = await import("../problemtype/fieldSourceResolve");
    fieldSources = await dryRunFieldSources(path.dirname(path.resolve(args.meshPath)), model, state, runtime.decl);
  } catch (err) {
    fieldSourceIssues = [err instanceof Error ? err.message : String(err)];
  }
  const issues = [...report.findings.filter((f) => f.severity === "error").map((f) => f.message), ...fieldSourceIssues];
  const handoffRead = readHandoff(args.meshPath);
  const { suggestHandoffAssignments } = await import("../problemtype/handoffSuggestions");
  const handoffSuggestions = suggestHandoffAssignments(
    handoffRead.manifest,
    runtime.decl,
    model,
    restartCheck.state,
    loadMaterialLibrary(args.workspaceDirs).presets
  );
  return {
    ok: report.ok && fieldSourceIssues.length === 0,
    problemtype: ptId,
    source: from,
    warnings,
    ...(solverInfo
      ? { solver: { resolved: solverInfo.kind === "automatic" ? "automatic" : solverInfo.name, dofs: solverInfo.dofs ?? null, why: solverInfo.why } }
      : {}),
    ...(report.applications ? { applications: report.applications } : {}),
    ...(install ? { install } : {}),
    // Errors only: a case with none generates. Warnings and info are advisories.
    issues,
    advisories: report.findings.filter((f) => f.severity !== "error").map((f) => f.message),
    counts: { ...report.counts, error: report.counts.error + fieldSourceIssues.length },
    findings: [
      ...report.findings,
      ...fieldSourceIssues.map((message) => ({ severity: "error" as const, code: "field-source", message })),
    ],
    // Paths the additional settings override (roadmap item 80); empty when none.
    overrides: report.overrides ?? [],
    ...(handoffSuggestions.suggestions.length > 0 || handoffSuggestions.unusedRoles.length > 0
      ? { handoffSuggestions }
      : {}),
    // Recommended element size and the inputs it came from; absent when the problemtype has no defensible rule.
    ...(() => {
      const a = adviseElementSize(runtime.decl.id, flattenValues(runtime.decl, state), state.materials, model.bounds.min, model.bounds.max);
      return a ? { sizeAdvice: a } : {};
    })(),
    // Wave resolution rule, only when the caller supplied its inputs.
    ...(() => {
      const w = adviseWavelengthSize(
        { wavelength: args.wavelength, frequency: args.frequency, waveSpeed: args.waveSpeed },
        args.pointsPerWavelength
      );
      return w ? { wavelengthAdvice: w } : {};
    })(),
    // Per assignment: every property of its law, marked provided / preset /
    // defaulted / missing, from the same rulebook generation uses.
    materialContents: state.materials.flatMap((m) => {
      const law = runtime.decl.materialLaws.find((l) => l.id === m.lawId);
      return law ? [{ smpPath: m.smpPath, lawId: m.lawId, law: law.name || law.id, rows: materialContents(law, m.values, m.preset) }] : [];
    }),
    ...(fieldSources && fieldSources.length > 0 ? { fieldSources } : {}),
    state,
  };
}

export async function caseWriteState(args: {
  meshPath: string;
  state: unknown;
}): Promise<object> {
  // Round-trip through the tolerant parser so malformed pieces degrade to
  // defaults with warnings instead of writing garbage the sidebar chokes on.
  const parsed = parseCaseJson(JSON.stringify(args.state));
  if (!parsed.state) {
    throw new Error(`Invalid case state: ${parsed.warnings.join(" ") || "unrecognized shape."}`);
  }
  const casePath = caseFilePath(args.meshPath);
  fs.writeFileSync(casePath, serializeCase(parsed.state));
  return { casePath, warnings: parsed.warnings };
}

/** The inputs of a virtual wind tunnel, as the MCP tools and the wizard pass them. */
export interface WindTunnelRequest extends WindTunnelParams {
  /** The body surface file (STL, OBJ, PLY, or any mesh with a surface). Not used with `bodies`. */
  bodyPath?: string;
}

async function planFromRequest(args: WindTunnelRequest, signal?: AbortSignal): Promise<WindTunnelPlan> {
  if (!args || !args.flow || !(Number(args.flow.speed) > 0)) throw new Error("flow.speed (m/s) is required and must be above zero.");
  if (args.bodies !== undefined) {
    if (!Array.isArray(args.bodies) || args.bodies.length === 0) throw new Error("bodies needs at least one entry with a path.");
    const models: MdpaModel[] = [];
    for (const b of args.bodies) {
      if (!b || typeof b.path !== "string" || !b.path) throw new Error("Every body needs a path.");
      // eslint-disable-next-line no-await-in-loop
      const src = await loadMesh(b.path, undefined, undefined, undefined, undefined, undefined, signal);
      models.push(src.model);
    }
    return planTunnelBodies({ ...args, flow: args.flow }, models, (spec) => unitScale(spec.unit));
  }
  if (typeof args.bodyPath !== "string" || !args.bodyPath) throw new Error("bodyPath is required.");
  const src = await loadMesh(args.bodyPath, undefined, undefined, undefined, undefined, undefined, signal);
  return planWindTunnel({ ...args, flow: args.flow }, src.model);
}

/**
 * What a virtual wind tunnel would be and cost, without meshing anything:
 * the body as measured, the tunnel, the boundary layer, the sizes, the
 * expected tetrahedra and the steps. Read-only.
 */
export async function windTunnelPlanTool(args: WindTunnelRequest, execution: PlotExecution = {}): Promise<object> {
  const plan = await planFromRequest(args, execution.signal);
  return { ...summarizePlan(plan), case: windTunnelCase(plan).notes };
}

/**
 * Builds the tunnel: mesh, prepared case state and report, written to
 * `outputFolder`. Refuses to overwrite existing files unless `overwrite`.
 * With `generateCase` it also writes the solver files (ProjectParameters.json,
 * materials, MainKratos.py) through the same path `case_generate` uses.
 */
export async function windTunnelGenerate(
  args: WindTunnelRequest & { outputFolder: string; stem?: string; overwrite?: boolean; generateCase?: boolean },
  execution: PlotExecution = {}
): Promise<object> {
  const plan = await planFromRequest(args, execution.signal);
  if (plan.errors.length > 0) throw new Error(`The tunnel cannot be built:\n- ${plan.errors.join("\n- ")}`);
  if (!args.outputFolder) throw new Error("outputFolder is required.");
  const stem = (args.stem ?? "tunnel").replace(/[^A-Za-z0-9_.-]/g, "_");
  const folder = path.resolve(args.outputFolder);
  const clash = [`${stem}.mdpa`, `${stem}_body.stl`, `${stem}.kratosvwt.json`, `${stem}.kratoscase.json`].filter((f) => fs.existsSync(path.join(folder, f)));
  if (clash.length > 0 && !args.overwrite) {
    throw new Error(`${clash.join(", ")} already exist in ${folder}. Pass overwrite: true to replace them, or choose another folder or stem.`);
  }
  const done = (stepIndex: number, steps: number, label: string): void => execution.progress?.(stepIndex, steps, label);
  const result = await runWindTunnel(plan, {
    folder,
    stem,
    signal: execution.signal,
    onProgress: (p) => done(p.stepIndex, p.steps, p.message ? `${p.label}: ${p.message}` : p.label),
  });
  const out: Record<string, unknown> = {
    files: result.files,
    report: { ...result.report, log: result.report.log.slice(-12) },
    problemtype: result.case.problemtypeId,
    caseNotes: result.case.notes,
  };
  if (args.generateCase) {
    out.generated = await caseGenerate({ meshPath: result.files.mesh, problemtype: result.case.problemtypeId }, execution);
  }
  return out;
}

export async function caseGenerate(args: {
  meshPath: string;
  problemtype?: string;
  state?: unknown;
  casePath?: string;
  workspaceDirs?: string[];
  /** Apply suggested condition and material assignments from `<mesh>.handoff.json` (roadmap item 72). */
  applyHandoffSuggestions?: boolean;
  /** Recorded in kkss-preparation-v1.json when the case is prepared inside an isolated run. */
  run?: PreparationRun;
}, execution: PlotExecution = {}): Promise<object> {
  const ext = meshExtname(args.meshPath);
  // .mdpa is the native format and lives outside SUPPORTED_MESH_EXTENSIONS
  // (the meshio++-plus-native-preview list), so it is accepted explicitly.
  if (ext !== ".mdpa" && !SUPPORTED_MESH_EXTENSIONS.includes(ext)) {
    throw new Error(
      `Unsupported mesh format "${ext}". Supported: .mdpa, ${SUPPORTED_MESH_EXTENSIONS.join(", ")}`
    );
  }
  const src = await loadMesh(args.meshPath, undefined, undefined, undefined, undefined, undefined, execution.signal);
  const read = readState(args);
  const warnings = [...read.warnings];
  // Rule-defined SubModelParts (roadmap item 66): an empty rule keeps its old
  // ids and refuses generation, the same verdict `case_validate` reports.
  const ruleEval = evaluatedRules(src.model, args.meshPath);
  warnings.push(...ruleEval.warnings);
  for (const m of ruleEval.missing) {
    warnings.push(`Rule "${m.path}" names a SubModelPart that is not in the mesh — the rule was kept.`);
  }
  if (ruleEval.empty.length > 0) {
    const lines = ruleEval.empty.map((e) => `- Rule-defined SubModelPart "${e.path}" matched nothing (${e.reason}) — its previous ids were kept.`);
    throw new Error(`Case generation refused:\n${lines.join("\n")}`);
  }
  let state = read.state;
  let runtime: ProblemtypeRuntime;
  if (state) {
    runtime = await resolveRuntime(args.problemtype ?? state.problemtypeId, args.workspaceDirs);
  } else if (args.problemtype) {
    runtime = await resolveRuntime(args.problemtype, args.workspaceDirs);
    state = defaultCaseState(runtime.decl);
    warnings.push(`No case state (${read.from}); generated with "${runtime.decl.id}" defaults.`);
  } else {
    throw new Error(
      `No case state (${read.from}) and no \`problemtype\` given — pass one or the other.`
    );
  }
  let appliedHandoff:
    | { applied: unknown[]; skipped: string[]; unusedRoles: unknown[] }
    | undefined;
  if (args.applyHandoffSuggestions) {
    const handoffRead = readHandoff(args.meshPath);
    const {
      suggestHandoffAssignments,
      applyHandoffSuggestions: applySuggestions,
    } = await import("../problemtype/handoffSuggestions");
    const report = suggestHandoffAssignments(
      handoffRead.manifest,
      runtime.decl,
      src.model,
      state,
      loadMaterialLibrary(args.workspaceDirs).presets
    );
    const res = applySuggestions(state, runtime.decl, report);
    state = res.state;
    appliedHandoff = {
      applied: res.applied,
      skipped: res.skipped,
      unusedRoles: report.unusedRoles,
    };
  }
  const caseDir = path.dirname(path.resolve(args.meshPath));
  // meshStem, not basename+extname: the latter yields `case.post` for a
  // `case.post.msh` source and the next join would double the suffix.
  const stem = meshStem(args.meshPath);
  // Shared with PtController.generate: an .mdpa source is referenced directly
  // unless the mesh-name adaptation renames a block, while any other source
  // is always converted to a `<stem>_case.mdpa` case mesh.
  const plan = planCaseMesh(runtime, src.model, state, stem, ext === ".mdpa");
  // Initial conditions sampled from a field live in the case mesh's NodalData
  // (roadmap item 58): resolve them before the mesh is written, so the written
  // `<stem>_case.mdpa` carries the sampled values and the source is never read
  // again at run time. The Assign processes for those assignments are omitted
  // by generateCase itself.
  const fieldResolved = await resolveFieldSources(caseDir, plan.caseModel, state, runtime.decl);
  const caseModel = fieldResolved.model;
  const caseStem = plan.caseStem;
  const written: string[] = [];
  if (plan.shouldWriteMesh) {
    const adaptedPath = path.join(caseDir, `${caseStem}.mdpa`);
    fs.writeFileSync(
      adaptedPath,
      writeMdpa(caseModel, { sourceText: ext === ".mdpa" ? src.sourceText : undefined })
    );
    invalidateCache(adaptedPath);
    written.push(adaptedPath);
  }
  // A coupled problemtype writes one sliced mesh per physics domain instead.
  const domainPaths: string[] = [];
  for (const dm of plan.domainMeshes) {
    const domainPath = path.join(caseDir, `${dm.stem}.mdpa`);
    fs.writeFileSync(domainPath, writeMdpa(dm.model));
    invalidateCache(domainPath);
    written.push(domainPath);
    domainPaths.push(domainPath);
  }
  // A problemtype whose solver reads several named mesh files (DEM,
  // roadmap item 69) writes its split slices the same way.
  for (const dm of plan.splitMeshes) {
    const splitPath = path.join(caseDir, `${dm.stem}.mdpa`);
    fs.writeFileSync(splitPath, writeMdpa(dm.model));
    invalidateCache(splitPath);
    written.push(splitPath);
    domainPaths.push(splitPath);
  }
  // Checked against the mesh this case will read, before the solver files are written.
  state = resolveStateRestart(caseDir, state, domainPaths[0] ?? path.join(caseDir, `${caseStem}.mdpa`));
  const monitors = readMonitors(args.meshPath).parsed.monitors;
  const out = await generateCase(runtime, caseModel, state, caseStem, { monitors });
  // Referenced files (custom .clu, item 69 tails) join the extra files
  // before the preparation record hashes them.
  materializeExtraFileRefs(out, caseDir);
  const handoff = readHandoff(args.meshPath);
  // The CAD export this mesh came from, when it left a handoff beside it:
  // identity only, so the chain stays checkable without a path in the record.
  // A manifest that records no source revision is not turned into a claim.
  const identity = handoff.manifest ? handoffIdentity(handoff.manifest) : undefined;
  const prepared = writePreparedCase({ directory: caseDir, sourcePath: args.meshPath, restart: restartIdentity(caseDir, state),
    solverMeshPath: domainPaths[0] ?? path.join(caseDir, `${caseStem}.mdpa`), runtime, state, generated: out,
    warnings: [...warnings, ...plan.warnings, ...fieldResolved.warnings], extraMeshPaths: domainPaths.slice(1), ...(args.run ? { run: args.run } : {}),
    ...(identity ? { handoff: identity } : {}),
    ...(fieldResolved.stats.length > 0 ? { fieldSources: fieldResolved.stats.map((s) => ({ file: s.file.split(/[\\/]/).pop() ?? s.file, revision: s.revision, field: s.sourceField, match: s.match, covered: s.covered, total: s.total })) } : {}) });
  written.push(...prepared.written);
  // Publish the physics-based size advice into the CAD handoff beside the
  // mesh (roadmap item 33 remainder); merged, never fabricated.
  const handoffRecommendedSize = out.recommendedSize
    ? {
        value: out.recommendedSize.firstCellHeight,
        rule: out.recommendedSize.rule,
        ...publishRecommendedSize(args.meshPath, { value: out.recommendedSize.firstCellHeight, rule: out.recommendedSize.rule }),
      }
    : undefined;
  if (handoffRecommendedSize?.published) written.push(args.meshPath + ".handoff.json");
  warnings.push(...plan.warnings, ...fieldResolved.warnings, ...out.warnings);
  return {
    written,
    problemtype: runtime.decl.id,
    primaryDocument: out.primaryDocumentName,
    driverScript: out.driverScriptName,
    domainSize: plan.domainSize,
    renames: plan.renames,
    ...(plan.splitMeshes.length > 0 ? { splitMeshes: plan.splitMeshes.map((m) => m.stem) } : {}),
    warnings,
    preparation: prepared.preparation,
    ...(fieldResolved.stats.length > 0 ? { fieldSources: fieldResolved.stats } : {}),
    ...(out.additionalSettings ? { additionalSettings: out.additionalSettings } : {}),
    ...(appliedHandoff ? { appliedHandoffSuggestions: appliedHandoff } : {}),
    ...(handoffRecommendedSize ? { handoffRecommendedSize } : {}),
  };
}

// --- material presets ---------------------------------------------------------

/**
 * The catalog: the shipped rows plus every workspace library file. Built-ins
 * first, so a user row that reuses a built-in id is the one the list reports
 * twice rather than silently shadowing it — `origin` and `file` say which is
 * which, and a case that copied a built-in keeps working either way.
 */
function loadMaterialLibrary(workspaceDirs?: string[]): MaterialLibrary {
  const user = discoverMaterialLibrary(workspaceDirs ?? [], DEFAULT_MATERIAL_LIBRARY_PATHS);
  return { presets: [...BUILTIN_PRESETS, ...user.presets], problems: user.problems };
}

const presetView = (p: MaterialPreset): Record<string, unknown> => ({
  id: p.id,
  name: p.name,
  origin: p.origin,
  laws: p.laws,
  values: p.values,
  ...(p.units ? { units: p.units } : {}),
  ...(p.reference ? { reference: p.reference } : {}),
  ...(p.version ? { version: p.version } : {}),
  source: p.source,
  ...(p.file ? { file: p.file } : {}),
});

export async function materialPresetList(args: {
  preset?: string;
  law?: string;
  workspaceDirs?: string[];
  outputPath?: string;
}): Promise<object> {
  const library = loadMaterialLibrary(args.workspaceDirs);
  const wanted = args.law === undefined
    ? library.presets
    : presetsForLaw(library.presets, args.law);
  const presets = args.preset === undefined
    ? wanted
    : wanted.filter((p) => p.id === args.preset || p.name === args.preset);
  if (args.preset !== undefined && presets.length === 0) {
    throw new Error(
      `No material preset "${args.preset}" in the library. ` +
        (args.law ? `None of them declares compatibility with law "${args.law}". ` : "") +
        `Call material_preset_list without arguments to see what there is.`
    );
  }
  if (args.outputPath !== undefined) {
    fs.writeFileSync(args.outputPath, serializePresetFile(presets));
  }
  return {
    count: presets.length,
    presets: presets.map(presetView),
    // A workspace file reusing a shipped id shows up twice here; applying it
    // takes the workspace file (see findPreset), and the two differ in `file`.
    ...(presets.length > 1
      ? { note: "More than one entry answers this id; a workspace file overrides the shipped row when applied." }
      : {}),
    problems: library.problems,
    ...(args.outputPath !== undefined ? { written: args.outputPath } : {}),
  };
}

export async function materialPresetImport(args: {
  path: string;
  workspaceDirs?: string[];
  /** Where the values come from, for a FreeCAD card that names none. */
  source?: string;
}): Promise<object> {
  const dirs = args.workspaceDirs ?? [];
  if (dirs.length === 0) {
    throw new Error(
      "`workspaceDirs` is required to import: presets are copied into the first listed folder's " +
        `${DEFAULT_MATERIAL_LIBRARY_PATHS[0]}/ so the sidebar picks them up. Read a file without ` +
        `installing it with material_preset_list(outputPath).`
    );
  }
  const imported = importPresetFile(args.path, dirs, DEFAULT_MATERIAL_LIBRARY_PATHS, args.source);
  const library = loadMaterialLibrary(dirs);
  return {
    written: imported.written,
    imported: imported.presets.map(presetView),
    warnings: imported.warnings,
    count: library.presets.length,
  };
}

/**
 * Fills one SubModelPart's material from a catalog row, or from explicit
 * values, and writes the case file. A preset is applied as a SNAPSHOT: the
 * resolved numbers and the row's provenance are copied into the case, so the
 * library can change afterwards without touching this case.
 */
export async function caseMaterialAssign(args: {
  meshPath: string;
  lawId: string;
  smpPath: string;
  preset?: string;
  values?: Record<string, number>;
  state?: unknown;
  casePath?: string;
  problemtype?: string;
  workspaceDirs?: string[];
}): Promise<object> {
  const read = readState(args);
  const problemtypeId = args.problemtype ?? read.state?.problemtypeId;
  if (!problemtypeId) {
    throw new Error(
      `No case state (${read.from}) and no \`problemtype\` given — a material needs the law it belongs to.`
    );
  }
  const runtime = await resolveRuntime(problemtypeId, args.workspaceDirs);
  const law = runtime.decl.materialLaws.find((l) => l.id === args.lawId);
  if (!law) {
    throw new Error(
      `Problemtype "${problemtypeId}" declares no material law "${args.lawId}". ` +
        `It has: ${runtime.decl.materialLaws.map((l) => l.id).join(", ") || "none"}.`
    );
  }
  const working: CaseState = read.state ?? defaultCaseState(runtime.decl);

  let values: Record<string, JsonValue> | undefined;
  let snapshot: MaterialPresetSnapshot | undefined;
  const conversions: { variable: string; from: string; to: string; factor: number }[] = [];
  const derived: { variable: string; formula: string; inputs: { id: string; value: number }[] }[] = [];
  let problems: string[] = [];

  if (args.preset !== undefined) {
    const library = loadMaterialLibrary(args.workspaceDirs);
    const preset = findPreset(library.presets, args.preset);
    if (!preset) {
      throw new Error(
        `No material preset "${args.preset}". Call material_preset_list to see the catalog.`
      );
    }
    // Applied on top of whatever the row already holds, so a kinematic-only
    // preset can use this material's density — and the row's own numbers are
    // preserved for every variable the preset says nothing about.
    const existing = working.materials.find((m) => m.smpPath === args.smpPath);
    const resolved = resolvePresetValues(law, preset, existing?.values ?? {});
    values = resolved.values;
    problems = resolved.problems;
    conversions.push(...resolved.conversions);
    derived.push(...resolved.derived);
    snapshot = snapshotOf(preset, resolved.values);
  } else if (args.values !== undefined) {
    values = { ...args.values };
  } else {
    throw new Error("Pass either `preset` (a catalog id) or `values` (explicit numbers).");
  }

  if (problems.length > 0) {
    throw new Error(`The preset does not fit this material:\n- ${problems.join("\n- ")}`);
  }
  const issues = validateMaterialAssignment(law, values ?? {}, snapshot);
  const fatal = issues.find((i) => i.severity === "error");
  if (fatal) throw new Error(`The material is not usable: ${fatal.message}.`);

  // One material per SubModelPart: Kratos assigns a property per part, so an
  // existing row for this part is replaced rather than duplicated.
  const material: MaterialAssignment = {
    smpPath: args.smpPath,
    lawId: law.id,
    values: values!,
    ...(snapshot ? { preset: snapshot } : {}),
  };
  const index = working.materials.findIndex((m) => m.smpPath === args.smpPath);
  if (index >= 0) working.materials.splice(index, 1, material);
  else working.materials.push(material);

  const casePath = caseFilePath(args.meshPath);
  fs.writeFileSync(casePath, serializeCase(working));
  return {
    casePath,
    source: read.from,
    law: { id: law.id, name: law.name },
    smpPath: args.smpPath,
    values: material.values,
    ...(snapshot ? { preset: snapshot } : {}),
    ...(conversions.length > 0 ? { conversions } : {}),
    ...(derived.length > 0 ? { derived } : {}),
    warnings: [...read.warnings, ...issues.map((i) => i.message)],
    state: working,
  };
}

// --- problem archives ---------------------------------------------------------

/** The default wait budget, in seconds — see caseRun. */
const RUN_WAIT_DEFAULT_S = 10;
const RUN_WAIT_MAX_S = 600;

const isSafeIdentity = (value: string): boolean => /^[A-Za-z0-9][A-Za-z0-9._:-]{0,127}$/.test(value);

/**
 * The run identity a tool addresses, before the directory is decided: an
 * explicit runDirectory, or just the identity from which `isolate:true`
 * plans one.
 */
function resolveOwnedIdentity(args: { requestId?: string; ownerId?: string; runDirectory?: string }): { requestId: string; ownerId: string; runDirectory?: string } | undefined {
  if (args.requestId === undefined && args.ownerId === undefined && args.runDirectory === undefined) return undefined;
  if (typeof args.requestId !== "string" || !isSafeIdentity(args.requestId) ||
      typeof args.ownerId !== "string" || !isSafeIdentity(args.ownerId)) {
    throw new Error("Queue-managed execution requires safe requestId and ownerId values.");
  }
  if (args.runDirectory === undefined) return { requestId: args.requestId, ownerId: args.ownerId };
  if (!args.runDirectory.trim()) throw new Error("runDirectory must be a non-empty path.");
  return { requestId: args.requestId, ownerId: args.ownerId, runDirectory: path.resolve(args.runDirectory) };
}

function validateOwnedArgs(args: { requestId?: string; ownerId?: string; runDirectory?: string }, plannedRunDirectory?: string): OwnedRun | undefined {
  const resolved = resolveOwnedIdentity(args);
  if (!resolved) return undefined;
  const runDirectory = resolved.runDirectory ?? plannedRunDirectory;
  if (!runDirectory) throw new Error("Queue-managed execution requires a runDirectory (or isolate:true to plan one).");
  return { requestId: resolved.requestId, ownerId: resolved.ownerId, runDirectory };
}

/** Reads the sidecar and reconciles it, the same way case_status does. */
function readRun(meshPath: string): {
  path: string;
  sidecar?: ReturnType<typeof parseRunJson>["sidecar"];
  status?: string;
  alive?: boolean;
} {
  const p = runFilePath(meshPath);
  let text: string;
  try {
    text = fs.readFileSync(p, "utf8");
  } catch {
    return { path: p };
  }
  const { sidecar } = parseRunJson(text);
  if (!sidecar) return { path: p };
  const alive = sidecar.pid !== undefined ? isPidAlive(sidecar.pid) : undefined;
  const startTicks = alive && sidecar.pid !== undefined ? processStartTicks(sidecar.pid) : undefined;
  return { path: p, sidecar, status: reconcileStatus(sidecar, alive, startTicks).status, ...(alive !== undefined ? { alive } : {}) };
}

function writeRun(meshPath: string, record: RunRecord, logFile?: string): void {
  try {
    fs.writeFileSync(runFilePath(meshPath), serializeRun(sidecarFromRecord(record, "mcp", logFile)));
  } catch {
    // A read-only folder must not break a run that already started.
  }
}

/**
 * One guard evaluation over the evidence on disk (roadmap item 104): the
 * convergence tail plus, when the plateau guard is armed, the saved monitors'
 * latest values. Best-effort per tick — missing evidence vetoes its own guard
 * (a monitor that cannot be read is never read as settled) but never the
 * others, and never throws.
 */
async function checkRunGuards(
  abs: string,
  caseDir: string,
  record: RunRecord
): Promise<{ fired: GuardId; message: string } | undefined> {
  if (!record.guards) return undefined;
  let monitorSeries: (number | null)[][] = [];
  const plateau = record.guards.plateau;
  if (plateau) {
    try {
      const defs = readMonitors(abs).parsed.monitors;
      if (defs.length > 0) {
        const evaluation = await evaluateMonitors(abs, defs);
        if (evaluation.available) {
          monitorSeries = plateauSeriesFromMonitorResults(evaluation.results, plateau.windowFrames);
        }
      }
    } catch {
      // No monitor evidence this tick; the plateau guard stays quiet.
    }
  }
  const { fired, message } = evaluateGuards(record.guards, {
    nowMs: Date.now(),
    startedAtMs: record.startedAt,
    residuals: readResidualSeries(caseDir),
    monitorSeries,
  });
  return fired && message ? { fired, message } : undefined;
}

/**
 * Start a Kratos solve for a mesh.
 *
 * **The server never OWNS the run.** Its stdout is the JSON-RPC transport and
 * it exits with its stdio client, so the child is always spawned detached, with
 * both streams appended to `<stem>.kratosrun.log` and unref'd — it survives the
 * server by construction, and its output is never lost. Only the WAITING
 * varies, via `waitSeconds`.
 *
 * `waitSeconds` is one knob rather than a `wait` flag plus a timeout, because
 * two knobs for one dimension interact undefinably (what would
 * `wait:false, timeout:60` mean?). `0` returns immediately.
 *
 * The budget is small (10 s) on purpose. There is no server-side timeout
 * anywhere, so the only limit is the CLIENT's request timeout — a number this
 * process does not control and cannot observe. A budget tuned to the typical
 * 60 s default would still blow a client configured at 30 s, and would do it
 * while believing itself safe. Ten seconds separates "trivial case, already
 * finished" from "this is a real solve" and costs nothing, because expiry is
 * not a failure: it returns an ordinary `running` blob naming the pid and the
 * log, and the run continues. An agent that wants to block longer says so
 * explicitly and thereby owns its own client's timeout.
 */
export async function caseRun(args: {
  threads?: number;
  meshPath: string;
  python?: string;
  installPath?: string;
  extraEnv?: Record<string, string>;
  scriptName?: string;
  waitSeconds?: number;
  generate?: boolean;
  force?: boolean;
  problemtype?: string;
  casePath?: string;
  workspaceDirs?: string[];
  /** Stable identity for resumable queue dispatch. Requires ownerId + runDirectory. */
  requestId?: string;
  /** Caller identity required to inspect or cancel this queue-owned request. */
  ownerId?: string;
  /** Fresh per-run output directory; source mesh and case state are snapshotted into it. */
  runDirectory?: string;
  /** Optional study label recorded in the preparation manifest (isolated runs only). */
  studyId?: string;
  /** Request ID of an earlier run these settings were cloned from; a label, recorded in the manifest. */
  clonedFrom?: string;
  /**
   * Plan a FRESH run workspace from this request's identity instead of naming
   * one: `<case folder>/runs/<stem>-<requestId>`. Requires requestId + ownerId;
   * pass it when the caller wants per-run directories without choosing paths.
   */
  isolate?: boolean;
  /** Optional automatic stops (roadmap item 104); persisted so any adopting window enforces them. */
  guards?: unknown;
}): Promise<object> {
  solverArgv(args.python ?? "python", args.scriptName ?? "MainKratos.py", args.threads);
  if (args.isolate === true) {
    if (args.runDirectory !== undefined) {
      throw new Error("Pass either runDirectory or isolate:true, not both: isolate plans the directory from the request identity.");
    }
    if (typeof args.requestId !== "string" || !isSafeIdentity(args.requestId)) {
      throw new Error("isolate:true names the workspace from requestId; pass a safe requestId (letters, digits, . _ -, at most 128, usable as a folder name).");
    }
  }
  const sourceAbs = path.resolve(args.meshPath);
  const owned = validateOwnedArgs(
    args,
    args.isolate === true
      ? path.resolve(planRunWorkspace({ caseDir: path.dirname(sourceAbs), stem: meshStem(sourceAbs), runId: args.requestId as string }))
      : undefined
  );
  if ((args.studyId !== undefined || args.clonedFrom !== undefined) && !owned) {
    throw new Error("studyId and clonedFrom describe an isolated run; they require requestId, ownerId and runDirectory (or isolate:true).");
  }
  for (const [name, value] of [["studyId", args.studyId], ["clonedFrom", args.clonedFrom]] as const) {
    if (value !== undefined && !isRunIdentity(value)) throw new Error(`${name} must be a short identifier (letters, digits, . _ : -).`);
  }
  let abs = sourceAbs;
  let casePath = args.casePath;
  const runExt = meshExtname(abs);
  if (runExt !== ".mdpa" && !SUPPORTED_MESH_EXTENSIONS.includes(runExt)) {
    throw new Error(
      `Unsupported mesh format "${runExt}". Supported: .mdpa, ${SUPPORTED_MESH_EXTENSIONS.join(", ")}`
    );
  }
  if (!fs.existsSync(abs)) throw new Error(`File not found: ${abs}`);
  const warnings: string[] = [];

  if (owned) {
    const existingRequest = readExecution(owned.runDirectory);
    if (existingRequest) {
      if (existingRequest.requestId !== owned.requestId || existingRequest.ownerId !== owned.ownerId) {
        throw new Error("This run directory already belongs to a different request or owner.");
      }
      // Stable request IDs are idempotency keys. A retry observes the recorded
      // request and never launches a second solver, even after a lost reply.
      return caseStatus({ requestId: owned.requestId, ownerId: owned.ownerId, runDirectory: owned.runDirectory });
    }
    if (fs.existsSync(executionFilePath(owned.runDirectory))) {
      throw new Error("The existing execution receipt is unreadable; refusing to risk a duplicate solver launch.");
    }
    if (fs.existsSync(owned.runDirectory) && fs.readdirSync(owned.runDirectory).length > 0) {
      throw new Error("Queue-managed runDirectory must be fresh and empty.");
    }
    fs.mkdirSync(owned.runDirectory, { recursive: true });
    const snapshottedMesh = path.join(owned.runDirectory, path.basename(sourceAbs));
    const initial: ExecutionReceipt = {
      version: 1, requestId: owned.requestId, ownerId: owned.ownerId, state: "dispatching",
      runDirectory: owned.runDirectory, meshPath: snapshottedMesh,
      createdAt: Date.now(), updatedAt: Date.now(), artifacts: [],
      ...(args.threads !== undefined ? { resources: { requestedThreads: args.threads } } : {}),
    };
    // This atomic record is the dispatch intent. If the process dies after
    // this point, lookup reports uncertainty and callers must not resubmit.
    writeExecution(initial);
    try {
      const sourceCase = args.casePath ? path.resolve(args.casePath) : caseFilePath(sourceAbs);
      // The one shared snapshot: the extension's isolated Run copies the same
      // way, so both producers agree on what a run workspace contains.
      const snapshot = snapshotRunInputs({
        sourceMesh: sourceAbs,
        runDirectory: owned.runDirectory,
        casePath: sourceCase,
        ...(args.generate === false ? { scriptName: args.scriptName ?? generatedDriverScript(path.dirname(sourceAbs)) } : {}),
      });
      abs = snapshot.meshPath;
      casePath = snapshot.casePath;
      updateExecution(owned, { meshPath: abs, artifacts: await collectExecutionArtifacts(initial) });
    } catch (error) {
      updateExecution(owned, { state: "failed", message: error instanceof Error ? error.message : String(error) });
      throw error;
    }
  }

  // BEFORE generating, not after: generating rewrites ProjectParameters.json
  // underneath whatever is already reading it.
  const existing = readRun(abs);
  if (existing.sidecar && existing.status === "detached") {
    const pid = existing.sidecar.pid;
    if (!args.force) {
      throw new Error(
        `A run for this mesh may still be active (pid ${pid ?? "?"}, started by ` +
          `${existing.sidecar.launchedBy}). Stop it with case_stop, or pass force:true to ` +
          `start another anyway — which replaces its status record.`
      );
    }
    warnings.push(
      `Started while a previous run (pid ${pid ?? "?"}, ${existing.sidecar.launchedBy}) may still ` +
        `be active; its status record has been replaced.`
    );
  }

  const caseDir = path.dirname(abs);
  const stem = meshStem(abs);

  // A DIFFERENT case in the same folder shares ProjectParameters.json and
  // vtk_output/ (output_path is hardcoded by design). A warning, not a refusal
  // — the same severity the extension chose for this case.
  try {
    for (const name of fs.readdirSync(caseDir)) {
      if (!name.endsWith(".kratosrun.json") || name === path.basename(runFilePath(abs))) continue;
      const { sidecar } = parseRunJson(fs.readFileSync(path.join(caseDir, name), "utf8"));
      if (!sidecar?.pid || !isPidAlive(sidecar.pid)) continue;
      warnings.push(
        `"${sidecar.stem}" may also be running in this folder (pid ${sidecar.pid}); both cases ` +
          `share ProjectParameters.json, MainKratos.py and vtk_output/.`
      );
    }
  } catch {
    /* unreadable dir — the spawn will report it */
  }

  // Generate first by default, exactly as the sidebar's Run does. Skipping it
  // is the more surprising default: a stale ProjectParameters.json solves the
  // WRONG problem silently, where a missing MainKratos.py at least fails loudly.
  let generated: object | undefined;
  if (args.generate !== false) {
    generated = await caseGenerate({
      meshPath: abs,
      ...(args.problemtype !== undefined ? { problemtype: args.problemtype } : {}),
      ...(casePath !== undefined ? { casePath } : {}),
      ...(args.workspaceDirs !== undefined ? { workspaceDirs: args.workspaceDirs } : {}),
      ...(owned ? { run: { runId: owned.requestId, ...(args.studyId ? { studyId: args.studyId } : {}), ...(args.clonedFrom ? { clonedFrom: args.clonedFrom } : {}) } } : {}),
    });
  }

  const outputs = discoverOutputs(caseDir);
  if (owned && outputs.unsafe.length) {
    updateExecution(owned, { state: "failed", message: outputs.findings.join(" ") });
    throw new Error('Output paths must stay inside the isolated run workspace.');
  }
  const script = args.scriptName ?? generatedDriverScript(caseDir);
  if (!fs.existsSync(path.join(caseDir, script))) {
    throw new Error(
      `${script} is not in ${caseDir}. Run case_generate first, or pass generate:true (the default).`
    );
  }

  const python = args.python || defaultPythonPath(process.platform);
  let installPath = args.installPath ?? "";
  if (installPath) {
    const resolution = resolveKratosInstall(installPath, fs.existsSync, process.platform);
    if (resolution.root) installPath = resolution.root;
    else if (resolution.problem) warnings.push(resolution.problem);
  }
  const envDelta = computeKratosEnv({
    platform: process.platform,
    installPath,
    extraEnv: args.extraEnv ?? {},
    base: process.env as Record<string, string>,
  });

  // The Kratos applications the case needs, recorded at generation. A probe
  // that cannot answer lets the launch proceed to the driver's own check.
  const applications = preparedApplications(caseDir);
  const pythonModules = preparedPythonModules(caseDir);
  if (applications || pythonModules) {
    const probe = await probeKratosApplications({ python, envDelta, applications: applications ?? [], modules: pythonModules ?? [], cwd: caseDir });
    if (probe.missing.length > 0) {
      const message = describeMissingApplications(probe.missing);
      if (owned) updateExecution(owned, { state: "failed", message });
      throw new Error(message);
    }
    if (probe.unavailable) warnings.push(`The Kratos application check could not run (${probe.unavailable}); the driver checks them itself.`);
  }

  const logFile = runLogPath(abs);
  const argv = solverArgv(python, script, args.threads);
  const record: RunRecord = {
    id: `mcp-${randomUUID()}`,
    caseKey: caseKeyFor(owned ? sourceAbs : abs, process.platform),
    meshFsPath: abs,
    // The source case's identity survives the snapshot: readers after a reload
    // resolve the run through these, never by matching file names. The owning
    // request/owner ride along so the receipt can be verified and settled.
    ...(owned
      ? {
          runDirectory: owned.runDirectory,
          sourceMeshFsPath: sourceAbs,
          requestId: owned.requestId,
          ownerId: owned.ownerId,
        }
      : {}),
    caseDir,
    stem,
    argv,
    launchMode: "output",
    startedAt: Date.now(),
    status: "starting",
  };

  // Guards are refused by name when malformed, never silently armed.
  if (args.guards !== undefined) {
    const parsed = validateGuardInput(args.guards);
    if (parsed) record.guards = parsed;
  }

  // The cooperative stop: wired only when the generated script honours it, and
  // recorded in the sidecar so a later `case_stop` — possibly from another
  // server process — knows the first rung can work.
  const prepared = prepareStopSentinel({ meshFsPath: abs, caseDir, scriptName: script, runId: record.id });
  if (prepared) record.stopSentinel = prepared.file;

  // Persist the run identity before creating the child. A crash before spawn
  // acknowledgement is therefore observable as an unresolved request.
  writeRun(abs, record, logFile);
  const handle = spawnRun({
    argv,
    cwd: caseDir,
    envDelta: { ...envDelta, ...(prepared?.env ?? {}) },
    detached: true,
    unref: true,
    logFile,
  });
  record.pid = handle.pid;
  record.status = "running";
  writeRun(abs, record, logFile);
  if (owned) {
    const current = readExecution(owned.runDirectory);
    if (current) executionReceiptForRun(owned, abs, record.status, record.id, await collectExecutionArtifacts(current, generated));
  }

  // Kept alive on EVERY path, including waitSeconds:0. While this server lives
  // it is the only thing that can record how the run ended; once it exits,
  // nothing can, and case_status correctly reports `orphaned` instead of
  // inventing an exit code.
  const settled = handle.exited.then(async (exit) => {
    record.endedAt = Date.now();
    record.exitCode = exit.exitCode;
    record.signal = exit.signal;
    if (exit.reason === "spawn-error") {
      record.status = "failed";
      record.message = `Could not start ${argv[0]}: ${exit.message ?? "unknown error"}`;
    } else if (record.stopRequested || readRun(abs).sidecar?.stopRequested === true) {
      record.status = "cancelled";
      // `case_stop` may have recorded its rung before the exit; if it has not
      // yet, it patches the record afterwards (see caseStop). The guard may
      // likewise have been latched by another process (the extension window),
      // so both are read off disk, not just memory.
      const latched = readRun(abs).sidecar;
      record.stopRung = latched?.stopRung;
      record.stopGuard = record.stopGuard ?? latched?.stopGuard;
      record.message = record.stopGuard
        ? `${stopMessage(record.stopRung)} ${guardStopSentence(record.stopGuard)}`
        : stopMessage(record.stopRung);
    } else if (exit.exitCode === 0) {
      record.status = "finished";
    } else {
      record.status = "failed";
      record.message = exit.signal
        ? `Ended on signal ${exit.signal}.`
        : `Exited with code ${exit.exitCode}.`;
    }
    prepared?.remove();
    writeRun(abs, record, logFile);
    if (owned) {
      const receipt = readExecution(owned.runDirectory);
      if (receipt) executionReceiptForRun(owned, abs, record.status, record.id, await collectExecutionArtifacts(receipt, generated));
    }
    return exit;
  });

  let budget = args.waitSeconds ?? RUN_WAIT_DEFAULT_S;
  if (!Number.isFinite(budget) || budget < 0) budget = RUN_WAIT_DEFAULT_S;
  if (budget > RUN_WAIT_MAX_S) {
    warnings.push(`waitSeconds clamped from ${args.waitSeconds} to ${RUN_WAIT_MAX_S}.`);
    budget = RUN_WAIT_MAX_S;
  }

  if (budget > 0) {
    const deadline = Date.now() + budget * 1000;
    for (;;) {
      const remainMs = deadline - Date.now();
      if (remainMs <= 0) break;
      let timer: ReturnType<typeof setTimeout> | undefined;
      const expired = new Promise<"timeout">((resolve) => {
        timer = setTimeout(() => resolve("timeout"), Math.min(GUARD_TICK_MS, remainMs));
      });
      const outcome = await Promise.race([settled, expired]);
      // Both branches must clear it, or the timer holds the loop open.
      if (timer) clearTimeout(timer);
      if (outcome !== "timeout") {
        return {
          ...runReply(abs, record, logFile, warnings, generated),
          exitCode: record.exitCode ?? null,
          ...(owned && readExecution(owned.runDirectory) ? { executionReceipt: executionReceiptForRun(owned, abs, record.status, record.id, await collectExecutionArtifacts(readExecution(owned.runDirectory)!, generated)) } : {}),
        };
      }
      // While this server lives it is the only thing that can record how the
      // run ended, so an armed guard is enforced here too (roadmap item 104).
      // After this process exits the persisted guards fall to any adopting
      // extension window.
      if (record.guards && record.status === "running" && !record.stopRequested) {
        const guardStop = await checkRunGuards(abs, caseDir, record);
        // The run may have ended while the evidence was gathered: re-verify
        // before touching a pid that is no longer verifiably ours.
        const cur = readRun(abs);
        if (
          guardStop &&
          record.status === "running" &&
          cur.sidecar?.runId === record.id &&
          cur.sidecar?.endedAt === undefined
        ) {
          // Latch on disk BEFORE signalling, so the exit handler classifies
          // the deliberate stop as cancelled rather than failed.
          record.stopRequested = true;
          record.stopGuard = guardStop.fired;
          record.message = guardStop.message;
          writeRun(abs, record, logFile);
          const stopFile = record.stopSentinel;
          if (stopFile) {
            try {
              writeStopFile(stopFile, record.id);
            } catch {
              warnings.push("The stop file could not be written; falling through to the signal ladder.");
            }
          }
          const rung = stopRungFromOutcome(
            await stopPid(record.pid!, {
              ...(stopFile ? { sentinel: { write: () => writeStopFile(stopFile, record.id) } } : {}),
            })
          );
          if (stopFile) removeStopFile(stopFile);
          record.status = "cancelled";
          record.stopRung = rung;
          record.endedAt = Date.now();
          record.message = `${stopMessage(rung)} ${guardStopSentence(guardStop.fired)}`;
          writeRun(abs, record, logFile);
          if (owned) {
            const receipt = readExecution(owned.runDirectory);
            if (receipt) executionReceiptForRun(owned, abs, record.status, record.id, await collectExecutionArtifacts(receipt, generated));
          }
          return {
            ...runReply(abs, record, logFile, warnings, generated),
            stopped: true,
            outcome: rung,
            status: "cancelled",
            ...(owned && readExecution(owned.runDirectory) ? { executionReceipt: executionReceiptForRun(owned, abs, record.status, record.id, await collectExecutionArtifacts(readExecution(owned.runDirectory)!, generated)) } : {}),
          };
        }
      }
    }
    warnings.push(
      `Still running after ${budget}s — this is not a failure. Poll case_status, or read ${logFile}.`
    );
  }

  // No exitCode on this path, deliberately: its ABSENCE is what tells an agent
  // the run has not ended.
  return {
    ...runReply(abs, record, logFile, warnings, generated),
    ...(owned && readExecution(owned.runDirectory) ? { executionReceipt: executionReceiptForRun(owned, abs, record.status, record.id, await collectExecutionArtifacts(readExecution(owned.runDirectory)!, generated)) } : {}),
  };
}

/** The shape both waiting paths return, overlapping case_status's key names. */
function runReply(
  meshPath: string,
  record: RunRecord,
  logFile: string,
  warnings: string[],
  generated?: object
): Record<string, unknown> {
  return {
    meshPath,
    status: record.status,
    ...(record.message ? { message: record.message } : {}),
    runId: record.id,
    launchedBy: "mcp",
    command: record.argv,
    startedAt: record.startedAt,
    ...(record.endedAt !== undefined ? { endedAt: record.endedAt } : {}),
    ...(record.pid !== undefined ? { pid: record.pid } : {}),
    ...(record.guards ? { guards: record.guards } : {}),
    ...(record.stopGuard ? { stopGuard: record.stopGuard } : {}),
    logFile,
    sidecar: runFilePath(meshPath),
    ...(generated ? { generated } : {}),
    warnings,
  };
}

/**
 * Stop the latest run for a mesh.
 *
 * Signals a pid read off a FILE, which is the one thing in this server that can
 * affect a process it did not create. `isPidAlive` is a maybe, not a yes — pids
 * are reused — so the guards matter: a run with an `endedAt` is never signalled,
 * and the sidecar must still name the same `runId` it named a moment ago.
 *
 * The latch is written BEFORE the signal, and to disk, because the process that
 * owns the handle is the one that writes the terminal record and it is usually
 * not this one.
 */
export async function caseStop(args: { meshPath?: string; requestId?: string; ownerId?: string; runDirectory?: string }): Promise<object> {
  const owned = validateOwnedArgs(args);
  let request: ExecutionReceipt | undefined;
  let abs: string;
  if (owned) {
    request = readExecution(owned.runDirectory);
    if (!request) throw new Error("No durable request receipt exists for that requestId and ownerId.");
    if (request.requestId !== owned.requestId || request.ownerId !== owned.ownerId) throw new Error("Request ownership mismatch; cancellation was refused.");
    abs = request.meshPath;
    if (args.meshPath && path.resolve(args.meshPath) !== abs) throw new Error("meshPath does not belong to this request.");
  } else {
    if (!args.meshPath) throw new Error("meshPath or a complete requestId/ownerId/runDirectory identity is required.");
    abs = path.resolve(args.meshPath);
  }
  if (!fs.existsSync(abs)) {
    if (owned && request) return { stopped: false, status: request.state, message: "The request has no attached run process to cancel.", executionReceipt: request };
    throw new Error(`File not found: ${abs}`);
  }
  const warnings: string[] = [];
  const current = readRun(abs);
  if (!current.sidecar) {
    return { meshPath: abs, stopped: false, status: request?.state ?? "none", message: "No run process has been recorded for this request.", sidecar: current.path, ...(request ? { executionReceipt: request } : {}) };
  }
  const sidecar = current.sidecar;
  if (owned && (sidecar.requestId !== owned.requestId || sidecar.ownerId !== owned.ownerId)) {
    throw new Error("The recorded process does not belong to this request owner; cancellation was refused.");
  }
  if (sidecar.endedAt !== undefined || current.status !== "detached") {
    const receipt = owned ? executionReceiptForRun(owned, abs, current.status ?? sidecar.status, sidecar.runId, await collectExecutionArtifacts(request!, undefined, request!.artifacts)) : undefined;
    return {
      meshPath: abs,
      stopped: false,
      status: current.status,
      message: "That run has already ended; nothing was signalled.",
      runId: sidecar.runId,
      sidecar: current.path,
      ...(receipt ? { executionReceipt: receipt } : {}),
    };
  }
  if (sidecar.pid === undefined) {
    return { meshPath: abs, stopped: false, status: current.status, message: "No pid was recorded, so there is nothing to signal.", runId: sidecar.runId, sidecar: current.path };
  }
  if (sidecar.launchedBy === "extension") {
    warnings.push(
      "This run was started in the editor, which owns its process handle and writes the final " +
        "status. Stopping from here may still be recorded as failed — use the Stop button in the " +
        "Kratos Runs view for the correct label."
    );
  }
  const stopFile = sidecar.stopSentinel;
  if (sidecar.selfReported === true) {
    // A driver-maintained terminal run: this host owns no handle and must not
    // signal a pid it did not start, so only the cooperative rung is offered.
    try {
      fs.writeFileSync(current.path, serializeRun({ ...sidecar, stopRequested: true }));
    } catch {
      warnings.push("Could not record the stop request; the run may be reported as failed rather than cancelled.");
    }
    if (!stopFile) {
      return {
        meshPath: abs,
        stopped: false,
        status: current.status,
        message: "This terminal run's script does not honour the cooperative stop file, so it cannot be stopped from here. Stop it in its own terminal.",
        runId: sidecar.runId,
        sidecar: current.path,
        warnings,
        ...(request ? { executionReceipt: request } : {}),
      };
    }
    try {
      writeStopFile(stopFile, sidecar.runId);
      return {
        meshPath: abs,
        stopped: true,
        outcome: "sentinel",
        status: "cancelled",
        runId: sidecar.runId,
        sidecar: current.path,
        warnings,
        ...(request ? { executionReceipt: request } : {}),
      };
    } catch {
      return {
        meshPath: abs,
        stopped: false,
        status: current.status,
        message: "The stop file could not be written, so nothing was asked to stop.",
        runId: sidecar.runId,
        sidecar: current.path,
        warnings,
        ...(request ? { executionReceipt: request } : {}),
      };
    }
  }
  if (process.platform === "win32" && !stopFile) {
    warnings.push(
      "On Windows signals are not real and this run's script does not honour the cooperative stop file " +
        "(it was generated before that existed — regenerate the case), so this terminates immediately."
    );
  }

  // Latch first, on disk, so whoever writes the terminal record can tell a
  // deliberate stop from a crash.
  try {
    fs.writeFileSync(current.path, serializeRun({ ...sidecar, stopRequested: true }));
  } catch {
    warnings.push("Could not record the stop request; the run may be reported as failed rather than cancelled.");
  }

  const outcome = await stopPid(sidecar.pid, {
    ...(stopFile ? { sentinel: { write: () => writeStopFile(stopFile, sidecar.runId) } } : {}),
  });
  const rung = stopRungFromOutcome(outcome);
  // The ladder is over, so the request has served its purpose. Removing it here,
  // rather than only in the run's exit handler, makes the cleanup deterministic.
  if (stopFile) removeStopFile(stopFile);

  // Re-read: the run may have ended on its own while the ladder ran, in which
  // case the owner has already written a terminal record and a blind write here
  // would resurrect a stale `running`.
  const after = readRun(abs);
  const stillOurs = after.sidecar?.runId === sidecar.runId;
  let finalized = false;
  if (stillOurs && after.sidecar?.endedAt === undefined) {
    try {
      fs.writeFileSync(
        current.path,
        serializeRun({
          ...after.sidecar!,
          status: "cancelled",
          endedAt: Date.now(),
          ...(rung ? { stopRung: rung } : {}),
          message: stopMessage(rung),
        })
      );
      finalized = true;
    } catch {
      warnings.push("Could not update the status record.");
    }
  } else if (stillOurs && rung && after.sidecar?.status === "cancelled" && !after.sidecar.stopRung) {
    // The owner wrote the terminal record the moment the process exited, before
    // this ladder returned, so it could not know which rung did it.
    try {
      fs.writeFileSync(
        current.path,
        serializeRun({ ...after.sidecar, stopRung: rung, message: stopMessage(rung) })
      );
    } catch {
      warnings.push("Could not record which rung stopped the run.");
    }
  }

  // `after` predates the write above, so it still shows the run as running. On
  // Windows a terminated process can read as gone before its owner has recorded
  // the exit, which turns that stale record into `orphaned`, then `uncertain`.
  // When this call wrote the terminal record, the receipt reports what it wrote.
  const endedByThisStop = finalized && outcome !== "alive";
  const receipt = owned ? executionReceiptForRun(owned, abs, endedByThisStop ? "cancelled" : (after.status ?? (outcome === "alive" ? "detached" : "cancelled")), sidecar.runId, await collectExecutionArtifacts(request!, undefined, request!.artifacts)) : undefined;

  return {
    meshPath: abs,
    stopped: outcome !== "alive",
    outcome,
    ...(rung ? { stopRung: rung } : {}),
    status: outcome === "alive" ? after.status : "cancelled",
    runId: sidecar.runId,
    pid: sidecar.pid,
    sidecar: current.path,
    warnings,
    ...(receipt ? { executionReceipt: receipt } : {}),
  };
}

/**
 * The status of the latest Kratos run for a mesh.
 *
 * The MCP server cannot own a run — its stdout IS the JSON-RPC transport and it
 * dies with its stdio client — so the extension and this tool agree through the
 * `<stem>.kratosrun.json` sidecar instead, exactly as they already agree about
 * a case through `<stem>.kratoscase.json`.
 *
 * It reconciles rather than repeats: a record still marked running whose pid is
 * gone reports `orphaned`, and one whose pid is alive reports `detached`, never
 * `running` — pids are reused, so liveness is a maybe. Progress comes from
 * `vtk_output/` through the same `latestResultFile` the extension uses, so both
 * sides answer "how far along is it" identically.
 */
export async function caseStatus(args: { meshPath?: string; requestId?: string; ownerId?: string; runDirectory?: string }): Promise<object> {
  const owned = validateOwnedArgs(args);
  let request: ExecutionReceipt | undefined;
  let abs: string;
  if (owned) {
    request = readExecution(owned.runDirectory);
    if (!request) throw new Error("No durable request receipt exists for that requestId and ownerId.");
    if (request.requestId !== owned.requestId || request.ownerId !== owned.ownerId) throw new Error("Request ownership mismatch.");
    abs = request.meshPath;
    if (args.meshPath && path.resolve(args.meshPath) !== abs) throw new Error("meshPath does not belong to this request.");
  } else {
    if (!args.meshPath) throw new Error("meshPath or a complete requestId/ownerId/runDirectory identity is required.");
    abs = path.resolve(args.meshPath);
  }
  if (!fs.existsSync(abs)) {
    if (owned && request) return { status: request.state, requestId: owned.requestId, ownerId: owned.ownerId, executionReceipt: request };
    throw new Error(`File not found: ${abs}`);
  }
  const sidecarPath = runFilePath(abs);

  const discovered = discoverOutputs(path.dirname(abs));
  const latestFile = discovered.results[0];
  const latest = latestResultFile(discovered.results.map(file => path.basename(file)));
  const output = { directory: latestFile ? path.dirname(latestFile) : path.dirname(abs), fileCount: discovered.results.length,
    latestFile: latestFile ? path.basename(latestFile) : undefined, latestStep: latest?.step,
    steps: latest?.group.steps.length ?? discovered.results.length, ...discovered };

  let text: string;
  try {
    text = fs.readFileSync(sidecarPath, "utf8");
  } catch {
    const receipt = owned && request ? updateExecution(owned, { state: request.state === "dispatching" ? "uncertain" : request.state }) : undefined;
    return {
      meshPath: abs,
      status: "none",
      message: "No run has been recorded for this mesh.",
      sidecar: sidecarPath,
      output,
      ...(() => {
        const optimization = briefOptimization(path.dirname(abs));
        const rom = briefRom(path.dirname(abs));
        return { ...(optimization ? { optimization } : {}), ...(rom ? { rom } : {}) };
      })(),
      ...(receipt ? { executionReceipt: receipt } : request ? { executionReceipt: request } : {}),
    };
  }
  const { sidecar, warnings } = parseRunJson(text);
  if (!sidecar) {
    const receipt = owned && request ? updateExecution(owned, { state: "uncertain", message: warnings.join(" ") }) : undefined;
    return { meshPath: abs, status: "unknown", warnings, sidecar: sidecarPath, output, ...(receipt ? { executionReceipt: receipt } : request ? { executionReceipt: request } : {}) };
  }
  if (owned && (sidecar.requestId !== owned.requestId || sidecar.ownerId !== owned.ownerId)) {
    throw new Error("The run sidecar does not match the requested owner identity.");
  }
  const alive = sidecar.pid !== undefined ? isPidAlive(sidecar.pid) : undefined;
  const startTicks = alive && sidecar.pid !== undefined ? processStartTicks(sidecar.pid) : undefined;
  const { status, message } = reconcileStatus(sidecar, alive, startTicks);
  const receipt = owned ? executionReceiptForRun(owned, abs, status, sidecar.runId, await collectExecutionArtifacts(request!, undefined, request!.artifacts)) : undefined;
  const convergenceRead = readConvergence(path.dirname(abs));
  const convergence = convergenceRead.parsed ? briefConvergence(convergenceRead.parsed, status) : undefined;
  const optimization = briefOptimization(path.dirname(abs), status);
  const rom = briefRom(path.dirname(abs));
  const restartedFrom = preparedRestart(path.dirname(abs));
  const values = preparedValues(path.dirname(abs));
  const loadShare = values && convergenceRead.parsed ? loadShareReached(values, convergenceRead.parsed.steps) : undefined;
  return {
    meshPath: abs,
    status,
    ...(restartedFrom ? { restartedFrom } : {}),
    ...(convergence ? { convergence } : {}),
    ...(loadShare !== undefined ? { loadShare } : {}),
    ...(optimization ? { optimization } : {}),
    ...(rom ? { rom } : {}),
    ...(sidecar.resultExport ? { resultExport: sidecar.resultExport } : {}),
    ...(sidecar.guards ? { guards: sidecar.guards } : {}),
    ...(sidecar.stopGuard ? { stopGuard: sidecar.stopGuard } : {}),
    ...(message ? { message } : {}),
    runId: sidecar.runId,
    launchMode: sidecar.launchMode,
    launchedBy: sidecar.launchedBy,
    command: sidecar.argv,
    startedAt: sidecar.startedAt,
    ...(sidecar.endedAt !== undefined ? { endedAt: sidecar.endedAt } : {}),
    ...(sidecar.pid !== undefined ? { pid: sidecar.pid } : {}),
    ...(sidecar.exitCode !== undefined ? { exitCode: sidecar.exitCode } : {}),
    sidecar: sidecarPath,
    output,
    warnings,
    ...(receipt ? { executionReceipt: receipt } : {}),
  };
}

/**
 * Compares two saved runs by the portable evidence each one owns — its
 * execution receipt and the preparation manifest beside its inputs — so two
 * cases that share a source folder cannot be confused by matching file names.
 *
 * Refuses, rather than guessing, when either side is not a terminal isolated
 * run: a live run's outputs are still changing, and a legacy in-folder sidecar
 * never recorded which bytes belonged to it.
 */
export async function caseCompare(args: {
  /** Run directory (or its `.kkss-execution.json`) of the first run. */
  left: string;
  /** Run directory (or its `.kkss-execution.json`) of the second run. */
  right: string;
  /** Optional saved-monitor definition evaluated once per side (the case_run_quantity rule), reported beside the comparison. */
  quantity?: unknown;
}, execution: PlotExecution = {}): Promise<object> {
  const directory = (value: string): string => {
    const abs = path.resolve(value);
    return path.basename(abs) === EXECUTION_FILE ? path.dirname(abs) : abs;
  };
  const left = directory(args.left), right = directory(args.right);
  for (const [label, dir] of [["left", left], ["right", right]] as const) {
    if (!fs.existsSync(dir)) throw new Error(`The ${label} run directory does not exist: ${dir}`);
  }
  const comparison = compareRuns(left, right);
  let quantity: object | undefined;
  if (args.quantity !== undefined) {
    const { monitor, problem } = validateMonitor(args.quantity);
    if (!monitor) throw new Error(`quantity: ${problem}`);
    quantity = await runQuantity([left, right], monitor, { signal: execution.signal });
    throwIfCancelled(execution.signal);
  }
  return {
    ...comparison,
    ...(quantity ? { quantity } : {}),
    // The receipts' own schema version, stated once, so an agent does not infer
    // comparability from a successful call.
    contract: { receipt: 1, preparation: 1 },
    note: comparison.comparable
      ? "Artifacts compare by run-relative name and frozen revision; settings by the recorded case state."
      : "Not comparable until both sides are terminal isolated runs with readable receipts.",
  };
}

/**
 * case_run_quantity (roadmap item 25): one monitor evaluated once per isolated
 * run, one row per run with the case parameters that differ between the runs as
 * columns. The value is the monitor's last evaluated frame.
 */
export async function caseRunQuantity(args: {
  runs: string[];
  monitor: unknown;
  outputPath?: string;
  /** Dotted case-parameter path (or "auto" for the first numeric one): also return a plot recipe of the value against it. */
  plotParameter?: string;
}, execution: PlotExecution = {}): Promise<object> {
  if (!Array.isArray(args.runs) || args.runs.length === 0) throw new Error("Give at least one run directory.");
  if (args.outputPath && path.extname(args.outputPath).toLowerCase() !== ".csv") throw new Error("outputPath must end in .csv.");
  const { monitor, problem } = validateMonitor(args.monitor);
  if (!monitor) throw new Error(problem);
  const dirs = args.runs.map((r) => {
    const abs = path.resolve(r);
    return path.basename(abs) === EXECUTION_FILE ? path.dirname(abs) : abs;
  });
  const q = await runQuantity(dirs, monitor, { signal: execution.signal });
  throwIfCancelled(execution.signal);
  let written: string | undefined;
  if (args.outputPath) {
    written = path.resolve(args.outputPath);
    fs.writeFileSync(written, runQuantityToCsv(q), "utf8");
  }
  const plot = args.plotParameter
    ? runQuantityPlotRecipe(q, args.plotParameter === "auto" ? undefined : args.plotParameter, `${q.monitor} against ${args.plotParameter === "auto" ? "the first numeric parameter" : args.plotParameter}`)
    : undefined;
  return { ...q, ...(written ? { csv: written } : {}), ...(plot ? { plot } : {}), note: "Each value is the monitor's last evaluated frame of a terminal run; a run still going, or without a receipt, has a row with a reason and no value." };
}

function briefConvergence(parsed: Parameters<typeof summarizeConvergence>[0], status?: string): object {
  const s = summarizeConvergence(parsed, status);
  return {
    verdict: s.verdict, reason: s.reason, steps: s.steps, lastStep: s.lastStep ?? null, lastTime: s.lastTime ?? null,
    completed: s.completed, restarts: s.restarts, ...(s.stage ? { stage: s.stage } : {}),
    lastResidual: s.last?.residual ?? null, lastConvergenceRatio: s.last?.convergenceRatio ?? null,
    note: "Details and the full history: case_convergence.",
  };
}

/** case_status's compact optimization field: only for a folder holding an optimization case with a summary. */
function briefOptimization(caseDir: string, status?: string): object | undefined {
  const read = readOptimization(caseDir);
  if (!read.parsed || !read.info) return undefined;
  const s = summarizeOptimization(read.parsed, read.info, status);
  return {
    verdict: s.verdict,
    iterations: s.iterations,
    maxIter: s.maxIter ?? null,
    objective: s.objective ? { response: s.objective.response, current: s.objective.current ?? null, changePercent: s.objective.changePercent ?? null } : null,
    constraintsSatisfied: s.constraints.length === 0 ? null : s.constraints.every((c) => c.satisfied === true),
    note: "Details and the full history: case_optimization.",
  };
}

/** case_status's compact ROM field: only for a folder holding a generated ROM case. */
function briefRom(caseDir: string): object | undefined {
  if (!isRomCase(caseDir)) return undefined;
  const s = romStatus(readRomResults(caseDir));
  return {
    modes: s.modes ?? null,
    hromElements: s.hromElements ?? null,
    hromConditions: s.hromConditions ?? null,
    runsFinished: s.runsFinished,
    current: s.current ?? null,
    stopped: s.stopped,
    done: s.done,
    note: "Details: case_rom.",
  };
}

const convergenceRow = (s: ConvergenceStep) => ({
  segment: s.segment, step: s.step, time: s.time, converged: s.converged, solverStepResult: s.solverStepResult,
  residual: s.residual ?? null, convergenceRatio: s.convergenceRatio ?? null, nonlinearIteration: s.nonlinearIteration ?? null,
  criterion: s.criterion ?? null, analysisType: s.analysisType ?? null,
  ...(s.error !== undefined ? { error: s.error } : {}),
  ...(s.residualUnavailableReason !== undefined ? { residualUnavailableReason: s.residualUnavailableReason } : {}),
});

/**
 * Converts a case's solver output (`vtk_output/`) to other meshio++ formats.
 *
 * `formats` defaults to the case's saved `output.exportFormats`. A series goes
 * into one file for `.xdmf`/`.pvd` and one file per step for every other format;
 * the same `exportCaseResults` runs automatically when a run finishes in the
 * extension.
 */
export async function caseExportResults(
  args: { meshPath: string; formats?: string[]; folder?: string },
  execution: PlotExecution = {}
): Promise<object> {
  const abs = path.resolve(args.meshPath);
  if (!fs.existsSync(abs)) throw new Error(`File not found: ${abs}`);
  let formats = normalizeExportFormats(args.formats);
  let folder = args.folder;
  if (formats.length === 0 || !folder) {
    try {
      const saved = parseCaseJson(fs.readFileSync(caseFilePath(abs), "utf8")).state?.output;
      if (formats.length === 0) formats = normalizeExportFormats(saved?.exportFormats);
      folder = folder ?? saved?.exportFolder;
    } catch {
      /* no saved case: the caller must name the formats */
    }
  }
  if (formats.length === 0) throw new Error("Pass `formats` (e.g. [\".xdmf\", \".exo\"]) or save exportFormats in the case's output settings.");
  throwIfCancelled(execution.signal);
  const outcome = await exportCaseResults(abs, { formats, folder }, {
    convert: (a) => meshConvert(a, execution) as Promise<{ warnings?: string[] }>,
    pack: (a) => meshPackSeries(a, execution) as Promise<{ files?: string[]; companions?: string[]; steps?: number; warnings?: string[] }>,
  });
  recordResultExport(abs, outcome);
  return outcome;
}

/**
 * Notes the conversion in the run sidecar, but only once the run has ended: a
 * live run's sidecar belongs to the process that owns it.
 */
function recordResultExport(meshPath: string, outcome: Awaited<ReturnType<typeof exportCaseResults>>): void {
  try {
    const file = runFilePath(meshPath);
    const { sidecar } = parseRunJson(fs.readFileSync(file, "utf8"));
    if (!sidecar || sidecar.endedAt === undefined) return;
    const { version: _v, ...rest } = sidecar;
    fs.writeFileSync(
      file,
      serializeRun({
        ...rest,
        resultExport: {
          at: Date.now(),
          folder: outcome.folder,
          frames: outcome.frames,
          written: outcome.written.map((w) => ({ format: w.format, files: w.files.length, packed: w.packed })),
          skipped: outcome.skipped,
        },
      })
    );
  } catch {
    /* no sidecar, or unreadable: the conversion itself already succeeded */
  }
}

/**
 * The solver convergence history of a case, read from the
 * `kkss-convergence-v2.jsonl` the generated MainKratos.py writes beside the
 * mesh. Progress, completion, per-step convergence and the verdict are
 * reported apart; an exception is an unknown outcome, never "diverged"; a run
 * without an end record is never "converged"; a residual the solver did not
 * publish is `null`, never 0 (see problemtype/convergence.ts).
 */
export async function caseConvergence(args: { meshPath: string; limit?: number; outputPath?: string }): Promise<object> {
  const abs = path.resolve(args.meshPath);
  if (!fs.existsSync(abs)) throw new Error(`File not found: ${abs}`);
  const caseDir = path.dirname(abs);
  const { status } = readRun(abs);
  const read = readConvergence(caseDir);
  if (!read.parsed) {
    const support = convergenceSupportForCase(caseDir);
    return {
      meshPath: abs,
      status: status ?? "none",
      available: false,
      file: read.file,
      supported: support.supported,
      ...(support.adapter ? { adapter: support.adapter } : {}),
      reason: read.reason === undefined ? support.reason : read.reason.startsWith("No convergence file") ? support.reason : support.reason,
    };
  }
  const summary = summarizeConvergence(read.parsed, status);
  const limit = Math.min(10000, Math.max(2, Math.floor(args.limit ?? 200)));
  const bounded = boundSteps(read.parsed.steps, limit);
  let written: string | undefined;
  if (args.outputPath) {
    const out = path.resolve(args.outputPath);
    if (!out.toLowerCase().endsWith(".csv")) throw new Error("outputPath must end in .csv.");
    fs.writeFileSync(out, convergenceToCsv(read.parsed.steps));
    written = out;
  }
  const { last, ...rest } = summary;
  return {
    meshPath: abs,
    status: status ?? "none",
    available: true,
    file: read.file,
    summary: { ...rest, last: last ? convergenceRow(last) : null },
    ...(read.parsed.residualDefinition ? { residualDefinition: read.parsed.residualDefinition } : {}),
    ...(read.parsed.kratosVersion ? { kratosVersion: read.parsed.kratosVersion } : {}),
    rows: bounded.rows.map(convergenceRow),
    rowsTotal: bounded.total,
    decimated: bounded.decimated,
    ...(read.tailOnly ? { tailOnly: true } : {}),
    warnings: read.parsed.warnings,
    ...(written ? { csv: written } : {}),
  };
}

/**
 * The progress of an OptimizationApplication case: the summary file the
 * optimizer's ascii output process writes (its name read from the case's
 * optimization_parameters.json), parsed with the same reader the Kratos Runs
 * row and the Optimization progress panel use (problemtype/optimization/summaryLog.ts).
 * Columns are classified by the case's own response names; a constraint is met
 * when its standardized value is <= 0 and unknown when that column is absent;
 * no end-of-file marker means the run did not finalize.
 */
export async function caseOptimization(args: { meshPath: string; limit?: number; outputPath?: string }): Promise<object> {
  const abs = path.resolve(args.meshPath);
  if (!fs.existsSync(abs)) throw new Error(`File not found: ${abs}`);
  const caseDir = path.dirname(abs);
  const { status } = readRun(abs);
  const read = readOptimization(caseDir);
  if (!read.parsed || !read.info) {
    return { meshPath: abs, status: status ?? "none", available: false, reason: read.reason, ...(read.info ? { formulation: optimizationFormulation(read.info) } : {}) };
  }
  const summary = summarizeOptimization(read.parsed, read.info, status);
  const limit = Math.min(10000, Math.max(2, Math.floor(args.limit ?? 200)));
  const bounded = thinRows(read.parsed.rows, limit);
  let written: string | undefined;
  if (args.outputPath) {
    const out = path.resolve(args.outputPath);
    if (!out.toLowerCase().endsWith(".csv")) throw new Error("outputPath must end in .csv.");
    fs.writeFileSync(out, optimizationSummaryToCsv(read.parsed));
    written = out;
  }
  return {
    meshPath: abs,
    status: status ?? "none",
    available: true,
    summaryFile: read.summaryFile,
    formulation: optimizationFormulation(read.info),
    case: read.info,
    summary,
    ...(read.parsed.kratosVersion ? { kratosVersion: read.parsed.kratosVersion } : {}),
    initialValues: read.parsed.initialValues,
    columns: ["STEP", ...read.parsed.columns],
    rows: bounded.rows.map((r) => [r.step, ...r.cells]),
    rowsTotal: read.parsed.rows.length,
    decimated: bounded.decimated,
    warnings: read.parsed.warnings,
    ...(written ? { csv: written } : {}),
  };
}

/**
 * The optimized geometry of an OptimizationApplication case as CAD (STEP):
 * the latest finished design-field frame written through the `.step` pipeline
 * (`problemtype/optimization/cadExport.ts` — the same core the Runs command
 * and the Optimization progress panel share, so the same fit semantics, the
 * `.cad.json` companion and the same refusals).
 *
 * `shape` writes the frame mesh (vertex morphing moves the nodes, so the frame
 * IS the optimized geometry); `topology` contours `densityField` at
 * `threshold` first (an Elemental field is averaged to the nodes; the
 * threshold is always reported because it defines the solid).
 */
export async function caseOptimizationCad(args: {
  meshPath: string;
  mode?: "shape" | "topology";
  densityField?: string;
  threshold?: number;
  /** Compare these cuts (fractions of full material) instead of writing a solid. */
  thresholds?: number[];
  /** The `.step` fit controls (see StepFitOptions); `false` writes the faceted solid only. */
  fitCad?: StepFitOptions | false;
  outputPath?: string;
  excludeNewest?: boolean;
}): Promise<object> {
  const abs = path.resolve(args.meshPath);
  if (!fs.existsSync(abs)) throw new Error(`File not found: ${abs}`);
  const caseDir = path.dirname(abs);
  const { status } = readRun(abs);
  if (args.mode !== undefined && args.mode !== "shape" && args.mode !== "topology") {
    throw new Error(`mode must be "shape" or "topology" (got ${JSON.stringify(args.mode)}).`);
  }
  if (args.thresholds !== undefined) {
    if (!args.densityField) throw new Error("thresholds needs densityField, the topology run's density.");
    const comparison = await compareThresholds(caseDir, {
      densityField: args.densityField,
      thresholds: args.thresholds,
      meshPath: abs,
      excludeNewest: args.excludeNewest,
    });
    return { meshPath: abs, status: status ?? "none", written: false, ...comparison };
  }
  const out = await buildOptimizedCad(caseDir, {
    mode: args.mode,
    densityField: args.densityField,
    threshold: args.threshold,
    fitCad: args.fitCad,
    excludeNewest: args.excludeNewest,
  });
  const dest = args.outputPath ? path.resolve(args.outputPath) : path.join(caseDir, `${path.basename(caseDir)}_optimized.step`);
  if (!dest.toLowerCase().endsWith(".step")) throw new Error("outputPath must end in .step.");
  fs.mkdirSync(path.dirname(dest), { recursive: true });
  fs.writeFileSync(dest, out.data);
  const companions: string[] = [];
  for (const c of out.companions) {
    const companionPath = path.join(path.dirname(dest), c.name);
    fs.mkdirSync(path.dirname(companionPath), { recursive: true });
    fs.writeFileSync(companionPath, c.data);
    companions.push(companionPath);
  }
  return {
    meshPath: abs,
    status: status ?? "none",
    step: dest,
    companions,
    frame: out.frame.fileName,
    frameStep: out.frame.step,
    mode: out.mode,
    ...(out.densityField !== undefined ? { densityField: out.densityField } : {}),
    ...(out.threshold !== undefined ? { threshold: out.threshold } : {}),
    ...(out.averagedToNodal ? { averagedToNodal: true } : {}),
    notes: out.notes,
    warnings: out.diagnostics.map((d) => d.message),
  };
}

/**
 * The results of a ROM case: what RomApplication left in rom_data/ (the number
 * of modes from RomParameters.json, the singular values, the HROM element and
 * condition ids) and what the generated driver recorded (per-analysis progress,
 * the end summary, the sampled parameters). Read-only.
 */
export async function caseRom(args: { meshPath: string; limit?: number }): Promise<object> {
  const abs = path.resolve(args.meshPath);
  if (!fs.existsSync(abs)) throw new Error(`File not found: ${abs}`);
  const caseDir = path.dirname(abs);
  if (!isRomCase(caseDir)) {
    return { meshPath: abs, available: false, reason: "No RomSamples.json beside the mesh: generate a case with one of the ROM problemtypes first." };
  }
  const results = readRomResults(caseDir);
  const status = romStatus(results);
  const limit = Math.min(10000, Math.max(2, Math.floor(args.limit ?? 200)));
  const sv = results.singularValues;
  return {
    meshPath: abs,
    status: readRun(abs).status ?? "none",
    available: true,
    rom: status,
    projectionStrategy: results.projectionStrategy ?? null,
    samples: results.samples ?? null,
    singularValues: sv ? sv.slice(0, limit) : null,
    singularValuesTotal: sv?.length ?? 0,
    hromElementIds: results.hromElements ? results.hromElements.slice(0, limit) : null,
    hromElementWeights: results.hromElementWeights ? results.hromElementWeights.slice(0, limit) : null,
    hromConditionIds: results.hromConditions ? results.hromConditions.slice(0, limit) : null,
    hromConditionWeights: results.hromConditionWeights ? results.hromConditionWeights.slice(0, limit) : null,
    progress: results.progress.slice(-limit),
    malformedProgress: results.malformedProgress,
    summary: results.summary ?? null,
    warnings: results.warnings,
  };
}

/** At most `limit` evenly spaced rows, always keeping the first and last. */
function thinRows<T>(rows: readonly T[], limit: number): { rows: T[]; decimated: boolean } {
  if (rows.length <= limit) return { rows: [...rows], decimated: false };
  const keep = new Set<number>([0, rows.length - 1]);
  for (let i = 1; keep.size < limit && i < limit - 1; i++) keep.add(Math.round((i * (rows.length - 1)) / (limit - 1)));
  return { rows: [...keep].sort((a, b) => a - b).map((i) => rows[i]), decimated: true };
}

/**
 * Saved post-run monitors of a case (roadmap item 8): named point or regional
 * quantities stored in `<stem>.kratosmonitors.json` and evaluated over the
 * case's saved result frames with the same extraction the plotting library
 * uses (`history`/`region` sources). Evaluation reads CURRENT saved outputs, is
 * not a live solver monitor, makes no run-ownership claim, leaves a missing
 * field/entity/frame as a null gap (never 0), and never writes the sidecar.
 */
export async function caseMonitors(
  args: { meshPath: string; action?: "list" | "set" | "remove" | "evaluate"; monitor?: unknown; id?: string; ids?: string[]; limit?: number; outputPath?: string; run?: PlotRunBinding; resultPath?: string },
  execution: PlotExecution = {}
): Promise<object> {
  const abs = path.resolve(args.meshPath);
  if (!fs.existsSync(abs)) throw new Error(`File not found: ${abs}`);
  const action = args.action ?? "list";
  const read = readMonitors(abs);
  const current = read.parsed.monitors;

  if (action === "list") {
    return { meshPath: abs, file: read.file, exists: read.exists, monitors: current, warnings: read.parsed.warnings };
  }
  if (action === "set") {
    const { monitor, problem } = validateMonitor(args.monitor);
    if (!monitor) throw new Error(problem);
    const next = upsertMonitor(current, monitor);
    const file = writeMonitors(abs, next);
    return { meshPath: abs, file, saved: monitor.id, replaced: current.some((m) => m.id === monitor.id), monitors: next.length, warnings: read.parsed.warnings };
  }
  if (action === "remove") {
    if (!args.id) throw new Error("remove needs the monitor id.");
    if (!current.some((m) => m.id === args.id)) throw new Error(`No monitor "${args.id}" is saved for this case.`);
    const next = current.filter((m) => m.id !== args.id);
    const file = writeMonitors(abs, next);
    return { meshPath: abs, file, removed: args.id, monitors: next.length };
  }
  if (action !== "evaluate") throw new Error(`Unknown action "${action}".`);

  if (args.outputPath && !args.outputPath.toLowerCase().endsWith(".csv")) throw new Error("outputPath must end in .csv.");
  const ids = args.ids ?? (args.id ? [args.id] : undefined);
  if (args.run && !args.resultPath) throw new Error("A bound run needs resultPath, the bound result file (as returned with the binding by plot_run_bind).");
  if (args.resultPath && !args.run) throw new Error("resultPath is only used with a bound run; without one the case's current outputs are read.");
  const live = readLiveMonitors(abs, current);
  const evaluation = await evaluateMonitors(abs, current as MonitorDefinition[], { ids, ...execution, ...(args.run ? { run: args.run, resultFile: args.resultPath } : {}) });
  if (!evaluation.available) {
    return { meshPath: abs, available: false, reason: evaluation.reason, notes: evaluation.notes, warnings: read.parsed.warnings, live };
  }
  let written: string | undefined;
  if (args.outputPath) {
    written = path.resolve(args.outputPath);
    fs.writeFileSync(written, monitorsToCsv(evaluation.results));
  }
  const limit = Math.min(10000, Math.max(2, Math.floor(args.limit ?? 200)));
  const monitors = evaluation.results.map((r, i) => {
    const thin = thinRows(r.table.rows, limit);
    return {
      ...evaluation.summaries[i],
      stride: r.def.stride ?? 1,
      columns: evaluation.summaries[i].columns,
      rows: thin.rows.map((row) => ({ frame: row[1], time: row[0], values: valueRow(r.table, row) })),
      rowsTotal: r.table.rows.length,
      decimated: thin.decimated,
      live: live.monitors.find((m) => m.id === r.def.id),
    };
  });
  return {
    meshPath: abs,
    available: true,
    resultFile: evaluation.resultFile,
    ...(evaluation.runId ? { runId: evaluation.runId } : {}),
    ...(evaluation.verifiedRun ? { verifiedRun: evaluation.verifiedRun } : {}),
    ...(evaluation.runStatus ? { runStatus: evaluation.runStatus } : {}),
    partial: evaluation.partial,
    savedFrames: evaluation.savedFrames,
    monitors,
    live,
    notes: evaluation.notes,
    warnings: read.parsed.warnings,
    ...(written ? { csv: written } : {}),
  };
}

function valueRow(table: PlotTable, row: readonly unknown[]): (number | null)[] {
  const out: (number | null)[] = [];
  for (let c = 2; c < table.columns.length; c++) {
    if (table.columns[c].id === "covered" || table.columns[c].id === "measure") continue;
    out.push(typeof row[c] === "number" && Number.isFinite(row[c] as number) ? (row[c] as number) : null);
  }
  return out;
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

/**
 * Read-only convective time-step estimate and output budget for a mesh.
 * Guidance only: explicit arguments win, then the saved case's "problem"
 * section (refVelocity/courantTarget/endTime), and nothing is written — apply
 * a chosen step through case_write_state.
 */
export async function caseEstimateTimestep(args: {
  meshPath: string;
  refVelocity?: number;
  courant?: number;
  safety?: number;
  endTime?: number;
  outputInterval?: number;
  flowThroughs?: number;
}, execution: PlotExecution = {}): Promise<object> {  const { model } = await loadMesh(args.meshPath, undefined, undefined, undefined, undefined, undefined, execution.signal);
  let saved: Record<string, unknown> = {};
  try {
    const { state } = readState({ meshPath: args.meshPath });
    const problem = state?.values?.problem;
    if (problem && typeof problem === "object") saved = problem as Record<string, unknown>;
  } catch {
    /* no saved case: explicit arguments only */
  }
  const num = (v: unknown): number | undefined => (typeof v === "number" && Number.isFinite(v) ? v : undefined);
  const input = {
    refVelocity: args.refVelocity ?? num(saved.refVelocity) ?? 0,
    courant: args.courant ?? num(saved.courantTarget),
    safety: args.safety,
    endTime: args.endTime ?? num(saved.endTime),
    outputInterval: args.outputInterval,
    flowThroughs: args.flowThroughs,
  };
  return { input, estimate: estimateTimeStep(model, input) };
}

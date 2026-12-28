import { displayAxis, setDisplayAxis } from "./render/displayAxis";
import { openPortalWizard } from "./portalWizard";
import { assignmentCheck, sectionValues } from "../src/problemtype/sections/assignment";
import {openDesigner} from "./sectionDesigner";
import { shapes, partKind } from "./outlineKinds";
import { topologyChecks } from "../src/parser/topologyChecks";
import { resolveSelection } from "../src/parser/refineSelect";
import { partDirection } from "../src/parser/partDirection";
import { setupPanelNavigation } from "./panelNavigation";
import { initAnalysisTools, isStaleAnalysisReply, requestAnalysis, showAnalysisResult } from "./analysisTools";
// The renderer is reached ONLY through webview/render/backend.ts (roadmap
// item 12); vtk.js itself lives under webview/render/vtkjs/.
import {
  appendEvaluationRow,
  buildEvaluationRow,
  evaluationGrid,
  evaluationToCsv,
  evaluationToTsv,
  type EvaluationFieldInput,
  type EvaluationRow,
} from "../src/parser/evaluationTable";
import { displayAlternatives, displayScaleFor, fieldUnitLabel, labelWithUnit } from "../src/parser/fieldDimensions";
import type { GridAxes, OrientationMarker, PropStyle, RGeometry, RPlane, RProp, RView, RenderBackend, ScalarBar } from "./render/backend";
import { createVtkJsBackend } from "./render/vtkjs/backend";
import { createVtkWasmBackend } from "./render/vtkwasm/backend";
import { fallbackMessage, RendererFallbackReason } from "../src/parser/render/rendererSelect";
import { animateSnapCamera, snapCamera } from "./render/cameraOps";
import { initCommandLine } from "./commandLine";
import { STANDARD_VIEW_DIRECTIONS, type CommandAction } from "../src/parser/commandSpec";
import { buildCellIndex, cellPointIds, CellIndex } from "../src/parser/render/cellArrays";
import {
  beamBoxGlyphSet,
  beamGlyphSet,
  beamIBeamGlyphSet,
  gaussColoring,
  gaussGlyphSet,
  PrincipalGlyphInput,
  principalGlyphSet,
  principalSignColoring,
  QuiverData,
  quiverColoring,
  quiverGlyphSet,
  radiusColoring,
  sphereFieldColoring,
  sphereGlyphSet,
  sphereImpostorSet,
  stickImpostorSet,
} from "../src/parser/render/glyphSets";
import { integrationFieldMeanPerElement, integrationValuesForElement } from "../src/parser/gaussPoints";
import { CONCRETE_TENSOR_FIELDS, computeTensorInvariants, TensorInvariant, VIEWER_TENSOR_INVARIANTS } from "../src/parser/tensorInvariants";
import { transformFieldModel, type CoordinateFrame } from "../src/parser/transformField";
import { ctfPointsFromStops, fieldColoring } from "../src/parser/render/scalarColoring";
import type { DepthSnapshot, RPlaneWidget, RVolume } from "./render/backend";
import type { Vec3 } from "../src/parser/render/types";
import { angleAt, clipFromPlane, planeFromClip, polylineLength } from "../src/parser/render/widgetMath";
import { lightPlacement } from "../src/parser/render/lightMode";
import { createScreenLabelPickSession, pickScreenLabels, projectPoints, projectSinglePoint, type ScreenLabelPick, type ScreenLabelPickSession } from "../src/parser/render/labelLayout";
import { cellLabelText, createCellLabelPointBuilder, isLabelSource, isLabelTarget, LabelSource, LabelTarget } from "../src/parser/render/cellLabels";
import type { ScalarColoring } from "../src/parser/render/types";
import { renderStreamlinePanel, StreamlinePanelState } from "./streamlinePanel";
import {
  appendSeedPoint,
  buildStreamlineRequest,
  defaultStreamlineForm,
  defaultStreamlineStyle,
  formatVec3,
  planeSeedsFromClip,
  previewSeedPoints,
  StreamSeedKind,
  StreamlineStyle,
} from "../src/parser/streamlineForm";
import { buildStreamlineTubes } from "../src/parser/streamlineTubes";
import { renderFlowBalancePanel, FlowBalancePanelState } from "./flowBalancePanel";
import { renderAlePanel, type AlePanelState } from "./alePanel";
import type { LoadStepInfo } from "../src/problemtype/loadSteps";
import { conditionGlyphs as computeConditionGlyphs, previewConditionField } from "../src/parser/conditionGlyphs";
import { renderShapeHistoryPanel, shapeHistoryColor, type ShapeHistoryPanelState } from "./shapeHistoryPanel";
import type { ShapeHistoryResult } from "../src/parser/shapeHistory";
import type { AleSeries } from "../src/parser/aleQuality";
import { renderWindTunnelPanel } from "./windTunnelPanel";
import type { WindTunnelPanelState, WindTunnelPlanView, WindTunnelResultView } from "./windTunnelPanel";
import { flattenValues } from "../src/problemtype/api";
import { formulationRevolveAxis } from "../src/problemtype/revolveAxis";
import { buildWindTunnelRequest, defaultWindTunnelForm, planRequestOf, WIZARD_STEPS } from "../src/problemtype/windTunnel/form";
import { emptyOptimizationPanelState, renderOptimizationPanel, OptimizationPanelState } from "./optimizationPanel";
import { optimizationSummaryToCsv } from "../src/problemtype/optimization/summaryLog";
import { buildFlowBalanceRequest, defaultFlowBalanceForm } from "../src/parser/flowBalanceForm";
import type { FlowBalance } from "../src/parser/flowBalance";
import { renderModeAnimationPanel, updateModePhase, type ModePanelState } from "./modeAnimationPanel";
import { complexComponents, complexViewName, modeFrequencyLabel, pairComplexFields, type ComplexView } from "../src/parser/render/modeAnimation";
import { renderRecoverFluxPanel, type RecoverFluxPanelState, type RecoverFluxReport } from "./recoverFluxPanel";
import { renderSectionResultantPanel, type SectionResultantPanelState } from "./sectionResultantPanel";
import {
  sectionResultantToCsv,
  stressLinearizationToCsv,
  type SectionResultantReport,
  type StressLinearizationReport,
} from "../src/parser/sectionResultantTypes";
import { renderCombinePanel, type CombinePanelState } from "./combinePanel";
import { prepareLiveCombine, type CombineResult, type EnvelopeResult } from "../src/parser/loadCaseCombine";

import { EntityBlock, EntityKind, FieldData, MdpaModel, SubModelPart } from "../src/parser/types";
import { constraintNodeIds } from "../src/parser/constraintsParser";
import { openConstraintEditor } from "./constraintEditor";
import { buildConstraintLinks, describeConstraint, linearConstraintLine, nearestConstraintSegment, segmentsOfConstraint, type ConstraintLinks } from "../src/parser/constraintLinks";
import { computeGeometricMetricField, QualityReport, worstOrder } from "../src/parser/meshQuality";
import { beamLocalAxesW as beamLocalAxes, beamStatsW as beamStats, buildBeamDrawingW as buildBeamDrawing, buildDisplayGeometryW as buildDisplayGeometry, buildShellSlabW as buildShellSlab, deformOutlineLinesW as deformOutlineLines, detectLatticeW as detectLattice, explodeExpandW as explodeExpand, shellCellsW as shellCells, computeIsoSurfaceW as computeIsoSurface, computeMeshNormalsW as computeMeshNormals, computePartMeasuresW as computePartMeasures, computeMeshQualityW as computeMeshQuality, computeMeshSizeW as computeMeshSize, createScreenLabelPickerStreamW, createScreenLabelPickerW, defaultBeamRadiusW as defaultBeamRadius, defaultSphereRadiusW as defaultSphereRadius, initWasmCore, sphereStatsW as sphereStats, surfaceDefectsW, thresholdCellsW as thresholdCells, type ScreenLabelPickerStreamW, type ScreenLabelPickerW } from "./wasmCore";
import { computeSolverMetricField, computeSolverMetricsTs, SOLVER_METRIC_KEYS, SolverMetricKey } from "../src/parser/elementMetricsCore";
import { MeshSizeResult } from "../src/parser/meshSize";
import {
  formatMeasure,
  measureKey,
  measureName,
  MeasuresCache,
  PartMeasures,
  validateMeasuresCache,
} from "../src/parser/partMeasures";
import { MeshNormals } from "../src/parser/meshNormals";
import { SurfaceDefects } from "../src/parser/surfaceDefects";
import { pointInPolygon, SelectionSet, SelectionSeed, describeSeed, refreshSelection, resolveSeed } from "../src/parser/selectionCore";
import { renderSelectionPanel, updateSelectionPanel, SelectionPanelState, SelectionMode } from "./selectionPanel";
import { renderPropertyPanel } from "./propertiesPanel";
import {
  UserLayer,
  describeUserLayer,
  defaultLayerColor,
  isLayerNameAvailable,
  isValidLayerName,
  layerColorToHex,
  newLayerId,
  parseLayerColor,
  refreshUserLayers,
  resolveUserLayer,
  validateUserLayers,
} from "../src/parser/userLayers";
import { renderViewLayers } from "./viewLayers";
import { DEFAULT_OUTLINE_VIEW, OutlineViewSettings, flattenPartNodes, validateOutlineView } from "../src/parser/outlineView";

import {
  FieldIntegral,
  IntegralPanelState,
  renderIntegralPanel,
} from "./integralPanel";
import { isoLabelAnchor } from "../src/parser/isoSurface";
import { computePlaneCut } from "../src/parser/planeCut";
import { mirrorExpand } from "../src/parser/render/mirrorDisplay";
import { MIRROR_PLANES, mirrorPlaneAt, parseMirrorAction } from "../src/parser/render/mirrorPlanes";
import { revolveExpand, type RevolveSpec } from "../src/parser/render/revolveDisplay";
import { sectorExpand, type SectorSpec } from "../src/parser/render/sectorDisplay";
import type { ExplodeSpec } from "../src/parser/render/explodeDisplay";
import { Cell, prepareNodes, PreparedNodes } from "../src/parser/render/displayGeometry";
import {
  hideSummaryOverlay,
  renderSummaryOverlay,
  renderSummaryStats,
} from "./summaryPanel";
import type { MeshSummary } from "../src/parser/meshSummary";
import { OutlineCounts, OutlineExportUI, OutlineNode, renderOutline } from "./outline";
import { TOOLBAR_ICONS } from "../src/toolbarIcons";
import { rememberFolds } from "./menuFolds";
import { setupRibbon, type RibbonHandle, type RibbonState } from "./ribbon";
import { DEFAULT_RIBBON_TAB, sanitizeRibbonTab } from "../src/parser/ribbonSpec";
import {
  EXPORT_FORMAT_LABELS,
  EXPORT_MENU_GROUPS,
} from "../src/parser/writers/exportFormats";
import { renderQualityPanel } from "./qualityPanel";
import { renderRepairPanel, type RepairPanelState } from "./repairPanel";
import type { DiagnoseSummary, RepairStepName } from "../src/parser/repairLadder";
import { renderExportReportPanel } from "./exportReportPanel";
import {
  MeshSizeColor,
  MeshSizePanelState,
  MeshSizeWriteTarget,
  renderMeshSizePanel,
} from "./meshSizePanel";
import { activeComponent, FieldPanelState, renderFieldPanel } from "./fieldPanel";
import {
  SpherePanelInfo,
  SpherePanelState,
  renderSpherePanel,
} from "./spherePanel";
import {
  radiusField,
  sphereBlocks,
  SphereStats,
} from "../src/parser/sphereElements";
import { BeamPanelInfo, BeamPanelState, renderBeamPanel } from "./beamPanel";
import { ShellPanelInfo, ShellPanelState, renderShellPanel } from "./shellPanel";
import { AxesPanelInfo, AxesPanelState, renderAxesPanel } from "./axesPanel";
import { renderVolumePanel, type VolumePanelState, type VolumeViewMode } from "./volumePanel";
import type { Lattice } from "../src/parser/render/imageLattice";
import { OPACITY_PRESETS, opacityToData } from "../src/parser/render/opacityTransfer";
import {
  BeamStats,
} from "../src/parser/beamElements";
import {
  decimateAnchors,
  newellNormal,
} from "../src/parser/render/sections";
import { reviewComponent, type ReviewContour } from "../src/parser/reviewContour";
import { buildFieldInfo, FieldInfo, isDeformable, rangeForComponent, scalarAt, vectorAt } from "./fieldData";
import { measureBothWays, warpReliefPoint, warpVectorPoint } from "../src/parser/render/deformOutline";
import {
  contourAttach,
  cutCapEdgeGeometry,
  cutCapGeometry,
  cutCapScalars,
  fieldColoringFor,
  isoGeometry,
  ScalarStyle,
} from "./fieldRender";
import { COLORMAPS, DEFAULT_COLORMAP, colorAt, getColormap, isDivergingColormap } from "./colormaps";
import { FieldComponent, autoDeformScale, componentLabel, computeFieldRange, effectiveRange, fieldExtremes, resolveColorRange, spacedIsoValues, transformStops } from "../src/parser/fieldScalars";
import { STANDARD_VIEWS } from "../src/parser/shortcutCatalog";
import { resolveFieldDisplay, type FieldDisplayRequest } from "../src/parser/fieldDisplay";
import { LegendSpec } from "./screenshotLegend";
import { buildCapturePlan, captureBackground, captureFieldLabel, captureStepLabel, CaptureSettings, DEFAULT_CAPTURE_SETTINGS } from "../src/parser/capturePlan";
import { composeCaptureOverlays, CaptureOverlay } from "./captureCompositor";
import { evaluateCaption } from "../src/parser/captionTokens";
import { cycleIndex, withinPickRadius, pickStackLabel, stepDirection, PICK_STACK_MAX } from "../src/parser/pickStack";
import { renderScreenshotPanel, setCaptionCompletionContext } from "./screenshotPanel";
import { blockCentroids } from "../src/parser/render/hardwareSelection";
import { resolveEntity, resolvePick } from "../src/parser/pickResolve";
import { polyhedronOfElement } from "../src/parser/polyhedraTopology";
import { buildMembershipIndex, MembershipIndex } from "../src/parser/smpMembership";
import { findIsolatedNodeIds, findIsolatedNodeIdsInScope } from "../src/parser/isolatedNodes";
import { VtkCellType } from "../src/parser/geometryMap";
import {
  InspectPanelState,
  InspectSelection,
  MeasureResult,
  renderInspectPanel,
} from "./inspectPanel";
import {
  DEFAULT_LIGHTING_STATE,
  LightingState,
  renderLightingPanel,
} from "./lightingPanel";
import {
  BookmarksPanelState,
  CameraBookmark,
  renderBookmarksPanel,
} from "./bookmarksPanel";
import { SeriesPanelState, renderSeriesPanel } from "./seriesPanel";
import { initPlotPane } from "./plots/pane";
import { femPlotContext } from "../src/parser/plot/fem";
import { extractSubModelParts, findSubModelPart } from "../src/parser/subModelPartExtract";
import { caseSupports, freeMotions, FREE_MOTION_VARIABLE, type FreeMotionsResult } from "../src/parser/freeMotions";
import { ProbePanelState, renderProbePanel, probeResultToCsv } from "./probePanel";
import type { ProbeResult } from "../src/parser/pathProbe";
import { RecordPanelState, renderRecordPanel } from "./recordPanel";
import { canRecordVideo, canEncodeMp4, encodeRecording } from "./videoRecord";
import { RecordingClient } from "./recordingClient";
import { RecordManifest, includedFrames, validateReview } from "../src/parser/recordSession";
import {
  DEFAULT_RECORD_SETTINGS,
  RecordSettings,
  buildRecordPlan,
} from "../src/parser/recordPlan";
import { FieldSeries, seriesToCsv } from "../src/parser/fieldSeries";
import type { FlowSeries } from "../src/parser/flowBalance";
import { aleSeriesToCsv, flowBalanceToCsv, flowSeriesToCsv, integralsToCsv, meshSizeToCsv, qualityToCsv, shapeHistoryToCsv } from "../src/parser/analysisExport";
import {
  DataTablePanelState,
  PAGE_ROWS,
  renderDataTablePanel,
} from "./dataTablePanel";
import {
  TABLE_KINDS,
  TableKind,
  TableOptions,
  TableView,
  prepareTable,
  tableRowCount,
} from "../src/parser/dataTable";
import {
  PANE_LAYOUTS,
  PANE_LAYOUT_LABELS,
  PaneLayoutId,
  PaneViewport,
  isPaneLayout,
  paneCssRect,
  paneViewports,
} from "../src/parser/paneLayout";
import { paneDraws, reconcilePaneHidden, setPaneHidden } from "../src/parser/paneVisibility";
import {
  DEFAULT_LINK_SETTINGS,
  LinkKind,
  SavedLink,
  applyFieldPayload,
  applyRangePayload,
  fieldPayload,
  rangePayload,
  validateCameraPayload,
  validateClipPayload,
  validateLinkSettings,
} from "../src/parser/previewLink";
import { renderLinkPanel, LinkPanelState } from "./linkPanel";
import {
  ClipAxis,
  PaneClipState,
  PaneFieldState,
  clonePaneClipState,
  clonePaneFieldState,
  defaultPaneClipState,
  defaultPaneFieldState,
  paneLabel,
  reconcilePaneStates,
} from "../src/parser/paneView";
import { CameraState } from "../src/parser/cameraState";
import {
  buildCameraChangedPayload,
  buildPanelFocusedPayload,
  buildSelectionChangedPayload,
  isNavPreset,
} from "../src/parser/embedderContract";
import {
  PanelId,
  PANEL_IDS,
  ViewState,
  emptyViewState,
  fieldToSaved,
  pruneViewState,
  savedToField,
  serializeViewState,
  validateViewState,
} from "../src/parser/viewState";
import { applyViewTemplate, parseViewTemplate, toTemplate } from "../src/parser/viewTemplate";
import { RGB, getThemePalette, getThemeBackground } from "./themes";
import { NavControls, NavSlot } from "./navControls";
import { PanelDock } from "./panelDock";
import { TimelineControl } from "./timeline";
import { UI_GLYPHS } from "../src/uiGlyphs";
import { initSidebarSections } from "./sidebar";
import { initSidebarResize } from "./sidebarResize";
import { initFileMenu } from "./fileMenu";
import { setupDropdown, type DropdownHandle } from "./dropdownMenu";
import {
  applyDocumentInfo,
  clearFrameStatus,
  setEngineStatus,
  setFollowStatus,
  setFrameStatus,
  setModelCounts,
  setPickStatus,
} from "./statusBar";
import { followTranslation, translateCamera } from "../src/parser/cameraFollow";
import type { DocumentInfoMessage, EngineStatusMessage } from "../src/documentInfo";
import { isEngineState } from "../src/statusStats";
import {
  initMeshMod,
  setRefineCounter,
  setMeshModFields,
  setMeshModParts,
  setMeshModProgress,
  setMeshModSpheres,
  setMergeMeshPaths,
} from "./meshMod";
import { initEditHistory, renderOpHistory } from "./editHistory";
import {
  initVariablesPanel,
  setVariablesModel,
  consumePendingFocus,
  setVariableDistancePath,
  setVariableTransferPath,
  setVariablesProgress,
  settleVariableRows,
  variableRowKeys,
  revealVariableRow,
} from "./variablesPanel";
import { noteFieldFire, drainPendingFieldFire } from "./fieldRegistry";
import { setRuntimeLocale, t } from "../src/parser/i18n/runtime";
import { initOpQueue, stageLoadedOps } from "./opQueue";
import {
  initProblemtype, setSectionDesigner,
  setProblemtypeCatalog,
  setProblemtypeCase,
  setProblemtypeRestartPicked,
  setProblemtypeTableImported,
  setMaterialPresets,
  setProblemtypeModel,
  setProblemtypePreflight,
  setPreflightFrameHandler,
  setPreflightTargetHandler,
  setCaseStateListener,
  setConditionPreviewHandler,
  setPartDirectionHandler,
  setConstraintEditorHandler,
  setConditionGlyphsToggleHandler,
  currentProblemtypeDecl,
  currentCaseState,
  setProblemtypeStatus,
  setProblemtypeEstimate,
  setProblemtypeCapability,
} from "./problemtype";
import {
  initFlowgraphPane,
  showFlowgraphPane,
  loadFlowgraphParams,
} from "./flowgraphPane";

declare function acquireVsCodeApi(): { postMessage(msg: unknown): void };
const vscode = acquireVsCodeApi();

// Per-SubModelPart export dropdown chrome (icon + the same formats the File menu
// offers), passed into the outline tree.
const OUTLINE_EXPORT_UI: OutlineExportUI = {
  // Row actions use the chrome glyph set where it has a match; opacity and
  // organize keep their TikZ icons (no equivalent glyph).
  icon: UI_GLYPHS.download,
  deleteIcon: UI_GLYPHS.trash,
  infoIcon: UI_GLYPHS.info,
  renameIcon: UI_GLYPHS.pencil,
  opacityIcon: TOOLBAR_ICONS.opacity,
  paneIcon: TOOLBAR_ICONS.grid,
  organizeIcon: TOOLBAR_ICONS.tree,
  formats: EXPORT_MENU_GROUPS.flatMap((group) =>
    group.extensions.map((ext) => ({
      ext,
      label: EXPORT_FORMAT_LABELS[ext],
      group: group.label,
    }))
  ),
};

/** Every SubModelPart path, for the organize menu's move/merge destinations. */
function allSubModelPartPaths(model: MdpaModel): string[] {
  const out: string[] = [];
  const walk = (parts: SubModelPart[]): void => {
    for (const p of parts) {
      out.push(p.path);
      walk(p.children);
    }
  };
  walk(model.subModelParts);
  return out;
}

/** Recursive (subtree) entity counts for a SubModelPart's info dropdown. */
function subModelPartCounts(part: SubModelPart): OutlineCounts {
  const c: OutlineCounts = {
    nodes: part.nodeIds.length,
    conditions: part.conditionIds.length,
    elements: part.elementIds.length,
    geometries: part.geometryIds.length,
    subModelParts: part.children.length,
  };
  for (const child of part.children) {
    const cc = subModelPartCounts(child);
    c.nodes += cc.nodes;
    c.conditions += cc.conditions;
    c.elements += cc.elements;
    c.geometries += cc.geometries;
    c.subModelParts += cc.subModelParts;
  }
  return c;
}

// One pane's view of a layer is an RProp: its own actor AND its own mapper
// over the layer's single shared RGeometry. A mapper per pane rather than an
// actor per pane because clipping planes live on the MAPPER — a per-pane clip
// has no other shape. It costs nothing on the GPU under vtk.js: a single actor
// added to N renderers already builds N OpenGL actor nodes, each calling
// `addMissingNode(getMapper())` against its OWN `_renderableChildMap`
// (Rendering/SceneGraph/ViewNode.js), so there were always N OpenGL mapper
// nodes and N VBOs. What is genuinely shared — the geometry, i.e. everything
// buildDisplayGeometry computes — still is.

// A layer that may have been built (polydata exists) or not yet (lazy).
interface Layer {
  id: string;
  /** One entry per pane, parallel to `panes`. */
  props: RProp[];
  /** Built once by buildLayerGeometry; every pane's mapper reads this one. */
  geometry?: RGeometry;
  /** Lazily built from `geometry.data` on the first pick that lands on the layer. */
  cellIndex?: CellIndex;
  color: RGB;
  paletteIndex: number;
  /**
   * What the USER asked for — what the outline checkbox shows and what
   * snapshotVisibility carries across a rebuild. Never written by an overlay.
   */
  visible: boolean;
  /**
   * Set when an overlay layer stands in for this one and draws it better (the
   * sphere glyphs replacing their one-node blocks, which would otherwise
   * double-draw as points inside every sphere). Kept apart from `visible`
   * precisely so it cannot be mistaken for intent: overloading `visible` would
   * leave the outline checkbox ticked on a hidden layer, and would let
   * snapshotVisibility persist a temporary suppression as a user preference.
   */
  suppressed?: boolean;
  /**
   * Pane indices this layer is hidden in (src/parser/paneVisibility.ts). A
   * FILTER on top of `visible`, not a replacement: the outline checkbox is
   * still the master switch, and `undefined` means "every pane", so a layer
   * nobody scoped draws exactly as it always did.
   */
  paneHidden?: number[];
  /**
   * Set when a hidden user (view) layer contains this base layer. Kept apart
   * from `suppressed` (LOD / spheres / selection isolate) so the three
   * transient suppressions and the persistent view-layer grouping compose
   * rather than clobber each other — both must be clear for the layer to draw.
   */
  userSuppressed?: boolean;
  /** Set while the Volume view stands in for the surface layers (kept apart so it composes with the other suppressions). */
  volumeSuppressed?: boolean;
  /**
   * View-layer colour override (the topmost visible containing layer wins).
   * `color` keeps the palette original; this is the display override only, so
   * deleting the layer restores the base colour without a rebuild.
   */
  userColor?: RGB;
  built: boolean;
  // Kept for lazy build
  pendingCells?: Cell[];
  /**
   * The node table the pending cells resolve against. Peer (compare) layers
   * carry the peer's own table; every other layer leaves this unset and reads
   * the document's — which is what keeps `setLayerVisible`'s lazy build
   * correct for both without a second code path.
   */
  prep?: PreparedNodes;
  /**
   * Set only for the base Elements/Conditions/Geometries block layers — the
   * homogeneous ones a picked cell can be unambiguously resolved against (a
   * SubModelPart layer mixes kinds and ids can collide across them, so those
   * stay unpickable — see the Inspect click handler). Drives both whether the
   * actor is pickable and which `elementById`/`conditionById`/`geometryById`
   * map a resolved entity id is looked up in.
   */
  pickKind?: EntityKind;
  /** Pick maps (see displayGeometry.ts), present only when pickKind is set and the layer is built. */
  pointGlobalIds?: Int32Array;
  cellEntityIds?: Int32Array;
  /** 0..1, default 1 (opaque) — set by the outline row's opacity popover. */
  opacity: number;
  /**
   * Pinned edge-off layers (isolated-nodes diagnostics, mid-nodes overlay,
   * node-only SubModelPart layers): point geometry where edges are meaningless.
   * The global edge toggle never re-enables these.
   */
  edgesPinnedOff?: boolean;
}

/** Whether a layer's actor should currently be drawn. */
function layerShouldDraw(layer: Layer, paneIndex: number): boolean {
  return (
    (document.body.dataset.lodPreview !== "1" || layer.id === LOD_PREVIEW_LAYER_ID) &&
    layer.visible && layer.built && !layer.suppressed && !layer.userSuppressed && !layer.volumeSuppressed && paneDraws(layer.paneHidden, paneIndex) && compareDraws(layer, paneIndex)
  );
}

/** Pushes a layer's draw rule onto its prop in every pane (each pane answers for itself). */
function applyLayerVisibility(layer: Layer): void {
  eachProp(layer, (prop, i) => prop.setVisible(layerShouldDraw(layer, i)));
}

// --- DOM ----------------------------------------------------------------
const loadingEl = document.getElementById("loading") as HTMLElement;
const loadingBarEl = document.getElementById("loading-bar") as HTMLElement;
const loadingLabelEl = document.getElementById("loading-label") as HTMLElement;
const loadingCancelEl = document.getElementById("loading-cancel") as HTMLButtonElement | null;
if (loadingCancelEl) {
  const cancelBtn = loadingCancelEl;
  cancelBtn.addEventListener("click", () => {
    vscode.postMessage({ type: "vtkCancelFrame" });
    loadingLabelEl.textContent = t("Cancelling…");
    cancelBtn.disabled = true;
  });
}
const appEl = document.getElementById("app") as HTMLElement;
const renderRoot = document.getElementById("render-root") as HTMLElement;
const viewport = document.getElementById("viewport") as HTMLElement;
// The VTK canvas + its overlays live in #vtk-sub, the top/left half of #viewport;
// the embedded Flowgraph editor takes the other half. Overlays and controls
// parent to #vtk-sub so they stay pinned to the mesh view when the split opens.
const vtkSub = (document.getElementById("vtk-sub") as HTMLElement) ?? viewport;
const outlineEl = document.getElementById("outline") as HTMLElement;
const viewLayersEl = document.getElementById("view-layers") as HTMLElement | null;
const statsEl = document.getElementById("stats") as HTMLElement;

const labelsEl = document.createElement("div");
labelsEl.id = "labels";
vtkSub.appendChild(labelsEl);

// Contour-level labels for the iso overlay (roadmap item 38): one DOM label per
// level, re-projected on every render through its own pane's camera.
const isoLabelsEl = document.createElement("div");
isoLabelsEl.id = "iso-labels";
vtkSub.appendChild(isoLabelsEl);
const isoLabels: { pane: Pane; pos: [number, number, number]; el: HTMLElement }[] = [];

function clearIsoLabels(pane?: Pane): void {
  for (let i = isoLabels.length - 1; i >= 0; i--) {
    if (pane && isoLabels[i].pane !== pane) continue;
    isoLabels[i].el.remove();
    isoLabels.splice(i, 1);
  }
}

function positionIsoLabels(): void {
  if (!backend) return;
  for (const l of isoLabels) {
    const [left, top] = backend.worldToDisplay(l.pane.view, l.pos[0], l.pos[1], l.pos[2]);
    l.el.style.left = `${left}px`;
    l.el.style.top = `${top}px`;
  }
}

const summaryOverlayEl = document.createElement("div");
summaryOverlayEl.id = "summary-overlay";
summaryOverlayEl.hidden = true;
vtkSub.appendChild(summaryOverlayEl);

const messageEl = document.createElement("div");
messageEl.id = "message";
vtkSub.appendChild(messageEl);

const qualityPanelEl = document.createElement("div");
qualityPanelEl.id = "quality-panel";
qualityPanelEl.style.display = "none";
vtkSub.appendChild(qualityPanelEl);
const repairPanelEl = document.createElement("div");
repairPanelEl.id = "repair-panel";
repairPanelEl.style.display = "none";
vtkSub.appendChild(repairPanelEl);

const exportReportPanelEl = document.createElement("div");
exportReportPanelEl.id = "export-report-panel";
exportReportPanelEl.style.display = "none";
vtkSub.appendChild(exportReportPanelEl);
let exportReports: import("../src/parser/exportReport").ExportReport[] = [];

const meshSizePanelEl = document.createElement("div");
meshSizePanelEl.id = "meshsize-panel";
meshSizePanelEl.style.display = "none";
vtkSub.appendChild(meshSizePanelEl);

const fieldPanelEl = document.createElement("div");
fieldPanelEl.id = "field-panel";
fieldPanelEl.style.display = "none";
vtkSub.appendChild(fieldPanelEl);

const spherePanelEl = document.createElement("div");
spherePanelEl.id = "sphere-panel";
spherePanelEl.style.display = "none";
vtkSub.appendChild(spherePanelEl);

const beamPanelEl = document.createElement("div");
beamPanelEl.id = "beam-panel";
beamPanelEl.style.display = "none";
vtkSub.appendChild(beamPanelEl);

const shellPanelEl = document.createElement("div");
shellPanelEl.id = "shell-panel";
shellPanelEl.style.display = "none";
vtkSub.appendChild(shellPanelEl);

const axesPanelEl = document.createElement("div");
axesPanelEl.id = "axes-panel";
axesPanelEl.style.display = "none";
vtkSub.appendChild(axesPanelEl);

const volumePanelEl = document.createElement("div");
volumePanelEl.id = "volume-panel";
volumePanelEl.style.display = "none";
vtkSub.appendChild(volumePanelEl);

const integralPanelEl = document.createElement("div");
integralPanelEl.id = "integral-panel";
integralPanelEl.style.display = "none";
vtkSub.appendChild(integralPanelEl);
const streamlinePanelEl = document.createElement("div");
streamlinePanelEl.id = "streamline-panel";
streamlinePanelEl.style.display = "none";
vtkSub.appendChild(streamlinePanelEl);
const flowPanelEl = document.createElement("div");
flowPanelEl.id = "flow-panel";
flowPanelEl.style.display = "none";
vtkSub.appendChild(flowPanelEl);
const recoverPanelEl = document.createElement("div");
recoverPanelEl.id = "recover-panel";
recoverPanelEl.style.display = "none";
vtkSub.appendChild(recoverPanelEl);
const sectionResultantPanelEl = document.createElement("div");
sectionResultantPanelEl.id = "section-resultant-panel";
sectionResultantPanelEl.style.display = "none";
vtkSub.appendChild(sectionResultantPanelEl);
const combinePanelEl = document.createElement("div");
combinePanelEl.id = "combine-panel";
combinePanelEl.style.display = "none";
vtkSub.appendChild(combinePanelEl);
const modePanelEl = document.createElement("div");
modePanelEl.id = "mode-panel";
modePanelEl.style.display = "none";
vtkSub.appendChild(modePanelEl);
const alePanelEl = document.createElement("div");
alePanelEl.id = "ale-panel";
alePanelEl.style.display = "none";
vtkSub.appendChild(alePanelEl);
const shapeHistoryPanelEl = document.createElement("div");
shapeHistoryPanelEl.id = "shape-history-panel";
shapeHistoryPanelEl.style.display = "none";
vtkSub.appendChild(shapeHistoryPanelEl);
const linkPanelEl = document.createElement("div");
linkPanelEl.id = "link-panel";
linkPanelEl.style.display = "none";
vtkSub.appendChild(linkPanelEl);
const windTunnelPanelEl = document.createElement("div");
windTunnelPanelEl.id = "wind-tunnel-panel";
windTunnelPanelEl.style.display = "none";
vtkSub.appendChild(windTunnelPanelEl);
const optimizationPanelEl = document.createElement("div");
optimizationPanelEl.id = "optimization-panel";
optimizationPanelEl.style.display = "none";
vtkSub.appendChild(optimizationPanelEl);

const inspectPanelEl = document.createElement("div");
inspectPanelEl.id = "inspect-panel";
inspectPanelEl.style.display = "none";
vtkSub.appendChild(inspectPanelEl);

const lightingPanelEl = document.createElement("div");
lightingPanelEl.id = "lighting-panel";
lightingPanelEl.style.display = "none";
vtkSub.appendChild(lightingPanelEl);

const bookmarksPanelEl = document.createElement("div");
bookmarksPanelEl.id = "bookmarks-panel";
bookmarksPanelEl.style.display = "none";
vtkSub.appendChild(bookmarksPanelEl);

const dataTablePanelEl = document.createElement("div");
dataTablePanelEl.id = "data-table-panel";
dataTablePanelEl.style.display = "none";
vtkSub.appendChild(dataTablePanelEl);

// Pane borders + focus cue for the split view. Inside #render-root so its
// percentages match the canvas exactly, and non-interactive so clicks reach
// the canvas beneath.
const paneChromeEl = document.createElement("div");
paneChromeEl.id = "pane-chrome";
paneChromeEl.style.display = "none";
renderRoot.appendChild(paneChromeEl);

const seriesPanelEl = document.createElement("div");
seriesPanelEl.id = "series-panel";
seriesPanelEl.style.display = "none";
vtkSub.appendChild(seriesPanelEl);

// The line-probe panel (Inspect ▸ Probe line): a distance-versus-value
// profile over the CURRENT frame, computed by the host (meshio++ is
// host-only) — webview/probePanel.ts.
const probePanelEl = document.createElement("div");
probePanelEl.id = "probe-panel";
probePanelEl.style.display = "none";
vtkSub.appendChild(probePanelEl);

const screenshotPanelEl = document.createElement("div");
screenshotPanelEl.id = "screenshot-panel";
screenshotPanelEl.style.display = "none";
vtkSub.appendChild(screenshotPanelEl);

const recordPanelEl = document.createElement("div");
recordPanelEl.id = "record-panel";
recordPanelEl.style.display = "none";
vtkSub.appendChild(recordPanelEl);

const selectionPanelEl = document.createElement("div");
selectionPanelEl.id = "selection-panel";
selectionPanelEl.style.display = "none";
vtkSub.appendChild(selectionPanelEl);

const propertiesPanelEl = document.createElement("div");
propertiesPanelEl.id = "properties-panel";
propertiesPanelEl.style.display = "none";
vtkSub.appendChild(propertiesPanelEl);

// --- Scene --------------------------------------------------------------
// The host picks the backend (data-renderer, see src/previewHtml.ts). vtk.js
// is created right here, synchronously, exactly where it always was — so its
// start-up order (canvas DOM order, listener order) is unchanged. VTK-wasm
// boots asynchronously at the end of this module (bootVtkWasm), falling back
// to vtk.js with a reason; host messages that arrive before the scene exists
// are queued and replayed (see the message listener).
const requestedRenderer: "vtkjs" | "vtkwasm" = document.body.dataset.renderer === "vtkwasm" ? "vtkwasm" : "vtkjs";
let backend!: RenderBackend;
/** Set once the backend and pane 0 exist; host messages wait for it. */
let sceneReady = false;
const pendingHostMessages: MessageEvent[] = [];
/** A renderer fallback to announce once the first scene is on screen. */
let rendererNote: string | undefined = document.body.dataset.rendererFallback
  ? fallbackMessage(document.body.dataset.rendererFallback as RendererFallbackReason)
  : undefined;

/** Says once, on the first scene, why the requested renderer is not the one drawing. */
function showRendererNote(): void {
  if (!rendererNote) return;
  messageEl.textContent = rendererNote;
  rendererNote = undefined;
}

function sceneBackground(): RGB {
  return getThemeBackground(document.body.dataset.theme ?? "auto") ?? readThemeBackground();
}

function createVtkJs(): RenderBackend {
  return createVtkJsBackend({ container: renderRoot, background: sceneBackground() });
}

if (requestedRenderer === "vtkjs") backend = createVtkJs();

// --- Split view: panes ----------------------------------------------------
//
// A pane is a VIEWPORT RECT on this one render window, not a second canvas:
// the backend draws N views (renderers) into a single window, each with its
// own camera, over geometry shared by every pane. Under vtk.js almost
// everything a split view normally has to hand-roll is native: the interactor
// routes each event to the renderer under the pointer, the manipulators
// normalize drags by that renderer's own viewport size, and the picker clips
// to it — so there is no input gate, no sensitivity fudge and no pane-relative
// NDC math anywhere in this file.
//
// What is per-pane and what is not: the CAMERA, the FIELD settings and the
// CLIP plane are per-pane; which layers exist, their visibility, colour,
// opacity and display mode are global, because those are edited from one
// outline tree with one checkbox per layer and the want here is different
// fields, not different layer sets.
interface Pane {
  view: RView;
  /** Per-pane cube axes: the actor binds a camera at construction. */
  grid: GridAxes;
  /** Everything the Field panel edits — see src/parser/paneView.ts. */
  field: PaneFieldState;
  /** Everything the nav dock's Clip group edits. */
  clip: PaneClipState;
  /** This pane's clipping plane; clipping planes live on the mapper, which is
   *  why every layer carries a prop (actor + mapper) per pane. */
  clipPlane: RPlane;
  /**
   * The field overlays this pane draws (contour / quiver / iso:N / threshold
   * and the two cut-cap actors), added ONLY to this pane's renderer. They are
   * deliberately not in the global `layers` map: they differ per pane in
   * geometry, not merely in properties.
   */
  overlays: Map<string, RProp>;
  /** In-scene legend, one per pane since each pane colours by its own field. */
  scalarBar: ScalarBar;
  /** Whether this pane's base layers are forced to wireframe under an overlay. */
  dimmed: boolean;
  /** The deformed surface on screen, and what the vertex shader needs to move it without a rebuild. */
  warpSurface?: { prop: RProp; nodeIds: ArrayLike<number>; builtScale: number; ready?: boolean };
}
let paneLayout: PaneLayoutId = "1x1";
const panes: Pane[] = [];

// No renderer-level opt-in needed for the per-layer opacity sliders (see
// setLayerOpacity) under vtk.js: this vtk.js version always routes any actor with
// opacity < 1 through vtkOrderIndependentTranslucentPass automatically
// (Rendering/OpenGL/ForwardPass.js — gated on the actor's own translucency,
// not on any renderer flag). renderer.setUseDepthPeeling/
// setMaximumNumberOfPeels/setOcclusionRatio are vestigial on this version —
// OrderIndependentTranslucentPass.js never reads them — so they're
// deliberately not called here; doing so would suggest they matter when they
// don't. Known caveat verified against this repo's own precedent (the
// pre-existing 0.5-opacity quadratic mid-node overlay): under a software
// WebGL2 rasterizer (e.g. headless/CI, or a remote/WSL VS Code session with
// no GPU passthrough), the OIT composite can render translucent layers at
// full opacity instead of blending — a vtk.js/driver limitation, not
// something this extension can work around from the outside.

// --- Interaction --------------------------------------------------------
// The backend owns the interactor (rotate/pan/zoom); the resize observer keeps
// its canvas matched to the container.
new ResizeObserver(() => {
  if (!backend || screenshotCapturing || recordingActive) return;
  backend.resize();
  if (showNodeIds) requestLabelUpdate();
}).observe(renderRoot);

// --- Reopenable view state ------------------------------------------------
// Declared ahead of `render()`, which pings `scheduleViewSave`: a `let` read
// before its line has run is a ReferenceError, not undefined.
/** True once the host's first `viewLayers` reply arrived. Nothing is saved before it, or a
 *  half-initialised webview could overwrite the sidecar it has not read yet. */
let viewSidecarLoaded = false;
/** True while a saved view is being applied: those calls must not echo a save. */
let restoringView = false;
/** The saved view waiting for a built scene to be applied to (one-shot). */
let pendingView: ViewState | undefined;
let viewSaveTimer: number | undefined;
/** Serialized view last written (or taken as the baseline), so only a real change posts. */
let lastViewJson = "";

// --- Linked previews --------------------------------------------------------
// State the link sync reads from `render()`, so it is declared ahead of it. The
// rules live in src/parser/previewLink.ts and the relay in the host hub
// (src/parser/previewLinkHub.ts); this module only reports what changed here and
// applies what the host says changed elsewhere.
let linkPanelVisible = false;
let linkState: LinkPanelState = { linked: false, peers: [], settings: { ...DEFAULT_LINK_SETTINGS }, candidates: 0, notes: [] };
/** What was last sent or applied per setting, so an applied change is not echoed back. */
const lastLinkJson: Partial<Record<LinkKind, string>> = {};
let linkSyncTimer: number | undefined;
/** The frame a link asked for, so its arrival is not reported as the user's own step. */
let linkFramePending: number | undefined;
/** The compared runs a restored view remembers while their previews are not open yet. */
let pendingLinkIdentity: SavedLink | undefined;

let embedderCamTimer: number | undefined;
let lastEmbedderCamJson = "";
let embedderSelTimer: number | undefined;
let lastEmbedderSelJson = "";

function emitPanelFocused(panelId: string): void {
  vscode.postMessage(buildPanelFocusedPayload(panelId));
}

function emitEmbedderCameraChangedNow(): void {
  if (embedderCamTimer !== undefined) {
    clearTimeout(embedderCamTimer);
    embedderCamTimer = undefined;
  }
  if (!model || panes.length === 0) return;
  const payload = buildCameraChangedPayload(captureCameraState());
  const json = JSON.stringify(payload.camera);
  if (json === lastEmbedderCamJson) return;
  lastEmbedderCamJson = json;
  vscode.postMessage(payload);
}

function scheduleEmbedderCameraChanged(): void {
  if (!model || embedderCamTimer !== undefined) return;
  embedderCamTimer = window.setTimeout(() => {
    embedderCamTimer = undefined;
    emitEmbedderCameraChangedNow();
  }, 80);
}

function flushEmbedderSelectionChanged(): void {
  embedderSelTimer = undefined;
  const active = selectionSets[selectionActiveIndex];
  const nodeIds = active?.nodes ?? [];
  const elementIds = active?.kinds.Elements ?? [];
  const conditionIds = active?.kinds.Conditions ?? [];
  const geometryIds = active?.kinds.Geometries ?? [];
  const payload = buildSelectionChangedPayload({
    nodeIds,
    elementIds,
    conditionIds,
    geometryIds,
    subModelParts: active?.name ? [active.name] : [],
  });
  const json = JSON.stringify(payload);
  if (json === lastEmbedderSelJson) return;
  lastEmbedderSelJson = json;
  vscode.postMessage(payload);
}

function scheduleEmbedderSelectionChanged(): void {
  if (embedderSelTimer !== undefined) clearTimeout(embedderSelTimer);
  embedderSelTimer = window.setTimeout(flushEmbedderSelectionChanged, 80);
}

/** Draws the scene now (every backend renders synchronously — see backend.ts). */
function render(): void {
  captureSceneRevision++;
  syncSharedCamera();
  // Headless `view_render` polls this counter: the loop renders on demand, so
  // a settled count means the scene settled (no fixed sleep to race).
  (window as unknown as { __mdpaFramesDrawn?: number }).__mdpaFramesDrawn = captureSceneRevision;
  backend?.render();
  positionIsoLabels();
  updateConstraintLinkAnchor();
  scheduleViewSave();
  scheduleLinkSync();
  scheduleEmbedderCameraChanged();
}

// --- Orientation cube + grid --------------------------------------------
let orientationCube!: OrientationMarker;
/** Stops a running cube-driven camera ease (any new pointer or wheel input cancels it). */
let cancelCubeAnimation: () => void = () => {};

/** The orientation cube and pane 0, once a backend exists. */
function initScene(): void {
  orientationCube = backend.createOrientationMarker(
    focusedView,
    (normal, up) => {
      stopFollow();
      cancelCubeAnimation();
      cancelCubeAnimation = animateSnapCamera(focusedView(), normal, render, up);
    },
    document.body.dataset.theme ?? "auto"
  );
  // Pane 0 is the view that already existed, so a single-pane session is
  // byte-for-byte the previous behaviour.
  panes.push(makePane(backend.firstView, document.body.dataset.theme ?? "auto"));
  backend.firstView.setViewport(...paneViewports("1x1")[0]);
}
if (backend) initScene();

/** A pane over an existing view, with default (or seeded) view state. */
function makePane(view: RView, theme: string, seed?: Pane): Pane {
  return {
    view,
    grid: view.createGridAxes(theme),
    field: seed ? clonePaneFieldState(seed.field) : defaultPaneFieldState(DEFAULT_COLORMAP),
    clip: seed ? clonePaneClipState(seed.clip) : defaultPaneClipState(),
    clipPlane: backend.createPlane(),
    overlays: new Map<string, RProp>(),
    scalarBar: view.createScalarBar(theme),
    dimmed: false,
  };
}

/**
 * The pane every pane-scoped action applies to: the one the pointer last
 * pressed or released in.
 *
 * vtk.js tracks a poked renderer per pointer event, and that is the right
 * answer WHILE the pointer is over the canvas — but it is not a latch.
 * `handlePointerLeave` re-runs `findPokedRenderer` with the leave coordinates,
 * which are outside every viewport, and that falls through to
 * `interactiveren ?? viewportren ?? rc[0]` — some other renderer entirely
 * in a split layout. So the
 * moment the pointer moves off the canvas to reach the toolbar, the Field
 * panel or the nav card, `getCurrentRenderer()` stops naming the pane the user
 * was working in — which is precisely when a Reset, a Frame, a clip drag or a
 * field change is about to be issued for it.
 *
 * Hence the latch: `latchFocusedPane` records the pane on a canvas press or
 * release, and it stays recorded until the next one. vtk.js keeps routing its
 * OWN orbit/pan/zoom by the live poked renderer, which is correct — that is
 * hover behaviour, and it never has to survive leaving the canvas.
 */
let focusedPaneIdx = 0;

function focusedPaneIndex(): number {
  return focusedPaneIdx < panes.length ? focusedPaneIdx : 0;
}

/** Records the pane under the pointer, if the poked view is one. */
function latchFocusedPane(): void {
  const current = backend.pokedView();
  const i = panes.findIndex((p) => p.view === current);
  if (i >= 0) focusedPaneIdx = i;
}

function focusedView(): RView {
  return panes[focusedPaneIndex()].view;
}

/**
 * The pane every panel edits: the one you last touched.
 *
 * The same rule Reset, Frame, the camera bookmarks and the 1-6 view shortcuts
 * already follow, extended to the Field panel and the Clip group — rather than
 * a second, independent "current pane" selector that could disagree with the
 * focus border.
 */
function focusedPane(): Pane {
  return panes[focusedPaneIndex()];
}

/** Run something on every pane — geometry is shared, view state is not. */
function eachPane(fn: (pane: Pane, index: number) => void): void {
  panes.forEach(fn);
}

/** Run something on a layer's prop in every pane. */
function eachProp(layer: Layer, fn: (prop: RProp, index: number) => void): void {
  layer.props.forEach(fn);
}

/** A layer's prop in the focused pane — for bounds, which are camera-free. */
function focusedProp(layer: Layer): RProp | undefined {
  return layer.props[focusedPaneIndex()];
}

/** Applies one property update to a layer's prop in every pane. */
function styleLayer(layer: Layer, style: PropStyle): void {
  for (const p of layer.props) p.setStyle(style);
}

/**
 * The pane borders, as DOM.
 *
 * Panes are viewport rects on one canvas, so there is nothing to hit-test and
 * nothing to drag — these divs are `pointer-events: none` decoration sized in
 * percentages, and they double as the focus cue (which pane Reset/Frame will
 * act on), which the dividers alone could not show.
 */
function syncPaneChrome(): void {
  paneChromeEl.textContent = "";
  paneChromeEl.style.display = paneLayout === "1x1" ? "none" : "";
  if (paneLayout === "1x1") return;
  const focused = focusedPaneIndex();
  paneViewports(paneLayout).forEach((v: PaneViewport, i: number) => {
    const box = document.createElement("div");
    box.className = i === focused ? "pane-box focused" : "pane-box";
    const r = paneCssRect(v);
    box.style.left = `${r.left}%`;
    box.style.top = `${r.top}%`;
    box.style.width = `${r.width}%`;
    box.style.height = `${r.height}%`;
    paneChromeEl.appendChild(box);
  });
}

function syncLayoutMenu(): void {
  for (const id of PANE_LAYOUTS) {
    document
      .querySelector(`[data-action="layout:${id}"]`)
      ?.classList.toggle("active", id === paneLayout);
  }
}

/** Set by a saved view that compares two shapes: the compare pane follows the camera. */
let sharedCamera = false;

function syncSharedCamera(): void {
  if (!sharedCamera || !compareState || panes.length < 2) return;
  const from = focusedView();
  eachPane((pane) => {
    if (pane.view !== from) copyCamera(from, pane.view);
  });
}

/** Copies a camera so a new pane starts where the kept one is, then diverges. */
function copyCamera(from: RView, to: RView): void {
  const a = from.getActiveCamera();
  const b = to.getActiveCamera();
  b.setPosition(...a.getPosition());
  b.setFocalPoint(...a.getFocalPoint());
  b.setViewUp(...a.getViewUp());
  b.setParallelProjection(a.getParallelProjection());
  b.setParallelScale(a.getParallelScale());
  to.resetCameraClippingRange();
}

/**
 * Switch the pane layout.
 *
 * The FOCUSED pane survives as pane 0 in both directions, so the view you were
 * working in is never the one thrown away. New panes are seeded from it and
 * then diverge; surplus panes are removed from the render window and deleted,
 * because accumulating renderers across layout switches is the obvious leak.
 */
function setPaneLayout(next: PaneLayoutId): void {
  if (next === paneLayout) return;
  stopFollow();
  disposeVolume(); // the volume belongs to one pane's renderer
  const rects = paneViewports(next);
  const keepIndex = focusedPaneIndex();
  const keep = panes[keepIndex];
  // Field + clip state for the new layout: the kept pane's, cloned onto every
  // new pane so a split starts identical and then diverges — the same promise
  // copyCamera makes for the camera.
  const states = reconcilePaneStates(
    panes.map((p) => ({ field: p.field, clip: p.clip })),
    keepIndex,
    rects.length,
    DEFAULT_COLORMAP
  );

  // Per-pane layer scope follows the same rule as the field/clip state above:
  // the kept pane's answer seeds every pane, and they diverge from there.
  for (const layer of layers.values()) {
    layer.paneHidden = reconcilePaneHidden(layer.paneHidden, keepIndex, rects.length);
  }

  // Drop the panes that are going away (never the kept one), with everything
  // they own: their overlays, their per-pane layer actors, grid and legend.
  for (let i = panes.length - 1; i >= 0; i--) {
    const pane = panes[i];
    if (pane === keep) continue;
    clearPaneOverlays(pane);
    for (const layer of layers.values()) {
      const prop = layer.props[i];
      if (!prop) continue;
      pane.view.removeProp(prop);
      prop.dispose();
      layer.props.splice(i, 1);
    }
    pane.grid.dispose();
    pane.scalarBar.dispose();
    pane.clipPlane.dispose();
    pane.view.dispose();
    panes.splice(i, 1);
  }

  for (let i = panes.length; i < rects.length; i++) {
    const r = backend.createView(rects[i]);
    const pane = makePane(r, currentTheme, keep);
    pane.grid.setVisible(gridVisible);
    if (model) {
      const mb = model.bounds;
      pane.grid.updateBounds([mb.min[0], mb.max[0], mb.min[1], mb.max[1], mb.min[2], mb.max[2]]);
    }
    panes.push(pane);
    // Each layer gains a prop for the new pane over its EXISTING geometry —
    // geometry is still built once, per layer, not once per pane.
    for (const layer of layers.values()) {
      const prop = makeLayerProp(layer, i);
      prop.setVisible(layerShouldDraw(layer, i));
      layer.props[i] = prop;
      r.addProp(prop);
    }
    copyCamera(keep.view, r);
  }

  paneLayout = next;
  focusedPaneIdx = 0; // the kept pane is always pane 0 after a layout switch
  panes.forEach((p, i) => {
    p.field = states[i].field;
    p.clip = states[i].clip;
    p.view.setViewport(...rects[i]);
    p.view.setBackground(...keep.view.getBackground());
    updateClipPlane(p);
    applyClipToPane(p);
  });
  // The kept pane's prop moved to index 0 and the scope was reseeded above.
  for (const layer of layers.values()) applyLayerVisibility(layer);
  renderOutlineFromState();
  // Rebuild what the seeded state says each pane should be showing.
  eachPane((p) => {
    if (fieldVisible) applyFieldMode(p);
    if (p.clip.active) buildCutCap(p);
  });
  // Glyph overlays (spheres, beams, normals, the mesh-size colour surface)
  // are built by a factory rather than from a shared polydata, so a new pane
  // has no actor for them until they are rebuilt.
  rebuildGlobalOverlays();
  syncPaneDimming();
  syncPaneChrome();
  syncLayoutMenu();
  lastFocusedPane = 0;
  syncClipUI();
  if (fieldVisible) renderFieldPanelUI();
  // Node ids are projected against one camera, so they are only meaningful in
  // a single pane — see setNodeIds.
  if (showNodeIds) setNodeIds(showNodeIds);
  // A layout change reassigns every pane index, so a compare bound to one can
  // no longer name it — close it rather than show the peer in the wrong pane.
  if (compareState) {
    const name = compareState.peerFileName;
    clearCompare();
    toast(`Compare with ${name} closed by the layout change — reopen it in the new layout.`);
  }
  applyLightPlacement();
  if (volumeState.mode !== "off" && currentLattice()) setVolumeMode(volumeState.mode);
  render();
}

// Streamlines (Advanced > Streamlines…): steady traces of a Nodal vector field,
// drawn as one global line/tube overlay coloured by speed. Declared here, ahead of
// `rebuildGlobalOverlays` and `buildScene`'s tail which read it, rather than
// beside the panel code far below — a `let` read before its line has run is a
// ReferenceError, not undefined.
const PLOT_PROFILE_LINE_ID = "plots:profile-line";
const PLOT_PROFILE_CURSOR_ID = "plots:profile-cursor";
let plotProfile: { line: [number, number, number][]; cursor?: [number, number, number] } | undefined;
const STREAMLINE_LAYER_ID = "analysis-streamlines";
const STREAMLINE_SEED_LAYER_ID = "analysis-streamline-seeds";
/** Preview markers are capped: they show where seeds fall, not every seed. */
const STREAMLINE_SEED_MARKER_CAP = 1000;
let streamlineVisible = false;
/** Tags each request; a reply carrying an older tag is dropped. */
let streamlineSeq = 0;
let streamlineResult: { points: Float32Array; lines: Uint32Array; speed: Float32Array } | undefined;
let streamlineState: StreamlinePanelState = {
  form: defaultStreamlineForm(),
  variables: [],
  parts: [],
  busy: false,
  style: defaultStreamlineStyle(),
  hasResult: false,
  picking: false,
};

// Flow balance (Advanced > Flow balance…): numbers, not a drawing, so it has no
// overlay layer — but its state is read by buildScene's tail (a new frame is
// re-asked) and so is declared up here for the same ReferenceError reason.
let flowVisible = false;
/** Tags each request; a reply carrying an older tag is dropped. */
let flowSeq = 0;
let aleVisible = false;
let aleState: AlePanelState = { variable: "", vectors: [] };
// Shape history (roadmap item 83): per-frame outline overlays, one pane prop per drawn frame.
let shapeHistoryVisible = false;
let shapeHistoryState: ShapeHistoryPanelState = {
  mode: "part",
  parts: [],
  part: "",
  fields: [],
  isoField: "",
  isoComponent: "mag",
  isoValue: "",
  variable: "",
  scale: "1",
  stride: "1",
  from: "",
  to: "",
  vectors: [],
  frameCount: 0,
};
// Condition glyphs + preview (roadmap item 100): overlay state + a previewed
// derived field held like the recovered flux (never in model/hostModel).
let conditionGlyphsOn = false;
let previewField: FieldData | undefined;
// Recovered flux (roadmap item 45): a DISPLAY-ONLY nodal field. It is held here, appended to
// `fieldInfos` and never put in `model`/`hostModel`, so no save, export or op ever sees it.
// Mode animation (roadmap item 48): display-only phase of a mode shape and a derived complex view.
let modeVisible = false;
let modeComplexField: FieldData | undefined;
let modeTimer: number | undefined;
let modeLastTick = 0;
let modeState: ModePanelState = { vectors: [], vector: "", on: false, playing: false, frames: 24, phase: 0, pairs: [], pair: "", view: "" };
let recoverVisible = false;
let recoverSeq = 0;
let recoveredField: FieldData | undefined;
let recoverState: RecoverFluxPanelState = { parts: [], loads: [], part: "", variable: "", output: "", busy: false };
// User coordinate frame (roadmap item 97): display-only transformed field, held
// here like recoveredField, never in model/hostModel.
let transformedField: FieldData | undefined;
let transformSourceKey = "";
let frameForm: { type: "off" | "cartesian" | "cylindrical"; origin: string; xAxis: string; yAxis: string; axis: string; layout: string } = {
  type: "off",
  origin: "0,0,0",
  xAxis: "1,0,0",
  yAxis: "0,1,0",
  axis: "0,0,1",
  layout: "",
};
let frameError: string | undefined;
let sectionResultantVisible = false;
let sectionResultantSeq = 0;
let sectionResultantState: SectionResultantPanelState = {
  mode: "resultant",
  tensorFields: [],
  vectorFields: [],
  sourceMode: "solidStress",
  stressField: "",
  sectionForceField: "",
  sectionMomentField: "",
  origin: ["0", "0", "0"],
  normal: ["1", "0", "0"],
  referencePoint: ["", "", ""],
  linField: "",
  p0: ["0", "0", "0"],
  p1: ["1", "0", "0"],
  samples: "101",
  busy: false,
};
let combineVisible = false;
let combineSeq = 0;
let combineBrowseRow = 0;
let combineDerivedFields: FieldData[] = [];
let combineState: CombinePanelState = {
  mode: "combine",
  combinations: [],
  envelopes: [],
  activeIndex: 0,
  busy: false,
  linearityWarnings: [],
  hasOverlay: false,
  sliderMin: -2,
  sliderMax: 2,
};
const COMBINED_NOTE = "Combined from result files: a derived field, never saved or exported.";
/** Fields of the model that the overlay is standing in for, put back on Clear. */
let combineReplaced: FieldInfo[] = [];
/** The last combination's term results, so the sliders can recombine them. */
let combineLive: { key: string; evaluate: (factors: number[]) => FieldData[] } | undefined;
/** Panes whose colour range is held only while a slider is dragged. */
let combineHeld: Pane[] = [];
let combineFrame: number | undefined;
let flowState: FlowBalancePanelState = {
  form: defaultFlowBalanceForm(),
  vectors: [],
  scalars: [],
  parts: [],
  busy: false,
};

/**
 * Rebuilds the global overlay layers whose actors come from a factory rather
 * than from a layer's shared polydata (see registerGlobalOverlay), so a newly
 * added pane draws them too.
 */
function rebuildGlobalOverlays(): void {
  if (meshSizeState.color !== "none") applyMeshSizeColor();
  if (normalsVisible) applyNormalsLayer();
  if (sphereState.enabled) applySphereLayer();
  if (beamState.enabled) applyBeamLayer();
  if (shellState.enabled) applyShellLayer();
  if (axesState.enabled) applyAxesLayer();
  if (streamlineResult) applyStreamlineLayer();
  if (plotProfile) applyPlotProfileLayer();
}

/** Puts each pane's prop for a layer into that pane's view. */
function attachLayerToPanes(layer: Layer): void {
  layer.props.forEach((prop, i) => panes[i]?.view.addProp(prop));
}

/** Removes a layer's props from every pane, disposes them and its geometry. */
function detachLayerFromPanes(layer: Layer): void {
  layer.props.forEach((prop, i) => {
    panes[i]?.view.removeProp(prop);
    prop.dispose();
  });
  layer.props = [];
  layer.geometry?.dispose();
  layer.geometry = undefined;
}

// --- Navigation controls (DOM overlay, always visible) ------------------
const navControls = new NavControls(vtkSub, focusedView, { render });

// --- The bottom-left panel cluster (roadmap item 1) -----------------------
// The Selection card and the two wide strips (the Probe chart and the
// Plot-over-time chart) share the viewport's bottom-left corner. They used
// to be positioned independently, so a chart painted over the card's lower
// half and swallowed its clicks. `src/parser/panelLayout.ts` decides the
// geometry and `webview/panelDock.ts` applies it; the dock only MOVES the
// panels, so a form keeps what the user typed into it.
const panelDock = new PanelDock({
  container: vtkSub,
  panels: [
    {
      id: "selection",
      role: "card",
      el: selectionPanelEl,
      isOpen: () => selectionVisible,
      naturalWidth: () => 300,
      minHeight: () => 120,
    },
    {
      id: "probe",
      role: "strip",
      el: probePanelEl,
      isOpen: () => probeVisible,
      naturalWidth: () => probePanelEl.offsetWidth || 1056,
      minHeight: () => 96,
      // A chart draws into a canvas sized from its own width, so a width
      // change leaves the drawing stale. The probe panel holds no input of
      // its own, so re-rendering it is safe.
      onWidthChanged: () => renderProbeUI(),
    },
    {
      id: "series",
      role: "strip",
      el: seriesPanelEl,
      isOpen: () => seriesVisible,
      naturalWidth: () => seriesPanelEl.offsetWidth || 1056,
      minHeight: () => 120,
      onWidthChanged: () => renderSeriesUI(),
    },
  ],
  // The cluster's floor is the line the nav dock's top sits on, so a panel
  // never covers the dock. The dock is lifted above the cluster as well, but
  // the floor is what keeps the panels off the canvas' bottom edge.
  floor: () => (timelineVisible ? 52 : 8) + navDockHeight(),
  rightInset: () => 296,
});
panelDock.start();

/** The nav dock's real height, published by NavControls as `--nav-height`. */
function navDockHeight(): number {
  const raw = getComputedStyle(vtkSub).getPropertyValue("--nav-height").trim();
  const n = Number.parseFloat(raw);
  return Number.isFinite(n) ? n : 0;
}

// --- Timeline (VTK time-series) -----------------------------------------
initAnalysisTools(message => vscode.postMessage(message), (nodeId) => {
  applySelectionSeed({ name: "Hot spot", nodes: [nodeId], kinds: {} });
  renderSelectionUI();
  frameNode(nodeId);
});

const timeline = new TimelineControl(vtkSub, {
  onResample: message => { timeline.stopPlayback(); vscode.postMessage(message); },
  onFrameRequest: (frameIndex) => {
    vscode.postMessage({ type: "vtkRequestFrame", frameIndex });
  },
});

// --- State --------------------------------------------------------------
let model: MdpaModel | undefined;
let plotSourcePath = "";
let prepared: PreparedNodes | undefined;
const layers = new Map<string, Layer>();
let wireframe = false;
let showEdges = true;
let panMode = false;
let showNodeIds = false;
let gridVisible = false;
const NODE_LABEL_LIMIT = 1000;

setRuntimeLocale(document.body.dataset.locale);
let currentTheme: string = document.body.dataset.theme ?? "auto";

// Entity id -> cell maps, kept at module scope for quality panel and find-entity lookups.
let elementById = new Map<number, Cell>();
let conditionById = new Map<number, Cell>();
let geometryById = new Map<number, Cell>();
let qualityReport: QualityReport | undefined;
let qualityVisible = false;
let repairVisible = false;
let repairState: RepairPanelState = {
  status: "idle",
  diagnosis: null,
  lastResult: null,
  skipIntersections: false,
  fallback: "none",
  maxHoleSize: 0.1,
  hasSurface: false,
  hasVolume: false,
};
/** Worst-cell stepping position (roadmap item 93): metric key + index into its worst-first order. */
let worstStep: { metricKey: string; index: number } | undefined;
const QUALITY_HIGHLIGHT_ID = "quality:highlight";
const QUALITY_COLOR_ID = "quality:color";
const QUALITY_HIGHLIGHT_COLOR: RGB = [0.85, 0.16, 0.18];

// Mesh-size panel state (a Field-like colouring + a box-whisker of element size).
let meshSizeReport: MeshSizeResult | undefined;
let meshSizeVisible = false;
const MESHSIZE_FIELD_ID = "meshsize:field";
const MESHSIZE_SMALL_ID = "meshsize:small";
const MESHSIZE_BIG_ID = "meshsize:big";
const MESHSIZE_LAYER_IDS = [MESHSIZE_FIELD_ID, MESHSIZE_SMALL_ID, MESHSIZE_BIG_ID];
const MESHSIZE_SMALL_COLOR: RGB = [0.23, 0.45, 0.95];
const MESHSIZE_BIG_COLOR: RGB = [0.88, 0.25, 0.19];
const meshSizeState = {
  color: "none" as MeshSizeColor,
  colormap: DEFAULT_COLORMAP,
  showSmall: false,
  showBig: false,
};

// Data table: every entity of one kind as rows of plain values. The view is
// memoized like qualityReport/meshSizeReport and invalidated in buildScene.
let dataTableView: TableView | undefined;
let dataTableVisible = false;
/** Whether the VTK timeline bar is docked at the bottom (see syncNavOffset). */
let timelineVisible = false;
/**
 * How many steps the timeline has. Separate from `timelineVisible`, which is
 * set for ANY vtkGroup including a single-step one that TimelineControl then
 * hides — and a one-step "series" is not something to plot.
 */
let timelineFrameCount = 0;
/** The step the scene is showing, for the chart's "you are here" rule. */
let currentFrameIndex = 0;
/** The arriving frame's label (its filestem rank/step), for panels that name
 *  the step they describe; set only with the frame itself. */
let currentStepLabel: string | undefined;
let currentStepKind: "time" | "step" = "step";
let captureSceneRevision = 0;
let screenshotCapturing = false;
let screenshotVisible = false;
let screenshotSettings: CaptureSettings = { ...DEFAULT_CAPTURE_SETTINGS };
let screenshotImage: string | undefined;
let screenshotMessage: string | undefined;
let screenshotSignature = "";

// --- Recording ------------------------------------------------------------
const recordingClient = new RecordingClient(message => vscode.postMessage(message));
let recordCaptureSettings: CaptureSettings = { ...DEFAULT_CAPTURE_SETTINGS };
let recordDraft: RecordManifest | undefined;
let recordDrafts: RecordManifest[] = [];
let recordSelected = 0;
let recordImage: string | undefined;
let recordPreviewGeneration = 0;
let recordPlaying = false;
let recordPlayTimer: ReturnType<typeof setTimeout> | undefined;
let recordAbort: AbortController | undefined;
let recordPhase: RecordPanelState["phase"] = "Configure";
let recordFrameRequest = 0;
let recordVisible = false;
let recordSettings: RecordSettings = { ...DEFAULT_RECORD_SETTINGS };
let recordProgress: { done: number; total: number } | undefined;
let recordCancelled = false;
let recordMessage: string | undefined;
/** Last probed MP4/H.264 availability (async per host and draft size; see renderRecordUI). */
let recordCanEncodeMp4 = false;
let recordMp4ProbeKey = "";
let pendingFrame: { index: number; requestId: number; resolve: () => void; reject: (error: Error) => void; timer: ReturnType<typeof setTimeout> } | undefined;
/** Suppresses the loading overlay, which sets `#app { display: none }` and
 *  would blank the canvas mid-capture. */
let recordingActive = false;

for (const type of ["pointerdown", "mousedown", "click", "wheel", "keydown", "change", "input"] as const) {
  document.addEventListener(type, event => {
    if (!recordingActive || recordPanelEl.contains(event.target as Node)) return;
    if (event instanceof KeyboardEvent && event.key === "Escape") cancelRecording();
    event.preventDefault(); event.stopImmediatePropagation();
  }, { capture: true, passive: false });
}

// --- Time series ---------------------------------------------------------
let seriesVisible = false;
let seriesState: SeriesPanelState | undefined;
let plotPickSequence = 0;
const TABLE_MARKER_ID = "table:marker";
const TABLE_MARKER_COLOR: RGB = [1.0, 0.85, 0.1];
const dataTableState = {
  kind: "Nodes" as TableKind,
  opts: {} as TableOptions,
  page: 0,
  focusRow: undefined as number | undefined,
  selectedId: undefined as number | undefined,
};
// Sphere/particle rendering: one-node cells drawn as real spheres sized by
// RADIUS (or by the panel's constant, since a particle file routinely declares
// none — see src/parser/sphereElements.ts).
const SPHERE_LAYER_ID = "sphere:glyphs";
const SPHERE_COLOR: RGB = [0.78, 0.78, 0.82];
let sphereVisible = false; // panel open
/** Per-model memos, invalidated in buildScene like meshSizeReport. */
let sphereStatsCache: SphereStats | undefined;
let sphereSuggested: number | undefined;
const sphereState = {
  enabled: false,
  scale: 1,
  resolution: 16,
  /** undefined = draw at the suggested radius; a number overrides it. */
  constant: undefined as number | undefined,
  colorByRadius: false,
  colormap: DEFAULT_COLORMAP,
};

/** Counts + radius range of the model's particles (one pass, memoized). */
function spheres(): SphereStats {
  if (!sphereStatsCache) {
    sphereStatsCache = model
      ? sphereStats(model)
      : { blocks: 0, cells: 0, withRadius: 0, radiusMin: 0, radiusMax: 0 };
  }
  return sphereStatsCache;
}

/**
 * The radius to draw a particle at when the mesh gives it none.
 *
 * Lazy: defaultSphereRadius is an O(n) spatial-hash pass, and a mesh whose
 * RADIUS covers every particle never needs it except as the panel's label.
 */
function suggestedRadius(): number {
  if (sphereSuggested === undefined) {
    sphereSuggested = model ? defaultSphereRadius(model) : 1;
  }
  return sphereSuggested;
}

/** The radius actually used for particles with no value of their own. */
function sphereConstant(): number {
  return sphereState.constant ?? suggestedRadius();
}

// Beam/line rendering: line cells drawn as real tubes sized by their section
// (CROSS_AREA from the cell's Properties, or the panel's constant — see
// src/parser/beamElements.ts).
//
// Unlike the sphere layer this does NOT suppress the base line layers, and that
// is deliberate on two counts. registerGlobalOverlay forces setPickable(false), so
// suppressing them would make an entire beam frame uninspectable and
// unfindable — and unlike a particle cloud, a frame IS the model you click on.
// SubModelPart layers also mix line, surface and volume cells in one actor, so
// a whole-layer suppression could not remove just the lines from them anyway.
// It is safe to leave them: a line lies exactly on its tube's axis, i.e.
// strictly interior, so the depth test hides it wherever the tube is more than
// about a pixel wide — and where it is not, the line is precisely the fallback
// you want.
const BEAM_LAYER_ID = "beam:glyphs";
const BEAM_COLOR: RGB = [0.72, 0.76, 0.85];
let beamVisible = false; // panel open
let shellVisible = false; // panel open
let axesVisible = false; // panel open
/** Per-model memos, invalidated in buildScene like sphereStatsCache. */
let beamStatsCache: BeamStats | undefined;
let beamSuggested: number | undefined;
const beamState = {
  enabled: false,
  /** Multiplies the RADIUS only, never the length — see buildBeamGlyphActor. */
  thickness: 1,
  resolution: 12,
  /** undefined = draw at the suggested radius; a number overrides it. */
  constant: undefined as number | undefined,
  includeConditions: false,
  colorBySection: false,
  colormap: DEFAULT_COLORMAP,
};

/** Counts + section range of the model's line cells (one pass, memoized). */
function beams(): BeamStats {
  if (!beamStatsCache) {
    beamStatsCache = model
      ? beamStats(model)
      : {
          blocks: 0,
          cells: 0,
          withSection: 0,
          elementsWithSection: 0,
          radiusMin: 0,
          radiusMax: 0,
        };
  }
  return beamStatsCache;
}

/** The radius to draw a line cell at when the mesh gives it no section. */
function suggestedBeamRadius(): number {
  if (beamSuggested === undefined) {
    beamSuggested = model ? defaultBeamRadius(model) : 1;
  }
  return beamSuggested;
}

/** The radius actually used for cells with no section of their own. */
function beamConstant(): number {
  return beamState.constant ?? suggestedBeamRadius();
}

// --- Level of detail (View > Level of detail) ---------------------------------
//
// A decimated surface drawn IN PLACE OF the full layers while a big mesh is
// navigated. Nothing about the document changes: the host computes the surface
// from its own copy (meshAnalysis kind "lod"), the base layers are suppressed —
// not hidden, so their visibility survives — and this one overlay is drawn.
// Picking is disabled while it shows, because a decimated triangle is a
// re-meshed patch that no source cell owns; the status line says so.
// Slave-to-master links of the multi-point constraints (View ▸ Constraint links):
// one overlay layer, rebuilt from the model after every scene rebuild.
const CONSTRAINT_LINKS_ID = "constraints:links";
const CONSTRAINT_LINKS_COLOR: RGB = [0.95, 0.6, 0.1];
/** Screen tolerance for clicking a constraint link line (roadmap item 23 remainder). */
const CONSTRAINT_PICK_TOLERANCE_PX = 6;
let constraintLinksOn = false;
/** The links as drawn, retained so an Inspect click can resolve to a constraint. */
let currentConstraintLinks: ConstraintLinks | undefined;

function setConstraintLinks(on: boolean): void {
  constraintLinksOn = on;
  document.querySelector('[data-action="constraintLinks"]')?.classList.toggle("active", on);
  applyConstraintLinks();
}

function applyConstraintLinks(): void {
  removeLayer(CONSTRAINT_LINKS_ID);
  currentConstraintLinks = undefined;
  if (!constraintLinksOn) {
    render();
    return;
  }
  const links = model ? buildConstraintLinks(model) : undefined;
  if (!links || links.segments === 0) {
    messageEl.textContent = t("This mesh has no multi-point constraints to draw.");
    render();
    return;
  }
  currentConstraintLinks = links;
  const geometry = backend.createGeometry({ points: links.points, lines: links.lines });
  registerGlobalOverlay(
    CONSTRAINT_LINKS_ID,
    () => {
      const prop = backend.createProp();
      prop.setGeometry(geometry);
      prop.setColoring({ kind: "none" });
      prop.setStyle({ color: CONSTRAINT_LINKS_COLOR, lineWidth: 2 });
      return prop;
    },
    geometry
  );
  messageEl.textContent = `Constraint links: ${links.segments.toLocaleString()} slave→master segment(s)${links.missing ? `, ${links.missing} skipped (node not in the mesh)` : ""}.`;
  render();
}

/**
 * Project link points into the focused pane's CSS pixels (top-origin), the
 * batch label projection when the backend has it, per-point otherwise. The
 * compare peer is excluded, exactly as `pickAt` excludes it.
 */
function projectLinkPoints(points: Float32Array): { xs: Float32Array; ys: Float32Array; inside?: Uint8Array } | undefined {
  if (comparePaneIndex() === focusedPaneIndex()) return undefined;
  const pane = focusedPane();
  if (!pane) return undefined;
  if (backend.caps.gpuLabels) {
    const proj = projectPoints(pane.view.compositeMatrix(), points, backend.viewTile(pane.view));
    return { xs: proj.x, ys: proj.y, inside: proj.inside };
  }
  const view = focusedView();
  const n = Math.floor(points.length / 3);
  const xs = new Float32Array(n);
  const ys = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const [left, top] = backend.worldToDisplay(view, points[i * 3], points[i * 3 + 1], points[i * 3 + 2]);
    xs[i] = left;
    ys[i] = top;
  }
  return { xs, ys };
}

/** The constraint whose drawn link the click (bottom-origin display px) lands on, if any. */
function pickConstraintLinkId(displayX: number, displayY: number): number | undefined {
  const links = currentConstraintLinks;
  if (!constraintLinksOn || !links || links.segments === 0) return undefined;
  const proj = projectLinkPoints(links.points);
  if (!proj) return undefined;
  const yTop = renderRoot.clientHeight - displayY;
  return nearestConstraintSegment(proj.xs, proj.ys, links.lines, links.constraintIds, displayX, yTop, CONSTRAINT_PICK_TOLERANCE_PX, proj.inside)?.constraintId;
}

/**
 * Harness anchor (roadmap item 23): while links are on, the first segment's
 * midpoint in top-origin px on `renderRoot.dataset`, refreshed per render so
 * camera moves keep it honest — the same read-by-the-check pattern as the
 * node labels' `dataset.shown`.
 */
function updateConstraintLinkAnchor(): void {
  const links = currentConstraintLinks;
  if (!constraintLinksOn || !links || links.segments === 0) {
    delete renderRoot.dataset.constraintAnchor;
    return;
  }
  const a = links.lines[1];
  const b = links.lines[2];
  if (a === undefined || b === undefined) return;
  const pts = Float32Array.from([
    links.points[a * 3], links.points[a * 3 + 1], links.points[a * 3 + 2],
    links.points[b * 3], links.points[b * 3 + 1], links.points[b * 3 + 2],
  ]);
  const proj = projectLinkPoints(pts);
  if (!proj || proj.inside?.[0] === 0 || proj.inside?.[1] === 0) {
    delete renderRoot.dataset.constraintAnchor;
    return;
  }
  renderRoot.dataset.constraintAnchor = `${links.constraintIds[0]},${(proj.xs[0] + proj.xs[1]) / 2},${(proj.ys[0] + proj.ys[1]) / 2}`;
}

/** Inspect a picked constraint link: fill Inspect, highlight its segments and every node it names. */
function selectConstraintForInspect(id: number): void {
  const described = model ? describeConstraint(model, id) : undefined;
  if (!described) return;
  inspectSelection = { constraint: { id, lines: described.lines } };
  removeLayer(INSPECT_MARKER_ID);
  removeLayer(INSPECT_CONSTRAINT_ID);
  removeLayer(INSPECT_CONSTRAINT_SEGMENTS_ID);
  const nodes = constraintNodeIdsOf(model, id);
  if (nodes && nodes.length > 0) {
    addLayer(INSPECT_CONSTRAINT_ID, [{ nodeIds: Int32Array.from(nodes) }], INSPECT_CONSTRAINT_COLOR, true);
  }
  if (currentConstraintLinks) {
    const segLines = segmentsOfConstraint(currentConstraintLinks, id);
    if (segLines) {
      const geometry = backend.createGeometry({ points: currentConstraintLinks.points, lines: segLines });
      registerGlobalOverlay(
        INSPECT_CONSTRAINT_SEGMENTS_ID,
        () => {
          const prop = backend.createProp();
          prop.setGeometry(geometry);
          prop.setColoring({ kind: "none" });
          prop.setStyle({ color: INSPECT_CONSTRAINT_COLOR, lineWidth: 3 });
          return prop;
        },
        geometry
      );
    }
  }
  renderInspectUI();
  render();
}

/** A plain-Inspect click on a link line selects its constraint instead of the entity beneath. */
function tryPickConstraintLink(displayX: number, displayY: number): boolean {
  const id = pickConstraintLinkId(displayX, displayY);
  if (id === undefined) return false;
  selectConstraintForInspect(id);
  return true;
}

const LOD_LAYER_ID = "lod:surface";
const LOD_COLOR: RGB = [0.62, 0.72, 0.85];
let lodEnabled = false;
/** Set once the level of detail has been chosen, by the user or by the large-mesh default. */
let lodAutoDecided = false;

// Temporary surface drawn while a full MDPA parse is still streaming or from
// the block-wise summary preview (roadmap item 2). It is deliberately NOT the
// model: editing/export/analyses stay unavailable until the real `model`
// message arrives, and the loading notice stays usable behind it.
const LOD_PREVIEW_LAYER_ID = "lod:preview";
const LOD_PREVIEW_COLOR: RGB = [0.55, 0.7, 0.92];
let lodPreviewActive = false;

/** Removes the temporary preview surface; base layers become drawable again. */
function clearLodPreview(): void {
  if (!lodPreviewActive && document.body.dataset.lodPreview !== "1") return;
  const loadingWasVisible = loadingEl.style.display !== "none";
  lodPreviewActive = false;
  delete document.body.dataset.lodPreview;
  loadingEl.classList.remove("preview-progress");
  // A visible compact progress card returns to the blocking loading state
  // (a new load/clear); if the loading overlay was already hidden, the base
  // scene simply becomes visible again.
  if (loadingWasVisible) appEl.style.display = "none";
  removeLayer(LOD_PREVIEW_LAYER_ID);
  for (const layer of layers.values()) applyLayerVisibility(layer);
  const btn = document.getElementById("summary-preview-surface") as HTMLButtonElement | null;
  if (btn && btn.dataset.streaming === "1") {
    btn.dataset.streaming = "";
    btn.disabled = false;
    btn.textContent = t("Stream surface preview");
  }
  if (model) render();
}

/** Displays a `lodPreview` message: bounded triangles over the empty/old scene. */
function applyLodPreview(msg: {
  points?: Float32Array | number[];
  triangles?: Uint32Array | number[];
  sourceFaces?: number;
  keptFaces?: number;
  skin?: boolean;
  note?: string;
  bytesRead?: number;
  totalBytes?: number;
  partialCells?: number;
  streamed?: boolean;
  complete?: boolean;
  totalCells?: number;
  totalNodes?: number;
  sampledCells?: number;
  sampledNodes?: number;
}): void {
  if (recordingActive) return;
  const points = msg.points ? Float32Array.from(msg.points) : new Float32Array(0);
  const triangles = msg.triangles ? Uint32Array.from(msg.triangles) : new Uint32Array(0);
  if (points.length < 9 || triangles.length < 3 || points.length % 3 !== 0 || triangles.length % 3 !== 0) return;
  const polys = new Uint32Array(triangles.length / 3 * 4);
  for (let i = 0, j = 0; i < triangles.length; i += 3, j += 4) {
    polys[j] = 3;
    polys[j + 1] = triangles[i];
    polys[j + 2] = triangles[i + 1];
    polys[j + 3] = triangles[i + 2];
  }
  removeLayer(LOD_PREVIEW_LAYER_ID);
  lodPreviewActive = true;
  document.body.dataset.lodPreview = "1";
  const geometry = backend.createGeometry({ points, polys });
  registerGlobalOverlay(
    LOD_PREVIEW_LAYER_ID,
    () => {
      const prop = backend.createProp();
      prop.setGeometry(geometry);
      prop.setColoring({ kind: "none" });
      prop.setStyle({ color: LOD_PREVIEW_COLOR, edgeVisible: true, edgeColor: [0.2, 0.25, 0.32] });
      return prop;
    },
    geometry
  );
  for (const layer of layers.values()) applyLayerVisibility(layer);

  const sourceFaces = msg.sourceFaces ?? 0;
  const keptFaces = msg.keptFaces ?? triangles.length / 3;
  if (msg.streamed) {
    const sampledCells = msg.sampledCells ?? msg.partialCells ?? 0;
    const totalCells = msg.totalCells ?? 0;
    messageEl.textContent = t("Streaming surface preview: {kept} of {source} faces from {sampled} of {total} sampled cells. The mesh is not loaded; use \"Open full mesh anyway\" to edit.", {
      kept: keptFaces.toLocaleString(),
      source: sourceFaces.toLocaleString(),
      sampled: sampledCells.toLocaleString(),
      total: totalCells.toLocaleString(),
    });
    if (msg.complete) {
      loadingEl.style.display = "none";
      appEl.style.display = "";
      loadingEl.classList.remove("preview-progress");
    } else {
      showLoading(
        t("Streaming surface preview: {kept} of {source} faces…", {
          kept: keptFaces.toLocaleString(),
          source: sourceFaces.toLocaleString(),
        })
      );
    }
    const btn = document.getElementById("summary-preview-surface") as HTMLButtonElement | null;
    if (btn) {
      btn.dataset.streaming = "1";
      btn.disabled = true;
      btn.textContent = t("Surface preview loaded");
    }
  } else {
    messageEl.textContent = t("Level of detail preview: {kept} of {source} faces — the full mesh is still loading.", {
      kept: keptFaces.toLocaleString(),
      source: sourceFaces.toLocaleString(),
    });
    showLoading(
      t("Level of detail preview: {kept} of {source} faces — loading the full mesh…", {
        kept: keptFaces.toLocaleString(),
        source: sourceFaces.toLocaleString(),
      }),
      msg.totalBytes && msg.bytesRead !== undefined
        ? Math.min(1, Math.max(0, msg.bytesRead / msg.totalBytes))
        : undefined
    );
  }
  frameLayer(LOD_PREVIEW_LAYER_ID);
}

/** A staged post only exists above STAGED_FIELD_ROWS, i.e. a very large mesh: start with the decimated surface (once; any later choice is the user's). */
function maybeAutoLod(fieldsPending: unknown): void {
  if (!fieldsPending || lodAutoDecided || lodEnabled) return;
  setLod(true);
  messageEl.textContent = t("Large mesh: level of detail on while fields load (View ▸ Level of detail to turn off). Picking is off while it shows.");
}

/** Display-only subdivision of quadratic cells (0 = off); see curvedDisplay.ts. */
let curvedLevel = 0;
const CURVED_LEVEL_ON = 2;
const CURVED_MAX = 3;
function curvedOption(): { curved: { level: number } } | undefined {
  return curvedLevel ? { curved: { level: curvedLevel } } : undefined;
}
function setCurvedLevel(level: number): void {
  const next = Math.max(0, Math.min(CURVED_MAX, Math.floor(level) || 0));
  if (next === curvedLevel) return;
  curvedLevel = next;
  document.querySelector('[data-action="curved"]')?.classList.toggle("active", next > 0);
  if (lightingVisible) renderLightingUI();
  scheduleViewSave();
  if (!model) return;
  snapshotVisibility();
  buildScene(false);
}
function setCurved(on: boolean): void {
  setCurvedLevel(on ? CURVED_LEVEL_ON : 0);
}

/**
 * View-only mirror expansion (roadmap item 24; see mirrorDisplay.ts). `hostModel` is what the
 * host posted and stays the source of truth for edits and exports; `model` is the expanded
 * copy the scene draws while a mirror is on. Picks on a copy resolve to the source ids.
 */
interface MirrorState { axis: 0 | 1 | 2; at: number | "min" | "max" }
let mirrorState: MirrorState | undefined;
let hostModel: MdpaModel | undefined;
/** View-only revolve of a 2D axisymmetric result (item 24, second increment); exclusive with the mirror. */
let revolveState: RevolveSpec | undefined;
/** View-only sector repeat (item 24, third increment); exclusive with the mirror and the revolve. */
let sectorState: SectorSpec | undefined;
/** View-only exploded view by top-level SubModelPart (roadmap item 61); exclusive with the symmetry views. */
let explodeState: ExplodeSpec | undefined;
/** View-only space-time extrusion (roadmap item 82); exclusive with the other expansions. Async: needs a series scan. */
let timeExtrudeState: { scale: number; stride?: number } | undefined;
let timeExtrudeResult:
  | { model: MdpaModel; nodeStride: number; entityStride: number; frameCount: number; frameTimes: number[]; axisLabel: string }
  | undefined;
let timeExtrudeSeq = 0;
let timeExtrudeBusy = false;
let timeExtrudeProgress: { done: number; total: number; label: string } | undefined;
/** The id maps of whichever expansion is on, so a pick on a copy names its source. */
let mirrorInfo: { sourceNodeId(id: number): number; sourceEntityId(id: number): number } | undefined;
function applyMirror(m: MdpaModel): MdpaModel {
  mirrorInfo = undefined;
  if (timeExtrudeState && timeExtrudeResult) {
    const r = timeExtrudeResult;
    mirrorInfo = {
      sourceNodeId: (id: number) => {
        const k = Math.floor(id / r.nodeStride);
        const src = id - k * r.nodeStride;
        return src;
      },
      sourceEntityId: (id: number) => {
        const k = Math.floor(id / r.entityStride);
        return id - k * r.entityStride;
      },
    };
    return r.model;
  }
  if (explodeState) {
    try {
      const r = explodeExpand(m, explodeState);
      mirrorInfo = r;
      if (r.diagnostics.length) toast(r.diagnostics[0]);
      return r.model;
    } catch (e) {
      toast(e instanceof Error ? e.message : String(e));
      return m;
    }
  }
  if (sectorState) {
    try {
      const r = sectorExpand(m, sectorState);
      mirrorInfo = r;
      if (r.diagnostics.length) toast(r.diagnostics[0]);
      return r.model;
    } catch (e) {
      toast(e instanceof Error ? e.message : String(e));
      return m;
    }
  }
  if (revolveState) {
    try {
      const r = revolveExpand(m, revolveState);
      mirrorInfo = r;
      if (r.diagnostics.length) toast(r.diagnostics[0]);
      return r.model;
    } catch (e) {
      toast(e instanceof Error ? e.message : String(e));
      return m;
    }
  }
  if (!mirrorState) return m;
  const { axis, at } = mirrorState;
  const o: [number, number, number] = [0, 0, 0];
  o[axis] = at === "min" ? m.bounds.min[axis] : at === "max" ? m.bounds.max[axis] : at;
  const n: [number, number, number] = [0, 0, 0];
  n[axis] = 1;
  try {
    const r = mirrorExpand(m, { origin: o, normal: n });
    mirrorInfo = r;
    if (r.diagnostics.length) toast(r.diagnostics[0]);
    return r.model;
  } catch (e) {
    toast(e instanceof Error ? e.message : String(e));
    return m;
  }
}
function adoptHostModel(m: MdpaModel): MdpaModel {
  hostModel = m;
  return applyMirror(m);
}
/** Ticks the one View-menu row that matches the current plane (the original row is x-min). */
function syncMirrorMenu(): void {
  const side = mirrorState && (mirrorState.at === "min" || mirrorState.at === "max") ? mirrorState.at : undefined;
  const current = mirrorState ? `mirror:${"xyz"[mirrorState.axis]}:${side ?? "center"}` : "";
  document.querySelector('[data-action="mirror"]')?.classList.toggle("active", current === "mirror:x:min");
  for (const p of MIRROR_PLANES) document.querySelector(`[data-action="${p.action}"]`)?.classList.toggle("active", p.action === current);
}
function setMirror(state: MirrorState | undefined): void {
  const same = (!state && !mirrorState) || (!!state && !!mirrorState && state.axis === mirrorState.axis && state.at === mirrorState.at);
  if (same) return;
  mirrorState = state;
  if (state) { revolveState = undefined; sectorState = undefined; explodeState = undefined; timeExtrudeState = undefined; timeExtrudeResult = undefined; }
  syncMirrorMenu();
  document.querySelector('[data-action="revolve"]')?.classList.toggle("active", false);
  document.querySelector('[data-action="timeExtrude"]')?.classList.toggle("active", false);
  scheduleViewSave();
  if (!model || !hostModel) return;
  snapshotVisibility();
  model = applyMirror(hostModel);
  buildScene(false);
  setMeshModFields(model.fields, model.globals);
}
function setRevolve(state: RevolveSpec | undefined): void {
  const same = (!state && !revolveState) || (!!state && !!revolveState && JSON.stringify(state) === JSON.stringify(revolveState));
  if (same) return;
  revolveState = state;
  if (state) { mirrorState = undefined; sectorState = undefined; explodeState = undefined; timeExtrudeState = undefined; timeExtrudeResult = undefined; }
  document.querySelector('[data-action="revolve"]')?.classList.toggle("active", !!state);
  document.querySelector('[data-action="timeExtrude"]')?.classList.toggle("active", false);
  syncMirrorMenu();
  scheduleViewSave();
  if (!model || !hostModel) return;
  snapshotVisibility();
  model = applyMirror(hostModel);
  buildScene(false);
  setMeshModFields(model.fields, model.globals);
}

function setSector(state: SectorSpec | undefined): void {
  const same = (!state && !sectorState) || (!!state && !!sectorState && JSON.stringify(state) === JSON.stringify(sectorState));
  if (same) return;
  sectorState = state;
  if (state) { mirrorState = undefined; revolveState = undefined; explodeState = undefined; timeExtrudeState = undefined; timeExtrudeResult = undefined; }
  syncMirrorMenu();
  document.querySelector('[data-action="revolve"]')?.classList.toggle("active", false);
  document.querySelector('[data-action="sector"]')?.classList.toggle("active", !!state);
  document.querySelector('[data-action="timeExtrude"]')?.classList.toggle("active", false);
  scheduleViewSave();
  if (!model || !hostModel) return;
  snapshotVisibility();
  model = applyMirror(hostModel);
  buildScene(false);
  setMeshModFields(model.fields, model.globals);
}

function setExplode(state: ExplodeSpec | undefined): void {
  const same = (!state && !explodeState) || (!!state && !!explodeState && JSON.stringify(state) === JSON.stringify(explodeState));
  if (same) return;
  explodeState = state;
  if (state) { mirrorState = undefined; revolveState = undefined; sectorState = undefined; timeExtrudeState = undefined; timeExtrudeResult = undefined; }
  syncMirrorMenu();
  document.querySelector('[data-action="revolve"]')?.classList.toggle("active", false);
  document.querySelector('[data-action="sector"]')?.classList.toggle("active", false);
  document.querySelector('[data-action="explode"]')?.classList.toggle("active", !!state);
  document.querySelector('[data-action="timeExtrude"]')?.classList.toggle("active", false);
  scheduleViewSave();
  if (!model || !hostModel) return;
  snapshotVisibility();
  model = applyMirror(hostModel);
  buildScene(false);
  setMeshModFields(model.fields, model.globals);
}

function setTimeExtrude(state: { scale: number; stride?: number } | undefined): void {
  const same =
    (!state && !timeExtrudeState) ||
    (!!state && !!timeExtrudeState && JSON.stringify(state) === JSON.stringify(timeExtrudeState));
  if (same && !state) return;
  if (!state) {
    timeExtrudeState = undefined;
    timeExtrudeResult = undefined;
    timeExtrudeBusy = false;
    if (timelineFrameCount > 1) vscode.postMessage({ type: "timeExtrudeSeriesCancel" });
    syncMirrorMenu();
    document.querySelector('[data-action="revolve"]')?.classList.toggle("active", false);
    document.querySelector('[data-action="sector"]')?.classList.toggle("active", false);
    document.querySelector('[data-action="explode"]')?.classList.toggle("active", false);
    document.querySelector('[data-action="timeExtrude"]')?.classList.toggle("active", false);
    scheduleViewSave();
    if (!model || !hostModel) return;
    snapshotVisibility();
    model = applyMirror(hostModel);
    buildScene(false);
    setMeshModFields(model.fields, model.globals);
    return;
  }
  timeExtrudeState = state;
  mirrorState = undefined;
  revolveState = undefined;
  sectorState = undefined;
  explodeState = undefined;
  timeExtrudeResult = undefined;
  syncMirrorMenu();
  document.querySelector('[data-action="revolve"]')?.classList.toggle("active", false);
  document.querySelector('[data-action="sector"]')?.classList.toggle("active", false);
  document.querySelector('[data-action="explode"]')?.classList.toggle("active", false);
  document.querySelector('[data-action="timeExtrude"]')?.classList.toggle("active", true);
  scheduleViewSave();
  requestTimeExtrude();
}

function requestTimeExtrude(): void {
  if (!timeExtrudeState) return;
  if (timelineFrameCount < 2) {
    toast("Time extrude needs a time series with at least 2 frames.");
    setTimeExtrude(undefined);
    return;
  }
  timeExtrudeSeq += 1;
  timeExtrudeBusy = true;
  timeExtrudeProgress = { done: 0, total: timelineFrameCount, label: "extruding" };
  vscode.postMessage({ type: "timeExtrudeSeries", scale: timeExtrudeState.scale, stride: timeExtrudeState.stride ?? 1 });
}

function applyTimeExtrudeResult(msg: {
  message?: string;
  series?: { model: MdpaModel; nodeStride: number; entityStride: number; frameCount: number; frameTimes: number[]; axisLabel: string; diagnostics?: string[] };
}): void {
  if (!timeExtrudeState) return;
  if (msg.message) {
    toast(msg.message);
    setTimeExtrude(undefined);
    return;
  }
  const s = msg.series;
  if (!s || !s.model) {
    toast("Time extrude produced no model.");
    setTimeExtrude(undefined);
    return;
  }
  timeExtrudeResult = {
    model: s.model,
    nodeStride: s.nodeStride,
    entityStride: s.entityStride,
    frameCount: s.frameCount,
    frameTimes: s.frameTimes,
    axisLabel: s.axisLabel,
  };
  timeExtrudeBusy = false;
  timeExtrudeProgress = undefined;
  if (s.diagnostics && s.diagnostics.length > 0) toast(s.diagnostics[0]);
  if (!model || !hostModel) return;
  snapshotVisibility();
  model = applyMirror(hostModel);
  buildScene(false);
  setMeshModFields(model.fields, model.globals);
  toast(`Time extrude: ${s.frameCount} frames along ${s.axisLabel}. Pick reports the source frame.`);
}

function setLod(on: boolean): void {
  lodAutoDecided = true;
  lodEnabled = on;
  document.querySelector('[data-action="lod"]')?.classList.toggle("active", on);
  if (!on) {
    removeLayer(LOD_LAYER_ID);
    syncLodSuppression();
    messageEl.textContent = "";
    render();
    return;
  }
  requestLod();
}

function requestLod(): void {
  if (!lodEnabled || !model) return;
  messageEl.textContent = t("Level of detail: decimating…");
  vscode.postMessage({ type: "meshAnalysis", kind: "lod" });
}

/** Base layers are SUPPRESSED (never hidden) while the LOD surface stands in for them. */
function syncLodSuppression(): void {
  const active = layers.has(LOD_LAYER_ID);
  for (const [id, layer] of layers) {
    if (isOverlayLayer(id) || isCompareLayer(id)) continue;
    layer.suppressed = active || undefined;
    applyLayerVisibility(layer);
  }
  // The sphere layer suppresses its own source blocks with the same flag; restore its share.
  if (!active) syncSphereBaseHiding();
}

function applyLodResult(msg: {
  message?: string;
  lod?: { points: Float32Array; triangles: Uint32Array; sourceFaces: number; keptFaces: number; skin: boolean; note?: string };
}): void {
  if (!lodEnabled) return; // switched off while the host was working
  if (!msg.lod) {
    lodEnabled = false;
    document.querySelector('[data-action="lod"]')?.classList.remove("active");
    messageEl.textContent = msg.message ?? "Level of detail is unavailable for this mesh.";
    return;
  }
  const { points, triangles, sourceFaces, keptFaces, skin, note } = msg.lod;
  const polys = new Uint32Array((triangles.length / 3) * 4);
  for (let i = 0, j = 0; i < triangles.length; i += 3, j += 4) {
    polys[j] = 3;
    polys[j + 1] = triangles[i];
    polys[j + 2] = triangles[i + 1];
    polys[j + 3] = triangles[i + 2];
  }
  const lodGeometry = backend.createGeometry({ points: Float32Array.from(points), polys });
  registerGlobalOverlay(
    LOD_LAYER_ID,
    () => {
      const prop = backend.createProp();
      prop.setGeometry(lodGeometry);
      prop.setColoring({ kind: "none" });
      prop.setStyle({ color: LOD_COLOR, edgeVisible: true, edgeColor: [0.2, 0.25, 0.32] });
      return prop;
    },
    lodGeometry
  );
  syncLodSuppression();
  messageEl.textContent =
    `Level of detail: ${keptFaces.toLocaleString()} of ${sourceFaces.toLocaleString()} faces` +
    `${skin ? " (the boundary skin)" : ""} — the mesh is unchanged; picking is off while this shows.` +
    (note ? ` ${note}` : "");
  render();
}

// Face normals (Advanced > Face normals): arrows at face centroids, the
// standard way to spot an inverted element — it points against its neighbours.
const NORMALS_LAYER_ID = "normals:arrows";
const NORMALS_COLOR: RGB = [0.35, 0.85, 0.45];
const NORMALS_BAD_ID = "normals:inverted";
const NORMALS_BAD_COLOR: RGB = [0.95, 0.25, 0.2];
let normalsVisible = false;
let normalsReport: MeshNormals | undefined;
// The SELECTABLE half of the watertight diagnostics: where the holes and the
// non-manifold junctions are, drawn as edge lines (see surfaceDefects.ts).
const NORMALS_HOLES_ID = "normals:holes";
const NORMALS_HOLES_COLOR: RGB = [1.0, 0.65, 0.1];
const NORMALS_JUNCTION_ID = "normals:nonmanifold";
const NORMALS_JUNCTION_COLOR: RGB = [0.85, 0.3, 0.95];
/** Edges drawn per defect class; a mesh with more is shown truncated and says so. */
const DEFECT_EDGE_DRAW_LIMIT = 200_000;
let defectsReport: SurfaceDefects | undefined;

const FIND_HIGHLIGHT_ID = "find:highlight";
const FIND_HIGHLIGHT_COLOR: RGB = [1.0, 0.95, 0.0];
const CUT_CAP_ID = "cut:cap";
const CUT_CAP_EDGE_ID = "cut:cap-edges";
const CUT_CAP_LAYER_IDS = [CUT_CAP_ID, CUT_CAP_EDGE_ID];
const CUT_CAP_COLOR: RGB = [0.72, 0.72, 0.72];
const CUT_CAP_EDGE_COLOR: RGB = [0.15, 0.15, 0.15];
// Mid-edge nodes inserted by a linear→quadratic conversion, shown as
// semitransparent points in a light blue so the new nodes read as part of the
// mesh while still standing out over it.
const MIDNODES_LAYER_ID = "meshmod:midnodes";
const MIDNODES_COLOR: RGB = [0.5, 0.75, 1.0];
let midNodeIds: number[] = [];
// Nodes referenced by no cell connectivity (connectivity-only: SubModelPart
// listing does not count — see isolatedNodes.ts). Shown as prominent points so
// a node-only SubModelPart, and any stray node, is visible without hunting.
const ISOLATED_LAYER_ID = "diagnostics:isolated-nodes";
const ISOLATED_COLOR: RGB = [1.0, 0.45, 0.0];

// --- Selection sets ------------------------------------------------------------
// Named sets of selected entities (per kind — independent id spaces), seeded by
// picks or a re-evaluable predicate. State lives here like the camera
// bookmarks: session-only, nothing enters the operation history until the user
// routes it through an op (createSubModelPartFromSelection / assignProperty).

// Whether the floating Properties editor is open (toggle by the Advanced
// menu's "Properties editor…" entry).
let propertiesVisible = false;

// Field visualization overlay ids. These key `Pane.overlays`, not the global
// `layers` map: a field overlay differs per pane in GEOMETRY, not merely in
// properties, so it belongs to the pane that drew it.
const FIELD_CONTOUR_ID = "field:contour";
const FIELD_QUIVER_ID = "field:quiver";
const FIELD_THRESHOLD_ID = "field:threshold";
const FIELD_GAUSS_ID = "field:gauss";
// Undeformed outline at the original coordinates while the deformed mode warps
// the surface (roadmap item 90). Rebuilt with the other field overlays, so it
// follows the pane, the clip plane and the layer visibility they follow.
const FIELD_DEFORM_OUTLINE_ID = "field:deform-outline";
// Min/max markers: one tiny point overlay per extreme ("field:extremes:min"/"…:max").
const FIELD_EXTREMES_PREFIX = "field:extremes:";
// Multiple simultaneous iso values (Phase 1.5) each get their own layer id
// under this prefix rather than a single fixed id.
const FIELD_ISO_PREFIX = "field:iso:";
function isFieldLayerId(id: string): boolean {
  return (
    id === FIELD_CONTOUR_ID ||
    id === FIELD_QUIVER_ID ||
    id === FIELD_THRESHOLD_ID ||
    id === FIELD_GAUSS_ID ||
    id === FIELD_DEFORM_OUTLINE_ID ||
    id.startsWith(FIELD_ISO_PREFIX) ||
    id.startsWith(FIELD_EXTREMES_PREFIX)
  );
}
let fieldInfos: FieldInfo[] = [];
/** Whether the Field panel is open. The panel is global; what it EDITS is the
 *  focused pane's own `field` state (see Pane / src/parser/paneView.ts). */
let fieldVisible = false;
/** Whether the Field panel is minimized to just its header. UI-only — the
 *  underlying field settings and scene overlays are untouched. */
let fieldPanelCollapsed = false;

// The active modes are an independent set: contour / quiver / iso / deformed
// can be combined. Deformation is a per-pane warp (own vector field + scale) so
// all of that pane's field layers render on the deformed geometry.
//
// The in-scene legend is one vtkScalarBarActor PER PANE (Pane.scalarBar),
// because each pane colours by its own field; it is not a mesh layer, so
// clearScene never touches it — only its visibility and colour transfer
// function change on a field-mode rebuild.

// --- Inspect / picking ---------------------------------------------------
const INSPECT_MARKER_ID = "inspect:marker";
const INSPECT_MARKER_COLOR: RGB = [1.0, 0.85, 0.1];
// The other nodes tied to a picked node by a multi-point constraint.
const INSPECT_CONSTRAINT_ID = "inspect:constraint";
/** The picked constraint's own link segments (roadmap item 23 remainder). */
const INSPECT_CONSTRAINT_SEGMENTS_ID = "inspect:constraint-segments";
const INSPECT_CONSTRAINT_COLOR: RGB = [0.95, 0.4, 0.1];
const MEASURE_POINTS_ID = "inspect:measure-points";
const MEASURE_LINE_ID = "inspect:measure-line";
const MEASURE_COLOR: RGB = [1.0, 0.4, 0.85];
// The probe line's pick markers: same shape as Measure's two layers above.
const PROBE_POINTS_ID = "inspect:probe-points";
const PROBE_LINE_ID = "inspect:probe-line";
const PROBE_COLOR: RGB = [0.35, 0.8, 1.0];
let inspectMode = false;
let inspectVisible = false;
let inspectSelection: InspectSelection | undefined;
/** Follower camera (roadmap item 91): the tracked node and its last deformed position. View-only, never persisted. */
let followNodeId: number | undefined;
let followLastPos: [number, number, number] | undefined;
/** The focused pane the follow started in; switching panes stops following. */
let followPaneIdx = 0;
/** True while the follow itself moves the camera (never a stop reason). */
let followApplying = false;
/** The Inspect Evaluation table: snapshot rows, kept across frames and model rebuilds. */
let evaluationRows: EvaluationRow[] = [];
let measuring = false;
/** Nodes picked so far by the in-progress measurement (2, or 3 in Angle mode). */
let measurePicked: { id: number; coords: [number, number, number]; deformed?: [number, number, number] }[] = [];
let measureAngle = false;
let measureResult: MeasureResult | undefined;
// The probe line's two-click mode, alongside Measure above.
let probing = false;
let probePendingPoint: { id: number; coords: [number, number, number] } | undefined;
/** Reverse SubModelPart-membership index, memoized per model like qualityReport. */
let membershipIndex: MembershipIndex | undefined;

// --- Rendering quality: projection, lighting, camera bookmarks -----------
let parallelProjection = false;
let lightingState: LightingState = { ...DEFAULT_LIGHTING_STATE };
let lightingVisible = false;
let bookmarksVisible = false;
// Session-only (not persisted across a reload) — the JSON textarea in the
// panel is the cross-session/sharing path, see bookmarksPanel.ts.
let bookmarks: CameraBookmark[] = [];

if (backend) {
  applyTheme(currentTheme);
  sceneReady = true;
}

// --- Loading overlay ----------------------------------------------------
function showLoading(label: string, fraction?: number): void {
  loadingLabelEl.textContent = label;
  if (fraction !== undefined) {
    loadingBarEl.style.width = `${Math.round(fraction * 100)}%`;
  }
  if (loadingCancelEl) loadingCancelEl.disabled = false;
  loadingEl.style.display = "";
  // With a temporary LOD preview on screen, the canvas stays visible and the
  // progress notice shrinks to a compact card instead of covering/destroying
  // the only thing the user has to look at while the parse continues.
  if (document.body.dataset.lodPreview === "1") {
    loadingEl.classList.add("preview-progress");
    appEl.style.display = "";
  } else {
    loadingEl.classList.remove("preview-progress");
    appEl.style.display = "none";
  }
}

function hideLoading(): void {
  loadingEl.classList.remove("preview-progress");
  loadingEl.style.display = "none";
  appEl.style.display = "";
}

// --- Message handling ---------------------------------------------------
// Until a backend exists (VTK-wasm still booting) host messages are queued in
// arrival order and replayed by bootVtkWasm; vtk.js is ready at load, so for
// it this is a straight pass-through.
window.addEventListener("message", (event) => {
  if (sceneReady) handleHostMessage(event);
  else pendingHostMessages.push(event);
});

function handleHostMessage(event: MessageEvent): void {
  if(event.data?.type?.startsWith("plot")&&event.data.type!=="plotPick") {if(event.data.type==="plotContext")plotSourcePath=event.data.context.path;plotPane.receive(event.data);return; }
  const msg = event.data;
  switch (msg?.type) {
    case "exportReport":
      exportReports = msg.reports ?? [];
      if (msg.show || exportReportPanelEl.style.display !== "none") showExportReportPanel();
      break;
    case "recordingReply": recordingClient.receive(msg); break;
    case "recordingProgress": recordProgress = { done: msg.done, total: msg.total }; paintRecordProgress(); break;
    case "recordingSourceChanged": recordMessage = "Source changed during capture; completed frames are retained."; cancelRecording(); break;
    case "vtkFrameError":
      if (pendingFrame && pendingFrame.requestId === msg.requestId) { const p = pendingFrame; pendingFrame = undefined; clearTimeout(p.timer); p.reject(new Error(msg.message)); }
      break;
    case "progress":
      // Not while recording: showLoading sets #app { display: none }, and a
      // hidden canvas cannot be copied from.
      if (!recordingActive) {
        showLoading(
          "Reading file…",
          msg.totalBytes > 0 ? msg.bytesRead / msg.totalBytes : undefined
        );
      }
      break;
    case "lodPreview":
      applyLodPreview(msg as Parameters<typeof applyLodPreview>[0]);
      break;
    case "lodPreviewClear":
      clearLodPreview();
      break;
    case "lodPreviewError":
      clearLodPreview();
      hideLoading();
      messageEl.textContent = t("Surface preview failed: {msg}", { msg: msg.message });
      messageEl.classList.add("error");
      break;
    case "lodPreviewCancel":
      clearLodPreview();
      hideLoading();
      messageEl.textContent = t("Surface preview cancelled.");
      messageEl.classList.remove("error");
      break;
    case "model":
      if (recordingActive) { recordMessage = "Scene changed during capture."; cancelRecording(); break; }
      clearLodPreview();
      stopFollow();
      // keepCamera marks an in-place edit/mesh-modification re-render: keep
      // the camera AND the user's layer toggles (new layers get defaults).
      if (msg.keepCamera) snapshotVisibility();
      delete document.body.dataset.meshSummary;
      hideSummaryOverlay(summaryOverlayEl);
      model = adoptHostModel(msg.model as MdpaModel);
      // Staged delivery: geometry now, fields one message each (`modelField`);
      // the scene is rebuilt once when the last one lands.
      stagedFields = msg.fieldsPending ? { stageId: msg.stageId as number, requested: new Set() } : undefined;
      midNodeIds = (msg.midNodes as number[] | undefined) ?? [];
      buildScene(!msg.keepCamera);
      maybeAutoLod(msg.fieldsPending);
      showRendererNote();
      setMeshModFields(model.fields, model.globals);
      setMeshModParts(model.subModelParts);
      setMeshModSpheres(spheres().cells > 0);
      setProblemtypeModel(model.subModelParts);
      setVariablesModel(model.fields, model.subModelParts, model.globals);
      {
        const focusKey = consumePendingFocus();
        if (focusKey) focusVariableField(focusKey);
      }
      // An edit re-render: the endpoints are world points, so the same request
      // re-samples correctly — and the field a new op just computed is now
      // possibly the one the plot should show.
      if (probeVisible) {
        if (probeState) probeState = { ...probeState, variables: nodalFieldVariables() };
        renderProbeUI();
        requestProbe();
      }
      hideLoading();
      navControls.show();
      syncNavOffset();
      break;
    case "modelField": {
      const st = stagedFields;
      if (!st || !model || msg.stageId !== st.stageId) break; // superseded by a newer model
      let loaded = msg.field as FieldData;
      const key = `${loaded.kind}:${loaded.variable}`;
      if ((mirrorState || revolveState || sectorState || explodeState) && hostModel) {
        hostModel = { ...hostModel, fields: hostModel.fields.map((f) => (`${f.kind}:${f.variable}` === key ? loaded : f)) };
        model = applyMirror(hostModel);
        loaded = model.fields.find((f) => `${f.kind}:${f.variable}` === key) ?? loaded;
      } else {
        if (hostModel) hostModel = { ...hostModel, fields: hostModel.fields.map((f) => (`${f.kind}:${f.variable}` === key ? loaded : f)) };
        model = { ...model, fields: model.fields.map((f) => (`${f.kind}:${f.variable}` === key ? loaded : f)) };
      }
      const idx = fieldInfos.findIndex((f) => f.key === key);
      if (idx >= 0) {
        const fresh = buildFieldInfo(loaded);
        fresh.hasVariableRow = fieldInfos[idx].hasVariableRow;
        fieldInfos[idx] = fresh;
      }
      onFieldValuesLoaded(loaded);
      if (pendingReview && pendingReview.kind === loaded.kind && pendingReview.field === loaded.variable) {
        showReviewContour(pendingReview);
      }
      break;
    }
    case "meshSummary": {
      // The file was NOT loaded: there is no model, which is what actually
      // disables every `if (!model) return` path (edit, export, analyses).
      const summary = msg.summary as MeshSummary;
      clearLodPreview();
      model = undefined;
      clearScene();
      document.body.dataset.meshSummary = "1";
      renderSummaryStats(statsEl, summary);
      // Nothing was loaded, so there are no counts, frame or pick to report.
      setModelCounts(undefined);
      clearFrameStatus();
      setPickStatus(undefined);
      renderSummaryOverlay(summaryOverlayEl, summary, {
        onOpenFull: (fields) => vscode.postMessage({ type: "meshSummaryOpenFull", fields }),
        onPreviewSurface: () => vscode.postMessage({ type: "meshSummaryPreview" }),
      });
      // Mandatory: showLoading sets #app { display: none }, so without this the
      // panel sits behind the spinner forever.
      hideLoading();
      timeline.hide();
      navControls.hide();
      break;
    }
    case "vtkGroup":
      timeline.show(
        (msg.group as { steps: string[] }).steps.length,
        (msg.group as { steps: string[] }).steps,
        Boolean(msg.resampled),
        msg.loadSteps as LoadStepInfo | undefined
      );
      timelineFrameCount = (msg.group as { steps: string[] }).steps.length;
      timelineVisible = true;
      navControls.setBottomOffset(44); // 36px timeline bar + 8px gap
      syncNavOffset();
      break;
    case "vtkFrame": {
      if (msg.requestId !== undefined && msg.requestId !== pendingFrame?.requestId) break;
      if (recordingActive && msg.requestId === undefined) { recordMessage = "Scene changed during capture."; cancelRecording(); break; }
      if (pendingReview) finishReview(pendingReview, "Frame changed while loading the reviewed field.");
      try {
      if(msg.plotNavigation && pendingFrame){const previous=pendingFrame;pendingFrame=undefined;clearTimeout(previous.timer);previous.reject(new Error("Frame navigation superseded by an owning-run plot selection."));}
      clearLodPreview();
      // Preserve layer visibility across frame switches (outline stays in sync
      // because buildScene consumes the snapshot while rendering the tree).
      snapshotVisibility();
      delete document.body.dataset.meshSummary;
      hideSummaryOverlay(summaryOverlayEl);
      model = adoptHostModel(msg.model as MdpaModel);
      // Staged frame (initial load / edit re-render): rows follow on demand.
      stagedFields = msg.fieldsPending ? { stageId: msg.stageId as number, requested: new Set() } : undefined;
      midNodeIds = (msg.midNodes as number[] | undefined) ?? [];
      buildScene(false); // preserve camera position between frames
      updateFollowOnFrame();
      maybeAutoLod(msg.fieldsPending);
      showRendererNote();
      setMeshModFields(model.fields, model.globals);
      setMeshModParts(model.subModelParts);
      setMeshModSpheres(spheres().cells > 0);
      setProblemtypeModel(model.subModelParts);
      setVariablesModel(model.fields, model.subModelParts, model.globals);
      {
        const focusKey = consumePendingFocus();
        if (focusKey) focusVariableField(focusKey);
      }
      hideLoading();
      navControls.show();
      timeline.update(
        msg.frameIndex as number,
        msg.stepLabel as string,
        msg.totalFrames as number
      );
      currentStepLabel = msg.stepLabel as string;
      currentStepKind = msg.stepLabelKind === "time" ? "time" : "step";
      currentFrameIndex = msg.frameIndex as number;
      setFrameStatus(currentFrameIndex, msg.totalFrames as number, msg.stepLabel as string);
      {
        // A frame the link asked for is not the user's own step and must not be reported back.
        const fromLink = linkFramePending === currentFrameIndex;
        linkFramePending = undefined;
        if (!fromLink) emitLinkTime();
      }
      if(msg.plotNavigation){
        ++plotPickSequence;
        const target=msg.plotNavigation as {run:{runId:string};entityKind?:TableKind;entityId?:number;submodelpart?:string};
        if(target.entityKind&&target.entityId!==undefined){selectTableRow(target.entityKind,target.entityId);frameTableSelection();}
        else if(target.submodelpart)highlightPlotRegion(target.submodelpart);
        messageEl.textContent=`Owning run ${target.run.runId} · frame index ${currentFrameIndex}${target.entityKind?` · ${target.entityKind} ID ${target.entityId}`:""}`;
      }
      // The chart's "you are here" rule moved, and clearScene dropped the
      // marker for the entity the chart is about — put both back.
      if (seriesVisible) {
        restoreSeriesMarker();
        renderSeriesUI();
      }
      // The probe plot follows the step it describes: rebuild the line the
      // scene just dropped and re-sample on the frame now on screen.
      if (probeVisible) restoreProbeOnFrame();
      // The frame is now on screen — this is the only place that knows it.
      if (pendingFrame && pendingFrame.index === currentFrameIndex) {
        clearTimeout(pendingFrame.timer);
        const resolve = pendingFrame.resolve;
        pendingFrame = undefined;
        resolve();
      }
      } catch (error) {
        if (pendingFrame) { const p = pendingFrame; pendingFrame = undefined; clearTimeout(p.timer); p.reject(error instanceof Error ? error : new Error(String(error))); }
        else { messageEl.textContent = t("Could not render step: {err}", { err: String(error) }); messageEl.classList.add("error"); }
      }
      break;
    }
    case "opState":
      renderOpHistory(msg as unknown as Parameters<typeof renderOpHistory>[0]);
      settleRepairAfterOp(msg as unknown as { canUndo?: boolean });
      // A finished op that posted no model was a noop — settle any Variables
      // row still waiting on a field that will never arrive (the host now
      // posts opState even for noops; see opApply.ts). Drain the field
      // provenance too: a noop leaves no model to consume it, and a stale
      // pending fire would misattribute the NEXT model message's new keys.
      drainPendingFieldFire();
      settleVariableRows();
      break;
    case "queueLoaded": {
      const ops = (msg as unknown as { ops?: unknown }).ops;
      const n = stageLoadedOps(ops);
      if (n > 0) toast(`Appended ${n} operation(s) to the queue.`);
      break;
    }
    case "viewTemplateResult": {
      const r = msg as unknown as { action: string; ok: boolean; message?: string; template?: unknown; names?: unknown };
      if (r.action === "apply" && r.ok) applyTemplateFromHost(r.template);
      else if (r.action === "list" && r.ok) renderViewTemplateList(Array.isArray(r.names) ? (r.names as unknown[]).filter((n): n is string => typeof n === "string") : []);
      else if (r.message) toast(r.message);
      break;
    }
    case "viewLayers": {
      const { layers, warnings } = validateUserLayers((msg as unknown as { layers: unknown }).layers);
      viewLayers = layers;
      if (warnings.length > 0) toast(`View layers: ${warnings.join(" ")}`);
      // An absent `outline` (older sidecar, or no sidecar at all) leaves the
      // current setting alone rather than resetting it to the default.
      const rawOutline = (msg as unknown as { outline?: unknown }).outline;
      if (rawOutline !== undefined) setOutlineView(validateOutlineView(rawOutline).settings, false);
      refreshAndApplyViewLayers();
      // The saved view state (camera bookmarks, layout, panes, layer toggles) is
      // applied once there is a built scene to apply it to — now if the model
      // got here first, otherwise at the tail of the first `buildScene`.
      const rawView = (msg as unknown as { view?: unknown }).view;
      if (rawView !== undefined && !viewSidecarLoaded) {
        const v = validateViewState(rawView, DEFAULT_COLORMAP);
        if (v.warnings.length > 0) toast(`View state: ${v.warnings.join(" ")}`);
        pendingView = v.view;
      }
      viewSidecarLoaded = true;
      applyPendingView();
      measuresCache = validateMeasuresCache((msg as unknown as { measures?: unknown }).measures);
      scheduleMeasures();
      break;
    }
    case "opProgress": {
      const p = msg as unknown as { running: boolean; op?: string; message?: string };
      setMeshModProgress(p);
      // An async op ending settles Variables rows the same way opState does
      // for sync ones; setVariablesProgress itself no-ops while running.
      setVariablesProgress(p.running);
      break;
    }
    case "fieldSeriesProgress": {
      const p = msg as unknown as { done: number; total: number; label: string };
      if (seriesVisible && seriesState) {
        seriesState = { ...seriesState, progress: p, message: undefined };
        renderSeriesUI();
      }
      break;
    }

    case "fieldSeriesResult": {
      const r = msg as unknown as {
        series?: FieldSeries;
        message?: string;
        historyNote?: string;
      };
      // A reply that outlived its panel is dropped rather than stashed — the
      // same rule the integrals panel follows.
      if (seriesVisible && seriesState) {
        seriesState = {
          ...seriesState,
          progress: undefined,
          series: r.series,
          message: r.message,
          historyNote: r.historyNote,
        };
        renderSeriesUI();
      }
      break;
    }

    case "aleSeriesProgress": {
      if (aleVisible) {
        aleState = { ...aleState, progress: msg as unknown as { done: number; total: number; label: string }, message: undefined };
        renderAle();
      }
      break;
    }

    case "aleSeriesResult": {
      const r = msg as unknown as { series?: AleSeries; message?: string; historyNote?: string };
      if (aleVisible) {
        aleState = { ...aleState, progress: undefined, series: r.series, message: r.message, historyNote: r.historyNote };
        renderAle();
      }
      break;
    }

    case "shapeHistorySeriesProgress": {
      if (shapeHistoryVisible) {
        shapeHistoryState = { ...shapeHistoryState, progress: msg as unknown as { done: number; total: number; label: string }, message: undefined };
        renderShapeHistory();
      }
      break;
    }

    case "shapeHistorySeriesResult": {
      const r = msg as unknown as { series?: ShapeHistoryResult; message?: string; historyNote?: string };
      if (shapeHistoryVisible) {
        shapeHistoryState = { ...shapeHistoryState, progress: undefined, series: r.series, message: r.message, historyNote: r.historyNote };
        applyShapeHistoryOverlays();
        renderShapeHistory();
      }
      break;
    }

    case "modesSeriesProgress": {
      if (modeVisible) {
        modeState = { ...modeState, modesProgress: msg as unknown as { done: number; total: number; label: string }, modesMessage: undefined };
        renderMode();
      }
      break;
    }

    case "modesSeriesResult": {
      const r = msg as unknown as { series?: import("../src/parser/modalMass").ModalMassResult; message?: string; historyNote?: string };
      if (modeVisible) {
        modeState = { ...modeState, modesProgress: undefined, modes: r.series, modesMessage: r.message, message: r.historyNote };
        renderMode();
      }
      break;
    }

    case "timeExtrudeSeriesProgress": {
      const p = msg as unknown as { done: number; total: number; label: string };
      if (timeExtrudeState) {
        timeExtrudeProgress = p;
        messageEl.textContent = `Time extrude ${p.done}/${p.total} ${p.label}`;
      }
      break;
    }

    case "timeExtrudeSeriesResult": {
      const r = msg as unknown as {
        series?: { model: MdpaModel; nodeStride: number; entityStride: number; frameCount: number; frameTimes: number[]; axisLabel: string; diagnostics?: string[] };
        message?: string;
      };
      if (timeExtrudeState) {
        messageEl.textContent = "";
        applyTimeExtrudeResult(r);
      }
      break;
    }

    case "flowSeriesProgress": {
      const p = msg as unknown as { done: number; total: number; label: string };
      if (flowVisible) {
        flowState = { ...flowState, seriesProgress: p, seriesMessage: undefined };
        renderFlow();
      }
      break;
    }

    case "flowSeriesResult": {
      const r = msg as unknown as {
        series?: FlowSeries;
        message?: string;
        historyNote?: string;
      };
      // A reply that outlived its panel is dropped rather than stashed.
      if (flowVisible) {
        flowState = {
          ...flowState,
          seriesProgress: undefined,
          series: r.series,
          seriesMessage: r.message,
          seriesHistoryNote: r.historyNote,
        };
        renderFlow();
      }
      break;
    }

    case "linkState":
      onLinkState(msg as Record<string, unknown>);
      break;
    case "optimizationProgress":
      applyOptimizationProgress(msg as Record<string, unknown>);
      break;
    case "windTunnelState":
    case "windTunnelPlanResult":
    case "windTunnelProgress":
    case "windTunnelResult":
    case "windTunnelBody":
    case "windTunnelFolder":
      applyWindTunnelMessage(msg as Record<string, unknown>);
      break;
    case "selectionSeed":
      applySelectionSeed(msg as Record<string, unknown>);
      break;
    case "linkApply":
      applyLink(msg.kind as LinkKind, msg.payload, typeof msg.from === "string" ? msg.from : "a linked preview");
      break;
    case "linkNote":
      if (typeof msg.message === "string") addLinkNote(msg.message);
      break;
    case "compareModel":
      installCompare(msg as unknown as { paneIndex?: unknown; model?: unknown; fileName?: unknown; peer?: unknown; warnings?: unknown });
      break;
    case "compareNote":
      if (typeof msg.message === "string") toast(msg.message);
      break;

    case "streamlineProgress": {
      applyStreamlineProgress(msg as unknown as { seq?: number; done?: number; total?: number });
      break;
    }

    case "meshAnalysisResult": {
      const r = msg as { kind?: string; seq?: number; cancelled?: boolean; edges?: { points: number[]; lines: number[] }; selection?: Record<string, unknown> };
      if (["qualityGate","hausdorff","periodicNodes","featureEdges","intersections","checkTetrahedra","massProperties","geodesicPath","criticalPoints","hotSpots"].includes(r.kind ?? "")) {
        // A cancelled or superseded worker run must not overwrite the current report.
        if (isStaleAnalysisReply(r)) break;
        showAnalysisResult(msg);
        const gateResult=document.getElementById("quality-gate-result");
        if (r.kind === "qualityGate" && gateResult) gateResult.textContent=JSON.stringify(msg,null,2);
        if (r.edges) {
          const geometry=backend.createGeometry({points:Float32Array.from(r.edges.points),lines:Uint32Array.from(r.edges.lines)});
          registerGlobalOverlay("analysis-feature-edges",()=>{const prop=backend.createProp();prop.setGeometry(geometry);prop.setColoring({kind:"none"});prop.setStyle({color:[1,0.5,0]});return prop;},geometry);
          render();
        }
        // The facets that take part in an intersection, as a named selection set (Selection panel).
        if ((r.kind === "intersections" || r.kind === "criticalPoints") && r.selection) applySelectionSeed(r.selection);
      }

      if (r.kind === "watertight") applyWatertightResult(msg as Parameters<typeof applyWatertightResult>[0]);
      else if (r.kind === "integrate") applyFieldIntegrals(msg as Parameters<typeof applyFieldIntegrals>[0]);
      else if (r.kind === "lod") applyLodResult(msg as Parameters<typeof applyLodResult>[0]);
      else if (r.kind === "probe") applyProbeResult(msg as Parameters<typeof applyProbeResult>[0]);
      else if (r.kind === "streamlines") applyStreamlineResult(msg as Parameters<typeof applyStreamlineResult>[0]);
      else if (r.kind === "flowBalance") applyFlowBalanceResult(msg as Parameters<typeof applyFlowBalanceResult>[0]);
      else if (r.kind === "recoverFlux") applyRecoverFluxResult(msg as Parameters<typeof applyRecoverFluxResult>[0]);
      else if (r.kind === "sectionResultant") applySectionResultantResult(msg as Parameters<typeof applySectionResultantResult>[0]);
      else if (r.kind === "linearizeStress") applyLinearizeStressResult(msg as Parameters<typeof applyLinearizeStressResult>[0]);
      else if (r.kind === "loadCombine") applyLoadCombineResult(msg as Parameters<typeof applyLoadCombineResult>[0]);
      else if (r.kind === "tensorInvariants") applyTensorInvariantsResult(msg as Parameters<typeof applyTensorInvariantsResult>[0]);
      else if (r.kind === "diagnose") applyDiagnoseResult(msg as { diagnose?: DiagnoseSummary; message?: string; cancelled?: boolean });
      break;
    }
    case "mergeMeshPicked": {
      const target = (msg as { target?: string }).target;
      const paths = (msg as { paths: string[] }).paths;
      if (target === "variableDistance") setVariableDistancePath(paths);
      else if (target === "variableTransfer") setVariableTransferPath(paths);
      else if (target === "loadCombine") setCombinePickedPath(paths);
      else setMergeMeshPaths(paths, target);
      break;
    }
    case "ptCatalog":
      setProblemtypeCatalog(
        msg.problemtypes as Parameters<typeof setProblemtypeCatalog>[0]
      );
      break;
    case "ptCase":
      setProblemtypeCase(msg.state as Parameters<typeof setProblemtypeCase>[0]);
      break;
    case "ptRestartPicked":
      setProblemtypeRestartPicked(msg as unknown as Parameters<typeof setProblemtypeRestartPicked>[0]);
      break;
    case "ptTableImported":
      setProblemtypeTableImported(msg as unknown as Parameters<typeof setProblemtypeTableImported>[0]);
      break;
    case "ptPresets":
      setMaterialPresets(
        msg as unknown as Parameters<typeof setMaterialPresets>[0]
      );
      break;
    case "ptStatus":
      setProblemtypeStatus(
        msg as unknown as { kind: string; files?: string[]; message?: string }
      );
      break;
    case "ptEstimate":
      setProblemtypeEstimate(msg as { lines?: string[]; suggestion?: { endTime: number; label: string } });
      break;
    case "ptPreflight":
      setProblemtypePreflight(msg as Parameters<typeof setProblemtypePreflight>[0]);
      break;
    case "ptCapability":
      setProblemtypeCapability(msg as { allowed?: boolean; checking?: boolean; reason?: string });
      break;
    case "flowgraphReady":
      showFlowgraphPane(msg.url as string, msg.origin as string);
      break;
    case "flowgraphLoadParams":
      loadFlowgraphParams(msg.json as string);
      break;
    case "flowgraphError":
      setProblemtypeStatus({
        kind: "error",
        message: `Flowgraph: ${msg.message ?? "failed to start"}`,
      });
      break;
    case "resetCamera":
      resetCamera();
      break;
    case "toggleNodeIds":
      setNodeIds(!showNodeIds);
      break;
    case "computeQuality":
      toggleQualityPanel();
      break;
    case "meshSize":
      toggleMeshSizePanel();
      break;
    case "spheres":
      toggleSpherePanel();
      break;
    case "beamDesigner": openDesigner(); break;
    case "industrialPortal": openPortalWizard(params => vscode.postMessage({ type: "portalCreate", params })); break;
    case "beams":
      toggleBeamPanel();
      break;
    case "shells":
      toggleShellPanel();
      break;
    case "axes":
      toggleAxesPanel();
      break;
    case "volume":
      toggleVolumePanel();
      break;
    case "field":
      toggleFieldPanel();
      break;
    case "takeScreenshot":
      void takeScreenshot();
      break;
    // One generic case rather than a message per menu item: the Advanced and
    // View menus already funnel every entry through dispatchToolbarAction by
    // its `data-action`, so a palette command only has to name the same
    // action. Adding the next one is a manifest entry and a registerCommand.
    case "uiAction":
      dispatchToolbarAction((msg as { action?: string }).action);
      break;
    case "undo":
      vscode.postMessage({ type: "opUndo" });
      break;
    case "redo":
      vscode.postMessage({ type: "opRedo" });
      break;
    case "setCamera":
      if (msg.camera && model && panes.length > 0) {
        applyCameraState(msg.camera as CameraState);
        emitEmbedderCameraChangedNow();
      }
      break;
    case "setUpAxis":
      if (msg.axis === "y" || msg.axis === "z") {
        setDisplayAxis(msg.axis);
        if (!model && panes.length) snapCamera(focusedView(), [0, 0, 1], () => {});
      }
      break;
    case "setNavPreset":
      if (isNavPreset(msg.preset)) backend?.setNavPreset?.(msg.preset);
      break;
    case "reviewContour":
      showReviewContour(msg);
      break;
    case "setFieldDisplay": {
      const { requestId, field, component, range } = msg as { requestId?: string } & FieldDisplayRequest;
      vscode.postMessage({ type: "fieldDisplayResult", requestId, ...setFieldDisplay({ field, component, range }) });
      break;
    }
    case "embedderInvoke":
      if (msg.action) void runCommandAction(msg.action as Parameters<typeof runCommandAction>[0]);
      break;
    // Outcome of an operation typed into the command line (see opApply.ts).
    case "commandResult":
      commandLine?.onResult(msg as { cmdId?: unknown; ok?: unknown; message?: unknown });
      break;
    case "plotPick": {
      const origin = (msg as { origin: { entityKind?: TableKind; entityId?: number; frameIndex?: number;submodelpart?:string } }).origin;
      const sequence = ++plotPickSequence;
      if (recordingActive) break;
      if (pendingFrame) { const previous=pendingFrame; pendingFrame=undefined; clearTimeout(previous.timer); vscode.postMessage({type:"vtkCancelFrame"}); previous.reject(new Error("Frame navigation superseded by a plot selection.")); }
      if (origin.frameIndex !== undefined && origin.frameIndex !== currentFrameIndex) {
        void goToFrameAwaited(origin.frameIndex).then(() => {
          if (sequence === plotPickSequence && origin.frameIndex === currentFrameIndex) {if(origin.entityKind && origin.entityId !== undefined){selectTableRow(origin.entityKind, origin.entityId);frameTableSelection();}else if(origin.submodelpart)highlightPlotRegion(origin.submodelpart);}
        }).catch(error => { if(sequence===plotPickSequence)messageEl.textContent = t("Could not locate plot sample: {err}", { err: String(error) }); });
      } else if (origin.entityKind && origin.entityId !== undefined) {
        selectTableRow(origin.entityKind, origin.entityId);
        frameTableSelection();
      } else if(origin.submodelpart)highlightPlotRegion(origin.submodelpart);
      break;
    }
    case "locateEntity": {
      const { entityType, entityId } = msg as { entityType: string; entityId: number };
      const bar = document.getElementById("find-bar");
      if (bar && !bar.classList.contains("visible")) toggleFindBar();
      const findTypeEl = document.getElementById("find-type") as HTMLSelectElement | null;
      const findStatusEl = document.getElementById("find-status") as HTMLElement | null;
      if (findTypeEl) findTypeEl.value = entityType;
      const err = locateEntity(entityType, entityId);
      if (findStatusEl) findStatusEl.textContent = err ?? "";
      break;
    }
    case "documentInfo":
      applyDocumentInfo(msg as unknown as DocumentInfoMessage);
      break;
    case "engineStatus": {
      const state = (msg as unknown as EngineStatusMessage).state;
      if (isEngineState(state)) setEngineStatus(state);
      break;
    }
    case "error":
      clearLodPreview();
      hideLoading();
      messageEl.textContent = t("Parse error: {msg}", { msg: msg.message });
      messageEl.classList.add("error");
      break;
  }
}

// --- VTK category check (used to decide default visibility) -------------
/** The layer id buildScene gives an EntityBlock (also read by the sphere layer). */
function blockLayerId(block: EntityBlock): string {
  return `block:${block.kind}:${block.name}`;
}

function isVolumeBlock(block: EntityBlock): boolean {
  const vt = block.vtkCellType;
  if (vt === undefined) return false;
  // VTK types >= 10 that are 3D volume cells
  const volumeTypes = new Set([10, 12, 13, 14, 24, 25, 26, 27, 29]);
  return volumeTypes.has(vt);
}

// --- Scene construction -------------------------------------------------
function clearScene(): void {
  disposeVolume();
  for (const layer of layers.values()) detachLayerFromPanes(layer);
  layerTools.reset();
  layers.clear();
  // The per-pane field/cut-cap overlays are not in `layers` — they belong to
  // the pane, so they have to be torn down with it.
  eachPane((p) => clearPaneOverlays(p));
  labelsEl.textContent = "";
  messageEl.textContent = "";
  messageEl.classList.remove("error");
  // Base layers are recreated solid; any prior field dimming no longer applies.
  eachPane((p) => (p.dimmed = false));
}

/**
 * Per-layer visibility overrides consumed by the next buildScene: an in-place
 * re-render (edit/mesh-modification result, VTK frame change) keeps the user's
 * layer toggles for layers that still exist, while brand-new layers (e.g. the
 * MMG level-set domains) get the normal defaults.
 */
let nextVisOverride: Map<string, boolean> | undefined;
/** Same idea as nextVisOverride, for opacity — so scrubbing a timeline or an
 * in-place edit doesn't silently snap a user-dimmed layer back to opaque. */
let nextOpacityOverride: Map<string, number> | undefined;
/** Per-pane scope, carried across a rebuild like visibility and opacity. */
let nextPaneHiddenOverride: Map<string, number[]> | undefined;

/** Snapshot the current layers' visibility + opacity to reapply on the next rebuild. */
function snapshotVisibility(): void {
  nextVisOverride = new Map([...layers.entries()].map(([id, l]) => [id, l.visible]));
  nextOpacityOverride = new Map([...layers.entries()].map(([id, l]) => [id, l.opacity]));
  nextPaneHiddenOverride = new Map(
    [...layers.entries()].filter(([, l]) => l.paneHidden).map(([id, l]) => [id, [...l.paneHidden!]])
  );
}

let stagedFields: { stageId: number; requested: Set<string> } | undefined;

/**
 * Staged delivery sends field metadata only; the rows of a field are fetched
 * the first time something reads them. Returns true when every named field
 * (or every field, with no argument) already has its rows.
 */
function ensureFieldValues(keys?: Iterable<string>): boolean {
  const st = stagedFields;
  if (!st || !model) return true;
  let ready = true;
  for (const f of model.fields) {
    const key = `${f.kind}:${f.variable}`;
    if (!f.pendingRows) continue;
    if (keys && ![...keys].includes(key)) continue;
    ready = false;
    if (st.requested.has(key)) continue;
    st.requested.add(key);
    vscode.postMessage({ type: "requestField", stageId: st.stageId, key });
  }
  return ready;
}

/** A requested field's rows arrived: refresh everything that was waiting on it. */
function onFieldValuesLoaded(loaded: FieldData): void {
  if (!model) return;
  snapshotVisibility();
  // Particle radius and beam sections feed the base scene, not a pane overlay.
  if (loaded.variable === "RADIUS" || loaded.variable === "CROSS_AREA") {
    buildScene(false);
  } else {
    const key = `${loaded.kind}:${loaded.variable}`;
    eachPane((p) => {
      if (p.field.selectedKey === key) resetFieldStateForSelection(p);
    });
    applyFieldModeAll();
    renderFieldPanelUI();
  }
  setMeshModFields(model.fields, model.globals);
  setVariablesModel(model.fields, model.subModelParts, model.globals);
  if (dataTableVisible) renderDataTable();
  if (inspectVisible) renderInspectUI();
  syncNavOffset();
}

function buildScene(resetCam = true): void {
  if (!model) return;
  clearScene();
  prepared = prepareNodes(model);
  // A fresh model invalidates any cached quality / mesh-size report.
  qualityReport = undefined;
  worstStep = undefined;
  meshSizeReport = undefined;
  dataTableView = undefined;
  // The table's marker went with clearScene, so the selection it belonged to
  // goes too: the ids need not survive the edit that triggered this rebuild.
  dataTableState.selectedId = undefined;
  // A fresh model invalidates the particle stats and the suggested radius; any
  // user-set constant is dropped too, since it was chosen for the old scale.
  sphereStatsCache = undefined;
  sphereSuggested = undefined;
  beamStatsCache = undefined;
  beamSuggested = undefined;
  shellCellsCache = undefined;
  normalsReport = undefined;
  defectsReport = undefined;
  sphereState.constant = undefined;
  beamState.constant = undefined;
  // A fresh model invalidates the SubModelPart membership index and any
  // in-progress inspection/measurement (clearScene already removed their
  // layers along with everything else, so only the state needs resetting).
  membershipIndex = undefined;
  inspectSelection = undefined;
  measurePicked = [];
  measureResult = undefined;
  probePendingPoint = undefined;
  if (inspectVisible) renderInspectUI();
  // Close the find bar (clearScene already removed all layers including find:highlight).
  const findBar = document.getElementById("find-bar");
  if (findBar?.classList.contains("visible")) {
    findBar.classList.remove("visible");
    document.querySelector<HTMLButtonElement>('#toolbar button[data-action="find"]')
      ?.classList.remove("active");
    const findStatusEl = document.getElementById("find-status");
    if (findStatusEl) findStatusEl.textContent = "";
  }

  // Build id → Cell maps (cheap — no polydata yet)
  elementById = new Map<number, Cell>();
  conditionById = new Map<number, Cell>();
  geometryById = new Map<number, Cell>();
  for (const block of model.blocks) {
    const target =
      block.kind === "Elements"
        ? elementById
        : block.kind === "Conditions"
        ? conditionById
        : geometryById;
    for (let i = 0; i < block.count; i++) {
      target.set(block.entityIds[i], {
        cellType: block.vtkCellType,
        nodeIds: block.connectivity.subarray(i * block.stride, (i + 1) * block.stride),
        entityId: block.entityIds[i],
      });
    }
  }

  let colorIdx = 0;
  const palette = getThemePalette(currentTheme);
  const nextColorEntry = (): [RGB, number] => {
    const idx = colorIdx++;
    return [palette[idx % palette.length], idx];
  };
  const blockNodes: OutlineNode[] = [];

  // Volume blocks are hidden by default in favour of surface/line blocks —
  // but when the model has ONLY volume blocks (e.g. a pure-tet .mdpa with no
  // Conditions), hiding them would open an empty scene, so show them instead.
  // MMG level-set interfaces don't count as covering surfaces: they cut
  // through the domains rather than skinning them, so they must not hide the
  // split volume (otherwise a level-set result looks like an empty scene).
  const hasSurfaceBlock = model.blocks.some(
    (b) => !isVolumeBlock(b) && !b.name.startsWith("MMG_Interface")
  );

  for (const block of model.blocks) {
    const [color, paletteIndex] = nextColorEntry();
    const id = blockLayerId(block);
    const visible =
      nextVisOverride?.get(id) ?? (!isVolumeBlock(block) || !hasSurfaceBlock);
    const cells: Cell[] = [];
    for (let i = 0; i < block.count; i++) {
      cells.push({
        cellType: block.vtkCellType,
        nodeIds: block.connectivity.subarray(i * block.stride, (i + 1) * block.stride),
        entityId: block.entityIds[i],
      });
    }
    const opacity = nextOpacityOverride?.get(id) ?? 1;
    const created = addLayer(id, cells, color, visible, paletteIndex, block.kind, opacity);
    blockNodes.push({
      label: block.name + (block.vtkCellType === undefined ? " (?)" : ""),
      count: block.count,
      kind: block.kind,
      layerId: created ? id : undefined,
      visible,
      color,
      opacity,
    });
  }

  const partNodes: OutlineNode[] = model.subModelParts.map((p) =>
    buildPartLayer(p, elementById, conditionById, geometryById, nextColorEntry)
  );

  // Automatic isolated-nodes highlight: every node referenced by no cell
  // connectivity, drawn as prominent points. Visible by default (that is the
  // point — strays should be seen without hunting), toggleable like any other
  // layer, and carried across re-renders by the visibility snapshot.
  const diagNodes: OutlineNode[] = [];
  const isolatedIds = findIsolatedNodeIds(model);
  if (isolatedIds.length > 0) {
    const cells: Cell[] = isolatedIds.map((nid) => ({ cellType: undefined, nodeIds: [nid] }));
    const visible = nextVisOverride?.get(ISOLATED_LAYER_ID) ?? true;
    const opacity = nextOpacityOverride?.get(ISOLATED_LAYER_ID) ?? 1;
    const created = addLayer(ISOLATED_LAYER_ID, cells, ISOLATED_COLOR, visible, -1, undefined, opacity, true);
    if (created) {
      styleLayer(layers.get(ISOLATED_LAYER_ID)!, { pointSize: 10 });
    }
    diagNodes.push({
      label: t("Isolated nodes"),
      count: isolatedIds.length,
      layerId: created ? ISOLATED_LAYER_ID : undefined,
      visible,
      color: ISOLATED_COLOR,
    });
  }

  // Overlay of quadratic mid-edge nodes (semitransparent points), when a
  // linear→quadratic conversion just ran. Toggleable like any other layer.
  const modNodes: OutlineNode[] = [];
  if (midNodeIds.length > 0) {
    const cells: Cell[] = midNodeIds.map((nid) => ({ cellType: undefined, nodeIds: [nid] }));
    const created = addLayer(MIDNODES_LAYER_ID, cells, MIDNODES_COLOR, true, -1, undefined, 1, true);
    if (created) {
      styleLayer(layers.get(MIDNODES_LAYER_ID)!, { opacity: 0.5, pointSize: 10 });
    }
    modNodes.push({
      label: t("Quadratic mid-nodes"),
      count: midNodeIds.length,
      layerId: created ? MIDNODES_LAYER_ID : undefined,
      visible: true,
      color: MIDNODES_COLOR,
    });
  }

  const roots: OutlineNode[] = [];
  if (blockNodes.length) roots.push({ label: t("Mesh"), section: true, children: blockNodes });
  // `partNodes` stays the full tree; flattening is applied at render time so the
  // toggle can re-render the outline without rebuilding the scene.
  if (partNodes.length) roots.push({ label: t("SubModelParts"), section: true, children: partNodes });
  if (diagNodes.length) roots.push({ label: t("Diagnostics"), section: true, children: diagNodes });
  if (modNodes.length) roots.push({ label: t("Mesh Modification"), section: true, children: modNodes });
  outlineRoots = roots;
  // A compare survives rebuilds (frames, edits): the peer model is
  // independent of the document, so its layers are rebuilt here alongside the
  // primary ones rather than dropped with them by clearScene above.
  if (compareState) {
    try {
      const compareSection = buildCompareLayers();
      if (compareSection) outlineRoots.push(compareSection);
      else compareState = undefined;
    } catch {
      for (const [id, layer] of [...layers]) {
        if (!isCompareLayer(id)) continue;
        detachLayerFromPanes(layer);
        layers.delete(id);
      }
      compareState = undefined;
      toast("Compare closed — the peer no longer builds drawable layers.");
    }
  }
  outlineHandlers = {
      onIsolate: id => layerTools.isolate(id),
      onToggle: (layerId, visible) => setLayerVisible(layerId, visible),
      onFocus: (layerId) => frameLayer(layerId),
      onAnalyze: path => plotPane.selectRegion(path),
      onOpacity: (layerId, opacity) => setLayerOpacity(layerId, opacity),
      onPaneVisible: (layerId, paneIndex, visible) => setLayerPaneVisible(layerId, paneIndex, visible),
      onExport: (path, ext) =>
        vscode.postMessage({ type: "menuExportPart", format: ext, path }),
      onDelete: (path) =>
        vscode.postMessage({ type: "applyOp", op: "deleteSubModelPart", path }),
      onRename: (path, newName) =>
        vscode.postMessage({ type: "applyOp", op: "renameSubModelPart", path, newName }),
      onCreateChild: (parentPath, name) =>
        vscode.postMessage({ type: "applyOp", op: "createSubModelPart", parentPath, name }),
      onMove: (path, newParentPath) =>
        vscode.postMessage({ type: "applyOp", op: "moveSubModelPart", path, newParentPath }),
      onCombine: (operation, sourcePath, targetPath) => {
        const paths = model ? allSubModelPartPaths(model) : [];
        let output = `${operation}_result`, n = 2;
        while (paths.includes(output)) output = `${operation}_result_${n++}`;
        vscode.postMessage({type:"applyOp",op:"regionAlgebra",operation,inputs:[sourcePath,targetPath],output});
      },
      onMerge: (sourcePath, targetPath) =>
        vscode.postMessage({ type: "applyOp", op: "mergeSubModelParts", sourcePath, targetPath }),
      onAddEntities: (path, kind, ids) =>
        vscode.postMessage({ type: "applyOp", op: "addSubModelPartEntities", path, kind, ids, closure: kind !== "nodes" && kind !== "constraints" }),
      onRemoveEntities: (path, kind, ids) =>
        vscode.postMessage({ type: "applyOp", op: "removeSubModelPartEntities", path, kind, ids }),
  };
  outlineExportUI = { ...OUTLINE_EXPORT_UI, allPaths: allSubModelPartPaths(model) };
  renderOutlineFromState();

  // Rebuild field lookups; keep each pane's selection if its variable still
  // exists. Per pane, since the panes need not be showing the same field.
  fieldInfos = model.fields.map(buildFieldInfo);
  if (model.integrationFields?.length) {
    for (const gp of model.integrationFields) {
      const existing = fieldInfos.find((i) => i.field.kind === "Elemental" && i.field.variable === gp.variable);
      if (existing) {
        existing.integrationField = gp;
      } else {
        const info = buildFieldInfo(integrationFieldMeanPerElement(gp));
        info.integrationField = gp;
        fieldInfos.push(info);
      }
    }
  }
  tensorCache.clear();
  tensorInFlight.clear();
  // A recovered field belongs to the frame it was computed for: keep it only while its panel is
  // open (the tail re-asks), otherwise drop it with the frame.
  if (recoveredField && !recoverVisible) { recoveredField = undefined; recoverState = { ...recoverState, report: undefined, summary: undefined }; }
  if (recoveredField && !model.fields.some((f) => f.kind === "Nodal" && f.variable === recoveredField!.variable)) {
    const info = buildFieldInfo(recoveredField);
    info.recovered = true;
    fieldInfos.push(info);
  }
  // Condition preview (roadmap item 100): belongs to the frame/values it was
  // computed from; dropped with the next model (recompute by clicking Preview).
  previewField = undefined;
  // User coordinate frame (roadmap item 97): keep the transformed field only
  // while its source still exists; it is display-only like the recovered field.
  if (transformedField) {
    const [srcKind, ...srcRest] = transformSourceKey.split(":");
    const srcVar = srcRest.join(":");
    const srcExists = srcVar && model.fields.some((f) => `${f.kind}:${f.variable}` === transformSourceKey || (f.variable === srcVar && (!srcKind || f.kind === srcKind)));
    if (!srcExists) {
      transformedField = undefined;
      frameError = undefined;
    } else if (!model.fields.some((f) => f.kind === transformedField!.kind && f.variable === transformedField!.variable)) {
      const info = buildFieldInfo(transformedField);
      info.recovered = true;
      info.derivedNote = "Transformed to a user coordinate frame: display-only, never saved or exported.";
      fieldInfos.push(info);
    }
  }
  // A complex view belongs to the model it was derived from; recompute it from this one while its panel is open.
  if (modeComplexField && !modeVisible) modeComplexField = undefined;
  if (modeVisible) refreshModeChoices(false);
  if (modeComplexField && !model.fields.some((f) => f.kind === "Nodal" && f.variable === modeComplexField!.variable)) {
    const info = buildFieldInfo(modeComplexField);
    info.recovered = true;
    info.derivedNote = "Derived from a real/imaginary pair: never saved or exported.";
    fieldInfos.push(info);
  }
  // Shared inventory with the Variables panel (fieldRegistry.ts): mark the
  // fields claimed by a Variables row so the Field panel's selector can badge
  // them — the two lists are built from the same model message, so they agree.
  {
    const rowKeys = variableRowKeys();
    for (const info of fieldInfos) info.hasVariableRow = rowKeys.has(info.key);
  }
  eachPane((p) => {
    // Each pane resolves against the model it draws (the peer for the compare
    // pane), so a frame change never resets the peer's field to a primary key.
    const infos = scopeInfos(p);
    if (!infos.some((i) => i.key === p.field.selectedKey)) {
      p.field.selectedKey = infos[0]?.key ?? "";
      resetFieldStateForSelection(p);
    }
    // Keep the deformation field valid (default to the first vector field).
    if (!infos.some((i) => i.key === p.field.deformKey && isDeformable(i))) {
      p.field.deformKey = infos.find((i) => i.isVector)?.key ?? "";
    }
  });
  if (stagedFields) {
    const need = new Set<string>();
    eachPane((p) => {
      if (p.field.selectedKey) need.add(p.field.selectedKey);
      if (p.field.modes.has("deformed") && p.field.deformKey) need.add(p.field.deformKey);
    });
    for (const f of model.fields) {
      if (f.variable === "RADIUS" || f.variable === "CROSS_AREA") need.add(`${f.kind}:${f.variable}`);
    }
    for (const g of Object.values(model.globals ?? {})) {
      const spec = g as { variable?: string; kind?: string };
      if (spec.variable) for (const f of model.fields) if (f.variable === spec.variable) need.add(`${f.kind}:${f.variable}`);
    }
    ensureFieldValues(need);
  }

  invalidateMeasures();
  renderStats();
  plotPane.update();
  if (resetCam) resetCamera();

  // Update grid axes bounding box to match the new model.
  eachPane((p) => {
    const mb = scopeModel(p)?.bounds;
    if (mb) p.grid.updateBounds([mb.min[0], mb.max[0], mb.min[1], mb.max[1], mb.min[2], mb.max[2]]);
  });

  eachPane((p) => {
    if (!p.clip.active) return;
    updateClipPlane(p);
    applyClipToPane(p);
    buildCutCap(p);
  });
  render();
  // Refresh the quality panel against the new model if it is open.
  if (qualityVisible) showQualityPanel();
  // Refresh the mesh-size panel + overlays against the new model if it is open.
  if (meshSizeVisible) showMeshSizePanel();
  // Refresh the field panel against the new model if it is open.
  if (fieldVisible) showFieldPanel();
  // Refresh the data table against the new model if it is open (an edit op
  // changes the very rows it is showing).
  if (dataTableVisible) showDataTablePanel();

  // Particles with a declared radius render as spheres straight away — that IS
  // the mesh, not an analysis overlay. A radius-less point cloud stays as GL
  // points (the panel is still there, offering a constant), so an ordinary
  // point cloud does not silently turn into a ball pit.
  if (spheres().withRadius > 0) sphereState.enabled = true;
  if (sphereState.enabled) applySphereLayer();
  if (sphereVisible) renderSphereUI();

  // Line ELEMENTS with a declared section render as tubes straight away, for
  // the same reason: that geometry is the mesh. The gate is deliberately
  // narrower than the spheres' — `elementsWithSection`, not `withSection` — so
  // a boundary condition that merely shares a structural part's Properties id
  // cannot switch the whole rendering on. A sectionless line mesh (a 2D fluid
  // skin, an imported wireframe) stays as plain lines.
  if (beams().elementsWithSection > 0) beamState.enabled = true;
  if (beamState.enabled) applyBeamLayer();
  if (beamVisible) renderBeamUI();
  // Shell slabs and local axes rebuild against the new model like the beams.
  if (shellState.enabled) applyShellLayer();
  if (shellVisible) renderShellUI();
  if (axesState.enabled) applyAxesLayer();
  if (axesVisible) renderAxesUI();
  // clearScene() dropped the arrows; rebuild them against the new model so the
  // toggle survives a timeline step or an edit.
  if (normalsVisible) applyNormalsLayer();
  // clearScene() dropped the LOD surface too: a rebuilt model needs a fresh one.
  if (lodEnabled) requestLod();
  if (constraintLinksOn) applyConstraintLinks();
  // ...and the streamlines: the field they follow belongs to the frame that was
  // just replaced, so a drawn trace is re-traced against the new one.
  refreshStreamlineChoices();
  if (streamlineState.hasResult) requestStreamlines();
  if (plotProfile) applyPlotProfileLayer();
  // ...and the flow balance: its numbers belong to the frame just replaced.
  refreshFlowChoices();
  if (flowVisible && flowState.result) requestFlowBalance();
  // ...and the recovered flux, whose reactions belong to the frame just replaced.
  refreshRecoverChoices();
  if (recoverVisible && recoverState.report) requestRecoverFlux();

  // Always repaint so an in-place rebuild (e.g. applying an edit with the camera
  // preserved) shows immediately instead of waiting for the next interaction.
  // The selection overlays re-resolve FIRST: a predicate set follows a new
  // frame or edit through its seed (the "survives applicable edits" rule).
  refreshAndApplySelection();
  // View layers re-resolve second (same prune-and-report rule, then their
  // suppression/overlay state is rebuilt over the fresh base layers).
  refreshAndApplyViewLayers();
  // The Properties editor shows the LIVE sets; a property op re-posts the
  // model, so the panel's rows refresh with it.
  if (propertiesVisible) renderPropertiesUI();
  render();

  // The visibility/opacity snapshot only applies to the rebuild it was taken for.
  nextVisOverride = undefined;
  nextOpacityOverride = undefined;
  nextPaneHiddenOverride = undefined;

  // Volume view (roadmap item 71b): clearScene tore down the renderer object
  // but kept volumeState.mode, so a rebuild re-creates it instead of resetting
  // to Surface like before.
  if (volumeState.mode !== "off") {
    if (currentLattice()) setVolumeMode(volumeState.mode);
    else disposeVolume();
  }
  // Condition glyphs (roadmap item 100) belong to the case; a rebuild drops
  // their pane props, so re-draw them while the toggle is on.
  if (conditionGlyphsOn) applyConditionGlyphs();
  // A saved view waiting for its scene lands now; then whatever the scene
  // looks like becomes the baseline, so a rebuild (new frame, edit) that
  // merely re-created layers does not read as a user change worth saving.
  applyPendingView();
  rebaselineView();
  if (lightingState.light.mode !== "headlight") applyLightPlacement();
}

function allIn(nodeIds: ArrayLike<number>, set: Set<number>): boolean {
  for (let i = 0; i < nodeIds.length; i++) {
    if (!set.has(nodeIds[i])) return false;
  }
  return true;
}

// --- Outline presentation (view-only) ------------------------------------
// The last-built outline inputs are kept so the "Flat SubModelPart list"
// toggle can re-render the rows without rebuilding the scene. Visibility and
// opacity are build-time snapshots on the OutlineNodes, so a re-render re-reads
// them from the live layers first or every checkbox would revert.
let outlineView: OutlineViewSettings = { ...DEFAULT_OUTLINE_VIEW };
let outlineRoots: OutlineNode[] = [];
let outlineHandlers: Parameters<typeof renderOutline>[2] | undefined;
let outlineExportUI: OutlineExportUI | undefined;

function syncLiveOutlineState(nodes: OutlineNode[]): void {
  for (const n of nodes) {
    const live = n.layerId ? layers.get(n.layerId) : undefined;
    if (live) {
      n.visible = live.visible;
      n.opacity = live.opacity;
      n.paneHidden = live.paneHidden ? [...live.paneHidden] : undefined;
      n.paneCount = panes.length;
    }
    if (n.children) syncLiveOutlineState(n.children);
  }
}

// Rebuild rows only. Filtering never toggles the underlying actors or changes
// the full tree used by exports, selection and the flat outline option.
function installLayerTools(container: HTMLElement, refresh: () => void) {
  const bar = document.createElement("div");
  bar.className = "layer-filter";
  const search = document.createElement("input");
  search.type = "search";
  search.placeholder = "Filter layers…";
  search.setAttribute("aria-label", "Filter layers");
  const select = document.createElement("select");
  select.setAttribute("aria-label", "Entity type");
  select.add(new Option("All types", ""));
  for (const kind of Object.keys(shapes)) select.add(new Option(kind, kind));
  bar.append(search, select);
  container.before(bar);
  search.oninput = select.onchange = refresh;

  // Keep the snapshot local to this document. Only change the master visibility
  // of outline layers, leaving diagnostic actors and pane overrides intact.
  type Snapshot = Map<string, boolean>;
  let saved: Snapshot | undefined;
  let previous: Snapshot | undefined;
  let isolated: string | undefined;
  const actions = document.createElement("div");
  actions.className = "layer-actions";
  container.before(actions);
  function action(label: string, title: string, run: () => void) {
    const button = document.createElement("button");
    button.type = "button";
    button.textContent = label;
    button.title = title;
    button.onclick = run;
    actions.append(button);
    return button;
  }
  function snapshot() {
    const state: Snapshot = new Map();
    function visit(nodes: OutlineNode[]) {
      for (const n of nodes) {
        const layer = n.layerId && layers.get(n.layerId);
        if (layer && n.layerId) state.set(n.layerId, layer.visible);
        if (n.children) visit(n.children);
      }
    }
    visit(outlineRoots);
    return state;
  }
  function apply(state: Snapshot) {
    for (const [id, visible] of state) {
      if (layers.get(id)?.visible !== visible) setLayerVisible(id, visible, true);
    }
    refreshCutCaps();
    refresh();
    render();
  }
  function restore(state?: Snapshot) {
    isolated = previous = undefined;
    undo.hidden = true;
    if (state) apply(state);
  }
  action("Save visibility", "Remember visible layers for this session", () => {
    saved = snapshot();
    recall.disabled = false;
  });
  const recall = action("Recall", "Apply saved layer visibility", () => restore(saved));
  recall.disabled = true;
  const undo = action("Restore", "End isolation and restore visibility", () => restore(previous));
  undo.hidden = true;
  function isolate(id: string) {
    if (id === isolated) return restore(previous);
    const state = snapshot();
    if (!state.has(id)) return;
    previous ??= new Map(state);
    isolated = id;
    undo.hidden = false;
    for (const key of state.keys()) state.set(key, key === id);
    apply(state);
  }
  function reset() {
    isolated = previous = saved = undefined;
    undo.hidden = recall.disabled = true;
  }
  function filtered(roots: OutlineNode[]) {
    const query = search.value.trim().toLowerCase();
    if (!query && !select.value) return roots;
    function filter(nodes: OutlineNode[]): OutlineNode[] {
      const result: OutlineNode[] = [];
      for (const node of nodes) {
        const children = node.children && filter(node.children);
        const matches = !node.section && (!select.value || node.kind === select.value) &&
          (node.exportPath || node.label).toLowerCase().includes(query);
        if (matches || children?.length) result.push({ ...node, children });
      }
      return result;
    }
    return filter(roots);
  }
  return { filtered, isolate, reset };
}

const layerTools = installLayerTools(outlineEl, renderOutlineFromState);

function renderOutlineFromState(): void {
  if (!outlineHandlers) return;
  syncLiveOutlineState(outlineRoots);
  const roots = outlineView.flattenSubModelParts
    ? outlineRoots.map((r) =>
        r.label === "SubModelParts" && r.section && r.children
          ? { ...r, children: flattenPartNodes(r.children) }
          : r
      )
    : outlineRoots;
  const visible = layerTools.filtered(roots);
  renderOutline(outlineEl, visible, outlineHandlers, outlineExportUI);
  if (!visible.length && roots.length) outlineEl.textContent = "No matching layers";
}

function setOutlineView(next: OutlineViewSettings, persist: boolean): void {
  outlineView = next;
  document
    .querySelector('[data-action="flatParts"]')
    ?.classList.toggle("active", next.flattenSubModelParts);
  renderOutlineFromState();
  if (persist) saveViewLayers();
}

function buildPartLayer(
  part: SubModelPart,
  elementById: Map<number, Cell>,
  conditionById: Map<number, Cell>,
  geometryById: Map<number, Cell>,
  nextColor: () => [RGB, number],
  opts?: {
    /** Prefixes the layer id (`compare:` for peer parts) so the two meshes never share one. */
    idPrefix?: string;
    /**
     * A plain row: no `exportPath` (so no export/rename/organize/delete
     * buttons can address it) and no counts. Peer parts are a read-only
     * reference — toggled, framed and opacity-tuned, never edited.
     */
    plain?: boolean;
    /** Node table the cells resolve against (the peer's own for compare layers). */
    prep?: PreparedNodes;
  }
): OutlineNode {
  const cells: Cell[] = [];
  for (let i = 0; i < part.elementIds.length; i++) {
    const c = elementById.get(part.elementIds[i]);
    if (c) cells.push(c);
  }
  for (let i = 0; i < part.conditionIds.length; i++) {
    const c = conditionById.get(part.conditionIds[i]);
    if (c) cells.push(c);
  }
  for (let i = 0; i < part.geometryIds.length; i++) {
    const c = geometryById.get(part.geometryIds[i]);
    if (c) cells.push(c);
  }

  let induced = false;
  if (cells.length === 0 && part.nodeIds.length > 0) {
    const nodeSet = new Set<number>();
    for (let i = 0; i < part.nodeIds.length; i++) nodeSet.add(part.nodeIds[i]);
    for (const cell of elementById.values()) {
      if (allIn(cell.nodeIds, nodeSet)) {
        cells.push(cell);
      }
    }
    for (const cell of conditionById.values()) {
      if (allIn(cell.nodeIds, nodeSet)) {
        cells.push(cell);
      }
    }
    for (const cell of geometryById.values()) {
      if (allIn(cell.nodeIds, nodeSet)) {
        cells.push(cell);
      }
    }
    induced = cells.length > 0;
  }

  // A node-only part (no element/condition/geometry ids, and no cell fully
  // inside its node set) falls through to one point cell per node, so the part
  // is previewable as points rather than listed without a layer.
  let pointsOnly = false;
  if (cells.length === 0 && part.nodeIds.length > 0) {
    for (let i = 0; i < part.nodeIds.length; i++) {
      cells.push({ cellType: undefined, nodeIds: [part.nodeIds[i]] });
    }
    pointsOnly = true;
  }

  // Nodes of this part covered by no cell of this part render as points folded
  // into the part's own layer — so isolating the part (hiding the main mesh)
  // still shows them, even when they ARE used elsewhere in the model and the
  // global diagnostics layer stays hidden. Follows the layer's own visibility
  // and opacity automatically; no extra outline row. Mixed layers keep edges
  // on (needed for the real cells) and the base point size, so these dots read
  // smaller than the global isolated-nodes highlight — deliberate.
  if (!pointsOnly && part.nodeIds.length > 0 && cells.length > 0) {
    const isolatedInPart = findIsolatedNodeIdsInScope(part.nodeIds, cells);
    for (const nid of isolatedInPart) {
      cells.push({ cellType: undefined, nodeIds: [nid] });
    }
  }

  const [color, paletteIndex] = nextColor();
  const id = `${opts?.idPrefix ?? ""}smp:${part.path}`;
  // SubModelParts are lazy/hidden by default (kept toggled-on across in-place
  // op re-renders via the visibility snapshot).
  const visible = nextVisOverride?.get(id) ?? false;
  const opacity = nextOpacityOverride?.get(id) ?? 1;
  const created = addLayer(id, cells, color, visible, paletteIndex, undefined, opacity, pointsOnly, opts?.prep);
  if (created && pointsOnly) {
    // Point cells render at makeLayerProp's default pointSize 6, which reads
    // as dust on a real mesh — match the mid-nodes overlay size instead.
    // (Edge-off comes from the pinned flag above.)
    styleLayer(layers.get(id)!, { pointSize: 10 });
  }
  const explicitCount = part.elementIds.length + part.conditionIds.length + part.geometryIds.length;
  const total = explicitCount > 0 ? explicitCount : induced ? cells.length : part.nodeIds.length;

  const node: OutlineNode = {
    label: part.name,
    count: total,
    layerId: created ? id : undefined,
    visible,
    color,
    opacity,
    children: part.children.map((child) =>
      buildPartLayer(child, elementById, conditionById, geometryById, nextColor, opts)
    ),
  };
  node.summary = subModelPartCounts(part);
  node.kind = partKind(node.summary);
  if (!opts?.plain) {
    node.exportPath = part.path;
    node.counts = node.summary;
    attachMeasure(node.counts, part.path);
  }
  return node;
}

// addLayer now defers polydata construction for hidden layers.
function addLayer(
  id: string,
  cells: Cell[],
  color: RGB,
  visible: boolean,
  paletteIndex = -1,
  pickKind?: EntityKind,
  opacity = 1,
  edgesPinnedOff = false,
  prep: PreparedNodes | undefined = prepared
): boolean {
  if (!prep) return false;

  const layer: Layer = {
    id,
    props: [],
    color,
    paletteIndex,
    visible,
    built: false,
    pendingCells: cells,
    prep,
    pickKind,
    opacity,
    edgesPinnedOff: edgesPinnedOff || undefined,
  };
  // One actor+mapper per pane, over the one polydata built below.
  panes.forEach((_, i) => layer.props.push(makeLayerProp(layer, i)));

  if (visible) {
    if (!buildLayerGeometry(layer)) return false;
  }

  // A rebuilt layer keeps the panes it was scoped out of (only meaningful where
  // those panes still exist; a stale index is simply never asked about).
  const scoped = nextPaneHiddenOverride?.get(id);
  if (scoped) layer.paneHidden = [...scoped];
  applyLayerVisibility(layer);
  attachLayerToPanes(layer);
  layers.set(id, layer);
  return true;
}

/** This pane's prop for a layer, styled from the layer's shared properties. */
function makeLayerProp(layer: Layer, paneIndex: number): RProp {
  const prop = backend.createProp();
  const c = layer.color;
  prop.setStyle({
    color: c,
    // Global edge toggle (View ▾ → Edges, Display group): off so a transparent
    // mesh reads as surfaces rather than a wire cage. Point-only layers are
    // pinned off regardless — edges are meaningless on verts.
    edgeVisible: showEdges && !layer.edgesPinnedOff,
    edgeColor: [c[0] * 0.5, c[1] * 0.5, c[2] * 0.5],
    pointSize: 6,
    lineWidth: 1.5,
    opacity: layer.opacity,
    ...lightingStyle(),
  });
  prop.setVisible(false); // always start invisible; set by the caller
  // Only the homogeneous base blocks are pickable — see Layer.pickKind.
  prop.setPickable(layer.pickKind !== undefined);
  // The pane's clip plane is recorded now and applied once geometry is bound.
  const pane = panes[paneIndex];
  prop.setClipPlane(pane?.clip.active ? pane.clipPlane : undefined);
  if (layer.geometry) prop.setGeometry(layer.geometry);
  return prop;
}

function buildLayerGeometry(layer: Layer): boolean {
  const prep = layer.prep ?? prepared;
  if (layer.built || !prep || !layer.pendingCells) return layer.built;
  const built = buildDisplayGeometry(prep, layer.pendingCells, undefined, {
    wantPickMaps: layer.pickKind !== undefined,
    ...curvedOption(),
  });
  if (!built) return false;
  // The expensive part happens once; each pane only binds its own mapper to it.
  const geometry = backend.createGeometry(built.geometry);
  layer.geometry = geometry;
  layer.props.forEach((prop) => prop.setGeometry(geometry));
  layer.built = true;
  layer.pendingCells = undefined;
  layer.pointGlobalIds = built.pointGlobalIds;
  layer.cellEntityIds = built.cellEntityIds;
  return true;
}

// --- Interaction --------------------------------------------------------
function setLayerVisible(layerId: string, visible: boolean, batch = false): void {
  const layer = layers.get(layerId);
  if (!layer) return;
  if (visible && !layer.built) {
    buildLayerGeometry(layer);
  }
  layer.visible = visible;
  applyLayerVisibility(layer);
  if (batch) return;
  if (layerId.startsWith("smp:")) refreshCutCaps();
  render();
}

/**
 * Shows or hides a layer in ONE pane. The layer's master `visible` is left
 * alone, so ticking it off and on again keeps the pane scope, and a layer the
 * user never scoped is unaffected.
 */
function setLayerPaneVisible(layerId: string, paneIndex: number, visible: boolean): void {
  const layer = layers.get(layerId);
  if (!layer || paneIndex < 0 || paneIndex >= panes.length) return;
  layer.paneHidden = setPaneHidden(layer.paneHidden, paneIndex, !visible);
  applyLayerVisibility(layer);
  render();
}

/** Live-updates a layer's opacity from the outline row's popover slider. */
function setLayerOpacity(layerId: string, opacity: number): void {
  const layer = layers.get(layerId);
  if (!layer) return;
  layer.opacity = opacity;
  styleLayer(layer, { opacity });
  render();
}

function frameLayer(layerId: string): void {
  const layer = layers.get(layerId);
  if (!layer) return;
  stopFollow();
  // A peer row frames in the COMPARE pane, not the focused one: the layer
  // draws nowhere else, so framing it where the user is looking would show an
  // empty view and read as a broken button.
  const paneIndex = isCompareLayer(layerId) ? comparePaneIndex() : undefined;
  const view = paneIndex !== undefined ? panes[paneIndex].view : focusedView();
  const prop = paneIndex !== undefined ? layer.props[paneIndex] : focusedProp(layer);
  // Bounds are camera-free, so any pane's actor gives the same answer.
  const bounds = prop?.getBounds();
  if (bounds && bounds[0] <= bounds[1]) {
    view.resetCamera(bounds);
    render();
    if (showNodeIds) requestLabelUpdate();
  }
}

/** Frames the surroundings of one node: a tenth of the model to each side. */
function frameNode(nodeId: number): void {
  const at = model ? model.nodeIds.indexOf(nodeId) : -1;
  if (!model || at < 0) return;
  const lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity];
  for (let i = 0; i < model.nodeCount * 3; i++) {
    lo[i % 3] = Math.min(lo[i % 3], model.coords[i]);
    hi[i % 3] = Math.max(hi[i % 3], model.coords[i]);
  }
  const reach = 0.1 * Math.hypot(hi[0] - lo[0], hi[1] - lo[1], hi[2] - lo[2]);
  stopFollow();
  focusedView().resetCamera([0, 1, 2].flatMap((k) => [model!.coords[3 * at + k] - reach, model!.coords[3 * at + k] + reach]) as [number, number, number, number, number, number]);
  render();
  if (showNodeIds) requestLabelUpdate();
}

function resetCamera(): void {
  stopFollow();
  if (displayAxis === "z") snapCamera(focusedView(), [0, 0, 1], () => {});
  focusedView().resetCamera();
  render();
  if (showNodeIds) requestLabelUpdate();
}

// --- Parallel projection --------------------------------------------------
function toggleParallelProjection(): void {
  parallelProjection = !parallelProjection;
  focusedView().getActiveCamera().setParallelProjection(parallelProjection);
  // The dock's projection button: mode-on treatment + a flipping label
  // (Persp ⇄ Ortho, the reference idiom — the label names the CURRENT mode).
  const btn = document.getElementById("nav-ortho");
  if (btn) {
    btn.classList.toggle("active", parallelProjection);
    btn.textContent = parallelProjection ? "Ortho" : "Persp";
  }
  render();
}

// --- Lighting --------------------------------------------------------------
// Applied globally: every current prop immediately, plus every future one
// (makeLayerProp/registerPaneOverlay/registerGlobalOverlay apply lightingStyle
// on creation) so a mid-session change doesn't only affect what's on screen
// right now. The cut cap is deliberately exempt — it hard-codes its own ambient/diffuse for a
// soft-shaded section vs. flat edges (see buildCutCap), which a global
// specular/ambient/diffuse override would silently undo.
function lightingStyle(): PropStyle {
  return {
    specular: lightingState.specular,
    ambient: lightingState.ambient,
    diffuse: lightingState.diffuse,
    backfaceCulling: lightingState.cullBackFace,
    smoothShading: lightingState.smoothShading,
    smoothAngle: lightingState.smoothAngle,
  };
}

// The light is per renderer, not per prop, so it is placed against the visible
// bounds of the focused pane and re-placed after a model change.
function applyLightPlacement(): void {
  if (!backend.caps.lightModes) return;
  for (const pane of panes) {
    const b = pane.view.computeVisiblePropBounds();
    pane.view.setLight(lightPlacement(lightingState.light, b));
  }
}

function applyLightingToAllLayers(): void {
  applyLightPlacement();
  for (const layer of layers.values()) {
    styleLayer(layer, lightingStyle());
  }
  for (const pane of panes) {
    for (const [id, prop] of pane.overlays) {
      if (CUT_CAP_LAYER_IDS.includes(id)) continue;
      prop.setStyle(lightingStyle());
    }
  }
  render();
}

function toggleLightingPanel(): void {
  if (lightingVisible) hideLightingPanel();
  else showLightingPanel();
}

function showLightingPanel(): void {
  lightingVisible = true;
  scheduleViewSave();
  lightingPanelEl.style.display = "";
  renderLightingUI();
}

function hideLightingPanel(): void {
  lightingVisible = false;
  scheduleViewSave();
  lightingPanelEl.style.display = "none";
}

function renderLightingUI(): void {
  renderLightingPanel(lightingPanelEl, lightingState, {
    onClose: () => hideLightingPanel(),
    onChange: (next) => {
      lightingState = next;
      applyLightingToAllLayers();
      renderLightingUI();
    },
    onLightAngle: (light) => {
      lightingState = { ...lightingState, light };
      applyLightPlacement();
      render();
    },
    onReset: () => {
      lightingState = { ...DEFAULT_LIGHTING_STATE, light: { ...DEFAULT_LIGHTING_STATE.light } };
      applyLightingToAllLayers();
      renderLightingUI();
    },
  }, {
    displayFilters: backend.caps.displayFilters,
    lightModes: backend.caps.lightModes,
    curvedLevel,
    onCurvedLevel: (l) => setCurvedLevel(l),
  });
}

// --- Camera bookmarks --------------------------------------------------------
function captureCameraOf(view: RView): CameraState {
  const camera = view.getActiveCamera();
  return {
    position: [...camera.getPosition()] as CameraState["position"],
    focalPoint: [...camera.getFocalPoint()] as CameraState["focalPoint"],
    viewUp: [...camera.getViewUp()] as CameraState["viewUp"],
    parallelScale: camera.getParallelScale(),
  };
}

function setCameraOf(view: RView, state: CameraState): void {
  stopFollow();
  const camera = view.getActiveCamera();
  camera.setPosition(state.position[0], state.position[1], state.position[2]);
  camera.setFocalPoint(state.focalPoint[0], state.focalPoint[1], state.focalPoint[2]);
  camera.setViewUp(state.viewUp[0], state.viewUp[1], state.viewUp[2]);
  camera.setParallelScale(state.parallelScale);
  view.resetCameraClippingRange();
}

function captureCameraState(): CameraState {
  // A bookmark is a viewpoint, not a layout: it captures and restores the
  // FOCUSED pane's camera and says nothing about how many panes there are.
  return captureCameraOf(focusedView());
}

function applyCameraState(state: CameraState): void {
  setCameraOf(focusedView(), state);
  render();
  if (showNodeIds) requestLabelUpdate();
}

function toggleBookmarksPanel(): void {
  if (bookmarksVisible) hideBookmarksPanel();
  else showBookmarksPanel();
}

function showBookmarksPanel(): void {
  bookmarksVisible = true;
  scheduleViewSave();
  bookmarksPanelEl.style.display = "";
  renderBookmarksUI();
}

function hideBookmarksPanel(): void {
  bookmarksVisible = false;
  scheduleViewSave();
  bookmarksPanelEl.style.display = "none";
}

function renderBookmarksUI(): void {
  const state: BookmarksPanelState = { bookmarks, current: captureCameraState() };
  renderBookmarksPanel(bookmarksPanelEl, state, {
    onClose: () => hideBookmarksPanel(),
    onSave: (name) => {
      const captured = captureCameraState();
      bookmarks = [...bookmarks.filter((b) => b.name !== name), { name, state: captured }];
      scheduleViewSave();
      renderBookmarksUI();
    },
    onRestore: (name) => {
      const bm = bookmarks.find((b) => b.name === name);
      if (bm) applyCameraState(bm.state);
    },
    onDelete: (name) => {
      bookmarks = bookmarks.filter((b) => b.name !== name);
      scheduleViewSave();
      renderBookmarksUI();
    },
    onApplyJson: (parsed) => {
      applyCameraState(parsed);
      renderBookmarksUI();
    },
  });
}

// --- Standard views (keyboard shortcuts 1–6, i) ---------------------------
// Reuses the orientation cube's own snap logic (viewUp flip near-vertical) so
// clicking a cube face and pressing a shortcut land on identical views.
document.addEventListener("keydown", (e) => {
  // Never hijack typing in an input/textarea/select or a modified keystroke.
  const tag = (e.target as HTMLElement | null)?.tagName;
  if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT") return;
  if (e.ctrlKey || e.metaKey || e.altKey) return;
  if (e.key === "/") {
    // The command line's own focus key (CAD-Preview's convention).
    e.preventDefault();
    commandLine?.focus();
    return;
  }
  const normal = STANDARD_VIEWS[e.key]?.[0];
  if (!normal || !model) return;
  e.preventDefault();
  stopFollow();
  snapCamera(focusedView(), normal, render);
});

function applyTheme(name: string): void {
  currentTheme = name;

  const bg = getThemeBackground(name) ?? readThemeBackground();
  eachPane((p) => p.view.setBackground(bg[0], bg[1], bg[2]));

  const palette = getThemePalette(name);
  for (const [id, layer] of layers) {
    if (id === QUALITY_HIGHLIGHT_ID || id === FIND_HIGHLIGHT_ID) continue;
    if (layer.paletteIndex < 0) continue;
    const color = palette[layer.paletteIndex % palette.length];
    layer.color = color;
    styleLayer(layer, { color, edgeColor: [color[0] * 0.5, color[1] * 0.5, color[2] * 0.5] });
    const swatch = document.querySelector<HTMLElement>(
      `.outline-swatch[data-layer-id="${CSS.escape(id)}"]`
    );
    if (swatch) {
      swatch.style[swatch.classList.contains("entity-shape") ? "color" : "background"] =
        `rgb(${Math.round(color[0] * 255)},${Math.round(color[1] * 255)},${Math.round(color[2] * 255)})`;
    }
  }

  eachPane((p) => {
    p.grid.updateTheme(name);
    p.scalarBar.updateTheme(name);
  });
  orientationCube.updateTheme(name);
  navControls.updateTheme(name);
  render();
}

function setPanMode(on: boolean): void {
  panMode = on;
  const btn = document.querySelector('#toolbar button[data-action="pan"]');
  btn?.classList.toggle("active", on);
  backend.setInteractionMode(on ? "pan" : "rotate");
}

function setWireframe(on: boolean): void {
  wireframe = on;
  for (const [id, layer] of layers) {
    // Keep highlights solid; wireframe on the fan triangulation looks wrong.
    // (The cut cap is a per-pane overlay, so it is not in `layers` at all.)
    if (id === FIND_HIGHLIGHT_ID || id.startsWith(SEL_LAYER_PREFIX)) continue;
    styleLayer(layer, { representation: on ? 1 : 2 });
  }
  // A pane showing a field overlay stays dimmed regardless of the global mode.
  panes.forEach((pane, i) => {
    if (!pane.dimmed) return;
    for (const [id, layer] of layers) {
      if (isOverlayLayer(id)) continue;
      layer.props[i]?.setStyle({ representation: 1 });
    }
  });
  // Sync the dock's Display segments (selected-1-of-N).
  document.getElementById("nav-display-shaded")?.classList.toggle("active", !on);
  document.getElementById("nav-display-wire")?.classList.toggle("active", on);
  render();
}

/**
 * Global mesh edge-lines toggle. Off so a transparent mesh reads as surfaces
 * rather than a wire cage (faces + edges share one vtkProperty alpha, so
 * edges cannot fade independently — they are either drawn or not).
 * Point-only layers stay off regardless via `Layer.edgesPinnedOff`; field /
 * mesh-size / cut-cap overlays manage their own flags and are untouched.
 */
function setShowEdges(on: boolean): void {
  showEdges = on;
  for (const layer of layers.values()) {
    if (layer.edgesPinnedOff) continue;
    styleLayer(layer, { edgeVisible: on });
  }
  document
    .querySelectorAll('[data-action="edges"]')
    .forEach((el) => el.classList.toggle("active", on));
  document.getElementById("nav-display-edges")?.classList.toggle("active", on);
  render();
}

// --- Cut plane ----------------------------------------------------------
//
// Per pane: the plane, its state and the cap all belong to Pane, and the DOM
// controls below are a VIEW of the focused pane's state (syncClipUI pushes it
// back into them when the focus moves). Clipping planes live on the mapper,
// which is why every layer carries a prop (actor + mapper) per pane.

// May be absent from a provider's HTML — never assume (a missing element here
// once killed the whole webview at module scope).
const cutPanel = document.getElementById("cut-panel") as HTMLElement | null;
const cutSlider = document.getElementById("cut-slider") as HTMLInputElement | null;
const cutPositionEl = document.getElementById("cut-position") as HTMLElement | null;
const cutFreeInputsEl = document.getElementById("cut-free-inputs") as HTMLElement | null;
const cutNormalXEl = document.getElementById("cut-normal-x") as HTMLInputElement | null;
const cutNormalYEl = document.getElementById("cut-normal-y") as HTMLInputElement | null;
const cutNormalZEl = document.getElementById("cut-normal-z") as HTMLInputElement | null;

/** The 8 corners of an axis-aligned bounding box, for projecting onto an oblique normal. */
function bboxCorners(b: {
  min: [number, number, number];
  max: [number, number, number];
}): [number, number, number][] {
  const { min, max } = b;
  return [
    [min[0], min[1], min[2]],
    [max[0], min[1], min[2]],
    [min[0], max[1], min[2]],
    [min[0], min[1], max[2]],
    [max[0], max[1], min[2]],
    [max[0], min[1], max[2]],
    [min[0], max[1], max[2]],
    [max[0], max[1], max[2]],
  ];
}

/**
 * Recomputes one pane's clip plane from its own state.
 *
 * The readout is a view of the FOCUSED pane, so it is only written when this
 * pane is the focused one — otherwise seeding four panes would leave the label
 * describing whichever was updated last.
 */
function updateClipPlane(pane: Pane): void {
  // The slider spans the model THIS pane draws (the peer for the compare
  // pane), so the same t means the same relative position on either mesh.
  const b = scopeModel(pane)?.bounds;
  if (!b) return;
  const showReadout = pane === focusedPane();
  const plane = planeFromClip(pane.clip, b);
  pane.clipPlane.setNormal(plane.normal);
  pane.clipPlane.setOrigin(plane.origin);
  if (cutPositionEl && showReadout) {
    if (pane.clip.axis === "free") {
      const dist = plane.origin[0] * plane.normal[0] + plane.origin[1] * plane.normal[1] + plane.origin[2] * plane.normal[2];
      const n = plane.normal.map((v) => v.toFixed(2)).join(", ");
      cutPositionEl.textContent = `n=(${n})  d=${dist.toPrecision(4)}`;
    } else {
      cutPositionEl.textContent = `${"XYZ"[pane.clip.axis]} = ${plane.origin[pane.clip.axis].toPrecision(4)}`;
    }
    cutPositionEl.title = cutPositionEl.textContent; // the dock cell ellipsizes it
  }
  syncClipWidget(pane);
}

// --- Clip handle (roadmap item 22 C) -------------------------------------------
// A draggable 3D plane that is a VIEW of `pane.clip`: a drag is mapped back to
// the clip state by widgetMath.clipFromPlane (an axis preset when it lands
// square, Free otherwise) and everything else — slider, readout, cap — follows
// through the same writers the slider uses. Only where caps.widgets.
const clipWidgets = new Map<Pane, { widget: RPlaneWidget; last?: { origin: Vec3; normal: Vec3 }; dragging: boolean }>();

function coplanar(a: { origin: Vec3; normal: Vec3 }, b: { origin: Vec3; normal: Vec3 }, tol: number): boolean {
  const dot = a.normal[0] * b.normal[0] + a.normal[1] * b.normal[1] + a.normal[2] * b.normal[2];
  if (Math.abs(dot) < 0.9995) return false;
  const d = [b.origin[0] - a.origin[0], b.origin[1] - a.origin[1], b.origin[2] - a.origin[2]];
  return Math.abs(d[0] * a.normal[0] + d[1] * a.normal[1] + d[2] * a.normal[2]) <= tol;
}

function syncClipWidget(pane: Pane): void {
  if (!backend.caps.widgets) return;
  for (const p of [...clipWidgets.keys()]) if (!panes.includes(p)) clipWidgets.delete(p);
  const b = scopeModel(pane)?.bounds;
  let entry = clipWidgets.get(pane);
  if (!pane.clip.active || !b) {
    entry?.widget.setVisible(false);
    return;
  }
  if (!entry) {
    const created: { widget: RPlaneWidget; last?: { origin: Vec3; normal: Vec3 }; dragging: boolean } = {
      widget: undefined as unknown as RPlaneWidget,
      dragging: false,
    };
    created.widget = pane.view.createPlaneWidget(
      (origin, normal) => {
        const box = scopeModel(pane)?.bounds;
        if (!box) return;
        created.last = { origin, normal };
        Object.assign(pane.clip, clipFromPlane({ origin, normal }, box, pane.clip));
        if (pane === focusedPane()) syncClipUI();
        else updateClipPlane(pane);
        scheduleCutCapRebuild(pane);
        render();
      },
      (active) => {
        created.dragging = active;
        const h = window as unknown as { __HARNESS__?: unknown; __widgetInteractions?: number };
        if (h.__HARNESS__ === true && active) h.__widgetInteractions = (h.__widgetInteractions ?? 0) + 1;
      }
    );
    clipWidgets.set(pane, created);
    entry = created;
  }
  const diag = Math.hypot(b.max[0] - b.min[0], b.max[1] - b.min[1], b.max[2] - b.min[2]) || 1;
  entry.widget.setBounds([b.min[0], b.max[0], b.min[1], b.max[1], b.min[2], b.max[2]]);
  const want = { origin: pane.clipPlane.getOrigin() as Vec3, normal: pane.clipPlane.getNormal() as Vec3 };
  // Do not fight the drag, and do not move a handle the user left on an
  // equivalent plane (the canonical origin differs from where they dropped it).
  if (!entry.dragging && !(entry.last && coplanar(entry.last, want, diag * 1e-4))) {
    entry.widget.setPlane(want.origin, want.normal);
    entry.last = undefined;
  }
  entry.widget.setVisible(true);
}

// Shift+drag moves the clip plane along its own normal (roadmap item 71a):
// looking straight down the normal the 3D handle cannot move along it, so a
// vertical drag with Shift held adjusts `clip.t` directly. Capture phase + stop
// propagation keeps the camera orbit from also running.
let clipNormalDrag: { pointerId: number; startY: number; startT: number } | undefined;
renderRoot.addEventListener(
  "pointerdown",
  (e) => {
    if (!e.shiftKey || e.button !== 0 || clipNormalDrag) return;
    const pane = focusedPane();
    if (!pane?.clip.active) return;
    clipNormalDrag = { pointerId: e.pointerId, startY: e.clientY, startT: pane.clip.t };
    e.stopPropagation();
    e.preventDefault();
  },
  { capture: true }
);
renderRoot.addEventListener(
  "pointermove",
  (e) => {
    if (!clipNormalDrag || e.pointerId !== clipNormalDrag.pointerId) return;
    const pane = focusedPane();
    const dt = (clipNormalDrag.startY - e.clientY) * 0.003;
    pane.clip.t = Math.min(1, Math.max(0, clipNormalDrag.startT + dt));
    updateClipPlane(pane);
    scheduleCutCapRebuild(pane);
    render();
    e.stopPropagation();
  },
  { capture: true }
);
const endClipNormalDrag = (e: PointerEvent): void => {
  if (!clipNormalDrag || e.pointerId !== clipNormalDrag.pointerId) return;
  clipNormalDrag = undefined;
  const pane = focusedPane();
  syncClipUI();
  scheduleViewSave();
  e.stopPropagation();
};
renderRoot.addEventListener("pointerup", endClipNormalDrag, { capture: true });
renderRoot.addEventListener("pointercancel", endClipNormalDrag, { capture: true });

// Chromium checks only: the screenshot harness (it sets the
// window.__HARNESS__ marker) can ask where the clip handle is on screen.
if ((window as unknown as { __HARNESS__?: unknown }).__HARNESS__ === true) {
  (window as unknown as Record<string, unknown>).__clipHandleProbe = (frac = 0.3):
    | { x: number; y: number; t: number; active: boolean; plane: { x: number; y: number } }
    | undefined => {
    const pane = focusedPane();
    const o = pane.clipPlane.getOrigin();
    const n = pane.clipPlane.getNormal();
    const r = renderRoot.getBoundingClientRect();
    const [x, y] = backend.worldToDisplay(pane.view, o[0], o[1], o[2]);
    // A point on the plane away from the origin handle: where a drag moves the plane.
    const b = scopeModel(pane)?.bounds;
    const span = b ? Math.max(b.max[0] - b.min[0], b.max[1] - b.min[1], b.max[2] - b.min[2]) : 1;
    const helper: [number, number, number] = Math.abs(n[0]) < 0.9 ? [1, 0, 0] : [0, 1, 0];
    const u = [n[1] * helper[2] - n[2] * helper[1], n[2] * helper[0] - n[0] * helper[2], n[0] * helper[1] - n[1] * helper[0]];
    const ul = Math.hypot(u[0], u[1], u[2]) || 1;
    const k = (frac * span) / ul;
    const [px, py] = backend.worldToDisplay(pane.view, o[0] + u[0] * k, o[1] + u[1] * k, o[2] + u[2] * k);
    return { x: r.left + x, y: r.top + y, t: pane.clip.t, active: pane.clip.active, plane: { x: r.left + px, y: r.top + py } };
  };
}

/** Points one pane's props at (or away from) that pane's clipping plane. */
function applyClipToPane(pane: Pane): void {
  const i = panes.indexOf(pane);
  if (i < 0) return;
  const plane = pane.clip.active ? pane.clipPlane : undefined;
  for (const layer of layers.values()) layer.props[i]?.setClipPlane(plane);
  for (const [id, prop] of pane.overlays) {
    // The cap sits exactly ON the plane; clipping its mapper would erase it.
    if (CUT_CAP_LAYER_IDS.includes(id)) continue;
    prop.setClipPlane(plane);
  }
}

// --- Cut cap: true cross-section of the volume elements ------------------
//
// The rendered polydata is only the outer boundary skin (meshBuilder keeps
// faces owned by exactly one cell), so GPU clipping alone leaves a hollow
// shell. The cap is computed from the original volume cells instead —
// one convex polygon per sectioned element (src/parser/planeCut.ts) — and
// rendered as two actors: the filled section and its element edges.

/**
 * The SubModelParts the pane is drawing right now (their `smp:` layers are shown), or `[]` when
 * none is, meaning "the whole model". Clip cuts what is on view, so hiding a part keeps it out of
 * the section; with no part shown the section keeps covering the model as before. The compare
 * pane's peer layers carry a `compare:` prefix and are not considered.
 */
function visibleCutParts(pane: Pane): string[] {
  const i = panes.indexOf(pane);
  if (i < 0 || isComparePane(pane)) return [];
  const paths: string[] = [];
  for (const [id, layer] of layers) {
    if (id.startsWith("smp:") && layerShouldDraw(layer, i)) paths.push(id.slice("smp:".length));
  }
  return paths;
}

let cutScopeCache: { source: MdpaModel; key: string; scope: MdpaModel } | undefined;
/** The model the section is computed over: the visible parts' cells, else everything (memoized per parts set). */
function cutScope(pane: Pane): MdpaModel | undefined {
  const whole = scopeModel(pane);
  if (!whole) return undefined;
  const parts = visibleCutParts(pane);
  if (parts.length === 0) return whole;
  const key = [...parts].sort().join("\u0000");
  if (cutScopeCache && cutScopeCache.source === whole && cutScopeCache.key === key) return cutScopeCache.scope;
  const scope = extractSubModelParts(whole, parts);
  if (!scope) return whole;
  cutScopeCache = { source: whole, key, scope };
  return scope;
}

/** Re-cuts every pane whose Clip is on - a part was shown or hidden. */
function refreshCutCaps(): void {
  for (const pane of panes) if (pane.clip.active) scheduleCutCapRebuild(pane);
}

function buildCutCap(pane: Pane): void {
  for (const id of CUT_CAP_LAYER_IDS) removePaneOverlay(pane, id);
  const scope = cutScope(pane);
  if (!pane.clip.active || !scope) return;

  // Computed over the pane's volume cells, not the rendered layers, so the
  // section shows even while the volume blocks themselves are hidden
  // (the default — only the boundary skin is visible).
  const cut = computePlaneCut(scope, pane.clipPlane.getOrigin(), pane.clipPlane.getNormal());
  if (cut.polyCount === 0) return;

  // Filled section. Colored by the active contour field when one is shown so
  // Clip and Field combine; otherwise neutral gray.
  const info = selectedFieldInfo(pane);
  const scalars =
    fieldVisible && pane.field.modes.has("contour") && info
      ? cutCapScalars(cut, info, currentComponent(pane), info ? paneDisplayScale(pane, info) : 1)
      : undefined;
  const cap = backend.createProp();
  // Polygon offset ensures the cap always renders in front of coplanar mesh
  // faces (e.g. element-block boundaries exactly on the cut plane).
  cap.setCoincidentOffset({ polygon: [-2, -2] });
  cap.setGeometry(backend.createGeometry(cutCapGeometry(cut, scalars)));
  if (scalars && info) {
    cap.setColoring(fieldColoringFor(info, currentScalarStyle(pane, info)));
  } else {
    cap.setColoring({ kind: "none" });
    cap.setStyle({ color: CUT_CAP_COLOR });
  }
  cap.setStyle({ edgeVisible: false, ambient: 0.3, diffuse: 0.7 });
  registerPaneOverlay(pane, CUT_CAP_ID, cap);

  // Element intersection edges, drawn just above the filled section.
  const edges = backend.createProp();
  edges.setCoincidentOffset({ line: [-4, -4] });
  edges.setGeometry(backend.createGeometry(cutCapEdgeGeometry(cut)));
  edges.setColoring({ kind: "none" });
  edges.setStyle({ color: CUT_CAP_EDGE_COLOR, lineWidth: 1, ambient: 1, diffuse: 0 });
  registerPaneOverlay(pane, CUT_CAP_EDGE_ID, edges);
}

function setCut(on: boolean): void {
  const pane = focusedPane();
  pane.clip.active = on;
  syncClipToggleUI(pane);
  if (on) updateClipPlane(pane);
  else syncClipWidget(pane);
  applyClipToPane(pane);
  buildCutCap(pane);
  if (beamState.enabled) {
    applyBeamLayer(); // impostor <-> tessellated, see beamsUseImpostors
    renderBeamUI(); // the Detail control follows
  }
  render();
}

/** The Off/On toggle + Flip button, as a view of one pane's clip state. */
function syncClipToggleUI(pane: Pane): void {
  const toggle = document.getElementById("cut-toggle");
  if (toggle) {
    // The dock's Clip group stays visible either way (like the reference);
    // its Off/On toggle carries the state with the mode-on treatment.
    toggle.textContent = pane.clip.active ? "On" : "Off";
    toggle.classList.toggle("active", pane.clip.active);
  }
  document.getElementById("cut-flip")?.classList.toggle("active", pane.clip.flipped);
  // A slice needs a plane: the export is only offered while Clip is on.
  const exportBtn = document.getElementById("cut-export") as HTMLButtonElement | null;
  if (exportBtn) exportBtn.disabled = !pane.clip.active;
}

/**
 * Pushes the focused pane's clip state into the DOM controls.
 *
 * The controls are a view; `Pane.clip` is the storage. Called whenever the
 * focus moves between panes, so the slider, the axis radios and the Off/On
 * toggle describe the pane they will actually act on.
 */
function syncClipUI(): void {
  const pane = focusedPane();
  if (cutSlider) cutSlider.value = String(pane.clip.t * 100);
  const axisValue = pane.clip.axis === "free" ? "free" : String(pane.clip.axis);
  document.querySelectorAll('input[name="cut-axis"]').forEach((radio) => {
    const el = radio as HTMLInputElement;
    el.checked = el.value === axisValue;
  });
  cutFreeInputsEl?.classList.toggle("hidden", pane.clip.axis !== "free");
  [cutNormalXEl, cutNormalYEl, cutNormalZEl].forEach((input, axis) => {
    if (input) input.value = String(pane.clip.freeNormal[axis]);
  });
  syncClipToggleUI(pane);
  updateClipPlane(pane); // refreshes the position readout for this pane
}

// While scrubbing, the GPU clip updates every tick for free; the cap rebuild
// walks all volume cells, so it is debounced to animation frames.
let cutFrame: number | undefined;
function scheduleCutCapRebuild(pane: Pane): void {
  if (cutFrame !== undefined) return;
  cutFrame = requestAnimationFrame(() => {
    cutFrame = undefined;
    buildCutCap(pane);
    render();
  });
}

cutSlider?.addEventListener("input", () => {
  const pane = focusedPane();
  pane.clip.t = Number(cutSlider.value) / 100;
  updateClipPlane(pane);
  render();
  scheduleCutCapRebuild(pane);
});

document.querySelectorAll('input[name="cut-axis"]').forEach((radio) => {
  radio.addEventListener("change", () => {
    const pane = focusedPane();
    const value = (radio as HTMLInputElement).value;
    pane.clip.axis = value === "free" ? "free" : (Number(value) as ClipAxis);
    cutFreeInputsEl?.classList.toggle("hidden", pane.clip.axis !== "free");
    updateClipPlane(pane);
    buildCutCap(pane);
    render();
  });
});

// Export the focused pane's clip plane as a slice: the cross-section as a mesh
// file, cut from the mesh's OWN cells (not the rendered skin), with every face
// tagged by the cell it came from.
document.getElementById("cut-export")?.addEventListener("click", function () {
  const pane = focusedPane();
  if (!model || !pane.clip.active) return;
  vscode.postMessage({
    type: "menuExportDerived",
    derive: {
      kind: "slice",
      origin: Array.from(pane.clipPlane.getOrigin()),
      normal: Array.from(pane.clipPlane.getNormal()),
      // The parts on view, like the section drawn in the pane; omitted = the whole mesh.
      ...(visibleCutParts(pane).length > 0 ? { parts: visibleCutParts(pane) } : {}),
    },
  });
});

document.getElementById("cut-flip")?.addEventListener("click", function () {
  const pane = focusedPane();
  pane.clip.flipped = !pane.clip.flipped;
  this.classList.toggle("active", pane.clip.flipped);
  updateClipPlane(pane);
  buildCutCap(pane);
  render();
});

[cutNormalXEl, cutNormalYEl, cutNormalZEl].forEach((input, axis) => {
  input?.addEventListener("input", () => {
    const pane = focusedPane();
    const v = Number(input.value);
    pane.clip.freeNormal = [...pane.clip.freeNormal] as [number, number, number];
    pane.clip.freeNormal[axis] = Number.isFinite(v) ? v : 0;
    if (pane.clip.axis === "free") {
      updateClipPlane(pane);
      scheduleCutCapRebuild(pane);
      render();
    }
  });
});

// --- Nav dock: Clip / Display / Appearance ---------------------------------
// CAD-Preview's one-row dock hosts these after the navigation icons. Clip is
// the provider-rendered #cut-panel's controls, adopted node by node into the
// dock (toggle, axis segments, slider, readout) and the ⋯ popover (Flip, the
// Free-normal inputs) — the ids and every listener above survive the move.
// Display maps the global wireframe state onto Shaded/Wire selected-1-of-N
// segments; Appearance adopts the scene-theme picker from the menubar plus a
// global model-opacity slider, the Persp/Ortho flip sits in the dock itself.
if (cutPanel) {
  const adopt = (slot: NavSlot, id: string): void => {
    const el = cutPanel.querySelector<HTMLElement>(`#${id}`);
    if (el) navControls.addDockItem(slot, el);
  };
  for (const id of ["cut-toggle", "cut-axes", "cut-slider", "cut-position"]) adopt("clip", id);
  for (const id of ["cut-flip", "cut-export", "cut-free-inputs"]) adopt("moreClip", id);
}
document.getElementById("cut-toggle")?.addEventListener("click", () =>
  setCut(!focusedPane().clip.active)
);

/** Live opacity for every base mesh layer (blocks + SubModelParts); overlays
    and highlights keep their own values. Round-trips with the outline rows'
    per-layer opacity popovers via the same setLayerOpacity. */
function setGlobalOpacity(v: number): void {
  for (const id of layers.keys()) {
    if (id.startsWith("block:") || id.startsWith("smp:")) setLayerOpacity(id, v);
  }
}

{
  const themeSel = document.getElementById("theme-select");
  if (themeSel) navControls.addDockItem("moreAppearance", themeSel); // reparent from the menubar
  const opacityRow = document.createElement("label");
  opacityRow.className = "nav-opacity-row";
  const opacityCaption = document.createElement("span");
  opacityCaption.textContent = t("Opacity");
  const opacity = document.createElement("input");
  opacity.type = "range";
  opacity.min = "0";
  opacity.max = "100";
  opacity.value = "100";
  opacity.id = "nav-opacity";
  opacity.title = t("Model opacity (all mesh layers)");
  opacity.addEventListener("input", () => setGlobalOpacity(Number(opacity.value) / 100));
  opacityRow.appendChild(opacityCaption);
  opacityRow.appendChild(opacity);
  navControls.addDockItem("moreAppearance", opacityRow);

  const ortho = document.createElement("button");
  ortho.type = "button";
  ortho.id = "nav-ortho";
  ortho.className = "nav-pill";
  ortho.title = t("Toggle orthographic (parallel) vs. perspective projection");
  ortho.textContent = t("Persp");
  ortho.addEventListener("click", () => toggleParallelProjection());
  navControls.addDockItem("projection", ortho);
}

{
  const seg = (id: string, label: string, title: string, on: () => void): HTMLButtonElement => {
    const b = document.createElement("button");
    b.type = "button";
    b.id = id;
    b.className = "ui-seg nav-step-btn";
    b.title = title;
    b.textContent = label;
    b.addEventListener("click", on);
    return b;
  };
  const shaded = seg("nav-display-shaded", "Shaded", "Shaded surfaces", () => setWireframe(false));
  shaded.classList.add("active");
  navControls.addDockItem("display", shaded);
  navControls.addDockItem("display", seg("nav-display-wire", "Wire", "Wireframe", () => setWireframe(true)));
  // Independent toggle (mode-on treatment, on by default): hides the darkened
  // cell edges so a transparent mesh reads as surfaces, not a wire cage. Not a
  // display MODE, so it sits in the ⋯ popover rather than in the segmented track.
  const edges = document.createElement("button");
  edges.type = "button";
  edges.id = "nav-display-edges";
  edges.className = "nav-pill active";
  edges.title = t("Toggle mesh edge lines");
  edges.textContent = t("Edges");
  edges.addEventListener("click", () => setShowEdges(!showEdges));
  navControls.addDockItem("moreView", edges);
}

// --- Node id labels -----------------------------------------------------
let labelFrame: number | undefined;
function requestLabelUpdate(): void {
  if (labelFrame !== undefined) return;
  labelFrame = requestAnimationFrame(() => {
    labelFrame = undefined;
    updateNodeLabels();
  });
}

function setNodeIds(on: boolean): void {
  showNodeIds = on;
  resetLabelPassStats();
  if (!on) pinnedLabel = undefined;
  const btn = document.querySelector('[data-action="nodeIds"]');
  btn?.classList.toggle("active", on && labelTarget === "node");
  syncLabelBar();
  labelsEl.textContent = "";
  labelPool.length = 0;
  gpuLabelKey = "";
  gpuProbeRequested = false;
  if (!on) eachPane((p) => p.view.depthSnapshot?.(false));
  if (on && backend.caps.gpuLabels) {
    // Projection, declutter and (1x1 and split alike) occlusion culling run on
    // typed arrays against each pane's own matrix, so neither the node-count
    // cap nor the single-pane restriction applies.
    messageEl.textContent = "";
    if (!model) return;
    stopLabelLoop();
    startLabelLoop();
    return;
  }
  if (on && paneLayout !== "1x1") {
    // Labels are projected through ONE camera into one overlay div, so in a
    // split they would land over the wrong panes. Refuse and say so, the way
    // the node-count limit below already does, rather than draw them wrong.
    messageEl.textContent = t("Node IDs are shown in the single-pane layout only.");
    return;
  }
  if (!on || !model) {
    messageEl.textContent = "";
    stopLabelLoop();
    return;
  }
  if (model.nodeCount > NODE_LABEL_LIMIT) {
    messageEl.textContent = t("Node IDs hidden: {n} nodes exceed the {limit} label limit.", { n: model.nodeCount, limit: NODE_LABEL_LIMIT });
    showNodeIds = false;
    btn?.classList.remove("active");
    return;
  }
  for (let i = 0; i < model.nodeCount; i++) {
    const el = document.createElement("div");
    el.className = "node-label";
    el.textContent = String(model.nodeIds[i]);
    el.dataset.x = String(model.coords[i * 3]);
    el.dataset.y = String(model.coords[i * 3 + 1]);
    el.dataset.z = String(model.coords[i * 3 + 2]);
    labelsEl.appendChild(el);
  }
  startLabelLoop();
}

let labelLoop: number | undefined;
function startLabelLoop(): void {
  const tick = () => {
    updateNodeLabels();
    labelLoop = requestAnimationFrame(tick);
  };
  labelLoop = requestAnimationFrame(tick);
}
function stopLabelLoop(): void {
  if (labelLoop !== undefined) {
    cancelAnimationFrame(labelLoop);
    labelLoop = undefined;
  }
}

// --- GPU-assisted node labels (roadmap item 22 F) ---------------------------
// Every node is projected per pane in typed arrays, hidden ones are culled
// against the depth buffer, a grid declutters what is left and a pooled set of
// DOM labels is positioned. The work is redone only when a camera, a pane
// rectangle or the rendered frame changed.
// The grid cell, not this number, bounds what is on screen; this is only a
// safety ceiling per pane (roadmap item 60).
const GPU_LABEL_MAX = 6000;
const LABEL_BUILD_BUDGET_MS = 4;
// Above this many points a projection pass is split across animation frames
// (roadmap item 60): each frame scans at most LABEL_CHUNK_POINTS, keeping the
// million-element pass at a fraction of the 16.67 ms frame budget.
const LABEL_CHUNK_THRESHOLD = 200000;
const LABEL_CHUNK_POINTS = 200000;
let labelTarget: LabelTarget = "node";
let labelSource: LabelSource = "id";
let cellLabelCache: {
  model: MdpaModel;
  prep: PreparedNodes;
  kind: "Elements" | "Conditions";
  builder: ReturnType<typeof createCellLabelPointBuilder>;
  /** Stream receiving centroid chunks; null once finished/cancelled or without WASM. */
  stream: ScreenLabelPickerStreamW | null;
  /** Centroid points already appended to the stream. */
  sent: number;
  /** Ready picker; undefined while the centroid build runs, null without WASM. */
  picker?: ScreenLabelPickerW | null;
} | undefined;
let nodeLabelPicker: { model: MdpaModel; picker: ScreenLabelPickerW | null } | undefined;
function releaseNodeLabelPicker(): void {
  nodeLabelPicker?.picker?.free();
  nodeLabelPicker = undefined;
}
function releaseCellLabelCache(): void {
  cellLabelCache?.picker?.free();
  cellLabelCache?.stream?.cancel();
  cellLabelCache = undefined;
}

function resetLabelPassStats(): void {
  chunkedLabelJob = undefined;
  labelsEl.dataset.maxPassMs = "0";
  labelsEl.dataset.passes = "0";
  delete labelsEl.dataset.building;
  delete labelsEl.dataset.passMs;
}

/** Records one real label pass (including a centroid-build chunk) and its worst time since the labels were turned on/changed. */
function recordLabelPass(start: number): void {
  const ms = performance.now() - start;
  labelsEl.dataset.passMs = ms.toFixed(2);
  labelsEl.dataset.maxPassMs = Math.max(Number(labelsEl.dataset.maxPassMs ?? 0), ms).toFixed(2);
  labelsEl.dataset.passes = String(Number(labelsEl.dataset.passes ?? 0) + 1);
}

/** An entity the Find bar's Label action pinned: drawn whatever the declutter says. */
let pinnedLabel: { target: LabelTarget; id: number } | undefined;
let pinnedLabelIndex: { key: string; index: number } | undefined;

function syncLabelBar(): void {
  const bar = document.getElementById("label-bar");
  const sel = document.getElementById("label-source") as HTMLSelectElement | null;
  const cell = showNodeIds && labelTarget !== "node";
  bar?.classList.toggle("visible", cell);
  if (sel) sel.value = labelSource;
  document.querySelector('[data-action="nodeIds"]')?.classList.toggle("active", showNodeIds && labelTarget === "node");
  document.querySelector('[data-action="elementIds"]')?.classList.toggle("active", showNodeIds && labelTarget === "element");
  document.querySelector('[data-action="conditionIds"]')?.classList.toggle("active", showNodeIds && labelTarget === "condition");
}

function setLabelMode(target: LabelTarget, source: LabelSource): void {
  labelTarget = target;
  labelSource = source;
  releaseCellLabelCache();
  releaseNodeLabelPicker();
  pinnedLabelIndex = undefined;
  if (pinnedLabel && pinnedLabel.target !== target) pinnedLabel = undefined;
  gpuLabelKey = "";
  resetLabelPassStats();
  if (!showNodeIds) setNodeIds(true);
  else requestLabelUpdate();
  syncLabelBar();
  scheduleViewSave();
}
const GPU_LABEL_CELL = 38;
let gpuLabelKey = "";
let gpuProbeRequested = false;
let chunkedLabelJob: {
  key: string;
  frameIndex: number;
  session?: ScreenLabelPickSession;
  pickedByFrame: ScreenLabelPick[][];
  occluded: number;
} | undefined;
const labelPool: HTMLElement[] = [];

function labelPickOptions(cellKind: "Elements" | "Conditions" | undefined, snap: DepthSnapshot | undefined, dpr: number, canvasHeight: number) {
  return {
    maxLabels: GPU_LABEL_MAX,
    cell: GPU_LABEL_CELL,
    nearestFirst: !!cellKind,
    ...(snap
      ? {
          depth: {
            ...(snap.depth ? { depth: snap.depth } : {}),
            ...(snap.texels ? { texels: snap.texels } : {}),
            width: snap.width,
            height: snap.height,
            scale: dpr,
            canvasCssHeight: canvasHeight,
            eps: 2e-3,
          },
        }
      : {}),
  };
}

function updateGpuNodeLabels(): void {
  if (!model) return;
  const passStart = performance.now();
  const canvasRect = renderRoot.getBoundingClientRect();
  const dpr = window.devicePixelRatio || 1;
  const keyParts: string[] = [String(captureSceneRevision), String(canvasRect.width), String(canvasRect.height)];
  const frames = panes.map((pane) => {
    const matrix = pane.view.compositeMatrix();
    keyParts.push(matrix.join(","));
    return { pane, matrix, tile: backend.viewTile(pane.view) };
  });
  keyParts.push(labelTarget, labelSource, String(pinnedLabel?.id ?? ""), selectedFieldInfo(focusedPane())?.key ?? "");
  const key = keyParts.join("|");
  const cellKind = labelTarget === "element" ? "Elements" : labelTarget === "condition" ? "Conditions" : undefined;
  let pts = model.coords as Float32Array;
  let textOf: (i: number) => string = (i) => String(model!.nodeIds[i]);
  if (cellKind) {
    const prep = prepared;
    if (!prep) return;
    if (!cellLabelCache || cellLabelCache.model !== model || cellLabelCache.prep !== prep || cellLabelCache.kind !== cellKind) {
      releaseCellLabelCache();
      const builder = createCellLabelPointBuilder(model.blocks, cellKind, prep);
      const stream = builder.total > 0 && builder.total <= LABEL_CHUNK_THRESHOLD ? createScreenLabelPickerStreamW(builder.total * 3) : null;
      cellLabelCache = {
        model,
        prep,
        kind: cellKind,
        builder,
        stream,
        sent: 0,
        picker: stream ? undefined : null,
      };
    }
    const cache = cellLabelCache;
    if (!cache.builder.done) {
      const complete = cache.builder.advance(LABEL_BUILD_BUDGET_MS, () => performance.now());
      if (cache.stream && cache.builder.filled > cache.sent) {
        const end = cache.builder.filled;
        const ok = cache.stream.append(cache.builder.pts.xyz, cache.sent, end);
        cache.sent = end;
        if (!ok) {
          cache.stream = null;
          cache.picker = null;
        }
      }
      if (!complete) {
        labelsEl.dataset.building = "1";
        gpuLabelKey = "";
        recordLabelPass(passStart);
        return;
      }
      if (cache.stream) {
        cache.picker = cache.stream.finish(cache.builder.pts.xyz);
        cache.stream = null;
      }
      // Finish the last centroid chunk on its own frame; the projection pass
      // runs on the next rAF tick instead of adding both to one frame.
      labelsEl.dataset.building = "1";
      gpuLabelKey = "";
      recordLabelPass(passStart);
      return;
    }
    const cp = cache.builder.pts;
    pts = cp.xyz;
    const info = labelSource === "field" ? selectedFieldInfo(focusedPane()) : undefined;
    const ctx = {
      blocks: model.blocks,
      kind: cellKind as "Elements" | "Conditions",
      membership: labelSource === "smp" ? getMembershipIndex() : undefined,
      fieldText: info
        ? (id: number) => {
            const v = scalarAt(info, id);
            return v === undefined || !Number.isFinite(v) ? undefined : String(v);
          }
        : undefined,
    };
    const src = labelSource;
    textOf = (i) => cellLabelText(src, cp, i, ctx);
  } else if (labelSource !== "id") {
    labelSource = "id";
  }
  if (key === gpuLabelKey) return;
  const kept: { x: number; y: number; text: string }[] = [];
  let pinnedIdx = -1;
  if (pinnedLabel && cellKind && cellLabelCache && pinnedLabel.target === labelTarget) {
    const pkey = `${pinnedLabel.id}|${labelTarget}|${cellLabelCache.builder.pts.cell.length}`;
    if (pinnedLabelIndex?.key !== pkey) {
      const cp = cellLabelCache.builder.pts;
      let found = -1;
      for (let i = 0; i < cp.cell.length && found < 0; i++) if (model.blocks[cp.block[i]].entityIds[cp.cell[i]] === pinnedLabel.id) found = i;
      pinnedLabelIndex = { key: pkey, index: found };
    }
    pinnedIdx = pinnedLabelIndex.index;
  }
  const finalizeLabels = (pickedByFrame: ScreenLabelPick[][], occludedCount: number): void => {
    for (let fi = 0; fi < frames.length; fi++) {
      const f = frames[fi];
      const picked = pickedByFrame[fi] ?? [];
      for (const pick of picked) {
        if (pick.index === pinnedIdx) continue;
        const text = textOf(pick.index);
        if (text) kept.push({ x: pick.x, y: pick.y, text });
      }
      if (pinnedIdx >= 0) {
        const p = projectSinglePoint(f.matrix, pts, pinnedIdx, f.tile);
        if (p.inside) kept.push({ x: p.x, y: p.y, text: textOf(pinnedIdx) || String(pinnedLabel!.id) });
      }
    }
    for (let i = 0; i < kept.length; i++) {
      let el = labelPool[i];
      if (!el) {
        el = document.createElement("div");
        el.className = "node-label";
        labelPool[i] = el;
        labelsEl.appendChild(el);
      }
      if (el.textContent !== kept[i].text) el.textContent = kept[i].text;
      el.style.left = `${kept[i].x}px`;
      el.style.top = `${kept[i].y}px`;
      el.style.display = "";
    }
    for (let i = kept.length; i < labelPool.length; i++) labelPool[i].style.display = "none";
    // Read by the Chromium/VS Code checks; also handy when a label looks wrong.
    labelsEl.dataset.shown = String(kept.length);
    labelsEl.dataset.occluded = String(occludedCount);
    delete labelsEl.dataset.building;
    recordLabelPass(passStart);
  };
  if (pts.length / 3 > LABEL_CHUNK_THRESHOLD) {
    labelsEl.dataset.building = "1";
    let job = chunkedLabelJob;
    if (!job || job.key !== key) {
      job = { key, frameIndex: 0, pickedByFrame: [], occluded: 0 };
      chunkedLabelJob = job;
    }
    const f = frames[job.frameIndex];
    if (!job.session) {
      // Occlusion needs the pane's own depth texels; ask for the probe here so
      // it is in place for this pane's projection pass.
      const snap = f.pane.view.depthSnapshot(true);
      if (!snap && !gpuProbeRequested) {
        // The probe only receives depth during a render, so draw once; the
        // rendered-frame counter then changes the key and the next tick lays out.
        gpuProbeRequested = true;
        requestAnimationFrame(() => render());
      }
      job.session = createScreenLabelPickSession(
        f.matrix,
        pts,
        f.tile,
        labelPickOptions(cellKind, snap, dpr, canvasRect.height)
      );
    }
    const done = job.session.step(LABEL_CHUNK_POINTS);
    if (!done) {
      recordLabelPass(passStart);
      return;
    }
    const result = job.session.result();
    job.pickedByFrame.push(result.picked);
    job.occluded += result.occluded;
    job.session = undefined;
    job.frameIndex++;
    if (job.frameIndex < frames.length) {
      recordLabelPass(passStart);
      return;
    }
    chunkedLabelJob = undefined;
    gpuLabelKey = key;
    finalizeLabels(job.pickedByFrame, job.occluded);
    return;
  }
  gpuLabelKey = key;
  let labelPicker: ScreenLabelPickerW | null | undefined = cellKind ? cellLabelCache?.picker : undefined;
  if (!cellKind) {
    if (!nodeLabelPicker || nodeLabelPicker.model !== model) {
      releaseNodeLabelPicker();
      nodeLabelPicker = { model, picker: createScreenLabelPickerW(pts) };
    }
    labelPicker = nodeLabelPicker.picker;
  }
  let occludedCount = 0;
  const pickedByFrame: ScreenLabelPick[][] = [];
  for (const f of frames) {
    const snap = f.pane.view.depthSnapshot(true);
    if (!snap && !gpuProbeRequested) {
      gpuProbeRequested = true;
      requestAnimationFrame(() => render());
    }
    const pickOpts = labelPickOptions(cellKind, snap, dpr, canvasRect.height);
    const { picked, occluded } = labelPicker
      ? labelPicker.pick(f.matrix, f.tile, pickOpts)
      : pickScreenLabels(f.matrix, pts, f.tile, pickOpts);
    occludedCount += occluded;
    pickedByFrame.push(picked);
  }
  finalizeLabels(pickedByFrame, occludedCount);
}

function updateNodeLabels(): void {
  if (!showNodeIds) return;
  if (backend.caps.gpuLabels) {
    updateGpuNodeLabels();
    return;
  }
  const view = focusedView();
  const children = labelsEl.children;
  for (let i = 0; i < children.length; i++) {
    const el = children[i] as HTMLElement;
    const x = Number(el.dataset.x);
    const y = Number(el.dataset.y);
    const z = Number(el.dataset.z);
    const [left, top] = backend.worldToDisplay(view, x, y, z);
    el.style.left = `${left}px`;
    el.style.top = `${top}px`;
  }
}

// --- Stats panel --------------------------------------------------------
// --- Length / area / volume of the model and of every SubModelPart -----------
// Computed after the scene settles (debounced, so playing a timeline does not
// measure every frame). A result is cached in the sidecar's `measures` key under
// a structural fingerprint, so a reopened mesh reuses it; only a computation
// slow enough to matter is persisted, so merely opening a small mesh never
// creates a sidecar.
let measuresCache: MeasuresCache | undefined;
let partMeasures: PartMeasures | undefined;
let measureTimer: ReturnType<typeof setTimeout> | undefined;
const MEASURE_PERSIST_MS = 50;

function attachMeasure(counts: OutlineCounts, path: string): void {
  const m = partMeasures?.parts[path];
  if (m) {
    counts.measureLabel = measureName(m.dimension);
    counts.measureText = formatMeasure(m);
  } else {
    delete counts.measureLabel;
    delete counts.measureText;
  }
}

function applyMeasuresToOutline(nodes: OutlineNode[]): void {
  for (const n of nodes) {
    if (n.exportPath !== undefined && n.counts) attachMeasure(n.counts, n.exportPath);
    if (n.children) applyMeasuresToOutline(n.children);
  }
}

function invalidateMeasures(): void {
  partMeasures = undefined;
  scheduleMeasures();
}

function scheduleMeasures(patient = false): void {
  if (measureTimer !== undefined) clearTimeout(measureTimer);
  measureTimer = setTimeout(() => {
    measureTimer = undefined;
    if (!model || partMeasures) return;
    // Wait (once) for the sidecar reply so its cache can be used; if it never
    // comes (no sidecar host), measure anyway — the cache is only an optimisation.
    if (!viewSidecarLoaded && !patient) {
      scheduleMeasures(true);
      return;
    }
    const key = measureKey(model);
    if (measuresCache && measuresCache.key === key) {
      partMeasures = measuresCache;
    } else {
      const t0 = performance.now();
      partMeasures = computePartMeasures(model);
      if (performance.now() - t0 >= MEASURE_PERSIST_MS) {
        measuresCache = { key, ...partMeasures };
        vscode.postMessage({ type: "viewLayersSave", measures: measuresCache });
      }
    }
    renderStats();
    applyMeasuresToOutline(outlineRoots);
    renderOutlineFromState();
  }, patient ? 1500 : 400);
}

function renderStats(): void {
  if (!model) return;
  const count = (kind: string) =>
    model!.blocks.filter((b) => b.kind === kind).reduce((s, b) => s + b.count, 0);
  const unmapped = model.blocks.filter((b) => b.vtkCellType === undefined);
  const b = model.bounds;
  const fmt = (v: number) => (Number.isFinite(v) ? v.toPrecision(4) : "0");

  const rows: string[] = [
    row("Nodes", String(model.nodeCount)),
    row("Elements", String(count("Elements"))),
    row("Conditions", String(count("Conditions"))),
    row("Geometries", String(count("Geometries"))),
    row("SubModelParts", String(countParts(model.subModelParts))),
    row("Dimensionality", model.is3D ? "3D" : "2D"),
    row(
      "Bounds",
      `[${fmt(b.min[0])}, ${fmt(b.min[1])}, ${fmt(b.min[2])}] – [${fmt(b.max[0])}, ${fmt(b.max[1])}, ${fmt(b.max[2])}]`
    ),
  ];
  if (partMeasures?.total) {
    rows.push(row(measureName(partMeasures.total.dimension), formatMeasure(partMeasures.total)));
    if (partMeasures.boundary) rows.push(row("Boundary area", formatMeasure(partMeasures.boundary)));
  }
  // Source-format metadata with no home elsewhere (today: MED's own mesh
  // name/description/units) — same conditional shape as mesh_info's `source`
  // section, only rendered when the file actually set something.
  if (model.source) {
    const s = model.source;
    if (s.meshName) rows.push(row("Mesh name", s.meshName));
    if (s.description) rows.push(row("Description", s.description));
    if (s.units?.coords) rows.push(row("Coordinate unit", s.units.coords));
    if (s.units?.time) rows.push(row("Time unit", s.units.time));
  }
  const isolatedCount = findIsolatedNodeIds(model).length;
  if (isolatedCount > 0) {
    rows.push(
      `<div class="stat-row warn"><span class="stat-key">Isolated nodes</span><span>${isolatedCount}</span></div>`
    );
  }
  if (unmapped.length) {
    rows.push(
      `<div class="stat-row warn"><span class="stat-key">Unmapped types</span><span>${unmapped.map((u) => u.name).join(", ")}</span></div>`
    );
  }
  if (model.diagnostics.length) {
    rows.push(
      `<div class="stat-row warn"><span class="stat-key">Warnings</span><span>${model.diagnostics.length}</span></div>`
    );
  }
  statsEl.innerHTML = rows.join("");
  setModelCounts({
    nodes: model.nodeCount,
    elements: count("Elements"),
    conditions: count("Conditions"),
    geometries: count("Geometries"),
  });
}

function row(key: string, value: string): string {
  return `<div class="stat-row"><span class="stat-key">${key}</span><span>${value}</span></div>`;
}

function countParts(parts: SubModelPart[]): number {
  let n = parts.length;
  for (const p of parts) n += countParts(p.children);
  return n;
}

// --- Sidebar ------------------------------------------------------------
initSidebarSections();
const resizeSidebar = initSidebarResize();
if (resizeSidebar) setupPanelNavigation(document.getElementById("sidebar")!, resizeSidebar);

// --- File (Home) menu ---------------------------------------------------
initFileMenu((msg) => vscode.postMessage(msg));

// --- Mesh Modification sidebar ------------------------------------------
initMeshMod((msg) => vscode.postMessage(msg));
setRefineCounter((select) => {
  const scope = scopeModel(focusedPane());
  if (!scope) return "";
  const r = resolveSelection(scope, select);
  return r.problem ?? `${r.count} cell(s) would be marked.`;
});

// --- Edit / operation history -------------------------------------------
initEditHistory((msg) => vscode.postMessage(msg));
initOpQueue((msg) => vscode.postMessage(msg));

// --- Variables panel -----------------------------------------------------
initVariablesPanel((msg) => vscode.postMessage(msg));
setSectionDesigner((material, changed) => {
  openDesigner(material.values.sectionDesign ? JSON.parse(String(material.values.sectionDesign)) : undefined, (section, result) => {
    assignmentCheck(result, material.lawId === "beam_2d" ? 2 : 3);
    Object.assign(material.values, sectionValues(section, result));
    delete material.preset;
    changed();
  });
});
initProblemtype((msg) => vscode.postMessage(msg));
setPreflightFrameHandler((smpPath) => frameLayer(`smp:${smpPath}`));
// Condition glyphs + load preview (roadmap item 100): the sidebar owns the
// case state; the viewer draws from it through these accessors.
setCaseStateListener(() => {
  if (conditionGlyphsOn) applyConditionGlyphs();
});
function editConstraints(): void {
  if (!model) return;
  const ids = activeSelectionSet()?.nodes;
  const selected = ids?.length ? Array.from(ids) : inspectSelection?.node ? [inspectSelection.node.id] : [];
  openConstraintEditor(model, selected, op => {
    if (op.op === "createConstraint") setConstraintLinks(true);
    vscode.postMessage({ type: "applyOp", ...op });
  }, id => {
    setConstraintLinks(true);
    selectConstraintForInspect(id);
  });
}
setConstraintEditorHandler(editConstraints);
setConditionGlyphsToggleHandler((on) => {
  conditionGlyphsOn = on;
  if (on) applyConditionGlyphs();
  else clearConditionGlyphs();
});
setConditionPreviewHandler((assignment) => previewCondition(assignment));
setPartDirectionHandler((smpPath, kind) => {
  const scope = scopeModel(focusedPane());
  return scope ? partDirection(scope, smpPath, kind) : undefined;
});
// Entity ids -> a transient-looking selection set ("Preflight"); a Properties id
// -> the Properties editor scrolled to that set. Neither is an OpRecord.
setPreflightTargetHandler((target) => {
  const entityIds = target.entityKind && target.entityIds?.length ? target.entityIds : undefined;
  const nodeIds = target.nodeIds?.length ? target.nodeIds : undefined;
  if (entityIds || nodeIds) {
    applySelectionSeed({
      name: "Preflight",
      kinds: entityIds ? { [target.entityKind as string]: entityIds } : { Elements: [], Conditions: [], Geometries: [] },
      ...(nodeIds ? { nodes: nodeIds } : {}),
    });
  }
  if (target.propertyId !== undefined) {
    if (!propertiesVisible) showPropertiesPanel();
    const card = document.querySelector<HTMLElement>(`[data-prop-set="${target.propertyId}"]`);
    if (card) {
      card.scrollIntoView({ block: "center" });
      card.classList.add("pt-flash");
      window.setTimeout(() => card.classList.remove("pt-flash"), 1200);
    }
  }
});

// --- Embedded Flowgraph editor pane -------------------------------------
const flowgraphOrientation =
  document.body.dataset.flowgraphOrientation === "vertical"
    ? "vertical"
    : "horizontal";
initFlowgraphPane((msg) => vscode.postMessage(msg), flowgraphOrientation);
function highlightPlotRegion(path:string):void {
  removeLayer("plot:region");if(!path||!model)return;
  const part=findSubModelPart(model,path);if(!part)return;
  const ids=new Set<number>(),nodes=new Set<number>();
  const collect=(p:SubModelPart)=>{for(const id of p.conditionIds)ids.add(id);for(const id of p.nodeIds)nodes.add(id);p.children.forEach(collect);};collect(part);
  const cells:Cell[]=[];for(const block of model.blocks)if(block.kind==="Conditions")for(let i=0;i<block.count;i++)if(ids.has(block.entityIds[i]))cells.push({nodeIds:block.connectivity.slice(i*block.stride,(i+1)*block.stride),cellType:block.vtkCellType});
  if(!cells.length)for(const id of nodes)cells.push({nodeIds:[id]});
  if(cells.length){addLayer("plot:region",cells,[1,.75,.1],true);render();}
}
const plotPane=initPlotPane({postMessage:v=>vscode.postMessage(v),setState:()=>{}},()=>femPlotContext(plotSourcePath,model,currentFrameIndex,timelineFrameCount>1,fieldVisible?focusedPane().field.selectedKey:undefined,{stepLabel:currentStepLabel,stepLabelKind:currentStepKind,...(currentStepKind==="time"&&currentStepLabel!==undefined&&currentStepLabel.trim()!==""&&Number.isFinite(Number(currentStepLabel))?{time:Number(currentStepLabel)}:{}),timeUnit:model?.source?.units?.time}),{onPickPoints:active=>{if(active)showInspectPanel();},onRegion:highlightPlotRegion,onProfile:setPlotProfileLine,onShowField:(key,comp)=>{focusVariableField(key);const fs=focusedPane().field;fs.component=comp==="magnitude"?"mag":comp;renderFieldPanelUI();applyFieldMode(focusedPane());}});

// --- Toolbar ------------------------------------------------------------
// --- View + Advanced toolbar menus --------------------------------------
// Dropdowns for display toggles (View) and not-everyday operations (Advanced),
// so the toolbar does not grow a button per feature. Items carry the same
// `data-action` a toolbar button would, and are dispatched through the same
// handler. Checkable items (`role="menuitemcheckbox"`) keep their menu open —
// the reference behavior — while one-shot items close it. Open/close, the
// one-open-at-a-time rule, outside-click and Escape dismissal and arrow-key
// navigation all live in `dropdownMenu.ts` (shared with the File menu).
const toolbarEl = document.getElementById("toolbar");
const advancedPopupEl = document.getElementById("advanced-popup");
const viewPopupEl = document.getElementById("view-popup");
const advancedMenu = setupDropdown(
  document.querySelector<HTMLElement>('#toolbar button[data-action="advanced"]'),
  advancedPopupEl,
  { anchor: toolbarEl },
);
const viewMenu = setupDropdown(
  document.querySelector<HTMLElement>('#toolbar button[data-action="viewMenu"]'),
  viewPopupEl,
  { anchor: toolbarEl },
);

/** Keeps the toolbar short on a narrow viewport and publishes where it ends, so
 *  the panels below it never cover its buttons. Right-hand and centred panels
 *  always clear it; left-hand ones only when it reaches across to them. */
function fitToolbar(): void {
  if (document.body.classList.contains("ribbon-replaces-toolbar")) {
    document.documentElement.style.setProperty("--below-toolbar", "8px");
    document.documentElement.style.setProperty("--below-toolbar-left", "8px");
    return;
  }
  if (!toolbarEl?.offsetWidth) return;
  toolbarEl.classList.remove("compact");
  if (toolbarEl.offsetHeight > 44) toolbarEl.classList.add("compact");
  const below = `${toolbarEl.offsetTop + toolbarEl.offsetHeight + 8}px`;
  const style = document.documentElement.style;
  style.setProperty("--below-toolbar", below);
  style.setProperty("--below-toolbar-left", toolbarEl.offsetLeft < 340 ? below : "8px");
}
if (toolbarEl?.parentElement) new ResizeObserver(fitToolbar).observe(toolbarEl.parentElement);

/** Requests the host's saved view-template names for the View ▾ menu. */
function requestViewTemplateList(): void {
  vscode.postMessage({ type: "viewTemplateList" });
}

document
  .querySelector<HTMLElement>('#toolbar button[data-action="viewMenu"]')
  ?.addEventListener("click", () => {
    // setupDropdown's own trigger listener already toggled the menu, so an
    // open menu here means this click opened it (not closed it).
    if (viewMenu?.isOpen()) requestViewTemplateList();
  });

function wireMenuPopup(popup: HTMLElement | null, menu: DropdownHandle | null): void {
  popup?.addEventListener("click", (e) => {
    const item = (e.target as HTMLElement).closest<HTMLElement>("[data-action]");
    if (!item) return;
    if (item.getAttribute("role") !== "menuitemcheckbox") menu?.close();
    dispatchToolbarAction(item.dataset.action);
  });
}
rememberFolds(advancedPopupEl, "viewer.menu.mesh.advanced");
rememberFolds(viewPopupEl, "viewer.menu.mesh.view");
document.getElementById("view-templates")?.addEventListener("toggle", (e) => {
  if ((e.target as HTMLDetailsElement).open) requestViewTemplateList();
});
wireMenuPopup(advancedPopupEl, advancedMenu);
wireMenuPopup(viewPopupEl, viewMenu);

toolbarEl?.addEventListener("click", (e) => {
  // The glyph and label are children of the button, so resolve the button from
  // whatever inside it took the click. (The menu triggers stop propagation in
  // `setupDropdown`; they never reach here.)
  const button = (e.target as HTMLElement).closest<HTMLElement>("button[data-action]");
  if (button) dispatchToolbarAction(button.dataset.action, button);
});

// ── Optional ribbon (kratos.preview.ribbon / host default) ──────────────
// Emitted only when the host sets <body data-ribbon="1">. A ribbon button runs
// the same dispatchToolbarAction as the toolbar/menu entry of that id.
let ribbon: RibbonHandle | undefined;
let pendingRibbonState: Partial<RibbonState> | undefined;
{
  const ribbonRoot = document.getElementById("ribbon");
  if (ribbonRoot && document.body.dataset.ribbon === "1") {
    ribbon = setupRibbon({
      root: ribbonRoot,
      dispatch: (a) => dispatchToolbarAction(a),
      isPressed: (a) => uiToggleState(a),
      full: document.body.dataset.ribbonCommands === "full",
      onLayout: fitToolbar,
      onChange: () => scheduleViewSave(),
    });
    if (pendingRibbonState) ribbon.setState(pendingRibbonState);
    // Toggle state lives in many places (menu `.active`, nav dock, panels);
    // re-read it when any class in the viewport changes.
    let ribbonRefresh = 0;
    new MutationObserver(() => {
      if (ribbonRefresh) return;
      ribbonRefresh = requestAnimationFrame(() => {
        ribbonRefresh = 0;
        ribbon?.refresh();
      });
    }).observe(document.getElementById("viewport") ?? document.body, {
      subtree: true,
      attributes: true,
      attributeFilter: ["class"],
    });
  }
}

function dispatchToolbarAction(action: string | undefined, _target?: HTMLElement): void {
  if (recordingActive && action !== "record") return;
  if (action === "reset") resetCamera();
  else if (action === "pan") setPanMode(!panMode);
  else if (action === "cut") setCut(!focusedPane().clip.active);
  else if (action === "wireframe") setWireframe(!wireframe);
  else if (action === "edges") setShowEdges(!showEdges);
  else if (action === "nodeIds") {
    if (showNodeIds && labelTarget === "node") setNodeIds(false);
    else setLabelMode("node", "id");
  }
  else if (action === "elementIds" || action === "conditionIds") {
    const tg: LabelTarget = action === "elementIds" ? "element" : "condition";
    if (showNodeIds && labelTarget === tg) setNodeIds(false);
    else setLabelMode(tg, labelSource);
  }
  else if (action === "lod") setLod(!lodEnabled);
  else if (action === "editConstraints") editConstraints();
  else if (action === "constraintLinks") setConstraintLinks(!constraintLinksOn);
  else if (action === "curved") setCurved(curvedLevel === 0);
  else if (action === "mirror") setMirror(mirrorState ? undefined : { axis: 0, at: "min" });
  else if (parseMirrorAction(action)) {
    const pl = parseMirrorAction(action)!;
    const st: MirrorState = { axis: pl.axis, at: hostModel ? mirrorPlaneAt(pl.side, pl.axis, hostModel.bounds) : "min" };
    const on = !!mirrorState && mirrorState.axis === st.axis && mirrorState.at === st.at;
    setMirror(on ? undefined : st);
  }
  else if (action === "explode") setExplode(explodeState ? undefined : { factor: 1 });
  else if (action === "sector") setSector(sectorState ? undefined : { axis: "z", copies: 6 });
  else if (action === "revolve") setRevolve(revolveState ? undefined : { axis: "y", startDeg: 0, sweepDeg: 360, layers: 36 });
  else if (action === "timeExtrude") {
    if (timeExtrudeState) setTimeExtrude(undefined);
    else setTimeExtrude({ scale: 1 });
  }
  else if (action === "flatParts") {
    setOutlineView({ ...outlineView, flattenSubModelParts: !outlineView.flattenSubModelParts }, true);
  }
  else if (action === "quality") toggleQualityPanel();
  else if (action === "repairMesh") toggleRepairPanel();
  else if (action === "exportReport") {
    if (exportReportPanelEl.style.display === "none") showExportReportPanel();
    else exportReportPanelEl.style.display = "none";
  }
  else if (action === "meshSize") toggleMeshSizePanel();
  else if (action === "advanced") advancedMenu?.toggle();
  else if (action === "viewMenu") {
    viewMenu?.toggle();
    if (viewMenu?.isOpen()) requestViewTemplateList();
  } else if (action === "viewTemplateList") requestViewTemplateList();
  else if (action?.startsWith("viewTemplate:")) {
    const name = action.slice("viewTemplate:".length);
    if (name) vscode.postMessage({ type: "viewTemplateApply", name });
  }
  else if (action === "spheres") toggleSpherePanel();
  else if (action === "beamDesigner") openDesigner();
  else if (action === "industrialPortal") openPortalWizard(params => vscode.postMessage({ type: "portalCreate", params }));
  else if (action === "beams") toggleBeamPanel();
  else if (action === "shells") toggleShellPanel();
  else if (action === "axes") toggleAxesPanel();
  else if (action === "volume") toggleVolumePanel();
  else if (action === "normals") toggleNormals();
  else if (action === "integrals") toggleIntegralPanel();
  else if (action === "streamlines") toggleStreamlinePanel();
  else if (action === "flowBalance") toggleFlowPanel();
  else if (action === "recoverFlux") toggleRecoverPanel();
  else if (action === "sectionResultant") toggleSectionResultantPanel();
  else if (action === "loadCombine") toggleCombinePanel();
  else if (action === "modeAnimation") toggleModePanel();
  else if (action === "aleQuality") toggleAlePanel();
  else if (action === "shapeHistory") toggleShapeHistoryPanel();
  else if (action === "linkPreviews") toggleLinkPanel();
  else if (action === "optimizationProgress") toggleOptimizationPanel();
  else if (action === "windTunnel") toggleWindTunnelPanel();
  else if (action === "compareSplit") toggleCompare();
  else if (action === "dataTable") toggleDataTablePanel();
  else if (action === "plots") void plotPane.open();
  else if (action === "plotField") plotDisplayedField(focusedPane());
  else if (action === "record") toggleRecordPanel();
  else if (action?.startsWith("layout:")) {
    const id = action.slice("layout:".length);
    if (isPaneLayout(id)) setPaneLayout(id);
  }
  else if (action === "exportSkin") vscode.postMessage({ type: "menuExportSkin" });
  else if (action === "exportPartitions") vscode.postMessage({ type: "menuExportPartitions" });
  else if (action === "splitMesh") vscode.postMessage({ type: "menuSplitMesh" });
  else if (action === "simplify") vscode.postMessage({ type: "menuExportSimplified" });
  else if (action === "tessellateCurved") vscode.postMessage({ type: "menuExportTessellated" });
  else if (action === "sampleGrid") vscode.postMessage({ type: "menuExportGrid" });
  else if (action === "octreeMesh") vscode.postMessage({ type: "menuExportOctree" });
  else if (action === "kernelOp") vscode.postMessage({ type: "menuExportKernelOp" });
  else if (action === "cadSurface") vscode.postMessage({ type: "menuExportCadSurface" });
  else if (action === "generateMesh") vscode.postMessage({ type: "menuGenerateMesh" });
  else if (action === "find") toggleFindBar();
  else if (action === "field") toggleFieldPanel();
  else if (action === "inspect") toggleInspectMode();
  else if (action === "selection") toggleSelectionPanel();
  else if (action === "parallelProjection") toggleParallelProjection();
  else if (action === "lighting") toggleLightingPanel();
  else if (action === "propertiesEditor") togglePropertiesPanel();
  else if (action === "bookmarks") toggleBookmarksPanel();
  else if (action === "commandLine") commandLine?.focus();
  else if (action === "grid") {
    gridVisible = !gridVisible;
    eachPane((p) => p.grid.setVisible(gridVisible));
    document.querySelector('[data-action="grid"]')?.classList.toggle("active", gridVisible);
    render();
  } else if (action === "screenshot") {
    void takeScreenshot();
  }
}

// --- Command line (bottom row) ---------------------------------------------
// The registry/parser are pure (`src/parser/commandSpec.ts`, `commandParse.ts`);
// this is the thin executor over the SAME functions the toolbar, menus and clip
// dock call, so a typed command and a click cannot drift apart. Mesh operations
// are not executed here: they go to the host as `applyOp` (+ a `cmdId`) and the
// host answers `commandResult` (see `src/opApply.ts`).
/** Current on/off state of the toggles a `state` argument can target. */
function uiToggleState(action: string): boolean | undefined {
  switch (action) {
    case "wireframe": return wireframe;
    case "edges": return showEdges;
    case "nodeIds": return showNodeIds && labelTarget === "node";
    case "elementIds": return showNodeIds && labelTarget === "element";
    case "conditionIds": return showNodeIds && labelTarget === "condition";
    case "lod": return lodEnabled;
    case "mirror": return !!mirrorState;
    case "revolve": return !!revolveState;
    case "sector": return !!sectorState;
    case "explode": return !!explodeState;
    case "timeExtrude": return !!timeExtrudeState;
    case "constraintLinks": return constraintLinksOn;
    case "pan": return panMode;
    case "grid": return gridVisible;
    case "flatParts": return outlineView.flattenSubModelParts;
    case "parallelProjection": return parallelProjection;
    default: {
      // Panels: their toolbar/menu entry carries the shared `.active` class.
      const el = document.querySelector(`[data-action="${action}"]`);
      return el ? el.classList.contains("active") : undefined;
    }
  }
}

function runUiCommand(action: string, state: boolean | undefined): string | undefined {
  if (!model && action !== "screenshot") return "No mesh loaded";
  if (state !== undefined && uiToggleState(action) === state) return undefined;
  dispatchToolbarAction(action);
  return undefined;
}

function runViewCommand(fn: string, args: Record<string, unknown>): string | undefined {
  switch (fn) {
    case "standardView": {
      if (!model) return "No mesh loaded";
      const dir = STANDARD_VIEW_DIRECTIONS[String(args.name)];
      if (!dir) return `unknown view "${String(args.name)}"`;
      stopFollow();
      snapCamera(focusedView(), [dir[0], dir[1], dir[2]], render);
      return undefined;
    }
    case "layout": {
      const id = String(args.id);
      if (!isPaneLayout(id)) return `unknown layout "${id}"`;
      setPaneLayout(id);
      return undefined;
    }
    case "clip": {
      if (!model) return "No mesh loaded";
      const pane = focusedPane();
      const st = args.state;
      const touches = args.axis !== undefined || args.pos !== undefined || args.normal !== undefined || args.flip !== undefined;
      if (st === "on" || st === "off") {
        if (pane.clip.active !== (st === "on")) setCut(st === "on");
      } else if (touches) {
        if (!pane.clip.active) setCut(true); // setting a plane implies Clip on
      } else {
        setCut(!pane.clip.active);
        return undefined;
      }
      if (st === "off") return undefined;
      const normal = args.normal as number[] | undefined;
      const axis = normal ? "free" : (args.axis as string | undefined);
      if (axis) {
        const value = axis === "x" ? "0" : axis === "y" ? "1" : axis === "z" ? "2" : "free";
        const radio = document.querySelector<HTMLInputElement>(`input[name="cut-axis"][value="${value}"]`);
        if (radio) {
          radio.checked = true;
          radio.dispatchEvent(new Event("change", { bubbles: true }));
        }
      }
      if (normal) {
        [cutNormalXEl, cutNormalYEl, cutNormalZEl].forEach((input, i) => {
          if (!input) return;
          input.value = String(normal[i]);
          input.dispatchEvent(new Event("input", { bubbles: true }));
        });
      }
      if (typeof args.pos === "number" && cutSlider) {
        cutSlider.value = String(Math.max(0, Math.min(1, args.pos)) * 100);
        cutSlider.dispatchEvent(new Event("input", { bubbles: true }));
      }
      if (typeof args.flip === "boolean" && pane.clip.flipped !== args.flip) {
        document.getElementById("cut-flip")?.click();
      }
      return undefined;
    }
    case "mode": {
      if (!model) return "No mesh loaded";
      if (args.state === "off") { setModeOn(false); return undefined; }
      refreshModeChoices(false);
      if (typeof args.vector === "string" && args.vector) modeState = { ...modeState, vector: args.vector };
      if (typeof args.frames === "number") modeState = { ...modeState, frames: Math.min(240, Math.max(4, Math.round(args.frames) || 24)) };
      if (typeof args.phase === "number" && Number.isFinite(args.phase)) modeState = { ...modeState, phase: args.phase };
      if (!modeState.vector) return "No deformable vector field";
      setModeOn(true);
      return undefined;
    }
    case "viewTemplate": {
      const action = String(args.action);
      if (action === "list") {
        vscode.postMessage({ type: "viewTemplateList" });
        return undefined;
      }
      const name = String(args.name ?? "");
      if (name === "") return `viewTemplate ${action} needs a template name`;
      if (!model) return "No mesh loaded";
      if (action === "apply") {
        vscode.postMessage({ type: "viewTemplateApply", name });
        return undefined;
      }
      try {
        const template = toTemplate(captureViewState(), name, {
          keepRanges: args.keepRanges === true,
          ...(typeof args.description === "string" ? { description: args.description } : {}),
        });
        vscode.postMessage({ type: "viewTemplateSave", template, overwrite: args.overwrite === true });
      } catch (e) {
        return e instanceof Error ? e.message : String(e);
      }
      return undefined;
    }
    case "explode": {
      if (!model) return "No mesh loaded";
      if (args.state === "off") { setExplode(undefined); return undefined; }
      const ax = args.axis === undefined ? undefined : String(args.axis);
      if (ax !== undefined && ax !== "x" && ax !== "y" && ax !== "z") return "axis must be x, y or z";
      const f = typeof args.factor === "number" ? args.factor : 1;
      if (!(f >= 0 && f <= 5)) return "factor must be between 0 and 5";
      setExplode(f === 0 ? undefined : { factor: f, ...(ax ? { axis: ax as "x" | "y" | "z" } : {}) });
      return undefined;
    }
    case "sector": {
      if (!model) return "No mesh loaded";
      if (args.state === "off") { setSector(undefined); return undefined; }
      const ax = String(args.axis ?? "z");
      if (ax !== "x" && ax !== "y" && ax !== "z") return "axis must be x, y or z";
      setSector({ axis: ax, copies: Math.floor(typeof args.copies === "number" ? args.copies : 6), ...(typeof args.angle === "number" ? { angleDeg: args.angle } : {}) });
      return undefined;
    }
    case "revolve": {
      if (!model) return "No mesh loaded";
      if (args.state === "off") { setRevolve(undefined); return undefined; }
      const ax = String(args.axis ?? "y");
      if (ax !== "x" && ax !== "y") return "axis must be x or y";
      const num = (v: unknown, d: number): number => (typeof v === "number" ? v : d);
      setRevolve({ axis: ax, startDeg: num(args.start, 0), sweepDeg: num(args.sweep, 360), layers: Math.floor(num(args.layers, 36)) });
      return undefined;
    }
    case "timeExtrude": {
      if (!model) return "No mesh loaded";
      if (args.state === "off") { setTimeExtrude(undefined); return undefined; }
      const scale = typeof args.scale === "number" ? args.scale : 1;
      if (!(scale > 0 && Number.isFinite(scale))) return "scale must be a finite positive number";
      const stride = args.stride === undefined ? 1 : Number(args.stride);
      if (!Number.isInteger(stride) || stride < 1) return "stride must be an integer >= 1";
      setTimeExtrude({ scale, stride });
      return undefined;
    }
    case "labels": {
      if (!model) return "No mesh loaded";
      if (args.state === "off") { if (showNodeIds) setNodeIds(false); return undefined; }
      const tg = String(args.target ?? labelTarget);
      const sr = String(args.source ?? "id");
      if (!isLabelTarget(tg)) return "target must be node, element or condition";
      if (!isLabelSource(sr)) return "source must be id, propertyId, smp or field";
      if (tg === "node" && sr !== "id") return "node labels show the id only";
      setLabelMode(tg, sr);
      return undefined;
    }
    case "mirror": {
      if (!model) return "No mesh loaded";
      const st = args.state;
      if (st === "off") { setMirror(undefined); return undefined; }
      const ax = String(args.axis ?? "x");
      const axis = ax === "x" ? 0 : ax === "y" ? 1 : ax === "z" ? 2 : -1;
      if (axis < 0) return `axis must be x, y or z`;
      const at = typeof args.at === "number" ? args.at : args.side === "max" ? "max" : "min";
      setMirror({ axis: axis as 0 | 1 | 2, at });
      return undefined;
    }
    case "opacity": {
      const v = Number(args.value);
      if (!(v >= 0 && v <= 1)) return "opacity must be between 0 and 1";
      setGlobalOpacity(v);
      const slider = document.querySelector<HTMLInputElement>(".nav-opacity-row input");
      if (slider) slider.value = String(Math.round(v * 100));
      return undefined;
    }
    case "theme": {
      const sel = document.getElementById("theme-select") as HTMLSelectElement | null;
      if (!sel) return "no theme selector";
      const want = String(args.name).toLowerCase();
      const opt = Array.from(sel.options).find(
        (o) => o.value.toLowerCase() === want || (o.textContent ?? "").trim().toLowerCase() === want
      );
      if (!opt) return `unknown theme "${String(args.name)}" — one of ${Array.from(sel.options).map((o) => o.value).join(", ")}`;
      sel.value = opt.value;
      sel.dispatchEvent(new Event("change", { bubbles: true }));
      return undefined;
    }
    case "find": {
      if (!model) return "No mesh loaded";
      return locateEntity(String(args.type), Number(args.id)) ?? undefined;
    }
    case "cancel":
      vscode.postMessage({ type: "opCancel" });
      return undefined;
    default:
      return `unsupported view command "${fn}"`;
  }
}

function runCommandAction(a: Exclude<CommandAction, { kind: "op" }>): string | undefined {
  switch (a.kind) {
    case "post":
      vscode.postMessage(a.message);
      return undefined;
    case "ui":
      return runUiCommand(a.action, a.state);
    case "view":
      return runViewCommand(a.fn, a.args);
    default:
      return undefined;
  }
}

const commandLine = initCommandLine({
  post: (msg) => vscode.postMessage(msg),
  run: runCommandAction,
  context: () => ({
    fields: Array.from(new Set((model?.fields ?? []).map((f) => f.variable))),
    parts: model ? allSubModelPartPaths(model) : [],
    blocks: (model?.blocks ?? []).map((b) => b.name),
  }),
  blocked: () => (recordingActive ? "Unavailable while recording" : undefined),
});

// Wire find-bar controls after DOM is ready.
((): void => {
  const findTypeEl   = document.getElementById("find-type")   as HTMLSelectElement | null;
  const findIdEl     = document.getElementById("find-id")     as HTMLInputElement | null;
  const findGoEl     = document.getElementById("find-go")     as HTMLButtonElement | null;
  const findCloseEl  = document.getElementById("find-close")  as HTMLButtonElement | null;
  const findStatusEl = document.getElementById("find-status") as HTMLElement | null;
  if (!findTypeEl || !findIdEl || !findGoEl || !findCloseEl || !findStatusEl) return;

  const runFind = (): void => {
    const err = locateEntity(findTypeEl.value, Number(findIdEl.value));
    findStatusEl.textContent = err ?? "";
  };

  findGoEl.addEventListener("click", runFind);
  document.getElementById("find-label")?.addEventListener("click", () => {
    const type = findTypeEl.value;
    const id = Number(findIdEl.value);
    const err = locateEntity(type, id);
    findStatusEl.textContent = err ?? "";
    if (err) return;
    if (type === "Node") setLabelMode("node", "id");
    else if (type === "Element" || type === "Condition") {
      const tg: LabelTarget = type === "Element" ? "element" : "condition";
      pinnedLabel = { target: tg, id };
      setLabelMode(tg, "id");
    } else findStatusEl.textContent = t("Geometries cannot be labelled.");
  });
  document.getElementById("label-source")?.addEventListener("change", (e) => {
    const v = (e.target as HTMLSelectElement).value;
    if (isLabelSource(v)) setLabelMode(labelTarget, v);
  });
  findIdEl.addEventListener("keydown", (e) => { if (e.key === "Enter") runFind(); });
  findCloseEl.addEventListener("click", () => toggleFindBar());
})();

// --- The top-left dock ---------------------------------------------------
//
// Five panels share it — Quality (320px) and the Mesh size / Spheres / Beams /
// Field integrals family (300px, 420px for integrals) — all anchored
// `top:8 left:8 bottom:8` and all opaque. A second one therefore covers the
// first completely, while the first's button still reads `.active`. Opening one
// dismisses the others, the same way the Advanced and View menu popups already
// close each other.
//
// `dismiss*` and not `hide*`, and that distinction is the whole care in this:
// an explicit close also tears the panel's SCENE state down — Mesh size removes
// three layers and resets its colouring, Spheres and Beams set
// `enabled = false` and re-apply their glyph layer — so closing them on behalf
// of an unrelated panel would silently switch off sphere rendering on exactly
// the particle meshes where the glyphs ARE the mesh. Dismissing touches only
// the panel, so re-opening finds it as it was; an explicit close is unchanged.
const LEFT_DOCK: { action: string; dismiss: () => void }[] = [
  { action: "quality", dismiss: () => dismissQualityPanel() },
  { action: "repairMesh", dismiss: () => dismissRepairPanel() },
  { action: "exportReport", dismiss: () => { exportReportPanelEl.style.display = "none"; } },
  { action: "meshSize", dismiss: () => dismissMeshSizePanel() },
  { action: "spheres", dismiss: () => dismissSpherePanel() },
  { action: "beams", dismiss: () => dismissBeamPanel() },
  { action: "shells", dismiss: () => dismissShellPanel() },
  { action: "axes", dismiss: () => dismissAxesPanel() },
  { action: "volume", dismiss: () => dismissVolumePanel() },
  { action: "integrals", dismiss: () => dismissIntegralPanel() },
  { action: "streamlines", dismiss: () => dismissStreamlinePanel() },
  { action: "flowBalance", dismiss: () => dismissFlowPanel() },
  { action: "recoverFlux", dismiss: () => dismissRecoverPanel() },
  { action: "sectionResultant", dismiss: () => dismissSectionResultantPanel() },
  { action: "loadCombine", dismiss: () => dismissCombinePanel() },
  { action: "modeAnimation", dismiss: () => dismissModePanel() },
  { action: "aleQuality", dismiss: () => dismissAlePanel() },
  { action: "shapeHistory", dismiss: () => dismissShapeHistoryPanel() },
  { action: "linkPreviews", dismiss: () => dismissLinkPanel() },
  { action: "optimizationProgress", dismiss: () => dismissOptimizationPanel() },
  { action: "windTunnel", dismiss: () => dismissWindTunnelPanel() },
];

function closeLeftDockExcept(action: string): void {
  for (const p of LEFT_DOCK) if (p.action !== action) p.dismiss();
  emitPanelFocused(action);
}

function showExportReportPanel(): void {
  closeLeftDockExcept("exportReport");
  renderExportReportPanel(exportReportPanelEl, exportReports, () => { exportReportPanelEl.style.display = "none"; });
  exportReportPanelEl.style.display = "";
}

// --- Mesh quality -------------------------------------------------------
function toggleQualityPanel(): void {
  if (qualityVisible) hideQualityPanel();
  else showQualityPanel();
}

function showQualityPanel(): void {
  if (!model) return;
  closeLeftDockExcept("quality");
  if (!qualityReport) {
    const base = computeMeshQuality(model);
    const solver = computeSolverMetricsTs(model);
    qualityReport = {
      ...base,
      metrics: [...base.metrics, ...solver],
      overallOk: base.overallOk && solver.every((m) => !m.failed),
    };
  }
  const report = qualityReport;
  renderQualityPanel(qualityPanelEl, report, {
    onClose: () => hideQualityPanel(),
    onHighlight: (key) => setQualityHighlight(key),
    onClearHighlight: () => setQualityHighlight(null),
    onColorBy: (key) => setQualityColorBy(key),
    onClearColorBy: () => setQualityColorBy(null),
    onFrame: () => frameLayer(QUALITY_HIGHLIGHT_ID),
    onStepWorst: (key, direction) => stepWorst(key, direction),
    onExport: () => postAnalysisCsv(qualityToCsv(report), "quality"),
    onGate: (require,maxInverted,maxDegenerate) => requestAnalysis({kind:"qualityGate",require,maxInverted,maxDegenerate}),
    onSelectCheck: (check) => applySelectionSeed({ name: check.label, kinds: { Elements: check.elements, Conditions: check.conditions } }),
    ...(currentProblemtypeDecl() && currentCaseState() ? { onFreeMotions: showFreeMotions, onPlayMotion: playFreeMotion } : {}),
  }, topologyChecks(model, supportedNodes()));
  qualityPanelEl.style.display = "";
  qualityVisible = true;
  scheduleViewSave();
  document.querySelector('#toolbar button[data-action="quality"]')?.classList.add("active");
}

/** The rigid motions the case's supports leave, with one field per motion added for the animation. */
function showFreeMotions(): FreeMotionsResult | string {
  const decl = currentProblemtypeDecl();
  const state = currentCaseState();
  if (!model || !decl || !state) return t("No case is set up.");
  try {
    const result = freeMotions(model, caseSupports(decl, state));
    const others = (name: string) => !name.startsWith(`${FREE_MOTION_VARIABLE}_`);
    model = { ...model, fields: [...model.fields.filter((f) => others(f.variable)), ...result.fields] };
    fieldInfos = [...fieldInfos.filter((i) => others(i.field.variable)), ...result.fields.map(buildFieldInfo)];
    refreshModeChoices();
    return result;
  } catch (err) {
    return err instanceof Error ? err.message : String(err);
  }
}

function playFreeMotion(variable: string, description: string): void {
  showModePanel();
  setModeOn(false);
  modeState = { ...modeState, vector: variable, frequency: "", motion: description };
  setModeOn(true);
  startModePlayback();
}

/** Nodes the current case fixes, or undefined when it supports nothing. */
function supportedNodes(): Set<number> | undefined {
  const decl = currentProblemtypeDecl();
  const state = currentCaseState();
  if (!model || !decl || !state) return undefined;
  const nodes = new Set<number>();
  for (const a of state.assignments) {
    if (a.enabled === false || decl.conditions.find((c) => c.id === a.conditionId)?.category !== "constraints") continue;
    for (const id of findSubModelPart(model, a.smpPath)?.nodeIds ?? []) nodes.add(id);
  }
  return nodes.size > 0 ? nodes : undefined;
}

/** Take the panel off screen. Nothing else — see LEFT_DOCK. */
function dismissQualityPanel(): void {
  qualityPanelEl.style.display = "none";
  qualityVisible = false;
  scheduleViewSave();
  document
    .querySelector('#toolbar button[data-action="quality"]')
    ?.classList.remove("active");
}

// --- Repair mesh (meshio++ 22.0.0 diagnose + repairLadder) --------------
function modelCellFlags(): { hasSurface: boolean; hasVolume: boolean } {
  if (!model) return { hasSurface: false, hasVolume: false };
  let hasSurface = false;
  let hasVolume = false;
  for (const b of model.blocks) {
    const t = b.vtkCellType;
    if (t === 5 || t === 9 || t === 22 || t === 23 || t === 28) hasSurface = true;
    else if (t === 10 || t === 12 || t === 13 || t === 14 || t === 24 || t === 25 || t === 26 || t === 27 || t === 29) hasVolume = true;
  }
  return { hasSurface, hasVolume };
}

function drawRepairPanel(): void {
  const flags = modelCellFlags();
  repairState = { ...repairState, ...flags };
  renderRepairPanel(repairPanelEl, repairState, {
    onClose: () => hideRepairPanel(),
    onDiagnose: ({ skipIntersections }) => {
      repairState = { ...repairState, skipIntersections, status: "diagnosing", error: undefined };
      drawRepairPanel();
      requestAnalysis({ kind: "diagnose", checkIntersections: !skipIntersections });
    },
    onRepair: ({ fallback, maxHoleSize, skipIntersections }) => {
      repairState = { ...repairState, fallback, maxHoleSize, skipIntersections, status: "repairing", error: undefined };
      drawRepairPanel();
      vscode.postMessage({
        type: "applyOp",
        op: "repairLadder",
        fallback,
        maxHoleSize,
        checkIntersections: !skipIntersections,
      });
    },
    onStep: (step: RepairStepName) => {
      repairState = { ...repairState, status: "repairing", error: undefined };
      drawRepairPanel();
      vscode.postMessage({
        type: "applyOp",
        op: "repairStep",
        step,
      });
    },
    onUndo: () => {
      repairState = { ...repairState, lastResult: null, diagnosis: null, status: "diagnosing" };
      drawRepairPanel();
      vscode.postMessage({ type: "opUndo" });
    },
  });
}

/** After any op settles while a repair run is in flight: report it and re-diagnose. */
function settleRepairAfterOp(state: { canUndo?: boolean }): void {
  if (repairState.status === "repairing") {
    repairState = { ...repairState, lastResult: { message: t("Repair applied. Re-checking the mesh…"), canUndo: !!state.canUndo }, diagnosis: null, status: "diagnosing" };
  } else if (repairState.status === "diagnosing" && !repairState.diagnosis && !repairState.lastResult) {
    return;
  } else {
    return;
  }
  if (repairVisible) {
    drawRepairPanel();
    requestAnalysis({ kind: "diagnose", checkIntersections: !repairState.skipIntersections });
  }
}

function applyDiagnoseResult(msg: { diagnose?: DiagnoseSummary; message?: string; cancelled?: boolean }): void {
  if (msg.cancelled) {
    repairState = { ...repairState, status: "idle" };
  } else if (msg.diagnose) {
    repairState = { ...repairState, status: "ready", diagnosis: msg.diagnose, error: undefined };
  } else {
    repairState = { ...repairState, status: "error", error: msg.message || "Diagnosis failed." };
  }
  if (repairVisible) drawRepairPanel();
}

function toggleRepairPanel(): void {
  if (repairVisible) hideRepairPanel();
  else showRepairPanel();
}

function showRepairPanel(): void {
  closeLeftDockExcept("repairMesh");
  const flags = modelCellFlags();
  if (!model || (!flags.hasSurface && !flags.hasVolume)) {
    repairState = { ...repairState, status: "empty", hasSurface: false, hasVolume: false };
    drawRepairPanel();
  } else {
    repairState = { ...repairState, ...flags, status: repairState.diagnosis ? "ready" : "diagnosing", error: undefined };
    drawRepairPanel();
    if (!repairState.diagnosis) {
      requestAnalysis({ kind: "diagnose", checkIntersections: !repairState.skipIntersections });
    }
  }
  repairPanelEl.style.display = "";
  repairVisible = true;
  document.querySelector('#toolbar button[data-action="repairMesh"]')?.classList.add("active");
}

function dismissRepairPanel(): void {
  repairPanelEl.style.display = "none";
  repairVisible = false;
  document.querySelector('#toolbar button[data-action="repairMesh"]')?.classList.remove("active");
}

function hideRepairPanel(): void {
  dismissRepairPanel();
}

document.getElementById("mesh-mod-repair")?.addEventListener("click", () => {
  showRepairPanel();
});

function hideQualityPanel(): void {
  dismissQualityPanel();
  setQualityHighlight(null);
  setQualityColorBy(null);
}

function setQualityColorBy(metricKey: string | null): void {
  removeLayer(QUALITY_COLOR_ID);
  if (metricKey && model && prepared) {
    const field = (SOLVER_METRIC_KEYS as readonly string[]).includes(metricKey)
      ? computeSolverMetricField(model, metricKey as SolverMetricKey)
      : metricKey === "edgeRatio" || metricKey === "minAngle" || metricKey === "maxAngle"
      ? computeGeometricMetricField(model, metricKey)
      : undefined;
    if (field && field.ids.length > 0) {
      const info = buildFieldInfo(field);
      const cells = collectCells(["Elements"], focusedPane());
      const built = buildDisplayGeometry(prepared, cells, contourAttach(info, "mag", 1));
      if (built) {
        const geometry = backend.createGeometry(built.geometry);
        const coloring = fieldColoringFor(info, {
          colormap: DEFAULT_COLORMAP,
          component: "mag",
          min: info.scalarMin,
          max: info.scalarMax,
        });
        registerGlobalOverlay(
          QUALITY_COLOR_ID,
          () => {
            const prop = backend.createProp();
            prop.setGeometry(geometry);
            prop.setColoring(coloring);
            prop.setStyle({ edgeVisible: false });
            return prop;
          },
          geometry
        );
      }
    }
  }
  render();
}

// Builds (or clears) the red overlay of bad elements for the given metric.
function setQualityHighlight(metricKey: string | null): void {
  removeLayer(QUALITY_HIGHLIGHT_ID);
  if (metricKey && qualityReport && prepared) {
    const m = qualityReport.metrics.find((x) => x.key === metricKey);
    if (m && m.badEntityIds.length > 0) {
      const cells: Cell[] = [];
      for (const id of m.badEntityIds) {
        const c = elementById.get(id);
        if (c) cells.push(c);
      }
      if (cells.length > 0) {
        addLayer(QUALITY_HIGHLIGHT_ID, cells, QUALITY_HIGHLIGHT_COLOR, true);
        if (wireframe) {
          const layer = layers.get(QUALITY_HIGHLIGHT_ID);
          if (layer) styleLayer(layer, { representation: 1 });
        }
      }
    }
  }
  render();
}

/**
 * Steps through one metric's bad elements worst-first (roadmap item 93): the
 * first step in either direction lands on the worst element, then moves along
 * the metric's order. Each step keeps the metric's highlight, frames the
 * element, and fills Inspect with the entity — the goToExtreme shape, driven
 * by quality order instead of field extremes.
 */
function stepWorst(metricKey: string, direction: -1 | 1): void {
  if (!model || !prepared) return;
  const metric = qualityReport?.metrics.find((x) => x.key === metricKey);
  if (!metric) return;
  const order = worstOrder(metric);
  const readout = document.querySelector(`[data-worst-pos="${CSS.escape(metricKey)}"]`);
  if (order.length === 0) {
    if (readout) readout.textContent = `– / ${metric.badEntityIds.length.toLocaleString()}`;
    toast(t("No ordered bad elements for {label}.", { label: metric.label }));
    return;
  }
  const index =
    worstStep?.metricKey === metricKey
      ? Math.min(Math.max(worstStep.index + direction, 0), order.length - 1)
      : 0;
  worstStep = { metricKey, index };
  if (readout) readout.textContent = `${index + 1} / ${order.length.toLocaleString()}`;
  setQualityHighlight(metricKey);
  const id = order[index];
  const cell = elementById.get(id) ?? conditionById.get(id) ?? geometryById.get(id);
  const kind = elementById.has(id) ? "Elements" : conditionById.has(id) ? "Conditions" : "Geometries";
  if (!cell) {
    toast(t("Element {id} is not in the current mesh.", { id }));
    return;
  }
  // Frame the element on its own coordinate bounds.
  let lo: [number, number, number] = [Infinity, Infinity, Infinity];
  let hi: [number, number, number] = [-Infinity, -Infinity, -Infinity];
  for (let k = 0; k < cell.nodeIds.length; k++) {
    const c = coordOfPrep(prepared, cell.nodeIds[k]);
    if (!c) continue;
    for (let a = 0; a < 3; a++) {
      if (c[a] < lo[a]) lo[a] = c[a];
      if (c[a] > hi[a]) hi[a] = c[a];
    }
  }
  if (lo[0] !== Infinity) {
    const pad = 1e-6;
    focusedView().resetCamera([lo[0] - pad, hi[0] + pad, lo[1] - pad, hi[1] + pad, lo[2] - pad, hi[2] + pad]);
  }
  // Fill Inspect with the element, like the field extremes' Go to.
  const idx = getMembershipIndex();
  const fieldKind = PICK_FIELD_KIND[kind];
  inspectSelection = {
    entity: {
      kind: kind === "Geometries" ? "Geometry" : kind === "Conditions" ? "Condition" : "Element",
      id,
      smpPaths: (kind === "Conditions" ? idx.conditions : kind === "Geometries" ? idx.geometries : idx.elements).get(id) ?? [],
      fields: fieldKind ? fieldValuesForEntity(fieldKind, id) : [],
    },
  };
  if (!inspectMode) toggleInspectMode();
  renderInspectUI();
  render();
  if (showNodeIds) requestLabelUpdate();
}

// --- Mesh size ----------------------------------------------------------
function toggleMeshSizePanel(): void {
  if (meshSizeVisible) hideMeshSizePanel();
  else showMeshSizePanel();
}

function showMeshSizePanel(): void {
  if (!model) return;
  closeLeftDockExcept("meshSize");
  if (!meshSizeReport) meshSizeReport = computeMeshSize(model);
  renderMeshSizeUI();
  meshSizePanelEl.style.display = "";
  meshSizeVisible = true;
  scheduleViewSave();
  document.querySelector('[data-action="meshSize"]')?.classList.add("active");
  applyMeshSizeColor();
  applyMeshSizeHighlight();
}

/** Take the panel off screen. Nothing else — see LEFT_DOCK. */
function dismissMeshSizePanel(): void {
  meshSizePanelEl.style.display = "none";
  meshSizeVisible = false;
  scheduleViewSave();
  document.querySelector('[data-action="meshSize"]')?.classList.remove("active");
}

function hideMeshSizePanel(): void {
  dismissMeshSizePanel();
  meshSizeState.color = "none";
  meshSizeState.showSmall = false;
  meshSizeState.showBig = false;
  removeLayer(MESHSIZE_FIELD_ID);
  removeLayer(MESHSIZE_SMALL_ID);
  removeLayer(MESHSIZE_BIG_ID);
  syncPaneDimming();
  eachPane((p) => {
    if (p.clip.active) buildCutCap(p);
  });
  render();
}

function renderMeshSizeUI(): void {
  if (!meshSizeReport) return;
  const state: MeshSizePanelState = {
    color: meshSizeState.color,
    colormap: meshSizeState.colormap,
    showSmall: meshSizeState.showSmall,
    showBig: meshSizeState.showBig,
  };
  renderMeshSizePanel(meshSizePanelEl, meshSizeReport, state, {
    onClose: () => hideMeshSizePanel(),
    onColor: (c) => {
      meshSizeState.color = c;
      renderMeshSizeUI();
      applyMeshSizeColor();
    },
    onColormap: (name) => {
      meshSizeState.colormap = name;
      renderMeshSizeUI();
      applyMeshSizeColor();
    },
    onToggleSmall: () => {
      meshSizeState.showSmall = !meshSizeState.showSmall;
      renderMeshSizeUI();
      applyMeshSizeHighlight();
    },
    onToggleBig: () => {
      meshSizeState.showBig = !meshSizeState.showBig;
      renderMeshSizeUI();
      applyMeshSizeHighlight();
    },
    onFrame: (which) => {
      if (which === "small") {
        meshSizeState.showSmall = true;
      } else {
        meshSizeState.showBig = true;
      }
      renderMeshSizeUI();
      applyMeshSizeHighlight();
      frameLayer(which === "small" ? MESHSIZE_SMALL_ID : MESHSIZE_BIG_ID);
    },
    onWrite: (target: MeshSizeWriteTarget) => {
      // Provenance for the Variables auto-rows (writeMeshSizeFields appends
      // NODAL_H / ELEMENT_H the mesh did not have).
      noteFieldFire({ origin: "Mesh size", expectedKeys: [] });
      vscode.postMessage({ type: "applyOp", op: "writeMeshSizeFields", target });
    },
    onExport: () => {
      if (meshSizeReport) postAnalysisCsv(meshSizeToCsv(meshSizeReport), "meshsize");
    },
  });
}

// Colours the mesh by the nodal / element size field (reusing the contour path).
function applyMeshSizeColor(): void {
  removeLayer(MESHSIZE_FIELD_ID);
  if (meshSizeReport && prepared && model && meshSizeState.color !== "none") {
    const field = meshSizeState.color === "nodal" ? meshSizeReport.nodalH : meshSizeReport.elementSize;
    const info = buildFieldInfo(field);
    const kinds: EntityKind[] | "all" = meshSizeState.color === "element" ? ["Elements"] : "all";
    const built = buildDisplayGeometry(prepared, collectCells(kinds), contourAttach(info), curvedOption());
    if (built) {
      // The geometry is built once; each pane gets its own mapper over it.
      const geometry = backend.createGeometry(built.geometry);
      const coloring = fieldColoringFor(info, {
        colormap: meshSizeState.colormap,
        component: "mag",
        min: info.scalarMin,
        max: info.scalarMax,
      });
      registerGlobalOverlay(
        MESHSIZE_FIELD_ID,
        () => {
          const prop = backend.createProp();
          prop.setGeometry(geometry);
          prop.setColoring(coloring);
          prop.setStyle({ edgeVisible: false });
          return prop;
        },
        geometry
      );
    }
  }
  syncPaneDimming();
  eachPane((p) => {
    if (p.clip.active) buildCutCap(p);
  });
  render();
}

// Red/blue overlays of the IQR-outlier small / large elements.
function applyMeshSizeHighlight(): void {
  removeLayer(MESHSIZE_SMALL_ID);
  removeLayer(MESHSIZE_BIG_ID);
  if (meshSizeReport && prepared) {
    if (meshSizeState.showSmall) {
      addMeshSizeOverlay(MESHSIZE_SMALL_ID, meshSizeReport.smallElementIds, MESHSIZE_SMALL_COLOR);
    }
    if (meshSizeState.showBig) {
      addMeshSizeOverlay(MESHSIZE_BIG_ID, meshSizeReport.bigElementIds, MESHSIZE_BIG_COLOR);
    }
  }
  render();
}

function addMeshSizeOverlay(id: string, ids: number[], color: RGB): void {
  const cells: Cell[] = [];
  for (const eid of ids) {
    const c = elementById.get(eid);
    if (c) cells.push(c);
  }
  if (cells.length === 0) return;
  addLayer(id, cells, color, true);
  const layer = layers.get(id);
  if (wireframe && layer) styleLayer(layer, { representation: 1 });
}

// --- Face normals --------------------------------------------------------

/**
 * Toggles the face-normal arrows.
 *
 * Reuses the quiver arrow glyph verbatim: the anchors are face centroids and
 * the vectors the unit normals, which is exactly the shape quiverGlyphSet
 * already describes. Faces flipped relative to a neighbour get a second, red layer
 * so the defect is visible even in a dense field of arrows.
 */
function toggleNormals(): void {
  normalsVisible = !normalsVisible;
  scheduleViewSave();
  applyNormalsLayer();
}

function applyNormalsLayer(): void {
  removeLayer(NORMALS_LAYER_ID);
  removeLayer(NORMALS_BAD_ID);
  removeLayer(NORMALS_HOLES_ID);
  removeLayer(NORMALS_JUNCTION_ID);
  if (!normalsVisible || !model) {
    messageEl.textContent = "";
    render();
    return;
  }
  if (!normalsReport) normalsReport = computeMeshNormals(model);
  const r = normalsReport;
  if (r.count === 0) {
    messageEl.textContent = t("No surface or volume faces to take normals from.");
    render();
    return;
  }

  // Arrows ~4% of the bounding diagonal, so they read at any model scale.
  const b = model.bounds;
  const diag = Math.hypot(b.max[0] - b.min[0], b.max[1] - b.min[1], b.max[2] - b.min[2]);
  const scale = 0.04 * (diag || 1);
  const points = Float32Array.from(r.centroids);
  const vectors = Float32Array.from(r.normals);
  const magnitudes = new Float32Array(r.count).fill(1); // unit normals

  // Flat-coloured, so the colormap argument is inert — DEFAULT_COLORMAP rather
  // than any pane's, since these arrows are a global overlay.
  const normalsGeometry = backend.createGlyphGeometry(quiverGlyphSet({ points, vectors, magnitudes }, scale));
  const normalsColoring = quiverColoring(getColormap(DEFAULT_COLORMAP).stops, 1, 1, NORMALS_COLOR);
  registerGlobalOverlay(NORMALS_LAYER_ID, () => glyphProp(normalsGeometry, normalsColoring), normalsGeometry);

  // The inverted cells themselves, in red, so they are findable without
  // squinting at arrow directions.
  if (r.inconsistentIds.length > 0) {
    const cells: Cell[] = [];
    for (const id of r.inconsistentIds) {
      const c = elementById.get(id) ?? conditionById.get(id);
      if (c) cells.push(c);
    }
    if (cells.length > 0) addLayer(NORMALS_BAD_ID, cells, NORMALS_BAD_COLOR, true);
  }

  // Where the holes (orange) and the non-manifold junctions (violet) are.
  if (!defectsReport) defectsReport = surfaceDefectsW(model);
  const defects = defectsReport;
  const edgeCells = (edges: [number, number][]): Cell[] =>
    edges.slice(0, DEFECT_EDGE_DRAW_LIMIT).map(([a, b]) => ({
      cellType: VtkCellType.LINE,
      nodeIds: new Int32Array([a, b]),
    }));
  if (defects.boundaryEdges.length > 0) {
    addLayer(NORMALS_HOLES_ID, edgeCells(defects.boundaryEdges), NORMALS_HOLES_COLOR, true);
  }
  if (defects.nonManifoldEdges.length > 0) {
    addLayer(NORMALS_JUNCTION_ID, edgeCells(defects.nonManifoldEdges), NORMALS_JUNCTION_COLOR, true);
  }
  const defectNote =
    defects.boundaryEdges.length > 0 || defects.nonManifoldEdges.length > 0
      ? ` Edges: ${defects.boundaryEdges.length} boundary (orange), ${defects.nonManifoldEdges.length} non-manifold (violet).`
      : "";

  messageEl.textContent =
    (r.inconsistent > 0
      ? `${r.count.toLocaleString()} face normals — ${r.inconsistent} element(s) wound against a neighbour (shown in red).`
      : `${r.count.toLocaleString()} face normals — orientation is consistent.`) + defectNote;
  // The native test above is RELATIVE: it finds faces wound against each other,
  // but says nothing about whether the surface is closed. That second question
  // needs meshio++, which is host-only, so ask for it and append the answer
  // when it arrives (see src/meshAnalysis.ts).
  normalsBaseMessage = messageEl.textContent;
  vscode.postMessage({ type: "meshAnalysis", kind: "watertight" });
  render();
}

/** The synchronous half of the normals line, before watertightness lands. */
let normalsBaseMessage = "";

/**
 * Appends the watertightness counts to the Face-normals line. Counts, not a
 * bare flag: three boundary edges is a pinhole, three thousand is a surface
 * that was never closed.
 */
function applyWatertightResult(msg: {
  summary?: string;
  message?: string;
  report?: { watertight: boolean };
}): void {
  // Only append while the overlay that asked is still up — a reply arriving
  // after the user toggled normals off must not overwrite the status line.
  if (!normalsVisible || !normalsBaseMessage) return;
  const tail = msg.summary ?? msg.message;
  if (!tail) return;
  messageEl.textContent = `${normalsBaseMessage} Surface: ${tail}.`;
}

// --- Field integrals -----------------------------------------------------
//
// The only analysis panel that cannot compute its own answer: dataIntegrate is
// a meshio++ call and the wasm is host-only, so this asks and waits.

let integralVisible = false;
let integralState: IntegralPanelState = {};

function toggleIntegralPanel(): void {
  if (integralVisible) hideIntegralPanel();
  else showIntegralPanel();
}

function showIntegralPanel(): void {
  if (!model) return;
  closeLeftDockExcept("integrals");
  integralPanelEl.style.display = "";
  integralVisible = true;
  scheduleViewSave();
  document.querySelector('[data-action="integrals"]')?.classList.add("active");
  requestIntegrals();
}

/** Take the panel off screen — which for this one is the whole teardown. */
function dismissIntegralPanel(): void {
  integralPanelEl.style.display = "none";
  integralVisible = false;
  scheduleViewSave();
  document.querySelector('[data-action="integrals"]')?.classList.remove("active");
}

function hideIntegralPanel(): void {
  dismissIntegralPanel();
}

/** Ask the host, and show the pending state until it answers. */
function requestIntegrals(): void {
  // Default the axis from the case formulation when the user has not chosen
  // one (roadmap item 44 tail): the formulation names it, the geometry does not.
  if (integralState.revolveAbout === undefined) {
    const st = currentCaseState();
    const decl = currentProblemtypeDecl();
    if (st && decl) integralState.revolveAbout = formulationRevolveAxis(st.problemtypeId, flattenValues(decl, st));
  }
  integralState = { revolveAbout: integralState.revolveAbout };
  renderIntegrals();
  vscode.postMessage({ type: "meshAnalysis", kind: "integrate", ...(integralState.revolveAbout ? { revolveAbout: integralState.revolveAbout } : {}) });
}

function renderIntegrals(): void {
  renderIntegralPanel(integralPanelEl, integralState, {
    onClose: hideIntegralPanel,
    onRefresh: requestIntegrals,
    onRevolve: (axis) => {
      integralState = { revolveAbout: axis };
      requestIntegrals();
    },
    onExport: () => {
      if (integralState.integrals) {
        postAnalysisCsv(integralsToCsv(integralState.integrals), "integrals");
      }
    },
  });
}

/** Post an already-serialized analysis CSV for the host to save (the
 *  menuExportSeries direction: these payloads are kilobytes already held by
 *  the panel, so they never cross back for a host rebuild). */
function postAnalysisCsv(csv: string, suffix: string): void {
  vscode.postMessage({ type: "menuExportAnalysis", csv, suffix });
}

function applyFieldIntegrals(msg: {
  integrals?: FieldIntegral[];
  message?: string;
}): void {
  // A reply that outlived its panel is dropped rather than stashed: the model
  // may have changed under it, and the panel re-asks on open anyway.
  if (!integralVisible) return;
  integralState = { integrals: msg.integrals, message: msg.message, revolveAbout: integralState.revolveAbout };
  renderIntegrals();
}

// --- Streamlines ---------------------------------------------------------
//
// The trace runs on the host (`meshAnalysis` kind "streamlines", the same
// `traceStreamlines` core `mesh_derive` writes to a file), so this side asks,
// waits for the reply that carries its own sequence tag, and draws.

/** Nodal fields a trace can follow: 2 or 3 components. */
function streamlineVariables(): string[] {
  if (!model) return [];
  return model.fields.filter((f) => f.kind === "Nodal" && (f.components === 2 || f.components === 3)).map((f) => f.variable);
}

/** Re-reads the field and part choices from the model, keeping the user's picks where they still exist. */
function refreshStreamlineChoices(): void {
  const variables = streamlineVariables();
  const parts = collectSubModelPartPaths();
  const form = streamlineState.form;
  if (!variables.includes(form.variable)) form.variable = variables[0] ?? "";
  if (!parts.includes(form.part)) form.part = "";
  streamlineState = { ...streamlineState, variables, parts };
  if (streamlineVisible) renderStreamlines();
}

function toggleStreamlinePanel(): void {
  if (streamlineVisible) hideStreamlinePanel();
  else showStreamlinePanel();
}

function showStreamlinePanel(): void {
  if (!model) return;
  closeLeftDockExcept("streamlines");
  streamlinePanelEl.style.display = "";
  streamlineVisible = true;
  scheduleViewSave();
  document.querySelector('[data-action="streamlines"]')?.classList.add("active");
  refreshStreamlineChoices();
  refreshStreamlineSeeds();
}

/** Off screen only: a drawn trace and the form's draft stay for when the panel returns. */
function dismissStreamlinePanel(): void {
  streamlinePanelEl.style.display = "none";
  streamlineVisible = false;
  scheduleViewSave();
  setStreamlinePicking(false);
  removeLayer(STREAMLINE_SEED_LAYER_ID);
  document.querySelector('[data-action="streamlines"]')?.classList.remove("active");
  render();
}

/** The explicit close: also removes the drawn lines. */
function hideStreamlinePanel(): void {
  dismissStreamlinePanel();
  clearStreamlines();
}

function setStreamlinePicking(on: boolean): void {
  if (streamlineState.picking === on) return;
  streamlineState = { ...streamlineState, picking: on };
  if (streamlineVisible) renderStreamlines();
}

function clearStreamlines(): void {
  streamlineSeq += 1; // whatever is still in flight is now stale
  if (streamlineState.busy) vscode.postMessage({ type: "streamlineCancel" });
  streamlineResult = undefined;
  removeLayer(STREAMLINE_LAYER_ID);
  removeLayer(STREAMLINE_SEED_LAYER_ID);
  streamlineState = { ...streamlineState, busy: false, progress: undefined, styleNote: undefined, hasResult: false, summary: undefined, isError: false };
  if (streamlineVisible) renderStreamlines();
  render();
}

/**
 * Analyses run on the PRIMARY mesh from primary-model inputs (SubModelPart
 * paths, seeds, entity ids). With the compare pane focused those inputs would
 * silently address the wrong mesh, so the request is refused with a reason
 * instead of running — the same shape as every other named refusal here.
 */
function compareBlocksAnalysis(): boolean {
  if (comparePaneIndex() === focusedPaneIndex()) {
    toast("Analyses run on the primary mesh — focus another pane first.");
    return true;
  }
  return false;
}

function selectionSeedPoints(): Vec3[] {
  const set = activeSelectionSet();
  if (!model || !set) return [];
  const nodeIndex = new Map<number, number>();
  for (let i = 0; i < model.nodeCount; i++) nodeIndex.set(model.nodeIds[i], i);
  const pts: Vec3[] = [];
  if (set.nodes && set.nodes.length > 0) {
    for (const nid of set.nodes) {
      const i = nodeIndex.get(nid);
      if (i !== undefined) pts.push([model.coords[i * 3], model.coords[i * 3 + 1], model.coords[i * 3 + 2]]);
    }
    return pts;
  }
  const elemSet = new Set(set.kinds.Elements);
  const condSet = new Set(set.kinds.Conditions);
  for (const block of model.blocks) {
    const wanted = block.kind === "Elements" ? elemSet : block.kind === "Conditions" ? condSet : undefined;
    if (!wanted || wanted.size === 0) continue;
    for (let r = 0; r < block.count; r++) {
      if (!wanted.has(block.entityIds[r])) continue;
      let cx = 0, cy = 0, cz = 0, cnt = 0;
      const b = r * block.stride;
      for (let k = 0; k < block.stride; k++) {
        const ni = nodeIndex.get(block.connectivity[b + k]);
        if (ni === undefined) continue;
        cx += model.coords[ni * 3];
        cy += model.coords[ni * 3 + 1];
        cz += model.coords[ni * 3 + 2];
        cnt++;
      }
      if (cnt > 0) pts.push([cx / cnt, cy / cnt, cz / cnt]);
    }
  }
  return pts;
}

function requestStreamlines(): void {
  if (!model || compareBlocksAnalysis()) return;
  const built = buildStreamlineRequest(streamlineState.form, selectionSeedPoints());
  if (!built.ok) {
    streamlineState = { ...streamlineState, busy: false, progress: undefined, summary: built.error, isError: true };
    if (streamlineVisible) renderStreamlines();
    return;
  }
  streamlineSeq += 1;
  streamlineState = { ...streamlineState, busy: true, progress: undefined, styleNote: undefined, summary: "Tracing…", isError: false };
  if (streamlineVisible) renderStreamlines();
  refreshStreamlineSeeds();
  const r = built.request;
  vscode.postMessage({
    type: "meshAnalysis",
    kind: "streamlines",
    traceMode: r.traceMode,
    variable: r.variable,
    seeds: r.seeds,
    direction: r.direction,
    maxSteps: r.maxSteps,
    maxLength: r.maxLength,
    stepFraction: r.stepFraction,
    substepsPerFrame: r.substepsPerFrame,
    releaseCount: r.releaseCount,
    seq: streamlineSeq,
  });
}

/** Asks the host to stop after the current seed; the partial result still arrives under this tag. */
function cancelStreamlines(): void {
  if (!streamlineState.busy) return;
  vscode.postMessage({ type: "streamlineCancel" });
  streamlineState = { ...streamlineState, summary: "Cancelling… (the current seed finishes first)", isError: false };
  if (streamlineVisible) renderStreamlines();
}

/** Seed preview markers: orange spheres where the current draft would seed (capped, view-only). */
function refreshStreamlineSeeds(): void {
  removeLayer(STREAMLINE_SEED_LAYER_ID);
  if (!model || !streamlineVisible) {
    render();
    return;
  }
  const built = buildStreamlineRequest(streamlineState.form, selectionSeedPoints());
  if (!built.ok) {
    render();
    return;
  }
  const pts = previewSeedPoints(built.request.seeds);
  if (!pts || pts.length === 0) {
    render();
    return;
  }
  const shown = pts.slice(0, STREAMLINE_SEED_MARKER_CAP);
  const b = model.bounds;
  const diag = Math.hypot(b.max[0] - b.min[0], b.max[1] - b.min[1], b.max[2] - b.min[2]) || 1;
  const points = new Float32Array(shown.length * 3);
  const radii = new Float32Array(shown.length);
  shown.forEach((p, i) => {
    points[i * 3] = p[0];
    points[i * 3 + 1] = p[1];
    points[i * 3 + 2] = p[2];
    radii[i] = 0.008 * diag;
  });
  const geometry = backend.createGlyphGeometry(sphereGlyphSet({ points, radii }, 1, 12));
  registerGlobalOverlay(STREAMLINE_SEED_LAYER_ID, () => glyphProp(geometry, radiusColoring([1, 0.55, 0.1])), geometry);
  render();
}

/** Fills the plane fields from the focused pane's clip plane position and span. */
function useClipPlaneForSeeds(): void {
  if (!model) return;
  const form = streamlineState.form;
  const nu = Number(form.planeNu);
  const nv = Number(form.planeNv);
  try {
    const seeds = planeSeedsFromClip(
      model.bounds,
      focusedPane().clip,
      Number.isInteger(nu) && nu >= 1 ? nu : 5,
      Number.isInteger(nv) && nv >= 1 ? nv : 5
    );
    if (seeds.kind !== "plane") return;
    form.planeOrigin = formatVec3(seeds.origin);
    form.planeU = formatVec3(seeds.u);
    form.planeV = formatVec3(seeds.v);
    streamlineState = { ...streamlineState, summary: undefined, isError: false };
  } catch (err) {
    streamlineState = { ...streamlineState, summary: err instanceof Error ? err.message : String(err), isError: true };
  }
  renderStreamlines();
  refreshStreamlineSeeds();
}

function renderStreamlines(): void {
  const uiState: StreamlinePanelState = {
    ...streamlineState,
    hasTimeline: timelineFrameCount > 1,
    hasSelection: selectionSeedPoints().length > 0,
  };
  renderStreamlinePanel(streamlinePanelEl, uiState, {
    onClose: hideStreamlinePanel,
    onSeedKind: (kind: StreamSeedKind) => {
      streamlineState.form.seedKind = kind;
      if (kind !== "points") streamlineState = { ...streamlineState, picking: false };
      renderStreamlines();
      refreshStreamlineSeeds();
    },
    onTraceMode: (mode) => {
      streamlineState.form.traceMode = mode;
      renderStreamlines();
    },
    onTrace: requestStreamlines,
    onCancel: cancelStreamlines,
    onClear: clearStreamlines,
    onTogglePick: () => setStreamlinePicking(!streamlineState.picking),
    onStyle: (style: StreamlineStyle) => {
      streamlineState = { ...streamlineState, style, styleNote: undefined };
      renderStreamlines();
      applyStreamlineLayer();
    },
    onUseClipPlane: useClipPlaneForSeeds,
    onExport: () => {
      const built = buildStreamlineRequest(streamlineState.form, selectionSeedPoints());
      if (!built.ok) {
        streamlineState = { ...streamlineState, summary: built.error, isError: true };
        renderStreamlines();
        return;
      }
      vscode.postMessage({ type: "menuExportDerived", derive: { kind: "streamlines", ...built.request } });
    },
  });
}

/** Draws the stored polylines as lines or tubes: one overlay in every pane, coloured by speed. */
/** The line a Plots profile samples, and the hovered position on it (roadmap item 118). */
function setPlotProfileLine(line: [number, number, number][] | undefined, cursor?: [number, number, number]): void {
  const next = line ? { line, cursor } : undefined;
  if (JSON.stringify(next) === JSON.stringify(plotProfile)) return;
  plotProfile = next;
  applyPlotProfileLayer();
}

function applyPlotProfileLayer(): void {
  removeLayer(PLOT_PROFILE_LINE_ID);
  removeLayer(PLOT_PROFILE_CURSOR_ID);
  // Read by the browser check: which parts of the profile overlay are drawn.
  renderRoot.dataset.plotProfile = plotProfile && model ? (plotProfile.cursor ? "line+cursor" : "line") : "";
  if (!plotProfile || !model) {
    render();
    return;
  }
  const overlay = (id: string, geometry: ReturnType<typeof backend.createGeometry>, style: PropStyle) =>
    registerGlobalOverlay(
      id,
      () => {
        const prop = backend.createProp();
        prop.setGeometry(geometry);
        prop.setStyle(style);
        return prop;
      },
      geometry
    );
  const { line, cursor } = plotProfile;
  const lines = new Uint32Array((line.length - 1) * 3);
  for (let i = 1; i < line.length; i++) lines.set([2, i - 1, i], (i - 1) * 3);
  overlay(PLOT_PROFILE_LINE_ID, backend.createGeometry({ points: Float32Array.from(line.flat()), lines }), { color: PROBE_COLOR, lineWidth: 3 });
  if (cursor) overlay(PLOT_PROFILE_CURSOR_ID, backend.createGeometry({ points: Float32Array.from(cursor), verts: Uint32Array.of(1, 0) }), { color: PROBE_COLOR, pointSize: 12 });
  render();
}

function applyStreamlineLayer(): void {
  removeLayer(STREAMLINE_LAYER_ID);
  const r = streamlineResult;
  if (!r) {
    render();
    return;
  }
  let lo = Infinity;
  let hi = -Infinity;
  for (const s of r.speed) {
    if (s < lo) lo = s;
    if (s > hi) hi = s;
  }
  const style = streamlineState.style;
  const coloring = fieldColoring(getColormap(DEFAULT_COLORMAP).stops, { min: lo, max: hi }, "point");
  if (style.mode === "tubes" && model) {
    // Tubes are generated geometry over the same arrays; anything the tube
    // budget refuses falls back to lines with the reason on the panel.
    const b = model.bounds;
    const diag = Math.hypot(b.max[0] - b.min[0], b.max[1] - b.min[1], b.max[2] - b.min[2]) || 1;
    try {
      const tubes = buildStreamlineTubes(r.points, r.lines, r.speed, {
        radius: style.tubeRadiusFraction * diag,
        sides: style.tubeSides,
      });
      const geometry = backend.createGeometry(tubes);
      registerGlobalOverlay(
        STREAMLINE_LAYER_ID,
        () => {
          const prop = backend.createProp();
          prop.setGeometry(geometry);
          prop.setColoring(coloring);
          prop.setStyle({ representation: 2 });
          return prop;
        },
        geometry
      );
      render();
      return;
    } catch (err) {
      streamlineState = {
        ...streamlineState,
        styleNote: `${err instanceof Error ? err.message : String(err)} Showing lines.`,
      };
      if (streamlineVisible) renderStreamlines();
    }
  }
  const geometry = backend.createGeometry({
    points: r.points,
    lines: r.lines,
    pointScalars: { name: "speed", values: r.speed },
  });
  const lineWidth = style.mode === "lines" ? style.lineWidth : 2.5;
  registerGlobalOverlay(
    STREAMLINE_LAYER_ID,
    () => {
      const prop = backend.createProp();
      prop.setGeometry(geometry);
      prop.setColoring(coloring);
      prop.setStyle({ lineWidth });
      return prop;
    },
    geometry
  );
  render();
}

function applyStreamlineResult(msg: {
  seq?: number;
  message?: string;
  summary?: string;
  streamlines?: { points: ArrayLike<number>; lines: ArrayLike<number>; speed: ArrayLike<number>; lineCount: number };
}): void {
  // A reply that outlived its request (or the panel and its drawing) is dropped.
  if (!streamlineVisible && !streamlineState.hasResult) return;
  if (msg.seq !== undefined && msg.seq !== streamlineSeq) return;
  const sl = msg.streamlines;
  if (!sl) {
    streamlineState = { ...streamlineState, busy: false, summary: msg.message ?? "The trace could not run.", isError: true };
    if (streamlineVisible) renderStreamlines();
    return;
  }
  if (sl.lineCount === 0) {
    streamlineResult = undefined;
    removeLayer(STREAMLINE_LAYER_ID);
    render();
  } else {
    streamlineResult = { points: Float32Array.from(sl.points), lines: Uint32Array.from(sl.lines), speed: Float32Array.from(sl.speed) };
    applyStreamlineLayer();
  }
  streamlineState = { ...streamlineState, busy: false, progress: undefined, hasResult: sl.lineCount > 0, summary: msg.summary, isError: sl.lineCount === 0 };
  if (streamlineVisible) renderStreamlines();
}

/** Live per-seed progress from the worker; a tag older than the current request is dropped. */
function applyStreamlineProgress(msg: { seq?: number; done?: number; total?: number }): void {
  if (!streamlineVisible) return;
  if (msg.seq !== undefined && msg.seq !== streamlineSeq) return;
  if (typeof msg.done !== "number" || typeof msg.total !== "number") return;
  streamlineState = {
    ...streamlineState,
    progress: { done: msg.done, total: msg.total },
    summary: `Tracing… ${msg.done}/${msg.total} seeds`,
    isError: false,
  };
  renderStreamlines();
}

// --- Flow balance --------------------------------------------------------
//
// Signed flux and pressure through named boundaries, computed on the host
// (`meshAnalysis` kind "flowBalance", the same core MCP `mesh_flow_balance`
// calls). It follows the timeline the way the probe and streamlines do: a new
// frame re-asks, and a reply carrying an older sequence tag is dropped.

/** Nodal vector and scalar fields the balance can read. */
function refreshFlowChoices(): void {
  const fields = model?.fields.filter((f) => f.kind === "Nodal") ?? [];
  const vectors = fields.filter((f) => f.components === 2 || f.components === 3).map((f) => f.variable);
  const scalars = fields.filter((f) => f.components === 1).map((f) => f.variable);
  const parts = collectSubModelPartPaths();
  const form = flowState.form;
  // Keep the user's picks where they still exist; otherwise prefer Kratos' own names.
  if (!vectors.includes(form.velocity)) form.velocity = vectors.includes("VELOCITY") ? "VELOCITY" : "";
  if (!scalars.includes(form.pressure)) form.pressure = scalars.includes("PRESSURE") ? "PRESSURE" : "";
  for (const s of form.sections) if (!parts.includes(s.part)) s.part = "";
  flowState = { ...flowState, vectors, scalars, parts };
  if (flowVisible) renderFlow();
}

function toggleFlowPanel(): void {
  if (flowVisible) hideFlowPanel();
  else showFlowPanel();
}

function showFlowPanel(): void {
  if (!model) return;
  closeLeftDockExcept("flowBalance");
  flowPanelEl.style.display = "";
  flowVisible = true;
  scheduleViewSave();
  document.querySelector('[data-action="flowBalance"]')?.classList.add("active");
  refreshFlowChoices();
  // An answer kept across a dismissal belongs to the frame it was asked of.
  if (flowState.result) requestFlowBalance();
}

/** Off screen only: the draft and the last answer stay for when the panel returns. */
function dismissFlowPanel(): void {
  flowPanelEl.style.display = "none";
  flowVisible = false;
  scheduleViewSave();
  document.querySelector('[data-action="flowBalance"]')?.classList.remove("active");
}

/** The explicit close: also forgets the answer, so a re-open does not show stale numbers. */
function hideFlowPanel(): void {
  dismissFlowPanel();
  flowSeq += 1; // whatever is still in flight is now stale
  vscode.postMessage({ type: "flowSeriesCancel" });
  vscode.postMessage({ type: "meshAnalysisCancel", kind: "flowBalance" });
  flowState = { ...flowState, busy: false, result: undefined, summary: undefined, isError: false, series: undefined, seriesProgress: undefined, seriesMessage: undefined, seriesHistoryNote: undefined };
}

function requestFlowBalance(): void {
  if (!model || compareBlocksAnalysis()) return;
  const built = buildFlowBalanceRequest(flowState.form);
  if (!built.ok) {
    flowState = { ...flowState, busy: false, result: undefined, summary: built.error, isError: true };
    if (flowVisible) renderFlow();
    return;
  }
  flowSeq += 1;
  flowState = { ...flowState, busy: true, summary: "Computing…", isError: false };
  if (flowVisible) renderFlow();
  vscode.postMessage({ type: "meshAnalysis", kind: "flowBalance", flow: built.spec, seq: flowSeq });
}

/** The whole series at once ("All steps"): walked host-side one model at a time. */
function requestFlowSeries(): void {
  if (!model || compareBlocksAnalysis()) return;
  const built = buildFlowBalanceRequest(flowState.form);
  if (!built.ok) {
    flowState = { ...flowState, series: undefined, seriesProgress: undefined, seriesMessage: built.error, seriesHistoryNote: undefined };
    if (flowVisible) renderFlow();
    return;
  }
  flowState = { ...flowState, series: undefined, seriesProgress: { done: 0, total: 0, label: "" }, seriesMessage: undefined, seriesHistoryNote: undefined };
  if (flowVisible) renderFlow();
  vscode.postMessage({ type: "flowSeries", flow: built.spec });
}

// --- Recovered flux (roadmap item 45) -------------------------------------
//
// A traction recovered from nodal reactions on a SubModelPart's faces, computed on the host
// (`meshAnalysis` kind "recoverFlux", the core behind MCP `mesh_recover_flux`) and held HERE as a
// display-only nodal field (`recoveredField`), never in the model.

function refreshRecoverChoices(): void {
  const loads = model?.fields.filter((f) => f.kind === "Nodal").map((f) => f.variable) ?? [];
  const parts = collectSubModelPartPaths();
  let { part, variable } = recoverState;
  if (!parts.includes(part)) part = "";
  if (!loads.includes(variable)) variable = loads.includes("REACTION") ? "REACTION" : loads.includes("REACTION_FLUX") ? "REACTION_FLUX" : "";
  recoverState = { ...recoverState, parts, loads, part, variable };
  if (recoverVisible) renderRecover();
}

function toggleRecoverPanel(): void {
  if (recoverVisible) hideRecoverPanel();
  else showRecoverPanel();
}

function showRecoverPanel(): void {
  if (!model) return;
  closeLeftDockExcept("recoverFlux");
  recoverPanelEl.style.display = "";
  recoverVisible = true;
  document.querySelector('[data-action="recoverFlux"]')?.classList.add("active");
  refreshRecoverChoices();
}

/** Off screen only; the recovered field is dropped by the next rebuild unless the panel is open. */
function dismissRecoverPanel(): void {
  recoverPanelEl.style.display = "none";
  recoverVisible = false;
  document.querySelector('[data-action="recoverFlux"]')?.classList.remove("active");
}

function hideRecoverPanel(): void {
  dismissRecoverPanel();
  recoverSeq += 1;
  vscode.postMessage({ type: "meshAnalysisCancel", kind: "recoverFlux" });
  clearRecoveredField();
}

/** Drops the derived field; any pane colouring by it falls back to a real field. */
function clearRecoveredField(): void {
  const had = recoveredField;
  recoveredField = undefined;
  recoverState = { ...recoverState, busy: false, report: undefined, summary: undefined, isError: false };
  if (recoverVisible) renderRecover();
  if (!had || !model) return;
  fieldInfos = fieldInfos.filter((i) => !i.recovered);
  eachPane((p) => {
    const infos = scopeInfos(p);
    if (!infos.some((i) => i.key === p.field.selectedKey)) {
      p.field.selectedKey = infos[0]?.key ?? "";
      resetFieldStateForSelection(p);
    }
  });
  if (fieldVisible) renderFieldPanelUI();
  applyFieldModeAll();
}

function requestRecoverFlux(): void {
  if (!model || compareBlocksAnalysis()) return;
  const s = recoverState;
  if (!s.part || !s.variable) {
    recoverState = { ...s, busy: false, summary: "Choose the SubModelPart of faces and the reaction field.", isError: true };
    if (recoverVisible) renderRecover();
    return;
  }
  recoverSeq += 1;
  recoverState = { ...s, busy: true, summary: "Computing…", isError: false };
  if (recoverVisible) renderRecover();
  vscode.postMessage({ type: "meshAnalysis", kind: "recoverFlux", part: s.part, variable: s.variable, output: s.output.trim() || undefined, seq: recoverSeq });
}

function renderRecover(): void {
  renderRecoverFluxPanel(recoverPanelEl, recoverState, {
    onClose: hideRecoverPanel,
    onCompute: requestRecoverFlux,
    onClear: clearRecoveredField,
  });
}

function applyRecoverFluxResult(msg: { seq?: number; cancelled?: boolean; message?: string; recovered?: { field: FieldData; report: RecoverFluxReport } }): void {
  if (msg.seq !== undefined && msg.seq !== recoverSeq) return;
  if (msg.cancelled) {
    recoverState = { ...recoverState, busy: false, summary: recoverState.report ? recoverState.summary : undefined, isError: false };
    if (recoverVisible) renderRecover();
    return;
  }
  if (!recoverVisible) return;
  if (!msg.recovered || !model) {
    recoverState = { ...recoverState, busy: false, summary: msg.message ?? "The recovery could not run.", isError: true };
    renderRecover();
    return;
  }
  const { field, report } = msg.recovered;
  // Typed arrays survive structured clone, but be defensive about plain arrays.
  recoveredField = { ...field, ids: Int32Array.from(field.ids), values: Float64Array.from(field.values) };
  const info = buildFieldInfo(recoveredField);
  info.recovered = true;
  fieldInfos = [...fieldInfos.filter((i) => i.key !== info.key), info];
  recoverState = { ...recoverState, busy: false, report, summary: undefined, isError: false };
  renderRecover();
  focusVariableField(info.key);
}

// --- Section resultant & stress linearisation (roadmap item 53, viewer half) ---

function parseVec3Inputs(v: [string, string, string]): [number, number, number] | undefined {
  const nums = v.map((s) => Number(s.trim()));
  if (nums.some((n) => !Number.isFinite(n))) return undefined;
  return [nums[0], nums[1], nums[2]];
}

function refreshSectionResultantChoices(): void {
  const tensors = model?.fields
    .filter((f) => (f.kind === "Nodal" || f.kind === "Elemental") && (f.components === 4 || f.components === 6 || f.components === 9))
    .map((f) => f.variable) ?? [];
  const nodalTensors = model?.fields
    .filter((f) => f.kind === "Nodal" && (f.components === 4 || f.components === 6 || f.components === 9))
    .map((f) => f.variable) ?? [];
  const vectors = model?.fields
    .filter((f) => f.kind === "Elemental" || f.kind === "Nodal")
    .map((f) => f.variable) ?? [];
  let { stressField, sectionForceField, sectionMomentField, linField } = sectionResultantState;
  if (!tensors.includes(stressField)) stressField = tensors.find((v) => /STRESS|CAUCHY|PK2/i.test(v)) ?? tensors[0] ?? "";
  if (!nodalTensors.includes(linField)) linField = nodalTensors.find((v) => /STRESS|CAUCHY/i.test(v)) ?? nodalTensors[0] ?? "";
  if (!vectors.includes(sectionForceField)) sectionForceField = vectors.find((v) => /FORCE/i.test(v)) ?? "";
  if (!vectors.includes(sectionMomentField)) sectionMomentField = vectors.find((v) => /MOMENT/i.test(v)) ?? "";
  sectionResultantState = {
    ...sectionResultantState,
    tensorFields: sectionResultantState.mode === "linearize" ? nodalTensors : tensors,
    vectorFields: vectors,
    stressField,
    sectionForceField,
    sectionMomentField,
    linField,
  };
  if (sectionResultantVisible) renderSectionResultant();
}

function toggleSectionResultantPanel(): void {
  if (sectionResultantVisible) hideSectionResultantPanel();
  else showSectionResultantPanel();
}

function showSectionResultantPanel(): void {
  if (!model) return;
  closeLeftDockExcept("sectionResultant");
  sectionResultantPanelEl.style.display = "";
  sectionResultantVisible = true;
  document.querySelector('[data-action="sectionResultant"]')?.classList.add("active");
  refreshSectionResultantChoices();
}

function dismissSectionResultantPanel(): void {
  sectionResultantPanelEl.style.display = "none";
  sectionResultantVisible = false;
  document.querySelector('[data-action="sectionResultant"]')?.classList.remove("active");
}

function hideSectionResultantPanel(): void {
  dismissSectionResultantPanel();
  sectionResultantSeq += 1;
  vscode.postMessage({ type: "meshAnalysisCancel", kind: "sectionResultant" });
  vscode.postMessage({ type: "meshAnalysisCancel", kind: "linearizeStress" });
}

function renderSectionResultant(): void {
  renderSectionResultantPanel(sectionResultantPanelEl, sectionResultantState, {
    onClose: hideSectionResultantPanel,
    onModeChange: (mode) => {
      sectionResultantState = { ...sectionResultantState, mode, summary: undefined, isError: false };
      refreshSectionResultantChoices();
    },
    onUseClipPlane: () => {
      const p = focusedPane();
      const o = p.clipPlane.getOrigin();
      const n = p.clipPlane.getNormal();
      sectionResultantState = {
        ...sectionResultantState,
        origin: [String(o[0]), String(o[1]), String(o[2])],
        normal: [String(n[0]), String(n[1]), String(n[2])],
      };
      renderSectionResultant();
    },
    onCompute: requestSectionResultant,
    onExportCsv: () => {
      if (sectionResultantState.mode === "resultant" && sectionResultantState.resultantReport) {
        postAnalysisCsv(sectionResultantToCsv(sectionResultantState.resultantReport), "section-resultant");
      } else if (sectionResultantState.mode === "linearize" && sectionResultantState.linearizeReport) {
        postAnalysisCsv(stressLinearizationToCsv(sectionResultantState.linearizeReport), "stress-linearisation");
      }
    },
  });
}

function requestSectionResultant(): void {
  if (!model || compareBlocksAnalysis()) return;
  const s = sectionResultantState;
  if (s.mode === "resultant") {
    const origin = parseVec3Inputs(s.origin);
    const normal = parseVec3Inputs(s.normal);
    if (!origin || !normal) {
      sectionResultantState = { ...s, busy: false, summary: "Origin and normal must be valid 3D coordinates.", isError: true };
      renderSectionResultant();
      return;
    }
    const hasRef = s.referencePoint.some((c) => c.trim() !== "");
    const refPt = hasRef ? parseVec3Inputs(s.referencePoint) : undefined;
    if (hasRef && !refPt) {
      sectionResultantState = { ...s, busy: false, summary: "Reference point must be blank or three numbers.", isError: true };
      renderSectionResultant();
      return;
    }
    if (s.sourceMode === "solidStress" && !s.stressField) {
      sectionResultantState = { ...s, busy: false, summary: "Choose a stress tensor field.", isError: true };
      renderSectionResultant();
      return;
    }
    if (s.sourceMode === "sectionForces" && !s.sectionForceField) {
      sectionResultantState = { ...s, busy: false, summary: "Choose a section force field.", isError: true };
      renderSectionResultant();
      return;
    }
    sectionResultantSeq += 1;
    sectionResultantState = { ...s, busy: true, summary: "Computing…", isError: false, resultantReport: undefined };
    renderSectionResultant();
    vscode.postMessage({
      type: "meshAnalysis",
      kind: "sectionResultant",
      seq: sectionResultantSeq,
      sectionResultant: {
        origin,
        normal,
        referencePoint: refPt,
        ...(s.sourceMode === "solidStress"
          ? { stressField: s.stressField }
          : { sectionForceField: s.sectionForceField, sectionMomentField: s.sectionMomentField || undefined }),
      },
    });
  } else {
    const a = parseVec3Inputs(s.p0);
    const b = parseVec3Inputs(s.p1);
    const samples = Math.max(3, Math.round(Number(s.samples) || 101));
    if (!a || !b) {
      sectionResultantState = { ...s, busy: false, summary: "Path endpoints A and B must be valid 3D coordinates.", isError: true };
      renderSectionResultant();
      return;
    }
    if (!s.linField) {
      sectionResultantState = { ...s, busy: false, summary: "Choose a Nodal stress tensor field.", isError: true };
      renderSectionResultant();
      return;
    }
    sectionResultantSeq += 1;
    sectionResultantState = { ...s, busy: true, summary: "Computing…", isError: false, linearizeReport: undefined };
    renderSectionResultant();
    vscode.postMessage({
      type: "meshAnalysis",
      kind: "linearizeStress",
      seq: sectionResultantSeq,
      linearizeStress: { points: [a, b], variable: s.linField, samples },
    });
  }
}

function applySectionResultantResult(msg: { seq?: number; cancelled?: boolean; message?: string; report?: SectionResultantReport }): void {
  if (msg.seq !== undefined && msg.seq !== sectionResultantSeq) return;
  if (msg.cancelled) {
    sectionResultantState = { ...sectionResultantState, busy: false, isError: false };
    if (sectionResultantVisible) renderSectionResultant();
    return;
  }
  if (!sectionResultantVisible) return;
  if (!msg.report) {
    sectionResultantState = { ...sectionResultantState, busy: false, summary: msg.message ?? "Section resultant failed.", isError: true };
    renderSectionResultant();
    return;
  }
  sectionResultantState = { ...sectionResultantState, busy: false, resultantReport: msg.report, summary: undefined, isError: false };
  renderSectionResultant();
}

function applyLinearizeStressResult(msg: { seq?: number; cancelled?: boolean; message?: string; report?: StressLinearizationReport }): void {
  if (msg.seq !== undefined && msg.seq !== sectionResultantSeq) return;
  if (msg.cancelled) {
    sectionResultantState = { ...sectionResultantState, busy: false, isError: false };
    if (sectionResultantVisible) renderSectionResultant();
    return;
  }
  if (!sectionResultantVisible) return;
  if (!msg.report) {
    sectionResultantState = { ...sectionResultantState, busy: false, summary: msg.message ?? "Stress linearisation failed.", isError: true };
    renderSectionResultant();
    return;
  }
  sectionResultantState = { ...sectionResultantState, busy: false, linearizeReport: msg.report, summary: undefined, isError: false };
  renderSectionResultant();
}

// --- Load-case combination & envelopes (roadmap item 54) --------------------

function toggleCombinePanel(): void {
  if (combineVisible) hideCombinePanel();
  else showCombinePanel();
}

function showCombinePanel(): void {
  if (!model) return;
  closeLeftDockExcept("loadCombine");
  combinePanelEl.style.display = "";
  combineVisible = true;
  document.querySelector('[data-action="loadCombine"]')?.classList.add("active");
  renderCombine();
}

function dismissCombinePanel(): void {
  combinePanelEl.style.display = "none";
  combineVisible = false;
  document.querySelector('[data-action="loadCombine"]')?.classList.remove("active");
}

function hideCombinePanel(): void {
  dismissCombinePanel();
  combineSeq += 1;
  vscode.postMessage({ type: "meshAnalysisCancel", kind: "loadCombine" });
}

function clearCombineOverlay(): void {
  if (combineDerivedFields.length === 0) return;
  const dropKeys = new Set(combineDerivedFields.map((f) => `${f.kind}:${f.variable}`));
  combineDerivedFields = [];
  combineLive = undefined;
  combineState = { ...combineState, hasOverlay: false, linearityWarnings: [], summary: undefined, isError: false };
  fieldInfos = [...fieldInfos.filter((i) => !dropKeys.has(i.key)), ...combineReplaced];
  combineReplaced = [];
  eachPane((p) => {
    const infos = scopeInfos(p);
    if (!infos.some((i) => i.key === p.field.selectedKey)) {
      p.field.selectedKey = infos[0]?.key ?? "";
      resetFieldStateForSelection(p);
    }
  });
  if (fieldVisible) renderFieldPanelUI();
  applyFieldModeAll();
  if (combineVisible) renderCombine();
}

function setCombinePickedPath(paths: string[]): void {
  if (!paths.length) return;
  const picked = paths[0];
  if (combineState.mode === "combine") {
    const def = combineState.combinations[combineState.activeIndex];
    if (def && def.terms[combineBrowseRow]) {
      def.terms[combineBrowseRow].path = picked;
    }
  } else {
    const def = combineState.envelopes[combineState.activeIndex];
    if (def && def.sources[combineBrowseRow]) {
      def.sources[combineBrowseRow].path = picked;
      delete def.sources[combineBrowseRow].combination;
    }
  }
  scheduleViewSave();
  if (combineVisible) renderCombine();
}

/** What the term results were loaded from: a change here needs a new evaluation. */
function combineKey(): string | undefined {
  const def = combineState.mode === "combine" ? combineState.combinations[combineState.activeIndex] : undefined;
  return def && JSON.stringify([def.name, def.fields ?? [], def.terms.map((t) => [t.path, t.frame ?? null])]);
}

/** Holds each pane's colour range so the colours stay comparable during a drag. */
function holdCombineRange(): void {
  if (combineHeld.length > 0) return;
  const keys = new Set(combineDerivedFields.map((f) => `${f.kind}:${f.variable}`));
  eachPane((pane) => {
    if (pane.field.rangeOverride || !keys.has(pane.field.selectedKey)) return;
    const info = resolvedFieldInfo(pane);
    if (!info) return;
    pane.field.rangeOverride = [...rangeForComponent(info, currentComponent(pane))];
    combineHeld.push(pane);
  });
}

function applyCombineFactors(): void {
  combineFrame = undefined;
  const def = combineState.combinations[combineState.activeIndex];
  if (!combineLive || combineLive.key !== combineKey() || !def) return;
  combineDerivedFields = combineLive.evaluate(def.terms.map((t) => t.factor));
  const infos = new Map(combineDerivedFields.map((f) => [`${f.kind}:${f.variable}`, f]));
  fieldInfos = fieldInfos.map((old) => {
    const field = infos.get(old.key);
    if (!field) return old;
    const info = buildFieldInfo(field);
    info.recovered = true;
    info.derivedNote = COMBINED_NOTE;
    return info;
  });
  if (fieldVisible) renderFieldPanelUI();
  applyFieldModeAll();
}

function releaseCombineRange(): void {
  if (combineFrame !== undefined) cancelAnimationFrame(combineFrame);
  applyCombineFactors();
  for (const pane of combineHeld) pane.field.rangeOverride = undefined;
  combineHeld = [];
  if (fieldVisible) renderFieldPanelUI();
  applyFieldModeAll();
  scheduleViewSave();
}

function renderCombine(): void {
  combineState.live = !!combineLive && combineLive.key === combineKey();
  renderCombinePanel(combinePanelEl, combineState, {
    onClose: hideCombinePanel,
    onModeChange: (mode) => {
      combineState = { ...combineState, mode, activeIndex: 0, summary: undefined, isError: false };
      renderCombine();
    },
    onSelectIndex: (idx) => {
      combineState = { ...combineState, activeIndex: idx, summary: undefined, isError: false };
      renderCombine();
    },
    onNew: () => {
      if (combineState.mode === "combine") {
        const n = combineState.combinations.length + 1;
        combineState.combinations.push({ name: `Combo ${n}`, terms: [{ path: "", factor: 1 }] });
        combineState.activeIndex = combineState.combinations.length - 1;
      } else {
        const n = combineState.envelopes.length + 1;
        combineState.envelopes.push({ name: `Envelope ${n}`, mode: "max", sources: [{ path: "" }] });
        combineState.activeIndex = combineState.envelopes.length - 1;
      }
      scheduleViewSave();
      renderCombine();
    },
    onDelete: () => {
      const list = combineState.mode === "combine" ? combineState.combinations : combineState.envelopes;
      if (list.length === 0) return;
      list.splice(combineState.activeIndex, 1);
      combineState.activeIndex = Math.max(0, combineState.activeIndex - 1);
      scheduleViewSave();
      renderCombine();
    },
    onBrowseFile: (rowIdx) => {
      combineBrowseRow = rowIdx;
      vscode.postMessage({ type: "pickMergeMesh", target: "loadCombine" });
    },
    onEvaluate: requestLoadCombine,
    onClear: clearCombineOverlay,
    onChanged: () => scheduleViewSave(),
    onSlideStart: holdCombineRange,
    onSlide: () => {
      if (combineFrame === undefined) combineFrame = requestAnimationFrame(applyCombineFactors);
    },
    onSlideEnd: releaseCombineRange,
  });
}

function requestLoadCombine(): void {
  if (!model || compareBlocksAnalysis()) return;
  if (combineState.mode === "combine") {
    const def = combineState.combinations[combineState.activeIndex];
    if (!def || def.terms.some((t) => !t.path.trim())) {
      combineState = { ...combineState, busy: false, summary: "Provide a result file path for every term.", isError: true };
      renderCombine();
      return;
    }
    combineSeq += 1;
    combineState = { ...combineState, busy: true, summary: "Evaluating…", isError: false, linearityWarnings: [] };
    renderCombine();
    vscode.postMessage({
      type: "meshAnalysis",
      kind: "loadCombine",
      seq: combineSeq,
      loadCombine: { mode: "combine", def, keepTerms: true },
    });
  } else {
    const def = combineState.envelopes[combineState.activeIndex];
    if (!def || def.sources.some((s) => !s.path?.trim() && !s.combination?.trim())) {
      combineState = { ...combineState, busy: false, summary: "Provide a file path or combination name for every source.", isError: true };
      renderCombine();
      return;
    }
    combineSeq += 1;
    combineState = { ...combineState, busy: true, summary: "Evaluating…", isError: false, linearityWarnings: [] };
    renderCombine();
    vscode.postMessage({
      type: "meshAnalysis",
      kind: "loadCombine",
      seq: combineSeq,
      loadCombine: { mode: "envelope", def, combinations: combineState.combinations },
    });
  }
}

function applyLoadCombineResult(msg: {
  seq?: number;
  cancelled?: boolean;
  message?: string;
  loadCombineResult?: CombineResult | EnvelopeResult;
}): void {
  if (msg.seq !== undefined && msg.seq !== combineSeq) return;
  if (msg.cancelled) {
    combineState = { ...combineState, busy: false, isError: false };
    if (combineVisible) renderCombine();
    return;
  }
  if (!combineVisible) return;
  const res = msg.loadCombineResult;
  if (!res || !model) {
    combineState = { ...combineState, busy: false, summary: msg.message ?? "Load-case evaluation failed.", isError: true };
    renderCombine();
    return;
  }
  const prevKeys = new Set(combineDerivedFields.map((f) => `${f.kind}:${f.variable}`));
  const rawFields = "governingFields" in res ? [...res.fields, ...res.governingFields] : res.fields;
  const terms = "governingFields" in res ? undefined : res.termFields;
  combineDerivedFields = rawFields.map((f) => ({
    ...f,
    ids: Int32Array.from(f.ids),
    values: Float64Array.from(f.values),
  }));
  const newInfos = combineDerivedFields.map((f) => {
    const info = buildFieldInfo(f);
    info.recovered = true;
    info.derivedNote = COMBINED_NOTE;
    return info;
  });
  const newKeys = new Set(newInfos.map((i) => i.key));
  const restored = combineReplaced.filter((i) => !newKeys.has(i.key));
  const replaced = fieldInfos.filter((i) => !prevKeys.has(i.key) && newKeys.has(i.key));
  combineReplaced = [...combineReplaced.filter((i) => newKeys.has(i.key)), ...replaced];
  fieldInfos = [
    ...fieldInfos.filter((i) => !prevKeys.has(i.key) && !newKeys.has(i.key)),
    ...restored,
    ...newInfos,
  ];
  combineLive = undefined;
  const key = combineKey();
  if (terms && key) {
    const typed = terms.map((fields) => fields.map((f) => ({ ...f, ids: Int32Array.from(f.ids), values: Float64Array.from(f.values) })));
    combineLive = { key, evaluate: prepareLiveCombine(combineDerivedFields, typed) };
  }
  combineState = {
    ...combineState,
    busy: false,
    hasOverlay: combineDerivedFields.length > 0,
    linearityWarnings: res.linearityWarnings,
    summary: `${res.summary} (hash ${res.baseHash})`,
    isError: false,
  };
  renderCombine();
  if (newInfos[0]) focusVariableField(newInfos[0].key);
}

// --- Mode animation (roadmap item 48) -----------------------------------------
//
// The displayed shape is `scale · sin φ · mode` (src/parser/render/modeAnimation.ts). Everything here
// is display-only: the stored model, the operation history and every export never see the phase.

/** Factor on the deform scale for a pane: sin φ for the animated mode, 1 for everything else. */
function modeFactor(pane: Pane): number {
  return modeState.on && modeState.vector && pane.field.deformKey === `Nodal:${modeState.vector}` ? Math.sin(modeState.phase) : 1;
}

function refreshModeChoices(render = true): void {
  const vectors = model?.fields.filter((f) => f.kind === "Nodal" && f.components >= 2).map((f) => f.variable) ?? [];
  const names = model?.fields.filter((f) => f.kind === "Nodal").map((f) => f.variable) ?? [];
  const pairs = pairComplexFields(names);
  let { vector, pair, view } = modeState;
  if (!vectors.includes(vector)) vector = vectors.find((v) => /DISPLACEMENT|MODE|EIGEN/i.test(v)) ?? vectors[0] ?? "";
  if (!pairs.some((p) => p.base === pair)) { pair = pairs[0]?.base ?? ""; view = ""; }
  modeState = { ...modeState, vectors, vector, pairs, pair, view, frequency: modeFrequencyLabel(currentStepLabel) ?? modeFrequencyLabel(vector) };
  if (!vector) stopModePlayback();
  if (render && modeVisible) renderMode();
}

function toggleModePanel(): void {
  if (modeVisible) hideModePanel();
  else showModePanel();
}

function showModePanel(): void {
  if (!model) return;
  closeLeftDockExcept("modeAnimation");
  modePanelEl.style.display = "";
  modeVisible = true;
  document.querySelector('[data-action="modeAnimation"]')?.classList.add("active");
  refreshModeChoices();
}

/** Off screen only; playback stops, the shape and derived field are dropped by hideModePanel. */
function dismissModePanel(): void {
  stopModePlayback();
  modePanelEl.style.display = "none";
  modeVisible = false;
  document.querySelector('[data-action="modeAnimation"]')?.classList.remove("active");
}

function hideModePanel(): void {
  dismissModePanel();
  setModeOn(false);
  clearModeComplex();
}

function renderMode(): void {
  renderModeAnimationPanel(modePanelEl, modeState, {
    onClose: hideModePanel,
    onToggle: setModeOn,
    onVector: (name) => { modeState = { ...modeState, vector: name, motion: undefined, frequency: modeFrequencyLabel(currentStepLabel) ?? modeFrequencyLabel(name) }; if (modeState.on) setModeOn(true); else renderMode(); },
    onPlay: (playing) => (playing ? startModePlayback() : stopModePlayback()),
    onFrames: (n) => { modeState = { ...modeState, frames: Math.min(240, Math.max(4, Math.round(n) || 24)) }; renderMode(); },
    onPhase: (phase) => setModePhase(phase),
    onPair: (base, view) => setModeComplex(base, view),
    onModesScan: () => {
      modeState = { ...modeState, modes: undefined, modesMessage: undefined, modesProgress: { done: 0, total: 0, label: "" } };
      renderMode();
      vscode.postMessage({ type: "modesSeries", variable: modeState.vector || undefined });
    },
    onModesCancel: () => vscode.postMessage({ type: "modesSeriesCancel" }),
  });
}

/** Turning the mode on selects the vector as the focused pane's deformed shape; off restores the static view. */
function setModeOn(on: boolean): void {
  if (on && !modeState.vector) return;
  modeState = { ...modeState, on, phase: on ? modeState.phase : 0 };
  if (!on) stopModePlayback();
  const pane = focusedPane();
  if (on) {
    const info = scopeInfos(pane).find((i) => i.field.variable === modeState.vector && isDeformable(i));
    if (info) {
      pane.field.deformKey = info.key;
      pane.field.deformAutoScale = undefined;
      pane.field.modes.add("deformed");
    }
  }
  if (fieldVisible) renderFieldPanelUI();
  applyFieldModeAll();
  if (modeVisible) renderMode();
}

function setModePhase(phase: number): void {
  const twoPi = 2 * Math.PI;
  modeState = { ...modeState, phase: ((phase % twoPi) + twoPi) % twoPi };
  if (modeState.view === "atPhase") {
    // The colours follow the phase too, not only the shape.
    rebuildModeComplex();
    applyFieldModeAll();
  } else applyWarpStep();
  updateModePhase(modePanelEl, modeState.phase);
}

function startModePlayback(): void {
  if (!modeState.on || modeState.playing) return;
  modeState = { ...modeState, playing: true };
  modeLastTick = performance.now();
  const tick = (now: number): void => {
    if (!modeState.playing) return;
    // One period takes `frames` steps at 12 fps, the recorder's default pace.
    const step = Math.floor((now - modeLastTick) / (1000 / 12));
    if (step >= 1) {
      modeLastTick = now;
      setModePhase(modeState.phase + (step * 2 * Math.PI) / modeState.frames);
    }
    modeTimer = requestAnimationFrame(tick);
  };
  modeTimer = requestAnimationFrame(tick);
  if (modeVisible) renderMode();
}

function stopModePlayback(): void {
  if (modeTimer !== undefined) cancelAnimationFrame(modeTimer);
  modeTimer = undefined;
  if (!modeState.playing) return;
  modeState = { ...modeState, playing: false };
  applyFieldModeAll(); // settle the shape the shader was showing
  if (modeVisible) renderMode();
}

/** Builds the derived field of a pair view from the model's own real and imaginary fields. */
function rebuildModeComplex(): void {
  const { pair, view } = modeState;
  const p = modeState.pairs.find((x) => x.base === pair);
  const re = model?.fields.find((f) => f.kind === "Nodal" && f.variable === p?.real);
  const im = model?.fields.find((f) => f.kind === "Nodal" && f.variable === p?.imag);
  if (!p || !re || !im || !view) return;
  if (re.ids.length !== im.ids.length || re.components !== im.components || re.ids.some((id, i) => id !== im.ids[i])) {
    modeState = { ...modeState, message: `${p.real} and ${p.imag} are not written on the same nodes; no derived view.` };
    return;
  }
  const field: FieldData = {
    kind: "Nodal",
    variable: complexViewName(p.base, view),
    components: re.components,
    ids: re.ids,
    values: complexComponents(re.values, im.values, view, modeState.phase),
  };
  modeComplexField = field;
  const info = buildFieldInfo(field);
  info.recovered = true;
  info.derivedNote = "Derived from a real/imaginary pair: never saved or exported.";
  fieldInfos = [...fieldInfos.filter((i) => i.key !== info.key), info];
  modeState = { ...modeState, message: undefined };
}

function setModeComplex(base: string, view: ComplexView | ""): void {
  modeState = { ...modeState, pair: base, view };
  if (!view) { clearModeComplex(); return; }
  rebuildModeComplex();
  if (modeVisible) renderMode();
  const info = modeComplexField ? fieldInfos.find((i) => i.field === modeComplexField) : undefined;
  if (info) focusVariableField(info.key);
}

function clearModeComplex(): void {
  const had = modeComplexField;
  modeComplexField = undefined;
  modeState = { ...modeState, view: "", message: undefined };
  if (modeVisible) renderMode();
  if (!had || !model) return;
  fieldInfos = fieldInfos.filter((i) => i.field !== had);
  eachPane((p) => {
    const infos = scopeInfos(p);
    if (!infos.some((i) => i.key === p.field.selectedKey)) {
      p.field.selectedKey = infos[0]?.key ?? "";
      resetFieldStateForSelection(p);
    }
  });
  if (fieldVisible) renderFieldPanelUI();
  applyFieldModeAll();
}

// ALE mesh quality (roadmap item 46): the scan walks the timeline on the host
// (`aleSeries`, the same core as MCP mesh_ale_quality); this is only its view.
function toggleAlePanel(): void {
  if (aleVisible) hideAlePanel();
  else showAlePanel();
}

function showAlePanel(): void {
  if (!model) return;
  closeLeftDockExcept("aleQuality");
  alePanelEl.style.display = "";
  aleVisible = true;
  document.querySelector('[data-action="aleQuality"]')?.classList.add("active");
  aleState = { ...aleState, vectors: model.fields.filter((f) => f.kind === "Nodal" && f.components >= 2).map((f) => f.variable), currentFrame: currentFrameIndex };
  renderAle();
}

function dismissAlePanel(): void {
  alePanelEl.style.display = "none";
  aleVisible = false;
  document.querySelector('[data-action="aleQuality"]')?.classList.remove("active");
}

function hideAlePanel(): void {
  dismissAlePanel();
  vscode.postMessage({ type: "aleSeriesCancel" });
  aleState = { ...aleState, progress: undefined };
}

function renderAle(): void {
  renderAlePanel(alePanelEl, aleState, {
    onClose: hideAlePanel,
    onScan: () => {
      aleState = { ...aleState, series: undefined, message: undefined, historyNote: undefined, progress: { done: 0, total: 0, label: "" } };
      renderAle();
      vscode.postMessage({ type: "aleSeries", variable: aleState.variable });
    },
    onCancel: () => vscode.postMessage({ type: "aleSeriesCancel" }),
    onPickFrame: (frameIndex) => vscode.postMessage({ type: "vtkRequestFrame", frameIndex }),
    onWorst: () => {
      const s = aleState.series;
      if (s && s.worstFrame !== undefined) vscode.postMessage({ type: "vtkRequestFrame", frameIndex: s.frames[s.worstFrame].frameIndex });
    },
    onSelectWorst: () => {
      const s = aleState.series;
      const f = s && s.worstFrame !== undefined ? s.frames[s.worstFrame] : undefined;
      if (!f) return;
      const ids = f.invertedIds && f.invertedIds.length > 0 ? f.invertedIds : f.worstElementId !== undefined ? [f.worstElementId] : [];
      if (ids.length === 0) { toast("No element to select."); return; }
      applySelectionSeed({ name: "ALE worst", kinds: { Elements: ids } });
    },
    onExport: () => {
      if (aleState.series) postAnalysisCsv(aleSeriesToCsv(aleState.series), "ale-quality");
    },
  });
}

const SHAPE_HISTORY_OVERLAY_PREFIX = "shape-history:";

function clearShapeHistoryOverlays(): void {
  for (const pane of panes) {
    for (const id of [...pane.overlays.keys()].filter((k) => k.startsWith(SHAPE_HISTORY_OVERLAY_PREFIX))) {
      removePaneOverlay(pane, id);
    }
  }
}

/** One line prop per drawn frame, coloured by time (roadmap item 83). */
function applyShapeHistoryOverlays(): void {
  clearShapeHistoryOverlays();
  const s = shapeHistoryState.series;
  if (!s || s.frames.length === 0) return;
  const n = Math.max(1, s.frames.length - 1);
  const pane = focusedPane();
  s.frames.forEach((f, i) => {
    if (f.lines.length === 0) return;
    const idx = new Uint32Array(f.lines.length / 3);
    for (let k = 0; k < idx.length; k++) idx[k] = k;
    const prop = backend.createProp();
    prop.setGeometry(backend.createGeometry({ points: f.lines, lines: idx }));
    prop.setColoring({ kind: "none" });
    prop.setStyle({ color: shapeHistoryColor(i / n), lineWidth: 1, ambient: 1, diffuse: 0 });
    registerPaneOverlay(pane, `${SHAPE_HISTORY_OVERLAY_PREFIX}${i}`, prop);
  });
  render();
}

function toggleShapeHistoryPanel(): void {
  if (shapeHistoryVisible) hideShapeHistoryPanel();
  else showShapeHistoryPanel();
}

function showShapeHistoryPanel(): void {
  if (!model) return;
  closeLeftDockExcept("shapeHistory");
  shapeHistoryPanelEl.style.display = "";
  shapeHistoryVisible = true;
  document.querySelector('[data-action="shapeHistory"]')?.classList.add("active");
  const parts = allSubModelPartPaths(model);
  const fields = model.fields.filter((f) => f.kind === "Nodal").map((f) => ({ name: f.variable, components: f.components }));
  shapeHistoryState = {
    ...shapeHistoryState,
    parts,
    part: parts.includes(shapeHistoryState.part) ? shapeHistoryState.part : parts[0] ?? "",
    fields,
    isoField: fields.some((f) => f.name === shapeHistoryState.isoField) ? shapeHistoryState.isoField : fields[0]?.name ?? "",
    vectors: model.fields.filter((f) => f.kind === "Nodal" && f.components >= 2).map((f) => f.variable),
    frameCount: timelineFrameCount,
  };
  if (shapeHistoryState.mode === "isovalue" && fields.length === 0) shapeHistoryState.mode = "part";
  applyShapeHistoryOverlays();
  renderShapeHistory();
}

function dismissShapeHistoryPanel(): void {
  shapeHistoryPanelEl.style.display = "none";
  shapeHistoryVisible = false;
  document.querySelector('[data-action="shapeHistory"]')?.classList.remove("active");
}

function hideShapeHistoryPanel(): void {
  dismissShapeHistoryPanel();
  vscode.postMessage({ type: "shapeHistorySeriesCancel" });
  shapeHistoryState = { ...shapeHistoryState, progress: undefined };
  clearShapeHistoryOverlays();
  render();
}

function renderShapeHistory(): void {
  const optInt = (v: string): number | undefined => {
    if (v.trim() === "") return undefined;
    const n = Number(v);
    return Number.isInteger(n) ? n : undefined;
  };
  renderShapeHistoryPanel(shapeHistoryPanelEl, shapeHistoryState, {
    onClose: hideShapeHistoryPanel,
    onRun: () => {
      clearShapeHistoryOverlays();
      shapeHistoryState = { ...shapeHistoryState, series: undefined, message: undefined, historyNote: undefined, progress: { done: 0, total: 0, label: "" } };
      renderShapeHistory();
      const scale = Number(shapeHistoryState.scale);
      const isoMode = shapeHistoryState.mode === "isovalue";
      const chosenField = shapeHistoryState.fields.find((f) => f.name === shapeHistoryState.isoField);
      const isoNum = Number(shapeHistoryState.isoValue);
      vscode.postMessage({
        type: "shapeHistorySeries",
        mode: isoMode ? "isovalue" : "part",
        part: isoMode ? undefined : shapeHistoryState.part,
        field: isoMode ? shapeHistoryState.isoField : undefined,
        component: isoMode && chosenField && chosenField.components > 1 ? shapeHistoryState.isoComponent : undefined,
        isoValue: isoMode ? (Number.isFinite(isoNum) ? isoNum : NaN) : undefined,
        variable: shapeHistoryState.variable || undefined,
        scale: Number.isFinite(scale) ? scale : 1,
        stride: optInt(shapeHistoryState.stride) ?? 1,
        from: optInt(shapeHistoryState.from),
        to: optInt(shapeHistoryState.to),
      });
    },
    onFormChange: () => renderShapeHistory(),
    onCancel: () => vscode.postMessage({ type: "shapeHistorySeriesCancel" }),
    onExport: () => {
      if (shapeHistoryState.series) postAnalysisCsv(shapeHistoryToCsv(shapeHistoryState.series), "shape-history");
    },
  });
}

const CONDITION_GLYPH_SUPPORTS_ID = "condition-glyphs:supports";
const CONDITION_GLYPH_ARROWS_ID = "condition-glyphs:arrows";
const CONDITION_GLYPH_REMOTE_ID = "condition-glyphs:remote-points";
const CONDITION_GLYPH_LINKS_ID = "condition-glyphs:links";

const REMOTE_LOAD_COLOR: RGB = [0.95, 0.35, 0.75];

function clearConditionGlyphs(): void {
  const pane = focusedPane();
  removePaneOverlay(pane, CONDITION_GLYPH_SUPPORTS_ID);
  removePaneOverlay(pane, CONDITION_GLYPH_ARROWS_ID);
  removePaneOverlay(pane, CONDITION_GLYPH_REMOTE_ID);
  removePaneOverlay(pane, CONDITION_GLYPH_LINKS_ID);
  render();
}

/** Draws the assigned conditions on the model (roadmap item 100). */
function applyConditionGlyphs(): void {
  clearConditionGlyphs();
  const decl = currentProblemtypeDecl();
  const state = currentCaseState();
  const pane = focusedPane();
  const scope = scopeModel(pane);
  if (!decl || !state || !scope) return;
  const paneIndex = panes.indexOf(pane);
  const visibleState = {
    ...state,
    assignments: state.assignments.filter((a) => {
      const layer = layers.get(`smp:${a.smpPath}`);
      // A part never shown has no geometry yet; parts start off, so only hide
      // the glyphs of one that was shown and then turned off.
      return !layer || !layer.built || layerShouldDraw(layer, paneIndex);
    }),
  };
  const g = computeConditionGlyphs(scope, decl, visibleState);
  const b = scope.bounds;
  const diag = Math.hypot(b.max[0] - b.min[0], b.max[1] - b.min[1], b.max[2] - b.min[2]) || 1;
  if (g.supports.length > 0) {
    const n = g.supports.length / 3;
    const radii = new Float32Array(n).fill(diag * 0.012);
    const geometry = backend.createGlyphGeometry(sphereImpostorSet({ points: g.supports, radii }, 1));
    const prop = glyphProp(geometry, radiusColoring([0.95, 0.75, 0.2], undefined));
    registerPaneOverlay(pane, CONDITION_GLYPH_SUPPORTS_ID, prop);
  }
  if (g.arrowMagnitudes.length > 0) {
    const maxMag = Math.max(...g.arrowMagnitudes);
    const scale = maxMag > 0 ? (diag * 0.08) / maxMag : 1;
    const geometry = backend.createGlyphGeometry(
      quiverGlyphSet({ points: g.arrowPoints, vectors: g.arrowVectors, magnitudes: g.arrowMagnitudes }, scale)
    );
    const prop = glyphProp(geometry, quiverColoring(getColormap(DEFAULT_COLORMAP).stops, 0, maxMag || 1, [0.2, 0.55, 1]));
    registerPaneOverlay(pane, CONDITION_GLYPH_ARROWS_ID, prop);
  }
  if (g.remotePoints.length > 0) {
    const radii = new Float32Array(g.remotePoints.length / 3).fill(diag * 0.02);
    const sphere = backend.createGlyphGeometry(sphereImpostorSet({ points: g.remotePoints, radii }, 1));
    registerPaneOverlay(pane, CONDITION_GLYPH_REMOTE_ID, glyphProp(sphere, radiusColoring(REMOTE_LOAD_COLOR, undefined)));
  }
  if (g.links.length > 0) {
    const segments = g.links.length / 6;
    const lines = new Uint32Array(segments * 3);
    for (let i = 0; i < segments; i++) lines.set([2, i * 2, i * 2 + 1], i * 3);
    const prop = backend.createProp();
    prop.setGeometry(backend.createGeometry({ points: g.links, lines }));
    prop.setStyle({ color: REMOTE_LOAD_COLOR, lineWidth: 1.5 });
    registerPaneOverlay(pane, CONDITION_GLYPH_LINKS_ID, prop);
  }
  if (g.notes.length > 0) toast(g.notes[0]);
  render();
}

/** Installs a condition's previewed values as a derived field (roadmap item 100). */
function previewCondition(assignment: import("../src/problemtype/types").Assignment): void {
  const decl = currentProblemtypeDecl();
  const state = currentCaseState();
  const pane = focusedPane();
  const scope = scopeModel(pane);
  if (!decl || !state || !scope) {
    toast("No case is loaded.");
    return;
  }
  const endTimeRaw = (state.values.problem as Record<string, unknown> | undefined)?.endTime;
  const time = typeof endTimeRaw === "number" && Number.isFinite(endTimeRaw) ? endTimeRaw : 0;
  const r = previewConditionField(scope, decl, state, assignment, time);
  if ("problem" in r) {
    toast(r.problem);
    return;
  }
  previewField = { ...r.field, ids: Int32Array.from(r.field.ids), values: Float64Array.from(r.field.values) };
  const info = buildFieldInfo(previewField);
  info.recovered = true;
  info.derivedNote = "Previewed condition values at the case end time: display-only, never saved or exported.";
  fieldInfos = [...fieldInfos.filter((i) => i.key !== info.key), info];
  focusVariableField(info.key);
}

function renderFlow(): void {
  renderFlowBalancePanel(flowPanelEl, flowState, {
    onClose: hideFlowPanel,
    onCompute: requestFlowBalance,
    onExport: () => {
      if (flowState.result) postAnalysisCsv(flowBalanceToCsv(flowState.result), "flow-balance");
    },
    onSeries: requestFlowSeries,
    onSeriesCancel: () => vscode.postMessage({ type: "flowSeriesCancel" }),
    onPickStep: (frameIndex) => vscode.postMessage({ type: "vtkRequestFrame", frameIndex }),
    onExportSeries: () => {
      if (flowState.series) postAnalysisCsv(flowSeriesToCsv(flowState.series), "flow-balance-series");
    },
    onRows: () => renderFlow(),
  });
}

function applyFlowBalanceResult(msg: { seq?: number; cancelled?: boolean; message?: string; summary?: string; flow?: FlowBalance }): void {
  // A reply that outlived its request (or the panel) is dropped, an error included.
  if (msg.seq !== undefined && msg.seq !== flowSeq) return;
  // A cancelled worker run is neither a result nor a failure.
  if (msg.cancelled) {
    flowState = { ...flowState, busy: false, summary: flowState.result ? flowState.summary : undefined, isError: false };
    if (flowVisible) renderFlow();
    return;
  }
  if (!flowVisible && !flowState.result) return;
  if (!msg.flow) {
    flowState = { ...flowState, busy: false, result: undefined, summary: msg.message ?? "The balance could not run.", isError: true };
  } else {
    flowState = { ...flowState, busy: false, result: msg.flow, summary: msg.summary, isError: false };
  }
  if (flowVisible) renderFlow();
}

// --- Data table ----------------------------------------------------------
//
// The Inspect panel already shows this exact shape of data — coordinates or
// connectivity plus every field defined at the entity — but one row at a time,
// on click. This is the same thing for every row at once, plus the export.

function toggleDataTablePanel(): void {
  if (dataTableVisible) hideDataTablePanel();
  else showDataTablePanel();
}

function showDataTablePanel(): void {
  if (!model) return;
  ensureFieldValues();
  dataTablePanelEl.style.display = "";
  dataTableVisible = true;
  scheduleViewSave();
  document.querySelector('[data-action="dataTable"]')?.classList.add("active");
  renderDataTable();
  syncNavOffset();
}

function hideDataTablePanel(): void {
  dataTablePanelEl.style.display = "none";
  dataTableVisible = false;
  scheduleViewSave();
  document.querySelector('[data-action="dataTable"]')?.classList.remove("active");
  dataTableState.selectedId = undefined;
  removeLayer(TABLE_MARKER_ID);
  render();
  syncNavOffset();
}

/**
 * Lift the nav dock above whatever is docked to the bottom of the viewport.
 * The timeline bar needed this first, then the data table, and now the
 * time-series chart — without it the card is buried and its zoom/fit buttons
 * stop taking clicks at all. Taking the max is what lets several of them be
 * open at once.
 */
function syncNavOffset(): void {
  let offset = timelineVisible ? 44 : 8;
  if (dataTableVisible) offset = Math.max(offset, dataTablePanelEl.offsetHeight + 16);
  // The series panel sits 52px up (above the timeline bar), so its own height
  // is not the whole clearance.
  if (seriesVisible) offset = Math.max(offset, seriesPanelEl.offsetHeight + 60);
  if (probeVisible) offset = Math.max(offset, probePanelEl.offsetHeight + 60);
  navControls.setBottomOffset(offset);
  // The toast (#message) stacks above the dock, so it follows the same offset
  // (plus `--nav-height`, which NavControls keeps equal to the dock's real height).
  vtkSub.style.setProperty("--nav-bottom", `${offset}px`);
  // The dock's RESTING line (raised only by the timeline bar, not by the data table
  // or series chart that lift it further): the bottom-anchored floating panels stop
  // above this, so they clear the dock at rest without being squeezed out of the
  // viewport by a tall chart (style.css, "the panels anchored to the bottom edge").
  vtkSub.style.setProperty("--nav-rest", `${timelineVisible ? 44 : 8}px`);
  // The panel cluster moves too: a panel that opens or closes changes the
  // space the others have. The dock re-measures and re-places on the next
  // frame, when the DOM has settled.
  panelDock.schedule();
}

/** Rebuild the view after anything that changes which rows or columns exist. */
function invalidateDataTable(): void {
  dataTableView = undefined;
  dataTableState.page = 0;
  if (dataTableVisible) renderDataTable();
}

function dataTableCounts(): Record<TableKind, number> {
  const counts = {} as Record<TableKind, number>;
  for (const kind of TABLE_KINDS) {
    counts[kind] = model ? tableRowCount(model, kind, dataTableState.opts) : 0;
  }
  return counts;
}

function renderDataTable(): void {
  if (model && !dataTableView) {
    dataTableView = prepareTable(
      model,
      dataTableState.kind,
      dataTableState.opts,
      dataTableState.opts.membership ? getMembershipIndex() : undefined
    );
  }
  const state: DataTablePanelState = {
    kind: dataTableState.kind,
    view: model ? dataTableView : undefined,
    opts: dataTableState.opts,
    counts: dataTableCounts(),
    page: dataTableState.page,
    focusRow: dataTableState.focusRow,
    selectedId: dataTableState.selectedId,
  };
  dataTableState.focusRow = undefined;
  renderDataTablePanel(dataTablePanelEl, state, {
    onClose: hideDataTablePanel,
    onBuildPlot: () => vscode.postMessage({ type: "plotOpen", preset: { type: "mesh", kind: dataTableState.kind, submodelpart: dataTableState.opts.submodelpart } }),
    onKind: (kind) => {
      dataTableState.kind = kind;
      dataTableState.selectedId = undefined;
      removeLayer(TABLE_MARKER_ID);
      render();
      invalidateDataTable();
    },
    onOptions: (opts) => {
      dataTableState.opts = opts;
      invalidateDataTable();
    },
    onPage: (page) => {
      dataTableState.page = page;
      renderDataTable();
    },
    onGotoRow: (row) => {
      dataTableState.page = Math.floor(row / PAGE_ROWS);
      dataTableState.focusRow = row;
      renderDataTable();
    },
    onSelectRow: selectTableRow,
    onFrameSelection: frameTableSelection,
    onExport: (format) =>
      vscode.postMessage({
        type: "menuExportTable",
        format,
        kind: dataTableState.kind,
        opts: dataTableState.opts,
      }),
  });
}

/**
 * Frame the selected row's entity, then lift it into the visible half of the
 * canvas: the panel is docked over the lower half, so an entity framed dead
 * centre lands behind it. The shift reuses the vector arithmetic NavControls'
 * own pan does, sized from the camera's half-height rather than a pixel count
 * so it holds at any zoom and under parallel projection.
 */
function frameTableSelection(): void {
  frameLayer(TABLE_MARKER_ID);
  const target = focusedView();
  const cam = target.getActiveCamera();
  const halfHeight = parallelProjection
    ? cam.getParallelScale()
    : cam.getDistance() * Math.tan((cam.getViewAngle() * Math.PI) / 360);
  const up = cam.getViewUp();
  const shift = halfHeight * 0.5;
  const pos = cam.getPosition();
  const focal = cam.getFocalPoint();
  cam.setPosition(pos[0] - up[0] * shift, pos[1] - up[1] * shift, pos[2] - up[2] * shift);
  cam.setFocalPoint(focal[0] - up[0] * shift, focal[1] - up[1] * shift, focal[2] - up[2] * shift);
  target.resetCameraClippingRange();
  render();
  if (showNodeIds) requestLabelUpdate();
}

/**
 * Clicking a row highlights the entity in the scene — the same two-line marker
 * the Inspect pick uses, so a number in the table can be located in the mesh
 * without leaving the panel. Zooming to it is the panel's Frame button, not
 * part of the click: scanning down a column would otherwise throw the camera
 * around once per row.
 */
/** The constraints naming a node, one readable line each (id, variable, role, partners). */
function constraintLinesFor(node: number): string[] {
  const out: string[] = [];
  for (const b of model?.constraints ?? []) {
    for (const r of b.rows) {
      if (r.kind !== "linear") continue;
      const slave = r.slaveIds.includes(node);
      const master = r.masterIds.includes(node);
      if (!slave && !master) continue;
      const v = [...new Set(b.variables)].join(" ");
      out.push(linearConstraintLine(v, r, node, b.variables));
      if (out.length >= 8) return out;
    }
  }
  return out;
}

/** Every other node tied to `node` by a linear constraint (slaves and masters alike). */
function constraintPartnersOf(node: number): number[] {
  const out = new Set<number>();
  for (const b of model?.constraints ?? []) {
    for (const r of b.rows) {
      if (r.kind !== "linear") continue;
      if (!r.slaveIds.includes(node) && !r.masterIds.includes(node)) continue;
      for (const n of constraintNodeIds(r)) if (n !== node) out.add(n);
    }
  }
  return [...out];
}

function constraintNodeIdsOf(m: MdpaModel | undefined, id: number): number[] | undefined {
  for (const b of m?.constraints ?? []) {
    for (const r of b.rows) if (r.kind === "linear" && r.id === id) return constraintNodeIds(r);
  }
  return undefined;
}

function selectTableRow(kind: TableKind, id: number): void {
  // Plot selection can arrive before the table opens. Matching IDs in another
  // association must not highlight a node row for an elemental sample.
  if (dataTableState.kind !== kind) {
    dataTableState.kind = kind;
    dataTableView = undefined;
    dataTableState.page = 0;
    dataTableState.focusRow = undefined;
  }
  dataTableState.selectedId = id;
  // A constraint highlights every node it names (slave and masters) as points.
  const constraintNodes = kind === "Constraints" ? constraintNodeIdsOf(model, id) : undefined;
  const cell: Cell | undefined =
    kind === "Constraints"
      ? constraintNodes && constraintNodes.length > 0 ? { nodeIds: Int32Array.from(constraintNodes) } : undefined
      : kind === "Nodes"
      ? { nodeIds: Int32Array.from([id]) }
      : kind === "Elements"
        ? elementById.get(id)
        : kind === "Conditions"
          ? conditionById.get(id)
          : geometryById.get(id);
  removeLayer(TABLE_MARKER_ID);
  if (cell) addLayer(TABLE_MARKER_ID, [cell], TABLE_MARKER_COLOR, true);
  render();
  renderDataTable();
}

// --- Spheres / particles -------------------------------------------------

function toggleSpherePanel(): void {
  if (sphereVisible) hideSpherePanel();
  else showSpherePanel();
}

function showSpherePanel(): void {
  if (!model) return;
  closeLeftDockExcept("spheres");
  spherePanelEl.style.display = "";
  sphereVisible = true;
  scheduleViewSave();
  document.querySelector('[data-action="spheres"]')?.classList.add("active");
  renderSphereUI();
}

/** Take the panel off screen, LEAVING the glyphs alone — see LEFT_DOCK. */
function dismissSpherePanel(): void {
  spherePanelEl.style.display = "none";
  sphereVisible = false;
  scheduleViewSave();
  document.querySelector('[data-action="spheres"]')?.classList.remove("active");
}

function hideSpherePanel(): void {
  dismissSpherePanel();
  sphereState.enabled = false;
  applySphereLayer();
}

/** What the panel needs to describe the mesh's particles. */
function sphereInfo(): SpherePanelInfo {
  return { ...spheres(), suggested: suggestedRadius() };
}

function renderSphereUI(): void {
  const info = sphereInfo();
  const state: SpherePanelState = {
    ...sphereState,
    constant: sphereConstant(),
    showDetail: !backend.caps.sphereImpostors,
  };
  // Every control does the same two things after its own one-line assignment.
  const update = (patch: Partial<typeof sphereState>): void => {
    Object.assign(sphereState, patch);
    renderSphereUI();
    applySphereLayer();
  };
  renderSpherePanel(spherePanelEl, info, state, {
    onClose: () => hideSpherePanel(),
    onToggle: () => update({ enabled: !sphereState.enabled }),
    onScale: (v) => update({ scale: v }),
    onResolution: (v) => update({ resolution: v }),
    onConstant: (v) => update({ constant: v }),
    onColorByRadius: () => update({ colorByRadius: !sphereState.colorByRadius }),
    onColormap: (name) => update({ colormap: name }),
    onWrite: () => {
      vscode.postMessage({
        type: "applyOp",
        op: "setElementRadius",
        value: sphereConstant(),
        mode: "absolute",
      });
    },
    onFrame: () => frameLayer(SPHERE_LAYER_ID),
  });
}

// --- Volume view (roadmap item 22 D) -------------------------------------------
// A model that is a dense regular lattice (.vti, sampled grids) can be drawn as
// image data: a volume with an editable opacity curve, three slices or iso
// surfaces. Display only: the surface layers are SUPPRESSED (never edited or
// hidden by intent) while it shows and come back on "Surface", and it is torn
// down on any rebuild or layout change because it belongs to one pane's
// renderer. Only where backend.caps.volume.
const latticeCache = new WeakMap<MdpaModel, Lattice | null>();
let volumeVisible = false;
let volumeHandle: { rvolume: RVolume; scalar: string } | undefined;
const volumeState: VolumePanelState = {
  scalar: "",
  mode: "off",
  colormap: "Viridis",
  opacity: OPACITY_PRESETS[0].points.map((p) => ({ ...p })),
  slice: [0, 0, 0],
  sliceOn: [true, true, true],
  isoValues: [],
};

function currentLattice(): Lattice | undefined {
  if (!model || !backend?.caps.volume) return undefined;
  let l = latticeCache.get(model);
  if (l === undefined) {
    l = detectLattice(model) ?? null;
    latticeCache.set(model, l);
  }
  return l ?? undefined;
}

function toggleVolumePanel(): void {
  if (volumeVisible) hideVolumePanel();
  else showVolumePanel();
}

function showVolumePanel(): void {
  if (!model) return;
  closeLeftDockExcept("volume");
  volumePanelEl.style.display = "";
  volumeVisible = true;
  document.querySelector('[data-action="volume"]')?.classList.add("active");
  renderVolumeUI();
}

/** Panel off screen, volume left as it is — see LEFT_DOCK. */
function dismissVolumePanel(): void {
  volumePanelEl.style.display = "none";
  volumeVisible = false;
  document.querySelector('[data-action="volume"]')?.classList.remove("active");
}

function hideVolumePanel(): void {
  dismissVolumePanel();
  setVolumeMode("off");
}

function syncVolumeSuppression(active: boolean): void {
  for (const [id, layer] of layers) {
    if (isOverlayLayer(id) || isCompareLayer(id)) continue;
    layer.volumeSuppressed = active || undefined;
    applyLayerVisibility(layer);
  }
}

function disposeVolume(): void {
  if (!volumeHandle) return;
  volumeHandle.rvolume.setMode("off");
  volumeHandle.rvolume.dispose();
  volumeHandle = undefined;
  syncVolumeSuppression(false);
  if (volumeVisible) queueMicrotask(renderVolumeUI);
}

function volumeColoring(l: Lattice): void {
  const sc = l.scalars.find((s) => s.name === volumeState.scalar);
  if (!sc || !volumeHandle) return;
  const [lo, hi] = sc.range;
  volumeHandle.rvolume.setColoring(ctfPointsFromStops(getColormap(volumeState.colormap).stops, lo, hi), sc.range);
  volumeHandle.rvolume.setOpacity(opacityToData(volumeState.opacity, sc.range));
}

function setVolumeMode(mode: VolumeViewMode): void {
  const l = currentLattice();
  if (mode === "off" || !l) {
    volumeState.mode = "off";
    disposeVolume();
    scheduleViewSave();
    render();
    return;
  }
  if (!volumeState.scalar || !l.scalars.some((s) => s.name === volumeState.scalar)) {
    volumeState.scalar = l.scalars[0].name;
    volumeState.slice = [l.dims[0] >> 1, l.dims[1] >> 1, l.dims[2] >> 1];
    const r = l.scalars[0].range;
    volumeState.isoValues = [(r[0] + r[1]) / 2];
  }
  if (volumeHandle && volumeHandle.scalar !== volumeState.scalar) {
    volumeHandle.rvolume.dispose();
    volumeHandle = undefined;
  }
  if (!volumeHandle) {
    const sc = l.scalars.find((s) => s.name === volumeState.scalar)!;
    const rvolume = focusedPane().view.createVolume({
      name: sc.name,
      dims: l.dims,
      origin: l.origin,
      spacing: l.spacing,
      values: sc.values,
    });
    volumeHandle = { rvolume, scalar: sc.name };
    volumeColoring(l);
  }
  volumeState.mode = mode;
  volumeHandle.rvolume.setSlices(volumeState.slice, volumeState.sliceOn);
  volumeHandle.rvolume.setIsoValues(volumeState.isoValues);
  volumeHandle.rvolume.setMode(mode);
  syncVolumeSuppression(true);
  scheduleViewSave();
  render();
}

function renderVolumeUI(): void {
  if (!volumeVisible) return;
  const l = currentLattice();
  renderVolumePanel(
    volumePanelEl,
    l ? { scalars: l.scalars.map((s) => ({ name: s.name, range: s.range })), dims: l.dims } : undefined,
    volumeState,
    {
      onClose: () => hideVolumePanel(),
      onScalar: (name) => {
        const sc = l?.scalars.find((s) => s.name === name);
        volumeState.scalar = name;
        if (sc) volumeState.isoValues = [(sc.range[0] + sc.range[1]) / 2];
        if (volumeState.mode !== "off") setVolumeMode(volumeState.mode);
        renderVolumeUI();
      },
      onMode: (mode) => {
        setVolumeMode(mode);
        renderVolumeUI();
      },
      onColormap: (name) => {
        volumeState.colormap = name;
        if (l) volumeColoring(l);
        scheduleViewSave();
        render();
        renderVolumeUI();
      },
      onOpacity: (points) => {
        volumeState.opacity = points;
        if (l) volumeColoring(l);
        scheduleViewSave();
        render();
      },
      onSlice: (axis, index) => {
        volumeState.slice[axis] = index;
        volumeHandle?.rvolume.setSlices(volumeState.slice, volumeState.sliceOn);
        scheduleViewSave();
        render();
      },
      onSliceVisible: (axis, on) => {
        volumeState.sliceOn[axis] = on;
        volumeHandle?.rvolume.setSlices(volumeState.slice, volumeState.sliceOn);
        scheduleViewSave();
        render();
      },
      onIsoValues: (values) => {
        volumeState.isoValues = values;
        volumeHandle?.rvolume.setIsoValues(values);
        scheduleViewSave();
        render();
        renderVolumeUI();
      },
    }
  );
}

// --- Beams / line elements -----------------------------------------------

function toggleBeamPanel(): void {
  if (beamVisible) hideBeamPanel();
  else showBeamPanel();
}

function showBeamPanel(): void {
  if (!model) return;
  closeLeftDockExcept("beams");
  beamPanelEl.style.display = "";
  beamVisible = true;
  scheduleViewSave();
  document.querySelector('[data-action="beams"]')?.classList.add("active");
  renderBeamUI();
}

/** Take the panel off screen, LEAVING the glyphs alone — see LEFT_DOCK. */
function dismissBeamPanel(): void {
  beamPanelEl.style.display = "none";
  beamVisible = false;
  scheduleViewSave();
  document.querySelector('[data-action="beams"]')?.classList.remove("active");
}

function hideBeamPanel(): void {
  dismissBeamPanel();
  beamState.enabled = false;
  applyBeamLayer();
}

/** What the panel needs to describe the mesh's line cells. */
function beamInfo(): BeamPanelInfo {
  const info = { ...beams(), suggested: suggestedBeamRadius() };
  if (!model) return info;
  // Profile shapes (SECTION_TYPE + solved inertias) for the panel summary.
  // Counted on undeformed coordinates: warping never changes a cell's shape,
  // only its position.
  const { profiles } = buildBeamDrawing(model, {
    includeConditions: beamState.includeConditions,
    fallbackDiameter: 2 * beamConstant(),
  });
  const shapes = { circle: 0, rect: 0, ibeam: 0, equivalent: 0 };
  for (const p of profiles) {
    if (p.shape === 0) shapes.circle++;
    else if (p.shape === 1) shapes.rect++;
    else shapes.ibeam++;
    if (p.equivalent) shapes.equivalent++;
  }
  return { ...info, shapes };
}

function renderBeamUI(): void {
  const info = beamInfo();
  const state: BeamPanelState = {
    ...beamState,
    constant: beamConstant(),
    showDetail: !beamsUseImpostors(),
  };
  const update = (patch: Partial<typeof beamState>): void => {
    Object.assign(beamState, patch);
    renderBeamUI();
    applyBeamLayer();
  };
  renderBeamPanel(beamPanelEl, info, state, {
    onClose: () => hideBeamPanel(),
    onToggle: () => update({ enabled: !beamState.enabled }),
    onThickness: (v) => update({ thickness: v }),
    onResolution: (v) => update({ resolution: v }),
    onConstant: (v) => update({ constant: v }),
    onIncludeConditions: () => update({ includeConditions: !beamState.includeConditions }),
    onColorBySection: () => update({ colorBySection: !beamState.colorBySection }),
    onColormap: (name) => update({ colormap: name }),
    onFrame: () => {
      for (const id of BEAM_LAYER_IDS) frameLayer(id);
    },
  });
}

// --- Shell sections / local axes panels (roadmap item 59) -------------------

function toggleShellPanel(): void {
  if (shellVisible) hideShellPanel();
  else showShellPanel();
}

function showShellPanel(): void {
  if (!model) return;
  closeLeftDockExcept("shells");
  shellPanelEl.style.display = "";
  shellVisible = true;
  scheduleViewSave();
  document.querySelector('[data-action="shells"]')?.classList.add("active");
  renderShellUI();
}

/** Take the panel off screen, LEAVING the slab alone — see LEFT_DOCK. */
function dismissShellPanel(): void {
  shellPanelEl.style.display = "none";
  shellVisible = false;
  scheduleViewSave();
  document.querySelector('[data-action="shells"]')?.classList.remove("active");
}

function hideShellPanel(): void {
  dismissShellPanel();
  shellState.enabled = false;
  applyShellLayer();
}

function renderShellUI(): void {
  const info = shellInfo();
  const state: ShellPanelState = { ...shellState };
  const update = (patch: Partial<typeof shellState>): void => {
    Object.assign(shellState, patch);
    renderShellUI();
    applyShellLayer();
  };
  renderShellPanel(shellPanelEl, info, state, {
    onClose: () => hideShellPanel(),
    onToggle: () => update({ enabled: !shellState.enabled }),
    onExaggeration: (v) => update({ exaggeration: v }),
    onFrame: () => frameLayer(SHELL_LAYER_ID),
  });
}

function toggleAxesPanel(): void {
  if (axesVisible) hideAxesPanel();
  else showAxesPanel();
}

function showAxesPanel(): void {
  if (!model) return;
  closeLeftDockExcept("axes");
  axesPanelEl.style.display = "";
  axesVisible = true;
  scheduleViewSave();
  document.querySelector('[data-action="axes"]')?.classList.add("active");
  renderAxesUI();
}

/** Take the panel off screen, LEAVING the glyphs alone — see LEFT_DOCK. */
function dismissAxesPanel(): void {
  axesPanelEl.style.display = "none";
  axesVisible = false;
  scheduleViewSave();
  document.querySelector('[data-action="axes"]')?.classList.remove("active");
}

function hideAxesPanel(): void {
  dismissAxesPanel();
  axesState.enabled = false;
  applyAxesLayer();
}

function axesInfo(): AxesPanelInfo {
  if (!model) return { anchors: 0, drawn: 0, cap: AXES_CAP, unresolvable: 0 };
  let anchors = 0;
  let unresolvable = 0;
  if (axesState.showBeams) {
    const frames = beamLocalAxes(model, { includeConditions: beamState.includeConditions });
    anchors += frames.order.length;
    unresolvable += frames.unresolvable;
  }
  if (axesState.showShells) anchors += shellCellData().cells.length;
  const drawn = Math.min(anchors, AXES_CAP);
  return { anchors, drawn, cap: AXES_CAP, unresolvable };
}

function renderAxesUI(): void {
  const info = axesInfo();
  const state: AxesPanelState = {
    ...axesState,
    size: axesSize(),
    suggested: suggestedAxesSize(),
  };
  const update = (patch: Partial<typeof axesState>): void => {
    Object.assign(axesState, patch);
    renderAxesUI();
    applyAxesLayer();
  };
  renderAxesPanel(axesPanelEl, info, state, {
    onClose: () => hideAxesPanel(),
    onToggle: () => update({ enabled: !axesState.enabled }),
    onSize: (v) => update({ size: v }),
    onShowBeams: () => update({ showBeams: !axesState.showBeams }),
    onShowShells: () => update({ showShells: !axesState.showShells }),
    onFrame: () => {
      for (const id of AXES_LAYER_IDS) frameLayer(id);
    },
  });
}

/** Suggested arrow length: 2% of the bounding diagonal. */
function suggestedAxesSize(): number {
  if (!model) return 1;
  const b = model.bounds;
  return 0.02 * (Math.hypot(b.max[0] - b.min[0], b.max[1] - b.min[1], b.max[2] - b.min[2]) || 1);
}

/**
 * The active field to colour particle glyphs by: the focused pane's selected
 * field while its Contour mode is on, with the same component and display
 * unit as the contour surface (so a DEM .post.bin's VELOCITY magnitude/component
 * paints the spheres and the legend describes exactly what is drawn).
 */
function activeSphereFieldColor(pane: Pane): { info: FieldInfo; component: FieldComponent; scale: number } | undefined {
  // Like the mesh contour, field colouring is only active while the Field
  // panel is open; particles stay their neutral colour otherwise.
  if (!fieldVisible || !pane.field.modes.has("contour")) return undefined;
  const info = resolvedFieldInfo(pane);
  if (!info) return undefined;
  return { info, component: currentComponent(pane), scale: paneDisplayScale(pane, info) };
}

/** Rebuilds (or removes) the glyph layer from the current state. */
function applySphereLayer(): void {
  removeLayer(SPHERE_LAYER_ID);
  if (sphereState.enabled && model && prepared) {
    // Deformed shape warps the anchors, exactly as it does for quiver. The
    // glyphs are a global overlay drawn identically in every pane, so they
    // follow the FOCUSED pane's warp — the same pane the panel edits — and,
    // as before this was per-pane, only pick it up when they are rebuilt.
    const pane = focusedPane();
    const warp = computeWarpedGeometry(pane);
    const prep = warp?.prepared ?? prepared;
    const info = spheres();
    const fieldColor = sphereState.colorByRadius ? undefined : activeSphereFieldColor(pane);
    const data = buildSphereData(prep, fieldColor);
    if (data && data.points.length > 0) {
      const geometry = backend.createGlyphGeometry(
        backend.caps.sphereImpostors
          ? sphereImpostorSet(data, sphereState.scale)
          : sphereGlyphSet(data, sphereState.scale, sphereState.resolution)
      );
      let coloring: ScalarColoring;
      if (sphereState.colorByRadius && info.withRadius > 0) {
        coloring = radiusColoring(SPHERE_COLOR, {
          stops: getColormap(sphereState.colormap).stops,
          min: info.radiusMin,
          max: info.radiusMax > info.radiusMin ? info.radiusMax : info.radiusMin + 1e-12,
        });
      } else if (fieldColor && data.colorValues) {
        const style = currentScalarStyle(pane, fieldColor.info);
        const stops = transformStops(getColormap(style.colormap).stops, {
          log: style.log,
          bands: style.bands,
          min: style.min,
          max: style.max,
        });
        coloring = sphereFieldColoring(stops, style.min, style.max);
      } else {
        coloring = radiusColoring(SPHERE_COLOR, undefined);
      }
      registerGlobalOverlay(SPHERE_LAYER_ID, () => glyphProp(geometry, coloring), geometry);
    }
  }
  syncSphereBaseHiding();
  render();
}

/**
 * Rebuilds the beam tube layer from the current state.
 *
 * Mirrors applySphereLayer, including the Deformed-shape warp: the segments are
 * built through `coordOf`, so the tubes follow a warped mesh exactly as the
 * sphere anchors do. There is no base-layer suppression — see BEAM_LAYER_ID.
 */
/**
 * Ray-cast sticks are clipped by their CENTRE (the mapper clips the one vertex
 * a glyph is built from), so a member straddling the Clip plane would be drawn
 * whole or dropped whole, where the tessellated tube is cut exactly. A long
 * member is the case where that shows, so beams draw tessellated tubes while
 * any pane has Clip on; `setCut` rebuilds the layer when that changes. Spheres
 * are small enough that the centre test is within one radius of exact.
 */
function beamsUseImpostors(): boolean {
  return backend.caps.stickImpostors && !panes.some((p) => p.clip.active);
}

/** One overlay layer per drawn profile shape (a glyph set has one source). */
const BEAM_LAYER_IDS = [BEAM_LAYER_ID, "beam:glyphs:rect", "beam:glyphs:ibeam"] as const;

function applyBeamLayer(): void {
  for (const id of BEAM_LAYER_IDS) removeLayer(id);
  if (beamState.enabled && model && prepared) {
    // The focused pane's warp — see applySphereLayer.
    const warp = computeWarpedGeometry(focusedPane());
    const prep = warp?.prepared ?? prepared;
    const info = beams();
    const coordOf = (nodeId: number) => coordOfPrep(prep, nodeId);
    const drawing = buildBeamDrawing(model, {
      includeConditions: beamState.includeConditions,
      fallbackDiameter: 2 * beamConstant(),
      coordOf,
    });
    if (drawing.profiles.length > 0) {
      // Impostor sticks cannot draw boxes or I-beams, and a clipped stick is
      // kept or dropped whole by its centre — so any non-circle profile forces
      // the tessellated path even where the backend could ray-cast.
      const impostors = beamsUseImpostors() && drawing.profiles.every((p) => p.shape === 0);
      let rMin = Infinity;
      let rMax = -Infinity;
      for (const p of drawing.profiles) {
        const r = Math.max(p.h, p.w) / 2;
        if (r < rMin) rMin = r;
        if (r > rMax) rMax = r;
      }
      if (!(rMax > rMin)) {
        rMin = 0;
        rMax = Math.max(rMax, 1e-12);
      }
      // Colour by the drawn size (area-equivalent radius for circles), so one
      // scale covers mixed shapes instead of clipping the profiles.
      const coloring = radiusColoring(
        BEAM_COLOR,
        beamState.colorBySection && info.withSection > 0
          ? {
              stops: getColormap(beamState.colormap).stops,
              min: rMin,
              max: rMax,
            }
          : undefined
      );
      const groups = new Map<0 | 1 | 2, number[]>();
      drawing.profiles.forEach((p, i) => {
        const list = groups.get(p.shape);
        if (list) list.push(i);
        else groups.set(p.shape, [i]);
      });
      for (const [shape, at] of groups) {
        const n = at.length;
        const centers = new Float32Array(n * 3);
        const axes = new Float32Array(n * 3);
        const radii = new Float32Array(n);
        const heights = new Float32Array(n);
        const widths = new Float32Array(n);
        for (let k = 0; k < n; k++) {
          const i = at[k];
          centers.set(drawing.centers.subarray(i * 3, i * 3 + 3), k * 3);
          axes.set(drawing.axes.subarray(i * 3, i * 3 + 3), k * 3);
          const p = drawing.profiles[i];
          radii[k] = p.h / 2;
          heights[k] = p.h;
          widths[k] = p.w;
        }
        const id = shape === 0 ? BEAM_LAYER_IDS[0] : shape === 1 ? BEAM_LAYER_IDS[1] : BEAM_LAYER_IDS[2];
        const geometry = backend.createGlyphGeometry(
          impostors
            ? stickImpostorSet({ centers, axes, radii, count: n }, beamState.thickness)
            : shape === 0
              ? beamGlyphSet({ centers, axes, radii, count: n }, beamState.thickness, beamState.resolution)
              : shape === 1
                ? beamBoxGlyphSet({ centers, axes, heights, widths, count: n }, beamState.thickness)
                : beamIBeamGlyphSet({ centers, axes, heights, widths, count: n }, beamState.thickness)
        );
        registerGlobalOverlay(id, () => glyphProp(geometry, coloring), geometry);
      }
    }
  }
  render();
}

// --- Shell sections / local axes (roadmap item 59) --------------------------

const SHELL_LAYER_ID = "shell:slab";
const AXES_LAYER_IDS = ["axes:x", "axes:y", "axes:z"] as const;
/** Anchor cap for the axes overlay: zooming reveals no more, by design. */
const AXES_CAP = 3000;
const AXES_COLORS: Record<"x" | "y" | "z", [number, number, number]> = {
  x: [0.85, 0.22, 0.2],
  y: [0.22, 0.65, 0.25],
  z: [0.22, 0.45, 0.85],
};
/** Solid slab tone: neutral, distinct from the cut cap. */
const SHELL_COLOR: [number, number, number] = [0.62, 0.68, 0.78];

/** Per-model memo, invalidated in buildScene next to beamStatsCache. */
let shellCellsCache: { cells: import("../src/parser/render/sections").ShellCell[]; skipped: number } | undefined;

function shellCellData(): { cells: import("../src/parser/render/sections").ShellCell[]; skipped: number } {
  if (!shellCellsCache) shellCellsCache = model ? shellCells(model) : { cells: [], skipped: 0 };
  return shellCellsCache;
}

const shellState = {
  enabled: false,
  /** Multiplier on thickness and offset (1 = faces measure exactly THICKNESS apart). */
  exaggeration: 1,
};

const axesState = {
  enabled: false,
  /** Arrow length in model units; undefined = the suggested 2% of the diagonal. */
  size: undefined as number | undefined,
  showBeams: true,
  showShells: true,
};

/** Arrow length to draw axes at: the panel constant, or 2% of the diagonal. */
function axesSize(): number {
  if (model && axesState.size !== undefined && Number.isFinite(axesState.size) && axesState.size > 0) {
    return axesState.size;
  }
  if (!model) return 1;
  const b = model.bounds;
  return 0.02 * (Math.hypot(b.max[0] - b.min[0], b.max[1] - b.min[1], b.max[2] - b.min[2]) || 1);
}

function shellInfo(): ShellPanelInfo {
  const { cells, skipped } = shellCellData();
  const properties = [...new Set(cells.map((c) => c.block.propertyIds?.[c.index]).filter((p): p is number => p !== undefined))];
  let thicknessMin = Infinity;
  let thicknessMax = -Infinity;
  for (const c of cells) {
    if (c.thickness < thicknessMin) thicknessMin = c.thickness;
    if (c.thickness > thicknessMax) thicknessMax = c.thickness;
  }
  return {
    cells: cells.length,
    skipped,
    properties,
    thicknessMin: cells.length > 0 ? thicknessMin : 0,
    thicknessMax: cells.length > 0 ? thicknessMax : 0,
  };
}

function applyShellLayer(): void {
  removeLayer(SHELL_LAYER_ID);
  if (shellState.enabled && model && prepared) {
    // The focused pane's warp — see applySphereLayer. Normals recompute from
    // the placed points, so a deformed shell slab stays valid.
    const warp = computeWarpedGeometry(focusedPane());
    const prep = warp?.prepared ?? prepared;
    const coordOf = (nodeId: number) => coordOfPrep(prep, nodeId);
    const { cells } = shellCellData();
    if (cells.length > 0) {
      const { geometry } = buildShellSlab(cells, coordOf, { exaggeration: shellState.exaggeration });
      if (geometry.points.length > 0) {
        const g = backend.createGeometry(geometry);
        registerGlobalOverlay(
          SHELL_LAYER_ID,
          () => {
            const prop = backend.createProp();
            prop.setGeometry(g);
            prop.setColoring({ kind: "none" });
            prop.setStyle({ color: SHELL_COLOR });
            return prop;
          },
          g
        );
      }
    }
  }
  render();
}

function applyAxesLayer(): void {
  for (const id of AXES_LAYER_IDS) removeLayer(id);
  if (!axesState.enabled || !model || !prepared) {
    render();
    return;
  }
  // Anchors + frames from the focused pane's warp (vectors follow the warp
  // exactly like quiver), decimated on a uniform grid to AXES_CAP.
  const warp = computeWarpedGeometry(focusedPane());
  const prep = warp?.prepared ?? prepared;
  const coordOf = (nodeId: number) => coordOfPrep(prep, nodeId);
  const anchors: number[] = [];
  const fx: number[] = [];
  const fy: number[] = [];
  const fz: number[] = [];
  if (axesState.showBeams) {
    const frames = beamLocalAxes(model, { includeConditions: beamState.includeConditions, coordOf });
    for (let i = 0; i < frames.order.length; i++) {
      const { block, index } = frames.order[i];
      const a = coordOf(block.connectivity[index * block.stride]);
      const c = coordOf(block.connectivity[index * block.stride + 1]);
      if (!a || !c) continue;
      anchors.push((a[0] + c[0]) / 2, (a[1] + c[1]) / 2, (a[2] + c[2]) / 2);
      fx.push(frames.x[i * 3], frames.x[i * 3 + 1], frames.x[i * 3 + 2]);
      fy.push(frames.y[i * 3], frames.y[i * 3 + 1], frames.y[i * 3 + 2]);
      fz.push(frames.z[i * 3], frames.z[i * 3 + 1], frames.z[i * 3 + 2]);
    }
  }
  if (axesState.showShells) {
    const { cells } = shellCellData();
    for (const cell of cells) {
      const pts: Array<readonly [number, number, number]> = [];
      let missing = false;
      for (const id of cell.corners) {
        const p = coordOf(id);
        if (!p) {
          missing = true;
          break;
        }
        pts.push(p);
      }
      if (missing || pts.length < 3) continue;
      // Display frame: x along the first edge, z along the face normal, y to
      // complete the right-handed set. Geometric, not the Kratos material
      // axes — the panel says so.
      const ex: [number, number, number] = [pts[1][0] - pts[0][0], pts[1][1] - pts[0][1], pts[1][2] - pts[0][2]];
      const exLen = Math.hypot(ex[0], ex[1], ex[2]);
      if (!(exLen > 0)) continue;
      const ux: [number, number, number] = [ex[0] / exLen, ex[1] / exLen, ex[2] / exLen];
      const n = newellNormal(pts);
      const uy: [number, number, number] = [n[1] * ux[2] - n[2] * ux[1], n[2] * ux[0] - n[0] * ux[2], n[0] * ux[1] - n[1] * ux[0]];
      const uyLen = Math.hypot(uy[0], uy[1], uy[2]);
      if (!(uyLen > 0)) continue;
      const vy: [number, number, number] = [uy[0] / uyLen, uy[1] / uyLen, uy[2] / uyLen];
      let cx = 0;
      let cy = 0;
      let cz = 0;
      for (const p of pts) {
        cx += p[0];
        cy += p[1];
        cz += p[2];
      }
      anchors.push(cx / pts.length, cy / pts.length, cz / pts.length);
      fx.push(...ux);
      fy.push(...vy);
      fz.push(...n);
    }
  }
  const kept = decimateAnchors(Float32Array.from(anchors), AXES_CAP);
  if (kept.length > 0) {
    const size = axesSize();
    const at = (src: number[], k: number): [number, number, number] => [src[k * 3], src[k * 3 + 1], src[k * 3 + 2]];
    for (const [axis, values, layerId] of [
      ["x", fx, AXES_LAYER_IDS[0]],
      ["y", fy, AXES_LAYER_IDS[1]],
      ["z", fz, AXES_LAYER_IDS[2]],
    ] as const) {
      const points = new Float32Array(kept.length * 3);
      const vectors = new Float32Array(kept.length * 3);
      kept.forEach((src, dst) => {
        points.set(anchors.slice(src * 3, src * 3 + 3), dst * 3);
        const [vx, vy, vz] = at(values, src);
        vectors.set([vx, vy, vz], dst * 3);
      });
      const magnitudes = new Float32Array(kept.length).fill(1);
      const geometry = backend.createGlyphGeometry(quiverGlyphSet({ points, vectors, magnitudes }, size));
      const coloring = quiverColoring(getColormap(DEFAULT_COLORMAP).stops, 1, 1, AXES_COLORS[axis]);
      registerGlobalOverlay(layerId, () => glyphProp(geometry, coloring), geometry);
    }
  }
  render();
}

/**
 * One anchor + radius per one-node cell, plus the active field component per
 * particle when colouring by a field. Nodal fields (DEM PostVelocity,
 * PostRadius, a NodalData block) key by the particle's node; Elemental and
 * Conditional fields key by the element/condition id.
 */
function buildSphereData(
  prep: PreparedNodes,
  fieldColor?: { info: FieldInfo; component: FieldComponent; scale: number }
):
  | { points: Float32Array; radii: Float32Array; colorValues?: Float32Array; colorName?: string }
  | undefined {
  if (!model) return undefined;
  const field = radiusField(model);
  const byId = new Map<number, number>();
  if (field) {
    for (let i = 0; i < field.ids.length; i++) byId.set(field.ids[i], field.values[i]);
  }
  const nodalRadius = field?.kind === "Nodal";
  const colorInfo = fieldColor?.info;
  const nodalColor = colorInfo?.field.kind === "Nodal";
  // Sized up front rather than grown as number[]: a DEM file has a million
  // particles, and the boxed intermediate would be ~24 MB of pure churn.
  const total = spheres().cells;
  const points = new Float32Array(total * 3);
  const radii = new Float32Array(total);
  const colorValues = colorInfo ? new Float32Array(total) : undefined;
  const fallback = sphereConstant();
  let w = 0;
  for (const block of sphereBlocks(model)) {
    for (let c = 0; c < block.count; c++) {
      const anchor = coordOfPrep(prep, block.connectivity[c]);
      if (!anchor) continue;
      const r = byId.get(nodalRadius ? block.connectivity[c] : block.entityIds[c]);
      points[w * 3] = anchor[0];
      points[w * 3 + 1] = anchor[1];
      points[w * 3 + 2] = anchor[2];
      // A cell the field does not cover falls back to the panel constant —
      // that is the whole reason a radius-less particle file renders at all.
      radii[w] = r !== undefined && r > 0 ? r : fallback;
      if (colorInfo && colorValues && fieldColor) {
        const key = nodalColor ? block.connectivity[c] : block.entityIds[c];
        const v = scalarAt(colorInfo, key, fieldColor.component);
        colorValues[w] = v === undefined ? NaN : v / fieldColor.scale;
      }
      w++;
    }
  }
  const sliced = w !== total;
  return {
    points: sliced ? points.subarray(0, w * 3) : points,
    radii: sliced ? radii.subarray(0, w) : radii,
    ...(colorValues ? { colorValues: sliced ? colorValues.subarray(0, w) : colorValues } : {}),
  };
}

/**
 * Suppresses the base one-node layers while the glyphs stand in for them.
 *
 * Distinct from syncPaneDimming: those layers are not *dimmed under* an overlay,
 * they are *replaced* by it — left drawn they double-draw as GL points inside
 * every sphere. It writes `Layer.suppressed`, never `Layer.visible`, so the
 * outline checkbox keeps showing what the user asked for and snapshotVisibility
 * cannot persist a temporary suppression as a preference across a frame change.
 */
function syncSphereBaseHiding(): void {
  const active = layers.has(SPHERE_LAYER_ID);
  for (const block of model ? sphereBlocks(model) : []) {
    const layer = layers.get(blockLayerId(block));
    if (!layer) continue;
    layer.suppressed = active || undefined;
    applyLayerVisibility(layer);
  }
}

// --- Field visualization ------------------------------------------------
//
// Every function below takes the PANE it is working on: the field settings are
// per-pane, the panel edits the focused one, and a model rebuild has to run
// them for all of them (applyFieldModeAll).
function selectedFieldInfo(pane: Pane): FieldInfo | undefined {
  return scopeInfos(pane).find((i) => i.key === pane.field.selectedKey);
}

// True when the model carries volume cells (isosurface yields surfaces, not lines).
function modelHasVolume(src: MdpaModel | undefined = model): boolean {
  if (!src) return false;
  for (const block of src.blocks) {
    if (isVolumeBlock(block)) return true;
  }
  return false;
}

// Picks a sensible default iso value + reconciles modes with the new selection.
function resetFieldStateForSelection(pane: Pane): void {
  const info = selectedFieldInfo(pane);
  if (!info) return;
  const fs = pane.field;
  fs.component = "mag";
  fs.rangeOverride = undefined; // the old override belonged to a different field's range
  fs.thresholdRange = undefined; // ditto — the window was scaled to the previous field's data
  fs.displayUnit = undefined; // ditto — the unit belonged to the previous field's dimensions
  fs.tensorInvariant = info.isTensor ? "vonMises" : undefined;
  fs.tensorCylindrical = "none";
  const [min, max] = rangeForComponent(info, "mag");
  fs.isoValues = [(min + max) / 2];
  // Drop modes the newly-selected variable can't drive (quiver needs a vector
  // or tensor, iso needs a scalar or derived tensor invariant).
  if (!info.isVector && !info.isTensor) fs.modes.delete("quiver");
  if (info.isVector && !info.isTensor) fs.modes.delete("iso");
  // Ensure at least one applicable mode is on so the panel isn't inert.
  if (fs.modes.size === 0) {
    fs.modes.add(info.isVector && !info.isTensor ? "quiver" : "contour");
  }
}

// A requested field can arrive after the frame geometry. Apply the component
// after onFieldValuesLoaded resets the default component, never before it.
let pendingReview: ReviewContour | undefined;

function finishReview(request: ReviewContour, error?: string): void {
  pendingReview = undefined;
  if (error) toast(error);
  vscode.postMessage({ type: "reviewContourResult", version: 1, requestId: request.requestId, ok: !error, error });
}

function showReviewContour(request: ReviewContour): void {
  if (pendingReview && pendingReview !== request) finishReview(pendingReview, "Review selection superseded.");
  const pane = focusedPane();
  if (!model || recordingActive || isComparePane(pane) || currentFrameIndex !== request.frame ||
      currentStepKind !== "time" || currentStepLabel !== String(request.time)) {
    return finishReview(request, "The reviewed frame is not active in the primary viewer.");
  }
  const matches = fieldInfos.filter(i => i.field.kind === request.kind && i.field.variable === request.field && !i.recovered);
  const info = matches[0];
  const component = info && reviewComponent(request.component, info.field.components);
  if (matches.length !== 1 || component === undefined) {
    return finishReview(request, "The reviewed field or component is unavailable or ambiguous on this frame.");
  }
  if (!ensureFieldValues([info.key])) {
    pendingReview = request;
    return;
  }
  const state = pane.field;
  state.selectedKey = info.key;
  state.modes.clear();
  state.modes.add("contour");
  resetFieldStateForSelection(pane);
  state.gaussDisplayMode = "elementMean";
  if (info.isTensor) state.tensorInvariant = "raw";
  state.component = component;
  fieldPanelCollapsed = false;
  showFieldPanel();
  finishReview(request);
}

function toggleFieldPanel(): void {
  if (fieldVisible) hideFieldPanel();
  else showFieldPanel();
}

function showFieldPanel(): void {
  if (!model) return;
  renderFieldPanelUI();
  fieldPanelEl.style.display = "";
  fieldVisible = true;
  document.querySelector('#toolbar button[data-action="field"]')?.classList.add("active");
  applyFieldModeAll();
  emitPanelFocused("field");
}

/**
 * Opens the Field panel (if not already) focused on one variable in Contour
 * mode — the "compute, then display on mesh" half of the Variables panel
 * (variablesPanel.ts), called right after `consumePendingFocus()` reports a
 * row's output field landed on the model. `key` is a `fieldKey`-shaped
 * `${kind}:${variable}` string.
 */
function focusVariableField(key: string): void {
  if (!model) return;
  if (!fieldVisible) showFieldPanel();
  const pane = focusedPane();
  const fs = pane.field;
  fs.selectedKey = key;
  fs.modes.add("contour");
  resetFieldStateForSelection(pane);
  renderFieldPanelUI();
  applyFieldMode(pane);
}

/** An embedder's "show this field" request, applied to the focused pane. Display only. */
function setFieldDisplay(request: FieldDisplayRequest): { ok: boolean; message?: string; field?: string; component?: string; range?: [number, number]; available?: string[] } {
  if (!model) return { ok: false, message: "No mesh is loaded yet.", available: [] };
  const pane = focusedPane();
  const fields = scopeInfos(pane).map((i) => ({ key: i.key, kind: i.field.kind, variable: i.field.variable, components: i.field.components }));
  const choice = resolveFieldDisplay(fields, request, fieldVisible ? pane.field.selectedKey : "");
  if (!choice.ok) return choice;
  if (choice.key !== pane.field.selectedKey || !fieldVisible) focusVariableField(choice.key);
  const fs = pane.field;
  if (choice.component !== undefined && choice.component !== fs.component) {
    fs.component = choice.component as FieldComponent;
    fs.rangeOverride = undefined;
    fs.thresholdRange = undefined;
  }
  const info = selectedFieldInfo(pane)!;
  if (choice.range !== undefined) {
    const scale = paneDisplayScale(pane, info);
    fs.rangeOverride = choice.range ? [choice.range[0] * scale, choice.range[1] * scale] : undefined;
  }
  renderFieldPanelUI();
  applyFieldMode(pane);
  const scale = paneDisplayScale(pane, info);
  return {
    ok: true,
    field: choice.key,
    component: info.field.components === 1 ? "scalar" : componentLabel(fs.component, info.field.components),
    ...(fs.rangeOverride ? { range: [fs.rangeOverride[0] / scale, fs.rangeOverride[1] / scale] as [number, number] } : {}),
  };
}

/** Open the Plots pane on a histogram of the pane's selected field and component (Field panel button and the `plotField` command). */
function plotDisplayedField(pane: Pane): void {
  const info = selectedFieldInfo(pane);
  if (!info) {
    toast("Pick a field in the Field panel first.");
    return;
  }
  const comp = info.isVector ? currentComponent(pane) : 0;
  vscode.postMessage({
    type: "plotOpen",
    preset: { type: "recipe", id: "fieldDistribution", params: { variable: info.field.variable, kind: info.field.kind, components: info.field.components, component: comp === "mag" ? "magnitude" : comp, timeStep: timelineFrameCount > 1 ? currentFrameIndex : undefined } },
  });
}

function hideFieldPanel(): void {
  fieldPanelEl.style.display = "none";
  fieldVisible = false;
  fieldPanelCollapsed = false;
  // The panel is the switch for the whole feature, so closing it clears every
  // pane's overlays, not only the focused one's.
  eachPane((p) => {
    clearPaneFieldOverlays(p);
    p.scalarBar.setVisible(false);
    // Cap reverts to its neutral color once the field is gone.
    if (p.clip.active) buildCutCap(p);
  });
  syncPaneDimming();
  document.querySelector('#toolbar button[data-action="field"]')?.classList.remove("active");
  render();
}

function parseFrameVec3(s: string): [number, number, number] | undefined {
  const parts = s.split(",").map((p) => Number(p.trim()));
  if (parts.length !== 3 || !parts.every((v) => Number.isFinite(v))) return undefined;
  return [parts[0], parts[1], parts[2]];
}

function applyFrameTransform(pane: Pane): void {
  const info = selectedFieldInfo(pane);
  const src = scopeModel(pane);
  if (!info || !src) {
    frameError = "Pick a field first.";
    renderFieldPanelUI();
    return;
  }
  if (frameForm.type === "off") {
    clearFrameTransform();
    return;
  }
  let frame: CoordinateFrame | undefined;
  if (frameForm.type === "cartesian") {
    const xAxis = parseFrameVec3(frameForm.xAxis);
    const yAxis = parseFrameVec3(frameForm.yAxis);
    if (!xAxis || !yAxis) {
      frameError = "Cartesian frame needs X and Y axes as x,y,z of finite numbers.";
      renderFieldPanelUI();
      return;
    }
    const origin = parseFrameVec3(frameForm.origin);
    frame = origin ? { type: "cartesian", xAxis, yAxis, origin } : { type: "cartesian", xAxis, yAxis };
  } else {
    const axis = parseFrameVec3(frameForm.axis) ?? [0, 0, 1];
    const origin = parseFrameVec3(frameForm.origin) ?? [0, 0, 0];
    frame = { type: "cylindrical", axis, origin };
  }
  let layout: unknown;
  if (info.isTensor) {
    const raw = frameForm.layout.trim();
    if (!raw) {
      frameError = `Field "${info.field.variable}" needs an explicit tensor layout (never inferred).`;
      renderFieldPanelUI();
      return;
    }
    if (raw === "full3x3") layout = "full3x3";
    else {
      try {
        layout = JSON.parse(raw);
      } catch {
        frameError = "Tensor layout must be JSON or full3x3.";
        renderFieldPanelUI();
        return;
      }
    }
  }
  const r = transformFieldModel(src, {
    variable: info.field.variable,
    kind: info.field.kind,
    frame,
    ...(layout !== undefined ? { layout: layout as never } : {}),
  });
  if ("problem" in r) {
    frameError = r.problem;
    renderFieldPanelUI();
    return;
  }
  const out = r.model.fields.find((f) => f.variable === r.result.output && f.kind === r.result.kind);
  if (!out) {
    frameError = "Transform produced no field.";
    renderFieldPanelUI();
    return;
  }
  transformedField = { ...out, ids: Int32Array.from(out.ids), values: Float64Array.from(out.values) };
  transformSourceKey = info.key;
  frameError = undefined;
  const fieldInfo = buildFieldInfo(transformedField);
  fieldInfo.recovered = true;
  fieldInfo.derivedNote = "Transformed to a user coordinate frame: display-only, never saved or exported.";
  fieldInfos = [...fieldInfos.filter((i) => i.key !== fieldInfo.key), fieldInfo];
  pane.field.selectedKey = fieldInfo.key;
  resetFieldStateForSelection(pane);
  renderFieldPanelUI();
  applyFieldMode(pane);
}

function clearFrameTransform(): void {
  if (transformedField) {
    const key = `${transformedField.kind}:${transformedField.variable}`;
    fieldInfos = fieldInfos.filter((i) => i.key !== key);
    for (const p of panes) {
      if (p.field.selectedKey === key) {
        p.field.selectedKey = transformSourceKey || fieldInfos[0]?.key || "";
        resetFieldStateForSelection(p);
      }
    }
  }
  transformedField = undefined;
  transformSourceKey = "";
  frameError = undefined;
  frameForm.type = "off";
  if (fieldVisible) renderFieldPanelUI();
  for (const p of panes) applyFieldMode(p);
}

function renderFieldPanelUI(): void {
  const pane = focusedPane();
  const fs = pane.field;
  const rawInfos = scopeInfos(pane);
  const resolved = resolvedFieldInfo(pane);
  const infos =
    resolved && resolved.key !== fs.selectedKey
      ? rawInfos.map((i) => (i.key === fs.selectedKey ? { ...resolved, key: fs.selectedKey, isTensor: true } : i))
      : rawInfos;
  const state: FieldPanelState = {
    infos,
    selectedKey: fs.selectedKey,
    modes: fs.modes,
    colormap: fs.colormap,
    component: fs.component,
    rangeOverride: fs.rangeOverride,
    displayUnit: fs.displayUnit,
    log: fs.log,
    bands: fs.bands,
    scalarBar: fs.scalarBar,
    scalarBarOrientation: fs.scalarBarOrientation,
    isoValues: fs.isoValues,
    scale: fs.scale,
    deformKey: fs.deformKey,
    deformScale: effectiveDeformScale(pane),
    deformOutline: fs.deformOutline ?? false,
    symmetric: fs.symmetric,
    showExtremes: fs.showExtremes,
    extremes: fieldExtremeRows(pane),
    deformAuto: fs.deformAuto && !!selectedDeformInfo(pane)?.isVector,
    hasVolume: modelHasVolume(scopeModel(pane)),
    thresholdRange: fs.thresholdRange,
    thresholdRule: fs.thresholdRule,
    tensorInvariant: fs.tensorInvariant,
    tensorCylindrical: fs.tensorCylindrical,
    tensorConcrete: fs.tensorConcrete,
    gaussDisplayMode: fs.gaussDisplayMode,
    paneLabel: paneLabel(focusedPaneIndex(), panes.length),
    collapsed: fieldPanelCollapsed,
    frameForm: { ...frameForm },
    frameError,
    frameActiveKey: transformedField ? `${transformedField.kind}:${transformedField.variable}` : undefined,
  };
  // Every handler writes the FOCUSED pane's state and rebuilds only that pane.
  const rebuild = (): void => applyFieldMode(pane);
  renderFieldPanel(fieldPanelEl, state, {
    onClose: () => hideFieldPanel(),
    onToggleCollapse: () => {
      fieldPanelCollapsed = !fieldPanelCollapsed;
      renderFieldPanelUI();
    },
    onSelectVariable: (key) => {
      fs.selectedKey = key;
      resetFieldStateForSelection(pane);
      renderFieldPanelUI();
      rebuild();
    },
    onSelectGaussDisplayMode: (mode) => {
      fs.gaussDisplayMode = mode;
      renderFieldPanelUI();
      rebuild();
    },
    onToggleMode: (mode) => {
      if (fs.modes.has(mode)) fs.modes.delete(mode);
      else {
        fs.modes.add(mode);
        if (mode === "deformed") fs.deformAutoScale = undefined; // Auto is taken from the frame on screen now
      }
      renderFieldPanelUI();
      rebuild();
    },
    onSymmetric: (on) => {
      fs.symmetric = on;
      fs.symmetricTouched = true;
      renderFieldPanelUI();
      rebuild();
    },
    onGoToExtreme: (which) => goToExtreme(which),
    onShowExtremes: (on) => {
      fs.showExtremes = on;
      renderFieldPanelUI();
      rebuild();
    },
    onSelectColormap: (name) => {
      fs.colormap = name;
      if (!fs.symmetricTouched) fs.symmetric = isDivergingColormap(name);
      renderFieldPanelUI();
      rebuild();
    },
    onSelectComponent: (c) => {
      fs.component = c;
      // Both windows were scaled to the previous component's data range.
      fs.rangeOverride = undefined;
      fs.thresholdRange = undefined;
      renderFieldPanelUI();
      rebuild();
    },
    onSelectTensorInvariant: (inv) => {
      fs.tensorInvariant = inv;
      fs.rangeOverride = undefined;
      fs.thresholdRange = undefined;
      if (inv === "raw") fs.modes.delete("iso");
      renderFieldPanelUI();
      rebuild();
    },
    onSelectTensorCylindrical: (axis) => {
      fs.tensorCylindrical = axis;
      fs.rangeOverride = undefined;
      fs.thresholdRange = undefined;
      renderFieldPanelUI();
      rebuild();
    },
    onTensorConcreteChange: (params) => {
      fs.tensorConcrete = params;
      fs.rangeOverride = undefined;
      fs.thresholdRange = undefined;
      renderFieldPanelUI();
      rebuild();
    },
    onFrameType: (type) => {
      frameForm.type = type;
      frameError = undefined;
      renderFieldPanelUI();
    },
    onFrameInput: (field, value) => {
      (frameForm as Record<string, string>)[field] = value;
      renderFieldPanelUI();
    },
    onApplyFrameTransform: () => {
      applyFrameTransform(pane);
    },
    onClearFrameTransform: () => {
      clearFrameTransform();
    },
    onSelectDisplayUnit: (unit) => {
      fs.displayUnit = unit;
      // Windows scaled to the old unit no longer mean anything.
      fs.rangeOverride = undefined;
      fs.thresholdRange = undefined;
      renderFieldPanelUI();
      rebuild();
    },
    onRangeOverride: (range) => {
      // Panel numbers are in display units; storage is in field units.
      const info = selectedFieldInfo(pane);
      const scale = info ? paneDisplayScale(pane, info) : 1;
      fs.rangeOverride = range ? [range[0] * scale, range[1] * scale] : undefined;
      renderFieldPanelUI();
      rebuild();
    },
    onLog: (v) => {
      fs.log = v;
      renderFieldPanelUI();
      rebuild();
    },
    onBands: (n) => {
      fs.bands = n;
      renderFieldPanelUI();
      rebuild();
    },
    onScalarBar: (v) => {
      fs.scalarBar = v;
      renderFieldPanelUI();
      rebuild();
    },
    onScalarBarOrientation: (orientation) => {
      fs.scalarBarOrientation = orientation;
      renderFieldPanelUI();
      rebuild();
    },
    onIsoValues: (values) => {
      // Panel sliders are in display units; storage is in field units.
      const info = selectedFieldInfo(pane);
      const scale = info ? paneDisplayScale(pane, info) : 1;
      fs.isoValues = values.map((v) => v * scale);
      scheduleIsoRebuild();
    },
    onIsoCount: (count) => {
      const info = selectedFieldInfo(pane);
      if (!info) return;
      const [min, max] = effectiveScalarRange(pane, info);
      const scale = paneDisplayScale(pane, info);
      fs.isoValues = spacedIsoValues(min, max, count).map((v) => v * scale);
      renderFieldPanelUI();
      scheduleIsoRebuild();
    },
    onScale: (v) => {
      fs.scale = v;
      rebuild();
    },
    onSelectDeformField: (key) => {
      fs.deformKey = key;
      fs.deformAutoScale = undefined;
      rebuild();
    },
    onDeformScale: (v) => {
      fs.deformScale = v;
      fs.deformAuto = false; // a typed factor turns Auto off
      // The panel updates its own row: re-rendering it here would end the drag.
      applyWarpStep(pane);
      scheduleViewSave();
    },
    onDeformAuto: (on) => {
      fs.deformAuto = on;
      fs.deformAutoScale = undefined; // recompute from the frame on screen
      renderFieldPanelUI();
      rebuild();
    },
    onDeformOutline: (on) => {
      fs.deformOutline = on;
      renderFieldPanelUI();
      rebuild();
    },
    onThresholdRange: (range) => {
      // Panel numbers are in display units; storage is in field units.
      const info = selectedFieldInfo(pane);
      const scale = info ? paneDisplayScale(pane, info) : 1;
      fs.thresholdRange = range ? [range[0] * scale, range[1] * scale] : undefined;
      renderFieldPanelUI();
      rebuild();
    },
    onThresholdRule: (rule) => {
      fs.thresholdRule = rule;
      rebuild();
    },
    onCopyToAllPanes: () => {
      for (const other of panes) {
        if (other === pane) continue;
        other.field = clonePaneFieldState(fs);
        applyFieldMode(other);
      }
      render();
    },
    onRevealVariable: (key) => {
      revealVariableRow(key);
    },
    onPlotField: () => plotDisplayedField(pane),
    onExportDerived: (what) => {
      const info = selectedFieldInfo(pane);
      if (!info) return;
      const comp = info.isVector ? currentComponent(pane) : "mag";
      if (what === "isosurface") {
        const values = fs.isoValues.length ? fs.isoValues : [(info.scalarMin + info.scalarMax) / 2];
        vscode.postMessage({
          type: "menuExportDerived",
          derive: { kind: "isosurface", variable: info.field.variable, values, component: comp },
        });
        return;
      }
      // The window the panel is showing (the full range when never narrowed).
      const range = fs.thresholdRange ?? rangeForComponent(info, comp);
      vscode.postMessage({
        type: "menuExportDerived",
        derive: {
          kind: "threshold",
          variable: info.field.variable,
          fieldKind: info.field.kind,
          component: comp,
          range,
          rule: fs.thresholdRule,
          output: what === "thresholdSkin" ? "skin" : "region",
        },
      });
    },
  });
}

// --- Per-pane overlays ----------------------------------------------------
//
// The field overlays and the cut cap are the only actors that differ per pane
// in GEOMETRY rather than merely in properties, so they live on the pane
// instead of in the global `layers` map: one actor, one renderer, no props
// array. That is also why the loops over `layers` elsewhere no longer have to
// skip them.

/** Adds a pre-built overlay prop (with its own geometry) to one pane only. */
function registerPaneOverlay(pane: Pane, id: string, prop: RProp): void {
  removePaneOverlay(pane, id);
  prop.setVisible(true);
  // Overlay/replacement layers never carry the per-cell entity pick maps a base
  // block layer does — see Layer.pickKind — so they must not intercept clicks.
  prop.setPickable(false);
  prop.setStyle(lightingStyle());
  pane.view.addProp(prop);
  pane.overlays.set(id, prop);
  if (pane.clip.active && !CUT_CAP_LAYER_IDS.includes(id)) {
    // The cap sits exactly ON the plane; clipping its mapper would erase it.
    prop.setClipPlane(pane.clipPlane);
  }
}

function removePaneOverlay(pane: Pane, id: string): void {
  const prop = pane.overlays.get(id);
  if (!prop) return;
  pane.view.removeProp(prop);
  prop.dispose();
  prop.geometry?.dispose();
  pane.overlays.delete(id);
}

/** A glyph-layer prop over shared glyph geometry. */
function glyphProp(geometry: RGeometry, coloring: ScalarColoring): RProp {
  const prop = backend.createProp();
  prop.setColoring(coloring);
  prop.setGeometry(geometry);
  return prop;
}

/** Removes this pane's contour/quiver/iso/threshold actors (not the cut cap). */
function clearPaneFieldOverlays(pane: Pane): void {
  pane.warpSurface = undefined;
  for (const id of [...pane.overlays.keys()].filter(isFieldLayerId)) {
    removePaneOverlay(pane, id);
  }
  clearIsoLabels(pane);
}

/** Removes everything this pane draws of its own. */
function clearPaneOverlays(pane: Pane): void {
  pane.warpSurface = undefined;
  clearIsoLabels(pane);
  for (const id of [...pane.overlays.keys()]) removePaneOverlay(pane, id);
}

// Global overlay layers that must never be dimmed under a colour overlay, and
// never trigger the dimming themselves: they replace or annotate the base
// rendering rather than colouring it, and wireframe spheres and wireframe
// arrowheads are both unreadable. (The per-pane field and cut-cap actors are
// not in `layers` at all, so they need no entry here.)
function isOverlayLayer(id: string): boolean {
  return (
    id === "analysis-feature-edges" ||
    id === STREAMLINE_LAYER_ID ||
    id === STREAMLINE_SEED_LAYER_ID ||
    id === PLOT_PROFILE_LINE_ID ||
    id === PLOT_PROFILE_CURSOR_ID ||
    id === LOD_LAYER_ID ||
    id === LOD_PREVIEW_LAYER_ID ||
    id === CONSTRAINT_LINKS_ID ||
    MESHSIZE_LAYER_IDS.includes(id) ||
    id.startsWith(SEL_LAYER_PREFIX) ||
    id.startsWith(USER_LAYER_PREFIX) ||
    id === SPHERE_LAYER_ID ||
    (BEAM_LAYER_IDS as readonly string[]).includes(id) ||
    id === NORMALS_LAYER_ID ||
    id === NORMALS_BAD_ID
  );
}

/**
 * Base-dimming policy, per pane: a pane whose own field overlay is showing
 * draws its base layers as wireframe so the colour reads; a pane with no
 * overlay keeps them solid, even while a sibling pane has one.
 *
 * Mesh-size colouring is global (one panel, one layer in every pane), so it
 * correctly dims every pane.
 */
function paneWantsDim(pane: Pane): boolean {
  return (
    [...pane.overlays.keys()].some(isFieldLayerId) || layers.has(MESHSIZE_FIELD_ID)
  );
}

function syncPaneDimming(): void {
  const solid = wireframe ? 1 : 2;
  panes.forEach((pane, i) => {
    const dim = paneWantsDim(pane);
    if (dim === pane.dimmed) return;
    pane.dimmed = dim;
    for (const [id, layer] of layers) {
      if (isOverlayLayer(id)) continue;
      layer.props[i]?.setStyle({ representation: dim ? 1 : solid });
    }
  });
}

/**
 * Registers a GLOBAL overlay layer (mesh-size colouring, face normals, sphere
 * and beam glyphs, the LOD surface): one prop per pane, built by the given
 * factory over `geometry`, which the layer owns and disposes.
 *
 * A factory rather than a finished prop because every pane needs its own
 * mapper to hold its own clipping plane. The factory is cheap by construction —
 * the geometry is uploaded once by the caller and merely referenced, so
 * building one prop per pane copies nothing.
 */
function registerGlobalOverlay(id: string, make: () => RProp, geometry: RGeometry): void {
  removeLayer(id);
  const layer: Layer = {
    id,
    props: [],
    color: [1, 1, 1],
    paletteIndex: -1,
    visible: true,
    built: true,
    opacity: 1,
    geometry,
  };
  panes.forEach((pane) => {
    const prop = make();
    prop.setVisible(true);
    // Overlay/replacement layers never carry the per-cell entity pick maps a
    // base block layer does — see Layer.pickKind — so they must not intercept
    // clicks.
    prop.setPickable(false);
    prop.setStyle(lightingStyle());
    if (pane.clip.active) prop.setClipPlane(pane.clipPlane);
    pane.view.addProp(prop);
    layer.props.push(prop);
  });
  layers.set(id, layer);
}

// Collects render cells for the given entity kinds (or all blocks).
function collectCells(kinds: EntityKind[] | "all", pane?: Pane): Cell[] {
  const cells: Cell[] = [];
  const src = pane ? scopeModel(pane) : model;
  if (!src) return cells;
  for (const block of src.blocks) {
    if (kinds !== "all" && !kinds.includes(block.kind)) continue;
    for (let i = 0; i < block.count; i++) {
      cells.push({
        cellType: block.vtkCellType,
        nodeIds: block.connectivity.subarray(i * block.stride, (i + 1) * block.stride),
        entityId: block.entityIds[i],
      });
    }
  }
  return cells;
}

// The vector FieldInfo currently selected to drive the deformation, if any.
function selectedDeformInfo(pane: Pane): FieldInfo | undefined {
  return scopeInfos(pane).find((i) => i.key === pane.field.deformKey && isDeformable(i));
}

// The factor the warp uses. Auto (vector displacement only; a scalar relief has
// no natural length) is computed once from the frame on screen and then held,
// so scrubbing the timeline does not change the picture's scale.
function effectiveDeformScale(pane: Pane): number {
  const fs = pane.field;
  if (!fs.deformAuto) return fs.deformScale;
  const info = selectedDeformInfo(pane);
  if (!info || !info.isVector) return fs.deformScale;
  if (fs.deformAutoScale === undefined) {
    const [, maxMag] = computeFieldRange(info.field, "mag");
    const b = scopeModel(pane)?.bounds;
    const diag = b ? Math.hypot(b.max[0] - b.min[0], b.max[1] - b.min[1], b.max[2] - b.min[2]) : 0;
    fs.deformAutoScale = autoDeformScale(maxMag, diag);
  }
  return fs.deformAutoScale;
}

// When deformed shape is active, produce a warped copy of the geometry
// (coords += deformScale · displacement). Everything else (topology, fields) is
// shared by reference so all field layers render on the deformed geometry.
function computeWarpedGeometry(pane: Pane): { prepared: PreparedNodes; model: MdpaModel } | null {
  const scope = scopeModel(pane);
  const scopePrep = scopePrepared(pane);
  if (!pane.field.modes.has("deformed") || !scopePrep || !scope) return null;
  const info = selectedDeformInfo(pane);
  if (!info) return null;
  const coords = new Float32Array(scopePrep.coords); // copy (never mutate the reference)
  const scale = effectiveDeformScale(pane) * modeFactor(pane);
  for (let i = 0; i < scope.nodeCount; i++) {
    if (!info.isVector) {
      // Relief: a nodal scalar lifts the point along +Z.
      const h = scalarAt(info, scope.nodeIds[i]);
      if (h !== undefined && Number.isFinite(h)) coords[i * 3 + 2] += scale * h;
      continue;
    }
    const v = vectorAt(info, scope.nodeIds[i]);
    if (!v) continue;
    coords[i * 3] += scale * v[0];
    coords[i * 3 + 1] += scale * v[1];
    coords[i * 3 + 2] += scale * v[2];
  }
  return { prepared: { index: scopePrep.index, coords }, model: { ...scope, coords } };
}

/**
 * The undeformed reference for one node (roadmap item 90): base coordinates,
 * deformed coordinates at the pane's current scale, and the true displacement
 * — the same composition `computeWarpedGeometry` uses, so Inspect reports
 * base + scale × displacement = deformed to round-off. Undefined when the pane
 * is not deformed by a field with a value at this node.
 *
 * Mode animation multiplies the warp (`modeFactor`); the outline stays at the
 * base shape either way, and so do these numbers.
 */
function nodeDeformRef(
  pane: Pane,
  nodeId: number
): { base: Vec3; deformed: Vec3; displacement: Vec3 } | undefined {
  if (!pane.field.modes.has("deformed")) return undefined;
  const info = selectedDeformInfo(pane);
  const basePrep = scopePrepared(pane);
  if (!info || !basePrep) return undefined;
  const base = coordOfPrep(basePrep, nodeId);
  if (!base) return undefined;
  const scale = effectiveDeformScale(pane) * modeFactor(pane);
  if (info.isVector) {
    const v = vectorAt(info, nodeId);
    if (!v) return undefined;
    return { base, deformed: warpVectorPoint(base, v, scale), displacement: v };
  }
  const h = scalarAt(info, nodeId);
  if (h === undefined || !Number.isFinite(h)) return undefined;
  return { base, deformed: warpReliefPoint(base, h, scale), displacement: [0, 0, h] };
}

/**
 * The followed node's position on screen (roadmap item 91): the deformed
 * position when the focused pane is deformed with a value at this node, else
 * the node's base coordinates in the current frame. Undefined when the node
 * is not in the frame — the camera stays and following continues.
 */
function followedNodePosition(nodeId: number): [number, number, number] | undefined {
  const pane = focusedPane();
  const prep = scopePrepared(pane);
  if (!prep) return undefined;
  return nodeDeformRef(pane, nodeId)?.deformed ?? coordOfPrep(prep, nodeId);
}

/** Starts following `nodeId` through the timeline, stating it in the status bar. */
function startFollow(nodeId: number): void {
  const pos = followedNodePosition(nodeId);
  if (!pos) {
    toast(`Cannot follow node ${nodeId}: it is not in this frame.`);
    return;
  }
  followNodeId = nodeId;
  followPaneIdx = focusedPaneIndex();
  followLastPos = pos;
  setFollowStatus(nodeId);
  if (inspectVisible) renderInspectUI();
}

/** Stops following, clearing the status bar. */
function stopFollow(): void {
  if (followNodeId === undefined) return;
  followNodeId = undefined;
  followLastPos = undefined;
  setFollowStatus(undefined);
  if (inspectVisible) renderInspectUI();
}

/**
 * Translates the focused pane's camera by the followed node's frame-to-frame
 * delta, called after every frame swap. Orientation is kept, so the node stays
 * at the same screen point while stepping, playing and recording.
 */
function updateFollowOnFrame(): void {
  if (followNodeId === undefined) return;
  if (focusedPaneIndex() !== followPaneIdx) {
    stopFollow();
    return;
  }
  const pos = followedNodePosition(followNodeId);
  if (!pos) return;
  if (followLastPos) {
    const delta = followTranslation(followLastPos, pos);
    if (delta[0] !== 0 || delta[1] !== 0 || delta[2] !== 0) {
      const view = focusedView();
      followApplying = true;
      try {
        const camera = view.getActiveCamera();
        const moved = translateCamera(
          [camera.getPosition()[0], camera.getPosition()[1], camera.getPosition()[2]],
          [camera.getFocalPoint()[0], camera.getFocalPoint()[1], camera.getFocalPoint()[2]],
          delta
        );
        camera.setPosition(moved.position[0], moved.position[1], moved.position[2]);
        camera.setFocalPoint(moved.focalPoint[0], moved.focalPoint[1], moved.focalPoint[2]);
        view.resetCameraClippingRange();
        render();
      } finally {
        followApplying = false;
      }
    }
  }
  followLastPos = pos;
}

// Manual camera moves stop following (both backends orbit without calling
// render, so this cannot ride the programmatic setCameraOf/resetCamera path
// alone): canvas drags and wheel zoom, the nav dock's camera buttons, and
// Escape. Programmatic moves stop through setCameraOf/resetCamera/frameLayer.
let followPointerDown: { x: number; y: number } | undefined;
if (typeof document !== "undefined" && typeof window !== "undefined") {
  renderRoot.addEventListener("pointerdown", (e: PointerEvent) => {
    cancelCubeAnimation();
    followPointerDown = { x: e.clientX, y: e.clientY };
  });
  window.addEventListener("pointermove", (e: PointerEvent) => {
    if (followNodeId === undefined || !followPointerDown || e.buttons === 0) return;
    if (Math.hypot(e.clientX - followPointerDown.x, e.clientY - followPointerDown.y) > 3) {
      followPointerDown = undefined;
      stopFollow();
    }
  });
  window.addEventListener("pointerup", () => {
    followPointerDown = undefined;
  });
  renderRoot.addEventListener("wheel", () => { cancelCubeAnimation(); stopFollow(); }, { passive: true });
  document.addEventListener("click", (e: MouseEvent) => {
    const t = e.target as HTMLElement | null;
    if (!t?.closest) return;
    if (
      t.closest("#nav-controls .nav-icons button") ||
      t.closest("#nav-controls .nav-cross button") ||
      t.closest('#nav-controls [data-nav-slot="projection"] button') ||
      t.closest("#nav-center")
    ) {
      stopFollow();
    }
  });
  document.addEventListener("keydown", (e: KeyboardEvent) => {
    if (e.key !== "Escape" || followNodeId === undefined) return;
    const tag = (e.target as HTMLElement | null)?.tagName;
    if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT") return;
    stopFollow();
  });
}

// Harness probe (roadmap item 91): like `__clipHandleProbe` below, only behind
// the window.__HARNESS__ marker, so the check can read the followed node's
// screen point and the camera without touching production paths.
if ((window as unknown as { __HARNESS__?: unknown }).__HARNESS__ === true) {
  (
    window as unknown as Record<string, unknown>
  ).__followProbe = ():
    | { node: number; x: number; y: number; camera: { position: Vec3; focalPoint: Vec3 } }
    | undefined => {
    if (followNodeId === undefined) return undefined;
    const pane = focusedPane();
    const pos = followedNodePosition(followNodeId);
    if (!pos) return undefined;
    const [x, y] = backend.worldToDisplay(pane.view, pos[0], pos[1], pos[2]);
    const r = renderRoot.getBoundingClientRect();
    const cam = pane.view.getActiveCamera();
    return {
      node: followNodeId,
      x: r.left + x,
      y: r.top + y,
      camera: {
        position: [cam.getPosition()[0], cam.getPosition()[1], cam.getPosition()[2]],
        focalPoint: [cam.getFocalPoint()[0], cam.getFocalPoint()[1], cam.getFocalPoint()[2]],
      },
    };
  };
}

// The scalar component that actually drives contour/iso coloring right now
// (quiver ignores this — see fieldPanel.ts's activeComponent doc comment).
function currentComponent(pane: Pane): FieldComponent {
  return activeComponent(pane.field);
}

// The effective [min,max] contour/iso/the legend/scalar-bar are stretched
// over: the user's override when set, else the selected component's data range.
// In the pane's display unit when one is chosen (divided by its scale); every
// stored value stays in field units, so switching units never rewrites samples.
function effectiveScalarRange(pane: Pane, info: FieldInfo): [number, number] {
  const dataRange = rangeForComponent(info, info.isVector ? currentComponent(pane) : "mag");
  const { range: [lo, hi] } = resolveColorRange(dataRange, pane.field.rangeOverride, pane.field.symmetric);
  const scale = displayScaleFor(info.field, pane.field.displayUnit);
  return [lo / scale, hi / scale];
}

/** Divisor for the pane's display-unit choice (1 = the field's own numbers). */
function paneDisplayScale(pane: Pane, info: FieldInfo): number {
  return displayScaleFor(info.field, pane.field.displayUnit);
}

/** Unit label the pane is currently drawing in (field's own when unswitched). */
function paneDisplayUnit(pane: Pane, info: FieldInfo): string | undefined {
  return pane.field.displayUnit ?? fieldUnitLabel(info.field);
}

function currentScalarStyle(pane: Pane, info: FieldInfo): ScalarStyle {
  const [min, max] = effectiveScalarRange(pane, info);
  return {
    colormap: pane.field.colormap,
    component: currentComponent(pane),
    min,
    max,
    log: pane.field.log,
    bands: pane.field.bands,
  };
}

// Shows/hides and (re)configures the in-scene scalar bar to match whatever
// contour/iso coloring (if any) is currently on screen. The title names the
// display unit when one is chosen; the numbers are already in it.
function applyScalarBar(pane: Pane, info: FieldInfo | undefined): void {
  const fs = pane.field;
  const showing = fs.scalarBar && !!info && (fs.modes.has("contour") || fs.modes.has("iso"));
  pane.scalarBar.setVisible(showing);
  pane.scalarBar.setOrientation(fs.scalarBarOrientation);
  if (showing && info) {
    const style = currentScalarStyle(pane, info);
    const stops = transformStops(getColormap(style.colormap).stops, {
      log: style.log,
      bands: style.bands,
      min: style.min,
      max: style.max,
    });
    const unit = paneDisplayUnit(pane, info) ?? fieldUnitLabel(info.field);
    const label = unit ? `${info.field.variable} [${unit}]` : info.field.variable;
    pane.scalarBar.configure(ctfPointsFromStops(stops, style.min, style.max), label);
  }
}

// Units for a capture legend: the file's own per-variable units (MED) with the field's recorded
// dimensions (OpenFOAM, former roadmap item 12) winning for the field being drawn.
function fieldUnitsFor(field: FieldData): Record<string, string> {
  const unit = fieldUnitLabel(field);
  return unit ? { ...(model?.source?.units?.fields ?? {}), [field.variable]: unit } : model?.source?.units?.fields ?? {};
}

// Capture legends use the same scalar style and display unit as the selected field.
function legendSpecForPane(pane: Pane, force = false): LegendSpec | undefined {
  if (fieldVisible && (force || !pane.field.scalarBar)) {
    const info = selectedFieldInfo(pane);
    if (info && (pane.field.modes.has("contour") || pane.field.modes.has("iso"))) {
      const style = currentScalarStyle(pane, info);
      const stops = transformStops(getColormap(style.colormap).stops, {
        log: style.log,
        bands: style.bands,
        min: style.min,
        max: style.max,
      });
      const display = paneDisplayUnit(pane, info);
      const units = display ? { [info.field.variable]: display } : fieldUnitsFor(info.field);
      return { stops, min: style.min, max: style.max, log: style.log, title: captureFieldLabel(info.field.variable, info.field.components, pane.field.component, units) };
    }
  }
  return undefined;
}

function meshSizeLegendSpec(): LegendSpec | undefined {
  if (meshSizeVisible && meshSizeState.color !== "none" && meshSizeReport) {
    const field = meshSizeState.color === "nodal" ? meshSizeReport.nodalH : meshSizeReport.elementSize;
    const info = buildFieldInfo(field);
    return {
      stops: getColormap(meshSizeState.colormap).stops,
      min: info.scalarMin,
      max: info.scalarMax,
      title: field.variable,
    };
  }
  return undefined;
}

/** Rebuilds every pane's field overlays — a model change, not a panel edit. */
function applyFieldModeAll(): void {
  renderRoot.dataset.warp = "cpu";
  if (warpCommit !== undefined) clearTimeout(warpCommit);
  warpCommit = undefined;
  eachPane((p) => applyFieldMode(p));
}

/** Pending rebuild that replaces a shader-deformed surface with one built at that shape. */
let warpCommit: ReturnType<typeof setTimeout> | undefined;

/**
 * Moves the pane's deformed surface to `scale` in the vertex shader. False when
 * the pane shows anything else that depends on the deformation (arrows, iso
 * surfaces, a threshold region, extremes, the section cap, particle glyphs):
 * those need the CPU rebuild, and so does a renderer without the capability.
 */
function warpOnGpu(pane: Pane, scale: number): boolean {
  const s = pane.warpSurface;
  const fs = pane.field;
  if (!s || !s.prop.setWarp || !s.prop.setWarpScale) return false;
  if (document.body.dataset.gpuWarp === "off") return false; // the browser check compares both paths
  if (pane.clip.active || fs.showExtremes || (sphereState.enabled && pane === focusedPane())) return false;
  for (const mode of fs.modes) if (mode !== "deformed" && mode !== "contour") return false;
  if (!s.ready) {
    const info = selectedDeformInfo(pane);
    if (!info) return false;
    const d = new Float32Array(s.nodeIds.length * 3);
    for (let i = 0; i < s.nodeIds.length; i++) {
      // The same rows computeWarpedGeometry applies: a vector, or a scalar lifting along Z.
      if (info.isVector) {
        const v = vectorAt(info, s.nodeIds[i]);
        if (v) d.set(v, i * 3);
      } else {
        const h = scalarAt(info, s.nodeIds[i]);
        if (h !== undefined && Number.isFinite(h)) d[i * 3 + 2] = h;
      }
    }
    if (!s.prop.setWarp(d)) return false;
    s.ready = true;
  }
  s.prop.setWarpScale(scale - s.builtScale);
  return true;
}

/**
 * One step of a deformation that is changing continuously (mode playback, a
 * dragged slider). Panes the shader can move cost one uniform; the others are
 * rebuilt. Once the steps stop, the shape on screen is rebuilt on the CPU, so
 * nothing downstream reads the shader's approximation of it.
 */
function applyWarpStep(only?: Pane): void {
  let onGpu = false;
  eachPane((p) => {
    if ((only && p !== only) || !p.field.modes.has("deformed")) return;
    if (warpOnGpu(p, effectiveDeformScale(p) * modeFactor(p))) onGpu = true;
    else applyFieldMode(p);
  });
  renderRoot.dataset.warp = onGpu ? "gpu" : "cpu";
  if (!onGpu) return;
  if (inspectVisible) renderInspectUI();
  render();
  if (warpCommit !== undefined) clearTimeout(warpCommit);
  warpCommit = undefined;
  if (!modeState.playing) warpCommit = setTimeout(applyFieldModeAll, 250);
}

// Rebuilds one pane's active field overlays. Modes are combinable: deformed
// shape is a per-pane warp so that pane's contour/quiver/iso all render on the
interface CachedTensorResult {
  byInvariant: Map<string, FieldInfo>;
  principalGlyphs?: PrincipalGlyphInput;
}
const tensorCache = new Map<string, CachedTensorResult>();
const tensorInFlight = new Set<string>();
let tensorSeq = 0;
const tensorSeqKeys = new Map<number, string>();

function tensorCacheKey(info: FieldInfo, pane: Pane): string {
  const inv = pane.field.tensorInvariant;
  const cMode = inv === "mohrCoulomb" ? "mc" : (inv === "rebarX" || inv === "rebarY" || inv === "rebarZ") ? "rb" : "";
  const c = pane.field.tensorConcrete;
  const concreteKey = cMode ? `${cMode}:${c?.yieldStrength ?? ""}:${c?.cohesion ?? ""}:${c?.frictionAngle ?? ""}` : "";
  return `${info.key}::${pane.field.tensorCylindrical ?? "none"}::${concreteKey}`;
}

function requestTensorInvariants(info: FieldInfo, pane: Pane): void {
  const key = tensorCacheKey(info, pane);
  if (tensorCache.has(key) || tensorInFlight.has(key)) return;
  tensorInFlight.add(key);
  const seq = ++tensorSeq;
  tensorSeqKeys.set(seq, key);
  const cyl = pane.field.tensorCylindrical ?? "none";
  const axis: [number, number, number] | undefined =
    cyl === "x" ? [1, 0, 0] : cyl === "y" ? [0, 1, 0] : cyl === "z" ? [0, 0, 1] : undefined;
  const inv = pane.field.tensorInvariant;
  const curC = pane.field.tensorConcrete ?? {};
  const concrete =
    inv === "rebarX" || inv === "rebarY" || inv === "rebarZ"
      ? { yieldStrength: curC.yieldStrength ?? 500e6 }
      : inv === "mohrCoulomb"
        ? { cohesion: curC.cohesion ?? 0, frictionAngle: curC.frictionAngle ?? 30 }
        : undefined;
  vscode.postMessage({
    type: "meshAnalysis",
    kind: "tensorInvariants",
    seq,
    tensor: {
      variable: info.field.variable,
      kind: info.field.kind as "Nodal" | "Elemental" | "Conditional",
      invariants: [...VIEWER_TENSOR_INVARIANTS],
      ...(axis ? { cylindrical: { axis } } : {}),
      ...(concrete ? { concrete } : {}),
      includePrincipalGlyphs: true,
    },
  });
}

function applyTensorInvariantsResult(msg: {
  seq?: number;
  message?: string;
  cancelled?: boolean;
  tensorResult?: {
    fields: FieldData[];
    principalGlyphs?: PrincipalGlyphInput;
    summary: string;
  };
}): void {
  const key = msg.seq !== undefined ? tensorSeqKeys.get(msg.seq) : undefined;
  if (msg.seq !== undefined) tensorSeqKeys.delete(msg.seq);
  if (key) tensorInFlight.delete(key);
  if (msg.cancelled || msg.message || !msg.tensorResult || !key) {
    if (msg.message) toast(msg.message);
    return;
  }
  const byInvariant = new Map<string, FieldInfo>();
  const prefix = key.split("::")[0].split(":")[1] + "_";
  for (const f of msg.tensorResult.fields) {
    const info = buildFieldInfo(f);
    const invName = f.variable.startsWith(prefix) ? f.variable.slice(prefix.length) : f.variable;
    byInvariant.set(invName, info);
  }
  tensorCache.set(key, { byInvariant, principalGlyphs: msg.tensorResult.principalGlyphs });
  if (fieldVisible) renderFieldPanelUI();
  applyFieldModeAll();
}

function resolvedFieldInfo(pane: Pane): FieldInfo | undefined {
  let raw = selectedFieldInfo(pane);
  if (raw && pane.field.gaussDisplayMode === "nodalExtrapolated") {
    const nodal = scopeInfos(pane).find(
      (i) => i.field.kind === "Nodal" && i.field.variable === raw!.field.variable
    );
    if (nodal) raw = nodal;
  }
  if (!raw || !raw.isTensor) return raw;
  const inv = pane.field.tensorInvariant ?? "vonMises";
  if (inv === "raw") return raw;
  // A combined tensor exists only here, and the host would answer from the file's own field.
  if (combineDerivedFields.includes(raw.field)) {
    if ((CONCRETE_TENSOR_FIELDS as readonly string[]).includes(inv)) return raw;
    return combinedInvariant(raw, inv as TensorInvariant);
  }
  const key = tensorCacheKey(raw, pane);
  const cached = tensorCache.get(key);
  if (!cached) {
    requestTensorInvariants(raw, pane);
    return raw;
  }
  return cached.byInvariant.get(inv) ?? raw;
}

const combinedInvariants = new WeakMap<FieldData, Map<string, FieldInfo>>();

function combinedInvariant(raw: FieldInfo, invariant: TensorInvariant): FieldInfo {
  let known = combinedInvariants.get(raw.field);
  if (!known) combinedInvariants.set(raw.field, (known = new Map()));
  let info = known.get(invariant);
  if (!info) {
    const result = computeTensorInvariants({ ...model!, fields: [raw.field] }, {
      variable: raw.field.variable,
      kind: raw.field.kind as "Nodal" | "Elemental" | "Conditional",
      invariants: [invariant],
    });
    known.set(invariant, (info = buildFieldInfo(result.fields[0])));
  }
  return info;
}

function buildGaussGlyphLayer(pane: Pane, gpInfo: FieldInfo, displayInfo: FieldInfo): void {
  const gp = gpInfo.integrationField;
  if (!gp || !gp.coords || gp.coords.length === 0) return;
  const totalPts = Math.floor(gp.coords.length / 3);
  const c = gp.components;
  const comp = currentComponent(pane);
  const scale = paneDisplayScale(pane, displayInfo);
  const vals = new Float32Array(totalPts);
  for (let p = 0; p < totalPts; p++) {
    const base = p * c;
    let v = 0;
    if (c === 1) {
      v = gp.values[base];
    } else if (comp === "mag") {
      let sumSq = 0;
      for (let k = 0; k < c; k++) sumSq += gp.values[base + k] * gp.values[base + k];
      v = Math.sqrt(sumSq);
    } else {
      v = gp.values[base + comp] ?? NaN;
    }
    vals[p] = v / scale;
  }
  const b = scopeModel(pane)?.bounds;
  const diag = b
    ? Math.hypot(b.max[0] - b.min[0], b.max[1] - b.min[1], b.max[2] - b.min[2])
    : 1;
  const radius = Math.max(diag * 0.008, 1e-6);
  const style = currentScalarStyle(pane, displayInfo);
  const prop = glyphProp(
    backend.createGlyphGeometry(gaussGlyphSet(gp.coords, vals, radius)),
    gaussColoring(getColormap(style.colormap).stops, style.min, style.max)
  );
  registerPaneOverlay(pane, FIELD_GAUSS_ID, prop);
}

function buildPrincipalGlyphLayer(pane: Pane, rawInfo: FieldInfo): void {
  const key = tensorCacheKey(rawInfo, pane);
  const cached = tensorCache.get(key);
  if (!cached) {
    requestTensorInvariants(rawInfo, pane);
    return;
  }
  const glyphs = cached.principalGlyphs;
  if (!glyphs || glyphs.count === 0) return;
  let maxAbs = 0;
  for (let i = 0; i < glyphs.count; i++) {
    const a = Math.abs(glyphs.values[i]);
    if (a > maxAbs) maxAbs = a;
  }
  if (!(maxAbs > 0)) return;
  const scaleFactor = quiverBaseScale(rawInfo) * pane.field.scale;
  const diameter = Math.max(scaleFactor * maxAbs * 0.04, 1e-6);
  const prop = glyphProp(
    backend.createGlyphGeometry(principalGlyphSet(glyphs, scaleFactor, diameter)),
    principalSignColoring(maxAbs)
  );
  registerPaneOverlay(pane, FIELD_QUIVER_ID, prop);
}

// deformed geometry; deformed + contour share one warped, colored surface.
function applyFieldMode(pane: Pane): void {
  clearPaneFieldOverlays(pane);
  const fs = pane.field;
  // Staged delivery: fetch the rows this pane needs; the reply re-applies.
  if (stagedFields) ensureFieldValues([fs.selectedKey, fs.deformKey].filter(Boolean));
  const rawInfo = selectedFieldInfo(pane);
  const info = resolvedFieldInfo(pane);
  const deformed = fs.modes.has("deformed");
  const scope = scopeModel(pane);
  const scopePrep = scopePrepared(pane);
  if ((!info && !deformed) || !scopePrep || !scope) {
    syncPaneDimming();
    pane.scalarBar.setVisible(false);
    render();
    return;
  }
  const warp = computeWarpedGeometry(pane);
  const prep = warp?.prepared ?? scopePrep;
  const useModel = warp?.model ?? scope;

  // Surface layer: shown when contour and/or deformed are active. Colored by
  // the field when contour is on, neutral solid otherwise (pure deformed shape).
  // Threshold takes over this job when active — it draws the same surface
  // restricted to the passing cells, so the full-mesh version is skipped
  // rather than drawn underneath it (same geometry, would just z-fight).
  const wantGaussGlyphs = !!rawInfo?.integrationField && fs.gaussDisplayMode === "glyphs";
  const wantContour = !!info && fs.modes.has("contour") && !wantGaussGlyphs;
  const wantThreshold = !!info && fs.modes.has("threshold");
  if ((wantContour || deformed) && !wantThreshold) buildSurfaceLayer(pane, info, prep, wantContour);
  if (wantGaussGlyphs && rawInfo && info) buildGaussGlyphLayer(pane, rawInfo, info);
  if (rawInfo?.isTensor && fs.modes.has("quiver")) buildPrincipalGlyphLayer(pane, rawInfo);
  else if (info?.isVector && fs.modes.has("quiver")) buildQuiverLayer(pane, info, prep);
  if (info && !info.isVector && fs.modes.has("iso")) buildIsoLayer(pane, info, useModel);
  if (info && wantThreshold) buildThresholdLayer(pane, info, prep, wantContour);
  if (info && fs.showExtremes) buildExtremesLayer(pane, info, prep);
  // The undeformed outline needs the warp to exist (a deformed pane with no
  // deform field draws nothing deformed, so there is no reference to keep)
  // and stays on over the threshold surface, which replaces only the colored one.
  if (deformed && fs.deformOutline && warp) buildDeformOutlineLayer(pane);

  syncPaneDimming();
  applyScalarBar(pane, info);
  // Particle glyphs are a global overlay that follows the focused pane's
  // field, so a Contour/component/colormap change on it must rebuild them.
  if (sphereState.enabled && pane === focusedPane()) applySphereLayer();
  // Re-color the cut cap to match the (possibly changed) field/colormap.
  if (pane.clip.active) buildCutCap(pane);
  // A new warp scale changes the reported deformed coordinates and distances.
  if (inspectVisible) renderInspectUI();
  render();
}

// The (optionally warped, optionally colored) mesh surface. Deformed shape and
// contour share this single FIELD_CONTOUR_ID layer.
function buildSurfaceLayer(
  pane: Pane,
  info: FieldInfo | undefined,
  prep: PreparedNodes,
  colored: boolean
): void {
  const kinds: EntityKind[] | "all" =
    colored && info
      ? info.field.kind === "Elemental"
        ? ["Elements"]
        : info.field.kind === "Conditional"
        ? ["Conditions"]
        : "all"
      : "all";
  const cells = collectCells(kinds, pane);
  const built = buildDisplayGeometry(
    prep,
    cells,
    colored && info ? contourAttach(info, currentComponent(pane), paneDisplayScale(pane, info)) : undefined,
    pane.field.modes.has("deformed") && backend.caps.gpuWarp ? { wantPickMaps: true } : undefined
  );
  if (!built) return;
  const prop = backend.createProp();
  if (built.pointGlobalIds && pane.field.modes.has("deformed")) {
    pane.warpSurface = { prop, nodeIds: built.pointGlobalIds, builtScale: effectiveDeformScale(pane) * modeFactor(pane) };
  }
  prop.setGeometry(backend.createGeometry(built.geometry));
  prop.setStyle({ edgeVisible: false });
  if (colored && info) {
    prop.setColoring(fieldColoringFor(info, currentScalarStyle(pane, info)));
  } else {
    // Neutral deformed-shape surface (no field coloring).
    prop.setStyle({ color: [0.8, 0.82, 0.88] });
  }
  registerPaneOverlay(pane, FIELD_CONTOUR_ID, prop);
}

function buildQuiverLayer(pane: Pane, info: FieldInfo, prep: PreparedNodes): void {
  const scale = paneDisplayScale(pane, info);
  const data = buildQuiverData(info, prep, scopeCellMaps(pane), scale);
  if (!data || data.points.length === 0) return;
  const scaleFactor = quiverBaseScale(info) * pane.field.scale;
  const prop = glyphProp(
    backend.createGlyphGeometry(quiverGlyphSet(data, scaleFactor)),
    quiverColoring(getColormap(pane.field.colormap).stops, info.scalarMin / scale, info.scalarMax / scale)
  );
  registerPaneOverlay(pane, FIELD_QUIVER_ID, prop);
}

function buildIsoLayer(pane: Pane, info: FieldInfo, srcModel: MdpaModel): void {
  const [rangeMin, rangeMax] = effectiveScalarRange(pane, info);
  const span = rangeMax - rangeMin;
  const scale = paneDisplayScale(pane, info);
  const values = pane.field.isoValues.length
    ? pane.field.isoValues
    : [(rangeMin + rangeMax) * scale / 2];
  values.forEach((isoValue, idx) => {
    const result = computeIsoSurface(srcModel, info.field, isoValue);
    if (result.points.length === 0) return;
    const prop = backend.createProp();
    prop.setGeometry(backend.createGeometry(isoGeometry(result)));
    const shown = isoValue / scale;
    const t = span > 0 ? (shown - rangeMin) / span : 0.5;
    const c = colorAt(pane.field.colormap, t);
    prop.setStyle({ color: c, edgeVisible: false });
    if (result.is2D) prop.setStyle({ lineWidth: 2 });
    registerPaneOverlay(pane, `${FIELD_ISO_PREFIX}${idx}`, prop);
    const anchor = isoLabelAnchor(result);
    if (anchor) {
      const el = document.createElement("div");
      el.className = "iso-label";
      el.textContent = String(Number(shown.toPrecision(4)));
      isoLabelsEl.appendChild(el);
      isoLabels.push({ pane, pos: anchor, el });
    }
  });
  positionIsoLabels();
}

// The mesh surface restricted to cells passing the threshold window — see
// applyFieldMode's comment for why this replaces (rather than layers under)
// the ordinary contour/deformed surface while threshold is active.
function buildThresholdLayer(
  pane: Pane,
  info: FieldInfo,
  prep: PreparedNodes,
  colored: boolean
): void {
  const scope = scopeModel(pane);
  if (!scope) return;
  const maps = scopeCellMaps(pane);
  const dataRange = rangeForComponent(info, info.isVector ? currentComponent(pane) : "mag");
  const [lo, hi] = pane.field.thresholdRange ?? dataRange;
  const { elementIds, conditionIds } = thresholdCells(
    scope,
    info.field,
    currentComponent(pane),
    [lo, hi],
    pane.field.thresholdRule
  );
  const cells: Cell[] = [];
  for (const id of elementIds) {
    const c = maps.elementById.get(id);
    if (c) cells.push(c);
  }
  for (const id of conditionIds) {
    const c = maps.conditionById.get(id);
    if (c) cells.push(c);
  }
  if (cells.length === 0) return;
  const built = buildDisplayGeometry(
    prep,
    cells,
    colored ? contourAttach(info, currentComponent(pane), paneDisplayScale(pane, info)) : undefined
  );
  if (!built) return;
  const prop = backend.createProp();
  prop.setGeometry(backend.createGeometry(built.geometry));
  prop.setStyle({ edgeVisible: false });
  if (colored) {
    prop.setColoring(fieldColoringFor(info, currentScalarStyle(pane, info)));
  } else {
    prop.setStyle({ color: [0.8, 0.82, 0.88] }); // same neutral as the uncolored deformed surface
  }
  registerPaneOverlay(pane, FIELD_THRESHOLD_ID, prop);
}

/**
 * The undeformed outline (roadmap item 90): base block/smp edges at the
 * ORIGINAL coordinates over the warped surface. Built from the pane's scope
 * (so compare panes and visibility scoping apply) but always from the base
 * node table, never the warp — and drawn for the full mesh even while the
 * threshold surface replaces the colored one, since the reference stays.
 */
function buildDeformOutlineLayer(pane: Pane): void {
  const scope = scopeModel(pane);
  const basePrep = scopePrepared(pane);
  if (!scope || !basePrep) return;
  const outlined = deformOutlineLines(collectCells("all", pane), basePrep, {});
  if (outlined.segments === 0) return;
  const prop = backend.createProp();
  prop.setGeometry(backend.createGeometry(outlined.geometry));
  prop.setColoring({ kind: "none" });
  // Thin neutral line one offset above the surface, like the cut-cap edges.
  prop.setCoincidentOffset({ line: [-2, -2] });
  prop.setStyle({ color: [0.42, 0.44, 0.49], lineWidth: 1, ambient: 1, diffuse: 0 });
  registerPaneOverlay(pane, FIELD_DEFORM_OUTLINE_ID, prop);
}

/** Where a field's extreme sits: the node itself, or the cell's centroid. */
function extremePosition(
  pane: Pane,
  info: FieldInfo,
  prep: PreparedNodes,
  id: number
): [number, number, number] | undefined {
  if (info.field.kind === "Nodal") return coordOfPrep(prep, id);
  const maps = scopeCellMaps(pane);
  const cell =
    info.field.kind === "Conditional" ? maps.conditionById.get(id) : maps.elementById.get(id);
  if (!cell) return undefined;
  const sum: [number, number, number] = [0, 0, 0];
  let n = 0;
  for (let k = 0; k < cell.nodeIds.length; k++) {
    const c = coordOfPrep(prep, cell.nodeIds[k]);
    if (!c) continue;
    sum[0] += c[0];
    sum[1] += c[1];
    sum[2] += c[2];
    n++;
  }
  return n > 0 ? [sum[0] / n, sum[1] / n, sum[2] / n] : undefined;
}

// Two big points at the entities holding the TRUE minimum (blue) and maximum
// (red) of the shown field — node or cell values, not interpolated.
function buildExtremesLayer(pane: Pane, info: FieldInfo, prep: PreparedNodes): void {
  const ex = fieldExtremes(info.field, info.isVector ? currentComponent(pane) : "mag");
  if (!ex) return;
  for (const [which, e, color] of [
    ["min", ex.min, [0.2, 0.45, 1]],
    ["max", ex.max, [1, 0.15, 0.1]],
  ] as const) {
    const pos = extremePosition(pane, info, prep, e.id);
    if (!pos) continue;
    const prop = backend.createProp();
    prop.setGeometry(
      backend.createGeometry({
        points: Float32Array.from(pos),
        verts: Uint32Array.from([1, 0]),
      })
    );
    prop.setStyle({ color: [color[0], color[1], color[2]], pointSize: 14, edgeVisible: false });
    registerPaneOverlay(pane, FIELD_EXTREMES_PREFIX + which, prop);
  }
}

/** Field panel "Go to": centre the focused pane on an extreme and open Inspect on it. */
function fieldExtremeRows(pane: Pane): { min: { value: number; id: number }; max: { value: number; id: number } } | undefined {
  const info = selectedFieldInfo(pane);
  if (!info || !pane.field.showExtremes) return undefined;
  const ex = fieldExtremes(info.field, info.isVector ? currentComponent(pane) : "mag");
  if (!ex) return undefined;
  const sc = paneDisplayScale(pane, info);
  return { min: { value: ex.min.value / sc, id: ex.min.id }, max: { value: ex.max.value / sc, id: ex.max.id } };
}

function goToExtreme(which: "min" | "max"): void {
  const pane = focusedPane();
  const info = selectedFieldInfo(pane);
  const prep = scopePrepared(pane);
  if (!info || !prep) return;
  if (isComparePane(pane)) {
    toast(t("Go to works on the primary mesh only."));
    return;
  }
  const ex = fieldExtremes(info.field, info.isVector ? currentComponent(pane) : "mag");
  if (!ex) return;
  const e = ex[which];
  const pos = extremePosition(pane, info, prep, e.id);
  if (!pos) return;
  const b = model?.bounds;
  const diag = b ? Math.hypot(b.max[0] - b.min[0], b.max[1] - b.min[1], b.max[2] - b.min[2]) : 1;
  const r = Math.max(diag * 0.05, 1e-9);
  pane.view.resetCamera([pos[0] - r, pos[0] + r, pos[1] - r, pos[1] + r, pos[2] - r, pos[2] + r]);
  // Inspect card for the entity (or node) holding the extreme.
  const kind = info.field.kind;
  const selection: InspectSelection = {};
  if (kind === "Nodal") {
    const deform = nodeDeformRef(pane, e.id);
    selection.node = {
      id: e.id,
      coords: pos,
      smpPaths: getMembershipIndex().nodes.get(e.id) ?? [],
      fields: fieldValuesForEntity("Nodal", e.id),
      constraints: constraintLinesFor(e.id),
      ...(deform ? { deform } : {}),
    };
  } else {
    const idx = getMembershipIndex();
    const isCond = kind === "Conditional";
    selection.entity = {
      kind: isCond ? "Condition" : "Element",
      id: e.id,
      smpPaths: (isCond ? idx.conditions : idx.elements).get(e.id) ?? [],
      fields: fieldValuesForEntity(kind, e.id),
    };
  }
  inspectSelection = selection;
  if (!inspectMode) toggleInspectMode();
  renderInspectUI();
  render();
  if (showNodeIds) requestLabelUpdate();
}

// Anchor points (node coords or cell centroids), vectors and magnitudes.
// Anchors are read from `prep`, so quiver follows the deformation when active.
// Cell lookups come from the pane's own scope, so a compare pane anchors the
// peer's arrows on peer cells rather than resolving peer ids against the
// primary mesh (where the same id may be a different cell — or nothing).
function buildQuiverData(
  info: FieldInfo,
  prep: PreparedNodes,
  maps: { elementById: Map<number, Cell>; conditionById: Map<number, Cell>; geometryById: Map<number, Cell> },
  scale = 1
): QuiverData | undefined {
  const pts: number[] = [];
  const vecs: number[] = [];
  const mags: number[] = [];
  const centroidMap =
    info.field.kind === "Elemental" ? maps.elementById : info.field.kind === "Conditional" ? maps.conditionById : undefined;
  const coordOf = (nid: number): [number, number, number] | undefined => coordOfPrep(prep, nid);
  const centroidOf = (cell: Cell): [number, number, number] | undefined => {
    let x = 0, y = 0, z = 0, n = 0;
    for (let i = 0; i < cell.nodeIds.length; i++) {
      const c = coordOf(cell.nodeIds[i]);
      if (!c) continue;
      x += c[0];
      y += c[1];
      z += c[2];
      n++;
    }
    return n === 0 ? undefined : [x / n, y / n, z / n];
  };

  for (let i = 0; i < info.field.ids.length; i++) {
    const id = info.field.ids[i];
    const vec = vectorAt(info, id);
    if (!vec) continue;
    let anchor: [number, number, number] | undefined;
    if (info.field.kind === "Nodal") {
      anchor = coordOf(id);
    } else {
      const cell = centroidMap?.get(id);
      if (cell) anchor = centroidOf(cell);
    }
    if (!anchor) continue;
    pts.push(anchor[0], anchor[1], anchor[2]);
    vecs.push(vec[0], vec[1], vec[2]);
    mags.push(Math.hypot(vec[0], vec[1], vec[2]) / scale);
  }
  return {
    points: Float32Array.from(pts),
    vectors: Float32Array.from(vecs),
    magnitudes: Float32Array.from(mags),
  };
}

function coordOfPrep(prep: PreparedNodes, nodeId: number): [number, number, number] | undefined {
  const idx = prep.index.get(nodeId);
  if (idx === undefined) return undefined;
  const o = idx * 3;
  return [prep.coords[o], prep.coords[o + 1], prep.coords[o + 2]];
}

// Default arrow scale: largest arrow ≈ 5% of the model bounding-box diagonal.
function quiverBaseScale(info: FieldInfo): number {
  if (!model) return 1;
  const b = model.bounds;
  const diag = Math.hypot(b.max[0] - b.min[0], b.max[1] - b.min[1], b.max[2] - b.min[2]);
  const maxMag = info.scalarMax > 0 ? info.scalarMax : 1;
  return (0.05 * (diag || 1)) / maxMag;
}

// Debounced isosurface rebuild for slider drags — the focused pane's, since
// the slider that drives it belongs to that pane's panel.
let isoFrame: number | undefined;
function scheduleIsoRebuild(): void {
  if (isoFrame !== undefined) return;
  const pane = focusedPane();
  isoFrame = requestAnimationFrame(() => {
    isoFrame = undefined;
    applyFieldMode(pane);
  });
}

// --- Inspect / click-to-probe --------------------------------------------
// Click a node/element/condition on the mesh (Inspect toolbar toggle) to see
// its id, block, SubModelPart membership and every field value defined at it
// — src/parser/pickResolve.ts resolves a vtkCellPicker hit against the pick
// maps meshBuilder.ts attaches to each pickable base block layer (only those
// are pickable — see Layer.pickKind, registerPaneOverlay/registerGlobalOverlay's
// setPickable(false)). Also hosts a two-click distance Measure mode.

function getMembershipIndex(): MembershipIndex {
  if (!membershipIndex) membershipIndex = buildMembershipIndex(model?.subModelParts ?? []);
  return membershipIndex;
}

/**
 * The layer a picked prop belongs to.
 *
 * Every pane has its own prop over the layer's shared geometry, so the hit
 * can come from any of them — a pick in pane 3 resolves against pane 3's
 * prop and must still find the layer.
 */
function findLayerByProp(prop: RProp): Layer | undefined {
  for (const layer of layers.values()) {
    if (layer.props.includes(prop)) return layer;
  }
  return undefined;
}

// Which FieldData kind a picked block's entity ids can carry values under.
// Geometries carry none (FieldBlockKind is Nodal/Elemental/Conditional only).
const PICK_FIELD_KIND: Record<string, "Elemental" | "Conditional"> = {
  Elements: "Elemental",
  Conditions: "Conditional",
};

function fieldValuesForEntity(
  kind: "Elemental" | "Conditional" | "Nodal",
  id: number
): { variable: string; value: number | [number, number, number] }[] {
  const out: { variable: string; value: number | [number, number, number] }[] = [];
  for (const info of fieldInfos) {
    if (info.field.kind !== kind) continue;
    if (info.isVector) {
      const v = vectorAt(info, id);
      if (v) out.push({ variable: info.field.variable, value: v });
    } else {
      const s = scalarAt(info, id);
      if (s !== undefined) out.push({ variable: info.field.variable, value: s });
    }
  }
  return out;
}

// --- Recording ------------------------------------------------------------

function toggleRecordPanel(): void {
  if (recordVisible) hideRecordPanel(); else showRecordPanel();
}
async function refreshRecordDrafts(): Promise<void> {
  recordDrafts = await recordingClient.request<RecordManifest[]>({ op: "list" });
  if (recordDraft) recordDraft = recordDrafts.find(d => d.id === recordDraft!.id);
  renderRecordUI();
}
function showRecordPanel(): void {
  if (!model) return;
  recordVisible = true;
  recordPanelEl.style.display = "";
  scheduleViewSave();
  document.querySelector('[data-action="record"]')?.classList.add("active");
  renderRecordUI();
  void refreshRecordDrafts().catch(recordError);
}
function cancelRecording(): void {
  recordCancelled = true; recordAbort?.abort(); stopRecordPreview();
  if (pendingFrame) {
    const p = pendingFrame; pendingFrame = undefined; clearTimeout(p.timer);
    vscode.postMessage({ type: "vtkCancelFrame" }); p.reject(new Error("Capture cancelled; completed frames are retained."));
  }
  if (recordPhase === "Export") void recordingClient.request({ op: "encodeCancel" }).catch(recordError);
}
function hideRecordPanel(): void {
  cancelRecording(); recordVisible = false; recordPanelEl.style.display = "none";
  scheduleViewSave();
  document.querySelector('[data-action="record"]')?.classList.remove("active");
}
function recordError(error: unknown): void { recordMessage = error instanceof Error ? error.message : String(error); renderRecordUI(); }
function paintRecordProgress(phase?: string): void {
  const progress = recordPanelEl.querySelector("progress");
  const label = recordPanelEl.querySelector<HTMLElement>(".record-progress-label");
  if (progress && recordProgress) { progress.max = recordProgress.total || 1; progress.value = recordProgress.done; }
  if (label && recordProgress) label.textContent = `${phase ? `${phase} · ` : ""}${recordProgress.done} / ${recordProgress.total}`;
  const status = recordPanelEl.querySelector<HTMLElement>('[role="status"]');
  if (phase && status) status.textContent = phase;
}
function stopRecordPreview(): void { if (recordPlayTimer) clearTimeout(recordPlayTimer); recordPlayTimer = undefined; recordPlaying = false; }
let recordPreviewJob: Promise<void> | undefined;
async function selectRecordFrame(index: number): Promise<void> {
  const d = recordDraft; if (!d || !d.frames[index]) return;
  recordSelected = index; recordImage = undefined; ++recordPreviewGeneration;
  renderRecordUI();
  if (recordPreviewJob) return recordPreviewJob;
  recordPreviewJob = (async () => {
    while (recordDraft?.frames[recordSelected]) {
      const draft = recordDraft, selected = recordSelected, generation = recordPreviewGeneration;
      const image = await recordingClient.request<string>({ op: "read", id: draft.id, index: selected });
      if (generation !== recordPreviewGeneration || recordDraft?.id !== draft.id) continue;
      recordImage = image; renderRecordUI(); return;
    }
  })();
  try { await recordPreviewJob; } finally { recordPreviewJob = undefined; }
}
async function playRecordPreview(): Promise<void> {
  if (recordPlaying) { stopRecordPreview(); renderRecordUI(); return; }
  const d = recordDraft; if (!d) return;
  const frames = includedFrames(d); if (!frames.length) return;
  recordPlaying = true;
  let position = Math.max(0, frames.findIndex(f => f.index === recordSelected));
  const next = async (): Promise<void> => {
    if (!recordPlaying || recordDraft?.id !== d.id) return;
    try { await selectRecordFrame(frames[position].index); } catch (error) { stopRecordPreview(); recordError(error); return; }
    if (!recordPlaying) return;
    position++;
    if (position === frames.length) { if (d.review.loop) position = 0; else { stopRecordPreview(); renderRecordUI(); return; } }
    recordPlayTimer = setTimeout(() => void next(), 1000 / d.review.fps);
  };
  await next();
}
function renderRecordUI(): void {
  // H.264 availability is probed per host and draft size (open-source Chromium
  // builds typically lack the proprietary codec). The probe is async, so the
  // panel renders with the last answer and re-renders when a new one lands.
  const mp4Key = recordDraft ? `${recordDraft.width}x${recordDraft.height}@${recordDraft.review.fps}` : "";
  if (mp4Key !== recordMp4ProbeKey) {
    recordMp4ProbeKey = mp4Key;
    recordCanEncodeMp4 = false;
    if (recordDraft) {
      const key = mp4Key, { width, height } = recordDraft, fps = recordDraft.review.fps;
      void canEncodeMp4(width, height, fps).then(ok => {
        if (recordMp4ProbeKey !== key) return;
        recordCanEncodeMp4 = ok;
        // A stale MP4 choice must not survive the probe: fall back to WebM
        // when it encodes, else GIF (always available).
        if (!ok && recordSettings.format === "mp4") recordSettings = { ...recordSettings, format: canRecordVideo() ? "webm" : "gif" };
        if (recordVisible) renderRecordUI();
      });
    }
  }
  const state: RecordPanelState = { settings: recordSettings, capture: recordCaptureSettings, availableFrames: timelineFrameCount, modeAvailable: modeState.on, bookmarks, progress: recordProgress, canEncode: canRecordVideo(), canEncodeMp4: recordCanEncodeMp4, message: recordMessage, draft: recordDraft, drafts: recordDrafts, selected: recordSelected, image: recordImage, playing: recordPlaying, phase: recordPhase };
  renderRecordPanel(recordPanelEl, state, {
    onClose: hideRecordPanel,
    onSettings: next => { recordSettings = next; recordMessage = undefined; renderRecordUI(); },
    onCapture: next => { recordCaptureSettings = next; renderRecordUI(); },
    onImport: () => { recordCaptureSettings = { ...screenshotSettings }; renderRecordUI(); },
    onStart: () => void startRecording(), onCancel: cancelRecording,
    onDraft: id => { stopRecordPreview(); recordDraft = recordDrafts.find(d => d.id === id); recordPhase = recordDraft ? "Review" : "Configure"; recordImage = undefined; recordSelected = 0; renderRecordUI(); if (recordDraft?.frames.length) void selectRecordFrame(0).catch(recordError); },
    onDiscard: () => { if (recordDraft) { const id = recordDraft.id; stopRecordPreview(); void recordingClient.request({ op: "discard", id }).then(() => { recordDraft = undefined; recordImage = undefined; recordPhase = "Configure"; return refreshRecordDrafts(); }).catch(recordError); } },
    onSelect: index => { stopRecordPreview(); void selectRecordFrame(index).catch(recordError); },
    onReview: review => {
      if (!recordDraft) return;
      stopRecordPreview(); const id = recordDraft.id;
      try { validateReview(review, recordDraft.frames.length); } catch (error) { recordError(error); return; }
      void recordingClient.request<RecordManifest>({ op: "review", id, review }).then(draft => { if (recordDraft?.id === id) { recordDraft = draft; renderRecordUI(); } }).catch(recordError);
    },
    onPlay: () => void playRecordPreview().catch(recordError), onExport: () => void exportRecording(),
  });
}
async function exportRecording(): Promise<void> {
  if (recordProgress || !recordDraft) return;
  stopRecordPreview(); recordCancelled = false; recordAbort = new AbortController();
  const draft = recordDraft, format = recordSettings.format;
  recordPhase = "Export"; recordProgress = { done: 0, total: includedFrames(draft).length }; recordMessage = "Choose an export destination…"; renderRecordUI();
  try {
    if (format === "png") {
      const result = await recordingClient.request<{ cancelled: boolean; destination?: string; frames: number; total: number }>({ op: "png", id: draft.id });
      recordMessage = result.cancelled
        ? result.destination
          ? `PNG export stopped after ${result.frames} of ${result.total} frames; partial sequence saved to ${result.destination}. Captured frames are retained.`
          : "PNG export cancelled; captured frames are retained."
        : `Saved PNG sequence to ${result.destination}`;
    } else {
      const proceed = await recordingClient.request<boolean>({ op: "encodeBegin", id: draft.id, format });
      if (!proceed || recordCancelled) { recordMessage = "Export cancelled; captured frames are retained."; return; }
      await encodeRecording(recordingClient, draft, format, recordAbort.signal, (done, total, phase) => { recordProgress = { done, total }; recordMessage = phase; paintRecordProgress(phase); });
      const destination = await recordingClient.request<string>({ op: "encodeEnd" });
      recordMessage = `Saved ${destination}`;
    }
  } catch (error) { recordError(error); }
  finally {
    await recordingClient.request({ op: "encodeCancel" }).catch(recordError);
    recordAbort = undefined; recordProgress = undefined; recordPhase = "Review"; renderRecordUI();
  }
}
/** Correlated requests resolve only after the requested scene has been drawn. */
function goToFrameAwaited(frameIndex: number, force = false): Promise<void> {
  if (frameIndex === currentFrameIndex && !force) return Promise.resolve();
  const requestId = ++recordFrameRequest;
  return new Promise<void>((resolve, reject) => {
    const timer = setTimeout(() => {
      if (pendingFrame?.requestId !== requestId) return;
      pendingFrame = undefined; vscode.postMessage({ type: "vtkCancelFrame" }); reject(new Error("Timed out loading the requested step; completed frames are retained."));
    }, 120_000);
    pendingFrame = { index: frameIndex, requestId, resolve, reject, timer };
    vscode.postMessage({ type: "vtkRequestFrame", frameIndex, requestId, restoring: force });
  });
}

/**
 * Paints the overlays that live in the DOM rather than the WebGL canvas, so a
 * recording matches what is on screen: the split-view pane separators (a
 * `pointer-events:none` div overlay, invisible to a canvas copy) and one field
 * legend per pane when the in-scene scalar bar is off.
 */
/** Capture and decorate within one transaction, shared with the recorder. */
function captureScene(settings: CaptureSettings): HTMLCanvasElement {
  if (screenshotCapturing) throw new Error("A capture is already in progress.");
  const plan = buildCapturePlan(settings, backend.canvas.width, backend.canvas.height, paneLayout, focusedPaneIndex());
  const background = captureBackground(settings);
  const output = document.createElement("canvas");
  output.width = plan.width; output.height = plan.height;
  const ctx = output.getContext("2d");
  const raw = document.createElement("canvas");
  raw.width = plan.renderWidth; raw.height = plan.renderHeight;
  const rawCtx = raw.getContext("2d");
  if (!ctx || !rawCtx) throw new Error("Could not allocate the capture canvas. Reduce the output dimensions.");
  screenshotCapturing = true;
  try {
    panes.forEach(p => p.scalarBar.setVisible(false));
    backend.captureFrame(rawCtx, plan.renderWidth, plan.renderHeight, background);
    const bg = background ?? [...focusedView().getBackground(), 1];
    if (bg[3] !== 0) {
      ctx.fillStyle = `rgb(${bg[0] * 255},${bg[1] * 255},${bg[2] * 255})`;
      ctx.fillRect(0, 0, output.width, output.height);
    }
    const c = plan.crop, d = plan.destination;
    ctx.drawImage(raw, c.x, c.y, c.width, c.height, d.x, d.y, d.width, d.height);
    const step = settings.labels && timelineVisible ? captureStepLabel(currentStepLabel, currentStepKind, model?.source?.units?.time) : "";
    const overlays: CaptureOverlay[] = plan.panes.map(p => ({
      rect: p.rect,
      legend: settings.legends ? legendSpecForPane(panes[p.index], true) ?? meshSizeLegendSpec() : undefined,
      label: step,
    }));
    const capTime = currentStepKind === "time" && currentStepLabel !== undefined && Number.isFinite(Number(currentStepLabel)) ? Number(currentStepLabel) : undefined;
    const capCtx = { model, step: timelineVisible ? currentStepLabel : undefined, time: capTime };
    const capTitle = evaluateCaption(settings.title, capCtx);
    const capCaption = evaluateCaption(settings.caption, capCtx);
    composeCaptureOverlays(ctx, overlays, {
      fontSize: settings.fontSize, corner: settings.corner,
      separators: settings.scope === "layout" && panes.length > 1,
      title: capTitle.text, caption: capCaption.text, captionPosition: settings.captionPosition,
    });
    const capDiag = [...capTitle.diagnostics, ...capCaption.diagnostics];
    if (capDiag.length) toast(`Caption: ${capDiag[0]}${capDiag.length > 1 ? ` (+${capDiag.length - 1} more)` : ""}`);
    return output;
  } finally {
    raw.width = 0; raw.height = 0;
    try {
      panes.forEach(p => applyScalarBar(p, selectedFieldInfo(p)));
      backend.render();
    } finally { screenshotCapturing = false; }
  }
}

async function startRecording(): Promise<void> {
  if (recordProgress || screenshotCapturing) return;
  stopRecordPreview();
  let plan;
  try { plan = buildRecordPlan(recordSettings, timelineFrameCount); } catch (error) { recordError(error); return; }
  if (!plan.steps.length) { recordMessage = "Nothing to record."; renderRecordUI(); return; }
  const startFrame = currentFrameIndex, startLabel = currentStepLabel, startKind = currentStepKind;
  const startPhase = modeState.phase, startPlaying = modeState.playing;
  if (plan.source === "mode") stopModePlayback();
  const snapshots = panes.map(p => {
    const c = p.view.getActiveCamera();
    const info = selectedFieldInfo(p);
    return { field: clonePaneFieldState(p.field), clip: clonePaneClipState(p.clip), position: [...c.getPosition()] as [number, number, number], focal: [...c.getFocalPoint()] as [number, number, number], up: [...c.getViewUp()] as [number, number, number], parallel: c.getParallelProjection(), scale: c.getParallelScale(), range: info ? effectiveScalarRange(p, info) : undefined, vector: info?.isVector };
  });
  function restorePanes(freeze: boolean, restoreCameras: boolean): void {
    panes.forEach((p, i) => {
      const s = snapshots[i];
      p.field = clonePaneFieldState(s.field); p.clip = clonePaneClipState(s.clip);
      if (freeze && s.range) p.field.rangeOverride = [...s.range];
      if (restoreCameras) {
        const c = p.view.getActiveCamera(); c.setPosition(...s.position); c.setFocalPoint(...s.focal); c.setViewUp(...s.up); c.setParallelProjection(s.parallel); c.setParallelScale(s.scale);
      }
      applyFieldMode(p); updateClipPlane(p); applyClipToPane(p); p.view.resetCameraClippingRange();
    });
    backend.render();
  }
  const startingModel = model;
  timeline.stopPlayback(); recordCancelled = false; recordMessage = undefined;
  recordingActive = true; recordPhase = "Capture"; recordProgress = { done: 0, total: plan.steps.length };
  vscode.postMessage({ type: "recordCaptureLock", active: true });
  if (screenshotVisible) { screenshotPanelEl.style.display = "none"; updateScreenshotPanel(); }
  renderRecordUI();
  let failure: string | undefined, id: string | undefined;
  try {
    const size = buildCapturePlan(recordCaptureSettings, backend.canvas.width, backend.canvas.height, paneLayout, focusedPaneIndex());
    const settings: CaptureSettings = { ...recordCaptureSettings, resolution: "custom", width: size.width, height: size.height };
    recordDraft = await recordingClient.request<RecordManifest>({ op: "create", settings: recordSettings, capture: settings, width: size.width, height: size.height });
    id = recordDraft.id; recordImage = undefined;
    for (let i = 0; i < plan.steps.length; i++) {
      if (recordCancelled) throw new Error("Capture cancelled; completed frames are retained.");
      const step = plan.steps[i];
      if (step.kind === "timeline") await goToFrameAwaited(step.frameIndex, true);
      else if (step.kind === "keyframes" && step.frameIndex !== undefined) await goToFrameAwaited(step.frameIndex, true);
      if (recordCancelled) throw new Error("Capture cancelled; completed frames are retained.");
      for (const s of snapshots) {
        const info = fieldInfos.find(f => f.key === s.field.selectedKey);
        if (s.field.selectedKey && (!info || info.isVector !== s.vector)) throw new Error(`Selected field/component is missing at step ${currentFrameIndex + 1}: ${s.field.selectedKey}`);
        if (info && typeof s.field.component === "number" && s.field.component >= info.field.components) throw new Error(`Selected component ${s.field.component} of ${s.field.selectedKey} is missing at step ${currentFrameIndex + 1}.`);
        if (s.field.modes.has("deformed") && !fieldInfos.some(f => f.key === s.field.deformKey && isDeformable(f))) throw new Error(`Deformation field is missing at step ${currentFrameIndex + 1}.`);
      }
      restorePanes(true, step.kind === "timeline" || i === 0);
      if (step.kind === "mode") setModePhase(step.phase);
      if (step.kind === "keyframes") { setCameraOf(focusedView(), step.camera); backend.render(); }
      if (step.kind === "turntable") {
        const camera = focusedView().getActiveCamera(); camera.azimuth(step.azimuthDelta); camera.orthogonalizeViewUp(); focusedView().resetCameraClippingRange();
      }
      const canvas = captureScene(settings);
      try {
        const stepFrameIndex = step.kind === "timeline" ? step.frameIndex : step.kind === "keyframes" ? step.frameIndex : undefined;
        await recordingClient.request({ op: "append", id, data: canvas.toDataURL("image/png"), frame: { index: i, sourceIndex: stepFrameIndex, label: stepFrameIndex !== undefined ? currentStepLabel ?? String(currentFrameIndex + 1) : String(i + 1), labelKind: stepFrameIndex !== undefined ? currentStepKind : "step", timeUnit: currentStepKind === "time" ? model?.source?.units?.time : undefined } });
      } finally { canvas.width = 0; canvas.height = 0; }
      recordProgress = { done: i + 1, total: plan.steps.length }; paintRecordProgress();
      await new Promise(resolve => setTimeout(resolve, 0));
    }
  } catch (error) { failure = error instanceof Error ? error.message : String(error); }
  finally {
    // Keep interaction locked until the original source and view have been restored.
    try {
      const advancedTimeline = plan.steps.some(s => s.kind === "keyframes" && s.frameIndex !== undefined);
      if (plan.source === "timeline" || advancedTimeline) {
        if (recordCancelled) {
          // The original frame is still resident in memory. Restore immediately
          // even if the cancelled file read is slow; its request token is stale.
          model = startingModel; buildScene(false);
          currentFrameIndex = startFrame; currentStepLabel = startLabel; currentStepKind = startKind;
          timeline.update(startFrame, startLabel ?? String(startFrame), timelineFrameCount);
          void goToFrameAwaited(startFrame, true).catch(() => {});
        } else await goToFrameAwaited(startFrame, true);
      }
    } catch (error) {
      model = startingModel; buildScene(false);
      failure = `${failure ? failure + " " : ""}Could not reload original step: ${String(error)}. Original in-memory scene restored.`;
      currentFrameIndex = startFrame; currentStepLabel = startLabel; currentStepKind = startKind;
      timeline.update(startFrame, startLabel ?? String(startFrame), timelineFrameCount);
    }
    if (plan.source === "mode") { setModePhase(startPhase); if (startPlaying) startModePlayback(); }
    try { restorePanes(false, true); } catch (error) { failure = `${failure ?? ""} View restoration failed: ${String(error)}`; }
    if (id) {
      try { recordDraft = await recordingClient.request<RecordManifest>({ op: "finish", id, error: failure }); }
      catch (error) { failure = `${failure ?? ""} Draft finalization failed: ${String(error)}`; }
    }
    vscode.postMessage({ type: "recordCaptureLock", active: false });
    recordingActive = false; backend.resize(); recordProgress = undefined; recordPhase = "Review";
    if (screenshotVisible) { screenshotPanelEl.style.display = ""; updateScreenshotPanel(); }
    recordMessage = failure ?? `Captured ${recordDraft?.frames.length ?? 0} frames. Review before exporting.`;
    renderRecordUI();
    await refreshRecordDrafts().catch(recordError);
    if (recordDraft?.frames.length) await selectRecordFrame(0).catch(recordError);
  }
}

// --- Time-series chart ---------------------------------------------------
//
// The scan runs on the HOST: the webview holds one frame at a time and cannot
// read files, so walking the timeline here would re-parse, re-apply the edit
// history and rebuild the whole scene once per step just to read one number.

const SERIES_MARKER_ID = "series:marker";
const SERIES_MARKER_COLOR: RGB = [1.0, 0.85, 0.1];

function openSeriesPanel(target: "entity" | "node"): void {
  const sel = inspectSelection;
  if (!sel) return;
  const info = target === "entity" ? sel.entity : sel.node;
  if (!info) return;
  const kind =
    target === "node"
      ? ("Nodal" as const)
      : sel.entity?.kind === "Condition"
        ? ("Conditional" as const)
        : ("Elemental" as const);
  const label =
    target === "node" ? `Node ${info.id}` : `${sel.entity?.kind ?? "Element"} ${info.id}`;
  const variables = info.fields.map((f) => f.variable);

  seriesState = {
    entity: { kind, id: info.id, label },
    variables,
    variable: variables[0],
    currentFrameIndex,
  };
  seriesVisible = true;
  seriesPanelEl.style.display = "";
  markSeriesEntity();
  renderSeriesUI();
  if (seriesState.variable) requestSeries(seriesState.variable);
  syncNavOffset();
}

function hideSeriesPanel(): void {
  seriesVisible = false;
  seriesPanelEl.style.display = "none";
  vscode.postMessage({ type: "fieldSeriesCancel" });
  removeLayer(SERIES_MARKER_ID);
  render();
  seriesState = undefined;
  syncNavOffset();
}

function requestSeries(variable: string): void {
  if (!seriesState) return;
  seriesState = {
    ...seriesState,
    variable,
    series: undefined,
    message: undefined,
    progress: { done: 0, total: 0, label: "" },
  };
  renderSeriesUI();
  vscode.postMessage({
    type: "fieldSeries",
    kind: seriesState.entity.kind,
    entityId: seriesState.entity.id,
    variable,
  });
}

/** Highlight the plotted entity, so it stays findable while the chart is open. */
function markSeriesEntity(): void {
  if (!seriesState) return;
  const { kind, id } = seriesState.entity;
  const cell: Cell | undefined =
    kind === "Nodal"
      ? { nodeIds: Int32Array.from([id]) }
      : kind === "Conditional"
        ? conditionById.get(id)
        : elementById.get(id);
  removeLayer(SERIES_MARKER_ID);
  if (cell) addLayer(SERIES_MARKER_ID, [cell], SERIES_MARKER_COLOR, true);
}

/**
 * A frame change runs clearScene, which drops every layer — including this
 * marker, whose subject lives in `seriesState` rather than in
 * `inspectSelection` (which buildScene wipes). Re-adding it is why the chart's
 * entity stays visible while stepping through time.
 */
function restoreSeriesMarker(): void {
  markSeriesEntity();
  render();
}

function renderSeriesUI(): void {
  if (!seriesState) return;
  const state: SeriesPanelState = { ...seriesState, currentFrameIndex };
  // The panel's height changes with its content — a chart and its caveats are
  // far taller than the "reading…" line it opens with — so the nav dock has to
  // be re-lifted after every render, not just when the panel appears.
  queueMicrotask(syncNavOffset);
  renderSeriesPanel(seriesPanelEl, state, {
    onClose: hideSeriesPanel,
    onBuildPlot: state.variable ? () => vscode.postMessage({ type: "plotOpen", preset: { type: "history", kind: state.entity.kind, entityId: state.entity.id, variable: state.variable } }) : undefined,
    onVariable: (variable) => requestSeries(variable),
    onCancel: () => vscode.postMessage({ type: "fieldSeriesCancel" }),
    onPickStep: (frameIndex) => vscode.postMessage({ type: "vtkRequestFrame", frameIndex }),
    onHover: (index) => {
      if (seriesState) seriesState.hoverIndex = index;
    },
    onExport: () => {
      // The opposite direction from the Data table's export, deliberately: a
      // series is a few hundred numbers the webview already holds, and the
      // host would have to re-run the whole scan to rebuild it.
      const series = seriesState?.series;
      if (!series) return;
      vscode.postMessage({
        type: "menuExportSeries",
        csv: seriesToCsv(series),
        suffix: `${series.variable}_${series.entityId}`,
      });
    },
  });
}

// --- Line-probe chart ----------------------------------------------------
//
// The sampling runs on the HOST: `sampleNodalFieldAt` sits on meshio++'s
// barycentric `interpolate`, whose wasm the webview bundle cannot reach. One
// `meshAnalysis` round trip per frame profiles the CURRENT frame; the endpoint
// pair stays in `probePoints`, so the panel re-asks on every frame change and
// the plot follows the timeline step the same way the series chart does.

const PROBE_DEFAULT_SAMPLES = 101;

let probeState: ProbePanelState | undefined;
let probeVisible = false;
/** The polyline last picked (its endpoint positions, not node indices) — what
 *  every re-request carries, and what `clearScene`'s wiped layers are rebuilt
 *  from. */
let probePoints: [number, number, number][] | undefined;
let probePointIds: number[] = [];
/** Monotonic tag per request: a stale reply (an older sequence, e.g. one that
 *  straggles during playback) never overwrites the newer profile. */
let probeSeq = 0;

function nodalFieldVariables(): { name: string; unit?: string }[] {
  const out: { name: string; unit?: string }[] = [];
  for (const info of fieldInfos) {
    if (info.field.kind === "Nodal" && !out.some((o) => o.name === info.field.variable)) {
      out.push({ name: info.field.variable, ...(fieldUnitLabel(info.field) ? { unit: fieldUnitLabel(info.field)! } : {}) });
    }
  }
  return out;
}

function showProbePanel(points: [number, number, number][]): void {
  probePoints = points;
  const variables = nodalFieldVariables();
  const names = variables.map((v) => v.name);
  const variable =
    probeState?.variable && names.includes(probeState.variable)
      ? probeState.variable
      : names[0];
  probeState = { variables, variable, samples: probeState?.samples ?? PROBE_DEFAULT_SAMPLES };
  probeVisible = true;
  // The strip's position is the panel cluster's (the dock places it beside the
  // Selection card, or below it when the viewport is too narrow), so nothing
  // sets a `bottom` here any more.
  probePanelEl.style.display = "";
  renderProbeUI();
  syncNavOffset();
  if (variable) requestProbe();
}

function hideProbePanel(): void {
  probeVisible = false;
  // Stop host-side work nobody is waiting for any more (the worker is terminated).
  vscode.postMessage({ type: "probeCancel" });
  probePanelEl.style.display = "none";
  probeState = undefined;
  probePoints = undefined;
  probePointIds = [];
  removeLayer(PROBE_POINTS_ID);
  removeLayer(PROBE_LINE_ID);
  render();
  syncNavOffset();
}

function requestProbe(): void {
  if (!probeVisible || !probePoints || !probeState?.variable) return;
  probeSeq += 1;
  probeState = { ...probeState, probe: undefined, message: undefined };
  renderProbeUI();
  vscode.postMessage({
    type: "meshAnalysis",
    kind: "probe",
    seq: probeSeq,
    points: probePoints,
    samples: probeState.samples,
    variable: probeState.variable,
  });
}

function renderProbeUI(): void {
  if (!probeState) return;
  const state: ProbePanelState = {
    ...probeState,
    stepLabel: timelineVisible ? currentStepLabel : undefined,
  };
  queueMicrotask(syncNavOffset);
  renderProbePanel(probePanelEl, state, {
    onClose: hideProbePanel,
    onBuildPlot: state.variable && probePoints && probePoints.length >= 2 ? () => vscode.postMessage({ type: "plotOpen", preset: { type: "probe", points: probePoints, samples: state.samples, variable: state.variable } }) : undefined,
    onMapOverRun: timelineVisible && state.variable && probePoints && probePoints.length >= 2 ? () => vscode.postMessage({ type: "plotOpen", preset: { type: "probe", scope: "history", points: probePoints, samples: state.samples, variable: state.variable } }) : undefined,
    onVariable: (variable) => {
      if (probeState) probeState = { ...probeState, variable };
      requestProbe();
    },
    onSamples: (n) => {
      if (probeState) probeState = { ...probeState, samples: n };
      requestProbe();
    },
    onExport: () => {
      const probe = probeState?.probe;
      if (!probe) return;
      vscode.postMessage({
        type: "menuExportSeries",
        csv: probeResultToCsv(probe),
        suffix: `${probe.variable}_probe`,
      });
    },
  });
}

/** Applies one probe reply, dropping any that no longer names the live panel's
 *  sequence. Extra safety in the same vein as the in-flight rules the series
 *  scan documents: a straggling reply during playback must not land. */
function applyProbeResult(r: { seq?: number; probe?: ProbeResult; message?: string; cancelled?: boolean }): void {
  if (!probeVisible || !probeState) return;
  if (r.seq !== probeSeq || r.cancelled) return;
  probeState = { ...probeState, probe: r.probe, message: r.message };
  renderProbeUI();
}

/**
 * A frame change runs clearScene, which drops every layer — including this
 * line, whose endpoints are two picked nodes. Re-adding it (the same reason
 * restoreSeriesMarker exists) is why the probe line survives stepping through
 * time; the re-request below makes the plot follow with it.
 */
function restoreProbeOnFrame(): void {
  if (!probeVisible || !probePoints) return;
  if (probePointIds.length >= 2 && probePointIds.length === probePoints.length) drawProbeLayers();
  renderProbeUI();
  requestProbe();
}

function toggleInspectMode(): void {
  if (inspectVisible) hideInspectPanel();
  else showInspectPanel();
}

function showInspectPanel(): void {
  if (!model) return;
  ensureFieldValues();
  inspectMode = true;
  inspectVisible = true;
  inspectPanelEl.style.display = "";
  document.querySelector('#toolbar button[data-action="inspect"]')?.classList.add("active");
  renderInspectUI();
}

function hideInspectPanel(): void {
  inspectMode = false;
  inspectVisible = false;
  measuring = false;
  measurePicked = [];
  probing = false;
  probePendingPoint = undefined;
  inspectPanelEl.style.display = "none";
  document.querySelector('#toolbar button[data-action="inspect"]')?.classList.remove("active");
  removeLayer(INSPECT_MARKER_ID);
  removeLayer(INSPECT_CONSTRAINT_ID);
  removeLayer(MEASURE_POINTS_ID);
  removeLayer(MEASURE_LINE_ID);
  syncPickStatus();
  render();
}

/**
 * The status bar's pick cell: the Inspect selection while the panel is open,
 * empty otherwise (a selection kept in memory for a closed panel is not
 * something to keep advertising).
 */
function syncPickStatus(): void {
  const sel = inspectVisible ? inspectSelection : undefined;
  setPickStatus(
    sel && (sel.entity || sel.node)
      ? {
          entity: sel.entity && { kind: sel.entity.kind, id: sel.entity.id, blockName: sel.entity.blockName },
          node: sel.node && { id: sel.node.id, coords: sel.node.coords },
        }
      : undefined
  );
}

/** Fields of a pick as evaluation inputs: the focused pane's display unit applies to its selected field. */
function evaluationFields(fields: { variable: string; value: number | number[] }[], kind: "Elemental" | "Conditional" | "Nodal"): EvaluationFieldInput[] {
  const pane = focusedPane();
  return fields.map((f) => {
    const info = fieldInfos.find((i) => i.field.kind === kind && i.field.variable === f.variable);
    if (!info) return { variable: f.variable, value: f.value };
    const selected = fieldVisible && pane.field.selectedKey === `${kind}:${f.variable}`;
    const scale = selected ? paneDisplayScale(pane, info) : 1;
    const unit = selected ? paneDisplayUnit(pane, info) : fieldUnitLabel(info.field);
    return { variable: f.variable, value: f.value, unit, scale };
  });
}

function recordEvaluationRow(selection: InspectSelection, pickKind: "Elements" | "Conditions" | "Geometries"): void {
  const e = selection.entity;
  const n = selection.node;
  if (!e && !n) return;
  if (e && pickKind === "Elements" && model?.integrationFields?.length) {
    const gpMap = new Map<number, { coords?: [number, number, number]; fields: EvaluationFieldInput[] }>();
    for (const gpField of model.integrationFields) {
      const pts = integrationValuesForElement(gpField, e.id);
      if (!pts) continue;
      for (const pt of pts) {
        let entry = gpMap.get(pt.gpIndex);
        if (!entry) {
          entry = { coords: pt.coords, fields: [] };
          gpMap.set(pt.gpIndex, entry);
        }
        entry.fields.push({
          variable: gpField.variable,
          value: pt.value.length === 1 ? pt.value[0] : pt.value,
        });
      }
    }
    if (gpMap.size > 0) {
      for (const [gpIndex, entry] of gpMap) {
        const row = buildEvaluationRow({
          frame: timelineFrameCount > 1 ? currentStepLabel : undefined,
          kind: "Element GP",
          id: e.id,
          nodeId: gpIndex,
          coords: entry.coords ?? n?.coords,
          fields: entry.fields,
        });
        evaluationRows = appendEvaluationRow(evaluationRows, row);
      }
      return;
    }
  }
  const fieldKind = e ? PICK_FIELD_KIND[pickKind] : undefined;
  const fields = [
    ...(e && fieldKind ? evaluationFields(e.fields, fieldKind) : []),
    ...(n ? evaluationFields(n.fields, "Nodal") : []),
  ];
  const row = buildEvaluationRow({
    frame: timelineFrameCount > 1 ? currentStepLabel : undefined,
    kind: e ? e.kind : "Node",
    id: e ? e.id : n!.id,
    nodeId: n?.id,
    coords: n?.coords,
    fields,
  });
  evaluationRows = appendEvaluationRow(evaluationRows, row);
}

function renderInspectUI(): void {
  syncPickStatus();
  const state: InspectPanelState = {
    selection: inspectSelection,
    measuring,
    measurePending: measurePicked.length,
    measureAngle,
    probeCount: probeVisible ? (probePoints?.length ?? 0) : 0,
    measureResult,
    probing,
    probePending: probePendingPoint ? 1 : 0,
    // A single-step vtkGroup still sets timelineVisible, and TimelineControl
    // then hides itself — a one-step "series" is not something to plot.
    canPlotSeries: timelineFrameCount > 1,
    followNodeId,
    evaluation: evaluationRows.length ? evaluationGrid(evaluationRows) : undefined,
  };
  renderInspectPanel(inspectPanelEl, state, {
    onClose: () => hideInspectPanel(),
    onEvaluationCopy: () => {
      const text = evaluationToTsv(evaluationRows);
      const done = (): void => { messageEl.textContent = t("Evaluation table copied."); };
      if (navigator.clipboard?.writeText) navigator.clipboard.writeText(text).then(done, () => { messageEl.textContent = t("Copy failed."); });
      else messageEl.textContent = t("Copy failed.");
    },
    onEvaluationExport: () => postAnalysisCsv(evaluationToCsv(evaluationRows), "evaluation"),
    onEvaluationClear: () => { evaluationRows = []; renderInspectUI(); },
    onFrame: () => frameLayer(INSPECT_MARKER_ID),
    onPlotOverTime: (target,variable)=>{
      const selection=target==="node"?inspectSelection?.node:inspectSelection?.entity;if(!selection)return;
      if(target==="entity"&&inspectSelection?.entity?.kind==="Geometry"){messageEl.textContent=t("Geometries have no supplied field association; select a node, Element or Condition instead.");return;}
      const kind=target==="node"?"Nodal":inspectSelection?.entity?.kind==="Condition"?"Conditional":"Elemental";
      plotPane.plotPoint(kind,selection.id,variable);
    },
    onSaveMonitor: (target,variable)=>{
      const selection=target==="node"?inspectSelection?.node:inspectSelection?.entity;if(!selection)return;
      if(target==="entity"&&inspectSelection?.entity?.kind==="Geometry"){messageEl.textContent=t("Geometries have no supplied field association; select a node, Element or Condition instead.");return;}
      const kind=target==="node"?"Nodal":inspectSelection?.entity?.kind==="Condition"?"Conditional":"Elemental";
      vscode.postMessage({type:"saveMonitor",kind,entityId:selection.id,variable});
    },
    onSavePointMonitor: (variable)=>{
      const node=inspectSelection?.node;if(!node)return;
      vscode.postMessage({type:"saveMonitor",source:"point",variable,coordinates:[node.coords[0],node.coords[1],node.coords[2]]});
    },
    onSaveStrainGauge: ()=>{
      const node=inspectSelection?.node;if(!node)return;
      const fields=fieldInfos.filter(info=>info.field.kind==="Nodal").map(info=>({variable:info.field.variable,kind:info.field.kind,components:info.field.components}));
      vscode.postMessage({type:"saveMonitor",source:"strainGauge",coordinates:[node.coords[0],node.coords[1],node.coords[2]],fields});
    },
    onSaveRegionMonitor: (path)=>{
      const fields=fieldInfos.map(info=>({variable:info.field.variable,kind:info.field.kind,components:info.field.components}));
      vscode.postMessage({type:"saveMonitor",source:"region",submodelpart:path,fields});
    },
    onFollowNode: (nodeId) => {
      if (followNodeId === nodeId) stopFollow();
      else startFollow(nodeId);
    },
    onToggleMeasureAngle: () => {
      measureAngle = !measureAngle;
      measurePicked = [];
      measureResult = undefined;
      removeLayer(MEASURE_POINTS_ID);
      removeLayer(MEASURE_LINE_ID);
      render();
      renderInspectUI();
    },
    onToggleMeasure: () => {
      if (!measuring && explodeState) {
        toast("Measure is off while the view is exploded: distances between parts are no longer real.");
        return;
      }
      measuring = !measuring;
      measurePicked = [];
      if (!measuring) {
        removeLayer(MEASURE_POINTS_ID);
        removeLayer(MEASURE_LINE_ID);
        render();
      }
      renderInspectUI();
    },
    onToggleProbe: () => {
      probing = !probing;
      // Entering measure cancels a pending probe point and vice versa — two
      // pending first-picks cannot share one click.
      probePendingPoint = undefined;
      measuring = false;
      measurePicked = [];
      if (!probing) {
        removeLayer(PROBE_POINTS_ID);
        removeLayer(PROBE_LINE_ID);
        render();
      }
      renderInspectUI();
    },
  });
}

function clearInspectSelection(): void {
  inspectSelection = undefined;
  removeLayer(INSPECT_MARKER_ID);
  removeLayer(INSPECT_CONSTRAINT_ID);
  removeLayer(INSPECT_CONSTRAINT_SEGMENTS_ID);
  renderInspectUI();
  render();
}

// --- Selection sets (see the block above, near the overlay ids) ----------
const SEL_LAYER_PREFIX = "sel:";
const USER_LAYER_PREFIX = "user:";
const SELECTION_COLORS: RGB[] = [
  [1.0, 0.55, 0.1],
  [0.2, 0.9, 0.6],
  [0.55, 0.4, 1.0],
  [1.0, 0.35, 0.55],
  [0.3, 0.8, 1.0],
  [0.95, 0.9, 0.2],
];
type SelectionVisibilityMode = "normal" | "isolate" | "hide";
let selectionVisible = false;
let selectionSets: SelectionSet[] = [];
let selectionActiveIndex = 0;
let selectionMode: SelectionMode = "single";
/** Box/lasso select through occluding surfaces (centroid projection) rather than the visible ones. */
let selectionXray = false;
let selectionPickNodes = false;
let selectionVisibility: SelectionVisibilityMode = "normal";
// The per-layer `visible` state before an Isolate/Hide, for Restore.
const selectionBackup = new Map<string, boolean>();
// The click-to-place vertices of an open lasso polygon (display coords).
let selectionLasso: { x: number; y: number }[] | null = null;
let selectionLassoSvg: SVGSVGElement | undefined;
let selectionRubber: { x0: number; y0: number } | null = null;

function selectionCellsFor(kind: EntityKind, ids: number[]): Cell[] {
  const map = kind === "Elements" ? elementById : kind === "Conditions" ? conditionById : geometryById;
  const out: Cell[] = [];
  for (const id of ids) {
    const cell = map.get(id);
    if (cell) out.push(cell);
  }
  return out;
}

/** Re-resolves the predicates against the CURRENT model, then redraws overlays. */
function refreshAndApplySelection(): void {
  if (model) {
    const needsQuality = selectionSets.some((s) => s.seed.kind === "quality");
    const report = needsQuality ? computeMeshQuality(model) : undefined;
    const r = refreshSelection(model, selectionSets, report);
    selectionSets = r.sets;
    // An explicit set that lost ids to a prune is a real change worth
    // persisting; a predicate set re-resolves every time and writes only its
    // seed, so `flushViewSave` sees no difference and posts nothing.
    if (r.changed) scheduleViewSave();
    // Only a pruned PICK is disclosed: a field-seeded set following a timeline
    // to a different membership is what a predicate does, and narrating it on
    // every step would be noise.
    for (const rep of r.reports) {
      const n = rep.pruned.Elements.length + rep.pruned.Conditions.length + rep.pruned.Geometries.length;
      toast(`Selection "${rep.name}" pruned — ${n} picked entit${n === 1 ? "y is" : "ies are"} no longer in the mesh.`);
    }
  }
  applySelectionOverlays();
  if (selectionVisible) updateSelectionPanel(selectionPanelEl, selectionPanelState());
}

function applySelectionOverlays(): void {
  scheduleEmbedderSelectionChanged();
  for (let i = 0; i < selectionSets.length; i++) {
    removeLayer(`${SEL_LAYER_PREFIX}${i}`);
  }
  if (!prepared) return;
  for (let i = 0; i < selectionSets.length; i++) {
    const s = selectionSets[i];
    const cells = [
      ...selectionCellsFor("Elements", s.kinds.Elements),
      ...selectionCellsFor("Conditions", s.kinds.Conditions),
      ...selectionCellsFor("Geometries", s.kinds.Geometries),
      // Picked nodes ride the same set as one-node cells; without them a
      // host-pushed node selection (roadmap item 81) would exist only in data.
      ...(s.nodes ?? []).map((nid) => ({ cellType: undefined as number | undefined, nodeIds: [nid] })),
    ];
    if (cells.length === 0) continue;
    const color = SELECTION_COLORS[i % SELECTION_COLORS.length];
    // Overlays never pick (registerGlobalOverlay's rule). One layer per set.
    const layerId = `${SEL_LAYER_PREFIX}${i}`;
    if (addLayer(layerId, cells, color, true, -1, undefined, 1, true) && s.nodes?.length) {
      styleLayer(layers.get(layerId)!, { pointSize: 10 });
    }
  }
  applySelectionVisibility();
}

const SEL_DRAW_LIMIT = 250_000;

function toggleSelectionPanel(): void {
  if (selectionVisible) hideSelectionPanel();
  else showSelectionPanel();
}

/**
 * An explicit selection set pushed by the host (Kratos Runs ▸ Show HROM
 * elements). A set of the same name is replaced. It may arrive before the
 * mesh does: the set is kept, and the refresh that runs at the end of every
 * scene build prunes it against the model like any explicit pick.
 */
function applySelectionSeed(msg: Record<string, unknown>): void {
  const name = typeof msg.name === "string" && msg.name ? msg.name : "Host selection";
  const kinds = (msg.kinds ?? {}) as Record<string, unknown>;
  const ids = (k: string): number[] =>
    Array.isArray(kinds[k]) ? [...new Set((kinds[k] as unknown[]).filter((v): v is number => typeof v === "number" && Number.isInteger(v)))].sort((a, b) => a - b) : [];
  const nodes = Array.isArray(msg.nodes)
    ? [...new Set(msg.nodes.filter((v): v is number => typeof v === "number" && Number.isInteger(v)))].sort((a, b) => a - b)
    : [];
  const set: SelectionSet = {
    name,
    seed: { kind: "explicit" },
    kinds: { Elements: ids("Elements"), Conditions: ids("Conditions"), Geometries: ids("Geometries") },
    ...(nodes.length > 0 ? { nodes } : {}),
  };
  const at = selectionSets.findIndex((s) => s.name === name);
  if (at >= 0) selectionSets[at] = set;
  else selectionSets.push(set);
  selectionActiveIndex = at >= 0 ? at : selectionSets.length - 1;
  scheduleViewSave();
  if (!model) return;
  refreshAndApplySelection();
  if (!selectionVisible) showSelectionPanel();
  if (nodes.length > 0 && set.kinds.Elements.length + set.kinds.Conditions.length + set.kinds.Geometries.length === 0) {
    toast(`Selection "${name}" — ${nodes.length} node${nodes.length === 1 ? "" : "s"} from the host.`);
  } else {
    const n = set.kinds.Elements.length + set.kinds.Conditions.length + set.kinds.Geometries.length;
    toast(`Selection "${name}" — ${n} entit${n === 1 ? "y" : "ies"} from the host.`);
  }
  render();
}

function showSelectionPanel(): void {
  selectionVisible = true;
  scheduleViewSave();
  selectionPanelEl.style.display = "";
  document.querySelector('#toolbar button[data-action="selection"]')?.classList.add("active");
  refreshAndApplySelection();
  renderSelectionUI();
}

function hideSelectionPanel(): void {
  selectionVisible = false;
  scheduleViewSave();
  selectionRubber = null;
  selectionLassoHide();
  selectionPanelEl.style.display = "none";
  document.querySelector('#toolbar button[data-action="selection"]')?.classList.remove("active");
  restoreSelectionVisibility();
  applySelectionOverlays();
  render();
}

function activeSelectionSet(): SelectionSet | undefined {
  return selectionSets[selectionActiveIndex];
}

function ensureActiveSet(): SelectionSet {
  if (!model) throw new Error("No model loaded");
  let active = activeSelectionSet();
  if (!active) {
    active = { name: "Set 1", seed: { kind: "explicit" }, kinds: { Elements: [], Conditions: [], Geometries: [] } };
    selectionSets.push(active);
  }
  return active;
}

function selectionPanelState(): SelectionPanelState {
  return {
    sets: selectionSets,
    activeIndex: selectionActiveIndex,
    mode: selectionMode,
    xray: selectionXray,
    pickNodes: selectionPickNodes,
    isolate: selectionVisibility === "isolate",
    partPaths: collectSubModelPartPaths(),
    fieldNames: fieldInfos.map((f) => f.field.variable),
    fields: fieldInfos.map((f) => f.field),
    globals: Object.keys(model?.globals ?? {}),
  };
}

function renderSelectionUI(): void {
  if (!selectionVisible) return;
  renderSelectionPanel(selectionPanelEl, selectionPanelState(), {
    onClose: () => hideSelectionPanel(),
    onSetActive: (i) => {
      selectionActiveIndex = i;
      applySelectionOverlays();
      renderSelectionUI();
    },
    onSetXray: () => {
      selectionXray = !selectionXray;
      renderSelectionUI();
      toast(
        selectionXray
          ? "X-ray: box and lasso now select every entity whose centre falls inside, hidden or not."
          : "Visible only: box and lasso select what can be seen."
      );
    },
    onSetPickNodes: () => {
      selectionPickNodes = !selectionPickNodes;
      renderSelectionUI();
      toast(selectionPickNodes ? "Ctrl+click now picks nodes." : "Ctrl+click picks entities.");
    },
    onSetMode: (mode) => {
      selectionMode = mode;
      if (mode !== "lasso") selectionLassoHide();
      selectionRubber = null;
      renderSelectionUI();
      toast(
        mode === "box"
          ? "Box select: drag over the canvas to add the entities inside; Ctrl+click still toggles singles."
          : mode === "lasso"
          ? "Lasso: click points around a region; click the first point or press Enter to close, Escape cancels."
          : "Single mode: Ctrl+click toggles entities in the active set."
      );
    },
    onAddSeed: (kind, params) => {
      if (!model) return false;
      const name = ((document.getElementById("sel-seed-name") as HTMLInputElement)?.value ?? "").trim() || `Set ${selectionSets.length + 1}`;
      const seed = params as SelectionSeed;
      try {
        const r = resolveSeed(model, seed, seed.kind === "quality" ? computeMeshQuality(model) : undefined);
        if (r.reason) {
          toast(`Nothing selected: ${r.reason}`);
          return false;
        }
        const set: SelectionSet = {
          name,
          seed,
          kinds: {
            Elements: Array.from(r.kinds.Elements).sort((a, b) => a - b),
            Conditions: Array.from(r.kinds.Conditions).sort((a, b) => a - b),
            Geometries: Array.from(r.kinds.Geometries).sort((a, b) => a - b),
          },
        };
        selectionSets.push(set);
        selectionActiveIndex = selectionSets.length - 1;
        refreshAndApplySelection();
        renderSelectionUI();
        scheduleViewSave();
        return true;
      } finally {
        void seed;
      }
    },
    onFrame: () => frameSelectionLayer(),
    onNewSubModelPart: (name, parentPath) => {
      const activeSet = activeSelectionSet();
      if (!activeSet) return;
      const kinds = activeSet.kinds;
      const nodes = activeSet.nodes ?? [];
      const total = kinds.Elements.length + kinds.Conditions.length + kinds.Geometries.length;
      if (total + nodes.length === 0) {
        toast("The active set is empty — pick something first.");
        return;
      }
      // A predicate set travels as its seed, not its ids: the host resolves it
      // against the current model (the same ids) AND keeps the seed as the new
      // part's rule, so the part re-derives after remeshing (roadmap item 66).
      // Explicit picks have no rule and travel as ids, as before.
      if (activeSet.seed.kind !== "explicit") {
        vscode.postMessage({
          type: "applyOp",
          op: "createSubModelPartFromSelection",
          parentPath,
          name,
          seed: activeSet.seed,
        });
      } else {
        vscode.postMessage({
          type: "applyOp",
          op: "createSubModelPartFromSelection",
          parentPath,
          name,
          elements: kinds.Elements,
          conditions: kinds.Conditions,
          geometries: kinds.Geometries,
          ...(nodes.length > 0 ? { nodes } : {}),
        });
      }
      toast(`Creating SubModelPart "${name}" from the set (${total} entities${nodes.length ? `, ${nodes.length} picked node(s)` : ""}; nodes follow their cells).`);
    },
    onExportActive: () => {
      const activeSet = activeSelectionSet();
      if (!activeSet) return;
      const kinds = activeSet.kinds;
      const total = kinds.Elements.length + kinds.Conditions.length + kinds.Geometries.length;
      if (total === 0) {
        toast("The active set is empty.");
        return;
      }
      vscode.postMessage({
        type: "menuExportSelection",
        selection: { elements: kinds.Elements, conditions: kinds.Conditions, geometries: kinds.Geometries },
      });
    },
    onIsolate: () => {
      applySelectionVisibility("isolate");
      renderSelectionUI();
    },
    onHide: () => {
      applySelectionVisibility("hide");
      renderSelectionUI();
    },
    onRestore: () => {
      applySelectionVisibility("normal");
      renderSelectionUI();
    },
    onDeleteActive: () => {
      const activeSet = activeSelectionSet();
      if (!activeSet) return;
      const kinds = activeSet.kinds;
      const total = kinds.Elements.length + kinds.Conditions.length + kinds.Geometries.length;
      if (total === 0) {
        toast("The active set is empty.");
        return;
      }
      vscode.postMessage({
        type: "applyOp",
        op: "deleteEntities",
        elements: kinds.Elements,
        conditions: kinds.Conditions,
        geometries: kinds.Geometries,
      });
      toast(`Deleting ${total} entity(ies) as one undoable edit — Undo brings them back.`);
    },
    onClearActive: () => {
      const activeSet = activeSelectionSet();
      if (!activeSet) return;
      activeSet.kinds = { Elements: [], Conditions: [], Geometries: [] };
      refreshAndApplySelection();
      renderSelectionUI();
      scheduleViewSave();
    },
    onDelete: (i) => {
      selectionSets.splice(i, 1);
      if (selectionActiveIndex >= selectionSets.length) selectionActiveIndex = Math.max(0, selectionSets.length - 1);
      applySelectionOverlays();
      renderSelectionUI();
      scheduleViewSave();
    },
  });
}

function frameSelectionLayer(): void {
  frameLayer(`${SEL_LAYER_PREFIX}${selectionActiveIndex}`);
}

function collectSubModelPartPaths(): string[] {
  const out: string[] = [];
  if (!model) return out;
  const walk = (parts: SubModelPart[]): void => {
    for (const p of parts) {
      out.push(p.path || p.name);
      walk(p.children);
    }
  };
  walk(model.subModelParts);
  return out;
}

/**
 * Block-layer granularity, stated rather than hidden: a selection acts on
 * whole block LAYERS (Outline rows). Isolate suppresses every layer the
 * selection does not touch; Hide suppresses every layer it touches; Restore
 * returns everything. Nothing is written to `nextVisOverride` — the user's
 * own outline toggles are remembered and restored.
 */
function applySelectionVisibility(mode: SelectionVisibilityMode = "normal"): void {
  for (const [id, visible] of selectionBackup) {
    const layer = layers.get(id);
    if (!layer) continue;
    layer.suppressed = undefined;
    eachProp(layer, (prop, i) => prop.setVisible(visible && layerShouldDraw(layer, i)));
  }
  selectionBackup.clear();
  selectionVisibility = mode;
  if (mode === "normal" || !model) {
    render();
    return;
  }
  const chosen = new Set<string>(["Elements", "Conditions", "Geometries"].flatMap((k, i) =>
    (selectionSets[selectionActiveIndex]?.kinds[k as EntityKind] ?? []).map((id) => `${i}:${id}`)
  ));
  for (const [id, layer] of layers) {
    if (!id.startsWith("block:") && !id.startsWith("smp:")) continue;
    selectionBackup.set(id, layer.visible);
  }
  for (const [id, layer] of layers) {
    if (!id.startsWith("block:")) continue;
    const kind = id.split(":")[1] as EntityKind;
    const name = id.slice("block:".length + kind.length + 1);
    const block = model?.blocks.find((b) => b.kind === kind && b.name === name);
    const sharesSelection =
      !!block &&
      Array.from(block.entityIds).some((eid) => chosen.has(`${["Elements", "Conditions", "Geometries"].indexOf(kind)}:${eid}`));
    const suppress = mode === "isolate" ? !sharesSelection : sharesSelection;
    layer.suppressed = suppress || undefined;
    applyLayerVisibility(layer);
  }
  render();
}

function restoreSelectionVisibility(): void {
  applySelectionVisibility("normal");
}

// --- User (view) layers ------------------------------
// Named view-only groups over blocks / SubModelParts / explicit picks. They
// never enter the model, the history or the dirty marker: every mutation only
// re-renders here and posts `viewLayersSave` for the `<stem>.kratosview.json`
// sidecar. Promotion is the one exception and goes through the ordinary
// `createSubModelPartFromSelection` applyOp.
let viewLayers: UserLayer[] = [];

function viewLayerById(id: string): UserLayer | undefined {
  return viewLayers.find((l) => l.id === id);
}

/** Base block/smp layers a user layer contains (exact block, subtree parts). */
function containingViewLayers(baseId: string): UserLayer[] {
  const out: UserLayer[] = [];
  for (const l of viewLayers) {
    if (baseId.startsWith("block:") && l.blocks.includes(baseId)) {
      out.push(l);
      continue;
    }
    if (baseId.startsWith("smp:")) {
      const path = baseId.slice("smp:".length);
      if (l.parts.some((p) => path === p || path.startsWith(`${p}/`))) out.push(l);
    }
  }
  return out;
}

function viewLayersStateForUI(): { layers: UserLayer[]; blockIds: string[]; partPaths: string[]; selectionNames: string[] } {
  const blockIds: string[] = [];
  for (const id of layers.keys()) if (id.startsWith("block:")) blockIds.push(id);
  blockIds.sort();
  return {
    layers: viewLayers,
    blockIds,
    partPaths: model ? allSubModelPartPaths(model) : [],
    selectionNames: selectionSets.map((s) => s.name),
  };
}

function saveViewLayers(): void {
  vscode.postMessage({ type: "viewLayersSave", layers: viewLayers, outline: outlineView });
}

function renderViewLayersUI(): void {
  if (!viewLayersEl) return;
  renderViewLayers(viewLayersEl, viewLayersStateForUI(), {
    onCreate: (name, blocks, parts, fromSelection) => {
      if (!isValidLayerName(name)) {
        toast(`Cannot create a view layer: name must be non-empty and contain no "/".`);
        return;
      }
      if (!isLayerNameAvailable(viewLayers, name)) {
        toast(`Cannot create a view layer: "${name}" already exists.`);
        return;
      }
      let ids = { Elements: [] as number[], Conditions: [] as number[], Geometries: [] as number[] };
      if (fromSelection) {
        const set = selectionSets.find((s) => s.name === fromSelection);
        if (!set) {
          toast(`Cannot create a view layer: selection "${fromSelection}" is gone.`);
          return;
        }
        ids = { Elements: [...set.kinds.Elements], Conditions: [...set.kinds.Conditions], Geometries: [...set.kinds.Geometries] };
      }
      if (blocks.length === 0 && parts.length === 0 && ids.Elements.length + ids.Conditions.length + ids.Geometries.length === 0) {
        toast("Cannot create a view layer: pick blocks, parts or a selection snapshot first.");
        return;
      }
      const layer: UserLayer = {
        id: newLayerId(name, viewLayers.map((l) => l.id)),
        name: name.trim(),
        color: defaultLayerColor(viewLayers.length),
        visible: true,
        locked: false,
        blocks: [...blocks].sort(),
        parts: [...parts].sort(),
        ids,
      };
      viewLayers.push(layer);
      applyUserLayers();
      renderViewLayersUI();
      saveViewLayers();
      toast(`View layer "${layer.name}" created — ${describeUserLayer(layer)}.`);
    },
    onRename: (id, newName) => {
      const l = viewLayerById(id);
      if (!l || l.locked) return;
      if (!isValidLayerName(newName)) {
        toast(`Cannot rename a view layer: name must be non-empty and contain no "/".`);
        renderViewLayersUI();
        return;
      }
      if (!isLayerNameAvailable(viewLayers, newName, id)) {
        toast(`Cannot rename a view layer: "${newName.trim()}" already exists.`);
        renderViewLayersUI();
        return;
      }
      l.name = newName.trim();
      renderViewLayersUI();
      saveViewLayers();
    },
    onToggleVisible: (id, visible) => {
      const l = viewLayerById(id);
      if (!l) return;
      l.visible = visible;
      applyUserLayers();
      renderViewLayersUI();
      saveViewLayers();
    },
    onLock: (id, locked) => {
      const l = viewLayerById(id);
      if (!l) return;
      l.locked = locked;
      renderViewLayersUI();
      saveViewLayers();
    },
    onRecolour: (id, hex) => {
      const l = viewLayerById(id);
      if (!l) return;
      const c = parseLayerColor(hex);
      if (!c) {
        renderViewLayersUI();
        return;
      }
      l.color = c;
      applyUserLayers();
      renderViewLayersUI();
      saveViewLayers();
    },
    onMove: (id, dir) => {
      const i = viewLayers.findIndex((l) => l.id === id);
      const l = viewLayers[i];
      if (!l || l.locked) return;
      const j = i + dir;
      if (j < 0 || j >= viewLayers.length) return;
      const other = viewLayers[j];
      if (other.locked) {
        toast(`Cannot reorder a view layer: "${other.name}" is locked.`);
        return;
      }
      viewLayers[i] = other;
      viewLayers[j] = l;
      applyUserLayers();
      renderViewLayersUI();
      saveViewLayers();
    },
    onDelete: (id) => {
      const l = viewLayerById(id);
      if (!l || l.locked) return;
      viewLayers = viewLayers.filter((x) => x.id !== id);
      removeLayer(`${USER_LAYER_PREFIX}${id}`);
      applyUserLayers();
      renderViewLayersUI();
      saveViewLayers();
      toast(`View layer "${l.name}" deleted — the mesh is unchanged.`);
    },
    onPromote: (id) => {
      const l = viewLayerById(id);
      if (!l || l.locked || !model) return;
      const r = resolveUserLayer(model, l);
      const total = r.elements.length + r.conditions.length + r.geometries.length;
      if (total === 0) {
        toast(`Cannot promote "${l.name}": it resolves to no entities in the current mesh.`);
        return;
      }
      vscode.postMessage({
        type: "applyOp",
        op: "createSubModelPartFromSelection",
        parentPath: "",
        name: l.name,
        elements: r.elements,
        conditions: r.conditions,
        geometries: r.geometries,
      });
    },
  });
}

/**
 * Applies view layers to the scene without touching base `visible` (the
 * outline checkboxes keep their meaning). A base layer draws only when its
 * own checkbox is on AND no hidden view layer claims it: it is suppressed
 * when it belongs to at least one layer and every containing layer is hidden.
 * The topmost visible containing layer lends its colour; explicit picks draw
 * as one `user:<id>` overlay each, like the `sel:<i>` selection overlays.
 */
function applyUserLayers(): void {
  if (!prepared) return;
  for (const [id, layer] of layers) {
    if (id.startsWith(USER_LAYER_PREFIX)) continue;
    if (!id.startsWith("block:") && !id.startsWith("smp:")) continue;
    const owners = containingViewLayers(id);
    layer.userSuppressed = owners.length > 0 && owners.every((o) => !o.visible) || undefined;
    const donor = owners.find((o) => o.visible);
    const nextColor = donor ? donor.color : undefined;
    const hadColor = layer.userColor !== undefined;
    const hasColor = nextColor !== undefined;
    layer.userColor = nextColor;
    if (hadColor !== hasColor || (hasColor && nextColor && (layer.userColor?.join(",") !== nextColor.join(",")))) {
      // Colour override changed: re-style this layer's props from the winner.
      const c = nextColor ?? layer.color;
      eachProp(layer, (prop) => prop.setStyle({ color: c, edgeColor: [c[0] * 0.5, c[1] * 0.5, c[2] * 0.5] }));
    }
    applyLayerVisibility(layer);
  }
  // Explicit-id overlays, one per visible layer with picks.
  for (const l of viewLayers) removeLayer(`${USER_LAYER_PREFIX}${l.id}`);
  if (!model) {
    render();
    return;
  }
  for (const l of viewLayers) {
    if (!l.visible) continue;
    const cells = [
      ...selectionCellsFor("Elements", l.ids.Elements),
      ...selectionCellsFor("Conditions", l.ids.Conditions),
      ...selectionCellsFor("Geometries", l.ids.Geometries),
    ];
    if (cells.length === 0) continue;
    if (cells.length > SEL_DRAW_LIMIT) {
      toast(`View layer "${l.name}" holds ${cells.length} picks — overlay capped at ${SEL_DRAW_LIMIT}.`);
      continue;
    }
    addLayer(`${USER_LAYER_PREFIX}${l.id}`, cells, l.color, true, -1, undefined, 1, true);
  }
  render();
}

// --- In-preview comparison ---------------------------------------------------
// Two meshes in two panes of ONE split view (roadmap item 3): a read-only
// peer model drawn in exactly one pane, next to the editable primary mesh.
//
// The split view shares ONE model across panes by design, so the peer rides
// the existing layer machinery instead of forking it: its blocks and
// SubModelParts become ordinary layers with `compare:` ids, drawn only in the
// compare pane by `compareDraws` — a non-persisted rule on top of `visible`
// (like `suppressed`, and unlike `paneHidden`, so it never reaches the
// sidecar, whose `layerVisibility` only knows `block:`/`smp:`).
//
// Everything that acts on mesh data — edits, selection, Inspect, analyses,
// plots, exports — keeps acting on the PRIMARY mesh. The peer is a reference
// the outline can toggle/frame/opacity-tune; field overlays ARE peer-aware
// (the compare pane colours by the peer field of the same name, solid when it
// has none), but nothing ever writes the peer back. Its outline rows carry no
// `exportPath`, so no edit button can address them.
const COMPARE_LAYER_PREFIX = "compare:";

interface CompareState {
  peerFileName: string;
  /** Sidecar identity: peer path relative to the mesh folder, forward slashes. */
  peerRelPath: string;
  peerModel: MdpaModel;
  paneIndex: number;
  prepared: PreparedNodes;
  infos: FieldInfo[];
  elementById: Map<number, Cell>;
  conditionById: Map<number, Cell>;
  geometryById: Map<number, Cell>;
}
let compareState: CompareState | undefined;

function isCompareLayer(id: string): boolean {
  return id.startsWith(COMPARE_LAYER_PREFIX);
}

/** The compare pane index, when a compare is active and names a live pane. */
function comparePaneIndex(): number | undefined {
  const i = compareState?.paneIndex;
  return i !== undefined && i >= 0 && i < panes.length ? i : undefined;
}

function isComparePane(pane: Pane): boolean {
  const i = comparePaneIndex();
  return i !== undefined && panes[i] === pane;
}

/**
 * Peer layers draw ONLY in the compare pane; nothing else draws there (that
 * includes the primary base layers and every primary overlay — spheres,
 * beams, normals, mesh-size, selection, quality highlights). Other panes draw
 * everything but the peer layers. Non-persisted: `paneHidden` is untouched.
 */
function compareDraws(layer: Layer, paneIndex: number): boolean {
  const i = comparePaneIndex();
  if (i === undefined) return true;
  return isCompareLayer(layer.id) ? paneIndex === i : paneIndex !== i;
}

/** What a pane resolves mesh data against: the peer for the compare pane, the document otherwise. */
function scopeModel(pane: Pane): MdpaModel | undefined {
  return isComparePane(pane) && compareState ? compareState.peerModel : model;
}

function scopePrepared(pane: Pane): PreparedNodes | undefined {
  return isComparePane(pane) && compareState ? compareState.prepared : prepared;
}

function scopeInfos(pane: Pane): FieldInfo[] {
  return isComparePane(pane) && compareState ? compareState.infos : fieldInfos;
}

function scopeCellMaps(pane: Pane): { elementById: Map<number, Cell>; conditionById: Map<number, Cell>; geometryById: Map<number, Cell> } {
  if (isComparePane(pane) && compareState) return compareState;
  return { elementById, conditionById, geometryById };
}

/** Builds the peer's layers and returns the outline section for them (undefined when nothing was built). */
function buildCompareLayers(): OutlineNode | undefined {
  const st = compareState;
  if (!st) return undefined;
  const peer = st.peerModel;
  const palette = getThemePalette(currentTheme);
  let colorIdx = 0;
  const nextColorEntry = (): [RGB, number] => {
    const idx = colorIdx++;
    return [palette[idx % palette.length], idx];
  };
  const children: OutlineNode[] = [];
  // Same default as the primary mesh: volume blocks hide behind a surface
  // when the peer has one, so a solid peer opens on its skin, not its tets.
  const hasSurfaceBlock = peer.blocks.some((b) => !isVolumeBlock(b) && !b.name.startsWith("MMG_Interface"));
  for (const block of peer.blocks) {
    const [color, paletteIndex] = nextColorEntry();
    const id = `${COMPARE_LAYER_PREFIX}block:${block.kind}:${block.name}`;
    const visible = nextVisOverride?.get(id) ?? (!isVolumeBlock(block) || !hasSurfaceBlock);
    const cells: Cell[] = [];
    for (let i = 0; i < block.count; i++) {
      cells.push({
        cellType: block.vtkCellType,
        nodeIds: block.connectivity.subarray(i * block.stride, (i + 1) * block.stride),
        entityId: block.entityIds[i],
      });
    }
    const created = addLayer(id, cells, color, visible, paletteIndex, undefined, 1, false, st.prepared);
    children.push({
      label: block.name + (block.vtkCellType === undefined ? " (?)" : ""),
      count: block.count,
      kind: block.kind,
      layerId: created ? id : undefined,
      visible,
      color,
      opacity: 1,
    });
  }
  for (const p of peer.subModelParts) {
    children.push(
      buildPartLayer(p, st.elementById, st.conditionById, st.geometryById, nextColorEntry, {
        idPrefix: COMPARE_LAYER_PREFIX,
        plain: true,
        prep: st.prepared,
      })
    );
  }
  if (children.length === 0) return undefined;
  return { label: `Compare: ${st.peerFileName} (pane ${st.paneIndex + 1})`, section: true, children };
}

/** Peer id → Cell maps, the same shape buildScene builds for the document. */
function compareCellMaps(peer: MdpaModel): Pick<CompareState, "elementById" | "conditionById" | "geometryById"> {
  const elementById = new Map<number, Cell>();
  const conditionById = new Map<number, Cell>();
  const geometryById = new Map<number, Cell>();
  for (const block of peer.blocks) {
    const target = block.kind === "Elements" ? elementById : block.kind === "Conditions" ? conditionById : geometryById;
    for (let i = 0; i < block.count; i++) {
      target.set(block.entityIds[i], {
        cellType: block.vtkCellType,
        nodeIds: block.connectivity.subarray(i * block.stride, (i + 1) * block.stride),
        entityId: block.entityIds[i],
      });
    }
  }
  return { elementById, conditionById, geometryById };
}

/** Removes every peer layer and its outline section. View-only: no history, no dirty marker. */
function clearCompare(note?: string): void {
  if (!compareState) return;
  compareState = undefined;
  for (const [id, layer] of [...layers]) {
    if (!isCompareLayer(id)) continue;
    detachLayerFromPanes(layer);
    layers.delete(id);
  }
  outlineRoots = outlineRoots.filter((n) => !(n.section && n.label.startsWith("Compare: ")));
  renderOutlineFromState();
  // The compare pane shows the primary mesh again: every layer's per-pane
  // answer changed, so re-push the draw rule before rendering.
  for (const layer of layers.values()) applyLayerVisibility(layer);
  // A peer-only field choice cannot survive the peer: fall back to the
  // document's fields exactly as a frame change would.
  if (model) {
    eachPane((p) => {
      if (!fieldInfos.some((inf) => inf.key === p.field.selectedKey)) {
        p.field.selectedKey = fieldInfos[0]?.key ?? "";
        resetFieldStateForSelection(p);
      }
      if (!fieldInfos.some((inf) => inf.key === p.field.deformKey && isDeformable(inf))) {
        p.field.deformKey = fieldInfos.find((inf) => inf.isVector)?.key ?? "";
      }
    });
    if (fieldVisible) applyFieldModeAll();
  }
  scheduleViewSave();
  render();
  if (note) toast(note);
}

/** Installs a peer model received from the host into one split pane. */
function installCompare(msg: {
  paneIndex?: unknown;
  model?: unknown;
  fileName?: unknown;
  peer?: unknown;
  warnings?: unknown;
}): void {
  if (!model) return;
  const i = msg.paneIndex;
  if (typeof i !== "number" || !Number.isInteger(i) || i < 0 || i >= panes.length) {
    toast("Compare needs a live split pane — open a split layout first.");
    return;
  }
  if (panes.length < 2) {
    toast("Compare needs a split layout first: View ▸ Layout, then compare in the focused pane.");
    return;
  }
  const peer = msg.model as MdpaModel | undefined;
  if (!peer || !Array.isArray(peer.blocks) || peer.blocks.length === 0) {
    toast("The comparison file has no mesh blocks to show.");
    return;
  }
  // Replacing: the old peer's layers go first, silently — the toast below
  // names the new one, and each install ends in exactly one save.
  if (compareState) clearCompare();
  const fileName = typeof msg.fileName === "string" && msg.fileName ? msg.fileName : "comparison mesh";
  const peerRelPath = typeof msg.peer === "string" ? msg.peer : "";
  let prep: PreparedNodes;
  let infos: FieldInfo[];
  let maps: Pick<CompareState, "elementById" | "conditionById" | "geometryById">;
  try {
    prep = prepareNodes(peer);
    infos = (Array.isArray(peer.fields) ? peer.fields : []).map(buildFieldInfo);
    maps = compareCellMaps(peer);
  } catch {
    toast("The comparison file could not be prepared for display.");
    return;
  }
  compareState = {
    peerFileName: fileName,
    peerRelPath,
    peerModel: peer,
    paneIndex: i,
    prepared: prep,
    infos,
    ...maps,
  };
  let section: OutlineNode | undefined;
  try {
    section = buildCompareLayers();
  } catch {
    section = undefined;
  }
  if (!section) {
    // Nothing drawable: leave no partial layers and no state behind.
    clearCompare();
    toast("The comparison file built no drawable layers.");
    return;
  }
  outlineRoots.push(section);
  renderOutlineFromState();
  // The draw rule changed for every existing layer (primary hides in the
  // compare pane, peer shows only there) — re-push it before rendering.
  for (const layer of layers.values()) applyLayerVisibility(layer);
  // The compare pane follows the peer's own fields: keep the shared variable
  // when the peer has it, otherwise fall back to the peer's first field
  // rather than colouring peer geometry with primary data (or nothing).
  resolveCompareFieldState();
  const pane = panes[i];
  if (fieldVisible) applyFieldMode(pane);
  if (pane.clip.active) {
    updateClipPlane(pane);
    applyClipToPane(pane);
    buildCutCap(pane);
  }
  // Frame the peer in its own pane — the primary camera is left alone.
  const b = peer.bounds;
  if (b) pane.view.resetCamera([b.min[0], b.max[0], b.min[1], b.max[1], b.min[2], b.max[2]]);
  render();
  const warnings = Array.isArray(msg.warnings) ? msg.warnings.filter((w): w is string => typeof w === "string" && w.length > 0) : [];
  toast(
    `Comparing with ${fileName} in pane ${i + 1} — read-only; edits, selection and analyses stay on the primary mesh.` +
      (warnings.length > 0 ? ` (${warnings.length} read warning${warnings.length === 1 ? "" : "s"}: ${warnings[0]})` : "")
  );
  scheduleViewSave();
}

/** Re-resolves the compare pane's field against the peer's own fields. */
function resolveCompareFieldState(): void {
  const st = compareState;
  const pane = st ? panes[st.paneIndex] : undefined;
  if (!st || !pane) return;
  const fs = pane.field;
  if (!st.infos.some((inf) => inf.key === fs.selectedKey)) {
    fs.selectedKey = st.infos[0]?.key ?? "";
    const info = st.infos.find((inf) => inf.key === fs.selectedKey);
    if (info) {
      if (!info.isVector) fs.modes.delete("quiver");
      if (info.isVector) fs.modes.delete("iso");
      if (typeof fs.component === "number" && fs.component >= info.field.components) fs.component = "mag";
    }
    if (fs.modes.size === 0) fs.modes.add("contour");
  }
  if (fs.deformKey && !st.infos.some((inf) => inf.key === fs.deformKey && isDeformable(inf))) {
    fs.deformKey = st.infos.find((inf) => inf.isVector)?.key ?? "";
  }
}

/** The Advanced-menu / palette entry: clear when the focused pane compares, else ask the host for a peer file. */
function toggleCompare(): void {
  if (!model) return;
  const i = focusedPaneIndex();
  if (compareState && compareState.paneIndex === i) {
    const name = compareState.peerFileName;
    clearCompare(`Compare closed — ${name} removed from pane ${i + 1}.`);
    return;
  }
  if (panes.length < 2) {
    toast("Compare needs a split layout first: View ▸ Layout, then compare in the focused pane.");
    return;
  }
  vscode.postMessage({ type: "comparePick", paneIndex: i });
}

// --- Linked previews: report and apply ---------------------------------------

function linkPayloadOf(kind: LinkKind): unknown {
  if (panes.length === 0) return undefined;
  const pane = focusedPane();
  switch (kind) {
    case "camera": return captureCameraOf(pane.view);
    case "field": return fieldPayload(pane.field);
    case "range": return rangePayload(pane.field);
    case "clip": return clonePaneClipState(pane.clip);
    default: return undefined;
  }
}

/** Debounced: tells the host what changed in the focused pane so linked previews can follow. */
function scheduleLinkSync(): void {
  if (!linkState.linked || linkSyncTimer !== undefined || !model) return;
  linkSyncTimer = window.setTimeout(flushLinkSync, 80);
}

function flushLinkSync(): void {
  linkSyncTimer = undefined;
  if (!linkState.linked || !model || panes.length === 0) return;
  for (const kind of ["camera", "field", "range", "clip"] as const) {
    if (!linkState.settings[kind]) continue;
    const payload = linkPayloadOf(kind);
    const json = JSON.stringify(payload);
    if (json === lastLinkJson[kind]) continue;
    lastLinkJson[kind] = json;
    vscode.postMessage({ type: "linkEvent", kind, payload });
  }
}

/** The physical time on screen, or null when this series' steps are plain step numbers. */
function currentPhysicalTime(): number | null {
  if (currentStepKind !== "time" || currentStepLabel === undefined) return null;
  const t = Number(currentStepLabel);
  return Number.isFinite(t) ? t : null;
}

function emitLinkTime(): void {
  if (!linkState.linked || !linkState.settings.time) return;
  vscode.postMessage({ type: "linkEvent", kind: "time", payload: { time: currentPhysicalTime() } });
}

function addLinkNote(message: string): void {
  const notes = linkState.notes.filter((n) => n !== message);
  notes.push(message);
  linkState = { ...linkState, notes: notes.slice(-5) };
  if (linkPanelVisible) renderLinkUI();
}

/** Applies one linked change from another preview; never echoes it back. */
function applyLink(kind: LinkKind, payload: unknown, from: string): void {
  if (!model || panes.length === 0 || !linkState.linked || !linkState.settings[kind]) return;
  // The scope only changes the application side: "all" drives every pane of
  // the split layout, "focused" the pane the pointer last touched. Reporting
  // always reads the focused pane, so nothing is sent differently.
  const targets = linkState.settings.paneScope === "all" ? [...panes] : [focusedPane()];
  if (kind === "time") {
    const index = (payload as { index?: unknown } | undefined)?.index;
    if (typeof index !== "number" || !Number.isInteger(index) || index < 0 || index === currentFrameIndex) return;
    linkFramePending = index;
    vscode.postMessage({ type: "vtkRequestFrame", frameIndex: index });
    return;
  }
  if (kind === "camera") {
    const cam = validateCameraPayload(payload);
    if (!cam) return;
    for (const pane of targets) setCameraOf(pane.view, cam);
    lastLinkJson.camera = JSON.stringify(linkPayloadOf(kind));
    render();
    if (showNodeIds) requestLabelUpdate();
    return;
  }
  if (kind === "clip") {
    const clip = validateClipPayload(payload);
    if (!clip) return;
    for (const pane of targets) {
      pane.clip = clonePaneClipState(clip);
      updateClipPlane(pane);
      applyClipToPane(pane);
      buildCutCap(pane);
    }
    syncClipUI();
    lastLinkJson.clip = JSON.stringify(linkPayloadOf(kind));
    render();
    return;
  }
  const seenNotes = new Set<string>();
  for (const pane of targets) {
    // Each pane resolves against the mesh it draws, so a linked field follows
    // into the compare pane by name exactly as it does across linked tabs —
    // and a peer that lacks the field keeps its own, with the same note.
    const infos = scopeInfos(pane);
    const result = kind === "field"
      ? applyFieldPayload(pane.field, payload, {
          hasKey: (k) => infos.some((i) => i.key === k),
          isVector: (k) => !!infos.find((i) => i.key === k)?.isVector,
          components: (k) => infos.find((i) => i.key === k)?.field.components ?? 1,
        })
      : applyRangePayload(pane.field, payload, COLORMAPS.map((c) => c.name));
    pane.field = result.state;
    for (const n of result.notes) {
      if (!seenNotes.has(n)) {
        seenNotes.add(n);
        addLinkNote(`From ${from}: ${n}`);
      }
    }
    if (fieldVisible) applyFieldMode(pane);
  }
  if (fieldVisible) renderFieldPanelUI();
  lastLinkJson[kind] = JSON.stringify(linkPayloadOf(kind));
  render();
}

function renderLinkUI(): void {
  renderLinkPanel(linkPanelEl, linkState, {
    onClose: () => hideLinkPanel(),
    onPick: () => vscode.postMessage({ type: "linkPick" }),
    onUnlink: () => {
      pendingLinkIdentity = undefined;
      vscode.postMessage({ type: "linkUnlink" });
    },
    onSettings: (settings) => vscode.postMessage({ type: "linkSettings", settings }),
  });
}

// --- Optimization progress -------------------------------------------------
// Reads nothing itself: the host finds the optimization case this preview
// belongs to and posts `optimizationProgress` (see src/optimizationProgressHost.ts),
// again whenever a run's progress refreshes while the panel follows it.
let optimizationVisible = false;
let optimizationState: OptimizationPanelState = emptyOptimizationPanelState();

function toggleOptimizationPanel(): void {
  if (optimizationVisible) hideOptimizationPanel();
  else showOptimizationPanel();
}

function showOptimizationPanel(): void {
  closeLeftDockExcept("optimizationProgress");
  optimizationPanelEl.style.display = "";
  optimizationVisible = true;
  scheduleViewSave();
  document.querySelector('[data-action="optimizationProgress"]')?.classList.add("active");
  renderOptimization();
  vscode.postMessage({ type: "optimizationProgressRequest" });
}

/** Off screen only — the host keeps following until the explicit close. */
function dismissOptimizationPanel(): void {
  optimizationPanelEl.style.display = "none";
  optimizationVisible = false;
  scheduleViewSave();
  document.querySelector('[data-action="optimizationProgress"]')?.classList.remove("active");
}

function hideOptimizationPanel(): void {
  dismissOptimizationPanel();
  vscode.postMessage({ type: "optimizationProgressStop" });
}

function renderOptimization(): void {
  renderOptimizationPanel(optimizationPanelEl, optimizationState, {
    onClose: hideOptimizationPanel,
    onRefresh: () => vscode.postMessage({ type: "optimizationProgressRequest" }),
    onPlot: () => vscode.postMessage({ type: "optimizationPlot" }),
    onDesignFields: () => vscode.postMessage({ type: "optimizationDesignFields" }),
    onExport: () => postAnalysisCsv(optimizationSummaryToCsv(optimizationState), "optimization-summary"),
    onExportCad: () => vscode.postMessage({ type: "optimizationExportCad" }),
  });
}

function applyOptimizationProgress(msg: Record<string, unknown>): void {
  optimizationState = {
    received: true,
    available: msg.available === true,
    caseName: typeof msg.caseName === "string" ? msg.caseName : undefined,
    reason: typeof msg.reason === "string" ? msg.reason : undefined,
    formulation: typeof msg.formulation === "string" ? msg.formulation : undefined,
    designFields: msg.designFields === true,
    summary: msg.summary as OptimizationPanelState["summary"],
    columns: Array.isArray(msg.columns) ? (msg.columns as string[]) : [],
    rows: Array.isArray(msg.rows) ? (msg.rows as OptimizationPanelState["rows"]) : [],
    totalRows: typeof msg.totalRows === "number" ? msg.totalRows : 0,
    warnings: Array.isArray(msg.warnings) ? (msg.warnings as string[]) : [],
  };
  if (optimizationVisible) renderOptimization();
}

// --- Virtual wind tunnel wizard -------------------------------------------
// Nothing is computed here: the host plans and builds through the same
// functions MCP `wind_tunnel_plan` / `wind_tunnel_generate` call (see
// src/windTunnelHost.ts); the form and its validation are in
// src/problemtype/windTunnel/form.ts. A newer plan supersedes an older one by
// its sequence tag, and the build keeps running if the panel is only dismissed.
let windTunnelVisible = false;
let windTunnelSeq = 0;
let windTunnelPlanTimer: ReturnType<typeof setTimeout> | undefined;
let windTunnelBuildSeq = 0;
let windTunnelState: WindTunnelPanelState = { form: defaultWindTunnelForm(), step: 0, planning: false, building: false };

function toggleWindTunnelPanel(): void {
  if (windTunnelVisible) hideWindTunnelPanel();
  else showWindTunnelPanel();
}

function showWindTunnelPanel(): void {
  closeLeftDockExcept("windTunnel");
  windTunnelPanelEl.style.display = "";
  windTunnelVisible = true;
  document.querySelector('[data-action="windTunnel"]')?.classList.add("active");
  renderWindTunnel();
  vscode.postMessage({ type: "windTunnelHello" });
  if (windTunnelState.form.bodyPath) scheduleWindTunnelPlan(0);
}

/** Off screen only: the form, the plan and a running build stay. */
function dismissWindTunnelPanel(): void {
  windTunnelPanelEl.style.display = "none";
  windTunnelVisible = false;
  document.querySelector('[data-action="windTunnel"]')?.classList.remove("active");
}

function hideWindTunnelPanel(): void {
  dismissWindTunnelPanel();
  if (windTunnelPlanTimer) clearTimeout(windTunnelPlanTimer);
}

function scheduleWindTunnelPlan(delay = 600): void {
  if (windTunnelPlanTimer) clearTimeout(windTunnelPlanTimer);
  windTunnelPlanTimer = setTimeout(requestWindTunnelPlan, delay);
}

function requestWindTunnelPlan(): void {
  const built = planRequestOf(windTunnelState.form);
  if (!built.ok) {
    // An incomplete form is not an error yet: the plan waits for a body and a speed.
    windTunnelState = { ...windTunnelState, planning: false, plan: undefined, planError: built.field === "bodyPath" ? undefined : built.error };
    if (windTunnelVisible) renderWindTunnel();
    return;
  }
  windTunnelSeq += 1;
  windTunnelState = { ...windTunnelState, planning: true, planError: undefined };
  vscode.postMessage({ type: "windTunnelPlan", seq: windTunnelSeq, request: built.value });
  if (windTunnelVisible) renderWindTunnel();
}

function generateWindTunnel(): void {
  const built = buildWindTunnelRequest(windTunnelState.form);
  if (!built.ok) {
    windTunnelState = { ...windTunnelState, resultError: built.error, result: undefined };
    renderWindTunnel();
    return;
  }
  windTunnelBuildSeq += 1;
  windTunnelState = { ...windTunnelState, building: true, resultError: undefined, result: undefined, progress: { done: 0, total: 1, label: t("Starting…") } };
  renderWindTunnel();
  vscode.postMessage({ type: "windTunnelRun", seq: windTunnelBuildSeq, request: built.value });
}

function renderWindTunnel(): void {
  renderWindTunnelPanel(windTunnelPanelEl, windTunnelState, {
    onClose: hideWindTunnelPanel,
    onStep: (index) => {
      windTunnelState = { ...windTunnelState, step: Math.max(0, Math.min(WIZARD_STEPS.length - 1, index)) };
      renderWindTunnel();
      if (windTunnelState.form.bodyPath) scheduleWindTunnelPlan(windTunnelState.plan ? 600 : 0);
    },
    onChange: () => scheduleWindTunnelPlan(),
    onPickBody: (index?: number) => vscode.postMessage({ type: "windTunnelPickBody", ...(index === undefined ? {} : { index }) }),
    onPickFolder: () => vscode.postMessage({ type: "windTunnelPickFolder", folder: windTunnelState.form.outputFolder || undefined }),
    onGenerate: generateWindTunnel,
    onCancel: () => vscode.postMessage({ type: "windTunnelCancel" }),
    onOpen: (meshPath) => vscode.postMessage({ type: "windTunnelOpen", path: meshPath }),
  });
}

function applyWindTunnelMessage(msg: Record<string, unknown>): void {
  const form = windTunnelState.form;
  switch (msg.type) {
    case "windTunnelState":
      // Offer the previewed surface and a folder beside it, but never over what the user typed.
      if (!form.bodyPath && typeof msg.bodyPath === "string") form.bodyPath = msg.bodyPath;
      if (!form.outputFolder && typeof msg.folder === "string") form.outputFolder = msg.folder;
      if (form.stem === "tunnel" && typeof msg.stem === "string" && msg.stem) form.stem = msg.stem;
      if (msg.building === true && !windTunnelState.building) windTunnelState = { ...windTunnelState, building: true };
      if (windTunnelVisible) renderWindTunnel();
      if (form.bodyPath) scheduleWindTunnelPlan(0);
      break;
    case "windTunnelBody":
      if (typeof msg.path === "string") {
        if (typeof msg.index === "number" && form.extraBodies[msg.index]) form.extraBodies[msg.index].bodyPath = msg.path;
        else form.bodyPath = msg.path;
        windTunnelState = { ...windTunnelState, plan: undefined };
        renderWindTunnel();
        scheduleWindTunnelPlan(0);
      }
      break;
    case "windTunnelFolder":
      if (typeof msg.path === "string") {
        form.outputFolder = msg.path;
        renderWindTunnel();
      }
      break;
    case "windTunnelPlanResult":
      if (msg.seq !== windTunnelSeq) return; // superseded
      windTunnelState = {
        ...windTunnelState,
        planning: false,
        plan: msg.plan ? (msg.plan as WindTunnelPlanView) : undefined,
        planError: typeof msg.message === "string" ? msg.message : undefined,
      };
      if (windTunnelVisible) renderWindTunnel();
      break;
    case "windTunnelProgress":
      if (msg.seq !== windTunnelBuildSeq) return;
      windTunnelState = {
        ...windTunnelState,
        progress: { done: Number(msg.done) || 0, total: Number(msg.total) || 1, label: typeof msg.label === "string" ? msg.label : "" },
      };
      if (windTunnelVisible) renderWindTunnel();
      break;
    case "windTunnelResult":
      if (msg.seq !== windTunnelBuildSeq) return;
      windTunnelState = {
        ...windTunnelState,
        building: false,
        progress: undefined,
        result: msg.result ? (msg.result as WindTunnelResultView) : undefined,
        resultError: msg.cancelled ? "Cancelled." : typeof msg.message === "string" ? `${msg.message}${/already exist/.test(msg.message) ? " Tick Overwrite to replace them." : ""}` : undefined,
      };
      if (windTunnelVisible) renderWindTunnel();
      break;
  }
}

function toggleLinkPanel(): void {
  if (linkPanelVisible) hideLinkPanel();
  else showLinkPanel();
}

function showLinkPanel(): void {
  closeLeftDockExcept("linkPreviews");
  linkPanelEl.style.display = "";
  linkPanelVisible = true;
  scheduleViewSave();
  document.querySelector('[data-action="linkPreviews"]')?.classList.add("active");
  vscode.postMessage({ type: "linkStateRequest" });
  renderLinkUI();
}

function dismissLinkPanel(): void {
  linkPanelEl.style.display = "none";
  linkPanelVisible = false;
  scheduleViewSave();
  document.querySelector('[data-action="linkPreviews"]')?.classList.remove("active");
}

function hideLinkPanel(): void {
  dismissLinkPanel();
}

/** The host reported who this preview is linked with and which settings are shared. */
function onLinkState(msg: Record<string, unknown>): void {
  const wasLinked = linkState.linked;
  const peers = Array.isArray(msg.peers)
    ? (msg.peers as { name?: unknown; path?: unknown }[])
        .filter((p) => typeof p?.name === "string" && typeof p?.path === "string")
        .map((p) => ({ name: p.name as string, path: p.path as string }))
    : [];
  linkState = {
    linked: msg.linked === true && peers.length > 0,
    peers,
    settings: validateLinkSettings(msg.settings),
    candidates: typeof msg.candidates === "number" ? msg.candidates : 0,
    notes: linkState.linked || msg.linked === true ? linkState.notes : [],
  };
  if (linkState.linked) pendingLinkIdentity = undefined;
  if (linkState.linked && !wasLinked) {
    if (msg.initiator === true) {
      // This preview asked for the link: report its view once so the others adopt it.
      for (const k of Object.keys(lastLinkJson)) delete lastLinkJson[k as LinkKind];
      scheduleLinkSync();
      emitLinkTime();
    } else {
      // The other one asked: take what is on screen as already shared, and wait to be told.
      for (const k of ["camera", "field", "range", "clip"] as const) lastLinkJson[k] = JSON.stringify(linkPayloadOf(k));
    }
  }
  if (typeof msg.note === "string") addLinkNote(msg.note);
  if (linkPanelVisible) renderLinkUI();
  scheduleViewSave();
}

// --- Reopenable view state: panel open-state ----------------------------------
// One reader and one opener per persisted panel id, so capture and restore
// cannot disagree about what "open" means. Inspect, Probe and Plot-over-time
// are deliberately absent (see viewState.ts): they need a picked entity.

/** Whether the panel is currently open (normals: whether its overlay draws). */
function panelOpen(id: PanelId): boolean {
  switch (id) {
    case "quality": return qualityVisible;
    case "meshSize": return meshSizeVisible;
    case "spheres": return sphereVisible;
    case "beams": return beamVisible;
    case "shells": return shellVisible;
    case "axes": return axesVisible;
    case "normals": return normalsVisible;
    case "integrals": return integralVisible;
    case "flow": return flowVisible;
    case "streamlines": return streamlineVisible;
    case "dataTable": return dataTableVisible;
    case "selection": return selectionVisible;
    case "properties": return propertiesVisible;
    case "lighting": return lightingVisible;
    case "bookmarks": return bookmarksVisible;
    case "record": return recordVisible;
    case "link": return linkPanelVisible;
    case "optimization": return optimizationVisible;
  }
}

/**
 * Re-opens a persisted panel through its show function, so it recomputes
 * against the mesh that opened rather than trusting saved numbers. Called
 * with a built scene and `restoringView` set, so no save is echoed.
 */
function openPanel(id: PanelId): void {
  if (!model) return;
  switch (id) {
    case "quality": if (!qualityVisible) showQualityPanel(); break;
    case "meshSize": if (!meshSizeVisible) showMeshSizePanel(); break;
    case "spheres": if (!sphereVisible) showSpherePanel(); break;
    case "beams": if (!beamVisible) showBeamPanel(); break;
    case "shells": if (!shellVisible) showShellPanel(); break;
    case "axes": if (!axesVisible) showAxesPanel(); break;
    case "normals": if (!normalsVisible) toggleNormals(); break;
    case "integrals": if (!integralVisible) showIntegralPanel(); break;
    case "flow": if (!flowVisible) showFlowPanel(); break;
    case "streamlines": if (!streamlineVisible) showStreamlinePanel(); break;
    case "dataTable": if (!dataTableVisible) showDataTablePanel(); break;
    case "selection": if (!selectionVisible) showSelectionPanel(); break;
    case "properties": if (!propertiesVisible) showPropertiesPanel(); break;
    case "lighting": if (!lightingVisible) showLightingPanel(); break;
    case "bookmarks": if (!bookmarksVisible) showBookmarksPanel(); break;
    case "record": if (!recordVisible) showRecordPanel(); break;
    case "link": if (!linkPanelVisible) showLinkPanel(); break;
    case "optimization": if (!optimizationVisible) showOptimizationPanel(); break;
  }
}

// --- Reopenable view state (capture / save / restore) ----------------------
// View-only, like the user layers it shares a sidecar with: nothing here posts
// `applyOp`, enters the history or marks the document dirty (see
// src/parser/viewState.ts and the "refresh by definition" rule).

/** The live view as a `ViewState`: layout, per-pane field/clip/camera, bookmarks, layer toggles. */
function captureViewState(): ViewState {
  const v = emptyViewState();
  v.bookmarks = bookmarks.map((b) => ({ name: b.name, state: b.state }));
  v.paneLayout = paneLayout;
  if (sharedCamera) v.sharedCamera = true;
  if (curvedLevel > 0) v.curvedLevel = curvedLevel;
  if (ribbon) {
    const rs = ribbon.getState();
    if (rs.tab !== DEFAULT_RIBBON_TAB) v.ribbonTab = rs.tab;
    if (rs.compact) v.ribbonCompact = true;
    if (rs.hidden) v.ribbonHidden = true;
  }
  if (showNodeIds && labelTarget !== "node") v.labels = { target: labelTarget, source: labelSource };
  if (mirrorState) v.mirror = { axis: mirrorState.axis, at: mirrorState.at };
  if (revolveState) v.revolve = { ...revolveState };
  if (sectorState) v.sector = { ...sectorState };
  if (explodeState) v.explode = { ...explodeState };
  if (timeExtrudeState) v.timeExtrude = { ...timeExtrudeState };
  if (modeState.on && modeState.vector) v.mode = { vector: modeState.vector, frames: modeState.frames, phase: modeState.phase };
  v.panes = panes.map((p, i) => ({
    field: fieldToSaved(p.field),
    clip: clonePaneClipState(p.clip),
    camera: captureCameraOf(p.view),
    // The compare peer of THIS pane, or nothing: an empty identity is never
    // written, so a cleared compare drops the key on the next save.
    ...(compareState && compareState.paneIndex === i && compareState.peerRelPath
      ? { comparePeer: compareState.peerRelPath }
      : {}),
  }));
  if (fieldVisible) v.fieldPanel = true;
  // Open analysis/overlay panels, in a stable order. Every show/hide function
  // above schedules a view save when it flips one of these flags, so the
  // debounced flush posts `{view}` exactly as a camera move does.
  for (const id of PANEL_IDS) if (panelOpen(id)) v.panels.push(id);
  for (const [id, l] of layers) {
    // Base layers only: overlays (field, selection, analysis) are rebuilt from their own state.
    if (!id.startsWith("block:") && !id.startsWith("smp:")) continue;
    v.layerVisibility[id] = l.visible;
    v.layerOpacity[id] = l.opacity;
    // Only a real scope is saved, and only the panes that exist: a stale index
    // from a bigger layout means nothing to the next open.
    const hidden = l.paneHidden?.filter((i) => i < panes.length);
    if (hidden && hidden.length > 0) v.layerPaneHidden[id] = hidden;
  }
  // Compared-run identity: the live link, or the one a restored view remembers until its peers open.
  if (linkState.linked) v.link = { peers: linkState.peers.map((p) => p.path), settings: { ...linkState.settings } };
  else if (pendingLinkIdentity) v.link = pendingLinkIdentity;
  // The live array is shared; `serializeViewState` copies it, so no aliasing
  // reaches the sidecar or the JSON baseline.
  v.selections = selectionSets;
  if (combineState.combinations.length > 0) v.combinations = combineState.combinations;
  if (combineState.envelopes.length > 0) v.envelopes = combineState.envelopes;
  if (volumeState.mode !== "off") {
    v.volume = {
      scalar: volumeState.scalar || undefined,
      mode: volumeState.mode,
      colormap: volumeState.colormap || undefined,
      opacity: volumeState.opacity.map((p) => ({ ...p })),
      slice: [...volumeState.slice],
      sliceOn: [...volumeState.sliceOn],
      isoValues: [...volumeState.isoValues],
    };
  }
  return v;
}

function viewStateJson(): string {
  return JSON.stringify(serializeViewState(captureViewState()));
}

/** Debounced: posts the view once it has been idle and actually differs from the last one written. */
function scheduleViewSave(): void {
  if (!viewSidecarLoaded || restoringView || viewSaveTimer !== undefined || !model) return;
  viewSaveTimer = window.setTimeout(flushViewSave, 400);
}

function flushViewSave(): void {
  viewSaveTimer = undefined;
  if (!model || restoringView || panes.length === 0) return;
  const view = serializeViewState(captureViewState());
  const json = JSON.stringify(view);
  if (json === lastViewJson) return;
  lastViewJson = json;
  // `view` only: the host keeps the layers and outline already on disk.
  vscode.postMessage({ type: "viewLayersSave", view });
}

/** Takes the current view as "already saved". Skipped while a user change is still waiting to post. */
function rebaselineView(): void {
  if (viewSaveTimer !== undefined || panes.length === 0) return;
  lastViewJson = viewStateJson();
}

/**
 * Applies the saved view once, against a built scene. Order matters: the
 * layout first (it re-seeds every pane from the focused one), then each pane's
 * field and clip state, then cameras, then layer toggles. Vanished fields and
 * layers are pruned and reported, never applied to a mesh they were not saved
 * against.
 */
function applyPendingView(): void {
  const saved = pendingView;
  if (!saved || !model || layers.size === 0 || panes.length === 0) return;
  pendingView = undefined;
  restoringView = true;
  try {
    const { view, dropped } = pruneViewState(saved, {
      fieldKeys: new Set(fieldInfos.map((i) => i.key)),
      layerIds: new Set(layers.keys()),
    });
    if (view.bookmarks.length > 0) bookmarks = view.bookmarks.map((b) => ({ name: b.name, state: b.state }));
    if (view.paneLayout && view.paneLayout !== paneLayout) setPaneLayout(view.paneLayout);
    sharedCamera = view.sharedCamera === true;
    if (view.curvedLevel !== undefined && view.curvedLevel !== curvedLevel) setCurvedLevel(view.curvedLevel);
    {
      const rs: Partial<RibbonState> = {
        tab: sanitizeRibbonTab(view.ribbonTab),
        compact: view.ribbonCompact === true,
        hidden: view.ribbonHidden === true,
      };
      if (ribbon) ribbon.setState(rs);
      else pendingRibbonState = rs;
    }
    if (view.mirror) setMirror({ axis: view.mirror.axis, at: view.mirror.at });
    if (view.revolve) setRevolve({ ...view.revolve });
    if (view.sector) setSector({ ...view.sector });
    if (view.explode) setExplode({ ...view.explode });
    if (view.timeExtrude) {
      timeExtrudeState = { ...view.timeExtrude };
      mirrorState = undefined;
      revolveState = undefined;
      sectorState = undefined;
      explodeState = undefined;
      requestTimeExtrude();
    }
    if (view.mode) {
      modeState = { ...modeState, vector: view.mode.vector, frames: view.mode.frames, phase: view.mode.phase };
      setModeOn(true);
    } else if (modeState.on) {
      setModeOn(false);
    }
    if (view.labels) setLabelMode(view.labels.target, view.labels.source);

    view.panes.forEach((sp, i) => {
      const pane = panes[i];
      if (!pane) return;
      const field = savedToField(sp.field);
      if (!COLORMAPS.some((c) => c.name === field.colormap)) field.colormap = DEFAULT_COLORMAP;
      if (!fieldInfos.some((inf) => inf.key === field.selectedKey)) field.selectedKey = fieldInfos[0]?.key ?? "";
      const info = fieldInfos.find((inf) => inf.key === field.selectedKey);
      if (info) {
        // A saved combination the selected variable cannot drive (quiver needs a vector, iso a scalar).
        if (!info.isVector) field.modes.delete("quiver");
        if (info.isVector) field.modes.delete("iso");
        if (typeof field.component === "number" && field.component >= info.field.components) field.component = "mag";
      }
      if (field.modes.size === 0) field.modes.add("contour");
      pane.field = field;
      pane.clip = clonePaneClipState(sp.clip);
      updateClipPlane(pane);
      applyClipToPane(pane);
      buildCutCap(pane);
      if (sp.camera) setCameraOf(pane.view, sp.camera);
    });

    // Field overlays are drawn only while the Field panel is open.
    if (view.fieldPanel && !fieldVisible) showFieldPanel();
    else if (fieldVisible) {
      renderFieldPanelUI();
      applyFieldModeAll();
    }

    // Analysis/overlay panels re-open through their show functions. Order
    // matters only for the left dock, which shows one panel at a time: the
    // last one opened stays visible, exactly as manual use resolves it.
    for (const id of view.panels) openPanel(id);

    for (const [id, visible] of Object.entries(view.layerVisibility)) {
      if (layers.get(id)?.visible !== visible) setLayerVisible(id, visible);
    }
    for (const [id, opacity] of Object.entries(view.layerOpacity)) {
      if (layers.get(id)?.opacity !== opacity) setLayerOpacity(id, opacity);
    }
    // Named selection sets: installed before the layer toggles are drawn, then
    // re-resolved exactly as a new frame or edit would re-resolve them (the
    // one refresh path — see selectionCore.ts's "refresh by definition").
    if (view.selections.length > 0) {
      selectionSets = view.selections;
      if (selectionActiveIndex >= selectionSets.length) selectionActiveIndex = 0;
      refreshAndApplySelection();
      if (selectionVisible) renderSelectionUI();
    }
    // The compared runs: the host re-links now if they are open, or when they open.
    if (view.link) {
      pendingLinkIdentity = view.link;
      vscode.postMessage({ type: "linkRestore", saved: view.link });
    }
    // In-preview comparison peers: the host re-loads each into its pane now;
    // the install arrives async as `compareModel`, and a peer that no longer
    // resolves arrives as a `compareNote` instead — either way the pane stays
    // usable while it waits.
    view.panes.forEach((sp, i) => {
      if (sp.comparePeer && i < panes.length) {
        vscode.postMessage({ type: "compareRestore", peer: sp.comparePeer, paneIndex: i });
      }
    });
    // After the layout above, so the panes the scopes name exist.
    for (const [id, hidden] of Object.entries(view.layerPaneHidden)) {
      for (const i of hidden) if (i < panes.length) setLayerPaneVisible(id, i, false);
    }
    renderOutlineFromState();
    syncClipUI();
    syncPaneChrome();
    if (bookmarksVisible) renderBookmarksUI();
    if (showNodeIds) requestLabelUpdate();
    if (view.combinations || view.envelopes) {
      combineState = {
        ...combineState,
        combinations: (view.combinations ?? []).map((c) => ({ ...c, terms: c.terms.map((t) => ({ ...t })) })),
        envelopes: (view.envelopes ?? []).map((e) => ({ ...e, sources: e.sources.map((s) => ({ ...s })) })),
        activeIndex: 0,
      };
      if (combineVisible) renderCombine();
    }
    if (view.volume?.mode && view.volume.mode !== "off") {
      if (view.volume.scalar) volumeState.scalar = view.volume.scalar;
      if (view.volume.colormap) volumeState.colormap = view.volume.colormap;
      if (view.volume.opacity && view.volume.opacity.length >= 2) volumeState.opacity = view.volume.opacity.map((p) => ({ ...p }));
      if (view.volume.slice) volumeState.slice = [...view.volume.slice];
      if (view.volume.sliceOn) volumeState.sliceOn = [...view.volume.sliceOn];
      if (view.volume.isoValues) volumeState.isoValues = [...view.volume.isoValues];
      setVolumeMode(view.volume.mode);
      if (volumeVisible) renderVolumeUI();
    }
    render();
    if (dropped.length > 0) toast(`View state: ${dropped.join(" ")}`);
  } finally {
    restoringView = false;
  }
  lastViewJson = viewStateJson();
}

/**
 * Applies a view template to the open result (roadmap item 65). The template
 * is validated and pruned like a saved view (a field or layer the target lacks
 * is dropped and reported), then goes through the same path as the sidecar
 * restore. The target's own bookmarks are kept. Nothing here touches the
 * operation history or the document's dirty state.
 */
function applyTemplateFromHost(raw: unknown): void {
  if (!model) return;
  const parsed = parseViewTemplate(JSON.stringify(raw ?? null));
  if (!parsed.template) {
    toast(`View template: ${parsed.warnings.join(" ")}`);
    return;
  }
  const applied = applyViewTemplate(
    parsed.template,
    { fieldKeys: new Set(fieldInfos.map((i) => i.key)), layerIds: new Set(layers.keys()) },
    DEFAULT_COLORMAP
  );
  applied.view.bookmarks = [];
  pendingView = applied.view;
  applyPendingView();
  const notes = [...applied.warnings, ...applied.unmatched];
  toast(
    notes.length > 0
      ? `Applied view template "${parsed.template.name}"; not matched: ${notes.join(" ")}`
      : `Applied view template "${parsed.template.name}".`
  );
}

/**
 * Populates the View ▾ menu's View-templates section (roadmap item 65): one
 * one-shot entry per saved template name, applying through the host. Called
 * with the host's `viewTemplateResult` list reply, which arrives after the
 * menu opens (requested there), so an empty arrival keeps a named hint rather
 * than an empty section.
 */
function renderViewTemplateList(names: string[]): void {
  const list = document.getElementById("view-template-list");
  if (!list) return;
  list.textContent = "";
  if (names.length === 0) {
    const hint = document.createElement("div");
    hint.className = "file-menu-group-label";
    hint.setAttribute("role", "presentation");
    hint.textContent = t("No view templates — save one from the command line");
    list.appendChild(hint);
    return;
  }
  for (const name of names) {
    const b = document.createElement("button");
    b.type = "button";
    b.className = "file-menu-item";
    b.dataset.action = `viewTemplate:${name}`;
    b.setAttribute("role", "menuitem");
    b.title = `Apply the "${name}" view template`;
    const label = document.createElement("span");
    label.textContent = name;
    b.appendChild(label);
    list.appendChild(b);
  }
}

/** Prunes vanished members after every new model/frame, then re-applies. */
function refreshAndApplyViewLayers(): void {
  if (model) {
    const r = refreshUserLayers(model, viewLayers);
    if (r.changed) {
      viewLayers = r.layers;
      for (const rep of r.reports) {
        const bits: string[] = [];
        if (rep.prunedBlocks.length > 0) bits.push(`${rep.prunedBlocks.length} block(s)`);
        if (rep.prunedParts.length > 0) bits.push(`${rep.prunedParts.length} part(s)`);
        const n = rep.prunedIds.Elements.length + rep.prunedIds.Conditions.length + rep.prunedIds.Geometries.length;
        if (n > 0) bits.push(`${n} pick(s)`);
        toast(`View layer "${rep.layerName}" pruned — ${bits.join(", ")} vanished from the mesh.`);
      }
      saveViewLayers();
    }
  }
  applyUserLayers();
  renderViewLayersUI();
}

function toast(message: string): void {
  const el = document.getElementById("message");
  if (!el) return;
  el.textContent = message;
  window.setTimeout(() => {
    if (el.textContent === message) el.textContent = "";
  }, 3500);
}
// --- Properties editor ---------------------------------------------------
// The Begin Properties sets, edited in place through the property ops. A
// floating panel (Selection panel's opposite edge) because it is analysis-like
// chrome over a model's VALUE data rather than an everyday gesture surface.

function togglePropertiesPanel(): void {
  if (propertiesVisible) hidePropertiesPanel();
  else showPropertiesPanel();
}

function showPropertiesPanel(): void {
  propertiesVisible = true;
  scheduleViewSave();
  propertiesPanelEl.style.display = "";
  document.querySelector('#toolbar button[data-action="propertiesEditor"]')?.classList.add("active");
  renderPropertiesUI();
}

function hidePropertiesPanel(): void {
  propertiesVisible = false;
  scheduleViewSave();
  propertiesPanelEl.style.display = "none";
  document.querySelector('#toolbar button[data-action="propertiesEditor"]')?.classList.remove("active");
}

function renderPropertiesUI(): void {
  if (!propertiesVisible) return;
  const setsDeSanitized = model?.properties ?? [];
  renderPropertyPanel(propertiesPanelEl, { sets: setsDeSanitized }, {
    onClose: () => hidePropertiesPanel(),
    partPaths: collectSubModelPartPaths(),
    onSetValue: (propertyId, name, value) => {
      vscode.postMessage({ type: "applyOp", op: "setProperty", propertyId, name, value });
    },
    onCreateSet: () => {
      vscode.postMessage({ type: "applyOp", op: "createProperty" });
    },
    onCloneSet: (propertyId) => {
      vscode.postMessage({ type: "applyOp", op: "cloneProperty", propertyId });
    },
    onDeleteSet: (propertyId) => {
      vscode.postMessage({ type: "applyOp", op: "deleteProperty", propertyId });
    },
    onAssignSet: (propertyId, partPath) => {
      vscode.postMessage({ type: "applyOp", op: "assignProperty", propertyId, part: partPath });
    },
  });
}

function handleMeasureClick(nodeId: number): void {
  if (!prepared) return;
  const coords = coordOfPrep(prepared, nodeId);
  if (!coords) return;
  // Undeformed reference (roadmap item 90): keep the deformed coordinates
  // beside the base ones so the result reports the distance both ways.
  const deform = nodeDeformRef(focusedPane(), nodeId);
  const need = measureAngle ? 3 : 2;
  if (measurePicked.length >= need) measurePicked = [];
  if (measurePicked.length === 0) {
    measureResult = undefined;
    removeLayer(MEASURE_LINE_ID);
  }
  measurePicked.push({ id: nodeId, coords, ...(deform ? { deformed: deform.deformed } : {}) });
  const ids = measurePicked.map((p) => p.id);
  addLayer(MEASURE_POINTS_ID, ids.map((id) => ({ nodeIds: new Int32Array([id]) })), MEASURE_COLOR, true);
  if (measurePicked.length >= 2) {
    addLayer(
      MEASURE_LINE_ID,
      [{ cellType: VtkCellType.LINE, nodeIds: Int32Array.from(ids) }],
      MEASURE_COLOR,
      true
    );
  }
  if (measurePicked.length === need) {
    const [a, b, c] = measurePicked;
    const dx = b.coords[0] - a.coords[0];
    const dy = b.coords[1] - a.coords[1];
    const dz = b.coords[2] - a.coords[2];
    // Both picks deformed (same pane, same scale) or neither: never one of each.
    const both = a.deformed && b.deformed ? measureBothWays(a.coords, a.deformed, b.coords, b.deformed) : undefined;
    measureResult = {
      aId: a.id,
      bId: b.id,
      distance: both ? both.base.distance : Math.hypot(dx, dy, dz),
      delta: both ? both.base.delta : [dx, dy, dz],
      ...(both ? { deformed: both.deformed } : {}),
      ...(c
        ? {
            cId: c.id,
            angle: angleAt(a.coords, b.coords, c.coords),
            pathLength: polylineLength([a.coords, b.coords, c.coords]),
          }
        : {}),
    };
    measurePicked = [];
  }
  renderInspectUI();
  render();
}

/**
 * Two deliberate picks (the same two-click shape Measure rides) define the
 * probe endpoints. Second click opens the panel, which immediately asks the
 * host to sample the field along the straight line between the two nodes.
 */
function handleProbeClick(nodeId: number): void {
  if (!prepared) return;
  const coords = coordOfPrep(prepared, nodeId);
  if (!coords) return;
  if (probeVisible && probePoints && probePoints.length >= 2) {
    // A third and later pick EXTENDS the polyline: the host already samples a
    // polyline by arclength (samplePolyline), so only the picks change.
    probePointIds = [...probePointIds, nodeId];
    probePoints = [...probePoints, [...coords] as [number, number, number]];
    drawProbeLayers();
    renderProbeUI();
    requestProbe();
  } else if (!probePendingPoint) {
    probePendingPoint = { id: nodeId, coords };
    removeLayer(PROBE_LINE_ID);
    addLayer(PROBE_POINTS_ID, [{ nodeIds: new Int32Array([nodeId]) }], PROBE_COLOR, true);
  } else {
    const a = probePendingPoint;
    probePointIds = [a.id, nodeId];
    probePendingPoint = undefined;
    showProbePanel([[...a.coords], [...coords]] as [number, number, number][]);
    drawProbeLayers();
  }
  renderInspectUI();
  render();
}

/** The picked nodes and the line through them, for however many picks there are. */
function drawProbeLayers(): void {
  if (probePointIds.length === 0) return;
  removeLayer(PROBE_POINTS_ID);
  removeLayer(PROBE_LINE_ID);
  addLayer(PROBE_POINTS_ID, probePointIds.map((id) => ({ nodeIds: new Int32Array([id]) })), PROBE_COLOR, true);
  if (probePointIds.length >= 2) {
    addLayer(
      PROBE_LINE_ID,
      [{ cellType: VtkCellType.LINE, nodeIds: Int32Array.from(probePointIds) }],
      PROBE_COLOR,
      true
    );
  }
}

/** The resolved part of handleInspectPick, shared by selection's gestures. */
interface PickResolution {
  kind: EntityKind;
  layerId: string;
  entityId?: number;
  nodeId?: number;
  /** Set when the pick landed on a mirror copy: the id of the entity/node it reflects. */
  mirrorOf?: { entityId?: number; nodeId?: number };
}

/**
 * One pick, shared by the Inspect flow and the selection gestures: asks the
 * backend which prop and cell lie under the pointer in the focused pane, then
 * resolves entity and node through `resolvePick` (src/parser/pickResolve.ts)
 * against the layer's OWN geometry and pick maps — so which entity a click
 * means never depends on the renderer. Callers pass CSS pixels, bottom-left
 * origin; the backend scales to its own pixels (the HiDPI fix lives there).
 * Undefined = nothing pickable there.
 */
// --- Stepping through the entities under the cursor (roadmap item 39) ---------
// Up/Down (or +/-) while hovering cycles the pick through every pickable layer
// the view ray crosses, nearest first. The stack is built on demand by picking,
// making each hit unpickable for the next pick, then restoring all of them; the
// next click within a few pixels takes the stepped hit instead of the nearest.
type StackHit = NonNullable<ReturnType<typeof backend.pick>>;
let pickStack: { x: number; y: number; hits: StackHit[]; index: number } | undefined;
let hoverPointer: { x: number; y: number } | undefined;

function steppedHit(x: number, y: number): StackHit | undefined {
  const st = pickStack;
  if (!st || !withinPickRadius(st.x, st.y, x, y)) return undefined;
  return st.hits[st.index];
}

function collectPickStack(x: number, y: number): StackHit[] {
  const hits: StackHit[] = [];
  try {
    for (let i = 0; i < PICK_STACK_MAX; i++) {
      const hit = backend.pick(focusedView(), x, y);
      if (!hit) break;
      hit.prop.setPickable(false);
      hits.push(hit);
    }
  } finally {
    for (const h of hits) h.prop.setPickable(true);
  }
  return hits.filter((h) => { const l = findLayerByProp(h.prop); return !!l && l.pickKind !== undefined && (l.visible ?? true); });
}

function stepPickStack(dir: 1 | -1): boolean {
  if (!model || !hoverPointer || (!inspectMode && !selectionVisible)) return false;
  if (comparePaneIndex() === focusedPaneIndex()) return false;
  const { x, y } = hoverPointer;
  if (!pickStack || !withinPickRadius(pickStack.x, pickStack.y, x, y)) {
    const hits = collectPickStack(x, y);
    pickStack = hits.length ? { x, y, hits, index: 0 } : undefined;
    if (!pickStack) return false;
  }
  pickStack.index = cycleIndex(pickStack.index, pickStack.hits.length, dir);
  const layer = findLayerByProp(pickStack.hits[pickStack.index].prop);
  toast(`${pickStackLabel(pickStack.index, pickStack.hits.length)}${layer ? ` — ${layer.id}` : ""}`);
  return true;
}

renderRoot.addEventListener("pointermove", (ev: PointerEvent) => {
  const rect = renderRoot.getBoundingClientRect();
  hoverPointer = { x: ev.clientX - rect.left, y: rect.height - (ev.clientY - rect.top) };
  if (pickStack && !withinPickRadius(pickStack.x, pickStack.y, hoverPointer.x, hoverPointer.y)) pickStack = undefined;
});
renderRoot.addEventListener("pointerleave", () => { hoverPointer = undefined; pickStack = undefined; });
document.addEventListener("keydown", (e) => {
  const tag = (e.target as HTMLElement | null)?.tagName;
  if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT" || e.ctrlKey || e.metaKey || e.altKey) return;
  const dir = stepDirection(e.key);
  if (dir && stepPickStack(dir)) e.preventDefault();
});

function pickAt(displayX: number, displayY: number): PickResolution | undefined {
  if (!model || !prepared) return undefined;
  // The peer is a read-only reference: picks (Inspect, selection, measure,
  // probe, streamline seeds) resolve against the primary mesh only. Peer
  // layers are non-pickable too, so this is the backstop, not the mechanism.
  if (comparePaneIndex() === focusedPaneIndex()) return undefined;
  const hit = steppedHit(displayX, displayY) ?? backend.pick(focusedView(), displayX, displayY);
  if (!hit) return undefined;
  const layer = findLayerByProp(hit.prop);
  if (!layer || layer.pickKind === undefined || !layer.pointGlobalIds || !layer.cellEntityIds) return undefined;
  const data = layer.geometry?.data;
  if (!data) return undefined;
  layer.cellIndex ??= buildCellIndex(data);
  const cellId = hit.cellId;
  const cellPointLocalIds: ArrayLike<number> = cellPointIds(data, layer.cellIndex, cellId);
  const pickPos: [number, number, number] = hit.position;
  const prep2 = prepared;
  const coordsOf = (localId: number): [number, number, number] | undefined => {
    const gid = layer.pointGlobalIds![localId];
    return gid === undefined ? undefined : coordOfPrep(prep2, gid);
  };
  const result = resolvePick(
    { pointGlobalIds: layer.pointGlobalIds, cellEntityIds: layer.cellEntityIds },
    cellId,
    cellPointLocalIds,
    coordsOf,
    pickPos
  );
  const mi = mirrorInfo;
  let mirrorOf: PickResolution["mirrorOf"];
  if (mi) {
    const se = result.entityId !== undefined ? mi.sourceEntityId(result.entityId) : undefined;
    const sn = result.nodeId !== undefined ? mi.sourceNodeId(result.nodeId) : undefined;
    if (se !== result.entityId || sn !== result.nodeId) mirrorOf = { entityId: se, nodeId: sn };
  }
  return { kind: layer.pickKind, layerId: layer.id, entityId: result.entityId, nodeId: result.nodeId, mirrorOf };
}

function handleInspectPick(displayX: number, displayY: number): void {
  if (!model || !prepared) return;
  // The same flow selection's gestures use (pickAt, above) — one resolved
  // spelling, no drift between the two pick paths.
  const pick = pickAt(displayX, displayY);
  if (!pick) {
    // A link line over empty space still picks its constraint — but never
    // while a measure/probe/seed click is in flight.
    if (!measuring && !probing && !streamlineState.picking && tryPickConstraintLink(displayX, displayY)) return;
    if (!measuring) clearInspectSelection();
    return;
  }
  const result = { entityId: pick.entityId, nodeId: pick.nodeId };

  if (streamlineState.picking) {
    // Seed picking: the clicked corner node becomes a seed point (its own
    // coordinates, so a seed on the boundary is exactly on it).
    const seed = result.nodeId !== undefined ? coordOfPrep(prepared, result.nodeId) : undefined;
    if (seed) {
      streamlineState.form.points = appendSeedPoint(streamlineState.form.points, seed);
      renderStreamlines();
    }
    return;
  }
  if (measuring) {
    if (result.nodeId !== undefined) handleMeasureClick(result.nodeId);
    return;
  }
  if (probing) {
    if (result.nodeId !== undefined) handleProbeClick(result.nodeId);
    return;
  }

  // Plain Inspect: a click on a drawn constraint link selects that
  // constraint instead of the entity beneath it (roadmap item 23 remainder).
  if (tryPickConstraintLink(displayX, displayY)) return;

  const entityKind: "Element" | "Condition" | "Geometry" =
    pick.kind === "Elements" ? "Element" : pick.kind === "Conditions" ? "Condition" : "Geometry";
  const fieldKind = PICK_FIELD_KIND[pick.kind];
  const idx = getMembershipIndex();

  const selection: InspectSelection = {};
  if (result.entityId !== undefined) {
    const smpMap =
      pick.kind === "Elements"
        ? idx.elements
        : pick.kind === "Conditions"
        ? idx.conditions
        : idx.geometries;
    selection.entity = {
      kind: entityKind,
      id: result.entityId,
      blockName: pick.layerId.split(":").slice(2).join(":") || undefined,
      polyhedron: pick.kind === "Elements" ? polyhedronOfElement(model?.polyhedra, result.entityId) : undefined,
      smpPaths: smpMap.get(result.entityId) ?? [],
      fields: fieldKind ? fieldValuesForEntity(fieldKind, result.entityId) : [],
    };
  }
  if (result.nodeId !== undefined) {
    const coords = coordOfPrep(prepared, result.nodeId);
    if (coords) {
      const deform = nodeDeformRef(focusedPane(), result.nodeId);
      selection.node = {
        id: result.nodeId,
        coords,
        smpPaths: idx.nodes.get(result.nodeId) ?? [],
        fields: fieldValuesForEntity("Nodal", result.nodeId),
        constraints: constraintLinesFor(result.nodeId),
        ...(deform ? { deform } : {}),
      };
    }
  }

  inspectSelection = selection;
  if (pick.mirrorOf) {
    const mo = pick.mirrorOf;
    const sourceNode = mo.entityId !== undefined && mo.nodeId !== undefined ? `, source node ${mo.nodeId}` : "";
    toast(`Symmetry copy of ${mo.entityId !== undefined ? `${entityKind} ${mo.entityId}` : `node ${mo.nodeId}`}${sourceNode} (view only)`);
  }
  if (timeExtrudeState && timeExtrudeResult) {
    const r = timeExtrudeResult;
    let k: number | undefined;
    if (result.nodeId !== undefined) k = Math.floor(result.nodeId / r.nodeStride);
    else if (result.entityId !== undefined) k = Math.floor(result.entityId / r.entityStride);
    if (k !== undefined) {
      const kc = Math.min(Math.max(k, 0), r.frameCount - 1);
      const t = r.frameTimes[kc];
      toast(`Time extrude frame ${kc}${r.axisLabel ? ` (${r.axisLabel} ${t})` : ` (t=${t})`} source frame.`);
    }
  }
  recordEvaluationRow(selection, pick.kind);
  if(selection.node)plotPane.pick("Nodal",selection.node.id);

  // Marker: highlight the resolved entity's own cell when there is one
  // (shows the whole element/condition), else just the nearest node.
  const markerCell: Cell | undefined =
    result.entityId !== undefined
      ? pick.kind === "Elements"
        ? elementById.get(result.entityId)
        : pick.kind === "Conditions"
        ? conditionById.get(result.entityId)
        : geometryById.get(result.entityId)
      : result.nodeId !== undefined
      ? { nodeIds: new Int32Array([result.nodeId]) }
      : undefined;
  removeLayer(INSPECT_MARKER_ID);
  if (markerCell) addLayer(INSPECT_MARKER_ID, [markerCell], INSPECT_MARKER_COLOR, true);

  // A node in a multi-point constraint also lights up the nodes it is tied to.
  removeLayer(INSPECT_CONSTRAINT_ID);
  removeLayer(INSPECT_CONSTRAINT_SEGMENTS_ID);
  const partners = result.nodeId !== undefined ? constraintPartnersOf(result.nodeId) : [];
  if (partners.length > 0) {
    addLayer(INSPECT_CONSTRAINT_ID, [{ nodeIds: Int32Array.from(partners) }], INSPECT_CONSTRAINT_COLOR, true);
  }

  renderInspectUI();
  render();
}

// Only a genuine click (press+release with minimal movement) probes — a drag
// is a camera rotate/pan and must not also fire a pick. Listens on
// #render-root rather than the canvas itself: on pointerup the browser's hit
// test can land on the container instead of the (same-sized) canvas — an
// ordinary target-vs-capture quirk, not headless-only — so binding to the
// canvas can silently drop the release half of the click.
let inspectDownPos: { x: number; y: number } | null = null;
// The focused pane follows the pointer (vtk.js resolves it per event), so the
// focus border has to be refreshed after an interaction — a click is the
// moment it can actually have changed. The Field panel and the Clip group edit
// the focused pane, so they have to follow it too, or they would keep showing
// (and writing) the settings of the pane you just left.
let lastFocusedPane = 0;
// The backend binds its own listeners when it is created, at module load, so
// its poked-view update has already happened by the time these fire and the
// latch reads a settled value.
renderRoot.addEventListener("pointerdown", latchFocusedPane);
// vtk.js renders its own orbit/pan/zoom without going through `render()`, so the
// view state is told about a finished camera gesture explicitly.
renderRoot.addEventListener("pointerup", () => { scheduleViewSave(); scheduleLinkSync(); });
renderRoot.addEventListener("wheel", () => { scheduleViewSave(); scheduleLinkSync(); }, { passive: true });
renderRoot.addEventListener("pointerup", () => {
  latchFocusedPane();
  if (paneLayout === "1x1") return;
  syncPaneChrome();
  const now = focusedPaneIndex();
  if (now === lastFocusedPane) return;
  lastFocusedPane = now;
  syncClipUI();
  if (fieldVisible) renderFieldPanelUI();
  render(); // the readout/plane refresh above can move nothing else
});

renderRoot.addEventListener("pointerdown", (ev: PointerEvent) => {
  if (!inspectMode && !streamlineState.picking) return;
  inspectDownPos = { x: ev.clientX, y: ev.clientY };
});
renderRoot.addEventListener("pointerup", (ev: PointerEvent) => {
  if ((!inspectMode && !streamlineState.picking) || !inspectDownPos || ev.button !== 0) {
    inspectDownPos = null;
    return;
  }
  const dx = ev.clientX - inspectDownPos.x;
  const dy = ev.clientY - inspectDownPos.y;
  inspectDownPos = null;
  if (Math.hypot(dx, dy) > 4) return;
  const rect = renderRoot.getBoundingClientRect();
  const displayX = ev.clientX - rect.left;
  const displayY = rect.height - (ev.clientY - rect.top);
  handleInspectPick(displayX, displayY);
});

// --- Selection gestures --------------------------------------------------
// Ctrl+click toggles the picked entity in the ACTIVE set, wherever the
// Selection panel is open (independent of the Inspect mode). Box mode turns a
// left-drag into a rubber-band batch add — the orbit is then done by the other
// buttons or while the panel is closed, the mode's stated trade.

/** Toggles one resolved entity into the active set; creates the set. */
/** Ctrl+click in node mode: toggles one node in the active set's `nodes`. */
function toggleSelectionNode(nodeId: number | undefined): void {
  if (!model || nodeId === undefined) return;
  let set: SelectionSet;
  try {
    set = ensureActiveSet();
  } catch {
    return;
  }
  const nodes = (set.nodes ??= []);
  const at = nodes.indexOf(nodeId);
  if (at >= 0) nodes.splice(at, 1);
  else nodes.push(nodeId);
  nodes.sort((a, b) => a - b);
  toast(`Node ${nodeId} ${at >= 0 ? "removed from" : "added to"} "${set.name}" (${nodes.length} node${nodes.length === 1 ? "" : "s"} picked).`);
  renderSelectionUI();
}

function toggleSelectionPick(kind: EntityKind, entityId: number | undefined): void {
  if (!model || entityId === undefined) return;
  let set: SelectionSet;
  try {
    set = ensureActiveSet();
  } catch {
    return;
  }
  const list = set.kinds[kind];
  const present = list.includes(entityId);
  if (present) list.splice(list.indexOf(entityId), 1);
  else list.push(entityId);
  list.sort((a, b) => a - b);
  applySelectionOverlays();
  renderSelectionUI();
  scheduleViewSave();
  render();
}

/**
 * ONE region-collect path for both region gestures: finds the entities visible
 * inside `region` and keeps those `inside` accepts. The box resolves the
 * rectangle itself; the lasso passes `pointInPolygon` — so box and lasso
 * resolve on the same path by construction, not by convention.
 *
 * With `caps.hardwareSelection` the backend reads an id buffer, which is exact
 * to the pixel and visible-only. Otherwise (VTK-wasm) it falls back to picking
 * a capped grid of points, which can miss a cell smaller than the grid step.
 */
/** Upper bound on cells projected one by one for X-ray selection. */
const XRAY_MAX_CELLS = 2_000_000;

function collectRegionPicks(
  region: { left: number; top: number; right: number; bottom: number },
  inside: (x: number, y: number) => boolean,
  what: string
): void {
  const rect = renderRoot.getBoundingClientRect();
  const width = Math.max(0, region.right - region.left);
  const height = Math.max(0, region.bottom - region.top);
  if (width <= 0 || height <= 0) return;
  const set = ensureActiveSet();
  const add = (kind: EntityKind, entityId: number): boolean => {
    const list = set.kinds[kind];
    if (list.includes(entityId)) return false;
    list.push(entityId);
    return true;
  };
  let picked = 0;
  if (selectionXray) {
    // Through the surface: every entity of a drawn block whose centroid
    // projects into the region. Centroids come from the model's own
    // connectivity (the layers' geometry holds only boundary faces), in the
    // focused pane's warp like every other overlay. Clip is not honoured.
    const paneIdx = focusedPaneIndex();
    const view = focusedView();
    const prep = (model && computeWarpedGeometry(focusedPane())?.prepared) || prepared;
    const blocks = (model?.blocks ?? []).filter((b) => {
      const layer = layers.get(blockLayerId(b));
      return !!layer && layerShouldDraw(layer, paneIdx);
    });
    const total = blocks.reduce((n, b) => n + b.count, 0);
    if (total > XRAY_MAX_CELLS) {
      toast(`X-ray select is limited to ${XRAY_MAX_CELLS.toLocaleString()} entities (${total.toLocaleString()} are drawn); turn it off or hide layers.`);
      return;
    }
    if (prep) {
      for (const block of blocks) {
        const cents = blockCentroids(block, prep);
        for (let c = 0; c < block.count; c++) {
          if (Number.isNaN(cents[c * 3])) continue;
          const [x, y] = backend.worldToDisplay(view, cents[c * 3], cents[c * 3 + 1], cents[c * 3 + 2]);
          if (x < region.left || x > region.right || y < region.top || y > region.bottom || !inside(x, y)) continue;
          if (add(block.kind, block.entityIds[c])) picked++;
        }
      }
    }
  } else if (backend.caps.hardwareSelection && backend.selectRegion && comparePaneIndex() !== focusedPaneIndex()) {
    const known = new Map<EntityKind, Set<number>>();
    for (const k of ["Elements", "Conditions", "Geometries"] as EntityKind[]) known.set(k, new Set(set.kinds[k]));
    const hits = backend.selectRegion(
      focusedView(),
      { left: region.left, right: region.right, bottom: rect.height - region.bottom, top: rect.height - region.top },
      (x, yFromBottom) => inside(x, rect.height - yFromBottom)
    );
    for (const hit of hits) {
      const layer = findLayerByProp(hit.prop);
      if (!layer || layer.pickKind === undefined || !layer.cellEntityIds) continue;
      const seen = known.get(layer.pickKind)!;
      for (const cellId of hit.cellIds) {
        const entityId = resolveEntity({ pointGlobalIds: layer.pointGlobalIds!, cellEntityIds: layer.cellEntityIds }, cellId);
        if (entityId === undefined || seen.has(entityId)) continue;
        seen.add(entityId);
        set.kinds[layer.pickKind].push(entityId);
        picked++;
      }
    }
  } else {
    // ~every 10 display px on each axis — the same resolution class the picker
    // needs to catch cells of a standard view, capped so a huge band cannot
    // turn into tens of thousands of picks.
    const MAX_SAMPLES = 4_000;
    const stepX = Math.max(4, Math.floor(width / Math.min(60, Math.ceil(width / 10))));
    const stepY = Math.max(4, Math.floor(height / Math.min(60, Math.ceil(height / 10))));
    for (let x = region.left + stepX / 2; x <= region.right; x += stepX) {
      for (let y = region.top + stepY / 2; y <= region.bottom; y += stepY) {
        if (!inside(x, y)) continue;
        const r = pickAt(x, rect.height - y);
        if (r?.entityId === undefined) continue;
        if (add(r.kind, r.entityId)) picked++;
      }
      if (picked > MAX_SAMPLES) break;
    }
  }
  for (const k of ["Elements", "Conditions", "Geometries"] as EntityKind[]) set.kinds[k].sort((a, b) => a - b);
  applySelectionOverlays();
  renderSelectionUI();
  scheduleViewSave();
  render();
  toast(`${what}: ${picked} entity(ies) added to "${set.name}".`);
}

function completeBoxSelect(x0: number, y0: number, x1: number, y1: number): void {
  const rect = renderRoot.getBoundingClientRect();
  collectRegionPicks(
    {
      left: Math.min(x0, x1) - rect.left,
      right: Math.max(x0, x1) - rect.left,
      top: Math.min(y0, y1) - rect.top,
      bottom: Math.max(y0, y1) - rect.top,
    },
    () => true,
    "Box select"
  );
}

/** Screen (render-root-relative) coords of an open lasso. */
function lassoPts(): { x: number; y: number }[] {
  return (selectionLasso ?? []).map((p) => {
    const rect = renderRoot.getBoundingClientRect();
    return { x: p.x - rect.left, y: p.y - rect.top };
  });
}

function selectionLassoSvgEnsure(): SVGSVGElement {
  if (!selectionLassoSvg) {
    const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
    svg.id = "sel-lasso";
    svg.addEventListener("pointerdown", (ev) => ev.stopPropagation());
    renderRoot.appendChild(svg);
    selectionLassoSvg = svg;
  }
  return selectionLassoSvg;
}

function selectionLassoRepaint(): void {
  if (!selectionLassoSvg) return;
  const pts = lassoPts();
  const rect = renderRoot.getBoundingClientRect();
  selectionLassoSvg.setAttribute("viewBox", `0 0 ${rect.width} ${rect.height}`);
  selectionLassoSvg.style.display = pts.length > 0 ? "" : "none";
  const verts =
    pts.length === 0
      ? ""
      : `<circle cx="${pts[0].x}" cy="${pts[0].y}" r="3.5" />` +
        pts.slice(1).map((p) => `<circle cx="${p.x}" cy="${p.y}" r="2.5" />`).join("");
  selectionLassoSvg.innerHTML =
    pts.length === 0
      ? ""
      : `<polygon points="${pts.map((p) => `${p.x},${p.y}`).join(" ")}" />` + verts;
}

function selectionLassoShow(): void {
  const svg = selectionLassoSvgEnsure();
  svg.classList.add("open");
  selectionLassoRepaint();
}

function selectionLassoHide(): void {
  selectionLasso = null;
  if (selectionLassoSvg) {
    selectionLassoSvg.classList.remove("open");
    selectionLassoSvg.innerHTML = "";
    selectionLassoSvg.style.display = "none";
  }
}

function completeLassoSelect(): void {
  const pts = lassoPts();
  selectLassoPolygon(pts);
}

/** The close half, separate from the point list so tests/harness can call it. */
function selectLassoPolygon(pts: { x: number; y: number }[]): void {
  selectionLassoHide();
  if (pts.length < 3) {
    toast("Lasso: close the region around what you want to pick (at least 3 points).");
    return;
  }
  const left = Math.min(...pts.map((p) => p.x));
  const right = Math.max(...pts.map((p) => p.x));
  const top = Math.min(...pts.map((p) => p.y));
  const bottom = Math.max(...pts.map((p) => p.y));
  collectRegionPicks({ left, top, right, bottom }, (x, y) => pointInPolygon(x, y, pts), "Lasso");
}

let selectionRubberEl: HTMLElement | undefined;

function selectionRubberShow(x0: number, y0: number): void {
  if (!selectionRubberEl) {
    selectionRubberEl = document.createElement("div");
    selectionRubberEl.id = "sel-rubberband";
    renderRoot.appendChild(selectionRubberEl);
  }
  selectionRubberEl.style.display = "";
  const rect = renderRoot.getBoundingClientRect();
  updateSelectionRubber(x0 - rect.left, y0 - rect.top, x0 - rect.left, y0 - rect.top);
}

function updateSelectionRubber(x0: number, y0: number, x1: number, y1: number): void {
  if (!selectionRubberEl) return;
  const left = Math.min(x0, x1);
  const top = Math.min(y0, y1);
  selectionRubberEl.style.left = `${left}px`;
  selectionRubberEl.style.top = `${top}px`;
  selectionRubberEl.style.width = `${Math.abs(x1 - x0)}px`;
  selectionRubberEl.style.height = `${Math.abs(y1 - y0)}px`;
}

function selectionRubberHide(): void {
  if (selectionRubberEl) selectionRubberEl.style.display = "none";
}

// CAPTURE phase: the backends start their camera drag on the canvas (VTK-wasm)
// or on this element (vtk.js), so a bubble-phase stopPropagation came too late
// and a box drag also orbited the view it was selecting from.
renderRoot.addEventListener("pointerdown", (ev: PointerEvent) => {
  if (!selectionVisible || !model) return;
  selectionRubber = { x0: ev.clientX, y0: ev.clientY };
  if (selectionMode === "box" && ev.button === 0) {
    selectionRubberShow(ev.clientX, ev.clientY);
    latchFocusedPane();
    ev.stopPropagation();
    return;
  }
  if (selectionMode === "lasso" && ev.button === 0) {
    const down = { x: ev.clientX, y: ev.clientY };
    const rect = renderRoot.getBoundingClientRect();
    const first = lassoPts()[0];
    // Click near the first vertex closes; anything else places a vertex.
    if (first && Math.hypot(first.x - (ev.clientX - rect.left), first.y - (ev.clientY - rect.top)) <= 6) {
      selectLassoPolygon(lassoPts());
      selectionRubber = null;
      return;
    }
    // 1st click can create the active set; a click that would close a
    // degenerate (0/1/2-point) lasso instead keeps placing vertices.
    selectionLasso ??= [];
    selectionLasso.push({ x: ev.clientX, y: ev.clientY });
    selectionLassoShow();
    latchFocusedPane();
    ev.stopPropagation();
    return;
  }
}, { capture: true });
renderRoot.addEventListener("pointermove", (ev: PointerEvent) => {
  if (!selectionRubber || selectionMode !== "box") return;
  const rect = renderRoot.getBoundingClientRect();
  updateSelectionRubber(selectionRubber.x0 - rect.left, selectionRubber.y0 - rect.top, ev.clientX - rect.left, ev.clientY - rect.top);
});
renderRoot.addEventListener("pointerup", (ev: PointerEvent) => {
  if (!selectionVisible || !selectionRubber || !model) {
    selectionRubber = null;
    return;
  }
  const down = selectionRubber;
  selectionRubber = null;
  selectionRubberHide();
  const dx = Math.abs(ev.clientX - down.x0);
  const dy = Math.abs(ev.clientY - down.y0);
  if (selectionMode === "box" && ev.button === 0 && dx + dy > 4) {
    completeBoxSelect(down.x0, down.y0, ev.clientX, ev.clientY);
    return;
  }
  if (ev.button === 0 && (ev.ctrlKey || ev.metaKey)) {
    const rect = renderRoot.getBoundingClientRect();
    const r = pickAt(ev.clientX - rect.left, rect.height - (ev.clientY - rect.top));
    if (selectionPickNodes) toggleSelectionNode(r?.nodeId);
    else toggleSelectionPick(r?.kind ?? undefined as unknown as EntityKind, r?.entityId);
  }
});
window.addEventListener("keydown", (ev: KeyboardEvent) => {
  if (!selectionVisible) return;
  if (ev.key === "Enter" && selectionMode === "lasso" && selectionLasso && selectionLasso.length >= 3) {
    selectLassoPolygon(lassoPts());
    return;
  }
  if (ev.key !== "Escape") return;
  // An open lasso (or an in-flight box drag) is cancelled first; only a
  // resting state clears the active set.
  if (selectionLasso) {
    selectionLassoHide();
    return;
  }
  if (selectionRubber) {
    selectionRubber = null;
    selectionRubberHide();
    return;
  }
  if (selectionMode === "lasso") return; // a mode switch, not a clear action
  // Escape clears the active set (second Escape closes the panel via the
  // same key at the chrome level if it listens).
  const set = activeSelectionSet();
  if (set) {
    set.kinds = { Elements: [], Conditions: [], Geometries: [] };
    applySelectionOverlays();
    renderSelectionUI();
    render();
  }
});

// --- Find entity --------------------------------------------------------
// While a find highlight is active, all other layers are forced to wireframe
// so the highlighted entity stands out clearly.
function applyFindWireframe(): void {
  // The cut cap is a per-pane overlay, not a layer, so it stays solid without
  // needing to be skipped here.
  for (const [id, layer] of layers) {
    const rep = id === FIND_HIGHLIGHT_ID ? 2 : 1;
    styleLayer(layer, { representation: rep });
  }
  render();
}

function restoreWireframe(): void {
  const rep = wireframe ? 1 : 2;
  for (const [id, layer] of layers) {
    if (id === FIND_HIGHLIGHT_ID) continue;
    styleLayer(layer, { representation: rep });
  }
  // A pane under a field overlay goes back to dimmed, not to the global mode.
  panes.forEach((pane, i) => {
    if (!pane.dimmed) return;
    for (const [id, layer] of layers) {
      if (isOverlayLayer(id)) continue;
      layer.props[i]?.setStyle({ representation: 1 });
    }
  });
  render();
}

function toggleFindBar(): void {
  const bar = document.getElementById("find-bar");
  if (!bar) return;
  const open = bar.classList.toggle("visible");
  document.querySelector<HTMLButtonElement>('#toolbar button[data-action="find"]')
    ?.classList.toggle("active", open);
  if (!open) {
    removeLayer(FIND_HIGHLIGHT_ID);
    restoreWireframe();
    const statusEl = document.getElementById("find-status");
    if (statusEl) statusEl.textContent = "";
  }
}

function locateEntity(entityType: string, entityId: number): string | null {
  removeLayer(FIND_HIGHLIGHT_ID);
  if (!model || !prepared) {
    restoreWireframe();
    return "No model loaded";
  }

  let cell: Cell | undefined;
  if (entityType === "Node") {
    if (model.nodeIds.indexOf(entityId) === -1) {
      restoreWireframe();
      return `Node ${entityId} not found`;
    }
    cell = { nodeIds: new Int32Array([entityId]) };
  } else {
    const map =
      entityType === "Element"   ? elementById :
      entityType === "Condition" ? conditionById :
                                   geometryById;
    cell = map.get(entityId);
    if (!cell) {
      restoreWireframe();
      return `${entityType} ${entityId} not found`;
    }
  }

  addLayer(FIND_HIGHLIGHT_ID, [cell], FIND_HIGHLIGHT_COLOR, true);
  applyFindWireframe();
  frameLayer(FIND_HIGHLIGHT_ID);
  return null;
}

function removeLayer(id: string): void {
  const layer = layers.get(id);
  if (!layer) return;
  detachLayerFromPanes(layer);
  layers.delete(id);
}

// --- Helpers ------------------------------------------------------------
function readThemeBackground(): RGB {
  const css = getComputedStyle(document.body).backgroundColor;
  const m = css.match(/rgba?\(([^)]+)\)/);
  if (m) {
    const parts = m[1].split(",").map((s) => parseFloat(s.trim()));
    if (parts.length >= 3) return [parts[0] / 255, parts[1] / 255, parts[2] / 255];
  }
  return [0.12, 0.12, 0.14];
}

((): void => {
  const themeSelectEl = document.getElementById("theme-select") as HTMLSelectElement | null;
  if (!themeSelectEl) return;
  themeSelectEl.value = currentTheme;
  themeSelectEl.addEventListener("change", () => {
    const name = themeSelectEl.value;
    applyTheme(name);
    vscode.postMessage({ type: "setTheme", theme: name });
  });
})();

// --- Screenshot -------------------------------------------------------------
function captureSignature(): string {
  return JSON.stringify([captureSceneRevision, backend.canvas.width, backend.canvas.height, paneLayout, focusedPaneIndex(), currentFrameIndex,
    panes.map(p => { const c = p.view.getActiveCamera(); return [c.getPosition(), c.getFocalPoint(), c.getViewUp(), c.getParallelScale(), c.getParallelProjection()]; })]);
}

function updateScreenshotPanel(): void {
  setCaptionCompletionContext(() => ({
    fields: fieldInfos.map((f) => f.field),
    parts: collectSubModelPartPaths(),
  }));
  const focus = screenshotPanelEl.contains(document.activeElement) ? (document.activeElement as HTMLElement)?.dataset.setting : undefined;
  renderScreenshotPanel(screenshotPanelEl, {
    settings: screenshotSettings, image: screenshotImage, message: screenshotMessage, busy: screenshotCapturing || recordingActive,
  }, {
    change: (settings) => {
      screenshotSettings = settings; screenshotImage = undefined;
      screenshotMessage = "Settings changed. Refresh the preview before saving.";
      updateScreenshotPanel();
    },
    refresh: refreshScreenshot,
    save: () => {
      if (!screenshotImage || recordingActive || screenshotCapturing) return;
      if (captureSignature() !== screenshotSignature) { invalidateScreenshot(); return; }
      vscode.postMessage({ type: "screenshot", data: screenshotImage });
    },
    close: () => { screenshotVisible = false; screenshotImage = undefined; screenshotPanelEl.style.display = "none"; },
  });
  if (focus) screenshotPanelEl.querySelector<HTMLElement>(`[data-setting="${focus}"]`)?.focus();
}

function invalidateScreenshot(): void {
  screenshotImage = undefined;
  screenshotMessage = "The view changed. Refresh the preview before saving.";
  updateScreenshotPanel();
}

function refreshScreenshot(): void {
  if (recordingActive || screenshotCapturing) return;
  screenshotImage = undefined;
  try {
    const canvas = captureScene(screenshotSettings);
    screenshotImage = canvas.toDataURL("image/png");
    screenshotMessage = `${canvas.width} × ${canvas.height} pixels`;
    canvas.width = 0; canvas.height = 0;
    screenshotSignature = captureSignature();
  } catch (err) {
    screenshotMessage = `Capture failed: ${err instanceof Error ? err.message : String(err)}`;
  }
  updateScreenshotPanel();
}

function watchScreenshot(): void {
  if (!screenshotVisible) return;
  if (screenshotImage && captureSignature() !== screenshotSignature) invalidateScreenshot();
  requestAnimationFrame(watchScreenshot);
}

async function takeScreenshot(): Promise<void> {
  if (!model) return;
  const wasVisible = screenshotVisible;
  screenshotVisible = true;
  screenshotPanelEl.style.display = "";
  if (recordingActive) {
    screenshotMessage = "Finish or cancel the recording before capturing a screenshot.";
    updateScreenshotPanel();
  } else refreshScreenshot();
  if (!wasVisible) requestAnimationFrame(watchScreenshot);
}

// The standalone empty panel (src/emptyPreview.ts) never sends a model, so the
// three message cases that call hideLoading() never fire and the chrome would
// stay behind the loading overlay forever. The host says so up front with a body
// attribute rather than a message: a round trip would flash the spinner first.
if (document.body.dataset.startEmpty) {
  hideLoading();
  document
    .getElementById("empty-hint-open")
    ?.addEventListener("click", () => vscode.postMessage({ type: "menuOpen" }));
}

// --- VTK-wasm boot ------------------------------------------------------------
// Asynchronous, and never fatal: any failure (no JSPI, no WebGL2, a failed or
// slow boot) falls back to vtk.js with the reason on screen. `ready` is posted
// BEFORE the boot finishes so the host's parse overlaps the wasm compile; the
// host's replies wait in pendingHostMessages.
const VTK_WASM_BOOT_TIMEOUT_MS = 60_000;

async function bootVtkWasm(): Promise<void> {
  let reason: RendererFallbackReason | undefined;
  let detail: string | undefined;
  let wasmBackend: RenderBackend | undefined;
  if (typeof (WebAssembly as unknown as { Suspending?: unknown }).Suspending !== "function") {
    reason = "no-jspi";
  } else if (!document.createElement("canvas").getContext("webgl2")) {
    reason = "no-webgl2";
  } else {
    try {
      wasmBackend = await Promise.race([
        createVtkWasmBackend({
          container: renderRoot,
          background: sceneBackground(),
          base: document.body.dataset.vtkWasmBase ?? "",
        }),
        new Promise<never>((_, reject) =>
          setTimeout(() => reject(new Error("__timeout__")), VTK_WASM_BOOT_TIMEOUT_MS)
        ),
      ]);
    } catch (err) {
      const text = err instanceof Error ? err.message : String(err);
      reason = text === "__timeout__" ? "boot-timeout" : "boot-failed";
      if (reason === "boot-failed") detail = text.slice(0, 160);
    }
  }
  if (wasmBackend) {
    backend = wasmBackend;
  } else {
    rendererNote = fallbackMessage(reason ?? "boot-failed", detail);
    console.warn(rendererNote);
    backend = createVtkJs();
  }
  initScene();
  applyTheme(currentTheme);
  sceneReady = true;
  for (const event of pendingHostMessages.splice(0)) handleHostMessage(event);
}

if (!sceneReady) void bootVtkWasm();

void initWasmCore(document.body.dataset.mdpaCoreBase);
vscode.postMessage({ type: "ready" });
// View layers live beside the mesh, not in it: ask the host for the sidecar
// right away so a reopen restores the list with its document. The reply
// (`viewLayers`) may land before or after the first model — both orders apply.
vscode.postMessage({ type: "viewLayersLoad" });

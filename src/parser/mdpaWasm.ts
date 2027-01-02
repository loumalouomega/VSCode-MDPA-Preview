/**
 * Runtime loader and zero-JSON-bloat TypeScript wrapper for the `mdpa-core`
 * Rust/WASM crate (roadmap item 87).
 *
 * Large numeric arrays (`nodeIds`, `coords`, `connectivity`, field values,
 * SubModelPart ID lists) cross the JS/WASM boundary as bulk-copied TypedArrays;
 * only small metadata (block headers, SubModelPart tree skeleton, properties,
 * constraints, diagnostics, bounds) uses JSON.
 */

import * as fs from "node:fs";
import * as path from "node:path";
import { createRequire } from "node:module";
import type {
  EntityBlock,
  EntityKind,
  FieldBlockKind,
  FieldData,
  MdpaDiagnostic,
  MdpaModel,
  MetaBlock,
  SubModelPart,
} from "./types";
import type { PropertySet, PropertyValue } from "./propertiesParser";
import type { ConstraintBlock } from "./constraintsParser";
import type { MdpaScanResult } from "./mdpaParser";
import { fromKratosOrder, toKratosOrder } from "./kratosOrder";
import { separateBeamVectors } from "./writers/beamVectors";
import type { MdpaWriteOptions } from "./writers/mdpaWriter";
import {
  PARTIAL_PARSE_FRACTIONS,
  PARTIAL_PARSE_MAX_CELLS,
  type MdpaParseOptions,
} from "./partialGeometry";

interface WasmParsedMdpaHandle {
  metaJson(): string;
  nodeIds(): Int32Array;
  coords(): Float32Array;
  blockEntityIds(idx: number): Int32Array;
  blockPropertyIds(idx: number): Int32Array | undefined;
  blockConnectivity(idx: number): Int32Array;
  fieldIds(idx: number): Int32Array;
  fieldValues(idx: number): Float64Array;
  fieldFixed(idx: number): Uint8Array | undefined;
  subpartIds(flatIdx: number): Int32Array;
  free(): void;
}

interface WasmStreamParserHandle {
  feedChunk(chunk: Uint8Array): void;
  feedLine(line: string): void;
  /** Bounded geometry snapshot of the parsed-so-far state; optional for older wasm artifacts. */
  partialSnapshot?(maxCells: number): WasmParsedMdpaHandle;
  finish(): WasmParsedMdpaHandle;
  free(): void;
}

interface WasmSummaryScannerHandle {
  feedChunk(chunk: Uint8Array): void;
  feedLine(line: string): void;
  finishJson(): string;
  free(): void;
}

interface WasmMdpaWriterHandle {
  setNodes(nodeIds: Int32Array, coords: Float32Array): void;
  addBlock(
    entityIds: Int32Array,
    propertyIds: Int32Array | undefined,
    connectivity: Int32Array
  ): void;
  addField(ids: Int32Array, values: Float64Array, fixed: Uint8Array | undefined): void;
  addSubpartIds(ids: Int32Array): void;
  buildBytes(): Uint8Array;
  free(): void;
}

interface WasmMetricsMeshHandle {
  block(
    connectivity: Int32Array,
    count: number,
    stride: number,
    shapeId: number,
    need: number,
    decompKind: number,
    decomp: Int32Array
  ): Float64Array;
  free(): void;
}

interface WasmSkinExtractorHandle {
  addSurfaceBlock(vtkType: number, connectivity: Int32Array, count: number, stride: number): void;
  addVolumeBlock(vtkType: number, connectivity: Int32Array, count: number, stride: number): void;
  finish(): number;
  groupCount(): number;
  groupVtkType(idx: number): number;
  groupStride(idx: number): number;
  groupFaceCount(idx: number): number;
  groupEntityIds(idx: number): Int32Array;
  groupConnectivity(idx: number): Int32Array;
  free(): void;
}

interface WasmStlResultHandle {
  metaJson(): string;
  coords(): Float32Array;
  solidEntityIds(idx: number): Int32Array;
  solidConnectivity(idx: number): Int32Array;
  free(): void;
}

interface WasmPlyResultHandle {
  metaJson(): string;
  coords(): Float32Array;
  blockEntityIds(idx: number): Int32Array;
  blockConnectivity(idx: number): Int32Array;
  fieldValues(idx: number): Float64Array;
  free(): void;
}

interface WasmVtkLegacyWriterHandle {
  setNodes(nodeIds: Int32Array, coords: Float32Array): void;
  addBlock(entityIds: Int32Array, connectivity: Int32Array): void;
  addField(ids: Int32Array, values: Float64Array): void;
  build(): string;
  free(): void;
}

interface WasmVtkXmlWriterHandle {
  setNodes(nodeIds: Int32Array, coords: Float32Array): void;
  addBlock(entityIds: Int32Array, connectivity: Int32Array): void;
  addField(ids: Int32Array, values: Float64Array): void;
  setPolyhedra(count: number, nodes: Int32Array, faceOffsets: Int32Array, cellOffsets: Int32Array, childOffsets: Int32Array, childIds: Int32Array, apexNodeIds: Int32Array): void;
  buildVtu(): string;
  buildVtp(): string;
  free(): void;
}

interface WasmObjPlyWriterHandle {
  setNodes(nodeIds: Int32Array, coords: Float32Array): void;
  addBlock(connectivity: Int32Array): void;
  addField(ids: Int32Array, values: Float64Array): void;
  setBoundaryTris(tris: Int32Array): void;
  buildObj(): string;
  buildPly(): string;
  free(): void;
}

interface WasmDisplayBuilderHandle {
  setNodes(nodeIds: Int32Array, coords: Float32Array): void;
  setCells(types: Int32Array, counts: Int32Array, entityIds: Int32Array, flatConn: Int32Array): void;
  setPointScalars(values: Float64Array): void;
  setCellScalars(values: Float64Array): void;
  finish(): void;
  isNull(): boolean;
  points(): Float32Array;
  polys(): Uint32Array;
  lines(): Uint32Array;
  verts(): Uint32Array;
  pointScalars(): Float32Array;
  cellScalars(): Float32Array;
  pointGlobalIds(): Int32Array;
  cellEntityIds(): Int32Array;
  free(): void;
}

interface WasmIsoExtractorHandle {
  setNodes(nodeIds: Int32Array, coords: Float32Array): void;
  addBlock(connectivity: Int32Array): void;
  setField(ids: Int32Array, values: Float64Array): void;
  finish(): void;
  points(): Float32Array;
  triangles(): Uint32Array;
  lines(): Uint32Array;
  is2d(): boolean;
  free(): void;
}

interface WasmVtkResultHandle {
  metaJson(): string;
  coords(): Float32Array;
  blockEntityIds(idx: number): Int32Array;
  blockConnectivity(idx: number): Int32Array;
  fieldValues(idx: number): Float64Array;
  free(): void;
}

interface WasmObjResultHandle {
  metaJson(): string;
  coords(): Float32Array;
  blockEntityIds(idx: number): Int32Array;
  blockConnectivity(idx: number): Int32Array;
  free(): void;
}

interface WasmQuadraticBuilderHandle {
  convertBlock(vtkType: number, connectivity: Int32Array, count: number, stride: number): Int32Array | undefined;
  newIds(): Int32Array;
  parents(): Int32Array;
  midCoords(): Float32Array;
  free(): void;
}

interface WasmGeomMeshHandle {
  qualityBlock(category: number, corners: number, faces: Int32Array, stride: number, connectivity: Int32Array, count: number): Float64Array;
  sizeBlock(category: number, corners: number, faces: Int32Array, stride: number, connectivity: Int32Array, count: number): Float64Array;
  gradation(): Float64Array;
  nodalHByPosition(): Float64Array;
  free(): void;
}

export interface WasmLabelPickResultHandle {
  indices(): Uint32Array;
  xs(): Float32Array;
  ys(): Float32Array;
  occluded(): number;
  free(): void;
}

export interface WasmLabelPickerHandle {
  appendPoints(values: Float32Array | number[]): void;
  pick(
    matrix: Float64Array | number[],
    left: number,
    top: number,
    width: number,
    height: number,
    max_labels: number,
    cell: number,
    nearest_first: boolean,
    texels: Uint8Array | number[],
    depth_width: number,
    depth_height: number,
    depth_scale: number,
    depth_css_height: number,
    eps: number
  ): WasmLabelPickResultHandle;
  free(): void;
}

interface WasmBoundaryFluxHandle {
  addBlock(
    vtkType: number,
    name: string,
    count: number,
    stride: number,
    entityIds: Int32Array,
    connectivity: Int32Array
  ): void;
  finish(): void;
  errorMessage(): string;
  resultJson(): string;
  fieldIds(): Int32Array;
  fieldValues(): Float64Array;
  free(): void;
}

interface WasmElementMeasuresHandle {
  addBlock(
    vtkType: number,
    count: number,
    stride: number,
    entityIds: Int32Array,
    connectivity: Int32Array
  ): void;
  finish(): void;
  resultJson(): string;
  entityIds(): Int32Array;
  measureValues(): Float64Array;
  free(): void;
}

interface WasmRemeshRebuildHandle {
  addHarvestCat(cat: number, conn: Int32Array, refs: Int32Array): void;
  finish(): void;
  resultJson(): string;
  blockEntityIds(index: number): Int32Array;
  blockConnectivity(index: number): Int32Array;
  partNodeIds(index: number): Int32Array;
  partElementIds(index: number): Int32Array;
  partConditionIds(index: number): Int32Array;
  partGeometryIds(index: number): Int32Array;
  mmgPartNodeIds(index: number): Int32Array;
  mmgPartElementIds(index: number): Int32Array;
  mmgPartConditionIds(index: number): Int32Array;
  mmgPartGeometryIds(index: number): Int32Array;
  free(): void;
}

interface WasmRemeshStageHandle {
  addPart(
    path: string,
    elementIds: Int32Array,
    conditionIds: Int32Array,
    geometryIds: Int32Array
  ): void;
  addBlock(
    kind: number,
    name: string,
    vtkType: number,
    count: number,
    stride: number,
    entityIds: Int32Array,
    connectivity: Int32Array
  ): void;
  finish(): void;
  resultJson(): string;
  coords(): Float64Array;
  origIds(): Int32Array;
  catConn(cat: number): Int32Array;
  catRefs(cat: number): Int32Array;
  edgeSizes(): Float64Array;
  free(): void;
}

interface WasmMergeMeshHandle {
  addBaseBlock(kind: number, entityIds: Int32Array): void;
  addBaseField(
    ids: Int32Array,
    values: Float64Array,
    hasFixed: boolean,
    fixed: Uint8Array
  ): void;
  beginSource(nodeIds: Int32Array, coords: Float32Array): void;
  sourceNodeOffset(): number;
  enableGroupUnion(enabled: boolean): void;
  addGroupConstraintIds(ids: Int32Array): void;
  setPropertyMap(from: Int32Array, to: Int32Array): void;
  addSourceBlock(
    kind: number,
    entityIds: Int32Array,
    connectivity: Int32Array,
    hasPropertyIds: boolean,
    propertyIds: Int32Array
  ): void;
  lastBlockEntityIds(): Int32Array;
  lastBlockConnectivity(): Int32Array;
  lastBlockPropertyIds(): Int32Array;
  sourceUnmappedPropertyIds(): Int32Array;
  sourceNodeIds(): Int32Array;
  sourceKindIds(kind: number): Int32Array;
  groupNodeIds(): Int32Array;
  groupKindIds(kind: number): Int32Array;
  groupConstraintIds(): Int32Array;
  addSourceField(
    kind: number,
    ids: Int32Array,
    values: Float64Array,
    hasFixed: boolean,
    fixed: Uint8Array,
    mergeTarget: number
  ): void;
  offsetPart(
    nodeIds: Int32Array,
    elementIds: Int32Array,
    conditionIds: Int32Array,
    geometryIds: Int32Array,
    constraintIds: Int32Array,
    constraintOffset: number
  ): void;
  lastPartNodeIds(): Int32Array;
  lastPartElementIds(): Int32Array;
  lastPartConditionIds(): Int32Array;
  lastPartGeometryIds(): Int32Array;
  lastPartConstraintIds(): Int32Array;
  finish(): void;
  nodeIds(): Int32Array;
  coords(): Float32Array;
  boundsMin(): Float64Array;
  boundsMax(): Float64Array;
  fieldIds(index: number): Int32Array;
  fieldValues(index: number): Float64Array;
  fieldFixed(index: number): Uint8Array;
  fieldHasFixed(index: number): boolean;
  free(): void;
}

interface WasmAleQualityHandle {
  beginFrame(
    nodeCount: number,
    nodeIds: Int32Array,
    coords: Float32Array,
    fieldComponents: number,
    fieldIds: Int32Array,
    fieldValues: Float64Array
  ): void;
  addBlock(
    vtkType: number,
    count: number,
    stride: number,
    entityIds: Int32Array,
    connectivity: Int32Array
  ): void;
  finishFrame(): void;
  resultJson(): string;
  free(): void;
}

interface WasmDefaultSphereRadiusHandle {
  addBlock(count: number, connectivity: Int32Array): void;
  finish(): void;
  result(): number;
  free(): void;
}

interface WasmSphereStatsHandle {
  addBlock(
    count: number,
    entityIds: Int32Array,
    connectivity: Int32Array
  ): void;
  finish(): void;
  blockCount(): number;
  cells(): number;
  withRadius(): number;
  radiusMin(): number;
  radiusMax(): number;
  free(): void;
}

interface WasmFrequencyPeakHandle {
  disp(): number;
  accel(): number;
  hasPhase(): boolean;
  phaseRad(): number;
  free(): void;
}

interface WasmBeamStatsHandle {
  addProperty(id: number, area: number): void;
  addBlock(
    isElements: boolean,
    count: number,
    entityIds: Int32Array,
    hasPropertyIds: boolean,
    propertyIds: Int32Array
  ): void;
  finish(): void;
  blockCount(): number;
  cells(): number;
  withSection(): number;
  elementsWithSection(): number;
  radiusMin(): number;
  radiusMax(): number;
  free(): void;
}

interface WasmBeamSegmentsHandle {
  addProperty(id: number, area: number): void;
  addBlock(
    count: number,
    stride: number,
    entityIds: Int32Array,
    hasPropertyIds: boolean,
    connectivity: Int32Array,
    propertyIds: Int32Array
  ): void;
  centers(): Float32Array;
  axes(): Float32Array;
  radii(): Float32Array;
  count(): number;
  skipped(): number;
  free(): void;
}

interface WasmExplodeHandle {
  setPartIds(partIndex: number, kind: number, ids: Int32Array): void;
  addBlock(
    kind: number,
    count: number,
    stride: number,
    entityIds: Int32Array,
    connectivity: Int32Array
  ): void;
  addNodalField(
    components: number,
    ids: Int32Array,
    values: Float64Array,
    hasFixed: boolean,
    fixed: Uint8Array
  ): void;
  compute(): void;
  liveCount(): number;
  separation(): number;
  unseparableJson(): string;
  nodeIds(): Int32Array;
  coords(): Float32Array;
  boundsMin(): Float64Array;
  boundsMax(): Float64Array;
  blockConnectivity(index: number): Int32Array;
  fieldIds(index: number): Int32Array;
  fieldValues(index: number): Float64Array;
  fieldFixed(index: number): Uint8Array;
  free(): void;
}

interface WasmDeformOutlineHandle {
  lines(): Uint32Array;
  segments(): number;
  truncated(): boolean;
  skippedCells(): number;
  free(): void;
}

interface WasmShellSlabHandle {
  addCells(
    cornerCounts: Uint8Array,
    corners: Int32Array,
    thicknesses: Float64Array,
    offsets: Float64Array
  ): void;
  points(): Float32Array;
  polys(): Uint32Array;
  skipped(): number;
  free(): void;
}

interface WasmShellCellsHandle {
  addProperty(id: number, thickness: number, offset: number): void;
  addBlock(
    blockOrdinal: number,
    count: number,
    stride: number,
    cornerCount: number,
    entityIds: Int32Array,
    hasPropertyIds: boolean,
    connectivity: Int32Array,
    propertyIds: Int32Array
  ): void;
  blockOrdinals(): Uint32Array;
  cellIndices(): Uint32Array;
  entityIds(): Int32Array;
  corners(): Int32Array;
  normals(): Float64Array;
  thicknesses(): Float64Array;
  offsets(): Float64Array;
  skipped(): number;
  free(): void;
}

interface WasmFeatureNormalsHandle {
  ok(): boolean;
  points(): Float32Array;
  polys(): Uint32Array;
  normals(): Float32Array;
  pointSource(): Uint32Array;
  splitCount(): number;
  free(): void;
}

interface WasmDetectLatticeHandle {
  ok(): boolean;
  dims(): Uint32Array;
  origin(): Float64Array;
  spacing(): Float64Array;
  addField(ids: Int32Array, values: Float64Array): boolean;
  scalarValues(index: number): Float32Array;
  scalarRange(index: number): Float64Array;
  free(): void;
}

interface WasmBeamDrawingHandle {
  addProperty(id: number, area: number, i22: number, i33: number, shape: number): void;
  addBlock(
    count: number,
    stride: number,
    entityIds: Int32Array,
    hasPropertyIds: boolean,
    connectivity: Int32Array,
    propertyIds: Int32Array
  ): void;
  centers(): Float32Array;
  axes(): Float32Array;
  profileShape(): Uint8Array;
  profileH(): Float64Array;
  profileW(): Float64Array;
  profileEquivalent(): Uint8Array;
  equivalent(): number;
  skipped(): number;
  free(): void;
}

interface WasmBeamLocalAxesHandle {
  addProperty(id: number, angle: number): void;
  addBlock(
    blockOrdinal: number,
    isElements: boolean,
    count: number,
    stride: number,
    entityIds: Int32Array,
    hasPropertyIds: boolean,
    connectivity: Int32Array,
    propertyIds: Int32Array
  ): void;
  x(): Float32Array;
  y(): Float32Array;
  z(): Float32Array;
  orderBlock(): Uint32Array;
  orderIndex(): Uint32Array;
  unresolvable(): number;
  free(): void;
}

interface WasmDefaultBeamRadiusHandle {
  addBlock(count: number, stride: number, connectivity: Int32Array): void;
  finish(): void;
  result(): number;
  free(): void;
}

interface WasmFormulaSelectHandle {
  addField(
    variable: string,
    components: number,
    ids: Int32Array,
    values: Float64Array
  ): void;
  addGlobal(name: string, value: number): void;
  addBlock(
    kind: number,
    count: number,
    stride: number,
    entityIds: Int32Array,
    connectivity: Int32Array
  ): void;
  finish(): void;
  nodeIds(): Int32Array;
  elementIds(): Int32Array;
  conditionIds(): Int32Array;
  geometryIds(): Int32Array;
  free(): void;
}

interface WasmSetElementRadiusHandle {
  addBlock(entityIds: Int32Array): void;
  finish(): void;
  resultJson(): string;
  ids(): Int32Array;
  values(): Float64Array;
  free(): void;
}

interface WasmFieldConvertUnitsHandle {
  ids(): Int32Array;
  values(): Float64Array;
  free(): void;
}

interface WasmThresholdCellsHandle {
  addBlock(
    kind: number,
    count: number,
    stride: number,
    entityIds: Int32Array,
    connectivity: Int32Array
  ): void;
  finish(): void;
  elementIds(): Int32Array;
  conditionIds(): Int32Array;
  free(): void;
}

interface WasmTemporalStatsHandle {
  addFrame(
    components: number,
    time: number,
    weight: number,
    ids: Int32Array,
    values: Float64Array
  ): void;
  finish(framesProcessed: number, missingFieldFrames: number): void;
  resultJson(): string;
  ids(): Int32Array;
  minValues(): Float64Array;
  maxValues(): Float64Array;
  timeOfMaxValues(): Float64Array;
  meanValues(): Float64Array;
  stdValues(): Float64Array;
  rmsValues(): Float64Array;
  gapsValues(): Float64Array;
  free(): void;
}

interface WasmLoadCaseTargetHandle {
  addSource(ids: Int32Array, values: Float64Array, factor: number): void;
  finish(): void;
  resultJson(): string;
  values(): Float64Array;
  governing(): Float64Array;
  free(): void;
}

interface WasmFieldHistogramHandle {
  resultJson(): string;
  edges(): Float64Array;
  counts(): Float64Array;
  free(): void;
}

interface WasmConditionFieldHandle {
  conditionedValues(): Float64Array;
  statsValues(): Float64Array;
  reportJson(): string;
  free(): void;
}

interface WasmPlyFailureHandle {
  finish(): void;
  maxValues(ply: number): Float64Array;
  twaiwuValues(ply: number): Float64Array;
  reserveValues(ply: number): Float64Array;
  free(): void;
}

interface WasmLimitCheckHandle {
  addSmpAllowable(
    allow: number,
    nodeIds: Int32Array,
    elementIds: Int32Array,
    conditionIds: Int32Array,
    geometryIds: Int32Array
  ): void;
  addBlock(
    blockKind: number,
    count: number,
    stride: number,
    entityIds: Int32Array,
    connectivity: Int32Array,
    propertyIds: Int32Array
  ): void;
  finish(): void;
  resultJson(): string;
  safetyFactors(): Float64Array;
  utilisations(): Float64Array;
  free(): void;
}

interface WasmCellInversionHandle {
  addBlock(
    kind: string,
    vtkType: number,
    count: number,
    stride: number,
    entityIds: Int32Array,
    connectivity: Int32Array
  ): void;
  finish(): void;
  resultJson(): string;
  free(): void;
}

interface WasmApplyDisplacementHandle {
  finish(): void;
  resultJson(): string;
  coords(): Float32Array;
  boundsMin(): Float64Array;
  boundsMax(): Float64Array;
  free(): void;
}

interface WasmTransformFieldHandle {
  setField(ids: Int32Array, values: Float64Array): void;
  addBlock(
    blockKind: number,
    count: number,
    stride: number,
    entityIds: Int32Array,
    connectivity: Int32Array
  ): void;
  finish(): void;
  resultJson(): string;
  values(): Float64Array;
  free(): void;
}

interface WasmTransformCoordsHandle {
  finish(): void;
  coords(): Float32Array;
  boundsMin(): Float64Array;
  boundsMax(): Float64Array;
  free(): void;
}

interface WasmLinearizeHandle {
  setConstraints(json: string): void;
  addBlock(
    vtkType: number,
    count: number,
    stride: number,
    connectivity: Int32Array
  ): void;
  addPart(nodeIds: Int32Array): void;
  addField(
    components: number,
    ids: Int32Array,
    values: Float64Array,
    hasFixed: boolean,
    fixed: Uint8Array
  ): void;
  finish(): void;
  resultJson(): string;
  constraintsJson(): string;
  nodeIds(): Int32Array;
  coords(): Float32Array;
  blockConnectivity(index: number): Int32Array;
  fieldIds(index: number): Int32Array;
  fieldValues(index: number): Float64Array;
  fieldFixed(index: number): Uint8Array;
  free(): void;
}

interface WasmDeleteSubModelPartHandle {
  setConstraints(json: string): void;
  addBlock(
    kind: string,
    count: number,
    stride: number,
    entityIds: Int32Array,
    connectivity: Int32Array,
    hasPropertyIds: boolean,
    propertyIds: Int32Array
  ): void;
  addPart(
    nodeIds: Int32Array,
    elementIds: Int32Array,
    conditionIds: Int32Array,
    geometryIds: Int32Array,
    constraintIds: Int32Array,
    deleted: boolean
  ): void;
  addField(
    kind: number,
    components: number,
    ids: Int32Array,
    values: Float64Array,
    hasFixed: boolean,
    fixed: Uint8Array
  ): void;
  finish(): void;
  resultJson(): string;
  constraintsJson(): string;
  nodeIds(): Int32Array;
  coords(): Float32Array;
  blockEntityIds(index: number): Int32Array;
  blockPropertyIds(index: number): Int32Array;
  blockConnectivity(index: number): Int32Array;
  fieldIds(index: number): Int32Array;
  fieldValues(index: number): Float64Array;
  fieldFixed(index: number): Uint8Array;
  partConstraintIds(index: number): Int32Array;
  free(): void;
}

interface WasmSelectCellsHandle {
  setConstraints(json: string): void;
  setKeep(kind: number, ids: Int32Array): void;
  setDead(kind: number, ids: Int32Array): void;
  addBlock(
    kind: string,
    name: string,
    vtkType: number,
    count: number,
    stride: number,
    entityIds: Int32Array,
    connectivity: Int32Array,
    hasPropertyIds: boolean,
    propertyIds: Int32Array
  ): void;
  addPart(
    nodeIds: Int32Array,
    elementIds: Int32Array,
    conditionIds: Int32Array,
    geometryIds: Int32Array,
    constraintIds: Int32Array
  ): void;
  addField(
    kind: number,
    components: number,
    ids: Int32Array,
    values: Float64Array,
    hasFixed: boolean,
    fixed: Uint8Array
  ): void;
  finish(): void;
  resultJson(): string;
  constraintsJson(): string;
  nodeIds(): Int32Array;
  coords(): Float32Array;
  blockEntityIds(index: number): Int32Array;
  blockPropertyIds(index: number): Int32Array;
  blockConnectivity(index: number): Int32Array;
  fieldIds(index: number): Int32Array;
  fieldValues(index: number): Float64Array;
  fieldFixed(index: number): Uint8Array;
  partNodeIds(index: number): Int32Array;
  partElementIds(index: number): Int32Array;
  partConditionIds(index: number): Int32Array;
  partGeometryIds(index: number): Int32Array;
  partConstraintIds(index: number): Int32Array;
  free(): void;
}

interface WasmCropMeshHandle {
  setConstraints(json: string): void;
  addBlock(
    kind: string,
    name: string,
    vtkType: number,
    count: number,
    stride: number,
    entityIds: Int32Array,
    connectivity: Int32Array,
    hasPropertyIds: boolean,
    propertyIds: Int32Array
  ): void;
  addPart(
    nodeIds: Int32Array,
    elementIds: Int32Array,
    conditionIds: Int32Array,
    geometryIds: Int32Array,
    constraintIds: Int32Array
  ): void;
  addField(
    kind: number,
    components: number,
    ids: Int32Array,
    values: Float64Array,
    hasFixed: boolean,
    fixed: Uint8Array
  ): void;
  finish(): void;
  resultJson(): string;
  constraintsJson(): string;
  nodeIds(): Int32Array;
  coords(): Float32Array;
  blockEntityIds(index: number): Int32Array;
  blockPropertyIds(index: number): Int32Array;
  blockConnectivity(index: number): Int32Array;
  fieldIds(index: number): Int32Array;
  fieldValues(index: number): Float64Array;
  fieldFixed(index: number): Uint8Array;
  partNodeIds(index: number): Int32Array;
  partElementIds(index: number): Int32Array;
  partConditionIds(index: number): Int32Array;
  partGeometryIds(index: number): Int32Array;
  partConstraintIds(index: number): Int32Array;
  free(): void;
}

interface WasmRemoveOrphanNodesHandle {
  addBlock(connectivity: Int32Array): void;
  addPart(nodeIds: Int32Array): void;
  setConstraintNodes(ids: Int32Array): void;
  addField(
    components: number,
    ids: Int32Array,
    values: Float64Array,
    hasFixed: boolean,
    fixed: Uint8Array
  ): void;
  finish(): void;
  resultJson(): string;
  nodeIds(): Int32Array;
  coords(): Float32Array;
  fieldIds(index: number): Int32Array;
  fieldValues(index: number): Float64Array;
  fieldFixed(index: number): Uint8Array;
  free(): void;
}

interface WasmCollapseSliversHandle {
  setConstraints(json: string): void;
  addBlock(
    kind: string,
    name: string,
    vtkType: number,
    count: number,
    stride: number,
    entityIds: Int32Array,
    connectivity: Int32Array,
    hasPropertyIds: boolean,
    propertyIds: Int32Array
  ): void;
  addPart(nodeIds: Int32Array, constraintIds: Int32Array): void;
  addField(
    kind: number,
    components: number,
    ids: Int32Array,
    values: Float64Array,
    hasFixed: boolean,
    fixed: Uint8Array
  ): void;
  finish(): void;
  resultJson(): string;
  blockConnectivity(index: number): Int32Array;
  blockEntityIds(index: number): Int32Array;
  blockPropertyIds(index: number): Int32Array;
  fieldIds(index: number): Int32Array;
  fieldValues(index: number): Float64Array;
  fieldFixed(index: number): Uint8Array;
  constraintsJson(): string;
  partNodeIds(index: number): Int32Array;
  partConstraintIds(index: number): Int32Array;
  nodeIds(): Int32Array;
  coords(): Float32Array;
  boundsMin(): Float64Array;
  boundsMax(): Float64Array;
  repFrom(): Int32Array;
  repTo(): Int32Array;
  free(): void;
}

interface WasmRenumberHandle {
  setConstraints(json: string): void;
  addBlock(kind: number, entityIds: Int32Array, connectivity: Int32Array): void;
  addPart(
    nodeIds: Int32Array,
    elementIds: Int32Array,
    conditionIds: Int32Array,
    geometryIds: Int32Array,
    constraintIds: Int32Array
  ): void;
  addField(
    kind: number,
    components: number,
    ids: Int32Array,
    values: Float64Array,
    hasFixed: boolean,
    fixed: Uint8Array
  ): void;
  finish(): void;
  resultJson(): string;
  constraintsJson(): string;
  nodeIds(): Int32Array;
  blockEntityIds(index: number): Int32Array;
  blockConnectivity(index: number): Int32Array;
  fieldIds(index: number): Int32Array;
  fieldValues(index: number): Float64Array;
  fieldFixed(index: number): Uint8Array;
  partNodeIds(index: number): Int32Array;
  partElementIds(index: number): Int32Array;
  partConditionIds(index: number): Int32Array;
  partGeometryIds(index: number): Int32Array;
  partConstraintIds(index: number): Int32Array;
  free(): void;
}

interface WasmRefineSelectiveHandle extends WasmRefineUniformHandle {
  setSelection(
    elements: Int32Array,
    conditions: Int32Array,
    geometries: Int32Array
  ): void;
  nextSelected(kindIndex: number): Int32Array;
}

interface WasmMergeNodesHandle {
  setConstraints(json: string): void;
  addBlock(connectivity: Int32Array): void;
  addPart(nodeIds: Int32Array): void;
  addField(
    components: number,
    ids: Int32Array,
    values: Float64Array,
    hasFixed: boolean,
    fixed: Uint8Array
  ): void;
  finish(): void;
  resultJson(): string;
  constraintsJson(): string;
  nodeIds(): Int32Array;
  coords(): Float32Array;
  blockConnectivity(index: number): Int32Array;
  fieldIds(index: number): Int32Array;
  fieldValues(index: number): Float64Array;
  fieldFixed(index: number): Uint8Array;
  partNodeIds(index: number): Int32Array;
  free(): void;
}

interface WasmRefineUniformHandle {
  addBlock(
    kind: string,
    name: string,
    vtkType: number,
    count: number,
    stride: number,
    entityIds: Int32Array,
    connectivity: Int32Array,
    hasPropertyIds: boolean,
    propertyIds: Int32Array
  ): void;
  addPart(
    nodeIds: Int32Array,
    elementIds: Int32Array,
    conditionIds: Int32Array,
    geometryIds: Int32Array
  ): void;
  addField(
    kind: string,
    variable: string,
    components: number,
    ids: Int32Array,
    values: Float64Array
  ): void;
  finish(): void;
  errorMessage(): string;
  resultJson(): string;
  nodeIds(): Int32Array;
  coords(): Float32Array;
  blockEntityIds(index: number): Int32Array;
  blockConnectivity(index: number): Int32Array;
  blockPropertyIds(index: number): Int32Array;
  fieldIds(index: number): Int32Array;
  fieldValues(index: number): Float64Array;
  greenIds(index: number): Int32Array;
  partNodeIds(index: number): Int32Array;
  partElementIds(index: number): Int32Array;
  partConditionIds(index: number): Int32Array;
  partGeometryIds(index: number): Int32Array;
  free(): void;
}

interface WasmFieldCalcHandle {
  addBlock(
    kind: string,
    count: number,
    stride: number,
    entityIds: Int32Array,
    connectivity: Int32Array
  ): void;
  addField(
    variable: string,
    components: number,
    ids: Int32Array,
    values: Float64Array
  ): void;
  finish(): void;
  ids(): Int32Array;
  values(): Float64Array;
  free(): void;
}

interface WasmAverageFieldHandle {
  addBlock(
    kind: string,
    count: number,
    stride: number,
    entityIds: Int32Array,
    connectivity: Int32Array
  ): void;
  finish(): void;
  ids(): Int32Array;
  values(): Float64Array;
  free(): void;
}

interface WasmNodalFieldSampleHandle {
  addBlock(index: number, connectivity: Int32Array): void;
  finish(): void;
  errorMessage(): string;
  values(): Float64Array;
  covered(): Uint8Array;
  free(): void;
}

interface WasmRemeshFieldsHandle {
  addSourceBlock(
    kind: string,
    vtkType: number,
    count: number,
    stride: number,
    entityIds: Int32Array,
    connectivity: Int32Array
  ): void;
  addTargetBlock(
    kind: string,
    count: number,
    stride: number,
    entityIds: Int32Array,
    connectivity: Int32Array
  ): void;
  addField(
    kind: string,
    variable: string,
    components: number,
    ids: Int32Array,
    values: Float64Array
  ): void;
  finish(): void;
  resultJson(): string;
  fieldIds(index: number): Int32Array;
  fieldValues(index: number): Float64Array;
  free(): void;
}

interface WasmStressLinearizationHandle {
  addBlock(index: number, connectivity: Int32Array): void;
  finish(): void;
  errorMessage(): string;
  reportJson(): string;
  sampleData(): Float64Array;
  free(): void;
}

interface WasmParticleTracerHandle {
  beginFrame(
    slot: number,
    time: number,
    nodeIds: Int32Array,
    coords: Float32Array,
    fieldComponents: number,
    fieldIds: Int32Array,
    fieldValues: Float64Array,
    blocksJson: string
  ): void;
  addBlock(slot: number, index: number, connectivity: Int32Array): void;
  finishFrame(slot: number): string;
  advanceFrame(): void;
  initPathline(seeds: Float64Array, t0: number): void;
  stepPathline(tCur: number, tNext: number, dt: number): void;
  collectPathline(): void;
  initStreakline(seeds: Float64Array, tStart: number, tEnd: number, releaseCount: number): void;
  stepStreakline(tCur: number, tNext: number, dt: number): void;
  collectStreakline(lastT: number): void;
  lineCount(): number;
  lineSeedIndex(index: number): number;
  lineTermination(index: number): number;
  linePoints(index: number): Float64Array;
  lineReleaseTime(index: number): Float64Array;
  lineAge(index: number): Float64Array;
  lineSpeed(index: number): Float64Array;
  lineVelocity(index: number): Float64Array;
  free(): void;
}

interface WasmStreamlineTracerHandle {
  addBlock(index: number, connectivity: Int32Array): void;
  finish(): void;
  errorMessage(): string;
  traceSeed(sign: number, sx: number, sy: number, sz: number): number;
  lastTermination(): number;
  linePoints(): Float64Array;
  lineSpeed(): Float64Array;
  lineVelocity(): Float64Array;
  lineArclength(): Float64Array;
  free(): void;
}

interface WasmPredictionCompareHandle {
  resultJson(): string;
  free(): void;
}

interface WasmFlowBalanceHandle {
  addBlock(index: number, entityIds: Int32Array, connectivity: Int32Array): void;
  addPart(index: number, elementIds: Int32Array, conditionIds: Int32Array): void;
  addField(role: number, components: number, ids: Int32Array, values: Float64Array): void;
  setPolyhedra(
    count: number,
    nodes: Int32Array,
    faceOffsets: Int32Array,
    cellOffsets: Int32Array,
    childOffsets: Int32Array,
    childIds: Int32Array
  ): void;
  finish(): void;
  errorMessage(): string;
  dimension(): number;
  measure(): number;
  excludedMeasure(): number;
  incomplete(): boolean;
  warningsJson(): string;
  sampleCount(): number;
  sampleConditionIds(): Int32Array;
  sampleNodes(): Int32Array;
  sampleShape(): Float64Array;
  samplePositions(): Float64Array;
  sampleNormals(): Float64Array;
  sampleWeights(): Float64Array;
  reportJson(): string;
  free(): void;
}

interface WasmSolidSectionResultantHandle {
  addPart(pathId: number, elementIds: Int32Array): void;
  addBlock(vtkType: number, count: number, stride: number, entityIds: Int32Array, connectivity: Int32Array): void;
  finish(): void;
  errorMessage(): string;
  resultJson(): string;
  free(): void;
}

interface WasmPlaneCutHandle {
  addBlock(vtkType: number, count: number, stride: number, entityIds: Int32Array, connectivity: Int32Array): void;
  finish(): void;
  points(): Float32Array;
  polys(): Uint32Array;
  polyCount(): number;
  cellIds(): Int32Array;
  edgeNodeA(): Int32Array;
  edgeNodeB(): Int32Array;
  edgeT(): Float32Array;
  free(): void;
}

interface WasmSectionResultantHandle {
  addPart(pathId: number, elementIds: Int32Array): void;
  addBlock(count: number, stride: number, entityIds: Int32Array, connectivity: Int32Array): void;
  finish(): void;
  resultJson(): string;
  free(): void;
}

interface WasmRevolvedIntegrateHandle {
  addPart(index: number, elementIds: Int32Array, conditionIds: Int32Array): void;
  addField(kind: number, variable: string, components: number, ids: Int32Array, values: Float64Array): void;
  addBlock(index: number, entityIds: Int32Array, connectivity: Int32Array): void;
  finish(): void;
  resultJson(): string;
  free(): void;
}

interface WasmCompareFieldHandle {
  resultJson(): string;
  free(): void;
}

interface WasmMeshCompareHandle {
  addBlock(side: number, index: number, entityIds: Int32Array, connectivity: Int32Array): void;
  addPart(
    side: number,
    index: number,
    nodeIds: Int32Array,
    elementIds: Int32Array,
    conditionIds: Int32Array,
    geometryIds: Int32Array,
    constraintIds: Int32Array
  ): void;
  finish(): void;
  resultJson(): string;
  free(): void;
}

interface WasmStressErrorHandle {
  addPart(groupId: number, elementIds: Int32Array): void;
  addBlock(name: string, stride: number, count: number, entityIds: Int32Array, propertyIds: Int32Array, connectivity: Int32Array): void;
  finish(): void;
  elementIds(): Int32Array;
  values(): Float64Array;
  flaggedIds(): Int32Array;
  relativeErrorPercent(): number;
  energyError(): number;
  strainEnergyNorm(): number;
  numEvaluated(): number;
  numSkipped(): number;
  free(): void;
}

interface WasmPolyhedronDecomposeHandle {
  tets(): Int32Array;
  tetRow(): Int32Array;
  addedPoints(): Float64Array;
  addedParentsFlat(): Int32Array;
  addedParentOffsets(): Int32Array;
  skippedRows(): number;
  free(): void;
}

interface WasmSimplexifyHandle {
  addBlock(index: number, entityIds: Int32Array, propertyIds: Int32Array, connectivity: Int32Array): void;
  splitCells(): number;
  producedSimplices(): number;
  blockMetaJson(): string;
  skippedJson(): string;
  blockEntityIds(index: number): Int32Array;
  blockPropertyIds(index: number): Int32Array;
  blockConnectivity(index: number): Int32Array;
  replicateIds(kind: number, ids: Int32Array): Int32Array;
  replicateField(kind: number, components: number, ids: Int32Array, values: Float64Array): number;
  fieldIds(index: number): Int32Array;
  fieldValues(index: number): Float64Array;
  free(): void;
}

interface WasmTensorInvariantsHandle {
  setField(ids: Int32Array, values: Float64Array): void;
  addBlock(blockKind: number, count: number, stride: number, entityIds: Int32Array, connectivity: Int32Array): void;
  finish(): void;
  invariantBuffer(k: number): Float64Array;
  cylindricalBuffer(): Float64Array;
  glyphPoints(): Float32Array;
  glyphAxes(): Float32Array;
  glyphValues(): Float32Array;
  glyphCount(): number;
  free(): void;
}

interface WasmConnectedComponentsHandle {
  addBlock(count: number, stride: number, entityIds: Int32Array, connectivity: Int32Array): void;
  finish(fragmentFraction: number): void;
  componentsJson(): string;
  elementIds(): Int32Array;
  looseNodes(): number;
  free(): void;
}

interface WasmPartMeasuresHandle {
  addBlock(kind: number, vtkType: number, count: number, stride: number, entityIds: Int32Array, connectivity: Int32Array): void;
  addPart(index: number, elementIds: Int32Array, conditionIds: Int32Array, geometryIds: Int32Array): void;
  finish(): void;
  resultJson(): string;
  free(): void;
}

interface WasmMeshNormalsHandle {
  addBlock(vtkType: number, count: number, stride: number, entityIds: Int32Array, connectivity: Int32Array): void;
  finish(): void;
  centroids(): Float64Array;
  normals(): Float64Array;
  inconsistentIds(): Int32Array;
  statsJson(): string;
  free(): void;
}

interface WasmSurfaceTrisHandle {
  addBlock(volume: boolean, corners: number, faces: Int32Array, stride: number, connectivity: Int32Array, count: number): void;
  finish(volumeOnly: boolean): Uint32Array;
  free(): void;
}

interface WasmSurfaceDefectsHandle {
  addBlock(corners: number, stride: number, connectivity: Int32Array, count: number): void;
  faceCount(): number;
  boundaryEdges(): Int32Array;
  nonManifoldEdges(): Int32Array;
  inconsistentFaces(): Uint32Array;
  degenerateFaces(): Uint32Array;
  free(): void;
}

export interface WasmModalMassHandle {
  entries(): Float64Array;
  block(ids: Int32Array, conn: Int32Array, stride: number, corners: number, tets: Uint32Array, densities: Float64Array): boolean;
  finish(): number;
  project(ids: Int32Array, values: Float64Array, width: number): Float64Array;
  free(): void;
}

export interface WasmLabelPickerCtor {
  new (points: Float32Array): WasmLabelPickerHandle;
  withCapacity(capacity: number): WasmLabelPickerHandle;
}

export interface MdpaWasmModule {
  /** ASCII `<DataArray>` decoder; undefined when a token needs JS `Number`. Absent in older builds. */
  parseAsciiNumbers?: (bytes: Uint8Array) => Float64Array | undefined;
  WasmModalMass?: new (ids: Int32Array, coords: Float32Array, elements: number, recordOrder: boolean) => WasmModalMassHandle;
  nearestGauss?: (coords: Float32Array, queries: Float64Array) => Int32Array;
  /** ALE temporal element-quality builder (roadmap item 87 follow-up); absent in older builds. */
  WasmAleQuality?: new () => WasmAleQualityHandle;
  /** Threshold cell-selection builder (roadmap item 87 follow-up); absent in older builds. */
  WasmThresholdCells?: new (
    metaJson: string,
    components: number,
    lo: number,
    hi: number,
    fieldIds: Int32Array,
    fieldValues: Float64Array
  ) => WasmThresholdCellsHandle;
  /** Streaming temporal field-statistics accumulator (roadmap item 87 follow-up); absent in older builds. */
  WasmTemporalStats?: new (metaJson: string) => WasmTemporalStatsHandle;
  /** Field global-reduction kernel (roadmap item 87 follow-up); absent in older builds. */
  reduceFieldValues?: (
    rows: number,
    components: number,
    values: Float64Array,
    reduction: string
  ) => number;
  /** Load-case geometry FNV-1a hash (roadmap item 87 follow-up); absent in older builds. */
  meshGeometryHash?: (
    nodeCount: number,
    nodeIds: Int32Array,
    coords: Float32Array
  ) => string;
  /** Load-case combination/envelope target builder (roadmap item 87 follow-up); absent in older builds. */
  WasmLoadCaseTarget?: new (
    metaJson: string,
    refIds: Int32Array
  ) => WasmLoadCaseTargetHandle;
  /** Boundary flux recovery kernel (roadmap item 87 follow-up); absent in older builds. */
  WasmBoundaryFlux?: new (
    metaJson: string,
    nodeIds: Int32Array,
    coords: Float32Array,
    conditionIds: Int32Array,
    loadIds: Int32Array,
    loadValues: Float64Array
  ) => WasmBoundaryFluxHandle;
  /** Per-element length/area/volume measures builder (roadmap item 87 follow-up); absent in older builds. */
  WasmElementMeasures?: new (
    metaJson: string,
    nodeIds: Int32Array,
    coords: Float32Array
  ) => WasmElementMeasuresHandle;
  /** MMG harvest regrouping/rebuild builder (roadmap item 87 follow-up); absent in older builds. */
  WasmRemeshRebuild?: new (metaJson: string) => WasmRemeshRebuildHandle;
  /** MMG staging + local-edge-size builder (roadmap item 87 follow-up); absent in older builds. */
  WasmRemeshStage?: new (
    metaJson: string,
    nodeIds: Int32Array,
    coords: Float32Array,
    diag: number
  ) => WasmRemeshStageHandle;
  /** No-weld multi-mesh merge builder (roadmap item 87 follow-up); absent in older builds. */
  WasmMergeMesh?: new (
    baseNodeIds: Int32Array,
    baseCoords: Float32Array
  ) => WasmMergeMeshHandle;
  /** Default sphere/particle display-radius builder (roadmap item 87 follow-up); absent in older builds. */
  WasmDefaultSphereRadius?: new (
    nodeCount: number,
    nodeIds: Int32Array,
    coords: Float32Array,
    minX: number,
    minY: number,
    minZ: number,
    maxX: number,
    maxY: number,
    maxZ: number
  ) => WasmDefaultSphereRadiusHandle;
  /** Sphere/particle block statistics builder (roadmap item 87 follow-up); absent in older builds. */
  WasmSphereStats?: new (
    metaJson: string,
    fieldIds: Int32Array,
    fieldValues: Float64Array
  ) => WasmSphereStatsHandle;
  /** Frequency-response peak evaluator (roadmap item 87 follow-up); absent in older builds. */
  WasmFrequencyPeak?: new (
    metaJson: string,
    omega: number,
    reIds: Int32Array,
    reValues: Float64Array,
    imIds: Int32Array,
    imValues: Float64Array,
    phaseIds: Int32Array,
    phaseValues: Float64Array,
    scopeIds: Int32Array
  ) => WasmFrequencyPeakHandle;
  /** Beam/line section statistics builder (roadmap item 87 follow-up); absent in older builds. */
  WasmBeamStats?: new (
    metaJson: string,
    fieldIds: Int32Array,
    fieldValues: Float64Array
  ) => WasmBeamStatsHandle;
  /** Beam/line glyph segment builder (roadmap item 87 follow-up); absent in older builds. */
  WasmBeamSegments?: new (
    metaJson: string,
    fallbackRadius: number,
    nodeCount: number,
    nodeIds: Int32Array,
    coords: Float32Array,
    fieldIds: Int32Array,
    fieldValues: Float64Array
  ) => WasmBeamSegmentsHandle;
  /** Exploded-view model expander (roadmap item 87 follow-up); absent in older builds. */
  WasmExplode?: new (
    metaJson: string,
    nodeCount: number,
    nodeIds: Int32Array,
    coords: Float32Array
  ) => WasmExplodeHandle;
  /** Undeformed outline edge extractor (roadmap item 87 follow-up); absent in older builds. */
  WasmDeformOutline?: new (
    cellTypes: Int32Array,
    cellOffsets: Uint32Array,
    cellNodes: Int32Array,
    coords: Float32Array,
    cosFeature: number,
    maxSegments: number
  ) => WasmDeformOutlineHandle;
  /** Shell slab prism builder (roadmap item 87 follow-up); absent in older builds. */
  WasmShellSlab?: new (
    exaggeration: number,
    nodeIds: Int32Array,
    nodeCoords: Float64Array
  ) => WasmShellSlabHandle;
  /** Shell surface cell extractor (roadmap item 87 follow-up); absent in older builds. */
  WasmShellCells?: new (
    nodeCount: number,
    nodeIds: Int32Array,
    coords: Float32Array
  ) => WasmShellCellsHandle;
  /** Feature-angle smooth-shading normal splitter (roadmap item 87 follow-up); absent in older builds. */
  WasmFeatureNormals?: new (
    points: Float32Array,
    polys: Uint32Array,
    cosT: number
  ) => WasmFeatureNormalsHandle;
  /** Dense regular-lattice detector (roadmap item 87 follow-up); absent in older builds. */
  WasmDetectLattice?: new (
    nodeCount: number,
    cells: number,
    coords: Float32Array,
    nodeIds: Int32Array
  ) => WasmDetectLatticeHandle;
  /** Beam/line glyph drawing/profile builder (roadmap item 87 follow-up); absent in older builds. */
  WasmBeamDrawing?: new (
    metaJson: string,
    fallbackDiameter: number,
    nodeCount: number,
    nodeIds: Int32Array,
    coords: Float32Array,
    fieldIds: Int32Array,
    fieldValues: Float64Array
  ) => WasmBeamDrawingHandle;
  /** Beam/line local-axes builder (roadmap item 87 follow-up); absent in older builds. */
  WasmBeamLocalAxes?: new (
    nodeCount: number,
    nodeIds: Int32Array,
    coords: Float32Array,
    hasElementalAxis2: boolean,
    elementalIds: Int32Array,
    elementalValues: Float64Array,
    hasConditionalAxis2: boolean,
    conditionalIds: Int32Array,
    conditionalValues: Float64Array
  ) => WasmBeamLocalAxesHandle;
  /** Default beam/line display-radius builder (roadmap item 87 follow-up); absent in older builds. */
  WasmDefaultBeamRadius?: new (
    nodeCount: number,
    nodeIds: Int32Array,
    coords: Float32Array,
    minX: number,
    minY: number,
    minZ: number,
    maxX: number,
    maxY: number,
    maxZ: number
  ) => WasmDefaultBeamRadiusHandle;
  /** Formula cell-selection evaluator (roadmap item 87 follow-up); absent in older builds. */
  WasmFormulaSelect?: new (
    metaJson: string,
    nodeIds: Int32Array,
    coords: Float32Array
  ) => WasmFormulaSelectHandle;
  /** Sphere-element radius setter/rescaler builder (roadmap item 87 follow-up); absent in older builds. */
  WasmSetElementRadius?: new (
    metaJson: string,
    value: number,
    hasScope: boolean,
    scopedIds: Int32Array,
    hasExisting: boolean,
    existingIds: Int32Array,
    existingValues: Float64Array
  ) => WasmSetElementRadiusHandle;
  /** Kinematic-pressure unit conversion builder (roadmap item 87 follow-up); absent in older builds. */
  WasmFieldConvertUnits?: new (
    useField: boolean,
    density: number,
    srcIds: Int32Array,
    srcValues: Float64Array,
    densityIds: Int32Array,
    densityValues: Float64Array
  ) => WasmFieldConvertUnitsHandle;
  /** Field histogram binning builder (roadmap item 87 follow-up); absent in older builds. */
  WasmFieldHistogram?: new (
    metaJson: string,
    values: Float64Array
  ) => WasmFieldHistogramHandle;
  /** Field conditioning (clamp/normalize/standardize) builder (roadmap item 87 follow-up); absent in older builds. */
  WasmConditionField?: new (
    metaJson: string,
    values: Float64Array
  ) => WasmConditionFieldHandle;
  /** Per-ply composite failure index builder (roadmap item 87 follow-up); absent in older builds. */
  WasmPlyFailure?: new (
    metaJson: string,
    fieldValues: Float64Array
  ) => WasmPlyFailureHandle;
  /** Safety-factor / utilisation stress-check builder (roadmap item 87 follow-up); absent in older builds. */
  WasmLimitCheck?: new (
    metaJson: string,
    fieldIds: Int32Array,
    fieldValues: Float64Array
  ) => WasmLimitCheckHandle;
  /** Cell inversion/fold comparison builder (roadmap item 87 follow-up); absent in older builds. */
  WasmCellInversion?: new (
    metaJson: string,
    beforeNodeIds: Int32Array,
    beforeCoords: Float32Array,
    afterCoords: Float32Array,
    limit: number
  ) => WasmCellInversionHandle;
  /** Nodal displacement application builder (roadmap item 87 follow-up); absent in older builds. */
  WasmApplyDisplacement?: new (
    metaJson: string,
    nodeIds: Int32Array,
    coords: Float32Array,
    fieldIds: Int32Array,
    fieldValues: Float64Array,
    scale: number
  ) => WasmApplyDisplacementHandle;
  /** Vector/tensor field frame-transform builder (roadmap item 87 follow-up); absent in older builds. */
  WasmTransformField?: new (
    metaJson: string,
    nodeIds: Int32Array,
    coords: Float32Array
  ) => WasmTransformFieldHandle;
  /** Coordinate scale/translate/rotate builder (roadmap item 87 follow-up); absent in older builds. */
  WasmTransformCoords?: new (
    metaJson: string,
    nodeIds: Int32Array,
    coords: Float32Array,
    selectedIds: Int32Array,
    params: Float64Array
  ) => WasmTransformCoordsHandle;
  /** Quadratic-to-linear conversion + orphan cleanup builder (roadmap item 87 follow-up); absent in older builds. */
  WasmLinearize?: new (
    metaJson: string,
    nodeIds: Int32Array,
    coords: Float32Array
  ) => WasmLinearizeHandle;
  /** SubModelPart subtree deletion builder (roadmap item 87 follow-up); absent in older builds. */
  WasmDeleteSubModelPart?: new (
    metaJson: string,
    nodeIds: Int32Array,
    coords: Float32Array
  ) => WasmDeleteSubModelPartHandle;
  /** Explicit selection / element-derived / entity-deletion builder (roadmap item 87 follow-up); absent in older builds. */
  WasmSelectCells?: new (
    metaJson: string,
    nodeIds: Int32Array,
    coords: Float32Array
  ) => WasmSelectCellsHandle;
  /** Crop-to-region + orphan cleanup builder (roadmap item 87 follow-up); absent in older builds. */
  WasmCropMesh?: new (
    metaJson: string,
    nodeIds: Int32Array,
    coords: Float32Array
  ) => WasmCropMeshHandle;
  /** Standalone orphan-node removal builder (roadmap item 87 follow-up); absent in older builds. */
  WasmRemoveOrphanNodes?: new (
    metaJson: string,
    nodeIds: Int32Array,
    coords: Float32Array
  ) => WasmRemoveOrphanNodesHandle;
  /** Sliver-collapse core builder (roadmap item 87 follow-up); absent in older builds. */
  WasmCollapseSlivers?: new (
    metaJson: string,
    nodeIds: Int32Array,
    coords: Float32Array
  ) => WasmCollapseSliversHandle;
  /** Gapless per-kind id relabeling builder (roadmap item 87 follow-up); absent in older builds. */
  WasmRenumber?: new (
    metaJson: string,
    nodeIds: Int32Array
  ) => WasmRenumberHandle;
  /** Coincident-node weld builder (roadmap item 87 follow-up); absent in older builds. */
  WasmMergeNodes?: new (
    metaJson: string,
    nodeIds: Int32Array,
    coords: Float32Array
  ) => WasmMergeNodesHandle;
  /** Uniform same-type mesh refinement builder (roadmap item 87 follow-up); absent in older builds. */
  WasmRefineUniform?: new (
    metaJson: string,
    nodeIds: Int32Array,
    coords: Float32Array
  ) => WasmRefineUniformHandle;
  /** Selective simplex refinement builder (roadmap item 87 follow-up); absent in older builds. */
  WasmRefineSelective?: new (
    metaJson: string,
    nodeIds: Int32Array,
    coords: Float32Array
  ) => WasmRefineSelectiveHandle;
  /** Expression field calculator (roadmap item 87 follow-up); absent in older builds. */
  WasmFieldCalc?: new (
    metaJson: string,
    nodeIds: Int32Array,
    coords: Float32Array,
    fallbacks: Float64Array
  ) => WasmFieldCalcHandle;
  /** Nodal <-> elemental/conditional field averaging (roadmap item 87 follow-up); absent in older builds. */
  WasmAverageField?: new (
    metaJson: string,
    sourceIds: Int32Array,
    sourceValues: Float64Array
  ) => WasmAverageFieldHandle;
  /** Barycentric Nodal field sampling at arbitrary points (roadmap item 87 follow-up); absent in older builds. */
  WasmNodalFieldSample?: new (
    metaJson: string,
    nodeIds: Int32Array,
    coords: Float32Array,
    fieldIds: Int32Array,
    fieldValues: Float64Array,
    points: Float64Array
  ) => WasmNodalFieldSampleHandle;
  /** Mesh-remesh field transfer builder (roadmap item 87 follow-up); absent in older builds. */
  WasmRemeshFields?: new (
    metaJson: string,
    sourceNodeIds: Int32Array,
    sourceCoords: Float32Array,
    targetNodeIds: Int32Array,
    targetCoords: Float32Array
  ) => WasmRemeshFieldsHandle;
  /** ASME stress linearisation along a two-point path (roadmap item 87 follow-up); absent in older builds. */
  WasmStressLinearization?: new (
    metaJson: string,
    nodeIds: Int32Array,
    coords: Float32Array,
    fieldIds: Int32Array,
    fieldValues: Float64Array,
    positions: Float64Array,
    distances: Float64Array
  ) => WasmStressLinearizationHandle;
  /** Transient particle pathline/streakline tracer (roadmap item 87 follow-up); absent in older builds. */
  WasmParticleTracer?: new () => WasmParticleTracerHandle;
  /** Stable streamline cell-locator + RK4 tracer (roadmap item 87 follow-up); absent in older builds. */
  WasmStreamlineTracer?: new (
    metaJson: string,
    nodeIds: Int32Array,
    coords: Float32Array,
    fieldIds: Int32Array,
    fieldValues: Float64Array
  ) => WasmStreamlineTracerHandle;
  /** Prediction-field comparison kernel (roadmap item 87 follow-up); absent in older builds. */
  WasmPredictionCompare?: new (
    components: number,
    limit: number,
    refIds: Int32Array,
    refValues: Float64Array,
    predIds: Int32Array,
    predValues: Float64Array
  ) => WasmPredictionCompareHandle;
  /** Boundary/exterior quadrature and flow-balance section kernel (roadmap item 87 follow-up); absent in older builds. */
  WasmFlowBalance?: new (metaJson: string, nodeIds: Int32Array, coords: Float32Array) => WasmFlowBalanceHandle;
  /** Solid-stress plane-cut + Gauss-integration builder (roadmap item 87 follow-up); absent in older builds. */
  WasmSolidSectionResultant?: new (
    metaJson: string,
    nodeIds: Int32Array,
    coords: Float32Array,
    stressIds: Int32Array,
    stressValues: Float64Array
  ) => WasmSolidSectionResultantHandle;
  /** Plane cross-section extraction builder (roadmap item 87 follow-up); absent in older builds. */
  WasmPlaneCut?: new (metaJson: string, nodeIds: Int32Array, coords: Float32Array) => WasmPlaneCutHandle;
  /** Section-force/moment resultant builder (roadmap item 87 follow-up); absent in older builds. */
  WasmSectionResultant?: new (
    metaJson: string,
    nodeIds: Int32Array,
    coords: Float32Array,
    fIds: Int32Array,
    fValues: Float64Array,
    mIds: Int32Array,
    mValues: Float64Array
  ) => WasmSectionResultantHandle;
  /** Axisymmetric field integration builder (roadmap item 87 follow-up); absent in older builds. */
  WasmRevolvedIntegrate?: new (metaJson: string, nodeIds: Int32Array, coords: Float32Array) => WasmRevolvedIntegrateHandle;
  /** Shared-id field comparison builder (roadmap item 87 follow-up); absent in older builds. */
  WasmCompareField?: new (
    components: number,
    atol: number,
    rtol: number,
    aIds: Int32Array,
    aValues: Float64Array,
    bIds: Int32Array,
    bValues: Float64Array
  ) => WasmCompareFieldHandle;
  /** Structural mesh comparison builder (roadmap item 87 follow-up); absent in older builds. */
  WasmMeshCompare?: new (
    metaJson: string,
    aNodeIds: Int32Array,
    aCoords: Float32Array,
    bNodeIds: Int32Array,
    bCoords: Float32Array,
    atol: number,
    rtol: number
  ) => WasmMeshCompareHandle;
  /** Structural stress-error recovery builder (roadmap item 87 follow-up); absent in older builds. */
  WasmStressError?: new (
    metaJson: string,
    nodeIds: Int32Array,
    coords: Float32Array,
    dispIds: Int32Array,
    dispValues: Float64Array,
    dispComponents: number
  ) => WasmStressErrorHandle;
  /** Polyhedron fan decomposition builder (roadmap item 87 follow-up); absent in older builds. */
  WasmPolyhedronDecompose?: new (
    data: Int32Array,
    faceOffsets: Int32Array,
    cellOffsets: Int32Array,
    points: Float64Array,
    dim: number,
    firstNewIndex: number
  ) => WasmPolyhedronDecomposeHandle;
  /** Simplexification/replication builder (roadmap item 87 follow-up); absent in older builds. */
  WasmSimplexify?: new (metaJson: string) => WasmSimplexifyHandle;
  /** Tensor-invariant/cylindrical/glyph builder (roadmap item 87 follow-up); absent in older builds. */
  WasmTensorInvariants?: new (metaJson: string, nodeIds: Int32Array, coords: Float32Array) => WasmTensorInvariantsHandle;
  /** Connected-components union-find builder (roadmap item 87 follow-up); absent in older builds. */
  WasmConnectedComponents?: new (nodeIds: Int32Array) => WasmConnectedComponentsHandle;
  /** Cell/part measurement builder (roadmap item 87 follow-up); absent in older builds. */
  WasmPartMeasures?: new (metaJson: string, nodeIds: Int32Array, coords: Float32Array) => WasmPartMeasuresHandle;
  /** Face-normal/winding pass (roadmap item 87 follow-up); absent in older builds. */
  WasmMeshNormals?: new (nodeIds: Int32Array, coords: Float32Array) => WasmMeshNormalsHandle;
  /** Surface-defect walk (roadmap item 87, Phase 3d); absent in older builds. */
  WasmSurfaceDefects?: new (nodeIds: Int32Array, coords: Float32Array) => WasmSurfaceDefectsHandle;
  /** Boundary triangles for the STL/OBJ/PLY writers (roadmap item 87, Phase 3d); absent in older builds. */
  WasmSurfaceTris?: new (nodeIds: Int32Array) => WasmSurfaceTrisHandle;
  /** Per-cell quality / size kernels (roadmap item 87, Phase 3c); absent in older builds. */
  WasmGeomMesh?: new (nodeIds: Int32Array, coords: Float32Array) => WasmGeomMeshHandle;
  /** Screen-space label picker (roadmap item 60); absent in older builds. */
  WasmLabelPicker?: WasmLabelPickerCtor;
  /** Mid-edge insertion for linear -> quadratic (roadmap item 87, Phase 3b); absent in older builds. */
  WasmQuadraticBuilder?: new (nodeIds: Int32Array, nodeCount: number, coords: Float32Array, nextId: number) => WasmQuadraticBuilderHandle;
  /** STL parser (roadmap item 87, Phase 3a); `undefined` result = use the TS parser. Absent in older builds. */
  parseStlBytes?: (bytes: Uint8Array) => WasmStlResultHandle | undefined;
  /** ASCII STL formatter (roadmap item 87, STL-writer phase); absent in older builds. */
  buildStlText?: (name: string, coords: Float32Array, tris: Int32Array) => string;
  /** OBJ staging parser (roadmap item 87, OBJ phase); absent in older builds. */
  parseObjBytes?: (bytes: Uint8Array) => WasmObjResultHandle | undefined;
  /** PLY parser (roadmap item 87, PLY phase); absent in older builds. */
  parsePlyBytes?: (bytes: Uint8Array) => WasmPlyResultHandle | undefined;
  /** Legacy VTK ASCII parser (roadmap item 87, legacy-VTK phase); absent in older builds. */
  parseVtkBytes?: (bytes: Uint8Array) => WasmVtkResultHandle | undefined;
  /** Legacy VTK writer builder (roadmap item 87, legacy-VTK writer phase); absent in older builds. */
  WasmVtkLegacyWriter?: new (metaJson: string) => WasmVtkLegacyWriterHandle;
  /** VTK XML writers (roadmap item 87, XML-writer phase); absent in older builds. */
  WasmVtkXmlWriter?: new (metaJson: string) => WasmVtkXmlWriterHandle;
  /** OBJ/PLY writers (roadmap item 87, OBJ+PLY writer phase); absent in older builds. */
  WasmObjPlyWriter?: new (metaJson: string) => WasmObjPlyWriterHandle;
  /** Isosurface extractor (roadmap item 87, isoSurface phase); absent in older builds. */
  WasmIsoExtractor?: new (metaJson: string) => WasmIsoExtractorHandle;
  /** Display-geometry builder, linear path (roadmap item 87, display phase); absent in older builds. */
  WasmDisplayBuilder?: new (metaJson: string) => WasmDisplayBuilderHandle;
  /** Solver element-quality kernels (roadmap item 87, Phase 2); absent in older builds. */
  WasmMetricsMesh?: new (nodeIds: Int32Array, coords: Float32Array) => WasmMetricsMeshHandle;
  /** Boundary-skin extraction (roadmap item 87, Phase 2); absent in older builds. */
  WasmSkinExtractor?: new (nodeIds: Int32Array) => WasmSkinExtractorHandle;
  parseMdpaBytes(bytes: Uint8Array): WasmParsedMdpaHandle;
  WasmMdpaStreamParser: new () => WasmStreamParserHandle;
  WasmMdpaSummaryScanner: new () => WasmSummaryScannerHandle;
  WasmMdpaWriter: new (metaJson: string) => WasmMdpaWriterHandle;
}

interface RawSubModelPartMeta {
  name: string;
  path: string;
  nodeIdsIdx: number;
  elementIdsIdx: number;
  conditionIdsIdx: number;
  geometryIdsIdx: number;
  constraintIdsIdx: number;
  children: RawSubModelPartMeta[];
  data?: { key: string; value: string }[];
}

interface RawPropertySet {
  id: number;
  variables: [string, PropertyValue][];
  tables: PropertySet["tables"];
}

interface RawParsedModelMeta {
  nodeCount: number;
  blocks: {
    kind: EntityKind;
    name: string;
    vtkCellType?: number;
    count: number;
    stride: number;
    hasPropertyIds: boolean;
  }[];
  subModelParts: RawSubModelPartMeta[];
  meta: MetaBlock[];
  fields: {
    kind: FieldBlockKind;
    variable: string;
    components: number;
    hasFixed: boolean;
  }[];
  diagnostics: MdpaDiagnostic[];
  is3D: boolean;
  bounds: { min: [number, number, number]; max: [number, number, number] };
  properties?: RawPropertySet[];
  constraints?: ConstraintBlock[];
}

let cachedMod: MdpaWasmModule | null | undefined;
let resolvedModulePath: string | undefined;

function candidatePaths(): string[] {
  return [
    // Bundled extension / MCP / worker (dist/mdpa-core/mdpa_core.js beside dist/*.js)
    path.join(__dirname, "mdpa-core", "mdpa_core.js"),
    // Direct src/parser/ layout
    path.join(__dirname, "wasm", "mdpa-core", "mdpa_core.js"),
    // Compiled tests (out/parser/ -> src/parser/wasm/mdpa-core/)
    path.resolve(__dirname, "../../src/parser/wasm/mdpa-core/mdpa_core.js"),
    // Fallback to dist/ from out/parser/
    path.resolve(__dirname, "../../dist/mdpa-core/mdpa_core.js"),
  ];
}

export function resolveMdpaWasmPath(): string | undefined {
  if (resolvedModulePath !== undefined) return resolvedModulePath;
  for (const p of candidatePaths()) {
    if (fs.existsSync(p)) {
      resolvedModulePath = p;
      return p;
    }
  }
  return undefined;
}

export function loadMdpaWasm(): MdpaWasmModule | null {
  if (cachedMod !== undefined) return cachedMod;
  const modPath = resolveMdpaWasmPath();
  if (!modPath) {
    cachedMod = null;
    return null;
  }
  try {
    const req = createRequire(modPath);
    cachedMod = req(modPath) as MdpaWasmModule;
    return cachedMod;
  } catch {
    cachedMod = null;
    return null;
  }
}

export function isMdpaWasmAvailable(): boolean {
  return loadMdpaWasm() !== null;
}

let retiredReason: string | undefined;

/**
 * True for a fault inside the WASM instance itself: a trap (`unreachable` from a
 * Rust panic, which with `panic = "abort"` includes allocation failure past
 * wasm32's 4 GB) or wasm-bindgen's borrow guard tripping on a handle whose
 * method trapped. Ordinary errors (cancellation, a missing file) are not.
 */
export function isWasmFault(err: unknown): boolean {
  // Looked up off globalThis: tsconfig.test.json has no DOM lib, so `WebAssembly` is not a declared name there.
  const RuntimeError = (globalThis as { WebAssembly?: { RuntimeError?: new (...a: never[]) => Error } }).WebAssembly?.RuntimeError;
  if (RuntimeError && err instanceof RuntimeError) return true;
  const msg = err instanceof Error ? err.message : "";
  return /ownership of Rust value while it was borrowed|recursive use of an object/.test(msg);
}

/**
 * Stop using the module for the rest of the process after a fault: a trapped
 * instance's allocator state is not trustworthy, so every later call goes to
 * the TypeScript implementations (and `mdpaBackend` reports "typescript").
 */
export function retireMdpaWasm(err: unknown): void {
  retiredReason = err instanceof Error ? err.message : String(err);
  cachedMod = null;
}

/** Why the module was retired, when it was. */
export function mdpaWasmRetiredReason(): string | undefined {
  return retiredReason;
}

/** `handle.free()` that cannot replace the error that is already propagating. */
export function freeQuietly(handle: { free(): void } | undefined): void {
  try {
    handle?.free();
  } catch {
    // A handle whose method trapped stays borrowed; there is nothing to free.
  }
}

/**
 * Run a synchronous WASM path; on a WASM fault retire the module and run the
 * TypeScript fallback instead. Other errors propagate unchanged.
 */
export function wasmOrFallback<T>(run: () => T, fallback: () => T): T {
  try {
    return run();
  } catch (err) {
    if (!isWasmFault(err)) throw err;
    retireMdpaWasm(err);
    return fallback();
  }
}

function hydrateSubModelPart(
  raw: RawSubModelPartMeta,
  handle: WasmParsedMdpaHandle
): SubModelPart {
  return {
    name: raw.name,
    nodeIds: handle.subpartIds(raw.nodeIdsIdx),
    elementIds: handle.subpartIds(raw.elementIdsIdx),
    conditionIds: handle.subpartIds(raw.conditionIdsIdx),
    geometryIds: handle.subpartIds(raw.geometryIdsIdx),
    constraintIds: handle.subpartIds(raw.constraintIdsIdx),
    path: raw.path,
    children: raw.children.map((c) => hydrateSubModelPart(c, handle)),
    ...(raw.data !== undefined && raw.data.length > 0 ? { data: raw.data.map((d) => ({ ...d })) } : {}),
  };
}

function hydrateProperties(raws: RawPropertySet[]): PropertySet[] {
  return raws.map((r) => {
    const variables = Object.create(null) as Record<string, PropertyValue>;
    for (const [k, v] of r.variables) {
      variables[k] = v;
    }
    return {
      id: r.id,
      variables,
      tables: r.tables,
    };
  });
}

function hydrateModel(handle: WasmParsedMdpaHandle): MdpaModel {
  try {
    const meta = JSON.parse(handle.metaJson()) as RawParsedModelMeta;
    const nodeIds = handle.nodeIds();
    const coords = handle.coords();

    const blocks: EntityBlock[] = meta.blocks.map((bm, i) => {
      const block: EntityBlock = {
        kind: bm.kind,
        name: bm.name,
        vtkCellType: bm.vtkCellType,
        count: bm.count,
        stride: bm.stride,
        entityIds: handle.blockEntityIds(i),
        connectivity: handle.blockConnectivity(i),
      };
      if (bm.hasPropertyIds) {
        block.propertyIds = handle.blockPropertyIds(i);
      }
      return block;
    });

    const subModelParts = meta.subModelParts.map((p) => hydrateSubModelPart(p, handle));

    const fields: FieldData[] = meta.fields.map((fm, i) => {
      const field: FieldData = {
        kind: fm.kind,
        variable: fm.variable,
        components: fm.components,
        ids: handle.fieldIds(i),
        values: handle.fieldValues(i),
      };
      if (fm.hasFixed) {
        field.fixed = handle.fieldFixed(i);
      }
      return field;
    });

    const model: MdpaModel = {
      nodeCount: meta.nodeCount,
      nodeIds,
      coords,
      blocks,
      subModelParts,
      meta: meta.meta,
      fields,
      diagnostics: meta.diagnostics,
      is3D: meta.is3D,
      bounds: meta.bounds,
      ...(meta.properties ? { properties: hydrateProperties(meta.properties) } : {}),
      ...(meta.constraints ? { constraints: meta.constraints } : {}),
    };
    return fromKratosOrder(model);
  } finally {
    freeQuietly(handle);
  }
}

export function parseMdpaBytesWasm(bytes: Uint8Array): MdpaModel {
  const mod = loadMdpaWasm();
  if (!mod) throw new Error("mdpa-core WASM module is not available.");
  const handle = mod.parseMdpaBytes(bytes);
  return hydrateModel(handle);
}

export function parseMdpaWasm(text: string): MdpaModel {
  return parseMdpaBytesWasm(Buffer.from(text, "utf8"));
}

export async function parseMdpaFileWasm(
  fsPath: string,
  onProgress?: (phase: "read", bytesRead: number, totalBytes: number) => void,
  signal?: AbortSignal,
  options?: MdpaParseOptions
): Promise<MdpaModel> {
  const mod = loadMdpaWasm();
  if (!mod) throw new Error("mdpa-core WASM module is not available.");
  if (signal?.aborted) throw new Error("cancelled");

  const stat = await fs.promises.stat(fsPath);
  if (signal?.aborted) throw new Error("cancelled");
  const totalBytes = stat.size;
  const partial = options?.partial?.onPartial ? options.partial : undefined;
  const partialFractions = [...(partial?.fractions ?? PARTIAL_PARSE_FRACTIONS)]
    .filter((f) => f > 0 && f < 1)
    .sort((a, b) => a - b);
  const partialMaxCells = partial?.maxCells ?? PARTIAL_PARSE_MAX_CELLS;
  let partialFractionIndex = 0;
  let partialDone = false;

  return new Promise<MdpaModel>((resolve, reject) => {
    const parser = new mod.WasmMdpaStreamParser();
    let bytesRead = 0;
    let lastProgressBytes = 0;
    let settled = false;
    let aborting = false;
    let freed = false;

    const freeParser = (): void => {
      if (!freed) {
        freed = true;
        freeQuietly(parser);
      }
    };

    const stream = fs.createReadStream(fsPath, { highWaterMark: 256 * 1024 });

    // Wait for the read descriptor to close before settling a failure so a
    // caller's finally block can delete the file (Windows keeps the directory
    // entry delete-pending until the handle is released).
    const failAfterClose = (err: Error): void => {
      const settle = (): void => {
        if (settled) return;
        settled = true;
        reject(err);
      };
      stream.destroy();
      if (stream.closed) settle();
      else stream.once("close", settle);
    };

    const onAbort = (): void => {
      if (settled || aborting) return;
      aborting = true;
      signal?.removeEventListener("abort", onAbort);
      freeParser();
      failAfterClose(new Error("cancelled"));
    };
    if (signal) signal.addEventListener("abort", onAbort, { once: true });

    stream.on("data", (chunk: Buffer | string) => {
      if (settled || aborting) return;
      if (signal?.aborted) {
        onAbort();
        return;
      }
      const buf = typeof chunk === "string" ? Buffer.from(chunk, "utf8") : chunk;
      try {
        parser.feedChunk(buf);
      } catch (err) {
        // A throw here would escape the stream as an uncaught exception.
        if (settled || aborting) return;
        aborting = true;
        signal?.removeEventListener("abort", onAbort);
        freeParser();
        failAfterClose(err instanceof Error ? err : new Error(String(err)));
        return;
      }
      bytesRead += buf.length;
      if (partial && !partialDone && totalBytes > 0 && typeof parser.partialSnapshot === "function") {
        while (
          partialFractionIndex < partialFractions.length &&
          bytesRead >= totalBytes * partialFractions[partialFractionIndex]
        ) {
          partialFractionIndex++;
          // The last chunk has the whole file parsed; a preview then would only
          // race the full model instead of being early.
          if (bytesRead >= totalBytes) continue;
          let snapshot: WasmParsedMdpaHandle | undefined;
          try {
            snapshot = parser.partialSnapshot(partialMaxCells);
            const handle = snapshot;
            snapshot = undefined;
            const model = hydrateModel(handle);
            let cells = 0;
            for (const b of model.blocks) cells += b.count;
            if (cells > 0) {
              partialDone = true;
              try {
                partial.onPartial?.(model, { bytesRead, totalBytes, cells });
              } catch {
                // A consumer callback failure must not abort the real parse.
              }
              break;
            }
          } catch (err) {
            if (snapshot) freeQuietly(snapshot);
            const message = err instanceof Error ? err.message : String(err);
            // "no partial geometry" just means only Nodes/metadata is parsed
            // so far; keep trying at later fractions. Any other preview failure
            // disables previews for this parse without failing the parse.
            if (!/no partial geometry/.test(message)) partialDone = true;
          }
        }
      }
      if (onProgress && bytesRead - lastProgressBytes >= 2 * 1024 * 1024) {
        lastProgressBytes = bytesRead;
        onProgress("read", bytesRead, totalBytes);
      }
    });

    stream.on("end", () => {
      if (settled || aborting) return;
      signal?.removeEventListener("abort", onAbort);
      if (signal?.aborted) {
        aborting = true;
        freeParser();
        failAfterClose(new Error("cancelled"));
        return;
      }
      if (onProgress) {
        onProgress("read", totalBytes, totalBytes);
      }
      let model: MdpaModel;
      try {
        const handle = parser.finish();
        freeParser();
        model = hydrateModel(handle);
      } catch (err) {
        aborting = true;
        freeParser();
        failAfterClose(err instanceof Error ? err : new Error(String(err)));
        return;
      }
      const done = (): void => {
        if (settled) return;
        settled = true;
        resolve(model);
      };
      if (stream.closed) done();
      else stream.once("close", done);
    });

    stream.on("error", (err) => {
      if (settled || aborting) return;
      aborting = true;
      signal?.removeEventListener("abort", onAbort);
      freeParser();
      failAfterClose(err instanceof Error ? err : new Error(String(err)));
    });
  });
}

export function scanMdpaBytesWasm(bytes: Uint8Array): MdpaScanResult {
  const mod = loadMdpaWasm();
  if (!mod) throw new Error("mdpa-core WASM module is not available.");
  const scanner = new mod.WasmMdpaSummaryScanner();
  try {
    scanner.feedChunk(bytes);
    return JSON.parse(scanner.finishJson()) as MdpaScanResult;
  } finally {
    freeQuietly(scanner);
  }
}

export async function scanMdpaFileWasm(
  fsPath: string
): Promise<{ result: MdpaScanResult; bytesRead: number }> {
  const mod = loadMdpaWasm();
  if (!mod) throw new Error("mdpa-core WASM module is not available.");
  return new Promise((resolve, reject) => {
    const scanner = new mod.WasmMdpaSummaryScanner();
    let bytesRead = 0;
    let settled = false;
    let freed = false;
    const freeScanner = (): void => {
      if (!freed) {
        freed = true;
        freeQuietly(scanner);
      }
    };
    const stream = fs.createReadStream(fsPath, { highWaterMark: 256 * 1024 });
    stream.on("data", (chunk: Buffer | string) => {
      const buf = typeof chunk === "string" ? Buffer.from(chunk, "utf8") : chunk;
      try {
        scanner.feedChunk(buf);
      } catch (err) {
        if (settled) return;
        settled = true;
        stream.destroy();
        freeScanner();
        reject(err);
        return;
      }
      bytesRead += buf.length;
    });
    stream.on("end", () => {
      if (settled) return;
      let result: MdpaScanResult;
      try {
        result = JSON.parse(scanner.finishJson()) as MdpaScanResult;
        freeScanner();
      } catch (err) {
        settled = true;
        freeScanner();
        reject(err);
        return;
      }
      const done = (): void => {
        if (settled) return;
        settled = true;
        resolve({ result, bytesRead });
      };
      if (stream.closed) done();
      else stream.once("close", done);
    });
    stream.on("error", (err) => {
      if (settled) return;
      settled = true;
      freeScanner();
      reject(err);
    });
  });
}

export function writeMdpaBytesWasm(
  model: MdpaModel,
  opts: Pick<MdpaWriteOptions, "sourceText"> = {}
): Uint8Array {
  const mod = loadMdpaWasm();
  if (!mod) throw new Error("mdpa-core WASM module is not available.");
  model = toKratosOrder(model);

  const subpartArrays: Int32Array[] = [];
  const collectSubpart = (p: SubModelPart): RawSubModelPartMeta => {
    const nodeIdsIdx = subpartArrays.length;
    subpartArrays.push(p.nodeIds);
    const elementIdsIdx = subpartArrays.length;
    subpartArrays.push(p.elementIds);
    const conditionIdsIdx = subpartArrays.length;
    subpartArrays.push(p.conditionIds);
    const geometryIdsIdx = subpartArrays.length;
    subpartArrays.push(p.geometryIds);
    const constraintIdsIdx = subpartArrays.length;
    subpartArrays.push(p.constraintIds);
    return {
      name: p.name,
      path: p.path,
      nodeIdsIdx,
      elementIdsIdx,
      conditionIdsIdx,
      geometryIdsIdx,
      constraintIdsIdx,
      children: p.children.map(collectSubpart),
      ...(p.data !== undefined && p.data.length > 0
        ? { data: p.data.map((d) => ({ key: d.key, value: d.value })) }
        : {}),
    };
  };

  const rawProperties: RawPropertySet[] | undefined = model.properties?.map((set) => {
    const variables: [string, PropertyValue][] = [];
    for (const key of Object.keys(set.variables)) {
      const val = set.variables[key];
      if (val !== undefined) variables.push([key, val]);
    }
    return {
      id: set.id,
      variables,
      tables: set.tables,
    };
  });

  const { fields, suffix } = separateBeamVectors(model.fields);
  const meta = {
    nodeCount: model.nodeCount,
    blocks: model.blocks.map((b) => ({
      kind: b.kind,
      name: b.name,
      count: b.count,
      stride: b.stride,
    })),
    subModelParts: model.subModelParts.map(collectSubpart),
    fields: fields.map((f) => ({
      kind: f.kind,
      variable: f.variable,
      components: f.components,
    })),
    properties: rawProperties,
    constraints: model.constraints,
    sourceText: opts.sourceText,
  };

  const writer = new mod.WasmMdpaWriter(JSON.stringify(meta));
  try {
    writer.setNodes(model.nodeIds, model.coords);
    for (const b of model.blocks) {
      writer.addBlock(b.entityIds, b.propertyIds, b.connectivity);
    }
    for (const f of fields) {
      writer.addField(f.ids, f.values, f.fixed);
    }
    for (const arr of subpartArrays) {
      writer.addSubpartIds(arr);
    }
    const bytes = writer.buildBytes();
    return suffix ? Buffer.concat([bytes, Buffer.from(suffix)]) : bytes;
  } finally {
    freeQuietly(writer);
  }
}

export function writeMdpaWasm(
  model: MdpaModel,
  opts: Pick<MdpaWriteOptions, "sourceText"> = {}
): string {
  const bytes = writeMdpaBytesWasm(model, opts);
  return Buffer.from(bytes.buffer, bytes.byteOffset, bytes.byteLength).toString("utf8");
}

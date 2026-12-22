/* tslint:disable */
/* eslint-disable */

export class WasmAleQuality {
    free(): void;
    [Symbol.dispose](): void;
    addBlock(vtk_type: number, count: number, stride: number, entity_ids: Int32Array | number[], connectivity: Int32Array | number[]): void;
    beginFrame(node_count: number, node_ids: Int32Array | number[], coords: Float32Array | number[], field_components: number, field_ids: Int32Array | number[], field_values: Float64Array | number[]): void;
    finishFrame(): void;
    constructor();
    resultJson(): string;
}

export class WasmApplyDisplacement {
    free(): void;
    [Symbol.dispose](): void;
    boundsMax(): Float64Array;
    boundsMin(): Float64Array;
    coords(): Float32Array;
    finish(): void;
    constructor(meta_json: string, node_ids: Int32Array | number[], coords: Float32Array | number[], field_ids: Int32Array | number[], field_values: Float64Array | number[], scale: number);
    resultJson(): string;
}

export class WasmAverageField {
    free(): void;
    [Symbol.dispose](): void;
    addBlock(kind: string, count: number, stride: number, entity_ids: Int32Array | number[], connectivity: Int32Array | number[]): void;
    finish(): void;
    ids(): Int32Array;
    constructor(meta_json: string, source_ids: Int32Array | number[], source_values: Float64Array | number[]);
    values(): Float64Array;
}

/**
 * Glyph centers/axes plus per-cell section profile arrays, mirroring
 * `buildBeamDrawing` in `src/parser/render/sections.ts`.
 */
export class WasmBeamDrawing {
    free(): void;
    [Symbol.dispose](): void;
    addBlock(count: number, stride: number, entity_ids: Int32Array | number[], has_property_ids: boolean, connectivity: Int32Array | number[], property_ids: Int32Array | number[]): void;
    addProperty(id: number, area: number, i22: number, i33: number, shape: number): void;
    axes(): Float32Array;
    centers(): Float32Array;
    equivalent(): number;
    constructor(meta_json: string, fallback_diameter: number, node_count: number, node_ids: Int32Array | number[], coords: Float32Array | number[], field_ids: Int32Array | number[], field_values: Float64Array | number[]);
    profileEquivalent(): Uint8Array;
    profileH(): Float64Array;
    profileShape(): Uint8Array;
    profileW(): Float64Array;
    skipped(): number;
}

/**
 * Per-cell local beam axes plus mapping back to source blocks/cells,
 * mirroring `beamLocalAxes` in `src/parser/render/sections.ts`.
 */
export class WasmBeamLocalAxes {
    free(): void;
    [Symbol.dispose](): void;
    addBlock(block_ordinal: number, is_elements: boolean, count: number, stride: number, entity_ids: Int32Array | number[], has_property_ids: boolean, connectivity: Int32Array | number[], property_ids: Int32Array | number[]): void;
    addProperty(id: number, angle: number): void;
    constructor(node_count: number, node_ids: Int32Array | number[], coords: Float32Array | number[], has_elemental_axis2: boolean, elemental_ids: Int32Array | number[], elemental_values: Float64Array | number[], has_conditional_axis2: boolean, conditional_ids: Int32Array | number[], conditional_values: Float64Array | number[]);
    orderBlock(): Uint32Array;
    orderIndex(): Uint32Array;
    unresolvable(): number;
    x(): Float32Array;
    y(): Float32Array;
    z(): Float32Array;
}

/**
 * Per-cell midpoint/axis/radius arrays for drawing beam glyphs, mirroring
 * `buildBeamSegments` in `src/parser/beamElements.ts` (roadmap item 87
 * follow-up). Blocks are pre-filtered to line cells by the caller; cells with
 * missing endpoints or zero length are skipped. The custom `coordOf` callback
 * and deformed-warp path stay in TypeScript.
 */
export class WasmBeamSegments {
    free(): void;
    [Symbol.dispose](): void;
    addBlock(count: number, stride: number, entity_ids: Int32Array | number[], has_property_ids: boolean, connectivity: Int32Array | number[], property_ids: Int32Array | number[]): void;
    addProperty(id: number, area: number): void;
    axes(): Float32Array;
    centers(): Float32Array;
    count(): number;
    constructor(meta_json: string, fallback_radius: number, node_count: number, node_ids: Int32Array | number[], coords: Float32Array | number[], field_ids: Int32Array | number[], field_values: Float64Array | number[]);
    radii(): Float32Array;
    skipped(): number;
}

export class WasmBeamStats {
    free(): void;
    [Symbol.dispose](): void;
    addBlock(is_elements: boolean, count: number, entity_ids: Int32Array | number[], has_property_ids: boolean, property_ids: Int32Array | number[]): void;
    addProperty(id: number, area: number): void;
    blockCount(): number;
    cells(): number;
    elementsWithSection(): number;
    finish(): void;
    constructor(meta_json: string, field_ids: Int32Array | number[], field_values: Float64Array | number[]);
    radiusMax(): number;
    radiusMin(): number;
    withSection(): number;
}

export class WasmBoundaryFlux {
    free(): void;
    [Symbol.dispose](): void;
    addBlock(vtk_type: number, name: string, count: number, stride: number, entity_ids: Int32Array | number[], connectivity: Int32Array | number[]): void;
    errorMessage(): string;
    fieldIds(): Int32Array;
    fieldValues(): Float64Array;
    finish(): void;
    constructor(meta_json: string, node_ids: Int32Array | number[], coords: Float32Array | number[], condition_ids: Int32Array | number[], load_ids: Int32Array | number[], load_values: Float64Array | number[]);
    resultJson(): string;
}

export class WasmCellInversion {
    free(): void;
    [Symbol.dispose](): void;
    addBlock(kind: string, vtk_type: number, count: number, stride: number, entity_ids: Int32Array | number[], connectivity: Int32Array | number[]): void;
    finish(): void;
    constructor(meta_json: string, before_node_ids: Int32Array | number[], before_coords: Float32Array | number[], after_coords: Float32Array | number[], limit: number);
    resultJson(): string;
}

export class WasmCollapseSlivers {
    free(): void;
    [Symbol.dispose](): void;
    addBlock(kind: string, name: string, vtk_type: number, count: number, stride: number, entity_ids: Int32Array | number[], connectivity: Int32Array | number[], has_property_ids: boolean, property_ids: Int32Array | number[]): void;
    addField(kind: number, components: number, ids: Int32Array | number[], values: Float64Array | number[], has_fixed: boolean, fixed: Uint8Array | number[]): void;
    addPart(node_ids: Int32Array | number[], constraint_ids: Int32Array | number[]): void;
    blockConnectivity(index: number): Int32Array;
    blockEntityIds(index: number): Int32Array;
    blockPropertyIds(index: number): Int32Array;
    boundsMax(): Float64Array;
    boundsMin(): Float64Array;
    constraintsJson(): string;
    coords(): Float32Array;
    fieldFixed(index: number): Uint8Array;
    fieldIds(index: number): Int32Array;
    fieldValues(index: number): Float64Array;
    finish(): void;
    constructor(meta_json: string, node_ids: Int32Array | number[], coords: Float32Array | number[]);
    nodeIds(): Int32Array;
    partConstraintIds(index: number): Int32Array;
    partNodeIds(index: number): Int32Array;
    repFrom(): Int32Array;
    repTo(): Int32Array;
    resultJson(): string;
    setConstraints(json: string): void;
}

export class WasmCompareField {
    free(): void;
    [Symbol.dispose](): void;
    constructor(components: number, atol: number, rtol: number, a_ids: Int32Array | number[], a_values: Float64Array | number[], b_ids: Int32Array | number[], b_values: Float64Array | number[]);
    resultJson(): string;
}

export class WasmConditionField {
    free(): void;
    [Symbol.dispose](): void;
    conditionedValues(): Float64Array;
    constructor(meta_json: string, values: Float64Array | number[]);
    reportJson(): string;
    statsValues(): Float64Array;
}

export class WasmConnectedComponents {
    free(): void;
    [Symbol.dispose](): void;
    addBlock(count: number, stride: number, entity_ids: Int32Array | number[], connectivity: Int32Array | number[]): void;
    componentsJson(): string;
    elementIds(): Int32Array;
    finish(fragment_fraction: number): void;
    looseNodes(): number;
    constructor(node_ids: Int32Array | number[]);
}

export class WasmCropMesh {
    free(): void;
    [Symbol.dispose](): void;
    addBlock(kind: string, _name: string, _vtk_type: number, count: number, stride: number, entity_ids: Int32Array | number[], connectivity: Int32Array | number[], has_property_ids: boolean, property_ids: Int32Array | number[]): void;
    addField(kind: number, components: number, ids: Int32Array | number[], values: Float64Array | number[], has_fixed: boolean, fixed: Uint8Array | number[]): void;
    addPart(node_ids: Int32Array | number[], element_ids: Int32Array | number[], condition_ids: Int32Array | number[], geometry_ids: Int32Array | number[], constraint_ids: Int32Array | number[]): void;
    blockConnectivity(index: number): Int32Array;
    blockEntityIds(index: number): Int32Array;
    blockPropertyIds(index: number): Int32Array;
    constraintsJson(): string;
    coords(): Float32Array;
    fieldFixed(index: number): Uint8Array;
    fieldIds(index: number): Int32Array;
    fieldValues(index: number): Float64Array;
    finish(): void;
    constructor(meta_json: string, node_ids: Int32Array | number[], coords: Float32Array | number[]);
    nodeIds(): Int32Array;
    partConditionIds(index: number): Int32Array;
    partConstraintIds(index: number): Int32Array;
    partElementIds(index: number): Int32Array;
    partGeometryIds(index: number): Int32Array;
    partNodeIds(index: number): Int32Array;
    resultJson(): string;
    setConstraints(json: string): void;
}

export class WasmDefaultBeamRadius {
    free(): void;
    [Symbol.dispose](): void;
    addBlock(count: number, stride: number, connectivity: Int32Array | number[]): void;
    finish(): void;
    constructor(node_count: number, node_ids: Int32Array | number[], coords: Float32Array | number[], min_x: number, min_y: number, min_z: number, max_x: number, max_y: number, max_z: number);
    result(): number;
}

export class WasmDefaultSphereRadius {
    free(): void;
    [Symbol.dispose](): void;
    addBlock(count: number, connectivity: Int32Array | number[]): void;
    finish(): void;
    constructor(node_count: number, node_ids: Int32Array | number[], coords: Float32Array | number[], min_x: number, min_y: number, min_z: number, max_x: number, max_y: number, max_z: number);
    result(): number;
}

export class WasmDeformOutline {
    free(): void;
    [Symbol.dispose](): void;
    lines(): Uint32Array;
    constructor(cell_types: Int32Array | number[], cell_offsets: Uint32Array | number[], cell_nodes: Int32Array | number[], coords: Float32Array | number[], cos_feature: number, max_segments: number);
    segments(): number;
    skippedCells(): number;
    truncated(): boolean;
}

export class WasmDeleteSubModelPart {
    free(): void;
    [Symbol.dispose](): void;
    addBlock(kind: string, count: number, stride: number, entity_ids: Int32Array | number[], connectivity: Int32Array | number[], has_property_ids: boolean, property_ids: Int32Array | number[]): void;
    addField(kind: number, components: number, ids: Int32Array | number[], values: Float64Array | number[], has_fixed: boolean, fixed: Uint8Array | number[]): void;
    addPart(node_ids: Int32Array | number[], element_ids: Int32Array | number[], condition_ids: Int32Array | number[], geometry_ids: Int32Array | number[], constraint_ids: Int32Array | number[], deleted: boolean): void;
    blockConnectivity(index: number): Int32Array;
    blockEntityIds(index: number): Int32Array;
    blockPropertyIds(index: number): Int32Array;
    constraintsJson(): string;
    coords(): Float32Array;
    fieldFixed(index: number): Uint8Array;
    fieldIds(index: number): Int32Array;
    fieldValues(index: number): Float64Array;
    finish(): void;
    constructor(meta_json: string, node_ids: Int32Array | number[], coords: Float32Array | number[]);
    nodeIds(): Int32Array;
    partConstraintIds(index: number): Int32Array;
    resultJson(): string;
    setConstraints(json: string): void;
}

export class WasmDetectLattice {
    free(): void;
    [Symbol.dispose](): void;
    addField(ids: Int32Array | number[], values: Float64Array | number[]): boolean;
    dims(): Uint32Array;
    constructor(node_count: number, cells: number, coords: Float32Array | number[], node_ids: Int32Array | number[]);
    ok(): boolean;
    origin(): Float64Array;
    scalarRange(index: number): Float64Array;
    scalarValues(index: number): Float32Array;
    spacing(): Float64Array;
}

/**
 * Display-geometry builder, linear path (roadmap item 87, display phase):
 * meta JSON in the constructor, bulk cells/scalars streamed in, `finish()`
 * runs the weld/routing/boundary pass. Curved builds never reach here.
 */
export class WasmDisplayBuilder {
    free(): void;
    [Symbol.dispose](): void;
    cellEntityIds(): Int32Array;
    cellScalars(): Float32Array;
    finish(): void;
    isNull(): boolean;
    lines(): Uint32Array;
    constructor(meta_json: string);
    pointGlobalIds(): Int32Array;
    pointScalars(): Float32Array;
    points(): Float32Array;
    polys(): Uint32Array;
    setCellScalars(values: Float64Array | number[]): void;
    setCells(types: Int32Array | number[], counts: Int32Array | number[], entity_ids: Int32Array | number[], flat_conn: Int32Array | number[]): void;
    setNodes(node_ids: Int32Array | number[], coords: Float32Array | number[]): void;
    setPointScalars(values: Float64Array | number[]): void;
    verts(): Uint32Array;
}

export class WasmElementMeasures {
    free(): void;
    [Symbol.dispose](): void;
    addBlock(vtk_type: number, count: number, stride: number, entity_ids: Int32Array | number[], connectivity: Int32Array | number[]): void;
    entityIds(): Int32Array;
    finish(): void;
    measureValues(): Float64Array;
    constructor(meta_json: string, node_ids: Int32Array | number[], coords: Float32Array | number[]);
    resultJson(): string;
}

export class WasmExplode {
    free(): void;
    [Symbol.dispose](): void;
    addBlock(kind: number, count: number, stride: number, entity_ids: Int32Array | number[], connectivity: Int32Array | number[]): void;
    addNodalField(components: number, ids: Int32Array | number[], values: Float64Array | number[], has_fixed: boolean, fixed: Uint8Array | number[]): void;
    blockConnectivity(index: number): Int32Array;
    boundsMax(): Float64Array;
    boundsMin(): Float64Array;
    compute(): void;
    coords(): Float32Array;
    fieldFixed(index: number): Uint8Array;
    fieldIds(index: number): Int32Array;
    fieldValues(index: number): Float64Array;
    liveCount(): number;
    constructor(meta_json: string, node_count: number, node_ids: Int32Array | number[], coords: Float32Array | number[]);
    nodeIds(): Int32Array;
    separation(): number;
    setPartIds(part_index: number, kind: number, ids: Int32Array | number[]): void;
    unseparableJson(): string;
}

export class WasmFeatureNormals {
    free(): void;
    [Symbol.dispose](): void;
    constructor(points: Float32Array | number[], polys: Uint32Array | number[], cos_t: number);
    normals(): Float32Array;
    ok(): boolean;
    pointSource(): Uint32Array;
    points(): Float32Array;
    polys(): Uint32Array;
    splitCount(): number;
}

export class WasmFieldCalc {
    free(): void;
    [Symbol.dispose](): void;
    addBlock(kind: string, count: number, stride: number, entity_ids: Int32Array | number[], connectivity: Int32Array | number[]): void;
    addField(variable: string, components: number, ids: Int32Array | number[], values: Float64Array | number[]): void;
    finish(): void;
    ids(): Int32Array;
    constructor(meta_json: string, node_ids: Int32Array | number[], coords: Float32Array | number[], fallbacks: Float64Array | number[]);
    values(): Float64Array;
}

export class WasmFieldConvertUnits {
    free(): void;
    [Symbol.dispose](): void;
    ids(): Int32Array;
    constructor(use_field: boolean, density: number, src_ids: Int32Array | number[], src_values: Float64Array | number[], density_ids: Int32Array | number[], density_values: Float64Array | number[]);
    values(): Float64Array;
}

export class WasmFieldHistogram {
    free(): void;
    [Symbol.dispose](): void;
    counts(): Float64Array;
    edges(): Float64Array;
    constructor(meta_json: string, values: Float64Array | number[]);
    resultJson(): string;
}

export class WasmFlowBalance {
    free(): void;
    [Symbol.dispose](): void;
    addBlock(index: number, entity_ids: Int32Array | number[], connectivity: Int32Array | number[]): void;
    addField(role: number, components: number, ids: Int32Array | number[], values: Float64Array | number[]): void;
    addPart(index: number, element_ids: Int32Array | number[], condition_ids: Int32Array | number[]): void;
    dimension(): number;
    errorMessage(): string;
    excludedMeasure(): number;
    finish(): void;
    incomplete(): boolean;
    measure(): number;
    constructor(meta_json: string, node_ids: Int32Array | number[], coords: Float32Array | number[]);
    reportJson(): string;
    sampleConditionIds(): Int32Array;
    sampleCount(): number;
    sampleNodes(): Int32Array;
    sampleNormals(): Float64Array;
    samplePositions(): Float64Array;
    sampleShape(): Float64Array;
    sampleWeights(): Float64Array;
    setPolyhedra(count: number, nodes: Int32Array | number[], face_offsets: Int32Array | number[], cell_offsets: Int32Array | number[], child_offsets: Int32Array | number[], child_ids: Int32Array | number[]): void;
    warningsJson(): string;
}

export class WasmFormulaSelect {
    free(): void;
    [Symbol.dispose](): void;
    addBlock(kind: number, count: number, stride: number, entity_ids: Int32Array | number[], connectivity: Int32Array | number[]): void;
    addField(variable: string, components: number, ids: Int32Array | number[], values: Float64Array | number[]): void;
    addGlobal(name: string, value: number): void;
    conditionIds(): Int32Array;
    elementIds(): Int32Array;
    finish(): void;
    geometryIds(): Int32Array;
    constructor(meta_json: string, node_ids: Int32Array | number[], coords: Float32Array | number[]);
    nodeIds(): Int32Array;
}

export class WasmFrequencyPeak {
    free(): void;
    [Symbol.dispose](): void;
    accel(): number;
    disp(): number;
    hasPhase(): boolean;
    constructor(meta_json: string, omega: number, re_ids: Int32Array | number[], re_values: Float64Array | number[], im_ids: Int32Array | number[], im_values: Float64Array | number[], phase_ids: Int32Array | number[], phase_values: Float64Array | number[], scope_ids: Int32Array | number[]);
    phaseRad(): number;
}

/**
 * Per-cell geometry kernels behind meshQuality.ts / meshSize.ts (roadmap item 87, Phase 3c).
 */
export class WasmGeomMesh {
    free(): void;
    [Symbol.dispose](): void;
    gradation(): Float64Array;
    constructor(node_ids: Int32Array | number[], coords: Float32Array | number[]);
    nodalHByPosition(): Float64Array;
    qualityBlock(category: number, corners: number, faces: Int32Array | number[], stride: number, connectivity: Int32Array | number[], count: number): Float64Array;
    sizeBlock(category: number, corners: number, faces: Int32Array | number[], stride: number, connectivity: Int32Array | number[], count: number): Float64Array;
}

/**
 * Isosurface extractor builder (roadmap item 87, isoSurface phase): meta
 * JSON in the constructor (iso value, field components, block types),
 * bulk arrays streamed in call order, `finish()` runs the contouring.
 */
export class WasmIsoExtractor {
    free(): void;
    [Symbol.dispose](): void;
    addBlock(connectivity: Int32Array | number[]): void;
    finish(): void;
    is2d(): boolean;
    lines(): Uint32Array;
    constructor(meta_json: string);
    points(): Float32Array;
    setField(ids: Int32Array | number[], values: Float64Array | number[]): void;
    setNodes(node_ids: Int32Array | number[], coords: Float32Array | number[]): void;
    triangles(): Uint32Array;
}

export class WasmLabelPickResult {
    private constructor();
    free(): void;
    [Symbol.dispose](): void;
    indices(): Uint32Array;
    occluded(): number;
    xs(): Float32Array;
    ys(): Float32Array;
}

/**
 * Screen-space label picker (roadmap item 60): holds the point coordinates
 * once and projects/occludes/declutters them in one bulk call.
 */
export class WasmLabelPicker {
    free(): void;
    [Symbol.dispose](): void;
    appendPoints(values: Float32Array | number[]): void;
    constructor(points: Float32Array | number[]);
    pick(matrix: Float64Array | number[], left: number, top: number, width: number, height: number, max_labels: number, cell: number, nearest_first: boolean, texels: Uint8Array | number[], depth_width: number, depth_height: number, depth_scale: number, depth_css_height: number, eps: number): WasmLabelPickResult;
    /**
     * Allocates the point buffer upfront so chunks can be appended during the
     * incremental centroid build, avoiding one large copy in a label pass.
     */
    static withCapacity(capacity: number): WasmLabelPicker;
}

/**
 * Cell-layout builder (roadmap item 87, flat-layout phase): the
 * `buildCellLayout` walk behind `modelToMeshio`, in Rust, exposed as flat
 * typed arrays so TS consumers can group/fill connectivity without
 * materializing per-cell objects. Meta JSON carries per-block kind
 * (KIND_ORDER index), VTK type, stride, count and name; bulk node ids and
 * per-block (entityIds, connectivity) stream in original block order;
 * `finish()` runs the shared `build_layout`.
 */
export class WasmLayoutBuilder {
    free(): void;
    [Symbol.dispose](): void;
    addBlock(entity_ids: Int32Array | number[], connectivity: Int32Array | number[]): void;
    cellBlockIndex(): Int32Array;
    cellNodes(): Uint32Array;
    cellOffsets(): Uint32Array;
    cellTypes(): Uint32Array;
    conditionMapCells(): Int32Array;
    conditionMapIds(): Int32Array;
    elementMapCells(): Int32Array;
    elementMapIds(): Int32Array;
    finish(): void;
    geometryMapCells(): Int32Array;
    geometryMapIds(): Int32Array;
    metaJson(): string;
    constructor(meta_json: string);
    setNodes(node_ids: Int32Array | number[]): void;
}

export class WasmLimitCheck {
    free(): void;
    [Symbol.dispose](): void;
    addBlock(block_kind: number, count: number, stride: number, entity_ids: Int32Array | number[], connectivity: Int32Array | number[], property_ids: Int32Array | number[]): void;
    addSmpAllowable(allow: number, node_ids: Int32Array | number[], element_ids: Int32Array | number[], condition_ids: Int32Array | number[], geometry_ids: Int32Array | number[]): void;
    finish(): void;
    constructor(meta_json: string, field_ids: Int32Array | number[], field_values: Float64Array | number[]);
    resultJson(): string;
    safetyFactors(): Float64Array;
    utilisations(): Float64Array;
}

export class WasmLinearize {
    free(): void;
    [Symbol.dispose](): void;
    addBlock(vtk_type: number, count: number, stride: number, connectivity: Int32Array | number[]): void;
    addField(components: number, ids: Int32Array | number[], values: Float64Array | number[], has_fixed: boolean, fixed: Uint8Array | number[]): void;
    addPart(node_ids: Int32Array | number[]): void;
    blockConnectivity(index: number): Int32Array;
    constraintsJson(): string;
    coords(): Float32Array;
    fieldFixed(index: number): Uint8Array;
    fieldIds(index: number): Int32Array;
    fieldValues(index: number): Float64Array;
    finish(): void;
    constructor(meta_json: string, node_ids: Int32Array | number[], coords: Float32Array | number[]);
    nodeIds(): Int32Array;
    resultJson(): string;
    setConstraints(json: string): void;
}

export class WasmLoadCaseTarget {
    free(): void;
    [Symbol.dispose](): void;
    addSource(ids: Int32Array | number[], values: Float64Array | number[], factor: number): void;
    finish(): void;
    governing(): Float64Array;
    constructor(meta_json: string, ref_ids: Int32Array | number[]);
    resultJson(): string;
    values(): Float64Array;
}

/**
 * Streaming MDPA parser for `parseMdpaFile` (accepts raw UTF-8 byte chunks or lines).
 */
export class WasmMdpaStreamParser {
    free(): void;
    [Symbol.dispose](): void;
    feedChunk(chunk: Uint8Array | number[]): void;
    feedLine(line: string): void;
    finish(): WasmParsedMdpa;
    constructor();
    /**
     * Bounded geometry snapshot of the cells parsed so far (roadmap item 2):
     * used to send a level-of-detail preview before the full model finishes.
     */
    partialSnapshot(max_cells: number): WasmParsedMdpa;
}

/**
 * Streaming summary scanner (`MdpaSummaryScanner`).
 */
export class WasmMdpaSummaryScanner {
    free(): void;
    [Symbol.dispose](): void;
    feedChunk(chunk: Uint8Array | number[]): void;
    feedLine(line: string): void;
    finishJson(): string;
    constructor();
}

/**
 * Builder for serializing an `MdpaModel` to UTF-8 bytes without JSON-encoding numeric arrays.
 */
export class WasmMdpaWriter {
    free(): void;
    [Symbol.dispose](): void;
    addBlock(entity_ids: Int32Array | number[], property_ids: Int32Array | number[] | null | undefined, connectivity: Int32Array | number[]): void;
    addField(ids: Int32Array | number[], values: Float64Array | number[], fixed?: Uint8Array | number[] | null): void;
    addSubpartIds(ids: Int32Array | number[]): void;
    buildBytes(): Uint8Array;
    constructor(meta_json: string);
    setNodes(node_ids: Int32Array | number[], coords: Float32Array | number[]): void;
}

export class WasmMergeMesh {
    free(): void;
    [Symbol.dispose](): void;
    addBaseBlock(kind: number, entity_ids: Int32Array | number[]): void;
    addBaseField(ids: Int32Array | number[], values: Float64Array | number[], has_fixed: boolean, fixed: Uint8Array | number[]): void;
    addGroupConstraintIds(ids: Int32Array | number[]): void;
    addSourceBlock(kind: number, entity_ids: Int32Array | number[], connectivity: Int32Array | number[], has_property_ids: boolean, property_ids: Int32Array | number[]): void;
    addSourceField(kind: number, ids: Int32Array | number[], values: Float64Array | number[], has_fixed: boolean, fixed: Uint8Array | number[], merge_target: number): void;
    beginSource(node_ids: Int32Array | number[], coords: Float32Array | number[]): void;
    boundsMax(): Float64Array;
    boundsMin(): Float64Array;
    coords(): Float32Array;
    enableGroupUnion(enabled: boolean): void;
    fieldFixed(index: number): Uint8Array;
    fieldHasFixed(index: number): boolean;
    fieldIds(index: number): Int32Array;
    fieldValues(index: number): Float64Array;
    finish(): void;
    groupConstraintIds(): Int32Array;
    groupKindIds(kind: number): Int32Array;
    groupNodeIds(): Int32Array;
    lastBlockConnectivity(): Int32Array;
    lastBlockEntityIds(): Int32Array;
    lastBlockPropertyIds(): Int32Array;
    lastPartConditionIds(): Int32Array;
    lastPartConstraintIds(): Int32Array;
    lastPartElementIds(): Int32Array;
    lastPartGeometryIds(): Int32Array;
    lastPartNodeIds(): Int32Array;
    constructor(base_node_ids: Int32Array | number[], base_coords: Float32Array | number[]);
    nodeIds(): Int32Array;
    offsetPart(node_ids: Int32Array | number[], element_ids: Int32Array | number[], condition_ids: Int32Array | number[], geometry_ids: Int32Array | number[], constraint_ids: Int32Array | number[], constraint_offset: number): void;
    setPropertyMap(from: Int32Array | number[], to: Int32Array | number[]): void;
    sourceKindIds(kind: number): Int32Array;
    sourceNodeIds(): Int32Array;
    sourceNodeOffset(): number;
    sourceUnmappedPropertyIds(): Int32Array;
}

export class WasmMergeNodes {
    free(): void;
    [Symbol.dispose](): void;
    addBlock(connectivity: Int32Array | number[]): void;
    addField(components: number, ids: Int32Array | number[], values: Float64Array | number[], has_fixed: boolean, fixed: Uint8Array | number[]): void;
    addPart(node_ids: Int32Array | number[]): void;
    blockConnectivity(index: number): Int32Array;
    constraintsJson(): string;
    coords(): Float32Array;
    fieldFixed(index: number): Uint8Array;
    fieldIds(index: number): Int32Array;
    fieldValues(index: number): Float64Array;
    finish(): void;
    constructor(meta_json: string, node_ids: Int32Array | number[], coords: Float32Array | number[]);
    nodeIds(): Int32Array;
    partNodeIds(index: number): Int32Array;
    resultJson(): string;
    setConstraints(json: string): void;
}

export class WasmMeshCompare {
    free(): void;
    [Symbol.dispose](): void;
    addBlock(side: number, index: number, entity_ids: Int32Array | number[], connectivity: Int32Array | number[]): void;
    addPart(side: number, index: number, node_ids: Int32Array | number[], element_ids: Int32Array | number[], condition_ids: Int32Array | number[], geometry_ids: Int32Array | number[], constraint_ids: Int32Array | number[]): void;
    finish(): void;
    constructor(meta_json: string, a_node_ids: Int32Array | number[], a_coords: Float32Array | number[], b_node_ids: Int32Array | number[], b_coords: Float32Array | number[], atol: number, rtol: number);
    resultJson(): string;
}

export class WasmMeshNormals {
    free(): void;
    [Symbol.dispose](): void;
    addBlock(vtk_type: number, count: number, stride: number, entity_ids: Int32Array | number[], connectivity: Int32Array | number[]): void;
    centroids(): Float64Array;
    finish(): void;
    inconsistentIds(): Int32Array;
    constructor(node_ids: Int32Array | number[], coords: Float32Array | number[]);
    normals(): Float64Array;
    statsJson(): string;
}

/**
 * Solver element-quality kernels (Phase 2). One node table, many blocks.
 */
export class WasmMetricsMesh {
    free(): void;
    [Symbol.dispose](): void;
    /**
     * Six values per cell: scaledJacobian, skewness, warpage, taper, radiusRatio,
     * measure. `NaN` = not applicable.
     */
    block(connectivity: Int32Array | number[], count: number, stride: number, shape_id: number, need: number, decomp_kind: number, decomp: Int32Array | number[]): Float64Array;
    constructor(node_ids: Int32Array | number[], coords: Float32Array | number[]);
}

export class WasmModalMass {
    free(): void;
    [Symbol.dispose](): void;
    block(ids: Int32Array | number[], conn: Int32Array | number[], stride: number, corners: number, tets: Uint32Array | number[], densities: Float64Array | number[]): boolean;
    entries(): Float64Array;
    finish(): number;
    constructor(ids: Int32Array | number[], coords: Float32Array | number[], count: number, record_order: boolean);
    project(ids: Int32Array | number[], values: Float64Array | number[], width: number): Float64Array;
}

export class WasmNodalFieldSample {
    free(): void;
    [Symbol.dispose](): void;
    addBlock(index: number, connectivity: Int32Array | number[]): void;
    covered(): Uint8Array;
    errorMessage(): string;
    finish(): void;
    constructor(meta_json: string, node_ids: Int32Array | number[], coords: Float32Array | number[], field_ids: Int32Array | number[], field_values: Float64Array | number[], points: Float64Array | number[]);
    values(): Float64Array;
}

/**
 * OBJ/PLY writer builder (roadmap item 87, OBJ+PLY writer phase): meta JSON
 * in the constructor (blocks pre-classified by TS, PLY scalar field names),
 * bulk arrays streamed in call order, boundary triangles set in bulk.
 */
export class WasmObjPlyWriter {
    free(): void;
    [Symbol.dispose](): void;
    addBlock(connectivity: Int32Array | number[]): void;
    addField(ids: Int32Array | number[], values: Float64Array | number[]): void;
    buildObj(): string;
    buildPly(): string;
    constructor(meta_json: string);
    setBoundaryTris(tris: Int32Array | number[]): void;
    setNodes(node_ids: Int32Array | number[], coords: Float32Array | number[]): void;
}

/**
 * OBJ parse result (roadmap item 87, OBJ phase): staged groups for the
 * shared TypeScript finalizer (`buildBlocksFromOffsets`).
 */
export class WasmObjResult {
    private constructor();
    free(): void;
    [Symbol.dispose](): void;
    blockConnectivity(idx: number): Int32Array;
    blockEntityIds(idx: number): Int32Array;
    coords(): Float32Array;
    /**
     * `{blocks: [{name, vtkCellType, stride, count}], diagnostics: [{line, message}]}`.
     */
    metaJson(): string;
}

/**
 * Result of parsing an MDPA document. Holds typed arrays in WASM linear memory
 * until extracted via bulk-copy getters and freed.
 */
export class WasmParsedMdpa {
    private constructor();
    free(): void;
    [Symbol.dispose](): void;
    blockConnectivity(idx: number): Int32Array;
    blockEntityIds(idx: number): Int32Array;
    blockPropertyIds(idx: number): Int32Array | undefined;
    coords(): Float32Array;
    fieldFixed(idx: number): Uint8Array | undefined;
    fieldIds(idx: number): Int32Array;
    fieldValues(idx: number): Float64Array;
    metaJson(): string;
    nodeIds(): Int32Array;
    subpartIds(flat_idx: number): Int32Array;
}

export class WasmPartMeasures {
    free(): void;
    [Symbol.dispose](): void;
    addBlock(kind: number, vtk_type: number, count: number, stride: number, entity_ids: Int32Array | number[], connectivity: Int32Array | number[]): void;
    addPart(index: number, element_ids: Int32Array | number[], condition_ids: Int32Array | number[], geometry_ids: Int32Array | number[]): void;
    finish(): void;
    constructor(meta_json: string, node_ids: Int32Array | number[], coords: Float32Array | number[]);
    resultJson(): string;
}

export class WasmParticleTracer {
    free(): void;
    [Symbol.dispose](): void;
    addBlock(slot: number, index: number, connectivity: Int32Array | number[]): void;
    advanceFrame(): void;
    beginFrame(slot: number, time: number, node_ids: Int32Array | number[], coords: Float32Array | number[], field_components: number, field_ids: Int32Array | number[], field_values: Float64Array | number[], blocks_json: string): void;
    collectPathline(): void;
    collectStreakline(last_t: number): void;
    finishFrame(slot: number): string;
    initPathline(seeds: Float64Array | number[], t0: number): void;
    initStreakline(seeds: Float64Array | number[], t_start: number, t_end: number, release_count: number): void;
    lineAge(index: number): Float64Array;
    lineCount(): number;
    linePoints(index: number): Float64Array;
    lineReleaseTime(index: number): Float64Array;
    lineSeedIndex(index: number): number;
    lineSpeed(index: number): Float64Array;
    lineTermination(index: number): number;
    lineVelocity(index: number): Float64Array;
    constructor();
    stepPathline(t_cur: number, t_next: number, dt: number): void;
    stepStreakline(t_cur: number, t_next: number, dt: number): void;
}

export class WasmPlaneCut {
    free(): void;
    [Symbol.dispose](): void;
    addBlock(vtk_type: number, count: number, stride: number, entity_ids: Int32Array | number[], connectivity: Int32Array | number[]): void;
    cellIds(): Int32Array;
    edgeNodeA(): Int32Array;
    edgeNodeB(): Int32Array;
    edgeT(): Float32Array;
    finish(): void;
    constructor(meta_json: string, node_ids: Int32Array | number[], coords: Float32Array | number[]);
    points(): Float32Array;
    polyCount(): number;
    polys(): Uint32Array;
}

export class WasmPlyFailure {
    free(): void;
    [Symbol.dispose](): void;
    finish(): void;
    maxValues(ply: number): Float64Array;
    constructor(meta_json: string, field_values: Float64Array | number[]);
    reserveValues(ply: number): Float64Array;
    twaiwuValues(ply: number): Float64Array;
}

/**
 * PLY parse result (roadmap item 87, PLY phase).
 */
export class WasmPlyResult {
    private constructor();
    free(): void;
    [Symbol.dispose](): void;
    blockConnectivity(idx: number): Int32Array;
    blockEntityIds(idx: number): Int32Array;
    coords(): Float32Array;
    fieldValues(idx: number): Float64Array;
    /**
     * `{blocks: [{name, vtkCellType, stride, count}], fields: [{name}], diagnostics: [{line, message}]}`.
     */
    metaJson(): string;
}

export class WasmPolyhedronDecompose {
    free(): void;
    [Symbol.dispose](): void;
    addedParentOffsets(): Int32Array;
    addedParentsFlat(): Int32Array;
    addedPoints(): Float64Array;
    constructor(data: Int32Array | number[], face_offsets: Int32Array | number[], cell_offsets: Int32Array | number[], points: Float64Array | number[], dim: number, first_new_index: number);
    skippedRows(): number;
    tetRow(): Int32Array;
    tets(): Int32Array;
}

export class WasmPredictionCompare {
    free(): void;
    [Symbol.dispose](): void;
    constructor(components: number, limit: number, ref_ids: Int32Array | number[], ref_values: Float64Array | number[], pred_ids: Int32Array | number[], pred_values: Float64Array | number[]);
    resultJson(): string;
}

/**
 * Mid-edge node insertion for linear -> quadratic (roadmap item 87, Phase 3b).
 */
export class WasmQuadraticBuilder {
    free(): void;
    [Symbol.dispose](): void;
    /**
     * New connectivity (corners then mid-edge ids), or `undefined` when the
     * cell type has no quadratic counterpart.
     */
    convertBlock(vtk_type: number, connectivity: Int32Array | number[], count: number, stride: number): Int32Array | undefined;
    midCoords(): Float32Array;
    newIds(): Int32Array;
    constructor(node_ids: Int32Array | number[], node_count: number, coords: Float32Array | number[], next_id: number);
    parents(): Int32Array;
}

export class WasmRefineSelective {
    free(): void;
    [Symbol.dispose](): void;
    addBlock(kind: string, name: string, vtk_type: number, count: number, stride: number, entity_ids: Int32Array | number[], connectivity: Int32Array | number[], has_property_ids: boolean, property_ids: Int32Array | number[]): void;
    addField(kind: string, variable: string, components: number, ids: Int32Array | number[], values: Float64Array | number[]): void;
    addPart(node_ids: Int32Array | number[], element_ids: Int32Array | number[], condition_ids: Int32Array | number[], geometry_ids: Int32Array | number[]): void;
    blockConnectivity(index: number): Int32Array;
    blockEntityIds(index: number): Int32Array;
    blockPropertyIds(index: number): Int32Array;
    coords(): Float32Array;
    errorMessage(): string;
    fieldIds(index: number): Int32Array;
    fieldValues(index: number): Float64Array;
    finish(): void;
    greenIds(kind_index: number): Int32Array;
    constructor(meta_json: string, node_ids: Int32Array | number[], coords: Float32Array | number[]);
    nextSelected(kind_index: number): Int32Array;
    nodeIds(): Int32Array;
    partConditionIds(index: number): Int32Array;
    partElementIds(index: number): Int32Array;
    partGeometryIds(index: number): Int32Array;
    partNodeIds(index: number): Int32Array;
    resultJson(): string;
    setSelection(elements: Int32Array | number[], conditions: Int32Array | number[], geometries: Int32Array | number[]): void;
}

export class WasmRefineUniform {
    free(): void;
    [Symbol.dispose](): void;
    addBlock(kind: string, name: string, vtk_type: number, count: number, stride: number, entity_ids: Int32Array | number[], connectivity: Int32Array | number[], has_property_ids: boolean, property_ids: Int32Array | number[]): void;
    addField(kind: string, variable: string, components: number, ids: Int32Array | number[], values: Float64Array | number[]): void;
    addPart(node_ids: Int32Array | number[], element_ids: Int32Array | number[], condition_ids: Int32Array | number[], geometry_ids: Int32Array | number[]): void;
    blockConnectivity(index: number): Int32Array;
    blockEntityIds(index: number): Int32Array;
    blockPropertyIds(index: number): Int32Array;
    coords(): Float32Array;
    errorMessage(): string;
    fieldIds(index: number): Int32Array;
    fieldValues(index: number): Float64Array;
    finish(): void;
    greenIds(kind_index: number): Int32Array;
    constructor(meta_json: string, node_ids: Int32Array | number[], coords: Float32Array | number[]);
    nodeIds(): Int32Array;
    partConditionIds(index: number): Int32Array;
    partElementIds(index: number): Int32Array;
    partGeometryIds(index: number): Int32Array;
    partNodeIds(index: number): Int32Array;
    resultJson(): string;
}

export class WasmRemeshFields {
    free(): void;
    [Symbol.dispose](): void;
    addField(kind: string, variable: string, components: number, ids: Int32Array | number[], values: Float64Array | number[]): void;
    addSourceBlock(kind: string, vtk_type: number, count: number, stride: number, entity_ids: Int32Array | number[], connectivity: Int32Array | number[]): void;
    addTargetBlock(kind: string, count: number, stride: number, entity_ids: Int32Array | number[], connectivity: Int32Array | number[]): void;
    fieldIds(index: number): Int32Array;
    fieldValues(index: number): Float64Array;
    finish(): void;
    constructor(meta_json: string, source_node_ids: Int32Array | number[], source_coords: Float32Array | number[], target_node_ids: Int32Array | number[], target_coords: Float32Array | number[]);
    resultJson(): string;
}

export class WasmRemeshRebuild {
    free(): void;
    [Symbol.dispose](): void;
    addHarvestCat(cat: number, conn: Int32Array | number[], refs: Int32Array | number[]): void;
    blockConnectivity(index: number): Int32Array;
    blockEntityIds(index: number): Int32Array;
    finish(): void;
    mmgPartConditionIds(index: number): Int32Array;
    mmgPartElementIds(index: number): Int32Array;
    mmgPartGeometryIds(index: number): Int32Array;
    mmgPartNodeIds(index: number): Int32Array;
    constructor(meta_json: string);
    partConditionIds(index: number): Int32Array;
    partElementIds(index: number): Int32Array;
    partGeometryIds(index: number): Int32Array;
    partNodeIds(index: number): Int32Array;
    resultJson(): string;
}

export class WasmRemeshStage {
    free(): void;
    [Symbol.dispose](): void;
    addBlock(kind: number, name: string, vtk_type: number, count: number, stride: number, entity_ids: Int32Array | number[], connectivity: Int32Array | number[]): void;
    addPart(path: string, element_ids: Int32Array | number[], condition_ids: Int32Array | number[], geometry_ids: Int32Array | number[]): void;
    catConn(cat: number): Int32Array;
    catRefs(cat: number): Int32Array;
    coords(): Float64Array;
    edgeSizes(): Float64Array;
    finish(): void;
    constructor(meta_json: string, node_ids: Int32Array | number[], coords: Float32Array | number[], diag: number);
    origIds(): Int32Array;
    resultJson(): string;
}

export class WasmRemoveOrphanNodes {
    free(): void;
    [Symbol.dispose](): void;
    addBlock(connectivity: Int32Array | number[]): void;
    addField(components: number, ids: Int32Array | number[], values: Float64Array | number[], has_fixed: boolean, fixed: Uint8Array | number[]): void;
    addPart(node_ids: Int32Array | number[]): void;
    coords(): Float32Array;
    fieldFixed(index: number): Uint8Array;
    fieldIds(index: number): Int32Array;
    fieldValues(index: number): Float64Array;
    finish(): void;
    constructor(meta_json: string, node_ids: Int32Array | number[], coords: Float32Array | number[]);
    nodeIds(): Int32Array;
    resultJson(): string;
    setConstraintNodes(ids: Int32Array | number[]): void;
}

export class WasmRenumber {
    free(): void;
    [Symbol.dispose](): void;
    addBlock(kind: number, entity_ids: Int32Array | number[], connectivity: Int32Array | number[]): void;
    addField(kind: number, components: number, ids: Int32Array | number[], values: Float64Array | number[], has_fixed: boolean, fixed: Uint8Array | number[]): void;
    addPart(node_ids: Int32Array | number[], element_ids: Int32Array | number[], condition_ids: Int32Array | number[], geometry_ids: Int32Array | number[], constraint_ids: Int32Array | number[]): void;
    blockConnectivity(index: number): Int32Array;
    blockEntityIds(index: number): Int32Array;
    constraintsJson(): string;
    fieldFixed(index: number): Uint8Array;
    fieldIds(index: number): Int32Array;
    fieldValues(index: number): Float64Array;
    finish(): void;
    constructor(meta_json: string, node_ids: Int32Array | number[]);
    nodeIds(): Int32Array;
    partConditionIds(index: number): Int32Array;
    partConstraintIds(index: number): Int32Array;
    partElementIds(index: number): Int32Array;
    partGeometryIds(index: number): Int32Array;
    partNodeIds(index: number): Int32Array;
    resultJson(): string;
    setConstraints(json: string): void;
}

export class WasmRevolvedIntegrate {
    free(): void;
    [Symbol.dispose](): void;
    addBlock(index: number, entity_ids: Int32Array | number[], connectivity: Int32Array | number[]): void;
    addField(kind: number, variable: string, components: number, ids: Int32Array | number[], values: Float64Array | number[]): void;
    addPart(index: number, element_ids: Int32Array | number[], condition_ids: Int32Array | number[]): void;
    finish(): void;
    constructor(meta_json: string, node_ids: Int32Array | number[], coords: Float32Array | number[]);
    resultJson(): string;
}

export class WasmSectionResultant {
    free(): void;
    [Symbol.dispose](): void;
    addBlock(count: number, stride: number, entity_ids: Int32Array | number[], connectivity: Int32Array | number[]): void;
    addPart(path_id: number, element_ids: Int32Array | number[]): void;
    finish(): void;
    constructor(meta_json: string, node_ids: Int32Array | number[], coords: Float32Array | number[], f_ids: Int32Array | number[], f_values: Float64Array | number[], m_ids: Int32Array | number[], m_values: Float64Array | number[]);
    resultJson(): string;
}

export class WasmSelectCells {
    free(): void;
    [Symbol.dispose](): void;
    addBlock(kind: string, _name: string, _vtk_type: number, count: number, stride: number, entity_ids: Int32Array | number[], connectivity: Int32Array | number[], has_property_ids: boolean, property_ids: Int32Array | number[]): void;
    addField(kind: number, components: number, ids: Int32Array | number[], values: Float64Array | number[], has_fixed: boolean, fixed: Uint8Array | number[]): void;
    addPart(node_ids: Int32Array | number[], element_ids: Int32Array | number[], condition_ids: Int32Array | number[], geometry_ids: Int32Array | number[], constraint_ids: Int32Array | number[]): void;
    blockConnectivity(index: number): Int32Array;
    blockEntityIds(index: number): Int32Array;
    blockPropertyIds(index: number): Int32Array;
    constraintsJson(): string;
    coords(): Float32Array;
    fieldFixed(index: number): Uint8Array;
    fieldIds(index: number): Int32Array;
    fieldValues(index: number): Float64Array;
    finish(): void;
    constructor(meta_json: string, node_ids: Int32Array | number[], coords: Float32Array | number[]);
    nodeIds(): Int32Array;
    partConditionIds(index: number): Int32Array;
    partConstraintIds(index: number): Int32Array;
    partElementIds(index: number): Int32Array;
    partGeometryIds(index: number): Int32Array;
    partNodeIds(index: number): Int32Array;
    resultJson(): string;
    setConstraints(json: string): void;
    setDead(kind: number, ids: Int32Array | number[]): void;
    setKeep(kind: number, ids: Int32Array | number[]): void;
}

export class WasmSetElementRadius {
    free(): void;
    [Symbol.dispose](): void;
    addBlock(entity_ids: Int32Array | number[]): void;
    finish(): void;
    ids(): Int32Array;
    constructor(meta_json: string, value: number, has_scope: boolean, scoped_ids: Int32Array | number[], has_existing: boolean, existing_ids: Int32Array | number[], existing_values: Float64Array | number[]);
    resultJson(): string;
    values(): Float64Array;
}

export class WasmShellCells {
    free(): void;
    [Symbol.dispose](): void;
    addBlock(block_ordinal: number, count: number, stride: number, corner_count: number, entity_ids: Int32Array | number[], has_property_ids: boolean, connectivity: Int32Array | number[], property_ids: Int32Array | number[]): void;
    addProperty(id: number, thickness: number, offset: number): void;
    blockOrdinals(): Uint32Array;
    cellIndices(): Uint32Array;
    corners(): Int32Array;
    entityIds(): Int32Array;
    constructor(node_count: number, node_ids: Int32Array | number[], coords: Float32Array | number[]);
    normals(): Float64Array;
    offsets(): Float64Array;
    skipped(): number;
    thicknesses(): Float64Array;
}

export class WasmShellSlab {
    free(): void;
    [Symbol.dispose](): void;
    addCells(corner_counts: Uint8Array | number[], corners: Int32Array | number[], thicknesses: Float64Array | number[], offsets: Float64Array | number[]): void;
    constructor(exaggeration: number, node_ids: Int32Array | number[], node_coords: Float64Array | number[]);
    points(): Float32Array;
    polys(): Uint32Array;
    skipped(): number;
}

export class WasmSimplexify {
    free(): void;
    [Symbol.dispose](): void;
    addBlock(index: number, entity_ids: Int32Array | number[], property_ids: Int32Array | number[], connectivity: Int32Array | number[]): void;
    blockConnectivity(index: number): Int32Array;
    blockEntityIds(index: number): Int32Array;
    blockMetaJson(): string;
    blockPropertyIds(index: number): Int32Array;
    fieldIds(index: number): Int32Array;
    fieldValues(index: number): Float64Array;
    constructor(meta_json: string);
    producedSimplices(): number;
    replicateField(kind: number, components: number, ids: Int32Array | number[], values: Float64Array | number[]): number;
    replicateIds(kind: number, ids: Int32Array | number[]): Int32Array;
    skippedJson(): string;
    splitCells(): number;
}

/**
 * Boundary-skin extraction (roadmap item 87, Phase 2).
 */
export class WasmSkinExtractor {
    free(): void;
    [Symbol.dispose](): void;
    addSurfaceBlock(vtk_type: number, connectivity: Int32Array | number[], count: number, stride: number): void;
    addVolumeBlock(vtk_type: number, connectivity: Int32Array | number[], count: number, stride: number): void;
    finish(): number;
    groupConnectivity(idx: number): Int32Array;
    groupCount(): number;
    groupEntityIds(idx: number): Int32Array;
    groupFaceCount(idx: number): number;
    groupStride(idx: number): number;
    groupVtkType(idx: number): number;
    constructor(node_ids: Int32Array | number[]);
}

export class WasmSolidSectionResultant {
    free(): void;
    [Symbol.dispose](): void;
    addBlock(vtk_type: number, count: number, stride: number, entity_ids: Int32Array | number[], connectivity: Int32Array | number[]): void;
    addPart(path_id: number, element_ids: Int32Array | number[]): void;
    errorMessage(): string;
    finish(): void;
    constructor(meta_json: string, node_ids: Int32Array | number[], coords: Float32Array | number[], stress_ids: Int32Array | number[], stress_values: Float64Array | number[]);
    resultJson(): string;
}

export class WasmSphereStats {
    free(): void;
    [Symbol.dispose](): void;
    addBlock(count: number, entity_ids: Int32Array | number[], connectivity: Int32Array | number[]): void;
    blockCount(): number;
    cells(): number;
    finish(): void;
    constructor(meta_json: string, field_ids: Int32Array | number[], field_values: Float64Array | number[]);
    radiusMax(): number;
    radiusMin(): number;
    withRadius(): number;
}

/**
 * STL parse result (roadmap item 87, Phase 3a).
 */
export class WasmStlResult {
    private constructor();
    free(): void;
    [Symbol.dispose](): void;
    coords(): Float32Array;
    /**
     * `{nodeCount, solids: [name], diagnostics: [{line, message}]}`.
     */
    metaJson(): string;
    solidConnectivity(idx: number): Int32Array;
    solidEntityIds(idx: number): Int32Array;
}

export class WasmStreamlineTracer {
    free(): void;
    [Symbol.dispose](): void;
    addBlock(index: number, connectivity: Int32Array | number[]): void;
    errorMessage(): string;
    finish(): void;
    lastTermination(): number;
    lineArclength(): Float64Array;
    linePoints(): Float64Array;
    lineSpeed(): Float64Array;
    lineVelocity(): Float64Array;
    constructor(meta_json: string, node_ids: Int32Array | number[], coords: Float32Array | number[], field_ids: Int32Array | number[], field_values: Float64Array | number[]);
    traceSeed(sign: number, sx: number, sy: number, sz: number): number;
}

export class WasmStressError {
    free(): void;
    [Symbol.dispose](): void;
    addBlock(name: string, stride: number, count: number, entity_ids: Int32Array | number[], property_ids: Int32Array | number[], connectivity: Int32Array | number[]): void;
    addPart(group_id: number, element_ids: Int32Array | number[]): void;
    elementIds(): Int32Array;
    energyError(): number;
    finish(): void;
    flaggedIds(): Int32Array;
    constructor(meta_json: string, node_ids: Int32Array | number[], coords: Float32Array | number[], disp_ids: Int32Array | number[], disp_values: Float64Array | number[], disp_components: number);
    numEvaluated(): number;
    numSkipped(): number;
    relativeErrorPercent(): number;
    strainEnergyNorm(): number;
    values(): Float64Array;
}

export class WasmStressLinearization {
    free(): void;
    [Symbol.dispose](): void;
    addBlock(index: number, connectivity: Int32Array | number[]): void;
    errorMessage(): string;
    finish(): void;
    constructor(meta_json: string, node_ids: Int32Array | number[], coords: Float32Array | number[], field_ids: Int32Array | number[], field_values: Float64Array | number[], positions: Float64Array | number[], distances: Float64Array | number[]);
    reportJson(): string;
    sampleData(): Float64Array;
}

/**
 * Surface-defect walk behind `surfaceDefects.ts` (roadmap item 87, Phase 3d).
 */
export class WasmSurfaceDefects {
    free(): void;
    [Symbol.dispose](): void;
    addBlock(corners: number, stride: number, connectivity: Int32Array | number[], count: number): void;
    boundaryEdges(): Int32Array;
    degenerateFaces(): Uint32Array;
    faceCount(): number;
    inconsistentFaces(): Uint32Array;
    constructor(node_ids: Int32Array | number[], coords: Float32Array | number[]);
    nonManifoldEdges(): Int32Array;
}

/**
 * Boundary triangles behind the STL/OBJ/PLY writers (roadmap item 87, Phase 3d).
 */
export class WasmSurfaceTris {
    free(): void;
    [Symbol.dispose](): void;
    addBlock(volume: boolean, corners: number, faces: Int32Array | number[], stride: number, connectivity: Int32Array | number[], count: number): void;
    finish(volume_only: boolean): Uint32Array;
    constructor(node_ids: Int32Array | number[]);
}

export class WasmTemporalStats {
    free(): void;
    [Symbol.dispose](): void;
    addFrame(components: number, time: number, weight: number, ids: Int32Array | number[], values: Float64Array | number[]): void;
    finish(frames_processed: number, missing_field_frames: number): void;
    gapsValues(): Float64Array;
    ids(): Int32Array;
    maxValues(): Float64Array;
    meanValues(): Float64Array;
    minValues(): Float64Array;
    constructor(meta_json: string);
    resultJson(): string;
    rmsValues(): Float64Array;
    stdValues(): Float64Array;
    timeOfMaxValues(): Float64Array;
}

export class WasmTensorInvariants {
    free(): void;
    [Symbol.dispose](): void;
    addBlock(block_kind: number, count: number, stride: number, entity_ids: Int32Array | number[], connectivity: Int32Array | number[]): void;
    cylindricalBuffer(): Float64Array;
    finish(): void;
    glyphAxes(): Float32Array;
    glyphCount(): number;
    glyphPoints(): Float32Array;
    glyphValues(): Float32Array;
    invariantBuffer(k: number): Float64Array;
    constructor(meta_json: string, node_ids: Int32Array | number[], coords: Float32Array | number[]);
    setField(ids: Int32Array | number[], values: Float64Array | number[]): void;
}

export class WasmThresholdCells {
    free(): void;
    [Symbol.dispose](): void;
    addBlock(kind: number, count: number, stride: number, entity_ids: Int32Array | number[], connectivity: Int32Array | number[]): void;
    conditionIds(): Int32Array;
    elementIds(): Int32Array;
    finish(): void;
    constructor(meta_json: string, components: number, lo: number, hi: number, field_ids: Int32Array | number[], field_values: Float64Array | number[]);
}

export class WasmTimeExtrude {
    free(): void;
    [Symbol.dispose](): void;
    addBlock(count: number, stride: number, entity_ids: Int32Array | number[], has_property_ids: boolean, connectivity: Int32Array | number[], property_ids: Int32Array | number[]): void;
    addFieldFrame(field_index: number, k: number, ids: Int32Array | number[], values: Float64Array | number[]): void;
    addField(row_count: number, components: number): number;
    addFrameCoords(k: number, coords: Float32Array | number[]): void;
    blockConnectivity(index: number): Int32Array;
    blockEntityIds(index: number): Int32Array;
    blockPropertyIds(index: number): Int32Array;
    coords(): Float32Array;
    fieldIds(index: number): Int32Array;
    fieldValues(index: number): Float64Array;
    constructor(frame_count: number, node_count: number, node_stride: number, entity_stride: number, times: Float64Array | number[], scale: number, base_node_ids: Int32Array | number[]);
    nodeIds(): Int32Array;
    timeValues(): Float64Array;
}

export class WasmTransformCoords {
    free(): void;
    [Symbol.dispose](): void;
    boundsMax(): Float64Array;
    boundsMin(): Float64Array;
    coords(): Float32Array;
    finish(): void;
    constructor(meta_json: string, node_ids: Int32Array | number[], coords: Float32Array | number[], selected_ids: Int32Array | number[], params_slice: Float64Array | number[]);
}

export class WasmTransformField {
    free(): void;
    [Symbol.dispose](): void;
    addBlock(block_kind: number, count: number, stride: number, entity_ids: Int32Array | number[], connectivity: Int32Array | number[]): void;
    finish(): void;
    constructor(meta_json: string, node_ids: Int32Array | number[], coords: Float32Array | number[]);
    resultJson(): string;
    setField(ids: Int32Array | number[], values: Float64Array | number[]): void;
    values(): Float64Array;
}

/**
 * Legacy VTK writer builder (roadmap item 87, legacy-VTK writer phase):
 * meta JSON in the constructor, bulk arrays streamed in call order
 * (blocks in meta order, then fields in meta order), `build()` renders the
 * byte-identical text the TS writer produces.
 */
export class WasmVtkLegacyWriter {
    free(): void;
    [Symbol.dispose](): void;
    addBlock(entity_ids: Int32Array | number[], connectivity: Int32Array | number[]): void;
    addField(ids: Int32Array | number[], values: Float64Array | number[]): void;
    build(): string;
    constructor(meta_json: string);
    setNodes(node_ids: Int32Array | number[], coords: Float32Array | number[]): void;
}

/**
 * Legacy VTK ASCII parse result (roadmap item 87, legacy-VTK phase).
 */
export class WasmVtkResult {
    private constructor();
    free(): void;
    [Symbol.dispose](): void;
    blockConnectivity(idx: number): Int32Array;
    blockEntityIds(idx: number): Int32Array;
    coords(): Float32Array;
    fieldValues(idx: number): Float64Array;
    /**
     * `{blocks: [{name, vtkCellType, stride, count}], fields: [{name, kind, components, tuples, numericType}], expansion: [i32], nCellsActual, diagnostics}`.
     */
    metaJson(): string;
}

/**
 * VTK XML writer builder (roadmap item 87, XML-writer phase): same
 * bulk-transfer shape as `WasmVtkLegacyWriter`, plus the polyhedra side
 * channel and `buildVtu`/`buildVtp` rendering.
 */
export class WasmVtkXmlWriter {
    free(): void;
    [Symbol.dispose](): void;
    addBlock(entity_ids: Int32Array | number[], connectivity: Int32Array | number[]): void;
    addField(ids: Int32Array | number[], values: Float64Array | number[]): void;
    buildVtp(): string;
    buildVtu(): string;
    constructor(meta_json: string);
    setNodes(node_ids: Int32Array | number[], coords: Float32Array | number[]): void;
    setPolyhedra(count: number, nodes: Int32Array | number[], face_offsets: Int32Array | number[], cell_offsets: Int32Array | number[], child_offsets: Int32Array | number[], child_ids: Int32Array | number[], apex_node_ids: Int32Array | number[]): void;
}

/**
 * Render ASCII STL text from coords + triangle indices (roadmap item 87,
 * STL-writer phase); the boundary walk stays in `surfaceTrianglesHost`.
 */
export function buildStlText(name: string, coords: Float32Array | number[], tris: Int32Array | number[]): string;

/**
 * Deterministic 64-bit FNV-1a hex hash of node count, node ids and coordinates.
 */
export function meshGeometryHash(node_count: number, node_ids: Int32Array | number[], coords: Float32Array | number[]): string;

export function nearestGauss(coords: Float32Array | number[], queries: Float64Array | number[]): Int32Array;

export function parseAsciiNumbers(bytes: Uint8Array | number[]): Float64Array | undefined;

/**
 * Parse an entire UTF-8 MDPA buffer in one shot.
 */
export function parseMdpaBytes(bytes: Uint8Array | number[]): WasmParsedMdpa;

/**
 * Parse an OBJ buffer; `undefined` when the TypeScript parser must handle it.
 */
export function parseObjBytes(bytes: Uint8Array | number[]): WasmObjResult | undefined;

/**
 * Parse a PLY buffer; `undefined` when the TypeScript parser must handle it.
 */
export function parsePlyBytes(bytes: Uint8Array | number[]): WasmPlyResult | undefined;

/**
 * Parse an STL buffer; `undefined` when the TypeScript parser must handle it.
 */
export function parseStlBytes(bytes: Uint8Array | number[]): WasmStlResult | undefined;

/**
 * Parse a legacy VTK ASCII buffer; `undefined` when the TS parser must handle it.
 */
export function parseVtkBytes(bytes: Uint8Array | number[]): WasmVtkResult | undefined;

export function reduceFieldValues(rows: number, components: number, values: Float64Array | number[], reduction: string): number;

export type InitInput = RequestInfo | URL | Response | BufferSource | WebAssembly.Module;

export interface InitOutput {
    readonly memory: WebAssembly.Memory;
    readonly __wbg_wasmalequality_free: (a: number, b: number) => void;
    readonly __wbg_wasmapplydisplacement_free: (a: number, b: number) => void;
    readonly __wbg_wasmaveragefield_free: (a: number, b: number) => void;
    readonly __wbg_wasmbeamdrawing_free: (a: number, b: number) => void;
    readonly __wbg_wasmbeamlocalaxes_free: (a: number, b: number) => void;
    readonly __wbg_wasmbeamsegments_free: (a: number, b: number) => void;
    readonly __wbg_wasmbeamstats_free: (a: number, b: number) => void;
    readonly __wbg_wasmboundaryflux_free: (a: number, b: number) => void;
    readonly __wbg_wasmcellinversion_free: (a: number, b: number) => void;
    readonly __wbg_wasmcollapseslivers_free: (a: number, b: number) => void;
    readonly __wbg_wasmcomparefield_free: (a: number, b: number) => void;
    readonly __wbg_wasmconditionfield_free: (a: number, b: number) => void;
    readonly __wbg_wasmconnectedcomponents_free: (a: number, b: number) => void;
    readonly __wbg_wasmcropmesh_free: (a: number, b: number) => void;
    readonly __wbg_wasmdefaultbeamradius_free: (a: number, b: number) => void;
    readonly __wbg_wasmdefaultsphereradius_free: (a: number, b: number) => void;
    readonly __wbg_wasmdeformoutline_free: (a: number, b: number) => void;
    readonly __wbg_wasmdeletesubmodelpart_free: (a: number, b: number) => void;
    readonly __wbg_wasmdetectlattice_free: (a: number, b: number) => void;
    readonly __wbg_wasmdisplaybuilder_free: (a: number, b: number) => void;
    readonly __wbg_wasmelementmeasures_free: (a: number, b: number) => void;
    readonly __wbg_wasmexplode_free: (a: number, b: number) => void;
    readonly __wbg_wasmfeaturenormals_free: (a: number, b: number) => void;
    readonly __wbg_wasmfieldcalc_free: (a: number, b: number) => void;
    readonly __wbg_wasmfieldconvertunits_free: (a: number, b: number) => void;
    readonly __wbg_wasmfieldhistogram_free: (a: number, b: number) => void;
    readonly __wbg_wasmflowbalance_free: (a: number, b: number) => void;
    readonly __wbg_wasmformulaselect_free: (a: number, b: number) => void;
    readonly __wbg_wasmfrequencypeak_free: (a: number, b: number) => void;
    readonly __wbg_wasmgeommesh_free: (a: number, b: number) => void;
    readonly __wbg_wasmisoextractor_free: (a: number, b: number) => void;
    readonly __wbg_wasmlabelpicker_free: (a: number, b: number) => void;
    readonly __wbg_wasmlabelpickresult_free: (a: number, b: number) => void;
    readonly __wbg_wasmlayoutbuilder_free: (a: number, b: number) => void;
    readonly __wbg_wasmlimitcheck_free: (a: number, b: number) => void;
    readonly __wbg_wasmlinearize_free: (a: number, b: number) => void;
    readonly __wbg_wasmloadcasetarget_free: (a: number, b: number) => void;
    readonly __wbg_wasmmdpastreamparser_free: (a: number, b: number) => void;
    readonly __wbg_wasmmdpasummaryscanner_free: (a: number, b: number) => void;
    readonly __wbg_wasmmdpawriter_free: (a: number, b: number) => void;
    readonly __wbg_wasmmergemesh_free: (a: number, b: number) => void;
    readonly __wbg_wasmmergenodes_free: (a: number, b: number) => void;
    readonly __wbg_wasmmeshcompare_free: (a: number, b: number) => void;
    readonly __wbg_wasmmeshnormals_free: (a: number, b: number) => void;
    readonly __wbg_wasmmetricsmesh_free: (a: number, b: number) => void;
    readonly __wbg_wasmmodalmass_free: (a: number, b: number) => void;
    readonly __wbg_wasmnodalfieldsample_free: (a: number, b: number) => void;
    readonly __wbg_wasmobjplywriter_free: (a: number, b: number) => void;
    readonly __wbg_wasmobjresult_free: (a: number, b: number) => void;
    readonly __wbg_wasmparsedmdpa_free: (a: number, b: number) => void;
    readonly __wbg_wasmparticletracer_free: (a: number, b: number) => void;
    readonly __wbg_wasmpartmeasures_free: (a: number, b: number) => void;
    readonly __wbg_wasmplanecut_free: (a: number, b: number) => void;
    readonly __wbg_wasmplyfailure_free: (a: number, b: number) => void;
    readonly __wbg_wasmplyresult_free: (a: number, b: number) => void;
    readonly __wbg_wasmpolyhedrondecompose_free: (a: number, b: number) => void;
    readonly __wbg_wasmpredictioncompare_free: (a: number, b: number) => void;
    readonly __wbg_wasmquadraticbuilder_free: (a: number, b: number) => void;
    readonly __wbg_wasmrefineselective_free: (a: number, b: number) => void;
    readonly __wbg_wasmrefineuniform_free: (a: number, b: number) => void;
    readonly __wbg_wasmremeshfields_free: (a: number, b: number) => void;
    readonly __wbg_wasmremeshrebuild_free: (a: number, b: number) => void;
    readonly __wbg_wasmremeshstage_free: (a: number, b: number) => void;
    readonly __wbg_wasmremoveorphannodes_free: (a: number, b: number) => void;
    readonly __wbg_wasmrenumber_free: (a: number, b: number) => void;
    readonly __wbg_wasmrevolvedintegrate_free: (a: number, b: number) => void;
    readonly __wbg_wasmsectionresultant_free: (a: number, b: number) => void;
    readonly __wbg_wasmselectcells_free: (a: number, b: number) => void;
    readonly __wbg_wasmsetelementradius_free: (a: number, b: number) => void;
    readonly __wbg_wasmshellcells_free: (a: number, b: number) => void;
    readonly __wbg_wasmshellslab_free: (a: number, b: number) => void;
    readonly __wbg_wasmsimplexify_free: (a: number, b: number) => void;
    readonly __wbg_wasmskinextractor_free: (a: number, b: number) => void;
    readonly __wbg_wasmsolidsectionresultant_free: (a: number, b: number) => void;
    readonly __wbg_wasmspherestats_free: (a: number, b: number) => void;
    readonly __wbg_wasmstlresult_free: (a: number, b: number) => void;
    readonly __wbg_wasmstreamlinetracer_free: (a: number, b: number) => void;
    readonly __wbg_wasmstresserror_free: (a: number, b: number) => void;
    readonly __wbg_wasmstresslinearization_free: (a: number, b: number) => void;
    readonly __wbg_wasmsurfacedefects_free: (a: number, b: number) => void;
    readonly __wbg_wasmsurfacetris_free: (a: number, b: number) => void;
    readonly __wbg_wasmtemporalstats_free: (a: number, b: number) => void;
    readonly __wbg_wasmtensorinvariants_free: (a: number, b: number) => void;
    readonly __wbg_wasmthresholdcells_free: (a: number, b: number) => void;
    readonly __wbg_wasmtimeextrude_free: (a: number, b: number) => void;
    readonly __wbg_wasmtransformcoords_free: (a: number, b: number) => void;
    readonly __wbg_wasmtransformfield_free: (a: number, b: number) => void;
    readonly __wbg_wasmvtklegacywriter_free: (a: number, b: number) => void;
    readonly __wbg_wasmvtkresult_free: (a: number, b: number) => void;
    readonly __wbg_wasmvtkxmlwriter_free: (a: number, b: number) => void;
    readonly buildStlText: (a: number, b: number, c: number, d: number, e: number, f: number) => [number, number];
    readonly meshGeometryHash: (a: number, b: number, c: number, d: number, e: number) => [number, number];
    readonly nearestGauss: (a: number, b: number, c: number, d: number) => [number, number];
    readonly parseAsciiNumbers: (a: number, b: number) => any;
    readonly parseMdpaBytes: (a: number, b: number) => number;
    readonly parseObjBytes: (a: number, b: number) => number;
    readonly parsePlyBytes: (a: number, b: number) => number;
    readonly parseStlBytes: (a: number, b: number) => number;
    readonly parseVtkBytes: (a: number, b: number) => number;
    readonly reduceFieldValues: (a: number, b: number, c: number, d: number, e: number, f: number) => number;
    readonly wasmalequality_addBlock: (a: number, b: number, c: number, d: number, e: number, f: number, g: number, h: number) => void;
    readonly wasmalequality_beginFrame: (a: number, b: number, c: number, d: number, e: number, f: number, g: number, h: number, i: number, j: number, k: number) => void;
    readonly wasmalequality_finishFrame: (a: number) => void;
    readonly wasmalequality_new: () => number;
    readonly wasmalequality_resultJson: (a: number) => [number, number];
    readonly wasmapplydisplacement_boundsMax: (a: number) => any;
    readonly wasmapplydisplacement_boundsMin: (a: number) => any;
    readonly wasmapplydisplacement_coords: (a: number) => any;
    readonly wasmapplydisplacement_finish: (a: number) => void;
    readonly wasmapplydisplacement_new: (a: number, b: number, c: number, d: number, e: number, f: number, g: number, h: number, i: number, j: number, k: number) => [number, number, number];
    readonly wasmapplydisplacement_resultJson: (a: number) => [number, number];
    readonly wasmaveragefield_addBlock: (a: number, b: number, c: number, d: number, e: number, f: number, g: number, h: number, i: number) => void;
    readonly wasmaveragefield_finish: (a: number) => void;
    readonly wasmaveragefield_ids: (a: number) => any;
    readonly wasmaveragefield_new: (a: number, b: number, c: number, d: number, e: number, f: number) => [number, number, number];
    readonly wasmaveragefield_values: (a: number) => any;
    readonly wasmbeamdrawing_addBlock: (a: number, b: number, c: number, d: number, e: number, f: number, g: number, h: number, i: number, j: number) => void;
    readonly wasmbeamdrawing_addProperty: (a: number, b: number, c: number, d: number, e: number, f: number) => void;
    readonly wasmbeamdrawing_axes: (a: number) => any;
    readonly wasmbeamdrawing_centers: (a: number) => any;
    readonly wasmbeamdrawing_equivalent: (a: number) => number;
    readonly wasmbeamdrawing_new: (a: number, b: number, c: number, d: number, e: number, f: number, g: number, h: number, i: number, j: number, k: number, l: number) => [number, number, number];
    readonly wasmbeamdrawing_profileEquivalent: (a: number) => any;
    readonly wasmbeamdrawing_profileH: (a: number) => any;
    readonly wasmbeamdrawing_profileShape: (a: number) => any;
    readonly wasmbeamdrawing_profileW: (a: number) => any;
    readonly wasmbeamdrawing_skipped: (a: number) => number;
    readonly wasmbeamlocalaxes_addBlock: (a: number, b: number, c: number, d: number, e: number, f: number, g: number, h: number, i: number, j: number, k: number, l: number) => void;
    readonly wasmbeamlocalaxes_addProperty: (a: number, b: number, c: number) => void;
    readonly wasmbeamlocalaxes_new: (a: number, b: number, c: number, d: number, e: number, f: number, g: number, h: number, i: number, j: number, k: number, l: number, m: number, n: number, o: number) => number;
    readonly wasmbeamlocalaxes_orderBlock: (a: number) => any;
    readonly wasmbeamlocalaxes_orderIndex: (a: number) => any;
    readonly wasmbeamlocalaxes_unresolvable: (a: number) => number;
    readonly wasmbeamlocalaxes_x: (a: number) => any;
    readonly wasmbeamlocalaxes_y: (a: number) => any;
    readonly wasmbeamlocalaxes_z: (a: number) => any;
    readonly wasmbeamsegments_addBlock: (a: number, b: number, c: number, d: number, e: number, f: number, g: number, h: number, i: number, j: number) => void;
    readonly wasmbeamsegments_addProperty: (a: number, b: number, c: number) => void;
    readonly wasmbeamsegments_axes: (a: number) => any;
    readonly wasmbeamsegments_centers: (a: number) => any;
    readonly wasmbeamsegments_count: (a: number) => number;
    readonly wasmbeamsegments_new: (a: number, b: number, c: number, d: number, e: number, f: number, g: number, h: number, i: number, j: number, k: number, l: number) => [number, number, number];
    readonly wasmbeamsegments_radii: (a: number) => any;
    readonly wasmbeamsegments_skipped: (a: number) => number;
    readonly wasmbeamstats_addBlock: (a: number, b: number, c: number, d: number, e: number, f: number, g: number, h: number) => void;
    readonly wasmbeamstats_addProperty: (a: number, b: number, c: number) => void;
    readonly wasmbeamstats_blockCount: (a: number) => number;
    readonly wasmbeamstats_cells: (a: number) => number;
    readonly wasmbeamstats_elementsWithSection: (a: number) => number;
    readonly wasmbeamstats_finish: (a: number) => void;
    readonly wasmbeamstats_new: (a: number, b: number, c: number, d: number, e: number, f: number) => [number, number, number];
    readonly wasmbeamstats_radiusMax: (a: number) => number;
    readonly wasmbeamstats_radiusMin: (a: number) => number;
    readonly wasmbeamstats_withSection: (a: number) => number;
    readonly wasmboundaryflux_addBlock: (a: number, b: number, c: number, d: number, e: number, f: number, g: number, h: number, i: number, j: number) => void;
    readonly wasmboundaryflux_errorMessage: (a: number) => [number, number];
    readonly wasmboundaryflux_fieldIds: (a: number) => any;
    readonly wasmboundaryflux_fieldValues: (a: number) => any;
    readonly wasmboundaryflux_finish: (a: number) => void;
    readonly wasmboundaryflux_new: (a: number, b: number, c: number, d: number, e: number, f: number, g: number, h: number, i: number, j: number, k: number, l: number) => [number, number, number];
    readonly wasmboundaryflux_resultJson: (a: number) => [number, number];
    readonly wasmcellinversion_addBlock: (a: number, b: number, c: number, d: number, e: number, f: number, g: number, h: number, i: number, j: number) => void;
    readonly wasmcellinversion_finish: (a: number) => void;
    readonly wasmcellinversion_new: (a: number, b: number, c: number, d: number, e: number, f: number, g: number, h: number, i: number) => [number, number, number];
    readonly wasmcellinversion_resultJson: (a: number) => [number, number];
    readonly wasmcollapseslivers_addBlock: (a: number, b: number, c: number, d: number, e: number, f: number, g: number, h: number, i: number, j: number, k: number, l: number, m: number, n: number, o: number) => void;
    readonly wasmcollapseslivers_addField: (a: number, b: number, c: number, d: number, e: number, f: number, g: number, h: number, i: number, j: number) => void;
    readonly wasmcollapseslivers_addPart: (a: number, b: number, c: number, d: number, e: number) => void;
    readonly wasmcollapseslivers_blockConnectivity: (a: number, b: number) => any;
    readonly wasmcollapseslivers_blockEntityIds: (a: number, b: number) => any;
    readonly wasmcollapseslivers_blockPropertyIds: (a: number, b: number) => any;
    readonly wasmcollapseslivers_boundsMax: (a: number) => any;
    readonly wasmcollapseslivers_boundsMin: (a: number) => any;
    readonly wasmcollapseslivers_constraintsJson: (a: number) => [number, number];
    readonly wasmcollapseslivers_coords: (a: number) => any;
    readonly wasmcollapseslivers_fieldFixed: (a: number, b: number) => any;
    readonly wasmcollapseslivers_fieldIds: (a: number, b: number) => any;
    readonly wasmcollapseslivers_fieldValues: (a: number, b: number) => any;
    readonly wasmcollapseslivers_finish: (a: number) => void;
    readonly wasmcollapseslivers_new: (a: number, b: number, c: number, d: number, e: number, f: number) => [number, number, number];
    readonly wasmcollapseslivers_nodeIds: (a: number) => any;
    readonly wasmcollapseslivers_partConstraintIds: (a: number, b: number) => any;
    readonly wasmcollapseslivers_partNodeIds: (a: number, b: number) => any;
    readonly wasmcollapseslivers_repFrom: (a: number) => any;
    readonly wasmcollapseslivers_repTo: (a: number) => any;
    readonly wasmcollapseslivers_resultJson: (a: number) => [number, number];
    readonly wasmcollapseslivers_setConstraints: (a: number, b: number, c: number) => void;
    readonly wasmcomparefield_new: (a: number, b: number, c: number, d: number, e: number, f: number, g: number, h: number, i: number, j: number, k: number) => number;
    readonly wasmcomparefield_resultJson: (a: number) => [number, number];
    readonly wasmconditionfield_conditionedValues: (a: number) => any;
    readonly wasmconditionfield_new: (a: number, b: number, c: number, d: number) => [number, number, number];
    readonly wasmconditionfield_reportJson: (a: number) => [number, number];
    readonly wasmconditionfield_statsValues: (a: number) => any;
    readonly wasmconnectedcomponents_addBlock: (a: number, b: number, c: number, d: number, e: number, f: number, g: number) => void;
    readonly wasmconnectedcomponents_componentsJson: (a: number) => [number, number];
    readonly wasmconnectedcomponents_elementIds: (a: number) => any;
    readonly wasmconnectedcomponents_finish: (a: number, b: number) => void;
    readonly wasmconnectedcomponents_looseNodes: (a: number) => number;
    readonly wasmconnectedcomponents_new: (a: number, b: number) => number;
    readonly wasmcropmesh_addBlock: (a: number, b: number, c: number, d: number, e: number, f: number, g: number, h: number, i: number, j: number, k: number, l: number, m: number, n: number, o: number) => void;
    readonly wasmcropmesh_addField: (a: number, b: number, c: number, d: number, e: number, f: number, g: number, h: number, i: number, j: number) => void;
    readonly wasmcropmesh_addPart: (a: number, b: number, c: number, d: number, e: number, f: number, g: number, h: number, i: number, j: number, k: number) => void;
    readonly wasmcropmesh_blockConnectivity: (a: number, b: number) => any;
    readonly wasmcropmesh_blockEntityIds: (a: number, b: number) => any;
    readonly wasmcropmesh_blockPropertyIds: (a: number, b: number) => any;
    readonly wasmcropmesh_constraintsJson: (a: number) => [number, number];
    readonly wasmcropmesh_coords: (a: number) => any;
    readonly wasmcropmesh_fieldFixed: (a: number, b: number) => any;
    readonly wasmcropmesh_fieldIds: (a: number, b: number) => any;
    readonly wasmcropmesh_fieldValues: (a: number, b: number) => any;
    readonly wasmcropmesh_finish: (a: number) => void;
    readonly wasmcropmesh_new: (a: number, b: number, c: number, d: number, e: number, f: number) => [number, number, number];
    readonly wasmcropmesh_nodeIds: (a: number) => any;
    readonly wasmcropmesh_partConditionIds: (a: number, b: number) => any;
    readonly wasmcropmesh_partConstraintIds: (a: number, b: number) => any;
    readonly wasmcropmesh_partElementIds: (a: number, b: number) => any;
    readonly wasmcropmesh_partGeometryIds: (a: number, b: number) => any;
    readonly wasmcropmesh_partNodeIds: (a: number, b: number) => any;
    readonly wasmcropmesh_resultJson: (a: number) => [number, number];
    readonly wasmcropmesh_setConstraints: (a: number, b: number, c: number) => void;
    readonly wasmdefaultbeamradius_addBlock: (a: number, b: number, c: number, d: number, e: number) => void;
    readonly wasmdefaultbeamradius_finish: (a: number) => void;
    readonly wasmdefaultbeamradius_new: (a: number, b: number, c: number, d: number, e: number, f: number, g: number, h: number, i: number, j: number, k: number) => number;
    readonly wasmdefaultbeamradius_result: (a: number) => number;
    readonly wasmdefaultsphereradius_addBlock: (a: number, b: number, c: number, d: number) => void;
    readonly wasmdefaultsphereradius_finish: (a: number) => void;
    readonly wasmdefaultsphereradius_new: (a: number, b: number, c: number, d: number, e: number, f: number, g: number, h: number, i: number, j: number, k: number) => number;
    readonly wasmdefaultsphereradius_result: (a: number) => number;
    readonly wasmdeformoutline_lines: (a: number) => any;
    readonly wasmdeformoutline_new: (a: number, b: number, c: number, d: number, e: number, f: number, g: number, h: number, i: number, j: number) => number;
    readonly wasmdeformoutline_segments: (a: number) => number;
    readonly wasmdeformoutline_skippedCells: (a: number) => number;
    readonly wasmdeformoutline_truncated: (a: number) => number;
    readonly wasmdeletesubmodelpart_addBlock: (a: number, b: number, c: number, d: number, e: number, f: number, g: number, h: number, i: number, j: number, k: number, l: number) => void;
    readonly wasmdeletesubmodelpart_addField: (a: number, b: number, c: number, d: number, e: number, f: number, g: number, h: number, i: number, j: number) => void;
    readonly wasmdeletesubmodelpart_addPart: (a: number, b: number, c: number, d: number, e: number, f: number, g: number, h: number, i: number, j: number, k: number, l: number) => void;
    readonly wasmdeletesubmodelpart_blockConnectivity: (a: number, b: number) => any;
    readonly wasmdeletesubmodelpart_blockEntityIds: (a: number, b: number) => any;
    readonly wasmdeletesubmodelpart_blockPropertyIds: (a: number, b: number) => any;
    readonly wasmdeletesubmodelpart_constraintsJson: (a: number) => [number, number];
    readonly wasmdeletesubmodelpart_coords: (a: number) => any;
    readonly wasmdeletesubmodelpart_fieldFixed: (a: number, b: number) => any;
    readonly wasmdeletesubmodelpart_fieldIds: (a: number, b: number) => any;
    readonly wasmdeletesubmodelpart_fieldValues: (a: number, b: number) => any;
    readonly wasmdeletesubmodelpart_finish: (a: number) => void;
    readonly wasmdeletesubmodelpart_new: (a: number, b: number, c: number, d: number, e: number, f: number) => [number, number, number];
    readonly wasmdeletesubmodelpart_nodeIds: (a: number) => any;
    readonly wasmdeletesubmodelpart_partConstraintIds: (a: number, b: number) => any;
    readonly wasmdeletesubmodelpart_resultJson: (a: number) => [number, number];
    readonly wasmdeletesubmodelpart_setConstraints: (a: number, b: number, c: number) => void;
    readonly wasmdetectlattice_addField: (a: number, b: number, c: number, d: number, e: number) => number;
    readonly wasmdetectlattice_dims: (a: number) => any;
    readonly wasmdetectlattice_new: (a: number, b: number, c: number, d: number, e: number, f: number) => number;
    readonly wasmdetectlattice_ok: (a: number) => number;
    readonly wasmdetectlattice_origin: (a: number) => any;
    readonly wasmdetectlattice_scalarRange: (a: number, b: number) => any;
    readonly wasmdetectlattice_scalarValues: (a: number, b: number) => any;
    readonly wasmdetectlattice_spacing: (a: number) => any;
    readonly wasmdisplaybuilder_cellEntityIds: (a: number) => any;
    readonly wasmdisplaybuilder_cellScalars: (a: number) => any;
    readonly wasmdisplaybuilder_finish: (a: number) => void;
    readonly wasmdisplaybuilder_isNull: (a: number) => number;
    readonly wasmdisplaybuilder_lines: (a: number) => any;
    readonly wasmdisplaybuilder_new: (a: number, b: number) => [number, number, number];
    readonly wasmdisplaybuilder_pointGlobalIds: (a: number) => any;
    readonly wasmdisplaybuilder_pointScalars: (a: number) => any;
    readonly wasmdisplaybuilder_points: (a: number) => any;
    readonly wasmdisplaybuilder_polys: (a: number) => any;
    readonly wasmdisplaybuilder_setCellScalars: (a: number, b: number, c: number) => void;
    readonly wasmdisplaybuilder_setCells: (a: number, b: number, c: number, d: number, e: number, f: number, g: number, h: number, i: number) => void;
    readonly wasmdisplaybuilder_setNodes: (a: number, b: number, c: number, d: number, e: number) => void;
    readonly wasmdisplaybuilder_setPointScalars: (a: number, b: number, c: number) => void;
    readonly wasmdisplaybuilder_verts: (a: number) => any;
    readonly wasmelementmeasures_addBlock: (a: number, b: number, c: number, d: number, e: number, f: number, g: number, h: number) => void;
    readonly wasmelementmeasures_entityIds: (a: number) => any;
    readonly wasmelementmeasures_finish: (a: number) => void;
    readonly wasmelementmeasures_measureValues: (a: number) => any;
    readonly wasmelementmeasures_new: (a: number, b: number, c: number, d: number, e: number, f: number) => [number, number, number];
    readonly wasmelementmeasures_resultJson: (a: number) => [number, number];
    readonly wasmexplode_addBlock: (a: number, b: number, c: number, d: number, e: number, f: number, g: number, h: number) => void;
    readonly wasmexplode_addNodalField: (a: number, b: number, c: number, d: number, e: number, f: number, g: number, h: number, i: number) => void;
    readonly wasmexplode_blockConnectivity: (a: number, b: number) => any;
    readonly wasmexplode_boundsMax: (a: number) => any;
    readonly wasmexplode_boundsMin: (a: number) => any;
    readonly wasmexplode_compute: (a: number) => void;
    readonly wasmexplode_coords: (a: number) => any;
    readonly wasmexplode_fieldFixed: (a: number, b: number) => any;
    readonly wasmexplode_fieldIds: (a: number, b: number) => any;
    readonly wasmexplode_fieldValues: (a: number, b: number) => any;
    readonly wasmexplode_liveCount: (a: number) => number;
    readonly wasmexplode_new: (a: number, b: number, c: number, d: number, e: number, f: number, g: number) => [number, number, number];
    readonly wasmexplode_nodeIds: (a: number) => any;
    readonly wasmexplode_separation: (a: number) => number;
    readonly wasmexplode_setPartIds: (a: number, b: number, c: number, d: number, e: number) => void;
    readonly wasmexplode_unseparableJson: (a: number) => [number, number];
    readonly wasmfeaturenormals_new: (a: number, b: number, c: number, d: number, e: number) => number;
    readonly wasmfeaturenormals_normals: (a: number) => any;
    readonly wasmfeaturenormals_ok: (a: number) => number;
    readonly wasmfeaturenormals_pointSource: (a: number) => any;
    readonly wasmfeaturenormals_points: (a: number) => any;
    readonly wasmfeaturenormals_polys: (a: number) => any;
    readonly wasmfeaturenormals_splitCount: (a: number) => number;
    readonly wasmfieldcalc_addBlock: (a: number, b: number, c: number, d: number, e: number, f: number, g: number, h: number, i: number) => void;
    readonly wasmfieldcalc_addField: (a: number, b: number, c: number, d: number, e: number, f: number, g: number, h: number) => void;
    readonly wasmfieldcalc_finish: (a: number) => void;
    readonly wasmfieldcalc_ids: (a: number) => any;
    readonly wasmfieldcalc_new: (a: number, b: number, c: number, d: number, e: number, f: number, g: number, h: number) => [number, number, number];
    readonly wasmfieldcalc_values: (a: number) => any;
    readonly wasmfieldconvertunits_ids: (a: number) => any;
    readonly wasmfieldconvertunits_new: (a: number, b: number, c: number, d: number, e: number, f: number, g: number, h: number, i: number, j: number) => number;
    readonly wasmfieldconvertunits_values: (a: number) => any;
    readonly wasmfieldhistogram_counts: (a: number) => any;
    readonly wasmfieldhistogram_edges: (a: number) => any;
    readonly wasmfieldhistogram_new: (a: number, b: number, c: number, d: number) => [number, number, number];
    readonly wasmfieldhistogram_resultJson: (a: number) => [number, number];
    readonly wasmflowbalance_addBlock: (a: number, b: number, c: number, d: number, e: number, f: number) => void;
    readonly wasmflowbalance_addField: (a: number, b: number, c: number, d: number, e: number, f: number, g: number) => void;
    readonly wasmflowbalance_addPart: (a: number, b: number, c: number, d: number, e: number, f: number) => void;
    readonly wasmflowbalance_dimension: (a: number) => number;
    readonly wasmflowbalance_errorMessage: (a: number) => [number, number];
    readonly wasmflowbalance_excludedMeasure: (a: number) => number;
    readonly wasmflowbalance_finish: (a: number) => void;
    readonly wasmflowbalance_incomplete: (a: number) => number;
    readonly wasmflowbalance_measure: (a: number) => number;
    readonly wasmflowbalance_new: (a: number, b: number, c: number, d: number, e: number, f: number) => [number, number, number];
    readonly wasmflowbalance_reportJson: (a: number) => [number, number];
    readonly wasmflowbalance_sampleConditionIds: (a: number) => any;
    readonly wasmflowbalance_sampleCount: (a: number) => number;
    readonly wasmflowbalance_sampleNodes: (a: number) => any;
    readonly wasmflowbalance_sampleNormals: (a: number) => any;
    readonly wasmflowbalance_samplePositions: (a: number) => any;
    readonly wasmflowbalance_sampleShape: (a: number) => any;
    readonly wasmflowbalance_sampleWeights: (a: number) => any;
    readonly wasmflowbalance_setPolyhedra: (a: number, b: number, c: number, d: number, e: number, f: number, g: number, h: number, i: number, j: number, k: number, l: number) => void;
    readonly wasmflowbalance_warningsJson: (a: number) => [number, number];
    readonly wasmformulaselect_addBlock: (a: number, b: number, c: number, d: number, e: number, f: number, g: number, h: number) => void;
    readonly wasmformulaselect_addField: (a: number, b: number, c: number, d: number, e: number, f: number, g: number, h: number) => void;
    readonly wasmformulaselect_addGlobal: (a: number, b: number, c: number, d: number) => void;
    readonly wasmformulaselect_conditionIds: (a: number) => any;
    readonly wasmformulaselect_elementIds: (a: number) => any;
    readonly wasmformulaselect_finish: (a: number) => void;
    readonly wasmformulaselect_geometryIds: (a: number) => any;
    readonly wasmformulaselect_new: (a: number, b: number, c: number, d: number, e: number, f: number) => [number, number, number];
    readonly wasmformulaselect_nodeIds: (a: number) => any;
    readonly wasmfrequencypeak_accel: (a: number) => number;
    readonly wasmfrequencypeak_disp: (a: number) => number;
    readonly wasmfrequencypeak_hasPhase: (a: number) => number;
    readonly wasmfrequencypeak_new: (a: number, b: number, c: number, d: number, e: number, f: number, g: number, h: number, i: number, j: number, k: number, l: number, m: number, n: number, o: number, p: number, q: number) => [number, number, number];
    readonly wasmfrequencypeak_phaseRad: (a: number) => number;
    readonly wasmgeommesh_gradation: (a: number) => any;
    readonly wasmgeommesh_new: (a: number, b: number, c: number, d: number) => number;
    readonly wasmgeommesh_nodalHByPosition: (a: number) => any;
    readonly wasmgeommesh_qualityBlock: (a: number, b: number, c: number, d: number, e: number, f: number, g: number, h: number, i: number) => any;
    readonly wasmgeommesh_sizeBlock: (a: number, b: number, c: number, d: number, e: number, f: number, g: number, h: number, i: number) => any;
    readonly wasmisoextractor_addBlock: (a: number, b: number, c: number) => void;
    readonly wasmisoextractor_finish: (a: number) => void;
    readonly wasmisoextractor_is2d: (a: number) => number;
    readonly wasmisoextractor_lines: (a: number) => any;
    readonly wasmisoextractor_new: (a: number, b: number) => [number, number, number];
    readonly wasmisoextractor_points: (a: number) => any;
    readonly wasmisoextractor_setField: (a: number, b: number, c: number, d: number, e: number) => void;
    readonly wasmisoextractor_setNodes: (a: number, b: number, c: number, d: number, e: number) => void;
    readonly wasmisoextractor_triangles: (a: number) => any;
    readonly wasmlabelpicker_appendPoints: (a: number, b: number, c: number) => void;
    readonly wasmlabelpicker_new: (a: number, b: number) => number;
    readonly wasmlabelpicker_pick: (a: number, b: number, c: number, d: number, e: number, f: number, g: number, h: number, i: number, j: number, k: number, l: number, m: number, n: number, o: number, p: number, q: number) => number;
    readonly wasmlabelpicker_withCapacity: (a: number) => number;
    readonly wasmlabelpickresult_indices: (a: number) => any;
    readonly wasmlabelpickresult_occluded: (a: number) => number;
    readonly wasmlabelpickresult_xs: (a: number) => any;
    readonly wasmlabelpickresult_ys: (a: number) => any;
    readonly wasmlayoutbuilder_addBlock: (a: number, b: number, c: number, d: number, e: number) => void;
    readonly wasmlayoutbuilder_cellBlockIndex: (a: number) => any;
    readonly wasmlayoutbuilder_cellNodes: (a: number) => any;
    readonly wasmlayoutbuilder_cellOffsets: (a: number) => any;
    readonly wasmlayoutbuilder_cellTypes: (a: number) => any;
    readonly wasmlayoutbuilder_conditionMapCells: (a: number) => any;
    readonly wasmlayoutbuilder_conditionMapIds: (a: number) => any;
    readonly wasmlayoutbuilder_elementMapCells: (a: number) => any;
    readonly wasmlayoutbuilder_elementMapIds: (a: number) => any;
    readonly wasmlayoutbuilder_finish: (a: number) => void;
    readonly wasmlayoutbuilder_geometryMapCells: (a: number) => any;
    readonly wasmlayoutbuilder_geometryMapIds: (a: number) => any;
    readonly wasmlayoutbuilder_metaJson: (a: number) => [number, number];
    readonly wasmlayoutbuilder_new: (a: number, b: number) => [number, number, number];
    readonly wasmlayoutbuilder_setNodes: (a: number, b: number, c: number) => void;
    readonly wasmlimitcheck_addBlock: (a: number, b: number, c: number, d: number, e: number, f: number, g: number, h: number, i: number, j: number) => void;
    readonly wasmlimitcheck_addSmpAllowable: (a: number, b: number, c: number, d: number, e: number, f: number, g: number, h: number, i: number, j: number) => void;
    readonly wasmlimitcheck_finish: (a: number) => void;
    readonly wasmlimitcheck_new: (a: number, b: number, c: number, d: number, e: number, f: number) => [number, number, number];
    readonly wasmlimitcheck_resultJson: (a: number) => [number, number];
    readonly wasmlimitcheck_safetyFactors: (a: number) => any;
    readonly wasmlimitcheck_utilisations: (a: number) => any;
    readonly wasmlinearize_addBlock: (a: number, b: number, c: number, d: number, e: number, f: number) => void;
    readonly wasmlinearize_addField: (a: number, b: number, c: number, d: number, e: number, f: number, g: number, h: number, i: number) => void;
    readonly wasmlinearize_addPart: (a: number, b: number, c: number) => void;
    readonly wasmlinearize_blockConnectivity: (a: number, b: number) => any;
    readonly wasmlinearize_constraintsJson: (a: number) => [number, number];
    readonly wasmlinearize_coords: (a: number) => any;
    readonly wasmlinearize_fieldFixed: (a: number, b: number) => any;
    readonly wasmlinearize_fieldIds: (a: number, b: number) => any;
    readonly wasmlinearize_fieldValues: (a: number, b: number) => any;
    readonly wasmlinearize_finish: (a: number) => void;
    readonly wasmlinearize_new: (a: number, b: number, c: number, d: number, e: number, f: number) => [number, number, number];
    readonly wasmlinearize_nodeIds: (a: number) => any;
    readonly wasmlinearize_resultJson: (a: number) => [number, number];
    readonly wasmlinearize_setConstraints: (a: number, b: number, c: number) => void;
    readonly wasmloadcasetarget_addSource: (a: number, b: number, c: number, d: number, e: number, f: number) => void;
    readonly wasmloadcasetarget_finish: (a: number) => void;
    readonly wasmloadcasetarget_governing: (a: number) => any;
    readonly wasmloadcasetarget_new: (a: number, b: number, c: number, d: number) => [number, number, number];
    readonly wasmloadcasetarget_resultJson: (a: number) => [number, number];
    readonly wasmloadcasetarget_values: (a: number) => any;
    readonly wasmmdpastreamparser_feedChunk: (a: number, b: number, c: number) => void;
    readonly wasmmdpastreamparser_feedLine: (a: number, b: number, c: number) => void;
    readonly wasmmdpastreamparser_finish: (a: number) => [number, number, number];
    readonly wasmmdpastreamparser_new: () => number;
    readonly wasmmdpastreamparser_partialSnapshot: (a: number, b: number) => [number, number, number];
    readonly wasmmdpasummaryscanner_feedChunk: (a: number, b: number, c: number) => void;
    readonly wasmmdpasummaryscanner_feedLine: (a: number, b: number, c: number) => void;
    readonly wasmmdpasummaryscanner_finishJson: (a: number) => [number, number, number, number];
    readonly wasmmdpasummaryscanner_new: () => number;
    readonly wasmmdpawriter_addBlock: (a: number, b: number, c: number, d: number, e: number, f: number, g: number) => void;
    readonly wasmmdpawriter_addField: (a: number, b: number, c: number, d: number, e: number, f: number, g: number) => void;
    readonly wasmmdpawriter_addSubpartIds: (a: number, b: number, c: number) => void;
    readonly wasmmdpawriter_buildBytes: (a: number) => any;
    readonly wasmmdpawriter_new: (a: number, b: number) => [number, number, number];
    readonly wasmmdpawriter_setNodes: (a: number, b: number, c: number, d: number, e: number) => void;
    readonly wasmmergemesh_addBaseBlock: (a: number, b: number, c: number, d: number) => void;
    readonly wasmmergemesh_addBaseField: (a: number, b: number, c: number, d: number, e: number, f: number, g: number, h: number) => void;
    readonly wasmmergemesh_addGroupConstraintIds: (a: number, b: number, c: number) => void;
    readonly wasmmergemesh_addSourceBlock: (a: number, b: number, c: number, d: number, e: number, f: number, g: number, h: number, i: number) => void;
    readonly wasmmergemesh_addSourceField: (a: number, b: number, c: number, d: number, e: number, f: number, g: number, h: number, i: number, j: number) => void;
    readonly wasmmergemesh_beginSource: (a: number, b: number, c: number, d: number, e: number) => void;
    readonly wasmmergemesh_boundsMax: (a: number) => any;
    readonly wasmmergemesh_boundsMin: (a: number) => any;
    readonly wasmmergemesh_coords: (a: number) => any;
    readonly wasmmergemesh_enableGroupUnion: (a: number, b: number) => void;
    readonly wasmmergemesh_fieldFixed: (a: number, b: number) => any;
    readonly wasmmergemesh_fieldHasFixed: (a: number, b: number) => number;
    readonly wasmmergemesh_fieldIds: (a: number, b: number) => any;
    readonly wasmmergemesh_fieldValues: (a: number, b: number) => any;
    readonly wasmmergemesh_finish: (a: number) => void;
    readonly wasmmergemesh_groupConstraintIds: (a: number) => any;
    readonly wasmmergemesh_groupKindIds: (a: number, b: number) => any;
    readonly wasmmergemesh_groupNodeIds: (a: number) => any;
    readonly wasmmergemesh_lastBlockConnectivity: (a: number) => any;
    readonly wasmmergemesh_lastBlockEntityIds: (a: number) => any;
    readonly wasmmergemesh_lastBlockPropertyIds: (a: number) => any;
    readonly wasmmergemesh_lastPartConditionIds: (a: number) => any;
    readonly wasmmergemesh_lastPartConstraintIds: (a: number) => any;
    readonly wasmmergemesh_lastPartElementIds: (a: number) => any;
    readonly wasmmergemesh_lastPartGeometryIds: (a: number) => any;
    readonly wasmmergemesh_lastPartNodeIds: (a: number) => any;
    readonly wasmmergemesh_new: (a: number, b: number, c: number, d: number) => number;
    readonly wasmmergemesh_nodeIds: (a: number) => any;
    readonly wasmmergemesh_offsetPart: (a: number, b: number, c: number, d: number, e: number, f: number, g: number, h: number, i: number, j: number, k: number, l: number) => void;
    readonly wasmmergemesh_setPropertyMap: (a: number, b: number, c: number, d: number, e: number) => void;
    readonly wasmmergemesh_sourceKindIds: (a: number, b: number) => any;
    readonly wasmmergemesh_sourceNodeIds: (a: number) => any;
    readonly wasmmergemesh_sourceNodeOffset: (a: number) => number;
    readonly wasmmergemesh_sourceUnmappedPropertyIds: (a: number) => any;
    readonly wasmmergenodes_addBlock: (a: number, b: number, c: number) => void;
    readonly wasmmergenodes_addField: (a: number, b: number, c: number, d: number, e: number, f: number, g: number, h: number, i: number) => void;
    readonly wasmmergenodes_addPart: (a: number, b: number, c: number) => void;
    readonly wasmmergenodes_blockConnectivity: (a: number, b: number) => any;
    readonly wasmmergenodes_constraintsJson: (a: number) => [number, number];
    readonly wasmmergenodes_coords: (a: number) => any;
    readonly wasmmergenodes_fieldFixed: (a: number, b: number) => any;
    readonly wasmmergenodes_fieldIds: (a: number, b: number) => any;
    readonly wasmmergenodes_fieldValues: (a: number, b: number) => any;
    readonly wasmmergenodes_finish: (a: number) => void;
    readonly wasmmergenodes_new: (a: number, b: number, c: number, d: number, e: number, f: number) => [number, number, number];
    readonly wasmmergenodes_nodeIds: (a: number) => any;
    readonly wasmmergenodes_partNodeIds: (a: number, b: number) => any;
    readonly wasmmergenodes_resultJson: (a: number) => [number, number];
    readonly wasmmergenodes_setConstraints: (a: number, b: number, c: number) => void;
    readonly wasmmeshcompare_addBlock: (a: number, b: number, c: number, d: number, e: number, f: number, g: number) => void;
    readonly wasmmeshcompare_addPart: (a: number, b: number, c: number, d: number, e: number, f: number, g: number, h: number, i: number, j: number, k: number, l: number, m: number) => void;
    readonly wasmmeshcompare_finish: (a: number) => void;
    readonly wasmmeshcompare_new: (a: number, b: number, c: number, d: number, e: number, f: number, g: number, h: number, i: number, j: number, k: number, l: number) => [number, number, number];
    readonly wasmmeshcompare_resultJson: (a: number) => [number, number];
    readonly wasmmeshnormals_addBlock: (a: number, b: number, c: number, d: number, e: number, f: number, g: number, h: number) => void;
    readonly wasmmeshnormals_centroids: (a: number) => any;
    readonly wasmmeshnormals_finish: (a: number) => void;
    readonly wasmmeshnormals_inconsistentIds: (a: number) => any;
    readonly wasmmeshnormals_new: (a: number, b: number, c: number, d: number) => number;
    readonly wasmmeshnormals_normals: (a: number) => any;
    readonly wasmmeshnormals_statsJson: (a: number) => [number, number];
    readonly wasmmetricsmesh_block: (a: number, b: number, c: number, d: number, e: number, f: number, g: number, h: number, i: number, j: number) => any;
    readonly wasmmetricsmesh_new: (a: number, b: number, c: number, d: number) => number;
    readonly wasmmodalmass_block: (a: number, b: number, c: number, d: number, e: number, f: number, g: number, h: number, i: number, j: number, k: number) => number;
    readonly wasmmodalmass_entries: (a: number) => [number, number];
    readonly wasmmodalmass_finish: (a: number) => number;
    readonly wasmmodalmass_new: (a: number, b: number, c: number, d: number, e: number, f: number) => number;
    readonly wasmmodalmass_project: (a: number, b: number, c: number, d: number, e: number, f: number) => [number, number];
    readonly wasmnodalfieldsample_addBlock: (a: number, b: number, c: number, d: number) => void;
    readonly wasmnodalfieldsample_covered: (a: number) => any;
    readonly wasmnodalfieldsample_errorMessage: (a: number) => [number, number];
    readonly wasmnodalfieldsample_finish: (a: number) => void;
    readonly wasmnodalfieldsample_new: (a: number, b: number, c: number, d: number, e: number, f: number, g: number, h: number, i: number, j: number, k: number, l: number) => [number, number, number];
    readonly wasmnodalfieldsample_values: (a: number) => any;
    readonly wasmobjplywriter_addBlock: (a: number, b: number, c: number) => void;
    readonly wasmobjplywriter_addField: (a: number, b: number, c: number, d: number, e: number) => void;
    readonly wasmobjplywriter_buildObj: (a: number) => [number, number];
    readonly wasmobjplywriter_buildPly: (a: number) => [number, number];
    readonly wasmobjplywriter_new: (a: number, b: number) => [number, number, number];
    readonly wasmobjplywriter_setBoundaryTris: (a: number, b: number, c: number) => void;
    readonly wasmobjplywriter_setNodes: (a: number, b: number, c: number, d: number, e: number) => void;
    readonly wasmobjresult_blockConnectivity: (a: number, b: number) => any;
    readonly wasmobjresult_blockEntityIds: (a: number, b: number) => any;
    readonly wasmobjresult_coords: (a: number) => any;
    readonly wasmobjresult_metaJson: (a: number) => [number, number];
    readonly wasmparsedmdpa_blockConnectivity: (a: number, b: number) => any;
    readonly wasmparsedmdpa_blockEntityIds: (a: number, b: number) => any;
    readonly wasmparsedmdpa_blockPropertyIds: (a: number, b: number) => any;
    readonly wasmparsedmdpa_coords: (a: number) => any;
    readonly wasmparsedmdpa_fieldFixed: (a: number, b: number) => any;
    readonly wasmparsedmdpa_fieldIds: (a: number, b: number) => any;
    readonly wasmparsedmdpa_fieldValues: (a: number, b: number) => any;
    readonly wasmparsedmdpa_metaJson: (a: number) => [number, number, number, number];
    readonly wasmparsedmdpa_nodeIds: (a: number) => any;
    readonly wasmparsedmdpa_subpartIds: (a: number, b: number) => any;
    readonly wasmparticletracer_addBlock: (a: number, b: number, c: number, d: number, e: number) => void;
    readonly wasmparticletracer_advanceFrame: (a: number) => void;
    readonly wasmparticletracer_beginFrame: (a: number, b: number, c: number, d: number, e: number, f: number, g: number, h: number, i: number, j: number, k: number, l: number, m: number, n: number) => void;
    readonly wasmparticletracer_collectPathline: (a: number) => void;
    readonly wasmparticletracer_collectStreakline: (a: number, b: number) => void;
    readonly wasmparticletracer_finishFrame: (a: number, b: number) => [number, number];
    readonly wasmparticletracer_initPathline: (a: number, b: number, c: number, d: number) => void;
    readonly wasmparticletracer_initStreakline: (a: number, b: number, c: number, d: number, e: number, f: number) => void;
    readonly wasmparticletracer_lineAge: (a: number, b: number) => any;
    readonly wasmparticletracer_lineCount: (a: number) => number;
    readonly wasmparticletracer_linePoints: (a: number, b: number) => any;
    readonly wasmparticletracer_lineReleaseTime: (a: number, b: number) => any;
    readonly wasmparticletracer_lineSeedIndex: (a: number, b: number) => number;
    readonly wasmparticletracer_lineSpeed: (a: number, b: number) => any;
    readonly wasmparticletracer_lineTermination: (a: number, b: number) => number;
    readonly wasmparticletracer_lineVelocity: (a: number, b: number) => any;
    readonly wasmparticletracer_new: () => number;
    readonly wasmparticletracer_stepPathline: (a: number, b: number, c: number, d: number) => void;
    readonly wasmparticletracer_stepStreakline: (a: number, b: number, c: number, d: number) => void;
    readonly wasmpartmeasures_addBlock: (a: number, b: number, c: number, d: number, e: number, f: number, g: number, h: number, i: number) => void;
    readonly wasmpartmeasures_addPart: (a: number, b: number, c: number, d: number, e: number, f: number, g: number, h: number) => void;
    readonly wasmpartmeasures_finish: (a: number) => void;
    readonly wasmpartmeasures_new: (a: number, b: number, c: number, d: number, e: number, f: number) => [number, number, number];
    readonly wasmpartmeasures_resultJson: (a: number) => [number, number];
    readonly wasmplanecut_addBlock: (a: number, b: number, c: number, d: number, e: number, f: number, g: number, h: number) => void;
    readonly wasmplanecut_cellIds: (a: number) => any;
    readonly wasmplanecut_edgeNodeA: (a: number) => any;
    readonly wasmplanecut_edgeNodeB: (a: number) => any;
    readonly wasmplanecut_edgeT: (a: number) => any;
    readonly wasmplanecut_finish: (a: number) => void;
    readonly wasmplanecut_new: (a: number, b: number, c: number, d: number, e: number, f: number) => [number, number, number];
    readonly wasmplanecut_points: (a: number) => any;
    readonly wasmplanecut_polyCount: (a: number) => number;
    readonly wasmplanecut_polys: (a: number) => any;
    readonly wasmplyfailure_finish: (a: number) => void;
    readonly wasmplyfailure_maxValues: (a: number, b: number) => any;
    readonly wasmplyfailure_new: (a: number, b: number, c: number, d: number) => [number, number, number];
    readonly wasmplyfailure_reserveValues: (a: number, b: number) => any;
    readonly wasmplyfailure_twaiwuValues: (a: number, b: number) => any;
    readonly wasmplyresult_blockConnectivity: (a: number, b: number) => any;
    readonly wasmplyresult_blockEntityIds: (a: number, b: number) => any;
    readonly wasmplyresult_coords: (a: number) => any;
    readonly wasmplyresult_fieldValues: (a: number, b: number) => any;
    readonly wasmplyresult_metaJson: (a: number) => [number, number];
    readonly wasmpolyhedrondecompose_addedParentOffsets: (a: number) => any;
    readonly wasmpolyhedrondecompose_addedParentsFlat: (a: number) => any;
    readonly wasmpolyhedrondecompose_addedPoints: (a: number) => any;
    readonly wasmpolyhedrondecompose_new: (a: number, b: number, c: number, d: number, e: number, f: number, g: number, h: number, i: number, j: number) => number;
    readonly wasmpolyhedrondecompose_skippedRows: (a: number) => number;
    readonly wasmpolyhedrondecompose_tetRow: (a: number) => any;
    readonly wasmpolyhedrondecompose_tets: (a: number) => any;
    readonly wasmpredictioncompare_new: (a: number, b: number, c: number, d: number, e: number, f: number, g: number, h: number, i: number, j: number) => number;
    readonly wasmpredictioncompare_resultJson: (a: number) => [number, number];
    readonly wasmquadraticbuilder_convertBlock: (a: number, b: number, c: number, d: number, e: number, f: number) => any;
    readonly wasmquadraticbuilder_midCoords: (a: number) => any;
    readonly wasmquadraticbuilder_new: (a: number, b: number, c: number, d: number, e: number, f: number) => number;
    readonly wasmquadraticbuilder_newIds: (a: number) => any;
    readonly wasmquadraticbuilder_parents: (a: number) => any;
    readonly wasmrefineselective_addBlock: (a: number, b: number, c: number, d: number, e: number, f: number, g: number, h: number, i: number, j: number, k: number, l: number, m: number, n: number, o: number) => void;
    readonly wasmrefineselective_addField: (a: number, b: number, c: number, d: number, e: number, f: number, g: number, h: number, i: number, j: number) => void;
    readonly wasmrefineselective_addPart: (a: number, b: number, c: number, d: number, e: number, f: number, g: number, h: number, i: number) => void;
    readonly wasmrefineselective_blockConnectivity: (a: number, b: number) => any;
    readonly wasmrefineselective_blockEntityIds: (a: number, b: number) => any;
    readonly wasmrefineselective_blockPropertyIds: (a: number, b: number) => any;
    readonly wasmrefineselective_coords: (a: number) => any;
    readonly wasmrefineselective_errorMessage: (a: number) => [number, number];
    readonly wasmrefineselective_fieldIds: (a: number, b: number) => any;
    readonly wasmrefineselective_fieldValues: (a: number, b: number) => any;
    readonly wasmrefineselective_finish: (a: number) => void;
    readonly wasmrefineselective_greenIds: (a: number, b: number) => any;
    readonly wasmrefineselective_new: (a: number, b: number, c: number, d: number, e: number, f: number) => [number, number, number];
    readonly wasmrefineselective_nextSelected: (a: number, b: number) => any;
    readonly wasmrefineselective_nodeIds: (a: number) => any;
    readonly wasmrefineselective_partConditionIds: (a: number, b: number) => any;
    readonly wasmrefineselective_partElementIds: (a: number, b: number) => any;
    readonly wasmrefineselective_partGeometryIds: (a: number, b: number) => any;
    readonly wasmrefineselective_partNodeIds: (a: number, b: number) => any;
    readonly wasmrefineselective_resultJson: (a: number) => [number, number];
    readonly wasmrefineselective_setSelection: (a: number, b: number, c: number, d: number, e: number, f: number, g: number) => void;
    readonly wasmrefineuniform_addBlock: (a: number, b: number, c: number, d: number, e: number, f: number, g: number, h: number, i: number, j: number, k: number, l: number, m: number, n: number, o: number) => void;
    readonly wasmrefineuniform_addField: (a: number, b: number, c: number, d: number, e: number, f: number, g: number, h: number, i: number, j: number) => void;
    readonly wasmrefineuniform_addPart: (a: number, b: number, c: number, d: number, e: number, f: number, g: number, h: number, i: number) => void;
    readonly wasmrefineuniform_blockConnectivity: (a: number, b: number) => any;
    readonly wasmrefineuniform_blockEntityIds: (a: number, b: number) => any;
    readonly wasmrefineuniform_blockPropertyIds: (a: number, b: number) => any;
    readonly wasmrefineuniform_coords: (a: number) => any;
    readonly wasmrefineuniform_errorMessage: (a: number) => [number, number];
    readonly wasmrefineuniform_fieldIds: (a: number, b: number) => any;
    readonly wasmrefineuniform_fieldValues: (a: number, b: number) => any;
    readonly wasmrefineuniform_finish: (a: number) => void;
    readonly wasmrefineuniform_greenIds: (a: number, b: number) => any;
    readonly wasmrefineuniform_new: (a: number, b: number, c: number, d: number, e: number, f: number) => [number, number, number];
    readonly wasmrefineuniform_nodeIds: (a: number) => any;
    readonly wasmrefineuniform_partConditionIds: (a: number, b: number) => any;
    readonly wasmrefineuniform_partElementIds: (a: number, b: number) => any;
    readonly wasmrefineuniform_partGeometryIds: (a: number, b: number) => any;
    readonly wasmrefineuniform_partNodeIds: (a: number, b: number) => any;
    readonly wasmrefineuniform_resultJson: (a: number) => [number, number];
    readonly wasmremeshfields_addField: (a: number, b: number, c: number, d: number, e: number, f: number, g: number, h: number, i: number, j: number) => void;
    readonly wasmremeshfields_addSourceBlock: (a: number, b: number, c: number, d: number, e: number, f: number, g: number, h: number, i: number, j: number) => void;
    readonly wasmremeshfields_addTargetBlock: (a: number, b: number, c: number, d: number, e: number, f: number, g: number, h: number, i: number) => void;
    readonly wasmremeshfields_fieldIds: (a: number, b: number) => any;
    readonly wasmremeshfields_fieldValues: (a: number, b: number) => any;
    readonly wasmremeshfields_finish: (a: number) => void;
    readonly wasmremeshfields_new: (a: number, b: number, c: number, d: number, e: number, f: number, g: number, h: number, i: number, j: number) => [number, number, number];
    readonly wasmremeshfields_resultJson: (a: number) => [number, number];
    readonly wasmremeshrebuild_addHarvestCat: (a: number, b: number, c: number, d: number, e: number, f: number) => void;
    readonly wasmremeshrebuild_blockConnectivity: (a: number, b: number) => any;
    readonly wasmremeshrebuild_blockEntityIds: (a: number, b: number) => any;
    readonly wasmremeshrebuild_finish: (a: number) => void;
    readonly wasmremeshrebuild_mmgPartConditionIds: (a: number, b: number) => any;
    readonly wasmremeshrebuild_mmgPartElementIds: (a: number, b: number) => any;
    readonly wasmremeshrebuild_mmgPartGeometryIds: (a: number, b: number) => any;
    readonly wasmremeshrebuild_mmgPartNodeIds: (a: number, b: number) => any;
    readonly wasmremeshrebuild_new: (a: number, b: number) => [number, number, number];
    readonly wasmremeshrebuild_partConditionIds: (a: number, b: number) => any;
    readonly wasmremeshrebuild_partElementIds: (a: number, b: number) => any;
    readonly wasmremeshrebuild_partGeometryIds: (a: number, b: number) => any;
    readonly wasmremeshrebuild_partNodeIds: (a: number, b: number) => any;
    readonly wasmremeshrebuild_resultJson: (a: number) => [number, number];
    readonly wasmremeshstage_addBlock: (a: number, b: number, c: number, d: number, e: number, f: number, g: number, h: number, i: number, j: number, k: number) => void;
    readonly wasmremeshstage_addPart: (a: number, b: number, c: number, d: number, e: number, f: number, g: number, h: number, i: number) => void;
    readonly wasmremeshstage_catConn: (a: number, b: number) => any;
    readonly wasmremeshstage_catRefs: (a: number, b: number) => any;
    readonly wasmremeshstage_coords: (a: number) => any;
    readonly wasmremeshstage_edgeSizes: (a: number) => any;
    readonly wasmremeshstage_finish: (a: number) => void;
    readonly wasmremeshstage_new: (a: number, b: number, c: number, d: number, e: number, f: number, g: number) => [number, number, number];
    readonly wasmremeshstage_origIds: (a: number) => any;
    readonly wasmremeshstage_resultJson: (a: number) => [number, number];
    readonly wasmremoveorphannodes_addBlock: (a: number, b: number, c: number) => void;
    readonly wasmremoveorphannodes_addField: (a: number, b: number, c: number, d: number, e: number, f: number, g: number, h: number, i: number) => void;
    readonly wasmremoveorphannodes_addPart: (a: number, b: number, c: number) => void;
    readonly wasmremoveorphannodes_coords: (a: number) => any;
    readonly wasmremoveorphannodes_fieldFixed: (a: number, b: number) => any;
    readonly wasmremoveorphannodes_fieldIds: (a: number, b: number) => any;
    readonly wasmremoveorphannodes_fieldValues: (a: number, b: number) => any;
    readonly wasmremoveorphannodes_finish: (a: number) => void;
    readonly wasmremoveorphannodes_new: (a: number, b: number, c: number, d: number, e: number, f: number) => [number, number, number];
    readonly wasmremoveorphannodes_nodeIds: (a: number) => any;
    readonly wasmremoveorphannodes_resultJson: (a: number) => [number, number];
    readonly wasmremoveorphannodes_setConstraintNodes: (a: number, b: number, c: number) => void;
    readonly wasmrenumber_addBlock: (a: number, b: number, c: number, d: number, e: number, f: number) => void;
    readonly wasmrenumber_addField: (a: number, b: number, c: number, d: number, e: number, f: number, g: number, h: number, i: number, j: number) => void;
    readonly wasmrenumber_addPart: (a: number, b: number, c: number, d: number, e: number, f: number, g: number, h: number, i: number, j: number, k: number) => void;
    readonly wasmrenumber_blockConnectivity: (a: number, b: number) => any;
    readonly wasmrenumber_blockEntityIds: (a: number, b: number) => any;
    readonly wasmrenumber_constraintsJson: (a: number) => [number, number];
    readonly wasmrenumber_fieldFixed: (a: number, b: number) => any;
    readonly wasmrenumber_fieldIds: (a: number, b: number) => any;
    readonly wasmrenumber_fieldValues: (a: number, b: number) => any;
    readonly wasmrenumber_finish: (a: number) => void;
    readonly wasmrenumber_new: (a: number, b: number, c: number, d: number) => [number, number, number];
    readonly wasmrenumber_nodeIds: (a: number) => any;
    readonly wasmrenumber_partConditionIds: (a: number, b: number) => any;
    readonly wasmrenumber_partConstraintIds: (a: number, b: number) => any;
    readonly wasmrenumber_partElementIds: (a: number, b: number) => any;
    readonly wasmrenumber_partGeometryIds: (a: number, b: number) => any;
    readonly wasmrenumber_partNodeIds: (a: number, b: number) => any;
    readonly wasmrenumber_resultJson: (a: number) => [number, number];
    readonly wasmrenumber_setConstraints: (a: number, b: number, c: number) => void;
    readonly wasmrevolvedintegrate_addBlock: (a: number, b: number, c: number, d: number, e: number, f: number) => void;
    readonly wasmrevolvedintegrate_addField: (a: number, b: number, c: number, d: number, e: number, f: number, g: number, h: number, i: number) => void;
    readonly wasmrevolvedintegrate_addPart: (a: number, b: number, c: number, d: number, e: number, f: number) => void;
    readonly wasmrevolvedintegrate_finish: (a: number) => void;
    readonly wasmrevolvedintegrate_new: (a: number, b: number, c: number, d: number, e: number, f: number) => [number, number, number];
    readonly wasmrevolvedintegrate_resultJson: (a: number) => [number, number];
    readonly wasmsectionresultant_addBlock: (a: number, b: number, c: number, d: number, e: number, f: number, g: number) => void;
    readonly wasmsectionresultant_addPart: (a: number, b: number, c: number, d: number) => void;
    readonly wasmsectionresultant_finish: (a: number) => void;
    readonly wasmsectionresultant_new: (a: number, b: number, c: number, d: number, e: number, f: number, g: number, h: number, i: number, j: number, k: number, l: number, m: number, n: number) => [number, number, number];
    readonly wasmsectionresultant_resultJson: (a: number) => [number, number];
    readonly wasmselectcells_addBlock: (a: number, b: number, c: number, d: number, e: number, f: number, g: number, h: number, i: number, j: number, k: number, l: number, m: number, n: number, o: number) => void;
    readonly wasmselectcells_addField: (a: number, b: number, c: number, d: number, e: number, f: number, g: number, h: number, i: number, j: number) => void;
    readonly wasmselectcells_addPart: (a: number, b: number, c: number, d: number, e: number, f: number, g: number, h: number, i: number, j: number, k: number) => void;
    readonly wasmselectcells_blockConnectivity: (a: number, b: number) => any;
    readonly wasmselectcells_blockEntityIds: (a: number, b: number) => any;
    readonly wasmselectcells_blockPropertyIds: (a: number, b: number) => any;
    readonly wasmselectcells_constraintsJson: (a: number) => [number, number];
    readonly wasmselectcells_coords: (a: number) => any;
    readonly wasmselectcells_fieldFixed: (a: number, b: number) => any;
    readonly wasmselectcells_fieldIds: (a: number, b: number) => any;
    readonly wasmselectcells_fieldValues: (a: number, b: number) => any;
    readonly wasmselectcells_finish: (a: number) => void;
    readonly wasmselectcells_new: (a: number, b: number, c: number, d: number, e: number, f: number) => [number, number, number];
    readonly wasmselectcells_nodeIds: (a: number) => any;
    readonly wasmselectcells_partConditionIds: (a: number, b: number) => any;
    readonly wasmselectcells_partConstraintIds: (a: number, b: number) => any;
    readonly wasmselectcells_partElementIds: (a: number, b: number) => any;
    readonly wasmselectcells_partGeometryIds: (a: number, b: number) => any;
    readonly wasmselectcells_partNodeIds: (a: number, b: number) => any;
    readonly wasmselectcells_resultJson: (a: number) => [number, number];
    readonly wasmselectcells_setConstraints: (a: number, b: number, c: number) => void;
    readonly wasmselectcells_setDead: (a: number, b: number, c: number, d: number) => void;
    readonly wasmselectcells_setKeep: (a: number, b: number, c: number, d: number) => void;
    readonly wasmsetelementradius_addBlock: (a: number, b: number, c: number) => void;
    readonly wasmsetelementradius_finish: (a: number) => void;
    readonly wasmsetelementradius_ids: (a: number) => any;
    readonly wasmsetelementradius_new: (a: number, b: number, c: number, d: number, e: number, f: number, g: number, h: number, i: number, j: number, k: number) => [number, number, number];
    readonly wasmsetelementradius_resultJson: (a: number) => [number, number];
    readonly wasmsetelementradius_values: (a: number) => any;
    readonly wasmshellcells_addBlock: (a: number, b: number, c: number, d: number, e: number, f: number, g: number, h: number, i: number, j: number, k: number, l: number) => void;
    readonly wasmshellcells_addProperty: (a: number, b: number, c: number, d: number) => void;
    readonly wasmshellcells_blockOrdinals: (a: number) => any;
    readonly wasmshellcells_cellIndices: (a: number) => any;
    readonly wasmshellcells_corners: (a: number) => any;
    readonly wasmshellcells_entityIds: (a: number) => any;
    readonly wasmshellcells_new: (a: number, b: number, c: number, d: number, e: number) => number;
    readonly wasmshellcells_normals: (a: number) => any;
    readonly wasmshellcells_offsets: (a: number) => any;
    readonly wasmshellcells_skipped: (a: number) => number;
    readonly wasmshellcells_thicknesses: (a: number) => any;
    readonly wasmshellslab_addCells: (a: number, b: number, c: number, d: number, e: number, f: number, g: number, h: number, i: number) => void;
    readonly wasmshellslab_new: (a: number, b: number, c: number, d: number, e: number) => number;
    readonly wasmshellslab_points: (a: number) => any;
    readonly wasmshellslab_polys: (a: number) => any;
    readonly wasmshellslab_skipped: (a: number) => number;
    readonly wasmsimplexify_addBlock: (a: number, b: number, c: number, d: number, e: number, f: number, g: number, h: number) => void;
    readonly wasmsimplexify_blockConnectivity: (a: number, b: number) => any;
    readonly wasmsimplexify_blockEntityIds: (a: number, b: number) => any;
    readonly wasmsimplexify_blockMetaJson: (a: number) => [number, number];
    readonly wasmsimplexify_blockPropertyIds: (a: number, b: number) => any;
    readonly wasmsimplexify_fieldIds: (a: number, b: number) => any;
    readonly wasmsimplexify_fieldValues: (a: number, b: number) => any;
    readonly wasmsimplexify_new: (a: number, b: number) => [number, number, number];
    readonly wasmsimplexify_producedSimplices: (a: number) => number;
    readonly wasmsimplexify_replicateField: (a: number, b: number, c: number, d: number, e: number, f: number, g: number) => number;
    readonly wasmsimplexify_replicateIds: (a: number, b: number, c: number, d: number) => any;
    readonly wasmsimplexify_skippedJson: (a: number) => [number, number];
    readonly wasmsimplexify_splitCells: (a: number) => number;
    readonly wasmskinextractor_addSurfaceBlock: (a: number, b: number, c: number, d: number, e: number, f: number) => void;
    readonly wasmskinextractor_addVolumeBlock: (a: number, b: number, c: number, d: number, e: number, f: number) => void;
    readonly wasmskinextractor_finish: (a: number) => number;
    readonly wasmskinextractor_groupConnectivity: (a: number, b: number) => any;
    readonly wasmskinextractor_groupCount: (a: number) => number;
    readonly wasmskinextractor_groupEntityIds: (a: number, b: number) => any;
    readonly wasmskinextractor_groupFaceCount: (a: number, b: number) => number;
    readonly wasmskinextractor_groupStride: (a: number, b: number) => number;
    readonly wasmskinextractor_groupVtkType: (a: number, b: number) => number;
    readonly wasmskinextractor_new: (a: number, b: number) => number;
    readonly wasmsolidsectionresultant_addBlock: (a: number, b: number, c: number, d: number, e: number, f: number, g: number, h: number) => void;
    readonly wasmsolidsectionresultant_addPart: (a: number, b: number, c: number, d: number) => void;
    readonly wasmsolidsectionresultant_errorMessage: (a: number) => [number, number];
    readonly wasmsolidsectionresultant_finish: (a: number) => void;
    readonly wasmsolidsectionresultant_new: (a: number, b: number, c: number, d: number, e: number, f: number, g: number, h: number, i: number, j: number) => [number, number, number];
    readonly wasmsolidsectionresultant_resultJson: (a: number) => [number, number];
    readonly wasmspherestats_addBlock: (a: number, b: number, c: number, d: number, e: number, f: number) => void;
    readonly wasmspherestats_blockCount: (a: number) => number;
    readonly wasmspherestats_cells: (a: number) => number;
    readonly wasmspherestats_finish: (a: number) => void;
    readonly wasmspherestats_new: (a: number, b: number, c: number, d: number, e: number, f: number) => [number, number, number];
    readonly wasmspherestats_radiusMax: (a: number) => number;
    readonly wasmspherestats_radiusMin: (a: number) => number;
    readonly wasmspherestats_withRadius: (a: number) => number;
    readonly wasmstlresult_coords: (a: number) => any;
    readonly wasmstlresult_metaJson: (a: number) => [number, number];
    readonly wasmstlresult_solidConnectivity: (a: number, b: number) => any;
    readonly wasmstlresult_solidEntityIds: (a: number, b: number) => any;
    readonly wasmstreamlinetracer_addBlock: (a: number, b: number, c: number, d: number) => void;
    readonly wasmstreamlinetracer_errorMessage: (a: number) => [number, number];
    readonly wasmstreamlinetracer_finish: (a: number) => void;
    readonly wasmstreamlinetracer_lastTermination: (a: number) => number;
    readonly wasmstreamlinetracer_lineArclength: (a: number) => any;
    readonly wasmstreamlinetracer_linePoints: (a: number) => any;
    readonly wasmstreamlinetracer_lineSpeed: (a: number) => any;
    readonly wasmstreamlinetracer_lineVelocity: (a: number) => any;
    readonly wasmstreamlinetracer_new: (a: number, b: number, c: number, d: number, e: number, f: number, g: number, h: number, i: number, j: number) => [number, number, number];
    readonly wasmstreamlinetracer_traceSeed: (a: number, b: number, c: number, d: number, e: number) => number;
    readonly wasmstresserror_addBlock: (a: number, b: number, c: number, d: number, e: number, f: number, g: number, h: number, i: number, j: number, k: number) => void;
    readonly wasmstresserror_addPart: (a: number, b: number, c: number, d: number) => void;
    readonly wasmstresserror_elementIds: (a: number) => any;
    readonly wasmstresserror_energyError: (a: number) => number;
    readonly wasmstresserror_finish: (a: number) => void;
    readonly wasmstresserror_flaggedIds: (a: number) => any;
    readonly wasmstresserror_new: (a: number, b: number, c: number, d: number, e: number, f: number, g: number, h: number, i: number, j: number, k: number) => [number, number, number];
    readonly wasmstresserror_numEvaluated: (a: number) => number;
    readonly wasmstresserror_numSkipped: (a: number) => number;
    readonly wasmstresserror_relativeErrorPercent: (a: number) => number;
    readonly wasmstresserror_strainEnergyNorm: (a: number) => number;
    readonly wasmstresserror_values: (a: number) => any;
    readonly wasmstresslinearization_addBlock: (a: number, b: number, c: number, d: number) => void;
    readonly wasmstresslinearization_errorMessage: (a: number) => [number, number];
    readonly wasmstresslinearization_finish: (a: number) => void;
    readonly wasmstresslinearization_new: (a: number, b: number, c: number, d: number, e: number, f: number, g: number, h: number, i: number, j: number, k: number, l: number, m: number, n: number) => [number, number, number];
    readonly wasmstresslinearization_reportJson: (a: number) => [number, number];
    readonly wasmstresslinearization_sampleData: (a: number) => any;
    readonly wasmsurfacedefects_addBlock: (a: number, b: number, c: number, d: number, e: number, f: number) => void;
    readonly wasmsurfacedefects_boundaryEdges: (a: number) => any;
    readonly wasmsurfacedefects_degenerateFaces: (a: number) => any;
    readonly wasmsurfacedefects_faceCount: (a: number) => number;
    readonly wasmsurfacedefects_inconsistentFaces: (a: number) => any;
    readonly wasmsurfacedefects_new: (a: number, b: number, c: number, d: number) => number;
    readonly wasmsurfacedefects_nonManifoldEdges: (a: number) => any;
    readonly wasmsurfacetris_addBlock: (a: number, b: number, c: number, d: number, e: number, f: number, g: number, h: number, i: number) => void;
    readonly wasmsurfacetris_finish: (a: number, b: number) => any;
    readonly wasmsurfacetris_new: (a: number, b: number) => number;
    readonly wasmtemporalstats_addFrame: (a: number, b: number, c: number, d: number, e: number, f: number, g: number, h: number) => void;
    readonly wasmtemporalstats_finish: (a: number, b: number, c: number) => void;
    readonly wasmtemporalstats_gapsValues: (a: number) => any;
    readonly wasmtemporalstats_ids: (a: number) => any;
    readonly wasmtemporalstats_maxValues: (a: number) => any;
    readonly wasmtemporalstats_meanValues: (a: number) => any;
    readonly wasmtemporalstats_minValues: (a: number) => any;
    readonly wasmtemporalstats_new: (a: number, b: number) => [number, number, number];
    readonly wasmtemporalstats_resultJson: (a: number) => [number, number];
    readonly wasmtemporalstats_rmsValues: (a: number) => any;
    readonly wasmtemporalstats_stdValues: (a: number) => any;
    readonly wasmtemporalstats_timeOfMaxValues: (a: number) => any;
    readonly wasmtensorinvariants_addBlock: (a: number, b: number, c: number, d: number, e: number, f: number, g: number, h: number) => void;
    readonly wasmtensorinvariants_cylindricalBuffer: (a: number) => any;
    readonly wasmtensorinvariants_finish: (a: number) => [number, number];
    readonly wasmtensorinvariants_glyphAxes: (a: number) => any;
    readonly wasmtensorinvariants_glyphCount: (a: number) => number;
    readonly wasmtensorinvariants_glyphPoints: (a: number) => any;
    readonly wasmtensorinvariants_glyphValues: (a: number) => any;
    readonly wasmtensorinvariants_invariantBuffer: (a: number, b: number) => any;
    readonly wasmtensorinvariants_new: (a: number, b: number, c: number, d: number, e: number, f: number) => [number, number, number];
    readonly wasmtensorinvariants_setField: (a: number, b: number, c: number, d: number, e: number) => void;
    readonly wasmthresholdcells_addBlock: (a: number, b: number, c: number, d: number, e: number, f: number, g: number, h: number) => void;
    readonly wasmthresholdcells_conditionIds: (a: number) => any;
    readonly wasmthresholdcells_elementIds: (a: number) => any;
    readonly wasmthresholdcells_finish: (a: number) => void;
    readonly wasmthresholdcells_new: (a: number, b: number, c: number, d: number, e: number, f: number, g: number, h: number, i: number) => [number, number, number];
    readonly wasmtimeextrude_addBlock: (a: number, b: number, c: number, d: number, e: number, f: number, g: number, h: number, i: number, j: number) => void;
    readonly wasmtimeextrude_addField: (a: number, b: number, c: number) => number;
    readonly wasmtimeextrude_addFieldFrame: (a: number, b: number, c: number, d: number, e: number, f: number, g: number) => void;
    readonly wasmtimeextrude_addFrameCoords: (a: number, b: number, c: number, d: number) => void;
    readonly wasmtimeextrude_blockConnectivity: (a: number, b: number) => any;
    readonly wasmtimeextrude_blockEntityIds: (a: number, b: number) => any;
    readonly wasmtimeextrude_blockPropertyIds: (a: number, b: number) => any;
    readonly wasmtimeextrude_coords: (a: number) => any;
    readonly wasmtimeextrude_fieldIds: (a: number, b: number) => any;
    readonly wasmtimeextrude_fieldValues: (a: number, b: number) => any;
    readonly wasmtimeextrude_new: (a: number, b: number, c: number, d: number, e: number, f: number, g: number, h: number, i: number) => number;
    readonly wasmtimeextrude_nodeIds: (a: number) => any;
    readonly wasmtimeextrude_timeValues: (a: number) => any;
    readonly wasmtransformcoords_boundsMax: (a: number) => any;
    readonly wasmtransformcoords_boundsMin: (a: number) => any;
    readonly wasmtransformcoords_coords: (a: number) => any;
    readonly wasmtransformcoords_finish: (a: number) => void;
    readonly wasmtransformcoords_new: (a: number, b: number, c: number, d: number, e: number, f: number, g: number, h: number, i: number, j: number) => [number, number, number];
    readonly wasmtransformfield_addBlock: (a: number, b: number, c: number, d: number, e: number, f: number, g: number, h: number) => void;
    readonly wasmtransformfield_finish: (a: number) => void;
    readonly wasmtransformfield_new: (a: number, b: number, c: number, d: number, e: number, f: number) => [number, number, number];
    readonly wasmtransformfield_resultJson: (a: number) => [number, number];
    readonly wasmtransformfield_setField: (a: number, b: number, c: number, d: number, e: number) => void;
    readonly wasmtransformfield_values: (a: number) => any;
    readonly wasmvtklegacywriter_addBlock: (a: number, b: number, c: number, d: number, e: number) => void;
    readonly wasmvtklegacywriter_addField: (a: number, b: number, c: number, d: number, e: number) => void;
    readonly wasmvtklegacywriter_build: (a: number) => [number, number];
    readonly wasmvtklegacywriter_new: (a: number, b: number) => [number, number, number];
    readonly wasmvtklegacywriter_setNodes: (a: number, b: number, c: number, d: number, e: number) => void;
    readonly wasmvtkresult_blockConnectivity: (a: number, b: number) => any;
    readonly wasmvtkresult_blockEntityIds: (a: number, b: number) => any;
    readonly wasmvtkresult_coords: (a: number) => any;
    readonly wasmvtkresult_fieldValues: (a: number, b: number) => any;
    readonly wasmvtkresult_metaJson: (a: number) => [number, number];
    readonly wasmvtkxmlwriter_addBlock: (a: number, b: number, c: number, d: number, e: number) => void;
    readonly wasmvtkxmlwriter_addField: (a: number, b: number, c: number, d: number, e: number) => void;
    readonly wasmvtkxmlwriter_buildVtp: (a: number) => [number, number];
    readonly wasmvtkxmlwriter_buildVtu: (a: number) => [number, number];
    readonly wasmvtkxmlwriter_new: (a: number, b: number) => [number, number, number];
    readonly wasmvtkxmlwriter_setNodes: (a: number, b: number, c: number, d: number, e: number) => void;
    readonly wasmvtkxmlwriter_setPolyhedra: (a: number, b: number, c: number, d: number, e: number, f: number, g: number, h: number, i: number, j: number, k: number, l: number, m: number, n: number) => void;
    readonly __wbindgen_externrefs: WebAssembly.Table;
    readonly __wbindgen_malloc: (a: number, b: number) => number;
    readonly __wbindgen_realloc: (a: number, b: number, c: number, d: number) => number;
    readonly __wbindgen_free: (a: number, b: number, c: number) => void;
    readonly __externref_table_dealloc: (a: number) => void;
    readonly __wbindgen_start: () => void;
}

export type SyncInitInput = BufferSource | WebAssembly.Module;

/**
 * Instantiates the given `module`, which can either be bytes or
 * a precompiled `WebAssembly.Module`.
 *
 * @param {{ module: SyncInitInput }} module - Passing `SyncInitInput` directly is deprecated.
 *
 * @returns {InitOutput}
 */
export function initSync(module: { module: SyncInitInput } | SyncInitInput): InitOutput;

/**
 * If `module_or_path` is {RequestInfo} or {URL}, makes a request and
 * for everything else, calls `WebAssembly.instantiate` directly.
 *
 * @param {{ module_or_path: InitInput | Promise<InitInput> }} module_or_path - Passing `InitInput` directly is deprecated.
 *
 * @returns {Promise<InitOutput>}
 */
export default function __wbg_init (module_or_path?: { module_or_path: InitInput | Promise<InitInput> } | InitInput | Promise<InitInput>): Promise<InitOutput>;

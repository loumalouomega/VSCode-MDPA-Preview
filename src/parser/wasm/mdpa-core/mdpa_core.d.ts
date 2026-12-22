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

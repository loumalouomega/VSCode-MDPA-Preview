/* @ts-self-types="./mdpa_core.d.ts" */

class WasmAleQuality {
    __destroy_into_raw() {
        const ptr = this.__wbg_ptr;
        this.__wbg_ptr = 0;
        WasmAleQualityFinalization.unregister(this);
        return ptr;
    }
    free() {
        const ptr = this.__destroy_into_raw();
        wasm.__wbg_wasmalequality_free(ptr, 0);
    }
    /**
     * @param {number} vtk_type
     * @param {number} count
     * @param {number} stride
     * @param {Int32Array | number[]} entity_ids
     * @param {Int32Array | number[]} connectivity
     */
    addBlock(vtk_type, count, stride, entity_ids, connectivity) {
        const val3 = +vtk_type;
        const val4 = +count;
        const val5 = +stride;
        let ptr0, len0, ptr1, len1;
        try {
            ptr0 = passArray32ToWasm0(entity_ids, wasm.__wbindgen_malloc);
            len0 = WASM_VECTOR_LEN;
            ptr1 = passArray32ToWasm0(connectivity, wasm.__wbindgen_malloc);
            len1 = WASM_VECTOR_LEN;
        } catch (e) {
            if (ptr1) { wasm.__wbindgen_free(ptr1, len1 * 4, 4); }
            if (ptr0) { wasm.__wbindgen_free(ptr0, len0 * 4, 4); }
            throw e;
        }
        wasm.wasmalequality_addBlock(this.__wbg_ptr, val3, val4, val5, ptr0, len0, ptr1, len1);
    }
    /**
     * @param {number} node_count
     * @param {Int32Array | number[]} node_ids
     * @param {Float32Array | number[]} coords
     * @param {number} field_components
     * @param {Int32Array | number[]} field_ids
     * @param {Float64Array | number[]} field_values
     */
    beginFrame(node_count, node_ids, coords, field_components, field_ids, field_values) {
        const val5 = +node_count;
        const val6 = +field_components;
        let ptr0, len0, ptr1, len1, ptr2, len2, ptr3, len3;
        try {
            ptr0 = passArray32ToWasm0(node_ids, wasm.__wbindgen_malloc);
            len0 = WASM_VECTOR_LEN;
            ptr1 = passArrayF32ToWasm0(coords, wasm.__wbindgen_malloc);
            len1 = WASM_VECTOR_LEN;
            ptr2 = passArray32ToWasm0(field_ids, wasm.__wbindgen_malloc);
            len2 = WASM_VECTOR_LEN;
            ptr3 = passArrayF64ToWasm0(field_values, wasm.__wbindgen_malloc);
            len3 = WASM_VECTOR_LEN;
        } catch (e) {
            if (ptr3) { wasm.__wbindgen_free(ptr3, len3 * 8, 8); }
            if (ptr2) { wasm.__wbindgen_free(ptr2, len2 * 4, 4); }
            if (ptr1) { wasm.__wbindgen_free(ptr1, len1 * 4, 4); }
            if (ptr0) { wasm.__wbindgen_free(ptr0, len0 * 4, 4); }
            throw e;
        }
        wasm.wasmalequality_beginFrame(this.__wbg_ptr, val5, ptr0, len0, ptr1, len1, val6, ptr2, len2, ptr3, len3);
    }
    finishFrame() {
        wasm.wasmalequality_finishFrame(this.__wbg_ptr);
    }
    constructor() {
        const ret = wasm.wasmalequality_new();
        this.__wbg_ptr = ret;
        WasmAleQualityFinalization.register(this, this.__wbg_ptr, this);
        return this;
    }
    /**
     * @returns {string}
     */
    resultJson() {
        let deferred1_0;
        let deferred1_1;
        try {
            const ret = wasm.wasmalequality_resultJson(this.__wbg_ptr);
            deferred1_0 = ret[0];
            deferred1_1 = ret[1];
            return getStringFromWasm0(ret[0], ret[1]);
        } finally {
            wasm.__wbindgen_free(deferred1_0, deferred1_1, 1);
        }
    }
}
if (Symbol.dispose) WasmAleQuality.prototype[Symbol.dispose] = WasmAleQuality.prototype.free;
exports.WasmAleQuality = WasmAleQuality;

class WasmApplyDisplacement {
    __destroy_into_raw() {
        const ptr = this.__wbg_ptr;
        this.__wbg_ptr = 0;
        WasmApplyDisplacementFinalization.unregister(this);
        return ptr;
    }
    free() {
        const ptr = this.__destroy_into_raw();
        wasm.__wbg_wasmapplydisplacement_free(ptr, 0);
    }
    /**
     * @returns {Float64Array}
     */
    boundsMax() {
        const ret = wasm.wasmapplydisplacement_boundsMax(this.__wbg_ptr);
        return ret;
    }
    /**
     * @returns {Float64Array}
     */
    boundsMin() {
        const ret = wasm.wasmapplydisplacement_boundsMin(this.__wbg_ptr);
        return ret;
    }
    /**
     * @returns {Float32Array}
     */
    coords() {
        const ret = wasm.wasmapplydisplacement_coords(this.__wbg_ptr);
        return ret;
    }
    finish() {
        wasm.wasmapplydisplacement_finish(this.__wbg_ptr);
    }
    /**
     * @param {string} meta_json
     * @param {Int32Array | number[]} node_ids
     * @param {Float32Array | number[]} coords
     * @param {Int32Array | number[]} field_ids
     * @param {Float64Array | number[]} field_values
     * @param {number} scale
     */
    constructor(meta_json, node_ids, coords, field_ids, field_values, scale) {
        const val6 = +scale;
        let ptr0, len0, ptr1, len1, ptr2, len2, ptr3, len3, ptr4, len4;
        try {
            ptr0 = passStringToWasm0(meta_json, wasm.__wbindgen_malloc, wasm.__wbindgen_realloc);
            len0 = WASM_VECTOR_LEN;
            ptr1 = passArray32ToWasm0(node_ids, wasm.__wbindgen_malloc);
            len1 = WASM_VECTOR_LEN;
            ptr2 = passArrayF32ToWasm0(coords, wasm.__wbindgen_malloc);
            len2 = WASM_VECTOR_LEN;
            ptr3 = passArray32ToWasm0(field_ids, wasm.__wbindgen_malloc);
            len3 = WASM_VECTOR_LEN;
            ptr4 = passArrayF64ToWasm0(field_values, wasm.__wbindgen_malloc);
            len4 = WASM_VECTOR_LEN;
        } catch (e) {
            if (ptr4) { wasm.__wbindgen_free(ptr4, len4 * 8, 8); }
            if (ptr3) { wasm.__wbindgen_free(ptr3, len3 * 4, 4); }
            if (ptr2) { wasm.__wbindgen_free(ptr2, len2 * 4, 4); }
            if (ptr1) { wasm.__wbindgen_free(ptr1, len1 * 4, 4); }
            if (ptr0) { wasm.__wbindgen_free(ptr0, len0 * 1, 1); }
            throw e;
        }
        const ret = wasm.wasmapplydisplacement_new(ptr0, len0, ptr1, len1, ptr2, len2, ptr3, len3, ptr4, len4, val6);
        if (ret[2]) {
            throw takeFromExternrefTable0(ret[1]);
        }
        this.__wbg_ptr = ret[0];
        WasmApplyDisplacementFinalization.register(this, this.__wbg_ptr, this);
        return this;
    }
    /**
     * @returns {string}
     */
    resultJson() {
        let deferred1_0;
        let deferred1_1;
        try {
            const ret = wasm.wasmapplydisplacement_resultJson(this.__wbg_ptr);
            deferred1_0 = ret[0];
            deferred1_1 = ret[1];
            return getStringFromWasm0(ret[0], ret[1]);
        } finally {
            wasm.__wbindgen_free(deferred1_0, deferred1_1, 1);
        }
    }
}
if (Symbol.dispose) WasmApplyDisplacement.prototype[Symbol.dispose] = WasmApplyDisplacement.prototype.free;
exports.WasmApplyDisplacement = WasmApplyDisplacement;

class WasmAverageField {
    __destroy_into_raw() {
        const ptr = this.__wbg_ptr;
        this.__wbg_ptr = 0;
        WasmAverageFieldFinalization.unregister(this);
        return ptr;
    }
    free() {
        const ptr = this.__destroy_into_raw();
        wasm.__wbg_wasmaveragefield_free(ptr, 0);
    }
    /**
     * @param {string} kind
     * @param {number} count
     * @param {number} stride
     * @param {Int32Array | number[]} entity_ids
     * @param {Int32Array | number[]} connectivity
     */
    addBlock(kind, count, stride, entity_ids, connectivity) {
        const val4 = +count;
        const val5 = +stride;
        let ptr0, len0, ptr1, len1, ptr2, len2;
        try {
            ptr0 = passStringToWasm0(kind, wasm.__wbindgen_malloc, wasm.__wbindgen_realloc);
            len0 = WASM_VECTOR_LEN;
            ptr1 = passArray32ToWasm0(entity_ids, wasm.__wbindgen_malloc);
            len1 = WASM_VECTOR_LEN;
            ptr2 = passArray32ToWasm0(connectivity, wasm.__wbindgen_malloc);
            len2 = WASM_VECTOR_LEN;
        } catch (e) {
            if (ptr2) { wasm.__wbindgen_free(ptr2, len2 * 4, 4); }
            if (ptr1) { wasm.__wbindgen_free(ptr1, len1 * 4, 4); }
            if (ptr0) { wasm.__wbindgen_free(ptr0, len0 * 1, 1); }
            throw e;
        }
        wasm.wasmaveragefield_addBlock(this.__wbg_ptr, ptr0, len0, val4, val5, ptr1, len1, ptr2, len2);
    }
    finish() {
        wasm.wasmaveragefield_finish(this.__wbg_ptr);
    }
    /**
     * @returns {Int32Array}
     */
    ids() {
        const ret = wasm.wasmaveragefield_ids(this.__wbg_ptr);
        return ret;
    }
    /**
     * @param {string} meta_json
     * @param {Int32Array | number[]} source_ids
     * @param {Float64Array | number[]} source_values
     */
    constructor(meta_json, source_ids, source_values) {
        let ptr0, len0, ptr1, len1, ptr2, len2;
        try {
            ptr0 = passStringToWasm0(meta_json, wasm.__wbindgen_malloc, wasm.__wbindgen_realloc);
            len0 = WASM_VECTOR_LEN;
            ptr1 = passArray32ToWasm0(source_ids, wasm.__wbindgen_malloc);
            len1 = WASM_VECTOR_LEN;
            ptr2 = passArrayF64ToWasm0(source_values, wasm.__wbindgen_malloc);
            len2 = WASM_VECTOR_LEN;
        } catch (e) {
            if (ptr2) { wasm.__wbindgen_free(ptr2, len2 * 8, 8); }
            if (ptr1) { wasm.__wbindgen_free(ptr1, len1 * 4, 4); }
            if (ptr0) { wasm.__wbindgen_free(ptr0, len0 * 1, 1); }
            throw e;
        }
        const ret = wasm.wasmaveragefield_new(ptr0, len0, ptr1, len1, ptr2, len2);
        if (ret[2]) {
            throw takeFromExternrefTable0(ret[1]);
        }
        this.__wbg_ptr = ret[0];
        WasmAverageFieldFinalization.register(this, this.__wbg_ptr, this);
        return this;
    }
    /**
     * @returns {Float64Array}
     */
    values() {
        const ret = wasm.wasmaveragefield_values(this.__wbg_ptr);
        return ret;
    }
}
if (Symbol.dispose) WasmAverageField.prototype[Symbol.dispose] = WasmAverageField.prototype.free;
exports.WasmAverageField = WasmAverageField;

/**
 * Glyph centers/axes plus per-cell section profile arrays, mirroring
 * `buildBeamDrawing` in `src/parser/render/sections.ts`.
 */
class WasmBeamDrawing {
    __destroy_into_raw() {
        const ptr = this.__wbg_ptr;
        this.__wbg_ptr = 0;
        WasmBeamDrawingFinalization.unregister(this);
        return ptr;
    }
    free() {
        const ptr = this.__destroy_into_raw();
        wasm.__wbg_wasmbeamdrawing_free(ptr, 0);
    }
    /**
     * @param {number} count
     * @param {number} stride
     * @param {Int32Array | number[]} entity_ids
     * @param {boolean} has_property_ids
     * @param {Int32Array | number[]} connectivity
     * @param {Int32Array | number[]} property_ids
     */
    addBlock(count, stride, entity_ids, has_property_ids, connectivity, property_ids) {
        const val4 = +count;
        const val5 = +stride;
        const val6 = +has_property_ids;
        let ptr0, len0, ptr1, len1, ptr2, len2;
        try {
            ptr0 = passArray32ToWasm0(entity_ids, wasm.__wbindgen_malloc);
            len0 = WASM_VECTOR_LEN;
            ptr1 = passArray32ToWasm0(connectivity, wasm.__wbindgen_malloc);
            len1 = WASM_VECTOR_LEN;
            ptr2 = passArray32ToWasm0(property_ids, wasm.__wbindgen_malloc);
            len2 = WASM_VECTOR_LEN;
        } catch (e) {
            if (ptr2) { wasm.__wbindgen_free(ptr2, len2 * 4, 4); }
            if (ptr1) { wasm.__wbindgen_free(ptr1, len1 * 4, 4); }
            if (ptr0) { wasm.__wbindgen_free(ptr0, len0 * 4, 4); }
            throw e;
        }
        wasm.wasmbeamdrawing_addBlock(this.__wbg_ptr, val4, val5, ptr0, len0, val6, ptr1, len1, ptr2, len2);
    }
    /**
     * @param {number} id
     * @param {number} area
     * @param {number} i22
     * @param {number} i33
     * @param {number} shape
     */
    addProperty(id, area, i22, i33, shape) {
        wasm.wasmbeamdrawing_addProperty(this.__wbg_ptr, id, area, i22, i33, shape);
    }
    /**
     * @returns {Float32Array}
     */
    axes() {
        const ret = wasm.wasmbeamdrawing_axes(this.__wbg_ptr);
        return ret;
    }
    /**
     * @returns {Float32Array}
     */
    centers() {
        const ret = wasm.wasmbeamdrawing_centers(this.__wbg_ptr);
        return ret;
    }
    /**
     * @returns {number}
     */
    equivalent() {
        const ret = wasm.wasmbeamdrawing_equivalent(this.__wbg_ptr);
        return ret;
    }
    /**
     * @param {string} meta_json
     * @param {number} fallback_diameter
     * @param {number} node_count
     * @param {Int32Array | number[]} node_ids
     * @param {Float32Array | number[]} coords
     * @param {Int32Array | number[]} field_ids
     * @param {Float64Array | number[]} field_values
     */
    constructor(meta_json, fallback_diameter, node_count, node_ids, coords, field_ids, field_values) {
        const val6 = +fallback_diameter;
        const val7 = +node_count;
        let ptr0, len0, ptr1, len1, ptr2, len2, ptr3, len3, ptr4, len4;
        try {
            ptr0 = passStringToWasm0(meta_json, wasm.__wbindgen_malloc, wasm.__wbindgen_realloc);
            len0 = WASM_VECTOR_LEN;
            ptr1 = passArray32ToWasm0(node_ids, wasm.__wbindgen_malloc);
            len1 = WASM_VECTOR_LEN;
            ptr2 = passArrayF32ToWasm0(coords, wasm.__wbindgen_malloc);
            len2 = WASM_VECTOR_LEN;
            ptr3 = passArray32ToWasm0(field_ids, wasm.__wbindgen_malloc);
            len3 = WASM_VECTOR_LEN;
            ptr4 = passArrayF64ToWasm0(field_values, wasm.__wbindgen_malloc);
            len4 = WASM_VECTOR_LEN;
        } catch (e) {
            if (ptr4) { wasm.__wbindgen_free(ptr4, len4 * 8, 8); }
            if (ptr3) { wasm.__wbindgen_free(ptr3, len3 * 4, 4); }
            if (ptr2) { wasm.__wbindgen_free(ptr2, len2 * 4, 4); }
            if (ptr1) { wasm.__wbindgen_free(ptr1, len1 * 4, 4); }
            if (ptr0) { wasm.__wbindgen_free(ptr0, len0 * 1, 1); }
            throw e;
        }
        const ret = wasm.wasmbeamdrawing_new(ptr0, len0, val6, val7, ptr1, len1, ptr2, len2, ptr3, len3, ptr4, len4);
        if (ret[2]) {
            throw takeFromExternrefTable0(ret[1]);
        }
        this.__wbg_ptr = ret[0];
        WasmBeamDrawingFinalization.register(this, this.__wbg_ptr, this);
        return this;
    }
    /**
     * @returns {Uint8Array}
     */
    profileEquivalent() {
        const ret = wasm.wasmbeamdrawing_profileEquivalent(this.__wbg_ptr);
        return ret;
    }
    /**
     * @returns {Float64Array}
     */
    profileH() {
        const ret = wasm.wasmbeamdrawing_profileH(this.__wbg_ptr);
        return ret;
    }
    /**
     * @returns {Uint8Array}
     */
    profileShape() {
        const ret = wasm.wasmbeamdrawing_profileShape(this.__wbg_ptr);
        return ret;
    }
    /**
     * @returns {Float64Array}
     */
    profileW() {
        const ret = wasm.wasmbeamdrawing_profileW(this.__wbg_ptr);
        return ret;
    }
    /**
     * @returns {number}
     */
    skipped() {
        const ret = wasm.wasmbeamdrawing_skipped(this.__wbg_ptr);
        return ret;
    }
}
if (Symbol.dispose) WasmBeamDrawing.prototype[Symbol.dispose] = WasmBeamDrawing.prototype.free;
exports.WasmBeamDrawing = WasmBeamDrawing;

/**
 * Per-cell local beam axes plus mapping back to source blocks/cells,
 * mirroring `beamLocalAxes` in `src/parser/render/sections.ts`.
 */
class WasmBeamLocalAxes {
    __destroy_into_raw() {
        const ptr = this.__wbg_ptr;
        this.__wbg_ptr = 0;
        WasmBeamLocalAxesFinalization.unregister(this);
        return ptr;
    }
    free() {
        const ptr = this.__destroy_into_raw();
        wasm.__wbg_wasmbeamlocalaxes_free(ptr, 0);
    }
    /**
     * @param {number} block_ordinal
     * @param {boolean} is_elements
     * @param {number} count
     * @param {number} stride
     * @param {Int32Array | number[]} entity_ids
     * @param {boolean} has_property_ids
     * @param {Int32Array | number[]} connectivity
     * @param {Int32Array | number[]} property_ids
     */
    addBlock(block_ordinal, is_elements, count, stride, entity_ids, has_property_ids, connectivity, property_ids) {
        const val4 = +block_ordinal;
        const val5 = +is_elements;
        const val6 = +count;
        const val7 = +stride;
        const val8 = +has_property_ids;
        let ptr0, len0, ptr1, len1, ptr2, len2;
        try {
            ptr0 = passArray32ToWasm0(entity_ids, wasm.__wbindgen_malloc);
            len0 = WASM_VECTOR_LEN;
            ptr1 = passArray32ToWasm0(connectivity, wasm.__wbindgen_malloc);
            len1 = WASM_VECTOR_LEN;
            ptr2 = passArray32ToWasm0(property_ids, wasm.__wbindgen_malloc);
            len2 = WASM_VECTOR_LEN;
        } catch (e) {
            if (ptr2) { wasm.__wbindgen_free(ptr2, len2 * 4, 4); }
            if (ptr1) { wasm.__wbindgen_free(ptr1, len1 * 4, 4); }
            if (ptr0) { wasm.__wbindgen_free(ptr0, len0 * 4, 4); }
            throw e;
        }
        wasm.wasmbeamlocalaxes_addBlock(this.__wbg_ptr, val4, val5, val6, val7, ptr0, len0, val8, ptr1, len1, ptr2, len2);
    }
    /**
     * @param {number} id
     * @param {number} angle
     */
    addProperty(id, angle) {
        wasm.wasmbeamlocalaxes_addProperty(this.__wbg_ptr, id, angle);
    }
    /**
     * @param {number} node_count
     * @param {Int32Array | number[]} node_ids
     * @param {Float32Array | number[]} coords
     * @param {boolean} has_elemental_axis2
     * @param {Int32Array | number[]} elemental_ids
     * @param {Float64Array | number[]} elemental_values
     * @param {boolean} has_conditional_axis2
     * @param {Int32Array | number[]} conditional_ids
     * @param {Float64Array | number[]} conditional_values
     */
    constructor(node_count, node_ids, coords, has_elemental_axis2, elemental_ids, elemental_values, has_conditional_axis2, conditional_ids, conditional_values) {
        const val7 = +node_count;
        const val8 = +has_elemental_axis2;
        const val9 = +has_conditional_axis2;
        let ptr0, len0, ptr1, len1, ptr2, len2, ptr3, len3, ptr4, len4, ptr5, len5;
        try {
            ptr0 = passArray32ToWasm0(node_ids, wasm.__wbindgen_malloc);
            len0 = WASM_VECTOR_LEN;
            ptr1 = passArrayF32ToWasm0(coords, wasm.__wbindgen_malloc);
            len1 = WASM_VECTOR_LEN;
            ptr2 = passArray32ToWasm0(elemental_ids, wasm.__wbindgen_malloc);
            len2 = WASM_VECTOR_LEN;
            ptr3 = passArrayF64ToWasm0(elemental_values, wasm.__wbindgen_malloc);
            len3 = WASM_VECTOR_LEN;
            ptr4 = passArray32ToWasm0(conditional_ids, wasm.__wbindgen_malloc);
            len4 = WASM_VECTOR_LEN;
            ptr5 = passArrayF64ToWasm0(conditional_values, wasm.__wbindgen_malloc);
            len5 = WASM_VECTOR_LEN;
        } catch (e) {
            if (ptr5) { wasm.__wbindgen_free(ptr5, len5 * 8, 8); }
            if (ptr4) { wasm.__wbindgen_free(ptr4, len4 * 4, 4); }
            if (ptr3) { wasm.__wbindgen_free(ptr3, len3 * 8, 8); }
            if (ptr2) { wasm.__wbindgen_free(ptr2, len2 * 4, 4); }
            if (ptr1) { wasm.__wbindgen_free(ptr1, len1 * 4, 4); }
            if (ptr0) { wasm.__wbindgen_free(ptr0, len0 * 4, 4); }
            throw e;
        }
        const ret = wasm.wasmbeamlocalaxes_new(val7, ptr0, len0, ptr1, len1, val8, ptr2, len2, ptr3, len3, val9, ptr4, len4, ptr5, len5);
        this.__wbg_ptr = ret;
        WasmBeamLocalAxesFinalization.register(this, this.__wbg_ptr, this);
        return this;
    }
    /**
     * @returns {Uint32Array}
     */
    orderBlock() {
        const ret = wasm.wasmbeamlocalaxes_orderBlock(this.__wbg_ptr);
        return ret;
    }
    /**
     * @returns {Uint32Array}
     */
    orderIndex() {
        const ret = wasm.wasmbeamlocalaxes_orderIndex(this.__wbg_ptr);
        return ret;
    }
    /**
     * @returns {number}
     */
    unresolvable() {
        const ret = wasm.wasmbeamlocalaxes_unresolvable(this.__wbg_ptr);
        return ret;
    }
    /**
     * @returns {Float32Array}
     */
    x() {
        const ret = wasm.wasmbeamlocalaxes_x(this.__wbg_ptr);
        return ret;
    }
    /**
     * @returns {Float32Array}
     */
    y() {
        const ret = wasm.wasmbeamlocalaxes_y(this.__wbg_ptr);
        return ret;
    }
    /**
     * @returns {Float32Array}
     */
    z() {
        const ret = wasm.wasmbeamlocalaxes_z(this.__wbg_ptr);
        return ret;
    }
}
if (Symbol.dispose) WasmBeamLocalAxes.prototype[Symbol.dispose] = WasmBeamLocalAxes.prototype.free;
exports.WasmBeamLocalAxes = WasmBeamLocalAxes;

/**
 * Per-cell midpoint/axis/radius arrays for drawing beam glyphs, mirroring
 * `buildBeamSegments` in `src/parser/beamElements.ts` (roadmap item 87
 * follow-up). Blocks are pre-filtered to line cells by the caller; cells with
 * missing endpoints or zero length are skipped. The custom `coordOf` callback
 * and deformed-warp path stay in TypeScript.
 */
class WasmBeamSegments {
    __destroy_into_raw() {
        const ptr = this.__wbg_ptr;
        this.__wbg_ptr = 0;
        WasmBeamSegmentsFinalization.unregister(this);
        return ptr;
    }
    free() {
        const ptr = this.__destroy_into_raw();
        wasm.__wbg_wasmbeamsegments_free(ptr, 0);
    }
    /**
     * @param {number} count
     * @param {number} stride
     * @param {Int32Array | number[]} entity_ids
     * @param {boolean} has_property_ids
     * @param {Int32Array | number[]} connectivity
     * @param {Int32Array | number[]} property_ids
     */
    addBlock(count, stride, entity_ids, has_property_ids, connectivity, property_ids) {
        const val4 = +count;
        const val5 = +stride;
        const val6 = +has_property_ids;
        let ptr0, len0, ptr1, len1, ptr2, len2;
        try {
            ptr0 = passArray32ToWasm0(entity_ids, wasm.__wbindgen_malloc);
            len0 = WASM_VECTOR_LEN;
            ptr1 = passArray32ToWasm0(connectivity, wasm.__wbindgen_malloc);
            len1 = WASM_VECTOR_LEN;
            ptr2 = passArray32ToWasm0(property_ids, wasm.__wbindgen_malloc);
            len2 = WASM_VECTOR_LEN;
        } catch (e) {
            if (ptr2) { wasm.__wbindgen_free(ptr2, len2 * 4, 4); }
            if (ptr1) { wasm.__wbindgen_free(ptr1, len1 * 4, 4); }
            if (ptr0) { wasm.__wbindgen_free(ptr0, len0 * 4, 4); }
            throw e;
        }
        wasm.wasmbeamsegments_addBlock(this.__wbg_ptr, val4, val5, ptr0, len0, val6, ptr1, len1, ptr2, len2);
    }
    /**
     * @param {number} id
     * @param {number} area
     */
    addProperty(id, area) {
        wasm.wasmbeamsegments_addProperty(this.__wbg_ptr, id, area);
    }
    /**
     * @returns {Float32Array}
     */
    axes() {
        const ret = wasm.wasmbeamsegments_axes(this.__wbg_ptr);
        return ret;
    }
    /**
     * @returns {Float32Array}
     */
    centers() {
        const ret = wasm.wasmbeamsegments_centers(this.__wbg_ptr);
        return ret;
    }
    /**
     * @returns {number}
     */
    count() {
        const ret = wasm.wasmbeamsegments_count(this.__wbg_ptr);
        return ret;
    }
    /**
     * @param {string} meta_json
     * @param {number} fallback_radius
     * @param {number} node_count
     * @param {Int32Array | number[]} node_ids
     * @param {Float32Array | number[]} coords
     * @param {Int32Array | number[]} field_ids
     * @param {Float64Array | number[]} field_values
     */
    constructor(meta_json, fallback_radius, node_count, node_ids, coords, field_ids, field_values) {
        const val6 = +fallback_radius;
        const val7 = +node_count;
        let ptr0, len0, ptr1, len1, ptr2, len2, ptr3, len3, ptr4, len4;
        try {
            ptr0 = passStringToWasm0(meta_json, wasm.__wbindgen_malloc, wasm.__wbindgen_realloc);
            len0 = WASM_VECTOR_LEN;
            ptr1 = passArray32ToWasm0(node_ids, wasm.__wbindgen_malloc);
            len1 = WASM_VECTOR_LEN;
            ptr2 = passArrayF32ToWasm0(coords, wasm.__wbindgen_malloc);
            len2 = WASM_VECTOR_LEN;
            ptr3 = passArray32ToWasm0(field_ids, wasm.__wbindgen_malloc);
            len3 = WASM_VECTOR_LEN;
            ptr4 = passArrayF64ToWasm0(field_values, wasm.__wbindgen_malloc);
            len4 = WASM_VECTOR_LEN;
        } catch (e) {
            if (ptr4) { wasm.__wbindgen_free(ptr4, len4 * 8, 8); }
            if (ptr3) { wasm.__wbindgen_free(ptr3, len3 * 4, 4); }
            if (ptr2) { wasm.__wbindgen_free(ptr2, len2 * 4, 4); }
            if (ptr1) { wasm.__wbindgen_free(ptr1, len1 * 4, 4); }
            if (ptr0) { wasm.__wbindgen_free(ptr0, len0 * 1, 1); }
            throw e;
        }
        const ret = wasm.wasmbeamsegments_new(ptr0, len0, val6, val7, ptr1, len1, ptr2, len2, ptr3, len3, ptr4, len4);
        if (ret[2]) {
            throw takeFromExternrefTable0(ret[1]);
        }
        this.__wbg_ptr = ret[0];
        WasmBeamSegmentsFinalization.register(this, this.__wbg_ptr, this);
        return this;
    }
    /**
     * @returns {Float32Array}
     */
    radii() {
        const ret = wasm.wasmbeamsegments_radii(this.__wbg_ptr);
        return ret;
    }
    /**
     * @returns {number}
     */
    skipped() {
        const ret = wasm.wasmbeamsegments_skipped(this.__wbg_ptr);
        return ret;
    }
}
if (Symbol.dispose) WasmBeamSegments.prototype[Symbol.dispose] = WasmBeamSegments.prototype.free;
exports.WasmBeamSegments = WasmBeamSegments;

class WasmBeamStats {
    __destroy_into_raw() {
        const ptr = this.__wbg_ptr;
        this.__wbg_ptr = 0;
        WasmBeamStatsFinalization.unregister(this);
        return ptr;
    }
    free() {
        const ptr = this.__destroy_into_raw();
        wasm.__wbg_wasmbeamstats_free(ptr, 0);
    }
    /**
     * @param {boolean} is_elements
     * @param {number} count
     * @param {Int32Array | number[]} entity_ids
     * @param {boolean} has_property_ids
     * @param {Int32Array | number[]} property_ids
     */
    addBlock(is_elements, count, entity_ids, has_property_ids, property_ids) {
        const val3 = +is_elements;
        const val4 = +count;
        const val5 = +has_property_ids;
        let ptr0, len0, ptr1, len1;
        try {
            ptr0 = passArray32ToWasm0(entity_ids, wasm.__wbindgen_malloc);
            len0 = WASM_VECTOR_LEN;
            ptr1 = passArray32ToWasm0(property_ids, wasm.__wbindgen_malloc);
            len1 = WASM_VECTOR_LEN;
        } catch (e) {
            if (ptr1) { wasm.__wbindgen_free(ptr1, len1 * 4, 4); }
            if (ptr0) { wasm.__wbindgen_free(ptr0, len0 * 4, 4); }
            throw e;
        }
        wasm.wasmbeamstats_addBlock(this.__wbg_ptr, val3, val4, ptr0, len0, val5, ptr1, len1);
    }
    /**
     * @param {number} id
     * @param {number} area
     */
    addProperty(id, area) {
        wasm.wasmbeamstats_addProperty(this.__wbg_ptr, id, area);
    }
    /**
     * @returns {number}
     */
    blockCount() {
        const ret = wasm.wasmbeamstats_blockCount(this.__wbg_ptr);
        return ret;
    }
    /**
     * @returns {number}
     */
    cells() {
        const ret = wasm.wasmbeamstats_cells(this.__wbg_ptr);
        return ret;
    }
    /**
     * @returns {number}
     */
    elementsWithSection() {
        const ret = wasm.wasmbeamstats_elementsWithSection(this.__wbg_ptr);
        return ret;
    }
    finish() {
        wasm.wasmbeamstats_finish(this.__wbg_ptr);
    }
    /**
     * @param {string} meta_json
     * @param {Int32Array | number[]} field_ids
     * @param {Float64Array | number[]} field_values
     */
    constructor(meta_json, field_ids, field_values) {
        let ptr0, len0, ptr1, len1, ptr2, len2;
        try {
            ptr0 = passStringToWasm0(meta_json, wasm.__wbindgen_malloc, wasm.__wbindgen_realloc);
            len0 = WASM_VECTOR_LEN;
            ptr1 = passArray32ToWasm0(field_ids, wasm.__wbindgen_malloc);
            len1 = WASM_VECTOR_LEN;
            ptr2 = passArrayF64ToWasm0(field_values, wasm.__wbindgen_malloc);
            len2 = WASM_VECTOR_LEN;
        } catch (e) {
            if (ptr2) { wasm.__wbindgen_free(ptr2, len2 * 8, 8); }
            if (ptr1) { wasm.__wbindgen_free(ptr1, len1 * 4, 4); }
            if (ptr0) { wasm.__wbindgen_free(ptr0, len0 * 1, 1); }
            throw e;
        }
        const ret = wasm.wasmbeamstats_new(ptr0, len0, ptr1, len1, ptr2, len2);
        if (ret[2]) {
            throw takeFromExternrefTable0(ret[1]);
        }
        this.__wbg_ptr = ret[0];
        WasmBeamStatsFinalization.register(this, this.__wbg_ptr, this);
        return this;
    }
    /**
     * @returns {number}
     */
    radiusMax() {
        const ret = wasm.wasmbeamstats_radiusMax(this.__wbg_ptr);
        return ret;
    }
    /**
     * @returns {number}
     */
    radiusMin() {
        const ret = wasm.wasmbeamstats_radiusMin(this.__wbg_ptr);
        return ret;
    }
    /**
     * @returns {number}
     */
    withSection() {
        const ret = wasm.wasmbeamstats_withSection(this.__wbg_ptr);
        return ret;
    }
}
if (Symbol.dispose) WasmBeamStats.prototype[Symbol.dispose] = WasmBeamStats.prototype.free;
exports.WasmBeamStats = WasmBeamStats;

class WasmBoundaryFlux {
    __destroy_into_raw() {
        const ptr = this.__wbg_ptr;
        this.__wbg_ptr = 0;
        WasmBoundaryFluxFinalization.unregister(this);
        return ptr;
    }
    free() {
        const ptr = this.__destroy_into_raw();
        wasm.__wbg_wasmboundaryflux_free(ptr, 0);
    }
    /**
     * @param {number} vtk_type
     * @param {string} name
     * @param {number} count
     * @param {number} stride
     * @param {Int32Array | number[]} entity_ids
     * @param {Int32Array | number[]} connectivity
     */
    addBlock(vtk_type, name, count, stride, entity_ids, connectivity) {
        const val4 = +vtk_type;
        const val5 = +count;
        const val6 = +stride;
        let ptr0, len0, ptr1, len1, ptr2, len2;
        try {
            ptr0 = passStringToWasm0(name, wasm.__wbindgen_malloc, wasm.__wbindgen_realloc);
            len0 = WASM_VECTOR_LEN;
            ptr1 = passArray32ToWasm0(entity_ids, wasm.__wbindgen_malloc);
            len1 = WASM_VECTOR_LEN;
            ptr2 = passArray32ToWasm0(connectivity, wasm.__wbindgen_malloc);
            len2 = WASM_VECTOR_LEN;
        } catch (e) {
            if (ptr2) { wasm.__wbindgen_free(ptr2, len2 * 4, 4); }
            if (ptr1) { wasm.__wbindgen_free(ptr1, len1 * 4, 4); }
            if (ptr0) { wasm.__wbindgen_free(ptr0, len0 * 1, 1); }
            throw e;
        }
        wasm.wasmboundaryflux_addBlock(this.__wbg_ptr, val4, ptr0, len0, val5, val6, ptr1, len1, ptr2, len2);
    }
    /**
     * @returns {string}
     */
    errorMessage() {
        let deferred1_0;
        let deferred1_1;
        try {
            const ret = wasm.wasmboundaryflux_errorMessage(this.__wbg_ptr);
            deferred1_0 = ret[0];
            deferred1_1 = ret[1];
            return getStringFromWasm0(ret[0], ret[1]);
        } finally {
            wasm.__wbindgen_free(deferred1_0, deferred1_1, 1);
        }
    }
    /**
     * @returns {Int32Array}
     */
    fieldIds() {
        const ret = wasm.wasmboundaryflux_fieldIds(this.__wbg_ptr);
        return ret;
    }
    /**
     * @returns {Float64Array}
     */
    fieldValues() {
        const ret = wasm.wasmboundaryflux_fieldValues(this.__wbg_ptr);
        return ret;
    }
    finish() {
        wasm.wasmboundaryflux_finish(this.__wbg_ptr);
    }
    /**
     * @param {string} meta_json
     * @param {Int32Array | number[]} node_ids
     * @param {Float32Array | number[]} coords
     * @param {Int32Array | number[]} condition_ids
     * @param {Int32Array | number[]} load_ids
     * @param {Float64Array | number[]} load_values
     */
    constructor(meta_json, node_ids, coords, condition_ids, load_ids, load_values) {
        let ptr0, len0, ptr1, len1, ptr2, len2, ptr3, len3, ptr4, len4, ptr5, len5;
        try {
            ptr0 = passStringToWasm0(meta_json, wasm.__wbindgen_malloc, wasm.__wbindgen_realloc);
            len0 = WASM_VECTOR_LEN;
            ptr1 = passArray32ToWasm0(node_ids, wasm.__wbindgen_malloc);
            len1 = WASM_VECTOR_LEN;
            ptr2 = passArrayF32ToWasm0(coords, wasm.__wbindgen_malloc);
            len2 = WASM_VECTOR_LEN;
            ptr3 = passArray32ToWasm0(condition_ids, wasm.__wbindgen_malloc);
            len3 = WASM_VECTOR_LEN;
            ptr4 = passArray32ToWasm0(load_ids, wasm.__wbindgen_malloc);
            len4 = WASM_VECTOR_LEN;
            ptr5 = passArrayF64ToWasm0(load_values, wasm.__wbindgen_malloc);
            len5 = WASM_VECTOR_LEN;
        } catch (e) {
            if (ptr5) { wasm.__wbindgen_free(ptr5, len5 * 8, 8); }
            if (ptr4) { wasm.__wbindgen_free(ptr4, len4 * 4, 4); }
            if (ptr3) { wasm.__wbindgen_free(ptr3, len3 * 4, 4); }
            if (ptr2) { wasm.__wbindgen_free(ptr2, len2 * 4, 4); }
            if (ptr1) { wasm.__wbindgen_free(ptr1, len1 * 4, 4); }
            if (ptr0) { wasm.__wbindgen_free(ptr0, len0 * 1, 1); }
            throw e;
        }
        const ret = wasm.wasmboundaryflux_new(ptr0, len0, ptr1, len1, ptr2, len2, ptr3, len3, ptr4, len4, ptr5, len5);
        if (ret[2]) {
            throw takeFromExternrefTable0(ret[1]);
        }
        this.__wbg_ptr = ret[0];
        WasmBoundaryFluxFinalization.register(this, this.__wbg_ptr, this);
        return this;
    }
    /**
     * @returns {string}
     */
    resultJson() {
        let deferred1_0;
        let deferred1_1;
        try {
            const ret = wasm.wasmboundaryflux_resultJson(this.__wbg_ptr);
            deferred1_0 = ret[0];
            deferred1_1 = ret[1];
            return getStringFromWasm0(ret[0], ret[1]);
        } finally {
            wasm.__wbindgen_free(deferred1_0, deferred1_1, 1);
        }
    }
}
if (Symbol.dispose) WasmBoundaryFlux.prototype[Symbol.dispose] = WasmBoundaryFlux.prototype.free;
exports.WasmBoundaryFlux = WasmBoundaryFlux;

class WasmCellInversion {
    __destroy_into_raw() {
        const ptr = this.__wbg_ptr;
        this.__wbg_ptr = 0;
        WasmCellInversionFinalization.unregister(this);
        return ptr;
    }
    free() {
        const ptr = this.__destroy_into_raw();
        wasm.__wbg_wasmcellinversion_free(ptr, 0);
    }
    /**
     * @param {string} kind
     * @param {number} vtk_type
     * @param {number} count
     * @param {number} stride
     * @param {Int32Array | number[]} entity_ids
     * @param {Int32Array | number[]} connectivity
     */
    addBlock(kind, vtk_type, count, stride, entity_ids, connectivity) {
        const val4 = +vtk_type;
        const val5 = +count;
        const val6 = +stride;
        let ptr0, len0, ptr1, len1, ptr2, len2;
        try {
            ptr0 = passStringToWasm0(kind, wasm.__wbindgen_malloc, wasm.__wbindgen_realloc);
            len0 = WASM_VECTOR_LEN;
            ptr1 = passArray32ToWasm0(entity_ids, wasm.__wbindgen_malloc);
            len1 = WASM_VECTOR_LEN;
            ptr2 = passArray32ToWasm0(connectivity, wasm.__wbindgen_malloc);
            len2 = WASM_VECTOR_LEN;
        } catch (e) {
            if (ptr2) { wasm.__wbindgen_free(ptr2, len2 * 4, 4); }
            if (ptr1) { wasm.__wbindgen_free(ptr1, len1 * 4, 4); }
            if (ptr0) { wasm.__wbindgen_free(ptr0, len0 * 1, 1); }
            throw e;
        }
        wasm.wasmcellinversion_addBlock(this.__wbg_ptr, ptr0, len0, val4, val5, val6, ptr1, len1, ptr2, len2);
    }
    finish() {
        wasm.wasmcellinversion_finish(this.__wbg_ptr);
    }
    /**
     * @param {string} meta_json
     * @param {Int32Array | number[]} before_node_ids
     * @param {Float32Array | number[]} before_coords
     * @param {Float32Array | number[]} after_coords
     * @param {number} limit
     */
    constructor(meta_json, before_node_ids, before_coords, after_coords, limit) {
        const val5 = +limit;
        let ptr0, len0, ptr1, len1, ptr2, len2, ptr3, len3;
        try {
            ptr0 = passStringToWasm0(meta_json, wasm.__wbindgen_malloc, wasm.__wbindgen_realloc);
            len0 = WASM_VECTOR_LEN;
            ptr1 = passArray32ToWasm0(before_node_ids, wasm.__wbindgen_malloc);
            len1 = WASM_VECTOR_LEN;
            ptr2 = passArrayF32ToWasm0(before_coords, wasm.__wbindgen_malloc);
            len2 = WASM_VECTOR_LEN;
            ptr3 = passArrayF32ToWasm0(after_coords, wasm.__wbindgen_malloc);
            len3 = WASM_VECTOR_LEN;
        } catch (e) {
            if (ptr3) { wasm.__wbindgen_free(ptr3, len3 * 4, 4); }
            if (ptr2) { wasm.__wbindgen_free(ptr2, len2 * 4, 4); }
            if (ptr1) { wasm.__wbindgen_free(ptr1, len1 * 4, 4); }
            if (ptr0) { wasm.__wbindgen_free(ptr0, len0 * 1, 1); }
            throw e;
        }
        const ret = wasm.wasmcellinversion_new(ptr0, len0, ptr1, len1, ptr2, len2, ptr3, len3, val5);
        if (ret[2]) {
            throw takeFromExternrefTable0(ret[1]);
        }
        this.__wbg_ptr = ret[0];
        WasmCellInversionFinalization.register(this, this.__wbg_ptr, this);
        return this;
    }
    /**
     * @returns {string}
     */
    resultJson() {
        let deferred1_0;
        let deferred1_1;
        try {
            const ret = wasm.wasmcellinversion_resultJson(this.__wbg_ptr);
            deferred1_0 = ret[0];
            deferred1_1 = ret[1];
            return getStringFromWasm0(ret[0], ret[1]);
        } finally {
            wasm.__wbindgen_free(deferred1_0, deferred1_1, 1);
        }
    }
}
if (Symbol.dispose) WasmCellInversion.prototype[Symbol.dispose] = WasmCellInversion.prototype.free;
exports.WasmCellInversion = WasmCellInversion;

class WasmCollapseSlivers {
    __destroy_into_raw() {
        const ptr = this.__wbg_ptr;
        this.__wbg_ptr = 0;
        WasmCollapseSliversFinalization.unregister(this);
        return ptr;
    }
    free() {
        const ptr = this.__destroy_into_raw();
        wasm.__wbg_wasmcollapseslivers_free(ptr, 0);
    }
    /**
     * @param {string} kind
     * @param {string} name
     * @param {number} vtk_type
     * @param {number} count
     * @param {number} stride
     * @param {Int32Array | number[]} entity_ids
     * @param {Int32Array | number[]} connectivity
     * @param {boolean} has_property_ids
     * @param {Int32Array | number[]} property_ids
     */
    addBlock(kind, name, vtk_type, count, stride, entity_ids, connectivity, has_property_ids, property_ids) {
        const val6 = +vtk_type;
        const val7 = +count;
        const val8 = +stride;
        const val9 = +has_property_ids;
        let ptr0, len0, ptr1, len1, ptr2, len2, ptr3, len3, ptr4, len4;
        try {
            ptr0 = passStringToWasm0(kind, wasm.__wbindgen_malloc, wasm.__wbindgen_realloc);
            len0 = WASM_VECTOR_LEN;
            ptr1 = passStringToWasm0(name, wasm.__wbindgen_malloc, wasm.__wbindgen_realloc);
            len1 = WASM_VECTOR_LEN;
            ptr2 = passArray32ToWasm0(entity_ids, wasm.__wbindgen_malloc);
            len2 = WASM_VECTOR_LEN;
            ptr3 = passArray32ToWasm0(connectivity, wasm.__wbindgen_malloc);
            len3 = WASM_VECTOR_LEN;
            ptr4 = passArray32ToWasm0(property_ids, wasm.__wbindgen_malloc);
            len4 = WASM_VECTOR_LEN;
        } catch (e) {
            if (ptr4) { wasm.__wbindgen_free(ptr4, len4 * 4, 4); }
            if (ptr3) { wasm.__wbindgen_free(ptr3, len3 * 4, 4); }
            if (ptr2) { wasm.__wbindgen_free(ptr2, len2 * 4, 4); }
            if (ptr1) { wasm.__wbindgen_free(ptr1, len1 * 1, 1); }
            if (ptr0) { wasm.__wbindgen_free(ptr0, len0 * 1, 1); }
            throw e;
        }
        wasm.wasmcollapseslivers_addBlock(this.__wbg_ptr, ptr0, len0, ptr1, len1, val6, val7, val8, ptr2, len2, ptr3, len3, val9, ptr4, len4);
    }
    /**
     * @param {number} kind
     * @param {number} components
     * @param {Int32Array | number[]} ids
     * @param {Float64Array | number[]} values
     * @param {boolean} has_fixed
     * @param {Uint8Array | number[]} fixed
     */
    addField(kind, components, ids, values, has_fixed, fixed) {
        const val4 = +kind;
        const val5 = +components;
        const val6 = +has_fixed;
        let ptr0, len0, ptr1, len1, ptr2, len2;
        try {
            ptr0 = passArray32ToWasm0(ids, wasm.__wbindgen_malloc);
            len0 = WASM_VECTOR_LEN;
            ptr1 = passArrayF64ToWasm0(values, wasm.__wbindgen_malloc);
            len1 = WASM_VECTOR_LEN;
            ptr2 = passArray8ToWasm0(fixed, wasm.__wbindgen_malloc);
            len2 = WASM_VECTOR_LEN;
        } catch (e) {
            if (ptr2) { wasm.__wbindgen_free(ptr2, len2 * 1, 1); }
            if (ptr1) { wasm.__wbindgen_free(ptr1, len1 * 8, 8); }
            if (ptr0) { wasm.__wbindgen_free(ptr0, len0 * 4, 4); }
            throw e;
        }
        wasm.wasmcollapseslivers_addField(this.__wbg_ptr, val4, val5, ptr0, len0, ptr1, len1, val6, ptr2, len2);
    }
    /**
     * @param {Int32Array | number[]} node_ids
     * @param {Int32Array | number[]} constraint_ids
     */
    addPart(node_ids, constraint_ids) {
        let ptr0, len0, ptr1, len1;
        try {
            ptr0 = passArray32ToWasm0(node_ids, wasm.__wbindgen_malloc);
            len0 = WASM_VECTOR_LEN;
            ptr1 = passArray32ToWasm0(constraint_ids, wasm.__wbindgen_malloc);
            len1 = WASM_VECTOR_LEN;
        } catch (e) {
            if (ptr1) { wasm.__wbindgen_free(ptr1, len1 * 4, 4); }
            if (ptr0) { wasm.__wbindgen_free(ptr0, len0 * 4, 4); }
            throw e;
        }
        wasm.wasmcollapseslivers_addPart(this.__wbg_ptr, ptr0, len0, ptr1, len1);
    }
    /**
     * @param {number} index
     * @returns {Int32Array}
     */
    blockConnectivity(index) {
        const ret = wasm.wasmcollapseslivers_blockConnectivity(this.__wbg_ptr, index);
        return ret;
    }
    /**
     * @param {number} index
     * @returns {Int32Array}
     */
    blockEntityIds(index) {
        const ret = wasm.wasmcollapseslivers_blockEntityIds(this.__wbg_ptr, index);
        return ret;
    }
    /**
     * @param {number} index
     * @returns {Int32Array}
     */
    blockPropertyIds(index) {
        const ret = wasm.wasmcollapseslivers_blockPropertyIds(this.__wbg_ptr, index);
        return ret;
    }
    /**
     * @returns {Float64Array}
     */
    boundsMax() {
        const ret = wasm.wasmcollapseslivers_boundsMax(this.__wbg_ptr);
        return ret;
    }
    /**
     * @returns {Float64Array}
     */
    boundsMin() {
        const ret = wasm.wasmcollapseslivers_boundsMin(this.__wbg_ptr);
        return ret;
    }
    /**
     * @returns {string}
     */
    constraintsJson() {
        let deferred1_0;
        let deferred1_1;
        try {
            const ret = wasm.wasmcollapseslivers_constraintsJson(this.__wbg_ptr);
            deferred1_0 = ret[0];
            deferred1_1 = ret[1];
            return getStringFromWasm0(ret[0], ret[1]);
        } finally {
            wasm.__wbindgen_free(deferred1_0, deferred1_1, 1);
        }
    }
    /**
     * @returns {Float32Array}
     */
    coords() {
        const ret = wasm.wasmcollapseslivers_coords(this.__wbg_ptr);
        return ret;
    }
    /**
     * @param {number} index
     * @returns {Uint8Array}
     */
    fieldFixed(index) {
        const ret = wasm.wasmcollapseslivers_fieldFixed(this.__wbg_ptr, index);
        return ret;
    }
    /**
     * @param {number} index
     * @returns {Int32Array}
     */
    fieldIds(index) {
        const ret = wasm.wasmcollapseslivers_fieldIds(this.__wbg_ptr, index);
        return ret;
    }
    /**
     * @param {number} index
     * @returns {Float64Array}
     */
    fieldValues(index) {
        const ret = wasm.wasmcollapseslivers_fieldValues(this.__wbg_ptr, index);
        return ret;
    }
    finish() {
        wasm.wasmcollapseslivers_finish(this.__wbg_ptr);
    }
    /**
     * @param {string} meta_json
     * @param {Int32Array | number[]} node_ids
     * @param {Float32Array | number[]} coords
     */
    constructor(meta_json, node_ids, coords) {
        let ptr0, len0, ptr1, len1, ptr2, len2;
        try {
            ptr0 = passStringToWasm0(meta_json, wasm.__wbindgen_malloc, wasm.__wbindgen_realloc);
            len0 = WASM_VECTOR_LEN;
            ptr1 = passArray32ToWasm0(node_ids, wasm.__wbindgen_malloc);
            len1 = WASM_VECTOR_LEN;
            ptr2 = passArrayF32ToWasm0(coords, wasm.__wbindgen_malloc);
            len2 = WASM_VECTOR_LEN;
        } catch (e) {
            if (ptr2) { wasm.__wbindgen_free(ptr2, len2 * 4, 4); }
            if (ptr1) { wasm.__wbindgen_free(ptr1, len1 * 4, 4); }
            if (ptr0) { wasm.__wbindgen_free(ptr0, len0 * 1, 1); }
            throw e;
        }
        const ret = wasm.wasmcollapseslivers_new(ptr0, len0, ptr1, len1, ptr2, len2);
        if (ret[2]) {
            throw takeFromExternrefTable0(ret[1]);
        }
        this.__wbg_ptr = ret[0];
        WasmCollapseSliversFinalization.register(this, this.__wbg_ptr, this);
        return this;
    }
    /**
     * @returns {Int32Array}
     */
    nodeIds() {
        const ret = wasm.wasmcollapseslivers_nodeIds(this.__wbg_ptr);
        return ret;
    }
    /**
     * @param {number} index
     * @returns {Int32Array}
     */
    partConstraintIds(index) {
        const ret = wasm.wasmcollapseslivers_partConstraintIds(this.__wbg_ptr, index);
        return ret;
    }
    /**
     * @param {number} index
     * @returns {Int32Array}
     */
    partNodeIds(index) {
        const ret = wasm.wasmcollapseslivers_partNodeIds(this.__wbg_ptr, index);
        return ret;
    }
    /**
     * @returns {Int32Array}
     */
    repFrom() {
        const ret = wasm.wasmcollapseslivers_repFrom(this.__wbg_ptr);
        return ret;
    }
    /**
     * @returns {Int32Array}
     */
    repTo() {
        const ret = wasm.wasmcollapseslivers_repTo(this.__wbg_ptr);
        return ret;
    }
    /**
     * @returns {string}
     */
    resultJson() {
        let deferred1_0;
        let deferred1_1;
        try {
            const ret = wasm.wasmcollapseslivers_resultJson(this.__wbg_ptr);
            deferred1_0 = ret[0];
            deferred1_1 = ret[1];
            return getStringFromWasm0(ret[0], ret[1]);
        } finally {
            wasm.__wbindgen_free(deferred1_0, deferred1_1, 1);
        }
    }
    /**
     * @param {string} json
     */
    setConstraints(json) {
        const ptr0 = passStringToWasm0(json, wasm.__wbindgen_malloc, wasm.__wbindgen_realloc);
        const len0 = WASM_VECTOR_LEN;
        wasm.wasmcollapseslivers_setConstraints(this.__wbg_ptr, ptr0, len0);
    }
}
if (Symbol.dispose) WasmCollapseSlivers.prototype[Symbol.dispose] = WasmCollapseSlivers.prototype.free;
exports.WasmCollapseSlivers = WasmCollapseSlivers;

class WasmCompareField {
    __destroy_into_raw() {
        const ptr = this.__wbg_ptr;
        this.__wbg_ptr = 0;
        WasmCompareFieldFinalization.unregister(this);
        return ptr;
    }
    free() {
        const ptr = this.__destroy_into_raw();
        wasm.__wbg_wasmcomparefield_free(ptr, 0);
    }
    /**
     * @param {number} components
     * @param {number} atol
     * @param {number} rtol
     * @param {Int32Array | number[]} a_ids
     * @param {Float64Array | number[]} a_values
     * @param {Int32Array | number[]} b_ids
     * @param {Float64Array | number[]} b_values
     */
    constructor(components, atol, rtol, a_ids, a_values, b_ids, b_values) {
        const val5 = +components;
        const val6 = +atol;
        const val7 = +rtol;
        let ptr0, len0, ptr1, len1, ptr2, len2, ptr3, len3;
        try {
            ptr0 = passArray32ToWasm0(a_ids, wasm.__wbindgen_malloc);
            len0 = WASM_VECTOR_LEN;
            ptr1 = passArrayF64ToWasm0(a_values, wasm.__wbindgen_malloc);
            len1 = WASM_VECTOR_LEN;
            ptr2 = passArray32ToWasm0(b_ids, wasm.__wbindgen_malloc);
            len2 = WASM_VECTOR_LEN;
            ptr3 = passArrayF64ToWasm0(b_values, wasm.__wbindgen_malloc);
            len3 = WASM_VECTOR_LEN;
        } catch (e) {
            if (ptr3) { wasm.__wbindgen_free(ptr3, len3 * 8, 8); }
            if (ptr2) { wasm.__wbindgen_free(ptr2, len2 * 4, 4); }
            if (ptr1) { wasm.__wbindgen_free(ptr1, len1 * 8, 8); }
            if (ptr0) { wasm.__wbindgen_free(ptr0, len0 * 4, 4); }
            throw e;
        }
        const ret = wasm.wasmcomparefield_new(val5, val6, val7, ptr0, len0, ptr1, len1, ptr2, len2, ptr3, len3);
        this.__wbg_ptr = ret;
        WasmCompareFieldFinalization.register(this, this.__wbg_ptr, this);
        return this;
    }
    /**
     * @returns {string}
     */
    resultJson() {
        let deferred1_0;
        let deferred1_1;
        try {
            const ret = wasm.wasmcomparefield_resultJson(this.__wbg_ptr);
            deferred1_0 = ret[0];
            deferred1_1 = ret[1];
            return getStringFromWasm0(ret[0], ret[1]);
        } finally {
            wasm.__wbindgen_free(deferred1_0, deferred1_1, 1);
        }
    }
}
if (Symbol.dispose) WasmCompareField.prototype[Symbol.dispose] = WasmCompareField.prototype.free;
exports.WasmCompareField = WasmCompareField;

class WasmConditionField {
    __destroy_into_raw() {
        const ptr = this.__wbg_ptr;
        this.__wbg_ptr = 0;
        WasmConditionFieldFinalization.unregister(this);
        return ptr;
    }
    free() {
        const ptr = this.__destroy_into_raw();
        wasm.__wbg_wasmconditionfield_free(ptr, 0);
    }
    /**
     * @returns {Float64Array}
     */
    conditionedValues() {
        const ret = wasm.wasmconditionfield_conditionedValues(this.__wbg_ptr);
        return ret;
    }
    /**
     * @param {string} meta_json
     * @param {Float64Array | number[]} values
     */
    constructor(meta_json, values) {
        let ptr0, len0, ptr1, len1;
        try {
            ptr0 = passStringToWasm0(meta_json, wasm.__wbindgen_malloc, wasm.__wbindgen_realloc);
            len0 = WASM_VECTOR_LEN;
            ptr1 = passArrayF64ToWasm0(values, wasm.__wbindgen_malloc);
            len1 = WASM_VECTOR_LEN;
        } catch (e) {
            if (ptr1) { wasm.__wbindgen_free(ptr1, len1 * 8, 8); }
            if (ptr0) { wasm.__wbindgen_free(ptr0, len0 * 1, 1); }
            throw e;
        }
        const ret = wasm.wasmconditionfield_new(ptr0, len0, ptr1, len1);
        if (ret[2]) {
            throw takeFromExternrefTable0(ret[1]);
        }
        this.__wbg_ptr = ret[0];
        WasmConditionFieldFinalization.register(this, this.__wbg_ptr, this);
        return this;
    }
    /**
     * @returns {string}
     */
    reportJson() {
        let deferred1_0;
        let deferred1_1;
        try {
            const ret = wasm.wasmconditionfield_reportJson(this.__wbg_ptr);
            deferred1_0 = ret[0];
            deferred1_1 = ret[1];
            return getStringFromWasm0(ret[0], ret[1]);
        } finally {
            wasm.__wbindgen_free(deferred1_0, deferred1_1, 1);
        }
    }
    /**
     * @returns {Float64Array}
     */
    statsValues() {
        const ret = wasm.wasmconditionfield_statsValues(this.__wbg_ptr);
        return ret;
    }
}
if (Symbol.dispose) WasmConditionField.prototype[Symbol.dispose] = WasmConditionField.prototype.free;
exports.WasmConditionField = WasmConditionField;

class WasmConnectedComponents {
    __destroy_into_raw() {
        const ptr = this.__wbg_ptr;
        this.__wbg_ptr = 0;
        WasmConnectedComponentsFinalization.unregister(this);
        return ptr;
    }
    free() {
        const ptr = this.__destroy_into_raw();
        wasm.__wbg_wasmconnectedcomponents_free(ptr, 0);
    }
    /**
     * @param {number} count
     * @param {number} stride
     * @param {Int32Array | number[]} entity_ids
     * @param {Int32Array | number[]} connectivity
     */
    addBlock(count, stride, entity_ids, connectivity) {
        const val3 = +count;
        const val4 = +stride;
        let ptr0, len0, ptr1, len1;
        try {
            ptr0 = passArray32ToWasm0(entity_ids, wasm.__wbindgen_malloc);
            len0 = WASM_VECTOR_LEN;
            ptr1 = passArray32ToWasm0(connectivity, wasm.__wbindgen_malloc);
            len1 = WASM_VECTOR_LEN;
        } catch (e) {
            if (ptr1) { wasm.__wbindgen_free(ptr1, len1 * 4, 4); }
            if (ptr0) { wasm.__wbindgen_free(ptr0, len0 * 4, 4); }
            throw e;
        }
        wasm.wasmconnectedcomponents_addBlock(this.__wbg_ptr, val3, val4, ptr0, len0, ptr1, len1);
    }
    /**
     * @returns {string}
     */
    componentsJson() {
        let deferred1_0;
        let deferred1_1;
        try {
            const ret = wasm.wasmconnectedcomponents_componentsJson(this.__wbg_ptr);
            deferred1_0 = ret[0];
            deferred1_1 = ret[1];
            return getStringFromWasm0(ret[0], ret[1]);
        } finally {
            wasm.__wbindgen_free(deferred1_0, deferred1_1, 1);
        }
    }
    /**
     * @returns {Int32Array}
     */
    elementIds() {
        const ret = wasm.wasmconnectedcomponents_elementIds(this.__wbg_ptr);
        return ret;
    }
    /**
     * @param {number} fragment_fraction
     */
    finish(fragment_fraction) {
        wasm.wasmconnectedcomponents_finish(this.__wbg_ptr, fragment_fraction);
    }
    /**
     * @returns {number}
     */
    looseNodes() {
        const ret = wasm.wasmconnectedcomponents_looseNodes(this.__wbg_ptr);
        return ret >>> 0;
    }
    /**
     * @param {Int32Array | number[]} node_ids
     */
    constructor(node_ids) {
        const ptr0 = passArray32ToWasm0(node_ids, wasm.__wbindgen_malloc);
        const len0 = WASM_VECTOR_LEN;
        const ret = wasm.wasmconnectedcomponents_new(ptr0, len0);
        this.__wbg_ptr = ret;
        WasmConnectedComponentsFinalization.register(this, this.__wbg_ptr, this);
        return this;
    }
}
if (Symbol.dispose) WasmConnectedComponents.prototype[Symbol.dispose] = WasmConnectedComponents.prototype.free;
exports.WasmConnectedComponents = WasmConnectedComponents;

class WasmCropMesh {
    __destroy_into_raw() {
        const ptr = this.__wbg_ptr;
        this.__wbg_ptr = 0;
        WasmCropMeshFinalization.unregister(this);
        return ptr;
    }
    free() {
        const ptr = this.__destroy_into_raw();
        wasm.__wbg_wasmcropmesh_free(ptr, 0);
    }
    /**
     * @param {string} kind
     * @param {string} _name
     * @param {number} _vtk_type
     * @param {number} count
     * @param {number} stride
     * @param {Int32Array | number[]} entity_ids
     * @param {Int32Array | number[]} connectivity
     * @param {boolean} has_property_ids
     * @param {Int32Array | number[]} property_ids
     */
    addBlock(kind, _name, _vtk_type, count, stride, entity_ids, connectivity, has_property_ids, property_ids) {
        const val6 = +_vtk_type;
        const val7 = +count;
        const val8 = +stride;
        const val9 = +has_property_ids;
        let ptr0, len0, ptr1, len1, ptr2, len2, ptr3, len3, ptr4, len4;
        try {
            ptr0 = passStringToWasm0(kind, wasm.__wbindgen_malloc, wasm.__wbindgen_realloc);
            len0 = WASM_VECTOR_LEN;
            ptr1 = passStringToWasm0(_name, wasm.__wbindgen_malloc, wasm.__wbindgen_realloc);
            len1 = WASM_VECTOR_LEN;
            ptr2 = passArray32ToWasm0(entity_ids, wasm.__wbindgen_malloc);
            len2 = WASM_VECTOR_LEN;
            ptr3 = passArray32ToWasm0(connectivity, wasm.__wbindgen_malloc);
            len3 = WASM_VECTOR_LEN;
            ptr4 = passArray32ToWasm0(property_ids, wasm.__wbindgen_malloc);
            len4 = WASM_VECTOR_LEN;
        } catch (e) {
            if (ptr4) { wasm.__wbindgen_free(ptr4, len4 * 4, 4); }
            if (ptr3) { wasm.__wbindgen_free(ptr3, len3 * 4, 4); }
            if (ptr2) { wasm.__wbindgen_free(ptr2, len2 * 4, 4); }
            if (ptr1) { wasm.__wbindgen_free(ptr1, len1 * 1, 1); }
            if (ptr0) { wasm.__wbindgen_free(ptr0, len0 * 1, 1); }
            throw e;
        }
        wasm.wasmcropmesh_addBlock(this.__wbg_ptr, ptr0, len0, ptr1, len1, val6, val7, val8, ptr2, len2, ptr3, len3, val9, ptr4, len4);
    }
    /**
     * @param {number} kind
     * @param {number} components
     * @param {Int32Array | number[]} ids
     * @param {Float64Array | number[]} values
     * @param {boolean} has_fixed
     * @param {Uint8Array | number[]} fixed
     */
    addField(kind, components, ids, values, has_fixed, fixed) {
        const val4 = +kind;
        const val5 = +components;
        const val6 = +has_fixed;
        let ptr0, len0, ptr1, len1, ptr2, len2;
        try {
            ptr0 = passArray32ToWasm0(ids, wasm.__wbindgen_malloc);
            len0 = WASM_VECTOR_LEN;
            ptr1 = passArrayF64ToWasm0(values, wasm.__wbindgen_malloc);
            len1 = WASM_VECTOR_LEN;
            ptr2 = passArray8ToWasm0(fixed, wasm.__wbindgen_malloc);
            len2 = WASM_VECTOR_LEN;
        } catch (e) {
            if (ptr2) { wasm.__wbindgen_free(ptr2, len2 * 1, 1); }
            if (ptr1) { wasm.__wbindgen_free(ptr1, len1 * 8, 8); }
            if (ptr0) { wasm.__wbindgen_free(ptr0, len0 * 4, 4); }
            throw e;
        }
        wasm.wasmcropmesh_addField(this.__wbg_ptr, val4, val5, ptr0, len0, ptr1, len1, val6, ptr2, len2);
    }
    /**
     * @param {Int32Array | number[]} node_ids
     * @param {Int32Array | number[]} element_ids
     * @param {Int32Array | number[]} condition_ids
     * @param {Int32Array | number[]} geometry_ids
     * @param {Int32Array | number[]} constraint_ids
     */
    addPart(node_ids, element_ids, condition_ids, geometry_ids, constraint_ids) {
        let ptr0, len0, ptr1, len1, ptr2, len2, ptr3, len3, ptr4, len4;
        try {
            ptr0 = passArray32ToWasm0(node_ids, wasm.__wbindgen_malloc);
            len0 = WASM_VECTOR_LEN;
            ptr1 = passArray32ToWasm0(element_ids, wasm.__wbindgen_malloc);
            len1 = WASM_VECTOR_LEN;
            ptr2 = passArray32ToWasm0(condition_ids, wasm.__wbindgen_malloc);
            len2 = WASM_VECTOR_LEN;
            ptr3 = passArray32ToWasm0(geometry_ids, wasm.__wbindgen_malloc);
            len3 = WASM_VECTOR_LEN;
            ptr4 = passArray32ToWasm0(constraint_ids, wasm.__wbindgen_malloc);
            len4 = WASM_VECTOR_LEN;
        } catch (e) {
            if (ptr4) { wasm.__wbindgen_free(ptr4, len4 * 4, 4); }
            if (ptr3) { wasm.__wbindgen_free(ptr3, len3 * 4, 4); }
            if (ptr2) { wasm.__wbindgen_free(ptr2, len2 * 4, 4); }
            if (ptr1) { wasm.__wbindgen_free(ptr1, len1 * 4, 4); }
            if (ptr0) { wasm.__wbindgen_free(ptr0, len0 * 4, 4); }
            throw e;
        }
        wasm.wasmcropmesh_addPart(this.__wbg_ptr, ptr0, len0, ptr1, len1, ptr2, len2, ptr3, len3, ptr4, len4);
    }
    /**
     * @param {number} index
     * @returns {Int32Array}
     */
    blockConnectivity(index) {
        const ret = wasm.wasmcropmesh_blockConnectivity(this.__wbg_ptr, index);
        return ret;
    }
    /**
     * @param {number} index
     * @returns {Int32Array}
     */
    blockEntityIds(index) {
        const ret = wasm.wasmcropmesh_blockEntityIds(this.__wbg_ptr, index);
        return ret;
    }
    /**
     * @param {number} index
     * @returns {Int32Array}
     */
    blockPropertyIds(index) {
        const ret = wasm.wasmcropmesh_blockPropertyIds(this.__wbg_ptr, index);
        return ret;
    }
    /**
     * @returns {string}
     */
    constraintsJson() {
        let deferred1_0;
        let deferred1_1;
        try {
            const ret = wasm.wasmcropmesh_constraintsJson(this.__wbg_ptr);
            deferred1_0 = ret[0];
            deferred1_1 = ret[1];
            return getStringFromWasm0(ret[0], ret[1]);
        } finally {
            wasm.__wbindgen_free(deferred1_0, deferred1_1, 1);
        }
    }
    /**
     * @returns {Float32Array}
     */
    coords() {
        const ret = wasm.wasmcropmesh_coords(this.__wbg_ptr);
        return ret;
    }
    /**
     * @param {number} index
     * @returns {Uint8Array}
     */
    fieldFixed(index) {
        const ret = wasm.wasmcropmesh_fieldFixed(this.__wbg_ptr, index);
        return ret;
    }
    /**
     * @param {number} index
     * @returns {Int32Array}
     */
    fieldIds(index) {
        const ret = wasm.wasmcropmesh_fieldIds(this.__wbg_ptr, index);
        return ret;
    }
    /**
     * @param {number} index
     * @returns {Float64Array}
     */
    fieldValues(index) {
        const ret = wasm.wasmcropmesh_fieldValues(this.__wbg_ptr, index);
        return ret;
    }
    finish() {
        wasm.wasmcropmesh_finish(this.__wbg_ptr);
    }
    /**
     * @param {string} meta_json
     * @param {Int32Array | number[]} node_ids
     * @param {Float32Array | number[]} coords
     */
    constructor(meta_json, node_ids, coords) {
        let ptr0, len0, ptr1, len1, ptr2, len2;
        try {
            ptr0 = passStringToWasm0(meta_json, wasm.__wbindgen_malloc, wasm.__wbindgen_realloc);
            len0 = WASM_VECTOR_LEN;
            ptr1 = passArray32ToWasm0(node_ids, wasm.__wbindgen_malloc);
            len1 = WASM_VECTOR_LEN;
            ptr2 = passArrayF32ToWasm0(coords, wasm.__wbindgen_malloc);
            len2 = WASM_VECTOR_LEN;
        } catch (e) {
            if (ptr2) { wasm.__wbindgen_free(ptr2, len2 * 4, 4); }
            if (ptr1) { wasm.__wbindgen_free(ptr1, len1 * 4, 4); }
            if (ptr0) { wasm.__wbindgen_free(ptr0, len0 * 1, 1); }
            throw e;
        }
        const ret = wasm.wasmcropmesh_new(ptr0, len0, ptr1, len1, ptr2, len2);
        if (ret[2]) {
            throw takeFromExternrefTable0(ret[1]);
        }
        this.__wbg_ptr = ret[0];
        WasmCropMeshFinalization.register(this, this.__wbg_ptr, this);
        return this;
    }
    /**
     * @returns {Int32Array}
     */
    nodeIds() {
        const ret = wasm.wasmcropmesh_nodeIds(this.__wbg_ptr);
        return ret;
    }
    /**
     * @param {number} index
     * @returns {Int32Array}
     */
    partConditionIds(index) {
        const ret = wasm.wasmcropmesh_partConditionIds(this.__wbg_ptr, index);
        return ret;
    }
    /**
     * @param {number} index
     * @returns {Int32Array}
     */
    partConstraintIds(index) {
        const ret = wasm.wasmcropmesh_partConstraintIds(this.__wbg_ptr, index);
        return ret;
    }
    /**
     * @param {number} index
     * @returns {Int32Array}
     */
    partElementIds(index) {
        const ret = wasm.wasmcropmesh_partElementIds(this.__wbg_ptr, index);
        return ret;
    }
    /**
     * @param {number} index
     * @returns {Int32Array}
     */
    partGeometryIds(index) {
        const ret = wasm.wasmcropmesh_partGeometryIds(this.__wbg_ptr, index);
        return ret;
    }
    /**
     * @param {number} index
     * @returns {Int32Array}
     */
    partNodeIds(index) {
        const ret = wasm.wasmcropmesh_partNodeIds(this.__wbg_ptr, index);
        return ret;
    }
    /**
     * @returns {string}
     */
    resultJson() {
        let deferred1_0;
        let deferred1_1;
        try {
            const ret = wasm.wasmcropmesh_resultJson(this.__wbg_ptr);
            deferred1_0 = ret[0];
            deferred1_1 = ret[1];
            return getStringFromWasm0(ret[0], ret[1]);
        } finally {
            wasm.__wbindgen_free(deferred1_0, deferred1_1, 1);
        }
    }
    /**
     * @param {string} json
     */
    setConstraints(json) {
        const ptr0 = passStringToWasm0(json, wasm.__wbindgen_malloc, wasm.__wbindgen_realloc);
        const len0 = WASM_VECTOR_LEN;
        wasm.wasmcropmesh_setConstraints(this.__wbg_ptr, ptr0, len0);
    }
}
if (Symbol.dispose) WasmCropMesh.prototype[Symbol.dispose] = WasmCropMesh.prototype.free;
exports.WasmCropMesh = WasmCropMesh;

class WasmDefaultBeamRadius {
    __destroy_into_raw() {
        const ptr = this.__wbg_ptr;
        this.__wbg_ptr = 0;
        WasmDefaultBeamRadiusFinalization.unregister(this);
        return ptr;
    }
    free() {
        const ptr = this.__destroy_into_raw();
        wasm.__wbg_wasmdefaultbeamradius_free(ptr, 0);
    }
    /**
     * @param {number} count
     * @param {number} stride
     * @param {Int32Array | number[]} connectivity
     */
    addBlock(count, stride, connectivity) {
        const val2 = +count;
        const val3 = +stride;
        const ptr0 = passArray32ToWasm0(connectivity, wasm.__wbindgen_malloc);
        const len0 = WASM_VECTOR_LEN;
        wasm.wasmdefaultbeamradius_addBlock(this.__wbg_ptr, val2, val3, ptr0, len0);
    }
    finish() {
        wasm.wasmdefaultbeamradius_finish(this.__wbg_ptr);
    }
    /**
     * @param {number} node_count
     * @param {Int32Array | number[]} node_ids
     * @param {Float32Array | number[]} coords
     * @param {number} min_x
     * @param {number} min_y
     * @param {number} min_z
     * @param {number} max_x
     * @param {number} max_y
     * @param {number} max_z
     */
    constructor(node_count, node_ids, coords, min_x, min_y, min_z, max_x, max_y, max_z) {
        const val3 = +node_count;
        const val4 = +min_x;
        const val5 = +min_y;
        const val6 = +min_z;
        const val7 = +max_x;
        const val8 = +max_y;
        const val9 = +max_z;
        let ptr0, len0, ptr1, len1;
        try {
            ptr0 = passArray32ToWasm0(node_ids, wasm.__wbindgen_malloc);
            len0 = WASM_VECTOR_LEN;
            ptr1 = passArrayF32ToWasm0(coords, wasm.__wbindgen_malloc);
            len1 = WASM_VECTOR_LEN;
        } catch (e) {
            if (ptr1) { wasm.__wbindgen_free(ptr1, len1 * 4, 4); }
            if (ptr0) { wasm.__wbindgen_free(ptr0, len0 * 4, 4); }
            throw e;
        }
        const ret = wasm.wasmdefaultbeamradius_new(val3, ptr0, len0, ptr1, len1, val4, val5, val6, val7, val8, val9);
        this.__wbg_ptr = ret;
        WasmDefaultBeamRadiusFinalization.register(this, this.__wbg_ptr, this);
        return this;
    }
    /**
     * @returns {number}
     */
    result() {
        const ret = wasm.wasmdefaultbeamradius_result(this.__wbg_ptr);
        return ret;
    }
}
if (Symbol.dispose) WasmDefaultBeamRadius.prototype[Symbol.dispose] = WasmDefaultBeamRadius.prototype.free;
exports.WasmDefaultBeamRadius = WasmDefaultBeamRadius;

class WasmDefaultSphereRadius {
    __destroy_into_raw() {
        const ptr = this.__wbg_ptr;
        this.__wbg_ptr = 0;
        WasmDefaultSphereRadiusFinalization.unregister(this);
        return ptr;
    }
    free() {
        const ptr = this.__destroy_into_raw();
        wasm.__wbg_wasmdefaultsphereradius_free(ptr, 0);
    }
    /**
     * @param {number} count
     * @param {Int32Array | number[]} connectivity
     */
    addBlock(count, connectivity) {
        const val2 = +count;
        const ptr0 = passArray32ToWasm0(connectivity, wasm.__wbindgen_malloc);
        const len0 = WASM_VECTOR_LEN;
        wasm.wasmdefaultsphereradius_addBlock(this.__wbg_ptr, val2, ptr0, len0);
    }
    finish() {
        wasm.wasmdefaultsphereradius_finish(this.__wbg_ptr);
    }
    /**
     * @param {number} node_count
     * @param {Int32Array | number[]} node_ids
     * @param {Float32Array | number[]} coords
     * @param {number} min_x
     * @param {number} min_y
     * @param {number} min_z
     * @param {number} max_x
     * @param {number} max_y
     * @param {number} max_z
     */
    constructor(node_count, node_ids, coords, min_x, min_y, min_z, max_x, max_y, max_z) {
        const val3 = +node_count;
        const val4 = +min_x;
        const val5 = +min_y;
        const val6 = +min_z;
        const val7 = +max_x;
        const val8 = +max_y;
        const val9 = +max_z;
        let ptr0, len0, ptr1, len1;
        try {
            ptr0 = passArray32ToWasm0(node_ids, wasm.__wbindgen_malloc);
            len0 = WASM_VECTOR_LEN;
            ptr1 = passArrayF32ToWasm0(coords, wasm.__wbindgen_malloc);
            len1 = WASM_VECTOR_LEN;
        } catch (e) {
            if (ptr1) { wasm.__wbindgen_free(ptr1, len1 * 4, 4); }
            if (ptr0) { wasm.__wbindgen_free(ptr0, len0 * 4, 4); }
            throw e;
        }
        const ret = wasm.wasmdefaultsphereradius_new(val3, ptr0, len0, ptr1, len1, val4, val5, val6, val7, val8, val9);
        this.__wbg_ptr = ret;
        WasmDefaultSphereRadiusFinalization.register(this, this.__wbg_ptr, this);
        return this;
    }
    /**
     * @returns {number}
     */
    result() {
        const ret = wasm.wasmdefaultsphereradius_result(this.__wbg_ptr);
        return ret;
    }
}
if (Symbol.dispose) WasmDefaultSphereRadius.prototype[Symbol.dispose] = WasmDefaultSphereRadius.prototype.free;
exports.WasmDefaultSphereRadius = WasmDefaultSphereRadius;

class WasmDeformOutline {
    __destroy_into_raw() {
        const ptr = this.__wbg_ptr;
        this.__wbg_ptr = 0;
        WasmDeformOutlineFinalization.unregister(this);
        return ptr;
    }
    free() {
        const ptr = this.__destroy_into_raw();
        wasm.__wbg_wasmdeformoutline_free(ptr, 0);
    }
    /**
     * @returns {Uint32Array}
     */
    lines() {
        const ret = wasm.wasmdeformoutline_lines(this.__wbg_ptr);
        return ret;
    }
    /**
     * @param {Int32Array | number[]} cell_types
     * @param {Uint32Array | number[]} cell_offsets
     * @param {Int32Array | number[]} cell_nodes
     * @param {Float32Array | number[]} coords
     * @param {number} cos_feature
     * @param {number} max_segments
     */
    constructor(cell_types, cell_offsets, cell_nodes, coords, cos_feature, max_segments) {
        const val5 = +cos_feature;
        const val6 = +max_segments;
        let ptr0, len0, ptr1, len1, ptr2, len2, ptr3, len3;
        try {
            ptr0 = passArray32ToWasm0(cell_types, wasm.__wbindgen_malloc);
            len0 = WASM_VECTOR_LEN;
            ptr1 = passArray32ToWasm0(cell_offsets, wasm.__wbindgen_malloc);
            len1 = WASM_VECTOR_LEN;
            ptr2 = passArray32ToWasm0(cell_nodes, wasm.__wbindgen_malloc);
            len2 = WASM_VECTOR_LEN;
            ptr3 = passArrayF32ToWasm0(coords, wasm.__wbindgen_malloc);
            len3 = WASM_VECTOR_LEN;
        } catch (e) {
            if (ptr3) { wasm.__wbindgen_free(ptr3, len3 * 4, 4); }
            if (ptr2) { wasm.__wbindgen_free(ptr2, len2 * 4, 4); }
            if (ptr1) { wasm.__wbindgen_free(ptr1, len1 * 4, 4); }
            if (ptr0) { wasm.__wbindgen_free(ptr0, len0 * 4, 4); }
            throw e;
        }
        const ret = wasm.wasmdeformoutline_new(ptr0, len0, ptr1, len1, ptr2, len2, ptr3, len3, val5, val6);
        this.__wbg_ptr = ret;
        WasmDeformOutlineFinalization.register(this, this.__wbg_ptr, this);
        return this;
    }
    /**
     * @returns {number}
     */
    segments() {
        const ret = wasm.wasmdeformoutline_segments(this.__wbg_ptr);
        return ret;
    }
    /**
     * @returns {number}
     */
    skippedCells() {
        const ret = wasm.wasmdeformoutline_skippedCells(this.__wbg_ptr);
        return ret;
    }
    /**
     * @returns {boolean}
     */
    truncated() {
        const ret = wasm.wasmdeformoutline_truncated(this.__wbg_ptr);
        return ret !== 0;
    }
}
if (Symbol.dispose) WasmDeformOutline.prototype[Symbol.dispose] = WasmDeformOutline.prototype.free;
exports.WasmDeformOutline = WasmDeformOutline;

class WasmDeleteSubModelPart {
    __destroy_into_raw() {
        const ptr = this.__wbg_ptr;
        this.__wbg_ptr = 0;
        WasmDeleteSubModelPartFinalization.unregister(this);
        return ptr;
    }
    free() {
        const ptr = this.__destroy_into_raw();
        wasm.__wbg_wasmdeletesubmodelpart_free(ptr, 0);
    }
    /**
     * @param {string} kind
     * @param {number} count
     * @param {number} stride
     * @param {Int32Array | number[]} entity_ids
     * @param {Int32Array | number[]} connectivity
     * @param {boolean} has_property_ids
     * @param {Int32Array | number[]} property_ids
     */
    addBlock(kind, count, stride, entity_ids, connectivity, has_property_ids, property_ids) {
        const val5 = +count;
        const val6 = +stride;
        const val7 = +has_property_ids;
        let ptr0, len0, ptr1, len1, ptr2, len2, ptr3, len3;
        try {
            ptr0 = passStringToWasm0(kind, wasm.__wbindgen_malloc, wasm.__wbindgen_realloc);
            len0 = WASM_VECTOR_LEN;
            ptr1 = passArray32ToWasm0(entity_ids, wasm.__wbindgen_malloc);
            len1 = WASM_VECTOR_LEN;
            ptr2 = passArray32ToWasm0(connectivity, wasm.__wbindgen_malloc);
            len2 = WASM_VECTOR_LEN;
            ptr3 = passArray32ToWasm0(property_ids, wasm.__wbindgen_malloc);
            len3 = WASM_VECTOR_LEN;
        } catch (e) {
            if (ptr3) { wasm.__wbindgen_free(ptr3, len3 * 4, 4); }
            if (ptr2) { wasm.__wbindgen_free(ptr2, len2 * 4, 4); }
            if (ptr1) { wasm.__wbindgen_free(ptr1, len1 * 4, 4); }
            if (ptr0) { wasm.__wbindgen_free(ptr0, len0 * 1, 1); }
            throw e;
        }
        wasm.wasmdeletesubmodelpart_addBlock(this.__wbg_ptr, ptr0, len0, val5, val6, ptr1, len1, ptr2, len2, val7, ptr3, len3);
    }
    /**
     * @param {number} kind
     * @param {number} components
     * @param {Int32Array | number[]} ids
     * @param {Float64Array | number[]} values
     * @param {boolean} has_fixed
     * @param {Uint8Array | number[]} fixed
     */
    addField(kind, components, ids, values, has_fixed, fixed) {
        const val4 = +kind;
        const val5 = +components;
        const val6 = +has_fixed;
        let ptr0, len0, ptr1, len1, ptr2, len2;
        try {
            ptr0 = passArray32ToWasm0(ids, wasm.__wbindgen_malloc);
            len0 = WASM_VECTOR_LEN;
            ptr1 = passArrayF64ToWasm0(values, wasm.__wbindgen_malloc);
            len1 = WASM_VECTOR_LEN;
            ptr2 = passArray8ToWasm0(fixed, wasm.__wbindgen_malloc);
            len2 = WASM_VECTOR_LEN;
        } catch (e) {
            if (ptr2) { wasm.__wbindgen_free(ptr2, len2 * 1, 1); }
            if (ptr1) { wasm.__wbindgen_free(ptr1, len1 * 8, 8); }
            if (ptr0) { wasm.__wbindgen_free(ptr0, len0 * 4, 4); }
            throw e;
        }
        wasm.wasmdeletesubmodelpart_addField(this.__wbg_ptr, val4, val5, ptr0, len0, ptr1, len1, val6, ptr2, len2);
    }
    /**
     * @param {Int32Array | number[]} node_ids
     * @param {Int32Array | number[]} element_ids
     * @param {Int32Array | number[]} condition_ids
     * @param {Int32Array | number[]} geometry_ids
     * @param {Int32Array | number[]} constraint_ids
     * @param {boolean} deleted
     */
    addPart(node_ids, element_ids, condition_ids, geometry_ids, constraint_ids, deleted) {
        const val6 = +deleted;
        let ptr0, len0, ptr1, len1, ptr2, len2, ptr3, len3, ptr4, len4;
        try {
            ptr0 = passArray32ToWasm0(node_ids, wasm.__wbindgen_malloc);
            len0 = WASM_VECTOR_LEN;
            ptr1 = passArray32ToWasm0(element_ids, wasm.__wbindgen_malloc);
            len1 = WASM_VECTOR_LEN;
            ptr2 = passArray32ToWasm0(condition_ids, wasm.__wbindgen_malloc);
            len2 = WASM_VECTOR_LEN;
            ptr3 = passArray32ToWasm0(geometry_ids, wasm.__wbindgen_malloc);
            len3 = WASM_VECTOR_LEN;
            ptr4 = passArray32ToWasm0(constraint_ids, wasm.__wbindgen_malloc);
            len4 = WASM_VECTOR_LEN;
        } catch (e) {
            if (ptr4) { wasm.__wbindgen_free(ptr4, len4 * 4, 4); }
            if (ptr3) { wasm.__wbindgen_free(ptr3, len3 * 4, 4); }
            if (ptr2) { wasm.__wbindgen_free(ptr2, len2 * 4, 4); }
            if (ptr1) { wasm.__wbindgen_free(ptr1, len1 * 4, 4); }
            if (ptr0) { wasm.__wbindgen_free(ptr0, len0 * 4, 4); }
            throw e;
        }
        wasm.wasmdeletesubmodelpart_addPart(this.__wbg_ptr, ptr0, len0, ptr1, len1, ptr2, len2, ptr3, len3, ptr4, len4, val6);
    }
    /**
     * @param {number} index
     * @returns {Int32Array}
     */
    blockConnectivity(index) {
        const ret = wasm.wasmdeletesubmodelpart_blockConnectivity(this.__wbg_ptr, index);
        return ret;
    }
    /**
     * @param {number} index
     * @returns {Int32Array}
     */
    blockEntityIds(index) {
        const ret = wasm.wasmdeletesubmodelpart_blockEntityIds(this.__wbg_ptr, index);
        return ret;
    }
    /**
     * @param {number} index
     * @returns {Int32Array}
     */
    blockPropertyIds(index) {
        const ret = wasm.wasmdeletesubmodelpart_blockPropertyIds(this.__wbg_ptr, index);
        return ret;
    }
    /**
     * @returns {string}
     */
    constraintsJson() {
        let deferred1_0;
        let deferred1_1;
        try {
            const ret = wasm.wasmdeletesubmodelpart_constraintsJson(this.__wbg_ptr);
            deferred1_0 = ret[0];
            deferred1_1 = ret[1];
            return getStringFromWasm0(ret[0], ret[1]);
        } finally {
            wasm.__wbindgen_free(deferred1_0, deferred1_1, 1);
        }
    }
    /**
     * @returns {Float32Array}
     */
    coords() {
        const ret = wasm.wasmdeletesubmodelpart_coords(this.__wbg_ptr);
        return ret;
    }
    /**
     * @param {number} index
     * @returns {Uint8Array}
     */
    fieldFixed(index) {
        const ret = wasm.wasmdeletesubmodelpart_fieldFixed(this.__wbg_ptr, index);
        return ret;
    }
    /**
     * @param {number} index
     * @returns {Int32Array}
     */
    fieldIds(index) {
        const ret = wasm.wasmdeletesubmodelpart_fieldIds(this.__wbg_ptr, index);
        return ret;
    }
    /**
     * @param {number} index
     * @returns {Float64Array}
     */
    fieldValues(index) {
        const ret = wasm.wasmdeletesubmodelpart_fieldValues(this.__wbg_ptr, index);
        return ret;
    }
    finish() {
        wasm.wasmdeletesubmodelpart_finish(this.__wbg_ptr);
    }
    /**
     * @param {string} meta_json
     * @param {Int32Array | number[]} node_ids
     * @param {Float32Array | number[]} coords
     */
    constructor(meta_json, node_ids, coords) {
        let ptr0, len0, ptr1, len1, ptr2, len2;
        try {
            ptr0 = passStringToWasm0(meta_json, wasm.__wbindgen_malloc, wasm.__wbindgen_realloc);
            len0 = WASM_VECTOR_LEN;
            ptr1 = passArray32ToWasm0(node_ids, wasm.__wbindgen_malloc);
            len1 = WASM_VECTOR_LEN;
            ptr2 = passArrayF32ToWasm0(coords, wasm.__wbindgen_malloc);
            len2 = WASM_VECTOR_LEN;
        } catch (e) {
            if (ptr2) { wasm.__wbindgen_free(ptr2, len2 * 4, 4); }
            if (ptr1) { wasm.__wbindgen_free(ptr1, len1 * 4, 4); }
            if (ptr0) { wasm.__wbindgen_free(ptr0, len0 * 1, 1); }
            throw e;
        }
        const ret = wasm.wasmdeletesubmodelpart_new(ptr0, len0, ptr1, len1, ptr2, len2);
        if (ret[2]) {
            throw takeFromExternrefTable0(ret[1]);
        }
        this.__wbg_ptr = ret[0];
        WasmDeleteSubModelPartFinalization.register(this, this.__wbg_ptr, this);
        return this;
    }
    /**
     * @returns {Int32Array}
     */
    nodeIds() {
        const ret = wasm.wasmdeletesubmodelpart_nodeIds(this.__wbg_ptr);
        return ret;
    }
    /**
     * @param {number} index
     * @returns {Int32Array}
     */
    partConstraintIds(index) {
        const ret = wasm.wasmdeletesubmodelpart_partConstraintIds(this.__wbg_ptr, index);
        return ret;
    }
    /**
     * @returns {string}
     */
    resultJson() {
        let deferred1_0;
        let deferred1_1;
        try {
            const ret = wasm.wasmdeletesubmodelpart_resultJson(this.__wbg_ptr);
            deferred1_0 = ret[0];
            deferred1_1 = ret[1];
            return getStringFromWasm0(ret[0], ret[1]);
        } finally {
            wasm.__wbindgen_free(deferred1_0, deferred1_1, 1);
        }
    }
    /**
     * @param {string} json
     */
    setConstraints(json) {
        const ptr0 = passStringToWasm0(json, wasm.__wbindgen_malloc, wasm.__wbindgen_realloc);
        const len0 = WASM_VECTOR_LEN;
        wasm.wasmdeletesubmodelpart_setConstraints(this.__wbg_ptr, ptr0, len0);
    }
}
if (Symbol.dispose) WasmDeleteSubModelPart.prototype[Symbol.dispose] = WasmDeleteSubModelPart.prototype.free;
exports.WasmDeleteSubModelPart = WasmDeleteSubModelPart;

class WasmDetectLattice {
    __destroy_into_raw() {
        const ptr = this.__wbg_ptr;
        this.__wbg_ptr = 0;
        WasmDetectLatticeFinalization.unregister(this);
        return ptr;
    }
    free() {
        const ptr = this.__destroy_into_raw();
        wasm.__wbg_wasmdetectlattice_free(ptr, 0);
    }
    /**
     * @param {Int32Array | number[]} ids
     * @param {Float64Array | number[]} values
     * @returns {boolean}
     */
    addField(ids, values) {
        let ptr0, len0, ptr1, len1;
        try {
            ptr0 = passArray32ToWasm0(ids, wasm.__wbindgen_malloc);
            len0 = WASM_VECTOR_LEN;
            ptr1 = passArrayF64ToWasm0(values, wasm.__wbindgen_malloc);
            len1 = WASM_VECTOR_LEN;
        } catch (e) {
            if (ptr1) { wasm.__wbindgen_free(ptr1, len1 * 8, 8); }
            if (ptr0) { wasm.__wbindgen_free(ptr0, len0 * 4, 4); }
            throw e;
        }
        const ret = wasm.wasmdetectlattice_addField(this.__wbg_ptr, ptr0, len0, ptr1, len1);
        return ret !== 0;
    }
    /**
     * @returns {Uint32Array}
     */
    dims() {
        const ret = wasm.wasmdetectlattice_dims(this.__wbg_ptr);
        return ret;
    }
    /**
     * @param {number} node_count
     * @param {number} cells
     * @param {Float32Array | number[]} coords
     * @param {Int32Array | number[]} node_ids
     */
    constructor(node_count, cells, coords, node_ids) {
        const val3 = +node_count;
        const val4 = +cells;
        let ptr0, len0, ptr1, len1;
        try {
            ptr0 = passArrayF32ToWasm0(coords, wasm.__wbindgen_malloc);
            len0 = WASM_VECTOR_LEN;
            ptr1 = passArray32ToWasm0(node_ids, wasm.__wbindgen_malloc);
            len1 = WASM_VECTOR_LEN;
        } catch (e) {
            if (ptr1) { wasm.__wbindgen_free(ptr1, len1 * 4, 4); }
            if (ptr0) { wasm.__wbindgen_free(ptr0, len0 * 4, 4); }
            throw e;
        }
        const ret = wasm.wasmdetectlattice_new(val3, val4, ptr0, len0, ptr1, len1);
        this.__wbg_ptr = ret;
        WasmDetectLatticeFinalization.register(this, this.__wbg_ptr, this);
        return this;
    }
    /**
     * @returns {boolean}
     */
    ok() {
        const ret = wasm.wasmdetectlattice_ok(this.__wbg_ptr);
        return ret !== 0;
    }
    /**
     * @returns {Float64Array}
     */
    origin() {
        const ret = wasm.wasmdetectlattice_origin(this.__wbg_ptr);
        return ret;
    }
    /**
     * @param {number} index
     * @returns {Float64Array}
     */
    scalarRange(index) {
        const ret = wasm.wasmdetectlattice_scalarRange(this.__wbg_ptr, index);
        return ret;
    }
    /**
     * @param {number} index
     * @returns {Float32Array}
     */
    scalarValues(index) {
        const ret = wasm.wasmdetectlattice_scalarValues(this.__wbg_ptr, index);
        return ret;
    }
    /**
     * @returns {Float64Array}
     */
    spacing() {
        const ret = wasm.wasmdetectlattice_spacing(this.__wbg_ptr);
        return ret;
    }
}
if (Symbol.dispose) WasmDetectLattice.prototype[Symbol.dispose] = WasmDetectLattice.prototype.free;
exports.WasmDetectLattice = WasmDetectLattice;

/**
 * Display-geometry builder, linear path (roadmap item 87, display phase):
 * meta JSON in the constructor, bulk cells/scalars streamed in, `finish()`
 * runs the weld/routing/boundary pass. Curved builds never reach here.
 */
class WasmDisplayBuilder {
    __destroy_into_raw() {
        const ptr = this.__wbg_ptr;
        this.__wbg_ptr = 0;
        WasmDisplayBuilderFinalization.unregister(this);
        return ptr;
    }
    free() {
        const ptr = this.__destroy_into_raw();
        wasm.__wbg_wasmdisplaybuilder_free(ptr, 0);
    }
    /**
     * @returns {Int32Array}
     */
    cellEntityIds() {
        const ret = wasm.wasmdisplaybuilder_cellEntityIds(this.__wbg_ptr);
        return ret;
    }
    /**
     * @returns {Float32Array}
     */
    cellScalars() {
        const ret = wasm.wasmdisplaybuilder_cellScalars(this.__wbg_ptr);
        return ret;
    }
    finish() {
        wasm.wasmdisplaybuilder_finish(this.__wbg_ptr);
    }
    /**
     * @returns {boolean}
     */
    isNull() {
        const ret = wasm.wasmdisplaybuilder_isNull(this.__wbg_ptr);
        return ret !== 0;
    }
    /**
     * @returns {Uint32Array}
     */
    lines() {
        const ret = wasm.wasmdisplaybuilder_lines(this.__wbg_ptr);
        return ret;
    }
    /**
     * @param {string} meta_json
     */
    constructor(meta_json) {
        const ptr0 = passStringToWasm0(meta_json, wasm.__wbindgen_malloc, wasm.__wbindgen_realloc);
        const len0 = WASM_VECTOR_LEN;
        const ret = wasm.wasmdisplaybuilder_new(ptr0, len0);
        if (ret[2]) {
            throw takeFromExternrefTable0(ret[1]);
        }
        this.__wbg_ptr = ret[0];
        WasmDisplayBuilderFinalization.register(this, this.__wbg_ptr, this);
        return this;
    }
    /**
     * @returns {Int32Array}
     */
    pointGlobalIds() {
        const ret = wasm.wasmdisplaybuilder_pointGlobalIds(this.__wbg_ptr);
        return ret;
    }
    /**
     * @returns {Float32Array}
     */
    pointScalars() {
        const ret = wasm.wasmdisplaybuilder_pointScalars(this.__wbg_ptr);
        return ret;
    }
    /**
     * @returns {Float32Array}
     */
    points() {
        const ret = wasm.wasmdisplaybuilder_points(this.__wbg_ptr);
        return ret;
    }
    /**
     * @returns {Uint32Array}
     */
    polys() {
        const ret = wasm.wasmdisplaybuilder_polys(this.__wbg_ptr);
        return ret;
    }
    /**
     * @param {Float64Array | number[]} values
     */
    setCellScalars(values) {
        const ptr0 = passArrayF64ToWasm0(values, wasm.__wbindgen_malloc);
        const len0 = WASM_VECTOR_LEN;
        wasm.wasmdisplaybuilder_setCellScalars(this.__wbg_ptr, ptr0, len0);
    }
    /**
     * @param {Int32Array | number[]} types
     * @param {Int32Array | number[]} counts
     * @param {Int32Array | number[]} entity_ids
     * @param {Int32Array | number[]} flat_conn
     */
    setCells(types, counts, entity_ids, flat_conn) {
        let ptr0, len0, ptr1, len1, ptr2, len2, ptr3, len3;
        try {
            ptr0 = passArray32ToWasm0(types, wasm.__wbindgen_malloc);
            len0 = WASM_VECTOR_LEN;
            ptr1 = passArray32ToWasm0(counts, wasm.__wbindgen_malloc);
            len1 = WASM_VECTOR_LEN;
            ptr2 = passArray32ToWasm0(entity_ids, wasm.__wbindgen_malloc);
            len2 = WASM_VECTOR_LEN;
            ptr3 = passArray32ToWasm0(flat_conn, wasm.__wbindgen_malloc);
            len3 = WASM_VECTOR_LEN;
        } catch (e) {
            if (ptr3) { wasm.__wbindgen_free(ptr3, len3 * 4, 4); }
            if (ptr2) { wasm.__wbindgen_free(ptr2, len2 * 4, 4); }
            if (ptr1) { wasm.__wbindgen_free(ptr1, len1 * 4, 4); }
            if (ptr0) { wasm.__wbindgen_free(ptr0, len0 * 4, 4); }
            throw e;
        }
        wasm.wasmdisplaybuilder_setCells(this.__wbg_ptr, ptr0, len0, ptr1, len1, ptr2, len2, ptr3, len3);
    }
    /**
     * @param {Int32Array | number[]} node_ids
     * @param {Float32Array | number[]} coords
     */
    setNodes(node_ids, coords) {
        let ptr0, len0, ptr1, len1;
        try {
            ptr0 = passArray32ToWasm0(node_ids, wasm.__wbindgen_malloc);
            len0 = WASM_VECTOR_LEN;
            ptr1 = passArrayF32ToWasm0(coords, wasm.__wbindgen_malloc);
            len1 = WASM_VECTOR_LEN;
        } catch (e) {
            if (ptr1) { wasm.__wbindgen_free(ptr1, len1 * 4, 4); }
            if (ptr0) { wasm.__wbindgen_free(ptr0, len0 * 4, 4); }
            throw e;
        }
        wasm.wasmdisplaybuilder_setNodes(this.__wbg_ptr, ptr0, len0, ptr1, len1);
    }
    /**
     * @param {Float64Array | number[]} values
     */
    setPointScalars(values) {
        const ptr0 = passArrayF64ToWasm0(values, wasm.__wbindgen_malloc);
        const len0 = WASM_VECTOR_LEN;
        wasm.wasmdisplaybuilder_setPointScalars(this.__wbg_ptr, ptr0, len0);
    }
    /**
     * @returns {Uint32Array}
     */
    verts() {
        const ret = wasm.wasmdisplaybuilder_verts(this.__wbg_ptr);
        return ret;
    }
}
if (Symbol.dispose) WasmDisplayBuilder.prototype[Symbol.dispose] = WasmDisplayBuilder.prototype.free;
exports.WasmDisplayBuilder = WasmDisplayBuilder;

class WasmElementMeasures {
    __destroy_into_raw() {
        const ptr = this.__wbg_ptr;
        this.__wbg_ptr = 0;
        WasmElementMeasuresFinalization.unregister(this);
        return ptr;
    }
    free() {
        const ptr = this.__destroy_into_raw();
        wasm.__wbg_wasmelementmeasures_free(ptr, 0);
    }
    /**
     * @param {number} vtk_type
     * @param {number} count
     * @param {number} stride
     * @param {Int32Array | number[]} entity_ids
     * @param {Int32Array | number[]} connectivity
     */
    addBlock(vtk_type, count, stride, entity_ids, connectivity) {
        const val3 = +vtk_type;
        const val4 = +count;
        const val5 = +stride;
        let ptr0, len0, ptr1, len1;
        try {
            ptr0 = passArray32ToWasm0(entity_ids, wasm.__wbindgen_malloc);
            len0 = WASM_VECTOR_LEN;
            ptr1 = passArray32ToWasm0(connectivity, wasm.__wbindgen_malloc);
            len1 = WASM_VECTOR_LEN;
        } catch (e) {
            if (ptr1) { wasm.__wbindgen_free(ptr1, len1 * 4, 4); }
            if (ptr0) { wasm.__wbindgen_free(ptr0, len0 * 4, 4); }
            throw e;
        }
        wasm.wasmelementmeasures_addBlock(this.__wbg_ptr, val3, val4, val5, ptr0, len0, ptr1, len1);
    }
    /**
     * @returns {Int32Array}
     */
    entityIds() {
        const ret = wasm.wasmelementmeasures_entityIds(this.__wbg_ptr);
        return ret;
    }
    finish() {
        wasm.wasmelementmeasures_finish(this.__wbg_ptr);
    }
    /**
     * @returns {Float64Array}
     */
    measureValues() {
        const ret = wasm.wasmelementmeasures_measureValues(this.__wbg_ptr);
        return ret;
    }
    /**
     * @param {string} meta_json
     * @param {Int32Array | number[]} node_ids
     * @param {Float32Array | number[]} coords
     */
    constructor(meta_json, node_ids, coords) {
        let ptr0, len0, ptr1, len1, ptr2, len2;
        try {
            ptr0 = passStringToWasm0(meta_json, wasm.__wbindgen_malloc, wasm.__wbindgen_realloc);
            len0 = WASM_VECTOR_LEN;
            ptr1 = passArray32ToWasm0(node_ids, wasm.__wbindgen_malloc);
            len1 = WASM_VECTOR_LEN;
            ptr2 = passArrayF32ToWasm0(coords, wasm.__wbindgen_malloc);
            len2 = WASM_VECTOR_LEN;
        } catch (e) {
            if (ptr2) { wasm.__wbindgen_free(ptr2, len2 * 4, 4); }
            if (ptr1) { wasm.__wbindgen_free(ptr1, len1 * 4, 4); }
            if (ptr0) { wasm.__wbindgen_free(ptr0, len0 * 1, 1); }
            throw e;
        }
        const ret = wasm.wasmelementmeasures_new(ptr0, len0, ptr1, len1, ptr2, len2);
        if (ret[2]) {
            throw takeFromExternrefTable0(ret[1]);
        }
        this.__wbg_ptr = ret[0];
        WasmElementMeasuresFinalization.register(this, this.__wbg_ptr, this);
        return this;
    }
    /**
     * @returns {string}
     */
    resultJson() {
        let deferred1_0;
        let deferred1_1;
        try {
            const ret = wasm.wasmelementmeasures_resultJson(this.__wbg_ptr);
            deferred1_0 = ret[0];
            deferred1_1 = ret[1];
            return getStringFromWasm0(ret[0], ret[1]);
        } finally {
            wasm.__wbindgen_free(deferred1_0, deferred1_1, 1);
        }
    }
}
if (Symbol.dispose) WasmElementMeasures.prototype[Symbol.dispose] = WasmElementMeasures.prototype.free;
exports.WasmElementMeasures = WasmElementMeasures;

class WasmExplode {
    __destroy_into_raw() {
        const ptr = this.__wbg_ptr;
        this.__wbg_ptr = 0;
        WasmExplodeFinalization.unregister(this);
        return ptr;
    }
    free() {
        const ptr = this.__destroy_into_raw();
        wasm.__wbg_wasmexplode_free(ptr, 0);
    }
    /**
     * @param {number} kind
     * @param {number} count
     * @param {number} stride
     * @param {Int32Array | number[]} entity_ids
     * @param {Int32Array | number[]} connectivity
     */
    addBlock(kind, count, stride, entity_ids, connectivity) {
        const val3 = +kind;
        const val4 = +count;
        const val5 = +stride;
        let ptr0, len0, ptr1, len1;
        try {
            ptr0 = passArray32ToWasm0(entity_ids, wasm.__wbindgen_malloc);
            len0 = WASM_VECTOR_LEN;
            ptr1 = passArray32ToWasm0(connectivity, wasm.__wbindgen_malloc);
            len1 = WASM_VECTOR_LEN;
        } catch (e) {
            if (ptr1) { wasm.__wbindgen_free(ptr1, len1 * 4, 4); }
            if (ptr0) { wasm.__wbindgen_free(ptr0, len0 * 4, 4); }
            throw e;
        }
        wasm.wasmexplode_addBlock(this.__wbg_ptr, val3, val4, val5, ptr0, len0, ptr1, len1);
    }
    /**
     * @param {number} components
     * @param {Int32Array | number[]} ids
     * @param {Float64Array | number[]} values
     * @param {boolean} has_fixed
     * @param {Uint8Array | number[]} fixed
     */
    addNodalField(components, ids, values, has_fixed, fixed) {
        const val4 = +components;
        const val5 = +has_fixed;
        let ptr0, len0, ptr1, len1, ptr2, len2;
        try {
            ptr0 = passArray32ToWasm0(ids, wasm.__wbindgen_malloc);
            len0 = WASM_VECTOR_LEN;
            ptr1 = passArrayF64ToWasm0(values, wasm.__wbindgen_malloc);
            len1 = WASM_VECTOR_LEN;
            ptr2 = passArray8ToWasm0(fixed, wasm.__wbindgen_malloc);
            len2 = WASM_VECTOR_LEN;
        } catch (e) {
            if (ptr2) { wasm.__wbindgen_free(ptr2, len2 * 1, 1); }
            if (ptr1) { wasm.__wbindgen_free(ptr1, len1 * 8, 8); }
            if (ptr0) { wasm.__wbindgen_free(ptr0, len0 * 4, 4); }
            throw e;
        }
        wasm.wasmexplode_addNodalField(this.__wbg_ptr, val4, ptr0, len0, ptr1, len1, val5, ptr2, len2);
    }
    /**
     * @param {number} index
     * @returns {Int32Array}
     */
    blockConnectivity(index) {
        const ret = wasm.wasmexplode_blockConnectivity(this.__wbg_ptr, index);
        return ret;
    }
    /**
     * @returns {Float64Array}
     */
    boundsMax() {
        const ret = wasm.wasmexplode_boundsMax(this.__wbg_ptr);
        return ret;
    }
    /**
     * @returns {Float64Array}
     */
    boundsMin() {
        const ret = wasm.wasmexplode_boundsMin(this.__wbg_ptr);
        return ret;
    }
    compute() {
        wasm.wasmexplode_compute(this.__wbg_ptr);
    }
    /**
     * @returns {Float32Array}
     */
    coords() {
        const ret = wasm.wasmexplode_coords(this.__wbg_ptr);
        return ret;
    }
    /**
     * @param {number} index
     * @returns {Uint8Array}
     */
    fieldFixed(index) {
        const ret = wasm.wasmexplode_fieldFixed(this.__wbg_ptr, index);
        return ret;
    }
    /**
     * @param {number} index
     * @returns {Int32Array}
     */
    fieldIds(index) {
        const ret = wasm.wasmexplode_fieldIds(this.__wbg_ptr, index);
        return ret;
    }
    /**
     * @param {number} index
     * @returns {Float64Array}
     */
    fieldValues(index) {
        const ret = wasm.wasmexplode_fieldValues(this.__wbg_ptr, index);
        return ret;
    }
    /**
     * @returns {number}
     */
    liveCount() {
        const ret = wasm.wasmexplode_liveCount(this.__wbg_ptr);
        return ret;
    }
    /**
     * @param {string} meta_json
     * @param {number} node_count
     * @param {Int32Array | number[]} node_ids
     * @param {Float32Array | number[]} coords
     */
    constructor(meta_json, node_count, node_ids, coords) {
        const val4 = +node_count;
        let ptr0, len0, ptr1, len1, ptr2, len2;
        try {
            ptr0 = passStringToWasm0(meta_json, wasm.__wbindgen_malloc, wasm.__wbindgen_realloc);
            len0 = WASM_VECTOR_LEN;
            ptr1 = passArray32ToWasm0(node_ids, wasm.__wbindgen_malloc);
            len1 = WASM_VECTOR_LEN;
            ptr2 = passArrayF32ToWasm0(coords, wasm.__wbindgen_malloc);
            len2 = WASM_VECTOR_LEN;
        } catch (e) {
            if (ptr2) { wasm.__wbindgen_free(ptr2, len2 * 4, 4); }
            if (ptr1) { wasm.__wbindgen_free(ptr1, len1 * 4, 4); }
            if (ptr0) { wasm.__wbindgen_free(ptr0, len0 * 1, 1); }
            throw e;
        }
        const ret = wasm.wasmexplode_new(ptr0, len0, val4, ptr1, len1, ptr2, len2);
        if (ret[2]) {
            throw takeFromExternrefTable0(ret[1]);
        }
        this.__wbg_ptr = ret[0];
        WasmExplodeFinalization.register(this, this.__wbg_ptr, this);
        return this;
    }
    /**
     * @returns {Int32Array}
     */
    nodeIds() {
        const ret = wasm.wasmexplode_nodeIds(this.__wbg_ptr);
        return ret;
    }
    /**
     * @returns {number}
     */
    separation() {
        const ret = wasm.wasmexplode_separation(this.__wbg_ptr);
        return ret;
    }
    /**
     * @param {number} part_index
     * @param {number} kind
     * @param {Int32Array | number[]} ids
     */
    setPartIds(part_index, kind, ids) {
        const val2 = +part_index;
        const val3 = +kind;
        const ptr0 = passArray32ToWasm0(ids, wasm.__wbindgen_malloc);
        const len0 = WASM_VECTOR_LEN;
        wasm.wasmexplode_setPartIds(this.__wbg_ptr, val2, val3, ptr0, len0);
    }
    /**
     * @returns {string}
     */
    unseparableJson() {
        let deferred1_0;
        let deferred1_1;
        try {
            const ret = wasm.wasmexplode_unseparableJson(this.__wbg_ptr);
            deferred1_0 = ret[0];
            deferred1_1 = ret[1];
            return getStringFromWasm0(ret[0], ret[1]);
        } finally {
            wasm.__wbindgen_free(deferred1_0, deferred1_1, 1);
        }
    }
}
if (Symbol.dispose) WasmExplode.prototype[Symbol.dispose] = WasmExplode.prototype.free;
exports.WasmExplode = WasmExplode;

class WasmFeatureNormals {
    __destroy_into_raw() {
        const ptr = this.__wbg_ptr;
        this.__wbg_ptr = 0;
        WasmFeatureNormalsFinalization.unregister(this);
        return ptr;
    }
    free() {
        const ptr = this.__destroy_into_raw();
        wasm.__wbg_wasmfeaturenormals_free(ptr, 0);
    }
    /**
     * @param {Float32Array | number[]} points
     * @param {Uint32Array | number[]} polys
     * @param {number} cos_t
     */
    constructor(points, polys, cos_t) {
        const val3 = +cos_t;
        let ptr0, len0, ptr1, len1;
        try {
            ptr0 = passArrayF32ToWasm0(points, wasm.__wbindgen_malloc);
            len0 = WASM_VECTOR_LEN;
            ptr1 = passArray32ToWasm0(polys, wasm.__wbindgen_malloc);
            len1 = WASM_VECTOR_LEN;
        } catch (e) {
            if (ptr1) { wasm.__wbindgen_free(ptr1, len1 * 4, 4); }
            if (ptr0) { wasm.__wbindgen_free(ptr0, len0 * 4, 4); }
            throw e;
        }
        const ret = wasm.wasmfeaturenormals_new(ptr0, len0, ptr1, len1, val3);
        this.__wbg_ptr = ret;
        WasmFeatureNormalsFinalization.register(this, this.__wbg_ptr, this);
        return this;
    }
    /**
     * @returns {Float32Array}
     */
    normals() {
        const ret = wasm.wasmfeaturenormals_normals(this.__wbg_ptr);
        return ret;
    }
    /**
     * @returns {boolean}
     */
    ok() {
        const ret = wasm.wasmfeaturenormals_ok(this.__wbg_ptr);
        return ret !== 0;
    }
    /**
     * @returns {Uint32Array}
     */
    pointSource() {
        const ret = wasm.wasmfeaturenormals_pointSource(this.__wbg_ptr);
        return ret;
    }
    /**
     * @returns {Float32Array}
     */
    points() {
        const ret = wasm.wasmfeaturenormals_points(this.__wbg_ptr);
        return ret;
    }
    /**
     * @returns {Uint32Array}
     */
    polys() {
        const ret = wasm.wasmfeaturenormals_polys(this.__wbg_ptr);
        return ret;
    }
    /**
     * @returns {number}
     */
    splitCount() {
        const ret = wasm.wasmfeaturenormals_splitCount(this.__wbg_ptr);
        return ret;
    }
}
if (Symbol.dispose) WasmFeatureNormals.prototype[Symbol.dispose] = WasmFeatureNormals.prototype.free;
exports.WasmFeatureNormals = WasmFeatureNormals;

class WasmFieldCalc {
    __destroy_into_raw() {
        const ptr = this.__wbg_ptr;
        this.__wbg_ptr = 0;
        WasmFieldCalcFinalization.unregister(this);
        return ptr;
    }
    free() {
        const ptr = this.__destroy_into_raw();
        wasm.__wbg_wasmfieldcalc_free(ptr, 0);
    }
    /**
     * @param {string} kind
     * @param {number} count
     * @param {number} stride
     * @param {Int32Array | number[]} entity_ids
     * @param {Int32Array | number[]} connectivity
     */
    addBlock(kind, count, stride, entity_ids, connectivity) {
        const val4 = +count;
        const val5 = +stride;
        let ptr0, len0, ptr1, len1, ptr2, len2;
        try {
            ptr0 = passStringToWasm0(kind, wasm.__wbindgen_malloc, wasm.__wbindgen_realloc);
            len0 = WASM_VECTOR_LEN;
            ptr1 = passArray32ToWasm0(entity_ids, wasm.__wbindgen_malloc);
            len1 = WASM_VECTOR_LEN;
            ptr2 = passArray32ToWasm0(connectivity, wasm.__wbindgen_malloc);
            len2 = WASM_VECTOR_LEN;
        } catch (e) {
            if (ptr2) { wasm.__wbindgen_free(ptr2, len2 * 4, 4); }
            if (ptr1) { wasm.__wbindgen_free(ptr1, len1 * 4, 4); }
            if (ptr0) { wasm.__wbindgen_free(ptr0, len0 * 1, 1); }
            throw e;
        }
        wasm.wasmfieldcalc_addBlock(this.__wbg_ptr, ptr0, len0, val4, val5, ptr1, len1, ptr2, len2);
    }
    /**
     * @param {string} variable
     * @param {number} components
     * @param {Int32Array | number[]} ids
     * @param {Float64Array | number[]} values
     */
    addField(variable, components, ids, values) {
        const val4 = +components;
        let ptr0, len0, ptr1, len1, ptr2, len2;
        try {
            ptr0 = passStringToWasm0(variable, wasm.__wbindgen_malloc, wasm.__wbindgen_realloc);
            len0 = WASM_VECTOR_LEN;
            ptr1 = passArray32ToWasm0(ids, wasm.__wbindgen_malloc);
            len1 = WASM_VECTOR_LEN;
            ptr2 = passArrayF64ToWasm0(values, wasm.__wbindgen_malloc);
            len2 = WASM_VECTOR_LEN;
        } catch (e) {
            if (ptr2) { wasm.__wbindgen_free(ptr2, len2 * 8, 8); }
            if (ptr1) { wasm.__wbindgen_free(ptr1, len1 * 4, 4); }
            if (ptr0) { wasm.__wbindgen_free(ptr0, len0 * 1, 1); }
            throw e;
        }
        wasm.wasmfieldcalc_addField(this.__wbg_ptr, ptr0, len0, val4, ptr1, len1, ptr2, len2);
    }
    finish() {
        wasm.wasmfieldcalc_finish(this.__wbg_ptr);
    }
    /**
     * @returns {Int32Array}
     */
    ids() {
        const ret = wasm.wasmfieldcalc_ids(this.__wbg_ptr);
        return ret;
    }
    /**
     * @param {string} meta_json
     * @param {Int32Array | number[]} node_ids
     * @param {Float32Array | number[]} coords
     * @param {Float64Array | number[]} fallbacks
     */
    constructor(meta_json, node_ids, coords, fallbacks) {
        let ptr0, len0, ptr1, len1, ptr2, len2, ptr3, len3;
        try {
            ptr0 = passStringToWasm0(meta_json, wasm.__wbindgen_malloc, wasm.__wbindgen_realloc);
            len0 = WASM_VECTOR_LEN;
            ptr1 = passArray32ToWasm0(node_ids, wasm.__wbindgen_malloc);
            len1 = WASM_VECTOR_LEN;
            ptr2 = passArrayF32ToWasm0(coords, wasm.__wbindgen_malloc);
            len2 = WASM_VECTOR_LEN;
            ptr3 = passArrayF64ToWasm0(fallbacks, wasm.__wbindgen_malloc);
            len3 = WASM_VECTOR_LEN;
        } catch (e) {
            if (ptr3) { wasm.__wbindgen_free(ptr3, len3 * 8, 8); }
            if (ptr2) { wasm.__wbindgen_free(ptr2, len2 * 4, 4); }
            if (ptr1) { wasm.__wbindgen_free(ptr1, len1 * 4, 4); }
            if (ptr0) { wasm.__wbindgen_free(ptr0, len0 * 1, 1); }
            throw e;
        }
        const ret = wasm.wasmfieldcalc_new(ptr0, len0, ptr1, len1, ptr2, len2, ptr3, len3);
        if (ret[2]) {
            throw takeFromExternrefTable0(ret[1]);
        }
        this.__wbg_ptr = ret[0];
        WasmFieldCalcFinalization.register(this, this.__wbg_ptr, this);
        return this;
    }
    /**
     * @returns {Float64Array}
     */
    values() {
        const ret = wasm.wasmfieldcalc_values(this.__wbg_ptr);
        return ret;
    }
}
if (Symbol.dispose) WasmFieldCalc.prototype[Symbol.dispose] = WasmFieldCalc.prototype.free;
exports.WasmFieldCalc = WasmFieldCalc;

class WasmFieldConvertUnits {
    __destroy_into_raw() {
        const ptr = this.__wbg_ptr;
        this.__wbg_ptr = 0;
        WasmFieldConvertUnitsFinalization.unregister(this);
        return ptr;
    }
    free() {
        const ptr = this.__destroy_into_raw();
        wasm.__wbg_wasmfieldconvertunits_free(ptr, 0);
    }
    /**
     * @returns {Int32Array}
     */
    ids() {
        const ret = wasm.wasmfieldconvertunits_ids(this.__wbg_ptr);
        return ret;
    }
    /**
     * @param {boolean} use_field
     * @param {number} density
     * @param {Int32Array | number[]} src_ids
     * @param {Float64Array | number[]} src_values
     * @param {Int32Array | number[]} density_ids
     * @param {Float64Array | number[]} density_values
     */
    constructor(use_field, density, src_ids, src_values, density_ids, density_values) {
        const val5 = +use_field;
        const val6 = +density;
        let ptr0, len0, ptr1, len1, ptr2, len2, ptr3, len3;
        try {
            ptr0 = passArray32ToWasm0(src_ids, wasm.__wbindgen_malloc);
            len0 = WASM_VECTOR_LEN;
            ptr1 = passArrayF64ToWasm0(src_values, wasm.__wbindgen_malloc);
            len1 = WASM_VECTOR_LEN;
            ptr2 = passArray32ToWasm0(density_ids, wasm.__wbindgen_malloc);
            len2 = WASM_VECTOR_LEN;
            ptr3 = passArrayF64ToWasm0(density_values, wasm.__wbindgen_malloc);
            len3 = WASM_VECTOR_LEN;
        } catch (e) {
            if (ptr3) { wasm.__wbindgen_free(ptr3, len3 * 8, 8); }
            if (ptr2) { wasm.__wbindgen_free(ptr2, len2 * 4, 4); }
            if (ptr1) { wasm.__wbindgen_free(ptr1, len1 * 8, 8); }
            if (ptr0) { wasm.__wbindgen_free(ptr0, len0 * 4, 4); }
            throw e;
        }
        const ret = wasm.wasmfieldconvertunits_new(val5, val6, ptr0, len0, ptr1, len1, ptr2, len2, ptr3, len3);
        this.__wbg_ptr = ret;
        WasmFieldConvertUnitsFinalization.register(this, this.__wbg_ptr, this);
        return this;
    }
    /**
     * @returns {Float64Array}
     */
    values() {
        const ret = wasm.wasmfieldconvertunits_values(this.__wbg_ptr);
        return ret;
    }
}
if (Symbol.dispose) WasmFieldConvertUnits.prototype[Symbol.dispose] = WasmFieldConvertUnits.prototype.free;
exports.WasmFieldConvertUnits = WasmFieldConvertUnits;

class WasmFieldHistogram {
    __destroy_into_raw() {
        const ptr = this.__wbg_ptr;
        this.__wbg_ptr = 0;
        WasmFieldHistogramFinalization.unregister(this);
        return ptr;
    }
    free() {
        const ptr = this.__destroy_into_raw();
        wasm.__wbg_wasmfieldhistogram_free(ptr, 0);
    }
    /**
     * @returns {Float64Array}
     */
    counts() {
        const ret = wasm.wasmfieldhistogram_counts(this.__wbg_ptr);
        return ret;
    }
    /**
     * @returns {Float64Array}
     */
    edges() {
        const ret = wasm.wasmfieldhistogram_edges(this.__wbg_ptr);
        return ret;
    }
    /**
     * @param {string} meta_json
     * @param {Float64Array | number[]} values
     */
    constructor(meta_json, values) {
        let ptr0, len0, ptr1, len1;
        try {
            ptr0 = passStringToWasm0(meta_json, wasm.__wbindgen_malloc, wasm.__wbindgen_realloc);
            len0 = WASM_VECTOR_LEN;
            ptr1 = passArrayF64ToWasm0(values, wasm.__wbindgen_malloc);
            len1 = WASM_VECTOR_LEN;
        } catch (e) {
            if (ptr1) { wasm.__wbindgen_free(ptr1, len1 * 8, 8); }
            if (ptr0) { wasm.__wbindgen_free(ptr0, len0 * 1, 1); }
            throw e;
        }
        const ret = wasm.wasmfieldhistogram_new(ptr0, len0, ptr1, len1);
        if (ret[2]) {
            throw takeFromExternrefTable0(ret[1]);
        }
        this.__wbg_ptr = ret[0];
        WasmFieldHistogramFinalization.register(this, this.__wbg_ptr, this);
        return this;
    }
    /**
     * @returns {string}
     */
    resultJson() {
        let deferred1_0;
        let deferred1_1;
        try {
            const ret = wasm.wasmfieldhistogram_resultJson(this.__wbg_ptr);
            deferred1_0 = ret[0];
            deferred1_1 = ret[1];
            return getStringFromWasm0(ret[0], ret[1]);
        } finally {
            wasm.__wbindgen_free(deferred1_0, deferred1_1, 1);
        }
    }
}
if (Symbol.dispose) WasmFieldHistogram.prototype[Symbol.dispose] = WasmFieldHistogram.prototype.free;
exports.WasmFieldHistogram = WasmFieldHistogram;

class WasmFlowBalance {
    __destroy_into_raw() {
        const ptr = this.__wbg_ptr;
        this.__wbg_ptr = 0;
        WasmFlowBalanceFinalization.unregister(this);
        return ptr;
    }
    free() {
        const ptr = this.__destroy_into_raw();
        wasm.__wbg_wasmflowbalance_free(ptr, 0);
    }
    /**
     * @param {number} index
     * @param {Int32Array | number[]} entity_ids
     * @param {Int32Array | number[]} connectivity
     */
    addBlock(index, entity_ids, connectivity) {
        const val3 = +index;
        let ptr0, len0, ptr1, len1;
        try {
            ptr0 = passArray32ToWasm0(entity_ids, wasm.__wbindgen_malloc);
            len0 = WASM_VECTOR_LEN;
            ptr1 = passArray32ToWasm0(connectivity, wasm.__wbindgen_malloc);
            len1 = WASM_VECTOR_LEN;
        } catch (e) {
            if (ptr1) { wasm.__wbindgen_free(ptr1, len1 * 4, 4); }
            if (ptr0) { wasm.__wbindgen_free(ptr0, len0 * 4, 4); }
            throw e;
        }
        wasm.wasmflowbalance_addBlock(this.__wbg_ptr, val3, ptr0, len0, ptr1, len1);
    }
    /**
     * @param {number} role
     * @param {number} components
     * @param {Int32Array | number[]} ids
     * @param {Float64Array | number[]} values
     */
    addField(role, components, ids, values) {
        const val3 = +role;
        const val4 = +components;
        let ptr0, len0, ptr1, len1;
        try {
            ptr0 = passArray32ToWasm0(ids, wasm.__wbindgen_malloc);
            len0 = WASM_VECTOR_LEN;
            ptr1 = passArrayF64ToWasm0(values, wasm.__wbindgen_malloc);
            len1 = WASM_VECTOR_LEN;
        } catch (e) {
            if (ptr1) { wasm.__wbindgen_free(ptr1, len1 * 8, 8); }
            if (ptr0) { wasm.__wbindgen_free(ptr0, len0 * 4, 4); }
            throw e;
        }
        wasm.wasmflowbalance_addField(this.__wbg_ptr, val3, val4, ptr0, len0, ptr1, len1);
    }
    /**
     * @param {number} index
     * @param {Int32Array | number[]} element_ids
     * @param {Int32Array | number[]} condition_ids
     */
    addPart(index, element_ids, condition_ids) {
        const val3 = +index;
        let ptr0, len0, ptr1, len1;
        try {
            ptr0 = passArray32ToWasm0(element_ids, wasm.__wbindgen_malloc);
            len0 = WASM_VECTOR_LEN;
            ptr1 = passArray32ToWasm0(condition_ids, wasm.__wbindgen_malloc);
            len1 = WASM_VECTOR_LEN;
        } catch (e) {
            if (ptr1) { wasm.__wbindgen_free(ptr1, len1 * 4, 4); }
            if (ptr0) { wasm.__wbindgen_free(ptr0, len0 * 4, 4); }
            throw e;
        }
        wasm.wasmflowbalance_addPart(this.__wbg_ptr, val3, ptr0, len0, ptr1, len1);
    }
    /**
     * @returns {number}
     */
    dimension() {
        const ret = wasm.wasmflowbalance_dimension(this.__wbg_ptr);
        return ret >>> 0;
    }
    /**
     * @returns {string}
     */
    errorMessage() {
        let deferred1_0;
        let deferred1_1;
        try {
            const ret = wasm.wasmflowbalance_errorMessage(this.__wbg_ptr);
            deferred1_0 = ret[0];
            deferred1_1 = ret[1];
            return getStringFromWasm0(ret[0], ret[1]);
        } finally {
            wasm.__wbindgen_free(deferred1_0, deferred1_1, 1);
        }
    }
    /**
     * @returns {number}
     */
    excludedMeasure() {
        const ret = wasm.wasmflowbalance_excludedMeasure(this.__wbg_ptr);
        return ret;
    }
    finish() {
        wasm.wasmflowbalance_finish(this.__wbg_ptr);
    }
    /**
     * @returns {boolean}
     */
    incomplete() {
        const ret = wasm.wasmflowbalance_incomplete(this.__wbg_ptr);
        return ret !== 0;
    }
    /**
     * @returns {number}
     */
    measure() {
        const ret = wasm.wasmflowbalance_measure(this.__wbg_ptr);
        return ret;
    }
    /**
     * @param {string} meta_json
     * @param {Int32Array | number[]} node_ids
     * @param {Float32Array | number[]} coords
     */
    constructor(meta_json, node_ids, coords) {
        let ptr0, len0, ptr1, len1, ptr2, len2;
        try {
            ptr0 = passStringToWasm0(meta_json, wasm.__wbindgen_malloc, wasm.__wbindgen_realloc);
            len0 = WASM_VECTOR_LEN;
            ptr1 = passArray32ToWasm0(node_ids, wasm.__wbindgen_malloc);
            len1 = WASM_VECTOR_LEN;
            ptr2 = passArrayF32ToWasm0(coords, wasm.__wbindgen_malloc);
            len2 = WASM_VECTOR_LEN;
        } catch (e) {
            if (ptr2) { wasm.__wbindgen_free(ptr2, len2 * 4, 4); }
            if (ptr1) { wasm.__wbindgen_free(ptr1, len1 * 4, 4); }
            if (ptr0) { wasm.__wbindgen_free(ptr0, len0 * 1, 1); }
            throw e;
        }
        const ret = wasm.wasmflowbalance_new(ptr0, len0, ptr1, len1, ptr2, len2);
        if (ret[2]) {
            throw takeFromExternrefTable0(ret[1]);
        }
        this.__wbg_ptr = ret[0];
        WasmFlowBalanceFinalization.register(this, this.__wbg_ptr, this);
        return this;
    }
    /**
     * @returns {string}
     */
    reportJson() {
        let deferred1_0;
        let deferred1_1;
        try {
            const ret = wasm.wasmflowbalance_reportJson(this.__wbg_ptr);
            deferred1_0 = ret[0];
            deferred1_1 = ret[1];
            return getStringFromWasm0(ret[0], ret[1]);
        } finally {
            wasm.__wbindgen_free(deferred1_0, deferred1_1, 1);
        }
    }
    /**
     * @returns {Int32Array}
     */
    sampleConditionIds() {
        const ret = wasm.wasmflowbalance_sampleConditionIds(this.__wbg_ptr);
        return ret;
    }
    /**
     * @returns {number}
     */
    sampleCount() {
        const ret = wasm.wasmflowbalance_sampleCount(this.__wbg_ptr);
        return ret >>> 0;
    }
    /**
     * @returns {Int32Array}
     */
    sampleNodes() {
        const ret = wasm.wasmflowbalance_sampleNodes(this.__wbg_ptr);
        return ret;
    }
    /**
     * @returns {Float64Array}
     */
    sampleNormals() {
        const ret = wasm.wasmflowbalance_sampleNormals(this.__wbg_ptr);
        return ret;
    }
    /**
     * @returns {Float64Array}
     */
    samplePositions() {
        const ret = wasm.wasmflowbalance_samplePositions(this.__wbg_ptr);
        return ret;
    }
    /**
     * @returns {Float64Array}
     */
    sampleShape() {
        const ret = wasm.wasmflowbalance_sampleShape(this.__wbg_ptr);
        return ret;
    }
    /**
     * @returns {Float64Array}
     */
    sampleWeights() {
        const ret = wasm.wasmflowbalance_sampleWeights(this.__wbg_ptr);
        return ret;
    }
    /**
     * @param {number} count
     * @param {Int32Array | number[]} nodes
     * @param {Int32Array | number[]} face_offsets
     * @param {Int32Array | number[]} cell_offsets
     * @param {Int32Array | number[]} child_offsets
     * @param {Int32Array | number[]} child_ids
     */
    setPolyhedra(count, nodes, face_offsets, cell_offsets, child_offsets, child_ids) {
        const val6 = +count;
        let ptr0, len0, ptr1, len1, ptr2, len2, ptr3, len3, ptr4, len4;
        try {
            ptr0 = passArray32ToWasm0(nodes, wasm.__wbindgen_malloc);
            len0 = WASM_VECTOR_LEN;
            ptr1 = passArray32ToWasm0(face_offsets, wasm.__wbindgen_malloc);
            len1 = WASM_VECTOR_LEN;
            ptr2 = passArray32ToWasm0(cell_offsets, wasm.__wbindgen_malloc);
            len2 = WASM_VECTOR_LEN;
            ptr3 = passArray32ToWasm0(child_offsets, wasm.__wbindgen_malloc);
            len3 = WASM_VECTOR_LEN;
            ptr4 = passArray32ToWasm0(child_ids, wasm.__wbindgen_malloc);
            len4 = WASM_VECTOR_LEN;
        } catch (e) {
            if (ptr4) { wasm.__wbindgen_free(ptr4, len4 * 4, 4); }
            if (ptr3) { wasm.__wbindgen_free(ptr3, len3 * 4, 4); }
            if (ptr2) { wasm.__wbindgen_free(ptr2, len2 * 4, 4); }
            if (ptr1) { wasm.__wbindgen_free(ptr1, len1 * 4, 4); }
            if (ptr0) { wasm.__wbindgen_free(ptr0, len0 * 4, 4); }
            throw e;
        }
        wasm.wasmflowbalance_setPolyhedra(this.__wbg_ptr, val6, ptr0, len0, ptr1, len1, ptr2, len2, ptr3, len3, ptr4, len4);
    }
    /**
     * @returns {string}
     */
    warningsJson() {
        let deferred1_0;
        let deferred1_1;
        try {
            const ret = wasm.wasmflowbalance_warningsJson(this.__wbg_ptr);
            deferred1_0 = ret[0];
            deferred1_1 = ret[1];
            return getStringFromWasm0(ret[0], ret[1]);
        } finally {
            wasm.__wbindgen_free(deferred1_0, deferred1_1, 1);
        }
    }
}
if (Symbol.dispose) WasmFlowBalance.prototype[Symbol.dispose] = WasmFlowBalance.prototype.free;
exports.WasmFlowBalance = WasmFlowBalance;

class WasmFormulaSelect {
    __destroy_into_raw() {
        const ptr = this.__wbg_ptr;
        this.__wbg_ptr = 0;
        WasmFormulaSelectFinalization.unregister(this);
        return ptr;
    }
    free() {
        const ptr = this.__destroy_into_raw();
        wasm.__wbg_wasmformulaselect_free(ptr, 0);
    }
    /**
     * @param {number} kind
     * @param {number} count
     * @param {number} stride
     * @param {Int32Array | number[]} entity_ids
     * @param {Int32Array | number[]} connectivity
     */
    addBlock(kind, count, stride, entity_ids, connectivity) {
        const val3 = +kind;
        const val4 = +count;
        const val5 = +stride;
        let ptr0, len0, ptr1, len1;
        try {
            ptr0 = passArray32ToWasm0(entity_ids, wasm.__wbindgen_malloc);
            len0 = WASM_VECTOR_LEN;
            ptr1 = passArray32ToWasm0(connectivity, wasm.__wbindgen_malloc);
            len1 = WASM_VECTOR_LEN;
        } catch (e) {
            if (ptr1) { wasm.__wbindgen_free(ptr1, len1 * 4, 4); }
            if (ptr0) { wasm.__wbindgen_free(ptr0, len0 * 4, 4); }
            throw e;
        }
        wasm.wasmformulaselect_addBlock(this.__wbg_ptr, val3, val4, val5, ptr0, len0, ptr1, len1);
    }
    /**
     * @param {string} variable
     * @param {number} components
     * @param {Int32Array | number[]} ids
     * @param {Float64Array | number[]} values
     */
    addField(variable, components, ids, values) {
        const val4 = +components;
        let ptr0, len0, ptr1, len1, ptr2, len2;
        try {
            ptr0 = passStringToWasm0(variable, wasm.__wbindgen_malloc, wasm.__wbindgen_realloc);
            len0 = WASM_VECTOR_LEN;
            ptr1 = passArray32ToWasm0(ids, wasm.__wbindgen_malloc);
            len1 = WASM_VECTOR_LEN;
            ptr2 = passArrayF64ToWasm0(values, wasm.__wbindgen_malloc);
            len2 = WASM_VECTOR_LEN;
        } catch (e) {
            if (ptr2) { wasm.__wbindgen_free(ptr2, len2 * 8, 8); }
            if (ptr1) { wasm.__wbindgen_free(ptr1, len1 * 4, 4); }
            if (ptr0) { wasm.__wbindgen_free(ptr0, len0 * 1, 1); }
            throw e;
        }
        wasm.wasmformulaselect_addField(this.__wbg_ptr, ptr0, len0, val4, ptr1, len1, ptr2, len2);
    }
    /**
     * @param {string} name
     * @param {number} value
     */
    addGlobal(name, value) {
        const val2 = +value;
        const ptr0 = passStringToWasm0(name, wasm.__wbindgen_malloc, wasm.__wbindgen_realloc);
        const len0 = WASM_VECTOR_LEN;
        wasm.wasmformulaselect_addGlobal(this.__wbg_ptr, ptr0, len0, val2);
    }
    /**
     * @returns {Int32Array}
     */
    conditionIds() {
        const ret = wasm.wasmformulaselect_conditionIds(this.__wbg_ptr);
        return ret;
    }
    /**
     * @returns {Int32Array}
     */
    elementIds() {
        const ret = wasm.wasmformulaselect_elementIds(this.__wbg_ptr);
        return ret;
    }
    finish() {
        wasm.wasmformulaselect_finish(this.__wbg_ptr);
    }
    /**
     * @returns {Int32Array}
     */
    geometryIds() {
        const ret = wasm.wasmformulaselect_geometryIds(this.__wbg_ptr);
        return ret;
    }
    /**
     * @param {string} meta_json
     * @param {Int32Array | number[]} node_ids
     * @param {Float32Array | number[]} coords
     */
    constructor(meta_json, node_ids, coords) {
        let ptr0, len0, ptr1, len1, ptr2, len2;
        try {
            ptr0 = passStringToWasm0(meta_json, wasm.__wbindgen_malloc, wasm.__wbindgen_realloc);
            len0 = WASM_VECTOR_LEN;
            ptr1 = passArray32ToWasm0(node_ids, wasm.__wbindgen_malloc);
            len1 = WASM_VECTOR_LEN;
            ptr2 = passArrayF32ToWasm0(coords, wasm.__wbindgen_malloc);
            len2 = WASM_VECTOR_LEN;
        } catch (e) {
            if (ptr2) { wasm.__wbindgen_free(ptr2, len2 * 4, 4); }
            if (ptr1) { wasm.__wbindgen_free(ptr1, len1 * 4, 4); }
            if (ptr0) { wasm.__wbindgen_free(ptr0, len0 * 1, 1); }
            throw e;
        }
        const ret = wasm.wasmformulaselect_new(ptr0, len0, ptr1, len1, ptr2, len2);
        if (ret[2]) {
            throw takeFromExternrefTable0(ret[1]);
        }
        this.__wbg_ptr = ret[0];
        WasmFormulaSelectFinalization.register(this, this.__wbg_ptr, this);
        return this;
    }
    /**
     * @returns {Int32Array}
     */
    nodeIds() {
        const ret = wasm.wasmformulaselect_nodeIds(this.__wbg_ptr);
        return ret;
    }
}
if (Symbol.dispose) WasmFormulaSelect.prototype[Symbol.dispose] = WasmFormulaSelect.prototype.free;
exports.WasmFormulaSelect = WasmFormulaSelect;

class WasmFrequencyPeak {
    __destroy_into_raw() {
        const ptr = this.__wbg_ptr;
        this.__wbg_ptr = 0;
        WasmFrequencyPeakFinalization.unregister(this);
        return ptr;
    }
    free() {
        const ptr = this.__destroy_into_raw();
        wasm.__wbg_wasmfrequencypeak_free(ptr, 0);
    }
    /**
     * @returns {number}
     */
    accel() {
        const ret = wasm.wasmfrequencypeak_accel(this.__wbg_ptr);
        return ret;
    }
    /**
     * @returns {number}
     */
    disp() {
        const ret = wasm.wasmfrequencypeak_disp(this.__wbg_ptr);
        return ret;
    }
    /**
     * @returns {boolean}
     */
    hasPhase() {
        const ret = wasm.wasmfrequencypeak_hasPhase(this.__wbg_ptr);
        return ret !== 0;
    }
    /**
     * @param {string} meta_json
     * @param {number} omega
     * @param {Int32Array | number[]} re_ids
     * @param {Float64Array | number[]} re_values
     * @param {Int32Array | number[]} im_ids
     * @param {Float64Array | number[]} im_values
     * @param {Int32Array | number[]} phase_ids
     * @param {Float64Array | number[]} phase_values
     * @param {Int32Array | number[]} scope_ids
     */
    constructor(meta_json, omega, re_ids, re_values, im_ids, im_values, phase_ids, phase_values, scope_ids) {
        const val9 = +omega;
        let ptr0, len0, ptr1, len1, ptr2, len2, ptr3, len3, ptr4, len4, ptr5, len5, ptr6, len6, ptr7, len7;
        try {
            ptr0 = passStringToWasm0(meta_json, wasm.__wbindgen_malloc, wasm.__wbindgen_realloc);
            len0 = WASM_VECTOR_LEN;
            ptr1 = passArray32ToWasm0(re_ids, wasm.__wbindgen_malloc);
            len1 = WASM_VECTOR_LEN;
            ptr2 = passArrayF64ToWasm0(re_values, wasm.__wbindgen_malloc);
            len2 = WASM_VECTOR_LEN;
            ptr3 = passArray32ToWasm0(im_ids, wasm.__wbindgen_malloc);
            len3 = WASM_VECTOR_LEN;
            ptr4 = passArrayF64ToWasm0(im_values, wasm.__wbindgen_malloc);
            len4 = WASM_VECTOR_LEN;
            ptr5 = passArray32ToWasm0(phase_ids, wasm.__wbindgen_malloc);
            len5 = WASM_VECTOR_LEN;
            ptr6 = passArrayF64ToWasm0(phase_values, wasm.__wbindgen_malloc);
            len6 = WASM_VECTOR_LEN;
            ptr7 = passArray32ToWasm0(scope_ids, wasm.__wbindgen_malloc);
            len7 = WASM_VECTOR_LEN;
        } catch (e) {
            if (ptr7) { wasm.__wbindgen_free(ptr7, len7 * 4, 4); }
            if (ptr6) { wasm.__wbindgen_free(ptr6, len6 * 8, 8); }
            if (ptr5) { wasm.__wbindgen_free(ptr5, len5 * 4, 4); }
            if (ptr4) { wasm.__wbindgen_free(ptr4, len4 * 8, 8); }
            if (ptr3) { wasm.__wbindgen_free(ptr3, len3 * 4, 4); }
            if (ptr2) { wasm.__wbindgen_free(ptr2, len2 * 8, 8); }
            if (ptr1) { wasm.__wbindgen_free(ptr1, len1 * 4, 4); }
            if (ptr0) { wasm.__wbindgen_free(ptr0, len0 * 1, 1); }
            throw e;
        }
        const ret = wasm.wasmfrequencypeak_new(ptr0, len0, val9, ptr1, len1, ptr2, len2, ptr3, len3, ptr4, len4, ptr5, len5, ptr6, len6, ptr7, len7);
        if (ret[2]) {
            throw takeFromExternrefTable0(ret[1]);
        }
        this.__wbg_ptr = ret[0];
        WasmFrequencyPeakFinalization.register(this, this.__wbg_ptr, this);
        return this;
    }
    /**
     * @returns {number}
     */
    phaseRad() {
        const ret = wasm.wasmfrequencypeak_phaseRad(this.__wbg_ptr);
        return ret;
    }
}
if (Symbol.dispose) WasmFrequencyPeak.prototype[Symbol.dispose] = WasmFrequencyPeak.prototype.free;
exports.WasmFrequencyPeak = WasmFrequencyPeak;

/**
 * Per-cell geometry kernels behind meshQuality.ts / meshSize.ts (roadmap item 87, Phase 3c).
 */
class WasmGeomMesh {
    __destroy_into_raw() {
        const ptr = this.__wbg_ptr;
        this.__wbg_ptr = 0;
        WasmGeomMeshFinalization.unregister(this);
        return ptr;
    }
    free() {
        const ptr = this.__destroy_into_raw();
        wasm.__wbg_wasmgeommesh_free(ptr, 0);
    }
    /**
     * @returns {Float64Array}
     */
    gradation() {
        const ret = wasm.wasmgeommesh_gradation(this.__wbg_ptr);
        return ret;
    }
    /**
     * @param {Int32Array | number[]} node_ids
     * @param {Float32Array | number[]} coords
     */
    constructor(node_ids, coords) {
        let ptr0, len0, ptr1, len1;
        try {
            ptr0 = passArray32ToWasm0(node_ids, wasm.__wbindgen_malloc);
            len0 = WASM_VECTOR_LEN;
            ptr1 = passArrayF32ToWasm0(coords, wasm.__wbindgen_malloc);
            len1 = WASM_VECTOR_LEN;
        } catch (e) {
            if (ptr1) { wasm.__wbindgen_free(ptr1, len1 * 4, 4); }
            if (ptr0) { wasm.__wbindgen_free(ptr0, len0 * 4, 4); }
            throw e;
        }
        const ret = wasm.wasmgeommesh_new(ptr0, len0, ptr1, len1);
        this.__wbg_ptr = ret;
        WasmGeomMeshFinalization.register(this, this.__wbg_ptr, this);
        return this;
    }
    /**
     * @returns {Float64Array}
     */
    nodalHByPosition() {
        const ret = wasm.wasmgeommesh_nodalHByPosition(this.__wbg_ptr);
        return ret;
    }
    /**
     * @param {number} category
     * @param {number} corners
     * @param {Int32Array | number[]} faces
     * @param {number} stride
     * @param {Int32Array | number[]} connectivity
     * @param {number} count
     * @returns {Float64Array}
     */
    qualityBlock(category, corners, faces, stride, connectivity, count) {
        const val3 = +category;
        const val4 = +corners;
        const val5 = +stride;
        const val6 = +count;
        let ptr0, len0, ptr1, len1;
        try {
            ptr0 = passArray32ToWasm0(faces, wasm.__wbindgen_malloc);
            len0 = WASM_VECTOR_LEN;
            ptr1 = passArray32ToWasm0(connectivity, wasm.__wbindgen_malloc);
            len1 = WASM_VECTOR_LEN;
        } catch (e) {
            if (ptr1) { wasm.__wbindgen_free(ptr1, len1 * 4, 4); }
            if (ptr0) { wasm.__wbindgen_free(ptr0, len0 * 4, 4); }
            throw e;
        }
        const ret = wasm.wasmgeommesh_qualityBlock(this.__wbg_ptr, val3, val4, ptr0, len0, val5, ptr1, len1, val6);
        return ret;
    }
    /**
     * @param {number} category
     * @param {number} corners
     * @param {Int32Array | number[]} faces
     * @param {number} stride
     * @param {Int32Array | number[]} connectivity
     * @param {number} count
     * @returns {Float64Array}
     */
    sizeBlock(category, corners, faces, stride, connectivity, count) {
        const val3 = +category;
        const val4 = +corners;
        const val5 = +stride;
        const val6 = +count;
        let ptr0, len0, ptr1, len1;
        try {
            ptr0 = passArray32ToWasm0(faces, wasm.__wbindgen_malloc);
            len0 = WASM_VECTOR_LEN;
            ptr1 = passArray32ToWasm0(connectivity, wasm.__wbindgen_malloc);
            len1 = WASM_VECTOR_LEN;
        } catch (e) {
            if (ptr1) { wasm.__wbindgen_free(ptr1, len1 * 4, 4); }
            if (ptr0) { wasm.__wbindgen_free(ptr0, len0 * 4, 4); }
            throw e;
        }
        const ret = wasm.wasmgeommesh_sizeBlock(this.__wbg_ptr, val3, val4, ptr0, len0, val5, ptr1, len1, val6);
        return ret;
    }
}
if (Symbol.dispose) WasmGeomMesh.prototype[Symbol.dispose] = WasmGeomMesh.prototype.free;
exports.WasmGeomMesh = WasmGeomMesh;

/**
 * Isosurface extractor builder (roadmap item 87, isoSurface phase): meta
 * JSON in the constructor (iso value, field components, block types),
 * bulk arrays streamed in call order, `finish()` runs the contouring.
 */
class WasmIsoExtractor {
    __destroy_into_raw() {
        const ptr = this.__wbg_ptr;
        this.__wbg_ptr = 0;
        WasmIsoExtractorFinalization.unregister(this);
        return ptr;
    }
    free() {
        const ptr = this.__destroy_into_raw();
        wasm.__wbg_wasmisoextractor_free(ptr, 0);
    }
    /**
     * @param {Int32Array | number[]} connectivity
     */
    addBlock(connectivity) {
        const ptr0 = passArray32ToWasm0(connectivity, wasm.__wbindgen_malloc);
        const len0 = WASM_VECTOR_LEN;
        wasm.wasmisoextractor_addBlock(this.__wbg_ptr, ptr0, len0);
    }
    finish() {
        wasm.wasmisoextractor_finish(this.__wbg_ptr);
    }
    /**
     * @returns {boolean}
     */
    is2d() {
        const ret = wasm.wasmisoextractor_is2d(this.__wbg_ptr);
        return ret !== 0;
    }
    /**
     * @returns {Uint32Array}
     */
    lines() {
        const ret = wasm.wasmisoextractor_lines(this.__wbg_ptr);
        return ret;
    }
    /**
     * @param {string} meta_json
     */
    constructor(meta_json) {
        const ptr0 = passStringToWasm0(meta_json, wasm.__wbindgen_malloc, wasm.__wbindgen_realloc);
        const len0 = WASM_VECTOR_LEN;
        const ret = wasm.wasmisoextractor_new(ptr0, len0);
        if (ret[2]) {
            throw takeFromExternrefTable0(ret[1]);
        }
        this.__wbg_ptr = ret[0];
        WasmIsoExtractorFinalization.register(this, this.__wbg_ptr, this);
        return this;
    }
    /**
     * @returns {Float32Array}
     */
    points() {
        const ret = wasm.wasmisoextractor_points(this.__wbg_ptr);
        return ret;
    }
    /**
     * @param {Int32Array | number[]} ids
     * @param {Float64Array | number[]} values
     */
    setField(ids, values) {
        let ptr0, len0, ptr1, len1;
        try {
            ptr0 = passArray32ToWasm0(ids, wasm.__wbindgen_malloc);
            len0 = WASM_VECTOR_LEN;
            ptr1 = passArrayF64ToWasm0(values, wasm.__wbindgen_malloc);
            len1 = WASM_VECTOR_LEN;
        } catch (e) {
            if (ptr1) { wasm.__wbindgen_free(ptr1, len1 * 8, 8); }
            if (ptr0) { wasm.__wbindgen_free(ptr0, len0 * 4, 4); }
            throw e;
        }
        wasm.wasmisoextractor_setField(this.__wbg_ptr, ptr0, len0, ptr1, len1);
    }
    /**
     * @param {Int32Array | number[]} node_ids
     * @param {Float32Array | number[]} coords
     */
    setNodes(node_ids, coords) {
        let ptr0, len0, ptr1, len1;
        try {
            ptr0 = passArray32ToWasm0(node_ids, wasm.__wbindgen_malloc);
            len0 = WASM_VECTOR_LEN;
            ptr1 = passArrayF32ToWasm0(coords, wasm.__wbindgen_malloc);
            len1 = WASM_VECTOR_LEN;
        } catch (e) {
            if (ptr1) { wasm.__wbindgen_free(ptr1, len1 * 4, 4); }
            if (ptr0) { wasm.__wbindgen_free(ptr0, len0 * 4, 4); }
            throw e;
        }
        wasm.wasmisoextractor_setNodes(this.__wbg_ptr, ptr0, len0, ptr1, len1);
    }
    /**
     * @returns {Uint32Array}
     */
    triangles() {
        const ret = wasm.wasmisoextractor_triangles(this.__wbg_ptr);
        return ret;
    }
}
if (Symbol.dispose) WasmIsoExtractor.prototype[Symbol.dispose] = WasmIsoExtractor.prototype.free;
exports.WasmIsoExtractor = WasmIsoExtractor;

class WasmLabelPickResult {
    static __wrap(ptr) {
        const obj = Object.create(WasmLabelPickResult.prototype);
        obj.__wbg_ptr = ptr;
        WasmLabelPickResultFinalization.register(obj, obj.__wbg_ptr, obj);
        return obj;
    }
    __destroy_into_raw() {
        const ptr = this.__wbg_ptr;
        this.__wbg_ptr = 0;
        WasmLabelPickResultFinalization.unregister(this);
        return ptr;
    }
    free() {
        const ptr = this.__destroy_into_raw();
        wasm.__wbg_wasmlabelpickresult_free(ptr, 0);
    }
    /**
     * @returns {Uint32Array}
     */
    indices() {
        const ret = wasm.wasmlabelpickresult_indices(this.__wbg_ptr);
        return ret;
    }
    /**
     * @returns {number}
     */
    occluded() {
        const ret = wasm.wasmlabelpickresult_occluded(this.__wbg_ptr);
        return ret >>> 0;
    }
    /**
     * @returns {Float32Array}
     */
    xs() {
        const ret = wasm.wasmlabelpickresult_xs(this.__wbg_ptr);
        return ret;
    }
    /**
     * @returns {Float32Array}
     */
    ys() {
        const ret = wasm.wasmlabelpickresult_ys(this.__wbg_ptr);
        return ret;
    }
}
if (Symbol.dispose) WasmLabelPickResult.prototype[Symbol.dispose] = WasmLabelPickResult.prototype.free;
exports.WasmLabelPickResult = WasmLabelPickResult;

/**
 * Screen-space label picker (roadmap item 60): holds the point coordinates
 * once and projects/occludes/declutters them in one bulk call.
 */
class WasmLabelPicker {
    static __wrap(ptr) {
        const obj = Object.create(WasmLabelPicker.prototype);
        obj.__wbg_ptr = ptr;
        WasmLabelPickerFinalization.register(obj, obj.__wbg_ptr, obj);
        return obj;
    }
    __destroy_into_raw() {
        const ptr = this.__wbg_ptr;
        this.__wbg_ptr = 0;
        WasmLabelPickerFinalization.unregister(this);
        return ptr;
    }
    free() {
        const ptr = this.__destroy_into_raw();
        wasm.__wbg_wasmlabelpicker_free(ptr, 0);
    }
    /**
     * @param {Float32Array | number[]} values
     */
    appendPoints(values) {
        const ptr0 = passArrayF32ToWasm0(values, wasm.__wbindgen_malloc);
        const len0 = WASM_VECTOR_LEN;
        wasm.wasmlabelpicker_appendPoints(this.__wbg_ptr, ptr0, len0);
    }
    /**
     * @param {Float32Array | number[]} points
     */
    constructor(points) {
        const ptr0 = passArrayF32ToWasm0(points, wasm.__wbindgen_malloc);
        const len0 = WASM_VECTOR_LEN;
        const ret = wasm.wasmlabelpicker_new(ptr0, len0);
        this.__wbg_ptr = ret;
        WasmLabelPickerFinalization.register(this, this.__wbg_ptr, this);
        return this;
    }
    /**
     * @param {Float64Array | number[]} matrix
     * @param {number} left
     * @param {number} top
     * @param {number} width
     * @param {number} height
     * @param {number} max_labels
     * @param {number} cell
     * @param {boolean} nearest_first
     * @param {Uint8Array | number[]} texels
     * @param {number} depth_width
     * @param {number} depth_height
     * @param {number} depth_scale
     * @param {number} depth_css_height
     * @param {number} eps
     * @returns {WasmLabelPickResult}
     */
    pick(matrix, left, top, width, height, max_labels, cell, nearest_first, texels, depth_width, depth_height, depth_scale, depth_css_height, eps) {
        const val3 = +left;
        const val4 = +top;
        const val5 = +width;
        const val6 = +height;
        const val7 = +max_labels;
        const val8 = +cell;
        const val9 = +nearest_first;
        const val10 = +depth_width;
        const val11 = +depth_height;
        const val12 = +depth_scale;
        const val13 = +depth_css_height;
        const val14 = +eps;
        let ptr0, len0, ptr1, len1;
        try {
            ptr0 = passArrayF64ToWasm0(matrix, wasm.__wbindgen_malloc);
            len0 = WASM_VECTOR_LEN;
            ptr1 = passArray8ToWasm0(texels, wasm.__wbindgen_malloc);
            len1 = WASM_VECTOR_LEN;
        } catch (e) {
            if (ptr1) { wasm.__wbindgen_free(ptr1, len1 * 1, 1); }
            if (ptr0) { wasm.__wbindgen_free(ptr0, len0 * 8, 8); }
            throw e;
        }
        const ret = wasm.wasmlabelpicker_pick(this.__wbg_ptr, ptr0, len0, val3, val4, val5, val6, val7, val8, val9, ptr1, len1, val10, val11, val12, val13, val14);
        return WasmLabelPickResult.__wrap(ret);
    }
    /**
     * Allocates the point buffer upfront so chunks can be appended during the
     * incremental centroid build, avoiding one large copy in a label pass.
     * @param {number} capacity
     * @returns {WasmLabelPicker}
     */
    static withCapacity(capacity) {
        const ret = wasm.wasmlabelpicker_withCapacity(capacity);
        return WasmLabelPicker.__wrap(ret);
    }
}
if (Symbol.dispose) WasmLabelPicker.prototype[Symbol.dispose] = WasmLabelPicker.prototype.free;
exports.WasmLabelPicker = WasmLabelPicker;

/**
 * Cell-layout builder (roadmap item 87, flat-layout phase): the
 * `buildCellLayout` walk behind `modelToMeshio`, in Rust, exposed as flat
 * typed arrays so TS consumers can group/fill connectivity without
 * materializing per-cell objects. Meta JSON carries per-block kind
 * (KIND_ORDER index), VTK type, stride, count and name; bulk node ids and
 * per-block (entityIds, connectivity) stream in original block order;
 * `finish()` runs the shared `build_layout`.
 */
class WasmLayoutBuilder {
    __destroy_into_raw() {
        const ptr = this.__wbg_ptr;
        this.__wbg_ptr = 0;
        WasmLayoutBuilderFinalization.unregister(this);
        return ptr;
    }
    free() {
        const ptr = this.__destroy_into_raw();
        wasm.__wbg_wasmlayoutbuilder_free(ptr, 0);
    }
    /**
     * @param {Int32Array | number[]} entity_ids
     * @param {Int32Array | number[]} connectivity
     */
    addBlock(entity_ids, connectivity) {
        let ptr0, len0, ptr1, len1;
        try {
            ptr0 = passArray32ToWasm0(entity_ids, wasm.__wbindgen_malloc);
            len0 = WASM_VECTOR_LEN;
            ptr1 = passArray32ToWasm0(connectivity, wasm.__wbindgen_malloc);
            len1 = WASM_VECTOR_LEN;
        } catch (e) {
            if (ptr1) { wasm.__wbindgen_free(ptr1, len1 * 4, 4); }
            if (ptr0) { wasm.__wbindgen_free(ptr0, len0 * 4, 4); }
            throw e;
        }
        wasm.wasmlayoutbuilder_addBlock(this.__wbg_ptr, ptr0, len0, ptr1, len1);
    }
    /**
     * @returns {Int32Array}
     */
    cellBlockIndex() {
        const ret = wasm.wasmlayoutbuilder_cellBlockIndex(this.__wbg_ptr);
        return ret;
    }
    /**
     * @returns {Uint32Array}
     */
    cellNodes() {
        const ret = wasm.wasmlayoutbuilder_cellNodes(this.__wbg_ptr);
        return ret;
    }
    /**
     * @returns {Uint32Array}
     */
    cellOffsets() {
        const ret = wasm.wasmlayoutbuilder_cellOffsets(this.__wbg_ptr);
        return ret;
    }
    /**
     * @returns {Uint32Array}
     */
    cellTypes() {
        const ret = wasm.wasmlayoutbuilder_cellTypes(this.__wbg_ptr);
        return ret;
    }
    /**
     * @returns {Int32Array}
     */
    conditionMapCells() {
        const ret = wasm.wasmlayoutbuilder_conditionMapCells(this.__wbg_ptr);
        return ret;
    }
    /**
     * @returns {Int32Array}
     */
    conditionMapIds() {
        const ret = wasm.wasmlayoutbuilder_conditionMapIds(this.__wbg_ptr);
        return ret;
    }
    /**
     * @returns {Int32Array}
     */
    elementMapCells() {
        const ret = wasm.wasmlayoutbuilder_elementMapCells(this.__wbg_ptr);
        return ret;
    }
    /**
     * @returns {Int32Array}
     */
    elementMapIds() {
        const ret = wasm.wasmlayoutbuilder_elementMapIds(this.__wbg_ptr);
        return ret;
    }
    finish() {
        wasm.wasmlayoutbuilder_finish(this.__wbg_ptr);
    }
    /**
     * @returns {Int32Array}
     */
    geometryMapCells() {
        const ret = wasm.wasmlayoutbuilder_geometryMapCells(this.__wbg_ptr);
        return ret;
    }
    /**
     * @returns {Int32Array}
     */
    geometryMapIds() {
        const ret = wasm.wasmlayoutbuilder_geometryMapIds(this.__wbg_ptr);
        return ret;
    }
    /**
     * @returns {string}
     */
    metaJson() {
        let deferred1_0;
        let deferred1_1;
        try {
            const ret = wasm.wasmlayoutbuilder_metaJson(this.__wbg_ptr);
            deferred1_0 = ret[0];
            deferred1_1 = ret[1];
            return getStringFromWasm0(ret[0], ret[1]);
        } finally {
            wasm.__wbindgen_free(deferred1_0, deferred1_1, 1);
        }
    }
    /**
     * @param {string} meta_json
     */
    constructor(meta_json) {
        const ptr0 = passStringToWasm0(meta_json, wasm.__wbindgen_malloc, wasm.__wbindgen_realloc);
        const len0 = WASM_VECTOR_LEN;
        const ret = wasm.wasmlayoutbuilder_new(ptr0, len0);
        if (ret[2]) {
            throw takeFromExternrefTable0(ret[1]);
        }
        this.__wbg_ptr = ret[0];
        WasmLayoutBuilderFinalization.register(this, this.__wbg_ptr, this);
        return this;
    }
    /**
     * @param {Int32Array | number[]} node_ids
     */
    setNodes(node_ids) {
        const ptr0 = passArray32ToWasm0(node_ids, wasm.__wbindgen_malloc);
        const len0 = WASM_VECTOR_LEN;
        wasm.wasmlayoutbuilder_setNodes(this.__wbg_ptr, ptr0, len0);
    }
}
if (Symbol.dispose) WasmLayoutBuilder.prototype[Symbol.dispose] = WasmLayoutBuilder.prototype.free;
exports.WasmLayoutBuilder = WasmLayoutBuilder;

class WasmLimitCheck {
    __destroy_into_raw() {
        const ptr = this.__wbg_ptr;
        this.__wbg_ptr = 0;
        WasmLimitCheckFinalization.unregister(this);
        return ptr;
    }
    free() {
        const ptr = this.__destroy_into_raw();
        wasm.__wbg_wasmlimitcheck_free(ptr, 0);
    }
    /**
     * @param {number} block_kind
     * @param {number} count
     * @param {number} stride
     * @param {Int32Array | number[]} entity_ids
     * @param {Int32Array | number[]} connectivity
     * @param {Int32Array | number[]} property_ids
     */
    addBlock(block_kind, count, stride, entity_ids, connectivity, property_ids) {
        const val4 = +block_kind;
        const val5 = +count;
        const val6 = +stride;
        let ptr0, len0, ptr1, len1, ptr2, len2;
        try {
            ptr0 = passArray32ToWasm0(entity_ids, wasm.__wbindgen_malloc);
            len0 = WASM_VECTOR_LEN;
            ptr1 = passArray32ToWasm0(connectivity, wasm.__wbindgen_malloc);
            len1 = WASM_VECTOR_LEN;
            ptr2 = passArray32ToWasm0(property_ids, wasm.__wbindgen_malloc);
            len2 = WASM_VECTOR_LEN;
        } catch (e) {
            if (ptr2) { wasm.__wbindgen_free(ptr2, len2 * 4, 4); }
            if (ptr1) { wasm.__wbindgen_free(ptr1, len1 * 4, 4); }
            if (ptr0) { wasm.__wbindgen_free(ptr0, len0 * 4, 4); }
            throw e;
        }
        wasm.wasmlimitcheck_addBlock(this.__wbg_ptr, val4, val5, val6, ptr0, len0, ptr1, len1, ptr2, len2);
    }
    /**
     * @param {number} allow
     * @param {Int32Array | number[]} node_ids
     * @param {Int32Array | number[]} element_ids
     * @param {Int32Array | number[]} condition_ids
     * @param {Int32Array | number[]} geometry_ids
     */
    addSmpAllowable(allow, node_ids, element_ids, condition_ids, geometry_ids) {
        const val5 = +allow;
        let ptr0, len0, ptr1, len1, ptr2, len2, ptr3, len3;
        try {
            ptr0 = passArray32ToWasm0(node_ids, wasm.__wbindgen_malloc);
            len0 = WASM_VECTOR_LEN;
            ptr1 = passArray32ToWasm0(element_ids, wasm.__wbindgen_malloc);
            len1 = WASM_VECTOR_LEN;
            ptr2 = passArray32ToWasm0(condition_ids, wasm.__wbindgen_malloc);
            len2 = WASM_VECTOR_LEN;
            ptr3 = passArray32ToWasm0(geometry_ids, wasm.__wbindgen_malloc);
            len3 = WASM_VECTOR_LEN;
        } catch (e) {
            if (ptr3) { wasm.__wbindgen_free(ptr3, len3 * 4, 4); }
            if (ptr2) { wasm.__wbindgen_free(ptr2, len2 * 4, 4); }
            if (ptr1) { wasm.__wbindgen_free(ptr1, len1 * 4, 4); }
            if (ptr0) { wasm.__wbindgen_free(ptr0, len0 * 4, 4); }
            throw e;
        }
        wasm.wasmlimitcheck_addSmpAllowable(this.__wbg_ptr, val5, ptr0, len0, ptr1, len1, ptr2, len2, ptr3, len3);
    }
    finish() {
        wasm.wasmlimitcheck_finish(this.__wbg_ptr);
    }
    /**
     * @param {string} meta_json
     * @param {Int32Array | number[]} field_ids
     * @param {Float64Array | number[]} field_values
     */
    constructor(meta_json, field_ids, field_values) {
        let ptr0, len0, ptr1, len1, ptr2, len2;
        try {
            ptr0 = passStringToWasm0(meta_json, wasm.__wbindgen_malloc, wasm.__wbindgen_realloc);
            len0 = WASM_VECTOR_LEN;
            ptr1 = passArray32ToWasm0(field_ids, wasm.__wbindgen_malloc);
            len1 = WASM_VECTOR_LEN;
            ptr2 = passArrayF64ToWasm0(field_values, wasm.__wbindgen_malloc);
            len2 = WASM_VECTOR_LEN;
        } catch (e) {
            if (ptr2) { wasm.__wbindgen_free(ptr2, len2 * 8, 8); }
            if (ptr1) { wasm.__wbindgen_free(ptr1, len1 * 4, 4); }
            if (ptr0) { wasm.__wbindgen_free(ptr0, len0 * 1, 1); }
            throw e;
        }
        const ret = wasm.wasmlimitcheck_new(ptr0, len0, ptr1, len1, ptr2, len2);
        if (ret[2]) {
            throw takeFromExternrefTable0(ret[1]);
        }
        this.__wbg_ptr = ret[0];
        WasmLimitCheckFinalization.register(this, this.__wbg_ptr, this);
        return this;
    }
    /**
     * @returns {string}
     */
    resultJson() {
        let deferred1_0;
        let deferred1_1;
        try {
            const ret = wasm.wasmlimitcheck_resultJson(this.__wbg_ptr);
            deferred1_0 = ret[0];
            deferred1_1 = ret[1];
            return getStringFromWasm0(ret[0], ret[1]);
        } finally {
            wasm.__wbindgen_free(deferred1_0, deferred1_1, 1);
        }
    }
    /**
     * @returns {Float64Array}
     */
    safetyFactors() {
        const ret = wasm.wasmlimitcheck_safetyFactors(this.__wbg_ptr);
        return ret;
    }
    /**
     * @returns {Float64Array}
     */
    utilisations() {
        const ret = wasm.wasmlimitcheck_utilisations(this.__wbg_ptr);
        return ret;
    }
}
if (Symbol.dispose) WasmLimitCheck.prototype[Symbol.dispose] = WasmLimitCheck.prototype.free;
exports.WasmLimitCheck = WasmLimitCheck;

class WasmLinearize {
    __destroy_into_raw() {
        const ptr = this.__wbg_ptr;
        this.__wbg_ptr = 0;
        WasmLinearizeFinalization.unregister(this);
        return ptr;
    }
    free() {
        const ptr = this.__destroy_into_raw();
        wasm.__wbg_wasmlinearize_free(ptr, 0);
    }
    /**
     * @param {number} vtk_type
     * @param {number} count
     * @param {number} stride
     * @param {Int32Array | number[]} connectivity
     */
    addBlock(vtk_type, count, stride, connectivity) {
        const val2 = +vtk_type;
        const val3 = +count;
        const val4 = +stride;
        const ptr0 = passArray32ToWasm0(connectivity, wasm.__wbindgen_malloc);
        const len0 = WASM_VECTOR_LEN;
        wasm.wasmlinearize_addBlock(this.__wbg_ptr, val2, val3, val4, ptr0, len0);
    }
    /**
     * @param {number} components
     * @param {Int32Array | number[]} ids
     * @param {Float64Array | number[]} values
     * @param {boolean} has_fixed
     * @param {Uint8Array | number[]} fixed
     */
    addField(components, ids, values, has_fixed, fixed) {
        const val4 = +components;
        const val5 = +has_fixed;
        let ptr0, len0, ptr1, len1, ptr2, len2;
        try {
            ptr0 = passArray32ToWasm0(ids, wasm.__wbindgen_malloc);
            len0 = WASM_VECTOR_LEN;
            ptr1 = passArrayF64ToWasm0(values, wasm.__wbindgen_malloc);
            len1 = WASM_VECTOR_LEN;
            ptr2 = passArray8ToWasm0(fixed, wasm.__wbindgen_malloc);
            len2 = WASM_VECTOR_LEN;
        } catch (e) {
            if (ptr2) { wasm.__wbindgen_free(ptr2, len2 * 1, 1); }
            if (ptr1) { wasm.__wbindgen_free(ptr1, len1 * 8, 8); }
            if (ptr0) { wasm.__wbindgen_free(ptr0, len0 * 4, 4); }
            throw e;
        }
        wasm.wasmlinearize_addField(this.__wbg_ptr, val4, ptr0, len0, ptr1, len1, val5, ptr2, len2);
    }
    /**
     * @param {Int32Array | number[]} node_ids
     */
    addPart(node_ids) {
        const ptr0 = passArray32ToWasm0(node_ids, wasm.__wbindgen_malloc);
        const len0 = WASM_VECTOR_LEN;
        wasm.wasmlinearize_addPart(this.__wbg_ptr, ptr0, len0);
    }
    /**
     * @param {number} index
     * @returns {Int32Array}
     */
    blockConnectivity(index) {
        const ret = wasm.wasmlinearize_blockConnectivity(this.__wbg_ptr, index);
        return ret;
    }
    /**
     * @returns {string}
     */
    constraintsJson() {
        let deferred1_0;
        let deferred1_1;
        try {
            const ret = wasm.wasmlinearize_constraintsJson(this.__wbg_ptr);
            deferred1_0 = ret[0];
            deferred1_1 = ret[1];
            return getStringFromWasm0(ret[0], ret[1]);
        } finally {
            wasm.__wbindgen_free(deferred1_0, deferred1_1, 1);
        }
    }
    /**
     * @returns {Float32Array}
     */
    coords() {
        const ret = wasm.wasmlinearize_coords(this.__wbg_ptr);
        return ret;
    }
    /**
     * @param {number} index
     * @returns {Uint8Array}
     */
    fieldFixed(index) {
        const ret = wasm.wasmlinearize_fieldFixed(this.__wbg_ptr, index);
        return ret;
    }
    /**
     * @param {number} index
     * @returns {Int32Array}
     */
    fieldIds(index) {
        const ret = wasm.wasmlinearize_fieldIds(this.__wbg_ptr, index);
        return ret;
    }
    /**
     * @param {number} index
     * @returns {Float64Array}
     */
    fieldValues(index) {
        const ret = wasm.wasmlinearize_fieldValues(this.__wbg_ptr, index);
        return ret;
    }
    finish() {
        wasm.wasmlinearize_finish(this.__wbg_ptr);
    }
    /**
     * @param {string} meta_json
     * @param {Int32Array | number[]} node_ids
     * @param {Float32Array | number[]} coords
     */
    constructor(meta_json, node_ids, coords) {
        let ptr0, len0, ptr1, len1, ptr2, len2;
        try {
            ptr0 = passStringToWasm0(meta_json, wasm.__wbindgen_malloc, wasm.__wbindgen_realloc);
            len0 = WASM_VECTOR_LEN;
            ptr1 = passArray32ToWasm0(node_ids, wasm.__wbindgen_malloc);
            len1 = WASM_VECTOR_LEN;
            ptr2 = passArrayF32ToWasm0(coords, wasm.__wbindgen_malloc);
            len2 = WASM_VECTOR_LEN;
        } catch (e) {
            if (ptr2) { wasm.__wbindgen_free(ptr2, len2 * 4, 4); }
            if (ptr1) { wasm.__wbindgen_free(ptr1, len1 * 4, 4); }
            if (ptr0) { wasm.__wbindgen_free(ptr0, len0 * 1, 1); }
            throw e;
        }
        const ret = wasm.wasmlinearize_new(ptr0, len0, ptr1, len1, ptr2, len2);
        if (ret[2]) {
            throw takeFromExternrefTable0(ret[1]);
        }
        this.__wbg_ptr = ret[0];
        WasmLinearizeFinalization.register(this, this.__wbg_ptr, this);
        return this;
    }
    /**
     * @returns {Int32Array}
     */
    nodeIds() {
        const ret = wasm.wasmlinearize_nodeIds(this.__wbg_ptr);
        return ret;
    }
    /**
     * @returns {string}
     */
    resultJson() {
        let deferred1_0;
        let deferred1_1;
        try {
            const ret = wasm.wasmlinearize_resultJson(this.__wbg_ptr);
            deferred1_0 = ret[0];
            deferred1_1 = ret[1];
            return getStringFromWasm0(ret[0], ret[1]);
        } finally {
            wasm.__wbindgen_free(deferred1_0, deferred1_1, 1);
        }
    }
    /**
     * @param {string} json
     */
    setConstraints(json) {
        const ptr0 = passStringToWasm0(json, wasm.__wbindgen_malloc, wasm.__wbindgen_realloc);
        const len0 = WASM_VECTOR_LEN;
        wasm.wasmlinearize_setConstraints(this.__wbg_ptr, ptr0, len0);
    }
}
if (Symbol.dispose) WasmLinearize.prototype[Symbol.dispose] = WasmLinearize.prototype.free;
exports.WasmLinearize = WasmLinearize;

class WasmLoadCaseTarget {
    __destroy_into_raw() {
        const ptr = this.__wbg_ptr;
        this.__wbg_ptr = 0;
        WasmLoadCaseTargetFinalization.unregister(this);
        return ptr;
    }
    free() {
        const ptr = this.__destroy_into_raw();
        wasm.__wbg_wasmloadcasetarget_free(ptr, 0);
    }
    /**
     * @param {Int32Array | number[]} ids
     * @param {Float64Array | number[]} values
     * @param {number} factor
     */
    addSource(ids, values, factor) {
        const val3 = +factor;
        let ptr0, len0, ptr1, len1;
        try {
            ptr0 = passArray32ToWasm0(ids, wasm.__wbindgen_malloc);
            len0 = WASM_VECTOR_LEN;
            ptr1 = passArrayF64ToWasm0(values, wasm.__wbindgen_malloc);
            len1 = WASM_VECTOR_LEN;
        } catch (e) {
            if (ptr1) { wasm.__wbindgen_free(ptr1, len1 * 8, 8); }
            if (ptr0) { wasm.__wbindgen_free(ptr0, len0 * 4, 4); }
            throw e;
        }
        wasm.wasmloadcasetarget_addSource(this.__wbg_ptr, ptr0, len0, ptr1, len1, val3);
    }
    finish() {
        wasm.wasmloadcasetarget_finish(this.__wbg_ptr);
    }
    /**
     * @returns {Float64Array}
     */
    governing() {
        const ret = wasm.wasmloadcasetarget_governing(this.__wbg_ptr);
        return ret;
    }
    /**
     * @param {string} meta_json
     * @param {Int32Array | number[]} ref_ids
     */
    constructor(meta_json, ref_ids) {
        let ptr0, len0, ptr1, len1;
        try {
            ptr0 = passStringToWasm0(meta_json, wasm.__wbindgen_malloc, wasm.__wbindgen_realloc);
            len0 = WASM_VECTOR_LEN;
            ptr1 = passArray32ToWasm0(ref_ids, wasm.__wbindgen_malloc);
            len1 = WASM_VECTOR_LEN;
        } catch (e) {
            if (ptr1) { wasm.__wbindgen_free(ptr1, len1 * 4, 4); }
            if (ptr0) { wasm.__wbindgen_free(ptr0, len0 * 1, 1); }
            throw e;
        }
        const ret = wasm.wasmloadcasetarget_new(ptr0, len0, ptr1, len1);
        if (ret[2]) {
            throw takeFromExternrefTable0(ret[1]);
        }
        this.__wbg_ptr = ret[0];
        WasmLoadCaseTargetFinalization.register(this, this.__wbg_ptr, this);
        return this;
    }
    /**
     * @returns {string}
     */
    resultJson() {
        let deferred1_0;
        let deferred1_1;
        try {
            const ret = wasm.wasmloadcasetarget_resultJson(this.__wbg_ptr);
            deferred1_0 = ret[0];
            deferred1_1 = ret[1];
            return getStringFromWasm0(ret[0], ret[1]);
        } finally {
            wasm.__wbindgen_free(deferred1_0, deferred1_1, 1);
        }
    }
    /**
     * @returns {Float64Array}
     */
    values() {
        const ret = wasm.wasmloadcasetarget_values(this.__wbg_ptr);
        return ret;
    }
}
if (Symbol.dispose) WasmLoadCaseTarget.prototype[Symbol.dispose] = WasmLoadCaseTarget.prototype.free;
exports.WasmLoadCaseTarget = WasmLoadCaseTarget;

/**
 * Streaming MDPA parser for `parseMdpaFile` (accepts raw UTF-8 byte chunks or lines).
 */
class WasmMdpaStreamParser {
    __destroy_into_raw() {
        const ptr = this.__wbg_ptr;
        this.__wbg_ptr = 0;
        WasmMdpaStreamParserFinalization.unregister(this);
        return ptr;
    }
    free() {
        const ptr = this.__destroy_into_raw();
        wasm.__wbg_wasmmdpastreamparser_free(ptr, 0);
    }
    /**
     * @param {Uint8Array | number[]} chunk
     */
    feedChunk(chunk) {
        const ptr0 = passArray8ToWasm0(chunk, wasm.__wbindgen_malloc);
        const len0 = WASM_VECTOR_LEN;
        wasm.wasmmdpastreamparser_feedChunk(this.__wbg_ptr, ptr0, len0);
    }
    /**
     * @param {string} line
     */
    feedLine(line) {
        const ptr0 = passStringToWasm0(line, wasm.__wbindgen_malloc, wasm.__wbindgen_realloc);
        const len0 = WASM_VECTOR_LEN;
        wasm.wasmmdpastreamparser_feedLine(this.__wbg_ptr, ptr0, len0);
    }
    /**
     * @returns {WasmParsedMdpa}
     */
    finish() {
        const ret = wasm.wasmmdpastreamparser_finish(this.__wbg_ptr);
        if (ret[2]) {
            throw takeFromExternrefTable0(ret[1]);
        }
        return WasmParsedMdpa.__wrap(ret[0]);
    }
    constructor() {
        const ret = wasm.wasmmdpastreamparser_new();
        this.__wbg_ptr = ret;
        WasmMdpaStreamParserFinalization.register(this, this.__wbg_ptr, this);
        return this;
    }
    /**
     * Bounded geometry snapshot of the cells parsed so far (roadmap item 2):
     * used to send a level-of-detail preview before the full model finishes.
     * @param {number} max_cells
     * @returns {WasmParsedMdpa}
     */
    partialSnapshot(max_cells) {
        const ret = wasm.wasmmdpastreamparser_partialSnapshot(this.__wbg_ptr, max_cells);
        if (ret[2]) {
            throw takeFromExternrefTable0(ret[1]);
        }
        return WasmParsedMdpa.__wrap(ret[0]);
    }
}
if (Symbol.dispose) WasmMdpaStreamParser.prototype[Symbol.dispose] = WasmMdpaStreamParser.prototype.free;
exports.WasmMdpaStreamParser = WasmMdpaStreamParser;

/**
 * Streaming summary scanner (`MdpaSummaryScanner`).
 */
class WasmMdpaSummaryScanner {
    __destroy_into_raw() {
        const ptr = this.__wbg_ptr;
        this.__wbg_ptr = 0;
        WasmMdpaSummaryScannerFinalization.unregister(this);
        return ptr;
    }
    free() {
        const ptr = this.__destroy_into_raw();
        wasm.__wbg_wasmmdpasummaryscanner_free(ptr, 0);
    }
    /**
     * @param {Uint8Array | number[]} chunk
     */
    feedChunk(chunk) {
        const ptr0 = passArray8ToWasm0(chunk, wasm.__wbindgen_malloc);
        const len0 = WASM_VECTOR_LEN;
        wasm.wasmmdpasummaryscanner_feedChunk(this.__wbg_ptr, ptr0, len0);
    }
    /**
     * @param {string} line
     */
    feedLine(line) {
        const ptr0 = passStringToWasm0(line, wasm.__wbindgen_malloc, wasm.__wbindgen_realloc);
        const len0 = WASM_VECTOR_LEN;
        wasm.wasmmdpasummaryscanner_feedLine(this.__wbg_ptr, ptr0, len0);
    }
    /**
     * @returns {string}
     */
    finishJson() {
        let deferred2_0;
        let deferred2_1;
        try {
            const ret = wasm.wasmmdpasummaryscanner_finishJson(this.__wbg_ptr);
            var ptr1 = ret[0];
            var len1 = ret[1];
            if (ret[3]) {
                ptr1 = 0; len1 = 0;
                throw takeFromExternrefTable0(ret[2]);
            }
            deferred2_0 = ptr1;
            deferred2_1 = len1;
            return getStringFromWasm0(ptr1, len1);
        } finally {
            wasm.__wbindgen_free(deferred2_0, deferred2_1, 1);
        }
    }
    constructor() {
        const ret = wasm.wasmmdpasummaryscanner_new();
        this.__wbg_ptr = ret;
        WasmMdpaSummaryScannerFinalization.register(this, this.__wbg_ptr, this);
        return this;
    }
}
if (Symbol.dispose) WasmMdpaSummaryScanner.prototype[Symbol.dispose] = WasmMdpaSummaryScanner.prototype.free;
exports.WasmMdpaSummaryScanner = WasmMdpaSummaryScanner;

/**
 * Builder for serializing an `MdpaModel` to UTF-8 bytes without JSON-encoding numeric arrays.
 */
class WasmMdpaWriter {
    __destroy_into_raw() {
        const ptr = this.__wbg_ptr;
        this.__wbg_ptr = 0;
        WasmMdpaWriterFinalization.unregister(this);
        return ptr;
    }
    free() {
        const ptr = this.__destroy_into_raw();
        wasm.__wbg_wasmmdpawriter_free(ptr, 0);
    }
    /**
     * @param {Int32Array | number[]} entity_ids
     * @param {Int32Array | number[] | null | undefined} property_ids
     * @param {Int32Array | number[]} connectivity
     */
    addBlock(entity_ids, property_ids, connectivity) {
        let ptr0, len0, ptr1, len1, ptr2, len2;
        try {
            ptr0 = passArray32ToWasm0(entity_ids, wasm.__wbindgen_malloc);
            len0 = WASM_VECTOR_LEN;
            ptr1 = isLikeNone(property_ids) ? 0 : passArray32ToWasm0(property_ids, wasm.__wbindgen_malloc);
            len1 = WASM_VECTOR_LEN;
            ptr2 = passArray32ToWasm0(connectivity, wasm.__wbindgen_malloc);
            len2 = WASM_VECTOR_LEN;
        } catch (e) {
            if (ptr2) { wasm.__wbindgen_free(ptr2, len2 * 4, 4); }
            if (ptr1) { wasm.__wbindgen_free(ptr1, len1 * 4, 4); }
            if (ptr0) { wasm.__wbindgen_free(ptr0, len0 * 4, 4); }
            throw e;
        }
        wasm.wasmmdpawriter_addBlock(this.__wbg_ptr, ptr0, len0, ptr1, len1, ptr2, len2);
    }
    /**
     * @param {Int32Array | number[]} ids
     * @param {Float64Array | number[]} values
     * @param {Uint8Array | number[] | null} [fixed]
     */
    addField(ids, values, fixed) {
        let ptr0, len0, ptr1, len1, ptr2, len2;
        try {
            ptr0 = passArray32ToWasm0(ids, wasm.__wbindgen_malloc);
            len0 = WASM_VECTOR_LEN;
            ptr1 = passArrayF64ToWasm0(values, wasm.__wbindgen_malloc);
            len1 = WASM_VECTOR_LEN;
            ptr2 = isLikeNone(fixed) ? 0 : passArray8ToWasm0(fixed, wasm.__wbindgen_malloc);
            len2 = WASM_VECTOR_LEN;
        } catch (e) {
            if (ptr2) { wasm.__wbindgen_free(ptr2, len2 * 1, 1); }
            if (ptr1) { wasm.__wbindgen_free(ptr1, len1 * 8, 8); }
            if (ptr0) { wasm.__wbindgen_free(ptr0, len0 * 4, 4); }
            throw e;
        }
        wasm.wasmmdpawriter_addField(this.__wbg_ptr, ptr0, len0, ptr1, len1, ptr2, len2);
    }
    /**
     * @param {Int32Array | number[]} ids
     */
    addSubpartIds(ids) {
        const ptr0 = passArray32ToWasm0(ids, wasm.__wbindgen_malloc);
        const len0 = WASM_VECTOR_LEN;
        wasm.wasmmdpawriter_addSubpartIds(this.__wbg_ptr, ptr0, len0);
    }
    /**
     * @returns {Uint8Array}
     */
    buildBytes() {
        const ret = wasm.wasmmdpawriter_buildBytes(this.__wbg_ptr);
        return ret;
    }
    /**
     * @param {string} meta_json
     */
    constructor(meta_json) {
        const ptr0 = passStringToWasm0(meta_json, wasm.__wbindgen_malloc, wasm.__wbindgen_realloc);
        const len0 = WASM_VECTOR_LEN;
        const ret = wasm.wasmmdpawriter_new(ptr0, len0);
        if (ret[2]) {
            throw takeFromExternrefTable0(ret[1]);
        }
        this.__wbg_ptr = ret[0];
        WasmMdpaWriterFinalization.register(this, this.__wbg_ptr, this);
        return this;
    }
    /**
     * @param {Int32Array | number[]} node_ids
     * @param {Float32Array | number[]} coords
     */
    setNodes(node_ids, coords) {
        let ptr0, len0, ptr1, len1;
        try {
            ptr0 = passArray32ToWasm0(node_ids, wasm.__wbindgen_malloc);
            len0 = WASM_VECTOR_LEN;
            ptr1 = passArrayF32ToWasm0(coords, wasm.__wbindgen_malloc);
            len1 = WASM_VECTOR_LEN;
        } catch (e) {
            if (ptr1) { wasm.__wbindgen_free(ptr1, len1 * 4, 4); }
            if (ptr0) { wasm.__wbindgen_free(ptr0, len0 * 4, 4); }
            throw e;
        }
        wasm.wasmmdpawriter_setNodes(this.__wbg_ptr, ptr0, len0, ptr1, len1);
    }
}
if (Symbol.dispose) WasmMdpaWriter.prototype[Symbol.dispose] = WasmMdpaWriter.prototype.free;
exports.WasmMdpaWriter = WasmMdpaWriter;

class WasmMergeMesh {
    __destroy_into_raw() {
        const ptr = this.__wbg_ptr;
        this.__wbg_ptr = 0;
        WasmMergeMeshFinalization.unregister(this);
        return ptr;
    }
    free() {
        const ptr = this.__destroy_into_raw();
        wasm.__wbg_wasmmergemesh_free(ptr, 0);
    }
    /**
     * @param {number} kind
     * @param {Int32Array | number[]} entity_ids
     */
    addBaseBlock(kind, entity_ids) {
        const val2 = +kind;
        const ptr0 = passArray32ToWasm0(entity_ids, wasm.__wbindgen_malloc);
        const len0 = WASM_VECTOR_LEN;
        wasm.wasmmergemesh_addBaseBlock(this.__wbg_ptr, val2, ptr0, len0);
    }
    /**
     * @param {Int32Array | number[]} ids
     * @param {Float64Array | number[]} values
     * @param {boolean} has_fixed
     * @param {Uint8Array | number[]} fixed
     */
    addBaseField(ids, values, has_fixed, fixed) {
        const val4 = +has_fixed;
        let ptr0, len0, ptr1, len1, ptr2, len2;
        try {
            ptr0 = passArray32ToWasm0(ids, wasm.__wbindgen_malloc);
            len0 = WASM_VECTOR_LEN;
            ptr1 = passArrayF64ToWasm0(values, wasm.__wbindgen_malloc);
            len1 = WASM_VECTOR_LEN;
            ptr2 = passArray8ToWasm0(fixed, wasm.__wbindgen_malloc);
            len2 = WASM_VECTOR_LEN;
        } catch (e) {
            if (ptr2) { wasm.__wbindgen_free(ptr2, len2 * 1, 1); }
            if (ptr1) { wasm.__wbindgen_free(ptr1, len1 * 8, 8); }
            if (ptr0) { wasm.__wbindgen_free(ptr0, len0 * 4, 4); }
            throw e;
        }
        wasm.wasmmergemesh_addBaseField(this.__wbg_ptr, ptr0, len0, ptr1, len1, val4, ptr2, len2);
    }
    /**
     * @param {Int32Array | number[]} ids
     */
    addGroupConstraintIds(ids) {
        const ptr0 = passArray32ToWasm0(ids, wasm.__wbindgen_malloc);
        const len0 = WASM_VECTOR_LEN;
        wasm.wasmmergemesh_addGroupConstraintIds(this.__wbg_ptr, ptr0, len0);
    }
    /**
     * @param {number} kind
     * @param {Int32Array | number[]} entity_ids
     * @param {Int32Array | number[]} connectivity
     * @param {boolean} has_property_ids
     * @param {Int32Array | number[]} property_ids
     */
    addSourceBlock(kind, entity_ids, connectivity, has_property_ids, property_ids) {
        const val4 = +kind;
        const val5 = +has_property_ids;
        let ptr0, len0, ptr1, len1, ptr2, len2;
        try {
            ptr0 = passArray32ToWasm0(entity_ids, wasm.__wbindgen_malloc);
            len0 = WASM_VECTOR_LEN;
            ptr1 = passArray32ToWasm0(connectivity, wasm.__wbindgen_malloc);
            len1 = WASM_VECTOR_LEN;
            ptr2 = passArray32ToWasm0(property_ids, wasm.__wbindgen_malloc);
            len2 = WASM_VECTOR_LEN;
        } catch (e) {
            if (ptr2) { wasm.__wbindgen_free(ptr2, len2 * 4, 4); }
            if (ptr1) { wasm.__wbindgen_free(ptr1, len1 * 4, 4); }
            if (ptr0) { wasm.__wbindgen_free(ptr0, len0 * 4, 4); }
            throw e;
        }
        wasm.wasmmergemesh_addSourceBlock(this.__wbg_ptr, val4, ptr0, len0, ptr1, len1, val5, ptr2, len2);
    }
    /**
     * @param {number} kind
     * @param {Int32Array | number[]} ids
     * @param {Float64Array | number[]} values
     * @param {boolean} has_fixed
     * @param {Uint8Array | number[]} fixed
     * @param {number} merge_target
     */
    addSourceField(kind, ids, values, has_fixed, fixed, merge_target) {
        const val4 = +kind;
        const val5 = +has_fixed;
        const val6 = +merge_target;
        let ptr0, len0, ptr1, len1, ptr2, len2;
        try {
            ptr0 = passArray32ToWasm0(ids, wasm.__wbindgen_malloc);
            len0 = WASM_VECTOR_LEN;
            ptr1 = passArrayF64ToWasm0(values, wasm.__wbindgen_malloc);
            len1 = WASM_VECTOR_LEN;
            ptr2 = passArray8ToWasm0(fixed, wasm.__wbindgen_malloc);
            len2 = WASM_VECTOR_LEN;
        } catch (e) {
            if (ptr2) { wasm.__wbindgen_free(ptr2, len2 * 1, 1); }
            if (ptr1) { wasm.__wbindgen_free(ptr1, len1 * 8, 8); }
            if (ptr0) { wasm.__wbindgen_free(ptr0, len0 * 4, 4); }
            throw e;
        }
        wasm.wasmmergemesh_addSourceField(this.__wbg_ptr, val4, ptr0, len0, ptr1, len1, val5, ptr2, len2, val6);
    }
    /**
     * @param {Int32Array | number[]} node_ids
     * @param {Float32Array | number[]} coords
     */
    beginSource(node_ids, coords) {
        let ptr0, len0, ptr1, len1;
        try {
            ptr0 = passArray32ToWasm0(node_ids, wasm.__wbindgen_malloc);
            len0 = WASM_VECTOR_LEN;
            ptr1 = passArrayF32ToWasm0(coords, wasm.__wbindgen_malloc);
            len1 = WASM_VECTOR_LEN;
        } catch (e) {
            if (ptr1) { wasm.__wbindgen_free(ptr1, len1 * 4, 4); }
            if (ptr0) { wasm.__wbindgen_free(ptr0, len0 * 4, 4); }
            throw e;
        }
        wasm.wasmmergemesh_beginSource(this.__wbg_ptr, ptr0, len0, ptr1, len1);
    }
    /**
     * @returns {Float64Array}
     */
    boundsMax() {
        const ret = wasm.wasmmergemesh_boundsMax(this.__wbg_ptr);
        return ret;
    }
    /**
     * @returns {Float64Array}
     */
    boundsMin() {
        const ret = wasm.wasmmergemesh_boundsMin(this.__wbg_ptr);
        return ret;
    }
    /**
     * @returns {Float32Array}
     */
    coords() {
        const ret = wasm.wasmmergemesh_coords(this.__wbg_ptr);
        return ret;
    }
    /**
     * @param {boolean} enabled
     */
    enableGroupUnion(enabled) {
        wasm.wasmmergemesh_enableGroupUnion(this.__wbg_ptr, enabled);
    }
    /**
     * @param {number} index
     * @returns {Uint8Array}
     */
    fieldFixed(index) {
        const ret = wasm.wasmmergemesh_fieldFixed(this.__wbg_ptr, index);
        return ret;
    }
    /**
     * @param {number} index
     * @returns {boolean}
     */
    fieldHasFixed(index) {
        const ret = wasm.wasmmergemesh_fieldHasFixed(this.__wbg_ptr, index);
        return ret !== 0;
    }
    /**
     * @param {number} index
     * @returns {Int32Array}
     */
    fieldIds(index) {
        const ret = wasm.wasmmergemesh_fieldIds(this.__wbg_ptr, index);
        return ret;
    }
    /**
     * @param {number} index
     * @returns {Float64Array}
     */
    fieldValues(index) {
        const ret = wasm.wasmmergemesh_fieldValues(this.__wbg_ptr, index);
        return ret;
    }
    finish() {
        wasm.wasmmergemesh_finish(this.__wbg_ptr);
    }
    /**
     * @returns {Int32Array}
     */
    groupConstraintIds() {
        const ret = wasm.wasmmergemesh_groupConstraintIds(this.__wbg_ptr);
        return ret;
    }
    /**
     * @param {number} kind
     * @returns {Int32Array}
     */
    groupKindIds(kind) {
        const ret = wasm.wasmmergemesh_groupKindIds(this.__wbg_ptr, kind);
        return ret;
    }
    /**
     * @returns {Int32Array}
     */
    groupNodeIds() {
        const ret = wasm.wasmmergemesh_groupNodeIds(this.__wbg_ptr);
        return ret;
    }
    /**
     * @returns {Int32Array}
     */
    lastBlockConnectivity() {
        const ret = wasm.wasmmergemesh_lastBlockConnectivity(this.__wbg_ptr);
        return ret;
    }
    /**
     * @returns {Int32Array}
     */
    lastBlockEntityIds() {
        const ret = wasm.wasmmergemesh_lastBlockEntityIds(this.__wbg_ptr);
        return ret;
    }
    /**
     * @returns {Int32Array}
     */
    lastBlockPropertyIds() {
        const ret = wasm.wasmmergemesh_lastBlockPropertyIds(this.__wbg_ptr);
        return ret;
    }
    /**
     * @returns {Int32Array}
     */
    lastPartConditionIds() {
        const ret = wasm.wasmmergemesh_lastPartConditionIds(this.__wbg_ptr);
        return ret;
    }
    /**
     * @returns {Int32Array}
     */
    lastPartConstraintIds() {
        const ret = wasm.wasmmergemesh_lastPartConstraintIds(this.__wbg_ptr);
        return ret;
    }
    /**
     * @returns {Int32Array}
     */
    lastPartElementIds() {
        const ret = wasm.wasmmergemesh_lastPartElementIds(this.__wbg_ptr);
        return ret;
    }
    /**
     * @returns {Int32Array}
     */
    lastPartGeometryIds() {
        const ret = wasm.wasmmergemesh_lastPartGeometryIds(this.__wbg_ptr);
        return ret;
    }
    /**
     * @returns {Int32Array}
     */
    lastPartNodeIds() {
        const ret = wasm.wasmmergemesh_lastPartNodeIds(this.__wbg_ptr);
        return ret;
    }
    /**
     * @param {Int32Array | number[]} base_node_ids
     * @param {Float32Array | number[]} base_coords
     */
    constructor(base_node_ids, base_coords) {
        let ptr0, len0, ptr1, len1;
        try {
            ptr0 = passArray32ToWasm0(base_node_ids, wasm.__wbindgen_malloc);
            len0 = WASM_VECTOR_LEN;
            ptr1 = passArrayF32ToWasm0(base_coords, wasm.__wbindgen_malloc);
            len1 = WASM_VECTOR_LEN;
        } catch (e) {
            if (ptr1) { wasm.__wbindgen_free(ptr1, len1 * 4, 4); }
            if (ptr0) { wasm.__wbindgen_free(ptr0, len0 * 4, 4); }
            throw e;
        }
        const ret = wasm.wasmmergemesh_new(ptr0, len0, ptr1, len1);
        this.__wbg_ptr = ret;
        WasmMergeMeshFinalization.register(this, this.__wbg_ptr, this);
        return this;
    }
    /**
     * @returns {Int32Array}
     */
    nodeIds() {
        const ret = wasm.wasmmergemesh_nodeIds(this.__wbg_ptr);
        return ret;
    }
    /**
     * @param {Int32Array | number[]} node_ids
     * @param {Int32Array | number[]} element_ids
     * @param {Int32Array | number[]} condition_ids
     * @param {Int32Array | number[]} geometry_ids
     * @param {Int32Array | number[]} constraint_ids
     * @param {number} constraint_offset
     */
    offsetPart(node_ids, element_ids, condition_ids, geometry_ids, constraint_ids, constraint_offset) {
        const val6 = +constraint_offset;
        let ptr0, len0, ptr1, len1, ptr2, len2, ptr3, len3, ptr4, len4;
        try {
            ptr0 = passArray32ToWasm0(node_ids, wasm.__wbindgen_malloc);
            len0 = WASM_VECTOR_LEN;
            ptr1 = passArray32ToWasm0(element_ids, wasm.__wbindgen_malloc);
            len1 = WASM_VECTOR_LEN;
            ptr2 = passArray32ToWasm0(condition_ids, wasm.__wbindgen_malloc);
            len2 = WASM_VECTOR_LEN;
            ptr3 = passArray32ToWasm0(geometry_ids, wasm.__wbindgen_malloc);
            len3 = WASM_VECTOR_LEN;
            ptr4 = passArray32ToWasm0(constraint_ids, wasm.__wbindgen_malloc);
            len4 = WASM_VECTOR_LEN;
        } catch (e) {
            if (ptr4) { wasm.__wbindgen_free(ptr4, len4 * 4, 4); }
            if (ptr3) { wasm.__wbindgen_free(ptr3, len3 * 4, 4); }
            if (ptr2) { wasm.__wbindgen_free(ptr2, len2 * 4, 4); }
            if (ptr1) { wasm.__wbindgen_free(ptr1, len1 * 4, 4); }
            if (ptr0) { wasm.__wbindgen_free(ptr0, len0 * 4, 4); }
            throw e;
        }
        wasm.wasmmergemesh_offsetPart(this.__wbg_ptr, ptr0, len0, ptr1, len1, ptr2, len2, ptr3, len3, ptr4, len4, val6);
    }
    /**
     * @param {Int32Array | number[]} from
     * @param {Int32Array | number[]} to
     */
    setPropertyMap(from, to) {
        let ptr0, len0, ptr1, len1;
        try {
            ptr0 = passArray32ToWasm0(from, wasm.__wbindgen_malloc);
            len0 = WASM_VECTOR_LEN;
            ptr1 = passArray32ToWasm0(to, wasm.__wbindgen_malloc);
            len1 = WASM_VECTOR_LEN;
        } catch (e) {
            if (ptr1) { wasm.__wbindgen_free(ptr1, len1 * 4, 4); }
            if (ptr0) { wasm.__wbindgen_free(ptr0, len0 * 4, 4); }
            throw e;
        }
        wasm.wasmmergemesh_setPropertyMap(this.__wbg_ptr, ptr0, len0, ptr1, len1);
    }
    /**
     * @param {number} kind
     * @returns {Int32Array}
     */
    sourceKindIds(kind) {
        const ret = wasm.wasmmergemesh_sourceKindIds(this.__wbg_ptr, kind);
        return ret;
    }
    /**
     * @returns {Int32Array}
     */
    sourceNodeIds() {
        const ret = wasm.wasmmergemesh_sourceNodeIds(this.__wbg_ptr);
        return ret;
    }
    /**
     * @returns {number}
     */
    sourceNodeOffset() {
        const ret = wasm.wasmmergemesh_sourceNodeOffset(this.__wbg_ptr);
        return ret;
    }
    /**
     * @returns {Int32Array}
     */
    sourceUnmappedPropertyIds() {
        const ret = wasm.wasmmergemesh_sourceUnmappedPropertyIds(this.__wbg_ptr);
        return ret;
    }
}
if (Symbol.dispose) WasmMergeMesh.prototype[Symbol.dispose] = WasmMergeMesh.prototype.free;
exports.WasmMergeMesh = WasmMergeMesh;

class WasmMergeNodes {
    __destroy_into_raw() {
        const ptr = this.__wbg_ptr;
        this.__wbg_ptr = 0;
        WasmMergeNodesFinalization.unregister(this);
        return ptr;
    }
    free() {
        const ptr = this.__destroy_into_raw();
        wasm.__wbg_wasmmergenodes_free(ptr, 0);
    }
    /**
     * @param {Int32Array | number[]} connectivity
     */
    addBlock(connectivity) {
        const ptr0 = passArray32ToWasm0(connectivity, wasm.__wbindgen_malloc);
        const len0 = WASM_VECTOR_LEN;
        wasm.wasmmergenodes_addBlock(this.__wbg_ptr, ptr0, len0);
    }
    /**
     * @param {number} components
     * @param {Int32Array | number[]} ids
     * @param {Float64Array | number[]} values
     * @param {boolean} has_fixed
     * @param {Uint8Array | number[]} fixed
     */
    addField(components, ids, values, has_fixed, fixed) {
        const val4 = +components;
        const val5 = +has_fixed;
        let ptr0, len0, ptr1, len1, ptr2, len2;
        try {
            ptr0 = passArray32ToWasm0(ids, wasm.__wbindgen_malloc);
            len0 = WASM_VECTOR_LEN;
            ptr1 = passArrayF64ToWasm0(values, wasm.__wbindgen_malloc);
            len1 = WASM_VECTOR_LEN;
            ptr2 = passArray8ToWasm0(fixed, wasm.__wbindgen_malloc);
            len2 = WASM_VECTOR_LEN;
        } catch (e) {
            if (ptr2) { wasm.__wbindgen_free(ptr2, len2 * 1, 1); }
            if (ptr1) { wasm.__wbindgen_free(ptr1, len1 * 8, 8); }
            if (ptr0) { wasm.__wbindgen_free(ptr0, len0 * 4, 4); }
            throw e;
        }
        wasm.wasmmergenodes_addField(this.__wbg_ptr, val4, ptr0, len0, ptr1, len1, val5, ptr2, len2);
    }
    /**
     * @param {Int32Array | number[]} node_ids
     */
    addPart(node_ids) {
        const ptr0 = passArray32ToWasm0(node_ids, wasm.__wbindgen_malloc);
        const len0 = WASM_VECTOR_LEN;
        wasm.wasmmergenodes_addPart(this.__wbg_ptr, ptr0, len0);
    }
    /**
     * @param {number} index
     * @returns {Int32Array}
     */
    blockConnectivity(index) {
        const ret = wasm.wasmmergenodes_blockConnectivity(this.__wbg_ptr, index);
        return ret;
    }
    /**
     * @returns {string}
     */
    constraintsJson() {
        let deferred1_0;
        let deferred1_1;
        try {
            const ret = wasm.wasmmergenodes_constraintsJson(this.__wbg_ptr);
            deferred1_0 = ret[0];
            deferred1_1 = ret[1];
            return getStringFromWasm0(ret[0], ret[1]);
        } finally {
            wasm.__wbindgen_free(deferred1_0, deferred1_1, 1);
        }
    }
    /**
     * @returns {Float32Array}
     */
    coords() {
        const ret = wasm.wasmmergenodes_coords(this.__wbg_ptr);
        return ret;
    }
    /**
     * @param {number} index
     * @returns {Uint8Array}
     */
    fieldFixed(index) {
        const ret = wasm.wasmmergenodes_fieldFixed(this.__wbg_ptr, index);
        return ret;
    }
    /**
     * @param {number} index
     * @returns {Int32Array}
     */
    fieldIds(index) {
        const ret = wasm.wasmmergenodes_fieldIds(this.__wbg_ptr, index);
        return ret;
    }
    /**
     * @param {number} index
     * @returns {Float64Array}
     */
    fieldValues(index) {
        const ret = wasm.wasmmergenodes_fieldValues(this.__wbg_ptr, index);
        return ret;
    }
    finish() {
        wasm.wasmmergenodes_finish(this.__wbg_ptr);
    }
    /**
     * @param {string} meta_json
     * @param {Int32Array | number[]} node_ids
     * @param {Float32Array | number[]} coords
     */
    constructor(meta_json, node_ids, coords) {
        let ptr0, len0, ptr1, len1, ptr2, len2;
        try {
            ptr0 = passStringToWasm0(meta_json, wasm.__wbindgen_malloc, wasm.__wbindgen_realloc);
            len0 = WASM_VECTOR_LEN;
            ptr1 = passArray32ToWasm0(node_ids, wasm.__wbindgen_malloc);
            len1 = WASM_VECTOR_LEN;
            ptr2 = passArrayF32ToWasm0(coords, wasm.__wbindgen_malloc);
            len2 = WASM_VECTOR_LEN;
        } catch (e) {
            if (ptr2) { wasm.__wbindgen_free(ptr2, len2 * 4, 4); }
            if (ptr1) { wasm.__wbindgen_free(ptr1, len1 * 4, 4); }
            if (ptr0) { wasm.__wbindgen_free(ptr0, len0 * 1, 1); }
            throw e;
        }
        const ret = wasm.wasmmergenodes_new(ptr0, len0, ptr1, len1, ptr2, len2);
        if (ret[2]) {
            throw takeFromExternrefTable0(ret[1]);
        }
        this.__wbg_ptr = ret[0];
        WasmMergeNodesFinalization.register(this, this.__wbg_ptr, this);
        return this;
    }
    /**
     * @returns {Int32Array}
     */
    nodeIds() {
        const ret = wasm.wasmmergenodes_nodeIds(this.__wbg_ptr);
        return ret;
    }
    /**
     * @param {number} index
     * @returns {Int32Array}
     */
    partNodeIds(index) {
        const ret = wasm.wasmmergenodes_partNodeIds(this.__wbg_ptr, index);
        return ret;
    }
    /**
     * @returns {string}
     */
    resultJson() {
        let deferred1_0;
        let deferred1_1;
        try {
            const ret = wasm.wasmmergenodes_resultJson(this.__wbg_ptr);
            deferred1_0 = ret[0];
            deferred1_1 = ret[1];
            return getStringFromWasm0(ret[0], ret[1]);
        } finally {
            wasm.__wbindgen_free(deferred1_0, deferred1_1, 1);
        }
    }
    /**
     * @param {string} json
     */
    setConstraints(json) {
        const ptr0 = passStringToWasm0(json, wasm.__wbindgen_malloc, wasm.__wbindgen_realloc);
        const len0 = WASM_VECTOR_LEN;
        wasm.wasmmergenodes_setConstraints(this.__wbg_ptr, ptr0, len0);
    }
}
if (Symbol.dispose) WasmMergeNodes.prototype[Symbol.dispose] = WasmMergeNodes.prototype.free;
exports.WasmMergeNodes = WasmMergeNodes;

class WasmMeshCompare {
    __destroy_into_raw() {
        const ptr = this.__wbg_ptr;
        this.__wbg_ptr = 0;
        WasmMeshCompareFinalization.unregister(this);
        return ptr;
    }
    free() {
        const ptr = this.__destroy_into_raw();
        wasm.__wbg_wasmmeshcompare_free(ptr, 0);
    }
    /**
     * @param {number} side
     * @param {number} index
     * @param {Int32Array | number[]} entity_ids
     * @param {Int32Array | number[]} connectivity
     */
    addBlock(side, index, entity_ids, connectivity) {
        const val3 = +side;
        const val4 = +index;
        let ptr0, len0, ptr1, len1;
        try {
            ptr0 = passArray32ToWasm0(entity_ids, wasm.__wbindgen_malloc);
            len0 = WASM_VECTOR_LEN;
            ptr1 = passArray32ToWasm0(connectivity, wasm.__wbindgen_malloc);
            len1 = WASM_VECTOR_LEN;
        } catch (e) {
            if (ptr1) { wasm.__wbindgen_free(ptr1, len1 * 4, 4); }
            if (ptr0) { wasm.__wbindgen_free(ptr0, len0 * 4, 4); }
            throw e;
        }
        wasm.wasmmeshcompare_addBlock(this.__wbg_ptr, val3, val4, ptr0, len0, ptr1, len1);
    }
    /**
     * @param {number} side
     * @param {number} index
     * @param {Int32Array | number[]} node_ids
     * @param {Int32Array | number[]} element_ids
     * @param {Int32Array | number[]} condition_ids
     * @param {Int32Array | number[]} geometry_ids
     * @param {Int32Array | number[]} constraint_ids
     */
    addPart(side, index, node_ids, element_ids, condition_ids, geometry_ids, constraint_ids) {
        const val6 = +side;
        const val7 = +index;
        let ptr0, len0, ptr1, len1, ptr2, len2, ptr3, len3, ptr4, len4;
        try {
            ptr0 = passArray32ToWasm0(node_ids, wasm.__wbindgen_malloc);
            len0 = WASM_VECTOR_LEN;
            ptr1 = passArray32ToWasm0(element_ids, wasm.__wbindgen_malloc);
            len1 = WASM_VECTOR_LEN;
            ptr2 = passArray32ToWasm0(condition_ids, wasm.__wbindgen_malloc);
            len2 = WASM_VECTOR_LEN;
            ptr3 = passArray32ToWasm0(geometry_ids, wasm.__wbindgen_malloc);
            len3 = WASM_VECTOR_LEN;
            ptr4 = passArray32ToWasm0(constraint_ids, wasm.__wbindgen_malloc);
            len4 = WASM_VECTOR_LEN;
        } catch (e) {
            if (ptr4) { wasm.__wbindgen_free(ptr4, len4 * 4, 4); }
            if (ptr3) { wasm.__wbindgen_free(ptr3, len3 * 4, 4); }
            if (ptr2) { wasm.__wbindgen_free(ptr2, len2 * 4, 4); }
            if (ptr1) { wasm.__wbindgen_free(ptr1, len1 * 4, 4); }
            if (ptr0) { wasm.__wbindgen_free(ptr0, len0 * 4, 4); }
            throw e;
        }
        wasm.wasmmeshcompare_addPart(this.__wbg_ptr, val6, val7, ptr0, len0, ptr1, len1, ptr2, len2, ptr3, len3, ptr4, len4);
    }
    finish() {
        wasm.wasmmeshcompare_finish(this.__wbg_ptr);
    }
    /**
     * @param {string} meta_json
     * @param {Int32Array | number[]} a_node_ids
     * @param {Float32Array | number[]} a_coords
     * @param {Int32Array | number[]} b_node_ids
     * @param {Float32Array | number[]} b_coords
     * @param {number} atol
     * @param {number} rtol
     */
    constructor(meta_json, a_node_ids, a_coords, b_node_ids, b_coords, atol, rtol) {
        const val6 = +atol;
        const val7 = +rtol;
        let ptr0, len0, ptr1, len1, ptr2, len2, ptr3, len3, ptr4, len4;
        try {
            ptr0 = passStringToWasm0(meta_json, wasm.__wbindgen_malloc, wasm.__wbindgen_realloc);
            len0 = WASM_VECTOR_LEN;
            ptr1 = passArray32ToWasm0(a_node_ids, wasm.__wbindgen_malloc);
            len1 = WASM_VECTOR_LEN;
            ptr2 = passArrayF32ToWasm0(a_coords, wasm.__wbindgen_malloc);
            len2 = WASM_VECTOR_LEN;
            ptr3 = passArray32ToWasm0(b_node_ids, wasm.__wbindgen_malloc);
            len3 = WASM_VECTOR_LEN;
            ptr4 = passArrayF32ToWasm0(b_coords, wasm.__wbindgen_malloc);
            len4 = WASM_VECTOR_LEN;
        } catch (e) {
            if (ptr4) { wasm.__wbindgen_free(ptr4, len4 * 4, 4); }
            if (ptr3) { wasm.__wbindgen_free(ptr3, len3 * 4, 4); }
            if (ptr2) { wasm.__wbindgen_free(ptr2, len2 * 4, 4); }
            if (ptr1) { wasm.__wbindgen_free(ptr1, len1 * 4, 4); }
            if (ptr0) { wasm.__wbindgen_free(ptr0, len0 * 1, 1); }
            throw e;
        }
        const ret = wasm.wasmmeshcompare_new(ptr0, len0, ptr1, len1, ptr2, len2, ptr3, len3, ptr4, len4, val6, val7);
        if (ret[2]) {
            throw takeFromExternrefTable0(ret[1]);
        }
        this.__wbg_ptr = ret[0];
        WasmMeshCompareFinalization.register(this, this.__wbg_ptr, this);
        return this;
    }
    /**
     * @returns {string}
     */
    resultJson() {
        let deferred1_0;
        let deferred1_1;
        try {
            const ret = wasm.wasmmeshcompare_resultJson(this.__wbg_ptr);
            deferred1_0 = ret[0];
            deferred1_1 = ret[1];
            return getStringFromWasm0(ret[0], ret[1]);
        } finally {
            wasm.__wbindgen_free(deferred1_0, deferred1_1, 1);
        }
    }
}
if (Symbol.dispose) WasmMeshCompare.prototype[Symbol.dispose] = WasmMeshCompare.prototype.free;
exports.WasmMeshCompare = WasmMeshCompare;

class WasmMeshNormals {
    __destroy_into_raw() {
        const ptr = this.__wbg_ptr;
        this.__wbg_ptr = 0;
        WasmMeshNormalsFinalization.unregister(this);
        return ptr;
    }
    free() {
        const ptr = this.__destroy_into_raw();
        wasm.__wbg_wasmmeshnormals_free(ptr, 0);
    }
    /**
     * @param {number} vtk_type
     * @param {number} count
     * @param {number} stride
     * @param {Int32Array | number[]} entity_ids
     * @param {Int32Array | number[]} connectivity
     */
    addBlock(vtk_type, count, stride, entity_ids, connectivity) {
        const val3 = +vtk_type;
        const val4 = +count;
        const val5 = +stride;
        let ptr0, len0, ptr1, len1;
        try {
            ptr0 = passArray32ToWasm0(entity_ids, wasm.__wbindgen_malloc);
            len0 = WASM_VECTOR_LEN;
            ptr1 = passArray32ToWasm0(connectivity, wasm.__wbindgen_malloc);
            len1 = WASM_VECTOR_LEN;
        } catch (e) {
            if (ptr1) { wasm.__wbindgen_free(ptr1, len1 * 4, 4); }
            if (ptr0) { wasm.__wbindgen_free(ptr0, len0 * 4, 4); }
            throw e;
        }
        wasm.wasmmeshnormals_addBlock(this.__wbg_ptr, val3, val4, val5, ptr0, len0, ptr1, len1);
    }
    /**
     * @returns {Float64Array}
     */
    centroids() {
        const ret = wasm.wasmmeshnormals_centroids(this.__wbg_ptr);
        return ret;
    }
    finish() {
        wasm.wasmmeshnormals_finish(this.__wbg_ptr);
    }
    /**
     * @returns {Int32Array}
     */
    inconsistentIds() {
        const ret = wasm.wasmmeshnormals_inconsistentIds(this.__wbg_ptr);
        return ret;
    }
    /**
     * @param {Int32Array | number[]} node_ids
     * @param {Float32Array | number[]} coords
     */
    constructor(node_ids, coords) {
        let ptr0, len0, ptr1, len1;
        try {
            ptr0 = passArray32ToWasm0(node_ids, wasm.__wbindgen_malloc);
            len0 = WASM_VECTOR_LEN;
            ptr1 = passArrayF32ToWasm0(coords, wasm.__wbindgen_malloc);
            len1 = WASM_VECTOR_LEN;
        } catch (e) {
            if (ptr1) { wasm.__wbindgen_free(ptr1, len1 * 4, 4); }
            if (ptr0) { wasm.__wbindgen_free(ptr0, len0 * 4, 4); }
            throw e;
        }
        const ret = wasm.wasmmeshnormals_new(ptr0, len0, ptr1, len1);
        this.__wbg_ptr = ret;
        WasmMeshNormalsFinalization.register(this, this.__wbg_ptr, this);
        return this;
    }
    /**
     * @returns {Float64Array}
     */
    normals() {
        const ret = wasm.wasmmeshnormals_normals(this.__wbg_ptr);
        return ret;
    }
    /**
     * @returns {string}
     */
    statsJson() {
        let deferred1_0;
        let deferred1_1;
        try {
            const ret = wasm.wasmmeshnormals_statsJson(this.__wbg_ptr);
            deferred1_0 = ret[0];
            deferred1_1 = ret[1];
            return getStringFromWasm0(ret[0], ret[1]);
        } finally {
            wasm.__wbindgen_free(deferred1_0, deferred1_1, 1);
        }
    }
}
if (Symbol.dispose) WasmMeshNormals.prototype[Symbol.dispose] = WasmMeshNormals.prototype.free;
exports.WasmMeshNormals = WasmMeshNormals;

/**
 * Solver element-quality kernels (Phase 2). One node table, many blocks.
 */
class WasmMetricsMesh {
    __destroy_into_raw() {
        const ptr = this.__wbg_ptr;
        this.__wbg_ptr = 0;
        WasmMetricsMeshFinalization.unregister(this);
        return ptr;
    }
    free() {
        const ptr = this.__destroy_into_raw();
        wasm.__wbg_wasmmetricsmesh_free(ptr, 0);
    }
    /**
     * Six values per cell: scaledJacobian, skewness, warpage, taper, radiusRatio,
     * measure. `NaN` = not applicable.
     * @param {Int32Array | number[]} connectivity
     * @param {number} count
     * @param {number} stride
     * @param {number} shape_id
     * @param {number} need
     * @param {number} decomp_kind
     * @param {Int32Array | number[]} decomp
     * @returns {Float64Array}
     */
    block(connectivity, count, stride, shape_id, need, decomp_kind, decomp) {
        const val3 = +count;
        const val4 = +stride;
        const val5 = +shape_id;
        const val6 = +need;
        const val7 = +decomp_kind;
        let ptr0, len0, ptr1, len1;
        try {
            ptr0 = passArray32ToWasm0(connectivity, wasm.__wbindgen_malloc);
            len0 = WASM_VECTOR_LEN;
            ptr1 = passArray32ToWasm0(decomp, wasm.__wbindgen_malloc);
            len1 = WASM_VECTOR_LEN;
        } catch (e) {
            if (ptr1) { wasm.__wbindgen_free(ptr1, len1 * 4, 4); }
            if (ptr0) { wasm.__wbindgen_free(ptr0, len0 * 4, 4); }
            throw e;
        }
        const ret = wasm.wasmmetricsmesh_block(this.__wbg_ptr, ptr0, len0, val3, val4, val5, val6, val7, ptr1, len1);
        return ret;
    }
    /**
     * @param {Int32Array | number[]} node_ids
     * @param {Float32Array | number[]} coords
     */
    constructor(node_ids, coords) {
        let ptr0, len0, ptr1, len1;
        try {
            ptr0 = passArray32ToWasm0(node_ids, wasm.__wbindgen_malloc);
            len0 = WASM_VECTOR_LEN;
            ptr1 = passArrayF32ToWasm0(coords, wasm.__wbindgen_malloc);
            len1 = WASM_VECTOR_LEN;
        } catch (e) {
            if (ptr1) { wasm.__wbindgen_free(ptr1, len1 * 4, 4); }
            if (ptr0) { wasm.__wbindgen_free(ptr0, len0 * 4, 4); }
            throw e;
        }
        const ret = wasm.wasmmetricsmesh_new(ptr0, len0, ptr1, len1);
        this.__wbg_ptr = ret;
        WasmMetricsMeshFinalization.register(this, this.__wbg_ptr, this);
        return this;
    }
}
if (Symbol.dispose) WasmMetricsMesh.prototype[Symbol.dispose] = WasmMetricsMesh.prototype.free;
exports.WasmMetricsMesh = WasmMetricsMesh;

class WasmModalMass {
    __destroy_into_raw() {
        const ptr = this.__wbg_ptr;
        this.__wbg_ptr = 0;
        WasmModalMassFinalization.unregister(this);
        return ptr;
    }
    free() {
        const ptr = this.__destroy_into_raw();
        wasm.__wbg_wasmmodalmass_free(ptr, 0);
    }
    /**
     * @param {Int32Array | number[]} ids
     * @param {Int32Array | number[]} conn
     * @param {number} stride
     * @param {number} corners
     * @param {Uint32Array | number[]} tets
     * @param {Float64Array | number[]} densities
     * @returns {boolean}
     */
    block(ids, conn, stride, corners, tets, densities) {
        const val5 = +stride;
        const val6 = +corners;
        let ptr0, len0, ptr1, len1, ptr2, len2, ptr3, len3;
        try {
            ptr0 = passArray32ToWasm0(ids, wasm.__wbindgen_malloc);
            len0 = WASM_VECTOR_LEN;
            ptr1 = passArray32ToWasm0(conn, wasm.__wbindgen_malloc);
            len1 = WASM_VECTOR_LEN;
            ptr2 = passArray32ToWasm0(tets, wasm.__wbindgen_malloc);
            len2 = WASM_VECTOR_LEN;
            ptr3 = passArrayF64ToWasm0(densities, wasm.__wbindgen_malloc);
            len3 = WASM_VECTOR_LEN;
        } catch (e) {
            if (ptr3) { wasm.__wbindgen_free(ptr3, len3 * 8, 8); }
            if (ptr2) { wasm.__wbindgen_free(ptr2, len2 * 4, 4); }
            if (ptr1) { wasm.__wbindgen_free(ptr1, len1 * 4, 4); }
            if (ptr0) { wasm.__wbindgen_free(ptr0, len0 * 4, 4); }
            throw e;
        }
        const ret = wasm.wasmmodalmass_block(this.__wbg_ptr, ptr0, len0, ptr1, len1, val5, val6, ptr2, len2, ptr3, len3);
        return ret !== 0;
    }
    /**
     * @returns {Float64Array}
     */
    entries() {
        const ret = wasm.wasmmodalmass_entries(this.__wbg_ptr);
        var v1 = getArrayF64FromWasm0(ret[0], ret[1]).slice();
        wasm.__wbindgen_free(ret[0], ret[1] * 8, 8);
        return v1;
    }
    /**
     * @returns {number}
     */
    finish() {
        const ret = wasm.wasmmodalmass_finish(this.__wbg_ptr);
        return ret;
    }
    /**
     * @param {Int32Array | number[]} ids
     * @param {Float32Array | number[]} coords
     * @param {number} count
     * @param {boolean} record_order
     */
    constructor(ids, coords, count, record_order) {
        const val3 = +count;
        const val4 = +record_order;
        let ptr0, len0, ptr1, len1;
        try {
            ptr0 = passArray32ToWasm0(ids, wasm.__wbindgen_malloc);
            len0 = WASM_VECTOR_LEN;
            ptr1 = passArrayF32ToWasm0(coords, wasm.__wbindgen_malloc);
            len1 = WASM_VECTOR_LEN;
        } catch (e) {
            if (ptr1) { wasm.__wbindgen_free(ptr1, len1 * 4, 4); }
            if (ptr0) { wasm.__wbindgen_free(ptr0, len0 * 4, 4); }
            throw e;
        }
        const ret = wasm.wasmmodalmass_new(ptr0, len0, ptr1, len1, val3, val4);
        this.__wbg_ptr = ret;
        WasmModalMassFinalization.register(this, this.__wbg_ptr, this);
        return this;
    }
    /**
     * @param {Int32Array | number[]} ids
     * @param {Float64Array | number[]} values
     * @param {number} width
     * @returns {Float64Array}
     */
    project(ids, values, width) {
        const val3 = +width;
        let ptr0, len0, ptr1, len1;
        try {
            ptr0 = passArray32ToWasm0(ids, wasm.__wbindgen_malloc);
            len0 = WASM_VECTOR_LEN;
            ptr1 = passArrayF64ToWasm0(values, wasm.__wbindgen_malloc);
            len1 = WASM_VECTOR_LEN;
        } catch (e) {
            if (ptr1) { wasm.__wbindgen_free(ptr1, len1 * 8, 8); }
            if (ptr0) { wasm.__wbindgen_free(ptr0, len0 * 4, 4); }
            throw e;
        }
        const ret = wasm.wasmmodalmass_project(this.__wbg_ptr, ptr0, len0, ptr1, len1, val3);
        var v4 = getArrayF64FromWasm0(ret[0], ret[1]).slice();
        wasm.__wbindgen_free(ret[0], ret[1] * 8, 8);
        return v4;
    }
}
if (Symbol.dispose) WasmModalMass.prototype[Symbol.dispose] = WasmModalMass.prototype.free;
exports.WasmModalMass = WasmModalMass;

class WasmNodalFieldSample {
    __destroy_into_raw() {
        const ptr = this.__wbg_ptr;
        this.__wbg_ptr = 0;
        WasmNodalFieldSampleFinalization.unregister(this);
        return ptr;
    }
    free() {
        const ptr = this.__destroy_into_raw();
        wasm.__wbg_wasmnodalfieldsample_free(ptr, 0);
    }
    /**
     * @param {number} index
     * @param {Int32Array | number[]} connectivity
     */
    addBlock(index, connectivity) {
        const val2 = +index;
        const ptr0 = passArray32ToWasm0(connectivity, wasm.__wbindgen_malloc);
        const len0 = WASM_VECTOR_LEN;
        wasm.wasmnodalfieldsample_addBlock(this.__wbg_ptr, val2, ptr0, len0);
    }
    /**
     * @returns {Uint8Array}
     */
    covered() {
        const ret = wasm.wasmnodalfieldsample_covered(this.__wbg_ptr);
        return ret;
    }
    /**
     * @returns {string}
     */
    errorMessage() {
        let deferred1_0;
        let deferred1_1;
        try {
            const ret = wasm.wasmnodalfieldsample_errorMessage(this.__wbg_ptr);
            deferred1_0 = ret[0];
            deferred1_1 = ret[1];
            return getStringFromWasm0(ret[0], ret[1]);
        } finally {
            wasm.__wbindgen_free(deferred1_0, deferred1_1, 1);
        }
    }
    finish() {
        wasm.wasmnodalfieldsample_finish(this.__wbg_ptr);
    }
    /**
     * @param {string} meta_json
     * @param {Int32Array | number[]} node_ids
     * @param {Float32Array | number[]} coords
     * @param {Int32Array | number[]} field_ids
     * @param {Float64Array | number[]} field_values
     * @param {Float64Array | number[]} points
     */
    constructor(meta_json, node_ids, coords, field_ids, field_values, points) {
        let ptr0, len0, ptr1, len1, ptr2, len2, ptr3, len3, ptr4, len4, ptr5, len5;
        try {
            ptr0 = passStringToWasm0(meta_json, wasm.__wbindgen_malloc, wasm.__wbindgen_realloc);
            len0 = WASM_VECTOR_LEN;
            ptr1 = passArray32ToWasm0(node_ids, wasm.__wbindgen_malloc);
            len1 = WASM_VECTOR_LEN;
            ptr2 = passArrayF32ToWasm0(coords, wasm.__wbindgen_malloc);
            len2 = WASM_VECTOR_LEN;
            ptr3 = passArray32ToWasm0(field_ids, wasm.__wbindgen_malloc);
            len3 = WASM_VECTOR_LEN;
            ptr4 = passArrayF64ToWasm0(field_values, wasm.__wbindgen_malloc);
            len4 = WASM_VECTOR_LEN;
            ptr5 = passArrayF64ToWasm0(points, wasm.__wbindgen_malloc);
            len5 = WASM_VECTOR_LEN;
        } catch (e) {
            if (ptr5) { wasm.__wbindgen_free(ptr5, len5 * 8, 8); }
            if (ptr4) { wasm.__wbindgen_free(ptr4, len4 * 8, 8); }
            if (ptr3) { wasm.__wbindgen_free(ptr3, len3 * 4, 4); }
            if (ptr2) { wasm.__wbindgen_free(ptr2, len2 * 4, 4); }
            if (ptr1) { wasm.__wbindgen_free(ptr1, len1 * 4, 4); }
            if (ptr0) { wasm.__wbindgen_free(ptr0, len0 * 1, 1); }
            throw e;
        }
        const ret = wasm.wasmnodalfieldsample_new(ptr0, len0, ptr1, len1, ptr2, len2, ptr3, len3, ptr4, len4, ptr5, len5);
        if (ret[2]) {
            throw takeFromExternrefTable0(ret[1]);
        }
        this.__wbg_ptr = ret[0];
        WasmNodalFieldSampleFinalization.register(this, this.__wbg_ptr, this);
        return this;
    }
    /**
     * @returns {Float64Array}
     */
    values() {
        const ret = wasm.wasmnodalfieldsample_values(this.__wbg_ptr);
        return ret;
    }
}
if (Symbol.dispose) WasmNodalFieldSample.prototype[Symbol.dispose] = WasmNodalFieldSample.prototype.free;
exports.WasmNodalFieldSample = WasmNodalFieldSample;

/**
 * OBJ/PLY writer builder (roadmap item 87, OBJ+PLY writer phase): meta JSON
 * in the constructor (blocks pre-classified by TS, PLY scalar field names),
 * bulk arrays streamed in call order, boundary triangles set in bulk.
 */
class WasmObjPlyWriter {
    __destroy_into_raw() {
        const ptr = this.__wbg_ptr;
        this.__wbg_ptr = 0;
        WasmObjPlyWriterFinalization.unregister(this);
        return ptr;
    }
    free() {
        const ptr = this.__destroy_into_raw();
        wasm.__wbg_wasmobjplywriter_free(ptr, 0);
    }
    /**
     * @param {Int32Array | number[]} connectivity
     */
    addBlock(connectivity) {
        const ptr0 = passArray32ToWasm0(connectivity, wasm.__wbindgen_malloc);
        const len0 = WASM_VECTOR_LEN;
        wasm.wasmobjplywriter_addBlock(this.__wbg_ptr, ptr0, len0);
    }
    /**
     * @param {Int32Array | number[]} ids
     * @param {Float64Array | number[]} values
     */
    addField(ids, values) {
        let ptr0, len0, ptr1, len1;
        try {
            ptr0 = passArray32ToWasm0(ids, wasm.__wbindgen_malloc);
            len0 = WASM_VECTOR_LEN;
            ptr1 = passArrayF64ToWasm0(values, wasm.__wbindgen_malloc);
            len1 = WASM_VECTOR_LEN;
        } catch (e) {
            if (ptr1) { wasm.__wbindgen_free(ptr1, len1 * 8, 8); }
            if (ptr0) { wasm.__wbindgen_free(ptr0, len0 * 4, 4); }
            throw e;
        }
        wasm.wasmobjplywriter_addField(this.__wbg_ptr, ptr0, len0, ptr1, len1);
    }
    /**
     * @returns {string}
     */
    buildObj() {
        let deferred1_0;
        let deferred1_1;
        try {
            const ret = wasm.wasmobjplywriter_buildObj(this.__wbg_ptr);
            deferred1_0 = ret[0];
            deferred1_1 = ret[1];
            return getStringFromWasm0(ret[0], ret[1]);
        } finally {
            wasm.__wbindgen_free(deferred1_0, deferred1_1, 1);
        }
    }
    /**
     * @returns {string}
     */
    buildPly() {
        let deferred1_0;
        let deferred1_1;
        try {
            const ret = wasm.wasmobjplywriter_buildPly(this.__wbg_ptr);
            deferred1_0 = ret[0];
            deferred1_1 = ret[1];
            return getStringFromWasm0(ret[0], ret[1]);
        } finally {
            wasm.__wbindgen_free(deferred1_0, deferred1_1, 1);
        }
    }
    /**
     * @param {string} meta_json
     */
    constructor(meta_json) {
        const ptr0 = passStringToWasm0(meta_json, wasm.__wbindgen_malloc, wasm.__wbindgen_realloc);
        const len0 = WASM_VECTOR_LEN;
        const ret = wasm.wasmobjplywriter_new(ptr0, len0);
        if (ret[2]) {
            throw takeFromExternrefTable0(ret[1]);
        }
        this.__wbg_ptr = ret[0];
        WasmObjPlyWriterFinalization.register(this, this.__wbg_ptr, this);
        return this;
    }
    /**
     * @param {Int32Array | number[]} tris
     */
    setBoundaryTris(tris) {
        const ptr0 = passArray32ToWasm0(tris, wasm.__wbindgen_malloc);
        const len0 = WASM_VECTOR_LEN;
        wasm.wasmobjplywriter_setBoundaryTris(this.__wbg_ptr, ptr0, len0);
    }
    /**
     * @param {Int32Array | number[]} node_ids
     * @param {Float32Array | number[]} coords
     */
    setNodes(node_ids, coords) {
        let ptr0, len0, ptr1, len1;
        try {
            ptr0 = passArray32ToWasm0(node_ids, wasm.__wbindgen_malloc);
            len0 = WASM_VECTOR_LEN;
            ptr1 = passArrayF32ToWasm0(coords, wasm.__wbindgen_malloc);
            len1 = WASM_VECTOR_LEN;
        } catch (e) {
            if (ptr1) { wasm.__wbindgen_free(ptr1, len1 * 4, 4); }
            if (ptr0) { wasm.__wbindgen_free(ptr0, len0 * 4, 4); }
            throw e;
        }
        wasm.wasmobjplywriter_setNodes(this.__wbg_ptr, ptr0, len0, ptr1, len1);
    }
}
if (Symbol.dispose) WasmObjPlyWriter.prototype[Symbol.dispose] = WasmObjPlyWriter.prototype.free;
exports.WasmObjPlyWriter = WasmObjPlyWriter;

/**
 * OBJ parse result (roadmap item 87, OBJ phase): staged groups for the
 * shared TypeScript finalizer (`buildBlocksFromOffsets`).
 */
class WasmObjResult {
    static __wrap(ptr) {
        const obj = Object.create(WasmObjResult.prototype);
        obj.__wbg_ptr = ptr;
        WasmObjResultFinalization.register(obj, obj.__wbg_ptr, obj);
        return obj;
    }
    __destroy_into_raw() {
        const ptr = this.__wbg_ptr;
        this.__wbg_ptr = 0;
        WasmObjResultFinalization.unregister(this);
        return ptr;
    }
    free() {
        const ptr = this.__destroy_into_raw();
        wasm.__wbg_wasmobjresult_free(ptr, 0);
    }
    /**
     * @param {number} idx
     * @returns {Int32Array}
     */
    blockConnectivity(idx) {
        const ret = wasm.wasmobjresult_blockConnectivity(this.__wbg_ptr, idx);
        return ret;
    }
    /**
     * @param {number} idx
     * @returns {Int32Array}
     */
    blockEntityIds(idx) {
        const ret = wasm.wasmobjresult_blockEntityIds(this.__wbg_ptr, idx);
        return ret;
    }
    /**
     * @returns {Float32Array}
     */
    coords() {
        const ret = wasm.wasmobjresult_coords(this.__wbg_ptr);
        return ret;
    }
    /**
     * `{blocks: [{name, vtkCellType, stride, count}], diagnostics: [{line, message}]}`.
     * @returns {string}
     */
    metaJson() {
        let deferred1_0;
        let deferred1_1;
        try {
            const ret = wasm.wasmobjresult_metaJson(this.__wbg_ptr);
            deferred1_0 = ret[0];
            deferred1_1 = ret[1];
            return getStringFromWasm0(ret[0], ret[1]);
        } finally {
            wasm.__wbindgen_free(deferred1_0, deferred1_1, 1);
        }
    }
}
if (Symbol.dispose) WasmObjResult.prototype[Symbol.dispose] = WasmObjResult.prototype.free;
exports.WasmObjResult = WasmObjResult;

/**
 * Result of parsing an MDPA document. Holds typed arrays in WASM linear memory
 * until extracted via bulk-copy getters and freed.
 */
class WasmParsedMdpa {
    static __wrap(ptr) {
        const obj = Object.create(WasmParsedMdpa.prototype);
        obj.__wbg_ptr = ptr;
        WasmParsedMdpaFinalization.register(obj, obj.__wbg_ptr, obj);
        return obj;
    }
    __destroy_into_raw() {
        const ptr = this.__wbg_ptr;
        this.__wbg_ptr = 0;
        WasmParsedMdpaFinalization.unregister(this);
        return ptr;
    }
    free() {
        const ptr = this.__destroy_into_raw();
        wasm.__wbg_wasmparsedmdpa_free(ptr, 0);
    }
    /**
     * @param {number} idx
     * @returns {Int32Array}
     */
    blockConnectivity(idx) {
        const ret = wasm.wasmparsedmdpa_blockConnectivity(this.__wbg_ptr, idx);
        return ret;
    }
    /**
     * @param {number} idx
     * @returns {Int32Array}
     */
    blockEntityIds(idx) {
        const ret = wasm.wasmparsedmdpa_blockEntityIds(this.__wbg_ptr, idx);
        return ret;
    }
    /**
     * @param {number} idx
     * @returns {Int32Array | undefined}
     */
    blockPropertyIds(idx) {
        const ret = wasm.wasmparsedmdpa_blockPropertyIds(this.__wbg_ptr, idx);
        return ret;
    }
    /**
     * @returns {Float32Array}
     */
    coords() {
        const ret = wasm.wasmparsedmdpa_coords(this.__wbg_ptr);
        return ret;
    }
    /**
     * @param {number} idx
     * @returns {Uint8Array | undefined}
     */
    fieldFixed(idx) {
        const ret = wasm.wasmparsedmdpa_fieldFixed(this.__wbg_ptr, idx);
        return ret;
    }
    /**
     * @param {number} idx
     * @returns {Int32Array}
     */
    fieldIds(idx) {
        const ret = wasm.wasmparsedmdpa_fieldIds(this.__wbg_ptr, idx);
        return ret;
    }
    /**
     * @param {number} idx
     * @returns {Float64Array}
     */
    fieldValues(idx) {
        const ret = wasm.wasmparsedmdpa_fieldValues(this.__wbg_ptr, idx);
        return ret;
    }
    /**
     * @returns {string}
     */
    metaJson() {
        let deferred2_0;
        let deferred2_1;
        try {
            const ret = wasm.wasmparsedmdpa_metaJson(this.__wbg_ptr);
            var ptr1 = ret[0];
            var len1 = ret[1];
            if (ret[3]) {
                ptr1 = 0; len1 = 0;
                throw takeFromExternrefTable0(ret[2]);
            }
            deferred2_0 = ptr1;
            deferred2_1 = len1;
            return getStringFromWasm0(ptr1, len1);
        } finally {
            wasm.__wbindgen_free(deferred2_0, deferred2_1, 1);
        }
    }
    /**
     * @returns {Int32Array}
     */
    nodeIds() {
        const ret = wasm.wasmparsedmdpa_nodeIds(this.__wbg_ptr);
        return ret;
    }
    /**
     * @param {number} flat_idx
     * @returns {Int32Array}
     */
    subpartIds(flat_idx) {
        const ret = wasm.wasmparsedmdpa_subpartIds(this.__wbg_ptr, flat_idx);
        return ret;
    }
}
if (Symbol.dispose) WasmParsedMdpa.prototype[Symbol.dispose] = WasmParsedMdpa.prototype.free;
exports.WasmParsedMdpa = WasmParsedMdpa;

class WasmPartMeasures {
    __destroy_into_raw() {
        const ptr = this.__wbg_ptr;
        this.__wbg_ptr = 0;
        WasmPartMeasuresFinalization.unregister(this);
        return ptr;
    }
    free() {
        const ptr = this.__destroy_into_raw();
        wasm.__wbg_wasmpartmeasures_free(ptr, 0);
    }
    /**
     * @param {number} kind
     * @param {number} vtk_type
     * @param {number} count
     * @param {number} stride
     * @param {Int32Array | number[]} entity_ids
     * @param {Int32Array | number[]} connectivity
     */
    addBlock(kind, vtk_type, count, stride, entity_ids, connectivity) {
        const val3 = +kind;
        const val4 = +vtk_type;
        const val5 = +count;
        const val6 = +stride;
        let ptr0, len0, ptr1, len1;
        try {
            ptr0 = passArray32ToWasm0(entity_ids, wasm.__wbindgen_malloc);
            len0 = WASM_VECTOR_LEN;
            ptr1 = passArray32ToWasm0(connectivity, wasm.__wbindgen_malloc);
            len1 = WASM_VECTOR_LEN;
        } catch (e) {
            if (ptr1) { wasm.__wbindgen_free(ptr1, len1 * 4, 4); }
            if (ptr0) { wasm.__wbindgen_free(ptr0, len0 * 4, 4); }
            throw e;
        }
        wasm.wasmpartmeasures_addBlock(this.__wbg_ptr, val3, val4, val5, val6, ptr0, len0, ptr1, len1);
    }
    /**
     * @param {number} index
     * @param {Int32Array | number[]} element_ids
     * @param {Int32Array | number[]} condition_ids
     * @param {Int32Array | number[]} geometry_ids
     */
    addPart(index, element_ids, condition_ids, geometry_ids) {
        const val4 = +index;
        let ptr0, len0, ptr1, len1, ptr2, len2;
        try {
            ptr0 = passArray32ToWasm0(element_ids, wasm.__wbindgen_malloc);
            len0 = WASM_VECTOR_LEN;
            ptr1 = passArray32ToWasm0(condition_ids, wasm.__wbindgen_malloc);
            len1 = WASM_VECTOR_LEN;
            ptr2 = passArray32ToWasm0(geometry_ids, wasm.__wbindgen_malloc);
            len2 = WASM_VECTOR_LEN;
        } catch (e) {
            if (ptr2) { wasm.__wbindgen_free(ptr2, len2 * 4, 4); }
            if (ptr1) { wasm.__wbindgen_free(ptr1, len1 * 4, 4); }
            if (ptr0) { wasm.__wbindgen_free(ptr0, len0 * 4, 4); }
            throw e;
        }
        wasm.wasmpartmeasures_addPart(this.__wbg_ptr, val4, ptr0, len0, ptr1, len1, ptr2, len2);
    }
    finish() {
        wasm.wasmpartmeasures_finish(this.__wbg_ptr);
    }
    /**
     * @param {string} meta_json
     * @param {Int32Array | number[]} node_ids
     * @param {Float32Array | number[]} coords
     */
    constructor(meta_json, node_ids, coords) {
        let ptr0, len0, ptr1, len1, ptr2, len2;
        try {
            ptr0 = passStringToWasm0(meta_json, wasm.__wbindgen_malloc, wasm.__wbindgen_realloc);
            len0 = WASM_VECTOR_LEN;
            ptr1 = passArray32ToWasm0(node_ids, wasm.__wbindgen_malloc);
            len1 = WASM_VECTOR_LEN;
            ptr2 = passArrayF32ToWasm0(coords, wasm.__wbindgen_malloc);
            len2 = WASM_VECTOR_LEN;
        } catch (e) {
            if (ptr2) { wasm.__wbindgen_free(ptr2, len2 * 4, 4); }
            if (ptr1) { wasm.__wbindgen_free(ptr1, len1 * 4, 4); }
            if (ptr0) { wasm.__wbindgen_free(ptr0, len0 * 1, 1); }
            throw e;
        }
        const ret = wasm.wasmpartmeasures_new(ptr0, len0, ptr1, len1, ptr2, len2);
        if (ret[2]) {
            throw takeFromExternrefTable0(ret[1]);
        }
        this.__wbg_ptr = ret[0];
        WasmPartMeasuresFinalization.register(this, this.__wbg_ptr, this);
        return this;
    }
    /**
     * @returns {string}
     */
    resultJson() {
        let deferred1_0;
        let deferred1_1;
        try {
            const ret = wasm.wasmpartmeasures_resultJson(this.__wbg_ptr);
            deferred1_0 = ret[0];
            deferred1_1 = ret[1];
            return getStringFromWasm0(ret[0], ret[1]);
        } finally {
            wasm.__wbindgen_free(deferred1_0, deferred1_1, 1);
        }
    }
}
if (Symbol.dispose) WasmPartMeasures.prototype[Symbol.dispose] = WasmPartMeasures.prototype.free;
exports.WasmPartMeasures = WasmPartMeasures;

class WasmParticleTracer {
    __destroy_into_raw() {
        const ptr = this.__wbg_ptr;
        this.__wbg_ptr = 0;
        WasmParticleTracerFinalization.unregister(this);
        return ptr;
    }
    free() {
        const ptr = this.__destroy_into_raw();
        wasm.__wbg_wasmparticletracer_free(ptr, 0);
    }
    /**
     * @param {number} slot
     * @param {number} index
     * @param {Int32Array | number[]} connectivity
     */
    addBlock(slot, index, connectivity) {
        const val2 = +slot;
        const val3 = +index;
        const ptr0 = passArray32ToWasm0(connectivity, wasm.__wbindgen_malloc);
        const len0 = WASM_VECTOR_LEN;
        wasm.wasmparticletracer_addBlock(this.__wbg_ptr, val2, val3, ptr0, len0);
    }
    advanceFrame() {
        wasm.wasmparticletracer_advanceFrame(this.__wbg_ptr);
    }
    /**
     * @param {number} slot
     * @param {number} time
     * @param {Int32Array | number[]} node_ids
     * @param {Float32Array | number[]} coords
     * @param {number} field_components
     * @param {Int32Array | number[]} field_ids
     * @param {Float64Array | number[]} field_values
     * @param {string} blocks_json
     */
    beginFrame(slot, time, node_ids, coords, field_components, field_ids, field_values, blocks_json) {
        const val6 = +slot;
        const val7 = +time;
        const val8 = +field_components;
        let ptr0, len0, ptr1, len1, ptr2, len2, ptr3, len3, ptr4, len4;
        try {
            ptr0 = passArray32ToWasm0(node_ids, wasm.__wbindgen_malloc);
            len0 = WASM_VECTOR_LEN;
            ptr1 = passArrayF32ToWasm0(coords, wasm.__wbindgen_malloc);
            len1 = WASM_VECTOR_LEN;
            ptr2 = passArray32ToWasm0(field_ids, wasm.__wbindgen_malloc);
            len2 = WASM_VECTOR_LEN;
            ptr3 = passArrayF64ToWasm0(field_values, wasm.__wbindgen_malloc);
            len3 = WASM_VECTOR_LEN;
            ptr4 = passStringToWasm0(blocks_json, wasm.__wbindgen_malloc, wasm.__wbindgen_realloc);
            len4 = WASM_VECTOR_LEN;
        } catch (e) {
            if (ptr4) { wasm.__wbindgen_free(ptr4, len4 * 1, 1); }
            if (ptr3) { wasm.__wbindgen_free(ptr3, len3 * 8, 8); }
            if (ptr2) { wasm.__wbindgen_free(ptr2, len2 * 4, 4); }
            if (ptr1) { wasm.__wbindgen_free(ptr1, len1 * 4, 4); }
            if (ptr0) { wasm.__wbindgen_free(ptr0, len0 * 4, 4); }
            throw e;
        }
        wasm.wasmparticletracer_beginFrame(this.__wbg_ptr, val6, val7, ptr0, len0, ptr1, len1, val8, ptr2, len2, ptr3, len3, ptr4, len4);
    }
    collectPathline() {
        wasm.wasmparticletracer_collectPathline(this.__wbg_ptr);
    }
    /**
     * @param {number} last_t
     */
    collectStreakline(last_t) {
        wasm.wasmparticletracer_collectStreakline(this.__wbg_ptr, last_t);
    }
    /**
     * @param {number} slot
     * @returns {string}
     */
    finishFrame(slot) {
        let deferred1_0;
        let deferred1_1;
        try {
            const ret = wasm.wasmparticletracer_finishFrame(this.__wbg_ptr, slot);
            deferred1_0 = ret[0];
            deferred1_1 = ret[1];
            return getStringFromWasm0(ret[0], ret[1]);
        } finally {
            wasm.__wbindgen_free(deferred1_0, deferred1_1, 1);
        }
    }
    /**
     * @param {Float64Array | number[]} seeds
     * @param {number} t0
     */
    initPathline(seeds, t0) {
        const val2 = +t0;
        const ptr0 = passArrayF64ToWasm0(seeds, wasm.__wbindgen_malloc);
        const len0 = WASM_VECTOR_LEN;
        wasm.wasmparticletracer_initPathline(this.__wbg_ptr, ptr0, len0, val2);
    }
    /**
     * @param {Float64Array | number[]} seeds
     * @param {number} t_start
     * @param {number} t_end
     * @param {number} release_count
     */
    initStreakline(seeds, t_start, t_end, release_count) {
        const val2 = +t_start;
        const val3 = +t_end;
        const val4 = +release_count;
        const ptr0 = passArrayF64ToWasm0(seeds, wasm.__wbindgen_malloc);
        const len0 = WASM_VECTOR_LEN;
        wasm.wasmparticletracer_initStreakline(this.__wbg_ptr, ptr0, len0, val2, val3, val4);
    }
    /**
     * @param {number} index
     * @returns {Float64Array}
     */
    lineAge(index) {
        const ret = wasm.wasmparticletracer_lineAge(this.__wbg_ptr, index);
        return ret;
    }
    /**
     * @returns {number}
     */
    lineCount() {
        const ret = wasm.wasmparticletracer_lineCount(this.__wbg_ptr);
        return ret >>> 0;
    }
    /**
     * @param {number} index
     * @returns {Float64Array}
     */
    linePoints(index) {
        const ret = wasm.wasmparticletracer_linePoints(this.__wbg_ptr, index);
        return ret;
    }
    /**
     * @param {number} index
     * @returns {Float64Array}
     */
    lineReleaseTime(index) {
        const ret = wasm.wasmparticletracer_lineReleaseTime(this.__wbg_ptr, index);
        return ret;
    }
    /**
     * @param {number} index
     * @returns {number}
     */
    lineSeedIndex(index) {
        const ret = wasm.wasmparticletracer_lineSeedIndex(this.__wbg_ptr, index);
        return ret;
    }
    /**
     * @param {number} index
     * @returns {Float64Array}
     */
    lineSpeed(index) {
        const ret = wasm.wasmparticletracer_lineSpeed(this.__wbg_ptr, index);
        return ret;
    }
    /**
     * @param {number} index
     * @returns {number}
     */
    lineTermination(index) {
        const ret = wasm.wasmparticletracer_lineTermination(this.__wbg_ptr, index);
        return ret >>> 0;
    }
    /**
     * @param {number} index
     * @returns {Float64Array}
     */
    lineVelocity(index) {
        const ret = wasm.wasmparticletracer_lineVelocity(this.__wbg_ptr, index);
        return ret;
    }
    constructor() {
        const ret = wasm.wasmparticletracer_new();
        this.__wbg_ptr = ret;
        WasmParticleTracerFinalization.register(this, this.__wbg_ptr, this);
        return this;
    }
    /**
     * @param {number} t_cur
     * @param {number} t_next
     * @param {number} dt
     */
    stepPathline(t_cur, t_next, dt) {
        wasm.wasmparticletracer_stepPathline(this.__wbg_ptr, t_cur, t_next, dt);
    }
    /**
     * @param {number} t_cur
     * @param {number} t_next
     * @param {number} dt
     */
    stepStreakline(t_cur, t_next, dt) {
        wasm.wasmparticletracer_stepStreakline(this.__wbg_ptr, t_cur, t_next, dt);
    }
}
if (Symbol.dispose) WasmParticleTracer.prototype[Symbol.dispose] = WasmParticleTracer.prototype.free;
exports.WasmParticleTracer = WasmParticleTracer;

class WasmPlaneCut {
    __destroy_into_raw() {
        const ptr = this.__wbg_ptr;
        this.__wbg_ptr = 0;
        WasmPlaneCutFinalization.unregister(this);
        return ptr;
    }
    free() {
        const ptr = this.__destroy_into_raw();
        wasm.__wbg_wasmplanecut_free(ptr, 0);
    }
    /**
     * @param {number} vtk_type
     * @param {number} count
     * @param {number} stride
     * @param {Int32Array | number[]} entity_ids
     * @param {Int32Array | number[]} connectivity
     */
    addBlock(vtk_type, count, stride, entity_ids, connectivity) {
        const val3 = +vtk_type;
        const val4 = +count;
        const val5 = +stride;
        let ptr0, len0, ptr1, len1;
        try {
            ptr0 = passArray32ToWasm0(entity_ids, wasm.__wbindgen_malloc);
            len0 = WASM_VECTOR_LEN;
            ptr1 = passArray32ToWasm0(connectivity, wasm.__wbindgen_malloc);
            len1 = WASM_VECTOR_LEN;
        } catch (e) {
            if (ptr1) { wasm.__wbindgen_free(ptr1, len1 * 4, 4); }
            if (ptr0) { wasm.__wbindgen_free(ptr0, len0 * 4, 4); }
            throw e;
        }
        wasm.wasmplanecut_addBlock(this.__wbg_ptr, val3, val4, val5, ptr0, len0, ptr1, len1);
    }
    /**
     * @returns {Int32Array}
     */
    cellIds() {
        const ret = wasm.wasmplanecut_cellIds(this.__wbg_ptr);
        return ret;
    }
    /**
     * @returns {Int32Array}
     */
    edgeNodeA() {
        const ret = wasm.wasmplanecut_edgeNodeA(this.__wbg_ptr);
        return ret;
    }
    /**
     * @returns {Int32Array}
     */
    edgeNodeB() {
        const ret = wasm.wasmplanecut_edgeNodeB(this.__wbg_ptr);
        return ret;
    }
    /**
     * @returns {Float32Array}
     */
    edgeT() {
        const ret = wasm.wasmplanecut_edgeT(this.__wbg_ptr);
        return ret;
    }
    finish() {
        wasm.wasmplanecut_finish(this.__wbg_ptr);
    }
    /**
     * @param {string} meta_json
     * @param {Int32Array | number[]} node_ids
     * @param {Float32Array | number[]} coords
     */
    constructor(meta_json, node_ids, coords) {
        let ptr0, len0, ptr1, len1, ptr2, len2;
        try {
            ptr0 = passStringToWasm0(meta_json, wasm.__wbindgen_malloc, wasm.__wbindgen_realloc);
            len0 = WASM_VECTOR_LEN;
            ptr1 = passArray32ToWasm0(node_ids, wasm.__wbindgen_malloc);
            len1 = WASM_VECTOR_LEN;
            ptr2 = passArrayF32ToWasm0(coords, wasm.__wbindgen_malloc);
            len2 = WASM_VECTOR_LEN;
        } catch (e) {
            if (ptr2) { wasm.__wbindgen_free(ptr2, len2 * 4, 4); }
            if (ptr1) { wasm.__wbindgen_free(ptr1, len1 * 4, 4); }
            if (ptr0) { wasm.__wbindgen_free(ptr0, len0 * 1, 1); }
            throw e;
        }
        const ret = wasm.wasmplanecut_new(ptr0, len0, ptr1, len1, ptr2, len2);
        if (ret[2]) {
            throw takeFromExternrefTable0(ret[1]);
        }
        this.__wbg_ptr = ret[0];
        WasmPlaneCutFinalization.register(this, this.__wbg_ptr, this);
        return this;
    }
    /**
     * @returns {Float32Array}
     */
    points() {
        const ret = wasm.wasmplanecut_points(this.__wbg_ptr);
        return ret;
    }
    /**
     * @returns {number}
     */
    polyCount() {
        const ret = wasm.wasmplanecut_polyCount(this.__wbg_ptr);
        return ret >>> 0;
    }
    /**
     * @returns {Uint32Array}
     */
    polys() {
        const ret = wasm.wasmplanecut_polys(this.__wbg_ptr);
        return ret;
    }
}
if (Symbol.dispose) WasmPlaneCut.prototype[Symbol.dispose] = WasmPlaneCut.prototype.free;
exports.WasmPlaneCut = WasmPlaneCut;

class WasmPlyFailure {
    __destroy_into_raw() {
        const ptr = this.__wbg_ptr;
        this.__wbg_ptr = 0;
        WasmPlyFailureFinalization.unregister(this);
        return ptr;
    }
    free() {
        const ptr = this.__destroy_into_raw();
        wasm.__wbg_wasmplyfailure_free(ptr, 0);
    }
    finish() {
        wasm.wasmplyfailure_finish(this.__wbg_ptr);
    }
    /**
     * @param {number} ply
     * @returns {Float64Array}
     */
    maxValues(ply) {
        const ret = wasm.wasmplyfailure_maxValues(this.__wbg_ptr, ply);
        return ret;
    }
    /**
     * @param {string} meta_json
     * @param {Float64Array | number[]} field_values
     */
    constructor(meta_json, field_values) {
        let ptr0, len0, ptr1, len1;
        try {
            ptr0 = passStringToWasm0(meta_json, wasm.__wbindgen_malloc, wasm.__wbindgen_realloc);
            len0 = WASM_VECTOR_LEN;
            ptr1 = passArrayF64ToWasm0(field_values, wasm.__wbindgen_malloc);
            len1 = WASM_VECTOR_LEN;
        } catch (e) {
            if (ptr1) { wasm.__wbindgen_free(ptr1, len1 * 8, 8); }
            if (ptr0) { wasm.__wbindgen_free(ptr0, len0 * 1, 1); }
            throw e;
        }
        const ret = wasm.wasmplyfailure_new(ptr0, len0, ptr1, len1);
        if (ret[2]) {
            throw takeFromExternrefTable0(ret[1]);
        }
        this.__wbg_ptr = ret[0];
        WasmPlyFailureFinalization.register(this, this.__wbg_ptr, this);
        return this;
    }
    /**
     * @param {number} ply
     * @returns {Float64Array}
     */
    reserveValues(ply) {
        const ret = wasm.wasmplyfailure_reserveValues(this.__wbg_ptr, ply);
        return ret;
    }
    /**
     * @param {number} ply
     * @returns {Float64Array}
     */
    twaiwuValues(ply) {
        const ret = wasm.wasmplyfailure_twaiwuValues(this.__wbg_ptr, ply);
        return ret;
    }
}
if (Symbol.dispose) WasmPlyFailure.prototype[Symbol.dispose] = WasmPlyFailure.prototype.free;
exports.WasmPlyFailure = WasmPlyFailure;

/**
 * PLY parse result (roadmap item 87, PLY phase).
 */
class WasmPlyResult {
    static __wrap(ptr) {
        const obj = Object.create(WasmPlyResult.prototype);
        obj.__wbg_ptr = ptr;
        WasmPlyResultFinalization.register(obj, obj.__wbg_ptr, obj);
        return obj;
    }
    __destroy_into_raw() {
        const ptr = this.__wbg_ptr;
        this.__wbg_ptr = 0;
        WasmPlyResultFinalization.unregister(this);
        return ptr;
    }
    free() {
        const ptr = this.__destroy_into_raw();
        wasm.__wbg_wasmplyresult_free(ptr, 0);
    }
    /**
     * @param {number} idx
     * @returns {Int32Array}
     */
    blockConnectivity(idx) {
        const ret = wasm.wasmplyresult_blockConnectivity(this.__wbg_ptr, idx);
        return ret;
    }
    /**
     * @param {number} idx
     * @returns {Int32Array}
     */
    blockEntityIds(idx) {
        const ret = wasm.wasmplyresult_blockEntityIds(this.__wbg_ptr, idx);
        return ret;
    }
    /**
     * @returns {Float32Array}
     */
    coords() {
        const ret = wasm.wasmplyresult_coords(this.__wbg_ptr);
        return ret;
    }
    /**
     * @param {number} idx
     * @returns {Float64Array}
     */
    fieldValues(idx) {
        const ret = wasm.wasmplyresult_fieldValues(this.__wbg_ptr, idx);
        return ret;
    }
    /**
     * `{blocks: [{name, vtkCellType, stride, count}], fields: [{name}], diagnostics: [{line, message}]}`.
     * @returns {string}
     */
    metaJson() {
        let deferred1_0;
        let deferred1_1;
        try {
            const ret = wasm.wasmplyresult_metaJson(this.__wbg_ptr);
            deferred1_0 = ret[0];
            deferred1_1 = ret[1];
            return getStringFromWasm0(ret[0], ret[1]);
        } finally {
            wasm.__wbindgen_free(deferred1_0, deferred1_1, 1);
        }
    }
}
if (Symbol.dispose) WasmPlyResult.prototype[Symbol.dispose] = WasmPlyResult.prototype.free;
exports.WasmPlyResult = WasmPlyResult;

class WasmPolyhedronDecompose {
    __destroy_into_raw() {
        const ptr = this.__wbg_ptr;
        this.__wbg_ptr = 0;
        WasmPolyhedronDecomposeFinalization.unregister(this);
        return ptr;
    }
    free() {
        const ptr = this.__destroy_into_raw();
        wasm.__wbg_wasmpolyhedrondecompose_free(ptr, 0);
    }
    /**
     * @returns {Int32Array}
     */
    addedParentOffsets() {
        const ret = wasm.wasmpolyhedrondecompose_addedParentOffsets(this.__wbg_ptr);
        return ret;
    }
    /**
     * @returns {Int32Array}
     */
    addedParentsFlat() {
        const ret = wasm.wasmpolyhedrondecompose_addedParentsFlat(this.__wbg_ptr);
        return ret;
    }
    /**
     * @returns {Float64Array}
     */
    addedPoints() {
        const ret = wasm.wasmpolyhedrondecompose_addedPoints(this.__wbg_ptr);
        return ret;
    }
    /**
     * @param {Int32Array | number[]} data
     * @param {Int32Array | number[]} face_offsets
     * @param {Int32Array | number[]} cell_offsets
     * @param {Float64Array | number[]} points
     * @param {number} dim
     * @param {number} first_new_index
     */
    constructor(data, face_offsets, cell_offsets, points, dim, first_new_index) {
        const val5 = +dim;
        const val6 = +first_new_index;
        let ptr0, len0, ptr1, len1, ptr2, len2, ptr3, len3;
        try {
            ptr0 = passArray32ToWasm0(data, wasm.__wbindgen_malloc);
            len0 = WASM_VECTOR_LEN;
            ptr1 = passArray32ToWasm0(face_offsets, wasm.__wbindgen_malloc);
            len1 = WASM_VECTOR_LEN;
            ptr2 = passArray32ToWasm0(cell_offsets, wasm.__wbindgen_malloc);
            len2 = WASM_VECTOR_LEN;
            ptr3 = passArrayF64ToWasm0(points, wasm.__wbindgen_malloc);
            len3 = WASM_VECTOR_LEN;
        } catch (e) {
            if (ptr3) { wasm.__wbindgen_free(ptr3, len3 * 8, 8); }
            if (ptr2) { wasm.__wbindgen_free(ptr2, len2 * 4, 4); }
            if (ptr1) { wasm.__wbindgen_free(ptr1, len1 * 4, 4); }
            if (ptr0) { wasm.__wbindgen_free(ptr0, len0 * 4, 4); }
            throw e;
        }
        const ret = wasm.wasmpolyhedrondecompose_new(ptr0, len0, ptr1, len1, ptr2, len2, ptr3, len3, val5, val6);
        this.__wbg_ptr = ret;
        WasmPolyhedronDecomposeFinalization.register(this, this.__wbg_ptr, this);
        return this;
    }
    /**
     * @returns {number}
     */
    skippedRows() {
        const ret = wasm.wasmpolyhedrondecompose_skippedRows(this.__wbg_ptr);
        return ret >>> 0;
    }
    /**
     * @returns {Int32Array}
     */
    tetRow() {
        const ret = wasm.wasmpolyhedrondecompose_tetRow(this.__wbg_ptr);
        return ret;
    }
    /**
     * @returns {Int32Array}
     */
    tets() {
        const ret = wasm.wasmpolyhedrondecompose_tets(this.__wbg_ptr);
        return ret;
    }
}
if (Symbol.dispose) WasmPolyhedronDecompose.prototype[Symbol.dispose] = WasmPolyhedronDecompose.prototype.free;
exports.WasmPolyhedronDecompose = WasmPolyhedronDecompose;

class WasmPredictionCompare {
    __destroy_into_raw() {
        const ptr = this.__wbg_ptr;
        this.__wbg_ptr = 0;
        WasmPredictionCompareFinalization.unregister(this);
        return ptr;
    }
    free() {
        const ptr = this.__destroy_into_raw();
        wasm.__wbg_wasmpredictioncompare_free(ptr, 0);
    }
    /**
     * @param {number} components
     * @param {number} limit
     * @param {Int32Array | number[]} ref_ids
     * @param {Float64Array | number[]} ref_values
     * @param {Int32Array | number[]} pred_ids
     * @param {Float64Array | number[]} pred_values
     */
    constructor(components, limit, ref_ids, ref_values, pred_ids, pred_values) {
        const val5 = +components;
        const val6 = +limit;
        let ptr0, len0, ptr1, len1, ptr2, len2, ptr3, len3;
        try {
            ptr0 = passArray32ToWasm0(ref_ids, wasm.__wbindgen_malloc);
            len0 = WASM_VECTOR_LEN;
            ptr1 = passArrayF64ToWasm0(ref_values, wasm.__wbindgen_malloc);
            len1 = WASM_VECTOR_LEN;
            ptr2 = passArray32ToWasm0(pred_ids, wasm.__wbindgen_malloc);
            len2 = WASM_VECTOR_LEN;
            ptr3 = passArrayF64ToWasm0(pred_values, wasm.__wbindgen_malloc);
            len3 = WASM_VECTOR_LEN;
        } catch (e) {
            if (ptr3) { wasm.__wbindgen_free(ptr3, len3 * 8, 8); }
            if (ptr2) { wasm.__wbindgen_free(ptr2, len2 * 4, 4); }
            if (ptr1) { wasm.__wbindgen_free(ptr1, len1 * 8, 8); }
            if (ptr0) { wasm.__wbindgen_free(ptr0, len0 * 4, 4); }
            throw e;
        }
        const ret = wasm.wasmpredictioncompare_new(val5, val6, ptr0, len0, ptr1, len1, ptr2, len2, ptr3, len3);
        this.__wbg_ptr = ret;
        WasmPredictionCompareFinalization.register(this, this.__wbg_ptr, this);
        return this;
    }
    /**
     * @returns {string}
     */
    resultJson() {
        let deferred1_0;
        let deferred1_1;
        try {
            const ret = wasm.wasmpredictioncompare_resultJson(this.__wbg_ptr);
            deferred1_0 = ret[0];
            deferred1_1 = ret[1];
            return getStringFromWasm0(ret[0], ret[1]);
        } finally {
            wasm.__wbindgen_free(deferred1_0, deferred1_1, 1);
        }
    }
}
if (Symbol.dispose) WasmPredictionCompare.prototype[Symbol.dispose] = WasmPredictionCompare.prototype.free;
exports.WasmPredictionCompare = WasmPredictionCompare;

/**
 * Mid-edge node insertion for linear -> quadratic (roadmap item 87, Phase 3b).
 */
class WasmQuadraticBuilder {
    __destroy_into_raw() {
        const ptr = this.__wbg_ptr;
        this.__wbg_ptr = 0;
        WasmQuadraticBuilderFinalization.unregister(this);
        return ptr;
    }
    free() {
        const ptr = this.__destroy_into_raw();
        wasm.__wbg_wasmquadraticbuilder_free(ptr, 0);
    }
    /**
     * New connectivity (corners then mid-edge ids), or `undefined` when the
     * cell type has no quadratic counterpart.
     * @param {number} vtk_type
     * @param {Int32Array | number[]} connectivity
     * @param {number} count
     * @param {number} stride
     * @returns {Int32Array | undefined}
     */
    convertBlock(vtk_type, connectivity, count, stride) {
        const val2 = +vtk_type;
        const val3 = +count;
        const val4 = +stride;
        const ptr0 = passArray32ToWasm0(connectivity, wasm.__wbindgen_malloc);
        const len0 = WASM_VECTOR_LEN;
        const ret = wasm.wasmquadraticbuilder_convertBlock(this.__wbg_ptr, val2, ptr0, len0, val3, val4);
        return ret;
    }
    /**
     * @returns {Float32Array}
     */
    midCoords() {
        const ret = wasm.wasmquadraticbuilder_midCoords(this.__wbg_ptr);
        return ret;
    }
    /**
     * @returns {Int32Array}
     */
    newIds() {
        const ret = wasm.wasmquadraticbuilder_newIds(this.__wbg_ptr);
        return ret;
    }
    /**
     * @param {Int32Array | number[]} node_ids
     * @param {number} node_count
     * @param {Float32Array | number[]} coords
     * @param {number} next_id
     */
    constructor(node_ids, node_count, coords, next_id) {
        const val3 = +node_count;
        const val4 = +next_id;
        let ptr0, len0, ptr1, len1;
        try {
            ptr0 = passArray32ToWasm0(node_ids, wasm.__wbindgen_malloc);
            len0 = WASM_VECTOR_LEN;
            ptr1 = passArrayF32ToWasm0(coords, wasm.__wbindgen_malloc);
            len1 = WASM_VECTOR_LEN;
        } catch (e) {
            if (ptr1) { wasm.__wbindgen_free(ptr1, len1 * 4, 4); }
            if (ptr0) { wasm.__wbindgen_free(ptr0, len0 * 4, 4); }
            throw e;
        }
        const ret = wasm.wasmquadraticbuilder_new(ptr0, len0, val3, ptr1, len1, val4);
        this.__wbg_ptr = ret;
        WasmQuadraticBuilderFinalization.register(this, this.__wbg_ptr, this);
        return this;
    }
    /**
     * @returns {Int32Array}
     */
    parents() {
        const ret = wasm.wasmquadraticbuilder_parents(this.__wbg_ptr);
        return ret;
    }
}
if (Symbol.dispose) WasmQuadraticBuilder.prototype[Symbol.dispose] = WasmQuadraticBuilder.prototype.free;
exports.WasmQuadraticBuilder = WasmQuadraticBuilder;

class WasmRefineSelective {
    __destroy_into_raw() {
        const ptr = this.__wbg_ptr;
        this.__wbg_ptr = 0;
        WasmRefineSelectiveFinalization.unregister(this);
        return ptr;
    }
    free() {
        const ptr = this.__destroy_into_raw();
        wasm.__wbg_wasmrefineselective_free(ptr, 0);
    }
    /**
     * @param {string} kind
     * @param {string} name
     * @param {number} vtk_type
     * @param {number} count
     * @param {number} stride
     * @param {Int32Array | number[]} entity_ids
     * @param {Int32Array | number[]} connectivity
     * @param {boolean} has_property_ids
     * @param {Int32Array | number[]} property_ids
     */
    addBlock(kind, name, vtk_type, count, stride, entity_ids, connectivity, has_property_ids, property_ids) {
        const val6 = +vtk_type;
        const val7 = +count;
        const val8 = +stride;
        const val9 = +has_property_ids;
        let ptr0, len0, ptr1, len1, ptr2, len2, ptr3, len3, ptr4, len4;
        try {
            ptr0 = passStringToWasm0(kind, wasm.__wbindgen_malloc, wasm.__wbindgen_realloc);
            len0 = WASM_VECTOR_LEN;
            ptr1 = passStringToWasm0(name, wasm.__wbindgen_malloc, wasm.__wbindgen_realloc);
            len1 = WASM_VECTOR_LEN;
            ptr2 = passArray32ToWasm0(entity_ids, wasm.__wbindgen_malloc);
            len2 = WASM_VECTOR_LEN;
            ptr3 = passArray32ToWasm0(connectivity, wasm.__wbindgen_malloc);
            len3 = WASM_VECTOR_LEN;
            ptr4 = passArray32ToWasm0(property_ids, wasm.__wbindgen_malloc);
            len4 = WASM_VECTOR_LEN;
        } catch (e) {
            if (ptr4) { wasm.__wbindgen_free(ptr4, len4 * 4, 4); }
            if (ptr3) { wasm.__wbindgen_free(ptr3, len3 * 4, 4); }
            if (ptr2) { wasm.__wbindgen_free(ptr2, len2 * 4, 4); }
            if (ptr1) { wasm.__wbindgen_free(ptr1, len1 * 1, 1); }
            if (ptr0) { wasm.__wbindgen_free(ptr0, len0 * 1, 1); }
            throw e;
        }
        wasm.wasmrefineselective_addBlock(this.__wbg_ptr, ptr0, len0, ptr1, len1, val6, val7, val8, ptr2, len2, ptr3, len3, val9, ptr4, len4);
    }
    /**
     * @param {string} kind
     * @param {string} variable
     * @param {number} components
     * @param {Int32Array | number[]} ids
     * @param {Float64Array | number[]} values
     */
    addField(kind, variable, components, ids, values) {
        const val5 = +components;
        let ptr0, len0, ptr1, len1, ptr2, len2, ptr3, len3;
        try {
            ptr0 = passStringToWasm0(kind, wasm.__wbindgen_malloc, wasm.__wbindgen_realloc);
            len0 = WASM_VECTOR_LEN;
            ptr1 = passStringToWasm0(variable, wasm.__wbindgen_malloc, wasm.__wbindgen_realloc);
            len1 = WASM_VECTOR_LEN;
            ptr2 = passArray32ToWasm0(ids, wasm.__wbindgen_malloc);
            len2 = WASM_VECTOR_LEN;
            ptr3 = passArrayF64ToWasm0(values, wasm.__wbindgen_malloc);
            len3 = WASM_VECTOR_LEN;
        } catch (e) {
            if (ptr3) { wasm.__wbindgen_free(ptr3, len3 * 8, 8); }
            if (ptr2) { wasm.__wbindgen_free(ptr2, len2 * 4, 4); }
            if (ptr1) { wasm.__wbindgen_free(ptr1, len1 * 1, 1); }
            if (ptr0) { wasm.__wbindgen_free(ptr0, len0 * 1, 1); }
            throw e;
        }
        wasm.wasmrefineselective_addField(this.__wbg_ptr, ptr0, len0, ptr1, len1, val5, ptr2, len2, ptr3, len3);
    }
    /**
     * @param {Int32Array | number[]} node_ids
     * @param {Int32Array | number[]} element_ids
     * @param {Int32Array | number[]} condition_ids
     * @param {Int32Array | number[]} geometry_ids
     */
    addPart(node_ids, element_ids, condition_ids, geometry_ids) {
        let ptr0, len0, ptr1, len1, ptr2, len2, ptr3, len3;
        try {
            ptr0 = passArray32ToWasm0(node_ids, wasm.__wbindgen_malloc);
            len0 = WASM_VECTOR_LEN;
            ptr1 = passArray32ToWasm0(element_ids, wasm.__wbindgen_malloc);
            len1 = WASM_VECTOR_LEN;
            ptr2 = passArray32ToWasm0(condition_ids, wasm.__wbindgen_malloc);
            len2 = WASM_VECTOR_LEN;
            ptr3 = passArray32ToWasm0(geometry_ids, wasm.__wbindgen_malloc);
            len3 = WASM_VECTOR_LEN;
        } catch (e) {
            if (ptr3) { wasm.__wbindgen_free(ptr3, len3 * 4, 4); }
            if (ptr2) { wasm.__wbindgen_free(ptr2, len2 * 4, 4); }
            if (ptr1) { wasm.__wbindgen_free(ptr1, len1 * 4, 4); }
            if (ptr0) { wasm.__wbindgen_free(ptr0, len0 * 4, 4); }
            throw e;
        }
        wasm.wasmrefineselective_addPart(this.__wbg_ptr, ptr0, len0, ptr1, len1, ptr2, len2, ptr3, len3);
    }
    /**
     * @param {number} index
     * @returns {Int32Array}
     */
    blockConnectivity(index) {
        const ret = wasm.wasmrefineselective_blockConnectivity(this.__wbg_ptr, index);
        return ret;
    }
    /**
     * @param {number} index
     * @returns {Int32Array}
     */
    blockEntityIds(index) {
        const ret = wasm.wasmrefineselective_blockEntityIds(this.__wbg_ptr, index);
        return ret;
    }
    /**
     * @param {number} index
     * @returns {Int32Array}
     */
    blockPropertyIds(index) {
        const ret = wasm.wasmrefineselective_blockPropertyIds(this.__wbg_ptr, index);
        return ret;
    }
    /**
     * @returns {Float32Array}
     */
    coords() {
        const ret = wasm.wasmrefineselective_coords(this.__wbg_ptr);
        return ret;
    }
    /**
     * @returns {string}
     */
    errorMessage() {
        let deferred1_0;
        let deferred1_1;
        try {
            const ret = wasm.wasmrefineselective_errorMessage(this.__wbg_ptr);
            deferred1_0 = ret[0];
            deferred1_1 = ret[1];
            return getStringFromWasm0(ret[0], ret[1]);
        } finally {
            wasm.__wbindgen_free(deferred1_0, deferred1_1, 1);
        }
    }
    /**
     * @param {number} index
     * @returns {Int32Array}
     */
    fieldIds(index) {
        const ret = wasm.wasmrefineselective_fieldIds(this.__wbg_ptr, index);
        return ret;
    }
    /**
     * @param {number} index
     * @returns {Float64Array}
     */
    fieldValues(index) {
        const ret = wasm.wasmrefineselective_fieldValues(this.__wbg_ptr, index);
        return ret;
    }
    finish() {
        wasm.wasmrefineselective_finish(this.__wbg_ptr);
    }
    /**
     * @param {number} kind_index
     * @returns {Int32Array}
     */
    greenIds(kind_index) {
        const ret = wasm.wasmrefineselective_greenIds(this.__wbg_ptr, kind_index);
        return ret;
    }
    /**
     * @param {string} meta_json
     * @param {Int32Array | number[]} node_ids
     * @param {Float32Array | number[]} coords
     */
    constructor(meta_json, node_ids, coords) {
        let ptr0, len0, ptr1, len1, ptr2, len2;
        try {
            ptr0 = passStringToWasm0(meta_json, wasm.__wbindgen_malloc, wasm.__wbindgen_realloc);
            len0 = WASM_VECTOR_LEN;
            ptr1 = passArray32ToWasm0(node_ids, wasm.__wbindgen_malloc);
            len1 = WASM_VECTOR_LEN;
            ptr2 = passArrayF32ToWasm0(coords, wasm.__wbindgen_malloc);
            len2 = WASM_VECTOR_LEN;
        } catch (e) {
            if (ptr2) { wasm.__wbindgen_free(ptr2, len2 * 4, 4); }
            if (ptr1) { wasm.__wbindgen_free(ptr1, len1 * 4, 4); }
            if (ptr0) { wasm.__wbindgen_free(ptr0, len0 * 1, 1); }
            throw e;
        }
        const ret = wasm.wasmrefineselective_new(ptr0, len0, ptr1, len1, ptr2, len2);
        if (ret[2]) {
            throw takeFromExternrefTable0(ret[1]);
        }
        this.__wbg_ptr = ret[0];
        WasmRefineSelectiveFinalization.register(this, this.__wbg_ptr, this);
        return this;
    }
    /**
     * @param {number} kind_index
     * @returns {Int32Array}
     */
    nextSelected(kind_index) {
        const ret = wasm.wasmrefineselective_nextSelected(this.__wbg_ptr, kind_index);
        return ret;
    }
    /**
     * @returns {Int32Array}
     */
    nodeIds() {
        const ret = wasm.wasmrefineselective_nodeIds(this.__wbg_ptr);
        return ret;
    }
    /**
     * @param {number} index
     * @returns {Int32Array}
     */
    partConditionIds(index) {
        const ret = wasm.wasmrefineselective_partConditionIds(this.__wbg_ptr, index);
        return ret;
    }
    /**
     * @param {number} index
     * @returns {Int32Array}
     */
    partElementIds(index) {
        const ret = wasm.wasmrefineselective_partElementIds(this.__wbg_ptr, index);
        return ret;
    }
    /**
     * @param {number} index
     * @returns {Int32Array}
     */
    partGeometryIds(index) {
        const ret = wasm.wasmrefineselective_partGeometryIds(this.__wbg_ptr, index);
        return ret;
    }
    /**
     * @param {number} index
     * @returns {Int32Array}
     */
    partNodeIds(index) {
        const ret = wasm.wasmrefineselective_partNodeIds(this.__wbg_ptr, index);
        return ret;
    }
    /**
     * @returns {string}
     */
    resultJson() {
        let deferred1_0;
        let deferred1_1;
        try {
            const ret = wasm.wasmrefineselective_resultJson(this.__wbg_ptr);
            deferred1_0 = ret[0];
            deferred1_1 = ret[1];
            return getStringFromWasm0(ret[0], ret[1]);
        } finally {
            wasm.__wbindgen_free(deferred1_0, deferred1_1, 1);
        }
    }
    /**
     * @param {Int32Array | number[]} elements
     * @param {Int32Array | number[]} conditions
     * @param {Int32Array | number[]} geometries
     */
    setSelection(elements, conditions, geometries) {
        let ptr0, len0, ptr1, len1, ptr2, len2;
        try {
            ptr0 = passArray32ToWasm0(elements, wasm.__wbindgen_malloc);
            len0 = WASM_VECTOR_LEN;
            ptr1 = passArray32ToWasm0(conditions, wasm.__wbindgen_malloc);
            len1 = WASM_VECTOR_LEN;
            ptr2 = passArray32ToWasm0(geometries, wasm.__wbindgen_malloc);
            len2 = WASM_VECTOR_LEN;
        } catch (e) {
            if (ptr2) { wasm.__wbindgen_free(ptr2, len2 * 4, 4); }
            if (ptr1) { wasm.__wbindgen_free(ptr1, len1 * 4, 4); }
            if (ptr0) { wasm.__wbindgen_free(ptr0, len0 * 4, 4); }
            throw e;
        }
        wasm.wasmrefineselective_setSelection(this.__wbg_ptr, ptr0, len0, ptr1, len1, ptr2, len2);
    }
}
if (Symbol.dispose) WasmRefineSelective.prototype[Symbol.dispose] = WasmRefineSelective.prototype.free;
exports.WasmRefineSelective = WasmRefineSelective;

class WasmRefineUniform {
    __destroy_into_raw() {
        const ptr = this.__wbg_ptr;
        this.__wbg_ptr = 0;
        WasmRefineUniformFinalization.unregister(this);
        return ptr;
    }
    free() {
        const ptr = this.__destroy_into_raw();
        wasm.__wbg_wasmrefineuniform_free(ptr, 0);
    }
    /**
     * @param {string} kind
     * @param {string} name
     * @param {number} vtk_type
     * @param {number} count
     * @param {number} stride
     * @param {Int32Array | number[]} entity_ids
     * @param {Int32Array | number[]} connectivity
     * @param {boolean} has_property_ids
     * @param {Int32Array | number[]} property_ids
     */
    addBlock(kind, name, vtk_type, count, stride, entity_ids, connectivity, has_property_ids, property_ids) {
        const val6 = +vtk_type;
        const val7 = +count;
        const val8 = +stride;
        const val9 = +has_property_ids;
        let ptr0, len0, ptr1, len1, ptr2, len2, ptr3, len3, ptr4, len4;
        try {
            ptr0 = passStringToWasm0(kind, wasm.__wbindgen_malloc, wasm.__wbindgen_realloc);
            len0 = WASM_VECTOR_LEN;
            ptr1 = passStringToWasm0(name, wasm.__wbindgen_malloc, wasm.__wbindgen_realloc);
            len1 = WASM_VECTOR_LEN;
            ptr2 = passArray32ToWasm0(entity_ids, wasm.__wbindgen_malloc);
            len2 = WASM_VECTOR_LEN;
            ptr3 = passArray32ToWasm0(connectivity, wasm.__wbindgen_malloc);
            len3 = WASM_VECTOR_LEN;
            ptr4 = passArray32ToWasm0(property_ids, wasm.__wbindgen_malloc);
            len4 = WASM_VECTOR_LEN;
        } catch (e) {
            if (ptr4) { wasm.__wbindgen_free(ptr4, len4 * 4, 4); }
            if (ptr3) { wasm.__wbindgen_free(ptr3, len3 * 4, 4); }
            if (ptr2) { wasm.__wbindgen_free(ptr2, len2 * 4, 4); }
            if (ptr1) { wasm.__wbindgen_free(ptr1, len1 * 1, 1); }
            if (ptr0) { wasm.__wbindgen_free(ptr0, len0 * 1, 1); }
            throw e;
        }
        wasm.wasmrefineuniform_addBlock(this.__wbg_ptr, ptr0, len0, ptr1, len1, val6, val7, val8, ptr2, len2, ptr3, len3, val9, ptr4, len4);
    }
    /**
     * @param {string} kind
     * @param {string} variable
     * @param {number} components
     * @param {Int32Array | number[]} ids
     * @param {Float64Array | number[]} values
     */
    addField(kind, variable, components, ids, values) {
        const val5 = +components;
        let ptr0, len0, ptr1, len1, ptr2, len2, ptr3, len3;
        try {
            ptr0 = passStringToWasm0(kind, wasm.__wbindgen_malloc, wasm.__wbindgen_realloc);
            len0 = WASM_VECTOR_LEN;
            ptr1 = passStringToWasm0(variable, wasm.__wbindgen_malloc, wasm.__wbindgen_realloc);
            len1 = WASM_VECTOR_LEN;
            ptr2 = passArray32ToWasm0(ids, wasm.__wbindgen_malloc);
            len2 = WASM_VECTOR_LEN;
            ptr3 = passArrayF64ToWasm0(values, wasm.__wbindgen_malloc);
            len3 = WASM_VECTOR_LEN;
        } catch (e) {
            if (ptr3) { wasm.__wbindgen_free(ptr3, len3 * 8, 8); }
            if (ptr2) { wasm.__wbindgen_free(ptr2, len2 * 4, 4); }
            if (ptr1) { wasm.__wbindgen_free(ptr1, len1 * 1, 1); }
            if (ptr0) { wasm.__wbindgen_free(ptr0, len0 * 1, 1); }
            throw e;
        }
        wasm.wasmrefineuniform_addField(this.__wbg_ptr, ptr0, len0, ptr1, len1, val5, ptr2, len2, ptr3, len3);
    }
    /**
     * @param {Int32Array | number[]} node_ids
     * @param {Int32Array | number[]} element_ids
     * @param {Int32Array | number[]} condition_ids
     * @param {Int32Array | number[]} geometry_ids
     */
    addPart(node_ids, element_ids, condition_ids, geometry_ids) {
        let ptr0, len0, ptr1, len1, ptr2, len2, ptr3, len3;
        try {
            ptr0 = passArray32ToWasm0(node_ids, wasm.__wbindgen_malloc);
            len0 = WASM_VECTOR_LEN;
            ptr1 = passArray32ToWasm0(element_ids, wasm.__wbindgen_malloc);
            len1 = WASM_VECTOR_LEN;
            ptr2 = passArray32ToWasm0(condition_ids, wasm.__wbindgen_malloc);
            len2 = WASM_VECTOR_LEN;
            ptr3 = passArray32ToWasm0(geometry_ids, wasm.__wbindgen_malloc);
            len3 = WASM_VECTOR_LEN;
        } catch (e) {
            if (ptr3) { wasm.__wbindgen_free(ptr3, len3 * 4, 4); }
            if (ptr2) { wasm.__wbindgen_free(ptr2, len2 * 4, 4); }
            if (ptr1) { wasm.__wbindgen_free(ptr1, len1 * 4, 4); }
            if (ptr0) { wasm.__wbindgen_free(ptr0, len0 * 4, 4); }
            throw e;
        }
        wasm.wasmrefineuniform_addPart(this.__wbg_ptr, ptr0, len0, ptr1, len1, ptr2, len2, ptr3, len3);
    }
    /**
     * @param {number} index
     * @returns {Int32Array}
     */
    blockConnectivity(index) {
        const ret = wasm.wasmrefineuniform_blockConnectivity(this.__wbg_ptr, index);
        return ret;
    }
    /**
     * @param {number} index
     * @returns {Int32Array}
     */
    blockEntityIds(index) {
        const ret = wasm.wasmrefineuniform_blockEntityIds(this.__wbg_ptr, index);
        return ret;
    }
    /**
     * @param {number} index
     * @returns {Int32Array}
     */
    blockPropertyIds(index) {
        const ret = wasm.wasmrefineuniform_blockPropertyIds(this.__wbg_ptr, index);
        return ret;
    }
    /**
     * @returns {Float32Array}
     */
    coords() {
        const ret = wasm.wasmrefineuniform_coords(this.__wbg_ptr);
        return ret;
    }
    /**
     * @returns {string}
     */
    errorMessage() {
        let deferred1_0;
        let deferred1_1;
        try {
            const ret = wasm.wasmrefineuniform_errorMessage(this.__wbg_ptr);
            deferred1_0 = ret[0];
            deferred1_1 = ret[1];
            return getStringFromWasm0(ret[0], ret[1]);
        } finally {
            wasm.__wbindgen_free(deferred1_0, deferred1_1, 1);
        }
    }
    /**
     * @param {number} index
     * @returns {Int32Array}
     */
    fieldIds(index) {
        const ret = wasm.wasmrefineuniform_fieldIds(this.__wbg_ptr, index);
        return ret;
    }
    /**
     * @param {number} index
     * @returns {Float64Array}
     */
    fieldValues(index) {
        const ret = wasm.wasmrefineuniform_fieldValues(this.__wbg_ptr, index);
        return ret;
    }
    finish() {
        wasm.wasmrefineuniform_finish(this.__wbg_ptr);
    }
    /**
     * @param {number} kind_index
     * @returns {Int32Array}
     */
    greenIds(kind_index) {
        const ret = wasm.wasmrefineuniform_greenIds(this.__wbg_ptr, kind_index);
        return ret;
    }
    /**
     * @param {string} meta_json
     * @param {Int32Array | number[]} node_ids
     * @param {Float32Array | number[]} coords
     */
    constructor(meta_json, node_ids, coords) {
        let ptr0, len0, ptr1, len1, ptr2, len2;
        try {
            ptr0 = passStringToWasm0(meta_json, wasm.__wbindgen_malloc, wasm.__wbindgen_realloc);
            len0 = WASM_VECTOR_LEN;
            ptr1 = passArray32ToWasm0(node_ids, wasm.__wbindgen_malloc);
            len1 = WASM_VECTOR_LEN;
            ptr2 = passArrayF32ToWasm0(coords, wasm.__wbindgen_malloc);
            len2 = WASM_VECTOR_LEN;
        } catch (e) {
            if (ptr2) { wasm.__wbindgen_free(ptr2, len2 * 4, 4); }
            if (ptr1) { wasm.__wbindgen_free(ptr1, len1 * 4, 4); }
            if (ptr0) { wasm.__wbindgen_free(ptr0, len0 * 1, 1); }
            throw e;
        }
        const ret = wasm.wasmrefineuniform_new(ptr0, len0, ptr1, len1, ptr2, len2);
        if (ret[2]) {
            throw takeFromExternrefTable0(ret[1]);
        }
        this.__wbg_ptr = ret[0];
        WasmRefineUniformFinalization.register(this, this.__wbg_ptr, this);
        return this;
    }
    /**
     * @returns {Int32Array}
     */
    nodeIds() {
        const ret = wasm.wasmrefineuniform_nodeIds(this.__wbg_ptr);
        return ret;
    }
    /**
     * @param {number} index
     * @returns {Int32Array}
     */
    partConditionIds(index) {
        const ret = wasm.wasmrefineuniform_partConditionIds(this.__wbg_ptr, index);
        return ret;
    }
    /**
     * @param {number} index
     * @returns {Int32Array}
     */
    partElementIds(index) {
        const ret = wasm.wasmrefineuniform_partElementIds(this.__wbg_ptr, index);
        return ret;
    }
    /**
     * @param {number} index
     * @returns {Int32Array}
     */
    partGeometryIds(index) {
        const ret = wasm.wasmrefineuniform_partGeometryIds(this.__wbg_ptr, index);
        return ret;
    }
    /**
     * @param {number} index
     * @returns {Int32Array}
     */
    partNodeIds(index) {
        const ret = wasm.wasmrefineuniform_partNodeIds(this.__wbg_ptr, index);
        return ret;
    }
    /**
     * @returns {string}
     */
    resultJson() {
        let deferred1_0;
        let deferred1_1;
        try {
            const ret = wasm.wasmrefineuniform_resultJson(this.__wbg_ptr);
            deferred1_0 = ret[0];
            deferred1_1 = ret[1];
            return getStringFromWasm0(ret[0], ret[1]);
        } finally {
            wasm.__wbindgen_free(deferred1_0, deferred1_1, 1);
        }
    }
}
if (Symbol.dispose) WasmRefineUniform.prototype[Symbol.dispose] = WasmRefineUniform.prototype.free;
exports.WasmRefineUniform = WasmRefineUniform;

class WasmRemeshFields {
    __destroy_into_raw() {
        const ptr = this.__wbg_ptr;
        this.__wbg_ptr = 0;
        WasmRemeshFieldsFinalization.unregister(this);
        return ptr;
    }
    free() {
        const ptr = this.__destroy_into_raw();
        wasm.__wbg_wasmremeshfields_free(ptr, 0);
    }
    /**
     * @param {string} kind
     * @param {string} variable
     * @param {number} components
     * @param {Int32Array | number[]} ids
     * @param {Float64Array | number[]} values
     */
    addField(kind, variable, components, ids, values) {
        const val5 = +components;
        let ptr0, len0, ptr1, len1, ptr2, len2, ptr3, len3;
        try {
            ptr0 = passStringToWasm0(kind, wasm.__wbindgen_malloc, wasm.__wbindgen_realloc);
            len0 = WASM_VECTOR_LEN;
            ptr1 = passStringToWasm0(variable, wasm.__wbindgen_malloc, wasm.__wbindgen_realloc);
            len1 = WASM_VECTOR_LEN;
            ptr2 = passArray32ToWasm0(ids, wasm.__wbindgen_malloc);
            len2 = WASM_VECTOR_LEN;
            ptr3 = passArrayF64ToWasm0(values, wasm.__wbindgen_malloc);
            len3 = WASM_VECTOR_LEN;
        } catch (e) {
            if (ptr3) { wasm.__wbindgen_free(ptr3, len3 * 8, 8); }
            if (ptr2) { wasm.__wbindgen_free(ptr2, len2 * 4, 4); }
            if (ptr1) { wasm.__wbindgen_free(ptr1, len1 * 1, 1); }
            if (ptr0) { wasm.__wbindgen_free(ptr0, len0 * 1, 1); }
            throw e;
        }
        wasm.wasmremeshfields_addField(this.__wbg_ptr, ptr0, len0, ptr1, len1, val5, ptr2, len2, ptr3, len3);
    }
    /**
     * @param {string} kind
     * @param {number} vtk_type
     * @param {number} count
     * @param {number} stride
     * @param {Int32Array | number[]} entity_ids
     * @param {Int32Array | number[]} connectivity
     */
    addSourceBlock(kind, vtk_type, count, stride, entity_ids, connectivity) {
        const val4 = +vtk_type;
        const val5 = +count;
        const val6 = +stride;
        let ptr0, len0, ptr1, len1, ptr2, len2;
        try {
            ptr0 = passStringToWasm0(kind, wasm.__wbindgen_malloc, wasm.__wbindgen_realloc);
            len0 = WASM_VECTOR_LEN;
            ptr1 = passArray32ToWasm0(entity_ids, wasm.__wbindgen_malloc);
            len1 = WASM_VECTOR_LEN;
            ptr2 = passArray32ToWasm0(connectivity, wasm.__wbindgen_malloc);
            len2 = WASM_VECTOR_LEN;
        } catch (e) {
            if (ptr2) { wasm.__wbindgen_free(ptr2, len2 * 4, 4); }
            if (ptr1) { wasm.__wbindgen_free(ptr1, len1 * 4, 4); }
            if (ptr0) { wasm.__wbindgen_free(ptr0, len0 * 1, 1); }
            throw e;
        }
        wasm.wasmremeshfields_addSourceBlock(this.__wbg_ptr, ptr0, len0, val4, val5, val6, ptr1, len1, ptr2, len2);
    }
    /**
     * @param {string} kind
     * @param {number} count
     * @param {number} stride
     * @param {Int32Array | number[]} entity_ids
     * @param {Int32Array | number[]} connectivity
     */
    addTargetBlock(kind, count, stride, entity_ids, connectivity) {
        const val4 = +count;
        const val5 = +stride;
        let ptr0, len0, ptr1, len1, ptr2, len2;
        try {
            ptr0 = passStringToWasm0(kind, wasm.__wbindgen_malloc, wasm.__wbindgen_realloc);
            len0 = WASM_VECTOR_LEN;
            ptr1 = passArray32ToWasm0(entity_ids, wasm.__wbindgen_malloc);
            len1 = WASM_VECTOR_LEN;
            ptr2 = passArray32ToWasm0(connectivity, wasm.__wbindgen_malloc);
            len2 = WASM_VECTOR_LEN;
        } catch (e) {
            if (ptr2) { wasm.__wbindgen_free(ptr2, len2 * 4, 4); }
            if (ptr1) { wasm.__wbindgen_free(ptr1, len1 * 4, 4); }
            if (ptr0) { wasm.__wbindgen_free(ptr0, len0 * 1, 1); }
            throw e;
        }
        wasm.wasmremeshfields_addTargetBlock(this.__wbg_ptr, ptr0, len0, val4, val5, ptr1, len1, ptr2, len2);
    }
    /**
     * @param {number} index
     * @returns {Int32Array}
     */
    fieldIds(index) {
        const ret = wasm.wasmremeshfields_fieldIds(this.__wbg_ptr, index);
        return ret;
    }
    /**
     * @param {number} index
     * @returns {Float64Array}
     */
    fieldValues(index) {
        const ret = wasm.wasmremeshfields_fieldValues(this.__wbg_ptr, index);
        return ret;
    }
    finish() {
        wasm.wasmremeshfields_finish(this.__wbg_ptr);
    }
    /**
     * @param {string} meta_json
     * @param {Int32Array | number[]} source_node_ids
     * @param {Float32Array | number[]} source_coords
     * @param {Int32Array | number[]} target_node_ids
     * @param {Float32Array | number[]} target_coords
     */
    constructor(meta_json, source_node_ids, source_coords, target_node_ids, target_coords) {
        let ptr0, len0, ptr1, len1, ptr2, len2, ptr3, len3, ptr4, len4;
        try {
            ptr0 = passStringToWasm0(meta_json, wasm.__wbindgen_malloc, wasm.__wbindgen_realloc);
            len0 = WASM_VECTOR_LEN;
            ptr1 = passArray32ToWasm0(source_node_ids, wasm.__wbindgen_malloc);
            len1 = WASM_VECTOR_LEN;
            ptr2 = passArrayF32ToWasm0(source_coords, wasm.__wbindgen_malloc);
            len2 = WASM_VECTOR_LEN;
            ptr3 = passArray32ToWasm0(target_node_ids, wasm.__wbindgen_malloc);
            len3 = WASM_VECTOR_LEN;
            ptr4 = passArrayF32ToWasm0(target_coords, wasm.__wbindgen_malloc);
            len4 = WASM_VECTOR_LEN;
        } catch (e) {
            if (ptr4) { wasm.__wbindgen_free(ptr4, len4 * 4, 4); }
            if (ptr3) { wasm.__wbindgen_free(ptr3, len3 * 4, 4); }
            if (ptr2) { wasm.__wbindgen_free(ptr2, len2 * 4, 4); }
            if (ptr1) { wasm.__wbindgen_free(ptr1, len1 * 4, 4); }
            if (ptr0) { wasm.__wbindgen_free(ptr0, len0 * 1, 1); }
            throw e;
        }
        const ret = wasm.wasmremeshfields_new(ptr0, len0, ptr1, len1, ptr2, len2, ptr3, len3, ptr4, len4);
        if (ret[2]) {
            throw takeFromExternrefTable0(ret[1]);
        }
        this.__wbg_ptr = ret[0];
        WasmRemeshFieldsFinalization.register(this, this.__wbg_ptr, this);
        return this;
    }
    /**
     * @returns {string}
     */
    resultJson() {
        let deferred1_0;
        let deferred1_1;
        try {
            const ret = wasm.wasmremeshfields_resultJson(this.__wbg_ptr);
            deferred1_0 = ret[0];
            deferred1_1 = ret[1];
            return getStringFromWasm0(ret[0], ret[1]);
        } finally {
            wasm.__wbindgen_free(deferred1_0, deferred1_1, 1);
        }
    }
}
if (Symbol.dispose) WasmRemeshFields.prototype[Symbol.dispose] = WasmRemeshFields.prototype.free;
exports.WasmRemeshFields = WasmRemeshFields;

class WasmRemeshRebuild {
    __destroy_into_raw() {
        const ptr = this.__wbg_ptr;
        this.__wbg_ptr = 0;
        WasmRemeshRebuildFinalization.unregister(this);
        return ptr;
    }
    free() {
        const ptr = this.__destroy_into_raw();
        wasm.__wbg_wasmremeshrebuild_free(ptr, 0);
    }
    /**
     * @param {number} cat
     * @param {Int32Array | number[]} conn
     * @param {Int32Array | number[]} refs
     */
    addHarvestCat(cat, conn, refs) {
        const val3 = +cat;
        let ptr0, len0, ptr1, len1;
        try {
            ptr0 = passArray32ToWasm0(conn, wasm.__wbindgen_malloc);
            len0 = WASM_VECTOR_LEN;
            ptr1 = passArray32ToWasm0(refs, wasm.__wbindgen_malloc);
            len1 = WASM_VECTOR_LEN;
        } catch (e) {
            if (ptr1) { wasm.__wbindgen_free(ptr1, len1 * 4, 4); }
            if (ptr0) { wasm.__wbindgen_free(ptr0, len0 * 4, 4); }
            throw e;
        }
        wasm.wasmremeshrebuild_addHarvestCat(this.__wbg_ptr, val3, ptr0, len0, ptr1, len1);
    }
    /**
     * @param {number} index
     * @returns {Int32Array}
     */
    blockConnectivity(index) {
        const ret = wasm.wasmremeshrebuild_blockConnectivity(this.__wbg_ptr, index);
        return ret;
    }
    /**
     * @param {number} index
     * @returns {Int32Array}
     */
    blockEntityIds(index) {
        const ret = wasm.wasmremeshrebuild_blockEntityIds(this.__wbg_ptr, index);
        return ret;
    }
    finish() {
        wasm.wasmremeshrebuild_finish(this.__wbg_ptr);
    }
    /**
     * @param {number} index
     * @returns {Int32Array}
     */
    mmgPartConditionIds(index) {
        const ret = wasm.wasmremeshrebuild_mmgPartConditionIds(this.__wbg_ptr, index);
        return ret;
    }
    /**
     * @param {number} index
     * @returns {Int32Array}
     */
    mmgPartElementIds(index) {
        const ret = wasm.wasmremeshrebuild_mmgPartElementIds(this.__wbg_ptr, index);
        return ret;
    }
    /**
     * @param {number} index
     * @returns {Int32Array}
     */
    mmgPartGeometryIds(index) {
        const ret = wasm.wasmremeshrebuild_mmgPartGeometryIds(this.__wbg_ptr, index);
        return ret;
    }
    /**
     * @param {number} index
     * @returns {Int32Array}
     */
    mmgPartNodeIds(index) {
        const ret = wasm.wasmremeshrebuild_mmgPartNodeIds(this.__wbg_ptr, index);
        return ret;
    }
    /**
     * @param {string} meta_json
     */
    constructor(meta_json) {
        const ptr0 = passStringToWasm0(meta_json, wasm.__wbindgen_malloc, wasm.__wbindgen_realloc);
        const len0 = WASM_VECTOR_LEN;
        const ret = wasm.wasmremeshrebuild_new(ptr0, len0);
        if (ret[2]) {
            throw takeFromExternrefTable0(ret[1]);
        }
        this.__wbg_ptr = ret[0];
        WasmRemeshRebuildFinalization.register(this, this.__wbg_ptr, this);
        return this;
    }
    /**
     * @param {number} index
     * @returns {Int32Array}
     */
    partConditionIds(index) {
        const ret = wasm.wasmremeshrebuild_partConditionIds(this.__wbg_ptr, index);
        return ret;
    }
    /**
     * @param {number} index
     * @returns {Int32Array}
     */
    partElementIds(index) {
        const ret = wasm.wasmremeshrebuild_partElementIds(this.__wbg_ptr, index);
        return ret;
    }
    /**
     * @param {number} index
     * @returns {Int32Array}
     */
    partGeometryIds(index) {
        const ret = wasm.wasmremeshrebuild_partGeometryIds(this.__wbg_ptr, index);
        return ret;
    }
    /**
     * @param {number} index
     * @returns {Int32Array}
     */
    partNodeIds(index) {
        const ret = wasm.wasmremeshrebuild_partNodeIds(this.__wbg_ptr, index);
        return ret;
    }
    /**
     * @returns {string}
     */
    resultJson() {
        let deferred1_0;
        let deferred1_1;
        try {
            const ret = wasm.wasmremeshrebuild_resultJson(this.__wbg_ptr);
            deferred1_0 = ret[0];
            deferred1_1 = ret[1];
            return getStringFromWasm0(ret[0], ret[1]);
        } finally {
            wasm.__wbindgen_free(deferred1_0, deferred1_1, 1);
        }
    }
}
if (Symbol.dispose) WasmRemeshRebuild.prototype[Symbol.dispose] = WasmRemeshRebuild.prototype.free;
exports.WasmRemeshRebuild = WasmRemeshRebuild;

class WasmRemeshStage {
    __destroy_into_raw() {
        const ptr = this.__wbg_ptr;
        this.__wbg_ptr = 0;
        WasmRemeshStageFinalization.unregister(this);
        return ptr;
    }
    free() {
        const ptr = this.__destroy_into_raw();
        wasm.__wbg_wasmremeshstage_free(ptr, 0);
    }
    /**
     * @param {number} kind
     * @param {string} name
     * @param {number} vtk_type
     * @param {number} count
     * @param {number} stride
     * @param {Int32Array | number[]} entity_ids
     * @param {Int32Array | number[]} connectivity
     */
    addBlock(kind, name, vtk_type, count, stride, entity_ids, connectivity) {
        const val4 = +kind;
        const val5 = +vtk_type;
        const val6 = +count;
        const val7 = +stride;
        let ptr0, len0, ptr1, len1, ptr2, len2;
        try {
            ptr0 = passStringToWasm0(name, wasm.__wbindgen_malloc, wasm.__wbindgen_realloc);
            len0 = WASM_VECTOR_LEN;
            ptr1 = passArray32ToWasm0(entity_ids, wasm.__wbindgen_malloc);
            len1 = WASM_VECTOR_LEN;
            ptr2 = passArray32ToWasm0(connectivity, wasm.__wbindgen_malloc);
            len2 = WASM_VECTOR_LEN;
        } catch (e) {
            if (ptr2) { wasm.__wbindgen_free(ptr2, len2 * 4, 4); }
            if (ptr1) { wasm.__wbindgen_free(ptr1, len1 * 4, 4); }
            if (ptr0) { wasm.__wbindgen_free(ptr0, len0 * 1, 1); }
            throw e;
        }
        wasm.wasmremeshstage_addBlock(this.__wbg_ptr, val4, ptr0, len0, val5, val6, val7, ptr1, len1, ptr2, len2);
    }
    /**
     * @param {string} path
     * @param {Int32Array | number[]} element_ids
     * @param {Int32Array | number[]} condition_ids
     * @param {Int32Array | number[]} geometry_ids
     */
    addPart(path, element_ids, condition_ids, geometry_ids) {
        let ptr0, len0, ptr1, len1, ptr2, len2, ptr3, len3;
        try {
            ptr0 = passStringToWasm0(path, wasm.__wbindgen_malloc, wasm.__wbindgen_realloc);
            len0 = WASM_VECTOR_LEN;
            ptr1 = passArray32ToWasm0(element_ids, wasm.__wbindgen_malloc);
            len1 = WASM_VECTOR_LEN;
            ptr2 = passArray32ToWasm0(condition_ids, wasm.__wbindgen_malloc);
            len2 = WASM_VECTOR_LEN;
            ptr3 = passArray32ToWasm0(geometry_ids, wasm.__wbindgen_malloc);
            len3 = WASM_VECTOR_LEN;
        } catch (e) {
            if (ptr3) { wasm.__wbindgen_free(ptr3, len3 * 4, 4); }
            if (ptr2) { wasm.__wbindgen_free(ptr2, len2 * 4, 4); }
            if (ptr1) { wasm.__wbindgen_free(ptr1, len1 * 4, 4); }
            if (ptr0) { wasm.__wbindgen_free(ptr0, len0 * 1, 1); }
            throw e;
        }
        wasm.wasmremeshstage_addPart(this.__wbg_ptr, ptr0, len0, ptr1, len1, ptr2, len2, ptr3, len3);
    }
    /**
     * @param {number} cat
     * @returns {Int32Array}
     */
    catConn(cat) {
        const ret = wasm.wasmremeshstage_catConn(this.__wbg_ptr, cat);
        return ret;
    }
    /**
     * @param {number} cat
     * @returns {Int32Array}
     */
    catRefs(cat) {
        const ret = wasm.wasmremeshstage_catRefs(this.__wbg_ptr, cat);
        return ret;
    }
    /**
     * @returns {Float64Array}
     */
    coords() {
        const ret = wasm.wasmremeshstage_coords(this.__wbg_ptr);
        return ret;
    }
    /**
     * @returns {Float64Array}
     */
    edgeSizes() {
        const ret = wasm.wasmremeshstage_edgeSizes(this.__wbg_ptr);
        return ret;
    }
    finish() {
        wasm.wasmremeshstage_finish(this.__wbg_ptr);
    }
    /**
     * @param {string} meta_json
     * @param {Int32Array | number[]} node_ids
     * @param {Float32Array | number[]} coords
     * @param {number} diag
     */
    constructor(meta_json, node_ids, coords, diag) {
        const val4 = +diag;
        let ptr0, len0, ptr1, len1, ptr2, len2;
        try {
            ptr0 = passStringToWasm0(meta_json, wasm.__wbindgen_malloc, wasm.__wbindgen_realloc);
            len0 = WASM_VECTOR_LEN;
            ptr1 = passArray32ToWasm0(node_ids, wasm.__wbindgen_malloc);
            len1 = WASM_VECTOR_LEN;
            ptr2 = passArrayF32ToWasm0(coords, wasm.__wbindgen_malloc);
            len2 = WASM_VECTOR_LEN;
        } catch (e) {
            if (ptr2) { wasm.__wbindgen_free(ptr2, len2 * 4, 4); }
            if (ptr1) { wasm.__wbindgen_free(ptr1, len1 * 4, 4); }
            if (ptr0) { wasm.__wbindgen_free(ptr0, len0 * 1, 1); }
            throw e;
        }
        const ret = wasm.wasmremeshstage_new(ptr0, len0, ptr1, len1, ptr2, len2, val4);
        if (ret[2]) {
            throw takeFromExternrefTable0(ret[1]);
        }
        this.__wbg_ptr = ret[0];
        WasmRemeshStageFinalization.register(this, this.__wbg_ptr, this);
        return this;
    }
    /**
     * @returns {Int32Array}
     */
    origIds() {
        const ret = wasm.wasmremeshstage_origIds(this.__wbg_ptr);
        return ret;
    }
    /**
     * @returns {string}
     */
    resultJson() {
        let deferred1_0;
        let deferred1_1;
        try {
            const ret = wasm.wasmremeshstage_resultJson(this.__wbg_ptr);
            deferred1_0 = ret[0];
            deferred1_1 = ret[1];
            return getStringFromWasm0(ret[0], ret[1]);
        } finally {
            wasm.__wbindgen_free(deferred1_0, deferred1_1, 1);
        }
    }
}
if (Symbol.dispose) WasmRemeshStage.prototype[Symbol.dispose] = WasmRemeshStage.prototype.free;
exports.WasmRemeshStage = WasmRemeshStage;

class WasmRemoveOrphanNodes {
    __destroy_into_raw() {
        const ptr = this.__wbg_ptr;
        this.__wbg_ptr = 0;
        WasmRemoveOrphanNodesFinalization.unregister(this);
        return ptr;
    }
    free() {
        const ptr = this.__destroy_into_raw();
        wasm.__wbg_wasmremoveorphannodes_free(ptr, 0);
    }
    /**
     * @param {Int32Array | number[]} connectivity
     */
    addBlock(connectivity) {
        const ptr0 = passArray32ToWasm0(connectivity, wasm.__wbindgen_malloc);
        const len0 = WASM_VECTOR_LEN;
        wasm.wasmremoveorphannodes_addBlock(this.__wbg_ptr, ptr0, len0);
    }
    /**
     * @param {number} components
     * @param {Int32Array | number[]} ids
     * @param {Float64Array | number[]} values
     * @param {boolean} has_fixed
     * @param {Uint8Array | number[]} fixed
     */
    addField(components, ids, values, has_fixed, fixed) {
        const val4 = +components;
        const val5 = +has_fixed;
        let ptr0, len0, ptr1, len1, ptr2, len2;
        try {
            ptr0 = passArray32ToWasm0(ids, wasm.__wbindgen_malloc);
            len0 = WASM_VECTOR_LEN;
            ptr1 = passArrayF64ToWasm0(values, wasm.__wbindgen_malloc);
            len1 = WASM_VECTOR_LEN;
            ptr2 = passArray8ToWasm0(fixed, wasm.__wbindgen_malloc);
            len2 = WASM_VECTOR_LEN;
        } catch (e) {
            if (ptr2) { wasm.__wbindgen_free(ptr2, len2 * 1, 1); }
            if (ptr1) { wasm.__wbindgen_free(ptr1, len1 * 8, 8); }
            if (ptr0) { wasm.__wbindgen_free(ptr0, len0 * 4, 4); }
            throw e;
        }
        wasm.wasmremoveorphannodes_addField(this.__wbg_ptr, val4, ptr0, len0, ptr1, len1, val5, ptr2, len2);
    }
    /**
     * @param {Int32Array | number[]} node_ids
     */
    addPart(node_ids) {
        const ptr0 = passArray32ToWasm0(node_ids, wasm.__wbindgen_malloc);
        const len0 = WASM_VECTOR_LEN;
        wasm.wasmremoveorphannodes_addPart(this.__wbg_ptr, ptr0, len0);
    }
    /**
     * @returns {Float32Array}
     */
    coords() {
        const ret = wasm.wasmremoveorphannodes_coords(this.__wbg_ptr);
        return ret;
    }
    /**
     * @param {number} index
     * @returns {Uint8Array}
     */
    fieldFixed(index) {
        const ret = wasm.wasmremoveorphannodes_fieldFixed(this.__wbg_ptr, index);
        return ret;
    }
    /**
     * @param {number} index
     * @returns {Int32Array}
     */
    fieldIds(index) {
        const ret = wasm.wasmremoveorphannodes_fieldIds(this.__wbg_ptr, index);
        return ret;
    }
    /**
     * @param {number} index
     * @returns {Float64Array}
     */
    fieldValues(index) {
        const ret = wasm.wasmremoveorphannodes_fieldValues(this.__wbg_ptr, index);
        return ret;
    }
    finish() {
        wasm.wasmremoveorphannodes_finish(this.__wbg_ptr);
    }
    /**
     * @param {string} meta_json
     * @param {Int32Array | number[]} node_ids
     * @param {Float32Array | number[]} coords
     */
    constructor(meta_json, node_ids, coords) {
        let ptr0, len0, ptr1, len1, ptr2, len2;
        try {
            ptr0 = passStringToWasm0(meta_json, wasm.__wbindgen_malloc, wasm.__wbindgen_realloc);
            len0 = WASM_VECTOR_LEN;
            ptr1 = passArray32ToWasm0(node_ids, wasm.__wbindgen_malloc);
            len1 = WASM_VECTOR_LEN;
            ptr2 = passArrayF32ToWasm0(coords, wasm.__wbindgen_malloc);
            len2 = WASM_VECTOR_LEN;
        } catch (e) {
            if (ptr2) { wasm.__wbindgen_free(ptr2, len2 * 4, 4); }
            if (ptr1) { wasm.__wbindgen_free(ptr1, len1 * 4, 4); }
            if (ptr0) { wasm.__wbindgen_free(ptr0, len0 * 1, 1); }
            throw e;
        }
        const ret = wasm.wasmremoveorphannodes_new(ptr0, len0, ptr1, len1, ptr2, len2);
        if (ret[2]) {
            throw takeFromExternrefTable0(ret[1]);
        }
        this.__wbg_ptr = ret[0];
        WasmRemoveOrphanNodesFinalization.register(this, this.__wbg_ptr, this);
        return this;
    }
    /**
     * @returns {Int32Array}
     */
    nodeIds() {
        const ret = wasm.wasmremoveorphannodes_nodeIds(this.__wbg_ptr);
        return ret;
    }
    /**
     * @returns {string}
     */
    resultJson() {
        let deferred1_0;
        let deferred1_1;
        try {
            const ret = wasm.wasmremoveorphannodes_resultJson(this.__wbg_ptr);
            deferred1_0 = ret[0];
            deferred1_1 = ret[1];
            return getStringFromWasm0(ret[0], ret[1]);
        } finally {
            wasm.__wbindgen_free(deferred1_0, deferred1_1, 1);
        }
    }
    /**
     * @param {Int32Array | number[]} ids
     */
    setConstraintNodes(ids) {
        const ptr0 = passArray32ToWasm0(ids, wasm.__wbindgen_malloc);
        const len0 = WASM_VECTOR_LEN;
        wasm.wasmremoveorphannodes_setConstraintNodes(this.__wbg_ptr, ptr0, len0);
    }
}
if (Symbol.dispose) WasmRemoveOrphanNodes.prototype[Symbol.dispose] = WasmRemoveOrphanNodes.prototype.free;
exports.WasmRemoveOrphanNodes = WasmRemoveOrphanNodes;

class WasmRenumber {
    __destroy_into_raw() {
        const ptr = this.__wbg_ptr;
        this.__wbg_ptr = 0;
        WasmRenumberFinalization.unregister(this);
        return ptr;
    }
    free() {
        const ptr = this.__destroy_into_raw();
        wasm.__wbg_wasmrenumber_free(ptr, 0);
    }
    /**
     * @param {number} kind
     * @param {Int32Array | number[]} entity_ids
     * @param {Int32Array | number[]} connectivity
     */
    addBlock(kind, entity_ids, connectivity) {
        const val3 = +kind;
        let ptr0, len0, ptr1, len1;
        try {
            ptr0 = passArray32ToWasm0(entity_ids, wasm.__wbindgen_malloc);
            len0 = WASM_VECTOR_LEN;
            ptr1 = passArray32ToWasm0(connectivity, wasm.__wbindgen_malloc);
            len1 = WASM_VECTOR_LEN;
        } catch (e) {
            if (ptr1) { wasm.__wbindgen_free(ptr1, len1 * 4, 4); }
            if (ptr0) { wasm.__wbindgen_free(ptr0, len0 * 4, 4); }
            throw e;
        }
        wasm.wasmrenumber_addBlock(this.__wbg_ptr, val3, ptr0, len0, ptr1, len1);
    }
    /**
     * @param {number} kind
     * @param {number} components
     * @param {Int32Array | number[]} ids
     * @param {Float64Array | number[]} values
     * @param {boolean} has_fixed
     * @param {Uint8Array | number[]} fixed
     */
    addField(kind, components, ids, values, has_fixed, fixed) {
        const val4 = +kind;
        const val5 = +components;
        const val6 = +has_fixed;
        let ptr0, len0, ptr1, len1, ptr2, len2;
        try {
            ptr0 = passArray32ToWasm0(ids, wasm.__wbindgen_malloc);
            len0 = WASM_VECTOR_LEN;
            ptr1 = passArrayF64ToWasm0(values, wasm.__wbindgen_malloc);
            len1 = WASM_VECTOR_LEN;
            ptr2 = passArray8ToWasm0(fixed, wasm.__wbindgen_malloc);
            len2 = WASM_VECTOR_LEN;
        } catch (e) {
            if (ptr2) { wasm.__wbindgen_free(ptr2, len2 * 1, 1); }
            if (ptr1) { wasm.__wbindgen_free(ptr1, len1 * 8, 8); }
            if (ptr0) { wasm.__wbindgen_free(ptr0, len0 * 4, 4); }
            throw e;
        }
        wasm.wasmrenumber_addField(this.__wbg_ptr, val4, val5, ptr0, len0, ptr1, len1, val6, ptr2, len2);
    }
    /**
     * @param {Int32Array | number[]} node_ids
     * @param {Int32Array | number[]} element_ids
     * @param {Int32Array | number[]} condition_ids
     * @param {Int32Array | number[]} geometry_ids
     * @param {Int32Array | number[]} constraint_ids
     */
    addPart(node_ids, element_ids, condition_ids, geometry_ids, constraint_ids) {
        let ptr0, len0, ptr1, len1, ptr2, len2, ptr3, len3, ptr4, len4;
        try {
            ptr0 = passArray32ToWasm0(node_ids, wasm.__wbindgen_malloc);
            len0 = WASM_VECTOR_LEN;
            ptr1 = passArray32ToWasm0(element_ids, wasm.__wbindgen_malloc);
            len1 = WASM_VECTOR_LEN;
            ptr2 = passArray32ToWasm0(condition_ids, wasm.__wbindgen_malloc);
            len2 = WASM_VECTOR_LEN;
            ptr3 = passArray32ToWasm0(geometry_ids, wasm.__wbindgen_malloc);
            len3 = WASM_VECTOR_LEN;
            ptr4 = passArray32ToWasm0(constraint_ids, wasm.__wbindgen_malloc);
            len4 = WASM_VECTOR_LEN;
        } catch (e) {
            if (ptr4) { wasm.__wbindgen_free(ptr4, len4 * 4, 4); }
            if (ptr3) { wasm.__wbindgen_free(ptr3, len3 * 4, 4); }
            if (ptr2) { wasm.__wbindgen_free(ptr2, len2 * 4, 4); }
            if (ptr1) { wasm.__wbindgen_free(ptr1, len1 * 4, 4); }
            if (ptr0) { wasm.__wbindgen_free(ptr0, len0 * 4, 4); }
            throw e;
        }
        wasm.wasmrenumber_addPart(this.__wbg_ptr, ptr0, len0, ptr1, len1, ptr2, len2, ptr3, len3, ptr4, len4);
    }
    /**
     * @param {number} index
     * @returns {Int32Array}
     */
    blockConnectivity(index) {
        const ret = wasm.wasmrenumber_blockConnectivity(this.__wbg_ptr, index);
        return ret;
    }
    /**
     * @param {number} index
     * @returns {Int32Array}
     */
    blockEntityIds(index) {
        const ret = wasm.wasmrenumber_blockEntityIds(this.__wbg_ptr, index);
        return ret;
    }
    /**
     * @returns {string}
     */
    constraintsJson() {
        let deferred1_0;
        let deferred1_1;
        try {
            const ret = wasm.wasmrenumber_constraintsJson(this.__wbg_ptr);
            deferred1_0 = ret[0];
            deferred1_1 = ret[1];
            return getStringFromWasm0(ret[0], ret[1]);
        } finally {
            wasm.__wbindgen_free(deferred1_0, deferred1_1, 1);
        }
    }
    /**
     * @param {number} index
     * @returns {Uint8Array}
     */
    fieldFixed(index) {
        const ret = wasm.wasmrenumber_fieldFixed(this.__wbg_ptr, index);
        return ret;
    }
    /**
     * @param {number} index
     * @returns {Int32Array}
     */
    fieldIds(index) {
        const ret = wasm.wasmrenumber_fieldIds(this.__wbg_ptr, index);
        return ret;
    }
    /**
     * @param {number} index
     * @returns {Float64Array}
     */
    fieldValues(index) {
        const ret = wasm.wasmrenumber_fieldValues(this.__wbg_ptr, index);
        return ret;
    }
    finish() {
        wasm.wasmrenumber_finish(this.__wbg_ptr);
    }
    /**
     * @param {string} meta_json
     * @param {Int32Array | number[]} node_ids
     */
    constructor(meta_json, node_ids) {
        let ptr0, len0, ptr1, len1;
        try {
            ptr0 = passStringToWasm0(meta_json, wasm.__wbindgen_malloc, wasm.__wbindgen_realloc);
            len0 = WASM_VECTOR_LEN;
            ptr1 = passArray32ToWasm0(node_ids, wasm.__wbindgen_malloc);
            len1 = WASM_VECTOR_LEN;
        } catch (e) {
            if (ptr1) { wasm.__wbindgen_free(ptr1, len1 * 4, 4); }
            if (ptr0) { wasm.__wbindgen_free(ptr0, len0 * 1, 1); }
            throw e;
        }
        const ret = wasm.wasmrenumber_new(ptr0, len0, ptr1, len1);
        if (ret[2]) {
            throw takeFromExternrefTable0(ret[1]);
        }
        this.__wbg_ptr = ret[0];
        WasmRenumberFinalization.register(this, this.__wbg_ptr, this);
        return this;
    }
    /**
     * @returns {Int32Array}
     */
    nodeIds() {
        const ret = wasm.wasmrenumber_nodeIds(this.__wbg_ptr);
        return ret;
    }
    /**
     * @param {number} index
     * @returns {Int32Array}
     */
    partConditionIds(index) {
        const ret = wasm.wasmrenumber_partConditionIds(this.__wbg_ptr, index);
        return ret;
    }
    /**
     * @param {number} index
     * @returns {Int32Array}
     */
    partConstraintIds(index) {
        const ret = wasm.wasmrenumber_partConstraintIds(this.__wbg_ptr, index);
        return ret;
    }
    /**
     * @param {number} index
     * @returns {Int32Array}
     */
    partElementIds(index) {
        const ret = wasm.wasmrenumber_partElementIds(this.__wbg_ptr, index);
        return ret;
    }
    /**
     * @param {number} index
     * @returns {Int32Array}
     */
    partGeometryIds(index) {
        const ret = wasm.wasmrenumber_partGeometryIds(this.__wbg_ptr, index);
        return ret;
    }
    /**
     * @param {number} index
     * @returns {Int32Array}
     */
    partNodeIds(index) {
        const ret = wasm.wasmrenumber_partNodeIds(this.__wbg_ptr, index);
        return ret;
    }
    /**
     * @returns {string}
     */
    resultJson() {
        let deferred1_0;
        let deferred1_1;
        try {
            const ret = wasm.wasmrenumber_resultJson(this.__wbg_ptr);
            deferred1_0 = ret[0];
            deferred1_1 = ret[1];
            return getStringFromWasm0(ret[0], ret[1]);
        } finally {
            wasm.__wbindgen_free(deferred1_0, deferred1_1, 1);
        }
    }
    /**
     * @param {string} json
     */
    setConstraints(json) {
        const ptr0 = passStringToWasm0(json, wasm.__wbindgen_malloc, wasm.__wbindgen_realloc);
        const len0 = WASM_VECTOR_LEN;
        wasm.wasmrenumber_setConstraints(this.__wbg_ptr, ptr0, len0);
    }
}
if (Symbol.dispose) WasmRenumber.prototype[Symbol.dispose] = WasmRenumber.prototype.free;
exports.WasmRenumber = WasmRenumber;

class WasmRevolvedIntegrate {
    __destroy_into_raw() {
        const ptr = this.__wbg_ptr;
        this.__wbg_ptr = 0;
        WasmRevolvedIntegrateFinalization.unregister(this);
        return ptr;
    }
    free() {
        const ptr = this.__destroy_into_raw();
        wasm.__wbg_wasmrevolvedintegrate_free(ptr, 0);
    }
    /**
     * @param {number} index
     * @param {Int32Array | number[]} entity_ids
     * @param {Int32Array | number[]} connectivity
     */
    addBlock(index, entity_ids, connectivity) {
        const val3 = +index;
        let ptr0, len0, ptr1, len1;
        try {
            ptr0 = passArray32ToWasm0(entity_ids, wasm.__wbindgen_malloc);
            len0 = WASM_VECTOR_LEN;
            ptr1 = passArray32ToWasm0(connectivity, wasm.__wbindgen_malloc);
            len1 = WASM_VECTOR_LEN;
        } catch (e) {
            if (ptr1) { wasm.__wbindgen_free(ptr1, len1 * 4, 4); }
            if (ptr0) { wasm.__wbindgen_free(ptr0, len0 * 4, 4); }
            throw e;
        }
        wasm.wasmrevolvedintegrate_addBlock(this.__wbg_ptr, val3, ptr0, len0, ptr1, len1);
    }
    /**
     * @param {number} kind
     * @param {string} variable
     * @param {number} components
     * @param {Int32Array | number[]} ids
     * @param {Float64Array | number[]} values
     */
    addField(kind, variable, components, ids, values) {
        const val4 = +kind;
        const val5 = +components;
        let ptr0, len0, ptr1, len1, ptr2, len2;
        try {
            ptr0 = passStringToWasm0(variable, wasm.__wbindgen_malloc, wasm.__wbindgen_realloc);
            len0 = WASM_VECTOR_LEN;
            ptr1 = passArray32ToWasm0(ids, wasm.__wbindgen_malloc);
            len1 = WASM_VECTOR_LEN;
            ptr2 = passArrayF64ToWasm0(values, wasm.__wbindgen_malloc);
            len2 = WASM_VECTOR_LEN;
        } catch (e) {
            if (ptr2) { wasm.__wbindgen_free(ptr2, len2 * 8, 8); }
            if (ptr1) { wasm.__wbindgen_free(ptr1, len1 * 4, 4); }
            if (ptr0) { wasm.__wbindgen_free(ptr0, len0 * 1, 1); }
            throw e;
        }
        wasm.wasmrevolvedintegrate_addField(this.__wbg_ptr, val4, ptr0, len0, val5, ptr1, len1, ptr2, len2);
    }
    /**
     * @param {number} index
     * @param {Int32Array | number[]} element_ids
     * @param {Int32Array | number[]} condition_ids
     */
    addPart(index, element_ids, condition_ids) {
        const val3 = +index;
        let ptr0, len0, ptr1, len1;
        try {
            ptr0 = passArray32ToWasm0(element_ids, wasm.__wbindgen_malloc);
            len0 = WASM_VECTOR_LEN;
            ptr1 = passArray32ToWasm0(condition_ids, wasm.__wbindgen_malloc);
            len1 = WASM_VECTOR_LEN;
        } catch (e) {
            if (ptr1) { wasm.__wbindgen_free(ptr1, len1 * 4, 4); }
            if (ptr0) { wasm.__wbindgen_free(ptr0, len0 * 4, 4); }
            throw e;
        }
        wasm.wasmrevolvedintegrate_addPart(this.__wbg_ptr, val3, ptr0, len0, ptr1, len1);
    }
    finish() {
        wasm.wasmrevolvedintegrate_finish(this.__wbg_ptr);
    }
    /**
     * @param {string} meta_json
     * @param {Int32Array | number[]} node_ids
     * @param {Float32Array | number[]} coords
     */
    constructor(meta_json, node_ids, coords) {
        let ptr0, len0, ptr1, len1, ptr2, len2;
        try {
            ptr0 = passStringToWasm0(meta_json, wasm.__wbindgen_malloc, wasm.__wbindgen_realloc);
            len0 = WASM_VECTOR_LEN;
            ptr1 = passArray32ToWasm0(node_ids, wasm.__wbindgen_malloc);
            len1 = WASM_VECTOR_LEN;
            ptr2 = passArrayF32ToWasm0(coords, wasm.__wbindgen_malloc);
            len2 = WASM_VECTOR_LEN;
        } catch (e) {
            if (ptr2) { wasm.__wbindgen_free(ptr2, len2 * 4, 4); }
            if (ptr1) { wasm.__wbindgen_free(ptr1, len1 * 4, 4); }
            if (ptr0) { wasm.__wbindgen_free(ptr0, len0 * 1, 1); }
            throw e;
        }
        const ret = wasm.wasmrevolvedintegrate_new(ptr0, len0, ptr1, len1, ptr2, len2);
        if (ret[2]) {
            throw takeFromExternrefTable0(ret[1]);
        }
        this.__wbg_ptr = ret[0];
        WasmRevolvedIntegrateFinalization.register(this, this.__wbg_ptr, this);
        return this;
    }
    /**
     * @returns {string}
     */
    resultJson() {
        let deferred1_0;
        let deferred1_1;
        try {
            const ret = wasm.wasmrevolvedintegrate_resultJson(this.__wbg_ptr);
            deferred1_0 = ret[0];
            deferred1_1 = ret[1];
            return getStringFromWasm0(ret[0], ret[1]);
        } finally {
            wasm.__wbindgen_free(deferred1_0, deferred1_1, 1);
        }
    }
}
if (Symbol.dispose) WasmRevolvedIntegrate.prototype[Symbol.dispose] = WasmRevolvedIntegrate.prototype.free;
exports.WasmRevolvedIntegrate = WasmRevolvedIntegrate;

class WasmSectionResultant {
    __destroy_into_raw() {
        const ptr = this.__wbg_ptr;
        this.__wbg_ptr = 0;
        WasmSectionResultantFinalization.unregister(this);
        return ptr;
    }
    free() {
        const ptr = this.__destroy_into_raw();
        wasm.__wbg_wasmsectionresultant_free(ptr, 0);
    }
    /**
     * @param {number} count
     * @param {number} stride
     * @param {Int32Array | number[]} entity_ids
     * @param {Int32Array | number[]} connectivity
     */
    addBlock(count, stride, entity_ids, connectivity) {
        const val3 = +count;
        const val4 = +stride;
        let ptr0, len0, ptr1, len1;
        try {
            ptr0 = passArray32ToWasm0(entity_ids, wasm.__wbindgen_malloc);
            len0 = WASM_VECTOR_LEN;
            ptr1 = passArray32ToWasm0(connectivity, wasm.__wbindgen_malloc);
            len1 = WASM_VECTOR_LEN;
        } catch (e) {
            if (ptr1) { wasm.__wbindgen_free(ptr1, len1 * 4, 4); }
            if (ptr0) { wasm.__wbindgen_free(ptr0, len0 * 4, 4); }
            throw e;
        }
        wasm.wasmsectionresultant_addBlock(this.__wbg_ptr, val3, val4, ptr0, len0, ptr1, len1);
    }
    /**
     * @param {number} path_id
     * @param {Int32Array | number[]} element_ids
     */
    addPart(path_id, element_ids) {
        const val2 = +path_id;
        const ptr0 = passArray32ToWasm0(element_ids, wasm.__wbindgen_malloc);
        const len0 = WASM_VECTOR_LEN;
        wasm.wasmsectionresultant_addPart(this.__wbg_ptr, val2, ptr0, len0);
    }
    finish() {
        wasm.wasmsectionresultant_finish(this.__wbg_ptr);
    }
    /**
     * @param {string} meta_json
     * @param {Int32Array | number[]} node_ids
     * @param {Float32Array | number[]} coords
     * @param {Int32Array | number[]} f_ids
     * @param {Float64Array | number[]} f_values
     * @param {Int32Array | number[]} m_ids
     * @param {Float64Array | number[]} m_values
     */
    constructor(meta_json, node_ids, coords, f_ids, f_values, m_ids, m_values) {
        let ptr0, len0, ptr1, len1, ptr2, len2, ptr3, len3, ptr4, len4, ptr5, len5, ptr6, len6;
        try {
            ptr0 = passStringToWasm0(meta_json, wasm.__wbindgen_malloc, wasm.__wbindgen_realloc);
            len0 = WASM_VECTOR_LEN;
            ptr1 = passArray32ToWasm0(node_ids, wasm.__wbindgen_malloc);
            len1 = WASM_VECTOR_LEN;
            ptr2 = passArrayF32ToWasm0(coords, wasm.__wbindgen_malloc);
            len2 = WASM_VECTOR_LEN;
            ptr3 = passArray32ToWasm0(f_ids, wasm.__wbindgen_malloc);
            len3 = WASM_VECTOR_LEN;
            ptr4 = passArrayF64ToWasm0(f_values, wasm.__wbindgen_malloc);
            len4 = WASM_VECTOR_LEN;
            ptr5 = passArray32ToWasm0(m_ids, wasm.__wbindgen_malloc);
            len5 = WASM_VECTOR_LEN;
            ptr6 = passArrayF64ToWasm0(m_values, wasm.__wbindgen_malloc);
            len6 = WASM_VECTOR_LEN;
        } catch (e) {
            if (ptr6) { wasm.__wbindgen_free(ptr6, len6 * 8, 8); }
            if (ptr5) { wasm.__wbindgen_free(ptr5, len5 * 4, 4); }
            if (ptr4) { wasm.__wbindgen_free(ptr4, len4 * 8, 8); }
            if (ptr3) { wasm.__wbindgen_free(ptr3, len3 * 4, 4); }
            if (ptr2) { wasm.__wbindgen_free(ptr2, len2 * 4, 4); }
            if (ptr1) { wasm.__wbindgen_free(ptr1, len1 * 4, 4); }
            if (ptr0) { wasm.__wbindgen_free(ptr0, len0 * 1, 1); }
            throw e;
        }
        const ret = wasm.wasmsectionresultant_new(ptr0, len0, ptr1, len1, ptr2, len2, ptr3, len3, ptr4, len4, ptr5, len5, ptr6, len6);
        if (ret[2]) {
            throw takeFromExternrefTable0(ret[1]);
        }
        this.__wbg_ptr = ret[0];
        WasmSectionResultantFinalization.register(this, this.__wbg_ptr, this);
        return this;
    }
    /**
     * @returns {string}
     */
    resultJson() {
        let deferred1_0;
        let deferred1_1;
        try {
            const ret = wasm.wasmsectionresultant_resultJson(this.__wbg_ptr);
            deferred1_0 = ret[0];
            deferred1_1 = ret[1];
            return getStringFromWasm0(ret[0], ret[1]);
        } finally {
            wasm.__wbindgen_free(deferred1_0, deferred1_1, 1);
        }
    }
}
if (Symbol.dispose) WasmSectionResultant.prototype[Symbol.dispose] = WasmSectionResultant.prototype.free;
exports.WasmSectionResultant = WasmSectionResultant;

class WasmSelectCells {
    __destroy_into_raw() {
        const ptr = this.__wbg_ptr;
        this.__wbg_ptr = 0;
        WasmSelectCellsFinalization.unregister(this);
        return ptr;
    }
    free() {
        const ptr = this.__destroy_into_raw();
        wasm.__wbg_wasmselectcells_free(ptr, 0);
    }
    /**
     * @param {string} kind
     * @param {string} _name
     * @param {number} _vtk_type
     * @param {number} count
     * @param {number} stride
     * @param {Int32Array | number[]} entity_ids
     * @param {Int32Array | number[]} connectivity
     * @param {boolean} has_property_ids
     * @param {Int32Array | number[]} property_ids
     */
    addBlock(kind, _name, _vtk_type, count, stride, entity_ids, connectivity, has_property_ids, property_ids) {
        const val6 = +_vtk_type;
        const val7 = +count;
        const val8 = +stride;
        const val9 = +has_property_ids;
        let ptr0, len0, ptr1, len1, ptr2, len2, ptr3, len3, ptr4, len4;
        try {
            ptr0 = passStringToWasm0(kind, wasm.__wbindgen_malloc, wasm.__wbindgen_realloc);
            len0 = WASM_VECTOR_LEN;
            ptr1 = passStringToWasm0(_name, wasm.__wbindgen_malloc, wasm.__wbindgen_realloc);
            len1 = WASM_VECTOR_LEN;
            ptr2 = passArray32ToWasm0(entity_ids, wasm.__wbindgen_malloc);
            len2 = WASM_VECTOR_LEN;
            ptr3 = passArray32ToWasm0(connectivity, wasm.__wbindgen_malloc);
            len3 = WASM_VECTOR_LEN;
            ptr4 = passArray32ToWasm0(property_ids, wasm.__wbindgen_malloc);
            len4 = WASM_VECTOR_LEN;
        } catch (e) {
            if (ptr4) { wasm.__wbindgen_free(ptr4, len4 * 4, 4); }
            if (ptr3) { wasm.__wbindgen_free(ptr3, len3 * 4, 4); }
            if (ptr2) { wasm.__wbindgen_free(ptr2, len2 * 4, 4); }
            if (ptr1) { wasm.__wbindgen_free(ptr1, len1 * 1, 1); }
            if (ptr0) { wasm.__wbindgen_free(ptr0, len0 * 1, 1); }
            throw e;
        }
        wasm.wasmselectcells_addBlock(this.__wbg_ptr, ptr0, len0, ptr1, len1, val6, val7, val8, ptr2, len2, ptr3, len3, val9, ptr4, len4);
    }
    /**
     * @param {number} kind
     * @param {number} components
     * @param {Int32Array | number[]} ids
     * @param {Float64Array | number[]} values
     * @param {boolean} has_fixed
     * @param {Uint8Array | number[]} fixed
     */
    addField(kind, components, ids, values, has_fixed, fixed) {
        const val4 = +kind;
        const val5 = +components;
        const val6 = +has_fixed;
        let ptr0, len0, ptr1, len1, ptr2, len2;
        try {
            ptr0 = passArray32ToWasm0(ids, wasm.__wbindgen_malloc);
            len0 = WASM_VECTOR_LEN;
            ptr1 = passArrayF64ToWasm0(values, wasm.__wbindgen_malloc);
            len1 = WASM_VECTOR_LEN;
            ptr2 = passArray8ToWasm0(fixed, wasm.__wbindgen_malloc);
            len2 = WASM_VECTOR_LEN;
        } catch (e) {
            if (ptr2) { wasm.__wbindgen_free(ptr2, len2 * 1, 1); }
            if (ptr1) { wasm.__wbindgen_free(ptr1, len1 * 8, 8); }
            if (ptr0) { wasm.__wbindgen_free(ptr0, len0 * 4, 4); }
            throw e;
        }
        wasm.wasmselectcells_addField(this.__wbg_ptr, val4, val5, ptr0, len0, ptr1, len1, val6, ptr2, len2);
    }
    /**
     * @param {Int32Array | number[]} node_ids
     * @param {Int32Array | number[]} element_ids
     * @param {Int32Array | number[]} condition_ids
     * @param {Int32Array | number[]} geometry_ids
     * @param {Int32Array | number[]} constraint_ids
     */
    addPart(node_ids, element_ids, condition_ids, geometry_ids, constraint_ids) {
        let ptr0, len0, ptr1, len1, ptr2, len2, ptr3, len3, ptr4, len4;
        try {
            ptr0 = passArray32ToWasm0(node_ids, wasm.__wbindgen_malloc);
            len0 = WASM_VECTOR_LEN;
            ptr1 = passArray32ToWasm0(element_ids, wasm.__wbindgen_malloc);
            len1 = WASM_VECTOR_LEN;
            ptr2 = passArray32ToWasm0(condition_ids, wasm.__wbindgen_malloc);
            len2 = WASM_VECTOR_LEN;
            ptr3 = passArray32ToWasm0(geometry_ids, wasm.__wbindgen_malloc);
            len3 = WASM_VECTOR_LEN;
            ptr4 = passArray32ToWasm0(constraint_ids, wasm.__wbindgen_malloc);
            len4 = WASM_VECTOR_LEN;
        } catch (e) {
            if (ptr4) { wasm.__wbindgen_free(ptr4, len4 * 4, 4); }
            if (ptr3) { wasm.__wbindgen_free(ptr3, len3 * 4, 4); }
            if (ptr2) { wasm.__wbindgen_free(ptr2, len2 * 4, 4); }
            if (ptr1) { wasm.__wbindgen_free(ptr1, len1 * 4, 4); }
            if (ptr0) { wasm.__wbindgen_free(ptr0, len0 * 4, 4); }
            throw e;
        }
        wasm.wasmselectcells_addPart(this.__wbg_ptr, ptr0, len0, ptr1, len1, ptr2, len2, ptr3, len3, ptr4, len4);
    }
    /**
     * @param {number} index
     * @returns {Int32Array}
     */
    blockConnectivity(index) {
        const ret = wasm.wasmselectcells_blockConnectivity(this.__wbg_ptr, index);
        return ret;
    }
    /**
     * @param {number} index
     * @returns {Int32Array}
     */
    blockEntityIds(index) {
        const ret = wasm.wasmselectcells_blockEntityIds(this.__wbg_ptr, index);
        return ret;
    }
    /**
     * @param {number} index
     * @returns {Int32Array}
     */
    blockPropertyIds(index) {
        const ret = wasm.wasmselectcells_blockPropertyIds(this.__wbg_ptr, index);
        return ret;
    }
    /**
     * @returns {string}
     */
    constraintsJson() {
        let deferred1_0;
        let deferred1_1;
        try {
            const ret = wasm.wasmselectcells_constraintsJson(this.__wbg_ptr);
            deferred1_0 = ret[0];
            deferred1_1 = ret[1];
            return getStringFromWasm0(ret[0], ret[1]);
        } finally {
            wasm.__wbindgen_free(deferred1_0, deferred1_1, 1);
        }
    }
    /**
     * @returns {Float32Array}
     */
    coords() {
        const ret = wasm.wasmselectcells_coords(this.__wbg_ptr);
        return ret;
    }
    /**
     * @param {number} index
     * @returns {Uint8Array}
     */
    fieldFixed(index) {
        const ret = wasm.wasmselectcells_fieldFixed(this.__wbg_ptr, index);
        return ret;
    }
    /**
     * @param {number} index
     * @returns {Int32Array}
     */
    fieldIds(index) {
        const ret = wasm.wasmselectcells_fieldIds(this.__wbg_ptr, index);
        return ret;
    }
    /**
     * @param {number} index
     * @returns {Float64Array}
     */
    fieldValues(index) {
        const ret = wasm.wasmselectcells_fieldValues(this.__wbg_ptr, index);
        return ret;
    }
    finish() {
        wasm.wasmselectcells_finish(this.__wbg_ptr);
    }
    /**
     * @param {string} meta_json
     * @param {Int32Array | number[]} node_ids
     * @param {Float32Array | number[]} coords
     */
    constructor(meta_json, node_ids, coords) {
        let ptr0, len0, ptr1, len1, ptr2, len2;
        try {
            ptr0 = passStringToWasm0(meta_json, wasm.__wbindgen_malloc, wasm.__wbindgen_realloc);
            len0 = WASM_VECTOR_LEN;
            ptr1 = passArray32ToWasm0(node_ids, wasm.__wbindgen_malloc);
            len1 = WASM_VECTOR_LEN;
            ptr2 = passArrayF32ToWasm0(coords, wasm.__wbindgen_malloc);
            len2 = WASM_VECTOR_LEN;
        } catch (e) {
            if (ptr2) { wasm.__wbindgen_free(ptr2, len2 * 4, 4); }
            if (ptr1) { wasm.__wbindgen_free(ptr1, len1 * 4, 4); }
            if (ptr0) { wasm.__wbindgen_free(ptr0, len0 * 1, 1); }
            throw e;
        }
        const ret = wasm.wasmselectcells_new(ptr0, len0, ptr1, len1, ptr2, len2);
        if (ret[2]) {
            throw takeFromExternrefTable0(ret[1]);
        }
        this.__wbg_ptr = ret[0];
        WasmSelectCellsFinalization.register(this, this.__wbg_ptr, this);
        return this;
    }
    /**
     * @returns {Int32Array}
     */
    nodeIds() {
        const ret = wasm.wasmselectcells_nodeIds(this.__wbg_ptr);
        return ret;
    }
    /**
     * @param {number} index
     * @returns {Int32Array}
     */
    partConditionIds(index) {
        const ret = wasm.wasmselectcells_partConditionIds(this.__wbg_ptr, index);
        return ret;
    }
    /**
     * @param {number} index
     * @returns {Int32Array}
     */
    partConstraintIds(index) {
        const ret = wasm.wasmselectcells_partConstraintIds(this.__wbg_ptr, index);
        return ret;
    }
    /**
     * @param {number} index
     * @returns {Int32Array}
     */
    partElementIds(index) {
        const ret = wasm.wasmselectcells_partElementIds(this.__wbg_ptr, index);
        return ret;
    }
    /**
     * @param {number} index
     * @returns {Int32Array}
     */
    partGeometryIds(index) {
        const ret = wasm.wasmselectcells_partGeometryIds(this.__wbg_ptr, index);
        return ret;
    }
    /**
     * @param {number} index
     * @returns {Int32Array}
     */
    partNodeIds(index) {
        const ret = wasm.wasmselectcells_partNodeIds(this.__wbg_ptr, index);
        return ret;
    }
    /**
     * @returns {string}
     */
    resultJson() {
        let deferred1_0;
        let deferred1_1;
        try {
            const ret = wasm.wasmselectcells_resultJson(this.__wbg_ptr);
            deferred1_0 = ret[0];
            deferred1_1 = ret[1];
            return getStringFromWasm0(ret[0], ret[1]);
        } finally {
            wasm.__wbindgen_free(deferred1_0, deferred1_1, 1);
        }
    }
    /**
     * @param {string} json
     */
    setConstraints(json) {
        const ptr0 = passStringToWasm0(json, wasm.__wbindgen_malloc, wasm.__wbindgen_realloc);
        const len0 = WASM_VECTOR_LEN;
        wasm.wasmselectcells_setConstraints(this.__wbg_ptr, ptr0, len0);
    }
    /**
     * @param {number} kind
     * @param {Int32Array | number[]} ids
     */
    setDead(kind, ids) {
        const val2 = +kind;
        const ptr0 = passArray32ToWasm0(ids, wasm.__wbindgen_malloc);
        const len0 = WASM_VECTOR_LEN;
        wasm.wasmselectcells_setDead(this.__wbg_ptr, val2, ptr0, len0);
    }
    /**
     * @param {number} kind
     * @param {Int32Array | number[]} ids
     */
    setKeep(kind, ids) {
        const val2 = +kind;
        const ptr0 = passArray32ToWasm0(ids, wasm.__wbindgen_malloc);
        const len0 = WASM_VECTOR_LEN;
        wasm.wasmselectcells_setKeep(this.__wbg_ptr, val2, ptr0, len0);
    }
}
if (Symbol.dispose) WasmSelectCells.prototype[Symbol.dispose] = WasmSelectCells.prototype.free;
exports.WasmSelectCells = WasmSelectCells;

class WasmSetElementRadius {
    __destroy_into_raw() {
        const ptr = this.__wbg_ptr;
        this.__wbg_ptr = 0;
        WasmSetElementRadiusFinalization.unregister(this);
        return ptr;
    }
    free() {
        const ptr = this.__destroy_into_raw();
        wasm.__wbg_wasmsetelementradius_free(ptr, 0);
    }
    /**
     * @param {Int32Array | number[]} entity_ids
     */
    addBlock(entity_ids) {
        const ptr0 = passArray32ToWasm0(entity_ids, wasm.__wbindgen_malloc);
        const len0 = WASM_VECTOR_LEN;
        wasm.wasmsetelementradius_addBlock(this.__wbg_ptr, ptr0, len0);
    }
    finish() {
        wasm.wasmsetelementradius_finish(this.__wbg_ptr);
    }
    /**
     * @returns {Int32Array}
     */
    ids() {
        const ret = wasm.wasmsetelementradius_ids(this.__wbg_ptr);
        return ret;
    }
    /**
     * @param {string} meta_json
     * @param {number} value
     * @param {boolean} has_scope
     * @param {Int32Array | number[]} scoped_ids
     * @param {boolean} has_existing
     * @param {Int32Array | number[]} existing_ids
     * @param {Float64Array | number[]} existing_values
     */
    constructor(meta_json, value, has_scope, scoped_ids, has_existing, existing_ids, existing_values) {
        const val5 = +value;
        const val6 = +has_scope;
        const val7 = +has_existing;
        let ptr0, len0, ptr1, len1, ptr2, len2, ptr3, len3;
        try {
            ptr0 = passStringToWasm0(meta_json, wasm.__wbindgen_malloc, wasm.__wbindgen_realloc);
            len0 = WASM_VECTOR_LEN;
            ptr1 = passArray32ToWasm0(scoped_ids, wasm.__wbindgen_malloc);
            len1 = WASM_VECTOR_LEN;
            ptr2 = passArray32ToWasm0(existing_ids, wasm.__wbindgen_malloc);
            len2 = WASM_VECTOR_LEN;
            ptr3 = passArrayF64ToWasm0(existing_values, wasm.__wbindgen_malloc);
            len3 = WASM_VECTOR_LEN;
        } catch (e) {
            if (ptr3) { wasm.__wbindgen_free(ptr3, len3 * 8, 8); }
            if (ptr2) { wasm.__wbindgen_free(ptr2, len2 * 4, 4); }
            if (ptr1) { wasm.__wbindgen_free(ptr1, len1 * 4, 4); }
            if (ptr0) { wasm.__wbindgen_free(ptr0, len0 * 1, 1); }
            throw e;
        }
        const ret = wasm.wasmsetelementradius_new(ptr0, len0, val5, val6, ptr1, len1, val7, ptr2, len2, ptr3, len3);
        if (ret[2]) {
            throw takeFromExternrefTable0(ret[1]);
        }
        this.__wbg_ptr = ret[0];
        WasmSetElementRadiusFinalization.register(this, this.__wbg_ptr, this);
        return this;
    }
    /**
     * @returns {string}
     */
    resultJson() {
        let deferred1_0;
        let deferred1_1;
        try {
            const ret = wasm.wasmsetelementradius_resultJson(this.__wbg_ptr);
            deferred1_0 = ret[0];
            deferred1_1 = ret[1];
            return getStringFromWasm0(ret[0], ret[1]);
        } finally {
            wasm.__wbindgen_free(deferred1_0, deferred1_1, 1);
        }
    }
    /**
     * @returns {Float64Array}
     */
    values() {
        const ret = wasm.wasmsetelementradius_values(this.__wbg_ptr);
        return ret;
    }
}
if (Symbol.dispose) WasmSetElementRadius.prototype[Symbol.dispose] = WasmSetElementRadius.prototype.free;
exports.WasmSetElementRadius = WasmSetElementRadius;

class WasmShellCells {
    __destroy_into_raw() {
        const ptr = this.__wbg_ptr;
        this.__wbg_ptr = 0;
        WasmShellCellsFinalization.unregister(this);
        return ptr;
    }
    free() {
        const ptr = this.__destroy_into_raw();
        wasm.__wbg_wasmshellcells_free(ptr, 0);
    }
    /**
     * @param {number} block_ordinal
     * @param {number} count
     * @param {number} stride
     * @param {number} corner_count
     * @param {Int32Array | number[]} entity_ids
     * @param {boolean} has_property_ids
     * @param {Int32Array | number[]} connectivity
     * @param {Int32Array | number[]} property_ids
     */
    addBlock(block_ordinal, count, stride, corner_count, entity_ids, has_property_ids, connectivity, property_ids) {
        const val4 = +block_ordinal;
        const val5 = +count;
        const val6 = +stride;
        const val7 = +corner_count;
        const val8 = +has_property_ids;
        let ptr0, len0, ptr1, len1, ptr2, len2;
        try {
            ptr0 = passArray32ToWasm0(entity_ids, wasm.__wbindgen_malloc);
            len0 = WASM_VECTOR_LEN;
            ptr1 = passArray32ToWasm0(connectivity, wasm.__wbindgen_malloc);
            len1 = WASM_VECTOR_LEN;
            ptr2 = passArray32ToWasm0(property_ids, wasm.__wbindgen_malloc);
            len2 = WASM_VECTOR_LEN;
        } catch (e) {
            if (ptr2) { wasm.__wbindgen_free(ptr2, len2 * 4, 4); }
            if (ptr1) { wasm.__wbindgen_free(ptr1, len1 * 4, 4); }
            if (ptr0) { wasm.__wbindgen_free(ptr0, len0 * 4, 4); }
            throw e;
        }
        wasm.wasmshellcells_addBlock(this.__wbg_ptr, val4, val5, val6, val7, ptr0, len0, val8, ptr1, len1, ptr2, len2);
    }
    /**
     * @param {number} id
     * @param {number} thickness
     * @param {number} offset
     */
    addProperty(id, thickness, offset) {
        wasm.wasmshellcells_addProperty(this.__wbg_ptr, id, thickness, offset);
    }
    /**
     * @returns {Uint32Array}
     */
    blockOrdinals() {
        const ret = wasm.wasmshellcells_blockOrdinals(this.__wbg_ptr);
        return ret;
    }
    /**
     * @returns {Uint32Array}
     */
    cellIndices() {
        const ret = wasm.wasmshellcells_cellIndices(this.__wbg_ptr);
        return ret;
    }
    /**
     * @returns {Int32Array}
     */
    corners() {
        const ret = wasm.wasmshellcells_corners(this.__wbg_ptr);
        return ret;
    }
    /**
     * @returns {Int32Array}
     */
    entityIds() {
        const ret = wasm.wasmshellcells_entityIds(this.__wbg_ptr);
        return ret;
    }
    /**
     * @param {number} node_count
     * @param {Int32Array | number[]} node_ids
     * @param {Float32Array | number[]} coords
     */
    constructor(node_count, node_ids, coords) {
        const val3 = +node_count;
        let ptr0, len0, ptr1, len1;
        try {
            ptr0 = passArray32ToWasm0(node_ids, wasm.__wbindgen_malloc);
            len0 = WASM_VECTOR_LEN;
            ptr1 = passArrayF32ToWasm0(coords, wasm.__wbindgen_malloc);
            len1 = WASM_VECTOR_LEN;
        } catch (e) {
            if (ptr1) { wasm.__wbindgen_free(ptr1, len1 * 4, 4); }
            if (ptr0) { wasm.__wbindgen_free(ptr0, len0 * 4, 4); }
            throw e;
        }
        const ret = wasm.wasmshellcells_new(val3, ptr0, len0, ptr1, len1);
        this.__wbg_ptr = ret;
        WasmShellCellsFinalization.register(this, this.__wbg_ptr, this);
        return this;
    }
    /**
     * @returns {Float64Array}
     */
    normals() {
        const ret = wasm.wasmshellcells_normals(this.__wbg_ptr);
        return ret;
    }
    /**
     * @returns {Float64Array}
     */
    offsets() {
        const ret = wasm.wasmshellcells_offsets(this.__wbg_ptr);
        return ret;
    }
    /**
     * @returns {number}
     */
    skipped() {
        const ret = wasm.wasmshellcells_skipped(this.__wbg_ptr);
        return ret;
    }
    /**
     * @returns {Float64Array}
     */
    thicknesses() {
        const ret = wasm.wasmshellcells_thicknesses(this.__wbg_ptr);
        return ret;
    }
}
if (Symbol.dispose) WasmShellCells.prototype[Symbol.dispose] = WasmShellCells.prototype.free;
exports.WasmShellCells = WasmShellCells;

class WasmShellSlab {
    __destroy_into_raw() {
        const ptr = this.__wbg_ptr;
        this.__wbg_ptr = 0;
        WasmShellSlabFinalization.unregister(this);
        return ptr;
    }
    free() {
        const ptr = this.__destroy_into_raw();
        wasm.__wbg_wasmshellslab_free(ptr, 0);
    }
    /**
     * @param {Uint8Array | number[]} corner_counts
     * @param {Int32Array | number[]} corners
     * @param {Float64Array | number[]} thicknesses
     * @param {Float64Array | number[]} offsets
     */
    addCells(corner_counts, corners, thicknesses, offsets) {
        let ptr0, len0, ptr1, len1, ptr2, len2, ptr3, len3;
        try {
            ptr0 = passArray8ToWasm0(corner_counts, wasm.__wbindgen_malloc);
            len0 = WASM_VECTOR_LEN;
            ptr1 = passArray32ToWasm0(corners, wasm.__wbindgen_malloc);
            len1 = WASM_VECTOR_LEN;
            ptr2 = passArrayF64ToWasm0(thicknesses, wasm.__wbindgen_malloc);
            len2 = WASM_VECTOR_LEN;
            ptr3 = passArrayF64ToWasm0(offsets, wasm.__wbindgen_malloc);
            len3 = WASM_VECTOR_LEN;
        } catch (e) {
            if (ptr3) { wasm.__wbindgen_free(ptr3, len3 * 8, 8); }
            if (ptr2) { wasm.__wbindgen_free(ptr2, len2 * 8, 8); }
            if (ptr1) { wasm.__wbindgen_free(ptr1, len1 * 4, 4); }
            if (ptr0) { wasm.__wbindgen_free(ptr0, len0 * 1, 1); }
            throw e;
        }
        wasm.wasmshellslab_addCells(this.__wbg_ptr, ptr0, len0, ptr1, len1, ptr2, len2, ptr3, len3);
    }
    /**
     * @param {number} exaggeration
     * @param {Int32Array | number[]} node_ids
     * @param {Float64Array | number[]} node_coords
     */
    constructor(exaggeration, node_ids, node_coords) {
        const val3 = +exaggeration;
        let ptr0, len0, ptr1, len1;
        try {
            ptr0 = passArray32ToWasm0(node_ids, wasm.__wbindgen_malloc);
            len0 = WASM_VECTOR_LEN;
            ptr1 = passArrayF64ToWasm0(node_coords, wasm.__wbindgen_malloc);
            len1 = WASM_VECTOR_LEN;
        } catch (e) {
            if (ptr1) { wasm.__wbindgen_free(ptr1, len1 * 8, 8); }
            if (ptr0) { wasm.__wbindgen_free(ptr0, len0 * 4, 4); }
            throw e;
        }
        const ret = wasm.wasmshellslab_new(val3, ptr0, len0, ptr1, len1);
        this.__wbg_ptr = ret;
        WasmShellSlabFinalization.register(this, this.__wbg_ptr, this);
        return this;
    }
    /**
     * @returns {Float32Array}
     */
    points() {
        const ret = wasm.wasmshellslab_points(this.__wbg_ptr);
        return ret;
    }
    /**
     * @returns {Uint32Array}
     */
    polys() {
        const ret = wasm.wasmshellslab_polys(this.__wbg_ptr);
        return ret;
    }
    /**
     * @returns {number}
     */
    skipped() {
        const ret = wasm.wasmshellslab_skipped(this.__wbg_ptr);
        return ret;
    }
}
if (Symbol.dispose) WasmShellSlab.prototype[Symbol.dispose] = WasmShellSlab.prototype.free;
exports.WasmShellSlab = WasmShellSlab;

class WasmSimplexify {
    __destroy_into_raw() {
        const ptr = this.__wbg_ptr;
        this.__wbg_ptr = 0;
        WasmSimplexifyFinalization.unregister(this);
        return ptr;
    }
    free() {
        const ptr = this.__destroy_into_raw();
        wasm.__wbg_wasmsimplexify_free(ptr, 0);
    }
    /**
     * @param {number} index
     * @param {Int32Array | number[]} entity_ids
     * @param {Int32Array | number[]} property_ids
     * @param {Int32Array | number[]} connectivity
     */
    addBlock(index, entity_ids, property_ids, connectivity) {
        const val4 = +index;
        let ptr0, len0, ptr1, len1, ptr2, len2;
        try {
            ptr0 = passArray32ToWasm0(entity_ids, wasm.__wbindgen_malloc);
            len0 = WASM_VECTOR_LEN;
            ptr1 = passArray32ToWasm0(property_ids, wasm.__wbindgen_malloc);
            len1 = WASM_VECTOR_LEN;
            ptr2 = passArray32ToWasm0(connectivity, wasm.__wbindgen_malloc);
            len2 = WASM_VECTOR_LEN;
        } catch (e) {
            if (ptr2) { wasm.__wbindgen_free(ptr2, len2 * 4, 4); }
            if (ptr1) { wasm.__wbindgen_free(ptr1, len1 * 4, 4); }
            if (ptr0) { wasm.__wbindgen_free(ptr0, len0 * 4, 4); }
            throw e;
        }
        wasm.wasmsimplexify_addBlock(this.__wbg_ptr, val4, ptr0, len0, ptr1, len1, ptr2, len2);
    }
    /**
     * @param {number} index
     * @returns {Int32Array}
     */
    blockConnectivity(index) {
        const ret = wasm.wasmsimplexify_blockConnectivity(this.__wbg_ptr, index);
        return ret;
    }
    /**
     * @param {number} index
     * @returns {Int32Array}
     */
    blockEntityIds(index) {
        const ret = wasm.wasmsimplexify_blockEntityIds(this.__wbg_ptr, index);
        return ret;
    }
    /**
     * @returns {string}
     */
    blockMetaJson() {
        let deferred1_0;
        let deferred1_1;
        try {
            const ret = wasm.wasmsimplexify_blockMetaJson(this.__wbg_ptr);
            deferred1_0 = ret[0];
            deferred1_1 = ret[1];
            return getStringFromWasm0(ret[0], ret[1]);
        } finally {
            wasm.__wbindgen_free(deferred1_0, deferred1_1, 1);
        }
    }
    /**
     * @param {number} index
     * @returns {Int32Array}
     */
    blockPropertyIds(index) {
        const ret = wasm.wasmsimplexify_blockPropertyIds(this.__wbg_ptr, index);
        return ret;
    }
    /**
     * @param {number} index
     * @returns {Int32Array}
     */
    fieldIds(index) {
        const ret = wasm.wasmsimplexify_fieldIds(this.__wbg_ptr, index);
        return ret;
    }
    /**
     * @param {number} index
     * @returns {Float64Array}
     */
    fieldValues(index) {
        const ret = wasm.wasmsimplexify_fieldValues(this.__wbg_ptr, index);
        return ret;
    }
    /**
     * @param {string} meta_json
     */
    constructor(meta_json) {
        const ptr0 = passStringToWasm0(meta_json, wasm.__wbindgen_malloc, wasm.__wbindgen_realloc);
        const len0 = WASM_VECTOR_LEN;
        const ret = wasm.wasmsimplexify_new(ptr0, len0);
        if (ret[2]) {
            throw takeFromExternrefTable0(ret[1]);
        }
        this.__wbg_ptr = ret[0];
        WasmSimplexifyFinalization.register(this, this.__wbg_ptr, this);
        return this;
    }
    /**
     * @returns {number}
     */
    producedSimplices() {
        const ret = wasm.wasmsimplexify_producedSimplices(this.__wbg_ptr);
        return ret >>> 0;
    }
    /**
     * @param {number} kind
     * @param {number} components
     * @param {Int32Array | number[]} ids
     * @param {Float64Array | number[]} values
     * @returns {number}
     */
    replicateField(kind, components, ids, values) {
        const val3 = +kind;
        const val4 = +components;
        let ptr0, len0, ptr1, len1;
        try {
            ptr0 = passArray32ToWasm0(ids, wasm.__wbindgen_malloc);
            len0 = WASM_VECTOR_LEN;
            ptr1 = passArrayF64ToWasm0(values, wasm.__wbindgen_malloc);
            len1 = WASM_VECTOR_LEN;
        } catch (e) {
            if (ptr1) { wasm.__wbindgen_free(ptr1, len1 * 8, 8); }
            if (ptr0) { wasm.__wbindgen_free(ptr0, len0 * 4, 4); }
            throw e;
        }
        const ret = wasm.wasmsimplexify_replicateField(this.__wbg_ptr, val3, val4, ptr0, len0, ptr1, len1);
        return ret >>> 0;
    }
    /**
     * @param {number} kind
     * @param {Int32Array | number[]} ids
     * @returns {Int32Array}
     */
    replicateIds(kind, ids) {
        const val2 = +kind;
        const ptr0 = passArray32ToWasm0(ids, wasm.__wbindgen_malloc);
        const len0 = WASM_VECTOR_LEN;
        const ret = wasm.wasmsimplexify_replicateIds(this.__wbg_ptr, val2, ptr0, len0);
        return ret;
    }
    /**
     * @returns {string}
     */
    skippedJson() {
        let deferred1_0;
        let deferred1_1;
        try {
            const ret = wasm.wasmsimplexify_skippedJson(this.__wbg_ptr);
            deferred1_0 = ret[0];
            deferred1_1 = ret[1];
            return getStringFromWasm0(ret[0], ret[1]);
        } finally {
            wasm.__wbindgen_free(deferred1_0, deferred1_1, 1);
        }
    }
    /**
     * @returns {number}
     */
    splitCells() {
        const ret = wasm.wasmsimplexify_splitCells(this.__wbg_ptr);
        return ret >>> 0;
    }
}
if (Symbol.dispose) WasmSimplexify.prototype[Symbol.dispose] = WasmSimplexify.prototype.free;
exports.WasmSimplexify = WasmSimplexify;

/**
 * Boundary-skin extraction (roadmap item 87, Phase 2).
 */
class WasmSkinExtractor {
    __destroy_into_raw() {
        const ptr = this.__wbg_ptr;
        this.__wbg_ptr = 0;
        WasmSkinExtractorFinalization.unregister(this);
        return ptr;
    }
    free() {
        const ptr = this.__destroy_into_raw();
        wasm.__wbg_wasmskinextractor_free(ptr, 0);
    }
    /**
     * @param {number} vtk_type
     * @param {Int32Array | number[]} connectivity
     * @param {number} count
     * @param {number} stride
     */
    addSurfaceBlock(vtk_type, connectivity, count, stride) {
        const val2 = +vtk_type;
        const val3 = +count;
        const val4 = +stride;
        const ptr0 = passArray32ToWasm0(connectivity, wasm.__wbindgen_malloc);
        const len0 = WASM_VECTOR_LEN;
        wasm.wasmskinextractor_addSurfaceBlock(this.__wbg_ptr, val2, ptr0, len0, val3, val4);
    }
    /**
     * @param {number} vtk_type
     * @param {Int32Array | number[]} connectivity
     * @param {number} count
     * @param {number} stride
     */
    addVolumeBlock(vtk_type, connectivity, count, stride) {
        const val2 = +vtk_type;
        const val3 = +count;
        const val4 = +stride;
        const ptr0 = passArray32ToWasm0(connectivity, wasm.__wbindgen_malloc);
        const len0 = WASM_VECTOR_LEN;
        wasm.wasmskinextractor_addVolumeBlock(this.__wbg_ptr, val2, ptr0, len0, val3, val4);
    }
    /**
     * @returns {number}
     */
    finish() {
        const ret = wasm.wasmskinextractor_finish(this.__wbg_ptr);
        return ret >>> 0;
    }
    /**
     * @param {number} idx
     * @returns {Int32Array}
     */
    groupConnectivity(idx) {
        const ret = wasm.wasmskinextractor_groupConnectivity(this.__wbg_ptr, idx);
        return ret;
    }
    /**
     * @returns {number}
     */
    groupCount() {
        const ret = wasm.wasmskinextractor_groupCount(this.__wbg_ptr);
        return ret >>> 0;
    }
    /**
     * @param {number} idx
     * @returns {Int32Array}
     */
    groupEntityIds(idx) {
        const ret = wasm.wasmskinextractor_groupEntityIds(this.__wbg_ptr, idx);
        return ret;
    }
    /**
     * @param {number} idx
     * @returns {number}
     */
    groupFaceCount(idx) {
        const ret = wasm.wasmskinextractor_groupFaceCount(this.__wbg_ptr, idx);
        return ret >>> 0;
    }
    /**
     * @param {number} idx
     * @returns {number}
     */
    groupStride(idx) {
        const ret = wasm.wasmskinextractor_groupStride(this.__wbg_ptr, idx);
        return ret >>> 0;
    }
    /**
     * @param {number} idx
     * @returns {number}
     */
    groupVtkType(idx) {
        const ret = wasm.wasmskinextractor_groupVtkType(this.__wbg_ptr, idx);
        return ret >>> 0;
    }
    /**
     * @param {Int32Array | number[]} node_ids
     */
    constructor(node_ids) {
        const ptr0 = passArray32ToWasm0(node_ids, wasm.__wbindgen_malloc);
        const len0 = WASM_VECTOR_LEN;
        const ret = wasm.wasmskinextractor_new(ptr0, len0);
        this.__wbg_ptr = ret;
        WasmSkinExtractorFinalization.register(this, this.__wbg_ptr, this);
        return this;
    }
}
if (Symbol.dispose) WasmSkinExtractor.prototype[Symbol.dispose] = WasmSkinExtractor.prototype.free;
exports.WasmSkinExtractor = WasmSkinExtractor;

class WasmSolidSectionResultant {
    __destroy_into_raw() {
        const ptr = this.__wbg_ptr;
        this.__wbg_ptr = 0;
        WasmSolidSectionResultantFinalization.unregister(this);
        return ptr;
    }
    free() {
        const ptr = this.__destroy_into_raw();
        wasm.__wbg_wasmsolidsectionresultant_free(ptr, 0);
    }
    /**
     * @param {number} vtk_type
     * @param {number} count
     * @param {number} stride
     * @param {Int32Array | number[]} entity_ids
     * @param {Int32Array | number[]} connectivity
     */
    addBlock(vtk_type, count, stride, entity_ids, connectivity) {
        const val3 = +vtk_type;
        const val4 = +count;
        const val5 = +stride;
        let ptr0, len0, ptr1, len1;
        try {
            ptr0 = passArray32ToWasm0(entity_ids, wasm.__wbindgen_malloc);
            len0 = WASM_VECTOR_LEN;
            ptr1 = passArray32ToWasm0(connectivity, wasm.__wbindgen_malloc);
            len1 = WASM_VECTOR_LEN;
        } catch (e) {
            if (ptr1) { wasm.__wbindgen_free(ptr1, len1 * 4, 4); }
            if (ptr0) { wasm.__wbindgen_free(ptr0, len0 * 4, 4); }
            throw e;
        }
        wasm.wasmsolidsectionresultant_addBlock(this.__wbg_ptr, val3, val4, val5, ptr0, len0, ptr1, len1);
    }
    /**
     * @param {number} path_id
     * @param {Int32Array | number[]} element_ids
     */
    addPart(path_id, element_ids) {
        const val2 = +path_id;
        const ptr0 = passArray32ToWasm0(element_ids, wasm.__wbindgen_malloc);
        const len0 = WASM_VECTOR_LEN;
        wasm.wasmsolidsectionresultant_addPart(this.__wbg_ptr, val2, ptr0, len0);
    }
    /**
     * @returns {string}
     */
    errorMessage() {
        let deferred1_0;
        let deferred1_1;
        try {
            const ret = wasm.wasmsolidsectionresultant_errorMessage(this.__wbg_ptr);
            deferred1_0 = ret[0];
            deferred1_1 = ret[1];
            return getStringFromWasm0(ret[0], ret[1]);
        } finally {
            wasm.__wbindgen_free(deferred1_0, deferred1_1, 1);
        }
    }
    finish() {
        wasm.wasmsolidsectionresultant_finish(this.__wbg_ptr);
    }
    /**
     * @param {string} meta_json
     * @param {Int32Array | number[]} node_ids
     * @param {Float32Array | number[]} coords
     * @param {Int32Array | number[]} stress_ids
     * @param {Float64Array | number[]} stress_values
     */
    constructor(meta_json, node_ids, coords, stress_ids, stress_values) {
        let ptr0, len0, ptr1, len1, ptr2, len2, ptr3, len3, ptr4, len4;
        try {
            ptr0 = passStringToWasm0(meta_json, wasm.__wbindgen_malloc, wasm.__wbindgen_realloc);
            len0 = WASM_VECTOR_LEN;
            ptr1 = passArray32ToWasm0(node_ids, wasm.__wbindgen_malloc);
            len1 = WASM_VECTOR_LEN;
            ptr2 = passArrayF32ToWasm0(coords, wasm.__wbindgen_malloc);
            len2 = WASM_VECTOR_LEN;
            ptr3 = passArray32ToWasm0(stress_ids, wasm.__wbindgen_malloc);
            len3 = WASM_VECTOR_LEN;
            ptr4 = passArrayF64ToWasm0(stress_values, wasm.__wbindgen_malloc);
            len4 = WASM_VECTOR_LEN;
        } catch (e) {
            if (ptr4) { wasm.__wbindgen_free(ptr4, len4 * 8, 8); }
            if (ptr3) { wasm.__wbindgen_free(ptr3, len3 * 4, 4); }
            if (ptr2) { wasm.__wbindgen_free(ptr2, len2 * 4, 4); }
            if (ptr1) { wasm.__wbindgen_free(ptr1, len1 * 4, 4); }
            if (ptr0) { wasm.__wbindgen_free(ptr0, len0 * 1, 1); }
            throw e;
        }
        const ret = wasm.wasmsolidsectionresultant_new(ptr0, len0, ptr1, len1, ptr2, len2, ptr3, len3, ptr4, len4);
        if (ret[2]) {
            throw takeFromExternrefTable0(ret[1]);
        }
        this.__wbg_ptr = ret[0];
        WasmSolidSectionResultantFinalization.register(this, this.__wbg_ptr, this);
        return this;
    }
    /**
     * @returns {string}
     */
    resultJson() {
        let deferred1_0;
        let deferred1_1;
        try {
            const ret = wasm.wasmsolidsectionresultant_resultJson(this.__wbg_ptr);
            deferred1_0 = ret[0];
            deferred1_1 = ret[1];
            return getStringFromWasm0(ret[0], ret[1]);
        } finally {
            wasm.__wbindgen_free(deferred1_0, deferred1_1, 1);
        }
    }
}
if (Symbol.dispose) WasmSolidSectionResultant.prototype[Symbol.dispose] = WasmSolidSectionResultant.prototype.free;
exports.WasmSolidSectionResultant = WasmSolidSectionResultant;

class WasmSphereStats {
    __destroy_into_raw() {
        const ptr = this.__wbg_ptr;
        this.__wbg_ptr = 0;
        WasmSphereStatsFinalization.unregister(this);
        return ptr;
    }
    free() {
        const ptr = this.__destroy_into_raw();
        wasm.__wbg_wasmspherestats_free(ptr, 0);
    }
    /**
     * @param {number} count
     * @param {Int32Array | number[]} entity_ids
     * @param {Int32Array | number[]} connectivity
     */
    addBlock(count, entity_ids, connectivity) {
        const val3 = +count;
        let ptr0, len0, ptr1, len1;
        try {
            ptr0 = passArray32ToWasm0(entity_ids, wasm.__wbindgen_malloc);
            len0 = WASM_VECTOR_LEN;
            ptr1 = passArray32ToWasm0(connectivity, wasm.__wbindgen_malloc);
            len1 = WASM_VECTOR_LEN;
        } catch (e) {
            if (ptr1) { wasm.__wbindgen_free(ptr1, len1 * 4, 4); }
            if (ptr0) { wasm.__wbindgen_free(ptr0, len0 * 4, 4); }
            throw e;
        }
        wasm.wasmspherestats_addBlock(this.__wbg_ptr, val3, ptr0, len0, ptr1, len1);
    }
    /**
     * @returns {number}
     */
    blockCount() {
        const ret = wasm.wasmspherestats_blockCount(this.__wbg_ptr);
        return ret;
    }
    /**
     * @returns {number}
     */
    cells() {
        const ret = wasm.wasmspherestats_cells(this.__wbg_ptr);
        return ret;
    }
    finish() {
        wasm.wasmspherestats_finish(this.__wbg_ptr);
    }
    /**
     * @param {string} meta_json
     * @param {Int32Array | number[]} field_ids
     * @param {Float64Array | number[]} field_values
     */
    constructor(meta_json, field_ids, field_values) {
        let ptr0, len0, ptr1, len1, ptr2, len2;
        try {
            ptr0 = passStringToWasm0(meta_json, wasm.__wbindgen_malloc, wasm.__wbindgen_realloc);
            len0 = WASM_VECTOR_LEN;
            ptr1 = passArray32ToWasm0(field_ids, wasm.__wbindgen_malloc);
            len1 = WASM_VECTOR_LEN;
            ptr2 = passArrayF64ToWasm0(field_values, wasm.__wbindgen_malloc);
            len2 = WASM_VECTOR_LEN;
        } catch (e) {
            if (ptr2) { wasm.__wbindgen_free(ptr2, len2 * 8, 8); }
            if (ptr1) { wasm.__wbindgen_free(ptr1, len1 * 4, 4); }
            if (ptr0) { wasm.__wbindgen_free(ptr0, len0 * 1, 1); }
            throw e;
        }
        const ret = wasm.wasmspherestats_new(ptr0, len0, ptr1, len1, ptr2, len2);
        if (ret[2]) {
            throw takeFromExternrefTable0(ret[1]);
        }
        this.__wbg_ptr = ret[0];
        WasmSphereStatsFinalization.register(this, this.__wbg_ptr, this);
        return this;
    }
    /**
     * @returns {number}
     */
    radiusMax() {
        const ret = wasm.wasmspherestats_radiusMax(this.__wbg_ptr);
        return ret;
    }
    /**
     * @returns {number}
     */
    radiusMin() {
        const ret = wasm.wasmspherestats_radiusMin(this.__wbg_ptr);
        return ret;
    }
    /**
     * @returns {number}
     */
    withRadius() {
        const ret = wasm.wasmspherestats_withRadius(this.__wbg_ptr);
        return ret;
    }
}
if (Symbol.dispose) WasmSphereStats.prototype[Symbol.dispose] = WasmSphereStats.prototype.free;
exports.WasmSphereStats = WasmSphereStats;

/**
 * STL parse result (roadmap item 87, Phase 3a).
 */
class WasmStlResult {
    static __wrap(ptr) {
        const obj = Object.create(WasmStlResult.prototype);
        obj.__wbg_ptr = ptr;
        WasmStlResultFinalization.register(obj, obj.__wbg_ptr, obj);
        return obj;
    }
    __destroy_into_raw() {
        const ptr = this.__wbg_ptr;
        this.__wbg_ptr = 0;
        WasmStlResultFinalization.unregister(this);
        return ptr;
    }
    free() {
        const ptr = this.__destroy_into_raw();
        wasm.__wbg_wasmstlresult_free(ptr, 0);
    }
    /**
     * @returns {Float32Array}
     */
    coords() {
        const ret = wasm.wasmstlresult_coords(this.__wbg_ptr);
        return ret;
    }
    /**
     * `{nodeCount, solids: [name], diagnostics: [{line, message}]}`.
     * @returns {string}
     */
    metaJson() {
        let deferred1_0;
        let deferred1_1;
        try {
            const ret = wasm.wasmstlresult_metaJson(this.__wbg_ptr);
            deferred1_0 = ret[0];
            deferred1_1 = ret[1];
            return getStringFromWasm0(ret[0], ret[1]);
        } finally {
            wasm.__wbindgen_free(deferred1_0, deferred1_1, 1);
        }
    }
    /**
     * @param {number} idx
     * @returns {Int32Array}
     */
    solidConnectivity(idx) {
        const ret = wasm.wasmstlresult_solidConnectivity(this.__wbg_ptr, idx);
        return ret;
    }
    /**
     * @param {number} idx
     * @returns {Int32Array}
     */
    solidEntityIds(idx) {
        const ret = wasm.wasmstlresult_solidEntityIds(this.__wbg_ptr, idx);
        return ret;
    }
}
if (Symbol.dispose) WasmStlResult.prototype[Symbol.dispose] = WasmStlResult.prototype.free;
exports.WasmStlResult = WasmStlResult;

class WasmStreamlineTracer {
    __destroy_into_raw() {
        const ptr = this.__wbg_ptr;
        this.__wbg_ptr = 0;
        WasmStreamlineTracerFinalization.unregister(this);
        return ptr;
    }
    free() {
        const ptr = this.__destroy_into_raw();
        wasm.__wbg_wasmstreamlinetracer_free(ptr, 0);
    }
    /**
     * @param {number} index
     * @param {Int32Array | number[]} connectivity
     */
    addBlock(index, connectivity) {
        const val2 = +index;
        const ptr0 = passArray32ToWasm0(connectivity, wasm.__wbindgen_malloc);
        const len0 = WASM_VECTOR_LEN;
        wasm.wasmstreamlinetracer_addBlock(this.__wbg_ptr, val2, ptr0, len0);
    }
    /**
     * @returns {string}
     */
    errorMessage() {
        let deferred1_0;
        let deferred1_1;
        try {
            const ret = wasm.wasmstreamlinetracer_errorMessage(this.__wbg_ptr);
            deferred1_0 = ret[0];
            deferred1_1 = ret[1];
            return getStringFromWasm0(ret[0], ret[1]);
        } finally {
            wasm.__wbindgen_free(deferred1_0, deferred1_1, 1);
        }
    }
    finish() {
        wasm.wasmstreamlinetracer_finish(this.__wbg_ptr);
    }
    /**
     * @returns {number}
     */
    lastTermination() {
        const ret = wasm.wasmstreamlinetracer_lastTermination(this.__wbg_ptr);
        return ret >>> 0;
    }
    /**
     * @returns {Float64Array}
     */
    lineArclength() {
        const ret = wasm.wasmstreamlinetracer_lineArclength(this.__wbg_ptr);
        return ret;
    }
    /**
     * @returns {Float64Array}
     */
    linePoints() {
        const ret = wasm.wasmstreamlinetracer_linePoints(this.__wbg_ptr);
        return ret;
    }
    /**
     * @returns {Float64Array}
     */
    lineSpeed() {
        const ret = wasm.wasmstreamlinetracer_lineSpeed(this.__wbg_ptr);
        return ret;
    }
    /**
     * @returns {Float64Array}
     */
    lineVelocity() {
        const ret = wasm.wasmstreamlinetracer_lineVelocity(this.__wbg_ptr);
        return ret;
    }
    /**
     * @param {string} meta_json
     * @param {Int32Array | number[]} node_ids
     * @param {Float32Array | number[]} coords
     * @param {Int32Array | number[]} field_ids
     * @param {Float64Array | number[]} field_values
     */
    constructor(meta_json, node_ids, coords, field_ids, field_values) {
        let ptr0, len0, ptr1, len1, ptr2, len2, ptr3, len3, ptr4, len4;
        try {
            ptr0 = passStringToWasm0(meta_json, wasm.__wbindgen_malloc, wasm.__wbindgen_realloc);
            len0 = WASM_VECTOR_LEN;
            ptr1 = passArray32ToWasm0(node_ids, wasm.__wbindgen_malloc);
            len1 = WASM_VECTOR_LEN;
            ptr2 = passArrayF32ToWasm0(coords, wasm.__wbindgen_malloc);
            len2 = WASM_VECTOR_LEN;
            ptr3 = passArray32ToWasm0(field_ids, wasm.__wbindgen_malloc);
            len3 = WASM_VECTOR_LEN;
            ptr4 = passArrayF64ToWasm0(field_values, wasm.__wbindgen_malloc);
            len4 = WASM_VECTOR_LEN;
        } catch (e) {
            if (ptr4) { wasm.__wbindgen_free(ptr4, len4 * 8, 8); }
            if (ptr3) { wasm.__wbindgen_free(ptr3, len3 * 4, 4); }
            if (ptr2) { wasm.__wbindgen_free(ptr2, len2 * 4, 4); }
            if (ptr1) { wasm.__wbindgen_free(ptr1, len1 * 4, 4); }
            if (ptr0) { wasm.__wbindgen_free(ptr0, len0 * 1, 1); }
            throw e;
        }
        const ret = wasm.wasmstreamlinetracer_new(ptr0, len0, ptr1, len1, ptr2, len2, ptr3, len3, ptr4, len4);
        if (ret[2]) {
            throw takeFromExternrefTable0(ret[1]);
        }
        this.__wbg_ptr = ret[0];
        WasmStreamlineTracerFinalization.register(this, this.__wbg_ptr, this);
        return this;
    }
    /**
     * @param {number} sign
     * @param {number} sx
     * @param {number} sy
     * @param {number} sz
     * @returns {number}
     */
    traceSeed(sign, sx, sy, sz) {
        const ret = wasm.wasmstreamlinetracer_traceSeed(this.__wbg_ptr, sign, sx, sy, sz);
        return ret >>> 0;
    }
}
if (Symbol.dispose) WasmStreamlineTracer.prototype[Symbol.dispose] = WasmStreamlineTracer.prototype.free;
exports.WasmStreamlineTracer = WasmStreamlineTracer;

class WasmStressError {
    __destroy_into_raw() {
        const ptr = this.__wbg_ptr;
        this.__wbg_ptr = 0;
        WasmStressErrorFinalization.unregister(this);
        return ptr;
    }
    free() {
        const ptr = this.__destroy_into_raw();
        wasm.__wbg_wasmstresserror_free(ptr, 0);
    }
    /**
     * @param {string} name
     * @param {number} stride
     * @param {number} count
     * @param {Int32Array | number[]} entity_ids
     * @param {Int32Array | number[]} property_ids
     * @param {Int32Array | number[]} connectivity
     */
    addBlock(name, stride, count, entity_ids, property_ids, connectivity) {
        const val5 = +stride;
        const val6 = +count;
        let ptr0, len0, ptr1, len1, ptr2, len2, ptr3, len3;
        try {
            ptr0 = passStringToWasm0(name, wasm.__wbindgen_malloc, wasm.__wbindgen_realloc);
            len0 = WASM_VECTOR_LEN;
            ptr1 = passArray32ToWasm0(entity_ids, wasm.__wbindgen_malloc);
            len1 = WASM_VECTOR_LEN;
            ptr2 = passArray32ToWasm0(property_ids, wasm.__wbindgen_malloc);
            len2 = WASM_VECTOR_LEN;
            ptr3 = passArray32ToWasm0(connectivity, wasm.__wbindgen_malloc);
            len3 = WASM_VECTOR_LEN;
        } catch (e) {
            if (ptr3) { wasm.__wbindgen_free(ptr3, len3 * 4, 4); }
            if (ptr2) { wasm.__wbindgen_free(ptr2, len2 * 4, 4); }
            if (ptr1) { wasm.__wbindgen_free(ptr1, len1 * 4, 4); }
            if (ptr0) { wasm.__wbindgen_free(ptr0, len0 * 1, 1); }
            throw e;
        }
        wasm.wasmstresserror_addBlock(this.__wbg_ptr, ptr0, len0, val5, val6, ptr1, len1, ptr2, len2, ptr3, len3);
    }
    /**
     * @param {number} group_id
     * @param {Int32Array | number[]} element_ids
     */
    addPart(group_id, element_ids) {
        const val2 = +group_id;
        const ptr0 = passArray32ToWasm0(element_ids, wasm.__wbindgen_malloc);
        const len0 = WASM_VECTOR_LEN;
        wasm.wasmstresserror_addPart(this.__wbg_ptr, val2, ptr0, len0);
    }
    /**
     * @returns {Int32Array}
     */
    elementIds() {
        const ret = wasm.wasmstresserror_elementIds(this.__wbg_ptr);
        return ret;
    }
    /**
     * @returns {number}
     */
    energyError() {
        const ret = wasm.wasmstresserror_energyError(this.__wbg_ptr);
        return ret;
    }
    finish() {
        wasm.wasmstresserror_finish(this.__wbg_ptr);
    }
    /**
     * @returns {Int32Array}
     */
    flaggedIds() {
        const ret = wasm.wasmstresserror_flaggedIds(this.__wbg_ptr);
        return ret;
    }
    /**
     * @param {string} meta_json
     * @param {Int32Array | number[]} node_ids
     * @param {Float32Array | number[]} coords
     * @param {Int32Array | number[]} disp_ids
     * @param {Float64Array | number[]} disp_values
     * @param {number} disp_components
     */
    constructor(meta_json, node_ids, coords, disp_ids, disp_values, disp_components) {
        const val6 = +disp_components;
        let ptr0, len0, ptr1, len1, ptr2, len2, ptr3, len3, ptr4, len4;
        try {
            ptr0 = passStringToWasm0(meta_json, wasm.__wbindgen_malloc, wasm.__wbindgen_realloc);
            len0 = WASM_VECTOR_LEN;
            ptr1 = passArray32ToWasm0(node_ids, wasm.__wbindgen_malloc);
            len1 = WASM_VECTOR_LEN;
            ptr2 = passArrayF32ToWasm0(coords, wasm.__wbindgen_malloc);
            len2 = WASM_VECTOR_LEN;
            ptr3 = passArray32ToWasm0(disp_ids, wasm.__wbindgen_malloc);
            len3 = WASM_VECTOR_LEN;
            ptr4 = passArrayF64ToWasm0(disp_values, wasm.__wbindgen_malloc);
            len4 = WASM_VECTOR_LEN;
        } catch (e) {
            if (ptr4) { wasm.__wbindgen_free(ptr4, len4 * 8, 8); }
            if (ptr3) { wasm.__wbindgen_free(ptr3, len3 * 4, 4); }
            if (ptr2) { wasm.__wbindgen_free(ptr2, len2 * 4, 4); }
            if (ptr1) { wasm.__wbindgen_free(ptr1, len1 * 4, 4); }
            if (ptr0) { wasm.__wbindgen_free(ptr0, len0 * 1, 1); }
            throw e;
        }
        const ret = wasm.wasmstresserror_new(ptr0, len0, ptr1, len1, ptr2, len2, ptr3, len3, ptr4, len4, val6);
        if (ret[2]) {
            throw takeFromExternrefTable0(ret[1]);
        }
        this.__wbg_ptr = ret[0];
        WasmStressErrorFinalization.register(this, this.__wbg_ptr, this);
        return this;
    }
    /**
     * @returns {number}
     */
    numEvaluated() {
        const ret = wasm.wasmstresserror_numEvaluated(this.__wbg_ptr);
        return ret >>> 0;
    }
    /**
     * @returns {number}
     */
    numSkipped() {
        const ret = wasm.wasmstresserror_numSkipped(this.__wbg_ptr);
        return ret >>> 0;
    }
    /**
     * @returns {number}
     */
    relativeErrorPercent() {
        const ret = wasm.wasmstresserror_relativeErrorPercent(this.__wbg_ptr);
        return ret;
    }
    /**
     * @returns {number}
     */
    strainEnergyNorm() {
        const ret = wasm.wasmstresserror_strainEnergyNorm(this.__wbg_ptr);
        return ret;
    }
    /**
     * @returns {Float64Array}
     */
    values() {
        const ret = wasm.wasmstresserror_values(this.__wbg_ptr);
        return ret;
    }
}
if (Symbol.dispose) WasmStressError.prototype[Symbol.dispose] = WasmStressError.prototype.free;
exports.WasmStressError = WasmStressError;

class WasmStressLinearization {
    __destroy_into_raw() {
        const ptr = this.__wbg_ptr;
        this.__wbg_ptr = 0;
        WasmStressLinearizationFinalization.unregister(this);
        return ptr;
    }
    free() {
        const ptr = this.__destroy_into_raw();
        wasm.__wbg_wasmstresslinearization_free(ptr, 0);
    }
    /**
     * @param {number} index
     * @param {Int32Array | number[]} connectivity
     */
    addBlock(index, connectivity) {
        const val2 = +index;
        const ptr0 = passArray32ToWasm0(connectivity, wasm.__wbindgen_malloc);
        const len0 = WASM_VECTOR_LEN;
        wasm.wasmstresslinearization_addBlock(this.__wbg_ptr, val2, ptr0, len0);
    }
    /**
     * @returns {string}
     */
    errorMessage() {
        let deferred1_0;
        let deferred1_1;
        try {
            const ret = wasm.wasmstresslinearization_errorMessage(this.__wbg_ptr);
            deferred1_0 = ret[0];
            deferred1_1 = ret[1];
            return getStringFromWasm0(ret[0], ret[1]);
        } finally {
            wasm.__wbindgen_free(deferred1_0, deferred1_1, 1);
        }
    }
    finish() {
        wasm.wasmstresslinearization_finish(this.__wbg_ptr);
    }
    /**
     * @param {string} meta_json
     * @param {Int32Array | number[]} node_ids
     * @param {Float32Array | number[]} coords
     * @param {Int32Array | number[]} field_ids
     * @param {Float64Array | number[]} field_values
     * @param {Float64Array | number[]} positions
     * @param {Float64Array | number[]} distances
     */
    constructor(meta_json, node_ids, coords, field_ids, field_values, positions, distances) {
        let ptr0, len0, ptr1, len1, ptr2, len2, ptr3, len3, ptr4, len4, ptr5, len5, ptr6, len6;
        try {
            ptr0 = passStringToWasm0(meta_json, wasm.__wbindgen_malloc, wasm.__wbindgen_realloc);
            len0 = WASM_VECTOR_LEN;
            ptr1 = passArray32ToWasm0(node_ids, wasm.__wbindgen_malloc);
            len1 = WASM_VECTOR_LEN;
            ptr2 = passArrayF32ToWasm0(coords, wasm.__wbindgen_malloc);
            len2 = WASM_VECTOR_LEN;
            ptr3 = passArray32ToWasm0(field_ids, wasm.__wbindgen_malloc);
            len3 = WASM_VECTOR_LEN;
            ptr4 = passArrayF64ToWasm0(field_values, wasm.__wbindgen_malloc);
            len4 = WASM_VECTOR_LEN;
            ptr5 = passArrayF64ToWasm0(positions, wasm.__wbindgen_malloc);
            len5 = WASM_VECTOR_LEN;
            ptr6 = passArrayF64ToWasm0(distances, wasm.__wbindgen_malloc);
            len6 = WASM_VECTOR_LEN;
        } catch (e) {
            if (ptr6) { wasm.__wbindgen_free(ptr6, len6 * 8, 8); }
            if (ptr5) { wasm.__wbindgen_free(ptr5, len5 * 8, 8); }
            if (ptr4) { wasm.__wbindgen_free(ptr4, len4 * 8, 8); }
            if (ptr3) { wasm.__wbindgen_free(ptr3, len3 * 4, 4); }
            if (ptr2) { wasm.__wbindgen_free(ptr2, len2 * 4, 4); }
            if (ptr1) { wasm.__wbindgen_free(ptr1, len1 * 4, 4); }
            if (ptr0) { wasm.__wbindgen_free(ptr0, len0 * 1, 1); }
            throw e;
        }
        const ret = wasm.wasmstresslinearization_new(ptr0, len0, ptr1, len1, ptr2, len2, ptr3, len3, ptr4, len4, ptr5, len5, ptr6, len6);
        if (ret[2]) {
            throw takeFromExternrefTable0(ret[1]);
        }
        this.__wbg_ptr = ret[0];
        WasmStressLinearizationFinalization.register(this, this.__wbg_ptr, this);
        return this;
    }
    /**
     * @returns {string}
     */
    reportJson() {
        let deferred1_0;
        let deferred1_1;
        try {
            const ret = wasm.wasmstresslinearization_reportJson(this.__wbg_ptr);
            deferred1_0 = ret[0];
            deferred1_1 = ret[1];
            return getStringFromWasm0(ret[0], ret[1]);
        } finally {
            wasm.__wbindgen_free(deferred1_0, deferred1_1, 1);
        }
    }
    /**
     * @returns {Float64Array}
     */
    sampleData() {
        const ret = wasm.wasmstresslinearization_sampleData(this.__wbg_ptr);
        return ret;
    }
}
if (Symbol.dispose) WasmStressLinearization.prototype[Symbol.dispose] = WasmStressLinearization.prototype.free;
exports.WasmStressLinearization = WasmStressLinearization;

/**
 * Surface-defect walk behind `surfaceDefects.ts` (roadmap item 87, Phase 3d).
 */
class WasmSurfaceDefects {
    __destroy_into_raw() {
        const ptr = this.__wbg_ptr;
        this.__wbg_ptr = 0;
        WasmSurfaceDefectsFinalization.unregister(this);
        return ptr;
    }
    free() {
        const ptr = this.__destroy_into_raw();
        wasm.__wbg_wasmsurfacedefects_free(ptr, 0);
    }
    /**
     * @param {number} corners
     * @param {number} stride
     * @param {Int32Array | number[]} connectivity
     * @param {number} count
     */
    addBlock(corners, stride, connectivity, count) {
        const val2 = +corners;
        const val3 = +stride;
        const val4 = +count;
        const ptr0 = passArray32ToWasm0(connectivity, wasm.__wbindgen_malloc);
        const len0 = WASM_VECTOR_LEN;
        wasm.wasmsurfacedefects_addBlock(this.__wbg_ptr, val2, val3, ptr0, len0, val4);
    }
    /**
     * @returns {Int32Array}
     */
    boundaryEdges() {
        const ret = wasm.wasmsurfacedefects_boundaryEdges(this.__wbg_ptr);
        return ret;
    }
    /**
     * @returns {Uint32Array}
     */
    degenerateFaces() {
        const ret = wasm.wasmsurfacedefects_degenerateFaces(this.__wbg_ptr);
        return ret;
    }
    /**
     * @returns {number}
     */
    faceCount() {
        const ret = wasm.wasmsurfacedefects_faceCount(this.__wbg_ptr);
        return ret >>> 0;
    }
    /**
     * @returns {Uint32Array}
     */
    inconsistentFaces() {
        const ret = wasm.wasmsurfacedefects_inconsistentFaces(this.__wbg_ptr);
        return ret;
    }
    /**
     * @param {Int32Array | number[]} node_ids
     * @param {Float32Array | number[]} coords
     */
    constructor(node_ids, coords) {
        let ptr0, len0, ptr1, len1;
        try {
            ptr0 = passArray32ToWasm0(node_ids, wasm.__wbindgen_malloc);
            len0 = WASM_VECTOR_LEN;
            ptr1 = passArrayF32ToWasm0(coords, wasm.__wbindgen_malloc);
            len1 = WASM_VECTOR_LEN;
        } catch (e) {
            if (ptr1) { wasm.__wbindgen_free(ptr1, len1 * 4, 4); }
            if (ptr0) { wasm.__wbindgen_free(ptr0, len0 * 4, 4); }
            throw e;
        }
        const ret = wasm.wasmsurfacedefects_new(ptr0, len0, ptr1, len1);
        this.__wbg_ptr = ret;
        WasmSurfaceDefectsFinalization.register(this, this.__wbg_ptr, this);
        return this;
    }
    /**
     * @returns {Int32Array}
     */
    nonManifoldEdges() {
        const ret = wasm.wasmsurfacedefects_nonManifoldEdges(this.__wbg_ptr);
        return ret;
    }
}
if (Symbol.dispose) WasmSurfaceDefects.prototype[Symbol.dispose] = WasmSurfaceDefects.prototype.free;
exports.WasmSurfaceDefects = WasmSurfaceDefects;

/**
 * Boundary triangles behind the STL/OBJ/PLY writers (roadmap item 87, Phase 3d).
 */
class WasmSurfaceTris {
    __destroy_into_raw() {
        const ptr = this.__wbg_ptr;
        this.__wbg_ptr = 0;
        WasmSurfaceTrisFinalization.unregister(this);
        return ptr;
    }
    free() {
        const ptr = this.__destroy_into_raw();
        wasm.__wbg_wasmsurfacetris_free(ptr, 0);
    }
    /**
     * @param {boolean} volume
     * @param {number} corners
     * @param {Int32Array | number[]} faces
     * @param {number} stride
     * @param {Int32Array | number[]} connectivity
     * @param {number} count
     */
    addBlock(volume, corners, faces, stride, connectivity, count) {
        const val3 = +volume;
        const val4 = +corners;
        const val5 = +stride;
        const val6 = +count;
        let ptr0, len0, ptr1, len1;
        try {
            ptr0 = passArray32ToWasm0(faces, wasm.__wbindgen_malloc);
            len0 = WASM_VECTOR_LEN;
            ptr1 = passArray32ToWasm0(connectivity, wasm.__wbindgen_malloc);
            len1 = WASM_VECTOR_LEN;
        } catch (e) {
            if (ptr1) { wasm.__wbindgen_free(ptr1, len1 * 4, 4); }
            if (ptr0) { wasm.__wbindgen_free(ptr0, len0 * 4, 4); }
            throw e;
        }
        wasm.wasmsurfacetris_addBlock(this.__wbg_ptr, val3, val4, ptr0, len0, val5, ptr1, len1, val6);
    }
    /**
     * @param {boolean} volume_only
     * @returns {Uint32Array}
     */
    finish(volume_only) {
        const ret = wasm.wasmsurfacetris_finish(this.__wbg_ptr, volume_only);
        return ret;
    }
    /**
     * @param {Int32Array | number[]} node_ids
     */
    constructor(node_ids) {
        const ptr0 = passArray32ToWasm0(node_ids, wasm.__wbindgen_malloc);
        const len0 = WASM_VECTOR_LEN;
        const ret = wasm.wasmsurfacetris_new(ptr0, len0);
        this.__wbg_ptr = ret;
        WasmSurfaceTrisFinalization.register(this, this.__wbg_ptr, this);
        return this;
    }
}
if (Symbol.dispose) WasmSurfaceTris.prototype[Symbol.dispose] = WasmSurfaceTris.prototype.free;
exports.WasmSurfaceTris = WasmSurfaceTris;

class WasmTemporalStats {
    __destroy_into_raw() {
        const ptr = this.__wbg_ptr;
        this.__wbg_ptr = 0;
        WasmTemporalStatsFinalization.unregister(this);
        return ptr;
    }
    free() {
        const ptr = this.__destroy_into_raw();
        wasm.__wbg_wasmtemporalstats_free(ptr, 0);
    }
    /**
     * @param {number} components
     * @param {number} time
     * @param {number} weight
     * @param {Int32Array | number[]} ids
     * @param {Float64Array | number[]} values
     */
    addFrame(components, time, weight, ids, values) {
        const val3 = +components;
        const val4 = +time;
        const val5 = +weight;
        let ptr0, len0, ptr1, len1;
        try {
            ptr0 = passArray32ToWasm0(ids, wasm.__wbindgen_malloc);
            len0 = WASM_VECTOR_LEN;
            ptr1 = passArrayF64ToWasm0(values, wasm.__wbindgen_malloc);
            len1 = WASM_VECTOR_LEN;
        } catch (e) {
            if (ptr1) { wasm.__wbindgen_free(ptr1, len1 * 8, 8); }
            if (ptr0) { wasm.__wbindgen_free(ptr0, len0 * 4, 4); }
            throw e;
        }
        wasm.wasmtemporalstats_addFrame(this.__wbg_ptr, val3, val4, val5, ptr0, len0, ptr1, len1);
    }
    /**
     * @param {number} frames_processed
     * @param {number} missing_field_frames
     */
    finish(frames_processed, missing_field_frames) {
        wasm.wasmtemporalstats_finish(this.__wbg_ptr, frames_processed, missing_field_frames);
    }
    /**
     * @returns {Float64Array}
     */
    gapsValues() {
        const ret = wasm.wasmtemporalstats_gapsValues(this.__wbg_ptr);
        return ret;
    }
    /**
     * @returns {Int32Array}
     */
    ids() {
        const ret = wasm.wasmtemporalstats_ids(this.__wbg_ptr);
        return ret;
    }
    /**
     * @returns {Float64Array}
     */
    maxValues() {
        const ret = wasm.wasmtemporalstats_maxValues(this.__wbg_ptr);
        return ret;
    }
    /**
     * @returns {Float64Array}
     */
    meanValues() {
        const ret = wasm.wasmtemporalstats_meanValues(this.__wbg_ptr);
        return ret;
    }
    /**
     * @returns {Float64Array}
     */
    minValues() {
        const ret = wasm.wasmtemporalstats_minValues(this.__wbg_ptr);
        return ret;
    }
    /**
     * @param {string} meta_json
     */
    constructor(meta_json) {
        const ptr0 = passStringToWasm0(meta_json, wasm.__wbindgen_malloc, wasm.__wbindgen_realloc);
        const len0 = WASM_VECTOR_LEN;
        const ret = wasm.wasmtemporalstats_new(ptr0, len0);
        if (ret[2]) {
            throw takeFromExternrefTable0(ret[1]);
        }
        this.__wbg_ptr = ret[0];
        WasmTemporalStatsFinalization.register(this, this.__wbg_ptr, this);
        return this;
    }
    /**
     * @returns {string}
     */
    resultJson() {
        let deferred1_0;
        let deferred1_1;
        try {
            const ret = wasm.wasmtemporalstats_resultJson(this.__wbg_ptr);
            deferred1_0 = ret[0];
            deferred1_1 = ret[1];
            return getStringFromWasm0(ret[0], ret[1]);
        } finally {
            wasm.__wbindgen_free(deferred1_0, deferred1_1, 1);
        }
    }
    /**
     * @returns {Float64Array}
     */
    rmsValues() {
        const ret = wasm.wasmtemporalstats_rmsValues(this.__wbg_ptr);
        return ret;
    }
    /**
     * @returns {Float64Array}
     */
    stdValues() {
        const ret = wasm.wasmtemporalstats_stdValues(this.__wbg_ptr);
        return ret;
    }
    /**
     * @returns {Float64Array}
     */
    timeOfMaxValues() {
        const ret = wasm.wasmtemporalstats_timeOfMaxValues(this.__wbg_ptr);
        return ret;
    }
}
if (Symbol.dispose) WasmTemporalStats.prototype[Symbol.dispose] = WasmTemporalStats.prototype.free;
exports.WasmTemporalStats = WasmTemporalStats;

class WasmTensorInvariants {
    __destroy_into_raw() {
        const ptr = this.__wbg_ptr;
        this.__wbg_ptr = 0;
        WasmTensorInvariantsFinalization.unregister(this);
        return ptr;
    }
    free() {
        const ptr = this.__destroy_into_raw();
        wasm.__wbg_wasmtensorinvariants_free(ptr, 0);
    }
    /**
     * @param {number} block_kind
     * @param {number} count
     * @param {number} stride
     * @param {Int32Array | number[]} entity_ids
     * @param {Int32Array | number[]} connectivity
     */
    addBlock(block_kind, count, stride, entity_ids, connectivity) {
        const val3 = +block_kind;
        const val4 = +count;
        const val5 = +stride;
        let ptr0, len0, ptr1, len1;
        try {
            ptr0 = passArray32ToWasm0(entity_ids, wasm.__wbindgen_malloc);
            len0 = WASM_VECTOR_LEN;
            ptr1 = passArray32ToWasm0(connectivity, wasm.__wbindgen_malloc);
            len1 = WASM_VECTOR_LEN;
        } catch (e) {
            if (ptr1) { wasm.__wbindgen_free(ptr1, len1 * 4, 4); }
            if (ptr0) { wasm.__wbindgen_free(ptr0, len0 * 4, 4); }
            throw e;
        }
        wasm.wasmtensorinvariants_addBlock(this.__wbg_ptr, val3, val4, val5, ptr0, len0, ptr1, len1);
    }
    /**
     * @returns {Float64Array}
     */
    cylindricalBuffer() {
        const ret = wasm.wasmtensorinvariants_cylindricalBuffer(this.__wbg_ptr);
        return ret;
    }
    finish() {
        const ret = wasm.wasmtensorinvariants_finish(this.__wbg_ptr);
        if (ret[1]) {
            throw takeFromExternrefTable0(ret[0]);
        }
    }
    /**
     * @returns {Float32Array}
     */
    glyphAxes() {
        const ret = wasm.wasmtensorinvariants_glyphAxes(this.__wbg_ptr);
        return ret;
    }
    /**
     * @returns {number}
     */
    glyphCount() {
        const ret = wasm.wasmtensorinvariants_glyphCount(this.__wbg_ptr);
        return ret >>> 0;
    }
    /**
     * @returns {Float32Array}
     */
    glyphPoints() {
        const ret = wasm.wasmtensorinvariants_glyphPoints(this.__wbg_ptr);
        return ret;
    }
    /**
     * @returns {Float32Array}
     */
    glyphValues() {
        const ret = wasm.wasmtensorinvariants_glyphValues(this.__wbg_ptr);
        return ret;
    }
    /**
     * @param {number} k
     * @returns {Float64Array}
     */
    invariantBuffer(k) {
        const ret = wasm.wasmtensorinvariants_invariantBuffer(this.__wbg_ptr, k);
        return ret;
    }
    /**
     * @param {string} meta_json
     * @param {Int32Array | number[]} node_ids
     * @param {Float32Array | number[]} coords
     */
    constructor(meta_json, node_ids, coords) {
        let ptr0, len0, ptr1, len1, ptr2, len2;
        try {
            ptr0 = passStringToWasm0(meta_json, wasm.__wbindgen_malloc, wasm.__wbindgen_realloc);
            len0 = WASM_VECTOR_LEN;
            ptr1 = passArray32ToWasm0(node_ids, wasm.__wbindgen_malloc);
            len1 = WASM_VECTOR_LEN;
            ptr2 = passArrayF32ToWasm0(coords, wasm.__wbindgen_malloc);
            len2 = WASM_VECTOR_LEN;
        } catch (e) {
            if (ptr2) { wasm.__wbindgen_free(ptr2, len2 * 4, 4); }
            if (ptr1) { wasm.__wbindgen_free(ptr1, len1 * 4, 4); }
            if (ptr0) { wasm.__wbindgen_free(ptr0, len0 * 1, 1); }
            throw e;
        }
        const ret = wasm.wasmtensorinvariants_new(ptr0, len0, ptr1, len1, ptr2, len2);
        if (ret[2]) {
            throw takeFromExternrefTable0(ret[1]);
        }
        this.__wbg_ptr = ret[0];
        WasmTensorInvariantsFinalization.register(this, this.__wbg_ptr, this);
        return this;
    }
    /**
     * @param {Int32Array | number[]} ids
     * @param {Float64Array | number[]} values
     */
    setField(ids, values) {
        let ptr0, len0, ptr1, len1;
        try {
            ptr0 = passArray32ToWasm0(ids, wasm.__wbindgen_malloc);
            len0 = WASM_VECTOR_LEN;
            ptr1 = passArrayF64ToWasm0(values, wasm.__wbindgen_malloc);
            len1 = WASM_VECTOR_LEN;
        } catch (e) {
            if (ptr1) { wasm.__wbindgen_free(ptr1, len1 * 8, 8); }
            if (ptr0) { wasm.__wbindgen_free(ptr0, len0 * 4, 4); }
            throw e;
        }
        wasm.wasmtensorinvariants_setField(this.__wbg_ptr, ptr0, len0, ptr1, len1);
    }
}
if (Symbol.dispose) WasmTensorInvariants.prototype[Symbol.dispose] = WasmTensorInvariants.prototype.free;
exports.WasmTensorInvariants = WasmTensorInvariants;

class WasmThresholdCells {
    __destroy_into_raw() {
        const ptr = this.__wbg_ptr;
        this.__wbg_ptr = 0;
        WasmThresholdCellsFinalization.unregister(this);
        return ptr;
    }
    free() {
        const ptr = this.__destroy_into_raw();
        wasm.__wbg_wasmthresholdcells_free(ptr, 0);
    }
    /**
     * @param {number} kind
     * @param {number} count
     * @param {number} stride
     * @param {Int32Array | number[]} entity_ids
     * @param {Int32Array | number[]} connectivity
     */
    addBlock(kind, count, stride, entity_ids, connectivity) {
        const val3 = +kind;
        const val4 = +count;
        const val5 = +stride;
        let ptr0, len0, ptr1, len1;
        try {
            ptr0 = passArray32ToWasm0(entity_ids, wasm.__wbindgen_malloc);
            len0 = WASM_VECTOR_LEN;
            ptr1 = passArray32ToWasm0(connectivity, wasm.__wbindgen_malloc);
            len1 = WASM_VECTOR_LEN;
        } catch (e) {
            if (ptr1) { wasm.__wbindgen_free(ptr1, len1 * 4, 4); }
            if (ptr0) { wasm.__wbindgen_free(ptr0, len0 * 4, 4); }
            throw e;
        }
        wasm.wasmthresholdcells_addBlock(this.__wbg_ptr, val3, val4, val5, ptr0, len0, ptr1, len1);
    }
    /**
     * @returns {Int32Array}
     */
    conditionIds() {
        const ret = wasm.wasmthresholdcells_conditionIds(this.__wbg_ptr);
        return ret;
    }
    /**
     * @returns {Int32Array}
     */
    elementIds() {
        const ret = wasm.wasmthresholdcells_elementIds(this.__wbg_ptr);
        return ret;
    }
    finish() {
        wasm.wasmthresholdcells_finish(this.__wbg_ptr);
    }
    /**
     * @param {string} meta_json
     * @param {number} components
     * @param {number} lo
     * @param {number} hi
     * @param {Int32Array | number[]} field_ids
     * @param {Float64Array | number[]} field_values
     */
    constructor(meta_json, components, lo, hi, field_ids, field_values) {
        const val4 = +components;
        const val5 = +lo;
        const val6 = +hi;
        let ptr0, len0, ptr1, len1, ptr2, len2;
        try {
            ptr0 = passStringToWasm0(meta_json, wasm.__wbindgen_malloc, wasm.__wbindgen_realloc);
            len0 = WASM_VECTOR_LEN;
            ptr1 = passArray32ToWasm0(field_ids, wasm.__wbindgen_malloc);
            len1 = WASM_VECTOR_LEN;
            ptr2 = passArrayF64ToWasm0(field_values, wasm.__wbindgen_malloc);
            len2 = WASM_VECTOR_LEN;
        } catch (e) {
            if (ptr2) { wasm.__wbindgen_free(ptr2, len2 * 8, 8); }
            if (ptr1) { wasm.__wbindgen_free(ptr1, len1 * 4, 4); }
            if (ptr0) { wasm.__wbindgen_free(ptr0, len0 * 1, 1); }
            throw e;
        }
        const ret = wasm.wasmthresholdcells_new(ptr0, len0, val4, val5, val6, ptr1, len1, ptr2, len2);
        if (ret[2]) {
            throw takeFromExternrefTable0(ret[1]);
        }
        this.__wbg_ptr = ret[0];
        WasmThresholdCellsFinalization.register(this, this.__wbg_ptr, this);
        return this;
    }
}
if (Symbol.dispose) WasmThresholdCells.prototype[Symbol.dispose] = WasmThresholdCells.prototype.free;
exports.WasmThresholdCells = WasmThresholdCells;

class WasmTimeExtrude {
    __destroy_into_raw() {
        const ptr = this.__wbg_ptr;
        this.__wbg_ptr = 0;
        WasmTimeExtrudeFinalization.unregister(this);
        return ptr;
    }
    free() {
        const ptr = this.__destroy_into_raw();
        wasm.__wbg_wasmtimeextrude_free(ptr, 0);
    }
    /**
     * @param {number} count
     * @param {number} stride
     * @param {Int32Array | number[]} entity_ids
     * @param {boolean} has_property_ids
     * @param {Int32Array | number[]} connectivity
     * @param {Int32Array | number[]} property_ids
     */
    addBlock(count, stride, entity_ids, has_property_ids, connectivity, property_ids) {
        const val4 = +count;
        const val5 = +stride;
        const val6 = +has_property_ids;
        let ptr0, len0, ptr1, len1, ptr2, len2;
        try {
            ptr0 = passArray32ToWasm0(entity_ids, wasm.__wbindgen_malloc);
            len0 = WASM_VECTOR_LEN;
            ptr1 = passArray32ToWasm0(connectivity, wasm.__wbindgen_malloc);
            len1 = WASM_VECTOR_LEN;
            ptr2 = passArray32ToWasm0(property_ids, wasm.__wbindgen_malloc);
            len2 = WASM_VECTOR_LEN;
        } catch (e) {
            if (ptr2) { wasm.__wbindgen_free(ptr2, len2 * 4, 4); }
            if (ptr1) { wasm.__wbindgen_free(ptr1, len1 * 4, 4); }
            if (ptr0) { wasm.__wbindgen_free(ptr0, len0 * 4, 4); }
            throw e;
        }
        wasm.wasmtimeextrude_addBlock(this.__wbg_ptr, val4, val5, ptr0, len0, val6, ptr1, len1, ptr2, len2);
    }
    /**
     * @param {number} field_index
     * @param {number} k
     * @param {Int32Array | number[]} ids
     * @param {Float64Array | number[]} values
     */
    addFieldFrame(field_index, k, ids, values) {
        const val3 = +field_index;
        const val4 = +k;
        let ptr0, len0, ptr1, len1;
        try {
            ptr0 = passArray32ToWasm0(ids, wasm.__wbindgen_malloc);
            len0 = WASM_VECTOR_LEN;
            ptr1 = passArrayF64ToWasm0(values, wasm.__wbindgen_malloc);
            len1 = WASM_VECTOR_LEN;
        } catch (e) {
            if (ptr1) { wasm.__wbindgen_free(ptr1, len1 * 8, 8); }
            if (ptr0) { wasm.__wbindgen_free(ptr0, len0 * 4, 4); }
            throw e;
        }
        wasm.wasmtimeextrude_addFieldFrame(this.__wbg_ptr, val3, val4, ptr0, len0, ptr1, len1);
    }
    /**
     * @param {number} row_count
     * @param {number} components
     * @returns {number}
     */
    addField(row_count, components) {
        const ret = wasm.wasmtimeextrude_addField(this.__wbg_ptr, row_count, components);
        return ret >>> 0;
    }
    /**
     * @param {number} k
     * @param {Float32Array | number[]} coords
     */
    addFrameCoords(k, coords) {
        const val2 = +k;
        const ptr0 = passArrayF32ToWasm0(coords, wasm.__wbindgen_malloc);
        const len0 = WASM_VECTOR_LEN;
        wasm.wasmtimeextrude_addFrameCoords(this.__wbg_ptr, val2, ptr0, len0);
    }
    /**
     * @param {number} index
     * @returns {Int32Array}
     */
    blockConnectivity(index) {
        const ret = wasm.wasmtimeextrude_blockConnectivity(this.__wbg_ptr, index);
        return ret;
    }
    /**
     * @param {number} index
     * @returns {Int32Array}
     */
    blockEntityIds(index) {
        const ret = wasm.wasmtimeextrude_blockEntityIds(this.__wbg_ptr, index);
        return ret;
    }
    /**
     * @param {number} index
     * @returns {Int32Array}
     */
    blockPropertyIds(index) {
        const ret = wasm.wasmtimeextrude_blockPropertyIds(this.__wbg_ptr, index);
        return ret;
    }
    /**
     * @returns {Float32Array}
     */
    coords() {
        const ret = wasm.wasmtimeextrude_coords(this.__wbg_ptr);
        return ret;
    }
    /**
     * @param {number} index
     * @returns {Int32Array}
     */
    fieldIds(index) {
        const ret = wasm.wasmtimeextrude_fieldIds(this.__wbg_ptr, index);
        return ret;
    }
    /**
     * @param {number} index
     * @returns {Float64Array}
     */
    fieldValues(index) {
        const ret = wasm.wasmtimeextrude_fieldValues(this.__wbg_ptr, index);
        return ret;
    }
    /**
     * @param {number} frame_count
     * @param {number} node_count
     * @param {number} node_stride
     * @param {number} entity_stride
     * @param {Float64Array | number[]} times
     * @param {number} scale
     * @param {Int32Array | number[]} base_node_ids
     */
    constructor(frame_count, node_count, node_stride, entity_stride, times, scale, base_node_ids) {
        const val3 = +frame_count;
        const val4 = +node_count;
        const val5 = +node_stride;
        const val6 = +entity_stride;
        const val7 = +scale;
        let ptr0, len0, ptr1, len1;
        try {
            ptr0 = passArrayF64ToWasm0(times, wasm.__wbindgen_malloc);
            len0 = WASM_VECTOR_LEN;
            ptr1 = passArray32ToWasm0(base_node_ids, wasm.__wbindgen_malloc);
            len1 = WASM_VECTOR_LEN;
        } catch (e) {
            if (ptr1) { wasm.__wbindgen_free(ptr1, len1 * 4, 4); }
            if (ptr0) { wasm.__wbindgen_free(ptr0, len0 * 8, 8); }
            throw e;
        }
        const ret = wasm.wasmtimeextrude_new(val3, val4, val5, val6, ptr0, len0, val7, ptr1, len1);
        this.__wbg_ptr = ret;
        WasmTimeExtrudeFinalization.register(this, this.__wbg_ptr, this);
        return this;
    }
    /**
     * @returns {Int32Array}
     */
    nodeIds() {
        const ret = wasm.wasmtimeextrude_nodeIds(this.__wbg_ptr);
        return ret;
    }
    /**
     * @returns {Float64Array}
     */
    timeValues() {
        const ret = wasm.wasmtimeextrude_timeValues(this.__wbg_ptr);
        return ret;
    }
}
if (Symbol.dispose) WasmTimeExtrude.prototype[Symbol.dispose] = WasmTimeExtrude.prototype.free;
exports.WasmTimeExtrude = WasmTimeExtrude;

class WasmTransformCoords {
    __destroy_into_raw() {
        const ptr = this.__wbg_ptr;
        this.__wbg_ptr = 0;
        WasmTransformCoordsFinalization.unregister(this);
        return ptr;
    }
    free() {
        const ptr = this.__destroy_into_raw();
        wasm.__wbg_wasmtransformcoords_free(ptr, 0);
    }
    /**
     * @returns {Float64Array}
     */
    boundsMax() {
        const ret = wasm.wasmtransformcoords_boundsMax(this.__wbg_ptr);
        return ret;
    }
    /**
     * @returns {Float64Array}
     */
    boundsMin() {
        const ret = wasm.wasmtransformcoords_boundsMin(this.__wbg_ptr);
        return ret;
    }
    /**
     * @returns {Float32Array}
     */
    coords() {
        const ret = wasm.wasmtransformcoords_coords(this.__wbg_ptr);
        return ret;
    }
    finish() {
        wasm.wasmtransformcoords_finish(this.__wbg_ptr);
    }
    /**
     * @param {string} meta_json
     * @param {Int32Array | number[]} node_ids
     * @param {Float32Array | number[]} coords
     * @param {Int32Array | number[]} selected_ids
     * @param {Float64Array | number[]} params_slice
     */
    constructor(meta_json, node_ids, coords, selected_ids, params_slice) {
        let ptr0, len0, ptr1, len1, ptr2, len2, ptr3, len3, ptr4, len4;
        try {
            ptr0 = passStringToWasm0(meta_json, wasm.__wbindgen_malloc, wasm.__wbindgen_realloc);
            len0 = WASM_VECTOR_LEN;
            ptr1 = passArray32ToWasm0(node_ids, wasm.__wbindgen_malloc);
            len1 = WASM_VECTOR_LEN;
            ptr2 = passArrayF32ToWasm0(coords, wasm.__wbindgen_malloc);
            len2 = WASM_VECTOR_LEN;
            ptr3 = passArray32ToWasm0(selected_ids, wasm.__wbindgen_malloc);
            len3 = WASM_VECTOR_LEN;
            ptr4 = passArrayF64ToWasm0(params_slice, wasm.__wbindgen_malloc);
            len4 = WASM_VECTOR_LEN;
        } catch (e) {
            if (ptr4) { wasm.__wbindgen_free(ptr4, len4 * 8, 8); }
            if (ptr3) { wasm.__wbindgen_free(ptr3, len3 * 4, 4); }
            if (ptr2) { wasm.__wbindgen_free(ptr2, len2 * 4, 4); }
            if (ptr1) { wasm.__wbindgen_free(ptr1, len1 * 4, 4); }
            if (ptr0) { wasm.__wbindgen_free(ptr0, len0 * 1, 1); }
            throw e;
        }
        const ret = wasm.wasmtransformcoords_new(ptr0, len0, ptr1, len1, ptr2, len2, ptr3, len3, ptr4, len4);
        if (ret[2]) {
            throw takeFromExternrefTable0(ret[1]);
        }
        this.__wbg_ptr = ret[0];
        WasmTransformCoordsFinalization.register(this, this.__wbg_ptr, this);
        return this;
    }
}
if (Symbol.dispose) WasmTransformCoords.prototype[Symbol.dispose] = WasmTransformCoords.prototype.free;
exports.WasmTransformCoords = WasmTransformCoords;

class WasmTransformField {
    __destroy_into_raw() {
        const ptr = this.__wbg_ptr;
        this.__wbg_ptr = 0;
        WasmTransformFieldFinalization.unregister(this);
        return ptr;
    }
    free() {
        const ptr = this.__destroy_into_raw();
        wasm.__wbg_wasmtransformfield_free(ptr, 0);
    }
    /**
     * @param {number} block_kind
     * @param {number} count
     * @param {number} stride
     * @param {Int32Array | number[]} entity_ids
     * @param {Int32Array | number[]} connectivity
     */
    addBlock(block_kind, count, stride, entity_ids, connectivity) {
        const val3 = +block_kind;
        const val4 = +count;
        const val5 = +stride;
        let ptr0, len0, ptr1, len1;
        try {
            ptr0 = passArray32ToWasm0(entity_ids, wasm.__wbindgen_malloc);
            len0 = WASM_VECTOR_LEN;
            ptr1 = passArray32ToWasm0(connectivity, wasm.__wbindgen_malloc);
            len1 = WASM_VECTOR_LEN;
        } catch (e) {
            if (ptr1) { wasm.__wbindgen_free(ptr1, len1 * 4, 4); }
            if (ptr0) { wasm.__wbindgen_free(ptr0, len0 * 4, 4); }
            throw e;
        }
        wasm.wasmtransformfield_addBlock(this.__wbg_ptr, val3, val4, val5, ptr0, len0, ptr1, len1);
    }
    finish() {
        wasm.wasmtransformfield_finish(this.__wbg_ptr);
    }
    /**
     * @param {string} meta_json
     * @param {Int32Array | number[]} node_ids
     * @param {Float32Array | number[]} coords
     */
    constructor(meta_json, node_ids, coords) {
        let ptr0, len0, ptr1, len1, ptr2, len2;
        try {
            ptr0 = passStringToWasm0(meta_json, wasm.__wbindgen_malloc, wasm.__wbindgen_realloc);
            len0 = WASM_VECTOR_LEN;
            ptr1 = passArray32ToWasm0(node_ids, wasm.__wbindgen_malloc);
            len1 = WASM_VECTOR_LEN;
            ptr2 = passArrayF32ToWasm0(coords, wasm.__wbindgen_malloc);
            len2 = WASM_VECTOR_LEN;
        } catch (e) {
            if (ptr2) { wasm.__wbindgen_free(ptr2, len2 * 4, 4); }
            if (ptr1) { wasm.__wbindgen_free(ptr1, len1 * 4, 4); }
            if (ptr0) { wasm.__wbindgen_free(ptr0, len0 * 1, 1); }
            throw e;
        }
        const ret = wasm.wasmtransformfield_new(ptr0, len0, ptr1, len1, ptr2, len2);
        if (ret[2]) {
            throw takeFromExternrefTable0(ret[1]);
        }
        this.__wbg_ptr = ret[0];
        WasmTransformFieldFinalization.register(this, this.__wbg_ptr, this);
        return this;
    }
    /**
     * @returns {string}
     */
    resultJson() {
        let deferred1_0;
        let deferred1_1;
        try {
            const ret = wasm.wasmtransformfield_resultJson(this.__wbg_ptr);
            deferred1_0 = ret[0];
            deferred1_1 = ret[1];
            return getStringFromWasm0(ret[0], ret[1]);
        } finally {
            wasm.__wbindgen_free(deferred1_0, deferred1_1, 1);
        }
    }
    /**
     * @param {Int32Array | number[]} ids
     * @param {Float64Array | number[]} values
     */
    setField(ids, values) {
        let ptr0, len0, ptr1, len1;
        try {
            ptr0 = passArray32ToWasm0(ids, wasm.__wbindgen_malloc);
            len0 = WASM_VECTOR_LEN;
            ptr1 = passArrayF64ToWasm0(values, wasm.__wbindgen_malloc);
            len1 = WASM_VECTOR_LEN;
        } catch (e) {
            if (ptr1) { wasm.__wbindgen_free(ptr1, len1 * 8, 8); }
            if (ptr0) { wasm.__wbindgen_free(ptr0, len0 * 4, 4); }
            throw e;
        }
        wasm.wasmtransformfield_setField(this.__wbg_ptr, ptr0, len0, ptr1, len1);
    }
    /**
     * @returns {Float64Array}
     */
    values() {
        const ret = wasm.wasmtransformfield_values(this.__wbg_ptr);
        return ret;
    }
}
if (Symbol.dispose) WasmTransformField.prototype[Symbol.dispose] = WasmTransformField.prototype.free;
exports.WasmTransformField = WasmTransformField;

/**
 * Legacy VTK writer builder (roadmap item 87, legacy-VTK writer phase):
 * meta JSON in the constructor, bulk arrays streamed in call order
 * (blocks in meta order, then fields in meta order), `build()` renders the
 * byte-identical text the TS writer produces.
 */
class WasmVtkLegacyWriter {
    __destroy_into_raw() {
        const ptr = this.__wbg_ptr;
        this.__wbg_ptr = 0;
        WasmVtkLegacyWriterFinalization.unregister(this);
        return ptr;
    }
    free() {
        const ptr = this.__destroy_into_raw();
        wasm.__wbg_wasmvtklegacywriter_free(ptr, 0);
    }
    /**
     * @param {Int32Array | number[]} entity_ids
     * @param {Int32Array | number[]} connectivity
     */
    addBlock(entity_ids, connectivity) {
        let ptr0, len0, ptr1, len1;
        try {
            ptr0 = passArray32ToWasm0(entity_ids, wasm.__wbindgen_malloc);
            len0 = WASM_VECTOR_LEN;
            ptr1 = passArray32ToWasm0(connectivity, wasm.__wbindgen_malloc);
            len1 = WASM_VECTOR_LEN;
        } catch (e) {
            if (ptr1) { wasm.__wbindgen_free(ptr1, len1 * 4, 4); }
            if (ptr0) { wasm.__wbindgen_free(ptr0, len0 * 4, 4); }
            throw e;
        }
        wasm.wasmvtklegacywriter_addBlock(this.__wbg_ptr, ptr0, len0, ptr1, len1);
    }
    /**
     * @param {Int32Array | number[]} ids
     * @param {Float64Array | number[]} values
     */
    addField(ids, values) {
        let ptr0, len0, ptr1, len1;
        try {
            ptr0 = passArray32ToWasm0(ids, wasm.__wbindgen_malloc);
            len0 = WASM_VECTOR_LEN;
            ptr1 = passArrayF64ToWasm0(values, wasm.__wbindgen_malloc);
            len1 = WASM_VECTOR_LEN;
        } catch (e) {
            if (ptr1) { wasm.__wbindgen_free(ptr1, len1 * 8, 8); }
            if (ptr0) { wasm.__wbindgen_free(ptr0, len0 * 4, 4); }
            throw e;
        }
        wasm.wasmvtklegacywriter_addField(this.__wbg_ptr, ptr0, len0, ptr1, len1);
    }
    /**
     * @returns {string}
     */
    build() {
        let deferred1_0;
        let deferred1_1;
        try {
            const ret = wasm.wasmvtklegacywriter_build(this.__wbg_ptr);
            deferred1_0 = ret[0];
            deferred1_1 = ret[1];
            return getStringFromWasm0(ret[0], ret[1]);
        } finally {
            wasm.__wbindgen_free(deferred1_0, deferred1_1, 1);
        }
    }
    /**
     * @param {string} meta_json
     */
    constructor(meta_json) {
        const ptr0 = passStringToWasm0(meta_json, wasm.__wbindgen_malloc, wasm.__wbindgen_realloc);
        const len0 = WASM_VECTOR_LEN;
        const ret = wasm.wasmvtklegacywriter_new(ptr0, len0);
        if (ret[2]) {
            throw takeFromExternrefTable0(ret[1]);
        }
        this.__wbg_ptr = ret[0];
        WasmVtkLegacyWriterFinalization.register(this, this.__wbg_ptr, this);
        return this;
    }
    /**
     * @param {Int32Array | number[]} node_ids
     * @param {Float32Array | number[]} coords
     */
    setNodes(node_ids, coords) {
        let ptr0, len0, ptr1, len1;
        try {
            ptr0 = passArray32ToWasm0(node_ids, wasm.__wbindgen_malloc);
            len0 = WASM_VECTOR_LEN;
            ptr1 = passArrayF32ToWasm0(coords, wasm.__wbindgen_malloc);
            len1 = WASM_VECTOR_LEN;
        } catch (e) {
            if (ptr1) { wasm.__wbindgen_free(ptr1, len1 * 4, 4); }
            if (ptr0) { wasm.__wbindgen_free(ptr0, len0 * 4, 4); }
            throw e;
        }
        wasm.wasmvtklegacywriter_setNodes(this.__wbg_ptr, ptr0, len0, ptr1, len1);
    }
}
if (Symbol.dispose) WasmVtkLegacyWriter.prototype[Symbol.dispose] = WasmVtkLegacyWriter.prototype.free;
exports.WasmVtkLegacyWriter = WasmVtkLegacyWriter;

/**
 * Legacy VTK ASCII parse result (roadmap item 87, legacy-VTK phase).
 */
class WasmVtkResult {
    static __wrap(ptr) {
        const obj = Object.create(WasmVtkResult.prototype);
        obj.__wbg_ptr = ptr;
        WasmVtkResultFinalization.register(obj, obj.__wbg_ptr, obj);
        return obj;
    }
    __destroy_into_raw() {
        const ptr = this.__wbg_ptr;
        this.__wbg_ptr = 0;
        WasmVtkResultFinalization.unregister(this);
        return ptr;
    }
    free() {
        const ptr = this.__destroy_into_raw();
        wasm.__wbg_wasmvtkresult_free(ptr, 0);
    }
    /**
     * @param {number} idx
     * @returns {Int32Array}
     */
    blockConnectivity(idx) {
        const ret = wasm.wasmvtkresult_blockConnectivity(this.__wbg_ptr, idx);
        return ret;
    }
    /**
     * @param {number} idx
     * @returns {Int32Array}
     */
    blockEntityIds(idx) {
        const ret = wasm.wasmvtkresult_blockEntityIds(this.__wbg_ptr, idx);
        return ret;
    }
    /**
     * @returns {Float32Array}
     */
    coords() {
        const ret = wasm.wasmvtkresult_coords(this.__wbg_ptr);
        return ret;
    }
    /**
     * @param {number} idx
     * @returns {Float64Array}
     */
    fieldValues(idx) {
        const ret = wasm.wasmvtkresult_fieldValues(this.__wbg_ptr, idx);
        return ret;
    }
    /**
     * `{blocks: [{name, vtkCellType, stride, count}], fields: [{name, kind, components, tuples, numericType}], expansion: [i32], nCellsActual, diagnostics}`.
     * @returns {string}
     */
    metaJson() {
        let deferred1_0;
        let deferred1_1;
        try {
            const ret = wasm.wasmvtkresult_metaJson(this.__wbg_ptr);
            deferred1_0 = ret[0];
            deferred1_1 = ret[1];
            return getStringFromWasm0(ret[0], ret[1]);
        } finally {
            wasm.__wbindgen_free(deferred1_0, deferred1_1, 1);
        }
    }
}
if (Symbol.dispose) WasmVtkResult.prototype[Symbol.dispose] = WasmVtkResult.prototype.free;
exports.WasmVtkResult = WasmVtkResult;

/**
 * VTK XML writer builder (roadmap item 87, XML-writer phase): same
 * bulk-transfer shape as `WasmVtkLegacyWriter`, plus the polyhedra side
 * channel and `buildVtu`/`buildVtp` rendering.
 */
class WasmVtkXmlWriter {
    __destroy_into_raw() {
        const ptr = this.__wbg_ptr;
        this.__wbg_ptr = 0;
        WasmVtkXmlWriterFinalization.unregister(this);
        return ptr;
    }
    free() {
        const ptr = this.__destroy_into_raw();
        wasm.__wbg_wasmvtkxmlwriter_free(ptr, 0);
    }
    /**
     * @param {Int32Array | number[]} entity_ids
     * @param {Int32Array | number[]} connectivity
     */
    addBlock(entity_ids, connectivity) {
        let ptr0, len0, ptr1, len1;
        try {
            ptr0 = passArray32ToWasm0(entity_ids, wasm.__wbindgen_malloc);
            len0 = WASM_VECTOR_LEN;
            ptr1 = passArray32ToWasm0(connectivity, wasm.__wbindgen_malloc);
            len1 = WASM_VECTOR_LEN;
        } catch (e) {
            if (ptr1) { wasm.__wbindgen_free(ptr1, len1 * 4, 4); }
            if (ptr0) { wasm.__wbindgen_free(ptr0, len0 * 4, 4); }
            throw e;
        }
        wasm.wasmvtkxmlwriter_addBlock(this.__wbg_ptr, ptr0, len0, ptr1, len1);
    }
    /**
     * @param {Int32Array | number[]} ids
     * @param {Float64Array | number[]} values
     */
    addField(ids, values) {
        let ptr0, len0, ptr1, len1;
        try {
            ptr0 = passArray32ToWasm0(ids, wasm.__wbindgen_malloc);
            len0 = WASM_VECTOR_LEN;
            ptr1 = passArrayF64ToWasm0(values, wasm.__wbindgen_malloc);
            len1 = WASM_VECTOR_LEN;
        } catch (e) {
            if (ptr1) { wasm.__wbindgen_free(ptr1, len1 * 8, 8); }
            if (ptr0) { wasm.__wbindgen_free(ptr0, len0 * 4, 4); }
            throw e;
        }
        wasm.wasmvtkxmlwriter_addField(this.__wbg_ptr, ptr0, len0, ptr1, len1);
    }
    /**
     * @returns {string}
     */
    buildVtp() {
        let deferred1_0;
        let deferred1_1;
        try {
            const ret = wasm.wasmvtkxmlwriter_buildVtp(this.__wbg_ptr);
            deferred1_0 = ret[0];
            deferred1_1 = ret[1];
            return getStringFromWasm0(ret[0], ret[1]);
        } finally {
            wasm.__wbindgen_free(deferred1_0, deferred1_1, 1);
        }
    }
    /**
     * @returns {string}
     */
    buildVtu() {
        let deferred1_0;
        let deferred1_1;
        try {
            const ret = wasm.wasmvtkxmlwriter_buildVtu(this.__wbg_ptr);
            deferred1_0 = ret[0];
            deferred1_1 = ret[1];
            return getStringFromWasm0(ret[0], ret[1]);
        } finally {
            wasm.__wbindgen_free(deferred1_0, deferred1_1, 1);
        }
    }
    /**
     * @param {string} meta_json
     */
    constructor(meta_json) {
        const ptr0 = passStringToWasm0(meta_json, wasm.__wbindgen_malloc, wasm.__wbindgen_realloc);
        const len0 = WASM_VECTOR_LEN;
        const ret = wasm.wasmvtkxmlwriter_new(ptr0, len0);
        if (ret[2]) {
            throw takeFromExternrefTable0(ret[1]);
        }
        this.__wbg_ptr = ret[0];
        WasmVtkXmlWriterFinalization.register(this, this.__wbg_ptr, this);
        return this;
    }
    /**
     * @param {Int32Array | number[]} node_ids
     * @param {Float32Array | number[]} coords
     */
    setNodes(node_ids, coords) {
        let ptr0, len0, ptr1, len1;
        try {
            ptr0 = passArray32ToWasm0(node_ids, wasm.__wbindgen_malloc);
            len0 = WASM_VECTOR_LEN;
            ptr1 = passArrayF32ToWasm0(coords, wasm.__wbindgen_malloc);
            len1 = WASM_VECTOR_LEN;
        } catch (e) {
            if (ptr1) { wasm.__wbindgen_free(ptr1, len1 * 4, 4); }
            if (ptr0) { wasm.__wbindgen_free(ptr0, len0 * 4, 4); }
            throw e;
        }
        wasm.wasmvtkxmlwriter_setNodes(this.__wbg_ptr, ptr0, len0, ptr1, len1);
    }
    /**
     * @param {number} count
     * @param {Int32Array | number[]} nodes
     * @param {Int32Array | number[]} face_offsets
     * @param {Int32Array | number[]} cell_offsets
     * @param {Int32Array | number[]} child_offsets
     * @param {Int32Array | number[]} child_ids
     * @param {Int32Array | number[]} apex_node_ids
     */
    setPolyhedra(count, nodes, face_offsets, cell_offsets, child_offsets, child_ids, apex_node_ids) {
        const val7 = +count;
        let ptr0, len0, ptr1, len1, ptr2, len2, ptr3, len3, ptr4, len4, ptr5, len5;
        try {
            ptr0 = passArray32ToWasm0(nodes, wasm.__wbindgen_malloc);
            len0 = WASM_VECTOR_LEN;
            ptr1 = passArray32ToWasm0(face_offsets, wasm.__wbindgen_malloc);
            len1 = WASM_VECTOR_LEN;
            ptr2 = passArray32ToWasm0(cell_offsets, wasm.__wbindgen_malloc);
            len2 = WASM_VECTOR_LEN;
            ptr3 = passArray32ToWasm0(child_offsets, wasm.__wbindgen_malloc);
            len3 = WASM_VECTOR_LEN;
            ptr4 = passArray32ToWasm0(child_ids, wasm.__wbindgen_malloc);
            len4 = WASM_VECTOR_LEN;
            ptr5 = passArray32ToWasm0(apex_node_ids, wasm.__wbindgen_malloc);
            len5 = WASM_VECTOR_LEN;
        } catch (e) {
            if (ptr5) { wasm.__wbindgen_free(ptr5, len5 * 4, 4); }
            if (ptr4) { wasm.__wbindgen_free(ptr4, len4 * 4, 4); }
            if (ptr3) { wasm.__wbindgen_free(ptr3, len3 * 4, 4); }
            if (ptr2) { wasm.__wbindgen_free(ptr2, len2 * 4, 4); }
            if (ptr1) { wasm.__wbindgen_free(ptr1, len1 * 4, 4); }
            if (ptr0) { wasm.__wbindgen_free(ptr0, len0 * 4, 4); }
            throw e;
        }
        wasm.wasmvtkxmlwriter_setPolyhedra(this.__wbg_ptr, val7, ptr0, len0, ptr1, len1, ptr2, len2, ptr3, len3, ptr4, len4, ptr5, len5);
    }
}
if (Symbol.dispose) WasmVtkXmlWriter.prototype[Symbol.dispose] = WasmVtkXmlWriter.prototype.free;
exports.WasmVtkXmlWriter = WasmVtkXmlWriter;

/**
 * Render ASCII STL text from coords + triangle indices (roadmap item 87,
 * STL-writer phase); the boundary walk stays in `surfaceTrianglesHost`.
 * @param {string} name
 * @param {Float32Array | number[]} coords
 * @param {Int32Array | number[]} tris
 * @returns {string}
 */
function buildStlText(name, coords, tris) {
    let deferred4_0;
    let deferred4_1;
    try {
        let ptr0, len0, ptr1, len1, ptr2, len2;
        try {
            ptr0 = passStringToWasm0(name, wasm.__wbindgen_malloc, wasm.__wbindgen_realloc);
            len0 = WASM_VECTOR_LEN;
            ptr1 = passArrayF32ToWasm0(coords, wasm.__wbindgen_malloc);
            len1 = WASM_VECTOR_LEN;
            ptr2 = passArray32ToWasm0(tris, wasm.__wbindgen_malloc);
            len2 = WASM_VECTOR_LEN;
        } catch (e) {
            if (ptr2) { wasm.__wbindgen_free(ptr2, len2 * 4, 4); }
            if (ptr1) { wasm.__wbindgen_free(ptr1, len1 * 4, 4); }
            if (ptr0) { wasm.__wbindgen_free(ptr0, len0 * 1, 1); }
            throw e;
        }
        const ret = wasm.buildStlText(ptr0, len0, ptr1, len1, ptr2, len2);
        deferred4_0 = ret[0];
        deferred4_1 = ret[1];
        return getStringFromWasm0(ret[0], ret[1]);
    } finally {
        wasm.__wbindgen_free(deferred4_0, deferred4_1, 1);
    }
}
exports.buildStlText = buildStlText;

/**
 * Deterministic 64-bit FNV-1a hex hash of node count, node ids and coordinates.
 * @param {number} node_count
 * @param {Int32Array | number[]} node_ids
 * @param {Float32Array | number[]} coords
 * @returns {string}
 */
function meshGeometryHash(node_count, node_ids, coords) {
    let deferred4_0;
    let deferred4_1;
    try {
        const val3 = +node_count;
        let ptr0, len0, ptr1, len1;
        try {
            ptr0 = passArray32ToWasm0(node_ids, wasm.__wbindgen_malloc);
            len0 = WASM_VECTOR_LEN;
            ptr1 = passArrayF32ToWasm0(coords, wasm.__wbindgen_malloc);
            len1 = WASM_VECTOR_LEN;
        } catch (e) {
            if (ptr1) { wasm.__wbindgen_free(ptr1, len1 * 4, 4); }
            if (ptr0) { wasm.__wbindgen_free(ptr0, len0 * 4, 4); }
            throw e;
        }
        const ret = wasm.meshGeometryHash(val3, ptr0, len0, ptr1, len1);
        deferred4_0 = ret[0];
        deferred4_1 = ret[1];
        return getStringFromWasm0(ret[0], ret[1]);
    } finally {
        wasm.__wbindgen_free(deferred4_0, deferred4_1, 1);
    }
}
exports.meshGeometryHash = meshGeometryHash;

/**
 * @param {Float32Array | number[]} coords
 * @param {Float64Array | number[]} queries
 * @returns {Int32Array}
 */
function nearestGauss(coords, queries) {
    let ptr0, len0, ptr1, len1;
    try {
        ptr0 = passArrayF32ToWasm0(coords, wasm.__wbindgen_malloc);
        len0 = WASM_VECTOR_LEN;
        ptr1 = passArrayF64ToWasm0(queries, wasm.__wbindgen_malloc);
        len1 = WASM_VECTOR_LEN;
    } catch (e) {
        if (ptr1) { wasm.__wbindgen_free(ptr1, len1 * 8, 8); }
        if (ptr0) { wasm.__wbindgen_free(ptr0, len0 * 4, 4); }
        throw e;
    }
    const ret = wasm.nearestGauss(ptr0, len0, ptr1, len1);
    var v3 = getArrayI32FromWasm0(ret[0], ret[1]).slice();
    wasm.__wbindgen_free(ret[0], ret[1] * 4, 4);
    return v3;
}
exports.nearestGauss = nearestGauss;

/**
 * @param {Uint8Array | number[]} bytes
 * @returns {Float64Array | undefined}
 */
function parseAsciiNumbers(bytes) {
    const ptr0 = passArray8ToWasm0(bytes, wasm.__wbindgen_malloc);
    const len0 = WASM_VECTOR_LEN;
    const ret = wasm.parseAsciiNumbers(ptr0, len0);
    return ret;
}
exports.parseAsciiNumbers = parseAsciiNumbers;

/**
 * Parse an entire UTF-8 MDPA buffer in one shot.
 * @param {Uint8Array | number[]} bytes
 * @returns {WasmParsedMdpa}
 */
function parseMdpaBytes(bytes) {
    const ptr0 = passArray8ToWasm0(bytes, wasm.__wbindgen_malloc);
    const len0 = WASM_VECTOR_LEN;
    const ret = wasm.parseMdpaBytes(ptr0, len0);
    return WasmParsedMdpa.__wrap(ret);
}
exports.parseMdpaBytes = parseMdpaBytes;

/**
 * Parse an OBJ buffer; `undefined` when the TypeScript parser must handle it.
 * @param {Uint8Array | number[]} bytes
 * @returns {WasmObjResult | undefined}
 */
function parseObjBytes(bytes) {
    const ptr0 = passArray8ToWasm0(bytes, wasm.__wbindgen_malloc);
    const len0 = WASM_VECTOR_LEN;
    const ret = wasm.parseObjBytes(ptr0, len0);
    return ret === 0 ? undefined : WasmObjResult.__wrap(ret);
}
exports.parseObjBytes = parseObjBytes;

/**
 * Parse a PLY buffer; `undefined` when the TypeScript parser must handle it.
 * @param {Uint8Array | number[]} bytes
 * @returns {WasmPlyResult | undefined}
 */
function parsePlyBytes(bytes) {
    const ptr0 = passArray8ToWasm0(bytes, wasm.__wbindgen_malloc);
    const len0 = WASM_VECTOR_LEN;
    const ret = wasm.parsePlyBytes(ptr0, len0);
    return ret === 0 ? undefined : WasmPlyResult.__wrap(ret);
}
exports.parsePlyBytes = parsePlyBytes;

/**
 * Parse an STL buffer; `undefined` when the TypeScript parser must handle it.
 * @param {Uint8Array | number[]} bytes
 * @returns {WasmStlResult | undefined}
 */
function parseStlBytes(bytes) {
    const ptr0 = passArray8ToWasm0(bytes, wasm.__wbindgen_malloc);
    const len0 = WASM_VECTOR_LEN;
    const ret = wasm.parseStlBytes(ptr0, len0);
    return ret === 0 ? undefined : WasmStlResult.__wrap(ret);
}
exports.parseStlBytes = parseStlBytes;

/**
 * Parse a legacy VTK ASCII buffer; `undefined` when the TS parser must handle it.
 * @param {Uint8Array | number[]} bytes
 * @returns {WasmVtkResult | undefined}
 */
function parseVtkBytes(bytes) {
    const ptr0 = passArray8ToWasm0(bytes, wasm.__wbindgen_malloc);
    const len0 = WASM_VECTOR_LEN;
    const ret = wasm.parseVtkBytes(ptr0, len0);
    return ret === 0 ? undefined : WasmVtkResult.__wrap(ret);
}
exports.parseVtkBytes = parseVtkBytes;

/**
 * @param {number} rows
 * @param {number} components
 * @param {Float64Array | number[]} values
 * @param {string} reduction
 * @returns {number}
 */
function reduceFieldValues(rows, components, values, reduction) {
    const val3 = +rows;
    const val4 = +components;
    let ptr0, len0, ptr1, len1;
    try {
        ptr0 = passArrayF64ToWasm0(values, wasm.__wbindgen_malloc);
        len0 = WASM_VECTOR_LEN;
        ptr1 = passStringToWasm0(reduction, wasm.__wbindgen_malloc, wasm.__wbindgen_realloc);
        len1 = WASM_VECTOR_LEN;
    } catch (e) {
        if (ptr1) { wasm.__wbindgen_free(ptr1, len1 * 1, 1); }
        if (ptr0) { wasm.__wbindgen_free(ptr0, len0 * 8, 8); }
        throw e;
    }
    const ret = wasm.reduceFieldValues(val3, val4, ptr0, len0, ptr1, len1);
    return ret;
}
exports.reduceFieldValues = reduceFieldValues;
function __wbg_get_imports() {
    const import0 = {
        __proto__: null,
        __wbg___wbindgen_throw_4c88d8bf264fd984: function(arg0, arg1) {
            throw new Error(getStringFromWasm0(arg0, arg1));
        },
        __wbg_new_from_slice_3512352010266e02: function(arg0, arg1) {
            const ret = new Uint32Array(getArrayU32FromWasm0(arg0, arg1));
            return ret;
        },
        __wbg_new_from_slice_355c10c5d8f2addb: function(arg0, arg1) {
            const ret = new Float32Array(getArrayF32FromWasm0(arg0, arg1));
            return ret;
        },
        __wbg_new_from_slice_aaf85a9746711968: function(arg0, arg1) {
            const ret = new Float64Array(getArrayF64FromWasm0(arg0, arg1));
            return ret;
        },
        __wbg_new_from_slice_b8daf545a41c6aa0: function(arg0, arg1) {
            const ret = new Uint8Array(getArrayU8FromWasm0(arg0, arg1));
            return ret;
        },
        __wbg_new_from_slice_e0c60a796e12bb7c: function(arg0, arg1) {
            const ret = new Int32Array(getArrayI32FromWasm0(arg0, arg1));
            return ret;
        },
        __wbg_new_with_length_00818aa0a226a550: function(arg0) {
            const ret = new Uint32Array(arg0 >>> 0);
            return ret;
        },
        __wbg_new_with_length_07edd8a7019b8c30: function(arg0) {
            const ret = new Float64Array(arg0 >>> 0);
            return ret;
        },
        __wbg_new_with_length_5c0c9043ebd9ec32: function(arg0) {
            const ret = new Float32Array(arg0 >>> 0);
            return ret;
        },
        __wbg_new_with_length_861de131a23a8038: function(arg0) {
            const ret = new Int32Array(arg0 >>> 0);
            return ret;
        },
        __wbindgen_generic_0000000000000001: function(arg0, arg1) {
            // Cast intrinsic for `Ref(String) -> Externref`.
            const ret = getStringFromWasm0(arg0, arg1);
            return ret;
        },
        __wbindgen_init_externref_table: function() {
            const table = wasm.__wbindgen_externrefs;
            table.set(0, undefined);
            table.set(1024, undefined);
            table.set(1025, null);
            table.set(1026, true);
            table.set(1027, false);
        },
    };
    return {
        __proto__: null,
        "./mdpa_core_bg.js": import0,
    };
}

const WasmAleQualityFinalization = (typeof FinalizationRegistry === 'undefined')
    ? { register: () => {}, unregister: () => {} }
    : new FinalizationRegistry(ptr => wasm.__wbg_wasmalequality_free(ptr, 1));
const WasmApplyDisplacementFinalization = (typeof FinalizationRegistry === 'undefined')
    ? { register: () => {}, unregister: () => {} }
    : new FinalizationRegistry(ptr => wasm.__wbg_wasmapplydisplacement_free(ptr, 1));
const WasmAverageFieldFinalization = (typeof FinalizationRegistry === 'undefined')
    ? { register: () => {}, unregister: () => {} }
    : new FinalizationRegistry(ptr => wasm.__wbg_wasmaveragefield_free(ptr, 1));
const WasmBeamDrawingFinalization = (typeof FinalizationRegistry === 'undefined')
    ? { register: () => {}, unregister: () => {} }
    : new FinalizationRegistry(ptr => wasm.__wbg_wasmbeamdrawing_free(ptr, 1));
const WasmBeamLocalAxesFinalization = (typeof FinalizationRegistry === 'undefined')
    ? { register: () => {}, unregister: () => {} }
    : new FinalizationRegistry(ptr => wasm.__wbg_wasmbeamlocalaxes_free(ptr, 1));
const WasmBeamSegmentsFinalization = (typeof FinalizationRegistry === 'undefined')
    ? { register: () => {}, unregister: () => {} }
    : new FinalizationRegistry(ptr => wasm.__wbg_wasmbeamsegments_free(ptr, 1));
const WasmBeamStatsFinalization = (typeof FinalizationRegistry === 'undefined')
    ? { register: () => {}, unregister: () => {} }
    : new FinalizationRegistry(ptr => wasm.__wbg_wasmbeamstats_free(ptr, 1));
const WasmBoundaryFluxFinalization = (typeof FinalizationRegistry === 'undefined')
    ? { register: () => {}, unregister: () => {} }
    : new FinalizationRegistry(ptr => wasm.__wbg_wasmboundaryflux_free(ptr, 1));
const WasmCellInversionFinalization = (typeof FinalizationRegistry === 'undefined')
    ? { register: () => {}, unregister: () => {} }
    : new FinalizationRegistry(ptr => wasm.__wbg_wasmcellinversion_free(ptr, 1));
const WasmCollapseSliversFinalization = (typeof FinalizationRegistry === 'undefined')
    ? { register: () => {}, unregister: () => {} }
    : new FinalizationRegistry(ptr => wasm.__wbg_wasmcollapseslivers_free(ptr, 1));
const WasmCompareFieldFinalization = (typeof FinalizationRegistry === 'undefined')
    ? { register: () => {}, unregister: () => {} }
    : new FinalizationRegistry(ptr => wasm.__wbg_wasmcomparefield_free(ptr, 1));
const WasmConditionFieldFinalization = (typeof FinalizationRegistry === 'undefined')
    ? { register: () => {}, unregister: () => {} }
    : new FinalizationRegistry(ptr => wasm.__wbg_wasmconditionfield_free(ptr, 1));
const WasmConnectedComponentsFinalization = (typeof FinalizationRegistry === 'undefined')
    ? { register: () => {}, unregister: () => {} }
    : new FinalizationRegistry(ptr => wasm.__wbg_wasmconnectedcomponents_free(ptr, 1));
const WasmCropMeshFinalization = (typeof FinalizationRegistry === 'undefined')
    ? { register: () => {}, unregister: () => {} }
    : new FinalizationRegistry(ptr => wasm.__wbg_wasmcropmesh_free(ptr, 1));
const WasmDefaultBeamRadiusFinalization = (typeof FinalizationRegistry === 'undefined')
    ? { register: () => {}, unregister: () => {} }
    : new FinalizationRegistry(ptr => wasm.__wbg_wasmdefaultbeamradius_free(ptr, 1));
const WasmDefaultSphereRadiusFinalization = (typeof FinalizationRegistry === 'undefined')
    ? { register: () => {}, unregister: () => {} }
    : new FinalizationRegistry(ptr => wasm.__wbg_wasmdefaultsphereradius_free(ptr, 1));
const WasmDeformOutlineFinalization = (typeof FinalizationRegistry === 'undefined')
    ? { register: () => {}, unregister: () => {} }
    : new FinalizationRegistry(ptr => wasm.__wbg_wasmdeformoutline_free(ptr, 1));
const WasmDeleteSubModelPartFinalization = (typeof FinalizationRegistry === 'undefined')
    ? { register: () => {}, unregister: () => {} }
    : new FinalizationRegistry(ptr => wasm.__wbg_wasmdeletesubmodelpart_free(ptr, 1));
const WasmDetectLatticeFinalization = (typeof FinalizationRegistry === 'undefined')
    ? { register: () => {}, unregister: () => {} }
    : new FinalizationRegistry(ptr => wasm.__wbg_wasmdetectlattice_free(ptr, 1));
const WasmDisplayBuilderFinalization = (typeof FinalizationRegistry === 'undefined')
    ? { register: () => {}, unregister: () => {} }
    : new FinalizationRegistry(ptr => wasm.__wbg_wasmdisplaybuilder_free(ptr, 1));
const WasmElementMeasuresFinalization = (typeof FinalizationRegistry === 'undefined')
    ? { register: () => {}, unregister: () => {} }
    : new FinalizationRegistry(ptr => wasm.__wbg_wasmelementmeasures_free(ptr, 1));
const WasmExplodeFinalization = (typeof FinalizationRegistry === 'undefined')
    ? { register: () => {}, unregister: () => {} }
    : new FinalizationRegistry(ptr => wasm.__wbg_wasmexplode_free(ptr, 1));
const WasmFeatureNormalsFinalization = (typeof FinalizationRegistry === 'undefined')
    ? { register: () => {}, unregister: () => {} }
    : new FinalizationRegistry(ptr => wasm.__wbg_wasmfeaturenormals_free(ptr, 1));
const WasmFieldCalcFinalization = (typeof FinalizationRegistry === 'undefined')
    ? { register: () => {}, unregister: () => {} }
    : new FinalizationRegistry(ptr => wasm.__wbg_wasmfieldcalc_free(ptr, 1));
const WasmFieldConvertUnitsFinalization = (typeof FinalizationRegistry === 'undefined')
    ? { register: () => {}, unregister: () => {} }
    : new FinalizationRegistry(ptr => wasm.__wbg_wasmfieldconvertunits_free(ptr, 1));
const WasmFieldHistogramFinalization = (typeof FinalizationRegistry === 'undefined')
    ? { register: () => {}, unregister: () => {} }
    : new FinalizationRegistry(ptr => wasm.__wbg_wasmfieldhistogram_free(ptr, 1));
const WasmFlowBalanceFinalization = (typeof FinalizationRegistry === 'undefined')
    ? { register: () => {}, unregister: () => {} }
    : new FinalizationRegistry(ptr => wasm.__wbg_wasmflowbalance_free(ptr, 1));
const WasmFormulaSelectFinalization = (typeof FinalizationRegistry === 'undefined')
    ? { register: () => {}, unregister: () => {} }
    : new FinalizationRegistry(ptr => wasm.__wbg_wasmformulaselect_free(ptr, 1));
const WasmFrequencyPeakFinalization = (typeof FinalizationRegistry === 'undefined')
    ? { register: () => {}, unregister: () => {} }
    : new FinalizationRegistry(ptr => wasm.__wbg_wasmfrequencypeak_free(ptr, 1));
const WasmGeomMeshFinalization = (typeof FinalizationRegistry === 'undefined')
    ? { register: () => {}, unregister: () => {} }
    : new FinalizationRegistry(ptr => wasm.__wbg_wasmgeommesh_free(ptr, 1));
const WasmIsoExtractorFinalization = (typeof FinalizationRegistry === 'undefined')
    ? { register: () => {}, unregister: () => {} }
    : new FinalizationRegistry(ptr => wasm.__wbg_wasmisoextractor_free(ptr, 1));
const WasmLabelPickResultFinalization = (typeof FinalizationRegistry === 'undefined')
    ? { register: () => {}, unregister: () => {} }
    : new FinalizationRegistry(ptr => wasm.__wbg_wasmlabelpickresult_free(ptr, 1));
const WasmLabelPickerFinalization = (typeof FinalizationRegistry === 'undefined')
    ? { register: () => {}, unregister: () => {} }
    : new FinalizationRegistry(ptr => wasm.__wbg_wasmlabelpicker_free(ptr, 1));
const WasmLayoutBuilderFinalization = (typeof FinalizationRegistry === 'undefined')
    ? { register: () => {}, unregister: () => {} }
    : new FinalizationRegistry(ptr => wasm.__wbg_wasmlayoutbuilder_free(ptr, 1));
const WasmLimitCheckFinalization = (typeof FinalizationRegistry === 'undefined')
    ? { register: () => {}, unregister: () => {} }
    : new FinalizationRegistry(ptr => wasm.__wbg_wasmlimitcheck_free(ptr, 1));
const WasmLinearizeFinalization = (typeof FinalizationRegistry === 'undefined')
    ? { register: () => {}, unregister: () => {} }
    : new FinalizationRegistry(ptr => wasm.__wbg_wasmlinearize_free(ptr, 1));
const WasmLoadCaseTargetFinalization = (typeof FinalizationRegistry === 'undefined')
    ? { register: () => {}, unregister: () => {} }
    : new FinalizationRegistry(ptr => wasm.__wbg_wasmloadcasetarget_free(ptr, 1));
const WasmMdpaStreamParserFinalization = (typeof FinalizationRegistry === 'undefined')
    ? { register: () => {}, unregister: () => {} }
    : new FinalizationRegistry(ptr => wasm.__wbg_wasmmdpastreamparser_free(ptr, 1));
const WasmMdpaSummaryScannerFinalization = (typeof FinalizationRegistry === 'undefined')
    ? { register: () => {}, unregister: () => {} }
    : new FinalizationRegistry(ptr => wasm.__wbg_wasmmdpasummaryscanner_free(ptr, 1));
const WasmMdpaWriterFinalization = (typeof FinalizationRegistry === 'undefined')
    ? { register: () => {}, unregister: () => {} }
    : new FinalizationRegistry(ptr => wasm.__wbg_wasmmdpawriter_free(ptr, 1));
const WasmMergeMeshFinalization = (typeof FinalizationRegistry === 'undefined')
    ? { register: () => {}, unregister: () => {} }
    : new FinalizationRegistry(ptr => wasm.__wbg_wasmmergemesh_free(ptr, 1));
const WasmMergeNodesFinalization = (typeof FinalizationRegistry === 'undefined')
    ? { register: () => {}, unregister: () => {} }
    : new FinalizationRegistry(ptr => wasm.__wbg_wasmmergenodes_free(ptr, 1));
const WasmMeshCompareFinalization = (typeof FinalizationRegistry === 'undefined')
    ? { register: () => {}, unregister: () => {} }
    : new FinalizationRegistry(ptr => wasm.__wbg_wasmmeshcompare_free(ptr, 1));
const WasmMeshNormalsFinalization = (typeof FinalizationRegistry === 'undefined')
    ? { register: () => {}, unregister: () => {} }
    : new FinalizationRegistry(ptr => wasm.__wbg_wasmmeshnormals_free(ptr, 1));
const WasmMetricsMeshFinalization = (typeof FinalizationRegistry === 'undefined')
    ? { register: () => {}, unregister: () => {} }
    : new FinalizationRegistry(ptr => wasm.__wbg_wasmmetricsmesh_free(ptr, 1));
const WasmModalMassFinalization = (typeof FinalizationRegistry === 'undefined')
    ? { register: () => {}, unregister: () => {} }
    : new FinalizationRegistry(ptr => wasm.__wbg_wasmmodalmass_free(ptr, 1));
const WasmNodalFieldSampleFinalization = (typeof FinalizationRegistry === 'undefined')
    ? { register: () => {}, unregister: () => {} }
    : new FinalizationRegistry(ptr => wasm.__wbg_wasmnodalfieldsample_free(ptr, 1));
const WasmObjPlyWriterFinalization = (typeof FinalizationRegistry === 'undefined')
    ? { register: () => {}, unregister: () => {} }
    : new FinalizationRegistry(ptr => wasm.__wbg_wasmobjplywriter_free(ptr, 1));
const WasmObjResultFinalization = (typeof FinalizationRegistry === 'undefined')
    ? { register: () => {}, unregister: () => {} }
    : new FinalizationRegistry(ptr => wasm.__wbg_wasmobjresult_free(ptr, 1));
const WasmParsedMdpaFinalization = (typeof FinalizationRegistry === 'undefined')
    ? { register: () => {}, unregister: () => {} }
    : new FinalizationRegistry(ptr => wasm.__wbg_wasmparsedmdpa_free(ptr, 1));
const WasmPartMeasuresFinalization = (typeof FinalizationRegistry === 'undefined')
    ? { register: () => {}, unregister: () => {} }
    : new FinalizationRegistry(ptr => wasm.__wbg_wasmpartmeasures_free(ptr, 1));
const WasmParticleTracerFinalization = (typeof FinalizationRegistry === 'undefined')
    ? { register: () => {}, unregister: () => {} }
    : new FinalizationRegistry(ptr => wasm.__wbg_wasmparticletracer_free(ptr, 1));
const WasmPlaneCutFinalization = (typeof FinalizationRegistry === 'undefined')
    ? { register: () => {}, unregister: () => {} }
    : new FinalizationRegistry(ptr => wasm.__wbg_wasmplanecut_free(ptr, 1));
const WasmPlyFailureFinalization = (typeof FinalizationRegistry === 'undefined')
    ? { register: () => {}, unregister: () => {} }
    : new FinalizationRegistry(ptr => wasm.__wbg_wasmplyfailure_free(ptr, 1));
const WasmPlyResultFinalization = (typeof FinalizationRegistry === 'undefined')
    ? { register: () => {}, unregister: () => {} }
    : new FinalizationRegistry(ptr => wasm.__wbg_wasmplyresult_free(ptr, 1));
const WasmPolyhedronDecomposeFinalization = (typeof FinalizationRegistry === 'undefined')
    ? { register: () => {}, unregister: () => {} }
    : new FinalizationRegistry(ptr => wasm.__wbg_wasmpolyhedrondecompose_free(ptr, 1));
const WasmPredictionCompareFinalization = (typeof FinalizationRegistry === 'undefined')
    ? { register: () => {}, unregister: () => {} }
    : new FinalizationRegistry(ptr => wasm.__wbg_wasmpredictioncompare_free(ptr, 1));
const WasmQuadraticBuilderFinalization = (typeof FinalizationRegistry === 'undefined')
    ? { register: () => {}, unregister: () => {} }
    : new FinalizationRegistry(ptr => wasm.__wbg_wasmquadraticbuilder_free(ptr, 1));
const WasmRefineSelectiveFinalization = (typeof FinalizationRegistry === 'undefined')
    ? { register: () => {}, unregister: () => {} }
    : new FinalizationRegistry(ptr => wasm.__wbg_wasmrefineselective_free(ptr, 1));
const WasmRefineUniformFinalization = (typeof FinalizationRegistry === 'undefined')
    ? { register: () => {}, unregister: () => {} }
    : new FinalizationRegistry(ptr => wasm.__wbg_wasmrefineuniform_free(ptr, 1));
const WasmRemeshFieldsFinalization = (typeof FinalizationRegistry === 'undefined')
    ? { register: () => {}, unregister: () => {} }
    : new FinalizationRegistry(ptr => wasm.__wbg_wasmremeshfields_free(ptr, 1));
const WasmRemeshRebuildFinalization = (typeof FinalizationRegistry === 'undefined')
    ? { register: () => {}, unregister: () => {} }
    : new FinalizationRegistry(ptr => wasm.__wbg_wasmremeshrebuild_free(ptr, 1));
const WasmRemeshStageFinalization = (typeof FinalizationRegistry === 'undefined')
    ? { register: () => {}, unregister: () => {} }
    : new FinalizationRegistry(ptr => wasm.__wbg_wasmremeshstage_free(ptr, 1));
const WasmRemoveOrphanNodesFinalization = (typeof FinalizationRegistry === 'undefined')
    ? { register: () => {}, unregister: () => {} }
    : new FinalizationRegistry(ptr => wasm.__wbg_wasmremoveorphannodes_free(ptr, 1));
const WasmRenumberFinalization = (typeof FinalizationRegistry === 'undefined')
    ? { register: () => {}, unregister: () => {} }
    : new FinalizationRegistry(ptr => wasm.__wbg_wasmrenumber_free(ptr, 1));
const WasmRevolvedIntegrateFinalization = (typeof FinalizationRegistry === 'undefined')
    ? { register: () => {}, unregister: () => {} }
    : new FinalizationRegistry(ptr => wasm.__wbg_wasmrevolvedintegrate_free(ptr, 1));
const WasmSectionResultantFinalization = (typeof FinalizationRegistry === 'undefined')
    ? { register: () => {}, unregister: () => {} }
    : new FinalizationRegistry(ptr => wasm.__wbg_wasmsectionresultant_free(ptr, 1));
const WasmSelectCellsFinalization = (typeof FinalizationRegistry === 'undefined')
    ? { register: () => {}, unregister: () => {} }
    : new FinalizationRegistry(ptr => wasm.__wbg_wasmselectcells_free(ptr, 1));
const WasmSetElementRadiusFinalization = (typeof FinalizationRegistry === 'undefined')
    ? { register: () => {}, unregister: () => {} }
    : new FinalizationRegistry(ptr => wasm.__wbg_wasmsetelementradius_free(ptr, 1));
const WasmShellCellsFinalization = (typeof FinalizationRegistry === 'undefined')
    ? { register: () => {}, unregister: () => {} }
    : new FinalizationRegistry(ptr => wasm.__wbg_wasmshellcells_free(ptr, 1));
const WasmShellSlabFinalization = (typeof FinalizationRegistry === 'undefined')
    ? { register: () => {}, unregister: () => {} }
    : new FinalizationRegistry(ptr => wasm.__wbg_wasmshellslab_free(ptr, 1));
const WasmSimplexifyFinalization = (typeof FinalizationRegistry === 'undefined')
    ? { register: () => {}, unregister: () => {} }
    : new FinalizationRegistry(ptr => wasm.__wbg_wasmsimplexify_free(ptr, 1));
const WasmSkinExtractorFinalization = (typeof FinalizationRegistry === 'undefined')
    ? { register: () => {}, unregister: () => {} }
    : new FinalizationRegistry(ptr => wasm.__wbg_wasmskinextractor_free(ptr, 1));
const WasmSolidSectionResultantFinalization = (typeof FinalizationRegistry === 'undefined')
    ? { register: () => {}, unregister: () => {} }
    : new FinalizationRegistry(ptr => wasm.__wbg_wasmsolidsectionresultant_free(ptr, 1));
const WasmSphereStatsFinalization = (typeof FinalizationRegistry === 'undefined')
    ? { register: () => {}, unregister: () => {} }
    : new FinalizationRegistry(ptr => wasm.__wbg_wasmspherestats_free(ptr, 1));
const WasmStlResultFinalization = (typeof FinalizationRegistry === 'undefined')
    ? { register: () => {}, unregister: () => {} }
    : new FinalizationRegistry(ptr => wasm.__wbg_wasmstlresult_free(ptr, 1));
const WasmStreamlineTracerFinalization = (typeof FinalizationRegistry === 'undefined')
    ? { register: () => {}, unregister: () => {} }
    : new FinalizationRegistry(ptr => wasm.__wbg_wasmstreamlinetracer_free(ptr, 1));
const WasmStressErrorFinalization = (typeof FinalizationRegistry === 'undefined')
    ? { register: () => {}, unregister: () => {} }
    : new FinalizationRegistry(ptr => wasm.__wbg_wasmstresserror_free(ptr, 1));
const WasmStressLinearizationFinalization = (typeof FinalizationRegistry === 'undefined')
    ? { register: () => {}, unregister: () => {} }
    : new FinalizationRegistry(ptr => wasm.__wbg_wasmstresslinearization_free(ptr, 1));
const WasmSurfaceDefectsFinalization = (typeof FinalizationRegistry === 'undefined')
    ? { register: () => {}, unregister: () => {} }
    : new FinalizationRegistry(ptr => wasm.__wbg_wasmsurfacedefects_free(ptr, 1));
const WasmSurfaceTrisFinalization = (typeof FinalizationRegistry === 'undefined')
    ? { register: () => {}, unregister: () => {} }
    : new FinalizationRegistry(ptr => wasm.__wbg_wasmsurfacetris_free(ptr, 1));
const WasmTemporalStatsFinalization = (typeof FinalizationRegistry === 'undefined')
    ? { register: () => {}, unregister: () => {} }
    : new FinalizationRegistry(ptr => wasm.__wbg_wasmtemporalstats_free(ptr, 1));
const WasmTensorInvariantsFinalization = (typeof FinalizationRegistry === 'undefined')
    ? { register: () => {}, unregister: () => {} }
    : new FinalizationRegistry(ptr => wasm.__wbg_wasmtensorinvariants_free(ptr, 1));
const WasmThresholdCellsFinalization = (typeof FinalizationRegistry === 'undefined')
    ? { register: () => {}, unregister: () => {} }
    : new FinalizationRegistry(ptr => wasm.__wbg_wasmthresholdcells_free(ptr, 1));
const WasmTimeExtrudeFinalization = (typeof FinalizationRegistry === 'undefined')
    ? { register: () => {}, unregister: () => {} }
    : new FinalizationRegistry(ptr => wasm.__wbg_wasmtimeextrude_free(ptr, 1));
const WasmTransformCoordsFinalization = (typeof FinalizationRegistry === 'undefined')
    ? { register: () => {}, unregister: () => {} }
    : new FinalizationRegistry(ptr => wasm.__wbg_wasmtransformcoords_free(ptr, 1));
const WasmTransformFieldFinalization = (typeof FinalizationRegistry === 'undefined')
    ? { register: () => {}, unregister: () => {} }
    : new FinalizationRegistry(ptr => wasm.__wbg_wasmtransformfield_free(ptr, 1));
const WasmVtkLegacyWriterFinalization = (typeof FinalizationRegistry === 'undefined')
    ? { register: () => {}, unregister: () => {} }
    : new FinalizationRegistry(ptr => wasm.__wbg_wasmvtklegacywriter_free(ptr, 1));
const WasmVtkResultFinalization = (typeof FinalizationRegistry === 'undefined')
    ? { register: () => {}, unregister: () => {} }
    : new FinalizationRegistry(ptr => wasm.__wbg_wasmvtkresult_free(ptr, 1));
const WasmVtkXmlWriterFinalization = (typeof FinalizationRegistry === 'undefined')
    ? { register: () => {}, unregister: () => {} }
    : new FinalizationRegistry(ptr => wasm.__wbg_wasmvtkxmlwriter_free(ptr, 1));

function getArrayF32FromWasm0(ptr, len) {
    ptr = ptr >>> 0;
    return getFloat32ArrayMemory0().subarray(ptr / 4, ptr / 4 + len);
}

function getArrayF64FromWasm0(ptr, len) {
    ptr = ptr >>> 0;
    return getFloat64ArrayMemory0().subarray(ptr / 8, ptr / 8 + len);
}

function getArrayI32FromWasm0(ptr, len) {
    ptr = ptr >>> 0;
    return getInt32ArrayMemory0().subarray(ptr / 4, ptr / 4 + len);
}

function getArrayU32FromWasm0(ptr, len) {
    ptr = ptr >>> 0;
    return getUint32ArrayMemory0().subarray(ptr / 4, ptr / 4 + len);
}

function getArrayU8FromWasm0(ptr, len) {
    ptr = ptr >>> 0;
    return getUint8ArrayMemory0().subarray(ptr / 1, ptr / 1 + len);
}

let cachedFloat32ArrayMemory0 = null;
function getFloat32ArrayMemory0() {
    if (cachedFloat32ArrayMemory0 === null || cachedFloat32ArrayMemory0.byteLength === 0) {
        cachedFloat32ArrayMemory0 = new Float32Array(wasm.memory.buffer);
    }
    return cachedFloat32ArrayMemory0;
}

let cachedFloat64ArrayMemory0 = null;
function getFloat64ArrayMemory0() {
    if (cachedFloat64ArrayMemory0 === null || cachedFloat64ArrayMemory0.byteLength === 0) {
        cachedFloat64ArrayMemory0 = new Float64Array(wasm.memory.buffer);
    }
    return cachedFloat64ArrayMemory0;
}

let cachedInt32ArrayMemory0 = null;
function getInt32ArrayMemory0() {
    if (cachedInt32ArrayMemory0 === null || cachedInt32ArrayMemory0.byteLength === 0) {
        cachedInt32ArrayMemory0 = new Int32Array(wasm.memory.buffer);
    }
    return cachedInt32ArrayMemory0;
}

function getStringFromWasm0(ptr, len) {
    ptr = ptr >>> 0;
    return decodeText(getUint8ArrayMemory0().subarray(ptr, ptr + len));
}

let cachedUint32ArrayMemory0 = null;
function getUint32ArrayMemory0() {
    if (cachedUint32ArrayMemory0 === null || cachedUint32ArrayMemory0.byteLength === 0) {
        cachedUint32ArrayMemory0 = new Uint32Array(wasm.memory.buffer);
    }
    return cachedUint32ArrayMemory0;
}

let cachedUint8ArrayMemory0 = null;
function getUint8ArrayMemory0() {
    if (cachedUint8ArrayMemory0 === null || cachedUint8ArrayMemory0.byteLength === 0) {
        cachedUint8ArrayMemory0 = new Uint8Array(wasm.memory.buffer);
    }
    return cachedUint8ArrayMemory0;
}

function isLikeNone(x) {
    return x === undefined || x === null;
}

function passArray32ToWasm0(arg, malloc) {
    const ptr = malloc(arg.length * 4, 4) >>> 0;
    getUint32ArrayMemory0().set(arg, ptr / 4);
    WASM_VECTOR_LEN = arg.length;
    return ptr;
}

function passArray8ToWasm0(arg, malloc) {
    const ptr = malloc(arg.length * 1, 1) >>> 0;
    getUint8ArrayMemory0().set(arg, ptr / 1);
    WASM_VECTOR_LEN = arg.length;
    return ptr;
}

function passArrayF32ToWasm0(arg, malloc) {
    const ptr = malloc(arg.length * 4, 4) >>> 0;
    getFloat32ArrayMemory0().set(arg, ptr / 4);
    WASM_VECTOR_LEN = arg.length;
    return ptr;
}

function passArrayF64ToWasm0(arg, malloc) {
    const ptr = malloc(arg.length * 8, 8) >>> 0;
    getFloat64ArrayMemory0().set(arg, ptr / 8);
    WASM_VECTOR_LEN = arg.length;
    return ptr;
}

function passStringToWasm0(arg, malloc, realloc) {
    if (realloc === undefined) {
        const buf = cachedTextEncoder.encode(arg);
        const ptr = malloc(buf.length, 1) >>> 0;
        getUint8ArrayMemory0().subarray(ptr, ptr + buf.length).set(buf);
        WASM_VECTOR_LEN = buf.length;
        return ptr;
    }

    let len = arg.length;
    let ptr = malloc(len, 1) >>> 0;

    const mem = getUint8ArrayMemory0();

    let offset = 0;

    for (; offset < len; offset++) {
        const code = arg.charCodeAt(offset);
        if (code > 0x7F) break;
        mem[ptr + offset] = code;
    }
    if (offset !== len) {
        if (offset !== 0) {
            arg = arg.slice(offset);
        }
        ptr = realloc(ptr, len, len = offset + arg.length * 3, 1) >>> 0;
        const view = getUint8ArrayMemory0().subarray(ptr + offset, ptr + len);
        const ret = cachedTextEncoder.encodeInto(arg, view);

        offset += ret.written;
        ptr = realloc(ptr, len, offset, 1) >>> 0;
    }

    WASM_VECTOR_LEN = offset;
    return ptr;
}

function takeFromExternrefTable0(idx) {
    const value = wasm.__wbindgen_externrefs.get(idx);
    wasm.__externref_table_dealloc(idx);
    return value;
}

let cachedTextDecoder = new TextDecoder('utf-8', { ignoreBOM: true });
cachedTextDecoder.decode();
function decodeText(bytes) {
    return cachedTextDecoder.decode(bytes);
}

const cachedTextEncoder = new TextEncoder();

if (!('encodeInto' in cachedTextEncoder)) {
    cachedTextEncoder.encodeInto = function (arg, view) {
        const buf = cachedTextEncoder.encode(arg);
        view.set(buf);
        return {
            read: arg.length,
            written: buf.length
        };
    };
}

let WASM_VECTOR_LEN = 0;

const wasmPath = `${__dirname}/mdpa_core_bg.wasm`;
const wasmBytes = require('fs').readFileSync(wasmPath);
const wasmModule = new WebAssembly.Module(wasmBytes);
let wasmInstance = new WebAssembly.Instance(wasmModule, __wbg_get_imports());
let wasm = wasmInstance.exports;
wasm.__wbindgen_start();

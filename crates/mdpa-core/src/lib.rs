//! WASM entry points for `mdpa-core` (Roadmap item 87).

pub mod cell_inversion;
pub mod cell_locator;
pub mod collapse_slivers;
pub mod compare_field;
pub mod condition_field;
pub mod crop_mesh;
pub mod average_field;
pub mod beam_elements;
pub mod beam_sections;
pub mod time_extrude;
pub mod image_lattice;
pub mod feature_normals;
pub mod shell_cells;
pub mod shell_slab;
pub mod deform_outline;
pub mod explode_display;
pub mod ale_quality;
pub mod apply_displacement;
pub mod boundary_flux;
pub mod components;
pub mod constraints;
pub mod default_sphere_radius;
pub mod display;
pub mod element_measures;
pub mod fxhash;
pub mod field_calc;
pub mod field_convert_units;
pub mod field_histogram;
pub mod field_series_stats;
pub mod flow_balance;
pub mod geom_kernel;
pub mod iso;
pub mod labels;
pub mod limit_check;
pub mod load_case_combine;
pub mod global_reduce;
pub mod formula_select;
pub mod frequency_response;
pub mod geometry_map;
pub mod metrics;
pub mod merge_mesh;
pub mod merge_nodes;
pub mod mesh_compare;
pub mod mesh_normals;
pub mod modal_probe;
pub mod skin;
pub mod sphere_stats;
pub mod solid_section_resultant;
pub mod surface_defects;
pub mod simplexify;
pub mod streamlines;
pub mod surface_tris;
pub mod tensor_invariants;
pub mod threshold_cells;
pub mod transform_coords;
pub mod transform_field;
pub mod nodal_sampling;
pub mod node_key;
pub mod obj;
pub mod objply_writer;
pub mod ply;
pub mod stl;
pub mod stl_writer;
pub mod stress_error;
pub mod stress_linearization;
pub mod vtk;
pub mod vtk_writer;
pub mod vtk_xml_writer;
pub mod num_fmt;
pub mod particle_trace;
pub mod parser;
pub mod plane_cut;
pub mod ply_failure;
pub mod polyhedron_decompose;
pub mod predicted_compare;
pub mod part_measures;
pub mod properties;
pub mod refine_selective;
pub mod refine_uniform;
pub mod remesh_fields;
pub mod remesh_rebuild;
pub mod remesh_stage;
pub mod renumber_mesh;
pub mod revolved_integrate;
pub mod section_resultant;
pub mod set_element_radius;
pub mod quadratic;
pub mod types;
pub mod writer;

use wasm_bindgen::prelude::*;

use crate::parser::{MdpaParser, MdpaSummaryScanner, ParsedModel};
use crate::writer::{
    write_mdpa_bytes, WriteBlockData, WriteFieldData, WriteInput, WriteModelMeta,
};

/// Result of parsing an MDPA document. Holds typed arrays in WASM linear memory
/// until extracted via bulk-copy getters and freed.
#[wasm_bindgen]
pub struct WasmParsedMdpa {
    inner: ParsedModel,
}

#[wasm_bindgen]
impl WasmParsedMdpa {
    #[wasm_bindgen(js_name = metaJson)]
    pub fn meta_json(&self) -> Result<String, JsValue> {
        serde_json::to_string(&self.inner.meta).map_err(|e| JsValue::from_str(&e.to_string()))
    }

    #[wasm_bindgen(js_name = nodeIds)]
    pub fn node_ids(&self) -> js_sys::Int32Array {
        js_sys::Int32Array::from(self.inner.node_ids.as_slice())
    }

    #[wasm_bindgen(js_name = coords)]
    pub fn coords(&self) -> js_sys::Float32Array {
        js_sys::Float32Array::from(self.inner.coords.as_slice())
    }

    #[wasm_bindgen(js_name = blockEntityIds)]
    pub fn block_entity_ids(&self, idx: usize) -> js_sys::Int32Array {
        js_sys::Int32Array::from(self.inner.blocks[idx].entity_ids.as_slice())
    }

    #[wasm_bindgen(js_name = blockPropertyIds)]
    pub fn block_property_ids(&self, idx: usize) -> Option<js_sys::Int32Array> {
        self.inner.blocks[idx]
            .property_ids
            .as_ref()
            .map(|p| js_sys::Int32Array::from(p.as_slice()))
    }

    #[wasm_bindgen(js_name = blockConnectivity)]
    pub fn block_connectivity(&self, idx: usize) -> js_sys::Int32Array {
        js_sys::Int32Array::from(self.inner.blocks[idx].connectivity.as_slice())
    }

    #[wasm_bindgen(js_name = fieldIds)]
    pub fn field_ids(&self, idx: usize) -> js_sys::Int32Array {
        js_sys::Int32Array::from(self.inner.fields[idx].ids.as_slice())
    }

    #[wasm_bindgen(js_name = fieldValues)]
    pub fn field_values(&self, idx: usize) -> js_sys::Float64Array {
        js_sys::Float64Array::from(self.inner.fields[idx].values.as_slice())
    }

    #[wasm_bindgen(js_name = fieldFixed)]
    pub fn field_fixed(&self, idx: usize) -> Option<js_sys::Uint8Array> {
        self.inner.fields[idx]
            .fixed
            .as_ref()
            .map(|f| js_sys::Uint8Array::from(f.as_slice()))
    }

    #[wasm_bindgen(js_name = subpartIds)]
    pub fn subpart_ids(&self, flat_idx: usize) -> js_sys::Int32Array {
        js_sys::Int32Array::from(self.inner.subpart_id_arrays[flat_idx].as_slice())
    }
}

/// Parse an entire UTF-8 MDPA buffer in one shot.
#[wasm_bindgen(js_name = parseMdpaBytes)]
pub fn parse_mdpa_bytes(bytes: &[u8]) -> WasmParsedMdpa {
    WasmParsedMdpa {
        inner: MdpaParser::parse_all_bytes(bytes),
    }
}

/// Streaming MDPA parser for `parseMdpaFile` (accepts raw UTF-8 byte chunks or lines).
#[wasm_bindgen]
pub struct WasmMdpaStreamParser {
    inner: Option<MdpaParser>,
}

#[wasm_bindgen]
impl WasmMdpaStreamParser {
    #[wasm_bindgen(constructor)]
    pub fn new() -> Self {
        Self {
            inner: Some(MdpaParser::new()),
        }
    }

    #[wasm_bindgen(js_name = feedChunk)]
    pub fn feed_chunk(&mut self, chunk: &[u8]) {
        if let Some(ref mut p) = self.inner {
            p.feed_chunk(chunk);
        }
    }

    #[wasm_bindgen(js_name = feedLine)]
    pub fn feed_line(&mut self, line: &str) {
        if let Some(ref mut p) = self.inner {
            p.feed_line_str(line);
        }
    }

    /// Bounded geometry snapshot of the cells parsed so far (roadmap item 2):
    /// used to send a level-of-detail preview before the full model finishes.
    #[wasm_bindgen(js_name = partialSnapshot)]
    pub fn partial_snapshot(&self, max_cells: usize) -> Result<WasmParsedMdpa, JsValue> {
        let p = self
            .inner
            .as_ref()
            .ok_or_else(|| JsValue::from_str("parser already finished"))?;
        let snapshot = p
            .partial_snapshot(max_cells)
            .ok_or_else(|| JsValue::from_str("no partial geometry"))?;
        Ok(WasmParsedMdpa { inner: snapshot })
    }

    pub fn finish(&mut self) -> Result<WasmParsedMdpa, JsValue> {
        let p = self
            .inner
            .take()
            .ok_or_else(|| JsValue::from_str("parser already finished"))?;
        Ok(WasmParsedMdpa {
            inner: p.finish_stream(),
        })
    }
}

/// Streaming summary scanner (`MdpaSummaryScanner`).
#[wasm_bindgen]
pub struct WasmMdpaSummaryScanner {
    inner: Option<MdpaSummaryScanner>,
}

#[wasm_bindgen]
impl WasmMdpaSummaryScanner {
    #[wasm_bindgen(constructor)]
    pub fn new() -> Self {
        Self {
            inner: Some(MdpaSummaryScanner::new()),
        }
    }

    #[wasm_bindgen(js_name = feedChunk)]
    pub fn feed_chunk(&mut self, chunk: &[u8]) {
        if let Some(ref mut s) = self.inner {
            s.feed_chunk(chunk);
        }
    }

    #[wasm_bindgen(js_name = feedLine)]
    pub fn feed_line(&mut self, line: &str) {
        if let Some(ref mut s) = self.inner {
            s.feed_line_bytes(line.as_bytes());
        }
    }

    #[wasm_bindgen(js_name = finishJson)]
    pub fn finish_json(&mut self) -> Result<String, JsValue> {
        let s = self
            .inner
            .take()
            .ok_or_else(|| JsValue::from_str("scanner already finished"))?;
        serde_json::to_string(&s.finish()).map_err(|e| JsValue::from_str(&e.to_string()))
    }
}

/// Builder for serializing an `MdpaModel` to UTF-8 bytes without JSON-encoding numeric arrays.
#[wasm_bindgen]
pub struct WasmMdpaWriter {
    input: WriteInput,
}

#[wasm_bindgen]
impl WasmMdpaWriter {
    #[wasm_bindgen(constructor)]
    pub fn new(meta_json: &str) -> Result<WasmMdpaWriter, JsValue> {
        let meta: WriteModelMeta =
            serde_json::from_str(meta_json).map_err(|e| JsValue::from_str(&e.to_string()))?;
        let blocks = Vec::with_capacity(meta.blocks.len());
        let fields = Vec::with_capacity(meta.fields.len());
        Ok(Self {
            input: WriteInput {
                meta,
                node_ids: Vec::new(),
                coords: Vec::new(),
                blocks,
                fields,
                subpart_id_arrays: Vec::new(),
            },
        })
    }

    #[wasm_bindgen(js_name = setNodes)]
    pub fn set_nodes(&mut self, node_ids: &[i32], coords: &[f32]) {
        self.input.node_ids = node_ids.to_vec();
        self.input.coords = coords.to_vec();
    }

    #[wasm_bindgen(js_name = addBlock)]
    pub fn add_block(
        &mut self,
        entity_ids: &[i32],
        property_ids: Option<Vec<i32>>,
        connectivity: &[i32],
    ) {
        self.input.blocks.push(WriteBlockData {
            entity_ids: entity_ids.to_vec(),
            property_ids,
            connectivity: connectivity.to_vec(),
        });
    }

    #[wasm_bindgen(js_name = addField)]
    pub fn add_field(&mut self, ids: &[i32], values: &[f64], fixed: Option<Vec<u8>>) {
        self.input.fields.push(WriteFieldData {
            ids: ids.to_vec(),
            values: values.to_vec(),
            fixed,
        });
    }

    #[wasm_bindgen(js_name = addSubpartIds)]
    pub fn add_subpart_ids(&mut self, ids: &[i32]) {
        self.input.subpart_id_arrays.push(ids.to_vec());
    }

    #[wasm_bindgen(js_name = buildBytes)]
    pub fn build_bytes(&self) -> js_sys::Uint8Array {
        let bytes = write_mdpa_bytes(&self.input);
        js_sys::Uint8Array::from(bytes.as_slice())
    }
}

/// Solver element-quality kernels (Phase 2). One node table, many blocks.
#[wasm_bindgen]
pub struct WasmMetricsMesh {
    inner: crate::metrics::MetricsMesh,
}

#[wasm_bindgen]
impl WasmMetricsMesh {
    #[wasm_bindgen(constructor)]
    pub fn new(node_ids: &[i32], coords: &[f32]) -> WasmMetricsMesh {
        WasmMetricsMesh { inner: crate::metrics::MetricsMesh::new(node_ids, coords) }
    }

    /// Six values per cell: scaledJacobian, skewness, warpage, taper, radiusRatio,
    /// measure. `NaN` = not applicable.
    #[wasm_bindgen(js_name = block)]
    #[allow(clippy::too_many_arguments)]
    pub fn block(
        &self,
        connectivity: &[i32],
        count: usize,
        stride: usize,
        shape_id: u32,
        need: usize,
        decomp_kind: u32,
        decomp: &[i32],
    ) -> js_sys::Float64Array {
        let v = self.inner.block(connectivity, count, stride, shape_id, need, decomp_kind, decomp);
        js_sys::Float64Array::from(v.as_slice())
    }
}

/// Boundary-skin extraction (roadmap item 87, Phase 2).
#[wasm_bindgen]
pub struct WasmSkinExtractor {
    inner: crate::skin::SkinExtractor,
}

#[wasm_bindgen]
impl WasmSkinExtractor {
    #[wasm_bindgen(constructor)]
    pub fn new(node_ids: &[i32]) -> WasmSkinExtractor {
        WasmSkinExtractor { inner: crate::skin::SkinExtractor::new(node_ids) }
    }

    #[wasm_bindgen(js_name = addSurfaceBlock)]
    pub fn add_surface_block(&mut self, vtk_type: u32, connectivity: &[i32], count: usize, stride: usize) {
        self.inner.add_surface_block(vtk_type, connectivity, count, stride);
    }

    #[wasm_bindgen(js_name = addVolumeBlock)]
    pub fn add_volume_block(&mut self, vtk_type: u32, connectivity: &[i32], count: usize, stride: usize) {
        self.inner.add_volume_block(vtk_type, connectivity, count, stride);
    }

    #[wasm_bindgen(js_name = finish)]
    pub fn finish(&mut self) -> usize {
        self.inner.finish()
    }

    #[wasm_bindgen(js_name = groupCount)]
    pub fn group_count(&self) -> usize {
        self.inner.group_count()
    }

    #[wasm_bindgen(js_name = groupVtkType)]
    pub fn group_vtk_type(&self, idx: usize) -> u32 {
        self.inner.group_vtk_type(idx)
    }

    #[wasm_bindgen(js_name = groupStride)]
    pub fn group_stride(&self, idx: usize) -> usize {
        self.inner.group_stride(idx)
    }

    #[wasm_bindgen(js_name = groupFaceCount)]
    pub fn group_face_count(&self, idx: usize) -> usize {
        self.inner.group_face_count(idx)
    }

    #[wasm_bindgen(js_name = groupEntityIds)]
    pub fn group_entity_ids(&self, idx: usize) -> js_sys::Int32Array {
        js_sys::Int32Array::from(self.inner.group_entity_ids(idx))
    }

    #[wasm_bindgen(js_name = groupConnectivity)]
    pub fn group_connectivity(&self, idx: usize) -> js_sys::Int32Array {
        js_sys::Int32Array::from(self.inner.group_connectivity(idx))
    }
}

/// STL parse result (roadmap item 87, Phase 3a).
#[wasm_bindgen]
pub struct WasmStlResult {
    inner: crate::stl::StlResult,
}

#[wasm_bindgen]
impl WasmStlResult {
    /// `{nodeCount, solids: [name], diagnostics: [{line, message}]}`.
    #[wasm_bindgen(js_name = metaJson)]
    pub fn meta_json(&self) -> String {
        let solids: Vec<&str> = self.inner.solids.iter().map(|s| s.name.as_str()).collect();
        let diags: Vec<serde_json::Value> = self
            .inner
            .diagnostics
            .iter()
            .map(|d| serde_json::json!({ "line": d.line, "message": d.message }))
            .collect();
        serde_json::json!({
            "nodeCount": self.inner.node_count,
            "solids": solids,
            "diagnostics": diags,
        })
        .to_string()
    }

    #[wasm_bindgen(js_name = coords)]
    pub fn coords(&self) -> js_sys::Float32Array {
        js_sys::Float32Array::from(self.inner.coords.as_slice())
    }

    #[wasm_bindgen(js_name = solidEntityIds)]
    pub fn solid_entity_ids(&self, idx: usize) -> js_sys::Int32Array {
        js_sys::Int32Array::from(self.inner.solids[idx].entity_ids.as_slice())
    }

    #[wasm_bindgen(js_name = solidConnectivity)]
    pub fn solid_connectivity(&self, idx: usize) -> js_sys::Int32Array {
        js_sys::Int32Array::from(self.inner.solids[idx].connectivity.as_slice())
    }
}

/// Render ASCII STL text from coords + triangle indices (roadmap item 87,
/// STL-writer phase); the boundary walk stays in `surfaceTrianglesHost`.
#[wasm_bindgen(js_name = buildStlText)]
pub fn build_stl_text(name: &str, coords: &[f32], tris: &[i32]) -> String {
    crate::stl_writer::build_stl_text(name, coords, tris)
}

/// Parse an STL buffer; `undefined` when the TypeScript parser must handle it.
#[wasm_bindgen(js_name = parseStlBytes)]
pub fn parse_stl_bytes(bytes: &[u8]) -> Option<WasmStlResult> {
    crate::stl::parse_stl(bytes).ok().map(|inner| WasmStlResult { inner })
}

/// OBJ parse result (roadmap item 87, OBJ phase): staged groups for the
/// shared TypeScript finalizer (`buildBlocksFromOffsets`).
#[wasm_bindgen]
pub struct WasmObjResult {
    inner: crate::obj::ObjResult,
}

#[wasm_bindgen]
impl WasmObjResult {
    /// `{blocks: [{name, vtkCellType, stride, count}], diagnostics: [{line, message}]}`.
    #[wasm_bindgen(js_name = metaJson)]
    pub fn meta_json(&self) -> String {
        let blocks: Vec<serde_json::Value> = self
            .inner
            .blocks
            .iter()
            .map(|b| {
                serde_json::json!({
                    "name": b.name,
                    "vtkCellType": b.vtk_cell_type,
                    "stride": b.stride,
                    "count": b.entity_ids.len(),
                })
            })
            .collect();
        let diags: Vec<serde_json::Value> = self
            .inner
            .diagnostics
            .iter()
            .map(|d| serde_json::json!({ "line": d.line, "message": d.message }))
            .collect();
        serde_json::json!({ "blocks": blocks, "diagnostics": diags }).to_string()
    }

    #[wasm_bindgen(js_name = coords)]
    pub fn coords(&self) -> js_sys::Float32Array {
        js_sys::Float32Array::from(self.inner.coords.as_slice())
    }

    #[wasm_bindgen(js_name = blockEntityIds)]
    pub fn block_entity_ids(&self, idx: usize) -> js_sys::Int32Array {
        js_sys::Int32Array::from(self.inner.blocks[idx].entity_ids.as_slice())
    }

    #[wasm_bindgen(js_name = blockConnectivity)]
    pub fn block_connectivity(&self, idx: usize) -> js_sys::Int32Array {
        js_sys::Int32Array::from(self.inner.blocks[idx].connectivity.as_slice())
    }
}

/// Parse an OBJ buffer; `undefined` when the TypeScript parser must handle it.
#[wasm_bindgen(js_name = parseObjBytes)]
pub fn parse_obj_bytes(bytes: &[u8]) -> Option<WasmObjResult> {
    crate::obj::parse_obj(bytes).ok().map(|inner| WasmObjResult { inner })
}

/// PLY parse result (roadmap item 87, PLY phase).
#[wasm_bindgen]
pub struct WasmPlyResult {
    inner: crate::ply::PlyResult,
}

#[wasm_bindgen]
impl WasmPlyResult {
    /// `{blocks: [{name, vtkCellType, stride, count}], fields: [{name}], diagnostics: [{line, message}]}`.
    #[wasm_bindgen(js_name = metaJson)]
    pub fn meta_json(&self) -> String {
        let blocks: Vec<serde_json::Value> = self
            .inner
            .blocks
            .iter()
            .map(|b| {
                serde_json::json!({
                    "name": b.name,
                    "vtkCellType": b.vtk_cell_type,
                    "stride": b.stride,
                    "count": b.entity_ids.len(),
                })
            })
            .collect();
        let fields: Vec<serde_json::Value> = self
            .inner
            .fields
            .iter()
            .map(|f| serde_json::json!({ "name": f.name }))
            .collect();
        let diags: Vec<serde_json::Value> = self
            .inner
            .diagnostics
            .iter()
            .map(|d| serde_json::json!({ "line": d.line, "message": d.message }))
            .collect();
        serde_json::json!({ "blocks": blocks, "fields": fields, "diagnostics": diags }).to_string()
    }

    #[wasm_bindgen(js_name = coords)]
    pub fn coords(&self) -> js_sys::Float32Array {
        js_sys::Float32Array::from(self.inner.coords.as_slice())
    }

    #[wasm_bindgen(js_name = blockEntityIds)]
    pub fn block_entity_ids(&self, idx: usize) -> js_sys::Int32Array {
        js_sys::Int32Array::from(self.inner.blocks[idx].entity_ids.as_slice())
    }

    #[wasm_bindgen(js_name = blockConnectivity)]
    pub fn block_connectivity(&self, idx: usize) -> js_sys::Int32Array {
        js_sys::Int32Array::from(self.inner.blocks[idx].connectivity.as_slice())
    }

    #[wasm_bindgen(js_name = fieldValues)]
    pub fn field_values(&self, idx: usize) -> js_sys::Float64Array {
        js_sys::Float64Array::from(self.inner.fields[idx].values.as_slice())
    }
}

/// Parse a PLY buffer; `undefined` when the TypeScript parser must handle it.
#[wasm_bindgen(js_name = parsePlyBytes)]
pub fn parse_ply_bytes(bytes: &[u8]) -> Option<WasmPlyResult> {
    crate::ply::parse_ply(bytes).ok().map(|inner| WasmPlyResult { inner })
}

/// Legacy VTK ASCII parse result (roadmap item 87, legacy-VTK phase).
#[wasm_bindgen]
pub struct WasmVtkResult {
    inner: crate::vtk::VtkResult,
}

#[wasm_bindgen]
impl WasmVtkResult {
    /// `{blocks: [{name, vtkCellType, stride, count}], fields: [{name, kind, components, tuples, numericType}], expansion: [i32], nCellsActual, diagnostics}`.
    #[wasm_bindgen(js_name = metaJson)]
    pub fn meta_json(&self) -> String {
        let blocks: Vec<serde_json::Value> = self
            .inner
            .blocks
            .iter()
            .map(|b| {
                serde_json::json!({
                    "name": b.name,
                    "vtkCellType": b.vtk_cell_type,
                    "stride": b.stride,
                    "count": b.entity_ids.len(),
                })
            })
            .collect();
        let fields: Vec<serde_json::Value> = self
            .inner
            .fields
            .iter()
            .map(|f| {
                serde_json::json!({
                    "name": f.name,
                    "kind": f.kind,
                    "components": f.components,
                    "tuples": f.tuples,
                    "numericType": f.numeric_type,
                })
            })
            .collect();
        let diags: Vec<serde_json::Value> = self
            .inner
            .diagnostics
            .iter()
            .map(|d| serde_json::json!({ "line": d.line, "message": d.message }))
            .collect();
        serde_json::json!({
            "blocks": blocks,
            "fields": fields,
            "expansion": self.inner.expansion,
            "nCellsActual": self.inner.n_cells_actual,
            "diagnostics": diags,
        })
        .to_string()
    }

    #[wasm_bindgen(js_name = coords)]
    pub fn coords(&self) -> js_sys::Float32Array {
        js_sys::Float32Array::from(self.inner.coords.as_slice())
    }

    #[wasm_bindgen(js_name = blockEntityIds)]
    pub fn block_entity_ids(&self, idx: usize) -> js_sys::Int32Array {
        js_sys::Int32Array::from(self.inner.blocks[idx].entity_ids.as_slice())
    }

    #[wasm_bindgen(js_name = blockConnectivity)]
    pub fn block_connectivity(&self, idx: usize) -> js_sys::Int32Array {
        js_sys::Int32Array::from(self.inner.blocks[idx].connectivity.as_slice())
    }

    #[wasm_bindgen(js_name = fieldValues)]
    pub fn field_values(&self, idx: usize) -> js_sys::Float64Array {
        js_sys::Float64Array::from(self.inner.fields[idx].values.as_slice())
    }
}

/// Parse a legacy VTK ASCII buffer; `undefined` when the TS parser must handle it.
#[wasm_bindgen(js_name = parseVtkBytes)]
pub fn parse_vtk_bytes(bytes: &[u8]) -> Option<WasmVtkResult> {
    crate::vtk::parse_vtk(bytes).ok().map(|inner| WasmVtkResult { inner })
}

/// Legacy VTK writer builder (roadmap item 87, legacy-VTK writer phase):
/// meta JSON in the constructor, bulk arrays streamed in call order
/// (blocks in meta order, then fields in meta order), `build()` renders the
/// byte-identical text the TS writer produces.
#[wasm_bindgen]
pub struct WasmVtkLegacyWriter {
    inner: crate::vtk_writer::VtkLegacyWriter,
}

#[wasm_bindgen]
impl WasmVtkLegacyWriter {
    #[wasm_bindgen(constructor)]
    pub fn new(meta_json: String) -> Result<WasmVtkLegacyWriter, JsValue> {
        let meta: serde_json::Value =
            serde_json::from_str(&meta_json).map_err(|e| JsValue::from_str(&e.to_string()))?;
        let node_count = meta["nodeCount"].as_u64().unwrap_or(0) as usize;
        let mut blocks_meta = Vec::new();
        if let Some(arr) = meta["blocks"].as_array() {
            for b in arr {
                blocks_meta.push(crate::vtk_writer::BlockMeta {
                    kind: b["kind"].as_i64().unwrap_or(0) as i32,
                    vtk_cell_type: b["vtkCellType"].as_u64().map(|v| v as u32),
                    stride: b["stride"].as_u64().unwrap_or(0) as usize,
                    count: b["count"].as_u64().unwrap_or(0) as usize,
                });
            }
        }
        let mut fields_meta = Vec::new();
        if let Some(arr) = meta["fields"].as_array() {
            for f in arr {
                fields_meta.push(crate::vtk_writer::FieldMeta {
                    name: f["name"].as_str().unwrap_or("field").to_string(),
                    kind: f["kind"].as_str().unwrap_or("Nodal").to_string(),
                    components: f["components"].as_u64().unwrap_or(1) as usize,
                });
            }
        }
        Ok(WasmVtkLegacyWriter {
            inner: crate::vtk_writer::VtkLegacyWriter {
                node_count,
                blocks_meta,
                fields_meta,
                node_ids: Vec::new(),
                coords: Vec::new(),
                blocks: Vec::new(),
                fields: Vec::new(),
            },
        })
    }

    #[wasm_bindgen(js_name = setNodes)]
    pub fn set_nodes(&mut self, node_ids: &[i32], coords: &[f32]) {
        self.inner.node_ids = node_ids.to_vec();
        self.inner.coords = coords.to_vec();
    }

    #[wasm_bindgen(js_name = addBlock)]
    pub fn add_block(&mut self, entity_ids: &[i32], connectivity: &[i32]) {
        self.inner.blocks.push(crate::vtk_writer::BlockData {
            entity_ids: entity_ids.to_vec(),
            connectivity: connectivity.to_vec(),
        });
    }

    #[wasm_bindgen(js_name = addField)]
    pub fn add_field(&mut self, ids: &[i32], values: &[f64]) {
        self.inner.fields.push(crate::vtk_writer::FieldDataIn {
            ids: ids.to_vec(),
            values: values.to_vec(),
        });
    }

    #[wasm_bindgen(js_name = build)]
    pub fn build(&self) -> String {
        self.inner.build()
    }
}

/// VTK XML writer builder (roadmap item 87, XML-writer phase): same
/// bulk-transfer shape as `WasmVtkLegacyWriter`, plus the polyhedra side
/// channel and `buildVtu`/`buildVtp` rendering.
#[wasm_bindgen]
pub struct WasmVtkXmlWriter {
    inner: crate::vtk_xml_writer::VtkXmlWriter,
}

#[wasm_bindgen]
impl WasmVtkXmlWriter {
    #[wasm_bindgen(constructor)]
    pub fn new(meta_json: String) -> Result<WasmVtkXmlWriter, JsValue> {
        let meta: serde_json::Value =
            serde_json::from_str(&meta_json).map_err(|e| JsValue::from_str(&e.to_string()))?;
        let node_count = meta["nodeCount"].as_u64().unwrap_or(0) as usize;
        let mut blocks_meta = Vec::new();
        if let Some(arr) = meta["blocks"].as_array() {
            for b in arr {
                blocks_meta.push(crate::vtk_writer::BlockMeta {
                    kind: b["kind"].as_i64().unwrap_or(0) as i32,
                    vtk_cell_type: b["vtkCellType"].as_u64().map(|v| v as u32),
                    stride: b["stride"].as_u64().unwrap_or(0) as usize,
                    count: b["count"].as_u64().unwrap_or(0) as usize,
                });
            }
        }
        let mut fields_meta = Vec::new();
        if let Some(arr) = meta["fields"].as_array() {
            for f in arr {
                fields_meta.push(crate::vtk_xml_writer::XmlFieldMeta {
                    name: f["name"].as_str().unwrap_or("field").to_string(),
                    kind: f["kind"].as_str().unwrap_or("Nodal").to_string(),
                    components: f["components"].as_u64().unwrap_or(1) as usize,
                    numeric_type: f["numericType"].as_str().map(|s| s.to_string()),
                });
            }
        }
        Ok(WasmVtkXmlWriter {
            inner: crate::vtk_xml_writer::VtkXmlWriter {
                node_count,
                blocks_meta,
                fields_meta,
                node_ids: Vec::new(),
                coords: Vec::new(),
                blocks: Vec::new(),
                fields: Vec::new(),
                polyhedra: None,
            },
        })
    }

    #[wasm_bindgen(js_name = setNodes)]
    pub fn set_nodes(&mut self, node_ids: &[i32], coords: &[f32]) {
        self.inner.node_ids = node_ids.to_vec();
        self.inner.coords = coords.to_vec();
    }

    #[wasm_bindgen(js_name = addBlock)]
    pub fn add_block(&mut self, entity_ids: &[i32], connectivity: &[i32]) {
        self.inner.blocks.push(crate::vtk_writer::BlockData {
            entity_ids: entity_ids.to_vec(),
            connectivity: connectivity.to_vec(),
        });
    }

    #[wasm_bindgen(js_name = addField)]
    pub fn add_field(&mut self, ids: &[i32], values: &[f64]) {
        self.inner.fields.push(crate::vtk_writer::FieldDataIn {
            ids: ids.to_vec(),
            values: values.to_vec(),
        });
    }

    #[wasm_bindgen(js_name = setPolyhedra)]
    pub fn set_polyhedra(
        &mut self,
        count: usize,
        nodes: &[i32],
        face_offsets: &[i32],
        cell_offsets: &[i32],
        child_offsets: &[i32],
        child_ids: &[i32],
        apex_node_ids: &[i32],
    ) {
        self.inner.polyhedra = Some(crate::vtk_xml_writer::PolyhedraArrays {
            count,
            nodes: nodes.to_vec(),
            face_offsets: face_offsets.to_vec(),
            cell_offsets: cell_offsets.to_vec(),
            child_offsets: child_offsets.to_vec(),
            child_ids: child_ids.to_vec(),
            apex_node_ids: apex_node_ids.to_vec(),
        });
    }

    #[wasm_bindgen(js_name = buildVtu)]
    pub fn build_vtu(&self) -> String {
        self.inner.build_vtu()
    }

    #[wasm_bindgen(js_name = buildVtp)]
    pub fn build_vtp(&self) -> String {
        self.inner.build_vtp()
    }
}

/// Mid-edge node insertion for linear -> quadratic (roadmap item 87, Phase 3b).
#[wasm_bindgen]
pub struct WasmQuadraticBuilder {
    inner: crate::quadratic::QuadraticBuilder,
}

#[wasm_bindgen]
impl WasmQuadraticBuilder {
    #[wasm_bindgen(constructor)]
    pub fn new(node_ids: &[i32], node_count: usize, coords: &[f32], next_id: i32) -> WasmQuadraticBuilder {
        WasmQuadraticBuilder {
            inner: crate::quadratic::QuadraticBuilder::new(node_ids, node_count, coords, next_id),
        }
    }

    /// New connectivity (corners then mid-edge ids), or `undefined` when the
    /// cell type has no quadratic counterpart.
    #[wasm_bindgen(js_name = convertBlock)]
    pub fn convert_block(
        &mut self,
        vtk_type: u32,
        connectivity: &[i32],
        count: usize,
        stride: usize,
    ) -> Option<js_sys::Int32Array> {
        self.inner
            .convert_block(vtk_type, connectivity, count, stride)
            .map(|v| js_sys::Int32Array::from(v.as_slice()))
    }

    #[wasm_bindgen(js_name = newIds)]
    pub fn new_ids(&self) -> js_sys::Int32Array {
        js_sys::Int32Array::from(self.inner.new_ids.as_slice())
    }

    #[wasm_bindgen(js_name = parents)]
    pub fn parents(&self) -> js_sys::Int32Array {
        js_sys::Int32Array::from(self.inner.parents.as_slice())
    }

    #[wasm_bindgen(js_name = midCoords)]
    pub fn mid_coords(&self) -> js_sys::Float32Array {
        js_sys::Float32Array::from(self.inner.mid_coords.as_slice())
    }
}

/// Per-cell geometry kernels behind meshQuality.ts / meshSize.ts (roadmap item 87, Phase 3c).
#[wasm_bindgen]
pub struct WasmGeomMesh {
    inner: crate::geom_kernel::GeomMesh,
}

#[wasm_bindgen]
impl WasmGeomMesh {
    #[wasm_bindgen(constructor)]
    pub fn new(node_ids: &[i32], coords: &[f32]) -> WasmGeomMesh {
        WasmGeomMesh { inner: crate::geom_kernel::GeomMesh::new(node_ids, coords) }
    }

    #[wasm_bindgen(js_name = qualityBlock)]
    pub fn quality_block(
        &mut self,
        category: u32,
        corners: usize,
        faces: &[i32],
        stride: usize,
        connectivity: &[i32],
        count: usize,
    ) -> js_sys::Float64Array {
        let t = crate::geom_kernel::Topo { category, corners, faces };
        js_sys::Float64Array::from(self.inner.quality_block(&t, stride, connectivity, count).as_slice())
    }

    #[wasm_bindgen(js_name = sizeBlock)]
    pub fn size_block(
        &mut self,
        category: u32,
        corners: usize,
        faces: &[i32],
        stride: usize,
        connectivity: &[i32],
        count: usize,
    ) -> js_sys::Float64Array {
        let t = crate::geom_kernel::Topo { category, corners, faces };
        js_sys::Float64Array::from(self.inner.size_block(&t, stride, connectivity, count).as_slice())
    }

    pub fn gradation(&self) -> js_sys::Float64Array {
        js_sys::Float64Array::from(self.inner.gradation().as_slice())
    }

    #[wasm_bindgen(js_name = nodalHByPosition)]
    pub fn nodal_h_by_position(&self) -> js_sys::Float64Array {
        js_sys::Float64Array::from(self.inner.nodal_h_by_position().as_slice())
    }
}

/// Boundary triangles behind the STL/OBJ/PLY writers (roadmap item 87, Phase 3d).
#[wasm_bindgen]
pub struct WasmSurfaceTris {
    inner: crate::surface_tris::SurfaceTris,
}

#[wasm_bindgen]
impl WasmSurfaceTris {
    #[wasm_bindgen(constructor)]
    pub fn new(node_ids: &[i32]) -> WasmSurfaceTris {
        WasmSurfaceTris { inner: crate::surface_tris::SurfaceTris::new(node_ids) }
    }

    #[wasm_bindgen(js_name = addBlock)]
    pub fn add_block(&mut self, volume: bool, corners: usize, faces: &[i32], stride: usize, connectivity: &[i32], count: usize) {
        self.inner.add_block(volume, corners, faces, stride, connectivity, count);
    }

    pub fn finish(&self, volume_only: bool) -> js_sys::Uint32Array {
        js_sys::Uint32Array::from(self.inner.finish(volume_only).as_slice())
    }
}

/// Surface-defect walk behind `surfaceDefects.ts` (roadmap item 87, Phase 3d).
#[wasm_bindgen]
pub struct WasmSurfaceDefects {
    inner: crate::surface_defects::SurfaceDefects,
}

#[wasm_bindgen]
impl WasmSurfaceDefects {
    #[wasm_bindgen(constructor)]
    pub fn new(node_ids: &[i32], coords: &[f32]) -> WasmSurfaceDefects {
        WasmSurfaceDefects { inner: crate::surface_defects::SurfaceDefects::new(node_ids, coords) }
    }

    #[wasm_bindgen(js_name = addBlock)]
    pub fn add_block(&mut self, corners: usize, stride: usize, connectivity: &[i32], count: usize) {
        self.inner.add_block(corners, stride, connectivity, count);
    }

    #[wasm_bindgen(js_name = faceCount)]
    pub fn face_count(&self) -> usize {
        self.inner.face_count()
    }

    #[wasm_bindgen(js_name = boundaryEdges)]
    pub fn boundary_edges(&self) -> js_sys::Int32Array {
        js_sys::Int32Array::from(self.inner.boundary_edges().as_slice())
    }

    #[wasm_bindgen(js_name = nonManifoldEdges)]
    pub fn non_manifold_edges(&self) -> js_sys::Int32Array {
        js_sys::Int32Array::from(self.inner.non_manifold_edges().as_slice())
    }

    #[wasm_bindgen(js_name = inconsistentFaces)]
    pub fn inconsistent_faces(&self) -> js_sys::Uint32Array {
        js_sys::Uint32Array::from(self.inner.inconsistent_faces().as_slice())
    }

    #[wasm_bindgen(js_name = degenerateFaces)]
    pub fn degenerate_faces(&self) -> js_sys::Uint32Array {
        js_sys::Uint32Array::from(self.inner.degenerate_faces().as_slice())
    }
}

/// OBJ/PLY writer builder (roadmap item 87, OBJ+PLY writer phase): meta JSON
/// in the constructor (blocks pre-classified by TS, PLY scalar field names),
/// bulk arrays streamed in call order, boundary triangles set in bulk.
#[wasm_bindgen]
pub struct WasmObjPlyWriter {
    inner: crate::objply_writer::ObjPlyWriter,
}

#[wasm_bindgen]
impl WasmObjPlyWriter {
    #[wasm_bindgen(constructor)]
    pub fn new(meta_json: String) -> Result<WasmObjPlyWriter, JsValue> {
        let meta: serde_json::Value =
            serde_json::from_str(&meta_json).map_err(|e| JsValue::from_str(&e.to_string()))?;
        let node_count = meta["nodeCount"].as_u64().unwrap_or(0) as usize;
        let mut blocks_meta = Vec::new();
        if let Some(arr) = meta["blocks"].as_array() {
            for b in arr {
                blocks_meta.push(crate::objply_writer::BlockMeta {
                    category: b["category"].as_str().unwrap_or("unknown").to_string(),
                    corners: b["corners"].as_u64().unwrap_or(0) as usize,
                    name: b["name"].as_str().unwrap_or("").to_string(),
                    stride: b["stride"].as_u64().unwrap_or(0) as usize,
                    count: b["count"].as_u64().unwrap_or(0) as usize,
                });
            }
        }
        let mut field_names = Vec::new();
        if let Some(arr) = meta["fields"].as_array() {
            for f in arr {
                field_names.push(f.as_str().unwrap_or("field").to_string());
            }
        }
        Ok(WasmObjPlyWriter {
            inner: crate::objply_writer::ObjPlyWriter {
                node_count,
                blocks_meta,
                field_names,
                node_ids: Vec::new(),
                coords: Vec::new(),
                blocks_conn: Vec::new(),
                fields: Vec::new(),
                boundary_tris: Vec::new(),
            },
        })
    }

    #[wasm_bindgen(js_name = setNodes)]
    pub fn set_nodes(&mut self, node_ids: &[i32], coords: &[f32]) {
        self.inner.node_ids = node_ids.to_vec();
        self.inner.coords = coords.to_vec();
    }

    #[wasm_bindgen(js_name = addBlock)]
    pub fn add_block(&mut self, connectivity: &[i32]) {
        self.inner.blocks_conn.push(connectivity.to_vec());
    }

    #[wasm_bindgen(js_name = addField)]
    pub fn add_field(&mut self, ids: &[i32], values: &[f64]) {
        self.inner.fields.push(crate::vtk_writer::FieldDataIn {
            ids: ids.to_vec(),
            values: values.to_vec(),
        });
    }

    #[wasm_bindgen(js_name = setBoundaryTris)]
    pub fn set_boundary_tris(&mut self, tris: &[i32]) {
        self.inner.boundary_tris = tris.to_vec();
    }

    #[wasm_bindgen(js_name = buildObj)]
    pub fn build_obj(&self) -> String {
        self.inner.build_obj()
    }

    #[wasm_bindgen(js_name = buildPly)]
    pub fn build_ply(&self) -> String {
        self.inner.build_ply()
    }
}

/// Isosurface extractor builder (roadmap item 87, isoSurface phase): meta
/// JSON in the constructor (iso value, field components, block types),
/// bulk arrays streamed in call order, `finish()` runs the contouring.
#[wasm_bindgen]
pub struct WasmIsoExtractor {
    inner: crate::iso::IsoExtractor,
}

#[wasm_bindgen]
impl WasmIsoExtractor {
    #[wasm_bindgen(constructor)]
    pub fn new(meta_json: String) -> Result<WasmIsoExtractor, JsValue> {
        let meta: serde_json::Value =
            serde_json::from_str(&meta_json).map_err(|e| JsValue::from_str(&e.to_string()))?;
        let iso_value = meta["isoValue"].as_f64().unwrap_or(0.0);
        let components = meta["components"].as_u64().unwrap_or(1) as usize;
        let mut blocks_meta = Vec::new();
        if let Some(arr) = meta["blocks"].as_array() {
            for b in arr {
                blocks_meta.push(crate::iso::BlockMeta {
                    vtk_cell_type: b["vtkCellType"].as_u64().map(|v| v as u32),
                    stride: b["stride"].as_u64().unwrap_or(0) as usize,
                    count: b["count"].as_u64().unwrap_or(0) as usize,
                });
            }
        }
        Ok(WasmIsoExtractor {
            inner: crate::iso::IsoExtractor {
                iso_value,
                components,
                blocks_meta,
                node_ids: Vec::new(),
                coords: Vec::new(),
                blocks_conn: Vec::new(),
                field_ids: Vec::new(),
                field_values: Vec::new(),
                result: None,
            },
        })
    }

    #[wasm_bindgen(js_name = setNodes)]
    pub fn set_nodes(&mut self, node_ids: &[i32], coords: &[f32]) {
        self.inner.node_ids = node_ids.to_vec();
        self.inner.coords = coords.to_vec();
    }

    #[wasm_bindgen(js_name = addBlock)]
    pub fn add_block(&mut self, connectivity: &[i32]) {
        self.inner.blocks_conn.push(connectivity.to_vec());
    }

    #[wasm_bindgen(js_name = setField)]
    pub fn set_field(&mut self, ids: &[i32], values: &[f64]) {
        self.inner.field_ids = ids.to_vec();
        self.inner.field_values = values.to_vec();
    }

    #[wasm_bindgen(js_name = finish)]
    pub fn finish(&mut self) {
        self.inner.finish();
    }

    #[wasm_bindgen(js_name = points)]
    pub fn points(&self) -> js_sys::Float32Array {
        match &self.inner.result {
            Some(r) => js_sys::Float32Array::from(r.points.as_slice()),
            None => js_sys::Float32Array::new_with_length(0),
        }
    }

    #[wasm_bindgen(js_name = triangles)]
    pub fn triangles(&self) -> js_sys::Uint32Array {
        match &self.inner.result {
            Some(r) => js_sys::Uint32Array::from(r.triangles.as_slice()),
            None => js_sys::Uint32Array::new_with_length(0),
        }
    }

    #[wasm_bindgen(js_name = lines)]
    pub fn lines(&self) -> js_sys::Uint32Array {
        match &self.inner.result {
            Some(r) => js_sys::Uint32Array::from(r.lines.as_slice()),
            None => js_sys::Uint32Array::new_with_length(0),
        }
    }

    #[wasm_bindgen(js_name = is2d)]
    pub fn is_2d(&self) -> bool {
        self.inner.result.as_ref().map(|r| r.is_2d).unwrap_or(false)
    }
}

/// Display-geometry builder, linear path (roadmap item 87, display phase):
/// meta JSON in the constructor, bulk cells/scalars streamed in, `finish()`
/// runs the weld/routing/boundary pass. Curved builds never reach here.
#[wasm_bindgen]
pub struct WasmDisplayBuilder {
    inner: crate::display::DisplayBuilder,
}

#[wasm_bindgen]
impl WasmDisplayBuilder {
    #[wasm_bindgen(constructor)]
    pub fn new(meta_json: String) -> Result<WasmDisplayBuilder, JsValue> {
        let meta: serde_json::Value =
            serde_json::from_str(&meta_json).map_err(|e| JsValue::from_str(&e.to_string()))?;
        Ok(WasmDisplayBuilder {
            inner: crate::display::DisplayBuilder {
                want_pick_maps: meta["wantPickMaps"].as_bool().unwrap_or(false),
                has_point_scalars: meta["hasPointScalars"].as_bool().unwrap_or(false),
                has_cell_scalars: meta["hasCellScalars"].as_bool().unwrap_or(false),
                curved_level: meta["curvedLevel"].as_f64(),
                node_ids: Vec::new(),
                coords: Vec::new(),
                cell_types: Vec::new(),
                cell_counts: Vec::new(),
                cell_entities: Vec::new(),
                flat_conn: Vec::new(),
                point_scalars_bulk: Vec::new(),
                cell_scalars_bulk: Vec::new(),
                result: None,
            },
        })
    }

    #[wasm_bindgen(js_name = setNodes)]
    pub fn set_nodes(&mut self, node_ids: &[i32], coords: &[f32]) {
        self.inner.node_ids = node_ids.to_vec();
        self.inner.coords = coords.to_vec();
    }

    #[wasm_bindgen(js_name = setCells)]
    pub fn set_cells(
        &mut self,
        types: &[i32],
        counts: &[i32],
        entity_ids: &[i32],
        flat_conn: &[i32],
    ) {
        self.inner.cell_types = types.to_vec();
        self.inner.cell_counts = counts.to_vec();
        self.inner.cell_entities = entity_ids.to_vec();
        self.inner.flat_conn = flat_conn.to_vec();
    }

    #[wasm_bindgen(js_name = setPointScalars)]
    pub fn set_point_scalars(&mut self, values: &[f64]) {
        self.inner.point_scalars_bulk = values.to_vec();
    }

    #[wasm_bindgen(js_name = setCellScalars)]
    pub fn set_cell_scalars(&mut self, values: &[f64]) {
        self.inner.cell_scalars_bulk = values.to_vec();
    }

    #[wasm_bindgen(js_name = finish)]
    pub fn finish(&mut self) {
        self.inner.run();
    }

    #[wasm_bindgen(js_name = isNull)]
    pub fn is_null(&self) -> bool {
        self.inner.result.as_ref().map(|r| r.is_null).unwrap_or(true)
    }

    #[wasm_bindgen(js_name = points)]
    pub fn points(&self) -> js_sys::Float32Array {
        match &self.inner.result {
            Some(r) => js_sys::Float32Array::from(r.points.as_slice()),
            None => js_sys::Float32Array::new_with_length(0),
        }
    }

    #[wasm_bindgen(js_name = polys)]
    pub fn polys(&self) -> js_sys::Uint32Array {
        match &self.inner.result {
            Some(r) => js_sys::Uint32Array::from(r.polys.as_slice()),
            None => js_sys::Uint32Array::new_with_length(0),
        }
    }

    #[wasm_bindgen(js_name = lines)]
    pub fn lines(&self) -> js_sys::Uint32Array {
        match &self.inner.result {
            Some(r) => js_sys::Uint32Array::from(r.lines.as_slice()),
            None => js_sys::Uint32Array::new_with_length(0),
        }
    }

    #[wasm_bindgen(js_name = verts)]
    pub fn verts(&self) -> js_sys::Uint32Array {
        match &self.inner.result {
            Some(r) => js_sys::Uint32Array::from(r.verts.as_slice()),
            None => js_sys::Uint32Array::new_with_length(0),
        }
    }

    #[wasm_bindgen(js_name = pointScalars)]
    pub fn point_scalars(&self) -> js_sys::Float32Array {
        match &self.inner.result {
            Some(r) => js_sys::Float32Array::from(
                r.point_scalars.iter().map(|&v| v as f32).collect::<Vec<_>>().as_slice(),
            ),
            None => js_sys::Float32Array::new_with_length(0),
        }
    }

    #[wasm_bindgen(js_name = cellScalars)]
    pub fn cell_scalars(&self) -> js_sys::Float32Array {
        match &self.inner.result {
            Some(r) => js_sys::Float32Array::from(
                r.cell_scalars.iter().map(|&v| v as f32).collect::<Vec<_>>().as_slice(),
            ),
            None => js_sys::Float32Array::new_with_length(0),
        }
    }

    #[wasm_bindgen(js_name = pointGlobalIds)]
    pub fn point_global_ids(&self) -> js_sys::Int32Array {
        match &self.inner.result {
            Some(r) => js_sys::Int32Array::from(r.point_global_ids.as_slice()),
            None => js_sys::Int32Array::new_with_length(0),
        }
    }

    #[wasm_bindgen(js_name = cellEntityIds)]
    pub fn cell_entity_ids(&self) -> js_sys::Int32Array {
        match &self.inner.result {
            Some(r) => js_sys::Int32Array::from(r.cell_entity_ids.as_slice()),
            None => js_sys::Int32Array::new_with_length(0),
        }
    }
}

/// Cell-layout builder (roadmap item 87, flat-layout phase): the
/// `buildCellLayout` walk behind `modelToMeshio`, in Rust, exposed as flat
/// typed arrays so TS consumers can group/fill connectivity without
/// materializing per-cell objects. Meta JSON carries per-block kind
/// (KIND_ORDER index), VTK type, stride, count and name; bulk node ids and
/// per-block (entityIds, connectivity) stream in original block order;
/// `finish()` runs the shared `build_layout`.
#[wasm_bindgen]
pub struct WasmLayoutBuilder {
    names: Vec<String>,
    blocks_meta: Vec<crate::vtk_writer::BlockMeta>,
    node_ids: Vec<i32>,
    blocks: Vec<crate::vtk_writer::BlockData>,
    layout: Option<crate::vtk_writer::CellLayout>,
    skipped: usize,
    diagnostics: Vec<String>,
}

#[wasm_bindgen]
impl WasmLayoutBuilder {
    #[wasm_bindgen(constructor)]
    pub fn new(meta_json: String) -> Result<WasmLayoutBuilder, JsValue> {
        let meta: serde_json::Value =
            serde_json::from_str(&meta_json).map_err(|e| JsValue::from_str(&e.to_string()))?;
        let mut names = Vec::new();
        let mut blocks_meta = Vec::new();
        if let Some(arr) = meta["blocks"].as_array() {
            for b in arr {
                names.push(b["name"].as_str().unwrap_or("").to_string());
                blocks_meta.push(crate::vtk_writer::BlockMeta {
                    kind: b["kind"].as_i64().unwrap_or(0) as i32,
                    vtk_cell_type: b["vtkCellType"].as_u64().map(|v| v as u32),
                    stride: b["stride"].as_u64().unwrap_or(0) as usize,
                    count: b["count"].as_u64().unwrap_or(0) as usize,
                });
            }
        }
        Ok(WasmLayoutBuilder {
            names,
            blocks_meta,
            node_ids: Vec::new(),
            blocks: Vec::new(),
            layout: None,
            skipped: 0,
            diagnostics: Vec::new(),
        })
    }

    #[wasm_bindgen(js_name = setNodes)]
    pub fn set_nodes(&mut self, node_ids: &[i32]) {
        self.node_ids = node_ids.to_vec();
    }

    #[wasm_bindgen(js_name = addBlock)]
    pub fn add_block(&mut self, entity_ids: &[i32], connectivity: &[i32]) {
        self.blocks.push(crate::vtk_writer::BlockData {
            entity_ids: entity_ids.to_vec(),
            connectivity: connectivity.to_vec(),
        });
    }

    #[wasm_bindgen(js_name = finish)]
    pub fn finish(&mut self) {
        if self.layout.is_some() {
            return;
        }
        let mut order: Vec<usize> = (0..self.blocks_meta.len()).collect();
        order.sort_by_key(|&bi| self.blocks_meta[bi].kind);
        let mut skipped = 0usize;
        let mut attempted = 0usize;
        for &bi in &order {
            let meta = &self.blocks_meta[bi];
            if meta.vtk_cell_type.is_none() {
                skipped += meta.count;
                self.diagnostics.push(format!(
                    "Block \"{}\" has no VTK cell type; {} cell(s) skipped.",
                    self.names[bi], meta.count
                ));
            } else {
                attempted += meta.count;
            }
        }
        let layout = crate::vtk_writer::build_layout(&self.node_ids, &self.blocks_meta, &self.blocks);
        skipped += attempted - layout.cells.len();
        self.skipped = skipped;
        self.layout = Some(layout);
    }

    #[wasm_bindgen(js_name = metaJson)]
    pub fn meta_json(&self) -> String {
        let diags: Vec<serde_json::Value> = self
            .diagnostics
            .iter()
            .map(|m| serde_json::json!({ "line": 0, "message": m }))
            .collect();
        serde_json::json!({ "skipped": self.skipped, "diagnostics": diags }).to_string()
    }

    #[wasm_bindgen(js_name = cellTypes)]
    pub fn cell_types(&self) -> js_sys::Uint32Array {
        match &self.layout {
            Some(l) => js_sys::Uint32Array::from(l.cells.iter().map(|c| c.ty).collect::<Vec<_>>().as_slice()),
            None => js_sys::Uint32Array::new_with_length(0),
        }
    }

    #[wasm_bindgen(js_name = cellBlockIndex)]
    pub fn cell_block_index(&self) -> js_sys::Int32Array {
        match &self.layout {
            Some(l) => js_sys::Int32Array::from(l.cells.iter().map(|c| c.block_index as i32).collect::<Vec<_>>().as_slice()),
            None => js_sys::Int32Array::new_with_length(0),
        }
    }

    #[wasm_bindgen(js_name = cellOffsets)]
    pub fn cell_offsets(&self) -> js_sys::Uint32Array {
        match &self.layout {
            Some(l) => {
                let mut offs = Vec::with_capacity(l.cells.len() + 1);
                let mut acc = 0u32;
                offs.push(0);
                for c in &l.cells {
                    acc += c.nodes.len() as u32;
                    offs.push(acc);
                }
                js_sys::Uint32Array::from(offs.as_slice())
            }
            None => js_sys::Uint32Array::new_with_length(0),
        }
    }

    #[wasm_bindgen(js_name = cellNodes)]
    pub fn cell_nodes(&self) -> js_sys::Uint32Array {
        match &self.layout {
            Some(l) => {
                let total: usize = l.cells.iter().map(|c| c.nodes.len()).sum();
                let mut out = Vec::with_capacity(total);
                for c in &l.cells {
                    out.extend(c.nodes.iter().map(|&n| n as u32));
                }
                js_sys::Uint32Array::from(out.as_slice())
            }
            None => js_sys::Uint32Array::new_with_length(0),
        }
    }

    #[wasm_bindgen(js_name = elementMapIds)]
    pub fn element_map_ids(&self) -> js_sys::Int32Array {
        sorted_map_ids(&self.layout, 0)
    }

    #[wasm_bindgen(js_name = elementMapCells)]
    pub fn element_map_cells(&self) -> js_sys::Int32Array {
        sorted_map_cells(&self.layout, 0)
    }

    #[wasm_bindgen(js_name = conditionMapIds)]
    pub fn condition_map_ids(&self) -> js_sys::Int32Array {
        sorted_map_ids(&self.layout, 1)
    }

    #[wasm_bindgen(js_name = conditionMapCells)]
    pub fn condition_map_cells(&self) -> js_sys::Int32Array {
        sorted_map_cells(&self.layout, 1)
    }

    #[wasm_bindgen(js_name = geometryMapIds)]
    pub fn geometry_map_ids(&self) -> js_sys::Int32Array {
        sorted_map_ids(&self.layout, 2)
    }

    #[wasm_bindgen(js_name = geometryMapCells)]
    pub fn geometry_map_cells(&self) -> js_sys::Int32Array {
        sorted_map_cells(&self.layout, 2)
    }
}

fn sorted_map_ids(layout: &Option<crate::vtk_writer::CellLayout>, which: u8) -> js_sys::Int32Array {
    match layout {
        Some(l) => {
            let m = match which {
                0 => &l.element_to_cell,
                1 => &l.condition_to_cell,
                _ => &l.geometry_to_cell,
            };
            let mut pairs: Vec<(&i32, &usize)> = m.iter().collect();
            pairs.sort_by_key(|&(_, &c)| c);
            js_sys::Int32Array::from(pairs.iter().map(|(id, _)| **id).collect::<Vec<_>>().as_slice())
        }
        None => js_sys::Int32Array::new_with_length(0),
    }
}

fn sorted_map_cells(layout: &Option<crate::vtk_writer::CellLayout>, which: u8) -> js_sys::Int32Array {
    match layout {
        Some(l) => {
            let m = match which {
                0 => &l.element_to_cell,
                1 => &l.condition_to_cell,
                _ => &l.geometry_to_cell,
            };
            let mut pairs: Vec<(&i32, &usize)> = m.iter().collect();
            pairs.sort_by_key(|&(_, &c)| c);
            js_sys::Int32Array::from(pairs.iter().map(|(_, c)| **c as i32).collect::<Vec<_>>().as_slice())
        }
        None => js_sys::Int32Array::new_with_length(0),
    }
}


/// Screen-space label picker (roadmap item 60): holds the point coordinates
/// once and projects/occludes/declutters them in one bulk call.
#[wasm_bindgen]
pub struct WasmLabelPicker {
    inner: crate::labels::LabelPicker,
}

#[wasm_bindgen]
pub struct WasmLabelPickResult {
    inner: crate::labels::PickResult,
}

#[wasm_bindgen]
impl WasmLabelPickResult {
    #[wasm_bindgen(js_name = indices)]
    pub fn indices(&self) -> js_sys::Uint32Array {
        js_sys::Uint32Array::from(self.inner.indices.as_slice())
    }
    #[wasm_bindgen(js_name = xs)]
    pub fn xs(&self) -> js_sys::Float32Array {
        js_sys::Float32Array::from(self.inner.xs.as_slice())
    }
    #[wasm_bindgen(js_name = ys)]
    pub fn ys(&self) -> js_sys::Float32Array {
        js_sys::Float32Array::from(self.inner.ys.as_slice())
    }
    #[wasm_bindgen(js_name = occluded)]
    pub fn occluded(&self) -> u32 {
        self.inner.occluded
    }
}

#[wasm_bindgen]
impl WasmLabelPicker {
    #[wasm_bindgen(constructor)]
    pub fn new(points: &[f32]) -> WasmLabelPicker {
        WasmLabelPicker { inner: crate::labels::LabelPicker::new(points) }
    }

    /// Allocates the point buffer upfront so chunks can be appended during the
    /// incremental centroid build, avoiding one large copy in a label pass.
    #[wasm_bindgen(js_name = withCapacity)]
    pub fn with_capacity(capacity: usize) -> WasmLabelPicker {
        WasmLabelPicker { inner: crate::labels::LabelPicker::with_capacity(capacity) }
    }

    #[wasm_bindgen(js_name = appendPoints)]
    pub fn append_points(&mut self, values: &[f32]) {
        self.inner.append(values);
    }

    #[allow(clippy::too_many_arguments)]
    #[wasm_bindgen(js_name = pick)]
    pub fn pick(
        &self,
        matrix: &[f64],
        left: f64,
        top: f64,
        width: f64,
        height: f64,
        max_labels: usize,
        cell: f64,
        nearest_first: bool,
        texels: &[u8],
        depth_width: usize,
        depth_height: usize,
        depth_scale: f64,
        depth_css_height: f64,
        eps: f64,
    ) -> WasmLabelPickResult {
        WasmLabelPickResult {
            inner: self.inner.pick(
                matrix, left, top, width, height, max_labels, cell, nearest_first, texels,
                depth_width, depth_height, depth_scale, depth_css_height, eps,
            ),
        }
    }
}

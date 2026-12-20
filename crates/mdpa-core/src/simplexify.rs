//! Simplexification of mixed cell blocks (hex->6 tets, wedge->3, pyramid->2,
//! quad->2 tris), mirroring `src/parser/simplexify.ts`.

use wasm_bindgen::prelude::*;
use crate::fxhash::FxHashMap;

static TRI_TRIS: &[[u8; 3]] = &[[0, 1, 2]];
static QUAD_TRIS: &[[u8; 3]] = &[[0, 1, 2], [0, 2, 3]];
static TET_TETS: &[[u8; 4]] = &[[0, 1, 2, 3]];
static PYRAMID_TETS: &[[u8; 4]] = &[[0, 1, 2, 4], [0, 2, 3, 4]];
static WEDGE_TETS: &[[u8; 4]] = &[[0, 1, 2, 3], [1, 2, 3, 4], [2, 3, 4, 5]];
static HEX_TETS: &[[u8; 4]] = &[
    [0, 1, 2, 6], [0, 2, 3, 6], [0, 3, 7, 6],
    [0, 7, 4, 6], [0, 4, 5, 6], [0, 5, 1, 6],
];

enum Simplices {
    Tris(&'static [[u8; 3]]),
    Tets(&'static [[u8; 4]]),
}

struct DecompInfo {
    /// Target VTK cell type: TRIANGLE (5) or TETRA (10).
    target_type: i32,
    corners: usize,
    simplices: Simplices,
}

fn decomp(vtk_type: i32) -> Option<DecompInfo> {
    let tris = |t: &'static [[u8; 3]]| Some(DecompInfo { target_type: 5, corners: 3, simplices: Simplices::Tris(t) });
    let tets = |t: &'static [[u8; 4]]| Some(DecompInfo { target_type: 10, corners: 4, simplices: Simplices::Tets(t) });
    match vtk_type {
        5 | 22 => tris(TRI_TRIS),
        9 | 23 | 28 => tris(QUAD_TRIS),
        10 | 24 => tets(TET_TETS),
        14 | 27 => tets(PYRAMID_TETS),
        13 | 26 => tets(WEDGE_TETS),
        12 | 25 | 29 => tets(HEX_TETS),
        _ => None,
    }
}

impl Simplices {
    fn len(&self) -> usize {
        match self {
            Simplices::Tris(t) => t.len(),
            Simplices::Tets(t) => t.len(),
        }
    }
    #[inline]
    fn get(&self, s: usize, k: usize) -> usize {
        match self {
            Simplices::Tris(t) => t[s][k] as usize,
            Simplices::Tets(t) => t[s][k] as usize,
        }
    }
}

/// Bump the trailing node-count token: Element3D8N -> Element3D4N.
fn rename_to_node_count(name: &str, new_count: usize) -> String {
    let bytes = name.as_bytes();
    if bytes.is_empty() { return name.to_string(); }
    let (digit_end, preserve_n) = if bytes[bytes.len() - 1] == b'N' {
        (bytes.len() - 1, true)
    } else {
        (bytes.len(), false)
    };
    let mut start = digit_end;
    while start > 0 && bytes[start - 1].is_ascii_digit() {
        start -= 1;
    }
    if start == digit_end {
        return name.to_string();
    }
    let mut out = String::with_capacity(name.len());
    out.push_str(&name[..start]);
    out.push_str(&new_count.to_string());
    if preserve_n { out.push('N'); }
    out
}

#[derive(Clone)]
struct BlockMeta {
    kind: usize,
    name: String,
    vtk_cell_type: Option<i32>,
    count: usize,
    stride: usize,
    has_properties: bool,
}

#[derive(Clone, Copy)]
struct ChildRange {
    first_minted: i32,
    extra: u32,
}

struct OutMeta {
    skipped: bool,
    kind: usize,
    name: String,
    vtk_cell_type: Option<i32>,
    count: usize,
    stride: usize,
    has_properties: bool,
}

enum OutputBlock {
    Skipped(OutMeta),
    Converted {
        meta: OutMeta,
        entity_ids: Vec<i32>,
        property_ids: Option<Vec<i32>>,
        connectivity: Vec<i32>,
    },
}

impl OutputBlock {
    fn meta(&self) -> &OutMeta {
        match self {
            OutputBlock::Skipped(m) => m,
            OutputBlock::Converted { meta, .. } => meta,
        }
    }
}

#[wasm_bindgen]
pub struct WasmSimplexify {
    blocks: Vec<BlockMeta>,
    next_id: i64,
    split_cells: u64,
    produced_simplices: u64,
    children: [FxHashMap<i32, ChildRange>; 3],
    outputs: Vec<OutputBlock>,
    fields: Vec<(Vec<i32>, Vec<f64>)>,
}

#[wasm_bindgen]
impl WasmSimplexify {
    #[wasm_bindgen(constructor)]
    pub fn new(meta_json: String) -> Result<WasmSimplexify, JsValue> {
        let meta: serde_json::Value =
            serde_json::from_str(&meta_json).map_err(|e| JsValue::from_str(&e.to_string()))?;
        let next_id = meta["nextIdStart"].as_i64().unwrap_or(1);
        let mut blocks = Vec::new();
        if let Some(arr) = meta["blocks"].as_array() {
            for b in arr {
                let kind = b["kind"].as_u64().unwrap_or(0) as usize;
                let name = b["name"].as_str().unwrap_or("").to_string();
                let vtk_cell_type = if b["vtkCellType"].is_null() {
                    None
                } else {
                    b["vtkCellType"].as_i64().map(|v| v as i32)
                };
                let count = b["count"].as_u64().unwrap_or(0) as usize;
                let stride = b["stride"].as_u64().unwrap_or(0) as usize;
                let has_properties = b["hasProperties"].as_bool().unwrap_or(false);
                blocks.push(BlockMeta { kind, name, vtk_cell_type, count, stride, has_properties });
            }
        }
        Ok(WasmSimplexify {
            blocks,
            next_id,
            split_cells: 0,
            produced_simplices: 0,
            children: [FxHashMap::default(), FxHashMap::default(), FxHashMap::default()],
            outputs: Vec::new(),
            fields: Vec::new(),
        })
    }

    #[wasm_bindgen(js_name = addBlock)]
    pub fn add_block(
        &mut self,
        index: usize,
        entity_ids: &[i32],
        property_ids: &[i32],
        connectivity: &[i32],
    ) {
        let Some(block) = self.blocks.get(index).cloned() else { return; };
        let info = block.vtk_cell_type.and_then(decomp);
        let Some(info) = info else {
            self.outputs.push(OutputBlock::Skipped(OutMeta {
                skipped: true,
                kind: block.kind,
                name: block.name,
                vtk_cell_type: block.vtk_cell_type,
                count: block.count,
                stride: block.stride,
                has_properties: block.has_properties,
            }));
            return;
        };
        let per_cell = info.simplices.len();
        let corners = info.corners;
        let out_count = block.count * per_cell;
        let mut out_entity_ids = vec![0i32; out_count];
        let mut out_property_ids = if block.has_properties {
            Some(vec![0i32; out_count])
        } else {
            None
        };
        let mut out_connectivity = vec![0i32; out_count * corners];
        let kind = block.kind;
        let stride = block.stride;
        for c in 0..block.count {
            let parent_id = entity_ids.get(c).copied().unwrap_or(0);
            let start_minted = self.next_id;
            if per_cell > 1 {
                self.next_id += per_cell as i64 - 1;
            }
            for s in 0..per_cell {
                let child_id = if s == 0 {
                    parent_id
                } else {
                    (start_minted + (s as i64 - 1)) as i32
                };
                let out = c * per_cell + s;
                out_entity_ids[out] = child_id;
                if let Some(props) = &mut out_property_ids {
                    props[out] = property_ids.get(c).copied().unwrap_or(0);
                }
                let out_conn_base = out * corners;
                for k in 0..corners {
                    let local = info.simplices.get(s, k);
                    let src = c * stride + local;
                    out_connectivity[out_conn_base + k] =
                        connectivity.get(src).copied().unwrap_or(0);
                }
            }
            if kind < 3 {
                let range = if per_cell > 1 {
                    ChildRange {
                        first_minted: start_minted as i32,
                        extra: (per_cell - 1) as u32,
                    }
                } else {
                    ChildRange { first_minted: 0, extra: 0 }
                };
                self.children[kind].insert(parent_id, range);
            }
        }
        if per_cell > 1 {
            self.split_cells += block.count as u64;
        }
        self.produced_simplices += out_count as u64;
        self.outputs.push(OutputBlock::Converted {
            meta: OutMeta {
                skipped: false,
                kind,
                name: rename_to_node_count(&block.name, corners),
                vtk_cell_type: Some(info.target_type),
                count: out_count,
                stride: corners,
                has_properties: block.has_properties,
            },
            entity_ids: out_entity_ids,
            property_ids: out_property_ids,
            connectivity: out_connectivity,
        });
    }

    #[wasm_bindgen(js_name = splitCells)]
    pub fn split_cells(&self) -> u32 {
        self.split_cells as u32
    }

    #[wasm_bindgen(js_name = producedSimplices)]
    pub fn produced_simplices(&self) -> u32 {
        self.produced_simplices as u32
    }

    #[wasm_bindgen(js_name = blockMetaJson)]
    pub fn block_meta_json(&self) -> String {
        let arr: Vec<serde_json::Value> = self.outputs.iter().map(|o| {
            let m = o.meta();
            serde_json::json!({
                "skipped": m.skipped,
                "kind": m.kind,
                "name": m.name,
                "vtkCellType": m.vtk_cell_type,
                "count": m.count,
                "stride": m.stride,
                "hasProperties": m.has_properties,
            })
        }).collect();
        serde_json::Value::Array(arr).to_string()
    }

    #[wasm_bindgen(js_name = skippedJson)]
    pub fn skipped_json(&self) -> String {
        let names: Vec<&str> = self.outputs.iter().filter_map(|o| match o {
            OutputBlock::Skipped(m) => Some(m.name.as_str()),
            _ => None,
        }).collect();
        serde_json::to_string(&names).unwrap_or_else(|_| "[]".to_string())
    }

    #[wasm_bindgen(js_name = blockEntityIds)]
    pub fn block_entity_ids(&self, index: usize) -> js_sys::Int32Array {
        match self.outputs.get(index) {
            Some(OutputBlock::Converted { entity_ids, .. }) => js_sys::Int32Array::from(entity_ids.as_slice()),
            _ => js_sys::Int32Array::new_with_length(0),
        }
    }

    #[wasm_bindgen(js_name = blockPropertyIds)]
    pub fn block_property_ids(&self, index: usize) -> js_sys::Int32Array {
        match self.outputs.get(index) {
            Some(OutputBlock::Converted { property_ids: Some(ids), .. }) => js_sys::Int32Array::from(ids.as_slice()),
            _ => js_sys::Int32Array::new_with_length(0),
        }
    }

    #[wasm_bindgen(js_name = blockConnectivity)]
    pub fn block_connectivity(&self, index: usize) -> js_sys::Int32Array {
        match self.outputs.get(index) {
            Some(OutputBlock::Converted { connectivity, .. }) => js_sys::Int32Array::from(connectivity.as_slice()),
            _ => js_sys::Int32Array::new_with_length(0),
        }
    }

    #[wasm_bindgen(js_name = replicateIds)]
    pub fn replicate_ids(&self, kind: u32, ids: &[i32]) -> js_sys::Int32Array {
        let mut out: Vec<i32> = Vec::with_capacity(ids.len());
        if (kind as usize) < 3 {
            let map = &self.children[kind as usize];
            for &id in ids {
                match map.get(&id) {
                    Some(r) => {
                        out.push(id);
                        for j in 0..r.extra {
                            out.push(r.first_minted.wrapping_add(j as i32));
                        }
                    }
                    None => out.push(id),
                }
            }
        } else {
            out.extend_from_slice(ids);
        }
        js_sys::Int32Array::from(out.as_slice())
    }

    #[wasm_bindgen(js_name = replicateField)]
    pub fn replicate_field(
        &mut self,
        kind: u32,
        components: usize,
        ids: &[i32],
        values: &[f64],
    ) -> u32 {
        let mut out_ids: Vec<i32> = Vec::with_capacity(ids.len());
        let mut out_values: Vec<f64> = Vec::with_capacity(ids.len().saturating_mul(components));
        let use_map = (kind as usize) < 2;
        let map = if use_map { Some(&self.children[kind as usize]) } else { None };
        for (i, &id) in ids.iter().enumerate() {
            let range = map.and_then(|m| m.get(&id).copied());
            let (extra, first_minted) = match range {
                Some(r) => (r.extra as usize, r.first_minted),
                None => (0, 0),
            };
            for j in 0..=extra {
                let child = if j == 0 { id } else { first_minted.wrapping_add((j - 1) as i32) };
                out_ids.push(child);
                for k in 0..components {
                    let v = values.get(i * components + k).copied().unwrap_or(f64::NAN);
                    out_values.push(v);
                }
            }
        }
        self.fields.push((out_ids, out_values));
        (self.fields.len() - 1) as u32
    }

    #[wasm_bindgen(js_name = fieldIds)]
    pub fn field_ids(&self, index: usize) -> js_sys::Int32Array {
        match self.fields.get(index) {
            Some((ids, _)) => js_sys::Int32Array::from(ids.as_slice()),
            None => js_sys::Int32Array::new_with_length(0),
        }
    }

    #[wasm_bindgen(js_name = fieldValues)]
    pub fn field_values(&self, index: usize) -> js_sys::Float64Array {
        match self.fields.get(index) {
            Some((_, values)) => js_sys::Float64Array::from(values.as_slice()),
            None => js_sys::Float64Array::new_with_length(0),
        }
    }
}

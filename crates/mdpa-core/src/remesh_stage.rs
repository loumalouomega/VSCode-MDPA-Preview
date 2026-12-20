//! MMG staging and local edge-size preparation mirrored from `stageModel` and
//! `localEdgeSizes` in `src/parser/remesh.ts` (roadmap item 87 follow-up).
//! Classifies blocks, reports dropped/unsupported cells, compacts referenced
//! nodes, builds per-entity SubModelPart membership signatures/refs, emits the
//! per-category typed connectivity/ref arrays and computes per-vertex mean
//! incident edge sizes. Host code retains the MMG invocation and model rebuild.

use crate::fxhash::{FxHashMap, NodeIndex};
use serde_json::json;
use std::cmp::Ordering;
use wasm_bindgen::prelude::*;

const CAT_STRIDE: [usize; 5] = [4, 3, 4, 2, 6]; // tets, tris, quads, edges, prisms

static CAT_EDGES: [&[(u8, u8)]; 5] = [
    &[(0, 1), (1, 2), (2, 0), (0, 3), (1, 3), (2, 3)], // tets
    &[(0, 1), (1, 2), (2, 0)],                         // tris
    &[(0, 1), (1, 2), (2, 3), (3, 0)],                 // quads
    &[(0, 1)],                                        // edges
    &[
        (0, 1), (1, 2), (2, 0), (3, 4), (4, 5), (5, 3), (0, 3), (1, 4), (2, 5),
    ], // prisms
];

const UNSUPPORTED_MSG: &str =
    "MMG remeshes linear tetrahedral, triangular (+quad) and edge meshes only";

#[derive(Clone, Debug, PartialEq, Eq, Hash)]
enum PathKey {
    Zero,
    One(u32),
    Two(u32, u32),
    Many(Vec<u32>),
}

struct RefEntry {
    ref_id: i32,
    block_index: usize,
    smp_paths: Vec<String>,
}

struct StagedBlock {
    cat: usize,
    block_kind: u8,
    block_index: usize,
    count: usize,
    stride: usize,
    entity_ids: Vec<i32>,
    connectivity: Vec<i32>,
}

fn cmp_utf16(a: &str, b: &str) -> Ordering {
    let mut ai = a.encode_utf16();
    let mut bi = b.encode_utf16();
    loop {
        match (ai.next(), bi.next()) {
            (None, None) => return Ordering::Equal,
            (None, Some(_)) => return Ordering::Less,
            (Some(_), None) => return Ordering::Greater,
            (Some(x), Some(y)) => {
                if x != y {
                    return x.cmp(&y);
                }
            }
        }
    }
}

fn hypot3(a: f64, b: f64, c: f64) -> f64 {
    let x = a.abs();
    let y = b.abs();
    let z = c.abs();
    if x.is_nan() || y.is_nan() || z.is_nan() {
        return f64::NAN;
    }
    let max = x.max(y).max(z);
    if max == f64::INFINITY {
        return f64::INFINITY;
    }
    if max == 0.0 {
        return 0.0;
    }
    let sx = x / max;
    let sy = y / max;
    let sz = z / max;
    max * (sx * sx + sy * sy + sz * sz).sqrt()
}

#[wasm_bindgen]
pub struct WasmRemeshStage {
    node_ids: Vec<i32>,
    src_coords: Vec<f32>,
    node_count: usize,
    diag: f64,
    choice: String,
    ref_base: i32,
    path_intern: FxHashMap<String, u32>,
    unique_paths: Vec<String>,
    single: [FxHashMap<i32, u32>; 3],
    multi: [FxHashMap<i32, Vec<u32>>; 3],
    staged_blocks: Vec<StagedBlock>,
    warnings: Vec<String>,
    block_counter: usize,
    error: Option<String>,
    finished: bool,
    report_json: String,
    out_coords: Vec<f64>,
    out_orig_ids: Vec<i32>,
    out_conn: [Vec<i32>; 5],
    out_refs: [Vec<i32>; 5],
    out_edge_sizes: Vec<f64>,
}

impl WasmRemeshStage {
    fn insert_member(&mut self, kind: usize, id: i32, path_id: u32) {
        if let Some(existing) = self.multi[kind].get_mut(&id) {
            existing.push(path_id);
            return;
        }
        if let Some(first) = self.single[kind].remove(&id) {
            self.multi[kind].insert(id, vec![first, path_id]);
        } else {
            self.single[kind].insert(id, path_id);
        }
    }

    fn finish_error(&mut self, msg: String) {
        self.report_json = json!({ "error": msg }).to_string();
    }
}

#[wasm_bindgen]
impl WasmRemeshStage {
    #[wasm_bindgen(constructor)]
    pub fn new(
        meta_json: String,
        node_ids: &[i32],
        coords: &[f32],
        diag: f64,
    ) -> Result<WasmRemeshStage, JsValue> {
        let meta: serde_json::Value =
            serde_json::from_str(&meta_json).map_err(|e| JsValue::from_str(&e.to_string()))?;
        let node_count = meta["nodeCount"]
            .as_u64()
            .unwrap_or(node_ids.len() as u64) as usize;
        let choice = meta["choice"].as_str().unwrap_or("auto").to_string();
        let ref_base = meta["refBase"].as_i64().unwrap_or(1) as i32;
        Ok(WasmRemeshStage {
            node_ids: node_ids.to_vec(),
            src_coords: coords.to_vec(),
            node_count,
            diag,
            choice,
            ref_base,
            path_intern: FxHashMap::default(),
            unique_paths: Vec::new(),
            single: std::array::from_fn(|_| FxHashMap::default()),
            multi: std::array::from_fn(|_| FxHashMap::default()),
            staged_blocks: Vec::new(),
            warnings: Vec::new(),
            block_counter: 0,
            error: None,
            finished: false,
            report_json: "{}".to_string(),
            out_coords: Vec::new(),
            out_orig_ids: Vec::new(),
            out_conn: std::array::from_fn(|_| Vec::new()),
            out_refs: std::array::from_fn(|_| Vec::new()),
            out_edge_sizes: Vec::new(),
        })
    }

    #[wasm_bindgen(js_name = addPart)]
    pub fn add_part(
        &mut self,
        path: &str,
        element_ids: &[i32],
        condition_ids: &[i32],
        geometry_ids: &[i32],
    ) {
        let path_id = if let Some(&id) = self.path_intern.get(path) {
            id
        } else {
            let id = self.unique_paths.len() as u32;
            self.unique_paths.push(path.to_string());
            self.path_intern.insert(path.to_string(), id);
            id
        };
        for &id in element_ids {
            self.insert_member(0, id, path_id);
        }
        for &id in condition_ids {
            self.insert_member(1, id, path_id);
        }
        for &id in geometry_ids {
            self.insert_member(2, id, path_id);
        }
    }

    #[wasm_bindgen(js_name = addBlock)]
    pub fn add_block(
        &mut self,
        kind: u8,
        name: &str,
        vtk_type: i32,
        count: usize,
        stride: usize,
        entity_ids: &[i32],
        connectivity: &[i32],
    ) {
        let block_index = self.block_counter;
        self.block_counter += 1;
        if self.error.is_some() {
            return;
        }
        let cat = match vtk_type {
            10 => Some(0usize), // tetra
            5 => Some(1),       // triangle
            9 => Some(2),       // quad
            3 => Some(3),       // line
            13 => Some(4),      // wedge
            _ => None,
        };
        if let Some(cat) = cat {
            if stride == CAT_STRIDE[cat] {
                self.staged_blocks.push(StagedBlock {
                    cat,
                    block_kind: kind.min(2),
                    block_index,
                    count,
                    stride,
                    entity_ids: entity_ids.to_vec(),
                    connectivity: connectivity.to_vec(),
                });
                return;
            }
        }
        if vtk_type == 1 {
            self.warnings.push(format!(
                "Dropped point block \"{}\" ({} vertex cell(s)).",
                name, count
            ));
        } else {
            self.error = Some(format!(
                "{} — block \"{}\" is not remeshable.",
                UNSUPPORTED_MSG, name
            ));
        }
    }

    #[wasm_bindgen(js_name = finish)]
    pub fn finish(&mut self) {
        if self.finished {
            return;
        }
        self.finished = true;
        if let Some(err) = self.error.take() {
            self.finish_error(err);
            return;
        }

        let mut n_tets = 0usize;
        let mut n_tris = 0usize;
        let mut n_quads = 0usize;
        let mut n_prisms = 0usize;
        for b in &self.staged_blocks {
            match b.cat {
                0 => n_tets += b.count,
                1 => n_tris += b.count,
                2 => n_quads += b.count,
                4 => n_prisms += b.count,
                _ => {}
            }
        }
        if n_tets + n_tris == 0 {
            self.finish_error(format!(
                "{} — the mesh has no tetrahedra or triangles.",
                UNSUPPORTED_MSG
            ));
            return;
        }

        let limit = self.node_count.min(self.node_ids.len());
        let node_index = NodeIndex::new(&self.node_ids[..limit]);
        let mut local_of_model = vec![0u32; limit];
        let mut local_of_extra: FxHashMap<i32, u32> = FxHashMap::default();
        let mut local_ids: Vec<i32> = Vec::new();
        let mut next_local = 0u32;
        for block in &self.staged_blocks {
            for &id in &block.connectivity {
                if let Some(m) = node_index.get(id) {
                    let idx = m as usize;
                    if idx < local_of_model.len() && local_of_model[idx] == 0 {
                        next_local += 1;
                        local_of_model[idx] = next_local;
                        local_ids.push(id);
                    }
                } else if !local_of_extra.contains_key(&id) {
                    next_local += 1;
                    local_of_extra.insert(id, next_local);
                    local_ids.push(id);
                }
            }
        }

        let np = local_ids.len();
        let mut coords = Vec::with_capacity(np.saturating_mul(3));
        let mut z_min = f64::INFINITY;
        let mut z_max = f64::NEG_INFINITY;
        for &id in &local_ids {
            let Some(m) = node_index.get(id) else {
                self.finish_error(format!(
                    "Node {} is referenced by a cell but not defined.",
                    id
                ));
                return;
            };
            let base = m as usize * 3;
            let x = self
                .src_coords
                .get(base)
                .copied()
                .map(|v| v as f64)
                .unwrap_or(f64::NAN);
            let y = self
                .src_coords
                .get(base + 1)
                .copied()
                .map(|v| v as f64)
                .unwrap_or(f64::NAN);
            let z = self
                .src_coords
                .get(base + 2)
                .copied()
                .map(|v| v as f64)
                .unwrap_or(f64::NAN);
            coords.push(x);
            coords.push(y);
            coords.push(z);
            if z < z_min {
                z_min = z;
            }
            if z > z_max {
                z_max = z;
            }
        }

        // Keep the JS Math.max(diag, 1) shape without Rust's NaN-dropping max.
        let max_diag = if self.diag.is_nan() {
            f64::NAN
        } else if self.diag > 1.0 {
            self.diag
        } else {
            1.0
        };
        let planar =
            n_tets == 0 && n_prisms == 0 && (z_max - z_min) <= max_diag * 1e-9;

        let kind = if self.choice == "auto" || self.choice.is_empty() {
            if n_tets > 0 {
                "mmg3d"
            } else if planar {
                "mmg2d"
            } else {
                "mmgs"
            }
        } else {
            self.choice.as_str()
        };
        if kind == "mmg3d" && n_tets == 0 {
            self.finish_error(
                "mmg3d needs a tetrahedral mesh — use the surface (mmgs) or planar (mmg2d) module."
                    .to_string(),
            );
            return;
        }
        if kind != "mmg3d" && n_tets > 0 {
            self.finish_error(
                "The mesh contains tetrahedra — only mmg3d can remesh it.".to_string(),
            );
            return;
        }
        if kind == "mmg2d" && !planar {
            self.finish_error(
                "mmg2d needs a planar mesh (all nodes on one z = const plane).".to_string(),
            );
            return;
        }
        if kind == "mmgs" && n_quads > 0 {
            self.finish_error(
                "mmgs remeshes triangle-only surfaces — quadrilaterals are not supported off-plane."
                    .to_string(),
            );
            return;
        }

        // Rank unique part paths by JS default UTF-16 string order, then sort
        // multi-path membership lists by path rank once.
        let path_count = self.unique_paths.len();
        let mut order: Vec<usize> = (0..path_count).collect();
        order.sort_by(|&a, &b| cmp_utf16(&self.unique_paths[a], &self.unique_paths[b]));
        let mut intern_rank = vec![0u32; path_count];
        for (rank, &idx) in order.iter().enumerate() {
            intern_rank[idx] = rank as u32;
        }
        for kind_idx in 0..3 {
            for list in self.multi[kind_idx].values_mut() {
                list.sort_by_key(|&p| intern_rank[p as usize]);
            }
        }

        let mut out_conn: [Vec<i32>; 5] = std::array::from_fn(|_| Vec::new());
        let mut out_refs: [Vec<i32>; 5] = std::array::from_fn(|_| Vec::new());
        let mut ref_map: FxHashMap<(usize, PathKey), i32> = FxHashMap::default();
        let mut ref_entries: Vec<RefEntry> = Vec::new();
        let mut next_ref = self.ref_base;

        for block in &self.staged_blocks {
            let cat = block.cat;
            let stride = block.stride;
            let bk = block.block_kind as usize;
            let single_map = &self.single[bk];
            let multi_map = &self.multi[bk];
            for c in 0..block.count {
                let key = if let Some(id) = block.entity_ids.get(c).copied() {
                    if let Some(list) = multi_map.get(&id) {
                        if list.len() == 2 {
                            PathKey::Two(list[0], list[1])
                        } else {
                            PathKey::Many(list.clone())
                        }
                    } else if let Some(&p) = single_map.get(&id) {
                        PathKey::One(p)
                    } else {
                        PathKey::Zero
                    }
                } else {
                    PathKey::Zero
                };
                let map_key = (block.block_index, key);
                let ref_id = if let Some(&r) = ref_map.get(&map_key) {
                    r
                } else {
                    let r = next_ref;
                    next_ref += 1;
                    let path_ids: Vec<u32> = match &map_key.1 {
                        PathKey::Zero => Vec::new(),
                        PathKey::One(p) => vec![*p],
                        PathKey::Two(a, b) => vec![*a, *b],
                        PathKey::Many(v) => v.clone(),
                    };
                    let smp_paths = path_ids
                        .into_iter()
                        .map(|p| self.unique_paths_by_id(p))
                        .collect();
                    ref_entries.push(RefEntry {
                        ref_id: r,
                        block_index: block.block_index,
                        smp_paths,
                    });
                    ref_map.insert(map_key, r);
                    r
                };
                let base = c.saturating_mul(stride);
                for k in 0..stride {
                    let local = match block.connectivity.get(base + k).copied() {
                        Some(id) => {
                            if let Some(m) = node_index.get(id) {
                                let idx = m as usize;
                                if idx < local_of_model.len() {
                                    local_of_model[idx]
                                } else {
                                    0
                                }
                            } else {
                                local_of_extra.get(&id).copied().unwrap_or(0)
                            }
                        }
                        None => 0,
                    };
                    out_conn[cat].push(local as i32);
                }
                out_refs[cat].push(ref_id);
            }
        }

        // Per-vertex mean incident edge size over every staged cell edge.
        let mut sum = vec![0.0f64; np];
        let mut cnt = vec![0.0f64; np];
        for cat in 0..5 {
            let conn = &out_conn[cat];
            let stride = CAT_STRIDE[cat];
            if stride == 0 {
                continue;
            }
            let cells = (conn.len() + stride - 1) / stride;
            let edges = CAT_EDGES[cat];
            for c in 0..cells {
                let base = c * stride;
                for &(a, b) in edges {
                    let ia_val = conn.get(base + a as usize).copied().unwrap_or(0) - 1;
                    let ib_val = conn.get(base + b as usize).copied().unwrap_or(0) - 1;
                    if ia_val < 0 || ib_val < 0 {
                        continue;
                    }
                    let ia = ia_val as usize;
                    let ib = ib_val as usize;
                    if ia >= np || ib >= np {
                        continue;
                    }
                    let dx = coords[ia * 3] - coords[ib * 3];
                    let dy = coords[ia * 3 + 1] - coords[ib * 3 + 1];
                    let dz = coords[ia * 3 + 2] - coords[ib * 3 + 2];
                    let len = hypot3(dx, dy, dz);
                    sum[ia] += len;
                    cnt[ia] += 1.0;
                    sum[ib] += len;
                    cnt[ib] += 1.0;
                }
            }
        }
        let mut sizes = vec![0.0f64; np];
        for i in 0..np {
            sizes[i] = if cnt[i] > 0.0 {
                sum[i] / cnt[i]
            } else {
                0.0
            };
        }
        let mut mean = 0.0f64;
        let mut positive = 0usize;
        for i in 0..np {
            if sizes[i] > 0.0 {
                mean += sizes[i];
                positive += 1;
            }
        }
        mean = if positive > 0 {
            mean / positive as f64
        } else {
            1.0
        };
        for i in 0..np {
            if sizes[i] == 0.0 {
                sizes[i] = mean;
            }
        }

        let refs_json: Vec<serde_json::Value> = ref_entries
            .iter()
            .map(|e| {
                json!({
                    "ref": e.ref_id,
                    "blockIndex": e.block_index,
                    "smpPaths": e.smp_paths,
                })
            })
            .collect();
        self.report_json = json!({
            "error": null,
            "warnings": self.warnings,
            "kind": kind,
            "np": np,
            "maxRef": next_ref - 1,
            "z0": if np > 0 { z_min } else { 0.0 },
            "refs": refs_json,
        })
        .to_string();
        self.out_coords = coords;
        self.out_orig_ids = local_ids;
        self.out_conn = out_conn;
        self.out_refs = out_refs;
        self.out_edge_sizes = sizes;
    }

    #[wasm_bindgen(js_name = resultJson)]
    pub fn result_json(&self) -> String {
        self.report_json.clone()
    }

    #[wasm_bindgen(js_name = coords)]
    pub fn coords(&self) -> js_sys::Float64Array {
        js_sys::Float64Array::from(self.out_coords.as_slice())
    }

    #[wasm_bindgen(js_name = origIds)]
    pub fn orig_ids(&self) -> js_sys::Int32Array {
        js_sys::Int32Array::from(self.out_orig_ids.as_slice())
    }

    #[wasm_bindgen(js_name = catConn)]
    pub fn cat_conn(&self, cat: usize) -> js_sys::Int32Array {
        js_sys::Int32Array::from(
            self.out_conn
                .get(cat)
                .map(|v| v.as_slice())
                .unwrap_or(&[]),
        )
    }

    #[wasm_bindgen(js_name = catRefs)]
    pub fn cat_refs(&self, cat: usize) -> js_sys::Int32Array {
        js_sys::Int32Array::from(
            self.out_refs
                .get(cat)
                .map(|v| v.as_slice())
                .unwrap_or(&[]),
        )
    }

    #[wasm_bindgen(js_name = edgeSizes)]
    pub fn edge_sizes(&self) -> js_sys::Float64Array {
        js_sys::Float64Array::from(self.out_edge_sizes.as_slice())
    }
}

impl WasmRemeshStage {
    fn unique_paths_by_id(&self, id: u32) -> String {
        self.unique_paths
            .get(id as usize)
            .cloned()
            .unwrap_or_default()
    }
}

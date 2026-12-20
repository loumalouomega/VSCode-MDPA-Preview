//! MMG harvest regrouping mirrored from `rebuildModel` in
//! `src/parser/remesh.ts` (roadmap item 87 follow-up): groups harvested cells
//! into original/created blocks, rebuilds SubModelPart entity/node closures,
//! creates level-set/multi-material parts, and outputs bulk typed arrays for
//! the host's `finalizeModel` metadata step.

use crate::fxhash::{FxHashMap, FxHashSet};
use serde_json::{json, Value};
use wasm_bindgen::prelude::*;

const CAT_STRIDE: [usize; 5] = [4, 3, 4, 2, 6]; // tets, tris, quads, edges, prisms
const CAT_TYPE: [i32; 5] = [10, 5, 9, 3, 13];
const CAT_ORDER: [usize; 5] = [0, 4, 1, 2, 3]; // tets, prisms, tris, quads, edges
const CAT_WORD: [&str; 5] = ["Tetrahedra", "Triangle", "Quadrilateral", "Line", "Prism"];

struct BlockMeta {
    kind: String,
    name: String,
    vtk_type: i32,
}

#[derive(Clone)]
struct InfoMeta {
    block_index: usize,
    smp_paths: Vec<usize>,
}

struct SideMeta {
    info: InfoMeta,
    side: u8,
}

struct HarvestCat {
    conn: Vec<i32>,
    refs: Vec<i32>,
}

struct OutBlock {
    kind: String,
    kind_idx: usize,
    name: String,
    vtk_type: i32,
    stride: usize,
    order: usize,
    entity_ids: Vec<i32>,
    connectivity: Vec<i32>,
}

struct SideMember {
    id: i32,
    kind_idx: usize,
    cell: usize,
    cat: usize,
}

struct OutPartData {
    nodes: Vec<i32>,
    elements: Vec<i32>,
    conditions: Vec<i32>,
    geometries: Vec<i32>,
}

struct OutMmgPart {
    name: String,
    path: String,
    node_ids: Vec<i32>,
    element_ids: Vec<i32>,
    condition_ids: Vec<i32>,
    geometry_ids: Vec<i32>,
}

#[wasm_bindgen]
pub struct WasmRemeshRebuild {
    np: usize,
    staged_kind: String,
    isoref: Option<i32>,
    blocks_meta: Vec<BlockMeta>,
    ref_info: FxHashMap<i32, InfoMeta>,
    sides: FxHashMap<i32, SideMeta>,
    part_paths: Vec<String>,
    survivor_top_paths: Vec<String>,
    harvest_cats: [Option<HarvestCat>; 5],
    finished: bool,
    report_json: String,
    out_blocks: Vec<OutBlock>,
    part_data: Vec<OutPartData>,
    mmg_parts: Vec<OutMmgPart>,
}

fn parse_info(
    value: &Value,
    path_index: &FxHashMap<String, usize>,
) -> Option<InfoMeta> {
    let block_index = value.get("blockIndex")?.as_u64()? as usize;
    let smp_paths = value
        .get("smpPaths")
        .and_then(|v| v.as_array())
        .map(|arr| {
            arr.iter()
                .filter_map(|s| s.as_str())
                .filter_map(|s| path_index.get(s).copied())
                .collect()
        })
        .unwrap_or_default();
    Some(InfoMeta {
        block_index,
        smp_paths,
    })
}

fn add_path_node(
    bits: &mut Vec<Vec<u8>>,
    lists: &mut Vec<Vec<i32>>,
    extras: &mut Vec<FxHashSet<i32>>,
    pi: usize,
    np: usize,
    value: i32,
) {
    if value >= 0 && (value as usize) <= np {
        if bits[pi].is_empty() {
            bits[pi] = vec![0u8; np.saturating_add(1)];
        }
        let idx = value as usize;
        if bits[pi].get(idx).copied().unwrap_or(0) == 0 {
            if let Some(slot) = bits[pi].get_mut(idx) {
                *slot = 1;
            }
            lists[pi].push(value);
        }
    } else if extras[pi].insert(value) {
        lists[pi].push(value);
    }
}

#[wasm_bindgen]
impl WasmRemeshRebuild {
    #[wasm_bindgen(constructor)]
    pub fn new(meta_json: String) -> Result<WasmRemeshRebuild, JsValue> {
        let meta: Value =
            serde_json::from_str(&meta_json).map_err(|e| JsValue::from_str(&e.to_string()))?;
        let np = meta["np"].as_u64().unwrap_or(0) as usize;
        let staged_kind = meta["stagedKind"].as_str().unwrap_or("mmg3d").to_string();
        let isoref = meta
            .get("isoref")
            .and_then(|v| v.as_i64())
            .map(|v| v as i32);
        let blocks_meta: Vec<BlockMeta> = meta["blocks"]
            .as_array()
            .map(|arr| {
                arr.iter()
                    .map(|b| BlockMeta {
                        kind: b["kind"].as_str().unwrap_or("Elements").to_string(),
                        name: b["name"].as_str().unwrap_or("").to_string(),
                        vtk_type: b["vtkType"].as_i64().unwrap_or(-1) as i32,
                    })
                    .collect()
            })
            .unwrap_or_default();
        let part_paths: Vec<String> = meta["partPaths"]
            .as_array()
            .map(|arr| {
                arr.iter()
                    .filter_map(|v| v.as_str().map(|s| s.to_string()))
                    .collect()
            })
            .unwrap_or_default();
        let mut path_index: FxHashMap<String, usize> = FxHashMap::default();
        for (i, p) in part_paths.iter().enumerate() {
            path_index.entry(p.clone()).or_insert(i);
        }
        let mut ref_info: FxHashMap<i32, InfoMeta> = FxHashMap::default();
        if let Some(arr) = meta["refs"].as_array() {
            for entry in arr {
                if let Some(ref_id) = entry["ref"].as_i64() {
                    if let Some(info) = parse_info(entry, &path_index) {
                        ref_info.insert(ref_id as i32, info);
                    }
                }
            }
        }
        let mut sides: FxHashMap<i32, SideMeta> = FxHashMap::default();
        if let Some(arr) = meta["sides"].as_array() {
            for entry in arr {
                if let Some(ref_id) = entry["ref"].as_i64() {
                    if let Some(info) = parse_info(entry, &path_index) {
                        sides.insert(
                            ref_id as i32,
                            SideMeta {
                                info,
                                side: entry["side"].as_u64().unwrap_or(0) as u8,
                            },
                        );
                    }
                }
            }
        }
        let survivor_top_paths: Vec<String> = meta["survivorTopPaths"]
            .as_array()
            .map(|arr| {
                arr.iter()
                    .filter_map(|v| v.as_str().map(|s| s.to_string()))
                    .collect()
            })
            .unwrap_or_default();
        Ok(WasmRemeshRebuild {
            np,
            staged_kind,
            isoref,
            blocks_meta,
            ref_info,
            sides,
            part_paths,
            survivor_top_paths,
            harvest_cats: std::array::from_fn(|_| None),
            finished: false,
            report_json: "{}".to_string(),
            out_blocks: Vec::new(),
            part_data: Vec::new(),
            mmg_parts: Vec::new(),
        })
    }

    #[wasm_bindgen(js_name = addHarvestCat)]
    pub fn add_harvest_cat(&mut self, cat: u8, conn: &[i32], refs: &[i32]) {
        let c = (cat as usize).min(4);
        self.harvest_cats[c] = Some(HarvestCat {
            conn: conn.to_vec(),
            refs: refs.to_vec(),
        });
    }

    #[wasm_bindgen(js_name = finish)]
    pub fn finish(&mut self) {
        if self.finished {
            return;
        }
        self.finished = true;
        let harvest = std::mem::take(&mut self.harvest_cats);
        let blocks_meta = std::mem::take(&mut self.blocks_meta);
        let ref_info = std::mem::take(&mut self.ref_info);
        let sides = std::mem::take(&mut self.sides);
        let survivor_top_paths = std::mem::take(&mut self.survivor_top_paths);
        let np = self.np;
        let part_count = self.part_paths.len();
        let staged_kind = self.staged_kind.clone();
        let isoref = self.isoref;

        let mut out_blocks: Vec<OutBlock> = Vec::new();
        let mut by_original: Vec<Option<usize>> = vec![None; blocks_meta.len()];
        let mut by_new_ref: FxHashMap<(usize, i32), usize> = FxHashMap::default();
        let mut new_ref_order: Vec<usize> = Vec::new();
        let mut next_id: [i32; 3] = [1, 1, 1];
        let mut counts: [usize; 5] = [0; 5];
        let mut side_members: [Vec<SideMember>; 2] = [Vec::new(), Vec::new()];
        let has_volume = harvest[0].is_some() || harvest[4].is_some();
        let mut path_entities: Vec<[Vec<i32>; 3]> = (0..part_count)
            .map(|_| std::array::from_fn(|_| Vec::new()))
            .collect();
        let mut path_node_bits: Vec<Vec<u8>> = vec![Vec::new(); part_count];
        let mut path_node_lists: Vec<Vec<i32>> = vec![Vec::new(); part_count];
        let mut path_node_extras: Vec<FxHashSet<i32>> =
            (0..part_count).map(|_| FxHashSet::default()).collect();
        let mut order_counter = blocks_meta.len();

        for &cat in &CAT_ORDER {
            let Some(data) = &harvest[cat] else {
                continue;
            };
            let stride = CAT_STRIDE[cat];
            let cat_type = CAT_TYPE[cat];
            let is_domain_cat = cat == 0 || cat == 4;
            let count = data.refs.len();
            for c in 0..count {
                let ref_val = data.refs[c];
                let side_entry = sides.get(&ref_val);
                let (raw_present, raw_block_idx, raw_paths, side_idx) =
                    if let Some(side) = side_entry {
                        (
                            true,
                            Some(side.info.block_index),
                            Some(side.info.smp_paths.as_slice()),
                            Some(side.side),
                        )
                    } else if let Some(info) = ref_info.get(&ref_val) {
                        (
                            true,
                            Some(info.block_index),
                            Some(info.smp_paths.as_slice()),
                            None,
                        )
                    } else {
                        (false, None, None, None)
                    };
                let info_block_idx = raw_block_idx.filter(|&bi| {
                    blocks_meta
                        .get(bi)
                        .map(|b| b.vtk_type == cat_type)
                        .unwrap_or(false)
                });
                let out_idx: usize;
                if let Some(bi) = info_block_idx {
                    if let Some(existing) = by_original.get(bi).copied().flatten() {
                        out_idx = existing;
                    } else {
                        let bmeta = &blocks_meta[bi];
                        let kind_idx = if bmeta.kind == "Conditions" {
                            1
                        } else if bmeta.kind == "Geometries" {
                            2
                        } else {
                            0
                        };
                        let idx = out_blocks.len();
                        out_blocks.push(OutBlock {
                            kind: bmeta.kind.clone(),
                            kind_idx,
                            name: bmeta.name.clone(),
                            vtk_type: cat_type,
                            stride,
                            order: bi,
                            entity_ids: Vec::new(),
                            connectivity: Vec::new(),
                        });
                        if let Some(slot) = by_original.get_mut(bi) {
                            *slot = Some(idx);
                        }
                        out_idx = idx;
                    }
                } else {
                    if !is_domain_cat && (ref_val == 0 || raw_present) {
                        continue;
                    }
                    let key = (cat, ref_val);
                    if let Some(&existing) = by_new_ref.get(&key) {
                        out_idx = existing;
                    } else {
                        let default_name = format!("MMG_{}_{}", CAT_WORD[cat], ref_val);
                        let name = if isoref == Some(ref_val) {
                            if cat == 3 && staged_kind != "mmg2d" {
                                "MMG_Interface_Edges".to_string()
                            } else {
                                "MMG_Interface".to_string()
                            }
                        } else if isoref.is_some() && is_domain_cat {
                            if ref_val == 2 {
                                "MMG_Domain_Inside".to_string()
                            } else if ref_val == 3 {
                                "MMG_Domain_Outside".to_string()
                            } else {
                                default_name
                            }
                        } else if isoref.is_some()
                            && (ref_val == 2 || ref_val == 3)
                            && !has_volume
                        {
                            if ref_val == 2 {
                                "MMG_Domain_Inside".to_string()
                            } else {
                                "MMG_Domain_Outside".to_string()
                            }
                        } else {
                            default_name
                        };
                        let kind = if !is_domain_cat && has_volume {
                            "Conditions"
                        } else {
                            "Elements"
                        };
                        let kind_idx = if kind == "Conditions" { 1 } else { 0 };
                        let idx = out_blocks.len();
                        out_blocks.push(OutBlock {
                            kind: kind.to_string(),
                            kind_idx,
                            name,
                            vtk_type: cat_type,
                            stride,
                            order: order_counter,
                            entity_ids: Vec::new(),
                            connectivity: Vec::new(),
                        });
                        order_counter += 1;
                        by_new_ref.insert(key, idx);
                        new_ref_order.push(idx);
                        out_idx = idx;
                    }
                }
                let kind_idx = out_blocks[out_idx].kind_idx;
                let id = next_id[kind_idx];
                next_id[kind_idx] = next_id[kind_idx].wrapping_add(1);
                out_blocks[out_idx].entity_ids.push(id);
                let base = c.saturating_mul(stride);
                for k in 0..stride {
                    let v = data
                        .conn
                        .get(base + k)
                        .copied()
                        .unwrap_or(0);
                    out_blocks[out_idx].connectivity.push(v);
                }
                counts[cat] += 1;
                if info_block_idx.is_some() {
                    if let Some(si) = side_idx {
                        if (si as usize) < side_members.len() {
                            side_members[si as usize].push(SideMember {
                                id,
                                kind_idx,
                                cell: c,
                                cat,
                            });
                        }
                    }
                }
                if let Some(paths) = raw_paths {
                    if !paths.is_empty() {
                        for &pi in paths {
                            if pi >= part_count {
                                continue;
                            }
                            path_entities[pi][kind_idx].push(id);
                            for k in 0..stride {
                                let v = data
                                    .conn
                                    .get(base + k)
                                    .copied()
                                    .unwrap_or(0);
                                add_path_node(
                                    &mut path_node_bits,
                                    &mut path_node_lists,
                                    &mut path_node_extras,
                                    pi,
                                    np,
                                    v,
                                );
                            }
                        }
                    }
                }
            }
        }

        // Survivors: one data record per input part path in path-index order.
        let mut part_data: Vec<OutPartData> = Vec::with_capacity(part_count);
        for pi in 0..part_count {
            let mut nodes = std::mem::take(&mut path_node_lists[pi]);
            nodes.sort_unstable();
            let [elements, conditions, geometries] =
                std::mem::take(&mut path_entities[pi]);
            part_data.push(OutPartData {
                nodes,
                elements,
                conditions,
                geometries,
            });
        }

        // Level-set / multi-material generated parts.
        let mut mmg_parts: Vec<OutMmgPart> = Vec::new();
        if isoref.is_some() {
            let mut taken: FxHashSet<String> = FxHashSet::default();
            for p in &survivor_top_paths {
                taken.insert(p.clone());
            }
            for (side_idx, side_name) in ["Inside", "Outside"].iter().enumerate() {
                let members = &side_members[side_idx];
                if members.is_empty() {
                    continue;
                }
                let base = format!("MMG_Domain_{}", side_name);
                let mut path = base.clone();
                let mut n = 2;
                while taken.contains(&path) {
                    path = format!("{}_{}", base, n);
                    n += 1;
                }
                taken.insert(path.clone());
                let mut ids: [Vec<i32>; 3] = std::array::from_fn(|_| Vec::new());
                let mut bits: Vec<u8> = Vec::new();
                let mut node_list: Vec<i32> = Vec::new();
                let mut extras: FxHashSet<i32> = FxHashSet::default();
                for m in members {
                    ids[m.kind_idx].push(m.id);
                    if let Some(cat_data) = &harvest[m.cat] {
                        let stride = CAT_STRIDE[m.cat];
                        let base_cell = m.cell.saturating_mul(stride);
                        for k in 0..stride {
                            let v = cat_data
                                .conn
                                .get(base_cell + k)
                                .copied()
                                .unwrap_or(0);
                            if v >= 0 && (v as usize) <= np {
                                if bits.is_empty() {
                                    bits = vec![0u8; np.saturating_add(1)];
                                }
                                let idx = v as usize;
                                if bits.get(idx).copied().unwrap_or(0) == 0 {
                                    if let Some(slot) = bits.get_mut(idx) {
                                        *slot = 1;
                                    }
                                    node_list.push(v);
                                }
                            } else if extras.insert(v) {
                                node_list.push(v);
                            }
                        }
                    }
                }
                node_list.sort_unstable();
                mmg_parts.push(OutMmgPart {
                    name: path.clone(),
                    path,
                    node_ids: node_list,
                    element_ids: std::mem::take(&mut ids[0]),
                    condition_ids: std::mem::take(&mut ids[1]),
                    geometry_ids: std::mem::take(&mut ids[2]),
                });
            }
            let mut by_name: FxHashMap<String, usize> = FxHashMap::default();
            for &blk_idx in &new_ref_order {
                let blk = &out_blocks[blk_idx];
                if blk.entity_ids.is_empty() {
                    continue;
                }
                let pi = if let Some(&idx) = by_name.get(&blk.name) {
                    idx
                } else {
                    let base = blk.name.clone();
                    let mut path = base.clone();
                    let mut n = 2;
                    while taken.contains(&path) {
                        path = format!("{}_{}", base, n);
                        n += 1;
                    }
                    taken.insert(path.clone());
                    let idx = mmg_parts.len();
                    mmg_parts.push(OutMmgPart {
                        name: path.clone(),
                        path,
                        node_ids: Vec::new(),
                        element_ids: Vec::new(),
                        condition_ids: Vec::new(),
                        geometry_ids: Vec::new(),
                    });
                    by_name.insert(blk.name.clone(), idx);
                    idx
                };
                let part = &mut mmg_parts[pi];
                if blk.kind_idx == 1 {
                    part.condition_ids.extend_from_slice(&blk.entity_ids);
                } else {
                    part.element_ids.extend_from_slice(&blk.entity_ids);
                }
                let mut nodes: FxHashSet<i32> = part.node_ids.iter().copied().collect();
                for &n in &blk.connectivity {
                    nodes.insert(n);
                }
                let mut list: Vec<i32> = nodes.into_iter().collect();
                list.sort_unstable();
                part.node_ids = list;
            }
        }

        out_blocks.sort_by_key(|b| b.order);
        let final_blocks: Vec<OutBlock> = out_blocks
            .into_iter()
            .filter(|b| !b.entity_ids.is_empty())
            .collect();
        let blocks_json: Vec<Value> = final_blocks
            .iter()
            .map(|b| {
                json!({
                    "kind": b.kind,
                    "name": b.name,
                    "vtkCellType": b.vtk_type,
                    "stride": b.stride,
                })
            })
            .collect();
        let mmg_json: Vec<Value> = mmg_parts
            .iter()
            .map(|p| json!({ "name": p.name, "path": p.path }))
            .collect();
        self.report_json = json!({
            "blocks": blocks_json,
            "counts": {
                "tets": counts[0],
                "tris": counts[1],
                "quads": counts[2],
                "edges": counts[3],
                "prisms": counts[4],
            },
            "mmgParts": mmg_json,
        })
        .to_string();
        self.out_blocks = final_blocks;
        self.part_data = part_data;
        self.mmg_parts = mmg_parts;
    }

    #[wasm_bindgen(js_name = resultJson)]
    pub fn result_json(&self) -> String {
        self.report_json.clone()
    }

    #[wasm_bindgen(js_name = blockEntityIds)]
    pub fn block_entity_ids(&self, index: usize) -> js_sys::Int32Array {
        js_sys::Int32Array::from(
            self.out_blocks
                .get(index)
                .map(|b| b.entity_ids.as_slice())
                .unwrap_or(&[]),
        )
    }

    #[wasm_bindgen(js_name = blockConnectivity)]
    pub fn block_connectivity(&self, index: usize) -> js_sys::Int32Array {
        js_sys::Int32Array::from(
            self.out_blocks
                .get(index)
                .map(|b| b.connectivity.as_slice())
                .unwrap_or(&[]),
        )
    }

    #[wasm_bindgen(js_name = partNodeIds)]
    pub fn part_node_ids(&self, index: usize) -> js_sys::Int32Array {
        js_sys::Int32Array::from(
            self.part_data
                .get(index)
                .map(|p| p.nodes.as_slice())
                .unwrap_or(&[]),
        )
    }

    #[wasm_bindgen(js_name = partElementIds)]
    pub fn part_element_ids(&self, index: usize) -> js_sys::Int32Array {
        js_sys::Int32Array::from(
            self.part_data
                .get(index)
                .map(|p| p.elements.as_slice())
                .unwrap_or(&[]),
        )
    }

    #[wasm_bindgen(js_name = partConditionIds)]
    pub fn part_condition_ids(&self, index: usize) -> js_sys::Int32Array {
        js_sys::Int32Array::from(
            self.part_data
                .get(index)
                .map(|p| p.conditions.as_slice())
                .unwrap_or(&[]),
        )
    }

    #[wasm_bindgen(js_name = partGeometryIds)]
    pub fn part_geometry_ids(&self, index: usize) -> js_sys::Int32Array {
        js_sys::Int32Array::from(
            self.part_data
                .get(index)
                .map(|p| p.geometries.as_slice())
                .unwrap_or(&[]),
        )
    }

    #[wasm_bindgen(js_name = mmgPartNodeIds)]
    pub fn mmg_part_node_ids(&self, index: usize) -> js_sys::Int32Array {
        js_sys::Int32Array::from(
            self.mmg_parts
                .get(index)
                .map(|p| p.node_ids.as_slice())
                .unwrap_or(&[]),
        )
    }

    #[wasm_bindgen(js_name = mmgPartElementIds)]
    pub fn mmg_part_element_ids(&self, index: usize) -> js_sys::Int32Array {
        js_sys::Int32Array::from(
            self.mmg_parts
                .get(index)
                .map(|p| p.element_ids.as_slice())
                .unwrap_or(&[]),
        )
    }

    #[wasm_bindgen(js_name = mmgPartConditionIds)]
    pub fn mmg_part_condition_ids(&self, index: usize) -> js_sys::Int32Array {
        js_sys::Int32Array::from(
            self.mmg_parts
                .get(index)
                .map(|p| p.condition_ids.as_slice())
                .unwrap_or(&[]),
        )
    }

    #[wasm_bindgen(js_name = mmgPartGeometryIds)]
    pub fn mmg_part_geometry_ids(&self, index: usize) -> js_sys::Int32Array {
        js_sys::Int32Array::from(
            self.mmg_parts
                .get(index)
                .map(|p| p.geometry_ids.as_slice())
                .unwrap_or(&[]),
        )
    }
}

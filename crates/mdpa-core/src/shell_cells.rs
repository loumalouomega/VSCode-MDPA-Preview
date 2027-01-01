//! Shell surface cell extraction mirroring `shellCells` in
//! `src/parser/render/sections.ts` (roadmap item 87 follow-up): Elements-kind
//! triangle/quad cells whose Properties declare a positive THICKNESS, with
//! Newell normals from the node coordinates and skipped-cell counting.

use kkss_common::cells::nodes::point_at;
use kkss_common::vec3::newell_normal;
use crate::mesh_edit::getters;
use crate::fxhash::{FxHashMap, NodeIndex};
use wasm_bindgen::prelude::*;

#[derive(Clone, Copy)]
struct ShellSection {
    thickness: f64,
    offset: f64,
}

#[wasm_bindgen]
pub struct WasmShellCells {
    node_index: NodeIndex,
    coords: Vec<f32>,
    property_dense: Vec<Option<ShellSection>>,
    property_sparse: FxHashMap<i32, ShellSection>,
    block_ordinals: Vec<u32>,
    cell_indices: Vec<u32>,
    entity_ids: Vec<i32>,
    corners: Vec<i32>,
    normals: Vec<f64>,
    thicknesses: Vec<f64>,
    offsets: Vec<f64>,
    skipped: u64,
}

getters!(WasmShellCells {
    blockOrdinals: Uint32Array = block_ordinals,
    cellIndices: Uint32Array = cell_indices,
    entityIds: Int32Array = entity_ids,
    corners: Int32Array = corners,
    normals: Float64Array = normals,
    thicknesses: Float64Array = thicknesses,
    offsets: Float64Array = offsets,
});

#[wasm_bindgen]
impl WasmShellCells {
    #[wasm_bindgen(constructor)]
    pub fn new(node_count: u32, node_ids: &[i32], coords: Vec<f32>) -> WasmShellCells {
        let n = (node_count as usize).min(node_ids.len());
        WasmShellCells {
            node_index: NodeIndex::new(&node_ids[..n]),
            coords,
            property_dense: Vec::new(),
            property_sparse: FxHashMap::default(),
            block_ordinals: Vec::new(),
            cell_indices: Vec::new(),
            entity_ids: Vec::new(),
            corners: Vec::new(),
            normals: Vec::new(),
            thicknesses: Vec::new(),
            offsets: Vec::new(),
            skipped: 0,
        }
    }

    #[wasm_bindgen(js_name = addProperty)]
    pub fn add_property(&mut self, id: i32, thickness: f64, offset: f64) {
        let section = ShellSection { thickness, offset };
        if id >= 0 && (id as u32) <= 1_048_576 {
            let idx = id as usize;
            if idx >= self.property_dense.len() {
                self.property_dense.resize(idx + 1, None);
            }
            self.property_dense[idx] = Some(section);
        } else {
            self.property_sparse.insert(id, section);
        }
    }

    fn section_at(&self, id: i32) -> Option<ShellSection> {
        if id >= 0 && (id as usize) < self.property_dense.len() {
            self.property_dense[id as usize]
        } else {
            self.property_sparse.get(&id).copied()
        }
    }

    #[wasm_bindgen(js_name = addBlock)]
    #[allow(clippy::too_many_arguments)]
    pub fn add_block(
        &mut self,
        block_ordinal: u32,
        count: usize,
        stride: i32,
        corner_count: u32,
        entity_ids: &[i32],
        has_property_ids: bool,
        connectivity: &[i32],
        property_ids: &[i32],
    ) {
        let m = corner_count as usize;
        if m != 3 && m != 4 {
            return;
        }
        self.block_ordinals.reserve(count);
        self.cell_indices.reserve(count);
        self.entity_ids.reserve(count);
        self.corners.reserve(count.saturating_mul(4));
        self.normals.reserve(count.saturating_mul(3));
        self.thicknesses.reserve(count);
        self.offsets.reserve(count);
        for i in 0..count {
            let pid = if has_property_ids {
                property_ids.get(i).copied()
            } else {
                None
            };
            let Some(section) = pid.and_then(|id| self.section_at(id)) else {
                continue;
            };
            let base = (i as i64).saturating_mul(stride as i64);
            let mut ids = [0i32; 4];
            let mut rows = [0usize; 4];
            let mut missing = false;
            for k in 0..m {
                let idx = base.saturating_add(k as i64);
                let node_id = if idx >= 0 && (idx as usize) < connectivity.len() {
                    Some(connectivity[idx as usize])
                } else {
                    None
                };
                let Some(node_id) = node_id else {
                    missing = true;
                    break;
                };
                let Some(row) = self.node_index.get(node_id) else {
                    missing = true;
                    break;
                };
                ids[k] = node_id;
                rows[k] = row as usize;
            }
            if missing {
                self.skipped += 1;
                continue;
            }
            // Newell normal over the cell's corner nodes.
            let points = rows.map(|row| point_at(&self.coords, row));
            let normal = newell_normal(&points[..m], [0.0, 0.0, 1.0]);
            self.block_ordinals.push(block_ordinal);
            self.cell_indices.push(i as u32);
            self.entity_ids.push(entity_ids.get(i).copied().unwrap_or(0));
            for k in 0..4 {
                self.corners.push(if k < m { ids[k] } else { 0 });
            }
            self.normals.push(normal[0]);
            self.normals.push(normal[1]);
            self.normals.push(normal[2]);
            self.thicknesses.push(section.thickness);
            self.offsets.push(section.offset);
        }
    }

    #[wasm_bindgen(js_name = skipped)]
    pub fn skipped(&self) -> f64 {
        self.skipped as f64
    }
}

//! Shell surface cell extraction mirroring `shellCells` in
//! `src/parser/render/sections.ts` (roadmap item 87 follow-up): Elements-kind
//! triangle/quad cells whose Properties declare a positive THICKNESS, with
//! Newell normals from the node coordinates and skipped-cell counting.

use crate::fxhash::{FxHashMap, NodeIndex};
use wasm_bindgen::prelude::*;

fn hypot3(a: f64, b: f64, c: f64) -> f64 {
    if a.is_infinite() || b.is_infinite() || c.is_infinite() {
        return f64::INFINITY;
    }
    if a.is_nan() || b.is_nan() || c.is_nan() {
        return f64::NAN;
    }
    let m = a.abs().max(b.abs()).max(c.abs());
    if m == 0.0 {
        return 0.0;
    }
    let x = a / m;
    let y = b / m;
    let z = c / m;
    m * (x * x + y * y + z * z).sqrt()
}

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

#[wasm_bindgen]
impl WasmShellCells {
    #[wasm_bindgen(constructor)]
    pub fn new(node_count: u32, node_ids: &[i32], coords: &[f32]) -> WasmShellCells {
        let n = (node_count as usize).min(node_ids.len());
        WasmShellCells {
            node_index: NodeIndex::new(&node_ids[..n]),
            coords: coords.to_vec(),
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

    fn coord_at(&self, row: usize, k: usize) -> f64 {
        self.coords
            .get(row.saturating_mul(3).saturating_add(k))
            .copied()
            .map(|v| v as f64)
            .unwrap_or(f64::NAN)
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
            let mut nx = 0.0f64;
            let mut ny = 0.0f64;
            let mut nz = 0.0f64;
            for k in 0..m {
                let k2 = (k + 1) % m;
                let r0 = rows[k];
                let r1 = rows[k2];
                let x0 = self.coord_at(r0, 0);
                let y0 = self.coord_at(r0, 1);
                let z0 = self.coord_at(r0, 2);
                let x1 = self.coord_at(r1, 0);
                let y1 = self.coord_at(r1, 1);
                let z1 = self.coord_at(r1, 2);
                nx += (y0 - y1) * (z0 + z1);
                ny += (z0 - z1) * (x0 + x1);
                nz += (x0 - x1) * (y0 + y1);
            }
            let len = hypot3(nx, ny, nz);
            let normal = if len > 0.0 {
                [nx / len, ny / len, nz / len]
            } else {
                [0.0, 0.0, 1.0]
            };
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

    #[wasm_bindgen(js_name = blockOrdinals)]
    pub fn block_ordinals(&self) -> js_sys::Uint32Array {
        js_sys::Uint32Array::from(self.block_ordinals.as_slice())
    }

    #[wasm_bindgen(js_name = cellIndices)]
    pub fn cell_indices(&self) -> js_sys::Uint32Array {
        js_sys::Uint32Array::from(self.cell_indices.as_slice())
    }

    #[wasm_bindgen(js_name = entityIds)]
    pub fn entity_ids(&self) -> js_sys::Int32Array {
        js_sys::Int32Array::from(self.entity_ids.as_slice())
    }

    #[wasm_bindgen(js_name = corners)]
    pub fn corners(&self) -> js_sys::Int32Array {
        js_sys::Int32Array::from(self.corners.as_slice())
    }

    #[wasm_bindgen(js_name = normals)]
    pub fn normals(&self) -> js_sys::Float64Array {
        js_sys::Float64Array::from(self.normals.as_slice())
    }

    #[wasm_bindgen(js_name = thicknesses)]
    pub fn thicknesses(&self) -> js_sys::Float64Array {
        js_sys::Float64Array::from(self.thicknesses.as_slice())
    }

    #[wasm_bindgen(js_name = offsets)]
    pub fn offsets(&self) -> js_sys::Float64Array {
        js_sys::Float64Array::from(self.offsets.as_slice())
    }

    #[wasm_bindgen(js_name = skipped)]
    pub fn skipped(&self) -> f64 {
        self.skipped as f64
    }
}

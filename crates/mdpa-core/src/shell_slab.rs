//! Shell slab prism generation mirroring `buildShellSlab` in
//! `src/parser/render/shellSlab.ts` (roadmap item 87 follow-up): closed prisms
//! about the shell mid-surface from cell corners, thickness and offset.

use kkss_common::vec3::newell_normal;
use crate::mesh_edit::getters;
use crate::fxhash::NodeIndex;
use wasm_bindgen::prelude::*;

#[wasm_bindgen]
pub struct WasmShellSlab {
    node_index: NodeIndex,
    coords: Vec<f64>,
    exaggeration: f64,
    points: Vec<f32>,
    polys: Vec<u32>,
    skipped: f64,
}

getters!(WasmShellSlab {
    points: Float32Array = points,
    polys: Uint32Array = polys,
});

#[wasm_bindgen]
impl WasmShellSlab {
    #[wasm_bindgen(constructor)]
    pub fn new(
        exaggeration: f64,
        node_ids: &[i32],
        node_coords: Vec<f64>,
    ) -> WasmShellSlab {
        WasmShellSlab {
            node_index: NodeIndex::new(node_ids),
            coords: node_coords,
            exaggeration,
            points: Vec::new(),
            polys: Vec::new(),
            skipped: 0.0,
        }
    }

    fn coord_at(&self, row: usize, k: usize) -> f64 {
        self.coords
            .get(row.saturating_mul(3).saturating_add(k))
            .copied()
            .unwrap_or(f64::NAN)
    }

    #[wasm_bindgen(js_name = addCells)]
    pub fn add_cells(
        &mut self,
        corner_counts: &[u8],
        corners: &[i32],
        thicknesses: &[f64],
        offsets: &[f64],
    ) {
        let cell_count = corner_counts.len();
        let mut max_points = 0usize;
        let mut max_polys = 0usize;
        for &count in corner_counts {
            let m = count as usize;
            if m == 3 || m == 4 {
                max_points = max_points.saturating_add(m.saturating_mul(6));
                max_polys = max_polys.saturating_add(2 + 7 * m);
            }
        }
        self.points.reserve(max_points);
        self.polys.reserve(max_polys);
        for i in 0..cell_count {
            let m = corner_counts[i] as usize;
            if m != 3 && m != 4 {
                self.skipped += 1.0;
                continue;
            }
            let mut base: [[f64; 3]; 4] = [[0.0; 3]; 4];
            let mut missing = false;
            for k in 0..m {
                let id = corners.get(i.saturating_mul(4).saturating_add(k)).copied();
                let Some(row) = id.and_then(|node_id| self.node_index.get(node_id)) else {
                    missing = true;
                    break;
                };
                let row = row as usize;
                base[k] = [
                    self.coord_at(row, 0),
                    self.coord_at(row, 1),
                    self.coord_at(row, 2),
                ];
            }
            if missing {
                self.skipped += 1.0;
                continue;
            }
            let normal = newell_normal(&base[..m], [0.0, 0.0, 1.0]);
            let t = thicknesses.get(i).copied().unwrap_or(f64::NAN) * self.exaggeration;
            let o = offsets.get(i).copied().unwrap_or(f64::NAN) * self.exaggeration;
            let top_shift = t / 2.0 - o;
            let bot_shift = t / 2.0 + o;
            let top0 = self.points.len() / 3;
            for k in 0..m {
                let p = base[k];
                self.points.push((p[0] + normal[0] * top_shift) as f32);
                self.points.push((p[1] + normal[1] * top_shift) as f32);
                self.points.push((p[2] + normal[2] * top_shift) as f32);
            }
            let bot0 = self.points.len() / 3;
            for k in 0..m {
                let p = base[k];
                self.points.push((p[0] - normal[0] * bot_shift) as f32);
                self.points.push((p[1] - normal[1] * bot_shift) as f32);
                self.points.push((p[2] - normal[2] * bot_shift) as f32);
            }
            let top0 = top0 as u32;
            let bot0 = bot0 as u32;
            let m32 = m as u32;
            self.polys.push(m32);
            for k in 0..m32 {
                self.polys.push(top0 + k);
            }
            self.polys.push(m32);
            for k in 0..m32 {
                self.polys.push(bot0 + (m32 - 1 - k));
            }
            for k in 0..m32 {
                let k2 = (k + 1) % m32;
                self.polys.push(4);
                self.polys.push(top0 + k);
                self.polys.push(bot0 + k);
                self.polys.push(bot0 + k2);
                self.polys.push(top0 + k2);
            }
        }
    }

    #[wasm_bindgen(js_name = skipped)]
    pub fn skipped(&self) -> f64 {
        self.skipped
    }
}

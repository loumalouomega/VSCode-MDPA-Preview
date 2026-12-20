//! Shell slab prism generation mirroring `buildShellSlab` in
//! `src/parser/render/shellSlab.ts` (roadmap item 87 follow-up): closed prisms
//! about the shell mid-surface from cell corners, thickness and offset.

use crate::fxhash::NodeIndex;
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

#[wasm_bindgen]
pub struct WasmShellSlab {
    node_index: NodeIndex,
    coords: Vec<f64>,
    exaggeration: f64,
    points: Vec<f32>,
    polys: Vec<u32>,
    skipped: f64,
}

#[wasm_bindgen]
impl WasmShellSlab {
    #[wasm_bindgen(constructor)]
    pub fn new(
        exaggeration: f64,
        node_ids: &[i32],
        node_coords: &[f64],
    ) -> WasmShellSlab {
        WasmShellSlab {
            node_index: NodeIndex::new(node_ids),
            coords: node_coords.to_vec(),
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
            let mut nx = 0.0f64;
            let mut ny = 0.0f64;
            let mut nz = 0.0f64;
            for k in 0..m {
                let k2 = (k + 1) % m;
                let x0 = base[k][0];
                let y0 = base[k][1];
                let z0 = base[k][2];
                let x1 = base[k2][0];
                let y1 = base[k2][1];
                let z1 = base[k2][2];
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

    #[wasm_bindgen(js_name = points)]
    pub fn points(&self) -> js_sys::Float32Array {
        js_sys::Float32Array::from(self.points.as_slice())
    }

    #[wasm_bindgen(js_name = polys)]
    pub fn polys(&self) -> js_sys::Uint32Array {
        js_sys::Uint32Array::from(self.polys.as_slice())
    }

    #[wasm_bindgen(js_name = skipped)]
    pub fn skipped(&self) -> f64 {
        self.skipped
    }
}

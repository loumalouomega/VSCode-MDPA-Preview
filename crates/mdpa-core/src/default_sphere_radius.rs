//! Suggested sphere/particle display radius (`defaultSphereRadius`): half the
//! median nearest-neighbour spacing estimated from a bounded sample of
//! particle anchors in a uniform spatial hash, mirroring
//! `src/parser/sphereElements.ts` (roadmap item 87 follow-up).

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

fn to_u32_js(v: f64) -> u32 {
    if !v.is_finite() {
        return 0;
    }
    let t = v.trunc();
    let m = t.rem_euclid(4294967296.0);
    m as u32
}

fn cell_key(x: f64, y: f64, z: f64) -> u32 {
    let a = to_u32_js(x * 73856093.0);
    let b = to_u32_js(y * 19349663.0);
    let c = to_u32_js(z * 83492791.0);
    a ^ b ^ c
}

#[wasm_bindgen]
pub struct WasmDefaultSphereRadius {
    node_index: NodeIndex,
    coords: Vec<f32>,
    bounds_min: [f64; 3],
    bounds_max: [f64; 3],
    anchors: Vec<[f64; 3]>,
    result: f64,
    finished: bool,
}

#[wasm_bindgen]
impl WasmDefaultSphereRadius {
    #[wasm_bindgen(constructor)]
    pub fn new(
        node_count: u32,
        node_ids: &[i32],
        coords: &[f32],
        min_x: f64,
        min_y: f64,
        min_z: f64,
        max_x: f64,
        max_y: f64,
        max_z: f64,
    ) -> WasmDefaultSphereRadius {
        let n = node_count as usize;
        let slice = if n <= node_ids.len() {
            &node_ids[..n]
        } else {
            node_ids
        };
        WasmDefaultSphereRadius {
            node_index: NodeIndex::new(slice),
            coords: coords.to_vec(),
            bounds_min: [min_x, min_y, min_z],
            bounds_max: [max_x, max_y, max_z],
            anchors: Vec::new(),
            result: 1.0,
            finished: false,
        }
    }

    #[wasm_bindgen(js_name = addBlock)]
    pub fn add_block(&mut self, count: usize, connectivity: &[i32]) {
        for c in 0..count {
            let Some(&nid) = connectivity.get(c) else {
                continue;
            };
            let Some(row) = self.node_index.get(nid) else {
                continue;
            };
            let base = (row as usize).saturating_mul(3);
            let x = self.coords.get(base).copied().unwrap_or(f32::NAN) as f64;
            let y = self
                .coords
                .get(base.saturating_add(1))
                .copied()
                .unwrap_or(f32::NAN) as f64;
            let z = self
                .coords
                .get(base.saturating_add(2))
                .copied()
                .unwrap_or(f32::NAN) as f64;
            self.anchors.push([x, y, z]);
        }
    }

    #[wasm_bindgen(js_name = finish)]
    pub fn finish(&mut self) {
        if self.finished {
            return;
        }
        self.finished = true;
        let diag = hypot3(
            self.bounds_max[0] - self.bounds_min[0],
            self.bounds_max[1] - self.bounds_min[1],
            self.bounds_max[2] - self.bounds_min[2],
        );
        let usable_diag = diag.is_finite() && diag > 0.0;
        let fallback = if usable_diag { diag * 0.01 } else { 1.0 };
        let count = self.anchors.len();
        if count < 2 || !usable_diag {
            self.result = fallback;
            return;
        }
        let cell = diag / (count as f64).cbrt().max(1.0);
        if !(cell > 0.0) {
            self.result = fallback;
            return;
        }
        let mut head: FxHashMap<u32, u32> = FxHashMap::default();
        head.reserve(count);
        let mut next = vec![u32::MAX; count];
        for i in 0..count {
            let p = self.anchors[i];
            let key = cell_key(
                (p[0] / cell).floor(),
                (p[1] / cell).floor(),
                (p[2] / cell).floor(),
            );
            let prev = head.insert(key, i as u32).unwrap_or(u32::MAX);
            next[i] = prev;
        }
        let stride = ((count as f64 / 2000.0).floor() as usize).max(1);
        let mut nearest: Vec<f64> = Vec::new();
        let mut i = 0usize;
        while i < count {
            let [x, y, z] = self.anchors[i];
            let cx = (x / cell).floor();
            let cy = (y / cell).floor();
            let cz = (z / cell).floor();
            let mut best = f64::INFINITY;
            for dx in -1..=1 {
                for dy in -1..=1 {
                    for dz in -1..=1 {
                        let key = cell_key(
                            cx + dx as f64,
                            cy + dy as f64,
                            cz + dz as f64,
                        );
                        let Some(&mut_start) = head.get(&key) else {
                            continue;
                        };
                        let mut j = mut_start;
                        while j != u32::MAX {
                            let ji = j as usize;
                            if ji != i {
                                let q = self.anchors[ji];
                                let d = hypot3(q[0] - x, q[1] - y, q[2] - z);
                                if d > 0.0 && d < best {
                                    best = d;
                                }
                            }
                            j = next[ji];
                        }
                    }
                }
            }
            if best.is_finite() {
                nearest.push(best);
            }
            i += stride;
        }
        if nearest.is_empty() {
            self.result = fallback;
            return;
        }
        nearest.sort_by(|a, b| a.partial_cmp(b).unwrap_or(std::cmp::Ordering::Equal));
        let median = nearest[nearest.len() / 2];
        self.result = if median > 0.0 { median / 2.0 } else { fallback };
    }

    #[wasm_bindgen(js_name = result)]
    pub fn result(&self) -> f64 {
        self.result
    }
}

//! Bulk modal reductions and exact nearest Gauss-point searches.
use crate::fxhash::{FxHashMap, FxHashSet};
use wasm_bindgen::prelude::*;

#[wasm_bindgen]
pub struct WasmModalMass {
    index: FxHashMap<i32, usize>,
    coords: Vec<f32>,
    elements: FxHashSet<i32>,
    masses: Vec<f64>,
    total: f64,
    order: Option<(Vec<bool>, Vec<i32>)>,
}

fn sub(a: [f64; 3], b: [f64; 3]) -> [f64; 3] {
    [a[0] - b[0], a[1] - b[1], a[2] - b[2]]
}

#[wasm_bindgen]
impl WasmModalMass {
    #[wasm_bindgen(constructor)]
    pub fn new(ids: &[i32], coords: Vec<f32>, count: usize, record_order: bool) -> Self {
        let mut index = FxHashMap::with_capacity_and_hasher(ids.len(), Default::default());
        for (i, &id) in ids.iter().enumerate() {
            index.insert(id, i);
        }
        Self {
            index,
            coords,
            elements: FxHashSet::with_capacity_and_hasher(count, Default::default()),
            masses: vec![0.; ids.len()],
            total: 0.,
            order: record_order.then(|| (vec![false; ids.len()], Vec::with_capacity(ids.len()))),
        }
    }

    // Topology comes from the same local corner tables as elementMeasures.
    // Decline ambiguous data so the TS path retains its diagnostics.
    pub fn block(
        &mut self,
        ids: &[i32],
        conn: &[i32],
        stride: usize,
        corners: usize,
        tets: &[u32],
        densities: &[f64],
    ) -> bool {
        if stride == 0
            || corners > 8
            || corners > stride
            || conn.len() / stride != ids.len()
            || densities.len() != ids.len()
            || tets.iter().any(|&i| i as usize >= corners)
        {
            return false;
        }
        let mut pts = [[0.; 3]; 8];
        for (i, nodes) in conn.chunks_exact(stride).enumerate() {
            if !self.elements.insert(ids[i]) {
                return false;
            }
            for (p, id) in pts.iter_mut().zip(&nodes[..corners]) {
                let Some(&j) = self.index.get(id) else {
                    return false;
                };
                let Some(xyz) = self.coords.get(3 * j..3 * j + 3) else {
                    return false;
                };
                *p = [xyz[0] as f64, xyz[1] as f64, xyz[2] as f64];
            }
            let mut volume = 0.;
            for t in tets.chunks_exact(4) {
                let a = pts[t[0] as usize];
                let u = sub(pts[t[1] as usize], a);
                let v = sub(pts[t[2] as usize], a);
                let w = sub(pts[t[3] as usize], a);
                volume += (u[0] * (v[1] * w[2] - v[2] * w[1]) - u[1] * (v[0] * w[2] - v[2] * w[0])
                    + u[2] * (v[0] * w[1] - v[1] * w[0]))
                    .abs()
                    / 6.;
            }
            if volume > 0. {
                if !densities[i].is_finite() {
                    return false;
                }
                let mass = volume * densities[i];
                self.total += mass;
                for id in nodes {
                    let Some(&j) = self.index.get(id) else {
                        return false;
                    };
                    if let Some((seen, order)) = &mut self.order {
                        if !seen[j] {
                            order.push(*id);
                            seen[j] = true;
                        }
                    }
                    self.masses[j] += mass / stride as f64;
                }
            }
        }
        true
    }

    pub fn finish(&mut self) -> f64 {
        self.coords = Vec::new();
        self.elements = FxHashSet::default();
        self.total
    }

    // Base excitation consumes a JS Map, whose insertion order affects load IDs.
    pub fn entries(&self) -> Vec<f64> {
        let Some((_, order)) = &self.order else {
            return vec![];
        };
        let mut pairs = Vec::with_capacity(2 * order.len());
        for id in order {
            pairs.push(*id as f64);
            pairs.push(self.masses[self.index[id]]);
        }
        pairs
    }

    pub fn project(&self, ids: &[i32], values: &[f64], width: usize) -> Vec<f64> {
        if width == 0 || values.len() / width != ids.len() {
            return vec![];
        }
        let mut out = vec![0.; 4];
        for (id, phi) in ids.iter().zip(values.chunks_exact(width)) {
            let Some(&j) = self.index.get(id) else {
                continue;
            };
            let m = self.masses[j];
            if m == 0. {
                continue;
            }
            let x = phi[0];
            let y = phi.get(1).copied().unwrap_or(0.);
            let z = phi.get(2).copied().unwrap_or(0.);
            out[0] += m * (x * x + y * y + z * z);
            out[1] += m * x;
            out[2] += m * y;
            out[3] += m * z;
        }
        out
    }
}

// Median splits stored in-place. Search the far half on equal distance too:
// the original field order decides ties, including coincident points.
struct Point {
    xyz: [f32; 3],
    index: i32,
}
const LEAF: usize = 32;
fn partition(points: &mut [Point], axis: usize) {
    if points.len() <= LEAF {
        return;
    }
    let (a, _, b) =
        points.select_nth_unstable_by(points.len() / 2, |p, q| p.xyz[axis].total_cmp(&q.xyz[axis]));
    partition(a, (axis + 1) % 3);
    partition(b, (axis + 1) % 3);
}

fn consider(p: &Point, q: &[f64], best: &mut (f64, i32)) {
    let x = p.xyz[0] as f64 - q[0];
    let y = p.xyz[1] as f64 - q[1];
    let z = p.xyz[2] as f64 - q[2];
    let d = x * x + y * y + z * z;
    if d < best.0 || (d == best.0 && p.index < best.1) {
        *best = (d, p.index);
    }
}

fn nearest(points: &[Point], axis: usize, q: &[f64], best: &mut (f64, i32)) {
    if points.len() <= LEAF {
        for p in points {
            consider(p, q, best);
        }
        return;
    }
    let (a, rest) = points.split_at(points.len() / 2);
    let pivot = &rest[0];
    consider(pivot, q, best);
    let delta = q[axis] - pivot.xyz[axis] as f64;
    let (near, far) = if delta < 0. {
        (a, &rest[1..])
    } else {
        (&rest[1..], a)
    };
    nearest(near, (axis + 1) % 3, q, best);
    if delta * delta <= best.0 {
        nearest(far, (axis + 1) % 3, q, best);
    }
}

#[wasm_bindgen(js_name = nearestGauss)]
pub fn nearest_gauss(coords: &[f32], queries: &[f64]) -> Vec<i32> {
    let mut points = Vec::with_capacity(coords.len() / 3);
    for (i, p) in coords.chunks_exact(3).enumerate() {
        if p.iter().all(|v| v.is_finite()) {
            points.push(Point {
                xyz: [p[0], p[1], p[2]],
                index: i as i32,
            });
        }
    }
    partition(&mut points, 0);
    queries
        .chunks_exact(3)
        .map(|q| {
            let mut best = (f64::INFINITY, -1);
            nearest(&points, 0, q, &mut best);
            best.1
        })
        .collect()
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn sparse_tet() {
        let mut m = WasmModalMass::new(
            &[4, 10, 7, 5],
            vec![0., 0., 0., 1., 0., 0., 0., 1., 0., 0., 0., 1.],
            1,
            true,
        );
        assert!(m.block(&[2], &[10, 4, 7, 5], 4, 4, &[0, 1, 2, 3], &[6.]));
        assert_eq!(m.finish(), 1.);
        assert_eq!(m.entries(), vec![10., 0.25, 4., 0.25, 7., 0.25, 5., 0.25]);
        assert_eq!(m.project(&[4, 7, 10, 5], &[1.; 4], 1), vec![1., 1., 0., 0.]);
    }

    #[test]
    fn ties_across_partitions() {
        let mut coords = vec![1., 0., 0., -1., 0., 0.];
        for i in 2..100 {
            coords.extend([i as f32, 0., 0.]);
        }
        assert_eq!(
            nearest_gauss(&coords, &[0., 0., 0., 50., 0., 0.]),
            vec![0, 50]
        );
        assert_eq!(nearest_gauss(&[f32::NAN; 3], &[0.; 3]), vec![-1]);
    }
}

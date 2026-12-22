//! Exact nearest-point lookup: the same answer as scanning every point for the
//! smallest squared distance (first index on a tie), without the scan.

type V3 = [f64; 3];

fn dist2(a: V3, b: V3) -> f64 {
    let dx = a[0] - b[0];
    let dy = a[1] - b[1];
    let dz = a[2] - b[2];
    dx * dx + dy * dy + dz * dz
}

/// Points in a uniform grid, about two per cell. Non-finite points are left
/// out: a scan never picks them either, since their distance compares false.
pub(crate) struct NearestPoint {
    points: Vec<V3>,
    min: V3,
    h: f64,
    dims: [i64; 3],
    start: Vec<u32>,
    items: Vec<u32>,
}

impl NearestPoint {
    pub(crate) fn build(points: Vec<V3>) -> NearestPoint {
        let finite = |p: &V3| p.iter().all(|x| x.is_finite());
        let mut min = [f64::INFINITY; 3];
        let mut max = [f64::NEG_INFINITY; 3];
        for p in points.iter().filter(|p| finite(p)) {
            for a in 0..3 {
                min[a] = min[a].min(p[a]);
                max[a] = max[a].max(p[a]);
            }
        }
        let ext = [max[0] - min[0], max[1] - min[1], max[2] - min[2]];
        // Cell size from the longest side, coarsened until the grid is no larger than the data.
        let longest = ext[0].max(ext[1]).max(ext[2]);
        let budget = (points.len() / 2).max(1) as f64;
        let mut h = if longest > 0.0 && longest.is_finite() { longest / budget } else { 1.0 };
        let dims_at = |h: f64| ext.map(|e| if e > 0.0 { (e / h).floor() + 1.0 } else { 1.0 });
        while dims_at(h).iter().product::<f64>() > budget.max(8.0) {
            h *= 1.25;
        }
        let dims = dims_at(h).map(|d| d as i64);
        let mut grid = NearestPoint { points, min, h, dims, start: Vec::new(), items: Vec::new() };
        let mut start = vec![0u32; (dims[0] * dims[1] * dims[2]) as usize + 1];
        for p in grid.points.iter().filter(|p| finite(p)) {
            start[grid.key(grid.cell_of(p)) + 1] += 1;
        }
        for i in 1..start.len() {
            start[i] += start[i - 1];
        }
        let mut items = vec![0u32; start[start.len() - 1] as usize];
        let mut next = start.clone();
        for (i, p) in grid.points.iter().enumerate().filter(|(_, p)| finite(p)) {
            let at = &mut next[grid.key(grid.cell_of(p))];
            items[*at as usize] = i as u32;
            *at += 1;
        }
        grid.start = start;
        grid.items = items;
        grid
    }

    fn cell_of(&self, p: &V3) -> [i64; 3] {
        let mut c = [0i64; 3];
        for a in 0..3 {
            c[a] = (((p[a] - self.min[a]) / self.h).floor()).clamp(0.0, (self.dims[a] - 1) as f64) as i64;
        }
        c
    }

    fn key(&self, c: [i64; 3]) -> usize {
        ((c[0] * self.dims[1] + c[1]) * self.dims[2] + c[2]) as usize
    }

    /// The index a full scan would return, or `None` when it would find nothing.
    pub(crate) fn find(&self, p: V3) -> Option<usize> {
        if self.items.is_empty() || !p.iter().all(|x| x.is_finite()) {
            return None;
        }
        let c = self.cell_of(&p);
        let mut best_d = f64::INFINITY;
        let mut best = u32::MAX;
        let mut r = 0i64;
        loop {
            let lo = [0, 1, 2].map(|a| (c[a] - r).max(0));
            let hi = [0, 1, 2].map(|a| (c[a] + r).min(self.dims[a] - 1));
            for ix in lo[0]..=hi[0] {
                for iy in lo[1]..=hi[1] {
                    // Only the shell at distance r is new; inside it just the two end cells are.
                    let shell = (ix - c[0]).abs() == r || (iy - c[1]).abs() == r;
                    let step = if shell || r == 0 { 1 } else { 2 * r };
                    let mut iz = if shell { lo[2] } else { c[2] - r };
                    while iz <= hi[2] {
                        if iz >= 0 {
                            let k = self.key([ix, iy, iz]);
                            for &i in &self.items[self.start[k] as usize..self.start[k + 1] as usize] {
                                let d = dist2(p, self.points[i as usize]);
                                if d < best_d || (d == best_d && i < best) {
                                    best_d = d;
                                    best = i;
                                }
                            }
                        }
                        iz += step;
                    }
                }
            }
            // Distance from p to the nearest face beyond which unvisited cells remain.
            let mut reach = f64::INFINITY;
            for a in 0..3 {
                if hi[a] < self.dims[a] - 1 {
                    reach = reach.min(self.min[a] + (hi[a] + 1) as f64 * self.h - p[a]);
                }
                if lo[a] > 0 {
                    reach = reach.min(p[a] - (self.min[a] + lo[a] as f64 * self.h));
                }
            }
            if reach == f64::INFINITY {
                break;
            }
            // Shrunk a little so rounding in the cell bounds can only cost an extra ring.
            let reach = (reach - self.h * 1e-6).max(0.0);
            if best != u32::MAX && reach * reach > best_d {
                break;
            }
            r += 1;
        }
        (best != u32::MAX).then_some(best as usize)
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn scan(points: &[V3], p: V3) -> Option<usize> {
        let mut best = None;
        let mut best_d = f64::INFINITY;
        for (i, q) in points.iter().enumerate() {
            let d = dist2(p, *q);
            if d < best_d {
                best_d = d;
                best = Some(i);
            }
        }
        best
    }

    #[test]
    fn matches_a_full_scan() {
        let mut state = 12345u64;
        let mut rnd = || {
            state = state.wrapping_mul(6364136223846793005).wrapping_add(1442695040888963407);
            (state >> 33) as f64 / (1u64 << 31) as f64
        };
        // Random, planar, collinear, lattice (many exact ties), single and duplicated points.
        for shape in 0..6 {
            for n in [1usize, 2, 17, 400] {
                let mut points: Vec<V3> = (0..n)
                    .map(|i| match shape {
                        0 => [rnd(), rnd(), rnd()],
                        1 => [rnd(), rnd(), 0.0],
                        2 => [rnd() * 100.0, 2.0, -1.0],
                        3 => [(i % 8) as f64, (i / 8 % 8) as f64, (i / 64) as f64],
                        4 => [5.0, 5.0, 5.0],
                        _ => [rnd() * 1e6, rnd(), rnd() * 1e-6],
                    })
                    .collect();
                if n > 2 {
                    points[1] = [f64::NAN, 0.0, 0.0];
                }
                let grid = NearestPoint::build(points.clone());
                for k in 0..200 {
                    let p = match k % 4 {
                        0 => [rnd(), rnd(), rnd()],
                        1 => [rnd() * 8.0 - 0.5, rnd() * 8.0, rnd() * 8.0],
                        2 => [(rnd() * 16.0).floor() / 2.0, (rnd() * 16.0).floor() / 2.0, 0.5],
                        _ => [rnd() * 1e4 - 5e3, -50.0, rnd() * 100.0],
                    };
                    assert_eq!(grid.find(p), scan(&points, p), "shape {shape} n {n} p {p:?}");
                }
            }
        }
        assert_eq!(NearestPoint::build(vec![]).find([0.0; 3]), None);
        assert_eq!(NearestPoint::build(vec![[0.0; 3]]).find([f64::NAN, 0.0, 0.0]), None);
    }
}

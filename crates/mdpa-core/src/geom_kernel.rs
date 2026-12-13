//! Per-cell geometry kernels behind `meshQuality.ts` and `meshSize.ts`
//! (roadmap item 87, Phase 3c). Operation order mirrors the TypeScript so the
//! results match bit for bit: edges are kept in first-seen order and every sum
//! runs in that order. Banding, statistics and outlier ids stay in TypeScript.

use crate::fxhash::FxHashMap;

type V = [f64; 3];

#[inline]
fn sub(a: V, b: V) -> V {
    [a[0] - b[0], a[1] - b[1], a[2] - b[2]]
}
#[inline]
fn dot(a: V, b: V) -> f64 {
    a[0] * b[0] + a[1] * b[1] + a[2] * b[2]
}
#[inline]
fn len(a: V) -> f64 {
    dot(a, a).sqrt()
}
fn angle_between(a: V, b: V) -> f64 {
    let la = len(a);
    let lb = len(b);
    if la == 0.0 || lb == 0.0 {
        return 0.0;
    }
    let mut c = dot(a, b) / (la * lb);
    if c > 1.0 {
        c = 1.0;
    } else if c < -1.0 {
        c = -1.0;
    }
    c.acos()
}

const RAD2DEG: f64 = 180.0 / std::f64::consts::PI;

/// Topology handed over from TypeScript: category 0 line, 1 surface, 2 volume;
/// `faces` is `[n, i0.., n, i0.., ...]`.
pub struct Topo<'a> {
    pub category: u32,
    pub corners: usize,
    pub faces: &'a [i32],
}

fn faces_of<'a>(t: &Topo<'a>) -> Vec<&'a [i32]> {
    let mut out = Vec::new();
    let mut i = 0;
    while i < t.faces.len() {
        let n = t.faces[i] as usize;
        out.push(&t.faces[i + 1..i + 1 + n]);
        i += 1 + n;
    }
    out
}

pub struct GeomMesh {
    index: FxHashMap<i32, u32>,
    coords: Vec<f32>,
    node_ids: Vec<i32>,
    // per canonical node index
    min_len: Vec<f64>,
    max_len: Vec<f64>,
    touched: Vec<u32>,
    nodal_h: Vec<f64>,
}

impl GeomMesh {
    pub fn new(node_ids: &[i32], coords: &[f32]) -> GeomMesh {
        let mut index = FxHashMap::default();
        index.reserve(node_ids.len());
        for (i, id) in node_ids.iter().enumerate() {
            index.insert(*id, i as u32);
        }
        GeomMesh {
            index,
            coords: coords.to_vec(),
            node_ids: node_ids.to_vec(),
            min_len: vec![f64::NAN; node_ids.len()],
            max_len: vec![f64::NAN; node_ids.len()],
            touched: Vec::new(),
            nodal_h: vec![f64::NAN; node_ids.len()],
        }
    }

    #[inline]
    fn point(&self, id: i32) -> Option<(u32, V)> {
        let i = *self.index.get(&id)?;
        let o = i as usize * 3;
        Some((i, [self.coords[o] as f64, self.coords[o + 1] as f64, self.coords[o + 2] as f64]))
    }

    /// Quality values per cell: `[edgeRatio, minAngle, maxAngle, charLen]`, NaN
    /// four-tuple for a cell that is skipped. Updates the gradation tables.
    pub fn quality_block(&mut self, t: &Topo, stride: usize, conn: &[i32], count: usize) -> Vec<f64> {
        let faces = faces_of(t);
        let mut sc = Scratch::default();
        let mut out = vec![f64::NAN; count * 4];
        let mut pts: Vec<V> = Vec::with_capacity(t.corners);
        let mut idx: Vec<u32> = Vec::with_capacity(t.corners);
        for i in 0..count {
            let base = i * stride;
            pts.clear();
            idx.clear();
            let mut ok = true;
            for k in 0..t.corners {
                match self.point(conn[base + k]) {
                    Some((ix, p)) => {
                        pts.push(p);
                        idx.push(ix);
                    }
                    None => {
                        ok = false;
                        break;
                    }
                }
            }
            if !ok {
                continue;
            }
            let g = match cell_geometry(&pts, t, &faces, &mut sc) {
                Some(g) => g,
                None => continue,
            };
            out[i * 4..i * 4 + 4].copy_from_slice(&g);
            let char_len = g[3];
            for k in 0..t.corners {
                // The TS keys by node id; resolve to the canonical index.
                let c = self.index[&conn[base + k]] as usize;
                let cur = self.min_len[c];
                if cur.is_nan() {
                    self.touched.push(c as u32);
                    self.min_len[c] = char_len;
                    self.max_len[c] = char_len;
                } else {
                    if char_len < cur {
                        self.min_len[c] = char_len;
                    }
                    if char_len > self.max_len[c] {
                        self.max_len[c] = char_len;
                    }
                }
            }
        }
        out
    }

    /// `maxL / minL` per touched node (first-touch order) where `minL > 0`.
    pub fn gradation(&self) -> Vec<f64> {
        let mut v = Vec::new();
        for &c in &self.touched {
            let min_l = self.min_len[c as usize];
            if min_l > 0.0 {
                v.push(self.max_len[c as usize] / min_l);
            }
        }
        v
    }

    /// Element size per cell (NaN when skipped); updates NODAL_H.
    pub fn size_block(&mut self, t: &Topo, stride: usize, conn: &[i32], count: usize) -> Vec<f64> {
        let faces = faces_of(t);
        let mut out = vec![f64::NAN; count];
        let mut edge_buf: Vec<(i32, f64)> = Vec::with_capacity(16);
        let mut pts: Vec<V> = Vec::with_capacity(stride);
        let mut idx: Vec<usize> = Vec::with_capacity(stride);
        for i in 0..count {
            let base = i * stride;
            pts.clear();
            idx.clear();
            let mut ok = true;
            for k in 0..stride {
                match self.point(conn[base + k]) {
                    Some((ix, p)) => {
                        pts.push(p);
                        idx.push(ix as usize);
                    }
                    None => {
                        ok = false;
                        break;
                    }
                }
            }
            if !ok || pts.len() < 2 {
                continue;
            }
            for k in 0..pts.len() - 1 {
                for l in k + 1..pts.len() {
                    let d = len(sub(pts[k], pts[l]));
                    let a = self.nodal_h[idx[k]];
                    if a.is_nan() || d < a {
                        self.nodal_h[idx[k]] = d;
                    }
                    let b = self.nodal_h[idx[l]];
                    if b.is_nan() || d < b {
                        self.nodal_h[idx[l]] = d;
                    }
                }
            }
            let take = t.corners.max(2).min(pts.len());
            if let Some(s) = mean_edge(&pts[..take], t, &faces, &mut edge_buf) {
                if s > 0.0 {
                    out[i] = s;
                }
            }
        }
        out
    }

    /// NODAL_H in model node order (NaN where the node was never touched).
    pub fn nodal_h_by_position(&self) -> Vec<f64> {
        self.node_ids
            .iter()
            .map(|id| self.nodal_h[self.index[id] as usize])
            .collect()
    }
}

fn mean_edge(pts: &[V], t: &Topo, faces: &[&[i32]], edges: &mut Vec<(i32, f64)>) -> Option<f64> {
    edges.clear();
    if t.category == 0 {
        if pts.len() < 2 {
            return None;
        }
        return Some(len(sub(pts[0], pts[1])));
    }
    if faces.is_empty() || pts.len() < t.corners {
        return None;
    }
    for face in faces {
        let n = face.len();
        for k in 0..n {
            let a = face[k];
            let b = face[(k + 1) % n];
            let key = if a < b { a * 64 + b } else { b * 64 + a };
            if !edges.iter().any(|e| e.0 == key) {
                edges.push((key, len(sub(pts[a as usize], pts[b as usize]))));
            }
        }
    }
    let mut sum = 0.0;
    for e in edges.iter() {
        sum += e.1;
    }
    if edges.is_empty() {
        None
    } else {
        Some(sum / edges.len() as f64)
    }
}

#[derive(Default)]
struct Scratch {
    edges: Vec<(i32, f64)>,
    /// (edge key, first apex, second apex, count)
    apexes: Vec<(i32, i32, i32, u32)>,
    angles: Vec<f64>,
}

fn cell_geometry(pts: &[V], t: &Topo, faces: &[&[i32]], sc: &mut Scratch) -> Option<[f64; 4]> {
    if faces.is_empty() || pts.len() < t.corners {
        return None;
    }
    sc.edges.clear();
    sc.apexes.clear();
    sc.angles.clear();
    let edges = &mut sc.edges;
    let apexes = &mut sc.apexes;
    let angles = &mut sc.angles;
    for face in faces {
        let n = face.len();
        for k in 0..n {
            let a = face[k];
            let b = face[(k + 1) % n];
            let key = if a < b { a * 64 + b } else { b * 64 + a };
            if !edges.iter().any(|e| e.0 == key) {
                edges.push((key, len(sub(pts[a as usize], pts[b as usize]))));
            }
            if t.category == 2 {
                if let Some(apex) = face.iter().copied().find(|&v| v != a && v != b) {
                    match apexes.iter_mut().find(|e| e.0 == key) {
                        Some(e) => {
                            if e.3 == 1 {
                                e.2 = apex;
                            }
                            e.3 += 1;
                        }
                        None => apexes.push((key, apex, 0, 1)),
                    }
                }
            }
        }
        if t.category == 1 {
            for k in 0..n {
                let prev = pts[face[(k + n - 1) % n] as usize];
                let cur = pts[face[k] as usize];
                let next = pts[face[(k + 1) % n] as usize];
                angles.push(angle_between(sub(prev, cur), sub(next, cur)) * RAD2DEG);
            }
        }
    }
    if t.category == 2 {
        for (key, a0, a1, cnt) in apexes.iter() {
            if *cnt < 2 {
                continue;
            }
            let a = (*key / 64) as usize;
            let b = (*key % 64) as usize;
            let u = sub(pts[b], pts[a]);
            let ul = len(u);
            if ul == 0.0 {
                continue;
            }
            let un = [u[0] / ul, u[1] / ul, u[2] / ul];
            let proj = |p: i32| -> V {
                let w = sub(pts[p as usize], pts[a]);
                let d = dot(w, un);
                [w[0] - d * un[0], w[1] - d * un[1], w[2] - d * un[2]]
            };
            angles.push(angle_between(proj(*a0), proj(*a1)) * RAD2DEG);
        }
    }
    let mut min_e = f64::INFINITY;
    let mut max_e = f64::NEG_INFINITY;
    let mut sum_e = 0.0;
    for e in edges.iter() {
        if e.1 < min_e {
            min_e = e.1;
        }
        if e.1 > max_e {
            max_e = e.1;
        }
        sum_e += e.1;
    }
    if edges.is_empty() || min_e == 0.0 || angles.is_empty() {
        return None;
    }
    let mut min_a = f64::INFINITY;
    let mut max_a = f64::NEG_INFINITY;
    for a in angles.iter() {
        if *a < min_a {
            min_a = *a;
        }
        if *a > max_a {
            max_a = *a;
        }
    }
    Some([max_e / min_e, min_a, max_a, sum_e / edges.len() as f64])
}

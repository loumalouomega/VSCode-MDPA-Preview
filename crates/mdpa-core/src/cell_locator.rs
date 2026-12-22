//! Strict uniform-grid point locator over a model's cell decomposition into
//! simplices, shared by the Rust/WASM streamline and particle tracers to mirror
//! `src/parser/cellLocator.ts` (roadmap item 87 follow-up).

use crate::fxhash::{FxHashMap, NodeIndex};

pub(crate) type V3 = [f64; 3];
pub(crate) const CONTAIN_EPS: f64 = 1e-9;

static TRI_TRIS: &[[u8; 3]] = &[[0, 1, 2]];
static QUAD_TRIS: &[[u8; 3]] = &[[0, 1, 2], [0, 2, 3]];
static TET_TETS: &[[u8; 4]] = &[[0, 1, 2, 3]];
static PYRAMID_TETS: &[[u8; 4]] = &[[0, 1, 2, 4], [0, 2, 3, 4]];
static WEDGE_TETS: &[[u8; 4]] = &[[0, 1, 2, 3], [1, 2, 3, 4], [2, 3, 4, 5]];
/// meshio++ simplexify of a linear wedge: the meshio wedge node order swaps
/// VTK corners 1/2 and 4/5 (`MESHIO_TO_VTK_ORDER.wedge`), so its local tet
/// table maps to these VTK-local sets. Quadratic wedges are unpermuted.
static MESHIO_WEDGE_TETS: &[[u8; 4]] = &[[0, 2, 1, 3], [2, 1, 3, 5], [1, 3, 5, 4]];
static HEX_TETS: &[[u8; 4]] = &[
    [0, 1, 2, 6],
    [0, 2, 3, 6],
    [0, 3, 7, 6],
    [0, 7, 4, 6],
    [0, 4, 5, 6],
    [0, 5, 1, 6],
];

enum Decomp {
    Tris(&'static [[u8; 3]]),
    Tets(&'static [[u8; 4]]),
}

fn decomp_for(cell_type: Option<i32>, meshio: bool) -> Option<Decomp> {
    match cell_type? {
        5 | 22 => Some(Decomp::Tris(TRI_TRIS)),
        9 | 23 | 28 => Some(Decomp::Tris(QUAD_TRIS)),
        10 | 24 => Some(Decomp::Tets(TET_TETS)),
        14 | 27 => Some(Decomp::Tets(PYRAMID_TETS)),
        13 => Some(Decomp::Tets(if meshio { MESHIO_WEDGE_TETS } else { WEDGE_TETS })),
        26 => Some(Decomp::Tets(WEDGE_TETS)),
        12 | 25 | 29 => Some(Decomp::Tets(HEX_TETS)),
        _ => None,
    }
}

fn sub(a: V3, b: V3) -> V3 {
    [a[0] - b[0], a[1] - b[1], a[2] - b[2]]
}
fn dot(a: V3, b: V3) -> f64 {
    a[0] * b[0] + a[1] * b[1] + a[2] * b[2]
}
fn cross(a: V3, b: V3) -> V3 {
    [
        a[1] * b[2] - a[2] * b[1],
        a[2] * b[0] - a[0] * b[2],
        a[0] * b[1] - a[1] * b[0],
    ]
}
pub(crate) fn hypot3(a: f64, b: f64, c: f64) -> f64 {
    a.hypot(b).hypot(c)
}

pub(crate) fn tet_weights(p: V3, a: V3, b: V3, c: V3, d: V3) -> Option<[f64; 4]> {
    let v0 = sub(b, a);
    let v1 = sub(c, a);
    let v2 = sub(d, a);
    let det = dot(v0, cross(v1, v2));
    if !(det.abs() > 0.0) {
        return None;
    }
    let vp = sub(p, a);
    let w1 = dot(vp, cross(v1, v2)) / det;
    let w2 = dot(v0, cross(vp, v2)) / det;
    let w3 = dot(v0, cross(v1, vp)) / det;
    Some([1.0 - w1 - w2 - w3, w1, w2, w3])
}

pub(crate) fn tri_weights(p: V3, a: V3, b: V3, c: V3) -> Option<[f64; 3]> {
    let n = cross(sub(b, a), sub(c, a));
    let nn = dot(n, n);
    if !(nn > 0.0) {
        return None;
    }
    let w0 = dot(cross(sub(b, p), sub(c, p)), n) / nn;
    let w1 = dot(cross(sub(c, p), sub(a, p)), n) / nn;
    Some([w0, w1, 1.0 - w0 - w1])
}

#[derive(Clone)]
pub(crate) struct Simplex {
    pub p: [f64; 12],
    pub min: V3,
    pub max: V3,
    pub diag2: f64,
    pub ids: [i32; 4],
    pub len: u8,
}

pub(crate) fn js_max(a: f64, b: f64) -> f64 {
    if a.is_nan() || b.is_nan() {
        f64::NAN
    } else if a > b {
        a
    } else {
        b
    }
}

pub(crate) fn js_min(a: f64, b: f64) -> f64 {
    if a.is_nan() || b.is_nan() {
        f64::NAN
    } else if a < b {
        a
    } else {
        b
    }
}

#[derive(Clone, Copy)]
pub(crate) struct BlockMeta {
    pub vtk: Option<i32>,
    pub count: usize,
    pub stride: usize,
}

pub(crate) fn parse_block_metas(blocks: Option<&serde_json::Value>) -> (Vec<BlockMeta>, usize, usize) {
    let mut block_metas = Vec::new();
    let mut tet_cap = 0usize;
    let mut tri_cap = 0usize;
    if let Some(arr) = blocks.and_then(|b| b.as_array()) {
        for b in arr {
            let vtk = if b["vtkCellType"].is_null() {
                None
            } else {
                b["vtkCellType"].as_i64().map(|v| v as i32)
            };
            let count = b["count"].as_u64().unwrap_or(0) as usize;
            let stride = b["stride"].as_u64().unwrap_or(0) as usize;
            if let Some(d) = decomp_for(vtk, false) {
                match d {
                    Decomp::Tets(t) => {
                        tet_cap = tet_cap.saturating_add(count.saturating_mul(t.len()));
                    }
                    Decomp::Tris(t) => {
                        tri_cap = tri_cap.saturating_add(count.saturating_mul(t.len()));
                    }
                }
            }
            block_metas.push(BlockMeta { vtk, count, stride });
        }
    }
    (block_metas, tet_cap, tri_cap)
}

fn build_simplex(corners: &[i32], pts: &[V3], t: &[u8], out: &mut Vec<Simplex>) {
    let len = t.len();
    let mut p = [0.0f64; 12];
    let mut min = [f64::INFINITY; 3];
    let mut max = [f64::NEG_INFINITY; 3];
    let mut ids = [0i32; 4];
    for (j, &k) in t.iter().enumerate() {
        let idx = k as usize;
        let pt = pts[idx];
        p[j * 3] = pt[0];
        p[j * 3 + 1] = pt[1];
        p[j * 3 + 2] = pt[2];
        ids[j] = corners[idx];
        for a in 0..3 {
            if pt[a] < min[a] {
                min[a] = pt[a];
            }
            if pt[a] > max[a] {
                max[a] = pt[a];
            }
        }
    }
    let diag2 = (max[0] - min[0]).powi(2)
        + (max[1] - min[1]).powi(2)
        + (max[2] - min[2]).powi(2);
    out.push(Simplex {
        p,
        min,
        max,
        diag2,
        ids,
        len: len as u8,
    });
}

pub(crate) fn collect_block(
    vtk_type: Option<i32>,
    count: usize,
    stride: usize,
    connectivity: &[i32],
    node_index: &NodeIndex,
    coords: &[f32],
    tets: &mut Vec<Simplex>,
    tris: &mut Vec<Simplex>,
) {
    collect_block_flavor(vtk_type, count, stride, connectivity, node_index, coords, tets, tris, false);
}

/// Like `collect_block`, but decomposes cells exactly as meshio++'s
/// `simplexify` does (the linear wedge diagonal differs).
pub(crate) fn collect_block_meshio(
    vtk_type: Option<i32>,
    count: usize,
    stride: usize,
    connectivity: &[i32],
    node_index: &NodeIndex,
    coords: &[f32],
    tets: &mut Vec<Simplex>,
    tris: &mut Vec<Simplex>,
) {
    collect_block_flavor(vtk_type, count, stride, connectivity, node_index, coords, tets, tris, true);
}

fn collect_block_flavor(
    vtk_type: Option<i32>,
    count: usize,
    stride: usize,
    connectivity: &[i32],
    node_index: &NodeIndex,
    coords: &[f32],
    tets: &mut Vec<Simplex>,
    tris: &mut Vec<Simplex>,
    meshio: bool,
) {
    let Some(decomp) = decomp_for(vtk_type, meshio) else {
        return;
    };
    if stride == 0 {
        return;
    }
    for c in 0..count {
        let base = c * stride;
        let mut corners = [0i32; 8];
        let mut pts = [[0.0f64; 3]; 8];
        let mut ok = true;
        for k in 0..stride {
            let Some(&id) = connectivity.get(base + k) else {
                ok = false;
                break;
            };
            let Some(idx) = node_index.get(id) else {
                ok = false;
                break;
            };
            let o = idx as usize * 3;
            let p = [
                coords.get(o).copied().unwrap_or(f32::NAN) as f64,
                coords.get(o + 1).copied().unwrap_or(f32::NAN) as f64,
                coords.get(o + 2).copied().unwrap_or(f32::NAN) as f64,
            ];
            if k < 8 {
                corners[k] = id;
                pts[k] = p;
            }
        }
        if !ok {
            continue;
        }
        match &decomp {
            Decomp::Tets(table) => {
                for t in table.iter() {
                    build_simplex(&corners, &pts, t, tets);
                }
            }
            Decomp::Tris(table) => {
                for t in table.iter() {
                    build_simplex(&corners, &pts, t, tris);
                }
            }
        }
    }
}

/// The simplices overlapping each cell of a uniform grid, in ascending order.
///
/// One flat list with an offset per grid cell; a grid with far more cells than
/// simplices (a nearly flat box) keeps a hash map instead, so memory stays bounded.
pub(crate) enum Buckets {
    Dense { start: Vec<u32>, items: Vec<u32> },
    Sparse(FxHashMap<i64, Vec<u32>>),
}

impl Buckets {
    /// `dims` are the grid's cell counts; `boxes` yields each simplex's bounds.
    pub(crate) fn build<'a, I>(boxes: I, count: usize, origin: V3, h: f64, dims: [i64; 3]) -> Buckets
    where
        I: Iterator<Item = (&'a V3, &'a V3)> + Clone,
    {
        let [nx, ny, nz] = dims;
        let range = |min: &V3, max: &V3| {
            let mut lo = [0i64; 3];
            let mut hi = [0i64; 3];
            for a in 0..3 {
                lo[a] = js_max(0.0, ((min[a] - origin[a]) / h).floor()) as i64;
                hi[a] = js_min((dims[a] - 1) as f64, ((max[a] - origin[a]) / h).floor()) as i64;
            }
            (lo, hi)
        };
        // An inverted range (a simplex outside the grid) visits nothing.
        let visit = |f: &mut dyn FnMut(i64, u32)| {
            for (si, (min, max)) in boxes.clone().enumerate() {
                let (lo, hi) = range(min, max);
                for ix in lo[0]..=hi[0] {
                    for iy in lo[1]..=hi[1] {
                        for iz in lo[2]..=hi[2] {
                            f((ix * ny + iy) * nz + iz, si as u32);
                        }
                    }
                }
            }
        };
        let cells = nx as f64 * ny as f64 * nz as f64;
        if cells > count as f64 * 8.0 + 1024.0 {
            let mut map: FxHashMap<i64, Vec<u32>> =
                FxHashMap::with_capacity_and_hasher(count, Default::default());
            visit(&mut |k, si| map.entry(k).or_default().push(si));
            return Buckets::Sparse(map);
        }
        let mut start = vec![0u32; cells as usize + 1];
        visit(&mut |k, _| start[k as usize + 1] += 1);
        for i in 1..start.len() {
            start[i] += start[i - 1];
        }
        let mut items = vec![0u32; start[start.len() - 1] as usize];
        let mut next = start.clone();
        visit(&mut |k, si| {
            let at = &mut next[k as usize];
            items[*at as usize] = si;
            *at += 1;
        });
        Buckets::Dense { start, items }
    }

    /// `None` when no simplex overlaps the cell.
    #[inline]
    pub(crate) fn get(&self, key: i64) -> Option<&[u32]> {
        match self {
            Buckets::Dense { start, items } => {
                let (a, b) = (start[key as usize] as usize, start[key as usize + 1] as usize);
                (a < b).then(|| &items[a..b])
            }
            Buckets::Sparse(map) => map.get(&key).map(|v| v.as_slice()),
        }
    }
}

pub(crate) struct Locator {
    pub cell: f64,
    pub min: V3,
    pub nx: i64,
    pub ny: i64,
    pub nz: i64,
    buckets: Buckets,
}

impl Locator {
    #[inline]
    fn key(&self, ix: i64, iy: i64, iz: i64) -> i64 {
        (ix * self.ny + iy) * self.nz + iz
    }

    pub(crate) fn build(simplices: &[Simplex]) -> Result<Locator, String> {
        if simplices.is_empty() {
            return Err("The mesh has no cell with an interior (triangle, quad or volume cell) to interpolate in.".to_string());
        }
        let mut bmin = [f64::INFINITY; 3];
        let mut bmax = [f64::NEG_INFINITY; 3];
        for s in simplices {
            for a in 0..3 {
                if s.min[a] < bmin[a] {
                    bmin[a] = s.min[a];
                }
                if s.max[a] > bmax[a] {
                    bmax[a] = s.max[a];
                }
            }
        }
        let ext = [
            bmax[0] - bmin[0],
            bmax[1] - bmin[1],
            bmax[2] - bmin[2],
        ];
        let vol = js_max(ext[0] * ext[1] * ext[2], 0.0);
        let diag = (ext[0] * ext[0] + ext[1] * ext[1] + ext[2] * ext[2]).sqrt();
        let count = simplices.len() as f64;
        let mut h = if vol > 0.0 { (vol / count).cbrt() } else { 0.0 };
        if !(h > 0.0) {
            let area = js_max(ext[0] * ext[1], js_max(ext[1] * ext[2], ext[0] * ext[2]));
            h = if area > 0.0 { (area / count).sqrt() } else { diag };
        }
        if !(h > 0.0) {
            return Err("The mesh has no cell with an interior (triangle, quad or volume cell) to interpolate in.".to_string());
        }
        let nx = js_max(1.0, (ext[0] / h).ceil()) as i64;
        let ny = js_max(1.0, (ext[1] / h).ceil()) as i64;
        let nz = js_max(1.0, (ext[2] / h).ceil()) as i64;
        let boxes = simplices.iter().map(|s| (&s.min, &s.max));
        Ok(Locator {
            cell: h,
            min: bmin,
            nx,
            ny,
            nz,
            buckets: Buckets::build(boxes, simplices.len(), bmin, h, [nx, ny, nz]),
        })
    }

    pub(crate) fn locate(
        &self,
        simplices: &[Simplex],
        p: V3,
    ) -> Option<(usize, [f64; 4], u8)> {
        for a in 0..3 {
            if !p[a].is_finite() {
                return None;
            }
        }
        let slack = self.cell * 1e-6;
        let lim = [self.nx as f64, self.ny as f64, self.nz as f64];
        for a in 0..3 {
            if p[a] < self.min[a] - slack || p[a] > self.min[a] + lim[a] * self.cell + slack {
                return None;
            }
        }
        let ix = js_min(
            (self.nx - 1) as f64,
            js_max(0.0, ((p[0] - self.min[0]) / self.cell).floor()),
        ) as i64;
        let iy = js_min(
            (self.ny - 1) as f64,
            js_max(0.0, ((p[1] - self.min[1]) / self.cell).floor()),
        ) as i64;
        let iz = js_min(
            (self.nz - 1) as f64,
            js_max(0.0, ((p[2] - self.min[2]) / self.cell).floor()),
        ) as i64;
        let key = self.key(ix, iy, iz);
        let bucket = self.buckets.get(key)?;
        for &si in bucket {
            let s = &simplices[si as usize];
            let len = s.len as usize;
            let a = [s.p[0], s.p[1], s.p[2]];
            let b = [s.p[3], s.p[4], s.p[5]];
            let c = [s.p[6], s.p[7], s.p[8]];
            let weights = if len == 4 {
                let d = [s.p[9], s.p[10], s.p[11]];
                let Some(w) = tet_weights(p, a, b, c, d) else {
                    continue;
                };
                if !w.iter().all(|x| *x >= -CONTAIN_EPS) {
                    continue;
                }
                w
            } else if len == 3 {
                let Some(w3) = tri_weights(p, a, b, c) else {
                    continue;
                };
                if !w3.iter().all(|x| *x >= -CONTAIN_EPS) {
                    continue;
                }
                [w3[0], w3[1], w3[2], 0.0]
            } else {
                continue;
            };
            return Some((si as usize, weights, len as u8));
        }
        None
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn dense_and_sparse_buckets_agree() {
        let boxes: Vec<(V3, V3)> = (0..40)
            .map(|i| {
                let x = (i * 7 % 10) as f64;
                let y = (i * 3 % 10) as f64;
                ([x, y, 0.0], [x + 1.5, y + 0.5, 0.5])
            })
            .collect();
        let dims = [12, 11, 1];
        let it = boxes.iter().map(|(a, b)| (a, b));
        let dense = Buckets::build(it.clone(), 40, [0.0; 3], 1.0, dims);
        // A claimed count of 0 leaves only the constant allowance, so a finer grid goes sparse.
        let sparse = Buckets::build(it, 0, [0.0; 3], 0.1, [120, 110, 10]);
        assert!(matches!(dense, Buckets::Dense { .. }));
        assert!(matches!(sparse, Buckets::Sparse(_)));
        for ix in 0..12i64 {
            for iy in 0..11i64 {
                let want: Vec<u32> = (0..40u32)
                    .filter(|&i| {
                        let (a, b) = boxes[i as usize];
                        a[0].floor() as i64 <= ix && ix <= b[0].floor() as i64
                            && a[1].floor() as i64 <= iy && iy <= b[1].floor() as i64
                    })
                    .collect();
                let got = dense.get(ix * 11 + iy).unwrap_or(&[]);
                assert_eq!(got, &want[..]);
            }
        }
        assert_eq!(sparse.get((5 * 110 + 5) * 10), sparse.get((5 * 110 + 5) * 10 + 1));
    }
}

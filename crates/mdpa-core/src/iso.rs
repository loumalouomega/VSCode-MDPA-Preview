//! Scalar isosurface extraction (roadmap item 87, isoSurface phase).
//!
//! Mirrors `src/parser/isoSurface.ts` whole: scalar-by-node reduction, the
//! cell decomposition tables (`cellDecomposition.ts`), quadratic and
//! symmetric (about-centres) subdivisions with welded virtual points,
//! marching tetrahedra/triangles, and edge welding — with a packed
//! `(lo, hi)` integer key replacing the TS `` `${lo}_${hi}` `` string key.
//! Float arithmetic order is mirrored so the f64 crossing points round to
//! the same f32 values the TS path produces.

use crate::fxhash::{FxHashMap, NodeIndex};

#[derive(Debug, Clone)]
pub struct BlockMeta {
    pub vtk_cell_type: Option<u32>,
    pub stride: usize,
    pub count: usize,
}

#[derive(Debug, Clone)]
pub struct VirtualPoint {
    pub sources: Vec<u8>,
    pub weights: Vec<f64>,
}

#[derive(Debug, Clone, Default)]
pub struct Decomp {
    pub corners: usize,
    pub tets: Option<Vec<[u8; 4]>>,
    pub tris: Option<Vec<[u8; 3]>>,
    pub virtuals: Vec<VirtualPoint>,
}

// VTK cell ids (geometryMap.ts).
const TRIANGLE: u32 = 5;
const QUAD: u32 = 9;
const TETRA: u32 = 10;
const HEXAHEDRON: u32 = 12;
const WEDGE: u32 = 13;
const PYRAMID: u32 = 14;
const QUADRATIC_TRIANGLE: u32 = 22;
const QUADRATIC_QUAD: u32 = 23;
const QUADRATIC_TETRA: u32 = 24;
const QUADRATIC_HEXAHEDRON: u32 = 25;
const QUADRATIC_WEDGE: u32 = 26;
const QUADRATIC_PYRAMID: u32 = 27;
const BIQUADRATIC_QUAD: u32 = 28;
const TRIQUADRATIC_HEXAHEDRON: u32 = 29;

fn tet_tets() -> Vec<[u8; 4]> {
    vec![[0, 1, 2, 3]]
}
fn pyramid_tets() -> Vec<[u8; 4]> {
    vec![[0, 1, 2, 4], [0, 2, 3, 4]]
}
fn wedge_tets() -> Vec<[u8; 4]> {
    vec![[0, 1, 2, 3], [1, 2, 3, 4], [2, 3, 4, 5]]
}
fn hex_tets() -> Vec<[u8; 4]> {
    vec![
        [0, 1, 2, 6], [0, 2, 3, 6], [0, 3, 7, 6],
        [0, 7, 4, 6], [0, 4, 5, 6], [0, 5, 1, 6],
    ]
}
fn tri_tris() -> Vec<[u8; 3]> {
    vec![[0, 1, 2]]
}
fn quad_tris() -> Vec<[u8; 3]> {
    vec![[0, 1, 2], [0, 2, 3]]
}

/// `decompositionFor` in cellDecomposition.ts (corners-only).
pub fn decomposition_for(cell_type: Option<u32>) -> Decomp {
    match cell_type {
        Some(TRIANGLE) | Some(QUADRATIC_TRIANGLE) => Decomp {
            corners: 3,
            tris: Some(tri_tris()),
            ..Default::default()
        },
        Some(QUAD) | Some(QUADRATIC_QUAD) | Some(BIQUADRATIC_QUAD) => Decomp {
            corners: 4,
            tris: Some(quad_tris()),
            ..Default::default()
        },
        Some(TETRA) | Some(QUADRATIC_TETRA) => Decomp {
            corners: 4,
            tets: Some(tet_tets()),
            ..Default::default()
        },
        Some(PYRAMID) | Some(QUADRATIC_PYRAMID) => Decomp {
            corners: 5,
            tets: Some(pyramid_tets()),
            ..Default::default()
        },
        Some(WEDGE) | Some(QUADRATIC_WEDGE) => Decomp {
            corners: 6,
            tets: Some(wedge_tets()),
            ..Default::default()
        },
        Some(HEXAHEDRON) | Some(QUADRATIC_HEXAHEDRON) | Some(TRIQUADRATIC_HEXAHEDRON) => Decomp {
            corners: 8,
            tets: Some(hex_tets()),
            ..Default::default()
        },
        _ => Decomp::default(),
    }
}

const HEX_CORNER: [[f64; 3]; 8] = [
    [0.0, 0.0, 0.0], [2.0, 0.0, 0.0], [2.0, 2.0, 0.0], [0.0, 2.0, 0.0],
    [0.0, 0.0, 2.0], [2.0, 0.0, 2.0], [2.0, 2.0, 2.0], [0.0, 2.0, 2.0],
];
const HEX_EDGES: [[usize; 2]; 12] = [
    [0, 1], [1, 2], [2, 3], [3, 0], [4, 5], [5, 6],
    [6, 7], [7, 4], [0, 4], [1, 5], [2, 6], [3, 7],
];
const HEX_FACES: [[usize; 4]; 6] = [
    [0, 4, 7, 3], [1, 2, 6, 5], [0, 1, 5, 4],
    [3, 7, 6, 2], [0, 3, 2, 1], [4, 5, 6, 7],
];
const QUAD_CORNER: [[f64; 2]; 4] = [[0.0, 0.0], [2.0, 0.0], [2.0, 2.0], [0.0, 2.0]];

fn mid3(pts: &[[f64; 3]]) -> [f64; 3] {
    let mut out = [0.0f64; 3];
    for p in pts {
        out[0] += p[0];
        out[1] += p[1];
        out[2] += p[2];
    }
    let n = pts.len() as f64;
    [out[0] / n, out[1] / n, out[2] / n]
}

fn hex27_subs() -> Vec<[u8; 8]> {
    let mut pos: Vec<[f64; 3]> = HEX_CORNER.to_vec();
    for e in &HEX_EDGES {
        pos.push(mid3(&[HEX_CORNER[e[0]], HEX_CORNER[e[1]]]));
    }
    for f in &HEX_FACES {
        pos.push(mid3(&f.iter().map(|&c| HEX_CORNER[c]).collect::<Vec<_>>()));
    }
    pos.push([1.0, 1.0, 1.0]);
    let at = |p: [f64; 3]| -> u8 {
        pos.iter()
            .position(|q| (0..3).all(|d| (q[d] - p[d]).abs() < 1e-9))
            .unwrap_or(0) as u8
    };
    let mut subs = Vec::new();
    for k in 0..2 {
        for j in 0..2 {
            for i in 0..2 {
                let o = [i as f64, j as f64, k as f64];
                subs.push([
                    at([o[0], o[1], o[2]]),
                    at([o[0] + 1.0, o[1], o[2]]),
                    at([o[0] + 1.0, o[1] + 1.0, o[2]]),
                    at([o[0], o[1] + 1.0, o[2]]),
                    at([o[0], o[1], o[2] + 1.0]),
                    at([o[0] + 1.0, o[1], o[2] + 1.0]),
                    at([o[0] + 1.0, o[1] + 1.0, o[2] + 1.0]),
                    at([o[0], o[1] + 1.0, o[2] + 1.0]),
                ]);
            }
        }
    }
    subs
}

fn quad9_subs() -> Vec<[u8; 4]> {
    let mut pos: Vec<[f64; 2]> = QUAD_CORNER.to_vec();
    for e in [[0usize, 1usize], [1, 2], [2, 3], [3, 0]] {
        let mut m = [0.0f64; 2];
        for c in e {
            m[0] += QUAD_CORNER[c][0];
            m[1] += QUAD_CORNER[c][1];
        }
        pos.push([m[0] / 2.0, m[1] / 2.0]);
    }
    pos.push([1.0, 1.0]);
    let at = |p: [f64; 2]| -> u8 {
        pos.iter()
            .position(|q| (0..2).all(|d| (q[d] - p[d]).abs() < 1e-9))
            .unwrap_or(0) as u8
    };
    let mut subs = Vec::new();
    for j in 0..2 {
        for i in 0..2 {
            let o = [i as f64, j as f64];
            subs.push([
                at([o[0], o[1]]),
                at([o[0] + 1.0, o[1]]),
                at([o[0] + 1.0, o[1] + 1.0]),
                at([o[0], o[1] + 1.0]),
            ]);
        }
    }
    subs
}

fn face_centre(corners: &[u8], edge_mids: &[u8]) -> VirtualPoint {
    let mut sources: Vec<u8> = corners.to_vec();
    sources.extend_from_slice(edge_mids);
    let mut weights: Vec<f64> = corners.iter().map(|_| -0.25).collect();
    weights.extend(edge_mids.iter().map(|_| 0.5));
    VirtualPoint { sources, weights }
}

fn hex20_virtuals() -> Vec<VirtualPoint> {
    let mut out: Vec<VirtualPoint> = HEX_FACES
        .iter()
        .map(|f| {
            let mids: Vec<u8> = HEX_EDGES
                .iter()
                .enumerate()
                .filter(|(_, e)| f.contains(&e[0]) && f.contains(&e[1]))
                .map(|(i, _)| (8 + i) as u8)
                .collect();
            face_centre(&f.iter().map(|&c| c as u8).collect::<Vec<_>>(), &mids)
        })
        .collect();
    let mut sources: Vec<u8> = (0..20).collect();
    let mut weights: Vec<f64> = HEX_CORNER.iter().map(|_| -0.25).collect();
    weights.extend(HEX_EDGES.iter().map(|_| 0.25));
    out.push(VirtualPoint { sources: std::mem::take(&mut sources), weights });
    out
}

const WEDGE15_SUBS: [[u8; 6]; 8] = [
    [0, 6, 8, 12, 15, 17], [6, 1, 7, 15, 13, 16], [8, 7, 2, 17, 16, 14], [6, 7, 8, 15, 16, 17],
    [12, 15, 17, 3, 9, 11], [15, 13, 16, 9, 4, 10], [17, 16, 14, 11, 10, 5], [15, 16, 17, 9, 10, 11],
];
const PYRAMID13_SUBS: [[u8; 5]; 6] = [
    [0, 5, 13, 8, 9], [1, 6, 13, 5, 10], [2, 7, 13, 6, 11],
    [3, 8, 13, 7, 12], [9, 10, 11, 12, 4], [9, 10, 11, 12, 13],
];
const PYRAMID13_TETS: [[u8; 4]; 4] = [[13, 5, 9, 10], [13, 6, 10, 11], [13, 7, 11, 12], [13, 8, 12, 9]];

fn sub_tets<const N: usize>(subs: &[[u8; N]], base: &[[u8; 4]]) -> Vec<[u8; 4]> {
    subs.iter().flat_map(|sub| base.iter().map(move |t| t.map(|k| sub[k as usize]))).collect()
}

fn sub_tris<const N: usize>(subs: &[[u8; N]], base: &[[u8; 3]]) -> Vec<[u8; 3]> {
    subs.iter().flat_map(|sub| base.iter().map(move |t| t.map(|k| sub[k as usize]))).collect()
}

/// `quadraticDecomposition` in isoSurface.ts.
pub fn quadratic_decomposition(cell_type: Option<u32>, stride: usize) -> Option<Decomp> {
    match cell_type {
        Some(QUADRATIC_TETRA) if stride >= 10 => Some(Decomp {
            corners: 10,
            tets: Some(vec![
                [0, 4, 6, 7], [1, 5, 4, 8], [2, 6, 5, 9], [3, 7, 9, 8],
                [4, 9, 5, 6], [4, 9, 6, 7], [4, 9, 7, 8], [4, 9, 8, 5],
            ]),
            ..Default::default()
        }),
        Some(QUADRATIC_TRIANGLE) if stride >= 6 => Some(Decomp {
            corners: 6,
            tris: Some(vec![[0, 3, 5], [3, 1, 4], [5, 4, 2], [3, 4, 5]]),
            ..Default::default()
        }),
        Some(TRIQUADRATIC_HEXAHEDRON) if stride >= 27 => Some(Decomp {
            corners: 27,
            tets: Some(sub_tets(&hex27_subs(), &hex_tets())),
            ..Default::default()
        }),
        Some(BIQUADRATIC_QUAD) if stride >= 9 => Some(Decomp {
            corners: 9,
            tris: Some(sub_tris(&quad9_subs(), &quad_tris())),
            ..Default::default()
        }),
        Some(QUADRATIC_HEXAHEDRON) if stride >= 20 => Some(Decomp {
            corners: 20,
            virtuals: hex20_virtuals(),
            tets: Some(sub_tets(&hex27_subs(), &hex_tets())),
            ..Default::default()
        }),
        Some(QUADRATIC_QUAD) if stride >= 8 => Some(Decomp {
            corners: 8,
            virtuals: vec![face_centre(&[0, 1, 2, 3], &[4, 5, 6, 7])],
            tris: Some(sub_tris(&quad9_subs(), &quad_tris())),
            ..Default::default()
        }),
        Some(QUADRATIC_WEDGE) if stride >= 15 => Some(Decomp {
            corners: 15,
            virtuals: vec![
                face_centre(&[0, 1, 4, 3], &[6, 13, 9, 12]),
                face_centre(&[1, 2, 5, 4], &[7, 14, 10, 13]),
                face_centre(&[2, 0, 3, 5], &[8, 12, 11, 14]),
            ],
            tets: Some(sub_tets(&WEDGE15_SUBS, &wedge_tets())),
            ..Default::default()
        }),
        Some(QUADRATIC_PYRAMID) if stride >= 13 => {
            let mut tets: Vec<[u8; 4]> = sub_tets(&PYRAMID13_SUBS, &pyramid_tets());
            tets.extend_from_slice(&PYRAMID13_TETS);
            Some(Decomp {
                corners: 13,
                virtuals: vec![face_centre(&[0, 1, 2, 3], &[5, 6, 7, 8])],
                tets: Some(tets),
                ..Default::default()
            })
        }
        _ => None,
    }
}

fn mean_virtual(sources: Vec<u8>) -> VirtualPoint {
    let w = 1.0 / sources.len() as f64;
    let n = sources.len();
    VirtualPoint { sources, weights: vec![w; n] }
}

fn about_centres(
    corners: usize,
    quads: &[&[u8]],
    tris: &[[u8; 3]],
) -> (Vec<VirtualPoint>, Vec<[u8; 4]>) {
    let body = (corners + quads.len()) as u8;
    let mut virtuals: Vec<VirtualPoint> = quads.iter().map(|q| mean_virtual(q.to_vec())).collect();
    virtuals.push(mean_virtual((0..corners as u8).collect()));
    let mut tets: Vec<[u8; 4]> = Vec::new();
    for (j, q) in quads.iter().enumerate() {
        let centre = (corners + j) as u8;
        for i in 0..4 {
            tets.push([q[i], q[(i + 1) % 4], centre, body]);
        }
    }
    for t in tris {
        tets.push([t[0], t[1], t[2], body]);
    }
    (virtuals, tets)
}

/// `symmetricDecomposition` in isoSurface.ts.
pub fn symmetric_decomposition(cell_type: Option<u32>, stride: usize) -> Option<Decomp> {
    match cell_type {
        Some(HEXAHEDRON) if stride >= 8 => {
            let owned: Vec<Vec<u8>> =
                HEX_FACES.iter().map(|f| f.iter().map(|&c| c as u8).collect()).collect();
            let quads: Vec<&[u8]> = owned.iter().map(|q| q.as_slice()).collect();
            let (virtuals, tets) = about_centres(8, &quads, &[]);
            Some(Decomp { corners: 8, tets: Some(tets), virtuals, ..Default::default() })
        }
        Some(WEDGE) if stride >= 6 => {
            let quads: [&[u8]; 3] = [&[0, 1, 4, 3], &[1, 2, 5, 4], &[2, 0, 3, 5]];
            let (virtuals, tets) = about_centres(6, &quads, &[[0, 1, 2], [3, 4, 5]]);
            Some(Decomp { corners: 6, tets: Some(tets), virtuals, ..Default::default() })
        }
        _ => None,
    }
}

pub struct IsoResult {
    pub points: Vec<f32>,
    pub triangles: Vec<u32>,
    pub lines: Vec<u32>,
    pub is_2d: bool,
}

pub struct IsoExtractor {
    pub iso_value: f64,
    pub components: usize,
    pub blocks_meta: Vec<BlockMeta>,
    pub node_ids: Vec<i32>,
    pub coords: Vec<f32>,
    pub blocks_conn: Vec<Vec<i32>>,
    pub field_ids: Vec<i32>,
    pub field_values: Vec<f64>,
    pub result: Option<IsoResult>,
}

/// Scalar per node id: the field's own rows, then the virtual points this run
/// created, whose ids count down from -1 in creation order.
struct Scalars {
    index: NodeIndex,
    rows: Vec<f64>,
    virtuals: Vec<f64>,
}

impl Scalars {
    #[inline]
    fn get(&self, id: i32) -> Option<f64> {
        if id < 0 {
            if let Some(&v) = self.virtuals.get(-(id as i64 + 1) as usize) {
                return Some(v);
            }
        }
        self.index.at(id).map(|i| self.rows[i])
    }
}

struct Contour {
    iso: f64,
    node_index: NodeIndex,
    coords: Vec<f32>,
    scalar: Scalars,
    virtual_ids: FxHashMap<Vec<i32>, i32>,
    virtual_coords: FxHashMap<i32, [f64; 3]>,
    points: Vec<f64>,
    edge_point: FxHashMap<(i32, i32), u32>,
    triangles: Vec<u32>,
    lines: Vec<u32>,
}

impl Contour {
    fn coord_of(&self, node_id: i32) -> Option<[f64; 3]> {
        if node_id < 0 {
            return self.virtual_coords.get(&node_id).copied();
        }
        let idx = self.node_index.at(node_id)?;
        let o = idx * 3;
        Some([
            self.coords[o] as f64,
            self.coords[o + 1] as f64,
            self.coords[o + 2] as f64,
        ])
    }

    fn crossing(&mut self, na: i32, nb: i32) -> Option<u32> {
        let lo = na.min(nb);
        let hi = na.max(nb);
        if let Some(&idx) = self.edge_point.get(&(lo, hi)) {
            return Some(idx);
        }
        let s_lo = self.scalar.get(lo)?;
        let s_hi = self.scalar.get(hi)?;
        let c_lo = self.coord_of(lo)?;
        let c_hi = self.coord_of(hi)?;
        let denom = s_hi - s_lo;
        let t = if denom == 0.0 { 0.5 } else { (self.iso - s_lo) / denom };
        let idx = (self.points.len() / 3) as u32;
        self.points.push(
            c_lo[0] + t * (c_hi[0] - c_lo[0]),
        );
        self.points.push(
            c_lo[1] + t * (c_hi[1] - c_lo[1]),
        );
        self.points.push(
            c_lo[2] + t * (c_hi[2] - c_lo[2]),
        );
        self.edge_point.insert((lo, hi), idx);
        Some(idx)
    }

    fn attach_virtuals(&mut self, decomp: &Decomp, corner: &mut Vec<i32>) -> bool {
        if decomp.virtuals.is_empty() {
            return true;
        }
        for v in &decomp.virtuals {
            let nodes: Vec<i32> = v.sources.iter().map(|&k| corner[k as usize]).collect();
            let mut key = nodes.clone();
            key.sort_unstable();
            let id = match self.virtual_ids.get(&key) {
                Some(&id) => id,
                None => {
                    let mut s = 0.0f64;
                    let mut c = [0.0f64; 3];
                    for (i, &node) in nodes.iter().enumerate() {
                        let (Some(sv), Some(cv)) =
                            (self.scalar.get(node), self.coord_of(node))
                        else {
                            return false;
                        };
                        s += v.weights[i] * sv;
                        c[0] += v.weights[i] * cv[0];
                        c[1] += v.weights[i] * cv[1];
                        c[2] += v.weights[i] * cv[2];
                    }
                    let id = -(self.virtual_ids.len() as i32 + 1);
                    self.virtual_ids.insert(key, id);
                    self.virtual_coords.insert(id, c);
                    self.scalar.virtuals.push(s);
                    id
                }
            };
            corner.push(id);
        }
        true
    }

    fn march_tet(&mut self, tet_nodes: [i32; 4]) {
        let mut below: Vec<i32> = Vec::with_capacity(4);
        let mut above: Vec<i32> = Vec::with_capacity(4);
        for n in tet_nodes {
            let s = self.scalar.get(n).unwrap_or(f64::INFINITY);
            if s < self.iso {
                below.push(n);
            } else {
                above.push(n);
            }
        }
        let emit = |out: &mut Vec<u32>, p: [Option<u32>; 3]| {
            if let [Some(a), Some(b), Some(c)] = p {
                out.push(a);
                out.push(b);
                out.push(c);
            }
        };
        match below.len() {
            1 | 3 => {
                let (apex, others) = if below.len() == 1 {
                    (below[0], &above[..])
                } else {
                    (above[0], &below[..])
                };
                let p = [
                    self.crossing(apex, others[0]),
                    self.crossing(apex, others[1]),
                    self.crossing(apex, others[2]),
                ];
                emit(&mut self.triangles, p);
            }
            2 => {
                let (b0, b1) = (below[0], below[1]);
                let (a0, a1) = (above[0], above[1]);
                let p00 = self.crossing(b0, a0);
                let p01 = self.crossing(b0, a1);
                let p11 = self.crossing(b1, a1);
                let p10 = self.crossing(b1, a0);
                emit(&mut self.triangles, [p00, p01, p11]);
                emit(&mut self.triangles, [p00, p11, p10]);
            }
            _ => {}
        }
    }

    fn march_tri(&mut self, tri_nodes: [i32; 3]) {
        let mut below: Vec<i32> = Vec::with_capacity(3);
        let mut above: Vec<i32> = Vec::with_capacity(3);
        for n in tri_nodes {
            let s = self.scalar.get(n).unwrap_or(f64::INFINITY);
            if s < self.iso {
                below.push(n);
            } else {
                above.push(n);
            }
        }
        if below.is_empty() || above.is_empty() {
            return;
        }
        let (apex, others) = if below.len() == 1 {
            (below[0], &above[..])
        } else {
            (above[0], &below[..])
        };
        let p0 = self.crossing(apex, others[0]);
        let p1 = self.crossing(apex, others[1]);
        if let (Some(p0), Some(p1)) = (p0, p1) {
            self.lines.push(p0);
            self.lines.push(p1);
        }
    }

    fn cell_corner(&self, conn: &[i32], base: usize, corners: usize) -> Option<Vec<i32>> {
        let mut corner: Vec<i32> = Vec::with_capacity(corners);
        for k in 0..corners {
            let nid = *conn.get(base + k)?;
            if self.scalar.get(nid).is_none() {
                return None;
            }
            corner.push(nid);
        }
        Some(corner)
    }
}

impl IsoExtractor {
    pub fn finish(&mut self) {
        if self.result.is_some() {
            return;
        }
        let node_index = NodeIndex::new(&self.node_ids);
        let mut rows: Vec<f64> = Vec::with_capacity(self.field_ids.len());
        for i in 0..self.field_ids.len() {
            let v = if self.components == 1 {
                self.field_values[i]
            } else {
                let mut sum = 0.0f64;
                for k in 0..self.components {
                    let x = self.field_values[i * self.components + k];
                    sum += x * x;
                }
                sum.sqrt()
            };
            rows.push(v);
        }
        let scalar = Scalars { index: NodeIndex::new(&self.field_ids), rows, virtuals: Vec::new() };
        let mut contour = Contour {
            iso: self.iso_value,
            node_index,
            coords: std::mem::take(&mut self.coords),
            scalar,
            virtual_ids: FxHashMap::default(),
            virtual_coords: FxHashMap::default(),
            points: Vec::new(),
            edge_point: FxHashMap::default(),
            triangles: Vec::new(),
            lines: Vec::new(),
        };

        let has_volume = self
            .blocks_meta
            .iter()
            .any(|b| decomposition_for(b.vtk_cell_type).tets.is_some());

        if has_volume {
            for (bi, meta) in self.blocks_meta.iter().enumerate() {
                let decomp = symmetric_decomposition(meta.vtk_cell_type, meta.stride)
                    .or_else(|| quadratic_decomposition(meta.vtk_cell_type, meta.stride))
                    .unwrap_or_else(|| decomposition_for(meta.vtk_cell_type));
                let Some(tets) = &decomp.tets else { continue };
                let conn: &[i32] = self.blocks_conn.get(bi).map(|v| v.as_slice()).unwrap_or(&[]);
                for ci in 0..meta.count {
                    let Some(mut corner) =
                        contour.cell_corner(conn, ci * meta.stride, decomp.corners)
                    else {
                        continue;
                    };
                    if !contour.attach_virtuals(&decomp, &mut corner) {
                        continue;
                    }
                    for tet in tets {
                        contour.march_tet(tet.map(|k| corner[k as usize]));
                    }
                }
            }
        } else {
            for (bi, meta) in self.blocks_meta.iter().enumerate() {
                let decomp = quadratic_decomposition(meta.vtk_cell_type, meta.stride)
                    .unwrap_or_else(|| decomposition_for(meta.vtk_cell_type));
                let Some(tris) = &decomp.tris else { continue };
                let conn: &[i32] = self.blocks_conn.get(bi).map(|v| v.as_slice()).unwrap_or(&[]);
                for ci in 0..meta.count {
                    let Some(mut corner) =
                        contour.cell_corner(conn, ci * meta.stride, decomp.corners)
                    else {
                        continue;
                    };
                    if !contour.attach_virtuals(&decomp, &mut corner) {
                        continue;
                    }
                    for tri in tris {
                        contour.march_tri(tri.map(|k| corner[k as usize]));
                    }
                }
            }
        }

        self.coords = contour.coords;
        let points: Vec<f32> = contour.points.iter().map(|&v| v as f32).collect();
        self.result = Some(IsoResult {
            points,
            triangles: contour.triangles,
            lines: contour.lines,
            is_2d: !has_volume,
        });
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn single_tet_contour() {
        // Unit tet, scalar = x coordinate; iso 0.5 crosses the three edges
        // from node 1 (x=0, below) to (x=1, above) -> one triangle.
        let mut ex = IsoExtractor {
            iso_value: 0.5,
            components: 1,
            blocks_meta: vec![BlockMeta { vtk_cell_type: Some(TETRA), stride: 4, count: 1 }],
            node_ids: vec![1, 2, 3, 4],
            coords: vec![0.0, 0.0, 0.0, 1.0, 0.0, 0.0, 0.0, 1.0, 0.0, 0.0, 0.0, 1.0],
            blocks_conn: vec![vec![1, 2, 3, 4]],
            field_ids: vec![1, 2, 3, 4],
            field_values: vec![0.0, 1.0, 1.0, 1.0],
            result: None,
        };
        ex.finish();
        let r = ex.result.unwrap();
        assert!(!r.is_2d);
        assert_eq!(r.triangles, vec![0, 1, 2]);
        assert_eq!(r.points.len(), 9);
        assert!((r.points[0] - 0.5).abs() < 1e-6);
    }
}

//! Edge/face defect walk behind `surfaceDefects.ts` (roadmap item 87, Phase
//! 3d): boundary edges, non-manifold edges, faces wound against a neighbour and
//! zero-area faces over the mesh's own surface cells. Orders match the TS
//! (edges in first-seen order; flagged faces by block then cell).

use crate::fxhash::NodeIndex;
use crate::node_key::{facet_key, NodeKeyTable};

struct Edge {
    lo: i32,
    hi: i32,
    count: u32,
    fwd: u32,
    bwd: u32,
    faces: [u32; 2],
    nfaces: u8,
}

pub struct SurfaceDefects {
    index: NodeIndex,
    coords: Vec<f32>,
    /// Position = index into `edges`.
    edge_ix: NodeKeyTable,
    edges: Vec<Edge>,
    /// (block seq, cell) per accepted face; position = face ref.
    faces: Vec<(u32, u32)>,
    degenerate: Vec<u32>,
    block_seq: u32,
}

impl SurfaceDefects {
    pub fn new(node_ids: &[i32], coords: &[f32]) -> SurfaceDefects {
        let index = NodeIndex::new(node_ids);
        SurfaceDefects {
            index,
            coords: coords.to_vec(),
            edge_ix: NodeKeyTable::default(),
            edges: Vec::new(),
            faces: Vec::new(),
            degenerate: Vec::new(),
            block_seq: 0,
        }
    }

    pub fn add_block(&mut self, corners: usize, stride: usize, conn: &[i32], count: usize) {
        let seq = self.block_seq;
        self.block_seq += 1;
        let mut ids: Vec<i32> = Vec::with_capacity(corners);
        let mut pos: Vec<usize> = Vec::with_capacity(corners);
        // An interior edge is shared by two faces.
        self.edge_ix.reserve(count * corners / 2 + count / 32);
        self.edges.reserve(count * corners / 2 + count / 32);
        for c in 0..count {
            ids.clear();
            pos.clear();
            let mut ok = true;
            for k in 0..corners {
                let id = conn[c * stride + k];
                match self.index.get(id) {
                    Some(i) => pos.push(i as usize * 3),
                    None => ok = false,
                }
                ids.push(id);
            }
            if !ok {
                continue;
            }
            let fref = self.faces.len() as u32;
            self.faces.push((seq, c as u32));

            let (mut nx, mut ny, mut nz) = (0f64, 0f64, 0f64);
            let n = ids.len();
            for i in 0..n {
                let a = pos[i];
                let b = pos[(i + 1) % n];
                let (ca, cb) = (&self.coords[a..a + 3], &self.coords[b..b + 3]);
                let (ax, ay, az) = (ca[0] as f64, ca[1] as f64, ca[2] as f64);
                let (bx, by, bz) = (cb[0] as f64, cb[1] as f64, cb[2] as f64);
                nx += (ay - by) * (az + bz);
                ny += (az - bz) * (ax + bx);
                nz += (ax - bx) * (ay + by);
            }
            // `!(Math.hypot(nx, ny, nz) > 0)`: an infinity wins over NaN in hypot.
            let any_inf = nx.is_infinite() || ny.is_infinite() || nz.is_infinite();
            let any_nan = nx.is_nan() || ny.is_nan() || nz.is_nan();
            let zero = nx == 0.0 && ny == 0.0 && nz == 0.0;
            if !any_inf && (any_nan || zero) {
                self.degenerate.push(fref);
            }

            for i in 0..n {
                let a = ids[i];
                let b = ids[(i + 1) % n];
                if a == b {
                    continue;
                }
                let (lo, hi) = if a < b { (a, b) } else { (b, a) };
                let (e, added) = self.edge_ix.insert(facet_key(&[lo, hi]));
                if added {
                    self.edges.push(Edge { lo, hi, count: 0, fwd: 0, bwd: 0, faces: [0; 2], nfaces: 0 });
                }
                let rec = &mut self.edges[e as usize];
                rec.count += 1;
                if a == lo {
                    rec.fwd += 1;
                } else {
                    rec.bwd += 1;
                }
                if rec.nfaces < 2 {
                    rec.faces[rec.nfaces as usize] = fref;
                    rec.nfaces += 1;
                }
            }
        }
    }

    pub fn face_count(&self) -> usize {
        self.faces.len()
    }

    pub fn boundary_edges(&self) -> Vec<i32> {
        self.edges.iter().filter(|e| e.count == 1).flat_map(|e| [e.lo, e.hi]).collect()
    }

    pub fn non_manifold_edges(&self) -> Vec<i32> {
        self.edges.iter().filter(|e| e.count >= 3).flat_map(|e| [e.lo, e.hi]).collect()
    }

    /// (block seq, cell) pairs, flattened, ascending by face ref.
    pub fn inconsistent_faces(&self) -> Vec<u32> {
        let mut refs: Vec<u32> = Vec::new();
        for e in &self.edges {
            if e.count == 1 || e.count >= 3 {
                continue;
            }
            if e.fwd == 2 || e.bwd == 2 {
                refs.extend_from_slice(&e.faces[..e.nfaces as usize]);
            }
        }
        refs.sort_unstable();
        refs.dedup();
        refs.iter().flat_map(|&r| [self.faces[r as usize].0, self.faces[r as usize].1]).collect()
    }

    pub fn degenerate_faces(&self) -> Vec<u32> {
        self.degenerate.iter().flat_map(|&r| [self.faces[r as usize].0, self.faces[r as usize].1]).collect()
    }
}

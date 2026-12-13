//! Boundary triangles for the STL/OBJ/PLY writers (roadmap item 87, Phase 3d):
//! the walk behind `writerCommon.ts`'s `surfaceTriangles`. Surface cells
//! contribute directly, volume faces seen exactly once are the boundary, and a
//! volume face already covered by a surface cell is skipped (unless
//! `volume_only`). Keys are sorted corner-index tuples instead of joined
//! strings; output order matches the TypeScript (surface cells in block order,
//! then boundary faces in first-seen order).

use crate::fxhash::{FxHashMap, FxHashSet};

const PAD: u32 = u32::MAX;
type Key = [u32; 4];

struct Block {
    volume: bool,
    corners: usize,
    /// `[n, i0.., n, i0.., ...]` face table (volume blocks only).
    faces: Vec<i32>,
    stride: usize,
    conn: Vec<i32>,
    count: usize,
}

pub struct SurfaceTris {
    index: FxHashMap<i32, u32>,
    blocks: Vec<Block>,
}

fn sorted_key(poly: &[u32]) -> Key {
    let mut k = [PAD; 4];
    for (i, v) in poly.iter().enumerate().take(4) {
        k[i] = *v;
    }
    let n = poly.len().min(4);
    k[..n].sort_unstable();
    k
}

impl SurfaceTris {
    pub fn new(node_ids: &[i32]) -> SurfaceTris {
        let mut index = FxHashMap::default();
        index.reserve(node_ids.len());
        for (i, id) in node_ids.iter().enumerate() {
            index.insert(*id, i as u32);
        }
        SurfaceTris { index, blocks: Vec::new() }
    }

    pub fn add_block(&mut self, volume: bool, corners: usize, faces: &[i32], stride: usize, conn: &[i32], count: usize) {
        self.blocks.push(Block { volume, corners, faces: faces.to_vec(), stride, conn: conn.to_vec(), count });
    }

    fn corner_indices(&self, b: &Block, c: usize, out: &mut Vec<u32>) -> bool {
        out.clear();
        for k in 0..b.corners {
            match self.index.get(&b.conn[c * b.stride + k]) {
                Some(i) => out.push(*i),
                None => return false,
            }
        }
        true
    }

    /// Flat triangle indices (0-based node positions).
    pub fn finish(&self, volume_only: bool) -> Vec<u32> {
        let mut tris: Vec<u32> = Vec::new();
        let mut ci: Vec<u32> = Vec::new();
        let fan = |poly: &[u32], tris: &mut Vec<u32>| {
            for i in 1..poly.len().saturating_sub(1) {
                tris.extend_from_slice(&[poly[0], poly[i], poly[i + 1]]);
            }
        };

        // Pass 1: surface cells.
        let mut surface_keys: FxHashSet<Key> = FxHashSet::default();
        for b in self.blocks.iter().filter(|b| !b.volume) {
            for c in 0..b.count {
                if !self.corner_indices(b, c, &mut ci) {
                    continue;
                }
                if !volume_only {
                    fan(&ci, &mut tris);
                }
                surface_keys.insert(sorted_key(&ci));
            }
        }

        // Pass 2: volume faces.
        let mut seen: FxHashMap<Key, u32> = FxHashMap::default();
        let mut polys: Vec<(Key, u8)> = Vec::new(); // first-seen poly (original order) + length
        let mut counts: Vec<u32> = Vec::new();
        let total_faces: usize = self.blocks.iter().filter(|b| b.volume).map(|b| b.count * 4).sum();
        seen.reserve(total_faces / 2 + 1024);
        let mut poly: Vec<u32> = Vec::with_capacity(4);
        for b in self.blocks.iter().filter(|b| b.volume) {
            for c in 0..b.count {
                if !self.corner_indices(b, c, &mut ci) {
                    continue;
                }
                let mut i = 0;
                while i < b.faces.len() {
                    let n = b.faces[i] as usize;
                    poly.clear();
                    for &li in &b.faces[i + 1..i + 1 + n] {
                        poly.push(ci[li as usize]);
                    }
                    i += 1 + n;
                    let key = sorted_key(&poly);
                    if !volume_only && surface_keys.contains(&key) {
                        continue;
                    }
                    match seen.get(&key) {
                        Some(&r) => counts[r as usize] += 1,
                        None => {
                            let mut orig = [PAD; 4];
                            for (j, v) in poly.iter().enumerate().take(4) {
                                orig[j] = *v;
                            }
                            seen.insert(key, polys.len() as u32);
                            polys.push((orig, poly.len().min(4) as u8));
                            counts.push(1);
                        }
                    }
                }
            }
        }
        for (r, (orig, n)) in polys.iter().enumerate() {
            if counts[r] == 1 {
                fan(&orig[..*n as usize], &mut tris);
            }
        }
        tris
    }
}

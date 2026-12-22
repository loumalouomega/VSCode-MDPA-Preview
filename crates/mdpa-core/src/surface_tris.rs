//! Boundary triangles for the STL/OBJ/PLY writers (roadmap item 87, Phase 3d):
//! the walk behind `writerCommon.ts`'s `surfaceTriangles`. Surface cells
//! contribute directly, volume faces seen exactly once are the boundary, and a
//! volume face already covered by a surface cell is skipped (unless
//! `volume_only`). Keys are sorted corner-index tuples instead of joined
//! strings; output order matches the TypeScript (surface cells in block order,
//! then boundary faces in first-seen order).

use crate::fxhash::NodeIndex;
use crate::node_key::{facet_key_u32, NodeKeyTable, PAD};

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
    index: NodeIndex,
    blocks: Vec<Block>,
}

impl SurfaceTris {
    pub fn new(node_ids: &[i32]) -> SurfaceTris {
        let index = NodeIndex::new(node_ids);
        SurfaceTris { index, blocks: Vec::new() }
    }

    pub fn add_block(&mut self, volume: bool, corners: usize, faces: &[i32], stride: usize, conn: &[i32], count: usize) {
        self.blocks.push(Block { volume, corners, faces: faces.to_vec(), stride, conn: conn.to_vec(), count });
    }

    fn corner_indices(&self, b: &Block, c: usize, out: &mut Vec<u32>) -> bool {
        out.clear();
        for k in 0..b.corners {
            match self.index.get(b.conn[c * b.stride + k]) {
                Some(i) => out.push(i),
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
        let mut surface_keys = NodeKeyTable::default();
        for b in self.blocks.iter().filter(|b| !b.volume) {
            for c in 0..b.count {
                if !self.corner_indices(b, c, &mut ci) {
                    continue;
                }
                if !volume_only {
                    fan(&ci, &mut tris);
                }
                surface_keys.insert(facet_key_u32(&ci));
            }
        }

        // Pass 2: volume faces.
                let mut polys: Vec<([u32; 4], u8)> = Vec::new(); // first-seen poly (original order) + length
        let mut counts: Vec<u32> = Vec::new();
        let total_faces: usize = self.blocks.iter().filter(|b| b.volume).map(|b| b.count * 4).sum();
        let want = total_faces / 2 + total_faces / 32 + 1024;
        let mut seen = NodeKeyTable::with_capacity(want);
        polys.reserve_exact(want);
        counts.reserve_exact(want);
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
                    let key = facet_key_u32(&poly);
                    if !volume_only && surface_keys.get(&key).is_some() {
                        continue;
                    }
                    let (r, added) = seen.insert(key);
                    if !added {
                        counts[r as usize] += 1;
                    } else {
                            let mut orig = [PAD; 4];
                            for (j, v) in poly.iter().enumerate().take(4) {
                                orig[j] = *v;
                            }
                            polys.push((orig, poly.len().min(4) as u8));
                            counts.push(1);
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

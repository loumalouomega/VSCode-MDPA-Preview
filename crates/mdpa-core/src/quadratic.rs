//! Mid-edge node insertion for `linearToQuadratic` (roadmap item 87, Phase 3b).
//!
//! Mirrors the edge kernel of `src/parser/linearToQuadratic.ts`: one new node per
//! unique undirected edge, numbered from `next_id` in first-seen order across
//! blocks, placed at the straight-edge midpoint, and appended to each cell's
//! connectivity in the VTK/Kratos edge order. Fields and SubModelParts stay in
//! TypeScript; only the per-edge dedup (a string-keyed `Map` there) runs here.

use crate::fxhash::FxHashMap;
use crate::geometry_map::vtk;

const LINE_EDGES: &[[usize; 2]] = &[[0, 1]];
const TRIANGLE_EDGES: &[[usize; 2]] = &[[0, 1], [1, 2], [2, 0]];
const QUAD_EDGES: &[[usize; 2]] = &[[0, 1], [1, 2], [2, 3], [3, 0]];
const TET_EDGES: &[[usize; 2]] = &[[0, 1], [1, 2], [2, 0], [0, 3], [1, 3], [2, 3]];
const HEX_EDGES: &[[usize; 2]] = &[
    [0, 1], [1, 2], [2, 3], [3, 0],
    [4, 5], [5, 6], [6, 7], [7, 4],
    [0, 4], [1, 5], [2, 6], [3, 7],
];
const WEDGE_EDGES: &[[usize; 2]] = &[
    [0, 1], [1, 2], [2, 0],
    [3, 4], [4, 5], [5, 3],
    [0, 3], [1, 4], [2, 5],
];
const PYRAMID_EDGES: &[[usize; 2]] = &[
    [0, 1], [1, 2], [2, 3], [3, 0],
    [0, 4], [1, 4], [2, 4], [3, 4],
];

pub fn edges_for(vtk_type: u32) -> Option<&'static [[usize; 2]]> {
    match vtk_type {
        vtk::LINE => Some(LINE_EDGES),
        vtk::TRIANGLE => Some(TRIANGLE_EDGES),
        vtk::QUAD => Some(QUAD_EDGES),
        vtk::TETRA => Some(TET_EDGES),
        vtk::HEXAHEDRON => Some(HEX_EDGES),
        vtk::WEDGE => Some(WEDGE_EDGES),
        vtk::PYRAMID => Some(PYRAMID_EDGES),
        _ => None,
    }
}

pub struct QuadraticBuilder {
    /// node id -> row; last occurrence wins, as `nodeIndexMap` does.
    index: FxHashMap<i32, u32>,
    coords: Vec<f32>,
    edge_mid: FxHashMap<(i32, i32), i32>,
    next_id: i32,
    pub new_ids: Vec<i32>,
    /// Sorted parent pairs `(lo, hi)`, flattened.
    pub parents: Vec<i32>,
    pub mid_coords: Vec<f32>,
}

impl QuadraticBuilder {
    pub fn new(node_ids: &[i32], node_count: usize, coords: &[f32], next_id: i32) -> Self {
        let n = node_count.min(node_ids.len());
        let mut index = FxHashMap::with_capacity_and_hasher(n, Default::default());
        for (i, &id) in node_ids[..n].iter().enumerate() {
            index.insert(id, i as u32);
        }
        QuadraticBuilder {
            index,
            coords: coords.to_vec(),
            edge_mid: FxHashMap::default(),
            next_id,
            new_ids: Vec::new(),
            parents: Vec::new(),
            mid_coords: Vec::new(),
        }
    }

    /// `model.coords[row * 3 + k]` as JS reads it: out of range is `undefined`,
    /// which turns the midpoint into NaN.
    fn coord(&self, id: i32, k: usize) -> f64 {
        match self.index.get(&id) {
            Some(&row) => self.coords.get(row as usize * 3 + k).map_or(f64::NAN, |&v| v as f64),
            None => f64::NAN,
        }
    }

    fn mid(&mut self, a: i32, b: i32) -> i32 {
        let (lo, hi) = if a < b { (a, b) } else { (b, a) };
        if let Some(&id) = self.edge_mid.get(&(lo, hi)) {
            return id;
        }
        let id = self.next_id;
        self.next_id += 1;
        self.edge_mid.insert((lo, hi), id);
        self.new_ids.push(id);
        self.parents.extend_from_slice(&[lo, hi]);
        // Midpoint keeps the TS argument order (a, b) of the first-seen edge.
        for k in 0..3 {
            let v = (self.coord(a, k) + self.coord(b, k)) / 2.0;
            self.mid_coords.push(v as f32);
        }
        id
    }

    /// New connectivity for one convertible block, or `None` for an
    /// unsupported cell type.
    pub fn convert_block(
        &mut self,
        vtk_type: u32,
        connectivity: &[i32],
        count: usize,
        stride: usize,
    ) -> Option<Vec<i32>> {
        let edges = edges_for(vtk_type)?;
        let new_stride = stride + edges.len();
        self.edge_mid.reserve(count * edges.len() / 2);
        let mut out = vec![0i32; count * new_stride];
        for c in 0..count {
            let src = c * stride;
            let dst = c * new_stride;
            for k in 0..stride {
                // A short array reads `undefined` in JS, which an Int32Array stores as 0.
                out[dst + k] = connectivity.get(src + k).copied().unwrap_or(0);
            }
            for (e, &[i, j]) in edges.iter().enumerate() {
                let a = connectivity.get(src + i).copied();
                let b = connectivity.get(src + j).copied();
                out[dst + stride + e] = match (a, b) {
                    (Some(a), Some(b)) => self.mid(a, b),
                    // Unreachable for well-formed blocks; the caller refuses them.
                    _ => 0,
                };
            }
        }
        Some(out)
    }
}

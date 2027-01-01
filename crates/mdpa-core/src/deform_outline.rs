//! Undeformed outline extraction mirroring `deformOutlineLines` in
//! `src/parser/render/deformOutline.ts` (roadmap item 87 follow-up): surface and
//! line cells emit all edges; volume cells emit boundary faces plus sharp
//! feature edges, with deduplication and an optional segment cap.

use kkss_common::cells::nodes::point_at;
use kkss_common::vec3::newell_normal;
use crate::fxhash::{FxHashMap, FxHashSet};
use wasm_bindgen::prelude::*;

const LINE_EDGES: &[(u8, u8)] = &[(0, 1)];
const TRI_EDGES: &[(u8, u8)] = &[(0, 1), (1, 2), (2, 0)];
const QUAD_EDGES: &[(u8, u8)] = &[(0, 1), (1, 2), (2, 3), (3, 0)];
const TET_EDGES: &[(u8, u8)] = &[
    (0, 1), (0, 2), (0, 3), (1, 2), (1, 3), (2, 3),
];
const PYRAMID_EDGES: &[(u8, u8)] = &[
    (0, 1), (1, 2), (2, 3), (3, 0), (0, 4), (1, 4), (2, 4), (3, 4),
];
const WEDGE_EDGES: &[(u8, u8)] = &[
    (0, 1), (1, 2), (2, 0), (3, 4), (4, 5), (5, 3), (0, 3), (1, 4), (2, 5),
];
const HEX_EDGES: &[(u8, u8)] = &[
    (0, 1), (1, 2), (2, 3), (3, 0), (4, 5), (5, 6), (6, 7), (7, 4),
    (0, 4), (1, 5), (2, 6), (3, 7),
];

const TET_FACES: &[&[u8]] = &[&[0, 1, 2], &[0, 1, 3], &[1, 2, 3], &[0, 2, 3]];
const PYRAMID_FACES: &[&[u8]] = &[
    &[0, 1, 2, 3],
    &[0, 1, 4],
    &[1, 2, 4],
    &[2, 3, 4],
    &[3, 0, 4],
];
const WEDGE_FACES: &[&[u8]] = &[
    &[0, 1, 2],
    &[3, 4, 5],
    &[0, 1, 4, 3],
    &[1, 2, 5, 4],
    &[2, 0, 3, 5],
];
const HEX_FACES: &[&[u8]] = &[
    &[0, 1, 2, 3],
    &[4, 5, 6, 7],
    &[0, 1, 5, 4],
    &[1, 2, 6, 5],
    &[2, 3, 7, 6],
    &[3, 0, 4, 7],
];

fn linear_of(t: i32) -> i32 {
    match t {
        21 => 3,
        22 => 5,
        34 => 5,
        23 => 9,
        28 => 9,
        24 => 10,
        27 => 14,
        26 => 13,
        32 => 13,
        25 => 12,
        29 => 12,
        _ => t,
    }
}

fn corners_of(t: i32) -> Option<usize> {
    match t {
        1 => Some(1),
        3 => Some(2),
        5 => Some(3),
        9 => Some(4),
        10 => Some(4),
        14 => Some(5),
        13 => Some(6),
        12 => Some(8),
        21 => Some(2),
        22 => Some(3),
        23 => Some(4),
        28 => Some(4),
        24 => Some(4),
        27 => Some(5),
        26 => Some(6),
        32 => Some(6),
        25 => Some(8),
        29 => Some(8),
        34 => Some(3),
        _ => None,
    }
}

fn edges_of(linear: i32) -> Option<&'static [(u8, u8)]> {
    match linear {
        3 => Some(LINE_EDGES),
        5 => Some(TRI_EDGES),
        9 => Some(QUAD_EDGES),
        10 => Some(TET_EDGES),
        14 => Some(PYRAMID_EDGES),
        13 => Some(WEDGE_EDGES),
        12 => Some(HEX_EDGES),
        _ => None,
    }
}

fn faces_of(linear: i32) -> Option<&'static [&'static [u8]]> {
    match linear {
        10 => Some(TET_FACES),
        14 => Some(PYRAMID_FACES),
        13 => Some(WEDGE_FACES),
        12 => Some(HEX_FACES),
        _ => None,
    }
}

#[derive(Clone, Copy, PartialEq, Eq, Hash)]
struct FaceKey {
    len: u8,
    nodes: [u32; 4],
}

#[derive(Clone, Copy)]
struct FaceRecord {
    use_count: u32,
    len: u8,
    nodes: [u32; 4],
}

#[derive(Clone, Copy, PartialEq, Eq, Hash)]
struct EdgeKey {
    a: u32,
    b: u32,
}

fn edge_key(a: u32, b: u32) -> EdgeKey {
    if a < b {
        EdgeKey { a, b }
    } else {
        EdgeKey { a: b, b: a }
    }
}

#[wasm_bindgen]
pub struct WasmDeformOutline {
    lines: Vec<u32>,
    segments: u64,
    truncated: bool,
    skipped_cells: u64,
}

#[wasm_bindgen]
impl WasmDeformOutline {
    #[wasm_bindgen(constructor)]
    pub fn new(
        cell_types: &[i32],
        cell_offsets: &[u32],
        cell_nodes: &[i32],
        coords: &[f32],
        cos_feature: f64,
        max_segments: f64,
    ) -> WasmDeformOutline {
        let cell_count = cell_types.len();
        // The corner positions of a cell, or `None` when it is incomplete.
        let corner_rows = |ci: usize| -> Option<[u32; 8]> {
            let corners = corners_of(cell_types[ci])?;
            let offset = |i: usize| cell_offsets.get(i).copied().unwrap_or(0) as usize;
            let (start, end) = (offset(ci), offset(ci + 1));
            if end.saturating_sub(start) < corners {
                return None;
            }
            let mut pos = [0u32; 8];
            for (k, p) in pos[..corners].iter_mut().enumerate() {
                *p = u32::try_from(*cell_nodes.get(start + k)?).ok()?;
            }
            Some(pos)
        };
        let mut skipped: u64 = 0;
        let mut faces: FxHashMap<FaceKey, FaceRecord> = FxHashMap::default();
        faces.reserve(cell_count.saturating_mul(2));

        // Phase 1: boundary faces of volume cells.
        for ci in 0..cell_count {
            let t = cell_types[ci];
            let linear = linear_of(t);
            let Some(face_defs) = faces_of(linear) else {
                continue;
            };
            let Some(pos) = corner_rows(ci) else {
                skipped += 1;
                continue;
            };
            for face in face_defs {
                let flen = face.len();
                let mut fpos = [0u32; 4];
                for j in 0..flen {
                    fpos[j] = pos[face[j] as usize];
                }
                let mut sorted = fpos;
                sorted[..flen].sort_unstable();
                let mut keynodes = [0u32; 4];
                keynodes[..flen].copy_from_slice(&sorted[..flen]);
                let key = FaceKey {
                    len: flen as u8,
                    nodes: keynodes,
                };
                match faces.get_mut(&key) {
                    Some(rec) => rec.use_count += 1,
                    None => {
                        faces.insert(
                            key,
                            FaceRecord {
                                use_count: 1,
                                len: flen as u8,
                                nodes: fpos,
                            },
                        );
                    }
                }
            }
        }

        // Boundary-face adjacency per edge, with Newell face normals.
        let mut edge_faces: FxHashMap<EdgeKey, Vec<[f64; 3]>> = FxHashMap::default();
        for rec in faces.values() {
            if rec.use_count != 1 {
                continue;
            }
            let len = rec.len as usize;
            if len < 2 {
                continue;
            }
            let points = rec.nodes.map(|n| point_at(coords, n as usize));
            let normal = newell_normal(&points[..len], [0.0; 3]);
            for e in 0..len {
                let a = rec.nodes[e];
                let b = rec.nodes[(e + 1) % len];
                edge_faces
                    .entry(edge_key(a, b))
                    .or_default()
                    .push(normal);
            }
        }

        // Phase 2: emit deduplicated edges in cell/edge order up to the cap.
        let mut lines: Vec<u32> = Vec::new();
        let mut seen: FxHashSet<EdgeKey> = FxHashSet::default();
        let mut truncated = false;
        let mut segments: u64 = 0;
        for ci in 0..cell_count {
            if truncated {
                break;
            }
            let t = cell_types[ci];
            let linear = linear_of(t);
            let Some(edge_defs) = edges_of(linear) else {
                skipped += 1;
                continue;
            };
            let Some(pos) = corner_rows(ci) else {
                skipped += 1;
                continue;
            };
            let volume = faces_of(linear).is_some();
            for &(ca, cb) in edge_defs {
                let a = pos[ca as usize];
                let b = pos[cb as usize];
                if volume {
                    let adj = edge_faces.get(&edge_key(a, b));
                    let want = match adj {
                        None => false,
                        Some(list) => {
                            if list.is_empty() {
                                false
                            } else if list.len() == 1 {
                                true
                            } else if list.len() == 2 {
                                let f = list[0];
                                let g = list[1];
                                let dot = f[0] * g[0] + f[1] * g[1] + f[2] * g[2];
                                dot.abs() <= cos_feature
                            } else {
                                true
                            }
                        }
                    };
                    if !want {
                        continue;
                    }
                }
                if (segments as f64) >= max_segments {
                    truncated = true;
                    break;
                }
                let key = edge_key(a, b);
                if seen.contains(&key) {
                    continue;
                }
                seen.insert(key);
                lines.push(2);
                lines.push(a);
                lines.push(b);
                segments += 1;
            }
        }

        WasmDeformOutline {
            lines,
            segments,
            truncated,
            skipped_cells: skipped,
        }
    }

    #[wasm_bindgen(js_name = lines)]
    pub fn lines(&self) -> js_sys::Uint32Array {
        js_sys::Uint32Array::from(self.lines.as_slice())
    }

    #[wasm_bindgen(js_name = segments)]
    pub fn segments(&self) -> f64 {
        self.segments as f64
    }

    #[wasm_bindgen(js_name = truncated)]
    pub fn truncated(&self) -> bool {
        self.truncated
    }

    #[wasm_bindgen(js_name = skippedCells)]
    pub fn skipped_cells(&self) -> f64 {
        self.skipped_cells as f64
    }
}

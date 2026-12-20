//! Undeformed outline extraction mirroring `deformOutlineLines` in
//! `src/parser/render/deformOutline.ts` (roadmap item 87 follow-up): surface and
//! line cells emit all edges; volume cells emit boundary faces plus sharp
//! feature edges, with deduplication and an optional segment cap.

use crate::fxhash::{FxHashMap, FxHashSet};
use wasm_bindgen::prelude::*;

fn hypot3(a: f64, b: f64, c: f64) -> f64 {
    if a.is_infinite() || b.is_infinite() || c.is_infinite() {
        return f64::INFINITY;
    }
    if a.is_nan() || b.is_nan() || c.is_nan() {
        return f64::NAN;
    }
    let m = a.abs().max(b.abs()).max(c.abs());
    if m == 0.0 {
        return 0.0;
    }
    let x = a / m;
    let y = b / m;
    let z = c / m;
    m * (x * x + y * y + z * z).sqrt()
}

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
            let Some(corners) = corners_of(t) else {
                skipped += 1;
                continue;
            };
            let start = cell_offsets.get(ci).copied().unwrap_or(0) as usize;
            let end = cell_offsets.get(ci + 1).copied().unwrap_or(0) as usize;
            if end.saturating_sub(start) < corners {
                skipped += 1;
                continue;
            }
            let mut pos = [0u32; 8];
            let mut ok = true;
            for k in 0..corners {
                let p = cell_nodes.get(start + k).copied().unwrap_or(-1);
                if p < 0 {
                    ok = false;
                    break;
                }
                pos[k] = p as u32;
            }
            if !ok {
                skipped += 1;
                continue;
            }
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
            let mut nx = 0.0f64;
            let mut ny = 0.0f64;
            let mut nz = 0.0f64;
            for i in 0..len {
                let j = (i + 1) % len;
                let ra = rec.nodes[i] as usize * 3;
                let rb = rec.nodes[j] as usize * 3;
                let x0 = coords.get(ra).copied().unwrap_or(f32::NAN) as f64;
                let y0 = coords.get(ra + 1).copied().unwrap_or(f32::NAN) as f64;
                let z0 = coords.get(ra + 2).copied().unwrap_or(f32::NAN) as f64;
                let x1 = coords.get(rb).copied().unwrap_or(f32::NAN) as f64;
                let y1 = coords.get(rb + 1).copied().unwrap_or(f32::NAN) as f64;
                let z1 = coords.get(rb + 2).copied().unwrap_or(f32::NAN) as f64;
                nx += (y0 - y1) * (z0 + z1);
                ny += (z0 - z1) * (x0 + x1);
                nz += (x0 - x1) * (y0 + y1);
            }
            let nlen = hypot3(nx, ny, nz);
            let normal = if nlen > 0.0 {
                [nx / nlen, ny / nlen, nz / nlen]
            } else {
                [0.0, 0.0, 0.0]
            };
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
            let Some(corners) = corners_of(t) else {
                skipped += 1;
                continue;
            };
            let start = cell_offsets.get(ci).copied().unwrap_or(0) as usize;
            let end = cell_offsets.get(ci + 1).copied().unwrap_or(0) as usize;
            if end.saturating_sub(start) < corners {
                skipped += 1;
                continue;
            }
            let mut pos = [0u32; 8];
            let mut ok = true;
            for k in 0..corners {
                let p = cell_nodes.get(start + k).copied().unwrap_or(-1);
                if p < 0 {
                    ok = false;
                    break;
                }
                pos[k] = p as u32;
            }
            if !ok {
                skipped += 1;
                continue;
            }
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

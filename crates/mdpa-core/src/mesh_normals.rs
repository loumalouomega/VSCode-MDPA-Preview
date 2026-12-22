//! Face normals and winding consistency, mirroring `src/parser/meshNormals.ts`.
//!
//! The TypeScript module stays the oracle and webview/Node fallback; this
//! Rust/WASM handle owns the string-key-free face/edge maps and the Newell
//! normal pass for large meshes.

use wasm_bindgen::prelude::*;
use crate::fxhash::{FxHashSet, NodeIndex};
use crate::node_key::{facet_key_u32, NodeKeyTable, PAD};

const TET_FACES: &[&[u8]] = &[&[0, 1, 2], &[0, 3, 1], &[0, 2, 3], &[1, 3, 2]];
const HEX_FACES: &[&[u8]] = &[
    &[0, 1, 2, 3], &[4, 7, 6, 5], &[0, 4, 5, 1],
    &[1, 5, 6, 2], &[2, 6, 7, 3], &[3, 7, 4, 0],
];
const WEDGE_FACES: &[&[u8]] = &[&[0, 1, 2], &[3, 5, 4], &[0, 3, 4, 1], &[1, 4, 5, 2], &[2, 5, 3, 0]];
const PYRAMID_FACES: &[&[u8]] = &[&[0, 3, 2, 1], &[0, 1, 4], &[1, 2, 4], &[2, 3, 4], &[3, 0, 4]];

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
enum Category { Point, Line, Surface, Volume, Unknown }

fn category(t: i32) -> Category {
    match t {
        1 => Category::Point,
        3 | 21 => Category::Line,
        5 | 22 | 9 | 23 | 28 => Category::Surface,
        10 | 24 | 12 | 25 | 29 | 13 | 26 | 14 | 27 | 42 => Category::Volume,
        _ => Category::Unknown,
    }
}

fn corner_count(t: i32) -> usize {
    match t {
        1 => 1,
        3 | 21 => 2,
        5 | 22 => 3,
        9 | 23 | 28 | 10 | 24 => 4,
        14 | 27 => 5,
        13 | 26 => 6,
        12 | 25 | 29 => 8,
        _ => 0,
    }
}

fn volume_faces(t: i32) -> &'static [&'static [u8]] {
    match t {
        10 | 24 => TET_FACES,
        12 | 25 | 29 => HEX_FACES,
        13 | 26 => WEDGE_FACES,
        14 | 27 => PYRAMID_FACES,
        _ => &[],
    }
}

/// A face of at most four corners in its own winding.
#[derive(Clone, Copy)]
struct Poly { nodes: [u32; 4], len: u8, entity_id: i32 }

impl Poly {
    fn nodes(&self) -> &[u32] { &self.nodes[..self.len as usize] }
}

struct FaceRec { poly: Poly, shared: bool }
struct NormalsResult {
    centroids: Vec<f64>,
    normals: Vec<f64>,
    count: usize,
    inconsistent: usize,
    inconsistent_ids: Vec<i32>,
    degenerate: usize,
}

#[wasm_bindgen]
pub struct WasmMeshNormals {
    index: NodeIndex,
    coords: Vec<f32>,
    polys: Vec<Poly>,
    /// Position = index into `face_order`.
    face_records: NodeKeyTable,
    face_order: Vec<FaceRec>,
    result: Option<NormalsResult>,
}

#[wasm_bindgen]
impl WasmMeshNormals {
    #[wasm_bindgen(constructor)]
    pub fn new(node_ids: &[i32], coords: &[f32]) -> WasmMeshNormals {
        let index = NodeIndex::new(node_ids);
        WasmMeshNormals {
            index,
            coords: coords.to_vec(),
            polys: Vec::new(),
            face_records: NodeKeyTable::default(),
            face_order: Vec::new(),
            result: None,
        }
    }

    #[wasm_bindgen(js_name = addBlock)]
    pub fn add_block(
        &mut self,
        vtk_type: i32,
        count: usize,
        stride: usize,
        entity_ids: &[i32],
        connectivity: &[i32],
    ) {
        let cat = category(vtk_type);
        if cat != Category::Surface && cat != Category::Volume {
            return;
        }
        let ccount = corner_count(vtk_type);
        let corners = if ccount == 0 { stride } else { ccount.min(stride) };
        if stride == 0 || corners == 0 {
            return;
        }
        if cat == Category::Volume {
            let slots = count * volume_faces(vtk_type).len();
            let want = slots / 2 + slots / 32;
            self.face_records.reserve(want);
            self.face_order.reserve_exact(want);
        } else {
            self.polys.reserve(count);
        }
        for c in 0..count {
            let base = c * stride;
            if base + corners > connectivity.len() {
                continue;
            }
            let mut ci = [PAD; 8];
            let mut ok = true;
            for k in 0..corners {
                match self.index.get(connectivity[base + k]) {
                    Some(idx) => ci[k] = idx,
                    None => { ok = false; break; }
                }
            }
            if !ok { continue; }
            let entity_id = entity_ids.get(c).copied().unwrap_or(0);
            if cat == Category::Surface {
                self.polys.push(Poly { nodes: [ci[0], ci[1], ci[2], ci[3]], len: corners as u8, entity_id });
            } else {
                for face in volume_faces(vtk_type) {
                    let mut nodes = [PAD; 4];
                    for (n, &li) in nodes.iter_mut().zip(face.iter()) {
                        *n = ci[li as usize];
                    }
                    let (at, added) = self.face_records.insert(facet_key_u32(&nodes[..face.len()]));
                    if added {
                        let poly = Poly { nodes, len: face.len() as u8, entity_id };
                        self.face_order.push(FaceRec { poly, shared: false });
                    } else {
                        self.face_order[at as usize].shared = true;
                    }
                }
            }
        }
    }

    #[wasm_bindgen(js_name = finish)]
    pub fn finish(&mut self) {
        if self.result.is_some() { return; }
        // Free the lookup before the output grows.
        self.face_records = NodeKeyTable::default();
        let mut polys = std::mem::take(&mut self.polys);
        polys.extend(self.face_order.drain(..).filter(|r| !r.shared).map(|r| r.poly));
        self.face_order = Vec::new();
        let total = polys.len();
        let mut centroids: Vec<f64> = Vec::with_capacity(total * 3);
        let mut normals: Vec<f64> = Vec::with_capacity(total * 3);
        let mut count = 0usize;
        let mut degenerate = 0usize;
        // Directed edge -> the face that first used it.
        let mut directed = NodeKeyTable::with_capacity(polys.iter().map(|p| p.len as usize).sum());
        let mut directed_owner: Vec<i32> = Vec::new();
        let mut seen_flipped: FxHashSet<i32> = FxHashSet::default();
        let mut flipped: Vec<i32> = Vec::new();
        let coords = &self.coords;
        for p in &polys {
            let poly = p.nodes();
            let len = poly.len();
            if len == 0 { continue; }
            let (mut nx, mut ny, mut nz) = (0.0f64, 0.0f64, 0.0f64);
            for i in 0..len {
                let a = poly[i] as usize * 3;
                let b = poly[(i + 1) % len] as usize * 3;
                if a + 2 >= coords.len() || b + 2 >= coords.len() {
                    continue;
                }
                let ax = coords[a] as f64;
                let ay = coords[a + 1] as f64;
                let az = coords[a + 2] as f64;
                let bx = coords[b] as f64;
                let by = coords[b + 1] as f64;
                let bz = coords[b + 2] as f64;
                nx += (ay - by) * (az + bz);
                ny += (az - bz) * (ax + bx);
                nz += (ax - bx) * (ay + by);
            }
            let nlen = (nx * nx + ny * ny + nz * nz).sqrt();
            if !(nlen > 0.0) {
                degenerate += 1;
                continue;
            }
            let (mut cx, mut cy, mut cz) = (0.0f64, 0.0f64, 0.0f64);
            for &node in poly {
                let o = node as usize * 3;
                if o + 2 < coords.len() {
                    cx += coords[o] as f64;
                    cy += coords[o + 1] as f64;
                    cz += coords[o + 2] as f64;
                }
            }
            centroids.extend_from_slice(&[cx / len as f64, cy / len as f64, cz / len as f64]);
            normals.extend_from_slice(&[nx / nlen, ny / nlen, nz / nlen]);
            count += 1;
            for i in 0..len {
                let a = poly[i];
                let b = poly[(i + 1) % len];
                let (at, added) = directed.insert([a, b, PAD, PAD]);
                if !added {
                    let prior = directed_owner[at as usize];
                    if seen_flipped.insert(p.entity_id) { flipped.push(p.entity_id); }
                    if seen_flipped.insert(prior) { flipped.push(prior); }
                } else {
                    directed_owner.push(p.entity_id);
                }
            }
        }
        self.result = Some(NormalsResult {
            centroids,
            normals,
            count,
            inconsistent: flipped.len(),
            inconsistent_ids: flipped,
            degenerate,
        });
    }

    #[wasm_bindgen(js_name = centroids)]
    pub fn centroids(&self) -> js_sys::Float64Array {
        match &self.result {
            Some(r) => js_sys::Float64Array::from(r.centroids.as_slice()),
            None => js_sys::Float64Array::new_with_length(0),
        }
    }

    #[wasm_bindgen(js_name = normals)]
    pub fn normals(&self) -> js_sys::Float64Array {
        match &self.result {
            Some(r) => js_sys::Float64Array::from(r.normals.as_slice()),
            None => js_sys::Float64Array::new_with_length(0),
        }
    }

    #[wasm_bindgen(js_name = inconsistentIds)]
    pub fn inconsistent_ids(&self) -> js_sys::Int32Array {
        match &self.result {
            Some(r) => js_sys::Int32Array::from(r.inconsistent_ids.as_slice()),
            None => js_sys::Int32Array::new_with_length(0),
        }
    }

    #[wasm_bindgen(js_name = statsJson)]
    pub fn stats_json(&self) -> String {
        match &self.result {
            Some(r) => serde_json::json!({
                "count": r.count,
                "inconsistent": r.inconsistent,
                "degenerate": r.degenerate,
            }).to_string(),
            None => "{\"count\":0,\"inconsistent\":0,\"degenerate\":0}".to_string(),
        }
    }
}

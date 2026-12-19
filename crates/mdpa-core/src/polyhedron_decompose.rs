//! Polyhedral cells -> tetrahedra, mirroring `decomposePolyhedronBlock` in
//! `src/parser/polyhedronDecompose.ts`.

use wasm_bindgen::prelude::*;
use crate::fxhash::FxHashMap;

type V3 = [f64; 3];

fn point_at(points: &[f64], dim: usize, index: i32, added: &[f64], first_new_index: i32) -> V3 {
    if index >= first_new_index {
        let o = (index as i64 - first_new_index as i64) * 3;
        if o < 0 {
            return [f64::NAN, f64::NAN, f64::NAN];
        }
        let o = o as usize;
        let get = |k: usize| added.get(o + k).copied().unwrap_or(f64::NAN);
        return [get(0), get(1), get(2)];
    }
    let o = (index as i64) * (dim as i64);
    if o < 0 {
        return [f64::NAN, f64::NAN, f64::NAN];
    }
    let o = o as usize;
    let get = |k: usize| points.get(o + k).copied().unwrap_or(f64::NAN);
    [get(0), get(1), if dim == 3 { get(2) } else { 0.0 }]
}

/// Six times the signed volume of (a,b,c,d). Positive = VTK_TETRA orientation.
fn signed_volume6(a: V3, b: V3, c: V3, d: V3) -> f64 {
    let b0 = b[0] - a[0];
    let b1 = b[1] - a[1];
    let b2 = b[2] - a[2];
    let c0 = c[0] - a[0];
    let c1 = c[1] - a[1];
    let c2 = c[2] - a[2];
    let d0 = d[0] - a[0];
    let d1 = d[1] - a[1];
    let d2 = d[2] - a[2];
    d0 * (b1 * c2 - b2 * c1) + d1 * (b2 * c0 - b0 * c2) + d2 * (b0 * c1 - b1 * c0)
}

#[wasm_bindgen]
pub struct WasmPolyhedronDecompose {
    tets: Vec<i32>,
    tet_row: Vec<i32>,
    added_points: Vec<f64>,
    added_parents_flat: Vec<i32>,
    added_parent_offsets: Vec<i32>,
    skipped_rows: u32,
}

impl WasmPolyhedronDecompose {
    fn at(&self, points: &[f64], dim: usize, index: i32, first_new_index: i32) -> V3 {
        point_at(points, dim, index, &self.added_points, first_new_index)
    }

    fn add_apex(&mut self, points: &[f64], dim: usize, first_new_index: i32, parents: &[i32]) -> i32 {
        let mut x = 0.0f64;
        let mut y = 0.0f64;
        let mut z = 0.0f64;
        for &p in parents {
            let q = self.at(points, dim, p, first_new_index);
            x += q[0];
            y += q[1];
            z += q[2];
        }
        let n = parents.len() as f64;
        let index = first_new_index.wrapping_add(self.added_parent_offsets.len() as i32 - 1);
        self.added_points.push(x / n);
        self.added_points.push(y / n);
        self.added_points.push(z / n);
        self.added_parents_flat.extend_from_slice(parents);
        self.added_parent_offsets.push(self.added_parents_flat.len() as i32);
        index
    }

    fn emit_tet(
        &mut self,
        points: &[f64],
        dim: usize,
        first_new_index: i32,
        a: i32,
        b: i32,
        c: i32,
        d: i32,
        row: i32,
    ) {
        if a == b || a == c || a == d || b == c || b == d || c == d {
            return;
        }
        let pa = point_at(points, dim, a, &self.added_points, first_new_index);
        let pb = point_at(points, dim, b, &self.added_points, first_new_index);
        let pc = point_at(points, dim, c, &self.added_points, first_new_index);
        let pd = point_at(points, dim, d, &self.added_points, first_new_index);
        if signed_volume6(pa, pb, pc, pd) < 0.0 {
            self.tets.extend_from_slice(&[a, c, b, d]);
        } else {
            self.tets.extend_from_slice(&[a, b, c, d]);
        }
        self.tet_row.push(row);
    }
}

#[wasm_bindgen]
impl WasmPolyhedronDecompose {
    #[wasm_bindgen(constructor)]
    pub fn new(
        data: &[i32],
        face_offsets: &[i32],
        cell_offsets: &[i32],
        points: &[f64],
        dim: u32,
        first_new_index: i32,
    ) -> WasmPolyhedronDecompose {
        let mut out = WasmPolyhedronDecompose {
            tets: Vec::new(),
            tet_row: Vec::new(),
            added_points: Vec::new(),
            added_parents_flat: Vec::new(),
            added_parent_offsets: vec![0],
            skipped_rows: 0,
        };
        let dim = dim as usize;
        let row_count = cell_offsets.len().saturating_sub(1);
        let get_i32 = |arr: &[i32], idx: i32| -> i32 {
            if idx < 0 { 0 } else { arr.get(idx as usize).copied().unwrap_or(0) }
        };
        let mut face_apex: FxHashMap<Vec<i32>, i32> = FxHashMap::default();
        for row in 0..row_count {
            let face_start = cell_offsets[row];
            let face_end = cell_offsets[row + 1];
            let before = out.tets.len();
            if face_end > face_start {
                let mut corners: Vec<i32> = Vec::new();
                let mut seen: FxHashMap<i32, ()> = FxHashMap::default();
                for f in face_start..face_end {
                    let node_start = get_i32(face_offsets, f);
                    let node_end = get_i32(face_offsets, f + 1);
                    if node_end > node_start {
                        for k in node_start..node_end {
                            let n = get_i32(data, k);
                            if seen.insert(n, ()).is_none() {
                                corners.push(n);
                            }
                        }
                    }
                }
                if corners.len() < 4 || face_end - face_start < 4 {
                    out.skipped_rows += 1;
                    continue;
                }
                let cell_apex = out.add_apex(points, dim, first_new_index, &corners);
                for f in face_start..face_end {
                    let node_start = get_i32(face_offsets, f);
                    let node_end = get_i32(face_offsets, f + 1);
                    let n = node_end - node_start;
                    if n < 3 { continue; }
                    if n == 3 {
                        let a = get_i32(data, node_start);
                        let b = get_i32(data, node_start + 1);
                        let c = get_i32(data, node_start + 2);
                        out.emit_tet(points, dim, first_new_index, a, b, c, cell_apex, row as i32);
                        continue;
                    }
                    let mut face: Vec<i32> = Vec::with_capacity(n as usize);
                    for k in node_start..node_end {
                        face.push(get_i32(data, k));
                    }
                    let mut key = face.clone();
                    key.sort_unstable();
                    let apex = if let Some(&a) = face_apex.get(&key) {
                        a
                    } else {
                        let a = out.add_apex(points, dim, first_new_index, &face);
                        face_apex.insert(key, a);
                        a
                    };
                    for k in 0..face.len() {
                        let a = face[k];
                        let b = face[(k + 1) % face.len()];
                        out.emit_tet(points, dim, first_new_index, a, b, apex, cell_apex, row as i32);
                    }
                }
            }
            if out.tets.len() == before {
                out.skipped_rows += 1;
            }
        }
        out
    }

    #[wasm_bindgen(js_name = tets)]
    pub fn tets(&self) -> js_sys::Int32Array {
        js_sys::Int32Array::from(self.tets.as_slice())
    }

    #[wasm_bindgen(js_name = tetRow)]
    pub fn tet_row(&self) -> js_sys::Int32Array {
        js_sys::Int32Array::from(self.tet_row.as_slice())
    }

    #[wasm_bindgen(js_name = addedPoints)]
    pub fn added_points(&self) -> js_sys::Float64Array {
        js_sys::Float64Array::from(self.added_points.as_slice())
    }

    #[wasm_bindgen(js_name = addedParentsFlat)]
    pub fn added_parents_flat(&self) -> js_sys::Int32Array {
        js_sys::Int32Array::from(self.added_parents_flat.as_slice())
    }

    #[wasm_bindgen(js_name = addedParentOffsets)]
    pub fn added_parent_offsets(&self) -> js_sys::Int32Array {
        js_sys::Int32Array::from(self.added_parent_offsets.as_slice())
    }

    #[wasm_bindgen(js_name = skippedRows)]
    pub fn skipped_rows(&self) -> u32 {
        self.skipped_rows
    }
}

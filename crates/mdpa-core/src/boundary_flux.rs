//! Boundary flux field recovered from nodal reactions by a consistent
//! boundary-mass projection, mirroring `recoverBoundaryFlux` in
//! `src/parser/boundaryFlux.ts`.

use wasm_bindgen::prelude::*;
use crate::fxhash::{FxHashMap, FxHashSet, NodeIndex};

type V3 = [f64; 3];

const CORNERS: [[f64; 2]; 4] = [[-1.0, -1.0], [1.0, -1.0], [1.0, 1.0], [-1.0, 1.0]];
const G1: [f64; 3] = [-0.7745966692414834, 0.0, 0.7745966692414834];
const GW: [f64; 3] = [5.0 / 9.0, 8.0 / 9.0, 5.0 / 9.0];

fn hypot3(a: f64, b: f64, c: f64) -> f64 {
    (a * a + b * b + c * c).sqrt()
}

fn cross(a: V3, b: V3) -> V3 {
    [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]]
}

fn shapes(n: usize, l: [f64; 3]) -> Vec<f64> {
    if n == 3 {
        vec![l[0], l[1], l[2]]
    } else {
        vec![
            l[0] * (2.0 * l[0] - 1.0),
            l[1] * (2.0 * l[1] - 1.0),
            l[2] * (2.0 * l[2] - 1.0),
            4.0 * l[0] * l[1],
            4.0 * l[1] * l[2],
            4.0 * l[2] * l[0],
        ]
    }
}

fn gauss_rule() -> [[f64; 4]; 7] {
    let r = 15.0f64.sqrt();
    [
        [1.0 / 3.0, 1.0 / 3.0, 1.0 / 3.0, 9.0 / 40.0],
        [(6.0 + r) / 21.0, (6.0 + r) / 21.0, (9.0 - 2.0 * r) / 21.0, (155.0 + r) / 1200.0],
        [(6.0 + r) / 21.0, (9.0 - 2.0 * r) / 21.0, (6.0 + r) / 21.0, (155.0 + r) / 1200.0],
        [(9.0 - 2.0 * r) / 21.0, (6.0 + r) / 21.0, (6.0 + r) / 21.0, (155.0 + r) / 1200.0],
        [(6.0 - r) / 21.0, (6.0 - r) / 21.0, (9.0 + 2.0 * r) / 21.0, (155.0 - r) / 1200.0],
        [(6.0 - r) / 21.0, (9.0 + 2.0 * r) / 21.0, (6.0 - r) / 21.0, (155.0 - r) / 1200.0],
        [(9.0 + 2.0 * r) / 21.0, (6.0 - r) / 21.0, (6.0 - r) / 21.0, (155.0 - r) / 1200.0],
    ]
}

fn lagrange(k: i32, t: f64) -> f64 {
    if k == -1 {
        (t * (t - 1.0)) / 2.0
    } else if k == 0 {
        1.0 - t * t
    } else {
        (t * (t + 1.0)) / 2.0
    }
}

fn quad_shapes(n: usize, xi: f64, eta: f64) -> Vec<f64> {
    if n == 9 {
        let ks: [(i32, i32); 9] = [
            (-1, -1), (1, -1), (1, 1), (-1, 1),
            (0, -1), (1, 0), (0, 1), (-1, 0), (0, 0),
        ];
        return ks.iter().map(|&(a, b)| lagrange(a, xi) * lagrange(b, eta)).collect();
    }
    let mut out: Vec<f64> = CORNERS.iter().map(|&[a, b]| {
        0.25 * (1.0 + xi * a) * (1.0 + eta * b) * (xi * a + eta * b - 1.0)
    }).collect();
    out.push(0.5 * (1.0 - xi * xi) * (1.0 - eta));
    out.push(0.5 * (1.0 + xi) * (1.0 - eta * eta));
    out.push(0.5 * (1.0 - xi * xi) * (1.0 + eta));
    out.push(0.5 * (1.0 - xi) * (1.0 - eta * eta));
    out
}

fn hypot_vec(v: &[f64]) -> f64 {
    let mut s = 0.0f64;
    for &x in v {
        s += x * x;
    }
    s.sqrt()
}

fn min_of(a: &[f64]) -> f64 {
    let mut m = f64::INFINITY;
    for &v in a {
        if v.is_nan() { return f64::NAN; }
        if v < m || (v == 0.0 && m == 0.0 && v.is_sign_negative()) { m = v; }
    }
    m
}

fn max_of(a: &[f64]) -> f64 {
    let mut m = f64::NEG_INFINITY;
    for &v in a {
        if v.is_nan() { return f64::NAN; }
        if v > m || (v == 0.0 && m == 0.0 && m.is_sign_negative()) { m = v; }
    }
    m
}

fn push_unique(v: &mut Vec<String>, s: &str) {
    if !v.iter().any(|x| x == s) { v.push(s.to_string()); }
}

#[derive(Clone, Copy, PartialEq, Eq)]
enum FaceKind {
    Tri3,
    Tri6,
    Quad4,
    Quad8,
    Quad9,
}

#[wasm_bindgen]
pub struct WasmBoundaryFlux {
    part_path: String,
    components: usize,
    coord_index: NodeIndex,
    coords: Vec<f32>,
    condition_ids: FxHashSet<i32>,
    load_row: NodeIndex,
    load_values: Vec<f64>,
    local: FxHashMap<i32, u32>,
    order: Vec<i32>,
    rows: Vec<Vec<(u32, f64)>>,
    weight: Vec<f64>,
    total_area: f64,
    face_count: u64,
    refused: Vec<String>,
    field_ids: Vec<i32>,
    field_values: Vec<f64>,
    report_json: String,
    error_message: Option<String>,
    finished: bool,
}

impl WasmBoundaryFlux {
    fn xyz(&self, id: i32) -> Option<V3> {
        let idx = self.coord_index.get(id)? as usize;
        let o = idx * 3;
        Some([
            self.coords.get(o).copied().unwrap_or(f32::NAN) as f64,
            self.coords.get(o + 1).copied().unwrap_or(f32::NAN) as f64,
            self.coords.get(o + 2).copied().unwrap_or(f32::NAN) as f64,
        ])
    }

    fn add_entry(&mut self, a: usize, b: u32, v: f64) {
        let row = &mut self.rows[a];
        if let Some(entry) = row.iter_mut().find(|(j, _)| *j == b) {
            entry.1 += v;
        } else {
            row.push((b, v));
        }
    }

    fn add_face(&mut self, nodes: &[i32], area: f64, kind: FaceKind, corners: Option<[V3; 4]>) {
        self.face_count += 1;
        let mut idx: Vec<u32> = Vec::with_capacity(nodes.len());
        for &n in nodes {
            if let Some(&i) = self.local.get(&n) {
                idx.push(i);
            } else {
                let ni = self.order.len() as u32;
                self.order.push(n);
                self.local.insert(n, ni);
                self.rows.push(Vec::new());
                self.weight.push(0.0);
                idx.push(ni);
            }
        }
        self.total_area += area;
        match kind {
            FaceKind::Quad4 => {
                for &i in &idx {
                    let iu = i as usize;
                    self.add_entry(iu, i, area / 4.0);
                    self.weight[iu] += area / 4.0;
                }
            }
            FaceKind::Quad8 | FaceKind::Quad9 => {
                let n = if kind == FaceKind::Quad8 { 8usize } else { 9usize };
                let p = corners.unwrap_or([[0.0; 3]; 4]);
                let mut exact_area = 0.0f64;
                for gi in 0..3 {
                    for gj in 0..3 {
                        let xi = G1[gi];
                        let eta = G1[gj];
                        let mut txi = [0.0f64; 3];
                        let mut teta = [0.0f64; 3];
                        for d in 0..3 {
                            let mut sx = 0.0f64;
                            let mut sy = 0.0f64;
                            for k in 0..4 {
                                let [cx, cy] = CORNERS[k];
                                sx += cx * (1.0 + eta * cy) * p[k][d];
                                sy += cy * (1.0 + xi * cx) * p[k][d];
                            }
                            txi[d] = 0.25 * sx;
                            teta[d] = 0.25 * sy;
                        }
                        let cr = cross(txi, teta);
                        let d_area = hypot3(cr[0], cr[1], cr[2]) * GW[gi] * GW[gj];
                        exact_area += d_area;
                        let s = quad_shapes(n, xi, eta);
                        for a in 0..n {
                            let ia = idx[a] as usize;
                            self.weight[ia] += d_area * s[a];
                            for b in 0..n {
                                let ib = idx[b];
                                self.add_entry(ia, ib, d_area * s[a] * s[b]);
                            }
                        }
                    }
                }
                self.total_area += exact_area - area;
            }
            FaceKind::Tri3 | FaceKind::Tri6 => {
                let n = if kind == FaceKind::Tri3 { 3usize } else { 6usize };
                let rule = gauss_rule();
                for q in rule.iter() {
                    let (l1, l2, l3, w) = (q[0], q[1], q[2], q[3]);
                    let s = shapes(n, [l1, l2, l3]);
                    for a in 0..n {
                        let ia = idx[a] as usize;
                        self.weight[ia] += area * w * s[a];
                        for b in 0..n {
                            let ib = idx[b];
                            self.add_entry(ia, ib, area * w * s[a] * s[b]);
                        }
                    }
                }
            }
        }
    }

    fn finish_inner(&mut self) {
        if !self.refused.is_empty() {
            self.error_message = Some(format!(
                "Boundary flux recovery handles 3/6-node triangles and 4/8/9-node quadrilaterals; \"{}\" in this part is another face type.",
                self.refused.join("\", \"")
            ));
            return;
        }
        if self.face_count == 0 {
            self.error_message = Some(format!(
                "SubModelPart \"{}\" has no surface Conditions to recover a flux on.",
                self.part_path
            ));
            return;
        }
        let n = self.order.len();
        let comps = self.components.max(1);
        let mut diag = vec![0.0f64; n];
        for i in 0..n {
            if let Some((_, v)) = self.rows[i].iter().find(|(j, _)| *j == i as u32) {
                diag[i] = *v;
            }
        }
        let mut nodes_without_load: u64 = 0;
        for &nid in &self.order {
            if self.load_row.get(nid).is_none() { nodes_without_load += 1; }
        }
        let mut sol: Vec<Vec<f64>> = Vec::with_capacity(comps);
        let mut reaction_sum = vec![0.0f64; comps];
        let mut worst_res = 0.0f64;
        let mut iterations: u64 = 0;
        for k in 0..comps {
            let mut b = vec![0.0f64; n];
            for i in 0..n {
                let nid = self.order[i];
                if let Some(r) = self.load_row.get(nid) {
                    let v = self.load_values.get(r as usize * comps + k).copied().unwrap_or(f64::NAN);
                    b[i] = v;
                    reaction_sum[k] += v;
                } else {
                    b[i] = 0.0;
                }
            }
            let mut x = vec![0.0f64; n];
            let mut r = b.clone();
            let mut z = vec![0.0f64; n];
            let mut p = vec![0.0f64; n];
            let mut ap = vec![0.0f64; n];
            let mut bnorm = hypot_vec(&b);
            if bnorm == 0.0 || bnorm.is_nan() { bnorm = 1.0; }
            for i in 0..n {
                z[i] = if diag[i] > 0.0 { r[i] / diag[i] } else { 0.0 };
                p[i] = z[i];
            }
            let mut rz = 0.0f64;
            for i in 0..n { rz += r[i] * z[i]; }
            let limit = 5 * n + 50;
            let mut it: u64 = 0;
            while (it as usize) < limit {
                if hypot_vec(&r) / bnorm < 1e-14 { break; }
                // Ap = rows * p; preserves each row's insertion order.
                for i in 0..n {
                    let mut s = 0.0f64;
                    for &(j, v) in &self.rows[i] {
                        s += v * p[j as usize];
                    }
                    ap[i] = s;
                }
                let mut pap = 0.0f64;
                for i in 0..n { pap += p[i] * ap[i]; }
                if !(pap > 0.0) { break; }
                let alpha = rz / pap;
                for i in 0..n {
                    x[i] += alpha * p[i];
                    r[i] -= alpha * ap[i];
                }
                let mut rz_new = 0.0f64;
                for i in 0..n {
                    z[i] = if diag[i] > 0.0 { r[i] / diag[i] } else { 0.0 };
                    rz_new += r[i] * z[i];
                }
                let beta = rz_new / rz;
                rz = rz_new;
                for i in 0..n { p[i] = z[i] + beta * p[i]; }
                it += 1;
            }
            if it > iterations { iterations = it; }
            let res = hypot_vec(&r) / bnorm;
            if res > worst_res { worst_res = res; }
            sol.push(x);
        }
        let mut integral = vec![0.0f64; comps];
        for k in 0..comps {
            let mut s = 0.0f64;
            for i in 0..n { s += sol[k][i] * self.weight[i]; }
            integral[k] = s;
        }
        let mut integral_error = 0.0f64;
        for k in 0..comps {
            let denom = reaction_sum[k].abs();
            let denom = if denom == 0.0 || denom.is_nan() { 1.0 } else { denom };
            let e = (integral[k] - reaction_sum[k]).abs() / denom;
            if e > integral_error { integral_error = e; }
        }
        let mut values = vec![0.0f64; n * comps];
        for i in 0..n {
            for k in 0..comps {
                values[i * comps + k] = sol[k][i];
            }
        }
        let range: Vec<serde_json::Value> = sol.iter().map(|x| {
            serde_json::json!({ "min": min_of(x), "max": max_of(x) })
        }).collect();
        let report = serde_json::json!({
            "faces": self.face_count,
            "nodes": n,
            "area": self.total_area,
            "reactionSum": reaction_sum,
            "integral": integral,
            "integralError": integral_error,
            "iterations": iterations,
            "residual": worst_res,
            "range": range,
            "nodesWithoutLoad": nodes_without_load,
        });
        self.report_json = report.to_string();
        self.field_ids = self.order.clone();
        self.field_values = values;
    }
}

#[wasm_bindgen]
impl WasmBoundaryFlux {
    #[wasm_bindgen(constructor)]
    pub fn new(
        meta_json: String,
        node_ids: &[i32],
        coords: &[f32],
        condition_ids: &[i32],
        load_ids: &[i32],
        load_values: &[f64],
    ) -> Result<WasmBoundaryFlux, JsValue> {
        let meta: serde_json::Value =
            serde_json::from_str(&meta_json).map_err(|e| JsValue::from_str(&e.to_string()))?;
        let part_path = meta["partPath"].as_str().unwrap_or("").to_string();
        let components = meta["components"].as_u64().unwrap_or(1) as usize;
        let mut condition_set = FxHashSet::default();
        for &id in condition_ids { condition_set.insert(id); }
        Ok(WasmBoundaryFlux {
            part_path,
            components,
            coord_index: NodeIndex::new(node_ids),
            coords: coords.to_vec(),
            condition_ids: condition_set,
            load_row: NodeIndex::new(load_ids),
            load_values: load_values.to_vec(),
            local: FxHashMap::default(),
            order: Vec::new(),
            rows: Vec::new(),
            weight: Vec::new(),
            total_area: 0.0,
            face_count: 0,
            refused: Vec::new(),
            field_ids: Vec::new(),
            field_values: Vec::new(),
            report_json: "{}".to_string(),
            error_message: None,
            finished: false,
        })
    }

    #[wasm_bindgen(js_name = addBlock)]
    pub fn add_block(
        &mut self,
        vtk_type: i32,
        name: &str,
        count: usize,
        stride: usize,
        entity_ids: &[i32],
        connectivity: &[i32],
    ) {
        let supported = matches!(vtk_type, 5 | 22 | 9 | 23 | 28);
        for c in 0..count {
            let eid = entity_ids.get(c).copied().unwrap_or(0);
            if !self.condition_ids.contains(&eid) { continue; }
            if !supported {
                push_unique(&mut self.refused, name);
                continue;
            }
            let base = c.saturating_mul(stride);
            let ids: Vec<i32> = if base < connectivity.len() && stride > 0 {
                let end = base.saturating_add(stride).min(connectivity.len());
                connectivity[base..end].to_vec()
            } else {
                Vec::new()
            };
            if ids.is_empty() || ids.iter().any(|id| self.coord_index.get(*id).is_none()) { continue; }
            match vtk_type {
                23 | 28 => {
                    if ids.len() < 4 { continue; }
                    let p: Vec<V3> = ids[0..4].iter().map(|&id| self.xyz(id).unwrap_or([f64::NAN; 3])).collect();
                    let d1 = [p[2][0] - p[0][0], p[2][1] - p[0][1], p[2][2] - p[0][2]];
                    let d2 = [p[3][0] - p[1][0], p[3][1] - p[1][1], p[3][2] - p[1][2]];
                    let cr = cross(d1, d2);
                    let need = if vtk_type == 23 { 8usize } else { 9usize };
                    if ids.len() < need {
                        push_unique(&mut self.refused, name);
                        continue;
                    }
                    let nodes: Vec<i32> = ids[0..need].to_vec();
                    let area = 0.5 * hypot3(cr[0], cr[1], cr[2]);
                    self.add_face(
                        &nodes,
                        area,
                        if need == 8 { FaceKind::Quad8 } else { FaceKind::Quad9 },
                        Some([p[0], p[1], p[2], p[3]]),
                    );
                }
                9 => {
                    if ids.len() < 4 { continue; }
                    let p: Vec<V3> = ids[0..4].iter().map(|&id| self.xyz(id).unwrap_or([f64::NAN; 3])).collect();
                    let d1 = [p[2][0] - p[0][0], p[2][1] - p[0][1], p[2][2] - p[0][2]];
                    let d2 = [p[3][0] - p[1][0], p[3][1] - p[1][1], p[3][2] - p[1][2]];
                    let cr = cross(d1, d2);
                    let nodes: Vec<i32> = ids[0..4].to_vec();
                    let area = 0.5 * hypot3(cr[0], cr[1], cr[2]);
                    self.add_face(&nodes, area, FaceKind::Quad4, None);
                }
                _ => {
                    if ids.len() < 3 { continue; }
                    let p: Vec<V3> = ids[0..3].iter().map(|&id| self.xyz(id).unwrap_or([f64::NAN; 3])).collect();
                    let d1 = [p[1][0] - p[0][0], p[1][1] - p[0][1], p[1][2] - p[0][2]];
                    let d2 = [p[2][0] - p[0][0], p[2][1] - p[0][1], p[2][2] - p[0][2]];
                    let cr = cross(d1, d2);
                    let area = 0.5 * hypot3(cr[0], cr[1], cr[2]);
                    self.add_face(&ids, area, if vtk_type == 5 { FaceKind::Tri3 } else { FaceKind::Tri6 }, None);
                }
            }
        }
    }

    #[wasm_bindgen(js_name = finish)]
    pub fn finish(&mut self) {
        if self.finished { return; }
        self.finished = true;
        self.finish_inner();
    }

    #[wasm_bindgen(js_name = errorMessage)]
    pub fn error_message(&self) -> String {
        self.error_message.clone().unwrap_or_default()
    }

    #[wasm_bindgen(js_name = resultJson)]
    pub fn result_json(&self) -> String {
        self.report_json.clone()
    }

    #[wasm_bindgen(js_name = fieldIds)]
    pub fn field_ids(&self) -> js_sys::Int32Array {
        js_sys::Int32Array::from(self.field_ids.as_slice())
    }

    #[wasm_bindgen(js_name = fieldValues)]
    pub fn field_values(&self) -> js_sys::Float64Array {
        js_sys::Float64Array::from(self.field_values.as_slice())
    }
}

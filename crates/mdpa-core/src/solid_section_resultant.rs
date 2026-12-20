//! Solid-stress section resultants: plane cut + tensor interpolation + triangle
//! Gauss quadrature, mirroring the solid-stress branch of `computeSectionResultant`
//! in `src/parser/sectionResultant.ts`.

use wasm_bindgen::prelude::*;
use crate::fxhash::{FxHashMap, FxHashSet, NodeIndex};
use crate::plane_cut::CutState;

type V3 = [f64; 3];
type M9 = [f64; 9];

fn parse_v3(v: &serde_json::Value, default: V3) -> V3 {
    let Some(a) = v.as_array() else { return default; };
    let get = |i: usize| a.get(i).and_then(|x| x.as_f64()).unwrap_or(default[i]);
    [get(0), get(1), get(2)]
}

fn vec_json(v: V3) -> serde_json::Value {
    serde_json::json!([v[0], v[1], v[2]])
}

fn hypot3(a: f64, b: f64, c: f64) -> f64 {
    (a * a + b * b + c * c).sqrt()
}

fn tensor_from_tuple(tuple: &[f64], indices: [Option<usize>; 6], factor: f64) -> Option<M9> {
    let get = |idx: Option<usize>| -> f64 {
        match idx {
            None => 0.0,
            Some(i) => tuple.get(i).copied().unwrap_or(f64::NAN),
        }
    };
    let xx = get(indices[0]);
    let yy = get(indices[1]);
    let zz = get(indices[2]);
    let xy = get(indices[3]) * factor;
    let yz = get(indices[4]) * factor;
    let xz = get(indices[5]) * factor;
    let t = [xx, xy, xz, xy, yy, yz, xz, yz, zz];
    if t.iter().all(|v| v.is_finite()) { Some(t) } else { None }
}

#[derive(Default)]
struct SolidAcc {
    count: u64,
    area: f64,
    cx: f64,
    cy: f64,
    cz: f64,
    fx: f64,
    fy: f64,
    fz: f64,
    mx0: f64,
    my0: f64,
    mz0: f64,
}

impl SolidAcc {
    #[allow(clippy::too_many_arguments)]
    fn add_triangle(
        &mut self,
        first: bool,
        area: f64,
        cx: f64,
        cy: f64,
        cz: f64,
        dfx: f64,
        dfy: f64,
        dfz: f64,
        dmx: f64,
        dmy: f64,
        dmz: f64,
    ) {
        if first { self.count += 1; }
        self.area += area;
        self.cx += cx * area;
        self.cy += cy * area;
        self.cz += cz * area;
        self.fx += dfx;
        self.fy += dfy;
        self.fz += dfz;
        self.mx0 += dmx;
        self.my0 += dmy;
        self.mz0 += dmz;
    }
}

fn finalize_bucket(name: &str, nrm: V3, ref_pt: V3, acc: &SolidAcc) -> serde_json::Value {
    let centroid: V3 = if acc.area > 0.0 {
        [acc.cx / acc.area, acc.cy / acc.area, acc.cz / acc.area]
    } else {
        [0.0, 0.0, 0.0]
    };
    let force: V3 = [acc.fx, acc.fy, acc.fz];
    let moment: V3 = [
        acc.mx0 - (ref_pt[1] * acc.fz - ref_pt[2] * acc.fy),
        acc.my0 - (ref_pt[2] * acc.fx - ref_pt[0] * acc.fz),
        acc.mz0 - (ref_pt[0] * acc.fy - ref_pt[1] * acc.fx),
    ];
    let normal_force = force[0] * nrm[0] + force[1] * nrm[1] + force[2] * nrm[2];
    let shear_force = hypot3(
        force[0] - normal_force * nrm[0],
        force[1] - normal_force * nrm[1],
        force[2] - normal_force * nrm[2],
    );
    let torsion_moment = moment[0] * nrm[0] + moment[1] * nrm[1] + moment[2] * nrm[2];
    let bending_moment = hypot3(
        moment[0] - torsion_moment * nrm[0],
        moment[1] - torsion_moment * nrm[1],
        moment[2] - torsion_moment * nrm[2],
    );
    serde_json::json!({
        "part": name,
        "polygonCount": acc.count,
        "area": acc.area,
        "centroid": vec_json(centroid),
        "force": vec_json(force),
        "moment": vec_json(moment),
        "normalForce": normal_force,
        "shearForce": shear_force,
        "torsionMoment": torsion_moment,
        "bendingMoment": bending_moment,
    })
}

#[wasm_bindgen]
pub struct WasmSolidSectionResultant {
    variable: String,
    origin: V3,
    normal: V3,
    reference_point: Option<V3>,
    cut: CutState,
    stress_row: NodeIndex,
    stress_values: Vec<f64>,
    components: usize,
    indices: [Option<usize>; 6],
    shear_factor: f64,
    is_nodal: bool,
    parts: Vec<String>,
    wanted: Option<FxHashSet<u32>>,
    element_parts: FxHashMap<i32, Vec<u32>>,
    result_json: String,
    error_message: Option<String>,
    finished: bool,
}

impl WasmSolidSectionResultant {
    #[allow(clippy::too_many_arguments)]
    fn finish_inner(&mut self) {
        if self.cut.cell_ids.is_empty() {
            self.error_message = Some("The section plane does not intersect any volume cells.".to_string());
            return;
        }
        let c = self.components;
        let nrm = self.normal;
        let points_f32: Vec<f32> = self.cut.points.iter().map(|&v| v as f32).collect();
        let edge_t_f32: Vec<f32> = self.cut.edge_t.iter().map(|&v| v as f32).collect();
        let point_count = points_f32.len() / 3;
        let point_tensors: Vec<Option<M9>> = if self.is_nodal {
            let mut out = vec![None; point_count];
            let mut tmp = vec![0.0f64; c];
            for k in 0..point_count {
                let node_a = *self.cut.edge_node_a.get(k).unwrap_or(&0);
                let node_b = *self.cut.edge_node_b.get(k).unwrap_or(&0);
                let Some(ra) = self.stress_row.get(node_a) else { continue; };
                let Some(rb) = self.stress_row.get(node_b) else { continue; };
                let ra = ra as usize;
                let rb = rb as usize;
                let t = edge_t_f32.get(k).copied().unwrap_or(f32::NAN) as f64;
                for j in 0..c {
                    let va = self.stress_values.get(ra * c + j).copied().unwrap_or(f64::NAN);
                    let vb = self.stress_values.get(rb * c + j).copied().unwrap_or(f64::NAN);
                    tmp[j] = (1.0 - t) * va + t * vb;
                }
                out[k] = tensor_from_tuple(&tmp, self.indices, self.shear_factor);
            }
            out
        } else {
            Vec::new()
        };
        let mut total = SolidAcc::default();
        let mut part_order: Vec<u32> = Vec::new();
        let mut part_accs: FxHashMap<u32, SolidAcc> = FxHashMap::default();
        let mut min_traction = f64::INFINITY;
        let mut max_traction = f64::NEG_INFINITY;
        let polys = &self.cut.polys;
        let mut offset = 0usize;
        let poly_count = self.cut.cell_ids.len();
        for p in 0..poly_count {
            let n_verts = *polys.get(offset).unwrap_or(&0) as usize;
            offset += 1;
            let eid = self.cut.cell_ids[p];
            let elem_parts = self.element_parts.get(&eid);
            let include = match &self.wanted {
                None => true,
                Some(w) => elem_parts.map_or(false, |v| v.iter().any(|pid| w.contains(pid))),
            };
            let elem_tensor: Option<M9> = if !self.is_nodal {
                self.stress_row.get(eid).and_then(|row| {
                    let row = row as usize;
                    let mut tuple = vec![0.0f64; c];
                    for j in 0..c {
                        tuple[j] = self.stress_values.get(row * c + j).copied().unwrap_or(f64::NAN);
                    }
                    tensor_from_tuple(&tuple, self.indices, self.shear_factor)
                })
            } else {
                None
            };
            if include && n_verts >= 3 {
                let i0 = *polys.get(offset).unwrap_or(&0) as usize;
                let point = |idx: usize, d: usize| -> f64 {
                    points_f32.get(idx * 3 + d).copied().unwrap_or(f32::NAN) as f64
                };
                let x0 = point(i0, 0);
                let y0 = point(i0, 1);
                let z0 = point(i0, 2);
                let mut poly_added = false;
                for k in 1..n_verts.saturating_sub(1) {
                    let i1 = *polys.get(offset + k).unwrap_or(&0) as usize;
                    let i2 = *polys.get(offset + k + 1).unwrap_or(&0) as usize;
                    let x1 = point(i1, 0);
                    let y1 = point(i1, 1);
                    let z1 = point(i1, 2);
                    let x2 = point(i2, 0);
                    let y2 = point(i2, 1);
                    let z2 = point(i2, 2);
                    let ux = x1 - x0;
                    let uy = y1 - y0;
                    let uz = z1 - z0;
                    let vx = x2 - x0;
                    let vy = y2 - y0;
                    let vz = z2 - z0;
                    let area = 0.5 * hypot3(uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx);
                    if !(area > 0.0) { continue; }
                    let (t0, t1, t2) = if self.is_nodal {
                        let Some(a) = point_tensors.get(i0).and_then(|x| *x) else { continue; };
                        let Some(b) = point_tensors.get(i1).and_then(|x| *x) else { continue; };
                        let Some(cc) = point_tensors.get(i2).and_then(|x| *x) else { continue; };
                        (a, b, cc)
                    } else {
                        let Some(t) = elem_tensor else { continue; };
                        (t, t, t)
                    };
                    const QW: [[f64; 3]; 3] = [
                        [2.0 / 3.0, 1.0 / 6.0, 1.0 / 6.0],
                        [1.0 / 6.0, 2.0 / 3.0, 1.0 / 6.0],
                        [1.0 / 6.0, 1.0 / 6.0, 2.0 / 3.0],
                    ];
                    let w_area = area / 3.0;
                    let mut dfx = 0.0f64;
                    let mut dfy = 0.0f64;
                    let mut dfz = 0.0f64;
                    let mut dmx = 0.0f64;
                    let mut dmy = 0.0f64;
                    let mut dmz = 0.0f64;
                    for qw in QW {
                        let b0 = qw[0];
                        let b1 = qw[1];
                        let b2 = qw[2];
                        let qx = b0 * x0 + b1 * x1 + b2 * x2;
                        let qy = b0 * y0 + b1 * y1 + b2 * y2;
                        let qz = b0 * z0 + b1 * z1 + b2 * z2;
                        let mut s = [0.0f64; 9];
                        for a in 0..9 {
                            s[a] = b0 * t0[a] + b1 * t1[a] + b2 * t2[a];
                        }
                        let tx = s[0] * nrm[0] + s[1] * nrm[1] + s[2] * nrm[2];
                        let ty = s[3] * nrm[0] + s[4] * nrm[1] + s[5] * nrm[2];
                        let tz = s[6] * nrm[0] + s[7] * nrm[1] + s[8] * nrm[2];
                        let t_norm = tx * nrm[0] + ty * nrm[1] + tz * nrm[2];
                        if t_norm < min_traction { min_traction = t_norm; }
                        if t_norm > max_traction { max_traction = t_norm; }
                        let qfx = tx * w_area;
                        let qfy = ty * w_area;
                        let qfz = tz * w_area;
                        dfx += qfx;
                        dfy += qfy;
                        dfz += qfz;
                        dmx += qy * qfz - qz * qfy;
                        dmy += qz * qfx - qx * qfz;
                        dmz += qx * qfy - qy * qfx;
                    }
                    let cx = (x0 + x1 + x2) / 3.0;
                    let cy = (y0 + y1 + y2) / 3.0;
                    let cz = (z0 + z1 + z2) / 3.0;
                    let first = !poly_added;
                    total.add_triangle(first, area, cx, cy, cz, dfx, dfy, dfz, dmx, dmy, dmz);
                    if let Some(elem_parts) = elem_parts {
                        for &pid in elem_parts {
                            if let Some(w) = &self.wanted {
                                if !w.contains(&pid) { continue; }
                            }
                            if !part_accs.contains_key(&pid) {
                                part_order.push(pid);
                                part_accs.insert(pid, SolidAcc::default());
                            }
                            if let Some(pa) = part_accs.get_mut(&pid) {
                                pa.add_triangle(first, area, cx, cy, cz, dfx, dfy, dfz, dmx, dmy, dmz);
                            }
                        }
                    }
                    poly_added = true;
                }
            }
            offset += n_verts;
        }
        if total.area == 0.0 {
            self.error_message = Some(format!("No cut polygons carried values for \"{}\".", self.variable));
            return;
        }
        let centroid: V3 = [total.cx / total.area, total.cy / total.area, total.cz / total.area];
        let ref_pt = self.reference_point.unwrap_or(centroid);
        let mean_n = (total.fx * nrm[0] + total.fy * nrm[1] + total.fz * nrm[2]) / total.area;
        let equilibrium_error = if min_traction.is_finite() && mean_n.abs() > 1e-12 {
            (max_traction - min_traction) / mean_n.abs()
        } else {
            0.0
        };
        let total_json = finalize_bucket("total", nrm, ref_pt, &total);
        let by_part: Vec<serde_json::Value> = part_order.iter().map(|pid| {
            let name = self.parts.get(*pid as usize).map(|s| s.as_str()).unwrap_or("");
            finalize_bucket(name, nrm, ref_pt, &part_accs[pid])
        }).collect();
        let report = serde_json::json!({
            "source": "solidStress",
            "variable": self.variable,
            "origin": vec_json(self.origin),
            "normal": vec_json(self.normal),
            "referencePoint": vec_json(ref_pt),
            "total": total_json,
            "byPart": by_part,
            "equilibriumError": equilibrium_error,
        });
        self.result_json = report.to_string();
    }
}

#[wasm_bindgen]
impl WasmSolidSectionResultant {
    #[wasm_bindgen(constructor)]
    pub fn new(
        meta_json: String,
        node_ids: &[i32],
        coords: &[f32],
        stress_ids: &[i32],
        stress_values: &[f64],
    ) -> Result<WasmSolidSectionResultant, JsValue> {
        let meta: serde_json::Value =
            serde_json::from_str(&meta_json).map_err(|e| JsValue::from_str(&e.to_string()))?;
        let variable = meta["variable"].as_str().unwrap_or("").to_string();
        let origin = parse_v3(&meta["origin"], [0.0, 0.0, 0.0]);
        let normal = parse_v3(&meta["normal"], [1.0, 0.0, 0.0]);
        let bmin = parse_v3(&meta["boundsMin"], [0.0, 0.0, 0.0]);
        let bmax = parse_v3(&meta["boundsMax"], [0.0, 0.0, 0.0]);
        let reference_point = if meta["referencePoint"].is_null() {
            None
        } else {
            Some(parse_v3(&meta["referencePoint"], [0.0, 0.0, 0.0]))
        };
        let components = meta["components"].as_u64().unwrap_or(1) as usize;
        let mut indices = [None; 6];
        if let Some(arr) = meta["indices"].as_array() {
            for i in 0..6.min(arr.len()) {
                if let Some(v) = arr[i].as_i64() {
                    if v >= 0 { indices[i] = Some(v as usize); }
                }
            }
        }
        let shear_factor = meta["shear"].as_f64().unwrap_or(1.0);
        let is_nodal = meta["isNodal"].as_bool().unwrap_or(false);
        let mut parts = Vec::new();
        if let Some(arr) = meta["parts"].as_array() {
            for p in arr { parts.push(p.as_str().unwrap_or("").to_string()); }
        }
        let wanted = if meta["wanted"].is_null() {
            None
        } else if let Some(arr) = meta["wanted"].as_array() {
            let wanted_paths: FxHashSet<&str> = arr.iter().filter_map(|v| v.as_str()).collect();
            let mut set = FxHashSet::default();
            for (i, p) in parts.iter().enumerate() {
                if wanted_paths.contains(p.as_str()) { set.insert(i as u32); }
            }
            Some(set)
        } else {
            None
        };
        let cut = CutState::new_with(node_ids, coords, origin, normal, bmin, bmax);
        Ok(WasmSolidSectionResultant {
            variable,
            origin,
            normal,
            reference_point,
            cut,
            stress_row: NodeIndex::new(stress_ids),
            stress_values: stress_values.to_vec(),
            components,
            indices,
            shear_factor,
            is_nodal,
            parts,
            wanted,
            element_parts: FxHashMap::default(),
            result_json: "{}".to_string(),
            error_message: None,
            finished: false,
        })
    }

    #[wasm_bindgen(js_name = addPart)]
    pub fn add_part(&mut self, path_id: u32, element_ids: &[i32]) {
        for &eid in element_ids {
            self.element_parts.entry(eid).or_default().push(path_id);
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
        self.cut.add_block(vtk_type, count, stride, entity_ids, connectivity);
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
        self.result_json.clone()
    }
}

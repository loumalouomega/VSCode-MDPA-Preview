//! Section force/moment resultants from element section-force fields,
//! mirroring the `sectionForceField` branch of `computeSectionResultant` in
//! `src/parser/sectionResultant.ts`.

use wasm_bindgen::prelude::*;
use crate::fxhash::{FxHashMap, FxHashSet, NodeIndex};

type V3 = [f64; 3];

#[derive(Default)]
struct Acc {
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

impl Acc {
    fn add(&mut self, cx: f64, cy: f64, cz: f64, fx: f64, fy: f64, fz: f64, mx: f64, my: f64, mz: f64) {
        self.count += 1;
        self.area += 1.0;
        self.cx += cx;
        self.cy += cy;
        self.cz += cz;
        self.fx += fx;
        self.fy += fy;
        self.fz += fz;
        self.mx0 += mx + (cy * fz - cz * fy);
        self.my0 += my + (cz * fx - cx * fz);
        self.mz0 += mz + (cx * fy - cy * fx);
    }
}

fn parse_v3(v: &serde_json::Value, default: V3) -> V3 {
    let Some(a) = v.as_array() else { return default; };
    let get = |i: usize| a.get(i).and_then(|x| x.as_f64()).unwrap_or(default[i]);
    [get(0), get(1), get(2)]
}

fn vec_json(v: V3) -> serde_json::Value {
    serde_json::json!([v[0], v[1], v[2]])
}

#[wasm_bindgen]
pub struct WasmSectionResultant {
    variable: String,
    origin: V3,
    normal: V3,
    reference_point: Option<V3>,
    node_index: NodeIndex,
    coords: Vec<f32>,
    f_row: NodeIndex,
    f_values: Vec<f64>,
    fc: usize,
    m_row: Option<NodeIndex>,
    m_values: Vec<f64>,
    mc: usize,
    parts: Vec<String>,
    wanted: Option<FxHashSet<u32>>,
    element_parts: FxHashMap<i32, Vec<u32>>,
    total: Acc,
    part_order: Vec<u32>,
    part_accs: FxHashMap<u32, Acc>,
    result_json: Option<String>,
}

impl WasmSectionResultant {
    fn finalize_bucket(&self, name: &str, nrm: V3, ref_pt: V3, acc: &Acc) -> serde_json::Value {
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
        let shear_force = ((force[0] - normal_force * nrm[0]).powi(2)
            + (force[1] - normal_force * nrm[1]).powi(2)
            + (force[2] - normal_force * nrm[2]).powi(2)).sqrt();
        let torsion_moment = moment[0] * nrm[0] + moment[1] * nrm[1] + moment[2] * nrm[2];
        let bending_moment = ((moment[0] - torsion_moment * nrm[0]).powi(2)
            + (moment[1] - torsion_moment * nrm[1]).powi(2)
            + (moment[2] - torsion_moment * nrm[2]).powi(2)).sqrt();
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
}

#[wasm_bindgen]
impl WasmSectionResultant {
    #[wasm_bindgen(constructor)]
    pub fn new(
        meta_json: String,
        node_ids: &[i32],
        coords: &[f32],
        f_ids: &[i32],
        f_values: &[f64],
        m_ids: &[i32],
        m_values: &[f64],
    ) -> Result<WasmSectionResultant, JsValue> {
        let meta: serde_json::Value =
            serde_json::from_str(&meta_json).map_err(|e| JsValue::from_str(&e.to_string()))?;
        let variable = meta["variable"].as_str().unwrap_or("").to_string();
        let origin = parse_v3(&meta["origin"], [0.0, 0.0, 0.0]);
        let normal = parse_v3(&meta["normal"], [1.0, 0.0, 0.0]);
        let reference_point = if meta["referencePoint"].is_null() {
            None
        } else {
            Some(parse_v3(&meta["referencePoint"], [0.0, 0.0, 0.0]))
        };
        let fc = meta["fComponents"].as_u64().unwrap_or(1) as usize;
        let has_moment = meta["hasMoment"].as_bool().unwrap_or(false);
        let mc = meta["mComponents"].as_u64().unwrap_or(1) as usize;
        let mut parts = Vec::new();
        if let Some(arr) = meta["parts"].as_array() {
            for p in arr {
                parts.push(p.as_str().unwrap_or("").to_string());
            }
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
        Ok(WasmSectionResultant {
            variable,
            origin,
            normal,
            reference_point,
            node_index: NodeIndex::new(node_ids),
            coords: coords.to_vec(),
            f_row: NodeIndex::new(f_ids),
            f_values: f_values.to_vec(),
            fc,
            m_row: if has_moment { Some(NodeIndex::new(m_ids)) } else { None },
            m_values: m_values.to_vec(),
            mc,
            parts,
            wanted,
            element_parts: FxHashMap::default(),
            total: Acc::default(),
            part_order: Vec::new(),
            part_accs: FxHashMap::default(),
            result_json: None,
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
        count: usize,
        stride: usize,
        entity_ids: &[i32],
        connectivity: &[i32],
    ) {
        if stride == 0 { return; }
        for r in 0..count {
            let eid = entity_ids.get(r).copied().unwrap_or(0);
            let b = r * stride;
            let mut min_d = f64::INFINITY;
            let mut max_d = f64::NEG_INFINITY;
            let mut sx = 0.0f64;
            let mut sy = 0.0f64;
            let mut sz = 0.0f64;
            let mut cnt = 0usize;
            for k in 0..stride {
                let Some(&nid) = connectivity.get(b + k) else { continue; };
                let Some(ni) = self.node_index.get(nid) else { continue; };
                let o = ni as usize * 3;
                let (Some(&xf), Some(&yf), Some(&zf)) = (
                    self.coords.get(o),
                    self.coords.get(o + 1),
                    self.coords.get(o + 2),
                ) else { continue; };
                let x = xf as f64;
                let y = yf as f64;
                let z = zf as f64;
                let d = (x - self.origin[0]) * self.normal[0]
                    + (y - self.origin[1]) * self.normal[1]
                    + (z - self.origin[2]) * self.normal[2];
                if d < min_d { min_d = d; }
                if d > max_d { max_d = d; }
                sx += x; sy += y; sz += z;
                cnt += 1;
            }
            if cnt == 0 || min_d > 0.0 || max_d < 0.0 { continue; }
            let cx = sx / cnt as f64;
            let cy = sy / cnt as f64;
            let cz = sz / cnt as f64;
            let Some(fr) = self.f_row.get(eid) else { continue; };
            let fr = fr as usize;
            let fc = self.fc;
            let fx = self.f_values.get(fr * fc).copied().unwrap_or(0.0);
            let fy = if fc > 1 { self.f_values.get(fr * fc + 1).copied().unwrap_or(0.0) } else { 0.0 };
            let fz = if fc > 2 { self.f_values.get(fr * fc + 2).copied().unwrap_or(0.0) } else { 0.0 };
            let mut mx = 0.0f64;
            let mut my = 0.0f64;
            let mut mz = 0.0f64;
            if let Some(m_row) = &self.m_row {
                if let Some(mr) = m_row.get(eid) {
                    let mr = mr as usize;
                    let mc = self.mc;
                    mx = self.m_values.get(mr * mc).copied().unwrap_or(0.0);
                    my = if mc > 1 { self.m_values.get(mr * mc + 1).copied().unwrap_or(0.0) } else { 0.0 };
                    mz = if mc > 2 { self.m_values.get(mr * mc + 2).copied().unwrap_or(0.0) } else { 0.0 };
                }
            }
            let empty: Vec<u32> = Vec::new();
            let elem_parts = self.element_parts.get(&eid).unwrap_or(&empty);
            if let Some(wanted) = &self.wanted {
                if !elem_parts.iter().any(|pid| wanted.contains(pid)) { continue; }
            }
            self.total.add(cx, cy, cz, fx, fy, fz, mx, my, mz);
            for &pid in elem_parts {
                if let Some(wanted) = &self.wanted {
                    if !wanted.contains(&pid) { continue; }
                }
                if !self.part_accs.contains_key(&pid) {
                    self.part_order.push(pid);
                    self.part_accs.insert(pid, Acc::default());
                }
                if let Some(acc) = self.part_accs.get_mut(&pid) {
                    acc.add(cx, cy, cz, fx, fy, fz, mx, my, mz);
                }
            }
        }
    }

    #[wasm_bindgen(js_name = finish)]
    pub fn finish(&mut self) {
        if self.result_json.is_some() { return; }
        if self.total.count == 0 {
            self.result_json = Some("null".to_string());
            return;
        }
        let centroid: V3 = [
            self.total.cx / self.total.area,
            self.total.cy / self.total.area,
            self.total.cz / self.total.area,
        ];
        let ref_pt = self.reference_point.unwrap_or(centroid);
        let total = self.finalize_bucket("total", self.normal, ref_pt, &self.total);
        let mut by_part = Vec::new();
        for pid in &self.part_order {
            let acc = &self.part_accs[pid];
            let name = self.parts.get(*pid as usize).map(|s| s.as_str()).unwrap_or("");
            by_part.push(self.finalize_bucket(name, self.normal, ref_pt, acc));
        }
        let report = serde_json::json!({
            "source": "sectionForces",
            "variable": self.variable,
            "origin": vec_json(self.origin),
            "normal": vec_json(self.normal),
            "referencePoint": vec_json(ref_pt),
            "total": total,
            "byPart": by_part,
            "equilibriumError": 0,
        });
        self.result_json = Some(report.to_string());
    }

    #[wasm_bindgen(js_name = resultJson)]
    pub fn result_json(&self) -> String {
        self.result_json.clone().unwrap_or_else(|| "null".to_string())
    }
}

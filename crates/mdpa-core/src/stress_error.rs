//! Structural stress-error recovery and energy-norm estimate, mirroring
//! `estimateStressErrorModel` in `src/parser/stressError.ts`.

use wasm_bindgen::prelude::*;
use crate::fxhash::{FxHashMap, NodeIndex};

type V6 = [f64; 6];

#[derive(Hash, PartialEq, Eq, Clone, Copy)]
enum GroupKey {
    Part(u32),
    Prop(i32),
}

struct EvalCell {
    eid: i32,
    group: GroupKey,
    nids_start: u32,
    nids_len: u32,
    measure: f64,
    is_2d: bool,
    e: f64,
    nu: f64,
    raw: V6,
}

struct Kinematics {
    strain: V6,
    measure: f64,
    is_2d: bool,
}

fn element_strain_and_measure(
    name: &str,
    stride: usize,
    conn: &[i32],
    base: usize,
    node_index: &NodeIndex,
    coords: &[f32],
    disp_row: &NodeIndex,
    disp_values: &[f64],
    dw: usize,
) -> Option<Kinematics> {
    let is_tri = name.contains("Triangle") || (!name.contains("Tetra") && stride == 3);
    let is_quad = name.contains("Quadrilateral")
        || (stride == 4 && name.contains("2D"))
        || (stride == 8 && name.contains("2D"))
        || stride == 9;
    let is_tet = name.contains("Tetra") || stride == 10;
    let is_hex = name.contains("Hexa") || stride == 20 || stride == 27;

    let (corners, dim) = if is_tri && (stride == 3 || stride == 6) {
        (3usize, 2usize)
    } else if is_quad && (stride == 4 || stride == 8 || stride == 9) {
        (4, 2)
    } else if is_tet && (stride == 4 || stride == 10) {
        (4, 3)
    } else if is_hex && (stride == 8 || stride == 20 || stride == 27) {
        (8, 3)
    } else if stride == 4 && !name.contains("2D") {
        let mut z_min = f64::INFINITY;
        let mut z_max = f64::NEG_INFINITY;
        for k in 0..4 {
            let nid = *conn.get(base + k)?;
            let idx = node_index.get(nid)? as usize;
            let z = coords.get(idx * 3 + 2).copied()? as f64;
            if z < z_min { z_min = z; }
            if z > z_max { z_max = z; }
        }
        if z_max - z_min < 1e-12 { (4, 2) } else { (4, 3) }
    } else {
        return None;
    };

    let mut x = [0.0f64; 8];
    let mut y = [0.0f64; 8];
    let mut z = [0.0f64; 8];
    let mut u = [0.0f64; 8];
    let mut v = [0.0f64; 8];
    let mut w = [0.0f64; 8];
    for k in 0..corners {
        let nid = *conn.get(base + k)?;
        let idx = node_index.get(nid)? as usize;
        let drow = disp_row.get(nid)? as usize;
        let base_u = drow * dw;
        let ux = *disp_values.get(base_u)?;
        let uy = *disp_values.get(base_u + 1)?;
        let uz = if dw >= 3 { *disp_values.get(base_u + 2)? } else { 0.0 };
        if !ux.is_finite() || !uy.is_finite() || !uz.is_finite() { return None; }
        x[k] = coords.get(idx * 3).copied()? as f64;
        y[k] = coords.get(idx * 3 + 1).copied()? as f64;
        z[k] = coords.get(idx * 3 + 2).copied()? as f64;
        u[k] = ux;
        v[k] = uy;
        w[k] = uz;
    }

    if dim == 2 && corners == 3 {
        let det2 = (x[1] - x[0]) * (y[2] - y[0]) - (x[2] - x[0]) * (y[1] - y[0]);
        let area = 0.5 * det2.abs();
        if area <= 1e-24 || !area.is_finite() { return None; }
        let inv_det = 1.0 / det2;
        let dndx = [(y[1] - y[2]) * inv_det, (y[2] - y[0]) * inv_det, (y[0] - y[1]) * inv_det];
        let dndy = [(x[2] - x[1]) * inv_det, (x[0] - x[2]) * inv_det, (x[1] - x[0]) * inv_det];
        let mut exx = 0.0;
        let mut eyy = 0.0;
        let mut dudy = 0.0;
        let mut dvdx = 0.0;
        for k in 0..3 {
            exx += dndx[k] * u[k];
            eyy += dndy[k] * v[k];
            dudy += dndy[k] * u[k];
            dvdx += dndx[k] * v[k];
        }
        return Some(Kinematics { strain: [exx, eyy, 0.0, dudy + dvdx, 0.0, 0.0], measure: area, is_2d: true });
    }

    if dim == 2 && corners == 4 {
        let dndxi = [-0.25, 0.25, 0.25, -0.25];
        let dndeta = [-0.25, -0.25, 0.25, 0.25];
        let mut j11 = 0.0;
        let mut j12 = 0.0;
        let mut j21 = 0.0;
        let mut j22 = 0.0;
        for k in 0..4 {
            j11 += dndxi[k] * x[k];
            j12 += dndxi[k] * y[k];
            j21 += dndeta[k] * x[k];
            j22 += dndeta[k] * y[k];
        }
        let det_j = j11 * j22 - j12 * j21;
        let area = 0.5 * ((x[0] * y[1] - x[1] * y[0])
            + (x[1] * y[2] - x[2] * y[1])
            + (x[2] * y[3] - x[3] * y[2])
            + (x[3] * y[0] - x[0] * y[3])).abs();
        if det_j.abs() <= 1e-24 || area <= 1e-24 || !det_j.is_finite() { return None; }
        let inv = 1.0 / det_j;
        let mut exx = 0.0;
        let mut eyy = 0.0;
        let mut dudy = 0.0;
        let mut dvdx = 0.0;
        for k in 0..4 {
            let dndx = (j22 * dndxi[k] - j12 * dndeta[k]) * inv;
            let dndy = (-j21 * dndxi[k] + j11 * dndeta[k]) * inv;
            exx += dndx * u[k];
            eyy += dndy * v[k];
            dudy += dndy * u[k];
            dvdx += dndx * v[k];
        }
        return Some(Kinematics { strain: [exx, eyy, 0.0, dudy + dvdx, 0.0, 0.0], measure: area, is_2d: true });
    }

    if dim == 3 && corners == 4 {
        let x10 = x[1] - x[0];
        let y10 = y[1] - y[0];
        let z10 = z[1] - z[0];
        let x20 = x[2] - x[0];
        let y20 = y[2] - y[0];
        let z20 = z[2] - z[0];
        let x30 = x[3] - x[0];
        let y30 = y[3] - y[0];
        let z30 = z[3] - z[0];
        let det = x10 * (y20 * z30 - y30 * z20)
            - y10 * (x20 * z30 - x30 * z20)
            + z10 * (x20 * y30 - x30 * y20);
        let vol = det.abs() / 6.0;
        if vol <= 1e-24 || !vol.is_finite() { return None; }
        let inv = 1.0 / det;
        let g1 = [
            (y20 * z30 - y30 * z20) * inv,
            -(x20 * z30 - x30 * z20) * inv,
            (x20 * y30 - x30 * y20) * inv,
        ];
        let g2 = [
            -(y10 * z30 - y30 * z10) * inv,
            (x10 * z30 - x30 * z10) * inv,
            -(x10 * y30 - x30 * y10) * inv,
        ];
        let g3 = [
            (y10 * z20 - y20 * z10) * inv,
            -(x10 * z20 - x20 * z10) * inv,
            (x10 * y20 - x20 * y10) * inv,
        ];
        let g0 = [-g1[0] - g2[0] - g3[0], -g1[1] - g2[1] - g3[1], -g1[2] - g2[2] - g3[2]];
        let grads = [g0, g1, g2, g3];
        let mut exx = 0.0;
        let mut eyy = 0.0;
        let mut ezz = 0.0;
        let mut gxy = 0.0;
        let mut gyz = 0.0;
        let mut gxz = 0.0;
        for k in 0..4 {
            let [gx, gy, gz] = grads[k];
            exx += gx * u[k];
            eyy += gy * v[k];
            ezz += gz * w[k];
            gxy += gy * u[k] + gx * v[k];
            gyz += gz * v[k] + gy * w[k];
            gxz += gz * u[k] + gx * w[k];
        }
        return Some(Kinematics { strain: [exx, eyy, ezz, gxy, gyz, gxz], measure: vol, is_2d: false });
    }

    if dim == 3 && corners == 8 {
        let xi_s = [-1.0, 1.0, 1.0, -1.0, -1.0, 1.0, 1.0, -1.0];
        let et_s = [-1.0, -1.0, 1.0, 1.0, -1.0, -1.0, 1.0, 1.0];
        let ze_s = [-1.0, -1.0, -1.0, -1.0, 1.0, 1.0, 1.0, 1.0];
        let mut j = [0.0f64; 9];
        for k in 0..8 {
            let d1 = 0.125 * xi_s[k];
            let d2 = 0.125 * et_s[k];
            let d3 = 0.125 * ze_s[k];
            j[0] += d1 * x[k]; j[1] += d1 * y[k]; j[2] += d1 * z[k];
            j[3] += d2 * x[k]; j[4] += d2 * y[k]; j[5] += d2 * z[k];
            j[6] += d3 * x[k]; j[7] += d3 * y[k]; j[8] += d3 * z[k];
        }
        let det_j = j[0] * (j[4] * j[8] - j[5] * j[7])
            - j[1] * (j[3] * j[8] - j[5] * j[6])
            + j[2] * (j[3] * j[7] - j[4] * j[6]);
        let vol = 8.0 * det_j.abs();
        if vol <= 1e-24 || !vol.is_finite() { return None; }
        let inv = 1.0 / det_j;
        let inv_j = [
            (j[4] * j[8] - j[5] * j[7]) * inv,
            (j[2] * j[7] - j[1] * j[8]) * inv,
            (j[1] * j[5] - j[2] * j[4]) * inv,
            (j[5] * j[6] - j[3] * j[8]) * inv,
            (j[0] * j[8] - j[2] * j[6]) * inv,
            (j[2] * j[3] - j[0] * j[5]) * inv,
            (j[3] * j[7] - j[4] * j[6]) * inv,
            (j[1] * j[6] - j[0] * j[7]) * inv,
            (j[0] * j[4] - j[1] * j[3]) * inv,
        ];
        let mut exx = 0.0;
        let mut eyy = 0.0;
        let mut ezz = 0.0;
        let mut gxy = 0.0;
        let mut gyz = 0.0;
        let mut gxz = 0.0;
        for k in 0..8 {
            let d1 = 0.125 * xi_s[k];
            let d2 = 0.125 * et_s[k];
            let d3 = 0.125 * ze_s[k];
            let gx = inv_j[0] * d1 + inv_j[1] * d2 + inv_j[2] * d3;
            let gy = inv_j[3] * d1 + inv_j[4] * d2 + inv_j[5] * d3;
            let gz = inv_j[6] * d1 + inv_j[7] * d2 + inv_j[8] * d3;
            exx += gx * u[k];
            eyy += gy * v[k];
            ezz += gz * w[k];
            gxy += gy * u[k] + gx * v[k];
            gyz += gz * v[k] + gy * w[k];
            gxz += gz * u[k] + gx * w[k];
        }
        return Some(Kinematics { strain: [exx, eyy, ezz, gxy, gyz, gxz], measure: vol, is_2d: false });
    }

    None
}

fn strain_to_stress(eps: &V6, e: f64, nu: f64, is_2d: bool, plane_strain: bool) -> V6 {
    let [exx, eyy, ezz, gxy, gyz, gxz] = *eps;
    if is_2d {
        if plane_strain {
            let c = e / ((1.0 + nu) * (1.0 - 2.0 * nu));
            let sxx = c * ((1.0 - nu) * exx + nu * eyy);
            let syy = c * (nu * exx + (1.0 - nu) * eyy);
            let szz = nu * (sxx + syy);
            let txy = (e / (2.0 * (1.0 + nu))) * gxy;
            return [sxx, syy, szz, txy, 0.0, 0.0];
        }
        let c = e / (1.0 - nu * nu);
        let sxx = c * (exx + nu * eyy);
        let syy = c * (nu * exx + eyy);
        let txy = (e / (2.0 * (1.0 + nu))) * gxy;
        return [sxx, syy, 0.0, txy, 0.0, 0.0];
    }
    let c = e / ((1.0 + nu) * (1.0 - 2.0 * nu));
    let sxx = c * ((1.0 - nu) * exx + nu * (eyy + ezz));
    let syy = c * ((1.0 - nu) * eyy + nu * (exx + ezz));
    let szz = c * ((1.0 - nu) * ezz + nu * (exx + eyy));
    let g = e / (2.0 * (1.0 + nu));
    [sxx, syy, szz, g * gxy, g * gyz, g * gxz]
}

fn compliance_energy_density(s: &V6, e: f64, nu: f64, is_2d: bool, plane_strain: bool) -> f64 {
    let [sxx, syy, szz, txy, tyz, txz] = *s;
    if is_2d {
        if plane_strain {
            let f = (1.0 + nu) / e;
            f * ((1.0 - nu) * (sxx * sxx + syy * syy) - 2.0 * nu * sxx * syy + 2.0 * txy * txy)
        } else {
            (sxx * sxx + syy * syy - 2.0 * nu * sxx * syy + 2.0 * (1.0 + nu) * txy * txy) / e
        }
    } else {
        (sxx * sxx
            + syy * syy
            + szz * szz
            - 2.0 * nu * (sxx * syy + syy * szz + szz * sxx)
            + 2.0 * (1.0 + nu) * (txy * txy + tyz * tyz + txz * txz))
            / e
    }
}

fn js_max_zero(v: f64) -> f64 {
    if v.is_nan() { f64::NAN } else if v > 0.0 { v } else { 0.0 }
}

#[wasm_bindgen]
pub struct WasmStressError {
    node_index: NodeIndex,
    coords: Vec<f32>,
    disp_row: NodeIndex,
    disp_values: Vec<f64>,
    dw: usize,
    materials: FxHashMap<i32, (f64, f64)>,
    plane_strain: bool,
    corner_share_threshold: f64,
    group_by_eid: FxHashMap<i32, u32>,
    accum: FxHashMap<GroupKey, FxHashMap<i32, [f64; 7]>>,
    all_element_ids: Vec<i32>,
    eval_by_cell: Vec<i32>,
    eval_cells: Vec<EvalCell>,
    eval_nids: Vec<i32>,
    num_skipped: u32,
    done: bool,
    stress_values: Vec<f64>,
    flagged: Vec<i32>,
    relative_error_percent: f64,
    energy_error: f64,
    strain_energy_norm: f64,
}

#[wasm_bindgen]
impl WasmStressError {
    #[wasm_bindgen(constructor)]
    pub fn new(
        meta_json: String,
        node_ids: &[i32],
        coords: &[f32],
        disp_ids: &[i32],
        disp_values: &[f64],
        disp_components: u32,
    ) -> Result<WasmStressError, JsValue> {
        let meta: serde_json::Value =
            serde_json::from_str(&meta_json).map_err(|e| JsValue::from_str(&e.to_string()))?;
        let mut materials = FxHashMap::default();
        if let Some(arr) = meta["materials"].as_array() {
            for m in arr {
                let id = m["id"].as_i64().unwrap_or(0) as i32;
                let e = m["E"].as_f64().unwrap_or(f64::NAN);
                let nu = m["nu"].as_f64().unwrap_or(f64::NAN);
                materials.insert(id, (e, nu));
            }
        }
        Ok(WasmStressError {
            node_index: NodeIndex::new(node_ids),
            coords: coords.to_vec(),
            disp_row: NodeIndex::new(disp_ids),
            disp_values: disp_values.to_vec(),
            dw: disp_components as usize,
            materials,
            plane_strain: meta["planeStrain"].as_bool().unwrap_or(false),
            corner_share_threshold: meta["cornerShareThreshold"].as_f64().unwrap_or(0.05),
            group_by_eid: FxHashMap::default(),
            accum: FxHashMap::default(),
            all_element_ids: Vec::new(),
            eval_by_cell: Vec::new(),
            eval_cells: Vec::new(),
            eval_nids: Vec::new(),
            num_skipped: 0,
            done: false,
            stress_values: Vec::new(),
            flagged: Vec::new(),
            relative_error_percent: 0.0,
            energy_error: 0.0,
            strain_energy_norm: 0.0,
        })
    }

    #[wasm_bindgen(js_name = addPart)]
    pub fn add_part(&mut self, group_id: u32, element_ids: &[i32]) {
        for &eid in element_ids {
            self.group_by_eid.entry(eid).or_insert(group_id);
        }
    }

    #[wasm_bindgen(js_name = addBlock)]
    pub fn add_block(
        &mut self,
        name: &str,
        stride: usize,
        count: usize,
        entity_ids: &[i32],
        property_ids: &[i32],
        connectivity: &[i32],
    ) {
        if stride == 0 { return; }
        for i in 0..count {
            let eid = entity_ids.get(i).copied().unwrap_or(0);
            self.all_element_ids.push(eid);
            let prop_id = property_ids.get(i).copied();
            let mat = prop_id.and_then(|pid| self.materials.get(&pid).copied());
            let Some((e, nu)) = mat else {
                self.num_skipped += 1;
                self.eval_by_cell.push(-1);
                continue;
            };
            let base = i * stride;
            let kin = element_strain_and_measure(
                name,
                stride,
                connectivity,
                base,
                &self.node_index,
                &self.coords,
                &self.disp_row,
                &self.disp_values,
                self.dw,
            );
            let Some(kin) = kin else {
                self.num_skipped += 1;
                self.eval_by_cell.push(-1);
                continue;
            };
            let raw = strain_to_stress(&kin.strain, e, nu, kin.is_2d, self.plane_strain);
            let pid = prop_id.unwrap_or(0);
            let group = match self.group_by_eid.get(&eid).copied() {
                Some(g) => GroupKey::Part(g),
                None => GroupKey::Prop(pid),
            };
            let mut nids: Vec<i32> = Vec::with_capacity(stride);
            for k in 0..stride {
                let nid = connectivity.get(base + k).copied().unwrap_or(0);
                nids.push(nid);
                let acc = self.accum
                    .entry(group)
                    .or_default()
                    .entry(nid)
                    .or_insert([0.0; 7]);
                for c in 0..6 { acc[c] += kin.measure * raw[c]; }
                acc[6] += kin.measure;
            }
            let start = self.eval_nids.len() as u32;
            self.eval_nids.extend_from_slice(&nids);
            let idx = self.eval_cells.len() as i32;
            self.eval_cells.push(EvalCell {
                eid,
                group,
                nids_start: start,
                nids_len: nids.len() as u32,
                measure: kin.measure,
                is_2d: kin.is_2d,
                e,
                nu,
                raw,
            });
            self.eval_by_cell.push(idx);
        }
    }

    #[wasm_bindgen(js_name = finish)]
    pub fn finish(&mut self) {
        if self.done { return; }
        self.done = true;
        let n = self.all_element_ids.len();
        let mut values = vec![f64::NAN; n];
        let mut total_err_sq = 0.0f64;
        let mut total_energy_sq = 0.0f64;
        let mut cell_err: Vec<(i32, f64, usize)> = Vec::new();
        for i in 0..n {
            let eval_idx = self.eval_by_cell.get(i).copied().unwrap_or(-1);
            if eval_idx < 0 { continue; }
            let cell = &self.eval_cells[eval_idx as usize];
            let mut rec = [0.0f64; 6];
            let mut n_count = 0usize;
            let g_map = self.accum.get(&cell.group);
            let start = cell.nids_start as usize;
            let end = start + cell.nids_len as usize;
            if let Some(g_map) = g_map {
                for idx in start..end {
                    let nid = self.eval_nids[idx];
                    if let Some(acc) = g_map.get(&nid) {
                        if acc[6] > 0.0 {
                            for c in 0..6 { rec[c] += acc[c] / acc[6]; }
                            n_count += 1;
                        }
                    }
                }
            }
            if n_count == 0 {
                self.num_skipped += 1;
                continue;
            }
            for c in 0..6 { rec[c] /= n_count as f64; }
            let mut diff = [0.0f64; 6];
            for c in 0..6 { diff[c] = rec[c] - cell.raw[c]; }
            let e_dens = js_max_zero(compliance_energy_density(&diff, cell.e, cell.nu, cell.is_2d, self.plane_strain));
            let u_dens = js_max_zero(compliance_energy_density(&rec, cell.e, cell.nu, cell.is_2d, self.plane_strain));
            let err_sq = cell.measure * e_dens;
            let u_sq = cell.measure * u_dens;
            total_err_sq += err_sq;
            total_energy_sq += u_sq;
            cell_err.push((cell.eid, err_sq, i));
            values[i] = (cell.e * e_dens).sqrt();
        }
        self.energy_error = total_err_sq.sqrt();
        self.strain_energy_norm = total_energy_sq.sqrt();
        let denom = (total_energy_sq + total_err_sq).sqrt();
        self.relative_error_percent = if denom > 0.0 { (self.energy_error / denom) * 100.0 } else { 0.0 };
        if total_err_sq > 0.0 {
            let mut order: Vec<usize> = (0..cell_err.len()).collect();
            order.sort_by(|&a, &b| {
                let ca = cell_err[a].1;
                let cb = cell_err[b].1;
                cb.partial_cmp(&ca).unwrap_or(std::cmp::Ordering::Equal)
                    .then(cell_err[a].2.cmp(&cell_err[b].2))
            });
            for idx in order {
                let (eid, err_sq, _) = cell_err[idx];
                if err_sq / total_err_sq >= self.corner_share_threshold {
                    self.flagged.push(eid);
                } else {
                    break;
                }
            }
        }
        self.stress_values = values;
    }

    #[wasm_bindgen(js_name = elementIds)]
    pub fn element_ids(&self) -> js_sys::Int32Array {
        js_sys::Int32Array::from(self.all_element_ids.as_slice())
    }

    #[wasm_bindgen(js_name = values)]
    pub fn values(&self) -> js_sys::Float64Array {
        js_sys::Float64Array::from(self.stress_values.as_slice())
    }

    #[wasm_bindgen(js_name = flaggedIds)]
    pub fn flagged_ids(&self) -> js_sys::Int32Array {
        js_sys::Int32Array::from(self.flagged.as_slice())
    }

    #[wasm_bindgen(js_name = relativeErrorPercent)]
    pub fn relative_error_percent(&self) -> f64 { self.relative_error_percent }

    #[wasm_bindgen(js_name = energyError)]
    pub fn energy_error(&self) -> f64 { self.energy_error }

    #[wasm_bindgen(js_name = strainEnergyNorm)]
    pub fn strain_energy_norm(&self) -> f64 { self.strain_energy_norm }

    #[wasm_bindgen(js_name = numEvaluated)]
    pub fn num_evaluated(&self) -> u32 { self.eval_cells.len() as u32 }

    #[wasm_bindgen(js_name = numSkipped)]
    pub fn num_skipped(&self) -> u32 { self.num_skipped }
}

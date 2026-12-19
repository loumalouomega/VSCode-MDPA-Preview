//! ASME-style stress linearisation along a two-point path, mirroring
//! `linearizeStressAlongPath` in `src/parser/sectionResultant.ts`
//! (roadmap item 87 follow-up).

use crate::cell_locator::{collect_block_meshio, parse_block_metas, BlockMeta, Locator, Simplex};
use crate::fxhash::NodeIndex;
use serde_json::json;
use wasm_bindgen::prelude::*;

const NO_CELLS_ERROR: &str = "The mesh has no cells to sample from.";
const FEWER_THAN_TWO_ERROR: &str =
    "Fewer than 2 path samples lie inside the mesh with valid stress values.";

struct StressMeta {
    components: usize,
    layout: [Option<i32>; 6],
    layout_width: Option<usize>,
    layout_name: Option<String>,
    shear_factor: f64,
    length: f64,
}

fn von_mises_sym6(s: &[f64; 6]) -> f64 {
    let tr = s[0] + s[1] + s[2];
    let m = tr / 3.0;
    let mut dd = 0.0f64;
    dd += (s[0] - m) * (s[0] - m);
    dd += s[3] * s[3];
    dd += s[5] * s[5];
    dd += s[3] * s[3];
    dd += (s[1] - m) * (s[1] - m);
    dd += s[4] * s[4];
    dd += s[5] * s[5];
    dd += s[4] * s[4];
    dd += (s[2] - m) * (s[2] - m);
    (1.5 * dd).sqrt()
}

fn sym6_from_tuple(
    tuple: &[f64],
    layout: &[Option<i32>; 6],
    shear_factor: f64,
) -> Result<Option<[f64; 6]>, String> {
    let get = |idx: Option<i32>| -> Result<f64, String> {
        let Some(i) = idx else {
            return Ok(0.0);
        };
        if i < 0 {
            return Ok(f64::NAN);
        }
        let u = i as usize;
        if u >= tuple.len() {
            return Err(format!(
                "Tensor component index {} is outside this {}-component field.",
                i,
                tuple.len()
            ));
        }
        Ok(tuple[u])
    };
    let xx = get(layout[0])?;
    let yy = get(layout[1])?;
    let zz = get(layout[2])?;
    let xy = get(layout[3])? * shear_factor;
    let yz = get(layout[4])? * shear_factor;
    let xz = get(layout[5])? * shear_factor;
    let t = [xx, xy, xz, xy, yy, yz, xz, yz, zz];
    if !t.iter().all(|v| v.is_finite()) {
        return Ok(None);
    }
    Ok(Some([t[0], t[4], t[8], t[1], t[5], t[2]]))
}

fn summary_json(s: &[f64; 6]) -> serde_json::Value {
    json!({
        "components": [s[0], s[1], s[2], s[3], s[4], s[5]],
        "vonMises": von_mises_sym6(s),
    })
}

#[wasm_bindgen]
pub struct WasmStressLinearization {
    meta: StressMeta,
    node_index: NodeIndex,
    node_ids: Vec<i32>,
    coords: Vec<f32>,
    field_row: NodeIndex,
    field_values: Vec<f64>,
    positions: Vec<f64>,
    distances: Vec<f64>,
    block_metas: Vec<BlockMeta>,
    tets: Vec<Simplex>,
    tris: Vec<Simplex>,
    error_message: Option<String>,
    report_json: String,
    sample_data: Vec<f64>,
    finished: bool,
}

#[wasm_bindgen]
impl WasmStressLinearization {
    #[wasm_bindgen(constructor)]
    pub fn new(
        meta_json: String,
        node_ids: &[i32],
        coords: &[f32],
        field_ids: &[i32],
        field_values: &[f64],
        positions: &[f64],
        distances: &[f64],
    ) -> Result<WasmStressLinearization, JsValue> {
        let meta: serde_json::Value =
            serde_json::from_str(&meta_json).map_err(|e| JsValue::from_str(&e.to_string()))?;
        let components = meta["components"].as_u64().unwrap_or(1) as usize;
        let mut layout = [None; 6];
        if let Some(arr) = meta["layout"].as_array() {
            for (i, slot) in layout.iter_mut().enumerate() {
                *slot = arr.get(i).and_then(|v| v.as_i64()).map(|v| v as i32);
            }
        }
        let layout_width = meta["layoutWidth"]
            .as_i64()
            .filter(|w| *w >= 0)
            .map(|w| w as usize);
        let layout_name = meta["layoutName"]
            .as_str()
            .filter(|s| !s.is_empty())
            .map(|s| s.to_string());
        let shear_factor = meta["shearFactor"].as_f64().unwrap_or(1.0);
        let length = meta["length"].as_f64().unwrap_or(0.0);
        let (block_metas, tet_cap, tri_cap) = parse_block_metas(meta.get("blocks"));
        Ok(WasmStressLinearization {
            meta: StressMeta {
                components,
                layout,
                layout_width,
                layout_name,
                shear_factor,
                length,
            },
            node_index: NodeIndex::new(node_ids),
            node_ids: node_ids.to_vec(),
            coords: coords.to_vec(),
            field_row: NodeIndex::new(field_ids),
            field_values: field_values.to_vec(),
            positions: positions.to_vec(),
            distances: distances.to_vec(),
            block_metas,
            tets: Vec::with_capacity(tet_cap),
            tris: Vec::with_capacity(tri_cap),
            error_message: None,
            report_json: "{}".to_string(),
            sample_data: Vec::new(),
            finished: false,
        })
    }

    #[wasm_bindgen(js_name = addBlock)]
    pub fn add_block(&mut self, index: usize, connectivity: &[i32]) {
        let Some(meta) = self.block_metas.get(index).copied() else {
            return;
        };
        collect_block_meshio(
            meta.vtk,
            meta.count,
            meta.stride,
            connectivity,
            &self.node_index,
            &self.coords,
            &mut self.tets,
            &mut self.tris,
        );
    }

    #[wasm_bindgen(js_name = finish)]
    pub fn finish(&mut self) {
        if self.finished {
            return;
        }
        self.finished = true;
        let use_tets = !self.tets.is_empty();
        let build_result = {
            let simplices = if use_tets { &self.tets } else { &self.tris };
            if simplices.is_empty() {
                Err(NO_CELLS_ERROR.to_string())
            } else {
                Locator::build(simplices)
            }
        };
        let locator = match build_result {
            Ok(locator) => locator,
            Err(e) => {
                self.error_message = Some(e);
                return;
            }
        };
        let simplices = if use_tets { &self.tets } else { &self.tris };

        let node_count = self.node_ids.len();
        let components = self.meta.components;
        let sample_c = components.max(1);
        let mut node_row = vec![-1i32; node_count];
        for i in 0..node_count {
            let id = self.node_ids[i];
            if let Some(row) = self.field_row.get(id) {
                let r = row as usize;
                let mut ok = true;
                for k in 0..sample_c {
                    let v = self
                        .field_values
                        .get(r * sample_c + k)
                        .copied()
                        .unwrap_or(f64::NAN);
                    if !v.is_finite() {
                        ok = false;
                    }
                }
                if ok {
                    node_row[i] = row as i32;
                }
            }
        }

        let sample_count = self.distances.len();
        let outcome: Result<(String, Vec<f64>), String> = (|| {
            let mut values = vec![0.0f64; sample_count * sample_c];
            let mut covered = vec![false; sample_count];
            let mut sums = vec![0.0f64; sample_c];
            for i in 0..sample_count {
                for v in sums.iter_mut() {
                    *v = 0.0;
                }
                let p = [
                    self.positions.get(i * 3).copied().unwrap_or(f64::NAN),
                    self.positions.get(i * 3 + 1).copied().unwrap_or(f64::NAN),
                    self.positions.get(i * 3 + 2).copied().unwrap_or(f64::NAN),
                ];
                let Some((si, weights, len)) = locator.locate(simplices, p) else {
                    continue;
                };
                let s = &simplices[si];
                let mut cov = 0.0f64;
                for k in 0..len as usize {
                    let id = s.ids[k];
                    let Some(mi) = self.node_index.get(id) else {
                        continue;
                    };
                    let row = node_row[mi as usize];
                    if row >= 0 {
                        let w = weights[k];
                        cov += w;
                        let r = row as usize;
                        for q in 0..sample_c {
                            sums[q] += w
                                * self
                                    .field_values
                                    .get(r * sample_c + q)
                                    .copied()
                                    .unwrap_or(0.0);
                        }
                    }
                }
                if (cov - 1.0).abs() < 1e-9 && sums.iter().all(|v| v.is_finite()) {
                    covered[i] = true;
                    values[i * sample_c..(i + 1) * sample_c].copy_from_slice(&sums);
                }
            }

            let mut valid_idx: Vec<usize> = Vec::new();
            let mut sym_samples: Vec<[f64; 6]> = Vec::new();
            for i in 0..sample_count {
                if !covered[i] {
                    continue;
                }
                let tuple = &values[i * sample_c..i * sample_c + components];
                if let Some(w) = self.meta.layout_width {
                    if tuple.len() != w {
                        return Err(format!(
                            "Tensor layout {} needs a {}-component field; this field has {}.",
                            self.meta.layout_name.as_deref().unwrap_or(""),
                            w,
                            tuple.len()
                        ));
                    }
                }
                match sym6_from_tuple(tuple, &self.meta.layout, self.meta.shear_factor)? {
                    Some(sym) => {
                        valid_idx.push(i);
                        sym_samples.push(sym);
                    }
                    None => continue,
                }
            }
            if valid_idx.len() < 2 {
                return Err(FEWER_THAN_TWO_ERROR.to_string());
            }

            let length = self.meta.length;
            let mut membrane = [0.0f64; 6];
            let mut bending = [0.0f64; 6];
            let mut span = 0.0f64;
            for m in 0..valid_idx.len() - 1 {
                let x0 = self
                    .distances
                    .get(valid_idx[m])
                    .copied()
                    .unwrap_or(f64::NAN);
                let x1 = self
                    .distances
                    .get(valid_idx[m + 1])
                    .copied()
                    .unwrap_or(f64::NAN);
                let ds = x1 - x0;
                if !(ds > 0.0) {
                    continue;
                }
                span += ds;
                let s0 = sym_samples[m];
                let s1 = sym_samples[m + 1];
                let w0 = length / 2.0 - x0;
                let w1 = length / 2.0 - x1;
                for k in 0..6 {
                    membrane[k] += 0.5 * (s0[k] + s1[k]) * ds;
                    bending[k] += (ds / 6.0)
                        * (s0[k] * (2.0 * w0 + w1) + s1[k] * (w0 + 2.0 * w1));
                }
            }
            for k in 0..6 {
                membrane[k] /= span;
                bending[k] *= 6.0 / (span * span);
            }
            let mut m_plus_b_start = [0.0f64; 6];
            let mut m_plus_b_end = [0.0f64; 6];
            for k in 0..6 {
                m_plus_b_start[k] = membrane[k] + bending[k];
                m_plus_b_end[k] = membrane[k] - bending[k];
            }

            let mut peak_max = 0.0f64;
            let mut total_max = 0.0f64;
            let mut sample_data = Vec::with_capacity(valid_idx.len() * 8);
            let mem_vm = von_mises_sym6(&membrane);
            for m in 0..valid_idx.len() {
                let idx = valid_idx[m];
                let dist = self
                    .distances
                    .get(idx)
                    .copied()
                    .unwrap_or(f64::NAN);
                let factor = 1.0 - (2.0 * dist) / length;
                let mut b_local = [0.0f64; 6];
                let mut p_local = [0.0f64; 6];
                for k in 0..6 {
                    b_local[k] = bending[k] * factor;
                    p_local[k] = sym_samples[m][k] - membrane[k] - b_local[k];
                }
                let tot_vm = von_mises_sym6(&sym_samples[m]);
                let bnd_vm = von_mises_sym6(&b_local);
                let pk_vm = von_mises_sym6(&p_local);
                if pk_vm > peak_max {
                    peak_max = pk_vm;
                }
                if tot_vm > total_max {
                    total_max = tot_vm;
                }
                sample_data.extend_from_slice(&[
                    dist,
                    self.positions.get(idx * 3).copied().unwrap_or(f64::NAN),
                    self.positions.get(idx * 3 + 1).copied().unwrap_or(f64::NAN),
                    self.positions.get(idx * 3 + 2).copied().unwrap_or(f64::NAN),
                    tot_vm,
                    mem_vm,
                    bnd_vm,
                    pk_vm,
                ]);
            }

            let report = json!({
                "sampleCount": sample_count,
                "covered": valid_idx.len(),
                "uncovered": sample_count - valid_idx.len(),
                "membrane": summary_json(&membrane),
                "bendingAtStart": summary_json(&bending),
                "membranePlusBendingStart": summary_json(&m_plus_b_start),
                "membranePlusBendingEnd": summary_json(&m_plus_b_end),
                "peakMaxVonMises": peak_max,
                "totalMaxVonMises": total_max,
            });
            Ok((report.to_string(), sample_data))
        })();

        match outcome {
            Ok((report, sample_data)) => {
                self.report_json = report;
                self.sample_data = sample_data;
            }
            Err(message) => {
                self.error_message = Some(message);
            }
        }
    }

    #[wasm_bindgen(js_name = errorMessage)]
    pub fn error_message(&self) -> String {
        self.error_message.clone().unwrap_or_default()
    }

    #[wasm_bindgen(js_name = reportJson)]
    pub fn report_json(&self) -> String {
        self.report_json.clone()
    }

    #[wasm_bindgen(js_name = sampleData)]
    pub fn sample_data(&self) -> js_sys::Float64Array {
        js_sys::Float64Array::from(self.sample_data.as_slice())
    }
}

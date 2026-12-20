//! Barycentric Nodal field sampling at arbitrary points, mirroring
//! `sampleNodalFieldAt` in `src/parser/meshCompare.ts` (roadmap item 87
//! follow-up).

use crate::cell_locator::{collect_block_meshio, parse_block_metas, BlockMeta, Locator, Simplex};
use crate::fxhash::NodeIndex;
use wasm_bindgen::prelude::*;

const NO_CELLS_ERROR: &str = "The mesh has no cells to sample from.";

#[wasm_bindgen]
pub struct WasmNodalFieldSample {
    components: usize,
    node_index: NodeIndex,
    node_ids: Vec<i32>,
    coords: Vec<f32>,
    field_row: NodeIndex,
    field_values: Vec<f64>,
    points: Vec<f64>,
    block_metas: Vec<BlockMeta>,
    tets: Vec<Simplex>,
    tris: Vec<Simplex>,
    error_message: Option<String>,
    values: Vec<f64>,
    covered: Vec<u8>,
    finished: bool,
}

#[wasm_bindgen]
impl WasmNodalFieldSample {
    #[wasm_bindgen(constructor)]
    pub fn new(
        meta_json: String,
        node_ids: &[i32],
        coords: &[f32],
        field_ids: &[i32],
        field_values: &[f64],
        points: &[f64],
    ) -> Result<WasmNodalFieldSample, JsValue> {
        let meta: serde_json::Value =
            serde_json::from_str(&meta_json).map_err(|e| JsValue::from_str(&e.to_string()))?;
        let components = meta["components"].as_u64().unwrap_or(1) as usize;
        let (block_metas, tet_cap, tri_cap) = parse_block_metas(meta.get("blocks"));
        Ok(WasmNodalFieldSample {
            components,
            node_index: NodeIndex::new(node_ids),
            node_ids: node_ids.to_vec(),
            coords: coords.to_vec(),
            field_row: NodeIndex::new(field_ids),
            field_values: field_values.to_vec(),
            points: points.to_vec(),
            block_metas,
            tets: Vec::with_capacity(tet_cap),
            tris: Vec::with_capacity(tri_cap),
            error_message: None,
            values: Vec::new(),
            covered: Vec::new(),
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
        let sample_c = self.components.max(1);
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

        let n_points = self.points.len() / 3;
        let mut values = vec![0.0f64; n_points.saturating_mul(sample_c)];
        let mut covered = vec![0u8; n_points];
        let mut sums = vec![0.0f64; sample_c];
        for i in 0..n_points {
            for v in sums.iter_mut() {
                *v = 0.0;
            }
            let p = [
                self.points.get(i * 3).copied().unwrap_or(f64::NAN),
                self.points.get(i * 3 + 1).copied().unwrap_or(f64::NAN),
                self.points.get(i * 3 + 2).copied().unwrap_or(f64::NAN),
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
                covered[i] = 1;
                values[i * sample_c..(i + 1) * sample_c].copy_from_slice(&sums);
            }
        }
        self.values = values;
        self.covered = covered;
    }

    #[wasm_bindgen(js_name = errorMessage)]
    pub fn error_message(&self) -> String {
        self.error_message.clone().unwrap_or_default()
    }

    #[wasm_bindgen(js_name = values)]
    pub fn values(&self) -> js_sys::Float64Array {
        js_sys::Float64Array::from(self.values.as_slice())
    }

    #[wasm_bindgen(js_name = covered)]
    pub fn covered(&self) -> js_sys::Uint8Array {
        js_sys::Uint8Array::from(self.covered.as_slice())
    }
}

//! Barycentric Nodal field sampling at arbitrary points, mirroring
//! `sampleNodalFieldAt` in `src/parser/meshCompare.ts` (roadmap item 87
//! follow-up).

use crate::cell_locator::{parse_block_metas, BlockMeta};
use crate::mesh_edit::{edit_api, getters, parse_json};
use kkss_common::cells::sampler::{NodalSampler, Samples};
use wasm_bindgen::prelude::*;

#[wasm_bindgen]
pub struct WasmNodalFieldSample {
    mesh: NodalSampler,
    points: Vec<f64>,
    block_metas: Vec<BlockMeta>,
    error_message: Option<String>,
    values: Vec<f64>,
    covered: Vec<u8>,
    finished: bool,
}

edit_api!(WasmNodalFieldSample: error);
getters!(WasmNodalFieldSample { values: Float64Array = values, covered: Uint8Array = covered });

#[wasm_bindgen]
impl WasmNodalFieldSample {
    #[wasm_bindgen(constructor)]
    pub fn new(
        meta_json: String,
        node_ids: &[i32],
        coords: Vec<f32>,
        field_ids: &[i32],
        field_values: Vec<f64>,
        points: Vec<f64>,
    ) -> Result<WasmNodalFieldSample, JsValue> {
        let meta = parse_json(&meta_json)?;
        let components = meta["components"].as_u64().unwrap_or(1) as usize;
        let (block_metas, tets, tris) = parse_block_metas(meta.get("blocks"));
        Ok(WasmNodalFieldSample {
            mesh: NodalSampler::new(node_ids, coords, components, field_ids, field_values, tets, tris),
            points,
            block_metas,
            error_message: None,
            values: Vec::new(),
            covered: Vec::new(),
            finished: false,
        })
    }

    #[wasm_bindgen(js_name = addBlock)]
    pub fn add_block(&mut self, index: usize, connectivity: &[i32]) {
        if let Some(b) = self.block_metas.get(index) {
            self.mesh.add_block(b.vtk, b.count, b.stride, connectivity);
        }
    }

    #[wasm_bindgen(js_name = finish)]
    pub fn finish(&mut self) {
        if std::mem::replace(&mut self.finished, true) {
            return;
        }
        match self.mesh.sample(&self.points, self.points.len() / 3) {
            Ok(Samples { values, covered, .. }) => {
                self.values = values;
                self.covered = covered.into_iter().map(u8::from).collect();
            }
            Err(e) => self.error_message = Some(e),
        }
    }
}

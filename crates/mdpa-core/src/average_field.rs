//! Nodal <-> elemental/conditional field averaging, mirroring `averageField`
//! in `src/parser/fieldCalc.ts` (roadmap item 87 follow-up).

use crate::fxhash::NodeIndex;
use crate::mesh_edit::{getters, parse_json};
use kkss_common::cells::cell_nodes::CellNodes;
use kkss_common::cells::field_average::{cells_to_nodes, nodes_to_cells, Rows};
use wasm_bindgen::prelude::*;

#[wasm_bindgen]
pub struct WasmAverageField {
    nodal_to_elemental: bool,
    cell_kind: &'static str,
    components: usize,
    source_index: NodeIndex,
    source_values: Vec<f64>,
    cells: CellNodes,
    out_ids: Vec<i32>,
    out_values: Vec<f64>,
    finished: bool,
}

getters!(WasmAverageField {
    ids: Int32Array = out_ids,
    values: Float64Array = out_values,
});

#[wasm_bindgen]
impl WasmAverageField {
    #[wasm_bindgen(constructor)]
    pub fn new(
        meta_json: String,
        source_ids: &[i32],
        source_values: Vec<f64>,
    ) -> Result<WasmAverageField, JsValue> {
        let meta = parse_json(&meta_json)?;
        let conditional = meta["cellKind"].as_str() == Some("Conditional");
        Ok(WasmAverageField {
            nodal_to_elemental: meta["direction"].as_str() == Some("nodalToElemental"),
            cell_kind: if conditional { "Conditions" } else { "Elements" },
            components: meta["components"].as_u64().unwrap_or(1) as usize,
            source_index: NodeIndex::new(source_ids),
            source_values,
            cells: CellNodes::default(),
            out_ids: Vec::new(),
            out_values: Vec::new(),
            finished: false,
        })
    }

    #[wasm_bindgen(js_name = addBlock)]
    pub fn add_block(
        &mut self,
        kind: &str,
        count: usize,
        stride: usize,
        entity_ids: &[i32],
        connectivity: &[i32],
    ) {
        if kind == self.cell_kind {
            self.cells.add_block(count, stride, entity_ids, connectivity);
        }
    }

    #[wasm_bindgen(js_name = finish)]
    pub fn finish(&mut self) {
        if std::mem::replace(&mut self.finished, true) {
            return;
        }
        let field = Rows {
            index: &self.source_index,
            values: &self.source_values,
            components: self.components,
        };
        let average = if self.nodal_to_elemental { nodes_to_cells } else { cells_to_nodes };
        (self.out_ids, self.out_values) = average(&self.cells, &field);
    }
}

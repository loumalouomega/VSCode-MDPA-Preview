//! Nodal <-> elemental/conditional field averaging, mirroring `averageField`
//! in `src/parser/fieldCalc.ts` (roadmap item 87 follow-up).

use crate::fxhash::{FxHashMap, NodeIndex};
use wasm_bindgen::prelude::*;

struct CellRec {
    entity_id: i32,
    start: usize,
    len: usize,
}

#[wasm_bindgen]
pub struct WasmAverageField {
    nodal_to_elemental: bool,
    cell_kind: String,
    components: usize,
    source_index: NodeIndex,
    source_values: Vec<f64>,
    cells: Vec<CellRec>,
    id_slots: FxHashMap<i32, usize>,
    node_data: Vec<i32>,
    out_ids: Vec<i32>,
    out_values: Vec<f64>,
    finished: bool,
}

#[wasm_bindgen]
impl WasmAverageField {
    #[wasm_bindgen(constructor)]
    pub fn new(
        meta_json: String,
        source_ids: &[i32],
        source_values: &[f64],
    ) -> Result<WasmAverageField, JsValue> {
        let meta: serde_json::Value =
            serde_json::from_str(&meta_json).map_err(|e| JsValue::from_str(&e.to_string()))?;
        let nodal_to_elemental = meta["direction"].as_str() == Some("nodalToElemental");
        let cell_kind = meta["cellKind"].as_str().unwrap_or("Elemental").to_string();
        let components = meta["components"].as_u64().unwrap_or(1) as usize;
        Ok(WasmAverageField {
            nodal_to_elemental,
            cell_kind,
            components,
            source_index: NodeIndex::new(source_ids),
            source_values: source_values.to_vec(),
            cells: Vec::new(),
            id_slots: FxHashMap::default(),
            node_data: Vec::new(),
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
        let wanted = if self.cell_kind == "Conditional" {
            "Conditions"
        } else {
            "Elements"
        };
        if kind != wanted {
            return;
        }
        self.cells.reserve(count);
        self.node_data.reserve(count.saturating_mul(stride));
        for c in 0..count {
            let entity_id = entity_ids.get(c).copied().unwrap_or(0);
            let base = c.saturating_mul(stride);
            let start = base.min(connectivity.len());
            let end = base.saturating_add(stride).min(connectivity.len());
            let len = end.saturating_sub(start);
            let data_start = self.node_data.len();
            self.node_data.extend_from_slice(&connectivity[start..end]);
            if let Some(&slot) = self.id_slots.get(&entity_id) {
                let rec = &mut self.cells[slot];
                rec.start = data_start;
                rec.len = len;
            } else {
                let slot = self.cells.len();
                self.cells.push(CellRec {
                    entity_id,
                    start: data_start,
                    len,
                });
                self.id_slots.insert(entity_id, slot);
            }
        }
    }

    #[wasm_bindgen(js_name = finish)]
    pub fn finish(&mut self) {
        if self.finished {
            return;
        }
        self.finished = true;
        let comps = self.components;
        if self.nodal_to_elemental {
            let mut out_ids: Vec<i32> = Vec::new();
            let mut out_values: Vec<f64> = Vec::new();
            for cell in &self.cells {
                let nodes = &self.node_data[cell.start..cell.start + cell.len];
                let mut ok = true;
                for &nid in nodes {
                    if self.source_index.get(nid).is_none() {
                        ok = false;
                        break;
                    }
                }
                if !ok {
                    continue;
                }
                let len = nodes.len() as f64;
                let vals_start = out_values.len();
                out_values.resize(vals_start + comps, 0.0);
                for &nid in nodes {
                    let r = self.source_index.get(nid).unwrap() as usize;
                    for k in 0..comps {
                        let v = self
                            .source_values
                            .get(r * comps + k)
                            .copied()
                            .unwrap_or(f64::NAN);
                        out_values[vals_start + k] += v / len;
                    }
                }
                out_ids.push(cell.entity_id);
            }
            self.out_ids = out_ids;
            self.out_values = out_values;
            return;
        }

        struct PerNode {
            node_id: i32,
            rows: Vec<u32>,
        }
        let mut per_node: Vec<PerNode> = Vec::new();
        let mut node_slots: FxHashMap<i32, usize> = FxHashMap::default();
        for cell in &self.cells {
            let Some(row) = self.source_index.get(cell.entity_id) else {
                continue;
            };
            let nodes = &self.node_data[cell.start..cell.start + cell.len];
            for &nid in nodes {
                let slot = if let Some(&s) = node_slots.get(&nid) {
                    s
                } else {
                    let s = per_node.len();
                    per_node.push(PerNode {
                        node_id: nid,
                        rows: Vec::new(),
                    });
                    node_slots.insert(nid, s);
                    s
                };
                per_node[slot].rows.push(row);
            }
        }
        let mut out_ids: Vec<i32> = Vec::with_capacity(per_node.len());
        let mut out_values: Vec<f64> = Vec::with_capacity(per_node.len().saturating_mul(comps));
        for entry in &per_node {
            let len = entry.rows.len() as f64;
            let vals_start = out_values.len();
            out_values.resize(vals_start + comps, 0.0);
            for &r in &entry.rows {
                let r = r as usize;
                for k in 0..comps {
                    let v = self
                        .source_values
                        .get(r * comps + k)
                        .copied()
                        .unwrap_or(f64::NAN);
                    out_values[vals_start + k] += v / len;
                }
            }
            out_ids.push(entry.node_id);
        }
        self.out_ids = out_ids;
        self.out_values = out_values;
    }

    #[wasm_bindgen(js_name = ids)]
    pub fn ids(&self) -> js_sys::Int32Array {
        js_sys::Int32Array::from(self.out_ids.as_slice())
    }

    #[wasm_bindgen(js_name = values)]
    pub fn values(&self) -> js_sys::Float64Array {
        js_sys::Float64Array::from(self.out_values.as_slice())
    }
}

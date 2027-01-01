//! Threshold cell selection: Elements/Conditions whose Nodal field values (or
//! own Elemental/Conditional value) fall in an inclusive [lo, hi] window,
//! mirroring `thresholdCells` in `src/parser/thresholdCells.ts` (roadmap item
//! 87 follow-up). The field lookup uses dense/sparse id indexing with
//! last-wins duplicate ids and finite-only comparisons.

use kkss_common::field_component::Component;
use crate::mesh_edit::{getters, parse_json};
use crate::fxhash::NodeIndex;
use wasm_bindgen::prelude::*;

struct Block {
    kind: u8, // 0 Elements, 1 Conditions
    count: usize,
    stride: usize,
    entity_ids: Vec<i32>,
    connectivity: Vec<i32>,
}

#[wasm_bindgen]
pub struct WasmThresholdCells {
    field_kind: u8, // 0 Nodal, 1 Elemental, 2 Conditional
    want_all: bool,
    lo: f64,
    hi: f64,
    lookup_index: NodeIndex,
    lookup_values: Vec<f64>,
    blocks: Vec<Block>,
    element_ids: Vec<i32>,
    condition_ids: Vec<i32>,
    finished: bool,
}

getters!(WasmThresholdCells {
    elementIds: Int32Array = element_ids,
    conditionIds: Int32Array = condition_ids,
});

#[wasm_bindgen]
impl WasmThresholdCells {
    #[wasm_bindgen(constructor)]
    pub fn new(
        meta_json: String,
        components: i32,
        lo: f64,
        hi: f64,
        field_ids: &[i32],
        field_values: &[f64],
    ) -> Result<WasmThresholdCells, JsValue> {
        let meta = parse_json(&meta_json)?;
        let field_kind = meta["fieldKind"].as_u64().unwrap_or(0) as u8;
        let want_all = meta["all"].as_bool().unwrap_or(true);
        let component = meta["component"].as_str().unwrap_or("mag");
        let value = Component::parse(component).of_rows(components.max(0) as usize);
        let lookup_values = (0..field_ids.len()).map(|row| value.at(field_values, row)).collect();
        Ok(WasmThresholdCells {
            field_kind,
            want_all,
            lo,
            hi,
            lookup_index: NodeIndex::new(field_ids),
            lookup_values,
            blocks: Vec::new(),
            element_ids: Vec::new(),
            condition_ids: Vec::new(),
            finished: false,
        })
    }

    #[wasm_bindgen(js_name = addBlock)]
    pub fn add_block(
        &mut self,
        kind: u8,
        count: usize,
        stride: usize,
        entity_ids: Vec<i32>,
        connectivity: Vec<i32>,
    ) {
        self.blocks.push(Block {
            kind,
            count,
            stride,
            entity_ids,
            connectivity,
        });
    }

    #[inline(always)]
    fn value_of(&self, id: i32) -> f64 {
        match self.lookup_index.get(id) {
            Some(row) => self
                .lookup_values
                .get(row as usize)
                .copied()
                .unwrap_or(f64::NAN),
            None => f64::NAN,
        }
    }

    #[inline(always)]
    fn in_range(&self, v: f64) -> bool {
        v.is_finite() && v >= self.lo && v <= self.hi
    }

    #[wasm_bindgen(js_name = finish)]
    pub fn finish(&mut self) {
        if self.finished {
            return;
        }
        self.finished = true;
        let mut element_ids: Vec<i32> = Vec::new();
        let mut condition_ids: Vec<i32> = Vec::new();
        match self.field_kind {
            0 => {
                for block in &self.blocks {
                    if block.kind > 1 {
                        continue;
                    }
                    let conn = &block.connectivity;
                    for i in 0..block.count {
                        let base = i.saturating_mul(block.stride);
                        let end = base
                            .saturating_add(block.stride)
                            .min(conn.len());
                        let pass = if self.want_all {
                            let mut ok = true;
                            for k in base..end {
                                let v = self.value_of(conn[k]);
                                if !self.in_range(v) {
                                    ok = false;
                                    break;
                                }
                            }
                            ok
                        } else {
                            let mut hit = false;
                            for k in base..end {
                                let v = self.value_of(conn[k]);
                                if self.in_range(v) {
                                    hit = true;
                                    break;
                                }
                            }
                            hit
                        };
                        if pass {
                            if let Some(&id) = block.entity_ids.get(i) {
                                if block.kind == 0 {
                                    element_ids.push(id);
                                } else {
                                    condition_ids.push(id);
                                }
                            }
                        }
                    }
                }
            }
            1 => {
                for block in &self.blocks {
                    if block.kind != 0 {
                        continue;
                    }
                    for i in 0..block.count {
                        if let Some(&id) = block.entity_ids.get(i) {
                            if self.in_range(self.value_of(id)) {
                                element_ids.push(id);
                            }
                        }
                    }
                }
            }
            _ => {
                for block in &self.blocks {
                    if block.kind != 1 {
                        continue;
                    }
                    for i in 0..block.count {
                        if let Some(&id) = block.entity_ids.get(i) {
                            if self.in_range(self.value_of(id)) {
                                condition_ids.push(id);
                            }
                        }
                    }
                }
            }
        }
        self.element_ids = element_ids;
        self.condition_ids = condition_ids;
    }
}

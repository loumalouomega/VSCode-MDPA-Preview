//! Threshold cell selection: Elements/Conditions whose Nodal field values (or
//! own Elemental/Conditional value) fall in an inclusive [lo, hi] window,
//! mirroring `thresholdCells` in `src/parser/thresholdCells.ts` (roadmap item
//! 87 follow-up). The field lookup uses dense/sparse id indexing with
//! last-wins duplicate ids and finite-only comparisons.

use crate::fxhash::NodeIndex;
use serde_json::Value;
use wasm_bindgen::prelude::*;

#[derive(Clone, Copy)]
enum CompSpec {
    Mag,
    Num(f64),
}

#[derive(Clone, Copy)]
enum Kind {
    Scalar,
    Mag,
    Column { offset: i64 },
    ConstZero,
    AllNan,
}

fn parse_component(text: &str) -> CompSpec {
    if text == "mag" {
        return CompSpec::Mag;
    }
    let v = match text {
        "Infinity" => f64::INFINITY,
        "-Infinity" => f64::NEG_INFINITY,
        "NaN" => f64::NAN,
        other => other.parse::<f64>().unwrap_or(f64::NAN),
    };
    CompSpec::Num(v)
}

fn make_kind(components: i32, comp: CompSpec) -> Kind {
    if components <= 1 {
        return Kind::Scalar;
    }
    match comp {
        CompSpec::Mag => Kind::Mag,
        CompSpec::Num(v) => {
            if v.is_nan() || v >= components as f64 {
                Kind::ConstZero
            } else if !v.is_finite() || v.fract() != 0.0 || v < i64::MIN as f64 {
                Kind::AllNan
            } else {
                Kind::Column {
                    offset: v as i64,
                }
            }
        }
    }
}

#[inline(always)]
fn get_value(values: &[f64], idx: i64) -> f64 {
    if idx < 0 || (idx as u64) >= values.len() as u64 {
        return f64::NAN;
    }
    values[idx as usize]
}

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
        let meta: Value =
            serde_json::from_str(&meta_json).map_err(|e| JsValue::from_str(&e.to_string()))?;
        let field_kind = meta["fieldKind"].as_u64().unwrap_or(0) as u8;
        let want_all = meta["all"].as_bool().unwrap_or(true);
        let component = meta["component"].as_str().unwrap_or("mag");
        let kind = make_kind(components, parse_component(component));
        let c = components.max(0) as usize;
        let c64 = c as i64;
        let rows = field_ids.len();
        let lookup_values: Vec<f64> = match kind {
            Kind::Scalar => (0..rows)
                .map(|i| field_values.get(i).copied().unwrap_or(f64::NAN))
                .collect(),
            Kind::Mag => (0..rows)
                .map(|i| {
                    let base = (i as i64).saturating_mul(c64);
                    let mut sum = 0.0f64;
                    for k in 0..c {
                        let v = get_value(field_values, base.saturating_add(k as i64));
                        sum += v * v;
                    }
                    sum.sqrt()
                })
                .collect(),
            Kind::Column { offset } => (0..rows)
                .map(|i| {
                    let idx = (i as i64)
                        .saturating_mul(c64)
                        .saturating_add(offset);
                    get_value(field_values, idx)
                })
                .collect(),
            Kind::ConstZero => vec![0.0; rows],
            Kind::AllNan => vec![f64::NAN; rows],
        };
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
        entity_ids: &[i32],
        connectivity: &[i32],
    ) {
        self.blocks.push(Block {
            kind,
            count,
            stride,
            entity_ids: entity_ids.to_vec(),
            connectivity: connectivity.to_vec(),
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

    #[wasm_bindgen(js_name = elementIds)]
    pub fn element_ids(&self) -> js_sys::Int32Array {
        js_sys::Int32Array::from(self.element_ids.as_slice())
    }

    #[wasm_bindgen(js_name = conditionIds)]
    pub fn condition_ids(&self) -> js_sys::Int32Array {
        js_sys::Int32Array::from(self.condition_ids.as_slice())
    }
}

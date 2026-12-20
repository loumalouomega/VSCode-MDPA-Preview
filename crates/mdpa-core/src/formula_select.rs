//! Formula cell selection (`formulaCells`): boolean predicates over
//! coordinates, nodal fields, vector components and globals for every cell,
//! mirroring `src/parser/formulaSelect.ts` (roadmap item 87 follow-up).

use crate::field_calc::{eval_expr, parse_expr, truthy, Expr};
use crate::fxhash::{FxHashMap, NodeIndex};
use serde_json::Value;
use wasm_bindgen::prelude::*;

struct FieldDef {
    index: NodeIndex,
    values: Vec<f64>,
    components: usize,
}

#[derive(Clone, Copy)]
enum Source {
    Coord(usize),
    Field {
        field_idx: usize,
        component: usize,
        fallback: Option<f64>,
    },
    Global(f64),
    Missing,
}

#[derive(Clone, Copy)]
struct UsedInfo {
    slot: usize,
    source: Source,
}

struct Block {
    kind: u8,
    count: usize,
    stride: usize,
    entity_ids: Vec<i32>,
    connectivity: Vec<i32>,
}

fn source_fallback(source: Source) -> f64 {
    match source {
        Source::Field { fallback, .. } => fallback.unwrap_or(f64::NAN),
        Source::Global(g) => g,
        _ => f64::NAN,
    }
}

#[wasm_bindgen]
pub struct WasmFormulaSelect {
    node_count: usize,
    node_ids: Vec<i32>,
    coords: Vec<f32>,
    node_index: NodeIndex,
    program: Expr,
    var_names: Vec<String>,
    rule: u8, // 0 all, 1 any, 2 centroid
    fields: Vec<FieldDef>,
    field_names: FxHashMap<String, (usize, usize)>,
    globals: FxHashMap<String, f64>,
    blocks: Vec<Block>,
    out_node_ids: Vec<i32>,
    out_element_ids: Vec<i32>,
    out_condition_ids: Vec<i32>,
    out_geometry_ids: Vec<i32>,
    finished: bool,
}

#[wasm_bindgen]
impl WasmFormulaSelect {
    #[wasm_bindgen(constructor)]
    pub fn new(
        meta_json: String,
        node_ids: &[i32],
        coords: &[f32],
    ) -> Result<WasmFormulaSelect, JsValue> {
        let meta: Value =
            serde_json::from_str(&meta_json).map_err(|e| JsValue::from_str(&e.to_string()))?;
        let node_count = meta["nodeCount"].as_u64().unwrap_or(0) as usize;
        let rule = match meta["rule"].as_str().unwrap_or("all") {
            "any" => 1u8,
            "centroid" => 2u8,
            _ => 0u8,
        };
        let mut var_names: Vec<String> = Vec::new();
        let mut var_slots: FxHashMap<String, usize> = FxHashMap::default();
        if let Some(arr) = meta["variablesUsed"].as_array() {
            for v in arr {
                if let Some(s) = v.as_str() {
                    let idx = var_names.len();
                    var_names.push(s.to_string());
                    var_slots.insert(s.to_string(), idx);
                }
            }
        }
        let program = parse_expr(&meta["program"], &var_slots).map_err(|e| JsValue::from_str(&e))?;
        let slice = if node_count <= node_ids.len() {
            &node_ids[..node_count]
        } else {
            node_ids
        };
        Ok(WasmFormulaSelect {
            node_count,
            node_ids: node_ids.to_vec(),
            coords: coords.to_vec(),
            node_index: NodeIndex::new(slice),
            program,
            var_names,
            rule,
            fields: Vec::new(),
            field_names: FxHashMap::default(),
            globals: FxHashMap::default(),
            blocks: Vec::new(),
            out_node_ids: Vec::new(),
            out_element_ids: Vec::new(),
            out_condition_ids: Vec::new(),
            out_geometry_ids: Vec::new(),
            finished: false,
        })
    }

    #[wasm_bindgen(js_name = addField)]
    pub fn add_field(&mut self, variable: &str, components: i32, ids: &[i32], values: &[f64]) {
        let lower = variable.to_lowercase();
        let field_idx = self.fields.len();
        let comps = components.max(0) as usize;
        self.fields.push(FieldDef {
            index: NodeIndex::new(ids),
            values: values.to_vec(),
            components: comps,
        });
        if components == 1 {
            self.field_names.insert(lower, (field_idx, 0));
        } else {
            let axes = ["x", "y", "z"];
            let count = components.min(3).max(0) as usize;
            for c in 0..count {
                self.field_names
                    .insert(format!("{}_{}", lower, axes[c]), (field_idx, c));
            }
        }
    }

    #[wasm_bindgen(js_name = addGlobal)]
    pub fn add_global(&mut self, name: &str, value: f64) {
        self.globals.insert(name.to_lowercase(), value);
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

    fn field_value(&self, field_idx: usize, component: usize, id: Option<i32>) -> Option<f64> {
        let id = id?;
        let def = self.fields.get(field_idx)?;
        let row = def.index.get(id)? as usize;
        let idx = row
            .saturating_mul(def.components)
            .saturating_add(component);
        def.values.get(idx).copied()
    }

    fn fill_node_slots(&self, i: usize, sources: &[Source], slots: &mut [f64]) {
        let x = self
            .coords
            .get(i.saturating_mul(3))
            .copied()
            .unwrap_or(f32::NAN) as f64;
        let y = self
            .coords
            .get(i.saturating_mul(3).saturating_add(1))
            .copied()
            .unwrap_or(f32::NAN) as f64;
        let z = self
            .coords
            .get(i.saturating_mul(3).saturating_add(2))
            .copied()
            .unwrap_or(f32::NAN) as f64;
        let id = self.node_ids.get(i).copied();
        for (slot, source) in sources.iter().enumerate() {
            slots[slot] = match *source {
                Source::Coord(k) => [x, y, z][k],
                Source::Field {
                    field_idx,
                    component,
                    fallback,
                } => match self.field_value(field_idx, component, id) {
                    Some(v) => v,
                    None => fallback.unwrap_or(f64::NAN),
                },
                Source::Global(g) => g,
                Source::Missing => f64::NAN,
            };
        }
    }

    fn holds_at_node(
        &self,
        i: usize,
        sources: &[Source],
        program: &Expr,
        slots: &mut [f64],
        truth: &mut [i8],
    ) -> bool {
        if truth[i] >= 0 {
            return truth[i] == 1;
        }
        self.fill_node_slots(i, sources, slots);
        let ok = truthy(eval_expr(program, slots));
        truth[i] = if ok { 1 } else { 0 };
        ok
    }

    #[wasm_bindgen(js_name = finish)]
    pub fn finish(&mut self) {
        if self.finished {
            return;
        }
        self.finished = true;
        let mut sources: Vec<Source> = vec![Source::Missing; self.var_names.len()];
        for (slot, name) in self.var_names.iter().enumerate() {
            sources[slot] = if name == "x" {
                Source::Coord(0)
            } else if name == "y" {
                Source::Coord(1)
            } else if name == "z" {
                Source::Coord(2)
            } else if let Some(&(field_idx, component)) = self.field_names.get(name) {
                Source::Field {
                    field_idx,
                    component,
                    fallback: self.globals.get(name).copied(),
                }
            } else if let Some(&g) = self.globals.get(name) {
                Source::Global(g)
            } else {
                Source::Missing
            };
        }
        let used_infos: Vec<UsedInfo> = self
            .var_names
            .iter()
            .enumerate()
            .filter(|(_, name)| *name != "x" && *name != "y" && *name != "z")
            .map(|(slot, _)| UsedInfo {
                slot,
                source: sources[slot],
            })
            .collect();
        let mut node_ids_out: Vec<i32> = Vec::new();
        let mut element_ids: Vec<i32> = Vec::new();
        let mut condition_ids: Vec<i32> = Vec::new();
        let mut geometry_ids: Vec<i32> = Vec::new();
        let mut truth = vec![-1i8; self.node_count];
        let mut slots = vec![f64::NAN; self.var_names.len()];
        let this: &Self = &*self;
        if this.rule != 2 {
            for i in 0..this.node_count {
                if this.holds_at_node(i, &sources, &this.program, &mut slots, &mut truth) {
                    if let Some(&id) = this.node_ids.get(i) {
                        node_ids_out.push(id);
                    }
                }
            }
        }
        let mut sums = vec![0.0f64; used_infos.len()];
        let mut counts = vec![0u64; used_infos.len()];
        for block in &this.blocks {
            let conn = &block.connectivity;
            for c in 0..block.count {
                let start = c.saturating_mul(block.stride);
                let end = start.saturating_add(block.stride).min(conn.len());
                let slice: &[i32] = if start < conn.len() && end > start {
                    &conn[start..end]
                } else {
                    &[]
                };
                let hit = if this.rule == 2 {
                    let mut x = 0.0f64;
                    let mut y = 0.0f64;
                    let mut z = 0.0f64;
                    let mut n = 0u64;
                    for v in sums.iter_mut() {
                        *v = 0.0;
                    }
                    for v in counts.iter_mut() {
                        *v = 0;
                    }
                    for &nid in slice {
                        let Some(row) = this.node_index.get(nid) else {
                            continue;
                        };
                        let base = (row as usize).saturating_mul(3);
                        x += this.coords.get(base).copied().unwrap_or(f32::NAN) as f64;
                        y += this
                            .coords
                            .get(base.saturating_add(1))
                            .copied()
                            .unwrap_or(f32::NAN) as f64;
                        z += this
                            .coords
                            .get(base.saturating_add(2))
                            .copied()
                            .unwrap_or(f32::NAN) as f64;
                        n += 1;
                        for (j, used) in used_infos.iter().enumerate() {
                            if let Source::Field {
                                field_idx,
                                component,
                                ..
                            } = used.source
                            {
                                if let Some(v) =
                                    this.field_value(field_idx, component, Some(nid))
                                {
                                    if !v.is_nan() {
                                        sums[j] += v;
                                        counts[j] += 1;
                                    }
                                }
                            }
                        }
                    }
                    if n == 0 {
                        false
                    } else {
                        let nf = n as f64;
                        let nx = x / nf;
                        let ny = y / nf;
                        let nz = z / nf;
                        for (slot, source) in sources.iter().enumerate() {
                            if let Source::Coord(k) = *source {
                                slots[slot] = [nx, ny, nz][k];
                            }
                        }
                        for (j, used) in used_infos.iter().enumerate() {
                            slots[used.slot] = if counts[j] > 0 {
                                sums[j] / counts[j] as f64
                            } else {
                                source_fallback(used.source)
                            };
                        }
                        truthy(eval_expr(&this.program, &slots))
                    }
                } else if slice.is_empty() {
                    false
                } else if this.rule == 0 {
                    let mut ok = true;
                    for &nid in slice {
                        let node_ok = this
                            .node_index
                            .get(nid)
                            .map(|row| {
                                this.holds_at_node(
                                    row as usize,
                                    &sources,
                                    &this.program,
                                    &mut slots,
                                    &mut truth,
                                )
                            })
                            .unwrap_or(false);
                        if !node_ok {
                            ok = false;
                            break;
                        }
                    }
                    ok
                } else {
                    let mut some = false;
                    for &nid in slice {
                        let node_ok = this
                            .node_index
                            .get(nid)
                            .map(|row| {
                                this.holds_at_node(
                                    row as usize,
                                    &sources,
                                    &this.program,
                                    &mut slots,
                                    &mut truth,
                                )
                            })
                            .unwrap_or(false);
                        if node_ok {
                            some = true;
                            break;
                        }
                    }
                    some
                };
                if hit {
                    if let Some(&id) = block.entity_ids.get(c) {
                        match block.kind {
                            0 => element_ids.push(id),
                            1 => condition_ids.push(id),
                            2 => geometry_ids.push(id),
                            _ => {}
                        }
                    }
                }
            }
        }
        self.out_node_ids = node_ids_out;
        self.out_element_ids = element_ids;
        self.out_condition_ids = condition_ids;
        self.out_geometry_ids = geometry_ids;
    }

    #[wasm_bindgen(js_name = nodeIds)]
    pub fn node_ids(&self) -> js_sys::Int32Array {
        js_sys::Int32Array::from(self.out_node_ids.as_slice())
    }

    #[wasm_bindgen(js_name = elementIds)]
    pub fn element_ids(&self) -> js_sys::Int32Array {
        js_sys::Int32Array::from(self.out_element_ids.as_slice())
    }

    #[wasm_bindgen(js_name = conditionIds)]
    pub fn condition_ids(&self) -> js_sys::Int32Array {
        js_sys::Int32Array::from(self.out_condition_ids.as_slice())
    }

    #[wasm_bindgen(js_name = geometryIds)]
    pub fn geometry_ids(&self) -> js_sys::Int32Array {
        js_sys::Int32Array::from(self.out_geometry_ids.as_slice())
    }
}

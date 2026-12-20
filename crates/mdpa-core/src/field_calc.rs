//! Expression field calculator, mirroring `fieldCalcModel` in
//! `src/parser/fieldCalc.ts` (roadmap item 87 follow-up).

use crate::cell_locator::{js_max, js_min};
use crate::fxhash::{FxHashMap, FxHashSet, NodeIndex};
use wasm_bindgen::prelude::*;

#[derive(Clone)]
pub(crate) enum Expr {
    Num(f64),
    Var(usize),
    Unary { not: bool, e: Box<Expr> },
    Binary { op: BinOp, l: Box<Expr>, r: Box<Expr> },
    Call { func: Func, args: Vec<Expr> },
}

#[derive(Clone, Copy)]
pub(crate) enum BinOp {
    Lt,
    Le,
    Gt,
    Ge,
    Eq,
    Ne,
    Add,
    Sub,
    Mul,
    Div,
    Rem,
    Pow,
    And,
    Or,
}

#[derive(Clone, Copy)]
pub(crate) enum Func {
    Min,
    Max,
    Clamp,
    Abs,
    Sqrt,
    Sin,
    Cos,
    Tan,
    Exp,
    Log,
    Pow,
    Floor,
    Ceil,
    Round,
}

pub(crate) fn parse_expr(
    v: &serde_json::Value,
    var_slots: &FxHashMap<String, usize>,
) -> Result<Expr, String> {
    let t = v["t"].as_str().unwrap_or("");
    match t {
        "num" | "const" => Ok(Expr::Num(v["v"].as_f64().unwrap_or(f64::NAN))),
        "var" => {
            let name = v["name"].as_str().unwrap_or("");
            Ok(Expr::Var(*var_slots.get(name).unwrap_or(&usize::MAX)))
        }
        "unary" => {
            let not = v["op"].as_str() == Some("!");
            let e = parse_expr(&v["e"], var_slots)?;
            Ok(Expr::Unary {
                not,
                e: Box::new(e),
            })
        }
        "binary" => {
            let op = match v["op"].as_str().unwrap_or("") {
                "<" => BinOp::Lt,
                "<=" => BinOp::Le,
                ">" => BinOp::Gt,
                ">=" => BinOp::Ge,
                "==" => BinOp::Eq,
                "!=" => BinOp::Ne,
                "+" => BinOp::Add,
                "-" => BinOp::Sub,
                "*" => BinOp::Mul,
                "/" => BinOp::Div,
                "%" => BinOp::Rem,
                "^" => BinOp::Pow,
                "&&" => BinOp::And,
                "||" => BinOp::Or,
                other => return Err(format!("unsupported expression operator \"{}\"", other)),
            };
            let l = parse_expr(&v["l"], var_slots)?;
            let r = parse_expr(&v["r"], var_slots)?;
            Ok(Expr::Binary {
                op,
                l: Box::new(l),
                r: Box::new(r),
            })
        }
        "call" => {
            let name = v["name"].as_str().unwrap_or("");
            let func = match name {
                "min" => Func::Min,
                "max" => Func::Max,
                "clamp" => Func::Clamp,
                "abs" => Func::Abs,
                "sqrt" => Func::Sqrt,
                "sin" => Func::Sin,
                "cos" => Func::Cos,
                "tan" => Func::Tan,
                "exp" => Func::Exp,
                "log" => Func::Log,
                "pow" => Func::Pow,
                "floor" => Func::Floor,
                "ceil" => Func::Ceil,
                "round" => Func::Round,
                other => return Err(format!("unsupported expression function \"{}\"", other)),
            };
            let mut args = Vec::new();
            if let Some(arr) = v["args"].as_array() {
                for a in arr {
                    args.push(parse_expr(a, var_slots)?);
                }
            }
            Ok(Expr::Call { func, args })
        }
        other => Err(format!("unsupported expression node \"{}\"", other)),
    }
}

pub(crate) fn truthy(v: f64) -> bool {
    v != 0.0 && !v.is_nan()
}

fn js_round(x: f64) -> f64 {
    if x.is_nan() || x.is_infinite() || x == 0.0 {
        return x;
    }
    let f = x.floor();
    let r = if x - f >= 0.5 { f + 1.0 } else { f };
    if r == 0.0 && x.is_sign_negative() {
        -0.0
    } else {
        r
    }
}

pub(crate) fn eval_expr(e: &Expr, slots: &[f64]) -> f64 {
    match e {
        Expr::Num(v) => *v,
        Expr::Var(i) => slots.get(*i).copied().unwrap_or(f64::NAN),
        Expr::Unary { not, e } => {
            if *not {
                if truthy(eval_expr(e, slots)) {
                    0.0
                } else {
                    1.0
                }
            } else {
                -eval_expr(e, slots)
            }
        }
        Expr::Binary { op, l, r } => match op {
            BinOp::And => {
                if !truthy(eval_expr(l, slots)) {
                    0.0
                } else if truthy(eval_expr(r, slots)) {
                    1.0
                } else {
                    0.0
                }
            }
            BinOp::Or => {
                if truthy(eval_expr(l, slots)) {
                    1.0
                } else if truthy(eval_expr(r, slots)) {
                    1.0
                } else {
                    0.0
                }
            }
            _ => {
                let lv = eval_expr(l, slots);
                let rv = eval_expr(r, slots);
                match op {
                    BinOp::Lt => {
                        if lv < rv { 1.0 } else { 0.0 }
                    }
                    BinOp::Le => {
                        if lv <= rv { 1.0 } else { 0.0 }
                    }
                    BinOp::Gt => {
                        if lv > rv { 1.0 } else { 0.0 }
                    }
                    BinOp::Ge => {
                        if lv >= rv { 1.0 } else { 0.0 }
                    }
                    BinOp::Eq => {
                        if lv == rv { 1.0 } else { 0.0 }
                    }
                    BinOp::Ne => {
                        if lv != rv { 1.0 } else { 0.0 }
                    }
                    BinOp::Add => lv + rv,
                    BinOp::Sub => lv - rv,
                    BinOp::Mul => lv * rv,
                    BinOp::Div => lv / rv,
                    BinOp::Rem => lv % rv,
                    BinOp::Pow => lv.powf(rv),
                    BinOp::And | BinOp::Or => f64::NAN,
                }
            }
        },
        Expr::Call { func, args } => {
            let arg = |i: usize| -> f64 {
                args.get(i)
                    .map(|a| eval_expr(a, slots))
                    .unwrap_or(f64::NAN)
            };
            match func {
                Func::Min => {
                    let mut acc = f64::INFINITY;
                    for a in args {
                        acc = js_min(acc, eval_expr(a, slots));
                    }
                    acc
                }
                Func::Max => {
                    let mut acc = f64::NEG_INFINITY;
                    for a in args {
                        acc = js_max(acc, eval_expr(a, slots));
                    }
                    acc
                }
                Func::Clamp => {
                    let v = arg(0);
                    let lo = arg(1);
                    let hi = arg(2);
                    js_min(js_max(v, lo), hi)
                }
                Func::Abs => arg(0).abs(),
                Func::Sqrt => arg(0).sqrt(),
                Func::Sin => arg(0).sin(),
                Func::Cos => arg(0).cos(),
                Func::Tan => arg(0).tan(),
                Func::Exp => arg(0).exp(),
                Func::Log => arg(0).ln(),
                Func::Pow => arg(0).powf(arg(1)),
                Func::Floor => arg(0).floor(),
                Func::Ceil => arg(0).ceil(),
                Func::Round => js_round(arg(0)),
            }
        }
    }
}

struct FieldLookup {
    index: NodeIndex,
    values: Vec<f64>,
    components: usize,
}

impl FieldLookup {
    fn get(&self, id: i32, component: usize) -> Option<f64> {
        self.index.get(id).and_then(|row| {
            self.values
                .get(row as usize * self.components + component)
                .copied()
        })
    }
}

struct CellRec {
    entity_id: i32,
    start: usize,
    len: usize,
}

struct SlotSource {
    coord: Option<usize>,
    field: Option<(usize, usize)>,
    fallback: f64,
}

#[wasm_bindgen]
pub struct WasmFieldCalc {
    location: String,
    variables_used: Vec<String>,
    program: Expr,
    fallbacks: Vec<f64>,
    node_ids: Vec<i32>,
    node_index: NodeIndex,
    coords: Vec<f32>,
    needed_keys: FxHashSet<String>,
    fields: Vec<FieldLookup>,
    key_map: FxHashMap<String, (usize, usize)>,
    cells: Vec<CellRec>,
    id_slots: FxHashMap<i32, usize>,
    node_data: Vec<i32>,
    out_ids: Vec<i32>,
    out_values: Vec<f64>,
    finished: bool,
}

#[wasm_bindgen]
impl WasmFieldCalc {
    #[wasm_bindgen(constructor)]
    pub fn new(
        meta_json: String,
        node_ids: &[i32],
        coords: &[f32],
        fallbacks: &[f64],
    ) -> Result<WasmFieldCalc, JsValue> {
        let meta: serde_json::Value =
            serde_json::from_str(&meta_json).map_err(|e| JsValue::from_str(&e.to_string()))?;
        let location = meta["location"].as_str().unwrap_or("Nodal").to_string();
        let mut variables_used: Vec<String> = Vec::new();
        if let Some(arr) = meta["variablesUsed"].as_array() {
            for v in arr {
                if let Some(s) = v.as_str() {
                    variables_used.push(s.to_string());
                }
            }
        }
        let mut var_slots: FxHashMap<String, usize> = FxHashMap::default();
        let mut needed_keys: FxHashSet<String> = FxHashSet::default();
        for (i, name) in variables_used.iter().enumerate() {
            var_slots.insert(name.clone(), i);
            if name != "x" && name != "y" && name != "z" {
                needed_keys.insert(name.clone());
            }
        }
        let program = parse_expr(&meta["program"], &var_slots)
            .map_err(|e| JsValue::from_str(&e))?;
        let fb: Vec<f64> = (0..variables_used.len())
            .map(|i| fallbacks.get(i).copied().unwrap_or(f64::NAN))
            .collect();
        Ok(WasmFieldCalc {
            location,
            variables_used,
            program,
            fallbacks: fb,
            node_ids: node_ids.to_vec(),
            node_index: NodeIndex::new(node_ids),
            coords: coords.to_vec(),
            needed_keys,
            fields: Vec::new(),
            key_map: FxHashMap::default(),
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
        if self.location == "Nodal" {
            return;
        }
        let wanted = if self.location == "Conditional" {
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

    #[wasm_bindgen(js_name = addField)]
    pub fn add_field(
        &mut self,
        variable: &str,
        components: usize,
        ids: &[i32],
        values: &[f64],
    ) {
        let lower = variable.to_lowercase();
        let mut keys: Vec<(String, usize)> = Vec::new();
        if components == 1 {
            keys.push((lower, 0));
        } else {
            let axes = ["x", "y", "z"];
            for c in 0..components.min(3) {
                keys.push((format!("{}_{}", lower, axes[c]), c));
            }
        }
        let matching: Vec<(String, usize)> = keys
            .into_iter()
            .filter(|(k, _)| self.needed_keys.contains(k))
            .collect();
        if matching.is_empty() {
            return;
        }
        let slot = self.fields.len();
        self.fields.push(FieldLookup {
            index: NodeIndex::new(ids),
            values: values.to_vec(),
            components,
        });
        for (key, comp) in matching {
            self.key_map.insert(key, (slot, comp));
        }
    }

    #[wasm_bindgen(js_name = finish)]
    pub fn finish(&mut self) {
        if self.finished {
            return;
        }
        self.finished = true;
        let mut sources: Vec<SlotSource> = Vec::with_capacity(self.variables_used.len());
        for (i, name) in self.variables_used.iter().enumerate() {
            let coord = if name == "x" {
                Some(0)
            } else if name == "y" {
                Some(1)
            } else if name == "z" {
                Some(2)
            } else {
                None
            };
            let field = if coord.is_some() {
                None
            } else {
                self.key_map.get(name).copied()
            };
            sources.push(SlotSource {
                coord,
                field,
                fallback: self.fallbacks.get(i).copied().unwrap_or(f64::NAN),
            });
        }
        let mut slots: Vec<f64> = vec![f64::NAN; sources.len()];
        let mut out_ids: Vec<i32> = Vec::new();
        let mut out_values: Vec<f64> = Vec::new();

        if self.location == "Nodal" {
            let n = self.node_ids.len();
            for i in 0..n {
                let id = self.node_ids[i];
                let x = self.coords.get(i * 3).copied().unwrap_or(f32::NAN) as f64;
                let y = self.coords.get(i * 3 + 1).copied().unwrap_or(f32::NAN) as f64;
                let z = self.coords.get(i * 3 + 2).copied().unwrap_or(f32::NAN) as f64;
                for (s, slot) in sources.iter().enumerate() {
                    if let Some(axis) = slot.coord {
                        slots[s] = [x, y, z][axis];
                    } else {
                        let val = slot
                            .field
                            .and_then(|(fs, comp)| self.fields[fs].get(id, comp));
                        slots[s] = val.unwrap_or(slot.fallback);
                    }
                }
                let v = eval_expr(&self.program, &slots);
                if !v.is_nan() {
                    out_ids.push(id);
                    out_values.push(v);
                }
            }
        } else {
            for cell in &self.cells {
                let nodes = &self.node_data[cell.start..cell.start + cell.len];
                let mut sum = [0.0f64; 3];
                for &nid in nodes {
                    if let Some(idx) = self.node_index.get(nid) {
                        let o = idx as usize * 3;
                        sum[0] += self.coords.get(o).copied().unwrap_or(f32::NAN) as f64;
                        sum[1] += self.coords.get(o + 1).copied().unwrap_or(f32::NAN) as f64;
                        sum[2] += self.coords.get(o + 2).copied().unwrap_or(f32::NAN) as f64;
                    }
                }
                let k = nodes.len().max(1) as f64;
                let x = sum[0] / k;
                let y = sum[1] / k;
                let z = sum[2] / k;
                let id = cell.entity_id;
                for (s, slot) in sources.iter().enumerate() {
                    if let Some(axis) = slot.coord {
                        slots[s] = [x, y, z][axis];
                    } else {
                        let val = slot
                            .field
                            .and_then(|(fs, comp)| self.fields[fs].get(id, comp));
                        slots[s] = val.unwrap_or(slot.fallback);
                    }
                }
                let v = eval_expr(&self.program, &slots);
                if !v.is_nan() {
                    out_ids.push(id);
                    out_values.push(v);
                }
            }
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

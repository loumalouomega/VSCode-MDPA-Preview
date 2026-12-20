//! Exploded-view expansion mirroring `explodeExpand` in
//! `src/parser/render/explodeDisplay.ts` (roadmap item 87 follow-up): per-part
//! translation/separation, shared-node duplication variants, re-mapped
//! connectivity and Nodal field expansion.

use crate::fxhash::{FxHashMap, NodeIndex};
use serde_json::Value;
use wasm_bindgen::prelude::*;

fn js_min(a: f64, b: f64) -> f64 {
    if a.is_nan() || b.is_nan() {
        f64::NAN
    } else if a < b {
        a
    } else {
        b
    }
}

struct BlockInput {
    kind: u8,
    count: usize,
    stride: i32,
    entity_ids: Vec<i32>,
    connectivity: Vec<i32>,
}

struct FieldInput {
    components: usize,
    ids: Vec<i32>,
    values: Vec<f64>,
    fixed: Option<Vec<u8>>,
}

struct FieldOutput {
    ids: Vec<i32>,
    values: Vec<f64>,
    fixed: Option<Vec<u8>>,
}

struct Outputs {
    live_count: u32,
    separation: f64,
    unseparable: Vec<(u32, u32)>,
    node_ids: Vec<i32>,
    coords: Vec<f32>,
    block_conns: Vec<Vec<i32>>,
    fields: Vec<FieldOutput>,
    bounds_min: [f64; 3],
    bounds_max: [f64; 3],
}

fn new_id(
    id: i32,
    p: i32,
    offsets: &[Option<[f64; 3]>],
    node_stride: i64,
) -> i32 {
    if p < 0 || (p as usize) >= offsets.len() || offsets[p as usize].is_none() {
        id
    } else {
        (id as i64 + (p as i64 + 1).saturating_mul(node_stride)) as i32
    }
}

#[wasm_bindgen]
pub struct WasmExplode {
    node_count: usize,
    node_ids: Vec<i32>,
    coords: Vec<f32>,
    node_index: NodeIndex,
    node_stride: i64,
    factor: f64,
    centre: [f64; 3],
    free: [bool; 3],
    part_count: usize,
    part_of: [FxHashMap<i32, u32>; 3],
    blocks: Vec<BlockInput>,
    fields_in: Vec<FieldInput>,
    computed: bool,
    live_count: u32,
    separation: f64,
    unseparable: Vec<(u32, u32)>,
    out_node_ids: Vec<i32>,
    out_coords: Vec<f32>,
    block_conns: Vec<Vec<i32>>,
    fields_out: Vec<FieldOutput>,
    bounds_min: [f64; 3],
    bounds_max: [f64; 3],
}

#[wasm_bindgen]
impl WasmExplode {
    #[wasm_bindgen(constructor)]
    pub fn new(
        meta_json: String,
        node_count: u32,
        node_ids: &[i32],
        coords: &[f32],
    ) -> Result<WasmExplode, JsValue> {
        let meta: Value =
            serde_json::from_str(&meta_json).map_err(|e| JsValue::from_str(&e.to_string()))?;
        let n = node_count as usize;
        let node_ids_vec = node_ids.to_vec();
        let index_n = n.min(node_ids_vec.len());
        let get_f64 = |v: Option<&Value>, d: f64| -> f64 {
            v.and_then(|x| x.as_f64()).unwrap_or(d)
        };
        let centre_arr = meta["centre"].as_array();
        let centre = [
            get_f64(centre_arr.and_then(|a| a.get(0)), 0.0),
            get_f64(centre_arr.and_then(|a| a.get(1)), 0.0),
            get_f64(centre_arr.and_then(|a| a.get(2)), 0.0),
        ];
        let free_arr = meta["free"].as_array();
        let free = [
            free_arr.and_then(|a| a.get(0)).and_then(|v| v.as_bool()).unwrap_or(false),
            free_arr.and_then(|a| a.get(1)).and_then(|v| v.as_bool()).unwrap_or(false),
            free_arr.and_then(|a| a.get(2)).and_then(|v| v.as_bool()).unwrap_or(false),
        ];
        Ok(WasmExplode {
            node_count: n,
            node_index: NodeIndex::new(&node_ids_vec[..index_n]),
            node_ids: node_ids_vec,
            coords: coords.to_vec(),
            node_stride: meta["nodeStride"].as_f64().unwrap_or(0.0) as i64,
            factor: meta["factor"].as_f64().unwrap_or(0.0),
            centre,
            free,
            part_count: meta["partCount"].as_u64().unwrap_or(0) as usize,
            part_of: std::array::from_fn(|_| FxHashMap::default()),
            blocks: Vec::new(),
            fields_in: Vec::new(),
            computed: false,
            live_count: 0,
            separation: 1.0,
            unseparable: Vec::new(),
            out_node_ids: Vec::new(),
            out_coords: Vec::new(),
            block_conns: Vec::new(),
            fields_out: Vec::new(),
            bounds_min: [0.0; 3],
            bounds_max: [0.0; 3],
        })
    }

    #[wasm_bindgen(js_name = setPartIds)]
    pub fn set_part_ids(&mut self, part_index: u32, kind: u32, ids: &[i32]) {
        let ki = kind as usize;
        if ki >= 3 {
            return;
        }
        let map = &mut self.part_of[ki];
        map.reserve(ids.len());
        for &id in ids {
            map.entry(id).or_insert(part_index);
        }
    }

    #[wasm_bindgen(js_name = addBlock)]
    pub fn add_block(
        &mut self,
        kind: u32,
        count: usize,
        stride: i32,
        entity_ids: &[i32],
        connectivity: &[i32],
    ) {
        self.blocks.push(BlockInput {
            kind: kind as u8,
            count,
            stride,
            entity_ids: entity_ids.to_vec(),
            connectivity: connectivity.to_vec(),
        });
    }

    #[wasm_bindgen(js_name = addNodalField)]
    pub fn add_nodal_field(
        &mut self,
        components: u32,
        ids: &[i32],
        values: &[f64],
        has_fixed: bool,
        fixed: &[u8],
    ) {
        self.fields_in.push(FieldInput {
            components: components as usize,
            ids: ids.to_vec(),
            values: values.to_vec(),
            fixed: if has_fixed { Some(fixed.to_vec()) } else { None },
        });
    }

    #[wasm_bindgen(js_name = compute)]
    pub fn compute(&mut self) {
        if self.computed {
            return;
        }
        self.computed = true;
        let out = self.run();
        self.live_count = out.live_count;
        self.separation = out.separation;
        self.unseparable = out.unseparable;
        self.out_node_ids = out.node_ids;
        self.out_coords = out.coords;
        self.block_conns = out.block_conns;
        self.fields_out = out.fields;
        self.bounds_min = out.bounds_min;
        self.bounds_max = out.bounds_max;
    }

    fn run(&self) -> Outputs {
        let pc = self.part_count;
        let empty_bounds = [0.0; 3];
        let mut has_box = vec![false; pc];
        let mut box_min = vec![[f64::INFINITY; 3]; pc];
        let mut box_max = vec![[f64::NEG_INFINITY; 3]; pc];
        // Per-part node coverage and coordinate boxes.
        for b in &self.blocks {
            let Some(map) = self.part_of.get(b.kind as usize) else {
                continue;
            };
            if b.stride <= 0 {
                continue;
            }
            for c in 0..b.count {
                let Some(pi) = b
                    .entity_ids
                    .get(c)
                    .and_then(|id| map.get(id).copied())
                else {
                    continue;
                };
                let pi = pi as usize;
                if pi >= pc {
                    continue;
                }
                let base = (c as i64).saturating_mul(b.stride as i64);
                for k in 0..b.stride as usize {
                    has_box[pi] = true;
                    let idx = base.saturating_add(k as i64);
                    if idx < 0 || (idx as usize) >= b.connectivity.len() {
                        continue;
                    }
                    let nid = b.connectivity[idx as usize];
                    let Some(row) = self.node_index.get(nid) else {
                        continue;
                    };
                    let row = row as usize;
                    for a in 0..3 {
                        let v = self
                            .coords
                            .get(row.saturating_mul(3).saturating_add(a))
                            .copied()
                            .map(|x| x as f64)
                            .unwrap_or(f64::NAN);
                        if v < box_min[pi][a] {
                            box_min[pi][a] = v;
                        }
                        if v > box_max[pi][a] {
                            box_max[pi][a] = v;
                        }
                    }
                }
            }
        }
        let live: Vec<usize> = (0..pc).filter(|&i| has_box[i]).collect();
        if live.is_empty() {
            return Outputs {
                live_count: 0,
                separation: 1.0,
                unseparable: Vec::new(),
                node_ids: Vec::new(),
                coords: Vec::new(),
                block_conns: Vec::new(),
                fields: Vec::new(),
                bounds_min: empty_bounds,
                bounds_max: empty_bounds,
            };
        }
        let dirs: Vec<Option<[f64; 3]>> = (0..pc)
            .map(|pi| {
                if !has_box[pi] {
                    None
                } else {
                    Some([
                        if self.free[0] {
                            (box_min[pi][0] + box_max[pi][0]) / 2.0 - self.centre[0]
                        } else {
                            0.0
                        },
                        if self.free[1] {
                            (box_min[pi][1] + box_max[pi][1]) / 2.0 - self.centre[1]
                        } else {
                            0.0
                        },
                        if self.free[2] {
                            (box_min[pi][2] + box_max[pi][2]) / 2.0 - self.centre[2]
                        } else {
                            0.0
                        },
                    ])
                }
            })
            .collect();
        let mut lambda = 1.0f64;
        let mut unseparable: Vec<(u32, u32)> = Vec::new();
        for x in 0..live.len() {
            for y in (x + 1)..live.len() {
                let p = live[x];
                let q = live[y];
                let bp_min = box_min[p];
                let bp_max = box_max[p];
                let bq_min = box_min[q];
                let bq_max = box_max[q];
                let up = dirs[p].unwrap_or([0.0; 3]);
                let uq = dirs[q].unwrap_or([0.0; 3]);
                let mut need = f64::INFINITY;
                for a in 0..3 {
                    let d = uq[a] - up[a];
                    if d > 0.0 {
                        need = js_min(need, (bp_max[a] - bq_min[a]) / d);
                    } else if d < 0.0 {
                        need = js_min(need, (bq_max[a] - bp_min[a]) / (-d));
                    }
                }
                if !need.is_finite() {
                    unseparable.push((p as u32, q as u32));
                } else if need > lambda {
                    lambda = need;
                }
            }
        }
        lambda = lambda * 1.001 + 1e-12;
        let offsets: Vec<Option<[f64; 3]>> = dirs
            .iter()
            .map(|u| {
                u.map(|v| {
                    [
                        v[0] * lambda * self.factor,
                        v[1] * lambda * self.factor,
                        v[2] * lambda * self.factor,
                    ]
                })
            })
            .collect();

        // Used part masks per model node row.
        let mut used = vec![0u64; self.node_count];
        const UNASSIGNED: u64 = 1u64 << 63;
        for b in &self.blocks {
            let map = self.part_of.get(b.kind as usize);
            if b.stride <= 0 {
                continue;
            }
            for c in 0..b.count {
                let p = b
                    .entity_ids
                    .get(c)
                    .and_then(|id| map.and_then(|m| m.get(id).copied()));
                let bit = match p {
                    Some(pi) if (pi as usize) < pc && pi < 63 => 1u64 << pi,
                    Some(_) => UNASSIGNED,
                    None => UNASSIGNED,
                };
                let base = (c as i64).saturating_mul(b.stride as i64);
                for k in 0..b.stride as usize {
                    let idx = base.saturating_add(k as i64);
                    if idx < 0 || (idx as usize) >= b.connectivity.len() {
                        continue;
                    }
                    if let Some(row) = self.node_index.get(b.connectivity[idx as usize]) {
                        used[row as usize] |= bit;
                    }
                }
            }
        }

        // Emit node variants in original node order with part-sorted variants.
        let n = self.node_count;
        let mut out_ids: Vec<i32> = Vec::with_capacity(n);
        let mut out_coords: Vec<f32> = Vec::with_capacity(n.saturating_mul(3));
        let mut var_offsets: Vec<u32> = Vec::with_capacity(n + 1);
        let mut var_ids: Vec<i32> = Vec::with_capacity(n);
        let mut min = [f64::INFINITY; 3];
        let mut max = [f64::NEG_INFINITY; 3];
        for i in 0..n {
            var_offsets.push(var_ids.len() as u32);
            let id = self.node_ids.get(i).copied().unwrap_or(0);
            let mask = used.get(i).copied().unwrap_or(0);
            let mut parts: Vec<i32> = Vec::new();
            if mask == 0 || (mask & UNASSIGNED) != 0 {
                parts.push(-1);
            }
            for p in 0..pc {
                if p < 63 && (mask & (1u64 << p)) != 0 {
                    parts.push(p as i32);
                }
            }
            let mut list: Vec<i32> = Vec::new();
            for p in parts {
                let nid = new_id(id, p, &offsets, self.node_stride);
                if list.contains(&nid) {
                    continue;
                }
                list.push(nid);
                out_ids.push(nid);
                var_ids.push(nid);
                let o = if p >= 0 {
                    offsets.get(p as usize).and_then(|x| *x)
                } else {
                    None
                };
                for a in 0..3 {
                    let base = self
                        .coords
                        .get(i.saturating_mul(3).saturating_add(a))
                        .copied()
                        .map(|x| x as f64)
                        .unwrap_or(f64::NAN);
                    let v = base + o.map(|arr| arr[a]).unwrap_or(0.0);
                    out_coords.push(v as f32);
                }
            }
        }
        var_offsets.push(var_ids.len() as u32);
        for chunk in out_coords.chunks(3) {
            for a in 0..3 {
                let v = chunk.get(a).copied().map(|x| x as f64).unwrap_or(f64::NAN);
                if v < min[a] {
                    min[a] = v;
                }
                if v > max[a] {
                    max[a] = v;
                }
            }
        }

        // Re-mapped block connectivity.
        let mut block_conns: Vec<Vec<i32>> = Vec::with_capacity(self.blocks.len());
        for b in &self.blocks {
            let mut conn = vec![0i32; b.connectivity.len()];
            let map = self.part_of.get(b.kind as usize);
            if b.stride > 0 {
                for c in 0..b.count {
                    let p = b
                        .entity_ids
                        .get(c)
                        .and_then(|id| map.and_then(|m| m.get(id).copied()))
                        .map(|p| p as i32)
                        .unwrap_or(-1);
                    let base = (c as i64).saturating_mul(b.stride as i64);
                    for k in 0..b.stride as usize {
                        let idx = base.saturating_add(k as i64);
                        if idx < 0 || (idx as usize) >= conn.len() {
                            continue;
                        }
                        conn[idx as usize] = match b.connectivity.get(idx as usize).copied() {
                            Some(orig) => new_id(orig, p, &offsets, self.node_stride),
                            None => 0,
                        };
                    }
                }
            }
            block_conns.push(conn);
        }

        // Nodal field expansion along the variant lists.
        let mut fields: Vec<FieldOutput> = Vec::with_capacity(self.fields_in.len());
        for f in &self.fields_in {
            let w = f.components;
            let mut f_ids: Vec<i32> = Vec::new();
            let mut f_values: Vec<f64> = Vec::new();
            let mut f_fixed: Option<Vec<u8>> = f.fixed.as_ref().map(|_| Vec::new());
            for r in 0..f.ids.len() {
                let id = f.ids[r];
                let mut emit_variant = |v: i32| {
                    f_ids.push(v);
                    for q in 0..w {
                        let idx = r.saturating_mul(w).saturating_add(q);
                        f_values.push(f.values.get(idx).copied().unwrap_or(f64::NAN));
                    }
                    if let Some(fix) = f_fixed.as_mut() {
                        fix.push(f.fixed.as_ref().and_then(|a| a.get(r).copied()).unwrap_or(0));
                    }
                };
                match self.node_index.get(id) {
                    Some(row) => {
                        let start = var_offsets.get(row as usize).copied().unwrap_or(0) as usize;
                        let end = var_offsets.get(row as usize + 1).copied().unwrap_or(0) as usize;
                        for idx in start..end {
                            if let Some(&v) = var_ids.get(idx) {
                                emit_variant(v);
                            }
                        }
                    }
                    None => emit_variant(id),
                }
            }
            fields.push(FieldOutput {
                ids: f_ids,
                values: f_values,
                fixed: f_fixed,
            });
        }

        Outputs {
            live_count: live.len() as u32,
            separation: lambda,
            unseparable,
            node_ids: out_ids,
            coords: out_coords,
            block_conns,
            fields,
            bounds_min: min,
            bounds_max: max,
        }
    }

    #[wasm_bindgen(js_name = liveCount)]
    pub fn live_count(&self) -> f64 {
        self.live_count as f64
    }

    #[wasm_bindgen(js_name = separation)]
    pub fn separation(&self) -> f64 {
        self.separation
    }

    #[wasm_bindgen(js_name = unseparableJson)]
    pub fn unseparable_json(&self) -> String {
        let pairs: Vec<Vec<u32>> = self.unseparable.iter().map(|&(p, q)| vec![p, q]).collect();
        serde_json::to_string(&pairs).unwrap_or_else(|_| "[]".to_string())
    }

    #[wasm_bindgen(js_name = nodeIds)]
    pub fn node_ids(&self) -> js_sys::Int32Array {
        js_sys::Int32Array::from(self.out_node_ids.as_slice())
    }

    #[wasm_bindgen(js_name = coords)]
    pub fn coords(&self) -> js_sys::Float32Array {
        js_sys::Float32Array::from(self.out_coords.as_slice())
    }

    #[wasm_bindgen(js_name = boundsMin)]
    pub fn bounds_min(&self) -> js_sys::Float64Array {
        js_sys::Float64Array::from(self.bounds_min.as_slice())
    }

    #[wasm_bindgen(js_name = boundsMax)]
    pub fn bounds_max(&self) -> js_sys::Float64Array {
        js_sys::Float64Array::from(self.bounds_max.as_slice())
    }

    #[wasm_bindgen(js_name = blockConnectivity)]
    pub fn block_connectivity(&self, index: u32) -> js_sys::Int32Array {
        match self.block_conns.get(index as usize) {
            Some(c) => js_sys::Int32Array::from(c.as_slice()),
            None => js_sys::Int32Array::from(&[][..]),
        }
    }

    #[wasm_bindgen(js_name = fieldIds)]
    pub fn field_ids(&self, index: u32) -> js_sys::Int32Array {
        match self.fields_out.get(index as usize) {
            Some(f) => js_sys::Int32Array::from(f.ids.as_slice()),
            None => js_sys::Int32Array::from(&[][..]),
        }
    }

    #[wasm_bindgen(js_name = fieldValues)]
    pub fn field_values(&self, index: u32) -> js_sys::Float64Array {
        match self.fields_out.get(index as usize) {
            Some(f) => js_sys::Float64Array::from(f.values.as_slice()),
            None => js_sys::Float64Array::from(&[][..]),
        }
    }

    #[wasm_bindgen(js_name = fieldFixed)]
    pub fn field_fixed(&self, index: u32) -> js_sys::Uint8Array {
        match self.fields_out.get(index as usize) {
            Some(f) => match &f.fixed {
                Some(a) => js_sys::Uint8Array::from(a.as_slice()),
                None => js_sys::Uint8Array::from(&[][..]),
            },
            None => js_sys::Uint8Array::from(&[][..]),
        }
    }
}

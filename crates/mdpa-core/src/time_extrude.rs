//! Space-time extrusion probe kernel mirroring `timeExtrudeExpand` in
//! `src/parser/render/timeExtrudeDisplay.ts` (roadmap item 87 follow-up).
//! Builds the bulk typed-array outputs for stacked planar frames; validation,
//! labels, diagnostics and model metadata reconstruction stay in TypeScript.
//!
//! Probe-only: measured 24-39 ms TS vs 27-33 ms raw WASM on 1,000,000
//! node-frame rows (970,299 output cells) because the bulk output copies
//! dominate. It is NOT wired into any host/webview path; it stays solely for
//! `scripts/bench/time-extrude-wasm-bench.mjs` to keep the skip reproducible.

use wasm_bindgen::prelude::*;

struct BlockOut {
    entity_ids: Vec<i32>,
    has_property_ids: bool,
    property_ids: Vec<i32>,
    connectivity: Vec<i32>,
}

struct FieldOut {
    row_count: usize,
    components: usize,
    ids: Vec<i32>,
    values: Vec<f64>,
}

#[wasm_bindgen]
pub struct WasmTimeExtrude {
    frame_count: usize,
    layers: usize,
    node_count: usize,
    node_stride: i64,
    entity_stride: i64,
    times: Vec<f64>,
    scale: f64,
    node_ids: Vec<i32>,
    coords: Vec<f32>,
    time_values: Vec<f64>,
    blocks: Vec<BlockOut>,
    fields: Vec<FieldOut>,
}

#[wasm_bindgen]
impl WasmTimeExtrude {
    #[wasm_bindgen(constructor)]
    pub fn new(
        frame_count: u32,
        node_count: u32,
        node_stride: i32,
        entity_stride: i32,
        times: &[f64],
        scale: f64,
        base_node_ids: &[i32],
    ) -> WasmTimeExtrude {
        let f = frame_count as usize;
        let n = node_count as usize;
        let layers = f.saturating_sub(1);
        let total = f.saturating_mul(n);
        let mut node_ids = vec![0i32; total];
        let mut time_values = vec![0.0f64; total];
        let mut times_vec = vec![0.0f64; f];
        for k in 0..f {
            let t = times.get(k).copied().unwrap_or(f64::NAN);
            times_vec[k] = t;
            let node_off = (k as i64).saturating_mul(node_stride as i64);
            let base = k.saturating_mul(n);
            for i in 0..n {
                let dst = base.saturating_add(i);
                time_values[dst] = t;
                node_ids[dst] = match base_node_ids.get(i) {
                    Some(&id) => (id as i64).saturating_add(node_off) as i32,
                    None => 0,
                };
            }
        }
        WasmTimeExtrude {
            frame_count: f,
            layers,
            node_count: n,
            node_stride: node_stride as i64,
            entity_stride: entity_stride as i64,
            times: times_vec,
            scale,
            node_ids,
            coords: vec![0.0f32; total.saturating_mul(3)],
            time_values,
            blocks: Vec::new(),
            fields: Vec::new(),
        }
    }

    #[wasm_bindgen(js_name = addFrameCoords)]
    pub fn add_frame_coords(&mut self, k: u32, coords: &[f32]) {
        let k = k as usize;
        if k >= self.frame_count {
            return;
        }
        let n = self.node_count;
        let z = (self.times[k] - self.times[0]) * self.scale;
        let zf = z as f32;
        let base = k.saturating_mul(n);
        for i in 0..n {
            let dst = base.saturating_add(i);
            let src = i.saturating_mul(3);
            self.coords[dst * 3] = coords.get(src).copied().unwrap_or(f32::NAN);
            self.coords[dst * 3 + 1] = coords.get(src.saturating_add(1)).copied().unwrap_or(f32::NAN);
            self.coords[dst * 3 + 2] = zf;
        }
    }

    #[wasm_bindgen(js_name = addBlock)]
    #[allow(clippy::too_many_arguments)]
    pub fn add_block(
        &mut self,
        count: usize,
        stride: i32,
        entity_ids: &[i32],
        has_property_ids: bool,
        connectivity: &[i32],
        property_ids: &[i32],
    ) {
        let layers = self.layers;
        let total_count = count.saturating_mul(layers);
        let out_stride = match stride {
            3 => 6usize,
            4 => 8usize,
            _ => 4usize,
        };
        let mut out_entity = vec![0i32; total_count];
        let mut out_props = vec![0i32; if has_property_ids { total_count } else { 0 }];
        let mut out_conn = vec![0i32; total_count.saturating_mul(out_stride)];
        for k in 0..layers {
            let ent_off = (k as i64).saturating_mul(self.entity_stride);
            let n_off0 = (k as i64).saturating_mul(self.node_stride);
            let n_off1 = ((k + 1) as i64).saturating_mul(self.node_stride);
            for i in 0..count {
                let dst_idx = k.saturating_mul(count).saturating_add(i);
                out_entity[dst_idx] = match entity_ids.get(i) {
                    Some(&id) => (id as i64).saturating_add(ent_off) as i32,
                    None => 0,
                };
                if has_property_ids {
                    out_props[dst_idx] = property_ids.get(i).copied().unwrap_or(0);
                }
                let s_base = (i as i64).saturating_mul(stride as i64);
                let d_base = dst_idx.saturating_mul(out_stride);
                let get_src = |k: i64| -> Option<i32> {
                    let idx = s_base.saturating_add(k);
                    if idx >= 0 && (idx as usize) < connectivity.len() {
                        Some(connectivity[idx as usize])
                    } else {
                        None
                    }
                };
                let add_off = |src: Option<i32>, off: i64| -> i32 {
                    match src {
                        Some(v) => (v as i64).saturating_add(off) as i32,
                        None => 0,
                    }
                };
                if stride == 3 {
                    for c in 0..3usize {
                        let src = get_src(c as i64);
                        out_conn[d_base + c] = add_off(src, n_off0);
                        out_conn[d_base + 3 + c] = add_off(src, n_off1);
                    }
                } else if stride == 4 {
                    for c in 0..4usize {
                        let src = get_src(c as i64);
                        out_conn[d_base + c] = add_off(src, n_off0);
                        out_conn[d_base + 4 + c] = add_off(src, n_off1);
                    }
                } else {
                    let a = get_src(0);
                    let b = get_src(1);
                    out_conn[d_base] = add_off(a, n_off0);
                    out_conn[d_base + 1] = add_off(b, n_off0);
                    out_conn[d_base + 2] = add_off(b, n_off1);
                    out_conn[d_base + 3] = add_off(a, n_off1);
                }
            }
        }
        self.blocks.push(BlockOut {
            entity_ids: out_entity,
            has_property_ids,
            property_ids: out_props,
            connectivity: out_conn,
        });
    }

    #[wasm_bindgen(js_name = addField)]
    pub fn add_field(&mut self, row_count: usize, components: usize) -> u32 {
        let len = row_count.saturating_mul(self.frame_count);
        let vlen = len.saturating_mul(components);
        self.fields.push(FieldOut {
            row_count,
            components,
            ids: vec![0i32; len],
            values: vec![0.0f64; vlen],
        });
        (self.fields.len() - 1) as u32
    }

    #[wasm_bindgen(js_name = addFieldFrame)]
    pub fn add_field_frame(&mut self, field_index: u32, k: u32, ids: &[i32], values: &[f64]) {
        let Some(field) = self.fields.get_mut(field_index as usize) else {
            return;
        };
        let k = k as usize;
        if k >= self.frame_count {
            return;
        }
        let node_off = (k as i64).saturating_mul(self.node_stride);
        let row_count = field.row_count;
        let id_off = k.saturating_mul(row_count);
        for i in 0..row_count {
            field.ids[id_off.saturating_add(i)] = match ids.get(i) {
                Some(&id) => (id as i64).saturating_add(node_off) as i32,
                None => 0,
            };
        }
        let comps = field.components;
        let val_off = id_off.saturating_mul(comps);
        let slice_len = row_count.saturating_mul(comps);
        let copy_len = slice_len.min(values.len());
        let dst_end = val_off.saturating_add(copy_len).min(field.values.len());
        if val_off < dst_end {
            field.values[val_off..dst_end].copy_from_slice(&values[..dst_end - val_off]);
        }
    }

    #[wasm_bindgen(js_name = nodeIds)]
    pub fn node_ids(&self) -> js_sys::Int32Array {
        js_sys::Int32Array::from(self.node_ids.as_slice())
    }

    #[wasm_bindgen(js_name = coords)]
    pub fn coords(&self) -> js_sys::Float32Array {
        js_sys::Float32Array::from(self.coords.as_slice())
    }

    #[wasm_bindgen(js_name = timeValues)]
    pub fn time_values(&self) -> js_sys::Float64Array {
        js_sys::Float64Array::from(self.time_values.as_slice())
    }

    #[wasm_bindgen(js_name = blockEntityIds)]
    pub fn block_entity_ids(&self, index: u32) -> js_sys::Int32Array {
        match self.blocks.get(index as usize) {
            Some(b) => js_sys::Int32Array::from(b.entity_ids.as_slice()),
            None => js_sys::Int32Array::from(&[][..]),
        }
    }

    #[wasm_bindgen(js_name = blockPropertyIds)]
    pub fn block_property_ids(&self, index: u32) -> js_sys::Int32Array {
        match self.blocks.get(index as usize) {
            Some(b) if b.has_property_ids => {
                js_sys::Int32Array::from(b.property_ids.as_slice())
            }
            _ => js_sys::Int32Array::from(&[][..]),
        }
    }

    #[wasm_bindgen(js_name = blockConnectivity)]
    pub fn block_connectivity(&self, index: u32) -> js_sys::Int32Array {
        match self.blocks.get(index as usize) {
            Some(b) => js_sys::Int32Array::from(b.connectivity.as_slice()),
            None => js_sys::Int32Array::from(&[][..]),
        }
    }

    #[wasm_bindgen(js_name = fieldIds)]
    pub fn field_ids(&self, index: u32) -> js_sys::Int32Array {
        match self.fields.get(index as usize) {
            Some(f) => js_sys::Int32Array::from(f.ids.as_slice()),
            None => js_sys::Int32Array::from(&[][..]),
        }
    }

    #[wasm_bindgen(js_name = fieldValues)]
    pub fn field_values(&self, index: u32) -> js_sys::Float64Array {
        match self.fields.get(index as usize) {
            Some(f) => js_sys::Float64Array::from(f.values.as_slice()),
            None => js_sys::Float64Array::from(&[][..]),
        }
    }
}

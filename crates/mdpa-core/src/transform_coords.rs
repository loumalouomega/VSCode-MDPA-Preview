//! Coordinate transforms (scale/translate/rotate) mirrored from
//! `src/parser/transformCoords.ts` (roadmap item 87 follow-up). Maps every node
//! coordinate or only the nodes in an optional selected-id set, rewrites the
//! Float32Array, and recomputes bounds from the untruncated f64 point values
//! exactly like the TypeScript oracle.

use crate::fxhash::FxHashSet;
use serde_json::Value;
use wasm_bindgen::prelude::*;

enum SelectionSet {
    Bits { min: i64, bits: Vec<u8> },
    Hash(FxHashSet<i32>),
}

impl SelectionSet {
    fn new(ids: &[i32]) -> Self {
        if ids.is_empty() {
            return SelectionSet::Hash(FxHashSet::default());
        }
        let mut min = i32::MAX;
        let mut max = i32::MIN;
        for &id in ids {
            if id < min {
                min = id;
            }
            if id > max {
                max = id;
            }
        }
        let span = (max as i64 - min as i64 + 1) as u64;
        if span > 0
            && span <= 16_000_000
            && span <= (ids.len() as u64).saturating_mul(64).saturating_add(1024)
        {
            let mut bits = vec![0u8; span as usize];
            for &id in ids {
                let rel = id as i64 - min as i64;
                if rel >= 0 && (rel as usize) < bits.len() {
                    bits[rel as usize] = 1;
                }
            }
            SelectionSet::Bits {
                min: min as i64,
                bits,
            }
        } else {
            let mut set = FxHashSet::with_capacity_and_hasher(
                ids.len().min(1 << 20),
                Default::default(),
            );
            for &id in ids {
                set.insert(id);
            }
            SelectionSet::Hash(set)
        }
    }

    #[inline]
    fn contains(&self, id: i32) -> bool {
        match self {
            SelectionSet::Bits { min, bits } => {
                let rel = id as i64 - *min;
                rel >= 0 && (rel as usize) < bits.len() && bits[rel as usize] != 0
            }
            SelectionSet::Hash(set) => set.contains(&id),
        }
    }
}

#[wasm_bindgen]
pub struct WasmTransformCoords {
    out_coords: Vec<f32>,
    out_min: [f64; 3],
    out_max: [f64; 3],
}

#[wasm_bindgen]
impl WasmTransformCoords {
    #[wasm_bindgen(constructor)]
    pub fn new(
        meta_json: String,
        node_ids: &[i32],
        coords: &[f32],
        selected_ids: &[i32],
        params_slice: &[f64],
    ) -> Result<WasmTransformCoords, JsValue> {
        let meta: Value =
            serde_json::from_str(&meta_json).map_err(|e| JsValue::from_str(&e.to_string()))?;
        let node_count = meta["nodeCount"]
            .as_u64()
            .unwrap_or(node_ids.len() as u64) as usize;
        let kind = meta["kind"].as_u64().unwrap_or(0) as u8;
        let axis = meta["axis"].as_u64().unwrap_or(0) as u8;
        let has_selection = meta["hasSelection"].as_bool().unwrap_or(false);
        let mut params = [0.0f64; 5];
        for (i, &v) in params_slice.iter().take(5).enumerate() {
            params[i] = v;
        }
        let n = node_count;
        let mut out = vec![0.0f32; n.saturating_mul(3)];
        let selected = if has_selection {
            Some(SelectionSet::new(selected_ids))
        } else {
            None
        };
        let mut min = [f64::INFINITY; 3];
        let mut max = [f64::NEG_INFINITY; 3];
        let [p0, p1, p2, p3, p4] = params;
        for i in 0..n {
            let x0 = coords
                .get(i * 3)
                .copied()
                .map(|v| v as f64)
                .unwrap_or(f64::NAN);
            let y0 = coords
                .get(i * 3 + 1)
                .copied()
                .map(|v| v as f64)
                .unwrap_or(f64::NAN);
            let z0 = coords
                .get(i * 3 + 2)
                .copied()
                .map(|v| v as f64)
                .unwrap_or(f64::NAN);
            let apply = match &selected {
                None => true,
                Some(sel) => node_ids
                    .get(i)
                    .map(|&id| sel.contains(id))
                    .unwrap_or(false),
            };
            let (px, py, pz) = if !apply {
                (x0, y0, z0)
            } else {
                match kind {
                    0 => (x0 * p0, y0 * p1, z0 * p2),
                    1 => (x0 + p0, y0 + p1, z0 + p2),
                    2 => {
                        // params = [c, s, cx, cy, cz]
                        let c = p0;
                        let s = p1;
                        let cx = p2;
                        let cy = p3;
                        let cz = p4;
                        let dx = x0 - cx;
                        let dy = y0 - cy;
                        let dz = z0 - cz;
                        match axis {
                            0 => (x0, (cy + dy * c) - dz * s, (cz + dy * s) + dz * c),
                            1 => ((cx + dx * c) + dz * s, y0, (cz - dx * s) + dz * c),
                            _ => ((cx + dx * c) - dy * s, (cy + dx * s) + dy * c, z0),
                        }
                    }
                    _ => (x0, y0, z0),
                }
            };
            out[i * 3] = px as f32;
            out[i * 3 + 1] = py as f32;
            out[i * 3 + 2] = pz as f32;
            if px < min[0] {
                min[0] = px;
            }
            if py < min[1] {
                min[1] = py;
            }
            if pz < min[2] {
                min[2] = pz;
            }
            if px > max[0] {
                max[0] = px;
            }
            if py > max[1] {
                max[1] = py;
            }
            if pz > max[2] {
                max[2] = pz;
            }
        }
        if n == 0 {
            min = [0.0; 3];
            max = [0.0; 3];
        }
        Ok(WasmTransformCoords {
            out_coords: out,
            out_min: min,
            out_max: max,
        })
    }

    #[wasm_bindgen(js_name = finish)]
    pub fn finish(&mut self) {}

    #[wasm_bindgen(js_name = coords)]
    pub fn coords(&self) -> js_sys::Float32Array {
        js_sys::Float32Array::from(self.out_coords.as_slice())
    }

    #[wasm_bindgen(js_name = boundsMin)]
    pub fn bounds_min(&self) -> js_sys::Float64Array {
        js_sys::Float64Array::from(self.out_min.as_slice())
    }

    #[wasm_bindgen(js_name = boundsMax)]
    pub fn bounds_max(&self) -> js_sys::Float64Array {
        js_sys::Float64Array::from(self.out_max.as_slice())
    }
}

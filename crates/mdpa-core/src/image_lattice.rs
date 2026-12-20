//! Dense regular-lattice detection mirroring `detectLattice` in
//! `src/parser/render/imageLattice.ts` (roadmap item 87 follow-up). Sorts each
//! coordinate axis, validates uniform spacing and slot coverage, then maps
//! Nodal scalar fields into x-fastest vtkImageData order.

use crate::fxhash::FxHashMap;
use wasm_bindgen::prelude::*;

struct Axis {
    origin: f64,
    step: f64,
    n: usize,
}

fn js_round(x: f64) -> f64 {
    if !x.is_finite() || x == 0.0 {
        return x;
    }
    (x + 0.5).floor()
}

fn axis_of(coords: &[f32], offset: usize, count: usize) -> Option<Axis> {
    let mut v = Vec::with_capacity(count);
    for i in 0..count {
        let idx = i.checked_mul(3)?.checked_add(offset)?;
        let raw = coords.get(idx).copied().unwrap_or(f32::NAN);
        if !raw.is_finite() {
            return None;
        }
        v.push(raw as f64);
    }
    v.sort_by(|a, b| a.partial_cmp(b).unwrap_or(std::cmp::Ordering::Equal));
    if v.is_empty() {
        return None;
    }
    let extent = v[count - 1] - v[0];
    if !(extent > 0.0) {
        return None;
    }
    let tol = extent * 1e-5;
    let mut distinct: Vec<f64> = Vec::new();
    distinct.push(v[0]);
    for i in 1..count {
        let last = *distinct.last().unwrap();
        if v[i] - last > tol {
            distinct.push(v[i]);
        }
    }
    let n = distinct.len();
    if n < 2 {
        return None;
    }
    let step = (distinct[n - 1] - distinct[0]) / (n as f64 - 1.0);
    for i in 1..n {
        if (distinct[i] - distinct[i - 1] - step).abs() > step * 1e-3 {
            return None;
        }
    }
    Some(Axis {
        origin: distinct[0],
        step,
        n,
    })
}

struct ScalarOut {
    values: Vec<f32>,
    lo: f64,
    hi: f64,
}

#[wasm_bindgen]
pub struct WasmDetectLattice {
    ok: bool,
    dims: [u32; 3],
    origin: [f64; 3],
    spacing: [f64; 3],
    slot_of: Vec<u32>,
    sequential: bool,
    id_to_index: Option<FxHashMap<i32, u32>>,
    scalars: Vec<ScalarOut>,
}

#[wasm_bindgen]
impl WasmDetectLattice {
    #[wasm_bindgen(constructor)]
    pub fn new(
        node_count: u32,
        cells: f64,
        coords: &[f32],
        node_ids: &[i32],
    ) -> WasmDetectLattice {
        let count = node_count as usize;
        let empty = WasmDetectLattice {
            ok: false,
            dims: [0, 0, 0],
            origin: [0.0, 0.0, 0.0],
            spacing: [0.0, 0.0, 0.0],
            slot_of: Vec::new(),
            sequential: false,
            id_to_index: None,
            scalars: Vec::new(),
        };
        let Some(ax) = axis_of(coords, 0, count) else {
            return empty;
        };
        let Some(ay) = axis_of(coords, 1, count) else {
            return empty;
        };
        let Some(az) = axis_of(coords, 2, count) else {
            return empty;
        };
        let (nx, ny, nz) = (ax.n, ay.n, az.n);
        let product = (nx as u64)
            .saturating_mul(ny as u64)
            .saturating_mul(nz as u64);
        if product != count as u64 {
            return empty;
        }
        let expected_cells = ((nx - 1) as u64)
            .saturating_mul((ny - 1) as u64)
            .saturating_mul((nz - 1) as u64);
        if cells != expected_cells as f64 {
            return empty;
        }
        let mut slot_of = vec![0u32; count];
        let mut seen = vec![0u8; count];
        for i in 0..count {
            let ix_f = js_round(((coords[i * 3] as f64) - ax.origin) / ax.step);
            let iy_f = js_round(((coords[i * 3 + 1] as f64) - ay.origin) / ay.step);
            let iz_f = js_round(((coords[i * 3 + 2] as f64) - az.origin) / az.step);
            if ix_f < 0.0 || ix_f >= nx as f64 || iy_f < 0.0 || iy_f >= ny as f64 || iz_f < 0.0
                || iz_f >= nz as f64
            {
                return empty;
            }
            let ix = ix_f as i64;
            let iy = iy_f as i64;
            let iz = iz_f as i64;
            let slot = ix + (nx as i64) * (iy + (ny as i64) * iz);
            if slot < 0 || slot as usize >= count || seen[slot as usize] != 0 {
                return empty;
            }
            seen[slot as usize] = 1;
            slot_of[i] = slot as u32;
        }
        let sequential = node_ids.len() == count
            && node_ids
                .iter()
                .enumerate()
                .all(|(i, &id)| id as i64 == i as i64 + 1);
        let id_to_index = if sequential {
            None
        } else {
            let mut map: FxHashMap<i32, u32> = FxHashMap::default();
            map.reserve(node_ids.len().min(count));
            let n = node_ids.len().min(count);
            for i in 0..n {
                map.insert(node_ids[i], i as u32);
            }
            Some(map)
        };
        WasmDetectLattice {
            ok: true,
            dims: [nx as u32, ny as u32, nz as u32],
            origin: [ax.origin, ay.origin, az.origin],
            spacing: [ax.step, ay.step, az.step],
            slot_of,
            sequential,
            id_to_index,
            scalars: Vec::new(),
        }
    }

    #[wasm_bindgen(js_name = ok)]
    pub fn ok(&self) -> bool {
        self.ok
    }

    #[wasm_bindgen(js_name = dims)]
    pub fn dims(&self) -> js_sys::Uint32Array {
        js_sys::Uint32Array::from(self.dims.as_slice())
    }

    #[wasm_bindgen(js_name = origin)]
    pub fn origin(&self) -> js_sys::Float64Array {
        js_sys::Float64Array::from(self.origin.as_slice())
    }

    #[wasm_bindgen(js_name = spacing)]
    pub fn spacing(&self) -> js_sys::Float64Array {
        js_sys::Float64Array::from(self.spacing.as_slice())
    }

    #[wasm_bindgen(js_name = addField)]
    pub fn add_field(&mut self, ids: &[i32], values: &[f64]) -> bool {
        if !self.ok {
            return false;
        }
        let count = self.slot_of.len();
        let mut out = vec![0.0f32; count];
        let mut lo = f64::INFINITY;
        let mut hi = f64::NEG_INFINITY;
        for r in 0..count {
            let idx_opt: Option<i64> = if self.sequential {
                match ids.get(r) {
                    Some(&id) => Some(id as i64 - 1),
                    None => None,
                }
            } else {
                match ids.get(r).and_then(|id| {
                    self.id_to_index
                        .as_ref()
                        .and_then(|map| map.get(id).copied())
                }) {
                    Some(row) => Some(row as i64),
                    None => None,
                }
            };
            let Some(idx) = idx_opt else {
                return false;
            };
            if idx < 0 || idx >= count as i64 {
                return false;
            }
            let Some(&slot) = self.slot_of.get(idx as usize) else {
                return false;
            };
            let v = values.get(r).copied().unwrap_or(f64::NAN);
            out[slot as usize] = v as f32;
            if v.is_finite() {
                if v < lo {
                    lo = v;
                }
                if v > hi {
                    hi = v;
                }
            }
        }
        if lo <= hi {
            self.scalars.push(ScalarOut {
                values: out,
                lo,
                hi,
            });
            true
        } else {
            false
        }
    }

    #[wasm_bindgen(js_name = scalarValues)]
    pub fn scalar_values(&self, index: u32) -> js_sys::Float32Array {
        match self.scalars.get(index as usize) {
            Some(s) => js_sys::Float32Array::from(s.values.as_slice()),
            None => js_sys::Float32Array::from(&[][..]),
        }
    }

    #[wasm_bindgen(js_name = scalarRange)]
    pub fn scalar_range(&self, index: u32) -> js_sys::Float64Array {
        match self.scalars.get(index as usize) {
            Some(s) => js_sys::Float64Array::from([s.lo, s.hi].as_slice()),
            None => js_sys::Float64Array::from(&[][..]),
        }
    }
}

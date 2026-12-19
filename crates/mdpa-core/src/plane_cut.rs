//! Plane cross-section extraction for unstructured volume meshes, mirroring
//! `computePlaneCut` in `src/parser/planeCut.ts`.

use wasm_bindgen::prelude::*;
use crate::fxhash::{FxHashMap, NodeIndex};

type V3 = [f64; 3];
type Edge = (u8, u8);

const TET_EDGES: [Edge; 6] = [(0, 1), (0, 2), (0, 3), (1, 2), (1, 3), (2, 3)];
const PYRAMID_EDGES: [Edge; 8] = [
    (0, 1), (1, 2), (2, 3), (3, 0),
    (0, 4), (1, 4), (2, 4), (3, 4),
];
const WEDGE_EDGES: [Edge; 9] = [
    (0, 1), (1, 2), (2, 0),
    (3, 4), (4, 5), (5, 3),
    (0, 3), (1, 4), (2, 5),
];
const HEX_EDGES: [Edge; 12] = [
    (0, 1), (1, 2), (2, 3), (3, 0),
    (4, 5), (5, 6), (6, 7), (7, 4),
    (0, 4), (1, 5), (2, 6), (3, 7),
];

fn cell_edges(cell_type: i32) -> Option<(usize, &'static [Edge])> {
    match cell_type {
        10 | 24 => Some((4, &TET_EDGES)),
        14 | 27 => Some((5, &PYRAMID_EDGES)),
        13 | 26 => Some((6, &WEDGE_EDGES)),
        12 | 25 | 29 => Some((8, &HEX_EDGES)),
        _ => None,
    }
}

fn plane_basis(nrm: V3) -> (V3, V3) {
    let seed: V3 = if nrm[0].abs() <= nrm[1].abs() && nrm[0].abs() <= nrm[2].abs() {
        [1.0, 0.0, 0.0]
    } else if nrm[1].abs() <= nrm[2].abs() {
        [0.0, 1.0, 0.0]
    } else {
        [0.0, 0.0, 1.0]
    };
    let dot = seed[0] * nrm[0] + seed[1] * nrm[1] + seed[2] * nrm[2];
    let mut u: V3 = [
        seed[0] - dot * nrm[0],
        seed[1] - dot * nrm[1],
        seed[2] - dot * nrm[2],
    ];
    let u_len = (u[0] * u[0] + u[1] * u[1] + u[2] * u[2]).sqrt();
    u[0] /= u_len;
    u[1] /= u_len;
    u[2] /= u_len;
    let v: V3 = [
        nrm[1] * u[2] - nrm[2] * u[1],
        nrm[2] * u[0] - nrm[0] * u[2],
        nrm[0] * u[1] - nrm[1] * u[0],
    ];
    (u, v)
}

fn parse_v3(v: &serde_json::Value, default: V3) -> V3 {
    let Some(a) = v.as_array() else { return default; };
    let get = |i: usize| a.get(i).and_then(|x| x.as_f64()).unwrap_or(default[i]);
    [get(0), get(1), get(2)]
}

pub(crate) struct CutState {
    node_index: NodeIndex,
    coords: Vec<f32>,
    dist: Vec<f64>,
    pub(crate) points: Vec<f64>,
    pub(crate) polys: Vec<u32>,
    pub(crate) cell_ids: Vec<i32>,
    pub(crate) edge_node_a: Vec<i32>,
    pub(crate) edge_node_b: Vec<i32>,
    pub(crate) edge_t: Vec<f64>,
    edge_point: FxHashMap<u64, u32>,
    u_axis: V3,
    v_axis: V3,
}

impl CutState {
    fn new(meta_json: &str, node_ids: &[i32], coords: &[f32]) -> Result<Self, JsValue> {
        let meta: serde_json::Value =
            serde_json::from_str(meta_json).map_err(|e| JsValue::from_str(&e.to_string()))?;
        let origin = parse_v3(&meta["origin"], [0.0, 0.0, 0.0]);
        let normal = parse_v3(&meta["normal"], [1.0, 0.0, 0.0]);
        let bmin = parse_v3(&meta["boundsMin"], [0.0, 0.0, 0.0]);
        let bmax = parse_v3(&meta["boundsMax"], [0.0, 0.0, 0.0]);
        Ok(Self::new_with(node_ids, coords, origin, normal, bmin, bmax))
    }

    pub(crate) fn new_with(
        node_ids: &[i32],
        coords: &[f32],
        origin: V3,
        normal: V3,
        bmin: V3,
        bmax: V3,
    ) -> Self {
        let dx = bmax[0] - bmin[0];
        let dy = bmax[1] - bmin[1];
        let dz = bmax[2] - bmin[2];
        let diag = (dx * dx + dy * dy + dz * dz).sqrt();
        let eps = 1e-9 * (if diag == 0.0 || diag.is_nan() { 1.0 } else { diag });
        let node_count = node_ids.len();
        let mut dist = vec![0.0f64; node_count];
        for i in 0..node_count {
            let o = i * 3;
            let x = coords.get(o).copied().unwrap_or(f64::NAN as f32) as f64;
            let y = coords.get(o + 1).copied().unwrap_or(f64::NAN as f32) as f64;
            let z = coords.get(o + 2).copied().unwrap_or(f64::NAN as f32) as f64;
            let mut d = normal[0] * (x - origin[0])
                + normal[1] * (y - origin[1])
                + normal[2] * (z - origin[2]);
            if d.abs() < eps { d = eps; }
            dist[i] = d;
        }
        let (u_axis, v_axis) = plane_basis(normal);
        CutState {
            node_index: NodeIndex::new(node_ids),
            coords: coords.to_vec(),
            dist,
            points: Vec::new(),
            polys: Vec::new(),
            cell_ids: Vec::new(),
            edge_node_a: Vec::new(),
            edge_node_b: Vec::new(),
            edge_t: Vec::new(),
            edge_point: FxHashMap::default(),
            u_axis,
            v_axis,
        }
    }

    fn crossing(&mut self, n_a: i32, n_b: i32) -> u32 {
        let (lo, hi) = if n_a < n_b { (n_a, n_b) } else { (n_b, n_a) };
        let key = ((lo as u32 as u64) << 32) | (hi as u32 as u64);
        if let Some(&idx) = self.edge_point.get(&key) {
            return idx;
        }
        let Some(i_lo) = self.node_index.get(lo) else { return 0; };
        let Some(i_hi) = self.node_index.get(hi) else { return 0; };
        let i_lo = i_lo as usize;
        let i_hi = i_hi as usize;
        let d_lo = self.dist[i_lo];
        let t = d_lo / (d_lo - self.dist[i_hi]);
        let o_lo = i_lo * 3;
        let o_hi = i_hi * 3;
        let x_lo = self.coords.get(o_lo).copied().unwrap_or(f64::NAN as f32) as f64;
        let y_lo = self.coords.get(o_lo + 1).copied().unwrap_or(f64::NAN as f32) as f64;
        let z_lo = self.coords.get(o_lo + 2).copied().unwrap_or(f64::NAN as f32) as f64;
        let x_hi = self.coords.get(o_hi).copied().unwrap_or(f64::NAN as f32) as f64;
        let y_hi = self.coords.get(o_hi + 1).copied().unwrap_or(f64::NAN as f32) as f64;
        let z_hi = self.coords.get(o_hi + 2).copied().unwrap_or(f64::NAN as f32) as f64;
        let idx = (self.points.len() / 3) as u32;
        self.points.push(x_lo + t * (x_hi - x_lo));
        self.points.push(y_lo + t * (y_hi - y_lo));
        self.points.push(z_lo + t * (z_hi - z_lo));
        self.edge_node_a.push(lo);
        self.edge_node_b.push(hi);
        self.edge_t.push(t);
        self.edge_point.insert(key, idx);
        idx
    }

    pub(crate) fn add_block(
        &mut self,
        vtk_type: i32,
        count: usize,
        stride: usize,
        entity_ids: &[i32],
        connectivity: &[i32],
    ) {
        let Some((corners, edges)) = cell_edges(vtk_type) else { return; };
        for i in 0..count {
            let base = i * stride;
            let mut corner = [0i32; 8];
            let mut side = [false; 8];
            let mut ok = true;
            for k in 0..corners {
                let Some(&nid) = connectivity.get(base + k) else { ok = false; break; };
                let Some(idx) = self.node_index.get(nid) else { ok = false; break; };
                corner[k] = nid;
                side[k] = self.dist[idx as usize] > 0.0;
            }
            if !ok { continue; }
            let mut cut: Vec<u32> = Vec::new();
            for &(ea, eb) in edges {
                let ea = ea as usize;
                let eb = eb as usize;
                if side[ea] != side[eb] {
                    cut.push(self.crossing(corner[ea], corner[eb]));
                }
            }
            if cut.len() < 3 { continue; }
            let mut cx = 0.0f64;
            let mut cy = 0.0f64;
            let mut uv: Vec<(f64, f64)> = Vec::with_capacity(cut.len());
            for &p in &cut {
                let o = p as usize * 3;
                let u = self.u_axis[0] * self.points[o]
                    + self.u_axis[1] * self.points[o + 1]
                    + self.u_axis[2] * self.points[o + 2];
                let v = self.v_axis[0] * self.points[o]
                    + self.v_axis[1] * self.points[o + 1]
                    + self.v_axis[2] * self.points[o + 2];
                cx += u;
                cy += v;
                uv.push((u, v));
            }
            cx /= cut.len() as f64;
            cy /= cut.len() as f64;
            let mut order: Vec<usize> = (0..cut.len()).collect();
            order.sort_by(|&a, &b| {
                let da = (uv[a].1 - cy).atan2(uv[a].0 - cx);
                let db = (uv[b].1 - cy).atan2(uv[b].0 - cx);
                let diff = da - db;
                if diff < 0.0 {
                    std::cmp::Ordering::Less
                } else if diff > 0.0 {
                    std::cmp::Ordering::Greater
                } else {
                    std::cmp::Ordering::Equal
                }
            });
            self.polys.push(cut.len() as u32);
            for &k in &order {
                self.polys.push(cut[k]);
            }
            self.cell_ids.push(entity_ids.get(i).copied().unwrap_or(0));
        }
    }
}

#[wasm_bindgen]
pub struct WasmPlaneCut {
    state: CutState,
    points_f32: Vec<f32>,
    edge_t_f32: Vec<f32>,
    finished: bool,
}

impl WasmPlaneCut {
    fn ensure_finished(&mut self) {
        if self.finished { return; }
        self.finished = true;
        self.points_f32 = self.state.points.iter().map(|&v| v as f32).collect();
        self.edge_t_f32 = self.state.edge_t.iter().map(|&v| v as f32).collect();
    }
}

#[wasm_bindgen]
impl WasmPlaneCut {
    #[wasm_bindgen(constructor)]
    pub fn new(meta_json: String, node_ids: &[i32], coords: &[f32]) -> Result<WasmPlaneCut, JsValue> {
        let state = CutState::new(&meta_json, node_ids, coords)?;
        Ok(WasmPlaneCut { state, points_f32: Vec::new(), edge_t_f32: Vec::new(), finished: false })
    }

    #[wasm_bindgen(js_name = addBlock)]
    pub fn add_block(
        &mut self,
        vtk_type: i32,
        count: usize,
        stride: usize,
        entity_ids: &[i32],
        connectivity: &[i32],
    ) {
        self.state.add_block(vtk_type, count, stride, entity_ids, connectivity);
    }

    #[wasm_bindgen(js_name = finish)]
    pub fn finish(&mut self) {
        self.ensure_finished();
    }

    #[wasm_bindgen(js_name = points)]
    pub fn points(&mut self) -> js_sys::Float32Array {
        self.ensure_finished();
        js_sys::Float32Array::from(self.points_f32.as_slice())
    }

    #[wasm_bindgen(js_name = polys)]
    pub fn polys(&mut self) -> js_sys::Uint32Array {
        self.ensure_finished();
        js_sys::Uint32Array::from(self.state.polys.as_slice())
    }

    #[wasm_bindgen(js_name = polyCount)]
    pub fn poly_count(&self) -> u32 {
        self.state.cell_ids.len() as u32
    }

    #[wasm_bindgen(js_name = cellIds)]
    pub fn cell_ids(&self) -> js_sys::Int32Array {
        js_sys::Int32Array::from(self.state.cell_ids.as_slice())
    }

    #[wasm_bindgen(js_name = edgeNodeA)]
    pub fn edge_node_a(&self) -> js_sys::Int32Array {
        js_sys::Int32Array::from(self.state.edge_node_a.as_slice())
    }

    #[wasm_bindgen(js_name = edgeNodeB)]
    pub fn edge_node_b(&self) -> js_sys::Int32Array {
        js_sys::Int32Array::from(self.state.edge_node_b.as_slice())
    }

    #[wasm_bindgen(js_name = edgeT)]
    pub fn edge_t(&mut self) -> js_sys::Float32Array {
        self.ensure_finished();
        js_sys::Float32Array::from(self.edge_t_f32.as_slice())
    }
}

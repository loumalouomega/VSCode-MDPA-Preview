//! Solid-stress section resultants: plane cut + tensor interpolation + triangle
//! Gauss quadrature, mirroring the solid-stress branch of `computeSectionResultant`
//! in `src/parser/sectionResultant.ts`.

use crate::fxhash::NodeIndex;
use crate::mesh_edit::{edit_api, json_vec3, parse_json};
use crate::plane_cut::CutState;
use crate::section_resultant::SectionParts;
use kkss_common::cells::nodes::point_at;
use kkss_common::tensor::{Tensor, TensorLayout};
use kkss_common::vec3::{cross, dot, norm, sub, V3};
use serde_json::json;
use wasm_bindgen::prelude::*;

/// Barycentric weights of the three quadrature points, each a third of the area.
const QUADRATURE: [V3; 3] = [
    [2.0 / 3.0, 1.0 / 6.0, 1.0 / 6.0],
    [1.0 / 6.0, 2.0 / 3.0, 1.0 / 6.0],
    [1.0 / 6.0, 1.0 / 6.0, 2.0 / 3.0],
];

#[wasm_bindgen]
pub struct WasmSolidSectionResultant {
    parts: SectionParts,
    cut: CutState,
    stress_row: NodeIndex,
    stress_values: Vec<f64>,
    components: usize,
    layout: TensorLayout,
    is_nodal: bool,
    result_json: String,
    error_message: Option<String>,
    finished: bool,
}

/// `w0 a + w1 b + w2 c`, number by number.
fn blend<const N: usize>(w: V3, a: &[f64; N], b: &[f64; N], c: &[f64; N]) -> [f64; N] {
    std::array::from_fn(|k| w[0] * a[k] + w[1] * b[k] + w[2] * c[k])
}

/// Force and moment about the origin of the traction on one triangle. `traction`
/// is told the normal traction at each quadrature point.
fn integrate(
    [p0, p1, p2]: [V3; 3],
    [t0, t1, t2]: [&Tensor; 3],
    area: f64,
    normal: V3,
    mut traction: impl FnMut(f64),
) -> (V3, V3) {
    let mut force = [0.0; 3];
    let mut moment = [0.0; 3];
    for w in QUADRATURE {
        let at = blend(w, &p0, &p1, &p2);
        let s = blend(w, t0, t1, t2);
        let t = [0, 3, 6].map(|r| dot([s[r], s[r + 1], s[r + 2]], normal));
        traction(dot(t, normal));
        let f = t.map(|v| v * (area / 3.0));
        let m = cross(at, f);
        for k in 0..3 {
            force[k] += f[k];
            moment[k] += m[k];
        }
    }
    (force, moment)
}

impl WasmSolidSectionResultant {
    /// The stress at every cut point, interpolated along the cut edge.
    fn point_tensors(&self) -> Vec<Option<Tensor>> {
        let c = self.components;
        let row = |id: i32| {
            let start = self.stress_row.at(id)? * c;
            self.stress_values.get(start..start + c)
        };
        let mut tuple = vec![0.0; c];
        let cut = &self.cut;
        cut.edge_node_a
            .iter()
            .zip(&cut.edge_node_b)
            .zip(&cut.edge_t)
            .map(|((&a, &b), &t)| {
                let (a, b) = (row(a)?, row(b)?);
                let t = t as f32 as f64;
                for ((v, a), b) in tuple.iter_mut().zip(a).zip(b) {
                    *v = (1.0 - t) * a + t * b;
                }
                self.layout.read(&tuple)
            })
            .collect()
    }

    fn cell_tensor(&self, id: i32) -> Option<Tensor> {
        let start = self.stress_row.at(id)? * self.components;
        self.layout.read(self.stress_values.get(start..start + self.components)?)
    }

    fn finish_inner(&mut self) -> Result<String, String> {
        if self.cut.cell_ids.is_empty() {
            return Err("The section plane does not intersect any volume cells.".to_string());
        }
        let normal = self.parts.normal;
        let points: Vec<f32> = self.cut.points.iter().map(|&v| v as f32).collect();
        let point_tensors = if self.is_nodal { self.point_tensors() } else { Vec::new() };
        let mut min_traction = f64::INFINITY;
        let mut max_traction = f64::NEG_INFINITY;
        let mut rest = &self.cut.polys[..];
        for &id in &self.cut.cell_ids {
            let Some((&n, tail)) = rest.split_first() else {
                break;
            };
            let (polygon, tail) = tail.split_at(tail.len().min(n as usize));
            rest = tail;
            if polygon.len() < 3 || !self.parts.includes(id) {
                continue;
            }
            let cell_tensor = if self.is_nodal { None } else { self.cell_tensor(id) };
            let tensor_at = |point: u32| match self.is_nodal {
                true => point_tensors.get(point as usize)?.as_ref(),
                false => cell_tensor.as_ref(),
            };
            let mut first = true;
            for pair in polygon[1..].windows(2) {
                let corners = [polygon[0], pair[0], pair[1]];
                let p = corners.map(|i| point_at(&points, i as usize));
                let area = 0.5 * norm(cross(sub(p[1], p[0]), sub(p[2], p[0])));
                if !(area > 0.0) {
                    continue;
                }
                let [Some(t0), Some(t1), Some(t2)] = corners.map(tensor_at) else {
                    continue;
                };
                let (force, moment) = integrate(p, [t0, t1, t2], area, normal, |t| {
                    if t < min_traction { min_traction = t; }
                    if t > max_traction { max_traction = t; }
                });
                let centre = [0, 1, 2].map(|k| (p[0][k] + p[1][k] + p[2][k]) / 3.0);
                self.parts.add(id, |s| {
                    s.count += first as u64;
                    s.add(area, centre, force, moment);
                });
                first = false;
            }
        }
        let total = &self.parts.total;
        if total.area == 0.0 {
            let variable = self.parts.variable();
            return Err(format!("No cut polygons carried values for \"{variable}\"."));
        }
        let mean = dot(total.force, normal) / total.area;
        let equilibrium_error = if min_traction.is_finite() && mean.abs() > 1e-12 {
            (max_traction - min_traction) / mean.abs()
        } else {
            0.0
        };
        Ok(self.parts.report("solidStress", json!(equilibrium_error)))
    }
}

edit_api!(WasmSolidSectionResultant: error);

#[wasm_bindgen]
impl WasmSolidSectionResultant {
    #[wasm_bindgen(constructor)]
    pub fn new(
        meta_json: String,
        node_ids: &[i32],
        coords: Vec<f32>,
        stress_ids: &[i32],
        stress_values: Vec<f64>,
    ) -> Result<WasmSolidSectionResultant, JsValue> {
        let meta = parse_json(&meta_json)?;
        let parts = SectionParts::parse(&meta);
        let bounds = ["boundsMin", "boundsMax"].map(|k| json_vec3(&meta[k], [0.0; 3]));
        let index = |k: usize| meta["indices"][k].as_i64().unwrap_or(-1) as i32;
        Ok(WasmSolidSectionResultant {
            cut: CutState::new_with(node_ids, coords, parts.origin, parts.normal, bounds[0], bounds[1]),
            parts,
            stress_row: NodeIndex::new(stress_ids),
            stress_values,
            components: meta["components"].as_u64().unwrap_or(1) as usize,
            layout: TensorLayout {
                indices: [0, 1, 2, 3, 4, 5].map(index),
                shear_factor: meta["shear"].as_f64().unwrap_or(1.0),
            },
            is_nodal: meta["isNodal"].as_bool().unwrap_or(false),
            result_json: "{}".to_string(),
            error_message: None,
            finished: false,
        })
    }

    #[wasm_bindgen(js_name = addPart)]
    pub fn add_part(&mut self, path_id: u32, element_ids: &[i32]) {
        self.parts.add_part(path_id, element_ids);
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
        self.cut.add_block(vtk_type, count, stride, entity_ids, connectivity);
    }

    #[wasm_bindgen(js_name = finish)]
    pub fn finish(&mut self) {
        if std::mem::replace(&mut self.finished, true) {
            return;
        }
        match self.finish_inner() {
            Ok(report) => self.result_json = report,
            Err(message) => self.error_message = Some(message),
        }
    }

    #[wasm_bindgen(js_name = resultJson)]
    pub fn result_json(&self) -> String {
        self.result_json.clone()
    }
}

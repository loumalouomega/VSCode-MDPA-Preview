//! Section force/moment resultants from element section-force fields,
//! mirroring the `sectionForceField` branch of `computeSectionResultant` in
//! `src/parser/sectionResultant.ts`.

use crate::fxhash::{FxHashMap, FxHashSet, NodeIndex};
use crate::mesh_edit::{json_vec3, parse_json};
use kkss_common::cells::nodes::Nodes;
use kkss_common::section_force::SectionForce;
use kkss_common::vec3::{cross, dot, sub, V3};
use serde_json::{json, Value};
use wasm_bindgen::prelude::*;

/// Section forces over the whole cut and per SubModelPart, for both resultant kernels.
pub struct SectionParts {
    variable: String,
    pub origin: V3,
    pub normal: V3,
    reference_point: Option<V3>,
    names: Vec<String>,
    wanted: Option<FxHashSet<u32>>,
    of_element: FxHashMap<i32, Vec<u32>>,
    pub total: SectionForce,
    order: Vec<u32>,
    by_part: FxHashMap<u32, SectionForce>,
}

impl SectionParts {
    pub fn parse(meta: &Value) -> SectionParts {
        let strings = |v: &Value| -> Option<Vec<String>> {
            let text = |p: &Value| p.as_str().unwrap_or("").to_string();
            Some(v.as_array()?.iter().map(text).collect())
        };
        let names = strings(&meta["parts"]).unwrap_or_default();
        let wanted = strings(&meta["wanted"]).map(|paths| {
            let wanted = |(_, name): &(usize, &String)| paths.contains(name);
            names.iter().enumerate().filter(wanted).map(|(i, _)| i as u32).collect()
        });
        let point = &meta["referencePoint"];
        SectionParts {
            variable: meta["variable"].as_str().unwrap_or("").to_string(),
            origin: json_vec3(&meta["origin"], [0.0; 3]),
            normal: json_vec3(&meta["normal"], [1.0, 0.0, 0.0]),
            reference_point: (!point.is_null()).then(|| json_vec3(point, [0.0; 3])),
            names,
            wanted,
            of_element: FxHashMap::default(),
            total: SectionForce::default(),
            order: Vec::new(),
            by_part: FxHashMap::default(),
        }
    }

    pub fn variable(&self) -> &str {
        &self.variable
    }

    pub fn add_part(&mut self, path_id: u32, element_ids: &[i32]) {
        for &id in element_ids {
            self.of_element.entry(id).or_default().push(path_id);
        }
    }

    /// Adds `piece` to the total and to the element's wanted parts. Does nothing
    /// when parts were asked for and the element is in none of them.
    pub fn add(&mut self, element: i32, piece: impl Fn(&mut SectionForce)) {
        let parts = self.of_element.get(&element).map_or(&[][..], |v| v);
        let wanted = |p: &&u32| self.wanted.as_ref().is_none_or(|w| w.contains(p));
        if self.wanted.is_some() && !parts.iter().any(|p| wanted(&p)) {
            return;
        }
        piece(&mut self.total);
        for &p in parts.iter().filter(wanted) {
            let force = self.by_part.entry(p).or_insert_with(|| {
                self.order.push(p);
                SectionForce::default()
            });
            piece(force);
        }
    }

    pub fn includes(&self, element: i32) -> bool {
        self.wanted.as_ref().is_none_or(|w| {
            self.of_element.get(&element).is_some_and(|parts| parts.iter().any(|p| w.contains(p)))
        })
    }

    pub fn report(&self, source: &str, equilibrium_error: Value) -> String {
        let reference = self.reference_point.unwrap_or_else(|| self.total.centroid());
        let describe = |name: &str, force: &SectionForce| {
            let r = force.about(reference, self.normal);
            json!({
                "part": name,
                "polygonCount": force.count,
                "area": force.area,
                "centroid": r.centroid,
                "force": r.force,
                "moment": r.moment,
                "normalForce": r.normal_force,
                "shearForce": r.shear_force,
                "torsionMoment": r.torsion_moment,
                "bendingMoment": r.bending_moment,
            })
        };
        let name = |p: &u32| self.names.get(*p as usize).map_or("", |s| s.as_str());
        let by_part: Vec<Value> = self.order.iter().map(|p| describe(name(p), &self.by_part[p])).collect();
        json!({
            "source": source,
            "variable": self.variable,
            "origin": self.origin,
            "normal": self.normal,
            "referencePoint": reference,
            "total": describe("total", &self.total),
            "byPart": by_part,
            "equilibriumError": equilibrium_error,
        })
        .to_string()
    }
}

/// A force or moment field by element id; components it lacks are 0.
struct VectorField {
    rows: NodeIndex,
    values: Vec<f64>,
    components: usize,
}

impl VectorField {
    fn get(&self, id: i32) -> Option<V3> {
        let c = self.components;
        let row = self.rows.at(id)? * c;
        let value = |k: usize| self.values.get(row + k).copied().unwrap_or(0.0);
        Some([value(0), if c > 1 { value(1) } else { 0.0 }, if c > 2 { value(2) } else { 0.0 }])
    }
}

#[wasm_bindgen]
pub struct WasmSectionResultant {
    parts: SectionParts,
    nodes: Nodes,
    forces: VectorField,
    moments: Option<VectorField>,
    result_json: Option<String>,
}

#[wasm_bindgen]
impl WasmSectionResultant {
    #[wasm_bindgen(constructor)]
    pub fn new(
        meta_json: String,
        node_ids: &[i32],
        coords: Vec<f32>,
        f_ids: &[i32],
        f_values: Vec<f64>,
        m_ids: &[i32],
        m_values: Vec<f64>,
    ) -> Result<WasmSectionResultant, JsValue> {
        let meta = parse_json(&meta_json)?;
        let field = |ids: &[i32], values: Vec<f64>, components: &Value| VectorField {
            rows: NodeIndex::new(ids),
            values,
            components: components.as_u64().unwrap_or(1) as usize,
        };
        let has_moment = meta["hasMoment"].as_bool().unwrap_or(false);
        Ok(WasmSectionResultant {
            parts: SectionParts::parse(&meta),
            nodes: Nodes::new(node_ids, coords),
            forces: field(f_ids, f_values, &meta["fComponents"]),
            moments: has_moment.then(|| field(m_ids, m_values, &meta["mComponents"])),
            result_json: None,
        })
    }

    #[wasm_bindgen(js_name = addPart)]
    pub fn add_part(&mut self, path_id: u32, element_ids: &[i32]) {
        self.parts.add_part(path_id, element_ids);
    }

    #[wasm_bindgen(js_name = addBlock)]
    pub fn add_block(
        &mut self,
        count: usize,
        stride: usize,
        entity_ids: &[i32],
        connectivity: &[i32],
    ) {
        if stride == 0 {
            return;
        }
        for r in 0..count {
            let id = entity_ids.get(r).copied().unwrap_or(0);
            let [from, to] = [r, r + 1].map(|k| (k * stride).min(connectivity.len()));
            let corners = &connectivity[from..to];
            // The plane cuts the cell when corners lie on both sides of it, or on it.
            let mut min = f64::INFINITY;
            let mut max = f64::NEG_INFINITY;
            for p in corners.iter().filter_map(|&n| self.nodes.get(n)) {
                let d = dot(sub(p, self.parts.origin), self.parts.normal);
                if d < min { min = d; }
                if d > max { max = d; }
            }
            if min > 0.0 || max < 0.0 {
                continue;
            }
            let (Some(centre), Some(force)) = (self.nodes.mean(corners), self.forces.get(id)) else {
                continue;
            };
            let moment = self.moments.as_ref().and_then(|m| m.get(id)).unwrap_or_default();
            let lever = cross(centre, force);
            let about_origin = [0, 1, 2].map(|k| moment[k] + lever[k]);
            self.parts.add(id, |s| {
                s.count += 1;
                s.add(1.0, centre, force, about_origin);
            });
        }
    }

    #[wasm_bindgen(js_name = finish)]
    pub fn finish(&mut self) {
        if self.result_json.is_none() {
            self.result_json = Some(match self.parts.total.count {
                0 => "null".to_string(),
                _ => self.parts.report("sectionForces", json!(0)),
            });
        }
    }

    #[wasm_bindgen(js_name = resultJson)]
    pub fn result_json(&self) -> String {
        self.result_json.clone().unwrap_or_else(|| "null".to_string())
    }
}

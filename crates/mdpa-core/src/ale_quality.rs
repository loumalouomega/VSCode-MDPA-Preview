//! ALE mesh quality over time: per-frame deformed element measure and shape
//! quality measurement, plus comparison against the first successful reference
//! frame. Mirrors `measureModel` / `compareToReference` / `aleQualitySeries`
//! in `src/parser/aleQuality.ts` (roadmap item 87 follow-up).

use crate::fxhash::NodeIndex;
use serde_json::{json, Value};
use wasm_bindgen::prelude::*;

static TET_TETS: &[[usize; 4]] = &[[0, 1, 2, 3]];
static PYRAMID_TETS: &[[usize; 4]] = &[[0, 1, 2, 4], [0, 2, 3, 4]];
static WEDGE_TETS: &[[usize; 4]] = &[[0, 1, 2, 3], [1, 2, 3, 4], [2, 3, 4, 5]];
static HEX_TETS: &[[usize; 4]] = &[
    [0, 1, 2, 6],
    [0, 2, 3, 6],
    [0, 3, 7, 6],
    [0, 7, 4, 6],
    [0, 4, 5, 6],
    [0, 5, 1, 6],
];
static TRI_TRIS: &[[usize; 3]] = &[[0, 1, 2]];
static QUAD_TRIS: &[[usize; 3]] = &[[0, 1, 2], [0, 2, 3]];

#[derive(Clone, Copy, PartialEq, Eq)]
enum Category {
    Point,
    Line,
    Surface,
    Volume,
    Unknown,
}

fn cell_category(vtk_type: i32) -> Category {
    match vtk_type {
        1 => Category::Point,
        3 | 21 => Category::Line,
        5 | 22 | 9 | 23 | 28 => Category::Surface,
        10 | 24 | 12 | 25 | 29 | 13 | 26 | 14 | 27 | 42 => Category::Volume,
        _ => Category::Unknown,
    }
}

fn decomposition(
    vtk_type: i32,
) -> (
    usize,
    Option<&'static [[usize; 4]]>,
    Option<&'static [[usize; 3]]>,
) {
    match vtk_type {
        5 | 22 => (3, None, Some(TRI_TRIS)),
        9 | 23 | 28 => (4, None, Some(QUAD_TRIS)),
        10 | 24 => (4, Some(TET_TETS), None),
        14 | 27 => (5, Some(PYRAMID_TETS), None),
        13 | 26 => (6, Some(WEDGE_TETS), None),
        12 | 25 | 29 => (8, Some(HEX_TETS), None),
        _ => (0, None, None),
    }
}

#[inline(always)]
fn sub(a: [f64; 3], b: [f64; 3]) -> [f64; 3] {
    [a[0] - b[0], a[1] - b[1], a[2] - b[2]]
}

#[inline(always)]
fn len2(a: [f64; 3]) -> f64 {
    a[0] * a[0] + a[1] * a[1] + a[2] * a[2]
}

fn tet_quality(p0: [f64; 3], p1: [f64; 3], p2: [f64; 3], p3: [f64; 3]) -> (f64, f64) {
    let u = sub(p1, p0);
    let v = sub(p2, p0);
    let w = sub(p3, p0);
    let vol = (u[0] * (v[1] * w[2] - v[2] * w[1])
        - u[1] * (v[0] * w[2] - v[2] * w[0])
        + u[2] * (v[0] * w[1] - v[1] * w[0]))
        / 6.0;
    let e = len2(u)
        + len2(v)
        + len2(w)
        + len2(sub(p2, p1))
        + len2(sub(p3, p1))
        + len2(sub(p3, p2));
    if !(e > 0.0) {
        return (vol, 0.0);
    }
    let q = (12.0 * (9.0 * vol * vol).cbrt()) / e;
    (vol, if vol < 0.0 { -q } else { q })
}

fn tri_quality(p0: [f64; 3], p1: [f64; 3], p2: [f64; 3]) -> (f64, f64) {
    let area = 0.5
        * ((p1[0] - p0[0]) * (p2[1] - p0[1]) - (p1[1] - p0[1]) * (p2[0] - p0[0]));
    let e = len2(sub(p1, p0)) + len2(sub(p2, p1)) + len2(sub(p0, p2));
    let q = if e > 0.0 {
        (4.0 * 3.0f64.sqrt() * area) / e
    } else {
        0.0
    };
    (area, q)
}

#[inline]
fn js_sign(x: f64) -> f64 {
    if x.is_nan() {
        f64::NAN
    } else if x > 0.0 {
        1.0
    } else if x < 0.0 {
        -1.0
    } else {
        x
    }
}

struct Block {
    vtk_type: i32,
    count: usize,
    stride: usize,
    entity_ids: Vec<i32>,
    connectivity: Vec<i32>,
}

struct Reference {
    ids: Vec<i32>,
    measure: Vec<f64>,
    quality: Vec<f64>,
}

fn compare_measured(
    ref_ids: &[i32],
    ref_measure: &[f64],
    ref_quality: &[f64],
    cur_ids: &[i32],
    cur_measure: &[f64],
    cur_quality: &[f64],
) -> Value {
    if ref_ids.len() != cur_ids.len()
        || ref_ids
            .iter()
            .zip(cur_ids.iter())
            .any(|(a, b)| a != b)
    {
        return json!({
            "error": "The element set differs from the reference frame (topology changed), so frames are not compared by position."
        });
    }
    let mut inverted = 0u64;
    let mut min_m = f64::INFINITY;
    let mut min_q = f64::INFINITY;
    let mut worst: Option<i32> = None;
    let mut inverted_ids: Vec<i32> = Vec::new();
    let mut compared = 0u64;
    for i in 0..ref_ids.len() {
        let rm = ref_measure.get(i).copied().unwrap_or(f64::NAN);
        let rq = ref_quality.get(i).copied().unwrap_or(f64::NAN);
        if !(rm != 0.0) || !(rq > 0.0) {
            continue;
        }
        compared += 1;
        let cm = cur_measure.get(i).copied().unwrap_or(f64::NAN);
        let cq = cur_quality.get(i).copied().unwrap_or(f64::NAN);
        let mr = cm / rm;
        let qr = (cq * js_sign(rm)) / rq;
        if !(mr > 0.0) {
            inverted += 1;
            if inverted_ids.len() < 50 {
                inverted_ids.push(ref_ids[i]);
            }
        }
        if mr < min_m {
            min_m = mr;
        }
        if qr < min_q {
            min_q = qr;
            worst = Some(ref_ids[i]);
        }
    }
    json!({
        "elements": compared,
        "inverted": inverted,
        "invertedIds": inverted_ids,
        "minMeasureRatio": min_m,
        "minShapeRatio": min_q,
        "worstElementId": worst,
    })
}

#[wasm_bindgen]
pub struct WasmAleQuality {
    node_index: NodeIndex,
    positions: Vec<[f64; 3]>,
    blocks: Vec<Block>,
    reference: Option<Reference>,
    result_json: String,
}

#[wasm_bindgen]
impl WasmAleQuality {
    #[wasm_bindgen(constructor)]
    pub fn new() -> WasmAleQuality {
        WasmAleQuality {
            node_index: NodeIndex::new(&[]),
            positions: Vec::new(),
            blocks: Vec::new(),
            reference: None,
            result_json: "{}".to_string(),
        }
    }

    #[wasm_bindgen(js_name = beginFrame)]
    pub fn begin_frame(
        &mut self,
        node_count: u32,
        node_ids: &[i32],
        coords: &[f32],
        field_components: i32,
        field_ids: &[i32],
        field_values: &[f64],
    ) {
        self.blocks.clear();
        self.result_json = "{}".to_string();
        let n = node_count as usize;
        let comp = field_components.max(0) as usize;
        let field_index = NodeIndex::new(field_ids);
        let mut positions: Vec<[f64; 3]> = Vec::with_capacity(n);
        for i in 0..n {
            let id = node_ids.get(i).copied().unwrap_or(0);
            let field_row = field_index.get(id);
            let mut p = [0.0f64; 3];
            for k in 0..3 {
                let idx = i.saturating_mul(3).saturating_add(k);
                let base = coords.get(idx).copied().unwrap_or(f32::NAN) as f64;
                let d = match field_row {
                    Some(r) if k < comp => field_values
                        .get((r as usize).saturating_mul(comp).saturating_add(k))
                        .copied()
                        .unwrap_or(f64::NAN),
                    _ => 0.0,
                };
                p[k] = base + d;
            }
            positions.push(p);
        }
        let slice = if n <= node_ids.len() {
            &node_ids[..n]
        } else {
            node_ids
        };
        self.node_index = NodeIndex::new(slice);
        self.positions = positions;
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
        self.blocks.push(Block {
            vtk_type,
            count,
            stride,
            entity_ids: entity_ids.to_vec(),
            connectivity: connectivity.to_vec(),
        });
    }

    #[wasm_bindgen(js_name = finishFrame)]
    pub fn finish_frame(&mut self) {
        let is_volume = self
            .blocks
            .iter()
            .any(|b| cell_category(b.vtk_type) == Category::Volume);
        let mut cur_ids: Vec<i32> = Vec::new();
        let mut cur_measure: Vec<f64> = Vec::new();
        let mut cur_quality: Vec<f64> = Vec::new();
        for b in &self.blocks {
            let cat = cell_category(b.vtk_type);
            if is_volume {
                if cat != Category::Volume {
                    continue;
                }
            } else if cat != Category::Surface {
                continue;
            }
            let (corners, tets, tris) = decomposition(b.vtk_type);
            if is_volume {
                if tets.is_none() {
                    continue;
                }
            } else if tris.is_none() {
                continue;
            }
            if corners == 0 {
                continue;
            }
            for c in 0..b.count {
                let mut nodes = [[0.0f64; 3]; 8];
                let mut ok = true;
                for k in 0..corners {
                    let idx = c.saturating_mul(b.stride).saturating_add(k);
                    let Some(&nid) = b.connectivity.get(idx) else {
                        ok = false;
                        break;
                    };
                    let Some(row) = self.node_index.get(nid) else {
                        ok = false;
                        break;
                    };
                    let Some(&p) = self.positions.get(row as usize) else {
                        ok = false;
                        break;
                    };
                    nodes[k] = p;
                }
                if !ok {
                    continue;
                }
                let mut m = 0.0f64;
                let mut q = f64::INFINITY;
                if is_volume {
                    for t in tets.unwrap() {
                        let (mm, qq) =
                            tet_quality(nodes[t[0]], nodes[t[1]], nodes[t[2]], nodes[t[3]]);
                        m += mm;
                        if qq < q {
                            q = qq;
                        }
                    }
                } else {
                    for t in tris.unwrap() {
                        let (mm, qq) = tri_quality(nodes[t[0]], nodes[t[1]], nodes[t[2]]);
                        m += mm;
                        if qq < q {
                            q = qq;
                        }
                    }
                }
                cur_ids.push(b.entity_ids.get(c).copied().unwrap_or(0));
                cur_measure.push(m);
                cur_quality.push(q);
            }
        }
        if cur_ids.is_empty() {
            self.result_json = json!({
                "error": "The frame has no volume or planar surface Elements to measure."
            })
            .to_string();
            return;
        }
        if self.reference.is_none() {
            self.reference = Some(Reference {
                ids: cur_ids.clone(),
                measure: cur_measure.clone(),
                quality: cur_quality.clone(),
            });
        }
        let report = {
            let r = self.reference.as_ref().unwrap();
            compare_measured(
                &r.ids,
                &r.measure,
                &r.quality,
                &cur_ids,
                &cur_measure,
                &cur_quality,
            )
        };
        self.result_json = report.to_string();
    }

    #[wasm_bindgen(js_name = resultJson)]
    pub fn result_json(&self) -> String {
        self.result_json.clone()
    }
}

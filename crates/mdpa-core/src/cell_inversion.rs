//! Cell inversion/fold detection mirroring `invertedCells` in
//! `src/parser/cellInversion.ts` (roadmap item 87 follow-up): compares signed
//! tetrahedron volumes / triangle normals of each cell before and after a
//! coordinate move using the same linear-corner decomposition tables.

use crate::fxhash::NodeIndex;
use serde_json::{json, Value};
use wasm_bindgen::prelude::*;

type V3 = [f64; 3];

static TET_TETS: [[usize; 4]; 1] = [[0, 1, 2, 3]];
static PYRAMID_TETS: [[usize; 4]; 2] = [[0, 1, 2, 4], [0, 2, 3, 4]];
static WEDGE_TETS: [[usize; 4]; 3] = [[0, 1, 2, 3], [1, 2, 3, 4], [2, 3, 4, 5]];
static HEX_TETS: [[usize; 4]; 6] = [
    [0, 1, 2, 6],
    [0, 2, 3, 6],
    [0, 3, 7, 6],
    [0, 7, 4, 6],
    [0, 4, 5, 6],
    [0, 5, 1, 6],
];
static TRI_TRIS: [[usize; 3]; 1] = [[0, 1, 2]];
static QUAD_TRIS: [[usize; 3]; 2] = [[0, 1, 2], [0, 2, 3]];

struct InvBlock {
    kind: String,
    category: u8, // 0 volume, 1 surface
    corners: usize,
    count: usize,
    stride: usize,
    entity_ids: Vec<i32>,
    connectivity: Vec<i32>,
}

#[wasm_bindgen]
pub struct WasmCellInversion {
    before_node_count: usize,
    after_node_count: usize,
    node_index: NodeIndex,
    before_coords: Vec<f32>,
    after_coords: Vec<f32>,
    limit: f64,
    blocks: Vec<InvBlock>,
    finished: bool,
    report_json: String,
}

fn decomposition(vtk_type: i32) -> Option<(u8, usize)> {
    match vtk_type {
        10 | 24 => Some((0, 4)), // tetra / quadratic tetra
        14 | 27 => Some((0, 5)), // pyramid / quadratic pyramid
        13 | 26 => Some((0, 6)), // wedge / quadratic wedge
        12 | 25 | 29 => Some((0, 8)), // hex / quadratic / triquadratic hex
        5 | 22 => Some((1, 3)),  // triangle / quadratic triangle
        9 | 23 | 28 => Some((1, 4)), // quad / quadratic / biquadratic quad
        _ => None,
    }
}

fn tets_for(corners: usize) -> &'static [[usize; 4]] {
    match corners {
        4 => &TET_TETS,
        5 => &PYRAMID_TETS,
        6 => &WEDGE_TETS,
        _ => &HEX_TETS,
    }
}

fn tris_for(corners: usize) -> &'static [[usize; 3]] {
    if corners == 3 {
        &TRI_TRIS
    } else {
        &QUAD_TRIS
    }
}

fn sub(a: V3, b: V3) -> V3 {
    [a[0] - b[0], a[1] - b[1], a[2] - b[2]]
}

fn cross(a: V3, b: V3) -> V3 {
    [
        a[1] * b[2] - a[2] * b[1],
        a[2] * b[0] - a[0] * b[2],
        a[0] * b[1] - a[1] * b[0],
    ]
}

fn dot(a: V3, b: V3) -> f64 {
    a[0] * b[0] + a[1] * b[1] + a[2] * b[2]
}

fn oriented_volume(p0: V3, p1: V3, p2: V3, p3: V3) -> f64 {
    dot(cross(sub(p1, p0), sub(p2, p0)), sub(p3, p0))
}

fn read_point(coords: &[f32], idx: usize) -> V3 {
    let off = idx.saturating_mul(3);
    [
        coords.get(off).copied().map(|v| v as f64).unwrap_or(f64::NAN),
        coords
            .get(off + 1)
            .copied()
            .map(|v| v as f64)
            .unwrap_or(f64::NAN),
        coords
            .get(off + 2)
            .copied()
            .map(|v| v as f64)
            .unwrap_or(f64::NAN),
    ]
}

#[wasm_bindgen]
impl WasmCellInversion {
    #[wasm_bindgen(constructor)]
    pub fn new(
        meta_json: String,
        before_node_ids: &[i32],
        before_coords: &[f32],
        after_coords: &[f32],
        limit: f64,
    ) -> Result<WasmCellInversion, JsValue> {
        let meta: Value =
            serde_json::from_str(&meta_json).map_err(|e| JsValue::from_str(&e.to_string()))?;
        let before_node_count = meta["beforeNodeCount"].as_u64().unwrap_or(0) as usize;
        let after_node_count = meta["afterNodeCount"].as_u64().unwrap_or(0) as usize;
        Ok(WasmCellInversion {
            before_node_count,
            after_node_count,
            node_index: NodeIndex::new(before_node_ids),
            before_coords: before_coords.to_vec(),
            after_coords: after_coords.to_vec(),
            limit,
            blocks: Vec::new(),
            finished: false,
            report_json: "{}".to_string(),
        })
    }

    #[wasm_bindgen(js_name = addBlock)]
    pub fn add_block(
        &mut self,
        kind: &str,
        vtk_type: i32,
        count: usize,
        stride: usize,
        entity_ids: &[i32],
        connectivity: &[i32],
    ) {
        let Some((category, corners)) = decomposition(vtk_type) else {
            return;
        };
        self.blocks.push(InvBlock {
            kind: kind.to_string(),
            category,
            corners,
            count,
            stride,
            entity_ids: entity_ids.to_vec(),
            connectivity: connectivity.to_vec(),
        });
    }

    #[wasm_bindgen(js_name = finish)]
    pub fn finish(&mut self) {
        if self.finished {
            return;
        }
        self.finished = true;
        if self.before_node_count != self.after_node_count {
            self.report_json = json!({ "volume": 0, "surface": 0, "cells": [] }).to_string();
            return;
        }
        let blocks = std::mem::take(&mut self.blocks);
        let mut volume = 0usize;
        let mut surface = 0usize;
        let mut cells: Vec<Value> = Vec::new();
        for block in &blocks {
            let groups_tets = if block.category == 0 {
                Some(tets_for(block.corners))
            } else {
                None
            };
            let groups_tris = if block.category == 1 {
                Some(tris_for(block.corners))
            } else {
                None
            };
            for c in 0..block.count {
                let mut model_idx = [0usize; 8];
                let mut ok = true;
                let cell_base = c.saturating_mul(block.stride);
                for k in 0..block.corners {
                    let Some(&id) = block.connectivity.get(cell_base + k) else {
                        ok = false;
                        break;
                    };
                    let Some(idx) = self.node_index.get(id) else {
                        ok = false;
                        break;
                    };
                    model_idx[k] = idx as usize;
                }
                if !ok {
                    continue;
                }
                let mut pb = [[0.0f64; 3]; 8];
                let mut pa = [[0.0f64; 3]; 8];
                for k in 0..block.corners {
                    pb[k] = read_point(&self.before_coords, model_idx[k]);
                    pa[k] = read_point(&self.after_coords, model_idx[k]);
                }
                let mut flipped = false;
                if let Some(groups) = groups_tets {
                    for g in groups {
                        let v0 = oriented_volume(pb[g[0]], pb[g[1]], pb[g[2]], pb[g[3]]);
                        let v1 = oriented_volume(pa[g[0]], pa[g[1]], pa[g[2]], pa[g[3]]);
                        if v0 * v1 < 0.0 {
                            flipped = true;
                            break;
                        }
                    }
                } else if let Some(groups) = groups_tris {
                    for g in groups {
                        let n0 = cross(
                            sub(pb[g[1]], pb[g[0]]),
                            sub(pb[g[2]], pb[g[0]]),
                        );
                        let n1 = cross(
                            sub(pa[g[1]], pa[g[0]]),
                            sub(pa[g[2]], pa[g[0]]),
                        );
                        if dot(n0, n1) < 0.0 {
                            flipped = true;
                            break;
                        }
                    }
                }
                if !flipped {
                    continue;
                }
                if block.category == 0 {
                    volume += 1;
                } else {
                    surface += 1;
                }
                if (cells.len() as f64) < self.limit {
                    cells.push(json!({
                        "kind": block.kind,
                        "id": block.entity_ids.get(c).copied().unwrap_or(0),
                    }));
                }
            }
        }
        self.report_json = json!({
            "volume": volume,
            "surface": surface,
            "cells": cells,
        })
        .to_string();
    }

    #[wasm_bindgen(js_name = resultJson)]
    pub fn result_json(&self) -> String {
        self.report_json.clone()
    }
}

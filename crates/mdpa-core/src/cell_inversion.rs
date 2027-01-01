//! Cell inversion/fold detection mirroring `invertedCells` in
//! `src/parser/cellInversion.ts` (roadmap item 87 follow-up): compares signed
//! tetrahedron volumes / triangle normals of each cell before and after a
//! coordinate move using the same linear-corner decomposition tables.

use kkss_common::cells::decomposition::{decomposition, Decomposition};
use crate::mesh_edit::{edit_api, parse_json};
use kkss_common::vec3::{sub, dot, cross};
use crate::fxhash::NodeIndex;
use serde_json::{json, Value};
use wasm_bindgen::prelude::*;

type V3 = [f64; 3];

struct InvBlock {
    kind: String,
    split: Decomposition,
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

edit_api!(WasmCellInversion: result);

#[wasm_bindgen]
impl WasmCellInversion {
    #[wasm_bindgen(constructor)]
    pub fn new(
        meta_json: String,
        before_node_ids: &[i32],
        before_coords: Vec<f32>,
        after_coords: Vec<f32>,
        limit: f64,
    ) -> Result<WasmCellInversion, JsValue> {
        let meta = parse_json(&meta_json)?;
        let before_node_count = meta["beforeNodeCount"].as_u64().unwrap_or(0) as usize;
        let after_node_count = meta["afterNodeCount"].as_u64().unwrap_or(0) as usize;
        Ok(WasmCellInversion {
            before_node_count,
            after_node_count,
            node_index: NodeIndex::new(before_node_ids),
            before_coords,
            after_coords,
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
        entity_ids: Vec<i32>,
        connectivity: Vec<i32>,
    ) {
        let split = decomposition(vtk_type);
        if !split.is_split() {
            return;
        }
        self.blocks.push(InvBlock {
            kind: kind.to_string(),
            split,
            count,
            stride,
            entity_ids,
            connectivity,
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
            let Decomposition { dim, corners, tris, tets } = block.split;
            for c in 0..block.count {
                let mut model_idx = [0usize; 8];
                let mut ok = true;
                let cell_base = c.saturating_mul(block.stride);
                for k in 0..corners {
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
                for k in 0..corners {
                    pb[k] = read_point(&self.before_coords, model_idx[k]);
                    pa[k] = read_point(&self.after_coords, model_idx[k]);
                }
                let moved_through = |t: &[u8; 4]| {
                    let volume = |p: &[V3; 8]| {
                        let [a, b, c, d] = t.map(|k| p[k as usize]);
                        oriented_volume(a, b, c, d)
                    };
                    volume(&pb) * volume(&pa) < 0.0
                };
                let turned_over = |t: &[u8; 3]| {
                    let normal = |p: &[V3; 8]| {
                        let [a, b, c] = t.map(|k| p[k as usize]);
                        cross(sub(b, a), sub(c, a))
                    };
                    dot(normal(&pb), normal(&pa)) < 0.0
                };
                let flipped = tets.iter().any(moved_through) || tris.iter().any(turned_over);
                if !flipped {
                    continue;
                }
                if dim == 3 {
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
}

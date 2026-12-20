//! Connected components of a mesh's Elements, mirroring
//! `connectedComponents` in `src/parser/splitComponents.ts`.

use wasm_bindgen::prelude::*;
use crate::fxhash::{FxHashMap, NodeIndex};

struct CompMeta {
    elements: usize,
    nodes: usize,
    first_node_id: i32,
    isolated: bool,
    offset: usize,
}

struct ComponentsResult {
    metas: Vec<CompMeta>,
    element_ids: Vec<i32>,
    loose_nodes: usize,
}

#[wasm_bindgen]
pub struct WasmConnectedComponents {
    index: NodeIndex,
    node_ids: Vec<i32>,
    parent: Vec<u32>,
    used: Vec<u8>,
    owners: Vec<u32>,
    entities: Vec<i32>,
    result: Option<ComponentsResult>,
}

impl WasmConnectedComponents {
    #[inline]
    fn find(&mut self, mut x: u32) -> u32 {
        while self.parent[x as usize] != x {
            let p = self.parent[x as usize];
            let gp = self.parent[p as usize];
            self.parent[x as usize] = gp;
            x = gp;
        }
        x
    }

    fn find_ro(&self, mut x: u32) -> u32 {
        while self.parent[x as usize] != x {
            x = self.parent[x as usize];
        }
        x
    }
}

#[wasm_bindgen]
impl WasmConnectedComponents {
    #[wasm_bindgen(constructor)]
    pub fn new(node_ids: &[i32]) -> WasmConnectedComponents {
        let index = NodeIndex::new(node_ids);
        let n = node_ids.len();
        WasmConnectedComponents {
            index,
            node_ids: node_ids.to_vec(),
            parent: (0..n as u32).collect(),
            used: vec![0; n],
            owners: Vec::new(),
            entities: Vec::new(),
            result: None,
        }
    }

    #[wasm_bindgen(js_name = addBlock)]
    pub fn add_block(
        &mut self,
        count: usize,
        stride: usize,
        entity_ids: &[i32],
        connectivity: &[i32],
    ) {
        if stride == 0 || count == 0 { return; }
        for c in 0..count {
            let base = c * stride;
            if base >= connectivity.len() {
                self.owners.push(u32::MAX);
                self.entities.push(entity_ids.get(c).copied().unwrap_or(0));
                continue;
            }
            let end = (base + stride).min(connectivity.len());
            let mut first = u32::MAX;
            for k in base..end {
                let Some(n) = self.index.get(connectivity[k]) else { continue; };
                self.used[n as usize] = 1;
                if first == u32::MAX {
                    first = n;
                } else {
                    let ra = self.find(first);
                    let rb = self.find(n);
                    if ra != rb {
                        let (lo, hi) = if ra < rb { (ra, rb) } else { (rb, ra) };
                        self.parent[hi as usize] = lo;
                    }
                }
            }
            self.owners.push(first);
            self.entities.push(entity_ids.get(c).copied().unwrap_or(0));
        }
    }

    #[wasm_bindgen(js_name = finish)]
    pub fn finish(&mut self, fragment_fraction: f64) {
        if self.result.is_some() { return; }
        struct Acc {
            elements: usize,
            nodes: usize,
            first_node_id: i32,
        }
        // Root -> component index in first-node-seen order.
        let mut by_root: FxHashMap<u32, usize> = FxHashMap::default();
        let mut accs: Vec<Acc> = Vec::new();
        for i in 0..self.parent.len() {
            if self.used[i] == 0 { continue; }
            let r = self.find_ro(i as u32);
            let id = self.node_ids[i];
            let ai = if let Some(&ai) = by_root.get(&r) {
                ai
            } else {
                let ai = accs.len();
                by_root.insert(r, ai);
                accs.push(Acc { elements: 0, nodes: 0, first_node_id: id });
                ai
            };
            accs[ai].nodes += 1;
            if id < accs[ai].first_node_id { accs[ai].first_node_id = id; }
        }
        // Element count per component.
        for &owner in &self.owners {
            if owner == u32::MAX { continue; }
            let r = self.find_ro(owner);
            if let Some(&ai) = by_root.get(&r) {
                accs[ai].elements += 1;
            }
        }
        let mut order: Vec<usize> = (0..accs.len()).collect();
        order.sort_by(|&a, &b| {
            accs[b].elements.cmp(&accs[a].elements)
                .then(accs[a].first_node_id.cmp(&accs[b].first_node_id))
        });
        let mut rank = vec![0usize; accs.len()];
        for (pos, &ai) in order.iter().enumerate() { rank[ai] = pos; }
        let largest = order.first().map(|&ai| accs[ai].elements).unwrap_or(0);
        let mut offsets = vec![0usize; order.len() + 1];
        let mut metas = Vec::with_capacity(order.len());
        for (pos, &ai) in order.iter().enumerate() {
            let a = &accs[ai];
            metas.push(CompMeta {
                elements: a.elements,
                nodes: a.nodes,
                first_node_id: a.first_node_id,
                isolated: pos > 0 && (a.elements as f64) < fragment_fraction * (largest as f64),
                offset: offsets[pos],
            });
            offsets[pos + 1] = offsets[pos] + a.elements;
        }
        let mut element_ids = vec![0i32; offsets[order.len()]];
        let mut cursors = offsets.clone();
        for idx in 0..self.owners.len() {
            let owner = self.owners[idx];
            if owner == u32::MAX { continue; }
            let r = self.find_ro(owner);
            let Some(&ai) = by_root.get(&r) else { continue; };
            let pos = rank[ai];
            let at = cursors[pos];
            element_ids[at] = self.entities[idx];
            cursors[pos] += 1;
        }
        let used_count = self.used.iter().filter(|&&u| u != 0).count();
        self.result = Some(ComponentsResult {
            metas,
            element_ids,
            loose_nodes: self.parent.len() - used_count,
        });
    }

    #[wasm_bindgen(js_name = componentsJson)]
    pub fn components_json(&self) -> String {
        let Some(r) = &self.result else { return "[]".to_string(); };
        let arr: Vec<serde_json::Value> = r.metas.iter().map(|m| {
            serde_json::json!({
                "elements": m.elements,
                "nodes": m.nodes,
                "firstNodeId": m.first_node_id,
                "isolated": m.isolated,
                "offset": m.offset,
            })
        }).collect();
        serde_json::Value::Array(arr).to_string()
    }

    #[wasm_bindgen(js_name = elementIds)]
    pub fn element_ids(&self) -> js_sys::Int32Array {
        match &self.result {
            Some(r) => js_sys::Int32Array::from(r.element_ids.as_slice()),
            None => js_sys::Int32Array::new_with_length(0),
        }
    }

    #[wasm_bindgen(js_name = looseNodes)]
    pub fn loose_nodes(&self) -> u32 {
        self.result.as_ref().map(|r| r.loose_nodes as u32).unwrap_or(0)
    }
}

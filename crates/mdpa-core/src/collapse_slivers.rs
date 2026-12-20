//! Collapse degenerate tetrahedra/triangles below fraction * median by their
//! shortest edge, mirroring `collapseSlivers` in
//! `src/parser/collapseSlivers.ts` (roadmap item 87 follow-up), including the
//! model tail: dropping collapsed cells, slicing Elemental/Conditional fields,
//! rewiring blocks/parts/nodal fields/constraints under the merge map and
//! computing survivor coordinates/bounds. The host only reconstructs model
//! metadata around the returned bulk arrays.

use crate::fxhash::{FxHashMap, FxHashSet, NodeIndex};
use serde_json::{json, Value};
use wasm_bindgen::prelude::*;

const VTX_VERTEX: i32 = 1;
const VTX_LINE: i32 = 3;
const VTX_TRIANGLE: i32 = 5;
const VTX_QUAD: i32 = 9;
const VTX_TETRA: i32 = 10;
const VTX_HEXAHEDRON: i32 = 12;
const VTX_WEDGE: i32 = 13;
const VTX_PYRAMID: i32 = 14;
const VTX_QUADRATIC_TRIANGLE: i32 = 22;
const VTX_QUADRATIC_QUAD: i32 = 23;
const VTX_QUADRATIC_TETRA: i32 = 24;
const VTX_QUADRATIC_HEXAHEDRON: i32 = 25;
const VTX_QUADRATIC_WEDGE: i32 = 26;
const VTX_QUADRATIC_PYRAMID: i32 = 27;
const VTX_BIQUADRATIC_QUAD: i32 = 28;
const VTX_TRIQUADRATIC_HEXAHEDRON: i32 = 29;

static TET_TETS: [[u8; 4]; 1] = [[0, 1, 2, 3]];
static PYRAMID_TETS: [[u8; 4]; 2] = [[0, 1, 2, 4], [0, 2, 3, 4]];
static WEDGE_TETS: [[u8; 4]; 3] = [[0, 1, 2, 3], [1, 2, 3, 4], [2, 3, 4, 5]];
static HEX_TETS: [[u8; 4]; 6] = [
    [0, 1, 2, 6],
    [0, 2, 3, 6],
    [0, 3, 7, 6],
    [0, 7, 4, 6],
    [0, 4, 5, 6],
    [0, 5, 1, 6],
];
static TRI_TRIS: [[u8; 3]; 1] = [[0, 1, 2]];
static QUAD_TRIS: [[u8; 3]; 2] = [[0, 1, 2], [0, 2, 3]];

struct Decomp {
    corners: usize,
    tets: &'static [[u8; 4]],
    tris: &'static [[u8; 3]],
}

const NO_TETS: &[[u8; 4]] = &[];
const NO_TRIS: &[[u8; 3]] = &[];

fn decomposition(cell_type: i32) -> Decomp {
    match cell_type {
        VTX_TRIANGLE | VTX_QUADRATIC_TRIANGLE => Decomp {
            corners: 3,
            tets: NO_TETS,
            tris: &TRI_TRIS,
        },
        VTX_QUAD | VTX_QUADRATIC_QUAD | VTX_BIQUADRATIC_QUAD => Decomp {
            corners: 4,
            tets: NO_TETS,
            tris: &QUAD_TRIS,
        },
        VTX_TETRA | VTX_QUADRATIC_TETRA => Decomp {
            corners: 4,
            tets: &TET_TETS,
            tris: NO_TRIS,
        },
        VTX_PYRAMID | VTX_QUADRATIC_PYRAMID => Decomp {
            corners: 5,
            tets: &PYRAMID_TETS,
            tris: NO_TRIS,
        },
        VTX_WEDGE | VTX_QUADRATIC_WEDGE => Decomp {
            corners: 6,
            tets: &WEDGE_TETS,
            tris: NO_TRIS,
        },
        VTX_HEXAHEDRON
        | VTX_QUADRATIC_HEXAHEDRON
        | VTX_TRIQUADRATIC_HEXAHEDRON => Decomp {
            corners: 8,
            tets: &HEX_TETS,
            tris: NO_TRIS,
        },
        _ => Decomp {
            corners: 0,
            tets: NO_TETS,
            tris: NO_TRIS,
        },
    }
}

fn is_linear_type(cell_type: Option<i32>) -> bool {
    matches!(
        cell_type.unwrap_or(-1),
        VTX_VERTEX
            | VTX_LINE
            | VTX_TRIANGLE
            | VTX_QUAD
            | VTX_TETRA
            | VTX_HEXAHEDRON
            | VTX_WEDGE
            | VTX_PYRAMID
    )
}

type Vec3 = [f64; 3];

fn sub(a: Vec3, b: Vec3) -> Vec3 {
    [a[0] - b[0], a[1] - b[1], a[2] - b[2]]
}

fn cross(a: Vec3, b: Vec3) -> Vec3 {
    [
        a[1] * b[2] - a[2] * b[1],
        a[2] * b[0] - a[0] * b[2],
        a[0] * b[1] - a[1] * b[0],
    ]
}

fn dot(a: Vec3, b: Vec3) -> f64 {
    a[0] * b[0] + a[1] * b[1] + a[2] * b[2]
}

/// Spec-shaped `Math.hypot(a, b, c)`: scale by the largest magnitude, sum the
/// squares, multiply back.
fn hypot3(a: f64, b: f64, c: f64) -> f64 {
    let x = a.abs();
    let y = b.abs();
    let z = c.abs();
    if x.is_nan() || y.is_nan() || z.is_nan() {
        return f64::NAN;
    }
    let max = x.max(y).max(z);
    if max == f64::INFINITY {
        return f64::INFINITY;
    }
    if max == 0.0 {
        return 0.0;
    }
    let sx = x / max;
    let sy = y / max;
    let sz = z / max;
    max * (sx * sx + sy * sy + sz * sz).sqrt()
}

fn norm(a: Vec3) -> f64 {
    hypot3(a[0], a[1], a[2])
}

fn tet_volume(a: Vec3, b: Vec3, c: Vec3, d: Vec3) -> f64 {
    dot(cross(sub(b, a), sub(c, a)), sub(d, a)) / 6.0
}

fn tri_area(a: Vec3, b: Vec3, c: Vec3) -> f64 {
    norm(cross(sub(b, a), sub(c, a))) / 2.0
}

struct Oriented {
    volumes: Vec<f64>,
    normals: Vec<Vec3>,
}

fn oriented_measures(cell_type: Option<i32>, corners: &[Vec3]) -> Option<Oriented> {
    let dec = decomposition(cell_type.unwrap_or(-1));
    if dec.corners == 0 || corners.len() < dec.corners {
        return None;
    }
    let pts = &corners[..dec.corners];
    if !dec.tets.is_empty() {
        let volumes = dec
            .tets
            .iter()
            .map(|t| {
                tet_volume(
                    pts[t[0] as usize],
                    pts[t[1] as usize],
                    pts[t[2] as usize],
                    pts[t[3] as usize],
                )
            })
            .collect();
        return Some(Oriented {
            volumes,
            normals: Vec::new(),
        });
    }
    if !dec.tris.is_empty() {
        let normals = dec
            .tris
            .iter()
            .map(|t| {
                cross(
                    sub(pts[t[1] as usize], pts[t[0] as usize]),
                    sub(pts[t[2] as usize], pts[t[0] as usize]),
                )
            })
            .collect();
        return Some(Oriented {
            volumes: Vec::new(),
            normals,
        });
    }
    Some(Oriented {
        volumes: Vec::new(),
        normals: Vec::new(),
    })
}

fn median(values: &mut Vec<f64>) -> f64 {
    if values.is_empty() {
        return 0.0;
    }
    values.sort_by(|a, b| a.partial_cmp(b).unwrap_or(std::cmp::Ordering::Equal));
    let m = values.len() >> 1;
    if values.len() % 2 == 1 {
        values[m]
    } else {
        (values[m - 1] + values[m]) / 2.0
    }
}

fn resolve_id(rep: &mut FxHashMap<i32, i32>, id: i32) -> i32 {
    let mut r = rep.get(&id).copied().unwrap_or(id);
    loop {
        let next = rep.get(&r).copied().unwrap_or(r);
        if next == r {
            break;
        }
        r = next;
    }
    rep.insert(id, r);
    r
}

fn coord_of(
    node_index: &NodeIndex,
    coords: &[f32],
    id: i32,
) -> Option<Vec3> {
    let row = node_index.get(id)? as usize;
    let base = row * 3;
    Some([
        coords.get(base).copied().unwrap_or(f32::NAN) as f64,
        coords.get(base + 1).copied().unwrap_or(f32::NAN) as f64,
        coords.get(base + 2).copied().unwrap_or(f32::NAN) as f64,
    ])
}

struct Candidate {
    block: usize,
    index: usize,
    id: i32,
    measure: f64,
    is_tet: bool,
}

struct CollapsedCell {
    block: usize,
    index: usize,
    id: i32,
}

struct RefusedCell {
    kind: String,
    id: i32,
    reason: String,
}

struct SourceBlock {
    kind: String,
    name: String,
    vtk_type: Option<i32>,
    count: usize,
    stride: usize,
    entity_ids: Vec<i32>,
    connectivity: Vec<i32>,
    has_prop: bool,
    property_ids: Vec<i32>,
}

struct TailField {
    kind: u8,
    components: usize,
    ids: Vec<i32>,
    values: Vec<f64>,
    fixed: Option<Vec<u8>>,
}

struct TailPart {
    node_ids: Vec<i32>,
    constraint_ids: Vec<i32>,
}

struct OutField {
    ids: Vec<i32>,
    values: Vec<f64>,
    fixed: Option<Vec<u8>>,
}

fn slice_field_rows(field: &TailField, rows: &[usize]) -> OutField {
    let comps = field.components;
    let mut ids = Vec::with_capacity(rows.len());
    let mut values = Vec::with_capacity(rows.len().saturating_mul(comps));
    let mut fixed = field
        .fixed
        .as_ref()
        .map(|_| Vec::with_capacity(rows.len()));
    for &src in rows {
        ids.push(field.ids.get(src).copied().unwrap_or(0));
        for k in 0..comps {
            values.push(
                field
                    .values
                    .get(src * comps + k)
                    .copied()
                    .unwrap_or(0.0),
            );
        }
        if let (Some(fx), Some(out)) = (&field.fixed, &mut fixed) {
            out.push(fx.get(src).copied().unwrap_or(0));
        }
    }
    OutField {
        ids,
        values,
        fixed,
    }
}

fn value_to_i64(v: &Value) -> Option<i64> {
    if let Some(i) = v.as_i64() {
        return Some(i);
    }
    if let Some(u) = v.as_u64() {
        return i64::try_from(u).ok();
    }
    if let Some(f) = v.as_f64() {
        if f.is_finite()
            && f.fract() == 0.0
            && f >= i64::MIN as f64
            && f <= i64::MAX as f64
        {
            return Some(f as i64);
        }
    }
    None
}

fn resolve_json_id(rep: &mut FxHashMap<i32, i32>, v: &Value) -> Value {
    if let Some(id) = value_to_i64(v) {
        if let Ok(id32) = i32::try_from(id) {
            return json!(resolve_id(rep, id32));
        }
    }
    v.clone()
}

fn map_and_prune_constraints(
    json_text: &str,
    rep: &mut FxHashMap<i32, i32>,
) -> (Option<Vec<Value>>, i64) {
    let parsed: Value =
        serde_json::from_str(json_text).unwrap_or(Value::Array(Vec::new()));
    let blocks = parsed.as_array().cloned().unwrap_or_default();
    let mut mapped_blocks: Vec<Value> = Vec::new();
    for block in &blocks {
        let rows = block
            .get("rows")
            .and_then(|v| v.as_array())
            .cloned()
            .unwrap_or_default();
        let mut mapped_rows = Vec::new();
        for row in rows {
            let kind = row.get("kind").and_then(|v| v.as_str()).unwrap_or("");
            if kind == "raw" {
                mapped_rows.push(row);
                continue;
            }
            let mut new_row = row.clone();
            for key in ["slaveIds", "masterIds"] {
                let arr = row.get(key).and_then(|v| v.as_array());
                let mut out = Vec::new();
                if let Some(arr) = arr {
                    for v in arr {
                        out.push(resolve_json_id(rep, v));
                    }
                }
                new_row[key] = Value::Array(out);
            }
            mapped_rows.push(new_row);
        }
        if !mapped_rows.is_empty() {
            mapped_blocks.push(json!({
                "name": block.get("name").cloned().unwrap_or(Value::String(String::new())),
                "variables": block.get("variables").cloned().unwrap_or(Value::Array(Vec::new())),
                "rows": mapped_rows,
            }));
        }
    }
    let mut kept_blocks: Vec<Value> = Vec::new();
    let mut dropped = 0i64;
    for block in mapped_blocks {
        let rows = block
            .get("rows")
            .and_then(|v| v.as_array())
            .cloned()
            .unwrap_or_default();
        let mut kept_rows = Vec::new();
        for row in rows {
            let kind = row.get("kind").and_then(|v| v.as_str()).unwrap_or("");
            if kind == "raw" {
                kept_rows.push(row);
                continue;
            }
            let mut slaves: FxHashSet<i64> = FxHashSet::default();
            if let Some(arr) = row.get("slaveIds").and_then(|v| v.as_array()) {
                for v in arr {
                    if let Some(id) = value_to_i64(v) {
                        slaves.insert(id);
                    }
                }
            }
            let mut degenerate = false;
            if let Some(arr) = row.get("masterIds").and_then(|v| v.as_array()) {
                for v in arr {
                    if let Some(id) = value_to_i64(v) {
                        if slaves.contains(&id) {
                            degenerate = true;
                            break;
                        }
                    }
                }
            }
            if degenerate {
                dropped += 1;
                continue;
            }
            kept_rows.push(row);
        }
        if !kept_rows.is_empty() {
            kept_blocks.push(json!({
                "name": block.get("name").cloned().unwrap_or(Value::String(String::new())),
                "variables": block.get("variables").cloned().unwrap_or(Value::Array(Vec::new())),
                "rows": kept_rows,
            }));
        }
    }
    (
        if kept_blocks.is_empty() {
            None
        } else {
            Some(kept_blocks)
        },
        dropped,
    )
}

enum Adjacency {
    Dense {
        min: i64,
        table: Vec<Vec<u64>>,
    },
    Sparse(FxHashMap<i32, Vec<u64>>),
}

impl Adjacency {
    fn new(blocks: &[SourceBlock], node_ids: &[i32], node_count: usize) -> Self {
        let mut min = i64::MAX;
        let mut max = i64::MIN;
        let mut touch = |id: i32| {
            let v = id as i64;
            if v < min {
                min = v;
            }
            if v > max {
                max = v;
            }
        };
        for i in 0..node_count {
            touch(node_ids.get(i).copied().unwrap_or(0));
        }
        for b in blocks {
            for c in 0..b.count {
                let base = c.saturating_mul(b.stride);
                for k in 0..b.stride {
                    if let Some(&id) = b.connectivity.get(base + k) {
                        touch(id);
                    }
                }
            }
        }
        if min == i64::MAX {
            return Adjacency::Dense {
                min: 292,
                table: Vec::new(),
            };
        }
        let span = max - min + 1;
        if span > 0
            && span as u64
                <= (node_count as u64)
                    .saturating_mul(2)
                    .saturating_add(1024)
        {
            Adjacency::Dense {
                min,
                table: vec![Vec::new(); span as usize],
            }
        } else {
            Adjacency::Sparse(FxHashMap::with_capacity_and_hasher(
                node_count.min(1 << 20),
                Default::default(),
            ))
        }
    }

    #[inline]
    fn link(&mut self, node: i32, ref_key: u64) {
        match self {
            Adjacency::Dense { min, table } => {
                let rel = node as i64 - *min;
                if rel >= 0 && (rel as usize) < table.len() {
                    table[rel as usize].push(ref_key);
                }
            }
            Adjacency::Sparse(map) => {
                map.entry(node).or_default().push(ref_key);
            }
        }
    }

    fn get_refs(&self, node: i32) -> &[u64] {
        match self {
            Adjacency::Dense { min, table } => {
                let rel = node as i64 - *min;
                if rel >= 0 && (rel as usize) < table.len() {
                    &table[rel as usize]
                } else {
                    &[]
                }
            }
            Adjacency::Sparse(map) => map.get(&node).map(|v| v.as_slice()).unwrap_or(&[]),
        }
    }

    fn take_refs(&mut self, node: i32) -> Option<Vec<u64>> {
        match self {
            Adjacency::Dense { min, table } => {
                let rel = node as i64 - *min;
                if rel >= 0 && (rel as usize) < table.len() {
                    let v = std::mem::take(&mut table[rel as usize]);
                    if v.is_empty() { None } else { Some(v) }
                } else {
                    None
                }
            }
            Adjacency::Sparse(map) => {
                let v = map.remove(&node)?;
                if v.is_empty() { None } else { Some(v) }
            }
        }
    }

    fn get_mut_or_insert(&mut self, node: i32) -> Option<&mut Vec<u64>> {
        match self {
            Adjacency::Dense { min, table } => {
                let rel = node as i64 - *min;
                if rel >= 0 && (rel as usize) < table.len() {
                    Some(&mut table[rel as usize])
                } else {
                    None
                }
            }
            Adjacency::Sparse(map) => Some(map.entry(node).or_default()),
        }
    }

    fn union_loser(&mut self, survivor: i32, loser: i32) {
        let Some(loser_set) = self.take_refs(loser) else {
            return;
        };
        if survivor == loser {
            return;
        }
        if let Some(winner_set) = self.get_mut_or_insert(survivor) {
            for r in loser_set {
                if !winner_set.contains(&r) {
                    winner_set.push(r);
                }
            }
        }
    }
}

#[wasm_bindgen]
pub struct WasmCollapseSlivers {
    node_count: usize,
    node_ids: Vec<i32>,
    coords: Vec<f32>,
    fraction: f64,
    has_constraints: bool,
    constraints_json: String,
    blocks: Vec<SourceBlock>,
    fields: Vec<TailField>,
    parts: Vec<TailPart>,
    finished: bool,
    report_json: String,
    out_connectivities: Vec<Vec<i32>>,
    rep_from: Vec<i32>,
    rep_to: Vec<i32>,
    out_block_entity_ids: Vec<Vec<i32>>,
    out_block_property_ids: Vec<Vec<i32>>,
    out_block_modes: Vec<u8>,
    out_block_counts: Vec<usize>,
    out_field_modes: Vec<u8>,
    out_fields: Vec<Option<OutField>>,
    out_part_node_ids: Vec<Vec<i32>>,
    out_part_constraint_ids: Vec<Vec<i32>>,
    out_constraints_json: String,
    has_constraints_out: bool,
    out_node_ids: Vec<i32>,
    out_coords: Vec<f32>,
    out_bounds_min: [f64; 3],
    out_bounds_max: [f64; 3],
}

#[wasm_bindgen]
impl WasmCollapseSlivers {
    #[wasm_bindgen(constructor)]
    pub fn new(
        meta_json: String,
        node_ids: &[i32],
        coords: &[f32],
    ) -> Result<WasmCollapseSlivers, JsValue> {
        let meta: serde_json::Value =
            serde_json::from_str(&meta_json).map_err(|e| JsValue::from_str(&e.to_string()))?;
        let node_count = meta["nodeCount"]
            .as_u64()
            .unwrap_or(node_ids.len() as u64) as usize;
        let fraction = meta["fraction"].as_f64().unwrap_or(0.05);
        let has_constraints = meta["hasConstraints"].as_bool().unwrap_or(false);
        Ok(WasmCollapseSlivers {
            node_count,
            node_ids: node_ids.to_vec(),
            coords: coords.to_vec(),
            fraction,
            has_constraints,
            constraints_json: "[]".to_string(),
            blocks: Vec::new(),
            fields: Vec::new(),
            parts: Vec::new(),
            finished: false,
            report_json: "{}".to_string(),
            out_connectivities: Vec::new(),
            rep_from: Vec::new(),
            rep_to: Vec::new(),
            out_block_entity_ids: Vec::new(),
            out_block_property_ids: Vec::new(),
            out_block_modes: Vec::new(),
            out_block_counts: Vec::new(),
            out_field_modes: Vec::new(),
            out_fields: Vec::new(),
            out_part_node_ids: Vec::new(),
            out_part_constraint_ids: Vec::new(),
            out_constraints_json: "null".to_string(),
            has_constraints_out: false,
            out_node_ids: Vec::new(),
            out_coords: Vec::new(),
            out_bounds_min: [f64::INFINITY; 3],
            out_bounds_max: [f64::NEG_INFINITY; 3],
        })
    }

    #[wasm_bindgen(js_name = addBlock)]
    pub fn add_block(
        &mut self,
        kind: &str,
        name: &str,
        vtk_type: i32,
        count: usize,
        stride: usize,
        entity_ids: &[i32],
        connectivity: &[i32],
        has_property_ids: bool,
        property_ids: &[i32],
    ) {
        self.blocks.push(SourceBlock {
            kind: kind.to_string(),
            name: name.to_string(),
            vtk_type: if vtk_type < 0 { None } else { Some(vtk_type) },
            count,
            stride,
            entity_ids: entity_ids.to_vec(),
            connectivity: connectivity.to_vec(),
            has_prop: has_property_ids,
            property_ids: property_ids.to_vec(),
        });
    }

    #[wasm_bindgen(js_name = setConstraints)]
    pub fn set_constraints(&mut self, json: String) {
        self.constraints_json = json;
    }

    #[wasm_bindgen(js_name = addPart)]
    pub fn add_part(&mut self, node_ids: &[i32], constraint_ids: &[i32]) {
        self.parts.push(TailPart {
            node_ids: node_ids.to_vec(),
            constraint_ids: constraint_ids.to_vec(),
        });
    }

    #[wasm_bindgen(js_name = addField)]
    pub fn add_field(
        &mut self,
        kind: u8,
        components: usize,
        ids: &[i32],
        values: &[f64],
        has_fixed: bool,
        fixed: &[u8],
    ) {
        self.fields.push(TailField {
            kind,
            components,
            ids: ids.to_vec(),
            values: values.to_vec(),
            fixed: if has_fixed { Some(fixed.to_vec()) } else { None },
        });
    }

    #[wasm_bindgen(js_name = finish)]
    pub fn finish(&mut self) {
        if self.finished {
            return;
        }
        self.finished = true;
        let node_limit = self.node_count.min(self.node_ids.len());
        let node_index = NodeIndex::new(&self.node_ids[..node_limit]);
        let fraction = self.fraction;

        // ---- candidates + medians --------------------------------------------
        let mut candidates: Vec<Candidate> = Vec::new();
        let mut volumes: Vec<f64> = Vec::new();
        let mut areas: Vec<f64> = Vec::new();
        for (bi, block) in self.blocks.iter().enumerate() {
            let Some(vtk) = block.vtk_type else {
                continue;
            };
            if vtk != VTX_TETRA && vtk != VTX_TRIANGLE {
                continue;
            }
            let is_tet = vtk == VTX_TETRA;
            let corners = if is_tet { 4 } else { 3 };
            for c in 0..block.count {
                let base = c.saturating_mul(block.stride);
                let mut pts: Vec<Vec3> = Vec::with_capacity(corners);
                let mut skip = false;
                for k in 0..corners {
                    let id = block.connectivity.get(base + k).copied();
                    let p = id.and_then(|id| coord_of(&node_index, &self.coords, id));
                    match p {
                        Some(p) => pts.push(p),
                        None => {
                            skip = true;
                            break;
                        }
                    }
                }
                if skip || pts.len() != corners {
                    continue;
                }
                let measure = if is_tet {
                    tet_volume(pts[0], pts[1], pts[2], pts[3]).abs()
                } else {
                    tri_area(pts[0], pts[1], pts[2])
                };
                if is_tet {
                    volumes.push(measure);
                } else {
                    areas.push(measure);
                }
                candidates.push(Candidate {
                    block: bi,
                    index: c,
                    id: block.entity_ids.get(c).copied().unwrap_or(0),
                    measure,
                    is_tet,
                });
            }
        }
        let median_volume = median(&mut volumes);
        let median_area = median(&mut areas);

        let mut slivers: Vec<Candidate> = candidates
            .into_iter()
            .filter(|c| {
                let threshold = if c.is_tet {
                    fraction * median_volume
                } else {
                    fraction * median_area
                };
                threshold > 0.0 && c.measure < threshold
            })
            .collect();
        slivers.sort_by(|a, b| {
            let ord = a
                .measure
                .partial_cmp(&b.measure)
                .unwrap_or(std::cmp::Ordering::Equal);
            if ord != std::cmp::Ordering::Equal {
                ord
            } else {
                (a.id as i64).cmp(&(b.id as i64))
            }
        });

        // ---- working state ----------------------------------------------------
        let mut working: Vec<Vec<i32>> = self
            .blocks
            .iter()
            .map(|b| b.connectivity.clone())
            .collect();
        let mut rep: FxHashMap<i32, i32> = FxHashMap::default();
        for &id in &self.node_ids {
            rep.insert(id, id);
        }
        let mut adjacency = Adjacency::new(&self.blocks, &self.node_ids, self.node_count);
        for (bi, block) in self.blocks.iter().enumerate() {
            for c in 0..block.count {
                let ref_key = ((bi as u64) << 32) | (c as u64);
                let base = c.saturating_mul(block.stride);
                for k in 0..block.stride {
                    let Some(&node) = block.connectivity.get(base + k) else {
                        continue;
                    };
                    let mut duplicate = false;
                    for j in 0..k {
                        if block.connectivity.get(base + j).copied() == Some(node) {
                            duplicate = true;
                            break;
                        }
                    }
                    if !duplicate {
                        adjacency.link(node, ref_key);
                    }
                }
            }
        }
        let mut consumed: FxHashSet<u64> = FxHashSet::default();
        let mut collapsed: Vec<CollapsedCell> = Vec::new();
        let mut refused: Vec<RefusedCell> = Vec::new();

        for cand in slivers {
            let cand_key = ((cand.block as u64) << 32) | (cand.index as u64);
            if consumed.contains(&cand_key) {
                continue;
            }
            let block = &self.blocks[cand.block];
            let kind = block.kind.clone();
            let corners = if block.vtk_type == Some(VTX_TETRA) { 4 } else { 3 };
            let base = cand.index.saturating_mul(block.stride);
            let mut ids: Vec<i32> = Vec::with_capacity(corners);
            let mut missing_corner = false;
            for k in 0..corners {
                let Some(&raw) = block.connectivity.get(base + k) else {
                    missing_corner = true;
                    break;
                };
                ids.push(resolve_id(&mut rep, raw));
            }
            if missing_corner || ids.iter().any(|&id| node_index.get(id).is_none()) {
                refused.push(RefusedCell {
                    kind,
                    id: cand.id,
                    reason: "a corner node is missing".to_string(),
                });
                continue;
            }
            // Shortest edge; survivor is the lower id.
            let mut p = ids[0];
            let mut q = ids.get(1).copied().unwrap_or(p);
            let mut best = f64::INFINITY;
            for i in 0..ids.len() {
                let a = coord_of(&node_index, &self.coords, ids[i])
                    .unwrap_or([f64::NAN; 3]);
                for j in (i + 1)..ids.len() {
                    let b = coord_of(&node_index, &self.coords, ids[j])
                        .unwrap_or([f64::NAN; 3]);
                    let d = norm(sub(a, b));
                    if d < best {
                        best = d;
                        p = ids[i];
                        q = ids[j];
                    }
                }
            }
            let survivor = p.min(q);
            let loser = p.max(q);

            // Sharers of either endpoint through current representatives.
            let mut sharers: Vec<u64> = Vec::new();
            let mut seen_sharers: FxHashSet<u64> = FxHashSet::default();
            for n in [
                resolve_id(&mut rep, survivor),
                resolve_id(&mut rep, loser),
            ] {
                for &r in adjacency.get_refs(n) {
                    if consumed.contains(&r) {
                        continue;
                    }
                    if seen_sharers.insert(r) {
                        sharers.push(r);
                    }
                }
            }

            let mut refusal: Option<String> = None;
            for &ref_key in &sharers {
                if ref_key == cand_key {
                    continue;
                }
                let ref_block = (ref_key >> 32) as usize;
                let ref_index = (ref_key as u32) as usize;
                let b = &self.blocks[ref_block];
                if !is_linear_type(b.vtk_type) {
                    let label = if b.name.is_empty() {
                        &b.kind
                    } else {
                        &b.name
                    };
                    refusal = Some(format!("touches a non-linear {} cell", label));
                    break;
                }
                let dec = decomposition(b.vtk_type.unwrap_or(-1));
                let n = if dec.corners > 0 {
                    dec.corners.min(b.stride)
                } else {
                    b.stride
                };
                let ref_base = ref_index.saturating_mul(b.stride);
                let mut before_ids: Vec<i32> = Vec::with_capacity(n);
                for k in 0..n {
                    let raw = working[ref_block]
                        .get(ref_base + k)
                        .copied()
                        .unwrap_or(0);
                    before_ids.push(resolve_id(&mut rep, raw));
                }
                let after_ids: Vec<i32> = before_ids
                    .iter()
                    .map(|&id| {
                        let r = resolve_id(&mut rep, id);
                        if r == loser { survivor } else { r }
                    })
                    .collect();
                let before_unique: FxHashSet<i32> =
                    before_ids.iter().copied().collect();
                let after_unique: FxHashSet<i32> =
                    after_ids.iter().copied().collect();
                if after_unique.len() < after_ids.len()
                    && before_unique.len() == before_ids.len()
                {
                    refusal = Some(format!(
                        "would degenerate neighbour {} {}",
                        b.kind,
                        b.entity_ids.get(ref_index).copied().unwrap_or(0)
                    ));
                    break;
                }
                let before_pts: Vec<Vec3> = before_ids
                    .iter()
                    .map(|&id| {
                        coord_of(&node_index, &self.coords, id)
                            .unwrap_or([f64::NAN; 3])
                    })
                    .collect();
                let after_pts: Vec<Vec3> = after_ids
                    .iter()
                    .map(|&id| {
                        coord_of(&node_index, &self.coords, id)
                            .unwrap_or([f64::NAN; 3])
                    })
                    .collect();
                let om_before = oriented_measures(b.vtk_type, &before_pts);
                let om_after = oriented_measures(b.vtk_type, &after_pts);
                let (Some(om_before), Some(om_after)) = (om_before, om_after) else {
                    continue;
                };
                let mut before_mags: Vec<f64> = Vec::new();
                for &v in &om_before.volumes {
                    before_mags.push(v.abs());
                }
                for &nrm in &om_before.normals {
                    before_mags.push(norm(nrm));
                }
                let mut l = 0.0f64;
                let mut has_nan = false;
                for i in 0..before_pts.len() {
                    for j in (i + 1)..before_pts.len() {
                        let d = norm(sub(before_pts[i], before_pts[j]));
                        if d.is_nan() {
                            has_nan = true;
                        } else if d > l {
                            l = d;
                        }
                    }
                }
                let l = if has_nan { f64::NAN } else { l };
                let max_l = if l.is_nan() {
                    f64::NAN
                } else if l > 1e-300 {
                    l
                } else {
                    1e-300
                };
                let exponent = if !om_before.volumes.is_empty() { 3 } else { 2 };
                let eps = 1e-12 * max_l.powi(exponent);
                if before_mags.is_empty() || !before_mags.iter().all(|&m| m > eps) {
                    continue;
                }
                if !om_before.volumes.is_empty() {
                    let mut bad = false;
                    for (i, &v) in om_after.volumes.iter().enumerate() {
                        let bv = om_before
                            .volumes
                            .get(i)
                            .copied()
                            .unwrap_or(f64::NAN);
                        if v.abs() <= eps || v * bv < 0.0 {
                            bad = true;
                            break;
                        }
                    }
                    if bad {
                        refusal = Some(format!(
                            "would invert neighbour {} {}",
                            b.kind,
                            b.entity_ids.get(ref_index).copied().unwrap_or(0)
                        ));
                        break;
                    }
                } else {
                    let mut bad = false;
                    for (i, &nrm) in om_after.normals.iter().enumerate() {
                        let nb = om_before
                            .normals
                            .get(i)
                            .copied()
                            .unwrap_or([f64::NAN; 3]);
                        if norm(nrm) <= eps || dot(nrm, nb) < 0.0 {
                            bad = true;
                            break;
                        }
                    }
                    if bad {
                        refusal = Some(format!(
                            "would fold neighbour {} {}",
                            b.kind,
                            b.entity_ids.get(ref_index).copied().unwrap_or(0)
                        ));
                        break;
                    }
                }
            }
            if let Some(reason) = refusal {
                refused.push(RefusedCell {
                    kind,
                    id: cand.id,
                    reason,
                });
                continue;
            }

            // Accept: remap loser in every sharer, union adjacency, retire cell.
            for &ref_key in &sharers {
                let ref_block = (ref_key >> 32) as usize;
                let ref_index = (ref_key as u32) as usize;
                let stride = self.blocks[ref_block].stride;
                let ref_base = ref_index.saturating_mul(stride);
                for k in 0..stride {
                    let pos = ref_base + k;
                    let Some(&raw) = working[ref_block].get(pos) else {
                        continue;
                    };
                    let r = resolve_id(&mut rep, raw);
                    if r == loser {
                        working[ref_block][pos] = survivor;
                    }
                }
            }
            rep.insert(loser, survivor);
            adjacency.union_loser(survivor, loser);
            consumed.insert(cand_key);
            collapsed.push(CollapsedCell {
                block: cand.block,
                index: cand.index,
                id: cand.id,
            });
        }

        // Final representative map over the original node list (for the host's
        // applyNodeMergeMap tail) and the merged count used by that early-out.
        let mut rep_from: Vec<i32> = Vec::new();
        let mut rep_to: Vec<i32> = Vec::new();
        let mut unique_resolved: FxHashSet<i32> = FxHashSet::default();
        for &id in &self.node_ids {
            let r = resolve_id(&mut rep, id);
            unique_resolved.insert(r);
            if r != id {
                rep_from.push(id);
                rep_to.push(r);
            }
        }
        let merged = self.node_count as i64 - unique_resolved.len() as i64;

        // ---- model tail: drop collapsed cells, slice fields, apply merge map ---
        let mut drop_by_kind: FxHashMap<String, FxHashSet<i32>> = FxHashMap::default();
        for c in &collapsed {
            drop_by_kind
                .entry(self.blocks[c.block].kind.clone())
                .or_default()
                .insert(c.id);
        }
        let is_merge = merged != 0;

        // Blocks: drop consumed cells in kinds that had collapses, slice fields
        // and rewire connectivity to surviving representatives on a merge.
        let block_count = self.blocks.len();
        let mut out_block_modes = vec![0u8; block_count]; // 0 dropped, 1 passthrough, 2 sliced
        let mut out_block_counts = vec![0usize; block_count];
        let mut out_block_entity_ids: Vec<Vec<i32>> = vec![Vec::new(); block_count];
        let mut out_block_property_ids: Vec<Vec<i32>> = vec![Vec::new(); block_count];
        let mut out_connectivities: Vec<Vec<i32>> = vec![Vec::new(); block_count];
        for bi in 0..block_count {
            let block_kind = self.blocks[bi].kind.clone();
            let block_count_cells = self.blocks[bi].count;
            let stride = self.blocks[bi].stride;
            let has_prop = self.blocks[bi].has_prop;
            if let Some(drop) = drop_by_kind.get(&block_kind).cloned() {
                let mut keep: FxHashSet<i32> = FxHashSet::default();
                for c in 0..block_count_cells {
                    let key = ((bi as u64) << 32) | (c as u64);
                    let id = self.blocks[bi]
                        .entity_ids
                        .get(c)
                        .copied()
                        .unwrap_or(0);
                    if consumed.contains(&key) && drop.contains(&id) {
                        continue;
                    }
                    keep.insert(id);
                }
                let mut rows: Vec<usize> = Vec::new();
                for i in 0..block_count_cells {
                    let id = self.blocks[bi]
                        .entity_ids
                        .get(i)
                        .copied()
                        .unwrap_or(0);
                    if keep.contains(&id) {
                        rows.push(i);
                    }
                }
                if rows.is_empty() {
                    out_block_modes[bi] = 0;
                    continue;
                }
                let mut eids = Vec::with_capacity(rows.len());
                let mut props = if has_prop {
                    Vec::with_capacity(rows.len())
                } else {
                    Vec::new()
                };
                let mut conn = Vec::with_capacity(rows.len().saturating_mul(stride));
                for &src in &rows {
                    eids.push(
                        self.blocks[bi]
                            .entity_ids
                            .get(src)
                            .copied()
                            .unwrap_or(0),
                    );
                    if has_prop {
                        props.push(
                            self.blocks[bi]
                                .property_ids
                                .get(src)
                                .copied()
                                .unwrap_or(0),
                        );
                    }
                    let base = src.saturating_mul(stride);
                    for k in 0..stride {
                        conn.push(
                            working[bi]
                                .get(base + k)
                                .copied()
                                .unwrap_or(0),
                        );
                    }
                }
                if is_merge {
                    for v in &mut conn {
                        *v = resolve_id(&mut rep, *v);
                    }
                }
                out_block_modes[bi] = 2;
                out_block_counts[bi] = rows.len();
                out_block_entity_ids[bi] = eids;
                out_block_property_ids[bi] = props;
                out_connectivities[bi] = conn;
            } else {
                let mut conn = std::mem::take(&mut working[bi]);
                if is_merge {
                    for v in &mut conn {
                        *v = resolve_id(&mut rep, *v);
                    }
                }
                out_block_modes[bi] = 1;
                out_block_counts[bi] = block_count_cells;
                out_connectivities[bi] = conn;
            }
        }

        // Fields:
        //   0 = leave original object untouched (Nodal, no merge),
        //   1 = sliced Elemental/Conditional field,
        //   2 = merged Nodal field,
        //   3 = dropped field.
        let field_count = self.fields.len();
        let mut out_field_modes = vec![3u8; field_count];
        let mut out_fields: Vec<Option<OutField>> = (0..field_count).map(|_| None).collect();
        for (fi, field) in self.fields.iter().enumerate() {
            if field.kind == 0 {
                if !is_merge {
                    out_field_modes[fi] = 0;
                    continue;
                }
                let comps = field.components;
                let mut order: Vec<i32> = Vec::new();
                let mut entry_index: FxHashMap<i32, usize> = FxHashMap::default();
                let mut vals_out: Vec<Vec<f64>> = Vec::new();
                let mut fixed_out: Vec<u8> = Vec::new();
                for i in 0..field.ids.len() {
                    let orig = field.ids.get(i).copied().unwrap_or(0);
                    let r = resolve_id(&mut rep, orig);
                    let mut vals = Vec::with_capacity(comps);
                    for k in 0..comps {
                        vals.push(
                            field
                                .values
                                .get(i * comps + k)
                                .copied()
                                .unwrap_or(0.0),
                        );
                    }
                    let fx = field
                        .fixed
                        .as_ref()
                        .map(|arr| arr.get(i).copied().unwrap_or(0));
                    let update = r == orig || !entry_index.contains_key(&r);
                    if update {
                        if let Some(&idx) = entry_index.get(&r) {
                            vals_out[idx] = vals;
                            if field.fixed.is_some() {
                                fixed_out[idx] = fx.unwrap_or(0);
                            }
                        } else {
                            let idx = order.len();
                            entry_index.insert(r, idx);
                            order.push(r);
                            vals_out.push(vals);
                            if field.fixed.is_some() {
                                fixed_out.push(fx.unwrap_or(0));
                            }
                        }
                    }
                }
                let mut ids_out = Vec::with_capacity(order.len());
                let mut values_out = Vec::with_capacity(order.len().saturating_mul(comps));
                for (idx, &id) in order.iter().enumerate() {
                    ids_out.push(id);
                    values_out.extend_from_slice(&vals_out[idx]);
                }
                out_field_modes[fi] = 2;
                out_fields[fi] = Some(OutField {
                    ids: ids_out,
                    values: values_out,
                    fixed: if field.fixed.is_some() {
                        Some(fixed_out)
                    } else {
                        None
                    },
                });
            } else {
                let drop = if field.kind == 1 {
                    drop_by_kind.get("Elements")
                } else {
                    drop_by_kind.get("Conditions")
                };
                let mut rows: Vec<usize> = Vec::new();
                for i in 0..field.ids.len() {
                    let id = field.ids.get(i).copied().unwrap_or(0);
                    let dropped = drop.map(|d| d.contains(&id)).unwrap_or(false);
                    if !dropped {
                        rows.push(i);
                    }
                }
                if rows.is_empty() {
                    out_field_modes[fi] = 3;
                    continue;
                }
                out_field_modes[fi] = 1;
                out_fields[fi] = Some(slice_field_rows(field, &rows));
            }
        }

        // Constraints follow the merge map; self-referential rows are dropped.
        let mut constraints_out: Option<Vec<Value>> = None;
        let mut constraints_dropped = 0i64;
        if is_merge && self.has_constraints {
            let (kept, dropped) =
                map_and_prune_constraints(&self.constraints_json, &mut rep);
            constraints_out = kept;
            constraints_dropped = dropped;
        }
        self.has_constraints_out = constraints_out.is_some();
        self.out_constraints_json = match &constraints_out {
            Some(blocks) => serde_json::to_string(&Value::Array(blocks.clone()))
                .unwrap_or_else(|_| "null".to_string()),
            None => "null".to_string(),
        };

        // SubModelPart node lists follow the merge map; constraint ids are
        // pruned only when a constraint row was actually dropped.
        let part_count = self.parts.len();
        let mut out_part_node_ids: Vec<Vec<i32>> = vec![Vec::new(); part_count];
        let mut out_part_constraint_ids: Vec<Vec<i32>> = vec![Vec::new(); part_count];
        if is_merge {
            let mut defined_keep: Option<FxHashSet<i32>> = None;
            if constraints_dropped > 0 {
                let mut keep = FxHashSet::default();
                if let Some(blocks) = &constraints_out {
                    for block in blocks {
                        if let Some(rows) = block.get("rows").and_then(|v| v.as_array()) {
                            for row in rows {
                                if row.get("kind").and_then(|v| v.as_str()) == Some("linear") {
                                    if let Some(id) = row.get("id").and_then(value_to_i64) {
                                        if let Ok(id32) = i32::try_from(id) {
                                            keep.insert(id32);
                                        }
                                    }
                                }
                            }
                        }
                    }
                }
                defined_keep = Some(keep);
            }
            for (pi, part) in self.parts.iter().enumerate() {
                let mut seen: FxHashSet<i32> = FxHashSet::default();
                let mut ids = Vec::new();
                for &id in &part.node_ids {
                    let r = resolve_id(&mut rep, id);
                    if seen.insert(r) {
                        ids.push(r);
                    }
                }
                let cids = match &defined_keep {
                    Some(keep) => part
                        .constraint_ids
                        .iter()
                        .copied()
                        .filter(|id| keep.contains(id))
                        .collect(),
                    None => part.constraint_ids.clone(),
                };
                out_part_node_ids[pi] = ids;
                out_part_constraint_ids[pi] = cids;
            }
        }

        // Surviving nodes, coordinates and bounds when a merge happened.
        let mut out_node_ids: Vec<i32> = Vec::new();
        let mut out_coords: Vec<f32> = Vec::new();
        let mut bounds_min = [f64::INFINITY; 3];
        let mut bounds_max = [f64::NEG_INFINITY; 3];
        if is_merge {
            let mut is_survivor: FxHashSet<i32> = FxHashSet::default();
            for i in 0..self.node_count {
                let Some(&id) = self.node_ids.get(i) else {
                    continue;
                };
                let r = resolve_id(&mut rep, id);
                if r == id && is_survivor.insert(id) {
                    out_node_ids.push(id);
                    let row = node_index.get(id).map(|r| r as usize);
                    for k in 0..3 {
                        let v = row
                            .and_then(|r| self.coords.get(r * 3 + k).copied())
                            .map(|x| x as f64)
                            .unwrap_or(f64::NAN);
                        out_coords.push(v as f32);
                        if v < bounds_min[k] {
                            bounds_min[k] = v;
                        }
                        if v > bounds_max[k] {
                            bounds_max[k] = v;
                        }
                    }
                }
            }
        }

        let collapsed_json: Vec<serde_json::Value> = collapsed
            .iter()
            .map(|c| {
                json!({
                    "kind": self.blocks[c.block].kind,
                    "id": c.id,
                    "block": c.block,
                    "index": c.index,
                })
            })
            .collect();
        let refused_json: Vec<serde_json::Value> = refused
            .iter()
            .map(|r| {
                json!({
                    "kind": r.kind,
                    "id": r.id,
                    "reason": r.reason,
                })
            })
            .collect();
        self.report_json = json!({
            "medianVolume": median_volume,
            "medianArea": median_area,
            "collapsed": collapsed_json,
            "refused": refused_json,
            "merged": merged,
            "blockModes": out_block_modes,
            "blockCounts": out_block_counts,
            "fieldModes": out_field_modes,
            "constraintsDropped": constraints_dropped,
            "hasConstraintsOut": self.has_constraints_out,
        })
        .to_string();
        self.out_connectivities = out_connectivities;
        self.out_block_entity_ids = out_block_entity_ids;
        self.out_block_property_ids = out_block_property_ids;
        self.out_block_modes = out_block_modes;
        self.out_block_counts = out_block_counts;
        self.out_field_modes = out_field_modes;
        self.out_fields = out_fields;
        self.out_part_node_ids = out_part_node_ids;
        self.out_part_constraint_ids = out_part_constraint_ids;
        self.out_node_ids = out_node_ids;
        self.out_coords = out_coords;
        self.out_bounds_min = bounds_min;
        self.out_bounds_max = bounds_max;
        self.rep_from = rep_from;
        self.rep_to = rep_to;
    }

    #[wasm_bindgen(js_name = resultJson)]
    pub fn result_json(&self) -> String {
        self.report_json.clone()
    }

    #[wasm_bindgen(js_name = blockConnectivity)]
    pub fn block_connectivity(&self, index: usize) -> js_sys::Int32Array {
        js_sys::Int32Array::from(
            self.out_connectivities
                .get(index)
                .map(|v| v.as_slice())
                .unwrap_or(&[]),
        )
    }

    #[wasm_bindgen(js_name = repFrom)]
    pub fn rep_from(&self) -> js_sys::Int32Array {
        js_sys::Int32Array::from(self.rep_from.as_slice())
    }

    #[wasm_bindgen(js_name = repTo)]
    pub fn rep_to(&self) -> js_sys::Int32Array {
        js_sys::Int32Array::from(self.rep_to.as_slice())
    }

    #[wasm_bindgen(js_name = blockEntityIds)]
    pub fn block_entity_ids(&self, index: usize) -> js_sys::Int32Array {
        js_sys::Int32Array::from(
            self.out_block_entity_ids
                .get(index)
                .map(|v| v.as_slice())
                .unwrap_or(&[]),
        )
    }

    #[wasm_bindgen(js_name = blockPropertyIds)]
    pub fn block_property_ids(&self, index: usize) -> js_sys::Int32Array {
        js_sys::Int32Array::from(
            self.out_block_property_ids
                .get(index)
                .map(|v| v.as_slice())
                .unwrap_or(&[]),
        )
    }

    #[wasm_bindgen(js_name = fieldIds)]
    pub fn field_ids(&self, index: usize) -> js_sys::Int32Array {
        js_sys::Int32Array::from(
            self.out_fields
                .get(index)
                .and_then(|f| f.as_ref())
                .map(|f| f.ids.as_slice())
                .unwrap_or(&[]),
        )
    }

    #[wasm_bindgen(js_name = fieldValues)]
    pub fn field_values(&self, index: usize) -> js_sys::Float64Array {
        js_sys::Float64Array::from(
            self.out_fields
                .get(index)
                .and_then(|f| f.as_ref())
                .map(|f| f.values.as_slice())
                .unwrap_or(&[]),
        )
    }

    #[wasm_bindgen(js_name = fieldFixed)]
    pub fn field_fixed(&self, index: usize) -> js_sys::Uint8Array {
        js_sys::Uint8Array::from(
            self.out_fields
                .get(index)
                .and_then(|f| f.as_ref())
                .and_then(|f| f.fixed.as_ref())
                .map(|v| v.as_slice())
                .unwrap_or(&[]),
        )
    }

    #[wasm_bindgen(js_name = constraintsJson)]
    pub fn constraints_json(&self) -> String {
        self.out_constraints_json.clone()
    }

    #[wasm_bindgen(js_name = partNodeIds)]
    pub fn part_node_ids(&self, index: usize) -> js_sys::Int32Array {
        js_sys::Int32Array::from(
            self.out_part_node_ids
                .get(index)
                .map(|v| v.as_slice())
                .unwrap_or(&[]),
        )
    }

    #[wasm_bindgen(js_name = partConstraintIds)]
    pub fn part_constraint_ids(&self, index: usize) -> js_sys::Int32Array {
        js_sys::Int32Array::from(
            self.out_part_constraint_ids
                .get(index)
                .map(|v| v.as_slice())
                .unwrap_or(&[]),
        )
    }

    #[wasm_bindgen(js_name = nodeIds)]
    pub fn node_ids(&self) -> js_sys::Int32Array {
        js_sys::Int32Array::from(self.out_node_ids.as_slice())
    }

    #[wasm_bindgen(js_name = coords)]
    pub fn coords(&self) -> js_sys::Float32Array {
        js_sys::Float32Array::from(self.out_coords.as_slice())
    }

    #[wasm_bindgen(js_name = boundsMin)]
    pub fn bounds_min(&self) -> js_sys::Float64Array {
        js_sys::Float64Array::from(self.out_bounds_min.as_slice())
    }

    #[wasm_bindgen(js_name = boundsMax)]
    pub fn bounds_max(&self) -> js_sys::Float64Array {
        js_sys::Float64Array::from(self.out_bounds_max.as_slice())
    }
}

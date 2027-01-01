//! Boundary/exterior quadrature and flow-balance section kernels, mirroring
//! `boundaryQuadrature`, `exteriorQuadrature` and the numeric section core of
//! `flowBalance` in `src/parser/flowBalance.ts`.

use kkss_common::jsmath::hypot3_plain as hypot3;
use crate::mesh_edit::{edit_api, parse_json, CellBlock, EntityPart};
use kkss_common::cells::nodes::point_at;
use wasm_bindgen::prelude::*;
use crate::fxhash::{FxHashMap, FxHashSet, NodeIndex};

type V3 = [f64; 3];

#[derive(Clone, Copy, PartialEq, Eq)]
enum Cat {
    Point,
    Line,
    Surface,
    Volume,
    Unknown,
}

fn cell_category(vtk: Option<i32>) -> Cat {
    match vtk {
        Some(1) => Cat::Point,
        Some(3) | Some(21) => Cat::Line,
        Some(5) | Some(22) | Some(9) | Some(23) | Some(28) => Cat::Surface,
        Some(10) | Some(24) | Some(12) | Some(25) | Some(29)
        | Some(13) | Some(26) | Some(14) | Some(27) | Some(42) => Cat::Volume,
        _ => Cat::Unknown,
    }
}

fn corner_count(vtk: Option<i32>) -> usize {
    match vtk {
        Some(1) => 1,
        Some(3) | Some(21) => 2,
        Some(5) | Some(22) => 3,
        Some(9) | Some(23) | Some(28) => 4,
        Some(10) | Some(24) => 4,
        Some(14) | Some(27) => 5,
        Some(13) | Some(26) => 6,
        Some(12) | Some(25) | Some(29) => 8,
        _ => 0,
    }
}

fn volume_faces(vtk: Option<i32>) -> Option<Vec<Vec<usize>>> {
    match vtk {
        Some(10) | Some(24) => Some(vec![
            vec![0, 1, 2], vec![0, 3, 1], vec![0, 2, 3], vec![1, 3, 2],
        ]),
        Some(12) | Some(25) | Some(29) => Some(vec![
            vec![0, 1, 2, 3], vec![4, 7, 6, 5], vec![0, 4, 5, 1],
            vec![1, 5, 6, 2], vec![2, 6, 7, 3], vec![3, 7, 4, 0],
        ]),
        Some(13) | Some(26) => Some(vec![
            vec![0, 1, 2], vec![3, 5, 4], vec![0, 3, 4, 1],
            vec![1, 4, 5, 2], vec![2, 5, 3, 0],
        ]),
        Some(14) | Some(27) => Some(vec![
            vec![0, 3, 2, 1], vec![0, 1, 4], vec![1, 2, 4],
            vec![2, 3, 4], vec![3, 0, 4],
        ]),
        _ => None,
    }
}

fn line_edges(corners: usize) -> Vec<Vec<usize>> {
    if corners == 0 { return Vec::new(); }
    (0..corners).map(|i| vec![i, (i + 1) % corners]).collect()
}

fn push_unique(v: &mut Vec<String>, s: &str) {
    if !v.iter().any(|x| x == s) { v.push(s.to_string()); }
}

#[derive(Clone, Hash, PartialEq, Eq)]
struct FaceKey {
    len: u8,
    ids: [u32; 4],
    extra: Vec<u32>,
}

fn make_key(corners: &[u32]) -> FaceKey {
    let n = corners.len();
    let mut ids = [0u32; 4];
    // Faces from cell tables have at most 4 corners; those of polyhedra may have more.
    let mut extra = Vec::new();
    if n <= 4 {
        ids[..n].copy_from_slice(corners);
        ids[..n].sort_unstable();
    } else {
        extra = corners.to_vec();
        extra.sort_unstable();
        ids.copy_from_slice(&extra[..4]);
    }
    FaceKey { len: n as u8, ids, extra }
}

impl CellBlock {
    fn corners(&self) -> usize {
        match corner_count(self.vtk_cell_type) {
            0 => self.stride,
            n => n.min(self.stride),
        }
    }

    /// Faces of a volume cell or edges of a surface cell, as corner positions.
    fn sides(&self, volume: bool) -> Option<Vec<Vec<usize>>> {
        if volume { volume_faces(self.vtk_cell_type) } else { Some(line_edges(self.corners())) }
    }
}

struct BlockRec {
    meta: CellBlock,
    entity_ids: Vec<i32>,
    connectivity: Vec<i32>,
}

struct FieldRec {
    components: usize,
    values: Vec<f64>,
    rows: NodeIndex,
}

struct PolyData {
    count: usize,
    nodes: Vec<i32>,
    face_offsets: Vec<i32>,
    cell_offsets: Vec<i32>,
    child_offsets: Vec<i32>,
    child_ids: Vec<i32>,
}

struct FlowModel {
    node_ids: Vec<i32>,
    coords: Vec<f32>,
    node_index: NodeIndex,
    blocks_meta: Vec<CellBlock>,
    blocks: Vec<BlockRec>,
    parts: Vec<EntityPart>,
    v_field: Option<FieldRec>,
    p_field: Option<FieldRec>,
    poly: Option<PolyData>,
}

impl BlockRec {
    fn id(&self, c: usize) -> i32 {
        self.entity_ids.get(c).copied().unwrap_or(0)
    }
}

impl FlowModel {
    fn coord(&self, idx: u32) -> V3 {
        point_at(&self.coords, idx as usize)
    }

    /// The node rows of cell `c`, or `None` when a corner has no node.
    fn corners_of(&self, block: &BlockRec, c: usize) -> Option<Vec<u32>> {
        let start = c * block.meta.stride;
        let nodes = block.connectivity.get(start..start + block.meta.corners())?;
        nodes.iter().map(|&id| self.node_index.get(id)).collect()
    }

    fn centroid(&self, corners: &[u32]) -> V3 {
        let mut sum = [0.0f64; 3];
        for &p in corners {
            let q = self.coord(p);
            for d in 0..3 { sum[d] += q[d]; }
        }
        sum.map(|v| v / corners.len() as f64)
    }

    fn node_id(&self, idx: u32) -> i32 {
        self.node_ids.get(idx as usize).copied().unwrap_or(0)
    }

    fn find_part(&self, path: &str) -> Option<usize> {
        self.parts.iter().position(|p| p.path == path)
    }

    fn collect_part_ids(&self, idx: usize, kind: u8, set: &mut FxHashSet<i32>) {
        let p = &self.parts[idx];
        let own = if kind == 0 { &p.elements } else { &p.conditions };
        for &id in own { set.insert(id); }
        for &child in &p.children {
            self.collect_part_ids(child, kind, set);
        }
    }

    fn has_volume(&self) -> bool {
        self.blocks_meta.iter().any(|b| b.kind == 0 && cell_category(b.vtk_cell_type) == Cat::Volume)
    }

    fn facets_of(&self, ids: &FxHashSet<i32>) -> (Vec<Facet>, Option<Cat>, Vec<String>) {
        let mut facets = Vec::new();
        let mut category: Option<Cat> = None;
        let mut higher_order: Vec<String> = Vec::new();
        for block in &self.blocks {
            if block.meta.kind != 1 { continue; } // Conditions
            let cat = cell_category(block.meta.vtk_cell_type);
            if cat != Cat::Surface && cat != Cat::Line { continue; }
            for c in 0..block.meta.count {
                let id = block.id(c);
                if !ids.contains(&id) { continue; }
                if block.meta.stride > block.meta.corners() {
                    push_unique(&mut higher_order, &block.meta.name);
                }
                let Some(corners) = self.corners_of(block, c) else { continue; };
                facets.push(Facet { corners, condition_id: id, label: None, shared_outside: false });
                if category.is_none() { category = Some(cat); }
            }
        }
        (facets, category, higher_order)
    }

    fn adjacency(&self, wanted: &FxHashSet<FaceKey>, category: Cat) -> FxHashMap<FaceKey, Adjacency> {
        let mut out: FxHashMap<FaceKey, Adjacency> = FxHashMap::default();
        let want = if category == Cat::Surface { Cat::Volume } else { Cat::Surface };
        for block in &self.blocks {
            if block.meta.kind != 0 { continue; }
            if cell_category(block.meta.vtk_cell_type) != want { continue; }
            let Some(sides) = block.meta.sides(category == Cat::Surface) else { continue; };
            for c in 0..block.meta.count {
                let Some(corners) = self.corners_of(block, c) else { continue; };
                for side in &sides {
                    let mut nodes = [0u32; 4];
                    let key = make_key(pick(&corners, side, &mut nodes));
                    if !wanted.contains(&key) { continue; }
                    out.entry(key).and_modify(|hit| hit.count += 1).or_insert_with(|| Adjacency {
                        count: 1,
                        centroid: self.centroid(&corners),
                        owner_corners: corners.clone(),
                    });
                }
            }
        }
        out
    }

    fn lookup_field_like(&self, field: &FieldRec, node_index: u32, out: &mut [f64; 3]) -> bool {
        let Some(nid) = self.node_ids.get(node_index as usize).copied() else { return false; };
        let Some(row) = field.rows.get(nid) else { return false; };
        let row = row as usize;
        let w = field.components;
        for k in 0..w {
            let v = field.values.get(row * w + k).copied().unwrap_or(f64::NAN);
            if !v.is_finite() { return false; }
            if k < 3 { out[k] = v; }
        }
        true
    }
}

/// The corners a cell side is made of.
fn pick<'a>(corners: &[u32], side: &[usize], nodes: &'a mut [u32; 4]) -> &'a [u32] {
    for (n, &i) in nodes.iter_mut().zip(side) { *n = corners[i]; }
    &nodes[..side.len()]
}

/// The elements whose outer boundary is wanted: those in `ids`, or all of them.
/// A polyhedron stands in for the child elements it was split into.
struct Region<'a> {
    model: &'a FlowModel,
    volume: bool,
    poly: Option<&'a PolyData>,
    poly_children: FxHashSet<i32>,
    ids: Option<FxHashSet<i32>>,
}

#[derive(Default)]
struct RegionStats {
    cells: u64,
    poly_cells: u64,
    partial_polyhedra: u64,
    skipped: u64,
    higher_order: Vec<String>,
}

impl PolyData {
    /// The faces of polyhedron `p` and its corners in first-seen order, or `None`
    /// when a node is missing or there are fewer than 4 faces.
    fn cell(&self, p: usize, index: &NodeIndex) -> Option<(Vec<Vec<u32>>, Vec<u32>)> {
        let mut seen: FxHashSet<u32> = FxHashSet::default();
        let mut corners: Vec<u32> = Vec::new();
        let mut faces: Vec<Vec<u32>> = Vec::new();
        for f in range_of(&self.cell_offsets, p) {
            let mut face: Vec<u32> = Vec::new();
            for k in range_of(&self.face_offsets, f) {
                let node = index.get(self.nodes.get(k).copied().unwrap_or(0))?;
                face.push(node);
                if seen.insert(node) { corners.push(node); }
            }
            faces.push(face);
        }
        (faces.len() >= 4).then_some((faces, corners))
    }
}

fn range_of(offsets: &[i32], i: usize) -> std::ops::Range<usize> {
    let at = |i: usize| offsets.get(i).copied().unwrap_or(0) as usize;
    at(i)..at(i + 1)
}

impl Region<'_> {
    /// Calls `visit(cell corners, face corners)` for every face of the cells in the
    /// region, or outside it when `inside` is false. Only cells with missing nodes
    /// are counted outside.
    fn visit(&self, inside: bool, mut visit: impl FnMut(&[u32], &[u32])) -> RegionStats {
        let mut stats = RegionStats::default();
        let want = if self.volume { Cat::Volume } else { Cat::Surface };
        for block in self.model.blocks.iter().filter(|b| b.meta.kind == 0) {
            let category = cell_category(block.meta.vtk_cell_type);
            let sides = match category {
                _ if category == want => block.meta.sides(self.volume),
                Cat::Unknown => None,
                _ => continue,
            };
            let Some(sides) = sides else {
                if inside { stats.skipped += block.meta.count as u64; }
                continue;
            };
            if inside && block.meta.stride > block.meta.corners() {
                push_unique(&mut stats.higher_order, &block.meta.name);
            }
            for c in 0..block.meta.count {
                let id = block.id(c);
                if self.poly.is_some() && self.poly_children.contains(&id) { continue; }
                if self.ids.as_ref().is_some_and(|r| r.contains(&id) != inside) { continue; }
                let Some(corners) = self.model.corners_of(block, c) else {
                    stats.skipped += 1;
                    continue;
                };
                if inside { stats.cells += 1; }
                for side in &sides {
                    visit(&corners, pick(&corners, side, &mut [0u32; 4]));
                }
            }
        }
        let Some(t) = self.poly else { return stats; };
        for p in 0..t.count {
            let children = range_of(&t.child_offsets, p);
            let count = children.len();
            let mut members = count;
            if let Some(ids) = &self.ids {
                let child = |k: usize| t.child_ids.get(k).copied().unwrap_or(0);
                members = children.filter(|&k| ids.contains(&child(k))).count();
                if (members > 0) != inside { continue; }
            }
            if !inside {
                if let Some((faces, corners)) = t.cell(p, &self.model.node_index) {
                    for face in &faces { visit(&corners, face); }
                }
                continue;
            }
            if members > 0 && members < count { stats.partial_polyhedra += 1; }
            let Some((faces, corners)) = t.cell(p, &self.model.node_index) else {
                stats.skipped += 1;
                continue;
            };
            stats.cells += 1;
            stats.poly_cells += 1;
            for face in &faces { visit(&corners, face); }
        }
        stats
    }
}

#[derive(Clone)]
struct Facet {
    corners: Vec<u32>,
    condition_id: i32,
    label: Option<String>,
    shared_outside: bool,
}

#[derive(Clone)]
struct Adjacency {
    count: u32,
    centroid: V3,
    owner_corners: Vec<u32>,
}

fn owner_straddles(
    model: &FlowModel,
    owner_corners: &[u32],
    face_corners: &[u32],
    origin: V3,
    area_vector: V3,
    area: f64,
) -> bool {
    let n = [area_vector[0] / area, area_vector[1] / area, area_vector[2] / area];
    let mut min = [f64::INFINITY; 3];
    let mut max = [f64::NEG_INFINITY; 3];
    for &i in owner_corners {
        let q = model.coord(i);
        for d in 0..3 {
            if q[d] < min[d] { min[d] = q[d]; }
            if q[d] > max[d] { max[d] = q[d]; }
        }
    }
    let tol = 1e-9 * hypot3(max[0] - min[0], max[1] - min[1], max[2] - min[2]);
    let face: FxHashSet<u32> = face_corners.iter().copied().collect();
    let mut lo = f64::INFINITY;
    let mut hi = f64::NEG_INFINITY;
    for &i in owner_corners {
        if face.contains(&i) { continue; }
        let q = model.coord(i);
        let mut dist = 0.0f64;
        for d in 0..3 {
            dist += (q[d] - origin[d]) * n[d];
        }
        if dist < lo { lo = dist; }
        if dist > hi { hi = dist; }
    }
    lo < -tol && hi > tol
}

#[derive(Default)]
struct QuadResult {
    dimension: u32,
    measure: f64,
    excluded_measure: f64,
    incomplete: bool,
    warnings: Vec<String>,
    sample_condition_ids: Vec<i32>,
    sample_nodes: Vec<i32>,
    sample_shape: Vec<f64>,
    sample_positions: Vec<f64>,
    sample_normals: Vec<f64>,
    sample_weights: Vec<f64>,
}

fn sweep_value(revolve_about: Option<&str>, q: V3) -> f64 {
    if revolve_about.is_some() {
        2.0 * std::f64::consts::PI * if revolve_about == Some("x") { q[1].abs() } else { q[0].abs() }
    } else {
        1.0
    }
}

fn quadrature_from_facets(
    model: &FlowModel,
    facets: &[Facet],
    dimension: u32,
    orientation: Option<&str>,
    adj: Option<&FxHashMap<FaceKey, Adjacency>>,
    higher_order: &[String],
    missing_count: usize,
    revolve_about: Option<&str>,
    result: &mut QuadResult,
) -> Result<(), String> {
    result.dimension = dimension;
    result.incomplete = missing_count > 0;
    if missing_count > 0 {
        result.warnings.push(format!("{} requested Conditions are missing, unsupported or reference absent nodes; their measure cannot be computed.", missing_count));
    }
    for facet in facets {
        let name = facet.label.clone().unwrap_or_else(|| format!("Condition {}", facet.condition_id));
        if (dimension == 2) != (facet.corners.len() == 2) {
            return Err("A boundary region mixes line and surface Conditions; choose a single-dimensional boundary.".to_string());
        }
        let coords: Vec<V3> = facet.corners.iter().map(|&i| model.coord(i)).collect();
        let pieces: Vec<Vec<usize>> = if coords.len() == 2 {
            vec![vec![0, 1]]
        } else {
            let mut out = Vec::new();
            if coords.len() >= 3 {
                for i in 0..coords.len() - 2 {
                    out.push(vec![0, i + 1, i + 2]);
                }
            }
            out
        };
        for piece in pieces {
            let p: Vec<V3> = piece.iter().map(|&i| coords[i]).collect();
            if p.len() < 2 { continue; }
            let a = p[0];
            let b = p[1];
            let dx = b[0] - a[0];
            let dy = b[1] - a[1];
            let dz = b[2] - a[2];
            if piece.len() == 2 && (dz.abs() > 1e-10 || a[2].abs() > 1e-10 || b[2].abs() > 1e-10) {
                return Err("2D boundary integration requires an XY-plane mesh; tilted/axisymmetric boundaries are unsupported.".to_string());
            }
            let vector = if p.len() >= 3 {
                let c = p[2];
                [
                    0.5 * (dy * (c[2] - a[2]) - dz * (c[1] - a[1])),
                    0.5 * (dz * (c[0] - a[0]) - dx * (c[2] - a[2])),
                    0.5 * (dx * (c[1] - a[1]) - dy * (c[0] - a[0])),
                ]
            } else {
                [dy, -dx, 0.0]
            };
            let measure = hypot3(vector[0], vector[1], vector[2]);
            if !(measure > 0.0) || !measure.is_finite() {
                result.incomplete = true;
                result.warnings.push(format!("{}: degenerate/nonfinite boundary piece excluded.", name));
                continue;
            }
            if revolve_about.is_some() && piece.len() == 2 {
                let mid = [(a[0] + b[0]) / 2.0, (a[1] + b[1]) / 2.0, (a[2] + b[2]) / 2.0];
                result.measure += measure * sweep_value(revolve_about, mid);
            } else {
                result.measure += measure;
            }
            let mut sign = 1.0f64;
            if orientation == Some("outward") {
                let key = make_key(&facet.corners);
                let owner = adj.and_then(|m| m.get(&key));
                let bad = match owner {
                    Some(o) => o.count != 1,
                    None => true,
                };
                if bad {
                    result.excluded_measure += measure;
                    let reason = if facet.shared_outside {
                        "shared with an element outside the region (interface side is ambiguous)"
                    } else if owner.is_some() {
                        "internal interface"
                    } else {
                        "no adjacent volume/surface element"
                    };
                    result.warnings.push(format!("{}: {}; outward normal unavailable, excluded.", name, reason));
                    continue;
                }
                let owner = owner.unwrap();
                let reach = if !owner.owner_corners.is_empty() {
                    owner_straddles(model, &owner.owner_corners, &facet.corners, a, vector, measure)
                } else {
                    false
                };
                if reach {
                    result.excluded_measure += measure;
                    result.incomplete = true;
                    result.warnings.push(format!("{}: the owning element is non-convex about this face (its corners lie on both sides of the face plane); the centroid rule cannot choose the outward normal, excluded.", name));
                    continue;
                }
                let mut centre = [0.0f64; 3];
                for q in &p {
                    for d in 0..3 { centre[d] += q[d] / p.len() as f64; }
                }
                let mut away = 0.0f64;
                for d in 0..3 { away += (centre[d] - owner.centroid[d]) * vector[d]; }
                if away < 0.0 { sign = -1.0; }
            }
            let normal = [sign * vector[0] / measure, sign * vector[1] / measure, sign * vector[2] / measure];
            let g = 1.0 / 3.0f64.sqrt();
            let rules: Vec<Vec<f64>> = if p.len() >= 3 {
                vec![
                    vec![2.0 / 3.0, 1.0 / 6.0, 1.0 / 6.0],
                    vec![1.0 / 6.0, 2.0 / 3.0, 1.0 / 6.0],
                    vec![1.0 / 6.0, 1.0 / 6.0, 2.0 / 3.0],
                ]
            } else {
                vec![
                    vec![(1.0 - g) / 2.0, (1.0 + g) / 2.0],
                    vec![(1.0 + g) / 2.0, (1.0 - g) / 2.0],
                ]
            };
            for shape in &rules {
                let mut pos = [0.0f64; 3];
                for d in 0..3 {
                    let mut sum = 0.0f64;
                    for (i, q) in p.iter().enumerate() {
                        sum += q[d] * shape[i];
                    }
                    pos[d] = sum;
                }
                let weight = measure / rules.len() as f64
                    * if revolve_about.is_some() && piece.len() == 2 {
                        sweep_value(revolve_about, pos)
                    } else {
                        1.0
                    };
                result.sample_condition_ids.push(facet.condition_id);
                for &local_i in &piece {
                    let corner = facet.corners[local_i];
                    result.sample_nodes.push(model.node_id(corner));
                }
                result.sample_shape.extend_from_slice(shape);
                result.sample_positions.extend_from_slice(&pos);
                result.sample_normals.extend_from_slice(&normal);
                result.sample_weights.push(weight);
            }
        }
    }
    if !higher_order.is_empty() {
        result.warnings.push(format!("Higher-order boundaries {} integrated as linear corner skeletons, not full high-order FEM quadrature.", higher_order.join(", ")));
    }
    if facets.iter().any(|f| f.corners.len() > 3) {
        result.warnings.push("Polygon/quad boundaries use a piecewise-linear triangle fan, not bilinear/isoparametric quadrature; nonplanar faces are approximated.".to_string());
    }
    Ok(())
}

fn boundary_quadrature(model: &FlowModel, part_path: &str, orientation: Option<&str>, revolve_about: Option<&str>, result: &mut QuadResult) -> Result<(), String> {
    let Some(part_idx) = model.find_part(part_path) else {
        return Err(format!("No SubModelPart \"{}\".", part_path));
    };
    let mut requested = FxHashSet::default();
    model.collect_part_ids(part_idx, 1, &mut requested);
    let (facets, category, higher_order) = model.facets_of(&requested);
    let dimension: u32 = if category == Some(Cat::Surface) { 3 } else { 2 };
    let expected = if dimension == 3 { Cat::Surface } else { Cat::Line };
    if facets.is_empty() || category != Some(expected) {
        return Err(format!("Choose a SubModelPart containing {} Conditions; nodes alone do not define an integration boundary.", if dimension == 3 { "surface" } else { "line" }));
    }
    let adj = if orientation == Some("outward") {
        let mut wanted: FxHashSet<FaceKey> = FxHashSet::default();
        for f in &facets { wanted.insert(make_key(&f.corners)); }
        Some(model.adjacency(&wanted, category.unwrap()))
    } else {
        None
    };
    let present: FxHashSet<i32> = facets.iter().map(|f| f.condition_id).collect();
    let missing = requested.iter().filter(|id| !present.contains(id)).count();
    if revolve_about.is_some() && dimension != 2 {
        return Err("Revolved boundaries need line Conditions of a planar r-z mesh; a surface boundary cannot be revolved.".to_string());
    }
    quadrature_from_facets(model, &facets, dimension, orientation, adj.as_ref(), &higher_order, missing, revolve_about, result)
}

fn exterior_quadrature(
    model: &FlowModel,
    part_path: Option<&str>,
    include_interface: bool,
    result: &mut QuadResult,
) -> Result<(), String> {
    let ids: Option<FxHashSet<i32>> = if let Some(path) = part_path {
        let Some(part_idx) = model.find_part(path) else {
            return Err(format!("No SubModelPart \"{}\".", path));
        };
        let mut set = FxHashSet::default();
        model.collect_part_ids(part_idx, 0, &mut set);
        Some(set)
    } else {
        None
    };
    let volume = model.has_volume();
    let category = if volume { Cat::Surface } else { Cat::Line };
    let want_str = if volume { "volume" } else { "surface" };
    let poly = model.poly.as_ref().filter(|p| volume && p.count > 0);
    let poly_children = poly.iter().flat_map(|t| t.child_ids.iter().copied()).collect();
    let region = Region { model, volume, poly, poly_children, ids };
    let mut counts: FxHashMap<FaceKey, u32> = FxHashMap::default();
    let stats = region.visit(true, |_, face| *counts.entry(make_key(face)).or_insert(0) += 1);
    let mut skipped_cells = stats.skipped;
    let mut outside: FxHashSet<FaceKey> = FxHashSet::default();
    if region.ids.is_some() {
        let others = region.visit(false, |_, face| {
            let key = make_key(face);
            if counts.contains_key(&key) { outside.insert(key); }
        });
        skipped_cells += others.skipped;
    }
    let RegionStats { cells: region_cells, poly_cells, partial_polyhedra, higher_order, .. } = stats;
    if region_cells == 0 {
        let extra = if skipped_cells > 0 {
            format!(" {} Element(s) of unsupported type or with unresolved nodes were skipped.", skipped_cells)
        } else {
            String::new()
        };
        return Err(format!("The region has no {} Elements; exterior boundaries come from {} Elements.{}", want_str, want_str, extra));
    }
    let mut interior: u64 = 0;
    let mut non_manifold: u64 = 0;
    for &cnt in counts.values() {
        if cnt > 2 { non_manifold += 1; } else if cnt > 1 { interior += 1; }
    }
    // Emit unique boundary facets and their adjacency entries in cell/face order.
    let mut facets: Vec<Facet> = Vec::new();
    let mut adj: FxHashMap<FaceKey, Adjacency> = FxHashMap::default();
    let mut interface_faces: u64 = 0;
    region.visit(true, |corners, face| {
        let key = make_key(face);
        if counts.get(&key) != Some(&1) { return; }
        let shared = outside.contains(&key);
        if shared { interface_faces += 1; }
        let nodes: Vec<String> = face.iter().map(|&i| model.node_id(i).to_string()).collect();
        let side = if volume { "face" } else { "edge" };
        facets.push(Facet {
            corners: face.to_vec(),
            condition_id: -1,
            label: Some(format!("Exterior {side} (nodes {})", nodes.join(","))),
            shared_outside: shared && !include_interface,
        });
        adj.insert(key, Adjacency {
            count: if shared && !include_interface { 2 } else { 1 },
            centroid: model.centroid(corners),
            owner_corners: corners.to_vec(),
        });
    });
    if facets.is_empty() {
        return Err("The region has no exterior boundary (every face is shared between region elements).".to_string());
    }
    quadrature_from_facets(
        model,
        &facets,
        if volume { 3 } else { 2 },
        Some("outward"),
        Some(&adj),
        &higher_order,
        0,
        None,
        result,
    )?;
    if !higher_order.is_empty() {
        result.warnings.push(format!("Region Elements {} are higher-order: faces and Nodal field values use the corner skeleton (mid-side nodes are ignored).", higher_order.join(", ")));
    }
    if poly_cells > 0 {
        let child_len = poly.map(|t| t.child_ids.len()).unwrap_or(0);
        result.warnings.push(format!("Native polyhedral faces used for {} polyhedron cell(s) (their {} decomposed child tetrahedra were excluded from face counting).", poly_cells, child_len));
    }
    if partial_polyhedra > 0 {
        result.incomplete = true;
        result.warnings.push(format!("{} polyhedron cell(s) have only some child Elements in the region; they were treated as whole polyhedra inside the region.", partial_polyhedra));
    }
    if skipped_cells > 0 {
        result.incomplete = true;
        result.warnings.push(format!("{} Element(s) of unsupported type or with unresolved nodes were skipped; faces they own cannot be attributed, so the exterior boundary may be incomplete or include faces shared with them.", skipped_cells));
    }
    if non_manifold > 0 {
        result.incomplete = true;
        result.warnings.push(format!("{} face(s) are shared by three or more region Elements (non-manifold) and were excluded.", non_manifold));
    }
    if include_interface && interface_faces > 0 {
        result.warnings.push(format!("{} interface {} shared with an element outside the region were included on the region's own side (interface: \"region\"); the neighbour's side is not computed.", interface_faces, if category == Cat::Surface { "faces" } else { "edges" }));
    }
    let excluded: Vec<String> = result.warnings.iter().filter(|w| w.starts_with("Exterior ")).cloned().collect();
    result.warnings.retain(|w| !w.starts_with("Exterior "));
    if !excluded.is_empty() {
        result.warnings.push(format!("{} exterior {} shared with an element outside the region (or degenerate) were excluded; the interface side is not chosen silently. First: {}", excluded.len(), if category == Cat::Surface { "faces" } else { "edges" }, excluded[0]));
    }
    result.warnings.push(format!("Exterior boundary of {} {} element(s): {} faces owned once, {} interior faces skipped. Nodal fields only; no Conditions are read.", region_cells, want_str, facets.len(), interior));
    Ok(())
}

struct SectionMeta {
    part_path: String,
}

struct FlowSectionCore {
    facets: u64,
    area: f64,
    degenerate: u64,
    unoriented: u64,
    internal: u64,
    non_manifold: u64,
    flux_area: f64,
    flux_uncovered_area: f64,
    flux: Option<f64>,
    pressure_area: f64,
    pressure_uncovered_area: f64,
    mean_pressure: Option<f64>,
    higher_order: Vec<String>,
}

struct FlowCoreResult {
    dimension: u32,
    sections: Vec<FlowSectionCore>,
}

fn flow_balance_core(
    model: &FlowModel,
    orientation: &str,
    revolve_about: Option<&str>,
    sections_meta: &[SectionMeta],
) -> Result<FlowCoreResult, String> {
    struct Resolved {
        facets: Vec<Facet>,
        category: Option<Cat>,
        higher_order: Vec<String>,
    }
    let mut resolved: Vec<Resolved> = Vec::new();
    for s in sections_meta {
        let Some(part_idx) = model.find_part(&s.part_path) else {
            return Err(format!("No SubModelPart \"{}\".", s.part_path));
        };
        let mut requested = FxHashSet::default();
        model.collect_part_ids(part_idx, 1, &mut requested);
        let (facets, category, higher_order) = model.facets_of(&requested);
        resolved.push(Resolved { facets, category, higher_order });
    }
    let adj = if orientation == "outward" {
        let mut wanted: FxHashSet<FaceKey> = FxHashSet::default();
        let mut category: Option<Cat> = None;
        for r in &resolved {
            if category.is_none() { category = r.category; }
            for f in &r.facets { wanted.insert(make_key(&f.corners)); }
        }
        match category {
            Some(cat) if !wanted.is_empty() => Some(model.adjacency(&wanted, cat)),
            _ => None,
        }
    } else {
        None
    };
    let dimension: u32 = if model.has_volume() { 3 } else { 2 };
    let v_field = model.v_field.as_ref();
    let p_field = model.p_field.as_ref();
    let mut sections_out = Vec::new();
    for r in &resolved {
        let mut sec = FlowSectionCore {
            facets: r.facets.len() as u64,
            area: 0.0,
            degenerate: 0,
            unoriented: 0,
            internal: 0,
            non_manifold: 0,
            flux_area: 0.0,
            flux_uncovered_area: 0.0,
            flux: None,
            pressure_area: 0.0,
            pressure_uncovered_area: 0.0,
            mean_pressure: None,
            higher_order: r.higher_order.clone(),
        };
        let mut flux_sum = 0.0f64;
        let mut pressure_num = 0.0f64;
        for f in &r.facets {
            let c = &f.corners;
            if c.is_empty() { continue; }
            struct Piece { corners: Vec<u32>, area: V3, w: Option<[f64; 2]> }
            let mut pieces: Vec<Piece> = Vec::new();
            if c.len() == 2 {
                let p0 = model.coord(c[0]);
                let p1 = model.coord(c[1]);
                let dx = p1[0] - p0[0];
                let dy = p1[1] - p0[1];
                let mut w: Option<[f64; 2]> = None;
                if let Some(axis) = revolve_about {
                    let r_off = if axis == "x" { 1usize } else { 0usize };
                    let radius = |k: u32| -> f64 { model.coord(k)[r_off].abs() };
                    let g = 1.0 / 3.0f64.sqrt();
                    let ts = [(1.0 - g) / 2.0, (1.0 + g) / 2.0];
                    let ra = radius(c[0]);
                    let rb = radius(c[1]);
                    let r_at = |t: f64| -> f64 { ra + t * (rb - ra) };
                    let w0 = std::f64::consts::PI * ts.iter().map(|&t| r_at(t) * (1.0 - t)).sum::<f64>();
                    let w1 = std::f64::consts::PI * ts.iter().map(|&t| r_at(t) * t).sum::<f64>();
                    w = Some([w0, w1]);
                }
                pieces.push(Piece { corners: c.clone(), area: [dy, -dx, 0.0], w });
            } else {
                let p0 = model.coord(c[0]);
                for i in 1..c.len().saturating_sub(1) {
                    let pa = model.coord(c[i]);
                    let pb = model.coord(c[i + 1]);
                    let ux = pa[0] - p0[0];
                    let uy = pa[1] - p0[1];
                    let uz = pa[2] - p0[2];
                    let vx = pb[0] - p0[0];
                    let vy = pb[1] - p0[1];
                    let vz = pb[2] - p0[2];
                    pieces.push(Piece {
                        corners: vec![c[0], c[i], c[i + 1]],
                        area: [
                            0.5 * (uy * vz - uz * vy),
                            0.5 * (uz * vx - ux * vz),
                            0.5 * (ux * vy - uy * vx),
                        ],
                        w: None,
                    });
                }
            }
            let mut ax = 0.0f64;
            let mut ay = 0.0f64;
            let mut az = 0.0f64;
            for pc in &pieces {
                ax += pc.area[0]; ay += pc.area[1]; az += pc.area[2];
            }
            let total = hypot3(ax, ay, az);
            let mut facet_area = 0.0f64;
            for pc in &pieces {
                facet_area += hypot3(pc.area[0], pc.area[1], pc.area[2])
                    * if let Some(w) = pc.w { w[0] + w[1] } else { 1.0 };
            }
            if !(facet_area > 0.0) {
                sec.degenerate += 1;
                continue;
            }
            sec.area += facet_area;
            let mut sign = 1.0f64;
            if orientation == "outward" {
                let key = make_key(c);
                let a = adj.as_ref().and_then(|m| m.get(&key));
                let Some(a) = a else {
                    sec.unoriented += 1;
                    continue;
                };
                if a.count > 2 { sec.non_manifold += 1; continue; }
                if a.count > 1 { sec.internal += 1; continue; }
                let mut cx = 0.0f64;
                let mut cy = 0.0f64;
                let mut cz = 0.0f64;
                for &k in c {
                    let q = model.coord(k);
                    cx += q[0]; cy += q[1]; cz += q[2];
                }
                let n = c.len() as f64;
                let away = (cx / n - a.centroid[0]) * ax
                    + (cy / n - a.centroid[1]) * ay
                    + (cz / n - a.centroid[2]) * az;
                if total > 0.0 && away < 0.0 { sign = -1.0; }
            }
            if let Some(vf) = v_field {
                let mut ok = true;
                let mut flux = 0.0f64;
                'vpieces: for pc in &pieces {
                    let mut mean = [0.0f64; 3];
                    for (ci, &k) in pc.corners.iter().enumerate() {
                        let mut vbuf = [0.0f64; 3];
                        if !model.lookup_field_like(vf, k, &mut vbuf) { ok = false; break 'vpieces; }
                        let wk = if let Some(w) = pc.w { w[ci] } else { 1.0 / pc.corners.len() as f64 };
                        for d in 0..vf.components.min(3) { mean[d] += vbuf[d] * wk; }
                    }
                    flux += mean[0] * pc.area[0] + mean[1] * pc.area[1] + mean[2] * pc.area[2];
                }
                if ok {
                    flux_sum += sign * flux;
                    sec.flux_area += facet_area;
                } else {
                    sec.flux_uncovered_area += facet_area;
                }
            }
            if let Some(pf) = p_field {
                let mut ok = true;
                let mut num = 0.0f64;
                'ppieces: for pc in &pieces {
                    let mut mean = 0.0f64;
                    for (ci, &k) in pc.corners.iter().enumerate() {
                        let mut pbuf = [0.0f64; 3];
                        if !model.lookup_field_like(pf, k, &mut pbuf) { ok = false; break 'ppieces; }
                        let wk = if let Some(w) = pc.w { w[ci] } else { 1.0 / pc.corners.len() as f64 };
                        mean += pbuf[0] * wk;
                    }
                    num += mean * hypot3(pc.area[0], pc.area[1], pc.area[2]);
                }
                if ok {
                    pressure_num += num;
                    sec.pressure_area += facet_area;
                } else {
                    sec.pressure_uncovered_area += facet_area;
                }
            }
        }
        if v_field.is_some() && sec.flux_area > 0.0 {
            sec.flux = Some(flux_sum);
        }
        if p_field.is_some() && sec.pressure_area > 0.0 {
            sec.mean_pressure = Some(pressure_num / sec.pressure_area);
        }
        sections_out.push(sec);
    }
    Ok(FlowCoreResult { dimension, sections: sections_out })
}

#[derive(Clone, Copy, PartialEq, Eq)]
enum Mode { Boundary, Exterior, FlowBalance }

struct Config {
    mode: Mode,
    part_path: Option<String>,
    orientation: Option<String>,
    revolve_about: Option<String>,
    include_interface: bool,
    sections: Vec<SectionMeta>,
}

impl Config {
    fn from_meta(meta: &serde_json::Value) -> Result<Self, String> {
        let mode = match meta["mode"].as_str().unwrap_or("") {
            "boundary" => Mode::Boundary,
            "exterior" => Mode::Exterior,
            "flowBalance" => Mode::FlowBalance,
            other => return Err(format!("Unknown flow kernel mode \"{}\".", other)),
        };
        let part_path = meta["partPath"].as_str().map(|s| s.to_string());
        let orientation = meta["orientation"].as_str().map(|s| s.to_string());
        let revolve_about = meta["revolveAbout"].as_str().map(|s| s.to_string());
        let include_interface = meta["includeInterface"].as_bool().unwrap_or(false);
        let mut sections = Vec::new();
        if let Some(arr) = meta["sections"].as_array() {
            for s in arr {
                let part_path = s["partPath"].as_str().unwrap_or("").to_string();
                sections.push(SectionMeta { part_path });
            }
        }
        Ok(Config { mode, part_path, orientation, revolve_about, include_interface, sections })
    }
}

#[wasm_bindgen]
pub struct WasmFlowBalance {
    model: FlowModel,
    config: Config,
    result: Option<QuadResult>,
    report_json: String,
    error_message: Option<String>,
    finished: bool,
}

impl WasmFlowBalance {
    fn finish_inner(&mut self) {
        match self.config.mode {
            Mode::Boundary => {
                let path = self.config.part_path.clone().unwrap_or_default();
                let mut result = QuadResult::default();
                match boundary_quadrature(
                    &self.model,
                    &path,
                    self.config.orientation.as_deref(),
                    self.config.revolve_about.as_deref(),
                    &mut result,
                ) {
                    Ok(()) => { self.result = Some(result); }
                    Err(e) => { self.error_message = Some(e); }
                }
            }
            Mode::Exterior => {
                let mut result = QuadResult::default();
                match exterior_quadrature(
                    &self.model,
                    self.config.part_path.as_deref(),
                    self.config.include_interface,
                    &mut result,
                ) {
                    Ok(()) => { self.result = Some(result); }
                    Err(e) => { self.error_message = Some(e); }
                }
            }
            Mode::FlowBalance => {
                let orientation = self.config.orientation.clone().unwrap_or_else(|| "outward".to_string());
                match flow_balance_core(
                    &self.model,
                    &orientation,
                    self.config.revolve_about.as_deref(),
                    &self.config.sections,
                ) {
                    Ok(core) => {
                        let sections_json: Vec<serde_json::Value> = core.sections.iter().map(|s| {
                            serde_json::json!({
                                "facets": s.facets,
                                "area": s.area,
                                "degenerate": s.degenerate,
                                "unoriented": s.unoriented,
                                "internal": s.internal,
                                "nonManifold": s.non_manifold,
                                "fluxArea": s.flux_area,
                                "fluxUncoveredArea": s.flux_uncovered_area,
                                "flux": s.flux,
                                "meanPressure": s.mean_pressure,
                                "pressureArea": s.pressure_area,
                                "pressureUncoveredArea": s.pressure_uncovered_area,
                                "higherOrder": s.higher_order,
                            })
                        }).collect();
                        let report = serde_json::json!({
                            "dimension": core.dimension,
                            "sections": sections_json,
                        });
                        self.report_json = report.to_string();
                    }
                    Err(e) => { self.error_message = Some(e); }
                }
            }
        }
    }
}

edit_api!(WasmFlowBalance: error);

#[wasm_bindgen]
impl WasmFlowBalance {
    #[wasm_bindgen(constructor)]
    pub fn new(meta_json: String, node_ids: Vec<i32>, coords: Vec<f32>) -> Result<WasmFlowBalance, JsValue> {
        let meta = parse_json(&meta_json)?;
        let config = Config::from_meta(&meta).map_err(|e| JsValue::from_str(&e))?;
        let blocks_meta = CellBlock::parse_all(&meta["blocks"]);
        let parts = EntityPart::parse_all(&meta["parts"]);
        Ok(WasmFlowBalance {
            model: FlowModel {
                node_index: NodeIndex::new(&node_ids),
                node_ids,
                coords,
                blocks_meta,
                blocks: Vec::new(),
                parts,
                v_field: None,
                p_field: None,
                poly: None,
            },
            config,
            result: None,
            report_json: "{}".to_string(),
            error_message: None,
            finished: false,
        })
    }

    #[wasm_bindgen(js_name = addBlock)]
    pub fn add_block(&mut self, index: usize, entity_ids: Vec<i32>, connectivity: Vec<i32>) {
        let Some(meta) = self.model.blocks_meta.get(index).cloned() else { return; };
        self.model.blocks.push(BlockRec { meta, entity_ids: entity_ids, connectivity: connectivity });
    }

    #[wasm_bindgen(js_name = addPart)]
    pub fn add_part(&mut self, index: usize, element_ids: Vec<i32>, condition_ids: Vec<i32>) {
        if let Some(p) = self.model.parts.get_mut(index) {
            p.elements = element_ids;
            p.conditions = condition_ids;
        }
    }

    #[wasm_bindgen(js_name = addField)]
    pub fn add_field(&mut self, role: u32, components: u32, ids: &[i32], values: Vec<f64>) {
        let field = FieldRec { components: components as usize, values: values, rows: NodeIndex::new(ids) };
        if role == 0 { self.model.v_field = Some(field); } else { self.model.p_field = Some(field); }
    }

    #[wasm_bindgen(js_name = setPolyhedra)]
    pub fn set_polyhedra(
        &mut self,
        count: usize,
        nodes: Vec<i32>,
        face_offsets: Vec<i32>,
        cell_offsets: Vec<i32>,
        child_offsets: Vec<i32>,
        child_ids: Vec<i32>,
    ) {
        self.model.poly = Some(PolyData {
            count,
            nodes,
            face_offsets,
            cell_offsets,
            child_offsets,
            child_ids,
        });
    }

    #[wasm_bindgen(js_name = finish)]
    pub fn finish(&mut self) {
        if self.finished { return; }
        self.finished = true;
        self.finish_inner();
    }

    #[wasm_bindgen(js_name = dimension)]
    pub fn dimension(&self) -> u32 {
        self.result.as_ref().map(|r| r.dimension).unwrap_or(0)
    }

    #[wasm_bindgen(js_name = measure)]
    pub fn measure(&self) -> f64 {
        self.result.as_ref().map(|r| r.measure).unwrap_or(0.0)
    }

    #[wasm_bindgen(js_name = excludedMeasure)]
    pub fn excluded_measure(&self) -> f64 {
        self.result.as_ref().map(|r| r.excluded_measure).unwrap_or(0.0)
    }

    #[wasm_bindgen(js_name = incomplete)]
    pub fn incomplete(&self) -> bool {
        self.result.as_ref().map(|r| r.incomplete).unwrap_or(false)
    }

    #[wasm_bindgen(js_name = warningsJson)]
    pub fn warnings_json(&self) -> String {
        let warnings = self.result.as_ref().map(|r| r.warnings.clone()).unwrap_or_default();
        serde_json::to_string(&warnings).unwrap_or_else(|_| "[]".to_string())
    }

    #[wasm_bindgen(js_name = sampleCount)]
    pub fn sample_count(&self) -> u32 {
        self.result.as_ref().map(|r| r.sample_condition_ids.len() as u32).unwrap_or(0)
    }

    #[wasm_bindgen(js_name = sampleConditionIds)]
    pub fn sample_condition_ids(&self) -> js_sys::Int32Array {
        match &self.result {
            Some(r) => js_sys::Int32Array::from(r.sample_condition_ids.as_slice()),
            None => js_sys::Int32Array::new_with_length(0),
        }
    }

    #[wasm_bindgen(js_name = sampleNodes)]
    pub fn sample_nodes(&self) -> js_sys::Int32Array {
        match &self.result {
            Some(r) => js_sys::Int32Array::from(r.sample_nodes.as_slice()),
            None => js_sys::Int32Array::new_with_length(0),
        }
    }

    #[wasm_bindgen(js_name = sampleShape)]
    pub fn sample_shape(&self) -> js_sys::Float64Array {
        match &self.result {
            Some(r) => js_sys::Float64Array::from(r.sample_shape.as_slice()),
            None => js_sys::Float64Array::new_with_length(0),
        }
    }

    #[wasm_bindgen(js_name = samplePositions)]
    pub fn sample_positions(&self) -> js_sys::Float64Array {
        match &self.result {
            Some(r) => js_sys::Float64Array::from(r.sample_positions.as_slice()),
            None => js_sys::Float64Array::new_with_length(0),
        }
    }

    #[wasm_bindgen(js_name = sampleNormals)]
    pub fn sample_normals(&self) -> js_sys::Float64Array {
        match &self.result {
            Some(r) => js_sys::Float64Array::from(r.sample_normals.as_slice()),
            None => js_sys::Float64Array::new_with_length(0),
        }
    }

    #[wasm_bindgen(js_name = sampleWeights)]
    pub fn sample_weights(&self) -> js_sys::Float64Array {
        match &self.result {
            Some(r) => js_sys::Float64Array::from(r.sample_weights.as_slice()),
            None => js_sys::Float64Array::new_with_length(0),
        }
    }

    #[wasm_bindgen(js_name = reportJson)]
    pub fn report_json(&self) -> String {
        self.report_json.clone()
    }
}

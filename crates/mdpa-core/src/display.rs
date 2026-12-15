//! Display-geometry builder, linear path (roadmap item 87, display phase).
//!
//! Mirrors the non-curved path of `buildDisplayGeometry` in
//! `src/parser/render/displayGeometry.ts`: first-touch point welding,
//! verts/lines/polys routing, and boundary-face cancellation for volume
//! cells (first-seen face order preserved, as the TS `Map` iteration does).
//! The face key is the Rust form of `faceKey.ts`'s BigInt packing: node ids
//! sorted, masked to 32 bits, with the face length carried alongside.
//! Curved (quadratic tessellation) display stays in TS — the dispatcher
//! only routes non-curved builds here.

use crate::fxhash::FxHashMap;

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
enum Category {
    Point,
    Line,
    Surface,
    Volume,
    Unknown,
}

struct Topo {
    corners: usize,
    category: Category,
    faces: &'static [&'static [u8]],
}

const TET_FACES: &[&[u8]] = &[&[0, 1, 2], &[0, 3, 1], &[0, 2, 3], &[1, 3, 2]];
const HEX_FACES: &[&[u8]] = &[
    &[0, 1, 2, 3], &[4, 7, 6, 5], &[0, 4, 5, 1],
    &[1, 5, 6, 2], &[2, 6, 7, 3], &[3, 7, 4, 0],
];
const WEDGE_FACES: &[&[u8]] = &[&[0, 1, 2], &[3, 5, 4], &[0, 3, 4, 1], &[1, 4, 5, 2], &[2, 5, 3, 0]];
const PYRAMID_FACES: &[&[u8]] = &[&[0, 3, 2, 1], &[0, 1, 4], &[1, 2, 4], &[2, 3, 4], &[3, 0, 4]];
const NO_FACES: &[&[u8]] = &[];

/// `topo` in displayGeometry.ts (VTK ids from geometryMap.ts).
fn topo(cell_type: Option<u32>) -> Topo {
    match cell_type {
        Some(1) => Topo { corners: 1, category: Category::Point, faces: NO_FACES },
        Some(3) | Some(21) => Topo { corners: 2, category: Category::Line, faces: NO_FACES },
        Some(5) | Some(22) => Topo { corners: 3, category: Category::Surface, faces: NO_FACES },
        Some(9) | Some(23) | Some(28) => {
            Topo { corners: 4, category: Category::Surface, faces: NO_FACES }
        }
        Some(10) | Some(24) => Topo { corners: 4, category: Category::Volume, faces: TET_FACES },
        Some(12) | Some(25) | Some(29) => {
            Topo { corners: 8, category: Category::Volume, faces: HEX_FACES }
        }
        Some(13) | Some(26) => Topo { corners: 6, category: Category::Volume, faces: WEDGE_FACES },
        Some(14) | Some(27) => {
            Topo { corners: 5, category: Category::Volume, faces: PYRAMID_FACES }
        }
        _ => Topo { corners: 0, category: Category::Unknown, faces: NO_FACES },
    }
}

// ---- Curved tessellation (mirror of render/curvedDisplay.ts) --------------

#[derive(Debug, Clone)]
pub struct CurvedPoint {
    pub ids: Vec<i32>,
    pub w: Vec<f64>,
}

#[derive(Debug, Clone)]
pub struct CurvedPatch {
    pub points: Vec<CurvedPoint>,
    pub cells: Vec<Vec<u32>>,
}

/// `curvedDivisions`: `1 << clamp(floor(level) || 1, 1, 3)`.
fn curved_divisions(level: f64) -> usize {
    let f = level.floor();
    let l0 = if f == 0.0 || f.is_nan() { 1.0 } else { f };
    let l = l0.clamp(1.0, 3.0) as i32;
    1usize << l
}

fn curved_point(ids: &[i32], w: &[f64]) -> CurvedPoint {
    let mut oi = Vec::new();
    let mut ow = Vec::new();
    for i in 0..ids.len() {
        if w[i].abs() > 1e-12 {
            oi.push(ids[i]);
            ow.push(w[i]);
        }
    }
    CurvedPoint { ids: oi, w: ow }
}

/// JS `Math.round` (half toward +∞), as used by `curvedPointKey`.
fn js_round(x: f64) -> i64 {
    (x + 0.5).floor() as i64
}

fn lag(p: f64, x: f64) -> f64 {
    if p == 0.0 {
        1.0 - x * x
    } else {
        (x * (x + p)) / 2.0
    }
}

/// `tessellateEdge`: quadratic edge [a, b, mid] into 2^level segments.
fn tessellate_edge(node_ids: &[i32], level: f64) -> Option<CurvedPatch> {
    if node_ids.len() < 3 {
        return None;
    }
    let n = curved_divisions(level);
    let ids = &node_ids[..3];
    let mut points = Vec::new();
    let mut cells = Vec::new();
    for i in 0..=n {
        let t = i as f64 / n as f64;
        points.push(curved_point(
            ids,
            &[(1.0 - t) * (1.0 - 2.0 * t), t * (2.0 * t - 1.0), 4.0 * t * (1.0 - t)],
        ));
        if i > 0 {
            cells.push(vec![(i - 1) as u32, i as u32]);
        }
    }
    Some(CurvedPatch { points, cells })
}

/// `tessellateFace`: 6 nodes = triangle grid, 8/9 nodes = quad grid.
fn tessellate_face(node_ids: &[i32], level: f64) -> Option<CurvedPatch> {
    let n = curved_divisions(level);
    if node_ids.len() == 6 {
        let ids = &node_ids[..6];
        let mut at = vec![u32::MAX; (n + 1) * (n + 1)];
        let mut points: Vec<CurvedPoint> = Vec::new();
        for i in 0..=n {
            for j in 0..=(n - i) {
                let l1 = i as f64 / n as f64;
                let l2 = j as f64 / n as f64;
                let l0 = 1.0 - l1 - l2;
                at[i * (n + 1) + j] = points.len() as u32;
                points.push(curved_point(
                    ids,
                    &[
                        l0 * (2.0 * l0 - 1.0),
                        l1 * (2.0 * l1 - 1.0),
                        l2 * (2.0 * l2 - 1.0),
                        4.0 * l0 * l1,
                        4.0 * l1 * l2,
                        4.0 * l2 * l0,
                    ],
                ));
            }
        }
        let mut cells = Vec::new();
        for i in 0..n {
            for j in 0..(n - i) {
                cells.push(vec![
                    at[i * (n + 1) + j],
                    at[(i + 1) * (n + 1) + j],
                    at[i * (n + 1) + j + 1],
                ]);
                if i + j < n - 1 {
                    cells.push(vec![
                        at[(i + 1) * (n + 1) + j],
                        at[(i + 1) * (n + 1) + j + 1],
                        at[i * (n + 1) + j + 1],
                    ]);
                }
            }
        }
        return Some(CurvedPatch { points, cells });
    }
    if node_ids.len() == 8 || node_ids.len() == 9 {
        let ids = node_ids;
        let cx = [-1.0, 1.0, 1.0, -1.0];
        let cy = [-1.0, -1.0, 1.0, 1.0];
        let mx = [0.0, 1.0, 0.0, -1.0];
        let my = [-1.0, 0.0, 1.0, 0.0];
        let mut points = Vec::new();
        for j in 0..=n {
            for i in 0..=n {
                let x = -1.0 + (2 * i) as f64 / n as f64;
                let y = -1.0 + (2 * j) as f64 / n as f64;
                let mut w: Vec<f64> = Vec::with_capacity(ids.len());
                if node_ids.len() == 9 {
                    for k in 0..4 {
                        w.push(lag(cx[k], x) * lag(cy[k], y));
                    }
                    for k in 0..4 {
                        w.push(lag(mx[k], x) * lag(my[k], y));
                    }
                    w.push(lag(0.0, x) * lag(0.0, y));
                } else {
                    for k in 0..4 {
                        w.push(0.25 * (1.0 + cx[k] * x) * (1.0 + cy[k] * y) * (cx[k] * x + cy[k] * y - 1.0));
                    }
                    for k in 0..4 {
                        if mx[k] == 0.0 {
                            w.push(0.5 * (1.0 - x * x) * (1.0 + my[k] * y));
                        } else {
                            w.push(0.5 * (1.0 + mx[k] * x) * (1.0 - y * y));
                        }
                    }
                }
                points.push(curved_point(ids, &w));
            }
        }
        let mut cells = Vec::new();
        for j in 0..n {
            for i in 0..n {
                let a = (j * (n + 1) + i) as u32;
                let step = (n + 1) as u32;
                cells.push(vec![a, a + 1, a + step + 1, a + step]);
            }
        }
        return Some(CurvedPatch { points, cells });
    }
    None
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
enum QuadVolume {
    Tet10,
    Hex20,
    Hex27,
    Wedge15,
    Pyramid13,
}

impl QuadVolume {
    fn node_count(self) -> usize {
        match self {
            QuadVolume::Tet10 => 10,
            QuadVolume::Hex20 => 20,
            QuadVolume::Hex27 => 27,
            QuadVolume::Wedge15 => 15,
            QuadVolume::Pyramid13 => 13,
        }
    }
    /// `quadraticFaces` in curvedDisplay.ts (VTK quadratic numbering).
    fn faces(self) -> Vec<Vec<u8>> {
        match self {
            QuadVolume::Tet10 => vec![
                vec![0, 1, 2, 4, 5, 6],
                vec![0, 3, 1, 7, 8, 4],
                vec![0, 2, 3, 6, 9, 7],
                vec![1, 3, 2, 8, 9, 5],
            ],
            QuadVolume::Hex20 => hex20_faces(),
            QuadVolume::Hex27 => {
                let centres = [24u8, 25, 22, 21, 23, 20];
                hex20_faces()
                    .into_iter()
                    .enumerate()
                    .map(|(i, mut f)| {
                        f.push(centres[i]);
                        f
                    })
                    .collect()
            }
            QuadVolume::Wedge15 => vec![
                vec![0, 1, 2, 6, 7, 8],
                vec![3, 5, 4, 11, 10, 9],
                vec![0, 3, 4, 1, 12, 9, 13, 6],
                vec![1, 4, 5, 2, 13, 10, 14, 7],
                vec![2, 5, 3, 0, 14, 11, 12, 8],
            ],
            QuadVolume::Pyramid13 => vec![
                vec![0, 3, 2, 1, 8, 7, 6, 5],
                vec![0, 1, 4, 5, 10, 9],
                vec![1, 2, 4, 6, 11, 10],
                vec![2, 3, 4, 7, 12, 11],
                vec![3, 0, 4, 8, 9, 12],
            ],
        }
    }
}

fn hex20_faces() -> Vec<Vec<u8>> {
    vec![
        vec![0, 1, 2, 3, 8, 9, 10, 11],
        vec![4, 7, 6, 5, 15, 14, 13, 12],
        vec![0, 4, 5, 1, 16, 12, 17, 8],
        vec![1, 5, 6, 2, 17, 13, 18, 9],
        vec![2, 6, 7, 3, 18, 14, 19, 10],
        vec![3, 7, 4, 0, 19, 15, 16, 11],
    ]
}

/// `CURVED_VOLUME` in displayGeometry.ts.
fn curved_volume(cell_type: u32) -> Option<QuadVolume> {
    match cell_type {
        24 => Some(QuadVolume::Tet10),
        25 => Some(QuadVolume::Hex20),
        29 => Some(QuadVolume::Hex27),
        26 => Some(QuadVolume::Wedge15),
        27 => Some(QuadVolume::Pyramid13),
        _ => None,
    }
}

/// `CURVED_SURFACE_NODES` in displayGeometry.ts.
fn curved_surface_nodes(cell_type: u32) -> usize {
    match cell_type {
        22 => 6,
        23 => 8,
        28 => 9,
        _ => 0,
    }
}

pub struct DisplayResult {
    pub points: Vec<f32>,
    pub polys: Vec<u32>,
    pub lines: Vec<u32>,
    pub verts: Vec<u32>,
    pub point_scalars: Vec<f64>,
    pub cell_scalars: Vec<f64>,
    pub point_global_ids: Vec<i32>,
    pub cell_entity_ids: Vec<i32>,
    pub is_null: bool,
}

pub struct DisplayBuilder {
    pub want_pick_maps: bool,
    pub has_point_scalars: bool,
    pub has_cell_scalars: bool,
    /// Curved display level when the TS caller asked for curve fitting.
    pub curved_level: Option<f64>,
    pub node_ids: Vec<i32>,
    pub coords: Vec<f32>,
    pub cell_types: Vec<i32>, // -1 = undefined
    pub cell_counts: Vec<i32>,
    pub cell_entities: Vec<i32>, // -1 = none
    pub flat_conn: Vec<i32>,
    pub point_scalars_bulk: Vec<f64>,
    pub cell_scalars_bulk: Vec<f64>,
    pub result: Option<DisplayResult>,
}

struct FaceEntry {
    ids: Vec<i32>,
    count: u32,
    owner_cell: usize,
    /// Full quadratic face node ids (`faceFull` in TS), when captured.
    full: Option<Vec<i32>>,
}

struct State {
    index_of: FxHashMap<i32, usize>,
    local_index: FxHashMap<i32, u32>,
    points: Vec<f32>,
    local_scalars: Vec<f64>,
    local_global_ids: Vec<i32>,
    polys: Vec<u32>,
    lines: Vec<u32>,
    verts: Vec<u32>,
    vert_scalars: Vec<f64>,
    line_scalars: Vec<f64>,
    poly_scalars: Vec<f64>,
    vert_entities: Vec<i32>,
    line_entities: Vec<i32>,
    poly_entities: Vec<i32>,
    faces: Vec<FaceEntry>,
    face_at: FxHashMap<(u8, [u32; 4]), usize>,
    curved_index: FxHashMap<Vec<(i32, i64)>, u32>,
}

impl DisplayBuilder {
    fn finish(&mut self) {
        if self.result.is_some() {
            return;
        }
        let mut index_of: FxHashMap<i32, usize> = FxHashMap::default();
        for (i, id) in self.node_ids.iter().enumerate() {
            index_of.insert(*id, i);
        }
        let want_pick = self.want_pick_maps;
        let has_point = self.has_point_scalars;
        let has_cell = self.has_cell_scalars;
        let mut st = State {
            index_of,
            local_index: FxHashMap::default(),
            points: Vec::new(),
            local_scalars: Vec::new(),
            local_global_ids: Vec::new(),
            polys: Vec::new(),
            lines: Vec::new(),
            verts: Vec::new(),
            vert_scalars: Vec::new(),
            line_scalars: Vec::new(),
            poly_scalars: Vec::new(),
            vert_entities: Vec::new(),
            line_entities: Vec::new(),
            poly_entities: Vec::new(),
            faces: Vec::new(),
            face_at: FxHashMap::default(),
            curved_index: FxHashMap::default(),
        };

        let n_cells = self.cell_types.len();
        let mut base = 0usize;
        for ci in 0..n_cells {
            let raw_type = self.cell_types[ci];
            let cell_type: Option<u32> = if raw_type < 0 { None } else { Some(raw_type as u32) };
            let count = self.cell_counts[ci].max(0) as usize;
            let node_ids = &self.flat_conn[base..base + count];
            base += count;
            let entity = self.cell_entities[ci];
            let t = topo(cell_type);

            if cell_type.is_none() || t.category == Category::Unknown {
                for &nid in node_ids {
                    if let Some(li) = self.local_of(&mut st, nid) {
                        st.verts.push(1);
                        st.verts.push(li);
                        if has_cell {
                            st.vert_scalars.push(self.cell_scalars_bulk[ci]);
                        }
                        if want_pick {
                            st.vert_entities.push(entity);
                        }
                    }
                }
                continue;
            }

            let corner_count = t.corners.min(count);
            let mut corners: Vec<i32> = Vec::with_capacity(corner_count);
            let mut has_all = true;
            for k in 0..corner_count {
                corners.push(node_ids[k]);
                if !st.index_of.contains_key(&node_ids[k]) {
                    has_all = false;
                    break;
                }
            }
            if !has_all || corners.len() < t.corners {
                continue;
            }

            match t.category {
                Category::Point => {
                    if let Some(li) = self.local_of(&mut st, corners[0]) {
                        st.verts.push(1);
                        st.verts.push(li);
                        if has_cell {
                            st.vert_scalars.push(self.cell_scalars_bulk[ci]);
                        }
                        if want_pick {
                            st.vert_entities.push(entity);
                        }
                    }
                }
                Category::Line => {
                    if let Some(level) = self.curved_level {
                        if cell_type == Some(21) && count >= 3 {
                            let full = &node_ids[..3];
                            if let Some(patch) = tessellate_edge(full, level) {
                                if full.iter().all(|id| st.index_of.contains_key(id))
                                    && self.emit_patch(&mut st, &patch, true, ci)
                                {
                                    continue;
                                }
                            }
                        }
                    }
                    let a = self.local_of(&mut st, corners[0]);
                    let b = self.local_of(&mut st, corners[1]);
                    if let (Some(a), Some(b)) = (a, b) {
                        st.lines.push(2);
                        st.lines.push(a);
                        st.lines.push(b);
                        if has_cell {
                            st.line_scalars.push(self.cell_scalars_bulk[ci]);
                        }
                        if want_pick {
                            st.line_entities.push(entity);
                        }
                    }
                }
                Category::Surface => {
                    if let Some(level) = self.curved_level {
                        let need = cell_type.map(curved_surface_nodes).unwrap_or(0);
                        if need > 0 && count >= need {
                            let full = &node_ids[..need];
                            if full.iter().all(|id| st.index_of.contains_key(id)) {
                                if let Some(patch) = tessellate_face(full, level) {
                                    if self.emit_patch(&mut st, &patch, false, ci) {
                                        continue;
                                    }
                                }
                            }
                        }
                    }
                    let mut lis: Vec<u32> = Vec::with_capacity(corners.len());
                    for &nid in &corners {
                        // has_all above guarantees the index exists.
                        lis.push(self.local_of(&mut st, nid).unwrap());
                    }
                    st.polys.push(lis.len() as u32);
                    st.polys.extend_from_slice(&lis);
                    if has_cell {
                        st.poly_scalars.push(self.cell_scalars_bulk[ci]);
                    }
                    if want_pick {
                        st.poly_entities.push(entity);
                    }
                }
                Category::Volume => {
                    let q_faces: Option<Vec<Vec<u8>>> = if self.curved_level.is_some() {
                        cell_type
                            .and_then(curved_volume)
                            .filter(|qv| count >= qv.node_count())
                            .map(|qv| qv.faces())
                    } else {
                        None
                    };
                    for (f, face) in t.faces.iter().enumerate() {
                        let ids: Vec<i32> = face.iter().map(|&fi| corners[fi as usize]).collect();
                        let mut sorted = ids.clone();
                        sorted.sort_unstable();
                        let mut packed = [0u32; 4];
                        for (i, id) in sorted.iter().enumerate() {
                            packed[i] = *id as u32;
                        }
                        let key = (ids.len() as u8, packed);
                        match st.face_at.get(&key) {
                            Some(&fi) => st.faces[fi].count += 1,
                            None => {
                                st.face_at.insert(key, st.faces.len());
                                let full = q_faces.as_ref().and_then(|qfs| {
                                    let full: Vec<i32> =
                                        qfs[f].iter().map(|&li| node_ids[li as usize]).collect();
                                    full.iter().all(|id| st.index_of.contains_key(id)).then_some(full)
                                });
                                st.faces.push(FaceEntry { ids, count: 1, owner_cell: ci, full });
                            }
                        }
                    }
                }
                Category::Unknown => unreachable!(),
            }
        }

        let faces = std::mem::take(&mut st.faces);
        for face in &faces {
            if face.count != 1 {
                continue;
            }
            if let (Some(level), Some(full)) = (self.curved_level, &face.full) {
                if let Some(patch) = tessellate_face(full, level) {
                    if self.emit_patch(&mut st, &patch, false, face.owner_cell) {
                        continue;
                    }
                }
            }
            let mut lis: Vec<u32> = Vec::with_capacity(face.ids.len());
            let mut ok = true;
            for &nid in &face.ids {
                match self.local_of(&mut st, nid) {
                    Some(li) => lis.push(li),
                    None => {
                        ok = false;
                        break;
                    }
                }
            }
            if !ok {
                continue;
            }
            st.polys.push(lis.len() as u32);
            st.polys.extend_from_slice(&lis);
            if has_cell {
                st.poly_scalars.push(self.cell_scalars_bulk[face.owner_cell]);
            }
            if want_pick {
                st.poly_entities.push(self.cell_entities[face.owner_cell]);
            }
        }

        let is_null = st.polys.is_empty() && st.lines.is_empty() && st.verts.is_empty();
        let (point_scalars, cell_scalars) = if has_point {
            (st.local_scalars.clone(), Vec::new())
        } else if has_cell {
            let mut v = st.vert_scalars.clone();
            v.extend_from_slice(&st.line_scalars);
            v.extend_from_slice(&st.poly_scalars);
            (Vec::new(), v)
        } else {
            (Vec::new(), Vec::new())
        };
        let mut cell_entity_ids: Vec<i32> = Vec::new();
        if want_pick {
            cell_entity_ids.extend_from_slice(&st.vert_entities);
            cell_entity_ids.extend_from_slice(&st.line_entities);
            cell_entity_ids.extend_from_slice(&st.poly_entities);
        }
        self.result = Some(DisplayResult {
            points: st.points,
            polys: st.polys,
            lines: st.lines,
            verts: st.verts,
            point_scalars,
            cell_scalars,
            point_global_ids: if want_pick { st.local_global_ids } else { Vec::new() },
            cell_entity_ids,
            is_null,
        });
    }

    fn local_of(&self, st: &mut State, id: i32) -> Option<u32> {
        if let Some(&li) = st.local_index.get(&id) {
            return Some(li);
        }
        let base = *st.index_of.get(&id)?;
        let li = (st.points.len() / 3) as u32;
        let off = base * 3;
        st.points.push(self.coords[off]);
        st.points.push(self.coords[off + 1]);
        st.points.push(self.coords[off + 2]);
        if self.has_point_scalars {
            st.local_scalars.push(self.point_scalars_bulk[base]);
        }
        if self.want_pick_maps {
            st.local_global_ids.push(id);
        }
        st.local_index.insert(id, li);
        Some(li)
    }

    /// `curvedLocal` in TS: weighted mix point, welded by (id, weight) key.
    fn curved_local(&self, st: &mut State, p: &CurvedPoint) -> Option<u32> {
        if p.ids.len() == 1 {
            return self.local_of(st, p.ids[0]);
        }
        let mut key: Vec<(i32, i64)> =
            p.ids.iter().zip(&p.w).map(|(&id, &w)| (id, js_round(w * 1e8))).collect();
        key.sort_unstable();
        if let Some(&li) = st.curved_index.get(&key) {
            return Some(li);
        }
        let (mut x, mut y, mut z, mut sc) = (0.0f64, 0.0f64, 0.0f64, 0.0f64);
        let mut best = p.ids[0];
        let mut best_w = f64::NEG_INFINITY;
        for i in 0..p.ids.len() {
            let base = *st.index_of.get(&p.ids[i])?;
            let w = p.w[i];
            let off = base * 3;
            x += w * self.coords[off] as f64;
            y += w * self.coords[off + 1] as f64;
            z += w * self.coords[off + 2] as f64;
            if self.has_point_scalars {
                sc += w * self.point_scalars_bulk[base];
            }
            if w > best_w {
                best_w = w;
                best = p.ids[i];
            }
        }
        let li = (st.points.len() / 3) as u32;
        st.points.push(x as f32);
        st.points.push(y as f32);
        st.points.push(z as f32);
        if self.has_point_scalars {
            st.local_scalars.push(sc);
        }
        if self.want_pick_maps {
            st.local_global_ids.push(best);
        }
        st.curved_index.insert(key, li);
        Some(li)
    }

    /// `emitPatch` in TS: map every patch point first (points created before
    /// a failure stay created), then push the patch cells.
    fn emit_patch(&self, st: &mut State, patch: &CurvedPatch, is_line: bool, owner_cell: usize) -> bool {
        let mut map: Vec<u32> = Vec::with_capacity(patch.points.len());
        for p in &patch.points {
            match self.curved_local(st, p) {
                Some(li) => map.push(li),
                None => return false,
            }
        }
        for cell in &patch.cells {
            let lis: Vec<u32> = cell.iter().map(|&k| map[k as usize]).collect();
            if is_line {
                st.lines.push(lis.len() as u32);
                st.lines.extend_from_slice(&lis);
                if self.has_cell_scalars {
                    st.line_scalars.push(self.cell_scalars_bulk[owner_cell]);
                }
                if self.want_pick_maps {
                    st.line_entities.push(self.cell_entities[owner_cell]);
                }
            } else {
                st.polys.push(lis.len() as u32);
                st.polys.extend_from_slice(&lis);
                if self.has_cell_scalars {
                    st.poly_scalars.push(self.cell_scalars_bulk[owner_cell]);
                }
                if self.want_pick_maps {
                    st.poly_entities.push(self.cell_entities[owner_cell]);
                }
            }
        }
        true
    }

    pub fn run(&mut self) {
        self.finish();
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn tet_skin_cancels_shared_face() {
        // Two tets sharing face (1,2,3): boundary has 6 triangles.
        let mut b = DisplayBuilder {
            want_pick_maps: true,
            has_point_scalars: false,
            has_cell_scalars: false,
            curved_level: None,
            node_ids: vec![1, 2, 3, 4, 5],
            coords: vec![0.0, 0.0, 0.0, 1.0, 0.0, 0.0, 0.0, 1.0, 0.0, 0.0, 0.0, 1.0, 1.0, 1.0, 1.0],
            cell_types: vec![10, 10],
            cell_counts: vec![4, 4],
            cell_entities: vec![7, 8],
            flat_conn: vec![1, 2, 3, 4, 1, 2, 3, 5],
            point_scalars_bulk: Vec::new(),
            cell_scalars_bulk: Vec::new(),
            result: None,
        };
        b.run();
        let r = b.result.unwrap();
        assert!(!r.is_null);
        // 6 boundary polys, each [3, a, b, c].
        assert_eq!(r.polys.len(), 24);
        assert_eq!(r.cell_entity_ids.len(), 6);
        assert_eq!(r.point_global_ids.len(), 5);
    }
}

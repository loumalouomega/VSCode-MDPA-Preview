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
                    for face in t.faces {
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
                                st.faces.push(FaceEntry { ids, count: 1, owner_cell: ci });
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

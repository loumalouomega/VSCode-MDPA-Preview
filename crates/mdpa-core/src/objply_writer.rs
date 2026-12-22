//! OBJ and ASCII PLY writers (roadmap item 87, OBJ+PLY writer phase).
//!
//! Mirrors `src/parser/writers/objWriter.ts` and `plyWriter.ts` byte for
//! byte. Block meta arrives pre-classified by TS (category + corner count
//! from `writerCommon`'s tables, the same tables the oracles use); the
//! boundary triangles come from the shared `surfaceTrianglesHost` walk and
//! are handed in bulk. Rust carries the id remap, group/edge routing,
//! dangling-cell skips, PLY scalar-field alignment by node id, and all
//! `num()` formatting via `num_fmt`.

use crate::fxhash::NodeIndex;
use crate::num_fmt::TextOut;
use crate::vtk_writer::FieldDataIn;

#[derive(Debug, Clone)]
pub struct BlockMeta {
    pub category: String, // "point" | "line" | "surface" | "volume" | "unknown"
    pub corners: usize,
    pub name: String,
    pub stride: usize,
    pub count: usize,
}

pub struct ObjPlyWriter {
    pub node_count: usize,
    pub blocks_meta: Vec<BlockMeta>,
    pub field_names: Vec<String>, // PLY scalar nodal fields (pre-sanitized)
    pub node_ids: Vec<i32>,
    pub coords: Vec<f32>,
    pub blocks_conn: Vec<Vec<i32>>,
    pub fields: Vec<FieldDataIn>,
    pub boundary_tris: Vec<i32>,
}

/// `name.replace(/\s+/g, "_")` — whitespace runs collapse to one underscore.
fn group_name(name: &str) -> String {
    let mut out = String::new();
    let mut in_ws = false;
    for c in name.chars() {
        if c.is_whitespace() {
            if !in_ws {
                out.push('_');
                in_ws = true;
            }
        } else {
            out.push(c);
            in_ws = false;
        }
    }
    out
}

impl ObjPlyWriter {
    fn id_to_index(&self) -> NodeIndex {
        NodeIndex::new(&self.node_ids)
    }

    fn point(&self, i: usize) -> [f64; 3] {
        let c = &self.coords[i * 3..i * 3 + 3];
        [c[0] as f64, c[1] as f64, c[2] as f64]
    }

    fn conn(&self, bi: usize) -> &[i32] {
        self.blocks_conn.get(bi).map(|v| v.as_slice()).unwrap_or(&[])
    }

    pub fn build_obj(&self) -> String {
        let id_to_index = self.id_to_index();
        let mut out = TextOut::default();
        out.buf.reserve(self.node_count * 32 + self.boundary_tris.len() * 8);
        out.str("# Exported by Kratos MDPA Preview\n");
        for i in 0..self.node_count {
            out.str("v ");
            out.nums(self.point(i));
            out.byte(b'\n');
        }
        let mut has_volume = false;
        for (bi, meta) in self.blocks_meta.iter().enumerate() {
            match meta.category.as_str() {
                "volume" => {
                    has_volume = true;
                    continue;
                }
                "surface" | "line" | "point" => {}
                _ => continue,
            }
            let kw = match meta.category.as_str() {
                "surface" => "f",
                "line" => "l",
                _ => "p",
            };
            out.line(format_args!("g {}", group_name(&meta.name)));
            let mut refs: Vec<i64> = Vec::with_capacity(meta.corners);
            let conn = self.conn(bi);
            for c in 0..meta.count {
                refs.clear();
                let mut ok = true;
                for k in 0..meta.corners {
                    match id_to_index.at(conn[c * meta.stride + k]) {
                        Some(idx) => refs.push(idx as i64 + 1),
                        None => {
                            ok = false;
                            break;
                        }
                    }
                }
                if ok && !refs.is_empty() {
                    out.str(kw);
                    out.byte(b' ');
                    out.ints(refs.iter().copied());
                    out.byte(b'\n');
                }
            }
        }
        if has_volume && !self.boundary_tris.is_empty() {
            out.str("g boundary\n");
            for t in self.boundary_tris.chunks_exact(3) {
                out.str("f ");
                out.ints(t.iter().map(|&n| n as i64 + 1));
                out.byte(b'\n');
            }
        }
        out.finish()
    }

    pub fn build_ply(&self) -> String {
        let id_to_index = self.id_to_index();
        // Scalar nodal fields aligned positionally by node id (missing = 0).
        let field_arrays: Vec<Vec<f64>> = self
            .fields
            .iter()
            .map(|data| {
                let mut arr = vec![0.0f64; self.node_count];
                for (rec, id) in data.ids.iter().enumerate() {
                    if let Some(idx) = id_to_index.at(*id) {
                        arr[idx] = data.values[rec];
                    }
                }
                arr
            })
            .collect();

        // Line cells -> edges.
        let mut edges: Vec<(usize, usize)> = Vec::new();
        for (bi, meta) in self.blocks_meta.iter().enumerate() {
            if meta.category != "line" || meta.corners == 0 {
                continue;
            }
            let conn = self.conn(bi);
            let second = meta.corners.min(2) - 1;
            for c in 0..meta.count {
                let a = id_to_index.at(conn[c * meta.stride]);
                let b = id_to_index.at(conn[c * meta.stride + second]);
                if let (Some(a), Some(b)) = (a, b) {
                    edges.push((a, b));
                }
            }
        }

        let n_faces = self.boundary_tris.len() / 3;
        let mut out = TextOut::default();
        out.buf.reserve(self.node_count * (30 + 10 * field_arrays.len()) + n_faces * 24 + 512);
        out.str("ply\nformat ascii 1.0\ncomment Exported by Kratos MDPA Preview\n");
        out.line(format_args!("element vertex {}", self.node_count));
        out.str("property float x\nproperty float y\nproperty float z\n");
        for name in &self.field_names {
            out.line(format_args!("property float {}", name));
        }
        out.line(format_args!("element face {}", n_faces));
        out.str("property list uchar int vertex_indices\n");
        if !edges.is_empty() {
            out.line(format_args!("element edge {}", edges.len()));
            out.str("property int vertex1\nproperty int vertex2\n");
        }
        out.str("end_header\n");

        for i in 0..self.node_count {
            out.nums(self.point(i));
            for arr in &field_arrays {
                out.byte(b' ');
                out.num(arr[i]);
            }
            out.byte(b'\n');
        }
        for t in self.boundary_tris.chunks_exact(3) {
            out.str("3 ");
            out.ints(t.iter().map(|&n| n as i64));
            out.byte(b'\n');
        }
        for &(a, b) in &edges {
            out.ints([a as i64, b as i64]);
            out.byte(b'\n');
        }
        out.finish()
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn sample() -> ObjPlyWriter {
        ObjPlyWriter {
            node_count: 3,
            blocks_meta: vec![BlockMeta {
                category: "surface".to_string(),
                corners: 3,
                name: "my block".to_string(),
                stride: 3,
                count: 1,
            }],
            field_names: vec!["temp".to_string()],
            node_ids: vec![10, 20, 30],
            coords: vec![0.0, 0.0, 0.0, 1.0, 0.0, 0.0, 0.0, 1.0, 0.0],
            blocks_conn: vec![vec![10, 20, 30]],
            fields: vec![FieldDataIn { ids: vec![20], values: vec![2.5] }],
            boundary_tris: vec![0, 1, 2],
        }
    }

    #[test]
    fn obj_groups_and_remap() {
        let text = sample().build_obj();
        assert!(text.starts_with("# Exported by Kratos MDPA Preview\nv 0 0 0\n"));
        assert!(text.contains("\ng my_block\nf 1 2 3\n"));
        assert!(!text.contains("boundary"));
    }

    #[test]
    fn ply_header_fields_and_alignment() {
        let text = sample().build_ply();
        assert!(text.contains("element vertex 3\nproperty float x\nproperty float y\nproperty float z\nproperty float temp\nelement face 1\n"));
        // Vertex 20 (index 1) carries the field; the others are zero-filled.
        assert!(text.contains("\n0 0 0 0\n1 0 0 2.5\n0 1 0 0\n3 0 1 2\n"));
    }
}

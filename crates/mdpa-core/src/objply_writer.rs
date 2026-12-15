//! OBJ and ASCII PLY writers (roadmap item 87, OBJ+PLY writer phase).
//!
//! Mirrors `src/parser/writers/objWriter.ts` and `plyWriter.ts` byte for
//! byte. Block meta arrives pre-classified by TS (category + corner count
//! from `writerCommon`'s tables, the same tables the oracles use); the
//! boundary triangles come from the shared `surfaceTrianglesHost` walk and
//! are handed in bulk. Rust carries the id remap, group/edge routing,
//! dangling-cell skips, PLY scalar-field alignment by node id, and all
//! `num()` formatting via `num_fmt`.

use crate::fxhash::FxHashMap;
use crate::num_fmt::push_num;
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

fn num_string(x: f64) -> String {
    let mut out: Vec<u8> = Vec::new();
    push_num(&mut out, x);
    String::from_utf8(out).unwrap()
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
    fn id_to_index(&self) -> FxHashMap<i32, usize> {
        let mut map: FxHashMap<i32, usize> = FxHashMap::default();
        for (i, id) in self.node_ids.iter().enumerate() {
            map.insert(*id, i);
        }
        map
    }

    fn conn(&self, bi: usize) -> &[i32] {
        self.blocks_conn.get(bi).map(|v| v.as_slice()).unwrap_or(&[])
    }

    pub fn build_obj(&self) -> String {
        let id_to_index = self.id_to_index();
        let mut lines: Vec<String> = vec!["# Exported by Kratos MDPA Preview".to_string()];
        for i in 0..self.node_count {
            lines.push(format!(
                "v {} {} {}",
                num_string(self.coords[i * 3] as f64),
                num_string(self.coords[i * 3 + 1] as f64),
                num_string(self.coords[i * 3 + 2] as f64)
            ));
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
            lines.push(format!("g {}", group_name(&meta.name)));
            let conn = self.conn(bi);
            for c in 0..meta.count {
                let mut refs: Vec<usize> = Vec::with_capacity(meta.corners);
                let mut ok = true;
                for k in 0..meta.corners {
                    match id_to_index.get(&conn[c * meta.stride + k]) {
                        Some(&idx) => refs.push(idx + 1),
                        None => {
                            ok = false;
                            break;
                        }
                    }
                }
                if ok && !refs.is_empty() {
                    let mut line = kw.to_string();
                    for r in &refs {
                        line.push(' ');
                        line.push_str(&r.to_string());
                    }
                    lines.push(line);
                }
            }
        }
        if has_volume && !self.boundary_tris.is_empty() {
            lines.push("g boundary".to_string());
            let mut t = 0usize;
            while t + 2 < self.boundary_tris.len() {
                lines.push(format!(
                    "f {} {} {}",
                    self.boundary_tris[t] as i64 + 1,
                    self.boundary_tris[t + 1] as i64 + 1,
                    self.boundary_tris[t + 2] as i64 + 1
                ));
                t += 3;
            }
        }
        let mut out = lines.join("\n");
        out.push('\n');
        out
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
                    if let Some(&idx) = id_to_index.get(id) {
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
                let a = id_to_index.get(&conn[c * meta.stride]);
                let b = id_to_index.get(&conn[c * meta.stride + second]);
                if let (Some(&a), Some(&b)) = (a, b) {
                    edges.push((a, b));
                }
            }
        }

        let n_faces = self.boundary_tris.len() / 3;
        let mut lines: Vec<String> = vec![
            "ply".to_string(),
            "format ascii 1.0".to_string(),
            "comment Exported by Kratos MDPA Preview".to_string(),
            format!("element vertex {}", self.node_count),
            "property float x".to_string(),
            "property float y".to_string(),
            "property float z".to_string(),
        ];
        for name in &self.field_names {
            lines.push(format!("property float {}", name));
        }
        lines.push(format!("element face {}", n_faces));
        lines.push("property list uchar int vertex_indices".to_string());
        if !edges.is_empty() {
            lines.push(format!("element edge {}", edges.len()));
            lines.push("property int vertex1".to_string());
            lines.push("property int vertex2".to_string());
        }
        lines.push("end_header".to_string());

        for i in 0..self.node_count {
            let mut line = format!(
                "{} {} {}",
                num_string(self.coords[i * 3] as f64),
                num_string(self.coords[i * 3 + 1] as f64),
                num_string(self.coords[i * 3 + 2] as f64)
            );
            for arr in &field_arrays {
                line.push(' ');
                line.push_str(&num_string(arr[i]));
            }
            lines.push(line);
        }
        let mut t = 0usize;
        while t + 2 < self.boundary_tris.len() {
            lines.push(format!(
                "3 {} {} {}",
                self.boundary_tris[t], self.boundary_tris[t + 1], self.boundary_tris[t + 2]
            ));
            t += 3;
        }
        for (a, b) in &edges {
            lines.push(format!("{} {}", a, b));
        }
        let mut out = lines.join("\n");
        out.push('\n');
        out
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

//! Wavefront OBJ parser (roadmap item 87, OBJ phase).
//!
//! Mirrors `src/parser/objParser.ts`: `v`/`f`/`l`/`p` statements and `g`/`o`
//! grouping staged as per-group cell types/offsets/connectivity (0-based),
//! with the same diagnostics wording and line numbers. Polygon normalization
//! (`buildBlocksFromOffsets`: fan triangulation, line segments, vertices)
//! stays in TypeScript, so parity downstream of staging is by construction.
//!
//! Numbers are parsed as f64 (the TypeScript parser's `Number(...)`) and only
//! cast to f32 when stored, matching its Float32Array cast. Input the
//! TypeScript path would read differently — non-UTF-8 bytes, non-ASCII text,
//! JS hex/octal/binary numeric literals — is refused with `Unsupported` and
//! the caller falls back to the TypeScript parser for that file.

use crate::fxhash::FxHashMap;

#[derive(Debug, Clone)]
pub struct ObjDiagnostic {
    pub line: usize,
    pub message: String,
}

#[derive(Debug, Clone)]
pub struct ObjGroup {
    pub name: String,
    /// Staged cell kinds: 2 = vertex, 4 = polyline, 7 = polygon (TS tags).
    pub types: Vec<u32>,
    pub offsets: Vec<u32>,
    /// 0-based vertex indices, offsets index into this.
    pub connectivity: Vec<i32>,
}

#[derive(Debug, Clone)]
pub struct ObjBlock {
    pub name: String,
    pub vtk_cell_type: u32,
    pub stride: usize,
    pub entity_ids: Vec<i32>,
    /// 1-based connectivity.
    pub connectivity: Vec<i32>,
}

#[derive(Debug, Clone)]
pub struct ObjResult {
    pub coords: Vec<f32>,
    /// Staged groups before normalization (kept for the TS oracle mirror).
    pub groups: Vec<ObjGroup>,
    /// Normalized blocks (the `buildBlocksFromOffsets` mirror), names applied.
    pub blocks: Vec<ObjBlock>,
    pub diagnostics: Vec<ObjDiagnostic>,
}

#[derive(Debug)]
pub enum ObjError {
    /// The TypeScript parser would read this input differently; fall back.
    Unsupported(&'static str),
}

const POLY_VERTEX: u32 = 2;
const POLY_LINE: u32 = 4;
const POLYGON: u32 = 7;

/// JS `Number(token) || 0` for the token shapes this parser feeds it, with hex /
/// octal / binary literals (which Rust's parser rejects but JS accepts) refused.
pub(crate) fn js_number(token: &str) -> Result<f64, ObjError> {
    let t = token.trim();
    if t.is_empty() {
        return Ok(0.0);
    }
    let unsigned = t.strip_prefix(['-', '+']).unwrap_or(t);
    if unsigned.len() > 2 {
        let b = unsigned.as_bytes();
        let tag = b[1];
        if b[0] == b'0' && (tag == b'x' || tag == b'X' || tag == b'b' || tag == b'B' || tag == b'o' || tag == b'O') {
            return Err(ObjError::Unsupported("hex/octal/binary numeric literal"));
        }
    }
    match t.parse::<f64>() {
        Ok(v) if v.is_finite() || v == 0.0 => Ok(if v == 0.0 { 0.0 } else { v }),
        Ok(_) => Ok(f64::NAN),
        Err(_) => Ok(0.0),
    }
}

/// JS `parseInt(token, 10)` (sign + leading digits), as the TS oracle's resolve.
pub(crate) fn js_parse_int(token: &str) -> Option<i64> {
    let b = token.as_bytes();
    let mut i = 0;
    let mut neg = false;
    if i < b.len() && (b[i] == b'-' || b[i] == b'+') {
        neg = b[i] == b'-';
        i += 1;
    }
    let start = i;
    let mut value: i64 = 0;
    while i < b.len() && b[i].is_ascii_digit() {
        value = value.saturating_mul(10).saturating_add((b[i] - b'0') as i64);
        i += 1;
    }
    if i == start {
        return None;
    }
    Some(if neg { -value } else { value })
}

struct Staging {
    coords: Vec<f32>,
    groups: Vec<ObjGroup>,
    by_name: FxHashMap<String, usize>,
    current: Option<usize>,
    diagnostics: Vec<ObjDiagnostic>,
}

impl Staging {
    fn group_for(&mut self, name: &str) -> usize {
        if let Some(&idx) = self.by_name.get(name) {
            return idx;
        }
        let idx = self.groups.len();
        self.groups.push(ObjGroup {
            name: name.to_string(),
            types: Vec::new(),
            offsets: Vec::new(),
            connectivity: Vec::new(),
        });
        self.by_name.insert(name.to_string(), idx);
        idx
    }

    fn resolve_index(&self, tok: &str) -> Option<i32> {
        let head = match tok.find('/') {
            Some(slash) => &tok[..slash],
            None => tok,
        };
        let raw = js_parse_int(head)?;
        if raw == 0 {
            return None;
        }
        let n = (self.coords.len() / 3) as i64;
        let idx = if raw > 0 { raw - 1 } else { n + raw };
        if idx < 0 || idx >= n {
            return None;
        }
        Some(idx as i32)
    }

    fn add_cell(&mut self, cell_type: u32, toks: &[&str], line_num: usize) {
        let mut indices: Vec<i32> = Vec::with_capacity(toks.len());
        for tok in toks {
            match self.resolve_index(tok) {
                Some(idx) => indices.push(idx),
                None => {
                    self.diagnostics.push(ObjDiagnostic {
                        line: line_num,
                        message: format!("Invalid vertex reference \"{}\"; statement skipped.", tok),
                    });
                    return;
                }
            }
        }
        if indices.is_empty() {
            return;
        }
        let gidx = match self.current {
            Some(g) => g,
            None => {
                let g = self.group_for("default");
                self.current = Some(g);
                g
            }
        };
        let g = &mut self.groups[gidx];
        g.types.push(cell_type);
        g.connectivity.extend_from_slice(&indices);
        let end = g.connectivity.len() as u32;
        g.offsets.push(end);
    }
}

pub fn parse_obj(bytes: &[u8]) -> Result<ObjResult, ObjError> {
    let text = std::str::from_utf8(bytes).map_err(|_| ObjError::Unsupported("non-UTF-8 input"))?;
    if !text.is_ascii() {
        return Err(ObjError::Unsupported("non-ASCII input"));
    }
    let mut st = Staging {
        coords: Vec::new(),
        groups: Vec::new(),
        by_name: FxHashMap::default(),
        current: None,
        diagnostics: Vec::new(),
    };
    // Mirror text.split(/\r?\n/): a trailing newline yields a final empty piece
    // that still counts as a line for numbering purposes.
    let mut line_num = 0usize;
    for raw in text.split('\n') {
        line_num += 1;
        let raw = raw.strip_suffix('\r').unwrap_or(raw);
        let line = raw.trim_matches(|c: char| c.is_ascii_whitespace());
        if line.is_empty() || line.starts_with('#') {
            continue;
        }
        let toks: Vec<&str> = line.split_ascii_whitespace().collect();
        match toks[0] {
            "v" => {
                for k in 0..3 {
                    let tok = toks.get(1 + k).copied().unwrap_or("");
                    let v = js_number(tok)?;
                    st.coords.push(v as f32);
                }
            }
            "f" => st.add_cell(POLYGON, &toks[1..], line_num),
            "l" => st.add_cell(POLY_LINE, &toks[1..], line_num),
            "p" => st.add_cell(POLY_VERTEX, &toks[1..], line_num),
            "g" | "o" => {
                let name = if toks.len() > 1 { toks[1..].join(" ") } else { "default".to_string() };
                let idx = st.group_for(&name);
                st.current = Some(idx);
            }
            _ => {}
        }
    }
    let groups = st.groups;
    let mut diagnostics = st.diagnostics;
    let mut blocks: Vec<ObjBlock> = Vec::new();
    let mut next_id: i32 = 1;
    for g in &groups {
        let (group_blocks, _expansion, next) = build_blocks(&g.types, &g.offsets, &g.connectivity, &mut diagnostics, next_id);
        next_id = next;
        let single = group_blocks.len() == 1;
        for b in group_blocks {
            let name = if single {
                g.name.clone()
            } else {
                format!("{}/{}", g.name, b.name)
            };
            blocks.push(ObjBlock { name, ..b });
        }
    }
    Ok(ObjResult {
        coords: st.coords,
        groups,
        blocks,
        diagnostics,
    })
}

const VERTEX: u32 = 1;
const LINE: u32 = 3;
const TRIANGLE: u32 = 5;
const TRIANGLE_STRIP: u32 = 6;
const QUAD: u32 = 9;

/// Mirror of `buildBlocksFromOffsets` (modelBuilder.ts) for one staged group:
/// groups emitted cells by (cellType, stride) in first-seen order and
/// normalizes POLY_VERTEX/POLY_LINE/POLYGON/TRIANGLE_STRIP to drawable types.
pub(crate) fn build_blocks(
    types: &[u32],
    offsets: &[u32],
    connectivity: &[i32],
    diagnostics: &mut Vec<ObjDiagnostic>,
    start_id: i32,
) -> (Vec<ObjBlock>, Vec<i32>, i32) {
    struct StagingBlk {
        cell_type: u32,
        stride: usize,
        name: String,
        entity_ids: Vec<i32>,
        connectivity: Vec<i32>,
    }
    let mut order: Vec<StagingBlk> = Vec::new();
    let mut stride_count: FxHashMap<u32, usize> = FxHashMap::default();
    let mut gid = start_id;

    fn emit(
        order: &mut Vec<StagingBlk>,
        stride_count: &mut FxHashMap<u32, usize>,
        gid: &mut i32,
        cell_type: u32,
        nodes0: &[i32],
    ) {
        let stride = nodes0.len();
        let at = order.iter().position(|b| b.cell_type == cell_type && b.stride == stride);
        let idx = match at {
            Some(i) => i,
            None => {
                let seen = stride_count.get(&cell_type).copied().unwrap_or(0);
                stride_count.insert(cell_type, seen + 1);
                let name = if seen == 0 {
                    format!("VtkCell_{}", cell_type)
                } else {
                    format!("VtkCell_{}_{}n", cell_type, stride)
                };
                order.push(StagingBlk {
                    cell_type,
                    stride,
                    name,
                    entity_ids: Vec::new(),
                    connectivity: Vec::new(),
                });
                order.len() - 1
            }
        };
        order[idx].entity_ids.push(*gid);
        *gid += 1;
        for &n in nodes0 {
            order[idx].connectivity.push(n + 1);
        }
    }

    let n_cells = types.len().min(offsets.len());
    let mut expansion: Vec<i32> = Vec::with_capacity(n_cells);
    let mut conn_pos: usize = 0;
    for c in 0..n_cells {
        let end = offsets[c] as usize;
        let nodes: Vec<i32> = connectivity
            .iter()
            .skip(conn_pos)
            .take(end.saturating_sub(conn_pos))
            .copied()
            .collect();
        conn_pos = end;
        let cell_type = types[c];
        let before = gid;
        match cell_type {
            POLY_VERTEX => {
                for &n in &nodes {
                    emit(&mut order, &mut stride_count, &mut gid, VERTEX, &[n]);
                }
            }
            POLY_LINE => {
                for i in 0..nodes.len().saturating_sub(1) {
                    emit(&mut order, &mut stride_count, &mut gid, LINE, &[nodes[i], nodes[i + 1]]);
                }
            }
            POLYGON => {
                if nodes.len() == 3 {
                    emit(&mut order, &mut stride_count, &mut gid, TRIANGLE, &nodes);
                } else if nodes.len() == 4 {
                    emit(&mut order, &mut stride_count, &mut gid, QUAD, &nodes);
                } else if nodes.len() > 4 {
                    for i in 1..nodes.len() - 1 {
                        emit(
                            &mut order,
                            &mut stride_count,
                            &mut gid,
                            TRIANGLE,
                            &[nodes[0], nodes[i], nodes[i + 1]],
                        );
                    }
                }
            }
            TRIANGLE_STRIP => {
                for i in 0..nodes.len().saturating_sub(2) {
                    if i % 2 == 0 {
                        emit(&mut order, &mut stride_count, &mut gid, TRIANGLE, &[nodes[i], nodes[i + 1], nodes[i + 2]]);
                    } else {
                        emit(&mut order, &mut stride_count, &mut gid, TRIANGLE, &[nodes[i + 1], nodes[i], nodes[i + 2]]);
                    }
                }
            }
            _ => {
                if !nodes.is_empty() {
                    emit(&mut order, &mut stride_count, &mut gid, cell_type, &nodes);
                }
            }
        }
        expansion.push(gid - before);
        if gid == before {
            diagnostics.push(ObjDiagnostic {
                line: 0,
                message: format!("Cell {} (VTK type {}) has too few nodes and was skipped.", c + 1, cell_type),
            });
        }
    }

    let blocks = order
        .into_iter()
        .map(|b| ObjBlock {
            name: b.name,
            vtk_cell_type: b.cell_type,
            stride: b.stride,
            entity_ids: b.entity_ids,
            connectivity: b.connectivity,
        })
        .collect();
    (blocks, expansion, gid)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn parses_groups_and_negative_indices() {
        let text = "v 0 0 0\nv 1 0 0\nv 0 1 0\ng tri\nf -3 -2 -1\nl 1 2\n";
        let r = parse_obj(text.as_bytes()).unwrap();
        assert_eq!(r.coords, vec![0.0, 0.0, 0.0, 1.0, 0.0, 0.0, 0.0, 1.0, 0.0]);
        assert_eq!(r.groups.len(), 1);
        assert_eq!(r.groups[0].name, "tri");
        assert_eq!(r.groups[0].types, vec![POLYGON, POLY_LINE]);
        assert_eq!(r.groups[0].connectivity, vec![0, 1, 2, 0, 1]);
        assert!(r.diagnostics.is_empty());
    }

    #[test]
    fn invalid_reference_is_diagnosed_and_skipped() {
        let text = "v 0 0 0\nf 1 9\n";
        let r = parse_obj(text.as_bytes()).unwrap();
        assert_eq!(r.groups.len(), 0);
        assert_eq!(r.diagnostics.len(), 1);
        assert_eq!(r.diagnostics[0].line, 2);
    }
}

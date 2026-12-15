//! PLY parser (roadmap item 87, PLY phase).
//!
//! Mirrors `src/parser/plyParser.ts`: the header walk (format, elements,
//! properties) and the element loops — vertex extras become nodal fields,
//! the first list property of a face element becomes POLYGON cells, vertex1/
//! vertex2 edges become LINE cells, unknown elements are consumed. Cell
//! normalization reuses the OBJ phase's `build_blocks` mirror.
//!
//! Anything the header walk cannot mirror exactly (unknown format, unknown
//! property types, non-ASCII bodies) returns `Unsupported` and the caller
//! falls back to the TypeScript parser, which owns those diagnostics. A
//! truncated binary body mirrors the TS path instead: the error becomes a
//! diagnostic and the partially read mesh is returned.

use crate::fxhash::FxHashMap;
use crate::obj::{build_blocks, js_number, ObjBlock, ObjDiagnostic};

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
enum PlyType {
    I8,
    U8,
    I16,
    U16,
    I32,
    U32,
    I64,
    U64,
    F32,
    F64,
}

impl PlyType {
    fn from_name(name: &str) -> Option<PlyType> {
        Some(match name.to_ascii_lowercase().as_str() {
            "int8" | "char" => PlyType::I8,
            "uint8" | "uchar" | "unsigned_char" => PlyType::U8,
            "int16" | "short" => PlyType::I16,
            "uint16" | "ushort" | "unsigned_short" => PlyType::U16,
            "int32" | "int" | "long" => PlyType::I32,
            "uint32" | "uint" | "unsigned_int" | "unsigned_long" => PlyType::U32,
            "int64" | "vtkidtype" => PlyType::I64,
            "uint64" => PlyType::U64,
            "float32" | "float" => PlyType::F32,
            "float64" | "double" => PlyType::F64,
            // The TS table aliases "short"/"unsigned_short" to int16/uint16
            // respectively; handled by the arms above via the alias comments.
            _ => return None,
        })
    }
    fn size(self) -> usize {
        match self {
            PlyType::I8 | PlyType::U8 => 1,
            PlyType::I16 | PlyType::U16 => 2,
            PlyType::I32 | PlyType::U32 | PlyType::F32 => 4,
            PlyType::I64 | PlyType::U64 | PlyType::F64 => 8,
        }
    }
    fn read(self, buf: &[u8], pos: usize, le: bool) -> f64 {
        match self {
            PlyType::I8 => buf[pos] as i8 as f64,
            PlyType::U8 => buf[pos] as f64,
            PlyType::I16 => {
                let v = if le { i16::from_le_bytes([buf[pos], buf[pos + 1]]) } else { i16::from_be_bytes([buf[pos], buf[pos + 1]]) };
                v as f64
            }
            PlyType::U16 => {
                let v = if le { u16::from_le_bytes([buf[pos], buf[pos + 1]]) } else { u16::from_be_bytes([buf[pos], buf[pos + 1]]) };
                v as f64
            }
            PlyType::I32 => {
                let v = if le { i32::from_le_bytes([buf[pos], buf[pos + 1], buf[pos + 2], buf[pos + 3]]) } else { i32::from_be_bytes([buf[pos], buf[pos + 1], buf[pos + 2], buf[pos + 3]]) };
                v as f64
            }
            PlyType::U32 => {
                let v = if le { u32::from_le_bytes([buf[pos], buf[pos + 1], buf[pos + 2], buf[pos + 3]]) } else { u32::from_be_bytes([buf[pos], buf[pos + 1], buf[pos + 2], buf[pos + 3]]) };
                v as f64
            }
            PlyType::I64 => {
                let b: [u8; 8] = buf[pos..pos + 8].try_into().unwrap();
                (if le { i64::from_le_bytes(b) } else { i64::from_be_bytes(b) }) as f64
            }
            PlyType::U64 => {
                let b: [u8; 8] = buf[pos..pos + 8].try_into().unwrap();
                (if le { u64::from_le_bytes(b) } else { u64::from_be_bytes(b) }) as f64
            }
            PlyType::F32 => {
                let v = if le { f32::from_le_bytes([buf[pos], buf[pos + 1], buf[pos + 2], buf[pos + 3]]) } else { f32::from_be_bytes([buf[pos], buf[pos + 1], buf[pos + 2], buf[pos + 3]]) };
                v as f64
            }
            PlyType::F64 => {
                let b: [u8; 8] = buf[pos..pos + 8].try_into().unwrap();
                if le { f64::from_le_bytes(b) } else { f64::from_be_bytes(b) }
            }
        }
    }
}

#[derive(Debug, Clone)]
struct PlyProperty {
    name: String,
    is_list: bool,
    count_type: Option<PlyType>,
    value_type: PlyType,
}

#[derive(Debug, Clone)]
struct PlyElement {
    name: String,
    count: usize,
    props: Vec<PlyProperty>,
}

#[derive(Debug, Clone)]
pub struct PlyField {
    pub name: String,
    pub values: Vec<f64>,
}

#[derive(Debug, Clone)]
pub struct PlyResult {
    pub coords: Vec<f32>,
    pub blocks: Vec<ObjBlock>,
    pub fields: Vec<PlyField>,
    pub diagnostics: Vec<ObjDiagnostic>,
}

#[derive(Debug)]
pub enum PlyError {
    /// The TypeScript parser handles this input (and its diagnostics) better.
    Unsupported(&'static str),
}

enum Source<'a> {
    Ascii { tokens: Vec<String>, pos: usize },
    Binary { buf: &'a [u8], pos: usize, le: bool },
}

impl<'a> Source<'a> {
    fn next(&mut self, t: PlyType) -> Result<f64, String> {
        match self {
            Source::Ascii { tokens, pos } => {
                let tok = tokens.get(*pos).map(|s| s.as_str()).unwrap_or("");
                *pos += 1;
                // Hex/octal/binary literals are refused up front (the ASCII
                // gate below), so js_number cannot error here.
                Ok(js_number(tok).unwrap_or(0.0))
            }
            Source::Binary { buf, pos, le } => {
                if *pos + t.size() > buf.len() {
                    return Err("Unexpected end of PLY binary data.".to_string());
                }
                let v = t.read(buf, *pos, *le);
                *pos += t.size();
                Ok(v)
            }
        }
    }
}

fn find_subslice(haystack: &[u8], needle: &[u8]) -> Option<usize> {
    haystack.windows(needle.len()).position(|w| w == needle)
}

pub fn parse_ply(buf: &[u8]) -> Result<PlyResult, PlyError> {
    let unsupported = |m: &'static str| Err(PlyError::Unsupported(m));
    if buf.len() < 4 || &buf[..3] != b"ply" {
        return unsupported("not a PLY file");
    }
    let header_end = match find_subslice(buf, b"end_header") {
        Some(p) => p,
        None => return unsupported("missing end_header"),
    };
    let body_start = match buf[header_end..].iter().position(|&b| b == b'\n') {
        Some(rel) => header_end + rel + 1,
        None => buf.len(),
    };
    let header_text = String::from_utf8_lossy(&buf[..header_end]).to_string();
    #[derive(PartialEq, Clone, Copy)]
    enum Fmt {
        Ascii,
        Little,
        Big,
    }
    let mut format: Option<Fmt> = None;
    let mut elements: Vec<PlyElement> = Vec::new();
    for raw in header_text.split('\n') {
        let raw = raw.strip_suffix('\r').unwrap_or(raw);
        let toks: Vec<&str> = raw.split_whitespace().collect();
        if toks.is_empty() {
            continue;
        }
        match toks[0] {
            "format" => {
                format = Some(match toks.get(1).copied() {
                    Some("ascii") => Fmt::Ascii,
                    Some("binary_little_endian") => Fmt::Little,
                    Some("binary_big_endian") => Fmt::Big,
                    _ => return unsupported("unknown PLY format"),
                });
            }
            "element" => elements.push(PlyElement {
                name: toks.get(1).copied().unwrap_or("").to_string(),
                count: toks.get(2).and_then(|s| s.parse::<usize>().ok()).unwrap_or(0),
                props: Vec::new(),
            }),
            "property" => {
                let Some(el) = elements.last_mut() else { continue };
                if toks.get(1) == Some(&"list") {
                    let (Some(ct), Some(vt)) = (
                        toks.get(2).and_then(|s| PlyType::from_name(s)),
                        toks.get(3).and_then(|s| PlyType::from_name(s)),
                    ) else {
                        return unsupported("unknown list property types");
                    };
                    el.props.push(PlyProperty {
                        name: toks.get(4).copied().unwrap_or("").to_string(),
                        is_list: true,
                        count_type: Some(ct),
                        value_type: vt,
                    });
                } else {
                    let Some(vt) = toks.get(1).and_then(|s| PlyType::from_name(s)) else {
                        return unsupported("unknown property type");
                    };
                    el.props.push(PlyProperty {
                        name: toks.get(2).copied().unwrap_or("").to_string(),
                        is_list: false,
                        count_type: None,
                        value_type: vt,
                    });
                }
            }
            _ => {}
        }
    }
    let format = match format {
        Some(f) => f,
        None => return unsupported("no format line"),
    };

    // ASCII bodies with non-ASCII bytes tokenize differently in JS (latin1
    // \s includes NBSP); refuse those to the TS parser.
    let mut source: Source;
    let body = &buf[body_start.min(buf.len())..];
    match format {
        Fmt::Ascii => {
            if body.iter().any(|&b| b >= 128) {
                return unsupported("non-ASCII ascii body");
            }
            // latin1 decode (bytes are ASCII here, so char == byte).
            let body_text: String = body.iter().map(|&b| b as char).collect();
            let tokens: Vec<String> = body_text.split_whitespace().map(|s| s.to_string()).collect();
            // JS Number() accepts hex/octal/binary literals Rust's parser
            // rejects; refuse the whole file to the TS oracle instead of
            // desyncing the token stream.
            for tok in &tokens {
                let unsigned = tok.strip_prefix(['-', '+']).unwrap_or(tok);
                let b = unsigned.as_bytes();
                if b.len() > 2 && b[0] == b'0' && matches!(b[1], b'x' | b'X' | b'b' | b'B' | b'o' | b'O') {
                    return unsupported("hex/octal/binary numeric literal");
                }
            }
            source = Source::Ascii { tokens, pos: 0 };
        }
        Fmt::Little => {
            source = Source::Binary { buf: body, pos: 0, le: true };
        }
        Fmt::Big => {
            source = Source::Binary { buf: body, pos: 0, le: false };
        }
    }

    let mut diagnostics: Vec<ObjDiagnostic> = Vec::new();
    let mut coords: Vec<f32> = Vec::new();
    let mut field_values: FxHashMap<String, Vec<f64>> = FxHashMap::default();
    let mut field_order: Vec<String> = Vec::new();
    let mut cell_types: Vec<u32> = Vec::new();
    let mut cell_offsets: Vec<u32> = Vec::new();
    let mut cell_conn: Vec<i32> = Vec::new();
    let mut vertex_count: usize = 0;

    const POLY_LINE: u32 = 4;
    const POLYGON: u32 = 7;

    let mut run = |source: &mut Source| -> Result<(), String> {
        for el in &elements {
            if el.name == "vertex" {
                vertex_count = el.count;
                for p in &el.props {
                    if !p.is_list && p.name != "x" && p.name != "y" && p.name != "z" {
                        if !field_values.contains_key(&p.name) {
                            field_values.insert(p.name.clone(), Vec::new());
                            field_order.push(p.name.clone());
                        }
                    }
                }
                for _ in 0..el.count {
                    let (mut x, mut y, mut z) = (0.0f64, 0.0f64, 0.0f64);
                    for p in &el.props {
                        if p.is_list {
                            let n = source.next(p.count_type.unwrap())? as usize;
                            for _ in 0..n {
                                source.next(p.value_type)?;
                            }
                            continue;
                        }
                        let v = source.next(p.value_type)?;
                        match p.name.as_str() {
                            "x" => x = v,
                            "y" => y = v,
                            "z" => z = v,
                            other => {
                                field_values.get_mut(other).unwrap().push(v);
                            }
                        }
                    }
                    coords.push(x as f32);
                    coords.push(y as f32);
                    coords.push(z as f32);
                }
            } else if el.name == "face" {
                for i in 0..el.count {
                    let mut indices: Option<Vec<i32>> = None;
                    for p in &el.props {
                        if p.is_list {
                            let n = source.next(p.count_type.unwrap())? as usize;
                            let mut list = Vec::with_capacity(n);
                            for _ in 0..n {
                                list.push(source.next(p.value_type)? as i32);
                            }
                            if indices.is_none() {
                                indices = Some(list);
                            }
                        } else {
                            source.next(p.value_type)?;
                        }
                    }
                    let Some(indices) = indices else { continue };
                    if indices.iter().any(|&ix| ix < 0 || (ix as usize) >= vertex_count) {
                        diagnostics.push(ObjDiagnostic {
                            line: 0,
                            message: format!("Face {} references a vertex outside 0..{}; skipped.", i + 1, vertex_count.saturating_sub(1)),
                        });
                        continue;
                    }
                    cell_types.push(POLYGON);
                    cell_conn.extend_from_slice(&indices);
                    cell_offsets.push(cell_conn.len() as u32);
                }
            } else if el.name == "edge" {
                let i1 = el.props.iter().position(|p| !p.is_list && p.name == "vertex1");
                let i2 = el.props.iter().position(|p| !p.is_list && p.name == "vertex2");
                for i in 0..el.count {
                    let (mut v1, mut v2) = (-1i64, -1i64);
                    for (pi, p) in el.props.iter().enumerate() {
                        if p.is_list {
                            let n = source.next(p.count_type.unwrap())? as usize;
                            for _ in 0..n {
                                source.next(p.value_type)?;
                            }
                            continue;
                        }
                        let v = source.next(p.value_type)?;
                        if Some(pi) == i1 {
                            v1 = v as i64;
                        }
                        if Some(pi) == i2 {
                            v2 = v as i64;
                        }
                    }
                    if v1 >= 0 && (v1 as usize) < vertex_count && v2 >= 0 && (v2 as usize) < vertex_count {
                        cell_types.push(POLY_LINE);
                        cell_conn.push(v1 as i32);
                        cell_conn.push(v2 as i32);
                        cell_offsets.push(cell_conn.len() as u32);
                    } else {
                        diagnostics.push(ObjDiagnostic {
                            line: 0,
                            message: format!("Edge {} has invalid vertex refs; skipped.", i + 1),
                        });
                    }
                }
            } else {
                for _ in 0..el.count {
                    for p in &el.props {
                        if p.is_list {
                            let n = source.next(p.count_type.unwrap())? as usize;
                            for _ in 0..n {
                                source.next(p.value_type)?;
                            }
                        } else {
                            source.next(p.value_type)?;
                        }
                    }
                }
            }
        }
        Ok(())
    };

    if let Err(e) = run(&mut source) {
        diagnostics.push(ObjDiagnostic { line: 0, message: e });
    }

    let (blocks, _, _) = build_blocks(&cell_types, &cell_offsets, &cell_conn, &mut diagnostics, 1);
    let fields: Vec<PlyField> = field_order
        .iter()
        .filter_map(|name| {
            let values = field_values.get(name)?;
            if values.len() == coords.len() / 3 {
                Some(PlyField { name: name.clone(), values: values.clone() })
            } else {
                None
            }
        })
        .collect();

    Ok(PlyResult {
        coords,
        blocks,
        fields,
        diagnostics,
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn ascii_triangles_and_fields() {
        let text = "ply\nformat ascii 1.0\nelement vertex 3\nproperty float x\nproperty float y\nproperty float z\nproperty float temp\nelement face 1\nproperty list uchar int vertex_indices\nend_header\n0 0 0 10\n1 0 0 20\n0 1 0 30\n3 0 1 2\n";
        let r = parse_ply(text.as_bytes()).unwrap();
        assert_eq!(r.coords, vec![0.0, 0.0, 0.0, 1.0, 0.0, 0.0, 0.0, 1.0, 0.0]);
        assert_eq!(r.blocks.len(), 1);
        assert_eq!(r.blocks[0].connectivity, vec![1, 2, 3]);
        assert_eq!(r.fields.len(), 1);
        assert_eq!(r.fields[0].values, vec![10.0, 20.0, 30.0]);
    }
}

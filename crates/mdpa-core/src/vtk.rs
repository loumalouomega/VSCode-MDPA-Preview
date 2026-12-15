//! Legacy VTK **ASCII** parser (roadmap item 87, legacy-VTK phase).
//!
//! Mirrors the streaming `VtkLegacyParser` in `src/parser/vtkLegacyParser.ts`:
//! the 3-line header (a BINARY third line yields the same diagnostic and an
//! empty model), numeric-token collection for POINTS/CELLS/CELL_TYPES and
//! data arrays (only numeric tokens count, `Number()` semantics), and the
//! POINT_DATA/CELL_DATA modes (SCALARS+LOOKUP_TABLE, VECTORS, TENSORS, FIELD
//! arrays) with identical diagnostics. The stride walk and normalization
//! reuse the OBJ phase's `build_blocks`; elemental field realignment after
//! cell splitting stays in TypeScript (it consumes the returned expansion).
//!
//! Binary legacy VTK stays on the TypeScript parser (its DataView loop is
//! already fast, and this module never sees those buffers: the caller routes
//! by the format line). Non-ASCII bodies and JS hex/octal/binary numeric
//! literals return `Unsupported` and fall back to the TS parser.

use crate::obj::{build_blocks, js_number, js_parse_int, ObjBlock, ObjDiagnostic};

#[derive(Debug, Clone)]
pub struct VtkField {
    pub name: String,
    pub kind: String, // "Nodal" | "Elemental"
    pub components: usize,
    pub tuples: usize,
    pub values: Vec<f64>,
    pub numeric_type: String, // "float" | "integer"
}

#[derive(Debug, Clone)]
pub struct VtkResult {
    pub coords: Vec<f32>,
    pub blocks: Vec<ObjBlock>,
    /// Per input cell: how many output cells normalization produced.
    pub expansion: Vec<i32>,
    pub n_cells_actual: usize,
    pub fields: Vec<VtkField>,
    pub diagnostics: Vec<ObjDiagnostic>,
}

#[derive(Debug)]
pub enum VtkError {
    Unsupported(&'static str),
}

#[derive(Clone, Copy, PartialEq)]
enum Mode {
    Header,
    Top,
    DataTop,
    FieldNext,
}

struct Staging {
    line_num: usize,
    header_count: usize,
    is_binary: bool,
    collecting: bool,
    collect_buf: Vec<f64>,
    collect_need: usize,
    collect_what: CollectWhat,
    pending_field: (String, String),
    // Geometry
    n_points: usize,
    raw_coords: Vec<f64>,
    n_cells: usize,
    cell_token_total: usize,
    raw_cells: Vec<f64>,
    raw_cell_types: Vec<f64>,
    // Data sections
    data_kind: Option<&'static str>,
    n_arrays_left: usize,
    scalar_numeric_type: String,
    scalar_name: String,
    scalar_ncomp: usize,
    lookup_pending: bool,
    mode: Mode,
    fields: Vec<VtkField>,
    diagnostics: Vec<ObjDiagnostic>,
}

// What the collector is filling, so completion can dispatch like the TS
// callbacks do.
#[derive(Clone, Copy, PartialEq)]
enum CollectWhat {
    Coords,
    Cells,
    CellTypes,
    FieldArray {
        kind: &'static str,
        name_idx: usize, // index into pending field names built inline below
        ncomp: usize,
        ntuples: usize,
    },
}

fn js_round(x: f64) -> f64 {
    // JS Math.round: half towards +Infinity.
    (x + 0.5).floor()
}

fn numeric_category(type_name: &str) -> &'static str {
    let t = type_name.to_ascii_lowercase();
    if t == "float" || t == "double" {
        "float"
    } else {
        "integer"
    }
}

impl Staging {
    fn diag(&mut self, msg: String) {
        self.diagnostics.push(ObjDiagnostic {
            line: self.line_num,
            message: msg,
        });
    }

    fn feed_line(&mut self, raw: &str) -> Result<(), VtkError> {
        self.line_num += 1;
        let no_comment = match raw.find("//") {
            Some(ci) => &raw[..ci],
            None => raw,
        };
        let line = no_comment.trim_matches(|c: char| c.is_ascii_whitespace());
        if line.is_empty() {
            return Ok(());
        }
        if self.mode == Mode::Header {
            self.header_count += 1;
            if self.header_count == 3 {
                if line.eq_ignore_ascii_case("BINARY") {
                    self.is_binary = true;
                    self.diag("Binary VTK format is not supported; only ASCII is previewed.".to_string());
                }
                self.mode = Mode::Top;
            }
            return Ok(());
        }
        if self.is_binary {
            return Ok(());
        }
        if self.collecting {
            for tok in line.split_whitespace() {
                if self.collect_buf.len() >= self.collect_need {
                    break;
                }
                match js_number(tok) {
                    Ok(v) => {
                        if !v.is_nan() {
                            self.collect_buf.push(v);
                        }
                    }
                    Err(_) => return Err(VtkError::Unsupported("hex/octal/binary literal")),
                }
            }
            if self.collect_buf.len() >= self.collect_need {
                self.collecting = false;
                let toks = std::mem::take(&mut self.collect_buf);
                self.finish_collect(toks);
            }
            return Ok(());
        }
        self.process_keyword(line)
    }

    fn finish_collect(&mut self, toks: Vec<f64>) {
        match self.collect_what {
            CollectWhat::Coords => self.raw_coords = toks,
            CollectWhat::Cells => self.raw_cells = toks,
            CollectWhat::CellTypes => self.raw_cell_types = toks,
            CollectWhat::FieldArray { kind, name_idx, ncomp, ntuples } => {
                let (name, numeric) = {
                    let p = &self.pending_field;
                    (p.0.clone(), p.1.clone())
                };
                let _ = name_idx;
                self.fields.push(VtkField {
                    name,
                    kind: kind.to_string(),
                    components: ncomp,
                    tuples: ntuples,
                    values: toks,
                    numeric_type: numeric,
                });
                self.mode = Mode::DataTop;
                if self.n_arrays_left > 0 {
                    self.mode = Mode::FieldNext;
                }
            }
        }
    }

    fn begin_collect(&mut self, need: usize, what: CollectWhat) {
        self.collect_buf.clear();
        self.collect_need = need;
        self.collect_what = what;
        self.collecting = need > 0;
        if need == 0 {
            self.finish_collect(Vec::new());
        }
    }

    fn parse_int_or0(tok: Option<&str>) -> i64 {
        tok.and_then(js_parse_int).unwrap_or(0)
    }

    fn process_keyword(&mut self, line: &str) -> Result<(), VtkError> {
        let toks: Vec<&str> = line.split_whitespace().collect();
        let kw_up = toks[0].to_ascii_uppercase();
        let kw = kw_up.as_str();
        if kw == "POINT_DATA" {
            self.data_kind = Some("Nodal");
            self.mode = Mode::DataTop;
            self.n_arrays_left = 0;
            self.lookup_pending = false;
            return Ok(());
        }
        if kw == "CELL_DATA" {
            self.data_kind = Some("Elemental");
            self.mode = Mode::DataTop;
            self.n_arrays_left = 0;
            self.lookup_pending = false;
            return Ok(());
        }
        if self.mode == Mode::Top {
            if kw == "DATASET" {
                return Ok(());
            }
            if kw == "POINTS" {
                self.n_points = Self::parse_int_or0(toks.get(1).copied()) as usize;
                let need = self.n_points * 3;
                self.begin_collect(need, CollectWhat::Coords);
                return Ok(());
            }
            if kw == "CELLS" {
                self.n_cells = Self::parse_int_or0(toks.get(1).copied()) as usize;
                self.cell_token_total = Self::parse_int_or0(toks.get(2).copied()) as usize;
                let need = self.cell_token_total;
                self.begin_collect(need, CollectWhat::Cells);
                return Ok(());
            }
            if kw == "CELL_TYPES" {
                let n = Self::parse_int_or0(toks.get(1).copied()) as usize;
                self.begin_collect(n, CollectWhat::CellTypes);
                return Ok(());
            }
            return Ok(());
        }
        if self.mode == Mode::DataTop || self.mode == Mode::FieldNext {
            self.process_data_keyword(kw, &toks)
        } else {
            Ok(())
        }
    }

    fn process_data_keyword(&mut self, kw: &str, toks: &[&str]) -> Result<(), VtkError> {
        if self.lookup_pending {
            if kw == "LOOKUP_TABLE" {
                self.lookup_pending = false;
                let n_t = if self.data_kind == Some("Nodal") { self.n_points } else { self.n_cells };
                let name = self.scalar_name.clone();
                let ncomp = self.scalar_ncomp;
                let kind = self.data_kind.unwrap();
                let numeric = self.scalar_numeric_type.clone();
                self.pending_field = (name, numeric);
                self.begin_collect(
                    n_t * ncomp,
                    CollectWhat::FieldArray { kind, name_idx: 0, ncomp, ntuples: n_t },
                );
            } else {
                self.lookup_pending = false;
                self.diag(format!("Expected LOOKUP_TABLE, got: {}", toks.join(" ")));
                return self.process_data_keyword(kw, toks);
            }
            return Ok(());
        }

        if kw == "FIELD" {
            self.n_arrays_left = Self::parse_int_or0(toks.get(2).copied()) as usize;
            self.mode = if self.n_arrays_left > 0 { Mode::FieldNext } else { Mode::DataTop };
            return Ok(());
        }

        if self.mode == Mode::FieldNext && self.n_arrays_left > 0 {
            let name = toks[0].to_string();
            let ncomp = (Self::parse_int_or0(toks.get(1).copied()) as usize).max(1);
            let ntuples = Self::parse_int_or0(toks.get(2).copied()) as usize;
            let kind = self.data_kind.unwrap();
            let numeric = numeric_category(toks.get(3).copied().unwrap_or("float")).to_string();
            self.n_arrays_left -= 1;
            self.pending_field = (name, numeric);
            self.begin_collect(
                ncomp * ntuples,
                CollectWhat::FieldArray { kind, name_idx: 0, ncomp, ntuples },
            );
            return Ok(());
        }

        if kw == "SCALARS" {
            self.scalar_numeric_type = numeric_category(toks.get(2).copied().unwrap_or("float")).to_string();
            self.scalar_name = toks.get(1).copied().unwrap_or("SCALAR").to_string();
            self.scalar_ncomp = match toks.get(3) {
                Some(t) => (js_parse_int(t).unwrap_or(1) as usize).max(1),
                None => 1,
            };
            // TS: parseInt(toks[3], 10) || 1 — a 0 becomes 1.
            if self.scalar_ncomp == 0 {
                self.scalar_ncomp = 1;
            }
            self.lookup_pending = true;
            return Ok(());
        }

        if kw == "VECTORS" {
            let name = toks.get(1).copied().unwrap_or("VECTORS").to_string();
            let n_t = if self.data_kind == Some("Nodal") { self.n_points } else { self.n_cells };
            let kind = self.data_kind.unwrap();
            let numeric = numeric_category(toks.get(2).copied().unwrap_or("float")).to_string();
            self.pending_field = (name, numeric);
            self.begin_collect(n_t * 3, CollectWhat::FieldArray { kind, name_idx: 0, ncomp: 3, ntuples: n_t });
            return Ok(());
        }

        if kw == "TENSORS" {
            let name = toks.get(1).copied().unwrap_or("TENSORS").to_string();
            let n_t = if self.data_kind == Some("Nodal") { self.n_points } else { self.n_cells };
            let kind = self.data_kind.unwrap();
            let numeric = numeric_category(toks.get(2).copied().unwrap_or("float")).to_string();
            self.pending_field = (name, numeric);
            self.begin_collect(n_t * 9, CollectWhat::FieldArray { kind, name_idx: 0, ncomp: 9, ntuples: n_t });
            return Ok(());
        }
        Ok(())
    }
}

pub fn parse_vtk(bytes: &[u8]) -> Result<VtkResult, VtkError> {
    if bytes.iter().any(|&b| b >= 128) {
        return Err(VtkError::Unsupported("non-ASCII input"));
    }
    let text: String = bytes.iter().map(|&b| b as char).collect();
    let mut st = Staging {
        line_num: 0,
        header_count: 0,
        is_binary: false,
        collecting: false,
        collect_buf: Vec::new(),
        collect_need: 0,
        collect_what: CollectWhat::Coords,
        pending_field: (String::new(), String::new()),
        n_points: 0,
        raw_coords: Vec::new(),
        n_cells: 0,
        cell_token_total: 0,
        raw_cells: Vec::new(),
        raw_cell_types: Vec::new(),
        data_kind: None,
        n_arrays_left: 0,
        scalar_numeric_type: "float".to_string(),
        scalar_name: String::new(),
        scalar_ncomp: 1,
        lookup_pending: false,
        mode: Mode::Header,
        fields: Vec::new(),
        diagnostics: Vec::new(),
    };
    for line in text.split('\n') {
        let line = line.strip_suffix('\r').unwrap_or(line);
        st.feed_line(line)?;
    }

    // Stride walk + normalization (the TS buildModel tail, blocks half).
    let n_cells_actual = st.n_cells.min(st.raw_cell_types.len());
    if st.raw_cell_types.len() != st.n_cells && st.n_cells > 0 {
        st.diagnostics.push(ObjDiagnostic {
            line: 0,
            message: format!(
                "CELL_TYPES count ({}) differs from CELLS count ({}); using {}.",
                st.raw_cell_types.len(),
                st.n_cells,
                n_cells_actual
            ),
        });
    }
    let mut types: Vec<u32> = Vec::with_capacity(n_cells_actual);
    let mut offsets: Vec<u32> = Vec::with_capacity(n_cells_actual);
    let mut connectivity: Vec<i32> = Vec::new();
    let mut cell_pos: usize = 0;
    for c in 0..n_cells_actual {
        let stride = js_round(st.raw_cells.get(cell_pos).copied().unwrap_or(0.0)) as i32;
        cell_pos += 1;
        for k in 0..stride.max(0) as usize {
            connectivity.push(js_round(st.raw_cells.get(cell_pos + k).copied().unwrap_or(0.0)) as i32);
        }
        cell_pos += stride.max(0) as usize;
        types.push(st.raw_cell_types[c] as u32);
        offsets.push(connectivity.len() as u32);
    }
    let (blocks, expansion, _) = build_blocks(&types, &offsets, &connectivity, &mut st.diagnostics, 1);

    Ok(VtkResult {
        coords: st.raw_coords.iter().map(|&v| v as f32).collect(),
        blocks,
        expansion,
        n_cells_actual,
        fields: st.fields,
        diagnostics: st.diagnostics,
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn ascii_grid_with_scalars_and_vectors() {
        let text = "# vtk DataFile Version 3.0\nt\nASCII\nDATASET UNSTRUCTURED_GRID\nPOINTS 4 float\n0 0 0 1 0 0 1 1 0 0 1 0\nCELLS 2 8\n3 0 1 2 3 0 2 3\nCELL_TYPES 2\n5 5\nPOINT_DATA 4\nSCALARS temp float\nLOOKUP_TABLE default\n10 20 30 40\nVECTORS vel float\n1 0 0 0 1 0 0 0 1 1 1 1\n";
        let r = parse_vtk(text.as_bytes()).unwrap();
        assert_eq!(r.coords.len(), 12);
        assert_eq!(r.blocks.len(), 1);
        assert_eq!(r.blocks[0].connectivity, vec![1, 2, 3, 1, 3, 4]);
        assert_eq!(r.fields.len(), 2);
        assert_eq!(r.fields[0].name, "temp");
        assert_eq!(r.fields[1].components, 3);
    }
}

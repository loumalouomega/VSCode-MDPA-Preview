//! STL parser (ASCII and binary) with vertex welding (roadmap item 87, Phase 3a).
//!
//! Mirrors `src/parser/stlParser.ts`. Vertices are welded by the same key the
//! TypeScript parser builds with `x.toFixed(6)` for each coordinate, reproduced
//! exactly here (round half up on exact ties, `-0.000000` distinct from
//! `0.000000`, NaN/±Infinity as their own keys), so the welded node list,
//! connectivity and diagnostics are identical.
//!
//! ASCII input that the TypeScript path would read differently (non-ASCII bytes,
//! hex/octal/binary numeric literals) is refused with `Unsupported`, and the
//! caller falls back to the TypeScript parser for that file.

use std::collections::HashMap;
use std::hash::{BuildHasherDefault, Hasher};

/// One coordinate's weld-key component, equal exactly when the two
/// `toFixed(6)` strings are equal.
#[derive(Clone, Copy, PartialEq, Eq, Hash)]
enum CoordKey {
    /// `|x| < 2^33`: sign of `x < 0` and the 6-decimal integer `n`.
    Fixed(bool, u64),
    /// Larger magnitudes: distinct doubles always give distinct strings, so the
    /// bit pattern is an equivalent key.
    Bits(u64),
    NaN,
}

fn coord_key(x: f64) -> CoordKey {
    if x.is_nan() {
        return CoordKey::NaN;
    }
    let ax = x.abs();
    if !(ax < 8_589_934_592.0) {
        // 2^33 and above, and ±Infinity: ulp > 1e-6, so rounding never merges
        // two distinct doubles; `toFixed` gives distinct strings.
        return CoordKey::Bits(x.to_bits());
    }
    CoordKey::Fixed(x < 0.0, fixed6(ax))
}

/// `round_half_up(ax * 10^6)` computed exactly from the double's bits.
fn fixed6(ax: f64) -> u64 {
    if ax == 0.0 {
        return 0;
    }
    let bits = ax.to_bits();
    let exp = ((bits >> 52) & 0x7ff) as i32;
    let frac = bits & ((1u64 << 52) - 1);
    let (mant, e) = if exp == 0 {
        (frac, -1074)
    } else {
        (frac | (1u64 << 52), exp - 1075)
    };
    // ax = mant * 2^e, ax < 2^33.
    let scaled = (mant as u128) * 1_000_000u128;
    if e >= 0 {
        return (scaled << e) as u64;
    }
    let s = (-e) as u32;
    if s >= 120 {
        // ax*1e6 < 2^53 * 2^20 * 2^-120: far below 0.5.
        return 0;
    }
    let q = scaled >> s;
    let r = scaled - (q << s);
    // Half up: 2r >= 2^s.
    if (r << 1) >= (1u128 << s) {
        (q + 1) as u64
    } else {
        q as u64
    }
}

/// Small multiplicative hasher (FxHash-style); keys are not attacker-chosen
/// collisions of interest and SipHash is the main cost otherwise.
#[derive(Default)]
struct FxHasher(u64);

impl Hasher for FxHasher {
    fn finish(&self) -> u64 {
        self.0
    }
    fn write(&mut self, bytes: &[u8]) {
        for &b in bytes {
            self.add(b as u64);
        }
    }
    fn write_u8(&mut self, i: u8) {
        self.add(i as u64);
    }
    fn write_u64(&mut self, i: u64) {
        self.add(i);
    }
    fn write_usize(&mut self, i: usize) {
        self.add(i as u64);
    }
    fn write_isize(&mut self, i: isize) {
        self.add(i as u64);
    }
}

impl FxHasher {
    #[inline]
    fn add(&mut self, v: u64) {
        self.0 = (self.0.rotate_left(5) ^ v).wrapping_mul(0x51_7c_c1_b7_27_22_0a_95);
    }
}

type FxMap<K, V> = HashMap<K, V, BuildHasherDefault<FxHasher>>;

struct Welder {
    by_key: FxMap<[CoordKey; 3], u32>,
    coords: Vec<f64>,
}

impl Welder {
    fn new() -> Self {
        Welder { by_key: FxMap::default(), coords: Vec::new() }
    }

    fn index(&mut self, x: f64, y: f64, z: f64) -> u32 {
        let key = [coord_key(x), coord_key(y), coord_key(z)];
        let next = (self.coords.len() / 3) as u32;
        let idx = *self.by_key.entry(key).or_insert(next);
        if idx == next {
            self.coords.extend_from_slice(&[x, y, z]);
        }
        idx
    }
}

pub struct StlSolid {
    pub name: String,
    pub entity_ids: Vec<i32>,
    /// 1-based welded node indices, 3 per facet.
    pub connectivity: Vec<i32>,
}

pub struct StlDiagnostic {
    pub line: u32,
    pub message: String,
}

pub struct StlResult {
    pub coords: Vec<f32>,
    pub node_count: usize,
    /// Solids with at least one facet, in file order.
    pub solids: Vec<StlSolid>,
    pub diagnostics: Vec<StlDiagnostic>,
}

#[derive(Debug)]
pub enum StlError {
    /// The TypeScript parser would read this input differently; fall back.
    Unsupported(&'static str),
}

/// Same test as `isBinaryStl` in stlParser.ts.
pub fn is_binary_stl(buf: &[u8]) -> bool {
    if buf.len() >= 84 {
        let count = u32::from_le_bytes([buf[80], buf[81], buf[82], buf[83]]) as u64;
        if 84 + count * 50 == buf.len() as u64 {
            return true;
        }
    }
    let head = &buf[..buf.len().min(1024)];
    // /^\s*solid\b/ over latin1: \s includes U+00A0 (byte 0xA0) and U+0085?
    // JS \s covers \t\n\v\f\r space, U+00A0, U+FEFF and the Zs/line separators;
    // in latin1 only 0x09-0x0D, 0x20 and 0xA0 qualify.
    let mut i = 0;
    while i < head.len() && matches!(head[i], 0x09..=0x0d | 0x20 | 0xa0) {
        i += 1;
    }
    if head.len() >= i + 5 && &head[i..i + 5] == b"solid" {
        // \b: next char must not be a word char [A-Za-z0-9_] (or end).
        let next = head.get(i + 5).copied();
        let word = matches!(next, Some(b'A'..=b'Z' | b'a'..=b'z' | b'0'..=b'9' | b'_'));
        if !word {
            return false;
        }
    }
    true
}

pub fn parse_stl(buf: &[u8]) -> Result<StlResult, StlError> {
    if buf.is_empty() {
        return Ok(StlResult {
            coords: Vec::new(),
            node_count: 0,
            solids: Vec::new(),
            diagnostics: vec![StlDiagnostic { line: 0, message: "Empty STL file.".into() }],
        });
    }
    if is_binary_stl(buf) {
        Ok(parse_binary(buf))
    } else {
        parse_ascii(buf)
    }
}

fn finish(welder: Welder, solids: Vec<StlSolid>, diagnostics: Vec<StlDiagnostic>) -> StlResult {
    let node_count = welder.coords.len() / 3;
    StlResult {
        coords: welder.coords.iter().map(|&v| v as f32).collect(),
        node_count,
        solids: solids.into_iter().filter(|s| !s.entity_ids.is_empty()).collect(),
        diagnostics,
    }
}

fn parse_binary(buf: &[u8]) -> StlResult {
    let mut welder = Welder::new();
    let mut diagnostics = Vec::new();
    let declared = if buf.len() >= 84 {
        u32::from_le_bytes([buf[80], buf[81], buf[82], buf[83]]) as u64
    } else {
        0
    };
    let fits = (buf.len().saturating_sub(84) / 50) as u64;
    let n = declared.min(fits) as usize;
    if declared != fits {
        diagnostics.push(StlDiagnostic {
            line: 0,
            message: format!(
                "Binary STL declares {} facet(s) but the file holds {}; using {}.",
                declared, fits, n
            ),
        });
    }
    let mut solid = StlSolid {
        name: "Facets".into(),
        entity_ids: Vec::with_capacity(n),
        connectivity: Vec::with_capacity(n * 3),
    };
    welder.by_key.reserve(n / 2 + 16);
    let rd = |o: usize| f32::from_le_bytes([buf[o], buf[o + 1], buf[o + 2], buf[o + 3]]) as f64;
    let mut off = 84;
    for f in 0..n {
        off += 12;
        for _ in 0..3 {
            let idx = welder.index(rd(off), rd(off + 4), rd(off + 8));
            off += 12;
            solid.connectivity.push(idx as i32 + 1);
        }
        off += 2;
        solid.entity_ids.push(f as i32 + 1);
    }
    let solids = if n > 0 { vec![solid] } else { Vec::new() };
    finish(welder, solids, diagnostics)
}

/// JS `String.prototype.trim` / `\s` restricted to ASCII (the caller refuses
/// non-ASCII input): tab, LF, VT, FF, CR, space.
#[inline]
fn is_ws(b: u8) -> bool {
    matches!(b, 0x09..=0x0d | 0x20)
}

fn trim(s: &[u8]) -> &[u8] {
    let mut a = 0;
    let mut b = s.len();
    while a < b && is_ws(s[a]) {
        a += 1;
    }
    while b > a && is_ws(s[b - 1]) {
        b -= 1;
    }
    &s[a..b]
}

fn starts_with_ci(s: &[u8], prefix: &[u8]) -> bool {
    s.len() >= prefix.len()
        && s[..prefix.len()].iter().zip(prefix).all(|(a, b)| a.to_ascii_lowercase() == *b)
}

/// `Number(token)` for a token with no whitespace. `Err` when the TypeScript
/// result could differ from what this function knows (non-decimal literals).
fn js_number(tok: Option<&[u8]>) -> Result<f64, StlError> {
    let t = match tok {
        None => return Ok(f64::NAN),
        Some(t) => t,
    };
    match t {
        b"Infinity" | b"+Infinity" => return Ok(f64::INFINITY),
        b"-Infinity" => return Ok(f64::NEG_INFINITY),
        _ => {}
    }
    if t.len() >= 2 && t[0] == b'0' && matches!(t[1], b'x' | b'X' | b'o' | b'O' | b'b' | b'B') {
        return Err(StlError::Unsupported("non-decimal numeric literal"));
    }
    if !is_js_decimal(t) {
        return Ok(f64::NAN);
    }
    // fast-float is correctly rounded, as is JS Number().
    match fast_float2::parse::<f64, _>(t) {
        Ok(v) => Ok(v),
        Err(_) => Ok(f64::NAN),
    }
}

/// `[+-]? (digits ('.' digits?)? | '.' digits) ([eE] [+-]? digits)?`
fn is_js_decimal(t: &[u8]) -> bool {
    let mut i = 0;
    if i < t.len() && (t[i] == b'+' || t[i] == b'-') {
        i += 1;
    }
    let int_start = i;
    while i < t.len() && t[i].is_ascii_digit() {
        i += 1;
    }
    let int_digits = i - int_start;
    let mut frac_digits = 0;
    if i < t.len() && t[i] == b'.' {
        i += 1;
        let fs = i;
        while i < t.len() && t[i].is_ascii_digit() {
            i += 1;
        }
        frac_digits = i - fs;
    }
    if int_digits == 0 && frac_digits == 0 {
        return false;
    }
    if i < t.len() && (t[i] == b'e' || t[i] == b'E') {
        i += 1;
        if i < t.len() && (t[i] == b'+' || t[i] == b'-') {
            i += 1;
        }
        let es = i;
        while i < t.len() && t[i].is_ascii_digit() {
            i += 1;
        }
        if i == es {
            return false;
        }
    }
    i == t.len()
}

fn parse_ascii(buf: &[u8]) -> Result<StlResult, StlError> {
    if buf.iter().any(|&b| b >= 0x80) {
        return Err(StlError::Unsupported("non-ASCII text"));
    }
    let mut welder = Welder::new();
    let mut diagnostics = Vec::new();
    let mut solids: Vec<StlSolid> = Vec::new();
    let mut current: Option<usize> = None;
    let mut facet: Vec<u32> = Vec::with_capacity(4);
    let mut in_facet = false;
    let mut gid: i32 = 1;
    let mut line_num: u32 = 0;

    // JS splits on /\r?\n/; the trim below removes a trailing \r either way.
    for raw in buf.split(|&b| b == b'\n') {
        line_num += 1;
        let line = trim(raw);
        if line.is_empty() {
            continue;
        }
        if starts_with_ci(line, b"solid") {
            let name = trim(&line[5..]);
            let name = if name.is_empty() {
                format!("Solid_{}", solids.len() + 1)
            } else {
                String::from_utf8_lossy(name).into_owned()
            };
            solids.push(StlSolid { name, entity_ids: Vec::new(), connectivity: Vec::new() });
            current = Some(solids.len() - 1);
        } else if starts_with_ci(line, b"endsolid") {
            current = None;
        } else if starts_with_ci(line, b"facet") {
            in_facet = true;
            facet.clear();
        } else if starts_with_ci(line, b"endfacet") {
            if let (Some(c), 3) = (current, facet.len()) {
                let s = &mut solids[c];
                s.entity_ids.push(gid);
                gid += 1;
                for &v in &facet {
                    s.connectivity.push(v as i32 + 1);
                }
            } else if facet.len() != 3 {
                diagnostics.push(StlDiagnostic {
                    line: line_num,
                    message: format!("Facet with {} vertices skipped (expected 3).", facet.len()),
                });
            }
            in_facet = false;
            facet.clear();
        } else if starts_with_ci(line, b"vertex") && in_facet {
            let mut parts = line.split(|&b| is_ws(b)).filter(|p| !p.is_empty());
            parts.next();
            let x = js_number(parts.next())?;
            let y = js_number(parts.next())?;
            let z = js_number(parts.next())?;
            if x.is_nan() || y.is_nan() || z.is_nan() {
                diagnostics.push(StlDiagnostic {
                    line: line_num,
                    message: format!("Malformed vertex line: {}", String::from_utf8_lossy(line)),
                });
            } else {
                facet.push(welder.index(x, y, z));
            }
        }
    }
    Ok(finish(welder, solids, diagnostics))
}

#[cfg(test)]
mod tests {
    use super::*;

    fn js_fixed(x: f64) -> (bool, u64) {
        match coord_key(x) {
            CoordKey::Fixed(n, v) => (n, v),
            _ => panic!(),
        }
    }

    #[test]
    fn ties_round_half_up() {
        // 1/128 = 0.0078125 exactly: JS toFixed(6) -> "0.007813".
        assert_eq!(js_fixed(0.0078125), (false, 7813));
        assert_eq!(js_fixed(-0.0078125), (true, 7813));
        assert_eq!(js_fixed(1.5), (false, 1_500_000));
        assert_eq!(js_fixed(0.0), (false, 0));
        assert_eq!(js_fixed(-0.0), (false, 0));
        assert_eq!(js_fixed(-1e-9), (true, 0));
    }

    #[test]
    fn welds_binary() {
        let mut buf = vec![0u8; 84];
        buf[80] = 2;
        for f in 0..2 {
            let mut rec = vec![0u8; 50];
            let verts: [[f32; 3]; 3] = if f == 0 {
                [[0., 0., 0.], [1., 0., 0.], [0., 1., 0.]]
            } else {
                [[1., 0., 0.], [1., 1., 0.], [0., 1., 0.]]
            };
            for (v, p) in verts.iter().enumerate() {
                for (c, val) in p.iter().enumerate() {
                    let o = 12 + v * 12 + c * 4;
                    rec[o..o + 4].copy_from_slice(&val.to_le_bytes());
                }
            }
            buf.extend(rec);
        }
        let r = parse_stl(&buf).unwrap();
        assert_eq!(r.node_count, 4);
        assert_eq!(r.solids[0].connectivity, vec![1, 2, 3, 2, 4, 3]);
    }
}

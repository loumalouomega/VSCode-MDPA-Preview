//! ASCII `<DataArray>` decoding, mirroring `parseAsciiNumbers` in `vtkXmlCore.ts`.

use wasm_bindgen::prelude::*;

/// The Latin-1 characters JS `\s` matches.
#[inline]
fn is_space(c: u8) -> bool {
    c == b' ' || (9..=13).contains(&c) || c == 0xa0
}

/// Every whitespace-separated number of `bytes`, tokens that are not one skipped.
/// `None` when a token is something other than digits, signs, a point and an
/// exponent (`nan`, `inf`, `0x10`): what `Number` makes of those is its business.
pub fn parse(bytes: &[u8]) -> Option<Vec<f64>> {
    let mut out: Vec<f64> = Vec::with_capacity(bytes.len() / 6 + 1);
    let mut i = 0;
    while i < bytes.len() {
        if is_space(bytes[i]) {
            i += 1;
            continue;
        }
        let start = i;
        let mut v = 0u64;
        while i < bytes.len() && bytes[i].is_ascii_digit() && i - start < 15 {
            v = v * 10 + (bytes[i] - b'0') as u64;
            i += 1;
        }
        if i > start && (i == bytes.len() || is_space(bytes[i])) {
            out.push(v as f64);
            continue;
        }
        while i < bytes.len() && !is_space(bytes[i]) {
            if !matches!(bytes[i], b'0'..=b'9' | b'+' | b'-' | b'.' | b'e' | b'E') {
                return None;
            }
            i += 1;
        }
        if let Ok(x) = fast_float2::parse::<f64, _>(&bytes[start..i]) {
            out.push(x);
        }
    }
    Some(out)
}

#[wasm_bindgen(js_name = parseAsciiNumbers)]
pub fn parse_ascii_numbers(bytes: &[u8]) -> Option<js_sys::Float64Array> {
    parse(bytes).map(|v| js_sys::Float64Array::from(v.as_slice()))
}

#[cfg(test)]
mod tests {
    use super::parse;

    #[test]
    fn numbers_garbage_and_refusals() {
        let v = parse(b" 1 -2.5\t+3e2\r\n.5 5. 1e 1-2 12345678901234567890\n").unwrap();
        assert_eq!(v, [1.0, -2.5, 300.0, 0.5, 5.0, 12345678901234567890.0]);
        assert!(parse(b"-0").unwrap()[0].is_sign_negative());
        assert_eq!(parse(b""), Some(vec![]));
        assert_eq!(parse(b"1 nan 2"), None);
        assert_eq!(parse(b"0x10"), None);
    }
}

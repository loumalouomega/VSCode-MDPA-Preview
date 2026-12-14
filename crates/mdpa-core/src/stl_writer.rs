//! ASCII STL writer formatting loop (roadmap item 87, STL-writer phase).
//!
//! Mirrors `src/parser/writers/stlWriter.ts` byte for byte: the triangle
//! walk itself stays in TS/Rust (`surfaceTrianglesHost`), this module only
//! renders the facet lines — unit normal with the `hypot || 1` guard, 12
//! `num()` values per facet via `num_fmt`, unescaped solid name.

use crate::num_fmt::push_num;

fn num_string(x: f64) -> String {
    let mut out: Vec<u8> = Vec::new();
    push_num(&mut out, x);
    String::from_utf8(out).unwrap()
}

/// `Math.hypot` mirror: scaled so intermediate squares cannot overflow.
/// V8's result and this one can differ by a few ulp; the 7-significant-digit
/// `num()` output absorbs that except on exact rounding boundaries, which
/// the parity tests pin down.
fn hypot3(x: f64, y: f64, z: f64) -> f64 {
    let m = x.abs().max(y.abs()).max(z.abs());
    if m == 0.0 {
        return 0.0;
    }
    if m.is_infinite() {
        return f64::INFINITY;
    }
    let (x, y, z) = (x / m, y / m, z / m);
    m * (x * x + y * y + z * z).sqrt()
}

pub fn build_stl_text(name: &str, coords: &[f32], tris: &[i32]) -> String {
    let mut out = String::new();
    out.push_str("solid ");
    out.push_str(name);
    out.push('\n');
    let mut t = 0usize;
    while t + 2 < tris.len() {
        let (a, b, d) = (
            tris[t] as usize * 3,
            tris[t + 1] as usize * 3,
            tris[t + 2] as usize * 3,
        );
        let c = |i: usize| coords[i] as f64;
        let (ux, uy, uz) = (c(b) - c(a), c(b + 1) - c(a + 1), c(b + 2) - c(a + 2));
        let (vx, vy, vz) = (c(d) - c(a), c(d + 1) - c(a + 1), c(d + 2) - c(a + 2));
        let (nx, ny, nz) = (
            uy * vz - uz * vy,
            uz * vx - ux * vz,
            ux * vy - uy * vx,
        );
        let len = hypot3(nx, ny, nz);
        let len = if len == 0.0 { 1.0 } else { len };
        out.push_str(&format!(
            "  facet normal {} {} {}\n    outer loop\n",
            num_string(nx / len),
            num_string(ny / len),
            num_string(nz / len)
        ));
        for p in [a, b, d] {
            out.push_str(&format!(
                "      vertex {} {} {}\n",
                num_string(c(p)),
                num_string(c(p + 1)),
                num_string(c(p + 2))
            ));
        }
        out.push_str("    endloop\n  endfacet\n");
        t += 3;
    }
    out.push_str("endsolid ");
    out.push_str(name);
    out.push('\n');
    out
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn renders_one_facet_with_unit_normal() {
        // Right triangle in the z=0 plane: normal is +z; degenerate facet
        // (repeated vertex) gets the 0 0 0 normal from the `|| 1` guard.
        let coords: Vec<f32> = vec![0.0, 0.0, 0.0, 1.0, 0.0, 0.0, 0.0, 1.0, 0.0];
        let text = build_stl_text("mesh", &coords, &[0, 1, 2, 0, 0, 0]);
        assert!(text.starts_with("solid mesh\n  facet normal 0 0 1\n"));
        assert!(text.contains("  facet normal 0 0 0\n"));
        assert!(text.ends_with("endsolid mesh\n"));
    }
}

//! Feature-angle smooth-shading point normals mirroring `computeFeatureNormals`
//! in `src/parser/render/featureNormals.ts` (roadmap item 87 follow-up).
//! Splits shared points by incident face-normal clusters at `featureDeg`,
//! accumulates angle-weighted normals, and returns the re-indexed point/poly
//! arrays. `featureDeg` is clamped to `cos_t` in TypeScript before entry.

use wasm_bindgen::prelude::*;

fn hypot3(a: f64, b: f64, c: f64) -> f64 {
    if a.is_infinite() || b.is_infinite() || c.is_infinite() {
        return f64::INFINITY;
    }
    if a.is_nan() || b.is_nan() || c.is_nan() {
        return f64::NAN;
    }
    let m = a.abs().max(b.abs()).max(c.abs());
    if m == 0.0 {
        return 0.0;
    }
    let x = a / m;
    let y = b / m;
    let z = c / m;
    m * (x * x + y * y + z * z).sqrt()
}

#[inline]
fn point_at(points: &[f32], idx: usize) -> f64 {
    points.get(idx).copied().map(|v| v as f64).unwrap_or(f64::NAN)
}

struct Cluster {
    nx: f64,
    ny: f64,
    nz: f64,
    index: u32,
    next: u32,
}

#[wasm_bindgen]
pub struct WasmFeatureNormals {
    ok: bool,
    points: Vec<f32>,
    polys: Vec<u32>,
    normals: Vec<f32>,
    point_source: Vec<u32>,
    split_count: u32,
}

#[wasm_bindgen]
impl WasmFeatureNormals {
    #[wasm_bindgen(constructor)]
    pub fn new(points: &[f32], polys: &[u32], cos_t: f64) -> WasmFeatureNormals {
        let empty = WasmFeatureNormals {
            ok: false,
            points: Vec::new(),
            polys: Vec::new(),
            normals: Vec::new(),
            point_source: Vec::new(),
            split_count: 0,
        };
        let n_pts = points.len() / 3;

        // Pass 1: per-cell unit normal (Newell) and cell start offsets.
        let mut cell_start: Vec<usize> = Vec::new();
        let mut cell_normal: Vec<[f64; 3]> = Vec::new();
        let mut p = 0usize;
        while p < polys.len() {
            let n = polys[p] as usize;
            if n > polys.len().saturating_sub(p + 1) {
                return empty;
            }
            cell_start.push(p);
            let mut nx = 0.0f64;
            let mut ny = 0.0f64;
            let mut nz = 0.0f64;
            for k in 0..n {
                let ia = polys[p + 1 + k] as usize;
                let ib = polys[p + 1 + ((k + 1) % n)] as usize;
                if ia >= n_pts || ib >= n_pts {
                    return empty;
                }
                let a = ia * 3;
                let b = ib * 3;
                let ax = point_at(points, a);
                let ay = point_at(points, a + 1);
                let az = point_at(points, a + 2);
                let bx = point_at(points, b);
                let by = point_at(points, b + 1);
                let bz = point_at(points, b + 2);
                nx += (ay - by) * (az + bz);
                ny += (az - bz) * (ax + bx);
                nz += (ax - bx) * (ay + by);
            }
            let len = hypot3(nx, ny, nz);
            if len > 0.0 {
                nx /= len;
                ny /= len;
                nz /= len;
            } else {
                nx = 0.0;
                ny = 0.0;
                nz = 0.0;
            }
            cell_normal.push([nx, ny, nz]);
            p += n + 1;
        }

        // Pass 2: cluster corners at each point in cell order.
        let mut point_head = vec![u32::MAX; n_pts];
        let mut point_tail = vec![u32::MAX; n_pts];
        let mut clusters: Vec<Cluster> = Vec::with_capacity(n_pts);
        let mut out_polys = vec![0u32; polys.len()];
        let mut base_normals = vec![0.0f64; n_pts.saturating_mul(3)];
        let mut extra_normals: Vec<f64> = Vec::new();
        let mut extra_source: Vec<u32> = Vec::new();
        let threshold = cos_t - 1e-9;

        for ci in 0..cell_start.len() {
            let p = cell_start[ci];
            let n = polys[p] as usize;
            out_polys[p] = n as u32;
            let fx = cell_normal[ci][0];
            let fy = cell_normal[ci][1];
            let fz = cell_normal[ci][2];
            for k in 0..n {
                let pt = polys[p + 1 + k] as usize;
                if pt >= n_pts {
                    return empty;
                }
                let prev = polys[p + 1 + ((k + n - 1) % n)] as usize * 3;
                let next = polys[p + 1 + ((k + 1) % n)] as usize * 3;
                let c0 = pt * 3;
                let e1x = point_at(points, prev) - point_at(points, c0);
                let e1y = point_at(points, prev + 1) - point_at(points, c0 + 1);
                let e1z = point_at(points, prev + 2) - point_at(points, c0 + 2);
                let e2x = point_at(points, next) - point_at(points, c0);
                let e2y = point_at(points, next + 1) - point_at(points, c0 + 1);
                let e2z = point_at(points, next + 2) - point_at(points, c0 + 2);
                let l1 = hypot3(e1x, e1y, e1z);
                let l2 = hypot3(e2x, e2y, e2z);
                let mut w = 0.0f64;
                if l1 > 0.0 && l2 > 0.0 {
                    let raw = (e1x * e2x + e1y * e2y + e1z * e2z) / (l1 * l2);
                    let cs = if raw.is_nan() {
                        raw
                    } else {
                        let t = if raw < 1.0 { raw } else { 1.0 };
                        if t > -1.0 { t } else { -1.0 }
                    };
                    w = cs.acos();
                }
                let mut chosen: Option<usize> = None;
                if fx != 0.0 || fy != 0.0 || fz != 0.0 {
                    let mut cur = point_head[pt];
                    while cur != u32::MAX {
                        let c = &clusters[cur as usize];
                        let cl = hypot3(c.nx, c.ny, c.nz);
                        if cl != 0.0 {
                            let dot = c.nx * fx + c.ny * fy + c.nz * fz;
                            if dot / cl >= threshold {
                                chosen = Some(cur as usize);
                                break;
                            }
                        }
                        cur = c.next;
                    }
                }
                let chosen_idx = match chosen {
                    Some(idx) => idx,
                    None => {
                        let list_empty = point_head[pt] == u32::MAX;
                        let index = if list_empty {
                            pt as u32
                        } else {
                            let idx = (n_pts + extra_source.len()) as u32;
                            extra_source.push(pt as u32);
                            extra_normals.extend_from_slice(&[0.0, 0.0, 0.0]);
                            idx
                        };
                        let idx = clusters.len();
                        clusters.push(Cluster {
                            nx: 0.0,
                            ny: 0.0,
                            nz: 0.0,
                            index,
                            next: u32::MAX,
                        });
                        if list_empty {
                            point_head[pt] = idx as u32;
                            point_tail[pt] = idx as u32;
                        } else {
                            let tail = point_tail[pt] as usize;
                            clusters[tail].next = idx as u32;
                            point_tail[pt] = idx as u32;
                        }
                        idx
                    }
                };
                let wx = fx * w;
                let wy = fy * w;
                let wz = fz * w;
                let c_index = clusters[chosen_idx].index;
                clusters[chosen_idx].nx += wx;
                clusters[chosen_idx].ny += wy;
                clusters[chosen_idx].nz += wz;
                if (c_index as usize) < n_pts {
                    let o = c_index as usize * 3;
                    base_normals[o] += wx;
                    base_normals[o + 1] += wy;
                    base_normals[o + 2] += wz;
                } else {
                    let o = (c_index as usize - n_pts) * 3;
                    extra_normals[o] += wx;
                    extra_normals[o + 1] += wy;
                    extra_normals[o + 2] += wz;
                }
                out_polys[p + 1 + k] = c_index;
            }
        }

        let total = n_pts + extra_source.len();
        let mut out_points = vec![0.0f32; total.saturating_mul(3)];
        if n_pts > 0 {
            let copy_len = n_pts.saturating_mul(3).min(points.len());
            out_points[..copy_len].copy_from_slice(&points[..copy_len]);
        }
        let mut point_source = vec![0u32; total];
        for i in 0..n_pts {
            point_source[i] = i as u32;
        }
        for j in 0..extra_source.len() {
            let s = extra_source[j] as usize;
            let dst = n_pts + j;
            point_source[dst] = s as u32;
            out_points[dst * 3] = points.get(s * 3).copied().unwrap_or(f32::NAN);
            out_points[dst * 3 + 1] = points.get(s * 3 + 1).copied().unwrap_or(f32::NAN);
            out_points[dst * 3 + 2] = points.get(s * 3 + 2).copied().unwrap_or(f32::NAN);
        }
        let mut normals = vec![0.0f32; total.saturating_mul(3)];
        for i in 0..n_pts {
            let x = base_normals[i * 3];
            let y = base_normals[i * 3 + 1];
            let z = base_normals[i * 3 + 2];
            let len = hypot3(x, y, z);
            if len > 0.0 {
                normals[i * 3] = (x / len) as f32;
                normals[i * 3 + 1] = (y / len) as f32;
                normals[i * 3 + 2] = (z / len) as f32;
            }
        }
        for j in 0..extra_source.len() {
            let x = extra_normals[j * 3];
            let y = extra_normals[j * 3 + 1];
            let z = extra_normals[j * 3 + 2];
            let len = hypot3(x, y, z);
            if len > 0.0 {
                let i = n_pts + j;
                normals[i * 3] = (x / len) as f32;
                normals[i * 3 + 1] = (y / len) as f32;
                normals[i * 3 + 2] = (z / len) as f32;
            }
        }

        WasmFeatureNormals {
            ok: true,
            points: out_points,
            polys: out_polys,
            normals,
            point_source,
            split_count: extra_source.len() as u32,
        }
    }

    #[wasm_bindgen(js_name = ok)]
    pub fn ok(&self) -> bool {
        self.ok
    }

    #[wasm_bindgen(js_name = points)]
    pub fn points(&self) -> js_sys::Float32Array {
        js_sys::Float32Array::from(self.points.as_slice())
    }

    #[wasm_bindgen(js_name = polys)]
    pub fn polys(&self) -> js_sys::Uint32Array {
        js_sys::Uint32Array::from(self.polys.as_slice())
    }

    #[wasm_bindgen(js_name = normals)]
    pub fn normals(&self) -> js_sys::Float32Array {
        js_sys::Float32Array::from(self.normals.as_slice())
    }

    #[wasm_bindgen(js_name = pointSource)]
    pub fn point_source(&self) -> js_sys::Uint32Array {
        js_sys::Uint32Array::from(self.point_source.as_slice())
    }

    #[wasm_bindgen(js_name = splitCount)]
    pub fn split_count(&self) -> f64 {
        self.split_count as f64
    }
}

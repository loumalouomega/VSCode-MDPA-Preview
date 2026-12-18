//! Screen-space label picking behind `src/parser/render/labelLayout.ts`
//! (roadmap item 60). Mirrors `pickScreenLabels` exactly: projects each point
//! through the row-major view×projection matrix, tests NDC bounds, declutters
//! on a CSS-pixel grid (nearest first for cell labels, first in index order for
//! node labels) and compares the point against vtk.js's raw RGBA depth texels.
//! The TypeScript kernel remains the oracle and fallback.

pub struct PickResult {
    pub indices: Vec<u32>,
    pub xs: Vec<f32>,
    pub ys: Vec<f32>,
    pub occluded: u32,
}

pub struct LabelPicker {
    points: Vec<f32>,
}

impl LabelPicker {
    pub fn new(points: &[f32]) -> LabelPicker {
        LabelPicker { points: points.to_vec() }
    }

    pub fn with_capacity(capacity: usize) -> LabelPicker {
        LabelPicker { points: Vec::with_capacity(capacity) }
    }

    /// Appends one contiguous chunk of xyz triples; callers feed chunks in order.
    pub fn append(&mut self, values: &[f32]) {
        self.points.extend_from_slice(values);
    }

    #[allow(clippy::too_many_arguments)]
    pub fn pick(
        &self,
        matrix: &[f64],
        left: f64,
        top: f64,
        width: f64,
        height: f64,
        max_labels: usize,
        cell: f64,
        nearest_first: bool,
        texels: &[u8],
        depth_width: usize,
        depth_height: usize,
        depth_scale: f64,
        depth_css_height: f64,
        eps: f64,
    ) -> PickResult {
        if matrix.len() < 16 || self.points.len() < 3 || max_labels == 0 {
            return PickResult { indices: Vec::new(), xs: Vec::new(), ys: Vec::new(), occluded: 0 };
        }
        let m0 = matrix[0]; let m1 = matrix[1]; let m2 = matrix[2]; let m3 = matrix[3];
        let m4 = matrix[4]; let m5 = matrix[5]; let m6 = matrix[6]; let m7 = matrix[7];
        let m8 = matrix[8]; let m9 = matrix[9]; let m10 = matrix[10]; let m11 = matrix[11];
        let m12 = matrix[12]; let m13 = matrix[13]; let m14 = matrix[14]; let m15 = matrix[15];
        let cell = if cell.is_finite() && cell > 1.0 { cell } else { 1.0 };
        let cols = (((width / cell).ceil()) as i64).max(1) as usize;
        let rows = (((height / cell).ceil()) as i64).max(1) as usize;
        let half_w = width * 0.5;
        let half_h = height * 0.5;
        let inv_cell = 1.0 / cell;
        let has_depth = !texels.is_empty();
        let n = self.points.len() / 3;
        let mut indices: Vec<u32> = Vec::new();
        let mut xs: Vec<f32> = Vec::new();
        let mut ys: Vec<f32> = Vec::new();
        let mut occluded: u32 = 0;
        let texel_ok = |dx: i64, dy: i64| -> bool {
            has_depth && dx >= 0 && (dx as usize) < depth_width && dy >= 0 && (dy as usize) < depth_height
        };
        let hidden_at = |dx: i64, dy: i64, nz: f64| -> bool {
            let oi = ((dy as usize) * depth_width + (dx as usize)) * 4;
            let code = (texels[oi] as f64) * 256.0 + (texels[oi + 1] as f64);
            (nz - eps + 1.0) * 32767.5 > code
        };
        if !nearest_first {
            let mut taken = vec![0u8; cols * rows];
            for i in 0..n {
                if indices.len() >= max_labels {
                    break;
                }
                let pi = i * 3;
                let px = self.points[pi] as f64;
                let py = self.points[pi + 1] as f64;
                let pz = self.points[pi + 2] as f64;
                let w = m12 * px + m13 * py + m14 * pz + m15;
                if !(w > 0.0) { continue; }
                let cx = m0 * px + m1 * py + m2 * pz + m3;
                if !(cx >= -w && cx <= w) { continue; }
                let cy = m4 * px + m5 * py + m6 * pz + m7;
                if !(cy >= -w && cy <= w) { continue; }
                let cz = m8 * px + m9 * py + m10 * pz + m11;
                if !(cz >= -w && cz <= w) { continue; }
                let inv_w = 1.0 / w;
                let x = left + (cx * inv_w + 1.0) * half_w;
                let y = top + (1.0 - cy * inv_w) * half_h;
                let c = ((x - left) * inv_cell) as i64;
                let r = ((y - top) * inv_cell) as i64;
                if c < 0 || c >= cols as i64 || r < 0 || r >= rows as i64 { continue; }
                let k = (r as usize) * cols + (c as usize);
                if taken[k] != 0 { continue; }
                if has_depth {
                    let dx = (x * depth_scale) as i64;
                    let dy = ((depth_css_height - y) * depth_scale) as i64;
                    if texel_ok(dx, dy) {
                        let nz = cz * inv_w;
                        if hidden_at(dx, dy, nz) {
                            occluded += 1;
                            continue;
                        }
                    }
                }
                taken[k] = 1;
                indices.push(i as u32);
                xs.push(x as f32);
                ys.push(y as f32);
            }
            return PickResult { indices, xs, ys, occluded };
        }
        let cells = cols * rows;
        let mut best = vec![-1i32; cells];
        let mut best_z = vec![0f32; cells];
        let mut best_x = vec![0f32; cells];
        let mut best_y = vec![0f32; cells];
        for i in 0..n {
            let pi = i * 3;
            let px = self.points[pi] as f64;
            let py = self.points[pi + 1] as f64;
            let pz = self.points[pi + 2] as f64;
            let w = m12 * px + m13 * py + m14 * pz + m15;
            if !(w > 0.0) { continue; }
            let cx = m0 * px + m1 * py + m2 * pz + m3;
            if !(cx >= -w && cx <= w) { continue; }
            let cy = m4 * px + m5 * py + m6 * pz + m7;
            if !(cy >= -w && cy <= w) { continue; }
            let cz = m8 * px + m9 * py + m10 * pz + m11;
            if !(cz >= -w && cz <= w) { continue; }
            let inv_w = 1.0 / w;
            let x = left + (cx * inv_w + 1.0) * half_w;
            let y = top + (1.0 - cy * inv_w) * half_h;
            let c = ((x - left) * inv_cell) as i64;
            let r = ((y - top) * inv_cell) as i64;
            if c < 0 || c >= cols as i64 || r < 0 || r >= rows as i64 { continue; }
            let k = (r as usize) * cols + (c as usize);
            let nz = cz * inv_w;
            if best[k] >= 0 && nz >= best_z[k] as f64 { continue; }
            if has_depth {
                let dx = (x * depth_scale) as i64;
                let dy = ((depth_css_height - y) * depth_scale) as i64;
                if texel_ok(dx, dy) && hidden_at(dx, dy, nz) {
                    occluded += 1;
                    continue;
                }
            }
            best[k] = i as i32;
            best_z[k] = nz as f32;
            best_x[k] = x as f32;
            best_y[k] = y as f32;
        }
        for k in 0..cells {
            if indices.len() >= max_labels {
                break;
            }
            if best[k] >= 0 {
                indices.push(best[k] as u32);
                xs.push(best_x[k]);
                ys.push(best_y[k]);
            }
        }
        PickResult { indices, xs, ys, occluded }
    }
}

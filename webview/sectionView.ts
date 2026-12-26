import type { Analysis } from "../src/problemtype/sections/analysis";
import { delta, stress, type Member, type Vec } from "../src/problemtype/sections/results";

export function colour(value: number, limit: number, signed: boolean) {
  const t = limit ? (signed ? 0.5 + (0.5 * value) / limit : value / limit) : 0.5;
  return "hsl(" + 225 * (1 - t) + ",76%," + (signed ? 50 + 35 * (1 - Math.abs(2 * t - 1)) : 52) + "%)";
}
const cross = ([x, y, z]: Vec, [a, b, c]: Vec) => [y * c - z * b, z * a - x * c, x * b - y * a];
const normal = (v: Vec) => v.map((x) => x / Math.hypot(...v));
function rotate(v: Vec, r: Vec) {
  const angle = Math.hypot(...r);
  if (!angle) return v;
  const u = normal(r),
    p = cross(u, v),
    q = cross(u, p);
  return v.map((x, i) => x + Math.sin(angle) * p[i] + (1 - Math.cos(angle)) * q[i]);
}
// Backend-independent orthographic sweep. Keep holes open and cap only the cut ends.
export function sweep(
  ctx: CanvasRenderingContext2D,
  a: Analysis,
  path: Member[],
  scale: number,
  yaw: number,
  pitch: number,
  field: number,
) {
  const edges = new Map<string, number[]>(),
    faces: { p: Vec[]; value: number }[] = [];
  a.cells.forEach(({ ids }, k) =>
    ids.forEach((i, j) => {
      const b = ids[(j + 1) % 3],
        key = i < b ? i + ":" + b : b + ":" + i;
      if (edges.has(key)) edges.delete(key);
      else edges.set(key, [i, b, k]);
    }),
  );
  const project = (v: Vec) => rotate(rotate(v, [0, yaw, 0]), [pitch, 0, 0]);
  path.forEach((m, index) => {
    const [start, end] = m.nodes,
      x = normal(delta(end.x, start.x));
    const y = Math.abs(x[2]) > 0.999999 ? [0, 1, 0] : normal(cross([0, 0, 1], x)),
      z = cross(x, y);
    const views = m.nodes.map((n) => {
      const cache = new Map<number, Vec>();
      return (id: number) => {
        if (!cache.has(id)) {
          const [u, v] = a.points[id],
            off = y.map((w, i) => (w * (v - a.properties.ey) + z[i] * (u - a.properties.ez)) / 1000);
          const d = rotate(
            off,
            n.r.map((w) => w * scale),
          );
          cache.set(id, project(n.x.map((w, i) => w + n.u[i] * scale + d[i])));
        }
        return cache.get(id)!;
      };
    });
    for (const [i, j, k] of edges.values()) {
      const value = stress(a, k, m.samples[Math.floor(m.samples.length / 2)].values)[field];
      faces.push({ p: [views[0](i), views[0](j), views[1](j), views[1](i)], value });
    }
    for (const side of [0, 1])
      if (index === (side ? path.length - 1 : 0)) {
        const sample = m.samples[side ? m.samples.length - 1 : 0];
        a.cells.forEach(({ ids }, k) =>
          faces.push({ p: ids.map(views[side]), value: stress(a, k, sample.values)[field] }),
        );
      }
  });
  const min = [Infinity, Infinity],
    max = [-Infinity, -Infinity];
  let limit = 0;
  for (const f of faces) {
    limit = Math.max(limit, Math.abs(f.value));
    for (const p of f.p)
      for (const i of [0, 1]) {
        min[i] = Math.min(min[i], p[i]);
        max[i] = Math.max(max[i], p[i]);
      }
  }
  const depth = (p: Vec[]) => p.reduce((s, v) => s + v[2], 0) / p.length;
  const { width: w, height: h } = ctx.canvas,
    s = 0.85 * Math.min(w / (max[0] - min[0]), h / (max[1] - min[1]));
  for (const f of faces.sort((a, b) => depth(a.p) - depth(b.p))) {
    ctx.beginPath();
    for (const [x, y] of f.p)
      ctx.lineTo(w / 2 + s * (x - (max[0] + min[0]) / 2), h / 2 - s * (y - (max[1] + min[1]) / 2));
    ctx.closePath();
    ctx.fillStyle = ctx.strokeStyle = colour(f.value, limit, field === 0 || field === 3);
    ctx.lineWidth = 0.6;
    ctx.fill();
    ctx.stroke();
  }
  return limit;
}

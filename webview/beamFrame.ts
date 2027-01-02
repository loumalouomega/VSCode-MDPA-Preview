import { extrema, transverseAxes, type FrameSample, type Member, type Vec } from "../src/sections/results";
import { colour } from "./sectionView";

const fmt = (x: number) => Number(x.toPrecision(4)).toString();
export type Pixel = [number, number];
export type Pick = { point: Pixel; sample: FrameSample };

/**
 * Orthographic view of `points`, fitted to the canvas below its title and above
 * its legend. A frame in space stands on Z, a flat one in the XY plane on Y.
 */
export function camera(ctx: CanvasRenderingContext2D, points: Vec[], yaw: number, pitch: number) {
  const { width: w, height: h } = ctx.canvas;
  const cy = Math.cos(yaw),
    sy = Math.sin(yaw),
    cp = Math.cos(pitch),
    sp = Math.sin(pitch);
  const standing = points.some((p) => Math.abs(p[2] - points[0][2]) > 1e-9);
  const project = (p: Vec): Pixel => {
    const [x, y, z] = standing ? [p[0], p[2], -p[1]] : p;
    return [x * cy + z * sy, -y * cp + sp * (z * cy - x * sy)];
  };
  let left = Infinity,
    right = -Infinity,
    top = Infinity,
    bottom = -Infinity;
  const low = [Infinity, Infinity, Infinity],
    high = low.map(() => -Infinity);
  for (const p of points) {
    const [x, y] = project(p);
    left = Math.min(x, left);
    right = Math.max(x, right);
    top = Math.min(top, y);
    bottom = Math.max(bottom, y);
    p.forEach((v, i) => {
      low[i] = Math.min(low[i], v);
      high[i] = Math.max(high[i], v);
    });
  }
  const span = Math.hypot(...high.map((v, i) => v - low[i]));
  const size = Math.max(
    0.000000001,
    Math.min((w - 70) / Math.max(span * 1e-6, right - left), (h - 104) / Math.max(span * 1e-6, bottom - top)),
  );
  return (v: Vec): Pixel => {
    const [x, y] = project(v);
    return [w / 2 + (x - (left + right) / 2) * size, h / 2 + (y - (top + bottom) / 2) * size];
  };
}

// Orthographic projection with the same fit throughout the displacement cycle.
export function drawFrame(
  ctx: CanvasRenderingContext2D,
  members: Member[],
  samples: FrameSample[],
  active: FrameSample,
  component: number,
  label: string,
  yaw: number,
  pitch: number,
  gain: number,
  scale: number,
  phase: number,
) {
  const { width: w, height: h } = ctx.canvas;
  const min = [Infinity, Infinity, Infinity],
    max = min.map(() => -Infinity);
  let peak = 0,
    peakNode = members[0].nodes[0];
  for (const m of members)
    for (const n of m.nodes) {
      const u = Math.hypot(...n.u);
      if (u > peak) {
        peak = u;
        peakNode = n;
      }
      for (let i = 0; i < 3; i++) {
        min[i] = Math.min(min[i], n.x[i]);
        max[i] = Math.max(max[i], n.x[i]);
      }
    }
  const span = Math.hypot(...max.map((v, i) => v - min[i]));
  const { min: low, max: high, limit } = extrema(samples, component);
  const motion = label === "|u|";
  const axis = label === "My" || label === "Vz" ? "z" : "y";
  const offsets = motion
    ? []
    : samples.map((r) => {
        const [a, b] = r.member.nodes;
        const base = a.x.map((v, i) => v + (b.x[i] - v) * r.t);
        const v = r.values[component];
        const tip = transverseAxes(r.member)[axis].map((d, i) => base[i] + d * (v / (limit || 1)) * span * gain * 0.14);
        return { base, tip, v, r };
      });
  const moved = (n: Member["nodes"][number], t: number) => n.x.map((x, i) => x + t * scale * n.u[i]);
  const pixel = camera(
    ctx,
    [
      ...members.flatMap((m) => m.nodes.flatMap((n) => (motion ? [n.x, moved(n, 1)] : [n.x]))),
      ...offsets.map((p) => p.tip),
    ],
    yaw,
    pitch,
  );
  function line(a: Pixel, b: Pixel, stroke: string | CanvasGradient, width = 1) {
    ctx.strokeStyle = stroke;
    ctx.lineWidth = width;
    ctx.beginPath();
    ctx.moveTo(...a);
    ctx.lineTo(...b);
    ctx.stroke();
  }
  function dot(p: Pixel, r: number, fill: string) {
    ctx.beginPath();
    ctx.arc(...p, r, 0, Math.PI * 2);
    ctx.fillStyle = fill;
    ctx.fill();
  }
  // Offset each hinge towards its own member so rigid neighbours at a
  // shared node do not look released. Keep the symbol size in screen pixels.
  function hinges() {
    for (const m of members) {
      if (!m.releasedAxes) continue;
      const ends = m.nodes.map((n) => pixel(motion ? moved(n, phase) : n.x));
      m.releasedAxes.forEach((axes, i) => {
        if (!axes) return;
        const [x, y] = ends[i];
        const dx = ends[1 - i][0] - x, dy = ends[1 - i][1] - y;
        const t = Math.min(0.2, 10 / Math.max(1, Math.hypot(dx, dy)));
        const point: Pixel = [x + t * dx, y + t * dy];
        dot(point, 5, "#ffcb78");
        dot(point, 3, "#0b141f");
        ctx.fillStyle = "#ffcb78";
        ctx.fillText(axes, point[0] + 6, point[1] - 6);
      });
    }
  }
  const picks: Pick[] = [];
  ctx.setLineDash(motion ? [5, 4] : []);
  for (const m of members) {
    const [a, b] = m.nodes;
    line(pixel(a.x), pixel(b.x), "#a2b5cb", motion ? 1 : 2);
  }
  ctx.setLineDash([]);
  ctx.fillStyle = "#edf5fc";
  if (motion) {
    ctx.fillText("Displacement  ·  peak " + fmt(peak * 1000) + " mm  ·  node " + peakNode.id, 14, 22);
    for (const m of members) {
      const [a, b] = m.nodes;
      const p = pixel(moved(a, phase)),
        q = pixel(moved(b, phase)),
        gradient = ctx.createLinearGradient(...p, ...q);
      for (const [i, n] of m.nodes.entries()) {
        const color = peak ? colour(Math.hypot(...n.u), peak, false) : "#468bdc";
        gradient.addColorStop(i, color);
        dot(i ? q : p, 3.5, color);
      }
      line(p, q, gradient, 5);
    }
    for (let i = 0; i < 130; i++) {
      ctx.fillStyle = colour(i, 129, false);
      ctx.fillRect(15 + i, h - 23, 1, 8);
    }
    ctx.fillStyle = "white";
    ctx.fillText("0 … " + fmt(peak * 1000) + " mm", 155, h - 15);
    hinges();
    return picks;
  }
  const unit = label === "N" || label.startsWith("V") ? " N" : " N·m";
  ctx.fillText(label + "   " + fmt(low.values[component]) + " … " + fmt(high.values[component]) + unit, 14, 22);
  const positive = "#52ddcb",
    negative = "#ff9975";
  let prev: (typeof offsets)[number] | undefined;
  for (const p of offsets) {
    const base = pixel(p.base),
      tip = pixel(p.tip),
      color = p.v < 0 ? negative : positive;
    if (prev && prev.r.member === p.r.member) {
      const a = pixel(prev.base),
        b = pixel(prev.tip);
      const band = (l: Pixel, u: Pixel, r: Pixel, v: Pixel, c: string) => {
        ctx.fillStyle = c + "40";
        ctx.beginPath();
        ctx.moveTo(...l);
        ctx.lineTo(...u);
        ctx.lineTo(...v);
        ctx.lineTo(...r);
        ctx.closePath();
        ctx.fill();
        line(u, v, c, 2);
      };
      if (prev.v * p.v < 0) {
        const t = prev.v / (prev.v - p.v),
          zero: Pixel = [a[0] + t * (base[0] - a[0]), a[1] + t * (base[1] - a[1])];
        band(a, b, zero, zero, prev.v < 0 ? negative : positive);
        band(zero, zero, base, tip, color);
      } else band(a, b, base, tip, p.v === 0 && prev.v < 0 ? negative : color);
    }
    line(base, tip, color + "88");
    dot(tip, 2.4, color);
    picks.push({ point: tip, sample: p.r });
    prev = p;
  }
  const current = picks.find((p) => p.sample === active);
  if (current) {
    const p = current.point;
    dot(p, 6, "white");
    dot(p, 4, "#16263d");
    const value = fmt(active.values[component]) + unit;
    const width = ctx.measureText(value).width + 14,
      x = Math.max(0, Math.min(w - width, p[0] + 9)),
      y = p[1] - 24;
    ctx.fillStyle = "#28425a";
    ctx.fillRect(x, y, width, 22);
    ctx.fillStyle = "white";
    ctx.fillText(value, x + 7, y + 15);
  }
  ctx.fillStyle = positive;
  ctx.fillText("+ Positive", 14, h - 14);
  ctx.fillStyle = negative;
  ctx.fillText("− Negative", 92, h - 14);
  ctx.fillStyle = "#abc1d5";
  ctx.fillText("Offset along local " + axis, 190, h - 14);
  hinges();
  return picks;
}

/** Shared with the mesh viewer. Orthographic drawing and picking use the very
 * same paths. Coordinates below are in a 280-unit square, independent of DPR. */
type V = [number, number, number];
type Point = [number, number];
export type CubeView = { direction: V; up?: V };
const X: V = [1, 0, 0],
  Y: V = [0, 1, 0],
  Z: V = [0, 0, 1];
const axes = [X, Y, Z];
const dot = (a: V, b: V) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a: V, b: V): V => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const scale = (p: V, k: number): V => [p[0] * k, p[1] * k, p[2] * k];
const add = (a: V, b: V): V => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
const unit = (p: V) => scale(p, 1 / (Math.hypot(...p) || 1));

/** The 48 signed permutations give 6 octagons, 12 rectangular bevels and
 * 8 hexagonal corners. Sort each polygon once in its own tangent plane. */
function facets() {
  const vertices: V[] = [];
  for (const x of [-1, 1])
    for (const y of [-1, 1])
      for (const z of [-1, 1]) {
        for (const a of [50, 36, 24])
          for (const b of [50, 36, 24]) {
            if (a !== b) vertices.push([x * a, y * b, z * (110 - a - b)]);
          }
      }
  const faces = [];
  for (const x of [-1, 0, 1])
    for (const y of [-1, 0, 1])
      for (const z of [-1, 0, 1]) {
        const n: V = [x, y, z];
        const count = dot(n, n);
        if (!count) continue;
        const normal = unit(n);
        const right = unit(cross(Math.abs(normal[1]) === 1 ? scale(Z, -y) : Y, normal));
        const down = cross(right, normal);
        const angle = (p: V) => Math.atan2(dot(p, down), dot(p, right));
        const points = vertices
          .filter((p) => dot(n, p) === [0, 50, 86, 110][count])
          .sort((a, b) => angle(a) - angle(b));
        let label = "";
        if (count === 1) {
          if (x) label = x > 0 ? "RIGHT" : "LEFT";
          else if (y) label = y > 0 ? "TOP" : "BOTTOM";
          else label = z > 0 ? "FRONT" : "BACK";
        }
        faces.push({ normal, right, down, points, label });
      }
  return faces;
}
const surfaces = facets();

function polygon(points: Point[]): Path2D {
  const path = new Path2D();
  for (const [x, y] of points) path.lineTo(x, y);
  path.closePath();
  return path;
}

export class NavigationCube {
  readonly canvas = document.createElement("canvas");
  private readonly ctx = this.canvas.getContext("2d")!;
  private readonly hits: { path: Path2D; view: CubeView }[] = [];
  private pose: number[] = [];

  constructor() {
    this.canvas.width = this.canvas.height = 420;
  }

  /** Return true only when a texture upload is needed. */
  draw(direction: V, cameraUp: V): boolean {
    const pose = [...direction, ...cameraUp];
    if (pose.every((v, i) => v === this.pose[i])) return false;
    this.pose = pose;
    const eye = unit(direction);
    let right = cross(cameraUp, eye);
    if (dot(right, right) < 1e-14) right = cross(Math.abs(eye[1]) > 0.9 ? scale(Z, -Math.sign(eye[1])) : Y, eye);
    right = unit(right);
    const up = cross(eye, right);
    const project = (v: V): Point => [140 + 1.24 * dot(v, right), 140 - 1.24 * dot(v, up)];
    const ctx = this.ctx;
    ctx.save();
    ctx.scale(this.canvas.width / 280, this.canvas.height / 280);
    ctx.clearRect(0, 0, 280, 280);
    ctx.lineJoin = "round";
    ctx.strokeStyle = "#141414";
    ctx.lineWidth = 1.7;
    this.hits.length = 0;
    const paint = (path: Path2D, view: CubeView, fill = "#cecece") => {
      ctx.fillStyle = fill;
      ctx.fill(path);
      ctx.stroke(path);
      this.hits.push({ path, view });
    };

    for (const f of surfaces) {
      if (dot(f.normal, eye) < 0.00001) continue;
      paint(polygon(f.points.map(project)), { direction: f.normal }, f.label ? "#d2d2d2" : "#c2c2c2");
      if (!f.label) continue;
      const [x, y] = project(scale(f.normal, 50));
      ctx.save();
      ctx.transform(dot(f.right, right), -dot(f.right, up), dot(f.down, right), -dot(f.down, up), x, y);
      ctx.fillStyle = "#111";
      ctx.font = "bold 23px monospace";
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText(f.label, 0, 0, 77);
      ctx.restore();
    }

    // Camera-relative step arrows, roll arrows, reverse view and isometric view.
    for (const axis of [up, right, scale(up, -1), scale(right, -1)]) {
      const dx = dot(axis, right),
        dy = -dot(axis, up);
      const tip: Point = [140 + 130 * dx, 140 + 130 * dy];
      const base = (s: number): Point => [140 + 105 * dx + s * dy, 140 + 105 * dy - s * dx];
      paint(polygon([tip, base(22), base(-22)]), { direction: unit(add(eye, axis)) });
    }
    for (const side of [-1, 1]) {
      const path = new Path2D();
      const x = (v: number) => 140 + side * v;
      path.moveTo(x(38), 24);
      path.quadraticCurveTo(x(66), 33, x(86), 53);
      path.lineTo(x(92), 48);
      path.lineTo(x(97), 79);
      path.lineTo(x(68), 68);
      path.lineTo(x(74), 63);
      path.quadraticCurveTo(x(57), 47, x(33), 39);
      path.closePath();
      paint(path, { direction: eye, up: scale(right, -side) });
    }
    const circle = new Path2D();
    circle.arc(251, 27, 13, 0, Math.PI * 2);
    paint(circle, { direction: scale(eye, -1) });
    const iso = { direction: unit([1, 1, 1]) };
    paint(
      polygon([
        [207, 218],
        [226, 211],
        [245, 218],
        [226, 226],
      ]),
      iso,
    );
    paint(
      polygon([
        [207, 218],
        [226, 226],
        [226, 249],
        [207, 241],
      ]),
      iso,
    );
    paint(
      polygon([
        [245, 218],
        [226, 226],
        [226, 249],
        [245, 241],
      ]),
      iso,
    );

    // Keep the positive axes clickable, with invisible padding around the tips.
    axes.forEach((axis, i) => {
      const dx = dot(axis, right),
        dy = -dot(axis, up);
      if (Math.hypot(dx, dy) < 0.02) return;
      // Foreshorten leftward axes before the tip leaves the hit square.
      const length = dx < 0 ? Math.min(70, 38 / -dx) : 70;
      const x = 47 + length * dx,
        y = 194 + length * dy;
      ctx.beginPath();
      ctx.moveTo(47, 194);
      ctx.lineTo(x, y);
      ctx.strokeStyle = ["#ff3030", "#12c935", "#2463ff"][i];
      ctx.lineWidth = 2.8;
      ctx.stroke();
      const target = new Path2D();
      target.arc(x, y, 10, 0, Math.PI * 2);
      this.hits.push({ path: target, view: { direction: axis } });
    });
    ctx.restore();
    return true;
  }

  /** Fractional coordinates relative to the top left of the marker. */
  pick(x: number, y: number): CubeView | undefined {
    for (let i = this.hits.length - 1; i >= 0; i--) {
      const { path, view } = this.hits[i];
      if (this.ctx.isPointInPath(path, 280 * x, 280 * y)) return view;
    }
    return undefined;
  }
}

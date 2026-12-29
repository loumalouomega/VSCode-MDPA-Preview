/// <reference path="./cdt.d.ts" />
import { triangleAreas, type AreaKernel } from "./triangleAreas";
import { union } from "polygon-clipping";
import triangulate from "cdt2d";
import { inside, loops, signed, validate, type Point, type Section } from "./profile";

type Tri = [number, number, number];
export function mesh(s: Section, kernel?: AreaKernel) {
  validate(s);
  const points: Point[] = [],
    edges: Point[] = [],
    seen = new Map<string, number>(),
    edgeKeys = new Set<string>();
  const node = (x: number, y: number) => {
    const key = Math.round(x * 1e8) + "," + Math.round(y * 1e8);
    if (!seen.has(key)) {
      if (points.length >= 16000) throw Error("Increase mesh size (16,000 node limit)");
      seen.set(key, points.length);
      points.push([x, y]);
    }
    return seen.get(key)!;
  };
  const region = (p: Point) => s.regions.findIndex((r) => inside(p, r.outline) && !r.holes?.some((h) => inside(p, h)));
  const h = s.size;
  // Split shared boundaries at all incident vertices before sizing their edges.
  const rings = s.regions.flatMap(loops),
    corners = rings.flat();
  for (const ring of rings)
    ring.forEach(([x, y], i) => {
      const [a, b] = ring[(i + 1) % ring.length],
        dx = a - x,
        dy = b - y,
        l = Math.hypot(dx, dy);
      const cuts = [0, 1];
      for (const [u, v] of corners) {
        const t = ((u - x) * dx + (v - y) * dy) / (l * l);
        if (t > 1e-8 && t < 1 - 1e-8 && Math.abs((u - x) * dy - (v - y) * dx) < 1e-8 * l) cuts.push(t);
      }
      cuts.sort((a, b) => a - b);
      let prev = node(x, y);
      for (let j = 1; j < cuts.length; j++) {
        const n = Math.ceil(((cuts[j] - cuts[j - 1]) * l) / h - 1e-9);
        if (n > 16000) throw Error("Mesh too fine");
        for (let k = 1; k <= n; k++) {
          const t = cuts[j - 1] + (k / n) * (cuts[j] - cuts[j - 1]),
            v = node(x + t * dx, y + t * dy);
          const key = Math.min(v, prev) + ":" + Math.max(v, prev);
          if (prev !== v && !edgeKeys.has(key)) {
            edges.push([prev, v]);
            edgeKeys.add(key);
          }
          prev = v;
        }
      }
    });
  const xs = points.map((p) => p[0]),
    ys = points.map((p) => p[1]),
    x0 = Math.min(...xs),
    x1 = Math.max(...xs),
    y0 = Math.min(...ys),
    y1 = Math.max(...ys);
  if ((1 + (x1 - x0) / h) * (1 + (y1 - y0) / h) > 60000) throw Error("Increase mesh size");
  // Boundary segments have already been split to length <= h. Mark only
  // nearby grid centres instead of testing every centre against every edge.
  // One extra grid cell on each side covers the 0.18 h exclusion distance.
  const width = Math.ceil((x1 - x0) / h), height = Math.ceil((y1 - y0) / h);
  const excluded = new Uint8Array(width * height);
  for (const [a, b] of edges) {
    const [u, v] = points[a], [w, z] = points[b];
    const dx = w - u, dy = z - v;
    const left = Math.max(0, Math.floor((Math.min(u, w) - x0) / h) - 1);
    const right = Math.min(width - 1, Math.floor((Math.max(u, w) - x0) / h) + 1);
    const bottom = Math.max(0, Math.floor((Math.min(v, z) - y0) / h) - 1);
    const top = Math.min(height - 1, Math.floor((Math.max(v, z) - y0) / h) + 1);
    for (let i = bottom; i <= top; i++)
      for (let j = left; j <= right; j++) {
        const x = x0 + (j + 0.5) * h, y = y0 + (i + 0.5) * h;
        const t = Math.max(0, Math.min(1, ((x - u) * dx + (y - v) * dy) / (dx * dx + dy * dy)));
        if (Math.hypot(x - u - t * dx, y - v - t * dy) < h * 0.18) excluded[i * width + j] = 1;
      }
  }
  for (let i = 0; i < height; i++)
    for (let j = 0; j < width; j++) {
      if (excluded[i * width + j]) continue;
      const x = x0 + (j + 0.5) * h, y = y0 + (i + 0.5) * h;
      if (region([x, y]) >= 0) node(x, y);
    }
  const triangles = triangulate(points, edges, { exterior: true });
  const areas = kernel && triangles.length >= 10000 ? triangleAreas(points, triangles, kernel) : undefined;
  const cells = triangles.flatMap((ids: Tri, index) => {
    const [a, b, c] = ids.map((i) => points[i]);
    const z = (a[0] + b[0] + c[0]) / 3,
      y = (a[1] + b[1] + c[1]) / 3;
    const r = region([z, y]);
    if (r < 0) return [];
    const area = areas?.[index] ?? signed([a, b, c]);
    if (Math.abs(area) <= 1e-12) return [];
    if (area < 0) throw Error("Inverted triangle");
    const m = s.regions[r].material,
      { E, nu, density } = s.materials[m],
      G = E / (2 * (1 + nu));
    const dz = [b[1] - c[1], c[1] - a[1], a[1] - b[1]].map((v) => v / (2 * area));
    const dy = [c[0] - b[0], a[0] - c[0], b[0] - a[0]].map((v) => v / (2 * area));
    return [{ ids, z, y, area, E, G, density, m, dz, dy }];
  });
  const target = s.regions.reduce(
    (a, r) => a + Math.abs(signed(r.outline)) - (r.holes ?? []).reduce((b, p) => b + Math.abs(signed(p)), 0),
    0,
  );
  if (!cells.length || Math.abs(cells.reduce((a, t) => a + t.area, 0) - target) > 1e-7 * target)
    throw Error("Triangulation failed area check");
  return { points, cells };
}
type Cell = ReturnType<typeof mesh>["cells"][number];
function dot(a: Float64Array, b: Float64Array) {
  let sum = 0;
  for (let i = 0; i < a.length; i++) sum += a[i] * b[i];
  return sum;
}
// Neumann problem, anchored at vertex 0. Diagonally preconditioned CG.
function solver(n: number, cells: Cell[]) {
  const rows = Array.from({ length: n }, () => new Map<number, number>());
  for (const { ids, dz, dy, G, area } of cells)
    ids.forEach((v, i) =>
      ids.forEach((w, j) => {
        rows[v].set(w, (rows[v].get(w) ?? 0) + area * G * (dz[i] * dz[j] + dy[i] * dy[j]));
      }),
    );
  const diag = rows.map((r, i) => r.get(i) ?? 0);
  if (diag.some((x) => x <= 0)) throw Error("Unconnected mesh node");
  // Compress once for the three solves. Keep Map insertion order so each
  // matrix-vector product sums its terms in the same order as assembly.
  const offsets = new Uint32Array(n + 1);
  for (let i = 0; i < n; i++) offsets[i + 1] = offsets[i] + rows[i].size;
  const columns = new Uint32Array(offsets[n]);
  const values = new Float64Array(offsets[n]);
  let cursor = 0;
  for (const row of rows) {
    for (const [j, value] of row) {
      columns[cursor] = j;
      values[cursor++] = value;
    }
  }
  return (rhs: Float64Array) => {
    const x = new Float64Array(n),
      r = rhs.slice();
    r[0] = 0;
    const z = r.map((v, i) => v / diag[i]),
      p = z.slice(),
      ap = x.slice();
    let rz = dot(r, z);
    const tol = rz * 1e-18;
    for (let k = 0; k < Math.min(n * 2, 4000); k++) {
      if (rz <= tol) return x;
      for (let i = 1; i < n; i++) {
        let s = 0;
        for (let j = offsets[i]; j < offsets[i + 1]; j++) s += values[j] * p[columns[j]];
        ap[i] = s;
      }
      const alpha = rz / dot(p, ap);
      for (let i = 1; i < n; i++) {
        x[i] += alpha * p[i];
        r[i] -= alpha * ap[i];
        z[i] = r[i] / diag[i];
      }
      const next = dot(r, z);
      for (let i = 1; i < n; i++) p[i] = z[i] + (next / rz) * p[i];
      rz = next;
    }
    throw Error("Section solve failed to converge. Check interfaces and mesh quality.");
  };
}
export function analyse(s: Section, kernel?: AreaKernel) {
  const { points, cells } = mesh(s, kernel);
  const sum = (f: (t: Cell) => number) => cells.reduce((v, t) => v + t.area * f(t), 0);
  const A = sum(() => 1),
    EA = sum((t) => t.E),
    mass = sum((t) => t.density);
  const cy = sum((t) => t.y) / A,
    cz = sum((t) => t.z) / A,
    ey = sum((t) => t.E * t.y) / EA,
    ez = sum((t) => t.E * t.z) / EA;
  // Exact quadratic moments of each triangle about the selected centroid.
  function moment(i: 0 | 1, j: 0 | 1, elastic = false) {
    const center = elastic ? [ez, ey] : [cz, cy];
    return sum((t) => {
      const v = t.ids.map((k) => [points[k][0] - center[0], points[k][1] - center[1]]);
      const avg = [t.z - center[0], t.y - center[1]];
      return ((elastic ? t.E : 1) * (9 * avg[i] * avg[j] + v.reduce((a, p) => a + p[i] * p[j], 0))) / 12;
    });
  }
  const I22 = moment(0, 0),
    I33 = moment(1, 1),
    I23 = moment(0, 1),
    EI22 = moment(0, 0, true),
    EI33 = moment(1, 1, true),
    EI23 = moment(0, 1, true);
  const det = EI22 * EI33 - EI23 ** 2;
  if (!(det > 0)) throw Error("Singular section");
  const solve = solver(points.length, cells);
  const rhs = Array.from({ length: 3 }, () => new Float64Array(points.length));
  for (const t of cells)
    t.ids.forEach((k, i) => {
      const [z, y] = points[k],
        Z = (3 * t.z + z) / 4 - ez,
        Y = (3 * t.y + y) / 4 - ey;
      rhs[0][k] += t.G * t.area * ((t.z - ez) * t.dy[i] - (t.y - ey) * t.dz[i]);
      rhs[1][k] += (t.area * t.E * (EI22 * Y - EI23 * Z)) / (3 * det);
      rhs[2][k] += (t.area * t.E * (EI33 * Z - EI23 * Y)) / (3 * det);
    });
  const [omega, sy, sz] = rhs.map(solve);
  const grad = (t: Cell, x: Float64Array, d: number[]) => t.ids.reduce((a, k, i) => a + x[k] * d[i], 0);
  // Unit twist and transverse unit forces, in the local (y,z) frame.
  const fields = cells.map((t) =>
    [omega, sy, sz].map((x, i) => [
      t.G * (grad(t, x, t.dy) - (i ? 0 : t.z - ez)),
      t.G * (grad(t, x, t.dz) + (i ? 0 : t.y - ey)),
    ]),
  );
  const energy = (i: number, j: number) =>
    cells.reduce(
      (v, t, k) => v + (t.area * (fields[k][i][0] * fields[k][j][0] + fields[k][i][1] * fields[k][j][1])) / t.G,
      0,
    );
  const GJ =
    sum((t) => t.G * ((t.y - ey) ** 2 + (t.z - ez) ** 2)) -
    dot(rhs[0], omega) +
    sum((t) => (t.G * t.ids.reduce((a, k) => a + (points[k][0] - t.z) ** 2 + (points[k][1] - t.y) ** 2, 0)) / 12);
  const GAy = 1 / energy(1, 1),
    GAz = 1 / energy(2, 2);
  const torque = (i: number) =>
    cells.reduce((a, t, k) => a + t.area * ((t.y - ey) * fields[k][i][1] - (t.z - ez) * fields[k][i][0]), 0);
  const scY = torque(2),
    scZ = -torque(1);
  const w0 = sum((t) => t.ids.reduce((a, k) => a + omega[k], 0) / 3) / A;
  const warping = Array.from(omega, (v) => v - w0);
  const Cw = sum((t) => {
    const w = t.ids.map((k) => warping[k]);
    return (w.reduce((a, v) => a + v, 0) ** 2 + w.reduce((a, v) => a + v * v, 0)) / 12;
  });
  const E = EA / A,
    nu = s.materials[s.regions[0].material].nu,
    G = E / (2 * (1 + nu));
  const inertia = (I22 + I33) / 2,
    delta = Math.hypot((I22 - I33) / 2, I23);
  const perimeter = union(loops(s.regions[0]), ...s.regions.slice(1).map(loops))
    .flat()
    .reduce(
      (a, r) =>
        a + r.reduce((v, p, i) => v + Math.hypot(p[0] - r[(i + 1) % r.length][0], p[1] - r[(i + 1) % r.length][1]), 0),
      0,
    );
  const W22 = I22 / Math.max(...points.map(([z]) => Math.abs(z - cz))),
    W33 = I33 / Math.max(...points.map(([, y]) => Math.abs(y - cy)));
  const properties = {
    A,
    W22,
    W33,
    cy,
    cz,
    ey,
    ez,
    I22,
    I33,
    I23,
    Imax: inertia + delta,
    Imin: inertia - delta,
    principalAngle: (0.5 * Math.atan2(-2 * I23, I22 - I33) * 180) / Math.PI,
    polar: I22 + I33,
    r2: Math.sqrt(I22 / A),
    r3: Math.sqrt(I33 / A),
    EA,
    EI22,
    EI33,
    EI23,
    GAy,
    GAz,
    GJ,
    J: GJ / G,
    Cw,
    shearY: ey + scY,
    shearZ: ez + scZ,
    Ay: GAy / G,
    Az: GAz / G,
    ky: GAy / (A * G),
    kz: GAz / (A * G),
    massPerLength: mass * 1e-6,
    massY: sum((t) => t.y * t.density) / mass,
    massZ: sum((t) => t.z * t.density) / mass,
    perimeter,
  };
  if (!Object.values(properties).every(Number.isFinite) || GJ <= 0) throw Error("Invalid stiffness");
  const variables = {
    YOUNG_MODULUS: E * 1e6,
    POISSON_RATIO: nu,
    DENSITY: mass / A,
    CROSS_AREA: A * 1e-6,
    I22: (EI22 / E) * 1e-12,
    I33: (EI33 / E) * 1e-12,
    IT: (GJ / G) * 1e-12,
    AREA_EFFECTIVE_Y: (GAy / G) * 1e-6,
    AREA_EFFECTIVE_Z: (GAz / G) * 1e-6,
  };
  return { points, cells, fields, warping, properties, variables, shearCoupling: energy(1, 2) * Math.sqrt(GAy * GAz) };
}
export type Analysis = ReturnType<typeof analyse>;

import { difference, intersection, union, type MultiPolygon, type Pair, type Polygon } from "polygon-clipping";

// Sketch coordinates are [z,y] in mm. The member axis is local x.
export type Point = Pair;
export interface Medium {
  name: string;
  E: number;
  nu: number;
  density: number;
} // MPa, kg/m³
export interface Region {
  outline: Point[];
  holes?: Point[][];
  material: number;
}
export interface Section {
  version: 1;
  name: string;
  size: number;
  materials: Medium[];
  regions: Region[];
}
export const steel: Medium = { name: "Steel", E: 210000, nu: 0.3, density: 7850 };
export const concrete: Medium = { name: "C30/37", E: 33000, nu: 0.2, density: 2500 };
export const rectangle = (b: number, h: number, x = 0, y = 0): Point[] => [
  [x - b / 2, y - h / 2],
  [x + b / 2, y - h / 2],
  [x + b / 2, y + h / 2],
  [x - b / 2, y + h / 2],
];
export function ellipse(b: number, h: number, x = 0, y = 0, n = 96): Point[] {
  return Array.from({ length: n }, (_, i) => [
    x + (b / 2) * Math.cos((i * 2 * Math.PI) / n),
    y + (h / 2) * Math.sin((i * 2 * Math.PI) / n),
  ]);
}
export function signed(p: Point[]): number {
  return p.reduce((a, [x, y], i) => {
    const [u, v] = p[(i + 1) % p.length];
    return a + (x * v - y * u) / 2;
  }, 0);
}
export const loops = (r: Region): Polygon => [r.outline, ...(r.holes ?? [])];
function regions(polys: MultiPolygon, material: number): Region[] {
  return polys.map(([outer, ...inner]) => ({
    material,
    outline: outer.slice(0, -1),
    holes: inner.map((h) => h.slice(0, -1)),
  }));
}
export function combine(s: Section, outline: Point[], material: number, mode: "add" | "cut" | "intersect" | "insert") {
  checkRing(outline);
  const tool = [outline],
    next: Region[] = [];
  let add: MultiPolygon = union(tool);
  for (const r of s.regions) {
    if (mode === "add" && r.material === material) {
      add = union(add, loops(r));
      continue;
    }
    if (mode === "add" && intersection(loops(r), tool).length)
      throw Error("Overlapping materials. Use Insert to replace the host material.");
    if (mode === "add") next.push(r);
    else next.push(...regions((mode === "intersect" ? intersection : difference)(loops(r), tool), r.material));
  }
  if (mode === "add" || mode === "insert") next.push(...regions(add, material));
  return { ...s, regions: next };
}
export function inside([x, y]: Point, ring: Point[]) {
  let yes = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [a, b] = ring[i],
      [c, d] = ring[j];
    if (b > y !== d > y && x < ((c - a) * (y - b)) / (d - b) + a) yes = !yes;
  }
  return yes;
}

export function segmentsMeet(a: Point, b: Point, c: Point, d: Point): boolean {
  for (let k = 0; k < 2; k++) {
    if (Math.max(a[k], b[k]) < Math.min(c[k], d[k]) || Math.min(a[k], b[k]) > Math.max(c[k], d[k])) return false;
  }
  const cross = ([x, y]: Point, [u, v]: Point, [a, b]: Point) => (u - x) * (b - y) - (v - y) * (a - x);
  return cross(a, b, c) * cross(a, b, d) <= 0 && cross(c, d, a) * cross(c, d, b) <= 0;
}

export function checkRing(p: Point[]) {
  if (
    !Array.isArray(p) ||
    p.length < 3 ||
    p.length > 2048 ||
    p.some((q) => !Array.isArray(q) || q.length !== 2 || q.some((x) => !Number.isFinite(x) || Math.abs(x) > 1e6)) ||
    Math.abs(signed(p)) < 1e-8
  )
    throw Error("Invalid contour or zero area");
  for (let i = 0; i < p.length; i++) {
    const a = p[i],
      b = p[(i + 1) % p.length];
    if (Math.hypot(a[0] - b[0], a[1] - b[1]) < 1e-8) throw Error("Duplicate point");
    for (let j = i + 2; j < p.length; j++) {
      if (!i && j === p.length - 1) continue;
      const c = p[j],
        d = p[(j + 1) % p.length];
      if (segmentsMeet(a, b, c, d)) throw Error("Self-intersecting contour");
    }
  }
}
export function validate(s: Section) {
  if (
    s?.version !== 1 ||
    typeof s.name !== "string" ||
    !Array.isArray(s.regions) ||
    !s.regions.length ||
    !Array.isArray(s.materials) ||
    !Number.isFinite(s.size) ||
    s.size <= 0
  )
    throw Error("Expected a v1 section with positive mesh size");
  if (s.regions.length > 256) throw Error("Too many regions");
  for (const m of s.materials)
    if (
      typeof m.name !== "string" ||
      ![m.E, m.nu, m.density].every(Number.isFinite) ||
      m.E <= 0 ||
      m.nu <= -1 ||
      m.nu >= 0.5 ||
      m.density <= 0
    )
      throw Error("Check E, Poisson ratio and density");
  let total = 0,
    all: MultiPolygon = [];
  for (const r of s.regions) {
    if (!Number.isInteger(r.material) || !s.materials[r.material]) throw Error("Missing material");
    for (const p of loops(r)) {
      checkRing(p);
      total += p.length;
      if (total > 12000) throw Error("Too many contour points");
    }
    const shape = loops(r);
    if (union(shape).length !== 1 || union(shape)[0].length !== shape.length)
      throw Error("Holes must lie inside the profile and be disjoint");
    if (all.length && intersection(all, shape).length) throw Error("Material regions overlap");
    all = union(all, shape);
  }
  if (all.length !== 1) throw Error("The section must be connected");
}
export function reinforcement(s: Section, centres: Point[], diameter: number, material: number) {
  if (!Number.isFinite(diameter) || diameter <= 0 || !centres.length || centres.length > 100)
    throw Error("Invalid reinforcement");
  const host = s.regions[0],
    bars = centres.map(([x, y]) => ellipse(diameter, diameter, x, y, 48));
  for (let i = 0; i < bars.length; i++) {
    if (
      difference([bars[i]], loops(host)).length ||
      centres.slice(0, i).some(([x, y]) => Math.hypot(x - centres[i][0], y - centres[i][1]) <= diameter)
    )
      throw Error("Bars must fit inside the host without touching");
  }
  const next = {
    ...s,
    regions: [
      { ...host, holes: [...(host.holes ?? []), ...bars] },
      ...s.regions.slice(1),
      ...bars.map((outline) => ({ outline, material })),
    ],
  };
  validate(next);
  return next;
}

export const shapes = [
  "Rectangle",
  "Circle",
  "Ellipse",
  "CHS",
  "RHS",
  "I",
  "Channel",
  "Angle",
  "T",
  "RC rectangle",
  "RC circle",
  "RC T",
] as const;
export type Shape = (typeof shapes)[number];
export function profile(shape: Shape, b: number, h: number, t = 6, f = t, name: string = shape): Section {
  if (![b, h, t, f].every((v) => Number.isFinite(v) && v > 0)) throw Error("Dimensions must be positive");
  const rc = shape.startsWith("RC"),
    x = b / 2,
    y = h / 2,
    w = t / 2;
  let outline = rectangle(b, h),
    holes: Point[][] = [];
  if (["I", "T", "Channel", "Angle", "RC T", "CHS", "RHS"].includes(shape) && (2 * t >= b || 2 * f >= h))
    throw Error("Wall or flange too thick");
  switch (shape) {
    case "RC circle":
    case "Circle":
      outline = ellipse(b, b);
      break;
    case "Ellipse":
      outline = ellipse(b, h);
      break;
    case "CHS":
      outline = ellipse(b, b);
      holes = [ellipse(b - 2 * t, b - 2 * t)];
      break;
    case "RHS":
      holes = [rectangle(b - 2 * t, h - 2 * f)];
      break;
    case "I":
      outline = [
        [-x, -y],
        [x, -y],
        [x, f - y],
        [w, f - y],
        [w, y - f],
        [x, y - f],
        [x, y],
        [-x, y],
        [-x, y - f],
        [-w, y - f],
        [-w, f - y],
        [-x, f - y],
      ];
      break;
    case "Channel":
      outline = [
        [-x, -y],
        [x, -y],
        [x, f - y],
        [t - x, f - y],
        [t - x, y - f],
        [x, y - f],
        [x, y],
        [-x, y],
      ];
      break;
    case "Angle":
      outline = [
        [-x, -y],
        [x, -y],
        [x, f - y],
        [t - x, f - y],
        [t - x, y],
        [-x, y],
      ];
      break;
    case "RC T":
    case "T":
      outline = [
        [-w, -y],
        [w, -y],
        [w, y - f],
        [x, y - f],
        [x, y],
        [-x, y],
        [-x, y - f],
        [-w, y - f],
      ];
      break;
  }
  let s: Section = {
    version: 1,
    name,
    size: ["I", "T", "Channel", "Angle", "CHS", "RHS"].includes(shape) ? Math.min(t, f) / 2 : Math.max(b, h) / 18,
    materials: rc ? [{ ...concrete }, { ...steel, E: 200000 }] : [{ ...steel }],
    regions: [{ outline, holes, material: 0 }],
  };
  if (rc) {
    const half = shape === "RC T" ? w : x,
      cover = 40;
    const pts =
      shape === "RC circle"
        ? ellipse(b - 2 * cover, b - 2 * cover, 0, 0, 8)
        : rectangle(2 * (half - cover), h - 2 * cover);
    if (half <= cover + 8 || y <= cover + 8) throw Error("Increase section size for 40 mm bar centre cover");
    s = reinforcement(s, pts, 16, 1);
  }
  validate(s);
  return s;
}
// Nominal dimensions in mm. Sharp-corner idealisations, no rolled root radii or flange taper.
export const catalogue: [string, Shape, number, number, number, number][] = [
  ["IPE 100", "I", 55, 100, 4.1, 5.7],
  ["IPE 160", "I", 82, 160, 5, 7.4],
  ["IPE 200", "I", 100, 200, 5.6, 8.5],
  ["IPE 300", "I", 150, 300, 7.1, 10.7],
  ["IPN 200", "I", 90, 200, 7.5, 11.3],
  ["HEA 200", "I", 200, 190, 6.5, 10],
  ["HEB 200", "I", 200, 200, 9, 15],
  ["HEM 200", "I", 206, 220, 15, 25],
  ["UPN 200", "Channel", 75, 200, 8.5, 11.5],
  ["UPE 200", "Channel", 80, 200, 6, 11],
  ["L 80×80×8", "Angle", 80, 80, 8, 8],
  ["L 100×75×8", "Angle", 100, 75, 8, 8],
  ["RHS 200×100×6", "RHS", 100, 200, 6, 6],
  ["SHS 100×100×5", "RHS", 100, 100, 5, 5],
  ["CHS 114.3×5", "CHS", 114.3, 114.3, 5, 5],
  ["IPE 140", "I", 73, 140, 4.7, 6.9],
  ["IPE 450", "I", 190, 450, 9.4, 14.6],
  ["IPE 500", "I", 200, 500, 10.2, 16],
  ["HEB 300", "I", 300, 300, 11, 19],
  ["RHS 160×100×6", "RHS", 100, 160, 6, 6],
  ["CHS 88.9×5", "CHS", 88.9, 88.9, 5, 5],
  ["RC 300×500", "RC rectangle", 300, 500, 10, 10],
  ["RC Ø400", "RC circle", 400, 400, 10, 10],
  ["RC T 600×500", "RC T", 600, 500, 200, 100],
];

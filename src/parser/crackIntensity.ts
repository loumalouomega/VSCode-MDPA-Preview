/**
 * Stress intensity along a crack front (former roadmap item 137), from a solved
 * linear-elastic case.
 *
 * Two independent estimates per front node. The first is the energy release
 * rate, as an integral over the elements around that stretch of the front (the
 * domain form of the J integral, with a virtual advance that is one near the
 * front and falls to nothing at the integration radius). It should not depend on
 * that radius, so it is taken at several. The second reads the relative movement
 * of the two crack faces close to the front and extrapolates to it, which also
 * separates opening from sliding and tearing.
 *
 * Pure module (no vtk/vscode imports).
 */
import { VtkCellType } from "./geometryMap";
import { along, cross, dot, sub, unit } from "./roundFace";
import type { FieldData, MdpaModel, SubModelPart } from "./types";
import { cellCategory, cornerCount, nodeIndexMap } from "./writers/writerCommon";

type Vec3 = [number, number, number];

export interface IntensityParams {
  /** SubModelPart with the children Upper and Lower that Insert crack writes. */
  crack: string;
  /** In the units of the mesh and its displacements. */
  young: number;
  poisson: number;
  /** Nodal displacement field; default DISPLACEMENT. */
  variable?: string;
  /** Integration radii; default 3, 4, 5 and 6 front elements. */
  radii?: number[];
  /** Pressure acting on both crack faces, when the case has one. */
  pressure?: number;
  /** Gives a verdict when present, in the units of K. */
  toughness?: number;
}

/**
 * The case's mesh carrying the displacements of a results file, which holds the
 * nodes in the same order but none of the parts the crack is read from.
 */
export function withResults(mesh: MdpaModel, results: MdpaModel): MdpaModel {
  if (mesh === results) return mesh;
  if (mesh.nodeCount !== results.nodeCount) throw new Error(`The mesh has ${mesh.nodeCount} nodes and the results ${results.nodeCount}. Choose the mesh this case was solved on.`);
  const order = (m: MdpaModel): number[] => Array.from(m.nodeIds.keys()).sort((a, b) => m.nodeIds[a] - m.nodeIds[b]);
  const [a, b] = [order(mesh), order(results)];
  const { min, max } = mesh.bounds;
  const slack = 1e-5 * Math.hypot(max[0] - min[0], max[1] - min[1], max[2] - min[2]);
  // Both faces of a crack have nodes at the same place, so only the order can tell them apart.
  const same = new Map<number, number>();
  a.forEach((i, k) => {
    const j = b[k];
    for (let c = 0; c < 3; c++) if (Math.abs(mesh.coords[3 * i + c] - results.coords[3 * j + c]) > slack) throw new Error("The nodes of the results are not those of the mesh. Choose the mesh this case was solved on.");
    same.set(results.nodeIds[j], mesh.nodeIds[i]);
  });
  const fields = results.fields.filter((f) => f.kind === "Nodal").map((f) => ({ ...f, ids: Int32Array.from(f.ids, (id) => same.get(id)!) }));
  return { ...mesh, fields: [...fields, ...results.fields.filter((f) => f.kind !== "Nodal")] };
}

/** Paths of the parts that Insert crack wrote. */
export function crackParts(parts: SubModelPart[]): string[] {
  return parts.flatMap((p) => [
    ...(["Upper", "Lower"].every((n) => p.children.some((c) => c.name === n && c.conditionIds.length > 0)) ? [p.path] : []),
    ...crackParts(p.children),
  ]);
}

export interface FrontPoint {
  node: number;
  /** Distance along the front. */
  s: number;
  at: Vec3;
  /** Energy release rate at each radius, and the one kept (their mean). */
  gRadii: number[];
  g: number;
  /** From the energy: the size of K for any mix of opening and sliding. */
  kEnergy: number;
  /** From the crack opening. */
  k1?: number;
  k2?: number;
  k3?: number;
  /** The three together, on the same footing as `kEnergy`. */
  kOpening?: number;
  /** Too close to where the front leaves the part: neither estimate holds there. */
  nearSurface: boolean;
}

export interface IntensityResult {
  points: FrontPoint[];
  closed: boolean;
  frontLength: number;
  elementSize: number;
  radii: number[];
  /** Highest K from the energy, away from the surface, and where. */
  highest: FrontPoint;
  /** Largest spread of the energy over the radii, and its largest gap to the opening, both relative. */
  radiusSpread: number;
  gap?: number;
  verdict?: "below" | "above";
  warnings: string[];
}

const PLASTIC = /PLASTIC|DAMAGE|INELASTIC/;
/** Displacement gradients above this are no longer small. */
const LARGE = 0.1;

export function crackIntensity(model: MdpaModel, params: IntensityParams): IntensityResult {
  const { young: E, poisson: nu } = params;
  if (!(E > 0)) throw new Error("Give Young's modulus above zero.");
  if (!(nu >= 0 && nu < 0.5)) throw new Error("Give Poisson's ratio between 0 and 0.5.");
  const spoiled = model.fields.find((f) => PLASTIC.test(f.variable) && f.values.some((v) => Math.abs(v) > 1e-12));
  if (spoiled) throw new Error(`The results hold ${spoiled.variable}, so the material did not stay elastic. A stress intensity factor needs a linear-elastic solution.`);
  const variable = params.variable ?? "DISPLACEMENT";
  const field = model.fields.find((f) => f.kind === "Nodal" && f.variable === variable);
  if (!field || field.components < 3) throw new Error(`The results have no nodal field "${variable}" with three components.`);

  const front = readFront(model, params.crack);
  const u = displacements(model, field);
  const h = front.length / front.edges;
  const radii = [...(params.radii ?? [3, 4, 5, 6].map((k) => k * h))].sort((a, b) => a - b);
  if (radii.length === 0 || !radii.every((r) => r > 0)) throw new Error("Integration radii must be above zero.");
  const solids = solidsNear(model, front, radii[radii.length - 1]);

  const lame = { mu: E / (2 * (1 + nu)), lambda: (E * nu) / ((1 + nu) * (1 - 2 * nu)) };
  const strip = E / (1 - nu * nu);
  const energies = radii.map((r) => release(front, solids, u, r, h, lame, params.pressure ?? 0));
  if (solids.strain > LARGE) throw new Error(`The part deforms too much near the front (displacement gradients up to ${short(solids.strain)}). A stress intensity factor needs small deformation.`);
  const openings = opening(front, u, h, strip, lame.mu);
  const reach = 2 * h;
  const points = front.nodes.map((node, i): FrontPoint => {
    const gRadii = energies.map((e) => e[i]), g = gRadii.reduce((a, b) => a + b, 0) / gRadii.length;
    const s = front.s[i];
    return {
      node: model.nodeIds[node], s, at: front.at(node), gRadii, g, kEnergy: Math.sqrt(Math.max(0, g) * strip), ...openings[i],
      nearSurface: !front.closed && Math.min(s, front.length - s) < Math.max(reach, radii[0]),
    };
  });
  const inner = points.filter((p) => !p.nearSurface);
  const warnings: string[] = [];
  if (inner.length === 0) warnings.push("The whole front is close to the part's surface, where the method does not hold. Use a finer mesh at the front.");
  const usable = inner.length > 0 ? inner : points;
  const highest = usable.reduce((a, b) => (b.kEnergy > a.kEnergy ? b : a));
  const size = Math.max(...usable.map((p) => Math.abs(p.g)));
  const radiusSpread = size > 0 ? Math.max(...usable.map((p) => (Math.max(...p.gRadii) - Math.min(...p.gRadii)) / size)) : 0;
  const measured = usable.filter((p) => p.k1 !== undefined);
  const gap = measured.length > 0 && highest.kEnergy > 0
    ? Math.max(...measured.map((p) => Math.abs(p.kOpening! - p.kEnergy))) / highest.kEnergy : undefined;
  const linear = solids.cells[0].nodes.length === 4;
  if (usable.some((p) => p.g < -0.05 * size)) warnings.push("The energy comes out negative somewhere, which cannot be. If the crack faces are loaded, give their pressure.");
  else {
    if (radiusSpread > 0.1) warnings.push(`The energy changes by up to ${Math.round(100 * radiusSpread)}% with the integration radius. Use smaller elements at the front, and keep the radii inside the part and away from loads.`);
    // Linear elements open some 18% too little next to the front, whatever their size.
    if (gap !== undefined && gap > (linear ? 0.3 : 0.12)) warnings.push(`The two estimates differ by up to ${Math.round(100 * gap)}%. Trust neither until a finer mesh brings them together.`);
    else if (linear) warnings.push("With linear elements the opening reads some 20% low. Use the energy, or quadratic elements for both.");
  }
  if (measured.some((p) => p.k1! < -0.05 * highest.kEnergy)) warnings.push("The crack faces press into each other somewhere. Without contact between them, the result there has no meaning.");
  const verdict = params.toughness === undefined ? undefined : highest.kEnergy < params.toughness ? "below" : "above";
  return { points, closed: front.closed, frontLength: front.length, elementSize: h, radii, highest, radiusSpread, gap, verdict, warnings };
}

// --- the front ------------------------------------------------------------------

interface Front {
  /** Corner nodes in order, as indices, with the distance along the front and the two directions at each. */
  nodes: number[]; s: number[];
  /** The way the crack would grow, and from the lower face to the upper one. */
  ahead: Vec3[]; up: Vec3[];
  closed: boolean; length: number; edges: number;
  at(i: number): Vec3;
  /** Nodes at the same place on the two faces. */
  pairs: { upper: number; lower: number }[];
  /** Corner triangles of both faces, with the side they are on. */
  faces: { nodes: number[]; upper: boolean }[];
}

function findPart(parts: SubModelPart[], path: string): SubModelPart | undefined {
  for (const p of parts) { const hit = p.path === path || p.name === path ? p : findPart(p.children, path); if (hit) return hit; }
  return undefined;
}

function readFront(model: MdpaModel, path: string): Front {
  const crack = findPart(model.subModelParts, path);
  if (!crack) throw new Error(`There is no SubModelPart "${path}".`);
  const [top, bottom] = ["Upper", "Lower"].map((n) => crack.children.find((c) => c.name === n));
  if (!top || !bottom) throw new Error(`"${path}" is not a crack made by Insert crack: it needs the parts Upper and Lower.`);
  const index = nodeIndexMap(model);
  const at = (i: number): Vec3 => [model.coords[3 * i], model.coords[3 * i + 1], model.coords[3 * i + 2]];
  const side = (p: SubModelPart): number[][] => {
    const ids = new Set(p.conditionIds), out: number[][] = [];
    for (const b of model.blocks) {
      if (b.kind !== "Conditions" || b.vtkCellType === undefined || cellCategory(b.vtkCellType) !== "surface") continue;
      const n = cornerCount(b.vtkCellType);
      for (let c = 0; c < b.count; c++) if (ids.has(b.entityIds[c])) out.push(Array.from({ length: n }, (_, k) => index.get(b.connectivity[c * b.stride + k])!));
    }
    if (out.length === 0) throw new Error(`"${p.path}" has no faces. Results opened from a file without conditions cannot be used; open the mesh with its results applied.`);
    return out;
  };
  const upper = side(top), lower = side(bottom);
  const lowerNodes = new Set(lower.flat());
  const shared = new Set(upper.flat().filter((n) => lowerNodes.has(n)));
  if (shared.size === 0) throw new Error("The two crack faces share no node, so there is no front.");

  // Edges of one face only, with both ends on the front.
  const byEdge = new Map<string, { a: number; b: number; face: number[]; count: number }>();
  for (const f of upper) f.forEach((a, k) => {
    const b = f[(k + 1) % f.length], key = a < b ? `${a}_${b}` : `${b}_${a}`, known = byEdge.get(key);
    if (known) known.count++; else byEdge.set(key, { a, b, face: f, count: 1 });
  });
  const edges = [...byEdge.values()].filter((e) => e.count === 1 && shared.has(e.a) && shared.has(e.b));
  const next = new Map<number, { to: number; edge: (typeof edges)[number] }[]>();
  for (const e of edges) for (const [p, q] of [[e.a, e.b], [e.b, e.a]]) next.set(p, [...(next.get(p) ?? []), { to: q, edge: e }]);
  const ends = [...next].filter(([, l]) => l.length !== 2).map(([n]) => n);
  if (next.size === 0 || ends.length > 2) throw new Error("The crack front is not one line.");
  const start = ends[0] ?? edges[0].a;
  const nodes = [start], used: (typeof edges)[number][] = [];
  for (let here = start; ;) {
    const step = next.get(here)!.find((x) => !used.includes(x.edge));
    if (!step) break;
    used.push(step.edge);
    here = step.to;
    if (here === start) break;
    nodes.push(here);
  }
  if (nodes.length !== next.size) throw new Error("The crack front is not one line.");
  const closed = ends.length === 0;

  // The upper face's normal, pointed at the material above it.
  const solidSide = materialSide(model, index, upper[0], at);
  const reversed = dot(normalOf(upper[0], at), solidSide) < 0;
  const edgeUp = used.map((e) => { const n = normalOf(e.face, at); return reversed ? ([-n[0], -n[1], -n[2]] as Vec3) : n; });
  const edgeAhead = used.map((e, i) => {
    const line = unit(sub(at(e.b), at(e.a)));
    const way = unit(cross(line, edgeUp[i]));
    const middle = e.face.reduce<Vec3>((m, n) => along(m, at(n), 1 / e.face.length), [0, 0, 0]);
    return dot(way, sub(middle, at(e.a))) > 0 ? ([-way[0], -way[1], -way[2]] as Vec3) : way;
  });
  const mean = (list: Vec3[], i: number): Vec3 => {
    const last = used.length, a = i > 0 ? i - 1 : closed ? last - 1 : 0, b = i < last ? i : last - 1;
    return unit(along(list[a], list[b], 1));
  };
  const s = [0];
  let length = 0;
  used.forEach((e, i) => { length += Math.hypot(...sub(at(e.b), at(e.a))); if (i + 1 < nodes.length) s.push(length); });

  const place = (n: number): string => at(n).join(" ");
  const twin = new Map(lower.flat().map((n) => [place(n), n]));
  const pairs = [...new Set(upper.flat())].filter((n) => !shared.has(n)).flatMap((n) => { const m = twin.get(place(n)); return m === undefined ? [] : [{ upper: n, lower: m }]; });
  return {
    nodes, s, closed, length, edges: used.length, at, pairs,
    ahead: nodes.map((_, i) => mean(edgeAhead, i)), up: nodes.map((_, i) => mean(edgeUp, i)),
    faces: [...upper.map((f) => ({ nodes: f, upper: true })), ...lower.map((f) => ({ nodes: f, upper: false }))],
  };
}

function normalOf(f: number[], at: (i: number) => Vec3): Vec3 {
  return unit(cross(sub(at(f[1]), at(f[0])), sub(at(f[2]), at(f[0]))));
}

/** From a face toward the solid element that has it. */
function materialSide(model: MdpaModel, index: ReturnType<typeof nodeIndexMap>, face: number[], at: (i: number) => Vec3): Vec3 {
  const want = new Set(face);
  for (const b of model.blocks) {
    if (b.kind !== "Elements" || b.vtkCellType === undefined || cellCategory(b.vtkCellType) !== "volume") continue;
    const n = cornerCount(b.vtkCellType);
    for (let c = 0; c < b.count; c++) {
      const nodes = Array.from({ length: n }, (_, k) => index.get(b.connectivity[c * b.stride + k])!);
      if (nodes.filter((x) => want.has(x)).length < face.length) continue;
      const other = nodes.find((x) => !want.has(x))!;
      return sub(at(other), at(face[0]));
    }
  }
  throw new Error("No solid element holds the crack's upper face.");
}

/** Nearest place on the front: the distance along it, how far away, and the directions there. */
function nearest(front: Front, p: Vec3): { s: number; r: number; ahead: Vec3 } {
  let best = { s: 0, r: Infinity, ahead: front.ahead[0] };
  const n = front.nodes.length;
  for (let i = 0; i < front.edges; i++) {
    const j = (i + 1) % n, a = front.at(front.nodes[i]), d = sub(front.at(front.nodes[j]), a), l = dot(d, d);
    const t = Math.min(1, Math.max(0, dot(sub(p, a), d) / l));
    const r = Math.hypot(...sub(p, along(a, d, t)));
    if (r < best.r) {
      const [x, y] = [front.ahead[i], front.ahead[j]];
      best = { s: front.s[i] + t * Math.sqrt(l), r, ahead: [x[0] + t * (y[0] - x[0]), x[1] + t * (y[1] - x[1]), x[2] + t * (y[2] - x[2])] };
    }
  }
  return best;
}

const apart = (front: Front, a: number, b: number): number => { const d = Math.abs(a - b); return front.closed ? Math.min(d, front.length - d) : d; };

// --- the energy --------------------------------------------------------------------

interface Solids {
  /** Elements with a node inside the largest radius: all their nodes, and shape gradients with weights at the integration points. */
  cells: { nodes: number[]; points: { weight: number; grads: Vec3[] }[] }[];
  near: Map<number, { s: number; r: number; ahead: Vec3 }>;
  strain: number;
}

const TET10_EDGES = [[0, 1], [1, 2], [0, 2], [0, 3], [1, 3], [2, 3]];

/** Derivatives of the shape functions with respect to the four volume coordinates. */
function shapeSlopes(nodes: number, l: number[]): number[][] {
  if (nodes === 4) return [0, 1, 2, 3].map((k) => [0, 1, 2, 3].map((m) => (m === k ? 1 : 0)));
  return [
    ...[0, 1, 2, 3].map((k) => [0, 1, 2, 3].map((m) => (m === k ? 4 * l[k] - 1 : 0))),
    ...TET10_EDGES.map(([a, b]) => [0, 1, 2, 3].map((m) => (m === a ? 4 * l[b] : m === b ? 4 * l[a] : 0))),
  ];
}

function solidsNear(model: MdpaModel, front: Front, reach: number): Solids {
  const index = nodeIndexMap(model);
  const box = [0, 1, 2].map((k) => { const v = front.nodes.map((n) => front.at(n)[k]); return [Math.min(...v) - reach, Math.max(...v) + reach]; });
  const near: Solids["near"] = new Map(), cells: Solids["cells"] = [];
  const known = new Map<number, boolean>();
  const close = (i: number): boolean => {
    let v = known.get(i);
    if (v === undefined) {
      const p = front.at(i);
      v = p.every((x, k) => x >= box[k][0] && x <= box[k][1]);
      if (v) { const m = nearest(front, p); near.set(i, m); v = m.r < reach; }
      known.set(i, v);
    }
    return v;
  };
  const inner = 0.58541019662496845, outer = 0.1381966011250105;
  for (const b of model.blocks) {
    if (b.kind !== "Elements" || b.vtkCellType === undefined || cellCategory(b.vtkCellType) !== "volume") continue;
    const tet = b.vtkCellType === VtkCellType.TETRA || b.vtkCellType === VtkCellType.QUADRATIC_TETRA;
    for (let c = 0; c < b.count; c++) {
      const nodes = Array.from({ length: b.stride }, (_, k) => index.get(b.connectivity[c * b.stride + k])!);
      if (!nodes.some(close)) continue;
      if (!tet) throw new Error("The elements around the front must be tetrahedra, linear or quadratic.");
      for (const n of nodes) if (!near.has(n)) near.set(n, nearest(front, front.at(n)));
      const x = nodes.map(front.at);
      const places = nodes.length === 4 ? [[0.25, 0.25, 0.25, 0.25]] : [0, 1, 2, 3].map((k) => [0, 1, 2, 3].map((m) => (m === k ? inner : outer)));
      const points = places.map((l) => {
        const slopes = shapeSlopes(nodes.length, l);
        // Three independent coordinates: the last of the four is one minus the rest.
        const local = slopes.map((d) => [d[1] - d[0], d[2] - d[0], d[3] - d[0]]);
        const j = [0, 1, 2].map((r) => [0, 1, 2].map((k) => local.reduce((sum, d, n) => sum + d[r] * x[n][k], 0)) as Vec3);
        const det = dot(cross(j[0], j[1]), j[2]);
        const inv = [cross(j[1], j[2]), cross(j[2], j[0]), cross(j[0], j[1])];
        const grads = local.map((d): Vec3 => [0, 1, 2].map((k) => (inv[0][k] * d[0] + inv[1][k] * d[1] + inv[2][k] * d[2]) / det) as Vec3);
        return { weight: Math.abs(det) / 6 / places.length, grads };
      });
      cells.push({ nodes, points });
    }
  }
  if (cells.length === 0) throw new Error("There are no solid elements around the front.");
  return { cells, near, strain: 0 };
}

function displacements(model: MdpaModel, f: FieldData): (i: number) => Vec3 {
  const row = new Map<number, number>(), index = nodeIndexMap(model);
  f.ids.forEach((id, i) => { const at = index.get(id); if (at !== undefined) row.set(at, i); });
  return (i) => {
    const r = row.get(i);
    if (r === undefined) throw new Error(`Node ${model.nodeIds[i]} near the front has no ${f.variable}.`);
    return [f.values[r * f.components], f.values[r * f.components + 1], f.values[r * f.components + 2]];
  };
}

/** One inside 40% of the radius, falling to nothing at it. */
const fade = (r: number, radius: number): number => Math.min(1, Math.max(0, (radius - r) / (0.6 * radius)));

/** Energy release rate at every front node for one radius. */
function release(front: Front, solids: Solids, u: (i: number) => Vec3, radius: number, h: number, m: { mu: number; lambda: number }, pressure: number): number[] {
  const width = Math.max(radius, 2 * h);
  const total = new Float64Array(front.nodes.length), share = new Float64Array(front.nodes.length);
  // The advance has the shape of a hat along the front, centred at each node in turn.
  const hats = (s: number): [number, number][] => {
    const out: [number, number][] = [];
    front.s.forEach((x, i) => { const w = 1 - apart(front, s, x) / width; if (w > 0) out.push([i, w]); });
    return out;
  };
  for (let i = 0; i < front.edges; i++) {
    const a = front.s[i], l = (i + 1 < front.s.length ? front.s[i + 1] : front.length) - a;
    for (const t of [0.2113248654, 0.7886751346]) for (const [k, w] of hats(a + t * l)) share[k] += (w * l) / 2;
  }
  const weights = new Map<number, Map<number, Vec3>>();
  const advance = (n: number): Map<number, Vec3> => {
    let v = weights.get(n);
    if (!v) {
      weights.set(n, (v = new Map()));
      const p = solids.near.get(n)!, f = fade(p.r, radius);
      if (f > 0) for (const [k, w] of hats(p.s)) v.set(k, [p.ahead[0] * f * w, p.ahead[1] * f * w, p.ahead[2] * f * w]);
    }
    return v;
  };
  for (const c of solids.cells) {
    const q = c.nodes.map(advance);
    if (q.every((x) => x.size === 0)) continue;
    const d = c.nodes.map(u);
    for (const p of c.points) {
      // g[k][j]: change of displacement j along direction k.
      const g = [0, 1, 2].map((k) => [0, 1, 2].map((j) => d.reduce((sum, v, n) => sum + p.grads[n][k] * v[j], 0)));
      solids.strain = Math.max(solids.strain, ...g.flat().map(Math.abs));
      const e = [0, 1, 2].map((i) => [0, 1, 2].map((j) => (g[i][j] + g[j][i]) / 2)), trace = e[0][0] + e[1][1] + e[2][2];
      const stress = e.map((r, i) => r.map((v, j) => 2 * m.mu * v + (i === j ? m.lambda * trace : 0)));
      let w = 0;
      for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) w += (stress[i][j] * e[i][j]) / 2;
      // flow[i][k] = stress_ij du_j/dx_k - w (i = k)
      const flow = [0, 1, 2].map((i) => [0, 1, 2].map((k) => stress[i][0] * g[k][0] + stress[i][1] * g[k][1] + stress[i][2] * g[k][2] - (i === k ? w : 0)));
      q.forEach((list, n) => {
        const b = p.grads[n];
        for (const [at, v] of list) {
          let sum = 0;
          for (let i = 0; i < 3; i++) for (let k = 0; k < 3; k++) sum += flow[i][k] * v[k] * b[i];
          total[at] += sum * p.weight;
        }
      });
    }
  }
  if (pressure !== 0) for (const f of front.faces) {
    // The faces' own load does work as they advance: only the slope along the face counts.
    for (const n of f.nodes) if (!solids.near.has(n)) solids.near.set(n, nearest(front, front.at(n)));
    const q = f.nodes.map(advance);
    if (q.every((x) => x.size === 0)) continue;
    const [a, b, c] = f.nodes.map(front.at), d = f.nodes.map(u);
    const [x, y] = [sub(b, a), sub(c, a)], n = cross(x, y), size = Math.hypot(...n);
    const up = front.up[0], sign = dot(n, up) > 0 ? 1 : -1;
    const outward = (sign * (f.upper ? -1 : 1)) / size;
    const traction: Vec3 = [-pressure * n[0] * outward, -pressure * n[1] * outward, -pressure * n[2] * outward];
    const [gx, gy] = [cross(y, n), cross(n, x)].map((v) => [v[0] / (size * size), v[1] / (size * size), v[2] / (size * size)] as Vec3);
    const work = (dir: Vec3): number => {
      const [p, r] = [dot(gx, dir), dot(gy, dir)];
      return [0, 1, 2].reduce((sum, j) => sum + traction[j] * (p * (d[1][j] - d[0][j]) + r * (d[2][j] - d[0][j])), 0);
    };
    q.forEach((list) => { for (const [at, v] of list) total[at] -= (work(v) * size) / 6; });
  }
  return Array.from(total, (v, i) => v / share[i]);
}

// --- the opening ----------------------------------------------------------------------

/** K from the relative movement of the faces, fitted between 1.5 and 6 elements behind the front and read at it. */
function opening(front: Front, u: (i: number) => Vec3, h: number, strip: number, mu: number): Pick<FrontPoint, "k1" | "k2" | "k3" | "kOpening">[] {
  const rows = front.pairs.flatMap(({ upper, lower }) => {
    const p = nearest(front, front.at(upper));
    if (p.r < 1.5 * h || p.r > 6 * h) return [];
    return [{ ...p, jump: sub(u(upper), u(lower)), scale: Math.sqrt((2 * Math.PI) / p.r) }];
  });
  return front.nodes.map((_, i) => {
    const up = front.up[i], ahead = front.ahead[i], side = cross(up, ahead);
    const local = rows.filter((r) => apart(front, r.s, front.s[i]) < 3 * h);
    if (local.length < 6) return {};
    const at0 = (value: (jump: Vec3) => number, stiff: number): number => {
      let n = 0, x = 0, y = 0, xx = 0, xy = 0;
      for (const r of local) { const v = value(r.jump) * r.scale * stiff; n++; x += r.r; y += v; xx += r.r * r.r; xy += r.r * v; }
      const det = n * xx - x * x;
      return det > 1e-12 * n * xx ? (y * xx - x * xy) / det : y / n;
    };
    const k1 = at0((j) => dot(j, up), strip / 8), k2 = at0((j) => dot(j, ahead), strip / 8), k3 = at0((j) => dot(j, side), mu / 4);
    return { k1, k2, k3, kOpening: Math.sqrt(k1 * k1 + k2 * k2 + (k3 * k3 * strip) / (2 * mu)) };
  });
}

const short = (v: number): string => String(Number(v.toPrecision(3)));

export function describeIntensity(r: IntensityResult): string {
  const p = r.highest;
  return [
    `Highest stress intensity ${short(p.kEnergy)} at node ${p.node} (${p.at.map(short).join(", ")}), from the energy release rate ${short(p.g)}.`,
    p.k1 === undefined ? "" : `The crack opening there gives ${short(p.k1)} opening, ${short(p.k2!)} sliding and ${short(p.k3!)} tearing.`,
    r.verdict === undefined ? "" : r.verdict === "below" ? "It is below the toughness given: the crack does not grow under this load." : "It reaches the toughness given: the crack would grow under this load.",
    ...r.warnings,
  ].filter(Boolean).join(" ");
}

/** One row per front node, with the energy at every radius. */
export function intensityCsv(r: IntensityResult): string {
  const head = ["node", "s", "x", "y", "z", "K_energy", "G", ...r.radii.map((v) => `G_r${short(v)}`), "K_opening", "K1_opening", "K2_opening", "K3_opening", "near_surface"];
  const rows = r.points.map((p) => [p.node, p.s, ...p.at, p.kEnergy, p.g, ...p.gRadii, p.kOpening ?? "", p.k1 ?? "", p.k2 ?? "", p.k3 ?? "", p.nearSurface ? 1 : 0]);
  return [head, ...rows].map((l) => l.join(",")).join("\n") + "\n";
}

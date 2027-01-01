/**
 * A nodal field read at any point with the shape functions of the element the
 * point lies in, as the solver itself would read it. `sampleNodalFieldAt` cuts
 * every cell into flat triangles and tetrahedra instead, which is enough to draw
 * or compare a field but makes the displacement of a quadratic or hexahedral mesh
 * kink inside its elements: a part driven by such a displacement is strained
 * where the original is not.
 *
 * A point just outside the mesh, such as a node on a curved face that the coarser
 * mesh cuts off, takes the value the nearest element gives there.
 *
 * Pure module: no vscode / DOM / fs.
 */
import { VtkCellType } from "./geometryMap";
import { int32Buffer } from "./growBuffer";
import { cellCategory, nodeIndexMap } from "./writers/writerCommon";
import type { EntityBlock, FieldData, MdpaModel } from "./types";

type Point = number[];

/** An element in its own coordinates. */
interface Shape {
  /** Shape functions at a point, one for each node used. */
  at(x: Point): number[];
  /** Nodes used, the first of the cell. */
  count: number;
  /** The point of the element nearest to one in its coordinates. */
  inside(x: Point): Point;
  middle: Point;
}

const clip = (v: number, lo: number, hi: number): number => Math.min(hi, Math.max(lo, v));
const box = (x: Point): Point => x.map((v) => clip(v, -1, 1));
const simplex = (x: Point): Point => {
  const up = x.map((v) => Math.max(0, v)), sum = up.reduce((s, v) => s + v, 0);
  return sum > 1 ? up.map((v) => v / sum) : up;
};
const prism = (x: Point): Point => [...simplex(x.slice(0, 2)), clip(x[2], 0, 1)];

const total = (p: number[]): number => p.reduce((s, v) => s + v, 0);
/** Products of powers up to `degree` in every direction, where `keep` allows them. */
const powers = (dimension: number, degree: number, keep: (p: number[]) => boolean = () => true): number[][] => {
  let all: number[][] = [[]];
  for (let k = 0; k < dimension; k++) all = all.flatMap((p) => Array.from({ length: degree + 1 }, (_, d) => [...p, d]));
  return all.filter(keep);
};
/** The corners, then the middles of the listed groups of them. */
const withMiddles = (corners: Point[], ...groups: number[][]): Point[] => [
  ...corners,
  ...groups.map((g) => corners[0].map((_, k) => g.reduce((s, n) => s + corners[n][k], 0) / g.length)),
];

/** The functions made of these terms that are one at their own node and zero at the others. */
function lagrange(nodes: Point[], terms: number[][], inside: (x: Point) => Point): Shape {
  const n = nodes.length;
  const value = (x: Point): number[] => terms.map((p) => p.reduce((v, d, k) => v * x[k] ** d, 1));
  // Gauss-Jordan on [terms at the nodes | identity].
  const m = nodes.map((x, i) => [...value(x), ...nodes.map((_, j) => (i === j ? 1 : 0))]);
  for (let c = 0; c < n; c++) {
    let best = c;
    for (let r = c; r < n; r++) if (Math.abs(m[r][c]) > Math.abs(m[best][c])) best = r;
    [m[c], m[best]] = [m[best], m[c]];
    const d = m[c][c];
    m[c] = m[c].map((v) => v / d);
    for (let r = 0; r < n; r++) if (r !== c && m[r][c] !== 0) { const f = m[r][c]; m[r] = m[r].map((v, k) => v - f * m[c][k]); }
  }
  const inverse = m.map((row) => row.slice(n));
  return {
    count: n, inside,
    middle: nodes[0].map((_, k) => nodes.reduce((s, x) => s + x[k], 0) / n),
    at: (x) => { const v = value(x); return nodes.map((_, j) => v.reduce((s, t, i) => s + t * inverse[i][j], 0)); },
  };
}

const TRIANGLE = [[0, 0], [1, 0], [0, 1]];
const SQUARE = [[-1, -1], [1, -1], [1, 1], [-1, 1]];
const TETRA = [[0, 0, 0], [1, 0, 0], [0, 1, 0], [0, 0, 1]];
const PRISM = [0, 1].flatMap((z) => TRIANGLE.map((p) => [...p, z]));
const CUBE = [-1, 1].flatMap((z) => SQUARE.map((p) => [...p, z]));
const AROUND3 = [[0, 1], [1, 2], [2, 0]], AROUND4 = [[0, 1], [1, 2], [2, 3], [3, 0]];
const up = (edges: number[][], by: number): number[][] => edges.map((e) => e.map((v) => v + by));
const PRISM_EDGES = [...AROUND3, ...up(AROUND3, 3), [0, 3], [1, 4], [2, 5]];
const CUBE_EDGES = [...AROUND4, ...up(AROUND4, 4), [0, 4], [1, 5], [2, 6], [3, 7]];
const CUBE_FACES = [[0, 3, 4, 7], [1, 2, 5, 6], [0, 1, 4, 5], [2, 3, 6, 7], [0, 1, 2, 3], [4, 5, 6, 7], [0, 1, 2, 3, 4, 5, 6, 7]];
const upTo = (degree: number) => (p: number[]): boolean => total(p) <= degree;
/** At most one square in a product, as in the elements without nodes inside their faces. */
const oneSquare = (p: number[]): boolean => p.filter((v) => v === 2).length <= 1;

const PYRAMID: Shape = {
  count: 5, inside: box, middle: [0, 0, -0.5],
  at: ([x, y, z]) => [...SQUARE.map(([a, b]) => ((1 + a * x) * (1 + b * y) * (1 - z)) / 8), (1 + z) / 2],
};

const C = VtkCellType;
/** Node order is VTK's, as everywhere in a model. */
const SHAPES: Record<number, Shape> = {
  [C.TRIANGLE]: lagrange(TRIANGLE, powers(2, 1, upTo(1)), simplex),
  [C.QUADRATIC_TRIANGLE]: lagrange(withMiddles(TRIANGLE, ...AROUND3), powers(2, 2, upTo(2)), simplex),
  [C.QUAD]: lagrange(SQUARE, powers(2, 1), box),
  [C.QUADRATIC_QUAD]: lagrange(withMiddles(SQUARE, ...AROUND4), powers(2, 2, oneSquare), box),
  [C.BIQUADRATIC_QUAD]: lagrange(withMiddles(SQUARE, ...AROUND4, [0, 1, 2, 3]), powers(2, 2), box),
  [C.TETRA]: lagrange(TETRA, powers(3, 1, upTo(1)), simplex),
  [C.QUADRATIC_TETRA]: lagrange(withMiddles(TETRA, ...AROUND3, [0, 3], [1, 3], [2, 3]), powers(3, 2, upTo(2)), simplex),
  [C.PYRAMID]: PYRAMID,
  // The curve of a quadratic pyramid's edges is left out.
  [C.QUADRATIC_PYRAMID]: PYRAMID,
  [C.WEDGE]: lagrange(PRISM, powers(3, 1, (p) => p[0] + p[1] <= 1), prism),
  [C.QUADRATIC_WEDGE]: lagrange(withMiddles(PRISM, ...PRISM_EDGES), powers(3, 2, (p) => p[0] + p[1] <= (p[2] === 2 ? 1 : 2)), prism),
  [C.HEXAHEDRON]: lagrange(CUBE, powers(3, 1), box),
  [C.QUADRATIC_HEXAHEDRON]: lagrange(withMiddles(CUBE, ...CUBE_EDGES), powers(3, 2, oneSquare), box),
  [C.TRIQUADRATIC_HEXAHEDRON]: lagrange(withMiddles(CUBE, ...CUBE_EDGES, ...CUBE_FACES), powers(3, 2), box),
};

export interface ShapeSample {
  /** Row-major, `field.components` per point; NaN where a point has no value. */
  values: Float64Array;
  covered: Uint8Array;
  /** Points outside the mesh that took the nearest element's value, and the greatest distance among them. */
  beside: number;
  furthest: number;
}

interface Cell {
  shape: Shape;
  /** Node positions, and rows in the field (-1 for none). */
  x: Point[];
  rows: number[];
  lo: Point;
  hi: Point;
  size: number;
}

/** Whether the field is the same read by cutting the cells into flat triangles or tetrahedra: they are those already. */
export function isFlatSimplexMesh(model: MdpaModel): boolean {
  const types = model.blocks.filter((b) => b.kind !== "Conditions" && b.count > 0).map((b) => b.vtkCellType);
  return types.includes(C.TETRA) ? types.every((t) => t === C.TETRA || t === undefined || !SHAPES[t] || SHAPES[t].middle.length < 3) : types.length > 0 && types.every((t) => t === C.TRIANGLE);
}

/** Whether every cell that could carry a field has shape functions here. */
export function hasShapeFunctions(model: MdpaModel): boolean {
  return model.blocks.every((b) => b.kind === "Conditions" || b.vtkCellType === undefined || SHAPES[b.vtkCellType] !== undefined || ["point", "line"].includes(cellCategory(b.vtkCellType)));
}

/** The cells that carry the field (those of the highest dimension) near the points, found again by where they are. */
function cellsNear(model: MdpaModel, field: FieldData, lo: Point, hi: Point, reach: number): { count: number; cell(n: number): Cell; near(p: Point): number[] } {
  const index = nodeIndexMap(model), rowOf = new Map<number, number>();
  field.ids.forEach((id, r) => rowOf.set(id, r));
  const usable = model.blocks.filter((b) => b.kind !== "Conditions" && b.vtkCellType !== undefined && SHAPES[b.vtkCellType] && b.stride >= SHAPES[b.vtkCellType].count);
  const dimension = Math.max(0, ...usable.map((b) => SHAPES[b.vtkCellType!].middle.length));
  const blocks = usable.filter((b) => SHAPES[b.vtkCellType!].middle.length === dimension);
  const read = (b: EntityBlock, c: number): Cell | undefined => {
    const shape = SHAPES[b.vtkCellType!];
    const ids = Array.from(b.connectivity.subarray(c * b.stride, c * b.stride + shape.count)), at = ids.map((id) => index.get(id));
    if (at.some((i) => i === undefined)) return undefined;
    const x = at.map((i) => [model.coords[3 * i!], model.coords[3 * i! + 1], model.coords[3 * i! + 2]]);
    const from = [0, 1, 2].map((k) => Math.min(...x.map((p) => p[k]))), to = [0, 1, 2].map((k) => Math.max(...x.map((p) => p[k])));
    return { shape, x, rows: ids.map((id) => rowOf.get(id) ?? -1), lo: from, hi: to, size: Math.hypot(...to.map((v, k) => v - from[k])) };
  };
  // [block, cell, block, cell, …]: positions are read again when needed, so a large mesh costs two numbers a cell.
  const kept = int32Buffer();
  let sizes = 0;
  const reaches = (cell: Cell | undefined): cell is Cell => !!cell && cell.hi.every((v, k) => v + reach * cell.size >= lo[k] && cell.lo[k] - reach * cell.size <= hi[k]);
  blocks.forEach((b, w) => {
    for (let c = 0; c < b.count; c++) {
      const cell = read(b, c);
      if (reaches(cell)) { kept.push(w); kept.push(c); sizes += cell.size; }
    }
  });
  const list = kept.view(), count = list.length / 2;
  // Cells by the squares of a grid they touch, each widened by its reach.
  const edge = Math.max(1e-300, sizes / Math.max(1, count)), origin = lo.map((v) => v - edge);
  const wide = [0, 1, 2].map((k) => Math.ceil((hi[k] - origin[k]) / edge) + 2);
  const square = (v: number, k: number): number => Math.min(wide[k] - 1, Math.max(0, Math.floor((v - origin[k]) / edge)));
  const grid = new Map<number, number[]>();
  const cell = (n: number): Cell => read(blocks[list[2 * n]], list[2 * n + 1])!;
  const key = (i: number, j: number, l: number): number => i + wide[0] * (j + wide[1] * l);
  for (let n = 0; n < count; n++) {
    const c = cell(n), a = c.lo.map((v, k) => square(v - reach * c.size, k)), b = c.hi.map((v, k) => square(v + reach * c.size, k));
    for (let i = a[0]; i <= b[0]; i++) for (let j = a[1]; j <= b[1]; j++) for (let l = a[2]; l <= b[2]; l++) {
      const at = grid.get(key(i, j, l));
      if (at) at.push(n); else grid.set(key(i, j, l), [n]);
    }
  }
  return { count, cell, near: (p) => grid.get(key(square(p[0], 0), square(p[1], 1), square(p[2], 2))) ?? [] };
}

const placeOf = (cell: Cell, n: number[]): Point => [0, 1, 2].map((k) => n.reduce((s, v, i) => s + v * cell.x[i][k], 0));

/** Coordinates are single precision, so a node on a face can be this share of a cell off it. */
const ON = 1e-5;

/** Solves a small symmetric system; undefined when it is singular. */
function solve(a: number[][], b: number[]): number[] | undefined {
  const n = b.length, m = a.map((r, i) => [...r, b[i]]);
  for (let c = 0; c < n; c++) {
    let best = c;
    for (let r = c; r < n; r++) if (Math.abs(m[r][c]) > Math.abs(m[best][c])) best = r;
    [m[c], m[best]] = [m[best], m[c]];
    if (!(Math.abs(m[c][c]) > 1e-300)) return undefined;
    for (let r = c + 1; r < n; r++) { const f = m[r][c] / m[c][c]; for (let k = c; k <= n; k++) m[r][k] -= f * m[c][k]; }
  }
  const x = new Array<number>(n).fill(0);
  for (let r = n - 1; r >= 0; r--) x[r] = (m[r][n] - x.reduce((s, v, k) => (k > r ? s + m[r][k] * v : s), 0)) / m[r][r];
  return x;
}

/** The element's own coordinates of `p`, or of the nearest point of its surface's extension (Gauss-Newton). */
function locate(cell: Cell, p: Point): Point | undefined {
  let at = cell.shape.middle;
  const step = 1e-6;
  for (let i = 0; i < 25; i++) {
    const here = placeOf(cell, cell.shape.at(at)), gap = p.map((v, k) => v - here[k]);
    const slopes = at.map((_, d) => { const to = placeOf(cell, cell.shape.at(at.map((v, k) => (k === d ? v + step : v)))); return to.map((v, k) => (v - here[k]) / step); });
    const move = solve(slopes.map((a) => slopes.map((b) => a.reduce((s, v, k) => s + v * b[k], 0))), slopes.map((a) => a.reduce((s, v, k) => s + v * gap[k], 0)));
    if (!move || move.some((v) => !Number.isFinite(v))) return undefined;
    at = at.map((v, k) => v + move[k]);
    if (at.some((v) => Math.abs(v) > 20)) return undefined;
    if (Math.max(...move.map(Math.abs)) < 1e-10) break;
  }
  return at;
}

/**
 * The field at `points` (x, y, z after each other). A point outside the mesh is
 * covered when the nearest element is within `reach` times that element's size.
 */
export function sampleByShape(model: MdpaModel, field: FieldData, points: Float64Array, reach = 0.1): ShapeSample {
  const count = points.length / 3, width = field.components;
  const out: ShapeSample = { values: new Float64Array(count * width).fill(NaN), covered: new Uint8Array(count), beside: 0, furthest: 0 };
  const lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity];
  for (let i = 0; i < points.length; i++) { lo[i % 3] = Math.min(lo[i % 3], points[i]); hi[i % 3] = Math.max(hi[i % 3], points[i]); }
  if (count === 0) return out;
  const cells = cellsNear(model, field, lo, hi, reach);
  for (let q = 0; q < count; q++) {
    const p = [points[3 * q], points[3 * q + 1], points[3 * q + 2]];
    let best: { cell: Cell; n: number[]; away: number } | undefined;
    const beside: Cell[] = [];
    /** True once the point is inside a cell. */
    const look = (cell: Cell): boolean => {
      const at = locate(cell, p);
      if (!at) return false;
      const kept = cell.shape.inside(at), near = placeOf(cell, cell.shape.at(kept));
      const away = Math.hypot(...p.map((v, k) => v - near[k]));
      if (away > reach * cell.size || (best && away >= best.away)) return false;
      // A little way out the element's own functions still hold; far out they run away.
      const over = Math.max(...at.map((v, k) => Math.abs(v - kept[k])));
      best = { cell, away, n: cell.shape.at(over <= 0.25 ? at : kept) };
      return away <= ON * cell.size;
    };
    const within = (cell: Cell, slack: number): boolean => p.every((v, k) => v >= cell.lo[k] - slack && v <= cell.hi[k] + slack);
    let inside = false;
    for (const n of cells.near(p)) {
      const cell = cells.cell(n);
      if (cell.rows.includes(-1) || !within(cell, reach * cell.size)) continue;
      if (!within(cell, 1e-6 * cell.size)) beside.push(cell);
      else if ((inside = look(cell))) break;
    }
    if (!inside) beside.some(look);
    const found = best as { cell: Cell; n: number[]; away: number } | undefined;
    if (!found) continue;
    const { cell, n, away } = found;
    out.covered[q] = 1;
    for (let k = 0; k < width; k++) out.values[q * width + k] = n.reduce((s, v, i) => s + v * field.values[cell.rows[i] * width + k], 0);
    if (away > ON * cell.size) { out.beside++; out.furthest = Math.max(out.furthest, away); }
  }
  return out;
}

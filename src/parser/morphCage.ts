/**
 * Free-form (lattice) and radial-basis-function morphing (roadmap item 114),
 * over meshio++'s `deformFfd` / `deformRbf`. Coordinate-only oracles: the kernel
 * is handed bare points (no cells), its result is copied back onto our own
 * model, and every id, block, Property, field, part and constraint is kept.
 *
 * Sending only the points that may move is what scopes FFD to a SubModelPart
 * (the control lattice spans those points' bounding box).
 */
import { invertedCells } from "./cellInversionHost";
import { loadMeshio } from "./meshio";
import type { MeshioMesh } from "./meshioConvert";
import { findSubModelPart, subModelPartNodeIds } from "./subModelPartExtract";
import type { MdpaModel } from "./types";

export interface FfdParams {
  /** Control points per axis (default 2 2 2). */
  grid?: number[];
  /** Bernstein degree per axis (default grid - 1). */
  degrees?: number[];
  /** Rows `[i, j, k, dx, dy, dz]`: the 0-based control point and its displacement. */
  moves: number[][];
  part?: string;
  onInversion?: "warn" | "refuse";
}

export interface RbfParams {
  /** Rows `[x, y, z, dx, dy, dz]`: a free control point and its displacement. */
  controls?: number[][];
  /** Every node of these parts is a control point moved by the row's vector. */
  movedParts?: [string, number, number, number][];
  /** Every node of these parts is held still (wins over a moved part). */
  fixedParts?: string[];
  kernel?: "tps" | "wendland_c2";
  /** Support radius of the `wendland_c2` kernel, in mesh units. */
  radius?: number;
  regularization?: number;
  onInversion?: "warn" | "refuse";
}

export interface MorphOutcome {
  model: MdpaModel;
  noop?: boolean;
  message: string;
}

/** The kernel solves a dense system in the control points. */
export const RBF_MAX_CONTROLS = 4000;

const g = (x: number) => String(+x.toPrecision(4));
const noop = (model: MdpaModel, message: string): MorphOutcome => ({ model, noop: true, message });
const cloud = (points: Float64Array): MeshioMesh => ({ points, dim: 3, cells: [] }) as unknown as MeshioMesh;

/** Copies `moved` (xyz of the node rows in `rows`) onto a clone with fresh bounds. */
function withMoved(model: MdpaModel, rows: ArrayLike<number>, moved: ArrayLike<number>): MdpaModel {
  const coords = Float32Array.from(model.coords);
  for (let r = 0; r < rows.length; r++) for (let k = 0; k < 3; k++) coords[rows[r] * 3 + k] = moved[r * 3 + k];
  const min = [Infinity, Infinity, Infinity];
  const max = [-Infinity, -Infinity, -Infinity];
  for (let i = 0; i < coords.length; i++) {
    const k = i % 3;
    if (coords[i] < min[k]) min[k] = coords[i];
    if (coords[i] > max[k]) max[k] = coords[i];
  }
  const bounds = { min: min as [number, number, number], max: max as [number, number, number] };
  return { ...model, coords, bounds, is3D: model.is3D || max[2] - min[2] > 0 };
}

function finish(model: MdpaModel, next: MdpaModel, onInversion: "warn" | "refuse" | undefined, message: string): MorphOutcome {
  const bad = invertedCells(model, next);
  const count = bad.volume + bad.surface;
  if (count === 0) return { model: next, message: `${message} No cell inverted.` };
  const ids = bad.cells.slice(0, 5).map((c) => `${c.kind.slice(0, -1)} ${c.id}`).join(", ");
  const what = `${bad.volume} volume cell(s) inverted and ${bad.surface} surface cell(s) folded (${ids})`;
  if (onInversion === "refuse") return noop(model, `Refused: ${what}. Reduce the displacement, or set on inversion to warn.`);
  return { model: next, message: `${message} Warning: ${what}.` };
}

const coordsOf = (model: MdpaModel, rows: number[]): Float64Array => {
  const out = new Float64Array(rows.length * 3);
  rows.forEach((n, r) => {
    for (let k = 0; k < 3; k++) out[r * 3 + k] = model.coords[n * 3 + k];
  });
  return out;
};

export async function deformFfdModel(model: MdpaModel, params: FfdParams): Promise<MorphOutcome> {
  const grid = params.grid ?? [2, 2, 2];
  if (!grid.every((n) => Number.isInteger(n) && n >= 2 && n <= 32)) return noop(model, "The lattice needs 2 to 32 control points along each axis.");
  if (params.degrees && !params.degrees.every((d, a) => Number.isInteger(d) && d >= 1 && d < grid[a])) {
    return noop(model, "Each degree must be at least 1 and below the number of control points on its axis.");
  }
  const displacements = new Array<number>(3 * grid[0] * grid[1] * grid[2]).fill(0);
  for (const [i, j, k, dx, dy, dz] of params.moves) {
    if (![i, j, k].every((v, a) => Number.isInteger(v) && v >= 0 && v < grid[a])) {
      return noop(model, `Control point (${i}, ${j}, ${k}) is outside the ${grid.join(" x ")} lattice (indices start at 0).`);
    }
    const at = 3 * (i + grid[0] * (j + grid[1] * k));
    displacements[at] += dx;
    displacements[at + 1] += dy;
    displacements[at + 2] += dz;
  }
  let rows = Array.from({ length: model.nodeCount }, (_, i) => i);
  if (params.part) {
    const ids = findSubModelPart(model, params.part) ? subModelPartNodeIds(model, params.part) : undefined;
    if (!ids || ids.size === 0) return noop(model, `SubModelPart "${params.part}" was not found or has no nodes.`);
    rows = rows.filter((i) => ids.has(model.nodeIds[i]));
  }
  const m = await loadMeshio();
  const options: Record<string, unknown> = { gridDims: grid, displacements };
  if (params.degrees) options.degrees = params.degrees;
  const r = m.deformFfd(cloud(coordsOf(model, rows)), options as { displacements: number[] });
  if (!(r.maxDisplacement > 0)) return noop(model, "No node moved; give at least one control point a non-zero displacement.");
  const next = withMoved(model, rows, r.mesh.points);
  return finish(model, next, params.onInversion, `Lattice ${grid.join(" x ")} moved ${rows.length} node(s)${params.part ? ` of "${params.part}"` : ""}, at most ${g(r.maxDisplacement)}.`);
}

export async function deformRbfModel(model: MdpaModel, params: RbfParams): Promise<MorphOutcome> {
  const kernel = params.kernel ?? "tps";
  if (kernel === "wendland_c2" && !(params.radius! > 0)) return noop(model, "The wendland_c2 kernel needs a positive support radius.");
  const index = new Map<number, number>(Array.from(model.nodeIds, (id, i) => [id, i]));
  const partRows = (path: string): number[] | undefined => {
    const ids = findSubModelPart(model, path) ? subModelPartNodeIds(model, path) : undefined;
    return ids && ids.size ? [...ids].map((id) => index.get(id)).filter((i): i is number => i !== undefined) : undefined;
  };

  // Keyed by position: two controls at one point make the system singular.
  const controls = new Map<string, { at: number[]; move: number[]; fixed: boolean }>();
  let conflicts = 0;
  const add = (at: number[], move: number[], fixed: boolean): void => {
    const key = at.join(",");
    const old = controls.get(key);
    if (old) {
      if (old.move.some((v, k) => v !== move[k])) conflicts++;
      if (old.fixed || !fixed) return;
    }
    controls.set(key, { at, move, fixed });
  };
  for (const [x, y, z, dx, dy, dz] of params.controls ?? []) add([x, y, z], [dx, dy, dz], false);
  for (const [path, dx, dy, dz] of params.movedParts ?? []) {
    const rows = partRows(path);
    if (!rows) return noop(model, `SubModelPart "${path}" (moved) was not found or has no nodes.`);
    for (const n of rows) add([model.coords[n * 3], model.coords[n * 3 + 1], model.coords[n * 3 + 2]], [dx, dy, dz], false);
  }
  const held: number[] = [];
  for (const path of params.fixedParts ?? []) {
    const rows = partRows(path);
    if (!rows) return noop(model, `SubModelPart "${path}" (fixed) was not found or has no nodes.`);
    for (const n of rows) {
      held.push(n);
      add([model.coords[n * 3], model.coords[n * 3 + 1], model.coords[n * 3 + 2]], [0, 0, 0], true);
    }
  }
  const list = [...controls.values()];
  if (!list.some((c) => c.move.some((v) => v !== 0))) return noop(model, "Nothing moves: give a control point or a moved SubModelPart a non-zero displacement.");
  if (list.length > RBF_MAX_CONTROLS) {
    return noop(model, `${list.length} control points exceed the limit of ${RBF_MAX_CONTROLS} (the system is dense). Use smaller fixed or moved parts.`);
  }

  const m = await loadMeshio();
  const rows = Array.from({ length: model.nodeCount }, (_, i) => i);
  const options: Record<string, unknown> = { kernel, controlPoints: list.flatMap((c) => c.at), displacements: list.flatMap((c) => c.move) };
  if (params.radius !== undefined) options.radius = params.radius;
  if (params.regularization !== undefined) options.regularization = params.regularization;
  const points = coordsOf(model, rows);
  let r;
  let linearTerm = true;
  try {
    r = m.deformRbf(cloud(points), options as { controlPoints: number[]; displacements: number[] });
  } catch (err) {
    // Coplanar controls (every 2D mesh) cannot carry the linear polynomial term.
    if (!/singular/i.test(String((err as Error).message))) throw err;
    linearTerm = false;
    try {
      r = m.deformRbf(cloud(points), { ...options, polynomial: false } as unknown as { controlPoints: number[]; displacements: number[] });
    } catch {
      return noop(model, "The control points give a singular system; spread them out or set a regularization.");
    }
  }
  const next = withMoved(model, rows, r.mesh.points);
  // Pinned nodes are restored bit for bit: the solve only reproduces them to round-off.
  if (held.length) for (const n of held) for (let k = 0; k < 3; k++) next.coords[n * 3 + k] = model.coords[n * 3 + k];
  const notes =
    `${linearTerm ? "" : " The linear term was dropped because the control points are coplanar or too few."}` +
    `${conflicts ? ` ${conflicts} coincident control point(s) had two displacements; fixed parts win, else the first.` : ""}`;
  return finish(model, next, params.onInversion, `RBF (${kernel}) morph from ${list.length} control point(s), largest displacement ${g(r.maxDisplacement)}.${notes}`);
}

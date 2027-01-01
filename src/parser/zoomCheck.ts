/**
 * What a closer look at a region (cutOut.ts) has shown: the highest stress in it
 * and in the run of the whole part it came from, and whether the region was large
 * enough. Both runs should give the same stress on the cut faces. Where they do
 * not, the cut is too near the peak, or the first run was too coarse there.
 *
 * A peak in a sharp inner corner is named as such, because no mesh settles it.
 *
 * Pure module: no vscode / DOM / fs.
 */
import { withResults } from "./crackIntensity";
import { cross, dot, skinOf, sub, unit } from "./roundFace";
import { sampleAsSolved } from "./shapeSampleHost";
import { nodalValues } from "./surfaceAnalysis";
import type { FieldData, MdpaModel, SubModelPart } from "./types";

type Triple = [number, number, number];

/** More than this share of the highest stress on the cut apart, and the region is too small. */
export const CUT_LIMIT = 0.05;
/** A surface that turns inwards by more than this within one edge is a sharp corner. */
const SHARP_TURN = (30 * Math.PI) / 180;

export interface ZoomCheckParams {
  /** The SubModelPart of the cut (default Cut). */
  part?: string;
  /** A nodal stress, the same in both results (default RECOVERED_STRESS, else VON_MISES_STRESS). */
  variable?: string;
}

export interface ZoomPeak {
  value: number;
  node: number;
  at: Triple;
}

export interface ZoomCheck {
  variable: string;
  highest: ZoomPeak;
  /** The highest value of the whole part's run inside the region. */
  before: ZoomPeak;
  /** On the cut faces: how far the two runs are apart (root mean square, and at worst) and the highest value of the first. */
  onCut: { nodes: number; apart: number; worst: number; highest: number; share: number };
  tooSmall: boolean;
  /** The highest value lies on the cut or in an element at it, where the region says nothing new. */
  peakAtCut: boolean;
  /** Degrees by which the surface turns inwards at the peak, when that is sharp. */
  innerCorner?: number;
  /** SubModelParts the peak lies in. */
  parts: string[];
  /** Nodes of the region outside the first mesh, left out of the comparison. */
  outside: number;
}

function find(parts: SubModelPart[], path: string): SubModelPart | undefined {
  for (const p of parts) {
    const hit = p.path === path ? p : find(p.children, path);
    if (hit) return hit;
  }
  return undefined;
}

function partsWith(parts: SubModelPart[], node: number): string[] {
  return parts.flatMap((p) => [...(p.nodeIds.includes(node) ? [p.path] : []), ...partsWith(p.children, node)]);
}

/** How far the surface turns inwards along an edge through this point, in radians. */
export function inwardTurn(model: MdpaModel, at: Triple): number {
  const skin = skinOf(model);
  let turn = 0;
  const through = (a: Triple, b: Triple): boolean => {
    const d = sub(b, a), length = Math.hypot(...d), t = Math.min(1, Math.max(0, dot(sub(at, a), d) / (length * length || 1)));
    return Math.hypot(...sub(at, [a[0] + t * d[0], a[1] + t * d[1], a[2] + t * d[2]])) < 0.1 * length;
  };
  const middle = (f: number[]): Triple => f.reduce<Triple>((s, n) => { const p = skin.point(n); return [s[0] + p[0] / f.length, s[1] + p[1] / f.length, s[2] + p[2] / f.length]; }, [0, 0, 0]);
  if (!model.is3D) {
    // A flat mesh turns at the nodes of its outline.
    const sides = new Map<string, { a: number; b: number; out: Triple } | null>();
    skin.faces.forEach((face, f) => face.forEach((a, k) => {
      const b = face[(k + 1) % face.length], key = a < b ? `${a}_${b}` : `${b}_${a}`;
      sides.set(key, sides.has(key) ? null : { a, b, out: unit(cross(sub(skin.point(b), skin.point(a)), skin.normals[f])) });
    }));
    const outline = [...sides.values()].filter((s) => s !== null);
    for (const s of outline) for (const r of outline) {
      if (s === r || s.b !== r.a || Math.hypot(...sub(at, skin.point(s.b))) > 0.1 * Math.hypot(...sub(skin.point(s.a), skin.point(s.b)))) continue;
      if (dot(sub(skin.point(r.b), skin.point(s.b)), s.out) > 0) turn = Math.max(turn, Math.acos(Math.min(1, dot(s.out, r.out))));
    }
    return turn;
  }
  skin.faces.forEach((face, f) => {
    for (const g of skin.neighbours[f]) {
      if (g < f) continue;
      const shared = face.filter((n) => skin.faces[g].includes(n));
      if (shared.length !== 2 || !through(skin.point(shared[0]), skin.point(shared[1]))) continue;
      if (dot(sub(middle(skin.faces[g]), middle(face)), skin.normals[f]) > 0) turn = Math.max(turn, Math.acos(Math.min(1, dot(skin.normals[f], skin.normals[g]))));
    }
  });
  return turn;
}

/** `mesh` is the mesh the region was solved on, `results` its results and `first` the results of the whole part. */
export async function zoomCheck(mesh: MdpaModel, results: MdpaModel, first: MdpaModel, params: ZoomCheckParams = {}): Promise<ZoomCheck> {
  const part = params.part ?? "Cut", cut = find(mesh.subModelParts, part);
  if (!cut || cut.nodeIds.length === 0) throw new Error(`The mesh has no SubModelPart "${part}" with nodes. Name the one that holds the cut faces.`);
  const nodal = (m: MdpaModel, name: string): FieldData | undefined => m.fields.find((f) => f.kind === "Nodal" && f.variable === name);
  const variable = params.variable ?? ["RECOVERED_STRESS", "VON_MISES_STRESS"].find((name) => nodal(results, name) && nodal(first, name));
  if (!variable) throw new Error("The two results have no nodal stress in common (RECOVERED_STRESS or VON_MISES_STRESS).");
  const field = nodal(first, variable);
  if (!field || !nodal(results, variable)) throw new Error(`${variable} is missing in ${field ? "the results of the region" : "the results of the whole part"}.`);
  const solved = withResults(mesh, results);
  const now = nodalValues(solved, variable);
  const sampled = await sampleAsSolved(first, field, Float64Array.from(mesh.coords));
  const ids: number[] = [], values: number[] = [], width = field.components;
  for (let i = 0; i < mesh.nodeCount; i++) if (sampled.covered[i]) { ids.push(mesh.nodeIds[i]); for (let k = 0; k < width; k++) values.push(sampled.values[i * width + k]); }
  const then = nodalValues({ ...mesh, fields: [{ ...field, ids: Int32Array.from(ids), values: Float64Array.from(values) }] }, variable);
  const row = new Map(Array.from(mesh.nodeIds, (id, i) => [id, i] as const));
  const top = (of: Map<number, number>): ZoomPeak => {
    let node = -1, value = -Infinity;
    for (const [id, v] of of) if (v > value) { node = id; value = v; }
    if (node < 0) throw new Error(`${variable} has no value in the region.`);
    const i = row.get(node)!;
    return { value, node, at: [mesh.coords[3 * i], mesh.coords[3 * i + 1], mesh.coords[3 * i + 2]] };
  };
  const highest = top(now), before = top(then), cutNodes = new Set(cut.nodeIds);
  let sum = 0, worst = 0, most = 0, nodes = 0;
  for (const id of cutNodes) {
    const a = now.get(id), b = then.get(id);
    if (a === undefined || b === undefined) continue;
    nodes++; sum += (a - b) ** 2; worst = Math.max(worst, Math.abs(a - b)); most = Math.max(most, Math.abs(b));
  }
  if (nodes === 0) throw new Error(`No node of ${part} lies in the mesh of the whole part. Choose the result the region was driven with.`);
  const apart = Math.sqrt(sum / nodes), share = most > 0 ? apart / most : 0;
  let peakAtCut = cutNodes.has(highest.node);
  for (const block of mesh.blocks) for (let c = 0; !peakAtCut && c < block.count; c++) {
    const cell = block.connectivity.subarray(c * block.stride, (c + 1) * block.stride);
    peakAtCut = cell.includes(highest.node) && cell.some((n) => cutNodes.has(n));
  }
  const turn = peakAtCut ? 0 : inwardTurn(mesh, highest.at);
  return {
    variable, highest, before, onCut: { nodes, apart, worst, highest: most, share }, tooSmall: share > CUT_LIMIT, peakAtCut,
    ...(turn > SHARP_TURN ? { innerCorner: Math.round((turn * 180) / Math.PI) } : {}),
    parts: partsWith(mesh.subModelParts, highest.node), outside: mesh.nodeCount - ids.length,
  };
}

export function describeZoomCheck(r: ZoomCheck): string {
  const n = (v: number): string => String(Number(v.toPrecision(4)));
  const change = r.before.value ? (100 * (r.highest.value - r.before.value)) / Math.abs(r.before.value) : 0;
  return [
    `Highest ${r.variable}${r.variable === "RECOVERED_STRESS" ? " (von Mises)" : ""} ${n(r.highest.value)} at (${r.highest.at.map(n).join(", ")}); the run of the whole part had ${n(r.before.value)} in this region (${change >= 0 ? "+" : ""}${change.toFixed(1)}%).`,
    `On the cut faces the two runs are ${(100 * r.onCut.share).toFixed(1)}% apart.`,
    r.tooSmall ? "That is more than 5%: take a larger region, or refine the first run." : "",
    r.peakAtCut ? "The highest value lies at the cut, so this region does not hold the peak." : "",
    r.innerCorner !== undefined ? `The peak lies in a sharp inner corner (${r.innerCorner} degrees). The stress there has no limit and keeps rising with a finer mesh: give the corner its real radius.` : "",
    r.outside > 0 ? `${r.outside} node(s) lie outside the first mesh and were left out.` : "",
  ].filter(Boolean).join(" ");
}

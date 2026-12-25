// A load direction read from the mesh: the outward normal of a flat face, or the
// line of a straight edge. A curved part is refused with its spread, never
// averaged into one direction.

import { cellCategory, cornerCount, volumeFaces } from "./writers/writerCommon";
import type { EntityBlock, MdpaModel, SubModelPart } from "./types";

export type DirectionKind = "normal" | "edge";
export type PartDirection = { direction: [number, number, number] } | { reason: string };

/** Largest angle the faces or nodes of one "flat" or "straight" part may differ by. */
const TOLERANCE_DEG = 1;

type Vec = [number, number, number];
const sub = (a: Vec, b: Vec): Vec => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const dot = (a: Vec, b: Vec): number => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a: Vec, b: Vec): Vec => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const length = (a: Vec): number => Math.hypot(a[0], a[1], a[2]);
const unit = (a: Vec): Vec => {
  const n = length(a);
  // Coordinates are single precision: six decimals are all they can carry.
  return [a[0] / n, a[1] / n, a[2] / n].map((v) => Math.round(v * 1e6) / 1e6 + 0) as Vec;
};

function findPart(parts: SubModelPart[], path: string): SubModelPart | undefined {
  for (const part of parts) {
    if (part.path === path) return part;
    const child = findPart(part.children, path);
    if (child) return child;
  }
  return undefined;
}

export function partDirection(model: MdpaModel, path: string, kind: DirectionKind): PartDirection {
  const part = findPart(model.subModelParts, path);
  if (!part) return { reason: `"${path}" is not in this mesh.` };
  const index = new Map<number, number>();
  for (let i = 0; i < model.nodeIds.length; i++) index.set(model.nodeIds[i], i);
  const at = (id: number): Vec => {
    const i = index.get(id)! * 3;
    return [model.coords[i], model.coords[i + 1], model.coords[i + 2]];
  };
  const nodes = [...part.nodeIds].filter((id) => index.has(id));
  return kind === "edge" ? edgeOf(path, nodes.map(at)) : normalOf(model, part, nodes, at);
}

function edgeOf(path: string, points: Vec[]): PartDirection {
  if (points.length < 2) return { reason: `"${path}" has no edge: it needs at least two nodes.` };
  const far = (from: Vec) => points.reduce((best, p) => (length(sub(p, from)) > length(sub(best, from)) ? p : best), from);
  const a = far(points[0]), b = far(a);
  const line = sub(b, a);
  if (!(length(line) > 0)) return { reason: `"${path}" has no edge: its nodes coincide.` };
  const along = unit(line);
  const off = Math.max(...points.map((p) => length(cross(sub(p, a), along))));
  const spread = (Math.atan2(off, length(line) / 2) * 180) / Math.PI;
  if (spread > TOLERANCE_DEG) return { reason: `"${path}" is not a straight edge: its nodes spread over ${spread.toFixed(1)}°.` };
  // Either end could be first; point along the positive largest component.
  const major = along.reduce((m, v) => (Math.abs(v) > Math.abs(m) ? v : m), 0);
  return { direction: major < 0 ? (along.map((v) => -v + 0) as Vec) : along };
}

function normalOf(model: MdpaModel, part: SubModelPart, nodes: number[], at: (id: number) => Vec): PartDirection {
  const inside = new Set(nodes);
  const corners = (b: EntityBlock, c: number) => Array.from(b.connectivity.subarray(c * b.stride, c * b.stride + cornerCount(b.vtkCellType)));
  const faces: number[][] = [];
  const solids = model.blocks.filter((b) => b.kind === "Elements" && volumeFaces(b.vtkCellType));
  if (solids.length > 0) {
    // The part's faces on the skin of the solid, which its cells wind outward
    // whatever the part's own conditions say. A face two cells share is inside.
    const seen = new Map<string, number[] | null>();
    for (const b of solids) {
      for (let c = 0; c < b.count; c++) {
        const cell = corners(b, c);
        for (const local of volumeFaces(b.vtkCellType)!) {
          const face = local.map((k) => cell[k]);
          if (!face.every((id) => inside.has(id))) continue;
          const key = [...face].sort((x, y) => x - y).join(",");
          seen.set(key, seen.has(key) ? null : face);
        }
      }
    }
    for (const face of seen.values()) if (face) faces.push(face);
  } else {
    const own = new Set(part.conditionIds), cells = new Set(part.elementIds);
    for (const b of model.blocks) {
      if (cellCategory(b.vtkCellType) !== "surface") continue;
      for (let c = 0; c < b.count; c++) if ((b.kind === "Conditions" ? own : cells).has(b.entityIds[c])) faces.push(corners(b, c));
    }
  }
  const normals: Vec[] = faces.map((face) => {
    const p = face.map(at);
    return face.length === 3 ? cross(sub(p[1], p[0]), sub(p[2], p[0])) : cross(sub(p[2], p[0]), sub(p[3], p[1]));
  }).filter((n) => length(n) > 0);
  if (normals.length === 0) return { reason: `"${part.path}" has no surface face to take a normal from.` };
  const sum = normals.reduce((s, n) => [s[0] + n[0], s[1] + n[1], s[2] + n[2]] as Vec, [0, 0, 0] as Vec);
  const widest = length(sum) > 0
    ? Math.max(...normals.map((n) => (Math.acos(Math.max(-1, Math.min(1, dot(n, sum) / length(n) / length(sum)))) * 180) / Math.PI))
    : 180;
  if (widest > TOLERANCE_DEG) return { reason: `"${part.path}" is not flat: its face normals spread over ${widest.toFixed(1)}°.` };
  return { direction: unit(sum) };
}

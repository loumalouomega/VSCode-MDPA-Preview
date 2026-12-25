/**
 * What a topology result looks like when the density is cut at several values:
 * the volume kept, the number of loose pieces, and how much of each support and
 * loaded face of the case is left. Each cut is the MMG level set the CAD export
 * uses when the contour does not close. Strength is not checked here.
 *
 * Pure `node:` core (no vscode / DOM).
 */

import * as fs from "node:fs";
import * as path from "node:path";

import { averageField } from "../../parser/fieldCalcHost";
import { parseMeshFile } from "../../parser/meshFileParser";
import { applyOp, applyOpAsync } from "../../parser/operations";
import { deleteEntities } from "../../parser/selectCellsHost";
import { extractSkinModel } from "../../parser/extractSkin";
import { writeMeshFile } from "../../parser/writers/meshWriter";
import { saveViewLayers } from "../../viewLayersIO";
import type { MdpaModel } from "../../parser/types";
import { fullDensityOf, parseFrameModel, resolveOptimizedFrame } from "./cadExport";

export const DEFAULT_COMPARE_THRESHOLDS = [0.3, 0.5, 0.7];

/** Below this share of a support or loaded face the cut is reported as removing part of it. */
const KEPT_ENOUGH = 0.995;

export interface KeptRegion {
  name: string;
  /** Share of the region left: of its face area, or of its nodes when it has no faces. */
  fraction: number;
}

export interface ThresholdRow {
  /** Fraction of full material. */
  threshold: number;
  /** The field value that fraction stands for; what the CAD export takes as `threshold`. */
  value: number;
  volume: number;
  /** Of the whole design domain. */
  volumeFraction: number;
  pieces: number;
  regions: KeptRegion[];
  /** Plain-words problems; empty when the cut keeps one piece and every region. */
  problems: string[];
}

export interface ThresholdComparison {
  frame: string;
  densityField: string;
  domainVolume: number;
  /** The field value of full material. */
  fullDensity: number;
  rows: ThresholdRow[];
  notes: string[];
}

type Point = [number, number, number];

function indexOfNodes(model: MdpaModel): Map<number, number> {
  const at = new Map<number, number>();
  for (let i = 0; i < model.nodeCount; i++) at.set(model.nodeIds[i], i);
  return at;
}

const point = (m: MdpaModel, i: number): Point => [m.coords[3 * i], m.coords[3 * i + 1], m.coords[3 * i + 2]];

const sub = (a: Point, b: Point): Point => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const cross = (a: Point, b: Point): Point => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const dot = (a: Point, b: Point): number => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];

/** The frame's Elemental density, moved onto the case mesh by element position. */
function densityOnCaseMesh(mesh: MdpaModel, frame: MdpaModel, variable: string): MdpaModel {
  const field = frame.fields.find((f) => f.components === 1 && f.variable === variable);
  if (!field) {
    const have = frame.fields.filter((f) => f.components === 1).map((f) => f.variable);
    throw new Error(`No scalar field named "${variable}" on the design frame — scalar fields: ${have.join(", ") || "none"}.`);
  }
  if (field.kind === "Nodal") throw new Error(`"${variable}" is a nodal field; the comparison reads the element densities of a topology run.`);
  let diagonal = 0;
  for (let a = 0; a < 3; a++) {
    let lo = Infinity;
    let hi = -Infinity;
    for (let i = a; i < mesh.coords.length; i += 3) {
      lo = Math.min(lo, mesh.coords[i]);
      hi = Math.max(hi, mesh.coords[i]);
    }
    diagonal = Math.max(diagonal, hi - lo);
  }
  // Frames store coordinates in single precision: match element centres within a fine grid cell.
  const cell = diagonal * 1e-5 || 1;
  const centres = (m: MdpaModel, at: Map<number, number>, visit: (id: number, p: Point) => void) => {
    for (const b of m.blocks.filter((b) => b.kind === "Elements")) {
      for (let c = 0; c < b.count; c++) {
        const p: Point = [0, 0, 0];
        for (let k = 0; k < b.stride; k++) {
          const q = point(m, at.get(b.connectivity[c * b.stride + k])!);
          for (let a = 0; a < 3; a++) p[a] += q[a] / b.stride;
        }
        visit(b.entityIds[c], p);
      }
    }
  };
  const values = new Map<number, number>();
  for (let i = 0; i < field.ids.length; i++) values.set(field.ids[i], field.values[i]);
  const grid = new Map<string, number>();
  const key = (p: number[]) => p.join(",");
  centres(frame, indexOfNodes(frame), (id, p) => {
    const value = values.get(id);
    if (value !== undefined) grid.set(key(p.map((v) => Math.round(v / cell))), value);
  });
  const ids: number[] = [];
  const out: number[] = [];
  let missed = 0;
  centres(mesh, indexOfNodes(mesh), (id, p) => {
    const base = p.map((v) => Math.round(v / cell));
    let value = grid.get(key(base));
    for (let n = 0; n < 27 && value === undefined; n++) {
      value = grid.get(key([base[0] + (n % 3) - 1, base[1] + (Math.floor(n / 3) % 3) - 1, base[2] + Math.floor(n / 9) - 1]));
    }
    if (value === undefined) missed++;
    else {
      ids.push(id);
      out.push(value);
    }
  });
  if (missed > 0 || ids.length === 0) {
    throw new Error(`The design frame does not match the case mesh (${missed} of ${missed + ids.length} elements have no density). Run the case again after changing the mesh.`);
  }
  return {
    ...mesh,
    fields: [{ kind: "Elemental", variable, components: 1, ids: Int32Array.from(ids), values: Float64Array.from(out) }],
  };
}

/** The sub-model-parts the case constrains or loads (every assignment but the material region). */
export function supportAndLoadParts(meshPath: string): string[] {
  const sidecar = meshPath.replace(/\.[^.\\/]+$/, "") + ".kratoscase.json";
  let doc: { assignments?: { conditionId?: string; smpPath?: string }[] };
  try {
    doc = JSON.parse(fs.readFileSync(sidecar, "utf8"));
  } catch {
    return [];
  }
  return [...new Set((doc.assignments ?? []).filter((a) => a.conditionId !== "parts" && a.smpPath).map((a) => a.smpPath!))];
}

/** The sub-model-parts the case gives a material to. */
function materialParts(meshPath: string): string[] {
  const sidecar = meshPath.replace(/\.[^.\\/]+$/, "") + ".kratoscase.json";
  const doc: { assignments?: { conditionId?: string; smpPath?: string }[] } = JSON.parse(fs.readFileSync(sidecar, "utf8"));
  return [...new Set((doc.assignments ?? []).filter((a) => a.conditionId === "parts" && a.smpPath).map((a) => a.smpPath!))];
}

/** The case mesh of a case folder: the one `.mdpa` that has a `.kratoscase.json` beside it. */
export function caseMeshOf(caseDir: string): string | undefined {
  return fs
    .readdirSync(caseDir)
    .filter((n) => n.endsWith(".kratoscase.json"))
    .map((n) => path.join(caseDir, `${n.slice(0, -".kratoscase.json".length)}.mdpa`))
    .find((p) => fs.existsSync(p));
}

const tetVolume = (m: MdpaModel, n: number[]): number => {
  const [a, b, c, d] = n.map((i) => point(m, i));
  return Math.abs(dot(sub(b, a), cross(sub(c, a), sub(d, a)))) / 6;
};

const faceArea = (m: MdpaModel, n: number[]): number => {
  let total = 0;
  for (let k = 1; k + 1 < n.length; k++) {
    const c = cross(sub(point(m, n[k]), point(m, n[0])), sub(point(m, n[k + 1]), point(m, n[0])));
    total += Math.sqrt(dot(c, c)) / 2;
  }
  return total;
};

const faceKey = (n: number[]): string => [...n].sort((a, b) => a - b).join(",");

/** The tetrahedra of `model` as node indices, with their volumes summed and their face-connected pieces counted. */
function tetrahedra(model: MdpaModel, only?: ReadonlySet<number>): { volume: number; pieces: number; faces: Set<string>; nodes: Set<number> } {
  const at = indexOfNodes(model);
  const parent: number[] = [];
  const find = (x: number): number => {
    while (parent[x] !== x) x = parent[x] = parent[parent[x]];
    return x;
  };
  const owner = new Map<string, number>();
  const nodes = new Set<number>();
  let volume = 0;
  for (const b of model.blocks) {
    if (b.vtkCellType !== 10) continue;
    for (let c = 0; c < b.count; c++) {
      if (only && (b.kind !== "Elements" || !only.has(b.entityIds[c]))) continue;
      const n = [0, 1, 2, 3].map((k) => at.get(b.connectivity[c * b.stride + k])!);
      volume += tetVolume(model, n);
      const tet = parent.length;
      parent.push(tet);
      for (const i of n) nodes.add(model.nodeIds[i]);
      for (const skip of [0, 1, 2, 3]) {
        const key = faceKey(n.filter((_, k) => k !== skip).map((i) => model.nodeIds[i]));
        const other = owner.get(key);
        if (other === undefined) owner.set(key, tet);
        else parent[find(tet)] = find(other);
      }
    }
  }
  return { volume, pieces: new Set(parent.map((_, i) => find(i))).size, faces: new Set(owner.keys()), nodes };
}

/** Area of a part's faces that bound a tetrahedron in `faces`, and its total face count. */
function partArea(model: MdpaModel, name: string, faces?: Set<string>): { area: number; count: number } {
  const part = model.subModelParts.find((p) => p.name === name);
  const wanted = new Set(part?.conditionIds ?? []);
  const at = indexOfNodes(model);
  let area = 0;
  let count = 0;
  for (const b of model.blocks) {
    if (b.kind !== "Conditions" || (b.stride !== 3 && b.stride !== 4)) continue;
    for (let c = 0; c < b.count; c++) {
      if (!wanted.has(b.entityIds[c])) continue;
      const ids = Array.from({ length: b.stride }, (_, k) => b.connectivity[c * b.stride + k]);
      count++;
      if (!faces || faces.has(faceKey(ids))) area += faceArea(model, ids.map((i) => at.get(i)!));
    }
  }
  return { area, count };
}

interface CutCase {
  frame: string;
  meshPath: string;
  /** The case mesh in tetrahedra, with the frame's density on its nodes. */
  nodal: MdpaModel;
  domainVolume: number;
  fullDensity: number;
  /** Supports and loaded regions of the case. */
  parts: string[];
}

export interface CutSource {
  densityField: string;
  meshPath?: string;
  excludeNewest?: boolean;
}

async function loadCutCase(caseDir: string, opts: CutSource): Promise<CutCase> {
  const meshPath = opts.meshPath ?? caseMeshOf(caseDir);
  if (!meshPath) throw new Error("No case mesh with a .kratoscase.json beside it in the case folder.");
  const frame = resolveOptimizedFrame(caseDir, { excludeNewest: opts.excludeNewest });
  const mesh = densityOnCaseMesh(await parseMeshFile(meshPath), await parseFrameModel(frame.framePath, opts.densityField), opts.densityField);
  // Average, then split: the order the CAD export uses.
  const nodal = applyOp(averageField(mesh, { variable: opts.densityField, direction: "elementalToNodal" }).model, { op: "simplexify" }).model;
  const domain = tetrahedra(nodal);
  if (domain.nodes.size === 0) throw new Error("The case mesh has no solid elements to cut.");
  return {
    frame: frame.fileName,
    meshPath,
    nodal,
    domainVolume: domain.volume,
    fullDensity: fullDensityOf(caseDir, opts.densityField, mesh.fields[0].values),
    parts: supportAndLoadParts(meshPath).filter((name) => nodal.subModelParts.some((p) => p.name === name)),
  };
}

/** One cut: its row, the split mesh and the elements of it that stay (`null` keeps every element). */
async function cutCase(source: CutCase, densityField: string, threshold: number) {
  const { nodal, parts } = source;
  const field = nodal.fields.find((f) => f.kind === "Nodal" && f.variable === densityField)!;
  const value = threshold * source.fullDensity;
  const all = field.values.every((v) => v >= value);
  const none = field.values.every((v) => v < value);
  let kept = nodal;
  let dense: Set<number> | null = all ? null : new Set();
  if (!all && !none) {
    const split = await applyOpAsync(nodal, { op: "levelset", variable: densityField, isovalue: value });
    if (split.noop) throw new Error(`The cut at ${threshold} failed: ${split.message ?? "no dense region"}`);
    kept = split.model;
    dense = new Set(kept.subModelParts.find((p) => p.name === "MMG_Domain_Inside")?.elementIds ?? []);
  }
  const inside = tetrahedra(kept, dense ?? undefined);
  const regions = parts.map((name): KeptRegion => {
    const before = partArea(nodal, name);
    if (before.count > 0 && before.area > 0) {
      return { name, fraction: Math.min(1, partArea(kept, name, inside.faces).area / before.area) };
    }
    const ids = nodal.subModelParts.find((p) => p.name === name)!.nodeIds;
    const after = kept.subModelParts.find((p) => p.name === name)?.nodeIds ?? [];
    return { name, fraction: ids.length ? Math.min(1, after.filter((id) => inside.nodes.has(id)).length / ids.length) : 0 };
  });
  const problems = [
    ...(inside.volume === 0 ? ["nothing is left"] : []),
    ...(inside.pieces > 1 ? [`${inside.pieces} separate pieces`] : []),
    ...regions.filter((r) => r.fraction < KEPT_ENOUGH).map((r) => `cuts through ${r.name}`),
  ];
  const row: ThresholdRow = { threshold, value, volume: inside.volume, volumeFraction: inside.volume / source.domainVolume, pieces: inside.pieces, regions, problems };
  return { row, kept, dense, inside };
}

export async function compareThresholds(
  caseDir: string,
  opts: CutSource & { thresholds?: number[] }
): Promise<ThresholdComparison> {
  const thresholds = opts.thresholds?.length ? [...opts.thresholds].sort((a, b) => a - b) : DEFAULT_COMPARE_THRESHOLDS;
  if (thresholds.length > 6 || thresholds.some((t) => !(t > 0 && t < 1))) {
    throw new Error("Give one to six thresholds between 0 and 1.");
  }
  const source = await loadCutCase(caseDir, opts);
  const rows: ThresholdRow[] = [];
  for (const threshold of thresholds) rows.push((await cutCase(source, opts.densityField, threshold)).row);
  return {
    frame: source.frame,
    densityField: opts.densityField,
    domainVolume: source.domainVolume,
    fullDensity: source.fullDensity,
    rows,
    notes: [
      "Strength is not checked: solve the cut shape before using it.",
      ...(source.parts.length ? [] : ["The case names no support or load region, so none is listed."]),
    ],
  };
}

export interface CutShape {
  row: ThresholdRow;
  /** Only the tetrahedra above the cut, the conditions on them and the case's regions. No fields. */
  model: MdpaModel;
}

/**
 * The mesh of one cut, for solving it. A cut that leaves loose pieces or takes
 * part of a support or loaded face is refused: loads are never moved.
 */
export async function cutShape(caseDir: string, opts: CutSource & { threshold: number }): Promise<CutShape> {
  if (!(opts.threshold > 0 && opts.threshold < 1)) throw new Error("Give a threshold between 0 and 1.");
  const source = await loadCutCase(caseDir, opts);
  const materials = materialParts(source.meshPath);
  if (materials.length !== 1) {
    throw new Error("A cut shape can only be solved for a case with one material region: the split does not keep which element belonged to which.");
  }
  const { row, kept, dense, inside } = await cutCase(source, opts.densityField, opts.threshold);
  if (row.problems.length) {
    throw new Error(`The cut at ${opts.threshold} cannot be solved as the same case: ${row.problems.join(", ")}.`);
  }
  const elements: number[] = [];
  const conditions: number[] = [...(kept.subModelParts.find((p) => p.name === "MMG_Interface")?.conditionIds ?? [])];
  const interfaceOnly = new Set(conditions);
  for (const b of kept.blocks) {
    for (let c = 0; c < b.count; c++) {
      const id = b.entityIds[c];
      const ids = Array.from({ length: b.stride }, (_, k) => b.connectivity[c * b.stride + k]);
      if (b.kind === "Elements") {
        if (b.vtkCellType !== 10 || (dense && !dense.has(id))) elements.push(id);
      } else if (b.kind === "Conditions" && !interfaceOnly.has(id)) {
        const stays = b.stride >= 3 ? inside.faces.has(faceKey(ids)) : ids.every((n) => inside.nodes.has(n));
        if (!stays) conditions.push(id);
      }
    }
  }
  const model = deleteEntities({ ...kept, fields: [] }, { Elements: elements, Conditions: conditions }).model;
  // The split's own helper parts go; deleting them with the part operation would take their elements too.
  // The split names its blocks after itself; a solver needs element names.
  const blocks = model.blocks.map((b) => (b.kind === "Elements" ? { ...b, name: "Element3D4N" } : b));
  const elementIds = Int32Array.from(blocks.filter((b) => b.kind === "Elements").flatMap((b) => Array.from(b.entityIds)));
  const subModelParts = model.subModelParts
    .filter((p) => !p.name.startsWith("MMG_"))
    .map((p) => (p.name === materials[0] ? { ...p, elementIds, nodeIds: model.nodeIds } : p));
  return { row, model: { ...model, blocks, subModelParts } };
}

/**
 * Writes the outer surface of two cuts, and a view sidecar beside the first
 * that opens them side by side with one camera. Returns the first file.
 */
export async function writeCutsSideBySide(
  caseDir: string,
  opts: CutSource & { thresholds: readonly [number, number] }
): Promise<{ first: string; second: string }> {
  const source = await loadCutCase(caseDir, opts);
  const folder = path.join(caseDir, "threshold_compare");
  fs.mkdirSync(folder, { recursive: true });
  const files: string[] = [];
  for (const threshold of opts.thresholds) {
    const { kept, dense } = await cutCase(source, opts.densityField, threshold);
    const out: number[] = [];
    for (const b of kept.blocks) {
      for (let c = 0; c < b.count; c++) {
        const id = b.entityIds[c];
        if (b.kind !== "Elements" || b.vtkCellType !== 10 || (dense && !dense.has(id))) out.push(id);
      }
    }
    const elements = new Set(kept.blocks.filter((b) => b.kind === "Elements").flatMap((b) => Array.from(b.entityIds)));
    const solid = deleteEntities(
      { ...kept, fields: [] },
      { Elements: out.filter((id) => elements.has(id)), Conditions: kept.blocks.filter((b) => b.kind === "Conditions").flatMap((b) => Array.from(b.entityIds)) }
    ).model;
    const skin = extractSkinModel(solid).model;
    if (skin.blocks.length === 0) throw new Error(`Nothing is left at ${Math.round(threshold * 100)}%.`);
    const file = path.join(folder, `cut_${Math.round(threshold * 100)}.vtk`);
    fs.writeFileSync(file, writeMeshFile({ ...skin, subModelParts: [] }, ".vtk"));
    files.push(file);
  }
  const [first, second] = files;
  saveViewLayers(first, undefined, undefined, { paneLayout: "1x2", sharedCamera: true, panes: [{}, { comparePeer: path.basename(second) }] });
  return { first, second };
}

/** One line per row, for a picker or a report. */
export function thresholdSummary(row: ThresholdRow): string {
  const kept = row.regions.map((r) => `${r.name} ${Math.round(r.fraction * 100)}%`).join(", ");
  return [
    `${Math.round(row.volumeFraction * 100)}% of the volume`,
    `${row.pieces} piece${row.pieces === 1 ? "" : "s"}`,
    ...(kept ? [kept] : []),
  ].join(" · ");
}

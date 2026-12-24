/**
 * Exporting an optimization run's final geometry as CAD (STEP).
 *
 * The source is the run's own output, not the case mesh: the latest finished
 * design-field frame (`Optimization_Results/`, resolved exactly like
 * `kratos.runs.openDesignFields` — see `latestResultFile`), parsed with
 * `parseMeshFile` and written through the `.step` pipeline (`writeMeshioBytes`,
 * so fitCad semantics, the `.cad.json` companion and the faceted fallback are
 * identical to File ▸ Export ▸ CAD).
 *
 * Two modes, because the two control families leave different geometry behind:
 * - `shape`: the frame mesh IS the optimized geometry (vertex morphing moves
 *   the nodes), so it is written as-is.
 * - `topology`: a SIMP run leaves a density field, not a surface — the level
 *   set at `threshold` becomes the solid (meshio++ `isosurface`, the same
 *   kernel the Isosurface derive op uses). An Elemental density is averaged to
 *   the nodes first (`averageField`, elementalToNodal); a threshold the field
 *   never crosses is a refusal, not an empty solid.
 *
 * Pure `node:` core (no vscode / DOM): the Runs command, the Optimization
 * progress panel host and the MCP tool share it and only differ in how they
 * ask (QuickPick vs. arguments) and where they write (save dialog vs.
 * outputPath).
 */

import * as fs from "node:fs";
import * as path from "node:path";

import type { FitCadOptions } from "@meshioplusplus/wasm";

import { averageField } from "../../parser/fieldCalcHost";
import { loadMeshio, writeMeshioBytes } from "../../parser/meshio";
import { applyOp, applyOpAsync } from "../../parser/operations";
import { extractSkinModel } from "../../parser/extractSkin";
import { extractSubModelPart } from "../../parser/subModelPartExtract";
import { meshioToModel, modelToMeshio, sanitizeVariable } from "../../parser/meshioConvert";
import type { MdpaDiagnostic, MdpaModel } from "../../parser/types";
import { parseMeshFile } from "../../parser/meshFileParser";
import { parseVtmIndex } from "../../parser/vtkMultiblock";
import { cellCategory } from "../../parser/writers/writerCommon";
import { latestResultFile } from "../runCore";
import { readOptimization } from "./summaryLogFile";

export type OptimizedCadMode = "shape" | "topology";

/** The default density level set, as a fraction of full material. */
export const DEFAULT_DENSITY_THRESHOLD = 0.5;

export interface OptimizedFrame {
  caseDir: string;
  folder: string;
  fileName: string;
  framePath: string;
  /** The timeline step the frame was written at (`groupVtkFiles` numbering). */
  step: string;
  frameIndex: number;
}

/**
 * The latest finished design-field frame of an optimization case, resolved
 * exactly like `kratos.vtk.openLatestResults` does for `openDesignFields`.
 * Throws the same user-facing refusal the UI commands show (no design fields
 * configured, no frames written yet, not an optimization case).
 */
export function resolveOptimizedFrame(
  caseDir: string,
  opts: { excludeNewest?: boolean } = {}
): OptimizedFrame {
  const read = readOptimization(caseDir);
  const folder = read.info?.designFieldsFolder;
  if (!read.info || !folder) {
    throw new Error(
      read.info
        ? "This optimization case writes no design fields (VTU output is off)."
        : (read.reason ?? "Not an optimization case.")
    );
  }
  const outDir = path.join(caseDir, folder);
  let names: string[] = [];
  try {
    names = fs.readdirSync(outDir);
  } catch {
    /* reported below */
  }
  const latest = latestResultFile(names, { excludeNewest: opts.excludeNewest });
  if (!latest) {
    throw new Error(`No results in ${folder}/ yet — run the case first (design fields appear as the optimizer writes steps).`);
  }
  return { caseDir, folder, fileName: latest.fileName, framePath: path.join(outDir, latest.fileName), step: latest.step, frameIndex: latest.frameIndex };
}

/**
 * The value `field` takes where the material is full, so a cut can be given as a
 * fraction of it: a topology run writes the physical density, not 0 to 1. Read
 * from the case's materials file for DENSITY, else 1 for a field within 0 to 1,
 * else its largest value.
 */
export function fullDensityOf(caseDir: string, variable: string, values: ArrayLike<number>): number {
  if (variable === "DENSITY") {
    let names: string[] = [];
    try {
      names = fs.readdirSync(caseDir).filter((n) => /Materials\.json$/.test(n));
    } catch {
      /* fall through to the field's own range */
    }
    for (const name of names) {
      try {
        const doc = JSON.parse(fs.readFileSync(path.join(caseDir, name), "utf8"));
        const all = (doc.properties ?? []).map((p: { Material?: { Variables?: { DENSITY?: number } } }) => p.Material?.Variables?.DENSITY ?? 0);
        const full = Math.max(0, ...all);
        if (full > 0) return full;
      } catch {
        /* not a materials file */
      }
    }
  }
  let max = 0;
  for (let i = 0; i < values.length; i++) max = Math.max(max, values[i]);
  return max > 1 ? max : 1;
}

/** One scalar field on a frame: a topology candidate when it reads as density. */
export interface ScalarFieldRef {
  variable: string;
  kind: string;
  components: number;
}

/** Every scalar field on the model, in field order (the topology picker lists these). */
export function scalarFieldsOf(model: MdpaModel): ScalarFieldRef[] {
  return model.fields
    .filter((f) => f.components === 1)
    .map((f) => ({ variable: f.variable, kind: f.kind, components: f.components }));
}

/** A variable that smells like SIMP density, for pre-selecting the topology picker. */
export function guessDensityField(model: MdpaModel): string | undefined {
  const scalars = scalarFieldsOf(model).map((f) => f.variable);
  return scalars.find((v) => /dens/i.test(v));
}

export interface OptimizedCadOptions {
  /** `shape` writes the frame mesh; `topology` contours a density field (default `shape`). */
  mode?: OptimizedCadMode;
  /** Topology only: the scalar field to contour (required there). */
  densityField?: string;
  /** Topology only: material where the field >= this (default: half of full material, see `fullDensityOf`). */
  threshold?: number;
  /** The `.step` fit controls (writeStepModel): undefined takes the kernel defaults, `false` writes faceted. */
  fitCad?: FitCadOptions | false;
  /** Drop the newest frame: a killed run can leave it half-written. */
  excludeNewest?: boolean;
  /** File stem for the STEP (default `<case-stem>_optimized`). */
  stem?: string;
}

export interface OptimizedCadResult {
  /** The STEP bytes. */
  data: Uint8Array;
  /** Companion files to write beside it (today: the `.cad.json` B-rep). */
  companions: { name: string; data: Uint8Array }[];
  frame: OptimizedFrame;
  mode: OptimizedCadMode;
  densityField?: string;
  threshold?: number;
  /** The Elemental density was averaged to the nodes before contouring. */
  averagedToNodal?: boolean;
  /** Human report lines: what the solid was built from (the threshold is always stated). */
  notes: string[];
  diagnostics: MdpaDiagnostic[];
}

function materialReachesBoundary(model: MdpaModel, variable: string, threshold: number): boolean {
  if (!model.blocks.some((b) => cellCategory(b.vtkCellType) === "volume")) return false;
  const field = model.fields.find((f) => f.kind === "Nodal" && f.variable === variable);
  if (!field) return false;
  const boundary = new Set<number>();
  for (const b of extractSkinModel(model).model.blocks) for (const n of b.connectivity) boundary.add(n);
  return field.ids.some((id, i) => boundary.has(id) && field.values[i] >= threshold);
}

/**
 * Winds a closed triangle skin outward, and refuses one with an enclosed cavity:
 * the STEP writer adds a cavity's shell as a second solid instead of removing it.
 */
function outwardWithoutCavities(skin: MdpaModel): MdpaModel {
  const at = new Map<number, number>();
  for (let i = 0; i < skin.nodeCount; i++) at.set(skin.nodeIds[i], 3 * i);
  const parent = new Map<number, number>();
  const find = (n: number): number => {
    let root = n;
    while (parent.get(root) !== undefined) root = parent.get(root)!;
    if (root !== n) parent.set(n, root);
    return root;
  };
  const join = (a: number, b: number) => {
    const [ra, rb] = [find(a), find(b)];
    if (ra !== rb) parent.set(rb, ra);
  };
  const triangles = skin.blocks.filter((b) => b.stride === 3);
  for (const b of triangles) {
    for (let c = 0; c < b.count; c++) {
      join(b.connectivity[c * 3], b.connectivity[c * 3 + 1]);
      join(b.connectivity[c * 3], b.connectivity[c * 3 + 2]);
    }
  }
  const shells = new Map<number, number>();
  const x = skin.coords;
  for (const b of triangles) {
    for (let c = 0; c < b.count; c++) {
      const [p, q, r] = [0, 1, 2].map((k) => at.get(b.connectivity[c * 3 + k])!);
      const volume =
        x[p] * (x[q + 1] * x[r + 2] - x[q + 2] * x[r + 1]) -
        x[p + 1] * (x[q] * x[r + 2] - x[q + 2] * x[r]) +
        x[p + 2] * (x[q] * x[r + 1] - x[q + 1] * x[r]);
      const shell = find(b.connectivity[c * 3]);
      shells.set(shell, (shells.get(shell) ?? 0) + volume / 6);
    }
  }
  const total = [...shells.values()].reduce((a, b) => a + b, 0);
  const cavities = [...shells.values()].filter((v) => v * total < 0).length;
  if (cavities > 0) {
    throw new Error(
      `The dense material encloses ${cavities} cavit${cavities === 1 ? "y" : "ies"}, which the STEP writer cannot represent. ` +
        "Try another density threshold, or export the level set with Level-set split."
    );
  }
  if (total >= 0) return skin;
  return {
    ...skin,
    blocks: skin.blocks.map((b) => {
      if (b.stride !== 3) return b;
      const connectivity = b.connectivity.slice();
      for (let c = 0; c < b.count; c++) {
        connectivity[c * 3 + 1] = b.connectivity[c * 3 + 2];
        connectivity[c * 3 + 2] = b.connectivity[c * 3 + 1];
      }
      return { ...b, connectivity };
    }),
  };
}

/**
 * Reads the frame's geometry, never the whole VTK multiblock.
 *
 * A Kratos design-field frame is a `.vtm` index whose first Block is the
 * volume element block (`Structure_elements`) and whose remaining Blocks
 * repeat the same geometry as boundary Conditions, named node sets and a
 * duplicated SubModelPart element block. `parseVtm` merges all of them (each
 * child with its own node numbering), so the merged model carries two copies
 * of every volume cell plus surface and point blocks — an open, doubled skin
 * that the `.step` fit correctly refuses. Parse the first child that holds
 * volume cells instead: it is the frame's geometry, and conditions/nodes
 * carry nothing the solid needs.
 */
export async function parseFrameModel(framePath: string, preferredField?: string): Promise<MdpaModel> {
  if (path.extname(framePath).toLowerCase() !== ".vtm") return parseMeshFile(framePath);
  const baseDir = path.dirname(framePath);
  const index = parseVtmIndex(await fs.promises.readFile(framePath));
  let volumeFallback: MdpaModel | undefined;
  let surfaceFallback: MdpaModel | undefined;
  for (const item of index) {
    const resolved = path.resolve(baseDir, item.file);
    const rel = path.relative(baseDir, resolved);
    if (rel.startsWith("..") || path.isAbsolute(rel)) continue;
    try {
      const model = await parseMeshFile(resolved);
      const hasVolume = model.blocks.some((b) => cellCategory(b.vtkCellType) === "volume");
      const hasSurface = model.blocks.some((b) => cellCategory(b.vtkCellType) === "surface");
      if (!hasVolume && !hasSurface) continue; // points/lines are named sets or conditions
      // A real Kratos design-field VTM carries several blocks: the root model
      // part's elements and each controlled SubModelPart's own block. Shape
      // frames move the root geometry (2D frames are surface cells, not
      // volumes), while SIMP/thickness fields live on the controlled block
      // (e.g. Structure.Solid_elements), so when a field is asked for prefer
      // the block that carries it.
      if (preferredField && model.fields.some((f) => f.components === 1 && f.variable === preferredField)) return model;
      if (hasVolume) {
        volumeFallback ??= model;
        if (!preferredField) return model;
      } else {
        surfaceFallback ??= model;
      }
    } catch {
      // A child that cannot be read is not the frame's geometry; try the next.
    }
  }
  const chosen = volumeFallback ?? surfaceFallback;
  if (chosen) return chosen;
  throw new Error(
    `The design-field frame ${path.basename(framePath)} holds no element block to export.`
  );
}

/**
 * Builds the optimized solid's STEP. Throws named refusals (no case, no
 * design fields, no frames, unknown density field, an uncrossed threshold, a
 * mesh with no skinnable surface) — never an empty file.
 */
export async function buildOptimizedCad(
  caseDir: string,
  opts: OptimizedCadOptions = {}
): Promise<OptimizedCadResult> {
  const mode = opts.mode ?? "shape";
  const frame = resolveOptimizedFrame(caseDir, { excludeNewest: opts.excludeNewest });
  const frameModel = await parseFrameModel(frame.framePath, (opts.mode ?? "shape") === "topology" ? opts.densityField : undefined);
  const notes: string[] = [
    `Final design-field frame ${frame.fileName} (step ${frame.step}).`,
  ];
  let source: MdpaModel = frameModel;
  let nodal: MdpaModel | undefined;
  let densityField: string | undefined;
  let threshold: number | undefined;
  let averagedToNodal = false;

  if (mode === "topology") {
    if (!opts.densityField) {
      const have = scalarFieldsOf(frameModel).map((f) => `${f.variable} (${f.kind})`);
      throw new Error(
        `Topology mode needs the density field to contour${have.length > 0 ? ` — scalar fields on this frame: ${have.join(", ")}` : ", and this frame carries no scalar field"}.`
      );
    }
    densityField = opts.densityField;
    const raw = frameModel.fields.find((f) => f.components === 1 && f.variable === densityField);
    threshold = opts.threshold ?? DEFAULT_DENSITY_THRESHOLD * fullDensityOf(caseDir, densityField, raw?.values ?? []);
    if (!Number.isFinite(threshold)) throw new Error(`The density threshold must be a finite number (got ${String(opts.threshold)}).`);
    let field = frameModel.fields.find((f) => f.components === 1 && f.variable === densityField);
    if (!field) {
      const have = scalarFieldsOf(frameModel).map((f) => `${f.variable} (${f.kind})`);
      throw new Error(
        `No scalar field named "${densityField}" on ${frame.fileName}${have.length > 0 ? ` — scalar fields: ${have.join(", ")}` : ", and the frame carries no scalar field"}.`
      );
    }
    if (field.kind !== "Nodal") {
      const originalKind = field.kind;
      const averaged = averageField(frameModel, { variable: densityField, direction: "elementalToNodal" });
      if (averaged.computed === 0) {
        throw new Error(`"${densityField}" is an ${originalKind} field that could not be moved to the nodes — no cell carried it.`);
      }
      source = averaged.model;
      field = source.fields.find((f) => f.kind === "Nodal" && f.variable === densityField);
      if (!field) throw new Error(`"${densityField}" could not be moved to the nodes.`);
      averagedToNodal = true;
      notes.push(`"${densityField}" is an ${originalKind} field: averaged to the nodes over ${averaged.computed} cells.`);
    }
    nodal = source;
    const diagnostics: MdpaDiagnostic[] = [];
    const mesh = modelToMeshio(source, diagnostics, { dim: 3 });
    if (mesh.cells.length === 0) throw new Error("The mesh has no cells to contour.");
    const m = await loadMeshio();
    // A negative component is the row magnitude upstream; identical to
    // component 0 for a scalar, and the derive op's own convention.
    const surf = m.isosurface(mesh, sanitizeVariable(densityField), [threshold], -1, true);
    if (surf.cells.length === 0 || surf.cells.every((c) => "data" in c && c.data.length === 0)) {
      throw new Error(`No isosurface: "${densityField}" never crosses ${threshold} on ${frame.fileName}.`);
    }
    source = meshioToModel(surf, diagnostics);
    const faces = source.blocks.reduce((s, b) => s + b.count, 0);
    notes.push(`Topology mode: isosurface of "${densityField}" at ${threshold} — ${faces} face(s).`);
  } else {
    notes.push(`Shape mode: the frame mesh as optimized (${frameModel.nodeCount} nodes).`);
  }

  const stem = opts.stem ?? `${path.basename(caseDir)}_optimized`;
  const stepDiagnostics: MdpaDiagnostic[] = [];
  const write = (model: MdpaModel) =>
    writeMeshioBytes(model, ".step", { stem, fitCad: opts.fitCad, diagnostics: stepDiagnostics });
  const cut = async (why: string) => {
    const split = await applyOpAsync(applyOp(nodal!, { op: "simplexify" }).model, {
      op: "levelset",
      variable: densityField!,
      isovalue: threshold!,
    });
    const dense = split.noop ? undefined : extractSubModelPart(split.model, "MMG_Domain_Inside");
    if (!dense) throw new Error(`${why} and the level-set split could not cut it: ${split.message ?? "no dense region"}`);
    stepDiagnostics.length = 0;
    const solid = await write(outwardWithoutCavities(extractSkinModel(dense).model));
    notes.push(`${why}, so the solid was cut from the volume (MMG level set) rather than contoured.`);
    return solid;
  };
  let written: Awaited<ReturnType<typeof write>>;
  if (nodal && materialReachesBoundary(nodal, densityField!, threshold!)) {
    // The contour does not close the material off there (it can even be only
    // the surface of a hole), so it is never used.
    written = await cut("The material reaches the domain boundary");
  } else {
    try {
      written = await write(source);
    } catch (error) {
      if (!nodal || !/not a closed/.test((error as Error).message)) throw error;
      written = await cut("The contour is not closed");
    }
  }
  const { data, companions } = written;
  for (const d of stepDiagnostics) notes.push(d.message);
  return {
    data,
    companions: companions.map((c) => ({ name: c.name, data: c.data })),
    frame,
    mode,
    ...(densityField !== undefined ? { densityField } : {}),
    ...(threshold !== undefined ? { threshold } : {}),
    ...(averagedToNodal ? { averagedToNodal } : {}),
    notes,
    diagnostics: stepDiagnostics,
  };
}

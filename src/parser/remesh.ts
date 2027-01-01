/**
 * MMG remeshing (via the @loumalouomega/mmg-wasm WebAssembly build of MMG
 * v5.8.0): isotropic mesh adaptation, anisotropic (Hessian-driven) adaptation
 * and level-set discretization for the Mesh Modification sidebar. Pure module
 * apart from the wasm package itself — no vscode / DOM / vtk.js imports so it
 * stays Node-testable.
 *
 * Module selection mirrors MMG's own split: tetrahedral volumes → mmg3d
 * (triangles/quads/edges become boundary entities, prisms pass through
 * unremeshed), triangulated surfaces → mmgs, planar triangulations (+quads) →
 * mmg2d. Hexes, pyramids, quadratic cells and point clouds cannot be remeshed.
 *
 * Block and SubModelPart survival: MMG carries one integer "ref" per entity
 * through the remesh, so each input cell is tagged with a dense ref encoding
 * its (block, SubModelPart-membership) signature and the output mesh is
 * regrouped from the returned refs. The same table drives `frozen` (required
 * entities) and `localSizes` (per-ref hmin/hmax/hausd) — both remesh-only,
 * since level-set mode rewrites domain refs to MG_MINUS/MG_PLUS. Node ids and
 * entity ids are freshly renumbered (the mesh is entirely new); SubModelPart
 * node lists are rebuilt from the connectivity of their surviving cells. The
 * harvested model itself carries no fields (`fields: []` — MMG renumbers
 * everything, so there is nothing to maintain them against); `operations.ts`
 * maps the pre-remesh fields onto the result right after (remeshFields.ts,
 * via meshio++'s conservativeInterpolate) and reports their fate, so this
 * module stays silent about fields.
 */

import { EntityBlock, EntityKind, MdpaDiagnostic, MdpaModel, SubModelPart } from "./types";
import { VtkCellType as C } from "./geometryMap";
import { finalizeModel } from "./modelBuilder";
import { countConstraints } from "./constraintsParser";
import { computeMeshSize } from "./meshGeometryHost";
import {
  parseSizeExpr,
  CompiledExpr,
  remeshSizeExprVars,
  SIZE_EXPR_VARIABLES,
  REMESH_DISTANCE_VAR,
} from "kkss-common/sizeExpr";
import { scopeVariables as fieldScopeVariables, valueMaps as fieldValueMaps } from "./fieldCalc";
import { globalScopeValues } from "./globalReduce";
import { hessianFieldModel } from "./hessianField";
import { metricFromHessian, metricFromWall, WallLayerSpec } from "./anisoMetric";
import { gradientFieldModel } from "./gradientField";
import type { GradientMethod } from "./gradientField";
import { modelToMeshio } from "./meshioConvert";
import { loadMeshio } from "./meshio";
import { expectCount, requireTriangulatedSurface } from "./meshioAdapter";
import initialize, { Mmg, MmgHandles, SolHandle } from "@loumalouomega/mmg-wasm";

// --- wasm loading -------------------------------------------------------------

let mmgInitOptions: Record<string, unknown> = {};
let mmgPromise: Promise<Mmg> | undefined;

/**
 * Where MMG's stdout/stderr goes while a run is in flight (Emscripten `print`
 * overrides are fixed at initialize time, so they route through this mutable
 * hook). Runs are sequential per thread — the providers guard against
 * concurrent ops and the worker executes one op per instance.
 */
let printListener: ((line: string) => void) | undefined;

/**
 * Injects Emscripten module overrides used on first initialization. The
 * bundled extension host passes `{ wasmBinary }` because the loader's own
 * file lookup breaks once mmg.cjs is bundled away from its package directory;
 * plain Node (tests) needs nothing.
 */
export function configureMmg(options: Record<string, unknown>): void {
  mmgInitOptions = options;
}

function getMmg(): Promise<Mmg> {
  if (!mmgPromise) {
    mmgPromise = initialize({
      print: (line: string) => printListener?.(line),
      printErr: (line: string) => printListener?.(line),
      ...mmgInitOptions,
    });
  }
  return mmgPromise;
}

/** Reports one human-readable progress line (MMG phase output + our stages). */
export type MmgProgress = (message: string) => void;

/** Cleans an MMG log line for the progress UI; returns undefined for noise. */
function progressLine(line: string): string | undefined {
  const t = line.replace(/\s+/g, " ").trim();
  if (!t) return undefined;
  if (t.startsWith("&") || t.startsWith("git ") || t.includes("MODULE MMG")) return undefined;
  return t.replace(/^--\s*/, "");
}

// --- public op parameter/result shapes -----------------------------------------

export type MmgModuleChoice = "auto" | "mmg3d" | "mmgs" | "mmg2d";

export interface RemeshCommonParams {
  hmin?: number;
  hmax?: number;
  hausd?: number;
  hgrad?: number;
  module?: MmgModuleChoice;
}

/** A per-SubModelPart sizing-expression override (see RemeshParams.sizeParts). */
export interface SizePartOverride {
  /** SubModelPart path (`Parent/Child`); its nodes use `expr` instead of the global one. */
  path: string;
  /** A sizeExpr formula, evaluated per node (same variable scope as the global expr). */
  expr: string;
}

export interface RemeshParams extends RemeshCommonParams {
  /**
   * factor: metric = local edge size × factor; hsiz: uniform target size;
   * optimize: size-preserving quality pass; expr: per-node target size from a
   * user formula of the nodal size `h`, the global NODAL_H statistics
   * (mean/std/min/max/median/q1/q3/iqr), the coordinates x,y,z, and — only
   * when `distanceSurface` is attached — the unsigned distance `d` to it;
   * aniso: tensor metric assembled from the Hessian of `variable`
   * ("adapt to the curvature of this solution");
   * wall: tensor metric of a boundary-layer stack from the distance field
   * `variable` — small across the wall (along the distance gradient, computed
   * inline), larger along it; see `WallLayerSpec` in anisoMetric.ts.
   */
  mode: "factor" | "hsiz" | "optimize" | "expr" | "aniso" | "wall";
  factor?: number;
  hsiz?: number;
  /** Global sizing expression (expr mode); evaluated at every node. */
  sizeExpr?: string;
  /** Optional per-SubModelPart expression overrides (expr mode; first match wins). */
  sizeParts?: SizePartOverride[];
  /**
   * A boundary/skin surface for distance-graded sizing (expr mode only). When
   * set, the unsigned distance from every node to this surface — via
   * meshio++'s `sampleDistance`, the same call `sdfDistance` makes — is
   * exposed in the sizing expression's scope as `d` (see `REMESH_DISTANCE_VAR`
 * in sizeExpr.ts), so a formula like `clamp(0.1*h + 0.5*d, 0.1*h, 2*h)`
 * grades element size by wall distance: small near the boundary layer,
   * coarse away from it. This is still an isotropic tet/tri metric graded by
   * distance — not a structured, stretched inflation layer, which MMG does
   * not produce. Resolved by operations.ts from a saved `distanceSurfacePath`
   * and never itself part of a persisted recipe (an embedded mesh would bloat
   * every save) — the same split `sdfDistance`/`mergeMesh`/`transferField`
   * already use for a second mesh read off disk.
   */
  distanceSurface?: MdpaModel;
  /**
   * Nodal scalar field to differentiate twice (aniso mode); its Hessian drives
   * the tensor metric. Computed inline via hessianFieldModel, so the field
   * need not exist beforehand — only the source variable must.
   */
  variable?: string;
  /** Hessian method forwarded to both internal gradient passes (aniso mode); gradient method in wall mode. */
  method?: GradientMethod;
  /** Wall mode: cell height across the wall, at the wall. */
  firstHeight?: number;
  /** Wall mode: layer growth ratio (default 1.2). */
  growth?: number;
  /** Wall mode: cell size along the wall, at the wall (default maxAspect x firstHeight). */
  tangentialSize?: number;
  /** Wall mode: growth of the along-wall size per unit distance (default 0.25). */
  tangentialGrowth?: number;
  /** Wall mode: largest along/across size ratio (default 50). */
  maxAspect?: number;
  /**
   * Entities MMG must leave exactly as they are (remesh only, not level-set:
   * level-set mode rewrites domain refs to MG_MINUS/MG_PLUS, so frozen refs
   * would misattribute). A `block` target names an EntityBlock; a `part`
   * target names a SubModelPart path including its subtree. Unknown targets
   * warn and are skipped. Quadrilateral/prism cells have no MMG required-flag
   * setter, so their vertices are frozen instead.
   */
  frozen?: FrozenSelector[];
  /**
   * Per-block / per-part hmin/hmax/hausd bounds via setLocalParameter (remesh
   * only, same ref table as `frozen`). All three bounds are required on every
   * entry — a missing bound has no MMG "unset" spelling worth guessing at.
   * The local-param table is sized with IPARAM_numberOfLocalParam first (MMG
   * refuses the call otherwise — measured, not documented in the .d.ts).
   */
  localSizes?: LocalSizeOverride[];
  /** Sharp-feature detection threshold in degrees (MMG default 45; 0 disables detection). */
  angleDetection?: number;
  nosurf?: boolean;
  noinsert?: boolean;
  noswap?: boolean;
  nomove?: boolean;
}

/** One entity selector: a whole EntityBlock by name, or a SubModelPart subtree by path. */
export interface EntitySelector {
  kind: "block" | "part";
  target: string;
}

/** Historical name for {@link EntitySelector} — `frozen`'s element type. */
export type FrozenSelector = EntitySelector;

/** One per-block / per-part local size bound (all three bounds required). */
export interface LocalSizeOverride {
  kind: "block" | "part";
  target: string;
  hmin: number;
  hmax: number;
  hausd: number;
}

export interface LevelsetParams extends RemeshCommonParams {
  /** Nodal FieldData variable holding φ (vector fields use their magnitude). */
  variable: string;
  isovalue?: number;
  /** mmg3d only: split boundary surfaces without splitting the volume domains. */
  isosurf?: boolean;
  /**
   * Delete split components whose volume fraction of the whole mesh is below
   * this (MMG DPARAM_rmc) — the small parasitic blobs an `sdfDistance` →
   * `levelset` chain leaves behind. Must be in (0, 1); MMG's own default when
   * enabled without a value is 1e-5.
   *
   * MMG accepts ANY value here without complaint (measured: -1, 0 and 2 all
   * return success), and a value above a real domain's fraction silently
   * deletes that whole domain — so the range check is entirely ours.
   * Documented upstream as not implemented for `isosurf`, where it is skipped
   * with a warning.
   */
  rmc?: number;
  /**
   * Map every input material through MMG's setMultiMat so a split cell returns
   * to its ORIGINAL block and SubModelParts, with the side carried by the
   * generated MMG_Domain_Inside/_Outside parts. Without it, MMG rewrites every
   * domain cell to its reserved MG_MINUS/MG_PLUS and all block identity is
   * lost. Off by default: it changes the shape of every existing recipe's
   * output.
   */
  keepMaterials?: boolean;
  /**
   * Materials the level set must not cut (MMG5_MMAT_NoSplit); implies
   * `keepMaterials`. MMG requires the WHOLE domain reference list in the
   * material map, so this selects which materials are left uncut rather than
   * which are mapped. A NoSplit material keeps its original ref (measured), so
   * it returns to its own block untouched. Marking every material NoSplit is
   * refused — MMG fails hard on it.
   */
  noSplit?: EntitySelector[];
  /**
   * Boundary references implicit domains attach to (setLsBaseReference). A
   * domain survives only if it touches at least one of them; the rest are
   * deleted as spurious. **Inert without `rmc`** (measured), so `rmc` is
   * enabled at MMG's own 1e-5 default when this is given and `rmc` is not.
   * These are BOUNDARY references — a selector resolving only to domain cells
   * has no effect and warns.
   */
  baseRefs?: EntitySelector[];
}

export interface RemeshResult {
  model: MdpaModel;
  noop?: boolean;
  message: string;
}

// --- cell staging ---------------------------------------------------------------

export type MmgKind = "mmg3d" | "mmgs" | "mmg2d";
export type Cat = "tets" | "tris" | "quads" | "edges" | "prisms";

const CAT_OF_TYPE: Partial<Record<number, Cat>> = {
  [C.TETRA]: "tets",
  [C.TRIANGLE]: "tris",
  [C.QUAD]: "quads",
  [C.LINE]: "edges",
  [C.WEDGE]: "prisms",
};

const CAT_STRIDE: Record<Cat, number> = { tets: 4, tris: 3, quads: 4, edges: 2, prisms: 6 };

const CAT_EDGES: Record<Cat, number[][]> = {
  edges: [[0, 1]],
  tris: [[0, 1], [1, 2], [2, 0]],
  quads: [[0, 1], [1, 2], [2, 3], [3, 0]],
  tets: [[0, 1], [1, 2], [2, 0], [0, 3], [1, 3], [2, 3]],
  prisms: [[0, 1], [1, 2], [2, 0], [3, 4], [4, 5], [5, 3], [0, 3], [1, 4], [2, 5]],
};

export interface RefInfo {
  /** Original block the tagged cells came from (undefined for MMG-created refs). */
  block: EntityBlock;
  smpPaths: string[];
}

export interface StagedCat {
  /** 1-based local vertex indices, CAT_STRIDE[cat] per cell. */
  conn: Int32Array;
  refs: Int32Array;
}

export interface Staged {
  kind: MmgKind;
  np: number;
  /** xyz per local vertex (model coords are Float32; MMG wants doubles). */
  coords: Float64Array;
  /** local index → original node id (for level-set field lookup). */
  origIds: Int32Array;
  cats: Record<Cat, StagedCat>;
  refInfo: Map<number, RefInfo>;
  maxRef: number;
  /** z of the plane for mmg2d (restored on output). */
  z0: number;
  warnings: string[];
}

export interface RemeshStageKernel {
  stageModel(
    model: MdpaModel,
    choice: MmgModuleChoice,
    refBase?: number
  ): Staged | string;
  localEdgeSizes(s: Staged): Float64Array;
}

export interface RemeshRebuildKernel {
  rebuildModel(
    model: MdpaModel,
    s: Staged,
    harvest: Harvest,
    isoref?: number,
    sides?: Map<number, SideInfo>
  ): { model: MdpaModel; counts: Record<Cat, number> };
}

export interface RemeshModelKernel extends RemeshStageKernel {
  rebuildModel?: RemeshRebuildKernel["rebuildModel"];
}

/** Depth-first per-kind entity-id → SubModelPart-path membership lookup. */
function smpMembership(parts: SubModelPart[]): Record<EntityKind, Map<number, string[]>> {
  const out: Record<EntityKind, Map<number, string[]>> = {
    Elements: new Map(),
    Conditions: new Map(),
    Geometries: new Map(),
  };
  const add = (map: Map<number, string[]>, ids: Int32Array, path: string) => {
    for (const id of ids) {
      const list = map.get(id);
      if (list) list.push(path);
      else map.set(id, [path]);
    }
  };
  const walk = (part: SubModelPart) => {
    add(out.Elements, part.elementIds, part.path);
    add(out.Conditions, part.conditionIds, part.path);
    add(out.Geometries, part.geometryIds, part.path);
    for (const child of part.children) walk(child);
  };
  for (const p of parts) walk(p);
  return out;
}

const UNSUPPORTED_MSG =
  "MMG remeshes linear tetrahedral, triangular (+quad) and edge meshes only";

/**
 * Classifies the model, picks the MMG module, compacts the node set to the
 * staged cells' vertices and tags every cell with a (block, SubModelPart
 * signature) ref. Returns a string error message when the mesh is ineligible.
 */
export function stageModelTs(model: MdpaModel, choice: MmgModuleChoice, refBase = 1): Staged | string {
  const warnings: string[] = [];
  const staged: { block: EntityBlock; cat: Cat }[] = [];
  for (const block of model.blocks) {
    const cat = block.vtkCellType !== undefined ? CAT_OF_TYPE[block.vtkCellType] : undefined;
    if (cat && block.stride === CAT_STRIDE[cat]) {
      staged.push({ block, cat });
    } else if (block.vtkCellType === C.VERTEX) {
      warnings.push(`Dropped point block "${block.name}" (${block.count} vertex cell(s)).`);
    } else {
      return `${UNSUPPORTED_MSG} — block "${block.name}" is not remeshable.`;
    }
  }
  const catCount = (cat: Cat) =>
    staged.reduce((n, s) => n + (s.cat === cat ? s.block.count : 0), 0);
  const nTets = catCount("tets");
  const nTris = catCount("tris");
  const nQuads = catCount("quads");
  const nPrisms = catCount("prisms");
  if (nTets + nTris === 0) {
    return `${UNSUPPORTED_MSG} — the mesh has no tetrahedra or triangles.`;
  }

  // Compact the node set to the staged cells' vertices (MMG gets no orphans).
  const idToModel = new Map<number, number>();
  for (let i = 0; i < model.nodeCount; i++) idToModel.set(model.nodeIds[i], i);
  const localOf = new Map<number, number>(); // node id -> 1-based local index
  const localIds: number[] = [];
  for (const { block } of staged) {
    for (const id of block.connectivity) {
      if (!localOf.has(id)) {
        localOf.set(id, localIds.length + 1);
        localIds.push(id);
      }
    }
  }
  const np = localIds.length;
  const coords = new Float64Array(np * 3);
  let zMin = Infinity, zMax = -Infinity;
  let diag = 0;
  for (let i = 0; i < np; i++) {
    const m = idToModel.get(localIds[i]);
    if (m === undefined) return `Node ${localIds[i]} is referenced by a cell but not defined.`;
    coords[i * 3] = model.coords[m * 3];
    coords[i * 3 + 1] = model.coords[m * 3 + 1];
    coords[i * 3 + 2] = model.coords[m * 3 + 2];
    if (coords[i * 3 + 2] < zMin) zMin = coords[i * 3 + 2];
    if (coords[i * 3 + 2] > zMax) zMax = coords[i * 3 + 2];
  }
  {
    const { min, max } = model.bounds;
    diag = Math.hypot(max[0] - min[0], max[1] - min[1], max[2] - min[2]);
  }
  const planar = nTets === 0 && nPrisms === 0 && zMax - zMin <= Math.max(diag, 1) * 1e-9;

  let kind: MmgKind;
  if (choice === "auto" || choice === undefined) {
    kind = nTets > 0 ? "mmg3d" : planar ? "mmg2d" : "mmgs";
  } else {
    kind = choice;
  }
  if (kind === "mmg3d" && nTets === 0) {
    return "mmg3d needs a tetrahedral mesh — use the surface (mmgs) or planar (mmg2d) module.";
  }
  if (kind !== "mmg3d" && nTets > 0) {
    return "The mesh contains tetrahedra — only mmg3d can remesh it.";
  }
  if (kind === "mmg2d" && !planar) {
    return "mmg2d needs a planar mesh (all nodes on one z = const plane).";
  }
  if (kind === "mmgs" && nQuads > 0) {
    return "mmgs remeshes triangle-only surfaces — quadrilaterals are not supported off-plane.";
  }

  // Tag cells: one dense ref per (block, SubModelPart membership) signature.
  const membership = smpMembership(model.subModelParts);
  const refInfo = new Map<number, RefInfo>();
  const refOfSig = new Map<string, number>();
  let nextRef = refBase;
  const cats: Record<Cat, { conn: number[]; refs: number[] }> = {
    tets: { conn: [], refs: [] },
    tris: { conn: [], refs: [] },
    quads: { conn: [], refs: [] },
    edges: { conn: [], refs: [] },
    prisms: { conn: [], refs: [] },
  };
  for (const { block, cat } of staged) {
    const stride = block.stride;
    const kindMap = membership[block.kind];
    const target = cats[cat];
    for (let c = 0; c < block.count; c++) {
      const entityId = block.entityIds[c];
      const paths = (kindMap.get(entityId) ?? []).slice().sort();
      const sig = `${model.blocks.indexOf(block)} ${paths.join(" ")}`;
      let ref = refOfSig.get(sig);
      if (ref === undefined) {
        ref = nextRef++;
        refOfSig.set(sig, ref);
        refInfo.set(ref, { block, smpPaths: paths });
      }
      for (let k = 0; k < stride; k++) {
        const local = localOf.get(block.connectivity[c * stride + k]);
        target.conn.push(local ?? 0);
      }
      target.refs.push(ref);
    }
  }

  const typedCats = {
    tets: { conn: Int32Array.from(cats.tets.conn), refs: Int32Array.from(cats.tets.refs) },
    tris: { conn: Int32Array.from(cats.tris.conn), refs: Int32Array.from(cats.tris.refs) },
    quads: { conn: Int32Array.from(cats.quads.conn), refs: Int32Array.from(cats.quads.refs) },
    edges: { conn: Int32Array.from(cats.edges.conn), refs: Int32Array.from(cats.edges.refs) },
    prisms: { conn: Int32Array.from(cats.prisms.conn), refs: Int32Array.from(cats.prisms.refs) },
  };
  return {
    kind,
    np,
    coords,
    origIds: Int32Array.from(localIds),
    cats: typedCats,
    refInfo,
    maxRef: nextRef - 1,
    z0: np > 0 ? zMin : 0,
    warnings,
  };
}

export function stageModel(
  model: MdpaModel,
  choice: MmgModuleChoice,
  refBase = 1,
  kernel?: RemeshStageKernel
): Staged | string {
  if (!kernel) return stageModelTs(model, choice, refBase);
  return kernel.stageModel(model, choice, refBase);
}

// --- metric ---------------------------------------------------------------------

/** Per-vertex current size = mean length of the incident staged-cell edges. */
export function localEdgeSizesTs(s: Staged): Float64Array {
  const sum = new Float64Array(s.np);
  const cnt = new Float64Array(s.np);
  for (const cat of Object.keys(s.cats) as Cat[]) {
    const { conn } = s.cats[cat];
    const stride = CAT_STRIDE[cat];
    const edges = CAT_EDGES[cat];
    for (let c = 0; c < conn.length / stride; c++) {
      for (const [a, b] of edges) {
        const ia = conn[c * stride + a] - 1;
        const ib = conn[c * stride + b] - 1;
        const dx = s.coords[ia * 3] - s.coords[ib * 3];
        const dy = s.coords[ia * 3 + 1] - s.coords[ib * 3 + 1];
        const dz = s.coords[ia * 3 + 2] - s.coords[ib * 3 + 2];
        const len = Math.hypot(dx, dy, dz);
        sum[ia] += len; cnt[ia]++;
        sum[ib] += len; cnt[ib]++;
      }
    }
  }
  const sizes = new Float64Array(s.np);
  for (let i = 0; i < s.np; i++) sizes[i] = cnt[i] > 0 ? sum[i] / cnt[i] : 0;
  // Isolated vertices (none expected after compaction) get the global mean.
  let mean = 0, n = 0;
  for (let i = 0; i < s.np; i++) if (sizes[i] > 0) { mean += sizes[i]; n++; }
  mean = n > 0 ? mean / n : 1;
  for (let i = 0; i < s.np; i++) if (sizes[i] === 0) sizes[i] = mean;
  return sizes;
}

export function localEdgeSizes(
  s: Staged,
  kernel?: RemeshStageKernel
): Float64Array {
  if (!kernel) return localEdgeSizesTs(s);
  return kernel.localEdgeSizes(s);
}

/** Node ids belonging to the SubModelPart at `path` and its whole subtree. */
function partNodeSet(parts: SubModelPart[], path: string): Set<number> | undefined {
  const find = (list: SubModelPart[]): SubModelPart | undefined => {
    for (const p of list) {
      if (p.path === path) return p;
      const c = find(p.children);
      if (c) return c;
    }
    return undefined;
  };
  const root = find(parts);
  if (!root) return undefined;
  const out = new Set<number>();
  const walk = (p: SubModelPart) => {
    for (const id of p.nodeIds) out.add(id);
    for (const c of p.children) walk(c);
  };
  walk(root);
  return out;
}

/**
 * Unsigned distance from every ORIGINAL node id of `model` to `surface`, via
 * meshio++'s `sampleDistance` — the same call `sdfField.ts` makes, without
 * attaching a field to the model: `expressionSizes` only needs a lookup while
 * building the metric, never a persisted `SDF_DISTANCE`. Unsigned because
 * grading a boundary-layer size only cares about magnitude, so `"unsigned"`
 * skips the winding-number sign test — a skin need not be watertight for that.
 */
async function distanceToSurface(model: MdpaModel, surface: MdpaModel): Promise<Map<number, number>> {
  const diagnostics: MdpaDiagnostic[] = [];
  const surfaceMesh = modelToMeshio(surface, diagnostics, { dim: 3 });
  if (surfaceMesh.cells.length === 0) {
    throw new Error("The distance surface has no cells, so there is nothing to measure distance to.");
  }
  requireTriangulatedSurface(surfaceMesh.cells, "distance surface");
  const points: number[] = [];
  for (let i = 0; i < model.nodeCount; i++) {
    points.push(model.coords[i * 3], model.coords[i * 3 + 1], model.coords[i * 3 + 2]);
  }
  const m = await loadMeshio();
  const values = m.sampleDistance(surfaceMesh, points, "unsigned", 0, "warn");
  expectCount("sampleDistance", "node", values.length, model.nodeCount);
  const out = new Map<number, number>();
  for (let i = 0; i < model.nodeCount; i++) out.set(model.nodeIds[i], Math.abs(values[i]));
  return out;
}

/**
 * Builds the per-vertex MMG target-size metric for the `expr` mode by evaluating
 * the user's sizing expression at every staged node. The scope exposes the
 * node's nodal size `h` (Kratos NODAL_H), the *global* NODAL_H statistics
 * (mean/std/min/max/median/q1/q3/iqr — always whole-mesh, even inside a per-part
 * override), the node coordinates x,y,z, — only when `params.distanceSurface`
 * is attached — the unsigned distance `d` to it (see `distanceToSurface`), and
 * every OTHER existing Nodal field on the mesh, by name (`fieldCalc.ts`'s own
 * scalar/`_x`/`_y`/`_z` convention — a field named the same as a reserved
 * variable is dropped rather than shadowing it). This is what lets a formula
 * reference a variable the Variables panel (or `fieldCalc`/`sdfDistance`
 * directly) already computed onto the mesh, not only the built-in `d`.
 * Per-SubModelPart overrides swap the expression (not the stats/distance/field
 * values) for nodes of the named part; the first matching override in
 * `sizeParts` wins. A non-finite / non-positive result at a node keeps that
 * node's current size and is counted in a warning.
 *
 * Membership is resolved on the *input* mesh (via `origIds`), because MMG
 * renumbers nodes — there is no way to map an override to the output mesh.
 * Throws (fast, before MMG runs) if any expression fails to parse or the
 * distance surface cannot be measured.
 */
async function expressionSizes(
  s: Staged,
  model: MdpaModel,
  params: RemeshParams,
  kernel?: RemeshStageKernel
): Promise<{ sizes: Float64Array; warnings: string[] }> {
  const warnings: string[] = [];
  const hasDistance = params.distanceSurface !== undefined;
  // Every OTHER existing Nodal field becomes a usable variable too, dropping
  // any name that collides with a reserved one — h/x/y/z/stats always (a
  // field literally named "H" must not shadow the remesher's own nodal-size
  // variable), and "d" only when THIS call actually attaches a distance
  // surface (its own unsigned distance must win over a same-named stale
  // field) — otherwise "d" is an ordinary field name, and a field by that
  // name (e.g. from an earlier sdfDistance step in the same mesh_transform
  // sequence) is exactly what this widening is for. Mirrors
  // remeshSizeExprVars' own (identical) collision rule, filtered
  // independently here so scope population below never overwrites a reserved
  // slot with a field's value.
  const reservedVars = new Set<string>(
    hasDistance ? [...SIZE_EXPR_VARIABLES, REMESH_DISTANCE_VAR] : SIZE_EXPR_VARIABLES
  );
  const nodalFields = model.fields.filter((f) => f.kind === "Nodal");
  const fieldVarNames = fieldScopeVariables(nodalFields, false).filter((v) => !reservedVars.has(v));
  const fieldValues = fieldValueMaps(nodalFields);
  // Global (scalar) variables, recomputed from the CURRENT fields right here
  // (one O(n) pass each, once per run — not per node). A global colliding
  // with a reserved name or a field name is dropped, mirroring
  // remeshSizeExprVars' own rule; fields win over globals.
  const takenVars = new Set<string>([...reservedVars, ...fieldVarNames]);
  // Lowercased up front: parseSizeExpr lowercases identifiers before matching,
  // and scope keys below are lowercase too (fieldVarNames already are).
  const globalNames = Object.keys(model.globals ?? {})
    .map((n) => n.toLowerCase())
    .filter((n) => !takenVars.has(n));
  const globalValues = globalScopeValues(model);
  const allowedVars = remeshSizeExprVars(hasDistance, fieldVarNames, globalNames);
  const globalExpr = parseSizeExpr(
    params.sizeExpr && params.sizeExpr.trim() ? params.sizeExpr : "h",
    allowedVars
  );

  // Per-node nodal size (NODAL_H), falling back to the local mean-edge size for
  // any staged vertex NODAL_H did not cover (e.g. a lone edge cell).
  const local = localEdgeSizes(s, kernel);
  const ms = computeMeshSize(model);
  const hById = new Map<number, number>();
  for (let i = 0; i < ms.nodalH.ids.length; i++) hById.set(ms.nodalH.ids[i], ms.nodalH.values[i]);
  const st = ms.nodalStats;

  const dById = hasDistance ? await distanceToSurface(model, params.distanceSurface!) : undefined;

  // Compile each override once and resolve its node membership on the input mesh.
  const overrides: { nodes: Set<number>; expr: CompiledExpr }[] = [];
  for (const o of params.sizeParts ?? []) {
    const nodes = partNodeSet(model.subModelParts, o.path);
    if (!nodes) {
      warnings.push(`Per-part sizing skipped: SubModelPart "${o.path}" not found.`);
      continue;
    }
    overrides.push({ nodes, expr: parseSizeExpr(o.expr, allowedVars) });
  }

  const sizes = new Float64Array(s.np);
  const scope: Record<string, number> = {
    h: 0, x: 0, y: 0, z: 0,
    mean: st.mean, std: st.std, min: st.min, max: st.max,
    median: st.median, q1: st.q1, q3: st.q3, iqr: st.iqr,
  };
  if (dById) scope.d = 0;
  for (const name of fieldVarNames) scope[name] = NaN;
  for (const name of globalNames) scope[name] = globalValues.get(name) ?? NaN;
  let fallbacks = 0;
  for (let i = 0; i < s.np; i++) {
    const origId = s.origIds[i];
    const h = hById.get(origId) ?? local[i];
    scope.h = h;
    scope.x = s.coords[i * 3];
    scope.y = s.coords[i * 3 + 1];
    scope.z = s.coords[i * 3 + 2];
    if (dById) scope.d = dById.get(origId) ?? 0;
    for (const name of fieldVarNames) scope[name] = fieldValues.get(name)?.get(origId) ?? NaN;
    let expr = globalExpr;
    for (const o of overrides) {
      if (o.nodes.has(origId)) { expr = o.expr; break; }
    }
    const v = expr.evaluate(scope);
    if (Number.isFinite(v) && v > 0) {
      sizes[i] = v;
    } else {
      sizes[i] = h;
      fallbacks++;
    }
  }
  if (fallbacks > 0) {
    warnings.push(
      `${fmt(fallbacks)} node(s) evaluated to a non-positive/invalid size and kept their current size.`
    );
  }
  return { sizes, warnings };
}

// --- frozen entities + local sizes -------------------------------------------------

/** Paths of the SubModelPart at `target` plus its whole subtree, or undefined. */
function partSubtreePaths(parts: SubModelPart[], target: string): Set<string> | undefined {
  const find = (list: SubModelPart[]): SubModelPart | undefined => {
    for (const p of list) {
      if (p.path === target) return p;
      const c = find(p.children);
      if (c) return c;
    }
    return undefined;
  };
  const root = find(parts);
  if (!root) return undefined;
  const out = new Set<string>();
  const walk = (p: SubModelPart) => {
    out.add(p.path);
    for (const c of p.children) walk(c);
  };
  walk(root);
  return out;
}

/**
 * Refs of the entities a selector names: a whole EntityBlock by name, or a
 * SubModelPart subtree by path. Empty when the target matches nothing — every
 * caller reports that as its own "matched nothing" warning, since the wording
 * names the feature the selector came from.
 */
function refsForSelector(s: Staged, model: MdpaModel, sel: EntitySelector): number[] {
  if (sel.kind === "block") {
    return [...s.refInfo.entries()]
      .filter(([, info]) => info.block.name === sel.target)
      .map(([ref]) => ref);
  }
  const paths = partSubtreePaths(model.subModelParts, sel.target);
  if (!paths) return [];
  return [...s.refInfo.entries()]
    .filter(([, info]) => info.smpPaths.some((p) => paths.has(p)))
    .map(([ref]) => ref);
}

/**
 * Resolves frozen selectors to staged entity positions (0-based per cat) and
 * local vertex indices (0-based). Unknown targets warn and are skipped.
 */
function resolveFrozen(
  s: Staged,
  model: MdpaModel,
  frozen: FrozenSelector[]
): { cells: Record<Cat, number[]>; vertices: number[]; warnings: string[] } {
  const cells: Record<Cat, number[]> = { tets: [], tris: [], quads: [], edges: [], prisms: [] };
  const vertexSet = new Set<number>();
  const warnings: string[] = [];
  const matchedRefs = new Set<number>();
  for (const sel of frozen) {
    const refs = refsForSelector(s, model, sel);
    if (refs.length === 0) {
      warnings.push(`Frozen ${sel.kind} "${sel.target}" matched nothing and was skipped.`);
      continue;
    }
    for (const r of refs) matchedRefs.add(r);
  }
  (Object.keys(s.cats) as Cat[]).forEach((cat) => {
    const { refs } = s.cats[cat];
    for (let i = 0; i < refs.length; i++) {
      if (!matchedRefs.has(refs[i])) continue;
      if (cat === "prisms") continue; // pass through unremeshed; nothing to freeze
      if (cat === "quads") {
        // No MMG required-flag setter for quadrilaterals on any module.
        const stride = CAT_STRIDE[cat];
        for (let k = 0; k < stride; k++) vertexSet.add(s.cats[cat].conn[i * stride + k] - 1);
      } else {
        cells[cat].push(i);
      }
    }
  });
  if (matchedRefs.size > 0) {
    const marked =
      cells.tets.length + cells.tris.length + cells.edges.length + vertexSet.size;
    if (marked === 0) {
      warnings.push("Frozen selectors matched only prism cells, which pass through unremeshed.");
    }
  }
  return { cells, vertices: [...vertexSet], warnings };
}

/** Marks the resolved entities required (1-based MMG positions). */
function applyFrozen(mod: MmgAny, h: MmgHandles, resolved: ReturnType<typeof resolveFrozen>): void {
  const mark = (
    positions: number[],
    batch: ((mesh: number, idx: number[] | Int32Array, n: number) => void) | undefined,
    single: ((mesh: number, k: number) => void) | undefined
  ) => {
    if (positions.length === 0) return;
    const one = positions.map((i) => i + 1);
    if (batch) batch(h.mesh, one, one.length);
    else if (single) for (const k of one) single(h.mesh, k);
  };
  mark(resolved.cells.tets, mod.setRequiredTetrahedra?.bind(mod), mod.setRequiredTetrahedron?.bind(mod));
  mark(resolved.cells.tris, mod.setRequiredTriangles?.bind(mod), mod.setRequiredTriangle?.bind(mod));
  mark(resolved.cells.edges, undefined, mod.setRequiredEdge?.bind(mod));
  if (mod.setRequiredVertex) {
    for (const v of resolved.vertices) mod.setRequiredVertex(h.mesh, v + 1);
  }
}

/**
 * MMG's multi-material split flags. The binding exports no MMG5_MMAT_* constant,
 * so these are the raw enum values — established by probing the real wasm, not
 * read from the .d.ts: only 0 and 1 are accepted (anything else fails the call
 * by name), and a full run shows 1 produces the rmin/rplus pair while 0 leaves
 * the material's cells carrying their ORIGINAL ref.
 */
const MMAT_NOSPLIT = 0;
const MMAT_SPLIT = 1;

/** The cell family a level-set actually splits, per module. */
const DOMAIN_CAT: Record<MmgKind, Cat> = { mmg3d: "tets", mmgs: "tris", mmg2d: "tris" };

/** One material-map entry: an input ref and whether the level set may cut it. */
interface MatEntry {
  ref: number;
  split: number;
}

/**
 * Builds the multi-material map. MMG requires the WHOLE domain reference list —
 * a partial map or a count mismatch ends in MMG5_STRONGFAILURE after warning
 * "material N not found in table" (measured) — so every domain ref is always
 * mapped and `noSplit` only decides which entries are marked NoSplit.
 */
function resolveMaterials(
  s: Staged,
  model: MdpaModel,
  noSplit: EntitySelector[] | undefined
): { entries: MatEntry[]; warnings: string[]; error?: string } {
  const warnings: string[] = [];
  const domainCat = DOMAIN_CAT[s.kind];
  const domainRefs = [...s.refInfo.entries()]
    .filter(([, info]) => CAT_OF_TYPE[info.block.vtkCellType ?? -1] === domainCat)
    .map(([ref]) => ref)
    .sort((a, b) => a - b);
  if (domainRefs.length === 0) {
    return { entries: [], warnings, error: "No domain cells to preserve materials for." };
  }
  const isDomain = new Set(domainRefs);
  const uncut = new Set<number>();
  for (const sel of noSplit ?? []) {
    const refs = refsForSelector(s, model, sel).filter((r) => isDomain.has(r));
    if (refs.length === 0) {
      warnings.push(`No-split ${sel.kind} "${sel.target}" matched no domain cells and was skipped.`);
      continue;
    }
    for (const r of refs) uncut.add(r);
  }
  if (uncut.size === domainRefs.length) {
    return {
      entries: [],
      warnings,
      error: "Every material is marked no-split, so there is nothing to cut.",
    };
  }
  return {
    entries: domainRefs.map((ref) => ({ ref, split: uncut.has(ref) ? MMAT_NOSPLIT : MMAT_SPLIT })),
    warnings,
  };
}

/**
 * Resolves level-set base references. These are BOUNDARY references: a domain
 * ref passed here has no effect at all (measured), so a selector that resolves
 * only to domain cells warns rather than silently doing nothing.
 */
function resolveBaseRefs(
  s: Staged,
  model: MdpaModel,
  sels: EntitySelector[]
): { refs: number[]; warnings: string[] } {
  const warnings: string[] = [];
  const domainCat = DOMAIN_CAT[s.kind];
  const out = new Set<number>();
  for (const sel of sels) {
    const refs = refsForSelector(s, model, sel);
    if (refs.length === 0) {
      warnings.push(`Base reference ${sel.kind} "${sel.target}" matched nothing and was skipped.`);
      continue;
    }
    const boundary = refs.filter(
      (r) => CAT_OF_TYPE[s.refInfo.get(r)?.block.vtkCellType ?? -1] !== domainCat
    );
    if (boundary.length === 0) {
      warnings.push(
        `Base reference ${sel.kind} "${sel.target}" names only domain cells; base references must be boundary entities.`
      );
      continue;
    }
    for (const r of boundary) out.add(r);
  }
  return { refs: [...out].sort((a, b) => a - b), warnings };
}

interface LocalEntry {
  typ: number;
  ref: number;
  hmin: number;
  hmax: number;
  hausd: number;
}

/**
 * Resolves local-size overrides to (typ, ref) entries. Refs come from the
 * same dense signature table as `frozen`; typ follows the block's cell
 * family (this interface exposes no MMG5 constant for quads/prisms/edges,
 * so those refs are skipped with a warning).
 */
function resolveLocalSizes(
  mmg: Mmg,
  s: Staged,
  model: MdpaModel,
  localSizes: LocalSizeOverride[]
): { entries: LocalEntry[]; warnings: string[] } {
  const entries: LocalEntry[] = [];
  const warnings: string[] = [];
  const typOf = (ref: number): number | undefined => {
    const info = s.refInfo.get(ref);
    if (!info || info.block.vtkCellType === undefined) return undefined;
    if (info.block.vtkCellType === C.TETRA) return mmg.MMG5_Tetrahedron;
    if (info.block.vtkCellType === C.TRIANGLE) return mmg.MMG5_Triangle;
    return undefined;
  };
  for (const o of localSizes) {
    const refs = refsForSelector(s, model, o);
    if (refs.length === 0) {
      warnings.push(`Local size ${o.kind} "${o.target}" matched nothing and was skipped.`);
      continue;
    }
    for (const ref of refs) {
      const typ = typOf(ref);
      if (typ === undefined) {
        warnings.push(`Local sizes skipped for ref ${ref}: only tetrahedral/triangle refs are supported.`);
        continue;
      }
      entries.push({ typ, ref, hmin: o.hmin, hmax: o.hmax, hausd: o.hausd });
    }
  }
  return { entries, warnings };
}

// --- anisotropic metric ------------------------------------------------------------

/**
 * Builds the per-vertex tensor metric for `aniso` mode: differentiates
 * `variable` twice inline (hessianFieldModel), then assembles one PD tensor
 * per staged vertex via metricFromHessian. A non-finite Hessian row keeps the
 * vertex's current local edge size (isotropic fallback, counted). Returns an
 * `error` string instead of throwing so the op fails fast with a message.
 */
async function anisoTensorMetric(
  s: Staged,
  model: MdpaModel,
  params: RemeshParams,
  kernel?: RemeshStageKernel
): Promise<{ sols: Float64Array; hmin: number; hmax: number; warnings: string[] } | { error: string }> {
  const variable = params.variable?.trim() ?? "";
  if (!variable) return { error: "Anisotropic remesh needs a nodal field variable." };
  let hess: Awaited<ReturnType<typeof hessianFieldModel>>;
  try {
    hess = await hessianFieldModel(model, { variable, method: params.method });
  } catch (err) {
    return { error: err instanceof Error ? err.message : String(err) };
  }
  const field = hess.model.fields.find((f) => f.kind === "Nodal" && f.variable === hess.output);
  if (!field) return { error: `Hessian of "${variable}" produced no field.` };
  const warnings: string[] = [];
  if (hess.numSkipped > 0) {
    warnings.push(`${hess.numSkipped} node(s) came back NaN from the Hessian and keep their current size.`);
  }
  const local = localEdgeSizes(s, kernel);
  let mean = 0;
  for (let i = 0; i < local.length; i++) mean += local[i];
  mean = local.length > 0 ? mean / local.length : 1;
  const hmin = params.hmin ?? mean * 0.25;
  const hmax = params.hmax ?? mean * 2;
  const rowOf = new Map<number, number>();
  for (let i = 0; i < field.ids.length; i++) rowOf.set(field.ids[i], i);
  const sols = new Float64Array(s.np * 6);
  let fallbacks = 0;
  const tmp = new Float64Array(9);
  for (let i = 0; i < s.np; i++) {
    const row = rowOf.get(s.origIds[i]);
    let ok = row !== undefined;
    if (ok) {
      for (let k = 0; k < 9; k++) {
        const v = field.values[row! * field.components + k];
        tmp[k] = v;
        if (!Number.isFinite(v)) ok = false;
      }
    }
    if (ok) {
      sols.set(metricFromHessian(tmp, hmin, hmax), i * 6);
    } else {
      const h = local[i] > 0 ? local[i] : mean;
      const m = 1 / (h * h);
      sols.set([m, 0, 0, m, 0, m], i * 6);
      fallbacks++;
    }
  }
  if (fallbacks > 0) {
    warnings.push(`${fallbacks} node(s) with no usable Hessian kept their current size.`);
  }
  return { sols, hmin, hmax, warnings };
}

/**
 * Per-vertex tensor metric for `wall` mode: the distance field `variable` and
 * its gradient (computed inline) give each vertex a wall direction and a
 * distance, and `metricFromWall` turns those into a stretched metric. A vertex
 * with no value for either keeps its current local size.
 */
async function wallTensorMetric(
  s: Staged,
  model: MdpaModel,
  params: RemeshParams,
  cap?: Float64Array,
  kernel?: RemeshStageKernel
): Promise<{ sols: Float64Array; warnings: string[] } | { error: string }> {
  const variable = params.variable?.trim() ?? "";
  if (!variable) return { error: "A wall-layer remesh needs a nodal distance field." };
  const first = params.firstHeight;
  if (!(typeof first === "number" && first > 0)) return { error: "A wall-layer remesh needs a first height above zero." };
  const dist = model.fields.find((f) => f.kind === "Nodal" && f.variable === variable);
  if (!dist || dist.components !== 1) return { error: `"${variable}" is not a scalar nodal field.` };
  let grad: Awaited<ReturnType<typeof gradientFieldModel>>;
  try {
    grad = await gradientFieldModel(model, { variable, method: params.method });
  } catch (err) {
    return { error: err instanceof Error ? err.message : String(err) };
  }
  const gradField = grad.model.fields.find((f) => f.kind === "Nodal" && f.variable === grad.output);
  if (!gradField || gradField.components !== 3) return { error: `Gradient of "${variable}" produced no usable field.` };
  const local = localEdgeSizes(s, kernel);
  let mean = 0;
  for (let i = 0; i < local.length; i++) mean += local[i];
  mean = local.length > 0 ? mean / local.length : 1;
  const hmax = params.hmax ?? mean * 4;
  const spec: WallLayerSpec = {
    firstHeight: first,
    growth: params.growth,
    tangentialSize: params.tangentialSize,
    tangentialGrowth: params.tangentialGrowth,
    maxAspect: params.maxAspect,
    hmax,
  };
  const dRow = new Map<number, number>();
  for (let i = 0; i < dist.ids.length; i++) dRow.set(dist.ids[i], i);
  const gRow = new Map<number, number>();
  for (let i = 0; i < gradField.ids.length; i++) gRow.set(gradField.ids[i], i);
  const sols = new Float64Array(s.np * 6);
  let fallbacks = 0;
  const g = new Float64Array(3);
  for (let i = 0; i < s.np; i++) {
    const id = s.origIds[i];
    const di = dRow.get(id);
    const gi = gRow.get(id);
    const dv = di === undefined ? NaN : dist.values[di];
    if (di !== undefined && gi !== undefined && Number.isFinite(dv)) {
      for (let k = 0; k < 3; k++) g[k] = gradField.values[gi * 3 + k];
      sols.set(metricFromWall(g, dv, spec, cap ? cap[i] : undefined), i * 6);
    } else {
      const h = local[i] > 0 ? local[i] : mean;
      const m = 1 / (h * h);
      sols.set([m, 0, 0, m, 0, m], i * 6);
      fallbacks++;
    }
  }
  const warnings: string[] = [];
  if (fallbacks > 0) warnings.push(`${fallbacks} node(s) with no distance value kept their current size.`);
  if (grad.numSkipped > 0) warnings.push(`${grad.numSkipped} boundary cell(s) have no gradient; their nodes use the other cells' wall direction.`);
  return { sols, warnings };
}

// --- run + harvest ----------------------------------------------------------------

export interface Harvest {
  np: number;
  coords: Float64Array; // xyz per vertex
  cats: Partial<Record<Cat, { conn: Int32Array; refs: Int32Array }>>;
}

/**
 * Describes the staged mesh to the selected MMG module, applies parameters,
 * runs `entry` and harvests the result. Frees the MMG structures in all cases.
 */
async function runMmg(
  s: Staged,
  applyParams: (mmg: Mmg, mod: MmgAny, h: MmgHandles) => void,
  entry: (mod: MmgAny, h: MmgHandles) => number,
  needLevelset: boolean,
  onProgress?: MmgProgress
): Promise<{ harvest: Harvest; lowFailure: boolean }> {
  const mmg = await getMmg();
  const mod = mmg[s.kind] as unknown as MmgAny;
  const h = mod.init(needLevelset ? { levelset: true } : undefined);
  if (onProgress) {
    printListener = (line) => {
      const msg = progressLine(line);
      if (msg) onProgress(msg);
    };
  }
  try {
    const nt = s.cats.tris.refs.length;
    const na = s.cats.edges.refs.length;
    const nquad = s.cats.quads.refs.length;
    if (s.kind === "mmg3d") {
      mod.setMeshSize(h.mesh, s.np, s.cats.tets.refs.length, s.cats.prisms.refs.length, nt, nquad, na);
      mod.setVertices(h.mesh, s.coords, null);
      mod.setTetrahedra(h.mesh, s.cats.tets.conn, s.cats.tets.refs);
      if (s.cats.prisms.refs.length) mod.setPrisms(h.mesh, s.cats.prisms.conn, s.cats.prisms.refs);
      if (nt) mod.setTriangles(h.mesh, s.cats.tris.conn, s.cats.tris.refs);
      if (nquad) mod.setQuadrilaterals(h.mesh, s.cats.quads.conn, s.cats.quads.refs);
      if (na) mod.setEdges(h.mesh, s.cats.edges.conn, s.cats.edges.refs);
    } else if (s.kind === "mmgs") {
      mod.setMeshSize(h.mesh, s.np, nt, na);
      mod.setVertices(h.mesh, s.coords, null);
      mod.setTriangles(h.mesh, s.cats.tris.conn, s.cats.tris.refs);
      if (na) mod.setEdges(h.mesh, s.cats.edges.conn, s.cats.edges.refs);
    } else {
      mod.setMeshSize(h.mesh, s.np, nt, nquad, na);
      const xy = new Float64Array(s.np * 2);
      for (let i = 0; i < s.np; i++) {
        xy[i * 2] = s.coords[i * 3];
        xy[i * 2 + 1] = s.coords[i * 3 + 1];
      }
      mod.setVertices(h.mesh, xy, null);
      if (nt) mod.setTriangles(h.mesh, s.cats.tris.conn, s.cats.tris.refs);
      if (nquad) mod.setQuadrilaterals(h.mesh, s.cats.quads.conn, s.cats.quads.refs);
      if (na) mod.setEdges(h.mesh, s.cats.edges.conn, s.cats.edges.refs);
    }
    // Verbose output feeds the progress UI; silent otherwise.
    mod.setIparameter(h.mesh, h.met, mod.IPARAM_verbose, onProgress ? 3 : -1);
    applyParams(mmg, mod, h);

    onProgress?.(`Running ${s.kind} on ${fmt(s.np)} nodes…`);
    const code = entry(mod, h);
    onProgress?.("Collecting the remeshed model…");
    const lowFailure = code === mmg.MMG5_LOWFAILURE;
    if (code !== mmg.MMG5_SUCCESS && !lowFailure) {
      throw new Error(`MMG could not complete the operation (return code ${code}).`);
    }
    // A failed/aborted MMG run can leave the structure without a usable mesh;
    // harvesting it would surface as cryptic getter errors.
    const checkNp = (np: unknown): number => {
      if (typeof np !== "number" || !Number.isFinite(np) || np <= 0) {
        throw new Error("MMG returned an empty mesh.");
      }
      return np;
    };

    const harvest: Harvest = { np: 0, coords: new Float64Array(0), cats: {} };
    if (s.kind === "mmg3d") {
      const size = mod.getMeshSize(h.mesh) as { np: number; ne: number; nprism: number; nt: number; nquad: number; na: number };
      checkNp(size.np);
      harvest.np = size.np;
      harvest.coords = mod.getVertices(h.mesh, size.np).vertices;
      if (size.ne) harvest.cats.tets = pick(mod.getTetrahedra(h.mesh, size.ne), "tetra");
      if (size.nprism) harvest.cats.prisms = pick(mod.getPrisms(h.mesh, size.nprism), "prisms");
      if (size.nt) harvest.cats.tris = pick(mod.getTriangles(h.mesh, size.nt), "tria");
      if (size.nquad) harvest.cats.quads = pick(mod.getQuadrilaterals(h.mesh, size.nquad), "quads");
      if (size.na) harvest.cats.edges = pick(mod.getEdges(h.mesh, size.na), "edges");
    } else if (s.kind === "mmgs") {
      const size = mod.getMeshSize(h.mesh) as { np: number; nt: number; na: number };
      checkNp(size.np);
      harvest.np = size.np;
      harvest.coords = mod.getVertices(h.mesh, size.np).vertices;
      if (size.nt) harvest.cats.tris = pick(mod.getTriangles(h.mesh, size.nt), "tria");
      if (size.na) harvest.cats.edges = pick(mod.getEdges(h.mesh, size.na), "edges");
    } else {
      const size = mod.getMeshSize(h.mesh) as { np: number; nt: number; nquad: number; na: number };
      checkNp(size.np);
      harvest.np = size.np;
      const xy = mod.getVertices(h.mesh, size.np).vertices;
      const xyz = new Float64Array(size.np * 3);
      for (let i = 0; i < size.np; i++) {
        xyz[i * 3] = xy[i * 2];
        xyz[i * 3 + 1] = xy[i * 2 + 1];
        xyz[i * 3 + 2] = s.z0;
      }
      harvest.coords = xyz;
      if (size.nt) harvest.cats.tris = pick(mod.getTriangles(h.mesh, size.nt), "tria");
      if (size.nquad) harvest.cats.quads = pick(mod.getQuadrilaterals(h.mesh, size.nquad), "quadra");
      if (size.na) harvest.cats.edges = pick(mod.getEdges(h.mesh, size.na), "edges");
    }
    return { harvest, lowFailure };
  } finally {
    printListener = undefined;
    mod.free(h);
  }
}

/**
 * The three module namespaces share the call shapes used here but differ in
 * arity (setMeshSize) and getter result keys, so this file talks to them
 * through one loose signature instead of three near-identical branches.
 */
interface MmgAny {
  init(options?: { levelset?: boolean }): MmgHandles;
  free(h: MmgHandles): void;
  setMeshSize(...args: number[]): void;
  setVertices(mesh: number, v: Float64Array, refs: null): void;
  setTetrahedra(mesh: number, t: number[] | Int32Array, refs: number[] | Int32Array): void;
  setPrisms(mesh: number, p: number[] | Int32Array, refs: number[] | Int32Array): void;
  setTriangles(mesh: number, t: number[] | Int32Array, refs: number[] | Int32Array): void;
  setQuadrilaterals(mesh: number, q: number[] | Int32Array, refs: number[] | Int32Array): void;
  setEdges(mesh: number, e: number[] | Int32Array, refs: number[] | Int32Array): void;
  setSolSize(mesh: number, sol: number, typEntity: number, np: number, typSol: number): void;
  setScalarSols(sol: number, s: Float64Array): void;
  setTensorSols(sol: number, sols: Float64Array): void;
  setRequiredVertex(mesh: number, k: number): void;
  setRequiredEdge(mesh: number, k: number): void;
  setRequiredTriangle?(mesh: number, k: number): void;
  setRequiredTriangles?(mesh: number, reqIdx: number[] | Int32Array, nreq: number): void;
  setRequiredTetrahedron?(mesh: number, k: number): void;
  setRequiredTetrahedra?(mesh: number, reqIdx: number[] | Int32Array, nreq: number): void;
  setLocalParameter?(mesh: number, sol: number, typ: number, ref: number, hmin: number, hmax: number, hausd: number): void;
  setMultiMat?(mesh: number, sol: number, ref: number, split: number, rmin: number, rplus: number): void;
  setLsBaseReference?(mesh: number, sol: number, br: number): void;
  setIparameter(mesh: number, sol: number, param: number, value: number): void;
  setDparameter(mesh: number, sol: number, param: number, value: number): void;
  remesh(mesh: number, met: number): number;
  levelset(mesh: number, sol: number, met: number): number;
  getMeshSize(mesh: number): Record<string, number>;
  getVertices(mesh: number, np: number): { vertices: Float64Array };
  getTetrahedra(mesh: number, ne: number): { tetra: Int32Array; refs: Int32Array };
  getPrisms(mesh: number, n: number): { prisms: Int32Array; refs: Int32Array };
  getTriangles(mesh: number, nt: number): { tria: Int32Array; refs: Int32Array };
  getQuadrilaterals(mesh: number, n: number): { quads?: Int32Array; quadra?: Int32Array; refs: Int32Array };
  getEdges(mesh: number, na: number): { edges: Int32Array; refs: Int32Array };
  readonly IPARAM_verbose: number;
  readonly IPARAM_optim: number;
  readonly IPARAM_angle: number;
  readonly IPARAM_nosurf: number;
  readonly IPARAM_noinsert: number;
  readonly IPARAM_noswap: number;
  readonly IPARAM_nomove: number;
  readonly IPARAM_iso: number;
  readonly IPARAM_isosurf?: number;
  readonly IPARAM_isoref: number;
  readonly IPARAM_anisosize: number;
  readonly IPARAM_numberOfLocalParam: number;
  readonly IPARAM_numberOfMat: number;
  readonly IPARAM_numberOfLSBaseReferences: number;
  readonly DPARAM_hmin: number;
  readonly DPARAM_hmax: number;
  readonly DPARAM_hausd: number;
  readonly DPARAM_hgrad: number;
  readonly DPARAM_hsiz: number;
  readonly DPARAM_ls: number;
  readonly DPARAM_angleDetection: number;
  readonly DPARAM_rmc: number;
}

function pick(
  res: Record<string, Int32Array | unknown>,
  key: string
): { conn: Int32Array; refs: Int32Array } {
  return { conn: res[key] as Int32Array, refs: (res.refs as Int32Array) ?? new Int32Array(0) };
}

// --- model rebuild ---------------------------------------------------------------

const CAT_TYPE: Record<Cat, number> = {
  tets: C.TETRA,
  tris: C.TRIANGLE,
  quads: C.QUAD,
  edges: C.LINE,
  prisms: C.WEDGE,
};

/** Kratos-ish family word for MMG-created blocks. */
const CAT_WORD: Record<Cat, string> = {
  tets: "Tetrahedra",
  tris: "Triangle",
  quads: "Quadrilateral",
  edges: "Line",
  prisms: "Prism",
};

/**
 * Regroups the harvested cells into EntityBlocks / SubModelParts using the ref
 * table. Cells with refs MMG created itself (level-set interfaces and domain
 * splits) become new blocks; ref-0 surface/edge cells are MMG's internal
 * boundary representation and are kept only when the input had none of that
 * kind (never for plain remeshing of a volume whose boundary wasn't modelled).
 */
/** Where a multi-material output ref came from: its input material and its side. */
export interface SideInfo {
  info: RefInfo;
  side: "Inside" | "Outside";
}

export function rebuildModelTs(
  model: MdpaModel,
  s: Staged,
  harvest: Harvest,
  isoref: number | undefined,
  sides?: Map<number, SideInfo>
): { model: MdpaModel; counts: Record<Cat, number> } {
  const coords = new Float32Array(harvest.np * 3);
  coords.set(harvest.coords.subarray(0, harvest.np * 3));

  interface OutBlock {
    kind: EntityKind;
    name: string;
    vtkCellType: number;
    stride: number;
    entityIds: number[];
    connectivity: number[];
    order: number;
  }
  const byOriginal = new Map<EntityBlock, OutBlock>();
  const byNewRef = new Map<string, OutBlock>();
  const nextId: Record<EntityKind, number> = { Elements: 1, Conditions: 1, Geometries: 1 };
  const pathEntities = new Map<string, Record<EntityKind, number[]>>();
  const pathNodes = new Map<string, Set<number>>();
  // Multi-material side membership. It cannot ride pathEntities (that rebuilds
  // SURVIVING parts) nor the byNewRef loop below (preserved cells land in
  // byOriginal and never reach it), so it is accumulated here and emitted as
  // two extra parts alongside the ls-created ones.
  const sideMembers: Record<"Inside" | "Outside", { id: number; kind: EntityKind; cell: number; cat: Cat }[]> = {
    Inside: [],
    Outside: [],
  };
  const counts: Record<Cat, number> = { tets: 0, tris: 0, quads: 0, edges: 0, prisms: 0 };
  const hasVolume = harvest.cats.tets !== undefined || harvest.cats.prisms !== undefined;

  const catOrder: Cat[] = ["tets", "prisms", "tris", "quads", "edges"];
  let orderCounter = model.blocks.length;
  for (const cat of catOrder) {
    const data = harvest.cats[cat];
    if (!data) continue;
    const stride = CAT_STRIDE[cat];
    const count = data.refs.length;
    for (let c = 0; c < count; c++) {
      const ref = data.refs[c];
      // With setMultiMat the domain cells come back on the allocated rmin/rplus
      // bands rather than on their input ref, so the side map is consulted
      // first; everything else (the cell-family check below, ref 0, the
      // interface) behaves exactly as it does without multi-material mode.
      const sideOf = sides?.get(ref);
      const rawInfo = sideOf?.info ?? s.refInfo.get(ref);
      // MMG tags its internally-created boundary faces/edges with the adjacent
      // domain cell's ref, so a tagged ref only identifies an input block when
      // the cell family still matches; ref 0 is always internal boundary.
      const info =
        rawInfo && CAT_TYPE[cat] === rawInfo.block.vtkCellType ? rawInfo : undefined;
      const isDomainCat = cat === "tets" || cat === "prisms";
      let out: OutBlock;
      if (info) {
        let blk = byOriginal.get(info.block);
        if (!blk) {
          blk = {
            kind: info.block.kind,
            name: info.block.name,
            vtkCellType: CAT_TYPE[cat],
            stride,
            entityIds: [],
            connectivity: [],
            order: model.blocks.indexOf(info.block),
          };
          byOriginal.set(info.block, blk);
        }
        out = blk;
      } else {
        if (!isDomainCat && (ref === 0 || rawInfo)) continue; // internal boundary
        const key = `${cat}:${ref}`;
        let blk = byNewRef.get(key);
        if (!blk) {
          let name = `MMG_${CAT_WORD[cat]}_${ref}`;
          if (ref === isoref) {
            // The interface family depends on the module: triangles for
            // mmg3d/mmgs volumes+surfaces, edges for planar mmg2d.
            name = cat === "edges" && s.kind !== "mmg2d" ? "MMG_Interface_Edges" : "MMG_Interface";
          } else if (isoref !== undefined && isDomainCat) {
            name = ref === 2 ? "MMG_Domain_Inside" : ref === 3 ? "MMG_Domain_Outside" : name;
          } else if (isoref !== undefined && (ref === 2 || ref === 3) && !hasVolume) {
            // mmgs/mmg2d level-sets split the surface cells themselves.
            name = ref === 2 ? "MMG_Domain_Inside" : "MMG_Domain_Outside";
          }
          blk = {
            kind: !isDomainCat && hasVolume ? "Conditions" : "Elements",
            name,
            vtkCellType: CAT_TYPE[cat],
            stride,
            entityIds: [],
            connectivity: [],
            order: orderCounter++,
          };
          byNewRef.set(key, blk);
        }
        out = blk;
      }
      const id = nextId[out.kind]++;
      out.entityIds.push(id);
      for (let k = 0; k < stride; k++) out.connectivity.push(data.conn[c * stride + k]);
      counts[cat]++;
      if (info && sideOf) sideMembers[sideOf.side].push({ id, kind: out.kind, cell: c, cat });
      if (info && info.smpPaths.length) {
        for (const p of info.smpPaths) {
          let ents = pathEntities.get(p);
          if (!ents) {
            ents = { Elements: [], Conditions: [], Geometries: [] };
            pathEntities.set(p, ents);
          }
          ents[out.kind].push(id);
          let nodes = pathNodes.get(p);
          if (!nodes) {
            nodes = new Set();
            pathNodes.set(p, nodes);
          }
          for (let k = 0; k < stride; k++) nodes.add(data.conn[c * stride + k]);
        }
      }
    }
  }

  const blocks: EntityBlock[] = [...byOriginal.values(), ...byNewRef.values()]
    .sort((a, b) => a.order - b.order)
    .filter((b) => b.entityIds.length > 0)
    .map((b) => ({
      kind: b.kind,
      name: b.name,
      vtkCellType: b.vtkCellType,
      count: b.entityIds.length,
      stride: b.stride,
      entityIds: Int32Array.from(b.entityIds),
      connectivity: Int32Array.from(b.connectivity),
    }));

  // Rebuild the SubModelPart tree. EVERY part is kept, even one that owns no
  // entities (a contact/interface group the model declares but leaves empty, or
  // a pure container): the tree is the user's structure and pruning it silently
  // renames the paths a solver's ProjectParameters refers to. Node lists come
  // from cell connectivity.
  const rebuildParts = (parts: SubModelPart[]): SubModelPart[] => {
    const out: SubModelPart[] = [];
    for (const part of parts) {
      const children = rebuildParts(part.children);
      const ents = pathEntities.get(part.path);
      const nodes = pathNodes.get(part.path);
      out.push({
        name: part.name,
        path: part.path,
        nodeIds: nodes ? Int32Array.from([...nodes].sort((a, b) => a - b)) : new Int32Array(0),
        elementIds: Int32Array.from(ents?.Elements ?? []),
        conditionIds: Int32Array.from(ents?.Conditions ?? []),
        geometryIds: Int32Array.from(ents?.Geometries ?? []),
        constraintIds: new Int32Array(0),
        children,
      });
    }
    return out;
  };

  const survivors = rebuildParts(model.subModelParts);

  // A level-set additionally exposes every region it created (domains +
  // interface) as a top-level SubModelPart, so the split can be addressed like
  // any other model part: exported/deleted from the outline and written to the
  // .mdpa as a real `Begin SubModelPart` block. Names are de-duplicated against
  // surviving parts (a repeated level-set would otherwise recreate a path that
  // an earlier run's part still occupies).
  const mmgParts: SubModelPart[] = [];
  if (isoref !== undefined) {
    const taken = new Set(survivors.map((p) => p.path));
    // Multi-material sides first, so they claim the unsuffixed names.
    for (const side of ["Inside", "Outside"] as const) {
      const members = sideMembers[side];
      if (members.length === 0) continue;
      let path = `MMG_Domain_${side}`;
      for (let n = 2; taken.has(path); n++) path = `MMG_Domain_${side}_${n}`;
      taken.add(path);
      const ids: Record<EntityKind, number[]> = { Elements: [], Conditions: [], Geometries: [] };
      const nodes = new Set<number>();
      for (const m of members) {
        ids[m.kind].push(m.id);
        const stride = CAT_STRIDE[m.cat];
        const data = harvest.cats[m.cat]!;
        for (let k = 0; k < stride; k++) nodes.add(data.conn[m.cell * stride + k]);
      }
      mmgParts.push({
        name: path,
        path,
        nodeIds: Int32Array.from([...nodes].sort((a, b) => a - b)),
        elementIds: Int32Array.from(ids.Elements),
        conditionIds: Int32Array.from(ids.Conditions),
        geometryIds: Int32Array.from(ids.Geometries),
        constraintIds: new Int32Array(0),
        children: [],
      });
    }
    const byName = new Map<string, SubModelPart>();
    for (const blk of byNewRef.values()) {
      if (blk.entityIds.length === 0) continue;
      let part = byName.get(blk.name);
      if (!part) {
        let path = blk.name;
        for (let n = 2; taken.has(path); n++) path = `${blk.name}_${n}`;
        taken.add(path);
        part = {
          name: path,
          path,
          nodeIds: new Int32Array(0),
          elementIds: new Int32Array(0),
          conditionIds: new Int32Array(0),
          geometryIds: new Int32Array(0),
          constraintIds: new Int32Array(0),
          children: [],
        };
        byName.set(blk.name, part);
        mmgParts.push(part);
      }
      const key = blk.kind === "Conditions" ? "conditionIds" : "elementIds";
      part[key] = Int32Array.from([...part[key], ...blk.entityIds]);
      const nodes = new Set(part.nodeIds);
      for (const n of blk.connectivity) nodes.add(n);
      part.nodeIds = Int32Array.from([...nodes].sort((a, b) => a - b));
    }
  }

  const rebuilt = finalizeModel({
    nodeCount: harvest.np,
    coords,
    blocks,
    fields: [],
    // Specs, not values: the mapped model recomputes every global from its
    // own fields on read (see globalReduce.ts), so carrying them here is
    // always fresh — unlike the fields themselves, which need remapping.
    globals: model.globals,
    diagnostics: [],
    subModelParts: [...survivors, ...mmgParts],
  });
  return { model: rebuilt, counts };
}

export function rebuildModel(
  model: MdpaModel,
  s: Staged,
  harvest: Harvest,
  isoref?: number,
  sides?: Map<number, SideInfo>,
  kernel?: { rebuildModel?: RemeshRebuildKernel["rebuildModel"] }
): { model: MdpaModel; counts: Record<Cat, number> } {
  if (!kernel?.rebuildModel) return rebuildModelTs(model, s, harvest, isoref, sides);
  return kernel.rebuildModel(model, s, harvest, isoref, sides);
}

// --- shared parameter application ---------------------------------------------

function applyCommonParams(
  mod: MmgAny,
  h: MmgHandles,
  p: RemeshCommonParams,
  defaultHausd?: number
): void {
  if (p.hmin !== undefined) mod.setDparameter(h.mesh, h.met, mod.DPARAM_hmin, p.hmin);
  if (p.hmax !== undefined) mod.setDparameter(h.mesh, h.met, mod.DPARAM_hmax, p.hmax);
  const hausd = p.hausd ?? defaultHausd;
  if (hausd !== undefined) mod.setDparameter(h.mesh, h.met, mod.DPARAM_hausd, hausd);
  if (p.hgrad !== undefined) mod.setDparameter(h.mesh, h.met, mod.DPARAM_hgrad, p.hgrad);
}

/**
 * MMG's built-in hausd default is ABSOLUTE (0.01): on a domain hundreds of
 * units wide it demands micron-scale interface resolution and the run explodes
 * (the bunny box level-set ran for minutes and then failed). When the user
 * gives no hausd, scale it to the mesh instead: 0.5% of the bounding-box
 * diagonal keeps runs interactive (bunny: 23 s / 3× growth vs 69 s / 10× at
 * 0.1%); tighten hausd in the Advanced form for higher geometric fidelity.
 */
function relativeHausd(model: MdpaModel): number | undefined {
  const { min, max } = model.bounds;
  const diag = Math.hypot(max[0] - min[0], max[1] - min[1], max[2] - min[2]);
  return diag > 0 ? diag * 0.005 : undefined;
}

const fmt = (n: number) => n.toLocaleString("en-US");

function statsMessage(
  verb: string,
  kind: MmgKind,
  model: MdpaModel,
  before: Record<Cat, number>,
  result: { model: MdpaModel; counts: Record<Cat, number> },
  extra: string[]
): string {
  const parts = [`${fmt(model.nodeCount)} → ${fmt(result.model.nodeCount)} nodes`];
  if (before.tets || result.counts.tets) {
    parts.push(`${fmt(before.tets)} → ${fmt(result.counts.tets)} tetrahedra`);
  }
  if (before.tris || result.counts.tris) {
    parts.push(`${fmt(before.tris)} → ${fmt(result.counts.tris)} triangles`);
  }
  const tail = extra.length ? ` ${extra.join(" ")}` : "";
  return `${verb} (${kind}): ${parts.join(", ")}.${tail}`;
}

function stagedCounts(s: Staged): Record<Cat, number> {
  return {
    tets: s.cats.tets.refs.length,
    tris: s.cats.tris.refs.length,
    quads: s.cats.quads.refs.length,
    edges: s.cats.edges.refs.length,
    prisms: s.cats.prisms.refs.length,
  };
}

function fieldWarning(model: MdpaModel): string[] {
  const out: string[] = [];
  // NOTE: data fields are NOT reported here. The harvested model carries
  // `fields: []`, but `operations.ts` maps the pre-remesh fields onto it right
  // after (remeshFields.ts) and reports their fate itself — claiming a drop
  // here would contradict the "Mapped …" sentence that follows in production.
  // Direct remeshModel callers (tests) see fields: [] with no field message.
  // MMG renumbers every node and every entity, so a constraint's master/slave
  // columns and its own id both lose their referents. There is nothing to
  // maintain them against, and carrying them would produce a file naming nodes
  // the output does not contain — so they go, and the run says so rather than
  // letting a Save discover it later.
  const { linear, raw } = countConstraints(model.constraints);
  if (linear + raw > 0) {
    out.push(
      `${linear + raw} constraint(s) were dropped: MMG renumbers every node, so their ` +
        `master/slave columns have no referent in the output.`
    );
  }
  return out;
}

// --- entry points ----------------------------------------------------------------

/** Isotropic remesh / optimization of the whole model through MMG. */
export async function remeshModel(
  model: MdpaModel,
  params: RemeshParams,
  onProgress?: MmgProgress,
  kernel?: RemeshModelKernel
): Promise<RemeshResult> {
  onProgress?.("Preparing the MMG input mesh…");
  const staged = stageModel(model, params.module ?? "auto", 1, kernel);
  if (typeof staged === "string") return { model, noop: true, message: staged };

  // Compute the expression-driven metric up front so a bad formula fails fast
  // (before MMG is even set up) rather than surfacing as an opaque MMG error.
  let exprSizes: Float64Array | undefined;
  const exprWarnings: string[] = [];
  if (params.mode === "expr") {
    try {
      const r = await expressionSizes(staged, model, params, kernel);
      exprSizes = r.sizes;
      exprWarnings.push(...r.warnings);
    } catch (err) {
      return {
        model,
        noop: true,
        message: `Invalid sizing expression: ${err instanceof Error ? err.message : String(err)}`,
      };
    }
  }

  // Same fail-fast shape for the anisotropic tensor metric (needs the Hessian,
  // which is itself a wasm call that can reject a bad variable).
  let aniso: { sols: Float64Array; warnings: string[] } | undefined;
  if (params.mode === "aniso") {
    if (staged.kind === "mmg2d") {
      return {
        model,
        noop: true,
        message: "Anisotropic remesh needs a 3D (mmg3d) or surface (mmgs) mesh — the planar tensor layout is not supported.",
      };
    }
    const r = await anisoTensorMetric(staged, model, params, kernel);
    if ("error" in r) {
      return { model, noop: true, message: r.error };
    }
    aniso = r;
    exprWarnings.push(...r.warnings);
  }

  if (params.mode === "wall") {
    if (staged.kind === "mmg2d") {
      return {
        model,
        noop: true,
        message: "A wall-layer remesh needs a 3D (mmg3d) or surface (mmgs) mesh — the planar tensor layout is not supported.",
      };
    }
    // An optional size formula (coordinates, existing fields) caps the layer
    // sizes, so a refined region such as a wake survives the metric.
    let cap: Float64Array | undefined;
    if (params.sizeExpr) {
      try {
        const c = await expressionSizes(staged, model, params, kernel);
        cap = c.sizes;
        exprWarnings.push(...c.warnings);
      } catch (err) {
        return { model, noop: true, message: `Invalid sizing expression: ${err instanceof Error ? err.message : String(err)}` };
      }
    }
    const r = await wallTensorMetric(staged, model, params, cap, kernel);
    if ("error" in r) return { model, noop: true, message: r.error };
    aniso = r;
    exprWarnings.push(...r.warnings);
  }

  const extraSetupWarnings: string[] = [];
  let frozenNote = "";
  let localNote = "";
  const apply = (mmg: Mmg, mod: MmgAny, h: MmgHandles) => {
    applyCommonParams(mod, h, params, relativeHausd(model));
    if (params.angleDetection !== undefined) {
      if (params.angleDetection <= 0) {
        mod.setIparameter(h.mesh, h.met, mod.IPARAM_angle, 0);
      } else {
        mod.setDparameter(h.mesh, h.met, mod.DPARAM_angleDetection, params.angleDetection);
      }
    }
    if (params.nosurf) mod.setIparameter(h.mesh, h.met, mod.IPARAM_nosurf, 1);
    if (params.noinsert) mod.setIparameter(h.mesh, h.met, mod.IPARAM_noinsert, 1);
    if (params.noswap) mod.setIparameter(h.mesh, h.met, mod.IPARAM_noswap, 1);
    if (params.nomove) mod.setIparameter(h.mesh, h.met, mod.IPARAM_nomove, 1);
    if (params.mode === "optimize") {
      mod.setIparameter(h.mesh, h.met, mod.IPARAM_optim, 1);
    } else if (params.mode === "hsiz") {
      mod.setDparameter(h.mesh, h.met, mod.DPARAM_hsiz, params.hsiz ?? 1);
    } else if (params.mode === "expr") {
      mod.setSolSize(h.mesh, h.met, mmg.MMG5_Vertex, staged.np, mmg.MMG5_Scalar);
      mod.setScalarSols(h.met, exprSizes ?? localEdgeSizes(staged, kernel));
    } else if ((params.mode === "aniso" || params.mode === "wall") && aniso) {
      if (!mod.setTensorSols) throw new Error("This MMG module has no tensor-metric entry point.");
      mod.setIparameter(h.mesh, h.met, mod.IPARAM_anisosize, 1);
      mod.setSolSize(h.mesh, h.met, mmg.MMG5_Vertex, staged.np, mmg.MMG5_Tensor);
      mod.setTensorSols(h.met, aniso.sols);
    } else {
      const factor = params.factor ?? 1;
      const sizes = localEdgeSizes(staged, kernel);
      for (let i = 0; i < sizes.length; i++) sizes[i] *= factor;
      mod.setSolSize(h.mesh, h.met, mmg.MMG5_Vertex, staged.np, mmg.MMG5_Scalar);
      mod.setScalarSols(h.met, sizes);
    }
    if (params.frozen && params.frozen.length > 0) {
      const r = resolveFrozen(staged, model, params.frozen);
      extraSetupWarnings.push(...r.warnings);
      applyFrozen(mod, h, r);
      const n = r.cells.tets.length + r.cells.tris.length + r.cells.edges.length + r.vertices.length;
      if (n > 0) frozenNote = ` Froze ${n} entit${n === 1 ? "y" : "ies"}.`;
    }
    if (params.localSizes && params.localSizes.length > 0) {
      const r = resolveLocalSizes(mmg, staged, model, params.localSizes);
      extraSetupWarnings.push(...r.warnings);
      if (r.entries.length > 0 && mod.setLocalParameter) {
        mod.setIparameter(h.mesh, h.met, mod.IPARAM_numberOfLocalParam, r.entries.length);
        for (const e of r.entries) {
          mod.setLocalParameter(h.mesh, h.met, e.typ, e.ref, e.hmin, e.hmax, e.hausd);
        }
        localNote = ` ${r.entries.length} local size bound(s) applied.`;
      }
    }
  };

  try {
    const { harvest, lowFailure } = await runMmg(
      staged,
      apply,
      (mod, h) => mod.remesh(h.mesh, h.met),
      false,
      onProgress
    );
    const result = rebuildModel(model, staged, harvest, undefined, undefined, kernel);
    const verb = params.mode === "aniso" ? "Remeshed (anisotropic)" : params.mode === "wall" ? "Remeshed (wall layer)" : "Remeshed";
    const extra = [...staged.warnings, ...exprWarnings, ...extraSetupWarnings, ...fieldWarning(model)];
    if (lowFailure) extra.push("MMG reported a low failure (result usable but not fully conforming).");
    return {
      model: result.model,
      message: statsMessage(verb, staged.kind, model, stagedCounts(staged), result, extra) + frozenNote + localNote,
    };
  } catch (err) {
    return {
      model,
      noop: true,
      message: `MMG remesh failed: ${err instanceof Error ? err.message : String(err)}`,
    };
  }
}

/**
 * Level-set discretization: remesh so the isovalue of a nodal scalar field
 * becomes an explicit, conforming boundary (mmg3dls / mmgsls / mmg2dls).
 */
export async function levelsetModel(
  model: MdpaModel,
  params: LevelsetParams,
  onProgress?: MmgProgress,
  kernel?: RemeshModelKernel
): Promise<RemeshResult> {
  onProgress?.("Preparing the MMG input mesh…");
  // Level-set mode rewrites domain-cell refs to MMG's reserved MG_MINUS/MG_PLUS
  // (2/3), so our signature refs start above them to avoid misattribution.
  const staged = stageModel(model, params.module ?? "auto", 100, kernel);
  if (typeof staged === "string") return { model, noop: true, message: staged };

  const field = model.fields.find((f) => f.kind === "Nodal" && f.variable === params.variable);
  if (!field) {
    return { model, noop: true, message: `No nodal field "${params.variable}" to use as level-set.` };
  }
  const valueOf = new Map<number, number>();
  for (let i = 0; i < field.ids.length; i++) {
    if (field.components === 1) {
      valueOf.set(field.ids[i], field.values[i]);
    } else {
      let sq = 0;
      for (let k = 0; k < field.components; k++) sq += field.values[i * field.components + k] ** 2;
      valueOf.set(field.ids[i], Math.sqrt(sq));
    }
  }
  const phi = new Float64Array(staged.np);
  for (let i = 0; i < staged.np; i++) {
    const v = valueOf.get(staged.origIds[i]);
    if (v === undefined) {
      return {
        model,
        noop: true,
        message: `Field "${params.variable}" has no value at node ${staged.origIds[i]} — the level-set needs full nodal coverage.`,
      };
    }
    phi[i] = v;
  }

  const isoref = staged.maxRef + 1000;
  // Multi-material output bands. Input refs live in [100, maxRef] and
  // maxRef < step by construction, so the minus band (step, step+maxRef] and
  // the plus band (2*step, 2*step+maxRef] are disjoint from each other, from
  // isoref and from MMG's reserved MG_MINUS/MG_PLUS (2/3) — MMG warns if two
  // materials share a reference, and this cannot produce one.
  const step = isoref;
  const setupWarnings: string[] = [];
  let wantMaterials = params.keepMaterials === true || (params.noSplit?.length ?? 0) > 0;
  // Surface-only mode splits the BOUNDARY, so MMG wants the surface materials
  // ("the whole list of surface materials in lssurf mode"); mapping the volume
  // ones makes every split surface cell look like an internal boundary face and
  // silently drops the split. It is also unnecessary there — isosurf leaves the
  // domain refs alone, so blocks and parts already survive.
  if (wantMaterials && params.isosurf) {
    setupWarnings.push(
      "Materials are preserved automatically by a surface-only level-set; keep-materials was skipped."
    );
    wantMaterials = false;
  }
  let sides: Map<number, SideInfo> | undefined;
  let materials: MatEntry[] = [];
  if (wantMaterials) {
    const r = resolveMaterials(staged, model, params.noSplit);
    setupWarnings.push(...r.warnings);
    if (r.error) return { model, noop: true, message: r.error };
    materials = r.entries;
    sides = new Map();
    for (const e of materials) {
      const info = staged.refInfo.get(e.ref);
      if (!info || e.split === MMAT_NOSPLIT) continue; // NoSplit keeps its own ref
      sides.set(e.ref + step, { info, side: "Inside" });
      sides.set(e.ref + 2 * step, { info, side: "Outside" });
    }
  }
  const baseRefs = params.baseRefs?.length
    ? resolveBaseRefs(staged, model, params.baseRefs)
    : { refs: [], warnings: [] };
  setupWarnings.push(...baseRefs.warnings);
  // Base references are consumed by rmc and are inert without it (measured), so
  // enabling rmc here is what makes the parameter mean anything. Reported, since
  // it changes the mesh.
  let rmc = params.rmc;
  if (baseRefs.refs.length > 0 && rmc === undefined) {
    rmc = 1e-5;
    setupWarnings.push("Base references enabled rmc at MMG's own 1e-5 default (they are only consumed by rmc).");
  }
  if (rmc !== undefined && params.isosurf) {
    setupWarnings.push("rmc is not implemented for surface-only level-sets and was skipped.");
    rmc = undefined;
  }

  const apply = (mmg: Mmg, mod: MmgAny, h: MmgHandles) => {
    applyCommonParams(mod, h, params, relativeHausd(model));
    const ls = (h as { ls?: SolHandle }).ls as SolHandle;
    mod.setSolSize(h.mesh, ls as unknown as number, mmg.MMG5_Vertex, staged.np, mmg.MMG5_Scalar);
    mod.setScalarSols(ls as unknown as number, phi);
    // Size-preserving metric: without one, the split re-densifies the whole
    // mesh to MMG's defaults; with the current local edge sizes it only cuts.
    const sizes = localEdgeSizes(staged, kernel);
    mod.setSolSize(h.mesh, h.met, mmg.MMG5_Vertex, staged.np, mmg.MMG5_Scalar);
    mod.setScalarSols(h.met, sizes);
    if (params.isosurf && staged.kind === "mmg3d" && mod.IPARAM_isosurf !== undefined) {
      mod.setIparameter(h.mesh, ls as unknown as number, mod.IPARAM_isosurf, 1);
    } else {
      mod.setIparameter(h.mesh, ls as unknown as number, mod.IPARAM_iso, 1);
    }
    mod.setIparameter(h.mesh, ls as unknown as number, mod.IPARAM_isoref, isoref);
    if (params.isovalue !== undefined) {
      mod.setDparameter(h.mesh, ls as unknown as number, mod.DPARAM_ls, params.isovalue);
    }
    if (rmc !== undefined) {
      mod.setDparameter(h.mesh, ls as unknown as number, mod.DPARAM_rmc, rmc);
    }
    // Both tables must be SIZED before their entries are set: MMG refuses the
    // call by name otherwise, and the binding turns that into a throw.
    if (materials.length > 0 && mod.setMultiMat) {
      mod.setIparameter(h.mesh, ls as unknown as number, mod.IPARAM_numberOfMat, materials.length);
      for (const e of materials) {
        mod.setMultiMat(h.mesh, ls as unknown as number, e.ref, e.split, e.ref + step, e.ref + 2 * step);
      }
    }
    if (baseRefs.refs.length > 0 && mod.setLsBaseReference) {
      mod.setIparameter(
        h.mesh,
        ls as unknown as number,
        mod.IPARAM_numberOfLSBaseReferences,
        baseRefs.refs.length
      );
      for (const br of baseRefs.refs) mod.setLsBaseReference(h.mesh, ls as unknown as number, br);
    }
  };

  try {
    const { harvest, lowFailure } = await runMmg(
      staged,
      apply,
      (mod, h) =>
        mod.levelset(h.mesh, (h as { ls?: SolHandle }).ls as unknown as number, h.met),
      true,
      onProgress
    );
    const result = rebuildModel(model, staged, harvest, isoref, sides, kernel);
    const extra = [...staged.warnings, ...setupWarnings, ...fieldWarning(model)];
    if (materials.length > 0) {
      const uncut = materials.filter((e) => e.split === MMAT_NOSPLIT).length;
      extra.push(
        `Preserved ${materials.length} material(s) across the split` +
          (uncut > 0 ? `, ${uncut} left uncut.` : ".")
      );
    }
    if (baseRefs.refs.length > 0) {
      extra.push(`${baseRefs.refs.length} level-set base reference(s) applied.`);
    }
    if (lowFailure) extra.push("MMG reported a low failure (result usable but not fully conforming).");
    return {
      model: result.model,
      message: statsMessage("Level-set split", staged.kind, model, stagedCounts(staged), result, extra),
    };
  } catch (err) {
    return {
      model,
      noop: true,
      message: `MMG level-set failed: ${err instanceof Error ? err.message : String(err)}`,
    };
  }
}

import { extractSubModelParts } from "./subModelPartExtract";
import { featureEdges, FeatureEdgeOptions } from "./analysisOps";
import { cutModelWithShape, type CutMode, type CutShape } from "./shapeCut";
/**
 * Derived meshes: a NEW mesh computed from the open one, written out as a file
 * rather than applied as an edit. A slice through a plane, the isosurface of a
 * nodal field, the region of a mesh where a field lies in a window. There is
 * nothing to undo and nothing enters the operation history — the same class as
 * "Export skin" and "Export SubModelPart" — which is why one dispatcher serves
 * the UI export (`menuExportDerived`) and the MCP `mesh_derive` tool alike.
 *
 * Pure module (no vscode / DOM). `slice` and `isosurface` are meshio++ results
 * READ BACK as a new model (the output cells are newly created, so there is no
 * correspondence to preserve — upstream itself drops the named regions); their
 * source is recovered through the parent-cell arrays and written as
 * `SOURCE_ENTITY_ID` / `SOURCE_ENTITY_KIND` fields, so a slice cell still says
 * which cell of the open mesh it was cut from. `threshold` is NATIVE and keeps
 * original ids, Conditions, groups, fields and Properties (see selectCells.ts).
 */

import { EntityKind, FieldBlockKind, FieldData, MdpaDiagnostic, MdpaModel } from "./types";
import { modelToMeshio, meshioToModel, meshioBlockOrder, sanitizeVariable, MeshioMesh } from "./meshioConvert";
import { loadMeshio } from "./meshio";
import { FieldComponent, computeFieldRange } from "./fieldScalars";
import { thresholdCells, ThresholdRule } from "./thresholdCellsHost";
import { restrictToElements } from "./selectCellsHost";
import { elementMeasures } from "./elementMeasuresHost";
import { extractSkinModel } from "./extractSkin";
import { decimateModel, decimateVolumeModel, DecimateParams } from "./decimate";
import { tessellateModel, withTessellateSourceFields, TessellateParams, TessellateParents, TESSELLATE_MAX_LEVELS } from "./tessellate";
import { sampleGrid, GridSampleSpec } from "./gridSample";
import { kernelOpModel, KernelOpSpec } from "./kernelOps";
import { generateMesh, octreeMeshModel, octreeModel, cadSurfaceModel, GenerateSpec, OctreeMeshSpec, OctreeSpec, CadSurfaceSpec, CadSurfaceReport } from "./kernelMeshes";
import { describeStreamlines, streamlinesToModel, traceStreamlines, StreamlineParams, StreamlineResult } from "./streamlinesHost";
import { computeFlowQuantities, FlowQuantitiesParams, FlowQuantitiesResult } from "./flowQuantities";
import { computeTensorInvariants } from "./tensorInvariantsHost";
import { TensorInvariantsParams } from "./tensorInvariants";
import { seedParticles, type ParticleSeedParams } from "./particleSeed";
import type { StreamlineOptions } from "./streamlines";
import type { MeshioMesh as RawMeshioMesh } from "./meshioConvert";

export type Vec3 = [number, number, number];

export interface SliceSpec {
  kind: "slice";
  /** Walk a surface's line section into polylines (meshio++ >= 20.0.0); minLength drops chains shorter than it. */
  chain?: boolean;
  minLength?: number;
  /** A point on the plane. */
  origin?: Vec3;
  /** The plane normal (need not be unit). */
  normal?: Vec3;
  /**
   * Cut only these SubModelParts (paths; each includes its subtree) instead of the whole mesh -
   * the parts the viewer has on screen. Unknown paths are ignored; none found is an error.
   */
  parts?: string[];
  /** Optional analytical cut shape (cylinder, sphere, or box; roadmap item 134). */
  shape?: CutShape;
  /** Cut surface (default) or kept cells inside/outside the shape (roadmap item 134). */
  mode?: CutMode;
}

export interface IsosurfaceSpec {
  kind: "isosurface";
  /** A NODAL field; a cell field is piecewise constant and has no level set. */
  variable: string;
  values: number[];
  /** A vector field's component, or "mag" (default) for its magnitude. */
  component?: FieldComponent;
}

export interface ThresholdSpec {
  kind: "threshold";
  variable: string;
  fieldKind: FieldBlockKind;
  component?: FieldComponent;
  /** An ABSOLUTE window in the field's own units... */
  range?: [number, number];
  /**
   * ...or a NORMALIZED one in [0, 1] against an explicit reference range
   * (`[lo, hi]`), or against this frame's own data range with `"frame"` — an
   * opt-in, because per-frame rescaling changes the physical threshold from one
   * time step to the next.
   */
  normalized?: { range: [number, number]; reference: [number, number] | "frame" };
  /** For a Nodal field: does a cell need every node in the window ("all", default) or one ("any")? */
  rule?: ThresholdRule;
  /** "region" (default) is the selected volume with original ids; "skin" is its boundary surface. */
  output?: "region" | "skin";
}

/**
 * A simplified COPY of a triangle surface (quadric-error edge collapse, see
 * decimate.ts): survivors keep their entity ids, kinds, property ids and
 * cell-field values; nothing is written back to the open mesh.
 */
export type DecimateSpec = { kind: "decimate" } & DecimateParams;

/** The same simplification over linear tetrahedra (meshio++ 20.1.0 `decimateVolume`); `targetFaces` is read as the target CELL count. */
export type DecimateVolumeSpec = { kind: "decimateVolume" } & DecimateParams;

/**
 * A LINEAR copy of the open mesh's curved cells (6-node triangles, 8/9-node
 * quads, 10-node tetrahedra, 27-node hexahedra) tessellated through their own
 * shape functions (see tessellate.ts). The open mesh keeps its high-order cells;
 * the copy tags every cell with the entity it came from (`SOURCE_ENTITY_ID`).
 */
export type TessellateSpec = { kind: "tessellate" } & TessellateParams;

/**
 * Steady streamlines of a Nodal vector field, or lines along the principal stress
 * with `stress`, as line cells (see streamlines.ts and stressLines.ts).
 * `frame` names the frame the field came from — a file (and step) the caller
 * knows and this module does not — and is repeated in the summary.
 */
export type StreamlineSpec = { kind: "streamlines"; frame?: string } & StreamlineParams;

export type FlowQuantitiesSpec = { kind: "flowQuantities" } & FlowQuantitiesParams;
export type TensorInvariantsSpec = { kind: "tensorInvariants"; fieldKind?: "Nodal" | "Elemental" | "Conditional" } & Omit<TensorInvariantsParams, "kind">;
export type ParticleSeedSpec = { kind: "particleSeed" } & ParticleSeedParams;

export type DeriveSpec = ({ kind: "featureEdges" } & FeatureEdgeOptions) | SliceSpec | IsosurfaceSpec | ThresholdSpec | DecimateSpec | DecimateVolumeSpec | TessellateSpec | GridSampleSpec | StreamlineSpec | IgaRefineSpec | IgaSampleSpec | GenerateSpec | OctreeMeshSpec | OctreeSpec | CadSurfaceSpec | KernelOpSpec | FlowQuantitiesSpec | TensorInvariantsSpec | ParticleSeedSpec;
export const DERIVE_KINDS = ["featureEdges", "slice", "isosurface", "threshold", "decimate", "decimateVolume", "tessellate", "grid", "voxelize", "sdfVolume", "streamlines", "igaRefine", "igaSample", "generate", "octreeMesh", "octree", "cadSurface", "extrude", "revolve", "mirror", "boundaryLayer", "tetrahedralize", "errorSize", "checkConformity", "findInterface", "splitInterface", "regionAdjacency", "adapt", "discretizeLevelset", "meshDomain", "metricFromHessian", "findIntersections", "tetToPoly", "convexHull", "delaunay2d", "delaunay3d", "reconstructSurface", "estimateNormals", "parameterize", "cutLevelSet", "cutQuadrature", "sections", "silhouette", "fitCurves", "clip", "thicken", "hollow", "exaggerate", "colorize", "profileSolid", "flowQuantities", "tensorInvariants"] as const;
/** Kinds that need no input mesh at all (a grid is made from nothing). */
export const DERIVE_STANDALONE_KINDS: readonly string[] = ["grid", "generate"];

/**
 * IGA h/p refinement of the model's NURBS side channel (`model.nurbs` — see
 * types.ts): the patches a `.cad.json`, a full artifact's `.step`/`.igs` read
 * or an MFEM NURBS `.mesh` was built from. Both kinds are DERIVED meshes (the
 * source is untouched) and run on the LEAN build — no OpenCASCADE involved.
 * The refined side channel is deliberately NOT carried on the result (only a
 * read sets `nurbs`; any op drops it): the file round-trip is the chain —
 * write `.cad.json`/`.mesh` and reopen it to refine again.
 */
export type IgaRefineSpec = {
  kind: "igaRefine";
  /** Subdivisions per knot span and direction: one number, or one per direction. */
  subdivisions?: number | number[];
  /** Degree elevation per direction: one number, or one per direction. */
  elevate?: number | number[];
  /** B-rep: sample the edges that have a 3-D curve (kernel default otherwise). */
  edges?: boolean;
  /** B-rep: keep only the cells inside the trimming loops (kernel default otherwise). */
  trim?: boolean;
};

/** IGA sampling of the same side channel into Lagrange cells. */
export type IgaSampleSpec = {
  kind: "igaSample";
  /** Cells per knot span and direction of the sampling; 0 is automatic. */
  sampleSubdivisions?: number;
  /** B-rep: points per knot span a trimming curve is sampled at (2..4096). */
  trimSamples?: number;
  edges?: boolean;
  trim?: boolean;
};

export interface DeriveResult {
  model: MdpaModel;
  /**
   * The upstream mesh, present for the sampled-lattice kinds so the one container
   * our unstructured writers cannot produce — a dense `.vti` — can still be written.
   */
  raw?: RawMeshioMesh;
  /** True when `raw` is one regular lattice that may be written as `.vti`. */
  denseLattice?: boolean;
  /** Present for `streamlines`: how each line ended and which seeds gave none. */
  streamlines?: Pick<StreamlineResult, "seeds" | "terminationCounts" | "rejected" | "cancelled" | "truncated" | "stress">;
  /** Present for `cadSurface`: the structured meshing report behind the summary. */
  cadSurface?: CadSurfaceReport;
  /** One or two sentences: what was cut, and how much of the source it covers. */
  summary: string;
  /** Appended to the source stem for a default filename. */
  suffix: string;
}

/**
 * The spec as it is written into a recipe / provenance block: a `cadSurface`
 * background mesh is a whole parsed model, so it is replaced by the label of
 * the file it came from.
 */
export function recordedDeriveParameters(spec: DeriveSpec): Record<string, unknown> {
  if (spec.kind === "cadSurface" && (spec.backgroundModel || spec.metricBackgroundModel)) {
    const { backgroundModel: _model, metricBackgroundModel: _metric, ...rest } = spec;
    return {
      ...rest,
      ...(spec.backgroundModel ? { backgroundLabel: spec.backgroundLabel ?? "(a mesh)" } : {}),
      ...(spec.metricBackgroundModel ? { metricBackgroundLabel: spec.metricBackgroundLabel ?? "(a mesh)" } : {}),
    };
  }
  return { ...spec };
}

const finite3 = (v: unknown): v is Vec3 => Array.isArray(v) && v.length === 3 && v.every((x) => typeof x === "number" && Number.isFinite(x));

/** Replaces the colon-named upstream provenance fields of a read-back result with our own. */
/** After a tessellation pass: SOURCE_ENTITY_ID names the tessellated child; point it back at the open mesh's cell. */
function mapSourceToOriginal(result: MdpaModel, parents: TessellateParents): MdpaModel {
  const idField = result.fields.find((f) => f.kind === "Elemental" && f.variable === "SOURCE_ENTITY_ID");
  const kindField = result.fields.find((f) => f.kind === "Elemental" && f.variable === "SOURCE_ENTITY_KIND");
  if (!idField || !kindField) return result;
  const parentOf = new Map<string, number>();
  for (const [code, table] of parents)
    for (const [parent, children] of table) for (const c of children) parentOf.set(`${code}:${c}`, parent);
  const values = Float64Array.from(idField.values, (v, i) => parentOf.get(`${kindField.values[i]}:${v}`) ?? v);
  return { ...result, fields: result.fields.map((f) => (f === idField ? { ...f, values } : f)) };
}

function withSourceFields(source: MdpaModel, result: MdpaModel, parentFieldName: string, extra: Record<string, string> = {}): MdpaModel {
  const parent = result.fields.find((f) => f.kind === "Elemental" && f.variable === parentFieldName);
  const order = meshioBlockOrder(source);
  const flat: { kind: EntityKind; id: number }[] = [];
  for (const b of order) for (let i = 0; i < b.count; i++) flat.push({ kind: b.kind, id: b.entityIds[i] });
  const drop = new Set([parentFieldName, ...Object.keys(extra)]);
  const fields: FieldData[] = result.fields.filter((f) => !(f.kind === "Elemental" && drop.has(f.variable)));
  if (parent) {
    const ids = parent.ids;
    const srcId = new Float64Array(ids.length);
    const srcKind = new Float64Array(ids.length);
    const kindCode: Record<EntityKind, number> = { Elements: 0, Conditions: 1, Geometries: 2 };
    for (let i = 0; i < ids.length; i++) {
      const p = flat[Math.round(parent.values[i])];
      srcId[i] = p ? p.id : NaN;
      srcKind[i] = p ? kindCode[p.kind] : NaN;
    }
    fields.push(
      { kind: "Elemental", variable: "SOURCE_ENTITY_ID", components: 1, ids, values: srcId },
      { kind: "Elemental", variable: "SOURCE_ENTITY_KIND", components: 1, ids, values: srcKind }
    );
  }
  // Renamed passthroughs (e.g. iso_value -> ISO_VALUE): same ids and values, a legal name.
  for (const [from, to] of Object.entries(extra)) {
    const f = result.fields.find((x) => x.kind === "Elemental" && x.variable === from);
    if (f) fields.push({ ...f, variable: to });
  }
  return { ...result, fields };
}

export async function deriveMesh(
  model: MdpaModel,
  spec: DeriveSpec,
  diagnostics: MdpaDiagnostic[] = [],
  /** Cooperative cancellation for every kind (plus per-seed progress for streamlines). A mid-call synchronous wasm section still runs to completion; the cancel lands between stages. */
  streamOpts?: StreamlineOptions & { signal?: AbortSignal }
): Promise<DeriveResult> {
  const signal = streamOpts?.signal;
  if (signal?.aborted) throw new Error("cancelled");
  if (model.nodeCount === 0 && !DERIVE_STANDALONE_KINDS.includes(spec.kind)) throw new Error("The mesh has no nodes.");
  switch (spec.kind) {
    case "particleSeed": {
      const { kind: _k, ...params } = spec;
      const r = seedParticles(model, params);
      if ("problem" in r) throw new Error(r.problem);
      return { model: r.model, suffix: "particles", summary: r.result.summary };
    }
    case "featureEdges": { const r = await featureEdges(model, spec); if (signal?.aborted) throw new Error("cancelled"); return { model: r.model, suffix: "feature_edges", summary: `Feature edges: ${JSON.stringify(r.counts)}` }; }
    case "streamlines": {
      const { kind: _kind, frame, ...params } = spec;
      const r = await traceStreamlines(model, params, streamOpts ?? {});
      if (r.lines.length === 0) throw new Error(`No ${r.stress ? "stress line" : "streamline"} was produced. ${describeStreamlines(r)}`);
      const source = frame ? ` Source frame: ${frame}.` : "";
      return {
        model: streamlinesToModel(r, diagnostics),
        streamlines: { seeds: r.seeds, terminationCounts: r.terminationCounts, rejected: r.rejected, cancelled: r.cancelled, truncated: r.truncated, ...(r.stress ? { stress: r.stress } : {}) },
        summary:
          `${describeStreamlines(r)}${source} One Line2D2N per segment, one node per vertex; nodal ${r.stress ? "PRINCIPAL_STRESS (positive in tension) / PRINCIPAL_DIRECTION" : "STREAM_SPEED / STREAM_VELOCITY"} / STREAM_ARCLENGTH and, per segment, STREAM_LINE, STREAM_SEED (0-based), STREAM_DIRECTION (+1 forward, -1 backward) and STREAM_TERMINATION (0 max length, 1 max steps, 2 left domain, 3 stagnation, 4 missing data${r.stress ? ", 7 equal principal stresses, 8 stress too small, 9 closed" : ""}).${r.stress ? " The lines show direction only: their spacing does not measure how much force passes." : ""}`,
        suffix: r.stress ? "stress_lines" : "streamlines",
      };
    }
    case "grid":
    case "voxelize":
    case "sdfVolume": {
      if (signal?.aborted) throw new Error("cancelled");
      const r = await sampleGrid(model, spec, diagnostics);
      if (signal?.aborted) throw new Error("cancelled");
      return { model: r.model, raw: r.raw, denseLattice: r.denseLattice, summary: r.summary, suffix: r.suffix };
    }
    case "slice": {
      if (signal?.aborted) throw new Error("cancelled");
      if (spec.shape) {
        let target = model;
        if (spec.parts && spec.parts.length > 0) {
          const sub = extractSubModelParts(model, spec.parts);
          if (!sub) throw new Error(`None of the requested SubModelParts exist: ${spec.parts.join(", ")}.`);
          target = sub;
        }
        const r = cutModelWithShape(target, { shape: spec.shape, mode: spec.mode });
        if (r.empty) throw new Error(r.summary); // no file for a cut that holds nothing
        return { model: r.model, summary: r.summary, suffix: `slice-${spec.shape.kind}` };
      }
      if (!finite3(spec.origin) || !finite3(spec.normal)) throw new Error("A slice needs a finite origin and normal (3 numbers each).");
      if (spec.normal.every((v) => v === 0)) throw new Error("The slice normal must not be the zero vector.");
      if (signal?.aborted) throw new Error("cancelled");
      let target = model;
      if (spec.parts && spec.parts.length > 0) {
        const sub = extractSubModelParts(model, spec.parts);
        if (!sub) throw new Error(`None of the requested SubModelParts exist: ${spec.parts.join(", ")}.`);
        target = sub;
      }
      const mesh = modelToMeshio(target, diagnostics, { dim: 3 });
      if (mesh.cells.length === 0) throw new Error("The mesh has no cells to slice.");
      if (signal?.aborted) throw new Error("cancelled");
      const m = await loadMeshio();
      if (signal?.aborted) throw new Error("cancelled");
      const cut = (spec.chain ? m.slice(mesh, spec.origin, spec.normal, true, { chain: true, minLength: spec.minLength ?? 0 }) : m.slice(mesh, spec.origin, spec.normal, true)) as MeshioMesh;
      if (cut.cells.length === 0 || cut.cells.every((c) => "data" in c && c.data.length === 0)) {
        throw new Error("The plane does not cut the mesh.");
      }
      const read = withSourceFields(model, meshioToModel(cut, diagnostics), "slice_parent_cell");
      const n = read.blocks.reduce((s, b) => s + b.count, 0);
      return {
        model: read,
        summary: `Slice through (${spec.origin.join(", ")}) with normal (${spec.normal.join(", ")}): ${n} cell(s), ${read.nodeCount} node(s), each tagged with the cell it was cut from (SOURCE_ENTITY_ID/KIND).`,
        suffix: "slice",
      };
    }
    case "isosurface": {
      if (!Array.isArray(spec.values) || spec.values.length === 0 || !spec.values.every((v) => Number.isFinite(v))) {
        throw new Error("An isosurface needs at least one finite isovalue.");
      }
      const field = model.fields.find((f) => f.kind === "Nodal" && f.variable === spec.variable);
      if (!field) {
        const elsewhere = model.fields.find((f) => f.variable === spec.variable);
        throw new Error(
          elsewhere
            ? `"${spec.variable}" is a ${elsewhere.kind} field, which is piecewise constant and has no level set — move it to the nodes with Average field first.`
            : `No nodal field named "${spec.variable}".`
        );
      }
      const comp = spec.component ?? "mag";
      if (comp !== "mag" && (comp < 0 || comp >= field.components)) throw new Error(`"${spec.variable}" has no component ${comp}.`);
      if (signal?.aborted) throw new Error("cancelled");
      // Quadratic cells: the kernel contours corner nodes only, so the mid-side values the solver
      // computed would play no part (roadmap item 38). Tessellate once at level 1 — the same
      // subdivision the viewer draws — and contour the linear result. The tessellated copy exists
      // only for this call; the open mesh and its ids are untouched, and provenance
      // (SOURCE_ENTITY_ID) therefore names the TESSELLATED cells' ids unless tagged below.
      let source = model;
      let tessellatedNote = "";
      let tessParents: TessellateParents | undefined;
      const tess = await tessellateModel(model, { levels: 1 }, diagnostics);
      if (tess.changed) {
        source = tess.model;
        tessParents = tess.parents;
        tessellatedNote = " Quadratic cells were subdivided once first so the mid-side values shape the surface.";
      }
      if (signal?.aborted) throw new Error("cancelled");
      const mesh = modelToMeshio(source, diagnostics, { dim: 3 });
      if (mesh.cells.length === 0) throw new Error("The mesh has no cells to contour.");
      if (signal?.aborted) throw new Error("cancelled");
      const m = await loadMeshio();
      if (signal?.aborted) throw new Error("cancelled");
      // Upstream: a NEGATIVE component means the row magnitude (the opposite sense to gradient's "all").
      const surf = m.isosurface(mesh, sanitizeVariable(spec.variable), spec.values, comp === "mag" ? -1 : comp, true) as MeshioMesh;
      if (surf.cells.length === 0 || surf.cells.every((c) => "data" in c && c.data.length === 0)) {
        throw new Error(`No isosurface: ${spec.variable} never crosses ${spec.values.join(", ")}.`);
      }
      let read = withSourceFields(source, meshioToModel(surf, diagnostics), "iso_parent_cell", {
        iso_value: "ISO_VALUE",
        iso_index: "ISO_INDEX",
      });
      if (tessParents) read = mapSourceToOriginal(read, tessParents);
      const n = read.blocks.reduce((s, b) => s + b.count, 0);
      return {
        model: read,
        summary: `Isosurface of ${spec.variable}${comp === "mag" ? "" : `[${comp}]`} at ${spec.values.join(", ")}: ${n} cell(s), carrying ISO_VALUE, ISO_INDEX and the interpolated nodal fields${comp === "mag" && field.components > 1 ? " (magnitude contours are approximate)" : ""}.${tessellatedNote}`,
        suffix: "iso",
      };
    }
    case "decimate": {
      if (signal?.aborted) throw new Error("cancelled");
      const r = await decimateModel(model, spec, diagnostics);
      if (signal?.aborted) throw new Error("cancelled");
      const pct = (100 * r.reduction).toPrecision(3);
      const err = Math.sqrt(r.maxErrorApplied);
      return {
        model: r.model,
        summary:
          `Decimated ${r.facesBefore} → ${r.facesAfter} faces (${pct}% removed), ${r.pointsBefore} → ${r.pointsAfter} nodes. ` +
          `Largest collapse error ${err.toPrecision(3)} (${(100 * r.relativeError).toPrecision(2)}% of the bounding-box diagonal). ` +
          `Surviving faces keep their entity ids, property ids and cell-field values; a node keeps the lowest id merged into it, and its nodal fields are upstream's blend of the endpoints (an approximation for optimal placement).` +
          (r.deviation !== undefined && Number.isFinite(r.deviation) ? `Measured deviation from the original ${r.deviation.toPrecision(3)}${r.deviationMet === false ? " — the bound was NOT met" : ""}${r.rounds ? ` after ${r.rounds} round(s)` : ""}. ` : "") +
          (r.warnings.length ? ` ${r.warnings.join(" ")}` : ""),
        suffix: "decimated",
      };
    }
    case "decimateVolume": {
      if (signal?.aborted) throw new Error("cancelled");
      const r = await decimateVolumeModel(model, spec, diagnostics);
      if (signal?.aborted) throw new Error("cancelled");
      const err = Math.sqrt(r.maxErrorApplied);
      return {
        model: r.model,
        summary:
          `Simplified ${r.facesBefore} → ${r.facesAfter} tetrahedra (${(100 * r.reduction).toPrecision(3)}% removed), ${r.pointsBefore} → ${r.pointsAfter} nodes. ` +
          `Largest collapse error ${err.toPrecision(3)} (${(100 * r.relativeError).toPrecision(2)}% of the bounding-box diagonal). ` +
          `Surviving tetrahedra keep their entity ids, property ids and element-field values; a node keeps the lowest id merged into it, and its nodal fields are upstream's blend of the endpoints (an approximation for optimal placement). ` +
          (r.warnings.length ? ` ${r.warnings.join(" ")}` : ""),
        suffix: "simplified",
      };
    }
    case "flowQuantities": {
      if (signal?.aborted) throw new Error("cancelled");
      const { kind: _k, ...params } = spec;
      const r: FlowQuantitiesResult = await computeFlowQuantities(model, params, diagnostics);
      if (signal?.aborted) throw new Error("cancelled");
      return {
        model: r.model,
        summary: `Derived flow quantities: ${r.summary}.`,
        suffix: "flow",
      };
    }
    case "tensorInvariants": {
      if (signal?.aborted) throw new Error("cancelled");
      const { kind: _k, fieldKind, ...params } = spec;
      const r = computeTensorInvariants(model, { ...params, kind: fieldKind });
      if (signal?.aborted) throw new Error("cancelled");
      return {
        model: r.model,
        summary: `Derived tensor invariants: ${r.summary}.`,
        suffix: "tensor",
      };
    }
    case "tessellate": {
      if (signal?.aborted) throw new Error("cancelled");
      const levels = spec.levels ?? 2;
      if (!Number.isInteger(levels) || levels < 0 || levels > TESSELLATE_MAX_LEVELS) throw new Error(`Tessellation levels must be an integer from 0 to ${TESSELLATE_MAX_LEVELS}.`);
      const r = await tessellateModel(model, { levels }, diagnostics);
      if (signal?.aborted) throw new Error("cancelled");
      if (!r.changed) throw new Error(r.message);
      return {
        model: withTessellateSourceFields(r.model, r.parents),
        summary: `${r.message} Each Element/Condition carries SOURCE_ENTITY_ID, the id of the cell it was tessellated from. The open mesh keeps its curved cells.`,
        suffix: "tessellated",
      };
    }
    case "generate":
    case "octreeMesh":
    case "octree":
    case "cadSurface": {
      if (signal?.aborted) throw new Error("cancelled");
      const r =
        spec.kind === "generate" ? await generateMesh(spec, diagnostics)
        : spec.kind === "octreeMesh" ? await octreeMeshModel(model, spec, diagnostics)
        : spec.kind === "octree" ? await octreeModel(model, spec, diagnostics)
        : await cadSurfaceModel(model, spec, diagnostics);
      if (signal?.aborted) throw new Error("cancelled");
      return r;
    }
    case "extrude":
    case "revolve":
    case "mirror":
    case "boundaryLayer":
    case "tetrahedralize":
    case "errorSize":
    case "checkConformity":
    case "findInterface":
    case "splitInterface":
    case "regionAdjacency":
    case "adapt":
    case "discretizeLevelset":
    case "meshDomain":
    case "metricFromHessian":
    case "findIntersections":
    case "tetToPoly":
    case "convexHull":
    case "delaunay2d":
    case "delaunay3d":
    case "reconstructSurface":
    case "estimateNormals":
    case "parameterize":
    case "cutLevelSet":
    case "cutQuadrature":
    case "sections":
    case "silhouette":
    case "fitCurves":
    case "clip":
    case "thicken":
    case "hollow":
    case "exaggerate":
    case "colorize":
    case "profileSolid": {
      if (signal?.aborted) throw new Error("cancelled");
      const r = await kernelOpModel(model, spec, diagnostics);
      if (signal?.aborted) throw new Error("cancelled");
      return r;
    }
    case "igaRefine":
    case "igaSample": {
      const channel = model.nurbs;
      if (!channel) {
        throw new Error(
          "This mesh carries no NURBS side channel, so there is nothing to refine or sample. " +
            "IGA works on a .cad.json, a .step/.igs read or an MFEM NURBS .mesh — and only while the " +
            "model is unedited, because any edit invalidates the channel."
        );
      }
      if (signal?.aborted) throw new Error("cancelled");
      // The LEAN build serves both ops: the IGA kernel needs no OpenCASCADE.
      const m = await loadMeshio();
      if (signal?.aborted) throw new Error("cancelled");
      const info = channel.info as Parameters<typeof m.igaRefine>[0];
      // Upstream validates the option KEYS, and an explicit `undefined` is not
      // an integer — omit the keys the caller left out rather than passing
      // them through (the kernel's own defaults then apply).
      const defined = (o: Record<string, unknown>) =>
        Object.fromEntries(Object.entries(o).filter(([, v]) => v !== undefined));
      const r =
        spec.kind === "igaRefine"
          ? m.igaRefine(info, defined({
              subdivisions: spec.subdivisions,
              elevate: spec.elevate,
              edges: spec.edges,
              trim: spec.trim,
            }))
          : m.igaSample(info, defined({
              sampleSubdivisions: spec.sampleSubdivisions,
              trimSamples: spec.trimSamples,
              edges: spec.edges,
              trim: spec.trim,
            }));
      const read = meshioToModel(r.mesh, diagnostics);
      const cells = read.blocks.reduce((s, b) => s + b.count, 0);
      return {
        model: read,
        summary:
          spec.kind === "igaRefine"
            ? `IGA refinement of ${channel.patches} NURBS patch(es) (${channel.format}${channel.faces ? `, ${channel.faces} face(s)` : ""}): ` +
              `${cells} cell(s), ${read.nodeCount} node(s). The refined side channel is NOT kept on this result — ` +
              `write .cad.json or .mesh and reopen it to refine again.`
            : `IGA sampling of ${channel.patches} NURBS patch(es) (${channel.format}${channel.faces ? `, ${channel.faces} face(s)` : ""}): ` +
              `${cells} cell(s), ${read.nodeCount} node(s).`,
        suffix: spec.kind === "igaRefine" ? "iga_refined" : "iga_sampled",
      };
    }
    case "threshold": {
      const field = model.fields.find((f) => f.kind === spec.fieldKind && f.variable === spec.variable);
      if (!field) throw new Error(`No ${spec.fieldKind} field named "${spec.variable}".`);
      if ((spec.range === undefined) === (spec.normalized === undefined)) {
        throw new Error("Give either an absolute `range` or a `normalized` window with its reference range, not both or neither.");
      }
      const comp = spec.component ?? "mag";
      if (comp !== "mag" && (comp < 0 || comp >= Math.max(1, field.components))) throw new Error(`"${spec.variable}" has no component ${comp}.`);
      let range: [number, number];
      let basis = "";
      if (spec.range) {
        if (!spec.range.every(Number.isFinite)) throw new Error("The threshold range must be finite.");
        range = spec.range;
      } else {
        const n = spec.normalized!;
        if (!n.range.every(Number.isFinite)) throw new Error("The normalized window must be finite.");
        const ref = n.reference === "frame" ? computeFieldRange(field, field.components > 1 ? comp : "mag") : n.reference;
        if (!ref.every(Number.isFinite) || !(ref[1] > ref[0])) throw new Error("The reference range must be finite with hi > lo.");
        range = [ref[0] + n.range[0] * (ref[1] - ref[0]), ref[0] + n.range[1] * (ref[1] - ref[0])];
        basis =
          n.reference === "frame"
            ? ` (normalized against THIS frame's own range [${ref[0]}, ${ref[1]}] — a per-frame threshold, not a fixed physical one)`
            : ` (normalized ${n.range[0]}–${n.range[1]} of the fixed reference [${ref[0]}, ${ref[1]}])`;
      }
      const lo = Math.min(range[0], range[1]);
      const hi = Math.max(range[0], range[1]);
      const passing = thresholdCells(model, field, field.components > 1 ? comp : "mag", [lo, hi], spec.rule ?? "all");
      if (passing.elementIds.length === 0) throw new Error(`No element has ${spec.variable} in [${lo}, ${hi}].`);
      const total = elementMeasures(model);
      const keep = new Set(passing.elementIds);
      let all = 0;
      let kept = 0;
      for (const [id, v] of total.measure) {
        all += v;
        if (keep.has(id)) kept += v;
      }
      const totalElements = model.blocks.filter((b) => b.kind === "Elements").reduce((s, b) => s + b.count, 0);
      const region = restrictToElements(model, keep);
      const unit = total.dimension === 3 ? "volume" : total.dimension === 2 ? "area" : "length";
      const fraction = all > 0 ? ` — ${((100 * kept) / all).toPrecision(3)}% of the ${unit}` : "";
      let outModel = region.model;
      let skinNote = "";
      if ((spec.output ?? "region") === "skin") {
        const skin = extractSkinModel(region.model);
        if (skin.faces === 0) throw new Error("The selected region has no boundary faces to extract.");
        outModel = skin.model;
        skinNote = ` Boundary surface of that region: ${skin.faces} face(s) (new ids).`;
      }
      const cons = region.droppedConstraints > 0 ? ` ${region.droppedConstraints} constraint(s) reaching outside the region were dropped.` : "";
      return {
        model: outModel,
        summary:
          `Threshold ${spec.variable} ∈ [${lo}, ${hi}]${basis}${field.kind === "Nodal" ? ` (${spec.rule ?? "all"} nodes)` : ""}: ` +
          `${region.keptElements} of ${totalElements} element(s)${fraction}.${skinNote}${cons}`,
        suffix: (spec.output ?? "region") === "skin" ? "threshold_skin" : "threshold",
      };
    }
  }
}


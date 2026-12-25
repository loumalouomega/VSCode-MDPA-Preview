/**
 * Cross-mesh field transfer — map fields from another mesh onto this one.
 * Backed by meshio++'s `conservativeInterpolate` (>= 10.7.0).
 *
 * Pure module: no vscode / DOM imports and, like mergeMesh.ts, no filesystem
 * access — it takes an already-parsed source model, so path handling stays in
 * operations.ts. The input is never mutated.
 *
 * ## Why conservative, not `interpolate`
 *
 * `interpolate` samples the source pointwise. `conservativeInterpolate` does an
 * exact overlap-measure weighted remap, so over the region the two meshes share
 * `sum(value * measure)` is EQUAL on both sides. For anything that is a density
 * — mass, energy, a source term — pointwise sampling quietly changes the total,
 * and the total is usually the thing that mattered.
 *
 * The equality above used to be approximate and is now exact: meshio++ 16.14.0
 * fixed a defect in which a source corner lying exactly ON a target face plane
 * was "left out of the clip's cap, or clipped as outside while capped as
 * on-plane", losing up to 0.7% of the total between ALIGNED meshes — the case
 * this op is most often used on, since aligning two meshes is most of the work
 * of producing them. No local workaround existed or is removed with it; the
 * conservation property is now pinned positively in `oracleOps.test.ts` (for
 * the cell_data remap) rather than only implied by the constant-nodal case.
 *
 * ## The fidelity guard, and why it is per-array
 *
 * Upstream simplexifies BOTH meshes internally (hex to tets, quad to triangles)
 * before clipping. Point count is invariant under that decomposition, but cell
 * count is NOT — a hex mesh's cells fan out sixfold. So the returned mesh's
 * cell set is not necessarily ours, and adopting a `cell_data` array wholesale
 * could scatter values across the wrong entities.
 *
 * Hence: an array is adopted only when its tuple count still matches our node
 * count (nodal) or our total cell count (elemental), and every array that does
 * not is DROPPED with a diagnostic naming it. That is gradientField.ts's
 * count-guard applied once per array rather than once per call, and it makes
 * the operation degrade honestly instead of silently corrupting a field.
 *
 * ## Nodal transfer is a SMOOTHING approximation, not a resampling
 *
 * The conservation guarantee is cell-based. `cell_data` is remapped directly,
 * but `point_data` goes by composition — point-to-cell, the clip engine, then
 * cell-to-point — so even transferring between two IDENTICAL meshes does not
 * return the source's nodal values: a corner node comes back as an average over
 * its incident cells. That is upstream's documented layered approximation, not
 * a defect here, but it is surprising enough to be worth stating: a constant
 * field survives exactly, a varying one is smoothed, and the total is what is
 * preserved. If you need pointwise fidelity on identical meshes, the field was
 * already there — this op is for moving data between DIFFERENT discretizations.
 *
 * ## What is deliberately not attempted
 *
 * The mesh meshio++ returns is never adopted, only read for its data arrays —
 * the same rule every other Group A oracle follows, and the reason
 * SubModelParts, entity ids, property ids and block kinds survive untouched.
 *
 * Both meshes are converted through `meshioAdapter.meshioCorrespondence`,
 * which verifies the SAME 1:1 block guard `partitionMesh.ts`/`errorEstimate.ts`
 * apply to their own single mesh — this module previously used
 * `meshioBlockOrder` directly with no such check, so a target mesh whose
 * blocks fused (two same-named blocks) could silently mislabel every cell
 * past the fused pair.
 */

import { modelToMeshio, sanitizeVariable, meshioDataToNumbers } from "./meshioConvert";
import { loadMeshio } from "./meshio";
import { FieldData, MdpaDiagnostic, MdpaModel } from "./types";
import { meshioCorrespondence, flattenMeshioData, entityIdsInBlockOrder, nodeIdsOf } from "./meshioAdapter";

/**
 * What to do when a transferred name already exists on the target — upstream's
 * own vocabulary, verified against the live artifact (which raises naming the
 * three it accepts, so a guessed fourth cannot pass silently).
 *
 * The target mesh handed to `conservativeInterpolate` carries OUR fields, so a
 * collision is the normal case whenever the source and target share a variable
 * name, not an edge case.
 */
export type TransferOnConflict = "error" | "overwrite" | "suffix";

export const TRANSFER_CONFLICTS: readonly TransferOnConflict[] = [
  "error",
  "overwrite",
  "suffix",
];

export interface TransferFieldParams {
  /**
   * Which source arrays to transfer. Empty/omitted means every `point_data`
   * AND `cell_data` array the source carries — upstream's own default, and
   * unlike `interpolate` there is one algorithm regardless of location.
   */
  arrays?: string[];
  /** Default `overwrite`: re-running the op should update, not fail. */
  onConflict?: TransferOnConflict;
  /** Value for entities the source does not cover; omitted leaves them without one. */
  fill?: number;
}

export interface TransferFieldResult {
  model: MdpaModel;
  /** Variables that landed on our model. */
  transferred: string[];
  /** Arrays whose tuple count no longer matched, and were dropped. */
  dropped: string[];
  /** Per transferred field: what was covered, and the range on either side. */
  report: TransferReport[];
}

export interface TransferReport {
  variable: string;
  /** Nodes or cells of this mesh with no source. */
  uncovered: number;
  total: number;
  sourceMin: number;
  sourceMax: number;
  min: number;
  max: number;
}

/** Cells in one block, however the block stores them. */
function entityCount(block: unknown): number {
  const b = block as { data: ArrayLike<unknown>; num_nodes_per_cell?: number };
  return b.num_nodes_per_cell ? b.data.length / b.num_nodes_per_cell : b.data.length;
}

/** A name no real field uses: the field of ones that measures coverage. */
const COVERAGE = "KKSS_COVERAGE";

function range(values: ArrayLike<number>): [number, number] {
  let min = Infinity, max = -Infinity;
  for (let i = 0; i < values.length; i++) {
    if (!Number.isFinite(values[i])) continue;
    if (values[i] < min) min = values[i];
    if (values[i] > max) max = values[i];
  }
  return [min, max];
}

export async function transferFieldModel(
  model: MdpaModel,
  source: MdpaModel,
  params: TransferFieldParams = {},
  diagnostics: MdpaDiagnostic[] = []
): Promise<TransferFieldResult> {
  const noop: TransferFieldResult = { model, transferred: [], dropped: [], report: [] };
  if (model.nodeCount === 0) return noop;

  const targetMesh = modelToMeshio(model, diagnostics, { dim: 3 });
  const sourceMesh = modelToMeshio(source, diagnostics, { dim: 3 });
  if (targetMesh.cells.length === 0 || sourceMesh.cells.length === 0) return noop;

  const sourceNames = new Set([
    ...Object.keys(sourceMesh.point_data ?? {}),
    ...Object.keys(sourceMesh.cell_data ?? {}),
  ]);
  // Names are sanitized on the way out of modelToMeshio, so ask for what it
  // actually emitted rather than what the user typed.
  const wanted = (params.arrays ?? [])
    .map((n) => sanitizeVariable(n.trim()))
    .filter((n) => n.length > 0);
  for (const n of wanted) {
    if (!sourceNames.has(n)) {
      throw new Error(
        `The source mesh has no field named "${n}". It carries: ` +
          `${[...sourceNames].join(", ") || "(none)"}.`
      );
    }
  }
  if (sourceNames.size === 0) return noop;

  const m = await loadMeshio();
  // "overwrite" by default: upstream's own default is "error", which would make
  // re-running the op fail rather than update — the opposite of every other
  // field-producing op here, all of which replace their own output.
  const out = m.conservativeInterpolate(
    sourceMesh,
    targetMesh,
    wanted,
    0,
    params.onConflict ?? "overwrite"
  );
  // The kernel fills what the source does not reach with 0, and averages nodal
  // values over those zeros. Fields of ones sent the same way give the share of
  // each entity's average that had a source, to divide the zeros back out.
  const sourcePoints = sourceMesh.points.length / (sourceMesh.dim ?? 3);
  const coverage = m.conservativeInterpolate(
    {
      ...sourceMesh,
      point_data: { [`${COVERAGE}_P`]: new Float64Array(sourcePoints).fill(1) },
      cell_data: { [`${COVERAGE}_C`]: sourceMesh.cells.map((c) => new Float64Array(entityCount(c)).fill(1)) },
      point_data_components: {},
      cell_data_components: {},
    },
    { ...targetMesh, point_data: {}, cell_data: {}, point_data_components: {}, cell_data_components: {} },
    [],
    0,
    "overwrite"
  );
  const nodeShare = meshioDataToNumbers(coverage.point_data![`${COVERAGE}_P`]);
  const cellShare = flattenMeshioData(coverage.cell_data![`${COVERAGE}_C`]);

  // Verifies the SAME 1:1 correspondence partitionMesh.ts/errorEstimate.ts
  // apply to their own mesh — the guard this module was previously missing.
  const { blocks, cellCount } = meshioCorrespondence(model, targetMesh, "transferField");
  const entityIds = entityIdsInBlockOrder(blocks, cellCount);
  const nodeIds = nodeIdsOf(model);

  const transferred: string[] = [];
  const dropped: string[] = [];
  const added: FieldData[] = [];
  const report: TransferReport[] = [];
  // Divides the coverage out, then drops (or fills) what had no source.
  const covered = (
    name: string,
    kind: "Nodal" | "Elemental",
    components: number,
    ids: Int32Array,
    raw: Float64Array,
    share: ArrayLike<number>,
    sourceValues: ArrayLike<number>
  ): FieldData => {
    const keep: number[] = [];
    const values: number[] = [];
    let uncovered = 0;
    for (let i = 0; i < ids.length; i++) {
      const has = share[i] > 1e-9;
      if (!has) {
        uncovered++;
        if (params.fill === undefined) continue;
      }
      keep.push(ids[i]);
      for (let k = 0; k < components; k++) values.push(has ? raw[i * components + k] / share[i] : params.fill!);
    }
    const [sourceMin, sourceMax] = range(sourceValues);
    const [min, max] = range(values);
    report.push({ variable: name, uncovered, total: ids.length, sourceMin, sourceMax, min, max });
    return { kind, variable: name, components, ids: Int32Array.from(keep), values: Float64Array.from(values) };
  };
  const names = wanted.length > 0 ? wanted : [...sourceNames];
  // Dimensions ride the sanitized meshio name, like the values do: the same
  // field keeps its units across the transfer (first sanitized match wins —
  // two source variables sanitizing to one name already collide upstream).
  const dimsOf = (name: string): FieldData["dimensions"] =>
    source.fields.find((f) => sanitizeVariable(f.variable) === name)?.dimensions;

  for (const name of names) {
    // Dimensions ride the sanitized meshio name, like the values do.
    const dims = dimsOf(name);
    const pt = out.point_data?.[name];
    if (pt) {
      const components = out.point_data_components?.[name] ?? 1;
      if (components >= 1 && pt.length === components * model.nodeCount) {
        const field = covered(name, "Nodal", components, nodeIds, Float64Array.from(meshioDataToNumbers(pt)), nodeShare, meshioDataToNumbers(sourceMesh.point_data![name]));
        added.push({ ...field, ...(dims ? { dimensions: dims } : {}) });
        transferred.push(name);
      } else {
        dropped.push(name);
      }
      continue;
    }
    const cd = out.cell_data?.[name];
    if (cd) {
      const components = out.cell_data_components?.[name] ?? 1;
      const flat = flattenMeshioData(cd);
      if (components >= 1 && flat.length === components * cellCount) {
        const field = covered(name, "Elemental", components, entityIds, Float64Array.from(flat), cellShare, flattenMeshioData(sourceMesh.cell_data![name]));
        added.push({ ...field, ...(dims ? { dimensions: dims } : {}) });
        transferred.push(name);
      } else {
        // The simplexification case this module exists to catch.
        dropped.push(name);
      }
    }
  }

  for (const name of dropped) {
    diagnostics.push({
      line: 0,
      message:
        `Field "${name}" was not transferred: the result has a different entity ` +
        `count than this mesh, which happens when conservativeInterpolate's ` +
        `internal simplexification changed the cell count (a hex fans into six ` +
        `tets). Adopting it would put values on the wrong entities.`,
    });
  }
  for (const r of report) {
    if (r.uncovered) {
      diagnostics.push({ line: 0, message: `Field "${r.variable}": ${r.uncovered} of ${r.total} have no source and ${params.fill === undefined ? "were left without a value" : `were filled with ${params.fill}`}.` });
    }
  }
  if (added.length === 0) return { model, transferred: [], dropped, report };

  const replacing = new Set(added.map((f) => `${f.kind}:${f.variable}`));
  const fields = [
    ...model.fields.filter((f) => !replacing.has(`${f.kind}:${f.variable}`)),
    ...added,
  ];
  return { model: { ...model, fields }, transferred, dropped, report };
}

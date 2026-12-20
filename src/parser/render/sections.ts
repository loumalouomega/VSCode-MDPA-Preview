/**
 * Shell and beam section data — the one place that spells out what a shell
 * slab is extruded from and which way a beam profile points, so the slab
 * builder, the glyph layers and the MCP report all agree (roadmap item 59).
 *
 * Pure: no vscode / DOM / vtk imports. `sections.ts` is the item's `beamElements.ts`:
 * the detector, the panels and the renderer all read through it.
 *
 * What Kratos actually stores (probed against the pinned sources, not assumed):
 * - beams read `CROSS_AREA`, `TORSIONAL_INERTIA`, `I22`, `I33` from Properties
 *   (`cr_beam_element_3D2N.cpp`), the roll about the beam axis from
 *   `ANG_ROT` in Properties, and the local y direction from element data
 *   `LOCAL_AXIS_2` (`CalculateInitialLocalCS`: "user defined local axis 2
 *   from GID input"), falling back to a default rule (global z × beam axis,
 *   with vertical-beam special cases) rotated by `ANG_ROT`;
 * - shells read `THICKNESS` and `SHELL_OFFSET` ("offset from the midplane",
 *   `shell_cross_section.cpp`) from Properties;
 * - no Kratos variable names a cross-section SHAPE, so `SECTION_TYPE` is this
 *   extension's own reading: a Properties string (`RECT`, `I`, or absent for
 *   the equivalent circle), never written back.
 */

import { EntityBlock, FieldData, MdpaModel } from "../types";
import { findPropertySet, propertyNumber, propertyValue, PropertySet } from "../propertiesParser";

/** A Properties string naming a beam profile. Kratos defines none; this item reads it. */
export const SECTION_TYPE_VARIABLE = "SECTION_TYPE";

/** Element data holding the user-defined local y axis of a beam (Kratos `LOCAL_AXIS_2`). */
export const LOCAL_AXIS_2_VARIABLE = "LOCAL_AXIS_2";

/** Roll about the beam axis, in radians (Kratos `ANG_ROT` in Properties). */
export const ANG_ROT_VARIABLE = "ANG_ROT";

/** VTK cell types that decode to a line, straight or quadratic. */
const VTK_LINE = 3;
const VTK_QUADRATIC_EDGE = 21;

/**
 * Block names that declare a shell surface even when the (dim, nodes) decode
 * cannot: Kratos 4-node shells (`ShellThinElement3D4N`,
 * `ShellThickElementCorotational3D4N`, `MITCThickShellElement3D4N`, …) decode
 * to TETRA by node count, exactly like a solid tet. Matching the family word
 * (display-layer only — parsing and the base mesh are untouched) is what lets
 * a real 4-node shell mesh get slabs. Stride 3 or 4 rows read as tri/quad
 * corners; anything else is skipped, never guessed.
 */
const SHELL_NAME_PATTERN = /shell/i;

function shellCorners(block: EntityBlock): 3 | 4 | undefined {
  if (block.vtkCellType !== undefined) {
    if (block.vtkCellType === 5 || block.vtkCellType === 22) return 3;
    if (block.vtkCellType === 9 || block.vtkCellType === 23 || block.vtkCellType === 28) return 4;
  }
  if (block.kind === "Elements" && SHELL_NAME_PATTERN.test(block.name) && (block.stride === 3 || block.stride === 4)) {
    return block.stride as 3 | 4;
  }
  return undefined;
}

/** What shape a beam cell draws as. `circle` is the equivalent-circle fallback. */
export type BeamProfileShape = "circle" | "rect" | "ibeam";

/** The section variables of one Properties set, as the slab and glyphs read them. */
export interface SectionRecord {
  propertyId: number;
  /** Shell thickness (Kratos `THICKNESS`); absent or <= 0 means no slab. */
  thickness?: number;
  /** Reference-surface offset from the midplane (`SHELL_OFFSET`, default 0). */
  shellOffset: number;
  /** Beam area (`CROSS_AREA`, from Properties or an Elemental field). */
  crossArea?: number;
  i22?: number;
  i33?: number;
  torsionalInertia?: number;
  /** Roll about the beam axis, radians (`ANG_ROT`, default 0). */
  angRot: number;
  /** Profile shape (`SECTION_TYPE`, default the equivalent circle). */
  shape: BeamProfileShape;
}

function sectionShapeOf(set: PropertySet): BeamProfileShape {
  const v = propertyValue(set, SECTION_TYPE_VARIABLE);
  const s = v && typeof v === "object" && "value" in v ? String((v as { value: unknown }).value) : "";
  const t = s.trim().toUpperCase();
  if (t === "RECT" || t === "RECTANGLE" || t === "BOX") return "rect";
  if (t === "I" || t === "IBEAM" || t === "I-BEAM" || t === "H") return "ibeam";
  return "circle";
}

/**
 * The section record of every Properties set that carries at least one section
 * variable. A set carrying none contributes nothing — the report stays quiet
 * about ordinary materials.
 */
export function sectionRecords(model: MdpaModel): SectionRecord[] {
  const out: SectionRecord[] = [];
  for (const set of model.properties ?? []) {
    const thickness = propertyNumber(set, "THICKNESS");
    const shellOffset = propertyNumber(set, "SHELL_OFFSET") ?? 0;
    const crossArea = propertyNumber(set, "CROSS_AREA");
    const i22 = propertyNumber(set, "I22");
    const i33 = propertyNumber(set, "I33");
    const torsionalInertia = propertyNumber(set, "TORSIONAL_INERTIA");
    const angRot = propertyNumber(set, ANG_ROT_VARIABLE) ?? 0;
    const shape = sectionShapeOf(set);
    const hasAny =
      (thickness !== undefined && Number.isFinite(thickness)) ||
      crossArea !== undefined ||
      i22 !== undefined ||
      i33 !== undefined ||
      torsionalInertia !== undefined ||
      (shellOffset !== 0 && Number.isFinite(shellOffset)) ||
      (angRot !== 0 && Number.isFinite(angRot)) ||
      shape !== "circle";
    if (!hasAny) continue;
    out.push({
      propertyId: set.id,
      ...(thickness !== undefined && Number.isFinite(thickness) ? { thickness } : {}),
      shellOffset: Number.isFinite(shellOffset) ? shellOffset : 0,
      ...(crossArea !== undefined && Number.isFinite(crossArea) ? { crossArea } : {}),
      ...(i22 !== undefined && Number.isFinite(i22) ? { i22 } : {}),
      ...(i33 !== undefined && Number.isFinite(i33) ? { i33 } : {}),
      ...(torsionalInertia !== undefined && Number.isFinite(torsionalInertia) ? { torsionalInertia } : {}),
      angRot: Number.isFinite(angRot) ? angRot : 0,
      shape,
    });
  }
  return out;
}

/** A shell surface cell and the section it extrudes with. */
export interface ShellCell {
  block: EntityBlock;
  /** Row within the block. */
  index: number;
  entityId: number;
  /** Corner node ids in file order. */
  corners: number[];
  /** Unit face normal from the corners' own winding (Newell). */
  normal: [number, number, number];
  thickness: number;
  /** Reference-surface offset from the midplane, in length units. */
  offset: number;
}

/** Face normal from the corner winding (Newell — robust for non-planar quads). */
export function newellNormal(coords: Array<readonly [number, number, number]>): [number, number, number] {
  let nx = 0;
  let ny = 0;
  let nz = 0;
  for (let i = 0; i < coords.length; i++) {
    const [x0, y0, z0] = coords[i];
    const [x1, y1, z1] = coords[(i + 1) % coords.length];
    nx += (y0 - y1) * (z0 + z1);
    ny += (z0 - z1) * (x0 + x1);
    nz += (x0 - x1) * (y0 + y1);
  }
  const len = Math.hypot(nx, ny, nz);
  return len > 0 ? [nx / len, ny / len, nz / len] : [0, 0, 1];
}

/**
 * Every Elements-kind surface cell whose Properties declare a positive
 * `THICKNESS`. Conditions are not shells: like the beam gate, the rule is
 * entity-kind-gated so a boundary skin never becomes a slab on its own say-so.
 * Quadratic cells extrude over their corner nodes only (the display
 * approximation; writers and ids are untouched). Cells with a missing node or
 * a degenerate (zero-area) winding are skipped and counted.
 */
export interface ShellBlockPlan {
  block: EntityBlock;
  corners: 3 | 4;
}

export interface ShellCellsKernel {
  compute(
    model: MdpaModel,
    blocks: readonly ShellBlockPlan[],
    sections: ReadonlyMap<number, { thickness: number; offset: number }>
  ): { cells: ShellCell[]; skipped: number };
}

function shellPropertySections(
  model: MdpaModel
): Map<number, { thickness: number; offset: number }> {
  const byProperty = new Map<number, { thickness: number; offset: number }>();
  for (const set of model.properties ?? []) {
    const t = propertyNumber(set, "THICKNESS");
    if (t !== undefined && Number.isFinite(t) && t > 0) {
      const o = propertyNumber(set, "SHELL_OFFSET") ?? 0;
      byProperty.set(set.id, { thickness: t, offset: Number.isFinite(o) ? o : 0 });
    }
  }
  return byProperty;
}

export function shellCells(
  model: MdpaModel,
  kernel?: ShellCellsKernel
): { cells: ShellCell[]; skipped: number } {
  if (!kernel) return shellCellsTs(model);
  if (model.nodeIds.length < model.nodeCount || model.coords.length < model.nodeCount * 3) {
    return shellCellsTs(model);
  }
  const plans: ShellBlockPlan[] = [];
  for (const block of model.blocks) {
    if (block.kind !== "Elements") continue;
    const corners = shellCorners(block);
    if (corners === undefined) continue;
    if (!block.entityIds || block.entityIds.length < block.count) return shellCellsTs(model);
    plans.push({ block, corners });
  }
  return kernel.compute(model, plans, shellPropertySections(model));
}

/** Pure TypeScript oracle/fallback for `shellCells`. */
export function shellCellsTs(model: MdpaModel): { cells: ShellCell[]; skipped: number } {
  const index = new Map<number, number>();
  for (let i = 0; i < model.nodeCount; i++) index.set(model.nodeIds[i], i);
  const byProperty = new Map<number, { thickness: number; offset: number }>();
  for (const set of model.properties ?? []) {
    const t = propertyNumber(set, "THICKNESS");
    if (t !== undefined && Number.isFinite(t) && t > 0) {
      const o = propertyNumber(set, "SHELL_OFFSET") ?? 0;
      byProperty.set(set.id, { thickness: t, offset: Number.isFinite(o) ? o : 0 });
    }
  }
  const cells: ShellCell[] = [];
  let skipped = 0;
  for (const block of model.blocks) {
    if (block.kind !== "Elements") continue;
    const corners = shellCorners(block);
    if (corners === undefined) continue;
    for (let i = 0; i < block.count; i++) {
      const pid = block.propertyIds?.[i];
      const section = pid !== undefined ? byProperty.get(pid) : undefined;
      if (!section) continue;
      const ids: number[] = [];
      let missing = false;
      for (let k = 0; k < corners; k++) {
        const nodeId = block.connectivity[i * block.stride + k];
        if (!index.has(nodeId)) {
          missing = true;
          break;
        }
        ids.push(nodeId);
      }
      if (missing) {
        skipped++;
        continue;
      }
      const pts = ids.map((id) => {
        const at = index.get(id)!;
        return [model.coords[at * 3], model.coords[at * 3 + 1], model.coords[at * 3 + 2]] as const;
      });
      const normal = newellNormal(pts);
      cells.push({
        block,
        index: i,
        entityId: block.entityIds[i],
        corners: ids,
        normal,
        thickness: section.thickness,
        offset: section.offset,
      });
    }
  }
  return { cells, skipped };
}

/** Node id -> coordinate, honouring an optional deformed-shape override. */
export type CoordOf = (nodeId: number) => readonly [number, number, number] | undefined;

function modelCoordOf(model: MdpaModel): CoordOf {
  const index = new Map<number, number>();
  for (let i = 0; i < model.nodeCount; i++) index.set(model.nodeIds[i], i);
  return (nodeId: number) => {
    const at = index.get(nodeId);
    return at === undefined
      ? undefined
      : [model.coords[at * 3], model.coords[at * 3 + 1], model.coords[at * 3 + 2]];
  };
}

function sub(a: readonly [number, number, number], b: readonly [number, number, number]): [number, number, number] {
  return [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
}

function normalize(v: [number, number, number]): [number, number, number] | undefined {
  const len = Math.hypot(v[0], v[1], v[2]);
  return len > 0 && Number.isFinite(len) ? [v[0] / len, v[1] / len, v[2] / len] : undefined;
}

function cross(a: readonly [number, number, number], b: readonly [number, number, number]): [number, number, number] {
  return [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
}

/**
 * Kratos' default local frame for a beam along unit x (`CalculateInitialLocalCS`
 * without `LOCAL_AXIS_2`): y = global z × x (with the two vertical-beam
 * special cases), z = x × y, then rotated about x by `ANG_ROT`.
 */
export function defaultBeamFrame(
  x: [number, number, number],
  angRot: number
): { y: [number, number, number]; z: [number, number, number] } {
  const eps = Number.EPSILON;
  let v2: [number, number, number];
  let v3: [number, number, number];
  if (Math.abs(x[2] - 1) < eps) {
    v2 = [0, 1, 0];
    v3 = [-1, 0, 0];
  } else if (Math.abs(x[2] + 1) < eps) {
    v2 = [0, 1, 0];
    v3 = [1, 0, 0];
  } else {
    const up: [number, number, number] = [0, 0, 1];
    v2 = normalize(cross(up, x))!;
    v3 = cross(x, v2);
    const l3 = Math.hypot(...v3);
    v3 = [v3[0] / l3, v3[1] / l3, v3[2] / l3];
  }
  if (Math.abs(angRot) > 0) {
    const c = Math.cos(angRot);
    const s = Math.sin(angRot);
    const y: [number, number, number] = [
      v2[0] * c + v3[0] * s,
      v2[1] * c + v3[1] * s,
      v2[2] * c + v3[2] * s,
    ];
    const z: [number, number, number] = [
      v3[0] * c - v2[0] * s,
      v3[1] * c - v2[1] * s,
      v3[2] * c - v2[2] * s,
    ];
    const ly = Math.hypot(...y);
    const lz = Math.hypot(...z);
    return {
      y: [y[0] / ly, y[1] / ly, y[2] / ly],
      z: [z[0] / lz, z[1] / lz, z[2] / lz],
    };
  }
  return { y: v2, z: v3 };
}

export interface BeamAxesOptions {
  /** Draw line Conditions/Geometries too, not just Elements. Default false. */
  includeConditions?: boolean;
  coordOf?: CoordOf;
}

export interface BeamLocalAxesResult {
  x: Float32Array;
  y: Float32Array;
  z: Float32Array;
  order: { block: EntityBlock; index: number }[];
  unresolvable: number;
}

export interface BeamLocalAxesKernel {
  compute(
    model: MdpaModel,
    opts: { includeConditions: boolean },
    angByProperty: ReadonlyMap<number, number>,
    elementalAxis2: FieldData | undefined,
    conditionalAxis2: FieldData | undefined
  ): BeamLocalAxesResult;
}

function localAxis2Field(model: MdpaModel, kind: "Elemental" | "Conditional"): FieldData | undefined {
  return model.fields.find(
    (f) => f.kind === kind && f.variable === LOCAL_AXIS_2_VARIABLE && f.components === 3
  );
}

function beamAngByProperty(model: MdpaModel): Map<number, number> {
  const angByProperty = new Map<number, number>();
  for (const set of model.properties ?? []) {
    const a = propertyNumber(set, ANG_ROT_VARIABLE);
    if (a !== undefined && Number.isFinite(a) && a !== 0) angByProperty.set(set.id, a);
  }
  return angByProperty;
}

/**
 * The local frame of every drawn line cell: x along the endpoints, y from an
 * Elemental/Conditional `LOCAL_AXIS_2` field at the cell's id (orthonormalised
 * against x, then z = x × y), else Kratos' default rule above. A `LOCAL_AXIS_2`
 * parallel to the beam is what Kratos itself refuses ("LOCAL_AXIS_3 has length
 * 0"): it falls back to the default rule here rather than dropping the cell,
 * and the cell is NOT counted unresolvable for it. Unresolvable means only
 * what no frame can be built from: a missing endpoint or a zero-length cell
 * (the same cells `buildBeamSegments` skips).
 */
export function beamLocalAxes(
  model: MdpaModel,
  opts: BeamAxesOptions = {},
  kernel?: BeamLocalAxesKernel
): BeamLocalAxesResult {
  if (!kernel || opts.coordOf) return beamLocalAxesTs(model, opts);
  return kernel.compute(
    model,
    { includeConditions: !!opts.includeConditions },
    beamAngByProperty(model),
    localAxis2Field(model, "Elemental"),
    localAxis2Field(model, "Conditional")
  );
}

/** Pure TypeScript oracle/fallback for `beamLocalAxes`. */
export function beamLocalAxesTs(
  model: MdpaModel,
  opts: BeamAxesOptions = {}
): BeamLocalAxesResult {
  const coordOf = opts.coordOf ?? modelCoordOf(model);
  const angByProperty = new Map<number, number>();
  for (const set of model.properties ?? []) {
    const a = propertyNumber(set, ANG_ROT_VARIABLE);
    if (a !== undefined && Number.isFinite(a) && a !== 0) angByProperty.set(set.id, a);
  }
  const axis2 = (kind: "Elemental" | "Conditional"): Map<number, [number, number, number]> | undefined => {
    const field = model.fields.find((f) => f.kind === kind && f.variable === LOCAL_AXIS_2_VARIABLE && f.components === 3);
    if (!field) return undefined;
    const out = new Map<number, [number, number, number]>();
    for (let i = 0; i < field.ids.length; i++) {
      out.set(field.ids[i], [field.values[i * 3], field.values[i * 3 + 1], field.values[i * 3 + 2]]);
    }
    return out;
  };
  const elemental2 = axis2("Elemental");
  const conditional2 = axis2("Conditional");

  const xs: number[] = [];
  const ys: number[] = [];
  const zs: number[] = [];
  const order: { block: EntityBlock; index: number }[] = [];
  let unresolvable = 0;
  for (const block of model.blocks) {
    if (block.vtkCellType !== VTK_LINE && block.vtkCellType !== VTK_QUADRATIC_EDGE) continue;
    if (block.kind !== "Elements" && !opts.includeConditions) continue;
    for (let i = 0; i < block.count; i++) {
      const a = coordOf(block.connectivity[i * block.stride]);
      const c = coordOf(block.connectivity[i * block.stride + 1]);
      if (!a || !c) {
        unresolvable++;
        continue;
      }
      const dir = normalize(sub(c, a));
      if (!dir) {
        unresolvable++;
        continue;
      }
      const pid = block.propertyIds?.[i];
      const angRot = pid !== undefined ? angByProperty.get(pid) ?? 0 : 0;
      const given = (block.kind === "Elements" ? elemental2 : conditional2)?.get(block.entityIds[i]);
      let y: [number, number, number];
      let z: [number, number, number];
      if (given) {
        // Kratos: z = x × y(user), and a zero cross product is the refusal.
        const zn = normalize(cross(dir, given));
        if (zn) {
          const yn = normalize(cross(zn, dir))!;
          y = yn;
          z = zn;
        } else {
          ({ y, z } = defaultBeamFrame(dir, angRot));
        }
      } else {
        ({ y, z } = defaultBeamFrame(dir, angRot));
      }
      xs.push(...dir);
      ys.push(...y);
      zs.push(...z);
      order.push({ block, index: i });
    }
  }
  return {
    x: Float32Array.from(xs),
    y: Float32Array.from(ys),
    z: Float32Array.from(zs),
    order,
    unresolvable,
  };
}

/** Width (local z) and height (local y) of a rectangular section. */
export interface RectDims {
  h: number;
  w: number;
}

/**
 * Rectangular section from area and second moments: with A = w·h,
 * I22 = h·w³/12 (about local y) and I33 = w·h³/12 (about local z),
 * w = √(12·I22/A) and h = √(12·I33/A). Refuses an inconsistent triple
 * (|w·h − A|/A above 25 %) or a non-positive input rather than drawing a
 * section the numbers do not describe.
 */
export function rectDimsFromInertias(area: number, i22: number, i33: number): RectDims | undefined {
  if (!(area > 0) || !(i22 > 0) || !(i33 > 0)) return undefined;
  if (![area, i22, i33].every(Number.isFinite)) return undefined;
  const w = Math.sqrt((12 * i22) / area);
  const h = Math.sqrt((12 * i33) / area);
  if (![w, h].every((v) => Number.isFinite(v) && v > 0)) return undefined;
  if (Math.abs((w * h - area) / area) > 0.25) return undefined;
  return { h, w };
}

/** A doubly-symmetric I section: total height, flange width, flange/web thickness. */
export interface IBeamDims {
  h: number;
  w: number;
  tf: number;
  tw: number;
}

/**
 * I-section from area and second moments, assuming equal flange and web
 * thickness (one assumption for four unknowns over three equations). The area
 * equation is quadratic in t, so t is solved exactly for each (h, w) and only
 * the two inertia residuals are minimized by coordinate descent with a
 * shrinking step. Refuses non-convergence or an inconsistent triple rather
 * than drawing a fiction.
 */
export function iBeamDimsFromInertias(area: number, i22: number, i33: number): IBeamDims | undefined {
  if (!(area > 0) || !(i22 > 0) || !(i33 > 0)) return undefined;
  if (![area, i22, i33].every(Number.isFinite)) return undefined;
  const iBeamResiduals = (h: number, w: number): { r: number; t: number } => {
    // 2t² − (2w+h)t + A = 0 → the smaller root (the larger exceeds the section).
    const disc = (2 * w + h) * (2 * w + h) - 8 * area;
    if (!(disc > 0)) return { r: Infinity, t: NaN };
    const t = ((2 * w + h) - Math.sqrt(disc)) / 4;
    if (!(t > 0) || !(2 * t < h) || !(t < w)) return { r: Infinity, t: NaN };
    const a = 2 * w * t + (h - 2 * t) * t;
    const iz = (w * h ** 3 - (w - t) * (h - 2 * t) ** 3) / 12;
    const iy = (2 * t * w ** 3 + (h - 2 * t) * t ** 3) / 12;
    if (!(iz > 0) || !(iy > 0)) return { r: Infinity, t: NaN };
    const ry = (iy - i22) / i22;
    const rz = (iz - i33) / i33;
    // The area holds exactly by construction; keep a guard term anyway.
    const ra = (a - area) / area;
    return { r: ry * ry + rz * rz + ra * ra, t };
  };
  // The rectangular solution has the right order of magnitude for h and w.
  const rect = rectDimsFromInertias(area, i22, i33);
  let h = rect?.h ?? Math.sqrt(area * 2);
  let w = rect?.w ?? Math.sqrt(area / 2);
  let { r: best } = iBeamResiduals(h, w);
  if (!Number.isFinite(best)) {
    h = Math.sqrt(area * 2);
    w = Math.sqrt(area / 2);
    best = iBeamResiduals(h, w).r;
  }
  let step = 0.25;
  for (let iter = 0; iter < 500 && step > 1e-9; iter++) {
    let improved = false;
    for (const [get, set] of [
      [() => h, (v: number) => { h = v; }],
      [() => w, (v: number) => { w = v; }],
    ] as const) {
      for (const dir of [1, -1]) {
        const v0 = get();
        set(v0 * (1 + dir * step));
        const { r } = iBeamResiduals(h, w);
        if (r < best) {
          best = r;
          improved = true;
        } else {
          set(v0);
        }
      }
    }
    if (!improved) step *= 0.5;
    if (best < 1e-12) break;
  }
  if (!(best < 0.0025)) return undefined; // ~5 % per-equation mismatch at worst
  const { t } = iBeamResiduals(h, w);
  if (!(t > 0) || !(2 * t < h) || !(t < w)) return undefined;
  return { h, w, tf: t, tw: t };
}

/** Per-cell profile assignment for the glyph layer. */
export interface BeamProfile {
  /** 0 = circle, 1 = rect, 2 = I-beam. */
  shape: 0 | 1 | 2;
  /** Cross-section height (local y) and width (local z); circle: diameter both. */
  h: number;
  w: number;
  /** True when the circle stands in for a section the numbers refused. */
  equivalent: boolean;
}

export interface BeamDrawingOptions {
  includeConditions?: boolean;
  fallbackDiameter?: number;
  coordOf?: CoordOf;
}

/** Per-Properties inputs for the drawing kernel. */
export interface BeamPropertyProfile {
  /** CROSS_AREA (last matching set wins, like the Map oracle). NaN when absent. */
  area: number;
  /** I22 from the first matching set; NaN when absent or invalid. */
  i22: number;
  /** I33 from the first matching set; NaN when absent or invalid. */
  i33: number;
  /** SECTION_TYPE from the first matching set: 0 circle, 1 rect, 2 I-beam. */
  shape: 0 | 1 | 2;
}

export interface BeamDrawingKernel {
  build(
    model: MdpaModel,
    opts: { includeConditions: boolean; fallbackDiameter: number },
    field: FieldData | undefined,
    propertyInfo: ReadonlyMap<number, BeamPropertyProfile>
  ): BeamDrawing;
}

function fallbackDiameterOf(value: number | undefined): number {
  return value !== undefined && Number.isFinite(value) && value > 0 ? value : 1;
}

function drawingAreaField(model: MdpaModel): FieldData | undefined {
  return (
    model.fields.find((f) => f.kind === "Elemental" && f.variable === "CROSS_AREA" && f.components === 1) ??
    model.fields.find((f) => f.kind === "Conditional" && f.variable === "CROSS_AREA" && f.components === 1)
  );
}

function drawingPropertyInfo(model: MdpaModel): Map<number, BeamPropertyProfile> {
  const out = new Map<number, BeamPropertyProfile>();
  const shapeCode = (shape: BeamProfileShape): 0 | 1 | 2 =>
    shape === "rect" ? 1 : shape === "ibeam" ? 2 : 0;
  for (const set of model.properties ?? []) {
    const area = propertyNumber(set, "CROSS_AREA");
    const existing = out.get(set.id);
    if (!existing) {
      const i22 = propertyNumber(set, "I22");
      const i33 = propertyNumber(set, "I33");
      out.set(set.id, {
        area: area !== undefined ? area : Number.NaN,
        i22: i22 !== undefined && Number.isFinite(i22) && i22 > 0 ? i22 : Number.NaN,
        i33: i33 !== undefined && Number.isFinite(i33) && i33 > 0 ? i33 : Number.NaN,
        shape: shapeCode(sectionShapeOf(set)),
      });
    } else if (area !== undefined) {
      existing.area = area;
    }
  }
  return out;
}

/**
 * Everything one drawn line cell needs, in `buildBeamSegments` order (same
 * block walk, same `includeConditions` gate, same zero-length/missing skips):
 * the glyph anchor and endpoint vector plus its profile. A cell draws its
 * Properties shape when `SECTION_TYPE` names one AND its dimensions solve;
 * every other sectioned cell — and every unsectioned one — draws the
 * equivalent circle from `CROSS_AREA` (or the panel constant), labelled as
 * equivalent. The circle diameter matches `radiusFromArea`, so a circle-only
 * mesh is pixel-identical with or without this module.
 */
export interface BeamDrawing {
  /** Midpoint xyz per drawn cell — the glyph anchor. */
  centers: Float32Array;
  /** Endpoint-to-endpoint vector per drawn cell. */
  axes: Float32Array;
  /** One profile per drawn cell (circle: diameter in h and w). */
  profiles: BeamProfile[];
  /** How many circles stand in for a refused or unnamed section. */
  equivalent: number;
  /** Cells skipped for a missing endpoint or zero length. */
  skipped: number;
}

export function buildBeamDrawing(
  model: MdpaModel,
  opts: BeamDrawingOptions = {},
  kernel?: BeamDrawingKernel
): BeamDrawing {
  if (!kernel || opts.coordOf) return buildBeamDrawingTs(model, opts);
  return kernel.build(
    model,
    {
      includeConditions: !!opts.includeConditions,
      fallbackDiameter: fallbackDiameterOf(opts.fallbackDiameter),
    },
    drawingAreaField(model),
    drawingPropertyInfo(model)
  );
}

/** Pure TypeScript oracle/fallback for `buildBeamDrawing`. */
export function buildBeamDrawingTs(
  model: MdpaModel,
  opts: BeamDrawingOptions = {}
): BeamDrawing {
  const fallbackDiameter =
    opts.fallbackDiameter !== undefined && Number.isFinite(opts.fallbackDiameter) && opts.fallbackDiameter > 0
      ? opts.fallbackDiameter
      : 1;
  const coordOf = opts.coordOf ?? modelCoordOf(model);
  const areaOf = (() => {
    const byId = new Map<number, number>();
    const field =
      model.fields.find((f) => f.kind === "Elemental" && f.variable === "CROSS_AREA" && f.components === 1) ??
      model.fields.find((f) => f.kind === "Conditional" && f.variable === "CROSS_AREA" && f.components === 1);
    if (field) for (let i = 0; i < field.ids.length; i++) byId.set(field.ids[i], field.values[i]);
    const byProperty = new Map<number, number>();
    for (const set of model.properties ?? []) {
      const a = propertyNumber(set, "CROSS_AREA");
      if (a !== undefined) byProperty.set(set.id, a);
    }
    return (block: EntityBlock, i: number): number | undefined => {
      const pid = block.propertyIds?.[i];
      if (pid !== undefined) {
        const a = byProperty.get(pid);
        if (a !== undefined && Number.isFinite(a) && a > 0) return a;
      }
      const v = byId.get(block.entityIds[i]);
      return v !== undefined && Number.isFinite(v) && v > 0 ? v : undefined;
    };
  })();
  const inertiasOf = (block: EntityBlock, i: number): { i22?: number; i33?: number; shape: BeamProfileShape } => {
    const pid = block.propertyIds?.[i];
    const set = pid !== undefined ? findPropertySet(model.properties ?? [], pid) : undefined;
    const num = (name: string): number | undefined => {
      if (!set) return undefined;
      const v = propertyNumber(set, name);
      return v !== undefined && Number.isFinite(v) && v > 0 ? v : undefined;
    };
    const shape: BeamProfileShape = set ? sectionShapeOf(set) : "circle";
    return { i22: num("I22"), i33: num("I33"), shape };
  };

  const centers: number[] = [];
  const axes: number[] = [];
  const profiles: BeamProfile[] = [];
  let equivalent = 0;
  let skipped = 0;
  for (const block of model.blocks) {
    if (block.vtkCellType !== VTK_LINE && block.vtkCellType !== VTK_QUADRATIC_EDGE) continue;
    if (block.kind !== "Elements" && !opts.includeConditions) continue;
    for (let i = 0; i < block.count; i++) {
      const a = coordOf(block.connectivity[i * block.stride]);
      const c = coordOf(block.connectivity[i * block.stride + 1]);
      if (!a || !c || !(Math.abs(c[0] - a[0]) + Math.abs(c[1] - a[1]) + Math.abs(c[2] - a[2]) > 0)) {
        skipped++;
        continue;
      }
      centers.push((a[0] + c[0]) / 2, (a[1] + c[1]) / 2, (a[2] + c[2]) / 2);
      axes.push(c[0] - a[0], c[1] - a[1], c[2] - a[2]);
      const area = areaOf(block, i);
      const { i22, i33, shape } = inertiasOf(block, i);
      const circle = (d: number): BeamProfile => ({ shape: 0, h: d, w: d, equivalent: true });
      if (area === undefined) {
        profiles.push(circle(fallbackDiameter));
        equivalent++;
        continue;
      }
      if (shape === "rect" && i22 !== undefined && i33 !== undefined) {
        const dims = rectDimsFromInertias(area, i22, i33);
        if (dims) {
          profiles.push({ shape: 1, h: dims.h, w: dims.w, equivalent: false });
          continue;
        }
      } else if (shape === "ibeam" && i22 !== undefined && i33 !== undefined) {
        const dims = iBeamDimsFromInertias(area, i22, i33);
        if (dims) {
          profiles.push({ shape: 2, h: dims.h, w: dims.w, equivalent: false });
          continue;
        }
      }
      const d = 2 * Math.sqrt(area / Math.PI);
      profiles.push(circle(d));
      equivalent++;
    }
  }
  return {
    centers: Float32Array.from(centers),
    axes: Float32Array.from(axes),
    profiles,
    equivalent,
    skipped,
  };
}

/**
 * One profile per drawn line cell — the shape assignment half of
 * `buildBeamDrawing`, for callers that only need the assignment (tests, the
 * MCP report) and not the anchors.
 */
export function beamProfiles(
  model: MdpaModel,
  opts: BeamDrawingOptions = {},
  kernel?: BeamDrawingKernel
): { profiles: BeamProfile[]; equivalent: number } {
  const { profiles, equivalent } = buildBeamDrawing(model, opts, kernel);
  return { profiles, equivalent };
}

/**
 * Uniform-grid decimation of glyph anchors to a stated cap, first per cell —
 * zooming in never changes which anchors survive, only how many are on
 * screen. Returns the kept indices in input order.
 */
export function decimateAnchors(points: Float32Array, cap: number): number[] {
  const n = points.length / 3;
  if (!(cap > 0) || n <= cap) return Array.from({ length: n }, (_, i) => i);
  let minX = Infinity;
  let minY = Infinity;
  let minZ = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  let maxZ = -Infinity;
  for (let i = 0; i < n; i++) {
    const x = points[i * 3];
    const y = points[i * 3 + 1];
    const z = points[i * 3 + 2];
    if (x < minX) minX = x;
    if (y < minY) minY = y;
    if (z < minZ) minZ = z;
    if (x > maxX) maxX = x;
    if (y > maxY) maxY = y;
    if (z > maxZ) maxZ = z;
  }
  const span = Math.max(maxX - minX, maxY - minY, maxZ - minZ);
  // About `cap` cells over the bounding box: a spread-out layer keeps of the
  // order of `cap` anchors, a clustered one fewer. First per cell wins, so
  // the survivor set never changes as cells are added elsewhere.
  const perSide = Math.max(1, Math.ceil(Math.cbrt(cap)));
  const size = span / perSide || 1;
  const seen = new Set<number>();
  const kept: number[] = [];
  for (let i = 0; i < n; i++) {
    const gx = Math.floor((points[i * 3] - minX) / size);
    const gy = Math.floor((points[i * 3 + 1] - minY) / size);
    const gz = Math.floor((points[i * 3 + 2] - minZ) / size);
    const key = (gx * 73856093) ^ (gy * 19349663) ^ (gz * 83492791);
    if (seen.has(key)) continue;
    seen.add(key);
    kept.push(i);
  }
  return kept;
}

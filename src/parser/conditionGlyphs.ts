/**
 * Condition glyphs and load preview (roadmap item 100).
 *
 * Pure (no vscode / DOM): from a case's assignments, derive what the viewer can
 * draw before solving — the point of a remote force and its link to the face,
 * support markers on fixed parts, load/pressure arrows
 * scaled by their values, a gravity arrow, inlet/outlet markers — and the
 * per-node/per-face values a condition will write, evaluated through the same
 * expression/table machinery generation uses (items 56, 92), so the preview is
 * what the case files will contain. Display only: nothing here is written.
 */

import type { Assignment, CaseState, ConditionSpec, JsonValue, ProblemtypeDeclaration } from "../problemtype/types";
import type { FieldData, MdpaModel } from "./types";
import { subModelPartNodeIds } from "../parser/subModelPartExtract";
import { findSubModelPart } from "../parser/subModelPartExtract";
import { evaluateParameters, kratosFunctionPlan, resolveFieldExpression } from "../problemtype/caseExpressions";
import { interpolateRows, isTableValue, parseTableText } from "../problemtype/caseTables";
import { parseSizeExpr } from "../parser/sizeExpr";
import { rollerNormal } from "../problemtype/rollerNormal";
import { isRemoteLoad } from "../problemtype/remoteLoad";

export interface ConditionGlyphData {
  /** Support marker positions (xyz per marker). */
  supports: Float32Array;
  /** Arrow anchors, vectors and magnitudes (quiver data). */
  arrowPoints: Float32Array;
  arrowVectors: Float32Array;
  arrowMagnitudes: Float32Array;
  /** Points a load acts at away from the mesh (xyz per point). */
  remotePoints: Float32Array;
  /** Remote load links and roller direction bars (xyz xyz per segment). */
  links: Float32Array;
  /** Human-readable reasons nothing was drawn for an assignment. */
  notes: string[];
}

const MAX_SUPPORTS_PER_ASSIGNMENT = 1000;
const MAX_ARROWS_PER_ASSIGNMENT = 300;
const MAX_LINKS_PER_ASSIGNMENT = 24;

function asNum(v: JsonValue | undefined): number | undefined {
  return typeof v === "number" && Number.isFinite(v) ? v : undefined;
}

function asVec3(v: JsonValue | undefined): [number, number, number] | undefined {
  if (!Array.isArray(v) || v.length !== 3) return undefined;
  const n = v.map((x) => (typeof x === "number" ? x : Number(x)));
  return n.every((x) => Number.isFinite(x)) ? ([n[0], n[1], n[2]] as [number, number, number]) : undefined;
}

function modelCentroid(model: MdpaModel): [number, number, number] {
  return [
    (model.bounds.min[0] + model.bounds.max[0]) / 2,
    (model.bounds.min[1] + model.bounds.max[1]) / 2,
    (model.bounds.min[2] + model.bounds.max[2]) / 2,
  ];
}

/** Decimated node positions of a part (stride-sampled to the cap), model order. */
function partNodePositions(model: MdpaModel, smpPath: string, cap: number): Float32Array | undefined {
  const set = subModelPartNodeIds(model, smpPath);
  if (!set || set.size === 0) return undefined;
  const stride = Math.max(1, Math.ceil(set.size / cap));
  const out: number[] = [];
  let seen = 0;
  for (let i = 0; i < model.nodeCount; i++) {
    if (!set.has(model.nodeIds[i])) continue;
    if (seen++ % stride !== 0) continue;
    out.push(model.coords[i * 3], model.coords[i * 3 + 1], model.coords[i * 3 + 2]);
  }
  return Float32Array.from(out);
}

interface FaceInfo {
  centroid: [number, number, number];
  normal: [number, number, number];
  entityId: number;
}

/** Face centroids + unit normals of the part's surface/line cells. */
function partFaces(model: MdpaModel, smpPath: string, cap: number): FaceInfo[] {
  const part = findSubModelPart(model, smpPath);
  if (!part) return [];
  const indexOf = new Map<number, number>();
  for (let i = 0; i < model.nodeCount; i++) indexOf.set(model.nodeIds[i], i);
  const faces: FaceInfo[] = [];
  const consider = (block: MdpaModel["blocks"][number], ids: Int32Array): void => {
    const set = new Set(ids);
    if (set.size === 0) return;
    for (let i = 0; i < block.count; i++) {
      if (!set.has(block.entityIds[i])) continue;
      const base = i * block.stride;
      const pts: [number, number, number][] = [];
      let ok = true;
      for (let k = 0; k < block.stride; k++) {
        const at = indexOf.get(block.connectivity[base + k]);
        if (at === undefined) { ok = false; break; }
        pts.push([model.coords[at * 3], model.coords[at * 3 + 1], model.coords[at * 3 + 2]]);
      }
      if (!ok || pts.length < 2) continue;
      const c: [number, number, number] = [0, 0, 0];
      for (const p of pts) { c[0] += p[0]; c[1] += p[1]; c[2] += p[2]; }
      c[0] /= pts.length; c[1] /= pts.length; c[2] /= pts.length;
      let n: [number, number, number] = [0, 0, 0];
      if (pts.length >= 3) {
        const u = [pts[1][0] - pts[0][0], pts[1][1] - pts[0][1], pts[1][2] - pts[0][2]];
        const v = [pts[2][0] - pts[0][0], pts[2][1] - pts[0][1], pts[2][2] - pts[0][2]];
        n = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]];
        const len = Math.hypot(n[0], n[1], n[2]);
        if (len < 1e-12) continue;
        n = [n[0] / len, n[1] / len, n[2] / len];
      }
      faces.push({ centroid: c, normal: n, entityId: block.entityIds[i] });
    }
  };
  for (const block of model.blocks) {
    if (block.kind === "Conditions") consider(block, part.conditionIds);
    else if (block.kind === "Elements") consider(block, part.elementIds);
  }
  if (faces.length <= cap) return faces;
  const stride = Math.ceil(faces.length / cap);
  return faces.filter((_, i) => i % stride === 0);
}

const INLETS = new Set(["inlet", "twoFluidsInlet"]);
const OUTLETS = new Set(["outlet", "farField"]);

/** Derives drawable glyphs from the case's assignments. */
export function conditionGlyphs(
  model: MdpaModel,
  decl: ProblemtypeDeclaration,
  state: CaseState
): ConditionGlyphData {
  const byId = new Map(decl.conditions.map((c) => [c.id, c]));
  const supports: number[] = [];
  const arrowPoints: number[] = [];
  const arrowVectors: number[] = [];
  const arrowMagnitudes: number[] = [];
  const remotePoints: number[] = [];
  const links: number[] = [];
  const notes: string[] = [];
  const centre = modelCentroid(model);

  const pushArrow = (at: [number, number, number], vec: [number, number, number]): void => {
    const mag = Math.hypot(vec[0], vec[1], vec[2]);
    if (!(mag > 0) || !Number.isFinite(mag)) return;
    arrowPoints.push(at[0], at[1], at[2]);
    arrowVectors.push(vec[0], vec[1], vec[2]);
    arrowMagnitudes.push(mag);
  };

  for (const a of state.assignments) {
    if (a.enabled === false) continue;
    const cond = byId.get(a.conditionId);
    if (!cond) continue;
    if (cond.id === decl.partsCondition) continue;
    const isFixed = a.values.constrained === true;
    const label = `${cond.label} on ${a.smpPath}`;

    // Remote force and moment: the point, spokes to the face, and the force at the point.
    if (isRemoteLoad(cond.id)) {
      const point = asVec3(a.values.point);
      const faces = point ? partFaces(model, a.smpPath, MAX_LINKS_PER_ASSIGNMENT) : [];
      if (!point) notes.push(`${label}: the point needs three numbers — nothing drawn.`);
      else if (faces.length === 0) notes.push(`${label}: the part has no faces in this mesh — nothing drawn.`);
      else {
        remotePoints.push(...point);
        for (const f of faces) links.push(...point, ...f.centroid);
        const force = asVec3(a.values.force);
        if (force) pushArrow(point, force);
      }
      continue;
    }

    if ((cond.category ?? derivedCategory(cond)) === "constraints" && isFixed) {
      const pts = partNodePositions(model, a.smpPath, MAX_SUPPORTS_PER_ASSIGNMENT);
      if (!pts) {
        notes.push(`${label}: the part has no nodes in this mesh — nothing drawn.`);
        continue;
      }
      supports.push(...pts);
      continue;
    }
    // Discrete conditions (roadmap item 95): markers/arrows read from the same assignments.
    if (cond.id === "rollerXY") {
      const pts = partNodePositions(model, a.smpPath, MAX_SUPPORTS_PER_ASSIGNMENT);
      if (!pts) notes.push(`${label}: no support nodes.`);
      else {
        const { min, max } = model.bounds;
        const half = 0.025 * Math.hypot(max[0] - min[0], max[1] - min[1]);
        const bars: number[] = [];
        try {
          const normal = rollerNormal(a.values, a.smpPath);
          for (let i = 0; i < pts.length; i += 3) {
            const x = pts[i], y = pts[i + 1], z = pts[i + 2];
            const [nx, ny] = normal(x, y);
            bars.push(x - half * nx, y - half * ny, z, x + half * nx, y + half * ny, z);
          }
          supports.push(...pts);
          links.push(...bars);
        } catch (error) {
          notes.push(String(error));
        }
      }
      continue;
    }
    if (cond.id === "pointMass") {
      const pts = partNodePositions(model, a.smpPath, MAX_SUPPORTS_PER_ASSIGNMENT);
      if (!pts) notes.push(`${label}: the part has no nodes in this mesh — nothing drawn.`);
      else supports.push(...pts);
      continue;
    }
    if (cond.id === "rigidLink" || cond.id === "cyclicLink") {
      const masterPath = typeof a.values.masterPart === "string" ? a.values.masterPart : "";
      const pts = masterPath ? partNodePositions(model, masterPath, MAX_SUPPORTS_PER_ASSIGNMENT) : undefined;
      if (!pts) notes.push(`${label}: master part "${masterPath || "(none)"}" has no nodes in this mesh — nothing drawn.`);
      else supports.push(...pts);
      continue;
    }
    if (cond.id === "spring") {
      const pts = partNodePositions(model, a.smpPath, MAX_ARROWS_PER_ASSIGNMENT);
      if (!pts) {
        notes.push(`${label}: the part has no nodes in this mesh — nothing drawn.`);
        continue;
      }
      const stiff = asVec3(a.values.stiffness);
      const mag = stiff ? Math.hypot(stiff[0], stiff[1], stiff[2]) : 0;
      const partnerPath = typeof a.values.partnerPart === "string" ? a.values.partnerPart : "";
      const pPts = partnerPath ? partNodePositions(model, partnerPath, 1) : undefined;
      const target: [number, number, number] = pPts ? [pPts[0], pPts[1], pPts[2]] : centre;
      for (let i = 0; i < pts.length; i += 3) {
        const at: [number, number, number] = [pts[i], pts[i + 1], pts[i + 2]];
        const d: [number, number, number] = [target[0] - at[0], target[1] - at[1], target[2] - at[2]];
        const len = Math.hypot(d[0], d[1], d[2]) || 1;
        pushArrow(at, [(d[0] / len) * mag, (d[1] / len) * mag, (d[2] / len) * mag]);
      }
      continue;
    }
    if ((cond.category ?? derivedCategory(cond)) === "constraints") continue;

    const modulus = asNum(a.values.modulus);
    const direction = asVec3(a.values.direction);
    const value = asNum(a.values.value);

    // Centrifugal (roadmap item 98): one radial arrow at the part centroid.
    if (cond.id === "centrifugal") {
      const pts = partNodePositions(model, a.smpPath, 1);
      if (!pts) {
        notes.push(`${label}: the part has no nodes in this mesh — nothing drawn.`);
        continue;
      }
      const axis = typeof a.values.axis === "string" ? a.values.axis : "z";
      const omega = asNum(a.values.omega) ?? 0;
      const at: [number, number, number] = [pts[0], pts[1], pts[2]];
      const radial: [number, number, number] =
        axis === "x" ? [0, at[1], at[2]] : axis === "y" ? [at[0], 0, at[2]] : [at[0], at[1], 0];
      const r = Math.hypot(radial[0], radial[1], radial[2]);
      if (r > 1e-12 && omega !== 0) {
        const k = omega * omega;
        pushArrow(at, [radial[0] * k, radial[1] * k, radial[2] * k]);
      }
      continue;
    }

    // Volume loads (self weight): one arrow at the part centroid.
    if (cond.target === "volume" && modulus !== undefined && direction) {
      const pts = partNodePositions(model, a.smpPath, 1);
      if (!pts) {
        notes.push(`${label}: the part has no nodes in this mesh — nothing drawn.`);
        continue;
      }
      const len = Math.hypot(direction[0], direction[1], direction[2]);
      if (len < 1e-12) {
        notes.push(`${label}: the direction is zero — no arrow drawn.`);
        continue;
      }
      const k = modulus / len;
      pushArrow([pts[0], pts[1], pts[2]], [direction[0] * k, direction[1] * k, direction[2] * k]);
      continue;
    }

    // Inlet/outlet markers: toward (inlet) / away from (outlet) the model centre.
    if (INLETS.has(cond.id) || OUTLETS.has(cond.id)) {
      const pts = partNodePositions(model, a.smpPath, 1);
      if (!pts) {
        notes.push(`${label}: the part has no nodes in this mesh — nothing drawn.`);
        continue;
      }
      const at: [number, number, number] = [pts[0], pts[1], pts[2]];
      const dir: [number, number, number] = [centre[0] - at[0], centre[1] - at[1], centre[2] - at[2]];
      const s = INLETS.has(cond.id) ? 1 : -1;
      pushArrow(at, [dir[0] * s, dir[1] * s, dir[2] * s]);
      continue;
    }

    // Vector loads on nodes: arrows per node.
    if (modulus !== undefined && direction && (cond.target === "nodes" || cond.target === "any")) {
      const pts = partNodePositions(model, a.smpPath, MAX_ARROWS_PER_ASSIGNMENT);
      if (!pts) {
        notes.push(`${label}: the part has no nodes in this mesh — nothing drawn.`);
        continue;
      }
      const len = Math.hypot(direction[0], direction[1], direction[2]);
      if (len < 1e-12) {
        notes.push(`${label}: the direction is zero — no arrows drawn.`);
        continue;
      }
      const k = modulus / len;
      for (let i = 0; i < pts.length; i += 3) pushArrow([pts[i], pts[i + 1], pts[i + 2]], [direction[0] * k, direction[1] * k, direction[2] * k]);
      continue;
    }

    // Scalar surface loads (pressures): arrows along face normals.
    if (value !== undefined && cond.target === "surface") {
      const faces = partFaces(model, a.smpPath, MAX_ARROWS_PER_ASSIGNMENT);
      if (faces.length === 0) {
        notes.push(`${label}: the part has no faces in this mesh — nothing drawn.`);
        continue;
      }
      for (const f of faces) pushArrow(f.centroid, [-f.normal[0] * value, -f.normal[1] * value, -f.normal[2] * value]);
    }
  }

  return {
    supports: Float32Array.from(supports),
    arrowPoints: Float32Array.from(arrowPoints),
    arrowVectors: Float32Array.from(arrowVectors),
    arrowMagnitudes: Float32Array.from(arrowMagnitudes),
    remotePoints: Float32Array.from(remotePoints),
    links: Float32Array.from(links),
    notes,
  };
}

function derivedCategory(cond: ConditionSpec): string {
  if (cond.list.includes("initial")) return "initial";
  if (cond.list.includes("constraint")) return "constraints";
  if (cond.list.includes("load")) return "loads";
  return "other";
}

// --- Load preview ------------------------------------------------------------

/** The value one assignment field will write at a point/time, as generation resolves it. */
function previewValueAt(
  raw: JsonValue | undefined,
  fieldUnit: string | undefined,
  params: ReturnType<typeof evaluateParameters>,
  x: number, y: number, z: number, t: number
): number {
  if (typeof raw === "number") return raw;
  if (isTableValue(raw)) {
    try {
      return interpolateRows(parseTableText(raw), t);
    } catch {
      return Number.NaN;
    }
  }
  if (typeof raw === "string" && raw.trim() !== "") {
    const plan = kratosFunctionPlan(raw, fieldUnit, params, [t]);
    if (plan.text !== undefined && !plan.problem) {
      try {
        return parseSizeExpr(plan.text, ["x", "y", "z", "t"]).evaluate({ x, y, z, t });
      } catch {
        return Number.NaN;
      }
    }
    try {
      return resolveFieldExpression(raw, fieldUnit, params).value;
    } catch {
      return Number.NaN;
    }
  }
  return Number.NaN;
}

function targetVariableOf(cond: ConditionSpec): string {
  const params = (cond.processTemplate as { Parameters?: Record<string, unknown> } | undefined)?.Parameters;
  const name = params?.variable_name;
  return typeof name === "string" && name ? name : cond.id;
}

/**
 * The field an assignment will write, previewed: per node for nodal targets,
 * per face for surface targets, expressions evaluated at each point at `time`.
 */
export function previewConditionField(
  model: MdpaModel,
  decl: ProblemtypeDeclaration,
  state: CaseState,
  assignment: Assignment,
  time: number
): { field: FieldData } | { problem: string } {
  const cond = decl.conditions.find((c) => c.id === assignment.conditionId);
  if (!cond) return { problem: `Unknown condition "${assignment.conditionId}".` };
  const valueField = cond.fields.find((f) => f.id === "value") ?? cond.fields.find((f) => f.type === "number" || f.type === "vector3");
  if (!valueField) return { problem: `${cond.label} on ${assignment.smpPath}: this condition has no scalar value to preview.` };
  const params = evaluateParameters(state.parameters ?? []);
  const variable = `${targetVariableOf(cond)}_preview`;
  const raw = assignment.values[valueField.id];
  const isVector = valueField.type === "vector3";
  const comps = isVector ? 3 : 1;
  const at = (x: number, y: number, z: number, out: Float64Array, base: number): void => {
    for (let c = 0; c < comps; c++) {
      const v = isVector && Array.isArray(raw) ? raw[c] as JsonValue : raw as JsonValue;
      out[base + c] = previewValueAt(v, valueField.unit, params, x, y, z, time);
    }
  };

  if (cond.target === "surface") {
    const faces = partFaces(model, assignment.smpPath, Number.MAX_SAFE_INTEGER);
    if (faces.length === 0) return { problem: `${cond.label} on ${assignment.smpPath}: the part has no faces in this mesh.` };
    const values = new Float64Array(faces.length * comps);
    faces.forEach((f, i) => at(f.centroid[0], f.centroid[1], f.centroid[2], values, i * comps));
    return {
      field: {
        kind: "Elemental",
        variable,
        components: comps,
        ids: Int32Array.from(faces.map((f) => f.entityId)),
        values,
      },
    };
  }

  const set = subModelPartNodeIds(model, assignment.smpPath);
  if (!set || set.size === 0) return { problem: `${cond.label} on ${assignment.smpPath}: the part has no nodes in this mesh.` };
  const ids: number[] = [];
  const values: number[] = [];
  const buf = new Float64Array(comps);
  for (let i = 0; i < model.nodeCount; i++) {
    const id = model.nodeIds[i];
    if (!set.has(id)) continue;
    at(model.coords[i * 3], model.coords[i * 3 + 1], model.coords[i * 3 + 2], buf, 0);
    ids.push(id);
    values.push(...buf);
  }
  return {
    field: {
      kind: "Nodal",
      variable,
      components: comps,
      ids: Int32Array.from(ids),
      values: Float64Array.from(values),
    },
  };
}

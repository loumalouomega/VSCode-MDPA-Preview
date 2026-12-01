/**
 * Derived CFD flow quantities built on `gradientField.ts` (roadmap item 50).
 *
 * Pure module (no vscode / DOM / fs imports). Every preset exposes its
 * human-readable formula and derives its physical unit via `fieldDimensions.ts`.
 * Reference values (`refPressure`, `density`, `refSpeed`, `viscosity`) are
 * never silently defaulted: missing references throw a named error.
 */

import { MdpaDiagnostic, MdpaModel, FieldData, FieldDimensions } from "./types";
import { gradientFieldModel, GradientMethod } from "./gradientField";
import { attachNodalField } from "./meshioAdapter";
import { findSubModelPart } from "./subModelPartExtract";
import { VtkCellType } from "./geometryMap";
import { cellCategory } from "./writers/writerCommon";

export const FLOW_QUANTITY_NAMES = [
  "vorticity",
  "vorticityMagnitude",
  "qCriterion",
  "lambda2",
  "helicity",
  "strainRate",
  "pressureCoefficient",
  "totalPressure",
  "wallShearStress",
] as const;

export type FlowQuantityName = (typeof FLOW_QUANTITY_NAMES)[number];

export interface FlowQuantityMeta {
  name: FlowQuantityName;
  label: string;
  formula: string;
  components: number;
  unit: string;
  dimensions: FieldDimensions;
}

// 7-exponent SI vector: [M, L, T, I, Theta, N, J]
const DIM_INV_TIME: FieldDimensions = { exponents: [0, 0, -1, 0, 0, 0, 0] };
const DIM_INV_TIME2: FieldDimensions = { exponents: [0, 0, -2, 0, 0, 0, 0] };
const DIM_HELICITY: FieldDimensions = { exponents: [0, 1, -2, 0, 0, 0, 0] };
const DIM_PRESSURE: FieldDimensions = { exponents: [1, -1, -2, 0, 0, 0, 0] };
const DIM_LESS: FieldDimensions = { exponents: [0, 0, 0, 0, 0, 0, 0] };

export const FLOW_QUANTITY_META: Readonly<Record<FlowQuantityName, FlowQuantityMeta>> = {
  vorticity: {
    name: "vorticity",
    label: "Vorticity",
    formula: "ω = ∇ × u",
    components: 3,
    unit: "1/s",
    dimensions: DIM_INV_TIME,
  },
  vorticityMagnitude: {
    name: "vorticityMagnitude",
    label: "Vorticity magnitude",
    formula: "|ω| = |∇ × u|",
    components: 1,
    unit: "1/s",
    dimensions: DIM_INV_TIME,
  },
  qCriterion: {
    name: "qCriterion",
    label: "Q-criterion",
    formula: "Q = ½(||Ω||² − ||S||²)",
    components: 1,
    unit: "1/s²",
    dimensions: DIM_INV_TIME2,
  },
  lambda2: {
    name: "lambda2",
    label: "λ₂ vortex criterion",
    formula: "λ₂(S² + Ω²)",
    components: 1,
    unit: "1/s²",
    dimensions: DIM_INV_TIME2,
  },
  helicity: {
    name: "helicity",
    label: "Helicity",
    formula: "H = u · (∇ × u)",
    components: 1,
    unit: "m/s²",
    dimensions: DIM_HELICITY,
  },
  strainRate: {
    name: "strainRate",
    label: "Strain-rate magnitude",
    formula: "γ̇ = √(2 S : S)",
    components: 1,
    unit: "1/s",
    dimensions: DIM_INV_TIME,
  },
  pressureCoefficient: {
    name: "pressureCoefficient",
    label: "Pressure coefficient",
    formula: "Cp = (p − p∞) / (½ ρ∞ U∞²)",
    components: 1,
    unit: "1",
    dimensions: DIM_LESS,
  },
  totalPressure: {
    name: "totalPressure",
    label: "Total pressure",
    formula: "p₀ = p + ½ ρ |u|²",
    components: 1,
    unit: "Pa",
    dimensions: DIM_PRESSURE,
  },
  wallShearStress: {
    name: "wallShearStress",
    label: "Wall shear stress",
    formula: "τ_w = μ(∇u + ∇uᵀ)·n − [(μ(∇u + ∇uᵀ)·n)·n]n",
    components: 3,
    unit: "Pa",
    dimensions: DIM_PRESSURE,
  },
};

export interface FlowQuantitiesParams {
  quantities: readonly FlowQuantityName[];
  velocityField?: string;
  pressureField?: string;
  method?: GradientMethod;
  refPressure?: number;
  density?: number;
  refSpeed?: number;
  viscosity?: number;
  wallPart?: string;
  wallFunctionActive?: boolean;
}

export interface FlowQuantityReportItem {
  name: FlowQuantityName;
  field: string;
  formula: string;
  unit: string;
  components: number;
  note?: string;
}

export interface FlowQuantitiesResult {
  model: MdpaModel;
  items: FlowQuantityReportItem[];
  summary: string;
}

/** Middle eigenvalue of a symmetric 3×3 matrix [[a,d,e],[d,b,f],[e,f,c]]. */
function symmetricMiddleEigenvalue(
  a: number,
  b: number,
  c: number,
  d: number,
  e: number,
  f: number
): number {
  const p1 = d * d + e * e + f * f;
  if (p1 === 0) {
    const arr = [a, b, c].sort((x, y) => x - y);
    return arr[1];
  }
  const q = (a + b + c) / 3;
  const p2 = (a - q) * (a - q) + (b - q) * (b - q) + (c - q) * (c - q) + 2 * p1;
  const p = Math.sqrt(p2 / 6);
  const invP = 1 / p;
  const b11 = (a - q) * invP;
  const b22 = (b - q) * invP;
  const b33 = (c - q) * invP;
  const b12 = d * invP;
  const b13 = e * invP;
  const b23 = f * invP;
  const detB =
    b11 * (b22 * b33 - b23 * b23) -
    b12 * (b12 * b33 - b23 * b13) +
    b13 * (b12 * b23 - b22 * b13);
  const r = Math.max(-1, Math.min(1, detB / 2));
  const phi = Math.acos(r) / 3;
  const eig1 = q + 2 * p * Math.cos(phi);
  const eig3 = q + 2 * p * Math.cos(phi + (2 * Math.PI) / 3);
  const eig2 = 3 * q - eig1 - eig3;
  return eig2;
}

const OUTPUT_FIELD_NAMES: Readonly<Record<FlowQuantityName, string>> = {
  vorticity: "VORTICITY",
  vorticityMagnitude: "VORTICITY_MAGNITUDE",
  qCriterion: "Q_CRITERION",
  lambda2: "LAMBDA2",
  helicity: "HELICITY",
  strainRate: "STRAIN_RATE",
  pressureCoefficient: "CP",
  totalPressure: "TOTAL_PRESSURE",
  wallShearStress: "WALL_SHEAR_STRESS",
};

function findNodalField(model: MdpaModel, name: string): FieldData | undefined {
  return model.fields.find((f) => f.kind === "Nodal" && f.variable === name);
}

function buildNodeValueLookup(model: MdpaModel, field: FieldData): Map<number, number[]> {
  const c = Math.max(1, field.components);
  const map = new Map<number, number[]>();
  for (let i = 0; i < field.ids.length; i++) {
    const row: number[] = [];
    for (let k = 0; k < c; k++) row.push(field.values[i * c + k]);
    map.set(field.ids[i], row);
  }
  void model;
  return map;
}

function nodeCoordMap(model: MdpaModel): Map<number, [number, number, number]> {
  const map = new Map<number, [number, number, number]>();
  for (let i = 0; i < model.nodeCount; i++) {
    map.set(model.nodeIds[i], [
      model.coords[i * 3],
      model.coords[i * 3 + 1],
      model.coords[i * 3 + 2],
    ]);
  }
  return map;
}

/** Area-weighted outward/unit nodal normals for a surface SubModelPart adjacent to volume cells. */
function computeWallNormals(
  model: MdpaModel,
  wallPartPath: string
): Map<number, [number, number, number]> {
  const part = findSubModelPart(model, wallPartPath);
  if (!part) throw new Error(`Wall SubModelPart "${wallPartPath}" was not found.`);

  const hasVolume = model.blocks.some((b) => cellCategory(b.vtkCellType) === "volume");
  if (!hasVolume) {
    throw new Error(`Wall shear stress requires fluid volume cells adjacent to "${wallPartPath}".`);
  }

  const partConds = new Set<number>();
  const partElems = new Set<number>();
  const collect = (p: typeof part): void => {
    for (const id of p.conditionIds) partConds.add(id);
    for (const id of p.elementIds) partElems.add(id);
    for (const c of p.children) collect(c);
  };
  collect(part);

  const coords = nodeCoordMap(model);
  const accum = new Map<number, [number, number, number]>();
  let surfaceCells = 0;

  for (const b of model.blocks) {
    if (cellCategory(b.vtkCellType) !== "surface") continue;
    const set = b.kind === "Conditions" ? partConds : b.kind === "Elements" ? partElems : undefined;
    if (!set) continue;
    const cornerCount =
      b.vtkCellType === VtkCellType.TRIANGLE || b.vtkCellType === VtkCellType.QUADRATIC_TRIANGLE
        ? 3
        : 4;
    for (let i = 0; i < b.count; i++) {
      if (!set.has(b.entityIds[i])) continue;
      const n0 = coords.get(b.connectivity[i * b.stride]);
      const n1 = coords.get(b.connectivity[i * b.stride + 1]);
      const n2 = coords.get(b.connectivity[i * b.stride + 2]);
      if (!n0 || !n1 || !n2) continue;
      const ax = n1[0] - n0[0], ay = n1[1] - n0[1], az = n1[2] - n0[2];
      const bx = n2[0] - n0[0], by = n2[1] - n0[1], bz = n2[2] - n0[2];
      const nx = ay * bz - az * by;
      const ny = az * bx - ax * bz;
      const nz = ax * by - ay * bx;
      surfaceCells++;
      for (let k = 0; k < cornerCount; k++) {
        const nid = b.connectivity[i * b.stride + k];
        const cur = accum.get(nid) ?? [0, 0, 0];
        cur[0] += nx;
        cur[1] += ny;
        cur[2] += nz;
        accum.set(nid, cur);
      }
    }
  }

  if (surfaceCells === 0) {
    throw new Error(
      `SubModelPart "${wallPartPath}" has no surface faces forming a boundary of fluid cells.`
    );
  }

  const normals = new Map<number, [number, number, number]>();
  for (const [nid, v] of accum) {
    const len = Math.hypot(v[0], v[1], v[2]);
    if (len > 0) normals.set(nid, [v[0] / len, v[1] / len, v[2] / len]);
  }
  return normals;
}

export async function computeFlowQuantities(
  model: MdpaModel,
  params: FlowQuantitiesParams,
  diagnostics: MdpaDiagnostic[] = []
): Promise<FlowQuantitiesResult> {
  if (!params.quantities || params.quantities.length === 0) {
    throw new Error("Choose at least one flow quantity to compute.");
  }
  for (const q of params.quantities) {
    if (!FLOW_QUANTITY_NAMES.includes(q)) {
      throw new Error(`Unknown flow quantity "${q}".`);
    }
  }

  const velName = params.velocityField ?? "VELOCITY";
  const pressName = params.pressureField ?? "PRESSURE";
  const needsVelocityGrad = params.quantities.some(
    (q) => q !== "pressureCoefficient" && q !== "totalPressure"
  );
  const needsVelocity = needsVelocityGrad || params.quantities.includes("totalPressure");
  const needsPressure =
    params.quantities.includes("pressureCoefficient") ||
    params.quantities.includes("totalPressure");

  const velField = needsVelocity ? findNodalField(model, velName) : undefined;
  if (needsVelocity && !velField) {
    throw new Error(`No nodal velocity field named "${velName}".`);
  }
  if (velField && velField.components < 2) {
    throw new Error(`Velocity field "${velName}" must have 2 or 3 components.`);
  }
  const pressField = needsPressure ? findNodalField(model, pressName) : undefined;
  if (needsPressure && !pressField) {
    throw new Error(`No nodal pressure field named "${pressName}".`);
  }

  // Validate explicit references up front (never assume defaults).
  if (params.quantities.includes("pressureCoefficient")) {
    if (params.refPressure === undefined || !Number.isFinite(params.refPressure)) {
      throw new Error("pressureCoefficient requires an explicit reference pressure (refPressure).");
    }
    if (params.density === undefined || !(params.density > 0 && Number.isFinite(params.density))) {
      throw new Error("pressureCoefficient requires a positive fluid density (density).");
    }
    if (params.refSpeed === undefined || !(params.refSpeed > 0 && Number.isFinite(params.refSpeed))) {
      throw new Error("pressureCoefficient requires a positive reference speed (refSpeed).");
    }
  }
  if (params.quantities.includes("totalPressure")) {
    if (params.density === undefined || !(params.density > 0 && Number.isFinite(params.density))) {
      throw new Error("totalPressure requires a positive fluid density (density).");
    }
  }
  let wallNormals: Map<number, [number, number, number]> | undefined;
  if (params.quantities.includes("wallShearStress")) {
    if (!params.wallPart) {
      throw new Error("wallShearStress requires a wall SubModelPart (wallPart).");
    }
    if (params.viscosity === undefined || !(params.viscosity > 0 && Number.isFinite(params.viscosity))) {
      throw new Error("wallShearStress requires a positive dynamic viscosity (viscosity).");
    }
    wallNormals = computeWallNormals(model, params.wallPart);
  }

  let gradMap: Map<number, number[]> | undefined;
  if (needsVelocityGrad) {
    const gradRes = await gradientFieldModel(
      model,
      { variable: velName, operator: "gradient", method: params.method ?? "least-squares", output: "__FLOW_GRAD_TMP__" },
      diagnostics
    );
    const gf = findNodalField(gradRes.model, "__FLOW_GRAD_TMP__");
    if (!gf) throw new Error(`Could not compute gradient of "${velName}".`);
    gradMap = buildNodeValueLookup(gradRes.model, gf);
  }

  const velMap = velField ? buildNodeValueLookup(model, velField) : undefined;
  const pressMap = pressField ? buildNodeValueLookup(model, pressField) : undefined;

  let outModel = model;
  const items: FlowQuantityReportItem[] = [];
  const nodeIds = model.nodeIds;

  for (const q of params.quantities) {
    const meta = FLOW_QUANTITY_META[q];
    const outName = OUTPUT_FIELD_NAMES[q];

    if (q === "wallShearStress" && wallNormals && gradMap) {
      const ids: number[] = [];
      const vals: number[] = [];
      const mu = params.viscosity!;
      for (const [nid, n] of wallNormals) {
        const g = gradMap.get(nid);
        if (!g) continue;
        const ux = g[0] ?? 0, uy = g[1] ?? 0, uz = g[2] ?? 0;
        const vx = g[3] ?? 0, vy = g[4] ?? 0, vz = g[5] ?? 0;
        const wx = g[6] ?? 0, wy = g[7] ?? 0, wz = g[8] ?? 0;
        // t = mu * (gradU + gradU^T) * n
        const tx = mu * (2 * ux * n[0] + (uy + vx) * n[1] + (uz + wx) * n[2]);
        const ty = mu * ((vx + uy) * n[0] + 2 * vy * n[1] + (vz + wy) * n[2]);
        const tz = mu * ((wx + uz) * n[0] + (wy + vz) * n[1] + 2 * wz * n[2]);
        const tn = tx * n[0] + ty * n[1] + tz * n[2];
        ids.push(nid);
        vals.push(tx - tn * n[0], ty - tn * n[1], tz - tn * n[2]);
      }
      outModel = attachNodalField(outModel, {
        variable: outName,
        components: 3,
        ids: Int32Array.from(ids),
        values: Float64Array.from(vals),
        dimensions: meta.dimensions,
      }).model;
      items.push({
        name: q,
        field: outName,
        formula: meta.formula,
        unit: meta.unit,
        components: 3,
        ...(params.wallFunctionActive
          ? { note: "Wall-function case: reports the resolved tangential shear part only." }
          : {}),
      });
      continue;
    }

    const values = new Float64Array(model.nodeCount * meta.components);
    for (let i = 0; i < model.nodeCount; i++) {
      const nid = nodeIds[i];
      if (q === "pressureCoefficient" && pressMap) {
        const p = pressMap.get(nid)?.[0] ?? Number.NaN;
        const dyn = 0.5 * params.density! * params.refSpeed! * params.refSpeed!;
        values[i] = (p - params.refPressure!) / dyn;
      } else if (q === "totalPressure" && pressMap && velMap) {
        const p = pressMap.get(nid)?.[0] ?? Number.NaN;
        const u = velMap.get(nid);
        const u2 = u ? u[0] * u[0] + (u[1] ?? 0) * (u[1] ?? 0) + (u[2] ?? 0) * (u[2] ?? 0) : Number.NaN;
        values[i] = p + 0.5 * params.density! * u2;
      } else if (gradMap) {
        const g = gradMap.get(nid);
        if (!g) {
          for (let k = 0; k < meta.components; k++) values[i * meta.components + k] = Number.NaN;
          continue;
        }
        const ux = g[0] ?? 0, uy = g[1] ?? 0, uz = g[2] ?? 0;
        const vx = g[3] ?? 0, vy = g[4] ?? 0, vz = g[5] ?? 0;
        const wx = g[6] ?? 0, wy = g[7] ?? 0, wz = g[8] ?? 0;

        const omX = wy - vz;
        const omY = uz - wx;
        const omZ = vx - uy;

        if (q === "vorticity") {
          values[i * 3] = omX;
          values[i * 3 + 1] = omY;
          values[i * 3 + 2] = omZ;
        } else if (q === "vorticityMagnitude") {
          values[i] = Math.hypot(omX, omY, omZ);
        } else if (q === "helicity") {
          const u = velMap?.get(nid);
          values[i] = u ? u[0] * omX + (u[1] ?? 0) * omY + (u[2] ?? 0) * omZ : Number.NaN;
        } else {
          // Strain-rate S = 0.5*(gradU + gradU^T), rotation Omega = 0.5*(gradU - gradU^T)
          const s11 = ux, s22 = vy, s33 = wz;
          const s12 = 0.5 * (uy + vx), s13 = 0.5 * (uz + wx), s23 = 0.5 * (vz + wy);
          const o12 = 0.5 * (uy - vx), o13 = 0.5 * (uz - wx), o23 = 0.5 * (vz - wy);
          const sNorm2 = s11 * s11 + s22 * s22 + s33 * s33 + 2 * (s12 * s12 + s13 * s13 + s23 * s23);
          const oNorm2 = 2 * (o12 * o12 + o13 * o13 + o23 * o23);
          if (q === "strainRate") {
            values[i] = Math.sqrt(2 * sNorm2);
          } else if (q === "qCriterion") {
            values[i] = 0.5 * (oNorm2 - sNorm2);
          } else if (q === "lambda2") {
            // M = S^2 + Omega^2 (symmetric 3x3)
            const m11 = s11 * s11 + s12 * s12 + s13 * s13 - o12 * o12 - o13 * o13;
            const m22 = s12 * s12 + s22 * s22 + s23 * s23 - o12 * o12 - o23 * o23;
            const m33 = s13 * s13 + s23 * s23 + s33 * s33 - o13 * o13 - o23 * o23;
            const m12 = s11 * s12 + s12 * s22 + s13 * s23 - o13 * o23;
            const m13 = s11 * s13 + s12 * s23 + s13 * s33 + o12 * o23;
            const m23 = s12 * s13 + s22 * s23 + s23 * s33 - o12 * o13;
            values[i] = symmetricMiddleEigenvalue(m11, m22, m33, m12, m13, m23);
          }
        }
      }
    }

    outModel = attachNodalField(outModel, {
      variable: outName,
      components: meta.components,
      ids: Int32Array.from(nodeIds),
      values,
      dimensions: meta.dimensions,
    }).model;
    items.push({
      name: q,
      field: outName,
      formula: meta.formula,
      unit: meta.unit,
      components: meta.components,
    });
  }

  const summary = items
    .map((it) => `${it.field} (${it.formula}, ${it.unit})${it.note ? ` [${it.note}]` : ""}`)
    .join("; ");

  return { model: outModel, items, summary };
}

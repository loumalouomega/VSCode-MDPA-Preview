/**
 * Structural relative energy-norm error and per-cell stress-error field
 * (roadmap item 107).
 *
 * Pure module (no vscode / DOM / wasm):
 * (a) Recovers smoothed nodal stresses WITHIN each SubModelPart independently
 *     so material interfaces (e.g. steel-aluminium) never smear.
 * (b) Weights the stress difference (recovered - raw) by the elastic compliance
 *     from each element's Properties (YOUNG_MODULUS, POISSON_RATIO) or supplied
 *     materials map.
 * (c) Reports the relative energy-norm error eta = ||e|| / sqrt(||u||^2 + ||e||^2)
 *     as a percentage, plus numSkipped and SimWB-sourced advice (never a verdict).
 * (d) Attaches a per-cell Elemental field (`STRESS_ERROR`) in stress units.
 */

import type { PropertyValue } from "./propertiesParser";
import type { FieldData, MdpaModel, SubModelPart } from "./types";

export interface ElasticMaterial {
  youngModulus: number;
  poissonRatio: number;
}

export interface StressErrorParams {
  /** Nodal 2- or 3-component displacement field. */
  variable: string;
  /** Optional explicit materials keyed by Properties id (overrides model.properties). */
  materials?: Record<string, ElasticMaterial>;
  /** For 2D elements: true = plane strain, false (default) = plane stress. */
  planeStrain?: boolean;
  /** Output Elemental field name (default "STRESS_ERROR"). */
  output?: string;
  /** Share of ||e||^2 above which a cell is flagged as a possible corner singularity (default 0.05). */
  cornerShareThreshold?: number;
}

export interface StressErrorResult {
  model: MdpaModel;
  output: string;
  /** Relative energy-norm error eta = ||e|| / sqrt(||u||^2 + ||e||^2) in percent (0..100). */
  relativeErrorPercent: number;
  /** Absolute energy-norm error ||e||. */
  energyError: number;
  /** Total strain energy norm ||u||. */
  strainEnergyNorm: number;
  /** Cells evaluated. */
  numEvaluated: number;
  /** Cells skipped (unsupported topology, degenerate, missing displacement/material). */
  numSkipped: number;
  /** High-share element ids beside potential re-entrant corners. */
  flaggedCornerCells: number[];
  /** Advisory text citing SimWB thresholds (never a pass/fail verdict). */
  advice: string;
  /** Summary sentence. */
  summary: string;
}

function numericProperty(val: PropertyValue | undefined): number | undefined {
  if (!val) return undefined;
  if (val.kind === "number" && Number.isFinite(val.value)) return val.value;
  if (val.kind === "string") {
    const n = Number(val.value);
    if (Number.isFinite(n)) return n;
  }
  return undefined;
}

function resolveMaterials(
  model: MdpaModel,
  override?: Record<string, ElasticMaterial>
): Map<number, ElasticMaterial> {
  const map = new Map<number, ElasticMaterial>();
  if (model.properties) {
    for (const p of model.properties) {
      const e = numericProperty(p.variables.YOUNG_MODULUS);
      const nu = numericProperty(p.variables.POISSON_RATIO);
      if (e !== undefined && nu !== undefined) {
        map.set(p.id, { youngModulus: e, poissonRatio: nu });
      }
    }
  }
  if (override) {
    for (const [k, mat] of Object.entries(override)) {
      const id = Number(k);
      if (Number.isInteger(id) && id >= 0 && mat) {
        map.set(id, mat);
      }
    }
  }
  return map;
}

/** Collects leaf-most SubModelPart group key per element id. */
function buildElementRecoveryGroups(model: MdpaModel): Map<number, string> {
  const groupByEid = new Map<number, string>();
  const visit = (parts: SubModelPart[]) => {
    for (const p of parts) {
      if (p.children.length > 0) {
        visit(p.children);
      }
      // Assign elements that don't yet have a more-specific child group.
      for (let i = 0; i < p.elementIds.length; i++) {
        const eid = p.elementIds[i];
        if (!groupByEid.has(eid)) groupByEid.set(eid, `smp:${p.path}`);
      }
    }
  };
  visit(model.subModelParts);
  return groupByEid;
}

/** 6-component Voigt compliance quadratic form: s^T D^{-1} s for isotropic 3D or 2D. */
function complianceEnergyDensity(
  s: readonly number[],
  E: number,
  nu: number,
  is2D: boolean,
  planeStrain: boolean
): number {
  const [sxx, syy, szz, txy, tyz, txz] = s;
  if (is2D) {
    if (planeStrain) {
      // Plane strain: eps_xx = ((1-nu^2)sxx - nu(1+nu)syy)/E, gamma_xy = 2(1+nu)txy/E
      const f = (1 + nu) / E;
      return (
        f * ((1 - nu) * (sxx * sxx + syy * syy) - 2 * nu * sxx * syy + 2 * txy * txy)
      );
    }
    // Plane stress
    return (
      (sxx * sxx + syy * syy - 2 * nu * sxx * syy + 2 * (1 + nu) * txy * txy) / E
    );
  }
  return (
    (sxx * sxx +
      syy * syy +
      szz * szz -
      2 * nu * (sxx * syy + syy * szz + szz * sxx) +
      2 * (1 + nu) * (txy * txy + tyz * tyz + txz * txz)) /
    E
  );
}

/**
 * Computes raw constant/centroid strain [exx, eyy, ezz, gxy, gyz, gxz], measure |K|,
 * and whether the cell is 2D. Returns undefined for unsupported/degenerate cells.
 */
function elementStrainAndMeasure(
  blockName: string,
  stride: number,
  nids: number[],
  nodeIndex: Map<number, number>,
  coords: Float32Array,
  dispField: FieldData,
  dispRowByNid: Map<number, number>
): { strain: [number, number, number, number, number, number]; measure: number; is2D: boolean } | undefined {
  const isTri = blockName.includes("Triangle") || (!blockName.includes("Tetra") && stride === 3);
  const isQuad = blockName.includes("Quadrilateral") || (stride === 4 && blockName.includes("2D")) || stride === 8 && blockName.includes("2D") || stride === 9;
  const isTet = blockName.includes("Tetra") || (stride === 10);
  const isHex = blockName.includes("Hexa") || stride === 20 || stride === 27;

  // Determine corner count
  let corners = 0;
  let dim: 2 | 3 = 3;
  if (isTri && (stride === 3 || stride === 6)) {
    corners = 3;
    dim = 2;
  } else if (isQuad && (stride === 4 || stride === 8 || stride === 9)) {
    corners = 4;
    dim = 2;
  } else if (isTet && (stride === 4 || stride === 10)) {
    corners = 4;
    dim = 3;
  } else if (isHex && (stride === 8 || stride === 20 || stride === 27)) {
    corners = 8;
    dim = 3;
  } else if (stride === 4 && !blockName.includes("2D")) {
    // Ambiguous 4-node: check z variation; if planar z=const, treat as 2D quad, else 3D tet
    let zMin = Infinity, zMax = -Infinity;
    for (let k = 0; k < 4; k++) {
      const idx = nodeIndex.get(nids[k]);
      if (idx === undefined) return undefined;
      const z = coords[idx * 3 + 2];
      if (z < zMin) zMin = z;
      if (z > zMax) zMax = z;
    }
    if (zMax - zMin < 1e-12) {
      corners = 4;
      dim = 2;
    } else {
      corners = 4;
      dim = 3;
    }
  } else {
    return undefined;
  }

  const X: number[] = [];
  const Y: number[] = [];
  const Z: number[] = [];
  const U: number[] = [];
  const V: number[] = [];
  const W: number[] = [];
  const dw = dispField.components;

  for (let k = 0; k < corners; k++) {
    const nid = nids[k];
    const idx = nodeIndex.get(nid);
    const drow = dispRowByNid.get(nid);
    if (idx === undefined || drow === undefined) return undefined;
    const ux = dispField.values[drow * dw];
    const uy = dispField.values[drow * dw + 1];
    const uz = dw >= 3 ? dispField.values[drow * dw + 2] : 0;
    if (!Number.isFinite(ux) || !Number.isFinite(uy) || !Number.isFinite(uz)) return undefined;
    X.push(coords[idx * 3]);
    Y.push(coords[idx * 3 + 1]);
    Z.push(coords[idx * 3 + 2]);
    U.push(ux);
    V.push(uy);
    W.push(uz);
  }

  if (dim === 2 && corners === 3) {
    const det2 = (X[1] - X[0]) * (Y[2] - Y[0]) - (X[2] - X[0]) * (Y[1] - Y[0]);
    const area = 0.5 * Math.abs(det2);
    if (area <= 1e-24 || !Number.isFinite(area)) return undefined;
    const invDet = 1 / det2;
    const dNdx = [(Y[1] - Y[2]) * invDet, (Y[2] - Y[0]) * invDet, (Y[0] - Y[1]) * invDet];
    const dNdy = [(X[2] - X[1]) * invDet, (X[0] - X[2]) * invDet, (X[1] - X[0]) * invDet];
    let exx = 0, eyy = 0, dudy = 0, dvdx = 0;
    for (let k = 0; k < 3; k++) {
      exx += dNdx[k] * U[k];
      eyy += dNdy[k] * V[k];
      dudy += dNdy[k] * U[k];
      dvdx += dNdx[k] * V[k];
    }
    return { strain: [exx, eyy, 0, dudy + dvdx, 0, 0], measure: area, is2D: true };
  }

  if (dim === 2 && corners === 4) {
    // Centroid (xi=0, eta=0) bilinear shape function derivatives:
    const dNdxi = [-0.25, 0.25, 0.25, -0.25];
    const dNdeta = [-0.25, -0.25, 0.25, 0.25];
    let j11 = 0, j12 = 0, j21 = 0, j22 = 0;
    for (let k = 0; k < 4; k++) {
      j11 += dNdxi[k] * X[k];
      j12 += dNdxi[k] * Y[k];
      j21 += dNdeta[k] * X[k];
      j22 += dNdeta[k] * Y[k];
    }
    const detJ = j11 * j22 - j12 * j21;
    // Exact quad area via shoelace
    const area = 0.5 * Math.abs(
      (X[0] * Y[1] - X[1] * Y[0]) +
      (X[1] * Y[2] - X[2] * Y[1]) +
      (X[2] * Y[3] - X[3] * Y[2]) +
      (X[3] * Y[0] - X[0] * Y[3])
    );
    if (Math.abs(detJ) <= 1e-24 || area <= 1e-24 || !Number.isFinite(detJ)) return undefined;
    const inv = 1 / detJ;
    let exx = 0, eyy = 0, dudy = 0, dvdx = 0;
    for (let k = 0; k < 4; k++) {
      const dNdx = (j22 * dNdxi[k] - j12 * dNdeta[k]) * inv;
      const dNdy = (-j21 * dNdxi[k] + j11 * dNdeta[k]) * inv;
      exx += dNdx * U[k];
      eyy += dNdy * V[k];
      dudy += dNdy * U[k];
      dvdx += dNdx * V[k];
    }
    return { strain: [exx, eyy, 0, dudy + dvdx, 0, 0], measure: area, is2D: true };
  }

  if (dim === 3 && corners === 4) {
    // 4-node tet
    const x10 = X[1] - X[0], y10 = Y[1] - Y[0], z10 = Z[1] - Z[0];
    const x20 = X[2] - X[0], y20 = Y[2] - Y[0], z20 = Z[2] - Z[0];
    const x30 = X[3] - X[0], y30 = Y[3] - Y[0], z30 = Z[3] - Z[0];
    const det =
      x10 * (y20 * z30 - y30 * z20) -
      y10 * (x20 * z30 - x30 * z20) +
      z10 * (x20 * y30 - x30 * y20);
    const vol = Math.abs(det) / 6;
    if (vol <= 1e-24 || !Number.isFinite(vol)) return undefined;
    const inv = 1 / det;
    // Columns of J^-T give gradients of N1, N2, N3; N0 = 1 - N1 - N2 - N3
    const g1: [number, number, number] = [
      (y20 * z30 - y30 * z20) * inv,
      -(x20 * z30 - x30 * z20) * inv,
      (x20 * y30 - x30 * y20) * inv,
    ];
    const g2: [number, number, number] = [
      -(y10 * z30 - y30 * z10) * inv,
      (x10 * z30 - x30 * z10) * inv,
      -(x10 * y30 - x30 * y10) * inv,
    ];
    const g3: [number, number, number] = [
      (y10 * z20 - y20 * z10) * inv,
      -(x10 * z20 - x20 * z10) * inv,
      (x10 * y20 - x20 * y10) * inv,
    ];
    const g0: [number, number, number] = [
      -g1[0] - g2[0] - g3[0],
      -g1[1] - g2[1] - g3[1],
      -g1[2] - g2[2] - g3[2],
    ];
    const grads = [g0, g1, g2, g3];
    let exx = 0, eyy = 0, ezz = 0, gxy = 0, gyz = 0, gxz = 0;
    for (let k = 0; k < 4; k++) {
      const [gx, gy, gz] = grads[k];
      exx += gx * U[k];
      eyy += gy * V[k];
      ezz += gz * W[k];
      gxy += gy * U[k] + gx * V[k];
      gyz += gz * V[k] + gy * W[k];
      gxz += gz * U[k] + gx * W[k];
    }
    return { strain: [exx, eyy, ezz, gxy, gyz, gxz], measure: vol, is2D: false };
  }

  if (dim === 3 && corners === 8) {
    // 8-node hex at centroid (xi=eta=zeta=0)
    const xiS = [-1, 1, 1, -1, -1, 1, 1, -1];
    const etS = [-1, -1, 1, 1, -1, -1, 1, 1];
    const zeS = [-1, -1, -1, -1, 1, 1, 1, 1];
    const J = [0, 0, 0, 0, 0, 0, 0, 0, 0];
    const dNdRef: Array<[number, number, number]> = [];
    for (let k = 0; k < 8; k++) {
      const d1 = 0.125 * xiS[k];
      const d2 = 0.125 * etS[k];
      const d3 = 0.125 * zeS[k];
      dNdRef.push([d1, d2, d3]);
      J[0] += d1 * X[k]; J[1] += d1 * Y[k]; J[2] += d1 * Z[k];
      J[3] += d2 * X[k]; J[4] += d2 * Y[k]; J[5] += d2 * Z[k];
      J[6] += d3 * X[k]; J[7] += d3 * Y[k]; J[8] += d3 * Z[k];
    }
    const detJ =
      J[0] * (J[4] * J[8] - J[5] * J[7]) -
      J[1] * (J[3] * J[8] - J[5] * J[6]) +
      J[2] * (J[3] * J[7] - J[4] * J[6]);
    const vol = 8 * Math.abs(detJ);
    if (vol <= 1e-24 || !Number.isFinite(vol)) return undefined;
    const inv = 1 / detJ;
    const invJ = [
      (J[4] * J[8] - J[5] * J[7]) * inv,
      (J[2] * J[7] - J[1] * J[8]) * inv,
      (J[1] * J[5] - J[2] * J[4]) * inv,
      (J[5] * J[6] - J[3] * J[8]) * inv,
      (J[0] * J[8] - J[2] * J[6]) * inv,
      (J[2] * J[3] - J[0] * J[5]) * inv,
      (J[3] * J[7] - J[4] * J[6]) * inv,
      (J[1] * J[6] - J[0] * J[7]) * inv,
      (J[0] * J[4] - J[1] * J[3]) * inv,
    ];
    let exx = 0, eyy = 0, ezz = 0, gxy = 0, gyz = 0, gxz = 0;
    for (let k = 0; k < 8; k++) {
      const [d1, d2, d3] = dNdRef[k];
      const gx = invJ[0] * d1 + invJ[1] * d2 + invJ[2] * d3;
      const gy = invJ[3] * d1 + invJ[4] * d2 + invJ[5] * d3;
      const gz = invJ[6] * d1 + invJ[7] * d2 + invJ[8] * d3;
      exx += gx * U[k];
      eyy += gy * V[k];
      ezz += gz * W[k];
      gxy += gy * U[k] + gx * V[k];
      gyz += gz * V[k] + gy * W[k];
      gxz += gz * U[k] + gx * W[k];
    }
    return { strain: [exx, eyy, ezz, gxy, gyz, gxz], measure: vol, is2D: false };
  }

  return undefined;
}

function strainToStress(
  eps: readonly number[],
  E: number,
  nu: number,
  is2D: boolean,
  planeStrain: boolean
): [number, number, number, number, number, number] {
  const [exx, eyy, ezz, gxy, gyz, gxz] = eps;
  if (is2D) {
    if (planeStrain) {
      const c = E / ((1 + nu) * (1 - 2 * nu));
      const sxx = c * ((1 - nu) * exx + nu * eyy);
      const syy = c * (nu * exx + (1 - nu) * eyy);
      const szz = nu * (sxx + syy);
      const txy = (E / (2 * (1 + nu))) * gxy;
      return [sxx, syy, szz, txy, 0, 0];
    }
    const c = E / (1 - nu * nu);
    const sxx = c * (exx + nu * eyy);
    const syy = c * (nu * exx + eyy);
    const txy = (E / (2 * (1 + nu))) * gxy;
    return [sxx, syy, 0, txy, 0, 0];
  }
  const c = E / ((1 + nu) * (1 - 2 * nu));
  const sxx = c * ((1 - nu) * exx + nu * (eyy + ezz));
  const syy = c * ((1 - nu) * eyy + nu * (exx + ezz));
  const szz = c * ((1 - nu) * ezz + nu * (exx + eyy));
  const G = E / (2 * (1 + nu));
  return [sxx, syy, szz, G * gxy, G * gyz, G * gxz];
}

export interface ResolvedStressErrorParams {
  disp: FieldData;
  materials: Map<number, ElasticMaterial>;
  planeStrain: boolean;
  cornerShareThreshold: number;
  output: string;
}

/** Validates the displacement field, materials and options shared by both kernels. */
export function resolveStressErrorParams(model: MdpaModel, params: StressErrorParams): ResolvedStressErrorParams {
  const disp = model.fields.find(
    (f) => f.kind === "Nodal" && f.variable === params.variable
  );
  if (!disp) {
    throw new Error(
      `stressError requires a Nodal displacement field named "${params.variable}".`
    );
  }
  if (disp.components !== 2 && disp.components !== 3) {
    throw new Error(
      `Field "${params.variable}" has ${disp.components} component(s); stressError requires a 2- or 3-component Nodal displacement field.`
    );
  }

  const materials = resolveMaterials(model, params.materials);
  if (materials.size === 0) {
    throw new Error(
      "stressError requires elastic materials (YOUNG_MODULUS and POISSON_RATIO on Properties, or explicit materials); refusing rather than estimating in the wrong units."
    );
  }
  for (const [pid, mat] of materials) {
    if (!Number.isFinite(mat.youngModulus) || mat.youngModulus <= 0) {
      throw new Error(`Properties ${pid} YOUNG_MODULUS must be > 0.`);
    }
    if (!Number.isFinite(mat.poissonRatio) || mat.poissonRatio <= -1 || mat.poissonRatio >= 0.5) {
      throw new Error(`Properties ${pid} POISSON_RATIO must be in (-1, 0.5).`);
    }
  }

  return {
    disp,
    materials,
    planeStrain: params.planeStrain ?? false,
    cornerShareThreshold: params.cornerShareThreshold ?? 0.05,
    output: params.output?.trim() || "STRESS_ERROR",
  };
}

export interface StressErrorKernelOutput {
  ids: Int32Array;
  values: Float64Array;
  relativeErrorPercent: number;
  energyError: number;
  strainEnergyNorm: number;
  numEvaluated: number;
  numSkipped: number;
  flaggedCornerCells: number[];
}

/** Runtime-agnostic kernel seam (roadmap item 87 follow-up): the Rust/WASM builder implements this. */
export interface StressErrorKernel {
  compute(model: MdpaModel, resolved: ResolvedStressErrorParams): StressErrorKernelOutput;
}

function assembleStressErrorResult(
  model: MdpaModel,
  params: StressErrorParams,
  resolved: ResolvedStressErrorParams,
  out: StressErrorKernelOutput
): StressErrorResult {
  const { output, cornerShareThreshold } = resolved;
  const { relativeErrorPercent, energyError, strainEnergyNorm, numEvaluated, numSkipped, flaggedCornerCells } = out;
  let advice: string;
  if (relativeErrorPercent < 10) {
    advice = "Well resolved (< 10 %, SimWB).";
  } else if (relativeErrorPercent <= 15) {
    advice = "Moderate discretisation error (10–15 %, SimWB).";
  } else {
    advice = "High discretisation error (> 15 %, SimWB); consider refining high-error regions.";
  }
  if (flaggedCornerCells.length > 0) {
    advice += ` ${flaggedCornerCells.length} cell(s) carry >= ${Math.round(cornerShareThreshold * 100)}% of total error (e.g. #${flaggedCornerCells.slice(0, 5).join(", #")}); note that a sharp inside corner never converges (SimWB).`;
  }
  const fields = model.fields.filter((f) => !(f.kind === "Elemental" && f.variable === output));
  fields.push({
    kind: "Elemental",
    variable: output,
    components: 1,
    numericType: "float",
    provenance: `stressError(${params.variable}, eta=${relativeErrorPercent.toFixed(2)}%, skipped=${numSkipped})`,
    ids: out.ids,
    values: out.values,
  });
  const summary =
    `Relative energy-norm error ${relativeErrorPercent.toFixed(2)}% on ${numEvaluated} element(s)` +
    ` (${numSkipped} skipped). ${advice}`;
  return {
    model: { ...model, fields, diagnostics: [] },
    output,
    relativeErrorPercent,
    energyError,
    strainEnergyNorm,
    numEvaluated,
    numSkipped,
    flaggedCornerCells,
    advice,
    summary,
  };
}

export function estimateStressErrorModel(
  model: MdpaModel,
  params: StressErrorParams,
  kernel?: StressErrorKernel
): StressErrorResult {
  if (!kernel) return estimateStressErrorModelTs(model, params);
  const resolved = resolveStressErrorParams(model, params);
  const out = kernel.compute(model, resolved);
  return assembleStressErrorResult(model, params, resolved, out);
}

export function estimateStressErrorModelTs(
  model: MdpaModel,
  params: StressErrorParams
): StressErrorResult {
  const { disp, materials, planeStrain, cornerShareThreshold, output } = resolveStressErrorParams(model, params);

  const nodeIndex = new Map<number, number>();
  for (let i = 0; i < model.nodeCount; i++) nodeIndex.set(model.nodeIds[i], i);

  const dispRowByNid = new Map<number, number>();
  for (let i = 0; i < disp.ids.length; i++) dispRowByNid.set(disp.ids[i], i);

  const groupByEid = buildElementRecoveryGroups(model);

  interface EvalCell {
    eid: number;
    propId: number;
    group: string;
    nids: number[];
    measure: number;
    is2D: boolean;
    E: number;
    nu: number;
    rawStress: [number, number, number, number, number, number];
  }

  const allElementIds: number[] = [];
  const evalByIndex = new Map<number, EvalCell>();
  let numSkipped = 0;
  let cellIdx = 0;

  // Group accumulators: group -> nid -> [w*s0..w*s5, sumW]
  const nodalAccum = new Map<string, Map<number, [number, number, number, number, number, number, number]>>();

  for (const block of model.blocks) {
    if (block.kind !== "Elements") continue;
    for (let i = 0; i < block.count; i++) {
      const eid = block.entityIds[i];
      allElementIds.push(eid);
      const propId = block.propertyIds?.[i];
      const mat = propId !== undefined ? materials.get(propId) : undefined;
      if (!mat) {
        numSkipped++;
        cellIdx++;
        continue;
      }
      const nids: number[] = [];
      const base = i * block.stride;
      for (let k = 0; k < block.stride; k++) nids.push(block.connectivity[base + k]);

      const kin = elementStrainAndMeasure(
        block.name,
        block.stride,
        nids,
        nodeIndex,
        model.coords,
        disp,
        dispRowByNid
      );
      if (!kin) {
        numSkipped++;
        cellIdx++;
        continue;
      }

      const rawStress = strainToStress(kin.strain, mat.youngModulus, mat.poissonRatio, kin.is2D, planeStrain);
      const group = groupByEid.get(eid) ?? `prop:${propId}`;

      let gMap = nodalAccum.get(group);
      if (!gMap) {
        gMap = new Map();
        nodalAccum.set(group, gMap);
      }
      for (const nid of nids) {
        let acc = gMap.get(nid);
        if (!acc) {
          acc = [0, 0, 0, 0, 0, 0, 0];
          gMap.set(nid, acc);
        }
        for (let c = 0; c < 6; c++) acc[c] += kin.measure * rawStress[c];
        acc[6] += kin.measure;
      }

      evalByIndex.set(cellIdx, {
        eid,
        propId: propId!,
        group,
        nids,
        measure: kin.measure,
        is2D: kin.is2D,
        E: mat.youngModulus,
        nu: mat.poissonRatio,
        rawStress,
      });
      cellIdx++;
    }
  }

  const stressErrorValues = new Float64Array(allElementIds.length);
  const cellErrSq: Array<{ eid: number; errSq: number }> = [];
  let totalErrSq = 0;
  let totalEnergySq = 0;

  for (let i = 0; i < allElementIds.length; i++) {
    const cell = evalByIndex.get(i);
    if (!cell) {
      stressErrorValues[i] = Number.NaN;
      continue;
    }
    const gMap = nodalAccum.get(cell.group)!;
    const recStress = [0, 0, 0, 0, 0, 0];
    let nCount = 0;
    for (const nid of cell.nids) {
      const acc = gMap.get(nid);
      if (acc && acc[6] > 0) {
        for (let c = 0; c < 6; c++) recStress[c] += acc[c] / acc[6];
        nCount++;
      }
    }
    if (nCount === 0) {
      stressErrorValues[i] = Number.NaN;
      numSkipped++;
      continue;
    }
    for (let c = 0; c < 6; c++) recStress[c] /= nCount;

    const diff = [
      recStress[0] - cell.rawStress[0],
      recStress[1] - cell.rawStress[1],
      recStress[2] - cell.rawStress[2],
      recStress[3] - cell.rawStress[3],
      recStress[4] - cell.rawStress[4],
      recStress[5] - cell.rawStress[5],
    ];

    const eDens = Math.max(0, complianceEnergyDensity(diff, cell.E, cell.nu, cell.is2D, planeStrain));
    const uDens = Math.max(0, complianceEnergyDensity(recStress, cell.E, cell.nu, cell.is2D, planeStrain));

    const errSq = cell.measure * eDens;
    const uSq = cell.measure * uDens;
    totalErrSq += errSq;
    totalEnergySq += uSq;
    cellErrSq.push({ eid: cell.eid, errSq });

    // Per-cell stress error in stress units: sqrt(E * (dsigma^T D^-1 dsigma))
    stressErrorValues[i] = Math.sqrt(cell.E * eDens);
  }

  const energyError = Math.sqrt(totalErrSq);
  const strainEnergyNorm = Math.sqrt(totalEnergySq);
  const denom = Math.sqrt(totalEnergySq + totalErrSq);
  const relativeErrorPercent = denom > 0 ? (energyError / denom) * 100 : 0;

  const flaggedCornerCells: number[] = [];
  if (totalErrSq > 0) {
    const sorted = cellErrSq.slice().sort((a, b) => b.errSq - a.errSq);
    for (const item of sorted) {
      if (item.errSq / totalErrSq >= cornerShareThreshold) {
        flaggedCornerCells.push(item.eid);
      } else {
        break;
      }
    }
  }

  let advice: string;
  if (relativeErrorPercent < 10) {
    advice = "Well resolved (< 10 %, SimWB).";
  } else if (relativeErrorPercent <= 15) {
    advice = "Moderate discretisation error (10–15 %, SimWB).";
  } else {
    advice = "High discretisation error (> 15 %, SimWB); consider refining high-error regions.";
  }
  if (flaggedCornerCells.length > 0) {
    advice += ` ${flaggedCornerCells.length} cell(s) carry >= ${Math.round(cornerShareThreshold * 100)}% of total error (e.g. #${flaggedCornerCells.slice(0, 5).join(", #")}); note that a sharp inside corner never converges (SimWB).`;
  }

  const fields = model.fields.filter((f) => !(f.kind === "Elemental" && f.variable === output));
  fields.push({
    kind: "Elemental",
    variable: output,
    components: 1,
    numericType: "float",
    provenance: `stressError(${params.variable}, eta=${relativeErrorPercent.toFixed(2)}%, skipped=${numSkipped})`,
    ids: Int32Array.from(allElementIds),
    values: stressErrorValues,
  });

  const summary =
    `Relative energy-norm error ${relativeErrorPercent.toFixed(2)}% on ${evalByIndex.size} element(s)` +
    ` (${numSkipped} skipped). ${advice}`;

  return {
    model: { ...model, fields, diagnostics: [] },
    output,
    relativeErrorPercent,
    energyError,
    strainEnergyNorm,
    numEvaluated: evalByIndex.size,
    numSkipped,
    flaggedCornerCells,
    advice,
    summary,
  };
}

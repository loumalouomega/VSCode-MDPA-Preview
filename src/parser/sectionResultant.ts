/**
 * Section cuts with traction resultants (force & moment) and ASME-style
 * stress linearisation along a two-point path (roadmap item 53).
 *
 * Pure module (no vscode/DOM/fs) — runs in Node, workers, and the webview.
 */

import { computePlaneCutTs, planeBasis, type PlaneCutResult } from "./planeCut";
import { VTK_TO_MESHIO_TYPE } from "./meshioFormats";
import { sampleNodalFieldAt } from "./meshCompare";
import { samplePolyline, Vec3 } from "./pathProbe";
import {
  defaultTensorLayout,
  invariantOf,
  layoutIndices,
  layoutWidth,
  tensorFromTuple,
  TensorLayout,
  TensorShear,
} from "./tensorInvariants";
import { FieldData, MdpaModel, SubModelPart } from "./types";
import type {
  LinearizedTensorSummary,
  SectionPartResultant,
  SectionResultantReport,
  StressLinearizationReport,
  StressLinearizationSample,
} from "./sectionResultantTypes";
export {
  sectionResultantToCsv,
  stressLinearizationToCsv,
  type LinearizedTensorSummary,
  type SectionPartResultant,
  type SectionResultantReport,
  type StressLinearizationReport,
  type StressLinearizationSample,
} from "./sectionResultantTypes";

export interface SectionResultantOptions {
  origin: Vec3;
  normal: Vec3;
  /** Solid stress tensor variable (Nodal or Elemental, 4/6/9 components). */
  stressField?: string;
  /** Beam/shell section force variable (never recomputed from stress). */
  sectionForceField?: string;
  /** Beam/shell section moment variable (never recomputed from stress). */
  sectionMomentField?: string;
  /** Moment reference point; defaults to the cut's area-weighted centroid. */
  referencePoint?: Vec3;
  /** Optional SubModelPart paths to report/filter; defaults to all crossed parts + total. */
  parts?: string[];
  layout?: TensorLayout;
  shear?: TensorShear;
}

function normalize3(v: Vec3, label: string): Vec3 {
  const len = Math.hypot(v[0], v[1], v[2]);
  if (!(len > 1e-12)) throw new Error(`${label} must be a non-zero vector.`);
  return [v[0] / len, v[1] / len, v[2] / len];
}

function findTensorField(model: MdpaModel, name?: string): FieldData | undefined {
  if (name) {
    const f = model.fields.find((x) => x.variable === name && (x.kind === "Nodal" || x.kind === "Elemental"));
    if (!f) throw new Error(`No Nodal or Elemental field named "${name}".`);
    return f;
  }
  return model.fields.find(
    (x) =>
      (x.kind === "Nodal" || x.kind === "Elemental") &&
      (x.components === 6 || x.components === 9 || x.components === 4) &&
      /stress|cauchy/i.test(x.variable)
  );
}

function indexPartsByElement(parts: readonly SubModelPart[]): Map<number, string[]> {
  const map = new Map<number, string[]>();
  const walk = (p: SubModelPart): void => {
    for (let i = 0; i < p.elementIds.length; i++) {
      const id = p.elementIds[i];
      let arr = map.get(id);
      if (!arr) {
        arr = [];
        map.set(id, arr);
      }
      arr.push(p.path);
    }
    for (const c of p.children) walk(c);
  };
  for (const p of parts) walk(p);
  return map;
}

function finalizeBucket(
  name: string,
  nrm: Vec3,
  refPt: Vec3,
  acc: { count: number; area: number; cx: number; cy: number; cz: number; fx: number; fy: number; fz: number; mx0: number; my0: number; mz0: number }
): SectionPartResultant {
  const centroid: Vec3 = acc.area > 0 ? [acc.cx / acc.area, acc.cy / acc.area, acc.cz / acc.area] : [0, 0, 0];
  const force: Vec3 = [acc.fx, acc.fy, acc.fz];
  // Moment about refPt: M_ref = M_origin_0 - refPt x F (since acc.m0 = sum r x dF)
  const moment: Vec3 = [
    acc.mx0 - (refPt[1] * acc.fz - refPt[2] * acc.fy),
    acc.my0 - (refPt[2] * acc.fx - refPt[0] * acc.fz),
    acc.mz0 - (refPt[0] * acc.fy - refPt[1] * acc.fx),
  ];
  const normalForce = force[0] * nrm[0] + force[1] * nrm[1] + force[2] * nrm[2];
  const shearForce = Math.hypot(
    force[0] - normalForce * nrm[0],
    force[1] - normalForce * nrm[1],
    force[2] - normalForce * nrm[2]
  );
  const torsionMoment = moment[0] * nrm[0] + moment[1] * nrm[1] + moment[2] * nrm[2];
  const bendingMoment = Math.hypot(
    moment[0] - torsionMoment * nrm[0],
    moment[1] - torsionMoment * nrm[1],
    moment[2] - torsionMoment * nrm[2]
  );
  return {
    part: name,
    polygonCount: acc.count,
    area: acc.area,
    centroid,
    force,
    moment,
    normalForce,
    shearForce,
    torsionMoment,
    bendingMoment,
  };
}

/**
 * Integrates traction σ·n over a plane cut (`computePlaneCut`) to compute
 * section force and moment about `referencePoint` (cut centroid by default),
 * or sums beam/shell section forces directly when `sectionForceField` is used.
 */
/** Resolved section-force inputs shared by the kernel and the TS oracle. */
export interface ResolvedSectionForces {
  nrm: Vec3;
  origin: Vec3;
  fField: FieldData;
  mField?: FieldData;
  wantedParts?: string[];
  referencePoint?: Vec3;
}

/** Resolved solid-stress inputs shared by the WASM kernel and the TS oracle. */
export interface ResolvedSolidStress {
  nrm: Vec3;
  origin: Vec3;
  stressField: FieldData;
  layout: TensorLayout;
  shear: TensorShear;
  wantedParts?: string[];
  referencePoint?: Vec3;
}

/** Runtime-agnostic kernel seam (roadmap item 87 follow-up): the Rust/WASM builder implements this. */
export interface SectionResultantKernel {
  computeSectionForces?(model: MdpaModel, resolved: ResolvedSectionForces): SectionResultantReport | undefined;
  computeSolidStress?(model: MdpaModel, resolved: ResolvedSolidStress): SectionResultantReport;
  computePlaneCut?(model: MdpaModel, origin: Vec3, normal: Vec3): PlaneCutResult;
}

export function computeSectionResultant(
  model: MdpaModel,
  opts: SectionResultantOptions,
  kernel?: SectionResultantKernel
): SectionResultantReport {
  if (opts.sectionForceField) {
    if (!kernel?.computeSectionForces) return computeSectionResultantTs(model, opts);
    const nrm = normalize3(opts.normal, "Section normal");
    const origin: Vec3 = [opts.origin[0], opts.origin[1], opts.origin[2]];
    const fField = model.fields.find(
      (f) => f.variable === opts.sectionForceField && (f.kind === "Elemental" || f.kind === "Nodal")
    );
    if (!fField) throw new Error(`No section force field named "${opts.sectionForceField}".`);
    const mField = opts.sectionMomentField
      ? model.fields.find(
          (f) => f.variable === opts.sectionMomentField && (f.kind === "Elemental" || f.kind === "Nodal")
        )
      : undefined;
    const report = kernel.computeSectionForces(model, {
      nrm,
      origin,
      fField,
      mField,
      ...(opts.parts?.length ? { wantedParts: opts.parts } : {}),
      ...(opts.referencePoint
        ? { referencePoint: [opts.referencePoint[0], opts.referencePoint[1], opts.referencePoint[2]] as Vec3 }
        : {}),
    });
    if (!report) {
      throw new Error("The section plane does not intersect any structural elements carrying section forces.");
    }
    return report;
  }
  if (!kernel?.computeSolidStress) {
    if (!kernel?.computePlaneCut) return computeSectionResultantTs(model, opts);
    const planeCut = kernel.computePlaneCut;
    return computeSectionResultantTs(model, opts, (m, origin, normal) => planeCut(m, origin, normal));
  }
  const nrm = normalize3(opts.normal, "Section normal");
  const origin: Vec3 = [opts.origin[0], opts.origin[1], opts.origin[2]];
  const stressField = findTensorField(model, opts.stressField);
  if (!stressField) {
    throw new Error("No stress tensor field (4, 6 or 9 components) found on the model.");
  }
  const layout = opts.layout ?? defaultTensorLayout(stressField.components);
  if (!layout) {
    throw new Error(`Field "${stressField.variable}" has ${stressField.components} components; a 4-, 6- or 9-component tensor is required.`);
  }
  const shear: TensorShear = opts.shear ?? "tensor";
  const ix = layoutIndices(layout);
  const width = layoutWidth(layout);
  if (width !== undefined && stressField.components !== width) {
    throw new Error(`Tensor layout ${layout} needs a ${width}-component field; this field has ${stressField.components}.`);
  }
  for (const i of [ix.xx, ix.yy, ix.zz, ix.xy, ix.yz, ix.xz]) {
    if (i !== undefined && i >= stressField.components) {
      throw new Error(`Tensor component index ${i} is outside this ${stressField.components}-component field.`);
    }
  }
  return kernel.computeSolidStress(model, {
    nrm,
    origin,
    stressField,
    layout,
    shear,
    ...(opts.parts?.length ? { wantedParts: opts.parts } : {}),
    ...(opts.referencePoint
      ? { referencePoint: [opts.referencePoint[0], opts.referencePoint[1], opts.referencePoint[2]] as Vec3 }
      : {}),
  });
}

export function computeSectionResultantTs(
  model: MdpaModel,
  opts: SectionResultantOptions,
  planeCut: (model: MdpaModel, origin: Vec3, normal: Vec3) => PlaneCutResult = computePlaneCutTs
): SectionResultantReport {
  const nrm = normalize3(opts.normal, "Section normal");
  const origin: Vec3 = [opts.origin[0], opts.origin[1], opts.origin[2]];

  // Check for explicit beam/shell section force path first when requested.
  if (opts.sectionForceField) {
    const fField = model.fields.find(
      (f) => f.variable === opts.sectionForceField && (f.kind === "Elemental" || f.kind === "Nodal")
    );
    if (!fField) throw new Error(`No section force field named "${opts.sectionForceField}".`);
    const mField = opts.sectionMomentField
      ? model.fields.find((f) => f.variable === opts.sectionMomentField && (f.kind === "Elemental" || f.kind === "Nodal"))
      : undefined;

    const nodeIndex = new Map<number, number>();
    for (let i = 0; i < model.nodeCount; i++) nodeIndex.set(model.nodeIds[i], i);
    const fRow = new Map<number, number>();
    for (let i = 0; i < fField.ids.length; i++) fRow.set(fField.ids[i], i);
    const mRow = new Map<number, number>();
    if (mField) for (let i = 0; i < mField.ids.length; i++) mRow.set(mField.ids[i], i);

    const partMap = indexPartsByElement(model.subModelParts);
    const wantedParts = opts.parts?.length ? new Set(opts.parts) : undefined;

    interface Acc {
      count: number; area: number; cx: number; cy: number; cz: number;
      fx: number; fy: number; fz: number; mx0: number; my0: number; mz0: number;
    }
    const newAcc = (): Acc => ({ count: 0, area: 0, cx: 0, cy: 0, cz: 0, fx: 0, fy: 0, fz: 0, mx0: 0, my0: 0, mz0: 0 });
    const totalAcc = newAcc();
    const partAccs = new Map<string, Acc>();

    for (const block of model.blocks) {
      if (block.kind !== "Elements") continue;
      for (let r = 0; r < block.count; r++) {
        const eid = block.entityIds[r];
        const b = r * block.stride;
        let minD = Infinity;
        let maxD = -Infinity;
        let sx = 0, sy = 0, sz = 0, cnt = 0;
        for (let k = 0; k < block.stride; k++) {
          const ni = nodeIndex.get(block.connectivity[b + k]);
          if (ni === undefined) continue;
          const x = model.coords[ni * 3], y = model.coords[ni * 3 + 1], z = model.coords[ni * 3 + 2];
          const d = (x - origin[0]) * nrm[0] + (y - origin[1]) * nrm[1] + (z - origin[2]) * nrm[2];
          if (d < minD) minD = d;
          if (d > maxD) maxD = d;
          sx += x; sy += y; sz += z; cnt++;
        }
        if (cnt === 0 || minD > 0 || maxD < 0) continue;
        const cx = sx / cnt, cy = sy / cnt, cz = sz / cnt;
        const fr = fRow.get(eid);
        if (fr === undefined) continue;
        const fc = fField.components;
        const fx = fField.values[fr * fc];
        const fy = fc > 1 ? fField.values[fr * fc + 1] : 0;
        const fz = fc > 2 ? fField.values[fr * fc + 2] : 0;
        let mx = 0, my = 0, mz = 0;
        if (mField) {
          const mr = mRow.get(eid);
          if (mr !== undefined) {
            const mc = mField.components;
            mx = mField.values[mr * mc];
            my = mc > 1 ? mField.values[mr * mc + 1] : 0;
            mz = mc > 2 ? mField.values[mr * mc + 2] : 0;
          }
        }
        const elemParts = partMap.get(eid) ?? [];
        if (wantedParts && !elemParts.some((p) => wantedParts.has(p))) continue;

        const addTo = (acc: Acc): void => {
          acc.count++;
          acc.area += 1;
          acc.cx += cx; acc.cy += cy; acc.cz += cz;
          acc.fx += fx; acc.fy += fy; acc.fz += fz;
          acc.mx0 += mx + (cy * fz - cz * fy);
          acc.my0 += my + (cz * fx - cx * fz);
          acc.mz0 += mz + (cx * fy - cy * fx);
        };
        addTo(totalAcc);
        for (const p of elemParts) {
          if (wantedParts && !wantedParts.has(p)) continue;
          let pa = partAccs.get(p);
          if (!pa) { pa = newAcc(); partAccs.set(p, pa); }
          addTo(pa);
        }
      }
    }

    if (totalAcc.count === 0) {
      throw new Error("The section plane does not intersect any structural elements carrying section forces.");
    }
    const centroid: Vec3 = [
      totalAcc.cx / totalAcc.area,
      totalAcc.cy / totalAcc.area,
      totalAcc.cz / totalAcc.area,
    ];
    const refPt: Vec3 = opts.referencePoint ? [...opts.referencePoint] : centroid;
    return {
      source: "sectionForces",
      variable: opts.sectionForceField,
      origin,
      normal: nrm,
      referencePoint: refPt,
      total: finalizeBucket("total", nrm, refPt, totalAcc),
      byPart: Array.from(partAccs.entries()).map(([p, acc]) => finalizeBucket(p, nrm, refPt, acc)),
      equilibriumError: 0,
    };
  }

  // Solid stress integration over planeCut.ts polygons.
  const stressField = findTensorField(model, opts.stressField);
  if (!stressField) {
    throw new Error("No stress tensor field (4, 6 or 9 components) found on the model.");
  }
  const layout = opts.layout ?? defaultTensorLayout(stressField.components);
  if (!layout) {
    throw new Error(`Field "${stressField.variable}" has ${stressField.components} components; a 4-, 6- or 9-component tensor is required.`);
  }
  const shear: TensorShear = opts.shear ?? "tensor";

  const cut = planeCut(model, origin, nrm);
  if (cut.polyCount === 0) {
    throw new Error("The section plane does not intersect any volume cells.");
  }

  const rowById = new Map<number, number>();
  for (let i = 0; i < stressField.ids.length; i++) rowById.set(stressField.ids[i], i);

  // Precompute 3x3 tensor at each cut point (if Nodal) or per element (if Elemental).
  const c = stressField.components;
  const ptCount = Math.floor(cut.points.length / 3);
  const pointTensors: (number[] | undefined)[] = stressField.kind === "Nodal" ? new Array(ptCount) : [];
  if (stressField.kind === "Nodal") {
    const tmp = new Float64Array(c);
    for (let k = 0; k < ptCount; k++) {
      const rA = rowById.get(cut.edgeNodeA[k]);
      const rB = rowById.get(cut.edgeNodeB[k]);
      if (rA === undefined || rB === undefined) continue;
      const t = cut.edgeT[k];
      for (let j = 0; j < c; j++) {
        tmp[j] = (1 - t) * stressField.values[rA * c + j] + t * stressField.values[rB * c + j];
      }
      pointTensors[k] = tensorFromTuple(tmp, layout, shear);
    }
  }

  const partMap = indexPartsByElement(model.subModelParts);
  const wantedParts = opts.parts?.length ? new Set(opts.parts) : undefined;

  interface Acc {
    count: number; area: number; cx: number; cy: number; cz: number;
    fx: number; fy: number; fz: number; mx0: number; my0: number; mz0: number;
  }
  const newAcc = (): Acc => ({ count: 0, area: 0, cx: 0, cy: 0, cz: 0, fx: 0, fy: 0, fz: 0, mx0: 0, my0: 0, mz0: 0 });
  const totalAcc = newAcc();
  const partAccs = new Map<string, Acc>();

  let offset = 0;
  let minTraction = Infinity;
  let maxTraction = -Infinity;
  for (let p = 0; p < cut.polyCount; p++) {
    const nVerts = cut.polys[offset++];
    const eid = cut.cellIds[p];
    const elemParts = partMap.get(eid) ?? [];
    const include = !wantedParts || elemParts.some((name) => wantedParts.has(name));

    let elemTensor: number[] | undefined;
    if (stressField.kind === "Elemental") {
      const r = rowById.get(eid);
      if (r !== undefined) {
        elemTensor = tensorFromTuple(stressField.values.subarray(r * c, (r + 1) * c), layout, shear);
      }
    }

    if (include && nVerts >= 3) {
      const i0 = cut.polys[offset];
      const x0 = cut.points[i0 * 3], y0 = cut.points[i0 * 3 + 1], z0 = cut.points[i0 * 3 + 2];
      let polyAdded = false;
      for (let k = 1; k < nVerts - 1; k++) {
        const i1 = cut.polys[offset + k];
        const i2 = cut.polys[offset + k + 1];
        const x1 = cut.points[i1 * 3], y1 = cut.points[i1 * 3 + 1], z1 = cut.points[i1 * 3 + 2];
        const x2 = cut.points[i2 * 3], y2 = cut.points[i2 * 3 + 1], z2 = cut.points[i2 * 3 + 2];

        const ux = x1 - x0, uy = y1 - y0, uz = z1 - z0;
        const vx = x2 - x0, vy = y2 - y0, vz = z2 - z0;
        const area = 0.5 * Math.hypot(uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx);
        if (!(area > 0)) continue;

        let t0: number[] | undefined = elemTensor;
        let t1: number[] | undefined = elemTensor;
        let t2: number[] | undefined = elemTensor;
        if (stressField.kind === "Nodal") {
          t0 = pointTensors[i0];
          t1 = pointTensors[i1];
          t2 = pointTensors[i2];
        }
        if (!t0 || !t1 || !t2) continue;

        // 3-point degree-2 triangle Gauss quadrature (exact for linear stress moments).
        const qWeights: [number, number, number][] = [
          [2 / 3, 1 / 6, 1 / 6],
          [1 / 6, 2 / 3, 1 / 6],
          [1 / 6, 1 / 6, 2 / 3],
        ];
        const wArea = area / 3;
        let dfx = 0, dfy = 0, dfz = 0, dmx = 0, dmy = 0, dmz = 0;
        for (const [b0, b1, b2] of qWeights) {
          const qx = b0 * x0 + b1 * x1 + b2 * x2;
          const qy = b0 * y0 + b1 * y1 + b2 * y2;
          const qz = b0 * z0 + b1 * z1 + b2 * z2;
          const s00 = b0 * t0[0] + b1 * t1[0] + b2 * t2[0];
          const s01 = b0 * t0[1] + b1 * t1[1] + b2 * t2[1];
          const s02 = b0 * t0[2] + b1 * t1[2] + b2 * t2[2];
          const s10 = b0 * t0[3] + b1 * t1[3] + b2 * t2[3];
          const s11 = b0 * t0[4] + b1 * t1[4] + b2 * t2[4];
          const s12 = b0 * t0[5] + b1 * t1[5] + b2 * t2[5];
          const s20 = b0 * t0[6] + b1 * t1[6] + b2 * t2[6];
          const s21 = b0 * t0[7] + b1 * t1[7] + b2 * t2[7];
          const s22 = b0 * t0[8] + b1 * t1[8] + b2 * t2[8];
          const tx = s00 * nrm[0] + s01 * nrm[1] + s02 * nrm[2];
          const ty = s10 * nrm[0] + s11 * nrm[1] + s12 * nrm[2];
          const tz = s20 * nrm[0] + s21 * nrm[1] + s22 * nrm[2];
          const tNorm = tx * nrm[0] + ty * nrm[1] + tz * nrm[2];
          if (tNorm < minTraction) minTraction = tNorm;
          if (tNorm > maxTraction) maxTraction = tNorm;
          const qfx = tx * wArea, qfy = ty * wArea, qfz = tz * wArea;
          dfx += qfx; dfy += qfy; dfz += qfz;
          dmx += qy * qfz - qz * qfy;
          dmy += qz * qfx - qx * qfz;
          dmz += qx * qfy - qy * qfx;
        }

        const cx = (x0 + x1 + x2) / 3;
        const cy = (y0 + y1 + y2) / 3;
        const cz = (z0 + z1 + z2) / 3;

        const addTo = (acc: Acc): void => {
          if (!polyAdded) acc.count++;
          acc.area += area;
          acc.cx += cx * area; acc.cy += cy * area; acc.cz += cz * area;
          acc.fx += dfx; acc.fy += dfy; acc.fz += dfz;
          acc.mx0 += dmx; acc.my0 += dmy; acc.mz0 += dmz;
        };
        addTo(totalAcc);
        for (const name of elemParts) {
          if (wantedParts && !wantedParts.has(name)) continue;
          let pa = partAccs.get(name);
          if (!pa) { pa = newAcc(); partAccs.set(name, pa); }
          addTo(pa);
        }
        polyAdded = true;
      }
    }
    offset += nVerts;
  }

  if (totalAcc.area === 0) {
    throw new Error(`No cut polygons carried values for "${stressField.variable}".`);
  }

  const centroid: Vec3 = [
    totalAcc.cx / totalAcc.area,
    totalAcc.cy / totalAcc.area,
    totalAcc.cz / totalAcc.area,
  ];
  const refPt: Vec3 = opts.referencePoint ? [...opts.referencePoint] : centroid;
  const meanN = (totalAcc.fx * nrm[0] + totalAcc.fy * nrm[1] + totalAcc.fz * nrm[2]) / totalAcc.area;
  const equilibriumError =
    Number.isFinite(minTraction) && Math.abs(meanN) > 1e-12
      ? (maxTraction - minTraction) / Math.abs(meanN)
      : 0;

  return {
    source: "solidStress",
    variable: stressField.variable,
    origin,
    normal: nrm,
    referencePoint: refPt,
    total: finalizeBucket("total", nrm, refPt, totalAcc),
    byPart: Array.from(partAccs.entries()).map(([name, acc]) => finalizeBucket(name, nrm, refPt, acc)),
    equilibriumError,
  };
}

// ---------------------------------------------------------------------------
// Stress linearisation along a two-point path (ASME VIII-2 / pressure vessel)
// ---------------------------------------------------------------------------

export interface StressLinearizationParams {
  points: [Vec3, Vec3];
  variable: string;
  samples?: number;
  layout?: TensorLayout;
  shear?: TensorShear;
}

function summarizeSym6(s: readonly number[]): LinearizedTensorSummary {
  // s = [xx, yy, zz, xy, yz, xz] -> 3x3
  const t = [s[0], s[3], s[5], s[3], s[1], s[4], s[5], s[4], s[2]];
  return {
    components: [s[0], s[1], s[2], s[3], s[4], s[5]],
    vonMises: invariantOf(t, "vonMises"),
  };
}

function sym6From3x3(t: readonly number[]): [number, number, number, number, number, number] {
  return [t[0], t[4], t[8], t[1], t[5], t[2]];
}

const STRESS_SIMPLEXIFIABLE_TYPES = new Set([5, 9, 10, 12, 13, 14, 22, 23, 24, 25, 26, 27, 28, 29]);

/** The pre-sampling errors `sampleNodalFieldAt` can raise for a model's cells. */
function checkStressSampleModel(model: MdpaModel): void {
  let hasMeshioCells = false;
  let hasSimplexifiableCells = false;
  for (const block of model.blocks) {
    if (block.count <= 0) continue;
    const t = block.vtkCellType;
    if (t === undefined || VTK_TO_MESHIO_TYPE[t] === undefined) continue;
    hasMeshioCells = true;
    if (STRESS_SIMPLEXIFIABLE_TYPES.has(t)) hasSimplexifiableCells = true;
  }
  if (!hasMeshioCells) throw new Error("The mesh has no cells to sample from.");
  if (!hasSimplexifiableCells) {
    throw new Error("meshio++: interpolate: barycentric needs a source with triangle or tetrahedron cells after simplexification");
  }
}

/** Resolved path, field and tensor options shared by the TS oracle and the WASM kernel. */
export interface ResolvedStressLinearization {
  variable: string;
  field: FieldData;
  layout: TensorLayout;
  shear: TensorShear;
  a: Vec3;
  b: Vec3;
  length: number;
  e1: Vec3;
  e2: Vec3;
  e3: Vec3;
  positions: Float64Array;
  distances: Float64Array;
  sampleCount: number;
}

/** Runtime-agnostic kernel seam (roadmap item 87 follow-up): the Rust/WASM builder implements this. */
export interface StressLinearizationKernel {
  linearizeStress(model: MdpaModel, resolved: ResolvedStressLinearization): StressLinearizationReport;
}

function resolveStressLinearization(
  model: MdpaModel,
  params: StressLinearizationParams
): ResolvedStressLinearization {
  const [a, b] = params.points;
  const dx = b[0] - a[0], dy = b[1] - a[1], dz = b[2] - a[2];
  const length = Math.hypot(dx, dy, dz);
  if (!(length > 1e-12)) throw new Error("Stress linearisation path endpoints must be distinct.");

  const field = model.fields.find((f) => f.kind === "Nodal" && f.variable === params.variable);
  if (!field) throw new Error(`No Nodal stress field named "${params.variable}".`);
  const layout = params.layout ?? defaultTensorLayout(field.components);
  if (!layout) {
    throw new Error(`Field "${params.variable}" has ${field.components} components; a 4-, 6- or 9-component tensor is required.`);
  }
  const shear: TensorShear = params.shear ?? "tensor";

  const e1: Vec3 = [dx / length, dy / length, dz / length];
  const [e2, e3] = planeBasis(e1);

  const count = params.samples ?? 101;
  const { positions, distances } = samplePolyline([a, b], count);
  checkStressSampleModel(model);

  return {
    variable: field.variable,
    field,
    layout,
    shear,
    a: [a[0], a[1], a[2]],
    b: [b[0], b[1], b[2]],
    length,
    e1,
    e2,
    e3,
    positions,
    distances: Float64Array.from(distances),
    sampleCount: distances.length,
  };
}

/**
 * Samples a Nodal stress tensor along the two-point path A -> B and decomposes
 * it into membrane, bending (linear with zero mean) and peak (residual) parts.
 */
export async function linearizeStressAlongPathTs(
  model: MdpaModel,
  params: StressLinearizationParams
): Promise<StressLinearizationReport> {
  const resolved = resolveStressLinearization(model, params);
  const { field, layout, shear, a, b, length, e1, e2, e3, positions, distances } = resolved;
  const { values, covered } = await sampleNodalFieldAt(model, field, positions);
  const c = field.components;

  // Collect covered samples along the path.
  const validIdx: number[] = [];
  const symSamples: [number, number, number, number, number, number][] = [];
  for (let i = 0; i < distances.length; i++) {
    if (!covered[i]) continue;
    const t3 = tensorFromTuple(values.subarray(i * c, (i + 1) * c), layout, shear);
    if (!t3) continue;
    validIdx.push(i);
    symSamples.push(sym6From3x3(t3));
  }
  if (validIdx.length < 2) {
    throw new Error("Fewer than 2 path samples lie inside the mesh with valid stress values.");
  }

  // Exact piecewise-linear integration for membrane and bending tensors.
  const membrane = [0, 0, 0, 0, 0, 0];
  const bending = [0, 0, 0, 0, 0, 0];
  let span = 0;
  for (let m = 0; m < validIdx.length - 1; m++) {
    const x0 = distances[validIdx[m]];
    const x1 = distances[validIdx[m + 1]];
    const ds = x1 - x0;
    if (!(ds > 0)) continue;
    span += ds;
    const s0 = symSamples[m];
    const s1 = symSamples[m + 1];
    const w0 = length / 2 - x0;
    const w1 = length / 2 - x1;
    for (let k = 0; k < 6; k++) {
      membrane[k] += 0.5 * (s0[k] + s1[k]) * ds;
      bending[k] += (ds / 6) * (s0[k] * (2 * w0 + w1) + s1[k] * (w0 + 2 * w1));
    }
  }
  for (let k = 0; k < 6; k++) {
    membrane[k] /= span;
    bending[k] *= 6 / (span * span);
  }

  const mPlusBStart = membrane.map((v, k) => v + bending[k]);
  const mPlusBEnd = membrane.map((v, k) => v - bending[k]);

  let peakMaxVonMises = 0;
  let totalMaxVonMises = 0;
  const samples: StressLinearizationSample[] = [];
  for (let m = 0; m < validIdx.length; m++) {
    const idx = validIdx[m];
    const dist = distances[idx];
    const factor = 1 - (2 * dist) / length;
    const bLocal = bending.map((bv) => bv * factor);
    const pLocal = symSamples[m].map((tv, k) => tv - membrane[k] - bLocal[k]);
    const totVM = summarizeSym6(symSamples[m]).vonMises;
    const memVM = summarizeSym6(membrane).vonMises;
    const bndVM = summarizeSym6(bLocal).vonMises;
    const pkVM = summarizeSym6(pLocal).vonMises;
    if (pkVM > peakMaxVonMises) peakMaxVonMises = pkVM;
    if (totVM > totalMaxVonMises) totalMaxVonMises = totVM;
    samples.push({
      distance: dist,
      position: [positions[idx * 3], positions[idx * 3 + 1], positions[idx * 3 + 2]],
      totalVonMises: totVM,
      membraneVonMises: memVM,
      bendingVonMises: bndVM,
      peakVonMises: pkVM,
    });
  }

  return {
    variable: field.variable,
    path: [[...a], [...b]],
    length,
    sampleCount: distances.length,
    covered: validIdx.length,
    uncovered: distances.length - validIdx.length,
    localAxes: [e1, e2, e3],
    membrane: summarizeSym6(membrane),
    bendingAtStart: summarizeSym6(bending),
    membranePlusBendingStart: summarizeSym6(mPlusBStart),
    membranePlusBendingEnd: summarizeSym6(mPlusBEnd),
    peakMaxVonMises,
    totalMaxVonMises,
    samples,
  };
}

export async function linearizeStressAlongPathWithKernel(
  model: MdpaModel,
  params: StressLinearizationParams,
  kernel: StressLinearizationKernel
): Promise<StressLinearizationReport> {
  const resolved = resolveStressLinearization(model, params);
  return kernel.linearizeStress(model, resolved);
}

export async function linearizeStressAlongPath(
  model: MdpaModel,
  params: StressLinearizationParams,
  kernel?: StressLinearizationKernel
): Promise<StressLinearizationReport> {
  if (!kernel) return linearizeStressAlongPathTs(model, params);
  return linearizeStressAlongPathWithKernel(model, params, kernel);
}

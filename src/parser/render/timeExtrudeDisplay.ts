/**
 * View-only space-time extrusion of a planar xy result series (roadmap item 82).
 *
 * Stacks F >= 2 frames of a planar xy mesh with unchanged topology into F-1
 * extruded layers along +z, where z_k = (t_k - t_0) * scale:
 *  - Triangles (stride 3) -> Wedges / Prisms (Prism3D6, stride 6, VTK_WEDGE=13)
 *  - Quadrilaterals (stride 4) -> Hexahedra (Hexahedra3D8, stride 8, VTK_HEXAHEDRON=12)
 *  - Lines (stride 2, 1D result) -> Quadrilaterals (Quadrilateral2D4, stride 4, VTK_QUAD=9)
 *
 * Carries each frame's Nodal fields onto its node layer, refuses by name when
 * topology changes between frames or the cell budget is exceeded, and maps
 * any picked node/entity id back to its source frame and source id.
 */

import { carryFieldMeta } from "../fieldDimensions";
import type { EntityBlock, FieldData, MdpaModel } from "../types";

export interface TimeExtrudeFrame {
  time: number;
  label?: string;
  model: MdpaModel;
}

export interface TimeExtrudeSpec {
  /** Length units per physical time unit (> 0). */
  scale: number;
  /** Cell budget guard (default 2,000,000). */
  maxCells?: number;
}

export interface TimeExtrudeResult {
  model: MdpaModel;
  nodeStride: number;
  entityStride: number;
  frameCount: number;
  axisLabel: string;
  sourceNode(id: number): { frameIndex: number; time: number; sourceId: number };
  sourceEntity(id: number): { frameIndex: number; time: number; sourceId: number };
  diagnostics: string[];
}

export const TIME_EXTRUDE_MAX_CELLS = 2_000_000;

function maxId(arr: Int32Array): number {
  let m = 0;
  for (let i = 0; i < arr.length; i++) if (arr[i] > m) m = arr[i];
  return m;
}

function nextStride(model: MdpaModel, kind: "node" | "entity"): number {
  if (kind === "node") return Math.max(1, maxId(model.nodeIds) + 1);
  let m = 0;
  for (const bl of model.blocks) m = Math.max(m, maxId(bl.entityIds));
  return Math.max(1, m + 1);
}

function checkTopologyMatch(base: MdpaModel, frame: TimeExtrudeFrame, index: number): void {
  const tag = `Frame ${index}${frame.label ? ` (${frame.label})` : ` (t=${frame.time})`}`;
  const m = frame.model;
  if (m.nodeCount !== base.nodeCount) {
    throw new Error(
      `timeExtrude: ${tag} changed nodeCount (${m.nodeCount} vs ${base.nodeCount}).`
    );
  }
  for (let i = 0; i < base.nodeCount; i++) {
    if (m.nodeIds[i] !== base.nodeIds[i]) {
      throw new Error(`timeExtrude: ${tag} changed nodeIds at index ${i}.`);
    }
  }
  if (m.blocks.length !== base.blocks.length) {
    throw new Error(
      `timeExtrude: ${tag} changed block count (${m.blocks.length} vs ${base.blocks.length}).`
    );
  }
  for (let b = 0; b < base.blocks.length; b++) {
    const ba = base.blocks[b];
    const bb = m.blocks[b];
    if (ba.kind !== bb.kind || ba.count !== bb.count || ba.stride !== bb.stride) {
      throw new Error(
        `timeExtrude: ${tag} changed topology in block "${ba.name}" (${bb.kind}/${bb.count}/${bb.stride} vs ${ba.kind}/${ba.count}/${ba.stride}).`
      );
    }
  }
}

export function timeExtrudeExpand(
  frames: readonly TimeExtrudeFrame[],
  spec: TimeExtrudeSpec
): TimeExtrudeResult {
  if (!Array.isArray(frames) || frames.length < 2) {
    throw new Error("timeExtrude requires at least 2 frames.");
  }
  if (!Number.isFinite(spec.scale) || spec.scale <= 0) {
    throw new Error("timeExtrude scale must be a finite positive number.");
  }
  const maxCells = spec.maxCells ?? TIME_EXTRUDE_MAX_CELLS;
  const base = frames[0].model;
  const zSpan = base.bounds.max[2] - base.bounds.min[2];
  if (zSpan > 1e-4) {
    throw new Error(
      `timeExtrude requires a planar xy mesh (z span is ${zSpan.toExponential(3)}).`
    );
  }

  for (let f = 1; f < frames.length; f++) {
    checkTopologyMatch(base, frames[f], f);
  }

  let srcCells = 0;
  for (const bl of base.blocks) srcCells += bl.count;
  const layers = frames.length - 1;
  if (srcCells * layers > maxCells) {
    throw new Error(
      `timeExtrude: ${srcCells} cells × ${layers} layers exceeds the view limit of ${maxCells}.`
    );
  }

  const F = frames.length;
  const n = base.nodeCount;
  const nodeStride = nextStride(base, "node");
  const entityStride = nextStride(base, "entity");
  const t0 = frames[0].time;

  const nodeIds = new Int32Array(n * F);
  const coords = new Float32Array(n * F * 3);
  const timeValues = new Float64Array(n * F);

  let zMin = Infinity;
  let zMax = -Infinity;
  for (let k = 0; k < F; k++) {
    const fr = frames[k];
    const z = (fr.time - t0) * spec.scale;
    if (z < zMin) zMin = z;
    if (z > zMax) zMax = z;
    const nodeOff = k * nodeStride;
    for (let i = 0; i < n; i++) {
      const dst = k * n + i;
      nodeIds[dst] = fr.model.nodeIds[i] + nodeOff;
      coords[dst * 3 + 0] = fr.model.coords[i * 3 + 0];
      coords[dst * 3 + 1] = fr.model.coords[i * 3 + 1];
      coords[dst * 3 + 2] = z;
      timeValues[dst] = fr.time;
    }
  }

  const diagnostics: string[] = [];
  const blocks: EntityBlock[] = [];

  for (const bl of base.blocks) {
    let outName = bl.name;
    let outVtk: number | undefined;
    let outStride = 0;
    if (bl.stride === 3) {
      outName = "Prism3D6";
      outVtk = 13;
      outStride = 6;
    } else if (bl.stride === 4) {
      outName = "Hexahedra3D8";
      outVtk = 12;
      outStride = 8;
    } else if (bl.stride === 2) {
      outName = "Quadrilateral2D4";
      outVtk = 9;
      outStride = 4;
    } else {
      diagnostics.push(`Skipped unsupported block "${bl.name}" (stride ${bl.stride}).`);
      continue;
    }

    const totalCount = bl.count * layers;
    const entityIds = new Int32Array(totalCount);
    const propertyIds = bl.propertyIds ? new Int32Array(totalCount) : undefined;
    const connectivity = new Int32Array(totalCount * outStride);

    for (let k = 0; k < layers; k++) {
      const entOff = k * entityStride;
      const nOff0 = k * nodeStride;
      const nOff1 = (k + 1) * nodeStride;
      for (let i = 0; i < bl.count; i++) {
        const dstIdx = k * bl.count + i;
        entityIds[dstIdx] = bl.entityIds[i] + entOff;
        if (propertyIds && bl.propertyIds) {
          propertyIds[dstIdx] = bl.propertyIds[i];
        }
        const sBase = i * bl.stride;
        const dBase = dstIdx * outStride;
        if (bl.stride === 3) {
          // Wedge: bottom tri + top tri
          connectivity[dBase + 0] = bl.connectivity[sBase + 0] + nOff0;
          connectivity[dBase + 1] = bl.connectivity[sBase + 1] + nOff0;
          connectivity[dBase + 2] = bl.connectivity[sBase + 2] + nOff0;
          connectivity[dBase + 3] = bl.connectivity[sBase + 0] + nOff1;
          connectivity[dBase + 4] = bl.connectivity[sBase + 1] + nOff1;
          connectivity[dBase + 5] = bl.connectivity[sBase + 2] + nOff1;
        } else if (bl.stride === 4) {
          // Hex: bottom quad + top quad
          connectivity[dBase + 0] = bl.connectivity[sBase + 0] + nOff0;
          connectivity[dBase + 1] = bl.connectivity[sBase + 1] + nOff0;
          connectivity[dBase + 2] = bl.connectivity[sBase + 2] + nOff0;
          connectivity[dBase + 3] = bl.connectivity[sBase + 3] + nOff0;
          connectivity[dBase + 4] = bl.connectivity[sBase + 0] + nOff1;
          connectivity[dBase + 5] = bl.connectivity[sBase + 1] + nOff1;
          connectivity[dBase + 6] = bl.connectivity[sBase + 2] + nOff1;
          connectivity[dBase + 7] = bl.connectivity[sBase + 3] + nOff1;
        } else {
          // Line -> Quad: [n0_k, n1_k, n1_{k+1}, n0_{k+1}]
          connectivity[dBase + 0] = bl.connectivity[sBase + 0] + nOff0;
          connectivity[dBase + 1] = bl.connectivity[sBase + 1] + nOff0;
          connectivity[dBase + 2] = bl.connectivity[sBase + 1] + nOff1;
          connectivity[dBase + 3] = bl.connectivity[sBase + 0] + nOff1;
        }
      }
    }

    blocks.push({
      kind: bl.kind === "Conditions" && bl.stride === 2 ? "Elements" : bl.kind,
      name: outName,
      vtkCellType: outVtk,
      count: totalCount,
      stride: outStride,
      entityIds,
      ...(propertyIds ? { propertyIds } : {}),
      connectivity,
    });
  }

  // Carry Nodal fields from each frame onto its corresponding node layer
  const fields: FieldData[] = [
    {
      kind: "Nodal",
      variable: "TIME_VALUE",
      components: 1,
      numericType: "float",
      ids: new Int32Array(nodeIds),
      values: timeValues,
    },
  ];

  for (const baseField of base.fields) {
    if (baseField.kind !== "Nodal") continue;
    const w = baseField.components;
    const rowCount = baseField.ids.length;
    const outIds = new Int32Array(rowCount * F);
    const outVals = new Float64Array(rowCount * F * w);
    let ok = true;
    for (let k = 0; k < F; k++) {
      const fMatch = frames[k].model.fields.find(
        (f: FieldData) => f.kind === "Nodal" && f.variable === baseField.variable && f.components === w
      );
      if (!fMatch || fMatch.ids.length !== rowCount) {
        ok = false;
        diagnostics.push(
          `Skipped Nodal field "${baseField.variable}" in timeExtrude (missing or mismatched in frame ${k}).`
        );
        break;
      }
      const nodeOff = k * nodeStride;
      const dstIdOff = k * rowCount;
      const dstValOff = k * rowCount * w;
      for (let i = 0; i < rowCount; i++) {
        outIds[dstIdOff + i] = fMatch.ids[i] + nodeOff;
      }
      outVals.set(fMatch.values, dstValOff);
    }
    if (ok) {
      fields.push(
        carryFieldMeta(baseField, {
          kind: "Nodal",
          variable: baseField.variable,
          components: w,
          ids: outIds,
          values: outVals,
        })
      );
    }
  }

  const outModel: MdpaModel = {
    nodeCount: n * F,
    nodeIds,
    coords,
    blocks,
    subModelParts: [],
    meta: base.meta,
    ...(base.properties ? { properties: base.properties } : {}),
    fields,
    diagnostics: [],
    is3D: true,
    bounds: {
      min: [base.bounds.min[0], base.bounds.min[1], Math.min(zMin, zMax)],
      max: [base.bounds.max[0], base.bounds.max[1], Math.max(zMin, zMax)],
    },
  };

  return {
    model: outModel,
    nodeStride,
    entityStride,
    frameCount: F,
    axisLabel: `Time × ${spec.scale}`,
    sourceNode(id: number) {
      const k = Math.min(F - 1, Math.max(0, Math.floor(id / nodeStride)));
      return { frameIndex: k, time: frames[k].time, sourceId: id - k * nodeStride };
    },
    sourceEntity(id: number) {
      const k = Math.min(layers - 1, Math.max(0, Math.floor(id / entityStride)));
      return { frameIndex: k, time: frames[k].time, sourceId: id - k * entityStride };
    },
    diagnostics,
  };
}

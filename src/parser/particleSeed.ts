/**
 * Particle seeding inside a volume SubModelPart (roadmap item 69, DEM half).
 *
 * GiD meshes a DEM body by filling its volume with spheres; this is the same
 * mesh-side step for an existing mesh: candidate centres are sampled inside
 * the part's volume elements (tetrahedral decomposition, barycentric points),
 * accepted by a minimum-distance rule against already-placed spheres, with a
 * seeded PRNG so the packing is reproducible. Output: appended nodes, one
 * `Sphere3D1N` vertex element per sphere and an Elemental `RADIUS` field —
 * the shape every reader/writer/renderer already agrees on
 * (`sphereElements.ts`).
 *
 * Pure module: no vscode / DOM imports.
 */

import { decompositionFor } from "./cellDecomposition";
import { findSubModelPart } from "./subModelPartExtract";
import type { FieldData, MdpaModel } from "./types";

export interface ParticleSeedParams {
  /** SubModelPart whose volume is filled. */
  part: string;
  /** Target sphere count (> 0). */
  count: number;
  /** Sphere radius (mesh length units); overrides radiusField when set. */
  radius?: number;
  /** Nodal scalar field naming each candidate's radius (sampled at elements). */
  radiusField?: string;
  /** Reproducibility seed (default 42). */
  seed?: number;
  /**
   * Minimum centre distance as a multiple of the two radii sum
   * (default 1.0 = touching allowed). Must be > 0.
   */
  minDistanceFactor?: number;
  /** Candidate attempts cap (default count*100 + 10000). */
  maxAttempts?: number;
}

export interface ParticleSeedResult {
  placed: number;
  attempts: number;
  summary: string;
}

/** mulberry32: small deterministic PRNG (same seed → same packing). */
function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

type V3 = [number, number, number];

export function seedParticles(
  model: MdpaModel,
  params: ParticleSeedParams
): { model: MdpaModel; result: ParticleSeedResult } | { problem: string } {
  const part = findSubModelPart(model, params.part);
  if (!part) return { problem: `SubModelPart "${params.part}" is not in this mesh.` };
  if (!(params.count > 0) || !Number.isInteger(params.count)) return { problem: "particleSeed needs a positive integer count." };
  const radiusField = params.radiusField
    ? model.fields.find((f) => f.kind === "Nodal" && f.variable === params.radiusField && f.components === 1)
    : undefined;
  if (params.radiusField && !radiusField) {
    return { problem: `No scalar Nodal field "${params.radiusField}" to take radii from.` };
  }
  if (params.radius === undefined && !radiusField) return { problem: "particleSeed needs a radius or a radiusField." };
  if (params.radius !== undefined && !(params.radius > 0)) return { problem: "particleSeed radius must be positive." };
  const minFactor = params.minDistanceFactor ?? 1;
  if (!(minFactor > 0)) return { problem: "particleSeed minDistanceFactor must be positive." };

  const indexOf = new Map<number, number>();
  for (let i = 0; i < model.nodeCount; i++) indexOf.set(model.nodeIds[i], i);
  const pos = (id: number): V3 | undefined => {
    const at = indexOf.get(id);
    return at === undefined ? undefined : [model.coords[at * 3], model.coords[at * 3 + 1], model.coords[at * 3 + 2]];
  };

  // Volume elements of the part, decomposed to tets.
  const elementIds = new Set(part.elementIds);
  interface Tet { pts: V3[]; radiusAt: (p: V3) => number }
  const tets: Tet[] = [];
  const radiusAtNode = (nodeId: number): number => {
    if (params.radius !== undefined) return params.radius;
    const row = radiusField!.ids.indexOf(nodeId);
    const v = row >= 0 ? radiusField!.values[row] : Number.NaN;
    return Number.isFinite(v) && v > 0 ? v : Number.NaN;
  };
  for (const block of model.blocks) {
    if (block.kind !== "Elements" || block.count === 0) continue;
    const dec = decompositionFor(block.vtkCellType);
    if (!dec?.tets) continue;
    for (let i = 0; i < block.count; i++) {
      if (!elementIds.has(block.entityIds[i])) continue;
      const nodes: number[] = [];
      for (let k = 0; k < block.stride; k++) nodes.push(block.connectivity[i * block.stride + k]);
      for (const t of dec.tets) {
        const pts = t.map((local) => pos(nodes[local]));
        if (pts.some((p) => p === undefined)) continue;
        const nodeIdsTet = t.map((local) => nodes[local]);
        tets.push({
          pts: pts as V3[],
          radiusAt: (p) => {
            // Nearest-corner radius (a stated sampling, like the tools elsewhere).
            let best = 0;
            let bd = Infinity;
            (pts as V3[]).forEach((q, qi) => {
              const d = (p[0] - q[0]) ** 2 + (p[1] - q[1]) ** 2 + (p[2] - q[2]) ** 2;
              if (d < bd) { bd = d; best = qi; }
            });
            return radiusAtNode(nodeIdsTet[best]);
          },
        });
      }
    }
  }
  if (tets.length === 0) return { problem: `SubModelPart "${params.part}" carries no 3D volume elements to seed into.` };

  const rng = mulberry32(params.seed ?? 42);
  const maxAttempts = params.maxAttempts ?? params.count * 100 + 10000;
  const placed: { c: V3; r: number }[] = [];
  let attempts = 0;
  while (placed.length < params.count && attempts < maxAttempts) {
    attempts++;
    const tet = tets[Math.floor(rng() * tets.length)];
    // Uniform barycentric point in the tet (sorted-uniform weights).
    const sorted = [rng(), rng(), rng()].sort((a, b) => a - b);
    const w = [1 - sorted[2], sorted[2] - sorted[1], sorted[1] - sorted[0], sorted[0]];
    const [a, b, c, d] = tet.pts;
    const p: V3 = [
      w[0] * a[0] + w[1] * b[0] + w[2] * c[0] + w[3] * d[0],
      w[0] * a[1] + w[1] * b[1] + w[2] * c[1] + w[3] * d[1],
      w[0] * a[2] + w[1] * b[2] + w[2] * c[2] + w[3] * d[2],
    ];
    const r = tet.radiusAt(p);
    if (!(r > 0) || !Number.isFinite(r)) continue;
    let ok = true;
    for (const q of placed) {
      const dist = Math.hypot(p[0] - q.c[0], p[1] - q.c[1], p[2] - q.c[2]);
      if (dist < (r + q.r) * minFactor) { ok = false; break; }
    }
    if (ok) placed.push({ c: p, r });
  }
  if (placed.length === 0) {
    return { problem: `No sphere could be placed in "${params.part}" within ${maxAttempts} attempts — the radius may exceed the part's local size.` };
  }

  let maxNode = 0;
  for (const id of model.nodeIds) maxNode = Math.max(maxNode, id);
  let maxEntity = 0;
  for (const b of model.blocks) for (const e of b.entityIds) maxEntity = Math.max(maxEntity, e);
  const newNodeIds = placed.map((_, i) => maxNode + 1 + i);
  const newCoords = Float32Array.from([...model.coords, ...placed.flatMap((p) => [...p.c])]);
  const sphereIds = placed.map((_, i) => maxEntity + 1 + i);
  const radiusFieldOut: FieldData = {
    kind: "Elemental",
    variable: "RADIUS",
    components: 1,
    numericType: "float",
    ids: Int32Array.from(sphereIds),
    values: Float64Array.from(placed.map((p) => p.r)),
  };
  const prevRadius = model.fields.find((f) => f.kind === "Elemental" && f.variable === "RADIUS");
  const fields = prevRadius
    ? model.fields.map((f) => (f === prevRadius
        ? { ...f, ids: Int32Array.from([...prevRadius.ids, ...sphereIds]), values: Float64Array.from([...prevRadius.values, ...placed.map((p) => p.r)]) }
        : f))
    : [...model.fields, radiusFieldOut];
  // The seeded spheres join the part they were seeded into, so a later
  // extraction of that part (the DEM case's particles file, roadmap item 69)
  // carries them beside the background cells they were placed among.
  const withSpheres = (parts: MdpaModel["subModelParts"]): MdpaModel["subModelParts"] =>
    parts.map((part) =>
      part.path === params.part
        ? {
            ...part,
            nodeIds: Int32Array.from([...part.nodeIds, ...newNodeIds.filter((id) => !part.nodeIds.includes(id))]),
            elementIds: Int32Array.from([...part.elementIds, ...sphereIds]),
            children: withSpheres(part.children),
          }
        : { ...part, children: withSpheres(part.children) },
    );
  const out: MdpaModel = {
    ...model,
    subModelParts: withSpheres(model.subModelParts),
    nodeCount: model.nodeCount + placed.length,
    nodeIds: Int32Array.from([...model.nodeIds, ...newNodeIds]),
    coords: newCoords,
    blocks: [
      ...model.blocks,
      {
        kind: "Elements" as const,
        name: params.radius !== undefined ? "Sphere3D1N" : "Sphere3D1N",
        vtkCellType: 1,
        count: sphereIds.length,
        stride: 1,
        entityIds: Int32Array.from(sphereIds),
        propertyIds: Int32Array.from(sphereIds.map(() => 0)),
        connectivity: Int32Array.from(newNodeIds),
      },
    ],
    fields,
  };
  return {
    model: out,
    result: {
      placed: placed.length,
      attempts,
      summary: `Seeded ${placed.length} sphere(s) in "${params.part}" (${attempts} attempts${placed.length < params.count ? `, target ${params.count} not reached` : ""}).`,
    },
  };
}

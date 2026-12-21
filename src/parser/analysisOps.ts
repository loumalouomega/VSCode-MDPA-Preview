import { MESHIO_ID_KEY, MESHIO_KIND_KEY } from "./meshioFormats";
/** Shared meshio++ 16.27 analysis adapters. Reports never mutate their input. */
import { loadMeshio } from './meshio';
import { modelToMeshio, meshioToModel, meshioBlockOrder } from './meshioConvert';
import { cellCategory } from './writers/writerCommon';
import { VtkCellType } from './geometryMap';
import type { MdpaDiagnostic, MdpaModel } from './types';
import { extractSubModelPart, findSubModelPart } from './subModelPartExtract';
import { propertyNumber } from './propertiesParser';

export interface FeatureEdgeOptions {
  featureAngle?: number;
  feature?: boolean;
  boundary?: boolean;
  nonManifold?: boolean;
  inconsistent?: boolean;
}
export async function featureEdges(model: MdpaModel, options: FeatureEdgeOptions = {}) {
  const m = await loadMeshio();
  const angle = options.featureAngle ?? 30;
  if (!Number.isFinite(angle) || angle < 0 || angle > 180) throw new Error('Feature angle must be between 0 and 180 degrees.');
  const report = m.featureEdges(modelToMeshio({ ...model, is3D: true }, []), angle, options.feature ?? true, options.boundary ?? true, options.nonManifold ?? true, options.inconsistent ?? true);
  return { model: meshioToModel(report.mesh, []), counts: { feature: report.numFeature, boundary: report.numBoundary, nonManifold: report.numNonManifold, inconsistent: report.numInconsistent } };
}
export async function qualityGate(model: MdpaModel, require = '', maxInverted = 0, maxDegenerate = 0) {
  if (![maxInverted, maxDegenerate].every(Number.isInteger)) throw new Error('Quality count limits must be integers.');
  const m = await loadMeshio();
  const raw = modelToMeshio({ ...model, is3D: true }, [], { carriers: true });
  const report = m.checkQuality(raw, require, maxInverted, maxDegenerate);
  const ids = raw.cell_data?.[MESHIO_ID_KEY]?.flatMap(a => Array.from(a,Number)) ?? [];
  const kinds = raw.cell_data?.[MESHIO_KIND_KEY]?.flatMap(a => Array.from(a,Number)) ?? [];
  const cells = ids.map((id,i) => ({ id, kind: ["Elements","Conditions","Geometries"][kinds[i]] }));
  return { ...report, checks: report.checks.map(c => ({ ...c, worstEntity: cells[c.worstCell] ?? null })) };
}
export async function hausdorff(model: MdpaModel, other: MdpaModel, faceSamples = 0) {
  if (!Number.isInteger(faceSamples) || faceSamples < 0) throw new Error('faceSamples must be a nonnegative integer.');
  const m = await loadMeshio();
  const r = m.hausdorffDistance(modelToMeshio({ ...model, is3D: true }, []), modelToMeshio({ ...other, is3D: true }, []), faceSamples);
  return { ...r, sampled: true, faceSamples, worstPointA: Array.from(r.worstPointA), worstPointB: Array.from(r.worstPointB) };
}
export interface PeriodicOptions {
  slave: string;
  master: string;
  matrix?: number[];
  translate?: number[];
  rotate?: { axis: number[]; angle: number; center?: number[] };
  atol?: number;
  requireComplete?: boolean;
}
export function periodicMatrix(options: PeriodicOptions): number[] {
  if ([options.matrix, options.translate, options.rotate].filter(Boolean).length !== 1) throw new Error('Specify exactly one of matrix, translate or rotate.');
  if (options.matrix) {
    const a = options.matrix;
    if (a.length !== 16 || !a.every(Number.isFinite) || a[12] !== 0 || a[13] !== 0 || a[14] !== 0 || a[15] !== 1) throw new Error('matrix must be a finite row-major affine 4×4 matrix.');
    return [...a];
  }
  const m = [1,0,0,0, 0,1,0,0, 0,0,1,0, 0,0,0,1];
  if (options.translate) {
    if (options.translate.length !== 3 || !options.translate.every(Number.isFinite)) throw new Error('translate must contain three finite values.');
    options.translate.forEach((v,i) => m[i*4+3] = v);
  } else {
    const { axis, angle, center = [0,0,0] } = options.rotate!;
    if (axis.length !== 3 || center.length !== 3 || ![...axis,...center,angle].every(Number.isFinite) || !Math.hypot(...axis)) throw new Error('Rotation requires a nonzero axis, finite angle and center.');
    const [x,y,z] = axis.map(v => v/Math.hypot(...axis));
    const c = Math.cos(angle*Math.PI/180), s = Math.sin(angle*Math.PI/180), t=1-c;
    const r=[t*x*x+c,t*x*y-s*z,t*x*z+s*y,t*x*y+s*z,t*y*y+c,t*y*z-s*x,t*x*z-s*y,t*y*z+s*x,t*z*z+c];
    for(let i=0;i<3;i++) { for(let j=0;j<3;j++) m[i*4+j]=r[i*3+j]; m[i*4+3]=center[i]-r.slice(i*3,i*3+3).reduce((sum,v,j)=>sum+v*center[j],0); }
  }
  return m;
}
export async function periodicNodes(model: MdpaModel, options: PeriodicOptions) {
  const mesh = modelToMeshio({ ...model, is3D: true }, []);
  const indices = new Map(Array.from(model.nodeIds, (id,i) => [id,i]));
  // SubModelParts may have both point and cell carrier regions. Supply explicit
  // point regions assembled from their actual nodes to avoid ambiguous names.
  mesh.regions = ['slave','master'].map((role,i) => {
    const name = i ? options.master : options.slave;
    const part = extractSubModelPart(model, name);
    if (!part) throw new Error(`SubModelPart "${name}" not found.`);
    return { name: role, kind: 'point' as const, dim: 0, tag: i, entries: Int32Array.from(part.nodeIds, id => indices.get(id)!) };
  });
  const tolerance = options.atol ?? 1e-8;
  if (!Number.isFinite(tolerance) || tolerance < 0) throw new Error('atol must be finite and nonnegative.');
  const m = await loadMeshio();
  const r = m.matchPeriodicNodes(mesh, 'slave', 'master', periodicMatrix(options), tolerance, options.requireComplete ?? true);
  return { pairs: Array.from(r.slave, (index,i) => ({ slave: model.nodeIds[index], master: model.nodeIds[r.master[i]] })), unmatched: Array.from(r.unmatched, i => model.nodeIds[i]), numFixed: r.numFixed, maxResidual: r.maxResidual };
}


export interface IntersectionOptions {
  /** A second surface: report where the two meet instead of self-intersections. */
  other?: MdpaModel;
  /** Keep at most this many pairs (default 0: all); the counts still cover every pair. */
  maxPairs?: number;
  /** Build the line mesh of the intersection segments (default true). */
  segments?: boolean;
}
/** Entity ids per kind; the id lists are capped (`total` says how many there are). */
export interface IntersectionCells { Elements: number[]; Conditions: number[]; Geometries: number[]; total: number }

const INTERSECTION_ID_CAP = 20000;

function surfaceProblem(model: MdpaModel, label: string): string | undefined {
  if (model.blocks.some((b) => b.count > 0 && cellCategory(b.vtkCellType) === 'volume')) {
    return `${label} has volume cells; intersections are tested between surface facets. Export its skin first (Advanced ▸ Export skin…).`;
  }
  return model.blocks.some((b) => b.count > 0 && cellCategory(b.vtkCellType) === 'surface') ? undefined : `${label} has no surface cells (triangles or quadrilaterals).`;
}

function cellsOf(model: MdpaModel, globalIds: Iterable<number>): IntersectionCells {
  const blocks = meshioBlockOrder(model);
  const starts: number[] = [];
  let at = 0;
  for (const b of blocks) { starts.push(at); at += b.count; }
  const sets = { Elements: new Set<number>(), Conditions: new Set<number>(), Geometries: new Set<number>() };
  let bi = 0;
  for (const g of [...new Set(globalIds)].sort((a, b) => a - b)) {
    while (bi + 1 < blocks.length && g >= starts[bi + 1]) bi++;
    if (g < 0 || g >= at) continue;
    sets[blocks[bi].kind].add(blocks[bi].entityIds[g - starts[bi]]);
  }
  const cap = (x: Set<number>) => [...x].slice(0, INTERSECTION_ID_CAP);
  return { Elements: cap(sets.Elements), Conditions: cap(sets.Conditions), Geometries: cap(sets.Geometries), total: sets.Elements.size + sets.Conditions.size + sets.Geometries.size };
}

/**
 * Where a surface intersects itself, or (`options.other`) where two surfaces interpenetrate or touch, by
 * exact triangle-triangle tests (meshio++ >= 18.0.0). Read-only. `cells` names the facets of `model` that
 * take part (and `otherCells` those of the second surface), so a viewer can select them; `segments` is the
 * plain `{points, lines}` of the intersection curve.
 */
export async function findIntersectionsReport(model: MdpaModel, options: IntersectionOptions = {}) {
  const problem = surfaceProblem(model, 'The mesh') ?? (options.other ? surfaceProblem(options.other, 'The second mesh') : undefined);
  if (problem) throw new Error(problem);
  if (options.maxPairs !== undefined && !(Number.isInteger(options.maxPairs) && options.maxPairs >= 0)) throw new Error('maxPairs must be a nonnegative integer.');
  const m = await loadMeshio();
  const r = m.findIntersections(modelToMeshio({ ...model, is3D: true }, []), {
    ...(options.other ? { other: modelToMeshio({ ...options.other, is3D: true }, []) } : {}),
    segments: options.segments ?? true,
    ...(options.maxPairs ? { maxPairs: options.maxPairs } : {}),
  });
  const colA: number[] = [];
  const colB: number[] = [];
  for (let i = 0; i + 1 < r.pairs.length; i += 2) { colA.push(r.pairs[i]); colB.push(r.pairs[i + 1]); }
  const cells = cellsOf(model, options.other ? colA : [...colA, ...colB]);
  const otherCells = options.other ? cellsOf(options.other, colB) : undefined;
  let segments: { points: number[]; lines: number[] } | undefined;
  if (r.segments) {
    const seg = meshioToModel(r.segments, []);
    const index = new Map(Array.from(seg.nodeIds, (id, i) => [id, i]));
    const lines: number[] = [];
    for (const b of seg.blocks) for (let i = 0; i < b.count; i++) lines.push(2, index.get(b.connectivity[i * b.stride])!, index.get(b.connectivity[i * b.stride + 1])!);
    segments = { points: Array.from(seg.coords), lines };
  }
  return {
    mode: options.other ? 'two-surface' : 'self',
    clean: r.clean, numPairs: r.numPairs, numTrianglePairs: r.numTrianglePairs, numCoplanar: r.numCoplanar, numSegments: r.numSegments,
    numCellsA: r.numCellsA, numCellsB: r.numCellsB, truncated: r.truncated, warnings: r.warnings, cells, otherCells, segments,
  };
}

export interface TetrahedraCheckParams {
  /** A volume under this fraction of the longest edge cubed counts as zero (kernel default 1e-6). */
  zeroVolumeFactor?: number;
}

/**
 * Inverted, degenerate and overlapping tetrahedra (meshio++ >= 19.0.0 `checkTetrahedra`). Read-only; the
 * kernel reports counts only, so no cells are named. Linear and quadratic tetrahedra are examined.
 */
export async function checkTetrahedraReport(model: MdpaModel, options: TetrahedraCheckParams = {}) {
  if (!model.blocks.some((b) => b.count > 0 && (b.vtkCellType === VtkCellType.TETRA || b.vtkCellType === VtkCellType.QUADRATIC_TETRA))) {
    throw new Error('The mesh has no tetrahedra (Tetrahedra3D4N / Tetrahedra3D10N); there is nothing to check. Simplexify it first if it holds other volume cells.');
  }
  const z = options.zeroVolumeFactor;
  if (z !== undefined && !(Number.isFinite(z) && z >= 0)) throw new Error('zeroVolumeFactor must be a nonnegative number.');
  const m = await loadMeshio();
  const r = m.checkTetrahedra(modelToMeshio({ ...model, is3D: true }, []), z === undefined ? {} : { zeroVolumeFactor: z });
  return {
    valid: r.valid, numTetrahedra: r.numTetrahedra, numInverted: r.numInverted, numDegenerate: r.numDegenerate,
    numOverlaps: r.numOverlaps, minVolume: r.minVolume, maxVolume: r.maxVolume, warnings: r.warnings,
  };
}

export function describeTetrahedraCheck(r: Awaited<ReturnType<typeof checkTetrahedraReport>>): string {
  const n = (x: number) => x.toLocaleString('en-US');
  return r.valid
    ? `${n(r.numTetrahedra)} tetrahedra, all valid (volume ${+r.minVolume.toPrecision(4)} to ${+r.maxVolume.toPrecision(4)}).`
    : `${n(r.numTetrahedra)} tetrahedra: ${n(r.numInverted)} inverted, ${n(r.numDegenerate)} degenerate, ${n(r.numOverlaps)} overlapping pair(s) (smallest volume ${+r.minVolume.toPrecision(4)}).`;
}

export interface ContactPairsParams {
  /** SubModelPart whose NODES are the slave points. */
  slavePart: string;
  /** SubModelPart whose CELLS (elements or conditions) are the master facets. */
  masterPart: string;
  /** Largest distance a slave point may lie from a master facet and still pair (default: the kernel's own). */
  tolerance?: number;
  /** Refuse (instead of listing them) when any slave point finds no master. */
  requireComplete?: boolean;
}

/**
 * Slave-point to master-facet pairing for a contact definition (meshio++ >= 20.1.0 `contactPairs`). Read-only. The kernel
 * speaks in positions: slave points by index into the node list and master cells by global block-major index, so both are
 * translated back to the model's own node and entity ids. A slave node with no master within tolerance is listed in
 * `unmatched`, never given a gap of 0.
 */
export async function contactPairsReport(model: MdpaModel, params: ContactPairsParams, diagnostics: MdpaDiagnostic[] = []) {
  const dotted = (path: string) => path.split('/').join('.');
  if (!params.slavePart || !params.masterPart) throw new Error('Give slavePart (the SubModelPart of slave nodes) and masterPart (the SubModelPart of master cells).');
  if (params.tolerance !== undefined && !(Number.isFinite(params.tolerance) && params.tolerance >= 0)) throw new Error('tolerance must be a nonnegative number.');
  const slave = findSubModelPart(model, params.slavePart);
  const master = findSubModelPart(model, params.masterPart);
  if (!slave) throw new Error(`SubModelPart "${params.slavePart}" (the slave nodes) was not found.`);
  if (!master) throw new Error(`SubModelPart "${params.masterPart}" (the master cells) was not found.`);
  const mesh = modelToMeshio({ ...model, is3D: true }, diagnostics, { dim: 3 });
  const has = (name: string, kind: string) => (mesh.regions ?? []).some((r) => r.name === name && r.kind === kind);
  if (!has(dotted(params.slavePart), 'point')) throw new Error(`SubModelPart "${params.slavePart}" lists no nodes, so it has no slave points.`);
  if (!has(dotted(params.masterPart), 'cell')) throw new Error(`SubModelPart "${params.masterPart}" lists no cells, so it has no master facets.`);
  const options: { tolerance?: number; requireComplete?: boolean } = {};
  if (params.tolerance !== undefined) options.tolerance = params.tolerance;
  if (params.requireComplete !== undefined) options.requireComplete = params.requireComplete;
  const m = await loadMeshio();
  const r = m.contactPairs(mesh, { name: dotted(params.slavePart), kind: 'point' }, { name: dotted(params.masterPart), kind: 'cell' }, options);
  const order = meshioBlockOrder(model);
  const starts: number[] = [];
  let acc = 0;
  for (const b of order) { starts.push(acc); acc += b.count; }
  const cellOf = (g: number) => {
    let bi = starts.length - 1;
    while (bi > 0 && starts[bi] > g) bi--;
    const b = order[bi];
    return b ? { kind: b.kind, id: b.entityIds[g - starts[bi]] } : undefined;
  };
  const count = r.slavePoint.length;
  const widthOf = (a: ArrayLike<number>) => (count > 0 ? Math.round(a.length / count) : 0);
  const lw = widthOf(r.localCoordinates);
  // The kernel's arrays are aligned to the slave points: a slave point with no master keeps its slot with master -1 and zeros.
  const matched = Array.from({ length: count }, (_, i) => i).filter((i) => r.masterCell[i] >= 0);
  const pairs = matched.map((i) => {
    const c = cellOf(r.masterCell[i]);
    return {
      slaveNode: model.nodeIds[r.slavePoint[i]],
      masterKind: c?.kind,
      masterEntity: c?.id,
      masterFacet: r.masterFacet[i],
      masterSubfacet: r.masterSubfacet[i],
      gap: r.gap[i],
      closestPoint: [r.closestPoint[i * 3], r.closestPoint[i * 3 + 1], r.closestPoint[i * 3 + 2]],
      normal: [r.normal[i * 3], r.normal[i * 3 + 1], r.normal[i * 3 + 2]],
      localCoordinates: Array.from({ length: lw }, (_, k) => r.localCoordinates[i * lw + k]),
    };
  });
  const unmatched = Array.from({ length: count }, (_, i) => i).filter((i) => r.masterCell[i] < 0).map((i) => model.nodeIds[r.slavePoint[i]]);
  return { slavePart: params.slavePart, masterPart: params.masterPart, numPairs: pairs.length, numUnmatched: unmatched.length, unmatched, pairs };
}


export interface MassPropertiesParams {
  /** One density for every cell. Takes precedence over `densityField` and the Properties' DENSITY. */
  density?: number;
  /** A scalar Elemental field giving each cell's density. */
  densityField?: string;
  /** Restrict to one SubModelPart (slash path) and its subtree. */
  part?: string;
  /** Also report every SubModelPart on its own (default true; ignored with `part`). */
  perPart?: boolean;
  /** Treat the surface cells as a shell of this thickness. */
  thickness?: number;
  /** Point the inertia is taken about (default the centre of mass). */
  about?: 'centroid' | 'origin';
}

export interface MassBody {
  numCells: number;
  /** Volume, or area for a shell. */
  measure: number;
  mass: number;
  centre: number[];
  /** `xx yy zz xy yz zx`. */
  inertia: number[];
  principalMoments: number[];
  /** Row-major 3x3; column k is the axis of moment k. */
  principalAxes: number[];
  gyrationRadii: number[];
}

export interface MassPropertiesReport {
  kind: 'solid' | 'shell';
  densitySource: string;
  about: 'centroid' | 'origin';
  total: MassBody;
  parts: ({ part: string } & MassBody)[];
  skipped: { part: string; reason: string }[];
  warnings: string[];
}

/** The cells a mass is integrated over: the volume cells, else the surface cells (Elements first). */
function massBlocks(model: MdpaModel) {
  const of = (category: string) => model.blocks.filter((b) => b.count > 0 && cellCategory(b.vtkCellType) === category);
  const volume = of('volume');
  if (volume.length) return volume;
  const surface = of('surface');
  const elements = surface.filter((b) => b.kind === 'Elements');
  return elements.length ? elements : surface;
}

/**
 * Volume (or area), mass, centre of mass and inertia tensor (meshio++ >= 21.0.0 `massProperties`): of the
 * volume cells, of the body a closed surface encloses, or of a shell with `thickness`. Read-only. The density
 * is `density`, else `densityField`, else the DENSITY of each cell's Properties when every cell has one,
 * else 1 (mass then equals the measure). Named regions are not sent to the kernel, which refuses any open
 * one; each SubModelPart is measured on its own cells instead, and one that cannot be is listed in `skipped`.
 */
export async function massPropertiesReport(model: MdpaModel, options: MassPropertiesParams = {}): Promise<MassPropertiesReport> {
  const { density, densityField, thickness } = options;
  const about = options.about ?? 'centroid';
  if (density !== undefined && !(Number.isFinite(density) && density > 0)) throw new Error('density must be a positive number.');
  if (thickness !== undefined && !(Number.isFinite(thickness) && thickness > 0)) throw new Error('thickness must be a positive number.');
  const source = options.part ? extractSubModelPart(model, options.part) : model;
  if (!source) throw new Error(`No SubModelPart named "${options.part}".`);

  let densitySource = 'unit density (mass equals the measure)';
  let perCell: ((block: MdpaModel['blocks'][number], cell: number) => number) | undefined;
  if (density !== undefined) {
    densitySource = 'the given density';
  } else if (densityField !== undefined) {
    const field = model.fields.find((f) => f.kind === 'Elemental' && f.variable === densityField && f.components === 1);
    if (!field) throw new Error(`No scalar Elemental field named "${densityField}".`);
    const byId = new Map<number, number>();
    for (let i = 0; i < field.ids.length; i++) byId.set(field.ids[i], field.values[i]);
    densitySource = `the Elemental field ${densityField}`;
    perCell = (block, c) => {
      const value = block.kind === 'Elements' ? byId.get(block.entityIds[c]) : undefined;
      if (value === undefined || !(value > 0)) throw new Error(`${densityField} has no positive value on ${block.kind} ${block.entityIds[c]}.`);
      return value;
    };
  } else {
    const fromProperties = new Map<number, number>();
    for (const set of model.properties ?? []) {
      const value = propertyNumber(set, 'DENSITY');
      if (value !== undefined && value > 0) fromProperties.set(set.id, value);
    }
    const blocks = massBlocks(source);
    const covered = fromProperties.size > 0 && blocks.every((b) => b.propertyIds && Array.from(b.propertyIds).every((id) => fromProperties.has(id)));
    if (covered) {
      densitySource = "the Properties' DENSITY";
      perCell = (block, c) => fromProperties.get(block.propertyIds![c])!;
    }
  }

  const m = await loadMeshio();
  const warnings = new Set<string>();
  const run = (sub: MdpaModel): { kind: 'solid' | 'shell'; body: MassBody } => {
    const blocks = massBlocks(sub);
    if (!blocks.length) throw new Error('There are no volume or surface cells to integrate.');
    const only: MdpaModel = { ...sub, blocks, fields: [], subModelParts: [], is3D: true };
    const mesh = modelToMeshio(only, []);
    mesh.regions = [];
    if (perCell) {
      mesh.cell_data = {
        kkss_density: meshioBlockOrder(only).map((b) => Float64Array.from({ length: b.count }, (_, c) => perCell!(b, c))),
      };
    }
    const r = m.massProperties(mesh, density ?? 1, perCell ? 'kkss_density' : undefined, undefined, thickness ?? 0, about);
    r.warnings.forEach((w) => warnings.add(w));
    const t = r.total;
    return {
      kind: r.kind,
      body: {
        numCells: Number(t.numCells), measure: t.measure, mass: t.mass,
        centre: Array.from(t.centre, Number), inertia: Array.from(t.inertia, Number),
        principalMoments: Array.from(t.principalMoments, Number), principalAxes: Array.from(t.principalAxes, Number),
        gyrationRadii: Array.from(t.gyrationRadii, Number),
      },
    };
  };

  const total = run(source);
  const parts: MassPropertiesReport['parts'] = [];
  const skipped: MassPropertiesReport['skipped'] = [];
  if (!options.part && options.perPart !== false) {
    const paths: string[] = [];
    const walk = (list: MdpaModel['subModelParts']): void => {
      for (const p of list) { paths.push(p.path); walk(p.children); }
    };
    walk(model.subModelParts);
    for (const path of paths) {
      const sub = extractSubModelPart(model, path);
      // A part of nodes or boundary entities only is not a body of its own.
      if (!sub || massBlocks(sub).length === 0) continue;
      try {
        parts.push({ part: path, ...run(sub).body });
      } catch (e) {
        skipped.push({ part: path, reason: e instanceof Error ? e.message : String(e) });
      }
    }
  }
  return { kind: total.kind, densitySource, about, total: total.body, parts, skipped, warnings: [...warnings] };
}

export function describeMassProperties(r: MassPropertiesReport): string {
  const n = (x: number) => String(+x.toPrecision(5));
  const c = r.total.centre.map(n).join(', ');
  return `${r.kind === 'shell' ? 'Area' : 'Volume'} ${n(r.total.measure)}, mass ${n(r.total.mass)} (${r.densitySource}), centre of mass (${c}).` +
    (r.skipped.length ? ` ${r.skipped.length} SubModelPart(s) could not be measured.` : '');
}

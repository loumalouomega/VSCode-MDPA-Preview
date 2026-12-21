/**
 * Reassembles the rank meshes of a distributed run into one model (roadmap item
 * 111): the inverse of `partitionExport.ts` and of an MPI domain decomposition.
 *
 * Pure. Kratos keeps GLOBAL node and entity ids across partitions, so identity
 * is the id itself: a node or entity present in several pieces (interface nodes,
 * ghost cells) is the same one and is kept once. meshio++'s `mergePartitions`
 * is not used: it merges cells only and drops Properties, constraints and the
 * three per-kind id spaces this data contract needs.
 *
 * Pieces that disagree about an id (different coordinates, or a different node
 * list for an entity) are not partitions of one mesh, and are refused rather than
 * welded or renumbered.
 */
import type { EntityBlock, EntityKind, FieldData, MdpaModel, SubModelPart, MdpaDiagnostic } from "./types";
import type { ConstraintBlock } from "./constraintsParser";
import { finalizeModel } from "./modelBuilder";
import { carryFieldMeta } from "./fieldDimensions";

export interface PartitionPiece {
  model: MdpaModel;
  name: string;
}

export interface MergePartitionsResult {
  model: MdpaModel;
  /** Nodes present in more than one piece (the interfaces). */
  sharedNodes: number;
  /** Entities present in more than one piece (ghost / duplicated cells). */
  duplicateEntities: number;
  addedNodes: number;
  addedCells: number;
  diagnostics: MdpaDiagnostic[];
}

/** Partition bookkeeping fields: meaningless once the pieces are one mesh again. */
const DROPPED_FIELDS = new Set(["PARTITION_GHOST"]);

/** Throws an Error naming the first disagreement between the pieces. */
export function mergePartitions(base: PartitionPiece, others: PartitionPiece[]): MergePartitionsResult {
  const pieces = [base, ...others];
  const diagnostics: MdpaDiagnostic[] = [];
  let extent = 0;
  for (const p of pieces) {
    const b = p.model.bounds;
    extent = Math.max(extent, Math.hypot(b.max[0] - b.min[0], b.max[1] - b.min[1], b.max[2] - b.min[2]));
  }
  const tolerance = 1e-6 * (extent || 1);

  // --- nodes ----------------------------------------------------------------
  const nodeIds: number[] = [];
  const coords: number[] = [];
  const nodeRow = new Map<number, number>();
  let sharedNodes = 0;
  const counted = new Set<number>();
  for (const { model, name } of pieces) {
    for (let i = 0; i < model.nodeCount; i++) {
      const id = model.nodeIds[i];
      const x = model.coords[i * 3];
      const y = model.coords[i * 3 + 1];
      const z = model.coords[i * 3 + 2];
      const at = nodeRow.get(id);
      if (at === undefined) {
        nodeRow.set(id, nodeIds.length);
        nodeIds.push(id);
        coords.push(x, y, z);
        continue;
      }
      if (Math.hypot(coords[at * 3] - x, coords[at * 3 + 1] - y, coords[at * 3 + 2] - z) > tolerance) {
        throw new Error(`Node ${id} has different coordinates in "${name}": these are not partitions of one mesh.`);
      }
      if (!counted.has(id)) {
        counted.add(id);
        sharedNodes++;
      }
    }
  }

  // --- entities -------------------------------------------------------------
  interface Group {
    kind: EntityKind;
    name: string;
    vtkCellType?: number;
    stride: number;
    ids: number[];
    props: number[];
    hasProps: boolean;
    conn: number[];
  }
  const groups = new Map<string, Group>();
  const seen: Record<EntityKind, Map<number, string>> = { Elements: new Map(), Conditions: new Map(), Geometries: new Map() };
  let duplicateEntities = 0;
  for (const { model, name } of pieces) {
    for (const block of model.blocks) {
      const key = `${block.kind}\n${block.name}\n${block.vtkCellType ?? ""}\n${block.stride}`;
      let group = groups.get(key);
      if (!group) {
        group = { kind: block.kind, name: block.name, vtkCellType: block.vtkCellType, stride: block.stride, ids: [], props: [], hasProps: false, conn: [] };
        groups.set(key, group);
      }
      for (let c = 0; c < block.count; c++) {
        const id = block.entityIds[c];
        const nodes = Array.from(block.connectivity.subarray(c * block.stride, (c + 1) * block.stride));
        const signature = `${block.vtkCellType ?? block.stride}:${[...nodes].sort((a, b) => a - b).join(",")}`;
        const previous = seen[block.kind].get(id);
        if (previous !== undefined) {
          if (previous !== signature) {
            throw new Error(`${block.kind.slice(0, -1)} ${id} connects different nodes in "${name}": these are not partitions of one mesh.`);
          }
          duplicateEntities++;
          continue;
        }
        seen[block.kind].set(id, signature);
        group.ids.push(id);
        group.conn.push(...nodes);
        if (block.propertyIds) {
          group.hasProps = true;
          group.props.push(block.propertyIds[c]);
        } else group.props.push(0);
      }
    }
  }
  const blocks: EntityBlock[] = [...groups.values()]
    .filter((g) => g.ids.length > 0)
    .map((g) => ({
      kind: g.kind,
      name: g.name,
      vtkCellType: g.vtkCellType,
      count: g.ids.length,
      stride: g.stride,
      entityIds: Int32Array.from(g.ids),
      ...(g.hasProps ? { propertyIds: Int32Array.from(g.props) } : {}),
      connectivity: Int32Array.from(g.conn),
    }));

  // --- fields ---------------------------------------------------------------
  interface Column { source: FieldData; ids: number[]; values: number[]; fixed: number[]; hasFixed: boolean; taken: Set<number> }
  const columns = new Map<string, Column>();
  // A ghost cell's value is the neighbour's copy: the owner's row wins.
  const ghostRows = pieces.map(({ model }) => {
    const ghost = new Set<string>();
    for (const f of model.fields) {
      if (f.variable !== "PARTITION_GHOST") continue;
      f.ids.forEach((id, r) => {
        if (f.values[r * f.components] !== 0) ghost.add(`${f.kind}:${id}`);
      });
    }
    return ghost;
  });
  for (const ghostPass of [false, true]) {
    pieces.forEach(({ model, name }, p) => {
      for (const f of model.fields) {
        if (DROPPED_FIELDS.has(f.variable)) continue;
        const key = `${f.kind}\n${f.variable}`;
        let col = columns.get(key);
        if (!col) columns.set(key, (col = { source: f, ids: [], values: [], fixed: [], hasFixed: false, taken: new Set() }));
        if (col.source.components !== f.components) {
          throw new Error(`Field ${f.variable} has ${f.components} component(s) in "${name}" and ${col.source.components} elsewhere.`);
        }
        f.ids.forEach((id, r) => {
          if (ghostRows[p].has(`${f.kind}:${id}`) !== ghostPass || col!.taken.has(id)) return;
          col!.taken.add(id);
          col!.ids.push(id);
          for (let k = 0; k < f.components; k++) col!.values.push(f.values[r * f.components + k]);
          col!.fixed.push(f.fixed?.[r] ?? 0);
          if (f.fixed) col!.hasFixed = true;
        });
      }
    });
  }
  const fields: FieldData[] = [...columns.values()].map((c) =>
    carryFieldMeta(c.source, {
      kind: c.source.kind,
      variable: c.source.variable,
      components: c.source.components,
      ids: Int32Array.from(c.ids),
      values: Float64Array.from(c.values),
      ...(c.hasFixed ? { fixed: Uint8Array.from(c.fixed) } : {}),
    })
  );

  // --- SubModelParts ----------------------------------------------------------
  const union = (lists: Int32Array[]): Int32Array => {
    const set = new Set<number>();
    for (const list of lists) for (const id of list) set.add(id);
    return Int32Array.from([...set].sort((a, b) => a - b));
  };
  const mergeParts = (levels: SubModelPart[][]): SubModelPart[] => {
    const byName = new Map<string, SubModelPart[]>();
    for (const level of levels) {
      for (const part of level) {
        const list = byName.get(part.name);
        if (list) list.push(part);
        else byName.set(part.name, [part]);
      }
    }
    return [...byName.values()].map((same) => ({
      ...same[0],
      nodeIds: union(same.map((p) => p.nodeIds)),
      elementIds: union(same.map((p) => p.elementIds)),
      conditionIds: union(same.map((p) => p.conditionIds)),
      geometryIds: union(same.map((p) => p.geometryIds)),
      constraintIds: union(same.map((p) => p.constraintIds)),
      children: mergeParts(same.map((p) => p.children)),
    }));
  };
  const subModelParts = mergeParts(pieces.map((p) => p.model.subModelParts));

  const model = finalizeModel({
    nodeCount: nodeIds.length,
    nodeIds: Int32Array.from(nodeIds),
    coords: Float32Array.from(coords),
    blocks,
    fields,
    diagnostics: [...base.model.diagnostics, ...diagnostics],
    subModelParts,
    globals: base.model.globals,
  });
  model.meta = base.model.meta;

  // --- Properties and constraints ----------------------------------------
  const properties = new Map<number, NonNullable<MdpaModel["properties"]>[number]>();
  for (const p of pieces) {
    for (const set of p.model.properties ?? []) {
      const first = properties.get(set.id);
      if (!first) properties.set(set.id, set);
      else if (JSON.stringify(first) !== JSON.stringify(set)) {
        diagnostics.push({ line: 0, message: `Properties ${set.id} differ in "${p.name}"; the first definition is kept.` });
      }
    }
  }
  if (properties.size) model.properties = [...properties.values()];
  const constraints = new Map<string, ConstraintBlock>();
  const constraintIds = new Set<number>();
  for (const p of pieces) {
    for (const block of p.model.constraints ?? []) {
      const key = `${block.name}\n${block.variables.join(",")}`;
      let target = constraints.get(key);
      if (!target) constraints.set(key, (target = { ...block, rows: [] }));
      for (const row of block.rows) {
        const id = row.kind === "linear" ? row.id : undefined;
        if (id !== undefined) {
          if (constraintIds.has(id)) continue;
          constraintIds.add(id);
        } else if (target.rows.some((r) => JSON.stringify(r) === JSON.stringify(row))) continue;
        target.rows.push(row);
      }
    }
  }
  if (constraints.size) model.constraints = [...constraints.values()];
  model.diagnostics = [...base.model.diagnostics, ...diagnostics];

  const cellCount = (m: MdpaModel) => m.blocks.reduce((n, b) => n + b.count, 0);
  return {
    model,
    sharedNodes,
    duplicateEntities,
    addedNodes: nodeIds.length - base.model.nodeCount,
    addedCells: cellCount(model) - cellCount(base.model),
    diagnostics,
  };
}

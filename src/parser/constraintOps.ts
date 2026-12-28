/**
 * Creating and deleting single multi-point constraints (former roadmap item 23).
 * Pure. Both keep the two id spaces a constraint lives in consistent: the node
 * ids it names must exist, and a deleted id is pruned from every SubModelPart
 * (the defect `constraintsParser.ts` exists to prevent).
 */
import {
  ConstraintBlock,
  definedConstraintIds,
  filterConstraintsById,
  maxDefinedConstraintId,
  pruneSubModelPartConstraints,
} from "./constraintsParser";
import type { MdpaModel, SubModelPart } from "./types";

export interface CreateConstraintParams {
  slave: number;
  masters: number[];
  weights: number[];
  variable: string;
  masterVariables?: string[];
  constant?: number;
  /** A SubModelPart path that should list the new constraint. */
  part?: string;
}

const listed = (p: SubModelPart): number[] => [...Array.from(p.constraintIds), ...p.children.flatMap(listed)];

export function createConstraintModel(model: MdpaModel, p: CreateConstraintParams): { model: MdpaModel; id: number } {
  const have = new Set<number>(model.nodeIds);
  if (!have.has(p.slave)) throw new Error(`Slave node ${p.slave} is not in the mesh.`);
  if (p.masters.length === 0) throw new Error("A constraint needs at least one master node.");
  if (p.masters.length !== p.weights.length) throw new Error("Give one weight per master node.");
  for (const m of p.masters) if (!have.has(m)) throw new Error(`Master node ${m} is not in the mesh.`);
  const variables = p.masterVariables ?? p.masters.map(() => p.variable);
  if (!Array.isArray(variables) || variables.length !== p.masters.length) throw new Error("Give one variable per master.");
  const header = [p.variable, ...variables];
  for (const v of header) {
    if (typeof v !== "string" || !/^[A-Za-z_][A-Za-z0-9_]*$/.test(v)) throw new Error(`"${v}" is not a legal variable name.`);
  }
  if (p.weights.some(w => !Number.isFinite(w)) || (p.constant !== undefined && !Number.isFinite(p.constant))) {
    throw new Error("Weights and constant must be finite numbers.");
  }
  const key = (node: number, variable: string) => `${node}:${variable}`;
  const target = key(p.slave, p.variable);
  const terms = p.masters.map((m, i) => key(m, variables[i]));
  if (terms.includes(target)) throw new Error("A degree of freedom cannot be its own master.");
  if (new Set(terms).size !== terms.length) throw new Error("Master degrees of freedom must be distinct.");
  const blocks = model.constraints ?? [];
  const parents = new Map<string, string[]>();
  for (const block of blocks) {
    for (const r of block.rows) {
      if (r.kind !== "linear") continue;
      for (const slave of r.slaveIds) {
        const dof = key(slave, block.variables[0]);
        if (dof === target) throw new Error(`${target} is already constrained by #${r.id}.`);
        const links = parents.get(dof) ?? [];
        r.masterIds.forEach((m, i) => links.push(key(m, block.variables[i + 1] ?? block.variables[0])));
        parents.set(dof, links);
      }
    }
  }
  const pending = new Set(terms);
  for (const dof of pending) {
    if (dof === target) throw new Error(`Constraint would create a cycle at ${target}.`);
    for (const parent of parents.get(dof) ?? []) pending.add(parent);
  }
  let id = maxDefinedConstraintId(blocks);
  for (const sp of model.subModelParts) for (const v of listed(sp)) if (v > id) id = v;
  id += 1;
  const row = { kind: "linear" as const, id, constant: p.constant ?? 0, weights: p.weights.slice(), slaveIds: [p.slave], masterIds: p.masters.slice() };
  const name = "LinearMasterSlaveConstraint";
  const at = blocks.findIndex((b) => b.name === name && b.variables.length === header.length && b.variables.every((v, i) => v === header[i]));
  const next: ConstraintBlock[] =
    at >= 0
      ? blocks.map((b, i) => (i === at ? { ...b, rows: [...b.rows, row] } : b))
      : [...blocks, { name, variables: header, rows: [row] }];

  let parts = model.subModelParts;
  if (p.part) {
    let found = false;
    const walk = (sp: SubModelPart): SubModelPart => {
      if (sp.path === p.part) {
        found = true;
        return { ...sp, constraintIds: Int32Array.from([...Array.from(sp.constraintIds), id]) };
      }
      return { ...sp, children: sp.children.map(walk) };
    };
    parts = model.subModelParts.map(walk);
    if (!found) throw new Error(`SubModelPart "${p.part}" does not exist.`);
  }
  return { model: { ...model, constraints: next, subModelParts: parts }, id };
}

export function deleteConstraintsModel(model: MdpaModel, ids: number[]): { model: MdpaModel; deleted: number } {
  const drop = new Set(ids);
  const before = definedConstraintIds(model.constraints);
  const deleted = before.filter((id) => drop.has(id)).length;
  if (deleted === 0) return { model, deleted: 0 };
  const constraints = filterConstraintsById(model.constraints, (id) => !drop.has(id));
  const keep = new Set(definedConstraintIds(constraints));
  const parts = pruneSubModelPartConstraints(model.subModelParts, keep).parts;
  return { model: { ...model, constraints, subModelParts: parts }, deleted };
}

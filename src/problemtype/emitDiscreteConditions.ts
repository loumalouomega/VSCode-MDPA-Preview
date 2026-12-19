/**
 * Discrete-condition emission for springs, point masses and rigid links
 * (roadmap item 95).
 *
 * The assigned parts rarely carry the elements Kratos assembles, so — like the
 * load conditions of `emitLoadConditions.ts` — assigning one of these
 * conditions synthesizes its elements into a sibling SubModelPart
 * (`<part><Sibling>`), with a fresh Properties set carrying the constants:
 *  - Spring: `SpringDamperElement{2,3}D2N` pairs (part node → partner part
 *    node by order, or → a synthesized fixed ground node), properties
 *    `NODAL_DISPLACEMENT_STIFFNESS` (+ optional rotational/damping twins).
 *  - Point mass: `NodalConcentratedElement{2,3}D1N` per part node, properties
 *    `NODAL_MASS` (+ optional `NODAL_INERTIA`).
 *  - Rigid link: `LinearMasterSlaveConstraint` rows tying each slave node to
 *    its master counterpart (translation always; rotation rows when the
 *    formulation carries ROTATION dofs). No sibling part: constraints live in
 *    their own blocks, and the slave part gains the constraint ids.
 *  - Cyclic link (roadmap item 99): rotated tie `u_slave = R(axis, θ)·u_master`,
 *    pairs matched by rotated position; any unmatched slave refuses the link.
 *
 * Pure module: no vscode / DOM imports. The input model is never mutated.
 */

import { EntityBlock, MdpaModel, SubModelPart } from "../parser/types";
import { ConstraintBlock } from "../parser/constraintsParser";
import type { PropertySet } from "../parser/propertiesParser";
import { findSubModelPart, subModelPartNodeIds } from "../parser/subModelPartExtract";
import { lumpedNodalMasses } from "../parser/modalMass";
import { siblingPathFor } from "./emitLoadConditions";
import type { Assignment, JsonValue } from "./types";

export interface DiscreteEmitRequest {
  smpPath: string;
  conditionId: string;
  values: Record<string, JsonValue>;
}

export interface DiscreteEmitOptions {
  domainSize: 2 | 3;
  /** The case carries ROTATION dofs (rigid-link rotation rows, fixed ground rotation). */
  rotationDofs: boolean;
  /** Property ids the materials file already owns (1..n), so emitted constants do not collide. */
  reservedPropertyIds?: number;
}

export interface DiscreteEmitResult {
  model: MdpaModel;
  added: { path: string; elements: number; name: string }[];
  warnings: string[];
}

const parentPathOf = (path: string): string =>
  path.includes("/") ? path.slice(0, path.lastIndexOf("/")) : "";

function insertUnder(parts: SubModelPart[], parentPath: string, sibling: SubModelPart): SubModelPart[] {
  if (parentPath === "") return [...parts, sibling];
  return parts.map((p) =>
    p.path === parentPath
      ? { ...p, children: [...p.children, sibling] }
      : { ...p, children: insertUnder(p.children, parentPath, sibling) }
  );
}

function partNodesSorted(model: MdpaModel, part: SubModelPart): number[] {
  const set = subModelPartNodeIds(model, part.path);
  return set ? [...set].sort((a, b) => a - b) : [];
}

const asNum = (v: JsonValue | undefined): number | undefined =>
  typeof v === "number" && Number.isFinite(v) ? v : undefined;

const asVec3 = (v: JsonValue | undefined): number[] | undefined =>
  Array.isArray(v) && v.length === 3 && v.every((x) => typeof x === "number" && Number.isFinite(x))
    ? (v as number[]).slice()
    : undefined;

const asStr = (v: JsonValue | undefined): string | undefined =>
  typeof v === "string" && v.trim() ? v.trim() : undefined;

function nextPropertyId(model: MdpaModel, reserved = 0): number {
  let id = reserved;
  for (const p of model.properties ?? []) id = Math.max(id, p.id);
  return id + 1;
}

function nextElementId(model: MdpaModel): number {
  let id = 1;
  for (const block of model.blocks) {
    if (block.kind !== "Elements") continue;
    for (const e of block.entityIds) id = Math.max(id, e + 1);
  }
  return id;
}

function nextConstraintId(model: MdpaModel): number {
  let id = 1;
  for (const block of model.constraints ?? []) for (const row of block.rows) if (row.kind === "linear") id = Math.max(id, row.id + 1);
  return id;
}

function nodePos(model: MdpaModel, id: number): [number, number, number] | undefined {
  for (let i = 0; i < model.nodeCount; i++) {
    if (model.nodeIds[i] === id) return [model.coords[i * 3], model.coords[i * 3 + 1], model.coords[i * 3 + 2]];
  }
  return undefined;
}

/** Appends a fixed ground node + its DISPLACEMENT (and ROTATION) NodalData rows; returns its id. */
function addGroundNode(model: MdpaModel, at: [number, number, number], rotationDofs: boolean): { model: MdpaModel; id: number } {
  let maxId = 0;
  for (const id of model.nodeIds) maxId = Math.max(maxId, id);
  const id = maxId + 1;
  const nodeIds = Int32Array.from([...model.nodeIds, id]);
  const coords = Float32Array.from([...model.coords, at[0], at[1], at[2]]);
  const dispAt = model.fields.findIndex((f) => f.kind === "Nodal" && f.variable === "DISPLACEMENT");
  let fields = model.fields;
  if (dispAt >= 0 && model.fields[dispAt].components === 3) {
    const prev = model.fields[dispAt];
    const fixed = prev.fixed ? Uint8Array.from(prev.fixed) : new Uint8Array(prev.ids.length);
    const nf = Uint8Array.from([...fixed, 1]);
    const grown = { ...prev, ids: Int32Array.from([...prev.ids, id]), values: Float64Array.from([...prev.values, 0, 0, 0]), fixed: nf };
    fields = fields.map((f, i) => (i === dispAt ? grown : f));
  } else {
    fields = [
      ...fields,
      {
        kind: "Nodal" as const,
        variable: "DISPLACEMENT",
        components: 3,
        ids: Int32Array.from([id]),
        values: Float64Array.from([0, 0, 0]),
        fixed: Uint8Array.from([1]),
      },
    ];
  }
  if (rotationDofs) {
    const rotAt = fields.findIndex((f) => f.kind === "Nodal" && f.variable === "ROTATION");
    if (rotAt >= 0 && fields[rotAt].components === 3) {
      const prev = fields[rotAt];
      const fixed = prev.fixed ? Uint8Array.from(prev.fixed) : new Uint8Array(prev.ids.length);
      const grown = { ...prev, ids: Int32Array.from([...prev.ids, id]), values: Float64Array.from([...prev.values, 0, 0, 0]), fixed: Uint8Array.from([...fixed, 1]) };
      fields = fields.map((f, i) => (i === rotAt ? grown : f));
    } else {
      fields = [
        ...fields,
        {
          kind: "Nodal" as const,
          variable: "ROTATION",
          components: 3,
          ids: Int32Array.from([id]),
          values: Float64Array.from([0, 0, 0]),
          fixed: Uint8Array.from([1]),
        },
      ];
    }
  }
  return { model: { ...model, nodeCount: model.nodeCount + 1, nodeIds, coords, fields }, id };
}

function addConstraintRows(
  blocks: ConstraintBlock[],
  header: string[],
  rows: ConstraintBlock["rows"]
): ConstraintBlock[] {
  const at = blocks.findIndex(
    (b) => b.name === "LinearMasterSlaveConstraint" && b.variables.length === header.length && b.variables.every((v, i) => v === header[i])
  );
  if (at >= 0) return blocks.map((b, i) => (i === at ? { ...b, rows: [...b.rows, ...rows] } : b));
  return [...blocks, { name: "LinearMasterSlaveConstraint", variables: header.slice(), rows }];
}

export function emitDiscreteConditions(
  model: MdpaModel,
  requests: DiscreteEmitRequest[],
  opts: DiscreteEmitOptions
): DiscreteEmitResult {
  const warnings: string[] = [];
  const added: DiscreteEmitResult["added"] = [];
  let output = model;

  for (const req of requests) {
    const part = findSubModelPart(output, req.smpPath);
    if (!part) {
      warnings.push(`"${req.smpPath}" is not in this mesh, so no "${req.conditionId}" was emitted for it.`);
      continue;
    }
    const nodes = partNodesSorted(output, part);
    if (nodes.length === 0) {
      warnings.push(`"${req.smpPath}" holds no nodes, so no "${req.conditionId}" was emitted for it.`);
      continue;
    }

    if (req.conditionId === "spring") {
      const stiffness = asVec3(req.values.stiffness);
      if (!stiffness || stiffness.every((v) => v === 0)) {
        warnings.push(`Spring on "${req.smpPath}": give a non-zero stiffness vector, so no spring was emitted.`);
        continue;
      }
      const partnerPath = asStr(req.values.partnerPart);
      let partners: number[];
      let groundAt: [number, number, number] | undefined;
      if (partnerPath) {
        const partner = findSubModelPart(output, partnerPath);
        if (!partner) {
          warnings.push(`Spring on "${req.smpPath}": partner part "${partnerPath}" is not in this mesh, so no spring was emitted.`);
          continue;
        }
        partners = partNodesSorted(output, partner);
        if (partners.length !== nodes.length) {
          warnings.push(`Spring on "${req.smpPath}": partner "${partnerPath}" has ${partners.length} node(s) against ${nodes.length} — pair them by order anyway (the shorter side stops early).`);
        }
      } else {
        const c: [number, number, number] = [0, 0, 0];
        for (const id of nodes) {
          const p = nodePos(output, id);
          if (p) { c[0] += p[0]; c[1] += p[1]; c[2] += p[2]; }
        }
        groundAt = [c[0] / nodes.length, c[1] / nodes.length, c[2] / nodes.length];
        partners = [];
      }
      const count = partnerPath ? Math.min(nodes.length, partners.length) : nodes.length;
      if (count === 0) continue;
      let groundId: number | undefined;
      if (groundAt) {
        const g = addGroundNode(output, groundAt, opts.rotationDofs);
        output = g.model;
        groundId = g.id;
      }
      const propId = nextPropertyId(output, opts.reservedPropertyIds ?? 0);
      const variables: PropertySet["variables"] = { NODAL_DISPLACEMENT_STIFFNESS: { kind: "vector", values: stiffness } };
      const damping = asVec3(req.values.damping);
      if (damping && damping.some((v) => v !== 0)) variables.NODAL_DAMPING_RATIO = { kind: "vector", values: damping };
      const rotStiffness = asVec3(req.values.rotationalStiffness);
      if (rotStiffness && rotStiffness.some((v) => v !== 0)) variables.NODAL_ROTATIONAL_STIFFNESS = { kind: "vector", values: rotStiffness };
      const rotDamping = asVec3(req.values.rotationalDamping);
      if (rotDamping && rotDamping.some((v) => v !== 0)) variables.NODAL_ROTATIONAL_DAMPING_RATIO = { kind: "vector", values: rotDamping };
      const properties = [...(output.properties ?? []), { id: propId, variables, tables: [] }];
      let nextId = nextElementId(output);
      const ids: number[] = [];
      const conn: number[] = [];
      for (let i = 0; i < count; i++) {
        ids.push(nextId++);
        conn.push(nodes[i], partnerPath ? partners[i] : groundId!);
      }
      const block: EntityBlock = {
        kind: "Elements",
        name: `SpringDamperElement${opts.domainSize}D2N`,
        count: ids.length,
        stride: 2,
        entityIds: Int32Array.from(ids),
        propertyIds: Int32Array.from(ids.map(() => propId)),
        connectivity: Int32Array.from(conn),
      };
      const siblingPath = siblingPathFor(req.smpPath, "Spring");
      const siblingNodes = [...new Set([...nodes.slice(0, count), ...(partnerPath ? partners.slice(0, count) : [groundId!])])].sort((a, b) => a - b);
      const parts = findSubModelPart(output, siblingPath)
        ? output.subModelParts
        : insertUnder(output.subModelParts, parentPathOf(req.smpPath), {
            name: `${part.name}Spring`,
            nodeIds: Int32Array.from(siblingNodes),
            elementIds: Int32Array.from(ids),
            conditionIds: new Int32Array(0),
            geometryIds: new Int32Array(0),
            constraintIds: new Int32Array(0),
            path: siblingPath,
            children: [],
          });
      output = { ...output, blocks: [...output.blocks, block], properties, subModelParts: parts };
      added.push({ path: siblingPath, elements: ids.length, name: block.name });
      continue;
    }

    if (req.conditionId === "pointMass") {
      const mass = asNum(req.values.mass);
      if (mass === undefined || mass <= 0) {
        warnings.push(`Point mass on "${req.smpPath}": give a positive mass, so no mass was emitted.`);
        continue;
      }
      const propId = nextPropertyId(output, opts.reservedPropertyIds ?? 0);
      const variables: PropertySet["variables"] = { NODAL_MASS: { kind: "number", value: mass } };
      const inertia = asNum(req.values.inertia);
      if (inertia !== undefined && inertia > 0) variables.NODAL_INERTIA = { kind: "number", value: inertia };
      const properties = [...(output.properties ?? []), { id: propId, variables, tables: [] }];
      let nextId = nextElementId(output);
      const ids = nodes.map(() => nextId++);
      const block: EntityBlock = {
        kind: "Elements",
        name: `NodalConcentratedElement${opts.domainSize}D1N`,
        count: ids.length,
        stride: 1,
        entityIds: Int32Array.from(ids),
        propertyIds: Int32Array.from(ids.map(() => propId)),
        connectivity: Int32Array.from(nodes),
      };
      const siblingPath = siblingPathFor(req.smpPath, "PointMass");
      const parts = findSubModelPart(output, siblingPath)
        ? output.subModelParts
        : insertUnder(output.subModelParts, parentPathOf(req.smpPath), {
            name: `${part.name}PointMass`,
            nodeIds: Int32Array.from(nodes),
            elementIds: Int32Array.from(ids),
            conditionIds: new Int32Array(0),
            geometryIds: new Int32Array(0),
            constraintIds: new Int32Array(0),
            path: siblingPath,
            children: [],
          });
      output = { ...output, blocks: [...output.blocks, block], properties, subModelParts: parts };
      added.push({ path: siblingPath, elements: ids.length, name: block.name });
      continue;
    }

    if (req.conditionId === "rigidLink") {
      const masterPath = asStr(req.values.masterPart);
      if (!masterPath) {
        warnings.push(`Rigid link on "${req.smpPath}": name the master part, so no link was emitted.`);
        continue;
      }
      if (masterPath === req.smpPath) {
        warnings.push(`Rigid link on "${req.smpPath}": the master is the slave part itself — a node cannot be its own master, so no link was emitted.`);
        continue;
      }
      const master = findSubModelPart(output, masterPath);
      if (!master) {
        warnings.push(`Rigid link on "${req.smpPath}": master part "${masterPath}" is not in this mesh, so no link was emitted.`);
        continue;
      }
      const masters = partNodesSorted(output, master);
      if (masters.length !== nodes.length) {
        warnings.push(`Rigid link on "${req.smpPath}": master "${masterPath}" has ${masters.length} node(s) against ${nodes.length} — linked by order anyway (the shorter side stops early).`);
      }
      const count = Math.min(nodes.length, masters.length);
      if (count === 0) continue;
      let nextId = nextConstraintId(output);
      let blocks: ConstraintBlock[] = output.constraints ? [...output.constraints] : [];
      const vars = ["DISPLACEMENT_X", "DISPLACEMENT_Y", "DISPLACEMENT_Z"];
      for (let a = 0; a < 3; a++) {
        const rows: ConstraintBlock["rows"] = [];
        for (let i = 0; i < count; i++) {
          rows.push({ kind: "linear", id: nextId++, constant: 0, weights: [1], slaveIds: [nodes[i]], masterIds: [masters[i]] });
        }
        blocks = addConstraintRows(blocks, [vars[a], vars[a]], rows);
      }
      if (opts.rotationDofs) {
        const rotVars = ["ROTATION_X", "ROTATION_Y", "ROTATION_Z"];
        for (let a = 0; a < 3; a++) {
          const b1 = (a + 1) % 3, b2 = (a + 2) % 3;
          const header = [vars[a], vars[a], rotVars[b1], rotVars[b2]];
          const rows: ConstraintBlock["rows"] = [];
          for (let i = 0; i < count; i++) {
            const sp = nodePos(output, nodes[i]);
            const mp = nodePos(output, masters[i]);
            if (!sp || !mp) continue;
            const d = [sp[0] - mp[0], sp[1] - mp[1], sp[2] - mp[2]];
            rows.push({
              kind: "linear",
              id: nextId++,
              constant: 0,
              weights: [1, d[b1], -d[b2]],
              slaveIds: [nodes[i]],
              masterIds: [masters[i], masters[i], masters[i]],
            });
          }
          if (rows.length > 0) blocks = addConstraintRows(blocks, header, rows);
        }
      }
      output = { ...output, constraints: blocks };
      added.push({ path: req.smpPath, elements: count, name: "LinearMasterSlaveConstraint" });
      continue;
    }

    if (req.conditionId === "cyclicLink") {
      // Rotated tie (roadmap item 99): u_slave = R(axis, θ) · u_master per pair,
      // paired by rotated position. A partial tie is a wrong model, so every
      // refusal here throws (planCaseMesh → generate refuses by name).
      const masterPath = asStr(req.values.masterPart);
      if (!masterPath) throw new Error(`Cyclic symmetry on "${req.smpPath}": name the master part.`);
      if (masterPath === req.smpPath) {
        throw new Error(`Cyclic symmetry on "${req.smpPath}": the master is the slave part itself — a node cannot be its own master.`);
      }
      const master = findSubModelPart(output, masterPath);
      if (!master) throw new Error(`Cyclic symmetry on "${req.smpPath}": master part "${masterPath}" is not in this mesh.`);
      const axisName = asStr(req.values.axis) ?? "z";
      const axisIdx = axisName === "x" ? 0 : axisName === "y" ? 1 : axisName === "z" ? 2 : -1;
      if (axisIdx < 0) throw new Error(`Cyclic symmetry on "${req.smpPath}": axis must be x, y or z, not "${axisName}".`);
      const angleDeg = asNum(req.values.angle);
      if (angleDeg === undefined || angleDeg === 0 || Math.abs(angleDeg) >= 360) {
        throw new Error(`Cyclic symmetry on "${req.smpPath}": give a sector angle in degrees, not 0 or a full turn.`);
      }
      const th = (angleDeg * Math.PI) / 180;
      const cos = Math.cos(th), sin = Math.sin(th);
      // R(axis, θ), right-handed.
      const R = [
        [1, 0, 0],
        [0, 1, 0],
        [0, 0, 1],
      ];
      const [i1, i2] = axisIdx === 0 ? [1, 2] : axisIdx === 1 ? [2, 0] : [0, 1];
      R[i1][i1] = cos; R[i1][i2] = -sin; R[i2][i1] = sin; R[i2][i2] = cos;
      const rot = (p: [number, number, number], s: number): [number, number, number] => {
        // s = +1 applies R(axis, +theta); s = -1 applies its inverse.
        const c = Math.cos(s * th), sn = Math.sin(s * th);
        const out: [number, number, number] = [p[0], p[1], p[2]];
        out[i1] = c * p[i1] - sn * p[i2];
        out[i2] = sn * p[i1] + c * p[i2];
        return out;
      };
      const masters = partNodesSorted(output, master);
      const tolIn = asNum(req.values.tolerance);
      const diag = Math.hypot(
        output.bounds.max[0] - output.bounds.min[0],
        output.bounds.max[1] - output.bounds.min[1],
        output.bounds.max[2] - output.bounds.min[2]
      ) || 1;
      const tol = tolIn !== undefined && tolIn > 0 ? tolIn : Math.max(diag * 1e-6, 1e-9);
      const pairs: { slave: number; master: number }[] = [];
      let unmatched = 0;
      for (const s of nodes) {
        const sp = nodePos(output, s);
        if (!sp) { unmatched++; continue; }
        const back = rot(sp, -1); // R(-θ)·p_slave should land on its master
        let best: number | undefined;
        let bestD = Infinity;
        for (const m of masters) {
          const mp = nodePos(output, m);
          if (!mp) continue;
          const d = Math.hypot(mp[0] - back[0], mp[1] - back[1], mp[2] - back[2]);
          if (d < bestD) { bestD = d; best = m; }
        }
        if (best === undefined || bestD > tol) unmatched++;
        else pairs.push({ slave: s, master: best });
      }
      if (unmatched > 0) {
        throw new Error(
          `Cyclic symmetry on "${req.smpPath}": ${unmatched} of ${nodes.length} slave node(s) have no master node of "${masterPath}" within ${tol} after rotating by ${angleDeg}° about ${axisName} — the angle does not match the cut, so no link was emitted.`
        );
      }
      let nextId = nextConstraintId(output);
      let blocks: ConstraintBlock[] = output.constraints ? [...output.constraints] : [];
      const dispVars = ["DISPLACEMENT_X", "DISPLACEMENT_Y", "DISPLACEMENT_Z"];
      const rotVars = ["ROTATION_X", "ROTATION_Y", "ROTATION_Z"];
      const emitRows = (vars: string[]): void => {
        for (let a = 0; a < 3; a++) {
          const entries = [0, 1, 2].filter((b) => Math.abs(R[a][b]) > 1e-15);
          const header = [vars[a], ...entries.map((b) => vars[b])];
          const rows: ConstraintBlock["rows"] = pairs.map((p) => ({
            kind: "linear" as const,
            id: nextId++,
            constant: 0,
            weights: entries.map((b) => R[a][b]),
            slaveIds: [p.slave],
            masterIds: entries.map(() => p.master),
          }));
          blocks = addConstraintRows(blocks, header, rows);
        }
      };
      emitRows(dispVars);
      if (opts.rotationDofs) emitRows(rotVars);
      output = { ...output, constraints: blocks };
      added.push({ path: req.smpPath, elements: pairs.length, name: "LinearMasterSlaveConstraint" });
      continue;
    }

    if (req.conditionId === "baseExcitation") {
      // Equivalent inertial load -m·a as POINT_LOAD NodalData on a sibling of
      // emitted point-load conditions (roadmap item 110). No process rewrites
      // it: the values live in the case mesh. Lumped masses need a density
      // (Properties or the condition's override) — lumpedNodalMasses refuses.
      // The load covers EVERY node's lumped mass, not only the assigned
      // part's: in the relative frame the whole body accelerates, and loads
      // placed only on the (fixed) support nodes are invisible to a modal
      // superposition (their eigenvector rows are zero) and carry only the
      // support layer's tributary mass. The assigned part authors the
      // axis/amplitude; the sibling still hangs under it.
      const axisName = asStr(req.values.axis) ?? "z";
      const axisIdx = axisName === "x" ? 0 : axisName === "y" ? 1 : axisName === "z" ? 2 : -1;
      if (axisIdx < 0) throw new Error(`Base excitation on "${req.smpPath}": axis must be x, y or z, not "${axisName}".`);
      const amplitude = asNum(req.values.amplitude);
      if (amplitude === undefined || amplitude < 0) {
        throw new Error(`Base excitation on "${req.smpPath}": give a non-negative amplitude.`);
      }
      const unit = asStr(req.values.amplitudeUnit) ?? "g";
      const accel = unit === "g" ? amplitude * 9.80665 : amplitude;
      const densityOverride = asNum(req.values.density);
      const { masses } = lumpedNodalMasses(output, densityOverride);
      const siblingPath = siblingPathFor(req.smpPath, "BaseExcitation");
      if (findSubModelPart(output, siblingPath)) continue;
      let nextId = nextElementId(output);
      // Rename collision guard: point-load condition ids live in Conditions space.
      let maxCond = 0;
      for (const b of output.blocks) if (b.kind === "Conditions") for (const e of b.entityIds) maxCond = Math.max(maxCond, e);
      nextId = Math.max(nextId, maxCond + 1);
      const allNodes = Array.from(output.nodeIds);
      const ids = allNodes.map(() => nextId++);
      const block: EntityBlock = {
        kind: "Conditions",
        name: `PointLoadCondition${opts.domainSize}D1N`,
        count: ids.length,
        stride: 1,
        entityIds: Int32Array.from(ids),
        propertyIds: Int32Array.from(ids.map(() => 0)),
        connectivity: Int32Array.from(allNodes),
      };
      // Merge POINT_LOAD rows: the inertial load ADDS to any existing row on
      // the node (an authored point load there still applies).
      const prev = output.fields.find((f) => f.kind === "Nodal" && f.variable === "POINT_LOAD");
      const byId = new Map<number, number[]>();
      if (prev) for (let i = 0; i < prev.ids.length; i++) byId.set(prev.ids[i], [...prev.values.subarray(i * prev.components, (i + 1) * prev.components)]);
      for (const id of allNodes) {
        const m = masses.get(id) ?? 0;
        const v = byId.get(id) ?? [0, 0, 0];
        v[axisIdx] += -m * accel;
        byId.set(id, v);
      }
      const mergedIds = Int32Array.from([...byId.keys()].sort((a, b) => a - b));
      const mergedVals = new Float64Array(mergedIds.length * 3);
      mergedIds.forEach((id, i) => { const r = byId.get(id)!; mergedVals[i * 3] = r[0]; mergedVals[i * 3 + 1] = r[1]; mergedVals[i * 3 + 2] = r[2]; });
      const fields = prev
        ? output.fields.map((f) => (f === prev ? { ...prev, components: 3, ids: mergedIds, values: mergedVals } : f))
        : [...output.fields, { kind: "Nodal" as const, variable: "POINT_LOAD", components: 3, ids: mergedIds, values: mergedVals }];
      const parts = insertUnder(output.subModelParts, parentPathOf(req.smpPath), {
        name: `${part.name}BaseExcitation`,
        nodeIds: Int32Array.from(allNodes),
        elementIds: new Int32Array(0),
        conditionIds: Int32Array.from(ids),
        geometryIds: new Int32Array(0),
        constraintIds: new Int32Array(0),
        path: siblingPath,
        children: [],
      });
      output = { ...output, blocks: [...output.blocks, block], fields, subModelParts: parts };
      added.push({ path: siblingPath, elements: ids.length, name: block.name });
      continue;
    }
  }

  if (!added.length) return { model, added, warnings };
  return { model: output, added, warnings };
}

/** The assignments of decl-declared discrete conditions, as emission requests. */
export function discreteEmitRequests(
  declConditions: { id: string }[],
  assignments: Assignment[]
): DiscreteEmitRequest[] {
  const known = new Set(declConditions.map((c) => c.id));
  return assignments
    .filter((a) => known.has(a.conditionId) && (a.conditionId === "spring" || a.conditionId === "pointMass" || a.conditionId === "rigidLink" || a.conditionId === "cyclicLink" || a.conditionId === "baseExcitation"))
    .map((a) => ({ smpPath: a.smpPath, conditionId: a.conditionId, values: a.values }));
}

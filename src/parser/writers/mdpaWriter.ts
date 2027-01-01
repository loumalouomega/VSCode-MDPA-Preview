/**
 * MdpaModel → Kratos .mdpa serializer (the inverse of mdpaParser.ts).
 *
 * Node ids and connectivity are written directly (MDPA is id-based, not
 * index-based).  Because the model keeps only a line-count for ModelPartData /
 * Table blocks (their text is not retained), a lossless Save copies those
 * blocks verbatim from the original source text when provided.
 *
 * `Constraints` used to be a verbatim block, copied through after the nodes.
 * It is now emitted from `model.constraints` (see `constraintsParser.ts`),
 * which is what lets an edit maintain it instead of leaving copied text keyed
 * to node ids the written mesh no longer has.  `Properties` has since made the
 * same move (see `propertiesParser.ts`): parsed on read, emitted from
 * `model.properties`, which is what lets a merged-in file's property sets
 * reach the output instead of being stranded behind the base file's verbatim
 * copy.  The ORDERING rule those splits survive unchanged and is load-bearing
 * rather than cosmetic: Properties / ModelPartData / Table are emitted BEFORE
 * `Begin Nodes`, while `Constraints` must be emitted AFTER the nodes and the
 * entity blocks, because Kratos' `ModelPartIO::ReadConstraintsBlock` resolves
 * a constraint's master/slave ids against nodes it has already read.  Emitting
 * `Constraints` early would write a file Kratos cannot read.
 *
 * Pure module: no vscode / DOM / vtk.js imports.
 */

import { separateBeamVectors } from "./beamVectors";
import { toKratosOrder } from "../kratosOrder";
import { FieldData, MdpaModel, SubModelPart } from "../types";
import {
  countConstraints,
  formatConstraintRow,
  undefinedConstraintIds,
  constraintHeaderVariables,
  groupRowsByMasterCount,
} from "../constraintsParser";
import { formatPropertyTable, formatPropertyValue } from "../propertiesParser";
import { isMdpaWasmAvailable, isWasmFault, retireMdpaWasm, writeMdpaWasm } from "../mdpaWasm";
import { num } from "./writerCommon";

export interface MdpaWriteOptions {
  /**
   * Original .mdpa text — its ModelPartData / Table blocks are copied into the
   * output verbatim.  Properties are NOT copied: they are emitted from
   * `model.properties` instead.
   */
  sourceText?: string;
  /**
   * Called with an advisory message when the output is written but something
   * about it cannot be guaranteed.  Never a reason to fail the write.  Today:
   * constraints or Properties the source declared that the model being written
   * no longer carries, and SubModelPart constraint ids no block defines.
   */
  onWarning?: (message: string) => void;
}

const FIELD_BLOCK: Record<FieldData["kind"], string> = {
  Nodal: "NodalData",
  Elemental: "ElementalData",
  Conditional: "ConditionalData",
};

/**
 * Top-level meta blocks copied verbatim from the source on a same-format Save,
 * emitted BEFORE `Begin Nodes`.  Properties is deliberately absent: it is
 * emitted from `model.properties` (see `writeProperties`), so merged-in sets
 * survive instead of being stranded behind the base file's copy.
 */
const VERBATIM_BLOCKS = ["ModelPartData", "Table"];

/** Extracts `Begin <type> …\n…\nEnd <type>` spans (any header args) from text. */
function extractBlocks(sourceText: string, types: string[]): string[] {
  const lines = sourceText.split(/\r?\n/);
  const out: string[] = [];
  let depth = 0;
  let buf: string[] = [];
  for (const line of lines) {
    const t = line.trim();
    const begin = /^Begin\s+(\w+)/.exec(t);
    if (depth === 0) {
      if (begin && types.includes(begin[1])) {
        depth = 1;
        buf = [line];
      }
      continue;
    }
    buf.push(line);
    if (/^Begin\s+\w+/.test(t)) depth++;
    else if (/^End\b/.test(t)) {
      depth--;
      if (depth === 0) {
        out.push(buf.join("\n"));
        buf = [];
      }
    }
  }
  return out;
}

/**
 * Emits `model.constraints`, one block per parsed block, rows indented two
 * spaces like every other row this writer produces.  A row that could not be
 * parsed is re-emitted as its own source text, so an unrecognised constraint
 * shape still round-trips.
 */
function writeConstraints(model: MdpaModel, lines: string[]): void {
  for (const block of model.constraints ?? []) {
    // Kratos fixes the master-dof count from the header and needs every row to
    // match, so a block mixing master counts is split, repeating the one variable.
    const groups = groupRowsByMasterCount(block.rows);
    const sameVar = block.variables.length > 0 && block.variables.every((v) => v === block.variables[0]);
    for (const g of groups) {
      const vars =
        groups.length > 1 && g.masters !== undefined && sameVar
          ? constraintHeaderVariables(block.variables[0], g.masters)
          : block.variables;
      const header = ["Begin Constraints", block.name, ...vars].filter((t) => t.length > 0).join(" ");
      lines.push(header);
      for (const row of g.rows) lines.push(`  ${formatConstraintRow(row)}`);
      lines.push("End Constraints", "");
    }
    if (groups.length === 0) lines.push(["Begin Constraints", block.name, ...block.variables].filter((t) => t).join(" "), "End Constraints", "");
  }
}

/**
 * Emits `model.properties`, one `Begin Properties <id>` block per set, with
 * each variable on its own line and nested Tables inline — the inverse of
 * `parsePropertiesBlock`.  Variable order follows insertion order (the file's
 * own order); a `string`-kind value is emitted verbatim, so an unrecognised
 * line (e.g. a `CONSTITUTIVE_LAW` name) round-trips byte-for-byte.
 */
function writeProperties(model: MdpaModel, lines: string[]): void {
  for (const set of model.properties ?? []) {
    lines.push(`Begin Properties ${set.id}`);
    for (const name of Object.keys(set.variables)) {
      const v = set.variables[name];
      if (v === undefined) continue;
      lines.push(`  ${name} ${formatPropertyValue(v)}`.trimEnd());
    }
    for (const t of set.tables) {
      for (const l of formatPropertyTable(t)) lines.push(`  ${l}`);
    }
    lines.push("End Properties", "");
  }
}

function writeNodes(model: MdpaModel, lines: string[]): void {
  lines.push("Begin Nodes");
  for (let i = 0; i < model.nodeCount; i++) {
    lines.push(
      `  ${model.nodeIds[i]} ${num(model.coords[i * 3])} ${num(model.coords[i * 3 + 1])} ${num(
        model.coords[i * 3 + 2]
      )}`
    );
  }
  lines.push("End Nodes", "");
}

function writeBlocks(model: MdpaModel, lines: string[]): void {
  for (const block of model.blocks) {
    lines.push(`Begin ${block.kind} ${block.name}`);
    const geom = block.kind === "Geometries";
    for (let c = 0; c < block.count; c++) {
      const conn: number[] = [];
      for (let k = 0; k < block.stride; k++) conn.push(block.connectivity[c * block.stride + k]);
      const id = block.entityIds[c];
      if (geom) {
        lines.push(`  ${id} ${conn.join(" ")}`);
      } else {
        const propId = block.propertyIds ? block.propertyIds[c] : 0;
        lines.push(`  ${id} ${propId} ${conn.join(" ")}`);
      }
    }
    lines.push(`End ${block.kind}`, "");
  }
}

function writeField(field: FieldData, lines: string[]): void {
  const block = FIELD_BLOCK[field.kind];
  const isNodal = field.kind === "Nodal";
  // Kratos's own MDPA writer spells nodal vectors as per-component scalar
  // blocks (DISPLACEMENT_X/Y/Z, POINT_LOAD_X/Y/Z, …) and its 10.4.x reader
  // segfaults in ReadNodalVectorialVariableData on the tuple form
  // `(x,y,z)` — verified live against the pinned build. Emit the component
  // form for nodal 2/3-component fields; wider tuples and the elemental /
  // conditional spellings keep the historical form.
  const split = isNodal && (field.components === 2 || field.components === 3);
  const suffixes = split ? (field.components === 2 ? ["_X", "_Y"] : ["_X", "_Y", "_Z"]) : [""];
  for (const [ci, suffix] of suffixes.entries()) {
    lines.push(`Begin ${block} ${field.variable}${suffix}`);
    for (let i = 0; i < field.ids.length; i++) {
      const id = field.ids[i];
      if (split) {
        const v = num(field.values[i * field.components + ci]);
        const fixed = field.fixed ? field.fixed[i] : 0;
        lines.push(`  ${id} ${fixed} ${v}`);
      } else if (field.components === 1) {
        const v = num(field.values[i]);
        if (isNodal) {
          const fixed = field.fixed ? field.fixed[i] : 0;
          lines.push(`  ${id} ${fixed} ${v}`);
        } else {
          lines.push(`  ${id} ${v}`);
        }
      } else {
        const comps: string[] = [];
        for (let k = 0; k < field.components; k++) comps.push(num(field.values[i * field.components + k]));
        // Widths past a vector carry their size, as the pinned files spell
        // ORIENTATION ([4] (w, x, y, z), roadmap item 69 increment 4).
        const vec = field.components > 3 ? `[${field.components}] (${comps.join(",")})` : `(${comps.join(",")})`;
        if (isNodal) {
          const fixed = field.fixed ? field.fixed[i] : 0;
          lines.push(`  ${id} ${fixed} ${vec}`);
        } else {
          lines.push(`  ${id} ${vec}`);
        }
      }
    }
    lines.push(`End ${block}`, "");
  }
}

function writeSubModelPart(part: SubModelPart, lines: string[], indent: string): void {
  lines.push(`${indent}Begin SubModelPart ${part.name}`);
  const inner = indent + "  ";
  if (part.data && part.data.length > 0) {
    lines.push(`${inner}Begin SubModelPartData`);
    for (const row of part.data) {
      lines.push(row.value.length > 0 ? `${inner}  ${row.key} ${row.value}` : `${inner}  ${row.key}`);
    }
    lines.push(`${inner}End SubModelPartData`);
  }
  const list = (tag: string, ids: Int32Array): void => {
    if (ids.length === 0) return;
    lines.push(`${inner}Begin ${tag}`);
    for (const id of ids) lines.push(`${inner}  ${id}`);
    lines.push(`${inner}End ${tag}`);
  };
  list("SubModelPartNodes", part.nodeIds);
  list("SubModelPartElements", part.elementIds);
  list("SubModelPartConditions", part.conditionIds);
  list("SubModelPartGeometries", part.geometryIds);
  list("SubModelPartConstraints", part.constraintIds);
  for (const child of part.children) writeSubModelPart(child, lines, inner);
  lines.push(`${indent}End SubModelPart`);
}

/**
 * Gives every part that lists cells but no nodes the nodes of those cells.
 * MED, Abaqus and Gmsh element groups arrive that way, and in Kratos a support
 * on a part without nodes holds nothing. Returns `model` when nothing is missing.
 */
export function withPartNodes(model: MdpaModel): MdpaModel {
  const bare = (p: SubModelPart): boolean => p.nodeIds.length === 0 && p.elementIds.length + p.conditionIds.length + p.geometryIds.length > 0;
  const any = (parts: readonly SubModelPart[]): boolean => parts.some((p) => bare(p) || any(p.children));
  if (!any(model.subModelParts)) return model;
  const rows = new Map<string, Map<number, [MdpaModel["blocks"][number], number]>>();
  for (const b of model.blocks) {
    let of = rows.get(b.kind);
    if (!of) rows.set(b.kind, (of = new Map()));
    for (let c = 0; c < b.count; c++) of.set(b.entityIds[c], [b, c]);
  }
  const close = (p: SubModelPart): SubModelPart => {
    const children = p.children.map(close);
    if (!bare(p)) return { ...p, children };
    const nodes = new Set<number>();
    for (const [kind, ids] of [["Elements", p.elementIds], ["Conditions", p.conditionIds], ["Geometries", p.geometryIds]] as const) {
      for (const id of ids) {
        const at = rows.get(kind)?.get(id);
        if (at) for (let k = 0; k < at[0].stride; k++) nodes.add(at[0].connectivity[at[1] * at[0].stride + k]);
      }
    }
    return { ...p, nodeIds: Int32Array.from(nodes).sort(), children };
  };
  return { ...model, subModelParts: model.subModelParts.map(close) };
}

/**
 * Spaces in part names as underscores: Kratos ends a name at the first space
 * and then refuses the file. Two siblings that would share a name stay apart.
 */
export function withReadableNames(model: MdpaModel): MdpaModel {
  const spaced = (parts: readonly SubModelPart[]): boolean => parts.some((p) => /\s/.test(p.name) || spaced(p.children));
  if (!spaced(model.subModelParts)) return model;
  const walk = (parts: readonly SubModelPart[], above: string): SubModelPart[] => {
    const taken = new Set(parts.map((p) => p.name).filter((n) => !/\s/.test(n)));
    return parts.map((p) => {
      let name = p.name;
      if (/\s/.test(name)) {
        const base = name.trim().replace(/\s+/g, "_");
        name = base;
        for (let n = 2; taken.has(name); n++) name = `${base}_${n}`;
        taken.add(name);
      }
      const path = above ? `${above}/${name}` : name;
      return { ...p, name, path, children: walk(p.children, path) };
    });
  };
  return { ...model, subModelParts: walk(model.subModelParts, "") };
}

/** Pure TypeScript serializer kept as the test oracle and fallback (roadmap item 87). */
export function writeMdpaTs(model: MdpaModel, opts: MdpaWriteOptions = {}): string {
  model = toKratosOrder(model);
  const lines: string[] = [];

  const preserved = opts.sourceText
    ? extractBlocks(opts.sourceText, VERBATIM_BLOCKS)
    : [];
  for (const b of preserved) lines.push(b, "");
  if (model.properties && model.properties.length > 0) {
    writeProperties(model, lines);
  } else {
    lines.push("Begin Properties 0", "End Properties", "");
  }

  writeNodes(model, lines);
  writeBlocks(model, lines);

  // Constraints go here — after the nodes and the entity blocks, which is both
  // where Kratos needs them and where real files put them (between
  // `End Conditions` and the first `Begin NodalData`).
  writeConstraints(model, lines);

  const { fields, suffix } = separateBeamVectors(model.fields);
  for (const field of fields) writeField(field, lines);
  for (const part of model.subModelParts) {
    writeSubModelPart(part, lines, "");
    lines.push("");
  }

  if (opts.onWarning) {
    warnAboutConstraints(model, opts.sourceText, opts.onWarning);
    warnAboutProperties(model, opts.sourceText, opts.onWarning);
  }

  return lines.join("\n") + "\n" + suffix;
}

/** Kratos refuses a file whose elements or conditions name properties it does not declare. */
function withDeclaredProperties(model: MdpaModel): MdpaModel {
  const declared = new Set(model.properties?.map((p) => p.id));
  // A model without sets has always been written with an empty set 0.
  const missing = new Set<number>(declared.size === 0 ? [0] : []);
  for (const b of model.blocks) {
    if (b.kind === "Geometries") continue;
    for (const id of b.propertyIds ?? [0]) if (!declared.has(id)) missing.add(id);
  }
  if (missing.size === 0) return model;
  const sets = [...(model.properties ?? []), ...[...missing].map((id) => ({ id, variables: {}, tables: [] }))];
  return { ...model, properties: sets.sort((a, b) => a.id - b.id) };
}

/** Serialises an MdpaModel to Kratos .mdpa text (Rust/WASM when available, else TS). */
export function writeMdpa(model: MdpaModel, opts: MdpaWriteOptions = {}): string {
  // A model read from `.mdpa` keeps its parts as their author listed them.
  if (opts.sourceText === undefined) model = withPartNodes(model);
  model = withReadableNames(model);
  const written = withDeclaredProperties(model);
  let text: string | undefined;
  if (isMdpaWasmAvailable()) {
    try {
      text = writeMdpaWasm(written, opts);
    } catch (err) {
      if (!isWasmFault(err)) throw err;
      retireMdpaWasm(err);
    }
  }
  text ??= writeMdpaTs(written, { ...opts, onWarning: undefined });
  if (opts.onWarning) {
    warnAboutConstraints(model, opts.sourceText, opts.onWarning);
    warnAboutProperties(model, opts.sourceText, opts.onWarning);
  }
  return text;
}

/**
 * Two advisory checks on the constraints, both computed from the model.
 *
 * The first is the one case where the source knows something the model does
 * not: the file declared constraints and the model carries none, i.e. an
 * operation dropped them (a remesh, a level-set split, a foreign-format round
 * trip).  They are **omitted rather than copied verbatim** — the copied text
 * would be keyed to node ids that operation has just replaced, which is exactly
 * the failure the parsed representation exists to end — so the write says what
 * it left out instead of writing something provably wrong.
 *
 * The second needs no source text at all and is the original defect class: a
 * `SubModelPartConstraints` list naming a constraint the file does not define.
 * Before constraints were parsed there was nothing to check that against.
 */
function warnAboutConstraints(
  model: MdpaModel,
  sourceText: string | undefined,
  onWarning: (message: string) => void
): void {
  const { linear, raw } = countConstraints(model.constraints);
  if (sourceText && linear + raw === 0) {
    const declared = (sourceText.match(/^[ \t]*Begin\s+Constraints\b/gm) ?? []).length;
    if (declared > 0) {
      onWarning(
        `${declared} Constraints block(s) in the original file are not in the model being ` +
          `written — an operation dropped them. They are omitted rather than copied onto ` +
          `node ids that have since changed.`
      );
    }
  }

  const undef = undefinedConstraintIds(model.constraints, model.subModelParts);
  if (undef.length > 0) {
    const shown = undef.slice(0, 8).join(", ") + (undef.length > 8 ? ", …" : "");
    onWarning(
      `${undef.length} SubModelPart constraint id(s) name constraints this file does not ` +
        `define (${shown}).`
    );
  }
}

/**
 * The Properties counterpart of the first constraints check: the source
 * declared Properties blocks and the model carries none, i.e. an operation
 * dropped them (a remesh, a level-set split, a foreign-format round trip).
 * They are **omitted rather than copied verbatim** — the copied text would
 * describe materials the output no longer references — so the write says what
 * it left out instead of writing something stale.
 */
function warnAboutProperties(
  model: MdpaModel,
  sourceText: string | undefined,
  onWarning: (message: string) => void
): void {
  if (model.properties && model.properties.length > 0) return;
  if (!sourceText) return;
  const declared = (sourceText.match(/^[ \t]*Begin\s+Properties\b/gm) ?? []).length;
  if (declared > 0) {
    onWarning(
      `${declared} Properties block(s) in the original file are not in the model being ` +
        `written — an operation dropped them. They are omitted rather than copied onto ` +
        `cells that no longer reference them.`
    );
  }
}

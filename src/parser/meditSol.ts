// Medit solution files (.sol ASCII, .solb binary) read as nodal fields of
// their mesh (roadmap item 75).
//
// A .sol file has values and no geometry, so it is never a mesh on its own: it
// pairs with a .mesh/.meshb that has the same stem and the same vertex count.
// MMG reads and writes its sizing metrics and level sets this way, so the
// pairing lets a metric computed elsewhere be inspected before a remesh.
//
// Grammar (ASCII): `MeshVersionFormatted v`, `Dimension d`, then
// `SolAtVertices`, the vertex count, `nfields t1 … tn` (1 scalar, 2 vector of
// d components, 3 symmetric tensor of d(d+1)/2 components) and one record per
// vertex holding every field's values in order, ended by `End`. Keywords are
// case-insensitive and `#` starts a comment. Binary .solb is the libMeshb GMF
// record stream of the same (magic, version, GmfDimension, then per-section
// code, next position, row count, field count, field types and float64/float32
// values; SolAtVertices is code 62, GmfEnd is 54); element sections are skipped
// through their next position, like upstream.
//
// Pure: no fs, no vscode, no wasm.

import { FieldData, MdpaDiagnostic } from "./types";

export interface MeditSolResult {
  fields: FieldData[];
  diagnostics: MdpaDiagnostic[];
  /** Vertex count the file declares (0 when it declares none). */
  vertexCount: number;
}

/** Candidate companion file names for a mesh file name, in preference order. */
export function meditSolCompanionNames(meshFileName: string): string[] {
  const m = /^(.*)\.(meshb?)$/i.exec(meshFileName);
  if (!m) return [];
  return m[2].toLowerCase() === "meshb" ? [`${m[1]}.solb`, `${m[1]}.sol`] : [`${m[1]}.sol`, `${m[1]}.solb`];
}

/** Candidate mesh names for a .sol/.solb file name. */
export function meditMeshForSolNames(solFileName: string): string[] {
  const m = /^(.*)\.(solb?)$/i.exec(solFileName);
  if (!m) return [];
  return [`${m[1]}.mesh`, `${m[1]}.meshb`];
}

const TYPE_NAMES: Record<number, string> = { 1: "scalar", 2: "vector", 3: "tensor" };

function componentsOf(type: number, dim: number): number {
  if (type === 1) return 1;
  if (type === 2) return dim;
  if (type === 3) return (dim * (dim + 1)) / 2;
  return 0;
}

/**
 * Parse an ASCII .sol against a mesh with `nodeIds` (storage order — the order
 * the mesh lists its vertices in). A vertex-count mismatch, a binary file or a
 * malformed record yields NO fields and one named diagnostic, never a
 * half-filled field. A buffer holding binary data is refused here — use
 * `parseMeditSolb` for `.solb`.
 */
export function parseMeditSol(text: string, nodeIds: ArrayLike<number>, fileLabel = "solution file"): MeditSolResult {
  const out: MeditSolResult = { fields: [], diagnostics: [], vertexCount: 0 };
  const warn = (message: string): MeditSolResult => {
    out.diagnostics.push({ line: 0, message: `${fileLabel}: ${message}` });
    out.fields = [];
    return out;
  };
  if (text.includes("\u0000")) return warn("binary Medit solution file; read it as .solb, not as ASCII text.");

  // Tokenise: strip comments, split on whitespace, keep keywords case-insensitive.
  const tokens: string[] = [];
  for (const line of text.split(/\r?\n/)) {
    const clean = line.replace(/#.*$/, "").trim();
    if (clean) tokens.push(...clean.split(/\s+/));
  }
  let pos = 0;
  let dim = 3;
  let found = false;
  while (pos < tokens.length) {
    const key = tokens[pos++].toLowerCase();
    if (key === "dimension") {
      dim = Number(tokens[pos++]);
      if (dim !== 2 && dim !== 3) return warn(`unsupported Dimension ${dim}.`);
    } else if (key === "solatvertices") {
      found = true;
      break;
    } else if (key === "meshversionformatted") {
      pos++;
    } else if (key === "end") {
      break;
    }
  }
  if (!found) return warn("no SolAtVertices section.");

  const count = Number(tokens[pos++]);
  const nFields = Number(tokens[pos++]);
  if (!Number.isInteger(count) || count < 0 || !Number.isInteger(nFields) || nFields < 1) return warn("malformed SolAtVertices header.");
  out.vertexCount = count;
  const types: number[] = [];
  for (let f = 0; f < nFields; f++) types.push(Number(tokens[pos++]));
  const widths = types.map((t) => componentsOf(t, dim));
  if (widths.some((w) => w === 0)) return warn(`unknown solution type ${types.find((_, i) => widths[i] === 0)}.`);

  if (count !== nodeIds.length) {
    return warn(`declares ${count} vertices but the mesh has ${nodeIds.length}; the solution is ignored.`);
  }
  const perVertex = widths.reduce((a, b) => a + b, 0);
  if (tokens.length - pos < count * perVertex) return warn("fewer values than the header declares.");

  const buffers = widths.map((w) => new Float64Array(count * w));
  for (let v = 0; v < count; v++) {
    for (let f = 0; f < nFields; f++) {
      for (let c = 0; c < widths[f]; c++) {
        const x = Number(tokens[pos++]);
        if (!Number.isFinite(x)) return warn(`non-numeric value at vertex ${v + 1}.`);
        buffers[f][v * widths[f] + c] = x;
      }
    }
  }
  const ids = Int32Array.from(nodeIds as ArrayLike<number>);
  for (let f = 0; f < nFields; f++) {
    out.fields.push({
      kind: "Nodal",
      variable: nFields === 1 ? "SOL" : `SOL_${f + 1}`,
      components: widths[f],
      ids: ids.slice(),
      values: buffers[f],
    });
  }
  out.diagnostics.push({
    line: 0,
    message: `${fileLabel}: read ${nFields} nodal field(s) (${types.map((t) => TYPE_NAMES[t]).join(", ")}); Medit stores no names, so they are called ${out.fields.map((f) => f.variable).join(", ")}.`,
  });
  return out;
}

// --- binary .solb ------------------------------------------------------------
// The libMeshb GMF record stream upstream documents: magic (1, byte-swapped
// for the other endianness), a version setting the widths (1: float32 values,
// else float64; 4: 8-byte counts; >= 3: 8-byte next positions), GmfDimension
// (code 3, then the next position and the 2/3 dimension), then per-section
// (code, next position, row count, field count, field types, values) and a
// GmfEnd code (54). SolAtVertices is code 62; element sections (63–68, 26)
// and unknown codes are skipped through their next position, like upstream.

const SOLB_VERTICES_CODE = 62;
const SOLB_END_CODE = 54;
const SOLB_RESERVED = new Set([0, 2, 11, 12, 51]);

function solbInt(view: DataView, at: number, width: 4 | 8, swap: boolean): number {
  if (width === 4) {
    const u = view.getUint32(at, true);
    const v = swap ? ((u & 0xff) << 24) | (((u >> 8) & 0xff) << 16) | (((u >> 16) & 0xff) << 8) | ((u >> 24) & 0xff) : u;
    return (v | 0) >> 0;
  }
  const lo = view.getUint32(at, true);
  const hi = view.getUint32(at + 4, true);
  const u = swap ? [hi, lo] : [lo, hi];
  // Row counts fit well below 2^53; a true 64-bit count would not fit in memory anyway.
  return u[1] * 4294967296 + u[0];
}

function solbReal(view: DataView, at: number, width: 4 | 8, swap: boolean): number {
  if (width === 4) {
    const buf = new ArrayBuffer(4);
    new Uint8Array(buf).set(new Uint8Array(view.buffer, view.byteOffset + at, 4));
    if (swap) new Uint8Array(buf).reverse();
    return new DataView(buf).getFloat32(0, true);
  }
  const buf = new ArrayBuffer(8);
  new Uint8Array(buf).set(new Uint8Array(view.buffer, view.byteOffset + at, 8));
  if (swap) new Uint8Array(buf).reverse();
  return new DataView(buf).getFloat64(0, true);
}

/**
 * Parse a binary .solb against a mesh with `nodeIds`. Same contract as the
 * ASCII parser: one named diagnostic and NO fields on any mismatch or malformed
 * record, never a half-filled field; element sections are skipped, not read.
 */
export function parseMeditSolb(bytes: Uint8Array, nodeIds: ArrayLike<number>, fileLabel = "solution file"): MeditSolResult {
  const out: MeditSolResult = { fields: [], diagnostics: [], vertexCount: 0 };
  const warn = (message: string): MeditSolResult => {
    out.diagnostics.push({ line: 0, message: `${fileLabel}: ${message}` });
    out.fields = [];
    return out;
  };
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  if (bytes.length < 24) return warn("truncated binary header.");
  let swap = false;
  const magic = view.getInt32(0, true);
  if (magic === 1) swap = false;
  else if (magic === 16777216) swap = true;
  else return warn("not a Medit binary solution file.");
  const version = solbInt(view, 4, 4, swap);
  if (version < 1 || version > 4) return warn(`unsupported binary version ${version}.`);
  const isize: 4 | 8 = version === 4 ? 8 : 4;
  const fsize: 4 | 8 = version === 1 ? 4 : 8;
  const psize: 4 | 8 = version >= 3 ? 8 : 4;
  if (solbInt(view, 8, 4, swap) !== 3) return warn("expected Dimension.");
  const dim = solbInt(view, 12 + psize, 4, swap);
  if (dim !== 2 && dim !== 3) return warn(`unsupported Dimension ${dim}.`);
  let at = 16 + psize;

  interface VertexSection { types: number[]; values: number[]; rows: number }
  const sections: VertexSection[] = [];
  for (;;) {
    if (at + 4 > bytes.length) {
      // Upstream warns and stops at a missing GmfEnd; a file with no vertex
      // section at all is still nothing to attach.
      break;
    }
    const code = solbInt(view, at, 4, swap);
    at += 4;
    if (code === SOLB_END_CODE) break;
    if (SOLB_RESERVED.has(code)) continue;
    if (code < 0 || code > 198) return warn(`unsupported field ${code}.`);
    if (at + psize > bytes.length) return warn("truncated section header.");
    const next = solbInt(view, at, psize, swap);
    const body = at + psize;
    if (code !== SOLB_VERTICES_CODE) {
      if (next <= body || next > bytes.length) return warn(`cannot skip section ${code}: its next-section position is outside the file.`);
      at = next;
      continue;
    }
    let p = body;
    if (p + isize + 4 > bytes.length) return warn("truncated SolAtVertices header.");
    const rows = solbInt(view, p, isize, swap);
    p += isize;
    const nTypes = solbInt(view, p, 4, swap);
    p += 4;
    if (rows < 0 || nTypes < 0) return warn("SolAtVertices has an impossible size.");
    if (p + nTypes * 4 > bytes.length) return warn("truncated SolAtVertices types.");
    const types: number[] = [];
    for (let i = 0; i < nTypes; i++) {
      types.push(solbInt(view, p, 4, swap));
      p += 4;
    }
    const widths = types.map((t) => componentsOf(t, dim));
    if (widths.some((w) => w === 0)) return warn(`unknown solution type ${types.find((_, i) => widths[i] === 0)}.`);
    const total = widths.reduce((a, b) => a + b, 0);
    if (rows > (bytes.length - p) / (total * fsize)) return warn("SolAtVertices is truncated.");
    const values = new Array<number>(rows * total);
    for (let i = 0; i < values.length; i++) {
      values[i] = solbReal(view, p, fsize, swap);
      p += fsize;
    }
    sections.push({ types, values, rows });
    // A writer-accurate next position wins over the read cursor, so a later
    // section is found even when this one carried padding.
    if (next <= body || next > bytes.length) return warn("SolAtVertices has its next-section position outside the file.");
    at = next;
  }
  if (sections.length === 0) return warn("no SolAtVertices section.");
  const count = sections[0].rows;
  if (!sections.every((s) => s.rows === count)) return warn("two SolAtVertices sections of different sizes.");
  out.vertexCount = count;
  if (count !== nodeIds.length) {
    return warn(`declares ${count} vertices but the mesh has ${nodeIds.length}; the solution is ignored.`);
  }
  const flatTypes = sections.flatMap((s) => s.types);
  const ids = Int32Array.from(nodeIds as ArrayLike<number>);
  for (const s of sections) {
    const sectionWidths = s.types.map((t) => componentsOf(t, dim));
    const sectionTotal = sectionWidths.reduce((a, b) => a + b, 0);
    let widthsSoFar = 0;
    for (let f = 0; f < s.types.length; f++) {
      const w = sectionWidths[f];
      const buf = new Float64Array(count * w);
      for (let r = 0; r < count; r++) {
        for (let c = 0; c < w; c++) buf[r * w + c] = s.values[r * sectionTotal + widthsSoFar + c];
      }
      widthsSoFar += w;
      out.fields.push({
        kind: "Nodal",
        variable: flatTypes.length === 1 ? "SOL" : `SOL_${out.fields.length + 1}`,
        components: w,
        ids: ids.slice(),
        values: buf,
      });
    }
  }
  out.diagnostics.push({
    line: 0,
    message: `${fileLabel}: read ${flatTypes.length} nodal field(s) (${flatTypes.map((t) => TYPE_NAMES[t]).join(", ")}); Medit stores no names, so they are called ${out.fields.map((f) => f.variable).join(", ")}.`,
  });
  return out;
}

/**
 * Write Nodal fields as ASCII `.sol` text (roadmap item 75's `mesh_convert`
 * write option). Only Nodal fields whose width names a solution type (scalar,
 * vector of the mesh dimension, symmetric tensor) are written, in sorted-name
 * order like upstream; anything else is listed in `skipped`. Integer arrays
 * are not solution data and are skipped with the reason.
 */
export function writeMeditSol(fields: readonly FieldData[], dim: 2 | 3): { text: string; types: number[]; names: string[]; skipped: string[] } {
  const skipped: string[] = [];
  const picked = fields
    .filter((f) => f.kind === "Nodal")
    .filter((f) => {
      const width = f.values.length > 0 && f.ids.length > 0 ? f.values.length / f.ids.length : 0;
      const type = width === 1 ? 1 : width === dim ? 2 : width === (dim * (dim + 1)) / 2 ? 3 : 0;
      if (!type) {
        skipped.push(`${f.variable}: ${width} components hold no ${dim}-D solution type`);
        return false;
      }
      return true;
    })
    .sort((a, b) => (a.variable < b.variable ? -1 : a.variable > b.variable ? 1 : 0));
  if (picked.length === 0) throw new Error("Medit: no floating-point Nodal field to write as a solution.");
  const count = picked[0].ids.length;
  for (const f of picked) {
    if (f.ids.length !== count) throw new Error(`Medit: field ${f.variable} covers ${f.ids.length} nodes but ${picked[0].variable} covers ${count}.`);
  }
  const types = picked.map((f) => {
    const width = f.values.length / f.ids.length;
    return width === 1 ? 1 : width === dim ? 2 : 3;
  });
  const names = picked.map((f) => f.variable);
  const lines = [`MeshVersionFormatted 2`, `Dimension ${dim}`, ``, `SolAtVertices`, `${count}`, `${types.length}${types.length > 0 ? " " + types.join(" ") : ""}`];
  for (let r = 0; r < count; r++) {
    const row: string[] = [];
    for (const f of picked) {
      const width = f.values.length / f.ids.length;
      for (let c = 0; c < width; c++) {
        const v = (f.values as ArrayLike<number>)[r * width + c];
        row.push(Number.isFinite(v) ? String(v) : "0");
      }
    }
    lines.push(row.join(" "));
  }
  lines.push(``, `End`, ``);
  return { text: lines.join("\n"), types, names, skipped };
}

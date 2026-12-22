import { sanitizeVariable } from "./meshioConvert";
import { openFoamCloudStamp, openFoamCloudTimes, readOpenFoamCloudFile } from "./openfoamCloud";
import { collectCaeFiles, caeSourcePaths } from "./caeFiles";
/**
 * Format dispatcher: routes a mesh file to the right parser by extension and
 * returns the universal MdpaModel.  Pure Node module (fs only).
 */

import { parseMdpaFile } from "./mdpaParser";
import * as fs from "node:fs";
import * as os from "node:os";
import * as zlib from "node:zlib";
import { readZip } from "./zip";
import * as path from "node:path";
import { decode as decodeBzip } from "seek-bzip";
import { MdpaDiagnostic, MdpaModel } from "./types";
import { parseVtkFile, parseVtkLegacyBinary } from "./vtkLegacyParser";
import { parseStl } from "./stlParser";
import { parseObj } from "./objParser";
import { parsePly } from "./plyParser";
import { parseVtkXml } from "./vtkXmlParser";
import { parseVtm } from "./vtkMultiblock";
import { parsePvd, parsePvdIndex, pvdTimeValues } from "./pvdIndex";
import {
  meshExtname,
  probesInFileSteps,
  SUPPORTED_MESH_EXTENSIONS,
  VTK_XML_EXTENSIONS,
} from "./meshFormats";
import { isMeshioReadExtension, meshioSiblingNames } from "./meshioFormats";
import { meditSolCompanionNames, meditMeshForSolNames, parseMeditSol, parseMeditSolb } from "./meditSol";
import { parseGidPostResGaussPoints } from "./gaussPoints";
import { parseGidPostBinary } from "./gidPostBinary";
import {
  cleanFlac3dPartNames,
  dropFlac3dInternalFields,
  reclassifyFlac3dFaces,
} from "./flac3dGroups";
import { isSafeEntryName } from "./problemZip";
import {
  applyOpenFoamPatches,
  collectDecomposedOpenFoamCase,
  collectOpenFoamCase,
  applyFoamDimensions,
  foamBoundaryFields,
  listOpenFoamProcessors,
  listOpenFoamRegions,
  listOpenFoamTimeFieldNames,
  listOpenFoamTimes,
  openFoamCaseDir,
  openFoamCaseSize,
  openFoamCaseStamp,
  OpenFoamPatch,
  readFoamFile,
} from "./openfoamCase";
import { finalizeModel } from "./modelBuilder";
import { mergeManyModels, MergeSource } from "./mergeMeshHost";
import { parseFoamField, OpenFoamParsedField } from "./openfoamFields";
import { MeshioCadReadOptions, MeshioInputFile, MeshioMetadata, readMeshioMetadata, readMeshioModel, readMeshioTimeValues } from "./meshio";

export type ProgressCallback = (
  phase: "read",
  bytesRead: number,
  totalBytes: number
) => void;

/** Reads a whole file into a Buffer, reporting progress per chunk. */
export async function readFileWithProgress(
  fsPath: string,
  onProgress?: ProgressCallback,
  signal?: AbortSignal
): Promise<Buffer> {
  if (signal?.aborted) throw new Error("cancelled");
  const stat = await fs.promises.stat(fsPath);
  const totalBytes = stat.size;
  const chunks: Buffer[] = [];
  let bytesRead = 0;

  return new Promise<Buffer>((resolve, reject) => {
    // An abort that landed while stat() was pending: nothing is open yet, so
    // there is no stream to tear down, and this promise has to settle here.
    // Destroying an unobserved stream instead raised an uncaught error and
    // left the caller waiting forever.
    if (signal?.aborted) {
      reject(new Error("cancelled"));
      return;
    }
    const stream = fs.createReadStream(fsPath);
    const onAbort = (): void => {
      stream.destroy(new Error("cancelled"));
    };
    signal?.addEventListener("abort", onAbort, { once: true });
    stream.on("data", (chunk) => {
      if (signal?.aborted) {
        stream.destroy(new Error("cancelled"));
        return;
      }
      const buf = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
      chunks.push(buf);
      bytesRead += buf.length;
      onProgress?.("read", bytesRead, totalBytes);
    });
    stream.on("end", () => {
      signal?.removeEventListener("abort", onAbort);
      if (signal?.aborted) {
        reject(new Error("cancelled"));
        return;
      }
      // `end` fires before `autoClose` releases the descriptor; wait for
      // `close` so a following delete or rename of the file cannot race the
      // open handle (ENOTEMPTY on Windows).
      const done = (): void => resolve(Buffer.concat(chunks));
      if (stream.closed) done();
      else stream.once("close", done);
    });
    stream.on("error", (err) => {
      signal?.removeEventListener("abort", onAbort);
      reject(err);
    });
  });
}

/**
 * The external data files an XDMF's `<DataItem>`s reference.
 *
 * XDMF keeps its heavy arrays outside the XML whenever `Format` is `HDF`
 * (`beam.h5:/data0`) or `Binary` (`beam0.bin`) — the HDF variant being what
 * ParaView writes by default, and what meshio++ has written since 8.0.0.  The
 * reader opens those by the name in the XML, so they must be placed in the
 * virtual filesystem alongside it or the read fails on a missing file.
 *
 * Returns de-duplicated relative paths.  A reference into a subdirectory
 * (`data/beam.h5`, which ParaView writes) used to be SKIPPED here because the
 * virtual filesystem this feeds was flat — so such an XDMF silently lost its
 * heavy data and failed to open.  Staging is directory-capable now, so the
 * reference is kept and only `isSafeEntryName` guards it, which is what stops a
 * crafted `../../etc/passwd` being read off the user's disk.
 */
export function xdmfDataFiles(xml: string): string[] {
  const out = new Set<string>();
  for (const m of xml.matchAll(/<DataItem\b([^>]*)>([\s\S]*?)<\/DataItem>/gi)) {
    const format = /\bFormat\s*=\s*"([^"]*)"/i.exec(m[1])?.[1]?.toLowerCase();
    if (format !== "hdf" && format !== "binary") continue;
    // "file.h5:/group/data" for HDF, a bare "file.bin" for Binary.
    const body = m[2].trim();
    if (!body) continue;
    const ref = format === "hdf" ? body.slice(0, body.lastIndexOf(":")) : body;
    const name = ref.trim();
    if (!name || !isSafeEntryName(name)) continue;
    out.add(name);
  }
  return [...out];
}

/**
 * The piece files a parallel VTK XML index (`.pvtu`/`.pvtp`, and since 21.0.0
 * `.pvti`/`.pvtr`/`.pvts`) references — an ARBITRARY number of
 * `<Piece Source="…"/>` entries, unlike every other multi-file meshio format
 * this extension stages (a FIXED pair, `meshioSiblingNames`). Reading an index
 * itself works fine through meshio++ (measured against the live 15.4.0 build —
 * see meshioFormats.ts's docblock), so this function, not the wasm, is what
 * closes roadmap item 3's remaining gap: without it the pieces never reach
 * MEMFS and the read fails naming a missing file.
 *
 * Same shape as `xdmfDataFiles` just below: a regex over the light XML
 * (an index carries no heavy data of its own, only references),
 * de-duplicated, `isSafeEntryName`-guarded.
 */
export function pvtuPieceFiles(xml: string): string[] {
  const out = new Set<string>();
  for (const m of xml.matchAll(/<Piece\b([^>]*)\/?>/gi)) {
    const source = /\bSource\s*=\s*"([^"]*)"/i.exec(m[1])?.[1]?.trim();
    if (!source || !isSafeEntryName(source)) continue;
    out.add(source);
  }
  return [...out];
}

/**
 * The time values of a transient XDMF, read from the light XML alone.
 *
 * meshio++ CAN select a step of an XDMF (`readMeshSelective`'s `timeStep`
 * works, contrary to its own `.d.ts`, which still says "currently exodus"),
 * but its `readMetadata(...).timeValues` comes back EMPTY for a temporal
 * collection and reports `fellBackToFullRead` — so upstream cannot say how
 * many steps there are without reading the whole file, which is exactly what
 * `IN_FILE_TIMELINE_EXTENSIONS` exists to avoid.
 *
 * It does not have to: XDMF splits light from heavy, so the `.xdmf` is a few
 * kilobytes of XML naming one `<Time Value="…"/>` per step while the arrays sit
 * in the sibling `.h5`.  Reading it here is the same regex-on-the-XML this file
 * already does for `xdmfDataFiles`, and it makes the step count knowable before
 * a step is read — the list's stated gate, met on our terms rather than
 * upstream's.
 *
 * Returns `[]` for a single-grid XDMF (no `<Time>` at all), which is the honest
 * answer: that file is one static frame.
 */
export function xdmfTimeValues(xml: string): number[] {
  const out: number[] = [];
  for (const m of xml.matchAll(/<Time\b[^>]*\bValue\s*=\s*"([^"]*)"/gi)) {
    const v = Number(m[1].trim());
    // A non-numeric or absent Value is not a step we could ever request.
    if (Number.isFinite(v)) out.push(v);
  }
  return out;
}

/**
 * Sniffs the legacy-VTK format line (3rd non-empty line) for "BINARY".
 * Exported for `meshSummary.ts`, which picks its scanner the same way.
 */
export async function isBinaryLegacyVtk(fsPath: string): Promise<boolean> {
  const fd = await fs.promises.open(fsPath, "r");
  try {
    const head = Buffer.alloc(256);
    const { bytesRead } = await fd.read(head, 0, 256, 0);
    const lines = head
      .subarray(0, bytesRead)
      .toString("latin1")
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter((l) => l);
    return lines[2]?.toUpperCase() === "BINARY";
  } finally {
    await fd.close();
  }
}

export interface ParseMeshOptions {
  /**
   * Force a meshio++ format key (e.g. "ansys", "freefem", "ansysinp") instead
   * of inferring it from the extension.  Ignored by the native parsers.
   */
  meshioFormat?: string;
  /**
   * Selects a step of a multi-step mesh (Exodus via meshio++ >= 8.6.0, GiD
   * postprocess, XDMF, OpenFOAM time directories, .pvd/.vtkhdf natively).
   * 0 is the first step, negative counts back from the last. Ignored by
   * every parser without a time concept. Also the .pvd `part=` selector —
   * see parsePvd (pvdIndex.ts) — since a .pvd has no separate piece option
   * of its own.
   */
  timeStep?: number;
  /**
   * meshio++ >= 14.0.0 (roadmap item 3): keep one partition/composite block
   * of a partitioned file (`.pvtu`/`.pvtp`, since 21.0.0 also `.pvti`/`.pvtr`/
   * `.pvts`, a Steps-carrying .vtkhdf's own composite blocks). Reaches the
   * meshio dispatch only — ignored by every native parser, including .pvd,
   * which uses `timeStep` for its own `part=` selection instead (a .pvd has
   * no upstream `piece` concept).
   */
  piece?: number | null;
  /**
   * meshio++ >= 14.0.0: drop ghost cells from a partitioned index (`.pvtu`/
   * `.pvtp`, since 21.0.0 also `.pvti`/`.pvtr`/`.pvts`). Reaches the meshio
   * dispatch only, same as `piece`.
   */
  dropGhosts?: boolean;
  /**
   * STEP/IGES read controls (meshio++ >= 18.3.0, full artifact): triangulation
   * `deflection`/`angularDeflection` and shape healing. Reaches the meshio dispatch only.
   */
  cadRead?: MeshioCadReadOptions;
  /**
   * Selective field read (roadmap item 7): only these `point_data`/`cell_data`
   * arrays are read, by upstream's names. Reaches the meshio dispatch only.
   */
  fields?: string[];
  /**
   * roadmap item 3, Step 5: selects one region of a multi-region OpenFOAM
   * case (`constant/<region>/polyMesh`), instead of merging every region.
   * Ignored by every other format, and refused (naming the available
   * regions) for an ordinary single-region `.foam` case, since there is
   * nothing to select.
   */
  foamRegion?: string;
  /**
   * roadmap item 2 (reads in a worker): cancels the read. Checked between the
   * host-side stages (file reads, companion collection, `.foam` case
   * collection, sibling reads, gunzip) and handed to the
   * meshio++ read runner, which terminates its worker thread when one is
   * installed (`configureMeshioReadRunner`). A cancelled read rejects with
   * "cancelled". The native streaming parsers (`.mdpa`, legacy `.vtk`) also
   * honour it mid-parse; the buffered native parsers honour it between stages.
   */
  signal?: AbortSignal;
}

/** Rejects with the house "cancelled" error when `signal` has fired. */
function throwIfCancelled(signal: AbortSignal | undefined): void {
  if (signal?.aborted) throw new Error("cancelled");
}

/**
 * Reads one OpenFOAM time directory's field files (plain or `.gz`),
 * de-duplicated by base name so `U` + `U.gz` do not parse twice. A bad file
 * is a diagnostic, never a throw — the geometry still opens.
 *
 * `region` (roadmap item 3, Step 5): a multi-region case's fields live at
 * `<time>/<region>/<field>`; omitted reads the single-region
 * `<time>/<field>` layout unchanged.
 */
export function readOpenFoamTimeFields(
  caseDir: string,
  timeName: string,
  diagnostics: MdpaDiagnostic[],
  region?: string,
  signal?: AbortSignal
): OpenFoamParsedField[] {
  if (signal?.aborted) throw new Error("cancelled");
  const out: OpenFoamParsedField[] = [];
  const names = listOpenFoamTimeFieldNames(caseDir, timeName, region);
  const seen = new Set<string>();
  const bases: string[] = [];
  for (const n of names) {
    const base = n.endsWith(".gz") ? n.slice(0, -3) : n;
    if (seen.has(base)) continue;
    seen.add(base);
    bases.push(base);
  }
  bases.sort();
  for (const base of bases) {
    if (signal?.aborted) throw new Error("cancelled");
    // polyMesh is geometry, not a field; uniform/ is a subdirectory listing.
    if (base === "polyMesh" || base === "uniform") continue;
    const data = readFoamFile(path.join(caseDir, timeName, region ?? ""), base);
    if (!data) continue;
    // A non-dictionary file (e.g. a stray log) has no FoamFile header and no
    // internalField; parseFoamField degrades it to a diagnostic, but a cheap
    // pre-check keeps the diagnostics focused on real fields.
    const text = data.toString("utf8");
    if (!/FoamFile/.test(text) && !/internalField/.test(text) && !/boundaryField/.test(text)) continue;
    const field = parseFoamField(text, base, diagnostics);
    if (field) {
      if (field.object !== base) {
        diagnostics.push({
          line: 0,
          message: `OpenFOAM field "${base}": FoamFile.object is "${field.object}"; using the object name.`,
        });
      }
      out.push(field);
    }
  }
  return out;
}

/**
 * Parses any supported mesh file into an MdpaModel: the native parsers for
 * .vtk / VTK XML / .vtm / .stl / .obj / .ply, and meshio++ for the extended
 * formats (.msh, .inp, .unv, …).  Throws a descriptive Error for unsupported
 * extensions or malformed files.
 */

/** The meshio++ reader key for each VTK XML extension (the codec-fallback retry). */
const VTK_XML_FORMAT_KEY: Record<string, string> = {
  ".vtu": "vtu",
  ".vtp": "vtp",
  ".vti": "vti",
  ".vts": "vts",
  ".vtr": "vtr",
};

/** Formats whose bytes live in sibling files, which a decompressed single file cannot bring along. */
const COMPRESSED_NEEDS_SIBLINGS = [".vtm", ".pvd", ".pvtu", ".pvtp", ".pvti", ".pvtr", ".pvts", ".foam", ".foamcloud", ".xdmf", ".xmf", ".elmer", ".mfem-rank", ".node", ".ele", ".case", ".geo", ".poly", ".post.msh", ".post.res"];

/**
 * A compressed mesh file (`case.vtu.gz`, `part.stl.zip`, …): decompressed to a temporary file named as the inner
 * file, parsed through the ordinary dispatcher and removed. `.gz` and a single-member `.zip` are read here with
 * node:zlib and the extension's own zip reader. `.bz2`, `.zst` and `.xz` need the meshio++ full artifact's codecs
 * (and `.xz` is built into neither artifact), so they are refused by name with the way out rather than guessed at.
 * Multi-file formats (a `.vtm`, an OpenFOAM `.foam`, an XDMF with its `.h5`) are refused: their companions would
 * have to be compressed with them.
 */
async function parseCompressedMeshFile(fsPath: string, codec: string, onProgress: ProgressCallback | undefined, opts: ParseMeshOptions | undefined): Promise<MdpaModel> {
  const signal = opts?.signal;
  throwIfCancelled(signal);
  if (codec === "bz2" || codec === "zst" || codec === "xz") {
    throw new Error(`"${path.basename(fsPath)}" is a .${codec} file: only .gz and single-file .zip are decompressed here. Decompress it first (e.g. \`${codec === "bz2" ? "bunzip2" : codec === "zst" ? "unzstd" : "unxz"} -k\`) and open the result.`);
  }
  const raw = await fs.promises.readFile(fsPath);
  throwIfCancelled(signal);
  let innerName: string;
  let data: Buffer;
  if (codec === "gz") {
    innerName = path.basename(fsPath).replace(/\.gz$/i, "");
    data = zlib.gunzipSync(raw);
  } else {
    const entries = readZip(raw).filter((e) => !e.name.endsWith("/"));
    if (entries.length !== 1) throw new Error(`"${path.basename(fsPath)}" holds ${entries.length} files; only a zip with exactly one mesh file is opened. Extract it and open the mesh.`);
    innerName = path.basename(entries[0].name);
    data = Buffer.from(entries[0].data);
  }
  if (/\.(gz|zip|bz2|zst|xz)$/i.test(innerName)) throw new Error(`"${innerName}" inside "${path.basename(fsPath)}" is compressed again; decompress it fully first.`);
  const innerExt = meshExtname(innerName);
  if (COMPRESSED_NEEDS_SIBLINGS.includes(innerExt)) {
    throw new Error(`${innerExt} files read companion files that would have to be decompressed beside them; decompress the whole set first.`);
  }
  if (!SUPPORTED_MESH_EXTENSIONS.includes(innerExt)) {
    throw new Error(`Unsupported mesh file extension "${innerExt}" inside "${path.basename(fsPath)}" (supported: ${SUPPORTED_MESH_EXTENSIONS.join(", ")}).`);
  }
  const dir = await fs.promises.mkdtemp(path.join(os.tmpdir(), "mdpa-compressed-"));
  try {
    const inner = path.join(dir, innerName);
    await fs.promises.writeFile(inner, data);
    data = Buffer.alloc(0);
    const model = await parseMeshFile(inner, onProgress, opts);
    model.diagnostics.push({ line: 0, message: `Read "${innerName}" from the compressed file "${path.basename(fsPath)}"; saving writes an ordinary, uncompressed file.` });
    return model;
  } finally {
    await fs.promises.rm(dir, { recursive: true, force: true });
  }
}

export async function parseMeshFile(
  fsPath: string,
  onProgress?: ProgressCallback,
  opts?: ParseMeshOptions
): Promise<MdpaModel> {
  // libMesh's own `.xda.bz2` / `.xdr.bz2` are meshio++ formats, not a wrapper around one.
  const compressed = /\.(xda|xdr)\.bz2$/i.test(fsPath) ? null : /\.(gz|zip|bz2|zst|xz)$/i.exec(fsPath);
  if (compressed) return parseCompressedMeshFile(fsPath, compressed[1].toLowerCase(), onProgress, opts);
  const ext = meshExtname(fsPath);
  const signal = opts?.signal;
  throwIfCancelled(signal);
  if (ext === ".post.bin") {
    // Native GiD binary post reader (roadmap item 48a): meshio++'s gid reader
    // returns the mesh but no result data for .post.bin (verified against a
    // solver-written fixture), so results are read here directly. Anything
    // this reader does not understand falls through to meshio++ as before.
    try {
      const raw = await fs.promises.readFile(fsPath);
      throwIfCancelled(signal);
      const parsed = parseGidPostBinary(zlib.gunzipSync(raw));
      const model = finalizeModel({
        nodeCount: parsed.nodeIds.length,
        coords: parsed.coords,
        nodeIds: parsed.nodeIds,
        blocks: parsed.blocks,
        fields: parsed.fields,
        diagnostics: [
          {
            line: 0,
            message: "Read by the native GiD binary (.post.bin) reader, which surfaces the result fields meshio++ drops for this format (roadmap item 48).",
          },
        ],
      });
      if (parsed.integrationFields.length > 0) model.integrationFields = parsed.integrationFields;
      return model;
    } catch {
      // Fall through to the meshio++ gid reader below.
    }
  }
  if (ext === ".sol" || ext === ".solb") {
    // A solution file has values and no geometry: open its sibling mesh, which
    // attaches the fields itself, or say what is missing (never an empty view).
    const dir = path.dirname(fsPath);
    for (const candidate of meditMeshForSolNames(path.basename(fsPath))) {
      if (fs.existsSync(path.join(dir, candidate))) return parseMeshFile(path.join(dir, candidate), onProgress, opts);
    }
    throw new Error(`"${path.basename(fsPath)}" is a Medit solution file: it holds values but no geometry. Put its mesh beside it (${meditMeshForSolNames(path.basename(fsPath)).join(" or ")}) and open that.`);
  }
  if (ext === ".elmer" || opts?.meshioFormat === "elmer" || ext === ".mfem-rank") {
    const elmer = ext === ".elmer" || opts?.meshioFormat === "elmer";
    const files = await collectCaeFiles(fsPath, elmer);
    throwIfCancelled(signal);
    const model = await readMeshioModel(elmer ? "case" : path.basename(fsPath), files, elmer ? ".elmer" : ".mfem-rank", elmer ? "elmer" : "mfem", undefined, undefined, { piece: opts?.piece, signal });
    if (!elmer) model.diagnostics.push({ line: 0, message: `MFEM: merged ${files.length} sibling rank files; partition labels are retained.` });
    return model;
  }


  if ((VTK_XML_EXTENSIONS as readonly string[]).includes(ext)) {
    throwIfCancelled(signal);
    const buf = await readFileWithProgress(fsPath, onProgress, signal);
    throwIfCancelled(signal);
    // A zstd/lz4 VTK XML file (meshio++ >= 17.0.0: the full artifact's writer
    // offers `codec: "zstd"|"lz4"`) is beyond node:zlib — our parser can
    // never inflate those blocks (it degrades to an empty mesh with an
    // inflate-failure diagnostic), so the file's own compressor tag routes it
    // straight to meshio++ instead of through a guaranteed-failing native
    // pass. The FULL artifact inflates it; the lean one refuses by flag name
    // and readMeshioModel's codec fallback gets through that on the way.
    // Every other file — zlib-tagged included — parses natively first, as
    // always.
    const head = buf.subarray(0, 1024).toString("latin1");
    const codecTag = /vtk(ZSTD|LZ4)DataCompressor/.exec(head);
    if (codecTag) {
      const name = path.basename(fsPath);
      return readMeshioModel(
        name,
        [{ name, data: buf }],
        ext,
        VTK_XML_FORMAT_KEY[ext],
        undefined,
        undefined,
        { signal }
      );
    }
    return parseVtkXml(buf);
  }

  switch (ext) {
    case ".vtk":
      throwIfCancelled(signal);
      if (await isBinaryLegacyVtk(fsPath)) {
        throwIfCancelled(signal);
        const buf = await readFileWithProgress(fsPath, onProgress, signal);
        throwIfCancelled(signal);
        return parseVtkLegacyBinary(buf);
      }
      return parseVtkFile(fsPath, onProgress, signal);
    case ".mdpa":
      // Series steps (`<prefix>_<rank>_<step>.mdpa`) and the MCP series tools
      // reach MDPA through the same dispatcher as every other format.
      return parseMdpaFile(fsPath, onProgress, signal);
    case ".vtm":
      throwIfCancelled(signal);
      return parseVtm(fsPath, (childPath) => parseMeshFile(childPath, undefined, { signal }));
    case ".pvd":
      throwIfCancelled(signal);
      return parsePvd(fsPath, (childPath) => parseMeshFile(childPath, undefined, { signal }), opts?.timeStep);
    case ".stl":
      throwIfCancelled(signal);
      return parseStl(await readFileWithProgress(fsPath, onProgress, signal));
    case ".obj":
      throwIfCancelled(signal);
      return parseObj(await readFileWithProgress(fsPath, onProgress, signal));
    case ".ply":
      throwIfCancelled(signal);
      return parsePly(await readFileWithProgress(fsPath, onProgress, signal));
    default: {
      // Everything above is ours and stays authoritative; meshio++ only
      // handles extensions we have no parser for.
      if (ext === ".foamcloud") {
        throwIfCancelled(signal);
        return readOpenFoamCloudFile(fsPath, opts?.timeStep);
      }
      if (ext === ".foam") {
        // The marker is never read and never staged: measured, the reader
        // matches a `.foam` suffix BY NAME, so the case's own polyMesh under a
        // staging root is all it needs. `timeStep` selects a numeric time
        // directory's fields (re-parsed per frame; no geometry cache), with a
        // per-step polyMesh overlay for moving meshes. Time directories are
        // case-root-wide (shared by every region), so they are resolved once.
        const name = path.basename(fsPath);
        const caseDir = openFoamCaseDir(fsPath);
        const times = await listOpenFoamTimes(caseDir);
        let timeName: string | undefined;
        if (opts?.timeStep !== undefined && times.length > 0) {
          const n = times.length;
          const idx = opts.timeStep < 0 ? n + opts.timeStep : opts.timeStep;
          if (!Number.isInteger(idx) || idx < 0 || idx >= n) {
            throw new Error(
              `Time step ${opts.timeStep} out of range for "${name}" (${n} time ${n === 1 ? "directory" : "directories"}).`
            );
          }
          timeName = times[idx].name;
        } else if (times.length > 0) {
          timeName = times[0].name;
        }

        // Reads ONE region (or the single/default one when `region` is
        // undefined) into a standalone model, its own diagnostics array so a
        // multi-region merge can prefix each region's own findings by name
        // (mergeManyModels already does this for every SOURCE model).
        const readOneRegion = async (region?: string): Promise<MdpaModel> => {
          throwIfCancelled(signal);
          const diagnostics: MdpaDiagnostic[] = [];
          const { files, patches } = await collectOpenFoamCase(caseDir, diagnostics, {
            timeName,
            region,
            signal,
          });
          let parsed: OpenFoamParsedField[] = [];
          if (timeName !== undefined) {
            parsed = readOpenFoamTimeFields(caseDir, timeName, diagnostics, region, signal);
          }
          throwIfCancelled(signal);
          const model = await readMeshioModel(
            // A region read points meshio++'s explicit-format reader at the
            // staged `polyMesh` DIRECTORY itself (see collectOpenFoamCase's
            // own doc comment) rather than a `.foam`-suffixed name.
            region ? "polyMesh" : name,
            files,
            ext,
            opts?.meshioFormat,
            undefined,
            // Data, not a closure: the augment must be rebuildable inside a
            // read worker (augmentFor in meshio.ts).
            { kind: "openfoam", parsed },
            { signal }
          );
          model.diagnostics.push(...diagnostics);
          const patched = applyOpenFoamPatches(model, patches, model.diagnostics);
          applyFoamDimensions(patched, parsed);
          const boundary = foamBoundaryFields(patched, parsed, patched.diagnostics);
          if (boundary.length > 0) patched.fields.push(...boundary);
          return patched;
        };

        const hasDefaultPolyMesh = fs.existsSync(path.join(caseDir, "constant", "polyMesh"));

        if (opts?.foamRegion !== undefined) {
          if (hasDefaultPolyMesh) {
            throw new Error(`"${name}" is not a multi-region case; foamRegion does not apply.`);
          }
          const available = listOpenFoamRegions(caseDir);
          if (!available.includes(opts.foamRegion)) {
            throw new Error(
              `OpenFOAM region "${opts.foamRegion}" not found` +
                (available.length > 0 ? `. Available: ${available.join(", ")}.` : " (this case defines no regions at all).")
            );
          }
          return readOneRegion(opts.foamRegion);
        }

        if (!hasDefaultPolyMesh) {
          const processorIds = listOpenFoamProcessors(caseDir);
          if (processorIds.length > 0) {
            // Decomposed case (roadmap item 3, Step 5): upstream's own
            // reconstruct_decomposed does the actual merge — see
            // collectDecomposedOpenFoamCase's doc comment for what is
            // measured versus assumed about patch-name recovery.
            throwIfCancelled(signal);
            const diagnostics: MdpaDiagnostic[] = [];
            const { files, patches } = await collectDecomposedOpenFoamCase(caseDir, diagnostics, { signal });
            let parsed: OpenFoamParsedField[] = [];
            if (timeName !== undefined) {
              parsed = readOpenFoamTimeFields(caseDir, timeName, diagnostics, undefined, signal);
            }
            throwIfCancelled(signal);
            const model = await readMeshioModel(
              name,
              files,
              ext,
              opts?.meshioFormat,
              undefined,
              { kind: "openfoam", parsed },
              { signal }
            );
            model.diagnostics.push(...diagnostics);
            const patched = applyOpenFoamPatches(model, patches, model.diagnostics);
            applyFoamDimensions(patched, parsed);
            const boundary = foamBoundaryFields(patched, parsed, patched.diagnostics);
            if (boundary.length > 0) patched.fields.push(...boundary);
            return patched;
          }

          const regions = listOpenFoamRegions(caseDir);
          if (regions.length > 0) {
            // Multi-region case, no region requested: read and merge EVERY
            // region, each as its own top-level wrapper SubModelPart (whose
            // own patches become its children — mergeManyModels's existing
            // wrapper-naming rule), rather than picking a default.
            const sources: MergeSource[] = [];
            for (const region of regions) {
              throwIfCancelled(signal);
              sources.push({ model: await readOneRegion(region), name: region });
            }
            const empty = finalizeModel({
              nodeCount: 0,
              coords: new Float32Array(0),
              blocks: [],
              fields: [],
              diagnostics: [],
              subModelParts: [],
            });
            return mergeManyModels(empty, sources, {}).model;
          }
        }

        return readOneRegion(undefined);
      }
      if (isMeshioReadExtension(ext)) {
        const originalName = path.basename(fsPath);
        const compressedBzip = /\.(?:xda|xdr)\.bz2$/i.test(originalName);
        const name = compressedBzip ? originalName.slice(0, -4) : originalName;
        const storedBytes = await readFileWithProgress(fsPath, onProgress, signal);
        throwIfCancelled(signal);
        let main: Buffer;
        try {
          main = compressedBzip ? Buffer.from(decodeBzip(storedBytes)) : storedBytes;
        } catch (error) {
          throw new Error(`Could not decompress libMesh file "${originalName}": ${error instanceof Error ? error.message : String(error)}`);
        }
        const files: MeshioInputFile[] = [{ name, data: main }];
        // tetgen always reads the .node/.ele pair, whichever half was opened;
        // an XDMF names its heavy-data companions inside the XML itself.
        for (const sibling of meshCompanionNames(name, ext, main.toString("utf8"))) {
          throwIfCancelled(signal);
          try {
            files.push({
              name: sibling,
              data: await fs.promises.readFile(path.join(path.dirname(fsPath), sibling)),
            });
          } catch {
            // Missing sibling: let meshio++ report it with a real message.
          }
        }
        throwIfCancelled(signal);
        const model = await readMeshioModel(
          name,
          files,
          ext,
          opts?.meshioFormat,
          opts?.timeStep,
          undefined,
          {
            piece: opts?.piece,
            // Parallel VTK XML indexes (`.pvtu`/`.pvtp`, since 21.0.0 also
            // `.pvti`/`.pvtr`/`.pvts`) are written by a partitioned solver
            // run, so its pieces routinely carry duplicate boundary cells at
            // the partition seams (upstream's own "ghost" concept); dropping
            // them is the sane default for a preview/export and matches the
            // plan's stated default, while an explicit `dropGhosts: false`
            // still overrides it.
            dropGhosts:
              opts?.dropGhosts ?? (ext === ".pvtu" || ext === ".pvtp" || ext === ".pvti" || ext === ".pvtr" || ext === ".pvts" ? true : undefined),
            arrays: opts?.fields,
            cadRead: opts?.cadRead,
            signal,
          }
        );
        if (opts?.fields) {
          // A misspelt name would otherwise read as "that field is empty".
          const have = new Set(model.fields.map((f) => f.variable));
          const missing = opts.fields.filter((n) => !have.has(sanitizeVariable(n)));
          model.diagnostics.push({
            line: 0,
            message:
              `Selective read: ${opts.fields.length} array(s) requested` +
              (missing.length > 0 ? `; not found in the file: ${missing.join(", ")}.` : ".") +
              " Readers without selective-read support return every array.",
          });
        }
        // FLAC3D group handling (roadmap item 3) — see flac3dGroups.ts. Order
        // matters: reclassify faces into Conditions FIRST (it reads block
        // vtkCellType, which naming never touches), then clean the region
        // names meshio++'s own zone:/face: convention leaves on the parts,
        // then drop the reader's own bookkeeping field.
        if (ext === ".f3grid") {
          return dropFlac3dInternalFields(
            cleanFlac3dPartNames(reclassifyFlac3dFaces(model))
          );
        }
        if ((ext === ".mesh" || ext === ".meshb") && opts?.meshioFormat !== "mfem") {
          await attachMeditSolFields(fsPath, model);
        }
        if (ext === ".post.msh" || ext === ".post.res") {
          const resFile = files.find((f) => f.name.toLowerCase().endsWith(".post.res"));
          if (resFile) {
            const head = Buffer.from(resFile.data.subarray(0, 64)).toString("utf8");
            if (head.includes("GiD Post Results File")) {
              const gpFields = parseGidPostResGaussPoints(
                Buffer.from(resFile.data).toString("utf8"),
                model,
                opts?.timeStep
              );
              if (gpFields.length > 0) {
                model.integrationFields = gpFields;
              }
            }
          }
        }
        return model;
      }
      throw new Error(
        `Unsupported mesh file extension "${ext}" (supported: ${SUPPORTED_MESH_EXTENSIONS.join(", ")}).`
      );
    }
  }
}

/**
 * The time-series values a multi-step mesh carries — used to size and label
 * the in-file timeline (see `IN_FILE_TIMELINE_EXTENSIONS` in meshFormats.ts).
 * `[]` for a single-step file, so callers can treat that the same as no timeline.
 *
 * Exodus/GiD/XDMF answer via meshio++; OpenFOAM answers from its numeric time
 * directories (the values are the directory numbers, the index is the sorted
 * position — see the `.foam` branch of `parseMeshFile`).
 */
/**
 * Distinct time values of a Gmsh ASCII file's `$NodeData`/`$ElementData`/
 * `$ElementNodeData` sections, in order of first appearance — the count upstream
 * metadata cannot give for untagged files. One text scan, no wasm. A binary
 * file (`$MeshFormat` file-type 1), a non-Gmsh `.msh`, or a file without data
 * sections reports `[]`.
 */
export function gmshTimeValues(text: string): number[] {
  const head = /\$MeshFormat\s+(\S+)\s+(\d+)/.exec(text.slice(0, 200));
  if (!head || head[2] !== "0") return [];
  const times: number[] = [];
  const re = /\$(?:NodeData|ElementData|ElementNodeData)[ \t]*\r?\n/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(text)) !== null) {
    const lines = text.slice(re.lastIndex, re.lastIndex + 400).split(/\r?\n/);
    // <nString> strings…, <nReal> reals (the first is the time), <nInt> ints…
    let i = 0;
    const nStr = parseInt(lines[i++], 10);
    if (!Number.isFinite(nStr) || nStr < 0) continue;
    i += nStr;
    const nReal = parseInt(lines[i++], 10);
    if (!Number.isFinite(nReal) || nReal < 1) continue;
    const t = parseFloat(lines[i]);
    if (Number.isFinite(t) && !times.includes(t)) times.push(t);
  }
  return times;
}

export async function readMeshTimeSteps(fsPath: string, signal?: AbortSignal): Promise<number[]> {
  if (signal?.aborted) throw new Error("cancelled");
  const ext = meshExtname(fsPath);
  if (ext === ".msh") {
    // Probe-only format (see IN_FILE_PROBE_EXTENSIONS): the answer comes from
    // our own scan, never from upstream's empty metadata, and a `.msh` that is
    // really ANSYS/FreeFem simply has no `$MeshFormat` and reports nothing.
    const buf = await fs.promises.readFile(fsPath);
    if (signal?.aborted) throw new Error("cancelled");
    return gmshTimeValues(buf.toString("latin1"));
  }
  if (ext === ".foamcloud") {
    if (signal?.aborted) throw new Error("cancelled");
    return (await openFoamCloudTimes(fsPath)).map((t) => t.value);
  }
  if (ext === ".foam") {
    if (signal?.aborted) throw new Error("cancelled");
    return (await listOpenFoamTimes(openFoamCaseDir(fsPath))).map((t) => t.value);
  }
  // .pvd answers from its own light XML, the same as XDMF, and is a NATIVE
  // extension (never meshio-routed) — so this must run before the meshio
  // gate below, which would otherwise silently answer "no timeline" for it.
  if (ext === ".pvd") {
    const buf = await fs.promises.readFile(fsPath);
    if (signal?.aborted) throw new Error("cancelled");
    return pvdTimeValues(parsePvdIndex(buf));
  }
  if (!isMeshioReadExtension(ext)) return [];
  const name = path.basename(fsPath);
  const main = await fs.promises.readFile(fsPath);
  if (signal?.aborted) throw new Error("cancelled");
  // XDMF answers from its own light XML: no wasm instance, no staging, and
  // the `.h5` is never needed for this question (which is also why the
  // generic staging below never has to grow an `xdmfDataFiles` argument).
  // Upstream's readMetadata agrees header-only since the 15.x line; this is
  // simply cheaper.
  if (ext === ".xdmf" || ext === ".xmf") return xdmfTimeValues(main.toString("utf8"));
  const files: MeshioInputFile[] = [{ name, data: main }];
  for (const sibling of meshCompanionNames(name, ext)) {
    if (signal?.aborted) throw new Error("cancelled");
    try {
      files.push({
        name: sibling,
        data: await fs.promises.readFile(path.join(path.dirname(fsPath), sibling)),
      });
    } catch {
      // Missing sibling: let meshio++ report it with a real message on the
      // actual read; a timeline probe silently treats it as no timeline.
    }
  }
  return readMeshioTimeValues(name, files, ext, undefined, signal);
}

/**
 * In-file steps of a filename-series format that is ALSO probed for them
 * (`IN_FILE_PROBE_EXTENSIONS`). `[]` — never a throw — when the file has no
 * steps of its own or cannot be probed, so the caller falls through to the
 * filename grammar exactly as it did before the probe existed.
 */
export async function probeInFileSteps(fsPath: string, signal?: AbortSignal): Promise<number[]> {
  if (signal?.aborted) return [];
  if (!probesInFileSteps(fsPath)) return [];
  try {
    return await readMeshTimeSteps(fsPath, signal);
  } catch {
    if (signal?.aborted) return [];
    return [];
  }
}

/**
 * The header-only counterpart of `parseMeshFile` for meshio++ formats: the
 * file's shape (counts, block shapes, data-array names, regions, bbox)
 * without parsing it. Same staging as a read — tetgen pairs plus the XDMF
 * companions the XML names — since the metadata call opens the same files.
 * The caller applies HEADER_METADATA_EXTENSIONS (and the result's own
 * `fellBackToFullRead`) before treating this as cheap.
 */
export async function readMeshMetadata(
  fsPath: string,
  format?: string,
  signal?: AbortSignal
): Promise<{ ext: string; metadata: MeshioMetadata }> {
  if (signal?.aborted) throw new Error("cancelled");
  const ext = meshExtname(fsPath);
  if (!isMeshioReadExtension(ext)) {
    throw new Error(`Header metadata is only available for meshio++ formats, not "${ext}".`);
  }
  const name = path.basename(fsPath);
  if (ext === ".foam") {
    // Same staging as the read path: the marker is never staged, the case's
    // polyMesh is. Without this the metadata call would see a lone 0-byte file.
    if (signal?.aborted) throw new Error("cancelled");
    const { files } = await collectOpenFoamCase(openFoamCaseDir(fsPath), []);
    if (signal?.aborted) throw new Error("cancelled");
    return { ext, metadata: await readMeshioMetadata(name, files, ext, format, signal) };
  }
  const main = await fs.promises.readFile(fsPath);
  if (signal?.aborted) throw new Error("cancelled");
  const files: MeshioInputFile[] = [{ name, data: main }];
  for (const sibling of meshCompanionNames(name, ext, main.toString("utf8"))) {
    if (signal?.aborted) throw new Error("cancelled");
    try {
      files.push({
        name: sibling,
        data: await fs.promises.readFile(path.join(path.dirname(fsPath), sibling)),
      });
    } catch {
      // Missing sibling: let meshio++ report it with a real message.
    }
  }
  return { ext, metadata: await readMeshioMetadata(name, files, ext, format, signal) };
}

/**
 * The companion files a read of `fileName` stages beside it.
 *
 * The single answer to "which files does this mesh actually consist of?", and
 * the reason it is one function rather than three inlined copies: the size gate
 * and the MCP cache stamp both have to agree with what a READ opens, and they
 * silently did not — a 20 KB GiD `case.post.msh` beside a 6 GB `case.post.res`
 * measured as 20 KB, so it never tripped the summary threshold, and an `.xmf`
 * whose `.h5` was rewritten kept serving a stale cached model because the `.xmf`
 * itself had not changed. A family added to `meshioSiblingNames` now reaches
 * both for free.
 *
 * `mainText` is only needed for XDMF, whose companions are named inside the XML
 * and are therefore not derivable from the path; omit it and those are skipped.
 * Names are relative paths (`data/beam.h5`), never `fileName` itself.
 */
/**
 * Medit pairing (roadmap item 75): a `.mesh`/`.meshb` with a sibling
 * `<stem>.sol`/`.solb` gains that file's values as nodal fields. A vertex-count
 * mismatch or an unreadable file leaves the mesh alone and adds one named
 * diagnostic; fields that would collide with an existing name are skipped.
 */
async function attachMeditSolFields(meshPath: string, model: MdpaModel): Promise<void> {
  const dir = path.dirname(meshPath);
  for (const candidate of meditSolCompanionNames(path.basename(meshPath))) {
    const full = path.join(dir, candidate);
    let bytes: Buffer;
    try {
      bytes = await fs.promises.readFile(full);
    } catch {
      continue;
    }
    const parsed = candidate.toLowerCase().endsWith(".solb")
      ? parseMeditSolb(bytes, model.nodeIds, candidate)
      : parseMeditSol(bytes.toString("latin1"), model.nodeIds, candidate);
    model.diagnostics.push(...parsed.diagnostics);
    const have = new Set(model.fields.map((f) => `${f.kind}:${f.variable}`));
    for (const f of parsed.fields) {
      if (have.has(`${f.kind}:${f.variable}`)) {
        model.diagnostics.push({ line: 0, message: `${candidate}: field ${f.variable} already exists on the mesh and was not replaced.` });
        continue;
      }
      model.fields.push(f);
    }
    return;
  }
}

export function meshCompanionNames(
  fileName: string,
  ext: string,
  mainText?: string
): string[] {
  const names = [
    ...meshioSiblingNames(fileName, ext),
    ...(mainText !== undefined && (ext === ".xdmf" || ext === ".xmf")
      ? xdmfDataFiles(mainText)
      : []),
    // Every piece the .pvd index references, across every step — not just
    // the one currently selected — so the MCP model cache and the summary
    // gate see a piece rewritten under a step they are not currently
    // viewing (the same "all of it, not just today's view" rule XDMF's
    // own xdmfDataFiles already follows).
    ...(mainText !== undefined && ext === ".pvd"
      ? parsePvdIndex(Buffer.from(mainText)).map((e) => e.file)
      : []),
    // Parallel VTK XML indexes (roadmap item 3): every piece the index
    // references — without these the meshio read throws naming a missing
    // file, since the pieces never reach MEMFS. Since 21.0.0 this covers the
    // structured parallels (`.pvti`/`.pvtr`/`.pvts`) too.
    ...(mainText !== undefined && (ext === ".pvtu" || ext === ".pvtp" || ext === ".pvti" || ext === ".pvtr" || ext === ".pvts")
      ? pvtuPieceFiles(mainText)
      : []),
    // glTF's JSON spelling (meshio++ >= 17.0.0 reader): the heavy arrays live
    // in the external files its `buffers[].uri` names — exactly like XDMF's
    // `.h5`, and the writer names the bin after ITS OWN stem, so the JSON is
    // the authority. A self-contained `.gltf` (data URIs) lists none. The
    // binary `.glb` container is one file and skips this.
    ...(mainText !== undefined && ext === ".gltf" ? gltfBufferFiles(mainText) : []),
  ];
  return [...new Set(names)].filter((n) => n !== fileName);
}

/**
 * The external buffer files a `.gltf` references. `data:` URIs are
 * self-contained and any other scheme (https:) cannot be staged, so only
 * plain relative file names come back; a file that is not JSON at all (the
 * reader will refuse it with the real message) returns `[]`.
 */
export function gltfBufferFiles(text: string): string[] {
  let parsed: { buffers?: { uri?: string }[] };
  try {
    parsed = JSON.parse(text) as { buffers?: { uri?: string }[] };
  } catch {
    return [];
  }
  return (parsed.buffers ?? [])
    .map((b) => b.uri ?? "")
    .filter((uri) => uri.length > 0 && !uri.startsWith("data:") && !uri.includes("://"));
}

/** An XDMF/.pvd above this is inline-ascii (or an implausibly huge index); its own size already dominates. */
const XDMF_SCAN_CAP = 4 * 1024 * 1024;

export interface MeshSourceStat {
  /** Total bytes of every file the mesh is read from. */
  bytes: number;
  /** Changes whenever any of them does — a cache key that cannot go stale. */
  stamp: string;
}

/**
 * One stat pass over the files a mesh is actually read from.
 *
 * Cheap by construction: a single-file format costs exactly what it costs
 * today (`meshioSiblingNames` returns `[]`), a paired format costs one extra
 * `stat`, and only XDMF pays a read — bounded by `XDMF_SCAN_CAP`, above which
 * the file is inline-ascii and has no external data to find anyway.
 *
 * A missing companion is normal (the reader reports it with a real message), so
 * it is skipped; a missing MAIN file propagates, because both preview providers
 * rely on that to surface a deleted file.
 */
export async function statMeshSource(fsPath: string): Promise<MeshSourceStat> {
  const ext = meshExtname(fsPath);
  // A cloud's bytes are in its time directories; the marker itself says nothing.
  if (ext === ".foamcloud") return openFoamCloudStamp(fsPath);
  if (ext === ".elmer" || ext === ".mfem-rank" || (await fs.promises.stat(fsPath)).isDirectory()) {
    const { root, names } = await caeSourcePaths(fsPath, ext !== ".mfem-rank");
    let bytes = 0; const parts: string[] = [];
    for (const name of names) { const st = await fs.promises.stat(path.join(root, name)); bytes += st.size; parts.push(`${name}:${st.mtimeMs}:${st.size}`); }
    return { bytes, stamp: parts.join("|") };
  }

  if (ext === ".foam") {
    const dir = openFoamCaseDir(fsPath);
    return { bytes: await openFoamCaseSize(dir), stamp: await openFoamCaseStamp(dir) };
  }

  const name = path.basename(fsPath);
  const main = await fs.promises.stat(fsPath);
  let bytes = main.size;
  const parts = [`${name}:${main.mtimeMs}:${main.size}`];

  let mainText: string | undefined;
  if (
    (ext === ".xdmf" || ext === ".xmf" || ext === ".pvd" || ext === ".pvtu" || ext === ".pvtp" || ext === ".pvti" || ext === ".pvtr" || ext === ".pvts") &&
    main.size <= XDMF_SCAN_CAP
  ) {
    try {
      mainText = await fs.promises.readFile(fsPath, "utf8");
    } catch {
      /* unreadable: fall back to the file's own size */
    }
  }

  const dir = path.dirname(fsPath);
  const solNames = ext === ".mesh" || ext === ".meshb" ? meditSolCompanionNames(name) : [];
  for (const companion of [...meshCompanionNames(name, ext, mainText), ...solNames]) {
    try {
      const st = await fs.promises.stat(path.join(dir, companion));
      bytes += st.size;
      parts.push(`${companion}:${st.mtimeMs}:${st.size}`);
    } catch {
      // Missing companion: the read will report it; it contributes nothing here.
    }
  }
  return { bytes, stamp: parts.join("|") };
}

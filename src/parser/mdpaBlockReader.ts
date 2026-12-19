/**
 * Block-wise, bounded-memory MDPA reader (roadmap item 2).
 *
 * Why this exists: the normal parse builds one `MdpaModel` in which every
 * block and every field is resident, which is right for editing but is exactly
 * what `kratos.preview.summaryThresholdMb` exists to avoid doing by accident.
 * For a mesh past that threshold the preview still wants to show a decimated
 * surface without loading the document. This reader streams the file once,
 * block by block:
 *
 *  - it keeps only O(1) per-block counters, the unique field/part names, and a
 *    bounded geometry sample (`maxSampleCells` cells, `maxSampleNodes` node
 *    rows — defaults 50k / 200k);
 *  - when a top-level `Begin ... End` block closes, its summary visit is
 *    reported through `onBlock` and its per-block scratch state is dropped;
 *  - the sample is handed to `sampleGeometry`, which keeps only coordinates
 *    referenced by the sampled cells.
 *
 * A timeline/frame caller should run this for ONE frame at a time and
 * supersede its abort signal when the frame changes; the reader itself never
 * caches a previous frame or block. Reads are cancellable between chunks and
 * progress is reported as bytes consumed.
 *
 * The summary counts/fields/parts match `MdpaSummaryScanner` (the MDPA oracle
 * behind `summarizeMeshFile`), including the Properties trap door that keeps a
 * nested `Begin Table` from counting as a block.
 */
import * as fs from "node:fs";
import * as path from "node:path";

import type { EntityKind, FieldBlockKind, MdpaDiagnostic, MdpaModel } from "./types";
import type { MeshSummary } from "./meshSummary";
import { meshExtname } from "./meshFormats";
import { decodeTypeName } from "./geometryMap";
import {
  PARTIAL_PARSE_MAX_CELLS,
  PARTIAL_PARSE_MAX_NODES,
  sampleGeometry,
  type GeometryBlockSource,
} from "./partialGeometry";

type SubListKey = "nodeIds" | "elementIds" | "conditionIds" | "geometryIds" | "constraintIds";

const ENTITY_KINDS: Record<string, EntityKind> = {
  Elements: "Elements",
  Conditions: "Conditions",
  Geometries: "Geometries",
};

const SUBLIST_KEYS: Record<string, SubListKey> = {
  SubModelPartNodes: "nodeIds",
  SubModelPartElements: "elementIds",
  SubModelPartConditions: "conditionIds",
  SubModelPartGeometries: "geometryIds",
  SubModelPartConstraints: "constraintIds",
};

const FIELD_KINDS: Record<string, FieldBlockKind> = {
  NodalData: "Nodal",
  ElementalData: "Elemental",
  ConditionalData: "Conditional",
};

export interface MdpaBlockVisit {
  /** File-order index of the top-level block region. */
  index: number;
  /** Top-level block type token (`Nodes`, `Elements`, `NodalData`, …). */
  type: string;
  /** Entity or field kind when the block is one of those. */
  kind?: string;
  /** Block name / variable / nested part path when it has one. */
  name?: string;
  /** Non-empty data lines seen in this top-level region. */
  rows: number;
  /** Rows retained in the bounded geometry sample from this region. */
  sampledRows: number;
  /** Bytes consumed when the region closed (chunk-granular). */
  bytesRead: number;
}

export interface MdpaBlockSampleResult {
  /** Bounded geometry sample, or undefined if no drawable cells were retained. */
  model?: MdpaModel;
  /** Same data a header summary would report (counts/fields/regions). */
  summary: MeshSummary;
  totalNodes: number;
  totalCells: number;
  sampledNodes: number;
  sampledCells: number;
  /** True when one of the sample caps stopped retaining rows. */
  truncated: boolean;
  bytesRead: number;
  fileSize: number;
  diagnostics: MdpaDiagnostic[];
  visits: MdpaBlockVisit[];
}

export interface MdpaBlockReadOptions {
  signal?: AbortSignal;
  /** Called at the end of each top-level block region, before the next block is read. */
  onBlock?: (visit: MdpaBlockVisit) => void;
  /** Byte-granularity progress callback (throttled). */
  onProgress?: (bytesRead: number, totalBytes: number) => void;
  /** Read chunk size; also the cancellation latency bound. */
  chunkBytes?: number;
  /** Progress callback interval (default 2 MiB). */
  progressEveryBytes?: number;
  /** Maximum cells retained for the LOD preview sample (default 12_000). */
  maxSampleCells?: number;
  /** Maximum node rows retained for the LOD preview sample (default 60_000). */
  maxSampleNodes?: number;
}

interface PartState {
  path: string;
  counts: Partial<Record<SubListKey, number>>;
}

interface EntityAggregate {
  kind: EntityKind;
  name: string;
  vtkCellType?: number;
  stride: number;
  count: number;
  sampledCount: number;
  entityIds: number[];
  propertyIds: number[] | null;
  connectivity: number[];
}

interface StreamFrame {
  type: string;
  isProperties?: boolean;
  propNested?: boolean;
  nodes?: boolean;
  entity?: EntityAggregate;
  field?: { kind: FieldBlockKind; variable: string };
  list?: SubListKey;
  part?: boolean;
  count: number;
  /** Top-level visit attached only to frames opened at stack depth 0. */
  visit?: MdpaBlockVisit;
}

function trimAscii(view: Buffer, start: number, end: number): [number, number] {
  while (start < end && view[start] <= 0x20) start++;
  while (end > start && view[end - 1] <= 0x20) end--;
  return [start, end];
}

function stripCommentEnd(view: Buffer, start: number, end: number): number {
  for (let i = start; i + 1 < end; i++) {
    if (view[i] === 0x2f && view[i + 1] === 0x2f) return i;
  }
  return end;
}

function leadingTokenIs(view: Buffer, start: number, end: number, word: string): boolean {
  let i = start;
  while (i < end && view[i] > 0x20) i++;
  if (i - start !== word.length) return false;
  for (let k = 0; k < word.length; k++) {
    if (view[start + k] !== word.charCodeAt(k)) return false;
  }
  return true;
}

export async function streamMdpaPreview(
  fsPath: string,
  options: MdpaBlockReadOptions = {}
): Promise<MdpaBlockSampleResult> {
  const {
    signal,
    onBlock,
    onProgress,
    chunkBytes = 256 * 1024,
    progressEveryBytes = 2 * 1024 * 1024,
    maxSampleCells = PARTIAL_PARSE_MAX_CELLS,
    maxSampleNodes = PARTIAL_PARSE_MAX_NODES,
  } = options;
  if (signal?.aborted) throw new Error("cancelled");

  const handle = await fs.promises.open(fsPath, "r");
  let fileSize = 0;
  try {
    fileSize = (await handle.stat()).size;
    if (signal?.aborted) throw new Error("cancelled");

    const stack: StreamFrame[] = [];
    const partStack: string[] = [];
    const diagnostics: MdpaDiagnostic[] = [];
    const visits: MdpaBlockVisit[] = [];
    const parts: PartState[] = [];
    const propertyIds: number[] = [];
    const constraintBlocks: string[] = [];
    const fields: { kind: FieldBlockKind; variable: string }[] = [];
    const entityAggs: EntityAggregate[] = [];
    const entityByKey = new Map<string, EntityAggregate>();

    // Bounded geometry sample storage. Everything above this is counters/names.
    const sampleNodeIds: number[] = [];
    const sampleNodeCoords: number[] = [];
    let totalNodes = 0;
    let storedSampleCells = 0;
    let lineNo = 0;
    let bytesRead = 0;
    let lastProgressBytes = 0;

    const topVisit = (): MdpaBlockVisit | undefined => {
      if (stack.length === 0) return undefined;
      const f = stack[0];
      return f.visit;
    };

    const begin = (tokens: string[], visit: MdpaBlockVisit | undefined): void => {
      const blockType = tokens[1];
      const args = tokens.slice(2);
      if (!blockType) {
        stack.push({ type: "<unknown>", count: 0, visit });
        return;
      }
      const enclosing = stack[stack.length - 1];
      if (enclosing && (enclosing.isProperties || enclosing.propNested)) {
        stack.push({ type: blockType, propNested: true, count: 0, visit });
        return;
      }
      if (visit) visit.type = blockType;

      if (blockType === "Properties") {
        const id = parseInt(args[0], 10);
        if (!isNaN(id)) propertyIds.push(id);
        stack.push({ type: blockType, isProperties: true, count: 0, visit });
        return;
      }
      if (blockType === "Nodes") {
        stack.push({ type: blockType, nodes: true, count: 0, visit });
        return;
      }
      if (ENTITY_KINDS[blockType]) {
        const kind = ENTITY_KINDS[blockType];
        const name = args[0] ?? blockType;
        const key = `${kind}::${name}`;
        let agg = entityByKey.get(key);
        if (!agg) {
          agg = {
            kind,
            name,
            vtkCellType: decodeTypeName(name, kind).vtkCellType,
            stride: 0,
            count: 0,
            sampledCount: 0,
            entityIds: [],
            propertyIds: kind === "Geometries" ? null : [],
            connectivity: [],
          };
          entityByKey.set(key, agg);
          entityAggs.push(agg);
        }
        if (visit) {
          visit.kind = kind;
          visit.name = name;
        }
        stack.push({ type: blockType, entity: agg, count: 0, visit });
        return;
      }
      if (FIELD_KINDS[blockType]) {
        const kind = FIELD_KINDS[blockType];
        const variable = args[0] ?? "";
        if (!fields.some((f) => f.kind === kind && f.variable === variable)) {
          fields.push({ kind, variable });
        }
        if (visit) {
          visit.kind = kind;
          visit.name = variable;
        }
        stack.push({ type: blockType, field: { kind, variable }, count: 0, visit });
        return;
      }
      if (SUBLIST_KEYS[blockType]) {
        stack.push({ type: blockType, list: SUBLIST_KEYS[blockType], count: 0, visit });
        return;
      }
      if (blockType === "SubModelPart") {
        const name = args[0] ?? "";
        partStack.push(name);
        const partPath = partStack.join("/");
        parts.push({ path: partPath, counts: {} });
        if (visit) {
          visit.name = partPath;
          visit.kind = "SubModelPart";
        }
        stack.push({ type: blockType, part: true, count: 0, visit });
        return;
      }
      if (blockType === "Constraints") {
        constraintBlocks.push(args[0] ?? "");
        stack.push({ type: blockType, count: 0, visit });
        return;
      }
      stack.push({ type: blockType, count: 0, visit });
    };

    const end = (): void => {
      const frame = stack.pop();
      if (!frame) {
        diagnostics.push({ line: lineNo, message: "`End` without a matching `Begin`." });
        return;
      }
      if (frame.list) {
        const part = parts.find((p) => p.path === partStack.join("/"));
        if (part) part.counts[frame.list] = (part.counts[frame.list] ?? 0) + frame.count;
      }
      if (frame.part) partStack.pop();
      if (frame.visit && stack.length === 0) {
        frame.visit.bytesRead = bytesRead;
        visits.push(frame.visit);
        onBlock?.(frame.visit);
      }
    };

    const dataLine = (line: Buffer, start: number, endPos: number): void => {
      const visit = topVisit();
      if (visit) visit.rows++;
      const top = stack[stack.length - 1];
      if (!top) return;
      if (top.isProperties || top.propNested) return;
      if (top.nodes) {
        top.count++;
        totalNodes++;
        if (sampleNodeIds.length < maxSampleNodes) {
          const text = line.toString("utf8", start, endPos).trim();
          const tokens = text.length > 0 ? text.split(/\s+/) : [];
          if (tokens.length >= 4) {
            const id = parseInt(tokens[0], 10);
            sampleNodeIds.push(id);
            sampleNodeCoords.push(Number(tokens[1]), Number(tokens[2]), Number(tokens[3]));
            if (visit) visit.sampledRows++;
          }
        }
        return;
      }
      if (top.entity) {
        const agg = top.entity;
        top.count++;
        agg.count++;
        if (storedSampleCells < maxSampleCells) {
          const text = line.toString("utf8", start, endPos).trim();
          const tokens = text.length > 0 ? text.split(/\s+/) : [];
          if (tokens.length >= 1) {
            const id = parseInt(tokens[0], 10);
            if (agg.kind === "Geometries") {
              const nodeIds = tokens.slice(1).map((t) => parseInt(t, 10));
              if (agg.stride === 0) agg.stride = nodeIds.length;
              agg.entityIds.push(id);
              for (const nid of nodeIds) agg.connectivity.push(nid);
            } else {
              const propId = tokens.length > 1 ? parseInt(tokens[1], 10) : 0;
              const nodeIds = tokens.slice(2).map((t) => parseInt(t, 10));
              if (agg.stride === 0) agg.stride = nodeIds.length;
              agg.entityIds.push(id);
              agg.propertyIds?.push(propId);
              for (const nid of nodeIds) agg.connectivity.push(nid);
            }
            agg.sampledCount++;
            storedSampleCells++;
            if (visit) visit.sampledRows++;
          }
        }
        return;
      }
      if (top.list) {
        top.count++;
        return;
      }
      // Fields, Constraints, Properties, Metadata: data lines are counted by
      // the enclosing visit but need no per-row state here.
    };

    const feedLine = (line: Buffer): void => {
      lineNo++;
      const commentEnd = stripCommentEnd(line, 0, line.length);
      const [start, endPos] = trimAscii(line, 0, commentEnd);
      if (start >= endPos) return;
      // Fast check on bytes: after the sample cap, a huge Elements block is
      // counted without allocating a string for every data line.
      if (leadingTokenIs(line, start, endPos, "Begin")) {
        const tokens = line.toString("utf8", start, endPos).trim().split(/\s+/);
        let visit: MdpaBlockVisit | undefined;
        if (stack.length === 0) {
          visit = {
            index: visits.length,
            type: tokens[1] ?? "<unknown>",
            rows: 0,
            sampledRows: 0,
            bytesRead,
          };
        }
        begin(tokens, visit);
        return;
      }
      if (leadingTokenIs(line, start, endPos, "End")) {
        end();
        return;
      }
      dataLine(line, start, endPos);
    };

    const readBuf = Buffer.allocUnsafe(Math.max(4096, Math.min(chunkBytes, 8 * 1024 * 1024)));
    let carry: Buffer[] = [];
    for (;;) {
      if (signal?.aborted) throw new Error("cancelled");
      const { bytesRead: n } = await handle.read(readBuf, 0, readBuf.length, bytesRead);
      if (n <= 0) break;
      bytesRead += n;
      const chunk = readBuf.subarray(0, n);
      let lineStart = 0;
      for (;;) {
        if (signal?.aborted) throw new Error("cancelled");
        const nl = chunk.indexOf(0x0a, lineStart);
        if (nl < 0) break;
        let line: Buffer;
        if (carry.length > 0) {
          carry.push(Buffer.from(chunk.subarray(lineStart, nl)));
          line = Buffer.concat(carry);
          carry = [];
        } else {
          line = chunk.subarray(lineStart, nl);
        }
        feedLine(line);
        lineStart = nl + 1;
      }
      if (lineStart < n) carry.push(Buffer.from(chunk.subarray(lineStart)));
      if (bytesRead >= fileSize) break;
      if (onProgress && bytesRead - lastProgressBytes >= progressEveryBytes) {
        lastProgressBytes = bytesRead;
        onProgress(bytesRead, fileSize);
      }
    }
    if (carry.length > 0) feedLine(Buffer.concat(carry));
    if (stack.length > 0) {
      diagnostics.push({
        line: lineNo,
        message: `${stack.length} block(s) left unclosed at end of file.`,
      });
    }
    if (onProgress) {
      lastProgressBytes = bytesRead;
      onProgress(bytesRead, fileSize);
    }
    if (signal?.aborted) throw new Error("cancelled");

    const totalCells = entityAggs.reduce((n, b) => n + b.count, 0);
    let sampledCells = 0;
    let sampledNodes = 0;
    let model: MdpaModel | undefined;
    if (maxSampleCells > 0) {
      const sources: GeometryBlockSource[] = entityAggs.map((b) => ({
        kind: b.kind,
        name: b.name,
        vtkCellType: b.vtkCellType,
        stride: b.stride,
        entityIds: b.entityIds,
        propertyIds: b.propertyIds === null ? null : b.propertyIds,
        connectivity: b.connectivity,
      }));
      const sample = sampleGeometry(sources, maxSampleCells, {
        nodeIds: sampleNodeIds,
        coords: sampleNodeCoords,
      });
      if (sample) {
        model = sample.model;
        sampledCells = sample.sampledCells;
        sampledNodes = sample.model.nodeCount;
      }
    }

    const blocks = entityAggs.map((b) => ({
      type: b.name,
      count: b.count,
      kind: b.kind,
    }));
    const pointDataNames: string[] = [];
    const cellDataNames: string[] = [];
    const fieldDataNames: string[] = [];
    for (const f of fields) {
      const target =
        f.kind === "Nodal" ? pointDataNames : f.kind === "Elemental" ? cellDataNames : fieldDataNames;
      if (!target.includes(f.variable)) target.push(f.variable);
    }
    const notes = diagnostics.map((d) => d.message);
    if (propertyIds.length) notes.push(`Properties: ${propertyIds.join(", ")}`);
    if (constraintBlocks.length) notes.push(`Constraints blocks: ${constraintBlocks.length}`);
    const summary: MeshSummary = {
      path: fsPath,
      fileName: path.basename(fsPath),
      ext: meshExtname(fsPath),
      fileSize,
      bytesRead: fileSize,
      cost: "scan",
      method: "MDPA block-wise stream",
      exact: true,
      nodeCount: totalNodes,
      cellCount: totalCells,
      blocks,
      pointDataNames,
      cellDataNames,
      fieldDataNames,
      regions: parts.map((p) => ({
        name: p.path,
        kind: "SubModelPart",
        count: p.counts.nodeIds ?? 0,
      })),
      timeValues: [],
      unknown: ["bounds"],
      notes,
    };
    const truncated =
      totalNodes > sampleNodeIds.length ||
      entityAggs.some((b) => b.sampledCount < b.count);
    return {
      ...(model ? { model } : {}),
      summary,
      totalNodes,
      totalCells,
      sampledNodes,
      sampledCells,
      truncated,
      bytesRead,
      fileSize,
      diagnostics,
      visits,
    };
  } finally {
    await handle.close();
  }
}

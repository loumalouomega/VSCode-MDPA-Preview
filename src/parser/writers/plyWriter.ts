/**
 * MdpaModel → ASCII PLY.  Vertices carry x/y/z plus any scalar Nodal field as
 * an extra float property; the outer surface is written as triangular faces and
 * line cells become `edge` elements — the inverse of plyParser.ts.
 *
 * Pure module: no vscode / DOM / vtk.js imports.
 */

import { MdpaDiagnostic, MdpaModel } from "../types";
import {
  cellCategory,
  cornerCount,
  nodeIndexMap,
  num,
  pointFieldArray,
} from "./writerCommon";
import { surfaceTriangles } from "./surfaceTrianglesHost";
import { freeQuietly, loadMdpaWasm, wasmOrFallback } from "../mdpaWasm";

/**
 * PLY text: the mdpa-core Rust writer when built (roadmap item 87, OBJ+PLY
 * writer phase; byte-identical to the TS oracle). Scalar-field selection and
 * name sanitization stay in TS (they define the meta); the alignment by
 * node id, edge routing and formatting run in Rust. The boundary walk is
 * shared (`surfaceTrianglesHost`), handed over in bulk as with STL.
 */
export function writePly(model: MdpaModel): string {
  const Ctor = loadMdpaWasm()?.WasmObjPlyWriter;
  if (!Ctor) return writePlyTs(model);
  return wasmOrFallback(
    () => {
      const scalarFields = model.fields.filter((f) => f.kind === "Nodal" && f.components === 1);
      const meta = {
        nodeCount: model.nodeCount,
        blocks: model.blocks.map((b) => ({
          category: cellCategory(b.vtkCellType),
          corners: Math.min(cornerCount(b.vtkCellType) || b.stride, b.stride),
          name: b.name,
          stride: b.stride,
          count: b.count,
        })),
        fields: scalarFields.map((f) => sanitize(f.variable)),
      };
      const writer = new Ctor(JSON.stringify(meta));
      try {
        writer.setNodes(model.nodeIds, model.coords);
        for (const b of model.blocks) writer.addBlock(b.connectivity);
        for (const f of scalarFields) writer.addField(f.ids, f.values);
        const diagnostics: MdpaDiagnostic[] = [];
        const tris = surfaceTriangles(model, diagnostics);
        writer.setBoundaryTris(Int32Array.from(tris));
        return writer.buildPly();
      } finally {
        freeQuietly(writer);
      }
    },
    () => writePlyTs(model)
  );
}

export function writePlyTs(model: MdpaModel): string {
  const diagnostics: MdpaDiagnostic[] = [];
  const idToIndex = nodeIndexMap(model);

  // Scalar nodal fields → per-vertex float properties.
  const scalarFields = model.fields.filter((f) => f.kind === "Nodal" && f.components === 1);
  const fieldArrays = scalarFields.map((f) => ({
    name: sanitize(f.variable),
    values: pointFieldArray(f, model),
  }));

  // Surface triangles (surface cells + volume boundary).
  const tris = surfaceTriangles(model, diagnostics);

  // Line cells → edges.
  const edges: [number, number][] = [];
  for (const block of model.blocks) {
    if (cellCategory(block.vtkCellType) !== "line") continue;
    const corners = Math.min(cornerCount(block.vtkCellType) || block.stride, block.stride);
    for (let c = 0; c < block.count; c++) {
      const a = idToIndex.get(block.connectivity[c * block.stride]);
      const b = idToIndex.get(block.connectivity[c * block.stride + Math.min(1, corners - 1)]);
      if (a !== undefined && b !== undefined) edges.push([a, b]);
    }
  }

  const nFaces = tris.length / 3;
  const header: string[] = [
    "ply",
    "format ascii 1.0",
    "comment Exported by Kratos MDPA Preview",
    `element vertex ${model.nodeCount}`,
    "property float x",
    "property float y",
    "property float z",
  ];
  for (const f of fieldArrays) header.push(`property float ${f.name}`);
  header.push(`element face ${nFaces}`, "property list uchar int vertex_indices");
  if (edges.length > 0) {
    header.push(`element edge ${edges.length}`, "property int vertex1", "property int vertex2");
  }
  header.push("end_header");

  const body: string[] = [];
  for (let i = 0; i < model.nodeCount; i++) {
    const cols = [num(model.coords[i * 3]), num(model.coords[i * 3 + 1]), num(model.coords[i * 3 + 2])];
    for (const f of fieldArrays) cols.push(num(f.values[i]));
    body.push(cols.join(" "));
  }
  for (let t = 0; t < tris.length; t += 3) {
    body.push(`3 ${tris[t]} ${tris[t + 1]} ${tris[t + 2]}`);
  }
  for (const [a, b] of edges) body.push(`${a} ${b}`);

  return header.concat(body).join("\n") + "\n";
}

/** PLY property names must be a single token. */
function sanitize(name: string): string {
  return name.replace(/[^A-Za-z0-9_]/g, "_") || "field";
}

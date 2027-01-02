/**
 * Native reader for GiD binary postprocess files (`.post.bin`, roadmap item 48).
 *
 * Why this exists: the meshio++ WASM `gid` reader returns the mesh from a
 * `.post.bin` but **no result data at all** (verified against a real
 * solver-written fixture: point_data/cell_data come back empty), so
 * eigenvector results — the files item 48 is about — never reach the viewer.
 * The format is a gzipped chunk stream (`GiDPostEx1.2`): text chunks are
 * int32-length-prefixed, interleaved with raw float32/int32 record runs whose
 * shapes the preceding headers declare:
 *   - `Coordinates -1 Indexed`: [id i32][x y z f32] records to `End Coordinates`
 *   - `Elements -1 Indexed`: [id][nodes…][material i32] records to `End Elements`; a
 *     `Sphere` mesh writes [id][node i32][radius f32][material i32] and a `Circle`
 *     mesh adds the plane normal xyz before the material (Kratos DEM's
 *     `WriteSphereMesh`/`WriteCircleMesh`, one node per particle)
 *   - `GaussPoints "name" …`: `Number Of Gauss Points: n` chunk, then
 *     `Natural Coordinates: Given` chunk and n×(directions of the element) float32
 *     to `End GaussPoints`
 *   - `Result "NAME" … Scalar|Vector|Matrix OnNodes|OnGaussPoints …`:
 *     `Values -1 Indexed` chunk, [id][floats] records to the -1 terminator,
 *     then `End Values`. Vector records carry a 4th magnitude float (dropped);
 *     Matrix records carry 6 Voigt floats per Gauss point.
 *
 * Pure module (bytes in, model parts out): gunzip stays with the caller
 * (`meshFileParser.ts`, host-side). Anything this reader does not understand
 * throws, and the caller falls back to meshio++ exactly as before.
 */

import type { EntityBlock, FieldData } from "./types";
import type { GaussPointRule, IntegrationPointField } from "./gaussPoints";

export interface GidPostBinaryParse {
  nodeIds: Int32Array;
  coords: Float32Array;
  blocks: EntityBlock[];
  fields: FieldData[];
  integrationFields: IntegrationPointField[];
}

const ELEM_NODES: Record<string, number> = {
  point: 1,
  linear: 2,
  circle: 1,
  sphere: 1,
  triangle: 3,
  quadrilateral: 4,
  tetrahedra: 4,
  pyramid: 5,
  prism: 6,
  hexahedra: 8,
};

const ELEM_VTK: Record<string, number> = {
  "point:2": 1,
  "point:3": 1,
  "circle:2": 1,
  "circle:3": 1,
  "sphere:2": 1,
  "sphere:3": 1,
  "linear:2": 3,
  "linear:3": 3,
  "triangle:2": 5,
  "triangle:3": 5,
  "quadrilateral:2": 9,
  "quadrilateral:3": 9,
  "tetrahedra:3": 10,
  "pyramid:3": 14,
  "prism:3": 13,
  "hexahedra:3": 12,
};

class Reader {
  private pos: number;
  private readonly view: DataView;
  constructor(private readonly bytes: Uint8Array, start: number) {
    this.view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    this.pos = start;
  }
  get done(): boolean {
    return this.pos >= this.bytes.length;
  }
  i32(): number {
    const v = this.view.getInt32(this.pos, true);
    this.pos += 4;
    return v;
  }
  f32(): number {
    const v = this.view.getFloat32(this.pos, true);
    this.pos += 4;
    return v;
  }
  peekChunk(): string | null {
    if (this.pos + 4 > this.bytes.length) return null;
    const n = this.view.getInt32(this.pos, true);
    if (n <= 0 || this.pos + 4 + n > this.bytes.length) return null;
    const payload = this.bytes.subarray(this.pos + 4, this.pos + 4 + n);
    let text = "";
    for (const b of payload) {
      if (b === 0) break;
      if (b < 32 || b > 126) return null;
      text += String.fromCharCode(b);
    }
    return text;
  }
  chunk(): string {
    const n = this.i32();
    if (n < 0 || this.pos + n > this.bytes.length) throw new Error("truncated chunk");
    const payload = this.bytes.subarray(this.pos, this.pos + n);
    this.pos += n;
    let text = "";
    for (const b of payload) {
      if (b === 0) break;
      text += String.fromCharCode(b);
    }
    return text;
  }
  skipBytes(n: number): void {
    this.pos += n;
    if (this.pos > this.bytes.length) throw new Error("truncated record");
  }
}

export function parseGidPostBinary(bytes: Uint8Array): GidPostBinaryParse {
  const fail = (msg: string): never => {
    throw new Error(`GiD binary post: ${msg}`);
  };
  if (bytes.length < 8) fail("file too short");
  const r = new Reader(bytes, 4);
  const header = r.chunk();
  if (!header.startsWith("GiDPostEx")) fail(`unexpected header "${header.slice(0, 40)}"`);
  let dim = 3;
  interface ParsedMesh {
    dim: number;
    elemType: string;
    nodesPerElem: number;
    nodeIds: number[];
    coords: number[];
    elements?: { ids: number[]; conn: number[]; props: number[]; radii?: number[] };
  }
  const meshes: ParsedMesh[] = [];
  let currentMesh: ParsedMesh | undefined;
  const fields: FieldData[] = [];
  const integrationFields: IntegrationPointField[] = [];
  const rules = new Map<string, GaussPointRule>();
  // Kratos repeats the same Result name once per EigenVector_Animation step
  // (0..animation_steps-1). A static read keeps the first step — step 0 is the
  // unscaled mode shape; the rest are its cos-scaled animation frames.
  const seenResultNames = new Set<string>();

  while (!r.done) {
    const peeked = r.peekChunk();
    if (peeked === null) throw new Error("GiD binary post: unrecognised section");
    const head: string = peeked;
    if (head.startsWith("MESH")) {
      r.chunk();
      const dm = /dimension\s+(\d+)/.exec(head);
      if (dm) dim = Number(dm[1]);
      const elemType = /ElemType\s+(\S+)/.exec(head)?.[1] ?? "";
      const nm = /Nnode\s+(\d+)/.exec(head);
      const nodesPerElem = ELEM_NODES[elemType.toLowerCase()] ?? (nm ? Number(nm[1]) : 0);
      if (!(nodesPerElem > 0)) fail(`unknown element type "${elemType}"`);
      currentMesh = { dim, elemType, nodesPerElem, nodeIds: [], coords: [] };
      meshes.push(currentMesh);
      continue;
    }
    if (head.startsWith("Coordinates")) {
      if (!currentMesh) fail("coordinates before any MESH section");
      const mesh = currentMesh!;
      const indexed = head.includes("Indexed");
      r.chunk();
      let nextId = 1;
      while (true) {
        const t = r.peekChunk();
        if (t !== null && t.startsWith("End Coordinates")) {
          r.chunk();
          break;
        }
        const id = indexed ? r.i32() : nextId++;
        const x = r.f32();
        const y = r.f32();
        const z = r.f32();
        mesh.nodeIds.push(id);
        mesh.coords.push(x, y, z);
      }
      continue;
    }
    if (head.startsWith("Elements")) {
      if (!currentMesh) fail("elements before any MESH section");
      const mesh = currentMesh!;
      const indexed = head.includes("Indexed");
      r.chunk();
      const ids: number[] = [];
      const conn: number[] = [];
      const props: number[] = [];
      const kind = mesh.elemType.toLowerCase();
      const isSphere = kind === "sphere";
      const isCircle = kind === "circle";
      const radii: number[] | undefined = isSphere || isCircle ? [] : undefined;
      let nextId = 1;
      while (true) {
        const t = r.peekChunk();
        if (t !== null && t.startsWith("End Elements")) {
          r.chunk();
          break;
        }
        const id = indexed ? r.i32() : nextId++;
        if (isSphere) {
          // GiD's Sphere element: [id][node id][radius f32][material i32].
          conn.push(r.i32());
          radii!.push(r.f32());
          props.push(r.i32());
        } else if (isCircle) {
          // GiD's Circle element: [id][node id][radius f32][normal xyz f32][material i32].
          conn.push(r.i32());
          radii!.push(r.f32());
          r.skipBytes(12); // plane normal (not carried on the one-node sphere/particle)
          props.push(r.i32());
        } else {
          for (let k = 0; k < mesh.nodesPerElem; k++) conn.push(r.i32());
          props.push(r.i32());
        }
        ids.push(id);
      }
      mesh.elements = { ids, conn, props, ...(radii ? { radii } : {}) };
      continue;
    }
    if (head.startsWith("GaussPoints")) {
      r.chunk();
      const nameMatch = /"([^"]*)"/.exec(head);
      const name = nameMatch ? nameMatch[1] : "GiDGaussPoints";
      const etMatch = /ElemType\s+(\S+)/.exec(head);
      let ngp = 0;
      const natural: number[] = [];
      while (true) {
        const peeked = r.peekChunk();
        if (peeked === null) throw new Error(`GiD binary post: unterminated GaussPoints section "${name}"`);
        const t: string = peeked;
        if (t.startsWith("End GaussPoints")) {
          r.chunk();
          break;
        }
        r.chunk();
        const countMatch = /Number Of Gauss Points:\s*(\d+)/.exec(t);
        if (countMatch) ngp = Number(countMatch[1]);
        else if (t.startsWith("Natural Coordinates: Given")) {
          // As many per point as the element has directions, not as the mesh has:
          // the last mesh can be the nodes of a flat model, written as 3D points.
          while (!r.peekChunk()?.startsWith("End GaussPoints")) natural.push(r.f32());
          if (natural.length % ngp !== 0) fail(`"${name}" gives ${natural.length} coordinates for ${ngp} points`);
        }
      }
      rules.set(name, {
        name,
        elemType: etMatch ? etMatch[1] : currentMesh?.elemType ?? "",
        pointsPerElement: ngp,
        naturalDim: natural.length > 0 ? natural.length / ngp : dim,
        ...(natural.length > 0 ? { naturalCoords: natural } : {}),
      });
      continue;
    }
    if (head.startsWith("Result")) {
      r.chunk();
      const nameMatch = /^Result\s+"([^"]*)"/.exec(head);
      const variable = nameMatch ? nameMatch[1] : "result";
      const duplicateStep = seenResultNames.has(variable);
      seenResultNames.add(variable);
      const isMatrix = head.includes(" Matrix ");
      const isVector = head.includes(" Vector ");
      const onGauss = head.includes("OnGaussPoints");
      const gpName = onGauss ? /"([^"]*)"\s*$/.exec(head)?.[1] : undefined;
      const valuesHead = r.chunk();
      if (!valuesHead.startsWith("Values")) fail(`result "${variable}" without a Values section`);
      const indexed = valuesHead.includes("Indexed");
      const rule = onGauss
        ? (gpName !== undefined ? rules.get(gpName) : undefined) ??
          fail(`result "${variable}" references unknown GaussPoints "${gpName ?? ""}"`)
        : undefined;
      const floatsPerRecord = isMatrix ? 6 * (rule?.pointsPerElement ?? 1) : isVector ? 4 : 1;
      const components = isMatrix ? 6 : isVector ? 3 : 1;
      const ids: number[] = [];
      const values: number[] = [];
      if (indexed) {
        while (true) {
          const id = r.i32();
          if (id === -1) break;
          ids.push(id);
          for (let k = 0; k < floatsPerRecord; k++) values.push(r.f32());
        }
      } else {
        let nextId = 1;
        while (true) {
          const t = r.peekChunk();
          if (t !== null && t.startsWith("End Values")) break;
          ids.push(nextId++);
          for (let k = 0; k < floatsPerRecord; k++) values.push(r.f32());
        }
      }
      const end = r.chunk();
      if (!end.startsWith("End Values")) fail(`result "${variable}" is not terminated by End Values`);
      if (!duplicateStep && !onGauss) {
        const packed: number[] = [];
        if (isVector) {
          // Records carry a 4th magnitude float; the model keeps xyz only.
          for (let i = 0; i < ids.length; i++) {
            const base = i * 4;
            packed.push(values[base], values[base + 1], values[base + 2]);
          }
        } else {
          packed.push(...values);
        }
        fields.push({
          kind: "Nodal",
          variable,
          components,
          ids: Int32Array.from(ids),
          values: Float64Array.from(packed),
        });
      } else if (!duplicateStep && rule) {
        integrationFields.push({
          variable,
          components,
          rule,
          elementIds: Int32Array.from(ids),
          values: Float64Array.from(values),
        });
      }
      continue;
    }
    fail(`unsupported section "${head.slice(0, 60)}"`);
  }
  if (meshes.length === 0) fail("no MESH section");
  // GiD binary post files can carry several MESH sections (Kratos writes its
  // volume mesh, boundary skin and point mesh into the eigen result). The
  // model is built from the primary mesh — the first with elements and nodes.
  const primary: ParsedMesh =
    meshes.find((m) => m.nodeIds.length > 0 && m.elements !== undefined && m.elements.ids.length > 0) ??
    meshes.find((m) => m.nodeIds.length > 0) ??
    meshes[0];
  if (primary.nodeIds.length === 0) fail("no coordinates");

  const blocks: EntityBlock[] = [];
  if (primary.elements && primary.elements.ids.length > 0) {
    const vtk = ELEM_VTK[`${primary.elemType.toLowerCase()}:${primary.dim}`] ?? ELEM_VTK[`${primary.elemType.toLowerCase()}:3`];
    blocks.push({
      kind: "Elements",
      name: `Element${primary.dim}D${primary.nodesPerElem}N`,
      ...(vtk !== undefined ? { vtkCellType: vtk } : {}),
      count: primary.elements.ids.length,
      stride: primary.nodesPerElem,
      entityIds: Int32Array.from(primary.elements.ids),
      propertyIds: Int32Array.from(primary.elements.props),
      connectivity: Int32Array.from(primary.elements.conn),
    });
    // Kratos' DEM sphere mesh carries each particle's radius in the element
    // record. Surface it as Elemental RADIUS when no Nodal RADIUS result does
    // (PostRadius off); the viewer and sphere stats read either.
    const radii = primary.elements.radii;
    if (
      radii &&
      radii.length === primary.elements.ids.length &&
      !fields.some((f) => f.kind === "Nodal" && f.variable === "RADIUS" && f.components === 1)
    ) {
      fields.push({
        kind: "Elemental",
        variable: "RADIUS",
        components: 1,
        ids: Int32Array.from(primary.elements.ids),
        values: Float64Array.from(radii),
      });
    }
  }
  return {
    nodeIds: Int32Array.from(primary.nodeIds),
    coords: Float32Array.from(primary.coords),
    blocks,
    fields,
    integrationFields,
  };
}

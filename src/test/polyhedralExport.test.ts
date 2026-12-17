import { test } from "node:test";
import assert from "node:assert/strict";
import * as fs from "node:fs";
import * as os from "node:os";
import * as path from "node:path";
import { parseMdpa } from "../parser/mdpaParser";
import { parseMeshFile } from "../parser/meshFileParser";
import { parseVtkXml } from "../parser/vtkXmlParser";
import { writeMeshioBytes } from "../parser/meshio";
import { agreePolyhedronCellFields } from "../parser/writers/polyhedralLayout";
import { decomposePolyhedronBlock } from "../parser/polyhedronDecompose";
import type { MdpaModel } from "../parser/types";

// Polyhedral export through meshio++ writers (roadmap item 10, polyhedral-
// export increment): a read polyhedron (decomposed tets + side channel)
// folds back into a polyhedron block for MED/CGNS/Exodus and round-trips
// with its faces intact. Probed on meshio++ 21.1.0: all three accept
// polyhedron blocks; MED's own reader drops the cell-field association on
// lenient read (geometry survives), CGNS/Exodus keep it.
const SRC = `Begin Nodes
1 0 0 0
2 1 0 0
3 1 1 0
4 0 1 0
5 0 0 1
6 1 0 1
7 1 1 1
8 0 1 1
9 0.5 0.5 0.5
End Nodes
Begin Elements Element3D4N
1 1 9 1 2 6
2 1 9 2 7 6
3 1 9 7 3 2
4 1 9 3 4 8
5 1 9 4 1 5
6 1 9 5 8 4
End Elements
Begin ElementalData P
1 2
2 2
3 2
4 2
5 2
6 2
End ElementalData
`;

function polyhedronModel(): MdpaModel {
  const faces = [
    [1, 4, 3, 2], [5, 6, 7, 8], [1, 2, 6, 5],
    [2, 3, 7, 6], [3, 4, 8, 7], [4, 1, 5, 8],
  ];
  const faceOffsets = [0];
  const nodes: number[] = [];
  for (const f of faces) {
    nodes.push(...f);
    faceOffsets.push(nodes.length);
  }
  const m = parseMdpa(SRC) as unknown as MdpaModel;
  return {
    ...m,
    polyhedra: {
      count: 1,
      nodes: Int32Array.from(nodes),
      faceOffsets: Int32Array.from(faceOffsets),
      cellOffsets: Int32Array.from([0, 6]),
      childOffsets: Int32Array.from([0, 6]),
      childIds: Int32Array.from([1, 2, 3, 4, 5, 6]),
      apexNodeIds: Int32Array.from([9]),
    },
  } as MdpaModel;
}

const canonFaces = (poly: NonNullable<MdpaModel["polyhedra"]>): string =>
  Array.from({ length: poly.count }, (_, p) => {
    const faces: string[] = [];
    for (let f = poly.cellOffsets[p]; f < poly.cellOffsets[p + 1]; f++) {
      faces.push([...poly.nodes.slice(poly.faceOffsets[f], poly.faceOffsets[f + 1])].sort((a, b) => a - b).join(","));
    }
    return faces.sort().join("|");
  }).join(";");

test("a read polyhedron exports as a polyhedron block and round-trips (MED/CGNS/Exodus)", async () => {
  const model = polyhedronModel();
  const expected = canonFaces(model.polyhedra!);
  const diagnostics: { line: number; message: string }[] = [];

  for (const ext of [".cgns", ".e", ".med"]) {
    const result = await writeMeshioBytes(model, ext, { diagnostics, stem: "cube" });
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "poly-export-"));
    try {
      const file = path.join(dir, `cube${ext}`);
      fs.writeFileSync(file, result.data);
      for (const c of result.companions ?? []) {
        fs.mkdirSync(path.dirname(path.join(dir, c.name)), { recursive: true });
        fs.writeFileSync(path.join(dir, c.name), c.data);
      }
      const back = await parseMeshFile(file);
      assert.ok(back.polyhedra && back.polyhedra.count === 1, `${ext}: side channel restored`);
      assert.equal(canonFaces(back.polyhedra), expected, `${ext}: faces intact`);
      if (ext !== ".med") {
        const p = back.fields.find((f) => f.variable === "P");
        assert.ok(p && p.values.every((v) => Math.abs(v - 2) < 1e-9), `${ext}: representative cell value kept`);
      }
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  }
  assert.ok(diagnostics.some((d) => /polyhedron cell\(s\) written as polyhedron blocks/.test(d.message)), "fold is diagnosed");
});

test("without the side channel the same model still exports decomposed (no fold, no diagnostic)", async () => {
  const model = { ...polyhedronModel(), polyhedra: undefined } as MdpaModel;
  const diagnostics: { line: number; message: string }[] = [];
  const result = await writeMeshioBytes(model, ".cgns", { diagnostics, stem: "cube" });
  assert.ok(result.data.length > 0);
  assert.ok(!diagnostics.some((d) => /polyhedron blocks/.test(d.message)));
});

test("VTU export keeps a folded polyhedron in place among ordinary cells of its block", async () => {
  const { writeVtu } = await import("../parser/writers/vtkXmlWriter");
  const model = polyhedronModel();
  // One block: own tet, the cube's six decomposed tets, another own tet.
  const block = model.blocks[0];
  const nodes = [...model.nodeIds, 10, 11, 12];
  const coords = new Float32Array([...model.coords, 2, 0, 0, 2, 1, 0, 2, 0, 1]);
  const tets = [
    [10, 11, 12, 2],
    ...Array.from({ length: 6 }, (_, i) => [...block.connectivity.subarray(i * 4, i * 4 + 4)]),
    [2, 6, 12, 10],
  ];
  const flat: number[] = [];
  const ids: number[] = [];
  tets.forEach((t, i) => {
    ids.push(i === 0 ? 101 : i === 7 ? 108 : i);
    flat.push(...t);
  });
  const mixed: MdpaModel = {
    ...model,
    nodeCount: 12,
    nodeIds: Int32Array.from(nodes),
    coords,
    blocks: [{ ...block, count: 8, entityIds: Int32Array.from(ids), connectivity: Int32Array.from(flat) }],
    polyhedra: { ...model.polyhedra!, childIds: Int32Array.from([1, 2, 3, 4, 5, 6]) },
  } as MdpaModel;
  const xml = writeVtu(mixed);
  const typesLine = xml.match(/Name="types"[\s\S]*?\n\s*([0-9 ]+)\n/)?.[1];
  assert.equal(typesLine?.trim(), "10 42 10");
});

// --- Edited-child field transfer (roadmap item 10 remainder) -----------------

/** Independent tet volumes from the model's own blocks/coords (the expected-mean oracle). */
function tetVolumes(model: MdpaModel): Map<number, number> {
  const at = new Map<number, number>();
  model.nodeIds.forEach((id, i) => at.set(id, i));
  const out = new Map<number, number>();
  for (const block of model.blocks) {
    for (let i = 0; i < block.count; i++) {
      const p = [0, 1, 2, 3].map((k) => {
        const row = at.get(block.connectivity[i * block.stride + k])!;
        return [model.coords[row * 3], model.coords[row * 3 + 1], model.coords[row * 3 + 2]];
      });
      const [a, b, c, d] = p;
      const det =
        (b[0] - a[0]) * ((c[1] - a[1]) * (d[2] - a[2]) - (c[2] - a[2]) * (d[1] - a[1])) -
        (b[1] - a[1]) * ((c[0] - a[0]) * (d[2] - a[2]) - (c[2] - a[2]) * (d[0] - a[0])) +
        (b[2] - a[2]) * ((c[0] - a[0]) * (d[1] - a[1]) - (c[1] - a[1]) * (d[0] - a[0]));
      out.set(block.entityIds[i], Math.abs(det) / 6);
    }
  }
  return out;
}

function expectedMean(model: MdpaModel, values: readonly number[]): number {
  const vols = tetVolumes(model);
  let num = 0;
  let den = 0;
  values.forEach((v, i) => {
    const w = vols.get(i + 1) ?? 0;
    num += w * v;
    den += w;
  });
  return num / den;
}

/** The cube model with per-child P values [0, 12, 2, 2, 2, 2] (children disagree). */
function editedModel(): MdpaModel {
  const m = polyhedronModel();
  const f = m.fields.find((x) => x.variable === "P")!;
  return {
    ...m,
    fields: m.fields.map((x) => (x === f ? { ...x, values: Float64Array.from([0, 12, 2, 2, 2, 2]) } : x)),
  } as MdpaModel;
}

test("agreeing children are left untouched (same model, no disagreement)", () => {
  const m = polyhedronModel();
  const r = agreePolyhedronCellFields(m);
  assert.equal(r.model, m);
  assert.deepEqual(r.disagreements, []);
});

test("disagreeing children agree to the volume-weighted mean; the input is not mutated", () => {
  const m = editedModel();
  const expected = expectedMean(m, [0, 12, 2, 2, 2, 2]);
  const r = agreePolyhedronCellFields(m);
  assert.notEqual(r.model, m);
  assert.deepEqual(r.disagreements, [{ variable: "P", polyhedra: 1 }]);
  const f = r.model.fields.find((x) => x.variable === "P")!;
  assert.ok(f.values.every((v) => Math.abs(v - expected) < 1e-12), `values ${[...f.values]} want ${expected}`);
  const orig = m.fields.find((x) => x.variable === "P")!;
  assert.deepEqual([...orig.values], [0, 12, 2, 2, 2, 2]);
  // Idempotent: agreeing an agreed model changes nothing.
  assert.equal(agreePolyhedronCellFields(r.model).model, r.model);
});

test("a sparse field gains the representative child's row at the agreed value", () => {
  const m0 = polyhedronModel();
  const f0 = m0.fields.find((x) => x.variable === "P")!;
  const sparse: MdpaModel = {
    ...m0,
    fields: m0.fields.map((x) =>
      x === f0 ? { ...x, ids: Int32Array.from([2, 3, 4, 5, 6]), values: Float64Array.from([12, 0, 0, 0, 0]) } : x
    ),
  } as MdpaModel;
  const r = agreePolyhedronCellFields(sparse);
  const f = r.model.fields.find((x) => x.variable === "P")!;
  assert.equal(f.ids.length, 6);
  const vols = tetVolumes(sparse);
  const present = [2, 3, 4, 5, 6];
  const vals = [12, 0, 0, 0, 0];
  const mean = present.reduce((s, id, i) => s + (vols.get(id) ?? 0) * vals[i], 0) / present.reduce((s, id) => s + (vols.get(id) ?? 0), 0);
  const repAt = f.ids.indexOf(1);
  assert.ok(repAt >= 0, "representative row appended");
  assert.ok(Math.abs(f.values[repAt] - mean) < 1e-12);
  assert.ok([...f.values].every((v) => Math.abs(v - mean) < 1e-12));
});

test("edited children fold to the agreed mean in .vtu (diagnosed, TS == entry point)", async () => {
  const { writeVtu, writeVtuTs } = await import("../parser/writers/vtkXmlWriter");
  const m = editedModel();
  const expected = expectedMean(m, [0, 12, 2, 2, 2, 2]);
  const diagnostics: { line: number; message: string }[] = [];
  const xml = writeVtu(m, diagnostics);
  assert.equal(xml, writeVtuTs(m), "entry point and TS oracle agree (WASM sees the same agreed model)");
  assert.ok(diagnostics.some((d) => /"P".*volume-weighted mean/.test(d.message)), JSON.stringify(diagnostics));
  const back = parseVtkXml(Buffer.from(xml));
  assert.ok(back.polyhedra && back.polyhedra.count === 1, "still one folded polyhedron");
  const p = back.fields.find((f) => f.variable === "P");
  // The native writer prints ASCII at fixed precision, hence the looser bound.
  assert.ok(p && p.values.every((v) => Math.abs(v - expected) < 1e-5), `folded P ${p ? [...p.values] : "missing"} want ${expected}`);
});

test("the committed polyhedron_cube.vtu fixture parses back to the same polyhedron", () => {
  const buf = fs.readFileSync(path.join(__dirname, "..", "..", "src", "test", "fixtures", "vtk", "polyhedron_cube.vtu"));
  const back = parseVtkXml(buf);
  assert.ok(back.polyhedra && back.polyhedra.count === 1, "side channel restored from the fixture");
  assert.equal(canonFaces(back.polyhedra), canonFaces(polyhedronModel().polyhedra!));
  const p = back.fields.find((f) => f.variable === "P");
  assert.ok(p && p.values.every((v) => Math.abs(v - 2) < 1e-9), "cell field intact");
});

test("edited children fold to the agreed mean through meshio++ (CGNS), diagnosed", async () => {
  const m = editedModel();
  const expected = expectedMean(m, [0, 12, 2, 2, 2, 2]);
  const diagnostics: { line: number; message: string }[] = [];
  const result = await writeMeshioBytes(m, ".cgns", { diagnostics, stem: "cube" });
  assert.ok(diagnostics.some((d) => /volume-weighted mean/.test(d.message)), JSON.stringify(diagnostics));
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "poly-edit-"));
  try {
    const file = path.join(dir, "cube.cgns");
    fs.writeFileSync(file, result.data);
    const back = await parseMeshFile(file);
    assert.ok(back.polyhedra && back.polyhedra.count === 1);
    const p = back.fields.find((f) => f.variable === "P");
    assert.ok(p && p.values.every((v) => Math.abs(v - expected) < 1e-9), `folded P want ${expected}`);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

// --- OpenFOAM polyhedral output (roadmap item 10, foam increment) -----------
//
// meshio++ 21.1.0's OpenFOAM writer accepts a polyhedron block (probed: the
// folded cube writes 1 cell with 6 quad faces where the decomposed fan wrote
// 6 tetrahedra with 20 triangular faces). What remains upstream-blocked is
// the READER's mixed-type field assignment, pinned below as documented.

/** Entries of a `<count>\n(\n…\n)` ASCII Foam list in a companion. */
function foamListEntries(text: string): string[] {
  const m = /\n\d+\n\(\n/.exec(text);
  assert.ok(m, "a Foam list body");
  const bodyStart = m.index + m[0].length;
  const body = text.slice(bodyStart, text.lastIndexOf("\n)"));
  return body.trim().length === 0 ? [] : body.trim().split("\n").map((s) => s.trim());
}

function foamCompanion(companions: { name: string; data: Uint8Array }[] | undefined, suffix: string): string {
  const c = (companions ?? []).find((x) => x.name.endsWith(suffix));
  assert.ok(c, `companion ${suffix}`);
  return Buffer.from(c!.data).toString("utf8");
}

/** Writes `model` as a .foam case in a temp dir; caller removes `dir`. */
async function writeFoamCase(model: MdpaModel, diagnostics: { line: number; message: string }[] = []) {
  const result = await writeMeshioBytes(model, ".foam", { diagnostics, stem: "case" });
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "poly-foam-"));
  const caseDir = path.join(dir, "case");
  fs.mkdirSync(caseDir, { recursive: true });
  for (const c of result.companions ?? []) {
    const p = path.join(caseDir, ...c.name.split("/"));
    fs.mkdirSync(path.dirname(p), { recursive: true });
    fs.writeFileSync(p, c.data);
  }
  const marker = path.join(caseDir, "case.foam");
  fs.writeFileSync(marker, result.data);
  return { dir, caseDir, marker, companions: result.companions ?? [], diagnostics };
}

test("a read polyhedron exports to OpenFOAM as one polyhedral cell, field row included", async () => {
  const model = polyhedronModel();
  const diagnostics: { line: number; message: string }[] = [];
  const { dir, marker, companions } = await writeFoamCase(model, diagnostics);
  try {
    const faces = foamListEntries(foamCompanion(companions, "/faces"));
    assert.equal(faces.length, 6, "six faces, not the fan's twenty triangles");
    assert.ok(faces.every((f) => f.startsWith("4(")), `quad faces: ${faces}`);
    assert.deepEqual(foamListEntries(foamCompanion(companions, "/owner")), ["0", "0", "0", "0", "0", "0"], "one cell owns every face");
    assert.deepEqual(foamListEntries(foamCompanion(companions, "/neighbour")), [], "no internal faces");
    assert.equal(foamListEntries(foamCompanion(companions, "/points")).length, 9, "apex node stays in the point list, unused");
    // One field row for the one cell, at the children's agreed value.
    assert.match(foamCompanion(companions, "0/P"), /nonuniform List<scalar>\n1\n\(\n2\n\)/);
    assert.ok(diagnostics.some((d) => /polyhedron cell\(s\) written as polyhedron blocks/.test(d.message)), "fold is diagnosed");
    assert.ok(!diagnostics.some((d) => /zone detection needs volume cells|match no volume face/.test(d.message)), "no zone fallout");
    // The cube-shaped cell reads back as a hexahedron with its field intact
    // (upstream classifies that shape; a nonstandard polyhedron below keeps
    // the polyhedron bucket and its side channel).
    const back = await parseMeshFile(marker);
    const hex = back.blocks.find((b) => b.kind === "Elements");
    assert.ok(hex && hex.count === 1 && hex.vtkCellType === 12, "one hexahedron cell");
    const p = back.fields.find((f) => f.variable === "P");
    assert.ok(p && p.values.length === 1 && Math.abs(p.values[0] - 2) < 1e-9, "field row survives");
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test("without the side channel an OpenFOAM export still writes the decomposed tetrahedra", async () => {
  const model = { ...polyhedronModel(), polyhedra: undefined } as MdpaModel;
  const diagnostics: { line: number; message: string }[] = [];
  const { dir, companions } = await writeFoamCase(model, diagnostics);
  try {
    const faces = foamListEntries(foamCompanion(companions, "/faces"));
    assert.equal(faces.length, 20, "the fan's faces");
    assert.ok(faces.every((f) => f.startsWith("3(")), "all triangular");
    assert.ok(!diagnostics.some((d) => /polyhedron blocks/.test(d.message)), "no fold claimed");
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

/** A cut-corner cube: a polyhedron no standard cell type matches, so the
 * OpenFOAM reader buckets it as a polyhedron and the side channel returns. */
function cutCubeModel(): MdpaModel {
  const pts: [number, number, number][] = [
    [0, 0, 0], [1, 0, 0], [1, 1, 0], [0, 1, 0], [0, 0, 1],
    [1, 0, 1], [1, 1, 0.5], [1, 0.5, 1], [0.5, 1, 1], [0, 1, 1],
  ];
  const faces = [
    [1, 2, 3, 4], [5, 6, 8, 9, 10], [1, 2, 6, 5], [2, 3, 7, 8, 6],
    [1, 4, 10, 5], [4, 3, 7, 9, 10], [7, 8, 9],
  ];
  const data: number[] = [];
  const faceOffsets = [0];
  for (const f of faces) {
    for (const n of f) data.push(n - 1);
    faceOffsets.push(data.length);
  }
  const dec = decomposePolyhedronBlock(
    { type: "polyhedron", data: Int32Array.from(data), faceOffsets: Int32Array.from(faceOffsets), cellOffsets: Int32Array.from([0, faces.length]) },
    new Float64Array(pts.flat()),
    3,
    pts.length
  );
  const allPts = [...pts];
  for (let i = 0; i < dec.addedPoints.length; i += 3) allPts.push([dec.addedPoints[i], dec.addedPoints[i + 1], dec.addedPoints[i + 2]]);
  const ntets = dec.tets.length / 4;
  let src = "Begin Nodes\n";
  allPts.forEach((p, i) => {
    src += `${i + 1} ${p[0]} ${p[1]} ${p[2]}\n`;
  });
  src += "End Nodes\nBegin Elements Element3D4N\n";
  for (let t = 0; t < ntets; t++) {
    src += `${t + 1} 1 ${dec.tets[t * 4] + 1} ${dec.tets[t * 4 + 1] + 1} ${dec.tets[t * 4 + 2] + 1} ${dec.tets[t * 4 + 3] + 1}\n`;
  }
  src += "End Elements\nBegin ElementalData P\n";
  for (let t = 0; t < ntets; t++) src += `${t + 1} 42\n`;
  src += "End ElementalData\n";
  const m = parseMdpa(src) as unknown as MdpaModel;
  const fnodes: number[] = [];
  const foff = [0];
  for (const f of faces) {
    fnodes.push(...f);
    foff.push(fnodes.length);
  }
  return {
    ...m,
    polyhedra: {
      count: 1,
      nodes: Int32Array.from(fnodes),
      faceOffsets: Int32Array.from(foff),
      cellOffsets: Int32Array.from([0, faces.length]),
      childOffsets: Int32Array.from([0, ntets]),
      childIds: Int32Array.from(Array.from({ length: ntets }, (_, i) => i + 1)),
      apexNodeIds: Int32Array.from(dec.addedParents.map((_, i) => pts.length + i + 1)),
    },
  } as MdpaModel;
}

test("a nonstandard polyhedron round-trips through .foam with faces and side channel intact", async () => {
  const model = cutCubeModel();
  const expected = canonFaces(model.polyhedra!);
  const { dir, marker, companions } = await writeFoamCase(model);
  try {
    const faces = foamListEntries(foamCompanion(companions, "/faces"));
    assert.deepEqual(
      faces.map((f) => Number(f.slice(0, f.indexOf("(")))).sort((a, b) => a - b),
      [3, 4, 4, 4, 5, 5, 5],
      "the cell's own seven faces: one triangle, three quads, three pentagons"
    );
    assert.match(foamCompanion(companions, "0/P"), /nonuniform List<scalar>\n1\n\(\n42\n\)/, "one row for the one cell");
    const back = await parseMeshFile(marker);
    assert.ok(back.polyhedra && back.polyhedra.count === 1, "side channel restored");
    assert.equal(canonFaces(back.polyhedra), expected, "faces intact");
    const p = back.fields.find((f) => f.variable === "P");
    assert.ok(p && p.values.length > 1 && p.values.every((v) => Math.abs(v - 42) < 1e-9), "field value on every decomposed child");
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

const MIXED_SRC = `Begin Nodes
1 0 0 0
2 1 0 0
3 1 1 0
4 0 1 0
5 0 0 1
6 1 0 1
7 1 1 1
8 0 1 1
9 0.5 0.5 0.5
10 2 0 0
11 2 1 0
12 2 0 1
End Nodes
Begin Elements Element3D4N
1 1 9 1 2 6
2 1 9 2 7 6
3 1 9 7 3 2
4 1 9 3 4 8
5 1 9 4 1 5
6 1 9 5 8 4
7 1 10 11 12 2
End Elements
Begin ElementalData P
1 10
2 10
3 10
4 10
5 10
6 10
7 99
End ElementalData
`;

function mixedModel(): MdpaModel {
  const m = polyhedronModel();
  const parsed = parseMdpa(MIXED_SRC) as unknown as MdpaModel;
  void m;
  return {
    ...parsed,
    polyhedra: polyhedronModel().polyhedra,
  } as MdpaModel;
}

test("a mixed polyhedron + tetrahedron .foam export writes two cells in writer order", async () => {
  const { dir, companions } = await writeFoamCase(mixedModel());
  try {
    const faces = foamListEntries(foamCompanion(companions, "/faces"));
    assert.equal(faces.length, 10, "6 polyhedron faces + 4 tetrahedron faces");
    assert.deepEqual([...new Set(foamListEntries(foamCompanion(companions, "/owner")))].sort(), ["0", "1"], "two cells");
    // The polyhedron block is emitted first (its representative is the
    // block's first cell), so its row leads.
    assert.match(foamCompanion(companions, "0/P"), /nonuniform List<scalar>\n2\n\(\n10\n99\n\)/);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }

  // Own tetrahedron first in the block: the rectangular block leads, and the
  // field rows follow that order (99 before the polyhedron's 10).
  const firstSrc = MIXED_SRC.replace(
    "1 1 9 1 2 6\n2 1 9 2 7 6\n3 1 9 7 3 2\n4 1 9 3 4 8\n5 1 9 4 1 5\n6 1 9 5 8 4\n7 1 10 11 12 2",
    "1 1 10 11 12 2\n2 1 9 1 2 6\n3 1 9 2 7 6\n4 1 9 7 3 2\n5 1 9 3 4 8\n6 1 9 4 1 5\n7 1 9 5 8 4"
  ).replace("1 10\n2 10\n3 10\n4 10\n5 10\n6 10\n7 99", "1 99\n2 10\n3 10\n4 10\n5 10\n6 10\n7 10");
  const base = polyhedronModel().polyhedra!;
  const first = {
    ...(parseMdpa(firstSrc) as unknown as MdpaModel),
    polyhedra: { ...base, childIds: Int32Array.from([2, 3, 4, 5, 6, 7]) },
  } as MdpaModel;
  const second = await writeFoamCase(first);
  try {
    assert.match(foamCompanion(second.companions, "0/P"), /nonuniform List<scalar>\n2\n\(\n99\n10\n\)/, "tetrahedron row first");
  } finally {
    fs.rmSync(second.dir, { recursive: true, force: true });
  }
});

test("edited children fold to the volume-weighted mean in the .foam field file, diagnosed once", async () => {
  const m = editedModel();
  const expected = expectedMean(m, [0, 12, 2, 2, 2, 2]);
  const diagnostics: { line: number; message: string }[] = [];
  const { dir, companions } = await writeFoamCase(m, diagnostics);
  try {
    const text = foamCompanion(companions, "0/P");
    const row = /nonuniform List<scalar>\n1\n\(\n([0-9.]+)\n\)/.exec(text);
    assert.ok(row, `one folded row in:\n${text}`);
    assert.ok(Math.abs(Number(row[1]) - expected) < 1e-6, `row ${row[1]} want ${expected}`);
    const disagreements = diagnostics.filter((d) => /volume-weighted mean/.test(d.message));
    assert.equal(disagreements.length, 1, `diagnosed once, not per writer: ${JSON.stringify(diagnostics)}`);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

const ZONE_SRC = `Begin Nodes
1 0 0 0
2 1 0 0
3 1 1 0
4 0 1 0
5 0 0 1
6 1 0 1
7 1 1 1
8 0 1 1
9 0.5 0.5 0.5
10 2 0 0
11 2 1 0
12 2 1 1
13 2 0 1
14 1.5 0.5 0.5
End Nodes
Begin Elements Element3D4N
1 1 9 1 2 6
2 1 9 2 7 6
3 1 9 7 3 2
4 1 9 3 4 8
5 1 9 4 1 5
6 1 9 5 8 4
7 1 14 2 10 13
8 1 14 10 11 12
9 1 14 11 3 7
10 1 14 3 4 8
11 1 14 4 1 5
12 1 14 5 8 12
13 1 14 12 13 5
End Elements
Begin Conditions SurfaceCondition3D4N
1 2 1 2 6 5
2 2 2 3 7 6
End Conditions
Begin SubModelPart patch1
  Begin SubModelPartConditions
   1 1
  End SubModelPartConditions
End SubModelPart
Begin SubModelPart iface
  Begin SubModelPartConditions
   2 2
  End SubModelPartConditions
End SubModelPart
Begin ElementalData P
1 10
2 10
3 10
4 10
5 10
6 10
7 20
8 20
9 20
10 20
11 20
12 20
13 20
End ElementalData
`;

test("patch recovery and face zones match folded polyhedron faces", async () => {
  const facesA = [[1, 4, 3, 2], [5, 6, 7, 8], [1, 2, 6, 5], [2, 3, 7, 6], [3, 4, 8, 7], [4, 1, 5, 8]];
  const facesB = [[2, 10, 11, 3], [6, 13, 12, 7], [2, 10, 13, 6], [3, 11, 12, 7], [2, 3, 7, 6], [10, 11, 12, 13]];
  const nodes: number[] = [];
  const faceOffsets = [0];
  const cellOffsets = [0];
  for (const faces of [facesA, facesB]) {
    for (const f of faces) {
      nodes.push(...f);
      faceOffsets.push(nodes.length);
    }
    cellOffsets.push(faceOffsets.length - 1);
  }
  const m = parseMdpa(ZONE_SRC) as unknown as MdpaModel;
  const model: MdpaModel = {
    ...m,
    polyhedra: {
      count: 2,
      nodes: Int32Array.from(nodes),
      faceOffsets: Int32Array.from(faceOffsets),
      cellOffsets: Int32Array.from(cellOffsets),
      childOffsets: Int32Array.from([0, 6, 13]),
      childIds: Int32Array.from(Array.from({ length: 13 }, (_, i) => i + 1)),
      apexNodeIds: Int32Array.from([9, 14]),
    },
  } as MdpaModel;
  const diagnostics: { line: number; message: string }[] = [];
  const { dir, companions } = await writeFoamCase(model, diagnostics);
  try {
    assert.match(foamCompanion(companions, "/boundary"), /\s+patch1\n/, "boundary patch recovered by face match");
    assert.match(foamCompanion(companions, "/faceZones"), /\niface\n/, "interior shared face zoned");
    assert.match(foamCompanion(companions, "0/P"), /nonuniform List<scalar>\n2\n\(\n10\n20\n\)/, "one row per polyhedron");
    assert.ok(!diagnostics.some((d) => /zone detection needs volume cells|match no volume face/.test(d.message)), JSON.stringify(diagnostics));
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

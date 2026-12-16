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

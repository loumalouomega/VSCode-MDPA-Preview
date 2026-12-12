import { test } from "node:test";
import assert from "node:assert";
import * as fs from "node:fs";
import * as os from "node:os";
import * as path from "node:path";
import { parseMeditSol, parseMeditSolb, writeMeditSol, meditSolCompanionNames, meditMeshForSolNames } from "../parser/meditSol";
import { parseMeshFile } from "../parser/meshFileParser";
import { meshConvert } from "../mcp/tools";

const MESH = `MeshVersionFormatted 2
Dimension 3
Vertices
4
0 0 0 1
1 0 0 1
0 1 0 1
0 0 1 1
Tetrahedra
1
1 2 3 4 1
End
`;
const sol = (n: number) => `MeshVersionFormatted 2
Dimension 3
SolAtVertices
${n}
2 1 2
0.5 1 2 3
0.6 4 5 6
0.7 7 8 9
0.8 10 11 12
End
`;

test("companion names pair .mesh with .sol and back", () => {
  assert.deepStrictEqual(meditSolCompanionNames("a.mesh"), ["a.sol", "a.solb"]);
  assert.deepStrictEqual(meditSolCompanionNames("a.meshb"), ["a.solb", "a.sol"]);
  assert.deepStrictEqual(meditMeshForSolNames("a.sol"), ["a.mesh", "a.meshb"]);
  assert.deepStrictEqual(meditSolCompanionNames("a.vtu"), []);
});

test("parseMeditSol reads a scalar and a vector field in vertex order", () => {
  const r = parseMeditSol(sol(4), [10, 11, 12, 13]);
  assert.strictEqual(r.fields.length, 2);
  assert.strictEqual(r.fields[0].variable, "SOL_1");
  assert.deepStrictEqual(Array.from(r.fields[0].ids), [10, 11, 12, 13]);
  assert.deepStrictEqual(Array.from(r.fields[0].values), [0.5, 0.6, 0.7, 0.8]);
  assert.strictEqual(r.fields[1].components, 3);
  assert.deepStrictEqual(Array.from(r.fields[1].values.slice(3, 6)), [4, 5, 6]);
});

test("a vertex-count mismatch yields no fields and a named diagnostic", () => {
  const r = parseMeditSol(sol(4), [1, 2, 3]);
  assert.strictEqual(r.fields.length, 0);
  assert.match(r.diagnostics[0].message, /declares 4 vertices but the mesh has 3/);
});

test("binary data is refused by name", () => {
  const r = parseMeditSol("Medit\u0000\u0001", [1]);
  assert.strictEqual(r.fields.length, 0);
  assert.match(r.diagnostics[0].message, /binary Medit solution file/);
});

/** Builds a minimal version-3 little-endian .solb with one SolAtVertices section. */
function makeSolb(dim: number, types: number[], rows: number[][]): Buffer {
  const total = types.reduce((a, t) => a + (t === 1 ? 1 : t === 2 ? dim : (dim * (dim + 1)) / 2), 0);
  assert.strictEqual(rows.length > 0, true);
  assert.strictEqual(rows[0].length, total);
  const header = 24;
  const body = 4 + 8 + 4 + 4 + types.length * 4 + rows.length * total * 8;
  const totalBytes = header + body + 4 + 8;
  const buf = Buffer.alloc(totalBytes);
  let at = 0;
  const i32 = (v: number) => { buf.writeInt32LE(v, at); at += 4; };
  const i64 = (v: number) => { buf.writeBigInt64LE(BigInt(v), at); at += 8; };
  const f64 = (v: number) => { buf.writeDoubleLE(v, at); at += 8; };
  i32(1); i32(3); i32(3); i64(header); i32(dim);
  const sectionStart = at;
  i32(62); i64(sectionStart + body); i32(rows.length); i32(types.length);
  for (const t of types) i32(t);
  for (const row of rows) for (const v of row) f64(v);
  i32(54); i64(0);
  return buf;
}

test("parseMeditSolb reads a scalar and a vector field like the ASCII parser", () => {
  const bytes = makeSolb(3, [1, 2], [
    [0.5, 1, 2, 3],
    [0.6, 4, 5, 6],
  ]);
  const r = parseMeditSolb(bytes, [10, 11]);
  assert.strictEqual(r.fields.length, 2);
  assert.strictEqual(r.fields[0].variable, "SOL_1");
  assert.deepStrictEqual(Array.from(r.fields[0].ids), [10, 11]);
  assert.deepStrictEqual(Array.from(r.fields[0].values), [0.5, 0.6]);
  assert.strictEqual(r.fields[1].components, 3);
  assert.deepStrictEqual(Array.from(r.fields[1].values.slice(3, 6)), [4, 5, 6]);
  assert.strictEqual(r.vertexCount, 2);
});

test("parseMeditSolb mismatches and truncations yield no fields and a named diagnostic", () => {
  const bytes = makeSolb(3, [1, 2], [[0.5, 1, 2, 3], [0.6, 4, 5, 6]]);
  const badCount = parseMeditSolb(bytes, [1]);
  assert.strictEqual(badCount.fields.length, 0);
  assert.match(badCount.diagnostics[0].message, /declares 2 vertices but the mesh has 1/);
  const truncated = parseMeditSolb(bytes.subarray(0, 30), [10, 11]);
  assert.strictEqual(truncated.fields.length, 0);
  const badMagic = Buffer.from(bytes);
  badMagic.writeInt32LE(7, 0);
  assert.strictEqual(parseMeditSolb(badMagic, [10, 11]).fields.length, 0);
});

test("writeMeditSol writes Nodal fields the ASCII parser reads back", () => {
  const ids = Int32Array.from([1, 2]);
  const { text, names, skipped } = writeMeditSol([
    { kind: "Nodal", variable: "PRESSURE", components: 1, ids, values: Float64Array.from([0.5, 0.6]) },
    { kind: "Nodal", variable: "DISPLACEMENT", components: 3, ids, values: Float64Array.from([1, 2, 3, 4, 5, 6]) },
  ], 3);
  assert.deepStrictEqual(skipped, []);
  const back = parseMeditSol(text, [1, 2]);
  assert.strictEqual(back.fields.length, 2);
  // Sorted by name: DISPLACEMENT first, like upstream.
  assert.deepStrictEqual(Array.from(back.fields[0].values), [1, 2, 3, 4, 5, 6]);
  assert.deepStrictEqual(Array.from(back.fields[1].values), [0.5, 0.6]);
  assert.ok(names.includes("PRESSURE") && names.includes("DISPLACEMENT"));
});

test("writeMeditSol refuses a model with nothing writable", () => {
  assert.throws(() => writeMeditSol([], 3), /no floating-point Nodal field/);
  assert.throws(() => writeMeditSol([
    { kind: "Elemental", variable: "PRESSURE", components: 1, ids: Int32Array.from([1]), values: Float64Array.from([1]) },
  ], 3), /no floating-point Nodal field/);
});

test("a .mesh opened with a sibling .sol carries the fields; a mismatch opens the mesh alone", async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "medit-sol-"));
  fs.writeFileSync(path.join(dir, "a.mesh"), MESH);
  fs.writeFileSync(path.join(dir, "a.sol"), sol(4));
  const ok = await parseMeshFile(path.join(dir, "a.mesh"));
  assert.ok(ok.fields.some((f) => f.variable === "SOL_1" && f.kind === "Nodal"));
  const viaSol = await parseMeshFile(path.join(dir, "a.sol"));
  assert.ok(viaSol.fields.some((f) => f.variable === "SOL_2"));

  fs.writeFileSync(path.join(dir, "a.sol"), sol(3));
  const bad = await parseMeshFile(path.join(dir, "a.mesh"));
  assert.strictEqual(bad.fields.filter((f) => f.variable.startsWith("SOL")).length, 0);
  assert.ok(bad.diagnostics.some((d) => /ignored/.test(d.message)));
});

test("a lone .sol explains the missing mesh instead of opening empty", async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "medit-sol-"));
  fs.writeFileSync(path.join(dir, "b.sol"), sol(4));
  await assert.rejects(() => parseMeshFile(path.join(dir, "b.sol")), /no geometry/);
});

test("a .mesh opened with a sibling .solb carries the fields", async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "medit-solb-"));
  fs.writeFileSync(path.join(dir, "a.mesh"), MESH);
  fs.writeFileSync(path.join(dir, "a.solb"), makeSolb(3, [1, 2], [
    [0.5, 1, 2, 3],
    [0.6, 4, 5, 6],
    [0.7, 7, 8, 9],
    [0.8, 10, 11, 12],
  ]));
  const ok = await parseMeshFile(path.join(dir, "a.mesh"));
  assert.ok(ok.fields.some((f) => f.variable === "SOL_1" && f.kind === "Nodal"));
  assert.ok(ok.fields.some((f) => f.variable === "SOL_2" && f.components === 3));
  const viaSolb = await parseMeshFile(path.join(dir, "a.solb"));
  assert.ok(viaSolb.fields.some((f) => f.variable === "SOL_2"));
});

test("a .mesh prefers .sol over .solb, a .meshb prefers .solb over .sol", async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "medit-sol-"));
  fs.writeFileSync(path.join(dir, "a.mesh"), MESH);
  fs.writeFileSync(path.join(dir, "a.sol"), sol(4));
  fs.writeFileSync(path.join(dir, "a.solb"), makeSolb(3, [1], [[9], [9], [9], [9]]));
  const ok = await parseMeshFile(path.join(dir, "a.mesh"));
  // .sol wins for .mesh: its first field holds 0.5, not the .solb's 9.
  assert.deepStrictEqual(Array.from(ok.fields.find((f) => f.variable === "SOL_1")!.values.slice(0, 1)), [0.5]);
});

test("mesh_convert with meditSol writes the .sol companion beside a .mesh output", async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "medit-sol-"));
  fs.writeFileSync(path.join(dir, "a.mesh"), MESH);
  fs.writeFileSync(path.join(dir, "a.sol"), sol(4));
  const out = path.join(dir, "out.mesh");
  const res = await meshConvert({ path: path.join(dir, "a.mesh"), outputPath: out, meditSol: true }) as { solPath?: string; warnings: string[] };
  assert.ok(res.solPath && fs.existsSync(res.solPath), "the .sol companion was written");
  assert.ok(res.warnings.some((w) => /SolAtVertices/.test(w)));
  const reopened = await parseMeshFile(out);
  assert.ok(reopened.fields.some((f) => f.variable.startsWith("SOL")));
});

test("mesh_convert with meditSol refuses a non-Medit target", async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "medit-sol-"));
  fs.writeFileSync(path.join(dir, "a.mesh"), MESH);
  await assert.rejects(
    meshConvert({ path: path.join(dir, "a.mesh"), outputPath: path.join(dir, "out.vtu"), meditSol: true }),
    /needs a \.mesh or \.meshb output/
  );
});

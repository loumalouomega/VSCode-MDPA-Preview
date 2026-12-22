/**
 * OpenFOAM Lagrangian clouds (roadmap item 115) over the real meshio++ reader,
 * with hand-written ASCII cloud files.
 */
import assert from "node:assert/strict";
import * as fs from "node:fs";
import * as os from "node:os";
import * as path from "node:path";
import test from "node:test";

import { meshInfo } from "../mcp/tools";
import { parseMeshFile, readMeshTimeSteps, statMeshSource } from "../parser/meshFileParser";
import { listOpenFoamClouds } from "../parser/openfoamCloud";
import { sphereStats } from "../parser/sphereElements";

const header = (cls: string, object: string) => `FoamFile\n{\n    version 2.0;\n    format ascii;\n    class ${cls};\n    object ${object};\n}\n`;
const list = (rows: string[]) => `${rows.length}\n(\n${rows.join("\n")}\n)\n`;

function writeCloud(caseDir: string, time: string, n: number, gz = false): void {
  const dir = path.join(caseDir, time, "lagrangian", "kinematicCloud");
  fs.mkdirSync(dir, { recursive: true });
  const rows = Array.from({ length: n }, (_, i) => i);
  const write = (name: string, cls: string, body: string) => {
    const text = header(cls, name) + body;
    if (gz) fs.writeFileSync(path.join(dir, `${name}.gz`), require("node:zlib").gzipSync(text));
    else fs.writeFileSync(path.join(dir, name), text);
  };
  write("positions", "Cloud<passiveParticle>", list(rows.map((i) => `(${i} 0 0) 0`)));
  write("d", "scalarField", list(rows.map((i) => String(0.002 * (i + 1)))));
  write("U", "vectorField", list(rows.map(() => "(0 1 0)")));
  write("T", "scalarField", `${n}{300}\n`);
}

function makeCase(): string {
  const caseDir = fs.mkdtempSync(path.join(os.tmpdir(), "foamcloud-"));
  writeCloud(caseDir, "0.5", 3);
  writeCloud(caseDir, "1", 5, true);
  fs.mkdirSync(path.join(caseDir, "2"));
  fs.writeFileSync(path.join(caseDir, "case.foam"), "");
  return caseDir;
}

test("clouds are listed, stepped through time and read with a radius", async () => {
  const caseDir = makeCase();
  assert.deepEqual(listOpenFoamClouds(caseDir), [{ name: "kinematicCloud", times: ["0.5", "1"] }]);
  const marker = path.join(caseDir, "kinematicCloud.foamcloud");
  fs.writeFileSync(marker, "");
  assert.deepEqual(await readMeshTimeSteps(marker), [0.5, 1]);
  const first = await parseMeshFile(marker);
  assert.equal(first.nodeCount, 3);
  assert.deepEqual(Array.from(first.coords.subarray(3, 6)), [1, 0, 0]);
  const names = first.fields.map((f) => f.variable).sort();
  assert.deepEqual(names, ["RADIUS", "U", "d"]);
  const radius = first.fields.find((f) => f.variable === "RADIUS")!;
  assert.ok(Math.abs(radius.values[2] - 0.003) < 1e-12);
  assert.ok(first.diagnostics.some((d) => /T not read/.test(d.message)), JSON.stringify(first.diagnostics));
  assert.equal(sphereStats(first).cells, 3);
  const second = await parseMeshFile(marker, undefined, { timeStep: 1 });
  assert.equal(second.nodeCount, 5);
  await assert.rejects(parseMeshFile(marker, undefined, { timeStep: 2 }), /out of range/);
  await assert.rejects(parseMeshFile(path.join(caseDir, "sprayCloud.foamcloud")), /kinematicCloud/);
  const stamp = await statMeshSource(marker);
  assert.ok(stamp.bytes > 0 && stamp.stamp.includes("0.5/positions"));
});

test("mesh_info lists the clouds of a case and reads one", async () => {
  const caseDir = fs.mkdtempSync(path.join(os.tmpdir(), "foamcloud-case-"));
  fs.cpSync(path.join(__dirname, "..", "..", "src", "test", "fixtures", "openfoam-inplace", "case"), caseDir, { recursive: true });
  writeCloud(caseDir, "0.5", 3);
  writeCloud(caseDir, "1", 5);
  const foam = fs.readdirSync(caseDir).find((n) => n.endsWith(".foam"))!;
  const marker = path.join(caseDir, "kinematicCloud.foamcloud");
  const listed = (await meshInfo({ path: path.join(caseDir, foam) })) as { nodeCount: number; lagrangianClouds: { name: string; path: string }[] };
  assert.deepEqual(listed.lagrangianClouds.map((c) => c.path), [marker]);
  // The Eulerian mesh is unchanged by the cloud beside it.
  assert.equal(listed.nodeCount, 12);
  fs.writeFileSync(marker, "");
  const info = (await meshInfo({ path: marker })) as { nodeCount: number; timeValues: number[] };
  assert.equal(info.nodeCount, 3);
  assert.deepEqual(info.timeValues, [0.5, 1]);
});

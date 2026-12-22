#!/usr/bin/env node
/**
 * Time-series scans on 1, 2 and 4 threads (src/seriesStepPool.ts), start-up of the
 * threads included. Fails if a parallel scan returns anything but the serial result.
 *
 * Usage (after npm run build:tests):
 *   node scripts/bench/parallel-bench.mjs [--n 45] [--files 16] [--format ascii,zlib] [--file mesh.vtu]
 * --n is the grid size: 6 n^3 tetrahedra per file. --file scans copies of a given mesh instead.
 */
import { createRequire } from "node:module";
import { deflateSync } from "node:zlib";
import * as fs from "node:fs";
import * as os from "node:os";
import * as path from "node:path";
import { fileURLToPath } from "node:url";

const require = createRequire(import.meta.url);
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const load = (p) => require(path.join(root, "out", p));
const arg = (name, dflt) => { const i = process.argv.indexOf(`--${name}`); return i < 0 ? dflt : process.argv[i + 1]; };

const n = Number(arg("n", 45));
const count = Number(arg("files", 16));
const { runSeriesScan, stepsForSource, serializeGroup } = load("seriesScanJob.js");
const { poolSeriesSteps, planForScan } = load("seriesStepPool.js");
const { groupVtkFiles } = load("parser/vtkFileGroup.js");

function grid() {
  const s = n + 1, id = (i, j, k) => i + s * (j + s * k);
  const xyz = new Float32Array(3 * s ** 3), p = new Float64Array(s ** 3), conn = new Int32Array(24 * n ** 3);
  for (let k = 0, q = 0; k < s; k++) for (let j = 0; j < s; j++) for (let i = 0; i < s; i++, q++) {
    xyz.set([i / n, j / n, k / n], 3 * q);
    p[q] = Math.sin(i * 0.3) * Math.cos(j * 0.2) + k / 7;
  }
  const paths = [[1, 3], [1, 5], [2, 3], [2, 6], [4, 5], [4, 6]];
  let c = 0;
  for (let k = 0; k < n; k++) for (let j = 0; j < n; j++) for (let i = 0; i < n; i++)
    for (const [a, b] of paths) for (const v of [0, a, b, 7]) conn[c++] = id(i + (v & 1), j + ((v >> 1) & 1), k + (v >> 2));
  return { xyz, p, conn, cells: 6 * n ** 3 };
}

function vtu(format) {
  const g = grid();
  const off = Int32Array.from({ length: g.cells }, (_, i) => 4 * (i + 1)), types = new Uint8Array(g.cells).fill(10);
  const b64 = (a) => {
    const raw = Buffer.from(a.buffer, a.byteOffset, a.byteLength), block = 32768, parts = [];
    for (let i = 0; i < raw.length; i += block) parts.push(deflateSync(raw.subarray(i, i + block), { level: 1 }));
    const head = Uint32Array.from([parts.length, block, raw.length % block, ...parts.map((x) => x.length)]);
    return Buffer.from(head.buffer).toString("base64") + Buffer.concat(parts).toString("base64");
  };
  const arr = (type, name, comps, a) =>
    `<DataArray type="${type}" Name="${name}" NumberOfComponents="${comps}" format="${format === "zlib" ? "binary" : "ascii"}">${format === "zlib" ? b64(a) : a.join(" ")}</DataArray>`;
  return `<VTKFile type="UnstructuredGrid" version="1.0" byte_order="LittleEndian" header_type="UInt32"${format === "zlib" ? ' compressor="vtkZLibDataCompressor"' : ""}><UnstructuredGrid><Piece NumberOfPoints="${g.p.length}" NumberOfCells="${g.cells}"><PointData>${arr("Float64", "PRESSURE", 1, g.p)}</PointData><Points>${arr("Float32", "Points", 3, g.xyz)}</Points><Cells>${arr("Int32", "connectivity", 1, g.conn)}${arr("Int32", "offsets", 1, off)}${arr("UInt8", "types", 1, types)}</Cells></Piece></UnstructuredGrid></VTKFile>`;
}

const scan = { kind: "stats", spec: { kind: "Nodal", variable: "PRESSURE" } };
let failed = false;
for (const format of arg("file") ? ["given"] : arg("format", "ascii,zlib").split(",")) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "bench-series-"));
  try {
    const first = path.join(dir, "Mesh_0_1.vtu");
    if (format === "given") fs.copyFileSync(arg("file"), first);
    else fs.writeFileSync(first, vtu(format));
    for (let i = 2; i <= count; i++) fs.linkSync(first, path.join(dir, `Mesh_0_${i}.vtu`));
    const group = groupVtkFiles(fs.readdirSync(dir), [".vtu"])[0];
    const source = { kind: "group", group: serializeGroup(group), dir, rank: 0 };
    let base, want;
    for (const workers of [1, 2, 4]) {
      let peak = 0;
      const watch = setInterval(() => { peak = Math.max(peak, process.memoryUsage().rss); }, 25);
      const t = performance.now();
      const pooled = poolSeriesSteps(source, stepsForSource(source), { plan: planForScan(scan), workers, minBytes: 0 });
      const got = JSON.stringify(await runSeriesScan(pooled.steps, scan));
      pooled.close();
      const ms = performance.now() - t;
      clearInterval(watch);
      base ??= ms;
      want ??= got;
      if (got !== want) failed = true;
      console.log(`${format} ${(fs.statSync(first).size / 1e6).toFixed(0)} MB x ${count}  threads ${workers}  ${ms.toFixed(0)} ms  ${(base / ms).toFixed(2)}x  rss ${(peak / 1e6).toFixed(0)} MB  ${got === want ? "same" : "DIFFERENT"}`);
    }
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
}
process.exit(failed ? 1 : 0);

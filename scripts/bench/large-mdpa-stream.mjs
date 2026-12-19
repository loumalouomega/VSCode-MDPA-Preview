#!/usr/bin/env node
/**
 * Block-wise MDPA preview benchmark (roadmap item 2): a synthetic hexahedral
 * block of at least 10 M cells is streamed through the bounded-memory
 * block-wise reader (`streamMdpaPreview`) and its sampled geometry is fed to
 * the real LOD decimator. Peak RSS is measured in a fresh child process so
 * fixture generation and the parent never contaminate the number.
 *
 *   npm run compile && npm run build:tests
 *   node scripts/bench/large-mdpa-stream.mjs [--n 216] [--max-cells 12000] [--max-nodes 60000] [--json out.json] [--check] [--env "label"]
 *
 * `--n 216` is 216³ = 10,077,696 hexahedra (>= 10 M cells). Node-level local
 * measurement only: NOT a desktop VS Code or Remote-SSH budget. The generated
 * fixture is ~0.9 GB and is removed unless `--keep-fixture <path>` is passed;
 * pass `--fixture <path>` to reuse an existing one. Deliberately not part of
 * `npm test`.
 */
import { spawnSync } from "node:child_process";
import * as fs from "node:fs";
import * as os from "node:os";
import * as path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { DEFAULT_BUDGETS, judgeStreamMesh } from "./largeMeshStats.mjs";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..");
const args = process.argv.slice(2);
const flag = (n) => args.includes(`--${n}`);
const opt = (n, d) => {
  const i = args.indexOf(`--${n}`);
  return i >= 0 && args[i + 1] !== undefined ? args[i + 1] : d;
};

function requireCompiled() {
  const needed = ["out/parser/mdpaBlockReader.js", "out/parser/lodSurface.js"];
  for (const rel of needed) {
    if (!fs.existsSync(path.join(root, rel))) {
      console.error(`Missing compiled output ${rel}: run \`npm run compile && npm run build:tests\` first.`);
      process.exit(2);
    }
  }
}

function idx(i, j, k, n) {
  return i + j * (n + 1) + k * (n + 1) * (n + 1) + 1;
}

/** Writes an n³ hexahedral block as MDPA text without retaining a model in memory. */
function generateFixture(file, n) {
  const fd = fs.openSync(file, "w");
  const writeChunk = (lines) => fs.writeSync(fd, lines.join(""));
  try {
    writeChunk(["Begin Nodes\n"]);
    let lines = [];
    const n1 = n + 1;
    for (let k = 0; k < n1; k++) {
      for (let j = 0; j < n1; j++) {
        for (let i = 0; i < n1; i++) {
          lines.push(`${idx(i, j, k, n)} ${i} ${j} ${k}\n`);
        }
        if (lines.length >= 50_000) {
          writeChunk(lines);
          lines = [];
        }
      }
    }
    lines.push("End Nodes\nBegin Elements Element3D8N\n");
    let c = 1;
    for (let k = 0; k < n; k++) {
      for (let j = 0; j < n; j++) {
        for (let i = 0; i < n; i++, c++) {
          const q = [
            idx(i, j, k, n),
            idx(i + 1, j, k, n),
            idx(i + 1, j + 1, k, n),
            idx(i, j + 1, k, n),
            idx(i, j, k + 1, n),
            idx(i + 1, j, k + 1, n),
            idx(i + 1, j + 1, k + 1, n),
            idx(i, j + 1, k + 1, n),
          ];
          lines.push(`${c} 0 ${q[0]} ${q[1]} ${q[2]} ${q[3]} ${q[4]} ${q[5]} ${q[6]} ${q[7]}\n`);
        }
        if (lines.length >= 50_000) {
          writeChunk(lines);
          lines = [];
        }
      }
    }
    lines.push("End Elements\n");
    writeChunk(lines);
  } finally {
    fs.closeSync(fd);
  }
}

async function measureChild() {
  requireCompiled();
  const fixture = opt("fixture");
  const maxCells = Number(opt("max-cells", 12_000));
  const maxNodes = Number(opt("max-nodes", 60_000));
  const { streamMdpaPreview } = await import(pathToFileURL(path.join(root, "out/parser/mdpaBlockReader.js")).href);
  const { lodSurface } = await import(pathToFileURL(path.join(root, "out/parser/lodSurface.js")).href);
  const t0 = performance.now();
  const sample = await streamMdpaPreview(fixture, {
    maxSampleCells: maxCells,
    maxSampleNodes: maxNodes,
  });
  const streamMs = performance.now() - t0;
  let lodMs = 0;
  let lod = undefined;
  let lodError = undefined;
  if (sample.model) {
    const t1 = performance.now();
    try {
      lod = await lodSurface(sample.model);
    } catch (err) {
      lodError = err instanceof Error ? err.message : String(err);
    }
    lodMs = performance.now() - t1;
  }
  const result = {
    fileSize: sample.fileSize,
    totalNodes: sample.totalNodes,
    totalCells: sample.totalCells,
    sampledNodes: sample.sampledNodes,
    sampledCells: sample.sampledCells,
    truncated: sample.truncated,
    visits: sample.visits.length,
    streamMs,
    lodMs,
    lod: lod
      ? { sourceFaces: lod.sourceFaces, keptFaces: lod.keptFaces, points: lod.points.length / 3, triangles: lod.triangles.length / 3 }
      : undefined,
    lodError,
    peakRssMb: process.resourceUsage().maxRSS / 1024,
  };
  process.stdout.write(JSON.stringify(result));
}

async function main() {
  if (flag("measure")) {
    await measureChild();
    return;
  }
  requireCompiled();
  const N = Number(opt("n", 216));
  const cells = N ** 3;
  const expectedNodes = (N + 1) ** 3;
  if (!Number.isInteger(N) || N <= 0) {
    console.error("--n must be a positive integer");
    process.exit(2);
  }
  const fixtureOpt = opt("fixture");
  const keepPath = opt("keep-fixture");
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "mdpa-stream-bench-"));
  const fixture = fixtureOpt ? path.resolve(fixtureOpt) : keepPath ? path.resolve(keepPath) : path.join(tmpDir, `hex-${N}.mdpa`);
  let generated = false;
  try {
    if (!fs.existsSync(fixture)) {
      const t0 = performance.now();
      generateFixture(fixture, N);
      const sec = (performance.now() - t0) / 1000;
      generated = true;
      console.log(`generated ${cells.toLocaleString("en-US")} cells / ${expectedNodes.toLocaleString("en-US")} nodes in ${(fs.statSync(fixture).size / 1048576).toFixed(1)} MB (${sec.toFixed(1)} s)`);
    }
    const reps = Math.max(1, Number(opt("reps", 3)));
    const runs = [];
    for (let rep = 0; rep < reps; rep++) {
      const child = spawnSync(
        process.execPath,
        [
          fileURLToPath(import.meta.url),
          "--measure",
          "--fixture",
          fixture,
          "--max-cells",
          opt("max-cells", "12000"),
          "--max-nodes",
          opt("max-nodes", "60000"),
        ],
        { encoding: "utf8", maxBuffer: 16 * 1024 * 1024 }
      );
      if (child.status !== 0) {
        console.error(child.stderr || child.stdout || `measurement child exited ${child.status}`);
        process.exit(child.status ?? 1);
      }
      try {
        runs.push(JSON.parse(child.stdout));
      } catch {
        console.error(`measurement child returned non-JSON output:\n${child.stdout}\n${child.stderr}`);
        process.exit(1);
      }
    }
    const median = (values) => [...values].sort((a, b) => a - b)[Math.floor(values.length / 2)];
    const result = runs[runs.length - 1];
    result.n = N;
    result.fileMb = result.fileSize / 1048576;
    result.env = opt("env", "");
    result.reps = reps;
    result.runPeakRssMb = runs.map((r) => r.peakRssMb);
    result.runStreamMs = runs.map((r) => r.streamMs);
    result.runLodMs = runs.map((r) => r.lodMs);
    result.medianStreamMs = median(result.runStreamMs);
    result.medianLodMs = median(result.runLodMs);
    result.peakRssMb = Math.max(...result.runPeakRssMb);
    const verdict = judgeStreamMesh({
      totalCells: result.totalCells,
      peakRssMb: result.peakRssMb,
      wallMs: result.medianStreamMs,
      extra: { totalCells: result.totalCells, fileMb: result.fileMb, peakRssMb: result.peakRssMb },
    });
    console.log(
      `stream-mesh: ${N}^3 = ${cells.toLocaleString("en-US")} cells, ${expectedNodes.toLocaleString("en-US")} nodes, file ${result.fileMb.toFixed(1)} MB` +
        (result.env ? ` [${result.env}]` : "")
    );
    console.log(
      `  block-wise sample: total ${result.totalCells.toLocaleString("en-US")} cells / ${result.totalNodes.toLocaleString("en-US")} nodes, sampled ${result.sampledCells.toLocaleString("en-US")} cells / ${result.sampledNodes.toLocaleString("en-US")} nodes, ${result.visits} blocks, truncated=${result.truncated}`
    );
    console.log(
      `  wall ${result.medianStreamMs.toFixed(0)} ms (runs ${result.runStreamMs.map((v) => v.toFixed(0)).join(", ")}), ` +
        `LOD ${result.medianLodMs.toFixed(0)} ms (runs ${result.runLodMs.map((v) => v.toFixed(0)).join(", ")})` +
        (result.lod ? ` — ${result.lod.keptFaces} of ${result.lod.sourceFaces} faces, ${result.lod.points} points` : ` (${result.lodError ?? "no sample model"})`) +
        `, peak RSS ${result.peakRssMb.toFixed(0)} MB (runs ${result.runPeakRssMb.map((v) => v.toFixed(0)).join(", ")})`
    );
    console.log(`  [${verdict.verdict}] ${verdict.name}: ${verdict.reason}`);
    if (opt("json")) fs.writeFileSync(opt("json"), JSON.stringify({ ...result, verdict }, null, 2));
    let ok = verdict.verdict === "pass";
    if (result.totalCells !== cells) {
      console.error(`cell count mismatch: measured ${result.totalCells}, expected ${cells}`);
      ok = false;
    }
    if (result.totalNodes !== expectedNodes) {
      console.error(`node count mismatch: measured ${result.totalNodes}, expected ${expectedNodes}`);
      ok = false;
    }
    if (generated && !keepPath) {
      fs.rmSync(fixture, { force: true });
    }
    if (flag("check") && !ok) process.exit(1);
  } finally {
    try {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    } catch {
      /* fixture already removed */
    }
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});

// One fresh process per sample isolates the RSS high-water mark from other
// trials and from esbuild. The timer includes startup and both message copies.
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { serialize } from "node:v8";
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";
import { Worker } from "node:worker_threads";
import { once } from "node:events";

const bridge = `
  const { parentPort } = require("node:worker_threads");
  globalThis.self = { postMessage: value => parentPort.postMessage(value) };
  parentPort.on("message", data => self.onmessage({ data }));
`;

async function sample() {
  const { source, section } = JSON.parse(readFileSync(0, "utf8"));
  const start = performance.now();
  const worker = new Worker(bridge + source, { eval: true });
  try {
    const reply = once(worker, "message");
    worker.postMessage(section);
    const [{ error, analysis }] = await reply;
    const ms = performance.now() - start;
    const peakMiB = process.resourceUsage().maxRSS / 1024;
    if (error) throw Error(error);
    const { points, cells, properties } = analysis;
    // Compare the entire returned mesh, warping and fields outside the sample.
    const digest = createHash("sha256").update(serialize(analysis)).digest("hex");
    console.log(JSON.stringify({ ms, peakMiB, nodes: points.length, cells: cells.length, EA: properties.EA, digest }));
  } finally {
    await worker.terminate();
  }
}

function fixture(composite) {
  const square = r => [[-r, -r], [r, -r], [r, r], [-r, r]];
  const section = {
    version: 1, name: composite ? "Filled tube" : "Thin tube", size: composite ? 1.4 : 1,
    materials: [{ name: "Steel", E: 210000, nu: 0.3, density: 7850 }],
    regions: [{ outline: square(50), holes: [square(45)], material: 0 }],
  };
  if (composite) {
    section.materials.push({ name: "Concrete", E: 33000, nu: 0.2, density: 2500 });
    section.regions.push({ outline: square(45), material: 1 });
  }
  return section;
}

async function benchmark() {
  const runs = Number(process.argv[2] ?? 5);
  assert.ok(Number.isSafeInteger(runs) && runs > 0, "Expected a positive sample count");
  const { build } = await import("esbuild");
  const require = createRequire(import.meta.url);
  const bytes = readFileSync(require.resolve("kkss-common/common.wasm"), "base64");
  const result = await build({
    entryPoints: ["webview/sectionWorker.ts"],
    define: { __KKSS_COMMON_WASM__: JSON.stringify(bytes), "import.meta.url": "undefined" },
    bundle: true, write: false, format: "iife", platform: "browser", target: "es2021", minify: true,
  });
  const source = result.outputFiles[0].text;
  console.log(process.version, process.platform, process.arch);
  for (const composite of [false, true]) {
    const section = fixture(composite);
    const samples = [];
    for (let i = 0; i < runs; i++) {
      const row = JSON.parse(execFileSync(process.execPath, [fileURLToPath(import.meta.url), "--sample"], {
        input: JSON.stringify({ section, source }), encoding: "utf8", timeout: 120000,
      }));
      const expectedEA = 1900 * 210000 + (composite ? 8100 * 33000 : 0);
      assert.ok(Math.abs(row.EA / expectedEA - 1) < 1e-9);
      assert.equal(row.cells >= 10000, composite);
      if (i) assert.equal(row.digest, samples[0].digest);
      samples.push(row);
    }
    const times = samples.map(s => s.ms).sort((a, b) => a - b);
    const { nodes, cells, digest } = samples[0];
    console.log(JSON.stringify({ name: section.name, nodes, cells, runs,
      medianMs: (times[Math.floor((runs - 1) / 2)] + times[Math.floor(runs / 2)]) / 2,
      peakMiB: Math.max(...samples.map(s => s.peakMiB)), times, digest }));
  }
}

if (process.argv[2] === "--sample") await sample();
else await benchmark();

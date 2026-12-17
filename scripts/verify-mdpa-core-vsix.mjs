#!/usr/bin/env node
// Verify that a packaged .vsix carries the compiled Rust/WASM core
// (crates/mdpa-core) in both runtime layouts:
//   extension/dist/mdpa-core/  — extension host, MCP server and workers
//   extension/media/mdpa-core/ — webview
// and that every shipped file is byte-identical to the build output under
// src/parser/wasm/ (so a stale or silently omitted artifact fails the release).
//
//   node scripts/verify-mdpa-core-vsix.mjs path/to/extension.vsix

import { createHash } from "node:crypto";
import { readFileSync, statSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { loadTs } from "./vtk-wasm/loadTs.mjs";

const file = process.argv[2];
if (!file) {
  console.error("usage: verify-mdpa-core-vsix.mjs <extension.vsix>");
  process.exit(2);
}
const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const { readZip } = await loadTs("src/parser/zip.ts");
const entries = new Map(
  readZip(readFileSync(file)).map((e) => [e.name, Buffer.from(e.data)])
);
const REQUIRED = [
  ["extension/dist/mdpa-core/mdpa_core.js", "src/parser/wasm/mdpa-core/mdpa_core.js"],
  ["extension/dist/mdpa-core/mdpa_core_bg.wasm", "src/parser/wasm/mdpa-core/mdpa_core_bg.wasm"],
  ["extension/media/mdpa-core/mdpa_core_bg.wasm", "src/parser/wasm/mdpa-core-web/mdpa_core_bg.wasm"],
];
const problems = [];
let unpacked = 0;
const shipped = {};
for (const [entryName, sourcePath] of REQUIRED) {
  const data = entries.get(entryName);
  const source = readFileSync(join(ROOT, sourcePath));
  if (!data) {
    problems.push(`${entryName}: missing`);
    continue;
  }
  unpacked += data.length;
  const shippedSha = createHash("sha256").update(data).digest("hex");
  const sourceSha = createHash("sha256").update(source).digest("hex");
  shipped[entryName] = { bytes: data.length, sha256: shippedSha };
  if (data.length !== source.length || shippedSha !== sourceSha) {
    problems.push(
      `${entryName}: differs from ${sourcePath} (${data.length} bytes ${shippedSha} vs ${source.length} bytes ${sourceSha})`
    );
  }
}
const summary = {
  vsix: file,
  vsixBytes: statSync(file).size,
  mdpaCoreUnpackedBytes: unpacked,
  files: shipped,
  ok: problems.length === 0,
  problems,
};
console.log(JSON.stringify(summary, null, 2));
if (problems.length) process.exit(1);

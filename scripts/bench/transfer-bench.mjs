#!/usr/bin/env node
/**
 * Transferable-buffers benchmark (roadmap item 2): structured-clone vs transfer-list
 * for returning a ~1M-cell model's buffers from a worker to the host.
 *
 *   node scripts/bench/transfer-bench.mjs [--reps 9] [--cells 1000000] [--json out.json]
 *
 * Ping-pong: the payload round-trips main -> worker -> main, so the same buffers are
 * reused every round (transfer detaches the sender's copies, the receiver's arrive
 * intact and are sent back). Clone mode copies in both directions; transfer mode moves
 * the ArrayBuffers. Reports median round-trip wall time per mode. Deliberately not
 * part of `npm test` — timing on shared CI is flaky.
 *
 * Measured 2026-12-16 (Ryzen 7 255): 72 MB payload clone 39–44 ms vs transfer ~2 ms
 * round-trip (median of 9, two runs) — ~18–21 ms saved per one-way leg at 1M cells,
 * below the 50 ms adoption gate; at 216 MB (3M cells) the saving is ~62 ms one-way.
 * Decision and inventory: AGENTS.md, "Transferable buffers audit (roadmap item 2…)".
 */

import { Worker } from "node:worker_threads";
import * as fs from "node:fs";
import * as os from "node:os";
import * as path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..");
const args = process.argv.slice(2);
const opt = (name, fallback) => {
  const i = args.indexOf(`--${name}`);
  return i >= 0 && args[i + 1] !== undefined ? args[i + 1] : fallback;
};
const REPS = Number(opt("reps", 9));
const CELLS = Number(opt("cells", 1_000_000));
const JSON_OUT = opt("json", "");

const WORKER_CODE = `
const { parentPort } = require("node:worker_threads");
parentPort.on("message", (msg) => {
  if (msg.transfer) {
    const list = [...new Set(msg.data.map((t) => t.buffer))];
    parentPort.postMessage(msg, list);
  } else {
    parentPort.postMessage(msg);
  }
});
`;

/** A model-shaped payload: coords + hex connectivity + ids + one 3-component field. */
function makePayload(cells) {
  const nodes = cells + 1;
  const coords = new Float32Array(nodes * 3);
  const connectivity = new Int32Array(cells * 8);
  const ids = new Int32Array(nodes);
  const values = new Float64Array(nodes * 3);
  for (let i = 0; i < nodes; i++) {
    coords[i * 3] = i;
    ids[i] = i + 1;
  }
  for (let i = 0; i < connectivity.length; i++) connectivity[i] = (i % nodes) + 1;
  return { data: [coords, connectivity, ids, values] };
}

const approxMB = (payload) => payload.data.reduce((s, t) => s + t.byteLength, 0) / 1e6;

async function main() {
  const worker = new Worker(WORKER_CODE, { eval: true });
  // One timed round trip per rep with a fresh payload (transfer detaches the
  // sender's buffers, so they cannot be reused across reps in transfer mode).
  const runMode = async (transfer) => {
    const times = [];
    for (let r = 0; r < REPS; r++) {
      const payload = makePayload(CELLS);
      const t0 = performance.now();
      await new Promise((resolve, reject) => {
        const onMsg = () => {
          worker.off("message", onMsg);
          worker.off("error", onErr);
          resolve();
        };
        const onErr = (e) => {
          worker.off("message", onMsg);
          worker.off("error", onErr);
          reject(e);
        };
        worker.once("error", onErr);
        worker.on("message", onMsg);
        if (transfer) {
          worker.postMessage({ transfer: true, data: payload.data }, [...new Set(payload.data.map((t) => t.buffer))]);
        } else {
          worker.postMessage({ data: payload.data });
        }
      });
      times.push(performance.now() - t0);
    }
    return times;
  };
  const median = (xs) => [...xs].sort((a, b) => a - b)[Math.floor(xs.length / 2)];
  const cloneTimes = await runMode(false);
  const transferTimes = await runMode(true);
  await worker.terminate();
  const probe = makePayload(CELLS);
  const result = {
    cells: CELLS,
    payloadMB: +approxMB(probe).toFixed(1),
    reps: REPS,
    cloneMedianMs: +median(cloneTimes).toFixed(1),
    transferMedianMs: +median(transferTimes).toFixed(1),
    savedMs: +(median(cloneTimes) - median(transferTimes)).toFixed(1),
    cloneTimesMs: cloneTimes.map((t) => +t.toFixed(1)),
    transferTimesMs: transferTimes.map((t) => +t.toFixed(1)),
    machine: `${os.platform()} ${os.arch()} ${os.cpus()[0]?.model ?? ""}`.trim(),
  };
  console.log(JSON.stringify(result, null, 2));
  console.log(`round-trip at ${result.payloadMB.toFixed(0)} MB payload: clone ${result.cloneMedianMs} ms vs transfer ${result.transferMedianMs} ms (saved ${result.savedMs} ms)`);
  if (JSON_OUT) fs.writeFileSync(path.resolve(JSON_OUT), JSON.stringify(result, null, 2) + "\n");
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});

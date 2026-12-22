// Lets a harness check run under either rendering backend: RENDERER=vtkwasm
// builds the harness with the VTK-wasm runtime and the real preview CSP and
// serves it over http (a file:// page cannot load the .wasm); the default is
// the vtk.js file:// harness.
import * as path from "node:path";
import { fileURLToPath } from "node:url";
import { startServer } from "../vtk-wasm/serve.mjs";

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), "..", "..");
export const wasm = process.env.RENDERER === "vtkwasm";
const OUT = wasm ? "out/vtk-wasm-check" : "out/screenshot-harness";

/** Environment for build-harness.mjs. */
export const harnessEnv = wasm ? { HARNESS_RENDERER: "vtkwasm", HARNESS_CSP: "1", HARNESS_OUT: OUT } : {};

/** The harness URL, and a function that stops whatever serves it. */
export async function harnessUrl() {
  if (!wasm) return { url: `file://${path.join(ROOT, OUT, "index.html")}`, close: () => {} };
  const server = await startServer(0);
  return { url: `${server.origin}/${OUT}/index.html`, close: () => server.close() };
}

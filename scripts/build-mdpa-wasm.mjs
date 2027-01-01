#!/usr/bin/env node
/**
 * Build the `mdpa-core` Rust/WASM crate into `src/parser/wasm/mdpa-core/` (Node) and `src/parser/wasm/mdpa-core-web/` (webview) (the Rust/WASM core — see AGENTS.md).
 * The output is committed, so `npm run build` and `npm test` need no Rust;
 * rerun this after any change under `crates/mdpa-core/` and commit the result.
 * CI rebuilds it on every push and release, and fails if the committed output
 * differs byte-for-byte (the pinned toolchain reproduces it exactly).
 *
 * Requires:
 *   - The Rust toolchain pinned in `rust-toolchain.toml` (rustup installs it,
 *     with the `wasm32-unknown-unknown` target, on first use in the repo)
 *   - The official prebuilt `wasm-bindgen-cli` matching the `wasm-bindgen`
 *     pin in Cargo.toml (0.2.130, the `wasm-bindgen-0.2.130-*.tar.gz` release
 *     asset). The prebuilt CLI records its git hash in the wasm `producers`
 *     section; a cargo-installed CLI omits it and produces different bytes.
 *
 * `RUSTFLAGS` gets KKSS's `--remap-path-prefix` so the committed bytes are
 * reproducible across home directories.
 */

import { spawnSync } from "node:child_process";
import * as fs from "node:fs";
import * as path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(__dirname, "..");
const CRATE_DIR = path.join(REPO_ROOT, "crates", "mdpa-core");
const CARGO_TOML = path.join(CRATE_DIR, "Cargo.toml");
const OUT_DIR = path.join(REPO_ROOT, "src", "parser", "wasm", "mdpa-core");
// `--target web` glue for the webview (the `.wasm` bytes are identical to the Node build's;
// the webview fetches the staged `media/mdpa-core/mdpa_core_bg.wasm` and calls `initSync`).
const WEB_OUT_DIR = path.join(REPO_ROOT, "src", "parser", "wasm", "mdpa-core-web");
const WASM_IN = path.join(CRATE_DIR, "target", "wasm32-unknown-unknown", "release", "mdpa_core.wasm");
const TOOL_ENV = {
  ...process.env,
  RUSTFLAGS: `${process.env.RUSTFLAGS ? `${process.env.RUSTFLAGS} ` : ""}--remap-path-prefix=${process.env.CARGO_HOME || path.join(process.env.HOME || "", ".cargo")}=cargo`,
  // Keep the caller's PATH first so an official wasm-bindgen on PATH beats a
  // cargo-installed one in ~/.cargo/bin.
  PATH: `${process.env.PATH || ""}${path.delimiter}${path.join(process.env.HOME || "", ".cargo", "bin")}`,
};

function run(cmd, args) {
  const res = spawnSync(cmd, args, { cwd: REPO_ROOT, stdio: "inherit", env: TOOL_ENV });
  if (res.error) throw res.error;
  if (res.status !== 0) process.exit(res.status ?? 1);
}

function wasmBindgenPin() {
  const match = /^\s*wasm-bindgen\s*=\s*"=([^"]+)"/m.exec(fs.readFileSync(CARGO_TOML, "utf8"));
  if (!match) throw new Error("no `wasm-bindgen = \"=x.y.z\"` pin in crates/mdpa-core/Cargo.toml");
  return match[1];
}

function checkWasmBindgen(pin) {
  const res = spawnSync("wasm-bindgen", ["--version"], { cwd: REPO_ROOT, env: TOOL_ENV, encoding: "utf8" });
  if (res.error) {
    if (res.error.code === "ENOENT") {
      throw new Error(`wasm-bindgen-cli ${pin} not found on PATH (download the official wasm-bindgen ${pin} release binary)`);
    }
    throw res.error;
  }
  const installed = res.stdout.trim().replace(/^wasm-bindgen\s+/, "");
  if (res.status !== 0 || installed !== pin) {
    throw new Error(`wasm-bindgen-cli ${installed || "unknown"} does not match the Cargo.toml pin ${pin}; use the official wasm-bindgen ${pin} release binary`);
  }
}

const t0 = performance.now();
checkWasmBindgen(wasmBindgenPin());
run("cargo", ["build", "--locked", "--manifest-path", CARGO_TOML, "--target", "wasm32-unknown-unknown", "--release"]);
fs.mkdirSync(OUT_DIR, { recursive: true });
run("wasm-bindgen", ["--target", "nodejs", "--out-dir", OUT_DIR, "--out-name", "mdpa_core", WASM_IN]);

fs.mkdirSync(WEB_OUT_DIR, { recursive: true });
run("wasm-bindgen", ["--target", "web", "--out-dir", WEB_OUT_DIR, "--out-name", "mdpa_core", WASM_IN]);

// The web build's wasm is byte-identical to the Node one and is not committed; esbuild stages the Node copy for both.
fs.rmSync(path.join(WEB_OUT_DIR, "mdpa_core_bg.wasm"), { force: true });

const wasmOut = path.join(OUT_DIR, "mdpa_core_bg.wasm");
const sizeKb = (fs.statSync(wasmOut).size / 1024).toFixed(1);
console.log(`[mdpa-core] built ${path.relative(REPO_ROOT, wasmOut)} (${sizeKb} KB) in ${((performance.now() - t0) / 1000).toFixed(1)}s`);

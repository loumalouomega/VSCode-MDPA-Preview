import { test } from "node:test";
import assert from "node:assert/strict";
import * as fs from "node:fs";
import * as path from "node:path";

// What this repository's GitHub workflows must do. KKSS-Problemtypes leaves this
// file out of the host it assembles, which has no .github folder: keep every
// check that reads .github here and nothing else.
const ROOT = path.resolve(__dirname, "../..");
const read = (file: string) => fs.readFileSync(path.join(ROOT, file), "utf8");

test("the release workflow compiles and verifies the Rust/WASM core", () => {
  const workflow = read(".github/workflows/package.yml");
  const action = read(".github/actions/build-mdpa-core/action.yml");
  assert.ok(action.includes("wasm32-unknown-unknown"), "release installs the wasm32 target");
  assert.ok(
    action.includes("crates/mdpa-core/Cargo.toml") && action.includes("wasm-bindgen/releases/download/${version}/"),
    "release installs the wasm-bindgen CLI matching Cargo.toml"
  );
  const compile = action.indexOf("npm run build:mdpa-wasm");
  const compare = action.indexOf("git diff --exit-code -- src/parser/wasm");
  assert.ok(compile >= 0 && compile < compare, "the committed core must match a fresh build");
  const build = workflow.indexOf("./.github/actions/build-mdpa-core");
  const test = workflow.indexOf("npm test");
  assert.ok(build >= 0 && test >= 0 && build < test, "release compiles the core before running tests");
  assert.ok(read(".github/workflows/ci.yml").includes("./.github/actions/build-mdpa-core"), "CI compares it on every push");
  assert.ok(
    workflow.includes("scripts/verify-mdpa-core-vsix.mjs"),
    "release verifies the packaged core artifacts"
  );
});

test("the release workflow verifies the VTK-wasm runtime inside the .vsix", () => {
  assert.ok(read(".github/workflows/package.yml").includes("verify-vsix.mjs"));
});

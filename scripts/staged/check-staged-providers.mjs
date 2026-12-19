#!/usr/bin/env node
// Staged-artifact check for the MDPA and VTK providers (roadmap item 2).
// Builds an installed-extension runtime layout OUTSIDE the checkout (no source,
// tests or node_modules), verifies the provider-reachable artifacts and bundle
// requires, then starts code-server with `--extensionDevelopmentPath=<stage>`
// and opens both previews from fixtures outside the repository. The extension
// and its webviews are therefore loaded only from the staged layout.
//
//   npm run package
//   PATH=<dir with code-server> NODE_PATH=<dir with playwright-core> \
//     node scripts/staged/check-staged-providers.mjs
//
// Not part of `npm test` (spawns code-server + Chromium and loads WASM).
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync, readdirSync } from "node:fs";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { dirname, join, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";
import { stageExtension } from "./stage.mjs";
import {
  ALLOWED_EXTENSION_BARE_REQUIRES,
  REACHABLE_EXTENSION_BUNDLES,
  REQUIRED_EXTENSION_ARTIFACTS,
  unexpectedRequires,
  summarize,
} from "./stagedCheck.mjs";

const REPO = resolve(dirname(fileURLToPath(import.meta.url)), "..", "..");
const { startHost, palette, openFile, webviewFrame } = await import("../vscode-host/host.mjs");
const results = [];
const record = (name, status, detail = "") => {
  results.push({ name, status, detail: typeof detail === "string" ? detail : JSON.stringify(detail) });
  console.log(`${status.padEnd(10)} ${name}${detail ? " — " + detail : ""}`);
};
const step = async (name, fn) => {
  try {
    const r = await fn();
    record(name, "PASS", r ?? "");
  } catch (err) {
    record(name, "FAIL", String(err?.message ?? err).split("\n")[0].slice(0, 500));
  }
};
const must = (cond, msg) => {
  if (!cond) throw new Error(msg);
};

const MDPA = `Begin ModelPartData
End ModelPartData
Begin Properties 0
End Properties
Begin Nodes
1 0 0 0
2 1 0 0
3 0 1 0
End Nodes
Begin Elements Element2D3N
1 0 1 2 3
End Elements
Begin NodalData RESPONSE
1 0 1
2 0 3
3 0 5
End NodalData
Begin SubModelPart Boundary
Begin SubModelPartNodes
1
2
End SubModelPartNodes
End SubModelPart
`;
const VTK = `# vtk DataFile Version 3.0
Staged provider fixture
ASCII
DATASET UNSTRUCTURED_GRID
POINTS 3 float
0 0 0
1 0 0
0 1 0
CELLS 1 4
3 0 1 2
CELL_TYPES 1
5
POINT_DATA 3
SCALARS PRESSURE float 1
LOOKUP_TABLE default
1 2 3
`;

let stage;
let fixture;
let host;
try {
  const work = mkdtempSync(join(tmpdir(), "kkss-provider-work-"));
  fixture = work;
  mkdirSync(join(work, "workspace"), { recursive: true });
  writeFileSync(join(work, "workspace", "staged_mdpa.mdpa"), MDPA);
  writeFileSync(join(work, "workspace", "staged_vtk.vtk"), VTK);

  await step("stage lives outside the checkout and carries every provider artifact", async () => {
    stage = stageExtension({ repo: REPO });
    // Optional negative mode: prove the check can fail when one artifact is gone.
    if (process.env.STAGED_PROVIDER_WITHOUT) {
      const target = join(stage.root, process.env.STAGED_PROVIDER_WITHOUT);
      rmSync(target, { recursive: true, force: true });
    }
    const bad = REQUIRED_EXTENSION_ARTIFACTS.filter((rel) => !existsSync(join(stage.root, rel)));
    must(bad.length === 0, "missing: " + bad.join(", "));
    must(!stage.files.some((f) => f.startsWith("src/") || f.split("/").includes("node_modules")), "stage carries source or node_modules");
    must(!stage.files.some((f) => f.endsWith(".map")), "stage carries source maps");
    must(stage.files.includes("package.json") && stage.files.includes("dist/extension.js"), "provider entry missing");
    const prefix = REPO.endsWith(sep) ? REPO : REPO + sep;
    must(!(stage.root + sep).startsWith(prefix), "stage is inside the repository");
    const pkg = JSON.parse(readFileSync(join(stage.root, "package.json"), "utf8"));
    must(pkg.main === "./dist/extension.js", `package.json main is ${pkg.main}`);
    return `${stage.files.length} files, ${(stage.bytes / 1e6).toFixed(1)} MB at ${stage.root}`;
  });

  await step("provider host and worker bundles require only the extension allow-list", async () => {
    const bad = {};
    for (const rel of REACHABLE_EXTENSION_BUNDLES) {
      const un = unexpectedRequires(readFileSync(join(stage.root, rel), "utf8"), ALLOWED_EXTENSION_BARE_REQUIRES);
      if (un.length) bad[rel] = un;
    }
    must(Object.keys(bad).length === 0, JSON.stringify(bad));
    return "allowed: " + Object.keys(ALLOWED_EXTENSION_BARE_REQUIRES).join(", ");
  });

  if (results.some((r) => r.status === "FAIL")) {
    record("both providers open from the staged layout (no VSIX installed)", "FAIL", "skipped after preflight stage failure");
  } else await step("both providers open from the staged layout (no VSIX installed)", async () => {
    const workspace = join(fixture, "workspace");
    host = await startHost({ workspace, extensionStage: stage.root, port: 8297 });
    // Only the staged unpacked extension directory exists in the profile.
    const installed = readdirSync(join(REPO, "out", "host", "profile", "ext"), { withFileTypes: true })
      .filter((entry) => entry.isDirectory())
      .map((entry) => entry.name);
    must(installed.length === 1 && installed[0].startsWith("kratos-multiphysics.vscode-mdpa-"), "unexpected installed extensions: " + installed.join(", "));
    await host.page.addInitScript(() => {
      window.__providerTypes = [];
      const orig = Window.prototype.addEventListener;
      Window.prototype.addEventListener = function (type, fn, opts) {
        if (type === "message" && typeof fn === "function") {
          const wrapped = function (event) {
            if (event.data && typeof event.data.type === "string") window.__providerTypes.push(event.data.type);
            return fn.call(this, event);
          };
          return orig.call(this, type, wrapped, opts);
        }
        return orig.call(this, type, fn, opts);
      };
    });

    const errors = [];
    host.page.on("pageerror", (err) => errors.push(err.message));

    await openFile(host.page, "staged_mdpa.mdpa");
    await palette(host.page, "Open MDPA Preview");
    const mdpa = await webviewFrame(host.page, "#stats", 90000);
    await mdpa.waitForFunction(() => document.querySelector("#stats")?.textContent.includes("Elements"), null, { timeout: 90000 });
    const mdpaStats = (await mdpa.locator("#stats").innerText()).replace(/\s+/g, " ");
    const mdpaTypes = await mdpa.evaluate(() => window.__providerTypes ?? []);
    must(/Nodes\s*3(?!\d)/.test(mdpaStats) && /Elements\s*1(?!\d)/.test(mdpaStats), `MDPA stats: ${mdpaStats}`);
    must(mdpaTypes.includes("model"), `MDPA webview never received a model: ${mdpaTypes.slice(0, 8).join(",")}`);

    await host.page.keyboard.press("Escape");
    await palette(host.page, "View: Close All Editors");
    await host.page.waitForTimeout(500);
    await openFile(host.page, "staged_vtk.vtk");
    await palette(host.page, "Open VTK Preview");
    const vtk = await webviewFrame(host.page, "#stats", 90000);
    await vtk.waitForFunction(() => document.querySelector("#stats")?.textContent.includes("Elements"), null, { timeout: 90000 });
    const vtkStats = (await vtk.locator("#stats").innerText()).replace(/\s+/g, " ");
    const vtkTypes = await vtk.evaluate(() => window.__providerTypes ?? []);
    must(/Nodes\s*3(?!\d)/.test(vtkStats) && /Elements\s*1(?!\d)/.test(vtkStats), `VTK stats: ${vtkStats}`);
    must(vtkTypes.includes("vtkFrame"), `VTK webview never received a frame: ${vtkTypes.slice(0, 8).join(",")}`);
    must(errors.length === 0, "page errors: " + errors.join(" | "));
    return "MDPA ✅ VTK ✅ (staged files served as extension resources)";
  });
} catch (err) {
  record("provider stage", "FAIL", String(err?.stack ?? err));
} finally {
  await host?.stop?.().catch(() => {});
  if (stage) {
    if (process.env.KEEP_STAGE) console.error("kept stage:", stage.root);
    else stage.remove();
  }
  if (fixture) rmSync(fixture, { recursive: true, force: true });
}

const tally = summarize(results);
const summary = {
  stagedProviders: true,
  ok: tally.ok && tally.verified,
  ...tally,
  checks: results,
};
mkdirSync(join(REPO, "out", "staged"), { recursive: true });
writeFileSync(join(REPO, "out", "staged", "providers.json"), JSON.stringify(summary, null, 2));
if (!summary.ok) process.exitCode = 1;

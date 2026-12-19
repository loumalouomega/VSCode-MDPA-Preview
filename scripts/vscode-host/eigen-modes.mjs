// Roadmap item 48: mode animation and complex-result views in a packaged VS Code
// session. Opens the real solver-written Kratos eigen tutorial result
// (EigenResults/*.post.bin — three MESH sections and 20 animation steps per mode)
// in the installed extension, checks the three modal vector fields and the
// derived frequency reach Mode animation, sweeps the phase, then opens a
// real/imaginary pair and derives P[amplitude] in the packaged Field panel.
//
// Package first (`npm run package` and `vsce package -o out/host/ext.vsix`),
// then:
//   PATH=<dir with code-server> NODE_PATH=<dir with playwright-core> node scripts/vscode-host/eigen-modes.mjs
import { copyFileSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { ROOT, startHost, palette, openFile, webviewFrame } from "./host.mjs";

const ws = join(ROOT, "out/host/ws-eigen-modes");
rmSync(ws, { recursive: true, force: true });
mkdirSync(ws, { recursive: true });
const eigenFile = join(ws, "mesh_case_EigenResults_1.post.bin");
copyFileSync(join(ROOT, "src/test/fixtures/gid-post/eigen_tutorial.post.bin"), eigenFile);
const complexFile = join(ws, "complex.mdpa");
const complexMdpa = `Begin ModelPartData
End ModelPartData
Begin Properties 0
End Properties
Begin Nodes
1 0 0 0
2 1 0 0
3 0 1 0
4 0 0 1
End Nodes
Begin Elements Element3D4N
1 0 1 2 3 4
End Elements
Begin NodalData P_REAL
1 0 1
2 0 0
3 0 -1
4 0 0
End NodalData
Begin NodalData P_IMAG
1 0 0
2 0 1
3 0 0
4 0 0
End NodalData
`;
writeFileSync(complexFile, complexMdpa);
const eigenBytes = readFileSync(eigenFile);

const h = await startHost({ workspace: ws });
const pageErrors = [];
h.page.on("pageerror", (error) => pageErrors.push(error.message));
const ok = (name, pass, extra = {}) => {
  console.log(pass ? "PASS" : "FAIL", name, JSON.stringify(extra));
  if (!pass) process.exitCode = 1;
};
const frameWithStats = async (pattern, timeout = 60000) => {
  const end = Date.now() + timeout;
  while (Date.now() < end) {
    for (const frame of h.page.frames()) {
      try {
        if (!(await frame.$("#stats"))) continue;
        const stats = ((await frame.locator("#stats").innerText()) || "").replace(/\s+/g, " ");
        if (pattern.test(stats)) return { frame, stats };
      } catch {}
    }
    await h.page.waitForTimeout(300);
  }
  throw new Error(`webview frame with stats ${pattern} not found`);
};
const command = async (frame, text) => {
  await frame.fill("#cmd-input", text);
  await frame.press("#cmd-input", "Enter");
  await h.page.waitForTimeout(200);
};
try {
  await h.page.locator(".part.titlebar").click({ position: { x: 20, y: 10 } });
  await openFile(h.page, "mesh_case_EigenResults_1.post.bin");
  await palette(h.page, "Open VTK Preview");
  const { frame: eigen, stats: eigenStats } = await frameWithStats(/Nodes\s*1048(?!\d)/);
  await h.page.waitForTimeout(1500);
  ok("packaged open of the eigen tutorial .post.bin uses the 1048-node volume mesh", /Nodes\s*1048(?!\d)/.test(eigenStats) && /Elements\s*3896(?!\d)/.test(eigenStats), { stats: eigenStats.slice(0, 200) });

  await command(eigen, "modeAnimation");
  await eigen.waitForSelector("#mode-panel", { state: "visible", timeout: 10000 });
  const vectors = await eigen.locator("#mode-vector option").allInnerTexts();
  ok("Mode animation lists the three eigen mode vectors from the repeated steps once", vectors.length === 3 && vectors.every((v) => /EigenFrequency_\[Hz\]_/.test(v)), { vectors });
  const panelBefore = (await eigen.locator("#mode-panel").innerText()).replace(/\s+/g, " ");
  ok("the eigen result's frequency reaches the Mode animation panel", /10699\.4 Hz/.test(panelBefore), { panel: panelBefore.slice(0, 260) });

  await command(eigen, "mode on phase=1.5707963 frames=12");
  await eigen.waitForFunction(() => document.querySelector("#mode-phase-readout")?.textContent === "90°", null, { timeout: 5000 });
  ok("the packaged mode shape follows a phase sweep", await eigen.locator("#mode-on").isChecked(), { phase: await eigen.locator("#mode-phase-readout").innerText() });
  ok("a real-only eigen result shows no complex control", (await eigen.locator("#mode-view").count()) === 0);

  // Open a second result carrying a real/imaginary pair in the same packaged host.
  // Focus leaves the webview iframe on the workbench chrome before Ctrl+P.
  await h.page.locator(".part.titlebar").click({ position: { x: 20, y: 10 } });
  await openFile(h.page, "complex.mdpa");
  await palette(h.page, "Open MDPA Preview");
  const { frame: complex, stats: complexStats } = await frameWithStats(/Nodes\s*4(?!\d)/);
  await complex.waitForSelector("#render-root", { timeout: 30000 });
  await h.page.waitForTimeout(800);
  ok("packaged open of the complex-pair mesh loaded four nodes", /Nodes\s*4(?!\d)/.test(complexStats), { stats: complexStats.slice(0, 160) });
  await command(complex, "modeAnimation");
  await complex.waitForSelector("#mode-panel", { state: "visible", timeout: 10000 });
  const pairOptions = await complex.locator("#mode-pair option").allInnerTexts();
  ok("complex pairs follow the listed suffix rules", pairOptions.some((o) => /P_REAL \+ i·P_IMAG/.test(o)), { pairOptions });
  await complex.selectOption("#mode-view", "amplitude");
  await complex.waitForSelector("#field-panel", { state: "visible", timeout: 10000 });
  await h.page.waitForTimeout(500);
  const fieldText = (await complex.locator("#field-panel").innerText()).replace(/\s+/g, " ");
  ok("a derived complex view appears in the packaged Field panel", /P\[amplitude\]/.test(fieldText), { fieldText: fieldText.slice(0, 240) });
  await complex.selectOption("#mode-view", "atPhase");
  ok("value-at-phase is selectable in the packaged panel", (await complex.locator("#mode-view").inputValue()) === "atPhase");

  ok("display-only interactions never rewrite the mesh files", Buffer.compare(readFileSync(eigenFile), eigenBytes) === 0 && readFileSync(complexFile, "utf8") === complexMdpa);
  ok("no webview page errors during the packaged eigen/complex session", pageErrors.length === 0, { pageErrors });
} catch (error) {
  console.error(error);
  await h.page.screenshot({ path: join(ROOT, "out/host/eigen-modes-fail.png") }).catch(() => {});
  process.exitCode = 1;
} finally {
  await h.stop();
}

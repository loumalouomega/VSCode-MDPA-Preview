// Roadmap item 72: the handoff-suggestions banner and one-click Apply against
// a REAL CAD-Preview export in the packaged VS Code host. The fixture under
// src/test/fixtures/handoff/ was exported by CAD-Preview 4.1.1's MCP server
// (extract_flow_volume + a volume Part with the CAD water material + export_mesh
// mdpaElements + manifest): role-set Inlet/Outlet/Wall/Far field Parts, a Fluid
// volume Part carrying material "water", and the handoff manifest beside the MDPA.
//
// Package first (`npm run package` and `vsce package -o out/host/ext.vsix`),
// then:
//   PATH=<dir with code-server> NODE_PATH=<dir with playwright-core> node scripts/vscode-host/handoff-cad.mjs
import { copyFileSync, mkdirSync, readFileSync, rmSync } from "node:fs";
import { join } from "node:path";
import { ROOT, startHost, palette, openFile, webviewFrame } from "./host.mjs";

const FIXTURE = join(ROOT, "src/test/fixtures/handoff/fluid.mdpa");
const ws = join(ROOT, "out/host/ws-handoff-cad");
rmSync(ws, { recursive: true, force: true });
mkdirSync(ws, { recursive: true });
const meshFile = join(ws, "fluid.mdpa");
copyFileSync(FIXTURE, meshFile);
copyFileSync(`${FIXTURE}.handoff.json`, `${meshFile}.handoff.json`);
const caseFile = join(ws, "fluid.kratoscase.json");
const meshBytes = readFileSync(meshFile);

const h = await startHost({ workspace: ws });
const pageErrors = [];
h.page.on("pageerror", (error) => pageErrors.push(error.message));
const ok = (name, pass, extra = {}) => {
  console.log(pass ? "PASS" : "FAIL", name, JSON.stringify(extra));
  if (!pass) process.exitCode = 1;
};
const readCase = () => {
  try {
    return JSON.parse(readFileSync(caseFile, "utf8"));
  } catch {
    return undefined;
  }
};
const waitCase = async (predicate, what) => {
  const end = Date.now() + 10000;
  while (Date.now() < end) {
    const state = readCase();
    if (state && predicate(state)) return state;
    await h.page.waitForTimeout(200);
  }
  throw new Error(`case file did not satisfy ${what}: ${JSON.stringify(readCase()).slice(0, 400)}`);
};
try {
  await openFile(h.page, "fluid.mdpa");
  await palette(h.page, "Open MDPA Preview");
  const f = await webviewFrame(h.page, "#render-root", 60000);
  await f.waitForFunction(() => /Nodes\s*357(?!\d)/.test(document.querySelector("#stats")?.textContent ?? ""), null, { timeout: 60000 });
  await f.waitForSelector("#pt-select", { timeout: 30000 });
  await f.selectOption("#pt-select", "fluid");
  await h.page.waitForTimeout(1200);

  await f.waitForSelector(".pt-handoff-banner", { state: "visible", timeout: 20000 });
  const banner = (await f.locator(".pt-handoff-banner").innerText()).replace(/\s+/g, " ");
  ok("the real CAD export's banner offers the suggested assignments", /5 assignments suggested by the CAD model/.test(banner), { banner });
  await f.locator(".pt-handoff-review").click();
  await h.page.waitForTimeout(300);
  const review = (await f.locator(".pt-handoff-review-list").innerText()).replace(/\s+/g, " ");
  ok("Review lists the role mappings, the fluid material and the unmappable role", /Inlet/.test(review) && /Outlet/.test(review) && /No-slip wall/.test(review) && /Water/.test(review) && /Unused role "far-field" on Far field/.test(review), { review: review.slice(0, 420) });

  await f.locator(".pt-handoff-apply").click();
  const state = await waitCase(
    (s) => Array.isArray(s.assignments) && Array.isArray(s.materials) && s.assignments.length === 4 && s.materials.length === 1,
    "the applied assignments and material"
  );
  ok("one Apply writes the four assignments and the fluid material", state.assignments.some((a) => a.conditionId === "parts" && a.smpPath === "Fluid") && state.assignments.some((a) => a.conditionId === "inlet" && a.smpPath === "Inlet") && state.assignments.some((a) => a.conditionId === "outlet" && a.smpPath === "Outlet") && state.assignments.some((a) => a.conditionId === "noSlip" && a.smpPath === "Wall") && state.materials[0].smpPath === "Fluid" && state.materials[0].lawId === "newtonian_3d", { assignments: state.assignments.map((a) => `${a.smpPath}:${a.conditionId}`), material: state.materials[0] });

  await f.waitForFunction(() => {
    const box = document.getElementById("pt-preflight");
    const summary = box?.querySelector(".pt-preflight-summary")?.textContent ?? "";
    const bad = box?.querySelectorAll(".pt-preflight-row.error, .pt-preflight-row.warning").length ?? -1;
    return box && !box.hidden && box.querySelector(".pt-handoff-banner") && bad === 0 && !/error|warning/i.test(summary);
  }, null, { timeout: 15000 }).catch(() => {});
  const preflight = await f.evaluate(() => ({
    hidden: document.getElementById("pt-preflight")?.hidden,
    summary: document.getElementById("pt-preflight")?.querySelector(".pt-preflight-summary")?.textContent ?? "",
    bad: document.querySelectorAll("#pt-preflight .pt-preflight-row.error, #pt-preflight .pt-preflight-row.warning").length,
    banner: document.querySelector("#pt-preflight .pt-handoff-banner")?.textContent ?? "",
    apply: document.querySelectorAll("#pt-preflight .pt-handoff-apply").length,
    review: document.querySelector("#pt-preflight .pt-handoff-review-list")?.textContent ?? "",
  }));
  ok("preflight is clean after one Apply (no error or warning rows)", preflight.hidden === false && preflight.bad === 0 && !/error|warning/i.test(preflight.summary), { summary: preflight.summary, bad: preflight.bad });
  ok("after Apply the banner keeps the unmappable role listed and drops Apply", /CAD model roles need review/.test(preflight.banner) && preflight.apply === 0 && /Unused role "far-field" on Far field/.test(preflight.review), { banner: preflight.banner, apply: preflight.apply, review: preflight.review });
  ok("the CAD export mesh bytes are untouched", Buffer.compare(readFileSync(meshFile), meshBytes) === 0);
  ok("no webview page errors during the handoff flow", pageErrors.length === 0, { pageErrors });
} catch (error) {
  console.error(error);
  await h.page.screenshot({ path: join(ROOT, "out/host/handoff-cad-fail.png") }).catch(() => {});
  process.exitCode = 1;
} finally {
  await h.stop();
}

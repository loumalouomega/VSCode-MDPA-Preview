// Roadmap items 17 (remaining coordinate/region monitor authoring variants)
// and 101 (virtual strain-gauge save flow): drive the packaged extension's
// Inspect-panel buttons, host QuickPicks/InputBoxes and monitor sidecar under
// a real VS Code host, on a two-step VTK result series with a merged
// Main_Parts SubModelPart and scalar/vector Nodal fields.
//
// Package first (`npm run package` and `vsce package -o out/host/ext.vsix`),
// then:
//   PATH=<dir with code-server> NODE_PATH=<dir with playwright-core> node scripts/vscode-host/monitor-authoring.mjs
import { mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { ROOT, startHost, palette, openFile, webviewFrame } from "./host.mjs";

const ws = join(ROOT, "out/host/ws-monitor-authoring");
rmSync(ws, { recursive: true, force: true });
mkdirSync(ws, { recursive: true });

function vtk(step) {
  const pressure = [1, 2, 3, 4].map((id) => String(100 + id * 10 + step * 5)).join(" ");
  const displacement = [1, 2, 3, 4]
    .map((id) => `${(step + 1) * 0.01 * (id - 1)} ${(id % 2) * 0.01 * (step + 1)} ${id === 4 ? -0.01 * (step + 1) : 0}`)
    .join(" ");
  const velocity = [1, 2, 3, 4].map((id) => `${0.5 * (step + 1) + id * 0.1} 0 0`).join(" ");
  return `# vtk DataFile Version 3.0
Monitor authoring fixture
ASCII
DATASET UNSTRUCTURED_GRID
POINTS 4 float
0 0 0
1 0 0
0 1 0
0 0 1
CELLS 1 5
4 0 1 2 3
CELL_TYPES 1
10
POINT_DATA 4
FIELD FieldData 3
PRESSURE 1 4 float
${pressure}
DISPLACEMENT 3 4 float
${displacement}
VELOCITY 3 4 float
${velocity}
`;
}
// A filename VTK series with a sibling Main_Parts subpart file at each step,
// so the VTK provider (the one that owns saveMonitor) carries a SubModelPart
// and both a Nodal scalar and vector fields for the authoring variants.
for (const step of [0, 1]) {
  const text = vtk(step);
  writeFileSync(join(ws, `Main_0_${step}.vtk`), text);
  writeFileSync(join(ws, `Main_Parts_0_${step}.vtk`), text);
}
writeFileSync(join(ws, "Main.kratoscase.json"), "{}");
const sidecar = join(ws, "Main.kratosmonitors.json");

const h = await startHost({ workspace: ws });
const pageErrors = [];
h.page.on("pageerror", (error) => pageErrors.push(error.message));
const ok = (name, pass, extra = {}) => {
  console.log(pass ? "PASS" : "FAIL", name, JSON.stringify(extra));
  if (!pass) process.exitCode = 1;
};
const monitors = () => {
  try {
    return JSON.parse(readFileSync(sidecar, "utf8")).monitors ?? [];
  } catch {
    return [];
  }
};
const waitMonitors = async (count) => {
  const end = Date.now() + 15000;
  while (Date.now() < end) {
    const list = monitors();
    if (list.length >= count) return list;
    await h.page.waitForTimeout(200);
  }
  throw new Error(`monitors sidecar did not reach ${count} entries: ${JSON.stringify(monitors())}`);
};
const quickTitle = () => h.page.locator(".quick-input-widget .quick-input-title").innerText().catch(() => "");
const waitQuick = async (title, needRows = false) => {
  const end = Date.now() + 15000;
  while (Date.now() < end) {
    const visible = await h.page.locator(".quick-input-widget").isVisible().catch(() => false);
    if (visible) {
      const current = await quickTitle();
      if (current.toLowerCase().includes(title.toLowerCase())) {
        if (!needRows || (await h.page.locator(".quick-input-widget .monaco-list-row").count()) > 0) return current;
      }
    }
    await h.page.waitForTimeout(150);
  }
  throw new Error(`QuickInput "${title}" did not appear (current title: "${await quickTitle()}")`);
};
const waitInput = async (title) => {
  await waitQuick(title);
  await h.page.locator(".quick-input-widget input").first().waitFor({ state: "visible", timeout: 5000 });
  return h.page.locator(".quick-input-widget input").first();
};
const pickRow = async (title, text) => {
  await waitQuick(title, true);
  const row = h.page.locator(".quick-input-widget .monaco-list-row").filter({ hasText: text }).first();
  await row.waitFor({ state: "visible", timeout: 5000 });
  await row.click();
};
try {
  await openFile(h.page, "Main_0_0.vtk");
  await palette(h.page, "Open VTK Preview");
  const f = await webviewFrame(h.page, "#render-root", 60000);
  await f.waitForFunction(() => (document.querySelector("#stats")?.textContent ?? "").includes("Nodes"), null, { timeout: 60000 });
  await f.waitForSelector("#timeline-bar", { state: "visible", timeout: 20000 });
  await f.waitForFunction(() => document.querySelector("#tl-scrub")?.max === "1", null, { timeout: 20000 });
  await h.page.waitForTimeout(1000);

  // Pick a node in Inspect, which is a member of Parts and gives the
  // coordinate, region and strain-gauge buttons on the result series.
  await f.fill("#cmd-input", "find Node 1");
  await f.press("#cmd-input", "Enter");
  await h.page.waitForTimeout(1200);
  await f.click('#toolbar button[data-action="inspect"]');
  const box = await f.locator("#render-root").boundingBox();
  let picked = false;
  const points = [[0.5, 0.5], [0.45, 0.5], [0.55, 0.5], [0.5, 0.45], [0.5, 0.55], [0.4, 0.4], [0.6, 0.6], [0.45, 0.4], [0.55, 0.6], [0.4, 0.55], [0.6, 0.45], [0.35, 0.35], [0.65, 0.65]];
  for (let i = 0; i < 36 && !picked; i++) {
    const [fx, fy] = i < points.length ? points[i] : [0.25 + ((i - points.length) % 8) * 0.07, 0.3 + Math.floor((i - points.length) / 8) * 0.08];
    await h.page.mouse.click(box.x + box.width * fx, box.y + box.height * fy);
    await h.page.waitForTimeout(150);
    picked = await f.evaluate(() => /Nearest node/.test(document.getElementById("inspect-panel")?.textContent ?? ""));
  }
  ok("picked a node in the packaged Inspect panel", picked);
  ok("picked node belongs to the merged filename subpart", await f.evaluate(() => /Member of: Main\.Parts/.test(document.getElementById("inspect-panel")?.textContent ?? "")));
  const pointLabels = await f.locator("#inspect-panel .inspect-point-monitor-btn").evaluateAll((buttons) => buttons.map((b) => b.getAttribute("aria-label") ?? ""));
  const regionCount = await f.locator("#inspect-panel .inspect-region-monitor-btn").count();
  const gaugeCount = await f.locator("#inspect-panel .inspect-gauge-btn").count();
  ok("coordinate, region and strain-gauge authoring buttons are offered on a series result", pointLabels.length >= 1 && regionCount >= 1 && gaugeCount >= 1, { pointLabels, regionCount, gaugeCount });

  // --- Coordinate (`point`) monitor via the Inspect "At point" button -----
  const pressurePointIndex = pointLabels.findIndex((label) => /PRESSURE/.test(label));
  ok("At point button names PRESSURE", pressurePointIndex >= 0, { pointLabels });
  await f.locator("#inspect-panel .inspect-point-monitor-btn").nth(Math.max(0, pressurePointIndex)).click();
  const pointName = await waitInput("Monitor name");
  const pointPrefill = await pointName.inputValue();
  ok("coordinate monitor InputBox is prefilled with a name", /PRESSURE at \(/.test(pointPrefill), { pointPrefill });
  await pointName.press("Enter");
  const afterPoint = await waitMonitors(1);
  const point = afterPoint.find((m) => m.source?.type === "point");
  ok("coordinate monitor wrote a point source to the case sidecar", !!point && point.source.variable === "PRESSURE" && Array.isArray(point.source.coordinates) && point.source.coordinates.length === 3 && point.source.coordinates.every(Number.isFinite), { point });

  // --- Regional monitor via Inspect "Monitor region" ----------------------
  await f.locator("#inspect-panel .inspect-region-monitor-btn").first().click();
  const fieldTitle = await waitQuick("Monitor which field?", true);
  const fieldRows = await h.page.locator(".quick-input-widget .monaco-list-row").allInnerTexts();
  ok("region authoring asks which field", /Monitor which field/i.test(fieldTitle) && fieldRows.some((row) => /PRESSURE/.test(row)), { fieldTitle, fieldRows });
  await pickRow("Monitor which field?", "PRESSURE");
  const opTitle = await waitQuick("Quantity of PRESSURE", true);
  const opRows = await h.page.locator(".quick-input-widget .monaco-list-row").allInnerTexts();
  ok("region authoring asks which quantity, naming the part", /Quantity of PRESSURE over Main\.Parts/i.test(opTitle) && opRows.some((row) => /pressureMoment/.test(row)), { opTitle, opRows });
  await pickRow("Quantity of PRESSURE", "pressureMoment");
  const refInput = await waitInput("Moment reference point");
  await refInput.fill("0,0,0");
  await refInput.press("Enter");
  const regionName = await waitInput("Monitor name");
  const regionPrefill = await regionName.inputValue();
  await regionName.press("Enter");
  const afterRegion = await waitMonitors(2);
  const region = afterRegion.find((m) => m.source?.type === "region");
  ok("region monitor wrote its operation and reference point to the case sidecar", !!region && region.source.kind === "Nodal" && region.source.variable === "PRESSURE" && region.source.operation === "pressureMoment" && region.source.submodelpart === "Main.Parts" && Array.isArray(region.source.referencePoint) && region.source.referencePoint.join(",") === "0,0,0", { region, regionPrefill });
  ok("the coordinate monitor survives the second save", afterRegion.filter((m) => m.source?.type === "point").length === 1);

  // --- Virtual strain gauge via Inspect "Strain gauge" --------------------
  await f.locator("#inspect-panel .inspect-gauge-btn").click();
  const gaugePickTitle = await waitQuick("Gauge displacement field?", true);
  const gaugeRows = await h.page.locator(".quick-input-widget .monaco-list-row").allInnerTexts();
  ok("strain gauge offers the displacement-field QuickPick with the vector fields", /Gauge displacement field/i.test(gaugePickTitle) && gaugeRows.some((row) => /DISPLACEMENT/.test(row)) && gaugeRows.some((row) => /VELOCITY/.test(row)), { gaugePickTitle, gaugeRows });
  await pickRow("Gauge displacement field?", "DISPLACEMENT");
  const dirInput = await waitInput("Gauge direction");
  await dirInput.fill("1,0,0");
  await dirInput.press("Enter");
  await pickRow("Size the averaging region by?", "Radius");
  const radiusInput = await waitInput("Gauge radius");
  await radiusInput.fill("1");
  await radiusInput.press("Enter");
  const gaugeName = await waitInput("Monitor name");
  const gaugePrefill = await gaugeName.inputValue();
  ok("strain-gauge InputBox is prefilled with a name", /strain gauge at \(/.test(gaugePrefill), { gaugePrefill });
  await gaugeName.press("Enter");
  const afterGauge = await waitMonitors(3);
  const gauge = afterGauge.find((m) => m.source?.type === "strainGauge");
  ok("strain-gauge monitor wrote its source to the case sidecar", !!gauge && gauge.source.variable === "DISPLACEMENT" && Array.isArray(gauge.source.coordinates) && gauge.source.coordinates.length === 3 && Array.isArray(gauge.source.direction) && gauge.source.direction.join(",") === "1,0,0" && gauge.source.radius === 1 && gauge.source.gaugeLength === undefined, { gauge });
  ok("no webview page error during the monitor authoring flows", pageErrors.length === 0, { pageErrors });
} catch (error) {
  console.error(error);
  await h.page.screenshot({ path: join(ROOT, "out/host/monitor-authoring-fail.png") }).catch(() => {});
  process.exitCode = 1;
} finally {
  await h.stop();
}

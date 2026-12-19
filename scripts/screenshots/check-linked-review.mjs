// Chromium check for the linked contour/curve review increment (roadmap item 1):
// the embedded Plots pane follows a saved run's physical time, marks the
// load–unload branch by time rather than repeated X displacement, shows gaps and
// disables the jump when time cannot be resolved, exposes the field/component/
// time/value strip and external legend, and docks below the model at 600 CSS px
// with Selection open while keeping Box, legend and playback reachable.
//
// Uses the real webview + plots bundles through the screenshot harness; the
// host bridge and the saved-run result dataset are fixtures, not a solver run.
// Run after `npm run compile` and `npm run build:tests`.
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";

const require = createRequire(import.meta.url);
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const { chromium } = require("playwright-core");
const { evaluatePlot, displayPlot } = require(path.join(root, "out/parser/plot/numerics.js"));

const dir = fs.mkdtempSync(path.join(os.tmpdir(), "linked-review-"));
const harnessDir = fs.mkdtempSync(path.join(root, "out", "linked-review-harness-"));
const meshPath = path.join(dir, "Run_0_0.mdpa");
fs.writeFileSync(meshPath, "Begin Nodes\n1 0 0 0\n2 1 0 0\n3 0 1 0\nEnd Nodes\nBegin Elements Element2D3N\n1 0 1 2 3\nEnd Elements\nBegin NodalData REACTION\n1 0 5\n2 0 10\n3 0 15\nEnd NodalData\n");

const run = {
  recordPath: path.join(dir, ".kkss-execution.json"),
  runId: "run-cycle",
  ownerId: "engine-mount-study",
  requestId: "request-cycle",
  receiptRevision: `sha256:${"a".repeat(64)}`,
  sourceRevision: `sha256:${"b".repeat(64)}`,
};
const sourcePath = path.join(dir, "Run_0_0.vtk");
const times = [0, 0.5, 1, 1.5, 2, 2.5, 3];
const displacements = [0, 1, 2, 3, 2, 0.5, 0];
const reactions = [0, 5, 10, 15, 8, null, 1];
const table = {
  columns: [
    { id: "time", label: "Physical time", type: "number", unit: "s", domain: "physicalTime" },
    { id: "frame", label: "Frame index", type: "number", domain: "frameIndex" },
    { id: "disp", label: "DISPLACEMENT_X", type: "number", unit: "mm" },
    { id: "reaction", label: "REACTION_Y", type: "number", unit: "N" },
  ],
  rows: times.map((time, frameIndex) => [time, frameIndex, displacements[frameIndex], reactions[frameIndex]]),
  origins: times.map((time, frameIndex) => ({
    source: "owned",
    frameIndex,
    time,
    timeUnit: "s",
    runId: run.runId,
    sourceRevision: run.sourceRevision,
    entityKind: "Nodes",
    entityId: 1,
  })),
  diagnostics: [],
};
const recipe = {
  version: 1,
  sources: [{ id: "owned", type: "history", path: sourcePath, kind: "Nodal", entityId: 1, variable: "REACTION", times, timeUnit: "s", run }],
  series: [{ id: "curve", source: "owned", name: "Reaction vs displacement", x: "disp", y: "reaction", color: "#4e9af1" }],
  presentation: { family: "line", title: "Engine mount · load–unload reaction" },
};
const dataset = displayPlot(evaluatePlot(recipe, { owned: table }));
const noTimesRecipe = JSON.parse(JSON.stringify(recipe));
delete noTimesRecipe.sources[0].times;

let browser, page, errors = [];
try {
  execFileSync(process.execPath, ["scripts/screenshots/build-harness.mjs"], {
    cwd: root,
    env: { ...process.env, HARNESS_MESH: meshPath, HARNESS_OUT: harnessDir },
    stdio: "ignore",
  });
  browser = await chromium.launch({
    executablePath: process.env.CHROMIUM_PATH || "/home/vicente/.cache/ms-playwright/chromium-1243/chrome-linux64/chrome",
    args: ["--no-sandbox", "--use-angle=swiftshader", "--enable-unsafe-swiftshader"],
  });
  page = await browser.newPage({ viewport: { width: 1400, height: 900 } });
  page.setDefaultTimeout(30000);
  page.on("pageerror", (error) => errors.push(error.message));
  await page.goto(`file://${path.join(harnessDir, "index.html")}`);
  await page.waitForSelector("#app", { state: "visible" });
  await page.waitForFunction(() => (document.getElementById("stats")?.textContent ?? "").includes("3"));

  await page.evaluate(({ sourcePath, recipe, dataset, noTimesRecipe, times }) => {
    const revive = (value) => {
      if (value && typeof value === "object") {
        if (value.__ta) return new self[value.__ta](value.data);
        if (Array.isArray(value)) return value.map(revive);
        const out = {};
        for (const key of Object.keys(value)) out[key] = revive(value[key]);
        return out;
      }
      return value;
    };
    const model = revive(window.HARNESS_MESSAGES.find((message) => message.type === "model").model);
    const state = { recipe, noTimesRecipe, dataset, times, frameIndex: 0, picks: [], sourcePath };
    window.__linkedState = state;
    window.__linkedModel = model;
    const send = (message) => window.postMessage(message, "*");
    const context = () => ({
      path: sourcePath,
      frameIndex: state.frameIndex,
      hasTimeline: true,
      timelineId: "cycle-timeline",
      stepLabel: `frame-${state.frameIndex}`,
      stepLabelKind: "step",
      fields: [{ variable: "REACTION", kind: "Nodal", components: 1, unit: "N" }],
      parts: [],
    });
    const postContext = () => send({ type: "plotContext", context: context() });
    const postFrame = (frameIndex, plotNavigation) => send({
      type: "vtkFrame",
      fileName: "Run_0_0.vtk",
      model,
      frameIndex,
      stepLabel: String(frameIndex),
      totalFrames: times.length,
      stepLabelKind: "step",
      ...(plotNavigation ? { plotNavigation } : {}),
    });
    window.HARNESS_POST = (msg) => {
      if (!msg || typeof msg.type !== "string") return;
      if (msg.type === "plotOpen") {
        postContext();
        send({ type: "plotReveal" });
      } else if (msg.type === "plotContextRequest") {
        postContext();
      } else if (msg.type === "plotReady") {
        postContext();
        send({ type: "plotRecipe", recipe: state.recipe, evaluate: true });
      } else if (msg.type === "plotEvaluate") {
        send({ type: "plotResult", requestId: msg.requestId, dataset: { ...state.dataset, recipe: msg.recipe }, complete: true });
      } else if (msg.type === "vtkRequestFrame") {
        state.frameIndex = msg.frameIndex;
        postFrame(msg.frameIndex);
        postContext();
      } else if (msg.type === "plotPick") {
        state.picks.push(msg);
        const origin = msg.origin || {};
        if (origin.frameIndex !== undefined) {
          state.frameIndex = origin.frameIndex;
          postFrame(origin.frameIndex, {
            run: { runId: origin.runId ?? "run-cycle" },
            entityKind: origin.entityKind,
            entityId: origin.entityId,
            submodelpart: origin.submodelpart,
          });
          postContext();
        }
      }
    };
    send({ type: "vtkGroup", fileName: "Run_0_0.vtk", group: { modelPartName: "Run", steps: times.map((_, index) => String(index)), subParts: [], ranks: [0] } });
    postFrame(0);
    postContext();
  }, { sourcePath, recipe, dataset, noTimesRecipe, times });

  const host = async (message) => page.evaluate((payload) => window.postMessage(payload, "*"), message);
  const plotReady = async () => {
    await page.waitForFunction(() => document.querySelector("#plot-status")?.textContent.includes("full-resolution points") && !document.querySelector("#plot-status").textContent.startsWith("Partial"));
    await page.waitForFunction(() => document.querySelector("#plot-chart")?.data?.length > 0 && document.querySelector("#plot-chart").getAttribute("aria-busy") !== "true");
  };
  const marker = () => page.evaluate(() => {
    const trace = document.querySelector("#plot-chart")?.data?.find((item) => item.name === "Current frame");
    return trace ? { x: trace.x, y: trace.y, symbol: trace.marker?.symbol, frame: trace.customdata?.[0]?.origin?.frameIndex } : null;
  });
  const strip = () => page.evaluate(() => {
    const element = document.querySelector("#plot-linked-strip");
    const cells = Object.fromEntries([...element.querySelectorAll(".plot-linked-cell")].map((cell) => [cell.querySelector(".plot-linked-label")?.textContent, cell.querySelector(".plot-linked-value")?.textContent]));
    const jump = element.querySelector(".plot-linked-jump");
    return { hidden: element.hidden, status: element.dataset.status, cells, jumpDisabled: jump?.disabled ?? null, jumpText: jump?.textContent, reason: element.querySelector(".plot-linked-reason")?.textContent ?? null };
  });
  const scrub = async (index) => {
    await page.locator("#tl-scrub").evaluate((element, value) => { element.value = String(value); element.dispatchEvent(new Event("input", { bubbles: true })); }, index);
    await page.waitForFunction((value) => document.querySelector("#tl-scrub")?.value === String(value), index);
    await page.waitForFunction(() => document.querySelector("#plot-status")?.textContent.includes("full-resolution points"));
  };

  await page.click('#toolbar button[data-action="plots"]');
  await page.waitForFunction(() => document.querySelector("#plot-pane") && !document.querySelector("#plot-pane").classList.contains("hidden"));
  await plotReady();
  assert.equal(await page.evaluate(() => document.querySelector("#viewport").classList.contains("plot-vertical")), true, "wide view docks the plot beside the model");
  assert.equal(await page.evaluate(() => document.querySelector("#plot-linked-strip").hidden), false, "linked strip is shown for the bound run in its owning preview");
  const loadStrip = await strip();
  assert.equal(loadStrip.cells.Field, "REACTION");
  assert.equal(loadStrip.cells.Component, "Y");
  assert.equal(loadStrip.cells["Physical time"], "0 [s]");
  assert.equal(loadStrip.cells["Current value"], "0 [N]");
  assert.equal(loadStrip.jumpDisabled, false);
  const loadMarker = await marker();
  assert.deepEqual(loadMarker?.x, [0]);
  assert.deepEqual(loadMarker?.y, [0]);
  assert.equal(loadMarker?.symbol, "diamond");
  assert.equal(loadMarker?.frame, 0);
  const seriesSymbol = await page.evaluate(() => document.querySelector("#plot-chart")?.data?.[0]?.marker?.symbol);
  assert.notEqual(loadMarker?.symbol, seriesSymbol, "the linked marker shape is distinct from the curve marker");
  const activeControl = await page.evaluate(() => {
    const active = [...document.querySelectorAll("#plot-curves .plot-curve-select.active")];
    return { count: active.length, pressed: active[0]?.getAttribute("aria-pressed"), background: active[0] ? getComputedStyle(active[0]).backgroundColor : null };
  });
  assert.equal(activeControl.count, 1);
  assert.equal(activeControl.pressed, "true");
  assert.equal(activeControl.background, "rgb(0, 120, 212)", "the active curve control uses the single accent fill");

  // 1. Load–unload cycle: same displacement x=2 twice, different reactions by the owning run's time.
  await scrub(2);
  await page.waitForFunction(() => document.querySelector("#plot-chart")?.data?.find((item) => item.name === "Current frame")?.customdata?.[0]?.origin?.frameIndex === 2);
  assert.deepEqual((await strip()).cells, { Field: "REACTION", Component: "Y", "Physical time": "1 [s]", "Current value": "10 [N]" });
  assert.deepEqual((await marker())?.x, [2]);
  assert.deepEqual((await marker())?.y, [10]);
  await scrub(4);
  await page.waitForFunction(() => document.querySelector("#plot-chart")?.data?.find((item) => item.name === "Current frame")?.customdata?.[0]?.origin?.frameIndex === 4);
  assert.deepEqual((await strip()).cells, { Field: "REACTION", Component: "Y", "Physical time": "2 [s]", "Current value": "8 [N]" });
  assert.deepEqual((await marker())?.x, [2], "the same displacement on the unload branch");
  assert.deepEqual((await marker())?.y, [8], "the unload reaction, selected by time rather than x");
  assert.equal((await marker())?.frame, 4);

  // 2. Missing data is a visible gap with no marker; the recorded frame still exists.
  await scrub(5);
  await page.waitForFunction(() => document.querySelector("#plot-linked-strip")?.dataset.status === "gap");
  const gapStrip = await strip();
  assert.equal(gapStrip.cells["Current value"], "Gap [N]");
  assert.match(gapStrip.reason ?? "", /gap/i);
  assert.equal(await marker(), null, "a gap draws no linked marker");
  assert.equal(gapStrip.jumpDisabled, false, "a gap still has a recorded matching frame");

  // 3. Selecting a recorded sample returns to its matching frame through the existing plotPick contract.
  await page.getByText("Plotted samples", { exact: true }).click();
  await page.waitForFunction(() => document.querySelectorAll("#plot-samples tr").length > 1);
  const priorPicks = await page.evaluate(() => window.__linkedState.picks.length);
  await page.locator("#plot-samples tr").nth(3).getByRole("button", { name: "Show in mesh", exact: true }).click();
  await page.waitForFunction((count) => window.__linkedState.picks.length > count, priorPicks);
  assert.equal(await page.evaluate(() => window.__linkedState.picks.at(-1).origin.frameIndex), 2);
  await page.waitForFunction(() => document.querySelector("#tl-scrub")?.value === "2");
  assert.equal((await strip()).cells["Current value"], "10 [N]");

  // 4. Unresolved physical time disables the jump and shows why.
  await page.evaluate((variant) => {
    window.__linkedState.recipe = variant;
    window.__linkedState.noTimesRecipe = variant;
    window.postMessage({ type: "plotRecipe", recipe: variant, evaluate: true }, "*");
  }, noTimesRecipe);
  await plotReady();
  await page.waitForFunction(() => document.querySelector("#plot-linked-strip")?.dataset.status === "unresolved");
  const unresolved = await strip();
  assert.equal(unresolved.jumpDisabled, true);
  assert.match(unresolved.reason ?? "", /Physical time cannot be resolved/);
  await page.evaluate((mainRecipe) => {
    window.__linkedState.recipe = mainRecipe;
    window.postMessage({ type: "plotRecipe", recipe: mainRecipe, evaluate: true }, "*");
  }, recipe);
  await plotReady();
  await page.waitForFunction(() => document.querySelector("#plot-linked-strip")?.dataset.status === "ready");
  await scrub(2);

  // 5. External legend: title + units outside the chart, full accessible name and compact short form.
  const wideLegend = await page.evaluate(() => {
    const legend = document.querySelector("#plot-legend");
    const title = legend.querySelector(".plot-legend-title");
    const legendBox = legend.getBoundingClientRect();
    const chartBox = document.querySelector("#plot-chart").getBoundingClientRect();
    return {
      text: legend.innerText,
      aria: title.getAttribute("aria-label"),
      titleText: title.innerText.trim(),
      fullDisplay: getComputedStyle(legend.querySelector(".plot-legend-title-full")).display,
      shortDisplay: getComputedStyle(legend.querySelector(".plot-legend-title-short")).display,
      chartOutside: !document.querySelector("#plot-chart").contains(legend),
      outsideBounds: legendBox.top >= chartBox.bottom - 1 || legendBox.bottom <= chartBox.top + 1,
      background: getComputedStyle(legend).backgroundColor,
      showLegend: document.querySelector("#plot-chart").layout?.showlegend,
    };
  });
  assert.equal(wideLegend.chartOutside, true);
  assert.equal(wideLegend.outsideBounds, true, "the legend block sits outside the plot bounds");
  assert.notEqual(wideLegend.background, "rgba(0, 0, 0, 0)", "the legend has its own quiet background");
  assert.equal(wideLegend.showLegend, false);
  assert.equal(wideLegend.aria, "Engine mount · load–unload reaction");
  assert.match(wideLegend.text, /\[N\]/);
  assert.equal(wideLegend.fullDisplay, "inline");
  assert.equal(wideLegend.shortDisplay, "none");

  // 6. Narrow view at 600 CSS px with Selection open: dock curve below, shorten title, keep controls reachable.
  await page.click('#toolbar button[data-action="selection"]');
  await page.waitForSelector("#selection-panel", { state: "visible" });
  const selectionVisible = await page.isVisible("#selection-panel");
  assert.equal(selectionVisible, true);
  await page.setViewportSize({ width: 600, height: 900 });
  await page.waitForFunction(() => !document.querySelector("#viewport").classList.contains("plot-vertical"));
  await page.waitForTimeout(400);
  const narrowGeometry = await page.evaluate(() => {
    const vtk = document.querySelector("#vtk-sub").getBoundingClientRect();
    const plot = document.querySelector("#plot-pane").getBoundingClientRect();
    return { vertical: document.querySelector("#viewport").classList.contains("plot-vertical"), vtk: { left: vtk.left, right: vtk.right, top: vtk.top, bottom: vtk.bottom, width: vtk.width }, plot: { left: plot.left, right: plot.right, top: plot.top, bottom: plot.bottom, width: plot.width } };
  });
  assert.equal(narrowGeometry.vertical, false);
  assert.ok(narrowGeometry.plot.top >= narrowGeometry.vtk.bottom - 2, `plot docks below the model: ${JSON.stringify(narrowGeometry)}`);
  assert.ok(Math.abs(narrowGeometry.plot.width - narrowGeometry.vtk.width) <= 3, `plot spans the narrow model width: ${JSON.stringify(narrowGeometry)}`);
  const narrowLegend = await page.evaluate(() => {
    const legend = document.querySelector("#plot-legend");
    const title = legend.querySelector(".plot-legend-title");
    return {
      text: legend.innerText,
      aria: title.getAttribute("aria-label"),
      titleText: title.innerText.trim(),
      fullDisplay: getComputedStyle(legend.querySelector(".plot-legend-title-full")).display,
      shortDisplay: getComputedStyle(legend.querySelector(".plot-legend-title-short")).display,
    };
  });
  assert.equal(narrowLegend.fullDisplay, "none");
  assert.equal(narrowLegend.shortDisplay, "inline");
  assert.ok(narrowLegend.titleText.length < wideLegend.aria.length && narrowLegend.titleText.endsWith("…"), narrowLegend.titleText);
  assert.equal(narrowLegend.aria, wideLegend.aria, "the full title remains the accessible name");
  assert.match(narrowLegend.text, /\[N\]/, "units survive the compact title");

  const reachable = async (selector, label) => {
    const locator = page.locator(selector).first();
    await locator.scrollIntoViewIfNeeded();
    const box = await locator.boundingBox();
    assert.ok(box && box.width > 0 && box.height > 0, `${label} has a visible box`);
    assert.ok(box.x >= -1 && box.y >= -1 && box.x + box.width <= 601 && box.y + box.height <= 901, `${label} stays inside the 600px viewport: ${JSON.stringify(box)}`);
    const hit = await page.evaluate(({ x, y }) => {
      const element = document.elementFromPoint(x, y);
      return element ? { tag: element.tagName, id: element.id, text: (element.textContent ?? "").slice(0, 30) } : null;
    }, { x: box.x + box.width / 2, y: box.y + box.height / 2 });
    assert.ok(hit && await locator.evaluate((element, point) => {
      const top = document.elementFromPoint(point.x, point.y);
      return top === element || element.contains(top);
    }, { x: box.x + box.width / 2, y: box.y + box.height / 2 }), `${label} is reachable at its centre (hit ${JSON.stringify(hit)})`);
  };
  await reachable('#selection-panel .ui-seg:has-text("Box")', "Selection Box control");
  await reachable("#plot-legend .plot-legend-item", "plot legend");
  await reachable("#tl-prev", "timeline playback previous button");
  await reachable("#tl-play", "timeline playback play button");
  await reachable("#tl-next", "timeline playback next button");

  // 7. Widening restores the previous placement (beside) and the full legend title.
  await page.setViewportSize({ width: 1400, height: 900 });
  await page.waitForFunction(() => document.querySelector("#viewport").classList.contains("plot-vertical"));
  await page.waitForTimeout(300);
  const restored = await page.evaluate(() => {
    const vtk = document.querySelector("#vtk-sub").getBoundingClientRect();
    const plot = document.querySelector("#plot-pane").getBoundingClientRect();
    return { vertical: document.querySelector("#viewport").classList.contains("plot-vertical"), vtkRight: vtk.right, plotLeft: plot.left, fullDisplay: getComputedStyle(document.querySelector(".plot-legend-title-full")).display };
  });
  assert.equal(restored.vertical, true);
  assert.ok(restored.plotLeft >= restored.vtkRight - 2, `widening restores the beside placement: ${JSON.stringify(restored)}`);
  assert.equal(restored.fullDisplay, "inline");

  assert.deepEqual(errors, []);
  console.log(JSON.stringify({
    linkedReview: true,
    strip: { field: "REACTION", component: "Y", physicalTime: "1 [s]", value: "10 [N]" },
    loadUnloadBranches: { loadFrame2: 10, unloadFrame4: 8 },
    gap: true,
    unresolvedJumpDisabled: true,
    recordedSampleJumpFrame: 2,
    externalLegend: true,
    narrow: { width: 600, dockedBelow: true, selectionOpen: true, shortenedTitle: narrowLegend.titleText, ariaFull: narrowLegend.aria, reachable: ["Box", "legend", "playback"] },
    restoredWide: true,
  }, null, 2));
} catch (error) {
  if (page) {
    console.error("linked-review failure:", error?.message ?? error);
    console.error("pageErrors:", errors);
    console.error("status:", await page.evaluate(() => document.getElementById("plot-status")?.textContent ?? "").catch(() => "?"));
    console.error("sent tail:", await page.evaluate(() => (window.SENT_MESSAGES ?? []).slice(-12).map((message) => message.type)).catch(() => "?"));
    console.error("appReady:", await page.evaluate(() => ({ plotReady: document.getElementById("plot-app")?.dataset.plotReady, paneHidden: document.getElementById("plot-pane")?.classList.contains("hidden"), hasPlotly: typeof window.Plotly })).catch(() => "?"));
  }
  throw error;
} finally {
  await browser?.close();
  fs.rmSync(dir, { recursive: true, force: true });
  fs.rmSync(harnessDir, { recursive: true, force: true });
}

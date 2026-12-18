// Roadmap item 27: the packaged VS Code preview's Problemtype sidebar drives
// the Parameters card and expression values in numeric fields, and the host
// persists both to <stem>.kratoscase.json. Exercises the real webview and
// extension host rather than the Chromium harness (check-case-expressions.mjs).
//
// Package first (`npm run package` and `vsce package -o out/host/ext.vsix`),
// then:
//   PATH=<dir with code-server> NODE_PATH=<dir with playwright-core> node scripts/vscode-host/sidebar-expressions.mjs
import { copyFileSync, mkdirSync, readFileSync, rmSync } from "node:fs";
import { join } from "node:path";
import { ROOT, startHost, palette, openFile, webviewFrame } from "./host.mjs";

const ws = join(ROOT, "out/host/ws-expressions");
rmSync(ws, { recursive: true, force: true });
mkdirSync(ws, { recursive: true });
copyFileSync(join(ROOT, "src/test/fixtures/mdpa/beam_frame.mdpa"), join(ws, "frame.mdpa"));
const caseFile = join(ws, "frame.kratoscase.json");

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
const hasString = (value, wanted) => {
  if (typeof value === "string") return value === wanted;
  if (!value || typeof value !== "object") return false;
  return Array.isArray(value) ? value.some((v) => hasString(v, wanted)) : Object.values(value).some((v) => hasString(v, wanted));
};
const hasNumber = (value, wanted) => {
  if (typeof value === "number") return value === wanted;
  if (!value || typeof value !== "object") return false;
  return Array.isArray(value) ? value.some((v) => hasNumber(v, wanted)) : Object.values(value).some((v) => hasNumber(v, wanted));
};
try {
  await openFile(h.page, "frame.mdpa");
  await palette(h.page, "Open MDPA Preview");
  const f = await webviewFrame(h.page, "#render-root", 60000);
  await f.waitForFunction(() => (document.querySelector("#stats")?.textContent ?? "").includes("Nodes"), null, { timeout: 60000 });
  await f.waitForSelector("#pt-select", { timeout: 30000 });
  await f.selectOption("#pt-select", "structural");
  await h.page.waitForTimeout(1000);

  // Open the Parameters card and add a row through its real Add parameter button.
  const opened = await f.evaluate(() => {
    const card = [...document.querySelectorAll("#pt-forms .pt-card")].find((c) =>
      [...c.querySelectorAll(".pt-card-title")].some((t) => t.textContent.trim() === "Parameters")
    );
    card?.querySelector(".edit-form-title")?.click();
    return !!card;
  });
  ok("packaged sidebar renders the Parameters card", opened);
  await h.page.waitForTimeout(400);
  const added = await f.evaluate(() => {
    const card = [...document.querySelectorAll("#pt-forms .pt-card")].find((c) =>
      [...c.querySelectorAll(".pt-card-title")].some((t) => t.textContent.trim() === "Parameters")
    );
    const button = [...(card?.querySelectorAll(".panel-btn") ?? [])].find((b) => /Add parameter/.test(b.textContent ?? ""));
    button?.click();
    return !!button;
  });
  ok("Add parameter creates a Parameters row", added && (await f.locator("#pt-forms .pt-param-row").count()) === 1, { rows: await f.locator("#pt-forms .pt-param-row").count() });
  const inputs = f.locator("#pt-forms .pt-param-row input");
  await inputs.nth(0).fill("L");
  await inputs.nth(0).press("Tab");
  await inputs.nth(1).fill("2[m]");
  await inputs.nth(1).press("Tab");
  await h.page.waitForTimeout(600);
  const preview = await f.locator("#pt-forms .pt-param-row .pt-param-result").innerText();
  ok("Parameters row shows a live evaluated preview", /2/.test(preview), { preview });

  // Numeric Problem data fields are text inputs and accept an expression over L.
  const numeric = f.locator("#pt-forms .pt-card .pt-field input[type=text]").first();
  ok("Problemtype numeric field is a text input (no spinner arrows)", (await numeric.count()) === 1 && (await numeric.getAttribute("type")) === "text");
  await numeric.fill("L * 2");
  await numeric.press("Tab");
  const withExpr = await waitCase(
    (state) => JSON.stringify(state.parameters ?? []) === JSON.stringify([{ name: "L", expr: "2[m]" }]) && hasString(state, "L * 2"),
    "parameter L and the expression value"
  );
  ok("host persisted the parameter and expression text in the case file", true, { parameters: withExpr.parameters });
  await numeric.fill("7.5");
  await numeric.press("Tab");
  const withNumber = await waitCase(
    (state) => JSON.stringify(state.parameters ?? []) === JSON.stringify([{ name: "L", expr: "2[m]" }]) && hasNumber(state, 7.5) && !hasString(state, "L * 2"),
    "plain number 7.5"
  );
  ok("host persisted a plain number as a number again", true, { valuesPreview: JSON.stringify(withNumber.values ?? {}).slice(0, 160) });
  ok("no webview page error during the sidebar expression flow", pageErrors.length === 0, { pageErrors });
} catch (error) {
  console.error(error);
  await h.page.screenshot({ path: join(ROOT, "out/host/sidebar-expressions-fail.png") }).catch(() => {});
  process.exitCode = 1;
} finally {
  await h.stop();
}

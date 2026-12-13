// Chromium check for roadmap item 105 (suggested end time from
// flow-through time): the estimate box renders the host's suggestion with a
// **Use it** button, clicking it writes the value into the case's end-time
// field (and posts the updated state), and no suggestion means no button. The
// host computes the suggestion in `estimateTimeStep` (pinned numerically in
// timeStepEstimate.test.ts); the harness has no host, so the check posts the
// `ptEstimate` message the way the host would — the same seam the streamline
// and ALE checks use for host replies.
//
// Run (after `npm run compile` + `node scripts/screenshots/build-harness.mjs`):
//   NODE_PATH=<dir with playwright-core> CHROMIUM_PATH=... node scripts/screenshots/check-end-time-suggestion.mjs
import path from "node:path";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const harnessDir = path.resolve(process.cwd(), "out/screenshot-harness");
const browser = await (async () => {
  const { chromium } = require("playwright-core");
  return chromium.launch({
    executablePath: process.env.CHROMIUM_PATH,
    args: ["--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--no-sandbox"],
  });
})();
const page = await browser.newPage({ viewport: { width: 1680, height: 1000 } });
const errors = [];
page.on("pageerror", (e) => errors.push(e.message));
const fail = (m) => {
  throw new Error(m);
};
const last = async () => (await page.evaluate(() => (window.SENT_MESSAGES ?? []).filter((m) => m.type === "ptState").pop()))?.state;
const estimateText = () => page.evaluate(() => document.getElementById("pt-estimate")?.textContent ?? "");
try {
  await page.goto("file://" + path.join(harnessDir, "index.html"));
  await page.waitForSelector("#pt-select", { timeout: 30000 });
  await page.selectOption("#pt-select", "fluid");
  await page.waitForTimeout(800);

  // The host's estimate with a suggestion: line plus Use button.
  await page.evaluate(() => {
    window.SENT_MESSAGES = [];
    window.postMessage(
      {
        type: "ptEstimate",
        lines: ["Convective estimate: dt ≈ 0.45.", "Suggested end time: 25 (5 flow-through times) → 56 steps at the estimate."],
        suggestion: { endTime: 25, label: "25" },
      },
      "*"
    );
  });
  await page.waitForTimeout(400);
  if (!/Suggested end time: 25/.test(await estimateText())) fail("suggestion line not rendered");
  const useBtn = await page.evaluateHandle(() =>
    [...document.querySelectorAll("#pt-estimate button")].find((b) => (b.textContent ?? "").startsWith("Use suggested end time"))
  );
  if (!useBtn) fail("no Use button on the suggestion");
  console.log("ok: the estimate renders the suggestion with a Use button");

  // Use it writes the value into the case and posts the updated state.
  await useBtn.click();
  await page.waitForTimeout(700);
  const written = await page.evaluate(() => document.querySelector('[data-field="endTime"] input')?.value);
  const posted = (await last())?.values?.problem?.endTime;
  if (Number(written) !== 25 || posted !== 25) {
    fail(`Use it did not write the value (input ${written}, posted ${posted})`);
  }
  console.log("ok: Use it writes endTime = 25 and posts the state");

  // No suggestion means lines only, no button.
  await page.evaluate(() => {
    window.postMessage({ type: "ptEstimate", lines: ["Convective estimate: dt ≈ 0.45."] }, "*");
  });
  await page.waitForTimeout(400);
  if ((await page.evaluate(() => document.querySelectorAll("#pt-estimate button").length)) !== 0) {
    fail("a button lingers without a suggestion");
  }
  console.log("ok: no suggestion, no button");

  if (errors.length) fail("page errors: " + errors.join("; "));
  console.log("check-end-time-suggestion: ok");
} finally {
  await browser.close();
}

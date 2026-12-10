// Harness check for the time-value forms (roadmap item 56): a table-capable
// field takes a time table through a grid (rows land in the case state as a
// {"table": text} marker, Constant… leaves the mode), a temporal field keeps a
// Kratos function of t as text and previews it, and the Import CSV… button asks
// the host for a file.
// Run (after `npm run compile` + `node scripts/screenshots/build-harness.mjs`):
//   CHROMIUM_PATH=... NODE_PATH=... node scripts/screenshots/check-time-value-grid.mjs
import path from "node:path";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const { chromium } = require("playwright-core");
const harnessDir = path.resolve(process.cwd(), "out/screenshot-harness");
const browser = await chromium.launch({
  executablePath: process.env.CHROMIUM_PATH,
  args: ["--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--no-sandbox"],
});
const page = await browser.newPage({ viewport: { width: 1680, height: 1000 } });
const errors = [];
page.on("pageerror", (e) => errors.push(e.message));
const fail = (m) => {
  throw new Error(m);
};
const last = async () => (await page.evaluate(() => (window.SENT_MESSAGES ?? []).filter((m) => m.type === "ptState").pop()))?.state;
try {
  await page.goto("file://" + path.join(harnessDir, "index.html"));
  await page.waitForSelector('#pt-assignments .pt-assign[data-condition-id="displacement"]', { timeout: 30000 });
  await page.waitForTimeout(400);

  // The displacement row's value field is a table-capable vector3: one Table…
  // per free component, labelled by axis.
  const row = page.locator('#pt-assignments .pt-assign[data-condition-id="displacement"]');
  const tableButtons = row.locator('button:has-text("Table…")');
  if ((await tableButtons.count()) !== 3) fail(`expected 3 component Table… buttons, got ${await tableButtons.count()}`);
  await tableButtons.first().click();
  await page.waitForTimeout(400);
  // The X component is a table now: its chip and its grid are on the row.
  const chip = row.locator('.pt-chip:has-text("table x")');
  if ((await chip.count()) !== 1) fail("no table chip for the x component");
  const grid = row.locator(".pt-table-grid");
  if ((await grid.count()) !== 1) fail("no table grid on the displacement row");
  // The grid starts with one empty row pair; fill it and add a second.
  const cells = grid.locator(".pt-table-row input");
  if ((await cells.count()) < 2) fail("the grid does not start with a row pair");
  await cells.nth(0).fill("0");
  await cells.nth(1).fill("0");
  await row.locator('button:has-text("Add row")').click();
  await page.waitForTimeout(200);
  const cells2 = grid.locator(".pt-table-row input");
  await cells2.nth(2).fill("1");
  await cells2.nth(3).fill("0.5");
  await page.waitForTimeout(700);
  let st = await last();
  const xv = st?.assignments?.find((a) => a.conditionId === "displacement")?.values?.value?.[0];
  if (!xv || xv.table !== "0,0; 1,0.5") fail("table text not posted: " + JSON.stringify(xv));
  // Constant… leaves table mode.
  await row.locator('button:has-text("Constant…")').click();
  await page.waitForTimeout(400);
  st = await last();
  const xv2 = st?.assignments?.find((a) => a.conditionId === "displacement")?.values?.value?.[0];
  if (xv2 !== 0) fail("Constant… did not restore a number: " + JSON.stringify(xv2));

  // The scalar surface pressure is temporal (a function is kept, no table);
  // the scalar NODAL constraint is the table-capable one: seed it through a
  // host-delivered case state, exactly as the VS Code bridge would.
  await page.evaluate(
    (s) => window.dispatchEvent(new MessageEvent("message", { data: { type: "ptCase", state: s } })),
    {
      ...(await last()),
      assignments: [
        ...(await last()).assignments,
        { conditionId: "pressure", smpPath: "CONTACT_Contact_Auto1", values: { value: { table: "0,1000; 2,2000" }, constrained: true } },
      ],
    }
  );
  await page.waitForTimeout(400);
  const pressureRow = page.locator('#pt-assignments .pt-assign[data-condition-id="pressure"]');
  if ((await pressureRow.count()) !== 1) fail("no seeded pressure row");
  if ((await pressureRow.locator(".pt-table-grid").count()) !== 1) fail("no grid on the seeded scalar table");
  const pvalues = await pressureRow.locator(".pt-table-row input").evaluateAll((inputs) => inputs.map((i) => i.value));
  if (JSON.stringify(pvalues) !== JSON.stringify(["0", "1000", "2", "2000"])) fail("seeded table rows wrong: " + JSON.stringify(pvalues));
  // Import CSV… asks the host for a file, addressed by key.
  await pressureRow.locator('button:has-text("Import CSV…")').click();
  await page.waitForTimeout(400);
  const sent = await page.evaluate(() => (window.SENT_MESSAGES ?? []).filter((m) => m.type === "ptTableImport").pop());
  if (!sent || typeof sent.key !== "string") fail("Import CSV… did not ask the host: " + JSON.stringify(sent));

  // A temporal field keeps a Kratos function and previews it.
  await page.waitForSelector('#pt-forms .pt-card', { timeout: 10000 });
  const modulus = page.locator('#pt-assignments .pt-assign[data-condition-id="selfWeight"] input.edit-num').first();
  await modulus.fill("9.81 + 0.1*t");
  await modulus.dispatchEvent("change");
  await page.waitForTimeout(700);
  st = await last();
  const mv = st?.assignments?.find((a) => a.conditionId === "selfWeight")?.values?.modulus;
  if (mv !== "9.81 + 0.1*t") fail("function not kept as text: " + JSON.stringify(mv));
  if ((await page.locator(".pt-fn-spark").count()) < 1) fail("no function preview curve");

  if (errors.length) fail("page errors: " + errors.join("; "));
  console.log("ok: time-value grid, chip/constant round trip, CSV import request and function preview");
} finally {
  await browser.close();
}

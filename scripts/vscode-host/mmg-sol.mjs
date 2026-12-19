// Roadmap item 75: a packaged VS Code open of a Medit .mesh with its sibling
// .sol metric opens one mesh carrying the metric as Nodal fields. The Node
// parser/pairing and mesh_convert round trip are covered by meditSol.test.ts;
// this check drives the installed extension's real editor and webview.
//
// Package first (`npm run package` and `vsce package -o out/host/ext.vsix`),
// then:
//   PATH=<dir with code-server> NODE_PATH=<dir with playwright-core> node scripts/vscode-host/mmg-sol.mjs
import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { ROOT, startHost, palette, openFile, webviewFrame } from "./host.mjs";

const MESH = `MeshVersionFormatted 2
Dimension 3
Vertices
4
0 0 0 1
1 0 0 1
0 1 0 1
0 0 1 1
Tetrahedra
1
1 2 3 4 1
End
`;
const SOL = `MeshVersionFormatted 2
Dimension 3
SolAtVertices
4
2 1 2
0.5 1 2 3
0.6 4 5 6
0.7 7 8 9
0.8 10 11 12
End
`;

const ws = join(ROOT, "out/host/ws-mmg-sol");
rmSync(ws, { recursive: true, force: true });
mkdirSync(ws, { recursive: true });
writeFileSync(join(ws, "metric.mesh"), MESH);
writeFileSync(join(ws, "metric.sol"), SOL);

const h = await startHost({ workspace: ws });
const pageErrors = [];
h.page.on("pageerror", (error) => pageErrors.push(error.message));
const ok = (name, pass, extra = {}) => {
  console.log(pass ? "PASS" : "FAIL", name, JSON.stringify(extra));
  if (!pass) process.exitCode = 1;
};
try {
  await openFile(h.page, "metric.mesh");
  await palette(h.page, "Open VTK Preview");
  const frame = await webviewFrame(h.page, "#render-root", 60000);
  await frame.waitForFunction(() => (document.querySelector("#stats")?.textContent ?? "").includes("Nodes"), null, { timeout: 60000 });
  await h.page.waitForTimeout(1500);
  const stats = (await frame.locator("#stats").innerText()).replace(/\s+/g, " ");
  ok("packaged open of metric.mesh loaded one mesh", /Nodes\s*4(?!\d)/.test(stats) && /Elements\s*1(?!\d)/.test(stats), { stats: stats.slice(0, 240) });
  await frame.click('#toolbar button[data-action="field"]');
  await frame.waitForSelector("#field-panel", { state: "visible", timeout: 10000 });
  const options = await frame.locator("#field-panel select option").allInnerTexts();
  const sol1 = options.find((label) => /SOL_1/.test(label));
  const sol2 = options.find((label) => /SOL_2/.test(label));
  ok("sibling .sol metric fields are attached to the mesh", !!sol1 && !!sol2, { options: options.slice(0, 8) });
  // The 3-component SOL_2 is a vector field: the Field panel offers its
  // component selector / magnitude, not just a scalar.
  ok("SOL_2 is exposed as a Nodal vector field", /Nodal, vec/.test(sol2 ?? ""), { sol2 });
  ok("no webview page error during the packaged open", pageErrors.length === 0, { pageErrors });
} catch (error) {
  console.error(error);
  await h.page.screenshot({ path: join(ROOT, "out/host/mmg-sol-fail.png") }).catch(() => {});
  process.exitCode = 1;
} finally {
  await h.stop();
}

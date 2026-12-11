/**
 * Headless view rendering (roadmap item 64): browser discovery, the size
 * policy, view resolution, the shared page, and the tool's no-browser paths.
 * Everything that needs a real Chromium is covered by the render-parity
 * check script instead, which runs where a browser exists.
 */

import assert from "node:assert/strict";
import * as fs from "node:fs";
import * as os from "node:os";
import * as path from "node:path";
import test from "node:test";

import {
  findHeadlessBrowser,
  fileMediaBase,
  findMediaDir,
  HEADLESS_MAX_SIDE,
  makeRenderDir,
  renderPageHtml,
  resolveRenderSize,
  resolveRenderView,
  taggedJson,
} from "../parser/headlessRender";
import { browserOrUnsupported } from "../viewRenderHost";
import { viewRender } from "../mcp/tools";

const NO_BROWSER = path.join(os.tmpdir(), "view-render-no-such-chromium-xyz");

test("an explicit missing binary is refused by name", () => {
  const r = findHeadlessBrowser(NO_BROWSER);
  assert.equal(r.ok, false);
  if (!r.ok) assert.match(r.reason, /No executable Chromium/);
});

test("the override env names a binary when it exists", { skip: process.platform === "win32" ? "posix paths" : false }, () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "view-render-bin-"));
  try {
    const fake = path.join(dir, "chromium");
    fs.writeFileSync(fake, "#!/bin/sh\necho hi\n");
    fs.chmodSync(fake, 0o755);
    process.env.KRATOS_VIEW_RENDER_BROWSER = fake;
    try {
      const r = findHeadlessBrowser();
      assert.equal(r.ok, true);
      if (r.ok) assert.equal(r.path, fake);
    } finally {
      delete process.env.KRATOS_VIEW_RENDER_BROWSER;
    }
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test("the size policy defaults, rounds, and refuses", () => {
  assert.deepEqual(resolveRenderSize(), { width: 1280, height: 720 });
  assert.deepEqual(resolveRenderSize(100.6, 200.4), { width: 101, height: 200 });
  assert.throws(() => resolveRenderSize(HEADLESS_MAX_SIDE + 1, 100), /4096/);
  assert.throws(() => resolveRenderSize(100, 0), /positive integers/);
  assert.throws(() => resolveRenderSize(NaN, 100), /positive integers/);
});

test("view resolution refuses two explicit sources", () => {
  assert.throws(
    () => resolveRenderView({ meshPath: "x.mdpa", viewState: {}, template: "t" }),
    /one of viewState, viewPath or template/
  );
});

test("an inline view validates through with warnings", () => {
  const r = resolveRenderView({ meshPath: "x.mdpa", viewState: { panes: [], bogusKey: 1 } });
  assert.equal(r.source, "viewState");
  assert.ok(r.view !== undefined);
});

test("a missing template names the available ones", () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "view-render-tmpl-"));
  try {
    fs.mkdirSync(path.join(dir, ".kratos", "recipes", "views"), { recursive: true });
    assert.throws(
      () => resolveRenderView({ meshPath: path.join(dir, "m.mdpa"), template: "nope", workspaceDirs: [dir] }),
      /No view template named "nope"/
    );
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test("a malformed view file is refused with the reason", () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "view-render-view-"));
  try {
    const file = path.join(dir, "v.kratosview.json");
    fs.writeFileSync(file, "{not json");
    assert.throws(() => resolveRenderView({ meshPath: "x.mdpa", viewPath: file }), /not valid JSON/);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test("no view anywhere renders the mesh as opened", () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "view-render-noview-"));
  try {
    const mesh = path.join(dir, "m.mdpa");
    fs.writeFileSync(mesh, "Begin Nodes\n1 0 0 0\nEnd Nodes\n");
    const r = resolveRenderView({ meshPath: mesh });
    assert.equal(r.source, "none");
    assert.equal(r.view, undefined);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test("typed arrays cross the page boundary tagged", () => {
  const json = taggedJson({ a: new Float32Array([1.5]), b: new Int32Array([2]), c: "x" });
  const back = JSON.parse(json) as { a: { __ta: string; data: number[] } };
  assert.equal(back.a.__ta, "Float32Array");
  assert.deepEqual(back.a.data, [1.5]);
});

test("the render page carries the bundle, the messages and the root", () => {
  const html = renderPageHtml({
    messages: { inlineJson: `{"type":"model"}` },
    mediaBase: "file:///media",
    themeVars: "--x: 1;",
  });
  assert.ok(html.includes('src="file:///media/webview.js"'));
  assert.ok(html.includes('id="render-root"'));
  assert.ok(html.includes("window.HARNESS_MESSAGES"));
  assert.ok(html.includes("window.postMessage(revive(msg)"));
});

test("findMediaDir locates the preview bundle from a build tree", () => {
  // Hermetic: the CI test legs do not all compile the bundle (Windows never
  // does — `compile` runs on Linux only), so this builds its own tree with a
  // stand-in `media/webview.js` instead of assuming the repo's own build.
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "view-render-media-"));
  try {
    const proj = path.join(dir, "proj");
    const media = path.join(proj, "media");
    fs.mkdirSync(path.join(proj, "out", "mcp"), { recursive: true });
    fs.mkdirSync(media, { recursive: true });
    fs.writeFileSync(path.join(media, "webview.js"), "// bundle");
    // From the project itself and from a nested build directory.
    assert.equal(findMediaDir(proj), media);
    assert.equal(findMediaDir(path.join(proj, "out", "mcp")), media);
    // No bundle anywhere: silent undefined, never an exception.
    assert.equal(findMediaDir(path.join(dir, "empty")), undefined);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test("makeRenderDir creates an empty temp dir", () => {
  const dir = makeRenderDir();
  try {
    assert.ok(fs.statSync(dir).isDirectory());
    assert.deepEqual(fs.readdirSync(dir), []);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test("browserOrUnsupported passes the reason through", () => {
  assert.deepEqual(browserOrUnsupported({ ok: false, reason: "nope" }), { ok: false, supported: false, reason: "nope" });
  assert.deepEqual(browserOrUnsupported({ ok: true, path: "/bin/x" }), { ok: true, path: "/bin/x" });
});

test("viewRender without a browser answers supported:false", async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "view-render-tool-"));
  try {
    const out = path.join(dir, "r.png");
    const r = (await viewRender({ path: "src/test/fixtures/mdpa/axisym_rect.mdpa", outputPath: out, browserPath: NO_BROWSER }, {})) as {
      supported: boolean;
      reason?: string;
    };
    assert.equal(r.supported, false);
    assert.match(r.reason ?? "", /No executable Chromium/);
    assert.ok(!fs.existsSync(out), "no PNG is written when unsupported");
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test("viewRender refuses a non-PNG output and an existing file first", async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "view-render-tool2-"));
  try {
    await assert.rejects(viewRender({ path: "x.mdpa", outputPath: path.join(dir, "r.jpg"), browserPath: NO_BROWSER }, {}), /\.png/);
    const taken = path.join(dir, "taken.png");
    fs.writeFileSync(taken, "x");
    await assert.rejects(
      viewRender({ path: "src/test/fixtures/mdpa/axisym_rect.mdpa", outputPath: taken, browserPath: NO_BROWSER }, {}),
      /Refusing to overwrite/
    );
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test("viewRender refuses two view sources and an oversize request", async () => {
  const out = async (extra: object): Promise<unknown> =>
    viewRender(
      { path: "src/test/fixtures/mdpa/axisym_rect.mdpa", outputPath: "/tmp/view-render-never.png", browserPath: NO_BROWSER, ...extra },
      {}
    );
  await assert.rejects(out({ viewState: {}, template: "t" }), /one of viewState/);
  await assert.rejects(out({ width: HEADLESS_MAX_SIDE + 1 }), /4096/);
});

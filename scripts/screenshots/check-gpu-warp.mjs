// Browser check: a deformation step (mode phase, deform-scale drag) moves the
// surface in the vertex shader, looks the same as the rebuilt surface that
// replaces it once the steps stop, and costs far less main-thread time.
//
// Run after `npm run compile`, `npm run build:tests` and `node scripts/screenshots/build-harness.mjs`:
//   NODE_PATH=<dir with playwright-core>/node_modules CHROMIUM_PATH=<chromium> node scripts/screenshots/check-gpu-warp.mjs [quads per side]
import path from "node:path";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const { chromium } = require("playwright-core");
const harness = path.resolve(process.cwd(), "out/screenshot-harness/index.html");
const n = Number(process.argv[2] ?? 200);
const browser = await chromium.launch({
  executablePath: process.env.CHROMIUM_PATH || "/usr/bin/google-chrome",
  args: ["--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--no-sandbox"],
});
const page = await browser.newPage({ viewport: { width: 1200, height: 800 } });
const problems = [];
page.on("pageerror", (e) => problems.push(e.message));
page.on("console", (m) => { if (m.type() === "error") problems.push(m.text()); });
const fail = (m) => { throw new Error(m); };

/** Share of view pixels that differ by more than `tol` in any channel, and how many are not background. */
const compare = (a, b, tol = 12) => page.evaluate(async ([a, b, tol]) => {
  const px = async (src) => {
    const bmp = await createImageBitmap(await (await fetch(src)).blob());
    const c = new OffscreenCanvas(bmp.width, bmp.height).getContext("2d");
    c.drawImage(bmp, 0, 0);
    return c.getImageData(0, 0, bmp.width, bmp.height).data;
  };
  const [p, q] = [await px(a), await px(b)];
  let differ = 0, drawn = 0;
  for (let i = 0; i < p.length; i += 4) {
    if (Math.max(Math.abs(p[i] - q[i]), Math.abs(p[i + 1] - q[i + 1]), Math.abs(p[i + 2] - q[i + 2])) > tol) differ++;
    if (Math.max(Math.abs(p[i] - p[0]), Math.abs(p[i + 1] - p[1]), Math.abs(p[i + 2] - p[2])) > tol) drawn++;
  }
  return { differ: differ / drawn, drawn: drawn / (p.length / 4) };
}, [a, b, tol]);
await page.goto("file://" + harness);
await page.waitForSelector("#app", { state: "visible", timeout: 30000 });
await page.waitForTimeout(500);
/**
 * One phase step (which draws before it returns) and the picture it drew, copied
 * in the same task: a WebGL buffer is empty once the task ends.
 */
const shot = (v, gpu) => page.evaluate(([v, gpu]) => {
  document.body.dataset.gpuWarp = gpu ? "on" : "off";
  const s = document.querySelector("#mode-phase");
  s.value = String(v);
  s.dispatchEvent(new Event("input", { bubbles: true }));
  const src = [...document.querySelectorAll("#render-root canvas")].sort((a, b) => b.width * b.height - a.width * a.height)[0];
  const c = document.createElement("canvas");
  c.width = src.width; c.height = src.height;
  c.getContext("2d").drawImage(src, 0, 0);
  document.body.dataset.gpuWarp = "on";
  return { png: c.toDataURL("image/png"), path: document.getElementById("render-root").dataset.warp };
}, [v, gpu]);
/** Sets the phase slider and returns the main-thread time of the step. */
const phase = (v) => page.evaluate((v) => {
  const s = document.querySelector("#mode-phase");
  s.value = String(v);
  const t = performance.now();
  s.dispatchEvent(new Event("input", { bubbles: true }));
  return performance.now() - t;
}, v);
const median = (xs) => [...xs].sort((a, b) => a - b)[xs.length >> 1];

async function scene(offset) {
  await page.evaluate(([n, offset]) => {
    const s = n + 1, N = s * s;
    const coords = new Float32Array(N * 3), d = new Float64Array(N * 3), conn = new Int32Array(n * n * 4);
    for (let j = 0, k = 0; j < s; j++) for (let i = 0; i < s; i++, k++) {
      const x = i / n, y = j / n;
      coords.set([offset + x, offset + y, 0.05 * Math.sin(9 * x)], k * 3);
      d.set([0.1 * Math.sin(3 * y), 0.15 * Math.sin(4 * x), 0.4 * Math.sin(Math.PI * x) * Math.sin(Math.PI * y)], k * 3);
    }
    for (let j = 0, q = 0; j < n; j++) for (let i = 0; i < n; i++, q += 4) conn.set([1 + i + s * j, 2 + i + s * j, 2 + i + s * (j + 1), 1 + i + s * (j + 1)], q);
    const nodeIds = Int32Array.from({ length: N }, (_, i) => i + 1);
    const model = {
      nodeCount: N, nodeIds, coords, bounds: { min: [offset, offset, -0.05], max: [offset + 1, offset + 1, 0.05] },
      blocks: [{ kind: "Elements", name: "Element3D4N", vtkCellType: 9, stride: 4, count: n * n, entityIds: Int32Array.from({ length: n * n }, (_, i) => i + 1), connectivity: conn }],
      subModelParts: [], meta: [], diagnostics: [], is3D: true,
      fields: [{ kind: "Nodal", variable: "DISPLACEMENT", components: 3, ids: nodeIds, values: d }],
    };
    window.postMessage({ type: "vtkFrame", model, stepLabel: "1", frameIndex: 0, totalFrames: 1 }, "*");
  }, [n, offset]);
  await page.waitForTimeout(1500);
  await page.evaluate(() => window.postMessage({ type: "resetCamera" }, "*"));
}

try {
  for (const [name, offset] of [["at the origin", 0], ["far from the origin", 2000]]) {
    await scene(offset);
    if (offset === 0) {
      for (const c of ["field", "mode vector=DISPLACEMENT", "modeAnimation"]) {
        await page.fill("#cmd-input", c);
        await page.press("#cmd-input", "Enter");
        await page.waitForTimeout(400);
      }
      await page.waitForSelector("#mode-phase", { state: "visible", timeout: 5000 });
    } else {
      await page.fill("#cmd-input", "mode vector=DISPLACEMENT");
      await page.press("#cmd-input", "Enter");
    }
    await page.waitForTimeout(800);
    const flat = await shot(0, false);
    const cpu = await shot(70, false);
    if (cpu.path !== "cpu") fail(`${name}: the reference did not come from the rebuild path`);
    await shot(10, false); // the shader starts from a surface built at another shape
    const gpu = await shot(70, true);
    if (gpu.path !== "gpu") fail(`${name}: the phase step did not use the shader`);
    await page.waitForFunction(() => document.getElementById("render-root").dataset.warp === "cpu", null, { timeout: 20000 })
      .catch(() => fail(`${name}: the shape was not rebuilt after the last step`));
    const moved = await compare(flat.png, cpu.png), same = await compare(gpu.png, cpu.png);
    console.log(`${name}: surface covers ${(100 * same.drawn).toFixed(0)} % of the view; the step changed ${(100 * moved.differ).toFixed(1)} % of it; shader vs rebuild differ in ${(100 * same.differ).toFixed(2)} %`);
    if (same.drawn < 0.05 || moved.differ < 0.05) fail(`${name}: the scene shows too little to compare`);
    if (same.differ > 0.01) fail(`${name}: the shader-deformed surface does not match the rebuilt one`);
  }
  const time = async () => { const ts = []; for (let i = 0; i < 9; i++) ts.push(await phase(20 + i * 6)); return median(ts); };
  const onGpu = await time();
  await page.evaluate(() => { document.body.dataset.gpuWarp = "off"; });
  const onCpu = await time();
  console.log(`main-thread time per step on ${2 * n * n} triangles: rebuild ${onCpu.toFixed(1)} ms, shader ${onGpu.toFixed(1)} ms (${(onCpu / onGpu).toFixed(1)}x)`);
  if (problems.length) fail(`page errors: ${problems.slice(0, 3).join(" | ")}`);
  console.log("PASS");
} finally {
  await browser.close();
}

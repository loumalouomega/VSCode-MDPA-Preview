#!/usr/bin/env node
/**
 * Icon contact sheet & raster validation (roadmap item 86).
 *
 * Renders every entry in `src/toolbarIcons.ts` (`TOOLBAR_ICONS`) and
 * `src/uiGlyphs.ts` (`UI_GLYPHS`) at 14, 16, and 24 px on dark and light
 * backgrounds into `icons/icon-sheet.png` using headless Chromium, and fails
 * when:
 *   - an icon id referenced in `src/webviewChrome.ts` or a built-in's
 *     `decl.icon` is missing;
 *   - any icon rasterises blank or to fewer than `MIN_LIT_PIXELS` (6) at 14 px;
 *   - `--tex-diff` is requested (or TeX is available and `--no-tex-diff` is not
 *     set) and a `.tex` source compiles differently from its `icons/svg-ui/` twin.
 *
 * Warns when an icon touches the outer 1 px ring at 14 px.
 */

import fs from "node:fs";
import path from "node:path";
import http from "node:http";
import os from "node:os";
import { execFileSync, spawn } from "node:child_process";
import { fileURLToPath } from "node:url";
import ts from "typescript";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, "..");
const MIN_LIT_PIXELS = 6;
const SIZES = [14, 16, 24];

function loadTsModule(relPath) {
  const abs = path.join(ROOT, relPath);
  const src = fs.readFileSync(abs, "utf8");
  const { outputText } = ts.transpileModule(src, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  });
  const mod = { exports: {} };
  const fn = new Function("exports", "module", outputText);
  fn(mod.exports, mod);
  return mod.exports;
}

function checkReferences(toolbarIcons, uiGlyphs) {
  const errors = [];
  const chrome = fs.readFileSync(path.join(ROOT, "src/webviewChrome.ts"), "utf8");
  for (const m of chrome.matchAll(/\bic\(\s*["']([^"']+)["']\s*\)/g)) {
    if (!toolbarIcons[m[1]]) errors.push(`webviewChrome.ts references missing TOOLBAR_ICONS.${m[1]}`);
  }
  for (const m of chrome.matchAll(/\bTOOLBAR_ICONS\.([A-Za-z0-9_]+)/g)) {
    if (!toolbarIcons[m[1]]) errors.push(`webviewChrome.ts references missing TOOLBAR_ICONS.${m[1]}`);
  }
  for (const m of chrome.matchAll(/\bglyph\(\s*["']([^"']+)["']\s*\)/g)) {
    if (!uiGlyphs[m[1]]) errors.push(`webviewChrome.ts references missing UI_GLYPHS.${m[1]}`);
  }

  const builtinsDir = path.join(ROOT, "src/problemtype/builtins");
  for (const file of fs.readdirSync(builtinsDir)) {
    if (!file.endsWith(".ts")) continue;
    const text = fs.readFileSync(path.join(builtinsDir, file), "utf8");
    for (const m of text.matchAll(/\bicon\s*:\s*["']([^"']+)["']/g)) {
      if (!toolbarIcons[m[1]]) {
        errors.push(`${file} declares missing icon "${m[1]}"`);
      }
    }
  }
  return errors;
}

function hasTool(name) {
  try {
    execFileSync("which", [name], { stdio: "ignore" });
    return true;
  } catch {
    return false;
  }
}

function findChrome() {
  const candidates = [
    process.env.CHROMIUM_PATH,
    "google-chrome",
    "chromium",
    "chromium-browser",
    "/usr/bin/google-chrome",
    "/usr/bin/chromium",
  ].filter(Boolean);
  for (const c of candidates) {
    if (c.startsWith("/")) {
      if (fs.existsSync(c)) return c;
    } else if (hasTool(c)) {
      return c;
    }
  }
  return undefined;
}

function runTexDiff() {
  const errors = [];
  if (!hasTool("pdflatex") || !hasTool("pdftocairo")) return { ran: false, errors };
  const tikzDir = path.join(__dirname, "tikz-ui");
  const svgDir = path.join(__dirname, "svg-ui");
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "icon-tex-diff-"));
  try {
    for (const f of fs.readdirSync(tikzDir)) {
      if (!f.endsWith(".tex")) continue;
      const id = f.slice(0, -4);
      const svgPath = path.join(svgDir, `${id}.svg`);
      if (!fs.existsSync(svgPath)) {
        errors.push(`Missing svg-ui/${id}.svg for tikz-ui/${f}`);
        continue;
      }
      execFileSync("pdflatex", ["-interaction=nonstopmode", `-output-directory=${tmp}`, path.join(tikzDir, f)], {
        stdio: "ignore",
      });
      const outSvg = path.join(tmp, `${id}.svg`);
      execFileSync("pdftocairo", ["-svg", path.join(tmp, `${id}.pdf`), outSvg], { stdio: "ignore" });
      const actual = fs.readFileSync(svgPath, "utf8").replace(/\s+/g, " ").trim();
      const compiled = fs.readFileSync(outSvg, "utf8").replace(/\s+/g, " ").trim();
      if (actual !== compiled) {
        errors.push(`svg-ui/${id}.svg differs from compiled tikz-ui/${f}`);
      }
    }
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
  return { ran: true, errors };
}

async function rasterizeWithChrome(chromePath, entries) {
  const payload = JSON.stringify(entries);
  const html = `<!doctype html>
<html>
<head><meta charset="utf-8"></head>
<body>
<canvas id="sheet"></canvas>
<script>
const ENTRIES = ${payload};
const SIZES = ${JSON.stringify(SIZES)};
const MIN_LIT = ${MIN_LIT_PIXELS};

function tintSvg(svg, color) {
  return svg.replace(/currentColor/g, color).replace(/<svg\\b/, '<svg color="' + color + '"');
}

function loadSvgImage(svg) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    const blob = new Blob([svg], { type: "image/svg+xml;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    img.onload = () => { URL.revokeObjectURL(url); resolve(img); };
    img.onerror = (e) => { URL.revokeObjectURL(url); reject(new Error("SVG decode failed")); };
    img.src = url;
  });
}

(async () => {
  const cols = 4;
  const cellW = 250;
  const cellH = 44;
  const pad = 12;
  const rows = Math.ceil(ENTRIES.length / cols);
  const sheet = document.getElementById("sheet");
  sheet.width = cols * cellW + pad * 2;
  sheet.height = rows * cellH + pad * 2 + 28;
  const ctx = sheet.getContext("2d");
  ctx.fillStyle = "#16181d";
  ctx.fillRect(0, 0, sheet.width, sheet.height);
  ctx.fillStyle = "#e6edf3";
  ctx.font = "bold 13px monospace";
  ctx.fillText("MDPA-Preview Icon Contact Sheet (" + ENTRIES.length + " icons @ 14/16/24 px, dark & light)", pad, 20);

  const scratch = document.createElement("canvas");
  const sctx = scratch.getContext("2d", { willReadFrequently: true });
  const results = [];

  for (let i = 0; i < ENTRIES.length; i++) {
    const entry = ENTRIES[i];
    const col = i % cols;
    const row = Math.floor(i / cols);
    const x0 = pad + col * cellW;
    const y0 = pad + 28 + row * cellH;

    ctx.fillStyle = "#22262e";
    ctx.fillRect(x0 + 2, y0 + 2, cellW - 4, cellH - 4);
    ctx.fillStyle = "#d0d7de";
    ctx.font = "11px monospace";
    ctx.fillText(entry.group + ":" + entry.id, x0 + 8, y0 + 16);

    let minLit14 = Infinity;
    let touchesEdge14 = false;
    let decodeError = null;

    try {
      const darkImg = await loadSvgImage(tintSvg(entry.svg, "#e6edf3"));
      const lightImg = await loadSvgImage(tintSvg(entry.svg, "#1f2328"));

      let dx = x0 + 8;
      for (const sz of SIZES) {
        ctx.fillStyle = "#1e1e1e";
        ctx.fillRect(dx, y0 + 18, sz + 2, sz + 2);
        ctx.drawImage(darkImg, dx + 1, y0 + 19, sz, sz);
        dx += sz + 4;
      }
      for (const sz of SIZES) {
        ctx.fillStyle = "#ffffff";
        ctx.fillRect(dx, y0 + 18, sz + 2, sz + 2);
        ctx.drawImage(lightImg, dx + 1, y0 + 19, sz, sz);
        dx += sz + 4;
      }

      scratch.width = 14;
      scratch.height = 14;
      sctx.clearRect(0, 0, 14, 14);
      sctx.drawImage(darkImg, 0, 0, 14, 14);
      const data = sctx.getImageData(0, 0, 14, 14).data;
      let lit = 0;
      for (let py = 0; py < 14; py++) {
        for (let px = 0; px < 14; px++) {
          const alpha = data[(py * 14 + px) * 4 + 3];
          if (alpha > 16) {
            lit++;
            if (px === 0 || py === 0 || px === 13 || py === 13) touchesEdge14 = true;
          }
        }
      }
      minLit14 = lit;
    } catch (err) {
      decodeError = String(err && err.message || err);
      minLit14 = 0;
    }

    results.push({ id: entry.id, group: entry.group, lit14: minLit14, touchesEdge14, decodeError });
  }

  const pngBase64 = sheet.toDataURL("image/png").split(",")[1];
  await fetch("/result", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ pngBase64, results }),
  });
})();
</script>
</body>
</html>`;

  return new Promise((resolve, reject) => {
    let settled = false;
    let chromeProc;
    const server = http.createServer((req, res) => {
      if (req.method === "GET" && req.url === "/") {
        res.writeHead(200, { "Content-Type": "text/html; charset=utf-8" });
        res.end(html);
        return;
      }
      if (req.method === "POST" && req.url === "/result") {
        const chunks = [];
        req.on("data", (c) => chunks.push(c));
        req.on("end", () => {
          res.writeHead(204);
          res.end();
          if (settled) return;
          settled = true;
          try {
            const parsed = JSON.parse(Buffer.concat(chunks).toString("utf8"));
            if (chromeProc) chromeProc.kill("SIGKILL");
            server.close();
            resolve(parsed);
          } catch (err) {
            if (chromeProc) chromeProc.kill("SIGKILL");
            server.close();
            reject(err);
          }
        });
        return;
      }
      res.writeHead(404);
      res.end();
    });

    server.listen(0, "127.0.0.1", () => {
      const addr = server.address();
      const url = `http://127.0.0.1:${addr.port}/`;
      chromeProc = spawn(
        chromePath,
        ["--headless=new", "--no-sandbox", "--disable-gpu", "--disable-dev-shm-usage", url],
        { stdio: "ignore" }
      );
      chromeProc.on("error", (err) => {
        if (settled) return;
        settled = true;
        server.close();
        reject(err);
      });
      setTimeout(() => {
        if (settled) return;
        settled = true;
        if (chromeProc) chromeProc.kill("SIGKILL");
        server.close();
        reject(new Error("Timed out waiting for headless Chromium icon rasterisation."));
      }, 20000);
    });
  });
}

async function main() {
  const args = new Set(process.argv.slice(2));
  const { TOOLBAR_ICONS } = loadTsModule("src/toolbarIcons.ts");
  const { UI_GLYPHS } = loadTsModule("src/uiGlyphs.ts");

  const refErrors = checkReferences(TOOLBAR_ICONS, UI_GLYPHS);
  if (refErrors.length) {
    for (const e of refErrors) console.error(`ERROR: ${e}`);
    process.exit(1);
  }

  if (!args.has("--no-tex-diff")) {
    const tex = runTexDiff();
    if (tex.ran && tex.errors.length) {
      for (const e of tex.errors) console.error(`ERROR: ${e}`);
      process.exit(1);
    }
  }

  const entries = [
    ...Object.entries(TOOLBAR_ICONS).map(([id, svg]) => ({ group: "tb", id, svg })),
    ...Object.entries(UI_GLYPHS).map(([id, svg]) => ({ group: "ui", id, svg })),
  ];

  const chromePath = findChrome();
  if (!chromePath || args.has("--no-browser")) {
    console.log(`Static icon checks passed (${entries.length} icons); Chromium not available for raster sheet.`);
    return;
  }

  const { pngBase64, results } = await rasterizeWithChrome(chromePath, entries);
  const outPng = path.join(__dirname, "icon-sheet.png");
  fs.writeFileSync(outPng, Buffer.from(pngBase64, "base64"));

  const failures = [];
  const warnings = [];
  for (const r of results) {
    if (r.decodeError) {
      failures.push(`${r.group}:${r.id} failed to decode: ${r.decodeError}`);
    } else if (r.lit14 < MIN_LIT_PIXELS) {
      failures.push(`${r.group}:${r.id} rasterised to ${r.lit14} lit px at 14 px (min ${MIN_LIT_PIXELS})`);
    }
    if (r.touchesEdge14) {
      warnings.push(`${r.group}:${r.id} touches outer 1 px ring at 14 px`);
    }
  }

  for (const w of warnings) console.warn(`WARN: ${w}`);
  if (failures.length) {
    for (const f of failures) console.error(`ERROR: ${f}`);
    process.exit(1);
  }
  console.log(`Icon sheet OK: ${results.length} icons verified (${warnings.length} edge warning(s)) -> ${path.relative(ROOT, outPng)}`);
  process.exit(0);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});

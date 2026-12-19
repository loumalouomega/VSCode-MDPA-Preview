/**
 * Headless rendering of a saved view (roadmap item 64): everything the MCP
 * `view_render` tool needs except driving a browser — browser discovery, view
 * resolution, the size policy and the render-page builder.
 *
 * Pure Node (fs/path/os only): no vscode, no DOM, no child_process, so the
 * same module serves the MCP server and the unit tests. Spawning Chromium and
 * speaking CDP live in `src/viewRenderHost.ts`, which owns processes.
 *
 * The render page reuses the preview bundle (`media/webview.js`) through the
 * same message protocol the providers speak: `{type:"model", model, fileName}`
 * followed by `{type:"viewLayers", layers: [], view}` — exactly the restore
 * path a reopened preview takes, so headless and interactive rendering cannot
 * disagree about what a view means. The page builder below is also what
 * `scripts/screenshots/build-harness.mjs` assembles (it delegates here), so
 * the screenshot harness and this tool share one page and cannot drift.
 */

import * as fs from "node:fs";
import * as os from "node:os";
import * as path from "node:path";
import { pathToFileURL } from "node:url";

import {
  ADVANCED_MENU_HTML,
  COMMANDLINE_HTML,
  CUT_PANEL_HTML,
  FLOWGRAPH_PANE_HTML,
  LOADING_HTML,
  MENUBAR_HTML,
  PLOT_PANE_HTML,
  RIBBON_HTML,
  SIDEBAR_HTML,
  STATUSBAR_HTML,
  TOOLBAR_HTML,
  VIEW_MENU_HTML,
} from "../webviewChrome";
import { loadViewLayers } from "../viewLayersIO";
import { validateViewState, type ViewState } from "./viewState";
import { discoverViewTemplates } from "../viewTemplatesIO";
import { DEFAULT_RECIPE_PRESET_PATHS } from "../recipePresetLibrary";

/** Largest honoured side, in pixels: a 4K frame fits, anything larger is refused by name. */
export const HEADLESS_MAX_SIDE = 4096;

/** Default capture size: a 16:9 frame, the report-friendly shape. */
export const HEADLESS_DEFAULT_SIZE = { width: 1280, height: 720 } as const;

/** Override for automated environments: an absolute path to a Chromium binary. */
export const HEADLESS_BROWSER_ENV = "KRATOS_VIEW_RENDER_BROWSER";

/**
 * Locates a Chromium binary: the explicit override first, then the
 * well-known install locations per OS. Never downloads: without one the tool
 * answers `supported: false` with the reason, never an error.
 */
export function findHeadlessBrowser(explicitPath?: string): { ok: true; path: string } | { ok: false; reason: string } {
  const searched: string[] = [];
  const take = (p: string | undefined): { ok: true; path: string } | undefined => {
    if (!p) return undefined;
    searched.push(p);
    try {
      fs.accessSync(p, fs.constants.X_OK);
      return { ok: true, path: p };
    } catch {
      return undefined;
    }
  };
  const envHit = take(explicitPath ?? (process.env[HEADLESS_BROWSER_ENV]?.trim() || undefined));
  if (envHit) return envHit;
  if (explicitPath !== undefined || process.env[HEADLESS_BROWSER_ENV]) {
    return {
      ok: false,
      reason:
        `No executable Chromium at "${explicitPath ?? process.env[HEADLESS_BROWSER_ENV]}" ` +
        `(${HEADLESS_BROWSER_ENV} override). Set it to a Chromium/Chrome binary.`,
    };
  }
  if (process.platform === "darwin") {
    for (const p of [
      "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
      "/Applications/Chromium.app/Contents/MacOS/Chromium",
    ]) {
      const hit = take(p);
      if (hit) return hit;
    }
  } else if (process.platform === "win32") {
    const roots = [process.env.LOCALAPPDATA, process.env.PROGRAMFILES, process.env["PROGRAMFILES(X86)"]].filter(
      (r): r is string => !!r
    );
    for (const root of roots) {
      for (const rel of [
        "Google\\Chrome\\Application\\chrome.exe",
        "Chromium\\Application\\chrome.exe",
        "Microsoft\\Edge\\Application\\msedge.exe",
      ]) {
        const hit = take(path.join(root, rel));
        if (hit) return hit;
      }
    }
  } else {
    const pathDirs = (process.env.PATH ?? "/usr/bin:/bin:/usr/local/bin").split(path.delimiter);
    for (const dir of pathDirs) {
      for (const base of ["chromium", "chromium-browser", "google-chrome", "google-chrome-stable"]) {
        const hit = take(path.join(dir, base));
        if (hit) return hit;
      }
    }
    for (const p of ["/snap/bin/chromium", "/usr/bin/chromium", "/opt/google/chrome/chrome"]) {
      const hit = take(p);
      if (hit) return hit;
    }
  }
  return {
    ok: false,
    reason:
      "No Chromium found on this machine (searched PATH binaries and the usual install " +
      `locations${searched.length > 0 ? `: ${[...new Set(searched)].slice(0, 6).join(", ")}${searched.length > 6 ? ", …" : ""}` : ""}). ` +
      `Install Chromium/Chrome or point ${HEADLESS_BROWSER_ENV} at its binary.`,
  };
}

export interface RenderSize {
  width: number;
  height: number;
}

/**
 * Applies the size policy: defaults, integer rounding, a floor of 1, and a
 * refusal above `HEADLESS_MAX_SIDE` naming the limit (a 4K frame fits).
 */
export function resolveRenderSize(width?: number, height?: number): RenderSize {
  const w = width === undefined ? HEADLESS_DEFAULT_SIZE.width : Math.round(width);
  const h = height === undefined ? HEADLESS_DEFAULT_SIZE.height : Math.round(height);
  if (!Number.isFinite(w) || w < 1 || !Number.isFinite(h) || h < 1) {
    throw new Error(`Capture size must be positive integers (got ${String(width)}x${String(height)}).`);
  }
  if (w > HEADLESS_MAX_SIDE || h > HEADLESS_MAX_SIDE) {
    throw new Error(
      `Capture size ${w}x${h} exceeds the ${HEADLESS_MAX_SIDE}px-per-side limit; request at most ${HEADLESS_MAX_SIDE}x${HEADLESS_MAX_SIDE}.`
    );
  }
  return { width: w, height: h };
}

export interface RenderViewRequest {
  /** The mesh the view was saved against (sidecar lookup + template roots). */
  meshPath: string;
  /** A saved view state object, as stored under a sidecar's `view` key. */
  viewState?: unknown;
  /** Explicit sidecar path (a `.kratosview.json` file). */
  viewPath?: string;
  /** A named view template (item 65's remainder rides this tool). */
  template?: string;
  /** Template search roots; defaults to the mesh's folder. */
  workspaceDirs?: string[];
}

export interface ResolvedRenderView {
  /** The view to restore in-page; undefined renders the mesh as opened (no saved view). */
  view: ViewState | undefined;
  /** Which source won: explicit state, explicit sidecar, template, the mesh's own sidecar, or nothing. */
  source: "viewState" | "viewPath" | "template" | "sidecar" | "none";
  warnings: string[];
}

/**
 * Resolves which view a render restores. At most one explicit source
 * (`viewState`, `viewPath`, `template`); without one the mesh's own sidecar
 * supplies the view when it has one, exactly like an interactive open. Every
 * object passes through `validateViewState`, so an unknown key warns rather
 * than misrenders — and in-page pruning (against the real scene) stays the
 * one place unmatched fields are dropped.
 */
export function resolveRenderView(req: RenderViewRequest): ResolvedRenderView {
  // A JSON null is "no view", not a view: MCP clients send null more often
  // than they omit the key.
  const viewState = req.viewState === null ? undefined : req.viewState;
  const explicit = [viewState !== undefined, req.viewPath !== undefined, req.template !== undefined].filter(Boolean).length;
  if (explicit > 1) {
    throw new Error("Pass one of viewState, viewPath or template — not several.");
  }
  if (viewState !== undefined) {
    const v = validateViewState(viewState);
    return { view: v.view, source: "viewState", warnings: v.warnings };
  }
  if (req.viewPath !== undefined) {
    let text: string;
    try {
      text = fs.readFileSync(path.resolve(req.viewPath), "utf8");
    } catch {
      throw new Error(`View file not found: ${req.viewPath}.`);
    }
    let raw: unknown;
    try {
      raw = JSON.parse(text);
    } catch (e) {
      throw new Error(`View file is not valid JSON (${req.viewPath}): ${e instanceof Error ? e.message : String(e)}.`);
    }
    const inner =
      raw !== null && typeof raw === "object" && "view" in raw && (raw as { view: unknown }).view !== undefined
        ? (raw as { view: unknown }).view
        : raw;
    const v = validateViewState(inner);
    return { view: v.view, source: "viewPath", warnings: v.warnings };
  }
  if (req.template !== undefined) {
    const roots = req.workspaceDirs && req.workspaceDirs.length > 0 ? req.workspaceDirs : [path.dirname(path.resolve(req.meshPath))];
    const { templates, problems } = discoverViewTemplates(roots, DEFAULT_RECIPE_PRESET_PATHS);
    const hit = templates.find((t) => t.name === req.template);
    if (!hit) {
      const names = templates.map((t) => `"${t.name}"`).join(", ");
      throw new Error(
        `No view template named "${req.template}"${names ? ` (available: ${names})` : " (no templates found)"}` +
          `${problems.length > 0 ? `; ${problems.length} file(s) unreadable` : ""}.`
      );
    }
    const v = validateViewState(hit.view);
    return { view: v.view, source: "template", warnings: v.warnings };
  }
  const loaded = loadViewLayers(req.meshPath);
  if (loaded.view) return { view: loaded.view, source: "sidecar", warnings: loaded.warnings };
  return { view: undefined, source: "none", warnings: loaded.warnings };
}

/** JSON.stringify replacer tagging typed arrays so the page can revive them (same tags as the harness). */
export function taggedJson(value: unknown): string {
  return JSON.stringify(value, (_key, v: unknown) => {
    for (const T of [Int32Array, Float32Array, Float64Array, Uint8Array]) {
      if (v instanceof T) return { __ta: T.name, data: Array.from(v as unknown as number[]) };
    }
    return v as unknown;
  });
}

/** VS Code Dark Modern values for every --vscode-* variable the preview CSS uses (same set the harness used). */
export const HEADLESS_THEME_VARS = `
  --vscode-sideBar-background: #181818;
  --vscode-sideBar-border: #2b2b2b;
  --vscode-sideBarSectionHeader-foreground: #cccccc;
  --vscode-editorWidget-border: #454545;
  --vscode-editorGroupHeader-tabsBackground: #181818;
  --vscode-inputValidation-infoBackground: #063b49;
  --vscode-scrollbarSlider-background: rgba(121, 121, 121, 0.4);
  --vscode-list-activeSelectionBackground: #04395e;
  --vscode-list-activeSelectionForeground: #ffffff;
  --vscode-list-inactiveSelectionBackground: #37373d;
  --vscode-font-family: system-ui, "Ubuntu", "Droid Sans", sans-serif;
  --vscode-font-size: 13px;
  --vscode-foreground: #cccccc;
  --vscode-descriptionForeground: #9d9d9d;
  --vscode-editor-background: #1f1f1f;
  --vscode-editorWidget-background: #202020;
  --vscode-editorCodeLens-foreground: #999999;
  --vscode-editorWarning-foreground: #cca700;
  --vscode-errorForeground: #f85149;
  --vscode-focusBorder: #0078d4;
  --vscode-input-background: #313131;
  --vscode-input-foreground: #cccccc;
  --vscode-input-border: #3c3c3c;
  --vscode-dropdown-background: #313131;
  --vscode-dropdown-foreground: #cccccc;
  --vscode-dropdown-border: #3c3c3c;
  --vscode-button-background: #0078d4;
  --vscode-button-foreground: #ffffff;
  --vscode-button-hoverBackground: #026ec1;
  --vscode-button-secondaryBackground: #313131;
  --vscode-button-secondaryForeground: #cccccc;
  --vscode-button-secondaryHoverBackground: #3c3c3c;
  --vscode-list-hoverBackground: #2a2d2e;
  --vscode-menu-background: #1f1f1f;
  --vscode-menu-foreground: #cccccc;
  --vscode-menu-border: #454545;
  --vscode-menu-selectionBackground: #0078d4;
  --vscode-menu-selectionForeground: #ffffff;
  --vscode-menu-separatorBackground: #454545;
  --vscode-panel-border: #2b2b2b;
  --vscode-progressBar-background: #0078d4;
  --vscode-progressBar-foreground: #0078d4;
  --vscode-sash-hoverBorder: #0078d4;
  --vscode-textLink-foreground: #4daafc;
  --vscode-toolbar-hoverBackground: rgba(90, 93, 94, 0.31);
`;

/** UI-chrome hiding for bare captures (view_render; also reused by the parity script). */
export const BARE_CAPTURE_CSS = [
  "#app > :not(#main), #main > :not(#viewport), #viewport > :not(#render-root) { display: none !important; }",
  "#app, #main, #viewport, #render-root { position: fixed !important; inset: 0 !important; width: 100vw !important; height: 100vh !important; margin: 0 !important; padding: 0 !important; }",
].join("\n");

export interface RenderPageOptions {
  /**
   * The driven messages: inlined as `window.HARNESS_MESSAGES` (`inlineJson`,
   * typed arrays tagged), or loaded from a separate script the caller writes
   * (`scriptSrc`, which must set `window.HARNESS_MESSAGES` — the harness keeps
   * its `harness-data.js` so per-op rebuilds rewrite one file, not the page).
   */
  messages: { inlineJson: string } | { scriptSrc: string };
  /** URL prefix for design-system.css, style.css and webview.js (file:// or http(s)://). */
  mediaBase: string;
  /** The `--vscode-*` theme variables (dark, like the harness). */
  themeVars: string;
  title?: string;
  /** Full <meta> CSP tag, or "" for none (a temp file has no webview origin to scope). */
  cspMeta?: string;
  /** Nonce attribute for the inline scripts, e.g. ' nonce="…"'. */
  nonceAttr?: string;
  /** Extra <body> attributes (data-renderer for the experimental backend). */
  bodyAttrs?: string;
  /** Applied to everything after <body> (the harness locale switch). */
  localize?: (html: string) => string;
  /**
   * Capture framing: with `bare`, UI chrome is hidden by page CSS so
   * `#render-root` fills the viewport exactly — the PNG is pure 3D view at
   * exactly the requested size (what `view_render` promises). Without it the
   * full preview chrome renders (the harness default).
   */
  bare?: boolean;
  /** Include the lazy local Plots stylesheet/library wiring (harness embedded-plot checks). */
  plots?: boolean;
}

/**
 * The bootstrap page: the same shape `build-harness.mjs` generates — VS Code
 * API stub, theme variables, the full preview chrome, the preview bundle,
 * then the messages that drive it — so the harness and this tool share one
 * page and cannot drift. Callers that need the harness extras (CSP, ribbon,
 * locale, per-scene messages) pass them; `view_render` passes the minimum.
 */
export function renderPageHtml(o: RenderPageOptions): string {
  const nonceAttr = o.nonceAttr ?? "";
  const cspMeta = o.cspMeta ? `\n  ${o.cspMeta}` : "";
  const bodyAttrs = o.bodyAttrs ? ` ${o.bodyAttrs}` : "";
  const title = o.title ?? "MDPA Preview harness";
  const html = `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />${cspMeta}
  <style>:root { ${o.themeVars} }</style>
  ${o.bare === true ? `<style>\n    /* Bare capture framing (view_render): chrome stays in the DOM (the webview\n       measures it) but paints nothing, so #render-root fills the viewport. */\n    ${BARE_CAPTURE_CSS}\n  </style>` : ""}
  <link href="${o.mediaBase}/design-system.css" rel="stylesheet" />
  <link href="${o.mediaBase}/style.css" rel="stylesheet" />
  ${o.plots === true ? `<link href="${o.mediaBase}/plots.css" rel="stylesheet" />` : ""}
  <title>${title}</title>
  <script${nonceAttr}>
    // VS Code webview API stub — the harness only renders, it never round-trips.
    // Outgoing messages are recorded (not swallowed) so a capture script can
    // drive a real host-bound flow headlessly — e.g. click Screenshot… and read
    // back the PNG bytes the webview would have posted to VS Code.
    window.__HARNESS__ = true;
    function acquireVsCodeApi() { return { postMessage(m) { (window.SENT_MESSAGES ||= []).push(m); window.HARNESS_POST?.(m); }, getState() {}, setState() {} }; }
  </script>
</head>
<body data-theme="dark"${bodyAttrs}>
  ${LOADING_HTML}
  <div id="app" style="display:none">
    ${MENUBAR_HTML}
    ${RIBBON_HTML}
    <div id="main">
    ${SIDEBAR_HTML.replace('<aside id="sidebar">', '<aside id="sidebar" style="width:320px">')}
    <div id="sidebar-resizer" role="separator" aria-orientation="vertical" tabindex="0" title="Drag or press ArrowLeft/ArrowRight to resize the sidebar"></div>
    <div id="viewport">
      <div id="vtk-sub">
      <div id="cut-panel" class="hidden">${CUT_PANEL_HTML}
      </div>
      <div id="toolbar">${TOOLBAR_HTML}
      </div>
      ${VIEW_MENU_HTML}
      ${ADVANCED_MENU_HTML}
      <div id="find-bar">
        <select id="find-type" aria-label="Entity type"><option>Node</option><option>Element</option><option>Condition</option><option>Geometry</option></select>
        <input type="number" id="find-id" min="1" placeholder="ID" aria-label="Find entity by ID" />
        <button id="find-go">Go</button>
        <button id="find-label" title="Locate it and label it">Label</button>
        <button id="find-close" title="Close">x</button>
        <span id="find-status"></span>
      </div>
      <div id="label-bar"><label for="label-source">Label by</label>
        <select id="label-source" aria-label="Label by">
          <option value="id">Id</option>
          <option value="propertyId">Properties id</option>
          <option value="smp">SubModelPart</option>
          <option value="field">Active field</option>
        </select>
      </div>
      <div id="render-root"></div>
      </div>
      ${FLOWGRAPH_PANE_HTML}
      ${PLOT_PANE_HTML}
    </div>
    </div>
    ${COMMANDLINE_HTML}
    ${STATUSBAR_HTML}
  </div>
  <script${nonceAttr} id="preview-main" src="${o.mediaBase}/webview.js"${o.plots === true ? ` data-plot-library="${o.mediaBase}/plotly/plotly.min.js"` : ""}></script>
  ${"inlineJson" in o.messages
    ? `<script${nonceAttr}>
    window.HARNESS_MESSAGES = ${o.messages.inlineJson};
  </script>`
    : `<script${nonceAttr} src="${o.messages.scriptSrc}"></script>`}
  <script${nonceAttr}>
    (function () {
      function revive(value) {
        if (value && typeof value === "object") {
          if (value.__ta) return new self[value.__ta](value.data);
          if (Array.isArray(value)) return value.map(revive);
          const out = {};
          for (const key of Object.keys(value)) out[key] = revive(value[key]);
          return out;
        }
        return value;
      }
      for (const msg of window.HARNESS_MESSAGES) window.postMessage(revive(msg), "*");
    })();
  </script>
</body>
</html>`;
  if (!o.localize) return html;
  const bodyAt = html.indexOf("<body");
  return html.slice(0, bodyAt) + o.localize(html.slice(bodyAt));
}

/** Absolute file:// URL prefix for a directory (the render page's media base). */
export function fileMediaBase(dir: string): string {
  return pathToFileURL(path.resolve(dir)).href.replace(/\/$/, "");
}

/** A fresh empty temp dir for one render (page + PNG), removed afterwards. */
export function makeRenderDir(): string {
  return fs.mkdtempSync(path.join(os.tmpdir(), "view-render-"));
}

/**
 * Locates the preview web bundle (`media/webview.js`) by walking up from a
 * directory inside the install (the bundled server's `dist/` or the compiled
 * `out/` tree). Undefined when no candidate carries the bundle.
 */
export function findMediaDir(startDir: string): string | undefined {
  let dir = path.resolve(startDir);
  for (let i = 0; i < 5; i++) {
    for (const name of ["media", "out/../media", "dist/../media"]) {
      const candidate = path.resolve(dir, name);
      try {
        fs.accessSync(path.join(candidate, "webview.js"), fs.constants.R_OK);
        return candidate;
      } catch {
        /* next */
      }
    }
    const parent = path.dirname(dir);
    if (parent === dir) return undefined;
    dir = parent;
  }
  return undefined;
}

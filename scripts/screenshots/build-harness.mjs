// Builds a standalone webview harness for documentation screenshots.
//
// The real preview runs inside a VS Code webview; this harness loads the exact
// same bundle (media/webview.js + media/style.css) in a plain page, stubs
// acquireVsCodeApi, defines the --vscode-* theme variables (Dark Modern), and
// posts the same messages the extension host would (model / opState /
// ptCatalog / ptCase). The result renders the true UI — vtk.js scene included —
// without VS Code.
//
// Usage (from the repo root):
//   npm run compile && npm run build:tests
//   node scripts/screenshots/build-harness.mjs      # → out/screenshot-harness/
//   node scripts/screenshots/capture.mjs            # → images/problemtype.png
//
// HARNESS_MESH=<path> loads any readable mesh instead of the default
// double_arch.mdpa — needed to exercise UI that depends on field data, which
// the default has none of.
//
import { createRequire } from "node:module";
import * as fs from "node:fs";
import * as path from "node:path";
import { fileURLToPath } from "node:url";

const require = createRequire(import.meta.url);
const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), "..", "..");
// Shared page builder + typed-array tagger (src/parser/headlessRender.ts,
// compiled by `npm run build:tests`): the harness and MCP `view_render` use
// one page and cannot drift.
const { renderPageHtml, taggedJson, HEADLESS_THEME_VARS } = require(path.join(ROOT, "out", "parser", "headlessRender.js"));
// HARNESS_RENDERER=vtkwasm selects the experimental VTK-wasm backend (roadmap
// item 12) exactly as the host would: the body carries data-renderer and the
// runtime's base URL. The runtime is an ES module plus a .wasm, which file://
// cannot load, so such a harness is opened over http through
// scripts/vtk-wasm/serve.mjs. HARNESS_CSP=1 adds the REAL preview CSP
// (webviewChrome.ts's buildCsp, 'self' standing in for the webview origin)
// as a <meta> tag and nonces every script, so a strict-CSP run proves the
// policy rather than assuming it.
//
// HARNESS_OUT puts the harness somewhere else (the render-parity tooling builds
// one per scene mesh side by side); media/ is referenced relative to it.
const OUT_DIR = process.env.HARNESS_OUT
  ? path.resolve(ROOT, process.env.HARNESS_OUT)
  : path.join(ROOT, "out", "screenshot-harness");
const MEDIA_REL = path.relative(OUT_DIR, path.join(ROOT, "media")).split(path.sep).join("/");

// The View and Advanced menus fold their groups. The scripts here click entries
// directly, so a harness page starts with every group open; HARNESS_FOLDED=1
// keeps the shipped starting point (check-ribbon.mjs, doc screenshots of a menu).
const { VIEW_MENU_HTML, ADVANCED_MENU_HTML } = require(path.join(ROOT, "out", "webviewChrome.js"));
const allOpen = (html) => JSON.stringify(Object.fromEntries([...html.matchAll(/data-fold="([^"]+)"/g)].map((m) => [m[1], true])));
const OPEN_FOLDS = `try{localStorage.setItem("viewer.menu.mesh.view",${JSON.stringify(allOpen(VIEW_MENU_HTML))});localStorage.setItem("viewer.menu.mesh.advanced",${JSON.stringify(allOpen(ADVANCED_MENU_HTML))})}catch{}`;

const { parseMdpaFile } = require(path.join(ROOT, "out", "parser", "mdpaParser"));
const { parseMeshFile } = require(path.join(ROOT, "out", "parser", "meshFileParser"));
const { setElementRadius } = require(path.join(ROOT, "out", "parser", "setElementRadius"));
const { BUILTIN_PROBLEMTYPES } = require(path.join(ROOT, "out", "problemtype", "builtins"));
const { defaultCaseState } = require(path.join(ROOT, "out", "problemtype", "api"));
const { BUILTIN_PRESETS } = require(path.join(ROOT, "out", "problemtype", "materialCatalog"));
const { smoothModel } = require(path.join(ROOT, "out", "parser", "smoothMesh"));
const { reorderModel } = require(path.join(ROOT, "out", "parser", "reorderMesh"));
const { partitionModel } = require(path.join(ROOT, "out", "parser", "partitionMesh"));
const { refineModel } = require(path.join(ROOT, "out", "parser", "refineMesh"));
const { simplexifyModel } = require(path.join(ROOT, "out", "parser", "simplexify"));
const { cropModel } = require(path.join(ROOT, "out", "parser", "cropMesh"));
const { fieldCalcModel, averageField } = require(path.join(ROOT, "out", "parser", "fieldCalc"));
const { mergeManyModels } = require(path.join(ROOT, "out", "parser", "mergeMesh"));
const { renumberModel } = require(path.join(ROOT, "out", "parser", "renumberMesh"));
const { linearToQuadratic } = require(path.join(ROOT, "out", "parser", "linearToQuadratic"));
const { linearize } = require(path.join(ROOT, "out", "parser", "linearize"));
const { translateCoords } = require(path.join(ROOT, "out", "parser", "transformCoords"));
const { hessianFieldModel } = require(path.join(ROOT, "out", "parser", "hessianField"));
const { estimateErrorModel } = require(path.join(ROOT, "out", "parser", "errorEstimate"));
const { sdfFieldModel } = require(path.join(ROOT, "out", "parser", "sdfField"));
const { transferFieldModel } = require(path.join(ROOT, "out", "parser", "transferField"));
const { hexGrid, jitteredPlane, sideBySide, boxSurface } = await import("./opFixtures.mjs");

/**
 * One scene per "additional mesh operation", for the per-operation
 * documentation screenshots (capture-op.mjs). Each returns the model the shot
 * should render plus the op-history label to show in the Edit section.
 *
 * Where the effect is geometric it is staged as a **before/after pair** in one
 * view (sideBySide) — a lone "after" of, say, a smoothed sheet is just a flat
 * sheet and demonstrates nothing. Where the effect is a new FIELD (partition,
 * fieldCalc, averageField) the single result is right, and capture-op.mjs
 * opens the Field panel on that variable instead.
 */
async function buildOpScene(op) {
  switch (op) {
    case "smooth": {
      const before = jitteredPlane(14, 14, 1, 0.45);
      const after = (await smoothModel(before, { method: "taubin", iterations: 20 })).model;
      return { model: sideBySide(before, after), label: "Smooth" };
    }
    case "reorder": {
      // Small enough that the node-id labels capture-op.mjs turns on stay legible.
      const before = hexGrid(3, 3, 1);
      const after = (await reorderModel(before, "rcm")).model;
      return { model: after, label: "Reorder nodes" };
    }
    case "partition": {
      const model = hexGrid(6, 6, 3);
      return { model: (await partitionModel(model, { nparts: 4 })).model, label: "Partition" };
    }
    case "refine": {
      const before = hexGrid(2, 2, 2);
      return { model: sideBySide(before, refineModel(before, 1).model), label: "Refine" };
    }
    case "linearize": {
      // Start linear, raise to quadratic, then drop back — the pair shows the
      // mid-side nodes the operation removes.
      const quadratic = linearToQuadratic(hexGrid(2, 2, 2)).model;
      return {
        model: sideBySide(quadratic, linearize(quadratic).model),
        label: "Quadratic → Linear",
      };
    }
    case "quadraticField": {
      // A quadratic mesh carrying a QUADRATIC nodal field (x^2 is exact at
      // the mid-side nodes, so a corner-only contour would visibly miss the
      // analytic isoline — the case roadmap item 38 exists for).
      const quadratic = linearToQuadratic(hexGrid(4, 4, 2)).model;
      return {
        model: fieldCalcModel(quadratic, {
          expr: "x^2",
          location: "Nodal",
          output: "TEMP",
        }).model,
        label: "Quadratic field (x^2)",
      };
    }
    case "simplexify": {
      const before = hexGrid(2, 2, 2);
      return { model: sideBySide(before, simplexifyModel(before).model), label: "Simplexify" };
    }
    case "crop": {
      // Literal bounds (not derived from the model) so capture-op.mjs can put
      // the very same numbers into the Crop form — the shot has to show the
      // parameters that produced the result standing next to it.
      return {
        model: cropModel(hexGrid(8, 8, 4), {
          kind: "bbox",
          lo: [-1, -1, -1],
          hi: [4.5, 8.5, 5],
          mode: "all",
        }).model,
        label: "Crop",
      };
    }
    case "fieldCalc": {
      const model = hexGrid(8, 8, 4);
      return {
        model: fieldCalcModel(model, {
          expr: "sqrt(x^2 + y^2 + z^2)",
          location: "Nodal",
          output: "RADIAL_DISTANCE",
        }).model,
        label: "Field calculator",
      };
    }
    case "averageField": {
      // A nodal field first, then averaged onto the elements — the elemental
      // result is what the shot colours by.
      const nodal = fieldCalcModel(hexGrid(8, 8, 4), {
        expr: "sqrt(x^2 + y^2 + z^2)",
        location: "Nodal",
        output: "RADIAL_DISTANCE",
      }).model;
      return {
        model: averageField(nodal, {
          variable: "RADIAL_DISTANCE",
          direction: "nodalToElemental",
          target: "Elements",
        }).model,
        label: "Average field",
      };
    }
    case "fieldHessian": {
      // A quadratic field, because a LINEAR one has an exactly zero Hessian —
      // a correct result that would render as a uniform block and show nothing.
      const nodal = fieldCalcModel(hexGrid(8, 8, 4), {
        expr: "x^2 + 0.5*y^2",
        location: "Nodal",
        output: "TEMP",
      }).model;
      return {
        model: (await hessianFieldModel(nodal, { variable: "TEMP" })).model,
        label: "Field Hessian (second derivative)",
      };
    }
    case "estimateError": {
      // Same reasoning: a field the mesh represents exactly has zero error, so
      // the scene needs curvature for the indicator to have anything to show.
      const nodal = fieldCalcModel(hexGrid(8, 8, 4), {
        expr: "sin(x) * cos(y)",
        location: "Nodal",
        output: "TEMP",
      }).model;
      return {
        model: (
          await estimateErrorModel(nodal, {
            variable: "TEMP",
            marking: "fraction",
            markingValue: 0.3,
          })
        ).model,
        label: "Error estimate (Zienkiewicz-Zhu)",
      };
    }
    case "sdfDistance": {
      // A sphere-ish closed surface cutting through the block, so the field has
      // both signs — the whole point of a SIGNED distance.
      const model = hexGrid(10, 10, 6);
      return {
        model: (await sdfFieldModel(model, boxSurface(4.5, 4.5, 2.5, 2.6))).model,
        label: "Signed distance to a surface",
      };
    }
    case "transferField": {
      // Source and target are DIFFERENT discretizations, which is the case the
      // operation exists for — transferring between identical meshes would
      // demonstrate nothing.
      const source = fieldCalcModel(hexGrid(12, 12, 6, 0.66), {
        expr: "sqrt(x^2 + y^2 + z^2)",
        location: "Elemental",
        output: "DENSITY",
      }).model;
      const target = hexGrid(6, 6, 3, 1.32);
      return {
        model: (await transferFieldModel(target, source, {})).model,
        label: "Transfer fields from another mesh",
      };
    }
    case "mergeMesh": {
      // Two sources in ONE operation, which is what the op does now — each
      // lands as its own SubModelPart, so the outline shows them apart.
      const base = hexGrid(4, 4, 2);
      const beam = translateCoords(hexGrid(3, 3, 2), 5.5, 1, 0);
      const column = translateCoords(hexGrid(2, 2, 4), 10.5, 1, 0);
      return {
        model: mergeManyModels(base, [
          { model: beam, name: "beam" },
          { model: column, name: "column" },
        ]).model,
        label: "Merge mesh",
      };
    }
    case "renumber": {
      // Crop first so the surviving ids are genuinely gappy — a renumber of an
      // already-consecutive mesh is a noop and shows nothing.
      const cropped = cropModel(hexGrid(6, 6, 2), {
        kind: "bbox",
        lo: [2.5, -1, -1],
        hi: [99, 99, 99],
        mode: "all",
      }).model;
      return {
        model: renumberModel(cropped, { target: "all" }).model,
        label: "Renumber (compact ids)",
      };
    }
    default:
      throw new Error(`Unknown HARNESS_OP "${op}"`);
  }
}

// SIDEBAR_HTML / FILE_MENU_HTML live in a vscode-free module that isn't part of
// the test build — bundle it on the fly with the repo's esbuild.
async function loadChrome() {
  const esbuild = require(path.join(ROOT, "node_modules", "esbuild"));
  fs.mkdirSync(OUT_DIR, { recursive: true });
  const entry = path.join(OUT_DIR, "chrome-entry.ts");
  fs.writeFileSync(
    entry,
    `export * from "${path.join(ROOT, "src", "webviewChrome").replace(/\\/g, "/")}";
export { localizeHtml, pickCatalogue } from "${path.join(ROOT, "src", "parser", "i18n", "messages").replace(/\\/g, "/")}";
export { TOOLBAR_ICONS } from "${path.join(ROOT, "src", "toolbarIcons").replace(/\\/g, "/")}";`
  );
  const outfile = path.join(OUT_DIR, "webviewChrome.cjs");
  await esbuild.build({
    entryPoints: [entry],
    bundle: true,
    format: "cjs",
    platform: "node",
    outfile,
    logLevel: "silent",
  });
  return require(outfile);
}

// (Typed-array tagging for harness-data.js comes from the shared `taggedJson`
// in src/parser/headlessRender.ts — one tagger for the harness and view_render.)

async function main() {
  fs.mkdirSync(OUT_DIR, { recursive: true });
  const { SIDEBAR_HTML, MENUBAR_HTML, RIBBON_HTML, STATUSBAR_HTML, COMMANDLINE_HTML, ADVANCED_MENU_HTML, VIEW_MENU_HTML, TOOLBAR_HTML, CUT_PANEL_HTML, LOADING_HTML, FLOWGRAPH_PANE_HTML, PLOT_PANE_HTML, buildCsp, localizeHtml, pickCatalogue } =
    await loadChrome();

  // HARNESS_SCENE=spheres swaps in the particle mesh from issue #63, with a
  // radius authored onto it, so the Spheres panel + glyphs can be captured;
  // HARNESS_SCENE=panefields builds a body carrying two nodal fields for the
  // per-pane field shot. Anything else keeps the default structural scene.
  const scene = process.env.HARNESS_SCENE ?? "problemtype";
  let model;
  // HARNESS_SCENE=op + HARNESS_OP=<name> builds a synthetic before/after (or
  // field-carrying) scene for one of the additional mesh operations — see
  // buildOpScene above and capture-op.mjs.
  let opLabel;
  if (scene === "op") {
    const built = await buildOpScene(process.env.HARNESS_OP ?? "");
    model = built.model;
    opLabel = built.label;
  } else if (scene === "badquality") {
    // A plane with a few interior nodes shoved IN-plane, so some quads are
    // near-degenerate slivers (edge ratio well past the "bad" band): the quality panel's "Highlight bad" overlay needs bad
    // elements to exist, and no example mesh has any.
    model = jitteredPlane(12, 12, 1, 0.05);
    const shove = [[3, 3, 0.95, 0], [6, 7, 0, 0.95], [9, 4, -0.95, 0]];
    for (const [i, j, dx, dy] of shove) {
      const p = i + j * 13;
      model.coords[p * 3] += dx;
      model.coords[p * 3 + 1] += dy;
    }
  } else if (scene === "lattice") {
    // A dense regular lattice with one nodal scalar (a soft ball plus a ridge),
    // for the Volume view (roadmap item 22 D). HARNESS_LATTICE sets the cells
    // per side (default 24).
    const n = Number(process.env.HARNESS_LATTICE ?? 24);
    model = fieldCalcModel(hexGrid(n, n, n, 1 / n), {
      expr: "exp(-((x-0.5)^2 + (y-0.5)^2 + (z-0.5)^2) * 18) + 0.4 * exp(-((x-0.25)^2 + (z-0.7)^2) * 60)",
      location: "Nodal",
      output: "DENSITY",
    }).model;
  } else if (scene === "panefields") {
    // Two distinct nodal fields on one body, so the split-view shot can show a
    // different one per pane — the point of per-pane field settings. Synthetic
    // rather than a fixture because no example mesh carries two fields worth
    // colouring (the VTK series has 15 nodes).
    const grid = hexGrid(10, 10, 4);
    const withTemp = fieldCalcModel(grid, {
      expr: "sqrt(x^2 + y^2 + z^2)",
      location: "Nodal",
      output: "TEMPERATURE",
    }).model;
    model = fieldCalcModel(withTemp, {
      expr: "sin(x*0.7) * cos(y*0.7) + z*0.25",
      location: "Nodal",
      output: "PRESSURE",
    }).model;
  } else if (scene === "spheres") {
    const particles = await parseMeshFile(
      path.join(ROOT, "src", "test", "fixtures", "exodus", "DCBmodel_PD_solid.e")
    );
    // The real file carries no radius; author one so the shot shows the
    // radius-driven path rather than only the constant fallback. HARNESS_VARY
    // grades it by x so colour-by-radius has something to show.
    // HARNESS_RADIUS=none keeps the file exactly as shipped (no radius at
    // all) — the real issue-#63 case, which exercises the constant fallback.
    model =
      process.env.HARNESS_RADIUS === "none"
        ? particles
        : setElementRadius(particles, 0.13, "absolute").model;
    if (process.env.HARNESS_VARY) {
      const f = model.fields.find((x) => x.variable === "RADIUS");
      const idx = new Map();
      for (let i = 0; i < model.nodeIds.length; i++) idx.set(model.nodeIds[i], i);
      const block = model.blocks.find((b) => b.vtkCellType === 1);
      for (let c = 0; c < block.count; c++) {
        const i = idx.get(block.connectivity[c]);
        const t = (model.coords[i * 3] - model.bounds.min[0]) /
          (model.bounds.max[0] - model.bounds.min[0] || 1);
        f.values[c] = 0.04 + 0.1 * t;
      }
    }
  } else if (process.env.HARNESS_MESH) {
    // Any mesh the dispatcher can read, so UI that depends on the data itself
    // — field pickers, the time-series chart — can be driven from a file that
    // actually has fields. The default double_arch.mdpa has none.
    // .mdpa is the MDPA provider's own path and is not in parseMeshFile's
    // dispatcher, so route it the way that provider does.
    const meshPath = path.resolve(ROOT, process.env.HARNESS_MESH);
    model = meshPath.toLowerCase().endsWith(".mdpa")
      ? await parseMdpaFile(meshPath)
      : await parseMeshFile(meshPath);
  } else {
    model = await parseMdpaFile(path.join(ROOT, "example", "MDPA", "double_arch.mdpa"));
  }

  // The material catalog the host would post: the shipped rows plus whatever
  // HARNESS_MATERIAL_LIBRARY points at (a JSON preset file, or a directory of
  // them), so the Materials form's picker can be driven and screenshotted with
  // a user row present.
  const harnessLibrary = () => {
    const target = process.env.HARNESS_MATERIAL_LIBRARY;
    if (!target) return { presets: [], problems: [] };
    const abs = path.resolve(ROOT, target);
    const { discoverMaterialLibrary } = require(path.join(ROOT, "out", "problemtype", "materialLibrary"));
    // discoverMaterialLibrary(roots, dirs) joins them, so a directory is its
    // own root and a file is one file inside its own folder.
    return fs.statSync(abs).isDirectory()
      ? discoverMaterialLibrary([abs], ["."])
      : discoverMaterialLibrary([path.dirname(abs)], [path.basename(abs)]);
  };
  const harnessLibraryFiles = harnessLibrary();

  // A representative structural case: domain + support + loads + material.
  const structural = BUILTIN_PROBLEMTYPES.find((p) => p.decl.id === "structural");  const state = defaultCaseState(structural.decl);
  state.assignments = [
    { conditionId: "parts", smpPath: "Parts_Parts_Auto1", values: {} },
    {
      conditionId: "displacement",
      smpPath: "DISPLACEMENT_Displacement_Auto1",
      values: { value: [0, 0, 0], constrained: true },
    },
    { conditionId: "selfWeight", smpPath: "Parts_Parts_Auto1", values: {} },
    { conditionId: "surfacePressure", smpPath: "CONTACT_Contact_Auto1", values: { value: 1000 } },
  ];
  state.materials = [
    { smpPath: "Parts_Parts_Auto1", lawId: "linear_elastic_3d", values: {} },
  ];

  const fileName =
    scene === "op" || scene === "badquality"
      ? "example.mdpa"
      : scene === "lattice"
        ? "lattice.vti"
      : scene === "panefields"
        ? "results.vtu"
        : scene === "spheres"
        ? "DCBmodel_PD_solid.e"
        : process.env.HARNESS_MESH
          ? path.basename(process.env.HARNESS_MESH)
          : "double_arch.mdpa";
  // An op scene shows the operation already applied, so the Edit history lists
  // it — the same state the user would be looking at right after clicking Apply.
  const opState = opLabel
    ? { type: "opState", ops: [{ op: process.env.HARNESS_OP, label: opLabel }], cursor: 1, canUndo: true, canRedo: false }
    : { type: "opState", ops: [], cursor: 0, canUndo: false, canRedo: false };

  const messages = [
    // What the providers post on `ready`: the menubar's document chip and the
    // status bar's engine line. A model file the harness reads from disk is a
    // saved one, so the chip carries no unsaved edits.
    {
      type: "documentInfo",
      name: fileName,
      path: fileName,
      format: fileName.includes(".") ? fileName.slice(fileName.indexOf(".") + 1).toLowerCase() : null,
      dirty: false,
      unsavedEdits: 0,
    },
    { type: "engineStatus", state: { meshio: "idle", mmg: "idle", pyodide: "idle" } },
    { type: "model", model, fileName },
    opState,
    {
      type: "ptCatalog",
      problemtypes: BUILTIN_PROBLEMTYPES.map((p) => ({ decl: p.decl, source: p.source })),
    },
    { type: "ptCase", state },
    // The material catalog the host posts: the shipped rows, and (via
    // HARNESS_MATERIAL_LIBRARY) any workspace library file, so the Materials
    // form's picker can be driven and screenshotted.
    { type: "ptPresets", presets: [...BUILTIN_PRESETS, ...harnessLibraryFiles.presets], problems: harnessLibraryFiles.problems },
  ];
  fs.writeFileSync(
    path.join(OUT_DIR, "harness-data.js"),
    `window.HARNESS_MESSAGES = ${taggedJson(messages)};\n`
  );

  const renderer = process.env.HARNESS_RENDERER === "vtkwasm" ? "vtkwasm" : "vtkjs";
  const nonce = "harnessnonce0123456789abcdefABCD";
  const nonceAttr = process.env.HARNESS_CSP ? ` nonce="${nonce}"` : "";
  const cspMeta = process.env.HARNESS_CSP
    ? `<meta http-equiv="Content-Security-Policy" content="${buildCsp({ cspSource: "'self'", nonce, renderer })}" />`
    : "";
  const bodyAttrs =
    (renderer === "vtkwasm" ? ` data-renderer="vtkwasm" data-vtk-wasm-base="${MEDIA_REL}/vtk-wasm"` : "") +
    (process.env.HARNESS_CORE === "1" ? ` data-mdpa-core-base="${MEDIA_REL}/mdpa-core"` : "") +
    (process.env.HARNESS_RIBBON === "1" ? ` data-ribbon="1"` : "") +
    (process.env.HARNESS_RIBBON_COMMANDS === "full" ? ` data-ribbon-commands="full"` : "");
  // The page shape lives in src/parser/headlessRender.ts (shared with MCP
  // `view_render`) — this script only assembles this scene's messages.
  const html = renderPageHtml({
    messages: { scriptSrc: "./harness-data.js" },
    mediaBase: MEDIA_REL,
    themeVars: HEADLESS_THEME_VARS,
    nonceAttr: nonceAttr || undefined,
    cspMeta: cspMeta || undefined,
    bodyAttrs: bodyAttrs || undefined,
    plots: true,
    localize: process.env.HARNESS_LOCALE
      ? (body) => localizeHtml(body, pickCatalogue(process.env.HARNESS_LOCALE))
      : undefined,
  });
  // Before the viewer's own script, which reads the remembered groups as it loads.
  const openFolds = process.env.HARNESS_FOLDED === "1" ? "" : `<script${nonceAttr}>${OPEN_FOLDS}</script>`;
  fs.writeFileSync(path.join(OUT_DIR, "index.html"), html.replace("</head>", `${openFolds}</head>`));
  console.log(`Harness written to ${OUT_DIR}`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});

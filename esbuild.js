// Bundles the extension host (CommonJS for the Node VS Code runtime) and the
// webview script (ESM/IIFE for the browser-like webview) in one step.
// Never run `tsc` to emit the shipped code — esbuild owns that; `tsc` is only
// used for type-checking (`npm run typecheck`) and compiling tests.
const esbuild = require("esbuild");
const fs = require("fs");
const path = require("path");
const { pathToFileURL } = require("url");

const production = process.argv.includes("--production");
const watch = process.argv.includes("--watch");

// Copy the webview stylesheets (kept as source under webview/) into the
// shipped media/ folder, which is the webview's only allowed local resource
// root. design-system.css is the shared token/base layer (see
// doc/ui-design-system.md) and must be linked BEFORE style.css.
const copyStylePlugin = {
  name: "copy-style",
  setup(build) {
    build.onEnd(() => {
      const out = path.join(__dirname, "media");
      fs.mkdirSync(out, { recursive: true });
      for (const file of ["design-system.css", "style.css"]) {
        fs.copyFileSync(
          path.join(__dirname, "webview", file),
          path.join(out, file)
        );
      }
    });
  },
};

// The MMG WASM binary must sit next to the bundled extension host: activation
// feeds it to initialize({ wasmBinary }) because the Emscripten loader's own
// file lookup breaks once mmg.cjs is bundled away from its package dir.
const copyWasmPlugin = {
  name: "copy-mmg-wasm",
  setup(build) {
    build.onEnd(() => {
      const out = path.join(__dirname, "dist");
      fs.mkdirSync(out, { recursive: true });
      fs.copyFileSync(
        path.join(
          __dirname,
          "node_modules",
          "@loumalouomega",
          "mmg-wasm",
          "dist",
          "mmg-core.wasm"
        ),
        path.join(out, "mmg-core.wasm")
      );
    });
  },
};

// Rust/WASM MDPA core (roadmap item 87): ships beside dist/extension.js,
// dist/mcpServer.js, and the workers so mdpaWasm.ts loads it synchronously
// without touching node_modules.
const copyMdpaCorePlugin = {
  name: "copy-mdpa-core",
  setup(build) {
    build.onEnd(() => {
      const src = path.join(__dirname, "src", "parser", "wasm", "mdpa-core");
      const out = path.join(__dirname, "dist", "mdpa-core");
      const files = ["mdpa_core.js", "mdpa_core_bg.wasm"];
      const missing = files.filter((file) => !fs.existsSync(path.join(src, file)));
      if (missing.length) {
        throw new Error(
          `[esbuild] missing Rust/WASM core build (${missing.join(", ")}); run \`npm run build:mdpa-wasm\`.`,
        );
      }
      fs.mkdirSync(out, { recursive: true });
      for (const file of files) {
        fs.copyFileSync(path.join(src, file), path.join(out, file));
      }
    });
  },
};

// Python problemtypes: the pyodide runtime files are copied verbatim into
// dist/pyodide/ (the loader locates its .wasm/.zip siblings relative to its
// own file, so it must never be bundled — see the `external` entry), and the
// python authoring module ships as dist/problemtypes/kratos_problemtype.py.
const PYODIDE_FILES = [
  "pyodide.js",
  "pyodide.mjs",
  "pyodide.asm.mjs",
  "pyodide.asm.wasm",
  "python_stdlib.zip",
  "pyodide-lock.json",
];
const copyPyodidePlugin = {
  name: "copy-pyodide",
  setup(build) {
    build.onEnd(() => {
      const src = path.join(__dirname, "node_modules", "pyodide");
      const out = path.join(__dirname, "dist", "pyodide");
      fs.mkdirSync(out, { recursive: true });
      for (const file of PYODIDE_FILES) {
        fs.copyFileSync(path.join(src, file), path.join(out, file));
      }
      const ptOut = path.join(__dirname, "dist", "problemtypes");
      fs.mkdirSync(ptOut, { recursive: true });
      fs.copyFileSync(
        path.join(__dirname, "assets", "kratos_problemtype.py"),
        path.join(ptOut, "kratos_problemtype.py")
      );
    });
  },
};

// Extended mesh formats: @meshioplusplus/wasm is ESM-only and its Emscripten
// glue reads import.meta.url, which an esbuild ESM->CJS rewrite would turn
// into undefined — so it is never bundled (see the `external` entry) and ships
// verbatim instead, like pyodide. src/parser/meshio.ts pulls it in through a
// runtime dynamic import and hands it a locateFile pointing at the .wasm here.
// The src/ <- dist/ layout MUST be preserved: src/index.mjs imports
// '../dist/meshioplusplus_wasm.mjs'.
//
// Since 8.8.0 there are TWO native variants of each artifact and index.mjs's
// resolveVariant() picks the threaded `_mt` one under Node — i.e. in the
// extension host — so both files of a pair must ship or the packaged extension
// cannot open any meshio format at all. The mt glue finds its own pthread
// worker relative to its file, so no other change is needed.
//
// Since 17.0.0 the package also ships a FULL artifact (OpenCASCADE, zstd,
// lz4, bzip2; mixed licence, see THIRD_PARTY_NOTICES.md) in the same src/ +
// dist/ layout and the same two variants. It is what `loadMeshioFull`
// ({full: true}) instantiates for the step/iges reads, fitCad and the
// zstd/lz4/bzip2 fallbacks, so all four `_full` files ship beside the lean
// pair — ~53 MB in dist/meshio/, about 18 MB more in the .vsix. Every other
// format and operation keeps instantiating the lean pair.
const copyMeshioPlugin = {
  name: "copy-meshio",
  setup(build) {
    build.onEnd(() => {
      const src = path.join(__dirname, "node_modules", "@meshioplusplus", "wasm");
      const out = path.join(__dirname, "dist", "meshio");
      fs.mkdirSync(path.join(out, "src"), { recursive: true });
      fs.mkdirSync(path.join(out, "dist"), { recursive: true });
      fs.copyFileSync(
        path.join(src, "src", "index.mjs"),
        path.join(out, "src", "index.mjs")
      );
      for (const file of [
        "meshioplusplus_wasm.mjs",
        "meshioplusplus_wasm.wasm",
        "meshioplusplus_wasm_mt.mjs",
        "meshioplusplus_wasm_mt.wasm",
        "meshioplusplus_wasm_full.mjs",
        "meshioplusplus_wasm_full.wasm",
        "meshioplusplus_wasm_full_mt.mjs",
        "meshioplusplus_wasm_full_mt.wasm",
      ]) {
        fs.copyFileSync(path.join(src, "dist", file), path.join(out, "dist", file));
      }
      // package.json records the shipped version; the rest is attribution.
      // The published tarball carries no LICENSE (the MIT text lives at the
      // meshio++ repo root, outside the wasm/ package dir), so guard it; the
      // full artifact's own licence text — MIT AND (LGPL-2.1-only WITH
      // OCCT-exception-1.0), covering OpenCASCADE and the codecs — is
      // THIRD_PARTY_NOTICES.md, which the tarball does ship.
      for (const file of ["package.json", "README.md", "LICENSE", "THIRD_PARTY_NOTICES.md"]) {
        const from = path.join(src, file);
        if (fs.existsSync(from)) fs.copyFileSync(from, path.join(out, file));
      }
    });
  },
};

// Flowgraph (the embedded node editor) ships as a static asset tree that its
// Express server serves. dist/flowgraphServer.js (a third extension entry, see
// below) serves these on an ephemeral port; here we copy the pristine public/
// + views/ from the installed package into dist/flowgraph/, plus our own
// cross-origin bridge client. The package's own app.js/config are not shipped.
const copyFlowgraphPlugin = {
  name: "copy-flowgraph",
  setup(build) {
    build.onEnd(() => {
      const src = path.join(
        __dirname,
        "node_modules",
        "@kratos-flowgraph",
        "flowgraph"
      );
      const out = path.join(__dirname, "dist", "flowgraph");
      fs.mkdirSync(out, { recursive: true });
      for (const dir of ["public", "views"]) {
        fs.cpSync(path.join(src, dir), path.join(out, dir), {
          recursive: true,
        });
      }
      // Flowgraph is AGPL-3.0 — ship its licence next to the served assets.
      fs.copyFileSync(path.join(src, "LICENSE"), path.join(out, "LICENSE"));
      // Our bridge client, injected into the served page by flowgraphServer.ts.
      fs.copyFileSync(
        path.join(__dirname, "flowgraph-bridge", "vscode-bridge.js"),
        path.join(out, "vscode-bridge.js")
      );
    });
  },
};

/** @type {import('esbuild').BuildOptions} */
const extensionConfig = {
  // mmgWorker.js is the worker-thread entry the extension spawns per MMG run
  // (src/mmgWorkerClient.ts); it must sit next to extension.js + the wasm.
  // streamlineWorker.js is the same pattern for streamline traces
  // (src/streamlineWorkerClient.ts): uses the host dispatcher so the
  // Rust/WASM streamline tracer runs when present, with the TS fallback.
  // analysisWorker.js runs the webview analyses' synchronous wasm calls (line
  // probe, watertight, field integrals, level of detail) off the host thread
  // (src/analysisWorkerClient.ts); it loads dist/meshio/ like plotWorker.
  // seriesScanWorker.js runs the multi-file series scans (Plot over time, Flow
  // balance All steps) off the host thread (src/seriesScanWorkerClient.ts); it
  // loads dist/meshio/ like analysisWorker.
  // oracleOpWorker.js runs the meshio++ oracle/adopting operations (smooth,
  // reorder, gradient, repair, …) off the host thread
  // (src/oracleOpWorkerClient.ts); it loads dist/meshio/ like analysisWorker.
  // derivedWorker.js runs derived meshes (slice, isosurface, grid, decimate, …) and
  // partition export (curve or KaHIP) off the host thread
  // (src/derivedWorkerClient.ts); it loads dist/meshio/ like analysisWorker.
  // meshioWriteWorker.js runs meshio++ exports (src/meshioWriteWorkerClient.ts);
  // it loads dist/meshio/ like analysisWorker.
  // meshioReadWorker.js runs meshio++ reads (src/meshioReadWorkerClient.ts);
  // it loads dist/meshio/ like analysisWorker.
  // mcpServer.js is the standalone stdio MCP server (plain `node`, no VS Code).
  entryPoints: [
    "src/extension.ts",
    "src/mmgWorker.ts",
    "src/streamlineWorker.ts",
    // One per extra thread of a many-seed trace (src/streamlinePool.ts).
    "src/streamlineSeedWorker.ts",
    "src/plotWorker.ts",
    "src/analysisWorker.ts",
    "src/oracleOpWorker.ts",
    "src/derivedWorker.ts",
    "src/meshioWriteWorker.ts",
    "src/meshioReadWorker.ts",
    "src/seriesScanWorker.ts",
    // One per extra thread of a series scan (src/seriesStepPool.ts).
    "src/seriesStepWorker.ts",
    "src/mcpServer.ts",
    "src/flowgraphServer.ts",
  ],
  bundle: true,
  format: "cjs",
  platform: "node",
  target: "node18",
  outdir: "dist",
  // pyodide stays external: in dev it resolves from node_modules; in the
  // packaged extension pyRuntime.ts falls back to dist/pyodide/pyodide.js.
  // @meshioplusplus/wasm likewise (see copyMeshioPlugin): ESM-only, and its
  // glue's import.meta.url does not survive a CJS bundle. The "/*" entry
  // matters — meshio.ts's require.resolve("@meshioplusplus/wasm/package.json")
  // is a literal esbuild would otherwise try to resolve at build time.
  external: ["vscode", "pyodide", "@meshioplusplus/wasm", "@meshioplusplus/wasm/*"],
  sourcemap: !production,
  minify: production,
  logLevel: "info",
  // Force the CJS build of mmg-wasm: the ESM one locates its wasm through
  // import.meta.url, which an esbuild CJS bundle rewrites to undefined.
  alias: {
    "@loumalouomega/mmg-wasm": path.join(
      __dirname,
      "node_modules",
      "@loumalouomega",
      "mmg-wasm",
      "dist",
      "mmg.cjs"
    ),
  },
  plugins: [copyWasmPlugin, copyMdpaCorePlugin, copyPyodidePlugin, copyFlowgraphPlugin, copyMeshioPlugin],
};

// The VTK-wasm renderer runtime (roadmap item 12): the patched glue, the wasm
// binary and their licence notices, prepared and hash-verified by
// scripts/vtk-wasm/prepare-assets.mjs into out/vtk-wasm/prepared/, then copied
// into media/vtk-wasm/ (media/ is the webview's only resource root) and
// re-verified there. A production build prepares the runtime itself when it is
// missing and FAILS if the copy does not verify, so a .vsix can never ship a
// partial or unverified binary; a dev build copies only when media/vtk-wasm/ is
// missing or stale (86 MB per rebuild would dominate watch mode) and otherwise
// just warns — the renderer setting then falls back to vtk.js with a message.
// KRATOS_VTK_WASM=skip opts out explicitly (e.g. a vsix built offline).
const copyVtkWasmPlugin = {
  name: "copy-vtk-wasm",
  setup(build) {
    build.onEnd(async () => {
      if (process.env.KRATOS_VTK_WASM === "skip") {
        console.warn("[vtk-wasm] KRATOS_VTK_WASM=skip: media/vtk-wasm/ not refreshed");
        return;
      }
      const prep = await import(pathToFileURL(path.join(__dirname, "scripts", "vtk-wasm", "prepare-assets.mjs")).href);
      let problems = prep.verifyPrepared(prep.PREPARED_DIR);
      if (problems.length) {
        if (!production) {
          console.warn(`[vtk-wasm] runtime not prepared (${problems[0]}); run \`npm run vtkwasm:prepare\` to enable the VTK-wasm renderer`);
          return;
        }
        await prep.prepareAssets();
        problems = prep.verifyPrepared(prep.PREPARED_DIR);
        if (problems.length) throw new Error(`[vtk-wasm] prepared runtime does not verify: ${problems.join(", ")}`);
      }
      const dest = path.join(__dirname, "media", "vtk-wasm");
      // A re-pin changes the SELECTED candidate while the previous runtime in
      // media/ still verifies against its own old manifest, so self-consistency
      // alone would silently ship a stale binary (issue #122). Skip only when
      // the destination matches the prepared tree's own provenance.
      let current = false;
      if (prep.verifyPrepared(dest).length === 0) {
        try {
          const a = JSON.parse(fs.readFileSync(path.join(dest, prep.PREPARED_MANIFEST), "utf8"));
          const b = JSON.parse(fs.readFileSync(path.join(prep.PREPARED_DIR, prep.PREPARED_MANIFEST), "utf8"));
          current = a.candidate === b.candidate && a.tarballSha256 === b.tarballSha256;
        } catch {
          current = false;
        }
      }
      if (current) return; // already current
      fs.rmSync(dest, { recursive: true, force: true });
      fs.mkdirSync(dest, { recursive: true });
      for (const f of [...prep.PREPARED_FILES, prep.PREPARED_MANIFEST]) {
        fs.copyFileSync(path.join(prep.PREPARED_DIR, f), path.join(dest, f));
      }
      const after = prep.verifyPrepared(dest);
      if (after.length) throw new Error(`[vtk-wasm] media/vtk-wasm/ does not verify after copy: ${after.join(", ")}`);
      console.log("[vtk-wasm] runtime copied to media/vtk-wasm/");
    });
  },
};

// Embed the worker source in the nonce-authorized bundle; the worker uses only
// blob: (already allowed by the webview CSP), without fetch/eval/CDN assets.
const recordingWorkerPlugin = {
  name: "recording-worker",
  setup(build) {
    build.onResolve({ filter: /\.worker-source$/ }, ({path}) => ({ path, namespace: "recording-worker" }));
    build.onLoad({ filter: /.*/, namespace: "recording-worker" }, async (args) => {
      const result = await esbuild.build({ entryPoints: [args.path.includes("sectionWorker") ? "webview/sectionWorker.ts" : "webview/recordEncoder.ts"], bundle: true, write: false, format: "iife", platform: "browser", target: "es2021", minify: production, metafile: true });
      return { contents: `export default ${JSON.stringify(result.outputFiles[0].text)}`, loader: "js", watchFiles: Object.keys(result.metafile.inputs).map(file => path.resolve(file)) };
    });
    build.onEnd(() => {
      const out = path.join(__dirname, "media", "recording-licenses");
      fs.mkdirSync(out, { recursive: true });
      for (const name of ["gifenc", "mediabunny"]) {
        const dir = path.join(__dirname, "node_modules", name);
        const license = fs.readdirSync(dir).find(file => /^license/i.test(file));
        fs.copyFileSync(path.join(dir, license), path.join(out, `${name}.txt`));
        const pkg = JSON.parse(fs.readFileSync(path.join(dir, "package.json"), "utf8"));
        fs.writeFileSync(path.join(out, `${name}-source.txt`), `${name} ${pkg.version}\n${JSON.stringify(pkg.repository)}\nUnmodified source: https://registry.npmjs.org/${name}/-/${name}-${pkg.version}.tgz\n`);
      }
    });
  },
};

// The webview's copy of the Rust core (roadmap item 87, Phase 4): the
// --target web .wasm is fetched at runtime from media/mdpa-core/ (media/ is the
// webview's only resource root); the JS glue is bundled into webview.js.
const copyMdpaCoreWebPlugin = {
  name: "copy-mdpa-core-web",
  setup(build) {
    build.onEnd(() => {
      const src = path.join(__dirname, "src", "parser", "wasm", "mdpa-core-web", "mdpa_core_bg.wasm");
      const out = path.join(__dirname, "media", "mdpa-core");
      if (!fs.existsSync(src)) {
        throw new Error(
          "[esbuild] missing webview Rust/WASM core build (mdpa_core_bg.wasm); run `npm run build:mdpa-wasm`.",
        );
      }
      fs.mkdirSync(out, { recursive: true });
      fs.copyFileSync(src, path.join(out, "mdpa_core_bg.wasm"));
    });
  },
};

/** @type {import('esbuild').BuildOptions} */
const webviewConfig = {
  entryPoints: ["webview/main.ts"],
  bundle: true,
  format: "iife",
  platform: "browser",
  target: "es2021",
  outfile: "media/webview.js",
  sourcemap: !production,
  minify: production,
  logLevel: "info",
  // vtk.js expects a browser global and a NODE_ENV; esbuild's browser platform
  // does not provide these by default.
  define: {
    global: "globalThis",
    "process.env.NODE_ENV": production ? '"production"' : '"development"',
    // The wasm-bindgen web glue's default initializer builds a URL from
    // import.meta.url; it is never called (initSync with fetched bytes only).
    "import.meta.url": '"about:blank"',
  },
  plugins: [copyStylePlugin, copyVtkWasmPlugin, recordingWorkerPlugin, copyMdpaCoreWebPlugin],
};

async function main() {
  // Fail fast on a stale node_modules checkout (e.g. a dependency added since
  // the last install): every copy below reads from these paths, and without
  // this the build dies mid-copy with a bare ENOENT that does not say to run
  // `npm ci`. Checked here rather than in each plugin so no bundle work is
  // wasted before the failure.
  const need = [
    "node_modules/plotly.js-strict-dist-min/plotly-strict.min.js",
    "node_modules/plotly.js-strict-dist-min/LICENSE",
    "node_modules/@loumalouomega/mmg-wasm/dist/mmg-core.wasm",
    "node_modules/pyodide/pyodide.js",
    "node_modules/@meshioplusplus/wasm/src/index.mjs",
    "node_modules/@meshioplusplus/wasm/dist/meshioplusplus_wasm_full.wasm",
    "node_modules/@meshioplusplus/wasm/THIRD_PARTY_NOTICES.md",
    "node_modules/@kratos-flowgraph/flowgraph/public",
    "node_modules/@kratos-flowgraph/flowgraph/views",
    "node_modules/@kratos-flowgraph/flowgraph/LICENSE",
    "flowgraph-bridge/vscode-bridge.js",
    "assets/kratos_problemtype.py",
    "webview/plots/plots.css",
  ];
  const missing = need.filter((f) => !fs.existsSync(path.join(__dirname, f)));
  if (missing.length) {
    throw new Error(
      `[esbuild] missing build inputs — node_modules looks stale:\n` +
        missing.map((f) => `  - ${f}`).join("\n") +
        `\nrun \`npm ci\` and rebuild.`
    );
  }
  // The Cartesian-only plotting distribution is local and nonce-authorized.
  // No CDN, eval wrapper, or plotting dependency enters the host bundles.
  const plotDir = path.join(__dirname, "media", "plotly");
  fs.mkdirSync(plotDir, { recursive: true });
  const plotPackage = path.join(__dirname, "node_modules", "plotly.js-strict-dist-min");
  fs.copyFileSync(path.join(plotPackage, "plotly-strict.min.js"), path.join(plotDir, "plotly.min.js"));
  fs.copyFileSync(path.join(plotPackage, "LICENSE"), path.join(plotDir, "LICENSE"));
  fs.copyFileSync(path.join(__dirname, "webview", "plots", "plots.css"), path.join(__dirname, "media", "plots.css"));
  const contexts = await Promise.all([
    esbuild.context(extensionConfig),
    esbuild.context(webviewConfig),
    esbuild.context({ entryPoints: ["webview/plots/main.ts"], bundle: true, platform: "browser", format: "iife", target: "es2021", outfile: "media/plots.js", minify: production, sourcemap: !production }),
  ]);

  if (watch) {
    await Promise.all(contexts.map((c) => c.watch()));
    console.log("[esbuild] watching...");
  } else {
    await Promise.all(contexts.map((c) => c.rebuild()));
    await Promise.all(contexts.map((c) => c.dispose()));
  }
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});

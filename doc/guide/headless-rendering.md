# Headless Rendering

`view_render` renders a mesh or result to a PNG in a headless Chromium — a picture of a saved view with no person driving the viewer, for reports, batch runs and assistants. It is the only MCP tool that can produce an image.

## What it renders

The view is whatever the file opens with by default, unless one is given:

- an inline `viewState` object, as stored under a sidecar's `view` key;
- an explicit `viewPath` (a `.kratosview.json` sidecar, including one saved from another file);
- a named `template` from the `views` folders (item 65's remainder rides this tool).

At most one source; without any, the mesh renders as opened. A sidecar view saved against a different mesh applies what matches and drops the rest in-page, exactly like a reopened preview — the tool reports the validate warnings, and the in-page prune stays the one place unmatched fields are dropped.

`frame` selects a series step (0-based, default: the last step — the money shot of a run); `timeStep` selects an in-file step instead. `width`/`height` default to 1280×720; sides above 4096 px are refused by name. The capture is the `#render-root` viewport at exactly the requested size — UI chrome is hidden for the shot, so the PNG is pure 3D view.

## Requirements

A Chromium on the machine. The tool never downloads one: without it the tool answers `supported: false` with the reason (where to install it, or the `KRATOS_VIEW_RENDER_BROWSER` override), never an error. `browserPath` forces a binary explicitly.

Rendering is always the default vtk.js backend on a software rasterizer — deterministic, like the render-parity captures. A result is verified by reading its pixels, never by trusting the exit.

## Verification

`scripts/render-parity/view-render-check.mjs` compares the interactive harness screenshot of a saved view against the tool's PNG of the same view state with the catalog's tolerance machinery. Run it where a browser exists:

```sh
npm run compile && npm run build:tests
NODE_PATH=<playwright-core dir> node scripts/render-parity/view-render-check.mjs
```

Without a browser the tool's own tests cover everything up to the pixels: discovery refusal, the `supported: false` shape, the size policy, view resolution (including template lookup), and the page assembly.

# Packaged VS Code host checks

These scripts drive the **installed VSIX** inside an isolated code-server
profile with Chromium via `playwright-core`. They complement the Node tests and
webview screenshot harness: extension-host APIs, custom-document lifecycle,
real webview delivery, commands, QuickPicks/InputBoxes, workers and installed
MCP bundles are exercised at the packaged boundary.

They are not part of `npm test`. They do **not** claim desktop VS Code,
Remote-SSH, network-filesystem or KKSS Electron acceptance unless a real
session was run and recorded; code-server proves packaged behaviour.

## Prerequisites

```sh
npm run package
mkdir -p out/host
node node_modules/@vscode/vsce/vsce package --no-dependencies -o out/host/ext.vsix
```

`scripts/vscode-host/host.mjs` installs that VSIX into the fresh profile under
`out/host/profile` and starts code-server on `127.0.0.1:8199`. Put `code-server`
and a `playwright-core` install on `PATH`/`NODE_PATH` (or pass the equivalent
environment in your shell):

```sh
PATH=<dir with code-server>:$PATH \
NODE_PATH=<dir with playwright-core> \
node scripts/vscode-host/<check>.mjs
```

## Maintained matrix

| Area | Script | What it pins |
|---|---|---|
| Save / revert / dirty marker | `marks.mjs` | Save point, undo/redo, clear, watcher reload, manual Revert File and save modal; parses the real custom-editor lifecycle. |
| Auto-save refusal | `autosave.mjs` | `files.autoSave` cannot overwrite the mesh silently; tab stays dirty. |
| Hot exit | `hot-exit.mjs` | An edit writes the operation-recipe backup, leaves the source file untouched, and a `Developer: Reload Window` restores the custom editor with translated geometry still marked unsaved. |
| Timeline and evaluation table | `evaluation-timeline.mjs` | Filename VTK series keep original frame labels across a timeline scrub and record the post-scrub pick frame. |
| Cancellation / responsiveness | `responsiveness.mjs` | Heavy worker analyses do not stall the host round trip; superseded/cancelled replies are dropped. |
| Sidebar and palette parity | `commands.mjs`, `sidebar-expressions.mjs` | Palette commands, activity-bar views, save route; Problemtype sidebar Parameters card and expression persistence. |
| End-to-end memory | `memory.mjs` | Linux only. Samples `/proc` for the extension host (workers and meshio++ staging included), code-server and the browser processes while a 1M-hex mesh opens (`.mdpa`, `.msh`, streamed preview) and after it closes; `HOST_CYCLES` repeats open/close. Reports figures, sets no threshold, and is not a desktop or Remote-SSH budget. |
| Large plots | `plot-memory.mjs` | Linux only. Time to draw, longest webview frame gap, extension-host round trip, cancel latency and process memory for a 1M-row table, a 1M-node mesh and a 100-step history in Plots. Reports figures, sets no threshold. |
| Staged field delivery | `staged.mjs` | > 2 M field rows travel as geometry + metadata first and rows arrive on `requestField`. |
| Early / block-wise LOD preview | `lod-preview.mjs` | On a >8 MB MDPA a partial `lodPreview` arrives before `model`; above `summaryThresholdMb` the summary card's Stream action posts a complete streamed `lodPreview` via the block-wise reader with no model message. |
| Larger workflow checks | `constraints.mjs`, `monitors.mjs`, `monitor-authoring.mjs`, `restart-card.mjs`, `run-guards.mjs`, `terminal-run.mjs`, `terminal-run-solver.mjs`, `quantity-across-runs.mjs`, `plot-monitor-pair.mjs`, `eigen-modes.mjs`, `mmg-sol.mjs`, `handoff-cad.mjs`, `webview-wasm.mjs`, `large-labels.mjs`, `smoke.mjs` | Feature-specific packaged flows recorded in `AGENTS.md` and `CHANGELOG.md`. |

There is no aggregate runner: each script prints `PASS`/`FAIL` lines and exits
non-zero on failure. Keep the script's evidence summary with its feature entry
in `CHANGELOG.md`/`AGENTS.md` when behaviour changes.

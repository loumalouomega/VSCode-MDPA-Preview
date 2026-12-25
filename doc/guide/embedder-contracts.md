# Embedder Contracts

Kratos MDPA Preview exposes six additive, versioned (`version: 1`) webview/host protocol message groups so an embedding host (such as KKSS) can integrate commands, undo/redo, selection, contextual help, and camera linking without altering the default VS Code experience. Embedders that ignore these messages see standard behaviour.

## 1. Command catalogue (`getCommandCatalogue` / `commandCatalogue` / `invokeCommand`)

- **Request (`webview -> host`):** `{ type: "getCommandCatalogue", requestId?: string }`
- **Response (`host -> webview`):** `{ type: "commandCatalogue", version: 1, requestId?: string, commands: EmbedderCommandEntry[] }`
  Each entry carries `id`, `title`, `category`, `summary`, `params` (argument schema), optional `aliases` and `commandId` (`kratos.mdpa.*`), `available`, and `unavailableReason`.
- **Invoke (`webview -> host`):** `{ type: "invokeCommand", id: string, args?: Record<string, unknown> | string, requestId?: string }`
  Resolves command-line names, aliases, and `kratos.mdpa.*` menu actions against `commandSpec.ts` and `MENU_ACTION_COMMANDS`, executing host ops via `OpRunner` or forwarding UI/view actions via `embedderInvoke`.

## 2. Undo routing (`undo` / `redo` / `getHistoryState` / `historyState`)

- **Host -> webview:** `{ type: "undo" }` and `{ type: "redo" }` route to the session's `opUndo` / `opRedo` handlers.
- **Query (`webview -> host`):** `{ type: "getHistoryState" }`
- **Event (`host -> webview`):** `{ type: "historyState", version: 1, canUndo: boolean, canRedo: boolean, undoLabel?: string, redoLabel?: string, appliedCount: number, undoneCount: number }`, emitted on `ready` and whenever the operation stack changes.

## 3. Selection event (`selectionChanged`)

- **Event (`webview -> host`):** `{ type: "selectionChanged", version: 1, kinds: { nodes, elements, conditions, geometries }, totalCount: number, subModelParts: string[], sampleIds: { kind, id }[], truncated: boolean }`
  Emitted (debounced at 80 ms) whenever the active selection changes; `sampleIds` is capped at 50 entries (`SELECTION_SAMPLE_LIMIT`).

## 4. Focused panel (`panelFocused`)

- **Event (`webview -> host`):** `{ type: "panelFocused", version: 1, panelId: string, title: string, guidePage: string }`
  Emitted when a panel opens or takes focus (`EMBEDDER_PANELS` in `src/parser/embedderContract.ts`, e.g. `field`, `selection`, `quality`, `problemtype`, `aleQuality`, `recoverFlux`).

## 5. Camera & navigation presets (`setCamera` / `cameraChanged` / `setNavPreset`)

- **Host -> webview:** `{ type: "setCamera", camera: CameraState }` applies the camera pose in model units and immediately emits `cameraChanged`.
- **Event (`webview -> host`):** `{ type: "cameraChanged", version: 1, camera: CameraState }`, emitted (debounced at 80 ms) on render when the camera changes.
- **Host -> webview:** `{ type: "setNavPreset", preset: "default" | "fusion" | "touchpad" }` switches mouse/trackpad bindings on both the vtk.js and VTK-wasm backends.

## 6. Reviewed result contours

The host sends `{ type: "reviewContour", version: 1, requestId, frame, time, field, kind, component }` after selecting a frame. The numeric request ID correlates the reply. The zero-based frame and recorded time must match the active model. The viewer selects one exact field name and location (Nodal, Elemental or Conditional) and applies scalar, magnitude, x, y or z in Contour mode. It waits for staged field rows before selecting the component. The response is `{ type: "reviewContourResult", version: 1, requestId, ok, error? }`. An incompatible component, ambiguous field, peer pane, recording or superseded frame produces an error. This display action leaves the document and its edit history unchanged.

## Showing a field (`setFieldDisplay` / `fieldDisplayResult`)

- **Host -> webview:** `{ type: "setFieldDisplay", requestId, field?, component?, range? }`. `field` is a variable name (case-insensitive; `Kind:VARIABLE` when both nodal and elemental carry it, otherwise nodal wins), `component` is `"magnitude"`, `"x"`, `"y"`, `"z"` or a 1-based number, and `range` is `[min, max]` in the shown unit, or `null` for the data range. Without `field` the field already shown is changed.
- **Webview -> host:** `{ type: "fieldDisplayResult", requestId, ok, field?, component?, range?, message?, available? }`. A refusal names the fields the mesh carries. Only the display changes; no data is modified.

## Keyboard shortcuts (`meshShortcutCatalog`)

`src/parser/shortcutCatalog.ts` is a vscode-free list of the viewer's keys and what they do, for an embedder's shortcuts window. Its standard-view rows come from the table the key handler reads.

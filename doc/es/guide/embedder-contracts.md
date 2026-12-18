# Contratos para embebedores

> Esta página es una traducción al español de la [versión en inglés](/guide/embedder-contracts).

Kratos MDPA Preview expone seis grupos de mensajes del protocolo webview/host aditivos y versionados (`version: 1`) para que un host embebedor (como KKSS) pueda integrar comandos, deshacer/rehacer, selección, ayuda contextual y vinculación de cámaras sin alterar la experiencia predeterminada de VS Code. Los embebedores que ignoran estos mensajes ven el comportamiento estándar.

## 1. Catálogo de comandos (`getCommandCatalogue` / `commandCatalogue` / `invokeCommand`)

- **Solicitud (`webview -> host`):** `{ type: "getCommandCatalogue", requestId?: string }`
- **Respuesta (`host -> webview`):** `{ type: "commandCatalogue", version: 1, requestId?: string, commands: EmbedderCommandEntry[] }`
  Cada entrada lleva `id`, `title`, `category`, `summary`, `params` (esquema de argumentos), `aliases` y `commandId` (`kratos.mdpa.*`) opcionales, `available` y `unavailableReason`.
- **Invocación (`webview -> host`):** `{ type: "invokeCommand", id: string, args?: Record<string, unknown> | string, requestId?: string }`
  Resuelve nombres de línea de comandos, alias y acciones de menú `kratos.mdpa.*` contra `commandSpec.ts` y `MENU_ACTION_COMMANDS`, ejecutando operaciones del host vía `OpRunner` o reenviando acciones de UI/vista vía `embedderInvoke`.

## 2. Enrutamiento de deshacer (`undo` / `redo` / `getHistoryState` / `historyState`)

- **Host -> webview:** `{ type: "undo" }` y `{ type: "redo" }` se enrutan a los manejadores `opUndo` / `opRedo` de la sesión.
- **Consulta (`webview -> host`):** `{ type: "getHistoryState" }`
- **Evento (`host -> webview`):** `{ type: "historyState", version: 1, canUndo: boolean, canRedo: boolean, undoLabel?: string, redoLabel?: string, appliedCount: number, undoneCount: number }`, emitido en `ready` y cada vez que cambia la pila de operaciones.

## 3. Evento de selección (`selectionChanged`)

- **Evento (`webview -> host`):** `{ type: "selectionChanged", version: 1, kinds: { nodes, elements, conditions, geometries }, totalCount: number, subModelParts: string[], sampleIds: { kind, id }[], truncated: boolean }`
  Emitido (con debounce de 80 ms) cada vez que cambia la selección activa; `sampleIds` está limitado a 50 entradas (`SELECTION_SAMPLE_LIMIT`).

## 4. Panel enfocado (`panelFocused`)

- **Evento (`webview -> host`):** `{ type: "panelFocused", version: 1, panelId: string, title: string, guidePage: string }`
  Emitido cuando un panel se abre o toma el foco (`EMBEDDER_PANELS` en `src/parser/embedderContract.ts`, p. ej. `field`, `selection`, `quality`, `problemtype`, `aleQuality`, `recoverFlux`).

## 5. Presets de cámara y navegación (`setCamera` / `cameraChanged` / `setNavPreset`)

- **Host -> webview:** `{ type: "setCamera", camera: CameraState }` aplica la pose de cámara en unidades del modelo e inmediatamente emite `cameraChanged`.
- **Evento (`webview -> host`):** `{ type: "cameraChanged", version: 1, camera: CameraState }`, emitido (con debounce de 80 ms) en el render cuando cambia la cámara.
- **Host -> webview:** `{ type: "setNavPreset", preset: "default" | "fusion" | "touchpad" }` cambia las vinculaciones de ratón/trackpad en ambos backends vtk.js y VTK-wasm.

## 6. Contornos de resultados revisados

El anfitrión envía `{ type: "reviewContour", version: 1, requestId, frame, time, field, kind, component }` tras seleccionar un fotograma. El índice (desde cero) y el tiempo registrado deben coincidir con el modelo activo. El visor espera los datos del campo y selecciona su nombre, ubicación (Nodal, Elemental o Conditional) y componente (scalar, magnitude, x, y o z) en modo Contorno. La respuesta `{ type: "reviewContourResult", version: 1, requestId, ok, error? }` conserva el identificador numérico. Un componente incompatible, un campo ambiguo, el panel de comparación, una grabación o un cambio de fotograma producen un error. La operación conserva el documento y su historial de edición.

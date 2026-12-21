# Desarrollo

> Esta página es una traducción al español de la [versión en inglés](/guide/development).

La extensión está escrita en TypeScript y empaquetada con [esbuild](https://esbuild.github.io/). Tiene dos runtimes completamente separados —el **host de la extensión** (Node.js, `src/`) y la **webview** (IIFE de navegador, `webview/`)— que se comunican solo vía `postMessage`.

## Compilar y probar

Clone el [repositorio](https://github.com/loumalouomega/VSCode-MDPA-Preview) e instale dependencias con `npm install`, luego:

```bash
npm run compile      # dev build — bundle extension (dist/) and webview (media/)
npm run watch        # rebuild on change
npm run package      # production build (minified, no source maps)
npm test             # parser unit tests (node:test) against repo fixtures
npm run typecheck    # tsc --noEmit
```

::: warning esbuild posee toda la emisión
`tsc` es solo para comprobación de tipos y compilación de pruebas. **No** ejecute `tsc` para compilar la extensión.
:::

Pulse **F5** en VS Code para lanzar un Extension Development Host, luego abra cualquier archivo `.mdpa` (por ejemplo las fixtures bajo `example/`).

Para ejecutar un solo archivo de pruebas:

```bash
npm run build:tests && node --test out/test/mdpaParser.test.js
```

## Disposición del código fuente

| Ruta | Propósito |
|------|---------|
| `src/extension.ts` | Activación, registro de comandos y editor personalizado |
| `src/mdpaEditorProvider.ts` | Editor personalizado para `.mdpa`: analiza el documento, aloja la webview |
| `src/vtkEditorProvider.ts` | Editor personalizado para `.vtk`: descubre archivos hermanos, gestiona la línea temporal, fusiona subpartes |
| `src/parser/` | `mdpaParser`, `vtkLegacyParser` (VTK ASCII → `MdpaModel`), `vtkFileGroup` (gramática de nombres → árbol de línea temporal), `geometryMap`, `meshQuality`, `isoSurface`, `types` |
| `webview/` | `main.ts` (escena VTK), `meshBuilder.ts`, `outline.ts`, `timeline.ts` (barra de reproducción VTK), `qualityPanel.ts`, `fieldPanel.ts`, `fieldData.ts`, `fieldRender.ts`, `quiver.ts`, `colormaps.ts`, `render/navigationCube.ts` (cubo + flechas de eje), `navControls.ts` (panel órbita/desplazar/zoom/encuadrar/centrar), `gridAxes.ts`, `style.css` |
| `syntaxes/` | Gramática TextMate para resaltado |

La tabla de nombres de tipo Kratos → tipo de celda VTK refleja el núcleo `kratos/input_output/vtk_definition.cpp` y `kratos/sources/kratos_application.cpp`.

## Salidas de compilación

| Ruta | Contenido |
|------|----------|
| `dist/extension.js` | Bundle del host de la extensión (CJS, objetivo Node 18) |
| `media/webview.js` | Bundle de la webview (IIFE, ES2021, navegador) |
| `media/style.css` | Copiado desde `webview/style.css` por un plugin esbuild |

`media/` es el único `localResourceRoots` permitido para la webview.

## Contribuir

Los issues y pull requests son bienvenidos en [GitHub](https://github.com/loumalouomega/VSCode-MDPA-Preview). La extensión se libera bajo la [GNU AGPL-3.0-o-posterior](https://github.com/loumalouomega/VSCode-MDPA-Preview/blob/master/LICENSE) (incluye el editor [Flowgraph](https://www.npmjs.com/package/@kratos-flowgraph/flowgraph) con AGPL-3.0).

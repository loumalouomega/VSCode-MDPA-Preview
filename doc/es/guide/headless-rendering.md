# Renderizado headless

> Esta página es una traducción al español de la [versión en inglés](/guide/headless-rendering).

`view_render` renderiza una malla o un resultado a un PNG en un Chromium headless: una imagen de una vista guardada sin nadie conduciendo el visor, para informes, corridas por lote y asistentes. Es la única herramienta MCP que puede producir una imagen.

## Qué renderiza

La vista es la que el archivo abre por defecto, a menos que se dé una:

- un objeto `viewState` en línea, tal como se almacena bajo la clave `view` de un sidecar;
- un `viewPath` explícito (un sidecar `.kratosview.json`, incluido uno guardado desde otro archivo);
- una `template` con nombre de las carpetas `views` (el resto del item 65 viaja en esta herramienta).

Como máximo una fuente; sin ninguna, la malla se renderiza tal como se abre. Una vista de sidecar guardada contra una malla distinta aplica lo que coincide y descarta el resto en página, exactamente como una vista previa reabierta: la herramienta informa las advertencias de validación, y la poda en página sigue siendo el único lugar donde se descartan campos no coincidentes.

`frame` selecciona un paso de serie (base 0, predeterminado: el último paso, la foto estrella de una corrida); `timeStep` selecciona en su lugar un paso dentro del archivo. `width`/`height` por defecto son 1280×720; los lados por encima de 4096 px se rechazan por nombre. La captura es la ventana gráfica `#render-root` en exactamente el tamaño pedido: la interfaz se oculta para la foto, así que el PNG es pura vista 3D.

## Requisitos

Un Chromium en la máquina. La herramienta nunca descarga uno: sin él, la herramienta responde `supported: false` con el motivo (dónde instalarlo, o la anulación `KRATOS_VIEW_RENDER_BROWSER`), nunca un error. `browserPath` fuerza un binario explícitamente.

El renderizado es siempre el backend predeterminado vtk.js en un rasterizador por software: determinista, como las capturas de paridad de renderizado. Un resultado se verifica leyendo sus píxeles, nunca confiando en el código de salida.

## Verificación

`scripts/render-parity/view-render-check.mjs` compara la captura del arnés interactivo de una vista guardada contra el PNG de la herramienta del mismo estado de vista con la maquinaria de tolerancia del catálogo. Ejecútelo donde exista un navegador:

```sh
npm run compile && npm run build:tests
NODE_PATH=<playwright-core dir> node scripts/render-parity/view-render-check.mjs
```

Sin navegador, las propias pruebas de la herramienta cubren todo hasta los píxeles: rechazo por descubrimiento, la forma `supported: false`, la política de tamaños, la resolución de vistas (incluida la búsqueda de plantillas) y el ensamblaje de página.

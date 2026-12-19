# Resumen de encabezado

> Esta página es una traducción al español de la [versión en inglés](/guide/header-summary).

Abrir una malla muy grande significa analizarla, retenerla en memoria varias veces, enviarla al visor y construir una escena desde ella —y la ventana no responde hasta que todo eso termina—. A menudo solo quería saber **qué hay en el archivo**.

Por encima de un umbral de tamaño la vista previa responde esa pregunta en su lugar, y le permite cargar la malla de verdad cuando usted la ha visto.

## Qué obtiene

La ventana gráfica muestra una tarjeta **Header summary**, y la sección **Information** de la barra lateral porta los mismos conteos, así que permanecen tras descartar la tarjeta:

- **Conteos de nodos y celdas**
- **Bloques de entidades**: nombre, clase, conteo, y nodos-por-celda donde el formato lo dice
- **Arreglos de datos**: nombres de variables nodales, de celda y de campo
- **Regiones**: SubModelParts, grupos físicos, bloques de elementos, según el formato
- **Pasos temporales**, cuando el archivo porta una serie

Más **Open full mesh anyway**, que la carga normalmente. Esa elección persiste mientras la pestaña está abierta, así que un archivo que usted pidió nunca vuelve a resumirse a sus espaldas.

Para archivos `.mdpa` también existe **Stream surface preview**: lee el archivo bloque a bloque, conserva solo una muestra geométrica acotada (12.000 celdas y 60.000 filas de nodos), diezma esa muestra en el worker y dibuja la superficie sin cargar la malla. Los conteos siguen siendo exactos mientras la superficie dibujada es una muestra; la línea de estado indica cuántas celdas y caras muestreadas muestra. Cancelar lo detiene y vuelve a la tarjeta de resumen, y reabrir la malla o elegir **Open full mesh anyway** lo reemplaza.

Mientras se muestra un resumen, la malla genuinamente no está cargada: la edición, la exportación y los paneles de análisis no están disponibles, y Save/Export lo dicen en lugar de actuar sobre la nada. Cargar un `.mdpa` completo de al menos 8 MiB también dibuja ahora una superficie anticipada de nivel de detalle mientras el análisis se transmite: aparece detrás de una tarjeta de progreso compacta que deja el lienzo visible e interactivo, la selección sigue desactivada porque no es la malla, y el modelo completo la sustituye cuando termina el análisis. Cancelar, cambiar de fotograma o un error de análisis la limpian.

La ruta bloque a bloque se midió localmente en un `.mdpa` sintético de 10,08 M de celdas / 883 MB: el escaneo tardó unos 2,2 s, la muestra de 12.000 celdas se diezmó en unos 0,7 s y un proceso hijo de Node nuevo alcanzó un pico de 281 MB de RSS (solo evidencia local de Node: esa ejecución no mide los presupuestos de VS Code de escritorio ni de Remote-SSH).

## Cuánto costó

Un resumen es **más barato que analizar, pero no gratis**, y cuánto más barato depende enteramente del formato. La tarjeta siempre dice cuál de estos hizo:

| Costo | Qué ocurrió | Formatos |
|---|---|---|
| **header** | Leyó un prefijo pequeño y se detuvo | VTK XML (`.vtu`, `.vtp`, `.vti`, `.vts`, `.vtr`), `.vtk` heredado, `.ply`, `.stl` **binario**, `.vtm` |
| **scan** | Transmitió el archivo completo una vez, sin construir nada | `.mdpa`, `.obj`, `.stl` **ascii** |
| **buffered** | Leyó el archivo completo en memoria, pero no construyó ninguna malla | `.msh`, `.xdmf`/`.xmf`, el conjunto GiD `.post.*` |
| **read** | El lector analizó la malla para responder, luego la descartó | Exodus, MED, CGNS, Abaqus, Nastran, y los demás formatos meshio++ |

Dos de estos merecen una palabra:

- **`.mdpa` es siempre un scan.** El formato no declara conteos en ninguna parte —el tamaño de un bloque está implicado por cuántas líneas preceden su `End`—, así que no hay encabezado que leer. El scan aun así salta todo lo que hace caro el análisis (sin arreglos, sin modelo, nada enviado al visor), por lo que un `.mdpa` de 2 GB se resume en segundos en lugar de agotar la memoria.
- **El STL binario es el más barato de todos**: el conteo de facetas son cuatro bytes en el desplazamiento 80, así que el resumen lee 84 bytes sin importar el tamaño del archivo.

## Lo que un formato no puede decir

La tarjeta lista estos explícitamente bajo *"Not reported by this format"*, porque un número faltante no es un cero:

- **Bounds** nunca se calculan. Cada escáner tendría que leer las coordenadas, que es la lectura que la función existe para evitar.
- **Cell types** no están disponibles desde un encabezado VTK XML: los tipos son un arreglo de datos en la carga, no un atributo.
- Un **`.vtm`** es un índice, así que sus conteos hijos significarían abrir cada hijo.

Una advertencia que vale la pena conocer: los conteos VTK XML son **tal como se declaran en el archivo**. Las polilíneas, polígonos y tiras de triángulos se expanden a más celdas cuando la malla se abre realmente, así que un resumen `.vtp` puede informar menos celdas que la malla cargada. La tarjeta lo dice.

## Desactivarlo, o cambiar cuándo ocurre

El ajuste es **`kratos.preview.summaryThresholdMb`**, predeterminado **250**.

- Fíjelo a `0` para cargar siempre la malla completa, sea cual sea su tamaño.
- Súbalo o bájelo a gusto: es una heurística aproximada, ya que un megabyte de VTU binario comprimido y un megabyte de STL ASCII cuestan cantidades muy distintas.

El umbral se comprueba cuando un archivo se **abre**. Un archivo que crece más allá de él mientras mira un cálculo no saltará a un resumen, y un archivo resumido no se volverá silenciosamente un análisis completo en la siguiente escritura.

## Headless

El mismo resumen está disponible desde el servidor MCP:

```
mesh_info { "path": "…", "summary": true }
```

Funciona para cada formato compatible e informa `cost`, `bytesRead` y `unknown` exactamente como el panel. Esto es distinto de `metadataOnly`, que es el contrato estricto de solo-encabezado de meshio++ y rechaza todo lo que no puede servir a precio de encabezado.

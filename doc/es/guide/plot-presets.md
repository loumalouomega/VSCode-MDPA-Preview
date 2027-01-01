# Presets de gráficos

> Esta página es una traducción al español de la [versión en inglés](/guide/plot-presets).

El panel rápido Plots porta un selector **Preset** que construye una receta de gráfico completa y validada desde unas pocas entradas —sin cableado manual de fuentes—. Los mismos constructores respaldan la herramienta MCP [`plot_preset`](/guide/mcp) (en inglés), así que un preset ensamblado a mano en el visor y uno construido headless son la misma receta evaluada por el mismo worker. Los presets nunca inventan datos: cada parámetro que necesitan se suministra, cada hueco se informa, y cada rechazo nombra su motivo.

![Un preset de relación entre tablas: carga medida contra desplazamiento desde una tabla de ensayo de tracción, la medición faltante dejada como hueco en lugar de puentearse](/screenshots/plot-presets.png)

## Los presets

### Distribución de campo

Un histograma de un componente (o la magnitud) de un campo Nodal, Elemental o Conditional sobre las entidades de la malla, opcionalmente dentro de un SubModelPart, en el fotograma actual. El botón **Plot distribution** del panel Field lo abre para el campo que está mirando, y el **Show on mesh** del panel rápido hace lo inverso. Las entidades que el campo no cubre se excluyen y se cuentan como huecos, nunca como 0.

### Comparación de secciones a lo largo del tiempo

Una curva por SubModelPart para la media temporal de un campo —presión de entrada contra salida es el caso canónico—. La operación es la media de frontera por defecto (las caras poseídas por exactamente un elemento de la parte) o la media de entidades; un campo vectorial grafica su magnitud o un componente X/Y/Z. Suministre `times` físicos explícitos (uno por fotograma) con un `timeUnit` y el eje es tiempo; sin ellos es una etiqueta de paso, honestamente en lugar de por suposición. Las diferencias deliberadamente **no** se derivan aquí: léalas de las curvas o de la tabla exportada, o pídalas explícitamente (véase abajo). Necesita al menos dos SubModelParts distintos.

### Total ponderado por medida

La suma de un campo **Elemental** escalar por la longitud, área o volumen de cada elemento —una masa total desde un campo de densidad, una potencia total desde un campo de flujo—, por SubModelPart o sobre la malla completa. Los elementos sin valor o sin medida se excluyen y se cuentan, nunca se tratan como cero. Sobre una serie dibuja una línea por región; para el fotograma actual dibuja barras.

### Componentes tensoriales y vectoriales

Una curva por índice de componente de un campo tensorial o vectorial a lo largo del tiempo para un SubModelPart —dé los índices de componentes o solo el ancho del campo (grafica 0 a ancho−1)—. Los componentes se nombran solo por índice: el archivo no declara ningún orden Voigt, así que no se infiere significado alguno de tensión, deformación o invariante. La media es sobre las entidades de la parte por defecto, o su frontera.

### Invariantes tensoriales

Von Mises, hidrostático (traza/3), traza, J2, norma desviadora, máximo/medio/mínimo principales y cizalladura máxima (mitad de la mayor diferencia principal) de un campo tensorial a lo largo del tiempo para un SubModelPart, como la media (o mín/máx) sobre sus entidades. **Usted suministra la disposición de componentes; nunca se adivina**: `full3x3` (fila-mayor xx, xy, xz, yx, yy, yz, zx, zy, zz), `full2x2`, o índices explícitos `{xx, yy, zz, xy, yz, xz}` para un orden tipo Voigt (p. ej. `{xx:0, yy:1, zz:2, xy:3, yz:4, xz:5}`). Omita zz/yz/xz para un problema plano —se toman como cero y el resultado lo dice—. Elija *engineering shear* cuando los términos fuera de diagonal se guardan como γ = 2ε; se dividen por dos. Una fila con un componente no finito es un hueco, nunca cero, y una disposición que no encaja en el ancho del campo se rechaza por nombre. Las unidades siguen al campo fuente (J2 es una unidad al cuadrado, así que no se afirma ninguna).

### Balance de flujo de calor

El flujo de un vector nodal de flujo de calor suministrado a través de SubModelParts de frontera a lo largo del tiempo, positivo hacia fuera del dominio. El campo se toma tal como se da —no se usa ni se infiere conductividad ni gradiente de temperatura— con la misma elección de orientación hacia fuera-o-devanado y grosor 2D opcional que el panel [Flow Balance](/guide/flow-balance) (en inglés).

### Relación entre tablas

Una columna de tabla suministrada contra otra —carga contra desplazamiento, presión contra flujo— con `x`/`y` como los ids de columna del importador (`c0`, `c1`, … en orden de archivo, tal como los muestra `plot_table_read`) y solo las unidades que la tabla suministra. Línea o dispersión.

### Esfuerzos en barras

`memberForces` dibuja el axil, el cortante o el momento a lo largo de las barras. Lee `beam-results.jsonl`, el archivo que un caso de vigas escribe junto a sus resultados. Indique el componente en `component`: `N`, `Vy` o `Mz`, y en el espacio también `Vz`, `T` o `My`. Cada tramo de barras conectadas es una curva a lo largo de su longitud. Se usa el último instante guardado, salvo que indique `frame`.

Kratos guarda estos esfuerzos en secciones interiores de cada elemento, pero el momento máximo suele estar en un apoyo o bajo una carga. Por eso los valores se prolongan hasta los dos extremos de cada elemento con la curva que pasa por sus propias secciones. Esos puntos figuran en la tabla como `end (extended)`. Los diagnósticos indican el valor máximo y dónde está.

Si el cálculo no tiene ese archivo, la herramienta enumera los resultados que hay que pedir. Los esfuerzos nunca se reconstruyen a partir de los desplazamientos.

## Conversión presión-densidad

Una fuente de región `boundaryMean` o `mean` —y por tanto el preset de comparación de secciones y `plot_preset`— acepta un `pressureDensity` explícito en kg/m³ para un campo que registra presión cinemática SI (m²/s²) y la informa en Pa, para que dos secciones se resten en una caída de presión genuina. La densidad nunca se infiere, y todo lo que no sea un campo de presión cinemática bajo una de esas dos operaciones se rechaza por nombre. Los campos desconocidos, ya físicos y no de presión permanecen exactamente como están.

## Comprobación de umbral

Toda corrida evaluada de un preset (o toda llamada `plot_preset` con `evaluate`) puede portar un `threshold`: un `limit` suministrado por el usuario con una dirección, `above` o `below`. La igualdad no es violación, y un hueco se cuenta aparte —nunca pasa, nunca falla—. La respuesta informa cuántos puntos se comprobaron, cuántos fueron huecos, cuántos excedieron, la primera y la peor excedencia con su margen, y un único `ok`. Es una comprobación, no un veredicto sobre la corrida: dice si una curva se mantuvo dentro de un límite que usted fijó.

## Diferencias entre secciones

Con `differences: [{from, to}]` (ids de serie), una corrida evaluada también informa `from − to` en x exactamente coincidentes —la caída de presión entre dos curvas de sección, por ejemplo—. Una x presente en solo un lado, o un hueco en cualquier lado, es un hueco en la diferencia, nunca 0; las series cuyas unidades difieren se rechazan en lugar de restarse. Combinado con `pressureDensity`, dos secciones de presión cinemática se diferencian en pascales.

## En el visor

El selector Preset del panel rápido ofrece cada preset que construye la herramienta `plot_preset`, cada uno habilitado solo cuando la malla abierta suministra lo que necesita (un campo tensorial, dos partes, un total elemental, un vector nodal…): prellena la ruta, el campo actual y los SubModelParts, y la receta construida aterriza en el espacio de trabajo como cualquier receta ensamblada a mano —editable, exportable, y guardada con la misma procedencia—. Distribución, componentes, balance de flujo de calor y peor utilización toman su sección/región de un selector; la relación entre tablas pide la ruta de la tabla y sus dos ids de columna.

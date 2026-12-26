# Calidad de malla

> Esta página es una traducción al español de la [versión en inglés](/guide/mesh-quality).

El botón **Quality** de la barra de herramientas (o el comando **Compute Mesh Quality**) calcula métricas de calidad puramente geométricas para la malla, sin condiciones de frontera ni solver, inspiradas en el `ComputeMeshQualityProcess` de Kratos.

![El panel Mesh Quality: encabezado de veredicto, mín/media/máx por métrica, barras de bandas e histogramas, sobre la malla 3D](https://raw.githubusercontent.com/loumalouomega/VSCode-MDPA-Preview/master/images/quality-panel.png)

## Las métricas

Cada elemento se puntúa en cuatro métricas:

| Métrica | Significado |
|---|---|
| **Aspect / edge ratio** | Razón entre la arista más larga y la más corta (o la razón de aspecto del elemento): los valores altos señalan elementos estirados, tipo astilla. |
| **Min angle** | Ángulo diedro más pequeño (celdas volumétricas) o ángulo interior de esquina (celdas de superficie). Los ángulos pequeños degradan el condicionamiento del solver. |
| **Max angle** | Ángulo diedro / de esquina mayor: valores cercanos a 180° señalan celdas casi degeneradas. |
| **Size gradation** | Cuán abruptamente cambia el tamaño del elemento de un nodo a sus vecinos: los saltos grandes significan una malla despareja. |

Los umbrales que separan las bandas reflejan los valores predeterminados de Kratos.

::: tip ¿Por qué «puramente geométrico»?
Las comprobaciones dependientes de condiciones de frontera y banderas (tetraedros muertos, detección de huecos/agujeros) se omiten intencionadamente: son indefinibles para una malla vista sin su contexto de análisis. Todo lo informado aquí depende solo de las coordenadas de los nodos y la conectividad.
:::

## Leer el panel

Cada métrica es una tarjeta que contiene:

- una línea **mín · media · máx**,
- una **barra de bandas apilada**: la fracción de elementos **Good**, **Acceptable**, **Bad** o **Unacceptable**,
- un **histograma** de la métrica en todos los elementos.

El encabezado muestra un veredicto general —**Mesh quality criteria satisfied** (verde) o una advertencia— y cuántos elementos se analizaron. En el ejemplo anterior, 62 980 tetraedros puntúan 99,9 % Good en razón de aspecto, sin elementos malos.

## Resaltar elementos malos

Cuando una métrica tiene elementos en las bandas **Bad** / **Unacceptable**, su tarjeta gana un botón **Highlight bad (N)**. Haga clic para construir una capa superpuesta roja con exactamente esos elementos en la vista 3D, y **Frame** para acercar a ellos, de modo que pueda encontrar e inspeccionar las celdas problemáticas directamente. Haga clic de nuevo (o **Frame** en otra métrica) para mover el resaltado; cerrar el panel lo borra.

**◂ Previous / Next ▸** recorren los elementos malos de esa métrica en orden de gravedad, el peor primero (empates por id). Cada paso resalta la métrica, encuadra el elemento y lo llena en Inspect; la lectura entre los botones muestra la posición (`3 / 41`). **Collapse slivers** en la barra lateral Edit es la reparación correspondiente: véase `mesh-editing.md` (en inglés).

## Exportar

**Export CSV** escribe una fila por métrica (agregados, conteos y cuotas de bandas, umbrales e IDs de elementos malos) a un archivo `.csv`. Las listas de IDs de más de 100 llegan truncadas con un remate `…(+N more)`; los conteos son enteros.

## Movimientos libres

Con un caso configurado, **Show what the supports allow** enumera los deslizamientos y giros que los apoyos de desplazamiento dejan libres en cada cuerpo conexo; **Play** anima uno. Es lo que los apoyos permiten, no un resultado calculado, y no se detecta una articulación dentro de un cuerpo. `mesh_free_motions` responde a lo mismo por MCP.

## Métricas orientadas al solver (MCP)

`mesh_quality` acepta una lista `metrics` que agrega jacobiano escalado, asimetría (skewness), alabeo (warpage), ahusamiento (taper), razón de radios (tetraedros lineales) y tamaño contra la mediana del bloque.
El jacobiano escalado es el determinante de esquina más pequeño dividido por el producto de las longitudes de arista, normalizado para que un elemento ideal lea 1; un valor negativo significa un elemento invertido. En celdas lineales es igual al valor que informa meshio++ (y por tanto el control de calidad de CAD-Preview) para hexaedros, tetraedros, cuñas, pirámides y cuadriláteros.
En celdas cuadráticas la tangente en cada esquina usa el nodo medio lateral, así que un elemento curvo con esquinas válidas y un nodo medio invertido lee negativo; meshio++ solo lee los nodos de esquina, así que CAD-Preview no detecta ese caso.
Los umbrales son orientativos.

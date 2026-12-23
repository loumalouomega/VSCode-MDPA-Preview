# Gráfico a lo largo del tiempo

> Esta página es una traducción al español de la [versión en inglés](/guide/time-series-plot).

[Inspect](./viewer-outline) le dice un valor en una entidad, en el fotograma que está mirando. **Plot over time** responde la otra mitad de la pregunta: qué hizo ese valor a lo largo de toda la corrida.

![Magnitud del desplazamiento de un nodo graficada a través de cada paso de una serie temporal VTK en el panel Plots, junto al panel Inspect que la lanzó](https://raw.githubusercontent.com/loumalouomega/VSCode-MDPA-Preview/master/images/time-series.png)

Abra una [serie temporal de malla](./timeline), active **Inspect**, haga clic en un nodo o un elemento, y cada sección del panel crece un botón **Plot over time**.

## Qué grafica

Una entidad, una variable, cada paso. Un escalar dibuja una línea; un vector dibuja una por componente (`DISPLACEMENT_X`, `_Y`, `_Z`), nombradas exactamente como la [tabla de datos](/guide/data-table) (en inglés) nombra sus columnas.

- **Haga clic en un punto** para saltar la vista 3D a ese paso. Una regla vertical marca el paso actualmente en pantalla.
- **Pase el cursor** para los valores exactos en un paso.
- **CSV** guarda la serie completa.
- La entidad graficada permanece resaltada en la escena mientras avanza en el tiempo.

## Dónde ocurre el trabajo

El escaneo corre en el host de la extensión, no en la vista previa. Eso no es un detalle de implementación que pueda ignorar, porque es la diferencia entre que la función sea usable y que no: el visor retiene exactamente un fotograma a la vez, así que graficar desde él significaría recorrer toda la línea temporal —una relectura, una reconstrucción completa de escena y un parpadeo de la ventana gráfica por paso— para leer un número.

Cada paso es una lectura nueva de un archivo, así que una serie larga tarda un rato. El progreso se informa por paso y **Cancel** lo detiene; lo recolectado hasta ese punto aún se grafica.

::: tip Una serie de un solo archivo cuesta más por paso
Una serie `.vtk`/`.vtu` es una lectura barata de archivo por paso. Un archivo Exodus o GiD lleva todos sus pasos internamente, y leer uno relee el archivo completo —así que esas series son notablemente más lentas por paso—.
:::

## Lo que se niega a suavizar

Un gráfico que rellena las partes que no conoce es peor que ningún gráfico, así que:

- **Un paso faltante rompe la línea**; nunca se puentea con un segmento recto a través de datos que los archivos no contienen.
- El panel cuenta los dos motivos distintos por separado —*la variable no se escribe en N pasos* es un problema distinto de *esta entidad falta en N pasos*, y tienen correcciones distintas—.
- **Si la malla cambia de tamaño a mitad**, lo dice. El id aún resuelve, pero puede no ser la misma entidad después de ese punto.
- Un paso que no puede leerse se informa y se omite, no es fatal: un archivo a medio escribir de un solver que aún corre es el caso normal.

## Las operaciones de edición no se repiten

El escaneo lee los archivos tal como están en disco. Las operaciones aplicadas en la [barra lateral Edit](/guide/mesh-editing) (en inglés) *no* se reaplican a cada paso: hacerlo costaría casi tanto como recorrer la línea temporal a mano, que es justo lo que esta función existe para evitar.

Eso importa cuando una operación cambió justo lo que está graficando —una variable de calculadora de campos existe solo en la malla editada, y la renumeración cambia los ids—. Así que cuando hay operaciones aplicadas, el panel dice que los valores son los de disco en lugar de dejarlos discrepar silenciosamente con Inspect.

## Headless

La misma serie está disponible para agentes y scripts a través de la herramienta MCP `mesh_field_series` ([MCP](/guide/mcp) (en inglés)), que encuentra los pasos desde una sola ruta de archivo exactamente como lo hace la vista previa y o bien devuelve los valores como JSON o los escribe a `.csv`. Su campo `source` informa si encontró una serie por nombre de archivo, una serie en el archivo, o un único archivo estático —así que un resultado de un punto nunca se confunde con una línea temporal rota—.

## A lo largo de una línea en su lugar: la línea de sonda

Plot over time responde «qué hizo una entidad a lo largo de la corrida»; la **Probe line** del panel Inspect responde «qué hace el campo a lo largo de una línea, en un paso»: active **Probe line** junto a Measure, haga clic en dos nodos, y se abre un gráfico de perfil distancia-contra-valor (sus números son exactamente los de la herramienta MCP `mesh_probe` para los mismos extremos, y los huecos —la línea saliendo de la malla, o una región donde el campo nunca se escribió— rompen la línea del gráfico en lugar de puentearla). En una serie de malla el perfil sigue el paso de la línea temporal: cada fotograma remuestrea los mismos dos extremos.

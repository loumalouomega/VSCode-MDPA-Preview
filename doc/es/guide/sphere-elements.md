# Elementos esfera / partícula

> Esta página es una traducción al español de la [versión en inglés](/guide/sphere-elements).

Las mallas de peridynamics y DEM no están hechas de los triángulos y tetraedros habituales —son nubes de **elementos de un nodo**, cada uno representando una partícula con un radio—. Exodus las escribe como tipo de elemento `SPHERE`; Kratos DEM escribe partículas esféricas.

**Advanced ▸ Spheres…** las renderiza como esferas reales en lugar de puntos.

![Partículas SPHERE de Exodus renderizadas como esferas reales dimensionadas por su RADIUS, con el panel Spheres y el formulario Set element radius](https://raw.githubusercontent.com/loumalouomega/VSCode-MDPA-Preview/master/images/spheres.png)

## Por qué un renderizado dedicado

Una celda de un nodo no tiene extensión. Dejada a la ruta ordinaria se vuelve un vértice y se dibuja como un **punto de pantalla de tamaño fijo**: el mismo puñado de píxeles sea la partícula de un milímetro o de un metro, y el mismo tamaño por mucho que aleje el zoom. Eso no dice nada sobre la discretización.

Los glifos esfera se escalan en el espacio del *modelo*, así que se comportan como geometría: crecen al acercar el zoom, las partículas vecinas visiblemente se tocan o no, y una malla con radios variables se ve como lo que es.

## De dónde viene el radio

**De la malla, cuando tiene uno.** Exodus guarda un número fijo de *atributos* de punto flotante por elemento —el hogar estándar del radio de una `SPHERE`— y la extensión expone uno nombrado `RADIUS` como un campo `Elemental` ordinario. Los resultados de Kratos DEM portan `RADIUS` como campo Nodal (o dentro de cada registro de elemento GiD `Sphere`/`Circle` cuando `PostRadius` está desactivado); se leen tanto `Elemental` como `RADIUS` escalar Nodal. Cuando tal campo está presente el renderizado de esferas se activa **automáticamente**: esa geometría *es* la malla, no una superposición de análisis.

**De una constante, cuando no lo tiene.** Este es el caso común —un archivo real de peridynamics declara rutinariamente sus partículas y ningún radio en absoluto—. El panel sugiere uno y dibuja cada partícula a ese tamaño: **la mitad de la mediana del espaciado al vecino más cercano**, para que una retícula regular de partículas se renderice como esferas que justo se tocan. Puede anularlo.

Una malla sin campo de radio *no* se cambia a esferas por sí sola —de otro modo toda nube de puntos ordinaria se volvería silenciosamente un pozo de pelotas—. Abra el panel y actívelo.

## El panel

- **Show spheres**: alterna los glifos. **Frame** acerca a ellos.
- **Scale**: un multiplicador sobre el radio propio de cada partícula. Útil para hacer legible una nube dispersa sin editar los datos.
- **Constant radius**: usado para las partículas que el campo `RADIUS` no cubre (y para todas cuando no hay campo). Prellenado con la sugerencia.
- **Detail**: teselación de la esfera (8 / 16 / 32 / 48), mostrada solo si el renderizador no puede trazar esferas por rayos; por encima de ~50 000 partículas el panel advierte contra los ajustes más finos. Ambos renderizadores dibujan las partículas como esferas por trazado de rayos, exactas a cualquier zoom, así que no hay nada que ajustar. Bajo Clip una partícula se conserva o se descarta entera según su centro.
- **Colour**: **By radius** mapea los radios a través de los mapas de colores y leyenda habituales, para que una discretización graduada se lea de un vistazo. Solo se ofrece cuando la malla realmente tiene un campo de radio. Mientras el panel **Field** está abierto con **Contour** activo sobre una malla de partículas, los glifos se colorean por la componente de campo seleccionada (por ejemplo magnitud o `Z` de `VELOCITY`, con la leyenda y rango de Field), así que los resultados DEM `.post.bin` escritos por el solver pueden leerse por velocidad de partícula; **By radius** tiene precedencia cuando se activa.

Mientras se muestran los glifos, las capas subyacentes de un nodo quedan ocultas —de otro modo se dibujarían como puntos *dentro* de cada esfera—. Su visibilidad se restaura al desactivar el renderizado.

## Hacer que el radio sea parte de la malla

**Write to mesh** convierte la constante del panel en un campo `RADIUS` real. Esto es una [operación de malla](/guide/mesh-editing) (en inglés) normal: es deshacible, aparece en la lista del historial, se guarda en una receta, y persiste en **Save / Export**.

La misma operación tiene una forma más completa en la barra lateral **Mesh Modification**, como **Set element radius**:

- **set to**: asigne un radio absoluto, creando el campo si la malla no tiene ninguno.
- **scale ×**: multiplique los radios *existentes*, lo que preserva la variación por partícula. Sin radios que escalar no hace nada en lugar de inventar una base, ya que eso aplanaría cada partícula a un tamaño.
- **part**: limite el cambio a un SubModelPart y su subárbol. Esto importa más de lo que parece: un archivo Exodus multi-bloque fusiona todos sus bloques `SPHERE` en una sola capa dibujable, así que los SubModelParts (`block_1`, `block_2`, …) son el único asa que queda para dar radios distintos a partículas de volumen y de frontera.

También es alcanzable desde la herramienta MCP `mesh_transform` ([MCP](/guide/mcp) (en inglés)):

```json
{ "op": "setElementRadius", "value": 0.136, "mode": "absolute", "target": "block_1" }
```

y `mesh_info` informa una sección `spheres` (cuántas partículas, si portan un radio, y el valor sugerido si no).

## Exportar

- **`.exo` / `.e` / `.ex2`**: el radio se escribe de vuelta como un atributo genuino por elemento de Exodus, así que hace ida y vuelta. Note que la exportación es por lo demás con pérdida: los nombres de bloque y conjuntos de nodos vuelven como SubModelParts, pero un SubModelPart de elementos que no coincide con un bloque entero y una serie temporal no sobreviven.
- **`.mdpa`**: escrito como `Begin ElementalData RADIUS`. `RADIUS` es una variable Kratos real, así que esto es lo que Kratos DEM espera leer.
- **`.vtu` / `.vtk`**: portado como dato de celda ordinario.
- **`.stl` / `.ply`**: las celdas de un nodo no tienen superficie, así que se descartan.

## Una nota sobre Kratos DEM

El renderizado lo decide el dato, no un formato ni un nombre: cualquier malla con elementos de un nodo y un campo `RADIUS` escalar `Elemental` **o Nodal** se renderiza como esferas. Un `.mdpa` con un bloque de elementos puntuales y un bloque `Begin ElementalData RADIUS` o `Begin NodalData RADIUS` funciona también por tanto. Kratos DEM escribe las mallas primarias `.post.bin` como elementos de un nodo `Sphere` (3D) o `Circle` (2D) con resultados Nodales `VELOCITY`/`RADIUS`; el lector binario nativo de GiD los convierte en celdas ordinarias de un nodo y campos Nodales, así que la misma vista previa abre la salida DEM directamente. `scripts/screenshots/check-dem-particles.mjs` conduce el paquete webview real sobre el `src/test/fixtures/gid-post/dem_spheres.post.bin` capturado: las esferas se activan solas (4/4 radios), seleccionar la componente `Z` de `VELOCITY` en el panel Field con Contour colorea una partícula rebotada frente a tres cayendo en ambos extremos del mapa de colores (`data: -0.491 … 0.510`), y **By radius** cambia los glifos al mapa de colores de radio, sin mensaje de edición ni error de página.

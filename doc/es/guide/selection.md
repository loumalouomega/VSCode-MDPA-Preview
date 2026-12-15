# Conjuntos de selección y autoría de Properties

> Esta página es una traducción al español de la [versión en inglés](/guide/selection).

Seleccione lo que le importa, actúe sobre ello una vez.

Abra el panel con el botón **Selection** de la barra de herramientas y elija el modo de gesto —**Single**, **Box** o **Lasso**— desde la pista segmentada. **Ctrl+click** alterna el elemento, la condición o la geometría elegida en el conjunto ACTIVE en cualquier modo (cada clase conserva su propio espacio de ids —un Element 2 y una Condition 2 son cosas distintas y permanecen distintas—). **Box** convierte un arrastre izquierdo en una adición por lote de banda elástica. En el renderizador predeterminado, caja y lazo leen el búfer de ids de la GPU, así que eligen exactamente lo visible dentro de la región —hasta una celda de un píxel de ancho, y nunca una oculta tras otra—. El botón **X-ray** (mostrado en los modos Box y Lasso) en su lugar elige cada entidad cuyo centro cae dentro de la región, ocultas incluidas; ignora Clip y está limitado a dos millones de entidades dibujadas. El renderizador experimental VTK-wasm no tiene selección GPU y muestrea en su lugar una retícula acotada de puntos, que puede perder celdas muy pequeñas. **Lasso** coloca vértices un clic a la vez (un polígono SVG sigue al cursor); hacer clic en el primer vértice o pulsar **Enter** cierra la región y elige todo dentro, y **Escape** cancela el lazo abierto. **Escape** en un panel en reposo limpia el conjunto activo.

## Conjuntos de selección

Un conjunto es un grupo nombrado de entidades. Porta una **semilla**:

| Semilla | Cómo se derivan los ids |
|---|---|
| elecciones explícitas | los ids en los que hizo clic / encajonó |
| SubModelPart | el subárbol de la parte |
| rango de campo | las mismas celdas que colorea el modo Threshold del visor (con la misma regla «todos/alguno nodo en rango») |
| métrica de calidad | elementos bad / unacceptable de `meshQuality` |
| id de propiedad | cada fila de bloque que apunta a un id `Begin Properties` |

La semilla es el mecanismo de supervivencia: todo en esta extensión es una reconstrucción, y un conjunto **revuelve su semilla contra cada modelo nuevo** —un paso de línea temporal, una edición, un tick del vigilante—. Un conjunto sembrado por un rango de campo sigue la línea temporal paso a paso; un conjunto elegido explícitamente conserva exactamente los ids que aún existen en la malla y poda el resto. Una selección que nunca sobrevive silenciosamente a ids no relacionados es el contrato entero: los predicados siguen funcionando a través de ediciones porque el predicado aún coincide, y las elecciones congeladas se encogen a sus supervivientes honestamente.

## Seleccionar con una fórmula

En el constructor de semillas elija **Formula** y escriba una expresión booleana sobre `x`, `y`, `z`, campos nodales y globales, usando `< <= > >= == != && || !`, por ejemplo `z <= 0.0` (la base del modelo) o `x > 1 && TEMP > 300`. La regla decide cómo califica una celda: *all nodes* (predeterminado), *any node* o en su *centroid*. **Add & create SubModelPart** convierte el resultado en una parte en un paso. La misma semilla funciona en `mesh_select` y `createSubModelPartFromSelection`: `{"kind":"formula","expr":"z <= 0.0"}`.

## Área y volumen

La sección Information muestra el volumen del modelo (o el área en 2D) y el menú de información del SubModelPart (el botón ⓘ) muestra la longitud, área o volumen de cada parte. Los números se cachean en el sidecar `.kratosview.json` y se recalculan cuando la malla cambia. `mesh_info` los informa como `measure`.

## Sobrevivir una reapertura

Los conjuntos de selección son **estado de vista**, así que se guardan junto a la malla en `<stem>.kratosview.json` bajo la clave de vista —el mismo sidecar que conserva sus marcadores de cámara y ajustes de campo—. Cerrar y reabrir la vista previa trae los conjuntos de vuelta.

Lo que se guarda es la **semilla**, no la respuesta: un conjunto predicado guarda su definición y se revuelve contra la malla que se abre, así que un rango de campo sigue lo que el archivo diga ahora en lugar de lo que decía cuando usted se fue. Un conjunto elegido explícitamente no tiene nada que re-derivar, así que su instantánea de ids también se guarda —y se poda al volver, con una línea que nombra las elecciones que ya no están en la malla—. Nada aquí es geometría: guardar un conjunto nunca agrega una entrada al historial Edit y nunca marca el documento como no guardado, y no hay herramienta MCP para los conjuntos mismos (`mesh_select` ya evalúa las mismas semillas headless, y los actos que un conjunto impulsa son operaciones ordinarias).

Los conjuntos se acotan como el resto del sidecar (un número acotado de conjuntos, y un número acotado de ids por clase), porque el sidecar es una anotación de vista en lugar de una exportación de malla.

## Actuar sobre una selección

- **New SubModelPart**: crea un SubModelPart que contiene la selección, con los nodos de las celdas seleccionadas viajando con ellas (la regla de subconjunto padre/hijo de Kratos). Es una operación ordinaria y deshacible: aparece en el historial Edit como cualquier otra edición.
- **Export**: escribe la selección como su propio archivo de malla, preservando ids originales (campos cortados a supervivientes, SubModelParts estrechados).
- **Delete entities**: elimina las entidades seleccionadas como una única edición deshacible. No hay segunda regla: el borrado es el complemento de la exportación de la selección, así que las conditions sobre la región superviviente permanecen, las restricciones desaparecen con sus nodos, los campos se cortan a supervivientes, los SubModelParts se estrechan y los nodos huérfanos se limpian. Deshacer los trae de vuelta.
- **Isolate / Hide / Restore**: suprime capas de bloque por cuota de selección (la granularidad de bloque se declara en el tooltip de cada botón, no se oculta). Nada aquí toca sus casillas del esquema; Restore lo pone todo de vuelta.
- **Frame**: encuadra la vista al resaltado del conjunto.
- **Clear**: vacía el conjunto activo (su semilla permanece, así que puede revolverla eligiendo de nuevo o con un cambio de modelo).

## Editor de Properties (Advanced ▸)

Lista cada bloque `Begin Properties <id>`. **Edite un valor en el lugar** (Enter confirma —un número, `True`/`False`, un vector `[1,2,3]`, o texto crudo conservado tal cual), **New** / **Clone** / **Delete** un conjunto, y **Assign** un conjunto a las entidades de un SubModelPart reescribiendo sus filas `propertyIds`. Las geometrías no portan properties y se rechazan por nombre; un borrado se rechaza mientras cualquier bloque aún referencie el conjunto.

Ambas formas de autoría se exponen deliberadamente —posible con vigas de un pórtico compartiendo un `CROSS_AREA`:

- **Shared-property editing** cambia el conjunto en el lugar; cada bloque que apunta a ese id lo ve.
- **Clone-and-reassign** copia el conjunto a un id nuevo sin tocar bloques, luego `assign` apunta bloques seleccionados a él selectivamente.

El `CROSS_AREA` de una viga se resuelve a través de estos conjuntos (Properties primero, luego un campo Elemental), así que editarlo re-renderiza los tubos de la viga inmediatamente —sin segunda fuente de verdad—.

## Select region (Mesh Modification ▸ Selection & combination)

El formulario **Select region** (meshio++ 18.0.0) crea un SubModelPart desde celdas o puntos elegidos por geometría: una **box**, un **plane** (conserva el lado normal), una **sphere**, el *k*-ésimo **connected component**, o un **patch grown from a seed point** —la faceta más cercana al punto, luego cada vecino alcanzable sin cruzar un ángulo diedro por encima del límite (predeterminado 30°), que selecciona «esta cara plana» de una superficie tipo CAD—. Los criterios se combinan (todos deben cumplirse). *test* decide cómo una celda reduce sus nodos para los tests geométricos (todos los nodos, algún nodo, o el centroide). Los nodos de las celdas viajan dentro, así que la parte es válida para Kratos. Es una operación ordinaria deshacible (`selectRegion` en recetas y `mesh_transform`; también `selectRegion name=Top plane=[0,0,0,0,0,1] mode=centroid` en la línea de comandos).

## Headless (MCP)

Los predicados de selección y las mutaciones de propiedades también funcionan headless:

- **`mesh_select`** evalúa una semilla (`part` / `field` / `quality` / `property`) y devuelve las listas de ids por clase —las mismas celdas que muestra el panel—.
- **`mesh_transform`** acepta `setProperty`, `createProperty`, `cloneProperty`, `deleteProperty`, `assignProperty`, `createSubModelPartFromSelection` y `deleteEntities` —una semilla dada a esa op se resuelve contra el modelo rodante en tiempo de aplicación, lo que hace de «seleccionar por campo, etiquetar properties, agrupar en una parte» un único arreglo de ops encadenado, y de «eliminar la selección» un registro nombrado más—.

Los conteos de selección y la disponibilidad de acciones se actualizan mientras el panel permanece abierto tras ediciones, deshacer/rehacer, recargas y cambios de línea temporal. La entrada en borrador y el foco de teclado se preservan durante estas actualizaciones.

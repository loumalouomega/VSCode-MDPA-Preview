# El visor 3D y el esquema

> Esta página es una traducción al español de la [versión en inglés](/guide/viewer-outline).

## Paneles y comandos

Pulsa **Use panel tabs** para cambiar de sección con los iconos laterales. Puedes abrir varias secciones a la vez. Pulsa de nuevo un icono resaltado para cerrar esa sección. Si falta espacio, se ocultan primero las secciones más antiguas. La última permanece visible. La chincheta da prioridad al panel fijado siempre que quepan ambos. Haz doble clic en el separador para ajustar el ancho automáticamente. **Stack panels** recupera la disposición anterior. En KKSS la cinta está activa de forma predeterminada. En VS Code es opcional. Con la cinta activa, usa la lupa para buscar comandos, marcar favoritos y organizar los grupos.

El cubo representa elementos, el triángulo indica condiciones y el símbolo combinado identifica grupos con ambos tipos. Los puntos representan nodos, la curva indica geometrías y la carpeta señala un grupo vacío. El recuento incluye los subgrupos.

Filtra por nombre o tipo sin cambiar la visibilidad. Pulsa el icono para aislar una capa y vuelve a pulsarlo para restaurar la vista. **Save visibility** guarda una vista que puedes recuperar con **Recall** hasta que se reconstruya la escena.

## Cómo se dibuja la malla

El visor construye **una capa por bloque de entidades** y una por SubModelPart:

- Se renderizan **nodos, elementos, condiciones y geometrías**. Los datos de solo puntos (nubes de nodos, SubModelParts de solo nodos) se dibujan como vértices puntuales.
- Los **elementos volumétricos** (tetraedros, hexaedros, cuñas, pirámides) se muestran como su **superficie frontera**: las caras interiores compartidas por dos celdas se descartan, así que se ve la piel exterior en lugar de un bloque sólido.
- Los **elementos cuadráticos** se aproximan por sus **nodos esquina** (la envolvente de aristas rectas); los nodos medios de arista no se curvan.
- Cuando los bloques de superficie encierran los bloques volumétricos, estos se abren **ocultos**, porque su frontera ya está dibujada. Active la capa volumétrica para mostrarla. Las condiciones de superficie en parte de un cuerpo, como una sola cara cargada, dejan el cuerpo a la vista.
- Un modelo plano, como un pórtico en el plano XZ, se abre de frente.

## El árbol de esquema (Layers)

![El árbol Layers: un grupo Mesh y un grupo SubModelParts, cada fila una capa activable con una muestra de color y un conteo de entidades](https://raw.githubusercontent.com/loumalouomega/VSCode-MDPA-Preview/master/images/outline-layers.png)

La sección **Layers** lista cada capa en dos grupos:

- **Mesh**: una fila por bloque de entidades (p. ej. `Element3D4N`, `SurfaceCondition3D3N`), con la muestra de color del bloque y el conteo de entidades.
- **SubModelParts**: la jerarquía completa de SubModelParts, anidada a cualquier profundidad.

Cada fila tiene:

- una **caja de verificación**: activar / desactivar esa capa (mostrarla / ocultarla),
- una **muestra de color**: el color de la capa en la escena,
- una **etiqueta**: haga clic para **encuadrar** (acercar la cámara a) esa capa,
- un **conteo de entidades**.

Los SubModelParts se abren **ocultos** por defecto, así que puede revelarlos uno a uno para aislar una entrada, salida, frontera o superficie de contacto:

![Un SubModelPart aislado: la malla completa oculta, una sola subregión mostrada en el color de su capa](https://raw.githubusercontent.com/loumalouomega/VSCode-MDPA-Preview/master/images/outline-isolate.png)

Los SubModelParts anidados pueden alargarse. **View ▾ ▸ Flat SubModelPart list** reemplaza el árbol por una lista plana en orden de profundidad primero, etiquetando cada parte anidada con su ruta completa (`Domain/Left/Inlet`) para que dos hijos con el mismo nombre sigan siendo distinguibles. Solo cambia qué filas se dibujan: la visibilidad de capas, la opacidad, los botones de fila y la malla quedan intactos, y desactivarlo restaura el árbol con sus casillas como las dejó. La elección se guarda en el sidecar de vista junto a la malla, así que reabrirla la conserva.

Las filas de SubModelPart también llevan dos botones extra:

- un **botón de exportación**: escribir solo esa parte (y su subárbol) en cualquier formato compatible (véase [menú File](./opening-a-preview)),
- un **botón ✕ de borrado**: eliminar la parte y sus entidades de la malla como una edición deshacible (véase [Mesh Editing & History](/guide/mesh-editing) (en inglés)).

## Etiquetas de ID de nodo y celda

El botón **Node IDs** de la barra de herramientas superpone el ID de cada nodo en la escena, y la línea de comandos `elementIds`, `conditionIds` y `labels target=… source=…` muestra IDs de elemento o condición, IDs de Properties, rutas de SubModelPart o el valor del campo activo en los centroides de las celdas. Con el renderizador vtk.js cada panel se etiqueta hasta 6 000 etiquetas visibles por panel: los nodos ocultos tras una superficie se descartan contra el búfer de profundidad, las etiquetas concurridas se adelgazan en una rejilla de espacio de pantalla, y la construcción de centroides y la proyección se reparten entre fotogramas de animación para que una malla de 1 000 000 de elementos se mantenga dentro del presupuesto de 60 Hz en cada zoom. El renderizador VTK-wasm conserva el límite más simple de 1 000 nodos y un solo panel para las etiquetas de nodo.

## El panel de estadísticas

La sección **Information** —uno de los paneles de solo lectura plegados en el grupo colapsado **Advanced** de la barra lateral, debajo de todo lo que edita el modelo— informa conteos de nodos / elementos / condiciones / geometrías, el número de SubModelParts, la dimensionalidad **2D / 3D** detectada y la **caja envolvente** de la malla. Si un tipo de elemento Kratos no se pudo mapear a una celda VTK dibujable, su nombre aparece aquí en lugar de descartarse en silencio: una forma rápida de detectar un elemento inusual en un archivo grande.

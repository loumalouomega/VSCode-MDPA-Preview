# Abrir una vista previa

> Esta página es una traducción al español de la [versión en inglés](/guide/opening-a-preview); las páginas enlazadas y aún no traducidas abren la versión en inglés.

El editor de texto sin formato es el **predeterminado** para archivos `.mdpa` y de malla: la vista previa se abre como un editor personalizado separado junto al texto (o en su lugar), así que el texto del archivo está siempre a un clic de distancia.

## Cuatro formas de abrir

- **La barra lateral de Kratos**: haga clic en el icono de Kratos en la barra de actividades (la franja del extremo izquierdo de VS Code). Es la única ruta que **no necesita ningún archivo abierto**; véase [La barra lateral de Kratos](#la-barra-lateral-de-kratos) más abajo.
- **Botón en la barra del editor**: abra el archivo en el editor de texto y luego haga clic en el icono de vista previa de la barra superior del editor.
- **Menú contextual del Explorador**: haga clic derecho en el archivo en el Explorador y elija **Open MDPA Preview** (para `.mdpa`) o **Open VTK Preview** (para cualquier formato de malla).
- **Paleta de comandos** (`Ctrl+Shift+P` / `Cmd+Shift+P`): ejecute **Kratos MDPA: Open MDPA Preview** o **Kratos VTK: Open VTK Preview**. Los comandos de la paleta también cubren **Reset Camera**, **Toggle Node IDs**, **Compute Mesh Quality**, **Field Visualization** y **Find Entity by ID** para la vista previa activa.

## La barra lateral de Kratos

El icono **Kratos** de la barra de actividades abre un panel que funciona desde una ventana en frío: no hace falta tener nada abierto primero:

- **Open Mesh File…**: un selector de archivos sobre todos los formatos compatibles; la elección se abre en la vista previa correspondiente.
- **Open Empty Preview**: levanta la propia ventana de vista previa con una ventana gráfica vacía, para cuando quiere la herramienta lista antes de elegir una malla. Es un lanzador: abrir un archivo desde ella entrega el paso a la vista previa ordinaria y la ventana vacía se cierra.
- **Load Problem…**: extrae un `.kratosproblem.zip` y abre su malla, ediciones y configuración de caso (véase **Load problem…** más abajo).
- **Recent Meshes**: las diez últimas mallas abiertas, la más reciente primero. Haga clic en una fila para reabrirla; la **✕** en línea la olvida y el botón de la barra de título borra la lista. Las mallas que desde entonces se movieron o eliminaron desaparecen solas.

**Kratos Runs** —la lista de corridas del solver rastreadas— aparece también aquí mientras exista alguna corrida, junto a su ubicación habitual en el Explorador, para poder vigilar un cálculo sin salir del panel. Véase [Running a Case](/guide/running-a-case) (en inglés).

## Un recorrido por la ventana

![La ventana de vista previa: la barra lateral (esquema de capas, historial de edición, variables) a la izquierda; el menú, la barra de herramientas y la ventana 3D a la derecha, todo dentro de una pestaña del editor de VS Code](https://raw.githubusercontent.com/loumalouomega/VSCode-MDPA-Preview/master/images/preview-overview.png)

La ventana tiene tres regiones:

### La barra lateral (izquierda)

Un panel desplazable de secciones colapsables. El nivel superior contiene solo lo que **edita** el modelo; todo lo de solo lectura está plegado en un grupo **Advanced** al final. De arriba abajo:

- **Layers**: el [árbol de esquema](./viewer-outline): un grupo **Mesh** (una fila por bloque de entidades) y un grupo **SubModelParts** (la jerarquía completa), cada fila una capa activable independientemente.
- **Edit**: el historial de operaciones deshacible, los formularios de transformación y el guardado/carga de recetas (véase [Mesh Editing & History](/guide/mesh-editing) (en inglés)).
- **Variables**: el registro con nombre de todos los campos de la malla, y donde se define uno nuevo (véase [Variables](/guide/mesh-editing#variables) (en inglés)).
- **Mesh Modification**: las operaciones adicionales, en seis subcategorías: Element order & topology, Remeshing (MMG), Smoothing & renumbering, Selection & combination, Fields y Sphere elements (véanse [Mesh Editing & History](/guide/mesh-editing) y [MMG Remesh & Level-set](/guide/mmg-remeshing) (en inglés)).
- **Problemtype**: construir y ejecutar un caso Kratos contra la malla en vista previa (véase [Simulation](/guide/simulation) (en inglés)); oculto a menos que se cargue un tipo de problema.
- **Advanced**: colapsado por defecto, contiene las secciones de solo lectura y diagnóstico: las herramientas de análisis y luego **Information**, el panel de estadísticas con conteos de nodos / elementos / condiciones / geometrías, el conteo de `SubModelParts`, la dimensionalidad **2D / 3D** detectada, la **caja envolvente** de la malla, y cualquier nombre de tipo de elemento que no se pudo mapear a una celda dibujable.

Arrastre el divisor entre la barra lateral y la vista 3D para **redimensionar** la barra lateral (limitado entre 160 y 640 px); la ventana gráfica se reajusta automáticamente.

### La barra de herramientas (arriba)

La barra de herramientas ocupa la parte superior de la ventana gráfica (visible en la captura anterior). Mientras se muestra la [cinta](./ribbon), desaparece. Contiene los botones habituales más dos menús:

| Botón | Qué hace |
|---|---|
| **Reset** | Encuadra toda la geometría visible (restablece la cámara). |
| **Pan** | Alterna el desplazamiento de la cámara arrastrando con clic. |
| **Quality** | Abre el panel de [calidad de malla](./mesh-quality). |
| **Field** | Abre el panel de [visualización de campos](/guide/field-visualization) (en inglés). |
| **Find** | [Buscar una entidad por ID](/guide/navigation#find-entity-by-id) (en inglés). |
| **Inspect** | Convierte los clics en la malla en una sonda (véase [Inspect](/guide/navigation#inspect) (en inglés)). |
| **View ▾** | Alternadores de visualización, diseño de vista dividida y captura (tabla abajo). |
| **Advanced ▾** | Paneles de análisis y utilidades de malla (tabla abajo). |

Ambos menús tienen grupos que se pliegan. Pulse el nombre de un grupo para abrirlo o cerrarlo; el visor recuerda cuáles dejó abiertos.

El menú **View ▾**, en los grupos **Visualización**, **Disposición**, **Simetría**, **Plantillas de vista** y **Captura**:

| Elemento | Qué hace |
|---|---|
| **Node IDs** | Superpone etiquetas de ID de nodo (alternador); los comandos de línea `elementIds`, `conditionIds` y `labels` cubren IDs de elemento/condición y otras fuentes de etiqueta. Con el renderizador vtk.js cada panel se etiqueta, los nodos ocultos se omiten y las etiquetas concurridas se adelgazan al alejar el zoom (como máximo 6 000 por panel), con la construcción de centroides y la proyección de un millón de elementos dentro de un presupuesto de fotograma; el renderizador VTK-wasm conserva el límite de 1 000 nodos y un solo panel. |
| **Grid** | Alterna una [retícula](/guide/navigation#background-grid) de caja envolvente etiquetada (alternador, en inglés). |
| **Edges** | Alterna las líneas de arista de la malla (alternador; activado por defecto). |
| **Level of detail** | Dibuja una superficie diezmada en lugar de las capas completas para mantener navegable una malla enorme; la malla no se toca y la selección está desactivada mientras se muestra (alternador; véase [Simplify surface](/guide/mesh-editing#simplify-surface) (en inglés)). |
| **Curved quadratic cells** | Dibuja aristas, caras y la frontera de celdas volumétricas cuadráticas con sus nodos medios laterales en lugar de líneas rectas (alternador; detalle 2/4/8 segmentos en Advanced ▸ Lighting…, recordado en el sidecar de vista). Solo visualización: las celdas almacenadas y cada exportación quedan intactas. |
| **Layout** | Ventanas **Single** / **Side by side** / **Stacked** / **Quad** (véase [Split View](/guide/split-view) (en inglés)). |
| **Screenshot…** | Guarda la ventana gráfica actual como PNG (véase [Screenshot export](/guide/navigation#screenshot-export) (en inglés)). |
| **Record…** | Captura, revisa y exporta GIF, video WebM o secuencias PNG (véase [Video recording](/guide/video-recording) (en inglés)). |

Las entradas más usadas del menú **Advanced ▾**, en los grupos **Comprobar**, **Datos**, **Análisis**, **Derivar**, **Exportar**, **Elementos**, **Comparar**, **Flujos de trabajo** y **Cámara**:

| Elemento | Qué hace |
|---|---|
| **Mesh Size** | Abre el panel de [tamaño de malla](/guide/mesh-size) (en inglés). |
| **Spheres…** | Renderizado de partículas para mallas esféricas/DEM (véase [Sphere elements](/guide/sphere-elements) (en inglés)). |
| **Beams…** | Renderizado de miembros 1D (véase [Beam elements](/guide/beam-elements) (en inglés)). |
| **Face normals** | Campo de flechas más comprobación de elementos invertidos (véase [Face normals](/guide/face-normals) (en inglés)). |
| **Field integrals…** | Totales integrados sobre la malla y por parte (véase [Field integrals](/guide/field-integrals) (en inglés)). |
| **Data table…** | Cada entidad como una fila, exportable a CSV/XLSX (véase [Data table](/guide/data-table) (en inglés)). |
| **Export skin…** | Escribe la piel frontera a un archivo nuevo (véase [Export skin](/guide/mesh-editing#export-skin) (en inglés)). |
| **Simplify surface…** | Escribe una copia diezmada de una superficie triangular (véase [Simplify surface](/guide/mesh-editing#simplify-surface) (en inglés)). |
| **Sample to grid…** | Escribe una ocupación voxel o un volumen de distancia con signo de la superficie en una retícula regular; una retícula completa puede ser un `.vti` (véase [Sample to grid](/guide/mesh-editing#sample-to-grid) (en inglés)) |
| **Export partitions…** | Escribe N archivos por parte con capas fantasma opcionales y un manifiesto (véase [Export partitions](/guide/mesh-editing#export-partitions) (en inglés)). |
| **Split mesh…** | Escribe un archivo por cuerpo conexo, tipo de elemento o valor de campo (véase [Split mesh](/guide/mesh-editing#split-mesh) (en inglés)). |
| **Lighting…** | Deslizadores especular/ambiente/difuso y descarte de caras traseras (véase [Extras](/guide/navigation#extras) (en inglés)). |
| **Camera Bookmarks…** | Vistas con nombre con importación/exportación JSON (véase [Extras](/guide/navigation#extras) (en inglés)). |

El dock de navegación (abajo al centro de la ventana gráfica) contiene tres grupos más, documentados en [Extras](/guide/navigation#extras) (en inglés): **Clip** (plano de recorte interactivo), **Display** (Shaded / Wire, más Edges en su popover ⋯) y **Persp/Ortho**, con el tema de escena y la opacidad del modelo en el popover.

### El menú File

![El desplegable File: Open, Import Mesh, Reload from disk, Save, Save As, y la lista de formatos Export as plegada en categorías colapsables](https://raw.githubusercontent.com/loumalouomega/VSCode-MDPA-Preview/master/images/file-menu.png)

El desplegable **File** (arriba a la izquierda de la ventana gráfica) refleja los comandos de paleta `kratos.mesh.*`:

- **Open…**: abre otro archivo de malla en la vista previa correspondiente.
- **Import Mesh…**: agrega otra malla a la ya abierta, fusionándola como SubModelParts extra (véase [Merge mesh](/guide/mesh-editing#merge-mesh) (en inglés)); a diferencia de Open, esto conserva la vista previa actual.
- **Reload from disk**: relee el archivo fuente y reaplica sobre él el historial de operaciones.
- **Save**: reserializa la malla (posiblemente editada) de vuelta a su **formato fuente** y sobrescribe el archivo (con una advertencia única de sobrescritura).
- **Save As…**: escribe a un archivo nuevo en el formato fuente.
- **Export as ▸**: escribe la malla en un formato distinto. Los ~30 destinos se pliegan en **categorías colapsables** para que la lista siga siendo escaneable: **Structural CAE**, **Code_Aster** (`.mail`) / **FEBio**, **Kratos** (`.mdpa`), **VTK** (`.vtk`, `.vtu`, `.vtp`, `.vts`, `.vtr`, `.vti`, `.vtm`, `.xdmf`, `.xmf`, `.pvd`, `.pvtu`), **Surface** (`.stl`, `.obj`, `.ply`, `.off`, `.wkt`), **Solvers** (`.msh`, `.mesh`, `.inp`, `.bdf`, `.unv`, `.vol`, `.su2`, `.dat`, y más vía meshio++), **HDF5 / netCDF** (`.cgns`, `.h5m`, `.h5`, `.xda`…), **Fields** (`.dex`, y más) y **Figures** (`.svg`, TikZ). Haga clic en una categoría para expandirla en el sitio.
- **Problem (zip) ▸ Save problem…**: empaqueta toda la configuración en un zip portable: el archivo de malla original, las operaciones de edición aplicadas como receta, el estado de caso del tipo de problema (`<name>.kratoscase.json`) y los archivos de caso generados (`ProjectParameters.json`, el JSON de materiales, `MainKratos.py`, `<name>_case.mdpa`): los que existan.
- **Problem (zip) ▸ Load problem…**: extrae tal archivo a una carpeta de su elección; la malla se abre en la vista previa, las ediciones incluidas se repiten automáticamente y la configuración del caso se restaura.

Todo lo que hace en las secciones **Edit** / **Mesh Modification** es lo que Save y Export escriben: la malla editada, no el texto del archivo original.

### La ventana 3D (derecha)

La escena renderizada, con el [cubo de orientación y los controles de navegación](/guide/navigation) (en inglés) siempre activos en las esquinas. Para archivos de series temporales, una [barra de línea temporal](./timeline) aparece en la parte inferior.

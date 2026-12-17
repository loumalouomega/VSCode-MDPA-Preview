# Vista previa VTK / de malla

> Esta página es una traducción al español de la [versión en inglés](/guide/vtk-preview).

El mismo visor abre cada formato común de la familia VTK y de mallas de superficie. Todo el conjunto de funciones —[esquema y capas](./viewer-outline), [calidad de malla](./mesh-quality), [visualización de campos](./field-visualization), [edición e historial](/guide/mesh-editing) (en inglés), [remallado MMG](/guide/mmg-remeshing) (en inglés), [navegación](/guide/navigation) (en inglés)— funciona también aquí; los arreglos de datos puntuales/de celda de cualquier formato aparecen en el panel **Field**.

## Formatos compatibles

| Formato | Extensiones | Notas |
|---|---|---|
| VTK heredado | `.vtk` | retículas no estructuradas ASCII **y** binarias (big-endian) |
| VTK XML | `.vtu`, `.vtp`, `.vti`, `.vts`, `.vtr` | ascii, base64 en línea, raw/base64 anexados, comprimido zlib |
| VTK multibloque | `.vtm` | los bloques referenciados se fusionan en una escena; cada bloque se vuelve una capa; escribe de vuelta como un índice más un `.vtu` por parte superior |
| Colecciones ParaView | `.pvd` (serie temporal), `.pvtu`/`.pvtp` (particionado) | un `.pvd` se lee nativamente desde su índice, fusionando el `.vtu`/`.vtp` de cada paso y con sus valores temporales impulsando la línea temporal; un `.pvtu`/`.pvtp` lee cada pieza que nombra como un solo conjunto de datos, descartando celdas fantasma en las costuras (solo lectura, vía meshio++) |
| Mallas de superficie | `.stl` (ascii + binario), `.obj`, `.ply` (ascii + binario) | los vértices STL se sueldan; los grupos `g` / `o` de OBJ se vuelven capas nombradas; las propiedades de vértice PLY se vuelven campos |
| Extendidos (meshio++) | `.msh` (Gmsh), `.inp` (Abaqus), `.bdf` / `.nas` / `.fem` (Nastran), `.unv`, `.mesh` / `.meshb` (Medit, con un hermano `.sol` / `.solb` leído como campos nodales), `.vol` (Netgen), `.su2`, `.xdmf` / `.xmf`, `.off`, `.dat` / `.tec` (Tecplot), `.avs`, `.f3grid`, `.pf3`, `.mfm`, `.mphtxt` (COMSOL), `.post` / `.dato` (PERMAS), `.ugrid`, `.wkt`, `.xml` (DOLFIN), `.node` / `.ele` (TetGen) | Leídos a través de [`@meshioplusplus/wasm`](https://www.npmjs.com/package/@meshioplusplus/wasm) 9.22.0. Las extensiones ambiguas se resuelven por contenido: `.msh` prueba Gmsh y luego ANSYS / FreeFem, `.inp` prueba Abaqus y luego ANSYS. Exportar a cualquiera pregunta qué escritor usar (Gmsh / ANSYS / FreeFem, Abaqus / ANSYS). TetGen lee su par `.node` / `.ele` junto. Gmsh MSH 4.1 necesita >= 9.7.0 —las builds anteriores no podían leer un archivo 4.1 real en absoluto—. **OpenFOAM** (`.foam`) es solo exportación: escribe un directorio `constant/polyMesh/` junto a un marcador de 0 bytes |
| Contenedores HDF5 / netCDF (meshio++) | `.cgns`, `.h5m` (MOAB), `.hmf`, `.med` (Salome), `.e` / `.exo` / `.ex2` (Exodus II) | Necesitan una build meshio++ >= 8.0.0 (Exodus >= 9.3.0 para mallas de partículas). Los grupos nombrados de MED también se vuelven SubModelParts (>= 9.6.0), y un archivo Salome/Code_Aster real que el lector estricto rechaza se reintenta con lenidad (>= 9.9.0) en lugar de fallar al abrir. `.med` puede escribirse desde >= 9.9.0, campos y SubModelParts (como familias) incluidos. CGNS porta datos puntuales y de celda desde >= 9.9.0 (antes descartaba cada campo), y es un escritor CGNS/SIDS genuino desde >= 9.8.0 (antes escribía silenciosamente solo el primer bloque `tetra`, así que cualquier otra malla producía un archivo ilegible). Exodus puede escribirse pero con pérdida: los nombres de bloque y conjuntos de nodos sobreviven como SubModelParts (conjuntos de nodos desde meshio++ 16.31.0), mientras que los SubModelParts de elementos que no coinciden con un bloque entero, y los pasos temporales, no. Exodus porta su propia [serie temporal en el archivo](./timeline), y sus elementos `SPHERE` se renderizan como [esferas](./sphere-elements). Un `.xdmf` que usa almacenamiento HDF se abre junto con su `.h5` compañero. **Celdas poliédricas** — CGNS `NGON_n`/`NFACE_n`, MED `POE`, VTU `VTK_POLYHEDRON`— solían hacer que un archivo se abriera vacío; ahora se dividen en tetraedros para su visualización, rellenando exactamente la celda original incluso cuando sus caras son no planas. Exportar a `.vtu`, MED, CGNS, Exodus, EnSight u OpenFOAM pliega el poliedro original de vuelta en una celda real con sus caras intactas, hasta que una edición cambia la malla |
| CAD y escenas (meshio++ 17.2.0, `.csg` en 21.1.0) | `.step` / `.stp`, `.igs` / `.iges`, `.csg`, `.glb` / `.gltf`, `.cad.json` | STEP, IGES y CSG de OpenSCAD se abren como la triangulación del sólido a través de los lectores OpenCASCADE del artefacto COMPLETO —una de las pocas cosas que la build ligera no puede servir (glTF/GLB son escenas estáticas en la build ligera; la grafía JSON prepara el archivo `buffers[].uri` junto a él). Un script `.scad` no se ofrece: necesita un proceso `openscad` externo que la build WASM no puede ejecutar. Estático por diseño: una carpeta de piezas CAD no es una serie temporal. Exportar `.step` AJUSTA una piel triangular cerrada a un B-rep real (`fitCad`), con el B-rep también escrito junto al archivo como `<stem>.cad.json` — véase [CAD, glTF e IGA](/guide/cad-import-export) (en inglés) |

Abra cualquiera de ellos desde el menú contextual del explorador (**Open VTK Preview**), el botón de título del editor, o el comando **Kratos VTK: Open VTK Preview**.

## Multibloque (`.vtm`)

![Una escena multibloque .vtm: cada bloque referenciado cargado como su propia capa coloreada](https://raw.githubusercontent.com/loumalouomega/VSCode-MDPA-Preview/master/images/multiblock.png)

Un índice `.vtm` referencia conjuntos de datos hijos por ruta con barras; la extensión los fusiona en una escena (ids de nodo/entidad desplazados por bloque), prefija el nombre de cada bloque, y emite un SubModelPart por conjunto de datos —así que cada bloque es una capa independientemente alternable—. Las rutas que intentan escapar del directorio `.vtm` se rechazan.

Exportar a `.vtm` (File ▸ Export, o `mesh_convert` headless) escribe el índice más un `.vtu` por SubModelPart superior, con la geometría que ninguna parte reclama como un conjunto de datos `Base` extra. Cada `.vtu` es independiente, así que los nodos compartidos entre conjuntos vuelven duplicados; las subpartes anidadas colapsan en el conjunto de su padre, ya que un `.vtu` no porta agrupación.

## Mallas de superficie

![Una malla de superficie OBJ cuyos grupos g (Roof, Floor) se cargan como capas nombradas separadas](https://raw.githubusercontent.com/loumalouomega/VSCode-MDPA-Preview/master/images/surface-mesh.png)

- **STL**: ascii y binario, con una comprobación cruzada de tamaño en bytes (los encabezados binarios pueden empezar con `solid`); los vértices se sueldan sobre una clave de coordenadas a 6 decimales.
- **OBJ**: `v` / `f` (formas con barras, índices negativos, abanicos) / `l` / `p`, con los grupos `g` / `o` volviéndose bloques nombrados.
- **PLY**: ascii y binario (LE / BE); las propiedades numéricas extra de vértice se vuelven campos nodales (grafíquelos vía **Field**), y los elementos `edge` se vuelven celdas línea.

Los formatos de superficie también admiten [líneas temporales por nombre de archivo](./timeline): abra un `<prefix>_<rank>_<step>.stl`, `.obj` o `.ply` para descubrir pasos hermanos.

## Series temporales Kratos

Kratos escribe un archivo VTK por model-part por paso temporal (p. ej. `Main_0_2.vtk`, `Main_FixedEdgeNodes_0_4.vtk`). Abra cualquier archivo de tal serie y la extensión detecta el patrón y carga la serie completa con un deslizador — véase [Reproducción de series temporales](./timeline).

## Árbol de SubModelParts

La barra lateral muestra el mismo [árbol de capas](./viewer-outline) que la vista previa MDPA. El archivo raíz del model-part suministra la malla completa; cada archivo de submodelpart (p. ej. `FixedEdgeNodes`, `MovingNodes`) aparece como una capa superpuesta oculta por defecto que puede alternar independientemente. Los submodelparts de solo nodos se renderizan como vértices puntuales.

La sección **Problemtype** está disponible también aquí, así que un caso puede construirse directamente desde cualquier formato previsualizado — véase [Running Kratos Simulations](/guide/simulation) (en inglés). Generar convierte primero la malla a una malla de caso `<name>_case.mdpa`, ya que el solver lee `.mdpa`.

## Limitaciones conocidas

- Los archivos de rango MPI > 0 no se fusionan en esta versión (se cargan los archivos de rango 0).
- La fusión de submodelparts usa coincidencia de coordenadas (`toFixed(6)`); si los archivos raíz y de subparte se escribieron con distinta precisión de flotante la fusión puede perder nodos (un diagnóstico se emite en las estadísticas de la barra lateral).

## Los grupos nombrados se vuelven SubModelParts

Los formatos que portan grupos nombrados los entregan directamente en el árbol del esquema como SubModelParts —grupos físicos gmsh, Abaqus `*NSET` / `*ELSET` / `*SURFACE`, y cualquier otro grupo que meshio++ reconozca—. Se comportan exactamente como un SubModelPart `.mdpa`: alternar, encuadrar, renombrar, eliminar, o exportar uno por sí solo.

Un grupo de *facetas de celda* (un Abaqus `*SURFACE`, un conjunto lateral de Exodus) se materializa en facetas de frontera reales emitidas como **Conditions**, así que la superficie es una capa que puede verse en lugar de una lista de índices —y exportar a `.mdpa` produce Conditions Kratos genuinas—.

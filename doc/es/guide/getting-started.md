# Primeros pasos

> Esta página es una traducción al español de la [versión en inglés](/guide/getting-started); las páginas enlazadas desde «Next steps» aún no tienen traducción y abren la versión en inglés.

**Kratos MDPA Preview** es una extensión de VS Code que renderiza archivos model-part `.mdpa` de Kratos Multiphysics —y salida VTK/malla (`.vtk`, `.vtu`, `.vtp`, `.vti`, `.vts`, `.vtr`, `.vtm`, `.stl`, `.obj`, `.ply`), más ~26 formatos adicionales vía meshio++ (`.msh`, `.inp`, `.unv`, `.bdf`, `.mesh`, `.vol`, `.su2`, `.xdmf`, …)— como una malla 3D interactiva con un esquema navegable de ModelPart / SubModelPart, métricas de calidad de malla, gráficos de campos y edición de malla in situ.

Es totalmente autónoma: un analizador en TypeScript puro alimenta un visor [VTK.js](https://kitware.github.io/vtk-js/) que se ejecuta en una webview. **No se requiere Python ni Kratos compilado.**

![La vista previa MDPA: malla 3D, esquema ModelPart/SubModelPart, estadísticas y barra de herramientas](https://raw.githubusercontent.com/loumalouomega/VSCode-MDPA-Preview/master/images/preview-overview.png)

## Requisitos

- VS Code `1.84.0` o posterior (o cualquier editor compatible: VSCodium, code-server, Cursor, …).

## Instalación

Instale **Kratos MDPA Preview** desde el Marketplace de VS Code:

- En VS Code, abra la vista de **Extensiones** (`Ctrl+Shift+X` / `Cmd+Shift+X`), busque **Kratos MDPA Preview** y haga clic en **Install**.
- O instálela directamente desde la [página del Marketplace](https://marketplace.visualstudio.com/items?itemName=kratos-multiphysics.vscode-mdpa).

## Formatos compatibles

| Familia | Extensiones | Notas |
|---|---|---|
| Model part de Kratos | `.mdpa` | nodos, elementos, condiciones, geometrías, SubModelParts, `NodalData` / `ElementalData` / `ConditionalData` |
| VTK heredado | `.vtk` | rejillas no estructuradas ASCII **y** binarias (big-endian) |
| VTK XML | `.vtu`, `.vtp`, `.vti`, `.vts`, `.vtr` | ascii, base64 en línea, raw/appended base64, comprimido con zlib |
| Multibloque VTK | `.vtm` | los bloques referenciados se fusionan en una escena; cada bloque se vuelve una capa; se escribe de vuelta como índice más un `.vtu` por parte superior |
| Colecciones ParaView | `.pvd` (series temporales), `.pvtu`/`.pvtp` (particionadas) | un `.pvd` se lee nativamente desde su índice, cada paso `.vtu`/`.vtp` fusionado y sus valores de tiempo impulsando la línea temporal; un `.pvtu`/`.pvtp` lee cada pieza que nombra como un solo conjunto de datos, descartando celdas fantasma en las costuras (solo lectura, vía meshio++) |
| Mallas de superficie | `.stl`, `.obj`, `.ply` | STL ascii + binario, grupos OBJ, PLY ascii + binario con campos por vértice |
| Extendido (meshio++) | `.msh`, `.inp`, `.bdf` / `.nas` / `.fem`, `.unv`, `.mesh`, `.meshb`, `.vol`, `.su2`, `.xdmf` / `.xmf`, `.off`, `.dat` / `.tec`, `.avs`, `.f3grid`, `.pf3`, `.mfm`, `.mphtxt`, `.post` / `.dato`, `.ugrid`, `.wkt`, `.xml`, `.node` / `.ele`, `.foam` | 42 formatos de escritura vía [`@meshioplusplus/wasm`](https://www.npmjs.com/package/@meshioplusplus/wasm) 17.3.0: la compilación lean MIT, con una compilación FULL (OpenCASCADE, zstd, lz4, bzip2) incluida al lado para las lecturas CAD y la exportación STEP ajustada; `.foam` (caso OpenFOAM, incluidos multirregión y descompuesto) es solo exportación y escribe un directorio |
| CAD y escenas (meshio++) | `.step` / `.stp`, `.igs` / `.iges`, `.csg`, `.glb` / `.gltf`, `.cad.json` | STEP/IGES/CSG de OpenSCAD se abren como la triangulación del sólido (artefacto completo; un script `.scad` necesita un proceso `openscad` externo y no se ofrece); glTF/GLB son escenas estáticas; exportar `.step` ajusta una piel cerrada a un B-rep más un compañero `.cad.json`: véase [CAD, glTF e IGA](/guide/cad-import-export) |
| Contenedores HDF5 (meshio++) | `.cgns`, `.h5m`, `.hmf`, `.med` | los cuatro leen y escriben |

La salida de series temporales de Kratos (un archivo por model-part por paso) se detecta y agrupa automáticamente: véase [Reproducción de series temporales](/guide/timeline).

## Abrir una vista previa

El editor de texto sin formato sigue siendo el **predeterminado** para archivos `.mdpa` y de malla, así que abrir un archivo muestra su texto. Abra la vista previa 3D de cualquiera de estas formas:

- **Botón en la barra del editor**: con un archivo `.mdpa` (o de malla compatible) abierto, haga clic en el botón de vista previa de la barra del editor.
- **Menú contextual del Explorador**: haga clic derecho en un archivo y elija **Open MDPA Preview** / **Open VTK Preview**.
- **Paleta de comandos**: ejecute **Kratos MDPA: Open MDPA Preview** o **Kratos VTK: Open VTK Preview** (`Ctrl+Shift+P` / `Cmd+Shift+P`).

Véase [Abrir una vista previa](/guide/opening-a-preview) para un recorrido completo de la ventana.

## Siguientes pasos

- [Opening a Preview](/guide/opening-a-preview) (en inglés): la ventana, la barra de herramientas, la barra lateral y las estadísticas de un vistazo.
- [The 3D Viewer & Outline](/guide/viewer-outline) (en inglés): cómo se dibuja la malla y cómo funcionan las capas.
- [Mesh Quality](/guide/mesh-quality) (en inglés), [Field Visualization](/guide/field-visualization) (en inglés), [Mesh Editing & History](/guide/mesh-editing) (en inglés), [MMG Remesh & Level-set](/guide/mmg-remeshing) (en inglés), [Navigation & Orientation](/guide/navigation) (en inglés): el conjunto de funciones.

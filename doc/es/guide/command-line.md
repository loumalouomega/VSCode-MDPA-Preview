# Línea de comandos

> Esta página es una traducción al español de la [versión en inglés](/guide/command-line).

La **línea de comandos** es la entrada de una fila en la parte inferior de cada vista previa, justo sobre la barra de estado —la misma fila que tiene CAD-Preview—. Todo lo que la barra de herramientas, los menús y los formularios de la barra lateral pueden hacer puede escribirse ahí: cada operación de malla, cada alternador de vista y panel, las exportaciones y las acciones de caso.

```text
> translate dx=1 dy=0         (Tab completes, Enter runs, ? for help)
```

Pulse **`/`** en cualquier parte de la ventana gráfica (o ejecute **Kratos MDPA: Focus Command Line**, o **View ▾ ▸ Command line**) para enfocarla. La línea a la derecha de la entrada muestra el uso del comando que está escribiendo, y después el resultado de ejecutarlo.

## Sintaxis

Tres grafías, mezclables por comando:

| Forma | Ejemplo |
|---|---|
| `verb key=value …` | `smooth method=taubin iterations=10 fixBoundary=false` |
| `verb {json}` — el estilo CAD-Preview | `translate {"dx": 1, "dz": 3}` |
| `verb value …` — posicional, para el parámetro obvio | `view top` · `rotate z 90` · `mergeNodes 1e-6` · `find Element 12` |

- Una bandera desnuda significa `true` (`mergeMesh paths=a.mdpa weld`); los booleanos también aceptan `true/false/on/off/yes/no`.
- Las listas están separadas por comas o en JSON (`inputs=A,B`, `lo=[0,0,0]`); las listas de ids aceptan rangos (`ids=1,2,5-10`).
- Entrecomille texto con espacios: `fieldCalc expr="x*2 + y" location=Nodal output=F`.
- Los nombres no distinguen mayúsculas y los prefijos únicos funcionan (`transl dx=1`); un prefijo ambiguo lista los candidatos.
- Un error tipográfico se atrapa antes de enviar nada: `translate dxx=1` responde *unknown parameter "dxx" — did you mean dx?*. (El host descartaría silenciosamente una clave desconocida, así que la línea de comandos lo comprueba por usted.)
- **Varios pasos** corren uno tras otro con `;`: `fieldCalc expr="x" location=Nodal output=d ; remesh mode=expr sizeExpr="0.1*d"`. Cada paso espera la respuesta del host, así que un paso posterior ve el modelo que el anterior produjo (el mismo comportamiento que la herramienta MCP `mesh_transform`), y la secuencia se detiene en el primer fallo. Cada operación es su propia entrada de deshacer.

## Teclas

| Tecla | Acción |
|---|---|
| `/` | enfocar la línea de comandos (desde la ventana gráfica) |
| `Enter` | ejecutar |
| `Tab` / `Shift+Tab` | completa el comando, luego nombres de parámetros, valores enum, nombres de campos, rutas de SubModelPart y nombres de bloque desde la malla abierta; pulse de nuevo para ciclar |
| `↑` / `↓` | historial de comandos (conservado entre sesiones donde el almacenamiento de la webview está disponible) |
| `Esc` | cancela una operación en curso (una segunda pulsación deja de esperar); en caso contrario descarta la tarjeta de ayuda, limpia la entrada, luego abandona la línea |

Mientras escribe aquí, los atajos de vista de una tecla (`1`–`6`, `i`) no se disparan. La línea está deshabilitada mientras una grabación está en curso.

## Ayuda

`help` muestra la sintaxis, `help <command>` el uso y un ejemplo, `list` los comandos por categoría (`list operation` para una categoría). `?` es un alias corto: `?rotate`.

## Qué hace con un comando

- **Las operaciones de malla** se envían al host exactamente como las envían los formularios de la barra lateral (`applyOp`), validadas por el mismo código, registradas en el mismo historial de operaciones (deshacer, rehacer, reversión parcial, recetas) y marcadas como ediciones no guardadas. Una operación rechazada se informa con el motivo en la línea de resultado.
- **Los comandos de vista, panel y alternadores** llaman las mismas funciones que la barra de herramientas y los menús. `wireframe`, `edges`, `grid`, `nodeIds`, `lod`, `flatParts`, `ortho`, `pan` y cada panel aceptan un `on`/`off` opcional (`wireframe on`); sin él alternan.
- **Los comandos de archivo y exportación** (`open`, `save`, `export vtu`, `saveProblem`, …) abren los mismos diálogos del host que los menús —no aceptan argumento de ruta—.

## Referencia de comandos

Para las tablas completas generadas de parámetros y ejemplos, véanse [Referencia de comandos](/es/reference/commands) y [Referencia de operaciones](/es/reference/operations).

### Operaciones de malla

| Comando | Qué hace |
|---|---|
| `linearToQuadratic` | Insertar nodos medios laterales (elementos lineales a cuadráticos) |
| `linearize` | Descartar nodos medios laterales (elementos cuadráticos a lineales) |
| `simplexify` | Dividir celdas hex/cuña/pirámide/cuad en tetraedros/triángulos |
| `refine [levels=<int>] [select=<json>]` | Subdividir celdas (uniformemente, o selectivamente con una clausura conforme) |
| `removeOrphanNodes` | Eliminar nodos referenciados por ninguna celda, parte ni restricción |
| `mergeNodes tolerance=<number>` | Soldar nodos más cercanos que una tolerancia |
| `collapseSlivers [fraction=<number>]` | Colapsar tetraedros/triángulos por debajo de fracción × el tamaño mediano por su arista más corta |
| `crop kind=<bbox\|plane> [lo=<vec3>] [hi=<vec3>] [point=<vec3>] [normal=<vec3>] [mode=<all\|any>]` | Conservar las celdas dentro de una caja o a un lado de un plano |
| `renumber [target=<all\|nodes\|entities>] [start=<int>]` | Compactar ids en corridas sin huecos |
| `reorder method=<rcm\|morton\|hilbert>` | Reordenar el almacenamiento de nodos (rcm, morton, hilbert) |
| `partition nparts=<int> [method=<sfc\|kahip\|auto>] [createParts=<bool>]` | Adjuntar un campo PARTITION_INDEX (descomposición de dominio) |
| `scale [sx=<number>] [sy=<number>] [sz=<number>]` | Escalar la malla sobre el origen |
| `translate [dx=<number>] [dy=<number>] [dz=<number>]` | Trasladar la malla |
| `rotate axis=<x\|y\|z> [angle=<number>] [cx=<number>] [cy=<number>] [cz=<number>]` | Rotar sobre un eje paralelo a x, y o z |
| `deleteSubModelPart path=<part>` | Eliminar un SubModelPart y sus entidades |
| `renameSubModelPart path=<part> newName=<text>` | Renombrar un SubModelPart |
| `createSubModelPart parentPath=<text> name=<text>` | Crear un SubModelPart vacío (parentPath "" = nivel superior) |
| `moveSubModelPart path=<part> newParentPath=<text>` | Mover un SubModelPart bajo otro padre |
| `mergeSubModelParts sourcePath=<part> targetPath=<part>` | Fusionar un SubModelPart en otro |
| `regionAlgebra operation=<union\|intersection\|difference> inputs=<list> output=<text>` | Unión/intersección/diferencia de SubModelParts en uno nuevo |
| `addSubModelPartEntities path=<part> kind=<nodes\|elements\|conditions\|geometries\|constraints> ids=<ids>` | Agregar entidades (por id) a un SubModelPart |
| `removeSubModelPartEntities path=<part> kind=<nodes\|elements\|conditions\|geometries\|constraints> ids=<ids>` | Eliminar entidades (por id) de un SubModelPart |
| `createSubModelPartFromSelection parentPath=<text> name=<text> [elements=<ids>] [conditions=<ids>] [geometries=<ids>] [seed=<json>]` | Agrupar entidades (ids explícitos o una semilla de selección) en un SubModelPart |
| `deleteEntities [elements=<ids>] [conditions=<ids>] [geometries=<ids>]` | Eliminar elementos/conditions/geometrías por id |
| `setProperty propertyId=<int> name=<text> value=<json>` | Fijar un valor de Properties |
| `createProperty [id=<int>] [name=<text>] [value=<json>]` | Crear un conjunto de Properties (opcionalmente con un valor) |
| `cloneProperty propertyId=<int> [newId=<int>]` | Copiar un conjunto de Properties a un id nuevo |
| `deleteProperty propertyId=<int>` | Eliminar un conjunto de Properties sin referencias |
| `assignProperty propertyId=<int> [part=<part>] [kind=<Elements\|Conditions\|Geometries>] [ids=<ids>]` | Apuntar celdas a un id de Properties (por SubModelPart o ids explícitos) |
| `fieldCalc expr=<text> location=<Nodal\|Elemental\|Conditional> output=<text>` | Calcular un campo nuevo desde una fórmula |
| `averageField variable=<field> direction=<nodalToElemental\|elementalToNodal> [target=<Elements\|Conditions>] [output=<text>]` | Mover un campo entre nodos y celdas promediando |
| `renameField kind=<Nodal\|Elemental\|Conditional> variable=<field> newName=<text> [onConflict=<error\|overwrite>]` | Renombrar un campo |
| `keepFields variables=<list> [kind=<Nodal\|Elemental\|Conditional>]` | Conservar solo los campos listados |
| `dropFields variables=<list> [kind=<Nodal\|Elemental\|Conditional>]` | Descartar los campos listados |
| `conditionField kind=<Nodal\|Elemental\|Conditional> variable=<field> mode=<clamp\|normalize\|standardize> [lo=<number>] [hi=<number>] [nanReplacement=<number>] [scope=<component\|magnitude>] [nanPolicy=<ignore\|replace\|fail>] [output=<text>]` | Acotar / normalizar / estandarizar un campo |
| `convertFieldUnits variable=<field> [density=<number>] [densityField=<json>] [kind=<Nodal\|Elemental\|Conditional>] [output=<text>] [reference=<gauge\|absolute>]` | Convertir presión cinemática a Pa (densidad explícita) |
| `reduceField variable=<field> [kind=<Nodal\|Elemental\|Conditional>] reduction=<min\|max\|minAbs\|maxAbs\|mean\|std\|median\|sum\|count\|q1\|q3\|iqr> [output=<text>]` | Registrar un escalar global (mín/máx/media/...) de un campo |
| `writeMeshSizeFields target=<nodal\|element\|both>` | Persistir NODAL_H / ELEMENT_H en la malla |
| `markComponents [output=<text>] [fragmentFraction=<number>]` | Escribir COMPONENT_INDEX (cuerpos conexos) |
| `fieldGradient variable=<field> [operator=<gradient\|divergence\|curl>] [method=<green-gauss\|least-squares>] [output=<text>]` | Gradiente / divergencia / curl de un campo nodal |
| `fieldHessian variable=<field> [method=<green-gauss\|least-squares>] [output=<text>]` | Hessiano de un campo nodal escalar |
| `estimateError variable=<field> [marking=<none\|absolute\|fraction\|dorfler>] [markingValue=<number>] [output=<text>]` | Indicador de error Zienkiewicz-Zhu de un campo nodal |
| `sdfDistance [path=<text>] [part=<part>] [skin=<bool>] [sign=<pseudonormal\|winding\|none>] [band=<number>] [output=<text>]` | Distancia con signo a una superficie (archivo, SubModelPart o la piel de la malla) |
| `transferField path=<text> [arrays=<list>] [onConflict=<error\|overwrite\|suffix>]` | Transferencia de campo preservando masa desde otro archivo de malla |
| `compareField path=<text> variable=<field> kind=<Nodal\|Elemental\|Conditional> [sourceVariable=<text>] [correspondence=<id\|spatial>] [output=<text>] [atol=<number>] [rtol=<number>]` | Campo de diferencia contra otro archivo de malla |
| `smooth [method=<laplacian\|taubin\|odt>] [iterations=<int>] [lambda=<number>] [mu=<number>] [fixBoundary=<bool>] [preserveFeatures=<bool>] [featureAngle=<number>] [guardInversion=<bool>]` | Suavizado Taubin / Laplaciano / ODT |
| `repairSurface [fixOrientation=<bool>] [orientOutward=<bool>] [fillHoles=<bool>] [splitNonManifold=<bool>] [maxHoleEdges=<int>] [weldTolerance=<number>]` | Corregir devanado, rellenar orificios, soldar una malla de superficie |
| `repairLadder [maxRounds=<int>] [maxHoleSize=<number>] [fillStyle=<fan\|flat\|curved>] [fallback=<none\|local\|full>]` | Diagnosticar y reparar una malla de superficie por rondas (meshio++ 22) |
| `repairStep step=<name> [maxHoleEdges=<int>] [tolerance=<number>]` | Ejecutar un paso de reparación (stitch, fillHoles, wrap, …) |
| `curvature [mean=<bool>] [gaussian=<bool>] [principal=<bool>] [area=<bool>] [includeBoundary=<bool>] [dualArea=<mixed-voronoi\|barycentric>] [outputPrefix=<text>]` | Campos de curvatura de superficie (media, gaussiana, principales) |
| `shrinkwrap [path=<text>] [part=<part>] [skin=<bool>] [offset=<number>] [blend=<number>] [maxDistance=<number>] [movePart=<part>] [pinPart=<part>] [normalWeight=<angle\|area>] [recordDistance=<bool>]` | Proyectar nodos sobre una superficie objetivo (archivo, SubModelPart o piel) |
| `sobolevDeform variable=<field> lengthScale=<number> [fixedPart=<part>] [fixBoundary=<bool>] [maxIterations=<int>] [tolerance=<number>]` | Deformación suave de la malla desde un campo de desplazamiento |
| `surfaceRemesh [numClusters=<int>] [metric=<isotropic\|quadric\|anisotropic>] [gradation=<number>] [maxAnisotropy=<number>] [preserveBoundary=<bool>]` | Remallar una superficie en N cúmulos |
| `volumeMesh [cellSize=<number>] [resolution=<text>] [paddingRelative=<number>] [warpFraction=<number>] [maxTets=<int>] [keepSurface=<bool>]` | Generar una malla volumétrica tetraédrica desde una superficie |
| `adaptVolume [hmin=<number>] [hmax=<number>] [hgrad=<number>] [hausd=<number>] [hausdRelative=<bool>] [sizeArray=<field>] [curvatureSizing=<bool>] [featureAngle=<number>] [cornerAngle=<number>] [maxNormalDeviation=<number>] [preserveBoundary=<bool>] [preserveFeatures=<bool>] [qualityMetric=min_dihedral\|mean_ratio\|amips] [qualityMin=<number>] [maxIterations=<int>] [targetMinDihedral=<number>] [collapse=<bool>] [split=<bool>] [swap=<bool>] [smooth=<bool>] [boundarySizing=input\|geometry]` | Adaptar tetraedros a un campo de tamaño graduado (colapsar/dividir/intercambiar/suavizar) |
| `computeNormals [weight=angle\|area] [output=<name>]` | Normales puntuales unitarias de una superficie como campo nodal |
| `optimizeVolume [maxIterations=<int>] [minImprovement=<number>] [relocate=<bool>] [flip=<bool>] [preserveBoundary=<bool>]` | Voltear/reubicar para mejorar la calidad de tetraedros |
| `remesh [mode=<factor\|hsiz\|optimize\|expr\|aniso>] [factor=<number>] [hsiz=<number>] [sizeExpr=<text>] [sizeParts=<json>] [variable=<field>] [method=<green-gauss\|least-squares>] [distanceSurfacePath=<text>] [distanceSurfacePart=<part>] [distanceSurfaceSkin=<bool>] [frozen=<json>] [localSizes=<json>] [hmin=<number>] [hmax=<number>] [hausd=<number>] [hgrad=<number>] [angleDetection=<number>] [nosurf=<bool>] [noinsert=<bool>] [noswap=<bool>] [nomove=<bool>] [module=<mmg3d\|mmgs\|mmg2d>]` | Remallado MMG (factor, hsiz, optimize, expr o aniso) |
| `levelset variable=<field> [isovalue=<number>] [isosurf=<bool>] [rmc=<number>] [keepMaterials=<bool>] [noSplit=<json>] [baseRefs=<json>] [hmin=<number>] [hmax=<number>] [hausd=<number>] [hgrad=<number>] [module=<mmg3d\|mmgs\|mmg2d>]` | División por level set MMG a lo largo de un isovalor de un campo nodal |
| `mergeMesh paths=<list> [weld=<bool>] [tolerance=<number>] [name=<text>]` | Fusionar otros archivos de malla en este |
| `setElementRadius value=<number> mode=<absolute\|multiply> [target=<part>]` | Fijar o escalar el RADIUS de elementos esfera |

### Historial

| Comando | Qué hace |
|---|---|
| `undo` | Deshacer la última operación |
| `redo` | Rehacer la última operación deshecha |
| `clear` | Limpiar todo el historial de operaciones |
| `revert index=<int>` | Revertir el historial a N operaciones aplicadas |
| `reapply` | Reaplicar las operaciones que un paso de línea temporal omitió |
| `saveOps` | Guardar las operaciones aplicadas como una receta JSON |
| `loadOps` | Cargar y reproducir una receta JSON |
| `cancel` | Cancelar la operación en curso |

### Vista y cámara

| Comando | Qué hace |
|---|---|
| `reset` | Encuadrar toda la malla |
| `view name=<right\|left\|top\|bottom\|front\|back\|iso>` | Ajustar la cámara a una vista estándar |
| `layout id=<1x1\|1x2\|2x1\|2x2>` | Dividir la ventana gráfica en 1, 2 o 4 paneles |
| `wireframe [state=<on\|off>]` | Visualización alámbrica |
| `edges [state=<on\|off>]` | Dibujar aristas de celda |
| `grid [state=<on\|off>]` | Retícula de ejes del cubo |
| `nodeIds [state=<on\|off>]` | Etiquetas de ids de nodo |
| `elementIds`, `conditionIds` `[state=<on\|off>]` | Etiquetas de ids de elemento o condición en los centroides de celda |
| `labels target=<node\|element\|condition> source=<id\|propertyId\|smp\|field>` | Elegir qué se etiqueta y qué muestra la etiqueta; `labels state=off` las borra |
| `lod [state=<on\|off>]` | Vista previa de superficie de nivel de detalle |
| `flatParts [state=<on\|off>]` | Lista plana de SubModelParts en el esquema |
| `ortho [state=<on\|off>]` | Proyección paralela (ortográfica) |
| `pan [state=<on\|off>]` | Modo de desplazamiento para el botón izquierdo del ratón |
| `clip [state=<on\|off>] [axis=<x\|y\|z\|free>] [pos=<number>] [normal=<vec3>] [flip=<bool>]` | Plano de recorte del panel enfocado |
| `opacity value=<number>` | Opacidad global del modelo (0..1) |
| `theme name=<text>` | Tema de escena por nombre |
| `find type=<Node\|Element\|Condition\|Geometry> id=<int>` | Localizar y resaltar una entidad por id |
| `screenshot` | Guardar una captura de la ventana gráfica |

### Paneles

| Comando | Qué hace |
|---|---|
| `quality [state=<on\|off>]` | Panel de calidad de malla |
| `field [state=<on\|off>]` | Panel de visualización de campos |
| `inspect [state=<on\|off>]` | Modo Inspect de clic-para-sondear |
| `selection [state=<on\|off>]` | Panel de conjuntos de selección |
| `plots [state=<on\|off>]` | Panel de gráficos científicos |
| `meshSize [state=<on\|off>]` | Panel de tamaño de malla |
| `spheres [state=<on\|off>]` | Panel de renderizado esfera/partícula |
| `beams [state=<on\|off>]` | Panel de renderizado de vigas |
| `normals [state=<on\|off>]` | Superposición de normales de cara |
| `integrals [state=<on\|off>]` | Panel de integrales de campo |
| `streamlines [state=<on\|off>]` | Panel de streamlines |
| `flowBalance [state=<on\|off>]` | Panel de balance de flujo de frontera |
| `linkPreviews [state=<on\|off>]` | Vincular dos vistas previas |
| `compareSplit [state=<on\|off>]` | Comparar una segunda malla en un panel dividido |
| `exportReport [state=<on\|off>]` | Inspector del informe de exportación |
| `dataTable [state=<on\|off>]` | Tabla de datos de nodos/entidades |
| `record [state=<on\|off>]` | Grabador de video/secuencia de fotogramas |
| `lighting [state=<on\|off>]` | Controles de iluminación |
| `propertiesEditor [state=<on\|off>]` | Editor de Properties |
| `bookmarks [state=<on\|off>]` | Marcadores de cámara |

### Archivos y exportación

| Comando | Qué hace |
|---|---|
| `open` | Abrir una malla (diálogo de archivo del host) |
| `save` | Guardar al formato fuente |
| `saveAs` | Save As (diálogo de archivo del host) |
| `reload` | Recargar desde disco y reproducir las operaciones |
| `export format=<ext> [outputFormat=<text>]` | Exportar a un formato (diálogo de guardado del host) |
| `exportPart format=<ext> path=<part>` | Exportar un SubModelPart |
| `exportSkin` | Exportar la piel de frontera |
| `exportPartitions` | Exportar un archivo por partición |
| `splitMesh` | Dividir en componentes/tipos/campos |
| `simplify` | Exportar una copia de superficie simplificada |
| `sampleGrid` | Muestrear a una retícula / voxelización / volumen SDF |
| `exportTable format=<.csv\|.xlsx> kind=<Nodes\|Elements\|Conditions\|Geometries> [membership=<bool>] [submodelpart=<part>] [nodeColumns=<bool>]` | Exportar la tabla de datos como CSV/XLSX |
| `saveProblem` | Guardar el archivo de problema (.kratosproblem.zip) |
| `loadProblem` | Cargar un archivo de problema |

### Caso (tipo de problema)

| Comando | Qué hace |
|---|---|
| `generate` | Generar ProjectParameters/materiales/MainKratos.py |
| `run` | Generar y ejecutar el cálculo Kratos |
| `stop` | Detener el cálculo en curso |
| `results` | Abrir los últimos resultados |

### Ayuda

| Comando | Qué hace |
|---|---|
| `help [command=<text>]` | Mostrar el uso de un comando (o un resumen) |
| `list [category=<text>]` | Listar comandos (opcionalmente de una categoría) |


Los parámetros de las operaciones de malla son los de [Mesh Editing](/guide/mesh-editing) (en inglés) y [MMG Remesh](./mmg-remeshing); una receta o una llamada MCP `mesh_transform` deletrea las mismas operaciones como objetos JSON, así que una línea de comandos y una línea de receta son intercambiables (`translate {"dx":1}` es `{"op":"translate","dx":1}`).

## No cubierto

- Argumentos de ruta para comandos impulsados por diálogo, y el editor Flowgraph (interactivo, sin forma de texto).
- La línea de comandos es solo-UI: es una interfaz de texto sobre capacidades que MCP ya expone (`mesh_transform` para operaciones), así que no agrega ninguna herramienta MCP.

## Rutas de archivo

`open`, `saveAs`, `export`, `exportPart`, `exportSkin`, `saveProblem` y `loadProblem` normalmente abren un diálogo. Dé una ruta para saltárselo: `open meshes/a.vtu`, `export vtu to=out/a.vtu`, `exportPart vtu Inlet to=inlet.vtu`, `saveProblem to=case.kratosproblem.zip`, `saveAs to=copy.vtu`, `exportSkin stl to=skin.stl`, `loadProblem case.kratosproblem.zip into=unpacked` (la confirmación de sobrescritura en la extracción aún pregunta). Las rutas relativas se resuelven contra la carpeta de la malla abierta; una extensión faltante se agrega y una discrepante se rechaza. Un archivo existente no se reemplaza salvo que agregue `overwrite=true`. Los resultados se informan a través de la notificación habitual.

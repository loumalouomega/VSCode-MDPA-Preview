# Referencia de herramientas MCP

> Esta página es una traducción al español de la [versión en inglés](/reference/tools). El texto en inglés es la fuente de registro.

Cada herramienta registrada por el servidor MCP independiente (`src/mcp/register.ts`). Ejecute `npm run docs:reference` tras cambiar los registros de herramientas. Las descripciones en español son condensadas; el texto en inglés es la fuente de registro.

<!-- BEGIN GENERATED: mcp-tools -->
| Herramienta | Qué hace |
| --- | --- |
| `plot_table_read` | Lee CSV/TSV independientemente de una malla, con correcciones de delimitador/encabezado, mapeo numérico explícito, unidades suministradas y revisión SHA-256; JSON paginado. |
| `plot_dataset` | Evalúa una receta de gráfico científico versión 1 (fuentes de tabla/en línea/malla/historial/sonda/región), con estadísticas, transformaciones ordenadas y reticulado enmascarado explícito; JSON acotado por defecto, CSV completo opcional. |
| `plot_preset` | Construye una receta de gráfico nombrada (distribución de campo, comparación de secciones, total volumétrico, componentes/invariantes tensoriales, balance de flujo de calor, relación entre tablas, par de monitores) y opcionalmente la evalúa. |
| `plot_runs` | Descubre recibos de ejecución existentes y sidecars de última corrida desde rutas/directorios explícitos (acotado). |
| `plot_run_bind` | Fija un resultado aislado terminal grabado verificando ids, revisión de la malla fuente, archivos seleccionados y compañeros contra los artefactos SHA-256 del recibo. |
| `plot_run_resolve` | Resolución explícita de propiedad para una ruta de resultado: `verified` solo con un recibo que aún verifica; `unverified` es solo una instantánea; `unresolved` en cualquier otro caso. Solo lectura. |
| `plot_time_cursor` | Resuelve el tiempo físico en su corrida propietaria verificada: exacto o el más cercano acotado por tolerancia; empates y sin coincidencia devuelven `matched:false`. |
| `plot_run_target` | Resuelve un `frameIndex` explícito en una línea temporal fijada, opcionalmente comprobando la presencia de una entidad en ese fotograma exacto. |
| `mesh_resample` | Exporta una línea temporal remuestreada como `.pvd` o un único `.vtu` en los tiempos pedidos; los campos enteros nunca se mezclan. |
| `mesh_periodic` | Empareja nodos periódicos de SubModelParts bajo una transformación afín y devuelve ids originales con residuales; `outputPath` escribe los pares como CSV. Medición, no autoría de restricciones. |
| `mesh_info` | Analiza cualquier malla compatible y resume nodos, bloques, SubModelParts, campos y diagnósticos. `summary: true` informa la forma del archivo para cada formato sin analizarlo (con su `cost`); una malla con elementos de un nodo informa también una sección `spheres`. |
| `mesh_quality` | Métricas geométricas de calidad con umbrales Kratos e ids de peores elementos, más una sección `watertight` (aristas de frontera, no-manifold, pares devanados inconsistentemente y caras de área cero). |
| `mesh_field_integrate` | Total y media ponderados por medida de celda de los campos de celda, para la malla completa y por región nombrada (un bloque de entidades o un SubModelPart por fila). |
| `mesh_flow_balance` | Balance de flujo de frontera con signo: flujo a través de cada sección nombrada, media de presión ponderada por área, flujo neto, imbalance y caída de presión opcional entre dos secciones. |
| `case_evaluate_quantity` | Evalúa un escalar explícitamente seleccionado desde un resultado del solver y devuelve un registro de revisión versión 1 vinculado al id de corrida y la revisión del archivo de resultado. |
| `mesh_intersections` | Dónde una malla de superficie se intersecta a sí misma o con otra (tests exactos triángulo–triángulo): conteos y los ids de las facetas involucradas. Solo lectura. |
| `mesh_check_tetrahedra` | Cuenta tetraedros invertidos, degenerados y solapados de las celdas Tetrahedra3D. Solo conteos; solo lectura. |
| `mesh_mass_properties` | Volume (or area), mass, centre of mass, inertia tensor, principal moments and axes and radii of gyration (meshio++ &gt;= 21.0.0 massProperties), for the whole mesh and for each SubModelPart. Integrates the volume cells; a mesh without them is read as a closed surface enclosing a body, or with `thickness` as a shell. Density: `density`, else the scalar Elemental `densityField`, else each cell's Properties DENSITY when all cells have one, else 1 (mass equals the measure); `densitySource` says which. Units are those of the mesh and density, none is assumed. An open surface without a thickness is refused; a SubModelPart that cannot be measured is listed in `skipped`. Read-only. |
| `mesh_geodesic_path` | Shortest path ALONG the surface between two nodes (meshio++ &gt;= 21.0.0 shortestPath): its length, the straight-line distance, the polyline points and the arc length at each. `dijkstra` (default) follows mesh edges and also returns node ids (and, with `variable`, the Nodal field sampled along them); `heat_trace` crosses faces and is closer to the true geodesic. A solid is measured on its boundary skin. Read-only. |
| `mesh_critical_points` | Local minima, maxima and saddle points of a Nodal field at the mesh nodes (piecewise-linear classification over each node's neighbours; a vector field uses its magnitude or `component`). Saddles are reported for interior nodes only; ties break on node id. Returns at most `limit` points (default 200). Read-only. |
| `mesh_contact_pairs` | Emparejamiento nodo-slave a faceta-master para una definición de contacto, con hueco, punto más cercano y normal del master por par. |
| `mesh_measure` | Metrología sobre una exploración o malla: construye elementos ajustados (planos, esferas, cilindros, líneas…) y evalúa dimensiones y tolerancias GD&T contra límites desde una especificación JSON. |
| `mesh_symmetry_plane` | El plano sobre el que una malla o exploración es más casi simétrica: origen, normal unitaria, RMS de los puntos reflejados y cuota dentro de tolerancia. |
| `mesh_fit_cad_iterate` | Reconstruye un sólido CAD desde una exploración de superficie en rondas: segmenta, ajusta primitivas, construye un sólido y vuelve a medir la desviación. |
| `mesh_adapt` | Receta de remallado adaptativo: calcula un indicador de error o curvatura Hessiana, acota el tamaño objetivo, adapta con MMG y escribe la malla adaptada. |
| `mesh_graph` | El grafo de conectividad de una malla (`node`, `clique` o `cell`): vértices, aristas, rango de grados y el ancho de banda de la numeración; con `outputPath` escribe un archivo METIS o Scotch. Solo lectura. |
| `mesh_curvature` | Estadísticas discretas de curvatura media / gaussiana / principales de una malla de superficie, con la comprobación de Gauss–Bonnet. Solo lectura. |
| `mesh_recover_flux` | Tracción / flujo de calor por área recuperado sobre las caras de un SubModelPart desde reacciones nodales; su integral equivale a la suma de reacciones. `outputPath` lo escribe. |
| `mesh_ale_quality` | Validez de malla sobre una serie de malla móvil (ALE/FSI): por fotograma, medida con signo, razón de forma, invertidos y el peor fotograma. Salida `.csv`. |
| `case_modes` | Masa modal efectiva de los modos de una serie de autovalores: frecuencia, masa efectiva por dirección global y fracción acumulada, como tabla CSV opcional. |
| `mesh_frequency_response` | Lee de vuelta un barrido de respuesta en frecuencia: pico de desplazamiento/aceleración (y amplitud de von Mises con una disposición suministrada) contra frecuencia. |
| `mesh_fit_primitives` | Nombra las fronteras de una malla de superficie por forma (plano, esfera, cilindro, cono, toro) con su radio, eje y residual; `outputPath` escribe el campo `FIT_PRIMITIVE`. |
| `mesh_compare` | Compara dos mallas y sus campos por id de entidad: veredicto, nodos movidos, entidades solo en una malla, y errores máx/medio/RMS/relativo por campo; con `outputPath` escribe la malla de diferencia. |
| `wind_tunnel_plan` | Planifica un túnel de viento virtual alrededor de una superficie corporal sin mallar nada: tamaño medido, bloqueo, capa límite, estimaciones de celdas/memoria/tiempo, advertencias y errores. Solo lectura. |
| `wind_tunnel_generate` | Construye el túnel: retícula graduada, refinamiento por distancia, carve por level set, snap de pared y capa de pared, o la retícula embebida con `DISTANCE` con signo. |
| `mesh_derive` | Escribe una malla nueva derivada de la abierta: corte, isosuperficie, región umbral, copia diezmada, muestreo regular (`grid`, `voxelize`, `sdfVolume`), streamlines estacionarias, o refinamiento/muestreo IGA de NURBS. |
| `mesh_probe` | Muestrea un campo nodal a lo largo de una polilínea —filas distancia-contra-valor con huecos donde la trayectoria sale de la malla—, opcionalmente a través de cada paso, con salida CSV. |
| `mesh_section_resultant` | Integra la tracción σ·n sobre un plano de corte a través de un resultado sólido (o suma directamente fuerzas de sección viga/lámina cuando se da `sectionForceField`) para calcular la fuerza total y el momento sobre `referencePoint`, por SubModelPart cruzado. Solo lectura; `outputPath` opcional escribe `.csv`. |
| `mesh_linearize_stress` | Muestrea un tensor nodal de tensiones a lo largo de una trayectoria de dos puntos y lo descompone en membrana, flexión (lineal con media cero) y pico, con sus equivalentes de von Mises. Solo lectura; `outputPath` opcional escribe `.csv`. |
| `mesh_combine` | Combina resultados de varios casos de carga sobre la misma malla (verificado por hash de geometría) en una combinación lineal ponderada o una envolvente por entidad (max, min, absMax) con campos `<FIELD>_GOVERNING`. |
| `mesh_split` | Divide una malla en varios archivos que conservan ids, clases, Properties, SubModelParts y campos: `partition` con capas fantasma opcionales, o división `component` / `type` / `field`. |
| `mesh_size` | Tamaño nodal (`NODAL_H`) + tamaño de elemento, con estadísticas de caja-bigotes e ids de elementos más pequeño/más grande atípicos por IQR. |
| `mesh_transform` | Aplica una secuencia de operaciones de malla y devuelve un informe de exportación; acepta `provenance` y `verify`. |
| `mesh_batch_transform` | Aplica UNA receta a muchas mallas: `paths` explícitos, o `seriesOf` (un archivo de una serie `<prefix>_<rank>_<step>`, o una carpeta); la receta es `ops`, `recipePath` o `recipePreset`. |
| `mesh_convert` | Convierte entre formatos (los propios más los escritores de meshio++); escribir `.xdmf` emite también su `.h5` compañero. Devuelve un informe de exportación. |
| `mesh_extract_submodelpart` | Corta un SubModelPart (+ subárbol) en un archivo independiente y devuelve un informe de exportación. |
| `mesh_extract_skin` | Extrae la piel de frontera de las celdas volumétricas como una malla de superficie independiente y devuelve un informe de exportación. |
| `mesh_export_table` | Tabula cada nodo/elemento/condición/geometría como filas de valores; con `outputPath` escribe la tabla completa como `.csv`/`.xlsx`. |
| `view_render` | Renderiza una malla o resultado a un PNG en un Chromium headless; sin Chromium responde `supported: false` con el motivo, nunca un error. |
| `mesh_field_series` | El valor de una entidad para una variable a través de cada paso de una serie temporal, descubierto desde una sola ruta como lo hace la vista previa; los huecos son `null`, nunca 0. |
| `mesh_pack_series` | Empaqueta los archivos por paso de una corrida en un contenedor de serie temporal: `"xdmf"` (una rejilla para todos los pasos) o `"pvd"` (un archivo por paso, cada uno con su malla). |
| `mesh_find_entity` | Localiza un nodo/elemento/condición/geometría por id (coordenadas, conectividad, SubModelParts poseedores). |
| `mesh_select` | Evalúa un predicado de selección sobre una malla y devuelve los ids de entidad POR CLASE —la materia prima para `assignProperty` y `createSubModelPartFromSelection` de `mesh_transform`—. |
| `mesh_capabilities` | Inventario de capacidades de la build WASM de meshio++ instalada, el enrutamiento de la extensión (incluida `exportFidelity`), sin argumentos. |
| `companion_export_dataset` | Export existing run results or explicit mesh files as a streaming dataset (parquet, zarr or hdf5) through the optional meshioplusplus Python companion (`write_dataset`, one mesh in memory at a time). Supply paths, a pattern or resultPath; resultPath with a verified `run` binding verifies receipt/source/companion revisions before and after export and labels ownership verified, while without a binding ownership is explicitly unverified. Refuses an existing output, output overwriting/inside a source or the verified run directory, and missing dependencies named by package (pyarrow, zarr&gt;=3, h5py); returns manifest columns/entry count, storage, warnings, elapsed time and peak RSS. |
| `companion_mesh_convert` | Convert a mesh through the optional Python companion, including Python-only formats (.pmsh, .zarr, .usd/.usda/.usdc) and other meshioplusplus formats. Uses companionPython, $MDPA_PYTHON_COMPANION or the platform default. Refuses an existing output or output inside its input, reports missing dependencies by package name, mesh counts, conversion warnings, storage, elapsed time and peak RSS. File transformation only; not a solver-run ownership claim. |
| `companion_compare_prediction` | Load a predicted field from a separate result/dataset path and compare it with a solver result field: the reference is labelled solver-output and the prediction is labelled predicted (never solver output), with model metadata, entity-ID-matched comparison metrics (bias, MAE, RMSE, max absolute error, relative L2, R²; gaps excluded rather than zero and undefined scores null) and bounded matched samples. Requires distinct files. Companion-only predicted formats (.pmsh/.zarr/.usd) are converted through the optional Python companion; missing dependencies are named. |
| `problemtype_list` | Enumera los tipos de problema incorporados y del espacio de trabajo (con familia, dominios y colecciones). |
| `problemtype_describe` | Obtiene la especificación completa de formulario/condición/material/colección de un tipo de problema más un esqueleto de caso predeterminado; `solverDocuments` lista los documentos del solver que escribe. |
| `case_validate` | Preflight de la preparación de un caso como hallazgos estructurados; con `checkInstall: true` informa también las aplicaciones Kratos faltantes. |
| `case_estimate_timestep` | Orientación de solo lectura de paso temporal convectivo `dt = safety × Courant × h / \|U\|` con tiempo de recorrido y estimaciones de pasos/almacenamiento. |
| `case_write_state` | Escribe el estado del caso (`<stem>.kratoscase.json`), incluidos parches `additionalSettings` por documento del solver. |
| `case_generate` | Escribe ProjectParameters.json, el JSON de materiales y MainKratos.py junto a la malla, con adaptación del nombre de malla del solver. |
| `case_material_assign` | Rellena el material de un SubModelPart desde un preset del catálogo (como instantánea) o valores explícitos, y escribe el archivo del caso. |
| `material_preset_list` | El catálogo de materiales: filas distribuidas más cada archivo de biblioteca del espacio de trabajo, con leyes, valores, unidades, condiciones de referencia y fuente. |
| `material_preset_import` | Valida un archivo de preset y lo instala en la biblioteca, rechazando filas sin fuente o valores no numéricos. |
| `case_run` | Inicia un cálculo Kratos generando primero los archivos del caso. El solver corre desacoplado; `waitSeconds` bloquea hasta la salida o entrega `running` con el pid y la ruta del log. |
| `case_stop` | Detiene la última corrida: primero el archivo de parada cooperativa, luego escala SIGINT → SIGTERM → SIGKILL si el solver no responde. |
| `case_status` | La última corrida Kratos para una malla: estado, código de salida, pid y resumen de resultados, reconciliados contra el SO en lugar de repetirse. |
| `case_run_quantity` | Un monitor evaluado una vez por corrida aislada —una fila por corrida con los ajustes que difieren como columnas—. Salida `.csv`. |
| `case_compare` | Compara dos corridas aisladas guardadas por su recibo de ejecución y su registro de preparación, nunca por nombres de archivo. |
| `case_convergence` | El historial de convergencia del solver de un caso, leído del registro que escribe el `MainKratos.py` generado (incluidos adaptadores de acoplamiento y el genérico de usuario), con un veredicto conservador, razón de no soportado y salida CSV. |
| `case_export_results` | Convierte la salida del solver de un caso a otros formatos: `.xdmf`/`.pvd` empaquetan la serie; cada otro formato obtiene un archivo por paso en `converted/`. |
| `case_optimization` | El progreso de un caso de Structural Optimization: formulación, valor actual del objetivo, cada restricción y un veredicto (`finished`, `stopped`, `running`, `incomplete`, `no-data`). |
| `case_optimization_cad` | La geometría optimizada de un caso de Structural Optimization como STEP, desde el último fotograma terminado del campo de diseño. |
| `case_rom` | Los resultados de un caso de modelo de orden reducido: modos, caída de valores singulares, ids HROM, parámetros muestreados y progreso por análisis. |
| `case_monitors` | Monitores guardados de un caso (acciones `list`, `set`, `remove`, `evaluate`) y flujo vivo opcional del solver con `liveInterval`; la evaluación devuelve filas acotadas o un `.csv` completo, con huecos `null` nunca 0 y razones de fuentes vivas no soportadas. |
| `problem_pack` | Empaqueta el problema completo (malla + receta de edición + estado del caso + archivos generados) en un zip. |
| `problem_unpack` | Extrae un archivo de problema empaquetado. |
<!-- END GENERATED: mcp-tools -->

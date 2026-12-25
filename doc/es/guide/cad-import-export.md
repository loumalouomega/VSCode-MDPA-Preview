# CAD, glTF e IGA

> Esta página es una traducción al español de la [versión en inglés](/guide/cad-import-export).

![Un sólido STEP abierto como vista previa de piel triangular junto al submenú File ▸ Export ▸ CAD, y la pregunta del ajuste para la exportación STEP](https://raw.githubusercontent.com/loumalouomega/VSCode-MDPA-Preview/master/images/cad-import-export.png)

Desde meshio++ 17.2.0 la extensión distribuye el kernel **dos veces**: la build ligera MIT que sirve cada formato ordinario, y una build COMPLETA —OpenCASCADE, zstd, lz4 y bzip2 enlazados, bajo la licencia mixta `MIT AND (LGPL-2.1-only WITH OCCT-exception-1.0)`; el propio `THIRD_PARTY_NOTICES.md` del kernel se distribuye junto a ella en `dist/meshio/`. El artefacto completo se carga perezosamente, solo donde la build ligera no puede servir, y esta página es lo que eso desbloquea: abrir archivos CAD, exportar un sólido STEP **ajustado**, escenas glTF, y refinamiento IGA de NURBS.

`mesh_capabilities` informa ambas builds en vivo —el sabor y las bibliotecas de la ligera, y el backend, banderas y listas de lectores/escritores del artefacto completo—, para que un agente (o usted, en un apuro) pueda preguntar qué está enlazado en lugar de confiar en esta página.

## Abrir STEP, IGES, OpenSCAD y glTF

`.step`/`.stp`, `.igs`/`.iges`, `.csg` y `.glb`/`.gltf` se abren en la vista previa de malla como cualquier otro formato. Los lectores CAD necesitan OpenCASCADE, que solo enlaza el artefacto completo, así que esas extensiones despachan directamente a él; glTF lo sirve la build ligera. Lo que obtiene es la **triangulación** del sólido —la misma vista previa de superficie que cada otro formato da, con campos donde el archivo porta alguno—. Un archivo `.csg` es un árbol CSG OpenSCAD evaluado (meshio++ 21.1.0); un script `.scad` no se ofrece porque evaluarlo necesita un ejecutable `openscad` instalado por el usuario que la build WASM no puede ejecutar —pase en su lugar un `.csg` evaluado—.

Estas son vistas previas **estáticas** por diseño: un archivo STEP contiene un sólido, y una carpeta de archivos `.step` es un conjunto de piezas, no una serie `<prefix>_<rank>_<step>` —así que no hay barra de línea temporal ni vigilante de directorio, y nada se inventa—.

Un `.glb` es un único archivo autocontenido. Un `.gltf` (la grafía JSON) porta sus arreglos pesados en archivos externos que nombra el `buffers[].uri` del JSON —el escritor propio de meshio++ emite `<stem>.bin` junto a él— y esos se preparan con la escena, así que ambas variantes se abren; un `.gltf` autocontenido (data-URI) se lee solo.

## Exportar STEP: de piel a CAD

**File ▸ Export ▸ CAD ▸ STEP (CAD, auto-fitted)** es un único destino con comportamiento de autoajuste, y la exportación pregunta una vez hasta dónde llevarlo:

| Elección | Qué corre |
| --- | --- |
| **Fit CAD surfaces — kernel defaults** (recomendado) | `fitCad` segmenta la piel cerrada misma y ajusta cada parche: una cara analítica donde encaja una primitiva (plano/esfera/cilindro/cono/toro, redondeos, blends, roscas), un parche B-spline de forma libre donde ninguna lo hace, un parche facetado como última degradación |
| **Fit CAD surfaces — refine the patches first** | Para una piel que no es una teselación CAD (la salida de un optimizador topológico, un escaneo), donde los predeterminados dejan casi todo facetado. Envía `{refineSegmentation: true, refineTolerance: 0.002}`: las fronteras de parche se mueven sobre las superficies antes de ajustar. En el gancho de 22 236 triángulos con el que termina una corrida de Structural Optimization, el área facetada cayó del 94,7 % al 41,9 % (20 planos, 13 cilindros, 7 conos, 12 B-splines, una esfera, 3 toros) en unos tres minutos; el sólido puede yacer hasta ~0,4 % de la diagonal desde la piel |
| **Fit — analytic primitives only** | Sin caras B-spline de forma libre ni de rosca; todo lo que habrían cubierto permanece facetado. Más rápido, y portable donde un receptor acepta solo superficies analíticas |
| **Skip fitting — faceted solid (fast)** | Los triángulos de la piel como caras planas, exactamente como siempre escribió el escritor facetado |

El ajuste corre sobre la **piel de frontera** del modelo: un modelo volumétrico exporta su frontera como el sólido (la exportación lo dice — `STEP: volume interiors are not representable — wrote the boundary skin (N faces)`—, porque el escritor subyacente trata cada celda que recibe como superficie).

Lo que obtiene de vuelta, y cómo sabe qué ruta corrió:

- Una exportación ajustada escribe el STEP AP214 y declara el censo en sus diagnósticos y en el informe de exportación —para una caja unidad: `STEP: fitted CAD B-rep via fitCad — 6 planes (closed solid; skin deviation 1.24e-16 (RMS 5.12e-17)); the B-rep also rides beside it as box.cad.json.` El **compañero `<stem>.cad.json`** es el B-rep del sólido ajustado en forma CAD JSON de Kratos, escrito automáticamente junto al `.step`.
- **Qué tan lejos yace el sólido de su malla.** Cada ajuste mide el B-rep ajustado contra la piel de la que se ajustó y lo informa: `skin deviation` es la mayor distancia entre una cara y la piel, con su RMS junto a ella —el propio error de cuerda de la teselación, no la tolerancia del ajuste (que se informa por separado como `max deviation`)—. Una caja unidad se ajusta exactamente (1,24e-16); un cilindro teselado con 32 facetas aterriza a 4,81e-3 de su piel. El ajuste también declara si el sólido salió **cerrado** (cada arista de una lámina bordea dos caras), así que una lámina abierta aparece en el mensaje en lugar de en el lector CAD después. Pase `faceDeviation: false` en el objeto `fitCad` para desactivar la medición.
- Un ajuste omitido o fallido recurre al escritor STEP **facetado** (caras planas, sin B-rep, sin compañero) y lo dice, nombrando por qué. El escritor facetado rechaza una superficie abierta o devanada inconsistentemente por nombre (`… is not a closed, consistently wound solid: N open … run repair first`), y la comprobación de elegibilidad rechaza lo mismo de entrada con el remedio: **Extract Skin** da a una malla volumétrica su frontera, **Repair** cierra una superficie con fugas.

El informe de exportación (y `verify`) tratan el `.step` como cualquier otro destino —el archivo se relee a través del lector CAD cuando la verificación está activada—.

### Línea de comandos

```
export step to=solid.step          # the fit ask appears, then the save dialog
export step to=solid.step overwrite=true
```

## Exportar un resultado de optimización como CAD

La geometría final de una corrida de optimización pasa por la misma canalización STEP: el menú contextual de Kratos Runs (**Export Optimized Geometry as CAD…**) y el botón **Export CAD** del panel Optimization progress construyen el sólido desde el último fotograma terminado de campo de diseño y preguntan la misma cuestión del ajuste. Dos modos, porque las dos familias de controles dejan geometría distinta atrás:

- **Shape** escribe la malla del fotograma: el vertex morphing mueve los nodos, así que el fotograma *es* la geometría optimizada.
- **Topology** primero contornea un campo de densidad en un umbral (un campo Elemental se promedia a los nodos; un umbral que el campo nunca cruza es un rechazo, no un sólido vacío). El umbral se informa siempre porque define el sólido.

**Mostrar dos cortes lado a lado…** (**Show two cuts side by side…**), en la misma lista, escribe la superficie exterior de dos de esos cortes en `threshold_compare/`, dentro de la carpeta del caso, y los abre en una sola vista que gira con una única cámara. Para exportar uno, ejecute **Export CAD** otra vez y elija su corte.

MCP: `{ "tool": "case_optimization_cad", "args": { "meshPath": "case.mdpa", "mode": "topology", "densityField": "DENSITY", "threshold": 0.5 } }` —mismo núcleo, `outputPath` por defecto `<case>_optimized.step`, `fitCad` como en `mesh_convert`, `excludeNewest` descartando un fotograma más nuevo posiblemente a medio escribir—.

## IGA: refinar y muestrear NURBS

Una lectura de un formato cuyo canal lateral es una carga NURBS —un `.cad.json`, un archivo `.step`/`.igs`, o un `.mesh` NURBS de MFEM— **conserva los parches en el modelo**. `mesh_info` los informa: `nurbs: {format, patches, faces}`. Dos kinds de `mesh_derive` ejecutan el kernel IGA (la build ligera —sin OpenCASCADE necesario) sobre ese canal:

| Kind | Qué hace | Opciones |
| --- | --- | --- |
| `igaRefine` | h/p-refina los parches | `subdivisions` por tramo de nudo y dirección (un número o uno por dirección), elevación de grado `elevate`, `edges`/`trim` de B-rep |
| `igaSample` | tesela los parches en celdas de Lagrange | `sampleSubdivisions` (celdas por tramo de nudo; 0 = automático), `trimSamples` (puntos por tramo de nudo que recibe una curva de recorte), `edges`, `trim` |

Ambas son mallas **derivadas** —la fuente queda intacta— y ninguna porta el canal lateral en su resultado, porque la cadena pasa por archivos: escriba `.cad.json` (o un `.mesh` NURBS de MFEM) y reábralo para refinar de nuevo.

El canal lateral tiene una regla afilada: **toda edición aplicada lo descarta.** Una malla que usted trasladó, remalló o fusionó ya no es el muestreo de los parches —el ascendente rechaza exactamente eso («a mesh moved or edited since»)—, así que el canal sobrevive solo mientras el modelo no se edita (deshacer hasta la lectura virgen lo trae de vuelta). La sección `nurbs` de `mesh_info` es la señal: si está ahí, IGA correrá.

### MCP

```jsonc
// Read a CAD solid (the full artifact's reader) — mesh_info reports its B-rep:
{ "tool": "mesh_info",     "args": { "path": "bracket.step" } }
// → { "format": ".step", "nodeCount": 1758, …, "nurbs": { "format": "cad_json", "patches": 6, "faces": 6 } }

// Export a fitted STEP from a closed triangle skin, with fit controls:
{ "tool": "mesh_convert",  "args": { "path": "skin.vtu", "outputPath": "solid.step",
                                     "fitCad": { "tolerance": 0.05, "freeform": false } } }
// → solid.step + solid.cad.json; report.warnings name the fitted face types.

// Refine the B-rep you just wrote, then sample it:
{ "tool": "mesh_derive",   "args": { "path": "solid.cad.json", "kind": "igaRefine",
                                     "subdivisions": 2, "outputPath": "refined.vtu" } }
{ "tool": "mesh_derive",   "args": { "path": "solid.cad.json", "kind": "igaSample",
                                     "sampleSubdivisions": 24, "outputPath": "sampled.vtu" } }
```

El objeto `fitCad` de `mesh_convert` toma las opciones del ascendente menos `stepPath` (la escritura posee esa ruta); las claves desconocidas las rechaza el propio kernel, y `fitCad: false` escribe solo el sólido facetado. El ajuste siempre mide el sólido contra la piel (`faceDeviation`, meshio++ 17.11.0) salvo que el objeto diga `faceDeviation: false`.

## Lo que deliberadamente no está aquí

- **La segmentación es una operación, el ajuste es un informe**: `segment` y `refinePatches` son operaciones ordinarias de Mesh Modification que escriben un campo `SEGMENT_PATCH`, y `mesh_fit_primitives` nombra qué es cada parche (plano, esfera, cilindro, cono, toro, con radio y eje). `fitCad` aún segmenta la piel misma para la exportación STEP, y sus controles de ajuste son los de la exportación.
- **El refinamiento de segmentación es una elección, no el predeterminado**: meshio++ 17.11.0 puede refinar la segmentación antes de ajustar (`refineSegmentation`, tolerancia `refineTolerance`; el `refinePatches` independiente sigue sin exponerse). En las formas tipo CAD probadas primero no cambió nada —0 iteraciones, 0 divisiones, 0 fusiones— a alrededor del 30 % más de tiempo, por lo que los predeterminados del kernel quedan primeros; en una piel rugosa es la diferencia entre un sólido facetado y uno con caras analíticas (véase la tabla de arriba). Los **modos de forma libre** (`freeformMode` `adaptive`/`network`/`auto`) no están en la elección: en una copia de 3 000 triángulos del mismo gancho dejaron ~71–74 % facetado (contra 94,7 %) pero tomaron 8–12x el tiempo (200–325 s contra 27 s) con una desviación de piel mayor (~0,8 contra 0,13), y en la piel completa de 22k triángulos `auto` no había terminado tras 45 minutos. Siguen disponibles como opciones MCP `fitCad`; pruebe primero el refinamiento.
- **Sin `igaEvaluate`**: la evaluación paramétrica por parches es alcanzable después si un flujo de trabajo la pide; refinar y muestrear cubren los flujos de malla.
- **Sin enrutamiento de escritor glTF**: el kernel tiene uno, y un `outputFormat: "gltf"` explícito llega a él a través de `mesh_convert`, pero ninguna extensión mapea a él —nada en esta extensión emite glTF aún—.

![Una caja NURBS refinada con igaRefine y remuestreada, mostrada junto a la sección nurbs de mesh_info](https://raw.githubusercontent.com/loumalouomega/VSCode-MDPA-Preview/master/images/iga-refine.png)

## Mallar las caras de un B-rep

**Advanced ▸ Mesh CAD faces…** (y `mesh_derive` con `kind: "cadSurface"`) triangula las caras del `.cad.json` abierto (o una lectura STEP/IGES) en una única malla de superficie conforme, un SubModelPart y un valor `CAD_FACE` por cara. Desde meshio++ 17.21.0 también puede refinar a un **ángulo mínimo de triángulo**, suavizar, producir elementos cuadráticos curvos `triangle6`/`line3` (`order: 2`; el orden 3 se rechaza porque la extensión no puede retener `triangle10`/`line4`), dimensionar la malla desde **curvatura**, **huecos** (`cellsAcrossGaps`), **tamaños por cara / por arista** o un **campo de tamaño de fondo** desde otra malla, y mallar caras astilla con un vecino. Cada opción es opcional; véase la [guía de edición de malla](/guide/mesh-editing) (en inglés) para el prompt JSON y qué informa el resumen.

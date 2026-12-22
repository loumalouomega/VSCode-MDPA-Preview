# Casos OpenFOAM

> Esta página es una traducción al español de la [versión en inglés](/guide/openfoam).

Un caso OpenFOAM es un **directorio**, no un archivo: la malla vive en `<case>/constant/polyMesh/`. La extensión lee y escribe uno.

## Abrir un caso

Abra el **marcador `.foam`** del caso: el archivo vacío `<case>/something.foam` que ParaView también usa. Los editores de VS Code se vinculan a archivos, no a carpetas, así que el marcador es el asa:

```
cavity/
  cavity.foam          ← open this
  constant/polyMesh/
    points  faces  owner  neighbour  boundary
```

Si su caso no tiene marcador, cree un archivo vacío con cualquier nombre y una extensión `.foam` junto a `constant/`. Nada lee su contenido.

Un caso exportado desde esta extensión ya tiene uno.

## Qué obtiene

- Las **celdas volumétricas** como Elements.
- Las **caras de frontera** como Conditions.
- Un **SubModelPart por parche de frontera**, nombrado como lo nombra `constant/polyMesh/boundary` — `inlet`, `outlet`, `movingWall`—. Esto es lo que le permite asignar condiciones de frontera en la sección [Problemtype](/guide/simulation) (en inglés); sin los nombres la frontera sería una única superficie anónima.

`points.gz`, `faces.gz` y demás se descomprimen automáticamente, así que un caso escrito con `writeCompression on` se abre normalmente.

Mientras la vista previa está abierta **vigila `constant/polyMesh/`** por cambios de malla y los **directorios temporales** por pasos nuevos y ediciones de campos, así que reejecutar `blockMesh` o avanzar un solver refresca la vista en el lugar.

## Campos de directorios temporales y la línea temporal

Los directorios temporales numéricos (`0`, `0.5`, `1e-3`, …) se listan como la línea temporal: la barra de línea temporal de la vista previa los recorre, **Plot over time** los muestrea, y `mesh_field_series` los lee headless. Cada paso muestra los campos del directorio seleccionado sobre la malla seleccionada:

- `volScalarField` / `volVectorField` / `volTensorField` / `volSymmTensorField` llegan como campos **Elemental**; `pointScalarField` / `pointVectorField` como campos **Nodales**.
- `internalField uniform ...` y `nonuniform List<...>` se leen (simples o `.gz`); un valor explícito uniforme de parche `boundaryField` llega como un campo **Conditional** de la misma variable.
- El vector **`dimensions [..]`** del archivo de campo (kg m s K mol A cd) se conserva en el campo. Los selectores de campo, la barra escalar, las leyendas de captura y los encabezados CSV de la tabla de datos, la serie temporal y la línea de sonda portan entonces la unidad (`p [m²/s²]`, `p_Pa [Pa]`). Un archivo sin línea `dimensions` deja las unidades del campo **desconocidas** —nunca adivinadas desde su nombre— y sus encabezados sin cambios. Comparar dos campos cuyas dimensiones son ambas conocidas y distintas se rechaza; convierta uno primero con **Kinematic pressure → Pa** (véase [Mesh editing](/guide/mesh-editing) (en inglés)), que toma una densidad explícita o un campo de densidad. Exportar escribe de vuelta las dimensiones registradas de cada campo, y `[0 0 0 0 0 0 0]` solo para un campo cuyas unidades son desconocidas.
- Campos binarios, contenido `#include`/codificado/sustituido, campos de superficie y valores de parche no uniformes se omiten con una advertencia: la geometría aún se abre.
- Un directorio cuyo `<time>/polyMesh` existe superpone sus archivos sobre `constant/polyMesh` para su propio paso (una malla móvil comúnmente anula solo `points`); en caso contrario cada paso comparte la malla constante.

Headless, `mesh_info` informa los campos del paso seleccionado más cada valor temporal disponible, y `timeStep` selecciona uno (0 es el primero, los negativos cuentan desde el último hacia atrás).

## Zonas, regiones y casos descompuestos

- **Zonas.** `cellZones`, `faceZones` y `pointZones` se vuelven SubModelParts, como los parches de frontera.
- **Casos multi-región.** Un caso sin `constant/polyMesh` superior pero con un `constant/<region>/polyMesh` por región se abre con **cada región fusionada**. Cada región es un SubModelPart superior nombrado tras ella, con sus parches como hijos. Un campo presente en varias regiones (digamos `T` en `fluid` y `solid`) llega como un único campo que las abarca. Headless, `region` selecciona una única región en su lugar.
- **Casos descompuestos.** Un caso escrito por `decomposePar` (`processorN/constant/polyMesh` más los archivos `*ProcAddressing`) se reconstruye en una malla, y los nombres de parche se toman del boundary de `processor0`. Los campos bajo `processorN/<time>/` **no** se reconstruyen; el panel Information lo dice. Ejecute `reconstructPar` primero si los necesita.

Si falta `constant/polyMesh/boundary`, la malla carga sin **ninguna cara de frontera**, porque ese archivo es lo que las define. `points`, `faces` y `owner` son requeridos; si falta uno, la apertura falla y lo nombra.

## Guardar y exportar

**Save escribe de vuelta en un caso de una sola región, pero solo los archivos que puede poseer.** El archivo que abrió es un marcador vacío y la malla está en archivos hermanos, así que Save compara su modelo con el caso tal como está en disco y lista exactamente qué archivos escribirá antes de hacerlo. Todo otro archivo en el caso (`system/`, el resto de `constant/`, otros directorios temporales, `sets/`, …) se deja byte por byte como estaba, y nada se elimina nunca. Hay dos casos.

- **Solo cambió geometría o valores de campo** (trasladar, escalar, rotar, suavizar, un campo calculado). Save reescribe solo `constant/polyMesh/points` —un punto que no movió conserva su texto original— y, para un campo editado, solo la entrada `internalField` del archivo de ese campo en el directorio temporal en pantalla, para que sobrevivan sus `dimensions` y su `boundaryField` real. Un campo que aún no tiene archivo se escribe nuevo, con `zeroGradient` en cada parche. Nada indexado por número de celda, cara o punto puede quedar obsoleto, así que zonas, sets y los demás directorios temporales permanecen todos válidos.
- **La topología de la malla cambió** (refinar, recortar, remallar, renumerar, un renombre de parche). Save reescribe los seis archivos polyMesh más los archivos de zona (`cellZones`/`faceZones`/`pointZones`, reescritos desde las partes de zona genuinas del modelo —bloques y parches nunca califican, así que no se agrega ninguna zona falsa nueva—), lo que renumera cosas, así que **se rechaza por nombre de archivo** cuando cualquier otra cosa en el caso está indexada por la numeración antigua: `sets/`, `cellLevel`, `pointLevel`, `refinementHistory`, `surfaceIndex`, un `<time>/polyMesh` de malla móvil, y cualquier campo de directorio temporal que contenga una lista `nonuniform`. Un archivo de zona que el modelo ya no porta sería eliminado por la reescritura, así que bloquea hasta eliminarlo explícitamente. Un caso con celdas poliédricas las conserva cuando sus ediciones dejaron las caras intactas: Save pliega cada una de vuelta como una celda poliédrica real, con una fila de campo por poliedro. Una edición que cambió la propia malla elimina ese registro, y Save entonces reescribe los tetraedros descompuestos y lo dice; un caso que mezcla poliedros con celdas volumétricas ordinarias conserva sus archivos de campo en un guardado solo-geométría, porque el lector no preserva ese orden de celdas. Elimine o regenere usted mismo los archivos nombrados, o use Export.

Los tipos de parche que necesitan claves extra, como `cyclic` (`neighbourPatch`, `transform`, `inGroups`, …), ahora conservan esas claves cuando el archivo boundary se reescribe. Un caso **multi-región** guarda ediciones de topología por región (el polyMesh de cada región cambiada reescrito desde su parte envoltorio, las regiones sin cambios byte-idénticas) y ediciones de campos por región (reemplazo quirúrgico de `internalField`, o una reescritura completa desde los valores del modelo cuando el orden de celdas cambió); el historial en otros directorios temporales nunca se reescribe. Un caso **descompuesto** guarda coordenadas por procesador como antes, ediciones de campos cortadas por procesador a través de `cellProcAddressing`, y ediciones de topología repartitionando nativamente sobre el mismo conteo de procesadores —direccionamiento nuevo, parches de procesador nuevos, zonas y campos reescritos por procesador—. Lo que no puede emparejarse se rechaza por nombre de archivo en lugar de escribirse aproximadamente.

Use **Export ▸ Solvers ▸ OpenFOAM** o **Save As…** para escribir un *nuevo* directorio de caso en su lugar. Exportar al mismo directorio bajo un nombre `.foam` distinto también se rechaza —es el mismo `constant/polyMesh`, y solo Save puede reescribirlo—.

Un caso exportado recibe también un archivo `0/<VAR>` por cada campo Elemental que cubra cada celda volumétrica (`volScalarField`, `volVectorField` o `volTensorField` por conteo de componentes, con `fixedValue` en un parche cuyas conditions portan un único valor uniforme de esa variable y `zeroGradient` en cada otro parche). Un poliedro leído de un archivo se exporta como una celda poliédrica, con una fila en cada uno de esos archivos de campo. Un campo que cubre solo parte de la malla se omite y se nombra en una advertencia. Cada archivo conserva las dimensiones registradas de su campo, y `[0 0 0 0 0 0 0]` se escribe solo para un campo cuyas unidades son desconocidas.

Exportar a cualquier otro formato (`.mdpa`, `.vtu`, …) no está restringido. Un archivo de problema empaqueta el marcador más `constant/polyMesh/`, así que File ▸ Save problem funciona directamente sobre un caso.

## Headless

`mesh_info`, `mesh_convert`, `mesh_transform` y `mesh_field_series` aceptan todos una ruta de marcador `.foam` como cualquier otra malla. `mesh_transform` sin `outputPath` y `mesh_convert` sobre su propia entrada son el guardado en el lugar y siguen las mismas reglas y rechazos que Save; cualquier otra escritura en el caso (un nombre `.foam` distinto junto a él, una exportación de subparte o derivada, una salida por lote) se rechaza. Para un caso multi-región, `mesh_info` y `mesh_convert` aceptan `region` para leer una región en lugar de fusionarlas todas. `mesh_info` informa los SubModelParts de parche, los campos del paso seleccionado y cada valor temporal disponible, y relee correctamente tras que `blockMesh` se reejecute o un solver reescriba un campo —su frescura se indexa sobre los archivos polyMesh y de directorios temporales, no sobre el marcador, que nunca cambia—.

## Nubes de partículas lagrangianas

Ejecuta **Kratos MDPA: Open OpenFOAM Lagrangian Cloud…**, elige el caso y una de sus nubes. Se abre mediante un archivo vacío `<caso>/<nube>.foamcloud` (creado por ti, como el marcador `.foam`). Las partículas aparecen con sus campos (`U`, `d`, …) y `RADIUS` = `d`/2, de modo que **Sphere elements** las dibuja a su tamaño real, y la línea de tiempo recorre los directorios de tiempo que contienen la nube. Usa una vista dividida o enlazada para compararla con la malla del flujo. Solo se leen las listas por parcela (una entrada uniforme `3{300}` se avisa y se omite), de los directorios de tiempo del propio caso, no de `processorN/`. MCP: `mesh_info` sobre el `.foam` lista las nubes; crea el marcador y ábrelo con cualquier herramienta de malla.

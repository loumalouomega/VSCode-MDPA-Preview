# Remallado MMG y división por level set

> Esta página es una traducción al español de la [versión en inglés](/guide/mmg-remeshing).

La sección **Mesh Modification** ejecuta los remalladores [MMG](https://www.mmgtools.org/) en proceso vía la build WebAssembly [`@loumalouomega/mmg-wasm`](https://www.npmjs.com/package/@loumalouomega/mmg-wasm) (MMG v5.8.0) —**sin binarios nativos**—. Ambas operaciones se unen al [historial de operaciones](/guide/mesh-editing#operation-history) (en inglés) como cualquier otra edición.

::: warning
MMG está basado en tetraedros / triángulos. **Las mallas hexaédricas, piramidales y cuadráticas se rechazan** con un mensaje. Úselo en volúmenes tet o superficies trianguladas.
:::

## Autoselección del módulo

El módulo MMG correcto se elige automáticamente desde la malla (y puede anularse bajo **Advanced**):

| Malla | Módulo |
|---|---|
| Volumen tetraédrico (+ prismas que pasan, triángulos/cuadriláteros/aristas de frontera) | **mmg3d** |
| Superficie triangulada no plana | **mmgs** |
| Triangulación plana (+ cuadriláteros) | **mmg2d** |

## Remesh

![El formulario Remesh (MMG) con su selector de modo y subformulario de ajuste Advanced](https://raw.githubusercontent.com/loumalouomega/VSCode-MDPA-Preview/master/images/mmg-remesh.png)

Tres modos:

- **size × factor**: refinar / engrosar de una perilla: cada nodo recibe una métrica igual a su tamaño de arista local actual por su factor (`0.5` → el doble de fino, `2` → el doble de grueso).
- **uniform**: remallar a un tamaño de arista objetivo constante (`hsiz`).
- **optimize**: optimización de calidad que preserva el tamaño (`IPARAM_optim`).

El subformulario **Advanced** expone la superficie de ajuste de MMG:

- `hmin` / `hmax`: cotas de tamaño.
- `hausd`: distancia de Hausdorff que controla la aproximación geométrica. Por defecto **0,5 % de la diagonal de la caja envolvente** (el predeterminado propio de MMG es el valor absoluto `0.01`, que explota en dominios grandes).
- `hgrad`: graduación de tamaño (qué tan rápido puede cambiar el tamaño de elemento).
- Umbral de detección de **ángulos** en grados (≤ 0 deshabilita la detección de aristas).
- Alternadores **keep surface** (`nosurf`) / **no insert** / **no swap** / **no move**.

## División por level set

**Level-set split (MMG)** discretiza un isovalor de cualquier **campo nodal** como una frontera explícita y conforme. Elija el campo (los campos vectoriales usan su magnitud) y el isovalor; la malla se divide en bloques `MMG_Domain_Inside` / `MMG_Domain_Outside` separados por una capa `MMG_Interface`.

![División por level set: la malla dividida en dominios interior/exterior y una interfaz, cada uno un SubModelPart](https://raw.githubusercontent.com/loumalouomega/VSCode-MDPA-Preview/master/images/levelset-split.png)

Cada región creada se **genera también como SubModelPart** del mismo nombre, así que los dominios y la interfaz aparecen en la sección SubModelParts del esquema —listos para ser [aislados](./viewer-outline#the-outline-tree-layers), exportados o eliminados, y escritos como bloques `Begin SubModelPart` reales al guardar—. En mallas volumétricas, **surface only** (`IPARAM_isosurf`) divide solo las superficies de frontera. Su propio subformulario **Advanced** expone los mismos controles de tamaño `hmin` / `hmax` / `hausd` / `hgrad` y la anulación de módulo.

### Conservar sus bloques y SubModelParts

Por defecto una división descarta la estructura propia de su malla: MMG reescribe cada celda de dominio a sus referencias reservadas interior/exterior, así que el resultado son dos bloques `MMG_Domain_*` y los nombres de bloque originales y la membresía de SubModelPart desaparecen.

**Keep materials** (en el subformulario *Materials & base references*) desactiva eso. Cada celda dividida vuelve a su **bloque original** y a sus **SubModelParts originales**, y el lado lo porta en su lugar los SubModelParts generados `MMG_Domain_Inside` / `MMG_Domain_Outside` —así que una parte como `Lower` sobrevive la división, y ambos lados permanecen seleccionables por separado en el esquema—. Está desactivado por defecto porque cambia la forma de la salida, y una [receta](/guide/mesh-editing#operation-history) (en inglés) guardada reproducida tras activarlo produce una malla con forma distinta a cuando se grabó.

**No-split blocks / parts** nombran materiales que el level set debe dejar sin cortar: conservan su propio bloque intacto y aparecen en ninguna de las dos partes laterales. MMG necesita la lista completa de materiales, así que esto elige qué materiales quedan *sin tocar*, no cuáles se preservan —y marcar cada material como no-split se rechaza, ya que no quedaría nada que cortar—.

::: tip Lo que no sobrevive
Las `Properties` de Kratos aún se descartan, como lo hacen en todo remallado —«material» aquí significa la estructura de bloque y SubModelPart, no la tabla de propiedades—.
:::

**Keep materials no aplica a una división surface only** y se omite allí con un mensaje: ese modo divide la frontera en lugar del volumen, así que deja intactas las referencias de dominio y sus bloques y SubModelParts ya sobreviven sin él.

### Limpiar componentes parásitos

**rmc** elimina componentes divididos cuya fracción volumétrica de la malla cae por debajo de él —los pequeños blobs desprendidos que una cadena [Distance to surface](/guide/mesh-editing#distance-to-surface) (en inglés) → level-set tiende a dejar atrás—. Debe estar entre 0 y 1; el predeterminado propio de MMG cuando se activa es `1e-5`. Elíjalo con cuidado: MMG no comprueba rangos de nada, y un valor por encima de la fracción volumétrica de un dominio real elimina ese dominio entero. No está implementado para divisiones **surface only** y se omite allí con un mensaje.

**Base reference blocks / parts** nombran entidades de **frontera** que un dominio dividido debe tocar para sobrevivir; cualquier dominio unido a ninguna de ellas se elimina. Esto es una limpieza topológica donde `rmc` es una basada en tamaño, y es inerte por sí sola —dar referencias base sin `rmc` lo activa a `1e-5`—. Un selector que no coincide con nada, o que nombra solo celdas volumétricas, advierte y se omite en lugar de fallar la corrida.

## El MMG propio del kernel (malla nueva, artefacto completo)

meshio++ 18.0.0 enlaza MMG 5.8.0 en su artefacto **completo**, que agrega cuatro kinds de malla derivada a Advanced ▸ *Sweep, mirror and layers…* y `mesh_derive`: `adapt` (remallar una malla tetraédrica o triangular a un tamaño o métrica), `discretizeLevelset` (insertar un isovalor de un campo nodal como interfaz conforme), `meshDomain` (mallar un dominio plano desde sus líneas de frontera, con orificios nombrados por un punto dentro de cada uno) y `metricFromHessian` (un campo de métrica desde un Hessiano y un error objetivo; no necesita MMG y también funciona en la build ligera). Escriben una **malla nueva** con la nomenclatura del kernel; use los formularios Remesh y Level-set de arriba cuando la membresía de bloques y SubModelParts debe sobrevivir. Se rechazan por nombre en una instalación sin el artefacto completo. El `move` del kernel necesita la biblioteca ELAS GPL-3.0 de MMG, que no está enlazada, así que no se ofrece. `tetrahedralize` (mismo menú) también usa ahora el artefacto completo: su backend Netgen conserva los triángulos de superficie en lugar de ajustar una frontera octree.

## Qué sobrevive un remallado

- **Los bloques de elementos / conditions / geometrías** conservan sus nombres —cada celda se etiqueta con una referencia MMG que codifica su bloque + membresía de SubModelPart, y la salida se reagrupa desde esas referencias—.
- **Los SubModelParts** se reconstruyen del mismo modo (sus listas de nodos se vuelven la clausura de conectividad de sus celdas supervivientes).
- **Los campos de datos se mapean sobre la malla remallada** —los valores nodales se interpolan baricéntricamente (exacto para campos lineales), los valores elementales/condicionales vienen de la celda fuente contenedora— y el mensaje de resultado nombra qué aterrizó y qué (si algo) se descartó con su motivo. Los ids de nodo y entidad se renumeran frescos.

## Progreso en vivo y cancelación

MMG corre en un **hilo worker**, así que el editor nunca se congela durante un remallado largo. Pulse el **botón ▶ play** del formulario para iniciar: una **barra de carga en línea** justo debajo transmite la salida en vivo de MMG —las fases de análisis y mallado, graduación, y contadores split / collapse / swap— mientras el botón play se vuelve un **botón ■ stop** que cancela la corrida inmediatamente, dejando la malla sin cambios.

Como las operaciones son deterministas, los pasos de remallado guardados en una [receta JSON](/guide/mesh-editing#operation-history) (en inglés) reejecutan MMG exactamente cuando la receta se reproduce, y deshacer es instantáneo (el resultado se instantánea).

## Archivos de solución Medit (`.sol` / `.solb`)

MMG lee y escribe sus métricas de tamaño y level sets como archivos de solución Medit junto a la malla. Abrir un `.mesh` / `.meshb` con un hermano `<stem>.sol` (ASCII) o `<stem>.solb` (binario) adjunta sus valores como campos Nodales (`SOL`, o `SOL_1`, `SOL_2`, …), para que una métrica calculada en otro sitio pueda inspeccionarse antes de un remallado; una discrepancia de conteo de vértices abre la malla sola con una advertencia nombrada, y abrir un `.sol` / `.solb` solitario explica que falta la malla en lugar de una vista vacía. En la exportación, `mesh_convert` con `meditSol: true` escribe los campos Nodales de una salida `.mesh` / `.meshb` como el compañero `<stem>.sol`.

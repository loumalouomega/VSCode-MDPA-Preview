# Informe de exportación y procedencia

> Esta página es una traducción al español de la [versión en inglés](/guide/export-report).

Toda exportación responde una pregunta que la escritura misma no puede: **¿qué llegó realmente al archivo?** Un `.med` conserva grupos con nombre pero los renumera, un `.vtu` conserva campos pero no Properties, un `.stl` conserva solo triángulos. Tras **File ▸ Save / Save As / Export** (y las exportaciones de SubModelPart, piel y malla derivada), la notificación termina con un resumen de una línea y un botón **Show report**.

**Show report** abre un panel gráfico en la vista previa de malla. **Advanced ▸ Export report…** y **Kratos MDPA: Export Report…** reabren el último informe sin otra exportación. Los informes agrupan categorías por estado, listan compañeros y procedencia, y resaltan contradicciones de verificación. Un selector de archivo cambia entre salidas de partición/división; **Copy JSON** y la vista JSON expandible exponen los mismos datos. Un paquete lanzado fuera de una vista previa abre una vista de informe independiente y sin scripts. Los informes describen la última exportación, no el estado sucio actual de la malla.

## Qué dice el informe

El informe lista, para lo que porta la malla exportada, una entrada cada uno para coordenadas de nodos, ids de nodo, conectividad de celdas, ids de Element/Condition/Geometry, nombres y clases de bloque, Properties, restricciones, SubModelParts, cada campo (con su clase y conteo de componentes), dimensiones de campo, variables globales y metadatos fuente. Cada entrada es uno de:

| Estado | Significado |
| --- | --- |
| **retained** | presente en el archivo tal como estaba |
| **transformed** | presente pero cambiado —renumerado, renombrado, aplanado, dividido o reordenado |
| **omitted** | no está en el archivo |
| **unverified** | nada ha establecido cuál de los anteriores aplica |

También registra el archivo fuente, las operaciones de edición aplicadas, el escritor, cualquier archivo compañero, la versión de meshio++ y todo sobre lo que los escritores advirtieron.

## De dónde vienen los estados

Son **medidos, no afirmados**. Cuatro mallas de referencia —hexaedro/cuadrilátero, tetraedro/triángulo, solo tetraedros y solo triángulos— portan ids no base-1, Properties, una restricción, SubModelParts anidados y campos escalares/vectoriales. Las fixtures simpliciales llevan además vectores Elemental y campos Conditional escalares/vectoriales. Cada escritor escribe y relee cada referencia; la tabla está registrada en el repo (`src/parser/exportFidelityTable.ts`) y una prueba falla si una actualización del kernel cambia lo que un escritor conserva. Los mismos viajes de ida y vuelta frescos califican cada afirmación de cada informe.

Una medición habla solo de lo que cubrió. La referencia más estrecha que cubre los tipos de celda de la malla suministra sus afirmaciones; una mezcla de tipos medidos por separado no es prueba de su combinación. La topología no cubierta, los anchos de campo y los viajes de ida y vuelta fallados quedan **unverified**, con un motivo. DOLFIN, TetGen, FreeFem, MFM y Triangle ya tienen casos simpliciales medidos. Triangle escribe solo coordenadas XY con z exactamente cero; una superficie 3D se rechaza en lugar de proyectarse silenciosamente. Las figuras de solo escritura y otras fixtures sin resultado legible quedan unverified.

## Comprobar un informe contra el archivo

Vía MCP, `verify: true` relee el archivo escrito y califica cada afirmación: cada categoría recibe `verified: true` o `false`, y toda afirmación que la relectura contradice se lista bajo `report.unexpected`. Esa es la señal de regresión —a diferencia de un límite ordinario del formato, que la tabla ya declara—. Una afirmación `unverified` la resuelve la relectura en su lugar.

## Procedencia

`kratos.export.provenance` (y el argumento `provenance` de las herramientas de escritura MCP) decide qué se registra en disco:

- **auto** (predeterminado): incrusta fuente, cadena/parámetros de operaciones, herramienta y versión del kernel donde existe un hueco seguro. MDPA nativo usa `//`, OBJ `#`, PLY un comentario de encabezado, VTU/VTP/VTM/PVD un comentario XML (los hijos VTM también lo portan). El VTK heredado usa su título: como máximo 255 bytes, con advertencia al truncar. meshio++ admite incrustar en Abaqus, Exodus y OFF; otros formatos declaran si la incrustación aterrizó. STL no tiene hueco seguro.
- **sidecar**: escribe además `<output>.kratosexport.json` junto al archivo, con el informe completo. Esto preserva la procedencia completa cuando la incrustación no se admite o el título del VTK heredado es demasiado corto. Las series usan un sidecar de colección con sus resúmenes por paso, no un sidecar por fotograma.
- **none**: no agrega procedencia nueva ni sidecar. Los informes siguen apareciendo en la UI y en las respuestas MCP y en los manifiestos de división/lote. Los archivos de serie por copia conservan sus bytes existentes, incluida cualquier procedencia que ya contengan.

Las recetas guardadas (`<stem>.ops.json`) anotan la versión del kernel y la herramienta. **Save problem…** / `problem_pack` incrustan además `kratosprovenance.json` dentro del ZIP: formato/nombre fuente, kernel/herramienta, la receta separada (incluidos parámetros) y tamaños en bytes / hashes SHA-256 de las entradas archivadas. Se incluye un sidecar de exportación fuente existente. Los bytes vírgenes de la malla nunca se reescriben y la receta no se hornea en ellos. El manifiesto enlaza el registro; los lectores antiguos ignoran la clave aditiva. `none` omite el registro nuevo del archivo y la procedencia del manifiesto.

## Headless

`mesh_convert`, `mesh_transform`, `mesh_extract_submodelpart`, `mesh_extract_skin`, `mesh_derive` y la malla de diferencia escrita de `mesh_compare` devuelven el mismo `report`, y aceptan `provenance` y `verify`. `mesh_split` devuelve `reports` completos por archivo en su manifiesto/respuesta, y cada entrada completada de `mesh_batch_transform` persiste su informe (conservado al reanudar). `mesh_capabilities.exportFidelity` versión 2 expone filas de escritor por referencia y la cobertura de referencias, para que un agente pregunte qué conserva un formato *antes* de escribir.

## Series y retículas estructuradas

`mesh_pack_series` y `mesh_resample` devuelven `reports` compactos por paso, nombrando fuente/salida, escritor, compañeros, kernel, advertencias, procedencia y los ids de categoría en cada estado. Las piezas VTU reescritas/remuestreadas usan mediciones del escritor nativo. El VTK XML por copia registra solo retención de bytes, no una verificación semántica no realizada. El XDMF temporal usa un escritor distinto del de una exportación XDMF de malla única, así que su carga queda explícitamente **unverified**. Su alcance de incrustación no está disponible; elija `sidecar` para persistir los informes por paso.

Las retículas `.vti` estructuradas también eluden los escritores no estructurados. Devuelven un informe con las categorías aplicables explícitamente **unverified**, no afirmaciones VTU prestadas. `mesh_derive` con `verify: true` puede resolverlas releyendo la retícula real. Los sidecars contienen el informe final y comprobado cuando se pidió verificación. Los compañeros siguen siendo parte de la salida, no extras opcionales.

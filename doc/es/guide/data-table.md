# Tabla de datos y exportación CSV

> Esta página es una traducción al español de la [versión en inglés](/guide/data-table).

**Advanced ▸ Data table…** muestra cada nodo, elemento, condición o geometría como una fila de valores simples, y exporta el conjunto como **CSV** o **XLSX**.

![La tabla de datos mostrando cada elemento con su bloque y conectividad, una fila seleccionada y resaltada en la vista 3D](https://raw.githubusercontent.com/loumalouomega/VSCode-MDPA-Preview/master/images/data-table.png)

Es la contraparte masiva de [Inspect](./viewer-outline): Inspect responde «¿cuál es el valor en *esta* entidad?» para una cosa en la que hizo clic, y la tabla de datos lo responde para todas a la vez.

## Cuáles son las columnas

| Clase | Columnas |
|---|---|
| **Nodes** | `id`, `x`, `y`, `z`, luego una columna por campo **Nodal** |
| **Elements** / **Conditions** / **Geometries** | `id`, `block`, `nodes` (la conectividad), luego los campos definidos ahí |

Dos casillas cambian la forma:

- **SubModelParts** agrega una columna que lista cada parte a la que pertenece cada fila, separadas por `;` (una ruta de parte ya contiene `/`).
- **Split nodes** convierte la única celda unida `nodes` en `n1`, `n2`, … una columna por ranura de conectividad. Un bloque con un stride más corto rellena con blancos en lugar de desplazar columnas posteriores.

Un **campo vectorial se divide en componentes**: un campo de 3 componentes se vuelve `NAME_X`, `NAME_Y`, `NAME_Z`, y uno más ancho —un Hessiano, digamos— se vuelve `NAME_0` … `NAME_8`.

Un campo que no cubre una fila deja la celda **en blanco**. Eso es deliberado: un `0` sería un número que la malla no porta realmente.

::: tip Las columnas de un campo siguen al dato, no a la etiqueta
Un campo aparece como columna solo cuando una fila de la clase elegida realmente tiene un valor para él. Eso importa porque «las geometrías no tienen campos» no es verdad —una [partición](/guide/mesh-editing#export-partitions) (en inglés) escribe un `PARTITION_INDEX` *Elemental* cuyos ids cubren elementos, conditions y geometries alike, y aparece en las tres tablas—. La misma regla mantiene una tabla libre de columnas permanentemente vacías pertenecientes a alguna otra clase de entidad.
:::

## Encontrar una fila en la malla

Haga clic en una fila y esa entidad se resalta en amarillo en la vista 3D. **Frame** acerca a ella. Esas son dos acciones en lugar de una deliberadamente: recorrer una columna de filas desplazaría de otro modo la cámara a un elemento distinto cada vez que se mueve.

El panel está acoplado a la mitad inferior de la ventana gráfica por el mismo motivo —una tabla que cubriera todo el lienzo ocultaría justo lo que acaba de resaltar— y encuadrar eleva la entidad a la mitad visible en lugar de centrarla tras el panel.

## Mallas grandes

La tabla pagina a 100 000 filas y solo construye siempre las filas que puede verse, así que se abre en una malla de millones de entidades tan rápido como en una pequeña. Use los botones `«  ‹  ›  »` o escriba un número de fila para saltar.

El tamaño de página no es una preferencia de visualización. Una sola región de desplazamiento lo bastante alta para varios millones de filas supera la altura máxima de layout del navegador, más allá de la cual la barra de desplazamiento deja silenciosamente de mapear a filas y el final de la malla se vuelve inalcanzable —un fallo que se ve exactamente como un éxito—. La paginación mantiene cada fila alcanzable a cualquier tamaño de malla.

## Exportar

**CSV** y **XLSX** escriben siempre la **tabla completa**, nunca solo la página que está mirando.

|  | CSV | XLSX |
|---|---|---|
| Límite de tamaño | ninguno (transmitido a disco) | 1 048 576 filas — el propio límite de hoja de Excel |
| Demasiadas filas | — | escribe lo que cabe y le dice cuántas quedaron fuera |
| Mejor para | cualquier cosa grande, o canalizar a un script | abrir directamente en una hoja de cálculo |

Los números se escriben con precisión completa, no a los seis dígitos que muestra el panel. Las coordenadas reciben cuidado particular: se guardan como flotantes de 32 bits, así que una conversión ingenua imprime un `0.1` guardado como `0.10000000149011612` —dígitos fabricados en cada coordenada del archivo—. La exportación escribe el decimal más corto que se lee de vuelta como el mismo flotante en su lugar.

La exportación está también en la Paleta de comandos como **Kratos Mesh: Export Data Table (CSV / XLSX)…**.

## Headless

La misma tabla está disponible para agentes y scripts a través de la herramienta MCP `mesh_export_table` ([MCP](/guide/mcp) (en inglés)), que o bien escribe un archivo `.csv`/`.xlsx` o devuelve una página acotada de filas como JSON. Es la única herramienta MCP que informa *valores* de campo —`mesh_info` informa metadatos de campo, y `mesh_find_entity` responde para un único id—.

## Una advertencia que vale la pena conocer

Kratos da a cada clase de entidad su propio espacio de ids, así que el elemento 1, la condición 1 y la geometría 1 son tres entidades distintas. Un único campo cuyos ids abarcan varias clases resuelve así a una de ellas para un id en colisión. La tabla se comporta exactamente como el panel de campos e Inspect ya lo hacen aquí, que es el punto: una tabla que discrepara con el panel a su lado sería peor que la peculiaridad compartida.

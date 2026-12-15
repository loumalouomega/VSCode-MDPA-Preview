# Balance de flujo

> Esta página es una traducción al español de la [versión en inglés](/guide/flow-balance).

**Advanced ▸ Flow balance…** responde las preguntas cuantitativas de CFD que el panel Field solo puede mostrar: cuánto fluido cruza una entrada o una salida, si las fronteras se balancean, y cuál es la caída de presión entre dos de ellas.

## Secciones

Una **section** es un SubModelPart cuyas Conditions —y las de sus hijos— son la frontera que quiere medir: Conditions de superficie en una malla 3D, Conditions línea en una 2D. Agregue cuantas guste y dé a cada una un nombre (por defecto la ruta de la parte).

## Qué se calcula

Para cada sección:

- **Flux** `∫ u·n dA`, usando el campo vectorial nodal que elija (predeterminado `VELOCITY`).
- **Area** y la **media ponderada por área** de un escalar nodal (predeterminado `PRESSURE`), en las unidades propias de ese campo.
- **Mass flux** `ρ × flux`, solo cuando escribe una densidad explícita. Una densidad nunca se infiere del nombre de un campo.
- **Mean in Pa**, solo cuando escribe una **P density** explícita y el campo es una presión cinemática (`m²/s²`, tal como se lee de un caso OpenFOAM): las medias se informan escaladas por esa densidad. Cualquier otra dimensión —desconocida, ya en Pa, o cualquier otra— informa la conversión como no disponible con el motivo en lugar de reescalar. La P density nunca recurre a la densidad de mass flux, y la referencia manométrica/absoluta solo etiqueta el resultado.

Entre las secciones:

- **Net flux**, la suma con signo. Es cercana a cero cuando las secciones son toda la frontera de un flujo incompresible.
- **Imbalance** `net / max(total inflow, total outflow)`. Sin flujo a través de ninguna sección el denominador es cero y el imbalance se muestra como *n/a* con el motivo, nunca como infinito.
- **Pressure drop** `mean p(From) − mean p(To)` entre dos secciones que elija, como diferencia de un campo en sus propias unidades y su propia referencia manométrica o absoluta. Con una P density y un campo de presión cinemática la caída se informa además en Pa.

## Signo y orientación

**El flujo es positivo hacia fuera del dominio**, así que una entrada lee negativa y una salida positiva.

**Normal** elige cómo se encuentra la normal de cada faceta:

- **Outward from the domain** (predeterminado): la normal se voltea lejos del único Element al que pertenece la faceta. El devanado de una Condition es lo que escribió el mallador y Kratos no exige que mire hacia fuera, así que confiar en él voltearía silenciosamente un signo. Una faceta sin Element adyacente no puede orientarse y se **excluye y se cuenta**; una faceta compartida por dos Elements es interna, no una frontera, y se excluye y se cuenta del mismo modo.
- **As wound in the file**: el orden de nodos de las Conditions decide. Úselo cuando las Conditions no tienen Elements junto a ellas, o para comprobar la orientación propia de una malla.

## Método numérico

Cada faceta se divide en triángulos desde su primera esquina, y cada triángulo aporta la media de sus valores de esquina punteada con su vector de área. Eso es exacto para un campo que varía linealmente sobre un triángulo, y un cuadrilátero alabeado suma los vectores de área propios de sus piezas en lugar de una normal inventada. Solo se leen nodos esquina, así que una faceta cuadrática se integra como su esqueleto lineal —y el panel dice qué bloques fueron así—. Promediar los componentes de velocidad y multiplicar por el área *no* es un flujo, por lo que esto es separado de **Field integrals**. Una velocidad Elemental o Conditional se rechaza por nombre: muévala primero a los nodos con Average field.

## Huecos

Una faceta con una esquina que no porta valor es un hueco: se excluye de esa cantidad y su área se informa como descubierta, nunca leída como cero. Una sección sin facetas cubiertas muestra *n/a*.

## Mallas 2D

Las Conditions línea que acotan Elements de superficie dan `∫ u·n dl` **por unidad de profundidad**. El panel y la respuesta lo dicen; no es un caudal volumétrico.

## Seguir la línea temporal

El balance es para el fotograma en pantalla y se recalcula cuando la línea temporal avanza. **Export CSV** guarda la tabla. **All steps** recorre cada paso de la serie un modelo a la vez (un paso fallido se registra y se omite, y un escaneo puede cancelarse conservando una tabla parcial); elegir una fila salta la vista 3D a ese paso, y **Export series CSV** guarda la tabla por paso. Para todos los pasos a la vez sin el panel, use la herramienta MCP de abajo.

## Desde un agente o un script

El mismo núcleo corre headless como la herramienta MCP `mesh_flow_balance`: `sections`, `velocity`, `pressure`, `density`, `orientation`, `pressureDrop`, `timeStep` para un paso o `allSteps` para recorrer la serie completa (un paso que no se analiza se registra y se omite), y `outputPath` para un `.csv`. Véase [MCP Server](/guide/mcp) (en inglés).

## No incluido

Los monitores de solver en vivo (guardar un valor monitorizado mientras corre una simulación) son un item separado del roadmap. Una conversión de densidad variable también queda fuera: el informe en Pa toma una densidad, como `convertFieldUnits`.

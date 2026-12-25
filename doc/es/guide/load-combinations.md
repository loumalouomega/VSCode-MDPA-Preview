# Combinaciones de casos de carga y envolventes

> Esta página es una traducción al español de la [versión en inglés](/guide/load-combinations).

Los análisis estructurales lineales se resuelven por caso de carga y se juzgan en combinación. **Load combinations & envelopes** (**Advanced ▸ Load combinations & envelopes…**, comando `loadCombine`, MCP `mesh_combine`) permite combinar resultados de múltiples casos de carga o calcular envolventes por entidad sin modificar los archivos de malla subyacentes.

## Combinaciones lineales

Una combinación lineal evalúa $\sum_i f_i \cdot \phi_i$ a través de campos Nodal, Elemental y Conditional coincidentes de múltiples archivos de resultados (o fotogramas temporales específicos). Los huecos (`NaN` o entidades faltantes) se propagan en lugar de tratarse como cero.

La tensión de von Mises no es lineal con la carga, así que se vuelve a calcular a partir del tensor de tensiones combinado (seis o nueve componentes). Un campo de von Mises sin ese tensor, y los campos principales o de Tresca, se omiten y se nombran en el resumen.

### Deslizadores de factor

Después de **Evaluar**, cada término tiene un deslizador. Al arrastrarlo se recombinan los resultados ya cargados y se repinta la vista; el rango de color se mantiene hasta que lo suelta. **Rango del deslizador** fija el factor mínimo y máximo. Los factores elegidos se guardan con la combinación. Si cambia un archivo o un fotograma, hay que **Evaluar** de nuevo.

## Envolventes

Una envolvente evalúa el extremo por entidad (`max`, `min` o `absMax`) a través de una lista de archivos de resultados, fotogramas o combinaciones con nombre. Junto a cada campo envolvente, un campo escalar `<FIELD>_GOVERNING` registra el índice (base 1) de la fuente gobernante en cada entidad.

## Comprobaciones de identidad de malla y linealidad

- **Hash de geometría de malla:** cada resultado fuente se hashea por conteo de nodos, IDs de nodo y coordenadas de nodos. Si alguna fuente tiene una malla distinta, la evaluación se rechaza y se informan ambos hashes.
- **Advertencia de superposición lineal:** cuando un `ProjectParameters.json` hermano o padre declara un `analysis_type` no lineal, se muestra un banner de advertencia junto al resultado recordando que la superposición solo vale para análisis lineales.

## Persistencia y exportación

Las definiciones de combinación y envolvente se guardan en `<stem>.kratosview.json` (claves `combinations` y `envelopes`) y se eliminan de las plantillas de vista reutilizables. En el visor, los campos evaluados son superposiciones de solo visualización; use la herramienta MCP `mesh_combine` para escribir un archivo de malla derivado al disco.

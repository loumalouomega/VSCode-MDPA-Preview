# Tamaño de malla

> Esta página es una traducción al español de la [versión en inglés](/guide/mesh-size).

**Advanced ▸ Mesh Size** calcula el tamaño de malla por nodo y por elemento y abre un panel flotante para inspeccionar la distribución. Funciona en `.mdpa` y en todos los formatos VTK/malla compatibles.

## Qué se mide

- **Nodal size** (`NODAL_H`): una réplica fiel del [`FindNodalHProcess`](https://github.com/KratosMultiphysics/Kratos) de Kratos: para cada nodo, la **distancia mínima a cualquier otro nodo que comparta un elemento**. Para un elemento lineal es la arista incidente más corta; las geometrías de orden superior incluyen sus nodos medios laterales, exactamente como el proceso de Kratos.
- **Element size** (`ELEMENT_H`): la **longitud característica** del elemento, tomada como la media de las longitudes de arista del elemento.

## El panel

- **Colour by**: `None`, `Nodal (NODAL_H)` o `Element (ELEMENT_H)`. Elegir una medida colorea la malla tipo Field (el mismo mapeado de color y leyenda de mapa de colores que la [visualización de campos](/guide/field-visualization) (en inglés)), atenuando la malla base a alámbrico para que el coloreado se lea claramente.
- **Element size distribution**: un gráfico de **caja y bigotes** del tamaño de elemento: la caja abarca Q1–Q3 con la línea de la mediana, los bigotes llegan a las cercas de Tukey (Q1 − 1,5·IQR y Q3 + 1,5·IQR), y puntos marcan los extremos cuando hay valores atípicos más allá de los bigotes.
- **Highlight**: **Smallest** y **Largest** alternan los elementos atípicos estadísticos (IQR) como superposiciones: pequeños en **azul**, grandes en **rojo**. **Frame smallest / largest** acerca la vista 3D a ese grupo.

## Escribir en la malla

Los botones **Write to mesh** (`NODAL_H`, `ELEMENT_H` o `Both`) agregan los campos calculados a la malla como una **operación deshacible**. Una vez escritos:

- aparecen en el desplegable de variables de [visualización de campos](/guide/field-visualization) (en inglés),
- se guardan en el archivo (p. ej. `Begin NodalData NODAL_H`) en **Save / Export**, y sobreviven el viaje por el [archivo de problema](/guide/mesh-editing) (en inglés).

Incluso sin escribirlos, los valores calculados se cachean en el almacén auxiliar del modelo, así que están disponibles para operaciones futuras.

## Exportar

**Export CSV** escribe las dos filas estadísticas de caja-bigotes (nodal, elemento) más las listas de IDs atípicos a un archivo `.csv`. Las listas de más de 100 ids llegan truncadas con un remate `…(+N more)`; las estadísticas mismas son enteras.

## Desde el servidor MCP

El mismo cálculo está expuesto al [servidor MCP](/guide/mcp) (en inglés) como la herramienta `mesh_size`: devuelve las estadísticas de caja-bigotes nodal y de elemento más los ids de elementos más pequeño / más grande atípicos por IQR para cualquier archivo de malla compatible, sin UI de VS Code.

# Análisis de malla y herramientas de regiones

> Esta página es una traducción al español de la [versión en inglés](/guide/mesh-analysis).

La sección **Advanced ▸ Mesh analysis and region tools** responde cuatro preguntas sobre la malla que los demás paneles no pueden calcular por sí solos: cada una necesita el núcleo meshio++, que vive en el host de la extensión en lugar de en la webview. Cada respuesta es de solo lectura: nada aquí edita la malla, escribe un campo ni toca el historial. Lo que parece editable (la fila de álgebra de regiones) es la excepción, y así se indica abajo.

![La sección Mesh analysis and region tools: umbrales de quality-gate, la comparación de Hausdorff, opciones de aristas características, campos de emparejamiento de nodos periódicos y la fila de álgebra de regiones](https://raw.githubusercontent.com/loumalouomega/VSCode-MDPA-Preview/master/images/analysis-tools.png)

## Los cuatro análisis

Cada uno publica una solicitud al host, que la ejecuta en un hilo worker cancelable y publica la respuesta de vuelta. Una solicitud más nueva del mismo tipo supersede a la anterior, y una respuesta que llega tarde —después de que pidió otra cosa, o de que pulsó Cancel— se descarta en lugar de sobrescribir la respuesta más nueva. **Cancel running analysis** detiene de una vez cada corrida en curso de este panel.

### Quality gate

**Check quality** ejecuta una puerta estructurada pasa/falla sobre la malla: dele el mismo tipo de expresión de umbral que entiende el panel [Mesh Quality](./mesh-quality) (por ejemplo `scaled_jacobian >= 0.2`) más cuántas celdas invertidas y degeneradas tolerará (ambas predeterminadas en 0, ambas deben ser enteros). El informe lista cada comprobación con su entidad infractora peor (id de nodo, elemento, condición o geometría), así que una puerta que falla apunta a la celda a mirar en lugar de simplemente decir que no.

### Comparación de superficies

**Compare surfaces** mide la distancia de Hausdorff muestreada entre la malla abierta y un segundo archivo de malla que nombre. `faceSamples` (predeterminado 0) subdivide cada cara para el muestreo; la respuesta da la distancia en ambos sentidos, el peor punto de cada lado y el muestreo que la produjo. No hay gemela headless para esta: `mesh_compare` compara por id de entidad, mientras que esta mide distancia geométrica entre dos superficies que no necesitan compartir numeración alguna.

### Aristas características

**Preview feature edges** recorre la superficie y clasifica sus aristas en cuatro cubos: aristas **feature** marcadas (diedro por encima del ángulo fijado, predeterminado 30°), aristas de **boundary** con una sola cara, aristas **nonManifold** con tres o más, y pares **inconsistent** devanados uno contra otro, cada uno alternable con su casilla. La vista previa dibuja las aristas coincidentes sobre la malla; **Export feature edges** las escribe como una malla derivada mediante el mismo diálogo que las demás exportaciones. El ángulo debe quedar entre 0 y 180 grados.

### Emparejamiento periódico

**Match periodic nodes** empareja cada nodo del **Slave SubModelPart** con su contraparte en el **Master SubModelPart** bajo una transformación afín que usted suministra como JSON: exactamente uno de `matrix` (una afín 4×4 fila-mayor finita, fila inferior `0 0 0 1`), `translate` (tres valores finitos) o `rotate` (un `axis` no nulo, un `angle` en grados, un `center` opcional). El predeterminado `{"translate":[1,0,0]}` empareja un esclavo una unidad a la izquierda de su maestro. Cada nodo esclavo se mapea al marco del maestro y se empareja con su coincidencia más cercana dentro de **Tolerance** (`atol`, predeterminado `1e-8`, nunca negativo); **Require complete pairing** (activado por defecto) rechaza toda la corrida cuando cualquier nodo queda sin emparejar en lugar de devolver un conjunto parcial. La respuesta informa **ids de nodo originales** con el residuo de cada par y el peor residuo global —los números que una condición periódica de solver necesita— además de los ids sin emparejar cuando la corrida podía ser parcial. **Export periodic pairs CSV** escribe exactamente esa tabla (filas `pair`, luego filas `unmatched`, luego el resumen). La misma medición está disponible headless como la herramienta MCP [`mesh_periodic`](/guide/mcp) (en inglés); ninguna de las dos rutas escribe condiciones en la malla ni en el caso, porque la rigidez, el eje y la tolerancia de una condición periódica son elecciones del lado del solver.

### Auto-intersecciones

**Find intersections** (meshio++ 18.0.0) prueba cada par de facetas de una malla de superficie con tests exactos triángulo-triángulo. Deje vacío el *Comparison mesh path* para buscar lugares donde la superficie se encuentra a **sí misma**; nombre un segundo archivo de superficie para encontrar dónde **las dos se interpenetran o se tocan**. La respuesta da el número de pares que se intersectan, pares coplanares y segmentos de intersección; las facetas involucradas se convierten en un conjunto de selección (**Self-intersections**, visible en el [panel Selection](/guide/selection) (en inglés)) y la curva de intersección se dibuja como superposición. Una superficie cerrada y limpia informa «No self-intersections». Una malla con celdas volumétricas se rechaza por nombre: exporte primero su piel. Headless: la herramienta MCP `mesh_intersections`; para escribir la curva como malla lineal use `mesh_derive` con kind `findIntersections`.

## Álgebra de regiones

La fila **union / intersection / difference** es la única edición de esta sección: elija dos SubModelParts (separados por comas) y un nombre, y el resultado aterriza en un **nuevo** SubModelPart: la unión conserva las entidades de ambos, la intersección solo las de ambos, y la diferencia las del primero que el segundo no tiene. A diferencia de cada análisis anterior, esto publica una operación ordinaria deshacible por el mismo historial que la barra lateral [Mesh Modification](/guide/mesh-editing) (en inglés), así que puede deshacerse, ponerse en cola y guardarse a una receta. El menú de organización de SubModelPart ofrece las mismas tres operaciones; véase [Reorganizing the SubModelPart tree](/guide/mesh-editing#reorganizing-the-submodelpart-tree) (en inglés).

## Exportar respuestas

**Export last report** escribe lo último que mostró el panel como un CSV de dos columnas `field,value`: el JSON aplanado de la respuesta, para que nada se pierda en la traducción. El CSV periódico junto a él tiene forma para el solver: una fila por par. Ambos viajan por el mismo diálogo de guardado que los demás paneles, y ambos son exportaciones simples: la malla, su historial y sus guardados quedan intactos.

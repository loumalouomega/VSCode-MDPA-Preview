# Edición de malla e historial

> Esta página es una traducción al español de la [versión en inglés](/guide/mesh-editing).

La vista previa no es de solo lectura: las secciones **Edit** y **Mesh Modification** de la barra lateral aplican operaciones en el lugar a la malla cargada, todas registradas en un **historial de operaciones** deshacible y reproducible. La malla editada es lo que **File ▸ Save / Export** escribe a disco.

## Lineal → Cuadrático

**Convert Linear → Quadratic** (Mesh Modification) inserta nodos medios laterales para elevar cada celda lineal a su contraparte cuadrática («serendipity»):

| Lineal | Cuadrático |
|---|---|
| Triangle2D3 | Triangle2D6 |
| Quadrilateral2D4 | Quadrilateral2D8 |
| Tetrahedra3D4 | Tetrahedra3D10 |
| Hexahedra3D8 | Hexahedra3D20 |
| Prism3D6 (cuña) | Prism3D15 |
| Pyramid3D5 | Pyramid3D13 |
| Line2 | Line3 |

![Lineal→Cuadrático: los nuevos nodos medios laterales mostrados como superposición semitransparente](https://raw.githubusercontent.com/loumalouomega/VSCode-MDPA-Preview/master/images/meshmod-quadratic.png)

Las celdas adyacentes que comparten una arista reciben un único nodo medio lateral **soldado**, los campos nodales se interpolan en los nodos nuevos, y los SubModelParts se extienden con los nodos medios de sus aristas completamente encerradas. Las celdas que ya son cuadráticas o no tienen contraparte cuadrática quedan intactas. Los nuevos nodos medios se dibujan como una superposición semitransparente **Quadratic mid-nodes** (una fila alternable del esquema), para que pueda ver exactamente qué se agregó.

Marque antes **curve the edges of round faces** y los nodos nuevos de cilindros, esferas y arcos circulares irán a la superficie redonda en lugar del centro de la arista recta. Ocho elementos alrededor de un círculo cubren entonces el 99,9 % de su área en lugar del 90 %. En un cilindro grueso a presión con 16 elementos alrededor, el error del desplazamiento interior bajó del 2 % al 0,05 %. Una arista que doblaría su celda queda recta, igual que las aristas de las pirámides; el mensaje las cuenta. Si indica muchas, refine primero: una pared con un lado curvo y el otro recto tiene un espesor incorrecto, lo que puede ser peor que dejar ambos rectos.

Para remallado basado en MMG y división por level set, véase [Remallado MMG y división por level set](./mmg-remeshing).

## Transformar solo una parte de la malla

Scale, Translate y Rotate tienen cada uno un selector **part** (predeterminado *whole mesh*). Elija un SubModelPart y solo sus nodos se mueven — los nodos listados de la parte más los nodos de sus elementos, conditions y geometrías, incluidas partes hijas—. Las celdas compartidas con el resto de la malla se estiran, y el mensaje de resultado lo dice. A través de MCP y la línea de comandos, pase `part`, p. ej. `translate dz=5 part=Base`.

## Operaciones adicionales de malla

![La barra lateral Mesh Modification organizada en seis subcategorías — Element order & topology (expandida, con Refine abierto), Remeshing (MMG), Smoothing & renumbering, Selection & combination, Fields, y Sphere elements](https://raw.githubusercontent.com/loumalouomega/VSCode-MDPA-Preview/master/images/mesh-operations.png)

La sección Mesh Modification también expone el [meshio++](https://www.npmjs.com/package/@meshioplusplus/wasm) incluido de la extensión como un *oráculo* —calcula algo (coordenadas movidas, una permutación de nodos, una etiqueta por celda) que se aplica sobre su propia malla, para que SubModelParts, ids y asignaciones de material nunca se pierdan como perdería un viaje de ida y vuelta crudo por meshio++—, más varias operaciones implementadas nativamente. Estas, junto con Convert Linear → Quadratic, Remesh (MMG), Level-set split (MMG) y Set element radius, se agrupan en seis subcategorías colapsables — **Element order & topology**, **Remeshing (MMG)**, **Smoothing & renumbering**, **Selection & combination**, **Fields**, y **Sphere elements** — para que la sección se lea como una lista corta de categorías en lugar de una lista plana larga de formularios:

Smooth, Reorder, Partition y Merge mesh corren asíncronamente —la misma barra de progreso en línea y botón de cancelar play/stop que las operaciones MMG—. El resto aplica instantáneamente. Cada una de estas se une al mismo historial de operaciones deshacible y receta JSON que las operaciones de arriba, y es alcanzable desde la herramienta `mesh_transform` en el [servidor MCP](./mcp), igual que toda otra operación de malla, para scripting.

::: tip Leer las capturas de abajo
Donde una operación cambia geometría o topología, la captura pone la malla **antes** de ella (azul, izquierda) junto al **resultado** (naranja, derecha) en una vista, con el formulario propio de la operación abierto en la barra lateral mostrando los parámetros exactos que lo produjeron. Donde en su lugar produce un **campo**, la captura colorea el resultado por esa nueva variable a través del [panel Field](./field-visualization).
:::

### Orden de elementos y topología

#### Refine

![Refine: un bloque 2×2×2 de hexaedros a la izquierda, el mismo bloque tras un nivel de subdivisión uniforme a 4×4×4 a la derecha, con el formulario Refine mostrando levels = 1](https://raw.githubusercontent.com/loumalouomega/VSCode-MDPA-Preview/master/images/op-refine.png)

Triángulos/cuadriláteros/tetraedros/hexaedros/cuñas se dividen en 4 u 8 hijos, las líneas en 2, hasta 4 niveles. Las aristas y caras compartidas reciben un único nodo nuevo, los campos nodales se interpolan exactamente en los nodos nuevos, y los campos elementales/condicionales y la membresía de SubModelPart se extienden a los hijos. Los 8 elementos de arriba se vuelven 64; un segundo nivel lo haría 512, por lo que el conteo de niveles está acotado.

**Where** elige qué se refina:

- **whole mesh**: el comportamiento uniforme de arriba, sin cambios.
- **marked by a field**: solo las celdas cuyo campo por celda pasa una comparación. Por defecto `ERROR_MARKED > 0.5`, que es exactamente lo que escribe [Error estimate](#error-estimate), así que *estimar el error, luego refinar donde está* no necesita paso extra. Cualquier campo por celda funciona: `ERROR_INDICATOR > 0.01` es igual de válido, y no necesita política de marcado alguna.
- **a SubModelPart**: esa parte y su subárbol entero. «Refinar la capa límite» sin tocar el resto.

Refinar solo parte de una malla deja **nodos colgantes**: nodos en medio de una arista o cara de un vecino. Se resuelven por usted, de una de dos formas.

- **Triángulos y tetraedros:** un vecino que hereda una arista refinada recibe la división parcial más pequeña que mantiene la malla conforme, y esa división se extiende hasta que no queda nada colgando.
- **Hexaedros, cuadriláteros y cuñas:** los vecinos quedan enteros y cada nodo colgante se ata a las esquinas que lo rodean, de modo que las sigue. Las ataduras son filas `LinearMasterSlaveConstraint` en un SubModelPart llamado **HangingNodes**. Los vecinos nunca difieren en más de un nivel; donde lo harían, también se divide el más grueso.

El mensaje dice cuántas celdas se dividieron además de las elegidas y cuántos nodos están atados. Las ataduras siguen siendo correctas al refinar de nuevo y desaparecen donde el otro lado alcanza el mismo nivel. Generate ata lo que el caso resuelve, así que no hay que elegir variables.

Una viga en voladizo de 80 hexaedros muestra la ganancia. Refinada en los 3 m junto al empotramiento tiene 248 celdas y la misma tensión de flexión cerca de él que la malla refinada por completo, de 640. Refinada en 7 de sus 10 m tiene 472 celdas y una flecha que difiere menos de un 0,1 %.

::: warning No todos los análisis admiten nodos atados
Generate los acepta en análisis estáticos, dinámicos implícitos y de autovalores de sólidos, y en conducción de calor, donde un campo lineal sale exacto en Kratos. Rechaza flujo, láminas, pandeo, dinámica explícita y los demás tipos de caso, con el motivo. Para esos, refine la malla completa o ejecute antes [Simplexify](#simplexify). Las pirámides y las celdas cuadráticas no se pueden dividir, así que una selección que las toque se rechaza.
:::

Los triángulos y tetraedros que tomaron una división *parcial* son transicionales, y dividir una parcialmente repetidamente es lo que degrada la calidad de elemento. Se marcan, y un refine posterior las divide por completo en su lugar —así que un bucle estimar → refinar → estimar → refinar permanece bien formado sin que usted rastree nada—.

##### Mantener redondas las caras redondas

![El mismo tubo de ocho lados refinado dos veces: a la izquierda sigue siendo un polígono, a la derecha sus caras son redondas](https://raw.githubusercontent.com/loumalouomega/VSCode-MDPA-Preview/master/images/op-refine-round.png)

Refinar coloca nodos nuevos en el centro de aristas rectas, así que un cilindro dibujado con ocho lados conserva ocho lados, y el 90 % de su volumen, por fina que sea la malla. **New nodes** indica dónde van los nodos nuevos del contorno:

- **stay on straight edges** — el valor predeterminado.
- **follow round faces** — encuentra todos los cilindros y esferas del contorno y lleva a ellos los nodos nuevos. Dos niveles convierten los ocho lados en 32, el 99,4 % del volumen. En una malla plana encuentra los arcos circulares del borde.
- **follow a part's round face** — lo mismo para un SubModelPart. Una parte que no es ni cilindro ni esfera se rechaza, con la distancia a la forma más próxima.
- **follow a surface file** — para cualquier otra forma: una malla más fina de la misma pieza o un archivo CAD. Indique también **round part**, o deje **whole boundary**. Un archivo que no pasa por sus nodos se rechaza con la distancia mayor.

Los nodos originales nunca se mueven. Una cara plana junto a una redonda sigue plana, y una arista compartida por dos superficies queda en ambas. Si una capa de celdas es más delgada que el abombamiento, los nodos nuevos del interior se mueven con él. Un movimiento que aun así doblaría una celda se reduce, y el mensaje cuenta los nodos que se quedaron cortos.

::: tip Cuál usar
Prefiera **follow round faces** para agujeros, ejes y bolas: usa la forma exacta. Un archivo CAD se sigue como los triángulos con que se lee, unos 60 por círculo, así que sirve para conos, redondeos y caras libres. Refine con redondeo desde la malla gruesa: una malla ya refinada con aristas rectas tiene lados planos y no se puede encontrar ninguna cara redonda.
:::

#### Insert crack

Pone una grieta plana en una malla terminada, para calcular una pieza con un defecto. Elija una **elipse o círculo**, un **rectángulo** o una **grieta de borde** de frente recto, y colóquela con su centro, normal y dirección. La grieta se dibuja en naranja sobre la pieza en alambre mientras el formulario está abierto.

![Insert crack: el formulario y el contorno de una grieta elíptica dentro de un bloque](https://raw.githubusercontent.com/loumalouomega/VSCode-MDPA-Preview/master/images/insert-crack.png)

**a** y **b** son semilongitudes a lo largo de la dirección y en transversal. Una elipse centrada en la superficie da una grieta superficial. En una grieta de borde, la dirección es hacia donde crecería, y todo lo que queda detrás del frente está agrietado. **Element size** es el tamaño en el frente, que se mantiene hasta la distancia **within** y crece a partir de ella.

Los elementos se refinan alrededor del frente y se cortan a lo largo de la grieta, y sus nodos se duplican salvo en el frente. La pieza conserva su volumen, y los SubModelParts, condiciones y campos la siguen. Una parte nueva llamada **Crack** contiene **Upper** y **Lower**, las dos caras con condiciones listas para una presión, y **Front**, sus nodos en orden.

Solo tetraedros lineales: ejecute antes **Simplexify** o **Quadratic → Linear**. Se rechaza una grieta que no toca la pieza, está en su superficie o la corta en dos, y también la que tiene un frente que sale de la pieza en más de dos puntos.

**Precisión.** Con una grieta circular a tracción, la apertura en el centro queda un 7 % por debajo del valor exacto con diez elementos lineales en el radio, un 3 % con veinte y un 1 % con diez cuadráticos. Ejecute **Linear → Quadratic** después de insertar la grieta para el mejor resultado. Una capa de hexaedros alrededor del frente sería aún más precisa, pero necesita una malla hecha para ello. [Intensidad de tensiones](./stress-intensity.md) compara el resultado con la tenacidad del material.

#### Cuadrático → Lineal

![Cuadrático → Lineal: un bloque hexaédrico cuadrático con sus nodos medios laterales etiquetados a la izquierda, el mismo bloque reducido solo a nodos esquina a la derecha](https://raw.githubusercontent.com/loumalouomega/VSCode-MDPA-Preview/master/images/op-linearize.png)

El inverso de Convert Linear → Quadratic: descarta los nodos medios laterales y restaura el tipo de celda lineal subyacente (Tetrahedra3D10 → Tetrahedra3D4, Hexahedra3D20 → Hexahedra3D8, …), luego elimina lo que quede sin referenciar. Con **Node IDs** activado la diferencia es literal —las mismas 8 celdas, 81 nodos antes y 27 después—.

#### Simplexify

![Simplexify: un bloque de hexaedros a la izquierda, el mismo volumen descompuesto en tetraedros a la derecha, mostrado en alámbrico](https://raw.githubusercontent.com/loumalouomega/VSCode-MDPA-Preview/master/images/op-simplexify.png)

Convierte celdas no simples a simples: hexaedros → 6 tetraedros, cuñas → 3, pirámides → 2, cuadriláteros → 2 triángulos. El primer hijo conserva el id del padre y sus hermanos reciben ids frescos, con campos elementales/condicionales y membresía de SubModelPart replicados a cada uno. Una malla que ya es toda simple es una no-operación.

#### Teselar celdas curvas

Reemplaza cada celda **curva** —triángulos de 6 nodos, cuadriláteros de 8 y 9 nodos, tetraedros de 10 nodos y hexaedros de 27 nodos— con triángulos o tetraedros lineales rectos, como un único paso deshacible (meshio++ 16.42.0). Cada celda se muestrea en una retícula de referencia y se mapea a través de sus propias funciones de forma, así que el cúmulo de hijos sigue la curvatura del elemento en lugar del esqueleto recto que dibuja el visor. Las demás celdas (incluidos hexaedros de 20 nodos, cuñas de 15 nodos y pirámides de 13 nodos) pasan sin cambios, y una malla sin celda curva es una no-operación que dice por qué.

**levels** (0–5, predeterminado 2) es el número de divisiones por eje para cuadriláteros y hexaedros y el número de divisiones recursivas para triángulos y tetraedros (`2^levels` por arista), así que los tetraedros se multiplican por `8^levels`; una petición que excedería 5 millones de celdas se rechaza antes de correr. El primer hijo conserva el id de su padre y sus hermanos toman ids frescos; cada hijo conserva la propiedad de su padre, la membresía de SubModelPart y los valores de campo de elemento; los campos Nodales se interpolan sobre los nodos nuevos; y los bloques se renombran a tipos Kratos reales (`Element3D4N`, `SurfaceCondition3D3N`). El mensaje informa los conteos de celdas y nodos antes y después y si la teselación es conforme. Línea de comandos: `tessellate levels=2`; MCP: `{"op":"tessellate","levels":2}` en `mesh_transform`.

#### Repair surface

Repara una malla de **superficie** (triángulos y cuadriláteros) en el lugar, a través del `repair` de meshio++, como un único paso deshacible. Cada arreglo tiene su propio interruptor:

- **fix winding** hace que las caras vecinas coincidan, para que ninguna cara esté devanada contra la de al lado;
- **orient outward** apunta las normales de cada componente *cerrado* hacia fuera de él (no infiere cavidades anidadas —una lámina interior se orienta como cualquier otra—);
- **fill holes** triangula cada orificio acotado con como máximo **max hole edges** aristas de borde y deja los mayores abiertos, informando cuántos;
- **split non-manifold vertices** separa dos abanicos de caras que se tocan en un único punto, para que cada abanico posea su propio nodo (las *aristas* no-manifold, donde se encuentran tres o más caras, se cuentan pero nunca se dividen);
- **weld** fusiona primero puntos más cercanos que la tolerancia (0 deja los puntos en paz).

Las entidades que la reparación no toca conservan sus ids, clases, ids de propiedad, SubModelParts y valores de campo. Las caras que crea tienen una política explícita en lugar de accidental: se unen al bloque fuente del mismo tipo de celda —para que el bloque conserve un nombre de tipo Kratos real—, se listan en un nuevo SubModelPart **`Repair_Fill`** (con sufijo `_2`… si ese nombre está tomado), toman el id de propiedad más común de ese bloque, y no portan **ningún** valor de campo elemental o condicional (un hueco, nunca `0`); los campos nodales alcanzan el nuevo punto central del orificio como la media del borde del orificio. El mensaje de resultado informa los conteos de frontera / no-manifold / pares inconsistentes antes y después, qué se corrigió, y cualquier orificio o componente que no pudo manejar. Una malla con celdas volumétricas se rechaza por nombre —use **File ▸ Export skin…** para obtener su frontera y repararla—.

Para ver los defectos antes de reparar, active **Advanced ▸ [Face normals](./face-normals)**: los bordes de orificio se perfilan en naranja y las aristas no-manifold en violeta, junto a las caras rojas devanadas-contra-un-vecino. `mesh_quality` informa las mismas aristas como pares de ids de nodo.

#### Mallado de superficie y volumen (meshio++)

Tres elecciones más de mallado se sientan junto a [MMG](./mmg-remeshing). Cada una se adopta **en el lugar** como un único paso deshacible, y los nombres dicen lo que hacen porque son operaciones genuinamente distintas:

- **Remesh surface (redistribute)**: *redistribución de superficie* (agrupamiento ACVD): una triangulación nueva de la misma superficie con exactamente los **vértices** que pida (en blanco = la mitad del conteo actual). La **métrica** es `isotropic`, `quadric` (consciente de curvatura) o `anisotropic` (con un **max stretch**), con una **gradation** opcional, y la frontera de una superficie abierta se fija por defecto. Solo superficies triangulares.
- **Generate volume mesh (retetrahedralize)**: una malla tetraédrica del volumen encerrado por una superficie triangular **cerrada** (o de un volumen existente), cortada desde una retícula del **cell size** dado con los vértices de frontera **deformados** sobre la superficie. *No* es un mallador de calidad garantizada, y lo dice: el mensaje informa la desviación de frontera, cuántos vértices se deformaron y tetraedros candidatos rechazados, y cualquier arista no-manifold en el resultado (una deformación de 0 da una frontera exactamente estanca de calidad menor). Una petición que necesitaría más de 2·10⁷ celdas de retícula se rechaza antes de que empiece cualquier trabajo.
- **Optimize tetrahedra (fixed nodes)**: *optimización de conjunto de conectividad fija*: volteos de caras 2-3 / 3-2 y reubicación de vértices interiores, sin agregar ni eliminar ningún nodo. Cada Element debe ser un tetraedro lineal.

**Qué identidad reciben las celdas nuevas.** meshio++ descarta todos los datos de celda y regiones para estas operaciones, así que una celda producida llega sin nada —esta extensión le da una política explícita en lugar de dejarlo al azar—. *Optimize* conserva el conjunto de nodos, así que un tetraedro que no tocó se reconoce por su **conjunto de nodos** y **conserva su id de entidad, bloque, propiedad, SubModelParts y valores de campo de elemento**; solo un tetraedro cambiado por un volteo toma un id fresco. *Remesh de superficie* y *malla volumétrica* crean cada nodo y celda de nuevo, así que cada celda nueva **hereda bloque, propiedad, membresía de SubModelPart y valores de campo de elemento de la celda original MÁS CERCANA** (por centroide, con un id fresco) —una frontera de parte que corre a través de un parche remallado se resuelve a la nueva resolución, y el mensaje dice cuántas celdas tomaron esta ruta—. Desde una superficie desnuda, *volume mesh* escribe los tetraedros como un bloque nuevo `Element3D4N` y, con **keep boundary as Conditions**, las caras de frontera del volumen como Conditions que heredan la propiedad y partes de la superficie de entrada —así que las partes sobre la superficie sobreviven como conditions de frontera—. Los campos nodales cruzan por búsqueda de cara contenedora en la superficie original; las restricciones se descartan donde cada nodo es nuevo.

Cada resultado informa lo que le importa a un solver: conteos de elementos, el ángulo más pequeño antes y después, manifoldness, y —para los dos que mueven la superficie— la **desviación** de los nodos nuevos desde la superficie original (máxima y media, y máxima como cuota de la diagonal de la caja envolvente). La subdivisión y la aglomeración poliédrica deliberadamente no se ofrecen: producen celdas poliédricas que esta extensión solo puede descomponer de vuelta en tetraedros, así que no hay flujo de trabajo que completarían. (Un poliedro *leído de un archivo* es distinto: exportarlo a MED, CGNS, Exodus, EnSight u OpenFOAM lo pliega de vuelta en un bloque poliédrico real, y leerlo devuelve las mismas caras —los tetraedros descompuestos y el canal lateral que recuerda las caras originales son solo internos—).

### Suavizado y renumeración

#### Smooth

![Smooth: una lámina cuadrilátera dentada y desplazada aleatoriamente a la izquierda, la misma lámina relajada a una superficie suave a la derecha, con el formulario Smooth mostrando method = taubin y 20 iteraciones](https://raw.githubusercontent.com/loumalouomega/VSCode-MDPA-Preview/master/images/op-smooth.png)

Suavizado de malla Taubin (el predeterminado —alterna una pasada de encogimiento y una de anti-encogimiento, para que una superficie cerrada conserve su volumen) o Laplaciano. Los nodos de frontera y las aristas de rasgos afilados se fijan por defecto, y un movimiento que invertiría una celda se rechaza por defecto (`guard inversion`). **Solo cambian las coordenadas** —el conteo de nodos, la conectividad, los SubModelParts y cada campo pasan intactos, que es lo que hace seguro aplicarlo a una malla sobre la que ya preparó un caso—.

Un tercer método, **ODT** (triangulación óptima de Delaunay), apunta a un objetivo distinto. Taubin y Laplaciano suavizan una *superficie*; ODT mueve cada vértice interior libre a la media ponderada por volumen de los circuncentros de sus tetraedros incidentes, lo que eleva la **calidad de elemento** —es el que hay que alcanzar antes de un cálculo en lugar de por apariencia—. Es **solo para tetraedros**, y lo dice por nombre en lugar de no hacer nada silenciosamente si la malla contiene cualquier otra cosa.

#### Shrinkwrap

Proyecta los nodos de la malla sobre una **superficie triangular** objetivo —una exploración, una lámina CAD, la frontera de un cálculo grueso— a través del `shrinkwrap` de meshio++. El objetivo se nombra de tres maneras: un **archivo**, un **SubModelPart** de esta misma malla, o la **piel exterior** propia de la malla. Cada nodo se mueve *una vez*: `x' = x + blend × (p + offset·n − x)`, con `p` el punto más cercano sobre el objetivo y `n` la normal allí (en una arista o vértice, la pseudonormal del rasgo, para que un desplazamiento permanezca sobre la superficie desplazada redondeada). Esto es una **proyección, no un ajuste iterativo ni libre de colisiones**.

- **offset** se separa a lo largo de la normal (lo negativo va al otro lado). Un objetivo que no está cerrado no tiene un «fuera» consistente, así que un desplazamiento no cero cerca de sus defectos puede aterrizar en lados distintos —el mensaje lo dice—.
- **max dist** deja en su sitio los nodos más lejos que esto y los cuenta; **blend** no está acotado, así que por encima de 1 se sobrepasa y 0,5 va a mitad de camino.
- **move only** restringe el movimiento a un SubModelPart (y su subárbol); **keep fixed** retiene los nodos de otro exactamente donde están (byte-idénticos, no meramente cercanos).
- **write distance field** agrega `SHRINKWRAP_DISTANCE`, la distancia de cada nodo al objetivo *antes* del movimiento, indefinida donde un nodo no fue consultado.

Solo cambian las coordenadas: bloques, ids, SubModelParts, Properties y cada campo sobreviven intactos. Como no hay guarda de inversión, el mensaje de resultado cuenta las **celdas volumétricas invertidas** y las **celdas de superficie plegadas** por el movimiento, para que una mala proyección se informe en lugar de encontrarla el solver.

#### Project onto CAD

Mueve los nodos de una **malla de superficie etiquetada CAD** de vuelta sobre el B-rep del que vino, a través del `projectToCad` de meshio++ (17.23.0). La malla debe portar el campo de un componente `CAD_FACE` que nombra la cara CAD de cada celda de superficie (y opcionalmente `CAD_EDGE` para líneas) —**Mesh CAD faces…** escribe ambos, así que el bucle intencionado es: mallar el CAD, editar o suavizar la superficie, luego proyectarla de vuelta—. Elija el **archivo CAD** (un `.cad.json`, o un archivo STEP/IGES en la build completa); cambie los nombres de campo si sus etiquetas se llaman de otro modo.

- **max dist** deja en su sitio los nodos más lejos que esto del CAD y los cuenta.
- **move only** / **keep fixed** restringen o retienen nodos por SubModelPart, exactamente como en Shrinkwrap (los nodos retenidos son byte-idénticos).

Solo cambian las coordenadas; ids, SubModelParts y campos sobreviven. Una proyección elimina el desplazamiento **normal** al CAD, así que un nodo empujado a lo largo de la superficie permanece donde se deslizó. El mensaje cuenta nodos puestos en aristas y esquinas, nodos demasiado lejos, ambiguos o fallidos, nodos que aterrizaron fuera de los bucles de recorte de su cara (con los primeros ids) y cualquier celda que el movimiento plegó. Una malla sin campo `CAD_FACE`, o un archivo sin B-rep, se rechaza con el motivo. Las etiquetas no sobreviven una operación que renumera o remalla la superficie, así que proyecte justo tras una edición que conserva ids. La misma op es `projectToCad` en `mesh_transform` y en la línea de comandos.

#### Deformación Sobolev

Mueve los nodos por un campo de desplazamiento crudo tras suavizarlo a través de los operadores de elementos finitos propios de la malla — `(M + ℓ²K) u = M d`, un filtro paso-bajo de Poisson apantallado cuya longitud de onda de corte es la **escala de longitud** ℓ—. Es lo que convierte un desplazamiento por nodo dentado (un gradiente de forma, mediciones dispersas, la salida cruda de un modelo) en uno que una malla puede seguir sin enmarañarse; las longitudes de onda cortas se suprimen, las largas pasan casi intactas, y una escala de longitud de 0 aplica el desplazamiento sin filtrar. A diferencia de **Smooth**, que mejora la forma de una malla y no sabe nada de un campo, esto filtra un desplazamiento que usted ya tiene y luego lo aplica.

Elija un campo **nodal** de 2 o 3 componentes como desplazamiento. **pin part** retiene los nodos de un SubModelPart exactamente en su sitio y **pin boundary** fija cada nodo sobre una cara de frontera; nada se fija por defecto, así que una frontera sin fijar es libre y un **desplazamiento constante se preserva exactamente**, en cero iteraciones. La dimensión superior de la malla debe ser **líneas, triángulos o tetraedros lineales** —cuadriláteros, hexaedros y celdas cuadráticas se rechazan por nombre, apuntando a Simplexify o Cuadrático → Lineal—. Si el tope de iteraciones se alcanza primero, el **último iterado se conserva** y el mensaje dice que la solución no convergió (suba el tope o baje la escala de longitud); un nodo que el campo no cubre se mueve 0 y se cuenta, y el mensaje informa cualquier celda que el movimiento invirtió.

#### Apply displacement

Mueve cada nodo por **escala × un campo vectorial Nodal que usted elija** —la forma deformada como la siguiente malla—. Alcáncelo tras un cálculo cuyo campo de desplazamiento quiere conservar: una pieza conformada, una comprobación de recuperación elástica, o una geometría pre-tensionada para una corrida de seguimiento. A diferencia de la **deformación Sobolev**, no hay suavizado ni solución —el campo aterriza sobre los nodos exactamente como está escrito, multiplicado por la escala que usted fije—. Solo cambian las coordenadas: ids, bloques, SubModelParts y cada campo sobreviven intactos, exactamente como un traslado. Un nodo que el campo no cubre es un **rechazo que nombra el conteo**, nunca un cero silencioso que plegaría la malla donde falta el campo, y cualquier celda que el movimiento invierte o pliega se informa con la misma comprobación que usan las ops de deformación. La misma op es `applyDisplacement` en `mesh_transform` y en la línea de comandos (`applyDisplacement variable=DISPLACEMENT scale=1`).

#### Reorder

![Reorder: un bloque hexaédrico con etiquetas de ids de nodo mostradas tras renumeración RCM, con el formulario Reorder mostrando method = bandwidth (RCM)](https://raw.githubusercontent.com/loumalouomega/VSCode-MDPA-Preview/master/images/op-reorder.png)

Reordena nodos para reducción de ancho de banda **RCM**, o a lo largo de una curva de llenado de espacio **Morton** / **Hilbert** para localidad de caché. Esta es la única operación sin nada que ver en la geometría —es una permutación pura, así que la captura activa **Node IDs**, ya que el orden es precisamente lo que cambió—. Las coordenadas, las celdas, los SubModelParts y los campos son todos la misma malla, solo reordenada; el rédito está en cómo ensambla una matriz dispersa de un solver.

Lo que cambia es el **orden de almacenamiento** —qué nodo se escribe primero, segundo, tercero— y *no* los ids: cada nodo conserva su propio id y sus propias coordenadas. Esa es exactamente la razón de que los SubModelParts y campos pasen intactos, ya que se refieren a entidades por id y nunca por posición. Si quiere que los propios ids cambien, eso es **Renumber**, abajo, y ejecutar Reorder y luego Renumber da una renumeración RCM completa.

#### Renumber

![Renumber: un bloque hexaédrico recortado con etiquetas de ids de nodo mostrando una corrida 1–84 sin huecos, y el formulario Renumber mostrando ids = nodes + entities, desde 1](https://raw.githubusercontent.com/loumalouomega/VSCode-MDPA-Preview/master/images/op-renumber.png)

Compacta ids en una corrida sin huecos que empieza en 1, en el orden en que la malla ya los guarda. Es la limpieza natural tras un **Crop**, un **Merge mesh** o un **Remove orphan nodes**, cada uno de los cuales deja huecos atrás: el nodo 5, el nodo 11, el nodo 40 se vuelven nodo 1, nodo 2, nodo 3, con la conectividad, la membresía de SubModelPart y cada registro de campo siguiendo a sus ids automáticamente.

Elements, Conditions y Geometries se numeran cada uno **independientemente**, que es lo que Kratos significa —una malla con `Element 1` y `Condition 1` lado a lado es correcta, no una colisión—. Puede acotar la operación solo a los nodos o solo a las entidades, y empezar la corrida en otro sitio que no 1.

Las restricciones también se renumeran —son un cuarto espacio de ids, y las columnas de nodo master y slave de una restricción siguen a los nodos igual que la conectividad—. Una restricción cuyo nodo no sobrevivió se descarta en lugar de dejarse apuntando a la nada, y la operación dice cuántas fueron.

Dos cosas se dejan deliberadamente en paz, porque renumerarlas sería una adivinanza en lugar de un reetiquetado:

- **Las coordenadas.** Renumber cambia etiquetas, Reorder cambia posiciones.
- **Los ids de propiedad** en celdas —esos indexan los bloques `Properties`, un espacio de ids separado con sus propios valores (analizados e informados, pero nunca reetiquetados por esta operación)—.

Los ids de restricción también se dejan donde están en los dos casos en que seguirlos haría daño: cuando el archivo lista ids de restricción pero no declara ningún bloque `Begin Constraints` que los defina, y cuando una fila de restricción está en una forma que esta extensión no pudo leer. Ambos se informan en lugar de pasarse por alto.

#### Partition

![Partition: un bloque hexaédrico coloreado en cuatro dominios contiguos por el campo PARTITION_INDEX, con el panel Field mostrando PARTITION_INDEX y el formulario Partition mostrando 4 parts](https://raw.githubusercontent.com/loumalouomega/VSCode-MDPA-Preview/master/images/op-partition.png)

Descomposición de dominio en *N* partes, adjunta como un campo Elemental `PARTITION_INDEX` real de Kratos (así que se exporta, y Kratos puede leerlo) y opcionalmente creada también como un SubModelPart por parte. Colorear por ese campo a través del panel Field es cómo comprueba el resultado, como arriba. Dos métodos: **curve** (predeterminado) es un corte de curva de llenado de espacio de Hilbert, balanceado dentro de una celda con buena localidad pero sin minimización de corte de aristas —bien para previsualizar una descomposición y para una corrida rápida—; **KaHIP** minimiza el corte de aristas entre partes (en una retícula triangular 40×40 cortó 40–47 % menos aristas que la curva para 3 o 7 partes) al precio de un pequeño imbalance de unos pocos porcentajes. KaHIP vive en el artefacto *completo* de meshio++ distribuido con la extensión, que se carga solo para esa llamada. El mensaje de resultado nombra el método que corrió.

#### Mark connected components

Escribe el **índice de componente conexo** de cada Element como un campo Elemental (`COMPONENT_INDEX`, `0` = el cuerpo mayor, empates rotos determinísticamente): los elementos que comparten un nodo están conectados, y las Conditions no conectan cuerpos, así que dos cuerpos que una condición de contacto alcanza a través siguen siendo dos. Un único cuerpo es una no-operación que lo dice. El mensaje lista los elementos por componente, marca **fragmentos aislados** —componentes bajo una fracción (predeterminada 1 %) del mayor, que normalmente son escombros en lugar de cuerpos— y cuenta los nodos sueltos que ningún elemento usa. Coloree por el campo para ver los cuerpos, luego [Split mesh](#split-mesh) para escribir cada uno. Alcanzable como la op `markComponents`.

### Selección y combinación

#### Crop

![Crop: un bloque hexaédrico 8×8×4 reducido a la mitad de sus celdas que caen dentro de la caja envolvente, con el formulario Crop mostrando el mín y máx de la caja](https://raw.githubusercontent.com/loumalouomega/VSCode-MDPA-Preview/master/images/op-crop.png)

Conserva solo las celdas dentro de una caja envolvente o a un lado de un plano, requiriendo o bien **todos** los nodos de una celda para que califiquen o **alguno** de ellos; cualquier cosa que quede sin referenciar después se elimina. Los SubModelParts se estrechan a los supervivientes en lugar de desaparecer. Arriba, una caja que corta en x = 4,5 conserva la mitad del bloque.

Elige conservar **recortar, con las caras del corte como parte** para sacar una región y verla de cerca (`cutOut`). Se conserva entero cada elemento que toca la caja o el plano, con los apoyos, las cargas y los SubModelParts que lleva. Las caras por donde se cortó la malla pasan a ser condiciones en el SubModelPart **Cut**. El mensaje enumera las partes que perdieron elementos, porque una carga dada como total ya no sería la misma ahí. Admite elementos lineales; convierte antes a lineal una malla cuadrática. [Ver de cerca un punto de tensión alta](https://github.com/loumalouomega/KKSS-Problemtypes/blob/master/doc/es/guide/simulation.md#ver-de-cerca-un-punto-de-tensión-alta) explica cómo calcular esa región.

#### Merge mesh

![Merge mesh: un bloque 4×4×2 con un bloque 3×3×2 y uno 2×2×4 fusionados desde dos archivos en una única operación, cada uno listado como su propio SubModelPart — beam y column— y el formulario Merge mesh mostrando "2 files: beam.mdpa, column.mdpa"](https://raw.githubusercontent.com/loumalouomega/VSCode-MDPA-Preview/master/images/op-mergeMesh.png)

Anexa los nodos y celdas de uno o **varios** archivos de malla, desplazando sus ids más allá de los máximos de la malla actual y envolviendo cada archivo fusionado en su propio SubModelPart para que aún pueda distinguir las piezas —encuadrar una, exportarla o eliminarla desde el esquema como cualquier otra parte—. Opcionalmente suelda nodos coincidentes a través de las costuras, usando la misma retícula de tolerancia que **Merge coincident nodes**.

**File ▸ Import Mesh…** ejecuta esta misma fusión deshacible directamente sobre la malla abierta, sin abrir una segunda vista previa. No suelda por defecto. **File ▸ Save** escribe el modelo combinado de vuelta al archivo abierto cuando ese formato admite guardado en el lugar; la confirmación de sobrescritura existente aún aplica.

Elija varios archivos en el diálogo Browse y se fusionan en **una operación**: una pasada de desplazamiento de ids, una soldadura a través de cada costura, y una entrada en el historial para deshacer. Cada parte se nombra tras su archivo (`beam`, `column`, …), con un sufijo `_2` si ese nombre ya está tomado; rellene **name** y se vuelve el padre en su lugar, con los archivos como sus hijos.

Los ids se desplazan por clase, así que los elementos continúan la corrida de elementos y las conditions la corrida de conditions en lugar de que ambos salten más allá de un máximo compartido. Eso deja los huecos más pequeños posibles, y **Renumber** cierra lo que queda.

Dos cosas merecen una advertencia en la fusión, y la operación lo dice en lugar de dejarlo a que usted lo descubra después. Los conjuntos `Properties` de un archivo fusionado vienen con él —rebaseados más allá de los ids de Properties propios de su malla cuando colisionan, con las celdas fusionadas reescritas para seguirlo— así que las celdas que llegan refiriendo a la propiedad 7 conservan su propia propiedad 7 salvo que la suya ya tenga una, en cuyo caso toman el siguiente id libre y el mensaje nombra el movimiento. Solo un id de propiedad que el archivo fusionado no define él mismo se deja resolver contra las Properties de su malla. Los campos compatibles de mismo nombre se concatenan; si el campo importado tiene un conteo de componentes distinto o dimensiones físicas conocidas, sus datos se preservan bajo un nombre de variable único con sufijo en lugar de descartarse.

### Campos

#### Calculadora de campos

![Field calculator: un bloque hexaédrico coloreado por un nuevo campo nodal RADIAL_DISTANCE calculado desde sqrt(x^2 + y^2 + z^2), con la fórmula visible en el formulario Field calculator](https://raw.githubusercontent.com/loumalouomega/VSCode-MDPA-Preview/master/images/op-fieldCalc.png)

Deriva un campo nuevo nodal/elemental/condicional desde una fórmula sobre las coordenadas de nodos o centroides de celda (`x`, `y`, `z`) y cualquier campo existente en esa ubicación —los componentes de un campo vectorial son alcanzables como `NAME_X`/`NAME_Y`/ `NAME_Z`—. Usa el mismo evaluador seguro de descenso recursivo que el modo de remallado MMG `size = ƒ(h)`, **nunca `eval`**, que importa porque una fórmula puede llegar desde una receta guardada o un archivo de problema. Una fórmula mala se rechaza en línea antes de aplicar nada; un valor que no puede calcularse (un campo referenciado está silencioso en esa entidad) descarta esa fila, mientras un infinito genuino de p. ej. `1/0` se conserva.

#### Average field

![Average field: el mismo bloque coloreado por un campo elemental RADIAL_DISTANCE obtenido promediando el nodal sobre las celdas, con el formulario Average field mostrando nodal → elemental](https://raw.githubusercontent.com/loumalouomega/VSCode-MDPA-Preview/master/images/op-averageField.png)

Mueve un campo entre las ubicaciones nodal y elemental/condicional promediando: **nodal → elemental** toma la media sobre los propios nodos de una celda, **elemental → nodal** la media sobre las celdas incidentes de un nodo (sin ponderar, no ponderada por medida). Arriba convierte el `RADIAL_DISTANCE` nodal de la calculadora de campos en uno por elemento —note el coloreado plano por celda contra el gradiente nodal suave de la captura anterior—.

#### Gestionar campos

Renombra, descarta o estrecha los campos que porta la malla. **Rename** conserva los valores, ids y fijeza nodal bajo un nombre nuevo legal en Kratos, rechaza un nombre ya tomado en esa ubicación salvo que marque *overwrite*, y reapunta cualquier reducción global que lea el campo renombrado. **Drop** elimina el campo seleccionado; **Keep only** elimina cada *otro* campo en esa ubicación. Los tres son nativos y sin pérdida —un campo que cubre solo parte de la malla conserva exactamente los ids que tenía— y alcanzables desde `mesh_transform` como `renameField`, `dropFields` y `keepFields`.

#### Condition field

Reescribe los *valores* de un campo sin tocar su geometría. **clamp** es `min(max(x, lo), hi)`; **normalize** mapea el propio `[min, max]` del campo sobre `[lo, hi]`; **standardize** da media cero y desviación estándar (poblacional) unitaria. Las estadísticas usan solo los valores finitos. **Scope** `component` condiciona cada columna con sus propias estadísticas; `magnitude` las calcula sobre la longitud de cada fila y reescala filas enteras, para que una velocidad conserve su dirección. **NaN** decide qué hace un valor no finito: `ignore` lo deja y lo excluye de las estadísticas, `replace` escribe un valor de su elección, `fail` rechaza la operación. Un campo constante se normaliza a `lo` y se estandariza a `0`, y el mensaje de resultado lo dice. Deje **output** en blanco para sobrescribir en el lugar, o nombre un campo para conservar el original junto a él. La semántica es la del `dataCondition` de meshio++; la implementación es nativa para que un campo parcialmente cubierto permanezca parcialmente cubierto, y `fieldManage.test.ts` lo comprueba cruzadamente contra el kernel en vivo.

Un campo con más de tres componentes —un Hessiano, un tensor de tensiones— ofrece ahora cada columna en el selector **Component** del panel Field, etiquetada por índice exactamente como la tabla de datos nombra sus columnas (`H_0 … H_8`), con la posición fila-mayor mostrada para un tensor 3×3 o 2×2.

#### Kinematic pressure → Pa

Convierte una presión **cinemática** —la `p` que escriben los solvers incompresibles OpenFOAM, en m²/s²— en un campo nuevo en **pascales**, `values × density`. La densidad (kg/m³) es requerida y nunca se infiere, y *gauge* / *absolute* es solo una etiqueta que usted elige (o deja sin declarar); la conversión no puede conocer la presión de referencia. El campo original siempre se conserva, el resultado se nombra `<field>_Pa` salvo que usted lo nombre, y registra de qué campo y densidad vino. Reejecutar con la misma densidad reemplaza el resultado; una densidad *distinta* se rechaza en lugar de sobrescribirlo silenciosamente.

Solo un campo cuyas **dimensiones registradas** son exactamente `[0 2 -2 0 0 0 0]` convierte. Esas vienen de la línea `dimensions [..]` de un archivo de campo OpenFOAM, así que una `PRESSURE` Kratos (que no porta ninguna), un campo que meramente se llama `p`, un campo ya en Pa y una velocidad se rechazan cada uno por nombre. La misma op es `convertFieldUnits` en `mesh_transform`.

La densidad también puede ser un **campo**: elija un campo escalar de la misma clase en lugar de la constante y cada entidad convierte con su propia densidad (`values × rho` sobre los ids que ambos definen; huecos donde cualquier lado falta). Un campo de densidad con dimensiones conocidas no-density se rechaza; uno sin dimensiones se toma bajo su palabra y el mensaje lo dice. Escalar y campo conflictúan —pase uno u otro, y un resultado previo hecho con uno se niega a ser reemplazado por el otro—.

#### Gradiente de campo

Diferencia un campo **nodal**, adjuntando el resultado como un campo nodal nuevo nombrado `<FIELD>_<OPERATOR>` salvo que usted lo nombre. El **operator** elige entre el gradiente, la divergencia y el curl; los dos últimos necesitan un campo de 2 o 3 componentes (vectorial). El gradiente de un escalar tiene tres componentes y el de un 3-vector tiene nueve, dispuestos como `[component][derivative]`.

El **method** es una elección genuina en lugar de una perilla de ajuste. *Green-Gauss* integra sobre las propias caras de cada celda y es exacto para un campo lineal en cualquier celda, lo que lo hace el predeterminado correcto. *Least-squares* ajusta en su lugar sobre los vecinos que comparten nodo y es más suave en una malla irregular, recurriendo a Green-Gauss donde un vecindario es degenerado.

Dos cosas se informan en lugar de ocultarse, porque un campo que es silenciosamente parte-`NaN` se ve perfectamente sano en el selector de campo: cuántas celdas no pudieron diferenciarse en absoluto (una celda bajo la dimensión topológica propia de la malla, o una degenerada —esas vuelven `NaN`, nunca una aproximación—), y cuántos vecindarios de mínimos cuadrados recurrieron.

Un campo **elemental** es constante por tramos, así que no tiene derivada; ejecute **Average field** en la dirección `elemental → nodal` primero y diferencie el resultado.

Las dimensiones siguen a la matemática: un gradiente, divergencia o curl divide por una longitud (K se vuelve K/m), un Hessiano divide dos veces (K/m²), y el indicador de error de abajo conserva las unidades del campo fuente. Una transferencia conserva las unidades del campo fuente. Los campos adoptados de un resultado meshio++ no portan dimensiones —un viaje de ida y vuelta no puede transportarlas, así que se leen desconocidas en lugar de adivinadas—.

#### Curvatura de superficie

Mide la curvatura discreta de una malla de **superficie** (triángulos y cuadriláteros) en cada nodo, a través del `computeCurvature` de meshio++, y la escribe como campos nodales ordinarios: `CURVATURE_MEAN` (H), `CURVATURE_GAUSSIAN` (K) y, a petición, `CURVATURE_K1`/`CURVATURE_K2` (las curvaturas principales, `k1 ≥ k2`, como dos campos escalares) y `CURVATURE_AREA` (el área dual por la que se dividieron las curvaturas). Una esfera de radio *R* se lee `H = 1/R` y `K = 1/R²`. **Dual area** elige entre `mixed-voronoi` (exacto en una triangulación bien formada) y `barycentric` (más tolerante con triángulos obtusos); **boundary nodes** pide los nodos de una superficie abierta, que de otro modo no tienen curvatura y se dejan como huecos —nunca `0`—.

Dos cosas se informan en lugar de dejarse engañar. El **signo** de la curvatura media sigue al devanado, así que una superficie devanada de adentro hacia afuera se lee `−1/R`; cuando caras vecinas discrepan el mensaje dice que el signo es poco fiable y apunta a [Repair surface](#repair-surface). Y para una superficie cerrada el mensaje incluye la **comprobación de Gauss–Bonnet**: la suma de los defectos angulares contra `2πχ` (`4π` para una esfera), que es una manera independiente de la malla de ver que los números son sólidos. Un sólido se rechaza por nombre —mida su piel (File ▸ Export skin…) en su lugar—.

Los campos son utilizables en cualquier sitio donde un campo nodal lo es: coloréelos en el panel Field, o dimensione un remallado con ellos. El preset **Curvature-adaptive surface** en el modo `size = ƒ(h)` de Remesh (MMG) es `clamp(0.3/max(abs(curvature_mean), 0.000001), 0.5*min, 1.5*max)` —alrededor de veinte elementos por vuelta completa del radio local de curvatura, acotado a la mitad del más pequeño y una vez y media el mayor elemento actual— y calcula `CURVATURE_MEAN` primero cuando la malla no tiene ninguno. `mesh_curvature` devuelve las mismas estadísticas headless sin escribir ningún campo.

#### Hessiano de campo

![Field Hessian: un bloque hexaédrico coloreado por un componente del campo de nueve componentes TEMP_HESSIAN calculado desde un campo nodal cuadrático, con el formulario Field Hessian mostrando method = green-gauss](https://raw.githubusercontent.com/loumalouomega/VSCode-MDPA-Preview/master/images/op-fieldHessian.png)

La segunda derivada de un campo nodal **escalar**, adjunta como un campo nodal nuevo de nueve componentes —la matriz 3×3 fila-mayor aplanada, con `H[i][j]` en el índice `i*3+j`—. Es el compañero de `Field gradient` un orden más allá, y ambos comparten la misma elección de **method**, reenviada a ambas pasadas internas.

La garantía que vale la pena conocer es lo que dice sobre su malla en lugar de sobre la operación: un campo que es **a lo sumo lineal tiene un Hessiano exactamente cero en todas partes**, en cualquier malla. Esa es la única propiedad independiente de la forma, así que un campo lineal que vuelve no cero es una señal de alarma. Para un campo genuinamente curvo el resultado es exacto en una malla estructurada lejos de su propia frontera y una estimación de curvatura buena, estándar, pero genuinamente aproximada en una irregular —es una composición de dos pasadas de gradiente, no un kernel numérico separado—.

El Hessiano se define para un componente a la vez, así que un campo **vectorial** se rechaza en lugar de reducirse silenciosamente: divídalo con la calculadora de campos y ejecútelo una vez por componente. Un campo **elemental** se rechaza por el mismo motivo por el que `Field gradient` rechaza uno, con la misma corrección.

#### Estimación de error

![Error estimate: un bloque hexaédrico coloreado por el ERROR_INDICATOR por celda de un campo nodal sinusoidal, con el formulario Error estimate mostrando marking = fraction y value 0.3](https://raw.githubusercontent.com/loumalouomega/VSCode-MDPA-Preview/master/images/op-estimateError.png)

Responde «¿dónde no es lo bastante buena esta malla para esta solución?» usando el indicador de recuperación Zienkiewicz–Zhu: por celda, `sqrt(measure × Σ(recovered − raw gradient)²)`, adjunto como un campo Elemental (`ERROR_INDICATOR` por defecto).

Lea un resultado cercano a cero como buena noticia, no como un fallo. El estimador compara un gradiente suavizado contra el lineal a trozos, y para un campo que la malla representa **exactamente** —cualquier cosa lineal— esos coinciden, así que el error genuinamente es cero. Un campo curvo en una malla gruesa es donde aparecen los números.

**Marking** convierte el indicador en una bandera accionable 0/1 en un segundo campo `ERROR_MARKED`: *absolute* umbraliza el indicador directamente, *fraction* marca esa cuota de celdas peor-primero, y *dörfler* marca el conjunto más pequeño de celdas que retiene esa cuota del error total. Como es un campo ordinario, el modo **threshold** del panel Field aislará las celdas marcadas por usted, y viaja en una exportación `.mdpa` como cualquier otro dato elemental.

Las celdas que no pueden evaluarse se leen `NaN` en el indicador pero **`0`, nunca `NaN`**, en el arreglo de marcado —así que un campo de marcado es siempre seguro para umbralizar—. El conteo se informa junto al error global.

#### Distancia a superficie

![El formulario Distance to surface: una malla de superficie elegida vía Browse, el modo de signo fijado a pseudonormal, y el campo de salida nombrado SDF_DISTANCE](https://raw.githubusercontent.com/loumalouomega/VSCode-MDPA-Preview/master/images/op-sdfDistance.png)

Mide la distancia con signo desde cada nodo de esta malla a una **malla de superficie que elije desde el disco**, como un campo nodal nuevo (`SDF_DISTANCE` por defecto). **Negativo es dentro.** La superficie necesita celdas triangulares: una frontera de solo aristas (p. ej. una parte de pared 2D) se rechaza con un mensaje en lugar de un error críptico del backend.

El emparejamiento es el punto: **Level-set split (MMG)** ya corta una malla a lo largo de la isosuperficie de un campo nodal, pero no había manera de obtener tal campo desde una geometría importada. Ejecute *Distance to surface*, luego *Level-set split* sobre su salida, y habrá cortado su malla a lo largo de esa superficie —sin maquinaria nueva, dos operaciones ordinarias deshacibles—.

El modo **sign** decide cómo se determina dentro/fuera. *Pseudonormal* es el test rápido ponderado por ángulos y el predeterminado correcto; *winding* usa el número de devanado generalizado, más lento pero tolerante con orificios pequeños; *unsigned* salta la pregunta por completo, que es lo que quiere para una superficie abierta, donde «dentro» no tiene significado. **Band** comercia precisión por velocidad calculando valores exactos solo dentro de una distancia dada de la superficie y acotando más allá de ella.

#### Comparar con otra malla

Compara uno de los campos de esta malla con el mismo campo de otro archivo y escribe la diferencia, para que «qué tan lejos derivó esta corrida de aquella» se vuelva algo que puede colorear. Tres campos se escriben bajo el nombre elegido (predeterminado: el propio del campo): `<name>_DIFF` (con signo `a − b`, mismo ancho que el campo), `<name>_ABS` (la norma euclídea de la diferencia) y `<name>_REL` (relativizado a `|b|`, dejado como hueco donde `|b|` es 0). El mensaje de resultado da cuántas entidades se compararon, `max |a−b|` con el id donde ocurre, el RMS y la media, el mayor error relativo y, cuando fija **atol** / **rtol**, cuántas filas caen fuera de `|a−b| ≤ atol + rtol·|b|`.

- **by id** lee el *mismo* id de entidad del otro archivo —nodos por id de nodo, elementos y conditions cada uno en su propio espacio de ids—, así que necesita que ambas mallas compartan un espacio de ids (una reejecución, una edición, un reinicio). Es libre de orden.
- **spatial** muestrea puntualmente el campo **nodal** de la otra malla en los nodos de esta malla (baricéntrico, a través del `interpolate` de meshio++), para dos discretizaciones distintas del mismo dominio. Deliberadamente *no* es [Transfer fields](#transfer-fields): esa conserva totales y suaviza datos nodales a través de un viaje ida y vuelta por celdas, esta muestrea. Un nodo fuera de la otra malla —o cuya celda de muestreo toca un nodo sin valor— está **descubierto**: contado, y un hueco en la salida, nunca `0`. Para una malla de superficie un punto cuenta como cubierto cuando se proyecta dentro de una celda; su distancia fuera de la superficie no se comprueba. Un campo de celda no puede muestrearse así —muévalo primero a los nodos con **Average field**—.

Las entidades sin contraparte, y los valores no finitos, son huecos en todo caso. Para la comparación *estructural* —un veredicto, nodos movidos con el peor id, entidades solo en una malla o con conectividad cambiada (el orden de nodos es el devanado, así que una lista de nodos rotada cuenta), bloques renombrados, diferencias de membresía de SubModelPart y normas por campo— use la herramienta MCP `mesh_compare`; compara los modelos mismos en lugar de una conversión con pérdida, por lo que puede ver ids, clases y SubModelParts que el `diff` de meshio++ nunca ve.

#### Transfer fields

![Transfer fields: un bloque hexaédrico grueso coloreado por un campo DENSITY transferido conservativamente desde una malla más fina, con el formulario Transfer fields mostrando on clash = overwrite](https://raw.githubusercontent.com/loumalouomega/VSCode-MDPA-Preview/master/images/op-transferField.png)

Mapea los campos de otra malla sobre esta —mapear una solución gruesa sobre una malla refinada, o traer un resultado de solver de vuelta a la geometría que está editando—. Usa interpolación **conservativa**: sobre la región que ambas mallas comparten, la suma ponderada por medida es igual en ambos lados. Para cualquier cosa que es una densidad —masa, energía, un término fuente— el muestreo puntual cambia silenciosamente el total, y el total es normalmente lo que importaba.

Dos consecuencias que vale la pena declarar de entrada:

- **Los datos nodales se suavizan, no se remuestrean.** La garantía de conservación es por celda, así que los campos nodales viajan por un viaje ida y vuelta punto → celda → recorte → punto. Un campo constante sobrevive exactamente; uno variante vuelve promediado, *aun entre dos mallas idénticas*. Esta op es para mover datos entre discretizaciones distintas, no para copiar un campo que ya tiene.
- **Un campo que ya no encaja se descarta, y se nombra.** Ambas mallas se simplicifican internamente (un hexaedro se abanica en seis tetraedros), así que un arreglo de celda transferido puede volver con un conteo de entidades distinto al que esta malla tiene. En lugar de dispersar valores sobre los elementos equivocados, tal arreglo se descarta con un diagnóstico que lo nombra.

Deje **fields** vacío para transferir todo lo que porta la fuente. **On clash** decide qué ocurre con un nombre que ya existe aquí: *overwrite* (el predeterminado, para que reejecutar actualice), *suffix*, o *error*.

#### Variables

La sección **Variables** de la barra lateral es el registro nombrado sobre todo lo anterior: cada campo en la malla —analizado del archivo, calculado por cualquiera de estos formularios, mapeado a través de un remallado, o hecho headless— tiene una fila aquí, para que este panel y el [panel Field](./field-visualization) (que lista el mismo inventario, insigniando campos reclamados por filas con un ● y un salto de revelado) nunca puedan discrepar sobre qué existe.

Agregue una variable a mano (`+ Add variable`), nómbrela (p. ej. `d`), y elija cómo calcularla: una **fórmula** sobre coordenadas y campos existentes en cualquier ubicación (Nodal/Elemental/Conditional, las mismas ubicaciones que ofrece la calculadora de campos), la **distancia con signo** a una superficie (un archivo importado, o un SubModelPart ya en esta malla; las mismas opciones de signo/banda que ofrece el formulario Signed-distance), cualquier otra operación de esta sección (media, gradiente, Hessiano, estimación de error, transferencia —las mismas opciones que sus formularios, cada una con el icono de su formulario—), o una **reducción global** (`min`/`max`/`minAbs`/`maxAbs`/`mean`/`std`/`median`/`sum`/`count`/`q1`/`q3`/`iqr` de cualquier campo, p. ej. `maxAbs_TEMP`; los vectores se reducen sobre magnitud). Calcular un campo desde cualquiera de los formularios de arriba crea en su lugar la fila por usted, prellenada con las entradas de ese formulario. Una vez calculado es un campo ordinario —el panel Field se abre en él automáticamente— y es inmediatamente utilizable en cualquier otro sitio donde se acepte una fórmula, notablemente la fórmula de remallado MMG `size = ƒ(h)`, así que una `d` calculada aquí puede impulsar una graduación de capa límite como `clamp(0.85*mean_h*(abs(d)/maxabs_d), 0.85*min_h, 1.15*max_h)` sin cableado separado. Elegir ese preset Boundary-layer va un paso más allá: cualquier cosa que necesite y la malla aún no tenga (`d`, más los globales `mean_h`/`min_h`/`max_h` del tamaño de malla y un global `maxabs_d` —el mayor `|d|`—) se agrega aquí automáticamente, y todo lo que no necesita más entrada se calcula a la vez —la superficie de `d` queda a su elección, y también pulsar Play en `maxabs_d` una vez que `d` existe (lee `d`, que no puede calcularse antes de entonces)—. Un global es un número único en lugar de un campo: su fila muestra el valor en vivo, y es utilizable en cada fórmula por nombre (un global nunca puede quedar obsoleto —su valor se recalcula desde los campos actuales dondequiera que se use—).

Los campos sin definición reconstruible (campos de archivo y demás) se renderizan como filas bloqueadas —nombre, clase y origen, mostrar-en-malla, eliminar— y eliminar cualquier fila elimina solo la fila, nunca el campo. Una fila rastrea el campo que produjo: si el campo desaparece (p. ej. un paso de serie temporal se reproduce sin la op asíncrona que lo calculó), una fila de definición lo dice y ofrece recalcular en lugar de conservar un «Computed.» obsoleto, mientras una fila de rastreo simplemente se va con él.

### Grosor de pared

**Wall thickness** (meshio++ 18.0.0) lanza un rayo desde el centroide de cada faceta a lo largo de su normal y escribe la distancia a la primera superficie que encuentra como un campo por faceta (`THICKNESS`; Elemental para elementos, Conditional para conditions). *direction* **inward** mide la pared, **outward** la holgura a la siguiente superficie, **auto** elige desde la orientación. Un rayo que no alcanza nada deja un **hueco**, nunca un cero, y *below* cuenta las facetas más delgadas que un límite y nombra la más delgada. Solo mallas de superficie: una malla con celdas volumétricas se rechaza (exporte primero su piel). Nombre de la operación `thickness`.

### Adaptar tetraedros a un campo de tamaño

**Adapt tetrahedra (size field)** (meshio++ 20.1.0 `adaptVolume`) remalla una malla de tetraedros lineales a un tamaño isotrópico graduado: las aristas se colapsan, dividen e intercambian y los nodos se suavizan, cada edición guardada por tests exactos de orientación y un suelo de calidad, mientras esquinas, aristas y la frontera permanecen dentro de `hausd` de donde estaban. A diferencia de *Optimize tetrahedra* el conjunto de nodos cambia, así que las celdas no tienen correspondencia uno a uno: cada tetraedro nuevo hereda bloque, propiedad, membresía de SubModelPart y valores de campo de elemento del tetraedro original más cercano, los nodos conservan sus ids donde sobreviven, los campos nodales cruzan con la interpolación del kernel, y las Conditions de superficie se re-derivan desde la piel nueva (cada una heredando de la cara original más cercana). Restricciones, Geometries y campos Conditional no pueden seguir un cambio de topología y se descartan con un mensaje.

Deje `hmin`, `hmax`, `hgrad`, `hausd` e *iterations* en blanco para tomar los predeterminados propios del kernel; elija un campo nodal escalar como **size field** para leer la longitud de arista objetivo en cada nodo. El mensaje de resultado informa tetraedros y nodos antes y después, el número de colapsos, divisiones, intercambios y movimientos de suavizado, el ángulo diedro menor, el volumen y el mayor movimiento de frontera. Cada Element debe ser un tetraedro lineal: *Simplexify* o *Quadratic → Linear* primero. La línea de comandos toma las mismas opciones (`adaptVolume hmin=0.1 hmax=0.5 hgrad=1.3`) y `mesh_transform` toma `{"op":"adaptVolume", …}`.

Adiciones relacionadas de la 20.1.0: **Point normals** (`computeNormals`, Mesh Modification ▸ Fields) escribe normales unitarias de una superficie como un campo vectorial nodal; `mesh_derive` y Advanced ▸ Sweep, mirror and layers… ganan `decimateVolume` (simplificar una malla tetraédrica, conservando ids, propiedades y —con la frontera fijada— las Conditions de frontera) y los kernels de interfaz de SubModelPart `findInterface`, `splitInterface` (duplicar los nodos a lo largo de la interfaz de dos partes e insertar celdas cohesivas) y `regionAdjacency`; y la herramienta MCP de solo lectura `mesh_contact_pairs` empareja los nodos de una parte con las facetas de otra.

### Optimize tetrahedra: objetivo

El formulario **Optimize tetrahedra** tiene un *objective*: **Energy** (el comportamiento original: energía ODT con volteos y reubicación por jacobiano escalado, sin cambios para recetas existentes) o **Worst angle** (meshio++ 18.0.0: eleva el ángulo diedro menor y nunca lo baja, agregando eliminación de aristas sobre anillos de hasta *ring* tetraedros, eliminación multifaceta y suavizado de la peor celda). El mensaje de resultado informa los conteos y el ángulo diedro menor antes y después.

### Operaciones meshio++ 18.1.0

Siete operaciones llegan con meshio++ 18.1.0, todas en el grupo **Fields** de la barra lateral Mesh Modification (y como `untangle`, `morph`, `registerRigid`, `geodesicDistance`, `laplacianEigenmodes`, `convertCoordinates` y `prepareMetric` en la línea de comandos y `mesh_transform`). Son *oráculos*: el kernel calcula un resultado cuya forma sobrevive exactamente (puntos movidos, un valor por nodo, una matriz) y se aplica sobre su propia malla, así que ids de nodo y entidad, bloques, Properties, SubModelParts y cada otro campo quedan intactos. Cada una corre en el worker oráculo cancelable y es deshacible.

![Los formularios Untangle, Morph y Geodesic distance abiertos en la barra lateral, rellenos](https://raw.githubusercontent.com/loumalouomega/VSCode-MDPA-Preview/master/images/meshio181-forms.png)

- **Untangle** mueve nodos hasta que ninguna esquina de tetraedro o hexaedro está invertida, conservando la conectividad. *Fix boundary* retiene la frontera, *frozen part* retiene un SubModelPart, *rings* y *sweeps* ajustan la búsqueda. Una malla sin nada invertido es una no-operación que lo dice; el mensaje informa el conteo invertido y la peor calidad antes y después.
- **Morph** impulsa la malla por un campo nodal de desplazamiento: la frontera (y una *constrained part* opcional) lo sigue, el interior lo sigue armónicamente con rigidez basada en jacobiano, en incrementos *steps*. Las celdas invertidas se informan. Sin nada restringido es una no-operación.
- **Register (rigid ICP)** acuesta la malla sobre otro archivo por puntos más cercanos iterativos y aplica la rotación y traslación. Registrar la malla completa también rota sus campos vectoriales de 3 componentes y tensoriales de 9 componentes; con *move only part* los campos se dejan como están, y el mensaje lo dice.
- **Geodesic distance** es la distancia por método del calor a lo largo de una superficie de triángulos lineales desde ids de nodo fuente o una parte fuente, escrita como un campo nodal (`GEODESIC_DISTANCE`). Un nodo al que ninguna fuente alcanza es un hueco, nunca 0.
- **Surface eigenmodes** escribe los eigenmodos Laplace–Beltrami más bajos de una superficie triangular como un campo escalar por modo (`LAPLACE_MODE_0`, `LAPLACE_MODE_1`, …); el modo 0 es la constante y los autovalores están en el mensaje.
- **Cylindrical / spherical components** escribe `COORDS_CYLINDRICAL` / `COORDS_SPHERICAL` y, para cada campo nodal nombrado 3-vector o 9-tensor, una copia en la base local de cada punto (`<field>_CYL`, `_SPH`; `_CART` con *back to Cartesian*). Los originales cartesianos se conservan.
- **Prepare MMG metric** intersecta campos de métrica (6 componentes en 3-D, 3 en 2-D), los normaliza a un presupuesto de vértices, acota los tamaños y los gradúa en un único campo (`METRIC`), listo para **Sweep, mirror and layers ▸ adapt** (artefacto completo de meshio++).

Los kernels puntuales y de superficie que hacen una malla **nueva** son kinds derivados de **Advanced ▸ Sweep, mirror and layers…** y de `mesh_derive`: `convexHull`, `delaunay2d`, `reconstructSurface`, `estimateNormals` y `parameterize`; meshio++ 18.3.0 agrega `cutLevelSet` y `cutQuadrature` (artefacto completo), que cortan la malla exactamente sobre un campo puntual de level set como `phi < 0` y, para el segundo, escriben las reglas de cuadratura de esa parte como una nube de puntos.

![Una superficie toroidal, su envolvente convexa y una superficie reconstruida solo desde sus vértices](https://raw.githubusercontent.com/loumalouomega/VSCode-MDPA-Preview/master/images/meshio181-derive.png)

La envolvente conserva el nodo de entrada base 0 de cada vértice como el campo nodal `SOURCE_NODE_INDEX`. `parameterize` devuelve un atlas UV con la superficie cortada en sus costuras (puntos divididos, un id `PARAMETERIZE_CHART` por celda); como el modelo editable no tiene ranura de coordenadas de textura, las coordenadas son el campo nodal de 2 componentes `UV`, que un `.vtu` o `.mdpa` conserva —las coordenadas de textura OBJ/glTF no se escriben—.

### Grafo de malla

La herramienta MCP `mesh_graph` devuelve el grafo de conectividad de una malla — `node` (nodos unidos por una arista de celda), `clique` (nodos que comparten una celda, el patrón de dispersión de elementos finitos) o `cell` (celdas que comparten una faceta) — con su rango de grados y el **ancho de banda** de la numeración actual, y con `outputPath` escribe un archivo METIS (`.graph`) o Scotch (`.grf`) para un particionador. Los vértices son posiciones base 0 en el orden guardado, no ids Kratos. Es solo headless; compare su ancho de banda con el que informa `reorder`.

### Archivos comprimidos y unidades de longitud

Los lectores headless (y cada herramienta MCP que toma una ruta de malla) leen `case.vtu.gz`, `part.stl.gz` y un `.zip` que retiene exactamente un archivo de malla; guardar escribe un archivo ordinario sin comprimir. `.bz2`, `.zst` y `.xz` se rechazan por nombre con el comando que los descomprime, y un conjunto comprimido multifichero (un `.vtm`, un caso OpenFOAM, un XDMF con su `.h5`) debe descomprimirse entero. El editor personalizado de la vista previa aún abre solo archivos sin comprimir.

Los formatos que declaran su unidad de longitud ahora dan una al modelo: las lecturas STEP e IGES están en milímetros, y UNV, CGNS y MED la portan (MED y UNV la hacen ida y vuelta; `mesh_info` muestra `source.units.coords` y el `coordsScale` exacto, metros por unidad). Etiqueta gráficos e integrales; nada se reescala.

## Reorganizar el árbol de SubModelParts

![El menú organize abierto en una fila de SubModelPart: New child, Move under, los grupos union / intersection / difference "with (new part)", Merge into, y Edit membership prellenado con kind = nodes e ids 1,2,5-8](https://raw.githubusercontent.com/loumalouomega/VSCode-MDPA-Preview/master/images/organize-submodelpart.png)

Cada fila de SubModelPart en el esquema porta un botón **organize** junto a los de renombrar y eliminar. Abre un menú pequeño con cinco cosas:

- **New child**: escriba un nombre y pulse Enter para crear un SubModelPart vacío bajo este. (Los nombres siguen las mismas reglas que renombrar: no vacíos, sin `/`, y sin choque con un hermano existente.)
- **Move under**: reubique esta parte en cualquier otro sitio del árbol, o de vuelta al nivel superior. Cada ruta descendiente se rebasea con ella.
- **union / intersection / difference with (new part)**: combine esta parte con otra y ponga el resultado en un **nuevo** SubModelPart: la unión conserva las entidades de ambas, la intersección solo las de ambas, y la diferencia las de esta parte que la otra no tiene. (A diferencia de las dos entradas de abajo, las partes fuente permanecen en su sitio —una parte nueva aparece junto a ellas—.)
- **Merge into**: pliegue esta parte en otra: el objetivo gana la unión de los ids de entidad, los hijos de esta parte se reacoplan bajo el objetivo, y esta parte desaparece.
- **Edit membership**: agregue o elimine ids de nodo, elemento, condición o geometría directamente: elija la clase, escriba una lista de ids separada por comas con rangos opcionales (`1,2,5-10`), y pulse Add o Remove. Eliminar cambia solo la membresía —el nodo o elemento mismo permanece en la malla, simplemente ya no reclamado por esta parte—.

Cada grupo pero **New child** y **Edit membership** lista cada otro SubModelPart como destino, así que el menú crece con el árbol y se desplaza más allá de 560 px en un modelo con más de un puñado de partes.

Los destinos que no pueden funcionar —la propia parte, o cualquier cosa dentro de su propio subárbol— simplemente no se ofrecen.

::: tip La regla padre/hijo se mantiene, no solo se comprueba
Kratos requiere que las entidades de un SubModelPart hijo sean un subconjunto de las de su padre. En lugar de rechazar operaciones que la romperían, estas operaciones la mantienen verdadera del mismo modo en que Kratos mismo lo hace: **agregar** una entidad a una parte también la agrega a cada ancestro, y **eliminar** una también la elimina de cada descendiente —que es precisamente lo que hacen `ModelPart::AddNode` y `ModelPart::RemoveNode` ascendentes—. Mover y fusionar se propagan hacia arriba por el mismo motivo. Cuando eso toca partes que usted no nombró, el mensaje de la operación dice cuántos ids se movieron, para que nada ocurra silenciosamente.
:::

Agregar y eliminar ids de entidad directamente está disponible como las ops `addSubModelPartEntities` / `removeSubModelPartEntities` de `mesh_transform` (y en una receta guardada). Note que eliminar una entidad de una parte solo cambia la **membresía** —el nodo o elemento mismo permanece en la malla—.

### SubModelParts definidos por regla

Un SubModelPart es una lista de ids, así que cada remallado, refinamiento o reexportación desde CAD invalida silenciosamente asignaciones de frontera hechas eligiendo. Una parte **definida por regla** conserva su selector junto a sus ids en un sidecar `<stem>.kratosrules.json` junto a la malla, y se re-deriva desde ese selector tras cada operación que cambia la topología y cada recarga desde disco. El propio `.mdpa` permanece entrada Kratos simple —la regla nunca entra en él—.

- **Crear una.** En el visor, **New SubModelPart from set** en un conjunto de selección *predicado* (una fórmula, ventana de campo, semilla de propiedad o de calidad —cualquier cosa menos elecciones explícitas) crea la parte **y** conserva la semilla como su regla; el toast lo confirma. Las elecciones explícitas crean una parte ordinaria, como antes. Headless, `mesh_select` con `saveAsRule: {name, parentPath?}` hace lo mismo: la parte se materializa en la malla (escrita de vuelta en el lugar) y la semilla se conserva como su regla.
- **Qué hace la re-derivación.** Tras un refine, un remallado MMG, un recorte, una receta o una recarga, cada regla se resuelve contra la malla nueva y la membresía de la parte se reinicia a exactamente lo que selecciona la regla —los nodos siguen a sus celdas, los ancestros conservan la regla de subconjunto—. Cuando algo cambió, el mensaje dice qué (`+12/−4 condition(s)`); `mesh_transform` lo informa en `ruleParts.changes` y porta las reglas al sidecar de salida.
- **Nunca vaciada silenciosamente.** Una regla que no coincide con nada **no** vacía su parte: se restauran los últimos ids materializados y la regla se marca. El preflight del caso informa entonces `rule-part-empty` como un **error**, así que el caso se niega a generar hasta que la regla vuelva a coincidir; `mesh_info` muestra la parte con una bandera `empty` junto a sus conteos en vivo y la `lastEvaluation` guardada.
- **Las ediciones manuales pierden contra la regla.** Editar la membresía de una parte por regla a mano dura hasta la siguiente operación que cambia la topología o recarga —eso es lo que «definida por regla» significa—. Para volver la parte ordinaria de nuevo, descarte su entrada de `<stem>.kratosrules.json` (o elimine el sidecar). Una regla cuya parte fue eliminada se conserva y se informa como faltante, no recreada.

Las semillas que nombran otro SubModelPart (`part`) o ids explícitos no pueden ser reglas y se rechazan por nombre al guardar.

### Reassemble partitions

**Reassemble partitions…** vuelve a unir las piezas de una ejecución distribuida (o de **Export partitions…**). Abre una pieza, elige las demás y ejecútalo. Los nodos y las entidades se emparejan por su id global, así que los nodos de interfaz y las celdas fantasma se conservan una sola vez, se descarta el campo `PARTITION_GHOST` y se unen SubModelParts, Properties, restricciones y campos. Las piezas que discrepan sobre un id (otras coordenadas u otra lista de nodos) no son particiones de una misma malla y se rechazan. No es **Merge mesh**, que renumera la malla entrante.

### Quitar ruido, suavizar un campo, subdividir

- **Denoise surface** mueve solo las coordenadas de los nodos de una malla de superficie, quitando ruido sin perder las aristas vivas (filtrado bilateral de normales). La conectividad, los ids y los campos no cambian.
- **Smooth field** escribe `<variable>_SMOOTH`, el campo Nodal suavizado en una longitud en unidades de la malla. Funciona en mallas de superficie o de líneas y necesita un valor en cada nodo; exporta antes la piel de un sólido.
- **Subdivide surface** refina una superficie con el esquema Loop o Catmull-Clark. Las celdas hijas reciben ids nuevos y permanecen en los SubModelParts de la madre, igual que los nodos nuevos. Los sólidos se rechazan.

### Deformación con celosía y con puntos

Ambas solo mueven coordenadas: ids, campos, Properties, SubModelParts y restricciones se conservan. Las celdas invertidas o plegadas se informan tras el movimiento, o se rechaza el movimiento si **if cells invert** está en *refuse*.

- **Lattice morph (FFD)** coloca una caja de puntos de control alrededor de la malla, o de un SubModelPart (entonces solo se mueven sus nodos). Cada fila `i j k dx dy dz` mueve un punto de control; los índices empiezan en 0 y la celosía por defecto es `2 2 2`.
- **Point morph (RBF)** arrastra toda la malla desde puntos de control. Las **partes movidas** (`part dx dy dz`) empujan cada nodo de un SubModelPart, las **partes fijas** quedan exactamente donde están (ganan en los nodos compartidos), y se pueden añadir puntos libres `x y z dx dy dz`. El núcleo `tps` es global; `wendland_c2` actúa dentro de su radio. Resuelve un sistema denso, así que admite como mucho 4 000 puntos de control.

### Caminos sobre la superficie, puntos críticos y calidad FVM

- **Geodesic regions** divide una superficie de triángulos en las zonas más cercanas (sobre la superficie) a cada nodo semilla: un campo `GEODESIC_REGION` y un SubModelPart por semilla.
- **FVM face quality** escribe la no ortogonalidad, la asimetría de cara y la razón de volúmenes entre vecinos de cada elemento de volumen como campos para colorear. El MCP `mesh_quality` informa lo mismo en `fvm`, con las peores celdas.
- Advanced ▸ **Mesh analysis** ▸ **Shortest surface path** dibuja el camino más corto entre dos ids de nodo y compara su longitud con la línea recta. **Across faces** se acerca más a la geodésica real que seguir las aristas. El MCP `mesh_geodesic_path` puede además muestrear un campo a lo largo de un camino por aristas.
- **Find minima, maxima and saddles** (mismo panel) selecciona los nodos donde un campo nodal tiene un extremo local o un punto de silla entre sus vecinos. Las sillas solo se informan en nodos interiores. MCP: `mesh_critical_points`.

### Propiedades de masa

Advanced ▸ **Mesh analysis** ▸ **Mass properties** informa del volumen (o área), la masa, el centro de masas, el tensor de inercia y los momentos y ejes principales, para toda la malla y cada SubModelPart. Integra las celdas de volumen; si no hay, lee una superficie cerrada como un cuerpo, o una lámina si das un espesor. La densidad es la que escribas; si no, el `DENSITY` de las Properties de cada celda cuando todas lo tienen; si no, 1 (la masa es entonces el volumen). Las unidades son las de la malla y la densidad. MCP: `mesh_mass_properties`.

### Simplify surface

**Advanced ▸ Simplify surface…** (o **Kratos Mesh: Simplify Surface**) escribe una **copia simplificada** de una superficie triangular a través del colapso de aristas de error cuadrático de meshio++ —una *exportación*, nunca una edición, porque la diezmación es con pérdida por intención—. Pregunta qué porcentaje de las caras **conservar**; la herramienta `mesh_derive` (`kind: "decimate"`) también toma un `targetFaces` absoluto, o un `maxError` (colapsar solo mientras el error cuadrático del candidato más barato sea como máximo este, en unidades de malla al cuadrado), con la colocación del vértice superviviente (`optimal`, `midpoint`, `endpoint`).

- **Frontera y pliegues permanecen en su sitio.** Los vértices de frontera se fijan, así que un parche abierto conserva su contorno *exactamente*, y los vértices en pliegues (diedro por encima de 30°) se fijan para que un cubo conserve sus esquinas; un **frozen SubModelPart** fija más. Si fijar no deja ninguna arista colapsable antes de alcanzar el objetivo la corrida se detiene ahí y lo dice.
- **Los supervivientes son las propias caras de la fuente.** Un colapso elimina una o dos caras y deja cada otra cara en su sitio con una esquina redirigida, así que una cara superviviente conserva su **id de entidad, clase, nombre de bloque, id de propiedad y cada valor de campo elemental/condicional —nunca promediado**—. Un nodo conserva el id más bajo fusionado en él, en la posición colocada; sus campos nodales son la mezcla del ascendente de los extremos colapsados (exacta para `midpoint`/`endpoint`, una aproximación para `optimal`). Los SubModelParts se estrechan a supervivientes; las restricciones se descartan con una advertencia declarada, ya que la topología cambió.
- **El informe declara el costo.** Caras y nodos antes y después, la reducción alcanzada, y el mayor error de colapso —también como cuota de la diagonal de la caja envolvente, que se lee igual a cualquier escala—.
- **Lo que rechaza, por nombre:** celdas volumétricas (use Export skin primero), cuadriláteros (Simplexify primero), celdas de orden superior (Quadratic → Linear primero), y líneas o puntos mezclados en la superficie (sus nodos colgarían tras un colapso).

**View ▸ Level of detail** es la contraparte de *vista previa*: dibuja una superficie diezmada en lugar de las capas completas para que una malla muy grande permanezca navegable. La malla, su historial, sus guardados y sus exportaciones quedan intactos, y las capas se suprimen en lugar de ocultarse, así que su visibilidad vuelve exactamente como estaba. Un sólido se dibuja por su piel de frontera. Como un triángulo diezmado es un parche remallado que ninguna celda fuente posee, la **selección está desactivada mientras se muestra** y la línea de estado lo dice.

### Sample to grid

**Advanced ▸ Sample to grid…** (o **Kratos Mesh: Sample to Grid**) escribe la superficie —o, para un sólido, su piel de frontera— muestreada en una retícula regular. Es una *exportación*: la malla abierta nunca cambia y nada aterriza en el historial.

- **Voxel occupancy** escribe las celdas cuyo centro está dentro de la superficie (un campo `VOXEL_OCCUPANCY` de 1s). La herramienta MCP también puede escribir las celdas que atraviesa un triángulo (`fill: "surface"`) o la caja completa (`fill: "all"`).
- **Signed-distance volume** escribe la distancia desde cada punto de retícula a la superficie, **negativa dentro**, como el campo nodal `SDF_DISTANCE`, acolchado por un décimo de la diagonal de la caja envolvente para que el nivel cero quede bien dentro de la retícula. `sign: "winding-number"` tolera orificios pequeños; `"unsigned"` descarta el signo. Un octree (adaptativo, con nodos colgantes) está disponible a través de MCP y nunca es una retícula densa.
- **El costo se declara primero.** El tamaño de celda que introduce da celdas `nx × ny × nz`, puntos y una cifra aproximada de memoria antes de asignar nada; por encima de cinco millones de celdas la extensión pide confirmación, y cualquier cosa por encima de veinte millones se rechaza de plano.
- **`.vti` se ofrece solo cuando es verdadero.** Un modelo no estructurado no puede reconstruir una retícula estructurada, así que `.vti` se escribe directamente desde la propia malla de meshio++ y solo para una retícula **completa** (un volumen SDF, una voxelización de caja completa o una retícula simple). Una voxelización parcial o un octree se rechazan como `.vti` por nombre y se escriben como `.vtu` (o cualquier otro formato de celda) en su lugar. El `.vti` conserva el encabezado `sdf:*` que ningún otro formato porta.
- **Lo que rechaza, por nombre:** una malla sin caras de superficie (solo líneas o puntos); una superficie abierta se muestrea pero el mensaje advierte que el **signo es poco fiable** cerca de los orificios —repárela primero, o use el signo de número de devanado—.

### Malla volumétrica octree, mallado de caras CAD y mallas generadas

**Advanced ▸ Octree volume mesh…** (o **Kratos Mesh: Octree Volume Mesh**) malla el *interior* de la superficie abierta —o de la piel de frontera de un sólido— en un octree balanceado y lo escribe como un archivo nuevo (meshio++ 17.13.0 `octreeMesh`). Elija tetraedros (tets graduados conformes ajustados a la piel), hexaedros (todo-hex por el dual del octree) o hexaedros almenados (hojas con una frontera sustituta en escalera), luego la arista de hoja mayor y menor. El resumen declara celdas, hojas, el rango diedro, el jacobiano escalado mínimo, cualquier celda invertida y qué tan lejos yace la frontera de la piel; `inside` y `boundary` llegan como SubModelParts, las caras de frontera como Conditions y la distancia como el campo nodal `SDF_DISTANCE`. El octree adaptativo más viejo (`octree`, nodos colgantes no fusionados) está disponible como kind `octree` de `mesh_derive`. Ninguno edita la malla abierta.

**Advanced ▸ Mesh CAD faces…** triangula las caras de un B-rep abierto —un `.cad.json`, o una lectura STEP/IGES— en una única superficie conforme con aristas de alrededor de la longitud objetivo, un SubModelPart y un valor `CAD_FACE` por cara CAD. Una cara que no puede mallarse se lista con su estado y motivo, nunca se malla mal. Necesita el canal lateral B-rep que conserva una lectura, así que funciona solo mientras el modelo no se edita. Un segundo prompt opcional toma un objeto JSON de los controles de meshio++ 17.21.0, p. ej. `{"minAngle": 25, "smoothIterations": 2, "order": 2}`: `minAngle` refina hasta que el ángulo más pequeño de cada triángulo alcanza la cota (bajo 60°; una esquina afilada o un polo puede forzar ángulos menores, y el resumen dice dónde), `smoothIterations`/`smoothMethod` y `lopCorners` mejoran los triángulos, `order: 2` da elementos curvos `triangle6`/`line3` cuyos nodos yacen sobre las superficies (el orden 3 daría `triangle10`/`line4`, que la extensión no puede retener, así que se rechaza), `curvatureDeviation`, `cellsAcrossGaps` y `grading` dimensionan la malla desde la geometría, `faceSizes`/`edgeSizes` (`{"0": 0.1}`, índices B-rep base 0) fijan tamaños por cara o arista, y `backgroundPath` + `backgroundArray` leen un campo de tamaño desde otra malla en la misma carpeta. El resumen informa los puntos refinados, los puntos suavizados, la cota angular cumplida o incumplida, las aristas que limitan el tamaño, y cualquier cara o esquina fusionada, reparametrizada o recortada; la respuesta MCP de `mesh_derive` porta el mismo informe en `cadSurface`.

**Advanced ▸ Sweep, mirror and layers…** (meshio++ 17.23.0) escribe una malla nueva desde la abierta extruyéndola o revolucionándola, reflejándola en un plano, creciendo capas de frontera desde una piel cerrada, tetrahedralizando una piel, derivando un campo de tamaño basado en error o comprobando conformidad; las opciones se editan como JSON y los mismos kinds están disponibles como `mesh_derive` para clientes MCP.

**Advanced ▸ Generate mesh…** escribe una malla procedural hecha desde la nada (desde 17.23.0 también líneas, círculos, hélices, nubes de puntos, toro, banda de Moebius, tubo, cono, cápsula, bola, lámina esférica, tubería y más): rectángulo, caja, disco, esferas UV e icosaédricas, cilindro, triángulo de referencia, polígono regular, anillo, forma L, placa con un orificio, panal o una celda de cada tipo meshio. Los parámetros se editan como JSON (un ejemplo viene prellenado; `"order": 2` da celdas cuadráticas), una petición por encima de cinco millones de celdas se rechaza antes de que corra el kernel, y las regiones laterales (`xmin`, `rim`, `hole`, …) se vuelven SubModelParts. MCP: `mesh_derive` con `kind: "generate"`, `shape` y `params`.

### Segmentar parches de superficie y Refine patches

**Segment surface patches** (Mesh modification ▸ Selection & combination, op `segment`) etiqueta los parches suaves de una malla de *superficie* por crecimiento de región acotado por aristas de rasgo, o —con el método *by primitive*— termina un parche donde cambia el plano, esfera o cilindro subyacente. La etiqueta es un campo ordinario, `SEGMENT_PATCH` (un campo Elemental para Elements y Geometries, uno Conditional para Conditions, -1 fuera de la superficie segmentada), así que puede colorearse, exportarse y encadenarse; *as SubModelParts* también escribe una parte `Patch_<k>` por parche. Una malla volumétrica se rechaza por nombre —exporte primero su piel—.

**Refine patches** (op `refinePatches`) mejora entonces esas etiquetas por aproximación variacional de forma: las fronteras de parche se mueven, los parches de forma libre se dividen por RANSAC sembrado y los vecinos que una primitiva explica se fusionan, hasta que un plano, esfera, cilindro, cono o toro explique cada parche dentro de la tolerancia donde uno puede. Necesita el campo `SEGMENT_PATCH` de un paso Segment previo (sin uno es una no-operación que lo dice), es determinista para una semilla, y deja la malla misma intacta. Ambas operaciones corren en el worker oráculo, son cancelables y deshacibles, y alcanzables como `segment` / `refinePatches` en `mesh_transform` y en la línea de comandos.

### Export partitions

**Advanced ▸ Export partitions…** (o **Kratos Mesh: Export Partitions**) escribe la malla como *N* archivos por parte más un manifiesto `<stem>.partitions.json` —el diseño archivo-por-rango desde el que arranca una corrida distribuida—. Pregunta el número de partes, el número de **ghost layers** (vecinos adyacentes por cara que cada parte también retiene; 0 para ninguna), una carpeta y un formato, y se niega a sobrescribir silenciosamente.

- **Cada celda es poseída por exactamente una parte.** meshio++ decide la propiedad y, con ghost layers, qué vecinos retiene también cada parte; cada parte se **reconstruye entonces nativamente desde los ids de celda fuente**, así que ids, clases Elements/Conditions/Geometries, Properties, SubModelParts, campos y (cuando cada nodo que nombran sobrevive) restricciones se portan todos. Una parte es una malla Kratos, no una conversión meshio++, y como los ids se preservan el «original-id map» es la identidad —el manifiesto dice `idsPreserved` en lugar de distribuir arreglos de millones de entradas—.
- **Los fantasmas son distinguibles.** Cada parte porta `PARTITION_INDEX` (el *poseedor* de cada celda —el de un fantasma es su vecino—), `PARTITION_GHOST` (0/1) y un SubModelPart **`Ghost`** que retiene las celdas fantasma y los nodos que solo ellas usan.
- **El manifiesto** da, por archivo, los conteos poseídos y fantasma por clase, el conteo de nodos y los **nodos de interfaz** (nodos poseídos compartidos con otra parte —lo que un solver intercambia sobre ellos—), más el imbalance (`max/mean` elementos poseídos − 1).
- **Weights** (solo MCP): `weights` nombra un campo Elemental de pesos por elemento, para que una región que cuesta más se extienda sobre más partes.

El método predeterminado es un corte de curva de llenado de espacio de Hilbert —balanceado por conteo de celdas (o peso), con buena localidad, pero sin minimización de corte de aristas—. `method: "kahip"` minimiza el corte de aristas en su lugar (artefacto completo de meshio++, cargado bajo demanda; el imbalance en el manifiesto muestra su pequeño precio), y `auto` significa KaHIP cuando ese artefacto está instalado y la curva en caso contrario. El manifiesto registra el método que realmente corrió, y `mesh_capabilities.partitioning` informa qué particionadores están disponibles y qué artefacto sirve cada uno. El prompt Export partitions… ofrece la elección. Esto produce *datos particionados*; la preparación distribuida Kratos específica del solver es una cuestión separada.

### Split mesh

**Advanced ▸ Split mesh…** escribe un archivo por **cuerpo conexo**, por **tipo de elemento**, o por **valor distinto de un campo elemental escalar** (hasta 1000), con un manifiesto `<stem>.split.json`. Como la exportación por particiones conserva los ids fuente y todo lo adjunto a ellos. Una Condition que nombra nodos de dos cuerpos distintos pertenece a ninguno y se cuenta en el manifiesto en lugar de adjuntarse silenciosamente a uno; los fragmentos aislados se marcan. Ambas exportaciones son alcanzables juntas como la herramienta MCP `mesh_split`.

### Export skin

**Advanced ▸ Export skin…** no es una edición en el lugar sino una *exportación*: extrae la frontera de las celdas volumétricas de la malla (más cualquier celda de superficie preexistente) como una malla de superficie independiente y la escribe a un archivo de su elección, a través del mismo selector de formato que File ▸ Export. Es un recorrido nativo de caras de frontera —una cara vista por exactamente una celda es frontera— en lugar de los extractores propios de superficie/piel de meshio++, así que los SubModelParts sobreviven la extracción (estrechados a membresía de nodos; la membresía de elemento/condición no puede seguir, ya que las caras de la piel reciben ids de entidad frescos). También alcanzable desde la herramienta MCP `mesh_extract_skin`.

## Operaciones de edición

![La sección Edit: deshacer / rehacer / limpiar, la lista de operaciones aplicadas, y los formularios interactivos de transformación](https://raw.githubusercontent.com/loumalouomega/VSCode-MDPA-Preview/master/images/edit-history.png)

La sección **Edit** aloja operaciones interactivas impulsadas por formularios —introduzca los valores en línea y pulse **Apply** (o Enter en un campo)—:

- **Remove orphan nodes**: descartar nodos referenciados por ninguna celda y listados en ningún SubModelPart.
- **Merge coincident nodes**: soldar nodos dentro de una **tolerancia** en uno.
- **Sew open borders**: unir dos láminas cuyos nodos no coinciden a lo largo de la arista común. **Find borders** enumera las parejas que distan menos que **gap** y las dibuja, los primeros bordes en naranja y los segundos en rosa; desmarque las que no quiera unir. Al aplicar, los nodos de cada borde entran en los elementos del otro lado: cuatro aristas frente a seis pasan a ser ocho compartidas, sin astillas entre ellas. El primer borde conserva su forma, salvo que elija el segundo o **meet halfway** para que ambos se encuentren a medio camino. Los elementos que reciben un nodo se dividen en triángulos, y sus partes, condiciones y campos los siguen. Los bordes más alejados se dejan como están, y una pareja cuyos nodos no se alinean se rechaza con el motivo. En mallas de volumen, una las caras en el caso.

  ![Sew open borders: un tubo, un segundo tramo con malla más gruesa y una brida a poca distancia, con ambas parejas de bordes enumeradas y dibujadas](https://raw.githubusercontent.com/loumalouomega/VSCode-MDPA-Preview/master/images/sew-borders.png)
- **Collapse slivers**: colapsar la arista más corta de cada tetraedro o triángulo cuyo volumen o área está por debajo de una **fracción** (predeterminada 0,05) de la mediana por clase; el id de nodo más bajo sobrevive. Un colapso que invertiría o plegaría un vecino previamente válido, o toca una celda de orden superior, se rechaza y se cuenta en el mensaje de estado. SubModelParts, restricciones y campos siguen a los nodos fusionados exactamente como en **Merge coincident nodes**; las celdas colapsadas se descartan.
- **Scale**: factores de escala por eje (x, y, z).
- **Translate**: desplazamiento por (dx, dy, dz).
- **Rotate**: por un ángulo en grados sobre el eje X, Y o Z, a través de un punto central configurable (predeterminado el origen).
- **Delete a SubModelPart**: disparado desde el **botón ✕** en una fila de SubModelPart en el [árbol de esquema](./viewer-outline#the-outline-tree-layers); sus entidades y cualquier nodo huérfano se eliminan.
- **Set element radius**: fijar o escalar el `RADIUS` de elementos de un nodo (esfera/partícula), opcionalmente limitado a un SubModelPart. Véase [Elementos esfera / partícula](./sphere-elements#making-the-radius-part-of-the-mesh).

Cada formulario de transformación es un desplegable colapsable —haga clic en su título para expandir sus entradas—.

## Historial de operaciones

Toda edición aplicada —incluidas Lineal → Cuadrático y las operaciones MMG— se registra en el historial:

- Controles **Undo / Redo / Clear**.
- Una **lista clicable** de las operaciones aplicadas. Hacer clic en una entrada **revierte parcialmente** la malla a ese paso; los pasos posteriores permanecen rehacibles hasta aplicar una operación nueva.

Como las operaciones son puras y deterministas, el historial es una **receta** reproducible:

- **Save operations…** escribe las operaciones aplicadas a un archivo JSON.
- **Load operations…** reproduce una receta sobre la malla actual.

**`Ctrl+Z` y `Ctrl+Shift+Z`** deshacen y rehacen sin abandonar la ventana gráfica, y funcionan dondequiera que esté el foco dentro de la vista previa. Son el mismo deshacer que impulsan los botones de la barra lateral, así que ambos nunca discrepan. Desde la Paleta de comandos son **Kratos Mesh: Undo Mesh Operation** / **Redo Mesh Operation**.

### Ediciones no guardadas y el marcador de sucio

Aplicar una operación marca la pestaña de la vista previa como **no guardada** —el punto en la pestaña, el mismo que recibe un archivo de texto modificado—. Cerrarla pide antes de descartar, y una ventana que se cierra con ediciones aún pendientes las trae de vuelta al reabrir (el hot exit de VS Code; lo que se guarda es la receta de operaciones, no una copia de la malla).

El punto sigue al punto de guardado, no al conteo de clics: se borra en cuanto las operaciones aplicadas son exactamente las que el archivo en disco retiene —tras un guardado, tras **File ▸ Revert File**, tras **Clear** cuando nada estaba guardado, y deshaciendo de vuelta al estado guardado—. Esa limpieza conserva la cola de rehacer: deshaga hasta el punto de guardado y el punto se borra, rehaga y vuelve con la operación. Pide a VS Code que borre su propio marcador sin escribir ni releer el archivo; un **File ▸ Revert File** manual sigue siendo el reinicio completo, descartando cada operación y releyendo el archivo desde disco.

Dos detalles que vale la pena conocer, porque ambos son deliberados:

- **Guardar debe realmente escribir para borrarlo.** Si el guardado se rechaza —un caso OpenFOAM, un formato sin escritor, o usted descarta la confirmación de sobrescritura— la pestaña permanece marcada y nada se escribe.
- **Una vista previa nunca autoguardada.** Si usa `files.autoSave`, no aplica aquí: guardar una vista previa reserializa la malla completa sobre el archivo fuente, y la advertencia de sobrescritura se muestra solo una vez, así que un guardado automático reescribiría silenciosamente el archivo que abrió un segundo después de su primera operación. Los guardados automáticos se rechazan y la pestaña simplemente permanece marcada; `Ctrl+S` y **File ▸ Save** funcionan como de costumbre. Fije `kratos.preview.autoSave` a `true` si quiere que el autoguardado aplique igualmente.

Recorrer una serie temporal VTK *no* es una edición, así que avanzar por la salida de un solver nunca marca nada como no guardado.

::: tip Dos variantes de «Save As»
**Kratos Mesh: Save Mesh As…** (`Ctrl+Shift+S`) es el que debe usar: conserva el formato fuente, recurre a `.vtu` cuando ese formato no tiene escritor, se niega a reescribir un caso OpenFOAM bajo la vista previa que lo lee, y deja su historial intacto. El propio **File ▸ Save As** de VS Code también funciona, pero —como con cualquier editor— *reemplaza* la pestaña por una para el archivo nuevo, y el historial de operaciones no viene con ella.
:::

### Combinar varias operaciones en una única aplicación

![Cola de operaciones: «Queue operations for one apply» marcada, con Remove orphan nodes y Scale (sx: 1.5, sy: 1.5, sz: 1.5) en preparación, y el botón Apply queued steps habilitado](https://raw.githubusercontent.com/loumalouomega/VSCode-MDPA-Preview/master/images/op-queue.png)

Cada formulario de la barra lateral normalmente aplica en cuanto hace clic en su botón Apply —un clic, una entrada en el historial, un toast—. Marque **"Queue operations for one apply"** (en la sección Edit, sobre Save/Load operations) y eso cambia: cada botón Apply a través de toda la barra lateral —los formularios de transformación de Edit *y* cada formulario de Mesh Modification— **pone en preparación** su operación en una lista en lugar de ejecutarla inmediatamente. Construya tantos pasos como guste, desde tantos formularios distintos como guste, en cualquier orden en que haga clic en ellos; cada fila preparada muestra un resumen corto de lo que hará y una **×** para descartarla de nuevo.

Haga clic en **Apply queued steps** y corren en ese orden, en una secuencia, bajo una única barra de progreso. **Cada paso aún aterriza como su propia fila ordinaria e independientemente deshacible en el historial** —poner en cola solo le ahorra los clics y los toasts, no cambia cómo se registran los pasos—. Deshacer los despega uno a uno, igual que cualquier otra operación.

Una cola que golpea un punto de parada —usted la cancela, o un paso falla de lleno— conserva lo que ya tuvo éxito. Nada se revierte; el toast le dice hasta dónde llegó, y la malla refleja exactamente los pasos que corrieron.

### Recargar, y qué ocurre con sus ediciones

**File ▸ Reload from disk** (`Ctrl+Alt+R`, o el comando **Kratos Mesh: Reload from Disk**) relee el archivo. También lo hace un cambio externo en él —la vista previa vigila el archivo— y, para un `.mdpa`, guardarlo en un editor de texto.

**Sus ediciones sobreviven a todo eso.** El historial se reaplica a los contenidos nuevos en lugar de descartarse, así que un colega regenerando la malla, o un solver anexando un paso temporal, ya no le cuesta silenciosamente una tarde de trabajo. El punto de no guardado sobrevive también: el historial reaplicado aún se compara con el mismo punto de guardado, así que una recarga nunca borra un marcador que ediciones reales fijaron. Dos cosas que vale la pena conocer sobre cómo va eso:

- **Una operación que ya no aplica se conserva, no se descarta.** Si el archivo cambió de modo que una op no tiene nada que hacer —eliminó un SubModelPart que ya se fue— la op permanece en la lista marcada `no effect`, con su propia explicación como tooltip, y las operaciones después de ella aún corren. Nada se destruye, así que puede revertir a antes de ella o borrarla usted mismo.
- **Avanzar una serie temporal VTK salta las operaciones caras.** Las ops geométricas (escalar, recortar, refinar, eliminar parte, …) lo siguen de fotograma en fotograma, pero las de remallado y respaldadas por meshio++ (remallado MMG, división por level set, suavizar, reordenar, particionar, fusionar, gradiente de campo) se marcan `skipped` en lugar de reejecutarse —un remallado de 30 segundos disparándose en cada pulsación de flecha haría la línea temporal inutilizable—. **Re-apply skipped operations**, que aparece en la sección Edit siempre que hay algo que reejecutar, las ejecuta sobre el fotograma actual.

::: tip
El historial aún pertenece a la malla cargada, así que abrir un archivo *distinto* empieza de cero. **Save operations…** sigue siendo la manera de portar una receta entre mallas.
:::

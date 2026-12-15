# Visualización de campos

> Esta página es una traducción al español de la [versión en inglés](/guide/field-visualization).

El botón **Field** de la barra de herramientas (o el comando **Field Visualization**) grafica los arreglos de datos guardados en el archivo: `NodalData`, `ElementalData` y `ConditionalData` para `.mdpa`, y arreglos de datos puntuales/de celda para cada formato VTK y de malla. Mientras se muestra un campo, la malla base se atenúa a alámbrico para que el coloreado o los glifos destaquen.

## El panel

![El panel Field: selectores de variable y modo, desplegable de mapa de colores, leyenda en vivo, y una malla coloreada por un escalar nodal](https://raw.githubusercontent.com/loumalouomega/VSCode-MDPA-Preview/master/images/field-contour.png)

- **Variable**: elija cualquier arreglo guardado. El desplegable etiqueta cada uno con su fuente (Nodal / Elemental / Conditional) y rango (escalar / vector), más su unidad cuando el archivo declara una (`p [m²/s²]`).
- **Unit**: cuando se conocen las dimensiones del campo, cambie la visualización entre unidades SI de la misma dimensión (Pa/kPa/MPa, m/mm/km, …). Solo vista: el coloreado, la leyenda, la barra escalar y las entradas de rango/iso/umbral siguen, mientras las muestras guardadas nunca cambian.
- **Modes**: Contour, Quiver, Isosurface, Threshold y Deformed shape (véase abajo). Cada uno es un **alternador independiente**, así que puede combinar cualquiera a la vez (p. ej. Contour + Quiver, o Deformed + Contour). Los modos que no aplican a la variable actual están deshabilitados (Quiver / Deformed necesitan un vector; Isosurface necesita un escalar).
- **Component**: para un campo vectorial con Contour, Isosurface o Threshold activos: coloree/umbralice por Magnitude (predeterminado), o por un único componente X/Y/Z. Quiver siempre colorea por magnitud.
- **Colormap**: Rainbow (jet, predeterminado), Viridis, Plasma, Inferno, Magma, Cividis, Turbo, Cool-warm, Blue-Orange, Spectral, HSV o Grayscale. La elección impulsa el coloreado 3D, la **leyenda** del panel y la barra escalar opcional en la escena.
- **Range**: el rango de color por defecto es el rango de datos del campo; escriba su propio mín/máx para anularlo (el botón de reinicio restaura el predeterminado), o arrastre la ventana sobre el histograma bajo las entradas (los bordes redimensionan, el medio mueve, doble clic reinicia; los conteos fuera de la ventana se leen en cada extremo). Marque **Log scale** para un mapeo logarítmico (solo disponible cuando el rango es estrictamente positivo), y elija un conteo de **Bands** (Continuous, 5, 10 o 20) para pasos de color discretos en lugar de un gradiente suave.
- **Show scalar bar in scene**: dibuja una leyenda directamente en la vista 3D (abajo a la derecha) en lugar de solo en el panel. A diferencia de la leyenda del panel, esta la captura el botón **Screenshot**; déjela apagada y una captura aun así obtiene una leyenda compuesta automáticamente.

## Mapas de colores

El control de mapa de colores lista los doce mapas incorporados más 27 presets de ParaView (divergentes, secuenciales, arcoíris), agrupados por categoría. Escriba en el cuadro de búsqueda para estrechar la lista y marque **Colour-blind safe only** para conservar solo los mapas calificados como seguros por sus fuentes publicadas (marcados ✓). La leyenda, la barra escalar en la escena y la incrustación en capturas usan el mapa elegido.

## Contour

Coloree la malla por un escalar. Los campos nodales se dibujan como datos puntuales interpolados suaves; los campos elementales/condicionales se dibujan planos por celda. **Los campos vectoriales se colorean por magnitud.** En una malla volumétrica, las caras de frontera heredan el valor de su celda poseedora.

## Quiver

Dibuje glifos de flecha orientados y escalados por un campo **vectorial** —en los nodos para datos nodales, o en los centroides de celda para datos elementales/condicionales— coloreados por magnitud. El deslizador **Arrow scale** ajusta la longitud del glifo para que las flechas se lean claramente cualesquiera que sean las unidades del campo.

## Isosurface

![Modo Isosurface: la superficie donde un escalar iguala el valor iso del deslizador, cortando a través de la malla alámbrica](https://raw.githubusercontent.com/loumalouomega/VSCode-MDPA-Preview/master/images/field-isosurface.png)

Extraiga la superficie donde un **escalar** iguala un **iso value** impulsado por deslizador. En mallas volumétricas esto usa marching tetrahedra (cada celda descompuesta en tets); las mallas 2D y de superficie recurren a **iso-lines**. Un spinner **Count** agrega más valores espaciados uniformemente, cada uno con su propio deslizador arrastrable independientemente, para que pueda ver varias isosuperficies a la vez: arrastre cualquier deslizador para barrerlo a través del campo; las superficies se reconstruyen en vivo.

**Export isosurface…** escribe la(s) isosuperficie(s) a los valores actuales como un archivo de malla (`.vtu`, `.vtp`, `.stl`, `.ply` y cualquier otro formato exportable). El archivo porta los campos nodales interpolados, los campos por celda de cada celda padre, `ISO_VALUE` e `ISO_INDEX`, y —para que una cara pueda rastrearse de vuelta— `SOURCE_ENTITY_ID` / `SOURCE_ENTITY_KIND`, la celda de su malla de la que fue cortada. Los ids de nodo y celda en el archivo son nuevos. Un campo de celda (elemental) es constante por tramos y no tiene conjunto de nivel, así que se rechaza por nombre; promedie primero a los nodos.

## Threshold

Muestre solo los Elements/Conditions cuyo valor cae dentro de una ventana editable **"Show only" [min, max]**: todo fuera de ella se oculta, del mismo modo en que Clip oculta geometría pero impulsado por valor de campo en lugar de posición. Para un campo **nodal**, un selector **Rule** elige si una celda necesita *todos* sus nodos en rango, o *alguno* de ellos. Combine con Contour para colorear las celdas supervivientes por el campo, o déjelo sin colorear para solo aislar una región (p. ej. «solo los elementos sobre el límite elástico»).

**Export region…** convierte esa ventana en un archivo de malla —una extracción real en lugar de una vista—. La región conserva sus **ids, grupos, campos y Properties originales**: las conditions y geometries que aún yacen sobre ella permanecen, los SubModelParts y campos se estrechan a lo que sobrevive, y las restricciones que alcanzan fuera se descartan y cuentan. El mensaje declara la cuota seleccionada del volumen (área, o longitud, para una malla de menor dimensión). **Export boundary…** escribe en su lugar la superficie de frontera de la región (con ids nuevos). La ventana es absoluta, en las unidades propias del campo; la herramienta `mesh_derive` también acepta una ventana *normalizada* contra un rango de referencia fijo explícito —el reescalado por fotograma contra el rango propio del fotograma es opt-in, porque cambia el umbral físico de un paso temporal al siguiente—.

## Rangos de color honestos

Un campo constante dentro del redondeo del solver se dibuja en un solo color y su leyenda dice `constant: v`. **Symmetric range** mapea −max|value| … +max|value| para que el cero quede en el centro del mapa de colores (activado por defecto para mapas de colores divergentes hasta que usted lo cambie). La leyenda siempre imprime el mínimo y máximo verdaderos del campo junto al rango de mapeo, así que un rango manual o simétrico nunca oculta lo que alcanzan los datos. **Show extremes** marca el nodo o celda que porta cada extremo (mínimo azul, máximo rojo; los valores son valores de nodo/celda, no interpolados) y **Go to** lo encuadra y abre Inspect en él.

## Deformed shape

Deforme la geometría por un campo **vectorial** para visualizar desplazamiento —la vista estándar de posproceso FE—. La deformación tiene su propio selector **"Deform by"** (independiente de la variable de coloreado), así que puede deformar por `DISPLACEMENT` mientras colorea por un escalar de tensión, y un deslizador **Warp scale** exagera o amortigua el movimiento. **Auto scale** (activado por defecto para un desplazamiento vectorial) dibuja el desplazamiento mayor a alrededor del 10 % del tamaño del modelo, redondeado hacia abajo a un factor 1/2/5 × 10ⁿ y mostrado como "Auto (×2000)"; se toma del fotograma en pantalla cuando el modo se activa y se retiene mientras recorre la línea temporal, y mover el deslizador lo desactiva. La deformación es *global*: con Deformed shape activado, Contour, Quiver e Isosurface renderizan todos sobre la geometría deformada. **Undeformed outline** dibuja las aristas de las capas base en las coordenadas originales sobre la superficie deformada —la referencia alámbrica contra la que se lee la forma deformada (las superficies 2D dibujan cada arista; los sólidos dibujan aristas de frontera y de pliegue)—. Sigue al panel, al plano de recorte y a la visibilidad de capas, nunca es elegible, y desaparece con el modo. Combine Deformed + Contour para el gráfico canónico «forma deformada coloreada por desplazamiento». Un **escalar nodal** también se ofrece en el selector "Deform by" (como "height along Z"): eleva la malla a lo largo de +Z por el escalar por la escala de deformación, lo que convierte un campo 2D en un relieve. Mientras está deformado, **Inspect** en un nodo muestra coordenadas base, coordenadas deformadas a la escala actual y el desplazamiento verdadero lado a lado, y **Measure** informa una distancia de dos clics sobre las coordenadas base y sobre las deformadas.

::: tip
Véase también [Tamaño de malla](./mesh-size) para una vista afín a Field del tamaño de malla por nodo y por elemento, con una caja-bigotes de la distribución de tamaños de elemento.
:::

::: tip
Para una serie temporal Kratos, la variable activa, el modo y el mapa de colores se preservan al recorrer la [línea temporal](./timeline), así que un campo se anima a través de los pasos.
:::

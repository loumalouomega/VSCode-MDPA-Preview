# Navegación y orientación

> Esta página es una traducción al español de la [versión en inglés](/guide/navigation).

Toda vista previa porta ayudas de navegación siempre activas, más exportación de capturas y búsqueda por ID.

![El cubo de orientación con flechas de ejes X/Y/Z en la esquina superior izquierda, y el dock de navegación en pantalla a lo largo de la parte inferior](https://raw.githubusercontent.com/loumalouomega/VSCode-MDPA-Preview/master/images/navigation.png)

## Cubo de orientación y flechas de ejes

El cubo de la esquina superior izquierda sigue la vista activa. Pulsa una cara, una arista biselada o una esquina para elegir una de las 26 vistas. Los triángulos giran la vista 45° y las flechas curvas la rotan 90° sobre su eje. El cubo pequeño elige la vista isométrica y el círculo muestra el lado opuesto. Pulsa el extremo de un eje para mirar en la dirección X (rojo), Y (verde) o Z (azul).

## Controles de navegación

Un **dock** flotante aparece en el centro inferior de la ventana gráfica una vez que un modelo carga —una fila de los controles cotidianos, que se envuelve a dos filas en una ventana estrecha—:

- **Reset view**: vuelta a la vista frontal predeterminada (mirando hacia −Z, +Y arriba), encuadrada al modelo.
- **Fit**: encuadra toda la geometría visible, conservando la orientación actual (igual que el botón **Reset** de la barra de herramientas).
- **Zoom out / Zoom in**: desplaza la cámara (×0,8 / ×1,25); mantenga pulsado para zoom continuo.
- **Shaded | Wire**, el grupo **Clip** y el botón **Persp / Ortho**: véase [Extras](#extras).
- **⋯** abre un popover sobre el dock (haga clic fuera o pulse `Esc` para cerrar; hacer clic dentro lo deja abierto):
  - **Rotate**: un selector de paso (15° / 45° / 90°) y cuatro flechas que orbitan la cámara (azimut / elevación); mantenga pulsado para rotación continua.
  - **Pan**: cuatro flechas que trasladan el plano de la cámara (paso proporcional al nivel de zoom actual).
  - **Clip**: **Flip**, y las entradas de normal X / Y / Z cuando el eje **Free** está seleccionado.
  - **Appearance**: el selector de tema de escena (de VS Code) y el deslizador global de opacidad del modelo.
  - **View**: **Center on model** (recentra el punto focal sobre los límites visibles sin cambiar el ángulo de órbita ni el zoom) y el alternador **Edges**.
- El chevrones al final colapsa todo el dock a un único botón pequeño.

Cada control es alcanzable desde el teclado, y todos son locales a la webview: sin viaje de ida y vuelta al host de la extensión. Cada uno también puede escribirse en la [línea de comandos inferior](/guide/command-line) (en inglés) (`view top`, `layout 1x2`, `clip on axis=x pos=0.5`, `ortho on`).

## Retícula de fondo

![La retícula de fondo: una caja envolvente etiquetada con ejes X/Y/Z y marcas de graduación alrededor de la malla](https://raw.githubusercontent.com/loumalouomega/VSCode-MDPA-Preview/master/images/grid.png)

El elemento **Grid** en el menú **View ▾** alterna una retícula de caja envolvente con ejes X / Y / Z etiquetados y marcas de graduación alrededor de la malla —útil para leer coordenadas y escala—. Los colores de etiquetas de ejes y graduaciones se adaptan al tema activo.

## Exportación de capturas

El elemento **Screenshot…** en el menú **View ▾** abre una utilidad de vista previa para posproceso de campos. Elija captura de diseño o de panel enfocado, dimensiones de salida, fondo, leyendas y pies, luego guarde el PNG revisado. Véase [Exportación de capturas](./screenshot-export).

::: tip
La exportación SVG no es posible: la ventana gráfica es un lienzo WebGL rasterizado.
:::

## Buscar entidad por ID

![Find: la entidad buscada resaltada en amarillo mientras el resto de la malla cae a alámbrico](https://raw.githubusercontent.com/loumalouomega/VSCode-MDPA-Preview/master/images/find-entity.png)

El botón **Find** de la barra de herramientas (o el comando **Find Entity by ID**) abre una barra de búsqueda: elija **Node**, **Element**, **Condition** o **Geometry**, escriba un ID, y pulse **Go**. La entidad coincidente se resalta en **amarillo** y la cámara acerca a ella, mientras cada otra capa cae a **alámbrico** para contraste. Cerrar la barra restaura el estado de visualización anterior.

## Inspect

El botón **Inspect** de la barra de herramientas convierte los clics en la malla en una sonda —sin necesidad de id de antemano, a diferencia de Find—. Haga clic en cualquier nodo, elemento o condición y un panel flotante muestra su id, bloque, membresía de SubModelPart, y cada valor de campo definido en él (tanto la entidad clicada como su nodo más cercano, cuando ambos resuelven). La entidad elegida se resalta y un botón **Frame** acerca a ella. Con **View ▸ Constraint links** activado, hacer clic en un enlace esclavo→maestro dibujado inspecciona en cambio esa restricción completa —sus segmentos y cada nodo que nombra se resaltan y el panel enumera sus filas maestro/esclavo—; los clics en cualquier otro lugar siguen eligiendo entidades como siempre.

Dentro del panel, un alternador **Measure** cambia a una herramienta de distancia de dos clics: haga clic en un primer nodo, luego en un segundo, y el panel informa la distancia y Δx/Δy/Δz entre ellos con una línea dibujada en la vista 3D. Mientras mide, **Angle** cambia a tres clics: el panel informa el ángulo en el segundo nodo y la longitud de la trayectoria a través de los tres. **Probe line** toma dos clics para abrir su perfil; clics adicionales extienden la sonda a una polilínea. En una línea temporal, **Follow this node** mantiene el nodo elegido en el mismo punto de pantalla al avanzar, reproducir y grabar —la cámara se traslada con su posición (deformada)—; cualquier movimiento de cámara, cambio de diseño o Escape lo detiene, declarado en la barra de estado mientras está activo.

## Apoyos deslizantes

![Apoyos con líneas inclinadas](../../../images/roller-support.png)

En un caso estático lineal de mecánica estructural, asigna **Roller support (XY)** a un grupo de nodos. Con **Normal to slope**, introduce el ángulo de la pendiente en sentido antihorario desde +X. A 30°, el nodo se desliza por la pendiente y cumple `uy = tan(30°) ux`. Para un apoyo cilíndrico, indica el centro XY del eje paralelo a Z. **Radial** impide cambios de radio. **Tangential** permite que un anillo se dilate sin movimiento circunferencial.

Activa la visualización de condiciones para ver una línea corta en la dirección bloqueada. El apoyo deja libre Z. Restringe por separado los movimientos rígidos restantes. Evita solapar los nodos con otras restricciones y excluye los del eje en los modos cilíndricos. Usa elementos cartesianos y el proceso Python generado. La dirección se fija en la geometría inicial.

## Restricciones multipunto

![Editor de restricciones multipunto](../../../images/manual-mpc.png)

En modo malla, abre **Ver → Restricciones multipunto…** o accede desde las condiciones de mecánica estructural. Si seleccionas nodos antes de abrir el editor, el primero será el esclavo y los demás serán maestros con pesos iguales. También puedes escribir los ID. Elige la variable esclava, añade una fila por grado de libertad maestro e indica los pesos con su signo y una constante opcional. Si dejas una variable maestra en blanco, se usará la esclava.

Por ejemplo, impón al desplazamiento X del nodo 3 la mitad del desplazamiento Y del nodo 1 menos el doble de su desplazamiento X más 3. Revisa la ecuación, elige un SubModelPart si procede y crea la restricción. Inspecciona los enlaces en la vista o despliega las restricciones existentes para buscar y borrar una por ID. Guarda el MDPA para conservar las ecuaciones independientemente del JSON del caso.

Usa grados de libertad disponibles en el solver. Si combinas variables, ejecuta el caso generado de mecánica estructural con su proceso Python. El lector MDPA de Kratos 10.4.3 puede asignar componentes maestros incorrectos al leer solo el MDPA.

Usa `mpc` para abrir el editor. Para crear el ejemplo en la parte Plate, ejecuta

```text
createConstraint slave=3 masters=1,1 weights=0.5,-2 variable=DISPLACEMENT_X masterVariables=DISPLACEMENT_Y,DISPLACEMENT_X constant=3 part=Plate
```

## Extras

- **Clip**: un plano de recorte interactivo para cortar dentro de una malla sólida, en el grupo **CLIP** del dock: el alternador **Off / On**, los segmentos de eje X / Y / Z / Free (**Free** para un corte oblicuo —escriba los componentes X/Y/Z de un vector normal en el popover ⋯), el deslizador de posición con su lectura en vivo, y **Flip** (en el popover) para la dirección. La sección se tapa con una superficie rellena (coloreada por el campo Contour activo, cuando se muestra uno) y sus aristas de intersección con elementos, no solo un recorte hueco. **Export slice…** (en el popover ⋯, mientras Clip está activo) escribe esa sección transversal como un archivo de malla, cortada desde las propias celdas de la malla con meshio++ y portando los campos nodales interpolados y la celda fuente de cada cara (`SOURCE_ENTITY_ID` / `SOURCE_ENTITY_KIND`).
- **Display: Shaded / Wire / Edges**: los segmentos **Shaded | Wire** del dock renderizan todas las capas sombreadas o solo como aristas; **Edges** (en el popover ⋯) alterna las líneas de arista de celda (desactivadas para que una malla transparente se lea como superficies en lugar de una jaula alámbrica).
- **Layer opacity**: pase el cursor sobre cualquier fila del esquema (bloque de malla o SubModelPart) para un pequeño botón de opacidad que abre un deslizador en vivo de 0–100 %.
- **Scene theme**: el desplegable en la sección Appearance del popover ⋯ cambia la ventana gráfica entre paletas Auto, Dark, Light y Scientific.
- **Persp / Ortho**: el botón del dock alterna la cámara entre proyección en perspectiva y ortográfica (paralela).
- **Advanced ▸ Lighting…**: deslizadores globales especular / ambiente / difuso y un alternador de descarte de caras traseras (útil para detectar un elemento lámina invertido desde dentro). **Light** elige una luz frontal que sigue a la cámara (la predeterminada), una luz fija en la escena, o una luz puntual, con deslizadores de azimut y elevación; una luz fija mantiene una arista o una abolladura viéndose igual al orbitar. **Smooth shading** sombrea con normales puntuales promediadas a través de caras que se encuentran a menos del **Feature angle** (predeterminado 30°), para que las aristas duras de una pieza mecánica se mantengan nítidas mientras las superficies curvas se ven suaves; 180° promedia cada cara en un punto. Estos necesitan el renderizador vtk.js.
- **Clip handle**: con **Clip** activado, un plano arrastrable se sienta en el modelo: arrastre su superficie para mover el corte a lo largo de su normal, o su flecha para inclinarlo. El deslizador y la normal numérica se mantienen en paso, y un plano soltado cuadrado a un eje vuelve a ese preset X/Y/Z. Mirando recto hacia abajo de la normal del plano el mango no puede moverse a lo largo de ella; Shift+arrastre verticalmente ahí (o use el deslizador). Solo el renderizador vtk.js.
- **Advanced ▸ Shape history…**: el contorno de un SubModelPart en varios fotogramas de una corrida, dibujado en una vista y coloreado por tiempo (azul = temprano, rojo = tardío), sobre el fotograma actual. Elija la parte, opcionalmente un campo de desplazamiento por el que deformar, y un rango/paso de fotogramas; cancelar conserva los fotogramas ya dibujados, y un fotograma sin la parte se omite por nombre. El formulario **Isovalue** hace lo mismo para un nivel de un campo nodal (elija el campo, un componente o la magnitud, y el nivel; en 3D se dibujan las aristas frontera y características del contorno): un fotograma cuyo campo nunca alcanza el nivel se omite por nombre. Ambos formularios exportan un CSV de fotogramas dibujados y omitidos. Solo visualización.
- **Advanced ▸ Camera Bookmarks…**: guarde la vista actual bajo un nombre y restaurela después; la lista se conserva en la [vista guardada](./view-layers#saved-view) de la vista previa junto a la malla, y un área de texto **Camera JSON** le permite copiar una vista (o pegar una y hacer clic en Apply) para compartir entre sesiones.
- **Standard views**: pulse `1`–`6` para las seis vistas alineadas a ejes (±X/±Y/±Z) o `i` para una vista de esquina tipo isométrica; las mismas vistas que hacer clic en una cara del cubo de orientación.

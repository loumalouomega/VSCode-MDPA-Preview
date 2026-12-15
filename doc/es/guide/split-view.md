# Vista dividida

> Esta página es una traducción al español de la [versión en inglés](/guide/split-view).

**View ▾ ▸ Layout** pone la malla en una, dos o cuatro ventanas gráficas a la vez. Cada panel dibuja la misma malla a través de su **propia cámara, ajustes de campo y plano de recorte**, así que puede mirar el frente y la parte superior a la vez, mantener una visión general del modelo completo junto a un detalle ampliado, o poner dos variables de resultado distintas lado a lado.

![La misma malla en cuatro ventanas gráficas, cada una con su propia cámara, el panel enfocado delineado](https://raw.githubusercontent.com/loumalouomega/VSCode-MDPA-Preview/master/images/split-view.png)

| Diseño | Qué obtiene |
|---|---|
| **Single** | Una ventana gráfica — el predeterminado. |
| **Side by side** | Dos paneles, divididos izquierda/derecha. |
| **Stacked** | Dos paneles, divididos arriba/abajo. |
| **Quad** | Cuatro paneles. |

## ¿Qué panel estoy conduciendo?

Orbitar, desplazar y acercar siempre se aplican al panel **bajo el puntero**: solo mueva el ratón dentro de un panel y arrastre.

Todo lo demás que actúa sobre un panel sin que apunte a él —**Reset**, **Frame** en una capa o en una fila de tabla, los botones de órbita y encuadre del dock de navegación, los atajos de vista `1`–`6` e `i`, los marcadores de cámara, y ahora el **panel Field** y los controles **Clip**— actúa sobre el panel en el que usted *pulsó* por última vez. Ese panel se dibuja con un borde resaltado para que no haya duda, y el cubo de orientación gira para coincidir con él.

Haga clic dentro de un panel para apuntar los paneles a él. El foco es un pestillo, no un hover: sobrevive a mover el ratón fuera del lienzo para alcanzar el panel, que es todo el punto.

## Un campo distinto en cada panel

![Dos paneles de una misma malla, cada uno coloreado por una variable distinta](https://raw.githubusercontent.com/loumalouomega/VSCode-MDPA-Preview/master/images/split-view-fields.png)

El panel Field edita el panel enfocado, así que cada panel porta su propia variable, mapa de colores, componente, rango de color, ajustes log/bandas, valores de isosuperficie, ventana de umbral y deformación. Haga clic en un panel, elija lo que debe mostrar, haga clic en el siguiente y elija otra cosa.

El panel dice qué panel está editando (**Pane 2 of 4**) y ofrece **Copy to all panes** cuando quiere que vuelvan a coincidir. Un panel nuevo se siembra desde el panel del que se dividió, exactamente como su cámara, y luego diverge.

El **plano de recorte también es por panel** —su propio eje (o normal libre), posición y volteo—, así que una sección recortada puede sentarse junto al modelo completo. El alternador Off/On, el deslizador y los botones de eje siempre describen el panel enfocado; mueva el foco y ellos siguen.

## Ocultar una capa solo en algunos paneles

En un diseño dividido cada fila de capa en el esquema tiene un botón **panes** (el icono de retícula, mostrado al pasar el cursor sobre la fila). Abre una casilla por panel: desmarque **Pane 2** y la capa desaparece de ese panel mientras todos los demás siguen dibujándola. Úselo para poner el modelo completo junto al mismo modelo sin su piel, o un SubModelPart resaltado solo en una vista.

La casilla al inicio de la fila sigue siendo el **interruptor maestro**: desmarcarla oculta la capa en cada panel, y marcarla de vuelta restaura exactamente los paneles que había elegido. Una capa oculta en algún panel muestra una pequeña insignia con los paneles en los que *sí* se dibuja (por ejemplo `1·3`), porque los botones de hover no son visibles en reposo.

Cambiar de diseño resiembra cada panel desde el panel en el que trabajaba, exactamente como su cámara y ajustes de campo: si ese panel mostraba la capa, cada panel nuevo la muestra, y usted luego diverge de nuevo. La elección se guarda con los demás [ajustes de vista](./view-layers) y se restaura al reabrir la malla.

## Qué se comparte, y qué no

Por panel: la **cámara**, los **ajustes de campo** y el **plano de recorte**, y —a través del botón panes de arriba— si cada capa se dibuja en él.

Compartido: qué capas existen y sus colores y opacidad, el modo de visualización, la selección, y las superposiciones de análisis (mesh size, spheres, beams, face normals). Eso se edita desde un único árbol de esquema y un panel cada uno, y la demanda era para *campos* y vistas distintos, no para *conjuntos de capas* distintos. La visibilidad de una capa tiene un interruptor maestro con un filtro opcional por panel encima.

La geometría también se comparte. Cada panel envuelve la misma malla en su propia vista de ella en lugar de en una copia, así que cambiar a un diseño de cuatro paneles es instantáneo incluso en un modelo grande. La única excepción es [Compare in split](./compare-split): un panel puede contener un segundo archivo de malla de solo lectura junto al principal, coloreado por el mismo campo donde lo tiene.

::: tip Los IDs de nodo son de un solo panel
Las etiquetas de ID de nodo son HTML dibujado sobre el lienzo, posicionadas proyectando cada nodo a través de una cámara. En una división hay más de una cámara, así que las etiquetas aterrizarían sobre los paneles equivocados: el visor lo dice y las deja apagadas en lugar de dibujarlas en el lugar equivocado.
:::

## Capturas

La exportación de capturas puede capturar toda la retícula o solo el panel enfocado. La exportación de diseño completo conserva cada panel en su región de retícula; la exportación de panel enfocado recorta el panel activo y preserva su cámara y estilo de campo. Un diseño quad es una manera cómoda de obtener frente/arriba/lado/iso en una sola imagen.

La utilidad de capturas coloca una leyenda coincidente en cada panel que tiene una superposición de campo activa, así que los paneles pueden usar campos y mapas de colores distintos. La barra escalar opcional en la escena permanece visible durante la visualización normal y se restaura tras la captura.

## Bajo el capó

Los paneles no son lienzos separados ni documentos separados. Son rectángulos de ventana gráfica sobre la única ventana de renderizado, cada uno con su propia cámara. La geometría de cada capa se construye una vez y se comparte; cada panel solo la envuelve en su propio actor y mapper, que es lo que le permite a un panel portar su propio plano de recorte (un plano de recorte es una propiedad del mapper) sin duplicar la malla. Por eso cambiar de diseño es instantáneo y nada se recarga cuando lo hace.

[Record](./video-recording) usa la misma composición de paneles. Cada panel conserva su cámara inicial y rango de color a través de los pasos de solución capturados; el turntable rota solo el panel enfocado. La revisión y exportación usan las imágenes capturadas sin cambiar la vista dividida en vivo.

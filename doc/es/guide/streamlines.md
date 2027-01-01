# Streamlines

> Esta página es una traducción al español de la [versión en inglés](/guide/streamlines).

**Advanced ▸ Streamlines…** traza las curvas que son en todas partes tangentes a un **campo vectorial nodal** resuelto —VELOCITY, DISPLACEMENT, cualquier campo de 2 o 3 componentes sobre los nodos—, las dibuja sobre la malla coloreadas por velocidad, y las exporta como celdas línea.

## Elegir el campo y las semillas

El campo debe vivir sobre los nodos. Un campo de celda es constante por tramos y no tiene gradiente que seguir, así que se rechaza con un puntero a **Average field**. Dónde empiezan las líneas es uno de:

- **Points**: un `x y z` por línea, o active **Pick seeds** y haga clic en nodos en la escena; cada clic agrega las coordenadas de ese nodo.
- **Line**: un `count` de semillas equidistantes desde `From` hasta `To`, ambos extremos incluidos.
- **Plane**: una retícula `origin + i/(nu−1)·U + j/(nv−1)·V`; un conteo de 1 pone esa fila en el medio. **Use clip plane** rellena los tres vectores desde el plano de recorte del panel enfocado —su posición de deslizador y su tramo— para que las semillas caigan exactamente sobre la sección que está mirando.
- **SubModelPart**: los nodos de la parte y sus hijos, que es la manera natural de sembrar desde una entrada.
- **Whole mesh**: unos **Count** puntos de partida repartidos por la malla.

**Direction** es hacia adelante, hacia atrás o ambas; ambas da dos líneas por semilla, una en cada sentido.

Mientras el panel está abierto, marcadores naranjas previsualizan dónde sembraría el borrador actual (las primeras 1000 como máximo): una parte previsualiza nada, ya que sus nodos ya son visibles en la malla.

## Cómo se traza una línea

El integrador es un Runge–Kutta clásico de cuarto orden en **longitud de arco**, así que un paso es una distancia en lugar de un tiempo y no se encoge donde el flujo es lento. El paso es una fracción (predeterminada 0,25) del tamaño de la celda en la que está la línea. El campo se interpola baricéntricamente dentro de la celda contenedora, encontrada con un localizador construido sobre las propias celdas de la malla; nunca se extrapola fuera de ellas.

Tres topes acotan una línea: **Max steps** (predeterminado 2000), **Max length** (predeterminado cinco diagonales de la caja envolvente) y un límite de semillas de 1000: una petición de más semillas se rechaza en lugar de truncarse silenciosamente.

El trazado corre en un hilo worker, así que la interfaz permanece responsiva mientras trabaja. El botón **Trace** cuenta las semillas al completarse, un **Trace** más nuevo supersede al que corre (un paso de la línea temporal retraza las mismas semillas sobre el nuevo fotograma), y **Cancel** detiene tras la semilla actual —las líneas trazadas hasta entonces se conservan y se informan como resultado parcial—. La cancelación surte efecto entre semillas: una línea muy larga termina antes de que la corrida se detenga.

## Por qué terminó una línea

Cada línea registra uno de estos, y el resumen los cuenta:

| Código | Motivo |
| --- | --- |
| 0 | alcanzó la longitud máxima |
| 1 | alcanzó el número máximo de pasos |
| 2 | salió del dominio |
| 3 | alcanzó un punto de estancamiento — velocidad por debajo de 10⁻⁶ de la magnitud mayor del campo |
| 4 | encontró un nodo que no porta valor |
| 7 | tensiones principales iguales, sin dirección (líneas de tensión) |
| 8 | tensión demasiado pequeña para tener una dirección clara (líneas de tensión) |
| 9 | se cerró sobre sí misma (líneas de tensión) |

Una semilla que no produce segmento alguno —fuera de la malla, o a velocidad cero— se lista con su motivo en el resumen y en la respuesta MCP. Nunca se descarta sin una palabra.

## Cómo se ven las líneas

**Style** cambia la superposición entre **Lines** (un ancho en píxeles) y **Tubes** —una superficie alrededor de cada línea, dimensionada como una cuota de la diagonal de la caja envolvente con una resolución de anillo—, ambas coloreadas por velocidad exactamente como las líneas. El estilo es solo de vista: nunca llega a un archivo, y **Export…** abajo sigue escribiendo celdas línea. Una capa de tubos sobre el presupuesto de dos millones de vértices de anillo vuelve a líneas y lo dice en el panel.

## Lo que esto no es

Son streamlines **estacionarias** del fotograma en pantalla: el campo congelado en un instante. No son las trayectorias que siguen las partículas a través de un flujo cambiante (pathlines), que necesitan interpolación temporal. Las operaciones de edición aplicadas en la barra lateral se respetan, porque el trazado usa la malla tal como está en pantalla. Avanzar la línea temporal retraza las mismas semillas sobre el nuevo fotograma.

## Líneas de la tensión principal

![Líneas de tracción y compresión alrededor de un agujero en una placa traccionada](https://raw.githubusercontent.com/loumalouomega/VSCode-MDPA-Preview/master/images/stress-lines.png)

Ponga **Trace** en **Stress lines** para ver cómo recorren la pieza la tracción y la compresión: alrededor de un agujero o hacia un apoyo. La opción aparece cuando el resultado tiene un tensor de tensiones, como `CAUCHY_STRESS_TENSOR`, en los nodos o en los elementos. Los valores en elementos se promedian antes a los nodos.

Las líneas rojas tiran, las azul claro empujan. Las de tracción siguen la mayor tensión principal donde es positiva; las de compresión, la menor donde es negativa. En una placa o lámina las direcciones están en su plano. Donde ambas tensiones del plano tiran, solo la mayor tiene línea; lo mismo vale para dos que empujan.

Las líneas muestran **solo la dirección**. Su separación depende de dónde empiezan y no mide cuánta fuerza pasa.

**Whole mesh** reparte los puntos de partida por la malla y dibuja cada línea una vez aunque varios caigan en ella. Las demás opciones funcionan como en las líneas de corriente, y cada punto se sigue en ambos sentidos. Una línea termina en el contorno, al cerrarse sobre sí misma, donde la tensión baja del 1 % de la mayor de la malla, o donde dos tensiones principales difieren en menos del 1 % y no tienen dirección. Por eso un bloque con la misma presión por todos lados no da líneas, y el resumen dice por qué.

El tensor debe estar en ejes globales. Los resultados de láminas en los ejes propios del elemento dan líneas erróneas. No se ofrecen las deformaciones.

La exportación lleva `PRINCIPAL_STRESS` (positiva en tracción) y `PRINCIPAL_DIRECTION` en lugar de la velocidad.

## Exportar

**Export…** escribe un nodo por vértice y un elemento `Line2D2N` por segmento. Campos nodales: `STREAM_SPEED`, `STREAM_VELOCITY`, `STREAM_ARCLENGTH`. Campos por segmento: `STREAM_LINE`, `STREAM_SEED` (índice base 0 en la lista de semillas), `STREAM_DIRECTION` (+1 adelante, −1 atrás) y `STREAM_TERMINATION` (los códigos de arriba). `.vtu` conserva todos; un `.vtp` porta solo los nodales.

## Desde un agente o un script

El mismo núcleo corre headless como la herramienta MCP `mesh_derive` con `kind: "streamlines"`: dé exactamente uno de `seedPoints`, `seedLine`, `seedPlane` o `seedPart`, y `timeStep` para elegir un paso de un archivo multi-paso. La respuesta porta los conteos de terminación y las semillas rechazadas, y un trazado largo informa progreso por semilla como líneas de log. Una retícula de plano de recorte no necesita herramienta especial: lea la posición y el tramo del plano y páselos como un `seedPlane` explícito. Véase [MCP Server](/guide/mcp) (en inglés).

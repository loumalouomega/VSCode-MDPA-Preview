# Cortes redondos y de caja

> Esta página es una traducción al español de la [versión en inglés](/guide/shape-cut).

![Un corte redondo junto a un agujero, coloreado por la tensión, con el mismo corte desenrollado en el panel](https://raw.githubusercontent.com/loumalouomega/VSCode-MDPA-Preview/master/images/shape-cut.png)

**Advanced ▸ Analysis ▸ Round or box cut…** corta los elementos de volumen con un cilindro, una esfera o una caja. Sirve para ver la tensión alrededor de un agujero, o la temperatura a una profundidad fija de un eje, donde el plano de **Clip** solo muestra una línea. El comando es **Round or Box Cut…**.

El panel se abre con un cilindro por el centro de la malla. El corte aparece enseguida, y **Hide the mesh around the cut** aparta el sólido. La malla no cambia nunca.

## Elegir un agujero o un eje

Pulse **Pick a round face** y haga clic en un agujero, un eje o una bola. El panel deduce de la malla su centro, eje y radio, y coloca el corte medio elemento dentro del material, porque en la propia cara no hay nada que cortar. Arrastre el control **Radius** para mover el corte hacia dentro o hacia fuera.

La cara debe ser un cilindro o una esfera de verdad: sus nodos pueden desviarse hasta el 0,5 % del radio. Los conos, las caras planas y las superficies libres se rechazan con un motivo. Si se rechaza un clic cerca del borde de un redondeo, haga clic más hacia su centro.

También puede escribir los números. La caja siempre está alineada con los ejes globales.

## Colores y gráfico desenrollado

El corte toma los colores de **Contour** en el panel de campo. Los valores nodales se interpolan en las aristas que cruza el corte. Los valores por elemento son constantes en cada elemento.

Un cilindro coloreado aparece además desenrollado en el panel: el ángulo alrededor del eje va en horizontal y la posición a lo largo del eje, en vertical. 0° apunta hacia +X, o lo más cerca que permite el eje, y hacia +Y cuando el eje sigue X. Las longitudes se cuentan desde **Point on axis**. Señale el gráfico para leer un valor.

## Límites

- Solo se cortan los elementos de volumen lineales y los nodos de esquina de los cuadráticos. Una malla de láminas o vigas no tiene nada que cortar.
- El corte se compone de triángulos planos entre puntos que están exactamente en la forma, así que su área queda algo por debajo en una malla gruesa.
- Las aristas de una caja se recortan donde atraviesan un elemento.
- El corte sigue las coordenadas originales, no la vista **Deformed**.
- Un corte que no toca la malla no dibuja nada y da la distancia al nodo más cercano.

## Exportar

**Export…** escribe la superficie de corte (**Cut surface**) con sus valores, o las celdas enteras de dentro (**Cells inside**) o de fuera (**Cells outside**). El corte abarca las partes que tiene a la vista.

La herramienta `mesh_derive` hace lo mismo con el tipo `slice`: dé `cutShape` en lugar de `origin` y `normal`, y `cutSide` para las celdas de un lado. `cutShape: {"part": "Hole"}` toma la forma de un SubModelPart redondo, y `offset` dice cuánto entra el corte en el material.

La forma se guarda con la vista, así que el corte vuelve al abrir de nuevo la malla.

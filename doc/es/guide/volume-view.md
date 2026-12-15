# Vista de volumen

> Esta página es una traducción al español de la [versión en inglés](/guide/volume-view).

Una malla que es una **retícula regular densa** —un archivo de imagen `.vti`, o una retícula escrita por **Advanced ▸ Sample to grid…**— puede dibujarse como datos de imagen en lugar de como la superficie de sus celdas. **Advanced ▸ Volume view…** abre el panel.

El panel aparece solo cuando el modelo abierto es realmente una retícula: cada celda un hexaedro de 8 nodos, nodos equiespaciados en cada eje, sin nodo faltante ni movido y al menos un escalar nodal. En caso contrario lo dice y nada cambia. La vista necesita el renderizador vtk.js; el renderizador VTK-wasm conserva la vista de superficie.

## Mostrar como

- **Surface**: la vista ordinaria (la predeterminada); seleccionarla restaura la imagen exactamente.
- **Volume**: un volumen por trazado de rayos coloreado por el **Scalar** y el **Colormap** elegidos. La curva **Opacity** decide qué es transparente: haga clic en la curva para agregar un punto, arrastre un punto para moverlo, doble clic en un punto interior para quitarlo, o parta de un preajuste (ramp, inverse ramp, shell, faint).
- **Slices**: tres cortes ortogonales, cada uno con su propia casilla de activación y deslizador de posición.
- **Iso**: hasta cuatro isosuperficies marching-cubes, cada una con su propio deslizador de valor, coloreadas desde el mismo mapa de colores.

Un contorno fino enmarca la retícula en cada modo.

## Lo que no hace

Es solo visualización. Las celdas, los campos y cada exportación son la malla que abrió; las ediciones que aplique siguen actuando sobre esa malla. El modo, el escalar, el mapa de colores, la curva de opacidad, los cortes y los valores iso se conservan en la vista guardada y se restauran tras una reconstrucción o cambio de diseño. Hacer clic para inspeccionar una entidad es una función de la vista de superficie.

Las decisiones y mediciones detrás de esto, y los módulos vtk.js que se evaluaron y quedaron fuera, están en el `doc/vtk-js-evaluation.md` del repositorio (en inglés).

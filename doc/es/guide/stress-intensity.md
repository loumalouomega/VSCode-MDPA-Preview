# Intensidad de tensiones

> Esta página es una traducción al español de la [versión en inglés](/guide/stress-intensity).

¿Es segura una grieta con esta carga? **Avanzado ▸ Intensidad de tensiones…** lee el factor de intensidad de tensiones K a lo largo del frente de una grieta hecha con [Insertar grieta](./mesh-editing.md#insert-crack), a partir de un caso resuelto, y lo compara con la tenacidad del material.

![Intensidad de tensiones: el panel con K a lo largo del frente según las dos estimaciones y la tenacidad, y el frente de la grieta en la pieza con su punto máximo marcado](https://raw.githubusercontent.com/loumalouomega/VSCode-MDPA-Preview/master/images/stress-intensity.png)

## Uso

1. Inserte la grieta, ejecute **Lineal → Cuadrático** para un mejor resultado y resuelva el caso con un material elástico lineal y desplazamientos pequeños.
2. Abra los resultados y **Avanzado ▸ Intensidad de tensiones…**. Los resultados en un archivo `.vtk` no llevan SubModelParts, así que elija la **Malla** con la que se resolvió el caso.
3. Indique el **Módulo de Young** y el **Coeficiente de Poisson** del material alrededor de la grieta. Si las caras de la grieta están cargadas, indique también la **Presión en las caras**: sin ella la energía es errónea.
4. Indique la **Tenacidad** si la conoce y pulse **Calcular**.

El gráfico recorre el frente. Señálelo, o use las flechas, para leer un nodo y verlo marcado en la pieza. **Exportar CSV…** guarda todos los nodos.

K está en las unidades de la malla y los resultados juntos. Newtons y milímetros dan MPa·√mm; divida por 31,62 para MPa·√m.

## Dos estimaciones

- **De la energía**: la energía que se liberaría si el frente avanzara un poco, integrada en los elementos de su alrededor con cuatro radios. Reúne apertura, deslizamiento y desgarro. Confíe primero en esta.
- **De la apertura**: cuánto se han separado las dos caras. Divide K en **apertura**, **deslizamiento** y **desgarro**.

Usan partes distintas de la solución, así que su acuerdo es una comprobación. El panel avisa si la energía cambia con el radio, o si las dos difieren más de lo que explican los elementos.

| Grieta circular en un bloque grande | Energía | Apertura |
|---|---|---|
| Elementos lineales, diez en el radio | 4% menos | 18% menos |
| Elementos lineales, veinte en el radio | 2% menos | sin medir |
| Elementos cuadráticos, diez en el radio | 1% menos | 4% menos |

La tabla compara casos resueltos con Kratos 10.4.3 con el valor exacto K = 2σ√(a/π). Una grieta inclinada 45°, que se abre, desliza y desgarra a la vez, quedó a menos del 3%, y una abierta por presión en sus caras a menos del 4% de la energía exacta.

## Límites

- Cerca de los extremos de un frente que sale de la pieza no vale ninguna estimación. Esos nodos se dibujan como círculos vacíos y nunca cuentan como máximo.
- Se rechazan los resultados con deformación plástica o daño, o con grandes deformaciones. K no tiene sentido ahí.
- Solo tetraedros alrededor del frente, y un único material.
- Se avisa si las caras de la grieta se penetran. Sin contacto entre ellas los valores no significan nada.
- El veredicto compara una carga con una tenacidad. No dice nada del crecimiento con cargas repetidas.

La línea de comandos acepta `crackIntensity` para abrir el panel, y la herramienta MCP es `mesh_crack_intensity`.

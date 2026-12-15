# Integrales de campo

> Esta página es una traducción al español de la [versión en inglés](/guide/field-integrals).

**Advanced ▸ Field integrals…** informa el total y la media de cada campo por celda sobre la malla —la masa total de un campo de densidad, la potencia total de un campo de flujo de calor, un volumen ocupado— para la malla completa **y** para cada región nombrada.

Cada suma está ponderada por la propia longitud, área o volumen de la celda. Ese es el punto entero: una media simple sobre celdas ponderaría una astilla igual que al elemento vecino cien veces su tamaño, que no es lo que «la densidad media» significa.

## El desglose por región

El panel muestra una fila en negrita **whole mesh**, luego una fila por región nombrada, que aquí significa una por bloque de entidades y una por SubModelPart. Así que «¿cuál es la masa total de la parte `Rotor`?» se responde sin recortar nada primero.

Una regla a tener en mente al leerlo:

> **Las regiones se solapan; no particionan.** Una celda que pertenece a dos SubModelParts contribuye por completo a ambos, así que las filas de región no necesitan sumar la fila de la malla completa.

Eso es comportamiento correcto para grupos solapados —una celda realmente está en ambas partes—, pero parece un error aritmético si esperaba una partición.

## Columnas

| Columna | Significado |
|---|---|
| **total** | Σ (valor × medida de celda) |
| **mean** | total ÷ medida — la media ponderada por medida |
| **measure** | la longitud/área/volumen sumado efectivamente integrado |
| **cells** | cuántas celdas contribuyeron; `12 (−1)` significa que una fue excluida |

Un campo vectorial se integra componente por componente, y sus celdas muestran una tupla. Los valores se muestran a seis cifras significativas, cambiando a notación exponencial en los extremos; el valor completo está en el tooltip de cada celda.

## Celdas omitidas

Una celda cuya medida no puede calcularse, o un componente cuyo valor no es finito, se excluye del numerador **y** del denominador de ese componente —nunca recibe un peso de reserva de 1—. Por eso:

- la columna **measure** puede ser menor que la medida total propia de la malla, y
- dos componentes del mismo campo pueden legítimamente mostrar medidas distintas.

Excluir en lugar de rellenar con cero es lo que mantiene significativa la **media** en un campo parcialmente `NaN`, en lugar de arrastrarla hacia cero con celdas que no portan información alguna.

## Campos nodales

La integración está ponderada por medida de celda, así que necesita un valor por celda. Un campo nodal se rechaza por nombre; ejecute primero **Average field** en la dirección `nodal → elemental`, y luego integre el resultado.

## Resultados axisimétricos

El selector **Integrate** por defecto lee el plano. Para un resultado guardado sobre el plano r–z, elija **Revolved about x** o **Revolved about y** para ponderar cada celda por 2πr (los campos nodales integran entonces con pesos lumped exactos). Cuando el caso guardado de la malla usa una formulación axisimétrica, el selector arranca en el eje de esa formulación —los elementos axisimétricos estructurales y MPM toman el radio de x (revolucionado sobre y), el elemento axisimétrico fluido de y (revolucionado sobre x), siguiendo las propias fuentes de elementos de Kratos— y aún puede anularlo, incluida la lectura plana de vuelta. El eje nunca se adivina desde la geometría.

## Exportar

**Export CSV** escribe lo que muestra el panel —una fila de malla completa más una fila por región, por variable— a un archivo `.csv`. Los valores son crudos, no redondeados para visualización.

## Desde un agente

Los mismos números están disponibles a través del servidor MCP como [`mesh_field_integrate`](/guide/mcp) (en inglés), con una lista opcional de nombres de campo —omítala para integrar todo lo que la malla porta—.

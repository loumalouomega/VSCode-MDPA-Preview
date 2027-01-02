# Elementos viga / línea

> Esta página es una traducción al español de la [versión en inglés](/guide/beam-elements).

Un pórtico, una cercha o una jaula de refuerzo no está hecha de triángulos —está hecha de **elementos línea**, cada uno representando un miembro con una sección transversal—. Kratos los escribe como `TrussElement3D2N`, `CrLinearBeamElement3D2N` y similares.

**Advanced ▸ Beams…** los renderiza como tubos reales en lugar de filetes.

![Un pórtico dibujado como tubos: columnas gruesas y viga, diagonales delgadas, y una condition línea aún dibujada como línea simple](https://raw.githubusercontent.com/loumalouomega/VSCode-MDPA-Preview/master/images/beams.png)

## Por qué un renderizado dedicado

Una celda línea no tiene extensión. Dejada a la ruta ordinaria se dibuja como una **polilínea de pantalla de ancho fijo**: el mismo puñado de píxeles sea el miembro una tirante de 6 mm o una viga de 600 mm, y el mismo ancho por mucho que aleje el zoom. Un pórtico de secciones muy distintas se ve como un alámbrico de palitos idénticos.

Los tubos se escalan en el espacio del *modelo*, así que se comportan como geometría: crecen al acercar el zoom, una columna pesada visiblemente supera a una diagonal esbelta, y la estructura se ve como lo que es.

## De dónde viene la sección

**Del bloque `Properties`, cuando lo tiene.** Aquí es donde Kratos realmente guarda la sección de un miembro —`CROSS_AREA`, junto a `I22`, `I33` y el resto— y cada fila de elemento ya nombra el id de propiedad que usa. El radio dibujado es el circular-equivalente, `sqrt(A / π)`.

```
Begin Properties 1
    DENSITY 7850.0
    CROSS_AREA 0.0201
End Properties

Begin Elements CrLinearBeamElement3D2N
1 1 1 2
End Elements
```

**De un campo `ElementalData CROSS_AREA`**, si la malla porta uno en su lugar —útil para una malla que llegó por un formato sin concepto de Properties—.

**De una constante, en caso contrario.** El panel sugiere una —un veinteavo de la longitud mediana de elemento— y dibuja cada celda sin sección a ese tamaño.

La sección se resuelve **por celda, no por bloque**. Eso importa más de lo que parece: los bloques repetidos `Begin Elements <Name>` se fusionan en una sola capa, así que una capa rutinariamente contiene miembros con varias Properties distintas. En el ejemplo de arriba, las diagonales y la tirante viven en un solo bloque fusionado y aun así reciben sus propias secciones.

## Perfiles: rectángulos y vigas I

Un nombre de sección en `Properties` dibuja más que un tubo. `SECTION_TYPE` (la lectura propia de esta extensión —Kratos no define tal variable, y nunca se escribe de vuelta) selecciona la forma, y las inercias la dimensionan:

```
Begin Properties 2
    CROSS_AREA 0.01
    I22 8.33e-06
    I33 8.33e-06
    SECTION_TYPE RECT
End Properties
```

- **`SECTION_TYPE RECT`** con `I22`/`I33` dibuja un tubo rectangular, `h = √(12·I33/A)` por `w = √(12·I22/A)`.
- **`SECTION_TYPE I`** con `I22`/`I33` dibuja una viga I, resuelta con grosor de ala y alma iguales.
- **Cualquier otra cosa —o dimensiones que se niegan a resolverse— dibuja el círculo equivalente**, `d = 2·√(A/π)`, y el panel dice qué celdas son equivalentes.

Rotar el eje y local de un miembro rota su perfil dibujado con él: el marco viene de un campo `ElementalData LOCAL_AXIS_2` cuando la malla porta uno, si no de la regla propia de Kratos (z global × eje de viga, con casos especiales verticales) rodada por `ANG_ROT`. **Advanced ▸ Local axes…** dibuja ese marco por elemento —X rojo, Y verde, Z azul—, para que una sección mal orientada sea visible antes de ser un resultado equivocado.

Las proporciones ala/alma de la viga I son fijas (una convención de visualización, declarada en el panel); la altura y el ancho por celda vienen de las inercias resueltas, y **Thickness** multiplica la sección como antes.

## Lo que *no* se dibuja como tubo

Esta es la mitad importante. Una celda línea es también la forma que toma una **frontera 2D**: una piel `LineCondition2D2N` alrededor de una placa, o una `WallCondition2D2N` alrededor de un dominio fluido, es topológicamente idéntica a una cercha. Así que el renderizado se activa solo cuando la malla le da un motivo:

- La malla debe declarar un `CROSS_AREA` genuino. Una malla sin ninguno —un alámbrico `.obj` importado, un conjunto de aristas extraído, una piel fluida— permanece como líneas simples.
- Solo los **Elements** cuentan para activarlo. Una condition de frontera referencia rutinariamente el mismo id de propiedad que la parte que acota, así que una condition sola nunca voltea el renderizado para toda la malla.

Aun así puede dibujar conditions línea deliberadamente: abra el panel y active **Line conditions**.

## El panel

- **Show beams**: alterna los tubos. **Frame** acerca a ellos.
- **Thickness**: un multiplicador sobre el *radio* de cada tubo. La longitud siempre permanece la propia del elemento, así que un miembro nunca se despega de sus nodos extremos.
- **Constant radius**: usado para celdas sin `CROSS_AREA` (y para todas cuando la malla no declara ninguno). Prellenado con la sugerencia.
- **Line conditions**: dibuja también Conditions y Geometries línea. Desactivado por defecto, por el motivo de arriba.
- **Detail**: teselación del cilindro (6 / 8 / 12 / 24), mostrada solo mientras Clip está activo; por encima de ~50 000 tubos el panel advierte contra los ajustes más finos. En caso contrario ambos renderizadores dibujan cilindros por trazado de rayos, que no necesitan teselación. Un tubo por trazado de rayos se recorta por su centro, así que mientras Clip está activo los tubos cambian a cilindros teselados para cortarse exactamente por el plano.
- **By section**: colorea los tubos a través de los mapas de colores y leyenda habituales, para que un pórtico con miembros graduados se lea de un vistazo. Solo se ofrece cuando las secciones realmente varían.

Los tubos siguen la [deformación](./field-visualization) como todo otro glifo, así que un pórtico desplazado dibuja miembros desplazados.

## Leer la sección en otro sitio

Los valores de `Properties` ahora se analizan, así que también son visibles headless. La herramienta MCP [`mesh_info`](./mcp) los informa como una sección `properties`, más una sección `beams` que describe las celdas línea:

```json
{
  "properties": [{ "id": 1, "values": { "DENSITY": 7850, "CROSS_AREA": 0.0201 } }],
  "beams": { "cells": 8, "sectioned": 7, "elementsSectioned": 6, "suggestedRadius": 0.18 }
}
```

`sectioned` cuenta cada celda línea que resuelve una sección; `elementsSectioned` es el conteo más estricto sobre el que puerta el visor. Una malla donde ambos difieren agudamente es normalmente una frontera que comparte las Properties de una parte estructural. Un objeto `sections` junto informa los datos de sección por `Properties` que leen las capas de losa y de perfil (`thickness`, `shellOffset`, `crossArea`, `i22`, `i33`, `torsionalInertia`, `angRot`, `shape`), el conteo de celdas lámina, y las celdas viga sin marco local resoluble.

## Límites que vale la pena conocer

- **Un área de sección desnuda dibuja un círculo.** Sin `SECTION_TYPE` + inercias resueltas no hay nada por lo que orientar un perfil —una viga I necesita un ángulo de rodado sobre su propio eje, que el área sola no porta—. El panel lista los equivalentes.
- **Una línea cuadrática se dibuja recta.** Su nodo medio se descarta y el tubo corda sus dos nodos extremos, exactamente como ya hacía la línea subyacente.
- **`Line2D3` y `CrLinearBeamElement3D3N` se leen como triángulos.** Un nombre de la forma `<X>3D3N` es ambiguo —`Element3D3N` es un triángulo mucho más a menudo que una viga cuadrática— y la extensión lo resuelve así. Solo un nombre sin sufijo como `Line3` se lee como una arista cuadrática.
- **La sección se lee, no se escribe.** No hay operación que edite `CROSS_AREA`: pertenece al bloque `Properties`, que un Save emite desde el modelo para que el viaje de ida y vuelta lo preserve. La constante del panel es una ayuda de visualización, no dato de malla.

## Comprobar barras de acero

**Steel check**, en Section Designer, da el aprovechamiento de cada barra de acero de una estructura resuelta según EN 1993-1-1, con la comprobación que gobierna, su posición y la combinación de cargas. También dimensiona las soldaduras en ángulo de los extremos. Un cálculo sísmico se puede combinar con las cargas permanentes. En [Steel member check](https://github.com/loumalouomega/VSCode-MDPA-Preview/blob/master/BEAM_SECTIONS.md#steel-member-check) se explica qué cubre y qué deja fuera: el pandeo lateral no se comprueba. `steel_member_check` hace lo mismo sin ventana.

## Conservar las rótulas de las vigas

Al guardar un MDPA, Mesh escribe el tamaño de los vectores elementales `LOCAL_AXIS_2` y `CONDENSED_DOF_LIST`, incluso si se libera un solo giro. Separa las listas de distinta longitud en bloques distintos como hace la exportación de CAD. Mesh guarda cada bloque como un campo rectangular. Si mezclas longitudes en un bloque, el relleno con ceros puede liberar una traslación en Kratos.

En el ensayo estático de KKSS con `CrLinearBeamElement3D2N`, el eje local 2 sigue la altura del perfil. Las tres muestras de `FORCE` y `MOMENT` son interiores. Para comprobar el momento en el extremo de un tramo sin carga distribuida, extrapola el diagrama lineal. La primera muestra puede ser distinta de cero aunque exista una rótula.

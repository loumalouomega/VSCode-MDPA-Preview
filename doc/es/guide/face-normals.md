# Normales de cara

> Esta página es una traducción al español de la [versión en inglés](/guide/face-normals).

**Advanced ▸ Face normals** dibuja una flecha en cada cara de superficie, y en cada cara de frontera de una malla volumétrica.

![Normales de cara dibujadas sobre la piel de una malla tetraédrica, confirmando una orientación hacia afuera consistente](https://raw.githubusercontent.com/loumalouomega/VSCode-MDPA-Preview/master/images/face-normals.png)

## Para qué sirve

Encontrar **elementos invertidos**.

El orden en que una celda lista sus nodos —su *devanado*— decide dos cosas a la vez: hacia dónde apunta la normal de la cara, y el signo del jacobiano del elemento. Una celda devanada al revés tiene por tanto volumen negativo, que un solver de Kratos rechazará de plano o integrará silenciosamente con el signo equivocado.

Nada en las estadísticas de la malla muestra esto. El conteo de nodos es correcto, el de elementos es correcto, las métricas de calidad se calculan desde longitudes y ángulos sin signo y se ven bien. Pero con las normales dibujadas, un elemento volteado es inconfundible: su flecha apunta hacia dentro de la malla mientras toda flecha a su alrededor apunta hacia fuera.

## Qué obtiene

- **Flechas verdes** en el centroide de cada cara, a lo largo de su normal unitaria, escaladas a alrededor del 4 % de la diagonal envolvente del modelo para que se lean a cualquier escala del modelo.
- **Celdas rojas** para todo elemento devanado contra un vecino.
- **Aristas naranjas** a lo largo de cada borde de orificio (una arista usada por exactamente una cara) y **aristas violetas** donde se encuentran tres o más caras —*dónde* la superficie está abierta o no es manifold, no solo cuántos—. La línea de estado cuenta ambos, y [Repair surface](/guide/mesh-editing#repair-surface) (en inglés) los repara.
- Una **línea de estado**: `N face normals — orientation is consistent.` o `N face normals — K element(s) wound against a neighbour (shown in red).`

Las caras interiores de una malla volumétrica se descartan, así que lo que se ve es la piel. Un bloque sólido de flechas a través del interior no diría nada y ocultaría la superficie.

## Cómo funciona la comprobación de consistencia

Dos caras que comparten una arista están devanadas consistentemente exactamente cuando recorren esa arista compartida en direcciones **opuestas** —recorra la frontera de dos triángulos adyacentes y lo verá—. Así que si la misma arista dirigida (`a→b`) aparece en dos caras distintas, una está volteada respecto a la otra, y ambos extremos se informan.

Dos consecuencias que vale la pena conocer:

- Es una prueba **relativa**. Una malla cuyas caras están *uniformemente* de adentro hacia afuera es perfectamente auto-consistente e informa cero problemas. Las flechas mismas son la comprobación de la orientación global: si todas apuntan hacia dentro, toda la superficie está invertida.
- Para mallas **volumétricas** el devanado de las caras de frontera se genera desde el tipo de celda en lugar de leerse del archivo, así que es consistente por construcción y el conteo es normalmente cero. La prueba se gana su lugar en mallas de **superficie** —láminas, pieles extraídas, STL/OBJ importados—, que es de donde realmente vienen los elementos volteados.

Las caras degeneradas (área cero) no tienen normal y se omiten en lugar de dibujarse como una flecha NaN.

## ¿Está la superficie realmente cerrada?

La comprobación de consistencia de arriba no puede responder eso, y los dos fallos son genuinamente distintos: una cara volteada es un problema de *devanado*, un orificio es uno de *topología*. Así que la línea de estado también informa cómo se ve la frontera misma:

- **boundary edges**: aristas usadas por exactamente una cara. Son orificios.
- **non-manifold edges**: aristas donde se encuentran tres o más caras.
- **pares de caras devanados inconsistentemente**: el mismo defecto que muestran las flechas, contado.
- **caras de área cero**: triángulos degenerados.

Cuando los cuatro son cero la superficie se informa como *cerrada, manifold y consistentemente devanada*, que es la precondición para todo lo que necesita un dentro y un fuera: un campo de distancia con signo, una división por level set, un mallador volumétrico, la mayoría de CFD.

Los conteos se dan individualmente en lugar de colapsarse en un pasa/falla, porque «no estanco» no es algo sobre lo que se pueda actuar. **Tres** aristas de frontera son un único triángulo faltante que puede parchearse; **tres mil** son una superficie que nunca estuvo cerrada en primer lugar, y las dos piden respuestas enteramente distintas.

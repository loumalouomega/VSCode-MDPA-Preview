# Vistas previas vinculadas

> Esta página es una traducción al español de la [versión en inglés](/guide/linked-previews).

Compare dos mallas o dos corridas **vinculando** sus vistas previas: abra cada una en su propia pestaña y haga que un punto de vista, un campo, un rango de color, un plano de recorte o un instante de tiempo físico impulse a la otra. Cada ajuste es su propio interruptor, porque «misma cámara, campo propio» y «mismo campo, cámara propia» son comparaciones cotidianas ambas.

## Vincular dos vistas previas

Abra ambas mallas (lado a lado en el editor funciona bien) y luego en cualquiera elija **Advanced ▸ Link previews…** (o el comando **Kratos MDPA: Link Previews…**) y pulse **Link with…**. Elija la otra vista previa de la lista. La vista previa desde la que pidió informa su vista una vez y la otra la adopta; desde entonces un cambio en cualquiera sigue a la otra. **Unlink** lo termina, y cerrar cualquiera de las dos también.

| Ajuste compartido | Qué sigue |
|---|---|
| **Camera** | El punto de vista del panel enfocado. Ambas mallas deben ocupar las mismas coordenadas para que esto se alinee. |
| **Field** | El campo coloreado, su componente y sus modos de visualización —cuando la otra malla tiene ese campo—. |
| **Colour map and range** | Mapa de colores, rango fijo, escala logarítmica y bandas, para que el mismo color signifique el mismo valor. |
| **Clip plane** | Eje, posición y volteo del plano de recorte. |
| **Physical time** | El fotograma en el mismo tiempo físico. |

## Paneles

En un diseño dividido, un cambio entrante se aplica al **Focused pane** (el predeterminado —el panel que el puntero tocó por última vez, el mismo que edita cada panel) o a **All panes**. Informar siempre lee el panel enfocado, así que el alcance solo cambia el lado de aplicación, nunca lo que se envía.

## El tiempo se empareja por tiempo, nunca por número de fotograma

Dos corridas rara vez comparten una rejilla temporal, así que el fotograma 7 de una normalmente no es el fotograma 7 de la otra. Una vista previa vinculada se mueve al fotograma cuyo **tiempo físico** coincide:

- **Exact time** (el predeterminado) necesita un fotograma en ese tiempo; **Nearest within tolerance** toma el más cercano que no esté más lejos que la tolerancia que dé, en la unidad temporal propia de la serie.
- Un empate —un tiempo exactamente a mitad de camino entre dos fotogramas— se rechaza en lugar de adivinarse.
- Un tiempo sin contraparte deja a la otra vista previa donde está, y el panel lo dice bajo **Not synchronised**, junto con el motivo.
- Una serie cuyos pasos son números de paso simples (una serie por nombre de archivo como `Main_0_12.vtu`) no tiene tiempo físico, así que nunca se vincula por tiempo; el panel también lo explica.

## Comparar corridas en bases temporales distintas

Cuando las dos corridas ni siquiera comparten un eje temporal —segundos contra milisegundos, o una corrida que empieza en t = 100 contra una que empieza en t = 0—, fije una **scale** y un **offset**: el par busca `t × scale + offset` para el tiempo `t` de esta vista previa, y luego empareja exacto o el más cercano como de costumbre. La identidad (×1 + 0) es el emparejamiento simple por tiempo físico. El mapeo se declara donde importa: una coincidencia anota qué tiempo mapeado respondió, y un fallo nombra el tiempo mapeado que no tuvo fotograma (no el crudo, que le enviaría a buscar en el eje equivocado). Los empates y los tiempos fuera de tolerancia se rechazan exactamente igual que sin mapeo —una coincidencia mapeada nunca es una coincidencia más silenciosa—.

## Un campo que la otra malla no tiene

Una elección de campo vinculado se aplica solo donde la malla receptora puede cumplirla. Si la otra malla no tiene tal campo, conserva el suyo y el panel lista el campo que no pudo compartirse, en lugar de dejar la visualización en blanco.

## Qué se recuerda

Las corridas comparadas se guardan con la vista (el sidecar `<stem>.kratosview.json`, como rutas relativas a la malla), junto con qué ajustes se compartían. Reabrir la malla la vincula de nuevo en cuanto la otra vista previa está abierta, ahora o después. El sidecar registra solo identidad: nunca abre ni lee el otro archivo.

::: tip Solo vista
Vincular cambia lo que ve, nunca la malla: nada se agrega al historial de edición, ningún documento se marca como no guardado y ningún archivo se escribe además del sidecar de vista.
:::

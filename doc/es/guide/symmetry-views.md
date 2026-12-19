# Vistas de simetría

> Esta página es una traducción al español de la [versión en inglés](/guide/symmetry-views).

Muchos modelos Kratos se resuelven sobre una mitad, un cuarto, un sector o una sección axisimétrica 2D. Las vistas de simetría expanden tal resultado a la pieza completa para su visualización. Son solo de vista: nada se escribe, el historial de operaciones queda intacto, y Save y Export siguen usando la malla que abrió.

Las tres viven en el menú **View ▾** y como comandos de línea (`mirror`, `revolve`, `sector`), y se guardan en el sidecar de vista para que una malla reabierta vuelva con la misma expansión. Son mutuamente excluyentes, y Clip, Slice, Inspect, el panel Field y la línea temporal actúan sobre la vista expandida. Elegir una copia muestra el id de la entidad fuente de la que provino.

Verificado contra resoluciones estructurales reales (`scripts/verify-symmetry/run.mjs`): un cuarto de placa reflejado coincide con la resolución de placa completa en los 81 nodos compartidos componente a componente (diferencia máxima 0, incluido el `Ux` de signo opuesto), una tubería axisimétrica revolucionada conserva campos escalares constantes en sentido circunferencial (diferencia máxima 0) con desplazamiento circunferencial cero y rota el desplazamiento a componentes radial/axial, y cada nodo copia se mapea de vuelta a su nodo fuente. La comprobación de selección de copia en el navegador (`scripts/screenshots/check-mirror-view.mjs`) confirma que elegir una copia reflejada nombra su nodo fuente.

## Mirror

Refleja la malla sobre un plano. Los nodos sobre el plano se comparten, así que una media placa simétrica se vuelve una placa conectada. Los vectores voltean su componente normal y los tensores 3×3 se reflejan como `R T Rᵀ`; otros anchos de campo se copian sin cambios y se informan. Las celdas lineales y cuadráticas se redevanan para que la copia conserve volumen positivo, con los nodos medios laterales y de centro de cara siguiendo su arista o cara. Cada SubModelPart gana además una copia `<name>_mirror` que contiene los nodos y entidades reflejados. El elemento **Mirror view** refleja sobre el plano xmin; las filas **Mirror plane** de abajo eligen el mínimo, máximo o centro de la caja envolvente en cualquier eje, y la línea de comandos acepta `mirror axis= side=` o `at=`; `mirror off` lo desactiva.

## Revolve

Barre una malla axisimétrica planar xy (r ≥ 0) alrededor del eje x o y, con un ángulo inicial, un barrido y un número de capas. Los triángulos se vuelven cuñas y los cuadriláteros hexaedros; las celdas que tocan el eje degeneran a cuñas, tetraedros o pirámides. Vectores y tensores se rotan por capa.

## Sector repeat

Repite la malla `copies` veces alrededor de un eje, cada `angle` grados. Los nodos del eje se comparten; los nodos de costura no se sueldan.

## Explode by SubModelPart

**View ▾ ▸ Explode by SubModelPart** aleja cada SubModelPart de nivel superior del centro del modelo a lo largo de la línea hacia su propio centro. Una celda pertenece a la primera parte superior que la lista; las celdas en ninguna parte se quedan donde están. Los nodos compartidos entre partes se duplican solo en el dibujo, así que la malla, su conteo de nodos y cualquier archivo guardado quedan intactos. Con factor 1 las cajas envolventes de las partes justo dejan de solaparse; el comando `explode factor=1.5 axis=z` cambia el factor o restringe el movimiento a un eje, y `explode off` restaura la vista. Dos partes con el mismo centro no pueden separarse y se informan. Measure se rechaza mientras la vista está explotada, porque las distancias entre partes ya no son reales. La vista es exclusiva con Mirror, Revolve y Sector repeat y se guarda en el sidecar de vista como ellas.

## Extrusión temporal

Para una serie temporal planar xy, **View ▾ ▸ Time extrude** apila los fotogramas seleccionados a lo largo de +z, espaciando cada capa por su tiempo físico multiplicado por la escala (1 por defecto; la línea de comandos acepta `timeExtrude scale=2 stride=1`, y `timeExtrude off` restaura el fotograma original de la línea temporal). Las celdas se convierten en prismas, hexaedros o quads entre capas, y los campos Nodales se trasladan a cada capa —un campo lineal en tiempo y espacio se lee correctamente a lo largo del bloque—. Elegir una copia informa de su fotograma fuente, la expansión se guarda en el sidecar de vista como `view.timeExtrude` y es excluyente con las demás vistas de expansión. El número de fotogramas y el presupuesto de celdas se comprueban antes de dibujar; nada se escribe y Save/Export siguen usando la malla original y el fotograma actual.

## Lo que no está en la vista

La soldadura de nodos de costura aún no se hace, y los SubModelParts reflejados existen solo para la vista Mirror (cada parte gana una copia `_mirror`). Para una malla escrita y expandida use `mesh_derive` con el kind `mirror` o `revolve`.

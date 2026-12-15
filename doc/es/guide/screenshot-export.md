# Exportación de capturas

> Esta página es una traducción al español de la [versión en inglés](/guide/screenshot-export).

Elija **View ▾ → Screenshot…** para revisar y guardar un PNG de la visualización de campo actual. La vista previa es la imagen exacta que guarda **Save PNG…**; tras cambiar un ajuste, actualícela antes de guardar.

Capture todo el diseño de paneles o solo el panel que tiene el foco. La salida puede seguir la ventana gráfica a 1×, 2× o 4×, o usar dimensiones de píxel personalizadas. Cuando una relación de aspecto personalizada difiere de la vista renderizada, la utilidad rellena la imagen para preservar las proporciones de la escena. Las capturas muy grandes se rechazan antes del renderizado para evitar un uso excesivo de memoria de GPU y de lienzo.

Elija el fondo de la escena, blanco, negro, un color personalizado o PNG transparente. Los bordes transparentes conservan el alfa del renderizador. La vista previa usa un tablero de ajedrez para mostrar la transparencia; el tablero no se guarda.

Las leyendas automáticas siguen el mapa de colores y el rango de valores del campo activo de cada panel. Las etiquetas vectoriales identifican el componente o la magnitud seleccionada, y las unidades aparecen cuando las aportan los datos fuente. Las vistas previas transitorias pueden incluir su etiqueta de paso o de tiempo físico. Un título y un pie de foto multilínea son texto de presentación integrado en la exportación y no modifican la malla ni la vista en vivo.

El mismo compositor de leyendas decora los fotogramas grabados. Los ajustes del panel de capturas se aplican a la vista previa de imagen fija; el grabador conserva sus propios ajustes de captura. Use **Use screenshot settings** en Record para copiarlos explícitamente. Los fotogramas capturados luego pueden revisarse y exportarse como [GIF, WebM o una secuencia PNG](/guide/video-recording) (en inglés).

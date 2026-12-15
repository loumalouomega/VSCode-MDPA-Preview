# Grabar GIFs y videos

> Esta página es una traducción al español de la [versión en inglés](/guide/video-recording).

Elija **View ▾ → Record…** para capturar fotogramas, revisarlos y luego exportarlos como GIF, video WebM o una secuencia PNG numerada. El flujo se inspira en [ScreenToGif](https://github.com/nickemanarin/screentogif); no se requiere ninguna aplicación externa de grabación.

## Captura

**Turntable** rota el panel enfocado una revolución completa, también para mallas `.mdpa`. **Time series** captura pasos de solución seleccionados: elija un primer/último paso inclusivo y un paso positivo. Las posiciones de paso en estos controles empiezan en 1.

Expanda **Capture settings** para salida de diseño completo o de panel enfocado, resolución, fondos, leyendas, etiquetas de paso/tiempo, título y pie. Son independientes del panel Screenshot. **Use screenshot settings** copia explícitamente sus ajustes actuales.

La cámara y el rango de color actual de cada panel permanecen fijos a través de los pasos de solución. El resultado grabado conserva un rango compartido entre pasos; si ningún rango se fijó antes de capturar, lo suministra el paso inicial. Los valores fuera de ese rango usan los extremos del mapa de colores. La captura espera a que cada paso cargue y se renderice, y luego escribe su PNG antes de avanzar. La carga lenta afecta el tiempo de captura, no los tiempos de reproducción.

El panel muestra progreso y permite cancelar. Campos/componentes faltantes, archivos fuente cambiados y pasos fallidos detienen la captura y conservan los fotogramas completados. La captura bloquea temporalmente otras interacciones con la escena y restaura la posición original de la línea temporal, la cámara, los campos y el recorte al terminar o detenerse.

## Revisión y recuperación

Recorra los fotogramas capturados, recorte el primero/último y excluya fotogramas individuales. Los fotogramas incluidos conservan su orden original. Fije los FPS de reproducción (12 por defecto), previsualice la selección y elija bucle una vez o para siempre. Las etiquetas de tiempo físico identifican los datos fuente; no cambian las duraciones de reproducción.

Los borradores se guardan en disco en el almacenamiento de la extensión de VS Code, también tras cancelación o fallo de exportación. Reabra Record y elija un **Saved draft** para continuar. **Discard draft** elimina las imágenes capturadas de ese borrador; los archivos exportados no se afectan. Las grabaciones largas o de alta resolución necesitan espacio suficiente en disco. El grabador conserva un número acotado de búferes de píxeles en memoria en lugar de retener toda la animación.

## Exportar

| Formato | Comportamiento |
| --- | --- |
| **Fotogramas PNG numerados** | Imágenes sin pérdida con su alfa original, escritas en una carpeta nueva. Incluye un manifiesto que mapea imágenes a pasos fuente y marcas temporales de reproducción, más instrucciones FFmpeg. |
| **GIF** | Una paleta compartida de hasta 256 colores, tiempos de reproducción fijos redondeados a la precisión de centisegundo del GIF, y bucle una vez/para siempre. Máximo 50 FPS. |
| **WebM** | Codificación VP9 o VP8 cuando el navegador la admite en las dimensiones pedidas. Las marcas temporales explícitas dan la tasa de reproducción elegida sin importar la velocidad de carga. Una sola pasada de reproducción; el bucle pertenece al reproductor. |
| **MP4** | Video H.264 cuando el host puede codificarlo (probado por host y tamaño del borrador —las builds Chromium de código abierto normalmente no pueden, y la opción se oculta entonces con el motivo—). La misma reproducción de tiempos fijos que WebM. |

GIF y video componen las capturas transparentes sobre el **GIF / video matte**, blanco por defecto. Las exportaciones PNG conservan la transparencia. La cuantización GIF y la compresión de video pueden cambiar los colores de píxel; use PNG para imágenes científicas sin pérdida.

Los codificadores vienen incluidos para uso sin conexión. Si el navegador no puede codificar video en absoluto, use GIF o PNG; si solo falta H.264, queda WebM. Cancelar un diálogo de guardado o encontrar un error de codificación/escritura preserva el borrador. «Saved» aparece solo tras que el host termina de escribir la exportación.

La carpeta PNG incluye un comando FFmpeg con los FPS seleccionados y el ancho de nombre de archivo rellenados, para hosts sin codificador de video. Ejecútelo dentro de esa carpeta usando su propia instalación de FFmpeg:

```sh
ffmpeg -framerate 12 -start_number 0 -i "frame_%04d.png" -c:v libvpx-vp9 "output.webm"
```

## Vistas divididas

La captura de diseño completo incluye cada panel y separador, con la leyenda de campo coincidente de cada panel. La captura de panel enfocado incluye solo el panel seleccionado. Un turntable rota solo ese panel y restaura su cámara después. Ambas rutas comparten el [compositor de capturas](./screenshot-export).

Para detalles de implementación, véase [Capture architecture](/capture-architecture) (en inglés).

## Fotogramas clave de cámara

Cuando existen dos o más marcadores de cámara, la lista Source ofrece Camera keyframes. Marque los marcadores en el orden en que deben visitarse y fije los segundos por segmento. La cámara orbita entre marcadores (no corta a través del modelo) y el primer y último fotograma coinciden exactamente con el primer y último marcador. **First/Last keyframe** restringen el rango visitado, y **Pause frames at keyframes** retiene cada cámara visitada durante ese número extra de fotogramas (una pausa en cada marcador antes de moverse). **Advance timeline during flight** (mostrado cuando el resultado tiene más de un paso) reproduce la serie temporal a través del desplazamiento de cámara: el primer fotograma capturado es el primer paso y el último es el último paso, pausas incluidas, con **First/Last step** acotando el rango. Las grabaciones de fotogramas clave se exportan a todos los formatos, MP4 incluido donde el host codifica H.264.

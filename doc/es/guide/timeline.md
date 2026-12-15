# Reproducción de series temporales

> Esta página es una traducción al español de la [versión en inglés](/guide/timeline).

Kratos escribe un archivo por model-part por paso temporal. Abra cualquier archivo de tal serie (VTK, STL, OBJ, PLY o un formato extendido de meshio sin línea temporal en el archivo) y la extensión detecta el patrón de nombre, agrupa los archivos hermanos y carga la serie completa como una animación.

![La barra de línea temporal en la parte inferior de la ventana gráfica: botones de paso, play/pause, deslizador, etiqueta de paso y entrada de fps](https://raw.githubusercontent.com/loumalouomega/VSCode-MDPA-Preview/master/images/timeline.png)

## Gramática de nombres de archivo

Kratos nombra los archivos como `<prefix>_<rank>_<step>.<ext>`. La extensión analiza este patrón —anclado desde la **derecha** para que los nombres de parte puedan contener guiones bajos—, infiere el árbol de prefijos padre/hijo y agrupa los archivos hermanos del mismo directorio en un único modelo de serie temporal. La agrupación es **por extensión**: una serie `.vtk` y una `.ply` con el mismo prefijo nunca se mezclan. Cada fotograma usa su analizador normal, incluidos archivos compañeros para formatos como TetGen y EnSight. El descubrimiento lista nombres de archivo; no analiza cada fotograma de antemano.

## Series en el archivo

Algunas mallas llevan sus pasos dentro de una sola ruta en lugar de en archivos hermanos: Exodus, posproceso GiD, XDMF, MED, CGNS, Tecplot y VTKHDF guardan cada paso en el archivo, una colección ParaView `.pvd` lista un `.vtu`/`.vtp` por paso en su índice, y un caso **OpenFOAM** guarda un paso por directorio numérico de tiempo junto al marcador `.foam`. Estos impulsan la misma barra de línea temporal —dimensionada con `readMeshTimeSteps` y seleccionada con un índice de paso— y una serie en crecimiento la extiende en vivo, incluido un solver que agrega directorios temporales de OpenFOAM mientras la vista previa está abierta.

Gmsh, H5M y `.frd` de CalculiX no califican. Gmsh puede seleccionar un paso pero no puede listar secciones sin etiqueta, las etiquetas indexadas por tiempo de H5M no son un eje temporal, y `.frd` solo puede listar sus pasos leyendo el archivo completo. La geometría transitoria con comodines de EnSight es rechazada. Estos formatos aún pueden usar archivos separados que sigan la gramática de nombres.

## La barra de línea temporal

Cuando se encuentran múltiples pasos temporales, aparece una barra en la parte inferior de la ventana gráfica:

```
◀  ▶  ▶▶  ══════●══════════  Step 4  (2/3)  2 fps
```

- **◀ / ▶▶**: paso atrás / adelante un fotograma.
- **▶ / ⏸**: reproducir / pausar a la velocidad configurada.
- **Deslizador**: arrastre para saltar instantáneamente a cualquier paso.
- Entrada **fps**: velocidad de reproducción (1–30 fps).

Un solo archivo sin pasos hermanos se abre como vista previa estática sin barra de línea temporal.

## El estado se conserva entre fotogramas

La posición de la cámara, la visibilidad de capas, la variable de campo activa, el modo y el mapa de colores se conservan todos al cambiar de fotograma: así un [campo](/guide/field-visualization) (en inglés) se anima limpiamente a través de la serie y las capas alternadas permanecen alternadas.

## SubModelParts a través de la serie

Cada archivo de submodelpart en la serie (p. ej. `Main_FixedEdgeNodes_0_*`, `Main_MovingNodes_0_*`) se fusiona en el fotograma como capa superpuesta por coincidencia de coordenadas, para que el árbol de submodelparts se mantenga consistente al desplazarse. Los grupos ya presentes dentro del archivo raíz se conservan.

::: tip
El directorio se vigila por archivos nuevos, así que los pasos temporales escritos **mientras la vista previa está abierta** extienden automáticamente la línea temporal: útil para vigilar una simulación en curso.
:::

## Empaquetar una serie

Una solución terminada es un directorio de cientos de archivos que hay que conservar, copiar y abrir juntos. **Pack** los convierte en una línea temporal abierta en un solo archivo, en cualquiera de los dos contenedores apropiados para la corrida.

Dos vías de entrada:

- **Kratos Runs ▸ clic derecho en una corrida terminada ▸ Pack Results Into One File…**
- El **Kratos MDPA: Pack Time Series Into One File…** de la paleta, que empaqueta la serie que muestra la vista previa abierta.

En ambos casos se pregunta qué contenedor, porque la elección trata de la corrida y no del nombre de archivo:

| | XDMF (el predeterminado) | Colección ParaView (`.pvd`) |
|---|---|---|
| Qué obtiene | un `.xdmf` más su `.h5` | un `.pvd` más un directorio con un archivo por paso |
| Necesita la misma malla en cada paso | **sí** | no |
| Bueno para | una corrida que nunca remalla | una corrida remallada, adaptativa o de malla móvil |

**XDMF** es el resultado más prolijo: un solo archivo pequeño que nombra los pasos, con los arreglos en un `.h5` hermano (ambos son parte de la salida: un `.xdmf` sin su `.h5` es ilegible).

**`.pvd`** es un índice ligero de archivos VTK ordinarios, así que cada paso puede llevar su propia malla: la única forma de empaquetar una corrida que cambia de tamaño. Un paso que ya es un archivo VTK XML se **copia byte por byte** en lugar de recodificarse, así que los pasos `.vtu` de una corrida Kratos no cuestan conversión alguna; cualquier otra cosa (un `.vtk` heredado, cualquier formato meshio++) se reescribe como `.vtu` con el mismo escritor que usa el menú de exportación. No necesita ningún núcleo de formato de malla. El resultado se reabre aquí como línea temporal, y `mesh_field_series` / el panel Plot over time informan `topologyChangedAt` —el paso donde la malla cambió de tamaño— exactamente igual que para un directorio de archivos.

::: warning No es lo mismo que Export ▸ XDMF
El **Export as ▸ XDMF** del menú File escribe el **fotograma que está mirando**. Empaquetar escribe **cada paso**.
:::

Los números de paso de los nombres de archivo se vuelven el eje temporal, así que una serie escrita como `_0_2`, `_0_4`, `_0_6` se empaqueta a tiempos 2, 4 y 6 en lugar de 0, 1 y 2. Cualquiera de los dos contenedores **se reabre aquí como línea temporal**, así que puede desplazarse por el resultado empaquetado exactamente como se desplazaba por el directorio.

Dos cosas se rechazan en lugar de hacerse a medias:

- **Un solo archivo**: no hay nada que combinar. (Un formato que ya lleva sus propios pasos, como Exodus o el posproceso GiD, aún puede *reempaquetarse* como `.pvd`, un archivo por paso; XDMF no tiene nada que combinar y así lo dice.)
- **Una serie cambiante empaquetada como XDMF.** Una serie temporal lleva una rejilla por cada paso, así que una corrida remallada no puede volverse un solo archivo. El mensaje nombra el paso donde cambió el tamaño *y* apunta a `.pvd`, en lugar de simplemente rechazar.

Un paquete `.pvd` es dueño de su directorio de pasos, así que no sobrescribirá un `<name>.pvd` o `<name>/` existente: elija otro nombre o elimínelo primero. Ambos contenedores publican atómicamente: las piezas se escriben y solo entonces el índice, así que un empaquetado cancelado no deja nada en lugar de un índice que apunte a archivos inexistentes. Empaquetar recorre un paso a la vez, así que una corrida de 200 pasos cuesta un paso de memoria en lugar de todos, y puede cancelarse desde la notificación de progreso.

Los agentes llegan a lo mismo mediante la herramienta MCP `mesh_pack_series`, cuyo argumento `target` elige el contenedor (`"xdmf"` por defecto).

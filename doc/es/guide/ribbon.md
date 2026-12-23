# La cinta

> Esta página es una traducción al español de la [versión en inglés](/guide/ribbon).

Una cinta opcional se ubica bajo la barra de menús con los comandos del visor, agrupados en cinco pestañas. La barra muestra los habituales. **Pulse el nombre de una sección (la que tiene una flecha pequeña) para abrir el resto.**

![La cinta en la pestaña Vista, con la sección Display abierta para mostrar los comandos tras su nombre](https://raw.githubusercontent.com/loumalouomega/VSCode-MDPA-Preview/master/images/ribbon.png)

| Pestaña | En la barra | Tras los nombres de sección |
|---|---|---|
| **Vista** | Restablecer, desplazar, orto; aristas, alambre, cuadrícula; una, lado a lado, cuatro; simetría; captura, grabar | Marcadores de cámara y plantillas de vista; ID de nodos, elementos y condiciones, nivel de detalle, celdas curvas, enlaces de restricciones, explosión, extrusión en el tiempo, lista plana de partes; apiladas; revolución, sector y planos de simetría; iluminación |
| **Resultados** | Campo, cortar; gráficas, tabla; líneas de corriente, integrales | Balance de flujo, resultante de sección, flujo recuperado, combinaciones de carga, animación de modos, calidad del movimiento de malla, historial de forma, progreso de la optimización |
| **Inspeccionar** | Inspeccionar, buscar, selección; calidad, tamaño de malla; propiedades | Normales de caras |
| **Malla** | Generar, simplificar; piel, dividir; esferas, vigas | Teselar celdas curvas, muestrear en rejilla, malla de volumen octree, barrido, simetría y capas, mallar caras CAD; exportar particiones; secciones de lámina, ejes locales, vista de volumen |
| **Herramientas** | Línea de comandos; comparar, vincular; túnel de viento, informe | |

Cada botón ejecuta la misma acción que la entrada de la barra de herramientas o del menú del mismo nombre, así que los alternadores muestran un estado presionado y nada más cambia.

- **Fijar.** El alfiler junto a un comando de una lista lo pone en la barra o lo quita. Los comandos fijados se guardan en este equipo y valen para todas las mallas. Los que tenía marcados con estrella ahora están fijados.
- **Todos los comandos en la barra.** Abra **Personalizar** (la lupa del panel lateral) y elija **Todos** en lugar de **Esenciales**, o ponga `kratos.preview.ribbonCommands` en `full`. Lo elegido en Personalizar prevalece sobre el ajuste. La misma ventana oculta y reordena secciones; la búsqueda encuentra todos los comandos, estén o no en la barra.
- **Sin segunda barra.** Mientras se muestra la cinta, la barra de herramientas flotante desaparece, porque la cinta contiene todo lo que hay en ella. Vuelve al contraer la cinta.

La cinta está **desactivada por defecto**. Actívela con el ajuste `kratos.preview.ribbon` (se aplica a las vistas abiertas después). La flecha a la derecha de las pestañas contrae la cinta a sus pestañas; el botón de cuadrícula muestra solo iconos. La pestaña seleccionada y ambas elecciones se guardan por malla en el archivo `.kratosview.json`. Dentro de KKSS la cinta está activada por defecto.

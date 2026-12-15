# Capas de vista

> Esta página es una traducción al español de la [versión en inglés](/guide/view-layers).

Organice lo que muestra el visor sin tocar datos del solver.

La sección **Layers** de la barra lateral lista la malla misma —bloques de entidades y SubModelParts, con casillas que controlan solo esas filas—. **View Layers**, la sección justo debajo, lista otra cosa deliberadamente: grupos nombrados de solo vista como paredes, una región de sonda, o los resultados que se comparan. Un SubModelPart son datos del solver (Kratos lo lee, cada escritor lo emite, las operaciones lo cambian a través del historial deshacible). Una capa de vista es una anotación de vista: nunca cambia membresía, Properties, restricciones, campos, el archivo en disco ni el marcador de sucio, y nunca llega a una entrada del solver salvo que la promueva explícitamente.

![Dos capas de vista sobre el esquema: un grupo visible tiñendo a sus miembros, un grupo oculto suprimiendo los suyos](https://raw.githubusercontent.com/loumalouomega/VSCode-MDPA-Preview/master/images/view-layers.png)

## Crear una capa

Déle un nombre (sin `/` —ese separador pertenece a las rutas de SubModelPart), luego elija sus miembros: **blocks** marcados, **SubModelParts** marcados, y opcionalmente una instantánea de un **selection set**. La instantánea se congela al crearla —una copia de los ids del conjunto, no un enlace vivo— y las tres fuentes se unen. **Add view layer** la crea con el siguiente color de la paleta, visible y desbloqueada.

## Mostrar, ocultar, bloquear, recolorear

- **Show / hide**: la casilla. Ocultar una capa suprime a sus miembros de bloque y parte (una capa base se oculta solo cuando toda capa de vista que la contiene está oculta, así que los miembros compartidos permanecen visibles hasta que todos sus grupos están apagados) y oculta su superposición de elecciones explícitas. Sus casillas del esquema conservan su significado: ocultar aquí nunca las reescribe, solo suprime debajo.
- **Recolour**: la muestra de color. La capa visible superior que contiene una capa base presta su color; las elecciones explícitas se dibujan como una superposición por capa en ese color.
- **Lock**: el botón de candado. Una capa bloqueada no puede renombrarse, reordenarse, eliminarse ni promoverse; mostrar/ocultar y recolorear aún funcionan. La membresía se fija al crear y nunca se edita después (los miembros desaparecidos se podan automáticamente, véase abajo).
- **Reorder**: los chevrones arriba/abajo. El orden persiste y decide el ganador de color para miembros compartidos.
- **Delete**: el botón ✕. Eliminar una capa nunca elimina entidades, partes ni campos.

Doble clic en un nombre para renombrarlo en línea (Enter confirma, Escape cancela).

## Sobrevivir a las ediciones

Todo en esta extensión es una reconstrucción, y una capa **se poda por definición**, como los conjuntos de selección: los ids explícitos se intersectan con los universos de ids de cada modelo nuevo, las referencias a bloques y partes se descartan cuando el bloque o la parte desaparece, y el cambio se informa en lugar de conservarse silenciosamente. Una semilla de campo no es una fuente de capa: si necesita un predicado vivo, consérvelo como conjunto de selección y vuélvalo a instantanear.

## Reabrir

Las capas viven en `<stem>.kratosview.json` junto a la malla, bajo una clave `layers` versionada; el mismo archivo guarda también el ajuste de esquema **Flat SubModelPart list** bajo una clave `outline` (véase [el esquema](./viewer-outline)), sus [conjuntos de selección](/guide/selection) (en inglés) bajo una clave `view.selections` y el resto de la [vista guardada](#saved-view) del visor bajo una clave `view`. Reabrir las restaura en orden. Un sidecar faltante, mal formado o de versión más nueva deja la malla con sus secciones ordinarias y una advertencia —nunca una escena vacía, nunca una apertura fallida—.

## La promoción es explícita

**Promote** resuelve la capa contra la malla actual (los bloques aportan sus entidades, las partes sus subárboles, las elecciones sus supervivientes) y publica una `createSubModelPartFromSelection` ordinaria con esos arreglos explícitos de ids. Aparece en el historial Edit como cualquier otra edición, puede deshacerse, y una colisión de nombres se rechaza por nombre. Las partes nunca se vuelven capas automáticamente, y editar una capa nunca cambia la membresía de una parte.

Guardar o exportar la malla no escribe datos de capas, y las asignaciones de tipo de problema siguen dirigidas solo a SubModelParts. No hay herramienta headless para las capas mismas —son presentación—. La promoción reutiliza la operación existente, así que `mesh_transform` con `createSubModelPartFromSelection` ya es la paridad headless.

## Vista guardada

El mismo sidecar recuerda cómo dejó el visor, así que cerrar y reabrir una vista previa no lo reinicia:

- sus **camera bookmarks** (Advanced ▸ Camera Bookmarks…),
- el **pane layout** y, por cada panel, su cámara, ajustes de **Field** (variable, modo, mapa de colores, rango, valores iso, umbral…), plano de **Clip** y [par de comparación](./compare-split),
- si el panel **Field** estaba abierto, y qué paneles de análisis/superposición estaban abiertos (Quality, Mesh Size, Spheres, Beams, Face normals, Field integrals, Flow balance, Streamlines, Data table, Selection, Properties, Lighting, Bookmarks, Record, Link previews) —reabiertos mediante las mismas acciones, recalculados contra la malla que se abre, nunca restaurados como números guardados—,
- la **visibilidad y opacidad** de cada capa en el esquema,
- sus **conjuntos de selección** con nombre (véase [la guía de selección](/guide/selection) (en inglés)).

Nada se escribe solo por abrir una malla o avanzar en una línea temporal; el archivo aparece tras cambiar algo. Restaurar sigue la misma regla que las capas: una variable o capa que la malla ya no tiene se descarta, una línea dice qué se omitió, y el visor vuelve a sus predeterminados para ese panel. Guardar o restaurar una vista nunca edita la malla, nunca aparece en el historial Edit y nunca marca el archivo como cambiado. Un sidecar escrito por una versión más nueva de la extensión queda intacto. El estado de vista es presentación, así que no hay herramienta MCP para ello.

## Plantillas de vista

Una vista guardada pertenece a un archivo; una **view template** es la mitad reutilizable de una. Guárdela desde la línea de comandos (`viewTemplate save <name>`), luego aplíquela desde **View ▾ ▸ View templates** a cualquier resultado abierto: el campo, la política de rango, el mapa de colores, el recorte, la cámara y la leyenda de la plantilla se podan a lo que el objetivo tiene (un campo o capa faltante se lista, no se aplica) y el resto se aplica, sin tocar el historial ni el marcador de sucio. Las plantillas viven en `.kratos/recipes/views` junto a las recetas de operaciones; `view_render` también acepta una por nombre.

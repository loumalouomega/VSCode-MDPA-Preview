# Comparar en dividido

> Esta página es una traducción al español de la [versión en inglés](/guide/compare-split).

Compare dos mallas **dentro de una sola vista previa**: cambie a un diseño dividido, enfoque el panel que debe contener la segunda malla y elija **Advanced ▸ Compare in split…** (o el comando **Kratos MDPA: Compare in Split…**). Elija cualquier archivo de malla que la vista previa pueda abrir; aparecerá en ese panel junto a la malla principal, cada una con su propia cámara, elección de campo y plano de recorte. Alternar la misma entrada con el panel de comparación enfocado elimina de nuevo al par.

## Qué se sigue y qué no

- **La cámara, el campo, el recorte y el rango de color ya son por panel**, así que las dos mallas se controlan independientemente: encuadre al par en su panel, colórelo con otra variable, recórtelo en otro lugar.
- **El panel de comparación sigue el campo compartido por nombre**: conserva la variable del panel enfocado cuando el par tiene un campo del mismo nombre, y en caso contrario recurre al primer campo del par en lugar de colorear la geometría del par con datos de la principal (o con nada). Un campo vinculado desde [otra vista previa](/guide/linked-previews) (en inglés) sigue al panel de comparación del mismo modo, y un par sin el campo conserva el suyo con la nota habitual.
- **El par es de solo lectura.** Sus filas de esquema alternan, encuadran y ajustan la opacidad, y nada más: sin exportación de SubModelPart, sin renombrar, sin borrar, sin promoción. Las ediciones, la selección, Inspect, los análisis, los gráficos y las exportaciones siguen actuando sobre la malla **principal**, y las selecciones en el panel de comparación no resuelven a nada. Una solicitud de streamline, flujo o serie emitida con el panel de comparación enfocado se rechaza con un motivo en lugar de ejecutar análisis de la malla principal sobre coordenadas del par.
- **El par es una instantánea estática**: el fotograma predeterminado del archivo. Recorrer la línea temporal de la principal repite las ediciones y reconstruye las capas del par junto a ella, pero el par mismo no avanza. Para comparación de corridas sincronizada en el tiempo entre pestañas, use [vistas vinculadas](/guide/linked-previews) (en inglés).
- **Un cambio de diseño cierra la comparación** en lugar de mostrar el par en el panel equivocado; reábrala en el nuevo diseño.

## Qué se recuerda

El par se guarda con la vista (el sidecar `<stem>.kratosview.json`, como ruta relativa a la malla, uno por panel) junto con todo lo demás que el visor restaura. Al reabrir, se pide al host que recargue al par en su panel; un par que ya no resuelve se informa y el panel permanece mono-modelo, y la malla sigue siendo totalmente usable mientras espera. El sidecar registra solo identidad: el archivo del par nunca se copia.

::: tip Solo vista
Comparar cambia lo que ve, nunca ninguna de las dos mallas: nada se agrega al historial de edición, ningún documento se marca como no guardado, el archivo del par nunca se escribe y no se escribe ningún archivo además del sidecar de vista. La comparación numérica sigue siendo headless vía `mesh_compare` / la operación `compareField`.
:::

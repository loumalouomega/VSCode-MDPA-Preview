# Transformación por lote

> Esta página es una traducción al español de la [versión en inglés](/guide/batch-transform).

**Kratos Mesh: Batch Transform…** aplica una receta de operación a muchos archivos de malla —el mismo suavizado sobre cada paso de una serie, la misma limpieza sobre una carpeta de piezas— sin abrir cada archivo y pulsar Apply. Es la contraparte en el visor de la herramienta MCP [`mesh_batch_transform`](/guide/mcp) (en inglés), sobre el mismo núcleo puro y la misma cadena de carga/aplicación/escritura, así que un lote y su gemelo headless producen los mismos archivos. Todo lo interactivo pasa por diálogos nativos y una notificación de progreso; un lote nunca corre en segundo plano mientras recorre una línea temporal.

![Cola de operaciones: «Queue operations for one apply» marcada, con Remove orphan nodes y Scale en preparación, y el botón Apply queued steps habilitado](https://raw.githubusercontent.com/loumalouomega/VSCode-MDPA-Preview/master/images/op-queue.png)

## Ejecutar un lote

El comando pide cuatro cosas, en orden, y cada paso aún puede cancelarse descartando su diálogo:

1. **Inputs**: uno o varios archivos de malla. Se acepta cualquier formato que la vista previa abra.
2. **Recipe**: un archivo de receta (una receta de operaciones guardada, el mismo `.ops.json` que escribe la barra lateral Edit) o un **preset** (véase abajo).
3. **Output directory**: dónde van los resultados. Nunca la carpeta propia de las entradas por accidente: véanse las reglas de rechazo abajo.
4. **Naming and format**: una plantilla de nombre de salida con marcadores `{stem}`, `{recipe}`, `{index}` y `{ext}` (predeterminado `{stem}_{recipe}{ext}`), por defecto la plantilla propia del preset cuando la receta vino de uno, y o bien el formato propio de cada entrada o un formato para todo.

Antes de escribir nada, el plan se muestra como una confirmación modal que lista las diez primeras salidas y el conteo. **Run** lo inicia bajo una notificación de progreso cancelable; cancelar detiene entre archivos y aborta la operación del archivo en curso (un remallado MMG en curso se termina), dejando esa entrada pendiente para la próxima reanudación en lugar de registrar un fallo.

## Qué rechaza el plan

La planificación es pura y corre antes de cargar ninguna malla, así que un lote rechazado no escribe nada —ni siquiera el primer archivo—. El plan completo se rechaza cuando alguna salida sobrescribiría una entrada, cuando dos salidas colisionarían entre sí, o cuando una salida (o un archivo compañero que implica, como el `.h5` de un XDMF) ya existe. El único caso blando es el de salidas existentes solas: el error las nombra (hasta diez) y ofrece **Overwrite and run**. Los archivos compañeros que el plan no puede predecir —los archivos por parte de un `.vtm`, los hermanos por campo de un `.xml` DOLFIN— se informan como advertencias del plan en lugar de adivinarse.

## Reanudación

Cada corrida escribe `<outputDir>/kkss-batch.json`, un manifiesto con una entrada por archivo con su estado (`pending`, `done`, `failed`, `skipped`), el tamaño y marca temporal de la entrada cuando fue procesada, y su informe de exportación. Iniciar otro lote en el mismo directorio ofrece **Resume previous batch**: los archivos ya terminados con una entrada sin cambios se omiten, un archivo cuya entrada cambió se rehace, y una entrada cancelada o fallida se reintenta. El manifiesto es lo que hace survivable un lote de cien archivos: cierre la ventana a mitad y la próxima corrida continúa donde se detuvo.

## Presets de receta

Un preset es una lista de operaciones con nombre más los predeterminados del lote (`naming`, `outputExt`, `overwrite`) guardados como un archivo JSON por preset, así que un preset es revisable, diferenciable y compartible —y como la forma en disco reutiliza la clave `operations` de receta, un archivo de preset también se lee como una receta de operaciones ordinaria—:

```json
{
  "version": 1,
  "name": "smooth-and-clean",
  "description": "Taubin smooth, then drop orphan nodes.",
  "naming": "{stem}_{recipe}{ext}",
  "operations": [
    { "op": "smooth", "method": "taubin", "iterations": 20 },
    { "op": "removeOrphanNodes" }
  ]
}
```

Los presets viven en `.kratos/recipes/` bajo cada carpeta del espacio de trabajo (rutas absolutas permitidas), con más directorios agregados mediante el ajuste `kratos.recipes.extraPaths`. Un archivo mal formado nunca rompe el descubrimiento: se omite con una advertencia que nombra el archivo y el motivo, las operaciones desconocidas se descartan con una advertencia, y un preset sin nombre usable recurre al nombre de su archivo. Cuando varios directorios guardan el mismo nombre, el último directorio buscado gana al aplicar mientras el descubrimiento aún lista ambos. Headless, `mesh_batch_transform` acepta `recipePreset` más `recipePresetDirs` con la misma resolución gana-el-último. Una cola construida en el visor puede guardarse con **Save queue…** (una receta `.ops.json` que un lote acepta directamente, o **Load into queue…** para anexar una de vuelta) —y como un archivo de preset reutiliza la clave `operations` de receta, la cola, el archivo de receta y el preset comparten la misma forma de lista de operaciones en lugar de tres formatos—.

## Poner pasos en cola a mano

La casilla **Queue operations for one apply** de la barra lateral Edit pone en preparación operaciones de cualquier formulario de la barra lateral en una sola lista en lugar de aplicar cada una de inmediato: cada una aún aterriza como su propio paso deshacible, pero un clic en **Apply queued steps** las ejecuta todas. Los pasos en cola son reordenables (↑/↓ por fila) y editables mediante un editor JSON en línea que informa errores en línea en lugar de aplicar algo a medio analizar. La captura de arriba muestra el patrón: dos pasos preparados, el botón de aplicar habilitado. **Save queue…** escribe los pasos preparados como un archivo de receta que un lote acepta directamente, así que una cola ajustada a mano se vuelve una receta de lote al guardarla.

# Archivos de posproceso GiD

> Esta página es una traducción al español de la [versión en inglés](/guide/gid-postprocess).

GiD es el pre/postprocesador de referencia para Kratos Multiphysics, y su formato de posproceso se abre directamente en la vista previa de malla —geometría, resultados y pasos temporales— desde meshio++ 10.19.0. Exportar también lo escribe.

## Las cuatro extensiones

| Archivo | Qué es |
|---|---|
| `.post.msh` | la geometría, ascii |
| `.post.res` | los resultados de esa geometría, ascii — el hermano del anterior |
| `.post.bin` | geometría + resultados en un solo archivo binario deflactado |
| `.post.h5` | geometría + resultados en un solo archivo HDF5 |

La variante ascii es un **par**, y puede abrir **cualquiera de las dos mitades**. Abrir `case.post.res` por sí solo sigue mostrando una malla: el archivo de resultados no lleva coordenadas, así que su hermano `case.post.msh` se carga junto a él automáticamente. Lo mismo ocurre en reverso, por lo que un `.post.msh` abierto por sí solo ya trae sus campos.

## Por qué la extensión es el todo `.post.msh`

Estas son las únicas extensiones **compuestas** que maneja la vista previa, y son una trampa genuina más que una curiosidad: tres formatos distintos se esconden tras sufijos superpuestos.

| Ruta | Formato |
|---|---|
| `case.post.msh` | posproceso GiD |
| `case.msh` | Gmsh |
| `case.post` | PERMAS |

La vista previa resuelve primero el sufijo coincidente **más largo**, así que los tres van al lector correcto. Si venía renombrando archivos GiD a `.msh` para que se abrieran, ya no hace falta —y no debe—, porque esa grafía significa genuinamente Gmsh.

## Pasos temporales

Un archivo de resultados GiD puede guardar muchos pasos, y ellos impulsan la misma barra de línea temporal en la parte inferior de la ventana gráfica que una serie de salida VTK de Kratos: reproducir, desplazarse y avanzar paso a paso por ellos.

El mecanismo difiere del caso VTK de una manera que vale la pena saber si produce los archivos: una serie VTK son **muchos archivos** llamados `<prefix>_<rank>_<step>.vtu`, mientras que una serie GiD es **un archivo** cuyos pasos se registran en los encabezados del `.post.res`. La vista previa lee solo esos encabezados para dimensionar la línea temporal, así que un archivo de resultados largo no necesita analizarse por completo antes de que aparezca el primer fotograma.

Cualquiera de las dos mitades del par ascii impulsa esa línea temporal —abrir `case.post.msh` o `case.post.res` da los mismos pasos, porque la vista previa prepara ambos archivos elija el que elija—. Y un archivo de resultados que un solver sigue **escribiendo** extiende la línea temporal en el lugar: la vista previa vigila ambas mitades, así que los pasos recién agregados aparecen sin reabrir el archivo.

## Exportar

**File ▸ Export ▸ Solvers ▸ GiD postprocess** escribe la variante ascii. Como esa variante es un par, elegir `case.post.msh` escribe **dos** archivos: `case.post.msh` y `case.post.res` junto a él. Es el mismo comportamiento que exportar `.xdmf` (que escribe un `.h5` compañero) o `.foam` (que escribe un directorio `constant/polyMesh/` completo).

En la exportación solo se ofrece la variante ascii. Las variantes binaria y HDF5 son el mismo formato escrito de otra manera en lugar de formatos distintos, así que listar las tres pondría un formato en el menú tres veces —la razón de que solo aparezca `.exo` para Exodus mientras `.e` y `.ex2` son alias de solo lectura—.

## Qué sobrevive

Nodos, celdas y campos nodales y elementales hacen ida y vuelta. El formato de posproceso de GiD **no tiene concepto alguno de conjunto de nodos ni de elementos** —su única agrupación es la columna de material—, así que los SubModelParts no sobreviven una exportación a él. Si necesita que los grupos crucen, MED y Abaqus los portan; véase la tabla de formatos en el README (en inglés) para lo que cada uno preserva.

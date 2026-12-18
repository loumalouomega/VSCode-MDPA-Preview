# Animación de modos y resultados complejos

> Esta página es una traducción al español de la [versión en inglés](/guide/mode-animation).

Un resultado de autovalores o armónico da una forma o un par amplitud/fase en lugar de un historial temporal. **Advanced ▸ Mode animation…** barre cualquier campo vectorial nodal como forma modal durante un período (`scale · sin φ · mode`) y deriva vistas de amplitud, fase, real, imaginaria o valor-en-fase desde campos reales/imaginarios emparejados.

## Animar una forma modal

1. Abra **Advanced ▸ Mode animation…** (o ejecute `modeAnimation` / `mode on` en la línea de comandos).
2. Elija el campo vectorial **Mode shape** y marque **Show as mode shape**.
3. Ajuste **Frames per period** (predeterminado 24) y arrastre **Phase φ** (`0°` a `360°`), o pulse **Play** para repetir continuamente. La forma mostrada vuelve a la geometría sin deformar en `φ = 0` y `φ = π`.
4. Cuando la etiqueta del fotograma activo indica una frecuencia o un autovalor, el panel lo muestra; el nombre de campo `<mode>_EigenFrequency_[Hz]_<f>_<VAR>` de un resultado de autovalores de Kratos suministra la frecuencia cuando la etiqueta no la tiene; en caso contrario nota que no se indicó ninguno.

La animación de modos es solo visualización: nada entra en el historial de operaciones, y las exportaciones y mallas guardadas siempre ven el modelo sin escalar. El sidecar de vista (`view.mode`) recuerda una forma modal activa entre reaperturas.

Las corridas de autovalores escriben sus modos como archivos GiD post binarios (`EigenResults/*.post.bin`). Los lee un lector nativo de esta extensión (roadmap item 48a): el lector `gid` de meshio++ devuelve la malla de un `.post.bin` pero ninguno de sus campos de resultados, así que los resultados de autovectores nunca llegarían a este panel. El lector conserva la sección de malla primaria con nodos y elementos cuando el archivo también lleva mallas de piel y de puntos, y conserva una copia de cada nombre de resultado repetido —su paso 0 sin escalar— en lugar de listar cada paso de animación del archivo como otro modo. Los registros vectoriales llevan un cuarto float de magnitud en el archivo, que el lector descarta.

Para guardar un bucle como video o PNGs, abra **Recorder** con **Show as mode shape** activado y elija **Mode animation** como fuente. Captura un período completo a pasos de `Frames per period` sin repetir el fotograma inicial.

## Vistas derivadas de pares complejos

Cuando la malla lleva un par real/imaginario, aparecen los selectores **Complex pair** y **Derived view** (`Amplitude`, `Phase`, `Real`, `Imaginary`, `Value at phase φ`). Los pares se emparejan estrictamente por las reglas de sufijo listadas (`_REAL`/`_IMAG`, `_real`/`_imag`, `_RE`/`_IM`, `_re`/`_im`), nunca adivinados. Una malla solo-real no muestra ningún control complejo.

Elegir una vista derivada agrega un campo nodal temporal (por ejemplo `DISPLACEMENT[amplitude]`) y enfoca el panel Field en él. Como el flujo recuperado, nunca se guarda ni exporta y se descarta cuando el panel se cierra.

En MCP, `mesh_info` lista `complexPairs` y `complexNameRules`, `mesh_capabilities` publica `modeAnimation`, y `mesh_field_series` acepta `complexView` y `phase` (radianes, `re · cos φ − im · sin φ`) cuando `variable` nombra la base del par.

## Masa modal efectiva

**Compute modal mass** (en el panel Mode animation) escanea cada fotograma como un modo y tabula la frecuencia (desde la etiqueta de paso: `f=`/`freq=` en Hz, `EIGENVALUE` λ → √λ/2π, `omega=` → ω/2π, o el nombre de campo de Kratos `<mode>_EigenFrequency_[Hz]_<f>_<VAR>`), la masa efectiva por dirección global Γ² y su fracción de la masa total, y la fracción acumulada. Las masas se agrupan desde volúmenes de elementos × densidad (`DENSITY` en Properties, si no se pide vía el `density` de `case_modes`); solo mallas 3D. Los números solo tienen sentido para autovectores que el solver normalizó por masa (`normalize_eigenvectors_with_mass_matrix` en los ajustes de autovalores): un modo cuyo φᵀMφ agrupado no sea 1 no recibe columnas de masa, con el motivo indicado, nunca un número inventado. Las banderas de banda de excitación y la advertencia de acumulado bajo 90 % (una regla empírica, etiquetada como tal) están disponibles headless mediante la herramienta de solo lectura `case_modes` (salida CSV incluida).

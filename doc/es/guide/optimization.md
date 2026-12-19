# Optimización estructural

> Esta página es una traducción al español de la [versión en inglés](/guide/optimization).

El tipo de problema **Structural Optimization** escribe un caso para la [OptimizationApplication](https://github.com/KratosMultiphysics/Kratos/tree/master/applications/OptimizationApplication) de Kratos: el optimizador basado en algoritmos impulsado por `optimization_parameters.json` y `OptimizationAnalysis`. El análisis primal se prepara exactamente como en el tipo de problema [Structural Mechanics](/guide/simulation#built-in-problemtypes) (en inglés), y tres listas encima describen el problema de optimización: las **responses** que puede medir, los **controls** que puede cambiar, y las **constraints** que deben cumplirse. El progreso se sigue en el panel **Optimization progress**, en Kratos Runs y a través de MCP; los campos de diseño por iteración se abren en el visor de línea temporal.

La antigua ShapeOptimizationApplication no es objetivo.

::: info Porciones verificadas con solver
Los documentos siguen los predeterminados y casos de prueba de la OptimizationApplication en Kratos master (leído 2026-10-14). `scripts/verify-optimization-rom/run.mjs --item 18` (10/10 comprobaciones contra Kratos 10.4.4) ejercita una corrida por control: un control de material baja `strain_energy` `9.311305764e-3 → 9.187224437e-3` en 4 filas con fotogramas de campo de diseño (`Structure.Solid_0_0.vtm`); un control de grosor baja la masa `39.25 → 39.00686546` con filtro implícito y proyección sigmoidal adaptativa (penalización 1); un control de forma baja la masa `3925 → 2540.049134` con filtro lineal explícito (radio 0.4), amortiguación `nearest_entity`/coseno sobre `Structure.Support` `[true,true,true]` y sin movimiento de malla; y un control SIMP baja `strain_energy` `9.49539942e-8 → 9.41857341e-8` con penalización de densidad 1, Young 3 y 2 materiales. Un Stop termina limpiamente (`exit 0`, `[stop requested - finalizing]`, resumen bien formado), y los resúmenes capturados por el solver viven bajo `src/test/fixtures/optimization/` (fijados por `optimizationSummary.test.ts` y `mcpOptimizationRom.test.ts`). El análisis de movimiento de malla del control de forma se ejerció también de extremo a extremo: dos iteraciones de descenso más pronunciado bajaron la masa de 3925 a 3576,084475 kg, los tres fotogramas de campo de diseño no tuvieron elemento invertido (peor razón de forma 0,8887), y el mismo paso con movimiento solo de superficie de diseño invirtió 6 elementos en el fotograma 2. La generación y la sonda de lanzamiento rechazan un `MeshMovingApplication` faltante por nombre solo mientras esa opción está seleccionada. La response primal térmica sigue bloqueada upstream (antiguo item 77; sondeada el 2026-12-19 contra Kratos 10.4.4: OptimizationApplication no expone ningún tipo de respuesta térmica y la respuesta `point_temperature` de ConvectionDiffusionApplication es una respuesta adjunta independiente, no una respuesta base de OptimizationApplication).
:::

## Preparar un caso

Elija **Structural Optimization** en el desplegable Problemtype (el grupo *Optimization*). La barra lateral muestra los formularios, conditions y materiales estructurales (el primal), seguidos por la etapa **Setup** y la sección **Optimization**.

### Análisis primal

El primal es el análisis estructural evaluado una vez por iteración. Debe ser **estático**, y una response de **energía de deformación lineal** necesita un primal **lineal** con al menos una carga; Generate rechaza el caso en caso contrario. Asigne Parts, apoyos, cargas y materiales como para un caso Structural.

### Responses

Una response es una cantidad del diseño que puede ser el objetivo o una restricción. Un caso nuevo tiene dos: `mass` y `strain_energy`.

| Tipo | Response Kratos | Ajustes |
|---|---|---|
| Mass | `mass_response_function` | partes evaluadas, tamaño de perturbación |
| Energía de deformación lineal | `linear_strain_energy_response_function` | partes evaluadas, tamaño de perturbación; evaluada sobre el primal |
| Desviación del centroide geométrico | `geometric_centroid_deviation_response_function` | partes evaluadas |
| Residual de valor discreto | `discrete_value_residual_response_function` | contenedor (nodal, elemento, condición, …), variable, tipo de residual, valores discretos |

Una response sin partes se evalúa sobre el model part completo.

### Controls

Un control es una cantidad de diseño que el optimizador cambia sobre una región de diseño. Agregue al menos uno, y déle al menos un SubModelPart.

| Tipo | Control Kratos | Qué cambia |
|---|---|---|
| Propiedad de material | `material.material_properties_control` | una propiedad de las Properties de la región (módulo de Young, densidad, coeficiente de Poisson o grosor) |
| Grosor de lámina | `thickness.shell_thickness_control` | el grosor de elementos lámina, entre dos grosores físicos, a través de un filtro y una proyección |
| Forma (vertex morphing) | `shape.vertex_morphing_shape_control` | posiciones nodales de la superficie de diseño, filtradas (Helmholtz implícito o vertex morphing explícito), con partes amortiguadas opcionales y movimiento de malla basado en filtro |
| Topología (SIMP) | `material.simp_control` | densidades de elemento de una región volumétrica, interpoladas entre una lista de materiales (densidades con módulos de Young crecientes) a través de una proyección |

Los radios de filtro están en unidades de longitud de malla. Un control de grosor de lámina necesita exactamente dos grosores físicos; el movimiento de malla basado en filtro necesita el filtro implícito; un control SIMP necesita al menos dos materiales con tantos módulos de Young como densidades, crecientes con la densidad. Dos controles que cambien la misma cantidad sobre el mismo SubModelPart se rechazan. El **Mesh motion** del control de forma puede en su lugar seleccionar *Mesh-moving analysis (structural similarity)* (antiguo roadmap item 77): los nodos interiores se mueven entonces por una solución de MeshMovingApplication (`mesh_motion_solver_settings` con el model part primal y un paso temporal que usted fije), y la generación requiere MeshMovingApplication solo mientras esa opción está seleccionada. Sin él, cambios de forma mayores enmarañan la malla interior; la corrida de aceptación en el mismo paso de 0,25 encuentra 6 elementos invertidos con movimiento solo de superficie de diseño y ninguno con la solución de similitud estructural (peor calidad de forma relativa 0,8887).

### Constraints

Una constraint nombra una response, una relación (`<=`, `<`, `=`, `>=`, `>`) y una referencia: el **valor inicial** de la response, o un **valor fijo** en las unidades escaladas en las que trabaja el optimizador. Los ajustes extra dependen del algoritmo: la proyección de gradiente toma un escalado y un escalado de violación, y los algoritmos de proyección de gradiente relajada toman un factor de buffer, un peso máximo de restricción y una tolerancia.

La response del objetivo no puede ser también una constraint.

### Sección Optimization

| Grupo | Ajustes |
|---|---|
| Objective | la response (un desplegable de las responses de arriba), minimizar o maximizar, escalado |
| Algorithm | descenso más pronunciado, gradiente acelerado de Nesterov, Adam, proyección de gradiente, proyección de gradiente relajada o proyección de gradiente relajada con momento; iteraciones máximas; los ajustes propios del algoritmo (momento, Adam β₁/β₂/ε, tamaño de corrección, tamaño de historial…) aparecen solo para el algoritmo que los lee |
| Line search | paso constante, Barzilai–Borwein o Barzilai–Borwein cuasi-Newton; paso inicial y máximo; escalado de gradiente |
| Convergence | detenerse solo por iteraciones máximas, o también por la norma de la dirección de búsqueda, mejora media, un valor objetivo, una reducción de magnitud o ninguna mejora (paciencia) |
| Output | nombre del archivo de resumen, si escribir los campos de diseño como VTU, y su formato |

Descenso más pronunciado, Nesterov y Adam no toman constraints; elija un algoritmo de proyección para usarlas. El paso inicial está en las unidades del control, así que un control de módulo de Young necesita un paso comparable al módulo.

Renombrar una response en la etapa Setup actualiza el objetivo y cada constraint que la nombra. Un nombre que ya no existe se muestra en rojo, y Generate rechaza el caso nombrándolo.

## Qué escribe Generate

| Archivo | Contenido |
|---|---|
| `optimization_parameters.json` | `problem_data`, el model part leído desde la malla del caso, el análisis primal (`kratos_analysis_execution_policy` nombrada `primal`), `responses`, `controls`, `algorithm_settings` y los procesos de salida (el resumen ascii y, opcionalmente, la salida VTU de campos de diseño) |
| `primal_parameters.json` | el documento del solver estructural del primal, leyendo el model part que el optimizador ya retiene (`input_type: use_input_model_part`) y sin escribir salida propia |
| `StructuralMaterials.json` | los materiales del primal, como para un caso Structural |
| `MainKratosOpt.py` | el driver: importa la aplicación estructural, construye `OptimizationAnalysis` y lo ejecuta |
| `kkss_optimization_stop.py` | un proceso pequeño que el optimizador ejecuta cada iteración, para que un **Stop** termine la corrida limpiamente |

Ejecute el caso con **Run case** como para cualquier otro tipo de problema. **Stop** pide al optimizador que se detenga en la siguiente iteración; el driver entonces finaliza el análisis, así que el archivo de resumen se cierra y se lee *stopped* en lugar de *incomplete*.

## Seguir la corrida

**Panel Optimization progress.** Advanced ▸ **Optimization progress…** (o el comando *Kratos MDPA: Optimization Progress…*) abre un panel a la izquierda de la vista previa que muestra:

- la formulación, p. ej. *minimize strain_energy s.t. mass ≤ initial; controls: stiffness*;
- el veredicto: en curso, terminada, detenida, incompleta (sin marcador de fin de archivo: la corrida fue muerta o cayó) o aún sin datos;
- el objetivo contra la iteración, con su cambio desde la primera iteración;
- el valor estandarizado de cada constraint contra la iteración, con una línea cero discontinua (en o por debajo de cero está satisfecha);
- las últimas iteraciones como tabla.

Sus botones abren el historial completo en el [espacio de trabajo Plots](/guide/scientific-plots) (en inglés), abren los campos de diseño, exportan el resumen como CSV, y exportan la geometría optimizada final como STEP. El panel se refresca cuando el optimizador escribe iteraciones nuevas.

**Kratos Runs.** Una corrida de un caso de optimización muestra una fila como *iter 7/10 · objective −10.7% · 1/1 constraints satisfied*. Su menú contextual tiene **Plot Optimization History**, **Open Design Fields** y **Export Optimized Geometry as CAD…**.

**Campos de diseño.** Con *Write design fields* activado, el optimizador escribe los controles, sus actualizaciones y los gradientes de response por iteración bajo `Optimization_Results/`. **Open design fields** los abre en la vista previa de malla con una línea temporal, un paso por iteración; coloree por un campo como `YOUNG_MODULUS`, `PHYSICAL_THICKNESS` o un gradiente en el panel Field.

**Geometría optimizada como CAD.** El fotograma final de campo de diseño pasa por la [exportación STEP](./cad-import-export#exporting-an-optimization-result-as-cad): las corridas de forma escriben la malla del fotograma (el vertex morphing movió los nodos), las corridas SIMP primero contornean un campo de densidad en un umbral. La pregunta del ajuste, el compañero `<stem>.cad.json` y cada rechazo son los propios de la exportación STEP.

**MCP.** `case_optimization` devuelve el mismo resumen, veredicto y filas, `case_optimization_cad` escribe el sólido optimizado como STEP, y `case_status` porta una copia compacta. Véase [Servidor MCP](./mcp).

El resumen se clasifica por los nombres de response en el propio `optimization_parameters.json` del caso, nunca adivinado desde los nombres de columna. Una celda que no es un número es un hueco, nunca 0.

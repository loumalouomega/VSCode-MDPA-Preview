# Modelos de orden reducido

> Esta página es una traducción al español de la [versión en inglés](/guide/reduced-order-models).

Los tipos de problema **ROM** escriben un caso para el `RomManager` de la [RomApplication](https://github.com/KratosMultiphysics/Kratos/tree/master/applications/RomApplication) de Kratos: ejecuta el modelo de orden completo (FOM) en un conjunto de valores de parámetros muestreados, construye una base POD desde las instantáneas, opcionalmente selecciona un dominio de integración hiperreducido (HROM), y prueba los modelos reducidos contra el FOM en muestras adicionales.

Hay un tipo de problema ROM por física, en el grupo *Reduced-order models* del desplegable Problemtype:

| Tipo de problema | Modelo de orden completo | Incógnitas nodales por defecto |
|---|---|---|
| ROM · Structural Mechanics | Structural Mechanics | `DISPLACEMENT_X`, `_Y` (y `_Z` en 3D) |
| ROM · Convection-diffusion | Convection-Diffusion | `TEMPERATURE` |
| ROM · Fluid Dynamics | Fluid Dynamics | `VELOCITY_X`, `_Y` (y `_Z`), `PRESSURE` |
| ROM · Potential Flow | Potential Flow | `VELOCITY_POTENTIAL`, `AUXILIARY_VELOCITY_POTENTIAL` |

Cada uno es el tipo de problema de su física sin cambios —sus formularios, condiciones y materiales producen el `ProjectParameters.json` de orden completo— más una sección **Reduced-order model**, una sección **Sampling** y una lista **Parameters**.

::: info Porciones verificadas con solver
Los parámetros del manager siguen `rom_manager.py` en Kratos master (leído 2026-10-14) y el driver sigue las propias pruebas `RomManager` de Kratos. `scripts/verify-optimization-rom/run.mjs --item 18` (10/10 comprobaciones contra Kratos 10.4.4) ejercita la corrida ROM+HROM estructural: 17 corridas, `stagesToTrain ["ROM","HROM"]`, un modo, valor singular 1, un elemento HROM y una condición con pesos, `rom_data/*`, `vtk_output_ROM_Fit0`, y `StructuralMaterials.json` restaurado a módulo de Young `2.1e11`; los ROM térmico, fluido y flujo potencial restauran sus entradas sin cambios (`300`, `2`, `0.1`) y escriben `rom_data/` y salidas VTK válidas (el caso de flujo potencial usa un cuadrado de triángulos 2D con frontera cerrada). Un Stop termina con `exit 0`, log `[stop requested - the ROM database is partial]`, resumen `stopped:true`, `runs:1`, `train:300`, `singularValues:false`, y materiales restaurados. Las fixtures ROM capturadas por el solver viven bajo `src/test/fixtures/rom/` (`RomSamples.json`, `kkss-rom-progress.jsonl`, `kkss-rom-summary-v1.json`, `rom_data/*`), fijadas por `romResults.test.ts` y `mcpOptimizationRom.test.ts`. El ajuste **Decoder** (antiguo roadmap item 77 slice 3) ofrece los decodificadores mejorados: **ANN-enhanced** escribe los ajustes de entrenamiento fijados (rango de modos, tamaños de capa, tamaño de lote, épocas, regularización de gradiente —el programa de tasa de aprendizaje es la constante fijada—) y su entrenamiento necesita **TensorFlow en el Python de la corrida**, que la generación y la sonda de lanzamiento comprueban por nombre; **RBF-enhanced** necesita solo numpy (y una build de Kratos cuyo RomApplication incluya `rbf_enhanced_settings`; 10.4.4 rechaza ese bloque). Ambos escriben su bloque de ajustes solo mientras están seleccionados; el decodificador lineal sigue siendo el predeterminado. Una build actual de Kratos master con soporte RBF entrenó y ejecutó un ROM estructural Galerkin con decodificador RBF: 6 muestras de entrenamiento, 14 corridas, 6 gdl ROM, `projectionStrategy: "galerkin_rbf"`, valores singulares y base RBF escritos bajo `rom_data/`, entrenamiento `RBF-PROM` registrado y 6 carpetas de salida ROM; un caso ANN en un intérprete sin TensorFlow se rechazó por nombre.
:::

## Preparar un caso

1. Prepare el caso de orden completo como para su física: partes, condiciones, materiales, paso temporal. Mantenga la salida VTK del caso activada si quiere los resultados por corrida escritos.
2. Bajo **Parameters**, agregue una entrada por cada valor que varía. **Varies** lista cada número del caso —ajustes de sección, valores de condición (una presión, un componente de desplazamiento impuesto…) y variables de material (un módulo de Young, una conductividad…)— agrupados como en la barra lateral. Dé a cada uno un mínimo y un máximo.
3. Bajo **Sampling**, elija cómo se extraen los puntos de entrenamiento y prueba —hipercubo latino, secuencia de Halton, aleatorio uniforme o una retícula completa— y cuántos. La misma semilla siempre da los mismos puntos. Una retícula completa toma un número de puntos por parámetro.
4. Bajo **Reduced-order model**, elija qué entrenar (ROM, o ROM y HROM) y probar, la proyección (Galerkin, LSPG o Petrov–Galerkin), la tolerancia de truncamiento SVD, el intervalo de instantáneas y los ajustes HROM (tolerancia de selección, partes cuyos elementos o condiciones se conservan siempre).

Generate rechaza un caso cuyos parámetros no nombran ningún valor del caso, cuyo mínimo no está por debajo de su máximo, cuyo valor el solver nunca lee, o que comparte un valor con otro parámetro. También rechaza probar un HROM que no se entrena.

### Cómo llega un parámetro al solver

Generate encuentra dónde aterriza cada parámetro generando el caso dos veces con dos valores de sonda y comparando los documentos. Un módulo de Young, por ejemplo, se encuentra en el archivo de materiales, y una presión en el proceso de carga coincidente de `ProjectParameters.json`. El driver luego escribe exactamente esos valores para cada muestra, así que un parámetro significa lo que el formulario significa, y un valor que solo cambia una etiqueta se rechaza.

## Qué escribe Generate

| Archivo | Contenido |
|---|---|
| `ProjectParameters.json`, el archivo de materiales, la malla del caso | el caso de orden completo, tal como lo escribe su tipo de problema de física |
| `RomManagerParameters.json` | los parámetros generales del manager, cada clave escrita explícitamente desde el formulario |
| `RomSamples.json` | los nombres y rangos de parámetros, dónde aterriza cada uno en los documentos, y los puntos de entrenamiento y prueba |
| `MainKratosROM.py` | el driver: construye `RomManager` con los documentos del caso, los actualiza por muestra, luego ajusta y prueba |

El driver escribe `kkss-rom-progress.jsonl` (una línea por análisis: la muestra, la etapa y el tiempo transcurrido) y, al final, `kkss-rom-summary-v1.json` (el número de modos, los conteos HROM y qué etapas corrieron). El archivo de materiales se restaura tras la corrida. **Stop** termina el análisis actual limpiamente; el resumen dice entonces que la base de datos es parcial. RomManager escribe sus propios resultados en `rom_data/` (la base, los valores singulares y los ids y pesos de elementos y condiciones HROM) y, con la salida VTK activada, una carpeta `Results/vtk_output_<stage><sample>` por análisis.

## Mirar los resultados

**Kratos Runs.** Una corrida de un caso ROM muestra una fila como *ROM 12 modes · HROM 340 el / 18 cond · 9/9 runs*. Su menú contextual tiene:

- **Plot ROM Singular Values**: los valores singulares normalizados contra el índice de modo, en un eje logarítmico, en el [espacio de trabajo Plots](/guide/scientific-plots) (en inglés); qué tan rápido caen dice cuántos modos necesita la base.
- **Show HROM Elements**: abre la malla del caso y agrega un [conjunto de selección](/guide/selection) (en inglés) que contiene los elementos y condiciones HROM, para que el dominio de integración reducido sea visible sobre la malla completa.

**MCP.** `case_rom` devuelve los modos, los valores singulares, los ids HROM, las muestras y el progreso, y `case_status` porta una copia compacta. Véase [MCP Server](/guide/mcp) (en inglés).

# Simulaciones acopladas (FSI y CoSimulation)

> Esta página es una traducción al español de la [versión en inglés](/guide/coupled-simulations).

Dos tipos de problema incorporados acoplan los solvers de fluido y estructural: **Fluid-Structure Interaction** (`fsi`, sobre la FSIApplication) y **Generic Coupling (CoSimulation)** (`cosim`, sobre la CoSimulationApplication). Ambos se construyen desde los tipos de problema Fluid y Structural Mechanics, así que sus campos de fluido y estructura, conditions y materiales son los mismos que usan esos tipos de problema, prefijados por física.

::: info Verificado con solver
Las formas de los casos siguen Kratos master (leído 2026-10-15): el solver particionado de la FSIApplication, y el benchmark Mok FSI de la CoSimulationApplication (`tests/fsi_mok`). `scripts/verify-coupled/run.mjs` (5/5 comprobaciones) ejecuta la configuración FSI Mok de pared generada y el mismo caso mediante CoSimulation contra Kratos 10.4.4 (necesita las aplicaciones FSI, CoSimulation, Mapping, MeshMoving, FluidDynamics, StructuralMechanics y LinearSolvers): FSI termina 3 pasos acoplados con iteraciones de acoplamiento `[10,5,3]`, veredicto `converged` y residual final `5.6707e-9`; CoSimulation débil termina en 16,6 s con veredicto `unavailable`; CoSimulation fuerte+ALE termina con iteraciones `[1,3,2]` y residual `1.881e-6`; las filas de salida aisladas atribuyen tres archivos cada una a Fluid y Structure; y los seis recibos de resultados congelados se verifican. Los registros de convergencia acoplados se capturan como `src/test/fixtures/convergence/{fsi_mok,cosim_mok_weak,cosim_mok_strong}.jsonl` y se fijan en `coupledConvergenceFixtures.test.ts` y `coupledOutputs.test.ts`.
:::

## Cuál elegir

| | Fluid-Structure Interaction | Generic Coupling (CoSimulation) |
|---|---|---|
| Análisis | un `FsiAnalysis` que anida ambos solvers | un `CoSimulationAnalysis` que impulsa dos solvers separados |
| Archivos | `ProjectParameters.json`, `MainKratos.py` | `ProjectParametersCoSim.json`, `ProjectParametersCFD.json`, `ProjectParametersCSM.json`, `MainKratosCoSim.py` |
| Acoplamiento | siempre iterado (Dirichlet-Neumann con relajación o aceleración cuasi-Newton) | débil (un intercambio por paso) o fuerte (iterado hasta un criterio) |
| Malla de fluido | siempre se mueve (solver de malla ALE) | se mueve solo cuando *Move the fluid mesh (ALE)* está activado |
| Aplicaciones | FluidDynamics, StructuralMechanics, MeshMoving, Mapping, FSI | CoSimulation, FluidDynamics, StructuralMechanics, Mapping (+ MeshMoving con ALE) |

## Preparar un caso

1. Abra una malla que contenga ambos cuerpos. Cada física es un **domain**: asigne su cuerpo con *Fluid body* / *Structure body*, y sus conditions como lo haría en el tipo de problema de una sola física.
2. Marque la interfaz en **ambos** lados: un SubModelPart del lado fluido (*FSI fluid interface* o *Coupling interface (fluid side)*) y uno del lado estructura. Se permiten varios pares de interfaz; el n-ésimo lado fluido se acopla con el n-ésimo lado estructura, en el orden en que los asignó.
3. Asigne materiales a ambos cuerpos y genere. Generate escribe una malla por física (`<name>_Fluid.mdpa`, `<name>_Structural.mdpa`), cortada desde la malla abierta, y un archivo de materiales por física.
4. Si un participante necesita un ajuste que ningún formulario declara, use la tarjeta **Additional settings**: CoSimulation muestra una caja JSON por documento (`ProjectParametersCoSim.json`, `ProjectParametersCFD.json`, `ProjectParametersCSM.json`), y cada parche se fusiona al final solo en su propio documento. Los archivos de materiales y el driver no tienen caja. Véase [Additional settings](/guide/simulation#additional-settings) (en inglés).

## Qué comprueba Generate

Generate rechaza el caso, no escribe nada, y nombra qué corregir cuando:

- un dominio no tiene cuerpo, o un lado de interfaz no está asignado;
- los dos lados de una interfaz están asignados un número distinto de veces (se emparejan uno a uno);
- un lado de interfaz no tiene celdas de frontera de la dimensión correcta: conditions línea o elementos en 2D, conditions de superficie (caras) o elementos en 3D. Un mapper necesita geometría, así que una parte que contiene solo nodos se rechaza;
- las dos partes de un par no se solapan en el espacio (sus cajas envolventes se comparan con una tolerancia de una millonésima de la diagonal de la malla), lo que normalmente significa que el orden de emparejamiento está mal;
- los valores de paso temporal del fluido son inutilizables;
- solo CoSimulation: se elige acoplamiento fuerte sin movimiento de malla ALE (el fluido nunca vería el desplazamiento de la estructura), o *ALE mesh displacement* está asignado mientras ALE está apagado.

Las mismas comprobaciones corren en la tarjeta Preflight de la barra lateral y en `case_validate` de MCP.

## Opciones de CoSimulation

La sección **Coupling** del tipo de problema CoSimulation:

- **Coupling**: *Weak* escribe `coupled_solvers.gauss_seidel_weak`. *Strong* escribe `coupled_solvers.gauss_seidel_strong` con **Max coupling iterations** (`num_coupling_iterations`, predeterminado 10) y un criterio `relative_norm_previous_residual` por par de interfaz sobre el desplazamiento de la interfaz fluida, con **Absolute** y **Relative tolerance** (predeterminadas 1e-5 cada una).
- **Convergence accelerator** (acoplamiento fuerte): *MVQN* (predeterminado), *IQN-ILS*, *Aitken relaxation* (con sus cuatro cotas de relajación bajo Advanced) o *None*, uno por par de interfaz sobre el desplazamiento de la interfaz fluida.
- **Predictor**: *Average value* (con el peso β), *Linear* (desde la velocidad de interfaz, que agrega una entrada de datos `VELOCITY` por par) o *None*.
- **Mapper**: el mapper de MappingApplication entre cada par: elemento más cercano (predeterminado), vecino más cercano, o baricéntrico (que interpola en líneas en 2D y triángulos en 3D).
- **Move the fluid mesh (ALE)**: el participante fluido se vuelve un solver `ale_fluid` con **Mesh motion solver** de similitud estructural o Laplaciano. Sus interfaces siguen a la estructura, el fluido recibe el desplazamiento como `MESH_DISPLACEMENT`, y `processes.ale_boundary_conditions` retiene la malla fija en las interfaces y en cada frontera que marque con *ALE mesh displacement*.

La estructura lee la `REACTION` del fluido como su `POINT_LOAD` con el signo intercambiado (una reacción es la fuerza sobre el fluido) y envía su `DISPLACEMENT` de vuelta. El par *i* intercambia datos nombrados `fluid_interface_load`, `fluid_interface_load_2`, … así que un caso de un solo par conserva los nombres simples.

## Aplicaciones Kratos requeridas

Cada driver generado empieza comprobando que `KratosMultiphysics` y cada aplicación que el caso necesita pueden importarse, antes de leer o escribir nada. Una faltante detiene la corrida con código de salida 3 y una línea que la nombra. Las aplicaciones son las que nombran la etapa de análisis y los documentos generados (`kratos_module`, una clave de fábrica de solver lineal), más las que declara un tipo de problema (MeshMoving solo cuando ALE está activado). Se registran en `kkss-preparation-v1.json`.

Antes de lanzar, **Run** pregunta lo mismo al Python configurado y se niega con la lista de aplicaciones faltantes en lugar de iniciar una corrida que fallaría. Cuando esa sonda no puede responder (sin Python encontrado, un timeout), la corrida inicia y la comprobación propia del driver queda detrás de ella. MCP `case_run` hace lo mismo, y `case_validate` con `checkInstall: true` informa las aplicaciones faltantes sin ejecutar nada.

## Iteraciones de acoplamiento en el historial de convergencia

Ambos drivers escriben un registro por paso acoplado a `kkss-convergence-v2.jsonl`, que la vista Kratos Runs, el gráfico de convergencia y MCP `case_convergence` leen como cualquier otra corrida:

- **FSI** registra el número de comprobaciones de acoplamiento del paso, si el criterio propio de la FSIApplication convergió, y el residual de interfaz de cada comprobación, normalizado como lo registra el solver (`|res|/sqrt(nDOFS)`).
- **CoSimulation, fuerte** registra las iteraciones de acoplamiento, si el solver acoplado convergió, y por iteración el mayor `|r|/sqrt(n)` sobre sus criterios.
- **CoSimulation, débil** no evalúa ningún criterio, así que una corrida débil completada se informa como *unavailable*, nunca como convergida.

La fila del árbol lee, por ejemplo, *Convergence — step 12 · res 2.1e-6 · 4 coupling iterations · converged*. Las unidades del residual no se declaran.

## Monitores vivos del solver, adaptadores y salidas por solver

Un monitor definido con `liveInterval` (opcional; ausente significa cada paso del solver) lo escribe el gancho vivo del solver en el driver `MainKratos.py` generado, independientemente de la cadencia VTK: la configuración y el pequeño módulo auxiliar se escriben junto al caso, el gancho muestrea monitores `history` y fuentes de región `boundaryMean`/`boundaryIntegral`/`mean`/`min`/`max`/`sum` cada N pasos del solver, y `case_monitors` expone tanto la tabla de fotogramas guardados como el flujo `live`. Los monitores de coordenada `point` y `strainGauge` permanecen como fuentes de fotogramas guardados con una razón explícita de no soportados. `scripts/verify-monitors-convergence/run.mjs` (3/3) verifica un caso térmico de 16×16 triángulos: la primera fila viva aterriza a 0,174 s sin fotograma guardado aún (`vtkAtFirstLive: 0`), la corrida informa `liveAvailable: true` mientras su estado es `detached`, y tras terminar los flujos de historia de 200 pasos y media superficial de 8 pasos coinciden con los fotogramas guardados en los cuatro pasos compartidos hasta `1.428e-12` y `1.4788e-11` relativo; un tipo de problema JS de usuario recibe el adaptador genérico (`kkss.generic-convergence`) y una corrida real de Kratos converge con 3 pasos/4 registros; los drivers Buoyancy y CHT portan `kkss.buoyancy-convergence`/`kkss.cht-convergence`; y un caso de optimización informa `available: false, supported: false` nombrando el adaptador no soportado. Fixtures de convergencia reales de Kratos cubren corridas convergida, no convergida y muerta bajo `src/test/fixtures/convergence/`.

Las corridas acopladas atribuyen salidas por solver: `discoverOutputs` lee el documento de cada solver y cuenta sus archivos de salida configurados (filas Fluid/Structure), mostradas por el árbol Kratos Runs; los recibos aislados congelan los artefactos de cada corrida.

## Termo-mecánico (bidireccional, una malla compartida)

El tipo de problema **Thermo-Mechanical** (`thermoMechanical`, roadmap item 68) acopla la conducción y la mecánica estructural de otro modo: no hay interfaz que marcar ni corte de malla. Ambos dominios leen la **única malla del caso compartida** —Generate escribe un solo `.mdpa` adaptado (más `StructuralMaterials.json` y `ConvectionDiffusionMaterials.json`)— y el `ThermoMechanicallyCoupled` del solver (`convection_diffusion_analysis`) la importa en `Structure` y la clona en `ThermalModelPart` con nodos compartidos, así que `TEMPERATURE` vive en los nodos estructurales. El time stepping estructural manda el reloj; cada paso resuelve primero lo térmico y luego lo estructural. El `vtk_output` estándar corre sobre `Structure` e incluye `TEMPERATURE` junto a `DISPLACEMENT`.

Configúrelo como los tipos de problema de una sola física: asigne el cuerpo como *Structure body* y *Thermal body* (normalmente el mismo SubModelPart), dé a la estructura una ley **Thermal** (`ThermalElasticIsotropic3D` / `ThermalLinearPlaneStrain` / `ThermalLinearPlaneStress`, con el coeficiente de expansión y la temperatura de referencia), al lado térmico su conductividad/densidad/calor específico, y condiciones de temperatura/flujo de calor en el lado térmico. Generate rechaza por nombre: una ley estructural no térmica (desacoplaría silenciosamente la deformación térmica), una propiedad térmica no positiva y los análisis estructurales de autovalores/armónicos. Necesita StructuralMechanicsApplication y ConvectionDiffusionApplication (más ConstitutiveLawsApplication para la ley térmica). La forma sigue los JSON de prueba termo-mecánicos upstream; `scripts/verify-thermal/run.mjs` verifica las formas cerradas de barras libre/empotrada (`αΔT = 1.2e-4`, error de expansión `3.3e-8`, tensión empotrada `EαΔT = 24 MPa`), el rechazo de ley elástica plana y el caso escalonado de malla compartida (campo lineal estacionario 300→400 K hasta `9e-5 K`, expansión en la punta `0.00068193 m` frente a analítica `0.00068220 m`).

## Puertos Python

`example/problemtypes/coupled.py` define ambos tipos de problema en Python (`fsi_py`, `cosim_py`) y está probado en paridad contra los incorporados, incluidos los documentos de participante de CoSimulation. Muestra `domains`, `coupling_interfaces`, `driver_template` y un hook `extra_files` que devuelve documentos JSON; véase [Authoring Problemtypes (Python)](/guide/problemtype-python) (en inglés).

## No proporcionado

CoSimIO y solvers externos (no Kratos), los aceleradores IBQN y SVD aleatorizado de la FSIApplication, y la FSI embebida no se ofrecen. Las variantes MPI/Trilinos del generador sí se ofrecen y están verificadas en 2 y 4 rangos (`scripts/verify-mpi/run.mjs`). Las filas de salida por solver y la atribución de corridas aisladas se distribuyen con el descubrimiento de salidas acopladas y los recibos del espacio de corrida.

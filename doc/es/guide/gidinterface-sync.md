# Sincronización con GiDInterface

> Esta página es una traducción al español de la [versión en inglés](/guide/gidinterface-sync).

Los tipos de problema incorporados reflejan [KratosMultiphysics/GiDInterface](https://github.com/KratosMultiphysics/GiDInterface), la interfaz que Kratos mismo distribuye para GiD. Esta página registra qué se comparó, para que una sincronización posterior sea un diff y no un redescubrimiento.

**Base:** GiDInterface `master` en el commit `36c552f` (2026-09-04).

## Qué está alineado

| App GiD | Incorporada | Notas |
|---|---|---|
| Structural | [`structural`](/es/reference/problemtypes/structural) | formulaciones (pequeño/grande desplazamiento, mixta, láminas, vigas, cerchas, cables), estrategias estática / dinámica / de autovalores, esquemas Newmark y Bossak, amortiguación de Rayleigh, criterios de convergencia no lineal, solver lineal, GDL de sólido y deformación, condiciones iniciales y cargas |
| Fluid | [`fluid`](/es/reference/problemtypes/fluid) | QSVMS / DVMS / FIC / VMS monolítico con BDF2 o Bossak, paso fraccionario, ley de pared, restricciones personalizadas, gravedad,split de piel / sin piel |
| CompressibleFluid | [`compressibleFluid`](/es/reference/problemtypes/compressibleFluid) | Navier-Stokes compresible explícito (2D) con captura de choques |
| EmbeddedFluid | [`embeddedFluid`](/es/reference/problemtypes/embeddedFluid) | formulación embebida, lectura de distancia, arrastre, adaptatividad MMG; el asistente de caja envolvente no se reproduce |
| FreeSurface | [`freeSurface`](/es/reference/problemtypes/freeSurface) | level set basado en aristas |
| ConvectionDiffusion | [`convectionDiffusion`](/es/reference/problemtypes/convectionDiffusion) | estacionario / transitorio, criterios de convergencia, flujo de calor y cara térmica |
| PotentialFluid | [`potentialFlow`](/es/reference/problemtypes/potentialFlow) | campo lejano, estela, cuerpo |
| ShallowWater | [`shallowWater`](/es/reference/problemtypes/shallowWater) | los tres solvers y sus esquemas, paso temporal adaptativo, perturbación inicial, flujo impuesto |
| Buoyancy | [`buoyancy`](/es/reference/problemtypes/buoyancy) | `ThermallyCoupled` con la fuerza de Boussinesq |
| ConjugateHeatTransfer | [`conjugateHeatTransfer`](/es/reference/problemtypes/conjugateHeatTransfer) | dominios fluido y sólido, listas de interfaz, modelers |
| FSI | [`fsi`](/es/reference/problemtypes/fsi) | Dirichlet-Neumann particionado, solver de malla ALE, mapeador de interfaz |

Los casos guardados de versiones anteriores siguen funcionando: los ids de campo no cambian y la reagrupación es puramente visual.

## En qué difiere deliberadamente la extensión

- Las listas de procesos siguen a GiD (`initial_conditions_process_list`, `constraints_process_list`, `loads_process_list`, `list_other_processes`), con las listas por física de las apps acopladas. El flujo de calor térmico y la cara térmica viven en la lista de restricciones, tal como GiD los escribe.
- Los tipos de problema acoplados cortan la malla que tiene abierta en lugar de esperar una por física, y rechazan un caso con un dominio o una interfaz faltante antes de escribir nada. FSI comprueba además que los lados de la interfaz se emparejen uno a uno, porten celdas de frontera de la dimensión correcta y se solapen, y su driver registra las iteraciones de acoplamiento de cada paso. El tipo de problema genérico CoSimulation (`cosim`) no tiene contraparte en GiD; su forma sigue el benchmark Mok FSI de CoSimulationApplication (véase [Simulaciones acopladas](/guide/coupled-simulations) (en inglés)). Thermo-Mechanical tampoco tiene app en GiD (GiDInterface no tiene una app ThermoMechanical): su forma sigue los JSON de prueba del solver upstream, y es el único tipo de problema acoplado que comparte una única malla del caso entre dominios en lugar de cortarla.
- El flujo potencial escribe el campo lejano con `apply_far_field_and_wake_process` (el proceso que Kratos actual distribuye; GiD aún nombra el antiguo `apply_far_field_process`), y no ofrece entradas de estela 3D, de punta de ala ni de cuerpo 3D porque GiD mismo solo escribe un `placeholder_process` para ellas.
- Los tipos de problema nuevos están escritos desde los escritores de GiDInterface y no han sido ejecutados con solver en este repositorio.

## No proporcionado

Dam, GeoMechanics, PFEM y sus variantes, Stent, CDEM, DEMPFEM, FluidDEM y StenosisWizard. (DEM salió de esta lista en 5.60.0, roadmap item 69 incremento 2: esferas sembradas sobre paredes FEM rígidas, desde las propias formas de prueba de DEMApplication fijada; extendido con inyectores de partículas en 5.61.0, cúmulos preubicados en 5.62.0 e inyectores de cúmulos en 5.64.0. MPM salió en 5.63.0: cuerpo + retícula de fondo, gravedad y desplazamientos de retícula, extendido en 5.64.0 con fronteras de deslizamiento y cargas de partículas —las interfaces de acoplamiento quedan por autorar—.)

El **contacto** estructural salió de esta lista en 5.44.0 (antiguo item 55 del roadmap): está autorado para el tipo de problema estructural desde ContactStructuralMechanicsApplication de Kratos (mortero ALM sin fricción/con fricción, penalización y tying de malla) en lugar de desde GiDInterface, que no tiene una app de contacto estructural propia — véase [Contact](/guide/contact) (en inglés).

## Actualizar

Compare `apps/<App>/xml/{Elements,Conditions,Strategies,NodalConditions,ConstitutiveLaws,Materials,Processes}.xml`, los árboles `*.spd` y `write/writeProjectParameters.tcl` con el incorporado correspondiente en `src/problemtype/builtins/`. Mantenga estables los ids de campo, agregue opciones nuevas como campos en un grupo, regenere los puertos Python con `node scripts/problemtype-to-python.mjs <id>` y actualice el commit base de arriba.

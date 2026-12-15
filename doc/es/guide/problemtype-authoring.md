# Autorar tipos de problema (JavaScript)

> Esta página es una traducción al español de la [versión en inglés](/guide/problemtype-authoring).

Un **tipo de problema** enseña a la extensión cómo construir `ProjectParameters.json` para un tipo de análisis Kratos: qué ajustes del solver exponer, qué condiciones de frontera existen y cómo mapea cada una a un proceso Kratos, qué leyes constitutivas aplican, y qué escribir a `vtk_output`.

Suelte un archivo `.js` en `.kratos/problemtypes/` dentro de su espacio de trabajo (o cualquier directorio listado en el ajuste `kratos.problemtypes.extraPaths`) y aparece en el desplegable Problemtype junto a los incorporados. Los archivos se recargan cada vez que se abre una vista previa de malla; un archivo que no carga aparece como una entrada deshabilitada con el error, nunca rompiendo la vista previa.

## El modelo

`defineProblemtype(declaration, hooks)` toma dos argumentos:

- una **declaración** — JSON simple que describe metadatos, campos de formulario, condiciones y materiales. La barra lateral renderiza los formularios directamente desde ella.
- **hooks** — funciones para las partes que necesitan lógica. Solo `solverSettings` es requerido; todo lo demás tiene predeterminados sensatos.

El archivo corre en una sandbox: `defineProblemtype` es la única API disponible (sin `require`, sin acceso al sistema de archivos). La evaluación de la declaración está acotada a 2 segundos.

## Un ejemplo completo

```js
// .kratos/problemtypes/my_thermal.js
defineProblemtype({
  id: "myThermal",                       // unique; stored in the case file
  name: "My Thermal",                    // shown in the dropdown
  description: "Custom transient heat transfer",
  analysisStage:
    "KratosMultiphysics.ConvectionDiffusionApplication.convection_diffusion_analysis",
  modelPartName: "ThermalModelPart",     // root model part
  materialsFileName: "ThermalMaterials.json",
  domainSizes: [2, 3],

  // Rendered as collapsible forms; field ids must be unique across sections.
  sections: [
    { id: "problem", label: "Problem data", fields: [
      { id: "timeStep", label: "Time step", type: "number", default: 0.1 },
      { id: "endTime",  label: "End time",  type: "number", default: 1.0 },
      { id: "echoLevel", label: "Echo level", type: "int", default: 1 },
    ]},
  ],

  // The Parts pseudo-condition marks the computing domain (no process emitted).
  partsCondition: "parts",
  conditions: [
    { id: "parts", label: "Thermal body", list: "list_other_processes",
      target: "volume", fields: [], processTemplate: {} },

    { id: "temperature", label: "Fixed temperature",
      list: "constraints_process_list",   // constraints | loads | other
      target: "any",                      // hint for the SubModelPart picker
      fields: [{ id: "value", label: "T [K]", type: "number", default: 293.15 }],
      // Declarative process mapping. Placeholders resolved per assignment:
      //   "$path"       → "ThermalModelPart.Boundary.Left" (the assigned part)
      //   "$root"       → "ThermalModelPart"
      //   "$field:<id>" → the assignment's value for that field
      processTemplate: {
        python_module: "assign_scalar_variable_process",
        kratos_module: "KratosMultiphysics",
        process_name: "AssignScalarVariableProcess",
        Parameters: {
          model_part_name: "$path",
          variable_name: "TEMPERATURE",
          constrained: true,
          value: "$field:value",
          interval: [0.0, "End"],
        },
      }},
  ],

  materialLaws: [
    { id: "thermal", name: "",            // empty name = no constitutive_law block
      variables: [
        { id: "DENSITY", label: "ρ", type: "number", default: 1000, unit: "kg/m³" },
        { id: "CONDUCTIVITY", label: "k", type: "number", default: 0.6, unit: "W/(m·K)" },
        { id: "SPECIFIC_HEAT", label: "c", type: "number", default: 4184, unit: "J/(kg·K)" },
      ]},
  ],

  output: { nodalDefaults: ["TEMPERATURE"] },
}, {
  // Required: builds solver_settings from the (flattened) form values.
  solverSettings: (values, ctx) => ({
    solver_type: "transient",
    analysis_type: "linear",
    model_part_name: ctx.modelPartName,
    domain_size: ctx.domainSize,
    model_import_settings: { input_type: "mdpa", input_filename: ctx.mdpaStem },
    material_import_settings: { materials_filename: ctx.materialsFileName },
    echo_level: values.echoLevel,
    problem_domain_sub_model_part_list: ctx.partsModelParts,
    processes_sub_model_part_list: ctx.skinModelParts,
    time_stepping: { time_step: values.timeStep },
  }),
});
```

## Tipos de campo

| `type` | Renderizado como | Valor |
|---|---|---|
| `number` | entrada numérica | `number` |
| `int` | entrada numérica (paso 1) | `number` |
| `string` | entrada de texto | `string` |
| `bool` | casilla | `boolean` |
| `enum` | desplegable (necesita `options: [{value, label?}]`) | `string` |
| `vector3` | tres entradas numéricas | `[number, number, number]` |
| `numberList` / `stringList` | entrada de texto separada por comas | `number[]` / `string[]` |
| `smp` | selector de SubModelPart | una ruta de SubModelPart separada por barras |
| `smpList` | chips de SubModelPart con un selector de adición | `string[]` de rutas |
| `ref` | desplegable de los nombres de entrada de la colección nombrada por `refCollection` | un nombre de entrada |
| `caseValue` | desplegable agrupado de cada valor numérico del caso (solo dentro de una [colección](#collections-named-repeatable-entries)) | una dirección de valor del caso, véase abajo |

Los campos también aceptan `help` (tooltip) y `visibleWhen: { field, equals }` (mostrar solo cuando otro campo del mismo formulario tiene un valor).

## Unidades y presets de material

Un campo puede declarar la unidad en la que se introduce su valor:

```js
{ id: "DENSITY", label: "ρ", type: "number", default: 1000, unit: "kg/m³" }
```

Es opcional, y importa para los [presets de material](./simulation#material-presets): los valores de una fila del catálogo se **convierten a la unidad de su campo** antes de llegar al caso, que es lo que permite que una fila publicada en `g/cm³` rellene una variable declarada en `kg/m³`. Sin ello la unidad se infiere de los corchetes en `label` (`"Density [kg/m³]"`), luego de un nombre de variable Kratos bien conocido (`DENSITY`, `YOUNG_MODULUS`, `DYNAMIC_VISCOSITY`, …). Cuando no puede establecerse ninguna unidad en ningún lado, un valor de preset se acepta solo como coincidencia exacta —nunca se deja pasar sin convertir, porque un número en unidades desconocidas no es un número que nadie pueda defender—.

Las cantidades reconocidas son densidad, longitud, tiempo, masa, fuerza, presión y módulo de rigidez (`Pa`, `kPa`, `MPa`, `GPa`, `bar`, `psi`, `ksi`), viscosidad dinámica (`Pa·s`, `mPa·s`, `cP`, `P`), viscosidad cinemática (`m²/s`, `mm²/s`, `cSt`, `St`), conductividad térmica, calor específico y razones adimensionales —las dos últimas son útiles para entradas de material adimensionales—. Las conversiones son **factores, nunca desplazamientos**, así que una unidad afín (°C, °F) está deliberadamente ausente; declare tal campo sin `unit` en lugar de fingir convertirlo.

Un preset se aplica contra una ley por **id** de variable, y una ley también puede declarar un conjunto de variables que una fila del catálogo puede rellenar agregando su id al arreglo `laws` del preset. Una ley que ninguna fila distribuida ni de usuario nombra simplemente no ofrece presets en el formulario —los campos numéricos aún funcionan—.

## Leyes de material

Una ley porta más que sus variables cuando su nombre (o la fábrica que configura) viene de una aplicación Kratos y su bloque `constitutive_law` necesita ajustes:

```js
materialLaws: [
  { id: "linear_elastic_3d", name: "LinearElastic3DLaw", group: "Elastic", variables: [ /* … */ ] },
  { id: "vm_plasticity", name: "SmallStrainIsotropicPlasticityFactory", group: "Plasticity",
    application: "ConstitutiveLawsApplication",          // required by the driver when a material uses the law
    parameters: { law_type: "SmallStrainIsotropicPlasticityFactory", yield_surface: "VonMises" },
    when: { field: "solverType", equals: "static" },      // offered only for the setup it is written for
    variables: [ /* … */ ] },
]
```

- **`application`** nombra la aplicación Kratos de la que viene la ley (o su fábrica). Un archivo de materiales no porta ninguna ruta de módulo, así que el escaneo del documento no puede encontrarla: el driver generado requiere la aplicación cada vez que un material realmente usa la ley.
- **`group`** es el encabezado bajo el que se lista la ley en el formulario Materials.
- **`parameters`** son claves extra del bloque `constitutive_law` generado, escritas tal cual —el `law_type`, `yield_surface`, `plastic_potential` de las fábricas de ConstitutiveLawsApplication—. El `name` del bloque permanece el nombre propio de la ley (un `parameters.name` se rechaza).
- **`when`** es una regla de visibilidad (o lista) sobre los valores del caso —la formulación de elemento o solver cuyo conjunto de leyes constitutivas pertenece a la ley—. El formulario oculta una ley cuyas reglas no se cumplen, y Generate rechaza un material aún asignado a ella, así que cambiar la preparación nunca puede cambiar silenciosamente lo que una ley significa.

## Nomenclatura de malla, iconos y listas de procesos personalizadas

- **`meshNaming`** declara los nombres de bloque de elementos/conditions que el solver espera en el mdpa. Cuando la malla previsualizada difiere, Generate escribe una copia renombrada `<stem>_case.mdpa` y apunta `input_filename` a ella:

  ```js
  meshNaming: {
    elements: "$field:elementBase",      // string, "$field:<id>", or per-dim
    conditions: { 2: "LineLoadCondition", 3: "SurfaceLoadCondition" },
  }
  ```

  El nombre final de bloque es `<base><dim>D<nodesPerCell>N` (la convención GiD). Use bases genéricas (`"Element"`, `"WallCondition"`) cuando el solver reemplaza elementos él mismo; concretas (estructurales) cuando no. Los bloques de condición puntuales (de un nodo) nunca se renombran.

  Cuando ninguna base única puede describir los nombres de una formulación (láminas, membranas, cables, muelles), la clase toma una **tabla `{ field, names }`**: el valor de un campo enum elige la entrada de esa formulación, que es una plantilla (`"SpringDamperElement{dim}D"`, con marcadores `{dim}`/`{nodes}`), un nombre exacto (`"CableElement3D2N"`), o una tabla `{dim: {nodes: name}}` de nombres exactos. Un valor sin entrada conserva el significado de la base, así que una tabla solo lista las excepciones:

  ```js
  meshNaming: {
    elements: {
      field: "elementBase",
      names: {
        ShellThinElementCorotational: { 3: { 3: "ShellThinElementCorotational3D3N", 4: "ShellThinElementCorotational3D4N" } },
        SpringDamperElement: "SpringDamperElement{dim}D",
        CableElement: "CableElement3D2N",
      },
    },
  }
  ```

  Una tabla de formas también dice qué formas *tiene* la formulación: un bloque de malla de cualquier otra forma se rechaza (preflight lo informa como un error) en lugar de renombrarse a un tipo Kratos que no existe. Una tabla de formas que nombra una forma de un nodo (`{3: {1: "NodalConcentratedElement3D1N"}}`) levanta la guarda de bloques puntuales para ella.
- **`icon`** nombra un icono de barra de herramientas mostrado en los formularios del tipo de problema —los incorporados usan sus propios logos (`ptStructural`, `ptFluid`, `ptThermal`, `ptPotentialFlow`, `ptShallowWater`, `ptCompressible`, `ptEmbedded`, `ptFreeSurface`, `ptBuoyancy`, `ptConjugateHeat`, `ptFsi`); los iconos conceptuales para grupos y condiciones son `ptTime`, `ptSolver`, `ptConstraint`, `ptLoad`, `ptInitial`, `ptGravity`, `ptParallel`, `ptCoupling` y `ptParts`; los ids desconocidos recurren al glifo genérico de tipo de problema—.
- **`list`** en una condición también puede ser un nombre personalizado de lista de procesos (p. ej. `boundary_conditions_process_list` de Shallow Water) —las tres listas estándar de GiD siempre se emiten junto a cualquiera personalizada—.

## Disposición: grupos, categorías y familias

Todo esto es opcional y puramente presentacional —cambian cómo dibuja la barra lateral los formularios, nunca lo que se guarda en `<stem>.kratoscase.json` ni lo que se genera—.

- Una sección puede declarar `groups: [{ id, label, icon?, collapsed? }]`; un campo se une a uno con `group: "<id>"`. Los campos sin grupo se dibujan primero, los campos `advanced: true` sin grupo se pliegan bajo un único grupo *Advanced* colapsado, y un grupo cuyos campos están todos ocultos por `visibleWhen` no se dibuja. Conserve los ids existentes de campo al reagrupar —los casos guardados se indexan por `values[sectionId][fieldId]`—.
- Un campo puede portar `min`, `max` y `step` (entradas numéricas) y un `visibleWhen` que es una regla `{ field, equals }` / `{ field, oneOf }` o un arreglo de reglas que deben cumplirse todas.
- Una condición tiene una `category` —`"initial"`, `"constraints"`, `"loads"` o `"other"`— que decide la rama bajo la que se lista; cuando se omite se deriva de su `list` de proceso. `icon` nombra su icono de barra de herramientas, y `noProcess: true` marca una condición que solo etiqueta un SubModelPart para los hooks (una interfaz) y no emite ningún proceso.
- Una condición puede declarar `emit: { sibling, source, family }` para sintetizar las conditions Kratos que su carga necesita: asignarla reemite las entidades propias de la parte en un SubModelPart hermano (`<part name><sibling>` bajo el mismo padre) —sus nodos como conditions de un nodo (`source: "nodes"`, familias `"point"`/`"moment"`, con `pointName` reemplazando la base `PointLoadCondition` cuando se da), o sus entidades línea como conditions de carga móvil (`source: "lines"`, familia `"moving"`)— y el proceso apunta al hermano. `family: "point"` elige `PointLoadCondition<dim>D1N`, o `axisymmetricPoint` para formulaciones axisimétricas 2D (nombrado por `formulationField`). La malla rara vez porta estas conditions, pero apuntar al hermano es incondicional, así que los documentos nunca dependen de lo que la malla contuviera. La API de autoría Python toma el mismo dict como `emit=`.
- `family` (`"solid"`, `"fluid"`, `"thermal"`, `"coupled"`, `"reduced"`, `"optimization"`, `"particles"`, `"workflow"`) pone el tipo de problema en un grupo del desplegable.

## Colecciones: entradas nombradas y repetibles

Las secciones retienen un valor por campo y las condiciones una asignación por SubModelPart. Algunas preparaciones no necesitan ninguna de las dos: una optimización tiene una lista de *responses*, *controls* y *constraints*, y una constraint nombra una de las responses; un modelo de orden reducido tiene una lista de *parameters*, cada uno nombrando un valor en otra parte del caso. Una colección es esa forma:

```js
collections: [
  {
    id: "responses", label: "Responses", min: 1,
    entryTypes: [
      { id: "mass", label: "Mass", parts: { label: "Evaluated on", target: "any" },
        fields: [{ id: "perturbationSize", label: "Perturbation size", type: "number", default: 1e-6 }] },
    ],
    defaults: [{ name: "mass", type: "mass" }],
  },
  {
    id: "constraints", label: "Constraints",
    entryTypes: [
      { id: "limit", label: "Response limit",
        fields: [{ id: "response", label: "Response", type: "ref", refCollection: "responses" }] },
    ],
  },
],
```

- Una colección tiene `id`, `label`, uno o más `entryTypes`, conteos opcionales de entradas `min` / `max`, `icon`, `help` y `defaults` (`{ name, type, values? }` sembrados en un caso nuevo).
- Un tipo de entrada tiene sus propios `fields`, y `parts: { label, target, min?, max? }` cuando las entradas aplican a SubModelParts (una región de diseño).
- Los nombres de entrada son identificadores (`[A-Za-z_][A-Za-z0-9_]*`) y únicos dentro de la colección. Renombrar una entrada en la barra lateral reescribe cada campo `ref` que la nombraba, en secciones y en otras entradas.
- Un campo `ref` puede vivir en una sección o en una entrada. Un `ref` cuya entrada ya no existe se dibuja en rojo, y Generate rechaza el caso.
- El caso guarda las entradas bajo `CaseState.collections[collectionId]` como `{ name, type, parts, values }` en `<stem>.kratoscase.json`.
- Generate rechaza un caso con muy pocas o demasiadas entradas, un nombre duplicado o inválido, un tipo de entrada desconocido, un conteo de partes fuera de las cotas del tipo de entrada, un SubModelPart faltante de la malla, o un `ref` colgante. Preflight informa los mismos problemas, con el SubModelPart encuadrado donde lo hay.
- Los hooks reciben `ctx.collections[collectionId]`: las entradas con predeterminados fusionados en `values` y `modelParts`, las partes como nombres punteados Kratos bajo el model part raíz.
- El `visibleWhen` de un campo de entrada puede nombrar otro campo de la misma entrada o un campo de cualquier sección (`algorithmType`, por ejemplo).

Un campo `caseValue` retiene la dirección de un valor numérico del caso:

| Dirección | Nombra |
|---|---|
| `section:<sectionId>/<fieldId>` | un campo de sección |
| `assignment:<conditionId>@<smpPath>/<fieldId>` | un campo de la primera asignación de esa condición en ese SubModelPart |
| `material:<smpPath>/<variable>` | una variable de material de la asignación en ese SubModelPart |

Un `[0]`, `[1]` o `[2]` final selecciona un componente de un `vector3`. La barra lateral ofrece cada número y componente vectorial que el caso retiene actualmente, agrupados por secciones, condiciones y materiales.

Los incorporados [Optimización estructural](./optimization) y [modelo de orden reducido](./reduced-order-models) están escritos así.

## Tipos de problema acoplados: dominios

`domains: [{ id, label, modelPartName, mdpaSuffix, materialsFileName?, partsCondition, conditionIds, required?, meshNaming? }]` declara una física cada uno; una ley de material se une a un dominio con `domain: "<id>"`. `GenContext.domains[id]` porta el propio `modelPartName`, `mdpaStem`, asignaciones, materiales y partes de ese dominio, así que `$path` se resuelve contra el model part correcto. Los hooks opcionales completan el cuadro: `validate(ctx)` devuelve mensajes que hacen que Generate rechace el caso, y `extraFiles(ctx, materials)` devuelve archivos adicionales a escribir junto al caso. Los incorporados Buoyancy, Conjugate Heat Transfer y FSI son composiciones de los de una sola física y son buenos puntos de partida. Un tipo de problema cuyo documento primario no es un documento `ProjectParameters` nombra el suyo con `primaryDocumentName`, y su driver con `driverScriptName` (ambos por defecto `ProjectParameters.json` y `MainKratos.py`). La generación, la corrida, el registro de preparación y el archivo de problema leen esos nombres. El tipo de problema incorporado genérico CoSimulation (`cosim`) escribe una configuración de acoplamiento como su documento primario, y su hook `extraFiles` escribe el documento del solver propio de cada participante llamando `buildProcesses` y `buildSolverDocument` del tipo de problema de física sobre el contexto de dominio de ese participante.

`solverDocuments` lista cada documento JSON del solver que el tipo de problema escribe, el primario primero y excluyendo los archivos de materiales y el driver —los documentos que las cajas de [Additional settings](./simulation#additional-settings) de un caso pueden parchear—. Es opcional: sin él el único documento parcheable es el primario. `validateDeclaration` rechaza una lista que está vacía, repite un nombre, no empieza con el documento primario, contiene cualquier cosa que no sea un nombre de archivo `.json` simple, o nombra un archivo de materiales o el driver. El tipo de problema CoSimulation declara sus tres documentos (`ProjectParametersCoSim.json`, `ProjectParametersCFD.json`, `ProjectParametersCSM.json`).

`couplingInterfaces: [{ label, sides: [fluidConditionId, structureConditionId] }]` nombra pares de condiciones de interfaz (normalmente unas `noProcess`, una por dominio). Generate rechaza entonces un caso cuyos dos lados están asignados un número distinto de veces (el n-ésimo de un lado se empareja con el n-ésimo del otro), cuyo lado no porta celdas línea en 2D o celdas de cara en 3D, o cuyas partes emparejadas no se solapan en el espacio, nombrando el SubModelPart. `driverTemplate` elige un driver distribuido cuando no hay hook `mainScript`: `"standard"` (el `MainKratos.py` predeterminado), `"fsi"` (FsiAnalysis) o `"cosim"` (CoSimulationAnalysis leyendo `primaryDocumentName`); los dos últimos registran las iteraciones de acoplamiento de cada paso en el historial de convergencia. Véase [Simulaciones acopladas](./coupled-simulations) para cómo los usan los incorporados.

## Aplicaciones Kratos requeridas

La generación calcula qué aplicaciones Kratos necesita un caso: la aplicación de la etapa de análisis y cada aplicación que nombran los documentos escritos (un `kratos_module`, una clave de fábrica de solver lineal como `"LinearSolversApplication.sparse_lu"`). Declare el resto con `applications`, una lista de nombres o entradas `{ application, when }` cuya regla `when` (la grafía `visibleWhen`) se lee contra los valores de sección —por ejemplo `{ application: "MeshMovingApplication", when: { field: "aleMesh", equals: true } }`—. La unión se registra en `kkss-preparation-v1.json`, cada driver empieza comprobando que puede importarlas (código de salida 3 nombrando lo que falta), y Run pregunta al Python configurado antes de lanzar.

## El contexto de hooks

Cada hook recibe un `ctx` JSON simple:

| Clave | Contenido |
|---|---|
| `mdpaStem` | nombre de archivo mdpa sin extensión (`model_import_settings.input_filename`) |
| `domainSize` | `2` o `3`, derivado de la malla y acotado a `domainSizes` |
| `modelPartName`, `materialsFileName` | desde la declaración |
| `values` | todos los valores de campo de sección aplanados (predeterminados fusionados) |
| `assignments`, `materials` | las asignaciones crudas del usuario |
| `partsModelParts` | nombres punteados de las asignaciones Parts (p. ej. `["FluidModelPart.Parts.Fluid"]`) |
| `skinModelParts` | nombres punteados de cada asignación no-Parts |
| `subModelParts` | todas las rutas de SubModelPart disponibles en la malla |
| `collections` | id de colección → entradas resueltas (`name`, `type`, `parts`, `values` con predeterminados fusionados, `modelParts` punteados); presente cuando el tipo de problema declara colecciones |

## Hooks opcionales

```ts
buildProcess(cond, assignment, ctx)   // → process object, or undefined to
                                      //   fall back to the processTemplate
postProcess(projectParameters, ctx)   // → last-chance mutation of the document
mainScript(ctx)                       // → replaces the default MainKratos.py
```

`buildProcess` es la escotilla para procesos que una plantilla estática no puede expresar —el tipo de problema incorporado Structural lo usa para difundir una sola casilla "Fixed" a `constrained: [true, true, true]` por componente Kratos, y el tipo de problema incorporado Fluid deriva `volume_model_part_name` / `skin_parts` desde las asignaciones dentro de `solverSettings`—.

## Forma del documento generado

```json
{
  "analysis_stage": "...",
  "problem_data":   { "problem_name", "parallel_type", "echo_level", "start_time", "end_time" },
  "solver_settings": { ...your solverSettings hook... },
  "processes": {
    "constraints_process_list": [ ...assignments... ],
    "loads_process_list":       [ ...assignments... ],
    "list_other_processes":     [ ...assignments... ]
  },
  "output_processes": { "gid_output": [], "vtk_output": [ ...always present... ] }
}
```

`problem_data.start_time` / `end_time` / `echo_level` se leen de los valores aplanados bajo los ids convencionales `startTime`, `endTime`, `echoLevel` (predeterminados `0`, `1`, `1`).

¿Prefiere Python? La misma API está disponible como un [módulo Python](./problemtype-python), y puertos Python fieles de los cinco tipos de problema incorporados se distribuyen como ejemplos copiables en [`example/problemtypes/`](https://github.com/loumalouomega/VSCode-MDPA-Preview/tree/master/example/problemtypes).

### Compatibilidad numérica y de procesos Kratos

Los campos de material declarados como `number` (y los componentes vectoriales) se serializan con tokens JSON reales aun para valores enteros, como `1000.0`; el importador térmico de Kratos los distingue de los enteros. Use `int` para datos de material genuinamente enteros. El análisis térmico estacionario incorporado selecciona elementos Laplacianos, mientras su análisis transitorio retiene la formulación transitoria. Las direcciones de ejes fluidas se convierten a vectores; las direcciones de normal automáticas permanecen simbólicas. El proceso de campo lejano de flujo potencial y los parámetros de topografía de aguas someras siguen las APIs de Kratos 10.4.3. Los ejemplos Python se prueban para salida generada idéntica.

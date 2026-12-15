# Autorar tipos de problema (Python)

> Esta página es una traducción al español de la [versión en inglés](/guide/problemtype-python).

Los tipos de problema pueden escribirse en Python en lugar de [JavaScript](/guide/problemtype-authoring) (en inglés) —la API es la misma, deletreada snake_case—. Suelte un archivo `.py` en `.kratos/problemtypes/` y aparece en el desplegable Problemtype.

**Ejemplos completos trabajados**: puertos Python fieles de los cinco tipos de problema incorporados viven en [`example/problemtypes/`](https://github.com/loumalouomega/VSCode-MDPA-Preview/tree/master/example/problemtypes) (`structural.py`, `fluid.py`, `convection_diffusion.py`, `potential_flow.py`, `shallow_water.py`). Una prueba de paridad los mantiene byte-idénticos a los originales TypeScript, así que son siempre una referencia vigente y ejecutable —copie uno y empiece a editar—.

Los tipos de problema Python corren dentro de [Pyodide](https://pyodide.org/) (Python compilado a WebAssembly, incluido con la extensión) —**no** usan su Python del sistema y no pueden importar Kratos ni tocar el sistema de archivos—. Solo *describen* el caso; el `ProjectParameters.json` generado corre con su instalación real de Kratos como cualquier otro caso. El intérprete (~14 MB de WASM) carga perezosamente la primera vez que se descubre un tipo de problema `.py`, así que no hay costo cuando no usa la función.

## Un ejemplo completo

```python
# .kratos/problemtypes/my_thermal.py
from kratos_problemtype import define_problemtype, section, field, condition, material_law

def solver_settings(values, ctx):
    # ctx is a dict with snake_case keys — see the table below.
    return {
        "solver_type": "transient",
        "analysis_type": "linear",
        "model_part_name": ctx["model_part_name"],
        "domain_size": ctx["domain_size"],
        "model_import_settings": {"input_type": "mdpa", "input_filename": ctx["mdpa_stem"]},
        "material_import_settings": {"materials_filename": ctx["materials_file_name"]},
        "echo_level": values["echoLevel"],
        "problem_domain_sub_model_part_list": ctx["parts_model_parts"],
        "processes_sub_model_part_list": ctx["skin_model_parts"],
        "time_stepping": {"time_step": values["timeStep"]},
    }

define_problemtype(
    id="myThermal",
    name="My Thermal (py)",
    description="Custom transient heat transfer",
    analysis_stage="KratosMultiphysics.ConvectionDiffusionApplication.convection_diffusion_analysis",
    model_part_name="ThermalModelPart",
    materials_file_name="ThermalMaterials.json",
    domain_sizes=[2, 3],
    sections=[
        section("problem", "Problem data",
                field("timeStep", "Time step", "number", default=0.1),
                field("endTime", "End time", "number", default=1.0),
                field("echoLevel", "Echo level", "int", default=1)),
    ],
    parts_condition="parts",
    conditions=[
        condition("parts", "Thermal body", list="list_other_processes",
                  target="volume", process_template={}),
        condition("temperature", "Fixed temperature",
                  list="constraints_process_list", target="any",
                  fields=[field("value", "T [K]", "number", default=293.15)],
                  process_template={
                      "python_module": "assign_scalar_variable_process",
                      "kratos_module": "KratosMultiphysics",
                      "process_name": "AssignScalarVariableProcess",
                      "Parameters": {
                          "model_part_name": "$path",
                          "variable_name": "TEMPERATURE",
                          "constrained": True,
                          "value": "$field:value",
                          "interval": [0.0, "End"],
                      },
                  }),
    ],
    material_laws=[
        material_law("thermal", "", variables=[
            field("DENSITY", "ρ", "number", default=1000),
            field("CONDUCTIVITY", "k", "number", default=0.6),
            field("SPECIFIC_HEAT", "c", "number", default=4184),
        ]),
    ],
    output={"nodal_defaults": ["TEMPERATURE"]},
    solver_settings=solver_settings,        # required hook
    # build_process=..., post_process=..., main_script=...   (optional hooks)
)
```

## Superficie de la API

```python
field(id, label, type, default=None, options=None, visible_when=None,
      unit=None, help=None, group=None, min=None, max=None, step=None,
      advanced=None, ref_collection=None) # unit: e.g. "kg/m³" — see below
field_group(id, label, icon=None, collapsed=None)
section(id, label, *fields, groups=None, icon=None)
condition(id, label, list="constraints_process_list", target="any",
          fields=(), process_template=None, help=None, category=None,
          icon=None, no_process=None, emit=None)
domain(id, label, model_part_name, mdpa_suffix, parts_condition,
       condition_ids, materials_file_name=None, required=None,
       mesh_naming=None)                  # one physics of a coupled problemtype
process(python_module, process_name=None, kratos_module="KratosMultiphysics",
        parameters=None)                  # process_template sugar
material_law(id, name, variables=(), domain_size=None, domain=None,
             application=None, group=None, parameters=None, when=None)
entry_type(id, label, *fields, parts=None, icon=None, help=None)
collection(id, label, *entry_types, min=None, max=None, defaults=None,
           icon=None, help=None)          # a repeatable list of named entries
INTERVAL_TOTAL                            # the [0.0, "End"] interval constant
define_problemtype(id, name, analysis_stage, model_part_name,
                   materials_file_name, domain_sizes,
                   sections=(), conditions=(), material_laws=(),
                   parts_condition=None, mesh_naming=None, output=None,
                   description=None, icon=None, family=None,
                   solver_settings=None,   # required
                   build_process=None, post_process=None, main_script=None,
                   domains=None, extra_files=None, validate=None,
                   collections=None, applications=None,
                   coupling_interfaces=None, primary_document_name=None,
                   driver_script_name=None, driver_template=None,
                   solver_documents=None)
application(name, when=None)              # a required Kratos application
```

`mesh_naming` declara los nombres de bloque de elementos/conditions que el solver espera —cuando la malla difiere, Generate escribe una copia renombrada `<stem>_case.mdpa` (nombre final = `<base><dim>D<nnodes>N`):
```python
mesh_naming={"elements": "$field:elementBase",           # or "Element"
             "conditions": {2: "LineLoadCondition", 3: "SurfaceLoadCondition"}}
```
Cuando ninguna base única puede describir los nombres de una formulación (láminas, cables, muelles), una clase toma una tabla `{"field": "<enum field>", "names": {<value>: <entry>}}`, donde una entrada es una plantilla (`"SpringDamperElement{dim}D"`), un nombre exacto (`"CableElement3D2N"`) o una tabla `{dim: {nodes: name}}` de nombres exactos; un valor sin entrada conserva el significado de la base, y una forma que una tabla omite hace que Generate rechace ese bloque en lugar de inventar un tipo Kratos.

`icon` nombra un icono de barra de herramientas para los formularios del tipo de problema (los incorporados usan `ptStructural` / `ptFluid` / `ptThermal` / `ptPotentialFlow` / `ptShallowWater`). El `list` de una condición también puede ser un nombre personalizado de lista de procesos (p. ej. `boundary_conditions_process_list`).

`unit` declara la unidad en la que se introduce el valor de un campo (`field("DENSITY", "ρ", "number", default=1000, unit="kg/m³")`). Es a lo que convierten los [presets de material](/guide/simulation#material-presets) (en inglés), así que una fila publicada en `g/cm³` rellena una variable declarada en `kg/m³`. Sin ello la unidad se infiere de los corchetes en `label` y luego de un nombre de variable Kratos bien conocido; un valor cuya unidad no puede establecerse en ningún lado se acepta solo como coincidencia exacta, nunca se deja pasar sin convertir. Véase [Unidades y presets de material](/guide/problemtype-authoring#units-and-material-presets) (en inglés) para las cantidades reconocidas.

`visible_when` acepta una regla dict o una lista de ellas (todas deben cumplirse); una regla usa `"equals"` o `"one_of"`. La disposición (`group`, `category`, `family`) y `domains` se comportan como se describe en [la guía JavaScript](/guide/problemtype-authoring#layout-groups-categories-and-families) (en inglés). Las [colecciones](/guide/problemtype-authoring#collections-named-repeatable-entries) (en inglés) se declaran con `collection()` y `entry_type()`; un campo `ref` nombra su colección con `ref_collection="responses"`, y un campo `caseValue` solo puede aparecer dentro de un tipo de entrada (ambos se comprueban cuando el archivo carga). Los hooks ven `ctx["collections"][id]`, las entradas con predeterminados fusionados y sus partes como `modelParts` punteados. En un tipo de problema acoplado los hooks reciben `ctx["domains"][id]` con el `model_part_name`, `mdpa_stem`, `assignments`, `materials` y `parts_model_parts` de ese dominio. `coupling_interfaces`, `primary_document_name`, `driver_script_name`, `driver_template`, `solver_documents` y `applications` significan lo que sus contrapartes JavaScript significan ([tipos de problema acoplados](/guide/problemtype-authoring#coupled-problemtypes-domains), [aplicaciones requeridas](/guide/problemtype-authoring#required-kratos-applications)) (en inglés); `application("MeshMovingApplication", when={"field": "aleMesh", "equals": True})` agrega una condicional. `solver_documents` lista los documentos JSON del solver que el tipo de problema escribe, el primario primero y excluyendo los archivos de materiales y el driver; las claves `additionalSettings` de un caso son esos nombres. Un hook `extra_files` puede devolver el `content` de un archivo como un dict o lista en lugar de una cadena: el host lo escribe como JSON con el formato del documento primario, que es como `example/problemtypes/coupled.py` escribe los documentos de participante de CoSimulation byte-idénticos a los del incorporado.

Los tipos de campo, los marcadores de plantilla `$path` / `$root` / `$field:<id>`, las listas de procesos y la forma del documento generado son idénticos a la [API JavaScript](/guide/problemtype-authoring) (en inglés). `options` acepta cadenas simples (`options=["a", "b"]`) o dicts (`{"value": "a", "label": "A"}`).

`process()` construye un dict `process_template` y deriva `process_name` desde el `python_module` en CamelCase cuando se omite (la convención Kratos — `assign_scalar_variable_process` → `AssignScalarVariableProcess`):

```python
process_template=process(
    "assign_scalar_variable_process",
    parameters={"model_part_name": "$path", "variable_name": "TEMPERATURE",
                "value": "$field:value", "interval": INTERVAL_TOTAL})
```

**La validación es ansiosa**: un tipo de campo equivocado, una lista/target de proceso desconocido, un id duplicado, o un `parts_condition` que no nombra ninguna condición levanta `ValueError` nombrando el id infractor mientras el archivo carga —el tipo de problema roto aparece como una entrada de desplegable deshabilitada que porta ese mensaje en lugar de fallar después al generar—.

**Nota:** los ids de campo y las claves de `values` permanecen exactamente como usted los declara (los incorporados usan camelCase como `timeStep`) —solo los *nombres de argumentos de la API* y las *claves ctx* son snake_case—.

## Hooks

| Hook | Firma | Predeterminado cuando se omite / devuelve `None` |
|---|---|---|
| `solver_settings` | `(values, ctx) → dict` | — requerido |
| `build_process` | `(cond, assignment, ctx) → dict \| None` | resolver el `process_template` de la condición |
| `post_process` | `(project_parameters, ctx) → dict` | documento sin cambios |
| `main_script` | `(ctx) → str` | el `MainKratos.py` estándar |

Todos los argumentos y valores de retorno de los hooks son datos JSON simples (dicts, listas, números, cadenas) —sin objetos Kratos—.

### El dict `ctx`

| Clave | Contenido |
|---|---|
| `mdpa_stem` | nombre de archivo mdpa sin extensión |
| `domain_size` | `2` o `3` |
| `model_part_name`, `materials_file_name` | desde la declaración |
| `values` | todos los valores de campo de sección aplanados |
| `assignments`, `materials` | las asignaciones crudas del usuario |
| `parts_model_parts` | nombres punteados de las asignaciones Parts |
| `skin_model_parts` | nombres punteados de cada asignación no-Parts |
| `sub_model_parts` | todas las rutas de SubModelPart en la malla |
| `collections` | id de colección → entradas `{name, type, parts, values, modelParts}` (solo cuando el tipo de problema declara colecciones) |

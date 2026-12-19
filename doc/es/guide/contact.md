# Contacto estructural

> Esta página es una traducción al español de la [versión en inglés](/guide/contact).

El tipo de problema estructural puede autorar **contacto** y **tying de malla** con la [ContactStructuralMechanicsApplication](https://github.com/KratosMultiphysics/Kratos/tree/master/applications/ContactStructuralMechanicsApplication) de Kratos: formulaciones de mortero (segmento a segmento) con multiplicadores de Lagrange duales, resueltas con un método de Newton semisuave. **Contact** es una tarjeta en la barra lateral Problemtype, bajo las tarjetas Restart y Parallel.

## Pares

Un **pare** de contacto nombra dos SubModelParts:

| Lado | Significado |
|---|---|
| **slave** | La superficie sobre la que se construye la formulación. Sus conditions línea (2D) o de superficie (3D) son la interfaz. |
| **master** | El lado contra el que presiona —otra parte de frontera, o la parte Parts del otro cuerpo, como hacen los propios casos de prueba de Kratos—. |

Los pares se autoran en la tarjeta (escritos o elegidos desde el árbol de SubModelParts). Los procesos de contacto de Kratos indexan los pares de una entrada de proceso `"0".."9"`; Generate fragmenta pares adicionales en entradas adicionales automáticamente, así que no hay tope de conteo. MCP y los flujos headless autoran la misma lista a través del estado del caso (`CaseState.contact.pairs`), y `problemtype_describe` lista las formulaciones disponibles.

## Formulaciones

| Formulación | `contact_settings.mortar_type` de Kratos | Proceso | Campos extra |
|---|---|---|---|
| **Tie (mesh tying)** | `ComponentsMeshTying` para variables ligadas vectoriales (predeterminada `DISPLACEMENT`), `ScalarMeshTying` para las escalares | `mesh_tying_process` | variable ligada (predeterminada `DISPLACEMENT`), condensación estática |
| **ALM sin fricción** | `ALMContactFrictionless` | `alm_contact_process` | — |
| **ALM con fricción** | `ALMContactFrictional` | `alm_contact_process` | coeficiente de fricción de Coulomb |
| **Penalty** | `PenaltyContactFrictionless` / `PenaltyContactFrictional` | `penalty_contact_process` | coeficiente de fricción de Coulomb (0 = sin fricción) |

Los pares que comparten la formulación y cada ajuste a nivel de proceso (factor de búsqueda; para tying también la variable ligada y la elección de condensación estática) se escriben en un grupo de entradas de proceso —más pares que los que la indexación `"0".."9"` de Kratos contiene se fragmentan en entradas adicionales; un par que difiere en un ajuste a nivel de proceso inicia su propio grupo, porque el proceso de Kratos valida un escalar por clave—. Cada entrada porta la ruta de módulo de la aplicación, así que el caso generado requiere `ContactStructuralMechanicsApplication` y la ruta Run y la sonda `checkInstall` de MCP se niegan a lanzar sin él, nombrándolo.

## Qué escribe Generate

Dos bloques en `ProjectParameters.json`, nada más:

- `solver_settings.contact_settings: { "mortar_type": … }` —su presencia hace que el envoltorio del solver estructural elija el solver de contacto (`contact_structural_mechanics_static/implicit/explicit_dynamic_solver`); la etapa de análisis sigue siendo `structural_mechanics_analysis`.
- `processes.contact_process_list: [ … ]` —el/los proceso(s) de contacto, con las partes slave punteadas bajo `contact_model_part` (o `mesh_tying_model_part`) y las partes master bajo `assume_master_slave`.

El contacto es un problema de conjunto activo, así que Generate siempre fija `analysis_type: "non_linear"` y escribe los campos de convergencia estructurales (`residual_criterion`, tolerancias relativa y absoluta, `max_iteration`) cuando el primal autorado era lineal; cada proceso resuelve los nombres de sus partes relativos a `model_part_name`, lista tanto las superficies slave como master bajo `contact_model_part` / `mesh_tying_model_part`, y nombra la slave bajo `assume_master_slave`.

Solo se escriben los ajustes que usted fije. Los procesos de Kratos validan y rellenan sus propios predeterminados (parámetros de búsqueda, orden de integración, ley friccional, factores de escala ALM), así que el documento permanece pequeño y válido entre versiones de Kratos. Un **search factor** (radio en tamaños de elemento, predeterminado de Kratos 3,5) y las opciones de tying se escriben solo cuando usted los cambia.

## Comprobaciones antes de Generate

Las mismas comprobaciones de malla que usan las interfaces de los tipos de problema acoplados se aplican a ambos lados de cada par:

- Un lado que no está en la malla, o no contiene nodos ni celdas, rechaza la generación por nombre.
- Un lado que contiene celdas volumétricas pero ninguna condición de frontera es una advertencia: los procesos de Kratos marcan todo el conjunto de nodos de la parte —nodos interiores incluidos— como la interfaz. Asigne en su lugar conditions línea/superficie sobre la frontera.
- Un lado de solo nodos se acepta (Kratos construye las conditions de contacto desde los nodos; sus propias pruebas lo hacen) y se informa como información, con la recomendación de usar conditions.
- Un par cuyos lados no se solapan en el espacio es una advertencia con la separación medida: el contacto entre cuerpos que nunca se acercan no hace nada. A diferencia de una interfaz FSI, un par puede legítimamente empezar separado y cerrarse durante la corrida.

Los rechazos son las mismas palabras de Generate, la tarjeta Preflight y `case_validate` de MCP (códigos `contact-part-missing`, `contact-side-empty`, `contact-self-pair` con objetivos clicables, más los códigos de advertencia/info).

## Rechazos

- **Otros tipos de problema**: el contacto se autora solo para el incorporado estructural (y su puerto Python distribuido).
- **Análisis de autovalores y armónicos**: no tienen solver de contacto —rechazados por nombre—.
- **La variante MPI**: no tiene estrategia de contacto distribuido —rechazada por nombre— (desactive MPI en la tarjeta Parallel).
- **Autocontacto** (una parte contra sí misma, una lista master vacía en Kratos) aún no se autora; un par con la misma parte en ambos lados se rechaza.
- El **contacto MPC** (`mpc_contact_settings`), los tipos de mortero axisimétricos y el solver de contacto con remallado adaptativo no se exponen.

## Resultados

Las formulaciones de mortero publican resultados nodales de contacto que vale la pena imprimir: `AUGMENTED_NORMAL_CONTACT_PRESSURE` (presión de contacto efectiva), `WEIGHTED_GAP`, `LAGRANGE_MULTIPLIER_CONTACT_PRESSURE` y, para pares friccionales, `WEIGHTED_SLIP`. Mientras el caso declara pares, la tarjeta Output los ofrece como adiciones de un clic a la lista de variables nodales; el solver también fija las banderas `ACTIVE`, `SLAVE` y `MASTER`, que aparecen como salida de banderas nodales que puede agregar por nombre.

El historial de convergencia sigue funcionando: el solver de contacto envuelve los criterios estructurales estándar con criterios de mortero automáticamente, y el adaptador de convergencia del driver generado lee el mismo hook de etapa de siempre.

## Estado

Las formas de los documentos y los nombres de claves se verificaron contra las fuentes fijadas de Kratos y sus propios casos de prueba (`mesh_tying_test`, `penalty_frictionless_contact_test_3D`, las pruebas ALM sin fricción), y luego se ejercieron con corridas reales de Kratos 10.4.4 mediante `scripts/verify-contact/run.mjs` (2/2 comprobaciones, 2026-12-19). Dos bloques con mallas de interfaz no coincidentes (2 vs 4 segmentos) ligados con `mesh_tying_process` reproducen el desplazamiento de un solo bloque bajo tensión de 0,005 m en las 21 posiciones nodales/de interfaz emparejadas con error relativo 0,363 % (0,00001819 m frente a una referencia de 0,005014 m; límite 2 %). Un semidisco Hertz sin fricción sobre una placa casi rígida reproduce la semianchura de contacto lineal de forma cerrada 0,5 con semianchura ajustada 0,50332 (error 0,664 %) y extensión de nodos activos 0,51366 (2,73 %; límite 10 %). Las corridas reales impulsaron las correcciones de generación de arriba: ajustes de solver no lineales, nombres de parte relativos, ambos lados en la lista de búsqueda, la slave en `assume_master_slave` y tying componente a componente para variables vectoriales.

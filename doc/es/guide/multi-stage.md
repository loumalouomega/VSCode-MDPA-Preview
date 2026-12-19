# Análisis multi-etapa

> Esta página es una traducción al español de la [versión en inglés](/guide/multi-stage).

Un caso multi-etapa ejecuta una lista ordenada de etapas sobre **un modelo compartido**: una etapa posterior continúa desde el estado que dejó la anterior. Usa el propio `SequentialOrchestrator` de Kratos, así que no hay archivos de reinicio que encadenar a mano.

Las etapas están disponibles para los tipos de problema **structural**, **fluid** y **convection-diffusion** (y sus puertos Python). Active **multi-stage analysis** en la tarjeta **Stages** de la barra lateral Problemtype; un caso necesita al menos dos etapas.

## Qué puede cambiar una etapa

| Ajuste | En blanco significa |
|---|---|
| **name** | `stage_<n>` |
| **solver**: estructural: estático / dinámico; convección-difusión: transitorio / estacionario; fluido: monolítico / paso fraccionario / Stokes | el del caso |
| **linearity** (fluido: esquema temporal) | el del caso |
| **start / end time** | el del caso |
| **conditions active in this stage** (ids de condición) | toda asignación está activa |

La malla, los materiales y las asignaciones de SubModelPart son compartidos por todas las etapas. La condición Parts está siempre activa. Los flujos headless también pueden dar a una etapa su propia cadencia de salida (`output: { controlType, interval }`).

El tiempo no se reinicia por usted: una etapa que debe continuar el reloj necesita su tiempo inicial fijado al tiempo final de la etapa anterior.

## En el archivo del caso

```json
"stages": [
  { "label": "settle", "endTime": 0.3 },
  { "label": "run", "startTime": 0.3, "endTime": 0.6, "solverType": "fractional_step" }
],
"stageCheckpoints": false
```

`solverType` y `analysisType` toman los valores de la tabla de arriba; para el fluido, `solverType` es la estrategia del solver y `analysisType` el esquema temporal.

## Qué escribe Generate

- `ProjectParameters.json` se vuelve un archivo de proyecto del orquestador: `orchestrator` (la lista de ejecución) y `stages`. La primera etapa importa el mdpa; cada etapa lee el model part compartido.
- `kkss_multistage_stages.py` envuelve la etapa de análisis real una vez por etapa, agregando los registros de convergencia (cada uno con su nombre de `stage`) y la parada elegante.
- `MainKratos.py` ejecuta el orquestador. Antes de la primera etapa construye cada etapa una vez sobre el modelo vacío, porque Kratos no puede agregar variables nodales tras leer la malla.

## Resultados

Cada etapa escribe su propia carpeta `vtk_output_<name>/`, ya que la numeración de pasos reinicia en cada etapa. **Open results**, **Pack results** y la conversión de resultados usan la carpeta de la **última** etapa. La vista Kratos Runs lista una fila por etapa (`Stage <name> — N files`); hacer clic en una fila de etapa abre los últimos resultados de esa etapa. La fila de convergencia de Kratos Runs empieza con el nombre de la etapa. `case_compare` informa la lista ordenada de etapas de cada lado y si coinciden.

**Stop** finaliza la etapa en curso y no inicia las siguientes.

**checkpoint between stages** hace que el orquestador guarde el proyecto tras cada etapa bajo `checkpoints/`.

## Combinaciones rechazadas

Generate no escribe nada y dice por qué para: análisis de autovalores y armónicos, las opciones Restart, pares de contacto, la variante MPI, una sola etapa, un id de condición desconocido, un valor de solver que el tipo de problema no tiene, una lista de condiciones vacía, y un tiempo final que no está después del inicial.

## Qué se ha ejecutado

Los casos fluidos se ejecutaron contra una build local de Kratos: dos etapas monolíticas, monolítico ↔ paso fraccionario, monolítico → Stokes, una etapa con su entrada inactiva, checkpoints y la parada elegante. Las etapas estructural y convección-difusión están verificadas mediante `scripts/verify-thermal/run.mjs`: una secuencia estructural lineal y luego no lineal escribe ambas carpetas con registros de convergencia etiquetados por etapa y desplazamiento en la punta coincidente, un calentamiento transitorio dividido en dos etapas de convección-difusión coincide fotograma a fotograma con una referencia de una sola etapa, y un SubModelPart asignado eliminado de la malla se rechaza por la comprobación ordinaria de asignación del preflight.

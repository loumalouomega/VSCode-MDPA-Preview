# Ejecutar un caso

> Esta página es una traducción al español de la [versión en inglés](/guide/running-a-case).

El botón **Run case** en la barra lateral Problemtype genera los archivos de entrada de Kratos e inicia el solver. Cada corrida se rastrea en una vista **Kratos Runs** en el Explorador.

## Qué muestra la vista

Una fila por corrida, la más nueva primero:

| | |
|---|---|
| **running · 1m 12s · step 34** | en vivo, con el último paso escrito en `vtk_output/` |
| **finished · 2m 14s** | salió limpiamente |
| **failed · 0m 04s · exit 1** | salió con código distinto de cero —expanda la fila para el código, o abra el log |
| **cancelled** | usted la detuvo |
| **detached** | en curso, pero no rastreada — véase abajo |
| **orphaned** | estaba en vivo cuando la ventana se cerró, y no se registró ningún código de salida |

Expanda una fila para la carpeta del caso, el resumen de salida, el log y el código de salida cuando lo haya. Pasar el cursor muestra el comando exacto, el id de proceso y la última línea que imprimió el solver.

## Acciones de fila y de vista

Haga clic derecho en una corrida para lo que esa corrida ofrece; la barra de título propia de la vista retiene lo que actúa sobre cada corrida a la vez.

- **Show Log** abre la salida capturada de la corrida — el canal Output para una corrida rastreada, o el archivo `<stem>.kratosrun.log` al que una corrida desacoplada o adoptada hizo tee—. Cuando ninguno existe lo dice en lugar de abrir una vista vacía.
- **Open Results** previsualiza el `vtk_output/` de la corrida como línea temporal. Para una corrida que no terminó limpiamente abre el último paso *completo* en lugar del más nuevo, ya que el archivo final puede estar truncado.
- **Pack Results Into One File…** empaqueta los archivos de resultados por paso en un único contenedor de serie temporal; véase [Reproducción de series temporales](./timeline#empaquetar-una-serie).
- **Export Convergence History…** y **Plot Convergence History**, **Export Monitors…** y **Plot Monitors** se tratan bajo [Convergencia](#convergence) y [Monitores](#monitors) abajo.
- **Reveal Case Folder** selecciona el documento de entrada del caso (`ProjectParameters.json`, o el documento primario propio del tipo de problema) en el Explorador.
- **Remove From List** descarta una corrida terminada, fallida, cancelada o huérfana de la vista. Elimina el registro, nunca los archivos: resultados, logs y sidecars permanecen en disco. Una corrida en vivo no puede eliminarse —deténgala primero—.
- **Stop All Runs** (barra de título) detiene cada corrida en vivo tras una confirmación modal; los resultados ya escritos se conservan. **Clear Finished Runs** (barra de título) elimina cada registro no en vivo a la vez. **Refresh Runs** (barra de título) relee el almacén de corridas.

## What's New

Tras actualizar la extensión, una pantalla **What's New** resume las entradas del registro de cambios más nuevas que la versión que vio por última vez —el mismo `CHANGELOG.md` en la raíz del repositorio, renderizado sin scripts—. Una instalación fresca no muestra nada (no hay versión más vieja que sea más nueva); una rebaja o un registro faltante solo avanza el marcador. Reábrala en cualquier momento con **Kratos MDPA: Show What's New**, y desactive la aparición automática con el ajuste `kratos.showWhatsNew`.

## Detener

**Stop** pide al solver que termine su paso actual y finalice, para que pueda cerrar el archivo que está escribiendo. Todo lo ya escrito en `vtk_output/` se conserva —nada se elimina—.

La petición es un archivo pequeño junto a la malla (`<stem>.kratosstop`) que el `MainKratos.py` generado comprueba entre pasos de solución. No necesita consola ni señales, así que funciona igual en Windows, Linux y macOS. Si el solver no se ha detenido tras 10 segundos —por ejemplo porque un solo paso tarda más—, la extensión escala: interrumpe el proceso en Linux y macOS, y lo termina en Windows. Una corrida detenida así puede dejar un archivo final a medio escribir, y el diálogo de confirmación lo dice.

Como un solver interrumpido puede dejar un archivo final a medio escribir, **Open results** para una corrida que no terminó limpiamente abre el último paso *completo* en lugar del más nuevo.

::: warning Casos generados por una versión más vieja
El archivo de parada solo funciona con un `MainKratos.py` generado por esta versión o una posterior. Para un caso más viejo, Stop salta directo a la señal: una interrupción en Linux y macOS, y una terminación inmediata en Windows. **Generate** el caso de nuevo para obtener la parada cooperativa.
:::

## Rastreada o interactiva

Por defecto el solver corre como proceso hijo y su salida va a un canal Output. Eso es lo que hace posibles un código de salida real, progreso en vivo y un Stop funcional —y significa que un `kratos.pythonPath` equivocado se informa como una corrida fallida que nombra el problema, en lugar de un «command not found» que pasa de largo—.

Fije `kratos.run.launchMode` a `terminal` si necesita una shell interactiva (un prompt de contraseña, un `conda activate` en su rc). La corrida aún se rastrea: el lanzador escribe una reclamación `.kratoslaunch.json` junto al caso, y el driver generado la adopta al iniciar —escribiendo su propio pid y hora de inicio en `<stem>.kratosrun.json` y el registro terminal a la salida—, así que la vista muestra `running` con progreso y la fila de convergencia, y Stop funciona a través del mismo archivo de parada. Un caso iniciado a mano con `python MainKratos.py` en cualquier terminal se adopta del mismo modo (un id de corrida nuevo `manual-…`) cuando su carpeta retiene exactamente un sidecar. Esto cubre las corridas lanzadas con `launchMode` `terminal` en el terminal integrado propio de VS Code y un `python MainKratos.py` manual escrito allí; la vista reconcilia cada sidecar terminal vivo contra su pid y hora de inicio registrados en cada ciclo del vigilante, así que matar el terminal hace que una corrida mantenida por el driver se lea `orphaned`, nunca `running`. Verificado de extremo a extremo con una resolución estructural real en la extensión empaquetada (`scripts/vscode-host/terminal-run-solver.mjs`): un lanzamiento con `launchMode: terminal` aparece `running` con su fila de convergencia y se detiene solo mediante el centinela, un `python MainKratos.py` manual escrito en el mismo terminal integrado termina `finished` con código de salida 0 desde su propio registro, y matar el terminal de una corrida manual larga se lee `orphaned` mientras el proceso está muerto. En Linux un proceso zombi cuenta como muerto y no como vivo, así que una corrida de terminal matada se reconcilia en lugar de quedar `running`.

## Cerrar la ventana

Las corridas sobreviven a la vista previa que las inició, pero no a la ventana. Por defecto, cerrar o recargar las detiene (`kratos.run.stopOnWindowClose`) —un solver dejado atrás seguiría corriendo sin nada capaz de informar sobre él—.

Desactive eso y las corridas se desacoplan en su lugar, sobreviviendo a la ventana. Cuando la extensión inicia de nuevo relee lo que dejó atrás y lo informa honestamente:

- el proceso se fue y no se registró ningún código de salida → **orphaned**
- el id de proceso aún vive → **detached**, *«may still be running»*
- una corrida terminal mantenida por el driver cuyo pid aún le pertenece → **running** (el pid solo se confía junto con la hora de inicio que el driver registró; un pid reutilizado se lee como **orphaned**, nunca `running`)

Nunca dice **running** para una corrida que no posee, salvo a través de ese registro conservado por el driver. Los ids de proceso se reutilizan, así que un id vivo solo no es prueba de que aún sea *su* solver, y el visor no afirma una vitalidad que no puede verificar.

## Guards de corrida

Una corrida que diverge, se cuelga o sigue iterando tras que la respuesta dejó de cambiar de otro modo se detiene a mano. Tres guards opcionales lo hacen automáticamente: un límite de reloj de pared en segundos, un vigilante de divergencia sobre el flujo de convergencia (el residual más reciente alcanzando un múltiplo declarado del mejor visto hasta ahora, o un paso que publica ningún residual usable), y una parada por plateau cuando cada monitor guardado cambió en como máximo una tolerancia absoluta sobre una ventana de fotogramas evaluados. Cada uno se detiene a través de la escalera existente —primero el centinela cooperativo, para que el último fotograma se finalice— y la corrida se lee `cancelled` con el motivo nombrado, nunca como convergida.

Los guards se arman por corrida o desde los ajustes `kratos.run.guard*` (segundos de reloj de pared, factor de divergencia, ventana de plateau y tolerancia), todos desactivados por defecto; una corrida sin guard se comporta exactamente como antes. `case_run` toma el mismo objeto `guards` y lo persiste, así que una ventana que adopte la corrida después los hace cumplir y `case_status` informa qué guard disparó. Las corridas terminales rastreadas por el driver se detienen solo por centinela, nunca por señal.

## Dos casos en una carpeta

El `ProjectParameters.json`, `MainKratos.py` y `vtk_output/` generados viven junto a la malla con nombres fijos, así que dos mallas en la misma carpeta los comparten genuinamente. Ejecutar un segundo caso en una carpeta donde uno ya está en vivo le advierte y nombra la otra malla; reejecutar el *mismo* caso mientras está en vivo ofrece detener primero la corrida existente, ya que generar acaba de reescribir los archivos que estaba leyendo.

## Espacios de corrida aislados

Fije `kratos.run.isolate` a `true` para dar a cada corrida un directorio propio en su lugar. La malla y el estado del caso se copian en `<carpeta del caso>/<carpeta de corridas>/<stem>-<id de corrida>/` (la carpeta de corridas por defecto es `runs`; cámbiela con `kratos.run.runsFolder`), los archivos del caso se generan ahí, y el solver escribe `vtk_output/` ahí. Nada en la carpeta del caso se toca, así que dos corridas —del mismo caso, o de casos distintos en una carpeta— nunca comparten entradas ni salidas, y pueden correr a la vez.

Cada espacio conserva la evidencia que hace una corrida comparable tras una recarga:

- `kkss-preparation-v1.json` — el tipo de problema, la revisión de la malla fuente, los ajustes y su revisión, el `ProjectParameters.json` efectivo, el script del driver, la identidad de exportación CAD cuando la malla llegó con una entrega, y la identidad de la corrida (el id de corrida; `case_run` registra también el id de estudio y la corrida desde la que se clonó).
- `.kkss-execution.json` — el recibo de ejecución: la solicitud propietaria, las revisiones de artefactos congeladas cuando la corrida terminó, y el estado.
- `<stem>.kratosrun.json` — el sidecar de última corrida, que ahora también nombra el espacio y la malla fuente, para que una ventana recargada resuelva la corrida a través de su propio directorio en lugar de por coincidencia de nombre de archivo.

La fila en la vista **Kratos Runs** se etiqueta **Run workspace** en lugar de **Case folder**, y su tooltip nombra la malla del caso a la que pertenece. `case_status`, `plot_runs` y `plot_run_bind` leen el mismo recibo; `case_compare` compara dos tales corridas (véase la [guía MCP](./mcp)), y **Compare With Another Run…** en el menú contextual de una corrida terminada abre la misma comparación como un informe Markdown.

**Quantity Across Runs…** en una corrida terminada, fallida o cancelada lee un monitor guardado desde cada corrida aislada terminal del mismo caso y abre una tabla Markdown: una fila por corrida, los ajustes registrados del caso que difieren entre corridas como columnas, y el valor del monitor en el último fotograma evaluado de cada una. Una corrida que no está terminada, no tiene recibo o no escribió ningún fotograma muestra — en lugar de un valor, con su motivo listado bajo la tabla; nunca se lee como 0. La unidad del monitor es solo la etiqueta que usted le dio. Después puede graficar la cantidad contra un parámetro numérico del caso en el espacio de trabajo Plots. MCP `case_run_quantity` devuelve la misma tabla.

Una corrida iniciada en la extensión y una iniciada a través de MCP `case_run { isolate: true }` usan el mismo diseño y el mismo contrato de recibo. `case_run` deriva `<carpeta del caso>/runs/<stem>-<requestId>` de la identidad de la solicitud (la herramienta MCP no tiene ajuste de espacio, así que siempre usa la carpeta `runs` predeterminada), y un reintento con el mismo `requestId` encuentra su propio espacio y nunca despacha un segundo solver.

## Entrega CAD

Cuando una malla se exportó desde CAD-Preview, la exportación deja `<mesh>.handoff.json` junto a ella. Preflight la lee y agrega hallazgos a la misma tarjeta: una Parte a la que el caso asigna que no resolvió a ningún grupo (`handoff-part-unresolved`), superficies de frontera en ningún grupo de Partes (`handoff-coverage`), una entidad en dos grupos de Partes (`handoff-overlap`), un factor de escala de exportación no unitario (`handoff-units`), y —tras un remallado— un manifiesto cuyos conteos de nodos/elementos o hash de salida ya no coinciden con la malla (`handoff-stale`). Un archivo que no es una entrega v1 es una única advertencia (`handoff-unreadable`) y nada más. El manifiesto nunca se reescribe, y nada se infiere de un nombre de archivo: la malla se compara por la salida que registra y su SHA-256 registrado.

Cuando el manifiesto lleva pistas de rol y material, el formulario Problemtype muestra una pancarta de sugerencias de entrega junto a la tarjeta de preflight. **Review** lista cada asignación de condición/material sugerida y cada rol no mapeable con su motivo; **Apply** escribe las asignaciones y el material ordinarios del caso (eligiendo el preset de catálogo por nombre base de material y densidad más cercana tras convertir g/cm³ de CAD a kg/m³), y nada se aplica hasta ese clic. La pista de material de una Parte de frontera apunta a la Parte de volumen de cálculo, los nombres saneados de SubModelPart de MDPA (por ejemplo `Far field` → `Far_field`) resuelven a la parte real, y tras un Apply el preflight queda limpio mientras un rol no mapeado como `far-field` sigue listado, nunca descartado.

Generar un caso desde tal malla registra la identidad de la exportación en `kkss-preparation-v1.json` (`handoff: {source, sourceRevision, replay}` —solo nombres y hashes de contenido, nunca una ruta—), para que la cadena documento CAD → malla exportada → malla del caso permanezca comprobable tras que el proyecto se mueva. Cuando aplica una regla de física (roadmap item 33: la regla de pared fluida desde la velocidad de referencia y el material asignado), la generación publica también su tamaño de elemento recomendado de vuelta en el manifiesto (`recommendedElementSize` + `recommendedSizeRule`, fusionado —toda otra clave preservada—). Sin manifiesto, sin publicación: el archivo es el recibo de CAD-Preview y nunca se fabrica ni se sobrescribe.

## Progreso

El progreso es el último paso en `vtk_output/`, no un análisis del log del solver. El `MainKratos.py` generado no imprime nada propio —cada línea viene del logger propio de Kratos en un formato que esta extensión no controla, y se vacía en un temporizador, así que una barra de progreso construida sobre él se atascaría y luego saltaría—. El directorio de salida es la señal honesta, y funciona igual para una corrida rastreada, una terminal, y una adoptada tras una recarga.

## Convergencia

Los tipos de problema incorporados generan un `MainKratos.py` que anexa un registro por paso de solución a `kkss-convergence-v2.jsonl` junto al caso, y un registro de cierre cuando el solver finaliza. La vista **Kratos Runs** lo lee y agrega una fila *Convergence* bajo la corrida —último paso, norma residual, razón de convergencia y un veredicto— y **Export Convergence History…** en el menú contextual de la corrida guarda la tabla completa como CSV.

El veredicto es deliberadamente conservador, porque lo leen personas decidiendo si confiar en un resultado:

- **converged**: la corrida se completó (existe el registro de cierre) y cada paso que evaluó un criterio lo cumplió.
- **not-converged**: al menos un paso no cumplió su criterio.
- **solver-error**: el hook de solución levantó. Eso es un resultado *desconocido*; no muestra que la iteración divergió numéricamente.
- **incomplete**: sin registro de cierre: la corrida aún va, fue cancelada, muerta o perdida. Por bueno que se vea el último residual, no se afirma finalización alguna.
- **unavailable**: nada legible, o la corrida se completó sin evaluar un criterio (una estrategia lineal).

Un residual que el solver no publicó queda en blanco en el CSV y `null` en MCP, nunca 0, y el residual no tiene unidad: la norma depende del criterio (el `residualDefinition` del archivo dice cómo). Un contador de pasos que retrocede inicia un segmento nuevo, informado como un reinicio. Los drivers FSI y CoSimulation registran iteraciones y residuales de acoplamiento; un tipo de problema JS/Python de usuario usa el adaptador genérico `kkss.generic-convergence`; y un caso no soportado (por ejemplo optimización) informa `supported: false` con su razón en lugar de un historial inventado. Capturas reales de Kratos para corridas convergida, no convergida y muerta están fijadas en `convergence.test.ts`.

## Monitores

Un monitor es una cantidad nombrada que quiere seguir a través de los fotogramas guardados de una corrida: la presión en un nodo, o la presión media o el flujo sobre un SubModelPart. Los monitores viven en `<stem>.kratosmonitors.json` junto a la malla, así que cada caso conserva los suyos y cambiar el caso activo nunca redirige uno.

```json
{
  "version": 1,
  "monitors": [
    { "id": "p4", "name": "Pressure at node 4", "source": { "type": "history", "kind": "Nodal", "entityId": 4, "variable": "PRESSURE" } },
    { "id": "out", "name": "Outlet flux", "stride": 2, "unit": "m^3/s", "source": { "type": "region", "kind": "Nodal", "variable": "VELOCITY", "operation": "flux", "submodelpart": "Outlet" } },
    { "id": "probe", "name": "Pressure at the throat", "source": { "type": "point", "variable": "PRESSURE", "coordinates": [0.5, 0.1, 0] } }
  ]
}
```

Un monitor `history` sigue a una entidad; un monitor `point` interpola un campo Nodal en coordenadas fijas, así que aún significa el mismo sitio tras un remallado. Un monitor también puede fijar `liveInterval` (un entero; ausente significa cada paso del solver) para que el `MainKratos.py` generado escriba un flujo vivo de ese monitor independientemente de la cadencia VTK. El gancho vivo admite monitores `history` y las operaciones de región `boundaryMean`, `boundaryIntegral`, `mean`, `min`, `max` y `sum`; `point` y `strainGauge` siguen siendo fuentes de fotogramas guardados y se informan como no soportados con una razón. Un monitor `strainGauge` ajusta la deformación uniforme que mejor explica los desplazamientos alrededor de un punto —la media que ve la galga física, no un valor nodal: toma un campo de desplazamiento Nodal, un punto, una dirección y un tamaño de región (una esfera `radius`, o un `gaugeLength` cuya esfera de promediado tiene ese diámetro), e informa la deformación axial a lo largo de la dirección, las deformaciones principales, su ángulo y un error de ajuste normalizado, una fila por fotograma guardado. Guarde uno desde el visor con el botón **Monitor** junto a un campo en el panel Inspect, el botón **At point** para una coordenada, o el botón **Strain gauge** (se ofrece cuando el resultado abierto tiene una serie temporal, y pregunta qué caso cuando más de uno está junto a él), o agréguelos y elimínelos con la herramienta MCP `case_monitors` o editando el archivo. El menú contextual de una corrida en **Kratos Runs** muestra cuántos están guardados y ofrece **Export Monitors…** (un CSV), **Plot Monitors** (el espacio de trabajo scientific-plots, índice de fotograma en el eje x), y **Plot Monitors Against Each Other…** (un monitor guardado contra otro por paso, o por tiempo físico igual —p. ej. una suma de reacciones contra un desplazamiento de punta para una curva fuerza-desplazamiento; los pasos presentes en solo un monitor son huecos, nunca ceros—).

Qué esperar, porque un monitor es fácil de sobreleer:

- Su tabla de fotogramas guardados se evalúa desde los **fotogramas de resultados guardados**, usando la misma extracción que los gráficos, así que su muestreo es la cadencia de salida del solver. `stride` lo adelgaza después (cada N-ésimo fotograma, el primero y el último siempre conservados); nunca interpola entre fotogramas. Cuando la última corrida no terminó, su fotograma guardado más nuevo se deja fuera porque puede estar truncado.
- Con **`liveInterval`** fijado, `case_monitors` devuelve también un flujo **`live`** del gancho vivo del solver en el driver generado: las filas llegan cada N-ésimo paso del solver, antes de que exista ningún fotograma VTK guardado, y se marcan con su paso y fuente. Los valores que el gancho no soporta (un `point` de coordenada, una galga de deformación, una operación de región no soportada) informan `supported: false` y su razón; nunca inventan un valor vivo. En una corrida térmica larga verificada, los flujos vivos de historial y media de frontera coincidieron con la evaluación de fotogramas guardados en los cuatro pasos compartidos hasta `1.428e-12` y `1.4788e-11` relativo (véase `scripts/verify-monitors-convergence/run.mjs`).
- Lee las **salidas actuales** del caso y no prueba que pertenezcan a una corrida particular: el id de corrida mostrado es solo una etiqueta del registro de última corrida. Para evaluar una corrida aislada, pase su vinculación desde `plot_run_bind` y el archivo de resultados vinculado a `case_monitors evaluate`: el recibo y las revisiones de archivo se verifican entonces antes y después del escaneo, y una corrida cambiada falla en lugar de leerse.
- Un campo, entidad, SubModelPart o fotograma que no puede leerse es un **hueco** (en blanco en el CSV, `null` en MCP), nunca 0, con un diagnóstico que dice cuál. Una unidad se muestra solo cuando el archivo de resultados declara una o usted suministra una etiqueta, y nunca se convierte.

## Convertir resultados a otros formatos

El solver siempre escribe VTK en `vtk_output/`. Para obtener otro formato, escriba las extensiones en **Output ▸ also export as** en la sección Problemtype (por ejemplo `.xdmf, .exo`), o use **Convert Results to Other Formats…** en una corrida en Kratos Runs, que pregunta cuando nada está guardado. Una corrida que termina se convierte automáticamente a los formatos guardados; una corrida detenida o fallida no, y nada cambia el estado de la corrida.

`.xdmf` y `.pvd` empaquetan la serie completa en un archivo (un XDMF necesita la misma malla en cada paso, y recurre a un archivo por paso con una advertencia cuando cambia). Cada otro formato obtiene un archivo por paso. Los archivos van a `converted/` junto al caso (fije otra carpeta en el `output.exportFolder` del archivo del caso); la carpeta no puede estar dentro de la salida del solver. Un formato que no puede escribirse se informa como omitido con su motivo y nunca detiene a los demás. La misma acción está en la Paleta de comandos como **Convert Results to Other Formats…**, la última conversión se registra en el sidecar de la corrida, y el equivalente headless es `case_export_results` (`case_status` informa la última conversión).

## Headless

Los agentes impulsan las mismas corridas a través de tres [herramientas MCP](./mcp), que se encuentran con el editor en el sistema de archivos: leen y escriben el mismo `<stem>.kratosrun.json` junto a la malla, así que una corrida iniciada en cualquier lado es visible desde ambos.

- **`case_run`** genera los archivos del caso e inicia el solver.
- **`case_status`** informa hasta dónde ha llegado, con un resumen de convergencia de una línea cuando el caso tiene un archivo de monitores.
- **`case_convergence`** devuelve el historial de convergencia (véase abajo).
- **`case_monitors`** guarda y evalúa monitores post-corrida (véase [Monitores](#monitors)).
- **`case_stop`** la detiene.

El servidor nunca *posee* una corrida, y eso moldea cómo se comporta `case_run`. Su stdout es el canal del protocolo y sale con su cliente, así que el solver siempre se inicia **desacoplado**, con su salida anexada a `<stem>.kratosrun.log` —sobrevive al servidor por construcción, y **Show output** en la vista Kratos Runs abre ese mismo archivo—.

`waitSeconds` (predeterminado 10) es cuánto bloquea la llamada para que el solver termine. Un caso corto vuelve con su código de salida. Uno real no, y eso no es un error: la llamada devuelve `running` con el pid y la ruta del log, el cálculo sigue, y usted sondea `case_status`. El presupuesto es pequeño deliberadamente —lo único que puede agotar una llamada es el timeout de solicitud *propio del cliente*, un número que el servidor no puede ver, así que entrega temprano en lugar de apostar por él—.

Una asimetría que vale la pena conocer, porque parece un bug y no lo es: la misma corrida en vivo se lee `running` desde `case_run` y `detached` desde `case_status`. `case_run` retiene el asa del proceso y la vio iniciar; `case_status` tiene solo un pid, y los pids se reutilizan, así que no afirmará más de lo que puede verificar.

Una vez que el servidor sale, no queda nada para registrar cómo terminó una corrida desacoplada —así que `case_status` la informa `orphaned` en lugar de inventar un código de salida—. Los resultados en `vtk_output/` por supuesto aún están ahí.


### Evidencia de preparación y convergencia estructural

La generación del caso escribe `kkss-preparation-v1.json` junto a las entradas del solver. Registra parámetros efectivos, ajustes del caso, hashes de malla fuente/solver, hashes de entradas generadas, identidad del script generador y advertencias de generación. Las rutas son nombres de archivo relativos al informe; las unidades no declaradas permanecen explícitamente no declaradas. Las versiones de informe desconocidas no se sobrescriben.

Los scripts estructurales escriben `kkss-convergence-v2.jsonl` desde el hook de solución de AnalysisStage verificado contra Kratos 10.4.3. Cada registro porta paso/tiempo, el resultado real de la solución, iteración no lineal final, criterio del solver, y `RESIDUAL_NORM`/`CONVERGENCE_RATIO` de ProcessInfo cuando se publican. La norma depende del criterio y no tiene unidad inferida. Las excepciones son resultados desconocidos, no prueba de divergencia numérica. La finalización exitosa anexa un registro final; los flujos interrumpidos no tienen afirmación de finalización. Los consumidores v1 más viejos deben actualizarse antes de leer v2.

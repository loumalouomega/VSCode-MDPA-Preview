# Editor de nodos Flowgraph

> Esta página es una traducción al español de la [versión en inglés](/guide/flowgraph).

El tipo de problema **Flowgraph (node editor)** incrusta el editor visual de [Kratos Flowgraph](https://www.npmjs.com/package/@kratos-flowgraph/flowgraph) directamente en la vista previa. En lugar de rellenar formularios en la barra lateral, cablea su caso Kratos en un lienzo de nodos —etapas de análisis, solvers, materiales, procesos, model parts y salidas— y Flowgraph produce el `ProjectParameters.json`.

## Abrirlo

En la sección **Problemtype** de la barra lateral, elija **Flowgraph (node editor)** en el desplegable. La vista previa **se divide en dos**: la vista 3D de la malla se queda en un lado y el editor Flowgraph se abre en un panel redimensionable en el otro.

- **Split direction**: **horizontal** por defecto (Flowgraph debajo de la malla). Alterne a **vertical** (junto a la malla) con el botón del encabezado del panel, o fije el predeterminado con el ajuste `kratos.flowgraph.splitOrientation` (`horizontal` | `vertical`).
- **Resize**: arrastre el divisor entre los dos paneles; la vista 3D se reajusta automáticamente.
- **Close**: seleccione cualquier otro tipo de problema (o borre la selección) para ocultar el panel y volver a la vista completa de la malla.

## Puente bidireccional de ProjectParameters

El editor está conectado a su caso en ambos sentidos:

- **Al abrir**: el `ProjectParameters.json` del caso actual (de una o varias etapas, calculado desde su malla y ajustes) se carga en el grafo, así que Flowgraph refleja su configuración actual. También puede partir del menú integrado **Templates…** para Kratos 10.4, importar otro archivo con **Import Params** o limpiar el lienzo con **Clear**.
- **Al Generate**: el botón **Generate** de Flowgraph escribe el `ProjectParameters.json` resultante junto al `.mdpa`, junto con cualquier archivo JSON de materiales definido en el grafo y `MainKratos.py` (cuando **Include MainKratos.py** está activado en el nodo de exportación). Luego puede usar **Run case** (desde el flujo estándar de tipos de problema) para lanzarlo, o abrir el JSON directamente.
- **Al Validate**: pulsar **Validate** ejecuta las comprobaciones previas de Flowgraph dentro del editor (incluida la compatibilidad MPI frente a solvers lineales solo serie y las aplicaciones de Kratos requeridas) y refleja el resumen en la línea de estado del tipo de problema.
- **Avisos**: cualquier `alert()` emitido por Flowgraph dentro del iframe en espacio aislado (como JSON no válido durante **Import Params**) se reenvía a VS Code como notificación de advertencia y mensaje de estado.

## Cómo se ejecuta

Flowgraph se distribuye como una pequeña aplicación web local. La extensión sirve sus recursos desde un servidor incluido en un puerto local e incrusta el editor en un iframe, así que el editor de nodos completo funciona exactamente igual que en solitario, operativo sin conexión salvo por unas pocas fuentes web. Nada se envía a ningún servicio externo.

Los desarrolladores que hackean el propio Flowgraph pueden apuntar la extensión a un checkout local de `@kratos-flowgraph/flowgraph` (la carpeta que contiene `public/` y `views/`) con el ajuste `kratos.flowgraph.assetPathOverride`, servido en lugar de la copia incluida. Déjelo vacío para usar los recursos incluidos.

## Licencia

Flowgraph se licencia bajo **AGPL-3.0-o-posterior**. Como esta extensión lo incluye y distribuye, la extensión en su conjunto también se licencia bajo **AGPL-3.0-or-later**: véase el [LICENSE](https://github.com/loumalouomega/VSCode-MDPA-Preview/blob/master/LICENSE) del proyecto (en inglés).

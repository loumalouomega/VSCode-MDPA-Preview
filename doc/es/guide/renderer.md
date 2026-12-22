# Backend de renderizado

> Esta página es una traducción al español de la [versión en inglés](/guide/renderer).

La vista previa dibuja mallas con **VTK-wasm** de forma predeterminada: el motor de renderizado C++ de VTK compilado a WebAssembly y distribuido dentro de la extensión. **vtk.js** se mantiene como renderizador heredado de respaldo. Ambos dibujan la misma escena a través de los mismos paneles, y puede cambiar entre los dos con un solo ajuste.

Si VTK-wasm no puede iniciar en un host (por ejemplo, un navegador sin WebAssembly JSPI), la vista previa vuelve automáticamente a vtk.js e informa por qué en la línea de estado.

## Cambiar al renderizador heredado vtk.js

Fije **`kratos.preview.renderer`** a `vtkjs`, en Settings (busque *Kratos renderer*) o en `settings.json`:

```json
{
  "kratos.preview.renderer": "vtkjs"
}
```

El ajuste se aplica a las vistas previas abiertas **después** del cambio. Cierre y reabra una vista previa para cambiar. Fíjelo de vuelta a `vtkwasm` (el predeterminado) para volver a VTK-wasm.

## Cuándo vuelve a vtk.js

Si VTK-wasm no puede iniciar, la vista previa renderiza con vtk.js de todos modos y dice por qué en la línea de estado la primera vez que se dibuja una malla:

| Mensaje | Causa |
|---|---|
| *its runtime is not included in this installation* | Una build de desarrollo hecha sin `npm run vtkwasm:prepare`, o un paquete construido con `KRATOS_VTK_WASM=skip`. |
| *this host lacks WebAssembly JSPI (WebAssembly.Suspending)* | El navegador que aloja la webview no admite WebAssembly JavaScript Promise Integration. Las builds actuales de escritorio de VS Code sí; una sesión code-server en otro navegador puede no. |
| *WebGL2 is unavailable* | La webview no tiene contexto WebGL2, por ejemplo con la aceleración por hardware desactivada. |
| *it failed to start* | El runtime no cargó ni compiló. El mensaje porta el motivo. |
| *it did not start within the time limit* | El inicio tardó más de 60 segundos. |

Un fallback afecta solo a esa vista previa. Nada se escribe de vuelta al ajuste.

## Qué es diferente

Todo lo que ofrece la vista previa funciona con cualquier renderizador: capas, opacidad, alámbrico y aristas, campos y sus superposiciones, glifos, sombreado suave, modos de luz, etiquetas de nodo/celda en vistas divididas, recorte y su mango 3D, renderizado de volumen/cortes/isosuperficies para retículas regulares, selección por clic, medición, selección, capturas y grabaciones. Las diferencias están en cómo se ven algunas cosas:

- **Grid axes.** Los ejes del cubo de VTK etiquetan un conjunto de aristas sobre la silueta exterior, con texto dimensionado en unidades de pantalla.
- **Scalar bar.** La barra escalar de VTK dispone sus etiquetas y título de otro modo que la de vtk.js.
- **Picking near edges.** VTK-wasm primero elige la celda exacta bajo el puntero y recurre a la tolerancia de vtk.js solo cuando eso falla. Un clic en plena superficie resuelve así siempre la celda que se ve, mientras un clic justo fuera de una arista o una línea sigue siendo tolerante.
- **Translucency.** Ambos renderizadores usan translucencia independiente del orden. Bajo VTK-wasm un alámbrico translúcido que yace exactamente sobre una superficie opaca queda oculto por esa superficie, por ejemplo la malla atenuada bajo un contorno a opacidad reducida del modelo. El depth peeling, que lo dibujaría, no está disponible en WebGL2.

## Lo que solo ofrece el renderizador heredado vtk.js

Una capacidad depende de una clase ascendente que no está envuelta en VTK-wasm `9.7.20261206`, ni en el paquete más reciente `9.7.20261220`:

- **Tubos por trazado de rayos** para capas de vigas. `vtkOpenGLStickMapper` no está envuelto, así que VTK-wasm dibuja las vigas como cilindros teselados y muestra el control Detail.

Las esferas de partículas se trazan por rayos con ambos renderizadores. La selección por caja y lazo es exacta en ambos: vtk.js lee un búfer de IDs mediante `vtkHardwareSelector`, mientras que VTK-wasm, que no envuelve esa clase, dibuja el panel activo una vez más con cada celda pintada con el color de su propio id y sin multimuestreo.

Los detalles y las mediciones están en `doc/vtk-js-evaluation.md` (en inglés).

## Seguridad y tamaño

El runtime necesita una relajación de la Content Security Policy (CSP), y solo cuando VTK-wasm está seleccionado: `'wasm-unsafe-eval'`, que permite compilar WebAssembly, y `connect-src` acotado a los propios archivos de la extensión, para que el runtime cargue su `.wasm`. El `eval` de JavaScript sigue bloqueado. El pegamento JavaScript ascendente se reescribe en tiempo de compilación para que no necesite `eval`, y cada build comprueba el pegamento reescrito contra una suma fijada. Con vtk.js seleccionado, la política es exactamente la que era antes.

Distribuir el runtime agrega alrededor de 13 MB a la extensión empaquetada. Se descarga por commit desde la distribución VTK-wasm de Kitware y se verifica archivo por archivo, y sus licencias se reproducen en `media/vtk-wasm/THIRD_PARTY_NOTICES.md`.

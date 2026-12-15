# Backend de renderizado (experimental)

> Esta página es una traducción al español de la [versión en inglés](/guide/renderer).

La vista previa dibuja mallas con **vtk.js**. La versión 4.8.0 agrega un segundo renderizador **experimental**, **VTK-wasm**: el motor de renderizado C++ de VTK compilado a WebAssembly y distribuido dentro de la extensión. Dibuja la misma escena a través de los mismos paneles, y puede cambiar entre ambos con un solo ajuste.

vtk.js es y permanece el renderizador predeterminado. VTK-wasm es una alternativa **experimental, opt-in**: dibuja las mismas funciones, con las diferencias listadas abajo, y vuelve a vtk.js en cualquier host donde no puede iniciar.

## Activarlo

Fije **`kratos.preview.renderer`** a `vtkwasm`, en Settings (busque *Kratos renderer*) o en `settings.json`:

```json
{
  "kratos.preview.renderer": "vtkwasm"
}
```

El ajuste se aplica a las vistas previas abiertas **después** del cambio. Cierre y reabra una vista previa para cambiar. Fíjelo de vuelta a `vtkjs` (el predeterminado) para volver a vtk.js.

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

Todo lo que ofrece la vista previa funciona con cualquier renderizador: capas, opacidad, alámbrico y aristas, campos y sus superposiciones, glifos, recorte, vistas divididas, selección por clic, medición, selección, capturas y grabaciones. Las diferencias están en cómo se ven algunas cosas:

- **Orientation cube.** El cubo es el cubo anotado de VTK, con las etiquetas de sus caras dibujadas como texto 3D en lugar de texturas.
- **Grid axes.** Los ejes del cubo de VTK etiquetan un conjunto de aristas sobre la silueta exterior, con texto dimensionado en unidades de pantalla.
- **Scalar bar.** La barra escalar de VTK dispone sus etiquetas y título de otro modo que la de vtk.js.
- **Picking near edges.** VTK-wasm primero elige la celda exacta bajo el puntero y recurre a la tolerancia de vtk.js solo cuando eso falla. Un clic en plena superficie resuelve así siempre la celda que se ve, mientras un clic justo fuera de una arista o una línea sigue siendo tolerante.
- **Translucency.** Ambos renderizadores usan translucencia independiente del orden. Bajo VTK-wasm un alámbrico translúcido que yace exactamente sobre una superficie opaca queda oculto por esa superficie, por ejemplo la malla atenuada bajo un contorno a opacidad reducida del modelo. El depth peeling, que lo dibujaría, no está disponible en WebGL2.

## Lo que solo ofrece el renderizador vtk.js

Esto necesita capacidades de vtk.js para las que la sesión VTK-wasm no está cableada, y simplemente falta (o vuelve) bajo VTK-wasm:

- **Esferas y tubos por trazado de rayos** para capas de partículas y vigas (VTK-wasm dibuja glifos teselados y muestra el control Detail).
- **Selección GPU por caja y lazo** que elige exactamente lo visible (VTK-wasm muestrea una retícula acotada), y el alternador X-ray del panel Selection.
- **Sombreado suave**, **modos de luz** (luces de escena y puntuales) y el aspecto suave de la opción de relieve escalar en el panel Lighting.
- **IDs de nodo en cada panel** con los nodos ocultos omitidos (VTK-wasm: 1 000 nodos, un solo panel).
- **El mango del plano de recorte** y la **vista de volumen** para retículas regulares.

Los motivos de cada indisponibilidad, y las mediciones detrás de ellos, están en `doc/vtk-js-evaluation.md` (en inglés).

## Seguridad y tamaño

El runtime necesita una relajación de la Content Security Policy (CSP), y solo cuando VTK-wasm está seleccionado: `'wasm-unsafe-eval'`, que permite compilar WebAssembly, y `connect-src` acotado a los propios archivos de la extensión, para que el runtime cargue su `.wasm`. El `eval` de JavaScript sigue bloqueado. El pegamento JavaScript ascendente se reescribe en tiempo de compilación para que no necesite `eval`, y cada build comprueba el pegamento reescrito contra una suma fijada. Con vtk.js seleccionado, la política es exactamente la que era antes.

Distribuir el runtime agrega alrededor de 13 MB a la extensión empaquetada. Se descarga por commit desde la distribución VTK-wasm de Kitware y se verifica archivo por archivo, y sus licencias se reproducen en `media/vtk-wasm/THIRD_PARTY_NOTICES.md`.

# Flujo recuperado

> Esta página es una traducción al español de la [versión en inglés](/guide/recovered-flux).

Kratos informa las reacciones (`REACTION`, `REACTION_FLUX`) como cargas nodales: pueden sumarse, pero no verse como un campo por área. **Advanced ▸ Recovered flux…** recupera una tracción nodal o un flujo de calor en las caras de un SubModelPart y lo muestra en el panel Field.

## Utilizarlo

1. Abra **Advanced ▸ Recovered flux…**.
2. Elija las **Faces** (un SubModelPart de Conditions de superficie) y el campo **Reactions** (`REACTION` se preselecciona cuando está presente).
3. Opcionalmente nombre la **Output**; el predeterminado es `<VARIABLE>_RECOVERED`. Un nombre que ya pertenece a un campo Nodal se rechaza.
4. Pulse **Compute**. El panel Field se abre en el campo nuevo, etiquetado como *recovered*.

El informe lista las caras, nodos y área, la suma de reacciones, la integral del campo recuperado sobre la parte y su diferencia relativa, y cualquier nodo de la parte sin valor de carga (contado como carga cero).

## Cómo se calcula

El campo resuelve la proyección consistente de masa en la frontera `M t = F` sobre las caras de la parte (triángulos de tres y seis nodos consistentemente, cuadriláteros de cuatro nodos agrupados, cuadriláteros de ocho y nueve nodos consistentemente). Dividir una carga nodal por un área agrupada mostraría manchas en una cara cuadrática, donde las cargas de esquina de una tracción uniforme son cero. La integral sobre la parte completa equivale a la suma de reacciones; sobre un subconjunto de las caras equivale a las reacciones de ese subconjunto solo donde el corte no parte la carga de un nodo. Concretamente, en un cuadrado unidad dividido por una diagonal bajo una tracción uniforme de 6, un triángulo integra el campo recuperado a 3 (su cuota de área) mientras sus tres nodos esquina cargan 5 de reacción: la diferencia es exactamente la cuota de los nodos diagonales del otro triángulo. Sobre caras que no comparten nodos, la integral del subconjunto y las reacciones del subconjunto coinciden exactamente.

## Lo que no es

Es un campo derivado. Se conserva solo en el visor, así que nunca se guarda, exporta, edita ni lista en Variables, y se descarta cuando cambia el fotograma a menos que el panel esté abierto (entonces se recalcula). Para conservar los números, use MCP `mesh_recover_flux` con un `outputPath`.

La línea de comandos acepta `recoverFlux` para abrir el panel.

# Idiomas

Esta página es una traducción al español de la [versión en inglés](/guide/languages), el idioma fuente de todas las páginas de esta documentación. Solo algunas páginas tienen traducción todavía; el resto sigue solo en inglés y enlaza a la versión original.

La extensión sigue el idioma de visualización de VS Code. El texto de la interfaz de la vista previa, de los paneles y del manifiesto se busca en un catálogo indexado por el texto en inglés, y cualquier cadena sin traducción permanece en inglés, una cadena a la vez. Español, francés, alemán y portugués de Brasil incluyen traducciones de los menús, paneles, tooltips y títulos de comandos del visor. Los tooltips explicativos largos y los identificadores técnicos (formatos, nombres de variables, fórmulas) permanecen en inglés donde no existe traducción, y cualquier cadena faltante vuelve al inglés. Se agregan más idiomas aportando una tabla en `src/parser/i18n/locales/` (y un `package.nls.<locale>.json` para el manifiesto).

El texto orientado a máquinas nunca se traduce: nombres de herramientas y parámetros MCP, formatos de recetas y sidecars, palabras clave `.mdpa`, y los encabezados y valores de los CSV y XLSX exportados. Los números en los archivos exportados siempre usan un punto decimal.

Para comprobar cómo un diseño tolera textos más largos, fije el idioma de visualización en el pseudo-idioma `qps-ploc`, que entrecomilla y alarga cada cadena.

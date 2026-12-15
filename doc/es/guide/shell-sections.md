# Secciones de lámina y ejes locales

> Esta página es una traducción al español de la [versión en inglés](/guide/shell-sections).

Las láminas son superficies con un grosor que la malla nunca dibuja: una placa `ShellThinElement3D3N` es una lámina de grosor cero en pantalla sea cual sea el `THICKNESS` que declaren sus `Properties`, y la orientación de una viga sobre su propio eje es invisible en un tubo circular.

**Advanced ▸ Shell sections…** extruye cada celda de superficie de tipo Elements cuyos `Properties` declaren un `THICKNESS` positivo en un prisma sólido, desplazado por `SHELL_OFFSET`:

```
Begin Properties 1
    THICKNESS 0.01
    SHELL_OFFSET 0.002
End Properties
```

Con exageración 1, las caras dibujadas distan exactamente `THICKNESS`; el desplazamiento sigue la convención propia de Kratos (la superficie de referencia se ubica `SHELL_OFFSET` desde el plano medio). Los elementos invertidos muestran losas volteadas, exactamente como sus flechas normales. Las láminas cuadráticas prisman sobre sus nodos esquina. La losa es solo visualización: el modelo, sus escritores y sus ids quedan intactos, y una malla sin `THICKNESS` no muestra ningún control nuevo.

**Advanced ▸ Beams…** dibuja perfiles `SECTION_TYPE RECT`/`I` dimensionados por `I22`/`I33` (véase [Beam / Line Elements](/guide/beam-elements#profiles-rectangles-and-i-beams) (en inglés)); cualquier otra cosa es el círculo equivalente, etiquetado como tal.

**Advanced ▸ Local axes…** dibuja el marco en el que se resuelve cada elemento: X rojo, Y verde, Z azul:

- vigas: la regla propia de Kratos: un campo `ElementalData LOCAL_AXIS_2` cuando la malla trae uno, si no el marco predeterminado (z global × eje de la viga, con casos especiales verticales) rodado por `ANG_ROT`;
- láminas: un marco geométrico desde la propia cara (primera arista, normal a la cara).

Las anclas se diezman sobre una retícula uniforme a 3 000, la primera por celda, así que acercar el zoom nunca cambia qué marcos sobreviven. Las flechas siguen la deformación como cualquier otro glifo. Una lámina invertida muestra su flecha normal del otro lado.

Headless, [`mesh_info`](/guide/mcp) (en inglés) informa por `Properties` los datos de sección (`thickness`, `shellOffset`, `crossArea`, `i22`, `i33`, `torsionalInertia`, `angRot`, `shape`), el conteo de celdas lámina y el conteo de celdas viga sin marco resoluble.

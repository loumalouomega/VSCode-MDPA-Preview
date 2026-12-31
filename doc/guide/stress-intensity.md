# Stress Intensity

Is a crack safe under this load? **Advanced ▸ Stress intensity…** reads the stress intensity factor K along the front of a crack made with [Insert crack](./mesh-editing.md#insert-crack), from a solved case, and compares it with the material's toughness.

![Stress intensity: the panel with K along the front from both estimates and the toughness, and the crack front in the part with its highest point marked](https://raw.githubusercontent.com/loumalouomega/VSCode-MDPA-Preview/master/images/stress-intensity.png)

## Using it

1. Insert the crack, run **Linear → Quadratic** for the better result, and solve the case with a linear-elastic material and small displacements.
2. Open the results and **Advanced ▸ Stress intensity…**. Results in a `.vtk` file carry no SubModelParts, so choose the **Mesh** the case was solved on.
3. Give **Young's modulus** and **Poisson's ratio** of the material around the crack. If the crack faces are loaded, give the **Pressure on faces** too: the energy is wrong without it.
4. Give the **Toughness** if you know it, and press **Compute**.

The plot runs along the front. Point at it, or use the arrow keys, to read a node and see it marked in the part. **Export CSV…** saves every node.

K is in the units of the mesh and the results together. Newtons and millimetres give MPa·√mm; divide by 31.62 for MPa·√m.

## Two estimates

- **From the energy**: the energy released if the front moved a little, integrated over the elements around it at four radii. It covers opening, sliding and tearing together. Trust this one first.
- **From the opening**: how far the two faces have moved apart. It splits K into **opening**, **sliding** and **tearing**.

They use different parts of the solution, so agreement between them is a check. The panel says when the energy changes with the radius, or when the two disagree by more than the elements explain.

| Circular crack in a large block | Energy | Opening |
|---|---|---|
| Linear elements, ten over the radius | 4% low | 18% low |
| Linear elements, twenty over the radius | 2% low | not measured |
| Quadratic elements, ten over the radius | 1% low | 4% low |

The table compares cases solved with Kratos 10.4.3 against the exact K = 2σ√(a/π). A crack tilted by 45°, which opens, slides and tears at once, came within 3%, and one opened by pressure on its faces within 4% of the exact energy.

## Limits

- Near the ends of a front that leaves the part neither estimate holds. Those nodes are drawn as open circles and never count as the highest.
- Results with plastic strain or damage, or with large deformation, are refused. K has no meaning there.
- Only tetrahedra around the front, and one material there.
- Crack faces that press into each other are reported. Without contact between them the values mean nothing.
- The verdict compares one load with one toughness. It says nothing about growth under repeated loads.

The command line accepts `crackIntensity` to open the panel, and the MCP tool is `mesh_crack_intensity`.

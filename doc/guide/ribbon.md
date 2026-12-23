# Ribbon

An optional ribbon sits under the menu bar with the viewer's commands, grouped into five tabs. The bar shows the everyday ones. **Click a section's name (the one with a small arrow) to open the rest.**

![The ribbon on the View tab, with the Display section open to show the commands behind its name](https://raw.githubusercontent.com/loumalouomega/VSCode-MDPA-Preview/master/images/ribbon.png)

| Tab | On the bar | Behind the section names |
|---|---|---|
| **View** | Reset, Pan, Ortho; Edges, Wire, Grid; Single, Side, Quad; Mirror; Screenshot, Record | Camera bookmarks and view templates; node, element and condition IDs, level of detail, curved cells, constraint links, explode, time extrude, flat part list; Stacked; revolve, sector and mirror planes; lighting |
| **Results** | Field, Clip; Plots, Table; Streamlines, Integrals | Flow balance, section resultant, recovered flux, load combinations, mode animation, mesh motion quality, shape history, optimization progress |
| **Inspect** | Inspect, Find, Selection; Quality, Mesh size; Properties | Face normals |
| **Mesh** | Generate, Simplify; Skin, Split; Spheres, Beams | Tessellate curved cells, sample to grid, octree volume mesh, sweep, mirror and layers, mesh CAD faces; export partitions; shell sections, local axes, volume view |
| **Tools** | Command line; Compare, Link; Wind tunnel, Report | |

Each button runs the same action as the toolbar or menu entry of the same name, so toggles show a pressed state and nothing else changes.

- **Pins.** The pin beside a command in a list puts it on the bar, or takes it off again. Pins are kept on this machine and apply to every mesh. Commands you had starred before are now pinned.
- **Every command on the bar.** Open **Customize** (the magnifying glass in the panel rail) and choose **Full** instead of **Essential**, or set `kratos.preview.ribbonCommands` to `full`. The Customize choice wins over the setting. The same window hides and reorders sections; search finds every command, on the bar or not.
- **No second toolbar.** While the ribbon is shown the floating toolbar steps aside, since the ribbon holds everything in it. It comes back when you collapse the ribbon.

The ribbon is **off by default**. Enable it with the `kratos.preview.ribbon` setting (applies to previews opened afterwards). The chevron at the right of the tab strip collapses the ribbon to its tabs; the grid button shows icons only. The selected tab and both choices are saved per mesh in the `.kratosview.json` sidecar. Inside KKSS the ribbon is on by default.

// Pure (bundled by both runtimes) description of the optional
// ribbon: tabs, groups and buttons. Every button reuses an existing
// `dispatchToolbarAction` action id, so a ribbon click behaves exactly like the
// toolbar / View / Advanced entry of the same name (and the command line), and
// no new handler is needed. `webview/ribbon.ts` renders this data.
//
// The ribbon is OFF by default in VS Code (`kratos.preview.ribbon`); hosts that
// want it on (KKSS) emit `data-ribbon="1"` on <body>.

import { MIRROR_PLANES } from "./render/mirrorPlanes";

/** Whether the ribbon is shown when neither the setting nor the document says otherwise. */
export const DEFAULT_RIBBON = false;

export const RIBBON_TABS = ["view", "results", "inspect", "mesh", "tools"] as const;
export type RibbonTabId = (typeof RIBBON_TABS)[number];
export const DEFAULT_RIBBON_TAB: RibbonTabId = "view";

export const RIBBON_TAB_LABELS: Record<RibbonTabId, string> = {
  view: "View",
  results: "Results",
  inspect: "Inspect",
  mesh: "Mesh",
  tools: "Tools",
};

export interface RibbonItem {
  /** A `dispatchToolbarAction` action id. */
  action: string;
  label: string;
  title: string;
  /** `ic:<TOOLBAR_ICONS id>` or `gl:<uiGlyphs id>`. */
  icon: string;
  /** Shows a pressed state mirrored from the action's toggle state. */
  toggle?: boolean;
  /** Listed behind the section's arrow instead of on the bar (a pin or the full bar brings it back). */
  more?: boolean;
  /** Heading inside the section's list. */
  section?: string;
}

export interface RibbonGroup {
  label: string;
  items: RibbonItem[];
}

const it = (action: string, label: string, title: string, icon: string, toggle = false): RibbonItem => ({
  action,
  label,
  title,
  icon,
  ...(toggle ? { toggle: true } : {}),
});

/** Commands kept off the bar: the section's name lists them. */
const more = (...items: RibbonItem[]): RibbonItem[] => items.map((i) => ({ ...i, more: true }));

/**
 * Controls that are more than a button. While the ribbon stands in for the
 * toolbar these existing elements sit at the end of a section's list; they are
 * moved there and back, never copied.
 */
export const RIBBON_ADOPTED: readonly { tab: RibbonTabId; group: string; id: string }[] = [
  { tab: "view", group: "Camera", id: "view-templates" },
];

/** Toolbar and menu actions with no ribbon item: the menus' own triggers. */
export const MENU_TRIGGER_ACTIONS: readonly string[] = ["viewMenu", "advanced"];

export const RIBBON_GROUPS: Record<RibbonTabId, RibbonGroup[]> = {
  view: [
    {
      label: "Camera",
      items: [
        it("reset", "Reset", "Reset camera", "ic:reset"),
        it("pan", "Pan", "Toggle pan mode", "ic:pan", true),
        it("parallelProjection", "Ortho", "Toggle perspective / orthographic projection", "ic:ortho", true),
        ...more(it("bookmarks", "Bookmarks", "Camera bookmarks", "ic:bookmark", true)),
      ],
    },
    {
      label: "Display",
      items: [
        it("edges", "Edges", "Toggle mesh edge lines", "ic:wireframe", true),
        it("wireframe", "Wire", "Toggle wireframe display", "ic:wireframe", true),
        it("grid", "Grid", "Toggle background grid", "ic:grid", true),
        ...more(
          it("nodeIds", "Node IDs", "Toggle node ids", "ic:nodeIds", true),
          it("elementIds", "Element IDs", "Label every element at its centroid", "ic:nodeIds", true),
          it("conditionIds", "Condition IDs", "Label every condition at its centroid", "ic:nodeIds", true),
          it("lod", "Level of detail", "Level of detail for big meshes", "ic:wireframe", true),
          it("curved", "Curved quadratic cells", "Draw quadratic cells curved (display only)", "ic:quadratic", true),
          it("editConstraints", "Multi-point constraints…", "Create and inspect multi-point constraints", "ic:ptConstraint"),
          it("constraintLinks", "Constraint links", "Draw a line from every slave node to its masters", "ic:normals", true),
          it("explode", "Explode by part", "Move each top-level SubModelPart away from the centre (display only)", "ic:scale", true),
          it("timeExtrude", "Time extrude", "Stack the frames of a 2D result along time (display only)", "ic:ptTime", true),
          it("flatParts", "Flat SubModelPart list", "List every SubModelPart as one flat row", "ic:tree", true),
        ),
      ],
    },
    {
      label: "Layout",
      items: [
        it("layout:1x1", "Single", "One viewport", "ic:grid", true),
        it("layout:1x2", "Side", "Two viewports side by side", "ic:grid", true),
        it("layout:2x2", "Quad", "Four viewports", "ic:grid", true),
        ...more(it("layout:2x1", "Stacked", "Two viewports stacked", "ic:grid", true)),
      ],
    },
    {
      label: "Symmetry",
      items: [
        it("mirror", "Mirror", "Mirror view (display only)", "ic:wireframe", true),
        ...more(
          it("revolve", "Revolve view", "Revolve view of a 2D axisymmetric mesh (display only)", "ic:rotate", true),
          it("sector", "Sector repeat", "Repeat a cyclic-symmetry sector (display only)", "ic:rotate", true),
          ...MIRROR_PLANES.map((p) => ({ ...it(p.action, p.label, p.label, "ic:wireframe", true), section: "Mirror" })),
        ),
      ],
    },
    {
      label: "Capture",
      items: [
        it("screenshot", "Screenshot", "Save the view as a PNG", "ic:screenshot"),
        it("record", "Record", "Record a video or PNG sequence", "ic:screenshot"),
        ...more(it("lighting", "Lighting", "Lighting and shading options", "ic:lighting", true)),
      ],
    },
  ],
  results: [
    {
      label: "Field",
      items: [
        it("field", "Field", "Visualize field data", "ic:field", true),
        it("cut", "Clip", "Toggle the clipping plane", "ic:cut", true),
      ],
    },
    {
      label: "Data",
      items: [
        it("plots", "Plots", "Plot point histories and SubModelParts", "ic:results", true),
        it("dataTable", "Table", "Data table of nodes and entities", "ic:info", true),
      ],
    },
    {
      label: "Analysis",
      items: [
        it("streamlines", "Streamlines", "Trace streamlines of a vector field", "ic:fieldQuiver", true),
        it("integrals", "Integrals", "Field integrals over the mesh and SubModelParts", "ic:estimateError", true),
        ...more(
          it("flowBalance", "Flow balance", "Boundary flow balance and pressure drop", "ic:fieldContour", true),
          it("sectionResultant", "Section resultant & linearisation", "Force and moment through a cut plane, or stress along a path", "ic:average", true),
          it("recoverFlux", "Recovered flux", "Recover a per-area traction from nodal reactions", "ic:average", true),
          it("loadCombine", "Load combinations & envelopes", "Combine load cases or compute min/max envelopes", "ic:merge", true),
          it("modeAnimation", "Mode animation", "Animate a vector result as a mode shape", "ic:fieldQuiver", true),
          it("aleQuality", "Mesh motion quality", "Quality of the deformed mesh, frame by frame", "ic:quality", true),
          it("shapeHistory", "Shape history", "One outline at several frames of a run", "ic:fieldContour", true),
          it("optimizationProgress", "Optimization progress", "Objective and constraints per iteration", "ic:results", true),
        ),
      ],
    },
  ],
  inspect: [
    {
      label: "Pick",
      items: [
        it("inspect", "Inspect", "Click a node/element/condition to inspect it", "ic:inspect", true),
        it("find", "Find", "Find an entity by id", "ic:find", true),
        it("selection", "Selection", "Selection sets", "ic:catSelection", true),
      ],
    },
    {
      label: "Check",
      items: [
        it("quality", "Quality", "Compute mesh quality", "ic:quality", true),
        it("meshSize", "Mesh size", "Mesh size statistics", "ic:meshSize", true),
        ...more(it("normals", "Face normals", "Show face normals", "ic:normals", true)),
      ],
    },
    {
      label: "Properties",
      items: [it("propertiesEditor", "Properties", "Properties editor", "ic:material", true)],
    },
  ],
  mesh: [
    {
      label: "Repair",
      items: [
        it("repairMesh", "Repair mesh", "Diagnose and repair mesh defects", "ic:normals", true),
      ],
    },
    {
      label: "Derive",
      items: [
        it("generateMesh", "Generate", "Write a procedural mesh from nothing", "ic:remesh"),
        it("simplify", "Simplify", "Export a simplified surface", "ic:simplexify"),
        ...more(
          it("tessellateCurved", "Tessellate curved cells", "Export a tessellated copy of curved cells", "ic:refine"),
          it("sampleGrid", "Sample to grid", "Sample to a regular grid", "ic:grid"),
          it("octreeMesh", "Octree volume mesh", "Mesh the inside of the surface on an octree", "ic:remesh"),
          it("kernelOp", "Sweep, mirror and layers", "Extrude, revolve, mirror or grow layers into a new mesh", "ic:catRemeshing"),
          it("cadSurface", "Mesh CAD faces", "Triangulate the faces of the open CAD model", "ic:cad"),
        ),
      ],
    },
    {
      label: "Export",
      items: [
        it("exportSkin", "Skin", "Export the boundary skin", "ic:export"),
        it("splitMesh", "Split", "Split the mesh", "ic:crop"),
        ...more(it("exportPartitions", "Export partitions", "Export partitions", "ic:partition")),
      ],
    },
    {
      label: "Elements",
      items: [
        it("spheres", "Spheres", "Particle (sphere) rendering", "ic:spheres", true),
        it("beams", "Beams", "Beam (line member) rendering", "ic:beam", true),
        ...more(
          it("beamDesigner", "Section Designer", "Design beam sections and inspect Timoshenko results", "ic:beam"),
          it("industrialPortal", "Industrial portal", "Generate a steel portal frame or industrial hall", "ic:beam"),
          it("shells", "Shell sections", "Extrude shell surfaces by their thickness", "ic:crop", true),
          it("axes", "Local axes", "Draw per-element local axes", "ic:fieldQuiver", true),
          it("volume", "Volume view", "Volume view of a regular lattice", "ic:view", true),
        ),
      ],
    },
  ],
  tools: [
    {
      label: "Command",
      items: [it("commandLine", "Command line", "Focus the command line", "ic:edit")],
    },
    {
      label: "Compare",
      items: [
        it("compareSplit", "Compare", "Compare in split view", "ic:merge", true),
        it("linkPreviews", "Link", "Link previews", "ic:mergeMesh", true),
      ],
    },
    {
      label: "Workflows",
      items: [
        it("windTunnel", "Wind tunnel", "Virtual wind tunnel wizard", "ic:ptFluid", true),
        it("exportReport", "Report", "Export report inspector", "ic:check", true),
      ],
    },
  ],
};

/** Actions that exist in `dispatchToolbarAction` but live in the nav dock, not the toolbar/menus. */
export const DOCK_ONLY_ACTIONS: readonly string[] = ["wireframe", "parallelProjection", "cut"];

export function sanitizeRibbonTab(v: unknown): RibbonTabId {
  return (RIBBON_TABS as readonly string[]).includes(v as string) ? (v as RibbonTabId) : DEFAULT_RIBBON_TAB;
}

/** `kratos.preview.ribbonCommands`: everyday commands on the bar, or all of them. */
export type RibbonCommands = "essential" | "full";

export function parseRibbonCommands(v: unknown): RibbonCommands {
  return v === "full" ? "full" : "essential";
}

export function parseRibbonSetting(v: unknown): boolean {
  return typeof v === "boolean" ? v : DEFAULT_RIBBON;
}

export function allRibbonItems(): RibbonItem[] {
  return RIBBON_TABS.flatMap((t) => RIBBON_GROUPS[t].flatMap((g) => g.items));
}

/** Every tab, section, heading and command name; the ribbon passes them to `t()` as data. */
export function ribbonText(): string[] {
  return [
    ...Object.values(RIBBON_TAB_LABELS),
    ...RIBBON_TABS.flatMap((t) => RIBBON_GROUPS[t]).flatMap((g) => [g.label, ...g.items.flatMap((i) => (i.section ? [i.label, i.section] : [i.label]))]),
  ];
}

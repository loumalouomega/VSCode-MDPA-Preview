// Shared, static webview chrome markup used by both custom-editor providers
// (mdpaEditorProvider + vtkEditorProvider) so the sidebar structure stays in one
// place and cannot drift between them. The sidebar has no interpolated content —
// `#stats` and `#outline` are filled at runtime by the webview — so a plain
// constant string is enough.

import { TOOLBAR_ICONS } from "./toolbarIcons";
import { FORMS_181, form181Html } from "./parser/meshio181Forms";
import { glyph, type UiGlyphId } from "./uiGlyphs";
import { MIRROR_PLANES } from "./parser/render/mirrorPlanes";
import { PLOT_PANE_HTML } from "./parser/plot/html";
import { localizeHtml, pickCatalogue } from "./parser/i18n/messages";
export { PLOT_PANE_HTML };
import {
  EXPORT_FORMAT_LABELS,
  EXPORT_MENU_GROUPS,
} from "./parser/writers/meshWriter";

const ic = (id: keyof typeof TOOLBAR_ICONS): string =>
  `<span class="toolbar-icon">${TOOLBAR_ICONS[id]}</span>`;

// The categories stay visible together; each expands in place so the ~30
// formats don't turn the File menu into one long list.
const exportItems = EXPORT_MENU_GROUPS.map(
  (group, index) =>
    `<button type="button" class="file-menu-item file-menu-category" data-export-group="${index}" ` +
    `aria-controls="file-menu-export-${index}" aria-expanded="false" role="menuitem">` +
    // The CAD group is the only one with a glyph: mesh → fitted solid is the
    // feature's own mark (icons/tikz-ui/cad.tex); every other group stays
    // text-only, as before.
    `${group.label === "CAD" ? ic("cad") : ""}<span>${group.label}</span><span class="file-menu-category-chevron" aria-hidden="true">›</span></button>\n        ` +
    `<div id="file-menu-export-${index}" class="file-menu-export-items hidden" role="group" ` +
    `aria-label="${group.label} export formats">` +
    group.extensions
      .map(
        (ext) =>
          `<button type="button" class="file-menu-item file-menu-sub" data-menu="export" data-format="${ext}" role="menuitem">` +
          `${EXPORT_FORMAT_LABELS[ext]} (${ext})</button>`
      )
      .join("\n        ") +
    `</div>`
).join("\n        ");

/**
 * The "File" menu: a dropdown trigger plus a hidden popup with Open / Save /
 * Save As, collapsible Export categories and the Problem
 * (zip) group (Save problem… / Load problem… archive the mesh and edit recipe as one zip).
 * Items carry `data-menu` (+ `data-format` for exports); click handling and the
 * open/close toggle live in `webview/fileMenu.ts`. Lives inside `MENUBAR_HTML`
 * (below); styled in `webview/style.css` (`#file-menu*`).
 */
export const FILE_MENU_HTML = `<div id="file-menu">
        <button type="button" id="file-menu-btn" title="File menu" aria-haspopup="true" aria-expanded="false">
          ${glyph("home")}<span class="file-menu-label">File</span>${glyph("chevronDown")}
        </button>
        <div id="file-menu-popup" class="hidden" role="menu">
          <button type="button" class="file-menu-item" data-menu="open" role="menuitem">${ic("open")}<span>Open…</span></button>
          <button type="button" class="file-menu-item" data-menu="import" role="menuitem" title="Add another mesh to the currently open mesh">${ic("mergeMesh")}<span>Import Mesh…</span></button>
          <button type="button" class="file-menu-item" data-menu="reload" role="menuitem" title="Re-read the file from disk; applied operations are re-applied to it">${ic("reload")}<span>Reload from disk</span></button>
          <button type="button" class="file-menu-item" data-menu="save" role="menuitem">${ic("save")}<span>Save</span></button>
          <button type="button" class="file-menu-item" data-menu="saveAs" role="menuitem">${ic("saveAs")}<span>Save As…</span></button>
          <div class="file-menu-sep"></div>
          <div class="file-menu-group-label">${ic("export")}<span>Export as</span></div>
          ${exportItems}
          <div class="file-menu-sep"></div>
          <div class="file-menu-group-label">${ic("open")}<span>Problem (zip)</span></div>
          <button type="button" class="file-menu-item file-menu-sub" data-menu="saveProblem" role="menuitem">${ic("save")}<span>Save problem…</span></button>
          <button type="button" class="file-menu-item file-menu-sub" data-menu="loadProblem" role="menuitem">${ic("open")}<span>Load problem…</span></button>
        </div>
      </div>`;

/**
 * The in-flow menu bar: a full-width 34px strip at the very top of the editor
 * (it pushes the layout down rather than floating over the canvas), holding
 * the File pill on the left, the scene-theme picker (which `webview/main.ts`
 * reparents into the nav card's Appearance group at startup) and, pushed to the
 * right, the document chip — which file this is, its format, and whether the
 * source file holds what is on screen. The chip is fed by the `documentInfo`
 * message (`src/documentInfo.ts`), so it ships `hidden` and stays empty until
 * the first one arrives; the dirty dot is a role=img span, not a button.
 * Rendered by both providers as the first child of `#app`; styled by
 * `#menubar*` / `#doc-chip*` in `webview/style.css`.
 */
export const MENUBAR_HTML = `<div id="menubar">
      ${FILE_MENU_HTML}
      <select id="theme-select" title="Scene theme" aria-label="Scene theme">
        <option value="auto">Auto</option>
        <option value="dark">Dark</option>
        <option value="light">Light</option>
        <option value="scientific">Scientific</option>
      </select>
      <div id="doc-chip" hidden>
        <span id="doc-chip-dirty" class="ui-dot" role="img" aria-label="Edits not yet saved into the source file" title="Edits not yet saved into the source file" hidden></span>
        <span id="doc-chip-name"></span>
        <span id="doc-chip-format" class="ui-badge"></span>
        <span id="doc-chip-unsaved"></span>
      </div>
    </div>`;

/**
 * The optional ribbon's empty container, between `#menubar` and `#main`. It
 * ships `hidden` and is filled by `webview/ribbon.ts` from
 * `src/parser/ribbonSpec.ts` only when `<body data-ribbon="1">` (the
 * `kratos.preview.ribbon` setting, or a host default such as KKSS). The strip
 * is an in-flow row, so it pushes `#main` down by layout.
 */
export const RIBBON_HTML = `<div id="ribbon" hidden>
      <div id="ribbon-tabs" role="tablist" aria-label="Ribbon tabs"></div>
      <div id="ribbon-body" role="tabpanel"></div>
      <div id="ribbon-menus"></div>
    </div>`;

/**
 * The full-width status bar: the last child of `#app`, after `#main`, so it
 * takes a row off the bottom of the viewport and everything anchored to that
 * edge (the timeline bar, the nav card, the toast) rises with it by layout, not
 * by arithmetic. Left to right: engine activity (under the sidebar's own
 * width, so the facts start where the canvas does), model counts, timeline
 * frame, and the last pick pushed right. Every fact cell ships `hidden` and is
 * shown by `webview/statusBar.ts` only when it has something to say; facts
 * only, never a verdict. Engine state is INFERRED from calls — see the header
 * of `src/statusStats.ts` for exactly which signals exist.
 */
export const STATUSBAR_HTML = `<div id="statusbar">
      <span id="engine-status" data-tone="idle" title="Which WebAssembly engines this session has used (meshio++, MMG). They load on first use, so opening a plain .mdpa legitimately reads idle.">
        <span id="engine-status-dot" class="ui-dot" aria-hidden="true"></span>
        <span id="engine-status-text" class="ui-num">Engines idle</span>
      </span>
      <span id="sb-count-model" class="ui-num" title="Nodes, elements and conditions in the loaded model" hidden></span>
      <span id="sb-count-frame" class="ui-num" title="Position on the timeline" hidden></span>
      <span id="sb-cursor" class="ui-num" title="The last entity and node picked in Inspect mode" hidden></span>
      <span id="sb-follow" class="ui-num" title="The camera is following a node through the timeline (Esc or any camera move stops it)" hidden></span>
    </div>`;

/**
 * The bottom command line (CAD-Preview's command row): the row just above the
 * status bar, between `#main` and `#statusbar` in `#app`, so it takes its own
 * height off the viewport by layout like the status bar does and nothing
 * anchored to the viewport's bottom edge needs arithmetic. The behaviour lives
 * in `webview/commandLine.ts`; what a command MEANS lives in the pure registry
 * `src/parser/commandSpec.ts`. `#cmd-echo` is the hint/usage line while typing
 * and the result line after a command ran (`data-tone="error"` on a failure).
 */
export const COMMANDLINE_HTML = `<div id="commandline">
      <span id="cmd-prompt" aria-hidden="true">&gt;</span>
      <input id="cmd-input" type="text" spellcheck="false" autocomplete="off" autocapitalize="off" aria-label="Command line" aria-describedby="cmd-echo" placeholder="Command, e.g. translate dx=1   (Tab completes, Enter runs, ? for help)" />
      <span id="cmd-echo" role="status" aria-live="polite"></span>
    </div>`;

/**
 * The **Advanced** toolbar button and its dropdown.
 *
 * A home for operations that are real but not everyday, so the toolbar does not
 * grow a button per niche feature. The button itself is an ordinary
 * `#toolbar` ghost button (plus `.tb-menu` for the chevron/open styling); the popup is a sibling of the
 * toolbar (not a child) because the toolbar is a flat flex row, and it is
 * anchored under it by `#advanced-popup` in style.css.
 *
 * Shared by both providers and the screenshot harness — `webview/main.ts` wires
 * the toggle and dispatches each item's `data-action` through the same handler
 * as a real toolbar button, so an entry here behaves exactly like one.
 */
export const ADVANCED_BUTTON_HTML = `<button data-action="advanced" class="tb-menu" title="More operations" aria-haspopup="true" aria-expanded="false">${glyph("sliders")} Advanced ${glyph("chevronDown")}</button>`;

/**
 * Every Advanced/View menu ACTION that a Command-Palette entry drives.
 *
 * The parity rule was stated in comments and enforced by nobody, so six
 * features — Face normals, Field integrals, Data table, Lighting, Camera
 * bookmarks and Record — shipped reachable only from a dropdown, discoverable
 * as a gap only by hand-diffing this file against the manifest. Declaring the
 * mapping here, next to the markup it describes, lets
 * `src/test/packageContributes.test.ts` assert both halves: every command named
 * is declared, and every non-checkbox menu item appears as a key.
 *
 * Checkbox items (`role="menuitemcheckbox"`: Grid, Edges, the layout rows) are
 * display toggles and deliberately absent — `nodeIds` is the one that has a
 * command, for historical reasons, and having one does no harm.
 */
export const MENU_ACTION_COMMANDS: Readonly<Record<string, string>> = {
  // Reached by the generic `uiAction` message.
  normals: "kratos.mdpa.faceNormals",
  integrals: "kratos.mdpa.fieldIntegrals",
  streamlines: "kratos.mdpa.streamlines",
  flowBalance: "kratos.mdpa.flowBalance",
  crackIntensity: "kratos.mdpa.crackIntensity",
  recoverFlux: "kratos.mdpa.recoverFlux",
  sectionResultant: "kratos.mdpa.sectionResultant",
  loadCombine: "kratos.mdpa.loadCombine",
  modeAnimation: "kratos.mdpa.modeAnimation",
  aleQuality: "kratos.mdpa.aleQuality",
  shapeHistory: "kratos.mdpa.shapeHistory",
  linkPreviews: "kratos.mdpa.linkPreviews",
  compareSplit: "kratos.mdpa.compareInSplit",
  exportReport: "kratos.mdpa.exportReport",
  dataTable: "kratos.mdpa.dataTable",
  plots: "kratos.mesh.plotBuilder",
  lighting: "kratos.mdpa.lighting",
  bookmarks: "kratos.mdpa.cameraBookmarks",
  record: "kratos.mdpa.record",
  propertiesEditor: "kratos.mdpa.propertiesEditor",
  // Older entries, each with its own dedicated message.
  meshSize: "kratos.mdpa.meshSize",
  spheres: "kratos.mdpa.sphereGlyphs",
  beams: "kratos.mdpa.beamGlyphs",
  editConstraints: "kratos.mdpa.editConstraints",
  beamDesigner: "kratos.mdpa.beamDesigner",
  shells: "kratos.mdpa.shellSections",
  axes: "kratos.mdpa.localAxes",
  volume: "kratos.mdpa.volume",
  shapeCut: "kratos.mdpa.shapeCut",
  exportSkin: "kratos.mesh.exportSkin",
  exportPartitions: "kratos.mesh.exportPartitions",
  splitMesh: "kratos.mesh.splitMesh",
  simplify: "kratos.mesh.exportSimplified",
  tessellateCurved: "kratos.mesh.exportTessellated",
  sampleGrid: "kratos.mesh.exportGrid",
  octreeMesh: "kratos.mesh.exportOctree",
  kernelOp: "kratos.mesh.exportKernelOp",
  cadSurface: "kratos.mesh.exportCadSurface",
  generateMesh: "kratos.mesh.generate",
  nodeIds: "kratos.mdpa.toggleNodeIds",
  screenshot: "kratos.mdpa.screenshot",
  commandLine: "kratos.mdpa.commandLine",
};

export const ADVANCED_MENU_HTML = `<div id="advanced-popup" class="hidden" role="menu">
        <details class="tb-fold" data-fold="check">
          <summary>Check</summary>
          <button type="button" class="file-menu-item" data-action="meshSize" role="menuitem" title="Mesh size (nodal / element) + box-whisker">${ic("meshSize")}<span>Mesh Size</span></button>
          <button type="button" class="file-menu-item" data-action="normals" role="menuitem" title="Draw face normals — an inverted element points its arrow against its neighbours">${ic("normals")}<span>Face normals</span></button>
        </details>
        <details class="tb-fold" data-fold="data">
          <summary>Data</summary>
          <button type="button" class="file-menu-item" data-action="dataTable" role="menuitem" title="Browse every node/element value as a table, and export it as CSV or XLSX">${ic("info")}<span>Data table…</span></button>
          <button type="button" class="file-menu-item" data-action="plots" role="menuitem" title="Build scientific plots from mesh fields, histories, line probes and CSV/TSV tables">${ic("info")}<span>Plot builder…</span></button>
          <button type="button" class="file-menu-item" data-action="propertiesEditor" role="menuitem" title="Browse and edit the Begin Properties sets: values, assign to a SubModelPart, clone or delete — beams' CROSS_AREA is one of these">${ic("edit")}<span>Properties editor…</span></button>
        </details>
        <details class="tb-fold" data-fold="analysis">
          <summary>Analysis</summary>
          <button type="button" class="file-menu-item" data-action="streamlines" role="menuitem" title="Trace streamlines of a vector field, or lines along the principal stress, and export them as line cells">${ic("fieldQuiver")}<span>Streamlines…</span></button>
          <button type="button" class="file-menu-item" data-action="shapeCut" role="menuitem" title="Cut the results with a cylinder, sphere or box, and lay a cylinder out flat">${ic("cut")}<span>Round or box cut…</span></button>
          <button type="button" class="file-menu-item" data-action="integrals" role="menuitem" title="Cell-measure-weighted total and mean of every cell field, per mesh and per region">${ic("average")}<span>Field integrals…</span></button>
          <button type="button" class="file-menu-item" data-action="flowBalance" role="menuitem" title="Signed flux and area-weighted pressure through named SubModelPart boundaries: net flux, imbalance and pressure drop">${ic("average")}<span>Flow balance…</span></button>
          <button type="button" class="file-menu-item" data-action="sectionResultant" role="menuitem" title="Integrate traction on a cut plane (force and moment per SubModelPart) or linearise stress along a two-point path">${ic("average")}<span>Section resultant &amp; linearisation…</span></button>
          <button type="button" class="file-menu-item" data-action="crackIntensity" role="menuitem" title="Read the stress intensity along the front of a crack made with Insert crack">${ic("fieldContour")}<span>Stress intensity…</span></button>
          <button type="button" class="file-menu-item" data-action="recoverFlux" role="menuitem" title="Recover a per-area traction from nodal reactions on a SubModelPart's faces and show it in the Field panel as a derived field (never saved)">${ic("average")}<span>Recovered flux…</span></button>
          <button type="button" class="file-menu-item" data-action="loadCombine" role="menuitem" title="Combine linear load cases with scale factors or compute min/max envelopes across results (display only)">${ic("merge")}<span>Load combinations &amp; envelopes…</span></button>
          <button type="button" class="file-menu-item" data-action="modeAnimation" role="menuitem" title="Sweep a vector result as a mode shape over one period, and view real/imaginary pairs as amplitude, phase, real, imaginary or the value at a phase (display only, never saved)">${ic("fieldQuiver")}<span>Mode animation…</span></button>
          <button type="button" class="file-menu-item" data-action="aleQuality" role="menuitem" title="Did the mesh solver keep the fluid mesh valid? Per-frame element measure and shape quality of the deformed mesh against the first frame, with the worst frame and the inverted elements">${ic("quality")}<span>ALE mesh quality…</span></button>
          <button type="button" class="file-menu-item" data-action="shapeHistory" role="menuitem" title="The outline of one SubModelPart, or one isovalue of a nodal field, at several frames of a run, drawn in one view and coloured by time (display only)">${ic("fieldContour")}<span>Shape history…</span></button>
        </details>
        <details class="tb-fold" data-fold="derive">
          <summary>Derive</summary>
          <button type="button" class="file-menu-item" data-action="generateMesh" role="menuitem" title="Write a procedural mesh from nothing: rectangle, box, disk, sphere, cylinder, annulus, L-shape, plate with a hole, honeycomb or reference cells">${ic("grid")}<span>Generate mesh…</span></button>
          <button type="button" class="file-menu-item" data-action="simplify" role="menuitem" title="Write a simplified COPY of a triangle surface (quadric-error edge collapse): survivors keep their ids and boundary/creases are pinned">${ic("remesh")}<span>Simplify surface…</span></button>
          <button type="button" class="file-menu-item" data-action="tessellateCurved" role="menuitem" title="Write a LINEAR copy of the curved (quadratic) cells, tessellated through their own shape functions; every cell carries SOURCE_ENTITY_ID. The open mesh keeps its curved cells">${ic("quadratic")}<span>Tessellate curved cells…</span></button>
          <button type="button" class="file-menu-item" data-action="sampleGrid" role="menuitem" title="Write a voxel occupancy or a signed-distance volume of the surface on a regular lattice (.vti keeps the sdf header)">${ic("grid")}<span>Sample to grid…</span></button>
          <button type="button" class="file-menu-item" data-action="octreeMesh" role="menuitem" title="Write a tetrahedral or hexahedral volume mesh of the inside of the surface, graded on an octree (meshio++ octreeMesh)">${ic("remesh")}<span>Octree volume mesh…</span></button>
          <button type="button" class="file-menu-item" data-action="kernelOp" role="menuitem" title="Write a new mesh by extruding or revolving the open one, mirroring it, growing boundary layers, tetrahedralizing a skin, deriving an error-based size field or checking conformity (meshio++ 17.23.0)">${ic("remesh")}<span>Sweep, mirror and layers…</span></button>
          <button type="button" class="file-menu-item" data-action="cadSurface" role="menuitem" title="Triangulate the faces of the open CAD B-rep (.cad.json, STEP/IGES) into one conforming surface mesh, one SubModelPart per CAD face">${ic("remesh")}<span>Mesh CAD faces…</span></button>
        </details>
        <details class="tb-fold" data-fold="export">
          <summary>Export</summary>
          <button type="button" class="file-menu-item" data-action="exportSkin" role="menuitem" title="Export the boundary skin of the volume cells as an independent mesh file">${ic("crop")}<span>Export skin…</span></button>
          <button type="button" class="file-menu-item" data-action="splitMesh" role="menuitem" title="Write one file per connected body, element type or field value">${ic("crop")}<span>Split mesh…</span></button>
          <button type="button" class="file-menu-item" data-action="exportPartitions" role="menuitem" title="Split the mesh into N per-part files (with optional ghost layers) and a manifest, for a distributed run — each part keeps the source's ids">${ic("partition")}<span>Export partitions…</span></button>
        </details>
        <details class="tb-fold" data-fold="elements">
          <summary>Elements</summary>
          <button type="button" class="file-menu-item" data-action="spheres" role="menuitem" title="Render one-node (particle) elements as spheres sized by RADIUS">${ic("spheres")}<span>Spheres…</span></button>
          <button type="button" class="file-menu-item" data-action="beams" role="menuitem" title="Render line (1D) elements as tubes sized by their CROSS_AREA section">${ic("beam")}<span>Beams…</span></button>
          <button type="button" class="file-menu-item" data-action="beamDesigner" role="menuitem" title="Design beam sections and inspect Timoshenko results">${ic("beam")}<span>Section Designer…</span></button>
          <button type="button" class="file-menu-item" data-action="shells" role="menuitem" title="Extrude shell surfaces with THICKNESS into solid slabs, offset by SHELL_OFFSET">${ic("crop")}<span>Shell sections…</span></button>
          <button type="button" class="file-menu-item" data-action="axes" role="menuitem" title="Draw per-element local axes: beam frames from LOCAL_AXIS_2/ANG_ROT, shell frames from the face geometry">${ic("fieldQuiver")}<span>Local axes…</span></button>
          <button type="button" class="file-menu-item" data-action="volume" role="menuitem" title="Show a regular lattice (.vti, sampled grids) as a volume, slices or iso surfaces">${ic("fieldContour")}<span>Volume view…</span></button>
        </details>
        <details class="tb-fold" data-fold="compare">
          <summary>Compare</summary>
          <button type="button" class="file-menu-item" data-action="compareSplit" role="menuitem" title="Show a second mesh file in one split pane next to this one, coloured by the same field where it has it — a read-only reference, never edited">${ic("grid")}<span>Compare in split…</span></button>
          <button type="button" class="file-menu-item" data-action="linkPreviews" role="menuitem" title="Link this preview with another open mesh or run so their camera, field, colour range, clip plane and physical time follow each other">${ic("merge")}<span>Link previews…</span></button>
        </details>
        <details class="tb-fold" data-fold="workflows">
          <summary>Workflows</summary>
          <button type="button" class="file-menu-item" data-action="exportReport" role="menuitem" title="Inspect the latest export's fidelity and provenance">${ic("info")}<span>Export report…</span></button>
        </details>
        <details class="tb-fold" data-fold="camera">
          <summary>Camera</summary>
          <button type="button" class="file-menu-item" data-action="bookmarks" role="menuitem" title="Save and restore named camera views">${ic("bookmark")}<span>Camera Bookmarks…</span></button>
          <button type="button" class="file-menu-item" data-action="lighting" role="menuitem" title="Specular / ambient / diffuse + backface culling">${ic("lighting")}<span>Lighting…</span></button>
        </details>
      </div>`;

/**
 * The **View** toolbar dropdown (reference View ▾ menu): the display toggles —
 * Wireframe / Node IDs / Grid as checkable items (their checked state is the
 * shared `.active` class, shown as a reserved ✓ column) — plus the one-shot
 * Screenshot… item. Items carry the same `data-action` the old toolbar
 * buttons did, so host commands (`kratos.mdpa.toggleNodeIds`, …) and
 * `dispatchToolbarAction` are unchanged. Wired like the Advanced menu in
 * `webview/main.ts`: checkable items keep the menu open, one-shots close it.
 */
export const VIEW_BUTTON_HTML = `<button data-action="viewMenu" class="tb-menu" title="View options" aria-haspopup="true" aria-expanded="false">${glyph("eye")} View ${glyph("chevronDown")}</button>`;

export const VIEW_MENU_HTML = `<div id="view-popup" class="hidden" role="menu">
        <details class="tb-fold" data-fold="display" open>
          <summary>Display</summary>
          <button type="button" class="file-menu-item active" data-action="edges" role="menuitemcheckbox" title="Toggle mesh edge lines — off so a transparent mesh reads as surfaces">${ic("wireframe")}<span>Edges</span></button>
          <button type="button" class="file-menu-item" data-action="grid" role="menuitemcheckbox" title="Toggle background grid">${ic("grid")}<span>Grid</span></button>
          <button type="button" class="file-menu-item" data-action="nodeIds" role="menuitemcheckbox" title="Toggle node ids">${ic("nodeIds")}<span>Node IDs</span></button>
          <button type="button" class="file-menu-item" data-action="elementIds" role="menuitemcheckbox" title="Label every element at its centroid; the nearest ones are kept as you zoom">${ic("nodeIds")}<span>Element IDs</span></button>
          <button type="button" class="file-menu-item" data-action="conditionIds" role="menuitemcheckbox" title="Label every condition at its centroid; the nearest ones are kept as you zoom">${ic("nodeIds")}<span>Condition IDs</span></button>
          <button type="button" class="file-menu-item" data-action="lod" role="menuitemcheckbox" title="Draw a decimated surface in place of the full layers — for navigating a big mesh. The mesh itself is untouched; picking is off while it shows">${ic("wireframe")}<span>Level of detail</span></button>
          <button type="button" class="file-menu-item" data-action="curved" role="menuitemcheckbox" title="Draw quadratic cells with their mid-side nodes (curved edges and faces). Display only: the stored cells and every export are unchanged">${ic("wireframe")}<span>Curved quadratic cells</span></button>
          <button type="button" class="file-menu-item" data-action="editConstraints" role="menuitem" title="Create and inspect multi-point constraints">${ic("condition")}<span>Multi-point constraints…</span></button>
          <button type="button" class="file-menu-item" data-action="constraintLinks" role="menuitemcheckbox" title="Draw a line from every slave node to its masters for the multi-point constraints (hanging nodes, tied dofs)">${ic("normals")}<span>Constraint links</span></button>
          <button type="button" class="file-menu-item" data-action="explode" role="menuitemcheckbox" title="Move each top-level SubModelPart away from the model centre. Display only: nothing is edited or written; use the command line to change the factor or restrict it to one axis">${ic("wireframe")}<span>Explode by SubModelPart</span></button>
          <button type="button" class="file-menu-item" data-action="timeExtrude" role="menuitemcheckbox" title="Stack the frames of a 2D result into a 3D block along time (space-time view). Display only: nothing is edited or written; use the command line to change the scale">${ic("wireframe")}<span>Time extrude</span></button>
          <button type="button" class="file-menu-item" data-action="flatParts" role="menuitemcheckbox" title="List every SubModelPart as one flat row labelled with its full path, instead of the nested tree. View-only: layers, visibility and the mesh are untouched">${ic("tree")}<span>Flat SubModelPart list</span></button>
        </details>
        <details class="tb-fold" data-fold="layout">
          <summary>Layout</summary>
          <button type="button" class="file-menu-item active" data-action="layout:1x1" role="menuitemcheckbox" title="One viewport">${ic("grid")}<span>Layout: Single</span></button>
          <button type="button" class="file-menu-item" data-action="layout:1x2" role="menuitemcheckbox" title="Two viewports side by side, each with its own camera">${ic("grid")}<span>Layout: Side by side</span></button>
          <button type="button" class="file-menu-item" data-action="layout:2x1" role="menuitemcheckbox" title="Two viewports stacked, each with its own camera">${ic("grid")}<span>Layout: Stacked</span></button>
          <button type="button" class="file-menu-item" data-action="layout:2x2" role="menuitemcheckbox" title="Four viewports, each with its own camera">${ic("grid")}<span>Layout: Quad</span></button>
        </details>
        <details class="tb-fold" data-fold="symmetry">
          <summary>Symmetry</summary>
          <details class="tb-fold" data-fold="mirror">
            <summary>Mirror</summary>
            <button type="button" class="file-menu-item" data-action="mirror" role="menuitemcheckbox" title="Show the mesh mirrored about its x-minimum plane (symmetry result expansion). Display only: nothing is edited or written; use the command line for other axes">${ic("wireframe")}<span>Mirror view</span></button>
            ${MIRROR_PLANES.map((p) => `<button type="button" class="file-menu-item" data-action="${p.action}" role="menuitemcheckbox" title="Show the mesh mirrored about the ${p.label.slice(14)} plane of its bounding box. Display only: nothing is edited or written">${ic("wireframe")}<span>${p.label}</span></button>`).join("\n        ")}
          </details>
          <button type="button" class="file-menu-item" data-action="revolve" role="menuitemcheckbox" title="Show a 2D axisymmetric result as a solid of revolution about the y axis (36 layers). Display only: nothing is edited or written; use the command line for other axes and sweeps">${ic("wireframe")}<span>Revolve view</span></button>
          <button type="button" class="file-menu-item" data-action="sector" role="menuitemcheckbox" title="Repeat a cyclic-symmetry sector six times about the z axis. Display only: nothing is edited or written; use the command line for other axes and counts">${ic("wireframe")}<span>Sector repeat</span></button>
        </details>
        <details class="tb-fold" id="view-templates" data-fold="templates">
          <summary>View templates</summary>
          <div id="view-template-list"></div>
        </details>
        <details class="tb-fold" data-fold="capture">
          <summary>Capture</summary>
          <button type="button" class="file-menu-item" data-action="screenshot" role="menuitem" title="Save the current view as a PNG">${ic("screenshot")}<span>Screenshot…</span></button>
          <button type="button" class="file-menu-item" data-action="record" role="menuitem" title="Record the view as a video or a PNG sequence — a time-series playthrough, or a camera turntable">${ic("screenshot")}<span>Record…</span></button>
        </details>
        <button type="button" class="file-menu-item" data-action="commandLine" role="menuitem" title="Focus the command line — type any operation or action (press / from the viewport)">${ic("edit")}<span>Command line</span></button>
      </div>`;

/**
 * The main viewport toolbar. Identical between both providers (only
 * `webview/main.ts`'s `dispatchToolbarAction` differs in which buttons do
 * anything for a given model), so it lives here once rather than as two
 * copies that could silently drift. The leading glyphs are `uiGlyphs` (15 px,
 * CSS-sized); the two menu triggers end in a chevron glyph, and a `.tb-div`
 * hairline separates them from the plain actions. Every `button[data-action]`
 * must stay a direct child of `#toolbar`.
 */
export const TOOLBAR_HTML = `<button data-action="reset" title="Reset camera">${glyph("rotateCcw")} Reset</button>
        <button data-action="pan" title="Toggle pan mode">${glyph("move")} Pan</button>
        <button data-action="quality" title="Compute mesh quality">${glyph("activity")} Quality</button>
        <button data-action="repairMesh" title="Diagnose and repair mesh defects">${glyph("wrench")} Repair</button>
        <button data-action="field" title="Visualize field data">${glyph("palette")} Field</button>
        <button data-action="find" title="Find entity by ID">${glyph("search")} Find</button>
        <button data-action="inspect" title="Click a node/element/condition to inspect its data">${glyph("crosshair")} Inspect</button>
        <button data-action="plots" title="Plot point histories and analyze SubModelParts beside the mesh">${glyph("chartLine")} Plots</button>
        <button data-action="selection" title="Selection sets: Ctrl+click picks, box select, isolate/hide, create a SubModelPart or export from the selection">${glyph("pointer")} Selection</button>
        <span class="tb-div" aria-hidden="true"></span>
        ${VIEW_BUTTON_HTML}
        ${ADVANCED_BUTTON_HTML}`;

/**
 * The full-screen loading overlay: the brand mark, a determinate progress bar
 * driven by the host's `progress` messages, and a label. Shown/hidden by
 * `showLoading`/`hideLoading` in `webview/main.ts`; styled by `#loading*` in
 * `webview/style.css`.
 *
 * The mark is the raw icon rather than `ic()`, because `.toolbar-icon` forces
 * `1em` and this one is displayed large. Its slow rotation is the second
 * animation the design system permits — see principle 3 in
 * `doc/ui-design-system.md`, which had to be amended for it.
 */
export const LOADING_HTML = `<div id="loading">
    <div id="loading-inner">
      <div id="loading-logo">${TOOLBAR_ICONS.loading}</div>
      <div id="loading-bar-wrap"><div id="loading-bar"></div></div>
      <div id="loading-label">Reading file…</div>
      <button type="button" id="loading-cancel" class="panel-btn">Cancel</button>
    </div>
  </div>`;

/**
 * The Clip controls — the nav dock's **Clip** cluster (`webview/main.ts` adopts
 * the provider-rendered `#cut-panel`'s children node by node into the dock and
 * its ⋯ popover, via `NavControls.addDockItem`; the emptied `#cut-panel` stays
 * behind as a hidden holder). Axis presets (X/Y/Z/Free, an inset segmented track
 * built on the hidden-radio recipe) plus a **Free** mode exposing raw
 * normal-vector inputs for an oblique cut, the position slider, Flip, the Off/On
 * toggle and the live position readout (`.ui-num`). Dock: toggle, axes, slider,
 * readout. Popover: Flip and `#cut-free-inputs` (hidden unless Free is selected,
 * toggled by `webview/main.ts`'s cut-axis change handler). Shared like
 * `TOOLBAR_HTML` so the two providers and the screenshot harness can't drift.
 * Every id here is wired by id from `main.ts` — moving a node keeps its wiring.
 */
export const CUT_PANEL_HTML = `<button type="button" id="cut-toggle" class="nav-pill" title="Toggle clipping">Off</button>
        <div id="cut-axes" class="ui-segments nav-clip-axes" role="group" aria-label="Clip axis">
          <label class="ui-seg nav-step-btn" title="Clip along X"><input type="radio" name="cut-axis" value="0"><span>X</span></label>
          <label class="ui-seg nav-step-btn" title="Clip along Y"><input type="radio" name="cut-axis" value="1"><span>Y</span></label>
          <label class="ui-seg nav-step-btn" title="Clip along Z"><input type="radio" name="cut-axis" value="2" checked><span>Z</span></label>
          <label class="ui-seg nav-step-btn" title="Clip along an arbitrary normal"><input type="radio" name="cut-axis" value="free"><span>Free</span></label>
        </div>
        <input type="range" id="cut-slider" min="0" max="100" value="50" step="0.5" title="Clip plane position" aria-label="Clip plane position">
        <span id="cut-position" class="ui-num"></span>
        <button type="button" id="cut-flip" class="nav-pill" title="Flip the clipped side">Flip</button>
        <button type="button" id="cut-export" class="nav-pill" disabled title="Export the cross-section at the clip plane as a mesh file (needs Clip On)">Export slice…</button>
        <span id="cut-free-inputs" class="hidden">
          <input type="number" id="cut-normal-x" value="0" step="0.1" title="Normal X" aria-label="Clip normal X" class="cut-normal-input">
          <input type="number" id="cut-normal-y" value="0" step="0.1" title="Normal Y" aria-label="Clip normal Y" class="cut-normal-input">
          <input type="number" id="cut-normal-z" value="1" step="0.1" title="Normal Z" aria-label="Clip normal Z" class="cut-normal-input">
        </span>`;

/**
 * A sidebar section header in CAD-Preview's shape: a chevron BUTTON (the only
 * collapse control — the header itself is not clickable, because headers carry
 * their own action buttons), a 22px icon tile, the title, then optional
 * `.panel-icon-btn` actions. `.sb-section-header` stays as the JS/CSS hook;
 * `webview/sidebar.ts` wires the chevron and keeps `aria-expanded` + `title` in
 * step with the section's `.collapsed` class.
 */
const sectionHeader = (
  icon: UiGlyphId,
  title: string,
  o: { actions?: string; expanded?: boolean } = {}
): string => {
  const expanded = o.expanded ?? true;
  return `<div class="sb-section-header panel-header">
          <button type="button" class="panel-chevron" aria-expanded="${expanded}" title="${expanded ? "Collapse section" : "Expand section"}">${glyph("chevronDown")}</button>
          <span class="panel-icon" aria-hidden="true">${glyph(icon)}</span>
          <span class="panel-title">${title}</span>${o.actions ?? ""}
        </div>`;
};

/**
 * The left sidebar. Top level holds the sections that EDIT the model — Layers,
 * Edit, Variables, Mesh Modification, plus the view-only
 * View Layers section (former roadmap item 4: named view annotations, never solver
 * data); the read-only / diagnostic ones (Information) are folded into one
 * collapsed `#advanced-group` card, the split rule CAD-Preview's sidebar uses.
 * `#stats`, `#outline` and `#view-layers` keep their ids so `renderStats()`,
 * `renderOutline()` and the view-layers renderer fill them unchanged.
 * Collapse wiring lives in `webview/sidebar.ts` (`initSidebarSections`), the
 * group's "n of m" availability badge in the same module; styling in
 * `webview/style.css` (`.sb-section*`, `.panel-*`).
 */
export const SIDEBAR_HTML = `<aside id="sidebar">
      <section class="sb-section" data-section="layers">
        ${sectionHeader("layers", "Layers")}
        <div class="sb-section-body"><div id="outline"></div></div>
      </section>
      <section class="sb-section" data-section="view-layers">
        ${sectionHeader("eye", "View Layers")}
        <div class="sb-section-body">
          <p class="sb-placeholder" id="view-layers-hint">View-only groups — walls, a probe region, compared results. Never solver data: hiding or deleting one never edits the mesh. Promote one to create a real SubModelPart.</p>
          <div id="view-layers"></div>
        </div>
      </section>
      <section class="sb-section" data-section="edit">
        ${sectionHeader("sliders", "Edit", {
          actions: `<div class="panel-actions">
            <button type="button" id="edit-undo" class="panel-icon-btn" title="Undo" disabled>${glyph("undo")}</button>
            <button type="button" id="edit-redo" class="panel-icon-btn" title="Redo" disabled>${glyph("redo")}</button>
            <button type="button" id="edit-clear" class="panel-icon-btn" title="Clear all operations" disabled>${glyph("trash")}</button>
          </div>`,
        })}
        <div class="sb-section-body">
          <button type="button" id="edit-reapply" class="sb-action hidden" title="Re-run the operations that were skipped when the file was re-read">${ic("reload")}<span>Re-apply skipped operations</span></button>
          <button type="button" id="edit-remove-orphans" class="sb-action" title="Remove nodes referenced by no cell">${ic("orphan")}<span>Remove orphan nodes</span></button>
          <div class="edit-form collapsed">
            <button type="button" class="edit-form-title"><span class="sb-chevron"></span>${ic("merge")}<span>Merge coincident nodes</span></button>
            <div class="edit-form-row">
              <label class="edit-field"><span>tol</span><input type="text" id="merge-tol" class="edit-num edit-num-wide" value="1e-6"></label>
              <button type="button" class="edit-apply" data-op="mergeNodes" title="Apply merge">${ic("check")}</button>
            </div>
          </div>
          <div class="edit-form collapsed" id="sew-form">
            <button type="button" class="edit-form-title"><span class="sb-chevron"></span>${ic("merge")}<span>Sew open borders</span></button>
            <div class="edit-form-row">
              <label class="edit-field" title="The largest gap to close. Empty: a tenth of the mean border edge."><span>gap</span><input type="text" id="sew-tol" class="edit-num edit-num-wide" placeholder="auto"></label>
              <label class="edit-field edit-field-grow" title="Which border of each pair keeps its shape"><span>keep</span><select id="sew-fixed" class="edit-sel edit-sel-grow"><option value="first">first border</option><option value="second">second border</option><option value="middle">meet halfway</option></select></label>
            </div>
            <div class="edit-form-row edit-form-column" id="sew-pairs"></div>
            <div class="edit-form-row"><span id="sew-note" class="edit-hint"></span></div>
            <div class="edit-form-row">
              <button type="button" id="sew-find" class="sb-action" title="List the borders that would be joined and draw them">${ic("find")}<span>Find borders</span></button>
              <button type="button" class="edit-apply" data-op="sewBorders" title="Join the borders, putting the nodes of each into the elements across it">${ic("check")}</button>
            </div>
          </div>
          <div class="edit-form collapsed">
            <button type="button" class="edit-form-title"><span class="sb-chevron"></span>${ic("merge")}<span>Collapse slivers</span></button>
            <div class="edit-form-row">
              <label class="edit-field"><span>fraction</span><input type="text" id="sliver-fraction" class="edit-num edit-num-wide" value="0.05"></label>
              <button type="button" class="edit-apply" data-op="collapseSlivers" title="Apply collapse">${ic("check")}</button>
            </div>
          </div>
          <div class="edit-form collapsed">
            <button type="button" class="edit-form-title"><span class="sb-chevron"></span>${ic("scale")}<span>Scale</span></button>
            <div class="edit-form-row">
              <label class="edit-field"><span>x</span><input type="number" id="scale-x" class="edit-num" value="1" step="0.1"></label>
              <label class="edit-field"><span>y</span><input type="number" id="scale-y" class="edit-num" value="1" step="0.1"></label>
              <label class="edit-field"><span>z</span><input type="number" id="scale-z" class="edit-num" value="1" step="0.1"></label>
              <button type="button" class="edit-apply" data-op="scale" title="Apply scale">${ic("check")}</button>
            </div>
            <div class="edit-form-row">
              <label class="edit-field" title="Limit to the nodes of a SubModelPart"><span>part</span><select id="scale-part" class="edit-sel edit-sel-grow"><option value="">— whole mesh —</option></select></label>
            </div>
          </div>
          <div class="edit-form collapsed">
            <button type="button" class="edit-form-title"><span class="sb-chevron"></span>${ic("translate")}<span>Translate</span></button>
            <div class="edit-form-row">
              <label class="edit-field"><span>x</span><input type="number" id="trans-x" class="edit-num" value="0" step="0.1"></label>
              <label class="edit-field"><span>y</span><input type="number" id="trans-y" class="edit-num" value="0" step="0.1"></label>
              <label class="edit-field"><span>z</span><input type="number" id="trans-z" class="edit-num" value="0" step="0.1"></label>
              <button type="button" class="edit-apply" data-op="translate" title="Apply translation">${ic("check")}</button>
            </div>
            <div class="edit-form-row">
              <label class="edit-field" title="Limit to the nodes of a SubModelPart"><span>part</span><select id="trans-part" class="edit-sel edit-sel-grow"><option value="">— whole mesh —</option></select></label>
            </div>
          </div>
          <div class="edit-form collapsed">
            <button type="button" class="edit-form-title"><span class="sb-chevron"></span>${ic("rotate")}<span>Rotate</span></button>
            <div class="edit-form-row">
              <label class="edit-field"><span>axis</span><select id="rot-axis" class="edit-sel"><option value="x">X</option><option value="y">Y</option><option value="z" selected>Z</option></select></label>
              <label class="edit-field"><span>deg</span><input type="number" id="rot-angle" class="edit-num" value="90" step="15"></label>
              <label class="edit-field" title="Limit to the nodes of a SubModelPart"><span>part</span><select id="rot-part" class="edit-sel edit-sel-grow"><option value="">— whole mesh —</option></select></label>
            </div>
            <div class="edit-form-row">
              <span class="edit-row-label">center</span>
              <label class="edit-field"><span>x</span><input type="number" id="rot-cx" class="edit-num" value="0" step="0.1"></label>
              <label class="edit-field"><span>y</span><input type="number" id="rot-cy" class="edit-num" value="0" step="0.1"></label>
              <label class="edit-field"><span>z</span><input type="number" id="rot-cz" class="edit-num" value="0" step="0.1"></label>
              <button type="button" class="edit-apply" data-op="rotate" title="Apply rotation">${ic("check")}</button>
            </div>
          </div>
          <div class="edit-form collapsed">
            <button type="button" class="edit-form-title"><span class="sb-chevron"></span>${ic("translate")}<span>Apply displacement</span></button>
            <div class="edit-form-row">
              <label class="edit-field" title="Nodal vector field to displace along"><span>field</span><select id="disp-field" class="edit-sel edit-sel-grow"><option value="">— no nodal vector field —</option></select></label>
              <label class="edit-field" title="Multiplier on the field"><span>scale</span><input type="number" id="disp-scale" class="edit-num" value="1" step="0.1"></label>
              <button type="button" class="edit-apply" data-op="applyDisplacement" title="Apply the displacement field">${ic("check")}</button>
            </div>
          </div>
          <div id="edit-history"></div>
          <div class="edit-form edit-queue-block">
            <label class="edit-check"><input type="checkbox" id="edit-queue-mode"><span>Queue operations for one apply</span></label>
            <div class="edit-queue-list" id="edit-queue-list"></div>
            <!-- Mirrors the queue's emptiness so setMeshModProgress's existing
                 data-gate mechanism keeps this button disabled at rest without
                 needing any change to that shared function. -->
            <input type="hidden" id="edit-queue-gate" disabled>
            <div class="edit-form-row">
              <button type="button" class="edit-apply edit-apply-mmg" data-op="batch" data-gate="edit-queue-gate"
                id="edit-apply-batch" disabled
                title="Apply every queued step as one sequence" data-run-title="Applying queued steps…">
                <span class="apply-play">${ic("play")}</span><span class="apply-stop">${ic("stop")}</span><span>Apply queued steps</span>
              </button>
              <button type="button" id="edit-queue-clear" class="panel-icon-btn" title="Discard the queue">${ic("close")}</button>
            </div>
            <div class="edit-form-row">
              <button type="button" id="edit-queue-save" class="sb-action" title="Save the queued steps to a JSON recipe">${ic("save")}<span>Save queue…</span></button>
              <button type="button" id="edit-queue-load" class="sb-action" title="Append a recipe's operations to the queue">${ic("open")}<span>Load into queue…</span></button>
            </div>
            <div class="edit-progress hidden" id="batch-progress">
              <div class="edit-progress-track"><div class="edit-progress-bar"></div></div>
              <div class="edit-progress-msg"></div>
            </div>
          </div>
          <div class="edit-recipe">
            <button type="button" id="edit-save-ops" class="sb-action" title="Save the applied operations to a JSON recipe">${ic("save")}<span>Save operations…</span></button>
            <button type="button" id="edit-load-ops" class="sb-action" title="Load and replay an operations recipe">${ic("open")}<span>Load operations…</span></button>
          </div>
        </div>
      </section>
      <section class="sb-section" data-section="variables">
        ${sectionHeader("variable", "Variables")}
        <div class="sb-section-body">
          <p class="sb-placeholder" id="var-hint">Define a named variable — distance to a surface, or a formula over existing fields and coordinates — then compute it and view it on the mesh. Once computed it is an ordinary field, usable in any other formula here (including the Remesh sizing formula below).</p>
          <div id="var-list"></div>
          <button type="button" id="var-add" class="edit-addrow" title="Define a new variable">+ Add variable</button>
        </div>
      </section>
      <section class="sb-section" data-section="mesh-mod">
        ${sectionHeader("wrench", "Mesh Modification")}
        <div class="sb-section-body">
          <button type="button" id="mesh-mod-repair" class="sb-action sb-action-primary" title="Diagnose and repair mesh defects (meshio++ 22.0.0)">${ic("normals")}<span>Repair mesh…</span></button>
          <div class="sb-subsection collapsed" data-subsection="topology">
            <button type="button" class="sb-subsection-header" aria-expanded="false"><span class="sb-chevron"></span>${ic("catTopology")}<span>Element order &amp; topology</span></button>
            <div class="sb-subsection-body">
              <button type="button" id="mesh-mod-quadratic" class="sb-action" title="Insert mid-edge nodes to make the mesh quadratic">${ic("quadratic")}<span>Convert Linear → Quadratic</span></button>
              <label class="edit-check" title="Put the new nodes of cylinders, spheres and arcs on the round surface, so the elements bend with it"><input type="checkbox" id="mesh-mod-quadratic-round"><span>curve the edges of round faces</span></label>
              <button type="button" id="mesh-mod-linearize" class="sb-action" title="Drop mid-side nodes back to a linear mesh (the inverse of Linear → Quadratic)">${ic("quadratic")}<span>Quadratic → Linear</span></button>
              <div class="edit-form collapsed">
                <button type="button" class="edit-form-title"><span class="sb-chevron"></span>${ic("refine")}<span>Refine</span></button>
                <div class="edit-form-row">
                  <label class="edit-field edit-field-grow"><span>where</span><select id="refine-select" class="edit-sel edit-sel-grow"><option value="all">whole mesh</option><option value="field">marked by a field</option><option value="part">a SubModelPart</option></select></label>
                  <label class="edit-field"><span>levels</span><input type="number" id="refine-levels" class="edit-num" value="1" min="1" max="4" step="1"></label>
                </div>
                <div class="edit-form-row hidden" id="refine-field-row">
                  <label class="edit-field edit-field-grow"><span>field</span><select id="refine-variable" class="edit-sel edit-sel-grow"></select></label>
                  <label class="edit-field"><span>is</span><select id="refine-compare" class="edit-sel edit-sel-mid"><option value="&gt;">&gt;</option><option value="&gt;=">&ge;</option><option value="&lt;">&lt;</option><option value="&lt;=">&le;</option><option value="==">=</option><option value="!=">&ne;</option></select></label>
                  <label class="edit-field"><span>value</span><input type="number" id="refine-value" class="edit-num" value="0.5" step="0.1"></label>
                </div>
                <div class="edit-form-row hidden" id="refine-limit-row">
                  <label class="edit-field"><span>pick</span><select id="refine-criterion" class="edit-num"><option value="value">by value</option><option value="topPercent">top share of cells</option><option value="rangePercent">top share of the range</option><option value="sigma">above the mean</option><option value="jump">jump to a neighbour</option></select></label>
                  <label class="edit-field"><span>smallest edge</span><input type="number" id="refine-min-size" class="edit-num" min="0" step="any" placeholder="any"></label>
                  <label class="edit-check"><input type="checkbox" id="refine-skip-gaps"> skip cells with no value</label>
                  <span id="refine-count" class="edit-hint"></span>
                </div>
                <div class="edit-form-row hidden" id="refine-part-row">
                  <label class="edit-field edit-field-grow"><span>part</span><select id="refine-part" class="edit-sel edit-sel-grow"></select></label>
                </div>
                <div class="edit-form-row">
                  <label class="edit-field edit-field-grow" title="Refining splits straight edges, so a coarse cylinder stays a polygon unless its new nodes move onto the round surface"><span>new nodes</span><select id="refine-round" class="edit-sel edit-sel-grow"><option value="">stay on straight edges</option><option value="all">follow round faces</option><option value="part">follow a part's round face</option><option value="file">follow a surface file</option></select></label>
                </div>
                <div class="edit-form-row hidden" id="refine-round-part-row">
                  <label class="edit-field edit-field-grow"><span>round part</span><select id="refine-round-part" class="edit-sel edit-sel-grow"></select></label>
                </div>
                <div class="edit-form-row hidden" id="refine-round-file-row">
                  <label class="edit-field edit-field-grow"><span>surface file</span><input type="text" id="refine-round-path" class="edit-text" placeholder="Choose a finer mesh or CAD file…" readonly></label>
                  <button type="button" id="refine-round-browse" class="panel-icon-btn" title="Choose the surface the new nodes follow">${ic("open")}</button>
                </div>
                <div class="edit-form-row">
                  <button type="button" class="edit-apply" data-op="refine" title="Split cells into cells of the same type. Beside a selection, triangles and tetrahedra get transition cells; the nodes of hexahedra, quadrilaterals and wedges are tied to their unsplit neighbours">${ic("check")}</button>
                </div>
              </div>
              <div class="edit-form collapsed" id="crack-form">
                <button type="button" class="edit-form-title"><span class="sb-chevron"></span>${ic("cut")}<span>Insert crack</span></button>
                <div class="edit-form-row">
                  <label class="edit-field edit-field-grow"><span>shape</span><select id="crack-shape" class="edit-sel edit-sel-grow"><option value="ellipse">ellipse or circle</option><option value="rectangle">rectangle</option><option value="straight">edge crack, straight front</option></select></label>
                </div>
                <div class="edit-form-row">
                  <label class="edit-field edit-field-grow crack-vector" title="Middle of the crack, or a point on a straight front. An ellipse centred on the surface makes a surface crack."><span>centre</span><input type="text" inputmode="decimal" id="crack-c-x" class="edit-num"><input type="text" inputmode="decimal" id="crack-c-y" class="edit-num"><input type="text" inputmode="decimal" id="crack-c-z" class="edit-num"></label>
                </div>
                <div class="edit-form-row">
                  <label class="edit-field edit-field-grow crack-vector" title="Perpendicular to the crack"><span>normal</span><input type="text" inputmode="decimal" id="crack-n-x" class="edit-num" value="0"><input type="text" inputmode="decimal" id="crack-n-y" class="edit-num" value="0"><input type="text" inputmode="decimal" id="crack-n-z" class="edit-num" value="1"></label>
                </div>
                <div class="edit-form-row">
                  <label class="edit-field edit-field-grow crack-vector" title="The axis half length a is measured along. For a straight front, the way it would grow: everything behind it is cracked."><span>direction</span><input type="text" inputmode="decimal" id="crack-d-x" class="edit-num" value="1"><input type="text" inputmode="decimal" id="crack-d-y" class="edit-num" value="0"><input type="text" inputmode="decimal" id="crack-d-z" class="edit-num" value="0"></label>
                </div>
                <div class="edit-form-row" id="crack-lengths">
                  <label class="edit-field edit-field-grow crack-length" title="Half length along the direction"><span>a</span><input type="text" inputmode="decimal" id="crack-a" class="edit-num"></label>
                  <label class="edit-field edit-field-grow crack-length" title="Half length across the direction. Empty: the same as a."><span>b</span><input type="text" inputmode="decimal" id="crack-b" class="edit-num" placeholder="= a"></label>
                </div>
                <div class="edit-form-row">
                  <label class="edit-field edit-field-grow crack-length" title="Element size at the front. Empty: a tenth of the smaller half length."><span>element size</span><input type="text" inputmode="decimal" id="crack-size" class="edit-num" placeholder="auto"></label>
                  <label class="edit-field edit-field-grow crack-length" title="Distance from the front kept at that size. Empty: three elements."><span>within</span><input type="text" inputmode="decimal" id="crack-radius" class="edit-num" placeholder="auto"></label>
                </div>
                <div class="edit-form-row">
                  <label class="edit-field edit-field-grow"><span>part name</span><input type="text" id="crack-name" class="edit-text" placeholder="Crack"></label>
                  <button type="button" class="edit-apply" data-op="insertCrack" title="Refine around the front, cut the elements along the crack and double its nodes. Linear tetrahedra only.">${ic("check")}</button>
                </div>
                <div class="edit-form-row"><span id="crack-note" class="edit-hint"></span></div>
              </div>
              <div class="edit-form collapsed" id="repair-form">
                <button type="button" class="edit-form-title"><span class="sb-chevron"></span>${ic("normals")}<span>Repair surface</span></button>
                <div class="edit-form-row">
                  <label class="edit-check" title="Make neighbouring faces agree on winding."><input type="checkbox" id="repair-orientation" checked><span>fix winding</span></label>
                  <label class="edit-check" title="Orient each closed component so its normals point out. Does not infer nested cavities."><input type="checkbox" id="repair-outward" checked><span>orient outward</span></label>
                </div>
                <div class="edit-form-row">
                  <label class="edit-check" title="Triangulate bounded holes. The new faces join the block they fill and are listed in a Repair_Fill SubModelPart; they carry no element field values."><input type="checkbox" id="repair-fill" checked><span>fill holes</span></label>
                  <label class="edit-check" title="Split a vertex where two fans of faces touch at a single point. Non-manifold EDGES are counted, never split."><input type="checkbox" id="repair-split" checked><span>split non-manifold vertices</span></label>
                </div>
                <div class="edit-form-row">
                  <label class="edit-field" title="Holes with more boundary edges than this are left open."><span>max hole edges</span><input type="number" id="repair-maxhole" class="edit-num edit-num-wide" value="10" min="3" step="1"></label>
                  <label class="edit-field" title="How a hole is filled: a fan from its centre, a flat triangulation, or a curved patch (meshio++ 20.0.0)."><span>fill</span><select id="repair-style" class="edit-sel"><option value="fan" selected>fan</option><option value="flat">flat</option><option value="curved">curved</option></select></label>
                </div>
                <div class="edit-form-row">
                  <label class="edit-field" title="Weld points closer than this first; 0 leaves the points alone."><span>weld</span><input type="number" id="repair-weld" class="edit-num edit-num-wide" value="0" min="0" step="any"></label>
                  <button type="button" class="edit-apply edit-apply-mmg" data-op="repairSurface" title="Repair the surface mesh (see Advanced ▸ Face normals to preview the defects)" data-run-title="Repair the surface mesh"><span class="apply-play">${ic("play")}</span><span class="apply-stop">${ic("stop")}</span></button>
                </div>
                <div class="edit-progress hidden" id="repair-progress">
                  <div class="edit-progress-track"><div class="edit-progress-bar"></div></div>
                  <div class="edit-progress-msg"></div>
                </div>
              </div>
              <div class="edit-form collapsed" id="tess-form">
                <button type="button" class="edit-form-title"><span class="sb-chevron"></span>${ic("simplexify")}<span>Tessellate curved cells</span></button>
                <div class="edit-form-row">
                  <label class="edit-field" title="Divisions per axis for quads/hexahedra and recursive splits (2^levels per edge) for triangles/tetrahedra. Tetrahedra multiply by 8^levels."><span>levels</span><input type="number" id="tess-levels" class="edit-num edit-num-wide" value="2" min="0" max="5" step="1"></label>
                  <button type="button" class="edit-apply edit-apply-mmg" data-op="tessellate" title="Split 6-node triangles, 8/9-node quads, 10-node tetrahedra and 27-node hexahedra into linear triangles/tetrahedra" data-run-title="Tessellate curved cells"><span class="apply-play">${ic("play")}</span><span class="apply-stop">${ic("stop")}</span></button>
                </div>
                <div class="edit-progress hidden" id="tess-progress">
                  <div class="edit-progress-track"><div class="edit-progress-bar"></div></div>
                  <div class="edit-progress-msg"></div>
                </div>
              </div>
              <button type="button" id="mesh-mod-simplexify" class="sb-action" title="Split hex/wedge/pyramid/quad cells into tetrahedra/triangles">${ic("simplexify")}<span>Simplexify</span></button>
            </div>
          </div>
          <div class="sb-subsection collapsed" data-subsection="remeshing">
            <button type="button" class="sb-subsection-header" aria-expanded="false"><span class="sb-chevron"></span>${ic("catRemeshing")}<span>Remeshing (MMG)</span></button>
            <div class="sb-subsection-body">
              <div class="edit-form collapsed">
                <button type="button" class="edit-form-title"><span class="sb-chevron"></span>${ic("remesh")}<span>Remesh (MMG)</span></button>
                <div class="edit-form-row">
                  <label class="edit-field"><span>mode</span><select id="remesh-mode" class="edit-sel edit-sel-mid">
                    <option value="factor" selected>size ×</option>
                    <option value="hsiz">uniform</option>
                    <option value="optimize">optimize</option>
                    <option value="expr">size = ƒ(h)</option>
                    <option value="aniso">anisotropic</option>
                    <option value="wall">wall layer</option>
                  </select></label>
                  <label class="edit-field" id="remesh-value-field"><span id="remesh-value-label">factor</span><input type="number" id="remesh-value" class="edit-num edit-num-wide" value="0.5" step="0.1"></label>
                  <button type="button" class="edit-apply edit-apply-mmg" data-op="remesh" title="Run the MMG remesher" data-run-title="Run the MMG remesher"><span class="apply-play">${ic("play")}</span><span class="apply-stop">${ic("stop")}</span></button>
                </div>
                <div class="edit-expr hidden" id="remesh-expr-block">
                  <div class="edit-form-row">
                    <label class="edit-field edit-field-grow" title="Fills the formula box below with a starting point. A boundary-layer-style grading needs a distance variable d plus the mean/min/max globals of the mesh size h and the maxAbs global of d — compute d first in the Variables sidebar section (e.g. Distance to a surface, named d), write the mesh size to the mesh, and add Global reduction rows named mean_h, min_h and max_h (of NODAL_H) and maxabs_d (maxAbs of d), which then become usable here by name like any other variable."><span>preset</span><select id="remesh-preset" class="edit-sel edit-sel-grow">
                      <option value="" selected>— choose a preset —</option>
                      <option value="0.5*h">Uniform: half the current size (0.5*h)</option>
                      <option value="clamp(0.85*mean_h*(abs(d)/maxabs_d), 0.85*min_h, 1.15*max_h)" data-auto-vars="1">Boundary layer (adds missing variables)</option>
                      <option value="clamp(0.3/max(abs(curvature_mean), 0.000001), 0.5*min, 1.5*max)" data-auto-curvature="1" title="Element size = 0.3 x the local radius of curvature (about 20 elements per full turn), bounded to 0.5x the smallest and 1.5x the largest current element size. Computes the mean curvature first if the mesh has none — a SURFACE mesh only.">Curvature-adaptive surface (computes curvature)</option>
                    </select></label>
                  </div>
                  <label class="edit-expr-field" title="Per-node target size, evaluated at every node.&#10;Variables: h (nodal size NODAL_H), x y z (coords), mean std min max median q1 q3 iqr (global NODAL_H stats), plus every existing Nodal field on the mesh by name — e.g. a variable computed in the Variables sidebar section.&#10;Functions: min max clamp abs sqrt sin cos tan exp log pow floor ceil round; constants pi e.&#10;e.g. clamp(0.5*h, mean-1.5*std, mean+1.5*std) — or, with a distance variable d, its maxabs_d global and the mean_h/min_h/max_h globals, clamp(0.85*mean_h*(abs(d)/maxabs_d), 0.85*min_h, 1.15*max_h)">
                    <span>size = </span>
                    <input type="text" id="remesh-sizeexpr" class="edit-expr-input" value="0.5*h" spellcheck="false" placeholder="0.5*h">
                  </label>
                  <div class="edit-expr-error hidden" id="remesh-sizeexpr-error"></div>
                  <div class="edit-form collapsed edit-subform" id="remesh-sizeparts-form">
                    <button type="button" class="edit-form-title"><span class="sb-chevron"></span><span>Per-part sizing</span></button>
                    <div id="remesh-sizeparts"></div>
                    <button type="button" id="remesh-sizeparts-add" class="edit-addrow" title="Add a per-SubModelPart size override">+ Add override</button>
                  </div>
                </div>
                <div class="edit-expr hidden" id="remesh-wall-block">
                  <label class="edit-field edit-field-grow" title="Scalar nodal DISTANCE field (e.g. from Signed distance): the layer is graded by its value and stretched along its gradient. MMG makes stretched tetrahedra, not prisms."><span>distance</span><select id="remesh-wall-variable" class="edit-sel edit-sel-grow"></select></label>
                  <div class="edit-form-row">
                    <label class="edit-field" title="Cell height across the wall, at the wall (mesh units)."><span>first</span><input type="number" id="remesh-wall-first" class="edit-num edit-num-wide" value="0.001" step="any" min="0"></label>
                    <label class="edit-field" title="Layer growth ratio (1 = uniform)."><span>growth</span><input type="number" id="remesh-wall-growth" class="edit-num" value="1.2" step="0.05" min="1"></label>
                    <label class="edit-field" title="Largest ratio between the along-wall and across-wall size."><span>aspect</span><input type="number" id="remesh-wall-aspect" class="edit-num" value="50" step="1" min="1"></label>
                  </div>
                  <div class="edit-form-row">
                    <label class="edit-field" title="Cell size along the wall, at the wall. Blank = aspect x first."><span>along</span><input type="number" id="remesh-wall-tangential" class="edit-num edit-num-wide" step="any" min="0" placeholder="auto"></label>
                    <label class="edit-field" title="Growth of the along-wall size per unit distance."><span>along growth</span><input type="number" id="remesh-wall-tgrowth" class="edit-num" value="0.25" step="0.05" min="0"></label>
                  </div>
                </div>
                <div class="edit-expr hidden" id="remesh-aniso-block">
                  <label class="edit-field edit-field-grow" title="Scalar nodal field whose Hessian drives the tensor metric — adapt the mesh to the curvature of this solution. The Hessian is computed inline; hmin/hmax below clamp the resulting sizes."><span>field</span><select id="remesh-aniso-variable" class="edit-sel edit-sel-grow"></select></label>
                  <label class="edit-field" title="Forwarded to BOTH internal gradient passes of the inline Hessian."><span>method</span><select id="remesh-aniso-method" class="edit-sel">
                    <option value="green-gauss" selected>green-gauss</option>
                    <option value="least-squares">least-squares</option>
                  </select></label>
                </div>
                <div class="edit-form collapsed edit-subform" id="remesh-freeze-form">
                  <button type="button" class="edit-form-title"><span class="sb-chevron"></span><span>Frozen entities &amp; local sizes</span></button>
                  <div class="edit-form-row">
                    <label class="edit-field edit-field-grow" title="Comma-separated EntityBlock names MMG must leave untouched."><span>freeze blocks</span><input type="text" id="remesh-frozen-blocks" class="edit-text" placeholder="BlockA, BlockB" spellcheck="false"></label>
                  </div>
                  <div class="edit-form-row">
                    <label class="edit-field edit-field-grow" title="Comma-separated SubModelPart paths (subtree included) MMG must leave untouched."><span>freeze parts</span><input type="text" id="remesh-frozen-parts" class="edit-text" placeholder="Inlet, Wall/Outer" spellcheck="false"></label>
                  </div>
                  <div id="remesh-localsizes"></div>
                  <button type="button" id="remesh-localsizes-add" class="edit-addrow" title="Add a per-block / per-part hmin/hmax/hausd bound">+ Add local bound</button>
                </div>
                <div class="edit-progress hidden" id="remesh-progress">
                  <div class="edit-progress-track"><div class="edit-progress-bar"></div></div>
                  <div class="edit-progress-msg"></div>
                </div>
                <div class="edit-form collapsed edit-subform">
                  <button type="button" class="edit-form-title"><span class="sb-chevron"></span><span>Advanced</span></button>
                  <div class="edit-form-row">
                    <label class="edit-field"><span>hmin</span><input type="text" id="remesh-hmin" class="edit-num" placeholder="auto"></label>
                    <label class="edit-field"><span>hmax</span><input type="text" id="remesh-hmax" class="edit-num" placeholder="auto"></label>
                  </div>
                  <div class="edit-form-row">
                    <label class="edit-field"><span>hausd</span><input type="text" id="remesh-hausd" class="edit-num" placeholder="auto"></label>
                    <label class="edit-field"><span>hgrad</span><input type="text" id="remesh-hgrad" class="edit-num" placeholder="auto"></label>
                  </div>
                  <div class="edit-form-row">
                    <label class="edit-field"><span>angle</span><input type="text" id="remesh-angle" class="edit-num" placeholder="45°"></label>
                    <label class="edit-field"><span>module</span><select id="remesh-module" class="edit-sel">
                      <option value="auto" selected>auto</option>
                      <option value="mmg3d">volume</option>
                      <option value="mmgs">surface</option>
                      <option value="mmg2d">planar</option>
                    </select></label>
                  </div>
                  <div class="edit-form-row">
                    <label class="edit-check" title="Keep the surface geometry untouched (IPARAM_nosurf)"><input type="checkbox" id="remesh-nosurf"><span>keep surface</span></label>
                    <label class="edit-check" title="No point insertion/removal (IPARAM_noinsert)"><input type="checkbox" id="remesh-noinsert"><span>no insert</span></label>
                  </div>
                  <div class="edit-form-row">
                    <label class="edit-check" title="No edge/face swapping (IPARAM_noswap)"><input type="checkbox" id="remesh-noswap"><span>no swap</span></label>
                    <label class="edit-check" title="No point relocation (IPARAM_nomove)"><input type="checkbox" id="remesh-nomove"><span>no move</span></label>
                  </div>
                </div>
              </div>
              <div class="edit-form collapsed" id="ls-form">
                <button type="button" class="edit-form-title"><span class="sb-chevron"></span>${ic("levelset")}<span>Level-set split (MMG)</span></button>
                <div class="edit-form-row">
                  <label class="edit-field"><span>field</span><select id="ls-variable" class="edit-sel edit-sel-grow"></select></label>
                </div>
                <div class="edit-form-row">
                  <label class="edit-field"><span>iso</span><input type="number" id="ls-isovalue" class="edit-num edit-num-wide" value="0" step="0.1"></label>
                  <label class="edit-check" title="Split boundary surfaces only, not the volume domains (IPARAM_isosurf, mmg3d)"><input type="checkbox" id="ls-isosurf"><span>surface only</span></label>
                  <button type="button" class="edit-apply edit-apply-mmg" data-op="levelset" title="Discretize the isovalue as a mesh boundary" data-run-title="Discretize the isovalue as a mesh boundary" data-gate="ls-variable"><span class="apply-play">${ic("play")}</span><span class="apply-stop">${ic("stop")}</span></button>
                </div>
                <div class="edit-form collapsed edit-subform" id="ls-materials-form">
                  <button type="button" class="edit-form-title"><span class="sb-chevron"></span><span>Materials &amp; base references</span></button>
                  <div class="edit-form-row">
                    <label class="edit-check edit-field-grow" title="Return each split cell to its ORIGINAL block and SubModelParts, with the side carried by the generated MMG_Domain_Inside/_Outside parts. Without this, every domain cell collapses into MMG_Domain_Inside/_Outside blocks and all block identity is lost."><input type="checkbox" id="ls-keep-materials"><span>keep materials</span></label>
                  </div>
                  <div class="edit-form-row">
                    <label class="edit-field edit-field-grow" title="Comma-separated EntityBlock names the level set must not cut. Implies 'keep materials'."><span>no-split blocks</span><input type="text" id="ls-nosplit-blocks" class="edit-text" placeholder="BlockA, BlockB" spellcheck="false"></label>
                  </div>
                  <div class="edit-form-row">
                    <label class="edit-field edit-field-grow" title="Comma-separated SubModelPart paths (subtree included) the level set must not cut. Implies 'keep materials'."><span>no-split parts</span><input type="text" id="ls-nosplit-parts" class="edit-text" placeholder="Steel, Frame/Inner" spellcheck="false"></label>
                  </div>
                  <div class="edit-form-row">
                    <label class="edit-field edit-field-grow" title="Comma-separated BOUNDARY block names. A split domain survives only if it touches one of them; the rest are deleted. Enables rmc at 1e-5 if you leave rmc blank."><span>base ref blocks</span><input type="text" id="ls-baseref-blocks" class="edit-text" placeholder="Skin" spellcheck="false"></label>
                  </div>
                  <div class="edit-form-row">
                    <label class="edit-field edit-field-grow" title="Comma-separated SubModelPart paths naming BOUNDARY entities. A split domain survives only if it touches one of them."><span>base ref parts</span><input type="text" id="ls-baseref-parts" class="edit-text" placeholder="Wall, Inlet" spellcheck="false"></label>
                  </div>
                </div>
                <div class="edit-progress hidden" id="ls-progress">
                  <div class="edit-progress-track"><div class="edit-progress-bar"></div></div>
                  <div class="edit-progress-msg"></div>
                </div>
                <div class="edit-form collapsed edit-subform">
                  <button type="button" class="edit-form-title"><span class="sb-chevron"></span><span>Advanced</span></button>
                  <div class="edit-form-row">
                    <label class="edit-field"><span>hmin</span><input type="text" id="ls-hmin" class="edit-num" placeholder="auto"></label>
                    <label class="edit-field"><span>hmax</span><input type="text" id="ls-hmax" class="edit-num" placeholder="auto"></label>
                  </div>
                  <div class="edit-form-row">
                    <label class="edit-field"><span>hausd</span><input type="text" id="ls-hausd" class="edit-num" placeholder="auto"></label>
                    <label class="edit-field"><span>hgrad</span><input type="text" id="ls-hgrad" class="edit-num" placeholder="auto"></label>
                  </div>
                  <div class="edit-form-row">
                    <label class="edit-field edit-field-grow" title="Delete split components whose volume fraction of the mesh is below this (DPARAM_rmc) — the small parasitic blobs an SDF distance + level-set chain leaves behind. Between 0 and 1; MMG's own default when enabled is 1e-5. Not available with 'surface only'."><span>rmc</span><input type="text" id="ls-rmc" class="edit-num" placeholder="off"></label>
                  </div>
                  <div class="edit-form-row">
                    <label class="edit-field"><span>module</span><select id="ls-module" class="edit-sel">
                      <option value="auto" selected>auto</option>
                      <option value="mmg3d">volume</option>
                      <option value="mmgs">surface</option>
                      <option value="mmg2d">planar</option>
                    </select></label>
                  </div>
                </div>
              </div>
              <div class="edit-form collapsed" id="sr-form">
                <button type="button" class="edit-form-title"><span class="sb-chevron"></span>${ic("remesh")}<span>Remesh surface (redistribute)</span></button>
                <div class="edit-form-row">
                  <label class="edit-field" title="Number of vertices the new triangulation has (at least 4). Blank = half the current node count."><span>vertices</span><input type="number" id="sr-clusters" class="edit-num edit-num-wide" min="4" step="1" placeholder="half"></label>
                </div>
                <div class="edit-form-row">
                  <label class="edit-field edit-field-grow" title="isotropic: uniform sizing. quadric: cluster by surface curvature. anisotropic: stretched elements along the curvature directions."><span>metric</span><select id="sr-metric" class="edit-sel edit-sel-grow">
                    <option value="isotropic" selected>isotropic</option>
                    <option value="quadric">quadric (curvature-aware)</option>
                    <option value="anisotropic">anisotropic</option>
                  </select></label>
                </div>
                <div class="edit-form-row">
                  <label class="edit-field" title="Size gradation between clusters; 0 = uniform."><span>gradation</span><input type="number" id="sr-gradation" class="edit-num edit-num-wide" value="0" min="0" step="0.1"></label>
                  <label class="edit-field hidden" id="sr-aniso-field" title="Anisotropic metric only: the largest stretch ratio."><span>max stretch</span><input type="number" id="sr-aniso" class="edit-num edit-num-wide" value="4" min="1" step="0.5"></label>
                </div>
                <div class="edit-form-row">
                  <label class="edit-check" title="Keep the boundary of an open surface where it is."><input type="checkbox" id="sr-boundary" checked><span>preserve boundary</span></label>
                  <button type="button" class="edit-apply edit-apply-mmg" data-op="surfaceRemesh" title="Redistribute the surface's vertices into a new triangulation (triangle surfaces only). Every face is new; block, property, parts and cell fields are inherited from the NEAREST original face." data-run-title="Redistribute the surface's vertices"><span class="apply-play">${ic("play")}</span><span class="apply-stop">${ic("stop")}</span></button>
                </div>
                <div class="edit-progress hidden" id="sr-progress">
                  <div class="edit-progress-track"><div class="edit-progress-bar"></div></div>
                  <div class="edit-progress-msg"></div>
                </div>
              </div>
              <div class="edit-form collapsed" id="vm-form">
                <button type="button" class="edit-form-title"><span class="sb-chevron"></span>${ic("remesh")}<span>Generate volume mesh (retetrahedralize)</span></button>
                <div class="edit-form-row">
                  <label class="edit-field" title="Edge length of the lattice the tetrahedra are cut from, in mesh units."><span>cell size</span><input type="number" id="vm-cellsize" class="edit-num edit-num-wide" min="0" step="any"></label>
                </div>
                <div class="edit-form-row">
                  <label class="edit-field" title="How far boundary lattice vertices may be warped onto the surface, as a fraction of a cell. 0 gives an exactly watertight boundary of lower quality."><span>warp</span><input type="number" id="vm-warp" class="edit-num edit-num-wide" value="0.35" min="0" step="0.05"></label>
                </div>
                <div class="edit-form-row">
                  <label class="edit-check" title="Also write the volume's boundary faces as Conditions that inherit the input surface's property and SubModelPart membership."><input type="checkbox" id="vm-surface" checked><span>keep boundary as Conditions</span></label>
                  <button type="button" class="edit-apply edit-apply-mmg" data-op="volumeMesh" title="Fill a closed surface (or re-tetrahedralize a volume) on a lattice. No boundary-quality guarantee — the message reports deviation and defects." data-run-title="Generate the volume mesh"><span class="apply-play">${ic("play")}</span><span class="apply-stop">${ic("stop")}</span></button>
                </div>
                <div class="edit-progress hidden" id="vm-progress">
                  <div class="edit-progress-track"><div class="edit-progress-bar"></div></div>
                  <div class="edit-progress-msg"></div>
                </div>
              </div>
              <div class="edit-form collapsed" id="ov-form">
                <button type="button" class="edit-form-title"><span class="sb-chevron"></span>${ic("remesh")}<span>Optimize tetrahedra (fixed nodes)</span></button>
                <div class="edit-form-row">
                  <label class="edit-check" title="Replace 2 tetrahedra by 3 (or 3 by 2) across a face when it improves the worst quality."><input type="checkbox" id="ov-flip" checked><span>flip faces</span></label>
                  <label class="edit-check" title="Move interior vertices to improve the surrounding tetrahedra."><input type="checkbox" id="ov-relocate" checked><span>relocate vertices</span></label>
                </div>
                <div class="edit-form-row">
                  <label class="edit-check" title="Keep the boundary where it is."><input type="checkbox" id="ov-boundary" checked><span>preserve boundary</span></label>
                </div>
                <div class="edit-form-row">
                  <label class="edit-field" title="Energy: the ODT energy with scaled-Jacobian flips (the original behaviour). Worst: raise the least dihedral angle and never lower it, with edge and multi-face removal."><span>objective</span><select id="ov-objective"><option value="energy" selected>Energy</option><option value="worst">Worst angle</option></select></label>
                  <label class="edit-field" title="Longest edge ring, in tetrahedra, an edge removal considers (Worst angle only; blank = 7)."><span>ring</span><input type="number" id="ov-ring" class="edit-num" placeholder="7" min="3" step="1"></label>
                </div>
                <div class="edit-form-row">
                  <label class="edit-field" title="Passes over the mesh."><span>iterations</span><input type="number" id="ov-iter" class="edit-num edit-num-wide" value="10" min="1" step="1"></label>
                  <button type="button" class="edit-apply edit-apply-mmg" data-op="optimizeVolume" title="Improve a tetrahedral mesh without adding or removing nodes: every unchanged tetrahedron keeps its id, block, property and parts." data-run-title="Optimize the tetrahedra"><span class="apply-play">${ic("play")}</span><span class="apply-stop">${ic("stop")}</span></button>
                </div>
                <div class="edit-progress hidden" id="ov-progress">
                  <div class="edit-progress-track"><div class="edit-progress-bar"></div></div>
                  <div class="edit-progress-msg"></div>
                </div>
              </div>
              <div class="edit-form collapsed" id="av-form">
                <button type="button" class="edit-form-title"><span class="sb-chevron"></span>${ic("remesh")}<span>Adapt tetrahedra (size field)</span></button>
                <div class="edit-form-row">
                  <label class="edit-field" title="Smallest edge length to produce. Blank = the kernel's own default."><span>hmin</span><input type="number" id="av-hmin" class="edit-num" min="0" step="any" placeholder="auto"></label>
                  <label class="edit-field" title="Largest edge length to produce. Blank = the kernel's own default."><span>hmax</span><input type="number" id="av-hmax" class="edit-num" min="0" step="any" placeholder="auto"></label>
                </div>
                <div class="edit-form-row">
                  <label class="edit-field" title="Size gradation: the largest ratio of neighbouring edge lengths. Blank = the kernel's own default."><span>hgrad</span><input type="number" id="av-hgrad" class="edit-num" min="1" step="any" placeholder="auto"></label>
                  <label class="edit-field" title="How far the boundary may move (a length, or a share of the bounding-box diagonal when relative is ticked). Blank = the kernel's own default."><span>hausd</span><input type="number" id="av-hausd" class="edit-num" min="0" step="any" placeholder="auto"></label>
                </div>
                <div class="edit-form-row">
                  <label class="edit-check" title="Read hausd as a share of the bounding-box diagonal."><input type="checkbox" id="av-hausdrel"><span>hausd relative</span></label>
                  <label class="edit-check" title="Refine near curved boundary patches."><input type="checkbox" id="av-curv"><span>curvature sizing</span></label>
                </div>
                <div class="edit-form-row">
                  <label class="edit-field" title="A scalar nodal field read as the target edge length at each node."><span>size field</span><select id="av-size"><option value="" selected>(none)</option></select></label>
                  <label class="edit-field" title="Which quality measure guards every edit."><span>quality</span><select id="av-metric"><option value="" selected>default</option><option value="min_dihedral">Min dihedral</option><option value="mean_ratio">Mean ratio</option><option value="amips">AMIPS</option></select></label>
                </div>
                <div class="edit-form-row">
                  <label class="edit-check" title="Keep the boundary where it is."><input type="checkbox" id="av-boundary" checked><span>preserve boundary</span></label>
                  <label class="edit-check" title="Keep corners and ridges."><input type="checkbox" id="av-features" checked><span>preserve features</span></label>
                </div>
                <div class="edit-form-row">
                  <label class="edit-check"><input type="checkbox" id="av-collapse" checked><span>collapse</span></label>
                  <label class="edit-check"><input type="checkbox" id="av-split" checked><span>split</span></label>
                  <label class="edit-check"><input type="checkbox" id="av-swap" checked><span>swap</span></label>
                  <label class="edit-check"><input type="checkbox" id="av-smooth" checked><span>smooth</span></label>
                </div>
                <div class="edit-form-row">
                  <label class="edit-field" title="Passes over the mesh. Blank = the kernel's own default."><span>iterations</span><input type="number" id="av-iter" class="edit-num edit-num-wide" min="1" step="1" placeholder="auto"></label>
                  <button type="button" class="edit-apply edit-apply-mmg" data-op="adaptVolume" title="Remesh a tetrahedral mesh to a graded size field under a bound on boundary motion. Tetrahedra inherit block, property and parts from the nearest original one." data-run-title="Adapt the tetrahedra"><span class="apply-play">${ic("play")}</span><span class="apply-stop">${ic("stop")}</span></button>
                </div>
                <div class="edit-progress hidden" id="av-progress">
                  <div class="edit-progress-track"><div class="edit-progress-bar"></div></div>
                  <div class="edit-progress-msg"></div>
                </div>
              </div>
            </div>
          </div>
          <div class="sb-subsection collapsed" data-subsection="smoothing">
            <button type="button" class="sb-subsection-header" aria-expanded="false"><span class="sb-chevron"></span>${ic("catSmoothing")}<span>Smoothing &amp; renumbering</span></button>
            <div class="sb-subsection-body">
              <div class="edit-form collapsed">
                <button type="button" class="edit-form-title"><span class="sb-chevron"></span>${ic("smooth")}<span>Smooth</span></button>
                <div class="edit-form-row">
                  <label class="edit-field"><span>method</span><select id="smooth-method" class="edit-sel edit-sel-mid">
                    <option value="taubin" selected>taubin</option>
                    <option value="laplacian">laplacian</option>
                    <option value="odt">odt (tets only)</option>
                  </select></label>
                  <label class="edit-field"><span>iters</span><input type="number" id="smooth-iterations" class="edit-num" value="10" min="1" step="1"></label>
                  <button type="button" class="edit-apply edit-apply-mmg" data-op="smooth" title="Relax node positions" data-run-title="Relax node positions"><span class="apply-play">${ic("play")}</span><span class="apply-stop">${ic("stop")}</span></button>
                </div>
                <div class="edit-progress hidden" id="smooth-progress">
                  <div class="edit-progress-track"><div class="edit-progress-bar"></div></div>
                  <div class="edit-progress-msg"></div>
                </div>
                <div class="edit-form collapsed edit-subform">
                  <button type="button" class="edit-form-title"><span class="sb-chevron"></span><span>Advanced</span></button>
                  <div class="edit-form-row">
                    <label class="edit-field"><span>lambda</span><input type="text" id="smooth-lambda" class="edit-num" placeholder="auto"></label>
                    <label class="edit-field"><span>mu</span><input type="text" id="smooth-mu" class="edit-num" value="-0.34" placeholder="-0.34"></label>
                  </div>
                  <div class="edit-form-row">
                    <label class="edit-field"><span>feature °</span><input type="number" id="smooth-angle" class="edit-num" value="30" step="5"></label>
                  </div>
                  <div class="edit-form-row">
                    <label class="edit-check" title="Pin boundary nodes (IPARAM equivalent: fixBoundary)"><input type="checkbox" id="smooth-fixboundary" checked><span>fix boundary</span></label>
                    <label class="edit-check" title="Pin nodes on sharp edges"><input type="checkbox" id="smooth-features" checked><span>keep features</span></label>
                  </div>
                  <div class="edit-form-row">
                    <label class="edit-check" title="Reject a move that would invert a cell"><input type="checkbox" id="smooth-guard" checked><span>guard inversion</span></label>
                  </div>
                </div>
              </div>
              <div class="edit-form collapsed" id="sw-form">
                <button type="button" class="edit-form-title"><span class="sb-chevron"></span>${ic("sdf")}<span>Shrinkwrap…</span></button>
                <div class="edit-form-row">
                  <label class="edit-field edit-field-grow"><span>target file</span><input type="text" id="sw-path" class="edit-text" placeholder="Choose a surface mesh…" readonly></label>
                  <button type="button" id="sw-browse" class="panel-icon-btn" title="Choose the triangle surface to project onto">${ic("open")}</button>
                </div>
                <div class="edit-form-row">
                  <label class="edit-field edit-field-grow" title="Or project onto a SubModelPart already in THIS mesh, or onto its own exterior skin. Picking one here clears the file above, and vice versa."><span>or SubModelPart / skin</span><select id="sw-target" class="edit-sel edit-sel-grow"><option value="">— none —</option></select></label>
                </div>
                <div class="edit-form-row">
                  <label class="edit-field" title="Stand off from the target along its normal; negative goes to the other side. A non-zero offset needs a closed target to mean the same side everywhere."><span>offset</span><input type="number" id="sw-offset" class="edit-num edit-num-wide" value="0" step="any"></label>
                  <label class="edit-field" title="Nodes farther than this from the target stay where they are. 0 = unlimited."><span>max dist</span><input type="number" id="sw-maxdist" class="edit-num edit-num-wide" value="0" min="0" step="any"></label>
                </div>
                <div class="edit-form-row">
                  <label class="edit-field" title="x' = x + blend × (projection − x). 1 lands on the target; 0.5 goes half way. Not clamped, so a value above 1 overshoots."><span>blend</span><input type="number" id="sw-blend" class="edit-num edit-num-wide" value="1" step="0.1"></label>
                </div>
                <div class="edit-form-row">
                  <label class="edit-field edit-field-grow" title="Only the nodes of this SubModelPart (and its subtree) may move."><span>move only</span><select id="sw-move" class="edit-sel edit-sel-grow"><option value="">— all nodes —</option></select></label>
                </div>
                <div class="edit-form-row">
                  <label class="edit-field edit-field-grow" title="The nodes of this SubModelPart (and its subtree) are held in place."><span>keep fixed</span><select id="sw-pin" class="edit-sel edit-sel-grow"><option value="">— none —</option></select></label>
                </div>
                <div class="edit-form-row">
                  <label class="edit-check" title="Also write the distance each node was from the target BEFORE the move as SHRINKWRAP_DISTANCE (a gap where a node was not queried)."><input type="checkbox" id="sw-record"><span>write distance field</span></label>
                  <button type="button" class="edit-apply edit-apply-mmg" data-op="shrinkwrap" title="Project the nodes onto the target — a projection, not a collision-free fit; the message reports any cell it folds over" data-run-title="Project the nodes onto the target surface"><span class="apply-play">${ic("play")}</span><span class="apply-stop">${ic("stop")}</span></button>
                </div>
                <div class="edit-progress hidden" id="sw-progress">
                  <div class="edit-progress-track"><div class="edit-progress-bar"></div></div>
                  <div class="edit-progress-msg"></div>
                </div>
              </div>
              <div class="edit-form collapsed" id="pcad-form">
                <button type="button" class="edit-form-title"><span class="sb-chevron"></span>${ic("sdf")}<span>Project onto CAD…</span></button>
                <div class="edit-form-row">
                  <label class="edit-field edit-field-grow"><span>CAD file</span><input type="text" id="pcad-path" class="edit-text" placeholder="Choose a .cad.json…" readonly></label>
                  <button type="button" id="pcad-browse" class="panel-icon-btn" title="Choose the CAD B-rep (.cad.json, or a STEP/IGES file on the full build) to project onto">${ic("open")}</button>
                </div>
                <div class="edit-form-row">
                  <label class="edit-field" title="The Elemental/Conditional field naming each surface cell's CAD face (Mesh CAD faces… writes CAD_FACE)."><span>face field</span><input type="text" id="pcad-face" class="edit-text" value="CAD_FACE"></label>
                  <label class="edit-field" title="The field naming each line's CAD edge. Optional."><span>edge field</span><input type="text" id="pcad-edge" class="edit-text" value="CAD_EDGE"></label>
                </div>
                <div class="edit-form-row">
                  <label class="edit-field" title="Nodes farther than this from the CAD stay where they are. 0 = unlimited."><span>max dist</span><input type="number" id="pcad-maxdist" class="edit-num edit-num-wide" value="0" min="0" step="any"></label>
                </div>
                <div class="edit-form-row">
                  <label class="edit-field edit-field-grow" title="Only the nodes of this SubModelPart (and its subtree) may move."><span>move only</span><select id="pcad-move" class="edit-sel edit-sel-grow"><option value="">— all nodes —</option></select></label>
                </div>
                <div class="edit-form-row">
                  <label class="edit-field edit-field-grow" title="The nodes of this SubModelPart (and its subtree) are held in place."><span>keep fixed</span><select id="pcad-pin" class="edit-sel edit-sel-grow"><option value="">— none —</option></select></label>
                  <button type="button" class="edit-apply edit-apply-mmg" data-op="projectToCad" title="Move the nodes onto the CAD faces they are tagged with; the message reports nodes too far, ambiguous or outside a face's trims, and any cell it folds over" data-run-title="Project the nodes onto the CAD"><span class="apply-play">${ic("play")}</span><span class="apply-stop">${ic("stop")}</span></button>
                </div>
                <div class="edit-progress hidden" id="pcad-progress">
                  <div class="edit-progress-track"><div class="edit-progress-bar"></div></div>
                  <div class="edit-progress-msg"></div>
                </div>
              </div>
              <div class="edit-form collapsed" id="sob-form">
                <button type="button" class="edit-form-title"><span class="sb-chevron"></span>${ic("smooth")}<span>Sobolev deformation</span></button>
                <div class="edit-form-row">
                  <label class="edit-field edit-field-grow" title="A nodal field holding a raw displacement per node (2 or 3 components). It is smoothed through the mesh's own finite-element operators, then applied."><span>displacement</span><select id="sob-variable" class="edit-sel edit-sel-grow"></select></label>
                </div>
                <div class="edit-form-row">
                  <label class="edit-field" title="The filter's cutoff wavelength, in mesh units. Short wavelengths are suppressed, long ones pass. 0 applies the displacement unfiltered."><span>length scale</span><input type="number" id="sob-length" class="edit-num edit-num-wide" value="0.5" min="0" step="any"></label>
                  <label class="edit-check" title="Also pin every node on a boundary face of the top-dimensional cells."><input type="checkbox" id="sob-boundary"><span>pin boundary</span></label>
                </div>
                <div class="edit-form-row">
                  <label class="edit-field edit-field-grow" title="The nodes of this SubModelPart (and its subtree) do not move."><span>pin part</span><select id="sob-fixed" class="edit-sel edit-sel-grow"><option value="">— none —</option></select></label>
                </div>
                <div class="edit-form-row">
                  <label class="edit-field" title="Conjugate-gradient iteration cap. If it is reached first the last iterate is kept and the message says the solve did not converge."><span>max iter</span><input type="number" id="sob-iter" class="edit-num edit-num-wide" value="128" min="1" step="1"></label>
                  <button type="button" class="edit-apply edit-apply-mmg" data-op="sobolevDeform" title="Smooth the displacement field and move the nodes by it (linear triangles or tetrahedra only)" data-run-title="Apply the smoothed displacement"><span class="apply-play">${ic("play")}</span><span class="apply-stop">${ic("stop")}</span></button>
                </div>
                <div class="edit-progress hidden" id="sob-progress">
                  <div class="edit-progress-track"><div class="edit-progress-bar"></div></div>
                  <div class="edit-progress-msg"></div>
                </div>
              </div>
              <div class="edit-form collapsed">
                <button type="button" class="edit-form-title"><span class="sb-chevron"></span>${ic("reorder")}<span>Reorder nodes (storage order)</span></button>
                <div class="edit-form-row">
                  <label class="edit-field"><span>method</span><select id="reorder-method" class="edit-sel edit-sel-grow">
                    <option value="rcm" selected>bandwidth (RCM)</option>
                    <option value="morton">locality (Morton)</option>
                    <option value="hilbert">locality (Hilbert)</option>
                  </select></label>
                  <button type="button" class="edit-apply edit-apply-mmg" data-op="reorder" title="Reorder the nodes in storage order — the ids are unchanged" data-run-title="Reorder the nodes in storage order — the ids are unchanged"><span class="apply-play">${ic("play")}</span><span class="apply-stop">${ic("stop")}</span></button>
                </div>
                <div class="edit-progress hidden" id="reorder-progress">
                  <div class="edit-progress-track"><div class="edit-progress-bar"></div></div>
                  <div class="edit-progress-msg"></div>
                </div>
              </div>
              <div class="edit-form collapsed">
                <button type="button" class="edit-form-title"><span class="sb-chevron"></span>${ic("renumber")}<span>Renumber (compact ids)</span></button>
                <div class="edit-form-row">
                  <label class="edit-field"><span>ids</span><select id="renumber-target" class="edit-sel edit-sel-grow">
                    <option value="all" selected>nodes + entities</option>
                    <option value="nodes">nodes only</option>
                    <option value="entities">elements / conditions / geometries</option>
                  </select></label>
                  <label class="edit-field"><span>from</span><input type="number" id="renumber-start" class="edit-num" value="1" min="1" step="1"></label>
                  <button type="button" class="edit-apply" data-op="renumber" title="Compact ids into a gapless run — each entity kind numbered independently, as Kratos does">${ic("check")}</button>
                </div>
              </div>
              <div class="edit-form collapsed">
                <button type="button" class="edit-form-title"><span class="sb-chevron"></span>${ic("check")}<span>Tie hanging nodes</span></button>
                <div class="edit-form-row">
                  <label class="edit-field"><span>variables</span><input type="text" id="hang-vars" class="edit-text" value="DISPLACEMENT" title="Dof variables to tie. A vector (DISPLACEMENT, VELOCITY, …) is expanded to its X/Y(/Z) components; a scalar (TEMPERATURE, PRESSURE) is tied as is" spellcheck="false"></label>
                  <button type="button" class="edit-apply" data-op="addHangingNodeConstraints" title="Find the nodes that sit in the middle of a coarse hexahedron or quadrilateral edge/face (an octree, a refined patch) and tie each to its masters with a linear constraint — a linear field is reproduced exactly">${ic("check")}</button>
                </div>
              </div>
              <div class="edit-form collapsed">
                <button type="button" class="edit-form-title"><span class="sb-chevron"></span>${ic("partition")}<span>Partition</span></button>
                <div class="edit-form-row">
                  <label class="edit-field"><span>parts</span><input type="number" id="partition-nparts" class="edit-num" value="2" min="1" step="1"></label>
                  <label class="edit-field"><span>method</span><select id="partition-method" class="edit-sel edit-sel-mid">
                    <option value="sfc" selected>curve</option>
                    <option value="kahip">KaHIP</option>
                  </select></label>
                  <label class="edit-check"><input type="checkbox" id="partition-createparts"><span>as SubModelParts</span></label>
                  <button type="button" class="edit-apply edit-apply-mmg" data-op="partition" title="Split the mesh into parts: a Hilbert curve (balanced by cell count) or KaHIP (minimizes the edge cut between parts)" data-run-title="Split the mesh into balanced parts"><span class="apply-play">${ic("play")}</span><span class="apply-stop">${ic("stop")}</span></button>
                </div>
                <div class="edit-progress hidden" id="partition-progress">
                  <div class="edit-progress-track"><div class="edit-progress-bar"></div></div>
                  <div class="edit-progress-msg"></div>
                </div>
              </div>
              <div class="edit-form collapsed">
                <button type="button" class="edit-form-title"><span class="sb-chevron"></span>${ic("partition")}<span>Segment surface patches</span></button>
                <div class="edit-form-row">
                  <label class="edit-field"><span>feature °</span><input type="number" id="segment-angle" class="edit-num" value="30" min="0" max="180" step="1"></label>
                  <label class="edit-field"><span>method</span><select id="segment-method" class="edit-sel edit-sel-mid">
                    <option value="angle" selected>region growing</option>
                    <option value="primitive">by primitive</option>
                  </select></label>
                  <label class="edit-field"><span>min cells</span><input type="number" id="segment-mincells" class="edit-num" value="1" min="1" step="1"></label>
                  <label class="edit-field"><span>in part</span><select id="segment-part" class="edit-sel edit-sel-mid"><option value="">whole surface</option></select></label>
                  <label class="edit-check"><input type="checkbox" id="segment-createparts"><span>as SubModelParts</span></label>
                  <button type="button" class="edit-apply edit-apply-mmg" data-op="segment" title="Label the smooth patches of a surface mesh (SEGMENT_PATCH), bounded by feature edges; a volume mesh must be reduced to its skin first" data-run-title="Label the surface patches"><span class="apply-play">${ic("play")}</span><span class="apply-stop">${ic("stop")}</span></button>
                </div>
                <div class="edit-progress hidden" id="segment-progress">
                  <div class="edit-progress-track"><div class="edit-progress-bar"></div></div>
                  <div class="edit-progress-msg"></div>
                </div>
              </div>
              <div class="edit-form collapsed">
                <button type="button" class="edit-form-title"><span class="sb-chevron"></span>${ic("partition")}<span>Refine patches</span></button>
                <div class="edit-form-row">
                  <label class="edit-field"><span>tolerance</span><input type="number" id="refinepatches-tolerance" class="edit-num" value="0.001" min="0" step="any"></label>
                  <label class="edit-field"><span>iterations</span><input type="number" id="refinepatches-iterations" class="edit-num" value="10" min="0" step="1"></label>
                  <label class="edit-check"><input type="checkbox" id="refinepatches-split" checked><span>split</span></label>
                  <label class="edit-check"><input type="checkbox" id="refinepatches-merge" checked><span>merge</span></label>
                  <label class="edit-check"><input type="checkbox" id="refinepatches-createparts"><span>as SubModelParts</span></label>
                  <button type="button" class="edit-apply edit-apply-mmg" data-op="refinePatches" title="Move patch boundaries, split freeform patches and merge neighbours until a plane, sphere, cylinder, cone or torus explains each patch — needs the SEGMENT_PATCH labels of a Segment step" data-run-title="Refine the surface patches"><span class="apply-play">${ic("play")}</span><span class="apply-stop">${ic("stop")}</span></button>
                </div>
                <div class="edit-progress hidden" id="refinepatches-progress">
                  <div class="edit-progress-track"><div class="edit-progress-bar"></div></div>
                  <div class="edit-progress-msg"></div>
                </div>
              </div>
            </div>
          </div>
          <div class="sb-subsection collapsed" data-subsection="selection">
            <button type="button" class="sb-subsection-header" aria-expanded="false"><span class="sb-chevron"></span>${ic("catSelection")}<span>Selection &amp; combination</span></button>
            <div class="sb-subsection-body">
              <div class="edit-form collapsed" id="selreg-form">
                <button type="button" class="edit-form-title"><span class="sb-chevron"></span>${ic("fieldThreshold")}<span>Select region</span></button>
                <div class="edit-form-row">
                  <label class="edit-field edit-field-grow" title="Name of the new top-level SubModelPart that receives the selection."><span>name</span><input type="text" id="selreg-name" class="edit-text" placeholder="Region"></label>
                </div>
                <div class="edit-form-row">
                  <label class="edit-field" title="Select cells (default) or points."><span>of</span><select id="selreg-kind" class="edit-sel edit-sel-mid"><option value="cell" selected>cells</option><option value="point">points</option></select></label>
                  <label class="edit-field" title="How a cell reduces its nodes for the box, plane and sphere tests."><span>test</span><select id="selreg-mode" class="edit-sel edit-sel-mid"><option value="all" selected>all nodes</option><option value="any">any node</option><option value="centroid">centroid</option></select></label>
                </div>
                <div class="edit-form-row">
                  <label class="edit-field edit-field-grow" title="xmin, ymin, zmin, xmax, ymax, zmax"><span>box</span><input type="text" id="selreg-box" class="edit-text" placeholder="0,0,0,1,1,1"></label>
                </div>
                <div class="edit-form-row">
                  <label class="edit-field edit-field-grow" title="px, py, pz, nx, ny, nz — keeps what lies on the normal side of the plane."><span>plane</span><input type="text" id="selreg-plane" class="edit-text" placeholder="0,0,0, 0,0,1"></label>
                </div>
                <div class="edit-form-row">
                  <label class="edit-field edit-field-grow" title="cx, cy, cz, radius"><span>sphere</span><input type="text" id="selreg-sphere" class="edit-text" placeholder="0,0,0,1"></label>
                </div>
                <div class="edit-form-row">
                  <label class="edit-field edit-field-grow" title="x, y, z — grow a patch of facets from the one nearest this point, across dihedral angles up to the limit. A surface mesh."><span>grow from</span><input type="text" id="selreg-seed" class="edit-text" placeholder="x,y,z"></label>
                  <label class="edit-field" title="Largest dihedral angle (degrees) the growth crosses. Blank = 30."><span>angle</span><input type="number" id="selreg-angle" class="edit-num" min="0" step="any" placeholder="30"></label>
                </div>
                <div class="edit-form-row">
                  <label class="edit-field" title="The k-th connected component (0 = first)."><span>component</span><input type="number" id="selreg-comp" class="edit-num" min="0" step="1" placeholder="off"></label>
                  <button type="button" class="edit-apply edit-apply-mmg" data-op="selectRegion" title="Select into a new SubModelPart" data-run-title="Select the region"><span class="apply-play">${ic("play")}</span><span class="apply-stop">${ic("stop")}</span></button>
                </div>
                <div class="edit-progress hidden" id="selreg-progress">
                  <div class="edit-progress-track"><div class="edit-progress-bar"></div></div>
                  <div class="edit-progress-msg"></div>
                </div>
              </div>
              <div class="edit-form collapsed">
                <button type="button" class="edit-form-title"><span class="sb-chevron"></span>${ic("crop")}<span>Crop</span></button>
                <div class="edit-form-row">
                  <label class="edit-field"><span>by</span><select id="crop-kind" class="edit-sel edit-sel-mid">
                    <option value="bbox" selected>box</option>
                    <option value="plane">plane</option>
                  </select></label>
                  <label class="edit-field"><span>keep</span><select id="crop-mode" class="edit-sel edit-sel-mid">
                    <option value="all" selected>all nodes in</option>
                    <option value="any">any node in</option>
                    <option value="cut" title="Keeps every element the box or plane touches, with the loads and supports on it, and puts the cut faces in the SubModelPart Cut. Linear elements.">cut out, cut faces as a part</option>
                  </select></label>
                </div>
                <div class="edit-form-row" id="crop-bbox-row">
                  <span class="edit-row-label">min</span>
                  <input type="number" id="crop-lo-x" class="edit-num" value="0" step="0.1">
                  <input type="number" id="crop-lo-y" class="edit-num" value="0" step="0.1">
                  <input type="number" id="crop-lo-z" class="edit-num" value="0" step="0.1">
                </div>
                <div class="edit-form-row" id="crop-bbox-row2">
                  <span class="edit-row-label">max</span>
                  <input type="number" id="crop-hi-x" class="edit-num" value="1" step="0.1">
                  <input type="number" id="crop-hi-y" class="edit-num" value="1" step="0.1">
                  <input type="number" id="crop-hi-z" class="edit-num" value="1" step="0.1">
                </div>
                <div class="edit-form-row hidden" id="crop-plane-row">
                  <span class="edit-row-label">point</span>
                  <input type="number" id="crop-point-x" class="edit-num" value="0" step="0.1">
                  <input type="number" id="crop-point-y" class="edit-num" value="0" step="0.1">
                  <input type="number" id="crop-point-z" class="edit-num" value="0" step="0.1">
                </div>
                <div class="edit-form-row hidden" id="crop-plane-row2">
                  <span class="edit-row-label">normal</span>
                  <input type="number" id="crop-normal-x" class="edit-num" value="1" step="0.1">
                  <input type="number" id="crop-normal-y" class="edit-num" value="0" step="0.1">
                  <input type="number" id="crop-normal-z" class="edit-num" value="0" step="0.1">
                </div>
                <div class="edit-form-row">
                  <button type="button" class="edit-apply" data-op="crop" title="Keep only the cells inside the box/plane">${ic("check")}</button>
                </div>
              </div>
              <div class="edit-form collapsed">
                <button type="button" class="edit-form-title"><span class="sb-chevron"></span>${ic("mergeMesh")}<span>Merge mesh…</span></button>
                <div class="edit-form-row">
                  <label class="edit-field edit-field-grow"><span>files</span><input type="text" id="merge-path" class="edit-text" placeholder="Choose one or more files…" readonly></label>
                  <button type="button" id="merge-browse" class="panel-icon-btn" title="Choose the mesh file(s) to merge in">${ic("open")}</button>
                </div>
                <div class="edit-form-row">
                  <label class="edit-check"><input type="checkbox" id="merge-weld"><span>weld coincident nodes</span></label>
                  <label class="edit-field"><span>tol</span><input type="number" id="merge-tolerance" class="edit-num" value="0.000001" step="0.000001"></label>
                </div>
                <div class="edit-form-row">
                  <label class="edit-field edit-field-grow"><span>name</span><input type="text" id="merge-name" class="edit-text" placeholder="MergedMesh"></label>
                  <button type="button" class="edit-apply edit-apply-mmg" data-op="mergeMesh" title="Merge in the chosen file" data-run-title="Merge in the chosen file"><span class="apply-play">${ic("play")}</span><span class="apply-stop">${ic("stop")}</span></button>
                </div>
                <div class="edit-progress hidden" id="mergeMesh-progress">
                  <div class="edit-progress-track"><div class="edit-progress-bar"></div></div>
                  <div class="edit-progress-msg"></div>
                </div>
              </div>
              <div class="edit-form collapsed">
                <button type="button" class="edit-form-title"><span class="sb-chevron"></span>${ic("mergeMesh")}<span>Reassemble partitions…</span></button>
                <div class="edit-form-row">
                  <label class="edit-field edit-field-grow"><span>files</span><input type="text" id="mpart-path" class="edit-text" placeholder="Choose the other partition files…" readonly></label>
                  <button type="button" id="mpart-browse" class="panel-icon-btn" title="Choose the other partitions of the open mesh">${ic("open")}</button>
                </div>
                <div class="edit-form-row">
                  <button type="button" class="edit-apply edit-apply-mmg" data-op="mergePartitions" title="Reassemble the partitions by global node and entity id" data-run-title="Reassemble the partitions by global node and entity id"><span class="apply-play">${ic("play")}</span><span class="apply-stop">${ic("stop")}</span></button>
                </div>
                <div class="edit-progress hidden" id="mergePartitions-progress">
                  <div class="edit-progress-track"><div class="edit-progress-bar"></div></div>
                  <div class="edit-progress-msg"></div>
                </div>
              </div>
            </div>
          </div>
          <div class="sb-subsection collapsed" data-subsection="fields">
            <button type="button" class="sb-subsection-header" aria-expanded="false"><span class="sb-chevron"></span>${ic("catFields")}<span>Fields</span></button>
            <div class="sb-subsection-body">
              <div class="edit-form collapsed">
                <button type="button" class="edit-form-title"><span class="sb-chevron"></span>${ic("fieldCalc")}<span>Field calculator</span></button>
                <div class="edit-form-row">
                  <label class="edit-field"><span>at</span><select id="calc-location" class="edit-sel edit-sel-mid">
                    <option value="Nodal" selected>nodes</option>
                    <option value="Elemental">elements</option>
                    <option value="Conditional">conditions</option>
                  </select></label>
                  <label class="edit-field edit-field-grow"><span>output</span><input type="text" id="calc-output" class="edit-text" placeholder="SPEED"></label>
                </div>
                <div class="edit-form-row">
                  <label class="edit-expr-field edit-field-grow" title="Variables: x,y,z plus every existing field at the chosen location (a vector field's components as NAME_X/NAME_Y/NAME_Z). Functions: min max clamp abs sqrt sin cos tan exp log pow floor ceil round; constants pi e.">
                    <span>=</span>
                    <input type="text" id="calc-expr" class="edit-expr-input" placeholder="sqrt(VELOCITY_X^2+VELOCITY_Y^2)" spellcheck="false">
                  </label>
                  <button type="button" class="edit-apply" data-op="fieldCalc" title="Compute the output field">${ic("check")}</button>
                </div>
                <div class="edit-form-row">
                  <label class="edit-field edit-field-grow" title="Optional unit check. name=unit for a field or x,y,z, name=value unit for a constant, separated by commas. Inputs are converted to SI and adding different kinds of quantity is refused."><span>units</span><input type="text" id="calc-units" class="edit-text" placeholder="VON_MISES_STRESS=Pa, yield=250 MPa" spellcheck="false"></label>
                </div>
                <div class="edit-expr-error hidden" id="calc-expr-error"></div>
              </div>
              <div class="edit-form collapsed">
                <button type="button" class="edit-form-title"><span class="sb-chevron"></span>${ic("average")}<span>Average field</span></button>
                <div class="edit-form-row">
                  <label class="edit-field edit-field-grow"><span>field</span><input type="text" id="avg-variable" class="edit-text" placeholder="TEMPERATURE"></label>
                </div>
                <div class="edit-form-row">
                  <label class="edit-field"><span>direction</span><select id="avg-direction" class="edit-sel edit-sel-grow">
                    <option value="nodalToElemental" selected>nodal → elemental</option>
                    <option value="elementalToNodal">elemental → nodal</option>
                  </select></label>
                </div>
                <div class="edit-form-row">
                  <label class="edit-field"><span>on</span><select id="avg-target" class="edit-sel edit-sel-mid">
                    <option value="Elements" selected>Elements</option>
                    <option value="Conditions">Conditions</option>
                  </select></label>
                  <button type="button" class="edit-apply" data-op="averageField" title="Average the field to the other location">${ic("check")}</button>
                </div>
              </div>
              <div class="edit-form collapsed" id="fm-form">
                <button type="button" class="edit-form-title"><span class="sb-chevron"></span>${ic("edit")}<span>Manage fields</span></button>
                <div class="edit-form-row">
                  <label class="edit-field edit-field-grow"><span>field</span><select id="fm-field" class="edit-sel edit-sel-grow"></select></label>
                </div>
                <div class="edit-form-row">
                  <label class="edit-field edit-field-grow" title="Letters, digits and underscores; the mesh writers emit the name verbatim."><span>new name</span><input type="text" id="fm-newname" class="edit-text" placeholder="TEMPERATURE_OLD"></label>
                  <button type="button" class="edit-apply" data-op="renameField" title="Rename the selected field (a global reduction reading it follows the new name)">${ic("check")}</button>
                </div>
                <div class="edit-form-row">
                  <label class="edit-check" title="Only relevant when the new name is already taken at that location."><input type="checkbox" id="fm-overwrite"><span>overwrite if taken</span></label>
                </div>
                <div class="edit-form-row">
                  <button type="button" class="edit-apply" data-op="dropFields" title="Remove the selected field from the mesh">${ic("close")}<span>Drop</span></button>
                  <button type="button" class="edit-apply" data-op="keepFields" title="Remove every OTHER field at this location">${ic("check")}<span>Keep only</span></button>
                </div>
              </div>
              <div class="edit-form collapsed" id="cond-form">
                <button type="button" class="edit-form-title"><span class="sb-chevron"></span>${ic("fieldCalc")}<span>Condition field</span></button>
                <div class="edit-form-row">
                  <label class="edit-field edit-field-grow"><span>field</span><select id="cond-field" class="edit-sel edit-sel-grow"></select></label>
                </div>
                <div class="edit-form-row">
                  <label class="edit-field edit-field-grow" title="clamp: min(max(x, lo), hi). normalize: affine map of the field's own range onto [lo, hi]. standardize: zero mean, unit standard deviation (statistics over the finite values)."><span>mode</span><select id="cond-mode" class="edit-sel edit-sel-grow">
                    <option value="normalize" selected>normalize</option>
                    <option value="clamp">clamp</option>
                    <option value="standardize">standardize</option>
                  </select></label>
                </div>
                <div class="edit-form-row">
                  <label class="edit-field" id="cond-lo-field"><span>lo</span><input type="number" id="cond-lo" class="edit-num edit-num-wide" value="0" step="any"></label>
                  <label class="edit-field" id="cond-hi-field"><span>hi</span><input type="number" id="cond-hi" class="edit-num edit-num-wide" value="1" step="any"></label>
                </div>
                <div class="edit-form-row">
                  <label class="edit-field edit-field-grow" title="component: each column on its own statistics. magnitude: statistics over each row's length, whole rows rescaled so direction is kept (a scalar always uses component)."><span>scope</span><select id="cond-scope" class="edit-sel edit-sel-grow">
                    <option value="component" selected>component</option>
                    <option value="magnitude">magnitude</option>
                  </select></label>
                </div>
                <div class="edit-form-row">
                  <label class="edit-field edit-field-grow" title="What a non-finite value does. ignore leaves it and excludes it from the statistics; replace writes the value beside it; fail refuses the operation."><span>NaN</span><select id="cond-nan" class="edit-sel edit-sel-grow">
                    <option value="ignore" selected>ignore</option>
                    <option value="replace">replace</option>
                    <option value="fail">fail</option>
                  </select></label>
                  <label class="edit-field" id="cond-nanvalue-field"><span>with</span><input type="number" id="cond-nanvalue" class="edit-num edit-num-wide" value="0" step="any"></label>
                </div>
                <div class="edit-form-row">
                  <label class="edit-field edit-field-grow" title="Blank overwrites the field in place; a name keeps the original and writes the result beside it."><span>output</span><input type="text" id="cond-output" class="edit-text" placeholder="in place"></label>
                  <button type="button" class="edit-apply" data-op="conditionField" title="Condition the field's values">${ic("check")}</button>
                </div>
              </div>
              <div class="edit-form collapsed" id="cvt-form">
                <button type="button" class="edit-form-title"><span class="sb-chevron"></span>${ic("fieldCalc")}<span>Kinematic pressure → Pa</span></button>
                <div class="edit-form-row">
                  <label class="edit-field edit-field-grow" title="Only a field whose recorded dimensions are m²/s² (an OpenFOAM kinematic pressure) converts. Kratos PRESSURE, or a field with no recorded dimensions, is refused."><span>field</span><select id="cvt-field" class="edit-sel edit-sel-grow"></select></label>
                </div>
                <div class="edit-form-row">
                  <label class="edit-field" title="Reference density in kg/m³. Required unless a density field is picked; never inferred."><span>ρ kg/m³</span><input type="number" id="cvt-density" class="edit-num edit-num-wide" value="1" min="0" step="any"></label>
                  <label class="edit-field edit-field-grow" title="A scalar field to take the density from, per entity — used instead of the constant above. Must be the same entity kind; a density field with known, non-density dimensions is refused."><span>ρ field</span><select id="cvt-density-field" class="edit-sel edit-sel-grow"></select></label>
                  <label class="edit-field edit-field-grow" title="Gauge vs absolute is only a label — the conversion cannot know the reference pressure."><span>reference</span><select id="cvt-reference" class="edit-sel edit-sel-grow">
                    <option value="" selected>not stated</option>
                    <option value="gauge">gauge</option>
                    <option value="absolute">absolute</option>
                  </select></label>
                </div>
                <div class="edit-form-row">
                  <label class="edit-field edit-field-grow" title="Blank writes &lt;field&gt;_Pa. The original field is always kept."><span>output</span><input type="text" id="cvt-output" class="edit-text" placeholder="&lt;field&gt;_Pa"></label>
                  <button type="button" class="edit-apply" data-op="convertFieldUnits" title="Write the field in Pa (values × density)">${ic("check")}</button>
                </div>
              </div>
              <div class="edit-form collapsed">
                <button type="button" class="edit-form-title"><span class="sb-chevron"></span>${ic("fieldCalc")}<span>Field gradient</span></button>
                <div class="edit-form-row">
                  <label class="edit-field edit-field-grow"><span>field</span><select id="grad-variable" class="edit-sel edit-sel-grow"></select></label>
                </div>
                <div class="edit-form-row">
                  <label class="edit-field"><span>operator</span><select id="grad-operator" class="edit-sel edit-sel-mid">
                    <option value="gradient" selected>gradient</option>
                    <option value="divergence">divergence</option>
                    <option value="curl">curl</option>
                    <option value="vorticity_magnitude">vorticity_magnitude</option>
                    <option value="q_criterion">q_criterion</option>
                    <option value="lambda2">lambda2</option>
                    <option value="strain_rate">strain_rate</option>
                    <option value="green_lagrange">green_lagrange</option>
                    <option value="helicity">helicity</option>
                  </select></label>
                  <label class="edit-field edit-field-grow"><span>output</span><input type="text" id="grad-output" class="edit-text" placeholder="auto"></label>
                </div>
                <div class="edit-form-row">
                  <label class="edit-field" title="Green-Gauss integrates over the cell's own faces and is exact for a linear field on any cell. Least-squares fits over the node-sharing neighbours and is smoother on an irregular mesh."><span>method</span><select id="grad-method" class="edit-sel edit-sel-grow">
                    <option value="green-gauss" selected>green-gauss</option>
                    <option value="least-squares">least-squares</option>
                  </select></label>
                  <button type="button" class="edit-apply edit-apply-mmg" data-op="fieldGradient" title="Differentiate the nodal field" data-run-title="Differentiate the nodal field"><span class="apply-play">${ic("play")}</span><span class="apply-stop">${ic("stop")}</span></button>
                </div>
                <div class="edit-progress hidden" id="grad-progress">
                  <div class="edit-progress-track"><div class="edit-progress-bar"></div></div>
                  <div class="edit-progress-msg"></div>
                </div>
              </div>
              <div class="edit-form collapsed" id="hessian-form">
                <button type="button" class="edit-form-title"><span class="sb-chevron"></span>${ic("fieldHessian")}<span>Field Hessian</span></button>
                <div class="edit-form-row">
                  <label class="edit-field edit-field-grow"><span>field</span><select id="hess-variable" class="edit-sel edit-sel-grow"></select></label>
                </div>
                <div class="edit-form-row">
                  <label class="edit-field edit-field-grow" title="The Hessian is defined for a SCALAR field, and is the flattened row-major 3x3 second-derivative matrix (9 components). A field that is at most linear has an exactly zero Hessian everywhere."><span>output</span><input type="text" id="hess-output" class="edit-text" placeholder="auto"></label>
                </div>
                <div class="edit-form-row">
                  <label class="edit-field" title="Forwarded to BOTH internal gradient passes — the Hessian is a composition of two gradients, so this is an approximate curvature estimate on an irregular mesh."><span>method</span><select id="hess-method" class="edit-sel edit-sel-grow">
                    <option value="green-gauss" selected>green-gauss</option>
                    <option value="least-squares">least-squares</option>
                  </select></label>
                  <button type="button" class="edit-apply edit-apply-mmg" data-op="fieldHessian" title="Differentiate the nodal field twice" data-run-title="Differentiate the nodal field twice"><span class="apply-play">${ic("play")}</span><span class="apply-stop">${ic("stop")}</span></button>
                </div>
                <div class="edit-progress hidden" id="hess-progress">
                  <div class="edit-progress-track"><div class="edit-progress-bar"></div></div>
                  <div class="edit-progress-msg"></div>
                </div>
              </div>
              <div class="edit-form collapsed" id="curv-form">
                <button type="button" class="edit-form-title"><span class="sb-chevron"></span>${ic("fieldHessian")}<span>Surface curvature</span></button>
                <div class="edit-form-row">
                  <label class="edit-check" title="Mean curvature H: 1/R on a sphere of radius R. The SIGN follows the winding — a surface wound inside-out reads -1/R."><input type="checkbox" id="curv-mean" checked><span>mean</span></label>
                  <label class="edit-check" title="Gaussian curvature K: 1/R² on a sphere. Independent of the winding."><input type="checkbox" id="curv-gauss" checked><span>Gaussian</span></label>
                  <label class="edit-check" title="The two principal curvatures k1 ≥ k2, written as two scalar fields."><input type="checkbox" id="curv-principal"><span>principal</span></label>
                  <label class="edit-check" title="Also write the per-node dual area the curvatures were divided by."><input type="checkbox" id="curv-area"><span>area</span></label>
                </div>
                <div class="edit-form-row">
                  <label class="edit-field edit-field-grow" title="mixed-voronoi is exact for a well-shaped triangulation; barycentric is more forgiving of obtuse triangles."><span>dual area</span><select id="curv-dual" class="edit-sel edit-sel-grow">
                    <option value="mixed-voronoi" selected>mixed-voronoi</option>
                    <option value="barycentric">barycentric</option>
                  </select></label>
                </div>
                <div class="edit-form-row">
                  <label class="edit-check" title="Boundary nodes of an open surface have no curvature and are left as gaps unless this is on."><input type="checkbox" id="curv-boundary"><span>compute boundary nodes</span></label>
                </div>
                <div class="edit-form-row">
                  <label class="edit-field edit-field-grow" title="Fields are named <prefix>_MEAN, _GAUSSIAN, _AREA, _K1 and _K2. They are ordinary nodal fields: colour by them in the Field panel, or use them in a remesh size formula."><span>prefix</span><input type="text" id="curv-prefix" class="edit-text" placeholder="CURVATURE"></label>
                  <button type="button" class="edit-apply edit-apply-mmg" data-op="curvature" title="Measure the surface curvature (a surface mesh only)" data-run-title="Measure the surface curvature"><span class="apply-play">${ic("play")}</span><span class="apply-stop">${ic("stop")}</span></button>
                </div>
                <div class="edit-progress hidden" id="curv-progress">
                  <div class="edit-progress-track"><div class="edit-progress-bar"></div></div>
                  <div class="edit-progress-msg"></div>
                </div>
              </div>
              <div class="edit-form collapsed" id="thick-form">
                <button type="button" class="edit-form-title"><span class="sb-chevron"></span>${ic("meshSize")}<span>Wall thickness</span></button>
                <div class="edit-form-row">
                  <label class="edit-field edit-field-grow" title="Inward measures the wall (a ray through the surface), outward the clearance to the next surface. Auto chooses from the orientation."><span>direction</span><select id="thick-dir" class="edit-sel edit-sel-grow">
                    <option value="auto" selected>auto</option>
                    <option value="inward">inward (thickness)</option>
                    <option value="outward">outward (clearance)</option>
                  </select></label>
                </div>
                <div class="edit-form-row">
                  <label class="edit-field" title="The longest ray. Blank = the bounding-box diagonal."><span>max</span><input type="number" id="thick-max" class="edit-num" min="0" step="any" placeholder="auto"></label>
                  <label class="edit-field" title="Count the facets thinner than this in the result message."><span>below</span><input type="number" id="thick-below" class="edit-num" min="0" step="any" placeholder="off"></label>
                </div>
                <div class="edit-form-row">
                  <label class="edit-field edit-field-grow" title="Ray (default): the distance along the normal. Sphere: the largest sphere inside the wall. Cone: the nearest hit among rays inside a cone. meshio++ 20.0.0."><span>method</span><select id="thick-method" class="edit-sel edit-sel-grow"><option value="ray" selected>ray</option><option value="sphere">sphere</option><option value="cone">cone</option></select></label>
                  <label class="edit-field" title="Cone half-angle in degrees (method cone). Blank = the kernel default."><span>cone°</span><input type="number" id="thick-cone" class="edit-num" min="0" step="any" placeholder="auto"></label>
                </div>
                <div class="edit-form-row">
                  <label class="edit-field" title="Cast the rays both ways, either face of a triangle counting."><span>two-sided</span><input type="checkbox" id="thick-two"></label>
                  <label class="edit-field" title="Step over triangles more edge-on to the ray than this many degrees. Blank = off."><span>edge-on°</span><input type="number" id="thick-edge" class="edit-num" min="0" step="any" placeholder="off"></label>
                </div>
                <div class="edit-form-row">
                  <label class="edit-field edit-field-grow" title="A per-facet field (Elemental for Elements, Conditional for Conditions). A ray that reaches nothing leaves a gap, not a zero. Colour by it in the Field panel."><span>field</span><input type="text" id="thick-out" class="edit-text" placeholder="THICKNESS"></label>
                  <button type="button" class="edit-apply edit-apply-mmg" data-op="thickness" title="Measure the wall thickness of a surface mesh" data-run-title="Measure the wall thickness"><span class="apply-play">${ic("play")}</span><span class="apply-stop">${ic("stop")}</span></button>
                </div>
                <div class="edit-progress hidden" id="thick-progress">
                  <div class="edit-progress-track"><div class="edit-progress-bar"></div></div>
                  <div class="edit-progress-msg"></div>
                </div>
              </div>
${FORMS_181.map((f) => form181Html(f, ic(f.icon as never), ic("play"), ic("stop"))).join("\n")}
              <div class="edit-form collapsed" id="errest-form">
                <button type="button" class="edit-form-title"><span class="sb-chevron"></span>${ic("estimateError")}<span>Error estimate</span></button>
                <div class="edit-form-row">
                  <label class="edit-field edit-field-grow"><span>field</span><select id="errest-variable" class="edit-sel edit-sel-grow"></select></label>
                </div>
                <div class="edit-form-row">
                  <label class="edit-field" title="How to turn the indicator into a 0/1 &quot;refine me&quot; flag, attached as a second Elemental field. absolute thresholds the indicator; fraction marks that share of cells, worst first; dorfler marks the smallest set holding that share of the total error."><span>marking</span><select id="errest-marking" class="edit-sel edit-sel-mid">
                    <option value="none" selected>none</option>
                    <option value="absolute">absolute</option>
                    <option value="fraction">fraction</option>
                    <option value="dorfler">dorfler</option>
                  </select></label>
                  <label class="edit-field" id="errest-value-field" title="A threshold for absolute; a fraction in (0, 1] for fraction and dorfler."><span>value</span><input type="number" id="errest-value" class="edit-num" value="0.5" step="0.05" min="0"></label>
                </div>
                <div class="edit-form-row">
                  <label class="edit-field edit-field-grow" title="Zienkiewicz-Zhu: sqrt(measure * sum((recovered - raw gradient)^2)) per cell. A field the mesh represents exactly — anything linear — has zero error, so a near-zero result means the mesh already resolves the solution."><span>output</span><input type="text" id="errest-output" class="edit-text" placeholder="auto"></label>
                  <button type="button" class="edit-apply edit-apply-mmg" data-op="estimateError" title="Estimate the approximation error of the nodal field" data-run-title="Estimate the approximation error of the nodal field"><span class="apply-play">${ic("play")}</span><span class="apply-stop">${ic("stop")}</span></button>
                </div>
                <div class="edit-progress hidden" id="errest-progress">
                  <div class="edit-progress-track"><div class="edit-progress-bar"></div></div>
                  <div class="edit-progress-msg"></div>
                </div>
              </div>
              <div class="edit-form collapsed" id="sdf-form">
                <button type="button" class="edit-form-title"><span class="sb-chevron"></span>${ic("sdf")}<span>Distance to surface…</span></button>
                <div class="edit-form-row">
                  <label class="edit-field edit-field-grow"><span>surface file</span><input type="text" id="sdf-path" class="edit-text" placeholder="Choose a surface mesh…" readonly></label>
                  <button type="button" id="sdf-browse" class="panel-icon-btn" title="Choose the surface mesh to measure distance to">${ic("open")}</button>
                </div>
                <div class="edit-form-row">
                  <label class="edit-field edit-field-grow" title="Or measure distance to a SubModelPart already in THIS mesh — e.g. an existing skin/boundary group — or to the mesh's own exterior skin (the surface Advanced ▸ Export skin… writes; needs volume cells) instead of an external file. Picking one here clears the file above, and vice versa."><span>or SubModelPart / skin</span><select id="sdf-part" class="edit-sel edit-sel-grow"><option value="">— none —</option></select></label>
                </div>
                <div class="edit-form-row">
                  <label class="edit-field" title="pseudonormal is the fast angle-weighted inside test; winding is the robust generalized winding number, slower but tolerant of small holes; none returns unsigned distance. The surface must be CLOSED for the sign to mean anything."><span>sign</span><select id="sdf-sign" class="edit-sel edit-sel-mid">
                    <option value="pseudonormal" selected>pseudonormal</option>
                    <option value="winding">winding</option>
                    <option value="none">unsigned</option>
                  </select></label>
                  <label class="edit-field" title="Compute exact values only within this distance of the surface, clamping beyond it. 0 = no band."><span>band</span><input type="number" id="sdf-band" class="edit-num" value="0" min="0" step="0.1"></label>
                </div>
                <div class="edit-form-row">
                  <label class="edit-field edit-field-grow" title="Negative is inside. Feed this field to the Level-set split (MMG) operation to cut the mesh along the surface."><span>output</span><input type="text" id="sdf-output" class="edit-text" placeholder="SDF_DISTANCE"></label>
                  <button type="button" class="edit-apply edit-apply-mmg" data-op="sdfDistance" title="Measure the signed distance from every node to the surface" data-run-title="Measure the signed distance from every node to the surface"><span class="apply-play">${ic("play")}</span><span class="apply-stop">${ic("stop")}</span></button>
                </div>
                <div class="edit-progress hidden" id="sdf-progress">
                  <div class="edit-progress-track"><div class="edit-progress-bar"></div></div>
                  <div class="edit-progress-msg"></div>
                </div>
              </div>
              <div class="edit-form collapsed" id="cmp-form">
                <button type="button" class="edit-form-title"><span class="sb-chevron"></span>${ic("transferField")}<span>Compare with another mesh…</span></button>
                <div class="edit-form-row">
                  <label class="edit-field edit-field-grow"><span>other mesh</span><input type="text" id="cmp-path" class="edit-text" placeholder="Choose the mesh to compare with…" readonly></label>
                  <button type="button" id="cmp-browse" class="panel-icon-btn" title="Choose the mesh whose field is compared with this one's">${ic("open")}</button>
                </div>
                <div class="edit-form-row">
                  <label class="edit-field edit-field-grow"><span>field</span><select id="cmp-field" class="edit-sel edit-sel-grow"></select></label>
                </div>
                <div class="edit-form-row">
                  <label class="edit-field edit-field-grow" title="Blank when the other mesh calls the field the same."><span>its name</span><input type="text" id="cmp-source" class="edit-text" placeholder="same"></label>
                </div>
                <div class="edit-form-row">
                  <label class="edit-field edit-field-grow" title="by id: the SAME entity id read from the other file — needs a shared id space (a re-run, an edit). spatial: the other mesh's NODAL field is point-sampled at this mesh's nodes, for a different discretization of the same domain; a node outside it is a gap, never 0. This is sampling, not the mass-preserving Transfer fields."><span>match</span><select id="cmp-corr" class="edit-sel edit-sel-grow">
                    <option value="id" selected>by id</option>
                    <option value="spatial">spatial (nodal)</option>
                  </select></label>
                </div>
                <div class="edit-form-row">
                  <label class="edit-field" title="Rows with |a−b| ≤ atol + rtol·|b| count as equal."><span>atol</span><input type="number" id="cmp-atol" class="edit-num edit-num-wide" value="0" min="0" step="any"></label>
                  <label class="edit-field"><span>rtol</span><input type="number" id="cmp-rtol" class="edit-num edit-num-wide" value="0" min="0" step="any"></label>
                </div>
                <div class="edit-form-row">
                  <label class="edit-field edit-field-grow" title="Writes <name>_DIFF (signed a−b), <name>_ABS (norm of the difference) and <name>_REL (relative; a gap where the other value is 0). Blank uses the field's own name."><span>output</span><input type="text" id="cmp-output" class="edit-text" placeholder="field name"></label>
                  <button type="button" class="edit-apply edit-apply-mmg" data-op="compareField" title="Compare the field with the other mesh's and write the difference fields" data-run-title="Compare the field with the other mesh's"><span class="apply-play">${ic("play")}</span><span class="apply-stop">${ic("stop")}</span></button>
                </div>
                <div class="edit-progress hidden" id="cmp-progress">
                  <div class="edit-progress-track"><div class="edit-progress-bar"></div></div>
                  <div class="edit-progress-msg"></div>
                </div>
              </div>
              <div class="edit-form collapsed" id="xfer-form">
                <button type="button" class="edit-form-title"><span class="sb-chevron"></span>${ic("transferField")}<span>Transfer fields…</span></button>
                <div class="edit-form-row">
                  <label class="edit-field edit-field-grow"><span>source</span><input type="text" id="xfer-path" class="edit-text" placeholder="Choose the mesh to take fields from…" readonly></label>
                  <button type="button" id="xfer-browse" class="panel-icon-btn" title="Choose the mesh whose fields are transferred onto this one">${ic("open")}</button>
                </div>
                <div class="edit-form-row">
                  <label class="edit-field edit-field-grow" title="Comma-separated. Leave empty to transfer every field the source carries."><span>fields</span><input type="text" id="xfer-arrays" class="edit-text" placeholder="all"></label>
                </div>
                <div class="edit-form-row">
                  <label class="edit-field edit-field-grow" title="Value for places the source mesh does not cover. Empty leaves them without a value."><span>fill</span><input type="number" id="xfer-fill" class="edit-num edit-num-wide" placeholder="none" step="any"></label>
                  <label class="edit-field" title="range keeps each value as the average over the covered part (temperature, pressure). total keeps the overlap-weighted integral without dividing out uncovered area (sources, mass)."><span>preserve</span><select id="xfer-preserve" class="edit-sel edit-sel-grow">
                    <option value="range" selected>range</option>
                    <option value="total">total</option>
                  </select></label>
                </div>
                <div class="edit-form-row">
                  <label class="edit-field" title="Conservative: each value is the average of the source over the part it covers. Nodal data is transferred by a cell round trip, so it is SMOOTHED rather than resampled."><span>on clash</span><select id="xfer-conflict" class="edit-sel edit-sel-grow">
                    <option value="overwrite" selected>overwrite</option>
                    <option value="suffix">suffix</option>
                    <option value="error">error</option>
                  </select></label>
                  <button type="button" class="edit-apply edit-apply-mmg" data-op="transferField" title="Transfer the source mesh's fields onto this one" data-run-title="Transfer the source mesh's fields onto this one"><span class="apply-play">${ic("play")}</span><span class="apply-stop">${ic("stop")}</span></button>
                </div>
                <div class="edit-progress hidden" id="xfer-progress">
                  <div class="edit-progress-track"><div class="edit-progress-bar"></div></div>
                  <div class="edit-progress-msg"></div>
                </div>
              </div>
            </div>
          </div>
          <div class="sb-subsection collapsed" data-subsection="spheres">
            <button type="button" class="sb-subsection-header" aria-expanded="false"><span class="sb-chevron"></span>${ic("catSpheres")}<span>Sphere elements</span></button>
            <div class="sb-subsection-body">
              <div class="edit-form collapsed" id="radius-form">
                <button type="button" class="edit-form-title"><span class="sb-chevron"></span>${ic("spheres")}<span>Set element radius</span></button>
                <div class="edit-form-row">
                  <label class="edit-field"><span>mode</span><select id="radius-mode" class="edit-sel edit-sel-mid">
                    <option value="absolute" selected>set to</option>
                    <option value="multiply">scale ×</option>
                  </select></label>
                  <label class="edit-field"><span>value</span><input type="number" id="radius-value" class="edit-num edit-num-wide" value="1" step="0.1" min="0"></label>
                  <button type="button" class="edit-apply" data-op="setElementRadius" title="Set the RADIUS of the sphere (one-node) elements">${ic("check")}</button>
                </div>
                <div class="edit-form-row">
                  <label class="edit-field" title="Limit the change to one SubModelPart and its subtree"><span>part</span><select id="radius-target" class="edit-sel edit-sel-grow"></select></label>
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>
      <!-- Advanced: the read-only / diagnostic sections, folded behind one
           collapsed group so the sidebar's top level holds only what EDITS the
           model (the split rule CAD-Preview's sidebar uses). Each child keeps
           its own chevron; the count badge is kept truthful by
           webview/sidebar.ts's setupAdvancedGroupCount. -->
      <section class="sb-section sb-group collapsed" id="advanced-group" data-section="advanced">
        <div id="advanced-header" class="sb-section-header panel-header">
          <button type="button" class="panel-chevron" aria-expanded="false" title="Expand section">${glyph("chevronDown")}</button>
          <span class="panel-icon" aria-hidden="true">${glyph("layers")}</span>
          <span id="advanced-title" class="panel-title">Advanced</span>
          <span id="advanced-count" class="ui-num" title="Sections available for this document"></span>
        </div>
        <div id="advanced-body" class="sb-section-body">
          <div class="advanced-subhead">Analysis</div>
          <details><summary>Mesh analysis and region tools</summary><div id="analysis-tools"></div></details>
          <section class="sb-section" data-section="information">
            ${sectionHeader("info", "Information")}
            <div class="sb-section-body"><div id="stats"></div></div>
          </section>
        </div>
      </section>
    </aside>`;

// ---- The document skeleton ---------------------------------------------------

/**
 * A nonce for the CSP's `script-src` and the `<script>` tag that must match it.
 * Lives here rather than in the providers so the two cannot drift, and so the
 * skeleton below is self-contained.
 */
export function getNonce(): string {
  const chars =
    "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789";
  let text = "";
  for (let i = 0; i < 32; i++) {
    text += chars.charAt(Math.floor(Math.random() * chars.length));
  }
  return text;
}

/**
 * Everything the skeleton needs, as already-resolved strings.
 *
 * Deliberately NOT a `vscode.Webview`: this module is vscode-free (the webview
 * bundle and the screenshot harness both import from it), and a structural
 * `{ asWebviewUri }` would buy nothing, since resolving a media file still needs
 * `vscode.Uri.joinPath` at the call site. `previewHtml.ts` does that resolution.
 */
export interface PreviewHtmlOptions {
  /** VS Code display language (`es`, `qps-ploc`…); absent or unknown = English. */
  locale?: string;
  plotLibraryUri?: string;
  plotStyleUri?: string;
  /** `media/webview.js`, as a webview-safe URI. */
  scriptUri: string;
  /** `media/design-system.css` — must be linked BEFORE styleUri. */
  designSystemUri: string;
  /** `media/style.css`, as a webview-safe URI. */
  styleUri: string;
  /** `webview.cspSource`. */
  cspSource: string;
  /** From `getNonce()`; appears in both the CSP and the `<script>` tag. */
  nonce: string;
  /** Browser-tab title, the only difference between the two providers. */
  title: string;
  /** The persisted scene theme, as `data-theme`. */
  theme: string;
  /**
   * Start with the chrome visible and no mesh, instead of behind the loading
   * overlay. An attribute rather than a message: a host round-trip would flash
   * the spinner first, and a new message case would touch both providers'
   * switches for the benefit of a launcher that loads nothing.
   */
  startEmpty?: boolean;
  /**
   * The renderer backend the webview should boot (roadmap item 12). Absent =
   * vtk.js. `"vtkwasm"` widens the CSP by exactly `'wasm-unsafe-eval'` and
   * `connect-src <cspSource>` (see buildCsp) and needs `vtkWasmBaseUri`.
   */
  renderer?: "vtkjs" | "vtkwasm";
  /** `media/vtk-wasm/` as a webview-safe URI (VTK-wasm only). */
  vtkWasmBaseUri?: string;
  /** `media/mdpa-core/` as a webview URI; absent = the webview stays on pure TypeScript. */
  mdpaCoreBaseUri?: string;
  /** Show the ribbon (`kratos.preview.ribbon`). Absent/false = off: no attribute. */
  ribbon?: boolean;
  /** `kratos.preview.ribbonCommands`: "full" puts every command on the bar. Absent = essential. */
  ribbonCommands?: "essential" | "full";
  /** Why the host already fell back to vtk.js (a fallback reason id), shown by the webview. */
  rendererFallback?: string;
}

/**
 * The preview's Content-Security-Policy.
 *
 * vtk.js needs nothing beyond the base policy. VTK-wasm needs exactly two
 * additions, established in a real VS Code 1.138/1.139 webview
 * (doc/vtk-wasm-migration.md, gate G1.5): `'wasm-unsafe-eval'` so WebAssembly
 * may compile at all (it does NOT permit JavaScript eval/new Function — the
 * glue is rewritten so it needs neither), and `connect-src <cspSource>` so the
 * glue can fetch its own `.wasm`. `'unsafe-eval'` never appears, and
 * connect-src is never widened to blob: or the network.
 */
export function buildCsp(o: { cspSource: string; nonce: string; renderer?: "vtkjs" | "vtkwasm" }): string {
  // Every renderer gets both: the Rust core (media/mdpa-core/) is fetched and
  // compiled in the webview too. Still no 'unsafe-eval', and connect-src is
  // never widened beyond the webview's own source.
  return [
    `default-src 'none'`,
    `img-src ${o.cspSource} https: data: blob:`,
    `style-src ${o.cspSource} 'unsafe-inline'`,
    `script-src 'nonce-${o.nonce}' 'wasm-unsafe-eval'`,
    `worker-src blob:`,
    `child-src blob:`,
    `connect-src ${o.cspSource}`,
  ].join("; ");
}

/**
 * The full `<html>` document for a mesh preview — the one skeleton behind the
 * MDPA provider, the VTK provider and the standalone empty panel.
 *
 * The `#app` wrapper ships hidden and `LOADING_HTML` covers the viewport until
 * the webview's `hideLoading()` runs, which normally happens on the first
 * `model` / `vtkFrame` / `error` message. `startEmpty` is the exception: with no
 * file there is no such message, so the flag tells `webview/main.ts` to unhide
 * immediately (see its `dataset.startEmpty` check).
 */
export function buildPreviewHtml(o: PreviewHtmlOptions): string {
  const csp = buildCsp(o);

  const startEmptyAttr = o.startEmpty ? ` data-start-empty="1"` : "";
  const rendererAttr =
    (o.renderer === "vtkwasm" ? ` data-renderer="vtkwasm" data-vtk-wasm-base="${o.vtkWasmBaseUri ?? ""}"` : "") +
    (o.rendererFallback ? ` data-renderer-fallback="${o.rendererFallback}"` : "");
  const coreAttr = o.mdpaCoreBaseUri ? ` data-mdpa-core-base="${o.mdpaCoreBaseUri}"` : "";
  const ribbonAttr = o.ribbon ? ` data-ribbon="1"${o.ribbonCommands === "full" ? ` data-ribbon-commands="full"` : ""}` : "";
  const emptyHint = o.startEmpty ? EMPTY_HINT_HTML : "";

  const localeAttr = o.locale && o.locale.toLowerCase() !== "en" ? ` data-locale="${o.locale.replace(/[^A-Za-z0-9_-]/g, "")}"` : "";
  const doc = /* html */ `<!DOCTYPE html>
<html lang="${o.locale ? o.locale.replace(/[^A-Za-z0-9_-]/g, "") : "en"}">
<head>
  <meta charset="UTF-8" />
  <meta http-equiv="Content-Security-Policy" content="${csp}" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <link href="${o.designSystemUri}" rel="stylesheet" />
   <link href="${o.styleUri}" rel="stylesheet" />
   ${o.plotStyleUri ? `<link href="${o.plotStyleUri}" rel="stylesheet" />` : ""}
  <title>${o.title}</title>
</head>
<body data-theme="${o.theme}"${localeAttr}${startEmptyAttr}${rendererAttr}${coreAttr}${ribbonAttr}>
  ${LOADING_HTML}
  <div id="app" style="display:none">
    ${MENUBAR_HTML}
    ${RIBBON_HTML}
    <div id="main">
    ${SIDEBAR_HTML}
    <div id="sidebar-resizer" role="separator" aria-orientation="vertical" tabindex="0" title="Drag or press ArrowLeft/ArrowRight to resize the sidebar"></div>
    <div id="viewport">
      <div id="vtk-sub">
      <div id="cut-panel" class="hidden">${CUT_PANEL_HTML}
      </div>
      <div id="toolbar">${TOOLBAR_HTML}
      </div>
      ${VIEW_MENU_HTML}
      ${ADVANCED_MENU_HTML}
      <div id="find-bar">
        <select id="find-type" aria-label="Entity type">
          <option>Node</option>
          <option>Element</option>
          <option>Condition</option>
          <option>Geometry</option>
        </select>
        <input id="find-id" type="number" min="1" placeholder="ID" aria-label="Find entity by ID" />
        <button id="find-go">Go</button>
        <button id="find-label" title="Locate it and label it">Label</button>
        <button id="find-close" title="Close">${ic("close")}</button>
        <span id="find-status"></span>
      </div>
      <div id="label-bar"><label for="label-source">Label by</label>
        <select id="label-source" aria-label="Label by">
          <option value="id">Id</option>
          <option value="propertyId">Properties id</option>
          <option value="smp">SubModelPart</option>
          <option value="field">Active field</option>
        </select>
      </div>
      <div id="render-root"></div>${emptyHint}
      </div>
      ${PLOT_PANE_HTML}
    </div>
    </div>
    ${COMMANDLINE_HTML}
    ${STATUSBAR_HTML}
  </div>
  <script nonce="${o.nonce}" id="preview-main" src="${o.scriptUri}" data-plot-library="${o.plotLibraryUri??""}"></script>
</body>
</html>`;
  // Localise the body only (the head carries the CSP and URIs).
  const bodyAt = doc.indexOf("<body");
  return doc.slice(0, bodyAt) + localizeHtml(doc.slice(bodyAt), pickCatalogue(o.locale));
}

/**
 * The standalone panel's "nothing loaded yet" overlay. Emitted only under
 * `startEmpty`, so a real preview never carries it — there is no state in which
 * a file-backed panel should show it, and leaving it out entirely is cheaper
 * than a class the webview would have to remember to remove.
 */
const EMPTY_HINT_HTML = `
      <div id="empty-hint">
        <div class="empty-hint-title">No mesh loaded</div>
        <p>Open a mesh to explore it here.</p>
        <button type="button" id="empty-hint-open">${ic("open")}<span>Open Mesh File…</span></button>
        <p class="empty-hint-note">Also in the <strong>File</strong> menu, top left.</p>
      </div>`;

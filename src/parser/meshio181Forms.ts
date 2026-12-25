/**
 * The sidebar forms of the meshio++ 18.1.0 in-place operations, as DATA.
 *
 * Zero imports, so both the chrome (`webviewChrome.ts`, which writes the markup)
 * and the webview (`webview/meshMod.ts`, which reads the inputs back into an
 * `applyOp` message) share one description and cannot drift. The keys are the
 * ones `meshio181.ts`'s `SPECS` validates; a drift guard in `meshio181.test.ts`
 * checks every key here is one the spec reads.
 *
 * Field kinds: `num` / `int` (a number, blank = omitted), `bool` (a checkbox,
 * sent only when ticked unless `defaultOn`), `text` (a string, blank = omitted;
 * comma-separated lists and vectors are text), `enum` (a select).
 */

export type Form181Kind = "num" | "int" | "bool" | "text" | "enum";

export interface Form181Field {
  key: string;
  label: string;
  kind: Form181Kind;
  title: string;
  placeholder?: string;
  options?: readonly string[];
  /** Bool only: a checkbox that starts ticked and posts `false` when cleared. */
  defaultOn?: boolean;
  /** The form refuses to post while this is blank. */
  required?: boolean;
}

export interface Form181 {
  op: string;
  title: string;
  icon: string;
  hint: string;
  fields: Form181Field[];
}

export const FORMS_181: Form181[] = [
  {
    op: "untangle", title: "Untangle", icon: "smooth",
    hint: "Moves nodes until every tetrahedron / hexahedron corner has a positive volume. Connectivity, ids and fields are kept.",
    fields: [
      { key: "fixBoundary", label: "fix boundary", kind: "bool", title: "Keep the boundary nodes where they are.", defaultOn: true },
      { key: "frozenPart", label: "frozen part", kind: "text", title: "SubModelPart whose nodes are held fixed.", placeholder: "none" },
      { key: "rings", label: "rings", kind: "int", title: "Rings of neighbouring cells optimised around each inverted one.", placeholder: "auto" },
      { key: "maxSweeps", label: "sweeps", kind: "int", title: "Most sweeps over the nodes.", placeholder: "auto" },
      { key: "smooth", label: "smooth", kind: "bool", title: "Smooth the quality once the mesh is untangled.", defaultOn: true },
    ],
  },
  {
    op: "morph", title: "Morph", icon: "scale",
    hint: "The boundary follows a nodal displacement field; the interior follows harmonically with Jacobian-based stiffening.",
    fields: [
      { key: "variable", label: "field", kind: "text", title: "Nodal vector field (2 or 3 components) holding the displacement.", placeholder: "DISPLACEMENT", required: true },
      { key: "fixBoundary", label: "boundary follows", kind: "bool", title: "The boundary nodes are the constrained ones. Clear it and name a part to drive only that.", defaultOn: true },
      { key: "constrainedPart", label: "constrained part", kind: "text", title: "Extra SubModelPart whose nodes follow the displacement.", placeholder: "none" },
      { key: "steps", label: "steps", kind: "int", title: "Apply the displacement in this many increments.", placeholder: "1" },
      { key: "stiffening", label: "stiffening", kind: "num", title: "Jacobian-based stiffening exponent.", placeholder: "auto" },
      { key: "allowInverted", label: "allow inverted", kind: "bool", title: "Return the result even when cells invert (it is reported either way)." },
    ],
  },
  {
    op: "registerRigid", title: "Register (rigid ICP)", icon: "translate",
    hint: "Lays this mesh onto another file by iterative closest points and applies the rotation and translation. Vector and tensor fields turn with the mesh.",
    fields: [
      { key: "path", label: "target file", kind: "text", title: "The mesh to register onto (a surface, or a point cloud).", placeholder: "scan.stl", required: true },
      { key: "method", label: "method", kind: "enum", title: "point_to_plane needs the target to carry normals.", options: ["point_to_point", "point_to_plane"] },
      { key: "maxIterations", label: "iterations", kind: "int", title: "Most ICP iterations.", placeholder: "auto" },
      { key: "maxDistance", label: "max pair distance", kind: "num", title: "Pairs farther apart than this are ignored.", placeholder: "none" },
      { key: "part", label: "move only part", kind: "text", title: "Register and move only the nodes of this SubModelPart (fields are then left alone).", placeholder: "whole mesh" },
      { key: "autoInit", label: "auto start", kind: "bool", title: "Start from the best of 24 principal-frame candidates instead of the identity (meshio++ 20.0.0). Use it when the two meshes are far apart or turned." },
      { key: "symmetricCheck", label: "symmetry check", kind: "bool", title: "Warn when the mesh is nearly symmetric, so the registration may be ambiguous." },
      { key: "adaptiveTrim", label: "trim pairs ×median", kind: "num", title: "Drop pairs farther apart than this multiple of the median pair distance (0 keeps all).", placeholder: "off" },
    ],
  },
  {
    op: "geodesicDistance", title: "Geodesic distance", icon: "measure",
    hint: "Heat-method distance along a triangle surface to the source nodes. A node no source reaches is a gap, not a zero.",
    fields: [
      { key: "sourceNodes", label: "source node ids", kind: "text", title: "Comma-separated node ids.", placeholder: "1, 2" },
      { key: "sourcePart", label: "source part", kind: "text", title: "A SubModelPart whose nodes are all sources.", placeholder: "none" },
      { key: "output", label: "field", kind: "text", title: "Nodal field name.", placeholder: "GEODESIC_DISTANCE" },
    ],
  },
  {
    op: "deformFfd", title: "Lattice morph (FFD)", icon: "scale",
    hint: "A control lattice spans the mesh (or one SubModelPart); moving control points bends the nodes smoothly. Ids, fields and parts are kept (meshio++ 21.0.0).",
    fields: [
      { key: "grid", label: "lattice", kind: "text", title: "Control points along x y z.", placeholder: "2 2 2" },
      { key: "moves", label: "moves", kind: "text", title: "Rows i j k dx dy dz, separated by ; (indices start at 0).", placeholder: "1 0 0 0 0 0.1", required: true },
      { key: "part", label: "part", kind: "text", title: "Move only the nodes of this SubModelPart.", placeholder: "whole mesh" },
      { key: "onInversion", label: "if cells invert", kind: "enum", title: "Warn and apply, or refuse.", options: ["warn", "refuse"] },
    ],
  },
  {
    op: "deformRbf", title: "Point morph (RBF)", icon: "scale",
    hint: "Radial-basis-function morphing: move control points or whole SubModelParts and hold others fixed; every other node follows smoothly (meshio++ 21.0.0).",
    fields: [
      { key: "movedParts", label: "moved parts", kind: "text", title: "Rows part dx dy dz, separated by ;.", placeholder: "Flap 0 0 0.05" },
      { key: "fixedParts", label: "fixed parts", kind: "text", title: "SubModelParts held still.", placeholder: "Inlet Outlet" },
      { key: "controls", label: "points", kind: "text", title: "Free control points as rows x y z dx dy dz, separated by ;.", placeholder: "none" },
      { key: "kernel", label: "kernel", kind: "enum", title: "tps: global and smooth. wendland_c2: local, needs a radius.", options: ["tps", "wendland_c2"] },
      { key: "radius", label: "radius", kind: "num", title: "Support radius of wendland_c2, in mesh units.", placeholder: "wendland only" },
      { key: "onInversion", label: "if cells invert", kind: "enum", title: "Warn and apply, or refuse.", options: ["warn", "refuse"] },
    ],
  },
  {
    op: "geodesicVoronoi", title: "Geodesic regions", icon: "partition",
    hint: "Splits a triangle surface into the regions closest to each seed node along the surface; writes GEODESIC_REGION and one SubModelPart per seed (meshio++ 21.0.0).",
    fields: [
      { key: "seeds", label: "seed nodes", kind: "text", title: "Two or more node ids.", placeholder: "1 250", required: true },
      { key: "createParts", label: "make parts", kind: "bool", title: "Create a SubModelPart per region.", defaultOn: true },
    ],
  },
  {
    op: "fvmQuality", title: "FVM face quality", icon: "catFields",
    hint: "Writes non-orthogonality, face skewness and neighbour volume ratio of every volume element as Elemental fields, to colour by in the Field panel.",
    fields: [],
  },
  {
    op: "denoiseSurface", title: "Denoise surface", icon: "smooth",
    hint: "Removes scan noise from a triangle or quad surface while keeping sharp features (bilateral normal filtering, meshio++ 21.0.0). Connectivity, ids and fields are unchanged.",
    fields: [
      { key: "normalIterations", label: "normal passes", kind: "int", title: "Smoothing passes on the face normals.", placeholder: "5" },
      { key: "vertexIterations", label: "vertex passes", kind: "int", title: "Passes that move the nodes to match the normals.", placeholder: "10" },
      { key: "sigmaNormal", label: "feature sigma", kind: "num", title: "Larger values smooth across sharper edges.", placeholder: "0.35" },
      { key: "fixBoundary", label: "fix boundary", kind: "bool", title: "Hold the open boundary in place.", defaultOn: true },
    ],
  },
  {
    op: "smoothField", title: "Smooth field", icon: "fieldCalc",
    hint: "Mesh-aware smoothing of a Nodal scalar or vector field over a given length; the geometry is unchanged (meshio++ 21.0.0).",
    fields: [
      { key: "variable", label: "field", kind: "text", title: "Nodal field to smooth.", placeholder: "PRESSURE" },
      { key: "length", label: "length", kind: "num", title: "Smoothing length in mesh units.", placeholder: "0.1" },
      { key: "output", label: "into", kind: "text", title: "Result field name; blank writes <field>_SMOOTH.", placeholder: "<field>_SMOOTH" },
    ],
  },
  {
    op: "subdivideSurface", title: "Subdivide surface", icon: "refine",
    hint: "Loop (triangles) or Catmull-Clark (polygons to quads) subdivision with sharp edges and boundaries kept (meshio++ 21.0.0). Surface meshes only; new node and cell ids are assigned.",
    fields: [
      { key: "scheme", label: "scheme", kind: "enum", title: "Loop needs triangles.", options: ["loop", "catmull_clark"] },
      { key: "levels", label: "levels", kind: "int", title: "Subdivision levels.", placeholder: "1" },
      { key: "creaseAngle", label: "crease angle", kind: "num", title: "Edges sharper than this angle (degrees) stay sharp.", placeholder: "off" },
      { key: "preserveBoundary", label: "keep boundary", kind: "bool", title: "Keep the open boundary as is.", defaultOn: true },
    ],
  },
  {
    op: "computeNormals", title: "Point normals", icon: "normals",
    hint: "Unit normals at the nodes of a surface (triangles or quads), as a Nodal vector field. They follow the cell winding, so a flipped element shows up as an inward normal.",
    fields: [
      { key: "weight", label: "weighting", kind: "enum", title: "How the incident cells average into a node.", options: ["angle", "area"] },
      { key: "output", label: "field", kind: "text", title: "Nodal field name.", placeholder: "NORMAL" },
    ],
  },
  {
    op: "laplacianEigenmodes", title: "Surface eigenmodes", icon: "fieldHessian",
    hint: "The lowest Laplace-Beltrami eigenmodes of a triangle surface, one nodal field per mode (mode 0 is the constant).",
    fields: [
      { key: "numModes", label: "modes", kind: "int", title: "Number of modes.", placeholder: "6" },
      { key: "output", label: "field prefix", kind: "text", title: "Fields are named <prefix>_0, <prefix>_1, …", placeholder: "LAPLACE_MODE" },
    ],
  },
  {
    op: "convertCoordinates", title: "Cylindrical / spherical components", icon: "rotate",
    hint: "Writes the coordinates and the vector (3) or tensor (9) fields in the local basis of each point, as new fields; the originals are kept.",
    fields: [
      { key: "arrays", label: "fields", kind: "text", title: "Comma-separated nodal vector or tensor fields.", placeholder: "VELOCITY", required: true },
      { key: "system", label: "system", kind: "enum", title: "Coordinate system.", options: ["cylindrical", "spherical"] },
      { key: "axis", label: "axis", kind: "text", title: "Axis direction, three numbers.", placeholder: "0, 0, 1" },
      { key: "origin", label: "origin", kind: "text", title: "A point on the axis, three numbers.", placeholder: "0, 0, 0" },
      { key: "inverse", label: "back to Cartesian", kind: "bool", title: "Treat the fields as local components and convert them to Cartesian." },
    ],
  },
  {
    op: "prepareMetric", title: "Prepare MMG metric", icon: "remesh",
    hint: "Intersects metric fields (6 components in 3-D, 3 in 2-D), normalises them to a vertex budget, clamps the sizes and grades them. Feed the result to Sweep, mirror and layers ▸ adapt.",
    fields: [
      { key: "arrays", label: "metric fields", kind: "text", title: "Comma-separated nodal metric fields.", placeholder: "METRIC_A, METRIC_B", required: true },
      { key: "targetVertices", label: "target vertices", kind: "num", title: "Normalise the metric to about this many vertices.", placeholder: "none" },
      { key: "hmin", label: "hmin", kind: "num", title: "Smallest edge length.", placeholder: "none" },
      { key: "hmax", label: "hmax", kind: "num", title: "Largest edge length.", placeholder: "none" },
      { key: "gradation", label: "gradation", kind: "num", title: "Largest size ratio between neighbours.", placeholder: "none" },
      { key: "output", label: "field", kind: "text", title: "Output field name.", placeholder: "METRIC" },
    ],
  },
  {
    op: "flipNormals", title: "Flip normals", icon: "normals",
    hint: "Reverses the winding of every surface cell, or of one SubModelPart's cells. No point moves; ids, fields and parts are kept (meshio++ 20.0.0).",
    fields: [
      { key: "part", label: "only part", kind: "text", title: "A SubModelPart whose surface cells are flipped.", placeholder: "whole mesh" },
    ],
  },
  {
    op: "removeIslands", title: "Remove islands", icon: "crop",
    hint: "Deletes the small disconnected pieces of a scan: components whose diagonal, area or cell count is below a threshold (meshio++ 20.0.0). Tick dry run to count without changing anything.",
    fields: [
      { key: "minDiagonal", label: "min diagonal", kind: "num", title: "Components with a smaller bounding-box diagonal go. A fraction of the whole mesh's diagonal when 'relative' is ticked.", placeholder: "0.05" },
      { key: "minCells", label: "min cells", kind: "int", title: "Components with fewer cells go.", placeholder: "off" },
      { key: "minArea", label: "min area", kind: "num", title: "Components with a smaller area go.", placeholder: "off" },
      { key: "connectivity", label: "connected by", kind: "enum", title: "Cells touching along an edge, or at a single point.", options: ["edge", "point"] },
      { key: "relative", label: "relative", kind: "bool", title: "Thresholds are fractions of the whole mesh.", defaultOn: true },
      { key: "dryRun", label: "dry run", kind: "bool", title: "Report what would be removed and change nothing." },
    ],
  },
  {
    op: "offsetSurface", title: "Offset surface", icon: "translate",
    hint: "Moves every point along its normal so each face's plane moves by the distance (negative goes inward). Connectivity, ids and fields are unchanged (meshio++ 20.0.0).",
    fields: [
      { key: "distance", label: "distance", kind: "num", title: "Length to offset by; negative goes the other way.", placeholder: "0.1", required: true },
      { key: "smoothIterations", label: "smoothing", kind: "int", title: "Smoothing passes over the offset field.", placeholder: "auto" },
    ],
  },
  {
    op: "autoAlign", title: "Auto-align scan", icon: "rotate",
    hint: "Poses a scan from itself alone: on its largest flat face, or a cylinder on the end of its axis (meshio++ 20.0.0). Vector and tensor fields turn with the mesh.",
    fields: [
      { key: "angleTolerance", label: "angle tolerance", kind: "num", title: "Degrees within which normals count as one face.", placeholder: "auto" },
      { key: "subdivisions", label: "subdivisions", kind: "int", title: "Candidate-direction resolution.", placeholder: "auto" },
      { key: "rotateVectorData", label: "turn vector fields", kind: "bool", title: "Rotate 3- and 9-component fields with the mesh.", defaultOn: true },
    ],
  },
  {
    op: "deviation", title: "Deviation from reference", icon: "measure",
    hint: "Signed distance of each scan point from a reference surface file, or from a fitted primitive (positive outside), written as the nodal field DEVIATION with statistics in the message (meshio++ 20.0.0).",
    fields: [
      { key: "path", label: "reference file", kind: "text", title: "The reference surface (CAD tessellation or a good scan). Leave blank when giving a primitive.", placeholder: "reference.stl" },
      { key: "primitive", label: "or primitive", kind: "enum", title: "A fitted primitive instead of a file; give its ten parameters.", options: ["", "plane", "sphere", "cylinder", "cone", "torus"] },
      { key: "primitiveParams", label: "primitive params", kind: "text", title: "The ten numbers of the fit table (the fit:patch_params entries), comma-separated.", placeholder: "10 numbers" },
      { key: "tolerance", label: "tolerance", kind: "num", title: "Report the share of points within ± this.", placeholder: "off" },
      { key: "output", label: "field", kind: "text", title: "Nodal field name.", placeholder: "DEVIATION" },
    ],
  },
  {
    op: "deviationRegions", title: "Deviation regions", icon: "catSelection",
    hint: "Groups the cells beyond ± tolerance of a deviation field into connected excess / missing-material regions, each a SubModelPart named <prefix>excess_k or <prefix>missing_k (meshio++ 20.0.0).",
    fields: [
      { key: "tolerance", label: "tolerance", kind: "num", title: "Cells beyond ± this are excess or missing material.", placeholder: "0.1", required: true },
      { key: "field", label: "field", kind: "text", title: "The scalar nodal deviation field.", placeholder: "DEVIATION" },
      { key: "prefix", label: "part prefix", kind: "text", title: "SubModelPart name prefix.", placeholder: "DEV_" },
      { key: "minArea", label: "min area", kind: "num", title: "Drop regions smaller than this.", placeholder: "0" },
    ],
  },
  {
    op: "registerLandmarks", title: "Register by landmarks", icon: "translate",
    hint: "Lays picked points of this mesh onto their targets (a weighted Horn solve, at least three non-collinear pairs) and moves the whole mesh rigidly (meshio++ 20.0.0). Vector and tensor fields turn with it.",
    fields: [
      { key: "source", label: "source points", kind: "text", title: "x,y,z of each landmark on this mesh, flattened: x1,y1,z1,x2,y2,z2,…", placeholder: "9+ numbers", required: true },
      { key: "target", label: "target points", kind: "text", title: "x,y,z of the matching landmarks, in the same order.", placeholder: "9+ numbers", required: true },
      { key: "weights", label: "weights", kind: "text", title: "One weight per pair (default 1 each).", placeholder: "optional" },
    ],
  },
];

/** Element id of one input: `f181-<op>-<key>`. */
export const form181Id = (op: string, key: string): string => `f181-${op}-${key}`;

const esc = (s: string): string => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

/** The markup of one form (the caller supplies the icon markup, since `ic` lives in the chrome). */
export function form181Html(f: Form181, iconHtml: string, playHtml: string, stopHtml: string): string {
  const rows = f.fields.map((d) => {
    const id = form181Id(f.op, d.key);
    const title = ` title="${esc(d.title)}"`;
    let control: string;
    switch (d.kind) {
      case "bool": control = `<input type="checkbox" id="${id}"${d.defaultOn ? " checked" : ""}>`; break;
      case "enum": control = `<select id="${id}" class="edit-sel edit-sel-grow">${(d.options ?? []).map((o, i) => `<option value="${o}"${i === 0 ? " selected" : ""}>${o}</option>`).join("")}</select>`; break;
      case "text": control = `<input type="text" id="${id}" class="edit-text"${d.placeholder ? ` placeholder="${esc(d.placeholder)}"` : ""}>`; break;
      default: control = `<input type="number" id="${id}" class="edit-num" step="${d.kind === "int" ? "1" : "any"}"${d.kind === "int" ? ' min="0"' : ""}${d.placeholder ? ` placeholder="${esc(d.placeholder)}"` : ""}>`;
    }
    return `                <div class="edit-form-row"><label class="edit-field edit-field-grow"${title}><span>${esc(d.label)}</span>${control}</label></div>`;
  }).join("\n");
  return `              <div class="edit-form collapsed" id="${f.op}-form">
                <button type="button" class="edit-form-title"><span class="sb-chevron"></span>${iconHtml}<span>${esc(f.title)}</span></button>
                <div class="edit-form-row"><span class="edit-hint">${esc(f.hint)}</span></div>
${rows}
                <div class="edit-form-row">
                  <button type="button" class="edit-apply edit-apply-mmg" data-op="${f.op}" title="${esc(f.title)}" data-run-title="${esc(f.title)}"><span class="apply-play">${playHtml}</span><span class="apply-stop">${stopHtml}</span></button>
                </div>
                <div class="edit-progress hidden" id="${f.op}-progress">
                  <div class="edit-progress-track"><div class="edit-progress-bar"></div></div>
                  <div class="edit-progress-msg"></div>
                </div>
              </div>`;
}

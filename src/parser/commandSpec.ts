/**
 * The command registry behind the preview's bottom command line ("command
 * mode"). Pure and import-free so the webview bundle and the Node tests share
 * ONE table: every mesh operation, view toggle, panel, export and case action
 * that the toolbar/menus/sidebar can reach is nameable here.
 *
 * A command is DATA — `exec` says what to do, it never holds a closure — so
 * `commandParse.ts` turns a typed line into a `CommandAction` that a test can
 * inspect, and the webview executor (`main.ts`) is a thin switch over it.
 *
 * Parameter grammar of `params` strings (one token per parameter):
 *   name[:type][(a|b|c)][!]
 * `type` defaults to `string`; `(a|b)` makes it an enum; `!` marks it required.
 * Types: number int bool string enum vec3 ids list json ext field part block.
 * `field`/`part`/`block` are strings that only differ for completion.
 */

export type ParamType =
  | "number"
  | "int"
  | "bool"
  | "string"
  | "enum"
  | "vec3"
  | "ids"
  | "list"
  | "json"
  | "ext"
  | "field"
  | "part"
  | "block";

export interface ParamSpec {
  name: string;
  type: ParamType;
  required?: boolean;
  values?: readonly string[];
}

export type CommandCategory =
  | "operation"
  | "history"
  | "view"
  | "panel"
  | "file"
  | "help";

export type CommandExec =
  /** `{type:"applyOp", op:<name>, ...args}` — validated by the host. */
  | { kind: "op" }
  /** A plain host message. `nest` moves the listed args into one sub-object. */
  | { kind: "post"; type: string; nest?: { key: string; args: readonly string[] } }
  /** `dispatchToolbarAction(action)`; an on/off `state` arg is honoured when the
   *  action has a `.active` toggle in the DOM. */
  | { kind: "ui"; action: string }
  /** A named webview-local setter implemented by the executor in `main.ts`. */
  | { kind: "view"; fn: ViewFn }
  | { kind: "meta"; fn: "help" | "list" };

export type ViewFn =
  | "standardView"
  | "layout"
  | "clip"
  | "mirror"
  | "labels"
  | "revolve"
  | "sector"
  | "explode"
  | "timeExtrude"
  | "viewTemplate"
  | "mode"
  | "opacity"
  | "theme"
  | "find"
  | "cancel";

export interface CommandSpec {
  name: string;
  aliases?: readonly string[];
  category: CommandCategory;
  summary: string;
  params: readonly ParamSpec[];
  /** Bare tokens fill these parameters, in order (`view top`, `find Element 12`). */
  positional?: readonly string[];
  exec: CommandExec;
  /** A full, valid command line; the drift tests run it through the parser. */
  example: string;
}

/** What a parsed command asks the webview to do. */
export type CommandAction =
  | { kind: "op"; op: string; message: Record<string, unknown> }
  | { kind: "post"; message: Record<string, unknown> }
  | { kind: "ui"; action: string; state?: boolean }
  | { kind: "view"; fn: ViewFn; args: Record<string, unknown> }
  | { kind: "meta"; fn: "help" | "list"; args: Record<string, unknown> };

/** Standard views: name -> viewing direction (the keyboard shortcuts 1-6/i). */
export const STANDARD_VIEW_DIRECTIONS: Readonly<Record<string, readonly [number, number, number]>> = {
  right: [1, 0, 0],
  left: [-1, 0, 0],
  top: [0, 1, 0],
  bottom: [0, -1, 0],
  front: [0, 0, 1],
  back: [0, 0, -1],
  iso: [1, 1, 1],
};

export const LAYOUT_IDS = ["1x1", "1x2", "2x1", "2x2"] as const;

// ---- parameter DSL ----------------------------------------------------------

const PARAM_TYPES: ReadonlySet<string> = new Set<ParamType>([
  "number",
  "int",
  "bool",
  "string",
  "enum",
  "vec3",
  "ids",
  "list",
  "json",
  "ext",
  "field",
  "part",
  "block",
]);

export function parseParamDsl(dsl: string): ParamSpec[] {
  const out: ParamSpec[] = [];
  for (const tok of dsl.split(/\s+/).filter(Boolean)) {
    const m = /^([A-Za-z_][A-Za-z0-9_]*)(?::([a-z0-9]+))?(?:\(([^)]*)\))?(!)?$/.exec(tok);
    if (!m) throw new Error(`bad param token "${tok}"`);
    const [, name, typeRaw, enumRaw, bang] = m;
    const spec: ParamSpec = { name, type: "string" };
    if (enumRaw !== undefined) {
      spec.type = "enum";
      spec.values = enumRaw.split("|");
    } else if (typeRaw !== undefined) {
      if (!PARAM_TYPES.has(typeRaw)) throw new Error(`bad param type "${typeRaw}" in "${tok}"`);
      spec.type = typeRaw as ParamType;
    }
    if (bang) spec.required = true;
    out.push(spec);
  }
  return out;
}

function cmd(
  name: string,
  category: CommandCategory,
  summary: string,
  params: string,
  exec: CommandExec,
  example: string,
  extra: { positional?: readonly string[]; aliases?: readonly string[] } = {}
): CommandSpec {
  return { name, category, summary, params: parseParamDsl(params), exec, example, ...extra };
}

const op = (
  name: string,
  summary: string,
  params: string,
  example: string,
  positional?: readonly string[]
): CommandSpec => cmd(name, "operation", summary, params, { kind: "op" }, example, { positional });

const post = (
  name: string,
  category: CommandCategory,
  summary: string,
  type: string,
  params = "",
  example = name,
  extra: { positional?: readonly string[]; aliases?: readonly string[] } = {}
): CommandSpec => cmd(name, category, summary, params, { kind: "post", type }, example, extra);

const ui = (
  name: string,
  category: CommandCategory,
  summary: string,
  action: string,
  opts: { toggle?: boolean; aliases?: readonly string[] } = {}
): CommandSpec =>
  cmd(
    name,
    category,
    summary,
    opts.toggle === false ? "" : "state:enum(on|off)",
    { kind: "ui", action },
    name,
    { positional: opts.toggle === false ? undefined : ["state"], aliases: opts.aliases }
  );

const GM = "green-gauss|least-squares";
const LOC = "Nodal|Elemental|Conditional";
const MMG_TUNING = "hmin:number hmax:number hausd:number hgrad:number";

// ---- mesh operations (every OpRecord) ---------------------------------------

const OPERATIONS: CommandSpec[] = [
  // Element order and topology
  op("linearToQuadratic", "Insert mid-edge nodes (linear to quadratic elements); round=true curves the edges of round faces", "round:json", "linearToQuadratic round=true"),
  op("linearize", "Drop mid-side nodes (quadratic to linear elements)", "", "linearize"),
  op("simplexify", "Split hex/wedge/pyramid/quad cells into tetrahedra/triangles", "", "simplexify"),
  op("refine", "Subdivide cells, all of them or a selection; hexahedra, quads and wedges beside a selection are tied to it in the variables of tie; round=true keeps round faces round", "levels:int select:json tie:list round:json", "refine levels=1", ["levels"]),
  op("removeOrphanNodes", "Remove nodes referenced by no cell, part or constraint", "", "removeOrphanNodes"),
  op("mergeNodes", "Weld nodes closer than a tolerance", "tolerance:number!", "mergeNodes tolerance=1e-6", ["tolerance"]),
  op("sewBorders", "Join open borders of a surface mesh whose nodes do not match; list=true only names the pairs", "tolerance:number fixed(first|second|middle) pairs:ids list:bool", "sewBorders tolerance=0.01", ["tolerance"]),
  op("insertCrack", "Put a flat crack into a tetrahedral mesh: finer elements at the front, doubled nodes on the faces", "shape(ellipse|rectangle|straight)! center:vec3! normal:vec3! direction:vec3 a:number b:number size:number radius:number name", "insertCrack shape=ellipse center=0,0,0 normal=0,0,1 a=0.1 size=0.01"),
  op("cutOut", "Cut out the elements a box or half space touches, with their loads and supports, and put the cut faces in a SubModelPart", "kind(bbox|plane)! lo:vec3 hi:vec3 point:vec3 normal:vec3 name", "cutOut kind=bbox lo=0,0,0 hi=1,1,1 name=Cut"),
  op("collapseSlivers", "Collapse tetrahedra/triangles below fraction × the median size by their shortest edge", "fraction:number", "collapseSlivers fraction=0.05", ["fraction"]),
  op("crop", "Keep the cells inside a box or on one side of a plane", "kind(bbox|plane)! lo:vec3 hi:vec3 point:vec3 normal:vec3 mode(all|any)", "crop kind=bbox lo=0,0,0 hi=1,1,1"),
  op("renumber", "Compact ids into gapless runs", "target(all|nodes|entities) start:int", "renumber target=all"),
  op("addHangingNodeConstraints", "Tie every hanging node of a hexahedral/quad mesh to its edge or face masters (constraints)", "variables:list", "addHangingNodeConstraints variables=DISPLACEMENT_X,DISPLACEMENT_Y,DISPLACEMENT_Z"),
  op("createConstraint", "Create one linear master-slave constraint", "slave:int! masters:ids! weights:list! variable! masterVariables:list constant:number part:part", "createConstraint slave=5 masters=1,2 weights=0.5,0.5 variable=DISPLACEMENT_X"),
  op("deleteConstraint", "Delete constraints by id", "ids:ids!", "deleteConstraint ids=1,2"),
  op("reorder", "Reorder node storage (rcm, morton, hilbert)", "method(rcm|morton|hilbert)!", "reorder method=rcm", ["method"]),
  op("partition", "Attach a PARTITION_INDEX field (domain decomposition)", "nparts:int! method(sfc|kahip|auto) createParts:bool", "partition nparts=4", ["nparts"]),
  op("segment", "Label surface patches (SEGMENT_PATCH) by region growing between feature edges", "featureAngle:number normalTolerance:number curvatureTolerance:number minPatchCells:int method(angle|primitive) tolerance:number part:part createParts:bool", "segment featureAngle=30 method=angle"),
  op("refinePatches", "Refine SEGMENT_PATCH so primitives (plane, sphere, cylinder, cone, torus) explain each patch", "tolerance:number relative:bool normalWeight:number epsilon:number featureAngle:number maxIterations:int minPatchCells:int ransacSeed:int types:json allowSplit:bool allowMerge:bool createParts:bool", "refinePatches tolerance=0.001 maxIterations=10"),
  // Transforms
  op("scale", "Scale about the origin (optionally only the nodes of a SubModelPart)", "sx:number sy:number sz:number part:part", "scale sx=2 sy=2 sz=2"),
  op("translate", "Translate the mesh (optionally only the nodes of a SubModelPart)", "dx:number dy:number dz:number part:part", "translate dx=1 dy=0 dz=0"),
  op("rotate", "Rotate about an axis parallel to x, y or z", "axis(x|y|z)! angle:number cx:number cy:number cz:number part:part", "rotate axis=z angle=90", ["axis", "angle"]),
  op("applyDisplacement", "Move every node by scale times a Nodal vector field (ids, blocks and parts survive)", "variable! scale:number", "applyDisplacement variable=DISPLACEMENT scale=1", ["variable"]),
  op("limitCheck", "Compute SAFETY_FACTOR and UTILISATION from a stress tensor field and allowables", "variable! layout:json! measure(vonMises|principalMax|tresca) shear(tensor|engineering) kind(Nodal|Elemental|Conditional) allowables:json propertiesAllowables:json cap:number safetyField utilisationField", 'limitCheck variable=CAUCHY_STRESS_TENSOR layout={"xx":0,"yy":1,"zz":2,"xy":3,"yz":4,"xz":5} allowables={"Beam":250e6} cap=15', ["variable", "layout"]),
  op("plyFailure", "Per-ply max-stress / Tsai-Wu failure indices and reserve factors from a stress tensor field", "variable! layout:json! angles:list! strengths:json! shear(tensor|engineering) kind(Nodal|Elemental|Conditional) prefix", 'plyFailure variable=CAUCHY_STRESS_TENSOR layout={"xx":0,"yy":1,"zz":2,"xy":3,"yz":4,"xz":5} angles=[0,90] strengths=[{"Xt":1500000000,"Xc":1200000000,"Yt":50000000,"Yc":200000000,"S":70000000},{"Xt":1500000000,"Xc":1200000000,"Yt":50000000,"Yc":200000000,"S":70000000}]', ["variable", "layout", "angles", "strengths"]),
  op("transformField", "Re-express a vector or 3x3 tensor field in a Cartesian or cylindrical coordinate frame", "variable! frame:json! layout:json shear(tensor|engineering) kind(Nodal|Elemental|Conditional) output", 'transformField variable=CAUCHY_STRESS_TENSOR frame={"type":"cylindrical","origin":[0,0,0],"axis":[0,0,1]} layout={"xx":0,"yy":1,"zz":2,"xy":3,"yz":4,"xz":5}', ["variable", "frame"]),
  // SubModelParts
  op("deleteSubModelPart", "Delete a SubModelPart and its entities", "path:part!", "deleteSubModelPart path=Inlet", ["path"]),
  op("renameSubModelPart", "Rename a SubModelPart", "path:part! newName!", "renameSubModelPart path=Inlet newName=Inflow", ["path", "newName"]),
  op("createSubModelPart", "Create an empty SubModelPart (parentPath \"\" = top level)", "parentPath! name!", "createSubModelPart parentPath=\"\" name=Wall", ["parentPath", "name"]),
  op("moveSubModelPart", "Move a SubModelPart under another parent", "path:part! newParentPath!", "moveSubModelPart path=Inlet newParentPath=Walls"),
  op("mergeSubModelParts", "Merge one SubModelPart into another", "sourcePath:part! targetPath:part!", "mergeSubModelParts sourcePath=A targetPath=B"),
  op("regionAlgebra", "Union/intersection/difference of SubModelParts into a new one", "operation(union|intersection|difference)! inputs:list! output!", "regionAlgebra operation=union inputs=A,B output=AB"),
  op("addSubModelPartEntities", "Add entities (by id) to a SubModelPart", "path:part! kind(nodes|elements|conditions|geometries|constraints)! ids:ids! closure:bool", "addSubModelPartEntities path=Inlet kind=nodes ids=1,2,5-8"),
  op("removeSubModelPartEntities", "Remove entities (by id) from a SubModelPart", "path:part! kind(nodes|elements|conditions|geometries|constraints)! ids:ids!", "removeSubModelPartEntities path=Inlet kind=nodes ids=1,2"),
  op("createSubModelPartFromSelection", "Group entities (explicit ids or a selection seed) into a SubModelPart", "parentPath! name! elements:ids conditions:ids geometries:ids seed:json", "createSubModelPartFromSelection parentPath=\"\" name=Picked elements=1,2,3"),
  op("deleteEntities", "Delete elements/conditions/geometries by id", "elements:ids conditions:ids geometries:ids", "deleteEntities elements=1,2"),
  // Properties
  op("setProperty", "Set one Properties value", "propertyId:int! name! value:json!", "setProperty propertyId=1 name=YOUNG_MODULUS value=2.1e11"),
  op("createProperty", "Create a Properties set (optionally with one value)", "id:int name value:json", "createProperty id=5"),
  op("cloneProperty", "Copy a Properties set to a fresh id", "propertyId:int! newId:int", "cloneProperty propertyId=1", ["propertyId"]),
  op("deleteProperty", "Delete an unreferenced Properties set", "propertyId:int!", "deleteProperty propertyId=3", ["propertyId"]),
  op("assignProperty", "Point cells at a Properties id (by SubModelPart or explicit ids)", "propertyId:int! part:part kind(Elements|Conditions|Geometries) ids:ids", "assignProperty propertyId=2 part=Inlet"),
  // Fields
  op("fieldCalc", "Compute a new field from a formula", `expr! location(${LOC})! output!`, "fieldCalc expr=\"x*2+y\" location=Nodal output=F"),
  op("averageField", "Move a field between nodes and cells by averaging", "variable:field! direction(nodalToElemental|elementalToNodal)! target(Elements|Conditions) output", "averageField variable=TEMPERATURE direction=nodalToElemental"),
  op("renameField", "Rename a field", `kind(${LOC})! variable:field! newName! onConflict(error|overwrite)`, "renameField kind=Nodal variable=A newName=B"),
  op("keepFields", "Keep only the listed fields", `variables:list! kind(${LOC})`, "keepFields variables=A,B"),
  op("dropFields", "Drop the listed fields", `variables:list! kind(${LOC})`, "dropFields variables=A,B"),
  op("conditionField", "Clamp / normalize / standardize a field", `kind(${LOC})! variable:field! mode(clamp|normalize|standardize)! lo:number hi:number nanReplacement:number scope(component|magnitude) nanPolicy(ignore|replace|fail) output`, "conditionField kind=Nodal variable=T mode=clamp lo=0 hi=1"),
  op("convertFieldUnits", "Convert kinematic pressure to Pa (explicit density)", `variable:field! density:number densityField:json kind(${LOC}) output reference(gauge|absolute)`, "convertFieldUnits variable=P density=1000"),
  op("reduceField", "Record a global scalar (min/max/mean/...) of a field", `variable:field! kind(${LOC}) reduction(min|max|minAbs|maxAbs|mean|std|median|sum|count|q1|q3|iqr)! output`, "reduceField variable=T reduction=max"),
  op("writeMeshSizeFields", "Persist NODAL_H / ELEMENT_H into the mesh", "target(nodal|element|both)!", "writeMeshSizeFields target=both", ["target"]),
  op("markComponents", "Write COMPONENT_INDEX (connected bodies)", "output fragmentFraction:number", "markComponents"),
  op("fieldGradient", "Gradient / divergence / curl of a nodal field", `variable:field! operator(gradient|divergence|curl|vorticity_magnitude|q_criterion|lambda2|strain_rate|green_lagrange|helicity) method(${GM}) output`, "fieldGradient variable=T"),
  op("fieldHessian", "Hessian of a scalar nodal field", `variable:field! method(${GM}) output`, "fieldHessian variable=T"),
  op("estimateError", "Zienkiewicz-Zhu error indicator of a nodal field (or structural stressError preset)", "variable:field! preset(zz|stressError) marking(none|absolute|fraction|dorfler) markingValue:number output materials:json planeStrain:bool cornerShareThreshold:number", "estimateError variable=T marking=fraction markingValue=0.3"),
  op("sdfDistance", "Signed distance to a surface (file, SubModelPart or the mesh skin)", "path part:part skin:bool sign(pseudonormal|winding|none) band:number output", "sdfDistance part=Wall"),
  op("transferField", "Conservative field transfer from another mesh file", "path! arrays:list onConflict(error|overwrite|suffix) fill:number preserve(range|total)", "transferField path=other.vtu"),
  op("compareField", "Difference field against another mesh file", `path! variable:field! kind(${LOC})! sourceVariable correspondence(id|spatial) output atol:number rtol:number`, "compareField path=other.vtu variable=T kind=Nodal"),
  // Smoothing, quality, surface repair
  op("smooth", "Taubin / Laplacian / ODT smoothing", "method(laplacian|taubin|odt) iterations:int lambda:number mu:number fixBoundary:bool preserveFeatures:bool featureAngle:number guardInversion:bool", "smooth method=taubin iterations=10"),
  op("repairSurface", "Fix winding, fill holes, weld a surface mesh", "fixOrientation:bool orientOutward:bool fillHoles:bool splitNonManifold:bool maxHoleEdges:int weldTolerance:number fillStyle(fan|flat|curved)", "repairSurface fillHoles=true fillStyle=curved"),
  op("repairLadder", "Run the meshio++ 22.0.0 multi-round repair ladder with diagnosis", "maxRounds:int weldTolerance:number stitchTolerance:number maxHoleEdges:int maxHoleSize:number fillStyle(fan|flat|curved) resolveSelfIntersections:bool removeIslands:bool fallback(none|local|full) fallbackCellSize:number fallbackSharpEdges:bool", "repairLadder fallback=none maxHoleSize=0.1"),
  op("repairStep", "Run a single meshio++ 22.0.0 repair step", "step(splitNonManifold|fillHoles|fixCellOrientation|stitch|removeDegenerateFaces|resolveSelfIntersections|wrap) maxHoleEdges:int maxHoleSize:number fillStyle(fan|flat|curved) tolerance:number tJunctions:bool needleRatio:number capAngle:number cellSize:number local:bool", "repairStep step=fillHoles maxHoleEdges=100"),
  op("tessellate", "Split curved (quadratic) cells into linear triangles/tetrahedra", "levels:int", "tessellate levels=2"),
  op("curvature", "Surface curvature fields (mean, gaussian, principal)", "mean:bool gaussian:bool principal:bool area:bool includeBoundary:bool dualArea(mixed-voronoi|barycentric) outputPrefix", "curvature mean=true gaussian=true"),
  op("thickness", "Wall thickness (inward) or clearance (outward) per facet of a surface mesh, by ray casting", "direction(auto|inward|outward) maxDistance:number threshold:number output method(ray|sphere|cone) coneAngle:number coneRays:number twoSided:bool maxNormalDeviation:number", "thickness direction=inward threshold=0.2 method=cone"),
  op("untangle", "Move nodes until no tetrahedron / hexahedron corner is inverted (connectivity kept)", "fixBoundary:bool frozenPart:part rings:int smooth:bool maxSweeps:int", "untangle fixBoundary=true"),
  op("morph", "Morph the mesh: boundary nodes follow a displacement field, the interior follows harmonically", "variable:field! fixBoundary:bool constrainedPart:part stiffening:number steps:int allowInverted:bool tolerance:number maxIterations:int", "morph variable=DISPLACEMENT steps=2"),
  op("registerRigid", "Register the mesh rigidly onto another mesh (ICP) and apply the transform", "path! method(point_to_point|point_to_plane) maxIterations:int tolerance:number maxDistance:number part:part", "registerRigid path=scan.stl"),
  op("flipNormals", "Reverse the winding of every surface cell, or of one part's cells", "part:part", "flipNormals part=Skin"),
  op("removeIslands", "Delete small disconnected pieces of a scan below a diagonal, area or cell-count threshold", "connectivity(edge|point) minDiagonal:number minArea:number minCells:int relative:bool dryRun:bool", "removeIslands minDiagonal=0.05 dryRun=true"),
  op("offsetSurface", "Move a surface along its normals so each face's plane shifts by a distance", "distance:number! smoothIterations:int", "offsetSurface distance=0.1"),
  op("autoAlign", "Pose a scan on its largest flat face or cylinder axis", "angleTolerance:number subdivisions:int rotateVectorData:bool", "autoAlign"),
  op("deviation", "Signed deviation of every scan point from a reference file or fitted primitive, as the nodal field DEVIATION", "path primitive(plane|sphere|cylinder|cone|torus) primitiveParams:list tolerance:number bins:int maxNormalAngle:number output", "deviation path=reference.stl tolerance=0.05"),
  op("deviationRegions", "Group cells beyond a tolerance of a deviation field into excess / missing SubModelParts", "tolerance:number! field prefix minArea:number", "deviationRegions tolerance=0.1"),
  op("registerLandmarks", "Rigidly lay picked landmark points of this mesh onto their targets", "source:list! target:list! weights:list", "registerLandmarks source=0,0,0,1,0,0,0,1,0 target=1,0,0,2,0,0,1,1,0"),
  op("denoiseSurface", "Remove surface noise keeping sharp features", "method(bilateral_normal) normalIterations:int vertexIterations:int sigmaSpatial:number sigmaNormal:number fixBoundary:bool guardFoldover:bool", "denoiseSurface normalIterations=5"),
  op("smoothField", "Smooth a nodal field over a length", "variable! length:number! tolerance:number maxIterations:int output", "smoothField variable=PRESSURE length=0.1"),
  op("deformFfd", "Morph with a control lattice", "moves! grid degrees part onInversion", 'deformFfd moves="1 0 0 0 0 0.1"'),
  op("deformRbf", "Morph with radial basis functions", "movedParts fixedParts controls kernel radius:number regularization:number onInversion", 'deformRbf controls="0 0 0 0 0 0.1|1 1 1 0 0 0"'),
  op("geodesicVoronoi", "Split a surface into geodesic regions", "seeds! createParts:bool output prefix", 'geodesicVoronoi seeds="1 4"'),
  op("fvmQuality", "Write finite-volume face quality fields", "", "fvmQuality"),
  op("subdivideSurface", "Loop or Catmull-Clark subdivision of a surface", "scheme(loop|catmull_clark) levels:int creaseAngle:number preserveBoundary:bool", "subdivideSurface levels=1"),
  op("computeNormals", "Unit point normals of a surface as a nodal field", "weight(angle|area) output", "computeNormals weight=area output=N"),
  op("geodesicDistance", "Geodesic distance on a triangle surface from source nodes or a part", "sourceNodes:ids sourcePart:part timeFactor:number tolerance:number maxIterations:int output", "geodesicDistance sourceNodes=1"),
  op("laplacianEigenmodes", "Lowest Laplace-Beltrami eigenmodes of a triangle surface as nodal fields", "numModes:int tolerance:number maxIterations:int output", "laplacianEigenmodes numModes=6"),
  op("convertCoordinates", "Cylindrical / spherical components of nodal vector and tensor fields", "arrays:list! system(cylindrical|spherical) axis:vec3 origin:vec3 reference:vec3 inverse:bool recordCoordinates:bool", "convertCoordinates arrays=VELOCITY system=cylindrical axis=0,0,1"),
  op("prepareMetric", "Intersect, normalise, clamp and grade metric fields for an MMG adapt", "arrays:list! output targetVertices:number norm:number hmin:number hmax:number gradation:number maxSweeps:int", "prepareMetric arrays=METRIC_H hmin=0.01 hmax=1"),
  op("selectRegion", "Select cells or points by box, plane, sphere, data, quality, component or a grown patch into a SubModelPart", "name! kind(cell|point) mode(all|any|centroid) box:json plane:json sphere:json where:json quality:json component:int seed:json featureAngle:number normalTolerance:number", "selectRegion name=Top plane=[0,0,0,0,0,1] mode=centroid"),
  op("projectToCad", "Move CAD-tagged surface nodes onto the B-rep of a .cad.json file", "path! faceField edgeField maxDistance:number trimSamples:int movePart:part pinPart:part", "projectToCad path=part.cad.json"),
  op("shrinkwrap", "Project nodes onto a target surface (file, SubModelPart or skin)", "path part:part skin:bool offset:number blend:number maxDistance:number movePart:part pinPart:part normalWeight(angle|area) recordDistance:bool", "shrinkwrap part=Wall"),
  op("sobolevDeform", "Smooth deformation of the mesh from a displacement field", "variable:field! lengthScale:number! fixedPart:part fixBoundary:bool maxIterations:int tolerance:number", "sobolevDeform variable=DISPLACEMENT lengthScale=0.1"),
  // Meshing
  op("surfaceRemesh", "Remesh a surface into N clusters", "numClusters:int metric(isotropic|quadric|anisotropic) gradation:number maxAnisotropy:number preserveBoundary:bool", "surfaceRemesh numClusters=500"),
  op("volumeMesh", "Generate a tetrahedral volume mesh from a surface", "cellSize:number resolution paddingRelative:number warpFraction:number maxTets:int keepSurface:bool", "volumeMesh cellSize=0.1"),
  op("optimizeVolume", "Flip/relocate to improve tetrahedra quality", "maxIterations:int minImprovement:number relocate:bool flip:bool preserveBoundary:bool objective(energy|worst) maxRingSize:int", "optimizeVolume objective=worst maxIterations=5"),
  op("adaptVolume", "Adapt tetrahedra to a graded size field (collapse/split/swap/smooth)", "hmin:number hmax:number hgrad:number hausd:number hausdRelative:bool sizeArray:field curvatureSizing:bool featureAngle:number cornerAngle:number maxNormalDeviation:number preserveBoundary:bool preserveFeatures:bool qualityMetric(min_dihedral|mean_ratio|amips) qualityMin:number maxIterations:int targetMinDihedral:number collapse:bool split:bool swap:bool smooth:bool boundarySizing(input|geometry)", "adaptVolume hmin=0.1 hmax=0.5 hgrad=1.3"),
  op("adaptSurface", "Adapt a surface mesh to a graded size field (collapse/split/swap/smooth)", "hmin:number hmax:number hgrad:number hausd:number hausdRelative:bool sizeArray:field sizing(input|geometry) minAngle:number featureAngle:number cornerAngle:number maxNormalDeviation:number preserveBoundary:bool preserveFeatures:bool maxIterations:int collapse:bool split:bool swap:bool smooth:bool", "adaptSurface hmin=0.1 hmax=0.5 hgrad=1.3"),
  op("decimate", "Simplify a triangle surface or tetrahedral volume by edge collapse, keeping surviving ids, fields and parts", "ratio:number targetFaces:int maxError:number placement(optimal|midpoint|endpoint) preserveBoundary:bool preserveFeatures:bool featureAngle:number maxDeviation:number coverage:number maxFaces:int frozenPart:part mode(surface|volume)", "decimate ratio=0.5"),
  op("remesh", "MMG remesh (factor, hsiz, optimize, expr, aniso or wall)", `mode(factor|hsiz|optimize|expr|aniso|wall) firstHeight:number growth:number tangentialSize:number tangentialGrowth:number maxAspect:number factor:number hsiz:number sizeExpr sizeParts:json variable:field method(${GM}) distanceSurfacePath distanceSurfacePart:part distanceSurfaceSkin:bool frozen:json localSizes:json ${MMG_TUNING} angleDetection:number nosurf:bool noinsert:bool noswap:bool nomove:bool module(mmg3d|mmgs|mmg2d)`, "remesh mode=factor factor=0.5"),
  op("levelset", "MMG level-set split along an isovalue of a nodal field", `variable:field! isovalue:number isosurf:bool rmc:number keepMaterials:bool noSplit:json baseRefs:json ${MMG_TUNING} module(mmg3d|mmgs|mmg2d)`, "levelset variable=SDF isovalue=0.1"),
  op("mergeMesh", "Merge other mesh files into this one", "paths:list! weld:bool tolerance:number name", "mergeMesh paths=other.mdpa weld=true"),
  op("mergePartitions", "Reassemble the other ranks of a distributed run into this mesh, by global ids", "paths:list!", "mergePartitions paths=Fluid_1.mdpa,Fluid_2.mdpa"),
  op("setElementRadius", "Set or scale the sphere-element RADIUS", "value:number! mode(absolute|multiply)! target:part", "setElementRadius value=0.5 mode=absolute"),
];

// ---- history, view, panels, files, cases -------------------------------------

const HISTORY: CommandSpec[] = [
  post("undo", "history", "Undo the last operation", "opUndo"),
  post("redo", "history", "Redo the last undone operation", "opRedo"),
  post("clear", "history", "Clear the whole operation history", "opClear"),
  post("revert", "history", "Revert the history to N applied operations", "opRevertTo", "index:int!", "revert 2", { positional: ["index"] }),
  post("reapply", "history", "Re-apply the operations a timeline step skipped", "opReapply"),
  post("saveOps", "history", "Save the applied operations as a JSON recipe", "saveOps"),
  post("loadOps", "history", "Load and replay a JSON recipe", "loadOps"),
  cmd("cancel", "history", "Cancel the running operation", "", { kind: "view", fn: "cancel" }, "cancel"),
];

const VIEW: CommandSpec[] = [
  ui("reset", "view", "Frame the whole mesh", "reset", { toggle: false }),
  cmd(
    "view",
    "view",
    "Snap the camera to a standard view",
    `name:enum(${Object.keys(STANDARD_VIEW_DIRECTIONS).join("|")})!`,
    { kind: "view", fn: "standardView" },
    "view top",
    { positional: ["name"] }
  ),
  cmd("layout", "view", "Split the viewport into 1, 2 or 4 panes", `id:enum(${LAYOUT_IDS.join("|")})!`, { kind: "view", fn: "layout" }, "layout 1x2", { positional: ["id"] }),
  ui("wireframe", "view", "Wireframe display", "wireframe"),
  ui("edges", "view", "Draw cell edges", "edges"),
  ui("grid", "view", "Cube axes grid", "grid"),
  ui("nodeIds", "view", "Node id labels", "nodeIds", { aliases: ["nodeids"] }),
  ui("elementIds", "view", "Element id labels at the cell centroids", "elementIds", { aliases: ["elementids"] }),
  ui("conditionIds", "view", "Condition id labels at the cell centroids", "conditionIds", { aliases: ["conditionids"] }),
  ui("lod", "view", "Level-of-detail surface preview", "lod"),
  ui("editConstraints", "view", "Create and inspect multi-point constraints (MPC)", "editConstraints", { toggle: false, aliases: ["mpc"] }),
  ui("constraintLinks", "view", "Draw slave→master links of the multi-point constraints", "constraintLinks"),
  ui("flatParts", "view", "Flat SubModelPart list in the outline", "flatParts"),
  ui("ortho", "view", "Parallel (orthographic) projection", "parallelProjection", { aliases: ["parallelProjection"] }),
  ui("pan", "view", "Pan mode for the left mouse button", "pan"),
  cmd(
    "clip",
    "view",
    "Clip plane of the focused pane",
    "state:enum(on|off) axis:enum(x|y|z|free) pos:number normal:vec3 flip:bool",
    { kind: "view", fn: "clip" },
    "clip on axis=x pos=0.5",
    { positional: ["state"] }
  ),
  cmd(
    "labels",
    "view",
    "Label nodes, elements or conditions by id, Properties id, SubModelPart or the active field",
    "target:enum(node|element|condition) source:enum(id|propertyId|smp|field) state:enum(on|off)",
    { kind: "view", fn: "labels" },
    "labels target=element source=id",
    { positional: ["target", "source"] }
  ),
  cmd(
    "mirror",
    "view",
    "View-only mirror of the mesh about an axis-aligned plane (nothing is written)",
    "state:enum(on|off) axis:enum(x|y|z) side:enum(min|max) at:number",
    { kind: "view", fn: "mirror" },
    "mirror axis=x side=min",
    { positional: ["state"] }
  ),
  cmd(
    "revolve",
    "view",
    "View-only revolve of a 2D axisymmetric result about the x or y axis (nothing is written)",
    "state:enum(on|off) axis:enum(x|y) start:number sweep:number layers:int",
    { kind: "view", fn: "revolve" },
    "revolve axis=y sweep=360 layers=36",
    { positional: ["state"] }
  ),
  cmd(
    "sector",
    "view",
    "View-only repeat of a cyclic-symmetry sector about the x, y or z axis (nothing is written)",
    "state:enum(on|off) axis:enum(x|y|z) copies:int angle:number",
    { kind: "view", fn: "sector" },
    "sector axis=z copies=6",
    { positional: ["state"] }
  ),
  cmd(
    "mode",
    "view",
    "Mode-shape animation: sweep a vector field as scale · sin φ · mode (display only)",
    "state:enum(on|off) vector:string phase:number frames:int",
    { kind: "view", fn: "mode" },
    "mode on vector=DISPLACEMENT frames=24",
    { positional: ["state"] }
  ),
  cmd(
    "viewTemplate",
    "view",
    "Save the current view as a named template, apply one to this result, or list them (files under .kratos/recipes/views)",
    "action:enum(save|apply|list)! name:string description:string keepRanges:bool overwrite:bool",
    { kind: "view", fn: "viewTemplate" },
    "viewTemplate save Thermal",
    { positional: ["action", "name"] }
  ),
  cmd(
    "explode",
    "view",
    "View-only exploded view: each top-level SubModelPart is moved away from the model centre (nothing is written)",
    "state:enum(on|off) factor:number axis:enum(x|y|z)",
    { kind: "view", fn: "explode" },
    "explode factor=1.5 axis=z",
    { positional: ["state"] }
  ),
  cmd(
    "timeExtrude",
    "view",
    "View-only space-time extrusion of a planar series: stack frames along +z scaled by physical time (nothing is written)",
    "state:enum(on|off) scale:number stride:int",
    { kind: "view", fn: "timeExtrude" },
    "timeExtrude scale=1",
    { positional: ["state"] }
  ),
  cmd("opacity", "view", "Global model opacity (0..1)", "value:number!", { kind: "view", fn: "opacity" }, "opacity 0.6", { positional: ["value"] }),
  cmd("theme", "view", "Scene theme by name", "name!", { kind: "view", fn: "theme" }, "theme dark", { positional: ["name"] }),
  cmd(
    "find",
    "view",
    "Locate and highlight an entity by id",
    "type:enum(Node|Element|Condition|Geometry)! id:int!",
    { kind: "view", fn: "find" },
    "find Element 12",
    { positional: ["type", "id"] }
  ),
  ui("screenshot", "view", "Save a screenshot of the viewport", "screenshot", { toggle: false }),
];

const PANELS: CommandSpec[] = [
  ui("quality", "panel", "Mesh quality panel", "quality"),
  ui("field", "panel", "Field visualization panel", "field"),
  ui("inspect", "panel", "Click-to-probe Inspect mode", "inspect"),
  ui("selection", "panel", "Selection sets panel", "selection"),
  ui("plots", "panel", "Scientific Plots pane", "plots"),
  ui("plotField", "panel", "Plot a histogram of the field shown in the Field panel", "plotField", { toggle: false }),
  ui("meshSize", "panel", "Mesh size panel", "meshSize"),
  ui("spheres", "panel", "Sphere/particle rendering panel", "spheres"),
  ui("beams", "panel", "Beam rendering panel", "beams"),
  ui("beamDesigner", "panel", "Design a beam section and inspect Timoshenko results", "beamDesigner", { toggle: false }),
  ui("shells", "panel", "Shell section slab panel", "shells"),
  ui("axes", "panel", "Local axes panel", "axes"),
  ui("normals", "panel", "Face normals overlay", "normals"),
  ui("integrals", "panel", "Field integrals panel", "integrals"),
  ui("streamlines", "panel", "Streamlines panel", "streamlines"),
  ui("flowBalance", "panel", "Boundary flow balance panel", "flowBalance"),
  ui("modeAnimation", "panel", "Mode animation panel (mode shape sweep and complex real/imaginary views)", "modeAnimation"),
  ui("crackIntensity", "panel", "Stress intensity panel (K along the front of an inserted crack)", "crackIntensity"),
  ui("recoverFlux", "panel", "Recovered flux panel (traction from nodal reactions)", "recoverFlux"),
  ui("sectionResultant", "panel", "Section resultant and stress linearisation panel", "sectionResultant"),
  ui("loadCombine", "panel", "Load-case combination and envelope panel", "loadCombine"),
  ui("aleQuality", "panel", "ALE mesh quality panel (per-frame element quality of the deformed mesh)", "aleQuality"),
  ui("shapeHistory", "panel", "Shape history panel (boundary outline over a run, coloured by time)", "shapeHistory"),
  ui("linkPreviews", "panel", "Link two previews", "linkPreviews"),
  ui("compareSplit", "panel", "Compare a second mesh in a split pane", "compareSplit"),
  ui("exportReport", "panel", "Export report inspector", "exportReport"),
  ui("dataTable", "panel", "Data table of nodes/entities", "dataTable"),
  ui("record", "panel", "Video / frame-sequence recorder", "record"),
  ui("lighting", "panel", "Lighting controls", "lighting"),
  ui("shapeCut", "panel", "Round or box cut panel (cylinder, sphere or box, with a cylinder laid out flat)", "shapeCut"),
  ui("volume", "panel", "Volume view of a regular lattice", "volume"),
  ui("propertiesEditor", "panel", "Properties editor", "propertiesEditor"),
  ui("bookmarks", "panel", "Camera bookmarks", "bookmarks"),
];

const FILES: CommandSpec[] = [
  post("open", "file", "Open a mesh (host file dialog, or a path)", "menuOpen", "file:string", "open meshes/a.vtu", { positional: ["file"] }),
  post("save", "file", "Save to the source format", "menuSave"),
  post("saveAs", "file", "Save As (host file dialog, or a path)", "menuSaveAs", "to:string overwrite:bool", "saveAs to=copy.vtu"),
  post("reload", "file", "Reload from disk and replay the operations", "menuReload"),
  post("export", "file", "Export to a format (host save dialog)", "menuExport", "format:ext! to:string overwrite:bool outputFormat", "export vtu to=out/a.vtu", { positional: ["format"] }),
  post("exportPart", "file", "Export one SubModelPart", "menuExportPart", "format:ext! path:part! to:string overwrite:bool", "exportPart vtu Inlet to=inlet.vtu", { positional: ["format", "path"] }),
  post("exportSkin", "file", "Export the boundary skin", "menuExportSkin", "format:ext to:string overwrite:bool", "exportSkin stl to=skin.stl", { positional: ["format"] }),
  post("exportPartitions", "file", "Export one file per partition", "menuExportPartitions"),
  post("splitMesh", "file", "Split into components/types/fields", "menuSplitMesh"),
  post("simplify", "file", "Export a simplified surface copy", "menuExportSimplified"),
  post("tessellateCurved", "file", "Export a linear copy of the curved cells", "menuExportTessellated"),
  post("sampleGrid", "file", "Sample to a grid / voxelization / SDF volume", "menuExportGrid"),
  post("kernelOp", "file", "Extrude, revolve, mirror, boundary-layer, tetrahedralize or check the open mesh (new mesh)", "menuExportKernelOp"),
  post("octreeMesh", "file", "Write an octree tetrahedral/hexahedral volume mesh of the surface", "menuExportOctree"),
  post("cadSurface", "file", "Triangulate the faces of the open CAD B-rep", "menuExportCadSurface"),
  post("generateMesh", "file", "Write a procedural mesh (rectangle, box, sphere, …)", "menuGenerateMesh"),
  {
    ...post("exportTable", "file", "Export the data table as CSV/XLSX", "menuExportTable", "format(.csv|.xlsx)! kind(Nodes|Elements|Conditions|Geometries)! membership:bool submodelpart:part nodeColumns:bool", "exportTable .csv Nodes", { positional: ["format", "kind"] }),
    exec: {
      kind: "post",
      type: "menuExportTable",
      nest: { key: "opts", args: ["membership", "submodelpart", "nodeColumns"] },
    },
  },
  post("saveProblem", "file", "Save the problem archive (.kratosproblem.zip)", "menuSaveProblem", "to:string overwrite:bool", "saveProblem to=case.kratosproblem.zip"),
  post("loadProblem", "file", "Load a problem archive", "menuLoadProblem", "file:string into:string", "loadProblem case.kratosproblem.zip into=unpacked", { positional: ["file"] }),
];

const META: CommandSpec[] = [
  cmd("help", "help", "Show usage of a command (or a summary)", "command", { kind: "meta", fn: "help" }, "help translate", { positional: ["command"], aliases: ["?"] }),
  cmd("list", "help", "List commands (optionally of one category)", "category", { kind: "meta", fn: "list" }, "list operation", { positional: ["category"] }),
];

export const COMMANDS: readonly CommandSpec[] = [
  ...OPERATIONS,
  ...HISTORY,
  ...VIEW,
  ...PANELS,
  ...FILES,
  ...META,
];

export const COMMAND_CATEGORIES: readonly CommandCategory[] = [
  "operation",
  "history",
  "view",
  "panel",
  "file",
  "help",
];

/** Names of every mesh operation that has a command (drift-tested vs OP_LABELS). */
export function operationCommandNames(): string[] {
  return COMMANDS.filter((c) => c.exec.kind === "op").map((c) => c.name);
}

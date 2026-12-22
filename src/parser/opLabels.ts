/**
 * Human-readable operation labels + the op-name union.
 *
 * Pulled out of operations.ts so they can be imported from the webview bundle
 * without pulling in operations.ts's own `node:fs`/`node:path` imports (used
 * by mergeMesh's file-reading helpers) — the webview build targets
 * `platform: "browser"` and cannot resolve those. Same reasoning as
 * sizeExpr.ts/subModelPartTree.ts, both already shared this way.
 *
 * `OpRecord` is imported type-only, so this creates no runtime dependency back
 * onto operations.ts (a type-only reference is erased at compile time) even
 * though operations.ts itself imports OP_LABELS/OpName back from here.
 */

import type { OpRecord } from "./operations";

export type OpName = OpRecord["op"];

/** Human-readable labels for the history list UI and the operation queue. */
export const OP_LABELS: Record<OpName, string> = {
  linearToQuadratic: "Linear → Quadratic",
  removeOrphanNodes: "Remove orphan nodes",
  mergeNodes: "Merge coincident nodes",
  collapseSlivers: "Collapse sliver cells",
  scale: "Scale",
  translate: "Translate",
  rotate: "Rotate",
  applyDisplacement: "Apply displacement field",
  limitCheck: "Safety factor / limit check",
  transformField: "Transform field to coordinate frame",
  plyFailure: "Ply failure indices",
  deleteSubModelPart: "Delete SubModelPart",
  renameSubModelPart: "Rename SubModelPart",
  createSubModelPart: "Create SubModelPart",
  moveSubModelPart: "Move SubModelPart",
  regionAlgebra: "Combine SubModelParts",
  mergeSubModelParts: "Merge SubModelParts",
  addSubModelPartEntities: "Add entities to SubModelPart",
  removeSubModelPartEntities: "Remove entities from SubModelPart",
  writeMeshSizeFields: "Write mesh size fields",
  setElementRadius: "Set element radius",
  setProperty: "Set property value",
  createProperty: "Create Properties block",
  cloneProperty: "Clone Properties block",
  deleteProperty: "Delete Properties block",
  assignProperty: "Assign property to entities",
  createSubModelPartFromSelection: "New SubModelPart from selection",
  deleteEntities: "Delete selected entities",
  smooth: "Smooth",
  // "Reorder" and "Renumber" sit next to each other in the sidebar and mean
  // genuinely different things, so both labels say which one they are.
  reorder: "Reorder nodes (storage order)",
  renumber: "Renumber (compact ids)",
  addHangingNodeConstraints: "Tie hanging nodes (constraints)",
  createConstraint: "Create constraint",
  deleteConstraint: "Delete constraints",
  partition: "Partition",
  segment: "Segment surface patches",
  refinePatches: "Refine patches",
  linearize: "Quadratic → Linear",
  refine: "Refine",
  simplexify: "Simplexify",
  crop: "Crop",
  fieldCalc: "Field calculator",
  averageField: "Average field (nodal ↔ elemental)",
  renameField: "Rename field",
  keepFields: "Keep only these fields",
  dropFields: "Drop fields",
  conditionField: "Condition field (clamp / normalize / standardize)",
  convertFieldUnits: "Convert kinematic pressure to Pa",
  markComponents: "Mark connected components",
  repairSurface: "Repair surface",
  tessellate: "Tessellate curved cells",
  surfaceRemesh: "Remesh surface (redistribute vertices)",
  volumeMesh: "Generate volume mesh (retetrahedralize)",
  optimizeVolume: "Optimize tetrahedra (flips & relocation)",
  adaptVolume: "Adapt tetrahedra to a size field",
  decimate: "Decimate (simplify)",
  curvature: "Surface curvature (mean / Gaussian / principal)",
  thickness: "Wall thickness / clearance per facet",
  untangle: "Untangle inverted tetrahedra / hexahedra",
  morph: "Morph the mesh by a boundary displacement",
  registerRigid: "Register onto another mesh (rigid ICP)",
  geodesicDistance: "Geodesic distance on a surface",
  denoiseSurface: "Denoise a surface",
  smoothField: "Smooth a nodal field",
  deformFfd: "Lattice morph (FFD)",
  deformRbf: "Point morph (RBF)",
  geodesicVoronoi: "Geodesic regions",
  fvmQuality: "FVM face quality",
  subdivideSurface: "Subdivide a surface",
  computeNormals: "Point normals of a surface",
  laplacianEigenmodes: "Laplace-Beltrami eigenmodes of a surface",
  convertCoordinates: "Cylindrical / spherical components of fields",
  prepareMetric: "Prepare an MMG metric (intersect, clamp, grade)",
  flipNormals: "Flip the winding of a surface (or a part)",
  removeIslands: "Remove small disconnected pieces",
  offsetSurface: "Offset a surface along its normals",
  autoAlign: "Align a scan on its largest flat face or cylinder axis",
  deviation: "Signed deviation from a reference surface or primitive",
  registerLandmarks: "Register by landmark pairs",
  deviationRegions: "Excess / missing-material regions of a deviation field",
  selectRegion: "Select a region (box / plane / sphere / grown patch)",
  shrinkwrap: "Shrinkwrap onto a surface",
  sobolevDeform: "Sobolev deformation (smoothed displacement)",
  projectToCad: "Project nodes onto the CAD B-rep",
  compareField: "Compare a field with another mesh",
  reduceField: "Global reduction (min/max/mean/…)",
  fieldGradient: "Field gradient / divergence / curl",
  fieldHessian: "Field Hessian (second derivative)",
  estimateError: "Error estimate (Zienkiewicz-Zhu)",
  sdfDistance: "Signed distance to a surface",
  transferField: "Transfer fields from another mesh",
  mergeMesh: "Merge mesh",
  mergePartitions: "Reassemble partitions",
  remesh: "Remesh (MMG)",
  levelset: "Level-set split (MMG)",
};

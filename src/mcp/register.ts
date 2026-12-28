import { portalCase, portalDefaults, type Portal } from "../problemtype/sections/portal";
import { defaultCaseState } from "../problemtype/api";
import { structural } from "../problemtype/builtins/structural";
import { meshPeriodic, meshResample } from "./tools";
/**
 * Binds the SDK-free handlers in tools.ts to an McpServer with zod input
 * schemas. Kept separate from tools.ts so the test build (tsconfig.test.json,
 * node10 module resolution — which cannot resolve the MCP SDK's exports-map
 * subpaths) only ever compiles the handler core.
 */

import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { analyse } from "../problemtype/sections/analysis";
import { sectionValues } from "../problemtype/sections/assignment";
import type { Section } from "../problemtype/sections/profile";
import { z } from "zod";
import {
  meshInfo,
  plotTableRead,
  plotDataset,
  plotPreset,
  plotRuns,
  plotRunBind,
  plotRunResolve,
  plotTimeCursor,
  plotRunTarget,
  meshQuality,
  meshFieldIntegrate,
  meshFormulaPreview,
  meshFlowBalance,
  caseEvaluateQuantity,
  meshCurvature,
  meshGraphTool,
  meshIntersections,
  meshCheckTetrahedra,
  meshMassProperties,
  meshGeodesicPath,
  meshCriticalPoints,
  meshContactPairs,
  meshFreeMotions,
  meshFlowScorecard,
  meshMeasure,
  meshSymmetryPlane,
  meshFitCadIterate,
  meshAdapt,
  meshFitPrimitives,
  meshAleQuality,
  caseModes,
  meshFrequencyResponse,
  meshRecoverFlux,
  meshCompare,
  meshDerive,
  windTunnelPlanTool,
  windTunnelGenerate,
  meshProbe,
  meshSectionResultant,
  meshLinearizeStress,
  meshCombine,
  meshSplit,
  meshSize,
  meshTransform,
  meshBatchTransform,
  meshConvert,
  meshExtractSubModelPart,
  meshExtractSkin,
  meshExportTable,
  viewRender,
  meshFieldSeries,
  meshPackSeries,
  meshFindEntity,
  meshSelect,
  meshCapabilities,
  companionExportDataset,
  companionMeshConvert,
  companionComparePrediction,
  problemtypeList,
  problemtypeDescribe,
  caseValidate,
  caseEstimateTimestep,
  caseWriteState,
  caseMaterialAssign,
  caseGenerate,
  caseRun,
  caseStatus,
  caseCompare,
  caseRunQuantity,
  caseConvergence,
  caseExportResults,
  caseOptimization,
  caseOptimizationCad,
  caseRom,
  caseMonitors,
  caseStop,
  materialPresetList,
  materialPresetImport,
  problemPack,
  problemUnpack,
} from "./tools";
import { GENERATOR_SHAPES } from "../parser/kernelMeshes";
import { GLOBAL_REDUCTIONS, type GlobalReduction } from "../parser/globalReduce";
import { EXPORTABLE_EXTENSIONS } from "../parser/writers/exportFormats";
import { SUPPORTED_MESH_EXTENSIONS } from "../parser/meshFormats";
import { MESHIO_READER_KEYS, MESHIO_WRITER_KEYS } from "../parser/meshioFormats";

/**
 * The op vocabulary for mesh_transform. Deliberately documented as prose and
 * validated at runtime by opRecordFromMessage (the same authority the webview's
 * applyOp messages go through) instead of duplicating the OpRecord union in zod.
 */
const OPS_HELP = `Each entry is {"op": "<name>", ...params}:
- {"op":"linearToQuadratic"} — insert mid-edge nodes (Triangle2D3→2D6, Tet4→Tet10, Hex8→Hex20, …)
- {"op":"removeOrphanNodes"} — drop nodes referenced by no cell and no SubModelPart
- {"op":"mergeNodes","tolerance":1e-6} — weld nodes closer than tolerance
- {"op":"collapseSlivers","fraction?":0.05} — collapse tetrahedra/triangles below fraction × the per-kind median size by their shortest edge (lower id survives); a collapse that would invert a neighbour is refused and counted
- {"op":"scale","sx":2,"sy":2,"sz":2} | {"op":"translate","dx":..,"dy":..,"dz":..}
- {"op":"rotate","axis":"x|y|z","angle":<deg>,"cx?":0,"cy?":0,"cz?":0}
  scale/translate/rotate take an optional "part":"Parent/Child" — only the nodes of that SubModelPart (its subtree, incl. the nodes of its cells) move; omit for the whole mesh. Cells shared with the rest of the mesh stretch.
- {"op":"applyDisplacement","variable":"DISPLACEMENT","scale?":1} — move every node by scale times a Nodal 2/3-component vector field (the deformed shape as the next mesh); ids, blocks, SubModelParts and fields survive, like a translate. A node without a value refuses by name (never folded to zero); inverted cells are reported, never silent
- {"op":"limitCheck","variable":"CAUCHY_STRESS_TENSOR","layout":"full3x3|{xx,yy,zz?,xy,yz?,xz?}","measure?":"vonMises|principalMax|tresca","shear?":"tensor|engineering","kind?":"Elemental|Nodal|Conditional","allowables?":{"PartA":250e6},"propertiesAllowables?":{"1":250e6},"cap?":15,"safetyField?":"SAFETY_FACTOR","utilisationField?":"UTILISATION"} — compute SAFETY_FACTOR (allowable / equivalent, capped at cap) and UTILISATION (equivalent / allowable) from a stress tensor field and user-supplied allowables; entities with no allowable, missing/non-finite stress, or non-positive equivalent become gaps (NaN), never 0 or Infinity
- {"op":"plyFailure","variable":"CAUCHY_STRESS_TENSOR","layout":"full3x3|{xx,yy,zz?,xy,yz?,xz?}","angles":[0,90],"strengths":[{"Xt":1.5e9,"Xc":1.2e9,"Yt":5e7,"Yc":2e8,"S":7e7}],"shear?":"tensor|engineering","kind?":"Elemental|Nodal|Conditional","prefix?":"PLY"} — per-ply max-stress / Tsai-Wu failure indices and reserve factors from a stress tensor field; strengths are always supplied (never inferred); one strength set per ply angle; gaps stay NaN
- {"op":"transformField","variable":"CAUCHY_STRESS_TENSOR","frame":{"type":"cartesian|cylindrical","name?":"..","origin?":[0,0,0],"xAxis?":[1,0,0],"yAxis?":[0,1,0],"zAxis?":[0,0,1],"axis?":[0,0,1],"reference?":[1,0,0]},"layout?":"full3x3|{xx,yy,zz?,xy,yz?,xz?}","shear?":"tensor|engineering","kind?":"Nodal|Elemental|Conditional","output?":".."} — re-express a 2/3-component vector or 3x3 tensor field in a user Cartesian or cylindrical coordinate system; layout is required for tensors (never inferred) and the frame is recorded in the field's provenance
- {"op":"deleteSubModelPart","path":"Parent/Child"} | {"op":"renameSubModelPart","path":"..","newName":".."}
- SubModelPart TREE edits — these touch only the part tree; blocks and fields reference entities by id, so no geometry changes. {"op":"createSubModelPart","parentPath":"","name":"Inlet"} (parentPath "" = top level) | {"op":"moveSubModelPart","path":"A/B","newParentPath":"C"} (newParentPath "" un-nests to the top level; refuses a move into the part's own subtree, and a sibling name clash) | {"op":"mergeSubModelParts","sourcePath":"A","targetPath":"B"} (B gains the union of A's entity ids, A's children re-attach under B, A is removed; refuses when a child name would collide) | {"op":"addSubModelPartEntities","path":"A/B","kind":"nodes|elements|conditions|geometries|constraints","ids":[1,2],"closure?":true} (closure:true also adds the nodes of the added elements/conditions/geometries) | {"op":"removeSubModelPartEntities","path":"A/B","kind":"..","ids":[..]} (membership only — the entities themselves are never deleted)
- The parent/child subset rule is maintained the way Kratos itself maintains it: ADDING an entity to a part also adds it to every ANCESTOR (ModelPart::AddNode calls the parent's first), and REMOVING one also removes it from every DESCENDANT (RemoveNode loops over the sub model parts). Move and merge propagate upward for the same reason. The counts are reported in each op's message, so the knock-on effect is visible rather than silent.
- {"op":"writeMeshSizeFields","target":"nodal|element|both"} — persist NODAL_H / ELEMENT_H into the mesh's fields
- {"op":"setElementRadius","value":0.5,"mode":"absolute|multiply","target?":"block_1"} — set (or scale) the RADIUS of the sphere/particle (one-node) elements. "absolute" CREATES the field when the mesh has none, which is the usual case for an Exodus SPHERE file; "multiply" scales existing values and is a noop without them. Omitted target = whole mesh; a target names a SubModelPart and covers its subtree
- Properties AUTHORING — edit the "Begin Properties" sets (mesh_info's "properties" section reports them; beamElements resolves a beam's CROSS_AREA through these, so an edit re-renders/re-writes with NO competing field). {"op":"setProperty","propertyId":7,"name":"DENSITY","value":2700|true|[1,2,3]|[[..],[..]]|{"kind":"string","value":"LinearElastic3DLaw"}} — edits one set in place: every block whose propertyIds row points at that id sees the change (that is the point — shared-property editing). | {"op":"createProperty","id?":8,"name?":"CROSS_AREA","value?":1e-4} — appends an empty set (id defaults to one past the largest). | {"op":"cloneProperty","propertyId":7,"newId?":8} — copies a set (variables AND tables) to a fresh id WITHOUT touching any block — the first half of clone-and-reassign. | {"op":"assignProperty","propertyId":8,"kind":"Elements|Conditions","ids":[..]} or {"op":"assignProperty","propertyId":8,"part":"Inlet"} — rewrites the selected blocks' propertyIds rows (part = that SubModelPart's subtree); Geometries carry no propertyIds and are refused by name; an id that does not exist must be created first. | {"op":"deleteProperty","propertyId":7} — refused while any block still references the set (assign first). A noop hands the model back unchanged
- {"op":"regionAlgebra","operation":"union|intersection|difference","inputs":["A","B"],"output":"NewPart"} — create a SubModelPart from membership set algebra, retaining both inputs and all mesh data; output must not exist
- SELECTION-DRIVEN EDITS — {"op":"createSubModelPartFromSelection","name":"Sel","parentPath?":"","elements?":[..],"conditions?":[..],"geometries?":[..],"nodes?":[..],"seed?":{...}} — builds a SubModelPart from what is selected: explicit per-kind id lists (ids in each kind's OWN id space) or a seed resolved AGAINST the model at apply time — {"seed":{"kind":"part","path":"Domain"}} | {"seed":{"kind":"field","variable":"TEMP","blockKind":"Nodal","lo":90,"hi":210,"rule?":"all|any","component?":"mag"}} | {"seed":{"kind":"quality","metric":"edgeRatio"}} | {"seed":{"kind":"property","propertyId":7}} | {"seed":{"kind":"formula","expr":"z <= 0.0","rule?":"all|any|centroid"}} (boolean formula over x,y,z, nodal fields, globals and regional scalars such as max(Body,VON_MISES) with < <= > >= == != && || ! ; "all" = every node of the cell satisfies it (default), "any", or at the centroid). The chosen nodes (each selected cell's connectivity closure) ride in with the entities so the parent/child subset rule holds; an id the mesh does not define refuses by name (refresh the selection); a seed resolving to nothing is a noop with the reason, never an empty part. Field seeds are the same cells the viewer's Threshold mode colores; quality seeds are the bad/unacceptable ids computeMeshQuality reports
- {"op":"deleteEntities","elements?":[..],"conditions?":[..],"geometries?":[..]} — DELETE the given entities (per kind; ids in each kind's OWN id space). It is the complement of a selection-driven export, run through the same restrictToCells machinery, so NO new rule: surviving entities keep their ids, a Condition/Geometry stays only while EVERY node it names is still used by a kept element, constraints whose nodes all vanish are dropped, elemental/conditional fields slice to survivors, SubModelParts narrow (node lists included) and orphan nodes are cleaned up. The message reports deleted/asked per kind plus the constraint count. Nothing given is a refusal
- {"op":"remesh","mode":"factor|hsiz|optimize|expr|aniso|wall","firstHeight?":0.001,"growth?":1.2,"tangentialSize?":0.05,"tangentialGrowth?":0.25,"maxAspect?":50,"factor?":0.5,"hsiz?":0.1,"sizeExpr?":"0.5*h","sizeParts?":[{"path":"Inlet","expr":"0.25*h"}],"distanceSurfacePath?":"/path/to/skin.stl","distanceSurfacePart?":"Skin","distanceSurfaceSkin?":true,"variable?":"TEMP","method?":"green-gauss|least-squares","frozen?":[{"kind":"block|part","target":"Inlet"}],"localSizes?":[{"kind":"block|part","target":"Inlet","hmin":0.1,"hmax":0.3,"hausd":0.02}],"hmin?":..,"hmax?":..,"hausd?":..,"hgrad?":..,"angleDetection?":45,"nosurf?":true,"noinsert?":true,"noswap?":true,"nomove?":true,"module?":"mmg2d|mmgs|mmg3d"} — MMG remeshing (runs in-process; large meshes take a while and block the server). mode "expr" sets the per-node target size from a formula: vars h (nodal size NODAL_H), x y z (coords), mean std min max median q1 q3 iqr (global NODAL_H stats), PLUS every existing NODAL field already on the mesh by name (fieldCalc's own scalar/_x/_y/_z convention, lowercased; a field colliding with a reserved name like "h" is dropped rather than shadowing it) — so a field computed by an earlier op in the same sequence (e.g. sdfDistance's own "d", or a fieldCalc output) is immediately usable here too; PLUS every GLOBAL variable on the model (see reduceField) by name, recomputed from the current fields at run time; funcs min max clamp abs sqrt sin cos tan exp log pow floor ceil round; e.g. "clamp(0.5*h, mean-1.5*std, mean+1.5*std)". sizeParts assigns per-SubModelPart expression overrides (first match wins; stats stay global). "distanceSurfacePath" (expr mode only) reads a second mesh (boundary/skin) off disk, measures the unsigned distance from every node to it via the same call the sdfDistance op makes, and adds a "d" variable to the formula scope (and every sizeParts override) — e.g. with globals "mean_h"/"min_h"/"max_h" of the mesh size and "maxabs_d" (reduceField maxAbs of the field d), "clamp(0.85*mean_h*(abs(d)/maxabs_d), 0.85*min_h, 1.15*max_h)" grades element size by wall distance for boundary-layer-style refinement (finest "0.85*min_h" at the wall, growing to "0.85*mean_h" at the farthest node, with the upper "1.15*max_h" bound as a safety cap); referencing "d" with neither set fails validation with "unknown name". "distanceSurfacePart" is the alternative to "distanceSurfacePath" when the boundary/skin already exists as a SubModelPart of the SAME mesh being remeshed — no second file, just that part's own name (its subtree included), extracted the same way mesh_extract_submodelpart would. "distanceSurfaceSkin":true is the third alternative: measure to the mesh's OWN exterior skin — the same boundary File ▸ Export skin… / mesh_extract_skin writes (quads split into triangles) — no file and no SubModelPart needed; a mesh with no volume cells has no skin distinct from itself and is a noop. At most one of "distanceSurfacePath"/"distanceSurfacePart"/"distanceSurfaceSkin" may be given; two together is rejected. An unreadable path, or a part name not found in the mesh, is a noop with a message, like sdfDistance/transferField/mergeMesh. Still an isotropic tet/tri metric graded by distance, not a structured stretched inflation layer, which MMG does not produce. mode "aniso" assembles a tensor metric from the Hessian of variable (computed inline — only the source field must exist) and adapts to its curvature; hmin/hmax clamp the resulting sizes. frozen names whole EntityBlocks or SubModelPart subtrees MMG must leave bit-identical (remesh only). localSizes bounds hmin/hmax/hausd per block or part via setLocalParameter (remesh only; all three bounds required on every entry) mode "wall" builds a BOUNDARY-LAYER metric from a scalar nodal distance field "variable" (e.g. sdfDistance's output): the size across the wall (along the distance gradient, computed inline) starts at "firstHeight" and grows as firstHeight + (growth-1)*distance, the size along the wall starts at "tangentialSize" (default maxAspect*firstHeight) and grows by "tangentialGrowth" per unit distance, never more than "maxAspect" times the across size and capped by "hmax". MMG makes tetrahedra, not prisms, so this is a STRETCHED tetrahedral layer, not an inflation-layer stack; run it on a mesh already fitted to the wall (e.g. after levelset) and keep "hausd" small so the wall geometry holds. An optional "sizeExpr" (same grammar as expr mode: x y z, existing fields) caps both sizes, so a refined region such as a wake survives the metric.
- {"op":"levelset","variable":"<nodal field>","isovalue?":0,"isosurf?":true,"rmc?":1e-5,"keepMaterials?":true,"noSplit?":[{"kind":"block|part","target":"Steel"}],"baseRefs?":[{"kind":"block|part","target":"Wall"}],"hmin?":..,"hmax?":..,"hausd?":..,"hgrad?":..,"module?":".."} — MMG level-set split along a nodal field isosurface. "keepMaterials" maps every input material through MMG's multi-material mode so each split cell returns to its ORIGINAL block and SubModelParts, with the side carried by the generated MMG_Domain_Inside/MMG_Domain_Outside SubModelParts; WITHOUT it every domain cell collapses into MMG_Domain_Inside/_Outside blocks and all block identity and part membership is lost. It is off by default because it changes the shape of the output. "noSplit" names materials the level set must leave uncut (they keep their own block untouched and appear in neither side part) and implies keepMaterials — MMG requires the WHOLE domain reference list, so this selects which materials are left uncut rather than which are mapped, and marking every material no-split is refused. "rmc" deletes split components whose volume fraction of the mesh is below it — the small parasitic blobs an sdfDistance -> levelset chain leaves behind — and must be in (0,1): MMG itself range-checks nothing, and a value above a real domain's fraction deletes that whole domain. It is not implemented for isosurf and is skipped with a message there, as is "keepMaterials" — a surface-only split leaves the domain references alone, so identity already survives, and mapping the volume materials there would drop the split surface regions. "baseRefs" names BOUNDARY entities that split domains must touch to survive; a domain attached to none of them is deleted, which is inert without rmc, so rmc is enabled at 1e-5 when baseRefs is given without it. A selector matching nothing (or naming only domain cells, for baseRefs) warns and is skipped rather than failing
- {"op":"smooth","method?":"taubin|laplacian|odt","iterations?":10,"lambda?":0.5,"mu?":-0.53,"fixBoundary?":true,"preserveFeatures?":true,"featureAngle?":45,"guardInversion?":true} — meshio++ mesh smoothing (oracle: only coordinates move, node/cell count and every field are untouched). Taubin (default) is shrink-free; Laplacian shrinks without bound; odt (optimal-Delaunay-triangulation) targets element QUALITY rather than surface fairness and is the one to run before a solve, but is TET-ONLY and raises by name on any other cell type
- {"op":"reorder","method":"rcm|morton|hilbert"} — reorder nodes for cache locality / bandwidth. This permutes STORAGE ORDER only: every node keeps its own id and its own coordinates, which is exactly why connectivity, SubModelParts and fields (all keyed by id, never by index) stay valid untouched. Renumbering the ids themselves is the separate "renumber" op — run reorder then renumber for a full RCM renumbering. "rcm" minimizes bandwidth; "morton"/"hilbert" optimize spatial locality
- {"op":"renumber","target?":"all|nodes|entities","start?":1} — compact ids into a gapless run from "start" (default 1), in the order the mesh already stores them. Elements, Conditions and Geometries are each numbered independently, as Kratos does — an Element 1 beside a Condition 1 is correct, not a collision. Connectivity, SubModelPart membership and every field record follow their ids. NOT touched, deliberately: coordinates (this relabels, it does not reorder), Properties ids (a different id space; its values are parsed and reported by mesh_info, but the ids themselves are never relabelled). Constraints ARE renumbered: they are a fourth id space, folded into "entities" (no separate target), their master/slave node columns follow the nodes, and the SubModelPart constraint lists follow their ids — a constraint whose node did not survive is dropped rather than left pointing at nothing, and an unparseable constraint row suppresses constraint-id renumbering entirely rather than breaking the SubModelPart correspondence. References to ids no node/entity carries are dropped from part and field lists and zeroed in connectivity, and reported
- {"op":"addHangingNodeConstraints","variables?":["DISPLACEMENT"]} — "variables" is any list of dof variables (default DISPLACEMENT): a scalar (TEMPERATURE, PRESSURE) is tied as is, a vector name (DISPLACEMENT, VELOCITY, MESH_DISPLACEMENT, or a nodal vector field of the mesh) is expanded to its components NAME_X/NAME_Y(/NAME_Z on a 3D mesh), and an explicit component (VELOCITY_X) is kept. Tie every hanging node of a hexahedral or quadrilateral mesh (an octree, a refined patch) to the nodes of the coarse edge/face it sits on: one LinearMasterSlaveConstraint per node and variable, weights 0.5/0.5 on an edge and bilinear on a face (a linear field is reproduced exactly), chains resolved to end masters. They are listed in a top-level SubModelPart "HangingNodes"; re-running replaces its own earlier set. A mesh with no hanging node is a noop.
- {"op":"createConstraint","slave":N,"masters":[ids],"weights":[w…],"variable":"DISPLACEMENT_X","masterVariables?":["DISPLACEMENT_Y",…],"constant?":0,"part?":"SubModelPart/path"} — one linear master-slave constraint (slave = Σ weight·master + constant). Nodes must exist. One weight and optional variable per master. Node/variable pairs must be distinct. Mixed variables require the generated Structural Mechanics repair process.
- {"op":"deleteConstraint","ids":[…]} — delete constraints by id; the ids are pruned from every SubModelPart.
- {"op":"partition","nparts":4,"method?":"sfc|kahip|auto","createParts?":false} — label cells into nparts and attach as an Elemental PARTITION_INDEX field. "sfc" (default) is a Hilbert space-filling curve, balanced by cell count with no edge-cut minimization; "kahip" minimizes the edge cut (typically 40-47% fewer cut edges on irregular part counts, with a small imbalance of a few percent) and runs on the full meshio++ artifact, loaded on demand; "auto" is KaHIP when that artifact is installed, else "sfc" (the outcome message names the method that ran); createParts also emits one SubModelPart per partition
- {"op":"segment","featureAngle?":30,"normalTolerance?":0,"curvatureTolerance?":0,"minPatchCells?":1,"method?":"angle|primitive","tolerance?":0.001,"part?":"<SubModelPart path>","createParts?":false} — split a SURFACE mesh (a volume mesh is refused: export its skin first) into smooth patches by region growing bounded by feature edges (method "primitive", meshio++ 17.9.0, instead ends a patch where the underlying plane/sphere/cylinder changes, tolerance relative to the bounding-box diagonal). The label is attached as SEGMENT_PATCH (-1 = not on the segmented surface): an Elemental field for Elements/Geometries and a Conditional one for Conditions. part restricts it to one SubModelPart; createParts also writes one Patch_<k> SubModelPart per patch (a re-run replaces them). The message states patches, feature/boundary/non-manifold edges and merged small patches.
- {"op":"refinePatches","tolerance?":0.001,"relative?":true,"normalWeight?":1,"epsilon?":0.001,"featureAngle?":30,"maxIterations?":10,"minPatchCells?":3,"ransacSeed?":<int 0..2^53>,"types?":["plane","sphere","cylinder","cone","torus"],"allowSplit?":true,"allowMerge?":true,"createParts?":false} — variational refinement (meshio++ 17.11.0) of the SEGMENT_PATCH labels a previous segment step attached (a noop with a reason when there are none): patch boundaries move, freeform patches are split by seeded RANSAC and neighbours one primitive explains are merged, until a plane/sphere/cylinder/cone/torus explains each patch within tolerance where one can. Rewrites SEGMENT_PATCH; the mesh itself is untouched. Deterministic for a seed. The message states iterations, splits, merges, primitive/freeform/facet patch counts and the explained area share.
- {"op":"linearize"} — the inverse of linearToQuadratic: drop mid-edge nodes (Triangle2D6→2D3, Tet10→Tet4, Hex20→Hex8, …), then removeOrphanNodes
- {"op":"refine","levels?":1,"select?":{...}} — subdivision, up to 4 levels; shared edges/faces dedup to one new node, Nodal fields interpolate exactly, Elemental/Conditional fields replicate to children, SubModelPart membership grows to cover the new children. With no "select" it is UNIFORM (tri/quad/tet/hex/wedge→4 or 8 children, line→2). A field selector also takes "criterion": topPercent | rangePercent (value is a percentage), sigma (value standard deviations above the mean) or jump (difference across a shared face/edge above value), with "skipGaps" for statistics on a field with gaps, "minSize" to leave small cells alone, and "maxLevel" to leave cells already split that many times alone (tracked in REFINE_LEVEL). With "select" it is SIMPLEX-ONLY — triangles and tetrahedra; line and triangle boundary cells follow the closure automatically, while quad/hex/wedge/pyramid are refused by name (run simplexify first). Selected cells split fully; neighbours that inherit a refined edge take the smallest admissible partial split and are promoted and iterated to a fixed point, so the result has NO hanging nodes. "select" is one of {"by":"field","variable?":"ERROR_MARKED","compare?":">","value?":0.5,"location?":"Elemental"} (the default pairs directly with estimateError's marking), {"by":"part","path":"Inlet"} (a SubModelPart subtree) or {"by":"ids","kind":"Elements","ids":[...]}. A named field the mesh does not carry is a NOOP with a message, not a failure, so a replay that skipped the async estimateError degrades cleanly. Transitional cells are flagged REFINE_GREEN and a later refine splits them fully rather than partially again, which is what stops repeated closure from degrading element quality
- {"op":"simplexify"} — convert non-simplex cells to simplices (hex→6 tets, wedge→3 tets, pyramid→2 tets, quad→2 triangles); the first child keeps the parent's id, siblings get fresh ids, fields and SubModelPart membership replicate
- {"op":"crop","kind":"bbox","lo":[x,y,z],"hi":[x,y,z],"mode?":"all|any"} | {"op":"crop","kind":"plane","point":[x,y,z],"normal":[x,y,z],"mode?":"all|any"} — keep cells whose nodes are inside a box or on the normal side of a plane ("all" nodes inside vs. "any"), then removeOrphanNodes; SubModelParts narrow to survivors
- {"op":"fieldCalc","expr":"0.5*(temp+273.15)","location":"Nodal|Elemental|Conditional","output":"NEW_VAR","units?":{"temp":"K"}} — new field from a formula (own recursive-descent evaluator, never eval) over x,y,z plus every existing field at that location (a vector field's components as name_x/name_y/name_z) plus every GLOBAL variable (see reduceField) at any location; a bad formula is rejected before anything is applied, division by zero yields inf. REGIONAL scalars avg(Part,F) int(Part,F) max(Part,F) min(Part,F) are evaluated once per apply over a SubModelPart subtree (Elemental avg/int measure-weighted, Nodal avg an entity mean, entities without a value excluded) and substituted as numbers, e.g. "temp/avg(Body,temp)"; an unknown part or field is rejected before anything applies, and max/min keep their two-argument meaning when the first argument is not a part
- {"op":"averageField","variable":"TEMP","direction":"nodalToElemental|elementalToNodal","target?":"Elements|Conditions","output?":"TEMP_AVG"} — average a field across the node/cell incidence (nodalToElemental: mean over a cell's own nodes; elementalToNodal: mean over incident cells, unweighted)
- {"op":"reduceField","variable":"TEMP","kind?":"Nodal|Elemental|Conditional","reduction":"min|max|mean|std|median|sum|count|q1|q3|iqr|minAbs|maxAbs","output?":"max_TEMP"} — a GLOBAL (scalar) variable: one reduction of a field's values (vector fields reduce over magnitude), stored as a spec on the model and recomputed from the current fields by every formula scope (field calculator, remesh sizing, Variables rows) — so it can never go stale across crop/refine/merge/remesh/timeline steps. Output defaults to {reduction}_{variable}. A name colliding with a reserved formula variable or an existing field is still recorded but warned as unusable in formulas
- {"op":"mergeMesh","paths":["/abs/a.mdpa","/abs/b.mdpa"],"weld?":false,"tolerance?":1e-6,"name?":"Merged"} — append one or more mesh files' nodes/cells in a single operation. Ids are offset past the current maxima PER KIND (nodes, Elements, Conditions, Geometries and SubModelPart constraint ids each continue their own run), and each source is wrapped in its own SubModelPart named after its file stem, de-duplicated with a "_2" suffix against existing parts. With several files, "name" instead names a parent part whose children are the per-source wrappers. weld welds coincident nodes ONCE across every seam via the same grid as mergeNodes, not once per file. A file that cannot be read is reported and skipped rather than discarding the ones that could. Compatible same-name fields concatenate; an imported field with a conflicting component count or known dimensions is preserved under a unique suffixed name. Fidelity: a merged file's Properties sets ARE carried over (rebased past the base's own Properties ids on collision), while its ModelPartData/Table blocks are not (the writer copies the base file's ModelPartData/Table verbatim) — all losses and automatic renames are reported. The single-path spelling {"op":"mergeMesh","path":"…"} is still accepted for recipes written before this was N-ary
- {"op":"renameField","kind":"Nodal|Elemental|Conditional","variable":"TEMP","newName":"TEMP_OLD","onConflict?":"error|overwrite"} — rename one field, keeping its values, ids and Nodal fixity. A legal Kratos variable name is required (letters, digits, underscores); an existing field of that name at that location is refused unless onConflict is "overwrite". Global reductions that read the renamed field follow it
- {"op":"keepFields","kind?":"Nodal|Elemental|Conditional","variables":["TEMP","PRESSURE"]} / {"op":"dropFields",…same…} — keep ONLY the listed fields, or remove them. With kind, other locations are untouched; without it the list applies everywhere. Names that match nothing are reported. Global reductions whose source is removed are named in the message (they then read NaN until the field returns)
- {"op":"conditionField","kind":"Nodal|Elemental|Conditional","variable":"TEMP","mode":"clamp|normalize|standardize","lo?":0,"hi?":1,"scope?":"component|magnitude","nanPolicy?":"ignore|replace|fail","nanReplacement?":0,"output?":"TEMP_N"} — clamp x→min(max(x,lo),hi); normalize maps the field's own [min,max] onto [lo,hi]; standardize gives zero mean and unit POPULATION standard deviation (lo/hi ignored). Statistics use the finite values only. scope "magnitude" computes the statistics over each row's length and rescales whole rows so direction is kept (a scalar always uses component); a zero-length row stays zero. A constant field normalizes to lo and standardizes to 0 (the message says so). nanPolicy "ignore" leaves non-finite values as they are, "replace" writes nanReplacement, "fail" refuses. A gap stays a gap — only the ids the field already carries are written. Blank output overwrites in place; a name keeps the original and writes the result beside it. Same semantics as meshio++'s dataCondition, native so that partly-covered fields and Nodal fixity survive
- {"op":"convertFieldUnits","variable":"p","density":1.2,"kind?":"Nodal|Elemental|Conditional","output?":"p_Pa","reference?":"gauge|absolute"} — turns a KINEMATIC pressure (dimensions [0 2 -2 0 0 0 0], the OpenFOAM incompressible solvers' p) into a new Pa field: values × density (kg/m³, required, positive, never inferred). Only a field whose recorded dimensions are exactly m²/s² converts: a field with no recorded dimensions (Kratos PRESSURE, or a name like p from any other reader) is refused — nothing is inferred from a name — as is one already in Pa or in other dimensions. The source is kept unchanged (output defaults to <variable>_Pa and must differ from it); re-running with the same density replaces the result, a different density refuses rather than silently overwriting. reference labels the result gauge or absolute and is never inferred (the conversion cannot know the reference pressure). "densityField": {"variable", "kind"?} takes the density per entity from a same-kind scalar field instead (values times rho over the ids both define, gaps elsewhere; a density field with known, non-density dimensions is refused, an undimensioned one is taken on your word and the message says so). Dimensions come from OpenFOAM field files (and curated MED unit names); mesh_info reports them per field
- {"op":"repairSurface","fixOrientation?":true,"orientOutward?":true,"fillHoles?":true,"fillStyle?":"fan|flat|curved","splitNonManifold?":true,"maxHoleEdges?":10,"weldTolerance?":0} — repair a SURFACE mesh (triangles/quads; a volume mesh is refused — extract its boundary with mesh_extract_skin first) through meshio++'s repair, adopted in place: neighbouring faces are re-wound to agree, each closed component is oriented outward, bounded holes (up to maxHoleEdges rim edges) are triangulated, vertices where two fans of faces touch at a point are split, and points closer than weldTolerance are welded first (0 = off). The message gives boundary / non-manifold / inconsistent-pair counts before and after. Entities the repair does not touch keep their ids, kinds, property ids, SubModelParts and field values. Filled faces join the source block of the same cell type (so the block keeps a real Kratos type name), are listed in a new SubModelPart "Repair_Fill" (suffixed _2… if taken), take that block's most common property id, and have NO Elemental/Conditional field values (a gap, never 0); Nodal fields reach the new hole-centre point as the mean of the hole's rim. Non-manifold EDGES are counted, never split, and outward orientation does not infer nested cavities. A mesh that needs nothing is a noop with the counts. Block display names are recovered; ids of created entities are fresh
- {"op":"repairLadder","maxRounds?":4,"maxHoleSize?":0.1,"fillStyle?":"fan|flat|curved","fallback?":"none|local|full","resolveSelfIntersections?":false,"removeIslands?":false} — meshio++ >= 22.0.0 multi-round repair of a SURFACE mesh: diagnose, then split non-manifold edges, stitch, fix orientation, fill holes and drop degenerate faces until the mesh is clean or rounds run out; fallback local|full re-wraps what is still defective. The message gives the before/after verdict and per-step notes. Filled faces join a "Repair_Fill" SubModelPart like repairSurface
- {"op":"repairStep","step":"splitNonManifold|fillHoles|fixCellOrientation|stitch|removeDegenerateFaces|resolveSelfIntersections|wrap","maxHoleEdges?":100,"tolerance?":0} — run ONE meshio++ 22 repair step (same adoption rules as repairLadder)
- {"op":"tessellate","levels?":2} — isoparametric tessellation (meshio++ >= 16.42.0): every curved cell (6-node triangle, 8/9-node quad, 10-node tetrahedron, 27-node hexahedron) is sampled on a reference lattice through its own shape functions and replaced by straight linear triangles/tetrahedra, so a curved quadratic element is drawn and exported as a cluster that follows its curvature; every other cell passes through unchanged. levels (0-5, default 2) is divisions per axis for quads/hexahedra and recursive splits (2^levels per edge) for triangles/tetrahedra, so tetrahedra multiply by 8^levels — a request above 5 million cells is refused before it runs. Adopted in place: the first child keeps its parent's id, its siblings take fresh ids, and every child keeps the parent's property, SubModelParts (node lists gain the new mid-edge nodes) and cell-field values; Nodal fields are interpolated onto the new points. Blocks are renamed to Kratos element/condition types (Element3D4N, SurfaceCondition3D3N). A mesh with no curved cells is a noop with the reason. The message reports cell/node counts before and after and whether the tessellation is conforming.
- {"op":"thickness","direction?":"auto|inward|outward","maxDistance?":0,"threshold?":0,"output?":"THICKNESS","method?":"ray|sphere|cone","coneAngle?":0,"coneRays?":0,"twoSided?":false,"maxNormalDeviation?":0} — wall THICKNESS (inward) or CLEARANCE (outward) of a SURFACE mesh by a ray from each facet's centroid along its normal (meshio++ >= 18.0.0), written as a per-facet field (Elemental for Elements, Conditional for Conditions). "auto" picks inward for a closed outward-wound surface. A ray that reaches nothing leaves a GAP, never 0. "method" (meshio++ >= 20.0.0) picks the ray (default), the largest inscribed "sphere" or a "cone" of rays (coneAngle degrees, coneRays); twoSided casts both ways; maxNormalDeviation steps over edge-on triangles; the message gives the 2nd-95th percentile. "threshold" counts the facets thinner than it in the message, which also names the thinnest facet. A mesh with volume cells is refused (extract its skin first).
- {"op":"untangle","fixBoundary?":true,"frozenPart?":"Fixed","rings?":2,"smooth?":true,"maxSweeps?":50} — meshio++ >= 18.1.0: moves nodes until no tetrahedron/hexahedron corner is inverted; connectivity, ids, Properties, parts and fields are untouched. A mesh with nothing inverted is a no-op.
- {"op":"morph","variable":"DISPLACEMENT","fixBoundary?":true,"constrainedPart?":"Top","stiffening?":..,"steps?":2,"allowInverted?":false,"tolerance?":..,"maxIterations?":..} — boundary-driven morphing (18.1.0): the constrained nodes (the boundary, plus the named part) move by the nodal displacement field, every other node by its harmonic extension. Reports inverted cells.
- {"op":"registerRigid","path":"/path/scan.stl","method?":"point_to_point|point_to_plane","maxIterations?":..,"tolerance?":..,"maxDistance?":..,"part?":"Moving"} — rigid ICP of THIS mesh onto another file (18.1.0); the rotation+translation is applied natively, and a whole-mesh registration also rotates 3-component vector and 9-component tensor fields.
- {"op":"denoiseSurface","normalIterations?":5,"vertexIterations?":10,"sigmaSpatial?":..,"sigmaNormal?":0.35,"fixBoundary?":true,"guardFoldover?":true} — meshio++ >= 21.0.0 feature-preserving bilateral denoising of a SURFACE (no volume cells); coordinates only, ids/fields/parts unchanged, newly inverted cells are reported.
- {"op":"deformFfd","moves":[[1,0,0,0,0,0.1]],"grid?":[2,2,2],"degrees?":[1,1,1],"part?":"Wing","onInversion?":"warn"|"refuse"} — free-form lattice morph (meshio++ >= 21.0.0): the lattice spans the bounding box of the mesh (or of the SubModelPart, whose nodes alone move); each move row is [i,j,k,dx,dy,dz] with 0-based control-point indices. Coordinates only; inverted cells are reported, or refused.
- {"op":"deformRbf","movedParts?":[["Flap",0,0,0.05]],"fixedParts?":["Inlet"],"controls?":[[x,y,z,dx,dy,dz]],"kernel?":"tps"|"wendland_c2","radius?":..,"regularization?":..,"onInversion?":"warn"|"refuse"} — radial-basis-function morph: nodes of moved parts and the free control points drive every node, fixed parts stay exactly put (they win over a moved part). At least one of movedParts/controls; wendland_c2 needs a radius.
- {"op":"geodesicVoronoi","seeds":[1,250],"createParts?":true,"output?":"GEODESIC_REGION","prefix?":"Voronoi"} — splits a linear triangle surface into the regions nearest each seed NODE along the surface: a Nodal region number (1 = first seed) and one SubModelPart per region.
- {"op":"fvmQuality"} — Elemental FVM_NON_ORTHOGONALITY (degrees), FVM_SKEWNESS and FVM_VOLUME_RATIO of the volume Elements (meshio++ >= 21.0.0 attachFvmQuality).
- {"op":"smoothField","variable":"PRESSURE","length":0.1,"output?":"PRESSURE_SMOOTH","tolerance?":..,"maxIterations?":..} — meshio++ >= 21.0.0 mesh-aware smoothing of a Nodal field (scalar or vector) on a surface or line mesh (volume cells are refused) over a length in mesh units; geometry unchanged; the field must have a value at every node.
- {"op":"subdivideSurface","scheme?":"loop|catmull_clark","levels?":1,"creaseAngle?":..,"preserveBoundary?":true} — meshio++ >= 21.0.0 subdivision of a surface (loop: triangles; catmull_clark: polygons to quads); new ids, SubModelPart node lists include the new nodes, cell fields copied from parents.
- {"op":"mergePartitions","paths":["Fluid_1.mdpa","Fluid_2.mdpa"]} — reassembles the other ranks of a distributed run into the open mesh by GLOBAL ids: interface nodes and ghost cells are kept once (the owner's field values win), SubModelParts, Properties and constraints are united; pieces whose ids disagree are refused and nothing is changed.
- {"op":"computeNormals","weight?":"angle|area","output?":"NORMAL"} — UNIT POINT NORMALS of a surface (meshio++ computeNormals; triangles and quads, no volume cells) as a Nodal 3-vector field (default NORMAL), angle- or area-weighted, following the cell winding (a uniformly inside-out surface points inward; use mesh_quality surfaceDefects for the relative winding). Points are never split, so it is one vector per existing node; a node no surface cell uses is a gap, never 0.
- {"op":"geodesicDistance","sourceNodes?":[1,2],"sourcePart?":"Seed","timeFactor?":..,"output?":"GEODESIC_DISTANCE"} — heat-method distance along a linear-triangle SURFACE from the source nodes (18.1.0), as a nodal field; unreachable nodes are gaps, not zeros.
- {"op":"laplacianEigenmodes","numModes?":6,"output?":"LAPLACE_MODE"} — the lowest Laplace-Beltrami eigenmodes of a triangle surface (18.1.0), one nodal field per mode <output>_<i>; the eigenvalues are in the message.
- {"op":"convertCoordinates","arrays":["VELOCITY"],"system?":"cylindrical|spherical","axis?":[0,0,1],"origin?":[0,0,0],"reference?":[1,0,0],"inverse?":false,"recordCoordinates?":true} — writes COORDS_CYLINDRICAL/COORDS_SPHERICAL and <field>_CYL/_SPH (or _CART with inverse) for nodal 3-vector and 9-tensor fields (18.1.0); the originals are kept.
- {"op":"prepareMetric","arrays":["M1","M2"],"output?":"METRIC","targetVertices?":..,"norm?":..,"hmin?":..,"hmax?":..,"gradation?":..,"maxSweeps?":..} — the MMG metric toolbox (18.1.0): intersects 6-component (3-component in 2-D) metric fields, normalises, clamps and grades them into a nodal field to feed mesh_derive adapt.
- {"op":"flipNormals","part?":"Skin"} — meshio++ >= 20.0.0: reverses the winding of every surface cell (or of one SubModelPart's cells); no point moves, ids/fields/parts kept.
- {"op":"removeIslands","minDiagonal?":0.05,"minCells?":10,"minArea?":..,"connectivity?":"edge|point","relative?":true,"dryRun?":false} — meshio++ >= 20.0.0: deletes the small disconnected components of a scan below a threshold (at least one threshold required); dryRun only reports the counts.
- {"op":"offsetSurface","distance":0.1,"smoothIterations?":..} — meshio++ >= 20.0.0: moves every point along its normal so each face's plane moves by distance (negative = inward); connectivity/ids/fields unchanged.
- {"op":"autoAlign","angleTolerance?":..,"subdivisions?":..,"rotateVectorData?":true} — meshio++ >= 20.0.0: poses a scan on its largest flat face, or a cylinder on the end of its axis; vector/tensor fields turn with the mesh.
- {"op":"deviation","path":"/path/reference.stl" OR "primitive":"plane|sphere|cylinder|cone|torus","primitiveParams":[10 numbers],"tolerance?":0.05,"bins?":20,"maxNormalAngle?":90,"output?":"DEVIATION"} — meshio++ >= 20.0.0: signed distance (positive outside) of every scan point from a reference surface or fitted primitive, written as a nodal field (a point with no partner is a GAP); the message gives min/max/mean/rms/sigma, percentiles and the share within tolerance.
- {"op":"registerLandmarks","source":[x1,y1,z1,x2,y2,z2,x3,y3,z3,…],"target":[…same count…],"weights?":[…]} — meshio++ >= 20.0.0: a weighted rigid (Horn) solve laying picked landmark points of THIS mesh onto their targets (>= 3 non-collinear pairs), applied to the whole mesh; vector/tensor fields turn with it.
- {"op":"deviationRegions","tolerance":0.1,"field?":"DEVIATION","prefix?":"DEV_","minArea?":0} — meshio++ >= 20.0.0: connected excess/missing-material regions beyond ± tolerance of a deviation field, each a SubModelPart <prefix>excess_k / <prefix>missing_k.
- {"op":"selectRegion","name":"Region","kind?":"cell|point","mode?":"all|any|centroid","box?":[xmin,ymin,zmin,xmax,ymax,zmax],"plane?":[px,py,pz,nx,ny,nz],"sphere?":[cx,cy,cz,r],"where?":["TEMP",">",3],"quality?":["aspect_ratio",">",5],"component?":0,"seed?":[x,y,z],"featureAngle?":30,"normalTolerance?":0} — select cells (or points) into a NEW top-level SubModelPart "name" by geometry (box/plane/sphere), a field or quality test, the k-th connected component, or a PATCH GROWN from the facet nearest "seed" across dihedral angles up to "featureAngle" (meshio++ >= 18.0.0; give at least one criterion, criteria combine). The selected cells' nodes ride in, so the part is a valid Kratos SubModelPart; chain it with createSubModelPartFromSelection-style ops in one array. An empty selection is a noop with the reason.
- {"op":"curvature","mean?":true,"gaussian?":true,"principal?":false,"area?":false,"dualArea?":"mixed-voronoi|barycentric","includeBoundary?":false,"outputPrefix?":"CURVATURE"} — per-node discrete curvature of a SURFACE mesh (a solid is refused; use mesh_extract_skin), written as Nodal fields <prefix>_MEAN, <prefix>_GAUSSIAN, and optionally <prefix>_AREA (the dual area divided by) and <prefix>_K1/_K2 (principal curvatures, k1 >= k2, split into two scalars so a formula can read either). meshio++ is an ORACLE here: the cells and ids are untouched. A sphere of radius R reads H = 1/R, K = 1/R^2; H's SIGN follows the winding (a uniformly inside-out surface reads -1/R; a mesh with faces wound against each other is flagged — run repairSurface first). Boundary nodes of an open surface, and nodes no face references, are left UNDEFINED (a gap, never 0) unless includeBoundary is set. The message gives the value ranges and, for a closed surface, the Gauss-Bonnet check (sum of angle defects vs 2*pi*chi). The fields join later ops' formula scopes: e.g. a remesh "expr" size 0.05/max(abs(CURVATURE_MEAN),0.01) refines where the surface curves. Use mesh_curvature for the read-only statistics without writing fields
- {"op":"projectToCad","path":"part.cad.json","faceField?":"CAD_FACE","edgeField?":"CAD_EDGE","maxDistance?":0,"trimSamples?":16,"movePart?":"Free","pinPart?":"Fixed"} — moves the nodes of a CAD-tagged surface mesh (the CAD_FACE/CAD_EDGE fields Mesh CAD faces writes) onto the B-rep in path (a .cad.json); only coordinates change. Reports nodes too far, ambiguous, failed or outside a face's trims
- {"op":"shrinkwrap","path":"scan.stl"|"part":"Skin"|"skin":true,"offset?":0,"maxDistance?":0,"blend?":1,"movePart?":"Free","pinPart?":"Fixed","normalWeight?":"angle|area","recordDistance?":false} — project the mesh's nodes onto a target TRIANGLE surface named exactly one of three ways: a file, a SubModelPart of this mesh, or its own exterior skin (like sdfDistance). Each node moves once, x' = x + blend*(p + offset*n - x), p the closest target point and n the normal there (the feature pseudonormal at an edge or vertex); this is a PROJECTION, not an iterative or collision-free fit, so the message counts any volume cell it inverts or surface cell it folds over. offset stands off along the normal (negative = other side; a non-closed target is warned about because the side is then ambiguous); maxDistance > 0 leaves farther nodes in place and counts them; blend is unclamped (above 1 overshoots). movePart restricts movement to that SubModelPart's nodes (and subtree), pinPart holds its nodes exactly in place. recordDistance writes each node's pre-move distance as SHRINKWRAP_DISTANCE (a gap where a node was not queried). meshio++ is an ORACLE: only the points cross, and blocks, ids, SubModelParts and every field survive untouched
- {"op":"sobolevDeform","variable":"DISPLACEMENT","lengthScale":0.5,"fixedPart?":"Fixed","fixBoundary?":false,"maxIterations?":128,"tolerance?":1e-10} — move the nodes by a raw displacement field (a 2- or 3-component NODAL field) after low-pass filtering it through the mesh's own P1 finite-element operators, (M + l^2 K) u = M d with l = lengthScale (cutoff wavelength in mesh units; 0 applies the displacement unfiltered). Requires LINEAR simplices at the mesh's top dimension (lines, triangles or tetrahedra — quads, hexes and quadratic cells are refused by name, pointing at simplexify/linearize). fixedPart pins that SubModelPart's nodes, fixBoundary pins every node on a boundary facet; pinned nodes do not move at all. A constant displacement is preserved exactly, in zero iterations. If the iteration cap is reached the LAST ITERATE is kept and the message says the solve did not converge (raise maxIterations or lower lengthScale); a node the field does not cover moves by 0 and is counted. The message reports cells the move inverted (there is no inversion guard). meshio++ is an ORACLE: only coordinates change
- {"op":"compareField","path":"other.mdpa","variable":"TEMP","kind":"Nodal|Elemental|Conditional","sourceVariable?":"T","correspondence?":"id|spatial","output?":"TEMP","atol?":0,"rtol?":0} — compare one of THIS mesh's fields with the same field of another file and write <output or variable>_DIFF (signed a-b, same width), _ABS (Euclidean norm of the difference) and _REL (relative to |b|; a gap where |b| = 0) as fields of the same kind. correspondence "id" (default) matches entities by id in each id space; "spatial" point-samples the OTHER mesh's NODAL field at this mesh's nodes (barycentric, meshio++ interpolate — not the mass-preserving transferField), for different discretizations of one domain. Entities with no counterpart, and non-finite values, are left as GAPS in the written fields and counted in the message, never 0; the message gives the number compared, max/RMS/mean |a-b| with the worst id, the max relative error, and the count outside atol/rtol. An unreadable file is a noop. Use mesh_compare for the structural report (and the same fields without a transform chain)
- {"op":"markComponents","output?":"COMPONENT_INDEX","fragmentFraction?":0.01} — write each Element's connected-component index (0 = the largest; ties broken by lowest node id) as an Elemental field: elements sharing a node are connected, conditions do not connect bodies. A single body is a noop; the message lists the elements per component, the components under fragmentFraction of the largest (isolated fragments — probably debris) and the loose nodes no element uses. Native and lossless. Use mesh_split to write each body as its own file
- {"op":"surfaceRemesh","numClusters?":300,"metric?":"isotropic|quadric|anisotropic","gradation?":0,"preserveBoundary?":true,"maxAnisotropy?":4} — surface REDISTRIBUTION (meshio++ ACVD clustering, an alternative to MMG's surface mode): a new triangulation of the same surface with exactly numClusters vertices (default half the current node count, at least 4), adopted in place. TRIANGLE surfaces only (volume cells: extract the skin first; quads: simplexify first; lines/points cannot be mixed in). meshio++ drops everything for this op, so EVERY face and node is new: each face inherits BLOCK, PROPERTY, SubModelPart membership and elemental/conditional field values from the NEAREST original face (centroid distance, fresh ids — a part boundary is resolved at the new resolution), and nodal fields are mapped by containing-face lookup on the original surface; constraints are dropped. maxAnisotropy applies to the anisotropic metric only. The message reports the face/node counts, the deviation of the new nodes from the original surface (max/mean, and max as a share of the bounding-box diagonal), boundary/non-manifold/flipped-face counts and the smallest angle before and after
- {"op":"volumeMesh","cellSize":0.1|"resolution":[nx,ny,nz],"paddingRelative?":0.1,"warpFraction?":0.35,"maxTets?":2000000,"keepSurface?":true} — RETETRAHEDRALIZATION (meshio++ remeshVolume): a tetrahedral mesh of the volume enclosed by a CLOSED triangle surface (or of an existing volume), on a lattice with the boundary vertices warped onto the surface, adopted in place. Exactly one of cellSize / resolution; a request over 2e7 lattice cells is refused before any wasm runs, and maxTets caps the output. NOT a guaranteed-quality mesher: the message reports the boundary deviation from the input, how many boundary vertices were warped and candidate tetrahedra rejected, non-manifold edges in the result, and says so (warpFraction 0 gives an exactly watertight boundary of lower quality). From a bare surface the tetrahedra form one new "Element3D4N" block (the input's most common property id); from a volume they inherit block/property/parts/element fields from the nearest original volume cell. keepSurface (default true, surface input) also writes the volume's boundary as Conditions inheriting property and SubModelPart membership from the nearest input face, so parts on the surface survive as boundary conditions. Every node is new; constraints are dropped
- {"op":"optimizeVolume","maxIterations?":10,"relocate?":true,"flip?":true,"preserveBoundary?":true,"minImprovement?":1e-6,"objective?":"energy","maxRingSize?":7} — FIXED-NODE-SET optimization of a tetrahedral mesh (meshio++ optimizeVolume: 2-3 / 3-2 face flips and interior vertex relocation), adopted in place. Every Element must be a linear tetrahedron (others: simplexify / linearize first); Conditions and Geometries ride along untouched, and so do constraints, because no node is added or removed. Because the node set is unchanged, a tetrahedron the operation did not touch is recognised by its node set and KEEPS its entity id, block, property, SubModelParts and element-field values; only a tetrahedron changed by a flip takes a fresh id and inherits context from the nearest original one. The message reports flips (2-3 / 3-2), vertices relocated, the worst tetrahedron quality before and after, the smallest angle, and how many tetrahedra kept their identity. "objective" is "energy" (default, the ODT energy with scaled-Jacobian flips — the behaviour before meshio++ 18.0.0, so recipes keep their result) or "worst" (raises the least dihedral angle and never lowers it; adds edge and multi-face removal over rings of up to "maxRingSize" tetrahedra and worst-cell smoothing; the message reports the dihedral before/after). A mesh that cannot be improved is a noop
- {"op":"adaptVolume","hmin?":0.1,"hmax?":0.5,"hgrad?":1.3,"hausd?":0.01,"hausdRelative?":false,"sizeArray?":"NODAL_H","curvatureSizing?":false,"featureAngle?":45,"cornerAngle?":90,"maxNormalDeviation?":30,"preserveBoundary?":true,"preserveFeatures?":true,"qualityMetric?":"min_dihedral|mean_ratio|amips","qualityMin?":0.1,"maxIterations?":10,"targetMinDihedral?":30,"collapse?":true,"split?":true,"swap?":true,"smooth?":true,"boundarySizing?":"input|geometry"} — REMESH OF A TETRAHEDRAL MESH to a graded isotropic size field (meshio++ 20.1.0 adaptVolume: edge collapse, split, swap and smoothing under a bound on boundary movement, keeping corners, ridges, regions and boundary tags; every edit is guarded by exact orientation tests and a quality floor), adopted in place. Every Element must be a linear tetrahedron (others: simplexify / linearize first). Omitted options keep the kernel's own defaults (sizes then come from the mesh itself); sizeArray names a scalar NODAL field read as the target size per node. The node set changes: tetrahedra inherit block, property, SubModelPart membership and element-field values from the nearest original tetrahedron, surface Conditions are re-derived from the new skin (each inheriting from the nearest original face), and constraints, Geometries and Conditional fields are dropped with a stated message. The message reports tets/nodes before and after, collapses/splits/swaps/smoothing moves, least dihedral angle, volume and the largest boundary movement.
- {"op":"fieldGradient","variable":"TEMP","operator?":"gradient|divergence|curl|vorticity_magnitude|q_criterion|lambda2|strain_rate|green_lagrange|helicity","method?":"green-gauss|least-squares","output?":"TEMP_GRADIENT"} — the derivative of a NODAL field, as a new nodal field named <variable>_<OPERATOR> unless output says otherwise. Widths: gradient of an nc-component field has 3*nc components row-major as [component][derivative] (a scalar gives 3, a 3-vector 9); divergence gives 1 and curl 3, both requiring a 2- or 3-component field, as do the 21.0.0 derived quantities (vorticity_magnitude, q_criterion and lambda2 give 1; strain_rate and green_lagrange the six of a symmetric tensor; helicity 1). green-gauss integrates over each cell's own faces and is exact for a linear field on any cell; least-squares fits over the node-sharing neighbours and falls back to green-gauss on a degenerate neighbourhood. An Elemental field is piecewise constant and has no derivative — move it to the nodes with averageField first. Cells that cannot be differentiated yield NaN rather than an approximation
- {"op":"fieldHessian","variable":"TEMP","method?":"green-gauss|least-squares","output?":"TEMP_HESSIAN"} — the Hessian (second derivative) of a SCALAR NODAL field, as a new nodal field with 9 components: the flattened row-major 3x3, H[i][j] at index i*3+j. A composition of TWO gradient passes (method is forwarded to both), not a new kernel — so it is EXACT for a field that is at most linear (whose Hessian is exactly zero everywhere, the one mesh-shape-independent guarantee) and on a structured mesh away from its boundary, but a genuinely approximate curvature estimate on an irregular mesh. Scalar only: a vector field's Hessian is a separate quantity per component, so split it with fieldCalc and run this once per component. An Elemental field is piecewise constant and has no derivative — move it to the nodes with averageField first. Nodes that cannot be differentiated yield NaN
- {"op":"estimateError","variable":"TEMP","preset?":"zz|stressError","method?":"zz","marking?":"none|absolute|fraction|dorfler","markingValue?":0.5,"output?":"ERROR_INDICATOR","materials?":{"1":{"youngModulus":210e9,"poissonRatio":0.3}},"planeStrain?":false,"cornerShareThreshold?":0.05} — the Zienkiewicz-Zhu recovery-based error indicator of a NODAL field, attached as a per-cell Elemental field (default ERROR_INDICATOR). With preset "stressError" on a 2/3-component Nodal displacement field, recovers smoothed stress within each SubModelPart independently (no smearing across material interfaces), weights by elastic compliance from Properties (YOUNG_MODULUS, POISSON_RATIO) or materials, attaches STRESS_ERROR in stress units, and reports relative energy-norm error % (SimWB: <10% well resolved, >15% warning), numSkipped, and high-share corner cells. A field the mesh represents EXACTLY has zero error. Source must be Nodal
- {"op":"sdfDistance","path?":"/abs/surface.stl","part?":"Skin","skin?":true,"sign?":"pseudonormal|winding|none","band?":0,"output?":"SDF_DISTANCE"} — the signed distance from every node to a surface, as a new nodal field (default SDF_DISTANCE). The surface is either an EXTERNAL mesh read from "path", or "part" — a SubModelPart already in THIS mesh (its subtree included, extracted the same way mesh_extract_submodelpart would) — no second file needed — or "skin":true, the mesh's OWN exterior skin (the same boundary mesh_extract_skin writes, quads split into triangles; a mesh with no volume cells has no skin distinct from itself, so that is a noop); exactly one of "path"/"part"/"skin" must be given, two together is rejected. NEGATIVE IS INSIDE, and the surface must be closed for the sign to mean anything ("none" gives unsigned distance for an open one). The purest oracle here: only the surface crosses into wasm, the query points are our own coordinates, and one double comes back per node in order — so nothing about this mesh can change but the added field. Pairs directly with levelset: run sdfDistance, then {"op":"levelset","variable":"SDF_DISTANCE"} to CUT this mesh along that surface. "winding" is slower but tolerant of small holes; band computes exact values only within that distance and clamps beyond it. An unreadable path, or a part name not found, is a noop with a message, never a failure
- {"op":"transferField","path":"/abs/other.vtu","arrays?":["TEMP"],"onConflict?":"overwrite|suffix|error","fill?":0,"preserve?":"range|total"} — map fields from ANOTHER mesh onto this one by conservative interpolation: with preserve "range" (default), each value is the measure-weighted average of the source over the part of the entity the source covers, so a uniform field stays uniform; with preserve "total", the overlap-weighted integral is kept without dividing out uncovered share (for sources and mass). Entities with no source are left without a value unless fill gives one (the message counts them and gives the range or total before and after, plus a hint when a field name looks like a source/mass quantity). Empty/omitted arrays transfers every field the source carries. IMPORTANT: nodal data is transferred by a point->cell->clip->point composition, so it is SMOOTHED, not resampled — a constant field survives exactly, a varying one is averaged, even between identical meshes; the conserved quantity is the average over the covered part. Both meshes are simplexified internally, so an array whose entity count no longer matches this mesh is DROPPED and named rather than scattered onto the wrong entities. onConflict defaults to overwrite so re-running updates instead of failing. An unreadable path is a noop with a message`;

const SKIN_HELP =
  "Native boundary-face walk (not meshio++'s extractSurface/extractSkin, which drop every region): " +
  "a volume cell's faces seen by exactly one cell are boundary; pre-existing surface cells pass through unchanged. " +
  "SubModelParts survive narrowed to node membership (element/condition ids cannot follow — the skin has fresh entity ids); only Nodal fields carry over.";

const WORKSPACE_DIRS = z
  .array(z.string())
  .optional()
  .describe(
    "Directories to scan for workspace-authored problemtypes (each dir's .kratos/problemtypes/*.{js,py} when present, else the dir itself). Built-ins are always included."
  );

/** Registers every kratos-mdpa tool on the server. */
export function registerAllTools(server: McpServer): void {
  const plottingExecution = (extra: any) => ({ signal: extra.signal as AbortSignal, progress: (done: number, total: number, label: string) => {
    const progressToken = extra._meta?.progressToken;
    if (progressToken !== undefined) void extra.sendNotification({ method: "notifications/progress", params: { progressToken, progress: done, total, message: label } }).catch(() => undefined);
  } });
  server.registerTool("industrial_portal", {
    description: "Build an industrial portal mesh and structural case in memory. Optional version 1 overrides include spatial, span, height, rise, ridge (1 for mono), bays, spacing, pinned, braced, snow, live and wind. SI lengths and kN/m². Returns parameters, MDPA and case JSON.",
    inputSchema: { overrides: z.object({}).passthrough().optional() },
  }, async ({ overrides }) => {
    try {
      const params = { ...portalDefaults, ...overrides } as Portal;
      const { mesh, state } = portalCase(params, defaultCaseState(structural.decl));
      return { content: [{ type: "text", text: JSON.stringify({ params, mesh, state }) }] };
    } catch (error) {
      return { isError: true, content: [{ type: "text", text: String(error) }] };
    }
  });
  server.registerTool("beam_section", {
    description: "Analyse a bonded linear elastic section. Supply version 1, name, size (mesh spacing mm), materials [{name,E (MPa),nu,density (kg/m³)}], regions [{outline:[[z,y],…] in mm, optional holes, material:zero-based index}]. Returns mm/N section properties and SI beam material values.",
    inputSchema: { section: z.object({}).passthrough() },
  }, async ({section}) => {
    try {
      const design = section as unknown as Section;
      const result = analyse(design);
      return {content: [{type:"text", text:JSON.stringify({properties:result.properties, triangles:result.cells.length, shearCoupling:result.shearCoupling, values:sectionValues(design,result)})}]};
    } catch (error) {
      return { isError: true, content: [{ type: "text", text: String(error) }] };
    }
  });
  server.registerTool("plot_table_read", {
    description: "Inspect a CSV/TSV table without a mesh: delimiter/header correction, explicit numeric columns and supplied units, missing/nonfinite values as gaps. SHA-256 source revision and diagnostics; JSON defaults to 100 rows, max 10000.",
    inputSchema: { path: z.string(), options: z.object({ delimiter: z.enum([",", "\t", ";", "|"]).optional(), header: z.boolean().optional(), missing: z.array(z.string()).optional(), numericColumns: z.array(z.string()).optional(), units: z.record(z.string(), z.string()).optional() }).optional(), offset: z.number().int().nonnegative().optional(), limit: z.number().int().positive().optional() },
  }, async (args, extra) => {
    try { return { content: [{ type: "text", text: JSON.stringify(await plotTableRead(args, plottingExecution(extra))) }] }; }
    catch (e) { return { content: [{ type: "text", text: e instanceof Error ? e.message : String(e) }], isError: true }; }
  });
  server.registerTool("plot_dataset", {
    description: "Evaluate a version-1 scientific plot recipe with table/inline/mesh/history/probe/region sources. Thirteen families include line/step/area, pure scatter, bubble, bars, pie/doughnut, histogram/box, masked heatmap/contour and polar (X = angle in presentation.angleUnit deg or rad, Y = radius). Pie/doughnut require an explicit category statistic and nonnegative weights with a finite positive total; host-computed shares are returned, without claiming disjoint physical regions. Bubble requires an explicit numeric size column; missing/negative/zero sizes are not drawn. Regional entity reductions, reaction sums/moments, boundary scalar means/integrals, pressure forces/moments and vector flux share the UI's read-only quadrature, with explicit associations, normals, moment origin, thickness/density and coverage. Ordered numerical transforms (including explicit gap-aware `resample` linear/nearest/step), reference alignment and explicit masked gridding. Probe timeStep is a captured frame index; followTimeline is UI intent and never discovers an active preview. Shared cancellable host worker; styling is ignored numerically. Bounded JSON or CSV plus .kratosplot.json with ALL derived/original values and provenance; physical units/time are not inferred. Optional cacheDir (or the KRATOS_PLOT_CACHE_DIR environment variable) enables a bounded on-disk cache of mesh/probe/region/history/table and verified run-bound extractions keyed by source, companion and timeline content revisions; a changed or missing file is a miss, a settled unchanged root skips readdir/rehashing through the stat shortcut, run-bound hits still verify receipt/source/companion revisions before and after use, and the cache never serves a stale or live-snapshot extraction.",
    inputSchema: { recipe: z.unknown(), outputPath: z.string().optional(), limit: z.number().int().positive().optional(), cacheDir: z.string().optional() },
  }, async (args, extra) => {
    try { return { content: [{ type: "text", text: JSON.stringify(await plotDataset(args, plottingExecution(extra))) }] }; }
    catch (e) { return { content: [{ type: "text", text: e instanceof Error ? e.message : String(e) }], isError: true }; }
  });
  server.registerTool("plot_preset", {
    description: "Build a named plot recipe and optionally evaluate it. Presets: profileComparison (one line sampled on several results, runs or time steps: params.results [{path, timeStep?, label?, run?}], variable, points (XYZ polyline), optional samples, component/components (field width, needed for magnitude), reference {path, x, y, label?, units?} (a CSV/TSV whose x is arc length) and baseline (result index or \"reference\"); evaluation returns comparisons with L2 (RMS over the shared arc length), max/mean absolute difference and relative L2; gaps are excluded, never zero) fieldDistribution (histogram of one component or the magnitude of a Nodal/Elemental/Conditional field over the mesh entities or one SubModelPart at the current frame; params.components is the field width, entities the field does not cover are excluded and reported, never zero) sectionComparison (a field's boundaryMean/mean over time for two or more SubModelParts, history scope; differences are not derived; an optional pressureDensity in kg/m³ converts a field recording SI kinematic pressure to Pa, never inferred) volumeTotal (sum of a scalar Elemental field times element length/area/volume, per SubModelPart or whole mesh; elements without a value or measure are excluded and reported, never zero) tensorComponents (one curve per component index of a tensor/vector field over time for a SubModelPart; named by index only, no Voigt or invariant meaning inferred), tensorInvariants (trace, hydrostatic, vonMises, j2, deviatoricNorm, principalMax/Mid/Min, maxShear of a tensor field over time for a SubModelPart; params.layout is REQUIRED and never inferred: \"full3x3\" (row-major xx,xy,xz,yx,yy,yz,zx,zy,zz), \"full2x2\", or explicit indices {xx,yy,zz?,xy,yz?,xz?} for a Voigt-style order; missing zz/yz/xz are zero (plane problem); shear \"engineering\" halves off-diagonals; operation mean/min/max; a non-finite row is a gap), heatFluxBalance (flux of a supplied nodal heat-flux vector through boundary SubModelParts over time; positive is out of the domain, no conductivity or gradient inferred), tableRelationship (one supplied table column against another, e.g. load vs displacement; x/y are the importer's column ids c0, c1, … in file order as shown by plot_table_read; units only as supplied), worstUtilisation (bar chart of the worst/maximum UTILISATION per SubModelPart; params.regions is a non-empty list of SubModelPart names, optional variable/kind/timeStep; evaluation also reports worstPart) and monitorPair (one saved monitor against another, e.g. reaction vs tip displacement, paired by step or by equal physical time; x/y are the monitors' first value columns, a step present in only one is a gap, never zero; time pairing needs physical times on both and is refused for step labels). With evaluate (or a threshold) the recipe runs through the same worker as plot_dataset. threshold applies a user-supplied limit and direction to the evaluated curves: equality is not a violation and gaps are counted separately, never passed or failed. With differences ([{from, to}] series ids) an evaluated run also reports from − to at exactly matching x (unmatched x or a gap is a gap; differing units are refused). Without evaluate it returns only the validated recipe for plot_dataset.",
    inputSchema: { preset: z.enum(["profileComparison", "fieldDistribution", "sectionComparison", "volumeTotal", "tensorComponents", "tensorInvariants", "heatFluxBalance", "tableRelationship", "worstUtilisation", "monitorPair"]), params: z.unknown(), evaluate: z.boolean().optional(), differences: z.array(z.object({ from: z.string(), to: z.string() })).optional(), threshold: z.object({ limit: z.number(), direction: z.enum(["above", "below"]), series: z.string().optional() }).optional(), outputPath: z.string().optional(), limit: z.number().int().positive().optional(), cacheDir: z.string().optional() },
  }, async (args, extra) => {
    try { return { content: [{ type: "text", text: JSON.stringify(await plotPreset(args, plottingExecution(extra))) }] }; }
    catch (e) { return { content: [{ type: "text", text: e instanceof Error ? e.message : String(e) }], isError: true }; }
  });
  server.registerTool("plot_runs", {
    description: "Discover existing saved/tracked runs from explicit execution-receipt/latest-run-sidecar/user-supplied `.kkss-legacy-evidence.json` paths or directories (directory and immediate child run directories only; bounded scan; legacy evidence files are handled only when explicitly named). Reuses the existing run store; never infers ownership from matching filenames or an active case. Live/uncertain runs and legacy shared-output sidecars remain unresolved. Listed terminal isolated results must pass plot_run_bind before claiming ownership; explicit legacy evidence lists its recorded results as verifiable subject to plot_run_bind matching their recorded revisions.",
    inputSchema: {paths:z.array(z.string()).max(64)},
  }, async(args,extra)=>{
    try{return {content:[{type:"text",text:JSON.stringify(await plotRuns(args,plottingExecution(extra)))}]};}
    catch(e){return {content:[{type:"text",text:e instanceof Error?e.message:String(e)}],isError:true};}
  });
  server.registerTool("plot_run_bind", {
    description: "Pin a recorded result of an observed terminal isolated run. recordPath may name an existing `.kkss-execution.json` receipt (or a user-supplied `.kkss-legacy-evidence.json` version-1 evidence document). Verifies owning job/request/study IDs, source mesh, selected filename rank/timeline/subparts and recursive result companions by SHA-256. OpenFOAM, Elmer and MFEM directory-backed results additionally require a frozen complete inventoryRevision covering files, directory paths and timeline; marker/file hashes alone are refused. Legacy evidence requires its declared evidence source, terminal state, mesh revision and result/result-companion revisions inside its directory and never upgrades evidence from current bytes. Refuses missing/changed revisions, linked case dependencies, outside results and unsupported inventories. Returns the run binding for a mesh/history/probe/region plot source; collection verifies it before and after reading. Does not create a run or rewrite provenance.",
    inputSchema: {recordPath:z.string(),path:z.string()},
  }, async(args,extra)=>{
    try{return {content:[{type:"text",text:JSON.stringify(await plotRunBind(args,plottingExecution(extra)))}]};}
    catch(e){return {content:[{type:"text",text:e instanceof Error?e.message:String(e)}],isError:true};}
  });
  server.registerTool("plot_run_resolve", {
    description: "Explicit ownership resolution for one result path. status \"verified\" only with a recordPath naming an existing .kkss-execution.json receipt or a complete user-supplied .kkss-legacy-evidence.json whose recorded run/owner/request IDs, source mesh and result/companion revisions still verify (returns the same binding as plot_run_bind). status \"unverified\" for a run without a receipt/evidence, a latest-run .kratosrun.json sidecar or no record: returns only a present-state snapshot revision, explicitly NOT ownership, which cannot be used as a run binding. status \"unresolved\" when a receipt/evidence file exists but is stale, reused, incomplete, malformed, non-terminal or lacks revisions, or the source cannot be read. Read-only; never scans for receipts and never infers past ownership from current bytes, paths, frame indices or entity IDs.",
    inputSchema: {path:z.string(),recordPath:z.string().optional()},
  }, async(args,extra)=>{
    try{return {content:[{type:"text",text:JSON.stringify(await plotRunResolve(args,plottingExecution(extra)))}]};}
    catch(e){return {content:[{type:"text",text:e instanceof Error?e.message:String(e)}],isError:true};}
  });
  server.registerTool("plot_time_cursor", {
    description: "Resolve an exact or tolerance-bound nearest physical-time cursor in its verified owning run. Supply timeUnit and, for filename steps or unknown/different in-file units, a strictly increasing physical-times mapping (one per available frame). Never converts units, extrapolates beyond tolerance, chooses an equal-distance tie, maps entities between meshes, or redirects any preview. Returns matched:false for unmatched/ambiguous times; changed run/source/companion identities fail.",
    inputSchema: {path:z.string(),run:z.object({recordPath:z.string(),runId:z.string(),ownerId:z.string(),requestId:z.string(),receiptRevision:z.string(),sourceRevision:z.string()}),time:z.number(),timeUnit:z.string(),times:z.array(z.number()).max(5000).optional(),method:z.enum(["exact","nearest"]),tolerance:z.number().nonnegative()},
  }, async(args,extra)=>{
    try{return {content:[{type:"text",text:JSON.stringify(await plotTimeCursor(args,plottingExecution(extra)))}]};}
    catch(e){return {content:[{type:"text",text:e instanceof Error?e.message:String(e)}],isError:true};}
  });
  server.registerTool("plot_run_target", {
    description:"Resolve an exact verified owning-run source/rank/frame and check entity presence in its original association or a SubModelPart. Never infers correspondence across runs/remeshing, never opens an active preview. The UI uses this same target contract before and after loading the owning preview.",
    inputSchema:{path:z.string(),run:z.object({recordPath:z.string(),runId:z.string(),ownerId:z.string(),requestId:z.string(),receiptRevision:z.string(),sourceRevision:z.string()}),frameIndex:z.number().int().nonnegative(),entityKind:z.enum(["Nodes","Elements","Conditions","Geometries"]).optional(),entityId:z.number().int().optional(),submodelpart:z.string().optional()},
  },async(args,extra)=>{
    try{return {content:[{type:"text",text:JSON.stringify(await plotRunTarget(args,plottingExecution(extra)))}]};}
    catch(e){return {content:[{type:"text",text:e instanceof Error?e.message:String(e)}],isError:true};}
  });
  // Like `run`, but hands the handler the request's cancellation signal and a
  // progress callback (`notifications/progress`, only when the client sent a
  // progress token). Used by the tools that run long synchronous-wasm work.
  const runCancellable = (handler: (args: never, execution: ReturnType<typeof plottingExecution>) => Promise<object>) =>
    async (args: Record<string, unknown>, extra: unknown) => {
      try {
        const result = await handler(args as never, plottingExecution(extra));
        return { content: [{ type: "text" as const, text: JSON.stringify(result, null, 2) }] };
      } catch (err) {
        const message = err instanceof Error ? err.message : String(err);
        return { content: [{ type: "text" as const, text: message }], isError: true };
      }
    };
  const run = (handler: (args: never) => Promise<object>) =>
    async (args: Record<string, unknown>) => {
      try {
        const result = await handler(args as never);
        return { content: [{ type: "text" as const, text: JSON.stringify(result, null, 2) }] };
      } catch (err) {
        const message = err instanceof Error ? err.message : String(err);
        return { content: [{ type: "text" as const, text: message }], isError: true };
      }
    };

  // Interpolated, not hand-listed: the supported set grows whenever
  // meshioFormats.ts does (49 as of meshio++ 8.7.0's Exodus/CGNS/H5M/HMF/MED).
  const meshPath = z
    .string()
    .describe(`Path to a mesh file (.mdpa, ${SUPPORTED_MESH_EXTENSIONS.join(", ")})`);

  const inputFormat = z
    .string()
    .optional()
    .describe(
      `Force a meshio++ reader instead of inferring from the extension (${MESHIO_READER_KEYS.join(", ")}). ` +
        `Needed for the formats no extension defaults to: .msh means gmsh (pass "ansys"/"freefem" for those), ` +
        `and .inp means abaqus (pass "ansysinp"). Also the ONLY way to reach four result readers, which meshio++ ` +
        `identifies by file name rather than by extension: "ansys_rst_cyclic" (a cyclic model's full rotor rather ` +
        `than one sector), "lsdyna_binout", "radioss_anim" and "radioss_th".`
    );

  const timeStep = z
    .number()
    .int()
    .optional()
    .describe(
      "Selects a step of a multi-step mesh: Exodus (meshio++ >= 8.6.0), MED (>= 9.9.0), " +
        "GiD postprocess, CGNS/Tecplot (>= 11.3.0), XDMF, and OpenFOAM time directories. " +
        "0 is the first step (the default); negative counts from the end. Out of range throws " +
        "naming the available count — see mesh_info's timeValues for how many there are."
    );

  const piece = z
    .number()
    .int()
    .nonnegative()
    .optional()
    .describe(
      "Selects one piece of a parallel/partitioned VTK XML file (.pvtu/.pvtp, meshio++ >= 14.0.0) instead of merging every piece. " +
        "0-based; out of range throws naming the piece count. Ignored by every other format."
    );

  const dropGhosts = z
    .boolean()
    .optional()
    .describe(
      "Drop ghost/duplicate cells at partition seams when reading a parallel/partitioned VTK XML file (.pvtu/.pvtp). " +
        "Defaults to true for those two extensions (a partitioned run's pieces routinely overlap at the seams); pass false to keep them. Ignored by every other format."
    );

  const region = z
    .string()
    .optional()
    .describe(
      "Selects one region of a multi-region OpenFOAM case (.foam; a case with no top-level constant/polyMesh but " +
        "constant/<region>/polyMesh per region) instead of the default: reading and merging EVERY region, each as its " +
        "own top-level SubModelPart named after it (with its patches as that part's children). An unknown region name " +
        "throws naming the ones that exist. Refused (with the same message) on an ordinary single-region case, since " +
        "there is nothing to select. Ignored by every other format."
    );

  const fields = z
    .array(z.string())
    .optional()
    .describe(
      "Read only these point_data/cell_data arrays (selective read, meshio++ formats only), by the file's own array names, case-sensitive. " +
        "Omit to read every array. Names the file does not carry are reported in diagnostics. Refused for formats with their own parser (.mdpa, VTK, STL, OBJ, PLY)."
    );

  const cadRead = z
    .object({
      deflection: z.number().optional().describe("Triangulation deflection, a length; 0 or less = automatic."),
      angularDeflection: z.number().optional().describe("Angular deflection in radians (default 0.5)."),
      heal: z.boolean().optional().describe("Heal the shape (ShapeFix, then sewing) before it is meshed; the heal report comes back in diagnostics."),
      sewTolerance: z.number().optional().describe("Sewing tolerance; 0 or less = automatic. A positive value sews even without heal."),
    })
    .strict()
    .optional()
    .describe(
      "STEP/IGES read controls (meshio++ 18.3.0, full artifact only): how the B-rep is triangulated and whether it is healed first. Refused for any other format."
    );

  const metadataOnly = z
    .boolean()
    .optional()
    .describe(
        "Report the file header only — counts, block shapes, data-array names, regions, bbox — without parsing the mesh. " +
        "Only the meshio++ formats whose readMetadata stays header-only (.xdmf/.xmf, .msh, .med, .cgns, .dat/.tec, the GiD .post.* set); anything else is refused rather than served at header price. " +
        "Cannot be combined with timeStep. Regions come back empty on every native header path (upstream maps none there), and the bbox is omitted when the reader computed none."
    );

  const summary = z
    .boolean()
    .optional()
    .describe(
      "Report what is in the file WITHOUT parsing it - counts, blocks, data-array names, regions - for EVERY supported format, including .mdpa and the natively-parsed VTK/STL/OBJ/PLY that metadataOnly refuses. " +
        "It never refuses for ineligibility; it reports `cost` instead: 'header' is a bounded read (VTK XML/PLY/binary STL/.vtm), 'scan' streams the whole file without building arrays (.mdpa declares no counts anywhere, so it has no choice; also .obj and ascii STL), " +
        "'buffered' holds the file and its siblings in memory, and 'read' means the reader parsed the mesh to answer. Check `cost` before assuming a summary of a huge file was cheap - `bytesRead` says what it actually took. " +
        "`unknown` names what the format genuinely cannot report (e.g. cell types from a VTK XML header, bounds from an MDPA scan) so an absent value is not mistaken for zero. Cannot be combined with metadataOnly or timeStep."
    );

  server.registerTool("mesh_resample", {
    description: "Export a resampled timeline as PVD/VTU. Linear interpolation requires matching topology and metadata. Integer fields are never blended; unknown fields require explicit continuousFields (kind:variable). Source files are unchanged.",
    inputSchema: { path: meshPath, outputPath: z.string(), provenance: z.enum(["auto", "sidecar", "none"]).optional().describe("Embed native provenance; sidecar also writes one collection report. Reply includes per-frame reports."), times: z.array(z.number()).optional(), range: z.object({ start: z.number(), stop: z.number(), step: z.number().positive() }).optional(), sourceTimes: z.array(z.number()).optional(), useStepLabels: z.boolean().optional(), method: z.enum(["linear","nearest","previous"]).optional(), extrapolate: z.enum(["error","clamp"]).optional(), blendPoints: z.boolean().optional(), continuousFields: z.array(z.string()).optional() }
  }, run(meshResample));
  server.registerTool("mesh_periodic", {
    description: "Match periodic SubModelPart nodes under an affine transform. Reports original node IDs; optionally exports CSV. Does not create solver constraints.",
    inputSchema: { path: meshPath, slave: z.string(), master: z.string(), matrix: z.array(z.number()).length(16).optional(), translate: z.array(z.number()).length(3).optional(), rotate: z.object({ axis: z.array(z.number()).length(3), angle: z.number(), center: z.array(z.number()).length(3).optional() }).optional(), atol: z.number().nonnegative().optional(), requireComplete: z.boolean().optional(), outputPath: z.string().optional() }
  }, runCancellable(meshPeriodic));
  server.registerTool(
    "mesh_info",
    {
      description:
        "An OpenFOAM `.foam` reply lists `lagrangianClouds`; create the empty `<case>/<cloud>.foamcloud` marker it names and open that with any mesh tool: particles, their parcel fields and RADIUS = d/2, stepping its time directories. Parse a mesh file and summarize it: node/element/condition counts, bounds, entity blocks, the SubModelPart tree, data fields, parser diagnostics, and — for a multi-step mesh (Exodus, GiD, XDMF, OpenFOAM time directories) — the selected step and every available time value. " +
        "Six sections appear only when the mesh has the thing they describe, so an ordinary mesh's report is unchanged: `properties` (an .mdpa's parsed `Begin Properties` values — the id space blocks[].propertyIds points into, so a cell's material or section can be resolved without reading the file), " +
        "`constraints` (an .mdpa's parsed `Begin Constraints` blocks — Kratos master/slave constraints: per block its name, variables, row count and id range, plus `verbatimRows` for rows this extension could not decompose and `undefinedIds` for constraint ids a SubModelPart lists that no block defines, which is a file Kratos cannot read back), " +
        "`source` (a MED file's own mesh name, description and units — coordinate, time and per-field, when the file actually sets them), " +
        "`spheres` (one-node/particle cells: how many, whether they carry a RADIUS, and a suggested one if not), and " +
        "`beams` (line cells: `sectioned` counts those resolving a CROSS_AREA, while the stricter `elementsSectioned` counts only Elements — a mesh where the two differ sharply is usually a 2D boundary skin sharing a structural part's properties, not a frame), and " +
        "`isolatedNodes` (nodes referenced by no cell connectivity — connectivity-only, so a node listed in a SubModelPart but in no block still counts: `count` plus the `ids`, capped at 1000 with `truncated: true` when capped). Pass `summary: true` to report the file shape WITHOUT parsing it, for every supported format, with an explicit `cost` saying what that took. " +
        "When the mesh carries a `<stem>.kratosrules.json` sidecar (roadmap item 66), a `ruleParts` section lists each rule-defined SubModelPart with its rule, whether it is in the mesh, its live membership counts, an `empty` flag when the rule currently matches nothing, and the stored `lastEvaluation`.",
      inputSchema: { path: meshPath, inputFormat, timeStep, metadataOnly, summary, piece, dropGhosts, region, fields, cadRead, revolveAbout: z.enum(["x", "y"]).optional().describe("Revolve the part measures of a planar xy mesh about this in-plane axis (an axisymmetric result): lengths become swept areas, areas become volumes (measure x 2*pi x centroid radius). Explicit argument wins; when omitted, a saved axisymmetric case formulation next to the mesh names the axis itself (roadmap item 44 tail; never inferred from geometry) and the reply carries revolveAboutSource. The reply carries measure.revolvedAbout.") },
    },
    runCancellable(meshInfo)
  );

  server.registerTool(
    "mesh_quality",
    {
      description:
        "Compute geometric mesh-quality metrics (edge ratio, min/max angle, size gradation) with Kratos-default thresholds; returns per-metric statistics, band percentages, and the worst element ids, plus a `watertight` section counting the boundary's holes (boundaryEdges), non-manifold junctions (nonManifoldEdges), inconsistently wound face pairs and zero-area faces — the counts rather than a bare flag, since three boundary edges is a pinhole and three thousand is an open surface. A `surfaceDefects` section says WHERE, for the mesh's own triangle/quad cells: the node-id pairs of hole-rim (boundaryEdges) and non-manifold edges, and the ids of faces wound against a neighbour or of zero area, each capped at defectLimit with the true total beside it (surfaceCellCount 0 = nothing to check; a solid's boundary is not a surface a repair changes). Fix them with mesh_transform's repairSurface op.",
      inputSchema: {
        path: meshPath,
        require: z.string().optional().describe("meshio++ quality thresholds; a failed gate is a report, not a tool error"),
        maxInverted: z.number().int().optional(),
        maxDegenerate: z.number().int().optional(),
        badIdLimit: z.number().int().positive().optional()
          .describe("Max bad-element ids returned per metric (default 20)"),
        defectLimit: z.number().int().positive().optional()
          .describe("Max entries returned per surface-defect list (default 50)"),
        metrics: z.array(z.string()).optional()
          .describe("Extra solver-oriented metrics to append: scaledJacobian (negative = inverted; quadratic cells use the true corner tangent), skewness, warpage, taper, radiusRatio (linear tets), volumeRatio (size against the block median). Omitted = the four default metrics only."),
      },
    },
    runCancellable(meshQuality)
  );

  server.registerTool(
    "mesh_formula_preview",
    {
      description: "Evaluate a field-calculator formula over a mesh's fields with its units checked, without changing anything. `units` maps a name (a field, a vector field's own name or one of its _x/_y/_z components, x/y/z, or a global) to a unit such as \"MPa\", or a new name to a number with a unit such as \"250 MPa\", which makes it a constant of the formula. Fields that record their own dimensions need no entry. Inputs are converted to SI; adding or comparing different kinds of quantity is refused; `units` is \"unchecked\" and `missingUnits` names what has none when any name is unstated. Celsius and Fahrenheit are refused. Returns the count, min and max of the SI result. The fieldCalc operation of mesh_transform takes the same `units`.",
      inputSchema: {
        path: meshPath,
        expr: z.string().describe("The formula, in fieldCalc's grammar"),
        location: z.enum(["Nodal", "Elemental", "Conditional"]).optional().describe("Where the fields live (default Nodal)"),
        units: z.record(z.string(), z.string()).optional().describe("name -> unit, or name -> \"value unit\" for a constant"),
      },
    },
    runCancellable(meshFormulaPreview)
  );

  server.registerTool(
    "mesh_field_integrate",
    {
      description:
        "Cell-measure-weighted total and mean of the Elemental/Conditional fields — a density field's total mass, a flux field's total power, an occupied volume. Reported for the whole mesh AND independently per named region, which here means one row per entity block and one per SubModelPart, so this is the per-part breakdown. Regions overlap rather than partition: a cell in two of them contributes fully to each, so region totals need not sum to the domain total. A cell whose measure is not computable, or a component whose value is non-finite, is excluded from that component's numerator AND denominator rather than given a fallback weight of 1. Read-only. A Nodal field is refused by name — move it to the cells with mesh_transform's averageField (nodalToElemental) first. For an axisymmetric result stored on the r-z plane, pass revolveAbout \"x\" (r = y) or \"y\" (r = x): each cell is then weighted by 2*pi*r and the result says \"revolved about <axis>\". With revolveAbout a NODAL field is accepted too: it is integrated with exact lumped nodal weights (2*pi*A/12*(sum r + r_j) per triangle corner, 2*pi*L/6*(2 r_j + r_other) per line end; a node on the axis keeps a positive weight; a node without a value is a gap, never 0). An explicit argument wins; when omitted, a saved axisymmetric case formulation next to the mesh names the axis itself (roadmap item 44 tail) and the reply carries revolveAboutSource — never inferred from geometry. A 3D mesh, a mesh crossing the axis or any other axis is refused by name. With neither, the integral stays the plain r-z plane one, labelled as not revolved.",
      inputSchema: {
        path: meshPath,
        variables: z.array(z.string()).optional()
          .describe("Field names to integrate; omit for every cell field the mesh carries"),
        revolveAbout: z.string().optional()
          .describe("Explicit axis of revolution for a planar xy mesh: \"x\" or \"y\". Omit for the plane (r-z) integral"),
      },
    },
    runCancellable(meshFieldIntegrate)
  );

  server.registerTool(
    "mesh_flow_balance",
    {
      description:
        "Signed boundary flow balance of a solved mesh: the volumetric flux integral(u . n dA) through each named SubModelPart of Conditions (`sections`), the area-weighted mean of a nodal pressure on each, the net flux and imbalance across them, and an optional pressure drop between two sections. Positive flux is OUT of the domain, so an inlet reads negative and a balanced set of boundaries sums to zero. `imbalance` = net / max(total inflow, total outflow), null with a stated reason when there is no flow. This is a true flux integral, not mesh_field_integrate's measure-weighted total: each facet is fan-triangulated and contributes mean(corner velocity) . area vector, exact for a linear field, over corner nodes only. `orientation` \"outward\" (default) flips each facet's normal away from the single Element it belongs to — a facet with no adjacent Element, or shared by two (internal), is counted and EXCLUDED, never guessed; \"winding\" trusts the Conditions' own node order. A facet with a corner lacking a value is a gap: excluded from that quantity and reported as uncovered area, never read as 0. A 2D mesh (line Conditions bounding surface Elements) gives flux PER UNIT DEPTH, stated in `fluxUnit`. Mass flux exists only when you pass an explicit positive `density`. `pressureDrop` {from,to} (section names) reports mean(from) - mean(to) of the pressure field in its OWN units and gauge/absolute reference; it is unavailable, with a reason, when either section has no pressure. `pressureDensity` (a positive kg/m³, never inferred and never falling back to `density`) additionally reports the means and the drop scaled to Pa, but only when the pressure field's dimensions are exactly kinematic pressure [m²/s²] — an unknown, already-Pa or other dimension reports the conversion as unavailable with the reason; `pressureReference` (gauge/absolute) only labels it. `velocity` (default VELOCITY, a 2- or 3-component NODAL vector) and `pressure` (default PRESSURE, a nodal scalar): an absent default is a warning, an absent explicit name is an error. With allSteps it repeats over every step of the time series (a step that fails to parse is recorded and skipped, never fatal). outputPath writes a .csv (per section for one step; one row per step with allSteps). Read-only.",
      inputSchema: {
        path: meshPath,
        sections: z.array(z.object({
          name: z.string().optional().describe("Label for the section (default: the part path)"),
          part: z.string().describe("SubModelPart path ('/'-separated) whose subtree's surface (3D) or line (2D) Conditions form the section"),
        })).min(1),
        velocity: z.string().optional().describe("Nodal vector field (default VELOCITY)"),
        pressure: z.string().optional().describe("Nodal scalar field (default PRESSURE)"),
        density: z.number().positive().optional().describe("Explicit density, to also report mass flux; never inferred"),
        orientation: z.enum(["outward", "winding"]).optional().describe("Normal convention (default outward)"),
        pressureDrop: z.object({ from: z.string(), to: z.string() }).optional().describe("Section names: reports mean pressure(from) - mean pressure(to)"),
        pressureDensity: z.number().positive().optional().describe("Explicit density in kg/m³ to also report pressure means/drop scaled to Pa; only converts a kinematic-pressure field, otherwise reported unavailable"),
        pressureReference: z.enum(["gauge", "absolute"]).optional().describe("Label for a converted pressure; never inferred"),
        revolveAbout: z.enum(["x", "y"]).optional().describe("Revolve a planar r-z (xy) axisymmetric mesh about this in-plane axis: flux becomes the true volumetric rate (2 pi r weights). Explicit argument wins; when omitted, a saved axisymmetric case formulation next to the mesh names the axis (roadmap item 44 tail, reply carries revolveAboutSource); a 3D mesh is refused"),
        timeStep,
        allSteps: z.boolean().optional().describe("Repeat over every step of the time series (excludes timeStep)"),
        outputPath: z.string().optional().describe("Write the table as .csv"),
      },
    },
    runCancellable(meshFlowBalance)
  );

  server.registerTool(
    "case_evaluate_quantity",
    {
      description:
        "Evaluate one explicitly selected scalar from a solver result and return a version-1 review record bound to the run id and result-file content revision. Select the field, location, component, region, time step, reduction and unit; units are required and never guessed. Uses the mesh parser's existing field and reduction routines, reads without modifying the result, and leaves missing/non-finite values null.",
      inputSchema: {
        path: meshPath,
        runId: z.string().min(1),
        field: z.string().min(1),
        kind: z.enum(["Nodal", "Elemental", "Conditional", "integrationPoint"]).optional(),
        location: z.enum(["Nodal", "Elemental", "Conditional", "integrationPoint"]).optional().describe("Field location (alias for kind; integrationPoint applies elementMean reduction)"),
        component: z.enum(["scalar", "x", "y", "z", "magnitude"]),
        region: z.string().optional().describe('"global" or an exact SubModelPart path; descendants are included.'),
        timeStep,
        time: z.number().finite().optional().describe("Explicit physical time for this concrete per-step result file when the file has no embedded timeline; use the verified run monitor coordinate."),
        reduction: z.enum([...GLOBAL_REDUCTIONS] as [GlobalReduction, ...GlobalReduction[]]),
        unit: z.string().min(1),
      },
    },
    runCancellable(caseEvaluateQuantity)
  );

  server.registerTool(
    "mesh_intersections",
    {
      description:
        "Where a SURFACE mesh (triangles/quads; a solid is refused — extract its boundary with mesh_extract_skin) intersects ITSELF, or with otherPath where two surfaces interpenetrate or touch, by exact triangle-triangle tests (meshio++ >= 18.0.0). Returns clean (true = none), the number of facet pairs / triangle pairs / coplanar pairs / intersection segments, and the entity ids of the facets involved per kind (capped by idLimit; the totals are not). Read-only; to WRITE the intersection curve as a line mesh use mesh_derive kind findIntersections, and to select the offending facets in the viewer use the Mesh-analysis panel. The fix for a self-intersecting surface is not automatic: repair it (mesh_transform repairSurface) or remesh it.",
      inputSchema: {
        path: meshPath,
        otherPath: z.string().optional().describe("A second surface file: report where the two meet instead of self-intersections"),
        maxPairs: z.number().int().nonnegative().optional().describe("Keep at most this many facet pairs (0/omitted = all); the counts still cover every pair"),
        idLimit: z.number().int().nonnegative().optional().describe("Entity ids returned per kind (default 100)"),
        includeSegments: z.boolean().optional().describe("Also return the intersection curve as {points, lines} (default false)"),
      },
    },
    runCancellable(meshIntersections)
  );

  server.registerTool(
    "mesh_check_tetrahedra",
    {
      description:
        "Counts the inverted (negative volume), degenerate (volume ~ 0) and overlapping tetrahedra of a mesh's Tetrahedra3D4N / Tetrahedra3D10N cells (meshio++ >= 19.0.0), with the smallest and largest signed volume and valid (true = none of the three). Counts only: the kernel does not name the cells. Read-only; a mesh without tetrahedra is refused. To repair inverted tetrahedra use mesh_transform untangle, or regenerate with octreeMesh/tetrahedralize (volumeFix is on by default).",
      inputSchema: {
        path: meshPath,
        zeroVolumeFactor: z.number().nonnegative().optional().describe("A volume under this fraction of the longest edge cubed counts as zero (default 1e-6)"),
      },
    },
    runCancellable(meshCheckTetrahedra)
  );

  server.registerTool(
    "mesh_mass_properties",
    {
      description:
        "Volume (or area), mass, centre of mass, inertia tensor, principal moments and axes and radii of gyration (meshio++ >= 21.0.0 massProperties), for the whole mesh and for each SubModelPart. Integrates the volume cells; a mesh without them is read as a closed surface enclosing a body, or with `thickness` as a shell. Density: `density`, else the scalar Elemental `densityField`, else each cell's Properties DENSITY when all cells have one, else 1 (mass equals the measure); `densitySource` says which. Units are those of the mesh and density, none is assumed. An open surface without a thickness is refused; a SubModelPart that cannot be measured is listed in `skipped`. Read-only.",
      inputSchema: {
        path: meshPath,
        density: z.number().positive().optional().describe("One density for every cell"),
        densityField: z.string().optional().describe("Scalar Elemental field giving each cell's density"),
        part: z.string().optional().describe("Measure one SubModelPart (slash path) only"),
        perPart: z.boolean().optional().describe("Also report each SubModelPart (default true)"),
        thickness: z.number().positive().optional().describe("Treat surface cells as a shell of this thickness"),
        about: z.enum(["centroid", "origin"]).optional().describe("Point the inertia is taken about (default centroid)"),
      },
    },
    runCancellable(meshMassProperties)
  );

  server.registerTool(
    "mesh_geodesic_path",
    {
      description:
        "Shortest path ALONG the surface between two nodes (meshio++ >= 21.0.0 shortestPath): its length, the straight-line distance, the polyline points and the arc length at each. `dijkstra` (default) follows mesh edges and also returns node ids (and, with `variable`, the Nodal field sampled along them); `heat_trace` crosses faces and is closer to the true geodesic. A solid is measured on its boundary skin. Read-only.",
      inputSchema: {
        path: meshPath,
        from: z.number().int().positive().describe("Start node id"),
        to: z.number().int().positive().describe("End node id"),
        method: z.enum(["dijkstra", "heat_trace"]).optional(),
        variable: z.string().optional().describe("Nodal field to sample along a dijkstra path"),
      },
    },
    runCancellable(meshGeodesicPath)
  );

  server.registerTool(
    "mesh_critical_points",
    {
      description:
        "Local minima, maxima and saddle points of a Nodal field at the mesh nodes (piecewise-linear classification over each node's neighbours; a vector field uses its magnitude or `component`). Saddles are reported for interior nodes only; ties break on node id. Returns at most `limit` points (default 200). With `hotSpots` it returns instead the separate places where the field peaks, ranked, each with its SubModelParts: peaks closer than `distance`, or with a dip between them smaller than `drop` (share of the field's range, default 0.05), count as one; `refinedPaths` (the same case on finer meshes, coarsest first) matches them by place, gives the change, and marks `stillGrowing` for a peak that rose on every one (possibly a sharp corner; one mesh alone never earns it). Read-only.",
      inputSchema: {
        path: meshPath,
        variable: z.string().describe("Nodal field"),
        component: z.number().int().nonnegative().optional().describe("Vector component (default magnitude)"),
        limit: z.number().int().positive().optional(),
        hotSpots: z
          .object({
            distance: z.number().nonnegative().optional(),
            drop: z.number().min(0).max(1).optional(),
            limit: z.number().int().positive().optional(),
            refinedPaths: z.array(z.string()).optional(),
            matchDistance: z.number().positive().optional(),
            tolerance: z.number().nonnegative().optional(),
          })
          .optional(),
      },
    },
    runCancellable(meshCriticalPoints)
  );

  server.registerTool(
    "mesh_contact_pairs",
    {
      description:
        "Slave-node to master-facet pairing for a contact definition (meshio++ >= 20.1.0 contactPairs). `slavePart` is the SubModelPart whose NODES are the slave points and `masterPart` the SubModelPart whose CELLS (elements or conditions) are the master facets; both are slash paths. Each pair reports the slave node id, the master entity (kind and id), the facet and sub-facet, the gap (signed distance along the master normal), the closest point, the master normal and the local coordinates. A slave node with no master within `tolerance` is listed in `unmatched` (ids), never given a gap of 0; requireComplete makes any unmatched node an error. With `outputPath` (.json or .csv) every pair is written; the reply returns at most `limit` pairs (default 200). Read-only: nothing in the mesh changes.",
      inputSchema: {
        path: meshPath,
        slavePart: z.string().describe("SubModelPart path whose nodes are the slave points"),
        masterPart: z.string().describe("SubModelPart path whose cells are the master facets"),
        tolerance: z.number().min(0).optional().describe("Largest slave-to-master distance that still pairs (default: the kernel's own)"),
        requireComplete: z.boolean().optional().describe("Fail when any slave node finds no master"),
        limit: z.number().int().nonnegative().optional().describe("Pairs returned in the reply (default 200); the file always holds every pair"),
        outputPath: z.string().optional().describe("Write every pair to this .json or .csv file"),
      },
    },
    runCancellable(meshContactPairs)
  );

  server.registerTool(
    "mesh_free_motions",
    {
      description:
        "How a loose part can still move: for each connected body, the rigid motions (slides, turns about an axis, combined ones) that the given supports allow. Each support names a SubModelPart and the directions it holds (all three when omitted). With `outputPath` the mesh is written with one Nodal vector field per motion (FREE_MOTION_1, …) that the mode animation can play. It reads supports only: nothing is solved and a mechanism inside a body is not detected; a support naming a missing or empty SubModelPart is listed in `unread` and not counted.",
      inputSchema: {
        path: meshPath,
        supports: z.array(z.object({ part: z.string(), directions: z.array(z.enum(["x", "y", "z"])).optional() })).describe("Held SubModelParts"),
        outputPath: z.string().optional().describe("Write the mesh with one displacement field per free motion"),
        provenance: z.enum(["auto", "sidecar", "none"]).optional(),
        verify: z.boolean().optional(),
      },
    },
    runCancellable(meshFreeMotions)
  );

  server.registerTool(
    "mesh_flow_scorecard",
    {
      description:
        "Flow mesh scorecard: checks wall cell size, cells across the thinnest body dimension, first-layer height, growth ratio between neighbours, near-field size, wake size, and (when a y+ field is present) wall-area shares in <5, 5-30, 30-300, >300 bands stating cell-centre vs first-node location. Default limits follow SimWB practical rules (wall <=1.5%, >=4 cells across thinnest part, growth <=1.6 p99, near field <=5%, wake <=8%) and can be overridden. Rows without a named body or y+ field report not_checked.",
      inputSchema: {
        path: meshPath,
        bodyPart: z.string().optional().describe("SubModelPart naming the body wall surface"),
        flowDirection: z.array(z.number()).length(3).optional().describe("Flow direction vector (default [1, 0, 0])"),
        yPlusVariable: z.string().optional().describe("Optional explicit y+ field name"),
        limits: z.object({
          wallSizeFraction: z.number().positive().optional(),
          minCellsAcrossThin: z.number().positive().optional(),
          growthP99: z.number().positive().optional(),
          nearFieldSizeFraction: z.number().positive().optional(),
          wakeSizeFraction: z.number().positive().optional(),
        }).optional(),
      },
    },
    runCancellable(meshFlowScorecard)
  );

  server.registerTool(
    "mesh_measure",
    {
      description:
        "Metrology on a scan or mesh (meshio++ >= 20.0.0): builds ELEMENTS (planes, spheres, cylinders, points, lines…) fitted from named regions, seed points or patches, or constructed from other elements, then evaluates DIMENSIONS (distances, angles, diameters) and GD&T tolerances (flatness, cylindricity, position…) against limits, all from a JSON spec; returns the kernel's report (each element's fit, each dimension's measured value and pass/fail) and numFail. Give spec (an object or its JSON text) or specPath. Read-only; a malformed spec or an element that cannot be built is an error naming it.",
      inputSchema: {
        path: meshPath,
        spec: z.union([z.string(), z.record(z.string(), z.unknown())]).optional().describe("The measurement spec, as an object or JSON text, e.g. {elements:[{name:'A',type:'plane',fit:{region:'Top'}}],dimensions:[...]}"),
        specPath: z.string().optional().describe("A JSON file holding the spec"),
      },
    },
    runCancellable(meshMeasure)
  );

  server.registerTool(
    "mesh_symmetry_plane",
    {
      description:
        "The plane a mesh or scan is most nearly symmetric about (meshio++ >= 20.0.0): returns its origin and unit normal, the rms of the mirrored points, the share of points that mirror within tolerance and the candidate chosen. A plane reaching less than minShare is an error rather than a guess. Read-only. Use it to find the mirror plane before mesh_derive mirror, or to check a part is symmetric.",
      inputSchema: {
        path: meshPath,
        seedOrigin: z.array(z.number()).length(3).optional(),
        seedNormal: z.array(z.number()).length(3).optional(),
        tolerance: z.number().positive().optional().describe("Mirror tolerance (default: a fraction of the bounding-box diagonal)"),
        minShare: z.number().min(0).max(1).optional(),
        maxSamples: z.number().int().positive().optional(),
        maxIterations: z.number().int().positive().optional(),
      },
    },
    runCancellable(meshSymmetryPlane)
  );

  server.registerTool(
    "mesh_fit_cad_iterate",
    {
      description:
        "Reconstruct a CAD solid from a surface scan in rounds (meshio++ >= 20.0.0): segments the scan, fits primitives, builds a solid and re-measures the scan's deviation from it, refining the worst faces until the target share is within tolerance or the rounds run out. options are the kernel's (targetWithin, targetExplained, maxRounds, segmentTolerance, fitTolerance, partClass any|analytic|cast|freeform, backend auto|occt|native, stepPath…). Returns the per-round share within tolerance / explained / Hausdorff max, whether the target was met and why it stopped. With outputPath the solid is written as a mesh (.step keeps exact geometry on the full artifact). Can take a while on a large scan.",
      inputSchema: {
        path: meshPath,
        options: z.record(z.string(), z.unknown()).optional(),
        outputPath: z.string().optional(),
        provenance: z.enum(["auto", "sidecar", "none"]).optional(),
        verify: z.boolean().optional(),
      },
    },
    runCancellable(meshFitCadIterate)
  );

  server.registerTool(
    "mesh_adapt",
    {
      description:
        "Adaptive remeshing recipe (roadmap item 67): from a result mesh and a Nodal field `variable`, computes the error indicator (`mode:\"error\"`, default) or Hessian curvature (`mode:\"hessian\"`), bounds the target element size by [hMin, hMax] (scaling to `targetElements` when given), adapts the mesh with MMG, re-evaluates rule-defined SubModelParts (item 66) or carries memberships through MMG refs, and writes the adapted mesh (`outputPath`) with the source result's SHA-256 hash. Optionally writes `sizeMapPath` in CAD-Preview's size-map JSON format. Reports metricBounds, elementCounts (before/after/target), and subModelParts carry-over.",
      inputSchema: {
        path: meshPath,
        outputPath: z.string().describe("Where to write the adapted mesh"),
        variable: z.string().describe("Nodal field name to adapt to"),
        mode: z.enum(["error", "hessian"]).optional().describe("Adaptation driver: error (default) or hessian"),
        hMin: z.number().positive().describe("Minimum target element size"),
        hMax: z.number().positive().describe("Maximum target element size"),
        targetElements: z.number().positive().optional().describe("Optional target element count"),
        sizeMapPath: z.string().optional().describe("Optional path to write CAD-Preview JSON size map"),
        provenance: z.enum(["auto", "sidecar", "none"]).optional(),
        verify: z.boolean().optional(),
      },
    },
    runCancellable(meshAdapt)
  );

  server.registerTool(
    "mesh_graph",
    {
      description:
        "The connectivity graph of a mesh (meshio++ >= 18.1.0), for partitioners, reordering and sparsity analysis: kind 'node' (nodes joined by a cell edge, default), 'clique' (nodes sharing a cell — the finite-element sparsity pattern) or 'cell' (cells sharing a facet, numbered block-major). Returns the vertex and edge counts, the degree range and the BANDWIDTH of the current numbering (compare it with mesh_transform's reorder rcm). With outputPath it also writes a METIS (.graph) or Scotch (.grf) file; vertices are 0-based positions in the stored order, not Kratos ids, and the file is 1-based as the format requires. Read-only: the mesh is never changed.",
      inputSchema: {
        path: meshPath,
        kind: z.enum(["node", "clique", "cell"]).optional().describe("Which graph (default node)"),
        outputPath: z.string().optional().describe("Write a METIS (.graph) or Scotch (.grf) file here"),
        outputFormat: z.enum(["metis", "scotch"]).optional().describe("Force the graph file format instead of reading it from the extension"),
      },
    },
    runCancellable(meshGraphTool)
  );

  server.registerTool(
    "mesh_curvature",
    {
      description:
        "Discrete curvature of a SURFACE mesh (triangles/quads; a solid is refused — extract its boundary with mesh_extract_skin): per-node mean H, Gaussian K and optionally the principal curvatures k1 >= k2, via meshio++. Returns per-field statistics (min/max/mean and the number of nodes with a defined value), the sum of the angle defects against 2*pi*chi (Gauss-Bonnet — their difference gaussBonnetResidual is ~0 for a sound closed surface and absent for an open one), the boundary/isolated/degenerate node counts and the watertight counts. A sphere of radius R reads H = 1/R and K = 1/R^2. The SIGN of H follows the winding: a uniformly inside-out surface reads -1/R, and a mesh whose faces disagree on winding is flagged in warnings (fix it with mesh_transform's repairSurface first). Boundary nodes of an open surface have no curvature and count as gaps unless includeBoundary is set. Read-only: to write the fields onto the mesh (CURVATURE_MEAN, CURVATURE_GAUSSIAN, CURVATURE_K1/K2 — usable in remesh sizing formulas) run mesh_transform's curvature op.",
      inputSchema: {
        path: meshPath,
        mean: z.boolean().optional().describe("Mean curvature (default true)"),
        gaussian: z.boolean().optional().describe("Gaussian curvature (default true)"),
        principal: z.boolean().optional().describe("The two principal curvatures (default false)"),
        dualArea: z.enum(["mixed-voronoi", "barycentric"]).optional()
          .describe("Per-node dual area the curvatures are divided by (default mixed-voronoi)"),
        includeBoundary: z.boolean().optional().describe("Also compute boundary nodes (default false: they are gaps)"),
      },
    },
    runCancellable(meshCurvature)
  );

  server.registerTool(
    "mesh_recover_flux",
    {
      description:
        "See where a support or wall carries its load. Kratos reports reactions (REACTION, REACTION_FLUX) as nodal LOADS, which can be summed but not seen as a per-area field. This recovers a traction / flux field on the surface Conditions of a SubModelPart (3/6-node triangles consistently, 4-node quadrilaterals lumped) by the consistent boundary-mass projection M t = F, solved per component by Jacobi-preconditioned CG. Dividing by a lumped area would show spots on a quadratic face (the corner loads of a uniform traction are zero); this does not. The integral of the recovered field over the whole part equals the reaction sum (reported as integralError). Over a subset of the faces it is that subset's integral, which equals that subset's reactions only where the cut does not split a node's load. The result is a DERIVED field (default <variable>_RECOVERED), labelled as recovered, never written into the source data; outputPath writes the mesh carrying it.",
      inputSchema: {
        path: meshPath,
        part: z.string().describe("SubModelPart path whose surface Conditions are the faces"),
        variable: z.string().describe("Nodal field of nodal loads (scalar or vector), e.g. REACTION or REACTION_FLUX"),
        output: z.string().optional().describe("Output field name (default <variable>_RECOVERED)"),
        outputPath: z.string().optional().describe("Write the mesh carrying the recovered field here"),
      },
    },
    runCancellable(meshRecoverFlux)
  );

  server.registerTool(
    "mesh_ale_quality",
    {
      description:
        "Did the mesh solver keep a moving (ALE) mesh valid? For every frame of a time series, measures each Element of the top dimension (volume cells, else planar xy surface cells) on its deformed coordinates (coordinates + the nodal displacement, default MESH_DISPLACEMENT) and compares it with the SAME element at the first frame, so an intentionally graded mesh is not flagged: measureRatio = signed measure / reference (<= 0 means flat or inverted) and shapeRatio = signed mean-ratio quality / reference quality (1 = as good as at the start, negative = inverted). Returns per frame the inverted count and ids (capped at 50), the lowest ratios and the worst element, plus the overall worstFrame. A frame with a different element set or no displacement field is an error row, not compared by position. Read-only; .csv outputPath writes the table.",
      inputSchema: {
        path: meshPath,
        variable: z.string().optional().describe("Nodal displacement vector field (default MESH_DISPLACEMENT)"),
        outputPath: z.string().optional().describe("Write the per-frame table as .csv"),
      },
    },
    runCancellable(meshAleQuality)
  );

  server.registerTool(
    "case_modes",
    {
      description:
        "Effective modal mass of an eigen result (roadmap item 89): reads each frame's mode shape (default: the DISPLACEMENT/MODE/EIGEN nodal vector field) as one mode, builds lumped nodal masses from element volumes × density (Properties DENSITY, else the density argument), and reports per mode the frequency (from the step label), effective mass and fraction per global direction, cumulative fraction, and excitation-band flags (band ± margin). Modes whose lumped φᵀMφ is not 1 (eigenvectors not mass-normalised — re-run with normalize_eigenvectors_with_mass_matrix on) get no mass columns, with the reason. 3D meshes only. Warnings carry the cumulative < threshold (default 90%) rule of thumb per loaded direction. Read-only; .csv outputPath writes the table.",
      inputSchema: {
        path: meshPath,
        variable: z.string().optional().describe("Mode-shape Nodal vector field (default: auto-discovered DISPLACEMENT/MODE/EIGEN)"),
        density: z.number().positive().optional().describe("Density when the mesh Properties carry none"),
        band: z.tuple([z.number(), z.number()]).optional().describe("Excitation band [lo, hi] in Hz to flag"),
        bandMargin: z.number().nonnegative().optional().describe("Band widening fraction (default 0.1)"),
        threshold: z.number().min(0).max(1).optional().describe("Cumulative-fraction rule of thumb (default 0.9)"),
        outputPath: z.string().optional().describe("Write the modes table as .csv"),
      },
    },
    runCancellable(caseModes)
  );

  server.registerTool(
    "mesh_frequency_response",
    {
      description:
        "Peak response of a harmonic sweep (roadmap item 110): for every frame of a complex (real/imaginary) result series — or a modal amplitude/phase series (single DISPLACEMENT magnitudes with phase packed in REACTION, bare numeric frame labels read as angular frequency omega) — the peak displacement amplitude and acceleration amplitude (ω²·|u|) over the whole mesh or a SubModelPart, at the frequency its label states (f=/freq= Hz, omega=, EIGENVALUE λ→√λ/2π). Modal rows also carry phasePeakRad (phase of the largest component at the peak node). With stressVariable + an explicit tensor layout, also the peak von Mises amplitude sqrt(vm(re)²+vm(im)²) (stated derived quantity). eigenFrequencies annotates the nearest mode per row and flags sweep past the highest known mode. Read-only; .csv outputPath writes the peak table.",
      inputSchema: {
        path: meshPath,
        variable: z.string().optional().describe("Complex-pair base Nodal field (auto-discovered from _REAL/_IMAG-style pairs when absent; unpaired single field with a phase field reads as a modal amplitude/phase series)"),
        phaseVariable: z.string().optional().describe("Phase field for a modal amplitude/phase series (default: REACTION for DISPLACEMENT)"),
        stressVariable: z.string().optional().describe("Stress tensor base field for von Mises peaks (requires layout)"),
        regions: z.array(z.string()).optional().describe("SubModelPart paths to peak over (default: whole mesh)"),
        layout: z.union([z.literal("full3x3"), z.literal("full2x2"), z.record(z.string(), z.number())]).optional().describe("Tensor layout for von Mises (never inferred)"),
        shear: z.enum(["tensor", "engineering"]).optional(),
        eigenFrequencies: z.array(z.number()).optional().describe("Known eigenfrequencies [Hz] for nearest-mode annotation"),
        frequencies: z.array(z.number()).optional().describe("Explicit sweep frequencies [Hz], one per frame in order (VTK series labels are step numbers, not times)"),
        outputPath: z.string().optional().describe("Write the peak table as .csv"),
      },
    },
    runCancellable(meshFrequencyResponse)
  );

  server.registerTool(
    "mesh_fit_primitives",
    {
      description:
        "Name the boundaries of a SURFACE mesh by shape (a solid is refused — extract its boundary with mesh_extract_skin first). Segments the surface into smooth patches (featureAngle, default 30 degrees; method angle|primitive) unless it already carries SEGMENT_PATCH, then fits a plane, sphere, cylinder, cone or torus to each patch via meshio++ fitPrimitives and reports per patch: the primitive (or none), the cell count, the fraction of facets within tolerance, rms and max distance, and for planes/spheres/cylinders the point, axis/normal and radius ('these four patches are cylinders of radius 5'). Cone and torus parameters are returned raw. tolerance is relative to the bounding-box diagonal unless relative is false. Read-only; with outputPath the mesh is written carrying the integer FIT_PRIMITIVE cell field (1 plane, 2 sphere, 3 cylinder, 4 cone, 5 torus, 0 unfitted, -1 off the surface) so patches can be coloured by type.",
      inputSchema: {
        path: meshPath,
        featureAngle: z.number().min(0).max(180).optional().describe("Dihedral degrees above which an edge separates patches (default 30)"),
        method: z.enum(["angle", "primitive"]).optional(),
        tolerance: z.number().positive().optional(),
        relative: z.boolean().optional(),
        minInlierFraction: z.number().min(0).max(1).optional(),
        types: z.array(z.enum(["plane", "sphere", "cylinder", "cone", "torus"])).optional(),
        usedPoints: z.enum(["auto", "all", "3sigma", "2sigma", "1sigma"]).optional().describe("meshio++ >= 20.0.0: trim the points each fit uses by sigma (default auto)"),
        criterion: z.enum(["least_squares", "minimum_zone", "min_circumscribed", "max_inscribed"]).optional().describe("meshio++ >= 20.0.0: the reference planes, spheres and cylinders are refitted under (default least_squares)"),
        outputPath: z.string().optional().describe("Write the mesh with the FIT_PRIMITIVE field here"),
      },
    },
    runCancellable(meshFitPrimitives)
  );

  server.registerTool(
    "mesh_compare",
    {
      description:
        "Compare two meshes and their fields, matched by ENTITY ID (so the two must share an id space — a re-run, an edit, a restart; the comparison is order-free). Native rather than meshio++'s diff, which would compare a lossy conversion that has already lost ids, kinds, Properties and SubModelParts. Reports a verdict (identical / equal within tolerance / different, where a value is equal when |a-b| <= atol + rtol*|b|), node counts/only-in-A/only-in-B/moved and the max coordinate difference with the worst node id, per-kind entity counts (Elements, Conditions and Geometries are independent id spaces) with changed connectivity (node ORDER is the winding, so a rotated node list counts) and changed cell type, block names only in A/B, SubModelParts only in A/B and per-part membership differences (which upstream diff ignores), and per field: max/mean/RMS |a-b| (the Euclidean norm of the row difference for a vector), max relative error, the id of the worst row, rows outside tolerance, and ids present in only one mesh — a coverage gap, NEVER compared as 0; a non-finite value is likewise a gap. With `variable` it also compares that one field (kind default Nodal; `sourceVariable` if B names it differently) either by id or with correspondence \"spatial\": B's NODAL field is point-sampled (barycentric, through meshio++ interpolate — NOT the mass-preserving transferField) at A's nodes, for two different discretizations of the same domain; a node outside B, or whose sampling cell touches a node with no value, is uncovered (counted, gap in the output) — for a surface B, a point is covered when it projects inside a cell, its distance off the surface is not checked. Cell fields cannot be sampled spatially (move them to the nodes with averageField first). With `outputPath` it writes mesh A carrying <base>_DIFF (signed a-b), <base>_ABS (norm of the difference) and <base>_REL (relative, a gap where |b| = 0) — the difference mesh, identical to mesh_transform's compareField op.",
      inputSchema: {
        hausdorff: z.boolean().optional().describe("Include sampled Hausdorff surface distances"),
        faceSamples: z.number().int().nonnegative().optional(),
        pathA: meshPath,
        pathB: meshPath,
        atol: z.number().nonnegative().optional().describe("Absolute tolerance (default 0)"),
        rtol: z.number().nonnegative().optional().describe("Relative tolerance (default 0)"),
        variable: z.string().optional().describe("A field of mesh A to compare in detail (and to write difference fields for)"),
        kind: z.enum(["Nodal", "Elemental", "Conditional"]).optional().describe("Where `variable` lives (default Nodal)"),
        sourceVariable: z.string().optional().describe("The field's name in mesh B, when it differs"),
        correspondence: z.enum(["id", "spatial"]).optional()
          .describe("id (default) matches entities by id; spatial point-samples B's nodal field at A's nodes"),
        output: z.string().optional().describe("Base name for the difference fields (default: the variable)"),
        outputPath: z.string().optional().describe("Write mesh A with the difference fields here (needs `variable`)"),
        provenance: z.enum(["auto", "sidecar", "none"]).optional().describe("Provenance for the written difference mesh; report is returned regardless."),
        verify: z.boolean().optional().describe("Re-read the written difference mesh and grade its export report."),
      },
    },
    runCancellable(meshCompare)
  );

  // Shared by every tool that writes a mesh (former roadmap item 6, delivered 2026-10-01): the reply carries
  // an export `report`, and these two arguments say what else to do about it.
  const provenanceArg = z
    .enum(["auto", "sidecar", "none"])
    .optional()
    .describe(
      "Where the export records its provenance. auto (default): embed in formats with a safe header/comment slot, including native MDPA/VTK XML/OBJ/PLY and the 255-character legacy VTK title; sidecar: also write `<output>.kratosexport.json` (full report, or per-step roll-up for a collection); none: record no new provenance. STL and temporal XDMF have no embedding slot. Reports are returned regardless and say what actually happened."
    );
  const verifyArg = z
    .boolean()
    .optional()
    .describe(
      "Re-read the written file and grade every claim in `report` against it (verified true/false per category, discrepancies under `report.unexpected`). Costs one extra read; without it categories are the format's measured expectation, `unverified` where no measurement covers this mesh."
    );

  const windTunnelShape = {
    bodyPath: z.string().describe("The body surface: an STL, OBJ or PLY file (or any mesh with a surface), in its own unit"),
    unit: z.union([z.enum(["m", "cm", "mm", "in", "ft"]), z.number().positive()]).optional()
      .describe("The body file's length unit, or metres per unit. Default metres. A model in millimetres read as metres is the usual mistake: the plan reports the measured size"),
    rotation: z.array(z.number()).length(3).optional().describe("Euler angles in degrees (about x, then y, then z) turning the body so the flow runs along +X and up is +Z"),
    bodies: z.array(z.object({
      path: z.string().describe("The body surface file (STL, OBJ, PLY, or any mesh with a surface)"),
      unit: z.union([z.enum(["m", "cm", "mm", "in", "ft"]), z.number().positive()]).optional().describe("The body file's length unit, or metres per unit. Default metres"),
      rotation: z.array(z.number()).length(3).optional().describe("Euler angles in degrees (about x, then y, then z) turning the body so the flow runs along +X and up is +Z"),
      position: z.array(z.number()).length(3).optional().describe("Tunnel-frame position of the body centre in metres (default [0,0,0]). Bodies must not overlap or touch: a pair closer than twice the surface size is refused"),
      name: z.string().optional().describe("Label for the plan and report; the wall parts are Body_1…n regardless"),
    })).optional().describe("Several bodies instead of one: each is placed (unit, rotation, then position) and the tunnel is built around their union, with one wall part per body and per-body monitors. Either this or bodyPath"),
    tunnel: z.object({
      upstream: z.number().positive().optional().describe("Distance in front of the body, in body lengths (default 3)"),
      downstream: z.number().positive().optional().describe("Distance behind the body, in body lengths (default 6)"),
      side: z.number().positive().optional().describe("Distance to each side wall, in body widths (default 4)"),
      top: z.number().positive().optional().describe("Distance above the body, in body heights (default 5)"),
      bottom: z.number().positive().optional().describe("Distance below a free-air body, in body heights (default 5)"),
      ground: z.enum(["free", "slip", "noslip", "moving"]).optional().describe("free: no floor effect; slip/noslip/moving: a floor under the body (moving = moving ground at the stream speed)"),
      clearance: z.number().nonnegative().optional().describe("Gap between the lowest point of the body and the floor, in metres (ground modes other than free)"),
      halfModel: z.boolean().optional().describe("Mesh only y >= 0 and close the cut with a symmetry plane (the body must be symmetric about y = 0)"),
    }).optional(),
    flow: z.object({
      speed: z.number().positive().describe("Free-stream speed in m/s"),
      density: z.number().positive().optional().describe("kg/m³ (default air at 20 °C, 1.204)"),
      viscosity: z.number().positive().optional().describe("Dynamic viscosity in Pa·s (default air at 20 °C, 1.825e-5)"),
      turbulenceIntensity: z.number().min(0).max(1).optional().describe("Free-stream turbulence intensity as a fraction (default 0.01); sets the inlet and initial turbulence of a RANS case"),
      turbulence: z.enum(["none", "k_epsilon", "k_omega", "k_omega_sst"]).optional().describe("Turbulence model of the prepared case. none (default): the Fluid problemtype with a wall law. k_epsilon / k_omega / k_omega_sst: the Turbulent Flow (RANS) problemtype with the logarithmic wall function on the body (body-fitted mesh only; steady)"),
      turbulenceLength: z.number().positive().optional().describe("Turbulence length scale at the inlet in metres (default 1% of the body length); used by a RANS model"),
    }),
    mesh: z.object({
      mode: z.enum(["bodyFitted", "embedded"]).optional().describe("bodyFitted (default): carve the body out and build a wall layer. embedded: keep the surface unfitted and write the signed DISTANCE for the Embedded Fluid problemtype"),
      surfaceSize: z.number().positive().optional().describe("Cell size along the body wall in metres (default body length / 80)"),
      farSize: z.number().positive().optional().describe("Largest cell size in metres (default body length / 2)"),
      yPlus: z.number().positive().optional().describe("Target y+ of the first node row (default 50; 30–100 suits a wall function)"),
      firstHeight: z.number().positive().optional().describe("First node row height in metres; overrides the y+ estimate"),
      growth: z.number().min(1).optional().describe("Layer growth ratio (default 1.2)"),
      maxAspect: z.number().min(1).optional().describe("Largest along/across cell size ratio in the layer (default 50)"),
      fit: z.number().positive().optional().describe("Surface fit as a fraction of the body length (default 0.003)"),
      carveFactor: z.number().min(0.2).max(1).optional().describe("The carve uses cells this fraction of the surface size (default 0.7); smaller follows sharp edges better and costs more"),
      wakeLength: z.number().nonnegative().optional().describe("Wake refinement length behind the body, in body lengths (default 2; 0 = none)"),
      wakeSize: z.number().positive().optional().describe("Cell size in the wake in metres (default far size / 4)"),
      regions: z.array(z.union([
        z.object({ shape: z.literal("box"), min: z.array(z.number()).length(3), max: z.array(z.number()).length(3), size: z.number().positive(), growth: z.number().min(0).optional() }),
        z.object({ shape: z.literal("cone"), start: z.array(z.number()).length(3), end: z.array(z.number()).length(3), radiusStart: z.number().min(0), radiusEnd: z.number().min(0), size: z.number().positive(), growth: z.number().min(0).optional() }),
        z.object({ shape: z.literal("ellipsoid"), center: z.array(z.number()).length(3), radii: z.array(z.number()).length(3), size: z.number().positive(), growth: z.number().min(0).optional() }),
      ])).optional().describe("Extra refinement regions in tunnel metres (box, cone/frustum, ellipsoid), each size inside growing with the distance outside; any region replaces the wake box"),
      snap: z.boolean().optional().describe("Sobolev wall snap after the carve (default true): project the wall onto the surface and smooth it with the far-field pinned, keeping the largest clean sub-step; false keeps the carve as the wall"),
      maxTetrahedra: z.number().int().positive().optional().describe("Refuse a plan expecting more tetrahedra than this (default 3 000 000)"),
      sdfMaxTriangles: z.number().int().positive().optional().describe("A body with more triangles is simplified for the distance sampling only (default 300 000)"),
    }).optional(),
  };
  server.registerTool(
    "wind_tunnel_plan",
    {
      description:
        "PLAN a virtual wind tunnel around a body surface without meshing anything: the body as measured (size, area, frontal area, whether it is closed), the tunnel extents and blockage, the flat-plate boundary layer (Reynolds number, friction velocity, first-cell height for the target y+, layers), the sizes, an estimate of the tetrahedra, memory and time, the ordered steps, warnings and errors (a plan with errors cannot run). Read-only. Use it to tune the parameters before wind_tunnel_generate.",
      inputSchema: windTunnelShape,
    },
    runCancellable(windTunnelPlanTool)
  );
  server.registerTool(
    "wind_tunnel_generate",
    {
      description:
        "Build a virtual wind tunnel from a body surface in a few steps: a graded background lattice, distance-driven refinement (with a wake box), a level-set carve of the body, the named parts (Fluid, Body, Inlet, Outlet, Floor, Ceiling, SideLow/SideHigh or Symmetry), a stretched wall layer (MMG makes stretched tetrahedra, not prisms), hard mesh checks and a measured wall fit, then writes <stem>.mdpa, the placed <stem>_body.stl, <stem>.kratosvwt.json (parameters, report) and <stem>.kratoscase.json (the prepared Fluid — or Embedded Fluid — case: inlet, outlet, slip/no-slip walls, wall law, time stepping, force and coefficient monitors). With generateCase it also writes ProjectParameters.json, the materials file and MainKratos.py. Refuses to overwrite unless overwrite is true. Long: a few hundred thousand tetrahedra take about a minute, a few million many minutes; cancelling stops between steps. The flow is turbulent at wind-tunnel Reynolds numbers and no turbulence model is applied; the report says so.",
      inputSchema: {
        ...windTunnelShape,
        outputFolder: z.string().describe("Folder for the mesh, the body, the recipe and the case state (created if missing)"),
        stem: z.string().optional().describe("File stem (default \"tunnel\")"),
        overwrite: z.boolean().optional().describe("Replace existing files of that stem"),
        generateCase: z.boolean().optional().describe("Also write the solver files through case_generate"),
      },
    },
    runCancellable(windTunnelGenerate)
  );

  server.registerTool(
    "mesh_derive",
    {
      description:
        "Write a NEW mesh derived from the opened one — not an edit (nothing is written back to the input; use mesh_transform for edits) and the same class as mesh_extract_skin. kind \"slice\" cuts the mesh's own cells with the plane through `origin` with `normal` (meshio++ slice) and gives the cross-section as triangles/quads; kind \"isosurface\" contours the NODAL field `variable` at each of `values` (a cell field is refused — average it first; `component` picks a vector's column, default the magnitude, which is approximate); both carry the interpolated nodal fields and per-cell fields of the parent cell, and tag every produced cell with SOURCE_ENTITY_ID / SOURCE_ENTITY_KIND (0 Elements, 1 Conditions, 2 Geometries) naming the cell of the input it was cut from (the isosurface adds ISO_VALUE and ISO_INDEX); node and cell ids are NEW, and named regions/SubModelParts do not carry over. kind \"threshold\" extracts the region where `variable` (of `fieldKind`, default Nodal) lies in an absolute `range` [lo, hi], or in `normalizedRange` [lo, hi] (0..1) of an explicit fixed `referenceRange` [lo, hi] — or of the frame's own range with referenceRange \"frame\", which changes the physical threshold from one time step to the next and is therefore opt-in. For a Nodal field `rule` \"all\" (default) needs every node of a cell in the window, \"any\" one; a cell field tests the cell's own value. The region KEEPS original ids, groups, fields and Properties: the Conditions and Geometries still lying on it stay, SubModelParts and fields are narrowed, and constraints reaching outside are dropped (counted in the summary). output \"skin\" returns the region's boundary surface instead (new ids). The summary states the selected share of the volume (or area, or length). Written to `outputPath` in the format its extension names (outputFormat picks an ambiguous flavour); .mdpa is legal but slice/isosurface cells carry meshio type names as block names, so prefer .vtu/.vtp/.stl/.ply for those. kind \"igaRefine\"/\"igaSample\" run the IGA kernel on the NURBS side channel the input CARRIES (set only by a read of a .cad.json, a .step/.igs file or an MFEM NURBS .mesh, and dropped by any applied edit, so the model must be unedited): refine h/p-refines the patches (subdivisions per knot span/direction, degree elevation, B-rep edge/trim controls) and sample tessellates them into Lagrange cells; both run on the lean build, keep the source untouched, and do NOT carry the channel on the result (write .cad.json/.mesh and reopen it to refine again). kinds \"findInterface\" / \"splitInterface\" / \"regionAdjacency\" (meshio++ >= 20.1.0) work on SubModelPaths of ELEMENTS: findInterface (options.regionA, options.regionB, optional mode conforming|proximity, gapTolerance, angleTolerance, overlapTolerance, master) writes the facets the two parts share as a triangle mesh carrying INTERFACE_GAP and INTERFACE_MEASURE; splitInterface (regionA, regionB, addCohesive default true) duplicates the nodes along the conforming interface and inserts zero-thickness cohesive cells (a new mesh, ids are not carried); regionAdjacency (options.regions, a list of part paths, default every region) writes the facets between every pair. kind \"decimateVolume\" (meshio++ >= 20.1.0) does the same for a mesh of LINEAR TETRAHEDRA (same ratio / targetFaces (read as a tetrahedron count) / maxError / placement / preserve* / frozenPart arguments; surviving tetrahedra keep their ids, properties and element values; boundary Conditions are kept only while the boundary is pinned, the default). kind \"decimate\" writes a SIMPLIFIED COPY of a triangle surface (quadric-error edge collapse, meshio++): give exactly one of `ratio` (the fraction of faces to KEEP), `targetFaces` or `maxError`; boundary and crease vertices are pinned by default (`preserveBoundary`, `preserveFeatures`/`featureAngle`, so an open patch keeps its outline exactly) and `frozenPart` pins a SubModelPart's nodes. Surviving faces ARE the source faces — they keep entity ids, kinds, block names, property ids and every elemental/conditional field value (never averaged) — while a node keeps the lowest id merged into it and its nodal fields are upstream's blend of the collapsed endpoints (exact for midpoint/endpoint placement, an approximation for optimal); SubModelParts are narrowed to survivors and constraints are dropped with a warning. The summary reports faces before/after, the achieved reduction and the largest collapse error (also as a share of the bounding-box diagonal). Refused by name for volume cells (extract the skin first), quads (simplexify first), higher-order cells, and lines/points mixed with the surface. kind \"tessellate\" writes a LINEAR COPY of the mesh's curved cells (6-node triangles, 8/9-node quads, 10-node tetrahedra, 27-node hexahedra) tessellated through their own shape functions at `levels` (0-5, default 2; the same core as the mesh_transform tessellate op, but the input keeps its curved cells and nothing is adopted in place): every other cell passes through unchanged, the first child keeps its parent's id and siblings take fresh ids, children keep the parent's property, SubModelParts and cell-field values, Nodal fields are interpolated onto the new nodes, and every Element/Condition carries SOURCE_ENTITY_ID (the id of the cell it was tessellated from; the field kind gives the entity kind). A mesh with no curved cells, or a request over 5 million cells, is refused by name. Three kinds SAMPLE SPACE instead of cutting the mesh, each producing a regular lattice (a hexahedral mesh): kind \"grid\" builds `dims` cells from `origin` with `spacing` and needs NO `path`; kind \"voxelize\" builds a lattice around the input's surface (its own faces, or the boundary skin of a solid) and keeps the cells whose centre is inside (fill \"inside\", default), that a triangle passes through (\"surface\"), or all of them (\"all\"), writing VOXEL_OCCUPANCY; kind \"sdfVolume\" samples the signed distance to that surface (negative inside) as the nodal field SDF_DISTANCE (or per cell with location \"center\"), on a dense lattice or an adaptive octree (sized by rootResolution/maxDepth, with hanging nodes). Size a lattice with exactly one of `resolution` / `cellSize` (a request over 2e7 cells is refused BEFORE any work with the cell/point counts and an approximate size); padding is absolute plus paddingRelative of the bounding-box diagonal. A non-closed surface makes the sign unreliable near its defects and the summary says so (winding-number tolerates small holes). A DENSE lattice — grid, sdfVolume with structure voxel, voxelize with fill all — may be written as `.vti` (VTK ImageData), which the unstructured writers cannot produce and which alone keeps the sdf:* header (origin, spacing, dims, structure); a partial lattice or an octree must be written as .vtu or another cell format. kind \"streamlines\" traces STEADY streamlines of the NODAL vector field `variable` (2 or 3 components; an elemental field is refused — average it first) through the frame that is read (`timeStep` picks a step of a multi-step file) and writes them as line cells: give exactly one seed source — `seedPoints` [[x,y,z],…], `seedLine` {from,to,count} (equidistant, ends included), `seedPlane` {origin,u,v,nu,nv} (a lattice origin + i/(nu-1)·u + j/(nv-1)·v) or `seedPart` (the nodes of a SubModelPart and its subtree). Integration is RK4 in ARC LENGTH through a pure-JS point locator (no meshio++), a step being `stepFraction` (default 0.25) of the containing cell's size; `direction` forward (default), backward or both (two lines per seed); the caps are `maxSteps` (default 2000, at most 100000), `maxLength` (default five bounding-box diagonals) and `maxSeeds` (default 1000, at most 10000 — more seeds are REFUSED rather than truncated), and `minSpeed` is the stagnation tolerance relative to the field's largest magnitude (default 1e-6). Every line ends for a stated reason — STREAM_TERMINATION 0 max length, 1 max steps, 2 left the domain, 3 stagnation point, 4 met a node with no value — and a seed that gives no segment (outside the domain, or at zero speed) is listed under `streamlines.rejected` with its reason rather than dropped; the reply carries the counts per reason. Output: one node per vertex, one Line2D2N per segment, nodal STREAM_SPEED / STREAM_VELOCITY / STREAM_ARCLENGTH and per-segment STREAM_LINE / STREAM_SEED (0-based) / STREAM_DIRECTION (+1 forward, -1 backward) / STREAM_TERMINATION; .vtu, .vtp or .vtk are the natural targets. Not transient pathlines: the field is frozen at one frame, and applied edits are not replayed (run mesh_transform first if the mesh should be edited). kind \"particleSeed\" fills a volume SubModelPart (`part`) with DEM spheres: `count` target spheres of `radius` (or per-candidate `radiusField`), placed by seeded rejection sampling inside the part's volume elements with a minimum centre distance of `minDistanceFactor` × the radii sum (default 1); output appends nodes, Sphere3D1N vertex elements and an Elemental RADIUS field (the shape sphere impostor rendering and DEM readers share). Same seed → same packing. kind \"generate\" makes a procedural mesh from nothing (no `path`): `shape` + `params` (rectangle, box, disk, uvSphere, icosaSphere, cylinder, referenceTriangle, ngon, annulus, lshape, plateWithHole, honeycomb, referenceCells, and since 17.23.0 line, circle, helix, spherePoints, boxPoints, tetraSphere, octaSphere, cubeSphere, geoSphere, torus, moebius, tube, cone, capsule, boxSurface, platonic, ball, sphericalShell, pipe, fichera, solidTorus; a `complete` param (true) adds every side region a shape can name; side regions such as xmin/rim/hole become SubModelParts). kind \"octreeMesh\" (meshio++ 17.13.0) meshes the INSIDE of a closed skin (the input's own surface faces, or the boundary of a solid) on a balanced octree: `options.output` tet (default, conforming graded tetrahedra), hex (all-hexahedra by the dual) or castellated (hexahedral leaves with surrogate-boundary faces); the summary states cells, leaves, dihedral range, scaled Jacobian, inverted cells and the boundary-to-skin distance, inside/boundary arrive as SubModelParts and SDF_DISTANCE as a nodal field. kind \"octree\" is the older adaptive octree (rootCells, minLevel/maxLevel, balance, fill; hanging nodes are not merged). kind \"cadSurface\" (17.13.0) triangulates the B-rep faces of a .cad.json (or STEP/IGES read) into one conforming surface with edges of about `targetSize`: one SubModelPart per face and a CAD_FACE field; a face that cannot be meshed is listed with its status and reason in the summary, never meshed wrong (`strict` fails instead). `cadOptions` (meshio++ 17.19.0–17.21.0) adds: `minAngle` (refine until every surface triangle's smallest angle reaches it, degrees under 60) with `smoothIterations`/`smoothMethod` (laplacian|odt) and `lopCorners` (lop acute corners instead of concentric shells; effective only with minAngle) and `poleRings`; `order` 1 (linear) or 2 (curved triangle6/line3 whose nodes lie on the surfaces; order 3 is refused — the extension cannot hold triangle10); sizing by `curvatureDeviation` (chord-to-surface distance) and `cellsAcrossGaps` (elements across the local feature size) graded by `grading`, per-face/per-edge sizes `faceSizes`/`edgeSizes` ({\"index\": size}, 0-based B-rep indices), and a size field read from another mesh (`backgroundPath` + `backgroundArray`, a one-component Nodal field, default \"size\"); `metric` mean|varying, `virtualEdges`, `virtualFaces`, `modelTolerances`, `reparamConditionNumber` (order 1 only). The reply carries a structured `cadSurface` report (counts, angle histogram, the angle bound met or the corners/poles that force smaller angles, edges limiting the size, virtual edges, reparametrised/merged faces, tolerance uses, lopped corners) beside the summary. Seven kinds (meshio++ 17.23.0) take their kernel options in `options` and write a new mesh from the open one: \"extrude\" sweeps a line/surface mesh along `direction` into numLayers of cells (quad→hexahedra, triangle→wedges); \"revolve\" sweeps it about an axis through an angle (360 closes the turn); \"mirror\" reflects the whole mesh in a plane (keepOriginal, weld on the plane); \"boundaryLayer\" grows prism/hex layers of `firstHeight` with `growth` from a closed triangle skin (solids use their skin); \"tetrahedralize\" fills a closed skin with tetrahedra (Netgen keeps the surface exactly but is not built into these artifacts, so the native octree mesher fits the boundary within a reported distance); \"errorSize\" turns a nodal/cell error array into a size field for `targetError`; \"checkConformity\" reports hanging nodes, T-junctions, partial overlaps and non-manifold facets and writes the mesh with per-cell flags. The result of each is a NEW mesh with new ids; the summary states counts, quality and any flipped or shrunk cells.",
      inputSchema: {
        path: meshPath.optional().describe("The input mesh (required for every kind except \"grid\", which is made from nothing)"),
        kind: z.enum(["featureEdges", "slice", "isosurface", "threshold", "decimate", "decimateVolume", "tessellate", "grid", "voxelize", "sdfVolume", "streamlines", "pathlines", "particleSeed", "igaRefine", "igaSample", "generate", "octreeMesh", "octree", "cadSurface", "extrude", "revolve", "mirror", "boundaryLayer", "tetrahedralize", "errorSize", "checkConformity", "findInterface", "splitInterface", "regionAdjacency", "adapt", "discretizeLevelset", "meshDomain", "metricFromHessian", "findIntersections", "tetToPoly", "convexHull", "delaunay2d", "delaunay3d", "reconstructSurface", "estimateNormals", "parameterize", "cutLevelSet", "cutQuadrature", "sections", "silhouette", "fitCurves", "clip", "thicken", "hollow", "exaggerate", "colorize", "profileSolid", "flowQuantities", "tensorInvariants"]),
        outputPath: z.string().describe("Where to write the derived mesh; the extension selects the format"),
        outputFormat: z.string().optional().describe("meshio++ writer flavour for an ambiguous extension (.msh, .inp)"),
        provenance: provenanceArg,
        verify: verifyArg,
        origin: z.array(z.number()).length(3).optional().describe("slice: a point on the plane; grid: the lattice origin (default 0,0,0)"),
        normal: z.array(z.number()).length(3).optional().describe("slice: the plane normal (not zero)"),
        chain: z.boolean().optional().describe("slice (meshio++ >= 20.0.0): of a surface, walk the line section into polylines (cell data section:chain / section:closed)"),
        minLength: z.number().min(0).optional().describe("slice with chain: drop chains shorter than this"),
        parts: z.array(z.string()).optional().describe("slice: cut only these SubModelParts (slash paths, each with its subtree) instead of the whole mesh - what the viewer's Clip does with the parts on screen"),
        variable: z.string().optional().describe("isosurface / threshold: the field"),
        values: z.array(z.number()).optional().describe("isosurface: one or more isovalues"),
        component: z.union([z.number().int().nonnegative(), z.literal("mag")]).optional()
          .describe("A vector field's component index, or \"mag\" (default)"),
        fieldKind: z.enum(["Nodal", "Elemental", "Conditional"]).optional().describe("threshold: where the field lives (default Nodal)"),
        range: z.array(z.number()).length(2).optional().describe("threshold: absolute window [lo, hi]"),
        normalizedRange: z.array(z.number()).length(2).optional().describe("threshold: window [lo, hi] in 0..1 of the reference range"),
        referenceRange: z.union([z.array(z.number()).length(2), z.literal("frame")]).optional()
          .describe("threshold: the fixed [lo, hi] a normalized window refers to, or \"frame\" for this frame's own range (opt-in)"),
        rule: z.enum(["all", "any"]).optional().describe("threshold, Nodal field: every node or any node in the window"),
        output: z.enum(["region", "skin"]).optional().describe("threshold: the region itself (default) or its boundary surface"),
        ratio: z.number().gt(0).max(1).optional().describe("decimate: fraction of the faces to KEEP, in (0, 1]"),
        targetFaces: z.number().int().positive().optional().describe("decimate: absolute face count to stop at; decimateVolume: absolute tetrahedron count"),
        maxError: z.number().positive().optional().describe("decimate: stop when the cheapest collapse's quadric error exceeds this (squared mesh units)"),
        placement: z.enum(["optimal", "midpoint", "endpoint"]).optional().describe("decimate: where the surviving vertex goes (default optimal)"),
        preserveBoundary: z.boolean().optional().describe("decimate: pin boundary vertices (default true)"),
        preserveFeatures: z.boolean().optional().describe("decimate: pin crease vertices (default true)"),
        featureAngle: z.number().positive().optional().describe("decimate: dihedral degrees above which a vertex is a feature (default 30)"),
        feature: z.boolean().optional(), boundary: z.boolean().optional(), nonManifold: z.boolean().optional(), inconsistent: z.boolean().optional(),
        frozenPart: z.string().optional().describe("decimate: a SubModelPart whose nodes are never moved or removed"),
        maxDeviation: z.number().positive().optional().describe("decimate (meshio++ >= 20.0.0): stop on a MEASURED distance from the original surface instead of a quadric error (an alternative to ratio / targetFaces / maxError)"),
        coverage: z.number().min(0).max(1).optional().describe("decimate: with maxDeviation, the share of the original that must lie within it (default 1)"),
        maxFaces: z.number().int().positive().optional().describe("decimate: with maxDeviation, never keep more than this many faces"),
        levels: z.number().int().min(0).max(5).optional().describe("tessellate: divisions per axis for quads/hexahedra and recursive splits (2^levels per edge) for triangles/tetrahedra (default 2)"),
        dims: z.array(z.number().int().positive()).length(3).optional().describe("grid: cells along x, y, z"),
        spacing: z.array(z.number().positive()).length(3).optional().describe("grid: cell size along x, y, z (default 1,1,1)"),
        resolution: z.array(z.number().int().positive()).length(3).optional().describe("voxelize / sdfVolume: cells along x, y, z (exactly one of resolution / cellSize)"),
        cellSize: z.number().positive().optional().describe("voxelize / sdfVolume: the lattice cell edge, in mesh units"),
        bounds: z.array(z.number()).length(6).optional().describe("voxelize / sdfVolume: explicit lattice bounds [xmin, ymin, zmin, xmax, ymax, zmax]"),
        padding: z.number().nonnegative().optional().describe("voxelize / sdfVolume: absolute padding around the shape"),
        paddingRelative: z.number().nonnegative().optional().describe("voxelize / sdfVolume: padding as a fraction of the shape's bounding-box DIAGONAL (voxelize default 0, sdfVolume 0.1)"),
        fill: z.enum(["all", "surface", "inside"]).optional().describe("voxelize: inside (default), surface, or all"),
        sign: z.enum(["pseudonormal", "winding-number", "unsigned"]).optional().describe("voxelize / sdfVolume: how inside is decided (winding-number tolerates small holes)"),
        plane: z.enum(["auto", "xy", "xz", "yz"]).optional().describe("voxelize: the plane of a planar (2-D) surface (default auto)"),
        attachOccupancy: z.boolean().optional().describe("voxelize: write VOXEL_OCCUPANCY (default true)"),
        structure: z.enum(["voxel", "octree"]).optional().describe("sdfVolume: a dense lattice (default) or an adaptive octree"),
        location: z.enum(["corner", "center"]).optional().describe("sdfVolume: nodal (corner, default) or per-cell (center) values"),
        band: z.number().nonnegative().optional().describe("sdfVolume: exact values only within this distance of the surface (0 = none)"),
        rootResolution: z.number().int().positive().optional().describe("sdfVolume octree: root cells per axis (default 8)"),
        maxDepth: z.number().int().positive().optional().describe("sdfVolume octree: refinement depth (default 4)"),
        subdivisions: z.union([z.number().int().positive(), z.array(z.number().int().positive())]).optional()
          .describe("igaRefine: subdivisions per knot span and direction — one number or one per direction"),
        elevate: z.union([z.number().int().nonnegative(), z.array(z.number().int().nonnegative())]).optional()
          .describe("igaRefine: degree elevation per direction — one number or one per direction"),
        sampleSubdivisions: z.number().int().nonnegative().optional()
          .describe("igaSample: cells per knot span and direction of the sampling (0 = automatic)"),
        trimSamples: z.number().int().min(2).max(4096).optional()
          .describe("igaSample/igaRefine, B-rep: points per knot span a trimming curve is sampled at"),
        edges: z.boolean().optional().describe("igaSample/igaRefine, B-rep: sample the edges that have a 3-D curve"),
        trim: z.boolean().optional().describe("igaSample/igaRefine, B-rep: keep only the cells inside the trimming loops"),
        shape: z.enum(GENERATOR_SHAPES as [string, ...string[]]).optional().describe("generate: rectangle, box, disk, uvSphere, icosaSphere, cylinder, referenceTriangle, ngon, annulus, lshape, plateWithHole, honeycomb or referenceCells"),
        params: z.record(z.string(), z.unknown()).optional().describe("generate: the shape's arguments by name, e.g. rectangle {dims:[20,10], size:[2,1], cellType:\"triangle\"}, box {dims, size, origin, cellType: hexahedron|tetra|wedge}, disk {radius, n}, uvSphere {radius, nu, nv}, cylinder {radius, height, nxy, nz}, annulus {innerRadius, outerRadius, ntheta, nr, angle}; every omitted one takes the kernel default; `order: 2` gives quadratic cells; at most 5 million cells. Side regions arrive as SubModelParts"),
        hangingConstraints: z.union([z.boolean(), z.array(z.string())]).optional().describe("octreeMesh: tie the hanging nodes of the hexahedral leaves with LinearMasterSlaveConstraints (true = DISPLACEMENT, or the dof variables to tie: scalars such as TEMPERATURE as is, vectors such as VELOCITY expanded to _X/_Y/_Z); parents are recovered from the geometry, listed in SubModelPart HangingNodes. Same as the addHangingNodeConstraints op."),
        options: z.record(z.string(), z.unknown()).optional().describe("tensorInvariants: {invariants?, layout?, shear?, cylindrical?, prefix?, rupture?: {strain, alpha, beta?}, concrete?: {yieldStrength?, cohesion?, frictionAngle?}}; invariants include triaxiality (mean stress over von Mises, no value without shear) and rupture adds the equivalent plastic strain over alpha·exp(−beta·triaxiality), beta 1.5; concrete adds the steel ratios rebarX/Y/Z that leave the concrete in compression (from yieldStrength; a pointwise stress result, not a design-code check) and/or mohrCoulomb (from cohesion and frictionAngle in degrees), for 3D tensors only. extrude/revolve/mirror/boundaryLayer/tetrahedralize/errorSize/checkConformity/findInterface/splitInterface/regionAdjacency: that kernel's meshio++ options verbatim (e.g. extrude {numLayers, direction, ratio}; revolve {axis, axisPoint, angle, numLayers}; mirror {origin, normal, keepOriginal, weld}; boundaryLayer {firstHeight, numLayers, growth}; tetrahedralize {backend, maxSize, grading}; errorSize {targetError, errorArray}; adapt {hsiz|size|metric, hmin, hmax, hausd, hgrad, frozen, required, local} / discretizeLevelset {levelSet, isovalue, materials, removeSmallComponents} / meshDomain {hsiz|size, holes} — the MMG kernels of the FULL meshio++ artifact only, writing a NEW mesh (use mesh_transform remesh for the in-place MMG edit); metricFromHessian {hessian, error, hmin, hmax, output} works on both artifacts and writes the metric field adapt takes; findIntersections writes the intersection CURVE of a surface with itself as a line mesh — use mesh_intersections for the report; tetToPoly {featureAngle, pointDataToCellData} builds the polyhedral median DUAL of a tetrahedral mesh — a .vtu output and the meshio++ polyhedron formats (MED/CGNS/Exodus/EnSight/OpenFOAM) keep the polyhedra, every other format gets their tetrahedral decomposition). octreeMesh: meshio++ OctreeMeshOptions — output (tet|castellated|hex), minSize, maxSize, maxLevel, padding/paddingRelative, curvatureAngle, featureAngle, gapCells, skinGrading (graded|uniform), conformity (stuffing|cleaving), fill, keepOutside, pillow, fitIterations, maxCells, maxTets, volumeFix (default true since 19.0.0: repairs gaps, degenerate/inverted tetrahedra, flat caps and slivers; false restores the 18.x output), zeroVolumeFactor, capFlatness, crossingMargin, crossingGap, … Unknown keys are refused by the kernel. meshio++ 20.0.0 scan/surface kernels: sections {direction:[x,y,z], offsets:[...], minLength} (chained polylines, SECTION_* cell fields); silhouette {normal, clearance, extrude}; fitCurves (a chained line mesh in, lines/arcs/circles out); clip {origin, normal, keepBelow, cap}; thicken {thickness, side}; hollow {wall}; exaggerate {field, scale, clamp} and colorize {field, cmap, vmin, vmax} (COLOR_R/G/B 0-255 fields) take a mesh carrying a deviation field; profileSolid {features:'extrude:10;fillet:0.5'} builds a solid from a sketch (FULL artifact only)"),
        rootCells: z.array(z.number().int().positive()).optional().describe("octree: root cells per axis"),
        minLevel: z.number().int().nonnegative().optional().describe("octree: coarsest level (default 0)"),
        maxLevel: z.number().int().nonnegative().optional().describe("octree: finest level (default 4)"),
        balance: z.string().optional().describe("octree: neighbour balance rule (face|edge|vertex, default face)"),
        targetSize: z.number().positive().optional().describe("cadSurface: the edge length to mesh the B-rep faces to (required)"),
        maxChordalDeviation: z.number().nonnegative().optional().describe("cadSurface: sagitta cap of the boundary segments (0 = off)"),
        minPointsPerEdge: z.number().int().nonnegative().optional().describe("cadSurface: at least this many points inside every edge"),
        tolerance: z.number().nonnegative().optional().describe("cadSurface: geometric tolerance (0 = 1e-7 of the control nets' diagonal)"),
        recordFaceIds: z.boolean().optional().describe("cadSurface: write CAD_FACE per cell and a SubModelPart per face (default true)"),
        strict: z.boolean().optional().describe("cadSurface: fail when any face cannot be meshed (default false: it is listed and skipped)"),
        cadOptions: z.object({
          maxChordalDeviation: z.number().nonnegative().optional(), minPointsPerEdge: z.number().int().nonnegative().optional(), tolerance: z.number().nonnegative().optional(),
          recordFaceIds: z.boolean().optional(), edges: z.boolean().optional(), matchUnreferencedTrims: z.boolean().optional(), strict: z.boolean().optional(), maxPoints: z.number().int().positive().optional(),
          minAngle: z.number().min(0).lt(60).optional().describe("refine until every triangle's smallest angle is at least this (degrees, under 60); 0 = off"),
          smoothIterations: z.number().int().nonnegative().optional().describe("passes of guarded smoothing"),
          smoothMethod: z.enum(["laplacian", "odt"]).optional(),
          order: z.union([z.literal(1), z.literal(2)]).optional().describe("1 linear (default) or 2 curved triangle6/line3; 3 is refused"),
          grading: z.number().nonnegative().optional().describe("largest growth of the size, |grad h| <= grading - 1 (0 = 1.5); acts with curvatureDeviation / cellsAcrossGaps"),
          curvatureDeviation: z.number().nonnegative().optional().describe("size each region so a chord sits at most this far from the surface (0 = off)"),
          cellsAcrossGaps: z.number().nonnegative().optional().describe("size each region so at least this many elements span its local feature size (0 = off)"),
          poleRings: z.number().int().min(0).max(8).optional().describe("rings of points seeded around each pole"),
          faceSizes: z.record(z.string(), z.number().positive()).optional().describe("size per B-rep face, {\"0\": 0.1} (0-based)"),
          edgeSizes: z.record(z.string(), z.number().positive()).optional().describe("size per B-rep edge, {\"3\": 0.05} (0-based)"),
          backgroundPath: z.string().optional().describe("a mesh file whose one-component Nodal field is the size at its points"),
          backgroundArray: z.string().optional().describe("that field's name (default \"size\")"),
          metric: z.enum(["mean", "varying"]).optional(), virtualEdges: z.boolean().optional(), virtualFaces: z.boolean().optional(), modelTolerances: z.boolean().optional(),
          reparamConditionNumber: z.number().nonnegative().optional().describe("flatten a face whose metric's condition number passes this (0 = off, otherwise above 1; order 1 only)"),
          lopCorners: z.boolean().optional(),
          untangle: z.boolean().optional().describe("order 2/3: move a face's high-order nodes on the surface to untangle a folded curved element"),
          quads: z.enum(["none", "dominant", "all"]).optional().describe("recombine triangles into quads (all = quads only, no virtualEdges)"),
          quadPairs: z.enum(["matching", "greedy"]).optional().describe("how triangles pair into quads (default matching)"),
          metricBackgroundPath: z.string().optional().describe("a mesh file whose Nodal metricArray (a 9-component Hessian, or a scalar field whose Hessian is taken) sizes the triangles anisotropically"),
          metricArray: z.string().optional().describe("that array's name (required with metricBackgroundPath)"),
          metricError: z.number().positive().optional().describe("target interpolation error of the metric (required with metricBackgroundPath)"),
        }).strict().optional().describe("cadSurface: the 17.19.0–17.23.0 meshing controls (angle bound, order, size fields, per-face sizes, report options); the flat controls above take precedence over the same keys here"),
        timeStep: z.number().int().nonnegative().optional().describe("Read this step of a multi-step file (Exodus, GiD, XDMF, OpenFOAM, …) instead of the first; the frame streamlines are traced in"),
        seedPoints: z.array(z.array(z.number()).length(3)).min(1).optional().describe("streamlines: explicit seed points"),
        seedLine: z.object({ from: z.array(z.number()).length(3), to: z.array(z.number()).length(3), count: z.number().int().min(2) }).optional().describe("streamlines: `count` equidistant seeds from `from` to `to`"),
        seedPlane: z.object({ origin: z.array(z.number()).length(3), u: z.array(z.number()).length(3), v: z.array(z.number()).length(3), nu: z.number().int().positive(), nv: z.number().int().positive() }).optional().describe("streamlines: an nu x nv seed lattice spanning u and v from origin"),
        seedPart: z.string().optional().describe("streamlines/pathlines: seed from the nodes of this SubModelPart (and its subtree)"),
        part: z.string().optional().describe("particleSeed: the volume SubModelPart to fill with spheres"),
        count: z.number().int().positive().optional().describe("particleSeed: target sphere count"),
        radius: z.number().positive().optional().describe("particleSeed: sphere radius (or give radiusField)"),
        radiusField: z.string().optional().describe("particleSeed: scalar Nodal field naming each candidate's radius"),
        seed: z.number().int().optional().describe("particleSeed: PRNG seed for reproducible packing (default 42)"),
        minDistanceFactor: z.number().positive().optional().describe("particleSeed: minimum centre distance as a multiple of the radii sum (default 1)"),
        maxAttempts: z.number().int().positive().optional().describe("particleSeed: candidate attempts cap"),
        seedPartFaces: z.object({ path: z.string().min(1), count: z.number().int().min(1), seed: z.number().int().optional() }).optional().describe("streamlines/pathlines: uniform-by-area seeds on a SubModelPart's surface faces"),
        substepsPerFrame: z.number().int().min(1).max(1000).optional().describe("pathlines: RK4 substeps per frame interval (default 10)"),
        direction: z.enum(["forward", "backward", "both"]).optional().describe("streamlines: traversal direction (default forward; both = two lines per seed)"),
        maxSteps: z.number().int().min(1).max(100000).optional().describe("streamlines: steps per line (default 2000)"),
        maxLength: z.number().positive().optional().describe("streamlines: arc length per line, in mesh units (default five bounding-box diagonals)"),
        stepFraction: z.number().gt(0).max(1).optional().describe("streamlines: step as a fraction of the containing cell's size (default 0.25)"),
        minSpeed: z.number().nonnegative().optional().describe("streamlines: stagnation tolerance relative to the field's largest magnitude (default 1e-6)"),
        maxSeeds: z.number().int().min(1).max(10000).optional().describe("streamlines: refuse more seeds than this (default 1000)"),
      },
    },
    runCancellable(meshDerive)
  );

  server.registerTool(
    "mesh_probe",
    {
      description:
        "Sample a NODAL field along a polyline: distance-versus-value rows for the quantitative question the Clip and Field panels answer only visually. `points` are the polyline's vertices (at least two); `samples` equidistant points (default 101, at most 100 000) are taken along it by arclength, both ends included, and the field is read at each by barycentric interpolation inside the mesh (meshio++). Or pass `circle` ({center, axis, radius, startAngleDegrees?}) instead of `points` (exactly one of the two): positions around the circle (default 360, seam excluded), and each row also carries `anglesDegrees` — the theta column a polar plot needs (roadmap item 30 tail). A sample is covered only when it lies inside the mesh AND every node of its cell carries a value — otherwise the value is null: a line that leaves the domain, or crosses a region the field was never written, shows as a gap, NEVER a fabricated 0 (for a surface mesh a point counts as covered when it projects inside a cell; its distance off the surface is not checked). A vector field returns one column per component, named like the data table's. A cell field is refused — average it to the nodes first. With allSteps it repeats the probe over EVERY step of the time series the file belongs to (filename-grouped, or in-file); a step that fails to parse is recorded as an error and skipped, never fatal. outputPath writes a .csv (with a leading `step` column for allSteps).",
      inputSchema: {
        path: meshPath,
        points: z.array(z.array(z.number()).length(3)).min(2).optional().describe("The polyline's vertices, each [x, y, z] (exactly one of points/circle)"),
        circle: z.object({
          center: z.array(z.number()).length(3).describe("Circle centre [x, y, z]"),
          axis: z.array(z.number()).length(3).describe("Circle axis direction (any non-zero vector)"),
          radius: z.number().positive().describe("Circle radius in model units"),
          startAngleDegrees: z.number().optional().describe("Angle of the first sample about the axis, degrees (default 0)"),
        }).optional().describe("Revolved probe circle instead of a polyline (exactly one of points/circle)"),
        variable: z.string().describe("A nodal or integration-point field"),
        location: z.enum(["Nodal", "integrationPoint"]).optional().describe('Field location ("Nodal" default, or "integrationPoint" for nearestGaussPoint; integrationPoint needs points, not circle)'),
        samples: z.number().int().min(2).max(100000).optional().describe("Samples along the path (default 101 for a polyline, 360 for a circle)"),
        allSteps: z.boolean().optional().describe("Repeat over every step of the time series"),
        outputPath: z.string().optional().describe("Write the table as .csv"),
      },
    },
    runCancellable(meshProbe)
  );

  server.registerTool(
    "mesh_section_resultant",
    {
      description:
        "Integrate traction σ·n over a cut plane through a solid result (or sum beam/shell section forces directly when sectionForceField is given) to compute total force and moment about referencePoint (cut centroid by default), per SubModelPart crossed. Read-only; optional outputPath writes .csv.",
      inputSchema: {
        path: meshPath,
        origin: z.array(z.number()).length(3).describe("Cut plane origin [x, y, z]"),
        normal: z.array(z.number()).length(3).describe("Cut plane normal [nx, ny, nz]"),
        stressField: z.string().optional().describe("Solid stress tensor variable (Nodal or Elemental, 4/6/9 components)"),
        sectionForceField: z.string().optional().describe("Beam/shell section force variable (read directly, never recomputed from stress)"),
        sectionMomentField: z.string().optional().describe("Beam/shell section moment variable"),
        referencePoint: z.array(z.number()).length(3).optional().describe("Moment reference point [x, y, z] (default: cut centroid)"),
        parts: z.array(z.string()).optional().describe("Optional SubModelPart paths to filter/report"),
        timeStep,
        outputPath: z.string().optional().describe("Write the section resultant table as .csv"),
      },
    },
    runCancellable(meshSectionResultant)
  );

  server.registerTool(
    "mesh_linearize_stress",
    {
      description:
        "Sample a Nodal stress tensor along a two-point path (pressure-vessel wall check) and decompose it into membrane, bending (linear with zero mean) and peak components with their von Mises equivalents, path, sample count and local axes. Read-only; optional outputPath writes .csv.",
      inputSchema: {
        path: meshPath,
        points: z.array(z.array(z.number()).length(3)).length(2).describe("Two endpoints [[x0,y0,z0], [x1,y1,z1]]"),
        variable: z.string().min(1).describe("Nodal stress tensor variable (4, 6 or 9 components)"),
        samples: z.number().int().min(2).max(100000).optional().describe("Samples along the path (default 101 for a polyline, 360 for a circle)"),
        timeStep,
        outputPath: z.string().optional().describe("Write per-sample linearised stress table as .csv"),
      },
    },
    runCancellable(meshLinearizeStress)
  );

  server.registerTool(
    "mesh_combine",
    {
      description:
        "Combine results from multiple load cases on the same mesh (verified by geometry hash; mismatched meshes are refused with both hashes) into a weighted linear combination or a per-entity envelope (max, min, absMax) with <FIELD>_GOVERNING 1-based source index fields. Warns when any source ProjectParameters.json specifies a nonlinear analysis_type (superposition holds for linear analyses only). Write-class: writes the derived mesh to outputPath.",
      inputSchema: {
        name: z.string().optional().describe("Combination or envelope name"),
        terms: z
          .array(
            z.object({
              path: z.string().min(1).describe("Result mesh file path"),
              frame: z.number().int().min(0).optional().describe("Optional 0-based timeline frame index"),
              factor: z.number().describe("Linear scale factor"),
              label: z.string().optional().describe("Optional display label for this term"),
            })
          )
          .optional()
          .describe("Linear combination terms sum(factor * field)"),
        envelope: z
          .object({
            mode: z.enum(["max", "min", "absMax"]).describe("Envelope reduction mode"),
            sources: z
              .array(
                z.object({
                  path: z.string().min(1).describe("Result mesh file path"),
                  frame: z.number().int().min(0).optional().describe("Optional 0-based timeline frame index"),
                  label: z.string().optional().describe("Optional display label for this source"),
                })
              )
              .min(1),
          })
          .optional()
          .describe("Envelope across sources (returns <FIELD>_GOVERNING 1-based source index)"),
        fields: z.array(z.string()).optional().describe("Optional list of field variable names to include"),
        outputPath: z.string().min(1).describe("Destination mesh file path"),
      },
    },
    runCancellable(meshCombine)
  );

  server.registerTool(
    "mesh_split",
    {
      description:
        "Split one mesh into SEVERAL files, each keeping the SOURCE's own node and entity ids, Elements/Conditions/Geometries kinds, Properties, SubModelParts, fields and (when every node survives) constraints — so a part is a Kratos mesh, not a meshio++ conversion; a manifest is written beside them and returned. by \"partition\" writes `nparts` per-part meshes for a distributed run: meshio++ decides which cells each part OWNS (every cell is owned by exactly one) and, with ghostLayers > 0, which face-adjacent neighbours it also HOLDS as ghosts; each part carries PARTITION_INDEX (the OWNER of every cell — a ghost's is its neighbour), PARTITION_GHOST (0/1) and a `Ghost` SubModelPart, and the manifest gives per part its owned/ghost counts by kind, node count and interface nodes (owned nodes shared with another part). `weights` names an ELEMENTAL field of per-element weights (finite, > 0; an element without a value weighs 1). The WebAssembly build has NO KaHIP: method \"kahip\" throws by name and \"auto\"/\"sfc\" is a Hilbert space-filling-curve cut balanced by cell count/weight with good locality but no edge-cut minimization (mesh_capabilities.partitioning reports what the live build can run); the manifest gives `imbalance` = max/mean owned elements − 1. by \"component\" splits into connected bodies (elements sharing a node; conditions follow the body that holds every node they name, and one that bridges two bodies belongs to neither and is counted; component_0 is the largest, fragments under fragmentFraction (default 0.01) of it are flagged `isolated`); by \"type\" splits by element block; by \"field\" splits by the distinct values of the scalar ELEMENTAL `variable` (at most 1000 distinct values). Files are `<stem>_<key><format>` in outputDir (format defaults to the source's extension when exportable, else .vtu). To just see the components or the decomposition on the mesh, use mesh_transform's markComponents / partition ops instead.",
      inputSchema: {
        path: meshPath,
        by: z.enum(["partition", "component", "type", "field"]),
        outputDir: z.string().describe("Directory for the part files and the manifest (created if missing)"),
        format: z.string().optional().describe("Extension of the part files, e.g. .vtu (default: the source's, else .vtu)"),
        outputFormat: z.string().optional().describe("meshio++ writer flavour for an ambiguous extension (.msh, .inp)"),
        nparts: z.number().int().positive().optional().describe("partition: number of parts"),
        method: z.enum(["sfc", "kahip", "auto"]).optional().describe("partition: sfc (default; Hilbert curve, exact balance), kahip (minimizes the edge cut; full artifact), or auto (kahip when available, else sfc). The manifest reports the method that ran"),
        imbalance: z.number().nonnegative().optional().describe("partition: load imbalance tolerance (default 0.03)"),
        seed: z.number().int().optional().describe("partition: seed (default 0)"),
        ghostLayers: z.number().int().min(0).max(8).optional().describe("partition: layers of ghost cells each part also holds (default 0)"),
        weights: z.string().optional().describe("partition: an Elemental field of per-element weights"),
        variable: z.string().optional().describe("field: the scalar Elemental field to split by"),
        fragmentFraction: z.number().min(0).max(1).optional().describe("component: flag components smaller than this fraction of the largest (default 0.01)"),
        provenance: provenanceArg,
        verify: verifyArg,
      },
    },
    runCancellable(meshSplit)
  );

  server.registerTool(
    "mesh_size",
    {
      description:
        "Compute nodal size (Kratos NODAL_H = min distance to a node sharing an element) and element size (mean edge length); returns nodal/element box-whisker statistics and the IQR-outlier small/large element ids.",
      inputSchema: {
        path: meshPath,
        outlierLimit: z.number().int().positive().optional()
          .describe("Max small/large element ids returned (default 50)"),
      },
    },
    runCancellable(meshSize)
  );

  server.registerTool(
    "mesh_transform",
    {
      description:
        "Apply a sequence of mesh operations and write the result. Accepts inline `ops` or a `recipePath` (a JSON recipe saved from the extension's Edit sidebar — same format). " +
        "Rule-defined SubModelParts (roadmap item 66) are re-derived after the recipe: the `<stem>.kratosrules.json` sidecar beside the input is evaluated against the transformed mesh, the corrected membership is what gets written (an empty rule keeps its old ids and is reported), and the rules travel to the output sidecar. " +
        "WARNING: when `outputPath` is omitted the input file is overwritten (like File ▸ Save). For an OpenFOAM `.foam` case that is the in-place save: only the files the edit can own are written (a geometry-only edit rewrites just constant/polyMesh/points and an edited field's internalField in the first time directory; a topology change rewrites the polyMesh files), everything else in the case is left as it is and nothing is deleted, and the call is refused with the offending file names when a rewrite would leave `faceZones`, `pointZones`, `sets/`, a moving-mesh time polyMesh or a `nonuniform` time-directory field keyed by the old numbering, or when a multi-region/decomposed case is edited beyond its coordinates (those shapes save coordinate-only edits by rewriting each region's/processor's `points` file; fields stay as they are). Any other `outputPath` inside the source case is refused.\n" +
        OPS_HELP,
      inputSchema: {
        path: meshPath,
        ops: z.array(z.record(z.string(), z.unknown())).optional()
          .describe("Operation records applied in order (see the op list in the tool description)"),
        recipePath: z.string().optional()
          .describe("Path to a saved operations recipe JSON (alternative to `ops`)"),
        outputPath: z.string().optional()
          .describe(`Output file; extension picks the format (${EXPORTABLE_EXTENSIONS.join(", ")}). Omitted = overwrite the input`),
        provenance: provenanceArg,
        verify: verifyArg,
      },
    },
    runCancellable(meshTransform)
  );

  server.registerTool(
    "mesh_batch_transform",
    {
      description:
        "Apply ONE recipe to many meshes: explicit `paths`, or `seriesOf` (a file of a <prefix>_<rank>_<step> series, or a folder). " +
        "The recipe is `ops`, `recipePath` (a saved operations recipe), or `recipePreset` (a named preset from `.kratos/recipes`, with optional `recipePresetDirs`); `recipeName` defaults to the file or preset name. " +
        "Sequential and explicit: each file is loaded, transformed, written and released in turn. The plan is refused whole (nothing written) if any output would overwrite an input, another output or an existing file (`overwrite` lifts the last). " +
        "Writer companions are claimed too (an XDMF's `.h5`, TetGen's `.node`, EnSight's `.geo`, a GiD `.post.res`, an OpenFOAM `constant/` tree — and a `.foam` output in an input's own case directory is refused outright); `.vtm`/Dolfin-`.xml` children are model-dependent and reported as warnings instead. " +
        "A failure on one file is recorded and the rest continue. `<outputDir>/kkss-batch.json` records per-file status; `resume` skips files already done whose input is unchanged (only if the recipe is the same). `dryRun` returns the plan only. " +
        "Every finished entry keeps its export report in the manifest (same `report` shape as the single-file tools); `dryRun` writes nothing, so its plan entries carry none. " +
        "Output names come from `naming` (placeholders {stem} {recipe} {index} {ext}, default {stem}_{recipe}{ext}); `outputExt` (e.g. .vtu) selects a different format.\n" +
        OPS_HELP,
      inputSchema: {
        paths: z.array(z.string()).optional().describe("Input mesh files (alternative to seriesOf)"),
        seriesOf: z.string().optional().describe("A file of a filename series, or a folder holding one (alternative to paths)"),
        ops: z.array(z.record(z.string(), z.unknown())).optional()
          .describe("Operation records applied in order"),
        recipePath: z.string().optional().describe("Path to a saved operations recipe JSON (alternative to `ops`)"),
        recipePreset: z.string().optional().describe("Named recipe preset from `.kratos/recipes` (alternative to `ops`/`recipePath`)"),
        recipePresetDirs: z.array(z.string()).optional().describe("Extra directories searched for presets"),
        recipeName: z.string().optional().describe("Name used in output file names; defaults to the recipe file's name"),
        outputDir: z.string().describe("Directory receiving the outputs and the batch manifest"),
        naming: z.string().optional().describe("Output name template"),
        outputExt: z.string().optional().describe("Output extension with dot; default keeps each input's own"),
        overwrite: z.boolean().optional().describe("Allow replacing existing output files"),
        resume: z.boolean().optional().describe("Skip files the existing manifest marks done (same recipe, unchanged input)"),
        dryRun: z.boolean().optional().describe("Return the output plan without running anything"),
        provenance: provenanceArg,
      },
    },
    runCancellable(meshBatchTransform)
  );

  server.registerTool(
    "mesh_convert",
    {
      description:
        `Convert a mesh between formats: read any supported format, write by output extension (${EXPORTABLE_EXTENSIONS.join(", ")}). Surface formats (.stl/.obj/.ply and the solid-only .step) receive the boundary skin of volume meshes. Ambiguous input extensions (.msh, .inp) are resolved by trying the default format and then the alternatives; pass inputFormat/outputFormat to be explicit. A .step output auto-fits: when the model's boundary is a closed, all-triangle skin it is fitted with the full artifact's fitCad into a real B-rep (the B-rep also written beside it as <stem>.cad.json); otherwise — or with fitCad=false, or when the fit fails — the faceted writer writes the closed solid directly. A .mesh/.meshb output with meditSol:true also writes the Nodal fields as the <stem>.sol companion.`,
      inputSchema: {
        path: meshPath,
        outputPath: z.string().describe("Output file; its extension selects the target format"),
        inputFormat,
        outputFormat: z
          .string()
          .optional()
          .describe(
            `Force a meshio++ writer instead of inferring from the output extension (${MESHIO_WRITER_KEYS.join(", ")}).`
          ),
        fitCad: z
          .union([z.boolean(), z.record(z.string(), z.unknown())])
          .optional()
          .describe(
            "STEP targets only. false = skip fitting, write the faceted solid. An object carries fitCad options: tolerance (number; <=0 automatic), exactEdges (bool), types (array of plane/sphere/cylinder/cone/torus), meshDeflection (number), maxDemotionRounds (int), freeform (bool), freeformDegree (3-8), freeformMaxControl (int), freeformSplit (bool), fillets (bool), threads (bool), and from meshio++ 17.13.0 the freeform pipeline: freeformMode (legacy|adaptive|network|auto; default legacy keeps every output as before), freeformParameterization (auto|projection|lscm|harmonic), extraordinaryVertex (g0|g1|g1x|g1xx), localRefine (knots|thb), freeformG1ToleranceDeg, freeformMaxControlPoints, layoutTargetPatchSize, layoutMaxValenceDeviation, resegmentRounds, layoutSnapToFeatures, validateBySurfaceSampling; refineSegmentation (bool; refine the patches before fitting) with refineTolerance (fraction of the bounding-box diagonal, kernel default 0.001); unknown keys are refused by the kernel. ADVICE for a rough or organic skin (an optimizer's output, a scan), where the defaults leave almost everything faceted: try {refineSegmentation: true, refineTolerance: 0.002} first — on a 22k-triangle optimized hook it took the faceted area from 94.7% to 41.9% in about three minutes, with the solid up to ~0.4% of the diagonal from the skin. The freeform modes are slower still (8-12x on a 3000-triangle copy of that skin, with a larger deviation) and can run for tens of minutes on a large one. The fit measures the solid against the skin it was fitted from by default (faceDeviation, meshio++ 17.11.0), and the export then states how far the solid lies from that skin and whether it came out closed; faceDeviation:false switches the measurement off."
          ),
        timeStep,
        piece,
        dropGhosts,
        region,
        fields,
        cadRead,
        meditSol: z
          .boolean()
          .optional()
          .describe(
            "Medit targets only (.mesh/.meshb): also write the Nodal fields as the <stem>.sol companion (MMG's metric/level-set route). Other targets refuse it."
          ),
        provenance: provenanceArg,
        verify: verifyArg,
      },
    },
    runCancellable(meshConvert)
  );

  server.registerTool(
    "mesh_extract_submodelpart",
    {
      description:
        "Slice one SubModelPart (plus its descendant subtree) out of a mesh into a standalone file. Node and entity ids are preserved.",
      inputSchema: {
        path: meshPath,
        submodelpart: z.string().describe('Slash-separated SubModelPart path, e.g. "Parts_Solid" or "Parent/Child"'),
        outputPath: z.string().describe("Output file; its extension selects the format"),
        provenance: provenanceArg,
        verify: verifyArg,
      },
    },
    runCancellable(meshExtractSubModelPart)
  );

  server.registerTool(
    "mesh_extract_skin",
    {
      description:
        `Extract the boundary skin of a mesh's volume cells (plus any pre-existing surface cells) as a standalone surface mesh. ${SKIN_HELP}`,
      inputSchema: {
        path: meshPath,
        outputPath: z.string().describe("Output file; its extension selects the format"),
        provenance: provenanceArg,
        verify: verifyArg,
      },
    },
    runCancellable(meshExtractSkin)
  );

  server.registerTool(
    "mesh_export_table",
    {
      description:
        "Tabulate every node/element/condition/geometry as rows of plain values — id, coordinates or block+connectivity, and every field defined at that entity. " +
        "This is the only tool that reports field VALUES (mesh_info reports field metadata; mesh_find_entity answers for one id). " +
        "With `outputPath` it writes the WHOLE table as .csv or .xlsx; without one it returns `limit` rows starting at `offset` as JSON (default 100, max 10000). " +
        "A scalar field is one column; a 2-3 component field splits into NAME_X/_Y/_Z and a wider one into NAME_0..NAME_n. " +
        "A field's columns appear only when a row of this kind actually carries a value, so a partition's Elemental PARTITION_INDEX does show up on the Geometries table. " +
        "Caveat: Kratos gives each entity kind its own id space, so a field spanning several kinds resolves last-write-wins for a colliding id — the same behaviour as the viewer's field panel.",
      inputSchema: {
        path: meshPath,
        kind: z.enum(["Nodes", "Elements", "Conditions", "Geometries", "Constraints"]),
        outputPath: z
          .string()
          .optional()
          .describe("Write the whole table here; .csv or .xlsx. Omit to get rows as JSON"),
        submodelpart: z
          .string()
          .optional()
          .describe("Dotted SubModelPart path — restricts rows to that part and its subtree"),
        membership: z
          .boolean()
          .optional()
          .describe("Add a SubModelParts column listing each row's memberships"),
        nodeColumns: z
          .boolean()
          .optional()
          .describe("Split connectivity into n1..nN columns instead of one joined cell"),
        limit: z.number().int().optional().describe("JSON mode: rows to return (default 100, max 10000)"),
        offset: z.number().int().optional().describe("JSON mode: first row to return (default 0)"),
        inputFormat,
        timeStep,
      },
    },
    runCancellable(meshExportTable)
  );

  server.registerTool(
    "view_render",
    {
      description:
        "Render a mesh or result to a PNG in a headless Chromium — a picture of a saved view with no person driving the viewer, for reports, batch runs and assistants. " +
        "Without a Chromium on the machine the tool answers supported:false with the reason (never downloads one). " +
        "The view is whatever the file opens with by default, unless one is given: an inline viewState object (as stored under a sidecar's `view` key), an explicit viewPath (.kratosview.json sidecar), or a named view template (template names ride this tool; the in-page prune reports unmatched fields). " +
        "frame selects a series step (default: the last); timeStep selects an in-file step instead. " +
        "This is a rendering of a view, not an editor mirror: no other tool can produce an image. Write-class: always writes the PNG (refuses an existing outputPath unless overwrite).",
      inputSchema: {
        path: meshPath,
        outputPath: z.string().describe("PNG to write (.png only)"),
        overwrite: z.boolean().optional().describe("Replace an existing output file"),
        inputFormat,
        timeStep,
        frame: z.number().int().optional().describe("Series step to render, 0-based (default: the last). One of timeStep or frame. Read modifiers (inputFormat, piece, fields, …) apply to single-file and timeStep reads; discovered series steps load with defaults."),
        piece,
        dropGhosts,
        region,
        fields,
        cadRead,
        viewState: z.unknown().optional().describe("Inline view state object, as stored under a sidecar's `view` key"),
        viewPath: z.string().optional().describe("Explicit .kratosview.json sidecar to restore"),
        template: z.string().optional().describe("Named view template from the recipes views folders"),
        workspaceDirs: z.array(z.string()).optional().describe("Template search roots (defaults to the mesh's folder)"),
        width: z.number().int().optional().describe("Capture width in px (default 1280, max 4096 per side)"),
        height: z.number().int().optional().describe("Capture height in px (default 720, max 4096 per side)"),
        browserPath: z.string().optional().describe("Explicit Chromium binary (else auto-detected, else KRATOS_VIEW_RENDER_BROWSER)"),
        timeoutMs: z.number().int().optional().describe("Give up after this long (default 120000 ms)"),
      },
    },
    runCancellable(viewRender)
  );

  server.registerTool(
    "mesh_field_series",
    {
      description:
        "Read one entity's value for one variable across EVERY step of a time series — the headless mirror of the viewer's \"Plot over time\". " +
        "This is the only tool that reads a value across steps: mesh_info reports field metadata, mesh_export_table reads one step, mesh_find_entity reads one id. " +
        "Steps are discovered from a single path exactly as the preview does: a sibling <prefix>_<rank>_<step> series (VTK, STL/OBJ/PLY, and meshio formats without an in-file timeline), an in-file series (Exodus, GiD postprocess, XDMF, OpenFOAM time directories), or a lone file. " +
        "`source` says which was found — \"single\" means the path is not part of a series, so one point is the honest answer rather than a broken timeline. " +
        "A gap in `values` is null, never 0: `missingField` counts steps where the variable is not written and `missingId` steps where the entity is absent, because those are different problems. " +
        "`topologyChangedAt` warns that the mesh changed size mid-series, after which the id may not be the same entity. " +
        "Geometries are refused by name — they carry no field values. Writes a .csv when `outputPath` is given.",
      inputSchema: {
        path: meshPath,
        entityType: z.enum(["Node", "Element", "Condition"]),
        entityId: z.number().int().optional().describe("The Kratos entity id (required unless `statistics` is true)"),
        variable: z.string().describe("Field variable name, e.g. DISPLACEMENT"),
        outputPath: z.string().optional().describe("Write the series here as .csv"),
        offset: z.number().int().optional().describe("First step to read (default 0)"),
        limit: z
          .number()
          .int()
          .optional()
          .describe("Steps to read (default 200, max 5000)"),
        statistics: z
          .union([z.boolean(), z.object({ component: z.union([z.literal("mag"), z.number().int().nonnegative()]).optional() })])
          .optional()
          .describe("Compute time-weighted temporal statistics (min, max, timeOfMax, mean, std, rms, gaps) across frames"),
        complexView: z
          .enum(["amplitude", "phase", "real", "imaginary", "atPhase"])
          .optional()
          .describe("Sample a complex pair: `variable` is the pair's base (e.g. DISPLACEMENT for DISPLACEMENT_REAL/_IMAG, name rules listed by mesh_info complexNameRules)"),
        phase: z.number().optional().describe("Phase in radians for the value at a phase (re·cos φ − im·sin φ); implies complexView atPhase"),
      },
    },
    runCancellable(meshFieldSeries)
  );

  server.registerTool(
    "mesh_pack_series",
    {
      description:
        "Pack a solver run's per-step mesh files into ONE time-series container. " +
        "A Kratos solve writes one mesh per step, so a finished run is a directory of hundreds of files that must be kept, copied and opened together; this combines them into something that re-opens as a timeline. " +
        "`path` is either the vtk_output directory or any one file of the series — the steps are found the same way the preview finds them (<prefix>_<rank>_<step>.<ext>, including surface and meshio formats), and the step LABEL becomes the time, so the axis carries the Kratos step numbers rather than 0..N-1. " +
        "This is NOT mesh_convert with outputFormat xdmf: that writes ONE mesh, this writes every step. " +
        "`target` picks the container, and the choice is semantic, not cosmetic:\n" +
        '- "xdmf" (default) writes .xdmf + its sibling .h5 — ONE file, which is why the .h5 is part of the output rather than an extra. An XDMF time series carries a single static grid, so it REFUSES a series whose mesh changes between steps (a remeshed or adaptive run) rather than writing every step against the first mesh.\n' +
        '- "pvd" writes a .pvd index plus a <stem>/ directory of one file per step, each with its OWN mesh — the container for a series that changes topology. It needs no wasm and reuses a step\'s bytes when they are already VTK XML, so a Kratos run\'s .vtu files are copied rather than re-encoded. `target:"pvd"` also repacks a source that already carries its own steps (Exodus, GiD, MED, CGNS, a packed XDMF or .pvd), which "xdmf" refuses for lack of anything to combine. It will not overwrite an existing <stem>.pvd or <stem>/ directory.\n' +
        "Streams one step at a time, so a 200-step run costs one step of memory, and the result re-opens here as a timeline — with `topologyChangedAt` on a .pvd whose steps differ in size, the same warning mesh_field_series gives.",
      inputSchema: {
        path: z
          .string()
          .describe("The vtk_output directory, or any one step file of the series"),
        outputPath: z.string().describe("Where to write the packed series (.xdmf, or .pvd for target \"pvd\")"),
        provenance: provenanceArg,
        target: z
          .enum(["xdmf", "pvd"])
          .optional()
          .describe(
            'The container: "xdmf" (default) is one file and needs a constant mesh; "pvd" is an index plus one file per step and accepts a mesh that changes between them'
          ),
      },
    },
    runCancellable(meshPackSeries)
  );

  server.registerTool(
    "mesh_find_entity",
    {
      description:
        "Locate an entity by id: a Node returns its coordinates, an Element/Condition/Geometry its block and connectivity — plus the SubModelParts containing it.",
      inputSchema: {
        path: meshPath,
        entityType: z.enum(["Node", "Element", "Condition", "Geometry"]),
        entityId: z.number().int().describe("The Kratos entity id"),
      },
    },
    runCancellable(meshFindEntity)
  );

  server.registerTool(
    "mesh_select",
    {
      description:
        "Evaluate a selection predicate over a mesh and return the entity ids PER KIND (Elements, Conditions and Geometries each have their own id space) — the feed for mesh_transform's assignProperty and createSubModelPartFromSelection. Seed kinds: " +
        '{kind:"part","path":<part path>} (the part subtree) | ' +
        '{kind:"field", variable, blockKind:"Nodal|Elemental|Conditional", lo, hi, rule?:"all|any", component?:<mag|index>} (the viewer Threshold-mode cell set) | ' +
        '{kind:"quality", metric:"edgeRatio|minAngle|maxAngle|gradation"} (bad/unacceptable elements) | ' +
        '{kind:"property", propertyId} | {kind:"formula", expr:"z <= 0.0", rule?:"all"|"any"|"centroid"}. Read-only, unless `saveAsRule` is given: then the selection is materialized as a rule-defined SubModelPart (roadmap item 66 — the mesh is written back in place and the seed is kept as the part\'s rule in the `<stem>.kratosrules.json` sidecar, so a remesh, refinement or re-export re-derives the membership; only predicate seeds qualify and a series step is refused). Ids are capped in the reply (pass outputPath for the uncapped JSON file).',
      inputSchema: {
        path: meshPath,
        timeStep,
        seed: z.object({ kind: z.string().describe('"part" | "field" | "quality" | "property" | "formula"') }).passthrough().describe("The selection predicate (see the kind list above)"),
        limit: z.number().int().positive().optional().describe("Per-kind id cap in the reply (default 10000)"),
        outputPath: z.string().optional().describe("Write the uncapped ids as JSON next to the chain instead of only returning them"),
        saveAsRule: z.object({
          name: z.string().describe("Name of the SubModelPart to create (or adopt, resetting its membership to this selection)"),
          parentPath: z.string().optional().describe('Parent SubModelPart path ("" = top level, the default)'),
        }).optional().describe("Save the selection as a rule-defined SubModelPart (writes the mesh in place plus the rules sidecar)"),
      },
    },
    runCancellable(meshSelect)
  );

  server.registerTool(
    "mesh_capabilities",
    {
      description:
        "meshio++ capability inventory: the installed WASM artifacts — the lean build's readers/writers, per-reader options-awareness (timeStep/lenient), flavour, backend and cgnslib, plus the full artifact (OpenCASCADE, zstd, lz4, bzip2) and its own live reader/writer list — next to the extension's routing (read candidates, write targets, in-file vs filename timelines, header-only metadata set, lenient retries, unrouted keys with reasons). Ask this before assuming a format, reader key or timeStep works. `runtime` reports what THIS server process wired: where the meshio++ tree was resolved (node_modules vs the bundled copy) and, per MMG/oracle/derived/read/write, whether it runs in a worker or fell back in-process — a packaged distribution missing a file shows up there. `pythonCompanion` probes the configured Python (argument `companionPython`, else $MDPA_PYTHON_COMPANION, else the platform default) for importable meshio/meshioplusplus and optional numpy/zarr/pyarrow/usd-core/h5py dependencies, reports its version, readers/writers only it has, per-capability availability (PMSH/Zarr/USD, dataset export) and missing dependencies by package name; companion operations are `companion_export_dataset`, `companion_mesh_convert` and `companion_compare_prediction`, and a missing companion is reported by name, never as available.",
      inputSchema: {
        companionPython: z.string().optional().describe("Python executable to probe for an optional meshio companion (default: $MDPA_PYTHON_COMPANION or the platform python)"),
      },
    },
    run(meshCapabilities)
  );

  server.registerTool(
    "companion_export_dataset",
    {
      description: "Export existing run results or explicit mesh files as a streaming dataset (parquet, zarr or hdf5) through the optional meshioplusplus Python companion (`write_dataset`, one mesh in memory at a time). Supply paths, a pattern or resultPath; resultPath with a verified `run` binding verifies receipt/source/companion revisions before and after export and labels ownership verified, while without a binding ownership is explicitly unverified. Refuses an existing output, output overwriting/inside a source or the verified run directory, and missing dependencies named by package (pyarrow, zarr>=3, h5py); returns manifest columns/entry count, storage, warnings, elapsed time and peak RSS.",
      inputSchema: {
        outputPath: z.string(), format: z.enum(["parquet", "zarr", "hdf5"]).optional(), location: z.enum(["point", "cell"]).optional(), meshId: z.enum(["stem", "index"]).optional(),
        paths: z.array(z.string()).min(1).max(5000).optional(), pattern: z.string().optional(), resultPath: z.string().optional(),
        run: z.object({ recordPath: z.string(), runId: z.string(), ownerId: z.string(), requestId: z.string(), receiptRevision: z.string(), sourceRevision: z.string() }).optional(),
        companionPython: z.string().optional(),
      },
    },
    run(companionExportDataset as never) as never
  );
  server.registerTool(
    "companion_mesh_convert",
    {
      description: "Convert a mesh through the optional Python companion, including Python-only formats (.pmsh, .zarr, .usd/.usda/.usdc) and other meshioplusplus formats. Uses companionPython, $MDPA_PYTHON_COMPANION or the platform default. Refuses an existing output or output inside its input, reports missing dependencies by package name, mesh counts, conversion warnings, storage, elapsed time and peak RSS. File transformation only; not a solver-run ownership claim.",
      inputSchema: { path: z.string(), outputPath: z.string(), companionPython: z.string().optional() },
    },
    run(companionMeshConvert as never) as never
  );
  server.registerTool(
    "companion_compare_prediction",
    {
      description: "Load a predicted field from a separate result/dataset path and compare it with a solver result field: the reference is labelled solver-output and the prediction is labelled predicted (never solver output), with model metadata, entity-ID-matched comparison metrics (bias, MAE, RMSE, max absolute error, relative L2, R²; gaps excluded rather than zero and undefined scores null) and bounded matched samples. Requires distinct files. Companion-only predicted formats (.pmsh/.zarr/.usd) are converted through the optional Python companion; missing dependencies are named.",
      inputSchema: { path: z.string(), predictedPath: z.string(), variable: z.string(), predictedVariable: z.string().optional(), kind: z.enum(["Nodal", "Elemental", "Conditional"]).optional(), limit: z.number().int().positive().optional(), companionPython: z.string().optional() },
    },
    run(companionComparePrediction as never) as never
  );

  server.registerTool(
    "problemtype_list",
    {
      description:
        "List available Kratos problemtypes: the built-ins (single-physics solids, fluids and thermal; coupled FSI/CHT/buoyancy/thermo-mechanical/CoSimulation; the four ROM problemtypes that train reduced-order models with RomApplication; the Structural Optimization problemtype for OptimizationApplication; Flowgraph) plus workspace-authored .js/.py problemtypes, each with its family and domains; load failures are reported per entry.",
      inputSchema: { workspaceDirs: WORKSPACE_DIRS },
    },
    run(problemtypeList)
  );

  server.registerTool(
    "problemtype_describe",
    {
      description:
        "Full authoring spec of one problemtype: its section forms (field ids/types/defaults/enums), conditions (boundary conditions/loads with their parameters), material laws with each variable's unit, and output options — plus a default CaseState skeleton to edit and feed to case_write_state / case_generate. A material law's variable `unit` is what material_preset_list converts a preset's values into. `solverDocuments` lists the solver JSON documents this problemtype writes (primary first); their names are the keys of the state's `additionalSettings` map. `contactFormulations` (structural) lists the contact formulations CaseState.contact.pairs may take. `stages` (structural, fluid, convection-diffusion) describes CaseState.stages and the values a stage may switch. `temporalFields` lists, per condition, which fields take a Kratos function of x/y/z/t and which take a time table (`{\"table\": \"t,v; …\"}`); a function on an unlisted field is refused. `initialFromField` lists the initial-category conditions whose value also takes a field source (`{\"fieldSource\": {\"file\", \"field\", \"match\": \"same\"|\"spatial\"}}`, sampled into the case mesh's NodalData).",
      inputSchema: {
        problemtype: z.string().describe('Problemtype id, e.g. "structural" (see problemtype_list)'),
        workspaceDirs: WORKSPACE_DIRS,
      },
    },
    run(problemtypeDescribe)
  );

  server.registerTool(
    "case_validate",
    {
      description:
        "Preflight a case setup against a mesh and its problemtype declaration, as structured findings (severity error|warning|info, a stable code, and a target naming the SubModelPart/condition/law/Properties id/entities concerned). The core is a dry run of case_generate (nothing is written), so a report with no error — `ok: true` — is a case that generates; the converse does not hold, because preflight is stricter than Generate for a SubModelPart that is not in the mesh and a condition the problemtype does not declare (Generate skips both). On top of what Generate refuses on (material values, time stepping, coupled-domain interfaces, structural contact pairs, the problemtype's own checks) it reports computing parts without a material, materials off the computing parts, empty / wrong-kind / unused SubModelParts, rule-defined SubModelParts whose rule currently matches nothing (`rule-part-empty`, an error — the old ids are kept and the case refuses to generate), Properties ids the mesh does not define or never uses, and mesh-wide quality concerns (bad-band metrics, isolated nodes, inconsistently wound or zero-area surface faces; open shell boundaries are not reported). `issues` lists error messages only, `advisories` the warnings and info. `applications` lists the Kratos applications the case needs (the generated driver checks them before running); `checkInstall` asks the configured Python which of them it cannot import. `overrides` lists the paths the state's `additionalSettings` patch overrides (roadmap item 80), each with its document and set/remove action; a malformed patch is an `additional-settings-invalid` error and `ok` is false. Reads <stem>.kratoscase.json next to the mesh unless `state`/`casePath` is given. With `wavelength` (or `frequency` + `waveSpeed`) it also returns `wavelengthAdvice`, the largest element size h <= lambda/n that resolves the wave.",
      inputSchema: {
        meshPath: z.string().describe("Path to the mesh (any supported format)"),
        problemtype: z.string().optional().describe("Problemtype id (default: the state's problemtypeId)"),
        state: z.record(z.string(), z.unknown()).optional().describe("Inline CaseState to validate"),
        casePath: z.string().optional().describe("Path to a .kratoscase.json file"),
        quality: z.boolean().optional().describe("Run the mesh-quality checks (default true)"),
        qualityMaxElements: z.number().int().positive().optional().describe("Skip the quality checks above this many cells (default 200000)"),
        checkInstall: z.boolean().optional().describe("Also ask the configured Python which of the case's Kratos applications (reported as `applications`) it cannot import; the answer is `install.missingApplications`"),
        python: z.string().optional().describe("Python executable for checkInstall (default python3 / python)"),
        installPath: z.string().optional().describe("Compiled Kratos build root for checkInstall (empty = pip-installed Kratos)"),
        extraEnv: z.record(z.string(), z.string()).optional().describe("Extra environment variables for checkInstall"),
        wavelength: z.number().positive().optional().describe("Wavelength for the resolution rule h <= lambda/n (mesh length unit); the reply gains `wavelengthAdvice`. Never inferred from the case"),
        frequency: z.number().positive().optional().describe("Frequency, with waveSpeed, to derive the wavelength lambda = waveSpeed / frequency (used when `wavelength` is absent)"),
        waveSpeed: z.number().positive().optional().describe("Wave speed in the same length unit per time unit as frequency"),
        pointsPerWavelength: z.number().positive().optional().describe("Points per wavelength n for the rule (default 5)"),
        workspaceDirs: WORKSPACE_DIRS,
      },
    },
    runCancellable(caseValidate)
  );

  server.registerTool(
    "case_estimate_timestep",
    {
      description:
        "Read-only convective time-step estimate dt = safety * Courant * h / |U| for a mesh, with the length basis used (mean edge of the smallest element, its shortest edge when that element is thin, or a bounding-box volume/diagonal fallback when the mesh has no measurable elements — each reported with its limitation), flow-through time and, given endTime/outputInterval, step count, output-frame count and a rough storage range. Also returns a suggested end time (a stated multiple of the flow-through time, default 5) with the counts it implies, and warns when the case's end time is far shorter or more than three times longer. Guidance, not a stability guarantee for implicit, diffusive or structural solvers; zero velocity or a mesh with no usable bounds returns available:false with a reason. Arguments default to the saved case's problem values; nothing is written — apply a chosen step with case_write_state.",
      inputSchema: {
        meshPath: z.string().describe("Path to the mesh (any supported format)"),
        refVelocity: z.number().optional().describe("Reference velocity magnitude (mesh units per second)"),
        courant: z.number().positive().optional().describe("Target Courant number (default 1)"),
        safety: z.number().positive().optional().describe("Safety factor (default 0.9)"),
        endTime: z.number().positive().optional().describe("Simulation end time, for step/frame counts"),
        outputInterval: z.number().positive().optional().describe("Simulated time between output frames"),
        flowThroughs: z.number().positive().optional().describe("Stated multiple of the flow-through time the suggestion aims at (default 5)"),
      },
    },
    runCancellable(caseEstimateTimestep)
  );

  server.registerTool(
    "case_write_state",
    {
      description:
        "Write a CaseState to <stem>.kratoscase.json next to the mesh (the extension's Problemtype sidebar picks it up automatically). The state is normalized by the tolerant case parser; malformed pieces degrade to defaults with warnings. `additionalSettings` is an object of solver-document name → raw JSON text (roadmap item 80), merged last into that document with JSON Merge Patch rules; `problemtype_describe` lists the valid document names.",
      inputSchema: {
        meshPath: z.string().describe("Path to the mesh the case belongs to"),
        state: z.record(z.string(), z.unknown())
          .describe("The CaseState (start from problemtype_describe's defaultState)"),
      },
    },
    run(caseWriteState)
  );

  server.registerTool(
    "case_generate",
    {
      description:
        "Generate the Kratos simulation files and versioned preparation evidence next to the mesh: ProjectParameters.json, the materials JSON, MainKratos.py and kkss-preparation-v1.json — mirroring the extension's Generate button, including solver mesh-name adaptation (writes <stem>_case.mdpa when block renames are needed; the original mesh stays untouched). A non-.mdpa mesh is always converted to <stem>_case.mdpa first, since the solver reads .mdpa. Uses <stem>.kratoscase.json unless `state`/`casePath` is given; with only `problemtype`, generates from that problemtype's defaults. A state's `additionalSettings` map is merged last into each named solver document (roadmap item 80), and the applied changes are returned as `additionalSettings` when anything changed.",
      inputSchema: {
        meshPath: z.string().describe("Path to the mesh (any supported format)"),
        problemtype: z.string().optional()
          .describe("Problemtype id (default: the state's problemtypeId; required when no state exists)"),
        state: z.record(z.string(), z.unknown()).optional().describe("Inline CaseState"),
        casePath: z.string().optional().describe("Path to a .kratoscase.json file"),
        workspaceDirs: WORKSPACE_DIRS,
        applyHandoffSuggestions: z.boolean().optional().describe("Apply suggested condition and material assignments from <mesh>.handoff.json before generating (roadmap item 72)"),
      },
    },
    runCancellable(caseGenerate)
  );

  server.registerTool(
    "case_material_assign",
    {
      description:
        "Fill one SubModelPart's material from a catalog preset or explicit values, and write <stem>.kratoscase.json. A preset is applied as a SNAPSHOT: the resolved numbers plus the row's source, version and reference conditions are copied into the case, so editing the library afterwards never rewrites this case. " +
        "A preset that quotes kinematic viscosity and density fills DYNAMIC_VISCOSITY as μ = ρ·ν, exactly once per application; conversions and derivations are reported in the reply. " +
        "One material per SubModelPart — an existing assignment for that part is replaced. Refuses a law the problemtype does not declare, a preset that does not declare that law, and a value that cannot mean anything (a non-positive density or viscosity); those are the same checks case_validate reports and case_generate refuses on.",
      inputSchema: {
        meshPath: z.string().describe("Path to the mesh the case belongs to (any supported format)"),
        lawId: z.string().describe('Material law id from problemtype_describe, e.g. "newtonian_3d"'),
        smpPath: z.string().describe('Slash-separated SubModelPart path, e.g. "Parts/Fluid"'),
        preset: z.string().optional().describe("Catalog preset id or name (see material_preset_list)"),
        values: z.record(z.string(), z.number()).optional().describe("Explicit variable values instead of a preset, e.g. {DENSITY: 998.2}"),
        problemtype: z.string().optional().describe("Problemtype id (default: the state's problemtypeId; required when no state exists)"),
        state: z.record(z.string(), z.unknown()).optional().describe("Inline CaseState to update instead of the sidecar"),
        casePath: z.string().optional().describe("Path to a .kratoscase.json file to update"),
        workspaceDirs: WORKSPACE_DIRS,
      },
    },
    run(caseMaterialAssign)
  );

  server.registerTool(
    "material_preset_list",
    {
      description:
        "The material preset catalog: the rows shipped with the extension plus every workspace library file under <workspace>/.kratos/materials/*.json. Each entry carries the law ids it is compatible with, its values with their units, its reference conditions (temperature, pressure) and its source — a published property, a handbook table or your own measurement. " +
        'Filter with `law` to see what a given constitutive law can be filled from, or `preset` for one entry; `outputPath` writes the selection as an importable JSON file. Problems with library files are reported rather than hidden.',
      inputSchema: {
        preset: z.string().optional().describe("One preset id or name; omit for the whole catalog"),
        law: z.string().optional().describe("Only presets that declare compatibility with this material law id"),
        outputPath: z.string().optional().describe("Write the selection as a JSON preset file (importable with material_preset_import)"),
        workspaceDirs: WORKSPACE_DIRS,
      },
    },
    run(materialPresetList)
  );

  server.registerTool(
    "material_preset_import",
    {
      description:
        "Install a JSON preset file, or a FreeCAD .FCMat material card (units converted, inherited parent cards read from around it, author and licence kept), into the material library of the first listed workspace folder (.kratos/materials/<id>.json), where the extension's Materials form and material_preset_list pick it up. Validates every entry first: a row without a source, a non-numeric value or a malformed document is refused and nothing is written. Refuses to overwrite a different file with the same id.",
      inputSchema: {
        path: z.string().describe("Path to a JSON preset file (one object, or {version, presets:[…]}) or a .FCMat card"),
        workspaceDirs: WORKSPACE_DIRS,
        source: z.string().optional().describe("Where the values come from, for a .FCMat card that names no source"),
      },
    },
    run(materialPresetImport)
  );

  server.registerTool(
    "case_run",
    {
      description:
        "Start a Kratos solve for a mesh (generates the case files first unless generate:false). " +
        "Before launching it asks the configured Python whether it can import every Kratos application the case needs and refuses naming the missing ones; when that check cannot run the launch proceeds and the driver checks them itself (exit code 3). " +
        "The server never OWNS the run: its stdout is the JSON-RPC transport and it exits with its client, so the solver is always spawned DETACHED, with stdout and stderr appended to <stem>.kratosrun.log, and it survives this process by construction. " +
        "waitSeconds (default 10, 0 = return at once) is how long to block for the exit — one knob, not a wait flag plus a timeout. " +
        "Expiry is NOT a failure: it returns status \"running\" with the pid and the log path and the run continues, because there is no server-side timeout and the client's own request timeout is a number this process cannot observe. The absence of exitCode is what says the run has not ended. " +
        "Poll case_status afterwards — note it reports \"detached\" for the same live run, because it has only a pid and pids are reused, where case_run holds the handle and can honestly say \"running\". " +
        "Refuses to start over a run that may still be active unless force:true. " +
        "Optional guards arms automatic stops (wall-clock seconds, divergence factor, plateau window + tolerance), persisted in the sidecar so any adopting window enforces them; a guard stop reads cancelled with stopGuard naming the guard, never converged. " +
        "Once this process exits nothing can record how a detached run ended, and case_status will report it orphaned rather than invent an exit code.",
      inputSchema: {
        threads: z.number().int().positive().optional().describe("Verified Kratos thread count, applied before constructing the solver; recorded in the execution receipt."),
        meshPath: z.string().describe("Path to the mesh the case belongs to (any supported format)"),
        python: z
          .string()
          .optional()
          .describe("Python interpreter to run (default: python3, or python on Windows)"),
        installPath: z
          .string()
          .optional()
          .describe(
            "Kratos installation folder, or a source checkout whose build is under bin/<config>. Omit for a pip-installed Kratos, which needs no environment changes."
          ),
        extraEnv: z
          .record(z.string(), z.string())
          .optional()
          .describe("Extra environment variables for the solver process"),
        scriptName: z
          .string()
          .optional()
          .describe("Script to run in the case folder (default: the driver the case was generated with, MainKratos.py for a single-physics problemtype)"),
        waitSeconds: z
          .number()
          .optional()
          .describe("Seconds to wait for the exit before handing off (default 10, 0 = do not wait, max 600)"),
        generate: z
          .boolean()
          .optional()
          .describe(
            "Regenerate the case files first (default true). Skipping risks solving a stale ProjectParameters.json, which fails silently rather than loudly."
          ),
        force: z.boolean().optional().describe("Start even if a run may still be active"),
        problemtype: z.string().optional().describe("Problemtype id, when generating"),
        casePath: z.string().optional().describe("Case state file (default <stem>.kratoscase.json)"),
        workspaceDirs: WORKSPACE_DIRS,
        requestId: z.string().optional().describe("Stable queue request ID. Requires ownerId and runDirectory; retries never dispatch twice."),
        ownerId: z.string().optional().describe("Owner identity required for request lookup and cancellation."),
        runDirectory: z.string().optional().describe("Fresh isolated workspace for this run; mesh and case state are snapshotted here."),
        isolate: z.boolean().optional().describe("Plan a fresh per-run workspace from requestId instead of naming runDirectory: <case folder>/runs/<stem>-<requestId>. Requires requestId and ownerId; the requestId must also be usable as a folder name (letters, digits, . _ -, no colon); a retry with the same requestId finds the same workspace and never dispatches twice."),
        studyId: z.string().optional().describe("Study label recorded with the run in kkss-preparation-v1.json (isolated runs only)."),
        clonedFrom: z.string().optional().describe("requestId of an earlier run these settings were cloned from; recorded as a label. The earlier run's files are never touched."),
        guards: z.any().optional().describe("Optional automatic stops, persisted in the sidecar so any adopting window enforces them: { wallClockLimitSeconds (seconds from start), divergenceFactor (above 1: latest residual reaching this multiple of the best so far, or a step with no usable residual), plateau: { windowFrames (at least 2), tolerance (absolute, per monitor unit) } }. Each stops through the cooperative ladder and records stopGuard; a guard stop reads cancelled, never converged."),
      },
    },
    run(caseRun)
  );

  server.registerTool(
    "case_stop",
    {
      description:
        "Stop the latest Kratos run for a mesh, by the pid in its <stem>.kratosrun.json sidecar. " +
        "First writes the cooperative stop file (<stem>.kratosstop) that a case generated by this extension watches between solution steps, so the solver leaves its loop through the normal Finalize and every written result is complete — on every platform, Windows included. If it does not answer within the grace period (or the script predates the file), it escalates SIGINT then SIGTERM then SIGKILL, returning which rung worked (outcome / stopRung): SIGINT is what python turns into KeyboardInterrupt, so finalizers run and the last result file closes rather than truncating. Without the stop file Windows has no graceful rung — signals are not real, so it is an immediate terminate. " +
        "Records the stop before signalling so the run is reported cancelled rather than failed. A run started in the EDITOR is stopped too, but the editor owns its process handle and writes the final status, so it may still be recorded as failed — the Stop button in the Kratos Runs view gives the right label. " +
        "A run that has already ended is never signalled: pids are reused, so signalling one that is not verifiably the recorded run could hit an unrelated process.",
      inputSchema: {
        meshPath: z.string().optional().describe("Path to the mesh the case belongs to (legacy latest-run lookup)"),
        requestId: z.string().optional().describe("Stable execution request ID"),
        ownerId: z.string().optional().describe("Must match the recorded request owner; mismatches are refused"),
        runDirectory: z.string().optional().describe("Isolated run workspace holding the durable receipt"),
      },
    },
    run(caseStop)
  );

  server.registerTool(
    "case_status",
    {
      description:
        "Report the latest Kratos run for a mesh: its status, exit code, command, pid, and a vtk_output/ summary (file count and latest step). " +
        "For a static case with load steps, loadShare is the share of the load carried by the last good step (1 = all of it). " +
        "Reads the <stem>.kratosrun.json sidecar the extension writes, so an agent can see what a run started in the editor is doing — the MCP server cannot own a solver itself (its stdout is the JSON-RPC transport and it exits with its client). " +
        "Statuses are reconciled against the OS rather than repeated: a record still marked running whose process is gone reports \"orphaned\", and one whose pid is alive reports \"detached\" — never \"running\", because pids are reused so liveness is a maybe. " +
        "\"none\" means no run has ever been recorded for this mesh. " +
        "When run guards are armed (case_run guards), echoes them and reports which guard fired as stopGuard.",
      inputSchema: {
        meshPath: z.string().optional().describe("Path to the mesh the case belongs to (legacy latest-run lookup)"),
        requestId: z.string().optional().describe("Stable execution request ID"),
        ownerId: z.string().optional().describe("Must match the recorded request owner"),
        runDirectory: z.string().optional().describe("Isolated run workspace holding the durable receipt"),
      },
    },
    run(caseStatus)
  );

  server.registerTool(
    "case_run_quantity",
    {
      description:
        "A parameter sweep as a table: one saved-monitor definition (a history entity monitor, a point, a region reduction, or a strain gauge — the same JSON case_monitors takes) evaluated once per isolated run, one row per run with the case settings that DIFFER between the runs as columns (read from each run's kkss-preparation-v1.json, like case_compare). The value is the monitor's last evaluated frame. A run that is not terminal, has no receipt or wrote no frame is a row with a reason and no value. Read-only; .csv outputPath writes the table with the parameter columns first.",
      inputSchema: {
        runs: z.array(z.string()).min(1).describe("Run directories (or their .kkss-execution.json files)"),
        monitor: z.any().describe("A monitor definition: {id, name?, source:{type:'history'|'point'|'region'|'strainGauge', ...}}"),
        outputPath: z.string().optional().describe("Write the table as .csv"),
        plotParameter: z.string().optional().describe("Dotted path of a numeric case parameter (e.g. assignments.0.values.modulus), or \"auto\" for the first one: also returns `plot`, an inline plot recipe of the value against it (open it with plot_dataset or the Plots pane)"),
      },
    },
    runCancellable(caseRunQuantity)
  );

  server.registerTool(
    "case_compare",
    {
      description:
        "Compare two saved isolated runs of a case (or of cases sharing a source folder) without confusing them by file name. " +
        "Each side is a run directory (or its .kkss-execution.json): the comparison reads the execution receipt and the kkss-preparation-v1.json manifest that run wrote, so it is meaningful after a window reload and after switching the active case. " +
        "Reports: the identity each side records (requestId, ownerId, jobId, state), whether both describe the same source mesh bytes, problemtype, settings and CAD export revision, every differing setting as a dotted path with its two values, per-role artifact counts, artifacts that only one side has, outputs whose frozen revision differs (same name, different bytes), and paired outputs whose bytes neither side pinned a revision for (unverified, never reported as unchanged). " +
        "Refuses (comparable:false with problems) when a side is not a terminal isolated run, has no receipt, or both sides name the same directory: a live run's outputs are still changing and a legacy in-folder sidecar never recorded which bytes belonged to it. " +
        "Read-only: it never hashes today's outputs to upgrade a legacy receipt, and never starts, stops or rewrites anything.",
      inputSchema: {
        left: z.string().describe("First run directory, or the path of its .kkss-execution.json"),
        right: z.string().describe("Second run directory, or the path of its .kkss-execution.json"),
        quantity: z.any().optional().describe("Optional saved-monitor definition (same JSON as case_run_quantity's monitor) evaluated once on each side; the result gets a `quantity` table with one row per run"),
      },
    },
    runCancellable(caseCompare)
  );

  server.registerTool(
    "case_convergence",
    {
      description:
        "The solver convergence history of a case: per-step residual norm, convergence ratio, nonlinear iteration count and the solver's own converged flag, read from kkss-convergence-v2.jsonl beside the mesh (written by the generated MainKratos.py of the built-in problemtypes, including the FSI/CoSimulation coupling-iteration adapters and the generic user-defined JS/Python adapter `kkss.generic-convergence`). " +
        "Progress, completion, per-step convergence and the verdict are reported separately. The verdict is conservative: \"converged\" needs a completed run (an end record) whose evaluated steps all met the criterion; a run with no end record is \"incomplete\" however good its last residual; " +
        "an exception in the solve hook is \"solver-error\" — an unknown outcome, never proof of divergence; \"unavailable\" means no criterion was evaluated (a linear strategy) or nothing readable was written. When no file exists, `supported`/`adapter` and a reason distinguish a case whose adapter is unsupported (for example `case_optimization`) from a supported case that has not run yet. " +
        "A residual the solver did not publish is null, never 0, and its unit is undeclared (the norm depends on the criterion; see residualDefinition). A step counter that goes backwards starts a new segment (restarts). " +
        "`rows` is at most `limit` rows (default 200, max 10000), keeping the first, last and the not-converged/errored steps when it decimates; `outputPath` ending in .csv writes the full-resolution table. " +
        "Read-only: it never starts, stops or reconciles anything beyond reporting the run status the sidecar implies.",
      inputSchema: {
        meshPath: z.string().describe("Path to the mesh the case belongs to"),
        limit: z.number().int().min(2).max(10000).optional().describe("Maximum rows returned (default 200)"),
        outputPath: z.string().optional().describe("Write the full history as .csv"),
      },
    },
    run(caseConvergence)
  );

  server.registerTool(
    "case_export_results",
    {
      description:
        "Convert a case's solver output (the VTK frames in vtk_output/) to other meshio++ formats. The solver always writes VTK; this is the post-run conversion. " +
        "A time series becomes ONE file for `.xdmf`/`.xmf` (a single static mesh) and `.pvd` (an index plus one file per step); every other format gets one file per step named after the frame. " +
        "An XDMF whose mesh changes between steps falls back to one file per step with a warning. `formats` defaults to the case's saved output.exportFormats; `folder` (default `converted`, relative to the case folder) must not be inside the solver output folder. " +
        "A format that cannot be written is reported under `skipped` with the reason and never stops the others. The extension runs the same conversion automatically when a run finishes.",
      inputSchema: {
        meshPath: z.string().describe("Path to the mesh the case belongs to"),
        formats: z.array(z.string()).optional().describe('Extensions such as ".xdmf", ".pvd", ".exo", ".msh", ".med" (default: the case\'s saved exportFormats)'),
        folder: z.string().optional().describe("Output folder, absolute or relative to the case folder (default \"converted\")"),
      },
    },
    runCancellable(caseExportResults)
  );

  server.registerTool(
    "case_optimization",
    {
      description:
        "The progress of a Structural Optimization case (OptimizationApplication): the per-iteration summary the optimizer's ascii output process writes (the file named in the case's optimization_parameters.json, summary.csv by default), parsed with the reader the Kratos Runs row and the Optimization progress panel use. " +
        "Returns the problem formulation, the objective's current value and change from its initial value, each constraint's value and standardized value (satisfied when <= 0; unknown when the column is absent), and a verdict: finished, stopped (the cooperative stop finalizes the run), running, incomplete (no end-of-file marker: killed or crashed) or no-data. " +
        "`rows` is at most `limit` evenly spaced rows (default 200); `outputPath` ending in .csv writes every row. Read-only.",
      inputSchema: {
        meshPath: z.string().describe("Path to the mesh the case belongs to"),
        limit: z.number().int().min(2).max(10000).optional().describe("Maximum rows returned (default 200)"),
        outputPath: z.string().optional().describe("Write the full summary as .csv"),
      },
    },
    run(caseOptimization)
  );

  server.registerTool(
    "case_optimization_cad",
    {
      description:
        "The optimized geometry of a Structural Optimization case (OptimizationApplication) as CAD (STEP): the latest finished design-field frame (the folder the case's optimization_parameters.json names, Optimization_Results/ by default) written through the .step pipeline — fitCad into a real B-rep on a closed triangle skin (the B-rep also written beside it as <stem>.cad.json), the faceted solid otherwise. " +
        "`shape` (default) writes the frame mesh — vertex morphing moves the nodes, so the frame IS the optimized geometry. `topology` contours `densityField` (required there; an Elemental field is averaged to the nodes) at `threshold` (a field value, default half of full material; always reported because it defines the solid) into the solid first. Refusals name the cause: no optimization case, no design fields (VTU output off), no frames yet, an unknown density field (the frame's scalars are listed), a threshold the field never crosses, or a mesh with no skinnable surface.",
      inputSchema: {
        meshPath: z.string().describe("Path to the mesh the case belongs to"),
        mode: z.enum(["shape", "topology"]).optional().describe("Which solid to write (default shape)"),
        densityField: z.string().optional().describe("Topology only: the scalar field to contour (required there)"),
        threshold: z.number().optional().describe("Topology only: material at or above this field value (default: half of full material, taken from the case's materials file for DENSITY)"),
        thresholds: z.array(z.number()).optional().describe("Compare cuts instead of writing: one to six fractions of full material, e.g. [0.3, 0.5, 0.7]. Returns for each the volume kept, the number of loose pieces, the share left of every support and load region of the case, and the field value to pass as threshold to export it. Writes nothing; strength is not checked. Needs densityField."),
        fitCad: z
          .union([z.boolean(), z.record(z.string(), z.unknown())])
          .optional()
          .describe(
            "false = skip fitting, write the faceted solid. An object carries fitCad options: tolerance (number; <=0 automatic), exactEdges (bool), types (array of plane/sphere/cylinder/cone/torus), meshDeflection (number), maxDemotionRounds (int), freeform (bool), freeformDegree (3-8), freeformMaxControl (int), freeformSplit (bool), fillets (bool), threads (bool), and from meshio++ 17.13.0 the freeform pipeline: freeformMode (legacy|adaptive|network|auto; default legacy keeps every output as before), freeformParameterization (auto|projection|lscm|harmonic), extraordinaryVertex (g0|g1|g1x|g1xx), localRefine (knots|thb), freeformG1ToleranceDeg, freeformMaxControlPoints, layoutTargetPatchSize, layoutMaxValenceDeviation, resegmentRounds, layoutSnapToFeatures, validateBySurfaceSampling; refineSegmentation (bool; refine the patches before fitting) with refineTolerance (fraction of the bounding-box diagonal, kernel default 0.001); unknown keys are refused by the kernel. ADVICE for a rough or organic skin (an optimizer's output, a scan), where the defaults leave almost everything faceted: try {refineSegmentation: true, refineTolerance: 0.002} first — on a 22k-triangle optimized hook it took the faceted area from 94.7% to 41.9% in about three minutes, with the solid up to ~0.4% of the diagonal from the skin. The freeform modes are slower still (8-12x on a 3000-triangle copy of that skin, with a larger deviation) and can run for tens of minutes on a large one. The fit measures the solid against the skin it was fitted from by default (faceDeviation, meshio++ 17.11.0), and the export then states how far the solid lies from that skin and whether it came out closed; faceDeviation:false switches the measurement off."
          ),
        outputPath: z.string().optional().describe("Output .step file (default <case>_optimized.step in the case folder)"),
        excludeNewest: z.boolean().optional().describe("Drop the newest frame (a killed run can leave it half-written)"),
      },
    },
    run(caseOptimizationCad)
  );

  server.registerTool(
    "case_rom",
    {
      description:
        "The results of a ROM case (RomApplication): the number of modes from rom_data/RomParameters.json, the singular-value decay, the HROM element and condition ids (Kratos entity ids), the sampled parameters (RomSamples.json), the per-analysis progress the generated driver records and its end summary (stopped runs leave a partial database). " +
        "Lists are bounded by `limit` (default 200). Read-only.",
      inputSchema: {
        meshPath: z.string().describe("Path to the mesh the case belongs to"),
        limit: z.number().int().min(2).max(10000).optional().describe("Maximum list lengths returned (default 200)"),
      },
    },
    run(caseRom)
  );

  server.registerTool(
    "case_monitors",
    {
      description:
        "Saved monitors of a case: named quantities stored in <stem>.kratosmonitors.json beside the mesh and evaluated over the case's SAVED result frames with the plotting library's own extraction, plus an optional solver-live stream written by the generated driver (`liveInterval` samples a monitor every Nth solver step independently of the VTK cadence). " +
        "A monitor is a point value at an entity (source.type \"history\": kind Nodal/Elemental/Conditional, entityId, variable), a Nodal field interpolated at fixed coordinates (source.type \"point\": variable, coordinates [x,y,z]; survives remeshing, a gap where the point is outside the mesh), a regional quantity (source.type \"region\": kind, variable, operation min|max|mean|sum|boundaryMean|boundaryIntegral|pressureForce|pressureMoment|flux|reactionMoment, optional submodelpart, component, orientation, referencePoint, thickness, pressureOffset, pressureDensity), or a virtual strain gauge (source.type \"strainGauge\": variable (Nodal displacement), coordinates [x,y,z], direction [x,y,z], exactly one of radius or gaugeLength; the uniform strain best fitting the region's displacements, with axial/principal strains, angle and fit error). " +
        "Optional `stride` thins the saved frames after the fact (every Nth, first and last always kept); optional `unit` is a label only and nothing is converted. " +
        "Actions: `list` (default), `set` (add or replace by id, validated), `remove` (by id), `evaluate` (all monitors, or `ids`). " +
        "Evaluation reads the case's CURRENT saved outputs and returns `live` (the solver-live stream, or `liveAvailable: false` with a reason): it makes no run-ownership claim (the runId is only a label from the latest-run sidecar), and when the latest run did not finish its newest saved frame is left out and `partial` is true. " +
        "The solver-live hook samples `history` monitors and region sources boundaryMean/boundaryIntegral/mean/min/max/sum; `point` and `strainGauge` monitors stay saved-frame sources and are reported as unsupported with a reason rather than given invented live values. " +
        "To evaluate a specific isolated run instead, pass `run` (the binding returned by plot_run_bind) and `resultPath` (the bound result file): the receipt and the source/companion content revisions are verified before and after the scan, a changed or substituted run fails, and `verifiedRun` is returned. " +
        "A field, entity, region or frame that is missing is a null gap, never 0; diagnostics say which. `rows` is at most `limit` per monitor (default 200); `outputPath` ending in .csv writes the full-resolution table for all evaluated monitors. " +
        "Only set/remove write the sidecar (never over a file this version cannot parse or that a newer version wrote); evaluate is read-only.",
      inputSchema: {
        meshPath: z.string().describe("Path to the mesh the case belongs to"),
        action: z.enum(["list", "set", "remove", "evaluate"]).optional().describe("Default list"),
        monitor: z.unknown().optional().describe("For set: {id, name?, source, stride?, unit?, note?}"),
        id: z.string().optional().describe("For remove (and a single-monitor evaluate)"),
        ids: z.array(z.string()).max(64).optional().describe("For evaluate: only these monitors"),
        limit: z.number().int().min(2).max(10000).optional().describe("Maximum rows per monitor (default 200)"),
        outputPath: z.string().optional().describe("Evaluate: write the full table as .csv"),
        run: z.object({ recordPath: z.string(), runId: z.string(), ownerId: z.string(), requestId: z.string(), receiptRevision: z.string(), sourceRevision: z.string() }).optional().describe("Evaluate against this verified isolated run (from plot_run_bind)"),
        resultPath: z.string().optional().describe("With run: the bound result file"),
      },
    },
    async (args, extra) => {
      try {
        return { content: [{ type: "text" as const, text: JSON.stringify(await caseMonitors(args as never, plottingExecution(extra)), null, 2) }] };
      } catch (err) {
        return { content: [{ type: "text" as const, text: err instanceof Error ? err.message : String(err) }], isError: true };
      }
    }
  );

  server.registerTool(
    "problem_pack",
    {
      description:
        "Bundle a whole problem into one zip (the extension's File ▸ Save problem…): the mesh file, the edit recipe (<stem>.ops.json or an explicit recipePath), <stem>.kratoscase.json and the generated case files — the ones the case's preparation record names (for a coupled problemtype, its coupling document, participant documents and mesh slices), or ProjectParameters.json, MainKratos.py, the materials file(s) it references and <stem>_case.mdpa when there is no record — whichever exist. Writes a kratosproblem.json manifest into the archive.",
      inputSchema: {
        meshPath: meshPath,
        outputPath: z.string().optional()
          .describe("Archive to write (default: <stem>.kratosproblem.zip next to the mesh)"),
        recipePath: z.string().optional()
           .describe("Operations recipe to bundle (default: <stem>.ops.json next to the mesh, when present)"),
        provenance: z.enum(["auto", "sidecar", "none"]).optional().describe("auto/sidecar embed kratosprovenance.json inside the ZIP (source, recipe, versions and hashes); none adds no provenance. Source bytes stay unchanged."),
      },
    },
    run(problemPack)
  );

  server.registerTool(
    "problem_unpack",
    {
      description:
        "Extract a problem archive (the extension's File ▸ Load problem…) into a folder and report the contained mesh and ops recipe. Refuses to overwrite existing files unless `overwrite` is set. Apply the returned opsRecipePath with mesh_transform to reproduce the edited mesh.",
      inputSchema: {
        archivePath: z.string().describe("Path to a .zip problem archive"),
        destDir: z.string().optional()
          .describe("Folder to extract into (default: the archive's folder)"),
        overwrite: z.boolean().optional().describe("Overwrite existing files (default false)"),
      },
    },
    run(problemUnpack)
  );
}

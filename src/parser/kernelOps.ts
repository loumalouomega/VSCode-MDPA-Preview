/**
 * Derived meshes made by the meshio++ 17.23.0 sweep / layer / volume kernels:
 * `extrude`, `revolve`, `mirror`, `boundaryLayer`, `tetrahedralize`,
 * `errorSize` and `checkConformity`, and the 18.0.0 MMG family `adapt`,
 * `discretizeLevelset`, `meshDomain` plus `metricFromHessian`.
 *
 * The MMG kernels are the kernel's OWN MMG (5.8.0, linked into the FULL artifact only), a
 * separate path from the extension's in-place `remesh`/`levelset` ops, which keep running on
 * `@loumalouomega/mmg-wasm` and carry block/SubModelPart identity. These write a new mesh.
 * `cutLevelSet` / `cutQuadrature` (18.3.0, CutCells, full artifact only) cut the mesh on level-set point data.
 * `move` is deliberately not routed: it needs MMG's ELAS library, linked into neither artifact.
 *
 * Like `kernelMeshes.ts` these are DERIVED meshes (a new file, never an edit of
 * the open mesh), dispatched from `deriveMesh.ts` so the UI export and MCP
 * `mesh_derive` share one path, and the result is read back through plain
 * `meshioToModel`: the cells are newly created, so there is no correspondence
 * to the source to preserve. The kernel validates every option key and range
 * itself, so `options` is passed through verbatim (undefined/null dropped) and
 * its own message is the error.
 *
 * `projectToCad` is deliberately not routed: it needs a mesh AND a B-rep from
 * two sources, and the B-rep side channel only exists on an unedited CAD read
 * (see `meshCapabilities.ts`).
 *
 * Pure module (no vscode / DOM): the wasm is loaded through `loadMeshio`.
 */

import type { MdpaDiagnostic, MdpaModel } from "./types";
import { meshioToModel, modelToMeshio } from "./meshioConvert";
import { loadMeshio, loadMeshioFull, meshioFullInstalled, type MeshioModule } from "./meshio";
import { triangleSurfaceOf } from "./gridSample";
import { withKratosBlockNames, legalFields, type KernelMeshResult } from "./kernelMeshes";
import { splitMultiInterface } from "./splitMultiInterface";

export const KERNEL_OP_KINDS = ["extrude", "revolve", "mirror", "boundaryLayer", "tetrahedralize", "errorSize", "checkConformity", "findInterface", "splitInterface", "regionAdjacency", "adapt", "discretizeLevelset", "meshDomain", "metricFromHessian", "findIntersections", "tetToPoly", "convexHull", "delaunay2d", "delaunay3d", "reconstructSurface", "estimateNormals", "parameterize", "cutLevelSet", "cutQuadrature", "sections", "silhouette", "fitCurves", "clip", "thicken", "hollow", "exaggerate", "colorize", "profileSolid"] as const;
/** The kinds that need OpenCASCADE, which only the full artifact links (meshio++ 20.0.0). */
export const OCCT_KERNEL_KINDS: readonly KernelOpKind[] = ["profileSolid"];
/** The kinds that need MMG, which only the full artifact links (meshio++ 18.0.0). */
export const MMG_KERNEL_KINDS: readonly KernelOpKind[] = ["adapt", "discretizeLevelset", "meshDomain"];
/** The kinds that need CutCells, which only the full artifact links (meshio++ 18.3.0). */
export const CUT_KERNEL_KINDS: readonly KernelOpKind[] = ["cutLevelSet", "cutQuadrature"];
export type KernelOpKind = (typeof KERNEL_OP_KINDS)[number];

export interface KernelOpSpec {
  kind: KernelOpKind;
  /** meshio++ options of that kernel, verbatim (see the kernel's documentation); the kernel refuses unknown keys. */
  options?: Record<string, unknown>;
}

const defined = (o: Record<string, unknown>) => Object.fromEntries(Object.entries(o).filter(([, v]) => v !== undefined && v !== null));
const n = (x: number) => x.toLocaleString("en-US");
const f = (x: number) => (Number.isFinite(x) ? String(+x.toPrecision(4)) : "n/a");
type Mesh = Parameters<typeof meshioToModel>[0];

/** The meshio++ region name `modelToMeshio` gives a SubModelPart: its path, a nested part joined with dots. */
const regionName = (path: string): string => path.split("/").join(".");

/** The selector of the CELL region of a SubModelPart, or an error naming the option and the part. */
function partCellRegion(input: Mesh, path: unknown, key: string, kind: string): { name: string; kind: "cell" } {
  if (typeof path !== "string" || path.trim() === "") throw new Error(`${kind} needs options.${key}, the path of a SubModelPart that holds elements.`);
  const name = regionName(path.trim());
  if (!(input.regions ?? []).some((r) => r.name === name && r.kind === "cell")) {
    throw new Error(`${kind}: SubModelPart "${path}" was not found or holds no elements (options.${key}).`);
  }
  return { name, kind: "cell" };
}

/** One sentence for an MMG report. */
function mmgReport(r: { status: string; library: string; numPointsIn: number; numPointsOut: number; numElementsIn: number; numElementsOut: number; quality: { min: number; mean: number }; warnings: string[] }): string {
  return (
    `${r.library}: ${n(r.numPointsIn)} → ${n(r.numPointsOut)} node(s), ${n(r.numElementsIn)} → ${n(r.numElementsOut)} element(s), quality min ${f(r.quality.min)} / mean ${f(r.quality.mean)}` +
    (r.status === "lowFailure" ? " (MMG reported a low failure: the mesh is valid but not fully adapted)" : "") + "." + (r.warnings.length ? ` ${r.warnings.join(" ")}` : "")
  );
}

/** The volume cells a sweep made, e.g. "48 hexahedra, 4 wedges". */
function cellMix(r: { numHexahedra: number; numWedges: number; numPyramids: number; numTetrahedra: number }): string {
  const parts = [["hexahedra", r.numHexahedra], ["wedges", r.numWedges], ["pyramids", r.numPyramids], ["tetrahedra", r.numTetrahedra]] as const;
  return parts.filter(([, c]) => c > 0).map(([name, c]) => `${n(c)} ${name}`).join(", ") || "no cells";
}

/**
 * The module a kernel needs. The MMG kernels need the full artifact (a lean run would only throw
 * the kernel's own "needs {full: true}" refusal, so it is named here instead); `tetrahedralize`
 * prefers the full one because only it links Netgen, which keeps the surface triangles, and
 * falls back to the lean octree backend when the full pair is absent or `backend: "octree"` is asked.
 */
async function moduleFor(spec: KernelOpSpec, options: Record<string, unknown>): Promise<MeshioModule> {
  if (MMG_KERNEL_KINDS.includes(spec.kind)) {
    if (!meshioFullInstalled()) {
      throw new Error(`${spec.kind} runs on the MMG library that only the full meshio++ artifact links, and this install ships the lean one. Use the in-place Remesh (MMG) operation instead.`);
    }
    return loadMeshioFull();
  }
  if (CUT_KERNEL_KINDS.includes(spec.kind)) {
    if (!meshioFullInstalled()) {
      throw new Error(`${spec.kind} runs on the CutCells library that only the full meshio++ artifact links, and this install ships the lean one. Use Crop or the Clip export instead.`);
    }
    return loadMeshioFull();
  }
  if (OCCT_KERNEL_KINDS.includes(spec.kind)) {
    if (!meshioFullInstalled()) {
      throw new Error(`${spec.kind} builds the solid with OpenCASCADE, which only the full meshio++ artifact links, and this install ships the lean one.`);
    }
    return loadMeshioFull();
  }
  if (spec.kind === "tetrahedralize" && options.backend !== "octree" && meshioFullInstalled()) return loadMeshioFull();
  return loadMeshio();
}

/** Runs one of the 17.23.0 / 18.0.0 kernels on the open mesh and reads its mesh back. */
export async function kernelOpModel(model: MdpaModel, spec: KernelOpSpec, diagnostics: MdpaDiagnostic[] = []): Promise<KernelMeshResult> {
  if (!(KERNEL_OP_KINDS as readonly string[]).includes(spec.kind)) throw new Error(`kind must be one of ${KERNEL_OP_KINDS.join(", ")}.`);
  const options = defined(spec.options ?? {});
  const m = await moduleFor(spec, options);
  // The layer and volume meshers read a closed triangle skin; every other kernel takes the mesh as it is.
  const wantsSkin = spec.kind === "boundaryLayer" || spec.kind === "tetrahedralize";
  const { surface, note } = wantsSkin ? triangleSurfaceOf(model) : { surface: model, note: "" };
  const input = modelToMeshio(surface, diagnostics, { dim: 3 });
  const warn = (w: string[]) => (w.length ? ` ${w.join(" ")}` : "");
  const read = (mesh: unknown, rename: Record<string, string> = {}) => legalFields(withKratosBlockNames(meshioToModel(mesh as Mesh, diagnostics)), rename);

  switch (spec.kind) {
    case "extrude": {
      const r = m.extrude(input, options);
      return {
        model: read(r.mesh),
        summary:
          `Extruded: ${n(r.numCells)} cell(s) (${cellMix(r)}); min scaled Jacobian ${f(r.minScaledJacobian)}` +
          (r.numFlipped > 0 ? `, ${n(r.numFlipped)} FLIPPED cell(s)` : "") + "." + warn(r.warnings),
        suffix: "extruded",
      };
    }
    case "revolve": {
      const r = m.revolve(input, options);
      return {
        model: read(r.mesh),
        summary:
          `Revolved${r.full ? " (full turn, closed)" : ""}: ${n(r.numCells)} cell(s) (${cellMix(r)}); ${n(r.numOnAxis)} node(s) on the axis; min scaled Jacobian ${f(r.minScaledJacobian)}` +
          (r.numFlipped > 0 ? `, ${n(r.numFlipped)} FLIPPED cell(s)` : "") + "." + warn(r.warnings),
        suffix: "revolved",
      };
    }
    case "mirror": {
      const r = m.mirror(input, options);
      return {
        model: read(r.mesh),
        summary:
          `Mirrored: ${n(r.numPointsOnPlane)} node(s) on the plane, ${n(r.numFlippedCells)} cell(s) re-wound` +
          (r.numDroppedCells + r.numDroppedSides > 0 ? `, ${n(r.numDroppedCells)} cell(s) and ${n(r.numDroppedSides)} side(s) dropped` : "") + "." + warn(r.warnings),
        suffix: "mirrored",
      };
    }
    case "boundaryLayer": {
      const r = m.boundaryLayer(input, options);
      return {
        model: read(r.mesh),
        summary:
          `Boundary layer on ${note}: ${n(r.numCells)} cell(s) (${cellMix(r)}), thickness ${f(r.minThickness)}–${f(r.maxThickness)}, min scaled Jacobian ${f(r.minScaledJacobian)}` +
          (r.numShrunk + r.numFewerLayers + r.numCollapsed > 0 ? `; ${r.numShrunk} shrunk, ${r.numFewerLayers} with fewer layers, ${r.numCollapsed} collapsed` : "") +
          (r.numFrontCrossings > 0 ? `, ${r.numFrontCrossings} front crossing(s)` : "") +
          `; cap ${r.capClosed ? "closed" : "OPEN"}.` + warn(r.warnings),
        suffix: "boundary_layer",
      };
    }
    case "tetrahedralize": {
      const r = m.tetrahedralize(input, options);
      return {
        model: read(r.mesh, { sdf_distance: "SDF_DISTANCE" }),
        summary:
          `Tetrahedralized ${note} (${r.backend} backend): ${n(r.numTetrahedra)} tetrahedra, ${n(r.numPoints)} node(s), volume ${f(r.volume)}, dihedral ${f(r.minDihedralDeg)}°–${f(r.maxDihedralDeg)}°. ` +
          (r.boundaryPreserved ? "The surface triangles are kept." : `The boundary is fitted within ${f(r.hausdorffToSurface)} of the surface, not kept exactly.`) +
          (!m.hasNetgen() ? " (This build has no Netgen backend, so the native octree mesher ran; the full meshio++ artifact keeps the surface triangles.)" : "") + warn(r.warnings.filter((w) => !/no Netgen/.test(w))),
        suffix: "tetrahedralized",
      };
    }
    case "errorSize": {
      const r = m.errorSize(input, options);
      return {
        model: read(r.mesh),
        summary: `Error-driven size field over ${n(r.numCells)} cell(s) (${n(r.numSkipped)} skipped, ${n(r.numClamped)} clamped to the size limits).` + warn(r.warnings),
        suffix: "error_size",
      };
    }
    case "adapt":
    case "discretizeLevelset": {
      const r = spec.kind === "adapt" ? m.adapt(input, options) : m.discretizeLevelset(input, options);
      return {
        model: read(r.mesh),
        summary: `${spec.kind === "adapt" ? "Adapted" : "Level set discretized"} with ${mmgReport(r.report)}`,
        suffix: spec.kind === "adapt" ? "adapted" : "levelset",
      };
    }
    case "meshDomain": {
      const r = m.meshDomain(input, options);
      return {
        model: read(r.mesh),
        summary: `Meshed the planar domain (${n(r.numSubdomains)} subdomain(s), ${n(r.numHoles)} hole(s)) with ${mmgReport(r.report)}`,
        suffix: "domain",
      };
    }
    case "metricFromHessian": {
      const mesh = m.metricFromHessian(input, options);
      const out = read(mesh);
      const before = new Set(model.fields.map((fd) => `${fd.kind}:${fd.variable}`));
      const added = out.fields.filter((fd) => !before.has(`${fd.kind}:${fd.variable}`)).map((fd) => fd.variable);
      return {
        model: out,
        summary: `Metric from the Hessian: ${added.length > 0 ? `wrote ${added.join(", ")}` : "no new field"} (the size/metric input of an MMG adapt).`,
        suffix: "metric",
      };
    }
    case "tetToPoly": {
      // The median dual: one polyhedron per vertex. Read back through meshioToModel, the polyhedra become
      // tetrahedra plus the `model.polyhedra` side channel, which only the native .vtu writer folds back
      // into real polyhedra (every other writer sees the tetrahedra).
      const r = m.tetToPoly(input, options, true) as { mesh: Mesh; numNewPoints: number; numBoundaryFaces: number; numSplitVertices: number };
      const out = read(r.mesh);
      return {
        model: out,
        summary:
          `Polyhedral dual: ${n(out.polyhedra?.count ?? 0)} polyhedra, ${n(r.numNewPoints)} new point(s), ${n(r.numBoundaryFaces)} boundary face(s)${r.numSplitVertices > 0 ? `, ${n(r.numSplitVertices)} vertex(es) split across blocks` : ""}. ` +
          "Only a .vtu keeps the polyhedra; every other format receives their tetrahedral decomposition.",
        suffix: "dual",
      };
    }
    case "convexHull": {
      const r = m.convexHull(input, options);
      return {
        model: read(r.mesh, { hull_point_id: "SOURCE_NODE_INDEX" }),
        summary:
          `Convex hull (${r.dimension}-D): ${n(r.numVertices)} vertex(es), ${n(r.numFacets)} facet(s)` +
          (r.dimension === 3 ? `, area ${f(r.area)}, volume ${f(r.volume)}` : `, perimeter ${f(r.perimeter)}, area ${f(r.area)}`) + ". " +
          "SOURCE_NODE_INDEX is each vertex's 0-based position in the input node list.",
        suffix: "hull",
      };
    }
    case "delaunay2d": {
      const r = m.delaunay2d(input);
      return {
        model: read(r.mesh),
        summary:
          `Delaunay triangulation of the x, y plane: ${n(r.numTriangles)} triangle(s), ${n(r.numBoundary)} boundary edge(s)` +
          (r.numDuplicates > 0 ? `; ${n(r.numDuplicates)} point(s) coincide in x, y with an earlier one and are in no triangle` : "") + ".",
        suffix: "delaunay",
      };
    }
    case "delaunay3d": {
      const r = m.delaunay3d(input, options);
      const parts = [
        `Delaunay tetrahedralization: ${n(r.numTetrahedra)} tetrahedron(a), ${n(r.numBoundaryFacets)} boundary facet(s), volume ${f(r.volume)}`,
      ];
      if (r.numTrimmed > 0) parts.push(`${n(r.numTrimmed)} trimmed by alpha`);
      if (r.numDuplicates > 0) parts.push(`${n(r.numDuplicates)} duplicate point(s) skipped`);
      if (r.numUnused > 0) parts.push(`${n(r.numUnused)} unused point(s)`);
      if (r.numOpenEdges > 0) parts.push(`${n(r.numOpenEdges)} open edge(s)`);
      if (r.numNonManifoldEdges > 0) parts.push(`${n(r.numNonManifoldEdges)} non-manifold edge(s)`);
      const warn = r.warnings.length ? " Warnings: " + r.warnings.join("; ") : "";
      return {
        model: read(r.mesh),
        summary: parts.join(", ") + "." + warn,
        suffix: "delaunay3d",
      };
    }
    case "reconstructSurface": {
      const r = m.reconstructSurface(input, options);
      return {
        model: read(r.mesh),
        summary:
          `Reconstructed a surface from ${n(r.numSamples)} sample(s): ${n(r.numTriangles)} triangle(s), ${n(r.numComponents)} component(s)` +
          (r.estimatedNormals ? ", normals estimated" : "") + (r.numUndefined > 0 ? `; ${n(r.numUndefined)} lattice node(s) undefined (an open scan stays open)` : "") + ".",
        suffix: "reconstructed",
      };
    }
    case "parameterize": {
      const r = m.parameterize(input, options);
      // MdpaModel has no texture-coordinate slot, so the atlas rides as an ordinary 2-component nodal field.
      return {
        model: read(r.mesh, { uv: "UV", parameterize_parent_point: "PARAMETERIZE_PARENT_NODE", parameterize_chart: "PARAMETERIZE_CHART" }),
        summary:
          `UV atlas: ${n(r.numCharts)} chart(s), ${n(r.numSeamPoints)} seam point(s) split, L2 stretch ${f(r.stretch)}, packing ${f(r.packingEfficiency)}` +
          (r.numFlipped > 0 ? `, ${n(r.numFlipped)} FLIPPED triangle(s)` : "") + ". " +
          "The coordinates are the nodal field UV (2 components) — a .vtu or .mdpa keeps it; OBJ/glTF texture coordinates are not written by this extension.",
        suffix: "uv",
      };
    }
    case "estimateNormals": {
      const r = m.estimateNormals(input, options);
      return {
        model: read(r.mesh),
        summary: `Estimated normals for ${n(input.points.length / 3)} point(s) (${n(r.numComponents)} piece(s))` + (r.numDegenerate > 0 ? `; ${n(r.numDegenerate)} degenerate neighbourhood(s) read NaN` : "") + ".",
        suffix: "normals",
      };
    }
    case "findIntersections": {
      const r = m.findIntersections(input, { segments: true, ...options });
      if (!r.segments || r.numSegments === 0) {
        throw new Error(r.clean ? "The surface has no self-intersections, so there are no segments to write." : "The intersection produced no segments (only coplanar overlaps?).");
      }
      return {
        model: read(r.segments),
        summary: `Intersection curve: ${n(r.numSegments)} segment(s) from ${n(r.numPairs)} intersecting facet pair(s)${r.numCoplanar > 0 ? ` (${n(r.numCoplanar)} coplanar)` : ""}.` + warn(r.warnings),
        suffix: "intersections",
      };
    }
    case "cutLevelSet": {
      const r = m.cutLevelSet(input, options) as { mesh: Mesh; numCells: number; numCutCells: number; numUncutCells: number; numPieces: number; dimension: number; measure: number; selection: string; backend: string };
      return {
        model: read(r.mesh),
        summary:
          `Level-set cut (${r.selection}, ${r.backend}): ${n(r.numPieces)} piece(s) of ${n(r.numCutCells)} cut cell(s)` +
          (r.numUncutCells > 0 ? ` and ${n(r.numUncutCells)} whole cell(s)` : "") + `, ${r.dimension}-D measure ${f(r.measure)}.`,
        suffix: "cut",
      };
    }
    case "cutQuadrature": {
      const r = m.cutQuadrature(input, options) as { mesh: Mesh; numRules: number; numPoints: number; sumWeights: number; dimension: number; selection: string; backend: string };
      return {
        model: read(r.mesh, { quadrature_weight: "QUADRATURE_WEIGHT", quadrature_reference: "QUADRATURE_REFERENCE", quadrature_rule: "QUADRATURE_RULE", quadrature_parent_cell: "QUADRATURE_PARENT_CELL" }),
        summary:
          `Cut-cell quadrature (${r.selection}, ${r.backend}): ${n(r.numPoints)} point(s) in ${n(r.numRules)} rule(s), weights sum to ${f(r.sumWeights)}. ` +
          "A point cloud: QUADRATURE_WEIGHT, QUADRATURE_REFERENCE, QUADRATURE_RULE and QUADRATURE_PARENT_CELL are nodal fields.",
        suffix: "quadrature",
      };
    }
    case "sections": {
      const { direction, offsets, ...rest } = options as { direction?: number[]; offsets?: number[] };
      if (!Array.isArray(direction) || direction.length !== 3 || !Array.isArray(offsets) || offsets.length === 0) {
        throw new Error("sections needs options.direction (three numbers, the plane normal) and options.offsets (the plane positions along it).");
      }
      const mesh = m.sections(input, direction, offsets, rest);
      const out = read(mesh, { section_offset: "SECTION_OFFSET", section_chain: "SECTION_CHAIN", section_closed: "SECTION_CLOSED" });
      return { model: out, summary: `Sections: ${n(offsets.length)} plane(s) along (${direction.map(f).join(", ")}) gave ${n(out.blocks.reduce((a, b) => a + b.count, 0))} line segment(s); SECTION_OFFSET, SECTION_CHAIN and SECTION_CLOSED are cell fields.`, suffix: "sections" };
    }
    case "silhouette": {
      const r = m.silhouette(input, options);
      return {
        model: read(r.mesh),
        summary: `Silhouette: ${n(r.numLoops)} loop(s) (${n(r.numOuter)} outer, ${n(r.numHoles)} hole(s)), area ${f(r.area)}, perimeter ${f(r.perimeter)}` + (options.extrude ? `, extruded over ${f(r.minHeight)} to ${f(r.maxHeight)}` : "") + "." + warn(r.warnings),
        suffix: "silhouette",
      };
    }
    case "fitCurves": {
      const r = m.fitCurves(input, options);
      return {
        model: read(r.mesh),
        summary: `Curves: ${n(r.numLines)} line(s), ${n(r.numArcs)} arc(s), ${n(r.numCircles)} circle(s); worst residual ${f(r.maxResidual)} (tolerance ${f(r.tolerance)}).` + warn(r.warnings),
        suffix: "curves",
      };
    }
    case "clip": {
      const { origin, normal, ...rest } = options as { origin?: number[]; normal?: number[] };
      if (!Array.isArray(origin) || origin.length !== 3 || !Array.isArray(normal) || normal.length !== 3) {
        throw new Error("clip needs options.origin and options.normal (three numbers each); keepBelow and cap are optional.");
      }
      const r = m.clip(input, origin, normal, rest);
      return {
        model: read(r.mesh),
        summary: `Clipped: ${n(r.numKept)} facet(s) kept, ${n(r.numSplit)} split, ${n(r.numCapTriangles)} cap triangle(s) over ${n(r.numLoops)} loop(s)` + (r.numOpenChains > 0 ? `; ${n(r.numOpenChains)} OPEN chain(s) left uncapped` : "") + "." + warn(r.warnings),
        suffix: "clipped",
      };
    }
    case "thicken":
    case "hollow": {
      const key = spec.kind === "thicken" ? "thickness" : "wall";
      const { [key]: amount, ...rest } = options as Record<string, unknown>;
      if (typeof amount !== "number" || !(amount > 0)) throw new Error(`${spec.kind} needs options.${key} (a positive length).`);
      const r = spec.kind === "thicken" ? m.thicken(input, amount, rest) : m.hollow(input, amount, rest);
      return {
        model: read(r.mesh),
        summary: `${spec.kind === "thicken" ? "Thickened" : "Hollowed"} by ${f(amount)}: largest point move ${f(r.maxMove)}` +
          (r.numClamped + r.numFolded + r.numNotVisible > 0 ? `; ${n(r.numClamped)} clamped, ${n(r.numFolded)} folded, ${n(r.numNotVisible)} without a visible offset` : "") + `; ${n(r.numRimQuads)} rim quad(s).` + warn(r.warnings),
        suffix: spec.kind === "thicken" ? "thickened" : "hollowed",
      };
    }
    case "exaggerate": {
      const r = m.exaggerate(input, options);
      return { model: read(r.mesh), summary: `Deviation exaggerated: ${n(r.numMoved)} point(s) moved along their normals, clamp ${f(r.clamp)}, smoothing radius ${f(r.radius)}.` + warn(r.warnings), suffix: "exaggerated" };
    }
    case "colorize": {
      const r = m.colorize(input, options);
      return {
        model: read(r.mesh, { red: "COLOR_R", green: "COLOR_G", blue: "COLOR_B" }),
        summary: `Coloured by ${String(options.field)} over ${f(r.vmin)} to ${f(r.vmax)} (${r.location} data). Red, green and blue are the 0-255 ${r.location === "point" ? "nodal" : "cell"} fields COLOR_R, COLOR_G and COLOR_B (a .ply keeps no colours from this extension's writer).`,
        suffix: "colored",
      };
    }
    case "profileSolid": {
      const { features, ...rest } = options as { features?: string };
      if (typeof features !== "string" || !features.trim()) throw new Error("profileSolid needs options.features, e.g. 'extrude:10;fillet:0.5'.");
      const r = m.profileSolid(input, features, rest);
      return {
        model: read(r.mesh),
        summary: `Solid from the sketch (${r.provider}): ${n(r.numFaces)} face(s), area ${f(r.area)}, volume ${f(r.volume)}${r.valid ? "" : " — NOT valid"}.` + warn(r.warnings),
        suffix: "solid",
      };
    }
    case "findInterface": {
      const { regionA, regionB, ...rest } = options as Record<string, unknown>;
      const a = partCellRegion(input, regionA, "regionA", spec.kind);
      const b = partCellRegion(input, regionB, "regionB", spec.kind);
      const r = m.findInterface(input, a, b, { mode: "conforming", ...rest });
      if (r.report.numPairs === 0) throw new Error(`The two parts share no interface (${n(r.report.unmatchedA)} facet(s) of ${String(regionA)} and ${n(r.report.unmatchedB)} of ${String(regionB)} unmatched${rest.mode === "proximity" ? "" : "; try mode \"proximity\" with a gapTolerance for a non-conforming contact"}).`);
      return {
        model: read(r.mesh, { interface_gap: "INTERFACE_GAP", interface_measure: "INTERFACE_MEASURE", interface_parent_cell: "INTERFACE_PARENT_CELL", interface_parent_facet: "INTERFACE_PARENT_FACET", interface_partner_cell: "INTERFACE_PARTNER_CELL", interface_partner_facet: "INTERFACE_PARTNER_FACET" }),
        summary:
          `Interface between ${String(regionA)} and ${String(regionB)}: ${n(r.report.numPairs)} facet pair(s), area ${f(r.report.area)}, largest gap ${f(r.report.maxGap)}; ${n(r.report.unmatchedA)} and ${n(r.report.unmatchedB)} facet(s) unmatched. ` +
          "INTERFACE_GAP and INTERFACE_MEASURE are element fields; INTERFACE_PARENT_CELL / INTERFACE_PARTNER_CELL are 0-based positions in the input's element order (block by block).",
        suffix: "interface",
      };
    }
    case "splitInterface": {
      const { regionA, regionB, regions, all, addCohesive, ...rest } = options as Record<string, unknown>;
      if (all === true || Array.isArray(regions)) {
        const parts: string[] | "all" =
          all === true ? "all" : (regions as unknown[]).map((r) => String(r));
        const r = splitMultiInterface(model, { parts, addCohesive: addCohesive !== false });
        return { model: r.model, summary: r.summary, suffix: "split" };
      }
      // The interface is found first (conforming, region A's side) and its facets become a Side region to split along.
      const a = partCellRegion(input, regionA, "regionA", spec.kind);
      const b = partCellRegion(input, regionB, "regionB", spec.kind);
      const found = m.findInterface(input, a, b, { mode: "conforming", ...rest });
      if (found.report.numPairs === 0) throw new Error(`The two parts share no conforming interface, so there is nothing to split (${n(found.report.unmatchedA)} and ${n(found.report.unmatchedB)} facet(s) unmatched).`);
      const side = { name: "kratos:interface", kind: "side" as const, dim: 2, tag: -1, entries: BigInt64Array.from(found.report.sideA.flat(), BigInt) as unknown as Int32Array };
      const withSide = { ...input, regions: [...(input.regions ?? []), side] };
      const r = m.splitInterface(withSide, "kratos:interface", { addCohesive: addCohesive !== false });
      return {
        model: read(r.mesh),
        summary:
          `Split along the ${String(regionA)} / ${String(regionB)} interface (${n(found.report.numPairs)} facet(s)): ${n(r.report.numDuplicatedPoints)} node(s) duplicated` +
          (r.report.numCohesiveCells > 0 ? `, ${n(r.report.numCohesiveCells)} zero-thickness cohesive cell(s) inserted` : "") + ". " +
          "The result is a new mesh; node and element ids are not carried, and SubModelParts follow the kernel's regions.",
        suffix: "split",
      };
    }
    case "regionAdjacency": {
      const { regions, ...rest } = options as { regions?: unknown } & Record<string, unknown>;
      const names = Array.isArray(regions) ? (regions as unknown[]).map((p) => partCellRegion(input, p, "regions", spec.kind)) : undefined;
      const r = m.regionAdjacency(input, names);
      void rest;
      return {
        model: read(r, { interface_region_a: "REGION_A", interface_region_b: "REGION_B", interface_shared_count: "SHARED_COUNT", interface_measure: "INTERFACE_MEASURE", interface_parent_cell_a: "PARENT_CELL_A", interface_parent_cell_b: "PARENT_CELL_B", interface_parent_facet_a: "PARENT_FACET_A", interface_parent_facet_b: "PARENT_FACET_B" }),
        summary:
          `Region adjacency: the shared facets between every pair of ${names ? `${names.length} listed` : "element"} region(s), as triangles. ` +
          "REGION_A / REGION_B are the 0-based positions of the two regions (in the order given, otherwise the mesh's own region order).",
        suffix: "adjacency",
      };
    }
    case "checkConformity": {
      const r = m.checkConformity(input, { attachFlags: true, ...options });
      return {
        model: read(r.mesh),
        summary:
          `Conformity (${r.dimension}-D, ${r.interfaceMode}): ${r.conforming ? "conforming" : "NOT conforming"} — ${n(r.numHangingNodes)} hanging node(s), ${n(r.numTJunctions)} T-junction(s), ` +
          `${n(r.numPartialOverlaps)} partial overlap(s), ${n(r.numUnweldedFacets)} unwelded facet(s), ${n(r.numNonManifoldFacets)} non-manifold facet(s); ${n(r.numBoundaryFacets)} boundary facet(s).` + warn(r.warnings),
        suffix: "conformity",
      };
    }
  }
}

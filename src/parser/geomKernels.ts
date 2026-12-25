/**
 * Runtime-agnostic glue between the pure TypeScript geometry modules and the
 * Rust/WASM kernels (roadmap item 87). It never loads WebAssembly itself: the
 * caller hands in a mesh/walker handle (the nodejs build on the host, the web
 * build in the webview), so this file is bundled by both runtimes.
 */

import { EntityKind, MdpaModel } from "./types";
import type { MdpaWasmModule } from "./mdpaWasm";
import { IsoKernel } from "./isoSurface";
import {
  BuildDisplayGeometryOptions,
  Cell,
  DisplayKernel,
  FieldAttach,
  PreparedNodes,
} from "./render/displayGeometry";
import { BuiltDisplayGeometry } from "./render/types";
import { QualityKernel, Topo } from "./meshQuality";
import { SizeKernel } from "./meshSize";
import { SurfaceDefects } from "./surfaceDefects";
import type { MeshNormals, MeshNormalsKernel } from "./meshNormals";
import type { MeasureOptions, PartMeasures, PartMeasuresKernel } from "./partMeasures";
import type { ComponentInfo, ComponentsResult, ConnectedComponentsKernel } from "./splitComponents";
import type { EntityBlock, FieldData, MdpaDiagnostic, SubModelPart } from "./types";
import type { SimplexifyKernel, SimplexifyResult } from "./simplexify";
import type {
  PolyhedronDecomposition,
  PolyhedronDecomposeKernel,
  RaggedPolyhedronBlock,
} from "./polyhedronDecompose";
import type {
  ResolvedStressErrorParams,
  StressErrorKernel,
  StressErrorKernelOutput,
} from "./stressError";
import type {
  FieldCompareKernel,
  FieldCompareStats,
  MeshCompareKernel,
  MeshStructuralResult,
  SampleNodalFieldKernel,
} from "./meshCompare";
import type { RevolvedIntegrateKernel, RevolveAxis } from "./revolvedIntegrate";
import type { FieldIntegral, IntegralTotals } from "./fieldIntegrate";
import type {
  AverageFieldKernel,
  AverageFieldKernelInput,
  AverageFieldKernelOutput,
  FieldCalcKernel,
  FieldCalcKernelInput,
  FieldCalcKernelOutput,
} from "./fieldCalc";
import type {
  RefineSelectedCells,
  RefineSelectiveKernel,
  RefineSelectiveLevelResult,
  RefineUniformKernel,
  RefineUniformLevelResult,
} from "./refineMesh";
import type {
  MergeNodesKernel,
  MergeNodesResult,
} from "./mergeNodes";
import type {
  RenumberKernel,
  RenumberParams,
  RenumberResult,
} from "./renumberMesh";
import type {
  CollapseSliversKernel,
  CollapseSliversOptions,
  CollapseSliversResult,
} from "./collapseSlivers";
import type { CropKernel, CropParams, CropResult } from "./cropMesh";
import type {
  Axis as CoordsAxis,
  TransformCoordsKernel,
} from "./transformCoords";
import type {
  LinearizeKernel,
  LinearizeResult,
} from "./linearize";
import type {
  DeleteSubModelPartKernel,
  DeleteSubModelPartResult,
} from "./deleteSubModelPart";
import type {
  CellSelection,
  SelectCellsKernel,
  SelectCellsResult,
} from "./selectCells";
import type {
  ElementMeasuresKernel,
  ElementMeasuresResult,
} from "./selectCells";
import type {
  RemoveOrphanNodesKernel,
  RemoveOrphanNodesResult,
} from "./removeOrphanNodes";
import type {
  LinearizedTensorSummary,
  ResolvedSectionForces,
  ResolvedSolidStress,
  ResolvedStressLinearization,
  SectionResultantKernel,
  StressLinearizationKernel,
  StressLinearizationReport,
  StressLinearizationSample,
} from "./sectionResultant";
import type { PlaneCutKernel, PlaneCutResult } from "./planeCut";
import type {
  BoundaryQuadrature,
  FlowBalanceCore,
  FlowBalanceKernel,
  FlowQuadratureKernel,
  QuadratureSample,
  ResolvedFlowBalanceInputs,
} from "./flowBalance";
import type { SectionPartResultant, SectionResultantReport } from "./sectionResultantTypes";
import type {
  PredictionCompareKernel,
  PredictionCompareKernelOutput,
} from "./predictedField";
import type {
  RecoverBoundaryFluxKernel,
  RecoverFluxKernelInput,
  RecoverFluxKernelOutput,
} from "./boundaryFlux";
import type {
  StreamlineKernel,
  StreamlineKernelInput,
  StreamlineTracer,
  StreamTermination,
} from "./streamlines";
import type {
  ParticleTraceKernel,
  ParticleTraceLine,
  ParticleTraceSession,
} from "./particleTrace";
import type { Vec3 } from "./cellLocator";
import type {
  RemeshFieldOutput,
  RemeshFieldsKernel,
  RemeshMappedFieldResult,
} from "./remeshFields";
import {
  layoutIndices,
  layoutWidth,
  resolveTensorInvariantsParams,
  type TensorInvariant,
  type TensorInvariantsKernel,
  type TensorInvariantsKernelOutput,
  type TensorInvariantsParams,
} from "./tensorInvariants";
import { carryFieldMeta, checkCompatible } from "./fieldDimensions";
import { findSubModelPart } from "./subModelPartExtract";
import {
  constraintNodeIds,
  countConstraints,
  definedConstraintIds,
  maxDefinedConstraintId,
  offsetConstraints,
  pruneSubModelPartConstraints,
  type ConstraintBlock,
} from "./constraintsParser";
import { rebasePaths } from "./subModelPartTree";
import type { PropertySet } from "./propertiesParser";
import type { GlobalSpec } from "./globalReduce";
import type {
  MergeManyResult,
  MergeMeshKernel,
  MergeMeshParams,
  MergeSource,
} from "./mergeMesh";
import type {
  Cat,
  Harvest,
  MmgKind,
  MmgModuleChoice,
  RefInfo,
  RemeshRebuildKernel,
  RemeshStageKernel,
  SideInfo,
  Staged,
  StagedCat,
} from "./remesh";
import type {
  TransformFieldKernel,
  TransformFieldParams,
} from "./transformField";
import type {
  ApplyDisplacementKernel,
  ApplyDisplacementParams,
} from "./applyDisplacement";
import type {
  CellInversionKernel,
  InvertedCells,
} from "./cellInversion";
import type {
  LimitCheckKernel,
  LimitCheckParams,
} from "./limitCheck";
import type {
  PlyFailureKernel,
  PlyFailureParams,
} from "./plyFailure";
import type { ConditionFieldKernel } from "./fieldManage";
import type { FieldHistogramKernel } from "./fieldHistogram";
import type { LoadCaseCombineKernel } from "./loadCaseCombine";
import type { TemporalStatsKernel } from "./fieldSeriesStats";
import type { GlobalReduceKernel } from "./globalReduce";
import type { ThresholdCellsKernel } from "./thresholdCells";
import type { AleQualityKernel } from "./aleQuality";
import type { ConvertFieldUnitsKernel } from "./fieldDimensions";
import type { SetElementRadiusKernel } from "./setElementRadius";
import type { FormulaCellsKernel } from "./formulaSelect";
import type { BeamSegmentsKernel, BeamStatsKernel, DefaultBeamRadiusKernel } from "./beamElements";
import type { BeamDrawingKernel, BeamLocalAxesKernel, ShellCellsKernel } from "./render/sections";
import type { ShellSlabKernel } from "./render/shellSlab";
import { deformOutlineLinesTs } from "./render/deformOutline";
import type { DeformOutlineKernel } from "./render/deformOutline";
import type { ExplodeKernel } from "./render/explodeDisplay";
import type { DetectLatticeKernel, Lattice } from "./render/imageLattice";
import { computeFeatureNormalsTs } from "./render/featureNormals";
import type { FeatureNormalsKernel } from "./render/featureNormals";
import type { FrequencyResponseKernel } from "./frequencyResponse";
import type { DefaultSphereRadiusKernel, SphereStatsKernel } from "./sphereElements";
import { finalizeModel } from "./modelBuilder";
import { cellCategory, cornerCount } from "./writers/writerCommon";

export type GeomMeshHandle = InstanceType<NonNullable<MdpaWasmModule["WasmGeomMesh"]>>;
export type GeomMeshCtor = NonNullable<MdpaWasmModule["WasmGeomMesh"]>;
export type DefectsWalkerCtor = NonNullable<MdpaWasmModule["WasmSurfaceDefects"]>;
export type IsoExtractorCtor = NonNullable<MdpaWasmModule["WasmIsoExtractor"]>;
export type DisplayBuilderCtor = NonNullable<MdpaWasmModule["WasmDisplayBuilder"]>;
export type MeshNormalsCtor = NonNullable<MdpaWasmModule["WasmMeshNormals"]>;
export type PartMeasuresCtor = NonNullable<MdpaWasmModule["WasmPartMeasures"]>;
export type ConnectedComponentsCtor = NonNullable<MdpaWasmModule["WasmConnectedComponents"]>;
export type TensorInvariantsCtor = NonNullable<MdpaWasmModule["WasmTensorInvariants"]>;
export type SimplexifyCtor = NonNullable<MdpaWasmModule["WasmSimplexify"]>;
export type PolyhedronDecomposeCtor = NonNullable<MdpaWasmModule["WasmPolyhedronDecompose"]>;
export type StressErrorCtor = NonNullable<MdpaWasmModule["WasmStressError"]>;
export type MeshCompareCtor = NonNullable<MdpaWasmModule["WasmMeshCompare"]>;
export type FieldCompareCtor = NonNullable<MdpaWasmModule["WasmCompareField"]>;
export type AverageFieldCtor = NonNullable<MdpaWasmModule["WasmAverageField"]>;
export type FieldCalcCtor = NonNullable<MdpaWasmModule["WasmFieldCalc"]>;
export type RefineUniformCtor = NonNullable<MdpaWasmModule["WasmRefineUniform"]>;
export type RefineSelectiveCtor = NonNullable<MdpaWasmModule["WasmRefineSelective"]>;
export type MergeNodesCtor = NonNullable<MdpaWasmModule["WasmMergeNodes"]>;
export type RenumberCtor = NonNullable<MdpaWasmModule["WasmRenumber"]>;
export type CollapseSliversCtor = NonNullable<MdpaWasmModule["WasmCollapseSlivers"]>;
export type CropMeshCtor = NonNullable<MdpaWasmModule["WasmCropMesh"]>;
export type SelectCellsCtor = NonNullable<MdpaWasmModule["WasmSelectCells"]>;
export type DeleteSubModelPartCtor = NonNullable<MdpaWasmModule["WasmDeleteSubModelPart"]>;
export type LinearizeCtor = NonNullable<MdpaWasmModule["WasmLinearize"]>;
export type TransformCoordsCtor = NonNullable<MdpaWasmModule["WasmTransformCoords"]>;
export type TransformFieldCtor = NonNullable<MdpaWasmModule["WasmTransformField"]>;
export type ApplyDisplacementCtor = NonNullable<MdpaWasmModule["WasmApplyDisplacement"]>;
export type CellInversionCtor = NonNullable<MdpaWasmModule["WasmCellInversion"]>;
export type LimitCheckCtor = NonNullable<MdpaWasmModule["WasmLimitCheck"]>;
export type PlyFailureCtor = NonNullable<MdpaWasmModule["WasmPlyFailure"]>;
export type ConditionFieldCtor = NonNullable<MdpaWasmModule["WasmConditionField"]>;
export type FieldHistogramCtor = NonNullable<MdpaWasmModule["WasmFieldHistogram"]>;
export type MeshGeometryHashFn = NonNullable<MdpaWasmModule["meshGeometryHash"]>;
export type LoadCaseTargetCtor = NonNullable<MdpaWasmModule["WasmLoadCaseTarget"]>;
export type TemporalStatsCtor = NonNullable<MdpaWasmModule["WasmTemporalStats"]>;
export type FieldReduceFn = NonNullable<MdpaWasmModule["reduceFieldValues"]>;
export type ThresholdCellsCtor = NonNullable<MdpaWasmModule["WasmThresholdCells"]>;
export type AleQualityCtor = NonNullable<MdpaWasmModule["WasmAleQuality"]>;
export type FieldConvertUnitsCtor = NonNullable<MdpaWasmModule["WasmFieldConvertUnits"]>;
export type SetElementRadiusCtor = NonNullable<MdpaWasmModule["WasmSetElementRadius"]>;
export type FormulaSelectCtor = NonNullable<MdpaWasmModule["WasmFormulaSelect"]>;
export type BeamStatsCtor = NonNullable<MdpaWasmModule["WasmBeamStats"]>;
export type BeamSegmentsCtor = NonNullable<MdpaWasmModule["WasmBeamSegments"]>;
export type BeamDrawingCtor = NonNullable<MdpaWasmModule["WasmBeamDrawing"]>;
export type DetectLatticeCtor = NonNullable<MdpaWasmModule["WasmDetectLattice"]>;
export type FeatureNormalsCtor = NonNullable<MdpaWasmModule["WasmFeatureNormals"]>;
export type ShellCellsCtor = NonNullable<MdpaWasmModule["WasmShellCells"]>;
export type ShellSlabCtor = NonNullable<MdpaWasmModule["WasmShellSlab"]>;
export type DeformOutlineCtor = NonNullable<MdpaWasmModule["WasmDeformOutline"]>;
export type ExplodeCtor = NonNullable<MdpaWasmModule["WasmExplode"]>;
export type BeamLocalAxesCtor = NonNullable<MdpaWasmModule["WasmBeamLocalAxes"]>;
export type FrequencyPeakCtor = NonNullable<MdpaWasmModule["WasmFrequencyPeak"]>;
export type DefaultBeamRadiusCtor = NonNullable<MdpaWasmModule["WasmDefaultBeamRadius"]>;
export type SphereStatsCtor = NonNullable<MdpaWasmModule["WasmSphereStats"]>;
export type DefaultSphereRadiusCtor = NonNullable<MdpaWasmModule["WasmDefaultSphereRadius"]>;
export type MergeMeshCtor = NonNullable<MdpaWasmModule["WasmMergeMesh"]>;
export type RemeshStageCtor = NonNullable<MdpaWasmModule["WasmRemeshStage"]>;
export type RemeshRebuildCtor = NonNullable<MdpaWasmModule["WasmRemeshRebuild"]>;
export type ElementMeasuresCtor = NonNullable<MdpaWasmModule["WasmElementMeasures"]>;
export type RemoveOrphanNodesCtor = NonNullable<MdpaWasmModule["WasmRemoveOrphanNodes"]>;
export type NodalFieldSampleCtor = NonNullable<MdpaWasmModule["WasmNodalFieldSample"]>;
export type RevolvedIntegrateCtor = NonNullable<MdpaWasmModule["WasmRevolvedIntegrate"]>;
export type SectionResultantCtor = NonNullable<MdpaWasmModule["WasmSectionResultant"]>;
export type PlaneCutCtor = NonNullable<MdpaWasmModule["WasmPlaneCut"]>;
export type SolidSectionResultantCtor = NonNullable<MdpaWasmModule["WasmSolidSectionResultant"]>;
export type StressLinearizationCtor = NonNullable<MdpaWasmModule["WasmStressLinearization"]>;
export type RemeshFieldsCtor = NonNullable<MdpaWasmModule["WasmRemeshFields"]>;
export type FlowBalanceCtor = NonNullable<MdpaWasmModule["WasmFlowBalance"]>;
export type PredictionCompareCtor = NonNullable<MdpaWasmModule["WasmPredictionCompare"]>;
export type BoundaryFluxCtor = NonNullable<MdpaWasmModule["WasmBoundaryFlux"]>;
export type StreamlineTracerCtor = NonNullable<MdpaWasmModule["WasmStreamlineTracer"]>;
export type ParticleTracerCtor = NonNullable<MdpaWasmModule["WasmParticleTracer"]>;

const CATEGORY: Record<string, number> = { line: 0, surface: 1, volume: 2 };

function flatFaces(t: Topo): Int32Array {
  const out: number[] = [];
  for (const f of t.faces ?? []) out.push(f.length, ...f);
  return Int32Array.from(out);
}

export function newGeomMesh(Mesh: GeomMeshCtor, model: MdpaModel): GeomMeshHandle {
  return new Mesh(model.nodeIds.subarray(0, model.nodeCount), model.coords.subarray(0, model.nodeCount * 3));
}

export function qualityKernel(mesh: GeomMeshHandle): QualityKernel {
  return {
    block: (b, t) => mesh.qualityBlock(CATEGORY[t.category], t.corners, flatFaces(t), b.stride, b.connectivity, b.count),
    gradation: () => mesh.gradation(),
  };
}

export function sizeKernel(mesh: GeomMeshHandle): SizeKernel {
  return {
    block: (b, t) => mesh.sizeBlock(CATEGORY[t.category], t.corners, flatFaces(t), b.stride, b.connectivity, b.count),
    nodalH: () => mesh.nodalHByPosition(),
  };
}

/** Run the surface-defect walk on `Walker`; the caller frees nothing (done here). */
export function surfaceDefectsWith(Walker: DefectsWalkerCtor, model: MdpaModel): SurfaceDefects {
  const walker = new Walker(model.nodeIds.subarray(0, model.nodeCount), model.coords.subarray(0, model.nodeCount * 3));
  try {
    const blocks = model.blocks.filter((b) => cellCategory(b.vtkCellType) === "surface");
    for (const block of blocks) {
      const corners = Math.min(cornerCount(block.vtkCellType) || block.stride, block.stride);
      walker.addBlock(corners, block.stride, block.connectivity, block.count);
    }
    const pairs = (a: Int32Array): [number, number][] => {
      const out: [number, number][] = [];
      for (let i = 0; i + 1 < a.length; i += 2) out.push([a[i], a[i + 1]]);
      return out;
    };
    const faces = (a: Uint32Array): { kind: EntityKind; id: number }[] => {
      const out: { kind: EntityKind; id: number }[] = [];
      for (let i = 0; i + 1 < a.length; i += 2) {
        const b = blocks[a[i]];
        out.push({ kind: b.kind, id: b.entityIds[a[i + 1]] });
      }
      return out;
    };
    return {
      surfaceCellCount: walker.faceCount(),
      boundaryEdges: pairs(walker.boundaryEdges()),
      nonManifoldEdges: pairs(walker.nonManifoldEdges()),
      inconsistentFaces: faces(walker.inconsistentFaces()),
      degenerateFaces: faces(walker.degenerateFaces()),
    };
  } finally {
    try {
      walker.free();
    } catch {
      /* a trapped handle stays borrowed */
    }
  }
}

/** The whole contouring run on a `WasmIsoExtractor` (roadmap item 87). */
export function isoKernel(Extractor: IsoExtractorCtor): IsoKernel {
  return {
    contour: (model, field, isoValue) => {
      const meta = {
        isoValue,
        components: field.components,
        blocks: model.blocks.map((b) => ({
          vtkCellType: b.vtkCellType ?? null,
          stride: b.stride,
          count: b.count,
        })),
      };
      const extractor = new Extractor(JSON.stringify(meta));
      try {
        extractor.setNodes(
          model.nodeIds.subarray(0, model.nodeCount),
          model.coords.subarray(0, model.nodeCount * 3)
        );
        for (const b of model.blocks) extractor.addBlock(b.connectivity);
        extractor.setField(field.ids, field.values);
        extractor.finish();
        return {
          points: extractor.points(),
          triangles: extractor.triangles(),
          lines: extractor.lines(),
          is2D: extractor.is2d(),
        };
      } finally {
        try {
          extractor.free();
        } catch {
          /* a trapped handle stays borrowed */
        }
      }
    },
  };
}

/**
 * The linear display build on a `WasmDisplayBuilder` (roadmap item 87,
 * display phase). The TS-side conversion is the flattening below: cells to
 * bulk arrays and the attach callbacks evaluated once per node/cell into
 * aligned scalar arrays (NaN preserved), so the Rust weld/routing loop
 * never calls back into JS.
 */
export function displayKernel(Builder: DisplayBuilderCtor): DisplayKernel {
  return {
    build: (prep: PreparedNodes, cells: Cell[], attach?: FieldAttach, opts?: BuildDisplayGeometryOptions) => {
      const wantPickMaps = !!opts?.wantPickMaps;
      const hasPointScalars = !!attach?.pointScalar;
      const hasCellScalars = !!attach?.cellScalar;

      const nodeIds = new Int32Array(prep.index.size);
      for (const [id, idx] of prep.index) nodeIds[idx] = id;

      const total = cells.reduce((n, c) => n + c.nodeIds.length, 0);
      const types = new Int32Array(cells.length);
      const counts = new Int32Array(cells.length);
      const entities = new Int32Array(cells.length);
      const flat = new Int32Array(total);
      let off = 0;
      cells.forEach((c, i) => {
        types[i] = c.cellType ?? -1;
        counts[i] = c.nodeIds.length;
        entities[i] = c.entityId ?? -1;
        flat.set(c.nodeIds, off);
        off += c.nodeIds.length;
      });

      const meta = {
        wantPickMaps,
        hasPointScalars,
        hasCellScalars,
        curvedLevel: opts?.curved ? opts.curved.level : null,
      };
      const builder = new Builder(JSON.stringify(meta));
      try {
        builder.setNodes(nodeIds, prep.coords.subarray(0, prep.index.size * 3));
        builder.setCells(types, counts, entities, flat);
        if (hasPointScalars) {
          const bulk = new Float64Array(prep.index.size);
          for (let i = 0; i < nodeIds.length; i++) bulk[i] = attach!.pointScalar!(nodeIds[i]);
          builder.setPointScalars(bulk);
        }
        if (hasCellScalars) {
          const bulk = new Float64Array(cells.length);
          cells.forEach((c, i) => {
            bulk[i] = attach!.cellScalar!(c.entityId);
          });
          builder.setCellScalars(bulk);
        }
        builder.finish();
        if (builder.isNull()) return null;
        const geometry: BuiltDisplayGeometry["geometry"] = { points: builder.points() };
        const polys = builder.polys();
        if (polys.length) geometry.polys = polys;
        const lines = builder.lines();
        if (lines.length) geometry.lines = lines;
        const verts = builder.verts();
        if (verts.length) geometry.verts = verts;
        if (hasPointScalars && attach) {
          geometry.pointScalars = { name: attach.name, values: builder.pointScalars() };
        } else if (hasCellScalars && attach) {
          geometry.cellScalars = { name: attach.name, values: builder.cellScalars() };
        }
        const built: BuiltDisplayGeometry = { geometry };
        if (wantPickMaps) {
          built.pointGlobalIds = builder.pointGlobalIds();
          built.cellEntityIds = builder.cellEntityIds();
        }
        return built;
      } finally {
        try {
          builder.free();
        } catch {
          /* a trapped handle stays borrowed */
        }
      }
    },
  };
}

/** The whole face-normal/winding pass on a `WasmMeshNormals` handle (roadmap item 87 follow-up). */
export function meshNormalsKernel(Ctor: MeshNormalsCtor): MeshNormalsKernel {
  return {
    compute(model) {
      const handle = new Ctor(
        model.nodeIds.subarray(0, model.nodeCount),
        model.coords.subarray(0, model.nodeCount * 3)
      );
      try {
        for (const b of model.blocks) {
          handle.addBlock(
            b.vtkCellType === undefined ? -1 : b.vtkCellType,
            b.count,
            b.stride,
            b.entityIds.subarray(0, b.count),
            b.connectivity
          );
        }
        handle.finish();
        const stats = JSON.parse(handle.statsJson()) as { count: number; inconsistent: number; degenerate: number };
        return {
          centroids: handle.centroids(),
          normals: handle.normals(),
          count: stats.count,
          inconsistent: stats.inconsistent,
          inconsistentIds: Array.from(handle.inconsistentIds()),
          degenerate: stats.degenerate,
        };
      } finally {
        try {
          handle.free();
        } catch {
          /* a trapped handle stays borrowed */
        }
      }
    },
  };
}

/** The whole cell/part measurement pass on a `WasmPartMeasures` builder (roadmap item 87 follow-up). */
export function partMeasuresKernel(Ctor: PartMeasuresCtor): PartMeasuresKernel {
  return {
    compute(model, options: MeasureOptions) {
      interface FlatPart { path: string; children: number[]; elements: Int32Array; conditions: Int32Array; geometries: Int32Array }
      const flat: FlatPart[] = [];
      const add = (p: MdpaModel["subModelParts"][number]): number => {
        const idx = flat.length;
        const entry: FlatPart = {
          path: p.path,
          children: [],
          elements: p.elementIds,
          conditions: p.conditionIds,
          geometries: p.geometryIds,
        };
        flat.push(entry);
        for (const child of p.children) entry.children.push(add(child));
        return idx;
      };
      for (const p of model.subModelParts) add(p);
      const axis = options.revolveAbout === "x" ? 1 : options.revolveAbout === "y" ? 2 : 0;
      const meta = {
        axis,
        parts: flat.map((p) => ({ path: p.path, children: p.children })),
      };
      const handle = new Ctor(
        JSON.stringify(meta),
        model.nodeIds.subarray(0, model.nodeCount),
        model.coords.subarray(0, model.nodeCount * 3)
      );
      try {
        for (const b of model.blocks) {
          const kind = b.kind === "Elements" ? 0 : b.kind === "Conditions" ? 1 : 2;
          handle.addBlock(
            kind,
            b.vtkCellType === undefined ? -1 : b.vtkCellType,
            b.count,
            b.stride,
            b.entityIds.subarray(0, b.count),
            b.connectivity
          );
        }
        flat.forEach((p, i) => handle.addPart(i, p.elements, p.conditions, p.geometries));
        handle.finish();
        const raw = JSON.parse(handle.resultJson()) as {
          total: { value: number; dimension: 1 | 2 | 3 } | null;
          boundary: { value: number; dimension: 1 | 2 | 3 } | null;
          parts: { path: string; measure: { value: number; dimension: 1 | 2 | 3 } | null }[];
          revolvedAbout?: "x" | "y";
        };
        const measure = (m: { value: number; dimension: 1 | 2 | 3 } | null) =>
          m ? { value: m.value, dimension: m.dimension } : null;
        const total = measure(raw.total);
        const boundary = measure(raw.boundary);
        const parts: Record<string, { value: number; dimension: 1 | 2 | 3 } | null> = {};
        for (const p of raw.parts) parts[p.path] = measure(p.measure);
        const out: PartMeasures = boundary
          ? { total, boundary, parts }
          : { total, parts };
        if (raw.revolvedAbout) out.revolvedAbout = raw.revolvedAbout;
        return out;
      } finally {
        try {
          handle.free();
        } catch {
          /* a trapped handle stays borrowed */
        }
      }
    },
  };
}

/** The union-find component pass on a `WasmConnectedComponents` handle (roadmap item 87 follow-up). */
export function connectedComponentsKernel(Ctor: ConnectedComponentsCtor): ConnectedComponentsKernel {
  return {
    compute(model, fragmentFraction) {
      const handle = new Ctor(model.nodeIds.subarray(0, model.nodeCount));
      try {
        for (const b of model.blocks) {
          if (b.kind !== "Elements") continue;
          handle.addBlock(
            b.count,
            b.stride,
            b.entityIds.subarray(0, b.count),
            b.connectivity
          );
        }
        handle.finish(fragmentFraction);
        const metas = JSON.parse(handle.componentsJson()) as {
          elements: number;
          nodes: number;
          firstNodeId: number;
          isolated: boolean;
          offset: number;
        }[];
        const flat = handle.elementIds();
        const components: ComponentInfo[] = metas.map((m, index) => ({
          index,
          elements: m.elements,
          nodes: m.nodes,
          elementIds: Array.from(flat.subarray(m.offset, m.offset + m.elements)),
          isolated: m.isolated,
        }));
        return { components, looseNodes: handle.looseNodes() };
      } finally {
        try {
          handle.free();
        } catch {
          /* a trapped handle stays borrowed */
        }
      }
    },
  };
}

const TENSOR_INVARIANT_CODE: Record<TensorInvariant, number> = {
  trace: 0,
  hydrostatic: 1,
  vonMises: 2,
  signedVonMises: 3,
  tresca: 4,
  j2: 5,
  deviatoricNorm: 6,
  principalMax: 7,
  principalMid: 8,
  principalMin: 9,
  maxShear: 10,
  triaxiality: 11, // never sent: derived from hydrostatic and vonMises
};

/** The invariant/cylindrical/glyph pass on a `WasmTensorInvariants` handle (roadmap item 87 follow-up). */
export function tensorInvariantsKernel(Ctor: TensorInvariantsCtor): TensorInvariantsKernel {
  return {
    compute(model, params: TensorInvariantsParams): TensorInvariantsKernelOutput {
      const resolved = resolveTensorInvariantsParams(model, params);
      const idx = layoutIndices(resolved.layout);
      const needPositions = Boolean(params.cylindrical || params.includePrincipalGlyphs);
      const meta = {
        components: resolved.src.components,
        indices: [idx.xx ?? -1, idx.yy ?? -1, idx.zz ?? -1, idx.xy ?? -1, idx.yz ?? -1, idx.xz ?? -1],
        shear: resolved.shear === "engineering" ? 0.5 : 1.0,
        invariants: resolved.invariants.map((inv) => TENSOR_INVARIANT_CODE[inv]),
        cylindrical: params.cylindrical
          ? {
              axis: params.cylindrical.axis ?? [0, 0, 1],
              origin: params.cylindrical.origin ?? [0, 0, 0],
              reference: params.cylindrical.reference ?? null,
            }
          : null,
        includePrincipalGlyphs: Boolean(params.includePrincipalGlyphs),
        kind: resolved.kind === "Nodal" ? 0 : resolved.kind === "Elemental" ? 1 : 2,
      };
      const handle = new Ctor(
        JSON.stringify(meta),
        model.nodeIds.subarray(0, model.nodeCount),
        model.coords.subarray(0, model.nodeCount * 3)
      );
      try {
        handle.setField(resolved.src.ids, resolved.src.values);
        if (resolved.kind !== "Nodal" && needPositions) {
          for (const b of model.blocks) {
            const blockKind = b.kind === "Elements" ? 0 : b.kind === "Conditions" ? 1 : 2;
            handle.addBlock(
              blockKind,
              b.count,
              b.stride,
              b.entityIds.subarray(0, b.count),
              b.connectivity
            );
          }
        }
        handle.finish();
        const invariantValues = resolved.invariants.map((_, i) => handle.invariantBuffer(i));
        const out: TensorInvariantsKernelOutput = { invariantValues };
        if (params.cylindrical) out.cylindricalValues = handle.cylindricalBuffer();
        if (params.includePrincipalGlyphs) {
          out.principalGlyphs = {
            points: handle.glyphPoints(),
            axes: handle.glyphAxes(),
            values: handle.glyphValues(),
            count: handle.glyphCount(),
          };
        }
        return out;
      } finally {
        try {
          handle.free();
        } catch {
          /* a trapped handle stays borrowed */
        }
      }
    },
  };
}

/** The cell-splitting and id/field/part replication pass on a `WasmSimplexify` handle (roadmap item 87 follow-up). */
export function simplexifyKernel(Ctor: SimplexifyCtor): SimplexifyKernel {
  return {
    simplexify(model: MdpaModel): SimplexifyResult {
      let maxId = 0;
      for (const b of model.blocks) for (const id of b.entityIds) if (id > maxId) maxId = id;
      const kindCode = (kind: string): number => (kind === "Elements" ? 0 : kind === "Conditions" ? 1 : 2);
      const meta = {
        nextIdStart: maxId + 1,
        blocks: model.blocks.map((b) => ({
          kind: kindCode(b.kind),
          name: b.name,
          vtkCellType: b.vtkCellType === undefined ? null : b.vtkCellType,
          count: b.count,
          stride: b.stride,
          hasProperties: Boolean(b.propertyIds),
        })),
      };
      const handle = new Ctor(JSON.stringify(meta));
      try {
        model.blocks.forEach((b, i) => {
          handle.addBlock(
            i,
            b.entityIds.subarray(0, b.count),
            b.propertyIds ? b.propertyIds.subarray(0, b.count) : new Int32Array(0),
            b.connectivity
          );
        });
        const splitCells = handle.splitCells();
        const producedSimplices = handle.producedSimplices();
        const skippedBlocks = JSON.parse(handle.skippedJson()) as string[];
        if (splitCells === 0) return { model, splitCells: 0, producedSimplices, skippedBlocks };
        const metas = JSON.parse(handle.blockMetaJson()) as {
          skipped: boolean;
          kind: number;
          name: string;
          vtkCellType: number | null;
          count: number;
          stride: number;
          hasProperties: boolean;
        }[];
        const blocks: EntityBlock[] = model.blocks.map((b, i) => {
          const m = metas[i];
          if (m.skipped) return b;
          return {
            kind: b.kind,
            name: m.name,
            vtkCellType: m.vtkCellType === null ? undefined : m.vtkCellType,
            count: m.count,
            stride: m.stride,
            entityIds: handle.blockEntityIds(i),
            propertyIds: m.hasProperties ? handle.blockPropertyIds(i) : undefined,
            connectivity: handle.blockConnectivity(i),
          };
        });
        const fields = model.fields.map((f): FieldData => {
          if (f.kind === "Nodal") return f;
          const kind = f.kind === "Elemental" ? 0 : 1;
          const index = handle.replicateField(kind, f.components, f.ids, f.values);
          const out: FieldData = {
            kind: f.kind,
            variable: f.variable,
            components: f.components,
            ids: handle.fieldIds(index),
            values: handle.fieldValues(index),
          };
          if (f.dimensions) out.dimensions = f.dimensions;
          return out;
        });
        const replicatePart = (part: SubModelPart): SubModelPart => ({
          ...part,
          elementIds: handle.replicateIds(0, part.elementIds),
          conditionIds: handle.replicateIds(1, part.conditionIds),
          geometryIds: handle.replicateIds(2, part.geometryIds),
          children: part.children.map(replicatePart),
        });
        const subModelParts = model.subModelParts.map(replicatePart);
        return {
          model: { ...model, blocks, fields, subModelParts },
          splitCells,
          producedSimplices,
          skippedBlocks,
        };
      } finally {
        try {
          handle.free();
        } catch {
          /* a trapped handle stays borrowed */
        }
      }
    },
  };
}

/** The tetrahedral fan decomposition on a `WasmPolyhedronDecompose` handle (roadmap item 87 follow-up). */
export function polyhedronDecomposeKernel(Ctor: PolyhedronDecomposeCtor): PolyhedronDecomposeKernel {
  return {
    decompose(
      block: RaggedPolyhedronBlock,
      points: Float64Array,
      dim: number,
      firstNewIndex: number
    ): PolyhedronDecomposition {
      const handle = new Ctor(
        block.data,
        block.faceOffsets,
        block.cellOffsets,
        points,
        dim,
        firstNewIndex
      );
      try {
        const parentOffsets = handle.addedParentOffsets();
        const parentFlat = handle.addedParentsFlat();
        const apexCount = Math.max(0, parentOffsets.length - 1);
        const addedParents: number[][] = new Array(apexCount);
        for (let i = 0; i < apexCount; i++) {
          const start = parentOffsets[i];
          const end = parentOffsets[i + 1];
          const row = new Array<number>(Math.max(0, end - start));
          for (let k = 0; k < row.length; k++) row[k] = parentFlat[start + k];
          addedParents[i] = row;
        }
        const rawPoints = handle.addedPoints();
        const addedPoints = new Array<number>(rawPoints.length);
        for (let i = 0; i < rawPoints.length; i++) addedPoints[i] = rawPoints[i];
        return {
          tets: handle.tets(),
          tetRow: handle.tetRow(),
          addedPoints,
          addedParents,
          skippedRows: handle.skippedRows(),
        };
      } finally {
        try {
          handle.free();
        } catch {
          /* a trapped handle stays borrowed */
        }
      }
    },
  };
}

/** The stress-recovery/energy-norm pass on a `WasmStressError` handle (roadmap item 87 follow-up). */
export function stressErrorKernel(Ctor: StressErrorCtor): StressErrorKernel {
  return {
    compute(model, resolved: ResolvedStressErrorParams): StressErrorKernelOutput {
      const meta = {
        planeStrain: resolved.planeStrain,
        cornerShareThreshold: resolved.cornerShareThreshold,
        materials: [...resolved.materials.entries()].map(([id, m]) => ({
          id,
          E: m.youngModulus,
          nu: m.poissonRatio,
        })),
      };
      const handle = new Ctor(
        JSON.stringify(meta),
        model.nodeIds.subarray(0, model.nodeCount),
        model.coords.subarray(0, model.nodeCount * 3),
        resolved.disp.ids,
        resolved.disp.values,
        resolved.disp.components
      );
      try {
        const groupIds = new Map<string, number>();
        const addPart = (part: SubModelPart): void => {
          for (const child of part.children) addPart(child);
          let gid = groupIds.get(part.path);
          if (gid === undefined) {
            gid = groupIds.size;
            groupIds.set(part.path, gid);
          }
          handle.addPart(gid, part.elementIds);
        };
        for (const part of model.subModelParts) addPart(part);
        for (const b of model.blocks) {
          if (b.kind !== "Elements") continue;
          handle.addBlock(
            b.name,
            b.stride,
            b.count,
            b.entityIds.subarray(0, b.count),
            b.propertyIds ? b.propertyIds.subarray(0, b.count) : new Int32Array(0),
            b.connectivity
          );
        }
        handle.finish();
        const flaggedRaw = handle.flaggedIds();
        const flaggedCornerCells = new Array<number>(flaggedRaw.length);
        for (let i = 0; i < flaggedRaw.length; i++) flaggedCornerCells[i] = flaggedRaw[i];
        return {
          ids: handle.elementIds(),
          values: handle.values(),
          relativeErrorPercent: handle.relativeErrorPercent(),
          energyError: handle.energyError(),
          strainEnergyNorm: handle.strainEnergyNorm(),
          numEvaluated: handle.numEvaluated(),
          numSkipped: handle.numSkipped(),
          flaggedCornerCells,
        };
      } finally {
        try {
          handle.free();
        } catch {
          /* a trapped handle stays borrowed */
        }
      }
    },
  };
}

/** The structural mesh comparison on a `WasmMeshCompare` handle (roadmap item 87 follow-up). */
export function meshCompareKernel(Ctor: MeshCompareCtor, FieldCtor: FieldCompareCtor): MeshCompareKernel {
  const fieldKernel = fieldCompareKernel(FieldCtor);
  return {
    compareFields: fieldKernel.compareFields,
    compareMesh(a: MdpaModel, b: MdpaModel, atol: number, rtol: number): MeshStructuralResult {
      const kindCode = (kind: string): number => (kind === "Elements" ? 0 : kind === "Conditions" ? 1 : 2);
      const blocksMeta = (m: MdpaModel) => m.blocks.map((bl) => ({
        kind: kindCode(bl.kind),
        name: bl.name,
        vtkCellType: bl.vtkCellType === undefined ? null : bl.vtkCellType,
        count: bl.count,
        stride: bl.stride,
      }));
      const uniqueParts = (m: MdpaModel): { path: string; part: SubModelPart }[] => {
        const map = new Map<string, SubModelPart>();
        const walk = (parts: SubModelPart[]): void => {
          for (const p of parts) {
            map.set(p.path, p);
            walk(p.children);
          }
        };
        walk(m.subModelParts);
        return [...map.entries()].map(([path, part]) => ({ path, part }));
      };
      const partsA = uniqueParts(a);
      const partsB = uniqueParts(b);
      const meta = {
        blocksA: blocksMeta(a),
        blocksB: blocksMeta(b),
        partsA: partsA.map((p) => p.path),
        partsB: partsB.map((p) => p.path),
      };
      const handle = new Ctor(
        JSON.stringify(meta),
        a.nodeIds.subarray(0, a.nodeCount),
        a.coords.subarray(0, a.nodeCount * 3),
        b.nodeIds.subarray(0, b.nodeCount),
        b.coords.subarray(0, b.nodeCount * 3),
        atol,
        rtol
      );
      try {
        const addBlocks = (side: number, m: MdpaModel): void => {
          m.blocks.forEach((bl, i) => {
            handle.addBlock(side, i, bl.entityIds.subarray(0, bl.count), bl.connectivity);
          });
        };
        addBlocks(0, a);
        addBlocks(1, b);
        const addParts = (side: number, parts: { path: string; part: SubModelPart }[]): void => {
          parts.forEach(({ part }, i) => {
            handle.addPart(
              side,
              i,
              part.nodeIds,
              part.elementIds,
              part.conditionIds,
              part.geometryIds,
              part.constraintIds
            );
          });
        };
        addParts(0, partsA);
        addParts(1, partsB);
        handle.finish();
        const raw = JSON.parse(handle.resultJson()) as {
          nodes: {
            countA: number;
            countB: number;
            common: number;
            onlyInA: number;
            onlyInB: number;
            moved: number;
            maxCoordDiff: number;
            worstId: number | null;
          };
          entities: MeshStructuralResult["entities"];
          blocks: MeshStructuralResult["blocks"];
          subModelParts: MeshStructuralResult["subModelParts"];
          structureExact: boolean;
          structureWithin: boolean;
        };
        const nodes: MeshStructuralResult["nodes"] = {
          countA: raw.nodes.countA,
          countB: raw.nodes.countB,
          common: raw.nodes.common,
          onlyInA: raw.nodes.onlyInA,
          onlyInB: raw.nodes.onlyInB,
          moved: raw.nodes.moved,
          maxCoordDiff: raw.nodes.maxCoordDiff,
          worstId: raw.nodes.worstId ?? undefined,
        };
        return {
          nodes,
          entities: raw.entities,
          blocks: raw.blocks,
          subModelParts: raw.subModelParts,
          structureExact: raw.structureExact,
          structureWithin: raw.structureWithin,
        };
      } finally {
        try {
          handle.free();
        } catch {
          /* a trapped handle stays borrowed */
        }
      }
    },
  };
}

/** The shared-id field comparison on a `WasmCompareField` handle (roadmap item 87 follow-up). */
export function fieldCompareKernel(Ctor: FieldCompareCtor): FieldCompareKernel {
  return {
    compareFields(a: FieldData, b: FieldData, atol: number, rtol: number): FieldCompareStats {
      const handle = new Ctor(
        Math.max(1, a.components),
        atol,
        rtol,
        a.ids,
        a.values,
        b.ids,
        b.values
      );
      try {
        const raw = JSON.parse(handle.resultJson()) as {
          compared: number;
          onlyInAIds: number;
          onlyInBIds: number;
          maxAbs: number;
          worstId: number | null;
          meanAbs: number;
          rms: number;
          maxRel: number;
          exceeding: number;
          exact: boolean;
        };
        const stats: FieldCompareStats = {
          compared: raw.compared,
          onlyInAIds: raw.onlyInAIds,
          onlyInBIds: raw.onlyInBIds,
          maxAbs: raw.maxAbs,
          meanAbs: raw.meanAbs,
          rms: raw.rms,
          maxRel: raw.maxRel,
          exceeding: raw.exceeding,
          exact: raw.exact,
        };
        if (raw.worstId !== null && raw.worstId !== undefined) stats.worstId = raw.worstId;
        return stats;
      } finally {
        try {
          handle.free();
        } catch {
          /* a trapped handle stays borrowed */
        }
      }
    },
  };
}

/** The axisymmetric field integration on a `WasmRevolvedIntegrate` handle (roadmap item 87 follow-up). */
export function revolvedIntegrateKernel(Ctor: RevolvedIntegrateCtor): RevolvedIntegrateKernel {
  return {
    integrate(model: MdpaModel, variables: string[], axis: RevolveAxis): FieldIntegral[] {
      const wanted = variables.map((v) => v.trim()).filter((v) => v.length > 0);
      const flatParts: { path: string; parent: number; part: SubModelPart }[] = [];
      const walkParts = (ps: SubModelPart[], parent: number): void => {
        for (const p of ps) {
          const idx = flatParts.length;
          flatParts.push({ path: p.path, parent, part: p });
          walkParts(p.children, idx);
        }
      };
      walkParts(model.subModelParts, -1);
      const meta = {
        axis,
        blocks: model.blocks.map((b) => ({
          kind: b.kind === "Elements" ? 0 : b.kind === "Conditions" ? 1 : 2,
          name: b.name,
          vtkCellType: b.vtkCellType === undefined ? null : b.vtkCellType,
          count: b.count,
          stride: b.stride,
        })),
        parts: flatParts.map((p) => ({ path: p.path, parent: p.parent })),
      };
      const handle = new Ctor(
        JSON.stringify(meta),
        model.nodeIds.subarray(0, model.nodeCount),
        model.coords.subarray(0, model.nodeCount * 3)
      );
      try {
        model.blocks.forEach((b, i) => handle.addBlock(i, b.entityIds, b.connectivity));
        flatParts.forEach((p, i) => handle.addPart(i, p.part.elementIds, p.part.conditionIds));
        for (const f of model.fields) {
          if (f.kind !== "Nodal" && f.kind !== "Elemental" && f.kind !== "Conditional") continue;
          if (wanted.length > 0 && !wanted.includes(f.variable)) continue;
          handle.addField(
            f.kind === "Nodal" ? 0 : f.kind === "Elemental" ? 1 : 2,
            f.variable,
            f.components,
            f.ids,
            f.values
          );
        }
        handle.finish();
        type RawTotals = {
          numCells: number;
          numSkipped: number;
          total: (number | null)[];
          mean: (number | null)[];
          measure: (number | null)[];
        };
        const raw = JSON.parse(handle.resultJson()) as {
          variable: string;
          components: number;
          domain: RawTotals;
          regions: (RawTotals & { name: string })[];
          revolvedAbout?: "x" | "y";
        }[];
        const restore = (arr: (number | null)[]): number[] => {
          const out = new Array<number>(arr.length);
          for (let i = 0; i < arr.length; i++) out[i] = arr[i] === null ? NaN : arr[i]!;
          return out;
        };
        const fixTotals = (t: RawTotals): IntegralTotals => ({
          numCells: t.numCells,
          numSkipped: t.numSkipped,
          total: restore(t.total),
          mean: restore(t.mean),
          measure: restore(t.measure),
        });
        return raw.map((fi): FieldIntegral => ({
          variable: fi.variable,
          components: fi.components,
          domain: fixTotals(fi.domain),
          regions: fi.regions.map((r) => ({ ...fixTotals(r), name: r.name })),
          ...(fi.revolvedAbout ? { revolvedAbout: fi.revolvedAbout } : {}),
        }));
      } finally {
        try {
          handle.free();
        } catch {
          /* a trapped handle stays borrowed */
        }
      }
    },
  };
}

/** The section-force/moment branch on a `WasmSectionResultant` handle (roadmap item 87 follow-up). */
export function sectionResultantKernel(
  Ctor?: SectionResultantCtor,
  PlaneCtor?: PlaneCutCtor,
  SolidCtor?: SolidSectionResultantCtor
): SectionResultantKernel {
  const result: SectionResultantKernel = {};
  if (PlaneCtor) {
    result.computePlaneCut = planeCutKernel(PlaneCtor).computePlaneCut;
  }
  if (SolidCtor) {
    result.computeSolidStress = (model: MdpaModel, resolved: ResolvedSolidStress): SectionResultantReport => {
      const pathIds = new Map<string, number>();
      const paths: string[] = [];
      const partEntries: { id: number; elements: Int32Array }[] = [];
      const walk = (parts: SubModelPart[]): void => {
        for (const p of parts) {
          let id = pathIds.get(p.path);
          if (id === undefined) {
            id = paths.length;
            pathIds.set(p.path, id);
            paths.push(p.path);
          }
          partEntries.push({ id, elements: p.elementIds });
          walk(p.children);
        }
      };
      walk(model.subModelParts);
      const ix = layoutIndices(resolved.layout);
      const meta = {
        variable: resolved.stressField.variable,
        origin: resolved.origin,
        normal: resolved.nrm,
        referencePoint: resolved.referencePoint ?? null,
        boundsMin: model.bounds.min,
        boundsMax: model.bounds.max,
        components: resolved.stressField.components,
        indices: [ix.xx ?? -1, ix.yy ?? -1, ix.zz ?? -1, ix.xy ?? -1, ix.yz ?? -1, ix.xz ?? -1],
        shear: resolved.shear === "engineering" ? 0.5 : 1.0,
        isNodal: resolved.stressField.kind === "Nodal",
        parts: paths,
        wanted: resolved.wantedParts ?? null,
      };
      const sf = resolved.stressField;
      const handle = new SolidCtor(
        JSON.stringify(meta),
        model.nodeIds.subarray(0, model.nodeCount),
        model.coords.subarray(0, model.nodeCount * 3),
        sf.ids,
        sf.values
      );
      try {
        for (const pe of partEntries) handle.addPart(pe.id, pe.elements);
        for (const b of model.blocks) {
          handle.addBlock(
            b.vtkCellType === undefined ? -1 : b.vtkCellType,
            b.count,
            b.stride,
            b.entityIds.subarray(0, b.count),
            b.connectivity
          );
        }
        handle.finish();
        const err = handle.errorMessage();
        if (err) throw new Error(err);
        return JSON.parse(handle.resultJson()) as SectionResultantReport;
      } finally {
        try {
          handle.free();
        } catch {
          /* a trapped handle stays borrowed */
        }
      }
    };
  }
  if (!Ctor) return result;
  result.computeSectionForces = (
    model: MdpaModel,
    resolved: ResolvedSectionForces
  ): SectionResultantReport | undefined => {
    const pathIds = new Map<string, number>();
    const paths: string[] = [];
    const partEntries: { id: number; elements: Int32Array }[] = [];
    const walk = (parts: SubModelPart[]): void => {
      for (const p of parts) {
        let id = pathIds.get(p.path);
        if (id === undefined) {
          id = paths.length;
          pathIds.set(p.path, id);
          paths.push(p.path);
        }
        partEntries.push({ id, elements: p.elementIds });
        walk(p.children);
      }
    };
    walk(model.subModelParts);
    const meta = {
      variable: resolved.fField.variable,
      origin: resolved.origin,
      normal: resolved.nrm,
      referencePoint: resolved.referencePoint ?? null,
      fComponents: resolved.fField.components,
      hasMoment: Boolean(resolved.mField),
      mComponents: resolved.mField?.components ?? 1,
      parts: paths,
      wanted: resolved.wantedParts ?? null,
    };
    const f = resolved.fField;
    const m = resolved.mField;
    const handle = new Ctor(
      JSON.stringify(meta),
      model.nodeIds.subarray(0, model.nodeCount),
      model.coords.subarray(0, model.nodeCount * 3),
      f.ids,
      f.values,
      m ? m.ids : new Int32Array(0),
      m ? m.values : new Float64Array(0)
    );
    try {
      for (const pe of partEntries) handle.addPart(pe.id, pe.elements);
      for (const b of model.blocks) {
        if (b.kind !== "Elements") continue;
        handle.addBlock(
          b.count,
          b.stride,
          b.entityIds.subarray(0, b.count),
          b.connectivity
        );
      }
      handle.finish();
      const raw = JSON.parse(handle.resultJson()) as SectionResultantReport | null;
      if (!raw) return undefined;
      return raw;
    } finally {
      try {
        handle.free();
      } catch {
        /* a trapped handle stays borrowed */
      }
    }
  };
  return result;
}

/** The welded plane-cut extraction on a `WasmPlaneCut` handle (roadmap item 87 follow-up). */
export function planeCutKernel(Ctor: PlaneCutCtor): PlaneCutKernel {
  return {
    computePlaneCut(model: MdpaModel, origin: [number, number, number], normal: [number, number, number]): PlaneCutResult {
      const meta = {
        origin,
        normal,
        boundsMin: model.bounds.min,
        boundsMax: model.bounds.max,
      };
      const handle = new Ctor(
        JSON.stringify(meta),
        model.nodeIds.subarray(0, model.nodeCount),
        model.coords.subarray(0, model.nodeCount * 3)
      );
      try {
        for (const b of model.blocks) {
          handle.addBlock(
            b.vtkCellType === undefined ? -1 : b.vtkCellType,
            b.count,
            b.stride,
            b.entityIds.subarray(0, b.count),
            b.connectivity
          );
        }
        handle.finish();
        return {
          points: handle.points(),
          polys: handle.polys(),
          polyCount: handle.polyCount(),
          cellIds: handle.cellIds(),
          edgeNodeA: handle.edgeNodeA(),
          edgeNodeB: handle.edgeNodeB(),
          edgeT: handle.edgeT(),
        };
      } finally {
        try {
          handle.free();
        } catch {
          /* a trapped handle stays borrowed */
        }
      }
    },
  };
}

function flattenFlowParts(model: MdpaModel): { path: string; parent: number; part: SubModelPart }[] {
  const out: { path: string; parent: number; part: SubModelPart }[] = [];
  const walk = (parts: SubModelPart[], parent: number): void => {
    for (const p of parts) {
      const idx = out.length;
      out.push({ path: p.path, parent, part: p });
      walk(p.children, idx);
    }
  };
  walk(model.subModelParts, -1);
  return out;
}

function buildFlowHandle(
  Ctor: FlowBalanceCtor,
  model: MdpaModel,
  extraMeta: Record<string, unknown>,
  includePolyhedra: boolean
): InstanceType<FlowBalanceCtor> {
  const flatParts = flattenFlowParts(model);
  const meta = {
    ...extraMeta,
    blocks: model.blocks.map((b) => ({
      kind: b.kind === "Elements" ? 0 : b.kind === "Conditions" ? 1 : 2,
      name: b.name,
      vtkCellType: b.vtkCellType === undefined ? null : b.vtkCellType,
      count: b.count,
      stride: b.stride,
    })),
    parts: flatParts.map((p) => ({ path: p.path, parent: p.parent })),
  };
  const handle = new Ctor(
    JSON.stringify(meta),
    model.nodeIds.subarray(0, model.nodeCount),
    model.coords.subarray(0, model.nodeCount * 3)
  );
  flatParts.forEach((p, i) => handle.addPart(i, p.part.elementIds, p.part.conditionIds));
  model.blocks.forEach((b, i) => {
    handle.addBlock(i, b.entityIds.subarray(0, b.count), b.connectivity);
  });
  if (includePolyhedra && model.polyhedra && model.polyhedra.count > 0) {
    const p = model.polyhedra;
    handle.setPolyhedra(p.count, p.nodes, p.faceOffsets, p.cellOffsets, p.childOffsets, p.childIds);
  }
  return handle;
}

function readFlowQuadrature(handle: InstanceType<FlowBalanceCtor>): BoundaryQuadrature {
  handle.finish();
  const err = handle.errorMessage();
  if (err) throw new Error(err);
  const dimension = handle.dimension() as 2 | 3;
  const count = handle.sampleCount();
  const conditionIds = handle.sampleConditionIds();
  const nodes = handle.sampleNodes();
  const shape = handle.sampleShape();
  const positions = handle.samplePositions();
  const normals = handle.sampleNormals();
  const weights = handle.sampleWeights();
  const samples: QuadratureSample[] = new Array(count);
  for (let i = 0; i < count; i++) {
    const nodeIds = new Array<number>(dimension);
    const shp = new Array<number>(dimension);
    for (let k = 0; k < dimension; k++) {
      nodeIds[k] = nodes[i * dimension + k];
      shp[k] = shape[i * dimension + k];
    }
    samples[i] = {
      conditionId: conditionIds[i],
      nodeIds,
      shape: shp,
      position: [positions[i * 3], positions[i * 3 + 1], positions[i * 3 + 2]],
      normal: [normals[i * 3], normals[i * 3 + 1], normals[i * 3 + 2]],
      weight: weights[i],
    };
  }
  return {
    dimension,
    measure: handle.measure(),
    excludedMeasure: handle.excludedMeasure(),
    warnings: JSON.parse(handle.warningsJson()) as string[],
    incomplete: handle.incomplete(),
    samples,
  };
}

/** The boundary/exterior quadrature kernels on a `WasmFlowBalance` handle (roadmap item 87 follow-up). */
export function flowQuadratureKernel(Ctor: FlowBalanceCtor): FlowQuadratureKernel {
  return {
    boundaryQuadrature(model, partPath, orientation, revolveAbout) {
      const handle = buildFlowHandle(
        Ctor,
        model,
        {
          mode: "boundary",
          partPath,
          orientation: orientation ?? null,
          revolveAbout: revolveAbout ?? null,
        },
        false
      );
      try {
        return readFlowQuadrature(handle);
      } finally {
        try {
          handle.free();
        } catch {
          /* a trapped handle stays borrowed */
        }
      }
    },
    exteriorQuadrature(model, partPath, opts) {
      const handle = buildFlowHandle(
        Ctor,
        model,
        {
          mode: "exterior",
          partPath: partPath ?? null,
          includeInterface: opts.interface === "region",
        },
        true
      );
      try {
        return readFlowQuadrature(handle);
      } finally {
        try {
          handle.free();
        } catch {
          /* a trapped handle stays borrowed */
        }
      }
    },
  };
}

/** The flow-balance numeric section kernel on a `WasmFlowBalance` handle (roadmap item 87 follow-up). */
export function flowBalanceKernel(Ctor: FlowBalanceCtor): FlowBalanceKernel {
  return {
    computeFlowBalance(model, resolved: ResolvedFlowBalanceInputs): FlowBalanceCore {
      const handle = buildFlowHandle(
        Ctor,
        model,
        {
          mode: "flowBalance",
          orientation: resolved.orientation,
          revolveAbout: resolved.revolveAbout ?? null,
          sections: resolved.sections.map((s) => ({ partPath: s.partPath, name: s.name })),
        },
        false
      );
      try {
        if (resolved.velocity) {
          handle.addField(0, resolved.velocity.components, resolved.velocity.ids, resolved.velocity.values);
        }
        if (resolved.pressure) {
          handle.addField(1, resolved.pressure.components, resolved.pressure.ids, resolved.pressure.values);
        }
        handle.finish();
        const err = handle.errorMessage();
        if (err) throw new Error(err);
        return JSON.parse(handle.reportJson()) as FlowBalanceCore;
      } finally {
        try {
          handle.free();
        } catch {
          /* a trapped handle stays borrowed */
        }
      }
    },
  };
}

/** The predicted-vs-reference field comparison on a `WasmPredictionCompare` handle (roadmap item 87 follow-up). */
export function predictionCompareKernel(Ctor: PredictionCompareCtor): PredictionCompareKernel {
  return {
    comparePredictionData(
      referenceField: FieldData,
      predictedField: FieldData,
      components: number,
      limit: number
    ): PredictionCompareKernelOutput {
      const handle = new Ctor(
        components,
        limit,
        referenceField.ids,
        referenceField.values,
        predictedField.ids,
        predictedField.values
      );
      try {
        return JSON.parse(handle.resultJson()) as PredictionCompareKernelOutput;
      } finally {
        try {
          handle.free();
        } catch {
          /* a trapped handle stays borrowed */
        }
      }
    },
  };
}

/** The boundary-mass flux recovery on a `WasmBoundaryFlux` handle (roadmap item 87 follow-up). */
export function boundaryFluxKernel(Ctor: BoundaryFluxCtor): RecoverBoundaryFluxKernel {
  return {
    recoverBoundaryFlux(model: MdpaModel, input: RecoverFluxKernelInput): RecoverFluxKernelOutput {
      const meta = { partPath: input.partPath, components: input.load.components };
      const handle = new Ctor(
        JSON.stringify(meta),
        model.nodeIds.subarray(0, model.nodeCount),
        model.coords.subarray(0, model.nodeCount * 3),
        input.conditionIds,
        input.load.ids,
        input.load.values
      );
      try {
        for (const b of model.blocks) {
          if (b.kind !== "Conditions") continue;
          handle.addBlock(
            b.vtkCellType === undefined ? -1 : b.vtkCellType,
            b.name,
            b.count,
            b.stride,
            b.entityIds.subarray(0, b.count),
            b.connectivity
          );
        }
        handle.finish();
        const err = handle.errorMessage();
        if (err) throw new Error(err);
        const raw = JSON.parse(handle.resultJson()) as Omit<RecoverFluxKernelOutput, "fieldIds" | "fieldValues">;
        return { fieldIds: handle.fieldIds(), fieldValues: handle.fieldValues(), ...raw };
      } finally {
        try {
          handle.free();
        } catch {
          /* a trapped handle stays borrowed */
        }
      }
    },
  };
}

/** The streamline cell locator + RK4 arc-length tracer on a `WasmStreamlineTracer` handle (roadmap item 87 follow-up). */
export function streamlineKernel(Ctor: StreamlineTracerCtor): StreamlineKernel {
  return {
    createTracer(model: MdpaModel, input: StreamlineKernelInput): StreamlineTracer {
      const meta = {
        fieldComponents: input.field.components,
        maxSteps: input.maxSteps,
        maxLength: input.maxLength,
        stepFraction: input.stepFraction,
        speedTolerance: input.speedTolerance,
        blocks: model.blocks.map((b) => ({
          vtkCellType: b.vtkCellType === undefined ? null : b.vtkCellType,
          count: b.count,
          stride: b.stride,
        })),
      };
      const handle = new Ctor(
        JSON.stringify(meta),
        model.nodeIds.subarray(0, model.nodeCount),
        model.coords.subarray(0, model.nodeCount * 3),
        input.field.ids,
        input.field.values
      );
      try {
        model.blocks.forEach((b, i) => {
          handle.addBlock(i, b.connectivity);
        });
        handle.finish();
        const err = handle.errorMessage();
        if (err) throw new Error(err);
        return {
          traceSeed(sign, seed) {
            const isLine = handle.traceSeed(sign, seed[0], seed[1], seed[2]);
            const termination = handle.lastTermination() as StreamTermination;
            if (isLine) {
              return {
                line: {
                  points: handle.linePoints(),
                  speed: handle.lineSpeed(),
                  velocity: handle.lineVelocity(),
                  arclength: handle.lineArclength(),
                },
                termination,
              };
            }
            return { line: null, termination };
          },
          free() {
            try {
              handle.free();
            } catch {
              /* a trapped handle stays borrowed */
            }
          },
        };
      } catch (err) {
        try {
          handle.free();
        } catch {
          /* a trapped handle stays borrowed */
        }
        throw err;
      }
    },
  };
}

/** The transient particle tracer (pathlines/streaklines) on a `WasmParticleTracer` handle (roadmap item 87 follow-up). */
export function particleTraceKernel(Ctor: ParticleTracerCtor): ParticleTraceKernel {
  const packSeeds = (seeds: Vec3[]): Float64Array => {
    const out = new Float64Array(seeds.length * 3);
    for (let i = 0; i < seeds.length; i++) {
      out[i * 3] = seeds[i][0];
      out[i * 3 + 1] = seeds[i][1];
      out[i * 3 + 2] = seeds[i][2];
    }
    return out;
  };
  return {
    createSession(): ParticleTraceSession {
      const handle = new Ctor();
      let freed = false;
      const readLines = (): ParticleTraceLine[] => {
        const count = handle.lineCount();
        const lines: ParticleTraceLine[] = [];
        for (let i = 0; i < count; i++) {
          lines.push({
            seedIndex: handle.lineSeedIndex(i),
            termination: handle.lineTermination(i) as ParticleTraceLine["termination"],
            points: handle.linePoints(i),
            releaseTime: handle.lineReleaseTime(i),
            age: handle.lineAge(i),
            speed: handle.lineSpeed(i),
            velocity: handle.lineVelocity(i),
          });
        }
        return lines;
      };
      return {
        setFrame(slot, model, field, time) {
          const blocksJson = JSON.stringify(model.blocks.map((b) => ({
            vtkCellType: b.vtkCellType === undefined ? null : b.vtkCellType,
            count: b.count,
            stride: b.stride,
          })));
          handle.beginFrame(
            slot,
            time,
            model.nodeIds.subarray(0, model.nodeCount),
            model.coords.subarray(0, model.nodeCount * 3),
            field.components,
            field.ids,
            field.values,
            blocksJson
          );
          model.blocks.forEach((b, i) => {
            handle.addBlock(slot, i, b.connectivity);
          });
          const err = handle.finishFrame(slot);
          if (err) throw new Error(err);
        },
        advanceFrame() {
          handle.advanceFrame();
        },
        initPathline(seeds, t0) {
          handle.initPathline(packSeeds(seeds), t0);
        },
        stepPathline(tCur, tNext, dt) {
          handle.stepPathline(tCur, tNext, dt);
        },
        collectPathline() {
          handle.collectPathline();
          return readLines();
        },
        initStreakline(seeds, tStart, tEnd, releaseCount) {
          handle.initStreakline(packSeeds(seeds), tStart, tEnd, releaseCount);
        },
        stepStreakline(tCur, tNext, dt) {
          handle.stepStreakline(tCur, tNext, dt);
        },
        collectStreakline(lastT) {
          handle.collectStreakline(lastT);
          return readLines();
        },
        free() {
          if (freed) return;
          freed = true;
          try {
            handle.free();
          } catch {
            /* a trapped handle stays borrowed */
          }
        },
      };
    },
  };
}

/** ASME stress linearisation along a two-point path on a `WasmStressLinearization` handle (roadmap item 87 follow-up). */
export function stressLinearizationKernel(Ctor: StressLinearizationCtor): StressLinearizationKernel {
  return {
    linearizeStress(model: MdpaModel, resolved: ResolvedStressLinearization): StressLinearizationReport {
      const idx = layoutIndices(resolved.layout);
      const width = layoutWidth(resolved.layout);
      const meta = {
        components: resolved.field.components,
        layout: [
          idx.xx ?? null,
          idx.yy ?? null,
          idx.zz ?? null,
          idx.xy ?? null,
          idx.yz ?? null,
          idx.xz ?? null,
        ],
        layoutWidth: width ?? null,
        layoutName: typeof resolved.layout === "string" ? resolved.layout : null,
        shearFactor: resolved.shear === "engineering" ? 0.5 : 1,
        length: resolved.length,
        blocks: model.blocks.map((b) => ({
          vtkCellType: b.vtkCellType === undefined ? null : b.vtkCellType,
          count: b.count,
          stride: b.stride,
        })),
      };
      const handle = new Ctor(
        JSON.stringify(meta),
        model.nodeIds.subarray(0, model.nodeCount),
        model.coords.subarray(0, model.nodeCount * 3),
        resolved.field.ids,
        resolved.field.values,
        resolved.positions,
        resolved.distances
      );
      try {
        model.blocks.forEach((b, i) => {
          handle.addBlock(i, b.connectivity);
        });
        handle.finish();
        const err = handle.errorMessage();
        if (err) throw new Error(err);
        const raw = JSON.parse(handle.reportJson()) as {
          sampleCount: number;
          covered: number;
          uncovered: number;
          membrane: LinearizedTensorSummary;
          bendingAtStart: LinearizedTensorSummary;
          membranePlusBendingStart: LinearizedTensorSummary;
          membranePlusBendingEnd: LinearizedTensorSummary;
          peakMaxVonMises: number;
          totalMaxVonMises: number;
        };
        const data = handle.sampleData();
        const samples: StressLinearizationSample[] = [];
        for (let i = 0; i < raw.covered; i++) {
          const o = i * 8;
          samples.push({
            distance: data[o],
            position: [data[o + 1], data[o + 2], data[o + 3]],
            totalVonMises: data[o + 4],
            membraneVonMises: data[o + 5],
            bendingVonMises: data[o + 6],
            peakVonMises: data[o + 7],
          });
        }
        return {
          variable: resolved.field.variable,
          path: [[...resolved.a], [...resolved.b]],
          length: resolved.length,
          sampleCount: raw.sampleCount,
          covered: raw.covered,
          uncovered: raw.uncovered,
          localAxes: [resolved.e1, resolved.e2, resolved.e3],
          membrane: raw.membrane,
          bendingAtStart: raw.bendingAtStart,
          membranePlusBendingStart: raw.membranePlusBendingStart,
          membranePlusBendingEnd: raw.membranePlusBendingEnd,
          peakMaxVonMises: raw.peakMaxVonMises,
          totalMaxVonMises: raw.totalMaxVonMises,
          samples,
        };
      } finally {
        try {
          handle.free();
        } catch {
          /* a trapped handle stays borrowed */
        }
      }
    },
  };
}

/** Field transfer across a remesh on a `WasmRemeshFields` handle (roadmap item 87 follow-up). */
export function remeshFieldKernel(Ctor: RemeshFieldsCtor): RemeshFieldsKernel {
  return {
    remapFields(target: MdpaModel, source: MdpaModel): RemeshFieldOutput {
      const diag = Math.hypot(
        source.bounds.max[0] - source.bounds.min[0],
        source.bounds.max[1] - source.bounds.min[1],
        source.bounds.max[2] - source.bounds.min[2]
      );
      const snap2 = diag > 0 ? (1e-12 * diag) * (1e-12 * diag) : 0;
      const handle = new Ctor(
        JSON.stringify({ snap2 }),
        source.nodeIds.subarray(0, source.nodeCount),
        source.coords.subarray(0, source.nodeCount * 3),
        target.nodeIds.subarray(0, target.nodeCount),
        target.coords.subarray(0, target.nodeCount * 3)
      );
      try {
        for (const b of source.blocks) {
          handle.addSourceBlock(
            b.kind,
            b.vtkCellType === undefined ? -1 : b.vtkCellType,
            b.count,
            b.stride,
            b.entityIds.subarray(0, b.count),
            b.connectivity
          );
        }
        for (const b of target.blocks) {
          handle.addTargetBlock(
            b.kind,
            b.count,
            b.stride,
            b.entityIds.subarray(0, b.count),
            b.connectivity
          );
        }
        for (const f of source.fields) {
          handle.addField(f.kind, f.variable, f.components, f.ids, f.values);
        }
        handle.finish();
        const raw = JSON.parse(handle.resultJson()) as {
          nearestFallbacks: number;
          fields: { transferred: boolean; reason?: string }[];
        };
        const fields: RemeshMappedFieldResult[] = [];
        for (let i = 0; i < raw.fields.length; i++) {
          const r = raw.fields[i];
          if (!r.transferred) {
            fields.push({ transferred: false, droppedReason: r.reason ?? "" });
            continue;
          }
          const values = handle.fieldValues(i);
          if (source.fields[i].kind === "Nodal") {
            fields.push({ transferred: true, values });
          } else {
            fields.push({ transferred: true, ids: handle.fieldIds(i), values });
          }
        }
        return { fields, nearestFallbacks: raw.nearestFallbacks };
      } finally {
        try {
          handle.free();
        } catch {
          /* a trapped handle stays borrowed */
        }
      }
    },
  };
}

/** Barycentric Nodal field sampling on a `WasmNodalFieldSample` handle (roadmap item 87 follow-up). */
export function nodalSampleKernel(Ctor: NodalFieldSampleCtor): SampleNodalFieldKernel {
  return {
    sample(model: MdpaModel, field: FieldData, points: Float64Array) {
      const meta = {
        components: field.components,
        blocks: model.blocks.map((b) => ({
          vtkCellType: b.vtkCellType === undefined ? null : b.vtkCellType,
          count: b.count,
          stride: b.stride,
        })),
      };
      const handle = new Ctor(
        JSON.stringify(meta),
        model.nodeIds.subarray(0, model.nodeCount),
        model.coords.subarray(0, model.nodeCount * 3),
        field.ids,
        field.values,
        points
      );
      try {
        model.blocks.forEach((b, i) => {
          handle.addBlock(i, b.connectivity);
        });
        handle.finish();
        const err = handle.errorMessage();
        if (err) throw new Error(err);
        return { values: handle.values(), covered: handle.covered() };
      } finally {
        try {
          handle.free();
        } catch {
          /* a trapped handle stays borrowed */
        }
      }
    },
  };
}

/** Nodal <-> elemental/conditional field averaging on a `WasmAverageField` handle (roadmap item 87 follow-up). */
export function averageFieldKernel(Ctor: AverageFieldCtor): AverageFieldKernel {
  return {
    averageField(model: MdpaModel, input: AverageFieldKernelInput): AverageFieldKernelOutput {
      const meta = {
        direction: input.direction,
        cellKind: input.cellKind,
        components: input.components,
      };
      const handle = new Ctor(JSON.stringify(meta), input.sourceIds, input.sourceValues);
      try {
        for (const b of model.blocks) {
          handle.addBlock(
            b.kind,
            b.count,
            b.stride,
            b.entityIds.subarray(0, b.count),
            b.connectivity
          );
        }
        handle.finish();
        return { ids: handle.ids(), values: handle.values() };
      } finally {
        try {
          handle.free();
        } catch {
          /* a trapped handle stays borrowed */
        }
      }
    },
  };
}

/** Expression field calculator on a `WasmFieldCalc` handle (roadmap item 87 follow-up). */
export function fieldCalcKernel(Ctor: FieldCalcCtor): FieldCalcKernel {
  return {
    fieldCalc(
      model: MdpaModel,
      existing: readonly FieldData[],
      input: FieldCalcKernelInput
    ): FieldCalcKernelOutput {
      const meta = {
        location: input.location,
        variablesUsed: input.variablesUsed,
        program: input.program,
      };
      const handle = new Ctor(
        JSON.stringify(meta),
        model.nodeIds.subarray(0, model.nodeCount),
        model.coords.subarray(0, model.nodeCount * 3),
        input.fallbacks
      );
      try {
        if (input.location !== "Nodal") {
          for (const b of model.blocks) {
            handle.addBlock(
              b.kind,
              b.count,
              b.stride,
              b.entityIds.subarray(0, b.count),
              b.connectivity
            );
          }
        }
        for (const f of existing) {
          handle.addField(f.variable, f.components, f.ids, f.values);
        }
        handle.finish();
        return { ids: handle.ids(), values: handle.values() };
      } finally {
        try {
          handle.free();
        } catch {
          /* a trapped handle stays borrowed */
        }
      }
    },
  };
}

interface RefineReportJson {
  refinedCells: number;
  redCells: number;
  greenCells?: number;
  producedCells: number;
  addedNodes: number;
  skippedBlocks: string[];
  blocksRefined: boolean[];
  fieldOrder: (
    | { kind: "source"; index: number; changed: boolean }
    | { kind: "green"; location: "Elemental" | "Conditional" }
  )[];
  closurePasses?: number;
  refinableCells?: number;
  selectedCount?: number;
  degeneratedToUniform?: boolean;
}

function addRefineModelInput(
  handle: InstanceType<RefineUniformCtor>,
  model: MdpaModel
): Map<SubModelPart, number> {
  for (const b of model.blocks) {
    handle.addBlock(
      b.kind,
      b.name,
      b.vtkCellType === undefined ? -1 : b.vtkCellType,
      b.count,
      b.stride,
      b.entityIds,
      b.connectivity,
      b.propertyIds !== undefined,
      b.propertyIds ?? new Int32Array(0)
    );
  }
  const partIndex = new Map<SubModelPart, number>();
  const flatParts: SubModelPart[] = [];
  const walk = (parts: SubModelPart[]): void => {
    for (const p of parts) {
      partIndex.set(p, flatParts.length);
      flatParts.push(p);
      walk(p.children);
    }
  };
  walk(model.subModelParts);
  for (const p of flatParts) {
    handle.addPart(p.nodeIds, p.elementIds, p.conditionIds, p.geometryIds);
  }
  for (const f of model.fields) {
    handle.addField(f.kind, f.variable, f.components, f.ids, f.values);
  }
  return partIndex;
}

function buildRefinedModelFromHandle(
  model: MdpaModel,
  handle: InstanceType<RefineUniformCtor>,
  report: RefineReportJson,
  partIndex: Map<SubModelPart, number>
): MdpaModel {
  const nodeIds = handle.nodeIds();
  const coords = handle.coords();
  const blocks: EntityBlock[] = model.blocks.map((b, i) => {
    if (!report.blocksRefined[i]) return b;
    const entityIds = handle.blockEntityIds(i);
    return {
      kind: b.kind,
      name: b.name,
      vtkCellType: b.vtkCellType,
      count: entityIds.length,
      stride: b.stride,
      entityIds,
      propertyIds: b.propertyIds !== undefined ? handle.blockPropertyIds(i) : undefined,
      connectivity: handle.blockConnectivity(i),
    };
  });
  const fields: FieldData[] = report.fieldOrder.map((entry) => {
    if (entry.kind === "source") {
      const src = model.fields[entry.index];
      if (!entry.changed) return src;
      const ids = handle.fieldIds(entry.index);
      const values = handle.fieldValues(entry.index);
      return carryFieldMeta(src, {
        kind: src.kind,
        variable: src.variable,
        components: src.components,
        ids,
        values,
      });
    }
    const location = entry.location;
    const ids = handle.greenIds(location === "Elemental" ? 0 : 1);
    return {
      kind: location,
      variable: "REFINE_GREEN",
      components: 1,
      ids,
      values: new Float64Array(ids.length).fill(1),
    };
  });
  const rebuildPart = (p: SubModelPart): SubModelPart => {
    const idx = partIndex.get(p)!;
    return {
      ...p,
      nodeIds: handle.partNodeIds(idx),
      elementIds: handle.partElementIds(idx),
      conditionIds: handle.partConditionIds(idx),
      geometryIds: handle.partGeometryIds(idx),
      children: p.children.map(rebuildPart),
    };
  };
  return {
    ...model,
    nodeCount: nodeIds.length,
    nodeIds,
    coords,
    blocks,
    subModelParts: model.subModelParts.map(rebuildPart),
    fields,
  };
}

/** One uniform refinement level on a `WasmRefineUniform` handle (roadmap item 87 follow-up). */
export function refineUniformKernel(Ctor: RefineUniformCtor): RefineUniformKernel {
  return {
    refineLevel(model: MdpaModel): RefineUniformLevelResult {
      const handle = new Ctor(
        JSON.stringify({ nodeCount: model.nodeCount }),
        model.nodeIds,
        model.coords
      );
      try {
        const partIndex = addRefineModelInput(handle, model);
        handle.finish();
        const err = handle.errorMessage();
        if (err) throw new Error(err);
        const report = JSON.parse(handle.resultJson()) as RefineReportJson;
        if (report.refinedCells === 0) {
          return {
            model,
            redCells: 0,
            producedCells: 0,
            addedNodes: 0,
            skippedBlocks: report.skippedBlocks,
          };
        }
        const outModel = buildRefinedModelFromHandle(model, handle, report, partIndex);
        return {
          model: outModel,
          redCells: report.redCells,
          producedCells: report.producedCells,
          addedNodes: report.addedNodes,
          skippedBlocks: report.skippedBlocks,
        };
      } finally {
        try {
          handle.free();
        } catch {
          /* a trapped handle stays borrowed */
        }
      }
    },
  };
}

/** One selective simplex refinement level on a `WasmRefineSelective` handle (roadmap item 87 follow-up). */
export function refineSelectiveKernel(Ctor: RefineSelectiveCtor): RefineSelectiveKernel {
  return {
    refineLevel(
      model: MdpaModel,
      selected: RefineSelectedCells
    ): RefineSelectiveLevelResult {
      const handle = new Ctor(
        JSON.stringify({ nodeCount: model.nodeCount }),
        model.nodeIds,
        model.coords
      );
      try {
        handle.setSelection(selected.Elements, selected.Conditions, selected.Geometries);
        const partIndex = addRefineModelInput(handle, model);
        handle.finish();
        const err = handle.errorMessage();
        if (err) throw new Error(err);
        const report = JSON.parse(handle.resultJson()) as RefineReportJson;
        if (report.refinedCells === 0) {
          return {
            model,
            redCells: 0,
            greenCells: 0,
            refinedCells: 0,
            producedCells: 0,
            addedNodes: 0,
            skippedBlocks: report.skippedBlocks,
            closurePasses: report.closurePasses ?? 0,
            degeneratedToUniform: false,
            nextSelected: {
              Elements: new Int32Array(0),
              Conditions: new Int32Array(0),
              Geometries: new Int32Array(0),
            },
          };
        }
        const outModel = buildRefinedModelFromHandle(model, handle, report, partIndex);
        return {
          model: outModel,
          redCells: report.redCells,
          greenCells: report.greenCells ?? 0,
          refinedCells: report.refinedCells,
          producedCells: report.producedCells,
          addedNodes: report.addedNodes,
          skippedBlocks: report.skippedBlocks,
          closurePasses: report.closurePasses ?? 0,
          degeneratedToUniform: !!report.degeneratedToUniform,
          nextSelected: {
            Elements: handle.nextSelected(0),
            Conditions: handle.nextSelected(1),
            Geometries: handle.nextSelected(2),
          },
        };
      } finally {
        try {
          handle.free();
        } catch {
          /* a trapped handle stays borrowed */
        }
      }
    },
  };
}

/** Coincident-node welding on a `WasmMergeNodes` handle (roadmap item 87 follow-up). */
export function mergeNodesKernel(Ctor: MergeNodesCtor): MergeNodesKernel {
  return {
    mergeNodes(model: MdpaModel, tolerance: number): MergeNodesResult {
      const hasConstraints = model.constraints !== undefined;
      const handle = new Ctor(
        JSON.stringify({ nodeCount: model.nodeCount, tolerance, hasConstraints }),
        model.nodeIds,
        model.coords
      );
      try {
        if (hasConstraints) handle.setConstraints(JSON.stringify(model.constraints));
        for (const b of model.blocks) handle.addBlock(b.connectivity);
        const partIndex = new Map<SubModelPart, number>();
        const flatParts: SubModelPart[] = [];
        const walk = (parts: SubModelPart[]): void => {
          for (const p of parts) {
            partIndex.set(p, flatParts.length);
            flatParts.push(p);
            walk(p.children);
          }
        };
        walk(model.subModelParts);
        for (const p of flatParts) handle.addPart(p.nodeIds);
        const nodalIndices: number[] = [];
        for (let i = 0; i < model.fields.length; i++) {
          const f = model.fields[i];
          if (f.kind !== "Nodal") continue;
          nodalIndices.push(i);
          handle.addField(
            f.components,
            f.ids,
            f.values,
            f.fixed !== undefined,
            f.fixed ?? new Uint8Array(0)
          );
        }
        handle.finish();
        const report = JSON.parse(handle.resultJson()) as {
          merged: number;
          constraintsDropped: number;
          bounds: { min: [number, number, number]; max: [number, number, number] };
        };
        if (report.merged === 0) {
          return { model, merged: 0, constraintsDropped: 0 };
        }
        const nodeIds = handle.nodeIds();
        const coords = handle.coords();
        const blocks: EntityBlock[] = model.blocks.map((b, i) => ({
          ...b,
          connectivity: handle.blockConnectivity(i),
        }));
        const parsedConstraints = JSON.parse(handle.constraintsJson()) as
          | ConstraintBlock[]
          | null;
        const constraints = parsedConstraints ?? undefined;
        const nodalResult = new Map<number, { ids: Int32Array; values: Float64Array; fixed?: Uint8Array }>();
        for (let n = 0; n < nodalIndices.length; n++) {
          nodalResult.set(nodalIndices[n], {
            ids: handle.fieldIds(n),
            values: handle.fieldValues(n),
            ...(model.fields[nodalIndices[n]].fixed !== undefined
              ? { fixed: handle.fieldFixed(n) }
              : {}),
          });
        }
        const fields: FieldData[] = model.fields.map((f, i) => {
          if (f.kind !== "Nodal") return f;
          const out = nodalResult.get(i)!;
          return carryFieldMeta(f, {
            kind: f.kind,
            variable: f.variable,
            components: f.components,
            ids: out.ids,
            values: out.values,
            fixed: out.fixed,
          });
        });
        const remappedParts = model.subModelParts.map(function rebuild(p): SubModelPart {
          const idx = partIndex.get(p)!;
          return {
            ...p,
            nodeIds: handle.partNodeIds(idx),
            children: p.children.map(rebuild),
          };
        });
        const subModelParts =
          report.constraintsDropped > 0
            ? pruneSubModelPartConstraints(
                remappedParts,
                new Set(definedConstraintIds(constraints))
              ).parts
            : remappedParts;
        const outModel: MdpaModel = {
          nodeCount: nodeIds.length,
          nodeIds,
          coords,
          blocks,
          subModelParts,
          meta: model.meta,
          properties: model.properties,
          globals: model.globals,
          constraints,
          fields,
          diagnostics: [],
          is3D: model.is3D,
          bounds: report.bounds,
        };
        return {
          model: outModel,
          merged: report.merged,
          constraintsDropped: report.constraintsDropped,
        };
      } finally {
        try {
          handle.free();
        } catch {
          /* a trapped handle stays borrowed */
        }
      }
    },
  };
}

function renumberDiagnostics(
  report: {
    changed: boolean;
    danglingRefs: number;
    constraintIdsLeftUndefined: number;
    constraintsDropped: number;
    rawRows: number;
    definedBeforeSize: number;
    renumberConstraints: boolean;
    duplicates: {
      node: number[];
      Elements: number[];
      Conditions: number[];
      Geometries: number[];
    };
  },
  doEntities: boolean
): MdpaDiagnostic[] {
  const out: MdpaDiagnostic[] = [];
  for (const dup of report.duplicates.node) {
    out.push({
      line: 0,
      message: `Node id ${dup} appears more than once; the later occurrence was renumbered separately.`,
    });
  }
  for (const kind of ["Elements", "Conditions", "Geometries"] as const) {
    for (const dup of report.duplicates[kind]) {
      out.push({
        line: 0,
        message: `${kind} id ${dup} appears more than once; the later occurrence was renumbered separately.`,
      });
    }
  }
  if (
    !report.renumberConstraints &&
    report.rawRows > 0 &&
    doEntities &&
    report.definedBeforeSize > 0
  ) {
    out.push({
      line: 0,
      message:
        `${report.rawRows} constraint row(s) could not be parsed, so the constraint id space was left ` +
        `as-is; renumbering around an unreadable id would break the SubModelPart lists.`,
    });
  }
  if (!report.changed) return out;
  if (report.danglingRefs > 0) {
    out.push({
      line: 0,
      message:
        `${report.danglingRefs} reference(s) pointed at ids no node or entity carries; ` +
        `dropped from part/field lists, zeroed in connectivity.`,
    });
  }
  if (report.constraintIdsLeftUndefined > 0) {
    out.push({
      line: 0,
      message:
        `${report.constraintIdsLeftUndefined} SubModelPart constraint id(s) were left as-is — ` +
        `no Begin Constraints block defines them, so there is nothing to renumber them against.`,
    });
  }
  if (report.constraintsDropped > 0) {
    out.push({
      line: 0,
      message:
        `${report.constraintsDropped} constraint(s) named a node that did not survive and were dropped.`,
    });
  }
  return out;
}

/** Gapless per-kind id relabeling on a `WasmRenumber` handle (roadmap item 87 follow-up). */
export function renumberMeshKernel(Ctor: RenumberCtor): RenumberKernel {
  return {
    renumber(model: MdpaModel, params: RenumberParams): RenumberResult {
      const target = params.target ?? "all";
      const doNodes = target === "all" || target === "nodes";
      const doEntities = target === "all" || target === "entities";
      const start =
        Number.isInteger(params.start) && (params.start as number) >= 1
          ? (params.start as number)
          : 1;
      const hasConstraints = model.constraints !== undefined;
      const handle = new Ctor(
        JSON.stringify({
          nodeCount: model.nodeCount,
          doNodes,
          doEntities,
          start,
          hasConstraints,
        }),
        model.nodeIds
      );
      try {
        if (hasConstraints) handle.setConstraints(JSON.stringify(model.constraints));
        const kindIndex = (kind: EntityKind): number =>
          kind === "Elements" ? 0 : kind === "Conditions" ? 1 : 2;
        for (const b of model.blocks) {
          handle.addBlock(kindIndex(b.kind), b.entityIds, b.connectivity);
        }
        const partIndex = new Map<SubModelPart, number>();
        const flatParts: SubModelPart[] = [];
        const walk = (parts: SubModelPart[]): void => {
          for (const p of parts) {
            partIndex.set(p, flatParts.length);
            flatParts.push(p);
            walk(p.children);
          }
        };
        walk(model.subModelParts);
        for (const p of flatParts) {
          handle.addPart(
            p.nodeIds,
            p.elementIds,
            p.conditionIds,
            p.geometryIds,
            p.constraintIds
          );
        }
        for (const f of model.fields) {
          const fieldKind = f.kind === "Nodal" ? 0 : f.kind === "Elemental" ? 1 : 2;
          handle.addField(
            fieldKind,
            f.components,
            f.ids,
            f.values,
            f.fixed !== undefined,
            f.fixed ?? new Uint8Array(0)
          );
        }
        handle.finish();
        const report = JSON.parse(handle.resultJson()) as {
          changed: boolean;
          nodesRenumbered: number;
          entitiesRenumbered: [number, number, number];
          spans: {
            nodes: [number, number];
            Elements: [number, number];
            Conditions: [number, number];
            Geometries: [number, number];
          };
          constraintsRenumbered: number;
          constraintIdsRemapped: number;
          constraintIdsLeftUndefined: number;
          constraintsDropped: number;
          danglingRefs: number;
          duplicates: {
            node: number[];
            Elements: number[];
            Conditions: number[];
            Geometries: number[];
          };
          rawRows: number;
          definedBeforeSize: number;
          renumberConstraints: boolean;
          nodeMapped: boolean;
          entityMapped: [boolean, boolean, boolean];
          fieldMapped: boolean[];
          fieldAllKept: boolean[];
          hasConstraintsOut: boolean;
        };
        const diagnostics = renumberDiagnostics(report, doEntities);
        const spans: RenumberResult["spans"] = {
          nodes: report.spans.nodes,
          Elements: report.spans.Elements,
          Conditions: report.spans.Conditions,
          Geometries: report.spans.Geometries,
        };
        const entitiesRenumbered: Record<EntityKind, number> = {
          Elements: report.entitiesRenumbered[0],
          Conditions: report.entitiesRenumbered[1],
          Geometries: report.entitiesRenumbered[2],
        };
        if (!report.changed) {
          return {
            model,
            nodesRenumbered: report.nodesRenumbered,
            entitiesRenumbered,
            spans,
            constraintsRenumbered: report.constraintsRenumbered,
            constraintIdsRemapped: report.constraintIdsRemapped,
            constraintIdsLeftUndefined: report.constraintIdsLeftUndefined,
            constraintsDropped: report.constraintsDropped,
            danglingRefs: report.danglingRefs,
            diagnostics,
          };
        }
        const nodeIds = doNodes ? handle.nodeIds() : model.nodeIds;
        const blocks: EntityBlock[] = model.blocks.map((b, i) => {
          const eMapped = report.entityMapped[kindIndex(b.kind)];
          if (!doNodes && !eMapped) return b;
          return {
            ...b,
            entityIds: eMapped ? handle.blockEntityIds(i) : b.entityIds,
            connectivity: doNodes ? handle.blockConnectivity(i) : b.connectivity,
          };
        });
        const fields: FieldData[] = model.fields.map((f, i) => {
          if (!report.fieldMapped[i]) return f;
          const ids = handle.fieldIds(i);
          if (report.fieldAllKept[i]) return { ...f, ids };
          return {
            ...f,
            ids,
            values: handle.fieldValues(i),
            fixed: f.fixed !== undefined ? handle.fieldFixed(i) : undefined,
          };
        });
        const constraints = report.hasConstraintsOut
          ? (JSON.parse(handle.constraintsJson()) as ConstraintBlock[])
          : undefined;
        const rebuildPart = (p: SubModelPart): SubModelPart => {
          const idx = partIndex.get(p)!;
          return {
            ...p,
            nodeIds: handle.partNodeIds(idx),
            elementIds: handle.partElementIds(idx),
            conditionIds: handle.partConditionIds(idx),
            geometryIds: handle.partGeometryIds(idx),
            constraintIds: handle.partConstraintIds(idx),
            children: p.children.map(rebuildPart),
          };
        };
        const outModel: MdpaModel = {
          nodeCount: model.nodeCount,
          nodeIds,
          coords: model.coords,
          blocks,
          subModelParts: model.subModelParts.map(rebuildPart),
          meta: model.meta,
          properties: model.properties,
          globals: model.globals,
          constraints,
          fields,
          diagnostics: [...model.diagnostics, ...diagnostics],
          is3D: model.is3D,
          bounds: model.bounds,
        };
        return {
          model: outModel,
          nodesRenumbered: report.nodesRenumbered,
          entitiesRenumbered,
          spans,
          constraintsRenumbered: report.constraintsRenumbered,
          constraintIdsRemapped: report.constraintIdsRemapped,
          constraintIdsLeftUndefined: report.constraintIdsLeftUndefined,
          constraintsDropped: report.constraintsDropped,
          danglingRefs: report.danglingRefs,
          diagnostics,
        };
      } finally {
        try {
          handle.free();
        } catch {
          /* a trapped handle stays borrowed */
        }
      }
    },
  };
}

/** Sliver collapse core + model tail on a `WasmCollapseSlivers` handle (roadmap item 87 follow-up). */
export function collapseSliversKernel(
  Ctor: CollapseSliversCtor
): CollapseSliversKernel {
  return {
    collapseSlivers(
      model: MdpaModel,
      opts: CollapseSliversOptions
    ): CollapseSliversResult | { problem: string } {
      const fraction = opts.fraction ?? 0.05;
      if (!Number.isFinite(fraction) || fraction <= 0) {
        return { problem: "collapseSlivers needs a positive fraction." };
      }
      const hasConstraints = !!model.constraints;
      const handle = new Ctor(
        JSON.stringify({ nodeCount: model.nodeCount, fraction, hasConstraints }),
        model.nodeIds,
        model.coords
      );
      try {
        if (model.constraints) {
          handle.setConstraints(JSON.stringify(model.constraints));
        }
        for (const b of model.blocks) {
          handle.addBlock(
            b.kind,
            b.name,
            b.vtkCellType === undefined ? -1 : b.vtkCellType,
            b.count,
            b.stride,
            b.entityIds,
            b.connectivity,
            b.propertyIds !== undefined,
            b.propertyIds ?? new Int32Array(0)
          );
        }
        const partIndex = new Map<SubModelPart, number>();
        const flatParts: SubModelPart[] = [];
        const walk = (parts: SubModelPart[]): void => {
          for (const p of parts) {
            partIndex.set(p, flatParts.length);
            flatParts.push(p);
            walk(p.children);
          }
        };
        walk(model.subModelParts);
        for (const p of flatParts) {
          handle.addPart(p.nodeIds, p.constraintIds);
        }
        for (const f of model.fields) {
          const kind = f.kind === "Nodal" ? 0 : f.kind === "Elemental" ? 1 : 2;
          handle.addField(
            kind,
            f.components,
            f.ids,
            f.values,
            f.fixed !== undefined,
            f.fixed ?? new Uint8Array(0)
          );
        }
        handle.finish();
        const report = JSON.parse(handle.resultJson()) as {
          medianVolume: number;
          medianArea: number;
          collapsed: {
            kind: EntityKind;
            id: number;
            block: number;
            index: number;
          }[];
          refused: { kind: EntityKind; id: number; reason: string }[];
          merged: number;
          blockModes: number[];
          blockCounts: number[];
          fieldModes: number[];
          constraintsDropped: number;
          hasConstraintsOut: boolean;
        };
        const collapsedIds = report.collapsed.map(({ kind, id }) => ({ kind, id }));
        const refusedIds = report.refused.map(({ kind, id, reason }) => ({
          kind,
          id,
          reason,
        }));
        const blocks: EntityBlock[] = [];
        for (let i = 0; i < model.blocks.length; i++) {
          const b = model.blocks[i];
          const mode = report.blockModes[i] ?? 0;
          if (mode === 0) continue;
          if (mode === 1) {
            blocks.push({ ...b, connectivity: handle.blockConnectivity(i) });
          } else {
            blocks.push({
              kind: b.kind,
              name: b.name,
              vtkCellType: b.vtkCellType,
              count: report.blockCounts[i],
              stride: b.stride,
              entityIds: handle.blockEntityIds(i),
              propertyIds:
                b.propertyIds !== undefined
                  ? handle.blockPropertyIds(i)
                  : undefined,
              connectivity: handle.blockConnectivity(i),
            });
          }
        }
        const fields: FieldData[] = [];
        for (let i = 0; i < model.fields.length; i++) {
          const f = model.fields[i];
          const mode = report.fieldModes[i] ?? 3;
          if (mode === 3) continue;
          if (mode === 0) {
            fields.push(f);
            continue;
          }
          fields.push(
            carryFieldMeta(f, {
              kind: f.kind,
              variable: f.variable,
              components: f.components,
              ids: handle.fieldIds(i),
              values: handle.fieldValues(i),
              fixed: f.fixed !== undefined ? handle.fieldFixed(i) : undefined,
            })
          );
        }
        let modelOut: MdpaModel;
        if (report.merged === 0) {
          modelOut = { ...model, blocks, fields };
        } else {
          const nodeIds = handle.nodeIds();
          const constraintsFinal = model.constraints
            ? report.hasConstraintsOut
              ? (JSON.parse(handle.constraintsJson()) as ConstraintBlock[])
              : undefined
            : undefined;
          const rebuildPart = (p: SubModelPart): SubModelPart => {
            const idx = partIndex.get(p)!;
            return {
              ...p,
              nodeIds: handle.partNodeIds(idx),
              constraintIds: handle.partConstraintIds(idx),
              children: p.children.map(rebuildPart),
            };
          };
          modelOut = {
            nodeCount: nodeIds.length,
            nodeIds,
            coords: handle.coords(),
            blocks,
            subModelParts: model.subModelParts.map(rebuildPart),
            meta: model.meta,
            properties: model.properties,
            globals: model.globals,
            constraints: constraintsFinal,
            fields,
            diagnostics: [],
            is3D: model.is3D,
            bounds: {
              min: Array.from(handle.boundsMin()) as [number, number, number],
              max: Array.from(handle.boundsMax()) as [number, number, number],
            },
          };
        }
        return {
          model: modelOut,
          collapsed: collapsedIds.length,
          collapsedIds,
          refused: refusedIds.length,
          refusedIds,
          medianVolume: report.medianVolume,
          medianArea: report.medianArea,
        };
      } finally {
        try {
          handle.free();
        } catch {
          /* a trapped handle stays borrowed */
        }
      }
    },
  };
}

/** Crop-to-bbox/half-space with orphan cleanup on a `WasmCropMesh` handle (roadmap item 87 follow-up). */
export function cropMeshKernel(Ctor: CropMeshCtor): CropKernel {
  return {
    cropModel(model: MdpaModel, params: CropParams): CropResult {
      if (
        params.kind === "plane" &&
        params.normal.every((v) => v === 0)
      ) {
        throw new Error("cropPlane: normal must not be the zero vector.");
      }
      const hasConstraints = model.constraints !== undefined;
      const meta = {
        nodeCount: model.nodeCount,
        kind: params.kind,
        mode: params.mode ?? "all",
        ...(params.kind === "bbox"
          ? { lo: params.lo, hi: params.hi }
          : { point: params.point, normal: params.normal }),
        hasConstraints,
      };
      const handle = new Ctor(JSON.stringify(meta), model.nodeIds, model.coords);
      try {
        if (hasConstraints) handle.setConstraints(JSON.stringify(model.constraints));
        for (const b of model.blocks) {
          handle.addBlock(
            b.kind,
            b.name,
            b.vtkCellType === undefined ? -1 : b.vtkCellType,
            b.count,
            b.stride,
            b.entityIds,
            b.connectivity,
            b.propertyIds !== undefined,
            b.propertyIds ?? new Int32Array(0)
          );
        }
        const partIndex = new Map<SubModelPart, number>();
        const flatParts: SubModelPart[] = [];
        const walk = (parts: SubModelPart[]): void => {
          for (const p of parts) {
            partIndex.set(p, flatParts.length);
            flatParts.push(p);
            walk(p.children);
          }
        };
        walk(model.subModelParts);
        for (const p of flatParts) {
          handle.addPart(
            p.nodeIds,
            p.elementIds,
            p.conditionIds,
            p.geometryIds,
            p.constraintIds
          );
        }
        for (const f of model.fields) {
          const kind = f.kind === "Nodal" ? 0 : f.kind === "Elemental" ? 1 : 2;
          handle.addField(
            kind,
            f.components,
            f.ids,
            f.values,
            f.fixed !== undefined,
            f.fixed ?? new Uint8Array(0)
          );
        }
        handle.finish();
        const report = JSON.parse(handle.resultJson()) as {
          keptCells: number;
          droppedCells: number;
          removedNodes: number;
          droppedConstraints: number;
          orphanEarly: boolean;
          bounds: {
            min: [number, number, number];
            max: [number, number, number];
          } | null;
          blockCounts: number[];
          fieldAlive: boolean[];
          hasConstraintsOut: boolean;
        };
        if (report.keptCells === 0) {
          throw new Error(
            "crop: no cells survive — the box/plane does not intersect this mesh."
          );
        }
        if (report.droppedCells === 0) {
          return {
            model,
            keptCells: 0,
            droppedCells: 0,
            removedNodes: 0,
            droppedConstraints: 0,
          };
        }
        const blocks: EntityBlock[] = [];
        for (let i = 0; i < model.blocks.length; i++) {
          const count = report.blockCounts[i] ?? 0;
          if (count === 0) continue;
          const b = model.blocks[i];
          blocks.push({
            kind: b.kind,
            name: b.name,
            vtkCellType: b.vtkCellType,
            count,
            stride: b.stride,
            entityIds: handle.blockEntityIds(i),
            propertyIds:
              b.propertyIds !== undefined ? handle.blockPropertyIds(i) : undefined,
            connectivity: handle.blockConnectivity(i),
          });
        }
        const fields: FieldData[] = [];
        for (let i = 0; i < model.fields.length; i++) {
          if (!report.fieldAlive[i]) continue;
          const f = model.fields[i];
          if (f.kind === "Nodal" && report.orphanEarly) {
            fields.push(f);
            continue;
          }
          const ids = handle.fieldIds(i);
          const values = handle.fieldValues(i);
          const fixed = f.fixed !== undefined ? handle.fieldFixed(i) : undefined;
          fields.push(
            carryFieldMeta(f, {
              kind: f.kind,
              variable: f.variable,
              components: f.components,
              ids,
              values,
              fixed,
            })
          );
        }
        const constraints = report.hasConstraintsOut
          ? (JSON.parse(handle.constraintsJson()) as ConstraintBlock[])
          : undefined;
        const rebuildPart = (p: SubModelPart): SubModelPart => {
          const idx = partIndex.get(p)!;
          return {
            ...p,
            nodeIds: handle.partNodeIds(idx),
            elementIds: handle.partElementIds(idx),
            conditionIds: handle.partConditionIds(idx),
            geometryIds: handle.partGeometryIds(idx),
            constraintIds: handle.partConstraintIds(idx),
            children: p.children.map(rebuildPart),
          };
        };
        const subModelParts = model.subModelParts.map(rebuildPart);
        if (report.orphanEarly) {
          const outModel: MdpaModel = {
            ...model,
            blocks,
            fields,
            constraints,
            subModelParts,
          };
          return {
            model: outModel,
            keptCells: report.keptCells,
            droppedCells: report.droppedCells,
            removedNodes: 0,
            droppedConstraints: report.droppedConstraints,
          };
        }
        const nodeIds = handle.nodeIds();
        const outModel: MdpaModel = {
          nodeCount: nodeIds.length,
          nodeIds,
          coords: handle.coords(),
          blocks,
          subModelParts,
          meta: model.meta,
          properties: model.properties,
          globals: model.globals,
          constraints,
          fields,
          diagnostics: [],
          is3D: model.is3D,
          bounds: report.bounds!,
        };
        return {
          model: outModel,
          keptCells: report.keptCells,
          droppedCells: report.droppedCells,
          removedNodes: report.removedNodes,
          droppedConstraints: report.droppedConstraints,
        };
      } finally {
        try {
          handle.free();
        } catch {
          /* a trapped handle stays borrowed */
        }
      }
    },
  };
}

/** Standalone orphan-node removal on a `WasmRemoveOrphanNodes` handle (roadmap item 87 follow-up). */
export function removeOrphanNodesKernel(
  Ctor: RemoveOrphanNodesCtor
): RemoveOrphanNodesKernel {
  return {
    removeOrphanNodes(model: MdpaModel): RemoveOrphanNodesResult {
      const handle = new Ctor(
        JSON.stringify({ nodeCount: model.nodeCount }),
        model.nodeIds,
        model.coords
      );
      try {
        for (const b of model.blocks) handle.addBlock(b.connectivity);
        const walk = (parts: SubModelPart[]): void => {
          for (const p of parts) {
            handle.addPart(p.nodeIds);
            walk(p.children);
          }
        };
        walk(model.subModelParts);
        if (model.constraints) {
          const nodes: number[] = [];
          for (const b of model.constraints) {
            for (const row of b.rows) {
              for (const id of constraintNodeIds(row)) nodes.push(id);
            }
          }
          if (nodes.length > 0) handle.setConstraintNodes(Int32Array.from(nodes));
        }
        for (const f of model.fields) {
          if (f.kind !== "Nodal") continue;
          handle.addField(
            f.components,
            f.ids,
            f.values,
            f.fixed !== undefined,
            f.fixed ?? new Uint8Array(0)
          );
        }
        handle.finish();
        const report = JSON.parse(handle.resultJson()) as {
          early: boolean;
          removed: number;
          bounds: {
            min: [number, number, number];
            max: [number, number, number];
          } | null;
        };
        if (report.early) return { model, removed: 0 };
        let nodalIndex = 0;
        const fields: FieldData[] = model.fields.map((f) => {
          if (f.kind !== "Nodal") return f;
          const idx = nodalIndex++;
          const ids = handle.fieldIds(idx);
          const values = handle.fieldValues(idx);
          const fixed = f.fixed !== undefined ? handle.fieldFixed(idx) : undefined;
          return carryFieldMeta(f, {
            kind: f.kind,
            variable: f.variable,
            components: f.components,
            ids,
            values,
            fixed,
          });
        });
        const nodeIds = handle.nodeIds();
        const outModel: MdpaModel = {
          nodeCount: nodeIds.length,
          nodeIds,
          coords: handle.coords(),
          blocks: model.blocks,
          subModelParts: model.subModelParts,
          meta: model.meta,
          properties: model.properties,
          globals: model.globals,
          constraints: model.constraints,
          fields,
          diagnostics: [],
          is3D: model.is3D,
          bounds: report.bounds!,
        };
        return { model: outModel, removed: report.removed };
      } finally {
        try {
          handle.free();
        } catch {
          /* a trapped handle stays borrowed */
        }
      }
    },
  };
}

/** Per-element measures on a `WasmElementMeasures` handle (roadmap item 87 follow-up). */
export function elementMeasuresKernel(
  Ctor: ElementMeasuresCtor
): ElementMeasuresKernel {
  return {
    elementMeasures(
      model: MdpaModel,
      revolveAbout?: "x" | "y"
    ): ElementMeasuresResult {
      if (revolveAbout) {
        for (const b of model.blocks) {
          if (b.kind === "Elements" && cellCategory(b.vtkCellType) === "volume") {
            throw new Error(
              "Revolved measures need a planar mesh of line or surface Elements; a volume cannot be revolved."
            );
          }
        }
      }
      const handle = new Ctor(
        JSON.stringify({ nodeCount: model.nodeCount, revolve: revolveAbout ?? null }),
        model.nodeIds,
        model.coords
      );
      try {
        for (const b of model.blocks) {
          if (b.kind !== "Elements") continue;
          handle.addBlock(
            b.vtkCellType === undefined ? -1 : b.vtkCellType,
            b.count,
            b.stride,
            b.entityIds,
            b.connectivity
          );
        }
        handle.finish();
        const report = JSON.parse(handle.resultJson()) as {
          dimension: 1 | 2 | 3 | 0;
        };
        const ids = handle.entityIds();
        const values = handle.measureValues();
        const measure = new Map<number, number>();
        for (let i = 0; i < ids.length; i++) measure.set(ids[i], values[i]);
        return { measure, dimension: report.dimension };
      } finally {
        try {
          handle.free();
        } catch {
          /* a trapped handle stays borrowed */
        }
      }
    },
  };
}

function int32IdSet(values: Iterable<number>): Int32Array {
  const out: number[] = [];
  for (const v of values) {
    if (
      typeof v === "number" &&
      Number.isInteger(v) &&
      v >= -2_147_483_648 &&
      v <= 2_147_483_647
    ) {
      out.push(v);
    }
  }
  return Int32Array.from(out);
}

function runSelectCells(
  Ctor: SelectCellsCtor,
  model: MdpaModel,
  mode: "cells" | "elements" | "delete",
  payload: {
    keep?: CellSelection;
    keepElements?: ReadonlySet<number>;
    dead?: {
      Elements?: readonly number[];
      Conditions?: readonly number[];
      Geometries?: readonly number[];
    };
  }
): SelectCellsResult {
  const hasConstraints = model.constraints !== undefined;
  const handle = new Ctor(
    JSON.stringify({ nodeCount: model.nodeCount, mode, hasConstraints }),
    model.nodeIds,
    model.coords
  );
  try {
    if (hasConstraints) handle.setConstraints(JSON.stringify(model.constraints));
    if (mode === "cells") {
      handle.setKeep(0, int32IdSet(payload.keep!.Elements));
      handle.setKeep(1, int32IdSet(payload.keep!.Conditions));
      handle.setKeep(2, int32IdSet(payload.keep!.Geometries));
    } else if (mode === "elements") {
      handle.setKeep(0, int32IdSet(payload.keepElements!));
    } else {
      handle.setDead(0, int32IdSet(payload.dead!.Elements ?? []));
      handle.setDead(1, int32IdSet(payload.dead!.Conditions ?? []));
      handle.setDead(2, int32IdSet(payload.dead!.Geometries ?? []));
    }
    for (const b of model.blocks) {
      handle.addBlock(
        b.kind,
        b.name,
        b.vtkCellType === undefined ? -1 : b.vtkCellType,
        b.count,
        b.stride,
        b.entityIds,
        b.connectivity,
        b.propertyIds !== undefined,
        b.propertyIds ?? new Int32Array(0)
      );
    }
    const partIndex = new Map<SubModelPart, number>();
    const flatParts: SubModelPart[] = [];
    const walk = (parts: SubModelPart[]): void => {
      for (const p of parts) {
        partIndex.set(p, flatParts.length);
        flatParts.push(p);
        walk(p.children);
      }
    };
    walk(model.subModelParts);
    for (const p of flatParts) {
      handle.addPart(
        p.nodeIds,
        p.elementIds,
        p.conditionIds,
        p.geometryIds,
        p.constraintIds
      );
    }
    for (const f of model.fields) {
      const kind = f.kind === "Nodal" ? 0 : f.kind === "Elemental" ? 1 : 2;
      handle.addField(
        kind,
        f.components,
        f.ids,
        f.values,
        f.fixed !== undefined,
        f.fixed ?? new Uint8Array(0)
      );
    }
    handle.finish();
    const report = JSON.parse(handle.resultJson()) as {
      keptElements: number;
      keptConditions: number;
      droppedElements: number;
      droppedConstraints: number;
      orphanEarly: boolean;
      bounds: {
        min: [number, number, number];
        max: [number, number, number];
      } | null;
      blockCounts: number[];
      fieldAlive: boolean[];
      hasConstraintsOut: boolean;
    };
    const blocks: EntityBlock[] = [];
    for (let i = 0; i < model.blocks.length; i++) {
      const count = report.blockCounts[i] ?? 0;
      if (count === 0) continue;
      const b = model.blocks[i];
      blocks.push({
        kind: b.kind,
        name: b.name,
        vtkCellType: b.vtkCellType,
        count,
        stride: b.stride,
        entityIds: handle.blockEntityIds(i),
        propertyIds:
          b.propertyIds !== undefined ? handle.blockPropertyIds(i) : undefined,
        connectivity: handle.blockConnectivity(i),
      });
    }
    const fields: FieldData[] = [];
    for (let i = 0; i < model.fields.length; i++) {
      if (!report.fieldAlive[i]) continue;
      const f = model.fields[i];
      if (f.kind === "Nodal" && report.orphanEarly) {
        fields.push(f);
        continue;
      }
      const ids = handle.fieldIds(i);
      const values = handle.fieldValues(i);
      const fixed = f.fixed !== undefined ? handle.fieldFixed(i) : undefined;
      fields.push(
        carryFieldMeta(f, {
          kind: f.kind,
          variable: f.variable,
          components: f.components,
          ids,
          values,
          fixed,
        })
      );
    }
    const constraints = report.hasConstraintsOut
      ? (JSON.parse(handle.constraintsJson()) as ConstraintBlock[])
      : undefined;
    const rebuildPart = (p: SubModelPart): SubModelPart => {
      const idx = partIndex.get(p)!;
      return {
        ...p,
        nodeIds: handle.partNodeIds(idx),
        elementIds: handle.partElementIds(idx),
        conditionIds: handle.partConditionIds(idx),
        geometryIds: handle.partGeometryIds(idx),
        constraintIds: handle.partConstraintIds(idx),
        children: p.children.map(rebuildPart),
      };
    };
    const subModelParts = model.subModelParts.map(rebuildPart);
    let outModel: MdpaModel;
    if (report.orphanEarly) {
      outModel = { ...model, blocks, fields, constraints, subModelParts };
    } else {
      const nodeIds = handle.nodeIds();
      outModel = {
        nodeCount: nodeIds.length,
        nodeIds,
        coords: handle.coords(),
        blocks,
        subModelParts,
        meta: model.meta,
        properties: model.properties,
        globals: model.globals,
        constraints,
        fields,
        diagnostics: [],
        is3D: model.is3D,
        bounds: report.bounds!,
      };
    }
    return {
      model: outModel,
      keptElements: report.keptElements,
      keptConditions: report.keptConditions,
      droppedElements: report.droppedElements,
      droppedConstraints: report.droppedConstraints,
    };
  } finally {
    try {
      handle.free();
    } catch {
      /* a trapped handle stays borrowed */
    }
  }
}

/** Selection / deletion core on a `WasmSelectCells` handle (roadmap item 87 follow-up). */
export function selectCellsKernel(Ctor: SelectCellsCtor): SelectCellsKernel {
  return {
    restrictToCells(model, keep) {
      return runSelectCells(Ctor, model, "cells", { keep });
    },
    restrictToElements(model, keepElements) {
      return runSelectCells(Ctor, model, "elements", { keepElements });
    },
    deleteEntities(model, ids) {
      return runSelectCells(Ctor, model, "delete", { dead: ids });
    },
  };
}

/** SubModelPart subtree deletion on a `WasmDeleteSubModelPart` handle (roadmap item 87 follow-up). */
export function deleteSubModelPartKernel(
  Ctor: DeleteSubModelPartCtor
): DeleteSubModelPartKernel {
  return {
    deleteSubModelPart(model: MdpaModel, path: string): DeleteSubModelPartResult {
      if (!findSubModelPart(model, path)) {
        return { model, deleted: false };
      }
      const hasConstraints = model.constraints !== undefined;
      const handle = new Ctor(
        JSON.stringify({ nodeCount: model.nodeCount, hasConstraints }),
        model.nodeIds,
        model.coords
      );
      try {
        if (hasConstraints) handle.setConstraints(JSON.stringify(model.constraints));
        for (const b of model.blocks) {
          handle.addBlock(
            b.kind,
            b.count,
            b.stride,
            b.entityIds,
            b.connectivity,
            b.propertyIds !== undefined,
            b.propertyIds ?? new Int32Array(0)
          );
        }
        const partIndex = new Map<SubModelPart, number>();
        const walk = (parts: SubModelPart[], parentDeleted: boolean): void => {
          for (const p of parts) {
            const deleted = parentDeleted || p.path === path;
            partIndex.set(p, partIndex.size);
            handle.addPart(
              p.nodeIds,
              p.elementIds,
              p.conditionIds,
              p.geometryIds,
              p.constraintIds,
              deleted
            );
            walk(p.children, deleted);
          }
        };
        walk(model.subModelParts, false);
        for (const f of model.fields) {
          const kind = f.kind === "Nodal" ? 0 : f.kind === "Elemental" ? 1 : 2;
          handle.addField(
            kind,
            f.components,
            f.ids,
            f.values,
            f.fixed !== undefined,
            f.fixed ?? new Uint8Array(0)
          );
        }
        handle.finish();
        const report = JSON.parse(handle.resultJson()) as {
          blockModes: number[];
          blockCounts: number[];
          fieldChanged: boolean[];
          orphanEarly: boolean;
          bounds: {
            min: [number, number, number];
            max: [number, number, number];
          } | null;
          hasConstraintsOut: boolean;
        };
        const blocks: EntityBlock[] = [];
        for (let i = 0; i < model.blocks.length; i++) {
          const mode = report.blockModes[i] ?? 2;
          if (mode === 2) continue;
          const b = model.blocks[i];
          if (mode === 0) {
            blocks.push(b);
          } else {
            blocks.push({
              ...b,
              count: report.blockCounts[i],
              entityIds: handle.blockEntityIds(i),
              propertyIds:
                b.propertyIds !== undefined ? handle.blockPropertyIds(i) : undefined,
              connectivity: handle.blockConnectivity(i),
            });
          }
        }
        const fields: FieldData[] = [];
        for (let i = 0; i < model.fields.length; i++) {
          const f = model.fields[i];
          if (f.kind === "Nodal") {
            if (report.orphanEarly) {
              fields.push(f);
            } else {
              const ids = handle.fieldIds(i);
              const values = handle.fieldValues(i);
              const fixed = f.fixed !== undefined ? handle.fieldFixed(i) : undefined;
              fields.push(
                carryFieldMeta(f, {
                  kind: f.kind,
                  variable: f.variable,
                  components: f.components,
                  ids,
                  values,
                  fixed,
                })
              );
            }
          } else if (!report.fieldChanged[i]) {
            fields.push(f);
          } else {
            const ids = handle.fieldIds(i);
            const values = handle.fieldValues(i);
            const fixed = f.fixed !== undefined ? handle.fieldFixed(i) : undefined;
            fields.push(
              carryFieldMeta(f, {
                kind: f.kind,
                variable: f.variable,
                components: f.components,
                ids,
                values,
                fixed,
              })
            );
          }
        }
        const constraints = report.hasConstraintsOut
          ? (JSON.parse(handle.constraintsJson()) as ConstraintBlock[])
          : undefined;
        const rebuildParts = (parts: SubModelPart[]): SubModelPart[] => {
          const out: SubModelPart[] = [];
          for (const p of parts) {
            if (p.path === path) continue;
            const idx = partIndex.get(p)!;
            out.push({
              ...p,
              constraintIds: handle.partConstraintIds(idx),
              children: rebuildParts(p.children),
            });
          }
          return out;
        };
        const subModelParts = rebuildParts(model.subModelParts);
        let outModel: MdpaModel;
        if (report.orphanEarly) {
          outModel = {
            ...model,
            blocks,
            subModelParts,
            fields,
            constraints,
            diagnostics: [],
          };
        } else {
          const nodeIds = handle.nodeIds();
          outModel = {
            nodeCount: nodeIds.length,
            nodeIds,
            coords: handle.coords(),
            blocks,
            subModelParts,
            meta: model.meta,
            properties: model.properties,
            globals: model.globals,
            constraints,
            fields,
            diagnostics: [],
            is3D: model.is3D,
            bounds: report.bounds!,
          };
        }
        return { model: outModel, deleted: true };
      } finally {
        try {
          handle.free();
        } catch {
          /* a trapped handle stays borrowed */
        }
      }
    },
  };
}

function renameLinearBlockName(name: string, newCount: number): string {
  return name.replace(/(\d+)(N?)$/, (_m, _n, n) => `${newCount}${n}`);
}

/** Quadratic-to-linear conversion on a `WasmLinearize` handle (roadmap item 87 follow-up). */
export function linearizeKernel(Ctor: LinearizeCtor): LinearizeKernel {
  return {
    linearize(model: MdpaModel): LinearizeResult {
      const hasConstraints = !!model.constraints;
      const handle = new Ctor(
        JSON.stringify({ nodeCount: model.nodeCount, hasConstraints }),
        model.nodeIds,
        model.coords
      );
      try {
        if (model.constraints) {
          handle.setConstraints(JSON.stringify(model.constraints));
        }
        for (const b of model.blocks) {
          handle.addBlock(
            b.vtkCellType === undefined ? -1 : b.vtkCellType,
            b.count,
            b.stride,
            b.connectivity
          );
        }
        const walkParts = (parts: SubModelPart[]): void => {
          for (const p of parts) {
            handle.addPart(p.nodeIds);
            walkParts(p.children);
          }
        };
        walkParts(model.subModelParts);
        for (const f of model.fields) {
          if (f.kind !== "Nodal") continue;
          handle.addField(
            f.components,
            f.ids,
            f.values,
            f.fixed !== undefined,
            f.fixed ?? new Uint8Array(0)
          );
        }
        handle.finish();
        const report = JSON.parse(handle.resultJson()) as {
          blockConverted: boolean[];
          linearTypes: number[];
          blockCorners: number[];
          convertedCells: number;
          droppedConstraints: number;
          hasConstraintsOut: boolean;
          orphanEarly: boolean;
          removedNodes: number;
          bounds: {
            min: [number, number, number];
            max: [number, number, number];
          } | null;
        };
        const skippedBlocks: string[] = [];
        const blocks: EntityBlock[] = model.blocks.map((b, i) => {
          if (!report.blockConverted[i]) {
            skippedBlocks.push(b.name);
            return b;
          }
          return {
            kind: b.kind,
            name: renameLinearBlockName(b.name, report.blockCorners[i]),
            vtkCellType: report.linearTypes[i],
            count: b.count,
            stride: report.blockCorners[i],
            entityIds: b.entityIds,
            propertyIds: b.propertyIds,
            connectivity: handle.blockConnectivity(i),
          };
        });
        const constraintsOut = report.hasConstraintsOut
          ? (JSON.parse(handle.constraintsJson()) as ConstraintBlock[])
          : undefined;
        let constraintsFinal: ConstraintBlock[] | undefined = model.constraints;
        let subModelParts = model.subModelParts;
        if (model.constraints) {
          constraintsFinal = constraintsOut;
          if (report.droppedConstraints > 0) {
            subModelParts = pruneSubModelPartConstraints(
              subModelParts,
              new Set(definedConstraintIds(constraintsFinal))
            ).parts;
          }
        }
        if (report.orphanEarly) {
          const outModel: MdpaModel = { ...model, blocks };
          if (model.constraints) {
            outModel.constraints = constraintsFinal;
            if (report.droppedConstraints > 0) {
              outModel.subModelParts = subModelParts;
            }
          }
          return {
            model: outModel,
            convertedCells: report.convertedCells,
            removedNodes: 0,
            skippedBlocks,
            droppedConstraints: report.droppedConstraints,
          };
        }
        const fields: FieldData[] = [];
        let nodalIndex = 0;
        for (const f of model.fields) {
          if (f.kind !== "Nodal") {
            fields.push(f);
            continue;
          }
          const j = nodalIndex++;
          const ids = handle.fieldIds(j);
          const values = handle.fieldValues(j);
          const fixed = f.fixed !== undefined ? handle.fieldFixed(j) : undefined;
          fields.push(
            carryFieldMeta(f, {
              kind: f.kind,
              variable: f.variable,
              components: f.components,
              ids,
              values,
              fixed,
            })
          );
        }
        const nodeIds = handle.nodeIds();
        const outModel: MdpaModel = {
          nodeCount: nodeIds.length,
          nodeIds,
          coords: handle.coords(),
          blocks,
          subModelParts,
          meta: model.meta,
          properties: model.properties,
          globals: model.globals,
          constraints: constraintsFinal,
          fields,
          diagnostics: [],
          is3D: model.is3D,
          bounds: report.bounds!,
        };
        return {
          model: outModel,
          convertedCells: report.convertedCells,
          removedNodes: report.removedNodes,
          skippedBlocks,
          droppedConstraints: report.droppedConstraints,
        };
      } finally {
        try {
          handle.free();
        } catch {
          /* a trapped handle stays borrowed */
        }
      }
    },
  };
}

/** Coordinate transforms on a `WasmTransformCoords` handle (roadmap item 87 follow-up). */
export function transformCoordsKernel(
  Ctor: TransformCoordsCtor
): TransformCoordsKernel {
  const run = (
    model: MdpaModel,
    kind: number,
    params: number[],
    axis: number,
    nodeIds?: ReadonlySet<number>
  ): MdpaModel => {
    const hasSelection = nodeIds !== undefined;
    const selectedIds = hasSelection
      ? Int32Array.from(nodeIds)
      : new Int32Array(0);
    const handle = new Ctor(
      JSON.stringify({ nodeCount: model.nodeCount, kind, axis, hasSelection }),
      model.nodeIds,
      model.coords,
      selectedIds,
      Float64Array.from(params)
    );
    try {
      handle.finish();
      return {
        ...model,
        coords: handle.coords(),
        diagnostics: [],
        bounds: {
          min: Array.from(handle.boundsMin()) as [number, number, number],
          max: Array.from(handle.boundsMax()) as [number, number, number],
        },
      };
    } finally {
      try {
        handle.free();
      } catch {
        /* a trapped handle stays borrowed */
      }
    }
  };
  return {
    scaleCoords(model, sx, sy, sz, nodeIds) {
      return run(model, 0, [sx, sy, sz], 0, nodeIds);
    },
    translateCoords(model, dx, dy, dz, nodeIds) {
      return run(model, 1, [dx, dy, dz], 0, nodeIds);
    },
    rotateCoords(model, axis: CoordsAxis, angleDeg, cx, cy, cz, nodeIds) {
      const a = (angleDeg * Math.PI) / 180;
      const c = Math.cos(a);
      const s = Math.sin(a);
      const axisIndex = axis === "x" ? 0 : axis === "y" ? 1 : 2;
      return run(model, 2, [c, s, cx, cy, cz], axisIndex, nodeIds);
    },
  };
}

interface MergeFieldSpec {
  meta: FieldData;
  merged: boolean;
  sourceNew: boolean;
}

function mergeMeshKindIndex(kind: EntityKind): number {
  return kind === "Elements" ? 0 : kind === "Conditions" ? 1 : 2;
}

function mergeMeshMaxPartConstraintId(parts: SubModelPart[]): number {
  let max = 0;
  for (const p of parts) {
    for (const id of p.constraintIds) if (id > max) max = id;
    const child = mergeMeshMaxPartConstraintId(p.children);
    if (child > max) max = child;
  }
  return max;
}

function mergeMeshCountConstraintIds(parts: SubModelPart[]): number {
  let n = 0;
  for (const p of parts) {
    n += p.constraintIds.length + mergeMeshCountConstraintIds(p.children);
  }
  return n;
}

function mergeMeshUniquePath(taken: Set<string>, base: string): string {
  if (!taken.has(base)) {
    taken.add(base);
    return base;
  }
  for (let n = 2; ; n++) {
    const candidate = `${base}_${n}`;
    if (!taken.has(candidate)) {
      taken.add(candidate);
      return candidate;
    }
  }
}

function mergeMeshUniqueFieldName(
  fields: MergeFieldSpec[],
  kind: FieldData["kind"],
  base: string
): string {
  const taken = new Set<string>();
  for (const f of fields) if (f.meta.kind === kind) taken.add(f.meta.variable);
  if (!taken.has(base)) return base;
  for (let n = 2; ; n++) {
    const candidate = `${base}_${n}`;
    if (!taken.has(candidate)) return candidate;
  }
}

function mergeMeshStripWrapperPrefix(
  part: SubModelPart,
  wrapperName: string
): SubModelPart {
  const prefix = `${wrapperName}.`;
  if (!part.name.startsWith(prefix) || part.name.length === prefix.length) {
    return part;
  }
  return { ...part, name: part.name.slice(prefix.length) };
}

function mergeMeshIsEmpty(model: MdpaModel): boolean {
  return model.nodeCount === 0 && model.blocks.every((b) => b.count === 0);
}

function mergeMeshGlobals(
  base: MdpaModel,
  usable: MergeSource[],
  diagnostics: MdpaDiagnostic[]
): Record<string, GlobalSpec> | undefined {
  const out: Record<string, GlobalSpec> = { ...(base.globals ?? {}) };
  let any = Object.keys(out).length > 0;
  for (const s of usable) {
    for (const [name, spec] of Object.entries(s.model.globals ?? {})) {
      const kept = out[name];
      if (!kept) {
        out[name] = spec;
        any = true;
        continue;
      }
      if (
        kept.variable !== spec.variable ||
        kept.kind !== spec.kind ||
        kept.reduction !== spec.reduction
      ) {
        diagnostics.push({
          line: 0,
          message:
            `Global "${name}" from "${s.name}" was skipped: the base mesh already ` +
            `defines it differently (kept the base definition).`,
        });
      }
    }
  }
  return any ? out : undefined;
}

/** No-weld multi-mesh merge on a `WasmMergeMesh` handle (roadmap item 87 follow-up). */
export function mergeMeshKernel(Ctor: MergeMeshCtor): MergeMeshKernel {
  return {
    mergeManyModels(
      base: MdpaModel,
      sources: MergeSource[],
      params: MergeMeshParams
    ): MergeManyResult {
      const usable = sources.filter((s) => !mergeMeshIsEmpty(s.model));
      const skipped = sources.length - usable.length;
      const baseDiagnostics = [...base.diagnostics];
      if (usable.length === 0) {
        return {
          model: base,
          addedNodes: 0,
          addedCells: 0,
          welded: 0,
          wrapperPaths: [],
          skipped,
          diagnostics: baseDiagnostics,
        };
      }
      const diagnostics: MdpaDiagnostic[] = [...baseDiagnostics];
      for (const s of usable) {
        for (const d of s.model.diagnostics) {
          diagnostics.push({ ...d, message: `[${s.name}] ${d.message}` });
        }
      }
      const handle = new Ctor(base.nodeIds, base.coords);
      try {
        for (const b of base.blocks) {
          handle.addBaseBlock(mergeMeshKindIndex(b.kind), b.entityIds);
        }
        const fieldSpecs: MergeFieldSpec[] = [];
        for (const f of base.fields) {
          handle.addBaseField(
            f.ids,
            f.values,
            f.fixed !== undefined,
            f.fixed ?? new Uint8Array(0)
          );
          fieldSpecs.push({ meta: f, merged: false, sourceNew: false });
        }
        const accBlocks: EntityBlock[] = [...base.blocks];
        const accConstraints: ConstraintBlock[] = [...(base.constraints ?? [])];
        const accProperties: PropertySet[] = [...(base.properties ?? [])];
        let accIs3D = base.is3D;
        const basePartConstraintMax = mergeMeshMaxPartConstraintId(base.subModelParts);

        const taken = new Set(base.subModelParts.map((p) => p.path));
        const grouped = params.name !== undefined && usable.length > 1;
        const groupPath = grouped
          ? mergeMeshUniquePath(taken, params.name as string)
          : "";
        const childTaken = grouped ? new Set<string>() : taken;
        const wrappers: SubModelPart[] = [];
        if (grouped) handle.enableGroupUnion(true);

        for (const source of usable) {
          const other = source.model;
          const offConstraint = Math.max(
            basePartConstraintMax,
            maxDefinedConstraintId(accConstraints)
          );
          const desired =
            usable.length === 1 && params.name !== undefined
              ? params.name
              : source.name;
          const wrapperName = mergeMeshUniquePath(childTaken, desired);

          const propMap = new Map<number, number>();
          {
            const propTaken = new Set(accProperties.map((s) => s.id));
            let propMax = 0;
            for (const s of accProperties) if (s.id > propMax) propMax = s.id;
            for (const set of other.properties ?? []) {
              let id = set.id;
              if (propTaken.has(id)) id = ++propMax;
              else if (id > propMax) propMax = id;
              propMap.set(set.id, id);
              propTaken.add(id);
              accProperties.push({ id, variables: set.variables, tables: set.tables });
            }
          }

          handle.beginSource(other.nodeIds, other.coords);
          const offNode = handle.sourceNodeOffset();
          accIs3D = accIs3D || other.is3D;
          handle.setPropertyMap(
            Int32Array.from(propMap.keys()),
            Int32Array.from(propMap.values())
          );

          for (const b of other.blocks) {
            handle.addSourceBlock(
              mergeMeshKindIndex(b.kind),
              b.entityIds,
              b.connectivity,
              !!b.propertyIds,
              b.propertyIds ?? new Int32Array(0)
            );
            const entityIds = handle.lastBlockEntityIds();
            const connectivity = handle.lastBlockConnectivity();
            accBlocks.push({
              ...b,
              entityIds,
              connectivity,
              ...(b.propertyIds
                ? { propertyIds: handle.lastBlockPropertyIds() }
                : {}),
            });
          }
          const unmappedPropIds = Array.from(handle.sourceUnmappedPropertyIds());

          for (const f of other.fields) {
            const kind = f.kind === "Nodal" ? 0 : f.kind === "Elemental" ? 1 : 2;
            const idx = fieldSpecs.findIndex(
              (s) => s.meta.kind === f.kind && s.meta.variable === f.variable
            );
            if (idx < 0) {
              handle.addSourceField(
                kind,
                f.ids,
                f.values,
                f.fixed !== undefined,
                f.fixed ?? new Uint8Array(0),
                -1
              );
              fieldSpecs.push({ meta: { ...f }, merged: false, sourceNew: true });
              continue;
            }
            const existingSpec = fieldSpecs[idx];
            const existingMeta = existingSpec.meta;
            if (existingMeta.components !== f.components) {
              const renamed = mergeMeshUniqueFieldName(
                fieldSpecs,
                f.kind,
                f.variable
              );
              diagnostics.push({
                line: 0,
                message:
                  `Field "${f.variable}" from "${source.name}" has inconsistent component counts ` +
                  `(${existingMeta.components} vs ${f.components}); renamed the imported field to "${renamed}".`,
              });
              handle.addSourceField(
                kind,
                f.ids,
                f.values,
                f.fixed !== undefined,
                f.fixed ?? new Uint8Array(0),
                -1
              );
              fieldSpecs.push({
                meta: { ...f, variable: renamed },
                merged: false,
                sourceNew: true,
              });
              continue;
            }
            const dimCheck = checkCompatible(existingMeta, f);
            if (dimCheck.status === "mismatch") {
              const renamed = mergeMeshUniqueFieldName(
                fieldSpecs,
                f.kind,
                f.variable
              );
              diagnostics.push({
                line: 0,
                message:
                  `Field "${f.variable}" from "${source.name}" has different dimensions ` +
                  `([${dimCheck.a}] vs [${dimCheck.b}]); renamed the imported field to "${renamed}".`,
              });
              handle.addSourceField(
                kind,
                f.ids,
                f.values,
                f.fixed !== undefined,
                f.fixed ?? new Uint8Array(0),
                -1
              );
              fieldSpecs.push({
                meta: { ...f, variable: renamed },
                merged: false,
                sourceNew: true,
              });
              continue;
            }
            handle.addSourceField(
              kind,
              f.ids,
              f.values,
              f.fixed !== undefined,
              f.fixed ?? new Uint8Array(0),
              idx
            );
            if (!(existingMeta.dimensions && f.dimensions)) {
              const nextMeta = { ...existingMeta };
              delete nextMeta.dimensions;
              existingSpec.meta = nextMeta;
            }
            existingSpec.merged = true;
          }

          const incomingConstraints = other.constraints
            ? offsetConstraints(other.constraints, offConstraint, offNode)
            : [];
          accConstraints.push(...incomingConstraints);
          const incomingConstraintIds = Int32Array.from(
            definedConstraintIds(incomingConstraints)
          );
          if (grouped) handle.addGroupConstraintIds(incomingConstraintIds);

          const offsetPartTree = (part: SubModelPart): SubModelPart => {
            handle.offsetPart(
              part.nodeIds,
              part.elementIds,
              part.conditionIds,
              part.geometryIds,
              part.constraintIds,
              offConstraint
            );
            const nodeIds = handle.lastPartNodeIds();
            const elementIds = handle.lastPartElementIds();
            const conditionIds = handle.lastPartConditionIds();
            const geometryIds = handle.lastPartGeometryIds();
            const constraintIds = handle.lastPartConstraintIds();
            const children = part.children.map(offsetPartTree);
            return {
              ...part,
              nodeIds,
              elementIds,
              conditionIds,
              geometryIds,
              constraintIds,
              children,
            };
          };
          const childParts = other.subModelParts.map((p) => {
            const stripped = mergeMeshStripWrapperPrefix(p, wrapperName);
            return rebasePaths(offsetPartTree(stripped), wrapperName);
          });
          const wrapper: SubModelPart = {
            name: wrapperName,
            path: wrapperName,
            nodeIds: handle.sourceNodeIds(),
            elementIds: handle.sourceKindIds(0),
            conditionIds: handle.sourceKindIds(1),
            geometryIds: handle.sourceKindIds(2),
            constraintIds: incomingConstraintIds,
            children: childParts,
          };
          wrappers.push(grouped ? rebasePaths(wrapper, groupPath) : wrapper);

          const droppedMeta = other.meta.filter((m) =>
            /^(ModelPartData|Table)/i.test(m.label)
          );
          if (droppedMeta.length > 0) {
            diagnostics.push({
              line: 0,
              message:
                `${droppedMeta.length} ModelPartData / Table block(s) from "${source.name}" ` +
                `were not merged — the writer copies the base file's ModelPartData/Table verbatim.`,
            });
          }
          const rebased: string[] = [];
          for (const [from, to] of propMap) {
            if (from !== to) rebased.push(`${from}→${to}`);
          }
          if (rebased.length > 0) {
            const shown =
              rebased.slice(0, 8).join(", ") +
              (rebased.length > 8 ? ", …" : "");
            diagnostics.push({
              line: 0,
              message:
                `${rebased.length} Properties set(s) from "${source.name}" were merged with ` +
                `rebased id(s) (${shown}) to avoid colliding with the base mesh's Properties.`,
            });
          }
          if (unmappedPropIds.length > 0) {
            const shown =
              unmappedPropIds.slice(0, 8).join(", ") +
              (unmappedPropIds.length > 8 ? ", …" : "");
            diagnostics.push({
              line: 0,
              message:
                `Cells merged from "${source.name}" keep property id(s) ${shown}, which now resolve ` +
                `against the base mesh's Properties.`,
            });
          }
          const rawRows = countConstraints(other.constraints).raw;
          if (rawRows > 0) {
            diagnostics.push({
              line: 0,
              message:
                `${rawRows} constraint row(s) from "${source.name}" could not be parsed, so their node ` +
                `ids were not offset and now resolve against the base mesh's nodes.`,
            });
          }
          const listedOnly = other.constraints
            ? 0
            : mergeMeshCountConstraintIds(other.subModelParts);
          if (listedOnly > 0) {
            diagnostics.push({
              line: 0,
              message:
                `${listedOnly} SubModelPart constraint id(s) from "${source.name}" were offset, but the ` +
                `file defines no Constraints block for them.`,
            });
          }
        }

        let subModelParts: SubModelPart[];
        if (grouped) {
          subModelParts = [
            ...base.subModelParts,
            {
              name: params.name as string,
              path: groupPath,
              nodeIds: handle.groupNodeIds(),
              elementIds: handle.groupKindIds(0),
              conditionIds: handle.groupKindIds(1),
              geometryIds: handle.groupKindIds(2),
              constraintIds: handle.groupConstraintIds(),
              children: wrappers,
            },
          ];
        } else {
          subModelParts = [...base.subModelParts, ...wrappers];
        }
        const wrapperPaths = wrappers.map((w) => w.path);

        handle.finish();
        const nodeIds = handle.nodeIds();
        const coords = handle.coords();
        const bounds = {
          min: Array.from(handle.boundsMin()) as [number, number, number],
          max: Array.from(handle.boundsMax()) as [number, number, number],
        };
        const fields: FieldData[] = fieldSpecs.map((spec, slot) => {
          if (!spec.sourceNew && !spec.merged) return spec.meta;
          if (!spec.merged) {
            return { ...spec.meta, ids: handle.fieldIds(slot) };
          }
          const fixed = handle.fieldHasFixed(slot)
            ? handle.fieldFixed(slot)
            : undefined;
          return {
            ...spec.meta,
            ids: handle.fieldIds(slot),
            values: handle.fieldValues(slot),
            fixed,
          };
        });
        const globals = mergeMeshGlobals(base, usable, diagnostics);
        const addedNodes = usable.reduce((n, s) => n + s.model.nodeCount, 0);
        const addedCells = usable.reduce(
          (n, s) =>
            n + s.model.blocks.reduce((c, b) => c + b.count, 0),
          0
        );
        const merged: MdpaModel = {
          nodeCount: nodeIds.length,
          nodeIds,
          coords,
          blocks: accBlocks,
          subModelParts,
          meta: base.meta,
          properties: accProperties.length > 0 ? accProperties : undefined,
          constraints: accConstraints.length > 0 ? accConstraints : undefined,
          globals,
          fields,
          diagnostics,
          is3D: accIs3D,
          bounds,
        };
        return {
          model: merged,
          addedNodes,
          addedCells,
          welded: 0,
          wrapperPaths,
          skipped,
          diagnostics,
        };
      } finally {
        try {
          handle.free();
        } catch {
          /* a trapped handle stays borrowed */
        }
      }
    },
  };
}

const remeshStageEdgeSizes = new WeakMap<Staged, Float64Array>();

/** MMG staging + local-edge-size core on a `WasmRemeshStage` handle (roadmap item 87 follow-up). */
export function remeshStageKernel(Ctor: RemeshStageCtor): RemeshStageKernel {
  return {
    stageModel(
      model: MdpaModel,
      choice: MmgModuleChoice,
      refBase = 1
    ): Staged | string {
      const dx = model.bounds.max[0] - model.bounds.min[0];
      const dy = model.bounds.max[1] - model.bounds.min[1];
      const dz = model.bounds.max[2] - model.bounds.min[2];
      const handle = new Ctor(
        JSON.stringify({
          choice: choice ?? "auto",
          refBase,
          nodeCount: model.nodeCount,
        }),
        model.nodeIds,
        model.coords,
        Math.hypot(dx, dy, dz)
      );
      try {
        const walk = (parts: SubModelPart[]): void => {
          for (const p of parts) {
            handle.addPart(p.path, p.elementIds, p.conditionIds, p.geometryIds);
            walk(p.children);
          }
        };
        walk(model.subModelParts);
        for (const b of model.blocks) {
          const kind =
            b.kind === "Elements" ? 0 : b.kind === "Conditions" ? 1 : 2;
          handle.addBlock(
            kind,
            b.name,
            b.vtkCellType === undefined ? -1 : b.vtkCellType,
            b.count,
            b.stride,
            b.entityIds,
            b.connectivity
          );
        }
        handle.finish();
        const report = JSON.parse(handle.resultJson()) as {
          error?: string | null;
          warnings?: string[];
          kind?: MmgKind;
          np?: number;
          maxRef?: number;
          z0?: number;
          refs?: { ref: number; blockIndex: number; smpPaths: string[] }[];
        };
        if (typeof report.error === "string") return report.error;
        const refInfo = new Map<number, RefInfo>();
        for (const r of report.refs ?? []) {
          refInfo.set(r.ref, {
            block: model.blocks[r.blockIndex],
            smpPaths: r.smpPaths,
          });
        }
        const cats: Record<Cat, StagedCat> = {
          tets: { conn: handle.catConn(0), refs: handle.catRefs(0) },
          tris: { conn: handle.catConn(1), refs: handle.catRefs(1) },
          quads: { conn: handle.catConn(2), refs: handle.catRefs(2) },
          edges: { conn: handle.catConn(3), refs: handle.catRefs(3) },
          prisms: { conn: handle.catConn(4), refs: handle.catRefs(4) },
        };
        const staged: Staged = {
          kind: report.kind as MmgKind,
          np: report.np ?? 0,
          coords: handle.coords(),
          origIds: handle.origIds(),
          cats,
          refInfo,
          maxRef: report.maxRef ?? 0,
          z0: report.z0 ?? 0,
          warnings: report.warnings ?? [],
        };
        remeshStageEdgeSizes.set(staged, handle.edgeSizes());
        return staged;
      } finally {
        try {
          handle.free();
        } catch {
          /* a trapped handle stays borrowed */
        }
      }
    },
    localEdgeSizes(s: Staged): Float64Array {
      const cached = remeshStageEdgeSizes.get(s);
      if (!cached) {
        throw new Error("remesh stage edge-size cache miss");
      }
      return cached.slice();
    },
  };
}

/** MMG harvest regrouping on a `WasmRemeshRebuild` handle (roadmap item 87 follow-up). */
export function remeshRebuildKernel(
  Ctor: RemeshRebuildCtor
): RemeshRebuildKernel {
  return {
    rebuildModel(
      model: MdpaModel,
      staged: Staged,
      harvest: Harvest,
      isoref?: number,
      sides?: Map<number, SideInfo>
    ): { model: MdpaModel; counts: Record<Cat, number> } {
      const blockIndex = new Map<EntityBlock, number>();
      model.blocks.forEach((b, i) => {
        if (!blockIndex.has(b)) blockIndex.set(b, i);
      });
      const blockIndexOf = (b: EntityBlock): number =>
        blockIndex.get(b) ?? model.blocks.indexOf(b);
      const partPaths: string[] = [];
      const pathSet = new Set<string>();
      const addPath = (p: string): void => {
        if (!pathSet.has(p)) {
          pathSet.add(p);
          partPaths.push(p);
        }
      };
      const walkPaths = (parts: SubModelPart[]): void => {
        for (const p of parts) {
          addPath(p.path);
          walkPaths(p.children);
        }
      };
      walkPaths(model.subModelParts);
      const refs: {
        ref: number;
        blockIndex: number;
        smpPaths: string[];
      }[] = [];
      for (const [ref, info] of staged.refInfo) {
        for (const p of info.smpPaths) addPath(p);
        refs.push({
          ref,
          blockIndex: blockIndexOf(info.block),
          smpPaths: info.smpPaths,
        });
      }
      const sideEntries: {
        ref: number;
        side: number;
        blockIndex: number;
        smpPaths: string[];
      }[] = [];
      if (sides) {
        for (const [ref, side] of sides) {
          for (const p of side.info.smpPaths) addPath(p);
          sideEntries.push({
            ref,
            side: side.side === "Inside" ? 0 : 1,
            blockIndex: blockIndexOf(side.info.block),
            smpPaths: side.info.smpPaths,
          });
        }
      }
      const meta = {
        np: harvest.np,
        stagedKind: staged.kind,
        isoref: isoref === undefined ? null : isoref,
        blocks: model.blocks.map((b) => ({
          kind: b.kind,
          name: b.name,
          vtkType: b.vtkCellType === undefined ? -1 : b.vtkCellType,
        })),
        partPaths,
        survivorTopPaths: model.subModelParts.map((p) => p.path),
        refs,
        sides: sideEntries,
      };
      const handle = new Ctor(JSON.stringify(meta));
      try {
        const catIndex: Record<Cat, number> = {
          tets: 0,
          tris: 1,
          quads: 2,
          edges: 3,
          prisms: 4,
        };
        for (const cat of Object.keys(catIndex) as Cat[]) {
          const data = harvest.cats[cat];
          if (data) {
            handle.addHarvestCat(catIndex[cat], data.conn, data.refs);
          }
        }
        handle.finish();
        const report = JSON.parse(handle.resultJson()) as {
          blocks: {
            kind: EntityKind;
            name: string;
            vtkCellType: number;
            stride: number;
          }[];
          counts: Record<Cat, number>;
          mmgParts: { name: string; path: string }[];
        };
        const blocks: EntityBlock[] = report.blocks.map((b, i) => {
          const entityIds = handle.blockEntityIds(i);
          const connectivity = handle.blockConnectivity(i);
          return {
            kind: b.kind,
            name: b.name,
            vtkCellType: b.vtkCellType,
            count: entityIds.length,
            stride: b.stride,
            entityIds,
            connectivity,
          };
        });
        const pathIndex = new Map<string, number>();
        partPaths.forEach((p, i) => pathIndex.set(p, i));
        const partData = (path: string) => {
          const idx = pathIndex.get(path);
          if (idx === undefined) {
            return {
              nodeIds: new Int32Array(0),
              elementIds: new Int32Array(0),
              conditionIds: new Int32Array(0),
              geometryIds: new Int32Array(0),
            };
          }
          return {
            nodeIds: handle.partNodeIds(idx),
            elementIds: handle.partElementIds(idx),
            conditionIds: handle.partConditionIds(idx),
            geometryIds: handle.partGeometryIds(idx),
          };
        };
        const rebuildParts = (parts: SubModelPart[]): SubModelPart[] =>
          parts.map((part) => {
            const children = rebuildParts(part.children);
            const data = partData(part.path);
            return {
              name: part.name,
              path: part.path,
              nodeIds: data.nodeIds,
              elementIds: data.elementIds,
              conditionIds: data.conditionIds,
              geometryIds: data.geometryIds,
              constraintIds: new Int32Array(0),
              children,
            };
          });
        const survivors = rebuildParts(model.subModelParts);
        const mmgParts: SubModelPart[] = report.mmgParts.map((p, i) => ({
          name: p.name,
          path: p.path,
          nodeIds: handle.mmgPartNodeIds(i),
          elementIds: handle.mmgPartElementIds(i),
          conditionIds: handle.mmgPartConditionIds(i),
          geometryIds: handle.mmgPartGeometryIds(i),
          constraintIds: new Int32Array(0),
          children: [],
        }));
        const coords = new Float32Array(harvest.np * 3);
        coords.set(harvest.coords.subarray(0, harvest.np * 3));
        const rebuilt = finalizeModel({
          nodeCount: harvest.np,
          coords,
          blocks,
          fields: [],
          globals: model.globals,
          diagnostics: [],
          subModelParts: [...survivors, ...mmgParts],
        });
        return { model: rebuilt, counts: report.counts };
      } finally {
        try {
          handle.free();
        } catch {
          /* a trapped handle stays borrowed */
        }
      }
    },
  };
}

/** Vector/tensor field frame transformation on a `WasmTransformField` handle (roadmap item 87 follow-up). */
export function transformFieldKernel(Ctor: TransformFieldCtor): TransformFieldKernel {
  return {
    transform(model, field, params: TransformFieldParams, resolved) {
      const kind = field.kind === "Nodal" ? 0 : field.kind === "Elemental" ? 1 : 2;
      const layout = resolved.layout;
      let layoutKind = 0;
      let layoutName = "";
      let indices = [-1, -1, -1, -1, -1, -1];
      if (layout === "full3x3") {
        layoutKind = 1;
        layoutName = layout;
        indices = [0, 4, 8, 1, 5, 2];
      } else if (layout === "full2x2") {
        layoutKind = 2;
        layoutName = layout;
        indices = [0, 3, -1, 1, -1, -1];
      } else if (layout !== undefined && typeof layout === "object") {
        const ix = layoutIndices(layout);
        indices = [
          ix.xx ?? -1,
          ix.yy ?? -1,
          ix.zz ?? -1,
          ix.xy ?? -1,
          ix.yz ?? -1,
          ix.xz ?? -1,
        ];
      }
      const frame =
        params.frame.type === "cartesian"
          ? {
              type: 0,
              basis: resolved.fixedBasis
                ? [
                    resolved.fixedBasis[0][0], resolved.fixedBasis[0][1], resolved.fixedBasis[0][2],
                    resolved.fixedBasis[1][0], resolved.fixedBasis[1][1], resolved.fixedBasis[1][2],
                    resolved.fixedBasis[2][0], resolved.fixedBasis[2][1], resolved.fixedBasis[2][2],
                  ]
                : [1, 0, 0, 0, 1, 0, 0, 0, 1],
            }
          : {
              type: 1,
              axis: params.frame.axis ?? [0, 0, 1],
              origin: params.frame.origin ?? [0, 0, 0],
              reference: params.frame.reference ?? null,
            };
      const meta = {
        components: field.components,
        outComponents: resolved.outComponents,
        isTensor: resolved.isTensor,
        shear: resolved.shear === "engineering" ? 0.5 : 1.0,
        kind,
        layoutKind,
        layoutName,
        indices,
        frame,
      };
      const handle = new Ctor(
        JSON.stringify(meta),
        model.nodeIds.subarray(0, model.nodeCount),
        model.coords.subarray(0, model.nodeCount * 3)
      );
      try {
        handle.setField(field.ids, field.values);
        if (params.frame.type === "cylindrical" && kind !== 0) {
          for (const b of model.blocks) {
            const blockKind =
              b.kind === "Elements" ? 0 : b.kind === "Conditions" ? 1 : 2;
            handle.addBlock(
              blockKind,
              b.count,
              b.stride,
              b.entityIds,
              b.connectivity
            );
          }
        }
        handle.finish();
        const report = JSON.parse(handle.resultJson()) as {
          problem: string | null;
          transformed: number;
          gaps: number;
        };
        if (typeof report.problem === "string") {
          return {
            values: new Float64Array(0),
            transformed: 0,
            gaps: 0,
            problem: report.problem,
          };
        }
        return {
          values: handle.values(),
          transformed: report.transformed,
          gaps: report.gaps,
        };
      } finally {
        try {
          handle.free();
        } catch {
          /* a trapped handle stays borrowed */
        }
      }
    },
  };
}

/** Nodal displacement + bounds pass on a `WasmApplyDisplacement` handle (roadmap item 87 follow-up). */
export function applyDisplacementKernel(
  Ctor: ApplyDisplacementCtor
): ApplyDisplacementKernel {
  return {
    displace(model, field, scale) {
      const handle = new Ctor(
        JSON.stringify({
          nodeCount: model.nodeCount,
          components: field.components,
        }),
        model.nodeIds,
        model.coords,
        field.ids,
        field.values,
        scale
      );
      try {
        handle.finish();
        const report = JSON.parse(handle.resultJson()) as {
          missingCount: number;
          firstMissing: number[];
        };
        return {
          coords: handle.coords(),
          bounds: {
            min: Array.from(handle.boundsMin()) as [number, number, number],
            max: Array.from(handle.boundsMax()) as [number, number, number],
          },
          missingCount: report.missingCount,
          firstMissing: report.firstMissing,
        };
      } finally {
        try {
          handle.free();
        } catch {
          /* a trapped handle stays borrowed */
        }
      }
    },
  };
}

/** Cell inversion/fold detection on a `WasmCellInversion` handle (roadmap item 87 follow-up). */
export function cellInversionKernel(Ctor: CellInversionCtor): CellInversionKernel {
  return {
    invertedCells(before, after, limit) {
      const handle = new Ctor(
        JSON.stringify({
          beforeNodeCount: before.nodeCount,
          afterNodeCount: after.nodeCount,
        }),
        before.nodeIds.subarray(0, before.nodeCount),
        before.coords.subarray(0, before.nodeCount * 3),
        after.coords.subarray(0, after.nodeCount * 3),
        limit
      );
      try {
        for (const b of before.blocks) {
          handle.addBlock(
            b.kind,
            b.vtkCellType === undefined ? -1 : b.vtkCellType,
            b.count,
            b.stride,
            b.entityIds,
            b.connectivity
          );
        }
        handle.finish();
        return JSON.parse(handle.resultJson()) as InvertedCells;
      } finally {
        try {
          handle.free();
        } catch {
          /* a trapped handle stays borrowed */
        }
      }
    },
  };
}

/** Safety-factor / utilisation stress check on a `WasmLimitCheck` handle (roadmap item 87 follow-up). */
export function limitCheckKernel(Ctor: LimitCheckCtor): LimitCheckKernel {
  return {
    compute(model, field, params: LimitCheckParams, resolved) {
      const kind = field.kind === "Nodal" ? 0 : field.kind === "Elemental" ? 1 : 2;
      let layoutKind = 0;
      let layoutName = "";
      let indices = [-1, -1, -1, -1, -1, -1];
      if (params.layout === "full3x3") {
        layoutKind = 1;
        layoutName = params.layout;
        indices = [0, 4, 8, 1, 5, 2];
      } else if (params.layout === "full2x2") {
        layoutKind = 2;
        layoutName = params.layout;
        indices = [0, 3, -1, 1, -1, -1];
      } else if (typeof params.layout === "object") {
        const ix = layoutIndices(params.layout);
        indices = [
          ix.xx ?? -1,
          ix.yy ?? -1,
          ix.zz ?? -1,
          ix.xy ?? -1,
          ix.yz ?? -1,
          ix.xz ?? -1,
        ];
      }
      const measureCode =
        resolved.measure === "vonMises"
          ? 0
          : resolved.measure === "principalMax"
            ? 1
            : 2;
      const propIds: number[] = [];
      const propAllows: number[] = [];
      for (const [k, v] of Object.entries(params.propertiesAllowables ?? {})) {
        propIds.push(Number(k));
        propAllows.push(v as number);
      }
      const meta = {
        fieldKind: kind,
        components: field.components,
        layoutKind,
        layoutName,
        indices,
        shear: resolved.shear === "engineering" ? 0.5 : 1.0,
        measure: measureCode,
        cap: resolved.cap,
        propIds,
        propAllows,
      };
      const handle = new Ctor(JSON.stringify(meta), field.ids, field.values);
      try {
        const byPath = new Map<string, SubModelPart>();
        const walk = (parts: SubModelPart[]): void => {
          for (const p of parts) {
            byPath.set(p.path, p);
            walk(p.children);
          }
        };
        walk(model.subModelParts);
        const empty = new Int32Array(0);
        for (const [path, allow] of Object.entries(params.allowables ?? {})) {
          const part = byPath.get(path) ?? findSubModelPart(model, path);
          if (!part) continue;
          handle.addSmpAllowable(
            allow as number,
            field.kind === "Nodal" ? part.nodeIds : empty,
            field.kind === "Elemental" ? part.elementIds : empty,
            field.kind === "Conditional" ? part.conditionIds : empty,
            field.kind === "Elemental" ? part.geometryIds : empty
          );
        }
        if (propIds.length > 0) {
          for (const b of model.blocks) {
            if (!b.propertyIds) continue;
            if (
              field.kind === "Elemental" &&
              b.kind !== "Elements" &&
              b.kind !== "Geometries"
            ) {
              continue;
            }
            if (field.kind === "Conditional" && b.kind !== "Conditions") continue;
            const blockKind =
              b.kind === "Elements" ? 0 : b.kind === "Conditions" ? 1 : 2;
            handle.addBlock(
              blockKind,
              b.count,
              b.stride,
              b.entityIds,
              b.connectivity,
              b.propertyIds
            );
          }
        }
        handle.finish();
        const report = JSON.parse(handle.resultJson()) as {
          problem: string | null;
          computed: number;
          capped: number;
          gaps: number;
          exceeding: number;
          minSafetyFactor: number | null;
          maxUtilisation: number | null;
        };
        if (typeof report.problem === "string") {
          return {
            safetyFactors: new Float64Array(0),
            utilisations: new Float64Array(0),
            computed: 0,
            capped: 0,
            gaps: 0,
            exceeding: 0,
            problem: report.problem,
          };
        }
        return {
          safetyFactors: handle.safetyFactors(),
          utilisations: handle.utilisations(),
          computed: report.computed,
          capped: report.capped,
          gaps: report.gaps,
          exceeding: report.exceeding,
          ...(report.minSafetyFactor !== null
            ? { minSafetyFactor: report.minSafetyFactor }
            : {}),
          ...(report.maxUtilisation !== null
            ? { maxUtilisation: report.maxUtilisation }
            : {}),
        };
      } finally {
        try {
          handle.free();
        } catch {
          /* a trapped handle stays borrowed */
        }
      }
    },
  };
}

/** Per-ply composite failure indices on a `WasmPlyFailure` handle (roadmap item 87 follow-up). */
export function plyFailureKernel(Ctor: PlyFailureCtor): PlyFailureKernel {
  return {
    compute(model, field, params: PlyFailureParams, resolved) {
      let layoutKind = 0;
      let indices = [-1, -1, -1, -1, -1, -1];
      if (params.layout === "full3x3") {
        layoutKind = 1;
        indices = [0, 4, 8, 1, 5, 2];
      } else if (params.layout === "full2x2") {
        layoutKind = 2;
        indices = [0, 3, -1, 1, -1, -1];
      } else if (typeof params.layout === "object") {
        const ix = layoutIndices(params.layout);
        indices = [
          ix.xx ?? -1,
          ix.yy ?? -1,
          ix.zz ?? -1,
          ix.xy ?? -1,
          ix.yz ?? -1,
          ix.xz ?? -1,
        ];
      }
      const plies = params.angles.map((angle, k) => {
        const th = (angle * Math.PI) / 180;
        const st = params.strengths[k];
        return {
          c: Math.cos(th),
          s: Math.sin(th),
          Xt: st.Xt,
          Xc: st.Xc,
          Yt: st.Yt,
          Yc: st.Yc,
          S: st.S,
        };
      });
      const meta = {
        components: field.components,
        layoutKind,
        indices,
        shear: resolved.shear === "engineering" ? 0.5 : 1.0,
        rowCount: field.ids.length,
        plies,
      };
      const handle = new Ctor(JSON.stringify(meta), field.values);
      try {
        handle.finish();
        return {
          max: params.angles.map((_, k) => handle.maxValues(k)),
          tw: params.angles.map((_, k) => handle.twaiwuValues(k)),
          rf: params.angles.map((_, k) => handle.reserveValues(k)),
        };
      } finally {
        try {
          handle.free();
        } catch {
          /* a trapped handle stays borrowed */
        }
      }
    },
  };
}

/** Field conditioning (clamp/normalize/standardize) on a `WasmConditionField` handle (roadmap item 87 follow-up). */
export function conditionFieldKernel(Ctor: ConditionFieldCtor): ConditionFieldKernel {
  return {
    compute(field, params, resolved) {
      const meta = {
        rows: resolved.rows,
        components: resolved.c,
        mode: params.mode === "clamp" ? 0 : params.mode === "normalize" ? 1 : 2,
        lo: resolved.lo,
        hi: resolved.hi,
        asMagnitude: resolved.asMagnitude,
        nanPolicy: resolved.policy === "ignore" ? 0 : resolved.policy === "replace" ? 1 : 2,
        nanReplacement: resolved.repl,
      };
      const handle = new Ctor(JSON.stringify(meta), field.values);
      try {
        const report = JSON.parse(handle.reportJson()) as {
          failIndex: number | null;
          notes: string[];
        };
        if (report.failIndex !== null) {
          return {
            values: new Float64Array(0),
            stats: [],
            notes: [],
            failIndex: report.failIndex,
          };
        }
        const flat = handle.statsValues();
        const stats: { min: number; max: number; mean: number; std: number }[] = [];
        for (let i = 0; i + 3 < flat.length; i += 4) {
          stats.push({ min: flat[i], max: flat[i + 1], mean: flat[i + 2], std: flat[i + 3] });
        }
        return {
          values: handle.conditionedValues(),
          stats,
          notes: report.notes,
        };
      } finally {
        try {
          handle.free();
        } catch {
          /* a trapped handle stays borrowed */
        }
      }
    },
  };
}

/** Field histogram binning on a `WasmFieldHistogram` handle (roadmap item 87 follow-up). */
export function fieldHistogramKernel(Ctor: FieldHistogramCtor): FieldHistogramKernel {
  return {
    compute(field, component, nBins) {
      const meta = JSON.stringify({
        rows: field.ids.length,
        components: field.components,
        component: typeof component === "number" ? String(component) : "mag",
        nBins,
      });
      const handle = new Ctor(meta, field.values);
      try {
        const report = JSON.parse(handle.resultJson()) as {
          min: number;
          max: number;
          total: number;
          gaps: number;
        };
        return {
          edges: Array.from(handle.edges()),
          counts: Array.from(handle.counts()),
          min: report.min,
          max: report.max,
          total: report.total,
          gaps: report.gaps,
        };
      } finally {
        try {
          handle.free();
        } catch {
          /* a trapped handle stays borrowed */
        }
      }
    },
  };
}

/** Load-case geometry hash plus target combination/envelope kernels (roadmap item 87 follow-up). */
export function loadCaseCombineKernel(
  hashFn: MeshGeometryHashFn,
  TargetCtor: LoadCaseTargetCtor
): LoadCaseCombineKernel {
  return {
    geometryHash(nodeCount, nodeIds, coords) {
      return hashFn(nodeCount, nodeIds, coords);
    },
    combineTarget(refIds, components, sources) {
      const meta = JSON.stringify({ operation: 0, components, mode: "" });
      const handle = new TargetCtor(meta, refIds);
      try {
        for (const source of sources) {
          handle.addSource(source.ids, source.values, source.factor);
        }
        handle.finish();
        const report = JSON.parse(handle.resultJson()) as { gaps: number };
        return { values: handle.values(), gaps: report.gaps };
      } finally {
        try {
          handle.free();
        } catch {
          /* a trapped handle stays borrowed */
        }
      }
    },
    envelopeTarget(refIds, components, mode, sources) {
      const meta = JSON.stringify({ operation: 1, components, mode });
      const handle = new TargetCtor(meta, refIds);
      try {
        for (const source of sources) {
          handle.addSource(source.ids, source.values, 1);
        }
        handle.finish();
        const report = JSON.parse(handle.resultJson()) as { gaps: number };
        return {
          values: handle.values(),
          governing: handle.governing(),
          gaps: report.gaps,
        };
      } finally {
        try {
          handle.free();
        } catch {
          /* a trapped handle stays borrowed */
        }
      }
    },
  };
}

/** Streaming temporal field-statistics accumulator on a `WasmTemporalStats` handle (roadmap item 87 follow-up). */
export function temporalStatsKernel(Ctor: TemporalStatsCtor): TemporalStatsKernel {
  return {
    open(component) {
      const meta = JSON.stringify({
        component: typeof component === "number" ? String(component) : "mag",
      });
      const handle = new Ctor(meta);
      return {
        addFrame(components, time, weight, ids, values) {
          handle.addFrame(components, time, weight, ids, values);
        },
        finish(framesProcessed, missingFieldFrames) {
          handle.finish(framesProcessed, missingFieldFrames);
          const report = JSON.parse(handle.resultJson()) as { gapCount: number };
          return {
            ids: handle.ids(),
            min: handle.minValues(),
            max: handle.maxValues(),
            timeOfMax: handle.timeOfMaxValues(),
            mean: handle.meanValues(),
            std: handle.stdValues(),
            rms: handle.rmsValues(),
            gaps: handle.gapsValues(),
            gapCount: report.gapCount,
          };
        },
        free() {
          try {
            handle.free();
          } catch {
            /* a trapped handle stays borrowed */
          }
        },
      };
    },
  };
}

/** Field global reductions via a `reduceFieldValues` free function (roadmap item 87 follow-up). */
export function globalReduceKernel(fn: FieldReduceFn): GlobalReduceKernel {
  const toTyped = (values: ArrayLike<number>): Float64Array =>
    values instanceof Float64Array ? values : Float64Array.from(values);
  return {
    reduceValues(values, reduction) {
      const typed = toTyped(values);
      return fn(typed.length, 1, typed, reduction);
    },
    computeGlobal(rows, components, values, reduction) {
      return fn(rows, components, toTyped(values), reduction);
    },
  };
}

/** Threshold cell selection on a `WasmThresholdCells` handle (roadmap item 87 follow-up). */
export function thresholdCellsKernel(Ctor: ThresholdCellsCtor): ThresholdCellsKernel {
  return {
    thresholdCells(model, field, component, lo, hi, rule) {
      const meta = JSON.stringify({
        fieldKind: field.kind === "Nodal" ? 0 : field.kind === "Elemental" ? 1 : 2,
        component: typeof component === "number" ? String(component) : "mag",
        all: rule === "all",
      });
      const handle = new Ctor(meta, field.components, lo, hi, field.ids, field.values);
      try {
        for (const b of model.blocks) {
          if (b.kind !== "Elements" && b.kind !== "Conditions") continue;
          handle.addBlock(
            b.kind === "Elements" ? 0 : 1,
            b.count,
            b.stride,
            b.entityIds,
            b.connectivity
          );
        }
        handle.finish();
        return {
          elementIds: Array.from(handle.elementIds()),
          conditionIds: Array.from(handle.conditionIds()),
        };
      } finally {
        try {
          handle.free();
        } catch {
          /* a trapped handle stays borrowed */
        }
      }
    },
  };
}

/** ALE temporal element-quality measurement/comparison on a `WasmAleQuality` session (roadmap item 87 follow-up). */
export function aleQualityKernel(Ctor: AleQualityCtor): AleQualityKernel {
  return {
    open() {
      const handle = new Ctor();
      return {
        measureAndCompare(model, field) {
          handle.beginFrame(
            model.nodeCount,
            model.nodeIds,
            model.coords,
            field.components,
            field.ids,
            field.values
          );
          for (const b of model.blocks) {
            if (b.kind !== "Elements") continue;
            handle.addBlock(
              b.vtkCellType === undefined ? -1 : b.vtkCellType,
              b.count,
              b.stride,
              b.entityIds,
              b.connectivity
            );
          }
          handle.finishFrame();
          const report = JSON.parse(handle.resultJson()) as {
            error?: string;
            elements?: number;
            inverted?: number;
            invertedIds?: number[];
            minMeasureRatio?: number | null;
            minShapeRatio?: number | null;
            worstElementId?: number | null;
          };
          if (typeof report.error === "string") return { error: report.error };
          return {
            elements: report.elements ?? 0,
            inverted: report.inverted ?? 0,
            invertedIds: report.invertedIds ?? [],
            minMeasureRatio:
              report.minMeasureRatio === null
                ? Infinity
                : (report.minMeasureRatio ?? Infinity),
            minShapeRatio:
              report.minShapeRatio === null
                ? Infinity
                : (report.minShapeRatio ?? Infinity),
            worstElementId:
              report.worstElementId === null ||
              report.worstElementId === undefined
                ? undefined
                : report.worstElementId,
          };
        },
        free() {
          try {
            handle.free();
          } catch {
            /* a trapped handle stays borrowed */
          }
        },
      };
    },
  };
}

/** Kinematic-pressure unit conversion on a `WasmFieldConvertUnits` handle (roadmap item 87 follow-up). */
export function fieldConvertUnitsKernel(Ctor: FieldConvertUnitsCtor): ConvertFieldUnitsKernel {
  return {
    convert(useField, density, srcIds, srcValues, densityIds, densityValues) {
      const handle = new Ctor(
        useField,
        density,
        srcIds,
        srcValues,
        densityIds,
        densityValues
      );
      try {
        return { ids: handle.ids(), values: handle.values() };
      } finally {
        try {
          handle.free();
        } catch {
          /* a trapped handle stays borrowed */
        }
      }
    },
  };
}

/** Sphere-element radius setting/rescaling on a `WasmSetElementRadius` handle (roadmap item 87 follow-up). */
export function setElementRadiusKernel(Ctor: SetElementRadiusCtor): SetElementRadiusKernel {
  return {
    compute(model, value, mode, existing, scopedIds) {
      const meta = JSON.stringify({ multiply: mode === "multiply" });
      const handle = new Ctor(
        meta,
        value,
        scopedIds !== undefined,
        scopedIds ?? new Int32Array(0),
        existing !== undefined,
        existing?.ids ?? new Int32Array(0),
        existing?.values ?? new Float64Array(0)
      );
      try {
        for (const b of model.blocks) {
          if (b.vtkCellType === 1) handle.addBlock(b.entityIds);
        }
        handle.finish();
        const report = JSON.parse(handle.resultJson()) as { changed: number };
        return {
          ids: handle.ids(),
          values: handle.values(),
          changed: report.changed,
        };
      } finally {
        try {
          handle.free();
        } catch {
          /* a trapped handle stays borrowed */
        }
      }
    },
  };
}

/** Sphere/particle block statistics on a `WasmSphereStats` handle (roadmap item 87 follow-up). */
export function sphereStatsKernel(Ctor: SphereStatsCtor): SphereStatsKernel {
  return {
    compute(model, field) {
      const meta = JSON.stringify({
        hasField: field !== undefined,
        isNodal: field?.kind === "Nodal",
      });
      const handle = new Ctor(
        meta,
        field?.ids ?? new Int32Array(0),
        field?.values ?? new Float64Array(0)
      );
      try {
        for (const b of model.blocks) {
          if (b.vtkCellType !== 1) continue;
          handle.addBlock(b.count, b.entityIds, b.connectivity);
        }
        handle.finish();
        return {
          blocks: handle.blockCount(),
          cells: handle.cells(),
          withRadius: handle.withRadius(),
          radiusMin: handle.radiusMin(),
          radiusMax: handle.radiusMax(),
        };
      } finally {
        try {
          handle.free();
        } catch {
          /* a trapped handle stays borrowed */
        }
      }
    },
  };
}

/** Default particle display radius on a `WasmDefaultSphereRadius` handle (roadmap item 87 follow-up). */
export function defaultSphereRadiusKernel(
  Ctor: DefaultSphereRadiusCtor
): DefaultSphereRadiusKernel {
  return {
    compute(model) {
      const handle = new Ctor(
        model.nodeCount,
        model.nodeIds,
        model.coords,
        model.bounds.min[0],
        model.bounds.min[1],
        model.bounds.min[2],
        model.bounds.max[0],
        model.bounds.max[1],
        model.bounds.max[2]
      );
      try {
        for (const b of model.blocks) {
          if (b.vtkCellType !== 1) continue;
          handle.addBlock(b.count, b.connectivity);
        }
        handle.finish();
        return handle.result();
      } finally {
        try {
          handle.free();
        } catch {
          /* a trapped handle stays borrowed */
        }
      }
    },
  };
}

/** Formula cell-selection kernel on a `WasmFormulaSelect` handle (roadmap item 87 follow-up). */
export function formulaCellsKernel(Ctor: FormulaSelectCtor): FormulaCellsKernel {
  return {
    compute(model, compiled, globals, rule) {
      const meta = JSON.stringify({
        nodeCount: model.nodeCount,
        variablesUsed: compiled.variablesUsed,
        program: compiled.program,
        rule,
      });
      const nodeIds = model.nodeIds.subarray(0, model.nodeCount);
      const coords = model.coords.subarray(0, model.nodeCount * 3);
      const handle = new Ctor(meta, nodeIds, coords);
      try {
        for (const f of model.fields) {
          if (f.kind !== "Nodal") continue;
          handle.addField(f.variable, f.components, f.ids, f.values);
        }
        for (const [name, value] of globals) {
          handle.addGlobal(name, value);
        }
        for (const b of model.blocks) {
          const kind = b.kind === "Elements" ? 0 : b.kind === "Conditions" ? 1 : 2;
          handle.addBlock(kind, b.count, b.stride, b.entityIds, b.connectivity);
        }
        handle.finish();
        return {
          nodeIds: handle.nodeIds(),
          elementIds: handle.elementIds(),
          conditionIds: handle.conditionIds(),
          geometryIds: handle.geometryIds(),
        };
      } finally {
        try {
          handle.free();
        } catch {
          /* a trapped handle stays borrowed */
        }
      }
    },
  };
}

/** Beam/line section statistics on a `WasmBeamStats` handle (roadmap item 87 follow-up). */
export function beamStatsKernel(Ctor: BeamStatsCtor): BeamStatsKernel {
  return {
    compute(model, field, propertyAreas) {
      const meta = JSON.stringify({ hasField: field !== undefined });
      const handle = new Ctor(
        meta,
        field?.ids ?? new Int32Array(0),
        field?.values ?? new Float64Array(0)
      );
      try {
        for (const [id, area] of propertyAreas) handle.addProperty(id, area);
        for (const b of model.blocks) {
          if (b.vtkCellType !== 3 && b.vtkCellType !== 21) continue;
          handle.addBlock(
            b.kind === "Elements",
            b.count,
            b.entityIds,
            b.propertyIds !== undefined,
            b.propertyIds ?? new Int32Array(0)
          );
        }
        handle.finish();
        return {
          blocks: handle.blockCount(),
          cells: handle.cells(),
          withSection: handle.withSection(),
          elementsWithSection: handle.elementsWithSection(),
          radiusMin: handle.radiusMin(),
          radiusMax: handle.radiusMax(),
        };
      } finally {
        try {
          handle.free();
        } catch {
          /* a trapped handle stays borrowed */
        }
      }
    },
  };
}

/** Default beam/line display radius on a `WasmDefaultBeamRadius` handle (roadmap item 87 follow-up). */
export function defaultBeamRadiusKernel(
  Ctor: DefaultBeamRadiusCtor
): DefaultBeamRadiusKernel {
  return {
    compute(model) {
      const handle = new Ctor(
        model.nodeCount,
        model.nodeIds,
        model.coords,
        model.bounds.min[0],
        model.bounds.min[1],
        model.bounds.min[2],
        model.bounds.max[0],
        model.bounds.max[1],
        model.bounds.max[2]
      );
      try {
        for (const b of model.blocks) {
          if (b.vtkCellType !== 3 && b.vtkCellType !== 21) continue;
          handle.addBlock(b.count, b.stride, b.connectivity);
        }
        handle.finish();
        return handle.result();
      } finally {
        try {
          handle.free();
        } catch {
          /* a trapped handle stays borrowed */
        }
      }
    },
  };
}

/** Frequency-response peak evaluation on a `WasmFrequencyPeak` handle (roadmap item 87 follow-up). */
export function frequencyResponseKernel(
  Ctor: FrequencyPeakCtor
): FrequencyResponseKernel {
  const emptyI32 = new Int32Array(0);
  const emptyF64 = new Float64Array(0);
  return {
    displacementPeak(re, im, nodeSet, omega, phaseField) {
      const meta = JSON.stringify({
        reComponents: re.components,
        imComponents: im?.components ?? re.components,
        phaseComponents: phaseField?.components ?? 0,
        hasIm: im !== undefined,
        hasPhase: phaseField !== undefined,
        hasNodeSet: nodeSet !== null,
      });
      const scopeIds = nodeSet ? Int32Array.from(nodeSet) : emptyI32;
      const handle = new Ctor(
        meta,
        omega,
        re.ids,
        re.values,
        im?.ids ?? emptyI32,
        im?.values ?? emptyF64,
        phaseField?.ids ?? emptyI32,
        phaseField?.values ?? emptyF64,
        scopeIds
      );
      try {
        return {
          disp: handle.disp(),
          accel: handle.accel(),
          ...(handle.hasPhase() ? { phaseRad: handle.phaseRad() } : {}),
        };
      } finally {
        try {
          handle.free();
        } catch {
          /* a trapped handle stays borrowed */
        }
      }
    },
  };
}

/** Beam/line glyph segment construction on a `WasmBeamSegments` handle (roadmap item 87 follow-up). */
export function beamSegmentsKernel(
  Ctor: BeamSegmentsCtor
): BeamSegmentsKernel {
  const emptyI32 = new Int32Array(0);
  const emptyF64 = new Float64Array(0);
  return {
    build(model, opts, field, propertyAreas) {
      const meta = JSON.stringify({ hasField: field !== undefined });
      const handle = new Ctor(
        meta,
        opts.fallbackRadius,
        model.nodeCount,
        model.nodeIds,
        model.coords,
        field?.ids ?? emptyI32,
        field?.values ?? emptyF64
      );
      try {
        for (const [id, area] of propertyAreas) handle.addProperty(id, area);
        for (const b of model.blocks) {
          if (b.vtkCellType !== 3 && b.vtkCellType !== 21) continue;
          if (!opts.includeConditions && b.kind !== "Elements") continue;
          handle.addBlock(
            b.count,
            b.stride,
            b.entityIds,
            b.propertyIds !== undefined,
            b.connectivity,
            b.propertyIds ?? emptyI32
          );
        }
        return {
          centers: handle.centers(),
          axes: handle.axes(),
          radii: handle.radii(),
          count: handle.count(),
          skipped: handle.skipped(),
        };
      } finally {
        try {
          handle.free();
        } catch {
          /* a trapped handle stays borrowed */
        }
      }
    },
  };
}

/** Beam/line glyph drawing and profile solving on a `WasmBeamDrawing` handle (roadmap item 87 follow-up). */
export function beamDrawingKernel(Ctor: BeamDrawingCtor): BeamDrawingKernel {
  const emptyI32 = new Int32Array(0);
  const emptyF64 = new Float64Array(0);
  return {
    build(model, opts, field, propertyInfo) {
      const meta = JSON.stringify({ hasField: field !== undefined });
      const handle = new Ctor(
        meta,
        opts.fallbackDiameter,
        model.nodeCount,
        model.nodeIds,
        model.coords,
        field?.ids ?? emptyI32,
        field?.values ?? emptyF64
      );
      try {
        for (const [id, info] of propertyInfo) {
          handle.addProperty(id, info.area, info.i22, info.i33, info.shape);
        }
        for (const b of model.blocks) {
          if (b.vtkCellType !== 3 && b.vtkCellType !== 21) continue;
          if (!opts.includeConditions && b.kind !== "Elements") continue;
          handle.addBlock(
            b.count,
            b.stride,
            b.entityIds,
            b.propertyIds !== undefined,
            b.connectivity,
            b.propertyIds ?? emptyI32
          );
        }
        const centers = handle.centers();
        const axes = handle.axes();
        const shapes = handle.profileShape();
        const hs = handle.profileH();
        const ws = handle.profileW();
        const equivalents = handle.profileEquivalent();
        const profiles = new Array(shapes.length);
        for (let i = 0; i < shapes.length; i++) {
          const s = shapes[i];
          profiles[i] = {
            shape: s === 1 ? 1 : s === 2 ? 2 : 0,
            h: hs[i],
            w: ws[i],
            equivalent: equivalents[i] !== 0,
          };
        }
        return {
          centers,
          axes,
          profiles,
          equivalent: handle.equivalent(),
          skipped: handle.skipped(),
        };
      } finally {
        try {
          handle.free();
        } catch {
          /* a trapped handle stays borrowed */
        }
      }
    },
  };
}

/** Beam/line local-axis frames on a `WasmBeamLocalAxes` handle (roadmap item 87 follow-up). */
export function beamLocalAxesKernel(Ctor: BeamLocalAxesCtor): BeamLocalAxesKernel {
  const emptyI32 = new Int32Array(0);
  const emptyF64 = new Float64Array(0);
  return {
    compute(model, opts, angByProperty, elementalAxis2, conditionalAxis2) {
      const handle = new Ctor(
        model.nodeCount,
        model.nodeIds,
        model.coords,
        elementalAxis2 !== undefined,
        elementalAxis2?.ids ?? emptyI32,
        elementalAxis2?.values ?? emptyF64,
        conditionalAxis2 !== undefined,
        conditionalAxis2?.ids ?? emptyI32,
        conditionalAxis2?.values ?? emptyF64
      );
      try {
        for (const [id, angle] of angByProperty) handle.addProperty(id, angle);
        const blocks: EntityBlock[] = [];
        for (const b of model.blocks) {
          if (b.vtkCellType !== 3 && b.vtkCellType !== 21) continue;
          if (!opts.includeConditions && b.kind !== "Elements") continue;
          const ordinal = blocks.length;
          blocks.push(b);
          handle.addBlock(
            ordinal,
            b.kind === "Elements",
            b.count,
            b.stride,
            b.entityIds,
            b.propertyIds !== undefined,
            b.connectivity,
            b.propertyIds ?? emptyI32
          );
        }
        const x = handle.x();
        const y = handle.y();
        const z = handle.z();
        const orderBlock = handle.orderBlock();
        const orderIndex = handle.orderIndex();
        const order = new Array(orderBlock.length);
        for (let i = 0; i < orderBlock.length; i++) {
          order[i] = { block: blocks[orderBlock[i]], index: orderIndex[i] };
        }
        return {
          x,
          y,
          z,
          order,
          unresolvable: handle.unresolvable(),
        };
      } finally {
        try {
          handle.free();
        } catch {
          /* a trapped handle stays borrowed */
        }
      }
    },
  };
}

/** Dense regular-lattice detection on a `WasmDetectLattice` handle (roadmap item 87 follow-up). */
export function detectLatticeKernel(Ctor: DetectLatticeCtor): DetectLatticeKernel {
  return {
    compute(model, cells) {
      const handle = new Ctor(model.nodeCount, cells, model.coords, model.nodeIds);
      try {
        if (!handle.ok()) return undefined;
        const names: string[] = [];
        for (const f of model.fields) {
          if (f.kind !== "Nodal" || f.components !== 1 || f.ids.length !== model.nodeCount) continue;
          if (handle.addField(f.ids, f.values)) names.push(f.variable);
        }
        if (names.length === 0) return undefined;
        const dims = handle.dims();
        const origin = handle.origin();
        const spacing = handle.spacing();
        const scalars = names.map((name, i) => {
          const range = handle.scalarRange(i);
          return {
            name,
            values: handle.scalarValues(i),
            range: [range[0], range[1]] as [number, number],
          };
        });
        const result: Lattice = {
          dims: [dims[0], dims[1], dims[2]],
          origin: [origin[0], origin[1], origin[2]],
          spacing: [spacing[0], spacing[1], spacing[2]],
          scalars,
        };
        return result;
      } finally {
        try {
          handle.free();
        } catch {
          /* a trapped handle stays borrowed */
        }
      }
    },
  };
}

/** Feature-angle smooth normal splitting on a `WasmFeatureNormals` handle (roadmap item 87 follow-up). */
export function featureNormalsKernel(Ctor: FeatureNormalsCtor): FeatureNormalsKernel {
  return {
    compute(points, polys, featureDeg) {
      const cosT = Math.cos((Math.max(0, Math.min(180, featureDeg)) * Math.PI) / 180);
      const handle = new Ctor(points, polys, cosT);
      try {
        if (!handle.ok()) return computeFeatureNormalsTs(points, polys, featureDeg);
        return {
          points: handle.points(),
          polys: handle.polys(),
          normals: handle.normals(),
          pointSource: handle.pointSource(),
          splitCount: handle.splitCount(),
        };
      } finally {
        try {
          handle.free();
        } catch {
          /* a trapped handle stays borrowed */
        }
      }
    },
  };
}

/** Shell surface cell extraction on a `WasmShellCells` handle (roadmap item 87 follow-up). */
export function shellCellsKernel(Ctor: ShellCellsCtor): ShellCellsKernel {
  const emptyI32 = new Int32Array(0);
  return {
    compute(model, blocks, sections) {
      const handle = new Ctor(model.nodeCount, model.nodeIds, model.coords);
      try {
        for (const [id, section] of sections) {
          handle.addProperty(id, section.thickness, section.offset);
        }
        for (let bi = 0; bi < blocks.length; bi++) {
          const plan = blocks[bi];
          const b = plan.block;
          handle.addBlock(
            bi,
            b.count,
            b.stride,
            plan.corners,
            b.entityIds,
            b.propertyIds !== undefined,
            b.connectivity,
            b.propertyIds ?? emptyI32
          );
        }
        const blockOrdinals = handle.blockOrdinals();
        const cellIndices = handle.cellIndices();
        const entityIds = handle.entityIds();
        const corners = handle.corners();
        const normals = handle.normals();
        const thicknesses = handle.thicknesses();
        const offsets = handle.offsets();
        const n = thicknesses.length;
        const cells = new Array(n);
        for (let i = 0; i < n; i++) {
          const plan = blocks[blockOrdinals[i]];
          const cornerCount = plan.corners;
          const cellCorners = new Array(cornerCount);
          for (let k = 0; k < cornerCount; k++) cellCorners[k] = corners[i * 4 + k];
          cells[i] = {
            block: plan.block,
            index: cellIndices[i],
            entityId: entityIds[i],
            corners: cellCorners,
            normal: [normals[i * 3], normals[i * 3 + 1], normals[i * 3 + 2]],
            thickness: thicknesses[i],
            offset: offsets[i],
          };
        }
        return { cells, skipped: handle.skipped() };
      } finally {
        try {
          handle.free();
        } catch {
          /* a trapped handle stays borrowed */
        }
      }
    },
  };
}

/** Shell slab prism construction on a `WasmShellSlab` handle (roadmap item 87 follow-up). */
export function shellSlabKernel(Ctor: ShellSlabCtor): ShellSlabKernel {
  return {
    build(cells, opts, coordOf) {
      const seen = new Map<number, number>();
      const nodeIds: number[] = [];
      const nodeCoords: number[] = [];
      const counts = new Uint8Array(cells.length);
      const flat = new Int32Array(cells.length * 4);
      const thicknesses = new Float64Array(cells.length);
      const offsets = new Float64Array(cells.length);
      for (let i = 0; i < cells.length; i++) {
        const cell = cells[i];
        const m = cell.corners.length;
        counts[i] = m;
        thicknesses[i] = cell.thickness;
        offsets[i] = cell.offset;
        for (let k = 0; k < m; k++) {
          const id = cell.corners[k];
          flat[i * 4 + k] = id;
          if (!seen.has(id)) {
            const p = coordOf(id);
            if (p === undefined) {
              seen.set(id, -1);
            } else {
              seen.set(id, nodeIds.length);
              nodeIds.push(id);
              nodeCoords.push(p[0], p[1], p[2]);
            }
          }
        }
      }
      const handle = new Ctor(
        opts.exaggeration,
        Int32Array.from(nodeIds),
        Float64Array.from(nodeCoords)
      );
      try {
        handle.addCells(counts, flat, thicknesses, offsets);
        return {
          geometry: { points: handle.points(), polys: handle.polys() },
          skipped: handle.skipped(),
        };
      } finally {
        try {
          handle.free();
        } catch {
          /* a trapped handle stays borrowed */
        }
      }
    },
  };
}

/** Undeformed outline extraction on a `WasmDeformOutline` handle (roadmap item 87 follow-up). */
export function deformOutlineKernel(Ctor: DeformOutlineCtor): DeformOutlineKernel {
  return {
    compute(cells, prep, opts) {
      for (const cell of cells) {
        if (
          cell.cellType !== undefined &&
          (!Number.isInteger(cell.cellType) ||
            cell.cellType < -2147483648 ||
            cell.cellType > 2147483647)
        ) {
          return deformOutlineLinesTs(cells, prep, opts);
        }
      }
      const cellCount = cells.length;
      const types = new Int32Array(cellCount);
      const offsets = new Uint32Array(cellCount + 1);
      let total = 0;
      for (let i = 0; i < cellCount; i++) {
        const cell = cells[i];
        types[i] = cell.cellType === undefined ? 0 : cell.cellType;
        offsets[i] = total;
        total += cell.nodeIds.length;
      }
      offsets[cellCount] = total;
      const flat = new Int32Array(total);
      const lookup = prep.lookup;
      const index = prep.index;
      const posOf =
        lookup === undefined
          ? (id: number): number => {
              const at = index.get(id);
              return at === undefined ? -1 : at;
            }
          : (id: number): number => {
              if (typeof id === "number") {
                const rel = id - lookup.min;
                if (rel >= 0 && rel < lookup.table.length && Number.isInteger(rel)) {
                  const v = lookup.table[rel];
                  if (v !== 0) return v - 1;
                  return index.has(id) ? (index.get(id) as number) : -1;
                }
              }
              const at = index.get(id);
              return at === undefined ? -1 : at;
            };
      let p = 0;
      for (let i = 0; i < cellCount; i++) {
        const ids = cells[i].nodeIds;
        for (let k = 0; k < ids.length; k++) flat[p++] = posOf(ids[k]);
      }
      const cosFeature = Math.cos(
        (Math.max(0, Math.min(180, opts.featureAngleDeg)) * Math.PI) / 180
      );
      const handle = new Ctor(
        types,
        offsets,
        flat,
        prep.coords,
        cosFeature,
        opts.maxSegments
      );
      try {
        const lines = handle.lines();
        return {
          geometry: {
            points: prep.coords,
            ...(lines.length > 0 ? { lines } : {}),
          },
          segments: handle.segments(),
          truncated: handle.truncated(),
          skippedCells: handle.skippedCells(),
        };
      } finally {
        try {
          handle.free();
        } catch {
          /* a trapped handle stays borrowed */
        }
      }
    },
  };
}

/** Exploded-view expansion on a `WasmExplode` handle (roadmap item 87 follow-up). */
export function explodeKernel(Ctor: ExplodeCtor): ExplodeKernel {
  const emptyU8 = new Uint8Array(0);
  return {
    compute(model, spec, nodeStride, top) {
      const bmin = model.bounds.min;
      const bmax = model.bounds.max;
      const free = spec.axis
        ? [spec.axis === "x", spec.axis === "y", spec.axis === "z"]
        : [true, true, true];
      const meta = JSON.stringify({
        factor: spec.factor,
        nodeStride,
        centre: [(bmin[0] + bmax[0]) / 2, (bmin[1] + bmax[1]) / 2, (bmin[2] + bmax[2]) / 2],
        free,
        partCount: top.length,
      });
      const handle = new Ctor(meta, model.nodeCount, model.nodeIds, model.coords);
      try {
        for (let pi = 0; pi < top.length; pi++) {
          const p = top[pi];
          handle.setPartIds(pi, 0, p.elementIds);
          handle.setPartIds(pi, 1, p.conditionIds);
          handle.setPartIds(pi, 2, p.geometryIds);
        }
        for (const b of model.blocks) {
          const kind = b.kind === "Elements" ? 0 : b.kind === "Conditions" ? 1 : 2;
          handle.addBlock(kind, b.count, b.stride, b.entityIds, b.connectivity);
        }
        for (const f of model.fields) {
          if (f.kind === "Nodal") {
            handle.addNodalField(f.components, f.ids, f.values, f.fixed !== undefined, f.fixed ?? emptyU8);
          }
        }
        handle.compute();
        const live = handle.liveCount();
        if (live === 0) {
          return {
            model,
            nodeStride,
            parts: 0,
            separation: 1,
            sourceNodeId: (id) => id,
            sourceEntityId: (id) => id,
            diagnostics: ["Explode: no top-level SubModelPart holds a cell."],
          };
        }
        const diagnostics: string[] = [];
        const pairs = JSON.parse(handle.unseparableJson()) as [number, number][];
        for (const [p, q] of pairs) {
          diagnostics.push(
            `Explode: "${top[p].name}" and "${top[q].name}" share a centre${spec.axis ? " along the chosen axis" : ""} and cannot be separated.`
          );
        }
        const nodeIds = handle.nodeIds();
        const coords = handle.coords();
        const blocks = model.blocks.map((b, i) => ({
          ...b,
          connectivity: handle.blockConnectivity(i),
        }));
        let fieldIndex = 0;
        const fields = model.fields.map((f) => {
          if (f.kind !== "Nodal") return f;
          const ids = handle.fieldIds(fieldIndex);
          const values = handle.fieldValues(fieldIndex);
          const out: FieldData = { ...f, ids, values };
          if (f.fixed) out.fixed = handle.fieldFixed(fieldIndex);
          else delete out.fixed;
          fieldIndex++;
          return carryFieldMeta(f, out);
        });
        const lo = handle.boundsMin();
        const hi = handle.boundsMax();
        return {
          model: {
            ...model,
            nodeCount: nodeIds.length,
            nodeIds,
            coords,
            blocks,
            fields,
            bounds: { min: [lo[0], lo[1], lo[2]], max: [hi[0], hi[1], hi[2]] },
            derived: undefined,
          },
          nodeStride,
          parts: live,
          separation: handle.separation(),
          sourceNodeId: (id) => (id > nodeStride && nodeStride > 0 ? ((id - 1) % nodeStride) + 1 : id),
          sourceEntityId: (id) => id,
          diagnostics,
        };
      } finally {
        try {
          handle.free();
        } catch {
          /* a trapped handle stays borrowed */
        }
      }
    },
  };
}

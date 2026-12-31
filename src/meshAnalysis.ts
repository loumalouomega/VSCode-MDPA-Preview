import { qualityGate, hausdorff, periodicNodes, featureEdges, findIntersectionsReport, checkTetrahedraReport, describeTetrahedraCheck, massPropertiesReport, describeMassProperties, PeriodicOptions, FeatureEdgeOptions, IntersectionOptions, MassPropertiesParams } from "./parser/analysisOps";
import { parseMeshFile } from "./parser/meshFileParser";
import { parseMdpa } from "./parser/mdpaParser";
import { meshExtname } from "./parser/meshFormats";
import * as fs from "node:fs/promises";
/**
 * Host side of the webview's read-only mesh analyses.
 *
 * These two questions — "is this boundary closed?" and "what does this field
 * integrate to?" — are answered by meshio++, and the wasm is host-only (the
 * package is `external` and lives in `dist/meshio/`, unreachable from the
 * webview bundle). Every other analysis panel in this extension computes in the
 * webview from pure modules; these cannot, so they take one message round trip.
 *
 * One request/response pair covers both rather than two, because the shape is
 * identical — a kind, an optional argument, and a result or an error — and a
 * third analysis should be a new `kind`, not a third pair of message types.
 *
 * Neither analysis modifies the model, so neither goes through the operation
 * history and neither leaves an undo entry.
 */

import { watertightReport, watertightSummary } from "./parser/watertight";
import { integrateFields } from "./parser/fieldIntegrate";
import { describeFlowBalance, flowBalance, FlowBalance, FlowBalanceSpec } from "./parser/flowBalanceHost";
import { recoverBoundaryFluxField, type RecoverFluxParams, type RecoveredFlux } from "./parser/boundaryFluxHost";
import { lodSurface } from "./parser/lodSurface";
import { downsampleProbeResult, probeAlongPath } from "./parser/pathProbe";
import type { ProbeParams, ProbeResult } from "./parser/pathProbe";
import { ANALYSIS_CANCELLED } from "./analysisWorkerClient";
import type { WatertightReport } from "./parser/watertight";
import type { FieldIntegral } from "./parser/fieldIntegrate";
import type { LodSurface } from "./parser/lodSurface";
import { describeStreamlines, streamlinePolylines, traceStreamlines, StreamSeeds } from "./parser/streamlinesHost";
import type { StreamlineOptions, StreamlineParams, StreamlineResult, StressLineFamily } from "./parser/streamlinesHost";
import { traceParticlesFromPath } from "./parser/particleSeries";
import type { ParticleTraceOptions, ParticleTraceParams, ParticleTraceResult } from "./parser/particleTrace";
import { computeTensorInvariants } from "./parser/tensorInvariantsHost";
import { TensorInvariantsParams, TensorInvariantsResult } from "./parser/tensorInvariants";
import {
  computeSectionResultant,
  linearizeStressAlongPath,
  type SectionResultantOptions,
  type SectionResultantReport,
  type StressLinearizationParams,
  type StressLinearizationReport,
} from "./parser/sectionResultantHost";
import {
  combineLoadCases,
  computeLoadEnvelope,
  computeMeshGeometryHash,
  type CombineResult,
  type EnvelopeDef,
  type EnvelopeResult,
  type LoadCombinationDef,
  type LoadedLoadCase,
} from "./parser/loadCaseCombineHost";
import { loadCaseFromFile } from "./loadCaseHost";
import type { LoadCombineWorkerParams } from "./analysisWorker";
import { MdpaModel } from "./parser/types";
import { crackIntensity, describeIntensity, withResults, type IntensityParams, type IntensityResult } from "./parser/crackIntensity";
import { hotSpotsAcross, describeHotSpots } from "./parser/hotspots";
import { diagnoseMeshModel, type DiagnoseSummary } from "./parser/repairLadder";
import { geodesicPath, describeGeodesicPath, criticalPoints, describeCriticalPoints, type GeodesicPathParams, type GeodesicPathReport, type CriticalPointsParams, type CriticalPointsReport } from "./parser/surfaceAnalysis";

/** The `meshAnalysis` kinds whose wasm work runs in the analysis worker (and are therefore cancellable). */
export const WORKER_KINDS: ReadonlySet<string> = new Set([
  "probe", "watertight", "integrate", "lod",
  "qualityGate", "hausdorff", "periodicNodes", "featureEdges", "flowBalance", "intersections", "checkTetrahedra", "massProperties", "geodesicPath", "criticalPoints", "hotSpots", "recoverFlux", "crackIntensity", "tensorInvariants",
  "sectionResultant", "linearizeStress", "loadCombine",
]);

export interface MeshAnalysisMessage extends FeatureEdgeOptions {
  require?: string; maxInverted?: number; maxDegenerate?: number;
  path?: string; faceSamples?: number;
  /** checkTetrahedra kind: a volume under this fraction of the longest edge cubed counts as zero. */
  zeroVolumeFactor?: number;
  /** geodesicPath kind: the two node ids and the method (`variable` names a field for criticalPoints). */
  from?: number; to?: number; method?: "dijkstra" | "heat_trace";
  /** hotSpots kind: how far apart, and how deep a dip, separate two peaks. */
  distance?: number; drop?: number;
  /** massProperties kind: density of every cell, and the shell thickness. */
  density?: number; thickness?: number;
  /** Intersections kind: keep at most this many facet pairs (counts still cover all). `path` names an optional SECOND surface. */
  maxPairs?: number;
  slave?: string; master?: string; matrix?: number[]; translate?: number[]; rotate?: PeriodicOptions["rotate"]; atol?: number; requireComplete?: boolean;
  type: "meshAnalysis";
  kind?: string;
  variables?: string[];
  /** Integrate kind: revolve each planar cell about this axis (explicit, never inferred; see revolvedIntegrate.ts). */
  revolveAbout?: string;
  /** Probe kind: the polyline's vertices (≥2), a nodal variable and the
   *  equidistant sample count along it (pathProbe.ts's own defaults). */
  points?: number[][];
  variable?: string;
  samples?: number;
  /** Echoed verbatim on the probe reply so the webview can drop a stale one
   *  (an older sequence straggling behind a newer re-request during playback). */
  seq?: number;
  /** Streamlines kind (`variable` names the Nodal vector field): where to seed and the integration bounds — see streamlines.ts. */
  seeds?: StreamSeeds;
  traceMode?: "streamline" | "pathline" | "streakline";
  /** Lines along the principal stress of the tensor `variable`, instead of streamlines. */
  stress?: StressLineFamily;
  sourcePath?: string;
  substepsPerFrame?: number;
  releaseCount?: number;
  direction?: "forward" | "backward" | "both";
  maxSteps?: number;
  maxLength?: number;
  stepFraction?: number;
  minSpeed?: number;
  maxSeeds?: number;
  /** Flow-balance kind: the sections, fields and conventions — see flowBalance.ts. `seq` is echoed like the probe's. */
  flow?: FlowBalanceSpec;
  /** Recover-flux kind: the SubModelPart of faces and the output name (`variable` names the nodal reactions) — see boundaryFlux.ts. */
  part?: string;
  output?: string;
  /** Crack-intensity kind: the crack, the material and the load on its faces. `path` names the case's mesh when the results carry no parts. */
  crack?: IntensityParams;
  /** Tensor-invariants kind: parameters for derived invariants, cylindrical transform, and principal glyphs. */
  tensor?: TensorInvariantsParams;
  /** Section-resultant kind: cut plane and stress/section-force options. */
  sectionResultant?: SectionResultantOptions;
  /** Linearize-stress kind: two-point path and stress tensor options. */
  linearizeStress?: StressLinearizationParams;
  /** Load-combine kind: combination or envelope definition. */
  loadCombine?:
    | { mode: "combine"; def: LoadCombinationDef; keepTerms?: boolean }
    | { mode: "envelope"; def: EnvelopeDef; combinations?: LoadCombinationDef[] };
  /** Diagnose kind: run self-intersection check (default true). */
  checkIntersections?: boolean;
}

/**
 * Runs one analysis and returns the reply to post. Errors become a `message`
 * on the reply rather than a rejection: a failed analysis should show a line in
 * the panel, never tear down the message handler.
 *
 * `opts.traceRunner` is the worker seam for streamlines (former roadmap item 9): the
 * providers pass `runStreamlinesInWorker` so a large seed set never blocks the
 * host, with `signal`/`onProgress` carried through; every other caller keeps
 * the in-process default, which is the same `traceStreamlines` core either way.
 */
export async function runMeshAnalysis(
  msg: MeshAnalysisMessage,
  model: MdpaModel | undefined,
  opts: StreamlineOptions & {
    traceRunner?: (model: MdpaModel, params: StreamlineParams, opts?: StreamlineOptions) => Promise<StreamlineResult>;
    particleRunner?: (fsPath: string, params: ParticleTraceParams, opts?: ParticleTraceOptions) => Promise<ParticleTraceResult>;
    /** Worker seam for the line probe (roadmap item 2): the providers pass `runProbeInWorker`. */
    probeRunner?: (model: MdpaModel, params: ProbeParams, opts?: { signal?: AbortSignal }) => Promise<ProbeResult>;
    /** Worker seams for the other wasm-backed analyses (roadmap item 2): the providers pass the `run*InWorker` wrappers. */
    watertightRunner?: (model: MdpaModel, opts?: { signal?: AbortSignal }) => Promise<WatertightReport | undefined>;
    integrateRunner?: (model: MdpaModel, variables: string[], opts?: { signal?: AbortSignal; revolveAbout?: string }) => Promise<FieldIntegral[]>;
    lodRunner?: (model: MdpaModel, ratio: number | undefined, opts?: { signal?: AbortSignal }) => Promise<LodSurface>;
    qualityGateRunner?: (model: MdpaModel, params: { require?: string; maxInverted?: number; maxDegenerate?: number }, opts?: { signal?: AbortSignal }) => ReturnType<typeof qualityGate>;
    hausdorffRunner?: (model: MdpaModel, other: MdpaModel, faceSamples: number | undefined, opts?: { signal?: AbortSignal }) => ReturnType<typeof hausdorff>;
    periodicRunner?: (model: MdpaModel, params: PeriodicOptions, opts?: { signal?: AbortSignal }) => ReturnType<typeof periodicNodes>;
    featureEdgesRunner?: (model: MdpaModel, params: FeatureEdgeOptions, opts?: { signal?: AbortSignal }) => ReturnType<typeof featureEdges>;
    intersectionsRunner?: (model: MdpaModel, params: IntersectionOptions, opts?: { signal?: AbortSignal }) => ReturnType<typeof findIntersectionsReport>;
    geodesicRunner?: (model: MdpaModel, params: GeodesicPathParams, opts?: { signal?: AbortSignal }) => Promise<GeodesicPathReport>;
    criticalRunner?: (model: MdpaModel, params: CriticalPointsParams, opts?: { signal?: AbortSignal }) => Promise<CriticalPointsReport>;
    massPropertiesRunner?: (model: MdpaModel, params: MassPropertiesParams, opts?: { signal?: AbortSignal }) => ReturnType<typeof massPropertiesReport>;
    checkTetrahedraRunner?: (model: MdpaModel, params: { zeroVolumeFactor?: number }, opts?: { signal?: AbortSignal }) => ReturnType<typeof checkTetrahedraReport>;
    flowBalanceRunner?: (model: MdpaModel, spec: FlowBalanceSpec, opts?: { signal?: AbortSignal }) => Promise<FlowBalance>;
    crackIntensityRunner?: (model: MdpaModel, params: IntensityParams, opts?: { signal?: AbortSignal }) => Promise<IntensityResult>;
    recoverFluxRunner?: (model: MdpaModel, params: RecoverFluxParams, opts?: { signal?: AbortSignal }) => Promise<RecoveredFlux>;
    tensorInvariantsRunner?: (
      model: MdpaModel,
      params: TensorInvariantsParams,
      opts?: { signal?: AbortSignal }
    ) => Promise<Pick<TensorInvariantsResult, "fields" | "principalGlyphs" | "summary">>;
    sectionResultantRunner?: (model: MdpaModel, params: SectionResultantOptions, opts?: { signal?: AbortSignal }) => Promise<SectionResultantReport>;
    linearizeStressRunner?: (model: MdpaModel, params: StressLinearizationParams, opts?: { signal?: AbortSignal }) => Promise<StressLinearizationReport>;
    loadCombineRunner?: (model: MdpaModel, params: LoadCombineWorkerParams, opts?: { signal?: AbortSignal }) => Promise<CombineResult | EnvelopeResult>;
  } = {}
): Promise<Record<string, unknown>> {
  const kind = msg.kind ?? "";
  if (!model) return { type: "meshAnalysisResult", kind, seq: msg.seq, message: "No mesh is loaded." };
  try {
    const signal = { signal: opts.signal };
    if (kind === "qualityGate") {
      const params = { require: msg.require, maxInverted: msg.maxInverted, maxDegenerate: msg.maxDegenerate };
      const report = await (opts.qualityGateRunner ?? ((m, p) => qualityGate(m, p.require, p.maxInverted, p.maxDegenerate)))(model, params, signal);
      return { type: "meshAnalysisResult", kind, seq: msg.seq, report };
    }
    if (kind === "hausdorff") {
      if (!msg.path) throw new Error("Choose a comparison mesh path.");
      // The comparison file is read here (host I/O); only the finished model
      // crosses to the worker.
      const other = meshExtname(msg.path) === ".mdpa" ? parseMdpa(await fs.readFile(msg.path,"utf8")) : await parseMeshFile(msg.path);
      const report = await (opts.hausdorffRunner ?? ((m, o, n) => hausdorff(m, o, n)))(model, other, msg.faceSamples, signal);
      return { type: "meshAnalysisResult", kind, seq: msg.seq, report };
    }
    if (kind === "intersections") {
      // An optional second surface is read here (host I/O); only finished models cross to the worker.
      const other = msg.path ? (meshExtname(msg.path) === ".mdpa" ? parseMdpa(await fs.readFile(msg.path, "utf8")) : await parseMeshFile(msg.path)) : undefined;
      const report = await (opts.intersectionsRunner ?? findIntersectionsReport)(model, { other, maxPairs: msg.maxPairs }, signal);
      // The facets that take part, as an explicit selection set the panel can apply (self mode: both columns).
      const selection = { name: other ? "Intersecting (this mesh)" : "Self-intersections", kinds: { Elements: report.cells.Elements, Conditions: report.cells.Conditions, Geometries: report.cells.Geometries } };
      const summary = report.clean
        ? (other ? "The two surfaces do not touch." : "No self-intersections.")
        : `${report.numPairs} intersecting facet pair(s) (${report.numTrianglePairs} triangle pairs, ${report.numCoplanar} coplanar), ${report.cells.total} facet(s) involved${report.truncated ? "; pair list truncated" : ""}.`;
      const { segments, ...rest } = report;
      return { type: "meshAnalysisResult", kind, seq: msg.seq, report: rest, summary, selection: report.clean ? undefined : selection, edges: segments };
    }
    if (kind === "checkTetrahedra") {
      const report = await (opts.checkTetrahedraRunner ?? checkTetrahedraReport)(model, { zeroVolumeFactor: msg.zeroVolumeFactor }, signal);
      return { type: "meshAnalysisResult", kind, seq: msg.seq, report, summary: describeTetrahedraCheck(report) };
    }
    if (kind === "massProperties") {
      const params = { density: msg.density, thickness: msg.thickness };
      const report = await (opts.massPropertiesRunner ?? massPropertiesReport)(model, params, signal);
      return { type: "meshAnalysisResult", kind, seq: msg.seq, report, summary: describeMassProperties(report) };
    }
    if (kind === "geodesicPath") {
      const params = { from: Number(msg.from), to: Number(msg.to), method: msg.method };
      const report = await (opts.geodesicRunner ?? geodesicPath)(model, params, signal);
      const lines: number[] = [];
      for (let i = 0; i + 1 < report.points.length; i++) lines.push(2, i, i + 1);
      return { type: "meshAnalysisResult", kind, seq: msg.seq, report, summary: describeGeodesicPath(report), edges: { points: report.points.flat(), lines } };
    }
    if (kind === "criticalPoints") {
      const report = await (opts.criticalRunner ?? (async (m, p) => criticalPoints(m, p)))(model, { variable: msg.variable ?? "" }, signal);
      const selection = { name: `Critical points of ${report.variable}`, nodes: report.points.map((p) => p.nodeId), kinds: {} };
      return { type: "meshAnalysisResult", kind, seq: msg.seq, report, summary: describeCriticalPoints(report), selection: report.points.length ? selection : undefined };
    }
    if (kind === "hotSpots") {
      // Several finer meshes may be given, coarsest first, separated by ";".
      const finer: MdpaModel[] = [];
      for (const file of (msg.path ?? "").split(";").map((p) => p.trim()).filter(Boolean)) {
        const other = meshExtname(file) === ".mdpa" ? parseMdpa(await fs.readFile(file, "utf8")) : await parseMeshFile(file);
        finer.push((other as { model?: MdpaModel }).model ?? (other as MdpaModel));
      }
      const report = hotSpotsAcross(model, finer, { variable: msg.variable ?? "", distance: msg.distance, drop: msg.drop });
      return { type: "meshAnalysisResult", kind, seq: msg.seq, report, summary: describeHotSpots(report) };
    }
    if (kind === "periodicNodes") {
      const params: PeriodicOptions = {
        slave: msg.slave ?? "", master: msg.master ?? "",
        matrix: msg.matrix, translate: msg.translate, rotate: msg.rotate, atol: msg.atol, requireComplete: msg.requireComplete,
      };
      const report = await (opts.periodicRunner ?? periodicNodes)(model, params, signal);
      return { type: "meshAnalysisResult", kind, seq: msg.seq, report };
    }
    if (kind === "featureEdges") {
      const params: FeatureEdgeOptions = {
        featureAngle: msg.featureAngle, feature: msg.feature, boundary: msg.boundary, nonManifold: msg.nonManifold, inconsistent: msg.inconsistent,
      };
      const r = await (opts.featureEdgesRunner ?? featureEdges)(model, params, signal);
      const lines: number[] = [];
      const nodeIndex = new Map(Array.from(r.model.nodeIds,(id,i)=>[id,i]));
      for (const b of r.model.blocks) for (let i=0;i<b.count;i++) lines.push(2,nodeIndex.get(b.connectivity[i*b.stride])!,nodeIndex.get(b.connectivity[i*b.stride+1])!);
      return { type: "meshAnalysisResult", kind, seq: msg.seq, report: r.counts, edges: { points: Array.from(r.model.coords), lines } };
    }

    if (kind === "watertight") {
      const report = await (opts.watertightRunner ?? ((m: MdpaModel) => watertightReport(m)))(model, { signal: opts.signal });
      return report
        ? { type: "meshAnalysisResult", kind, seq: msg.seq, report, summary: watertightSummary(report) }
        : { type: "meshAnalysisResult", kind, seq: msg.seq, message: "The mesh has no cells to check." };
    }
    if (kind === "integrate") {
      const run = opts.integrateRunner ?? ((m: MdpaModel, v: string[], o?: { revolveAbout?: string }) => integrateFields(m, v, [], { revolveAbout: o?.revolveAbout }));
      const integrals = await run(model, msg.variables ?? [], { signal: opts.signal, revolveAbout: msg.revolveAbout });
      return { type: "meshAnalysisResult", kind, seq: msg.seq, integrals, ...(msg.revolveAbout ? { revolveAbout: msg.revolveAbout } : {}) };
    }
    if (kind === "lod") {
      // The preview level of detail: a decimated surface to draw in place of the
      // full layers. Read-only — the mesh and its history are untouched.
      const lod = await (opts.lodRunner ?? ((m: MdpaModel, r?: number) => lodSurface(m, r)))(model, undefined, { signal: opts.signal });
      return { type: "meshAnalysisResult", kind, seq: msg.seq, lod };
    }
    if (kind === "probe") {
      // Interactive line probe: distance-versus-value along a polyline through
      // the CURRENT frame. Same `probeAlongPath` core the `mesh_probe` MCP tool
      // calls, so the UI's numbers equal the tool's for the same endpoints. The
      // webview follows the timeline by re-posting per frame; a stale reply is
      // the webview's sequence-tag problem, not this function's.
      const points = msg.points ?? [];
      const variable = msg.variable ?? "";
      if (!Array.isArray(points) || points.length < 2) {
        return { type: "meshAnalysisResult", kind, seq: msg.seq, message: "A probe needs at least two path points." };
      }
      if (!variable) {
        return { type: "meshAnalysisResult", kind, seq: msg.seq, message: "Pick a field for the probe." };
      }
      const probe = await (opts.probeRunner ?? probeAlongPath)(
        model,
        { points: points as [number, number, number][], samples: msg.samples ?? 101, variable },
        { signal: opts.signal }
      );
      return { type: "meshAnalysisResult", kind, probe: downsampleProbeResult(probe), seq: msg.seq };
    }
    if (kind === "streamlines") {
      // Steady streamlines of the CURRENT frame, or transient pathlines /
      // streaklines across the series. The reply repeats `seq` so the webview
      // can drop a straggler that a newer request has superseded.
      if (!msg.variable) return { type: "meshAnalysisResult", kind, message: msg.stress ? "Pick a stress field to follow." : "Pick a Nodal vector field to trace.", seq: msg.seq };
      if (!msg.seeds) return { type: "meshAnalysisResult", kind, message: "Choose where to seed the streamlines.", seq: msg.seq };
      if (msg.traceMode === "pathline" || msg.traceMode === "streakline") {
        if (!msg.sourcePath) {
          return { type: "meshAnalysisResult", kind, message: "Pathlines and streaklines require a file-backed time series.", seq: msg.seq };
        }
        const pr = await (opts.particleRunner ?? traceParticlesFromPath)(
          msg.sourcePath,
          {
            mode: msg.traceMode,
            variable: msg.variable,
            seeds: msg.seeds,
            substepsPerFrame: msg.substepsPerFrame,
            releaseCount: msg.releaseCount,
            maxSeeds: msg.maxSeeds,
          },
          { signal: opts.signal, onProgress: opts.onProgress }
        );
        let totalPts = 0;
        let totalSegs = 0;
        for (const l of pr.lines) {
          const n = l.points.length / 3;
          if (n >= 2) {
            totalPts += n;
            totalSegs += n - 1;
          }
        }
        const points = new Float32Array(totalPts * 3);
        const speed = new Float32Array(totalPts);
        const lines = new Uint32Array(totalSegs * 3);
        const termination = new Int32Array(totalSegs);
        let pi = 0;
        let li = 0;
        for (const l of pr.lines) {
          const n = l.points.length / 3;
          if (n < 2) continue;
          const start = pi;
          for (let k = 0; k < n; k++) {
            points[pi * 3] = l.points[k * 3];
            points[pi * 3 + 1] = l.points[k * 3 + 1];
            points[pi * 3 + 2] = l.points[k * 3 + 2];
            speed[pi] = l.speed[k];
            if (k > 0) {
              lines[li * 3] = 2;
              lines[li * 3 + 1] = start + k - 1;
              lines[li * 3 + 2] = start + k;
              termination[li] = l.termination;
              li++;
            }
            pi++;
          }
        }
        const label = pr.mode === "pathline" ? "Pathlines" : "Streaklines";
        const movingNote = pr.usedMovingMesh ? " (moving mesh: MESH_DISPLACEMENT)" : "";
        const cancelNote = pr.cancelled ? " — cancelled (partial)" : "";
        const summary = `${label}: ${pr.lines.length} trace${pr.lines.length === 1 ? "" : "s"} from ${pr.seeds.length} seed${pr.seeds.length === 1 ? "" : "s"} over t=[${pr.times[0].toPrecision(3)}, ${pr.times[1].toPrecision(3)}]${movingNote}${cancelNote}.`;
        return {
          type: "meshAnalysisResult",
          kind,
          seq: msg.seq,
          summary,
          streamlines: {
            points,
            lines,
            speed,
            termination,
            lineCount: pr.lines.length,
            seedCount: pr.seeds.length,
            rejected: Math.max(0, pr.seeds.length - pr.lines.length),
            truncated: pr.cancelled,
          },
        };
      }
      const r = await (opts.traceRunner ?? traceStreamlines)(
        model,
        {
          variable: msg.variable,
          seeds: msg.seeds,
          stress: msg.stress,
          direction: msg.direction,
          maxSteps: msg.maxSteps,
          maxLength: msg.maxLength,
          stepFraction: msg.stepFraction,
          minSpeed: msg.minSpeed,
          maxSeeds: msg.maxSeeds,
        },
        { signal: opts.signal, onProgress: opts.onProgress }
      );
      const d = streamlinePolylines(r);
      return {
        type: "meshAnalysisResult",
        kind,
        seq: msg.seq,
        summary: describeStreamlines(r),
        streamlines: {
          points: d.points,
          lines: d.lines,
          speed: d.speed,
          termination: d.termination,
          lineCount: r.lines.length,
          seedCount: r.seeds.length,
          rejected: r.rejected.length,
          truncated: r.truncated,
          ...(r.stress ? { stress: true } : {}),
        },
      };
    }
    if (kind === "flowBalance") {
      // Signed boundary flux and pressure of the CURRENT frame — the same
      // `flowBalance` core MCP `mesh_flow_balance` calls, so the panel's numbers
      // equal the tool's. `seq` rides every reply (also a refusal and a failure)
      // so a delayed answer for an older frame or request can be told apart.
      if (!msg.flow) return { type: "meshAnalysisResult", kind, message: "Choose the sections to balance.", seq: msg.seq };
      const result = await (opts.flowBalanceRunner ?? (async (m, f) => flowBalance(m, f)))(model, msg.flow, signal);
      return { type: "meshAnalysisResult", kind, seq: msg.seq, summary: describeFlowBalance(result), flow: result };
    }
    if (kind === "crackIntensity") {
      if (!msg.crack) return { type: "meshAnalysisResult", kind, message: "Choose the crack and give its material.", seq: msg.seq };
      // A results file has no parts: the case's mesh is read here (host I/O), and only the joined model crosses to the worker.
      const mesh = msg.path ? (meshExtname(msg.path) === ".mdpa" ? parseMdpa(await fs.readFile(msg.path, "utf8")) : await parseMeshFile(msg.path)) : model;
      const result = await (opts.crackIntensityRunner ?? (async (m, p) => crackIntensity(m, p)))(withResults(mesh, model), msg.crack, signal);
      return { type: "meshAnalysisResult", kind, seq: msg.seq, summary: describeIntensity(result), intensity: result };
    }
    if (kind === "recoverFlux") {
      // A per-area traction recovered from nodal reactions on a SubModelPart's faces. The reply
      // carries the field and the report, never the model: the viewer shows it as a derived field.
      if (!msg.part) return { type: "meshAnalysisResult", kind, message: "Choose the SubModelPart of faces.", seq: msg.seq };
      if (!msg.variable) return { type: "meshAnalysisResult", kind, message: "Choose the nodal reaction field.", seq: msg.seq };
      const { field, ...report } = await (opts.recoverFluxRunner ?? (async (m, p) => recoverBoundaryFluxField(m, p)))(
        model,
        { part: msg.part, variable: msg.variable, output: msg.output || undefined },
        signal
      );
      return { type: "meshAnalysisResult", kind, seq: msg.seq, summary: report.message, recovered: { field, report } };
    }
    if (kind === "tensorInvariants") {
      if (!msg.tensor?.variable) return { type: "meshAnalysisResult", kind, message: "Choose a tensor field.", seq: msg.seq };
      const res = await (opts.tensorInvariantsRunner ?? (async (m, p) => {
        const r = computeTensorInvariants(m, p);
        return { fields: r.fields, principalGlyphs: r.principalGlyphs, summary: r.summary };
      }))(model, msg.tensor, signal);
      return { type: "meshAnalysisResult", kind, seq: msg.seq, summary: res.summary, tensorResult: res };
    }
    if (kind === "sectionResultant") {
      if (!msg.sectionResultant) return { type: "meshAnalysisResult", kind, message: "Specify the section plane and field.", seq: msg.seq };
      const report = await (opts.sectionResultantRunner ?? (async (m, p) => computeSectionResultant(m, p)))(
        model,
        msg.sectionResultant,
        signal
      );
      return { type: "meshAnalysisResult", kind, seq: msg.seq, report };
    }
    if (kind === "linearizeStress") {
      if (!msg.linearizeStress) return { type: "meshAnalysisResult", kind, message: "Specify the two-point path and stress field.", seq: msg.seq };
      const report = await (opts.linearizeStressRunner ?? (async (m, p) => linearizeStressAlongPath(m, p)))(
        model,
        msg.linearizeStress,
        signal
      );
      return { type: "meshAnalysisResult", kind, seq: msg.seq, report };
    }
    if (kind === "loadCombine") {
      if (!msg.loadCombine) return { type: "meshAnalysisResult", kind, message: "Specify a combination or envelope.", seq: msg.seq };
      const lc = msg.loadCombine;
      let workerParams: LoadCombineWorkerParams;
      if (lc.mode === "combine") {
        const loadedTerms = await Promise.all(
          lc.def.terms.map(async (term) => ({
            term,
            caseData: await loadCaseFromFile(term.path, { frame: term.frame, label: term.label, signal: opts.signal }),
          }))
        );
        workerParams = { mode: "combine", def: lc.def, loadedTerms };
      } else {
        const comboByName = new Map((lc.combinations ?? []).map((c) => [c.name, c]));
        const loadedSources: LoadedLoadCase[] = [];
        for (const src of lc.def.sources) {
          if (src.combination) {
            const cdef = comboByName.get(src.combination);
            if (!cdef) throw new Error(`Unknown combination "${src.combination}" referenced by envelope "${lc.def.name}".`);
            const cTerms = await Promise.all(
              cdef.terms.map(async (term) => ({
                term,
                caseData: await loadCaseFromFile(term.path, { frame: term.frame, label: term.label, signal: opts.signal }),
              }))
            );
            const comb = combineLoadCases(model, cTerms, cdef);
            loadedSources.push({
              label: src.label?.trim() || cdef.name,
              path: cTerms[0].caseData.path,
              model: { ...model, fields: comb.fields },
              meshHash: computeMeshGeometryHash(model),
              isNonlinear: comb.linearityWarnings.length > 0,
              analysisType: comb.linearityWarnings.length > 0 ? "non_linear" : undefined,
            });
          } else if (src.path) {
            loadedSources.push(await loadCaseFromFile(src.path, { frame: src.frame, label: src.label, signal: opts.signal }));
          }
        }
        workerParams = { mode: "envelope", def: lc.def, loadedSources };
      }
      const res = await (opts.loadCombineRunner ?? (async (m, p) => (
        p.mode === "combine"
          ? combineLoadCases(m, p.loadedTerms, p.def)
          : computeLoadEnvelope(m, p.loadedSources, p.def)
      )))(model, workerParams, signal);
      if (workerParams.mode === "combine" && lc.mode === "combine" && lc.keepTerms) {
        const wanted = new Set(res.fields.map((f) => `${f.kind}:${f.variable}`));
        (res as CombineResult).termFields = workerParams.loadedTerms.map((t) =>
          t.caseData.model.fields.filter((f) => wanted.has(`${f.kind}:${f.variable}`))
        );
      }
      return { type: "meshAnalysisResult", kind, seq: msg.seq, summary: res.summary, loadCombineResult: res };
    }
    if (kind === "diagnose") {
      const diag: DiagnoseSummary = await diagnoseMeshModel(model, {
        checkIntersections: msg.checkIntersections ?? true,
        quality: false,
      });
      const count = diag.defects.reduce((a, d) => a + d.count, 0);
      const summary = diag.verdict === "clean"
        ? "Clean: no surface or volume defects."
        : `${diag.verdict}: ${count} defect(s) across ${diag.defects.length} category/categories.`;
      return { type: "meshAnalysisResult", kind, seq: msg.seq, summary, diagnose: diag };
    }
    return { type: "meshAnalysisResult", kind, message: `Unknown analysis "${kind}".` };
  } catch (err) {
    // A cancelled worker analysis (superseded, panel closed, document disposed)
    // is not a failure: no message, but it keeps its tag so it can still be dropped.
    if (WORKER_KINDS.has(kind) && err instanceof Error && err.message === ANALYSIS_CANCELLED) {
      return { type: "meshAnalysisResult", kind, cancelled: true, seq: msg.seq };
    }
    return {
      type: "meshAnalysisResult",
      kind,
      message: err instanceof Error ? err.message : String(err),
      // A failed streamline trace must still carry its sequence tag, or a
      // delayed error could not be told apart from the current request's.
      seq: msg.seq,
    };
  }
}

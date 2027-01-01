/**
 * Host-side client for the analysis worker (src/analysisWorker.ts): one worker
 * thread per request, cancellation by terminating it. Each typed wrapper is a
 * drop-in for the in-process core with an extra `{ signal }`, so
 * `runMeshAnalysis` takes them as its `*Runner` seams and tests keep the
 * in-process defaults. No vscode imports.
 */

import { Worker } from "node:worker_threads";
import * as path from "node:path";
import type { MdpaModel } from "./parser/types";
import type { ProbeParams, ProbeResult } from "./parser/pathProbe";
import type { WatertightReport } from "./parser/watertight";
import type { FieldIntegral } from "./parser/fieldIntegrate";
import type { LodSurface } from "./parser/lodSurface";
import type { FeatureEdgeOptions, PeriodicOptions } from "./parser/analysisOps";
import type { GeodesicPathReport, CriticalPointsReport } from "./parser/surfaceAnalysis";
import type { checkTetrahedraReport, massPropertiesReport, featureEdges, findIntersectionsReport, hausdorff, periodicNodes, qualityGate } from "./parser/analysisOps";
import type { FlowBalance, FlowBalanceSpec } from "./parser/flowBalance";
import type { IntensityParams, IntensityResult } from "./parser/crackIntensity";
import type { RecoverFluxParams, RecoveredFlux } from "./parser/boundaryFlux";
import type {
  SectionResultantOptions,
  SectionResultantReport,
  StressLinearizationParams,
  StressLinearizationReport,
} from "./parser/sectionResultant";
import type { AnalysisKind, AnalysisParams, AnalysisWorkRequest, AnalysisWorkResponse } from "./analysisWorker";

/** The rejection message of an analysis that was cancelled (superseded, closed or disposed). */
export const ANALYSIS_CANCELLED = "cancelled";
/** Historical name of the same constant (the probe was the first analysis moved here). */
export const PROBE_CANCELLED = ANALYSIS_CANCELLED;

type RunOpts = { signal?: AbortSignal; revolveAbout?: string };

export function runInAnalysisWorker<K extends AnalysisKind>(
  kind: K,
  model: MdpaModel,
  params: AnalysisParams[K],
  opts?: RunOpts
): Promise<unknown> {
  return new Promise<unknown>((resolve, reject) => {
    if (opts?.signal?.aborted) {
      reject(new Error(ANALYSIS_CANCELLED));
      return;
    }
    const worker = new Worker(path.join(__dirname, "analysisWorker.js"));
    let settled = false;
    const finish = (settle: () => void) => {
      if (settled) return;
      settled = true;
      opts?.signal?.removeEventListener("abort", onAbort);
      settle();
      void worker.terminate();
    };
    const onAbort = (): void => finish(() => reject(new Error(ANALYSIS_CANCELLED)));
    opts?.signal?.addEventListener("abort", onAbort, { once: true });
    worker.on("message", (msg: AnalysisWorkResponse) => {
      if (msg.type === "done") finish(() => resolve(msg.result));
      else finish(() => reject(new Error(msg.message)));
    });
    worker.on("error", (err) => finish(() => reject(err)));
    worker.on("exit", (code) => {
      if (!settled && code !== 0) finish(() => reject(new Error(`Analysis worker exited with code ${code}`)));
    });
    // Structured clone: the live document arrays are never transferred/detached.
    try {
      worker.postMessage({ type: kind, model, params } as AnalysisWorkRequest);
    } catch (err) {
      finish(() => reject(err as Error));
    }
  });
}

export const runProbeInWorker = (model: MdpaModel, params: ProbeParams, opts?: RunOpts): Promise<ProbeResult> =>
  runInAnalysisWorker("probe", model, params, opts) as Promise<ProbeResult>;

export const runWatertightInWorker = (model: MdpaModel, opts?: RunOpts): Promise<WatertightReport | undefined> =>
  runInAnalysisWorker("watertight", model, undefined, opts) as Promise<WatertightReport | undefined>;

export const runIntegrateInWorker = (model: MdpaModel, variables: string[], opts?: RunOpts): Promise<FieldIntegral[]> =>
  runInAnalysisWorker("integrate", model, { variables, revolveAbout: opts?.revolveAbout }, opts) as Promise<FieldIntegral[]>;

export const runLodInWorker = (model: MdpaModel, ratio?: number, opts?: RunOpts): Promise<LodSurface> =>
  runInAnalysisWorker("lod", model, { ratio }, opts) as Promise<LodSurface>;

export const runQualityGateInWorker = (
  model: MdpaModel,
  params: AnalysisParams["qualityGate"],
  opts?: RunOpts
): Promise<Awaited<ReturnType<typeof qualityGate>>> =>
  runInAnalysisWorker("qualityGate", model, params, opts) as Promise<Awaited<ReturnType<typeof qualityGate>>>;

export const runHausdorffInWorker = (
  model: MdpaModel,
  other: MdpaModel,
  faceSamples: number | undefined,
  opts?: RunOpts
): Promise<Awaited<ReturnType<typeof hausdorff>>> =>
  runInAnalysisWorker("hausdorff", model, { other, faceSamples }, opts) as Promise<Awaited<ReturnType<typeof hausdorff>>>;

export const runPeriodicNodesInWorker = (
  model: MdpaModel,
  params: PeriodicOptions,
  opts?: RunOpts
): Promise<Awaited<ReturnType<typeof periodicNodes>>> =>
  runInAnalysisWorker("periodicNodes", model, params, opts) as Promise<Awaited<ReturnType<typeof periodicNodes>>>;

export const runFeatureEdgesInWorker = (
  model: MdpaModel,
  params: FeatureEdgeOptions,
  opts?: RunOpts
): Promise<Awaited<ReturnType<typeof featureEdges>>> =>
  runInAnalysisWorker("featureEdges", model, params, opts) as Promise<Awaited<ReturnType<typeof featureEdges>>>;

export const runIntersectionsInWorker = (
  model: MdpaModel,
  params: AnalysisParams["intersections"],
  opts?: RunOpts
): Promise<Awaited<ReturnType<typeof findIntersectionsReport>>> =>
  runInAnalysisWorker("intersections", model, params, opts) as Promise<Awaited<ReturnType<typeof findIntersectionsReport>>>;

export const runCheckTetrahedraInWorker = (
  model: MdpaModel,
  params: AnalysisParams["checkTetrahedra"],
  opts?: RunOpts
): Promise<Awaited<ReturnType<typeof checkTetrahedraReport>>> =>
  runInAnalysisWorker("checkTetrahedra", model, params, opts) as Promise<Awaited<ReturnType<typeof checkTetrahedraReport>>>;

export const runMassPropertiesInWorker = (
  model: MdpaModel,
  params: AnalysisParams["massProperties"],
  opts?: RunOpts
): Promise<Awaited<ReturnType<typeof massPropertiesReport>>> =>
  runInAnalysisWorker("massProperties", model, params, opts) as Promise<Awaited<ReturnType<typeof massPropertiesReport>>>;

export const runGeodesicPathInWorker = (model: MdpaModel, params: AnalysisParams["geodesicPath"], opts?: RunOpts): Promise<GeodesicPathReport> =>
  runInAnalysisWorker("geodesicPath", model, params, opts) as Promise<GeodesicPathReport>;

export const runCriticalPointsInWorker = (model: MdpaModel, params: AnalysisParams["criticalPoints"], opts?: RunOpts): Promise<CriticalPointsReport> =>
  runInAnalysisWorker("criticalPoints", model, params, opts) as Promise<CriticalPointsReport>;

export const runCrackIntensityInWorker = (model: MdpaModel, params: IntensityParams, opts?: RunOpts): Promise<IntensityResult> =>
  runInAnalysisWorker("crackIntensity", model, params, opts) as Promise<IntensityResult>;
export const runRecoverFluxInWorker = (model: MdpaModel, params: RecoverFluxParams, opts?: RunOpts): Promise<RecoveredFlux> =>
  runInAnalysisWorker("recoverFlux", model, params, opts) as Promise<RecoveredFlux>;

export const runFlowBalanceInWorker = (model: MdpaModel, spec: FlowBalanceSpec, opts?: RunOpts): Promise<FlowBalance> =>
  runInAnalysisWorker("flowBalance", model, { spec }, opts) as Promise<FlowBalance>;

export type TensorInvariantsWorkerResult = Pick<
  import("./parser/tensorInvariants").TensorInvariantsResult,
  "fields" | "principalGlyphs" | "summary"
>;

export const runTensorInvariantsInWorker = (
  model: MdpaModel,
  params: AnalysisParams["tensorInvariants"],
  opts?: RunOpts
): Promise<TensorInvariantsWorkerResult> =>
  runInAnalysisWorker("tensorInvariants", model, params, opts) as Promise<TensorInvariantsWorkerResult>;

export const runSectionResultantInWorker = (
  model: MdpaModel,
  params: SectionResultantOptions,
  opts?: RunOpts
): Promise<SectionResultantReport> =>
  runInAnalysisWorker("sectionResultant", model, params, opts) as Promise<SectionResultantReport>;

export const runLinearizeStressInWorker = (
  model: MdpaModel,
  params: StressLinearizationParams,
  opts?: RunOpts
): Promise<StressLinearizationReport> =>
  runInAnalysisWorker("linearizeStress", model, params, opts) as Promise<StressLinearizationReport>;

export const runLoadCombineInWorker = (
  model: MdpaModel,
  params: AnalysisParams["loadCombine"],
  opts?: RunOpts
): Promise<import("./parser/loadCaseCombine").CombineResult | import("./parser/loadCaseCombine").EnvelopeResult> =>
  runInAnalysisWorker("loadCombine", model, params, opts) as Promise<
    import("./parser/loadCaseCombine").CombineResult | import("./parser/loadCaseCombine").EnvelopeResult
  >;

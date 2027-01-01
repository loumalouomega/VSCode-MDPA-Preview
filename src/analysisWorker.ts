/**
 * Worker-thread entry point for the webview's wasm-backed analyses (roadmap item 2).
 *
 * The line probe, the watertight check, the field integrals, the preview
 * level of detail, the quality gate, Hausdorff distance, periodic matching,
 * feature edges and the flow balance each await a SYNCHRONOUS meshio++ wasm call: `await` does not
 * free the thread it runs on, so on the extension host a large mesh froze every
 * panel. The providers run them here instead (one worker per request, spawned
 * by src/analysisWorkerClient.ts). There is no cooperative cancel — a wasm call
 * cannot be interrupted — so a superseded or abandoned request is cancelled by
 * terminating the thread, which also releases the grown WASM heap.
 *
 * Bundled by esbuild as its own entry (dist/analysisWorker.js, beside the wasm
 * loader's `dist/meshio/`). No vscode imports.
 */

import { parentPort } from "node:worker_threads";
import { probeAlongPath, ProbeParams } from "./parser/pathProbe";
import { watertightReport } from "./parser/watertight";
import { integrateFields } from "./parser/fieldIntegrate";
import { lodSurface } from "./parser/lodSurface";
import { checkTetrahedraReport, massPropertiesReport, featureEdges, findIntersectionsReport, hausdorff, periodicNodes, qualityGate } from "./parser/analysisOps";
import type { FeatureEdgeOptions, IntersectionOptions, PeriodicOptions, TetrahedraCheckParams, MassPropertiesParams } from "./parser/analysisOps";
import { flowBalance, type FlowBalanceSpec } from "./parser/flowBalanceHost";
import { crackIntensity, type IntensityParams } from "./parser/crackIntensity";
import { recoverBoundaryFluxField, type RecoverFluxParams } from "./parser/boundaryFluxHost";
import { computeTensorInvariants } from "./parser/tensorInvariantsHost";
import type { TensorInvariantsParams } from "./parser/tensorInvariants";
import { computeSectionResultant, linearizeStressAlongPath, type SectionResultantOptions, type StressLinearizationParams } from "./parser/sectionResultantHost";
import { combineLoadCases, computeLoadEnvelope } from "./parser/loadCaseCombineHost";
import type {
  CombinationTerm,
  CombineResult,
  EnvelopeDef,
  EnvelopeResult,
  LoadCombinationDef,
  LoadedLoadCase,
} from "./parser/loadCaseCombineHost";
import { geodesicPath, criticalPoints, type GeodesicPathParams, type CriticalPointsParams } from "./parser/surfaceAnalysis";
import type { MdpaModel } from "./parser/types";
import { markSingleOperationThread } from "./parser/meshio";

// One analysis per worker thread, which then ends (see markSingleOperationThread).
markSingleOperationThread();

export type LoadCombineWorkerParams =
  | { mode: "combine"; def: LoadCombinationDef; loadedTerms: Array<{ term: CombinationTerm; caseData: LoadedLoadCase }> }
  | { mode: "envelope"; def: EnvelopeDef; loadedSources: LoadedLoadCase[] };

/** The analyses that run here, with the (structured-cloned) parameters each takes. */
export interface AnalysisParams {
  probe: ProbeParams;
  watertight: undefined;
  integrate: { variables: string[]; revolveAbout?: string };
  lod: { ratio?: number };
  qualityGate: { require?: string; maxInverted?: number; maxDegenerate?: number };
  /** `other` is read on the host (file I/O) and structured-cloned in. */
  hausdorff: { other: MdpaModel; faceSamples?: number };
  periodicNodes: PeriodicOptions;
  featureEdges: FeatureEdgeOptions;
  /** `other` (a second surface) is read on the host and structured-cloned in. */
  intersections: IntersectionOptions;
  checkTetrahedra: TetrahedraCheckParams;
  massProperties: MassPropertiesParams;
  geodesicPath: GeodesicPathParams;
  criticalPoints: CriticalPointsParams;
  flowBalance: { spec: FlowBalanceSpec };
  recoverFlux: RecoverFluxParams;
  crackIntensity: IntensityParams;
  tensorInvariants: TensorInvariantsParams;
  sectionResultant: SectionResultantOptions;
  linearizeStress: StressLinearizationParams;
  loadCombine: LoadCombineWorkerParams;
}
export type AnalysisKind = keyof AnalysisParams;

export type AnalysisWorkRequest = {
  [K in AnalysisKind]: { type: K; model: MdpaModel; params: AnalysisParams[K] };
}[AnalysisKind];

export type AnalysisWorkResponse =
  | { type: "done"; result: unknown }
  | { type: "error"; message: string };

async function execute(req: AnalysisWorkRequest): Promise<unknown> {
  switch (req.type) {
    case "probe": return probeAlongPath(req.model, req.params);
    case "watertight": return watertightReport(req.model);
    case "integrate": return integrateFields(req.model, req.params.variables, [], { revolveAbout: req.params.revolveAbout });
    case "lod": return lodSurface(req.model, req.params.ratio);
    case "qualityGate": return qualityGate(req.model, req.params.require, req.params.maxInverted, req.params.maxDegenerate);
    case "hausdorff": return hausdorff(req.model, req.params.other, req.params.faceSamples);
    case "periodicNodes": return periodicNodes(req.model, req.params);
    case "featureEdges": return featureEdges(req.model, req.params);
    case "intersections": return findIntersectionsReport(req.model, req.params);
    case "checkTetrahedra": return checkTetrahedraReport(req.model, req.params);
    case "massProperties": return massPropertiesReport(req.model, req.params);
    case "geodesicPath": return geodesicPath(req.model, req.params);
    case "criticalPoints": return criticalPoints(req.model, req.params);
    case "flowBalance": return flowBalance(req.model, req.params.spec);
    case "crackIntensity": return crackIntensity(req.model, req.params);
    case "recoverFlux": return recoverBoundaryFluxField(req.model, req.params);
    case "tensorInvariants": {
      const res = computeTensorInvariants(req.model, req.params);
      return { fields: res.fields, principalGlyphs: res.principalGlyphs, summary: res.summary };
    }
    case "sectionResultant": return computeSectionResultant(req.model, req.params);
    case "linearizeStress": return linearizeStressAlongPath(req.model, req.params);
    case "loadCombine":
      return req.params.mode === "combine"
        ? (combineLoadCases(req.model, req.params.loadedTerms, req.params.def) satisfies CombineResult)
        : (computeLoadEnvelope(req.model, req.params.loadedSources, req.params.def) satisfies EnvelopeResult);
    default: throw new Error(`Unknown analysis "${(req as { type: string }).type}".`);
  }
}

if (parentPort) {
  const port = parentPort;
  port.on("message", (req: AnalysisWorkRequest) => {
    void (async () => {
      try {
        const result = await execute(req);
        port.postMessage({ type: "done", result } satisfies AnalysisWorkResponse);
      } catch (err) {
        port.postMessage({
          type: "error",
          message: err instanceof Error ? err.message : String(err),
        } satisfies AnalysisWorkResponse);
      }
    })();
  });
}

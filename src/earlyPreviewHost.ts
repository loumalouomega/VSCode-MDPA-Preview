/**
 * Host-side orchestration for the early level-of-detail preview (roadmap item
 * 2). Pure module (no vscode / worker imports) so message ordering, stale
 * suppression and cancellation are Node-testable with a fake runner.
 *
 * Two flows use the same `lodPreview` webview message:
 *
 *  - while a full parse streams, `parseMdpaFile` hands bounded partial
 *    geometry snapshots to `createEarlyPreviewRun().offer()`. The LOD is
 *    computed in the analysis worker and posted while the parse continues; if
 *    the full model is posted first (or the load is cancelled/superseded), the
 *    pending worker is aborted and its result is never posted. The webview
 *    draws the temporary surface behind a compact progress notice, then
 *    replaces it with the full model.
 *  - the summary card's "Stream surface (block-wise)" action runs the bounded
 *    block reader and posts one complete `lodPreview` with `streamed: true`.
 *    No full model follows, so the webview keeps the preview alongside the
 *    summary card.
 *
 * `buildLodPreviewMessage` keeps both flows on one message shape; preview
 * results are bounded by `lodSurface` (≈50k faces maximum) so the message
 * stays small.
 */

import type { LodSurface } from "./parser/lodSurface";
import type { MdpaModel } from "./parser/types";
import { PARTIAL_PARSE_MAX_CELLS, PARTIAL_PARSE_MAX_NODES } from "./parser/partialGeometry";

/** Files at least this large get an early LOD snapshot during a streaming parse. */
export const EARLY_LOD_MIN_BYTES = 8 * 1024 * 1024;

/** Maximum cells sampled into an early/block-wise preview geometry snapshot. */
export const PREVIEW_SAMPLE_MAX_CELLS = PARTIAL_PARSE_MAX_CELLS;

/** Maximum node rows retained by the block-wise sample reader. */
export const PREVIEW_SAMPLE_MAX_NODES = PARTIAL_PARSE_MAX_NODES;

export function shouldStreamEarlyLod(fileSize: number, minBytes: number = EARLY_LOD_MIN_BYTES): boolean {
  return Number.isFinite(fileSize) && fileSize >= minBytes;
}

export interface PreviewLodRunner {
  (model: MdpaModel, ratio: number | undefined, signal: AbortSignal): Promise<LodSurface>;
}

export interface LodPreviewMeta {
  bytesRead?: number;
  totalBytes?: number;
  partialCells?: number;
  streamed?: boolean;
  complete?: boolean;
  fileName?: string;
  totalCells?: number;
  totalNodes?: number;
  sampledCells?: number;
  sampledNodes?: number;
}

export function buildLodPreviewMessage(lod: LodSurface, meta: LodPreviewMeta = {}): Record<string, unknown> {
  return {
    type: "lodPreview",
    points: lod.points,
    triangles: lod.triangles,
    sourceFaces: lod.sourceFaces,
    keptFaces: lod.keptFaces,
    skin: lod.skin,
    ...(lod.note ? { note: lod.note } : {}),
    ...meta,
  };
}

export interface EarlyPreviewOffer {
  bytesRead?: number;
  totalBytes?: number;
  cells?: number;
}

export interface EarlyPreviewRun {
  /** Offer bounded partial geometry from a streaming parse. Only the first accepted offer computes. */
  offer(model: MdpaModel, stats?: EarlyPreviewOffer): void;
  /** The full model is about to be posted: abort pending work and never post the preview. */
  finish(): void;
  /** Load failed or was cancelled/superseded: abort pending work and never post. */
  cancel(): void;
}

export interface EarlyPreviewOptions {
  post: (message: Record<string, unknown>) => void;
  lodRunner: PreviewLodRunner;
  meta?: LodPreviewMeta;
  onError?: (err: unknown) => void;
}

/**
 * One parse's early-preview lifetime. `offer` is idempotent (only the first
 * snapshot is computed); `finish`/`cancel` suppress any late worker result.
 * The runner receives an AbortSignal so a worker-backed runner terminates its
 * thread instead of leaking the WASM heap.
 */
export function createEarlyPreviewRun(options: EarlyPreviewOptions): EarlyPreviewRun {
  const { post, lodRunner, meta } = options;
  let done = false;
  let offered = false;
  let abort: AbortController | undefined;

  return {
    offer(model, stats = {}) {
      if (done || offered) return;
      offered = true;
      abort = new AbortController();
      const signal = abort.signal;
      void (async () => {
        try {
          const lod = await lodRunner(model, undefined, signal);
          if (done || signal.aborted) return;
          post(
            buildLodPreviewMessage(lod, {
              ...meta,
              ...(stats.bytesRead !== undefined ? { bytesRead: stats.bytesRead } : {}),
              ...(stats.totalBytes !== undefined ? { totalBytes: stats.totalBytes } : {}),
              ...(stats.cells !== undefined ? { partialCells: stats.cells } : {}),
            })
          );
        } catch (err) {
          if (!done && !signal.aborted) options.onError?.(err);
        }
      })();
    },
    finish() {
      done = true;
      abort?.abort();
      abort = undefined;
    },
    cancel() {
      done = true;
      abort?.abort();
      abort = undefined;
    },
  };
}

/**
 * Run one complete LOD preview (the block-wise summary action). Resolves true
 * when the preview was posted, false when the signal aborted first. Non-abort
 * failures propagate so the caller can surface them; an abort is silent.
 */
export async function postLodPreview(
  model: MdpaModel,
  meta: LodPreviewMeta,
  options: {
    post: (message: Record<string, unknown>) => void;
    lodRunner: PreviewLodRunner;
    signal?: AbortSignal;
    ratio?: number;
  }
): Promise<boolean> {
  const { post, lodRunner, signal, ratio } = options;
  if (signal?.aborted) return false;
  try {
    const lod = await lodRunner(model, ratio, signal ?? new AbortController().signal);
    if (signal?.aborted) return false;
    post(buildLodPreviewMessage(lod, meta));
    return true;
  } catch (err) {
    if (signal?.aborted) return false;
    throw err;
  }
}

/**
 * Shared host flow for the summary card's "Stream surface preview" action
 * (roadmap item 2): read the MDPA file block by block keeping only a bounded
 * geometry sample, then compute and post one complete `lodPreview`. Used by
 * the MDPA provider and the standalone empty-preview shell so both hosts
 * speak the same protocol and honour the same cancellation rules.
 */
import { postLodPreview, PREVIEW_SAMPLE_MAX_CELLS, PREVIEW_SAMPLE_MAX_NODES, type PreviewLodRunner } from "./earlyPreviewHost";
import { streamMdpaPreview } from "./parser/mdpaBlockReader";

export interface StreamedMdpaPreviewOptions {
  fsPath: string;
  fileName: string;
  signal: AbortSignal;
  post: (message: Record<string, unknown>) => void;
  lodRunner: PreviewLodRunner;
  maxSampleCells?: number;
  maxSampleNodes?: number;
  onProgress?: (bytesRead: number, totalBytes: number) => void;
}

/**
 * Runs the block-wise preview. Resolves true when the `lodPreview` was posted,
 * false when cancelled/superseded/failed. A non-abort failure is reported as
 * `lodPreviewError` so the webview re-enables the action and states why.
 */
export async function runStreamedMdpaPreview(options: StreamedMdpaPreviewOptions): Promise<boolean> {
  const { fsPath, fileName, signal, post, lodRunner } = options;
  if (signal.aborted) return false;
  try {
    const sample = await streamMdpaPreview(fsPath, {
      signal,
      maxSampleCells: options.maxSampleCells ?? PREVIEW_SAMPLE_MAX_CELLS,
      maxSampleNodes: options.maxSampleNodes ?? PREVIEW_SAMPLE_MAX_NODES,
      ...(options.onProgress
        ? {
            onProgress: (bytesRead: number, totalBytes: number) => {
              if (!signal.aborted) options.onProgress?.(bytesRead, totalBytes);
            },
          }
        : {}),
    });
    if (signal.aborted) return false;
    if (!sample.model) throw new Error("No geometry could be sampled for a surface preview.");
    return await postLodPreview(
      sample.model,
      {
        streamed: true,
        complete: true,
        fileName,
        bytesRead: sample.bytesRead,
        totalBytes: sample.fileSize,
        totalCells: sample.totalCells,
        totalNodes: sample.totalNodes,
        sampledCells: sample.sampledCells,
        sampledNodes: sample.sampledNodes,
      },
      { post, lodRunner, signal }
    );
  } catch (err) {
    if (signal.aborted) return false;
    const message = err instanceof Error ? err.message : String(err);
    post({ type: "lodPreviewError", message });
    return false;
  }
}

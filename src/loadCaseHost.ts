/**
 * Host-side file loader for load-case combinations and envelopes (roadmap item 54).
 * Reads result files (or specific timeline frames), computes their geometry hash,
 * and checks sibling/parent ProjectParameters.json for nonlinear analysis types.
 * No vscode imports.
 */

import * as fs from "node:fs/promises";
import * as path from "node:path";
import { parseMdpa } from "./parser/mdpaParser";
import { parseMeshFile } from "./parser/meshFileParser";
import { meshExtname } from "./parser/meshFormats";
import { discoverSeriesSteps } from "./parser/fieldSeriesScan";
import {
  computeMeshGeometryHash,
  detectNonlinearAnalysisType,
  LoadedLoadCase,
} from "./parser/loadCaseCombineHost";
import type { MdpaModel } from "./parser/types";

async function readModelAtFrame(
  absPath: string,
  frame: number | undefined,
  signal?: AbortSignal
): Promise<MdpaModel> {
  if (frame !== undefined) {
    const { steps } = await discoverSeriesSteps(absPath, signal);
    if (!Number.isInteger(frame) || frame < 0 || frame >= steps.length) {
      throw new Error(
        `Frame ${frame} is out of range for "${path.basename(absPath)}" (0..${Math.max(0, steps.length - 1)}).`
      );
    }
    return await steps[frame].load(signal);
  }
  if (meshExtname(absPath) === ".mdpa") {
    return parseMdpa(await fs.readFile(absPath, "utf8"));
  }
  return await parseMeshFile(absPath, undefined, { signal });
}

async function readLinearityInfo(
  absPath: string
): Promise<{ analysisType?: string; isNonlinear: boolean }> {
  const dir = path.dirname(absPath);
  const candidates = [
    path.join(dir, "ProjectParameters.json"),
    path.join(path.dirname(dir), "ProjectParameters.json"),
  ];
  for (const candidate of candidates) {
    try {
      const text = await fs.readFile(candidate, "utf8");
      const parsed = JSON.parse(text) as unknown;
      const info = detectNonlinearAnalysisType(parsed);
      if (info.analysisType) return info;
    } catch {
      // Missing or unreadable ProjectParameters.json is not fatal.
    }
  }
  return { isNonlinear: false };
}

export async function loadCaseFromFile(
  filePath: string,
  opts: { frame?: number; label?: string; signal?: AbortSignal } = {}
): Promise<LoadedLoadCase> {
  const absPath = path.resolve(filePath);
  const model = await readModelAtFrame(absPath, opts.frame, opts.signal);
  const meshHash = computeMeshGeometryHash(model);
  const { analysisType, isNonlinear } = await readLinearityInfo(absPath);
  const label = opts.label?.trim() || path.basename(absPath);
  return {
    label,
    path: absPath,
    model,
    meshHash,
    analysisType,
    isNonlinear,
  };
}

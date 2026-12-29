/** Existing isolated-run receipt contract, shared by run tools and result readers.
 * This is provenance, not a second run/process registry. */
import * as path from "node:path";

export const EXECUTION_FILE = ".kkss-execution.json";
/** Pointer index only; run sidecars/receipts remain the shared truth. */
export const RUN_SIDECAR_INDEX_KEY = "kratos.runSidecars";
export type ExecutionState = "dispatching" | "running" | "uncertain" | "succeeded" | "failed" | "cancelled";
export interface ExecutionArtifact {
  role: string;
  path: string;
  revision?: string;
  revisionUnavailable?: string;
  /** Portable content/path/timeline closure for directory-backed mesh sources.
   * Pin at completion, never rebuild it from a later status poll. */
  inventoryRevision?: string;
  inventoryUnavailable?: string;
}
export interface ExecutionReceipt {
  outputFindings?: string[];
  resources?: { requestedThreads: number; effectiveThreads?: number };
  version: 1;
  requestId: string;
  ownerId: string;
  jobId?: string;
  state: ExecutionState;
  runDirectory: string;
  meshPath: string;
  createdAt: number;
  updatedAt: number;
  artifacts: ExecutionArtifact[];
  message?: string;
}
export const executionFilePath = (directory: string): string => path.join(path.resolve(directory), EXECUTION_FILE);
export const terminalExecution = (receipt: ExecutionReceipt): boolean => ["succeeded","failed","cancelled"].includes(receipt.state);

/** Only rebase paths that the recorded run directory owns. */
export function parseExecutionReceipt(text: string, directory: string): ExecutionReceipt | undefined {
  let raw: unknown;
  try { raw = JSON.parse(text); } catch { return undefined; }
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return undefined;
  const value = raw as Partial<ExecutionReceipt>;
  if (value.version !== 1 || typeof value.requestId !== "string" || !value.requestId || typeof value.ownerId !== "string" || !value.ownerId ||
      typeof value.runDirectory !== "string" || !value.runDirectory || typeof value.meshPath !== "string" || !value.meshPath ||
      !["dispatching", "running", "uncertain", "succeeded", "failed", "cancelled"].includes(String(value.state))) return undefined;
  const currentDirectory = path.resolve(directory), recordedDirectory = path.resolve(value.runDirectory);
  const relocate = (file: string): string => {
    const absolute = path.resolve(file), relative = path.relative(recordedDirectory, absolute);
    return relative !== ".." && !relative.startsWith(`..${path.sep}`) && !path.isAbsolute(relative)
      ? path.resolve(currentDirectory, relative) : absolute;
  };
  return {
    ...(value as ExecutionReceipt), runDirectory: currentDirectory, meshPath: relocate(value.meshPath),
    artifacts: Array.isArray(value.artifacts) ? value.artifacts.filter((artifact): artifact is ExecutionArtifact =>
      !!artifact && typeof artifact.role === "string" && typeof artifact.path === "string").map(artifact => ({ ...artifact, path: relocate(artifact.path) })) : [],
  };
}

/** User-supplied legacy evidence format (roadmap item 19): an explicit JSON
 * file that records past ownership and content revisions for a run whose
 * original receipt was never produced or lost. It is never inferred from
 * today's bytes, paths, frame indices or entity IDs; an absent, partial or
 * mismatched document leaves the result unverified or unresolved. Paths are
 * relative to the evidence file's directory (which must contain every
 * recorded mesh/result/companion file). */
export const LEGACY_EVIDENCE_FILE = ".kkss-legacy-evidence.json";
const SHA256 = /^sha256:[a-f0-9]{64}$/;
export interface LegacyEvidence {
  version: 1;
  kind: "kkss-legacy-evidence";
  run: { runId: string; ownerId: string; requestId: string; state: ExecutionState };
  evidence: { source: string; recordedAt?: string };
  mesh: { path: string; revision: string };
  artifacts: { role: "result" | "result-companion"; path: string; revision: string; inventoryRevision?: string }[];
}
export function parseLegacyEvidence(text: string, directory: string): LegacyEvidence | undefined {
  let raw: unknown;
  try { raw = JSON.parse(text); } catch { return undefined; }
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return undefined;
  const value = raw as Partial<LegacyEvidence>;
  const nonEmpty = (v: unknown): v is string => typeof v === "string" && v.trim().length > 0 && v.length <= 4096;
  if (value.version !== 1 || value.kind !== "kkss-legacy-evidence") return undefined;
  const run = value.run, evidence = value.evidence, mesh = value.mesh, artifacts = value.artifacts;
  if (!run || typeof run !== "object" || !nonEmpty(run.runId) || !nonEmpty(run.ownerId) || !nonEmpty(run.requestId) ||
      !["dispatching", "running", "uncertain", "succeeded", "failed", "cancelled"].includes(String(run.state))) return undefined;
  if (!evidence || typeof evidence !== "object" || !nonEmpty(evidence.source) ||
      (evidence.recordedAt !== undefined && (!nonEmpty(evidence.recordedAt) || !Number.isFinite(Date.parse(evidence.recordedAt))))) return undefined;
  if (!mesh || typeof mesh !== "object" || !nonEmpty(mesh.path) || !SHA256.test(String(mesh.revision))) return undefined;
  if (!Array.isArray(artifacts) || !artifacts.length || artifacts.length > 50000) return undefined;
  const root = path.resolve(directory);
  const inside = (file: string): string | undefined => {
    if (!nonEmpty(file)) return undefined;
    const abs = path.resolve(root, file), rel = path.relative(root, abs);
    if (rel === "" || rel === ".." || rel.startsWith(`..${path.sep}`) || path.isAbsolute(rel)) return undefined;
    return abs;
  };
  const meshPath = inside(mesh.path);
  if (!meshPath) return undefined;
  const seen = new Set<string>([meshPath]);
  const normalized: LegacyEvidence["artifacts"] = [];
  for (const a of artifacts) {
    if (!a || typeof a !== "object" || (a.role !== "result" && a.role !== "result-companion") ||
        !nonEmpty(a.revision) || !SHA256.test(a.revision) ||
        (a.inventoryRevision !== undefined && !SHA256.test(String(a.inventoryRevision)))) return undefined;
    const file = inside(a.path);
    if (!file || seen.has(file)) return undefined;
    seen.add(file);
    normalized.push({ role: a.role, path: file, revision: a.revision, ...(a.inventoryRevision ? { inventoryRevision: a.inventoryRevision } : {}) });
  }
  if (!normalized.some(a => a.role === "result")) return undefined;
  if (!inside(mesh.path)) return undefined;
  return {
    version: 1, kind: "kkss-legacy-evidence",
    run: { runId: run.runId, ownerId: run.ownerId, requestId: run.requestId, state: run.state },
    evidence: { source: evidence.source, ...(evidence.recordedAt !== undefined ? { recordedAt: evidence.recordedAt } : {}) },
    mesh: { path: meshPath, revision: mesh.revision },
    artifacts: normalized,
  };
}
/** Builds the same in-memory receipt contract for a validated legacy evidence document; the record path stays the evidence file. */
export function legacyEvidenceReceipt(evidence: LegacyEvidence, directory: string): ExecutionReceipt {
  const runDirectory = path.resolve(directory);
  const recorded = evidence.evidence.recordedAt ? Date.parse(evidence.evidence.recordedAt) : 0;
  const createdAt = Number.isFinite(recorded) ? recorded : 0;
  return {
    version: 1, requestId: evidence.run.requestId, ownerId: evidence.run.ownerId, jobId: evidence.run.runId,
    state: evidence.run.state, runDirectory, meshPath: evidence.mesh.path, createdAt, updatedAt: createdAt,
    artifacts: [{ role: "mesh", path: evidence.mesh.path, revision: evidence.mesh.revision }, ...evidence.artifacts.map(a => ({ ...a }))],
    message: `Legacy evidence imported from "${evidence.evidence.source}"${evidence.evidence.recordedAt ? ` (recorded ${evidence.evidence.recordedAt})` : ""}.`,
  };
}

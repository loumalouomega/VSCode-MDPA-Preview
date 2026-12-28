// Read only the identity needed to check the provenance of plotted results.
interface RunIdentity {
  runId: string;
  ownerId?: string;
  requestId?: string;
  meshFile: string;
  status: string;
}

export function parseRunJson(text: string): { sidecar?: RunIdentity; warnings: string[] } {
  let raw;
  try {
    raw = JSON.parse(text);
  } catch {
    return { warnings: ["Invalid run record JSON."] };
  }
  if (!raw || typeof raw.runId !== "string" || !raw.runId || typeof raw.meshFile !== "string" ||
      !["starting", "running", "finished", "failed", "cancelled", "detached", "orphaned"].includes(raw.status) ||
      [raw.ownerId, raw.requestId].some(id => id !== undefined && typeof id !== "string")) {
    return { warnings: ["Invalid run identity."] };
  }
  return { sidecar: raw, warnings: raw.version === 1 ? [] : ["Unsupported run record version."] };
}

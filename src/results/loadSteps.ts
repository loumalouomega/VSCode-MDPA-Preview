/** What a result series of a load-stepped case needs to show the load each step carries. */
export interface LoadStepInfo {
  steps: number;
  controlType: "step" | "time";
  start: number;
  span: number;
}
export function loadShareOfLabel(info: LoadStepInfo, label: string): number | undefined {
  const n = label.trim() === "" ? Number.NaN : Number(label);
  if (!Number.isFinite(n)) return undefined;
  const share = info.controlType === "step" ? n / info.steps : (n - info.start) / info.span;
  return Math.min(1, Math.max(0, share));
}

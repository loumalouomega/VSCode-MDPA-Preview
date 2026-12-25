// Floating "Repair mesh" panel powered by meshio++ 22.0.0 (`diagnose`,
// `repairLadder`, and individual repair steps). Matches the visual vocabulary
// of `qualityPanel.ts` and uses the viewer's `--ui-*` / `--vscode-*` tokens so
// it stays readable in dark, light, and high-contrast themes.

import type { DiagnoseSummary, RepairStepName } from "../src/parser/repairLadder";
import { TOOLBAR_ICONS } from "../src/toolbarIcons";
import { glyph } from "../src/uiGlyphs";
import { t } from "../src/parser/i18n/runtime";

export interface RepairPanelResult {
  message: string;
  beforeVerdict?: "clean" | "repairable" | "defective";
  afterVerdict?: "clean" | "repairable" | "defective";
  rounds?: number;
  steps?: { round: number; step: string; defectsRemain: boolean; skipped: { what: string; reason: string }[]; warnings: string[] }[];
  facesAdded?: number;
  canUndo?: boolean;
}

export interface RepairPanelState {
  status: "idle" | "diagnosing" | "repairing" | "ready" | "error" | "empty";
  error?: string;
  diagnosis?: DiagnoseSummary | null;
  lastResult?: RepairPanelResult | null;
  skipIntersections: boolean;
  fallback: "none" | "local" | "full";
  maxHoleSize: number;
  hasSurface: boolean;
  hasVolume: boolean;
}

export interface RepairPanelHandlers {
  onClose(): void;
  onDiagnose(opts: { skipIntersections: boolean }): void;
  onRepair(opts: { fallback: "none" | "local" | "full"; maxHoleSize: number; skipIntersections: boolean }): void;
  onStep(step: RepairStepName): void;
  onUndo(): void;
}

const VERDICT_META: Record<
  "clean" | "repairable" | "defective",
  { label: string; cls: string; icon: string; detail: string }
> = {
  clean: {
    label: "Clean",
    cls: "ok",
    icon: TOOLBAR_ICONS.check,
    detail: "No surface or volume defects reported.",
  },
  repairable: {
    label: "Repairable",
    cls: "warn",
    icon: TOOLBAR_ICONS.warning,
    detail: "Defects found that the repair ladder can mend automatically.",
  },
  defective: {
    label: "Defective",
    cls: "fail",
    icon: TOOLBAR_ICONS.warning,
    detail: "Defects remain that may need a wrap fallback or manual inspection.",
  },
};

const ADVANCED_STEPS: readonly { step: RepairStepName; label: string; title: string }[] = [
  { step: "stitch", label: "Stitch edges", title: "Join nearby open boundary edges and split T-junctions" },
  { step: "splitNonManifold", label: "Split non-manifold", title: "Separate non-manifold edges and bowtie vertices" },
  { step: "fixCellOrientation", label: "Fix orientation", title: "Orient neighbouring faces and volume cells consistently" },
  { step: "fillHoles", label: "Fill holes", title: "Close bounded holes with curved patches refined to the rim" },
  { step: "removeDegenerateFaces", label: "Remove needles / caps", title: "Collapse thin needle and cap triangles while preserving features" },
  { step: "resolveSelfIntersections", label: "Resolve self-intersections", title: "Remove intersecting face rings and re-close the openings" },
  { step: "wrap", label: "Wrap surface", title: "Rebuild a watertight shell on a lattice (discards original topology)" },
];

export function renderRepairPanel(
  container: HTMLElement,
  state: RepairPanelState,
  handlers: RepairPanelHandlers
): void {
  container.textContent = "";
  container.setAttribute("role", "dialog");
  container.setAttribute("aria-label", t("Repair mesh"));

  // --- header ---
  const header = document.createElement("div");
  header.className = "quality-header repair-header";

  const title = document.createElement("div");
  title.className = "quality-title";
  title.textContent = t("Repair mesh");
  header.appendChild(title);

  const closeBtn = document.createElement("button");
  closeBtn.type = "button";
  closeBtn.className = "quality-close";
  closeBtn.title = t("Close");
  closeBtn.setAttribute("aria-label", t("Close"));
  closeBtn.innerHTML = glyph("x");
  closeBtn.addEventListener("click", () => handlers.onClose());
  header.appendChild(closeBtn);
  container.appendChild(header);

  const busy = state.status === "diagnosing" || state.status === "repairing";

  // --- empty state ---
  if (state.status === "empty" || (!state.hasSurface && !state.hasVolume)) {
    const empty = document.createElement("div");
    empty.className = "repair-empty";
    empty.textContent = t("Load a surface or volume mesh to check and repair it.");
    container.appendChild(empty);
    return;
  }

  // --- verdict banner ---
  if (state.status === "diagnosing") {
    const v = document.createElement("div");
    v.className = "quality-verdict repair-busy";
    v.textContent = t("Diagnosing mesh…");
    container.appendChild(v);
  } else if (state.status === "repairing") {
    const v = document.createElement("div");
    v.className = "quality-verdict repair-busy";
    v.textContent = t("Repairing mesh…");
    container.appendChild(v);
  } else if (state.status === "error") {
    const v = document.createElement("div");
    v.className = "quality-verdict fail";
    v.textContent = state.error || t("Repair check failed.");
    container.appendChild(v);
  } else if (state.diagnosis) {
    const meta = VERDICT_META[state.diagnosis.verdict];
    const v = document.createElement("div");
    v.className = `quality-verdict ${meta.cls}`;
    v.innerHTML =
      `<span class="toolbar-icon">${meta.icon}</span> ` +
      `<strong>${t(meta.label)}</strong> · ${t(meta.detail)}`;
    container.appendChild(v);
  }

  // --- diagnosis section ---
  const diagSection = document.createElement("div");
  diagSection.className = "repair-section";

  const diagBar = document.createElement("div");
  diagBar.className = "repair-row";

  const skipLabel = document.createElement("label");
  skipLabel.className = "repair-check";
  skipLabel.title = t("Skip the self-intersection check for faster results on large meshes.");
  const skipInput = document.createElement("input");
  skipInput.type = "checkbox";
  skipInput.checked = state.skipIntersections;
  skipInput.disabled = busy;
  const skipText = document.createElement("span");
  skipText.textContent = t("Skip intersections");
  skipLabel.append(skipInput, skipText);

  const checkBtn = document.createElement("button");
  checkBtn.type = "button";
  checkBtn.className = "repair-btn-secondary";
  checkBtn.textContent = state.diagnosis ? t("Re-check") : t("Diagnose");
  checkBtn.disabled = busy;
  checkBtn.addEventListener("click", () => handlers.onDiagnose({ skipIntersections: skipInput.checked }));

  diagBar.append(skipLabel, checkBtn);
  diagSection.appendChild(diagBar);

  if (state.diagnosis) {
    if (state.diagnosis.defects.length > 0) {
      const list = document.createElement("ul");
      list.className = "repair-defects";
      for (const d of state.diagnosis.defects) {
        const li = document.createElement("li");
        li.className = "repair-defect-row";
        const name = document.createElement("span");
        name.textContent = t(d.label);
        const count = document.createElement("span");
        count.className = "repair-defect-count";
        count.textContent = d.count.toLocaleString();
        li.append(name, count);
        list.appendChild(li);
      }
      diagSection.appendChild(list);
    } else {
      const ok = document.createElement("div");
      ok.className = "repair-note";
      ok.textContent = t("No defects found.");
      diagSection.appendChild(ok);
    }
    if (state.diagnosis.skipped.length > 0) {
      const sk = document.createElement("div");
      sk.className = "repair-note";
      sk.textContent = t("Skipped: ") + state.diagnosis.skipped.map((s) => `${s.what} (${s.reason})`).join("; ");
      diagSection.appendChild(sk);
    }
  }
  container.appendChild(diagSection);

  // --- repair controls ---
  const repairSection = document.createElement("div");
  repairSection.className = "repair-section";

  const optsRow = document.createElement("div");
  optsRow.className = "repair-row";

  const fbLabel = document.createElement("label");
  fbLabel.className = "repair-field";
  const fbText = document.createElement("span");
  fbText.textContent = t("Fallback");
  const fbSelect = document.createElement("select");
  fbSelect.className = "repair-input";
  fbSelect.setAttribute("aria-label", t("Fallback mode"));
  fbSelect.disabled = busy;
  for (const [val, label] of [
    ["none", "None"],
    ["local", "Local wrap"],
    ["full", "Full wrap"],
  ] as const) {
    const opt = document.createElement("option");
    opt.value = val;
    opt.textContent = t(label);
    if (val === state.fallback) opt.selected = true;
    fbSelect.appendChild(opt);
  }
  fbLabel.append(fbText, fbSelect);

  const holeLabel = document.createElement("label");
  holeLabel.className = "repair-field";
  const holeText = document.createElement("span");
  holeText.textContent = t("Max hole size");
  const holeInput = document.createElement("input");
  holeInput.type = "number";
  holeInput.className = "repair-input";
  holeInput.min = "0";
  holeInput.step = "0.05";
  holeInput.value = String(state.maxHoleSize);
  holeInput.disabled = busy;
  holeInput.title = t("Largest hole to close, as a fraction of the bounding-box diagonal (0 = no limit).");
  holeLabel.append(holeText, holeInput);

  optsRow.append(fbLabel, holeLabel);
  repairSection.appendChild(optsRow);

  const wrapWarn = document.createElement("div");
  wrapWarn.className = "repair-warning";
  wrapWarn.textContent = t("Wrap fallback rebuilds the shell and discards original topology.");
  wrapWarn.style.display = fbSelect.value === "none" ? "none" : "";
  fbSelect.addEventListener("change", () => {
    wrapWarn.style.display = fbSelect.value === "none" ? "none" : "";
  });
  repairSection.appendChild(wrapWarn);

  const actionRow = document.createElement("div");
  actionRow.className = "repair-row";

  const repairBtn = document.createElement("button");
  repairBtn.type = "button";
  repairBtn.className = "repair-btn-primary";
  repairBtn.textContent = busy ? t("Working…") : t("Repair mesh");
  repairBtn.disabled = busy;
  repairBtn.addEventListener("click", () => {
    const parsed = Number(holeInput.value);
    const maxHoleSize = Number.isFinite(parsed) && parsed >= 0 ? parsed : 0.1;
    handlers.onRepair({
      fallback: fbSelect.value as "none" | "local" | "full",
      maxHoleSize,
      skipIntersections: skipInput.checked,
    });
  });
  actionRow.appendChild(repairBtn);

  if (state.lastResult?.canUndo) {
    const undoBtn = document.createElement("button");
    undoBtn.type = "button";
    undoBtn.className = "repair-btn-secondary";
    undoBtn.textContent = t("Undo");
    undoBtn.disabled = busy;
    undoBtn.addEventListener("click", () => handlers.onUndo());
    actionRow.appendChild(undoBtn);
  }
  repairSection.appendChild(actionRow);

  if (state.lastResult) {
    const res = document.createElement("div");
    res.className = "repair-result";
    const msg = document.createElement("div");
    msg.textContent = state.lastResult.message;
    res.appendChild(msg);
    if (state.lastResult.steps && state.lastResult.steps.length > 0) {
      const stepsEl = document.createElement("ul");
      stepsEl.className = "repair-steps";
      for (const s of state.lastResult.steps) {
        const li = document.createElement("li");
        li.textContent = `R${s.round} · ${s.step}` + (s.defectsRemain ? ` (${t("defects remain")})` : "");
        stepsEl.appendChild(li);
      }
      res.appendChild(stepsEl);
    }
    repairSection.appendChild(res);
  }
  container.appendChild(repairSection);

  // --- Advanced fold ---
  const adv = document.createElement("details");
  adv.className = "repair-advanced";
  const summary = document.createElement("summary");
  summary.textContent = t("Advanced steps");
  adv.appendChild(summary);

  const stepGrid = document.createElement("div");
  stepGrid.className = "repair-step-grid";
  for (const s of ADVANCED_STEPS) {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "repair-btn-secondary";
    btn.textContent = t(s.label);
    btn.title = t(s.title);
    btn.disabled = busy;
    btn.addEventListener("click", () => handlers.onStep(s.step));
    stepGrid.appendChild(btn);
  }
  adv.appendChild(stepGrid);
  container.appendChild(adv);
}

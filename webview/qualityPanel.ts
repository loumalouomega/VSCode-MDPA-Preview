// Renders the mesh-quality report as a floating panel: a verdict header plus one
// card per metric, each with a min/mean/max line, a stacked band bar and a
// canvas histogram. Pure DOM + Canvas 2D — no charting library (none is bundled
// and the webview CSP forbids loading one from a CDN).

import type { FreeMotionsResult } from "../src/parser/freeMotions";
import type { TopologyCheck } from "../src/parser/topologyChecks";
import { ANALYSIS_EXPORT_ID_LIMIT } from "../src/parser/analysisExport";
import { MetricResult, QualityBand, QualityReport } from "../src/parser/meshQuality";
import { TOOLBAR_ICONS } from "../src/toolbarIcons";
import { glyph } from "../src/uiGlyphs";
import { setupChartCanvas } from "./panelWidgets";
import { t } from "../src/parser/i18n/runtime";

export interface QualityPanelHandlers {
  onClose(): void;
  onHighlight(metricKey: string): void;
  onClearHighlight(): void;
  onColorBy?(metricKey: string): void;
  onClearColorBy?(): void;
  onFrame(metricKey: string): void;
  /** Step through the metric's bad elements worst-first (roadmap item 93). */
  onStepWorst?(metricKey: string, direction: -1 | 1): void;
  onExport(): void;
  onSelectCheck?(check: TopologyCheck): void;
  /** The motions the case's supports leave free (absent without a case). */
  onFreeMotions?(): FreeMotionsResult | string;
  onPlayMotion?(variable: string, description: string): void;
  onGate?(require: string, maxInverted: number, maxDegenerate: number): void;
}

const BAND_COLOR: Record<QualityBand, string> = {
  good: "#2ea043",
  acceptable: "#d4a72c",
  bad: "#db6d28",
  unacceptable: "#cf222e",
};

const BAND_LABEL: Record<QualityBand, string> = {
  good: "Good",
  acceptable: "Acceptable",
  bad: "Bad",
  unacceptable: "Unacceptable",
};

const BANDS: QualityBand[] = ["good", "acceptable", "bad", "unacceptable"];

function fmt(v: number): string {
  if (!Number.isFinite(v)) return "–";
  if (v === 0) return "0";
  const a = Math.abs(v);
  if (a >= 1000 || a < 0.01) return v.toExponential(2);
  return v.toFixed(2);
}

export function renderQualityPanel(
  container: HTMLElement,
  report: QualityReport,
  handlers: QualityPanelHandlers,
  checks: TopologyCheck[] = []
): void {
  container.textContent = "";
  // Track which metric currently drives the highlight overlay.
  let activeHighlight: string | null = null;

  // --- header ---
  const header = document.createElement("div");
  header.className = "quality-header";

  const title = document.createElement("div");
  title.className = "quality-title";
  title.textContent = t("Mesh Quality");
  header.appendChild(title);

  const closeBtn = document.createElement("button");
  closeBtn.className = "quality-close";
  closeBtn.title = t("Close");
  closeBtn.innerHTML = glyph("x");
  closeBtn.addEventListener("click", () => handlers.onClose());
  header.appendChild(closeBtn);

  container.appendChild(header);

  if (handlers.onGate) {
    const form=document.createElement("div");
    const threshold=document.createElement("input");threshold.placeholder="scaled_jacobian >= 0.2";threshold.setAttribute("aria-label",t("Quality thresholds"));
    const inverted=document.createElement("input"),degenerate=document.createElement("input");
    for(const [input,label] of [[inverted,"Allowed inverted cells"],[degenerate,"Allowed degenerate cells"]] as const) { input.type="number";input.value="0";input.setAttribute("aria-label",label);input.title=label; }
    const button=document.createElement("button");button.textContent=t("Check quality gate");button.onclick=()=>handlers.onGate?.(threshold.value,Number(inverted.value),Number(degenerate.value));
    const result=document.createElement("pre");result.id="quality-gate-result";result.style.whiteSpace="pre-wrap";
    form.append(threshold,inverted,degenerate,button,result);container.append(form);
  }

  const verdict = document.createElement("div");
  verdict.className = `quality-verdict ${report.overallOk ? "ok" : "fail"}`;
  verdict.innerHTML =
    `<span class="toolbar-icon">${report.overallOk ? TOOLBAR_ICONS.check : TOOLBAR_ICONS.warning}</span> ` +
    (report.overallOk
      ? "Mesh quality criteria satisfied"
      : "Quality criteria not satisfied");
  container.appendChild(verdict);

  const summary = document.createElement("div");
  summary.className = "quality-summary";
  const typeStr = report.elementTypes.join(", ") || "—";
  summary.textContent = t("{a} / {b} elements analysed · {types}", { a: report.analyzedCount.toLocaleString(), b: report.elementCount.toLocaleString(), types: typeStr });
  container.appendChild(summary);

  if (report.analyzedCount === 0) {
    const empty = document.createElement("div");
    empty.className = "quality-summary";
    empty.textContent =
      "No surface or volume elements to analyse (lines/points carry no quality metrics).";
    container.appendChild(empty);
    return;
  }

  // --- one card per metric ---
  for (const m of report.metrics) {
    container.appendChild(buildCard(m, handlers, () => activeHighlight, (k) => (activeHighlight = k)));
  }

  if (handlers.onFreeMotions) container.appendChild(freeMotionsCard(handlers));

  for (const check of checks) {
    const count = check.elements.length + check.conditions.length;
    const card = document.createElement("div");
    card.className = "quality-card";
    const name = document.createElement("div");
    name.className = "quality-card-name";
    name.textContent = t(check.label);
    const found = document.createElement("div");
    found.className = "quality-range";
    found.textContent = count ? t("{n} found", { n: count.toLocaleString() }) : t("none found");
    card.append(name, found);
    if (count && handlers.onSelectCheck) {
      const select = document.createElement("button");
      select.className = "quality-color-btn";
      select.textContent = t("Save as selection");
      select.title = t("Highlights them, ready to become a SubModelPart");
      select.addEventListener("click", () => handlers.onSelectCheck?.(check));
      card.appendChild(select);
    }
    container.appendChild(card);
  }

  // --- export (id lists over the cap arrive truncated; counts stay whole) ---
  const actions = document.createElement("div");
  actions.className = "quality-actions";
  const save = document.createElement("button");
  save.textContent = t("Export CSV");
  save.title = t("Aggregates plus the first {n} bad-element ids per metric", { n: ANALYSIS_EXPORT_ID_LIMIT });
  save.addEventListener("click", () => handlers.onExport());
  actions.appendChild(save);
  container.appendChild(actions);
}

function buildCard(
  m: MetricResult,
  handlers: QualityPanelHandlers,
  getActive: () => string | null,
  setActive: (k: string | null) => void
): HTMLElement {
  const card = document.createElement("div");
  card.className = "quality-card";

  const name = document.createElement("div");
  name.className = "quality-card-name";
  name.textContent = m.label + (m.unit ? ` (${m.unit})` : "");
  card.appendChild(name);

  const range = document.createElement("div");
  range.className = "quality-range";
  range.textContent = `min ${fmt(m.min)} · mean ${fmt(m.mean)} · max ${fmt(m.max)}`;
  card.appendChild(range);

  // Stacked band bar.
  const bar = document.createElement("div");
  bar.className = "quality-bandbar";
  for (const band of BANDS) {
    const pct = m.bandPct[band];
    if (pct <= 0) continue;
    const seg = document.createElement("div");
    seg.className = "quality-bandseg";
    seg.style.width = `${pct}%`;
    seg.style.background = BAND_COLOR[band];
    seg.title = `${BAND_LABEL[band]}: ${m.bands[band].toLocaleString()} (${pct.toFixed(1)}%)`;
    bar.appendChild(seg);
  }
  card.appendChild(bar);

  // Legend with counts.
  const legend = document.createElement("div");
  legend.className = "quality-legend";
  for (const band of BANDS) {
    if (m.bands[band] === 0) continue;
    const item = document.createElement("span");
    item.className = "quality-legend-item";
    const dot = document.createElement("span");
    dot.className = "quality-dot";
    dot.style.background = BAND_COLOR[band];
    item.appendChild(dot);
    item.appendChild(
      document.createTextNode(`${BAND_LABEL[band]} ${m.bandPct[band].toFixed(1)}%`)
    );
    legend.appendChild(item);
  }
  card.appendChild(legend);

  // Histogram canvas.
  const canvas = document.createElement("canvas");
  canvas.className = "quality-hist";
  card.appendChild(canvas);
  // Defer draw until in the DOM so clientWidth is known.
  requestAnimationFrame(() => drawHistogram(canvas, m));

  // Highlight / frame / color-by actions for per-element metrics.
  if (m.perElement && (m.badEntityIds.length > 0 || handlers.onColorBy)) {
    const actions = document.createElement("div");
    actions.className = "quality-actions";
    actions.dataset.metric = m.key;

    if (handlers.onColorBy) {
      const cb = document.createElement("button");
      cb.className = "quality-color-btn";
      cb.textContent = t("Color by");
      cb.title = t("Color mesh elements by {label}", { label: m.label });
      cb.addEventListener("click", () => {
        const wasActive = cb.classList.contains("active");
        document.querySelectorAll(".quality-color-btn").forEach((el) => el.classList.remove("active"));
        if (wasActive) {
          handlers.onClearColorBy?.();
        } else {
          cb.classList.add("active");
          handlers.onColorBy?.(m.key);
        }
      });
      actions.appendChild(cb);
    }

    if (m.badEntityIds.length > 0) {
      const hl = document.createElement("button");
      hl.className = "quality-highlight-btn";
      hl.textContent = t("Highlight bad ({n})", { n: m.badEntityIds.length });
      hl.classList.toggle("active", getActive() === m.key);
      hl.addEventListener("click", () => {
        if (getActive() === m.key) {
          handlers.onClearHighlight();
          setActive(null);
        } else {
          handlers.onHighlight(m.key);
          setActive(m.key);
        }
        syncHighlightButtons(getActive());
      });
      actions.appendChild(hl);

      const frame = document.createElement("button");
      frame.textContent = t("Frame");
      frame.title = t("Zoom to bad elements");
      frame.addEventListener("click", () => {
        handlers.onHighlight(m.key);
        setActive(m.key);
        handlers.onFrame(m.key);
        syncHighlightButtons(getActive());
      });
      actions.appendChild(frame);

      if (handlers.onStepWorst) {
        const prev = document.createElement("button");
        prev.textContent = t("◂ Previous");
        prev.title = t("Step to the next-worst {label} element", { label: m.label });
        prev.addEventListener("click", () => handlers.onStepWorst?.(m.key, -1));
        actions.appendChild(prev);

        const pos = document.createElement("span");
        pos.className = "quality-worst-pos";
        pos.dataset.worstPos = m.key;
        pos.textContent = `– / ${m.badEntityIds.length.toLocaleString()}`;
        actions.appendChild(pos);

        const next = document.createElement("button");
        next.textContent = t("Next ▸");
        next.title = t("Step to the worst {label} element first", { label: m.label });
        next.addEventListener("click", () => handlers.onStepWorst?.(m.key, 1));
        actions.appendChild(next);
      }
    }

    card.appendChild(actions);
  }

  return card;
}

// Reflects the single active highlight across every metric's toggle button.
function syncHighlightButtons(activeKey: string | null): void {
  document.querySelectorAll<HTMLElement>(".quality-actions").forEach((el) => {
    const btn = el.querySelector(".quality-highlight-btn");
    btn?.classList.toggle("active", el.dataset.metric === activeKey);
  });
}

function drawHistogram(canvas: HTMLCanvasElement, m: MetricResult): void {
  // 90 must match `.quality-hist { height }` in style.css.
  const setup = setupChartCanvas(canvas, 90);
  if (!setup) return;
  const { ctx, w: cssW, h: cssH } = setup;

  const { counts, bandOfBin, edges } = m.histogram;
  const n = counts.length;
  const maxCount = Math.max(1, ...counts);
  const padL = 4;
  const padR = 4;
  const padTop = 4;
  const axisH = 14;
  const plotW = cssW - padL - padR;
  const plotH = cssH - padTop - axisH;
  const barW = plotW / n;

  for (let i = 0; i < n; i++) {
    const h = (counts[i] / maxCount) * plotH;
    const x = padL + i * barW;
    const y = padTop + (plotH - h);
    ctx.fillStyle = BAND_COLOR[bandOfBin[i]];
    ctx.fillRect(x, y, Math.max(1, barW - 0.5), h);
  }

  // Min / max axis labels.
  ctx.fillStyle = "rgba(150,150,150,0.9)";
  ctx.font = "9px var(--vscode-font-family, sans-serif)";
  ctx.textBaseline = "bottom";
  ctx.textAlign = "left";
  ctx.fillText(fmt(edges[0]), padL, cssH);
  ctx.textAlign = "right";
  ctx.fillText(fmt(edges[edges.length - 1]), cssW - padR, cssH);
}

function freeMotionsCard(handlers: QualityPanelHandlers): HTMLElement {
  const card = document.createElement("div");
  card.className = "quality-card";
  const name = document.createElement("div");
  name.className = "quality-card-name";
  name.textContent = t("Free motions");
  const button = document.createElement("button");
  button.className = "quality-color-btn";
  button.textContent = t("Show what the supports allow");
  const list = document.createElement("div");
  const line = (text: string): HTMLElement => {
    const div = document.createElement("div");
    div.className = "quality-range";
    div.textContent = text;
    list.appendChild(div);
    return div;
  };
  button.addEventListener("click", () => {
    list.textContent = "";
    const result = handlers.onFreeMotions?.();
    if (result === undefined || typeof result === "string") {
      line(result ?? "");
      return;
    }
    let field = 0;
    result.bodies.forEach((body, i) => {
      if (result.bodies.length > 1) line(t("Body {n}", { n: i + 1 }));
      if (body.motions.length === 0) line(t("No free motion: the supports hold it."));
      for (const motion of body.motions) {
        const variable = result.fields[field++].variable;
        const row = line(motion.description);
        const play = document.createElement("button");
        play.className = "quality-color-btn";
        play.textContent = t("Play");
        play.setAttribute("aria-label", t("Play: {motion}", { motion: motion.description }));
        play.addEventListener("click", () => handlers.onPlayMotion?.(variable, motion.description));
        row.append(" ", play);
      }
    });
    for (const part of result.unread) line(t("Support not read: {part}", { part }));
    line(t("What the supports allow, not a solved result. A hinge inside a body is not detected."));
  });
  card.append(name, button, list);
  return card;
}

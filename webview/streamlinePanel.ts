/**
 * The Streamlines panel — trace steady streamlines of a Nodal vector field
 * through the CURRENT frame, draw them over the mesh, and export them.
 *
 * Pure DOM in the `.meshsize-*` / `.series-toolbar` chrome the other analysis
 * panels share. Like the Field integrals and Line probe panels it does not
 * compute: the trace runs on the host in a worker thread (`meshAnalysis` kind
 * `streamlines`, per-seed progress, cancellation keeps the partial result) and
 * `main.ts` feeds the answer back. The form lives in `StreamlineForm` (text, so
 * a half-typed value survives a re-render) and every decision about it is in
 * `src/parser/streamlineForm.ts`, where it is unit-tested. Styling (lines vs.
 * tubes) is view-only: the export still writes line cells.
 *
 * Inputs write straight into the shared form object and do NOT re-render — only
 * a result, a seed-kind change or a busy flip does — so typing is never
 * interrupted and a resize or reply cannot eat a draft.
 */

import { t } from "../src/parser/i18n/runtime";
import { glyph } from "../src/uiGlyphs";
import type {
  StreamDirection,
  StreamlineForm,
  StreamlineStyle,
  StreamSeedKind,
  StreamTraceMode,
} from "../src/parser/streamlineForm";
import {
  STREAMLINE_LINE_WIDTHS,
  STREAMLINE_TUBE_RADIUS_FRACTIONS,
  STREAMLINE_TUBE_SIDES,
} from "../src/parser/streamlineForm";

export interface StreamlinePanelState {
  form: StreamlineForm;
  /** Nodal fields with 2 or 3 components. */
  variables: string[];
  /** Stress tensor fields, on the nodes or the elements. */
  tensors: string[];
  /** SubModelPart paths, for seeding from a part. */
  parts: string[];
  /** True when the open result is a multi-frame time series (enables Pathlines/Streaklines). */
  hasTimeline?: boolean;
  /** True when the Selection panel has nodes or elements selected. */
  hasSelection?: boolean;
  busy: boolean;
  /** Per-seed progress of the in-flight trace (a worker posts it live). */
  progress?: { done: number; total: number };
  /** View-only line/tube styling for the overlay. */
  style: StreamlineStyle;
  /** Why the overlay fell back to lines (tube budget), if it did. */
  styleNote?: string;
  /** True while the drawn overlay exists (enables Clear and Export). */
  hasResult: boolean;
  /** True while a viewport click adds a seed point. */
  picking: boolean;
  /** How the last trace ended, or why it could not run. */
  summary?: string;
  isError?: boolean;
}

export interface StreamlinePanelHandlers {
  onClose(): void;
  onSeedKind(kind: StreamSeedKind): void;
  onTraceMode?(mode: StreamTraceMode): void;
  onTrace(): void;
  onCancel(): void;
  onClear(): void;
  onExport(): void;
  onTogglePick(): void;
  onStyle(style: StreamlineStyle): void;
  onUseClipPlane(): void;
}

const SEED_LABELS: Record<StreamSeedKind, string> = {
  mesh: "Whole mesh",
  points: "Points",
  line: "Line",
  plane: "Plane",
  part: "SubModelPart",
  partFaces: "Part faces",
  selection: "Selection",
};

/** Localized seed-kind labels (the record above stays the English source text). */
function seedLabelText(k: StreamSeedKind): string {
  switch (k) {
    case "mesh": return t("Whole mesh");
    case "points": return t("Points");
    case "line": return t("Line");
    case "plane": return t("Plane");
    case "part": return t("SubModelPart");
    case "partFaces": return t("Part faces");
    case "selection": return t("Selection");
    default: return SEED_LABELS[k];
  }
}

export function renderStreamlinePanel(
  container: HTMLElement,
  state: StreamlinePanelState,
  handlers: StreamlinePanelHandlers
): void {
  container.textContent = "";
  const form = state.form;

  const header = document.createElement("div");
  header.className = "meshsize-header";
  const title = document.createElement("div");
  title.className = "meshsize-title";
  title.textContent = t("Streamlines");
  header.appendChild(title);
  const closeBtn = document.createElement("button");
  closeBtn.className = "meshsize-close";
  closeBtn.title = t("Close");
  closeBtn.innerHTML = glyph("x");
  closeBtn.addEventListener("click", () => handlers.onClose());
  header.appendChild(closeBtn);
  container.appendChild(header);

  const note = (text: string, error = false): HTMLElement => {
    const el = document.createElement("div");
    el.className = "meshsize-summary";
    if (error) el.classList.add("streamline-error");
    el.textContent = text;
    return el;
  };

  if (state.variables.length === 0 && state.tensors.length === 0) {
    container.appendChild(
      note(
        "This mesh has no Nodal vector field to trace. Streamlines need a 2- or 3-component " +
          "field on the nodes — an Elemental field must be moved to them first with Average field. " +
          "Stress lines need a stress tensor."
      )
    );
    return;
  }

  const row = (labelText: string, control: HTMLElement): void => {
    const bar = document.createElement("div");
    bar.className = "series-toolbar";
    const label = document.createElement("label");
    label.className = "field-label";
    label.textContent = labelText;
    bar.appendChild(label);
    bar.appendChild(control);
    container.appendChild(bar);
  };

  const select = (options: { value: string; label: string }[], value: string, onChange: (v: string) => void, title?: string): HTMLSelectElement => {
    const el = document.createElement("select");
    el.className = "field-select";
    if (title) el.title = title;
    for (const o of options) {
      const opt = document.createElement("option");
      opt.value = o.value;
      opt.textContent = o.label;
      if (o.value === value) opt.selected = true;
      el.appendChild(opt);
    }
    el.addEventListener("change", () => onChange(el.value));
    return el;
  };

  const text = (value: string, onInput: (v: string) => void, placeholder: string, title?: string): HTMLInputElement => {
    const el = document.createElement("input");
    el.type = "text";
    el.className = "field-select";
    el.value = value;
    el.placeholder = placeholder;
    if (title) el.title = title;
    el.addEventListener("input", () => onInput(el.value));
    return el;
  };

  const modes: { value: StreamTraceMode; label: string }[] = [
    ...(state.variables.length ? [{ value: "streamline" as const, label: t("Streamlines (steady)") }] : []),
    ...(state.variables.length && state.hasTimeline
      ? [
          { value: "pathline" as const, label: t("Pathlines (transient)") },
          { value: "streakline" as const, label: t("Streaklines (transient)") },
        ]
      : []),
    ...(state.tensors.length ? [{ value: "stress" as const, label: t("Stress lines") }] : []),
  ];
  const traceMode: StreamTraceMode = modes.find((m) => m.value === form.traceMode)?.value ?? modes[0].value;
  form.traceMode = traceMode;
  const stress = traceMode === "stress";
  if (modes.length > 1 || stress) {
    row(
      t("Trace"),
      select(
        modes,
        traceMode,
        (v) => {
          form.traceMode = v as StreamTraceMode;
          handlers.onTraceMode?.(form.traceMode);
        },
        t("Streamlines and stress lines use the current frame; pathlines and streaklines follow the time series")
      )
    );
  }

  row(
    t("Field"),
    select(
      (stress ? state.tensors : state.variables).map((v) => ({ value: v, label: v })),
      (stress ? form.stressVariable : form.variable) ?? "",
      (v) => { if (stress) form.stressVariable = v; else form.variable = v; },
      stress ? t("The stress tensor to follow; one on the elements is averaged to the nodes") : t("The Nodal vector field to follow")
    )
  );
  if (stress) {
    row(
      t("Show"),
      select(
        [
          { value: "both", label: t("Tension and compression") },
          { value: "tension", label: t("Tension") },
          { value: "compression", label: t("Compression") },
        ],
        form.stressFamily ?? "both",
        (v) => { form.stressFamily = v as StreamlineForm["stressFamily"]; },
        t("Tension follows the largest principal stress where it pulls, compression the smallest where it pushes")
      )
    );
  }

  row(
    t("Seeds"),
    select(
      (Object.keys(SEED_LABELS) as StreamSeedKind[]).map((k) => ({ value: k, label: seedLabelText(k) })),
      form.seedKind,
      (v) => handlers.onSeedKind(v as StreamSeedKind),
      t("Where the streamlines start")
    )
  );

  switch (form.seedKind) {
    case "mesh":
      row(t("Count"), text(form.meshCount ?? "100", (v) => { form.meshCount = v; }, "100", t("About this many starting points, spread evenly over the mesh")));
      break;
    case "points": {
      const area = document.createElement("textarea");
      area.className = "field-select streamline-points";
      area.rows = 3;
      area.value = form.points;
      area.placeholder = t("x y z — one seed per line");
      area.title = t("One seed point per line, as x y z");
      area.addEventListener("input", () => { form.points = area.value; });
      area.dataset.streamlineField = "points";
      row(t("Points"), area);
      const pick = document.createElement("button");
      pick.className = "panel-btn";
      pick.textContent = state.picking ? "Stop picking" : "Pick seeds";
      pick.title = t("While on, each click on the mesh adds the nearest node as a seed point");
      if (state.picking) pick.classList.add("active");
      pick.addEventListener("click", () => handlers.onTogglePick());
      const bar = document.createElement("div");
      bar.className = "meshsize-actions";
      bar.appendChild(pick);
      container.appendChild(bar);
      break;
    }
    case "line":
      row(t("From"), text(form.lineFrom, (v) => { form.lineFrom = v; }, "x y z"));
      row(t("To"), text(form.lineTo, (v) => { form.lineTo = v; }, "x y z"));
      row(t("Count"), text(form.lineCount, (v) => { form.lineCount = v; }, "10", "Equidistant seeds, both ends included"));
      break;
    case "plane":
      row(t("Origin"), text(form.planeOrigin, (v) => { form.planeOrigin = v; }, "x y z"));
      row(t("U"), text(form.planeU, (v) => { form.planeU = v; }, "x y z", "First in-plane edge vector, from the origin"));
      row(t("V"), text(form.planeV, (v) => { form.planeV = v; }, "x y z", "Second in-plane edge vector, from the origin"));
      row(t("Nu × Nv"), text(`${form.planeNu} ${form.planeNv}`, (v) => {
        const [a, b] = v.trim().split(/[\s,x×]+/);
        form.planeNu = a ?? "";
        form.planeNv = b ?? "";
      }, "5 5", "Seeds along U and along V"));
      {
        const use = document.createElement("button");
        use.className = "panel-btn";
        use.textContent = t("Use clip plane");
        use.title = t("Fill Origin/U/V from the focused pane's clip plane position and span");
        use.addEventListener("click", () => handlers.onUseClipPlane());
        const bar = document.createElement("div");
        bar.className = "meshsize-actions";
        bar.appendChild(use);
        container.appendChild(bar);
      }
      break;
    case "part":
      row(
        t("Part"),
        select(
          [{ value: "", label: state.parts.length ? t("Choose…") : t("No SubModelParts") }, ...state.parts.map((p) => ({ value: p, label: p }))],
          form.part,
          (v) => { form.part = v; },
          t("Seed from the nodes of this part and its children")
        )
      );
      break;
    case "partFaces":
      row(
        t("Part"),
        select(
          [{ value: "", label: state.parts.length ? t("Choose…") : t("No SubModelParts") }, ...state.parts.map((p) => ({ value: p, label: p }))],
          form.part,
          (v) => { form.part = v; },
          t("Seed uniformly by area on the faces of this SubModelPart")
        )
      );
      row(t("Count"), text(form.partFacesCount ?? "25", (v) => { form.partFacesCount = v; }, "25", "Number of uniform-by-area surface seeds"));
      break;
    case "selection":
      container.appendChild(
        note(
          state.hasSelection
            ? t("Seeds from the current Selection set (nodes or cell centroids).")
            : t("No entities currently selected — pick nodes or elements in Selection first.")
        )
      );
      break;
  }

  if (traceMode === "streamline" || stress) {
    if (!stress) {
      row(
        t("Direction"),
        select(
          [
            { value: "forward", label: t("Forward") },
            { value: "backward", label: t("Backward") },
            { value: "both", label: t("Both") },
          ],
          form.direction,
          (v) => { form.direction = v as StreamDirection; },
          t("Both traces two lines per seed")
        )
      );
    }
    row(t("Max steps"), text(form.maxSteps, (v) => { form.maxSteps = v; }, "2000", "Steps per line (blank = 2000)"));
    row(t("Max length"), text(form.maxLength, (v) => { form.maxLength = v; }, "5 × diagonal", "Arc length per line, in mesh units (blank = five bounding-box diagonals)"));
    row(t("Step"), text(form.stepFraction, (v) => { form.stepFraction = v; }, "0.25", "Step as a fraction of the containing cell (blank = 0.25)"));
  } else {
    row(t("Substeps"), text(form.substepsPerFrame ?? "", (v) => { form.substepsPerFrame = v; }, "10", "RK4 substeps per frame interval"));
    if (traceMode === "streakline") {
      row(t("Releases"), text(form.releaseCount ?? "", (v) => { form.releaseCount = v; }, "auto", "Particles released per seed over the series"));
    }
  }

  // View-only styling for the overlay. The export below still writes line
  // cells — styling never reaches a file.
  row(
    t("Style"),
    select(
      [
        { value: "lines", label: t("Lines") },
        { value: "tubes", label: t("Tubes") },
      ],
      state.style.mode,
      (v) => handlers.onStyle({ ...state.style, mode: v as StreamlineStyle["mode"] }),
      t("Lines draw polylines; Tubes draw a surface around each line")
    )
  );
  if (state.style.mode === "lines") {
    row(
      t("Width"),
      select(
        STREAMLINE_LINE_WIDTHS.map((w) => ({ value: String(w), label: `${w} px` })),
        String(state.style.lineWidth),
        (v) => handlers.onStyle({ ...state.style, lineWidth: Number(v) }),
        t("Polyline width in pixels")
      )
    );
  } else {
    row(
      t("Radius"),
      select(
        STREAMLINE_TUBE_RADIUS_FRACTIONS.map((f) => ({ value: String(f), label: `${f * 100} % of diagonal` })),
        String(state.style.tubeRadiusFraction),
        (v) => handlers.onStyle({ ...state.style, tubeRadiusFraction: Number(v) }),
        t("Tube radius as a share of the model's bounding-box diagonal")
      )
    );
    row(
      t("Sides"),
      select(
        STREAMLINE_TUBE_SIDES.map((s) => ({ value: String(s), label: String(s) })),
        String(state.style.tubeSides),
        (v) => handlers.onStyle({ ...state.style, tubeSides: Number(v) }),
        "Ring resolution of each tube"
      )
    );
  }

  const actions = document.createElement("div");
  actions.className = "meshsize-actions";
  const trace = document.createElement("button");
  trace.className = "panel-btn";
  trace.textContent = state.busy
    ? state.progress && state.progress.total > 0
      ? `Tracing… ${state.progress.done}/${state.progress.total}`
      : "Tracing…"
    : "Trace";
  trace.disabled = state.busy;
  trace.title = t("Trace in a worker thread; a newer Trace supersedes the running one");
  trace.addEventListener("click", () => handlers.onTrace());
  actions.appendChild(trace);
  if (state.busy) {
    const cancel = document.createElement("button");
    cancel.className = "panel-btn";
    cancel.textContent = t("Cancel");
    cancel.title = t("Stop after the current seed; lines traced so far are kept");
    cancel.addEventListener("click", () => handlers.onCancel());
    actions.appendChild(cancel);
  }
  const clear = document.createElement("button");
  clear.className = "panel-btn";
  clear.textContent = t("Clear");
  clear.disabled = !state.hasResult;
  clear.addEventListener("click", () => handlers.onClear());
  actions.appendChild(clear);
  const exp = document.createElement("button");
  exp.className = "panel-btn";
  exp.textContent = t("Export…");
  exp.title = t("Write the streamlines as line cells (.vtu, .vtp, .vtk …)");
  exp.disabled = state.busy;
  exp.addEventListener("click", () => handlers.onExport());
  actions.appendChild(exp);
  container.appendChild(actions);

  if (stress) container.appendChild(note(t("Red lines pull, light blue lines push. They show direction only: closer lines do not mean more force.")));
  if (state.styleNote) container.appendChild(note(state.styleNote));
  if (state.summary) container.appendChild(note(state.summary, state.isError));
}

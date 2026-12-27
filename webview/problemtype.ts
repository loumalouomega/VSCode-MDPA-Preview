import {assignmentCheck, sectionValues} from "../src/problemtype/sections/assignment";
import {openDesigner} from "./sectionDesigner";
/**
 * Problemtype sidebar wiring for the webview. The static skeleton lives in
 * src/webviewChrome.ts (SIDEBAR_HTML, `#pt-*` ids); everything inside is built
 * dynamically from the declarative specs the host posts (`ptCatalog`), because
 * forms depend on which problemtype is selected.
 *
 * The module owns the working CaseState: every input change updates it and
 * posts a debounced `ptState` so the host persists `<stem>.kratoscase.json`.
 * Generate / Run / Open-results are plain command messages (`ptGenerate`,
 * `ptRun`, `ptOpenResults`); the host answers with `ptStatus`.
 *
 * All text from problemtype declarations is set via textContent — user
 * problemtypes are untrusted strings and must never reach innerHTML.
 */

import type { DirectionKind, PartDirection } from "../src/parser/partDirection";
import { t } from "../src/parser/i18n/runtime";
import {
  Assignment,
  CaseState,
  CollectionEntry,
  CollectionSpec,
  ConditionSpec,
  ContactPairState,
  FieldSpec,
  JsonValue,
  MaterialAssignment,
  MaterialLawSpec,
  ProblemtypeDeclaration,
  StageState,
} from "../src/problemtype/types";
import { supportsRestart } from "../src/problemtype/restart";
import { computeRayleigh, describeRayleigh } from "../src/problemtype/rayleighHelper";
import { supportsMpi } from "../src/problemtype/parallel";
import { supportsContact, CONTACT_FORMULATIONS, CONTACT_FRICTION_VARIABLE, CONTACT_RESULT_VARIABLES } from "../src/problemtype/contact";
import { gridRowsToText, isTableValue, tableRowsForGrid, tableValueProblem } from "../src/problemtype/caseTables";
import { sampleKratosFunction } from "../src/problemtype/caseExpressions";
import { isFieldSourceValue } from "../src/problemtype/fieldSource";
import { supportsStages, stageLabel, stageChoices } from "../src/problemtype/multistage";
import { applyHandoffSuggestions, type HandoffSuggestionsReport } from "../src/problemtype/handoffSuggestions";

/** The resolved form a generated case writes: Kratos' `{name: "csv_table", filename, …}`. */
function isCsvTableValue(v: JsonValue | undefined): boolean {
  return (
    !!v && typeof v === "object" && !Array.isArray(v) && (v as { name?: unknown }).name === "csv_table" && typeof (v as { filename?: unknown }).filename === "string"
  );
}
import { defaultCaseState, fieldDefault, flattenValues } from "../src/problemtype/api";
import { solverDocumentNames } from "../src/problemtype/documentNames";
import { additionalSettingsDocuments, parsePatchText } from "../src/problemtype/additionalSettings";
import { parseNumericText, previewParameters, evaluateParameters } from "../src/problemtype/caseExpressions";
import { unitOfField } from "../src/problemtype/materialCatalog";
import {
  collectionProblems,
  entriesOf,
  entryTypeOf,
  formatListValue,
  isValidEntryName,
  newEntry,
  parseListText,
  renameEntry,
  uniqueEntryName,
} from "../src/problemtype/collections";
import { caseValueAddresses } from "../src/problemtype/caseAddress";
import {
  catalogGroups,
  countByCategory,
  groupConditions,
  groupSectionFields,
  isFieldVisible,
  partsConditions,
  summaryChips,
} from "../src/problemtype/layout";
import {
  MaterialPreset,
  describeReference,
  findPreset,
  presetDrift,
  presetsForLaw,
  resolvePresetValues,
  snapshotOf,
  validateMaterialAssignment,
  materialContents,
  MaterialContentRow,
} from "../src/problemtype/materialCatalog";
import { rowsToText, tableTextProblem, textToRows } from "../src/problemtype/materialTables";
import { createTablePlot } from "./materialTablePlot";
import { hideFlowgraphPane } from "./flowgraphPane";
import {
  cardBlock,
  groupBlock,
  headerCard,
  iconSpan,
  isIconId,
  stageCaption,
} from "./problemtypeUi";

type PostMessage = (msg: unknown) => void;

interface CatalogEntry {
  decl?: ProblemtypeDeclaration;
  source: "builtin" | "js" | "py";
  error?: string;
  fileName?: string;
}

let post: PostMessage = () => {};
let catalog: CatalogEntry[] = [];
let state: CaseState | undefined;
let smpPaths: string[] = [];
let sendDebounce: ReturnType<typeof setTimeout> | undefined;
/** The material preset catalog, posted by the host (`ptPresets`). */
let presets: MaterialPreset[] = [];
/** Library files that could not be read — reported, never silently dropped. */
let presetProblems: { file: string; message: string }[] = [];
/** The Materials form's preset search text, kept across re-renders. */
let presetFilter = "";
/** The law the Materials add-row is on. The card re-renders when the law
 * changes (the preset list follows it), so without this the dropdown would
 * snap back to the first law and "+" would add a material nobody chose. */
let presetLaw = "";
/** True while the Flowgraph view has taken over the viewport (see render()). */
let flowgraphActive = false;

const el = <T extends HTMLElement>(id: string): T | null =>
  document.getElementById(id) as T | null;

function currentDecl(): ProblemtypeDeclaration | undefined {
  return catalog.find((e) => e.decl && e.decl.id === state?.problemtypeId)?.decl;
}

/** The declaration + working case state, for the viewer's condition glyphs (roadmap item 100). */
export function currentProblemtypeDecl(): ProblemtypeDeclaration | undefined {
  return currentDecl();
}
export function currentCaseState(): CaseState | undefined {
  return state;
}

/** Notified (debounced with the send) whenever the working state changes. */
let caseStateListener: (() => void) | undefined;
export function setCaseStateListener(fn: (() => void) | undefined): void {
  caseStateListener = fn;
}

function notifyCaseChanged(): void {
  caseStateListener?.();
}

/** Preview button handler (roadmap item 100), registered by the viewer page. */
let partDirectionHandler: ((smpPath: string, kind: DirectionKind) => PartDirection | undefined) | undefined;
export function setPartDirectionHandler(fn: (smpPath: string, kind: DirectionKind) => PartDirection | undefined): void {
  partDirectionHandler = fn;
}
let conditionPreviewHandler: ((assignment: Assignment) => void) | undefined;
export function setConditionPreviewHandler(fn: ((assignment: Assignment) => void) | undefined): void {
  conditionPreviewHandler = fn;
}

/** Glyphs toggle handler (roadmap item 100), registered by the viewer page. */
let conditionGlyphsToggleHandler: ((on: boolean) => void) | undefined;
export function setConditionGlyphsToggleHandler(fn: ((on: boolean) => void) | undefined): void {
  conditionGlyphsToggleHandler = fn;
}

/** Posts the working state (debounced) so the host persists the case file. */
function scheduleSend(): void {
  if (sendDebounce) clearTimeout(sendDebounce);
  sendDebounce = setTimeout(sendStateNow, 300);
  notifyCaseChanged();
}

function sendStateNow(): void {
  if (sendDebounce) clearTimeout(sendDebounce);
  sendDebounce = undefined;
  if (state) post({ type: "ptState", state });
  notifyCaseChanged();
}

/** Wires the static skeleton. Safe to call once after the DOM is ready. */
export function initProblemtype(postMessage: PostMessage): void {
  post = postMessage;
  el<HTMLSelectElement>("pt-select")?.addEventListener("change", () => {
    const id = el<HTMLSelectElement>("pt-select")?.value ?? "";
    const decl = catalog.find((e) => e.decl?.id === id)?.decl;
    if (!decl) return;
    if (!state || state.problemtypeId !== decl.id) {
      state = defaultCaseState(decl);
      sendStateNow();
    }
    render();
  });
  const action = (id: string, type: string): void => {
    el(id)?.addEventListener("click", () => {
      sendStateNow(); // flush pending edits so the host generates what's on screen
      post({ type });
    });
  };
  action("pt-generate", "ptGenerate");
  // Run doubles as Stop, so its message depends on the current mode.
  el("pt-run")?.addEventListener("click", () => {
    const mode = (el("pt-run") as HTMLElement | null)?.dataset.mode;
    if (mode === "stop") {
      post({ type: "ptStop" });
      return;
    }
    sendStateNow();
    post({ type: "ptRun" });
  });
  action("pt-open-results", "ptOpenResults");
}

/** Populates the problemtype dropdown from the host's `ptCatalog` message. */
export function setProblemtypeCatalog(entries: CatalogEntry[]): void {
  catalog = entries;
  const section = el("pt-section");
  if (section) section.hidden = false;
  const select = el<HTMLSelectElement>("pt-select");
  if (!select) return;
  select.textContent = "";
  const placeholder = document.createElement("option");
  placeholder.value = "";
  placeholder.textContent = t("— select a problemtype —");
  select.appendChild(placeholder);
  const optionFor = (e: CatalogEntry): HTMLOptionElement => {
    const opt = document.createElement("option");
    if (e.decl) {
      opt.value = e.decl.id;
      opt.textContent = e.source === "builtin" ? e.decl.name : `${e.decl.name} (${e.source})`;
      if (e.decl.description) opt.title = e.decl.description;
    } else {
      opt.value = "";
      opt.disabled = true;
      opt.textContent = `${e.fileName ?? "?"}: failed to load`;
      if (e.error) opt.title = e.error;
    }
    return opt;
  };
  // One <optgroup> per family (solids, fluids, coupled…), so a catalog of a
  // dozen problemtypes reads as groups rather than one undifferentiated list.
  for (const group of catalogGroups(entries)) {
    const optgroup = document.createElement("optgroup");
    optgroup.label = group.label;
    for (const i of group.indices) optgroup.appendChild(optionFor(entries[i]));
    select.appendChild(optgroup);
  }
  if (state && catalog.some((e) => e.decl?.id === state?.problemtypeId)) {
    select.value = state.problemtypeId;
  }
  render();
}

/** Adopts the saved case restored by the host (`ptCase`). */
export function setProblemtypeCase(saved: CaseState | undefined): void {
  if (!saved) return;
  state = saved;
  const select = el<HTMLSelectElement>("pt-select");
  if (select && catalog.some((e) => e.decl?.id === saved.problemtypeId)) {
    select.value = saved.problemtypeId;
  }
  render();
}

// --- material presets ---------------------------------------------------------

/** The host's `ptPresets`: the shipped rows plus every library file. */
export function setMaterialPresets(msg: {
  presets: MaterialPreset[];
  problems?: { file: string; message: string }[];
}): void {
  presets = (msg.presets ?? []).filter((p) => !p.error);
  presetProblems = msg.problems ?? [];
  render();
}

/** Presets whose text matches the filter box, for the selected law. */
function matchingPresets(lawId: string, filter: string): MaterialPreset[] {
  const needle = filter.trim().toLowerCase();
  return presetsForLaw(presets, lawId).filter((p) => {
    if (needle.length === 0) return true;
    return [p.id, p.name, p.source.name, p.reference?.note ?? ""]
      .join(" ")
      .toLowerCase()
      .includes(needle);
  });
}

/**
 * A `<select>` of presets for one law, or a disabled one saying why it is
 * empty. Options carry an index rather than the id, because a workspace file
 * may reuse a shipped id and BOTH rows must stay individually selectable.
 */
function presetSelect(lawId: string, filter: string, onPick: (preset: MaterialPreset) => void): HTMLElement {
  const row = document.createElement("div");
  row.className = "pt-preset-row";
  const select = document.createElement("select");
  select.className = "edit-sel pt-preset-select";
  const found = matchingPresets(lawId, filter);
  const none = document.createElement("option");
  none.value = "";
  none.textContent = found.length === 0 ? "— no preset —" : "— no preset (keep current values) —";
  select.appendChild(none);
  found.forEach((p, i) => {
    const opt = document.createElement("option");
    opt.value = String(i);
    // A user file reusing a shipped id would otherwise be two identical rows.
    const suffix = p.file ? ` (${p.file.split(/[\\/]/).pop()})` : p.origin === "user" ? " (user)" : "";
    opt.textContent = `${p.name}${suffix}`;
    const reference = describeReference(p.reference);
    opt.title = [p.source.name, p.version, reference].filter(Boolean).join(" · ");
    select.appendChild(opt);
  });
  select.addEventListener("change", () => {
    const picked = found[Number(select.value)];
    if (picked) onPick(picked);
  });
  row.appendChild(select);
  return row;
}

/**
 * The material row's provenance line: which catalog row it came from, at which
 * reference conditions, and — when the library has since changed — an explicit
 * re-apply. Never updated on its own; the case keeps the values it was given.
 */
function presetBadge(
  m: MaterialAssignment,
  law: MaterialLawSpec | undefined,
  onReapply: () => void
): HTMLElement {
  const line = document.createElement("div");
  line.className = "pt-preset-badge";
  const snapshot = m.preset;
  if (!snapshot) {
    const hint = document.createElement("span");
    hint.className = "pt-preset-hint";
    hint.textContent = t("typed by hand");
    line.appendChild(hint);
  } else {
    const label = document.createElement("span");
    const reference = describeReference(snapshot.reference);
    label.textContent = `${snapshot.name} · ${snapshot.source.name}${reference ? ` · ${reference}` : ""}`;
    label.title = `Values snapshotted from the catalog on this case. Editing the library does not change them.${snapshot.version ? ` Version ${snapshot.version}.` : ""}`;
    line.appendChild(label);
    const current = law ? findPreset(presets, snapshot.id) : undefined;
    const drift = law ? presetDrift(snapshot, current, law) : undefined;
    if (drift && drift.variables.length > 0) {
      const note = document.createElement("span");
      note.className = "pt-preset-hint";
      note.textContent = `library now differs in ${drift.variables.join(", ")}`;
      line.appendChild(note);
      const reapply = document.createElement("button");
      reapply.type = "button";
      reapply.className = "pt-preset-link";
      reapply.textContent = t("re-apply");
      reapply.title = t("Take the library's current values for this preset. Nothing else about the material changes.");
      reapply.addEventListener("click", onReapply);
      line.appendChild(reapply);
    }
  }
  const save = document.createElement("button");
  save.type = "button";
  save.className = "pt-preset-link";
  save.textContent = t("save as preset");
  save.title = t("Add these values to the workspace material library, with a source to fill in");
  // The same no-native-prompts convention as the outline's inline rename: the
  // name is typed into an input that replaces the link, Enter commits, Escape
  // cancels. window.prompt would block the whole webview behind a native dialog.
  save.addEventListener("click", () => {
    if (line.querySelector(".pt-preset-name")) return;
    const input = document.createElement("input");
    input.type = "text";
    input.className = "edit-text pt-preset-name";
    input.placeholder = t("preset name…");
    input.setAttribute("aria-label", t("Name for the material preset"));
    input.value = snapshot?.name ?? defaultPresetName(m);
    const commit = (): void => {
      const name = input.value.trim();
      input.remove();
      if (name) post({ type: "ptPresetSave", lawId: m.lawId, name, values: { ...m.values } as Record<string, number> });
    };
    input.addEventListener("keydown", (e) => {
      if (e.key === "Enter") commit();
      else if (e.key === "Escape") input.remove();
      e.stopPropagation();
    });
    input.addEventListener("click", (e) => e.stopPropagation());
    save.replaceWith(input);
    setTimeout(() => input.focus(), 0);
  });
  line.appendChild(save);
  return line;
}

/** A default name for a hand-typed material being saved. */
function defaultPresetName(m: MaterialAssignment): string {
  return `${m.smpPath.split("/").pop() ?? "material"} material`;
}

/**
 * Applies a catalog row to one material assignment, in place. Returns the line
 * the status bar should show, or undefined when the preset does not fit — in
 * which case the material is left exactly as it was.
 */
function resolveInto(m: MaterialAssignment, law: MaterialLawSpec, preset: MaterialPreset): string | undefined {
  const resolved = resolvePresetValues(law, preset, m.values);
  if (resolved.problems.length > 0) return undefined;
  m.values = resolved.values;
  m.preset = snapshotOf(preset, resolved.values);
  return [
    `Applied "${preset.name}" to ${m.smpPath}.`,
    ...resolved.derived.map((d) => `${d.formula} = ${d.inputs.map((i) => `${i.id} ${i.value}`).join(" × ")}`),
    ...resolved.conversions.map((c) => `${c.variable}: ${c.from} → ${c.to}`),
  ].join(" ");
}

/** `resolveInto` plus the post + re-render, for a row already in the case. */
function applyPresetTo(m: MaterialAssignment, law: MaterialLawSpec, preset: MaterialPreset): void {
  const before = { ...m.values };
  const message = resolveInto(m, law, preset);
  if (message === undefined) {
    const tried = resolvePresetValues(law, preset, before);
    m.values = before;
    post({ type: "ptStatus", kind: "error", message: tried.problems.join(" ") });
    return;
  }
  post({ type: "ptStatus", kind: "idle", message });
  scheduleSend();
  render();
}

/** The inline material issues — the same rulebook the generator refuses on. */
function issueLine(issues: ReturnType<typeof validateMaterialAssignment>): HTMLElement {
  const line = document.createElement("div");
  line.className = "pt-issues";
  for (const issue of issues) {
    const row = document.createElement("div");
    row.className = issue.severity === "error" ? "pt-issue error" : "pt-issue";
    row.textContent = issue.message;
    line.appendChild(row);
  }
  return line;
}

/**
 * The per-assignment contents table (roadmap item 28): every property of the law,
 * required rows first, each marked provided / from preset / defaulted / missing.
 * Text only (`textContent`), read from the same rulebook generation uses.
 */
function contentsTable(rows: MaterialContentRow[]): HTMLElement {
  const details = document.createElement("details");
  details.className = "pt-contents";
  const summary = document.createElement("summary");
  const missing = rows.filter((r) => r.status === "missing").length;
  summary.textContent = missing > 0 ? t("Contents ({n} missing)", { n: String(missing) }) : t("Contents");
  details.appendChild(summary);
  const table = document.createElement("table");
  table.className = "pt-contents-table";
  for (const r of rows) {
    const tr = document.createElement("tr");
    if (r.severity === "error" || r.status === "missing") tr.className = "error";
    const origin =
      r.status === "preset" ? `${t("preset")}: ${r.presetName ?? ""}` : r.status === "provided" ? t("provided") : r.status === "defaulted" ? t("default") : t("missing");
    const cells = [
      `${r.label}${r.required ? " *" : ""}`,
      r.value === undefined ? "—" : `${typeof r.value === "object" ? JSON.stringify(r.value) : String(r.value)}${r.unit ? ` ${r.unit}` : ""}`,
      origin,
    ];
    for (const text of cells) {
      const td = document.createElement("td");
      td.textContent = text;
      if (r.issue) td.title = r.issue;
      tr.appendChild(td);
    }
    table.appendChild(tr);
  }
  details.appendChild(table);
  return details;
}

/** Refreshes the SubModelPart pickers from the current model's outline tree. */
export function setProblemtypeModel(parts: { path: string; children: unknown[] }[]): void {
  const paths: string[] = [];
  const walk = (p: { path: string; children: unknown[] }): void => {
    paths.push(p.path);
    (p.children as { path: string; children: unknown[] }[]).forEach(walk);
  };
  parts.forEach(walk);
  smpPaths = paths;
  render();
  // The mesh (or its edits) changed under the case: ask the host to re-check it.
  if (state) post({ type: "ptPreflightRequest" });
}

/**
 * Renders the host's `ptStatus` feedback under the action buttons.
 *
 * `kind` is stringly-typed on both sides with an `else` that clears the line,
 * so the run-status kinds below are additive: an older webview paired with a
 * newer host shows nothing rather than breaking.
 *
 * The Run button doubles as Stop while a run for THIS mesh is live — a run
 * started from another mesh in the same folder is not this panel's to stop, and
 * shows up in the Kratos Runs view instead.
 */
export function setProblemtypeStatus(status: {
  kind: string;
  files?: string[];
  message?: string;
  running?: boolean;
  step?: string;
  exitCode?: number | null;
}): void {
  const box = el("pt-status");
  if (!box) return;
  box.classList.remove("error");
  if (status.kind === "generated") {
    box.textContent = `Generated ${status.files?.join(", ") ?? "case files"}.`;
  } else if (status.kind === "starting") {
    box.textContent = t("Starting…");
  } else if (status.kind === "running") {
    box.textContent = status.step ? `Running — step ${status.step}…` : "Running…";
  } else if (status.kind === "finished") {
    box.textContent = t("Finished.");
  } else if (status.kind === "cancelled") {
    box.textContent = status.message ?? "Stopped.";
  } else if (status.kind === "detached") {
    box.textContent = status.message ?? "Running (status not tracked).";
  } else if (status.kind === "orphaned") {
    box.textContent = status.message ?? "This run ended without recording a result.";
  } else if (status.kind === "preflight") {
    box.textContent = status.message ?? "";
  } else if (status.kind === "failed" || status.kind === "error") {
    box.textContent = status.message ?? "Failed.";
    box.classList.add("error");
  } else {
    box.textContent = "";
  }
  setRunButtonMode(status.running === true);
}

let runCapability: { allowed: boolean; checking: boolean; reason?: string } = { allowed: true, checking: false };
let runIsActive = false;

export function setProblemtypeCapability(status: { allowed?: boolean; checking?: boolean; reason?: string }): void {
  runCapability = {
    allowed: status.allowed ?? runCapability.allowed,
    checking: status.checking === true,
    reason: status.reason,
  };
  const box = el("pt-status");
  if (box && (box.textContent.startsWith("Run unavailable:") || !box.textContent)) {
    if (runCapability.checking) {
      box.textContent = t("Checking the configured simulation environment…");
      box.classList.remove("error");
    } else if (!runCapability.allowed && runCapability.reason) {
      box.textContent = t("Run unavailable: {reason}", { reason: runCapability.reason });
      box.classList.add("error");
    } else {
      box.textContent = "";
      box.classList.remove("error");
    }
  }
  setRunButtonMode(runIsActive);
}

/**
 * Flips the Run action between Run and Stop.
 *
 * Only the label span is touched: the button also holds an inline SVG icon, and
 * setting textContent on the button would delete it.
 */
function setRunButtonMode(running: boolean): void {
  const btn = el("pt-run") as HTMLButtonElement | null;
  if (!btn) return;
  runIsActive = running;
  const label = btn.querySelector("span:not(.toolbar-icon)");
  if (label) label.textContent = running ? "Stop run" : "Run case";
  btn.title = running
    ? "Stop the running solver — results already written are kept"
    : runCapability.checking
      ? "Checking the configured simulation environment…"
      : runCapability.allowed
        ? "Generate the case files and run MainKratos.py"
        : runCapability.reason ?? "The configured simulation environment is unavailable";
  btn.disabled = !running && (runCapability.checking || !runCapability.allowed);
  btn.setAttribute("aria-disabled", String(btn.disabled));
  btn.dataset.mode = running ? "stop" : "run";
}

// --- rendering -------------------------------------------------------------

function render(): void {
  const body = el("pt-body");
  if (!body) return;
  const decl = currentDecl();
  // The Flowgraph problemtype has no forms: it embeds the node editor in a
  // split pane (see webview/flowgraphPane.ts). Request it once on entry and
  // release it when switching to any other problemtype.
  if (decl && state && decl.view === "flowgraph") {
    body.classList.add("hidden");
    if (!flowgraphActive) {
      flowgraphActive = true;
      post({ type: "flowgraphStart" });
    }
    return;
  }
  if (flowgraphActive) {
    flowgraphActive = false;
    hideFlowgraphPane();
  }
  body.classList.toggle("hidden", !decl || !state);
  if (!decl || !state) return;
  renderHeader(decl);
  renderParts(decl);
  renderMaterials(decl);
  renderAssignments(decl);
  renderCollections(decl);
  renderSections(decl);
  renderOutput(decl);
  renderRestart(decl);
  renderParallel(decl);
  renderContact(decl);
  renderStages(decl);
  // Built after the cards: badges come from the last report, never from a rebuild.
  applyConflictBadges();
}

/** The logo tile, name, description and summary chips above the stages. */
function renderHeader(decl: ProblemtypeDeclaration): void {
  const host = el("pt-header");
  if (!host || !state) return;
  const entry = catalog.find((e) => e.decl?.id === decl.id);
  host.textContent = "";
  host.appendChild(
    headerCard({
      name: decl.name,
      description: decl.description,
      icon: decl.icon,
      origin: entry && entry.source !== "builtin" ? `workspace · ${entry.source}` : undefined,
      chips: summaryChips(decl, state),
    })
  );
}

/** One initial value sampled from a source file (roadmap item 58). */
function fieldSourceField(
  f: FieldSpec,
  marker: { fieldSource: Record<string, JsonValue> },
  onChange: (v: JsonValue) => void
): HTMLElement {
  const wrap = document.createElement("div");
  wrap.className = "edit-field pt-field pt-field-source";
  wrap.dataset.field = f.id;
  wrap.title = t("Sampled at generate time from a Nodal field of a result file; written as NodalData in the case mesh.");
  const caption = document.createElement("span");
  caption.textContent = t("{label} (from field)", { label: f.label });
  wrap.appendChild(caption);
  const spec = marker.fieldSource;
  // Every commit re-reads all three live controls: the form never re-renders
  // on edit, so merging into the render-time `spec` would drop a key committed
  // just before (file then field keeps only the field). Unknown extra keys
  // ride along from the last render, as before.
  const fileInput = document.createElement("input");
  fileInput.type = "text";
  fileInput.className = "edit-num edit-num-wide";
  fileInput.placeholder = "source.vtu / result.mdpa";
  fileInput.value = typeof spec.file === "string" ? spec.file : "";
  fileInput.title = t("file");
  fileInput.setAttribute("aria-label", t("file"));
  const fieldInput = document.createElement("input");
  fieldInput.type = "text";
  fieldInput.className = "edit-num edit-num-wide";
  fieldInput.placeholder = "TEMPERATURE";
  fieldInput.value = typeof spec.field === "string" ? spec.field : "";
  fieldInput.title = t("field");
  fieldInput.setAttribute("aria-label", t("field"));
  const match = document.createElement("select");
  match.className = "edit-sel";
  for (const m of ["spatial", "same"]) {
    const opt = document.createElement("option");
    opt.value = m;
    opt.textContent = m;
    match.appendChild(opt);
  }
  match.value = typeof spec.match === "string" ? String(spec.match) : "spatial";
  const commit = (): void => {
    onChange({
      fieldSource: {
        ...spec,
        file: fileInput.value.trim(),
        field: fieldInput.value.trim(),
        match: match.value,
      },
    } as unknown as JsonValue);
  };
  fileInput.addEventListener("change", commit);
  fieldInput.addEventListener("change", commit);
  const row = (label: string, input: HTMLElement): void => {
    const lab = document.createElement("span");
    lab.className = "pt-unit";
    lab.textContent = label;
    wrap.appendChild(input);
    wrap.appendChild(lab);
  };
  row("file", fileInput);
  row("field", fieldInput);
  const matchLab = document.createElement("span");
  matchLab.className = "pt-unit";
  matchLab.textContent = t("match");
  match.addEventListener("change", commit);
  wrap.appendChild(match);
  wrap.appendChild(matchLab);
  const constant = document.createElement("button");
  constant.type = "button";
  constant.className = "panel-btn";
  constant.textContent = t("Constant…");
  constant.title = t("Replace the field source with a constant");
  constant.addEventListener("click", () => {
    onChange(f.type === "vector3" ? ([0, 0, 0] as unknown as JsonValue) : (0 as unknown as JsonValue));
    render();
  });
  wrap.appendChild(constant);
  return wrap;
}

/** Builds the input element(s) for one field spec. */
function fieldInput(
  f: FieldSpec,
  value: JsonValue,
  onChange: (v: JsonValue) => void,
  allowFieldSource = false
): HTMLElement {
  // A value sampled from a field (`{"fieldSource": {...}}`, items 58, 92):
  // the row carries a small form (file, field, match) instead of the number
  // input, with a Constant… way out. Vector whole-markers land here too.
  if ((f.type === "number" || f.type === "int" || f.type === "vector3") && isFieldSourceValue(value)) {
    return fieldSourceField(f, value as { fieldSource: Record<string, JsonValue> }, onChange);
  }
  // A table-capable numeric field may hold a time table (`{"table": text}`):
  // the row then carries the grid instead of the number input, and the grid
  // writes the pairs text back into the marker object (item 56). A solver
  // table (item 103) renders the same grid; its marker is parsed by the
  // generator, never converted to a csv_table process value.
  if (
    (f.table === true || f.solverTable === true) &&
    (f.type === "number" || f.type === "int") &&
    isTableValue(value)
  ) {
    return caseTableField(f, value as { table: string }, onChange, false);
  }
  const wrap = document.createElement("label");
  wrap.className = "edit-field pt-field";
  wrap.dataset.field = f.id;
  if (f.help) wrap.title = f.help;
  const caption = document.createElement("span");
  caption.textContent = f.label;
  wrap.appendChild(caption);
  if (f.type === "enum") {
    const select = document.createElement("select");
    select.className = "edit-sel edit-sel-grow";
    for (const o of f.options ?? []) {
      const opt = document.createElement("option");
      opt.value = o.value;
      opt.textContent = o.label ?? o.value;
      select.appendChild(opt);
    }
    select.value = String(value);
    select.addEventListener("change", () => onChange(select.value));
    wrap.appendChild(select);
  } else if (f.type === "bool") {
    const input = document.createElement("input");
    input.type = "checkbox";
    input.checked = value === true;
    input.addEventListener("change", () => onChange(input.checked));
    wrap.className = "edit-check pt-field";
    wrap.insertBefore(input, caption);
  } else if (f.type === "vector3") {
    // A whole-vector field source (item 58) is handled above; an array with a
    // marker inside is refused at Generate, so it renders as plain inputs.
    const vec = Array.isArray(value) ? [...value] : [0, 0, 0];
    const tabled = f.table === true ? vec.map((c, i) => (isTableValue(c) ? i : -1)).filter((i) => i >= 0) : [];
    // The row wraps once tables, chips or grids join the three inputs.
    if (f.table === true) wrap.classList.add("pt-table-field");
    for (let i = 0; i < 3; i++) {
      if (tabled.includes(i)) {
        // The component is a table: a chip names it and its grid renders below.
        const chip = document.createElement("span");
        chip.className = "pt-chip";
        chip.textContent = `${t("table")} ${"xyz"[i]}`;
        chip.title = t("This component holds a time table; its grid is below");
        wrap.appendChild(chip);
        continue;
      }
      const input = document.createElement("input");
      // Text, not number: a component may be an expression (`F * 2`, `1[kN]`) or a Kratos function of x/y/z/t.
      input.type = "text";
      input.inputMode = "decimal";
      input.className = "edit-num";
      input.value = f.freeable ? String(vec[i] ?? "") : String(vec[i] ?? 0);
      if (f.freeable) input.placeholder = t("free");
      input.title = f.freeable
        ? t("Leave empty to let this direction move")
        : f.temporal
        ? t("A number, a unit such as 10[mm], a case parameter, or a Kratos function of x, y, z, t")
        : t("A number, a value with a unit such as 10[mm], or an expression over the case parameters");
      input.addEventListener("change", () => {
        vec[i] = f.freeable && input.value.trim() === "" ? null : parseNumericText(input.value);
        onChange([...vec] as JsonValue);
      });
      wrap.appendChild(input);
    }
    if (allowFieldSource) {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "panel-btn";
      btn.textContent = t("From field…");
      btn.title = t("Sample this value from a Nodal field of a result file");
      btn.addEventListener("click", () => {
        onChange({ fieldSource: { file: "", field: "", match: "spatial" } } as unknown as JsonValue);
        render();
      });
      wrap.appendChild(btn);
    }
    if (f.table === true) {
      // One Table… per free component; each tabled component's grid below.
      for (let i = 0; i < 3; i++) {
        if (tabled.includes(i)) {
          wrap.appendChild(caseTableField(f, vec[i] as { table: string }, (v) => {
            vec[i] = v;
            onChange([...vec] as JsonValue);
          }, true, `pt-table-focus-${f.id}-${i}`));
          continue;
        }
        const btn = document.createElement("button");
        btn.type = "button";
        btn.className = "panel-btn";
        btn.textContent = t("Table…");
        btn.title = t("Give the {axis} component a time table instead of a constant", { axis: "xyz"[i] });
        btn.addEventListener("click", () => {
          vec[i] = { table: "" } as unknown as JsonValue;
          onChange([...vec] as JsonValue);
          render();
        });
        wrap.appendChild(btn);
      }
    }
  } else if (f.type === "ref") {
    wrap.appendChild(refSelect(f, value, onChange));
  } else if (f.type === "smp") {
    wrap.appendChild(smpSelect(typeof value === "string" ? value : "", (v) => onChange(v)));
  } else if (f.type === "smpList") {
    wrap.className = "edit-field pt-field pt-field-list";
    wrap.appendChild(smpChips(Array.isArray(value) ? value.filter((x): x is string => typeof x === "string") : [], (v) => onChange(v)));
  } else if (f.type === "numberList" || f.type === "stringList") {
    const input = document.createElement("input");
    input.className = "edit-num edit-num-wide";
    input.type = "text";
    input.placeholder = f.type === "numberList" ? "e.g. 0.1, 0.2" : "e.g. A, B";
    input.value = formatListValue(value);
    input.addEventListener("change", () => {
      const list = parseListText(input.value, f.type as "numberList" | "stringList");
      input.value = formatListValue(list);
      onChange(list);
    });
    wrap.appendChild(input);
  } else if (f.type === "caseValue") {
    wrap.appendChild(caseValueSelect(typeof value === "string" ? value : "", onChange));
  } else {
    // A resolved `{name: "csv_table", …}` value (a client-authored state) shows
    // as a chip naming its file, with the way out to a constant.
    if (f.table === true && f.type !== "string" && isCsvTableValue(value)) {
      const chip = document.createElement("span");
      chip.className = "pt-chip";
      chip.textContent = `${t("table")}: ${String((value as { filename?: unknown }).filename ?? "")}`;
      chip.title = t("This value is a generated csv_table; press Constant… to replace it");
      wrap.appendChild(chip);
      const constant = document.createElement("button");
      constant.type = "button";
      constant.className = "panel-btn";
      constant.textContent = t("Constant…");
      constant.addEventListener("click", () => {
        onChange(0);
        render();
      });
      wrap.appendChild(constant);
      if (f.unit && !f.label.includes("[")) {
        const unit = document.createElement("span");
        unit.className = "pt-unit";
        unit.textContent = f.unit;
        wrap.appendChild(unit);
      }
      return wrap;
    }
    const input = document.createElement("input");
    input.className = "edit-num edit-num-wide";
    // Numeric fields are text inputs: they accept a number, a unit-suffixed value (`10[mm]`), an
    // expression over the case parameters, or — on a temporal field — a Kratos function of x/y/z/t
    // (all resolved or passed through at generation, caseExpressions.ts).
    input.type = "text";
    if (f.type !== "string") {
      input.inputMode = "decimal";
      input.title = f.temporal
        ? t("A number, a unit such as 10[mm], a case parameter, or a Kratos function of x, y, z, t")
        : t("A number, a value with a unit such as 10[mm], or an expression over the case parameters");
      if (f.min !== undefined || f.max !== undefined) input.dataset.range = `${f.min ?? ""}..${f.max ?? ""}`;
    }
    input.value = String(value ?? "");
    input.addEventListener("change", () => {
      const v = f.type === "string" ? input.value : parseNumericText(input.value);
      onChange(v);
      // The function preview follows the text without a full re-render, so the
      // input keeps its focus while the curve redraws.
      if (f.temporal) {
        wrap.querySelector(".pt-fn-spark-box")?.remove();
        if (typeof v === "string" && v.trim() !== "") {
          const spark = functionSparkline(f, v);
          if (spark) wrap.appendChild(spark);
        }
      }
    });
    wrap.appendChild(input);
    // A temporal field previews its function over the case's time span (item 56).
    if (f.temporal && typeof value === "string" && value.trim() !== "") {
      const spark = functionSparkline(f, value);
      if (spark) wrap.appendChild(spark);
    }
    // A table-capable field gets the Table… affordance beside the input.
    if ((f.table === true || f.solverTable === true) && f.type !== "string") {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "panel-btn";
      btn.textContent = t("Table…");
      btn.title = t("Give this value a time table instead of a constant");
      btn.addEventListener("click", () => {
        onChange({ table: "" } as unknown as JsonValue);
        render();
      });
      wrap.appendChild(btn);
    }
    // An initial value may come from a field of another file (item 58).
    if (allowFieldSource && (f.type === "number" || f.type === "int")) {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "panel-btn";
      btn.textContent = t("From field…");
      btn.title = t("Sample this value from a Nodal field of a result file");
      btn.addEventListener("click", () => {
        onChange({ fieldSource: { file: "", field: "", match: "spatial" } } as unknown as JsonValue);
        render();
      });
      wrap.appendChild(btn);
    }
  }
  // The declared unit, unless the label already carries one in brackets.
  if (f.unit && f.type !== "bool" && !f.label.includes("[")) {
    const unit = document.createElement("span");
    unit.className = "pt-unit";
    unit.textContent = f.unit;
    wrap.appendChild(unit);
  }
  return wrap;
}

/** The host's `ptTableImported` reply lands in the editor that asked, by key. */
const pendingTableImports = new Map<string, (text: string) => void>();

/** The case's end time from the raw section values (numbers only; unknown otherwise). */
function caseEndTimeRaw(decl: ProblemtypeDeclaration): number | undefined {
  if (!state) return undefined;
  for (const section of decl.sections) {
    if (!section.fields.some((f) => f.id === "endTime")) continue;
    const v = state.values[section.id]?.endTime;
    if (typeof v === "number" && Number.isFinite(v)) return v;
  }
  return undefined;
}

/** A small static curve of the function over [0, end]; nothing when it does not sample. */
function functionSparkline(f: FieldSpec, text: string): HTMLElement | undefined {
  const params = evaluateParameters(state?.parameters ?? []);
  const decl = currentDecl();
  if (!decl) return undefined;
  const end = caseEndTimeRaw(decl) ?? 1;
  const points = sampleKratosFunction(text, unitOfField(f), params, 0, end, 48);
  if (!points || points.length < 2) return undefined;
  const W = 120, H = 28;
  const vs = points.map((p) => p.v);
  const vmin = Math.min(...vs), vmax = Math.max(...vs);
  const span = vmax - vmin || 1;
  const coords = points.map((p, i) => `${((W - 2) * i) / (points.length - 1) + 1},${H - 2 - ((H - 4) * (p.v - vmin)) / span}`).join(" ");
  const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
  svg.setAttribute("viewBox", `0 0 ${W} ${H}`);
  svg.setAttribute("class", "pt-fn-spark");
  svg.setAttribute("role", "img");
  svg.setAttribute("aria-label", t("Preview of the function over the case's time span"));
  const line = document.createElementNS("http://www.w3.org/2000/svg", "polyline");
  line.setAttribute("points", coords);
  line.setAttribute("fill", "none");
  svg.appendChild(line);
  const box = document.createElement("span");
  box.className = "pt-fn-spark-box";
  box.title = t("The function over t = 0 … {end} s at x = y = z = 0", { end: String(Number(end.toPrecision(6))) });
  box.appendChild(svg);
  return box;
}

/** The host's `ptTableImported` reply lands in the editor that asked, by key. */

/** The host's reply to a table CSV import (roadmap item 56). */
export function setProblemtypeTableImported(msg: { key?: string; text?: string; problem?: string }): void {
  if (typeof msg.key !== "string" || typeof msg.text !== "string") return;
  pendingTableImports.get(msg.key)?.(msg.text);
  pendingTableImports.delete(msg.key);
}

/**
 * The grid editor of a case field's time table (roadmap item 56): rows edit in
 * place like the materials-table grid, the pairs text lives in the field's
 * `{"table": …}` marker, and Import CSV… asks the host to read a file. A
 * **Constant…** button leaves table mode. A div, not a label: the plot holds
 * focusable points a label would hijack.
 */
function caseTableField(
  f: FieldSpec,
  value: { table: string },
  onChange: (v: JsonValue) => void,
  nested: boolean,
  key = `${f.id}`
): HTMLElement {
  const wrap = document.createElement(nested ? "div" : "div");
  wrap.className = nested ? "pt-table-field pt-table-nested" : "edit-field pt-field pt-table-field";
  if (!nested) wrap.dataset.field = f.id;
  if (f.help) wrap.title = f.help;
  if (!nested) {
    const caption = document.createElement("span");
    caption.textContent = f.label;
    wrap.appendChild(caption);
  }
  const grid = document.createElement("div");
  grid.className = "pt-table-grid";
  const headIn = document.createElement("span");
  headIn.className = "pt-table-head";
  headIn.textContent = t("time [s]");
  const headOut = document.createElement("span");
  headOut.className = "pt-table-head";
  headOut.textContent = f.unit ?? t("value");
  const headDel = document.createElement("span");
  grid.append(headIn, headOut, headDel);
  const err = document.createElement("div");
  err.className = "pt-preset-problem";
  err.hidden = true;
  const commit = (): void => {
    onChange({ table: gridRowsToText(readRows()) } as unknown as JsonValue);
    refreshError();
    plot.refresh();
    scheduleSend();
  };
  const readRows = (): { input: string; output: string }[] => {
    const rows: { input: string; output: string }[] = [];
    for (const row of Array.from(grid.querySelectorAll(":scope > .pt-table-row"))) {
      const cells = row.querySelectorAll("input");
      rows.push({ input: cells[0]?.value ?? "", output: cells[1]?.value ?? "" });
    }
    return rows;
  };
  const plot = createTablePlot({
    inputLabel: t("time"),
    outputLabel: f.unit ?? t("value"),
    getRows: readRows,
    onRows: (rows) => writeRows(rows),
  });
  const refreshError = (): void => {
    const problem = tableValueProblem({ table: gridRowsToText(readRows()) });
    if (problem === undefined) err.hidden = true;
    else {
      err.hidden = false;
      err.textContent = problem;
    }
  };
  const writeRows = (rows: { input: string; output: string }[]): void => {
    const existing = Array.from(grid.querySelectorAll(":scope > .pt-table-row"));
    if (existing.length === rows.length) {
      rows.forEach((r, i) => {
        const cells = existing[i].querySelectorAll("input");
        cells[0].value = r.input;
        cells[1].value = r.output;
      });
    } else {
      for (const row of existing) row.remove();
      for (const r of rows) addRow(r.input, r.output);
    }
    onChange({ table: gridRowsToText(rows) } as unknown as JsonValue);
    refreshError();
  };
  const addRow = (input: string, output: string): void => {
    const row = document.createElement("div");
    row.className = "pt-table-row";
    row.style.display = "contents";
    const a = document.createElement("input");
    a.type = "text";
    a.className = "edit-num";
    a.value = input;
    a.setAttribute("aria-label", `${t("time")} row value`);
    a.addEventListener("input", commit);
    const b = document.createElement("input");
    b.type = "text";
    b.className = "edit-num";
    b.value = output;
    b.setAttribute("aria-label", `${f.unit ?? t("value")} row value`);
    b.addEventListener("input", commit);
    const del = document.createElement("button");
    del.type = "button";
    del.className = "pt-assign-del";
    del.textContent = t("×");
    del.title = t("Remove row");
    del.addEventListener("click", () => {
      row.remove();
      commit();
    });
    row.append(a, b, del);
    grid.appendChild(row);
  };
  for (const r of tableRowsForGrid(value)) addRow(r.input, r.output);
  const add = document.createElement("button");
  add.type = "button";
  add.className = "panel-btn";
  add.textContent = t("Add row");
  add.addEventListener("click", () => {
    addRow("", "");
    const inputs = grid.querySelectorAll("input");
    (inputs[inputs.length - 2] as HTMLInputElement | undefined)?.focus();
  });
  const importBtn = document.createElement("button");
  importBtn.type = "button";
  importBtn.className = "panel-btn";
  importBtn.textContent = t("Import CSV…");
  importBtn.title = t("Read a two-column CSV of time,value pairs from a file");
  importBtn.addEventListener("click", () => {
    pendingTableImports.set(key, (text: string) => {
      const rows = text
        .split(/\r?\n/)
        .map((l) => l.trim())
        .filter((l) => l !== "" && !/^[a-z]/i.test(l)) // drop a header line
        .map((l) => l.split(/[;,\t]/).map((x) => x.trim()));
      if (rows.length > 0) {
        writeRows(rows.map((r) => ({ input: r[0] ?? "", output: r[1] ?? "" })));
      }
    });
    post({ type: "ptTableImport", key });
  });
  const constant = document.createElement("button");
  constant.type = "button";
  constant.className = "panel-btn";
  constant.textContent = t("Constant…");
  constant.title = t("Leave table mode and type a number or a function again");
  constant.addEventListener("click", () => {
    onChange(f.type === "vector3" ? (0 as unknown as JsonValue) : 0);
    render();
  });
  const actions = document.createElement("div");
  actions.className = "pt-table-actions";
  actions.append(add, importBtn, constant);
  wrap.append(grid, err, actions, plot.element);
  refreshError();
  plot.refresh();
  return wrap;
}

/** Applies visibleWhen rules within one form body, hiding groups left with no visible field. */
function applyVisibility(body: HTMLElement, fields: FieldSpec[], values: Record<string, JsonValue>): void {
  for (const f of fields) {
    if (!f.visibleWhen) continue;
    const row = body.querySelector<HTMLElement>(`[data-field="${f.id}"]`);
    if (row) row.style.display = isFieldVisible(f, values) ? "" : "none";
  }
  const groups = Array.from(body.querySelectorAll(".pt-group")) as HTMLElement[];
  for (const group of groups) {
    const rows = Array.from(group.querySelectorAll(".pt-field")) as HTMLElement[];
    group.style.display = rows.length > 0 && rows.every((r) => r.style.display === "none") ? "none" : "";
  }
}

function renderSections(decl: ProblemtypeDeclaration): void {
  const host = el("pt-forms");
  if (!host || !state) return;
  host.textContent = "";
  host.appendChild(stageCaption("Solution", "ptSolver"));
  // The problemtype's own logo unless the section names a known icon.
  const logo = isIconId(decl.icon) ? decl.icon : "problemtype";
  decl.sections.forEach((s, si) => {
    const { form, body } = cardBlock({
      key: `${decl.id}:section:${s.id}`,
      title: s.label,
      collapsed: si > 0,
      icon: isIconId(s.icon) ? s.icon : logo,
    });
    const values = (state!.values[s.id] ??= {});
    const addField = (target: HTMLElement, f: FieldSpec): void => {
      if (values[f.id] === undefined) values[f.id] = fieldDefault(f);
      target.appendChild(
        fieldInput(f, values[f.id], (v) => {
          values[f.id] = v;
          applyVisibility(body, s.fields, values);
          scheduleSend();
        })
      );
    };
    const layout = groupSectionFields(s);
    for (const f of layout.loose) addField(body, f);
    for (const g of layout.groups) {
      const { group, body: gbody } = groupBlock({
        key: `${decl.id}:section:${s.id}:group:${g.spec.id}`,
        title: g.spec.label,
        collapsed: g.spec.collapsed === true,
        icon: g.spec.icon,
      });
      for (const f of g.fields) addField(gbody, f);
      body.appendChild(group);
      if (decl.id === "structural" && g.spec.id === "dynamic") appendRayleighHelper(gbody);
    }
    if (layout.advanced.length > 0) {
      const { group, body: gbody } = groupBlock({
        key: `${decl.id}:section:${s.id}:advanced`,
        title: t("Advanced"),
        collapsed: true,
        icon: "ptSolver",
      });
      for (const f of layout.advanced) addField(gbody, f);
      body.appendChild(group);
    }
    applyVisibility(body, s.fields, values);
    host.appendChild(form);
  });
  host.appendChild(parametersCard(decl));
  host.appendChild(additionalSettingsCard(decl));
}

/** Transient inputs of the Rayleigh helper, kept across re-renders (roadmap item 103). */
const rayleighHelperDraft: { f1: string; f2: string; zeta: string } = { f1: "", f2: "", zeta: "" };

/**
 * Rayleigh mass/stiffness coefficients from two measured frequencies and a
 * damping ratio (roadmap item 103): three transient inputs plus a Compute
 * button that fills the dynamic group's Rayleigh α/β fields. Appended to the
 * structural dynamic group only; the inputs never enter the case state.
 */
function appendRayleighHelper(gbody: HTMLElement): void {
  const wrap = document.createElement("div");
  wrap.className = "pt-rayleigh-helper";
  const title = document.createElement("div");
  title.className = "field-label";
  title.textContent = t("Compute from frequencies");
  title.title = t("Rayleigh damping from two measured frequencies and a damping ratio: exact at both, under-damped between, over-damped outside");
  wrap.appendChild(title);
  const row = document.createElement("div");
  row.className = "field-row";
  const inputs: Record<"f1" | "f2" | "zeta", HTMLInputElement> = {} as Record<"f1" | "f2" | "zeta", HTMLInputElement>;
  for (const [key, label, placeholder] of [
    ["f1", "f₁ [Hz]", "12.4"],
    ["f2", "f₂ [Hz]", "38.1"],
    ["zeta", "ζ [-]", "0.05"],
  ] as const) {
    const lab = document.createElement("label");
    lab.className = "field-label";
    lab.textContent = label;
    const input = document.createElement("input");
    input.type = "text";
    input.inputMode = "decimal";
    input.className = "edit-num";
    input.placeholder = placeholder;
    input.value = rayleighHelperDraft[key];
    input.setAttribute("aria-label", label);
    input.addEventListener("input", () => {
      rayleighHelperDraft[key] = input.value;
    });
    lab.appendChild(input);
    row.appendChild(lab);
    inputs[key] = input;
  }
  const compute = document.createElement("button");
  compute.type = "button";
  compute.className = "panel-btn";
  compute.textContent = t("Compute α, β");
  compute.title = t("Fill Rayleigh α (mass) and β (stiffness) above from f₁, f₂ and ζ");
  row.appendChild(compute);
  wrap.appendChild(row);
  const note = document.createElement("div");
  note.className = "meshsize-summary";
  note.hidden = true;
  wrap.appendChild(note);
  const say = (text: string, isError: boolean): void => {
    note.textContent = text;
    note.hidden = false;
    note.classList.toggle("flow-error", isError);
  };
  compute.addEventListener("click", () => {
    const parsed = {
      f1: Number(inputs.f1.value),
      f2: Number(inputs.f2.value),
      zeta: Number(inputs.zeta.value),
    };
    const coeffs = computeRayleigh({ zeta: parsed.zeta, f1: parsed.f1, f2: parsed.f2 });
    if ("problem" in coeffs) {
      say(coeffs.problem, true);
      return;
    }
    const setField = (id: string, v: number): boolean => {
      const input = gbody.querySelector(`[data-field="${id}"] input`) as HTMLInputElement | null;
      if (!input) return false;
      input.value = String(v);
      input.dispatchEvent(new Event("input", { bubbles: true }));
      input.dispatchEvent(new Event("change", { bubbles: true }));
      return true;
    };
    if (!setField("rayleighAlpha", coeffs.alpha) || !setField("rayleighBeta", coeffs.beta)) {
      say("Rayleigh fields not found on this form.", true);
      return;
    }
    say(describeRayleigh(coeffs, parsed.zeta), false);
  });
  gbody.appendChild(wrap);
}

/** The case-level Parameters table: `name = expression`, usable by name in any numeric field. */
function parametersCard(decl: ProblemtypeDeclaration): HTMLElement {
  const params = (state!.parameters ??= []);
  const { form, body } = cardBlock({
    key: `${decl.id}:parameters`,
    title: t("Parameters"),
    collapsed: params.length === 0,
    icon: "problemtype",
    count: params.length,
  });
  const hint = document.createElement("div");
  hint.className = "pt-hint";
  hint.textContent = t("Named values for the numeric fields: L = 2[m], then type L/2 in a field. Units in brackets convert to the field's unit.");
  body.appendChild(hint);
  const list = document.createElement("div");
  body.appendChild(list);
  const redraw = (): void => {
    list.textContent = "";
    const previews = previewParameters(params);
    params.forEach((p, i) => {
      const row = document.createElement("div");
      row.className = "pt-param-row";
      const name = document.createElement("input");
      name.type = "text"; name.className = "edit-num"; name.placeholder = "name"; name.value = p.name;
      const expr = document.createElement("input");
      expr.type = "text"; expr.className = "edit-num edit-num-wide"; expr.placeholder = "2[m]"; expr.value = p.expr;
      const result = document.createElement("span");
      const show = (): void => {
        const pv = previewParameters(params)[i];
        result.textContent = pv ? pv.text : "";
        result.className = pv?.error ? "pt-issue pt-param-result" : "pt-unit pt-param-result";
      };
      show();
      const commit = (): void => { p.name = name.value.trim(); p.expr = expr.value; show(); scheduleSend(); };
      name.addEventListener("change", commit);
      expr.addEventListener("change", commit);
      const del = document.createElement("button");
      del.type = "button"; del.className = "panel-icon-btn"; del.title = t("Remove parameter"); del.textContent = "×";
      del.addEventListener("click", () => { params.splice(i, 1); redraw(); scheduleSend(); });
      row.append(name, document.createTextNode(" = "), expr, del, result);
      list.appendChild(row);
    });
    void previews;
  };
  redraw();
  const add = document.createElement("button");
  add.type = "button"; add.className = "panel-btn"; add.textContent = t("Add parameter");
  add.addEventListener("click", () => { params.push({ name: `p${params.length + 1}`, expr: "0" }); redraw(); scheduleSend(); });
  body.appendChild(add);
  return form;
}

/** An `<option>` with text set safely. */
function optionEl(value: string, text: string): HTMLOptionElement {
  const opt = document.createElement("option");
  opt.value = value;
  opt.textContent = text;
  return opt;
}

/**
 * A `ref` field: the names of the referenced collection's entries. A value that
 * names no entry (deleted, or never chosen) stays selected and shows red, so
 * the dangling reference is visible rather than silently replaced.
 */
function refSelect(f: FieldSpec, value: JsonValue, onChange: (v: JsonValue) => void): HTMLSelectElement {
  const select = document.createElement("select");
  select.className = "edit-sel edit-sel-grow";
  const names = state ? entriesOf(state, f.refCollection ?? "").map((e) => e.name) : [];
  const current = typeof value === "string" ? value : "";
  if (!names.includes(current)) {
    select.appendChild(optionEl(current, current ? `${current} (missing)` : "— choose —"));
    select.classList.add("pt-invalid");
  }
  for (const n of names) select.appendChild(optionEl(n, n));
  select.value = current;
  select.addEventListener("change", () => {
    onChange(select.value);
    render();
  });
  return select;
}

/** One SubModelPart path; an unknown path stays visible and marked. */
function smpSelect(value: string, onChange: (v: string) => void): HTMLSelectElement {
  const select = document.createElement("select");
  select.className = "edit-sel edit-sel-grow";
  select.appendChild(optionEl("", "— none —"));
  if (value && !smpPaths.includes(value)) {
    select.appendChild(optionEl(value, `${value} (not in mesh)`));
    select.classList.add("pt-invalid");
  }
  for (const p of smpPaths) select.appendChild(optionEl(p, p));
  select.value = value;
  select.addEventListener("change", () => onChange(select.value));
  return select;
}

/** Several SubModelPart paths: removable chips plus an "add" dropdown. */
function smpChips(paths: string[], onChange: (v: string[]) => void): HTMLElement {
  const box = document.createElement("div");
  box.className = "pt-chips";
  const current = [...paths];
  for (const p of current) {
    const chip = document.createElement("span");
    chip.className = "pt-chip";
    if (smpPaths.length > 0 && !smpPaths.includes(p)) {
      chip.classList.add("missing");
      chip.title = t("{p} — not in the current mesh", { p });
    } else chip.title = p;
    const text = document.createElement("span");
    text.textContent = p;
    const del = document.createElement("button");
    del.type = "button";
    del.className = "pt-chip-del";
    del.textContent = "×";
    del.title = t("Remove {p}", { p });
    del.addEventListener("click", () => {
      onChange(current.filter((x) => x !== p));
      render();
    });
    chip.append(text, del);
    box.appendChild(chip);
  }
  const add = document.createElement("select");
  add.className = "edit-sel pt-chip-add";
  add.appendChild(optionEl("", smpPaths.length === 0 ? "no SubModelParts" : "+ add SubModelPart"));
  for (const p of smpPaths) if (!current.includes(p)) add.appendChild(optionEl(p, p));
  add.disabled = smpPaths.length === 0;
  add.addEventListener("change", () => {
    if (!add.value) return;
    onChange([...current, add.value]);
    render();
  });
  box.appendChild(add);
  return box;
}

/** A `caseValue` field: every numeric value of the case, grouped as the sidebar groups it. */
function caseValueSelect(value: string, onChange: (v: JsonValue) => void): HTMLSelectElement {
  const select = document.createElement("select");
  select.className = "edit-sel edit-sel-grow";
  const decl = currentDecl();
  const options = decl && state ? caseValueAddresses(decl, state) : [];
  if (!options.some((o) => o.address === value)) {
    select.appendChild(optionEl(value, value ? `${value} (not in this case)` : "— choose a value —"));
    select.classList.add("pt-invalid");
  }
  const groups = new Map<string, HTMLOptGroupElement>();
  for (const o of options) {
    let og = groups.get(o.group);
    if (!og) {
      og = document.createElement("optgroup");
      og.label = o.group;
      groups.set(o.group, og);
      select.appendChild(og);
    }
    const opt = optionEl(o.address, `${o.label} = ${o.value}`);
    opt.title = o.address;
    og.appendChild(opt);
  }
  select.value = value;
  select.addEventListener("change", () => {
    onChange(select.value);
    render();
  });
  return select;
}

/**
 * The Setup stage: one card per declared collection (an optimization's
 * responses, controls and constraints; a ROM's parameters). Each entry is a
 * named box with its type, its SubModelParts and its own fields; renaming goes
 * through `renameEntry`, so every reference follows the new name.
 */
function renderCollections(decl: ProblemtypeDeclaration): void {
  const host = el("pt-collections");
  if (!host || !state) return;
  host.textContent = "";
  const specs = decl.collections ?? [];
  if (specs.length === 0) return;
  host.appendChild(stageCaption("Setup", "problemtype"));
  state.collections ??= {};
  const problems = collectionProblems(decl, state, smpPaths.length > 0 ? smpPaths : undefined);
  // Section values let an entry field's visibleWhen depend on the setup (an
  // algorithm type) as well as on the entry's own fields.
  const sectionValues = flattenValues(decl, state);
  for (const spec of specs) {
    const list = (state.collections[spec.id] ??= []);
    const { form, body } = cardBlock({
      key: `${decl.id}:collection:${spec.id}`,
      title: spec.label,
      icon: spec.icon ?? "problemtype",
      count: list.length,
    });
    form.dataset.collection = spec.id;
    if (spec.help) {
      const hint = document.createElement("div");
      hint.className = "pt-empty";
      hint.textContent = spec.help;
      body.appendChild(hint);
    }
    body.appendChild(collectionAddRow(spec));
    const general = problems.filter((p) => p.collectionId === spec.id && p.entry === undefined);
    if (general.length > 0) body.appendChild(issueLines(general.map((p) => p.message)));
    list.forEach((entry, index) => {
      body.appendChild(
        entryBox(decl, spec, entry, index, problems.filter((p) => p.collectionId === spec.id && p.entry === entry.name), sectionValues)
      );
    });
    if (list.length === 0) {
      const hint = document.createElement("div");
      hint.className = "pt-empty";
      hint.textContent = `No ${spec.label.toLowerCase()} yet — pick a type above and add one.`;
      body.appendChild(hint);
    }
    host.appendChild(form);
  }
}

function issueLines(messages: string[]): HTMLElement {
  const box = document.createElement("div");
  box.className = "pt-issues";
  for (const m of messages) {
    const row = document.createElement("div");
    row.className = "pt-issue error";
    row.textContent = m;
    box.appendChild(row);
  }
  return box;
}

/** Type × name × "+" for one collection; the name defaults to a free one derived from the type. */
function collectionAddRow(spec: CollectionSpec): HTMLElement {
  const row = document.createElement("div");
  row.className = "pt-add-row";
  const type = document.createElement("select");
  type.className = "edit-sel pt-add-what";
  for (const t of spec.entryTypes) type.appendChild(optionEl(t.id, t.label));
  const name = document.createElement("input");
  name.type = "text";
  name.className = "edit-num pt-add-name";
  name.placeholder = t("name");
  name.title = t("Letters, digits and _ (not starting with a digit)");
  const refreshPlaceholder = (): void => {
    if (state) name.placeholder = uniqueEntryName(state, spec.id, type.value);
  };
  refreshPlaceholder();
  type.addEventListener("change", refreshPlaceholder);
  const add = document.createElement("button");
  add.type = "button";
  add.className = "edit-apply";
  add.textContent = "+";
  add.title = `Add to ${spec.label.toLowerCase()}`;
  const commit = (): void => {
    if (!state) return;
    const wanted = name.value.trim() || uniqueEntryName(state, spec.id, type.value);
    const list = (state.collections![spec.id] ??= []);
    if (!isValidEntryName(wanted) || list.some((e) => e.name === wanted)) {
      name.classList.add("pt-invalid");
      name.title = !isValidEntryName(wanted)
        ? `"${wanted}" is not a valid name (letters, digits and _; not starting with a digit)`
        : `"${wanted}" is already used`;
      return;
    }
    list.push(newEntry(spec, type.value, wanted));
    scheduleSend();
    render();
  };
  add.addEventListener("click", commit);
  name.addEventListener("keydown", (e) => {
    if (e.key === "Enter") commit();
  });
  row.append(type, name, add);
  return row;
}

/** One collection entry: head (icon · name · type · ✎ ↑ ↓ ×), issues, parts and fields. */
function entryBox(
  decl: ProblemtypeDeclaration,
  spec: CollectionSpec,
  entry: CollectionEntry,
  index: number,
  problems: { message: string }[],
  sectionValues: Record<string, JsonValue>
): HTMLElement {
  const type = entryTypeOf(spec, entry.type);
  const box = document.createElement("div");
  box.className = "pt-assign pt-entry";
  box.dataset.entry = entry.name;
  const head = document.createElement("div");
  head.className = "pt-assign-head";
  const glyph = iconSpan(type?.icon ?? spec.icon, "toolbar-icon pt-assign-icon");
  if (glyph) head.appendChild(glyph);
  const label = document.createElement("span");
  label.className = "pt-assign-label pt-entry-name";
  label.textContent = entry.name;
  label.title = t("Double-click to rename");
  const kind = document.createElement("span");
  kind.className = "pt-assign-path";
  kind.textContent = type?.label ?? `${entry.type} (unknown type)`;
  if (!type) kind.classList.add("missing");
  const button = (text: string, title: string, onClick: () => void, disabled = false): HTMLButtonElement => {
    const b = document.createElement("button");
    b.type = "button";
    b.className = "pt-assign-del";
    b.textContent = text;
    b.title = title;
    b.disabled = disabled;
    b.addEventListener("click", onClick);
    return b;
  };
  const list = state!.collections![spec.id];
  const startRename = (): void => {
    const input = document.createElement("input");
    input.type = "text";
    input.className = "edit-num pt-entry-rename";
    input.value = entry.name;
    let done = false;
    const finish = (save: boolean): void => {
      if (done) return;
      done = true;
      if (save && state) {
        const next = renameEntry(decl, state, spec.id, entry.name, input.value.trim());
        if (next && next !== state) {
          state = next;
          scheduleSend();
        }
      }
      render();
    };
    input.addEventListener("keydown", (e) => {
      if (e.key === "Enter") finish(true);
      else if (e.key === "Escape") finish(false);
    });
    input.addEventListener("blur", () => finish(true));
    label.replaceWith(input);
    input.focus();
    input.select();
  };
  label.addEventListener("dblclick", startRename);
  const move = (delta: number): void => {
    const j = index + delta;
    if (j < 0 || j >= list.length) return;
    [list[index], list[j]] = [list[j], list[index]];
    scheduleSend();
    render();
  };
  head.append(
    label,
    kind,
    button("✎", "Rename (references follow)", startRename),
    button("↑", "Move up", () => move(-1), index === 0),
    button("↓", "Move down", () => move(1), index === list.length - 1),
    button("×", "Remove", () => {
      list.splice(index, 1);
      scheduleSend();
      render();
    })
  );
  box.appendChild(head);
  if (problems.length > 0) box.appendChild(issueLines(problems.map((p) => p.message)));
  if (type?.parts) {
    const parts = document.createElement("label");
    parts.className = "edit-field pt-field pt-field-list";
    const caption = document.createElement("span");
    caption.textContent = type.parts.label;
    parts.appendChild(caption);
    parts.appendChild(
      smpChips(entry.parts, (v) => {
        entry.parts = v;
        scheduleSend();
      })
    );
    box.appendChild(parts);
  }
  const fields = type?.fields ?? [];
  const merged = (): Record<string, JsonValue> => ({ ...sectionValues, ...entry.values });
  for (const f of fields) {
    if (entry.values[f.id] === undefined) entry.values[f.id] = fieldDefault(f);
    box.appendChild(
      fieldInput(f, entry.values[f.id], (v) => {
        entry.values[f.id] = v;
        applyVisibility(box, fields, merged());
        scheduleSend();
      })
    );
  }
  applyVisibility(box, fields, merged());
  return box;
}

/** One entry of an add-row's first dropdown: a lone choice or a labelled group of them. */
type AddChoice = { value: string; label: string } | { group: string; choices: { value: string; label: string }[] };

/** The "condition × SubModelPart" add-row shared by assignments and parts. */
function addRow(choices: AddChoice[], buttonTitle: string, onAdd: (choice: string, smpPath: string) => void): HTMLElement {
  const row = document.createElement("div");
  row.className = "pt-add-row";
  const what = document.createElement("select");
  what.className = "edit-sel pt-add-what";
  const option = (c: { value: string; label: string }): HTMLOptionElement => {
    const opt = document.createElement("option");
    opt.value = c.value;
    opt.textContent = c.label;
    return opt;
  };
  let total = 0;
  for (const c of choices) {
    if ("group" in c) {
      const og = document.createElement("optgroup");
      og.label = c.group;
      for (const inner of c.choices) og.appendChild(option(inner));
      total += c.choices.length;
      what.appendChild(og);
    } else {
      what.appendChild(option(c));
      total += 1;
    }
  }
  const where = document.createElement("select");
  where.className = "edit-sel pt-add-where";
  if (smpPaths.length === 0) {
    const opt = document.createElement("option");
    opt.value = "";
    opt.textContent = t("no SubModelParts");
    where.appendChild(opt);
    where.disabled = true;
  }
  for (const p of smpPaths) {
    const opt = document.createElement("option");
    opt.value = p;
    opt.textContent = p;
    where.appendChild(opt);
  }
  const add = document.createElement("button");
  add.type = "button";
  add.className = "edit-apply";
  add.textContent = "+";
  add.title = buttonTitle;
  add.disabled = smpPaths.length === 0 || total === 0;
  add.addEventListener("click", () => {
    if (what.value !== undefined && where.value) onAdd(what.value, where.value);
  });
  row.append(what, where, add);
  return row;
}

/** One applied assignment/material row: header (icon · label · path · ×) + its fields. */
/** Set just before building a card so `appliedRow` can tag it for preflight scrolling. */
let pendingCardTag: { conditionId?: string; lawId?: string } | undefined;

/** A nodal vector constraint may leave a direction free; other vectors may not. */
function constraintFields(cond: ConditionSpec): FieldSpec[] {
  if (cond.processTemplate?.python_module !== "assign_vector_variable_process" || cond.list !== "constraints_process_list") return cond.fields;
  return cond.fields.map((f) => (f.id === "value" ? { ...f, freeable: true } : f));
}

/** Fill a load's direction from its part's face normal or edge, or reverse it. */
function directionButtons(a: Assignment): HTMLElement {
  const box = document.createElement("div");
  box.className = "pt-direction";
  const write = (kind: DirectionKind | undefined, vector: number[], reversed: boolean): void => {
    a.values.direction = vector;
    if (kind) a.directionFrom = { kind, vector, ...(reversed ? { reversed: true as const } : {}) };
    else delete a.directionFrom;
    scheduleSend();
    render();
  };
  const button = (label: string, title: string, onClick: () => void): void => {
    const b = document.createElement("button");
    b.type = "button";
    b.className = "panel-btn";
    b.textContent = label;
    b.title = title;
    b.addEventListener("click", onClick);
    box.appendChild(b);
  };
  const read = (kind: DirectionKind) => () => {
    const r = partDirectionHandler?.(a.smpPath, kind);
    if (!r) return;
    if (!("reason" in r)) return write(kind, r.direction, false);
    const note = box.querySelector(".pt-preset-problem") ?? box.appendChild(Object.assign(document.createElement("span"), { className: "pt-preset-problem" }));
    note.textContent = r.reason;
  };
  button(t("Face normal"), t("Point the load along the outward normal of this flat part"), read("normal"));
  button(t("Edge"), t("Point the load along this straight edge"), read("edge"));
  button(t("Reverse"), t("Point the load the opposite way"), () => {
    const old = a.values.direction;
    if (!Array.isArray(old) || !old.every((v) => typeof v === "number")) return;
    const vector = (old as number[]).map((v) => -v + 0);
    const from = a.directionFrom && JSON.stringify(a.directionFrom.vector) === JSON.stringify(old) ? a.directionFrom : undefined;
    write(from?.kind, vector, !from?.reversed);
  });
  return box;
}

function appliedRow(
  title: string,
  smpPath: string,
  fields: FieldSpec[],
  values: Record<string, JsonValue>,
  onDelete: () => void,
  icon?: string,
  onEdit?: () => void,
  customField?: (f: FieldSpec) => HTMLElement | undefined,
  allowFieldSource = false,
  onPreview?: () => void,
  toggle?: { on: boolean; change: (on: boolean) => void }
): HTMLElement {
  const box = document.createElement("div");
  box.className = "pt-assign";
  box.dataset.smpPath = smpPath;
  if (pendingCardTag) {
    if (pendingCardTag.conditionId) box.dataset.conditionId = pendingCardTag.conditionId;
    if (pendingCardTag.lawId) box.dataset.lawId = pendingCardTag.lawId;
    pendingCardTag = undefined;
  }
  const head = document.createElement("div");
  head.className = "pt-assign-head";
  const glyph = iconSpan(icon, "toolbar-icon pt-assign-icon");
  if (glyph) head.appendChild(glyph);
  const label = document.createElement("span");
  label.className = "pt-assign-label";
  label.textContent = title;
  const path = document.createElement("span");
  path.className = "pt-assign-path";
  path.textContent = smpPath;
  path.title = smpPath;
  if (smpPaths.length > 0 && !smpPaths.includes(smpPath)) {
    path.classList.add("missing");
    path.title = t("{p} — not in the current mesh", { p: smpPath });
  }
  const del = document.createElement("button");
  del.type = "button";
  del.className = "pt-assign-del";
  del.textContent = "×";
  del.title = t("Remove");
  del.addEventListener("click", onDelete);
  if (toggle) {
    const on = document.createElement("input");
    on.type = "checkbox";
    on.className = "pt-assign-on";
    on.checked = toggle.on;
    on.title = t("Switch this condition off without deleting it");
    on.setAttribute("aria-label", `${title} — ${smpPath}: ${t("on")}`);
    on.addEventListener("change", () => toggle.change(on.checked));
    head.appendChild(on);
    box.classList.toggle("off", !toggle.on);
  }
  head.append(label, path);
  if (onPreview) {
    const prev = document.createElement("button");
    prev.type = "button";
    prev.className = "panel-btn";
    prev.textContent = t("Preview");
    prev.title = t("Show the values this condition will write, at the case end time (display only)");
    prev.addEventListener("click", onPreview);
    head.appendChild(prev);
  }
  head.appendChild(del);
  box.appendChild(head);
  for (const f of fields) if (values[f.id] === undefined) values[f.id] = fieldDefault(f);
  const controlling = new Set(fields.flatMap((f) => [f.visibleWhen ?? []].flat().map((rule) => rule.field)));
  for (const f of fields.filter((field) => isFieldVisible(field, values))) {
    box.appendChild(
      customField?.(f) ??
        fieldInput(f, values[f.id], (v) => {
          values[f.id] = v;
          scheduleSend();
          onEdit?.();
          if (controlling.has(f.id)) render();
        }, allowFieldSource)
    );
  }
  return box;
}

/**
 * A materials-table grid for a law variable that holds `"input,output; …"`
 * text (see the law's `tables`). Rows edit in place without losing focus; the
 * text, an error line when it does not parse, and the case update on every
 * keystroke, exactly like a plain field.
 */
function tableFieldEditor(
  f: FieldSpec,
  table: { inputVariable: string; outputVariable: string },
  get: () => JsonValue,
  set: (v: string) => void
): HTMLElement {
  // A div, not a label: the plot holds focusable points a label would hijack.
  const wrap = document.createElement("div");
  wrap.className = "edit-field pt-field pt-table-field";
  wrap.dataset.field = f.id;
  if (f.help) wrap.title = f.help;
  const caption = document.createElement("span");
  caption.textContent = f.label;
  wrap.appendChild(caption);
  const grid = document.createElement("div");
  grid.className = "pt-table-grid";
  const headIn = document.createElement("span");
  headIn.className = "pt-table-head";
  headIn.textContent = table.inputVariable;
  const headOut = document.createElement("span");
  headOut.className = "pt-table-head";
  headOut.textContent = table.outputVariable;
  const headDel = document.createElement("span");
  grid.append(headIn, headOut, headDel);
  const err = document.createElement("div");
  err.className = "pt-preset-problem";
  err.hidden = true;
  const refreshError = (): void => {
    const problem = tableTextProblem(get());
    if (problem === undefined) err.hidden = true;
    else {
      err.hidden = false;
      err.textContent = problem;
    }
  };
  const readRows = (): { input: string; output: string }[] => {
    const rows: { input: string; output: string }[] = [];
    for (const row of Array.from(grid.querySelectorAll(":scope > .pt-table-row"))) {
      const cells = row.querySelectorAll("input");
      rows.push({ input: cells[0]?.value ?? "", output: cells[1]?.value ?? "" });
    }
    return rows;
  };
  const plot = createTablePlot({
    inputLabel: table.inputVariable,
    outputLabel: table.outputVariable,
    getRows: readRows,
    onRows: (rows) => writeRows(rows),
  });
  const commit = (): void => {
    set(rowsToText(readRows()));
    refreshError();
    plot.refresh();
  };
  /** Rewrites the grid from the plot. Same row count: values change in place, so focus survives. */
  const writeRows = (rows: { input: string; output: string }[]): void => {
    const existing = Array.from(grid.querySelectorAll(":scope > .pt-table-row"));
    if (existing.length === rows.length) {
      rows.forEach((r, i) => {
        const cells = existing[i].querySelectorAll("input");
        cells[0].value = r.input;
        cells[1].value = r.output;
      });
    } else {
      for (const row of existing) row.remove();
      for (const r of rows) addRow(r.input, r.output);
    }
    set(rowsToText(rows));
    refreshError();
  };
  const addRow = (input: string, output: string): void => {
    const row = document.createElement("div");
    row.className = "pt-table-row";
    row.style.display = "contents";
    const a = document.createElement("input");
    a.type = "text";
    a.className = "edit-num";
    a.value = input;
    a.setAttribute("aria-label", `${table.inputVariable} row value`);
    a.addEventListener("input", commit);
    const b = document.createElement("input");
    b.type = "text";
    b.className = "edit-num";
    b.value = output;
    b.setAttribute("aria-label", `${table.outputVariable} row value`);
    b.addEventListener("input", commit);
    const del = document.createElement("button");
    del.type = "button";
    del.className = "pt-assign-del";
    del.textContent = t("\u00d7");
    del.title = t("Remove row");
    del.addEventListener("click", () => {
      row.remove();
      commit();
    });
    row.append(a, b, del);
    grid.appendChild(row);
  };
  const { rows } = textToRows(get());
  for (const r of rows) addRow(r.input, r.output);
  const add = document.createElement("button");
  add.type = "button";
  add.className = "panel-btn";
  add.textContent = t("Add row");
  add.addEventListener("click", () => {
    addRow("", "");
    const inputs = grid.querySelectorAll("input");
    (inputs[inputs.length - 2] as HTMLInputElement | undefined)?.focus();
  });
  wrap.append(grid, err, add, plot.element);
  refreshError();
  plot.refresh();
  return wrap;
}

/**
 * The Parts pseudo-condition(s): which SubModelParts are the computing domain.
 * A coupled problemtype has one per physics domain (Fluid body, Structure body…).
 */
function renderParts(decl: ProblemtypeDeclaration): void {
  const host = el("pt-parts");
  if (!host || !state) return;
  host.textContent = "";
  const entries = decl.domains && decl.domains.length > 0
    ? decl.domains.map((d) => ({ conditionId: d.partsCondition, key: d.id, domainLabel: d.label }))
    : decl.partsCondition ? [{ conditionId: decl.partsCondition, key: "parts", domainLabel: undefined as string | undefined }] : [];
  if (entries.length === 0) return;
  host.appendChild(stageCaption("Domain", "ptParts"));
  for (const entry of entries) {
    const cond = decl.conditions.find((c) => c.id === entry.conditionId);
    if (!cond) continue;
    const mine = state.assignments.filter((a) => a.conditionId === entry.conditionId);
    const { form, body } = cardBlock({
      key: `${decl.id}:parts:${entry.key}`,
      title: entry.domainLabel ? `${entry.domainLabel} · ${cond.label}` : cond.label,
      icon: cond.icon ?? "ptParts",
      count: mine.length,
    });
    body.appendChild(
      addRow([{ value: entry.conditionId, label: cond.label }], "Mark the SubModelPart as part of the computing domain", (conditionId, smpPath) => {
        state!.assignments.push({ conditionId, smpPath, values: {} });
        scheduleSend();
        render();
      })
    );
    state.assignments.forEach((a: Assignment, i: number) => {
      if (a.conditionId !== entry.conditionId) return;
      pendingCardTag = { conditionId: a.conditionId };
      body.appendChild(
        appliedRow(cond.label, a.smpPath, cond.fields, a.values, () => {
          state!.assignments.splice(i, 1);
          scheduleSend();
          render();
        }, cond.icon ?? "ptParts")
      );
    });
    host.appendChild(form);
  }
}

/**
 * The Conditions card: one add-row whose condition dropdown is grouped by tree
 * branch, then the applied rows filed under collapsible branches (Initial
 * conditions, Boundary conditions, Loads, Other processes) with a count each.
 */
function renderAssignments(decl: ProblemtypeDeclaration): void {
  const host = el("pt-assignments");
  if (!host || !state) return;
  host.textContent = "";
  const branches = groupConditions(decl);
  if (branches.length === 0) return;
  host.appendChild(stageCaption("Conditions", "condition"));
  const counts = countByCategory(decl, state.assignments);
  const total = Object.values(counts).reduce((a, b) => a + b, 0);
  const { form, body } = cardBlock({
    key: `${decl.id}:conditions`,
    title: t("Conditions"),
    icon: "condition",
    count: total,
  });
  body.appendChild(
    addRow(
      branches.map((b) => ({
        group: b.label,
        choices: b.conditions.map((c) => ({ value: c.id, label: c.label })),
      })),
      "Assign the condition to the SubModelPart",
      (conditionId, smpPath) => {
        state!.assignments.push({ conditionId, smpPath, values: {} });
        scheduleSend();
        render();
      }
    )
  );
  if (conditionGlyphsToggleHandler) {
    const toggleRow = document.createElement("label");
    toggleRow.className = "edit-check";
    const ck = document.createElement("input");
    ck.type = "checkbox";
    ck.id = "pt-glyphs-toggle";
    ck.title = t("Draw the assigned conditions on the model (supports, load arrows, remote-load points, gravity, inlet/outlet). Display only.");
    ck.addEventListener("change", () => conditionGlyphsToggleHandler?.(ck.checked));
    toggleRow.append(ck, document.createTextNode(t("Show conditions on model")));
    body.appendChild(toggleRow);
  }
  let shown = 0;
  for (const branch of branches) {
    const rows = state.assignments
      .map((a: Assignment, i: number) => ({ a, i, cond: branch.conditions.find((c) => c.id === a.conditionId) }))
      .filter((r) => r.cond !== undefined);
    if (rows.length === 0) continue;
    shown += rows.length;
    const { group, body: gbody } = groupBlock({
      key: `${decl.id}:conditions:${branch.domain?.id ?? ""}:${branch.category}`,
      title: branch.label,
      icon: branch.icon,
      count: rows.length,
    });
    for (const { a, i, cond } of rows) {
      pendingCardTag = { conditionId: a.conditionId };
      const previewable = !!conditionPreviewHandler && cond!.fields.some((f) => f.id === "value" || f.id === "modulus");
      const row = gbody.appendChild(
        appliedRow(cond!.label, a.smpPath, constraintFields(cond!), a.values, () => {
          state!.assignments.splice(i, 1);
          scheduleSend();
          render();
        }, cond!.icon ?? branch.icon, undefined, undefined, true, previewable ? () => conditionPreviewHandler?.(a) : undefined, {
          on: a.enabled !== false,
          change: (on) => {
            if (on) delete a.enabled;
            else a.enabled = false;
            scheduleSend();
            render();
          },
        })
      );
      if (partDirectionHandler && cond!.fields.some((f) => f.id === "direction" && f.type === "vector3")) row.appendChild(directionButtons(a));
    }
    body.appendChild(group);
  }
  // Assignments naming a condition the declaration no longer has (a hand-edited
  // or older case): still listed, so they can be removed rather than lingering.
  const known = new Set([...partsConditions(decl), ...branches.flatMap((b) => b.conditions.map((c) => c.id))]);
  state.assignments.forEach((a: Assignment, i: number) => {
    if (known.has(a.conditionId)) return;
    shown += 1;
    pendingCardTag = { conditionId: a.conditionId };
    body.appendChild(
      appliedRow(`${a.conditionId} (unknown)`, a.smpPath, [], a.values, () => {
        state!.assignments.splice(i, 1);
        scheduleSend();
        render();
      })
    );
  });
  if (shown === 0) {
    const hint = document.createElement("div");
    hint.className = "pt-empty";
    hint.textContent = t("No conditions yet — pick one above and a SubModelPart to apply it to.");
    body.appendChild(hint);
  }
  host.appendChild(form);
}

/**
 * The Materials form. The law dropdown decides the variable set; the preset
 * dropdown is a filterable catalog of parameter values with a source, and
 * choosing one seeds the NEW row from it. Each applied row then carries the
 * snapshot it was given, so the case keeps saying where its numbers came from.
 */
function renderMaterials(decl: ProblemtypeDeclaration): void {
  const host = el("pt-materials");
  if (!host || !state) return;
  host.textContent = "";
  if (decl.materialLaws.length === 0) return;
  const { form, body } = cardBlock({
    key: `${decl.id}:materials`,
    title: t("Materials"),
    icon: "material",
    count: state.materials.length,
  });

  const filter = document.createElement("input");
  filter.type = "text";
  filter.className = "edit-text pt-preset-filter";
  filter.placeholder = t("Search material presets…");
  filter.value = presetFilter;
  filter.setAttribute("aria-label", t("Search material presets by name or source"));
  filter.addEventListener("input", () => {
    presetFilter = filter.value;
    const caret = filter.selectionStart ?? filter.value.length;
    render();
    // render() rebuilds the card, so give the new input the typing focus back.
    const next = document.querySelector<HTMLInputElement>(".pt-preset-filter");
    if (next) {
      next.focus();
      next.setSelectionRange(caret, caret);
    }
  });
  body.appendChild(filter);

  const tools = document.createElement("div");
  tools.className = "pt-preset-tools";
  const importBtn = document.createElement("button");
  importBtn.type = "button";
  importBtn.className = "pt-preset-link";
  importBtn.textContent = t("import presets…");
  importBtn.title = t("Add a JSON preset file to this workspace's material library");
  importBtn.addEventListener("click", () => post({ type: "ptPresetImport" }));
  tools.appendChild(importBtn);
  // Only when a material on screen carries a table: the plot opens in the Plots workspace.
  const hasTables = state.materials.some((m) => (decl.materialLaws.find((l) => l.id === m.lawId)?.tables?.length ?? 0) > 0);
  if (hasTables) {
    const previewBtn = document.createElement("button");
    previewBtn.type = "button";
    previewBtn.className = "pt-preset-link";
    previewBtn.textContent = t("preview tables");
    previewBtn.title = t("Plot every material table of this case in the Scientific plots workspace");
    previewBtn.addEventListener("click", () => post({ type: "ptPreviewTables" }));
    tools.appendChild(previewBtn);
  }
  for (const problem of presetProblems) {
    const note = document.createElement("span");
    note.className = "pt-preset-problem";
    note.textContent = `${problem.file}: ${problem.message}`;
    tools.appendChild(note);
  }
  body.appendChild(tools);

  // The add row: law × SubModelPart, optionally seeded from a preset.
  const addHost = document.createElement("div");
  body.appendChild(addHost);
  const lawSelect = document.createElement("select");
  lawSelect.className = "edit-sel pt-add-what";
  // A law may carry `when` rules over the case values (the element formulation
  // whose constitutive-law set it belongs to), so the picker offers only the
  // laws the current setup has; `group` arranges them under headings, and
  // ungrouped laws keep their declaration order ahead of the groups they open.
  const laws = decl.materialLaws.filter((l) => isFieldVisible({ visibleWhen: l.when }, flattenValues(decl, state!)));
  const lawGroups = new Map<string, HTMLOptGroupElement>();
  for (const l of laws) {
    const opt = document.createElement("option");
    opt.value = l.id;
    const owner = decl.domains?.find((d) => d.id === l.domain);
    opt.textContent = `${owner ? `${owner.label} · ` : ""}${l.name || l.id}`;
    if (l.group) {
      let group = lawGroups.get(l.group);
      if (!group) {
        group = document.createElement("optgroup");
        group.label = l.group;
        lawGroups.set(l.group, group);
        lawSelect.appendChild(group);
      }
      group.appendChild(opt);
    } else {
      lawSelect.appendChild(opt);
    }
  }
  // Keep the chosen law across the re-render the change below triggers; a
  // problemtype switch may have left an id this declaration does not offer.
  if (!laws.some((l) => l.id === presetLaw)) presetLaw = laws[0]?.id ?? "";
  lawSelect.value = presetLaw;
  const whereSelect = document.createElement("select");
  whereSelect.className = "edit-sel pt-add-where";
  if (smpPaths.length === 0) {
    const opt = document.createElement("option");
    opt.value = "";
    opt.textContent = t("no SubModelParts");
    whereSelect.appendChild(opt);
    whereSelect.disabled = true;
  }
  for (const p of smpPaths) {
    const opt = document.createElement("option");
    opt.value = p;
    opt.textContent = p;
    whereSelect.appendChild(opt);
  }
  let chosenPreset: MaterialPreset | undefined;
  const addRow = document.createElement("div");
  addRow.className = "pt-add-row";
  const add = document.createElement("button");
  add.type = "button";
  add.className = "edit-apply";
  add.textContent = "+";
  add.title = t("Assign the material to the SubModelPart");
  add.disabled = smpPaths.length === 0 || laws.length === 0;
  add.addEventListener("click", () => {
    const lawId = lawSelect.value;
    const smpPath = whereSelect.value;
    if (!smpPath) return;
    const law = decl.materialLaws.find((l) => l.id === lawId);
    const material: MaterialAssignment = { smpPath, lawId, values: {} };
    if (law) {
      // A preset seeds the new row; without one the law's own defaults stand.
      for (const f of law.variables) material.values[f.id] = fieldDefault(f);
      const preset = chosenPreset;
      if (preset) {
        const message = resolveInto(material, law, preset);
        if (message === undefined) {
          const tried = resolvePresetValues(law, preset, material.values);
          post({ type: "ptStatus", kind: "error", message: tried.problems.join(" ") });
          render();
          return;
        }
        post({ type: "ptStatus", kind: "idle", message });
      }
    }
    state!.materials.push(material);
    scheduleSend();
    render();
  });
  addRow.append(lawSelect, whereSelect, add);
  if (laws.length === 0) {
    const note = document.createElement("span");
    note.className = "pt-preset-problem";
    note.textContent = t("No material law matches the current setup.");
    addHost.appendChild(note);
  }
  addHost.appendChild(addRow);
  // The preset dropdown follows the chosen law, so it only ever offers rows
  // that declare compatibility with it. It starts on the first match, because
  // "pick a fluid, then assign it" is the common single step.
  chosenPreset = matchingPresets(lawSelect.value, presetFilter)[0];
  const picker = presetSelect(lawSelect.value, presetFilter, (preset) => {
    chosenPreset = preset;
  });
  (picker.querySelector("select") as HTMLSelectElement).value = chosenPreset ? "0" : "";
  addHost.appendChild(picker);
  lawSelect.addEventListener("change", () => { presetLaw = lawSelect.value; render(); });

  state.materials.forEach((m: MaterialAssignment, i: number) => {
    const law = decl.materialLaws.find((l) => l.id === m.lawId);
    // The provenance badge and the issue line are derived from the values, so an
    // edit refreshes just those two nodes — a full render() would rebuild the
    // card and drop the focus the user is tabbing through.
    let badge: HTMLElement | undefined;
    let issues: HTMLElement | undefined;
    let contents: HTMLElement | undefined;
    const refreshDerived = (): void => {
      if (!law || !row) return;
      const wasOpen = contents instanceof HTMLDetailsElement && contents.open;
      const nextContents = contentsTable(materialContents(law, m.values, m.preset));
      if (wasOpen) (nextContents as HTMLDetailsElement).open = true;
      if (contents) contents.replaceWith(nextContents);
      else row.appendChild(nextContents);
      contents = nextContents;
      const snapshotPreset = findPreset(presets, m.preset?.id ?? "");
      const nextBadge = presetBadge(m, law, () => {
        if (snapshotPreset) applyPresetTo(m, law, snapshotPreset);
      });
      if (badge) badge.replaceWith(nextBadge);
      else row.appendChild(nextBadge);
      badge = nextBadge;
      const found = validateMaterialAssignment(law, m.values, m.preset);
      const nextIssues = found.length > 0 ? issueLine(found) : undefined;
      if (issues && nextIssues) issues.replaceWith(nextIssues);
      else if (issues) issues.remove();
      else if (nextIssues) row.appendChild(nextIssues);
      issues = nextIssues;
    };
    pendingCardTag = { lawId: m.lawId };
    const row: HTMLElement = appliedRow(
      law?.name || m.lawId,
      m.smpPath,
      law?.variables ?? [],
      m.values,
      () => {
        state!.materials.splice(i, 1);
        scheduleSend();
        render();
      },
      "material",
      refreshDerived,
      (f) => {
        const table = law?.tables?.find((t) => t.dataField === f.id);
        return table === undefined
          ? undefined
          : tableFieldEditor(f, table, () => m.values[f.id], (v) => {
              m.values[f.id] = v;
              scheduleSend();
              refreshDerived();
            });
      }
    );
    if (m.lawId === "beam_2d" || m.lawId === "beam_3d") {
      const designer = document.createElement("button");
      designer.textContent = "Section Designer…";
      designer.onclick = () => openDesigner(m.values.sectionDesign ? JSON.parse(String(m.values.sectionDesign)) : undefined, (section, result) => {
        assignmentCheck(result, m.lawId === "beam_2d" ? 2 : 3);
        Object.assign(m.values, sectionValues(section, result));
        delete m.preset;
        scheduleSend();
        render();
      });
      row.append(designer);
      if (m.values.sectionDesign) {
        const detach = document.createElement("button");
        detach.textContent = "Detach section";
        detach.onclick = () => { delete m.values.sectionDesign; scheduleSend(); render(); };
        row.append(detach);
      }
    }
    refreshDerived();
    body.appendChild(row);
  });
  host.appendChild(form);
}

/**
 * The Additional settings card (roadmap item 80): one raw JSON box per solver
 * document, merged last into that document. The text is the case state; empty
 * boxes delete their key, so a case without a patch stays byte-identical.
 */
function additionalSettingsCard(decl: ProblemtypeDeclaration): HTMLElement {
  const current = state;
  if (!current) return document.createElement("div");
  const declared = solverDocumentNames(decl);
  const map = current.additionalSettings ?? {};
  const documents = additionalSettingsDocuments(decl, current);
  const filled = documents.filter((d) => (map[d] ?? "").trim().length > 0).length;
  const { form, body } = cardBlock({
    key: `${decl.id}:additional-settings`,
    title: t("Additional settings"),
    icon: "ptSolver",
    collapsed: true,
    count: filled,
  });
  const hint = document.createElement("div");
  hint.className = "pt-hint";
  hint.textContent = t(
    "A JSON object merged last into each solver document with JSON Merge Patch rules: objects merge, other values replace, null removes a key. Empty leaves the document unchanged. Preflight lists every path it changes."
  );
  body.appendChild(hint);

  for (const doc of documents) {
    const unknown = !declared.includes(doc);
    const row = document.createElement("div");
    row.className = "pt-additional";
    const head = document.createElement("div");
    head.className = "pt-additional-head";
    const name = document.createElement("code");
    name.textContent = doc;
    head.appendChild(name);
    if (unknown) {
      const mark = document.createElement("span");
      mark.className = "pt-additional-unknown";
      mark.textContent = t("not written by this problemtype");
      head.appendChild(mark);
      const remove = document.createElement("button");
      remove.type = "button";
      remove.className = "pt-additional-remove";
      remove.textContent = t("Remove");
      remove.addEventListener("click", () => {
        const settings = current.additionalSettings;
        if (!settings) return;
        delete settings[doc];
        if (Object.keys(settings).length === 0) delete current.additionalSettings;
        scheduleSend();
        render();
      });
      head.appendChild(remove);
    }
    row.appendChild(head);

    const textarea = document.createElement("textarea");
    textarea.className = "pt-additional-text";
    textarea.rows = 6;
    textarea.spellcheck = false;
    textarea.value = map[doc] ?? "";
    textarea.setAttribute("aria-label", doc);
    const status = document.createElement("div");
    status.className = "pt-hint pt-additional-status";
    const updateStatus = (): void => {
      if (textarea.value.trim().length === 0) {
        status.textContent = t("No changes.");
        status.classList.remove("pt-additional-error");
        return;
      }
      const parsed = parsePatchText(textarea.value, doc);
      if (parsed.problem) {
        status.textContent = parsed.problem.message;
        status.classList.add("pt-additional-error");
      } else {
        status.textContent = t("Valid JSON object.");
        status.classList.remove("pt-additional-error");
      }
    };
    textarea.addEventListener("input", () => {
      const settings = (current.additionalSettings ??= {});
      if (textarea.value.trim().length === 0) {
        delete settings[doc];
        if (Object.keys(settings).length === 0) delete current.additionalSettings;
      } else {
        settings[doc] = textarea.value;
      }
      updateStatus();
      scheduleSend();
    });
    updateStatus();
    row.appendChild(textarea);
    row.appendChild(status);
    body.appendChild(row);
  }
  return form;
}

function renderOutput(decl: ProblemtypeDeclaration): void {
  const host = el("pt-output");
  if (!host || !state) return;
  host.textContent = "";
  host.appendChild(stageCaption("Results", "results"));
  const { form, body } = cardBlock({
    key: `${decl.id}:output`,
    title: t("Output"),
    icon: "field",
    collapsed: true,
  });
  const out = state.output;
  body.appendChild(
    fieldInput(
      {
        id: "format",
        label: "format",
        type: "enum",
        options: [{ value: "ascii" }, { value: "binary" }],
      },
      out.format,
      (v) => {
        out.format = v === "binary" ? "binary" : "ascii";
        scheduleSend();
      }
    )
  );
  body.appendChild(
    fieldInput(
      {
        id: "controlType",
        label: "control",
        type: "enum",
        options: [
          { value: "step", label: "every N steps" },
          { value: "time", label: "every Δt" },
        ],
      },
      out.controlType,
      (v) => {
        out.controlType = v === "time" ? "time" : "step";
        scheduleSend();
      }
    )
  );
  body.appendChild(
    fieldInput({ id: "interval", label: "interval", type: "number" }, out.interval, (v) => {
      out.interval = Number(v) > 0 ? Number(v) : 1;
      scheduleSend();
    })
  );
  body.appendChild(
    fieldInput(
      { id: "nodalVariables", label: "nodal vars", type: "string", help: "Comma-separated Kratos variable names written to vtk_output" },
      out.nodalVariables.join(", "),
      (v) => {
        out.nodalVariables = String(v)
          .split(",")
          .map((s) => s.trim())
          .filter((s) => s.length > 0);
        scheduleSend();
      }
    )
  );
  // Contact results the mortar formulations publish at nodes (roadmap item 55);
  // one click adds the variable to the list above. Offered only while a
  // structural case declares pairs, and only those that are missing.
  const contactPairs = state.contact?.pairs ?? [];
  if (supportsContact(decl.id) && contactPairs.length > 0) {
    const frictional = contactPairs.some(
      (p) => (p.formulation === "frictional" || (p.formulation === "penalty" && (p.frictionCoefficient ?? 0) > 0))
    );
    const offered = [...CONTACT_RESULT_VARIABLES, ...(frictional ? [CONTACT_FRICTION_VARIABLE] : [])].filter(
      (name) => !out.nodalVariables.includes(name)
    );
    if (offered.length > 0) {
      const row = document.createElement("div");
      row.className = "pt-contact-results";
      const caption = document.createElement("span");
      caption.className = "pt-assign-path";
      caption.textContent = t("contact results:");
      row.appendChild(caption);
      for (const name of offered) {
        const chip = document.createElement("button");
        chip.type = "button";
        chip.className = "pt-chip";
        chip.textContent = name;
        chip.title = t("Add to nodal vars");
        chip.addEventListener("click", () => {
          if (!out.nodalVariables.includes(name)) out.nodalVariables.push(name);
          renderOutput(decl);
          scheduleSend();
        });
        row.appendChild(chip);
      }
      body.appendChild(row);
    }
  }
  body.appendChild(
    fieldInput(
      {
        id: "gaussInElements",
        label: "gauss in elements",
        type: "string",
        help: "Comma-separated Gauss-point variable names written unsmoothed to vtk_output CellData (gauss_point_variables_in_elements)",
      },
      (out.gaussInElements ?? []).join(", "),
      (v) => {
        const list = String(v)
          .split(",")
          .map((s) => s.trim())
          .filter((s) => s.length > 0);
        if (list.length > 0) out.gaussInElements = list;
        else delete out.gaussInElements;
        scheduleSend();
      }
    )
  );
  body.appendChild(
    fieldInput(
      {
        id: "exportFormats",
        label: "also export as",
        type: "string",
        help: "Comma-separated formats (.xdmf, .pvd, .exo, .msh, .med, …) the finished run's VTK output is converted to with meshio++. .xdmf and .pvd pack the series into one file; the others write one file per step into converted/",
      },
      (out.exportFormats ?? []).join(", "),
      (v) => {
        const list = String(v)
          .split(",")
          .map((s) => s.trim())
          .filter((s) => s.length > 0);
        if (list.length > 0) out.exportFormats = list;
        else delete out.exportFormats;
        scheduleSend();
      }
    )
  );
  host.appendChild(form);
}

/** The Restart card (roadmap item 29): save restart files, start from another run. */
function renderRestart(decl: ProblemtypeDeclaration): void {
  const host = el("pt-restart");
  if (!host) return;
  host.textContent = "";
  if (!state || !supportsRestart(decl.id)) return;
  const restart = (state.restart ??= {});
  const { form, body } = cardBlock({ key: `${decl.id}:restart`, title: t("Restart"), icon: "runCase", collapsed: true });
  const saving = restart.save !== undefined;
  const saveBox = fieldInput(
    { id: "restartSave", label: t("save restart files"), type: "bool" },
    saving,
    (v) => {
      if (v === true) restart.save = restart.save ?? { frequency: 10, controlType: "step" };
      else delete restart.save;
      tidyRestart();
      renderRestart(decl);
      scheduleSend();
    }
  );
  body.appendChild(saveBox);
  if (restart.save) {
    const save = restart.save;
    body.appendChild(
      fieldInput({ id: "restartControl", label: t("control"), type: "enum", options: [{ value: "step", label: t("every N steps") }, { value: "time", label: t("every Δt") }] },
        save.controlType, (v) => { save.controlType = v === "time" ? "time" : "step"; scheduleSend(); })
    );
    body.appendChild(
      fieldInput({ id: "restartFrequency", label: t("interval"), type: "number" }, save.frequency, (v) => {
        save.frequency = Number(v) > 0 ? Number(v) : 1;
        scheduleSend();
      })
    );
    body.appendChild(
      fieldInput({ id: "restartKeep", label: t("files to keep"), type: "number", help: t("0 keeps every file") }, save.keep ?? 0, (v) => {
        const n = Math.floor(Number(v));
        if (n > 0) save.keep = n;
        else delete save.keep;
        scheduleSend();
      })
    );
  }
  const row = document.createElement("div");
  row.className = "pt-restart-from";
  const text = document.createElement("span");
  text.id = "pt-restart-from-label";
  text.textContent = restart.from
    ? `${t("Start from")}: ${restart.from.runDirectory}${restart.from.label !== undefined ? ` @ ${restart.from.label}` : ` (${t("latest")})`}`
    : t("Starts from the mesh (no restart)");
  const choose = document.createElement("button");
  choose.type = "button";
  choose.id = "pt-restart-choose";
  choose.className = "panel-btn";
  choose.textContent = t("Choose run…");
  choose.addEventListener("click", () => post({ type: "ptRestartPick" }));
  row.append(text, choose);
  if (restart.from) {
    const clear = document.createElement("button");
    clear.type = "button";
    clear.id = "pt-restart-clear";
    clear.className = "panel-btn";
    clear.textContent = t("Clear");
    clear.addEventListener("click", () => {
      delete restart.from;
      tidyRestart();
      renderRestart(decl);
      scheduleSend();
    });
    row.append(clear);
  }
  body.appendChild(row);
  host.appendChild(form);
}

/** The Parallel card (roadmap item 32): the MPI/Trilinos variant of the generated case. */
function renderParallel(decl: ProblemtypeDeclaration): void {
  const host = el("pt-parallel");
  if (!host) return;
  host.textContent = "";
  if (!state || !supportsMpi(decl.id)) return;
  const { form, body } = cardBlock({ key: `${decl.id}:parallel`, title: t("Parallel"), icon: "runCase", collapsed: true });
  body.appendChild(
    fieldInput(
      { id: "parallelMpi", label: t("MPI (Trilinos)"), type: "bool", help: t("Generate the distributed variant: parallel_type MPI and an algebraic multigrid solver. Launch it with mpirun; serial-only solvers are refused.") },
      state.parallel !== undefined,
      (v) => {
        if (v === true) state!.parallel = { type: "mpi", ...(state!.parallel?.partitionInMemory ? { partitionInMemory: true } : {}) };
        else delete state!.parallel;
        renderParallel(decl);
        scheduleSend();
      }
    )
  );
  if (state.parallel) {
    const par = state.parallel;
    body.appendChild(
      fieldInput(
        { id: "parallelSolver", label: t("distributed solver"), type: "enum", options: [{ value: "amgcl", label: "AMG (amgcl)" }, { value: "amesos", label: t("Direct (Amesos Klu)") }, { value: "multi_level", label: t("Multilevel (ML)") }] },
        par.solver ?? "amgcl",
        (v) => {
          if (v === "amesos" || v === "multi_level") par.solver = v;
          else delete par.solver;
          scheduleSend();
        }
      )
    );
    body.appendChild(
      fieldInput(
        { id: "parallelInMemory", label: t("partition in memory"), type: "bool", help: t("Every rank reads the mesh and partitions it in memory (no pre-partitioned input).") },
        par.partitionInMemory === true,
        (v) => {
          if (v === true) par.partitionInMemory = true;
          else delete par.partitionInMemory;
          scheduleSend();
        }
      )
    );
  }
  host.appendChild(form);
}

/** Drops an empty `restart` so a card nobody used leaves the case file unchanged. */
function tidyRestart(): void {
  if (state?.restart && !state.restart.save && !state.restart.from) delete state.restart;
}

/** The host's `ptRestartPicked` reply to **Choose run…**. */
export function setProblemtypeRestartPicked(msg: { runDirectory?: string; label?: number }): void {
  const decl = currentDecl();
  if (!state || !decl || typeof msg.runDirectory !== "string" || !msg.runDirectory) return;
  state.restart = {
    ...state.restart,
    from: { runDirectory: msg.runDirectory, ...(typeof msg.label === "number" ? { label: msg.label } : {}) },
  };
  renderRestart(decl);
  scheduleSend();
}

/** Drops an empty `contact` so a card nobody used leaves the case file unchanged. */
function tidyContact(): void {
  if (state?.contact && state.contact.pairs.length === 0) delete state.contact;
}

/** The Contact card (roadmap item 55): the structural problemtype's contact pairs. */
function renderContact(decl: ProblemtypeDeclaration): void {
  const host = el("pt-contact");
  if (!host) return;
  host.textContent = "";
  if (!state || !supportsContact(decl.id)) return;
  const { form, body } = cardBlock({ key: `${decl.id}:contact`, title: t("Contact"), icon: "ptCoupling", collapsed: true });
  const contact = state.contact;
  const pairs = contact?.pairs ?? [];
  body.appendChild(
    fieldInput(
      {
        id: "contactEnable",
        label: t("contact pairs"),
        type: "bool",
        help: t("Tie two surfaces together or press them against each other (ContactStructuralMechanicsApplication). Eigenvalue, harmonic and MPI cases are refused."),
      },
      pairs.length > 0,
      (v) => {
        if (v === true) {
          state!.contact = {
            pairs: [{ slave: smpPaths[0] ?? "", master: smpPaths[1] ?? smpPaths[0] ?? "", formulation: "tie" }],
          };
        } else {
          delete state!.contact;
        }
        renderContact(decl);
        // The Output card's contact-result suggestions follow the pairs.
        renderOutput(decl);
        scheduleSend();
      }
    )
  );
  if (contact) {
    contact.pairs.forEach((pair, i) => body.appendChild(contactPairBox(pair, i, decl)));
    const add = document.createElement("button");
    add.type = "button";
    add.id = "pt-contact-add";
    add.className = "panel-btn";
    add.textContent = t("Add pair");
    add.title = t("Kratos takes the pairs of one process entry 0–9; more are chunked into further entries");
    add.addEventListener("click", () => {
      contact.pairs.push({
        slave: smpPaths[0] ?? "",
        master: smpPaths[1] ?? smpPaths[0] ?? "",
        formulation: "tie",
      });
      renderContact(decl);
      scheduleSend();
    });
    body.appendChild(add);
  }
  host.appendChild(form);
}

/** One contact pair: its two sides, the formulation and the settings it takes. */
function contactPairBox(pair: ContactPairState, index: number, decl: ProblemtypeDeclaration): HTMLElement {
  // fieldInput marks the field on the row's data attribute; the pair's controls
  // get a DOM id each, so a check can reach pair N's control specifically.
  const withId = (wrap: HTMLElement, id: string): HTMLElement => {
    const control = wrap.querySelector<HTMLInputElement | HTMLSelectElement>("input, select");
    if (control) control.id = id;
    return wrap;
  };
  const box = document.createElement("div");
  box.className = "pt-assign pt-entry";
  box.dataset.contactPair = String(index);
  const head = document.createElement("div");
  head.className = "pt-assign-head";
  const glyph = iconSpan("ptCoupling", "toolbar-icon pt-assign-icon");
  if (glyph) head.appendChild(glyph);
  const label = document.createElement("span");
  label.className = "pt-assign-label";
  label.textContent = t("Pair {n}", { n: String(index + 1) });
  head.appendChild(label);
  const del = document.createElement("button");
  del.type = "button";
  del.className = "pt-assign-del";
  del.textContent = "×";
  del.title = t("Remove pair {n}", { n: String(index + 1) });
  del.addEventListener("click", () => {
    const contact = state!.contact!;
    contact.pairs.splice(index, 1);
    tidyContact();
    renderContact(decl);
    scheduleSend();
  });
  head.appendChild(del);
  box.appendChild(head);
  const slave = smpSelect(pair.slave, (v) => {
    pair.slave = v;
    scheduleSend();
  });
  slave.id = `pt-contact-slave-${index}`;
  const slaveRow = document.createElement("label");
  slaveRow.className = "edit-field pt-field";
  const slaveCaption = document.createElement("span");
  slaveCaption.textContent = t("slave");
  slaveRow.append(slaveCaption, slave);
  box.appendChild(slaveRow);
  const master = smpSelect(pair.master, (v) => {
    pair.master = v;
    scheduleSend();
  });
  master.id = `pt-contact-master-${index}`;
  const masterRow = document.createElement("label");
  masterRow.className = "edit-field pt-field";
  const masterCaption = document.createElement("span");
  masterCaption.textContent = t("master");
  masterRow.append(masterCaption, master);
  box.appendChild(masterRow);
  box.appendChild(
    withId(
      fieldInput(
        {
          id: `pt-contact-formulation-${index}`,
          label: t("formulation"),
          type: "enum",
          options: [
            { value: "tie", label: t("Tie (mesh tying)") },
            { value: "frictionless", label: t("ALM frictionless") },
            { value: "frictional", label: t("ALM frictional") },
            { value: "penalty", label: t("Penalty") },
          ],
        },
        pair.formulation,
        (v) => {
          pair.formulation = (v === "frictional" || v === "penalty" ? v : v === "frictionless" ? "frictionless" : "tie") as typeof pair.formulation;
          renderContact(decl);
          scheduleSend();
        }
      ),
      `pt-contact-formulation-${index}`
    )
  );
  if (pair.formulation === "frictional" || pair.formulation === "penalty") {
    box.appendChild(
      withId(
        fieldInput(
          { id: `pt-contact-friction-${index}`, label: t("friction coefficient"), type: "number", help: t("Coulomb μ; 0 makes a penalty pair frictionless") },
          pair.frictionCoefficient ?? 0,
          (v) => {
            const n = Number(v);
            if (Number.isFinite(n) && n > 0) pair.frictionCoefficient = n;
            else delete pair.frictionCoefficient;
            scheduleSend();
          }
        ),
        `pt-contact-friction-${index}`
      )
    );
  }
  if (pair.formulation === "tie") {
    box.appendChild(
      withId(
        fieldInput(
          { id: `pt-contact-variable-${index}`, label: t("tied variable"), type: "string", help: t("The Kratos variable the pair ties; DISPLACEMENT unless named") },
          pair.tieVariable ?? "DISPLACEMENT",
          (v) => {
            const text = String(v).trim();
            if (text && text !== "DISPLACEMENT") pair.tieVariable = text;
            else delete pair.tieVariable;
            scheduleSend();
          }
        ),
        `pt-contact-variable-${index}`
      )
    );
    box.appendChild(
      withId(
        fieldInput(
          { id: `pt-contact-condensation-${index}`, label: t("static condensation"), type: "bool", help: t("Condense the tying constraints out of the system") },
          pair.staticCondensation === true,
          (v) => {
            if (v === true) pair.staticCondensation = true;
            else delete pair.staticCondensation;
            scheduleSend();
          }
        ),
        `pt-contact-condensation-${index}`
      )
    );
  }
  box.appendChild(
    withId(
      fieldInput(
        { id: `pt-contact-search-${index}`, label: t("search factor"), type: "number", help: t("Contact-search radius in element sizes; Kratos' default is 3.5") },
        pair.searchFactor ?? 3.5,
        (v) => {
          const n = Number(v);
          if (Number.isFinite(n) && n > 0 && n !== 3.5) pair.searchFactor = n;
          else delete pair.searchFactor;
          scheduleSend();
        }
      ),
      `pt-contact-search-${index}`
    )
  );
  return box;
}

/** The Stages card (roadmap item 57): the ordered stages of a multi-stage analysis. */
function renderStages(decl: ProblemtypeDeclaration): void {
  const host = el("pt-stages");
  if (!host) return;
  host.textContent = "";
  if (!state || !supportsStages(decl.id)) return;
  const { form, body } = cardBlock({ key: `${decl.id}:stages`, title: t("Stages"), icon: "play", collapsed: true });
  const stages = state.stages;
  body.appendChild(
    fieldInput(
      {
        id: "stagesEnable",
        label: t("multi-stage analysis"),
        type: "bool",
        help: t("Run the case as an ordered list of stages through Kratos' sequential orchestrator: one shared model, each stage with its own time span, analysis and active loads. Eigenvalue, harmonic, contact, restart and MPI cases are refused."),
      },
      (stages?.length ?? 0) > 0,
      (v) => {
        if (v === true) {
          state!.stages = [{}, {}];
        } else {
          delete state!.stages;
          delete state!.stageCheckpoints;
        }
        renderStages(decl);
        scheduleSend();
      }
    )
  );
  if (stages && stages.length > 0) {
    const parts = decl.partsCondition;
    const movable = decl.conditions.filter((c) => c.id !== parts && c.list !== "list_other_processes");
    stages.forEach((stage, i) => {
      body.appendChild(stageBox(stage, i, decl, movable));
    });
    const add = document.createElement("button");
    add.type = "button";
    add.id = "pt-stages-add";
    add.className = "panel-btn";
    add.textContent = t("Add stage");
    add.addEventListener("click", () => {
      state!.stages!.push({});
      renderStages(decl);
      scheduleSend();
    });
    body.appendChild(add);
    body.appendChild(
      fieldInput(
        { id: "stageCheckpoints", label: t("checkpoint between stages"), type: "bool", help: t("Pickle each stage's state so an interrupted run can resume (the orchestrator's own checkpointing; not the .rest restart files).") },
        state.stageCheckpoints === true,
        (v) => {
          if (v === true) state!.stageCheckpoints = true;
          else delete state!.stageCheckpoints;
          scheduleSend();
        }
      )
    );
  }
  host.appendChild(form);
}

/** One stage of the multi-stage list: what differs from the case's own setup. */
function stageBox(stage: StageState, index: number, decl: ProblemtypeDeclaration, movable: ConditionSpec[]): HTMLElement {
  const box = document.createElement("div");
  box.className = "pt-assign pt-entry";
  box.dataset.stage = String(index);
  const head = document.createElement("div");
  head.className = "pt-assign-head";
  const glyph = iconSpan("play", "toolbar-icon pt-assign-icon");
  if (glyph) head.appendChild(glyph);
  const label = document.createElement("span");
  label.className = "pt-assign-label";
  label.textContent = stageLabel(stage, index, new Set());
  head.appendChild(label);
  const del = document.createElement("button");
  del.type = "button";
  del.className = "pt-assign-del";
  del.textContent = "×";
  del.title = t("Remove stage {n}", { n: String(index + 1) });
  del.addEventListener("click", () => {
    state!.stages!.splice(index, 1);
    if (state!.stages!.length === 0) delete state!.stages;
    renderStages(decl);
    scheduleSend();
  });
  head.appendChild(del);
  box.appendChild(head);
  box.appendChild(
    fieldInput(
      { id: `pt-stage-label-${index}`, label: t("name"), type: "string", help: t("The stage's name in the project file; blank names one stage_<n>") },
      stage.label ?? "",
      (v) => {
        const text = String(v).trim();
        if (text) stage.label = text;
        else delete stage.label;
        scheduleSend();
      }
    )
  );
  // What a stage may switch, labelled by the problemtype's own fields.
  const problemFields = decl.sections.find((s) => s.id === "problem")?.fields ?? [];
  for (const choice of stageChoices(decl.id)) {
    const spec = problemFields.find((f) => f.id === choice.field);
    if (!spec) continue;
    box.appendChild(
      fieldInput(
        {
          id: `pt-stage-${choice.key}-${index}`,
          label: spec.label,
          type: "enum",
          options: [{ value: "", label: t("as the case") }, ...(spec.options ?? []).filter((o) => choice.options.includes(String(o.value)))],
        },
        stage[choice.key] ?? "",
        (v) => {
          if (v) stage[choice.key] = String(v);
          else delete stage[choice.key];
          scheduleSend();
        }
      )
    );
  }
  box.appendChild(
    fieldInput(
      { id: `pt-stage-start-${index}`, label: t("start time [s]"), type: "number" },
      stage.startTime ?? 0,
      (v) => {
        const n = Number(v);
        if (Number.isFinite(n)) stage.startTime = n;
        else delete stage.startTime;
        scheduleSend();
      }
    )
  );
  box.appendChild(
    fieldInput(
      { id: `pt-stage-end-${index}`, label: t("end time [s]"), type: "number" },
      stage.endTime ?? 1,
      (v) => {
        const n = Number(v);
        if (Number.isFinite(n)) stage.endTime = n;
        else delete stage.endTime;
        scheduleSend();
      }
    )
  );
  if (movable.length > 0) {
    const active = stage.activeConditions ?? [];
    box.appendChild(
      fieldInput(
        { id: `pt-stage-active-${index}`, label: t("conditions active in this stage"), type: "string", help: t("Comma-separated condition ids; blank keeps every assignment active. The Parts condition is always active.") },
        active.join(", "),
        (v) => {
          const list = String(v)
            .split(",")
            .map((s) => s.trim())
            .filter((s) => s.length > 0);
          if (list.length > 0) stage.activeConditions = list;
          else delete stage.activeConditions;
          scheduleSend();
        }
      )
    );
    const known = document.createElement("div");
    known.className = "pt-contact-results";
    const caption = document.createElement("span");
    caption.className = "pt-assign-path";
    caption.textContent = t("conditions:");
    known.appendChild(caption);
    for (const c of movable) {
      const chip = document.createElement("button");
      chip.type = "button";
      chip.className = "pt-chip";
      chip.textContent = c.label;
      chip.title = c.id;
      chip.addEventListener("click", () => {
        const list = stage.activeConditions ?? [];
        if (!list.includes(c.id)) stage.activeConditions = [...list, c.id];
        renderStages(decl);
        scheduleSend();
      });
      known.appendChild(chip);
    }
    box.appendChild(known);
  }
  return box;
}

/** Host-computed time-step guidance (fluid only); empty lines hides it. */
export function setProblemtypeEstimate(msg: { lines?: string[]; suggestion?: { endTime: number; label: string } }): void {
  const box = el("pt-estimate");
  if (!box) return;
  const lines = msg.lines ?? [];
  const kids: HTMLElement[] = lines.map((l) => {
    const p = document.createElement("div");
    p.textContent = l;
    return p;
  });
  if (msg.suggestion !== undefined && Number.isFinite(msg.suggestion.endTime)) {
    const use = document.createElement("button");
    use.type = "button";
    use.className = "panel-btn";
    use.textContent = t("Use suggested end time ({v})", { v: msg.suggestion.label });
    use.title = t("Write the suggested end time into this case's time settings");
    use.addEventListener("click", () => {
      const input = document.querySelector('[data-field="endTime"] input') as HTMLInputElement | null;
      if (!input) return;
      input.value = String(msg.suggestion!.endTime);
      input.dispatchEvent(new Event("input", { bubbles: true }));
      input.dispatchEvent(new Event("change", { bubbles: true }));
    });
    kids.push(use);
  }
  box.replaceChildren(...kids);
  box.hidden = kids.length === 0;
}

/** One preflight finding as the host posts it (see src/problemtype/preflight.ts). */
interface PreflightFinding {
  severity: "error" | "warning" | "info";
  code: string;
  message: string;
  target?: PreflightTarget;
}

/** What a finding points at (mirrors FindingTarget in src/problemtype/preflight.ts). */
export interface PreflightTarget {
  smpPath?: string;
  conditionId?: string;
  lawId?: string;
  propertyId?: number;
  entityKind?: "Elements" | "Conditions" | "Geometries";
  entityIds?: number[];
  nodeIds?: number[];
  relatedSmpPath?: string;
  relatedConditionId?: string;
  sharedNodeCount?: number;
  appliedOrder?: number;
  relatedAppliedOrder?: number;
  valuesDiffer?: boolean;
}

let preflightFrameHandler: (smpPath: string) => void = () => {};
let preflightTargetHandler: (target: PreflightTarget) => void = () => {};
/** The Preflight card starts open and remembers the user's choice across updates. */
let preflightOpen = true;
let lastPreflight: { counts: Record<string, number>; findings: PreflightFinding[] } | undefined;
/** Handoff banner Review list open state (roadmap item 72). */
let handoffReviewOpen = false;
let lastHandoff: HandoffSuggestionsReport | undefined;

/** Lets the host page decide what "show me that part" means (frame its outline layer). */
export function setPreflightFrameHandler(handler: (smpPath: string) => void): void {
  preflightFrameHandler = handler;
}

/** Lets the host page act on entity ids / a Properties id (selection overlay, Properties editor). */
export function setPreflightTargetHandler(handler: (target: PreflightTarget) => void): void {
  preflightTargetHandler = handler;
}

/** Scrolls the case form to the card a finding names and flashes it. Returns whether one was found. */
function scrollToCard(target: PreflightTarget): boolean {
  const sel = target.conditionId
    ? `[data-condition-id="${CSS.escape(target.conditionId)}"]`
    : target.lawId
    ? `[data-law-id="${CSS.escape(target.lawId)}"]`
    : undefined;
  if (!sel) return false;
  const cards = Array.from(document.querySelectorAll<HTMLElement>(sel));
  const card = target.smpPath ? cards.find((c) => c.dataset.smpPath === target.smpPath) ?? cards[0] : cards[0];
  if (!card) return false;
  card.scrollIntoView({ block: "center", behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" });
  card.classList.add("pt-flash");
  window.setTimeout(() => card.classList.remove("pt-flash"), 1200);
  return true;
}

/**
 * The conflict badge on both condition cards of a shared-node finding (roadmap
 * item 81). It is applied AFTER the form is built, from the same finding the
 * Preflight card renders, so it never rebuilds the cards or steals focus — a
 * report arriving while a field is being edited only adds or removes badges.
 */
function applyConflictBadges(): void {
  const host = el("pt-assignments");
  if (!host) return;
  for (const old of Array.from(host.querySelectorAll(".pt-conflict-badge"))) old.remove();
  const findings = lastPreflight?.findings ?? [];
  if (findings.length === 0) return;
  const decl = currentDecl();
  const cards = Array.from(host.querySelectorAll<HTMLElement>(".pt-assign[data-condition-id]"));
  const cardFor = (conditionId: string, smpPath: string): HTMLElement | undefined =>
    cards.find((c) => c.dataset.conditionId === conditionId && c.dataset.smpPath === smpPath);
  for (const f of findings) {
    const target = f.target;
    if (f.code !== "condition-shared-nodes" || !target?.conditionId || !target.smpPath || !target.relatedConditionId || !target.relatedSmpPath) continue;
    for (const side of ["self", "related"] as const) {
      const conditionId = side === "self" ? target.conditionId : target.relatedConditionId;
      const smpPath = side === "self" ? target.smpPath : target.relatedSmpPath;
      const card = cardFor(conditionId, smpPath);
      if (card) {
        const badge = conflictBadge(f, target, side, decl);
        const head = card.querySelector(".pt-assign-head");
        if (head) card.insertBefore(badge, head.nextSibling);
        else card.prepend(badge);
      }
    }
  }
}

function conflictBadge(
  finding: PreflightFinding,
  target: PreflightTarget,
  side: "self" | "related",
  decl: ProblemtypeDeclaration | undefined
): HTMLElement {
  const selfCondition = target.conditionId as string;
  const selfPath = target.smpPath as string;
  const relatedCondition = target.relatedConditionId as string;
  const relatedPath = target.relatedSmpPath as string;
  const clickedCondition = side === "self" ? selfCondition : relatedCondition;
  const clickedPath = side === "self" ? selfPath : relatedPath;
  const otherCondition = side === "self" ? relatedCondition : selfCondition;
  const otherPath = side === "self" ? relatedPath : selfPath;
  const otherLabel = decl?.conditions.find((c) => c.id === otherCondition)?.label ?? otherCondition;
  const order = side === "self" ? target.appliedOrder : target.relatedAppliedOrder;
  const otherOrder = side === "self" ? target.relatedAppliedOrder : target.appliedOrder;
  const earlier = order !== undefined && otherOrder !== undefined ? order < otherOrder : side === "self";
  const n = target.sharedNodeCount ?? target.entityIds?.length ?? 0;
  const vars = { n, condition: otherLabel, part: otherPath, order: order ?? "?", otherOrder: otherOrder ?? "?" };
  const text =
    target.valuesDiffer === false
      ? t("Shares {n} nodes with {condition} on {part} · process {order} and {otherOrder}, same value", vars)
      : earlier
      ? t("Shares {n} nodes with {condition} on {part} · process {order}, overwritten by process {otherOrder}", vars)
      : t("Shares {n} nodes with {condition} on {part} · process {order}, wins over process {otherOrder}", vars);
  const badge = document.createElement("button");
  badge.type = "button";
  badge.className = "pt-conflict-badge";
  badge.title = finding.message;
  badge.setAttribute("aria-label", text);
  const mark = document.createElement("span");
  mark.className = "pt-conflict-mark";
  mark.setAttribute("aria-hidden", "true");
  mark.textContent = "▲";
  badge.append(mark, document.createTextNode(text));
  badge.addEventListener("click", () => {
    // The scene side only needs the shared ids; the ids above keep it tied to
    // the clicked card if a future action also scrolls.
    preflightTargetHandler({ ...target, conditionId: clickedCondition, smpPath: clickedPath });
  });
  return badge;
}

function plural(n: number, word: string): string {
  return `${n} ${word}${n === 1 ? "" : "s"}`;
}

/** The case preflight: severity-grouped rows, a part-bearing row frames that part on click. */
export function setProblemtypePreflight(msg: {
  active?: boolean;
  counts?: Record<string, number>;
  findings?: PreflightFinding[];
  handoffSuggestions?: HandoffSuggestionsReport;
}): void {
  const box = el("pt-preflight");
  if (!box) return;
  const findings = msg.findings ?? [];
  lastPreflight = msg.active ? { counts: msg.counts ?? {}, findings } : undefined;
  if (msg.handoffSuggestions) lastHandoff = msg.handoffSuggestions;
  else if (msg.active) lastHandoff = undefined;
  if (!msg.active) {
    box.replaceChildren();
    box.hidden = true;
    applyConflictBadges();
    return;
  }
  const counts = msg.counts ?? {};
  const head = document.createElement("button");
  head.type = "button";
  head.className = "pt-preflight-head";
  head.setAttribute("aria-expanded", String(preflightOpen));
  const title = document.createElement("span");
  title.className = "pt-preflight-title";
  title.textContent = t("Preflight");
  head.appendChild(title);
  const summary = document.createElement("span");
  summary.className = "pt-preflight-summary";
  const parts: string[] = [];
  if (counts.error) parts.push(plural(counts.error, "error"));
  if (counts.warning) parts.push(plural(counts.warning, "warning"));
  if (counts.info) parts.push(`${counts.info} note${counts.info === 1 ? "" : "s"}`);
  summary.textContent = parts.length > 0 ? parts.join(" · ") : "ready to generate";
  if (counts.error) summary.classList.add("error");
  head.appendChild(summary);
  head.addEventListener("click", () => {
    preflightOpen = !preflightOpen;
    if (lastPreflight) setProblemtypePreflight({ active: true, ...lastPreflight, ...(lastHandoff ? { handoffSuggestions: lastHandoff } : {}) });
  });
  const children: HTMLElement[] = [head];
  const handoff = msg.handoffSuggestions ?? lastHandoff;
  if (handoff && (handoff.suggestions.length > 0 || handoff.unusedRoles.length > 0)) {
    children.push(buildHandoffBanner(handoff));
    if (handoffReviewOpen) children.push(buildHandoffReview(handoff));
  }
  const rows = document.createElement("div");
  rows.className = "pt-preflight-rows";
  rows.hidden = !preflightOpen;
  for (const f of findings) {
    const tg = f.target;
    const actionable = !!tg && !!(tg.smpPath || tg.conditionId || tg.lawId || tg.propertyId !== undefined || (tg.entityIds && tg.entityIds.length > 0) || (tg.nodeIds && tg.nodeIds.length > 0));
    const row = document.createElement(actionable ? "button" : "div");
    row.className = `pt-preflight-row ${f.severity}`;
    row.title = f.code;
    const mark = document.createElement("span");
    mark.className = "pt-preflight-mark";
    mark.textContent = f.severity === "error" ? "!" : f.severity === "warning" ? "▲" : "i";
    mark.setAttribute("aria-label", f.severity);
    const text = document.createElement("span");
    text.textContent = f.message;
    row.append(mark, text);
    if (actionable && tg) {
      (row as HTMLButtonElement).type = "button";
      const what = tg.conditionId ?? tg.lawId ?? tg.smpPath ?? (tg.propertyId !== undefined ? `Properties ${tg.propertyId}` : "entities");
      row.title = `${f.code} — show "${what}"`;
      row.addEventListener("click", () => {
        // Card first (a form edit), then the scene side (frame / selection / Properties).
        scrollToCard(tg);
        if (tg.smpPath) preflightFrameHandler(tg.smpPath);
        if (tg.propertyId !== undefined || (tg.entityIds && tg.entityIds.length > 0) || (tg.nodeIds && tg.nodeIds.length > 0)) preflightTargetHandler(tg);
      });
    }
    rows.appendChild(row);
  }
  children.push(rows);
  box.replaceChildren(...children);
  box.hidden = false;
  applyConflictBadges();
}

function buildHandoffBanner(report: HandoffSuggestionsReport): HTMLElement {
  const banner = document.createElement("div");
  banner.className = "pt-handoff-banner";
  const text = document.createElement("span");
  text.className = "pt-handoff-text";
  const n = report.suggestions.length;
  text.textContent = n > 0 ? `${n} assignment${n === 1 ? "" : "s"} suggested by the CAD model` : "CAD model roles need review";
  banner.appendChild(text);
  if (n > 0) {
    const apply = document.createElement("button");
    apply.type = "button";
    apply.className = "pt-handoff-apply";
    apply.textContent = t("Apply");
    apply.title = t("Apply all suggested assignments (ordinary assignments afterwards)");
    apply.addEventListener("click", () => {
      const decl = currentDecl();
      if (!decl || !state) return;
      const out = applyHandoffSuggestions(state, decl, report);
      state = out.state;
      scheduleSend();
      render();
    });
    banner.appendChild(apply);
  }
  const review = document.createElement("button");
  review.type = "button";
  review.className = "pt-handoff-review";
  review.textContent = handoffReviewOpen ? t("Hide") : t("Review");
  review.title = t("List each suggestion and each unused role");
  review.addEventListener("click", () => {
    handoffReviewOpen = !handoffReviewOpen;
    if (lastPreflight) setProblemtypePreflight({ active: true, ...lastPreflight, ...(lastHandoff ? { handoffSuggestions: lastHandoff } : {}) });
  });
  banner.appendChild(review);
  return banner;
}

function buildHandoffReview(report: HandoffSuggestionsReport): HTMLElement {
  const list = document.createElement("div");
  list.className = "pt-handoff-review-list";
  for (const s of report.suggestions) {
    const row = document.createElement("div");
    row.className = "pt-handoff-row";
    const desc = document.createElement("span");
    let extra = "";
    if (s.kind === "material" && s.densityMismatch) extra = ` (density mismatch: manifest ${s.densityMismatch.manifest} vs preset ${s.densityMismatch.preset})`;
    desc.textContent = `${s.description}${extra}`;
    row.appendChild(desc);
    list.appendChild(row);
  }
  for (const u of report.unusedRoles) {
    const row = document.createElement("div");
    row.className = "pt-handoff-row unused";
    row.textContent = `Unused role "${u.role}" on ${u.part}: ${u.reason}`;
    list.appendChild(row);
  }
  return list;
}

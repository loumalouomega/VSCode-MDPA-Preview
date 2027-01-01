// The "Sew open borders" form of the Edit section: finds the pairs of borders
// that would be joined, lists them with a checkbox each, and has the viewer
// draw them. The markup lives in src/webviewChrome.ts; main.ts supplies the
// search and the drawing, because it owns the model and the scene.

import { t } from "../src/parser/i18n/runtime";
import type { BorderPair, BorderSearch } from "../src/parser/sewBorders";

export interface SewView {
  /** Throws, in plain words, when the mesh has no borders to sew. */
  find(tolerance: number | undefined): BorderSearch;
  /** Draws the borders of these pairs; none clears them. */
  draw(pairs: BorderPair[]): void;
}

let view: SewView | undefined;
let pairs: BorderPair[] = [];

const el = <T extends HTMLElement>(id: string): T | null => document.getElementById(id) as T | null;
const short = (v: number): string => String(Number(v.toPrecision(3)));
const boxes = (): HTMLInputElement[] => [...document.querySelectorAll<HTMLInputElement>("#sew-pairs input")];
const ticked = (): BorderPair[] => pairs.filter((_, i) => boxes()[i]?.checked);

/** The typed gap: undefined when left empty, null when it is not a length. */
function tolerance(): number | undefined | null {
  const text = el<HTMLInputElement>("sew-tol")?.value.trim() ?? "";
  if (!text) return undefined;
  const v = Number(text);
  return v > 0 ? v : null;
}

export function initSewForm(v: SewView): void {
  view = v;
  el("sew-find")?.addEventListener("click", find);
  // The list belongs to the gap it was found with.
  el("sew-tol")?.addEventListener("input", resetSewForm);
}

function note(text: string): void {
  const n = el("sew-note");
  if (n) n.textContent = text;
}

function find(): void {
  resetSewForm();
  const gap = tolerance();
  if (gap === null) { note(t("Type a gap above zero, or leave it empty.")); return; }
  let found: BorderSearch;
  try {
    found = view!.find(gap);
  } catch (err) {
    note(err instanceof Error ? err.message : String(err));
    return;
  }
  pairs = found.pairs;
  const list = el("sew-pairs");
  for (const p of pairs) {
    const row = document.createElement("label");
    row.className = "edit-check";
    const box = document.createElement("input");
    box.type = "checkbox";
    box.checked = p.problem === undefined;
    box.disabled = !box.checked;
    if (p.problem) row.title = p.problem;
    box.addEventListener("change", () => view!.draw(ticked()));
    const text = document.createElement("span");
    text.textContent = t("Pair {id}: {a} and {b} nodes, gap {gap}", { id: p.id, a: p.first.length, b: p.second.length, gap: short(p.gap) }) + (p.problem ? ` — ${t("cannot be joined")}` : "");
    row.append(box, text);
    list?.appendChild(row);
  }
  const lines = [pairs.length > 0
    ? t("First borders are drawn orange, second ones pink.")
    : t("No open borders lie within {gap} of each other.", { gap: short(found.tolerance) })];
  const near = Math.min(...found.apart.map((a) => a.gap));
  if (Number.isFinite(near)) lines.push(t("The nearest border left alone is {gap} away.", { gap: short(near) }));
  note(lines.join(" "));
  view!.draw(ticked());
}

/** Forgets the pairs: the mesh or the gap changed. */
export function resetSewForm(): void {
  if (pairs.length > 0) view?.draw([]);
  pairs = [];
  el("sew-pairs")?.replaceChildren();
  note("");
}

/** The operation the form stands for, or undefined while it cannot run. */
export function buildSewMsg(): Record<string, unknown> | undefined {
  const gap = tolerance();
  if (gap === null) { note(t("Type a gap above zero, or leave it empty.")); return undefined; }
  const msg: Record<string, unknown> = { type: "applyOp", op: "sewBorders", fixed: el<HTMLSelectElement>("sew-fixed")?.value || "first" };
  if (gap !== undefined) msg.tolerance = gap;
  if (pairs.length > 0) {
    const picked = ticked();
    if (picked.length === 0) { note(t("Tick at least one pair.")); return undefined; }
    if (picked.length < pairs.length) msg.pairs = picked.map((p) => p.id);
  }
  return msg;
}

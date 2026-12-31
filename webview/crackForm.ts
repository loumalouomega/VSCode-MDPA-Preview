// The "Insert crack" form of the Mesh Modification section: fields for the
// shape and its place, with the crack's outline drawn while the form is open.
// The markup lives in src/webviewChrome.ts; main.ts draws, because it owns the
// scene. The cut itself is src/parser/insertCrack.ts, run by the host.

import { t } from "../src/parser/i18n/runtime";
import { crackOutline, type CrackParams, type CrackShape } from "../src/parser/insertCrack";
import type { MdpaModel } from "../src/parser/types";

type Vec3 = [number, number, number];
type Bounds = MdpaModel["bounds"];

export interface CrackView {
  /** The model's bounding box, or undefined while nothing is loaded. */
  bounds(): Bounds | undefined;
  /** Draws lines over the mesh, shown as wires meanwhile; none ends that. */
  draw(lines: Vec3[][]): void;
}

let view: CrackView | undefined;
let drawn = false;

const input = (id: string): HTMLInputElement | null => document.getElementById(id) as HTMLInputElement | null;
const shape = (): CrackShape => ((document.getElementById("crack-shape") as HTMLSelectElement | null)?.value ?? "ellipse") as CrackShape;
const short = (v: number): string => String(Number(v.toPrecision(3)));
const isOpen = (): boolean => document.getElementById("crack-form")?.classList.contains("collapsed") === false;

function note(text: string): void {
  const n = document.getElementById("crack-note");
  if (n) n.textContent = text;
}

/** A typed number; undefined when empty. */
function number(id: string): number | undefined {
  const text = input(id)?.value.trim() ?? "";
  return text === "" ? undefined : Number(text);
}

const vector = (id: string): Vec3 => ["x", "y", "z"].map((k) => number(`crack-${id}-${k}`) ?? 0) as Vec3;

function params(): CrackParams {
  const kind = shape(), direction = vector("d");
  const out: CrackParams = { shape: kind, center: vector("c"), normal: vector("n") };
  if (direction.some((v) => v !== 0)) out.direction = direction;
  const rest: [keyof CrackParams, number | undefined][] = [["size", number("crack-size")], ["radius", number("crack-radius")]];
  if ([...out.center, ...out.normal, ...direction, ...rest.map(([, v]) => v ?? 0)].some(Number.isNaN)) throw new Error(t("Type numbers only."));
  if (kind !== "straight") rest.push(["a", number("crack-a")], ["b", number("crack-b")]);
  for (const [k, v] of rest) if (v !== undefined) Object.assign(out, { [k]: v });
  const name = input("crack-name")?.value.trim();
  if (name) out.name = name;
  return out;
}

export function initCrackForm(v: CrackView): void {
  view = v;
  const form = document.getElementById("crack-form");
  form?.querySelector(".edit-form-title")?.addEventListener("click", () => setTimeout(update));
  form?.addEventListener("input", update);
  form?.addEventListener("change", update);
}

/** Fills an empty form from the model: its centre, and a tenth of its smallest side. */
function suggest(b: Bounds): void {
  if (["x", "y", "z"].some((k) => input(`crack-c-${k}`)?.value.trim())) return;
  const sides = [0, 1, 2].map((k) => b.max[k] - b.min[k]);
  ["x", "y", "z"].forEach((k, i) => { const f = input(`crack-c-${k}`); if (f) f.value = short((b.min[i] + b.max[i]) / 2); });
  const a = input("crack-a");
  if (a && !a.value.trim()) a.value = short(Math.min(...sides.filter((s) => s > 0)) / 10);
}

function update(): void {
  const kind = shape();
  document.getElementById("crack-lengths")?.classList.toggle("hidden", kind === "straight");
  const b = view?.bounds();
  if (!isOpen() || !b) { clear(); return; }
  suggest(b);
  try {
    view!.draw(crackOutline(params(), b));
    drawn = true;
    note(t("The crack is drawn in orange. The short line is its normal."));
  } catch (err) {
    clear();
    note(err instanceof Error ? err.message : String(err));
  }
}

function clear(): void {
  if (drawn) view?.draw([]);
  drawn = false;
}

/** Another model was loaded, or this one changed: its scene was drawn afresh. */
export function refreshCrackForm(): void {
  drawn = false;
  if (isOpen()) update();
}

/** The operation the form stands for, or undefined while it cannot run. */
export function buildCrackMsg(): Record<string, unknown> | undefined {
  const b = view?.bounds();
  if (!b) return undefined;
  let p: CrackParams;
  try {
    p = params();
    crackOutline(p, b);
  } catch (err) {
    note(err instanceof Error ? err.message : String(err));
    return undefined;
  }
  return { type: "applyOp", op: "insertCrack", ...p };
}

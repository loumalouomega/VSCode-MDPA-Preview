import {
  casesOf,
  checkSteel,
  parseCombinations,
  steelCheckCsv,
  type LoadCase,
  type SteelCheckOptions,
  type SteelMember,
  type SteelReport,
} from "../src/sections/steelCheck";
import { readWeldSymbols, type WeldSymbol } from "../src/sections/steelWeld";
import { STEEL_GRADES, type SteelGrade } from "../src/sections/steelSection";
import { lengthOf, readRun, type Member, type Vec } from "../src/sections/results";
import { camera, type Pixel } from "./beamFrame";

const fileId = (name: string) => name.replace(/\.jsonl$/i, "");
const fmt = (x: number) => (Math.abs(x) < 1e-12 ? "0" : Number(x.toPrecision(4)).toString());
const mm = (x: number) => Number(x.toFixed(4)).toString();

/** Kept while the preview is open, so that closing the designer loses no input. */
const remembered = { grade: "", gammaM0: 1, gammaM1: 1, gammaM2: 1.25, hollow: "coldFormed", sway: true, combinations: "", lengths: {} as NonNullable<SteelCheckOptions["lengths"]> };

export interface SteelPick {
  id: string;
  from: Pixel;
  to: Pixel;
}

// One hue that brightens towards the limit. Members over it change colour,
// gain width and keep their number, so colour is never the only sign.
const OVER = "#ff6b5e";
const UNCHECKED = "#8394a8";
function shade(u: number) {
  const t = Math.max(0, Math.min(1, u));
  const mix = (a: number, b: number) => Math.round(a + (b - a) * t);
  return `rgb(${mix(52, 190)},${mix(106, 229)},${mix(160, 255)})`;
}
const colourOf = (m: SteelMember | undefined) =>
  m?.utilisation === undefined ? UNCHECKED : m.utilisation > 1 ? OVER : shade(m.utilisation);

/** The frame in the colour of each member's largest utilisation. */
export function drawSteel(
  ctx: CanvasRenderingContext2D,
  members: Member[],
  report: SteelReport,
  selected: string | undefined,
  yaw: number,
  pitch: number,
): SteelPick[] {
  const { width: w, height: h } = ctx.canvas;
  const pixel = camera(ctx, members.flatMap((m) => m.nodes.map((n) => n.x)), yaw, pitch);
  const owner = new Map<number, SteelMember>();
  for (const m of report.members) for (const e of m.elements) owner.set(e, m);
  const picks: SteelPick[] = [];
  const middles = new Map<string, { half: number; done: number }>(report.members.map((m) => [m.id, { half: m.length / 2, done: 0 }]));
  const labels: { m: SteelMember; at: Pixel }[] = [];
  const byElement = new Map(members.map((m) => [m.element, m]));
  ctx.lineCap = "round";
  const line = (from: Pixel, to: Pixel, colour: string, width: number) => {
    ctx.strokeStyle = colour;
    ctx.lineWidth = width;
    ctx.beginPath();
    ctx.moveTo(...from);
    ctx.lineTo(...to);
    ctx.stroke();
  };
  for (const steel of report.members) {
    const mid = middles.get(steel.id)!;
    // One outline around the whole member, without a seam at each element.
    if (steel.id === selected)
      for (const [colour, width] of [["#ffffff", 12], ["#0b141f", 9]] as const)
        for (const id of steel.elements) {
          const m = byElement.get(id);
          if (m) line(pixel(m.nodes[0].x), pixel(m.nodes[1].x), colour, width);
        }
    for (const id of steel.elements) {
      const m = byElement.get(id);
      if (!m) continue;
      const from = pixel(m.nodes[0].x),
        to = pixel(m.nodes[1].x);
      ctx.setLineDash(steel.utilisation === undefined ? [6, 7] : []);
      line(from, to, colourOf(steel), steel.status === "over" ? 6 : 4);
      ctx.setLineDash([]);
      picks.push({ id: steel.id, from, to });
      const length = lengthOf(m);
      if (mid.done <= mid.half && mid.done + length >= mid.half) {
        const t = (mid.half - mid.done) / length;
        const x: Vec = m.nodes[0].x.map((v, i) => v + t * (m.nodes[1].x[i] - v));
        labels.push({ m: steel, at: pixel(x) });
      }
      mid.done += length;
    }
  }
  ctx.lineCap = "butt";
  // The worst members keep their numbers when there is no room for all.
  const taken: [number, number, number, number][] = [];
  ctx.font = "12px system-ui";
  labels.sort((a, b) => Number(b.m.id === selected) - Number(a.m.id === selected) || (b.m.utilisation ?? -1) - (a.m.utilisation ?? -1));
  for (const { m, at } of labels) {
    const text = m.utilisation === undefined ? "not checked" : m.utilisation.toFixed(2);
    const width = ctx.measureText(text).width + 10,
      x = at[0] - width / 2,
      y = at[1] - 9;
    if (taken.some(([a, b, c, d]) => x < a + c && a < x + width && y < b + d && b < y + 18)) continue;
    taken.push([x, y, width, 18]);
    ctx.fillStyle = "#16263dee";
    ctx.fillRect(x, y, width, 18);
    ctx.fillStyle = m.status === "over" ? "#ffb4ac" : "#edf5fc";
    ctx.fillText(text, x + 5, at[1] + 4);
  }
  for (let i = 0; i < 130; i++) {
    ctx.fillStyle = shade(i / 129);
    ctx.fillRect(15 + i, h - 23, 1, 8);
  }
  ctx.fillStyle = OVER;
  ctx.fillRect(150, h - 23, 18, 8);
  ctx.fillStyle = "#edf5fc";
  ctx.fillText("0 … 1", 15, h - 30);
  ctx.fillText("over 1", 174, h - 15);
  const worst = report.members.find((m) => m.id === report.governing);
  ctx.fillText(
    worst
      ? `Largest utilisation ${worst.utilisation!.toFixed(2)}  ·  ${worst.name}${report.over ? `  ·  ${report.over} over 1` : ""}${report.refused ? `  ·  ${report.refused} not checked` : ""}`
      : "No member could be checked",
    14,
    22,
  );
  if (w < 1) return [];
  return picks;
}

/** The nearest member to a point of the canvas, within `reach` pixels. */
export function pickMember(picks: SteelPick[], x: number, y: number, reach = 12): string | undefined {
  let best: string | undefined;
  for (const { id, from, to } of picks) {
    const dx = to[0] - from[0],
      dy = to[1] - from[1];
    const t = Math.max(0, Math.min(1, ((x - from[0]) * dx + (y - from[1]) * dy) / (dx * dx + dy * dy || 1)));
    const d = Math.hypot(x - from[0] - t * dx, y - from[1] - t * dy);
    if (d <= reach) {
      reach = d;
      best = id;
    }
  }
  return best;
}

export const STEEL_PANEL_HTML = `<h3>Steel check · EN 1993-1-1</h3>
 <label>Steel grade<select id="steelGrade"></select></label>
 <label>γM0<input id="steelG0" type="number" min="0.9" max="2" step="0.05"></label><label>γM1<input id="steelG1" type="number" min="0.9" max="2" step="0.05"></label><label>γM2, welds<input id="steelG2" type="number" min="0.9" max="2" step="0.05"></label>
 <label>Tubes<select id="steelHollow"><option value="coldFormed">Cold formed</option><option value="hotFinished">Hot finished</option><option value="welded">Welded</option></select></label>
 <label>Frame can sway<input id="steelSway" type="checkbox" style="width:auto"></label>
 <h3>Load combinations</h3><textarea id="steelCombinations" rows="3" aria-label="Load combinations" placeholder="ULS 1: 1.35*G + 1.5*Q"></textarea>
 <small id="steelCases"></small><button id="steelAdd">Add a run as load case</button>
 <h3>Members</h3><select id="steelMembers" size="6" aria-label="Members by utilisation"></select>
 <div id="steelDetails"></div>
 <h3>Weld symbols</h3><div id="steelSymbols"></div><button id="steelSymbolsOpen">Compare with a CAD model…</button>
 <button id="steelCsv">Save member table (CSV)</button>
 <p><small id="steelNotes"></small></p>`;

export interface SteelPanel {
  open(run: ReturnType<typeof readRun>, name: string): void;
  select(id: string | undefined): void;
  readonly report: SteelReport | undefined;
  readonly selected: string | undefined;
  readonly problem: string;
}

/** Wires the side panel. `redraw` is called after every change. */
export function steelPanel(root: ShadowRoot, redraw: () => void, download: (name: string, data: string) => void, message: (v: unknown) => void): SteelPanel {
  const get = <T extends HTMLElement = HTMLInputElement>(id: string) => root.getElementById(id) as unknown as T;
  const combinations = get<HTMLTextAreaElement>("steelCombinations"),
    list = get<HTMLSelectElement>("steelMembers"),
    details = get<HTMLDivElement>("steelDetails");
  let cases: LoadCase[] = [],
    report: SteelReport | undefined,
    selected: string | undefined,
    picked = false,
    problem = "",
    symbols: WeldSymbol[] | undefined;
  get<HTMLSelectElement>("steelGrade").replaceChildren(new Option("As in the run", ""), ...STEEL_GRADES.map((g) => new Option(g, g)));
  function restore() {
    get("steelGrade").value = remembered.grade;
    get("steelG0").value = String(remembered.gammaM0);
    get("steelG1").value = String(remembered.gammaM1);
    get("steelG2").value = String(remembered.gammaM2);
    get("steelHollow").value = remembered.hollow;
    get("steelSway").checked = remembered.sway;
    combinations.value = remembered.combinations;
  }
  restore();
  function solve() {
    problem = "";
    try {
      report = checkSteel(cases, parseCombinations(remembered.combinations), {
        ...(remembered.grade ? { grade: remembered.grade as SteelGrade } : {}),
        gammaM0: remembered.gammaM0,
        gammaM1: remembered.gammaM1,
        hollow: remembered.hollow as SteelCheckOptions["hollow"],
        sway: remembered.sway,
        lengths: remembered.lengths,
        welds: { gammaM2: remembered.gammaM2, ...(symbols ? { symbols } : {}) },
      });
      message(`${report.members.length} members · ${report.over} over 1 · ${report.refused} not checked`);
    } catch (error) {
      report = undefined;
      problem = error instanceof Error ? error.message : String(error);
      message(problem);
    }
    // The worst member stays in view until the user picks one.
    if (!picked || !report?.members.some((m) => m.id === selected)) selected = report?.governing ?? report?.members[0]?.id;
    show();
    redraw();
  }
  /** Names first; the steps of a run only as a range. */
  function casesText() {
    const names = cases.filter((c) => !/^Step \d+$/.test(c.id)),
      steps = cases.filter((c) => !names.includes(c));
    const range = steps.length > 3 ? [`${steps[0].id} to ${steps[steps.length - 1].id}`] : steps.map((c) => c.id);
    return [...names.slice(0, 12).map((c) => c.id), ...(names.length > 12 ? [`${names.length - 12} more`] : []), ...range].join(", ");
  }
  function show() {
    const order = [...(report?.members ?? [])].sort((a, b) => (b.utilisation ?? -1) - (a.utilisation ?? -1));
    list.replaceChildren(...order.map((m) => new Option(`${m.utilisation === undefined ? " –  " : m.utilisation.toFixed(2)}  ${m.name}`, m.id, false, m.id === selected)));
    get("steelCases").textContent = `One per line. Load cases: ${casesText()}. Without combinations each case is checked on its own.`;
    get("steelNotes").textContent = (report?.notes ?? []).join(" ");
    get<HTMLButtonElement>("steelCsv").disabled = !report;
    const seen = report?.symbols ?? [];
    get("steelSymbols").replaceChildren(
      ...(seen.length
        ? seen.flatMap((s) => {
            const line = row(s.label ?? s.text ?? s.id, s.verdict === "not compared" ? "Not compared" : s.verdict === "ok" ? "Large enough" : `Too small: a${fmt(s.throat!)} of a${fmt(s.needed!)}`);
            if (s.member) {
              line.style.cursor = "pointer";
              line.onclick = () => select(s.member);
            }
            return [line, text("small", [s.name ? `${s.name}, node ${s.node}.` : "", s.reason ?? ""].filter(Boolean).join(" "))];
          })
        : [text("small", symbols ? "The model has no weld symbols." : "Weld symbols pinned in the CAD view are compared with the sizes the forces need. Open the .annotations.json file beside the model.")]),
    );
    detail();
  }
  const text = (tag: string, content: string) => {
    const e = document.createElement(tag);
    e.textContent = content;
    return e;
  };
  const row = (key: string, value: string) => {
    const e = document.createElement("div");
    e.append(text("span", key), text("span", value));
    return e;
  };
  function detail() {
    const m = report?.members.find((v) => v.id === selected);
    details.replaceChildren();
    if (!m) return;
    details.append(text("h3", m.name), row("Section", m.section));
    if (m.reason) {
      details.append(text("p", `Not checked. ${m.reason}`));
      return;
    }
    details.append(row("Yield strength", `${m.grade ? m.grade + " · " : ""}${m.yield} MPa`), row("Section class", String(m.sectionClass)), row("Length", mm(m.length) + " m"));
    for (const axis of ["strong", "weak"] as const) {
      const label = text("label", `Buckling length, ${axis} axis · m`),
        input = document.createElement("input");
      input.type = "number";
      input.min = "0";
      input.step = "any";
      input.value = mm(m.bucklingLength![axis]);
      input.onchange = () => {
        const own = { ...remembered.lengths[m.id] };
        if (input.valueAsNumber > 0) own[axis] = input.valueAsNumber;
        else delete own[axis];
        remembered.lengths = { ...remembered.lengths, [m.id]: own };
        solve();
      };
      label.append(input);
      details.append(label);
    }
    const g = m.governing;
    if (g) {
      const where = g.at === undefined ? "over the member" : `at ${fmt(g.at)} m, element ${g.element}`;
      details.append(text("h3", "Governing check"), text("p", `${g.name}, ${g.clause}: ${g.utilisation.toFixed(3)} under ${g.combination}, ${where}.`), text("small", g.formula));
      for (const [symbol, value, unit] of g.inputs) details.append(row(symbol, fmt(value) + (unit ? " " + unit : "")));
      details.append(text("h3", "All checks"));
      for (const c of m.checks) details.append(row(`${c.name} (${c.clause})`, c.utilisation.toFixed(3)));
    }
    if (m.welds) {
      details.append(text("h3", "Welds at its ends"));
      for (const w of m.welds) {
        details.append(row(`Node ${w.node}`, w.throat === undefined ? w.none! : w.butt ? `a${w.throat}, use a butt weld` : `a${w.throat}`));
        if (w.needed !== undefined) details.append(text("small", `Needs ${fmt(w.needed)} mm all round, under ${w.combination}.`));
      }
    } else if (m.weldReason) details.append(text("h3", "Welds at its ends"), text("p", m.weldReason));
    if (m.notChecked.length) {
      details.append(text("h3", "Not checked"));
      for (const line of m.notChecked) details.append(text("p", line));
    }
  }
  function select(id: string | undefined) {
    if (!id) return;
    selected = id;
    picked = true;
    list.value = id;
    detail();
    redraw();
  }
  list.onchange = () => select(list.value);
  for (const [id, key] of [["steelGrade", "grade"], ["steelHollow", "hollow"]] as const)
    get(id).onchange = () => {
      remembered[key] = get(id).value;
      solve();
    };
  for (const [id, key] of [["steelG0", "gammaM0"], ["steelG1", "gammaM1"], ["steelG2", "gammaM2"]] as const)
    get(id).onchange = () => {
      remembered[key] = get(id).valueAsNumber;
      solve();
    };
  get("steelSway").onchange = () => {
    remembered.sway = get("steelSway").checked;
    solve();
  };
  combinations.onchange = () => {
    remembered.combinations = combinations.value;
    solve();
  };
  get<HTMLButtonElement>("steelCsv").onclick = () => {
    if (report) download("steel-check.csv", steelCheckCsv(report));
  };
  get<HTMLButtonElement>("steelSymbolsOpen").onclick = () => {
    const file = document.createElement("input");
    file.type = "file";
    file.accept = ".json";
    file.onchange = async () => {
      try {
        symbols = readWeldSymbols(await file.files![0].text());
        solve();
      } catch (error) {
        message(error);
      }
    };
    file.click();
  };
  get<HTMLButtonElement>("steelAdd").onclick = () => {
    const file = document.createElement("input");
    file.type = "file";
    file.accept = ".jsonl";
    file.onchange = async () => {
      try {
        const taken = new Set(cases.map((c) => c.id));
        for (const c of casesOf(readRun(await file.files![0].text()), fileId(file.files![0].name))) {
          let id = c.id;
          for (let i = 2; taken.has(id); i++) id = `${c.id} ${i}`;
          taken.add(id);
          cases = [...cases, { ...c, id }];
        }
        solve();
      } catch (error) {
        message(error);
      }
    };
    file.click();
  };
  return {
    open(run, name) {
      cases = casesOf(run);
      // The last step of an unnamed run also goes by the name of its file, as an added run does.
      if (!run.frames.some((f) => f.case !== undefined)) cases[cases.length - 1].id = fileId(name);
      picked = false;
      solve();
    },
    select,
    get report() {
      return report;
    },
    get selected() {
      return selected;
    },
    get problem() {
      return problem;
    },
  };
}

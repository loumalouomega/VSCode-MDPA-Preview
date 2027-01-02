/** The section forces of a beam run (`beam-results.jsonl`) as a plot table. */
import type { PlotColumn, PlotTable, PlotValue } from "../parser/plot/types";
import { lengthOf, paths, readRun, stations, type Member, type Vec } from "./results";

export const MEMBER_COMPONENTS = ["N", "Vy", "Vz", "T", "My", "Mz"];
export const MEMBER_RESULTS_HINT =
  "Section forces along members are read from beam-results.jsonl, which a beam case writes beside its results. " +
  "If the run has none, request AXIAL_FORCE, SHEAR_FORCE and BENDING_MOMENT (FORCE and MOMENT for CrLinear beams) and run it again. They are not rebuilt from displacements.";

/** Recognised by its first line, so a renamed file still reads. */
export function isMemberResults(text: string): boolean {
  if (text[0] !== "{") return false;
  try {
    const first = JSON.parse(text.slice(0, text.indexOf("\n") >>> 0));
    return first.version === 1 && typeof first.form === "string" && Array.isArray(first.sections);
  } catch {
    return false;
  }
}

/** The polynomial through a member's own stations, at `t` (0 and 1 are its ends). */
export function extend(rows: { t: number; values: Vec }[], t: number): Vec {
  return rows[0].values.map((_, k) => rows.reduce((sum, a, i) => sum + a.values[k] * rows.reduce((w, b, j) => (i === j ? w : (w * (t - b.t)) / (a.t - b.t)), 1), 0));
}

/** The line between the saved stations on both sides of `t`. Peaks lie below it, so it never leaves force out. */
export function between(rows: { t: number; values: Vec }[], t: number): Vec {
  const i = Math.min(rows.length - 1, Math.max(1, rows.findIndex((r) => r.t >= t))), [a, b] = [rows[i - 1], rows[i]];
  const share = (t - a.t) / (b.t - a.t);
  return a.values.map((v, k) => v + share * (b.values[k] - v));
}

const unitOf = (label: string): string => (["T", "My", "Mz"].includes(label) ? "N·m" : "N");

export function memberForceTable(text: string, frame?: number | "last"): PlotTable {
  const run = readRun(text);
  const number = frame === "last" ? run.frames.length : frame;
  if (number !== undefined && number > run.frames.length) throw new Error(`Frame ${number} does not exist; the run has ${run.frames.length}.`);
  const withCase = run.frames.some((f) => f.case !== undefined);
  const columns: PlotColumn[] = [
    { id: "frame", label: "Frame", type: "number", domain: "frameIndex" },
    { id: "time", label: "Time", type: "number" },
    ...(withCase ? [{ id: "case", label: "Load case", type: "text" as const }] : []),
    { id: "member", label: "Member", type: "number" },
    { id: "element", label: "Element", type: "number", domain: "entityId" },
    { id: "station", label: "Distance along the member", type: "number", unit: "m", dimensions: [0, 1, 0, 0, 0, 0, 0] },
    { id: "place", label: "Place", type: "text" },
    ...run.labels.map((label): PlotColumn => ({ id: label, label, type: "number", unit: unitOf(label), dimensions: unitOf(label) === "N" ? [1, 1, -2, 0, 0, 0, 0] : [1, 2, -2, 0, 0, 0, 0] })),
  ];
  const rows: PlotValue[][] = [];
  const largest = run.labels.map(() => ({ value: 0, where: "" }));
  let withoutEnds = 0;
  run.frames.forEach((f, i) => {
    if (number !== undefined && i + 1 !== number) return;
    paths(f.members).forEach((path, p) => {
      const byMember = new Map<Member, ReturnType<typeof stations>>();
      for (const row of stations(path)) byMember.set(row.member, [...(byMember.get(row.member) ?? []), row]);
      for (const [member, samples] of byMember) {
        const length = lengthOf(member), start = samples[0].station - samples[0].t * length;
        const distinct = samples.every((s, k) => k === 0 || s.t - samples[k - 1].t > 1e-6);
        const ends = samples.length > 1 && distinct;
        if (!ends) withoutEnds++;
        const atEnd = (t: number) => ({ t, station: start + t * length, values: extend(samples, t), place: "end (extended)" });
        const all = samples.map((s) => ({ t: s.t, station: s.station, values: s.values, place: "station" }));
        if (ends && samples[0].t > 1e-6) all.unshift(atEnd(0));
        if (ends && samples[samples.length - 1].t < 1 - 1e-6) all.push(atEnd(1));
        for (const row of all) {
          rows.push([i + 1, f.time, ...(withCase ? [f.case ?? null] : []), p + 1, member.element, row.station, row.place, ...row.values]);
          row.values.forEach((value, k) => {
            if (Math.abs(value) <= Math.abs(largest[k].value)) return;
            largest[k] = { value, where: `element ${member.element}, ${Number(row.station.toPrecision(4))} m along member ${p + 1}${row.place === "station" ? "" : ", at its end"}${run.frames.length > 1 ? `, frame ${i + 1}` : ""}` };
          });
        }
      }
    });
  });
  const diagnostics = [
    "Section forces in each element's own axes. Values marked \"end (extended)\" continue the element's saved stations to its ends; they are not separate output.",
    ...(run.frames.some((f, i) => f.peak && (number === undefined || i + 1 === number)) ? ["These are peaks of an earthquake response: each can act with either sign, and they do not act at the same time."] : []),
    ...(withoutEnds ? [`${withoutEnds} element result(s) have a single station, so their ends are left out.`] : []),
    ...largest.flatMap((l, k) => (l.where ? [`Largest ${run.labels[k]}: ${Number(l.value.toPrecision(5))} ${unitOf(run.labels[k])} at ${l.where}.`] : [])),
  ];
  return { columns, rows, diagnostics };
}

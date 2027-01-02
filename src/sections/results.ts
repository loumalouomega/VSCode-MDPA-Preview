import type { Analysis } from "./analysis";
import { validate, type Section } from "./profile";

export type Vec = number[];
interface Station {
  x: Vec;
  values: Vec;
}
interface End {
  id: number;
  x: Vec;
  u: Vec;
  r: Vec;
}
type Axes = "" | "y" | "z" | "yz";
export interface Member {
  /** Local bending rotations released at the first and second node, respectively. */
  releasedAxes?: [Axes, Axes];
  group?: string;
  frame?: number;
  bay?: number;
  element: number;
  property: number;
  source: string;
  nodes: [End, End];
  samples: Station[];
  /** Direction of local axis 2 (the height of the profile), if the mesh sets one. */
  axis2?: Vec;
}
export interface Frame {
  case?: string;
  /** Largest values of an earthquake response. They have no sign and do not act at the same time. */
  peak?: boolean;
  step: number;
  time: number;
  members: Member[];
}
export interface RunSection {
  name: string;
  design: Section | null;
  /** Dimensions the solved case gave for its section, in metres. */
  profile?: { shape: string; width?: number; height?: number; diameter?: number; wall?: number; flange?: number; radius?: number };
  /** Steel grade of EN 1993-1-1 Table 3.1. */
  grade?: string;
  /** Young's modulus [Pa]. */
  young?: number;
}
interface Header {
  version: number;
  dimension: number;
  form: string;
  sections: RunSection[];
}
function requiredOutputs({ form, dimension }: Header) {
  if (form === "CrLinearBeamElement") return "FORCE and MOMENT";
  if (dimension === 2) return "AXIAL_FORCE, SHEAR_FORCE and BENDING_MOMENT";
  if (form === "NonLinearTimoshenkoBeamElement") return "AXIAL_STRAIN, SHEAR_STRAIN_Y/Z and BENDING_STRAIN_X/Y/Z";
  return "AXIAL_FORCE, SHEAR_FORCE_Y/Z and BENDING_MOMENT_X/Y/Z";
}

function checkReleases(member: Member, header: Header) {
  const axes = member.releasedAxes;
  if (axes === undefined) return;
  const allowed = header.dimension === 2 ? ["", "z"] : ["", "y", "z", "yz"];
  if (header.form !== "CrLinearBeamElement" || !Array.isArray(axes) || axes.length !== 2 ||
      !axes.every((value) => allowed.includes(value))) {
    throw Error(`Invalid beam end releases for element ${member.element}`);
  }
}

export function releaseHint(member: Member) {
  return (member.releasedAxes ?? []).map((axes, i) =>
    axes ? ` · node ${member.nodes[i].id} releases local ${axes.split("").join(" and ")} rotation` : "",
  ).join("");
}

export function readRun(text: string) {
  const [first, ...lines] = text.trim().split(/\r?\n/);
  const header: Header = JSON.parse(first);
  if (header.version !== 1 || ![2, 3].includes(header.dimension) || !Array.isArray(header.sections) || !lines.length)
    throw Error("Expected beam-results.jsonl with at least one solved step");
  for (const s of header.sections) if (s.design) validate(s.design);
  const labels = header.dimension === 2 ? ["N", "Vy", "Mz"] : ["N", "Vy", "Vz", "T", "My", "Mz"];
  const vector = (v: Vec, n = 3) => Array.isArray(v) && v.length === n && v.every(Number.isFinite);
  const frames: Frame[] = lines.map((line) => {
    const frame: Frame = JSON.parse(line);
    if (!Number.isFinite(frame.time) || !Number.isInteger(frame.step) || !frame.members.length)
      throw Error("Invalid result frame");
    for (const m of frame.members) {
      checkReleases(m, header);
      if (!Array.isArray(m.samples) || !m.samples.length || m.samples.some((p) => !vector(p?.values, labels.length))) {
        throw Error(`Missing or invalid section forces for element ${m.element}. Request ${requiredOutputs(header)} and export beam-results.jsonl again.`);
      }
      if (
        !Number.isInteger(m.element) ||
        !Number.isInteger(m.property) ||
        !header.sections[m.property - 1] ||
        m.nodes.length !== 2 ||
        m.nodes.some((n) => !Number.isInteger(n.id) || ![n.x, n.u, n.r].every((v) => vector(v))) ||
        m.samples.some((p) => !vector(p.x)) ||
        (m.axis2 !== undefined && !vector(m.axis2)) ||
        !lengthOf(m)
      )
        throw Error("Incomplete beam results");
    }
    return frame;
  });
  return { header, frames, labels };
}
export const delta = (a: Vec, b: Vec) => a.map((v, i) => v - b[i]);
export const lengthOf = (m: Member) => Math.hypot(...delta(m.nodes[1].x, m.nodes[0].x));
// Only join oriented chains through unambiguous nodes, retaining local force signs.
export function paths(members: Member[]) {
  const outgoing = new Map<number, Member[]>(),
    incoming = new Map<number, Member[]>();
  for (const m of members)
    for (const [i, map] of [outgoing, incoming].entries()) {
      const id = m.nodes[i].id;
      if (!map.has(id)) map.set(id, []);
      map.get(id)!.push(m);
    }
  const joint = (id: number) => incoming.get(id)?.length === 1 && outgoing.get(id)?.length === 1;
  const seen = new Set<Member>(),
    paths: Member[][] = [];
  for (const start of [...members.filter((m) => !joint(m.nodes[0].id)), ...members]) {
    if (seen.has(start)) continue;
    const path: Member[] = [];
    paths.push(path);
    let m = start;
    while (!seen.has(m)) {
      path.push(m);
      seen.add(m);
      const id = m.nodes[1].id;
      if (!joint(id)) break;
      m = outgoing.get(id)![0];
    }
  }
  return paths;
}
export function stations(path: Member[]) {
  let offset = 0;
  return path.flatMap((m) => {
    const [a, b] = m.nodes,
      length = lengthOf(m);
    // Kratos may report integration points on the moved geometry.
    const project = (n: End, f: number) => n.x.map((x, i) => x + f * n.u[i]);
    const distance = (f: number) => {
      const x = project(a, f),
        v = delta(project(b, f), x);
      return m.samples.map((p) => delta(p.x, x).reduce((s, w, i) => s + w * v[i], 0) / Math.hypot(...v) ** 2);
    };
    const choices = [distance(0), distance(1)].filter((list) => list.every(Number.isFinite));
    const error = (list: number[]) => Math.abs(list.reduce((a, b) => a + b) / list.length - 0.5);
    const xi = choices.sort((a, b) => error(a) - error(b))[0];
    const rows = m.samples.map((p, i) => ({ member: m, values: p.values, t: xi[i], station: offset + length * xi[i] }));
    offset += length;
    return rows.sort((a, b) => a.station - b.station);
  });
}
/** Interpret the saved local components, without changing their signs. */
export function signGuide(component: string) {
  switch (component) {
    case "N": return "+N stretches the member";
    case "Vy": return "+Vy acts along local +y on the +x face";
    case "Vz": return "+Vz acts along local +z on the +x face";
    case "T": return "+T follows the right-hand rule about local +x";
    case "My": return "+My puts the local +z side in tension";
    case "Mz": return "+Mz puts the local −y side in tension";
    default: return "";
  }
}

export function stress(a: Analysis, i: number, values: Vec) {
  const [N, Vy, Vz, T, My, Mz] = values.length === 3 ? [values[0], values[1], 0, 0, 0, values[2]] : values;
  const c = a.cells[i],
    p = a.properties;
  const strain = N / p.EA + 1000 * ((My * (c.z - p.ez)) / p.EI22 - (Mz * (c.y - p.ey)) / p.EI33);
  const sigma = c.E * strain;
  const [twist, y, z] = a.fields[i];
  const tau = Math.hypot(...twist.map((v, j) => (v * T * 1000) / p.GJ + y[j] * Vy + z[j] * Vz));
  return [sigma, tau, Math.hypot(sigma, Math.sqrt(3) * tau), strain];
}

// Keep samples on their own member. Interpolating through joints would hide load jumps.
export function frameSamples(chains: Member[][]) {
  return chains.flatMap((chain, path) => stations(chain).map((row, index) => ({ ...row, path, index })));
}
export type FrameSample = ReturnType<typeof frameSamples>[number];
export function extrema(samples: FrameSample[], component: number) {
  let min = samples[0],
    max = min;
  for (const sample of samples) {
    if (sample.values[component] < min.values[component]) min = sample;
    if (sample.values[component] > max.values[component]) max = sample;
  }
  return { min, max, limit: Math.max(Math.abs(min.values[component]), Math.abs(max.values[component])) };
}

// The member frame, shared by the extruded shape and the diagram: the axis
// the mesh sets, or the default of Kratos.
export function transverseAxes(m: Member) {
  const [a, b] = m.nodes;
  const x = delta(b.x, a.x).map((v) => v / lengthOf(m));
  const h = Math.hypot(x[0], x[1]);
  let y = h < 1e-10 ? [0, 1, 0] : [-x[1] / h, x[0] / h, 0];
  if (m.axis2) {
    const along = m.axis2.reduce((s, v, i) => s + v * x[i], 0);
    const across = m.axis2.map((v, i) => v - along * x[i]), size = Math.hypot(...across);
    if (size > 1e-6 * Math.hypot(...m.axis2)) y = across.map((v) => v / size);
  }
  const z = [x[1] * y[2] - x[2] * y[1], x[2] * y[0] - x[0] * y[2], x[0] * y[1] - x[1] * y[0]];
  return { y, z };
}

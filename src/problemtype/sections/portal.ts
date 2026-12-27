import { catalogue, profile, validate, type Section } from "./profile";
import { sectionValues, assignmentCheck } from "./assignment";
import { analyse } from "./analysis";
import type { CaseState } from "../types";
export const families = {
  Columns: "HEB 300",
  Rafters: "IPE 450",
  Ties: "RHS 160×100×6",
  Purlins: "IPE 160",
  Girts: "IPE 140",
  Braces: "CHS 88.9×5",
};
export type Family = keyof typeof families;
export type Vec3 = [number, number, number];
export const portalDefaults = {
  version: 1,
  spatial: true,
  span: 24,
  height: 8,
  rise: 1.2,
  ridge: 0.5,
  bays: 5,
  spacing: 6,
  roofPanels: 8,
  wallPanels: 4,
  division: 2,
  pinned: false,
  braced: true,
  haunch: 0,
  roof: 0.2,
  wall: 0.15,
  live: 0.4,
  snow: 0.6,
  wind: 0.8,
  pressure: 0.8,
  suction: 0.5,
  internal: 0,
  drift: 300,
  deflection: 250,
  grade: "S355",
  sections: { ...families } as Record<Family, string | Section>,
  endSections: {} as Partial<Record<Family, string | Section>>,
  rotate: [] as Family[],
};
export type Portal = typeof portalDefaults;
export function checkPortal(p: Portal) {
  if (p.version !== 1) throw Error("Expected portal version 1");
  for (const [k, v] of Object.entries(portalDefaults)) {
    const x = p[k as keyof Portal];
    if (
      typeof v !== typeof x ||
      (typeof x === "number" && (!Number.isFinite(x) || Math.abs(x) > 10000 || (k !== "internal" && x < 0)))
    )
      throw Error("Check " + k);
  }
  for (const k of ["bays", "roofPanels", "wallPanels", "division"] as const)
    if (!Number.isInteger(p[k]) || p[k] < 1 || p[k] > 40) throw Error(k + " must be an integer from 1 to 40");
  if (
    Math.min(p.span, p.height, p.spacing) < 1 ||
    p.ridge < 0.05 ||
    p.ridge > 1 ||
    (p.ridge > 0.95 && p.ridge !== 1) ||
    p.roofPanels < 2 ||
    p.wallPanels < 2 ||
    p.drift < 1 ||
    p.deflection < 1 ||
    p.haunch > 1
  )
    throw Error("Check geometry, panel counts, haunch depth and service limits");
  if ((p.spatial ? p.bays + 1 : 1) * (p.roofPanels + p.wallPanels) * p.division > 1800)
    throw Error("Reduce the number of bays or subdivisions");
  if (!p.sections || !p.endSections || Object.keys(families).some((k) => !p.sections[k as Family]))
    throw Error("Missing member profile");
  if (!["S235", "S275", "S355"].includes(p.grade) || !Array.isArray(p.rotate))
    throw Error("Check grade and orientations");
}
export function geometry(p: Portal) {
  checkPortal(p);
  const nodes: Vec3[] = [],
    ids = new Map<string, number>(),
    supports: number[] = [],
    ridge: number[] = [],
    eaves: number[] = [];
  const bars: { a: number; b: number; family: Family; group: string; frame: number; bay: number; length: number }[] =
    [];
  const node = (v: Vec3) => {
    const key = v.map((x) => Math.round(x * 1e8)).join(",");
    if (!ids.has(key)) {
      nodes.push(v);
      ids.set(key, nodes.length);
    }
    return ids.get(key)!;
  };
  const at = (i: number) => nodes[i - 1];
  const distance = (a: number, b: number) => Math.hypot(...at(a).map((v, i) => v - at(b)[i]));
  const edges = new Set<string>();
  const bar = (a: number, b: number, family: Family, frame: number, bay = 0, step = 0) => {
    const key = [Math.min(a, b), Math.max(a, b)].join("-");
    if (edges.has(key) || distance(a, b) < 1e-6) throw Error("Duplicate or collapsed member");
    edges.add(key);
    const end = p.spatial && (frame === 1 || frame === p.bays + 1) && p.endSections[family];
    const group = (end ? "End" : "") + family + (step ? "Step" + step : "");
    bars.push({ a, b, family, group, frame, bay, length: distance(a, b) });
  };
  const frames: number[][] = [],
    d = p.division,
    m = p.wallPanels,
    n = p.roofPanels;
  const mono = p.ridge === 1;
  for (let f = 0; f <= (p.spatial ? p.bays : 0); f++) {
    const z = f * p.spacing,
      points: number[] = [];
    const segment = (x: number, y: number, X: number, Y: number, count: number) => {
      for (let i = 0; i < count * d; i++)
        points.push(node([x + ((X - x) * i) / (count * d), y + ((Y - y) * i) / (count * d), z]));
    };
    const right = p.height + (mono ? p.rise : 0);
    segment(0, 0, 0, p.height, m);
    segment(0, p.height, p.span * p.ridge, p.height + p.rise, n);
    if (!mono) segment(p.span * p.ridge, p.height + p.rise, p.span, p.height, n);
    segment(p.span, right, p.span, 0, m);
    points.push(node([p.span, 0, z]));
    supports.push(points[0], points[points.length - 1]);
    ridge.push(points[(m + n) * d]);
    eaves.push(points[m * d], points[points.length - 1 - m * d]);
    for (let i = 1; i < points.length; i++) {
      const j = Math.min(i - 1, points.length - 1 - i) - m * d;
      bar(
        points[i - 1],
        points[i],
        j < 0 ? "Columns" : "Rafters",
        f + 1,
        0,
        p.haunch && j >= 0 && j < 2 * d ? (j < d ? 2 : 1) : 0,
      );
    }
    frames.push(points);
    if (!f) continue;
    const previous = frames[f - 1];
    for (let i = d; i < points.length - 1; i += d) {
      const j = Math.min(i, points.length - 1 - i);
      const family = j < m * d ? "Girts" : j === m * d || i === (m + n) * d ? "Ties" : "Purlins";
      let a = previous[i];
      for (let k = 1; k <= d; k++) {
        const [x, y] = at(points[i]);
        const b = node([x, y, z - p.spacing + (k * p.spacing) / d]);
        bar(a, b, family, 0, f);
        a = b;
      }
    }
    if (p.braced && (f === 1 || f === p.bays)) {
      const corners = [0, m * d, (m + n) * d, ...(mono ? [] : [points.length - 1 - m * d]), points.length - 1];
      for (let k = 1; k < corners.length; k++) {
        const a = corners[k - 1],
          b = corners[k];
        bar(previous[a], points[b], "Braces", 0, f);
        bar(previous[b], points[a], "Braces", 0, f);
      }
    }
  }
  return { nodes, bars, frames, supports, ridge, eaves };
}
export function design(p: Portal, g: string) {
  const family = g.replace(/^End/, "").replace(/Step\d$/, "") as Family;
  const value = (g.startsWith("End") ? p.endSections[family] : undefined) ?? p.sections[family];
  let s: Section;
  if (typeof value === "string") {
    const entry = catalogue.find((c) => c[0] === value);
    if (!entry) throw Error("Unknown profile " + value);
    const [name, shape, b, h, t, f] = entry;
    const depth = g.endsWith("Step2") ? p.haunch : g.endsWith("Step1") ? p.haunch / 2 : 0;
    if (depth && shape !== "I") throw Error("Stepped haunches require a catalogue I profile");
    s = profile(shape, b, h + 1000 * depth, t, f, name + (depth ? " + " + depth + " m" : ""));
  } else {
    if (g.includes("Step")) throw Error("Choose a catalogue I profile for haunches");
    validate(value);
    s = structuredClone(value);
  }
  if (p.rotate.includes(family))
    for (const r of s.regions)
      for (const ring of [r.outline, ...(r.holes ?? [])]) for (const v of ring) [v[0], v[1]] = [-v[1], v[0]];
  return s;
}
export function portalCase(p: Portal, state: CaseState) {
  const model = geometry(p),
    { nodes, bars, supports } = model;
  const dim = p.spatial ? 3 : 2;
  const block = (name: string, lines: string[]) =>
    ["Begin " + name, ...lines, "End " + name.split(" ")[0], ""].join("\n");
  const smp = (name: string, ids: number[], elements?: number[]) =>
    block("SubModelPart " + name, [
      block("SubModelPartNodes", ids.map(String)),
      ...(elements ? [block("SubModelPartElements", elements.map(String))] : []),
    ]);
  let mesh =
    block("Properties 0", []) +
    block(
      "Nodes",
      nodes.map((v, i) => [i + 1, ...v].join(" ")),
    );
  const groups = [...new Set(bars.map((b) => b.group))];
  for (const brace of [false, true]) {
    const lines = bars.flatMap((b, i) => ((b.family === "Braces") === brace ? [[i + 1, 0, b.a, b.b].join(" ")] : []));
    if (lines.length) mesh += block("Elements " + (brace ? "TrussLinearElement3D2N" : "Element" + dim + "D2N"), lines);
  }
  state.materials = groups.map((group) => {
    const ids = bars.flatMap((b, i) => (b.group === group ? [i + 1] : []));
    mesh += smp(group, [...new Set(ids.flatMap((i) => [bars[i - 1].a, bars[i - 1].b]))], ids);
    const s = design(p, group),
      a = analyse(s);
    assignmentCheck(a, dim);
    return { smpPath: group, lawId: "beam_" + dim + "d", values: sectionValues(s, a) };
  });
  mesh +=
    smp("Support", supports) +
    smp(
      "Load",
      nodes.map((_, i) => i + 1),
    );
  state.assignments = groups.map((smpPath) => ({ conditionId: "parts", smpPath, values: {} }));
  for (const conditionId of ["displacement", ...(p.pinned ? [] : ["rotation"])])
    state.assignments.push({ conditionId, smpPath: "Support", values: { value: [0, 0, 0], constrained: true } });
  state.assignments.push({ conditionId: "pointLoad", smpPath: "Load", values: { modulus: 0, direction: [0, -1, 0] } });
  Object.assign(state.values.problem, {
    elementBase: p.spatial ? "CrLinearBeamElement" : "LinearTimoshenkoBeamElement",
    analysisType: "linear",
    timeStep: 1,
    endTime: actions(p).length,
    portal: JSON.stringify(p),
  });
  Object.assign(state.output, {
    interval: 1,
    controlType: "step",
    format: "ascii",
    nodalVariables: ["DISPLACEMENT", "ROTATION", "REACTION", "REACTION_MOMENT"],
  });
  return { mesh, state, model };
}
export function actions(p: Portal) {
  const names = ["G", "Q", "S", "SL", "SR", "WXp", "WXm", ...(p.spatial ? ["WZp", "WZm"] : [])];
  return [
    ...names.map((name) => ({ name, factors: { [name]: 1 } as Record<string, number> })),
    ...names.slice(1).flatMap((name) => [
      { name: "SLS_" + name, factors: { G: 1, [name]: 1 } },
      { name: "ULS_" + name, factors: { G: 1.35, [name]: 1.5 } },
    ]),
  ];
}
export function portalLoads(p: Portal, model: ReturnType<typeof geometry>, mass: Record<string, number>) {
  const { nodes, bars, frames } = model;
  const loads: Record<string, Vec3[]> = {};
  for (const a of actions(p)) if (!a.name.includes("_")) loads[a.name] = nodes.map(() => [0, 0, 0]);
  const add = (key: string, id: number, x: number, y: number, z = 0) => {
    const f = loads[key][id - 1];
    f[0] += x;
    f[1] += y;
    f[2] += z;
  };
  const schedule: Record<string, { length: number; mass: number }> = {};
  for (const b of bars) {
    const w = mass[b.group] * b.length;
    const item = (schedule[b.group] ??= { length: 0, mass: 0 });
    item.length += b.length;
    item.mass += w;
    for (const id of [b.a, b.b]) add("G", id, 0, (-w * 9.81) / 2);
  }
  const d = p.division,
    m = p.wallPanels * d,
    k = m + p.roofPanels * d;
  const at = (i: number) => nodes[i - 1];
  const length = (i: number, j: number) => Math.hypot(...at(i).map((v, a) => v - at(j)[a]));
  // Cladding strips span between secondary members. A piecewise linear
  // tributary rule transfers half of each strip to each bordering line.
  const F = frames[0],
    last = F.length - 1;
  for (let i = d; i <= last; i += d) {
    const [x, y] = at(F[i - d]),
      [X, Y] = at(F[i]);
    const l = length(F[i - d], F[i]),
      roof = i > m && i <= last - m;
    const dx = X - x,
      dy = Y - y;
    const line = (id: number, width: number) => {
      const area = l * width,
        plan = dx * width;
      add("G", id, 0, -1000 * area * (roof ? p.roof : p.wall));
      if (roof) {
        add("Q", id, 0, -1000 * p.live * plan);
        add("S", id, 0, -1000 * p.snow * plan);
        const left = (x + X) / 2 < p.span * p.ridge;
        add("SL", id, 0, -1000 * p.snow * plan * (left ? 1 : 0.5));
        add("SR", id, 0, -1000 * p.snow * plan * (left ? 0.5 : 1));
      }
      for (const sign of [1, -1]) {
        const windward = sign * dy > 0;
        const q = 1000 * p.wind * width * ((windward ? p.pressure : -p.suction) - p.internal);
        add(sign === 1 ? "WXp" : "WXm", id, q * dy, -q * dx);
      }
    };
    if (!p.spatial) {
      for (let j = 0; j <= d; j++) line(F[i - d + j], (p.spacing * (j === 0 || j === d ? 0.5 : 1)) / d);
    } else
      for (const j of [i - d, i]) {
        // The bottom edge bears directly on the foundations.
        if (j === 0 || j === last) {
          frames.forEach((f, t) => line(f[j], (p.spacing * (t === 0 || t === p.bays ? 0.5 : 1)) / 2));
          continue;
        }
        const a = at(F[j]);
        for (const b of bars)
          if (b.bay && b.family !== "Braces" && at(b.a)[0] === a[0] && at(b.a)[1] === a[1]) {
            line(b.a, b.length / 4);
            line(b.b, b.length / 4);
          }
      }
  }
  if (!p.spatial) {
    for (let i = d; i < last; i += d) {
      const family = i === m || i === last - m || i === k ? "Ties" : i < m || i > last - m ? "Girts" : "Purlins";
      add("G", F[i], 0, -mass[family] * p.spacing * 9.81);
    }
  } else {
    // Integrate gable pressure over vertical strips. Each strip bears
    // equally at the roof and the base, preserving overturning moment.
    for (const f of [F, frames[p.bays]])
      for (let j = m; j < last - m; j++) {
        const [x, y] = at(f[j]),
          [X, Y] = at(f[j + 1]);
        for (const t of [0.5 - Math.sqrt(1 / 12), 0.5 + Math.sqrt(1 / 12)]) {
          const height = y + t * (Y - y),
            area = (height * (X - x)) / 2,
            u = (x + t * (X - x)) / p.span;
          for (const sign of [1, -1]) {
            const side = f === F ? 1 : -1;
            const q = (side * 1000 * p.wind * ((side === sign ? p.pressure : -p.suction) - p.internal) * area) / 2;
            const key = sign === 1 ? "WZp" : "WZm";
            for (const [id, factor] of [
              [f[j], 1 - t],
              [f[j + 1], t],
              [f[0], 1 - u],
              [f[last], u],
            ])
              add(key, id, 0, 0, q * factor);
          }
          for (const [id, factor] of [
            [f[j], 1 - t],
            [f[j + 1], t],
          ])
            add("G", id, 0, -1000 * p.wall * area * factor);
        }
      }
  }
  return { loads, schedule };
}

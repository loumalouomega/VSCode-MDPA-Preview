// Beam section properties from the section's dimensions. Local axis 2 (y) is
// the height, so I33 = ∫y² dA is the bending inertia in the x-y plane (the one
// a 2D beam uses) and I22 = ∫z² dA the other.

import type { FieldSpec, JsonValue } from "./types";

export const SECTION_SHAPE = "sectionShape";
const DIMENSIONS = ["sectionWidth", "sectionHeight", "sectionDiameter", "sectionWall"] as const;
const TYPED = { visibleWhen: { field: SECTION_SHAPE, equals: "custom" } };

export const SECTION_FIELDS: FieldSpec[] = [
  {
    id: SECTION_SHAPE,
    label: "Section",
    type: "enum",
    default: "custom",
    options: [
      { value: "custom", label: "Typed values" },
      { value: "rectangle", label: "Rectangle" },
      { value: "circle", label: "Circle" },
      { value: "pipe", label: "Pipe" },
      { value: "ellipse", label: "Ellipse" },
      { value: "box", label: "Box" },
    ],
  },
  { id: "sectionWidth", label: "Width b [m]", type: "number", default: 0.1, unit: "m", visibleWhen: { field: SECTION_SHAPE, oneOf: ["rectangle", "ellipse", "box"] } },
  { id: "sectionHeight", label: "Height h [m]", type: "number", default: 0.1, unit: "m", visibleWhen: { field: SECTION_SHAPE, oneOf: ["rectangle", "ellipse", "box"] } },
  { id: "sectionDiameter", label: "Outer diameter [m]", type: "number", default: 0.1, unit: "m", visibleWhen: { field: SECTION_SHAPE, oneOf: ["circle", "pipe"] } },
  { id: "sectionWall", label: "Wall thickness [m]", type: "number", default: 0.005, unit: "m", visibleWhen: { field: SECTION_SHAPE, oneOf: ["pipe", "box"] } },
];

/** The typed section constants, shown only while no shape is chosen. */
export const typedSectionField = <F extends FieldSpec>(field: F): F => ({ ...field, ...TYPED });

export interface SectionProperties {
  CROSS_AREA: number;
  I22: number;
  I33: number;
  TORSIONAL_INERTIA: number;
}

/** Saint-Venant torsion constant of a solid rectangle (Roark's series fit, within 4 %). */
const rectangleTorsion = (a: number, b: number): number => {
  const long = Math.max(a, b), short = Math.min(a, b), r = short / long;
  return long * short ** 3 * (1 / 3 - 0.21 * r * (1 - r ** 4 / 12));
};

/** The constants of the chosen shape; undefined for typed values; throws naming a bad dimension. */
export function sectionProperties(values: Record<string, JsonValue>): SectionProperties | undefined {
  const shape = values[SECTION_SHAPE] ?? "custom";
  if (shape === "custom") return undefined;
  const size = (id: (typeof DIMENSIONS)[number]): number => {
    const value = values[id] ?? SECTION_FIELDS.find((f) => f.id === id)!.default;
    if (typeof value !== "number" || !(value > 0) || !Number.isFinite(value)) {
      throw new Error(`${SECTION_FIELDS.find((f) => f.id === id)!.label} must be a positive number.`);
    }
    return value;
  };
  const wall = (outer: number): number => {
    const t = size("sectionWall");
    if (!(2 * t < outer)) throw new Error(`A wall of ${t} m does not fit a section ${outer} m across.`);
    return t;
  };
  if (shape === "circle" || shape === "pipe") {
    const d = size("sectionDiameter");
    const inner = shape === "pipe" ? d - 2 * wall(d) : 0;
    const inertia = (Math.PI * (d ** 4 - inner ** 4)) / 64;
    return { CROSS_AREA: (Math.PI * (d ** 2 - inner ** 2)) / 4, I22: inertia, I33: inertia, TORSIONAL_INERTIA: 2 * inertia };
  }
  const b = size("sectionWidth"), h = size("sectionHeight");
  if (shape === "rectangle") {
    return { CROSS_AREA: b * h, I22: (h * b ** 3) / 12, I33: (b * h ** 3) / 12, TORSIONAL_INERTIA: rectangleTorsion(b, h) };
  }
  if (shape === "ellipse") {
    return {
      CROSS_AREA: (Math.PI * b * h) / 4,
      I22: (Math.PI * h * b ** 3) / 64,
      I33: (Math.PI * b * h ** 3) / 64,
      TORSIONAL_INERTIA: (Math.PI * (b / 2) ** 3 * (h / 2) ** 3) / ((b / 2) ** 2 + (h / 2) ** 2),
    };
  }
  if (shape === "box") {
    const t = wall(Math.min(b, h));
    const bi = b - 2 * t, hi = h - 2 * t, bm = b - t, hm = h - t;
    return {
      CROSS_AREA: b * h - bi * hi,
      I22: (h * b ** 3 - hi * bi ** 3) / 12,
      I33: (b * h ** 3 - bi * hi ** 3) / 12,
      // Bredt's thin-wall formula on the wall's midline.
      TORSIONAL_INERTIA: (4 * (bm * hm) ** 2 * t) / (2 * (bm + hm)),
    };
  }
  throw new Error(`Unknown section shape "${String(shape)}".`);
}

/** Replaces the shape and its dimensions by the constants in the written material. */
export function writeSection(variables: Record<string, JsonValue>, values: Record<string, JsonValue>): void {
  const section = sectionProperties(values);
  for (const key of [SECTION_SHAPE, ...DIMENSIONS]) delete variables[key];
  if (!section) return;
  for (const [key, value] of Object.entries(section)) {
    if (key === "CROSS_AREA" || key in variables) variables[key] = value;
  }
}

export interface SectionProfile {
  /** Closed outer contour in local (y, z) section coordinates. */
  outer: Array<[number, number]>;
  /** Closed inner cutout contour for hollow sections (pipe, box). */
  inner?: Array<[number, number]>;
}

/** 2D cross-section polygon in local (y, z) axes for rendering a beam at its true shape. */
export function sectionProfilePolygon(
  values: Record<string, JsonValue>,
  segments = 24
): SectionProfile | undefined {
  const shape = values[SECTION_SHAPE] ?? "custom";
  if (shape === "custom") return undefined;
  const num = (id: (typeof DIMENSIONS)[number]): number => {
    const v = values[id] ?? SECTION_FIELDS.find((f) => f.id === id)!.default;
    return typeof v === "number" && Number.isFinite(v) && v > 0 ? v : 0;
  };
  const ring = (rx: number, ry: number): Array<[number, number]> => {
    const pts: Array<[number, number]> = [];
    for (let i = 0; i < segments; i++) {
      const a = (2 * Math.PI * i) / segments;
      pts.push([rx * Math.cos(a), ry * Math.sin(a)]);
    }
    return pts;
  };
  const rect = (b: number, h: number): Array<[number, number]> => [
    [-b / 2, -h / 2],
    [b / 2, -h / 2],
    [b / 2, h / 2],
    [-b / 2, h / 2],
  ];
  if (shape === "circle") {
    const r = num("sectionDiameter") / 2;
    return r > 0 ? { outer: ring(r, r) } : undefined;
  }
  if (shape === "pipe") {
    const r = num("sectionDiameter") / 2;
    const t = num("sectionWall");
    const ri = r - t;
    return r > 0 && ri > 0 ? { outer: ring(r, r), inner: ring(ri, ri) } : undefined;
  }
  const b = num("sectionWidth");
  const h = num("sectionHeight");
  if (!(b > 0 && h > 0)) return undefined;
  if (shape === "rectangle") return { outer: rect(b, h) };
  if (shape === "ellipse") return { outer: ring(b / 2, h / 2) };
  if (shape === "box") {
    const t = num("sectionWall");
    const bi = b - 2 * t;
    const hi = h - 2 * t;
    return bi > 0 && hi > 0 ? { outer: rect(b, h), inner: rect(bi, hi) } : undefined;
  }
  return undefined;
}

import { loops, steel, validate, type Point, type Section } from "./profile";

// One closed, straight LWPOLYLINE per ring. Geometry interchange only.
// Keep material regions distinct by combining the layer and region number.
export function writeDxf(s: Section) {
  validate(s);
  const lines: (number | string)[] = [
    0,
    "SECTION",
    2,
    "HEADER",
    9,
    "$INSUNITS",
    70,
    4,
    0,
    "ENDSEC",
    0,
    "SECTION",
    2,
    "ENTITIES",
  ];
  s.regions.forEach((r, i) => {
    for (const ring of loops(r)) {
      lines.push(0, "LWPOLYLINE", 100, "AcDbEntity", 8, "Section_" + i, 100, "AcDbPolyline", 90, ring.length, 70, 1);
      for (const [x, y] of ring) lines.push(10, x, 20, y);
    }
  });
  return [...lines, 0, "ENDSEC", 0, "EOF", ""].join("\n");
}
export function readDxf(text: string): Section {
  const lines = text
    .trim()
    .split(/\r?\n/)
    .map((x) => x.trim());
  const layers = new Map<string, Point[][]>();
  let entities = false;
  for (let i = 0; i < lines.length; i += 2) {
    const value = lines[i + 1];
    if (lines[i] === "9" && value === "$INSUNITS" && lines[i + 3] !== "4")
      throw Error("Convert DXF units to millimetres");
    if (lines[i] === "2" && value === "ENTITIES") {
      entities = true;
      continue;
    }
    if (!entities || lines[i] !== "0") continue;
    if (value === "ENDSEC") break;
    if (value !== "LWPOLYLINE") throw Error("Use closed LWPOLYLINE entities with straight edges");
    let closed = false,
      layer = "0";
    const points: Point[] = [];
    while (i + 2 < lines.length && lines[i + 2] !== "0") {
      i += 2;
      const code = lines[i],
        v = lines[i + 1];
      if (code === "8") layer = v;
      if (code === "70") closed = !!(+v & 1);
      if (code === "42" && +v !== 0) throw Error("Discretise arcs before importing");
      if (code === "10") points.push([+v, NaN]);
      if (code === "20" && points.length) points[points.length - 1][1] = +v;
    }
    if (!closed) throw Error("Close each DXF contour");
    if (!layers.has(layer)) layers.set(layer, []);
    layers.get(layer)!.push(points);
  }
  const regions = Array.from(layers.values(), ([outline, ...holes], material) => ({ outline, holes, material }));
  const s: Section = {
    version: 1,
    name: "DXF",
    size: 1,
    regions,
    materials: Array.from(layers.keys(), (name) => ({ ...steel, name })),
  };
  validate(s);
  const pts = regions.flatMap((r) => r.outline);
  s.size = Math.max(...[0, 1].map((k) => Math.max(...pts.map((p) => p[k])) - Math.min(...pts.map((p) => p[k])))) / 24;
  return s;
}

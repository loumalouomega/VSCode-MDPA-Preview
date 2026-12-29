import { checkRing, inside, loops, segmentsMeet, steel, validate, type Point, type Region, type Section } from "./profile";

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
// A layer identifies one material. Ring order and winding carry no meaning.
// Reject ambiguous boundaries before using a vertex to find the nearest parent.
function layerRegions(rings: Point[][], material: number): Region[] {
  if (rings.length === 1) return [{ outline: rings[0], holes: [], material }];
  const entries = rings.map(points => {
    checkRing(points);
    const xs = points.map(p => p[0]), ys = points.map(p => p[1]);
    return { points, x0: Math.min(...xs), x1: Math.max(...xs), y0: Math.min(...ys), y1: Math.max(...ys) };
  });
  const parents: number[][] = rings.map(() => []);
  for (let i = 0; i < entries.length; i++) {
    const a = entries[i];
    for (let j = 0; j < i; j++) {
      const b = entries[j];
      if (a.x1 < b.x0 || b.x1 < a.x0 || a.y1 < b.y0 || b.y1 < a.y0) continue;
      for (let k = 0; k < a.points.length; k++) {
        const start = a.points[k], end = a.points[(k + 1) % a.points.length];
        for (let l = 0; l < b.points.length; l++) {
          if (segmentsMeet(start, end, b.points[l], b.points[(l + 1) % b.points.length]))
            throw Error("Contours on the same DXF layer must not cross or touch");
        }
      }
      if (inside(a.points[0], b.points)) parents[i].push(j);
      else if (inside(b.points[0], a.points)) parents[j].push(i);
    }
  }
  // An even-depth island starts a region. Attach each void to its immediate
  // parent, including when that parent appears later in the file.
  const holes: Point[][][] = rings.map(() => []);
  parents.forEach((containers, i) => {
    if (containers.length % 2 === 0) return;
    const owner = containers.find(j => parents[j].length === containers.length - 1);
    if (owner === undefined) throw Error("Ambiguous DXF nesting");
    holes[owner].push(rings[i]);
  });
  return rings.flatMap((outline, i) => parents[i].length % 2 ? [] : [{ outline, holes: holes[i], material }]);
}

export function readDxf(text: string): Section {
  const lines = text
    .trim()
    .split(/\r?\n/)
    .map((x) => x.trim());
  const layers = new Map<string, Point[][]>();
  let entities = false, total = 0;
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
    if (points.length > 1 && points[0][0] === points[points.length - 1][0] && points[0][1] === points[points.length - 1][1])
      points.pop();
    total += points.length;
    if (total > 12000) throw Error("Too many contour points");
    if (!layers.has(layer)) layers.set(layer, []);
    layers.get(layer)!.push(points);
  }
  const regions = Array.from(layers.values()).flatMap(layerRegions);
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

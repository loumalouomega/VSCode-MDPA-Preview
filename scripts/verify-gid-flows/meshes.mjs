// Small structured meshes for the verification of the GiDInterface-transcribed
// problemtypes: a triangulated rectangle and a tetrahedral box, each with the
// SubModelParts a case assigns conditions to. Pure text builders.

/** Accumulates nodes/elements/conditions/SubModelParts and renders `.mdpa` text. */
export class MeshBuilder {
  constructor() {
    this.nodes = [];
    this.elements = [];
    this.conditions = [];
    this.parts = [];
    this.nodalData = [];
  }

  node(x, y, z = 0) {
    this.nodes.push([x, y, z]);
    return this.nodes.length;
  }

  element(nodes) {
    this.elements.push(nodes);
    return this.elements.length;
  }

  condition(nodes) {
    this.conditions.push(nodes);
    return this.conditions.length;
  }

  part(name, { nodes = [], elements = [], conditions = [] }) {
    const set = new Set(nodes);
    for (const e of elements) for (const n of this.elements[e - 1]) set.add(n);
    for (const c of conditions) for (const n of this.conditions[c - 1]) set.add(n);
    this.parts.push({ name, nodes: [...set].sort((a, b) => a - b), elements, conditions });
  }

  text(elementName, conditionName) {
    const lines = ["Begin Properties 0", "End Properties", "Begin Nodes"];
    this.nodes.forEach((c, i) => lines.push(`${i + 1} ${c.map((v) => +v.toFixed(10)).join(" ")}`));
    lines.push("End Nodes", `Begin Elements ${elementName}`);
    this.elements.forEach((n, i) => lines.push(`${i + 1} 0 ${n.join(" ")}`));
    lines.push("End Elements");
    if (this.conditions.length) {
      lines.push(`Begin Conditions ${conditionName}`);
      this.conditions.forEach((n, i) => lines.push(`${i + 1} 0 ${n.join(" ")}`));
      lines.push("End Conditions");
    }
    for (const p of this.parts) {
      lines.push(`Begin SubModelPart ${p.name}`, "Begin SubModelPartNodes", ...p.nodes.map(String), "End SubModelPartNodes");
      if (p.elements.length) lines.push("Begin SubModelPartElements", ...p.elements.map(String), "End SubModelPartElements");
      if (p.conditions.length) lines.push("Begin SubModelPartConditions", ...p.conditions.map(String), "End SubModelPartConditions");
      lines.push("End SubModelPart");
    }
    for (const d of this.nodalData) {
      lines.push(`Begin NodalData ${d.variable}`);
      this.nodes.forEach((c, i) => lines.push(`${i + 1} 0 ${d.value(c)}`));
      lines.push("End NodalData");
    }
    return lines.join("\n") + "\n";
  }
}

const range = (n) => Array.from({ length: n }, (_, i) => i);

/**
 * A rectangle of nx x ny cells, each split into two triangles (counter-clockwise),
 * with boundary line conditions. Adds into `b` and returns the ids:
 * `{ elements, sides: {left,right,bottom,top}, columns }` where `columns(i)` is
 * the element ids of the i-th column.
 */
export function rectangle(b, { x0 = 0, x1 = 1, y0 = 0, y1 = 1, nx, ny }) {
  const ids = [];
  for (let j = 0; j <= ny; j++) for (let i = 0; i <= nx; i++) ids.push(b.node(x0 + ((x1 - x0) * i) / nx, y0 + ((y1 - y0) * j) / ny));
  const at = (i, j) => ids[j * (nx + 1) + i];
  const elements = [];
  const column = range(nx).map(() => []);
  for (let j = 0; j < ny; j++) {
    for (let i = 0; i < nx; i++) {
      const lower = b.element([at(i, j), at(i + 1, j), at(i + 1, j + 1)]);
      const upper = b.element([at(i, j), at(i + 1, j + 1), at(i, j + 1)]);
      elements.push(lower, upper);
      column[i].push(lower, upper);
    }
  }
  const sides = {
    bottom: range(nx).map((i) => b.condition([at(i, 0), at(i + 1, 0)])),
    right: range(ny).map((j) => b.condition([at(nx, j), at(nx, j + 1)])),
    top: range(nx).map((i) => b.condition([at(nx - i, ny), at(nx - i - 1, ny)])),
    left: range(ny).map((j) => b.condition([at(0, ny - j), at(0, ny - j - 1)])),
  };
  return { elements, sides, column, at };
}

/**
 * A box of nx x ny x nz cells, each split into six tetrahedra about one
 * diagonal (conforming), with triangle boundary conditions per face.
 */
export function box(b, { size, divisions }) {
  const [lx, ly, lz] = size;
  const [nx, ny, nz] = divisions;
  const ids = [];
  for (let k = 0; k <= nz; k++)
    for (let j = 0; j <= ny; j++) for (let i = 0; i <= nx; i++) ids.push(b.node((lx * i) / nx, (ly * j) / ny, (lz * k) / nz));
  const at = (i, j, k) => ids[(k * (ny + 1) + j) * (nx + 1) + i];
  const elements = [];
  // Kuhn split: the six tetrahedra around the main diagonal, one per axis order.
  const orders = [[0, 1, 2], [0, 2, 1], [1, 0, 2], [1, 2, 0], [2, 0, 1], [2, 1, 0]];
  const orient = (t) => {
    const p = t.map((n) => b.nodes[n - 1]);
    const u = [0, 1, 2].map((a) => p[1][a] - p[0][a]);
    const v = [0, 1, 2].map((a) => p[2][a] - p[0][a]);
    const w = [0, 1, 2].map((a) => p[3][a] - p[0][a]);
    const det = u[0] * (v[1] * w[2] - v[2] * w[1]) - u[1] * (v[0] * w[2] - v[2] * w[0]) + u[2] * (v[0] * w[1] - v[1] * w[0]);
    return det > 0 ? t : [t[0], t[2], t[1], t[3]];
  };
  for (let k = 0; k < nz; k++)
    for (let j = 0; j < ny; j++)
      for (let i = 0; i < nx; i++)
        for (const order of orders) {
          const c = [i, j, k];
          const tet = [at(...c)];
          for (const axis of order) {
            c[axis]++;
            tet.push(at(...c));
          }
          elements.push(b.element(orient(tet)));
        }
  // Boundary triangles, outward-facing, taken from the tetrahedra faces used once.
  const faces = new Map();
  for (const e of elements) {
    const t = b.elements[e - 1];
    for (const f of [[t[0], t[2], t[1]], [t[0], t[1], t[3]], [t[1], t[2], t[3]], [t[0], t[3], t[2]]]) {
      const key = [...f].sort((x, y) => x - y).join(":");
      if (faces.has(key)) faces.delete(key);
      else faces.set(key, f);
    }
  }
  const sides = { xmin: [], xmax: [], ymin: [], ymax: [], zmin: [], zmax: [] };
  const names = [["xmin", "xmax"], ["ymin", "ymax"], ["zmin", "zmax"]];
  const limit = size;
  for (const f of faces.values()) {
    const p = f.map((n) => b.nodes[n - 1]);
    for (let a = 0; a < 3; a++) {
      if (p.every((q) => Math.abs(q[a]) < 1e-9)) sides[names[a][0]].push(b.condition(f));
      else if (p.every((q) => Math.abs(q[a] - limit[a]) < 1e-9)) sides[names[a][1]].push(b.condition(f));
    }
  }
  return { elements, sides };
}

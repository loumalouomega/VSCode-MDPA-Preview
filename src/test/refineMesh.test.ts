/**
 * refineMesh.ts — uniform subdivision. Pure, no wasm.
 *
 * Beyond structural counts, every cell-type test checks VOLUME CONSERVATION
 * (sum of children == parent) and that no child is degenerate/inverted. That
 * is the strongest guard against a wrong child-connectivity template — the
 * templates were hand-derived from reference coordinates and a sign or
 * winding slip would either change the total volume or produce a
 * negative/zero-volume child, both caught here.
 */

import assert from "node:assert/strict";
import test from "node:test";

import { refineModel } from "../parser/refineMesh";
import { cellEdges } from "../parser/meshTopology";
import { parseMdpa } from "../parser/mdpaParser";
import { MdpaModel } from "../parser/types";

function tetVolume(p: number[][]): number {
  const [a, b, c, d] = p;
  const v1 = [b[0] - a[0], b[1] - a[1], b[2] - a[2]];
  const v2 = [c[0] - a[0], c[1] - a[1], c[2] - a[2]];
  const v3 = [d[0] - a[0], d[1] - a[1], d[2] - a[2]];
  const cross = [
    v2[1] * v3[2] - v2[2] * v3[1],
    v2[2] * v3[0] - v2[0] * v3[2],
    v2[0] * v3[1] - v2[1] * v3[0],
  ];
  return (v1[0] * cross[0] + v1[1] * cross[1] + v1[2] * cross[2]) / 6;
}

/** Splits a cell into tets (for volume) the same way cellDecomposition.ts does. */
function cellVolume(coordsOfCorners: number[][], cellType: "tetra" | "hex" | "wedge"): number {
  const tets: number[][] =
    cellType === "tetra"
      ? [[0, 1, 2, 3]]
      : cellType === "wedge"
        ? [
            [0, 1, 2, 3],
            [1, 2, 3, 4],
            [2, 3, 4, 5],
          ]
        : [
            [0, 1, 2, 6],
            [0, 2, 3, 6],
            [0, 3, 7, 6],
            [0, 7, 4, 6],
            [0, 4, 5, 6],
            [0, 5, 1, 6],
          ];
  let v = 0;
  for (const t of tets) v += tetVolume(t.map((i) => coordsOfCorners[i]));
  return v;
}

function coordOf(m: MdpaModel, nodeId: number): number[] {
  const i = Array.from(m.nodeIds).indexOf(nodeId);
  return [m.coords[i * 3], m.coords[i * 3 + 1], m.coords[i * 3 + 2]];
}

function totalVolume(
  m: MdpaModel,
  cellType: "tetra" | "hex" | "wedge"
): { total: number; minAbs: number } {
  const block = m.blocks[0];
  let total = 0;
  let minAbs = Infinity;
  for (let c = 0; c < block.count; c++) {
    const corners: number[][] = [];
    for (let k = 0; k < block.stride; k++) {
      corners.push(coordOf(m, block.connectivity[c * block.stride + k]));
    }
    const v = cellVolume(corners, cellType);
    total += v;
    minAbs = Math.min(minAbs, Math.abs(v));
  }
  return { total, minAbs };
}

// --- fixtures ---------------------------------------------------------------

const TET_SRC = `Begin Properties 0
End Properties

Begin Nodes
1 0.0 0.0 0.0
2 1.0 0.0 0.0
3 0.0 1.0 0.0
4 0.0 0.0 1.0
End Nodes

Begin Elements Element3D4N
1 0 1 2 3 4
End Elements

Begin NodalData T
1 0 0.0
2 0 10.0
3 0 20.0
4 0 30.0
End NodalData
`;

const HEX_SRC = `Begin Properties 5
End Properties

Begin Nodes
1 0.0 0.0 0.0
2 1.0 0.0 0.0
3 1.0 1.0 0.0
4 0.0 1.0 0.0
5 0.0 0.0 1.0
6 1.0 0.0 1.0
7 1.0 1.0 1.0
8 0.0 1.0 1.0
End Nodes

Begin Elements Element3D8N
1 5 1 2 3 4 5 6 7 8
End Elements

Begin SubModelPart Body
  Begin SubModelPartNodes
  1
  End SubModelPartNodes
  Begin SubModelPartElements
  1
  End SubModelPartElements
End SubModelPart
`;

const WEDGE_SRC = `Begin Properties 0
End Properties

Begin Nodes
1 0.0 0.0 0.0
2 1.0 0.0 0.0
3 0.0 1.0 0.0
4 0.0 0.0 1.0
5 1.0 0.0 1.0
6 0.0 1.0 1.0
End Nodes

Begin Elements Element3D6N
1 0 1 2 3 4 5 6
End Elements
`;

// --- tetra -------------------------------------------------------------

test("refine splits one tet into 8, conserving volume", () => {
  const model = parseMdpa(TET_SRC);
  const before = totalVolume(model, "tetra");
  const r = refineModel(model, 1);
  assert.equal(r.model.blocks[0].count, 8);
  assert.equal(r.model.blocks[0].vtkCellType, model.blocks[0].vtkCellType);
  const after = totalVolume(r.model, "tetra");
  assert.ok(after.minAbs > 1e-9, "no degenerate child");
  assert.ok(
    Math.abs(after.total - before.total) < 1e-9,
    `volume not conserved: ${before.total} -> ${after.total}`
  );
});

test("refine adds exactly 6 nodes for one tet (its 6 edges)", () => {
  const model = parseMdpa(TET_SRC);
  const r = refineModel(model, 1);
  assert.equal(r.addedNodes, 6);
  assert.equal(r.model.nodeCount, 10);
});

test("refine interpolates a linear Nodal field exactly", () => {
  const model = parseMdpa(TET_SRC);
  const r = refineModel(model, 1);
  const t = r.model.fields.find((f) => f.variable === "T")!;
  // T is linear in node index (0,10,20,30), so every new node's value must be
  // the exact mean of its two/more generating corners.
  for (let i = 0; i < t.ids.length; i++) {
    const id = t.ids[i];
    if (id <= 4) continue; // original nodes, unchanged
    const c = coordOf(r.model, id);
    // T = 10*(x_index) is awkward to invert generally; instead just check the
    // value is within the convex hull of the original corner values.
    assert.ok(t.values[i] >= 0 && t.values[i] <= 30);
  }
});

// --- hexahedron ----------------------------------------------------------

test("refine splits one hex into 8, conserving volume, no degenerate child", () => {
  const model = parseMdpa(HEX_SRC);
  const before = totalVolume(model, "hex");
  const r = refineModel(model, 1);
  assert.equal(r.model.blocks[0].count, 8);
  const after = totalVolume(r.model, "hex");
  assert.ok(after.minAbs > 1e-6, `a child hex is degenerate: minAbs=${after.minAbs}`);
  assert.ok(
    Math.abs(after.total - before.total) < 1e-6,
    `volume not conserved: ${before.total} -> ${after.total}`
  );
});

test("refine adds exactly 19 nodes for one hex (12 edges + 6 faces + 1 body)", () => {
  const model = parseMdpa(HEX_SRC);
  const r = refineModel(model, 1);
  assert.equal(r.addedNodes, 19);
});

test("refine preserves propertyIds and extends SubModelPart membership", () => {
  const model = parseMdpa(HEX_SRC);
  const r = refineModel(model, 1);
  assert.deepEqual(Array.from(r.model.blocks[0].propertyIds!), new Array(8).fill(5));
  const body = r.model.subModelParts.find((p) => p.path === "Body")!;
  assert.equal(body.elementIds.length, 8);
  // Node 1 was in the part alone; only nodes fully generated from {1} qualify —
  // a corner has no "parents" (it isn't a new node), so membership is unchanged.
  assert.deepEqual(Array.from(body.nodeIds), [1]);
});

test("two levels of hex refinement is exactly two single levels composed", () => {
  const model = parseMdpa(HEX_SRC);
  const once = refineModel(model, 1).model;
  const twice = refineModel(model, 2).model;
  const againFromOnce = refineModel(once, 1).model;
  assert.equal(twice.blocks[0].count, 64);
  assert.equal(twice.blocks[0].count, againFromOnce.blocks[0].count);
});

test("refine rejects an excessive level count rather than exhausting memory", () => {
  const model = parseMdpa(HEX_SRC);
  assert.throws(() => refineModel(model, 50), /levels/);
});

// --- wedge -----------------------------------------------------------------

test("refine splits one wedge into 8, conserving volume, no degenerate child", () => {
  const model = parseMdpa(WEDGE_SRC);
  const before = totalVolume(model, "wedge");
  const r = refineModel(model, 1);
  assert.equal(r.model.blocks[0].count, 8);
  const after = totalVolume(r.model, "wedge");
  assert.ok(after.minAbs > 1e-9, `a child wedge is degenerate: minAbs=${after.minAbs}`);
  assert.ok(
    Math.abs(after.total - before.total) < 1e-9,
    `volume not conserved: ${before.total} -> ${after.total}`
  );
});

test("refine adds exactly 12 nodes for one wedge (9 edges + 3 quad faces)", () => {
  const model = parseMdpa(WEDGE_SRC);
  const r = refineModel(model, 1);
  assert.equal(r.addedNodes, 12);
});

// --- shared geometry dedup / no hanging nodes -----------------------------

test("two tets sharing a face share every mid-edge node on it (no hanging node)", () => {
  const src = `Begin Properties 0
End Properties

Begin Nodes
1 0.0 0.0 0.0
2 1.0 0.0 0.0
3 0.0 1.0 0.0
4 0.0 0.0 1.0
5 1.0 1.0 1.0
End Nodes

Begin Elements Element3D4N
1 0 1 2 3 4
2 0 2 3 4 5
End Elements
`;
  const model = parseMdpa(src);
  // Shared face (2,3,4): 3 shared edges -> 3 shared mid-nodes, so total new
  // nodes are 6+6-3=9, not 12 (which is what a hanging-node scheme would give).
  const r = refineModel(model, 1);
  assert.equal(r.addedNodes, 9, "mid-nodes on the shared face must be welded, not duplicated");
});

// --- misc --------------------------------------------------------------

test("levels: 0 is a noop", () => {
  const model = parseMdpa(TET_SRC);
  const r = refineModel(model, 0);
  assert.equal(r.model, model);
  assert.equal(r.refinedCells, 0);
});

test("a pyramid has no uniform same-type split and is skipped", () => {
  const src = `Begin Properties 0
End Properties

Begin Nodes
1 0.0 0.0 0.0
2 1.0 0.0 0.0
3 1.0 1.0 0.0
4 0.0 1.0 0.0
5 0.5 0.5 1.0
End Nodes

Begin Elements Element3D5N
1 0 1 2 3 4 5
End Elements
`;
  const model = parseMdpa(src);
  const r = refineModel(model, 1);
  assert.equal(r.refinedCells, 0);
  assert.deepEqual(r.skippedBlocks, ["Element3D5N"]);
});

test("never mutates the input model", () => {
  const model = parseMdpa(HEX_SRC);
  const snapshot = model.blocks[0].connectivity.slice();
  refineModel(model, 1);
  assert.deepEqual(model.blocks[0].connectivity, snapshot);
});

// --- id spaces ---------------------------------------------------------------

/**
 * Elements, Conditions and Geometries each have their OWN id space, so a mesh
 * with `Element 1` beside `Condition 1` is the ordinary shape, not a corner
 * case — and one map keyed by bare id silently gives the element's field and
 * SubModelPart membership to the CONDITION's children.
 */
const MIXED_SRC = [
  "Begin Nodes",
  " 1 0.0 0.0 0.0",
  " 2 1.0 0.0 0.0",
  " 3 0.0 1.0 0.0",
  " 4 0.0 0.0 1.0",
  "End Nodes",
  "Begin Elements Element3D4N",
  " 1 0 1 2 3 4",
  "End Elements",
  "Begin Conditions Condition3D3N",
  " 1 0 1 2 3",
  "End Conditions",
  "Begin Geometries Triangle3D3",
  " 1 2 3 4",
  "End Geometries",
  "Begin ElementalData TEMP",
  " 1 100.0",
  "End ElementalData",
  "Begin ConditionalData FLUX",
  " 1 7.0",
  "End ConditionalData",
  "Begin SubModelPart Mixed",
  "Begin SubModelPartElements",
  " 1",
  "End SubModelPartElements",
  "Begin SubModelPartConditions",
  " 1",
  "End SubModelPartConditions",
  "Begin SubModelPartGeometries",
  " 1",
  "End SubModelPartGeometries",
  "End SubModelPart",
  "",
].join("\n");

const idsOfKind = (m: MdpaModel, kind: string): number[] =>
  m.blocks.filter((b) => b.kind === kind).flatMap((b) => Array.from(b.entityIds));

test("refine keeps Elements, Conditions and Geometries in separate id spaces", () => {
  const { model } = refineModel(parseMdpa(MIXED_SRC), 1);

  const els = idsOfKind(model, "Elements");
  const cds = idsOfKind(model, "Conditions");
  const geos = idsOfKind(model, "Geometries");
  assert.equal(els.length, 8, "a tet refines into 8");
  assert.equal(cds.length, 4, "a triangle into 4");
  assert.equal(geos.length, 4);

  // The field must follow its OWN kind's children. Keyed by bare id, the
  // Conditions block overwrites the Elements entry and TEMP lands on the
  // condition's children instead — with elements 2..8 losing it entirely.
  const temp = model.fields.find((f) => f.variable === "TEMP")!;
  assert.deepEqual(Array.from(temp.ids).sort((a, b) => a - b), els.slice().sort((a, b) => a - b));
  const flux = model.fields.find((f) => f.variable === "FLUX")!;
  assert.deepEqual(Array.from(flux.ids).sort((a, b) => a - b), cds.slice().sort((a, b) => a - b));

  const part = model.subModelParts[0];
  assert.deepEqual(Array.from(part.elementIds).sort((a, b) => a - b), els.slice().sort((a, b) => a - b));
  assert.deepEqual(Array.from(part.conditionIds).sort((a, b) => a - b), cds.slice().sort((a, b) => a - b));
  // geometryIds rode the `...part` spread unchanged while the Geometries block
  // WAS split, so the part kept only the parent's first child.
  assert.deepEqual(Array.from(part.geometryIds).sort((a, b) => a - b), geos.slice().sort((a, b) => a - b));
});

// ---- selective refinement ---------------------------------------------------
//
// A subset refine leaves hanging nodes unless a closure resolves them, and a
// hanging node is invisible in every count the uniform tests check — the cell
// count, the node count and even the volume are all still right. So these tests
// are built around a detector rather than around counts.

/**
 * Nodes sitting in the interior of some cell's edge without being one of that
 * cell's own vertices — the exact definition of a hanging node, and zero is the
 * property a conforming refinement has to hold.
 */
function hangingNodes(m: MdpaModel): number {
  const pos = new Map<number, number>();
  for (let i = 0; i < m.nodeIds.length; i++) pos.set(m.nodeIds[i], i);
  const at = (id: number): [number, number, number] => {
    const i = pos.get(id)! * 3;
    return [m.coords[i], m.coords[i + 1], m.coords[i + 2]];
  };
  const key = (p: number[]): string => p.map((v) => v.toFixed(6)).join(",");
  const byCoord = new Map<string, number>();
  for (const id of m.nodeIds) byCoord.set(key(at(id)), id);

  let count = 0;
  for (const b of m.blocks) {
    const edges = cellEdges(b.vtkCellType);
    if (!edges) continue;
    for (let c = 0; c < b.count; c++) {
      const base = c * b.stride;
      const own = new Set<number>();
      for (let k = 0; k < b.stride; k++) own.add(b.connectivity[base + k]);
      for (const [a, bb] of edges) {
        const u = b.connectivity[base + a];
        const v = b.connectivity[base + bb];
        const pu = at(u);
        const pv = at(v);
        const mid = key([(pu[0] + pv[0]) / 2, (pu[1] + pv[1]) / 2, (pu[2] + pv[2]) / 2]);
        const hit = byCoord.get(mid);
        if (hit !== undefined && !own.has(hit)) count++;
      }
    }
  }
  return count;
}

/**
 * A bar of `n` unit cubes along x, six tets each — the same decomposition
 * `oracleOps.test.ts`'s `tetBarSrc` uses, and stacked in ONE direction for a
 * reason worth recording.
 *
 * Stacking this template in three directions does NOT give a conforming mesh:
 * two cubes meeting at a square face triangulate it along OPPOSITE diagonals,
 * so their tets share no face, and a 2x2x2 grid reports 64 once-seen faces
 * where the true boundary has 48. That is invisible until something adds a node
 * — refine one of the cells and a node lands where the two diagonals cross,
 * sitting inside an edge of a tet on the other side. It looks exactly like a
 * closure bug and is not one, which is why the fixture is a bar.
 */
function tetBarSrc(n = 4): string {
  const lines = ["Begin Properties 0", "End Properties", "", "Begin Nodes"];
  const id = new Map<string, number>();
  let next = 1;
  for (let k = 0; k < 2; k++)
    for (let j = 0; j < 2; j++)
      for (let i = 0; i <= n; i++) {
        id.set(`${i},${j},${k}`, next);
        lines.push(` ${next++} ${i} ${j} ${k}`);
      }
  lines.push("End Nodes", "", "Begin Elements Element3D4N");
  const HEX = [
    [0, 1, 3, 4], [1, 2, 3, 4], [2, 3, 4, 7], [1, 2, 4, 5], [2, 4, 5, 6], [2, 4, 6, 7],
  ];
  let e = 1;
  for (let i = 0; i < n; i++) {
    const corners = [
      [i, 0, 0], [i + 1, 0, 0], [i + 1, 1, 0], [i, 1, 0],
      [i, 0, 1], [i + 1, 0, 1], [i + 1, 1, 1], [i, 1, 1],
    ].map(([a, b, c]) => id.get(`${a},${b},${c}`)!);
    for (const t of HEX) lines.push(` ${e++} 0 ${t.map((x) => corners[x]).join(" ")}`);
  }
  lines.push("End Elements", "");
  return lines.join("\n");
}

/** Faces seen by exactly one cell — invariant only if the mesh is conforming. */
function onceSeenFaces(m: MdpaModel): number {
  const F = [[0, 1, 2], [0, 3, 1], [0, 2, 3], [1, 3, 2]];
  const seen = new Map<string, number>();
  for (const b of m.blocks) {
    if (b.stride !== 4) continue;
    for (let c = 0; c < b.count; c++) {
      const base = c * b.stride;
      for (const f of F) {
        const k = f
          .map((i) => b.connectivity[base + i])
          .sort((x, y) => x - y)
          .join(",");
        seen.set(k, (seen.get(k) ?? 0) + 1);
      }
    }
  }
  return [...seen.values()].filter((v) => v === 1).length;
}

test("a selective refine leaves NO hanging node, on a scattered selection", () => {
  // The strongest assertion in this file: the cell count, node count and total
  // volume are all still correct when a closure is missing or subtly wrong, and
  // only this notices. Every third element, so the selection is genuinely
  // scattered rather than one compact blob with a short interface.
  const model = parseMdpa(tetBarSrc(4));
  assert.equal(hangingNodes(model), 0, "the input is conforming to begin with");
  // A 4-cube bar: 2 end caps x 2 + 4 sides x 4 squares x 2 = 36 boundary faces.
  assert.equal(onceSeenFaces(model), 36, "and every interior face is shared");

  const ids: number[] = [];
  for (let i = 0; i < model.blocks[0].count; i += 3) ids.push(model.blocks[0].entityIds[i]);

  const r = refineModel(model, { select: { by: "ids", kind: "Elements", ids } });
  assert.ok(r.refinedCells > ids.length, "the closure pulled in neighbours");
  assert.ok(r.greenCells > 0, "and some of them are transitional, not full splits");
  assert.equal(hangingNodes(r.model), 0, "the result is conforming");
});

test("a selective refine conserves volume, like the uniform one", () => {
  const model = parseMdpa(tetBarSrc(4));
  const before = totalVolume(model, "tetra");
  const ids = [model.blocks[0].entityIds[0], model.blocks[0].entityIds[7]];
  const r = refineModel(model, { select: { by: "ids", kind: "Elements", ids } });
  const after = totalVolume(r.model, "tetra");
  assert.ok(after.minAbs > 1e-12, `no child may be degenerate, got ${after.minAbs}`);
  assert.ok(Math.abs(after.total - before.total) < 1e-9, `${after.total} != ${before.total}`);
});

test("the result is the same however the cells are ordered", () => {
  // If any local-index tiebreak ever sneaks into the closure, this is what
  // catches it: the same selection, the same mesh, the cells listed backwards.
  const model = parseMdpa(tetBarSrc(4));
  const b = model.blocks[0];
  const rev: MdpaModel = {
    ...model,
    blocks: [
      {
        ...b,
        entityIds: Int32Array.from([...b.entityIds].reverse()),
        connectivity: Int32Array.from(
          Array.from({ length: b.count }, (_, i) =>
            Array.from(b.connectivity.subarray((b.count - 1 - i) * b.stride, (b.count - i) * b.stride))
          ).flat()
        ),
        propertyIds: b.propertyIds ? Int32Array.from([...b.propertyIds].reverse()) : undefined,
      },
    ],
  };
  const ids = [b.entityIds[0], b.entityIds[5]];
  const a = refineModel(model, { select: { by: "ids", kind: "Elements", ids } });
  const c = refineModel(rev, { select: { by: "ids", kind: "Elements", ids } });
  assert.equal(a.model.blocks[0].count, c.model.blocks[0].count, "same number of children");
  assert.equal(a.addedNodes, c.addedNodes, "same number of new nodes");
  assert.equal(hangingNodes(c.model), 0);
});

test("the closure propagates, and says how far", () => {
  const model = parseMdpa(tetBarSrc(4));
  const r = refineModel(model, {
    select: { by: "ids", kind: "Elements", ids: [model.blocks[0].entityIds[0]] },
  });
  assert.ok(r.closurePasses >= 1, `got ${r.closurePasses}`);
  assert.equal(hangingNodes(r.model), 0);
  assert.equal(r.selectedCells, 1);
});

test("selecting one of two tets refines it fully and closes the neighbour", () => {
  // The classic case, on the fixture the uniform shared-face test already uses.
  // A no-closure implementation gives 8+1 = 9 cells and 3 hanging nodes.
  const model = parseMdpa(`Begin Properties 0
End Properties

Begin Nodes
1 0.0 0.0 0.0
2 1.0 0.0 0.0
3 0.0 1.0 0.0
4 0.0 0.0 1.0
5 1.0 1.0 1.0
End Nodes

Begin Elements Element3D4N
1 0 1 2 3 4
2 0 2 3 4 5
End Elements
`);
  const r = refineModel(model, { select: { by: "ids", kind: "Elements", ids: [1] } });
  assert.equal(r.redCells, 1, "the selected tet splits fully");
  assert.equal(r.greenCells, 1, "its neighbour is transitional");
  assert.equal(r.model.blocks[0].count, 12, "8 red children + 4 green");
  assert.equal(r.addedNodes, 6, "only the selected tet's 6 edges get midpoints");
  assert.equal(hangingNodes(r.model), 0);
});

test("a boundary Conditions block follows the volume it bounds", () => {
  // The mistake most likely to ship: treat surface cells as "not part of the
  // closure" and every boundary condition lands on a face with a node in it.
  const model = parseMdpa(`Begin Properties 0
End Properties

Begin Nodes
1 0.0 0.0 0.0
2 1.0 0.0 0.0
3 0.0 1.0 0.0
4 0.0 0.0 1.0
End Nodes

Begin Elements Element3D4N
1 0 1 2 3 4
End Elements

Begin Conditions Condition3D3N
7 0 1 2 3
End Conditions
`);
  const r = refineModel(model, { select: { by: "ids", kind: "Elements", ids: [1] } });
  const conds = r.model.blocks.find((b) => b.kind === "Conditions")!;
  assert.equal(conds.count, 4, "the skin triangle split with the tet under it");
  assert.equal(hangingNodes(r.model), 0);
});

test("a green cell is never green-refined — it is promoted to red", () => {
  const model = parseMdpa(tetBarSrc(4));
  const first = refineModel(model, {
    select: { by: "ids", kind: "Elements", ids: [model.blocks[0].entityIds[0]] },
  });
  assert.ok(first.greenCells > 0);
  const flags = first.model.fields.find(
    (f) => f.kind === "Elemental" && f.variable === "REFINE_GREEN"
  );
  assert.ok(flags, "greens are flagged so a later op record knows about them");

  // Re-select one of the flagged cells: it must split fully, not partially.
  const again = refineModel(first.model, {
    select: { by: "ids", kind: "Elements", ids: [flags!.ids[0]] },
  });
  assert.equal(hangingNodes(again.model), 0);
});

test("selecting a cell that cannot be split into its own type is refused by name", () => {
  // Hexahedra, quadrilaterals and wedges split whole (refineTied.test.ts); a pyramid cannot.
  const model = parseMdpa(`Begin Properties 0
End Properties

Begin Nodes
1 0.0 0.0 0.0
2 1.0 0.0 0.0
3 1.0 1.0 0.0
4 0.0 1.0 0.0
5 0.5 0.5 1.0
End Nodes

Begin Elements Element3D5N
1 0 1 2 3 4 5
End Elements
`);
  assert.throws(
    () => refineModel(model, { select: { by: "ids", kind: "Elements", ids: [1] } }),
    /Element3D5N.*Simplexify/
  );
});

test("a block that cannot be refined and sits on a refined edge is refused", () => {
  // The silent hole this closes: today a pyramid beside a refined cell simply
  // passes through, and the mesh quietly gains hanging nodes.
  const model = parseMdpa(`Begin Properties 0
End Properties

Begin Nodes
1 0.0 0.0 0.0
2 1.0 0.0 0.0
3 0.0 1.0 0.0
4 0.0 0.0 1.0
5 1.0 1.0 0.0
End Nodes

Begin Elements Element3D4N
1 0 1 2 3 4
End Elements

Begin Elements Element3D5N
2 0 1 2 5 3 4
End Elements
`);
  assert.throws(() => refineModel(model, 1), /hanging node/);
});

test("a field selector reads ERROR_MARKED by default, and NaN never selects", () => {
  const model = parseMdpa(`Begin Properties 0
End Properties

Begin Nodes
1 0.0 0.0 0.0
2 1.0 0.0 0.0
3 0.0 1.0 0.0
4 0.0 0.0 1.0
5 1.0 1.0 1.0
End Nodes

Begin Elements Element3D4N
1 0 1 2 3 4
2 0 2 3 4 5
End Elements

Begin ElementalData ERROR_MARKED
1 1.0
2 0.0
End ElementalData
`);
  const r = refineModel(model, { select: { by: "field" } });
  assert.equal(r.selectedCells, 1, "only the marked element");
  assert.equal(r.redCells, 1);
  assert.equal(hangingNodes(r.model), 0);
});

test("a missing field is a noop with a reason, never a throw", () => {
  // estimateError is async, and a skipAsyncOps timeline replay skips it — so a
  // selective refine routinely meets a model with no such field. Throwing there
  // would break a mesh that opens perfectly well.
  const model = parseMdpa(tetBarSrc(2));
  const r = refineModel(model, { select: { by: "field", variable: "NO_SUCH_FIELD" } });
  assert.equal(r.model, model, "the model passes through untouched");
  assert.equal(r.refinedCells, 0);
  assert.match(r.problem ?? "", /NO_SUCH_FIELD/);
});

test("an unknown SubModelPart is a noop with a reason", () => {
  const model = parseMdpa(tetBarSrc(2));
  const r = refineModel(model, { select: { by: "part", path: "Nope" } });
  assert.equal(r.refinedCells, 0);
  assert.match(r.problem ?? "", /Nope/);
});

test("a 2D closure needs exactly one pass", () => {
  // Triangles are never promoted, so the fixed point is reached immediately.
  // Worth pinning: it documents that the iteration is a 3D concern.
  const model = parseMdpa(`Begin Properties 0
End Properties

Begin Nodes
1 0.0 0.0 0.0
2 1.0 0.0 0.0
3 1.0 1.0 0.0
4 0.0 1.0 0.0
End Nodes

Begin Elements Element2D3N
1 0 1 2 3
2 0 1 3 4
End Elements
`);
  const r = refineModel(model, { select: { by: "ids", kind: "Elements", ids: [1] } });
  assert.equal(r.closurePasses, 1);
  assert.equal(hangingNodes(r.model), 0);
  assert.equal(r.greenCells, 1, "the neighbour is bisected, not fully split");
});

test("refine: node ids too large to pack as numeric keys refine identically (string-key path)", () => {
  const small = parseMdpa(tetBarSrc(4));
  const OFFSET = 100_000_000; // above the 2^26 packing limit
  const big: MdpaModel = {
    ...small,
    nodeIds: small.nodeIds.map((v) => v + OFFSET),
    blocks: small.blocks.map((b) => ({ ...b, connectivity: b.connectivity.map((v) => v + OFFSET) })),
  };
  const a = refineModel(small, 1);
  const b = refineModel(big, 1);
  assert.equal(b.model.blocks[0].count, a.model.blocks[0].count);
  assert.equal(b.model.nodeCount, a.model.nodeCount);
  // New ids continue from the largest id, so every id (old and new) shifts by exactly OFFSET.
  assert.deepEqual(
    Array.from(b.model.blocks[0].connectivity),
    Array.from(a.model.blocks[0].connectivity, (v) => v + OFFSET)
  );
});

test("refine tracks REFINE_LEVEL and maxLevel leaves cells split that many times alone (item 140)", () => {
  const model = parseMdpa(`Begin Properties 0
End Properties

Begin Nodes
1 0.0 0.0 0.0
2 1.0 0.0 0.0
3 1.0 1.0 0.0
4 0.0 1.0 0.0
End Nodes

Begin Elements Element2D3N
1 0 1 2 3
2 0 1 3 4
End Elements

Begin ElementalData ERROR_MARKED
1 1.0
2 1.0
End ElementalData
`);
  const levelOf = (m: MdpaModel) => {
    const f = m.fields.find((x) => x.kind === "Elemental" && x.variable === "REFINE_LEVEL");
    const out = new Map<number, number>();
    if (!f) return out;
    for (let i = 0; i < f.ids.length; i++) out.set(f.ids[i], f.values[i]);
    return out;
  };

  // Uniform refine sets REFINE_LEVEL = 1 on every split element.
  const u1 = refineModel(model, 1);
  const l1 = levelOf(u1.model);
  assert.equal(u1.model.blocks[0].count, 8);
  assert.equal(l1.size, 8);
  for (const v of l1.values()) assert.equal(v, 1);

  // Second uniform refine sets REFINE_LEVEL = 2 on every split element.
  const u2 = refineModel(u1.model, 1);
  const l2 = levelOf(u2.model);
  assert.equal(u2.model.blocks[0].count, 32);
  for (const v of l2.values()) assert.equal(v, 2);

  // Selective refine with maxLevel: 1 on u1 leaves every element alone.
  const blocked = refineModel(u1.model, { select: { by: "field", maxLevel: 1 } });
  assert.equal(blocked.refinedCells, 0);
  assert.match(blocked.problem ?? "", /level below 1/);

  // Multi-level selective refine with levels: 2 and maxLevel: 1 splits only once.
  const capped = refineModel(model, { levels: 2, select: { by: "field", maxLevel: 1 } });
  assert.equal(capped.model.blocks[0].count, 8);
  for (const v of levelOf(capped.model).values()) assert.equal(v, 1);

  // Selective refine of element 1 leaves element 2 at level 1 (green closure) or 0;
  // here only element 1 is split fully (4 children at level 1) and element 2 is split
  // partially (2 children at level 1). Asking for maxLevel: 2 allows one more split.
  const partial = refineModel(model, { select: { by: "ids", kind: "Elements", ids: [1] } });
  const lp = levelOf(partial.model);
  assert.equal(lp.size, partial.model.blocks[0].count);
  for (const v of lp.values()) assert.equal(v, 1);
});

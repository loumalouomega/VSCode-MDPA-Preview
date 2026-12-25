import { test } from "node:test";
import assert from "node:assert/strict";
import { parseMdpa } from "../parser/mdpaParser";
import { cutModelWithShape, unrollCylinderCut } from "../parser/shapeCut";

function makeGridBlock(nx: number, ny: number, nz: number, lo: number, hi: number) {
  const nodes: string[] = [];
  const elems: string[] = [];
  const field: string[] = [];
  const nid = (i: number, j: number, k: number) => 1 + i + j * (nx + 1) + k * (nx + 1) * (ny + 1);
  for (let k = 0; k <= nz; k++) {
    for (let j = 0; j <= ny; j++) {
      for (let i = 0; i <= nx; i++) {
        const x = lo + ((hi - lo) * i) / nx;
        const y = lo + ((hi - lo) * j) / ny;
        const z = lo + ((hi - lo) * k) / nz;
        const id = nid(i, j, k);
        nodes.push(`${id} ${x} ${y} ${z}`);
        // Linear field f(x, y, z) = 2x - 3y + 5z + 1
        field.push(`${id} 0 ${2 * x - 3 * y + 5 * z + 1}`);
      }
    }
  }
  let eid = 1;
  for (let k = 0; k < nz; k++) {
    for (let j = 0; j < ny; j++) {
      for (let i = 0; i < nx; i++) {
        const c = [
          nid(i, j, k), nid(i + 1, j, k), nid(i + 1, j + 1, k), nid(i, j + 1, k),
          nid(i, j, k + 1), nid(i + 1, j, k + 1), nid(i + 1, j + 1, k + 1), nid(i, j + 1, k + 1),
        ];
        elems.push(`${eid++} 0 ${c.join(" ")}`);
      }
    }
  }
  return parseMdpa(
    `Begin Nodes\n${nodes.join("\n")}\nEnd Nodes\n` +
      `Begin Elements Element3D8N\n${elems.join("\n")}\nEnd Elements\n` +
      `Begin NodalData LIN\n${field.join("\n")}\nEnd NodalData\n`
  );
}

test("cylindrical cut reproduces a linear field exactly and converges to 2πrL (item 134)", () => {
  const cyl = { kind: "cylinder" as const, origin: [0, 0, 0] as [number, number, number], axis: [0, 0, 1] as [number, number, number], radius: 0.5 };
  const exactArea = 2 * Math.PI * 0.5 * 2.0; // z in [-1, 1] -> L = 2

  const coarse = cutModelWithShape(makeGridBlock(8, 8, 4, -1, 1), { shape: cyl });
  const fine = cutModelWithShape(makeGridBlock(16, 16, 4, -1, 1), { shape: cyl });
  assert.equal(coarse.empty, false);
  assert.equal(fine.empty, false);

  const errCoarse = Math.abs(coarse.area - exactArea) / exactArea;
  const errFine = Math.abs(fine.area - exactArea) / exactArea;
  assert.ok(errFine < errCoarse, `area should converge: fine ${errFine} vs coarse ${errCoarse}`);
  assert.ok(errFine < 0.03, `fine area error too large: ${errFine}`);

  // Linear field interpolation is exact at every cut vertex.
  const f = fine.model.fields.find((x) => x.variable === "LIN")!;
  for (let i = 0; i < f.ids.length; i++) {
    const x = fine.model.coords[i * 3];
    const y = fine.model.coords[i * 3 + 1];
    const z = fine.model.coords[i * 3 + 2];
    const expected = 2 * x - 3 * y + 5 * z + 1;
    assert.ok(Math.abs(f.values[i] - expected) < 1e-5, `got ${f.values[i]}, expected ${expected}`);
  }

  const unrolled = unrollCylinderCut(fine.model, cyl, "LIN");
  assert.equal(unrolled.values.length, fine.model.nodeCount);
});

test("sphere and box cuts produce surfaces and inside/outside clips", () => {
  const model = makeGridBlock(8, 8, 8, -1, 1);
  const sphere = cutModelWithShape(model, { shape: { kind: "sphere", center: [0, 0, 0], radius: 0.5 } });
  assert.equal(sphere.empty, false);
  const exactSphereArea = 4 * Math.PI * 0.5 * 0.5;
  assert.ok(Math.abs(sphere.area - exactSphereArea) / exactSphereArea < 0.1);

  const boxIn = cutModelWithShape(model, { shape: { kind: "box", center: [0, 0, 0], halfExtents: [0.5, 0.5, 0.5] }, mode: "inside" });
  assert.equal(boxIn.empty, false);
  assert.ok(boxIn.cellCount > 0 && boxIn.cellCount < model.blocks[0].count);
});

test("shape that misses the mesh returns empty with distance to nearest cell", () => {
  const model = makeGridBlock(4, 4, 4, -1, 1);
  const miss = cutModelWithShape(model, { shape: { kind: "sphere", center: [10, 0, 0], radius: 1 } });
  assert.equal(miss.empty, true);
  assert.equal(miss.cellCount, 0);
  assert.ok(miss.nearestCellDistance !== undefined && Math.abs(miss.nearestCellDistance - 8) < 1e-5);
});

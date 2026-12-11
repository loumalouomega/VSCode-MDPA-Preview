/**
 * Shell and beam section data (roadmap item 59): section records, shell-cell
 * detection, Kratos beam frames, profile solving and anchor decimation.
 */

import assert from "node:assert/strict";
import test from "node:test";

import { parseMdpa } from "../parser/mdpaParser";
import { buildShellSlab } from "../parser/render/shellSlab";
import {
  beamLocalAxes,
  beamProfiles,
  decimateAnchors,
  iBeamDimsFromInertias,
  rectDimsFromInertias,
  sectionRecords,
  shellCells,
} from "../parser/render/sections";
import type { MdpaModel } from "../parser/types";

function mdpa(text: string): MdpaModel {
  return parseMdpa(text);
}

// A plate (one quad, Properties 1 with THICKNESS) plus a beam (one line,
// Properties 2 with CROSS_AREA/I22/I33/SECTION_TYPE/ANG_ROT).
const MESH = `Begin Properties 1
THICKNESS 0.01
SHELL_OFFSET 0.002
End Properties
Begin Properties 2
CROSS_AREA 0.01
I22 8.333333333333334e-06
I33 8.333333333333334e-06
SECTION_TYPE RECT
ANG_ROT 0.0
End Properties
Begin Properties 3
CROSS_AREA 0.0038
I22 1.6816666666666667e-06
I33 2.2926666666666666e-05
SECTION_TYPE I
End Properties
Begin Nodes
1 0 0 0
2 1 0 0
3 1 1 0
4 0 1 0
5 0 0 1
6 2 0 1
End Nodes
Begin Elements Element3D4N
1 1 1 2 3 4
End Elements
Begin Elements ShellThinElementCorotational3D4N
10 1 1 2 3 4
End Elements
Begin Elements TrussElement3D2N
20 2 5 6
21 3 5 6
End Elements
`;

test("section records carry the Kratos variables and the SECTION_TYPE reading", () => {
  const records = sectionRecords(mdpa(MESH));
  const byId = new Map(records.map((r) => [r.propertyId, r]));
  assert.equal(byId.get(1)?.thickness, 0.01);
  assert.equal(byId.get(1)?.shellOffset, 0.002);
  assert.equal(byId.get(2)?.crossArea, 0.01);
  assert.equal(byId.get(2)?.shape, "rect");
  assert.equal(byId.get(3)?.shape, "ibeam");
  assert.ok(!byId.has(0), "a set with no section variable contributes nothing");
});

test("shell cells are Elements-kind surfaces with a positive thickness", () => {
  const m = mdpa(MESH);
  const { cells, skipped } = shellCells(m);
  assert.equal(skipped, 0);
  assert.equal(cells.length, 1);
  assert.equal(cells[0].entityId, 10);
  assert.deepEqual(cells[0].corners, [1, 2, 3, 4]);
  assert.equal(cells[0].thickness, 0.01);
  assert.equal(cells[0].offset, 0.002);
  // The quad (0,0,0)-(1,0,0)-(1,1,0)-(0,1,0) winds CCW from +z.
  assert.ok(Math.abs(cells[0].normal[2] - 1) < 1e-12);
});

test("conditions and zero-thickness sets never become slabs", () => {
  const m = mdpa(`Begin Properties 1
THICKNESS 0
End Properties
Begin Nodes
1 0 0 0
2 1 0 0
3 1 1 0
End Nodes
Begin Conditions SurfaceCondition3D3N
10 1 1 2 3
End Conditions
`);
  assert.equal(shellCells(m).cells.length, 0);
});

test("a beam along +x gets the Kratos default frame (y up, z out of plane)", () => {
  const m = mdpa(MESH);
  const { x, y, z, order, unresolvable } = beamLocalAxes(m);
  assert.equal(unresolvable, 0);
  assert.equal(order.length, 2);
  for (let i = 0; i < 2; i++) {
    assert.ok(Math.abs(x[i * 3] - 1) < 1e-12 && Math.abs(x[i * 3 + 1]) < 1e-12 && Math.abs(x[i * 3 + 2]) < 1e-12);
    assert.ok(Math.abs(y[i * 3 + 1] - 1) < 1e-12);
    assert.ok(Math.abs(z[i * 3 + 2] - 1) < 1e-12);
  }
});

test("a vertical beam uses the special case, and ANG_ROT rolls it", () => {
  const m = mdpa(`Begin Properties 2
ANG_ROT 1.5707963267948966
End Properties
Begin Nodes
1 0 0 0
2 0 0 2
End Nodes
Begin Elements TrussElement3D2N
20 2 1 2
End Elements
`);
  const noRoll = beamLocalAxes(mdpa(`Begin Nodes
1 0 0 0
2 0 0 2
End Nodes
Begin Elements TrussElement3D2N
20 0 1 2
End Elements
`));
  // +z beam: default y is +y, z is −x (Kratos' vertical special case).
  assert.ok(Math.abs(noRoll.y[1] - 1) < 1e-12);
  assert.ok(Math.abs(noRoll.z[0] + 1) < 1e-12);
  const { y, z } = beamLocalAxes(m);
  // A +90° roll about the beam axis (+z) turns +y into −x and −x into −y.
  assert.ok(Math.abs(y[0] + 1) < 1e-12, `rolled y reads ${y[0]},${y[1]},${y[2]}`);
  assert.ok(Math.abs(z[1] + 1) < 1e-12, `rolled z reads ${z[0]},${z[1]},${z[2]}`);
});

test("LOCAL_AXIS_2 element data overrides the default rule", () => {
  const m = mdpa(`Begin Nodes
1 0 0 0
2 1 0 0
End Nodes
Begin Elements TrussElement3D2N
20 0 1 2
End Elements
Begin ElementalData LOCAL_AXIS_2
20 (0,0,1)
End ElementalData
`);
  const { y, z } = beamLocalAxes(m);
  assert.ok(Math.abs(y[2] - 1) < 1e-12, `user y reads ${y[0]},${y[1]},${y[2]}`);
  assert.ok(Math.abs(z[1] + 1) < 1e-12, `user z reads ${z[0]},${z[1]},${z[2]}`);
});

test("rect dims solve the square section exactly", () => {
  const dims = rectDimsFromInertias(0.01, 8.333333333333334e-6, 8.333333333333334e-6)!;
  assert.ok(Math.abs(dims.h - 0.1) < 1e-9);
  assert.ok(Math.abs(dims.w - 0.1) < 1e-9);
  assert.equal(rectDimsFromInertias(0.01, 1e-3, 1e-3), undefined, "an inconsistent triple is refused");
  assert.equal(rectDimsFromInertias(-1, 1e-6, 1e-6), undefined);
});

test("I dims round-trip a constructed section within a few percent", () => {
  // h = 0.2, w = 0.1, t = 0.01, tf = tw.
  const h = 0.2;
  const w = 0.1;
  const t = 0.01;
  const area = 2 * w * t + (h - 2 * t) * t;
  const iz = (w * h ** 3 - (w - t) * (h - 2 * t) ** 3) / 12;
  const iy = (2 * t * w ** 3 + (h - 2 * t) * t ** 3) / 12;
  const dims = iBeamDimsFromInertias(area, iy, iz)!;
  assert.ok(Math.abs(dims.h - h) / h < 0.05, `h ${dims.h}`);
  assert.ok(Math.abs(dims.w - w) / w < 0.05, `w ${dims.w}`);
  assert.ok(Math.abs(dims.tf - t) / t < 0.1, `t ${dims.tf}`);
});

test("beam profiles follow SECTION_TYPE and fall back to the equivalent circle", () => {
  const m = mdpa(MESH);
  const { profiles, equivalent } = beamProfiles(m, { fallbackDiameter: 0.02 });
  assert.equal(profiles.length, 2);
  assert.equal(profiles[0].shape, 1, "RECT with solving inertias draws a rectangle");
  assert.ok(Math.abs(profiles[0].h - 0.1) < 1e-6 && Math.abs(profiles[0].w - 0.1) < 1e-6);
  assert.equal(profiles[0].equivalent, false);
  assert.equal(profiles[1].shape, 2, "I with solving inertias draws an I-beam");
  assert.equal(profiles[1].equivalent, false);
  assert.equal(equivalent, 0);
  // No SECTION_TYPE and no inertias: the equivalent circle at the panel constant.
  const plain = mdpa(`Begin Properties 9
CROSS_AREA 0.01
End Properties
Begin Nodes
1 0 0 0
2 1 0 0
End Nodes
Begin Elements TrussElement3D2N
20 9 1 2
End Elements
`);
  const p2 = beamProfiles(plain, { fallbackDiameter: 0.02 });
  assert.equal(p2.profiles[0].shape, 0);
  assert.equal(p2.profiles[0].equivalent, true);
  assert.ok(Math.abs(p2.profiles[0].h - 2 * Math.sqrt(0.01 / Math.PI)) < 1e-12);
});

test("the slab is a closed prism measuring the thickness at exaggeration 1", () => {
  const m = mdpa(MESH);
  const { cells } = shellCells(m);
  const index = new Map<number, number>();
  for (let i = 0; i < m.nodeCount; i++) index.set(m.nodeIds[i], i);
  const { geometry, skipped } = buildShellSlab(cells, (id) => {
    const at = index.get(id)!;
    return [m.coords[at * 3], m.coords[at * 3 + 1], m.coords[at * 3 + 2]];
  });
  assert.equal(skipped, 0);
  // One quad prism: 8 points, 6 faces (1 top + 1 bottom + 4 sides).
  assert.equal(geometry.points.length, 8 * 3);
  let faces = 0;
  for (let i = 0; i < geometry.polys!.length;) {
    const n = geometry.polys![i];
    faces++;
    i += 1 + n;
  }
  assert.equal(faces, 6);
  // Top face (first listed) sits at t/2 - o above the base plane...
  // (Float32 coords, so the tolerance is single-precision.)
  const topZ = geometry.points[2];
  const botZ = geometry.points[4 * 3 + 2];
  assert.ok(Math.abs(topZ - (0.005 - 0.002)) < 1e-9, `top z ${topZ}`);
  assert.ok(Math.abs(botZ - -(0.005 + 0.002)) < 1e-9, `bottom z ${botZ}`);
  assert.ok(Math.abs(topZ - botZ - 0.01) < 1e-9, "faces measure the thickness apart");
});

test("decimation bounds the anchors and keeps input order", () => {
  const pts = new Float32Array(6000 * 3);
  for (let i = 0; i < 6000; i++) {
    pts[i * 3] = (i % 100) / 100;
    pts[i * 3 + 1] = (Math.floor(i / 100) % 60) / 60;
    pts[i * 3 + 2] = 0;
  }
  const kept = decimateAnchors(pts, 3000);
  assert.ok(kept.length <= 4096 && kept.length > 0, `kept ${kept.length}`);
  for (let i = 1; i < kept.length; i++) assert.ok(kept[i] > kept[i - 1], "input order kept");
  assert.deepEqual(decimateAnchors(new Float32Array([0, 0, 0]), 3000), [0]);
});

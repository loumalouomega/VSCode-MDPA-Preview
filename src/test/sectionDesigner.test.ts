import { readDxf, writeDxf } from "../sections/dxf";
import { test } from "node:test";
import assert from "node:assert/strict";
import { profile, combine, rectangle, validate, steel } from "../sections/profile";
import { analyse } from "../sections/analysis";
import { assignmentCheck, beamLaw, sectionValues } from "../sections/assignment";
import {
  extrema,
  frameSamples,
  signGuide,
  releaseHint,
  transverseAxes,
  paths,
  readRun,
  stations,
  stress,
  type Member,
} from "../sections/results";
const close = (v: number, ref: number, tol = 1e-8) =>
  assert.ok(Math.abs(v - ref) <= tol * Math.max(1, Math.abs(ref)), v + " vs " + ref);
test("rectangle exact moments, shear and Saint-Venant torsion, SI conversion", () => {
  const a = analyse(profile("Rectangle", 100, 100)),
    p = a.properties;
  close(p.A, 1e4);
  close(p.I22, 1e8 / 12);
  close(p.I33, p.I22);
  close(p.J, 0.140577 * 1e8, 0.01);
  close(p.ky, 5 / 6, 0.004);
  close(p.kz, 5 / 6, 0.004);
  close(a.variables.CROSS_AREA, 0.01);
  close(a.variables.I33, 1e-4 / 12);
  close(p.massPerLength, 78.5);
  const stressField = a.cells.map((_, i) => stress(a, i, [10000, 0, 0]));
  for (const [sigma, tau, vm] of stressField) {
    close(sigma, 1);
    close(tau, 0);
    close(vm, 1);
  }
});
test("bonded layers replace host, conserve perimeter and shift elastic axis", () => {
  const s = profile("Rectangle", 100, 100);
  s.materials.push({ ...steel, E: 70000 });
  const a = analyse(combine(s, rectangle(100, 50, 0, 25), 1, "insert"));
  close(a.properties.perimeter, 400);
  close(a.properties.ey, -12.5);
  close(a.properties.EA, 1.4e9);
  const rc = analyse(profile("RC rectangle", 300, 500));
  close(rc.properties.A, 150000);
  close(rc.properties.perimeter, 1600);
  close(rc.properties.ey, 0);
});
test("holes, bad contours and coupled sections", () => {
  close(analyse(profile("RHS", 100, 200, 6)).properties.A, 3456);
  const s = profile("Rectangle", 10, 10);
  assert.throws(() => validate({ ...s, regions: [...s.regions, ...s.regions] }));
  assert.throws(() => validate(combine(s, rectangle(2, 20), 0, "cut")));
  assert.throws(() => assignmentCheck(analyse(profile("Angle", 80, 80, 8)), 3));
});
test("3D Timoshenko exports IT and refuses a stale profile", () => {
  const s = profile("Circle", 100, 100),
    a = analyse(s),
    raw = sectionValues(s, a),
    v = { ...raw };
  close(a.properties.J, (Math.PI * 1e8) / 32, 0.005);
  const law = () => beamLaw("LinearTimoshenkoBeamElement", 3, v, raw, false);
  assert.equal(law(), "TimoshenkoBeamElasticConstitutiveLaw3D");
  close(Reflect.get(v, "IT"), a.variables.IT);
  assert.equal("TORSIONAL_INERTIA" in v, false);
  raw.CROSS_AREA *= 2;
  assert.throws(law, /snapshot/);
});
test("result paths sort topology, preserve jumps and split branches", () => {
  const node = (id: number) => ({ id, x: [id, 0, 0], u: [0, 0, 0], r: [0, 0, 0] });
  const member = (i: number, j = i + 1): Member => ({
    element: j,
    property: 1,
    source: "Kratos",
    nodes: [node(i), node(j)],
    samples: [{ x: [(i + j) / 2, 0, 0], values: [0, i, 0] }],
  });
  const members = [member(2), member(1)];
  const run = readRun(
    [
      { version: 1, dimension: 2, sections: [{ design: null }] },
      { step: 1, time: 1, members },
    ]
      .map((x) => JSON.stringify(x))
      .join("\n"),
  );
  assert.deepEqual(
    stations(paths(run.frames[0].members)[0]).map((r) => [r.station, r.values[1]]),
    [
      [0.5, 1],
      [1.5, 2],
    ],
  );
  assert.equal(paths([...members, member(2, 4)]).length, 3);
  assert.throws(() => readRun("{}"));
});

test("DXF round trip preserves holes and rejects open profiles", () => {
  const s = profile("RHS", 120, 180, 5);
  const dxf = writeDxf(s);
  assert.deepEqual(readDxf(dxf).regions, s.regions);
  assert.throws(() => readDxf(dxf.replace("70\n1\n", "70\n0\n")), /Close/);
});

test("whole-frame extrema keep path and sample indices across a branch", () => {
  const end = (id: number, x: number[]) => ({ id, x, u: [0, 0, 0], r: [0, 0, 0] });
  const origin = end(1, [0, 0, 0]);
  const members: Member[] = [
    [4, -12],
    [10, -5],
    [2, 1],
  ].map((forces, i) => {
    const x = [0, 0, 0];
    x[i] = 1;
    return {
      element: i + 1,
      source: "Kratos",
      property: 1,
      nodes: [origin, end(i + 2, x)],
      samples: forces.map((v, k) => ({ x: x.map((n) => n * (0.25 + 0.5 * k)), values: [0, v, 0] })),
    };
  });
  const samples = frameSamples(paths(members));
  const { min, max, limit } = extrema(samples, 1);
  assert.deepEqual([min.path, min.index, min.station, max.path, max.index, limit], [0, 1, 0.75, 1, 0, 12]);
  assert.equal(extrema(samples, 0).limit, 0);
  assert.equal(transverseAxes(members[1]).y[0], -1);
  assert.equal(transverseAxes(members[2]).z[0], -1);
});

test("missing section forces identify the element and required Kratos outputs", () => {
  for (const [form, dimension, outputs] of [
    ["CrLinearBeamElement", 2, /element 7.*FORCE and MOMENT/],
    ["LinearTimoshenkoBeamElement", 2, /AXIAL_FORCE, SHEAR_FORCE and BENDING_MOMENT/],
    ["LinearTimoshenkoBeamElement", 3, /SHEAR_FORCE_Y\/Z/],
    ["NonLinearTimoshenkoBeamElement", 3, /AXIAL_STRAIN/],
  ] as const) {
    for (const samples of [undefined, [], [{ x: [0, 0, 0], values: [0] }]]) {
      const header = JSON.stringify({ version: 1, form, dimension, sections: [{ design: null }] });
      const frame = JSON.stringify({ step: 1, time: 1, members: [{ element: 7, samples }] });
      assert.throws(() => readRun(header + "\n" + frame), outputs);
    }
  }
});

test("local diagram signs match the tension side in section stress recovery", () => {
  const section = analyse(profile("Rectangle", 100, 100));
  const { ey, ez } = section.properties;
  const i = section.cells.findIndex((c) => c.y < ey && c.z > ez);
  assert.ok(i >= 0);
  assert.match(signGuide("My"), /\+z side in tension/);
  assert.match(signGuide("Mz"), /−y side in tension/);
  assert.ok(stress(section, i, [0, 0, 0, 0, 1, 0])[0] > 0);
  assert.ok(stress(section, i, [0, 0, 1])[0] > 0);
  assert.match(signGuide("N"), /stretches/);
  assert.match(signGuide("Vy"), /local \+y/);
  assert.match(signGuide("Vz"), /local \+z/);
  assert.match(signGuide("T"), /right-hand/);
});

test("hinges belong to an oriented member end and never follow a zero moment", () => {
  function read(dimension: number, releasedAxes?: unknown, form = "CrLinearBeamElement") {
    const header = { version: 1, form, dimension, sections: [{ design: null }] };
    const nodes = [8, 3].map((id) => ({ id, x: [id, 0, 0], u: [0, 0, 0], r: [0, 0, 0] }));
    const samples = [{ x: [5.5, 0, 0], values: Array(dimension === 2 ? 3 : 6).fill(0) }];
    const members = [{ element: 7, property: 1, nodes, samples, releasedAxes }];
    return readRun(JSON.stringify(header) + "\n" + JSON.stringify({ step: 1, time: 1, members })).frames[0].members[0];
  }
  assert.equal(releaseHint(read(2)), "");
  assert.equal(releaseHint(read(2, ["", "z"])), " · node 3 releases local z rotation");
  assert.match(releaseHint(read(3, ["yz", "y"])), /node 8 releases local y and z.*node 3 releases local y/);
  for (const bad of [null, "yz", ["y"], ["x", ""], ["", "zz"], ["z", "", "y"]])
    assert.throws(() => read(3, bad), /Invalid beam end releases for element 7/);
  assert.throws(() => read(2, ["y", ""]), /Invalid beam end releases/);
  assert.throws(() => read(3, ["z", ""], "LinearTimoshenkoBeamElement"), /Invalid beam end releases/);
});

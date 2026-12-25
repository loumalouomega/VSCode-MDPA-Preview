import assert from "node:assert/strict";
import test from "node:test";

import { resolveFieldDisplay } from "../parser/fieldDisplay";

const fields = [
  { key: "Elemental:STRESS", kind: "Elemental", variable: "STRESS", components: 6 },
  { key: "Nodal:DISPLACEMENT", kind: "Nodal", variable: "DISPLACEMENT", components: 3 },
  { key: "Nodal:PRESSURE", kind: "Nodal", variable: "PRESSURE", components: 1 },
  { key: "Elemental:PRESSURE", kind: "Elemental", variable: "PRESSURE", components: 1 },
];

test("a field, component and range resolve, nodal winning a shared name", () => {
  assert.deepEqual(resolveFieldDisplay(fields, { field: "displacement", component: "y", range: [0, 2] }, ""), {
    ok: true,
    key: "Nodal:DISPLACEMENT",
    component: 1,
    range: [0, 2],
  });
  assert.deepEqual(resolveFieldDisplay(fields, { field: "pressure" }, ""), { ok: true, key: "Nodal:PRESSURE" });
  assert.deepEqual(resolveFieldDisplay(fields, { field: "Elemental:PRESSURE" }, ""), { ok: true, key: "Elemental:PRESSURE" });
});

test("without a name the shown field is changed", () => {
  assert.deepEqual(resolveFieldDisplay(fields, { component: "magnitude", range: null }, "Nodal:DISPLACEMENT"), {
    ok: true,
    key: "Nodal:DISPLACEMENT",
    component: "mag",
    range: null,
  });
});

test("a missing field, component or a bad range is refused with the list of fields", () => {
  for (const request of [{ field: "VELOCITY" }, { field: "PRESSURE", component: "x" }, { field: "DISPLACEMENT", component: 4 }, { field: "DISPLACEMENT", range: [2, 1] as [number, number] }, {}]) {
    const choice = resolveFieldDisplay(fields, request, "");
    assert.equal(choice.ok, false, JSON.stringify(request));
    assert.equal(!choice.ok && choice.available.length, 4);
  }
});

import { test } from "node:test";
import assert from "node:assert/strict";
import * as fs from "node:fs";
import * as path from "node:path";
import { connectedComponents, markComponentsModel, splitModel } from "../parser/splitComponentsHost";
import {
  connectedComponents as connectedComponentsTs,
  markComponentsModel as markComponentsModelTs,
  splitModel as splitModelTs,
} from "../parser/splitComponents";
import { isMdpaWasmAvailable, loadMdpaWasm } from "../parser/mdpaWasm";
import { parseMdpaTs } from "../parser/mdpaParser";
import { VtkCellType as C } from "../parser/geometryMap";
import type { MdpaModel } from "../parser/types";

const available = isMdpaWasmAvailable() && !!loadMdpaWasm()?.WasmConnectedComponents;
const opts = { skip: available ? false : "mdpa-core WASM with WasmConnectedComponents not built" };

function twoBodies(): MdpaModel {
  const coords = [
    0, 0, 0, 1, 0, 0, 1, 1, 0, 0, 1, 0,
    2, 0, 0, 3, 0, 0, 3, 1, 0, 2, 1, 0,
    10, 0, 0, 11, 0, 0, 11, 1, 0, 10, 1, 0,
  ];
  const nodeIds = Int32Array.from({ length: 12 }, (_, i) => i + 1);
  const empty = new Int32Array(0);
  return {
    nodeCount: 12,
    nodeIds,
    coords: Float32Array.from(coords),
    blocks: [{
      kind: "Elements", name: "Quad", vtkCellType: C.QUAD, count: 4, stride: 4,
      entityIds: Int32Array.from([1, 2, 3, 4]),
      propertyIds: new Int32Array(4),
      connectivity: Int32Array.from([
        1, 2, 3, 4,
        2, 5, 6, 3,
        7, 8, 9, 10,
        1, 2, 3, 4,
      ]),
    }, {
      kind: "Conditions", name: "Edge", vtkCellType: C.LINE, count: 1, stride: 2,
      entityIds: Int32Array.of(100), propertyIds: Int32Array.of(0),
      connectivity: Int32Array.of(1, 2),
    }],
    subModelParts: [{
      name: "Body", path: "Body", nodeIds: nodeIds.slice(0, 4), elementIds: Int32Array.of(1, 2, 3),
      conditionIds: empty, geometryIds: empty, constraintIds: empty, children: [],
    }],
    meta: [], fields: [], diagnostics: [], is3D: false,
    bounds: { min: [0, 0, 0], max: [11, 1, 0] },
  };
}

test("connected components WASM matches TS on isolated bodies and loose nodes", opts, () => {
  const m = twoBodies();
  const got = connectedComponents(m);
  const want = connectedComponentsTs(m);
  assert.deepEqual(got, want);
  assert.equal(got.components.length, 2);
  assert.equal(got.looseNodes, 2);
  assert.equal(got.components[0].elements, 3);
  assert.equal(got.components[1].isolated, false);
  assert.equal(connectedComponents(m, 0.9).components[1].isolated, true);
  assert.deepEqual(markComponentsModel(m), markComponentsModelTs(m));
  assert.deepEqual(splitModel(m, { by: "component" }), splitModelTs(m, { by: "component" }));
  assert.deepEqual(splitModel(m, { by: "type" }), splitModelTs(m, { by: "type" }));
});

test("connected components WASM matches TS on committed fixtures", opts, () => {
  const root = path.resolve(__dirname, "../../src/test/fixtures");
  const walk = (dir: string, out: string[]): void => {
    for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
      const f = path.join(dir, e.name);
      if (e.isDirectory()) walk(f, out);
      else if (e.name.endsWith(".mdpa")) out.push(f);
    }
  };
  const files: string[] = [];
  walk(root, files);
  for (const f of files.slice(0, 40)) {
    const m = parseMdpaTs(fs.readFileSync(f, "utf8"));
    assert.deepEqual(connectedComponents(m), connectedComponentsTs(m), path.relative(root, f));
  }
});

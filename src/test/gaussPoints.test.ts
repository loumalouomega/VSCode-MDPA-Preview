import * as assert from "node:assert/strict";
import * as fs from "node:fs";
import * as os from "node:os";
import * as path from "node:path";
import test from "node:test";
import {
  computeGaussWorldCoords,
  integrationFieldMeanPerElement,
  integrationValuesForElement,
  parseGidPostResGaussPoints,
} from "../parser/gaussPoints";
import { parseMeshFile } from "../parser/meshFileParser";
import { probeIntegrationPointsAlongPath } from "../parser/pathProbe";
import type { MdpaModel } from "../parser/types";
import { BUILTIN_PROBLEMTYPES } from "../problemtype/builtins";
import { defaultCaseState } from "../problemtype/api";
import { generateCase } from "../problemtype/generate";
import { caseEvaluateQuantity, meshInfo, meshProbe } from "../mcp/tools";

function twoQuadPatchModel(): MdpaModel {
  // Element 1: [0, 1] x [0, 1], Element 2: [1, 2] x [0, 1]
  return {
    nodeCount: 6,
    nodeIds: Int32Array.from([1, 2, 3, 4, 5, 6]),
    coords: Float32Array.from([
      0, 0, 0,
      1, 0, 0,
      1, 1, 0,
      0, 1, 0,
      2, 0, 0,
      2, 1, 0,
    ]),
    blocks: [
      {
        kind: "Elements",
        name: "Quad2D4N",
        vtkCellType: 9,
        count: 2,
        stride: 4,
        entityIds: Int32Array.from([1, 2]),
        connectivity: Int32Array.from([1, 2, 3, 4, 2, 5, 6, 3]),
      },
    ],
    subModelParts: [],
    meta: [],
    fields: [],
    diagnostics: [],
    is3D: false,
    bounds: { min: [0, 0, 0], max: [2, 1, 0] },
  };
}

const FOUR_GP_QUAD_POST_RES = `GiD Post Results File 1.0
GaussPoints "Kratos_Quadrilateral_4GP" Elemtype Quadrilateral "patch"
Number Of Gauss Points: 4
Natural Coordinates: Internal
End GaussPoints

Result "VON_MISES_STRESS" "Kratos" 1.0 Scalar OnGaussPoints "Kratos_Quadrilateral_4GP"
Values
1 100.0
  100.0
  100.0
  100.0
2 300.0
  300.0
  300.0
  300.0
End Values
`;

test("parseGidPostResGaussPoints parses 4-GP quad rule and preserves discontinuous per-element means", () => {
  const model = twoQuadPatchModel();
  const fields = parseGidPostResGaussPoints(FOUR_GP_QUAD_POST_RES, model);
  assert.equal(fields.length, 1);
  const gp = fields[0];
  assert.equal(gp.variable, "VON_MISES_STRESS");
  assert.equal(gp.components, 1);
  assert.equal(gp.rule.name, "Kratos_Quadrilateral_4GP");
  assert.equal(gp.rule.elemType, "Quadrilateral");
  assert.equal(gp.rule.pointsPerElement, 4);
  assert.deepEqual(Array.from(gp.elementIds), [1, 2]);
  assert.ok(gp.coords && gp.coords.length === 2 * 4 * 3);

  // Per-element mean keeps the jump (100 vs 300) without averaging across elements.
  const mean = integrationFieldMeanPerElement(gp);
  assert.equal(mean.kind, "Elemental");
  assert.deepEqual(Array.from(mean.ids), [1, 2]);
  assert.deepEqual(Array.from(mean.values), [100, 300]);

  // Individual GP values for element 1 & element 2 (4 rows each).
  const gp1 = integrationValuesForElement(gp, 1);
  const gp2 = integrationValuesForElement(gp, 2);
  assert.equal(gp1?.length, 4);
  assert.equal(gp2?.length, 4);
  assert.deepEqual(gp1?.map((p) => p.value[0]), [100, 100, 100, 100]);
  assert.deepEqual(gp2?.map((p) => p.value[0]), [300, 300, 300, 300]);

  // Element 1 GPs lie inside [0, 1] x [0, 1].
  for (const pt of gp1!) {
    assert.ok(pt.coords && pt.coords[0] > 0 && pt.coords[0] < 1);
    assert.ok(pt.coords && pt.coords[1] > 0 && pt.coords[1] < 1);
  }
});

test("computeGaussWorldCoords maps Given natural coordinates accurately", () => {
  const model = twoQuadPatchModel();
  const coords = computeGaussWorldCoords(
    model,
    {
      name: "Custom",
      elemType: "Quadrilateral",
      pointsPerElement: 1,
      naturalDim: 2,
      naturalCoords: [0, 0],
    },
    Int32Array.from([1, 2])
  );
  assert.ok(coords);
  assert.ok(Math.abs(coords[0] - 0.5) < 1e-6);
  assert.ok(Math.abs(coords[1] - 0.5) < 1e-6);
  assert.ok(Math.abs(coords[3] - 1.5) < 1e-6);
  assert.ok(Math.abs(coords[4] - 0.5) < 1e-6);
});

test("probeIntegrationPointsAlongPath samples nearest GP without cross-element smoothing", () => {
  const model = twoQuadPatchModel();
  model.integrationFields = parseGidPostResGaussPoints(FOUR_GP_QUAD_POST_RES, model);
  const res = probeIntegrationPointsAlongPath(model, {
    points: [
      [0.2, 0.5, 0],
      [1.8, 0.5, 0],
    ],
    samples: 3,
    variable: "VON_MISES_STRESS",
  });
  assert.equal(res.reduction, "nearestGaussPoint");
  assert.equal(res.covered, 3);
  assert.equal(res.rows[0].values[0], 100);
  assert.equal(res.rows[2].values[0], 300);
});

test("structural problemtype emits gauss_point_variables_in_elements only when set", async () => {
  const rt = BUILTIN_PROBLEMTYPES.find((b) => b.decl.id === "structural")!;
  const state = defaultCaseState(rt.decl);
  const model = twoQuadPatchModel();

  const withoutGaussInElem = await generateCase(rt, model, state, "patch");
  const ppOff = JSON.parse(withoutGaussInElem.projectParameters) as {
    output_processes: { vtk_output: { Parameters: Record<string, unknown> }[] };
  };
  assert.equal("gauss_point_variables_in_elements" in ppOff.output_processes.vtk_output[0].Parameters, false);

  state.output.gaussInElements = ["CAUCHY_STRESS_TENSOR", "VON_MISES_STRESS"];
  const withGaussInElem = await generateCase(rt, model, state, "patch");
  const ppOn = JSON.parse(withGaussInElem.projectParameters) as {
    output_processes: { vtk_output: { Parameters: Record<string, unknown> }[] };
  };
  assert.deepEqual(ppOn.output_processes.vtk_output[0].Parameters.gauss_point_variables_in_elements, [
    "CAUCHY_STRESS_TENSOR",
    "VON_MISES_STRESS",
  ]);
});

test("GiD .post.msh/.post.res pair attaches integrationFields and exposes MCP mesh_info, mesh_probe, and case_evaluate_quantity", async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "gid-gp-"));
  try {
    const mshPath = path.join(dir, "patch.post.msh");
    const resPath = path.join(dir, "patch.post.res");
    const msh = `MESH "patch" dimension 3 ElemType Quadrilateral Nnode 4
Coordinates
1 0.0 0.0 0.0
2 1.0 0.0 0.0
3 1.0 1.0 0.0
4 0.0 1.0 0.0
5 2.0 0.0 0.0
6 2.0 1.0 0.0
End Coordinates
Elements
1 1 2 3 4
2 2 5 6 3
End Elements
`;
    fs.writeFileSync(mshPath, msh, "utf8");
    fs.writeFileSync(resPath, FOUR_GP_QUAD_POST_RES, "utf8");

    const parsed = await parseMeshFile(mshPath);
    assert.equal(parsed.integrationFields?.length, 1);
    assert.equal(parsed.integrationFields![0].rule.pointsPerElement, 4);

    const info = (await meshInfo({ path: mshPath })) as {
      integrationFields?: { variable: string; rule: { name: string; elemType: string; pointsPerElement: number } }[];
    };
    assert.equal(info.integrationFields?.length, 1);
    assert.equal(info.integrationFields![0].variable, "VON_MISES_STRESS");
    assert.deepEqual(info.integrationFields![0].rule, {
      name: "Kratos_Quadrilateral_4GP",
      elemType: "Quadrilateral",
      pointsPerElement: 4,
    });

    const probed = (await meshProbe({
      path: mshPath,
      points: [
        [0.25, 0.5, 0],
        [1.75, 0.5, 0],
      ],
      variable: "VON_MISES_STRESS",
      location: "integrationPoint",
      samples: 3,
    })) as { reduction?: string; rows: { values: (number | null)[] }[] };
    assert.equal(probed.reduction, "nearestGaussPoint");
    assert.equal(probed.rows[0].values[0], 100);
    assert.equal(probed.rows[2].values[0], 300);

    const evaluated = (await caseEvaluateQuantity({
      path: mshPath,
      runId: "run-1",
      field: "VON_MISES_STRESS",
      location: "integrationPoint",
      component: "scalar",
      reduction: "max",
      unit: "Pa",
    })) as { integrationPointReduction?: string; quantity: { value: number } };
    assert.equal(evaluated.integrationPointReduction, "elementMean");
    assert.equal(evaluated.quantity.value, 300);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

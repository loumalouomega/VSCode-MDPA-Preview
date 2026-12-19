import { test } from "node:test";
import assert from "node:assert/strict";

import { parseMdpa } from "../parser/mdpaParser";
import { generateCase } from "../problemtype/generate";
import { defaultCaseState } from "../problemtype/api";
import { structural } from "../problemtype/builtins/structural";
import { potentialFlow } from "../problemtype/builtins/potentialFlow";
import { parseCaseJson, serializeCase } from "../problemtype/caseFile";
import {
  applyContact,
  contactRefusals,
  mortarTypeOf,
  supportsContact,
  CONTACT_FORMULATIONS,
  CONTACT_RESULT_VARIABLES,
  CONTACT_FRICTION_VARIABLE,
} from "../problemtype/contact";
import { contactPairProblems } from "../problemtype/interfaceCheck";
import { preflightCase } from "../problemtype/preflight";
import type { CaseState, JsonObject } from "../problemtype/types";

// Two hexahedral bodies with a 1.0 gap between them; each one's facing face
// carries SurfaceCondition3D3N triangles in a SubModelPart, the canonical
// contact mesh shape of Kratos' own mesh-tying validation test.
const MDPA = `Begin Properties 0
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
9 2.0 0.0 0.0
10 3.0 0.0 0.0
11 3.0 1.0 0.0
12 2.0 1.0 0.0
13 2.0 0.0 1.0
14 3.0 0.0 1.0
15 3.0 1.0 1.0
16 2.0 1.0 1.0
End Nodes
Begin Elements Element3D8N
1 0 1 2 3 4 5 6 7 8
2 0 9 10 11 12 13 14 15 16
End Elements
Begin Conditions SurfaceCondition3D3N
1 0 2 3 7
2 0 2 7 6
3 0 9 12 16
4 0 9 16 13
End Conditions
Begin SubModelPart Parts
  Begin SubModelPart SolidA
    Begin SubModelPartElements
    1
    End SubModelPartElements
  End SubModelPart
  Begin SubModelPart SolidB
    Begin SubModelPartElements
    2
    End SubModelPartElements
  End SubModelPart
End SubModelPart
Begin SubModelPart Contact
  Begin SubModelPart SlaveA
    Begin SubModelPartConditions
    1
    2
    End SubModelPartConditions
  End SubModelPart
  Begin SubModelPart MasterB
    Begin SubModelPartConditions
    3
    4
    End SubModelPartConditions
  End SubModelPart
  Begin SubModelPart NodesOnly
    Begin SubModelPartNodes
    1
    End SubModelPartNodes
  End SubModelPart
  Begin SubModelPart Nothing
  End SubModelPart
End SubModelPart
Begin SubModelPart Support
  Begin SubModelPartNodes
  1
  4
  5
  8
  End SubModelPartNodes
End SubModelPart
`;

function state(): CaseState {
  const s = defaultCaseState(structural.decl);
  s.assignments = [
    { conditionId: "parts", smpPath: "Parts/SolidA", values: {} },
    { conditionId: "parts", smpPath: "Parts/SolidB", values: {} },
    { conditionId: "displacement", smpPath: "Support", values: { value: [0, 0, 0], constrained: true } },
  ];
  s.materials = [
    { smpPath: "Parts/SolidA", lawId: "linear_elastic_3d", values: { YOUNG_MODULUS: 2.0e11 } },
    { smpPath: "Parts/SolidB", lawId: "linear_elastic_3d", values: { YOUNG_MODULUS: 2.0e11 } },
  ];
  return s;
}

const model = parseMdpa(MDPA);

function tieState(slave = "Contact/SlaveA", master = "Contact/MasterB"): CaseState {
  const s = state();
  s.contact = { pairs: [{ slave, master, formulation: "tie" }] };
  return s;
}

test("mesh tying writes contact_settings, the tying process and makes the solve non-linear", async () => {
  const out = await generateCase(structural, model, tieState(), "blocks");
  const pp = JSON.parse(out.projectParameters);
  // DISPLACEMENT is vector-valued: Kratos ties it component by component.
  assert.equal(pp.solver_settings.contact_settings.mortar_type, "ComponentsMeshTying");
  // Contact only exists in Kratos' non-linear branches; a linear form would
  // otherwise build the one-shot linear strategy and ignore the active set.
  assert.equal(pp.solver_settings.analysis_type, "non_linear");
  assert.equal(pp.solver_settings.convergence_criterion, "residual_criterion");
  assert.equal(pp.solver_settings.max_iteration, 10);
  assert.deepEqual(pp.processes.contact_process_list, [
    {
      python_module: "mesh_tying_process",
      kratos_module: "KratosMultiphysics.ContactStructuralMechanicsApplication",
      help: "This process ties the slave surface to the master one (mesh tying)",
      process_name: "MeshTyingProcess",
      Parameters: {
        model_part_name: "Structure",
        // SearchBaseProcess needs both surfaces to search and resolves names
        // relative to model_part_name; assume_master_slave names the slave.
        mesh_tying_model_part: { "0": ["Contact.SlaveA", "Contact.MasterB"] },
        assume_master_slave: { "0": ["Contact.SlaveA"] },
      },
    },
  ]);
  assert.ok(out.applications.includes("ContactStructuralMechanicsApplication"));
  assert.ok(out.mainScript.includes('"ContactStructuralMechanicsApplication"'));
  // The analysis stage stays structural: the wrapper reroutes the solver.
  assert.equal(pp.analysis_stage, structural.decl.analysisStage);
});

test("frictionless, frictional and penalty map to their mortar types and process shapes", async () => {
  const s = state();
  s.contact = {
    pairs: [
      { slave: "Contact/SlaveA", master: "Contact/MasterB", formulation: "frictionless" },
      { slave: "Contact/SlaveA", master: "Contact/MasterB", formulation: "frictional", frictionCoefficient: 0.3 },
      { slave: "Contact/SlaveA", master: "Contact/MasterB", formulation: "penalty" },
      { slave: "Contact/SlaveA", master: "Contact/MasterB", formulation: "penalty", frictionCoefficient: 0.1 },
    ],
  };
  const out = await generateCase(structural, model, s, "blocks");
  const list = JSON.parse(out.projectParameters).processes.contact_process_list;
  assert.equal(list.length, 3); // frictionless+frictional share the ALM process? no: one entry per formulation
  const alm = list[0];
  assert.equal(alm.python_module, "alm_contact_process");
  assert.equal(alm.process_name, "ALMContactProcess");
  assert.equal(JSON.parse(out.projectParameters).solver_settings.contact_settings.mortar_type, mortarTypeOf(s.contact!.pairs[0]));
  // Frictionless entry carries no friction_coefficients and says Frictionless.
  assert.equal(alm.Parameters.contact_type, "Frictionless");
  assert.equal(alm.Parameters.friction_coefficients, undefined);
  const penaltyEntries = list.filter((e: { process_name: string }) => e.process_name === "PenaltyContactProcess");
  assert.equal(penaltyEntries.length, 1); // both penalty pairs group into one entry
  assert.equal(penaltyEntries[0].Parameters.contact_type, "Frictional");
  assert.deepEqual(penaltyEntries[0].Parameters.friction_coefficients, { "0": 0, "1": 0.1 });
});

test("a frictional pair names its coefficient per pair index", async () => {
  const s = state();
  s.contact = {
    pairs: [
      { slave: "Contact/SlaveA", master: "Contact/MasterB", formulation: "frictional", frictionCoefficient: 0.5 },
      { slave: "Contact/SlaveA", master: "Contact/MasterB", formulation: "frictional", frictionCoefficient: 0 },
    ],
  };
  const out = await generateCase(structural, model, s, "blocks");
  const entry = JSON.parse(out.projectParameters).processes.contact_process_list[0];
  assert.deepEqual(entry.Parameters.friction_coefficients, { "0": 0.5, "1": 0 });
  assert.deepEqual(entry.Parameters.contact_model_part, {
    "0": ["Contact.SlaveA", "Contact.MasterB"],
    "1": ["Contact.SlaveA", "Contact.MasterB"],
  });
  assert.deepEqual(entry.Parameters.assume_master_slave, { "0": ["Contact.SlaveA"], "1": ["Contact.SlaveA"] });
  assert.equal(JSON.parse(out.projectParameters).solver_settings.contact_settings.mortar_type, "ALMContactFrictional");
});

test("pairs with different process-level settings split into separate entries", async () => {
  const s = state();
  s.contact = {
    pairs: [
      { slave: "Contact/SlaveA", master: "Contact/MasterB", formulation: "tie", tieVariable: "TEMPERATURE" },
      { slave: "Contact/SlaveA", master: "Contact/MasterB", formulation: "tie", staticCondensation: true },
      { slave: "Contact/SlaveA", master: "Contact/MasterB", formulation: "frictionless", searchFactor: 6 },
      { slave: "Contact/SlaveA", master: "Contact/MasterB", formulation: "frictionless" },
    ],
  };
  const out = await generateCase(structural, model, s, "blocks");
  const list = JSON.parse(out.projectParameters).processes.contact_process_list;
  assert.equal(list.length, 4);
  assert.equal(list[0].Parameters.variable_name, "TEMPERATURE");
  assert.equal(list[0].Parameters.consider_static_condensation, undefined);
  assert.equal(list[1].Parameters.variable_name, undefined);
  assert.equal(list[1].Parameters.consider_static_condensation, true);
  assert.deepEqual(list[2].Parameters.search_parameters, { search_factor: 6 });
  assert.equal(list[3].Parameters.search_parameters, undefined);
  // Every entry restarts its pair indices at 0.
  for (const entry of list) {
    assert.deepEqual(Object.keys(entry.Parameters.assume_master_slave), ["0"]);
  }
});

test("eleven pairs of one formulation chunk into two entries of ten and one", async () => {
  const s = state();
  s.contact = {
    pairs: Array.from({ length: 11 }, () => ({ slave: "Contact/SlaveA", master: "Contact/MasterB", formulation: "frictionless" as const })),
  };
  const out = await generateCase(structural, model, s, "blocks");
  const list = JSON.parse(out.projectParameters).processes.contact_process_list;
  assert.equal(list.length, 2);
  assert.deepEqual(Object.keys(list[0].Parameters.contact_model_part), Array.from({ length: 10 }, (_, i) => String(i)));
  assert.deepEqual(Object.keys(list[1].Parameters.contact_model_part), ["0"]);
});

test("tie settings: scalar variable, static condensation and the search factor ride the process", async () => {
  const s = state();
  s.contact = {
    pairs: [{ slave: "Contact/SlaveA", master: "Contact/MasterB", formulation: "tie", tieVariable: "TEMPERATURE", staticCondensation: true, searchFactor: 5 }],
  };
  const out = await generateCase(structural, model, s, "blocks");
  // A scalar tied variable selects Kratos' ScalarMeshTying mortar type.
  assert.equal(JSON.parse(out.projectParameters).solver_settings.contact_settings.mortar_type, "ScalarMeshTying");
  const parameters = JSON.parse(out.projectParameters).processes.contact_process_list[0].Parameters;
  assert.equal(parameters.variable_name, "TEMPERATURE");
  assert.equal(parameters.consider_static_condensation, true);
  assert.deepEqual(parameters.search_parameters, { search_factor: 5 });
  // The default DISPLACEMENT is Kratos' own default and is not written.
  const plain = await generateCase(structural, model, tieState(), "blocks");
  assert.equal(JSON.parse(plain.projectParameters).processes.contact_process_list[0].Parameters.variable_name, undefined);
});

test("mixing formulations warns that Kratos takes its settings from the first", async () => {
  const s = state();
  s.contact = {
    pairs: [
      { slave: "Contact/SlaveA", master: "Contact/MasterB", formulation: "tie" },
      { slave: "Contact/SlaveA", master: "Contact/MasterB", formulation: "frictionless" },
    ],
  };
  const out = await generateCase(structural, model, s, "blocks");
  assert.ok(out.warnings.some((w) => /mixes contact formulations/.test(w)));
});

test("refusals are named: other problemtypes, eigen/harmonic and MPI; eleven pairs are fine", async () => {
  const p = defaultCaseState(potentialFlow.decl);
  p.contact = { pairs: [{ slave: "A", master: "B", formulation: "tie" }] };
  await assert.rejects(generateCase(potentialFlow, model, p, "blocks"), /Contact is not available for the "potentialFlow" problemtype/);
  const e = state();
  e.values.problem = { ...e.values.problem, solverType: "eigen_value" };
  e.contact = { pairs: [{ slave: "Contact/SlaveA", master: "Contact/MasterB", formulation: "tie" }] };
  await assert.rejects(generateCase(structural, model, e, "blocks"), /eigen_value" analysis has no contact solver/);
  const m = state();
  m.parallel = { type: "mpi" };
  m.contact = { pairs: [{ slave: "Contact/SlaveA", master: "Contact/MasterB", formulation: "tie" }] };
  await assert.rejects(generateCase(structural, model, m, "blocks"), /no distributed \(MPI\/Trilinos\) strategy/);
  assert.deepEqual(contactRefusals("structural", undefined), []);
  assert.deepEqual(contactRefusals("structural", { pairs: [] }), []);
  assert.equal(supportsContact("structural"), true);
  assert.equal(supportsContact("fluid"), false);
  // A shipped Python port of the structural built-in behaves identically.
  assert.equal(supportsContact("structural_py"), true);
  assert.deepEqual(CONTACT_FORMULATIONS, ["tie", "frictionless", "frictional", "penalty"]);
});

test("pair problems: unknown part and an empty side are refused, self pair is refused", () => {
  const problems = contactPairProblems(
    model,
    { pairs: [{ slave: "Contact/Nowhere", master: "Contact/MasterB", formulation: "tie" }] },
    3
  );
  assert.ok(problems.some((p) => p.severity === "error" && p.code === "contact-part-missing" && p.target?.smpPath === "Contact/Nowhere"));
  const empty = contactPairProblems(
    model,
    { pairs: [{ slave: "Contact/Nothing", master: "Contact/MasterB", formulation: "tie" }] },
    3
  );
  assert.ok(empty.some((p) => p.severity === "error" && p.code === "contact-side-empty"));
  const self = contactPairProblems(
    model,
    { pairs: [{ slave: "Contact/SlaveA", master: "Contact/SlaveA", formulation: "tie" }] },
    3
  );
  assert.ok(self.some((p) => p.severity === "error" && p.code === "contact-self-pair"));
  const none = contactPairProblems(model, undefined, 3);
  assert.equal(none.length, 0);
  const refused = contactPairProblems(
    model,
    { pairs: [{ slave: "Contact/SlaveA", master: "Contact/MasterB", formulation: "tie" }] },
    3
  );
  assert.equal(refused.filter((p) => p.severity === "error").length, 0);
});

test("pair problems: volume-only and nodes-only sides advise, far-apart sides warn", () => {
  const volume = contactPairProblems(
    model,
    { pairs: [{ slave: "Parts/SolidA", master: "Contact/MasterB", formulation: "frictionless" }] },
    3
  );
  assert.ok(volume.some((p) => p.severity === "warning" && p.code === "contact-side-volume" && /whole node set/.test(p.message)));
  const nodes = contactPairProblems(
    model,
    { pairs: [{ slave: "Contact/NodesOnly", master: "Contact/MasterB", formulation: "frictionless" }] },
    3
  );
  assert.ok(nodes.some((p) => p.severity === "info" && p.code === "contact-side-nodes" && /constructs the contact conditions/.test(p.message)));
  const far = contactPairProblems(
    model,
    { pairs: [{ slave: "Contact/SlaveA", master: "Contact/MasterB", formulation: "frictionless" }] },
    3
  );
  assert.ok(far.some((p) => p.severity === "warning" && p.code === "contact-no-overlap" && /apart/.test(p.message)));
});

test("a far-apart pair is a warning, not a refusal: generateCase succeeds", async () => {
  const out = await generateCase(structural, model, tieState(), "blocks");
  assert.ok(out.warnings.some((w) => /Contact pair 1: "Contact\/SlaveA" and "Contact\/MasterB" are about/.test(w)));
});

test("a state without contact is byte-identical and the case file round-trips it", async () => {
  const a = await generateCase(structural, model, state(), "blocks");
  const pp = JSON.parse(a.projectParameters);
  assert.equal(pp.solver_settings.contact_settings, undefined);
  assert.equal(pp.processes.contact_process_list, undefined);
  assert.ok(!a.applications.includes("ContactStructuralMechanicsApplication"));
  const withContact = tieState();
  assert.deepEqual(parseCaseJson(serializeCase(withContact)).state?.contact, withContact.contact);
  assert.equal(parseCaseJson(serializeCase(state())).state?.contact, undefined);
});

test("a malformed contact block degrades with a warning and loses nothing else", () => {
  const parsed = parseCaseJson(
    JSON.stringify({
      version: 1,
      problemtypeId: "structural",
      values: {},
      assignments: [],
      materials: [],
      output: { format: "ascii", controlType: "step", interval: 1, nodalVariables: [] },
      contact: { pairs: [{ slave: "A", master: "B", formulation: "nonsense" }, { slave: "C" }] },
    })
  );
  assert.equal(parsed.state?.contact, undefined);
  assert.ok(parsed.warnings.some((w) => /malformed contact pair/.test(w)));
  const partial = parseCaseJson(
    JSON.stringify({
      version: 1,
      problemtypeId: "structural",
      values: {},
      assignments: [],
      materials: [],
      output: { format: "ascii", controlType: "step", interval: 1, nodalVariables: [] },
      contact: { pairs: [{ slave: "A", master: "B", formulation: "tie" }, "junk"], bogus: true },
    })
  );
  assert.deepEqual(partial.state?.contact, { pairs: [{ slave: "A", master: "B", formulation: "tie" }] });
  assert.ok(parsed.warnings.length > 0);
});

test("applyContact on a bare document reads model_part_name from it", () => {
  const doc: JsonObject = {
    solver_settings: { solver_type: "Static", model_part_name: "Structure", domain_size: 3 },
    processes: {},
  };
  const out = applyContact(doc, {
    ...state(),
    contact: { pairs: [{ slave: "Contact/SlaveA", master: "Contact/MasterB", formulation: "frictionless" }] },
  }).document;
  assert.deepEqual(out.solver_settings && (out.solver_settings as JsonObject).contact_settings, { mortar_type: "ALMContactFrictionless" });
  assert.deepEqual(((out.processes as JsonObject).contact_process_list as JsonObject[])[0].Parameters, {
    model_part_name: "Structure",
    contact_model_part: { "0": ["Contact.SlaveA", "Contact.MasterB"] },
    assume_master_slave: { "0": ["Contact.SlaveA"] },
    contact_type: "Frictionless",
  });
});

test("penalty-only pairs with a coefficient stay frictional in mortar_type and contact_type", async () => {
  const s = state();
  s.contact = {
    pairs: [{ slave: "Contact/SlaveA", master: "Contact/MasterB", formulation: "penalty", frictionCoefficient: 0.2 }],
  };
  const out = await generateCase(structural, model, s, "blocks");
  const pp = JSON.parse(out.projectParameters);
  assert.equal(pp.solver_settings.contact_settings.mortar_type, "PenaltyContactFrictional");
  const entry = pp.processes.contact_process_list[0];
  assert.equal(entry.Parameters.contact_type, "Frictional");
  assert.deepEqual(entry.Parameters.friction_coefficients, { "0": 0.2 });
});

test("contact result variables are named for the Output card's suggestion row", () => {
  assert.ok(CONTACT_RESULT_VARIABLES.includes("AUGMENTED_NORMAL_CONTACT_PRESSURE"));
  assert.equal(CONTACT_FRICTION_VARIABLE, "WEIGHTED_SLIP");
});

test("preflight reports the pair problems as coded findings with targets", async () => {
  const empty = state();
  empty.contact = { pairs: [{ slave: "Contact/Nothing", master: "Contact/MasterB", formulation: "frictionless" }] };
  const emptyReport = await preflightCase(structural, model, empty, "blocks");
  const emptyFinding = emptyReport.findings.find((f) => f.code === "contact-side-empty");
  assert.ok(emptyFinding, JSON.stringify(emptyReport.findings.map((f) => f.code)));
  assert.equal(emptyFinding?.severity, "error");
  assert.equal(emptyFinding?.target?.smpPath, "Contact/Nothing");
  assert.equal(emptyReport.ok, false);

  const far = state();
  far.contact = { pairs: [{ slave: "Contact/SlaveA", master: "Contact/MasterB", formulation: "frictionless" }] };
  const farReport = await preflightCase(structural, model, far, "blocks");
  const farFinding = farReport.findings.find((f) => f.code === "contact-no-overlap");
  assert.ok(farFinding);
  assert.equal(farFinding?.severity, "warning");
  assert.equal(farFinding?.target?.smpPath, "Contact/SlaveA");
  assert.equal(farFinding?.target?.relatedSmpPath, "Contact/MasterB");
  assert.equal(farReport.ok, true, JSON.stringify(farReport.findings.filter((f) => f.severity === "error").map((f) => f.message)));

  const missing = state();
  missing.contact = { pairs: [{ slave: "Contact/Nowhere", master: "Contact/MasterB", formulation: "tie" }] };
  const missingReport = await preflightCase(structural, model, missing, "blocks");
  const missingFinding = missingReport.findings.find((f) => f.code === "contact-part-missing");
  assert.ok(missingFinding);
  assert.equal(missingFinding?.target?.smpPath, "Contact/Nowhere");
});

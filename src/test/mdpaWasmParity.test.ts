import { test } from "node:test";
import assert from "node:assert/strict";
import * as fs from "node:fs";
import * as path from "node:path";
import {
  MdpaSummaryScanner,
  parseMdpa,
  parseMdpaFile,
  parseMdpaFileTs,
  parseMdpaTs,
} from "../parser/mdpaParser";
import { writeMdpa, writeMdpaTs, withPartNodes } from "../parser/writers/mdpaWriter";
import {
  isMdpaWasmAvailable,
  parseMdpaFileWasm,
  parseMdpaWasm,
  scanMdpaBytesWasm,
  writeMdpaWasm,
} from "../parser/mdpaWasm";
import type { MdpaModel } from "../parser/types";

const REPO_ROOT = path.resolve(__dirname, "../..");

function collectMdpaFixtures(): string[] {
  const roots = [
    path.join(REPO_ROOT, "src/test/fixtures"),
    path.join(REPO_ROOT, "example/MDPA"),
  ];
  const files: string[] = [];
  const walk = (dir: string): void => {
    if (!fs.existsSync(dir)) return;
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) walk(full);
      else if (entry.name.toLowerCase().endsWith(".mdpa")) files.push(full);
    }
  };
  for (const r of roots) walk(r);
  files.sort();
  return files;
}

/**
 * Normalize an MdpaModel for strict structural comparison:
 * converts `Object.create(null)` property maps to plain objects with key-order
 * preserved so `assert.deepEqual` checks exact equality without prototype noise.
 */
function normalizeModel(m: MdpaModel): unknown {
  return {
    ...m,
    properties: m.properties?.map((p) => ({
      id: p.id,
      variableOrder: Object.keys(p.variables),
      variables: { ...p.variables },
      tables: p.tables,
    })),
  };
}

test("mdpa-core WASM module is loaded and available", () => {
  assert.equal(isMdpaWasmAvailable(), true, "mdpa-core WASM must be built and loadable");
});

test("the release workflow compiles and verifies the Rust/WASM core", () => {
  const read = (file: string) => fs.readFileSync(path.join(REPO_ROOT, file), "utf8");
  const workflow = read(".github/workflows/package.yml");
  const action = read(".github/actions/build-mdpa-core/action.yml");
  assert.match(read("crates/mdpa-core/Cargo.toml"), /^wasm-bindgen = "=[^"]+"/m, "Cargo.toml pins the wasm-bindgen version");
  assert.ok(action.includes("wasm32-unknown-unknown"), "release installs the wasm32 target");
  assert.ok(
    action.includes("crates/mdpa-core/Cargo.toml") && action.includes("wasm-bindgen/releases/download/${version}/"),
    "release installs the wasm-bindgen CLI matching Cargo.toml"
  );
  const compile = action.indexOf("npm run build:mdpa-wasm");
  const compare = action.indexOf("git diff --exit-code -- src/parser/wasm");
  assert.ok(compile >= 0 && compile < compare, "the committed core must match a fresh build");
  const build = workflow.indexOf("./.github/actions/build-mdpa-core");
  const test = workflow.indexOf("npm test");
  assert.ok(build >= 0 && test >= 0 && build < test, "release compiles the core before running tests");
  assert.ok(read(".github/workflows/ci.yml").includes("./.github/actions/build-mdpa-core"), "CI compares it on every push");
  assert.ok(
    workflow.includes("scripts/verify-mdpa-core-vsix.mjs"),
    "release verifies the packaged core artifacts"
  );
  const esbuild = fs.readFileSync(path.join(REPO_ROOT, "esbuild.js"), "utf8");
  assert.ok(!esbuild.includes("mdpa_core_bg.wasm\"))) return"), "missing core fails the build");
});

test("parseMdpa & writeMdpa parity across every committed .mdpa fixture", () => {
  const fixtures = collectMdpaFixtures();
  assert.ok(fixtures.length >= 15, `expected >= 15 fixtures, found ${fixtures.length}`);

  for (const file of fixtures) {
    const rel = path.relative(REPO_ROOT, file);
    const text = fs.readFileSync(file, "utf8");

    const tsModel = parseMdpaTs(text);
    const wasmModel = parseMdpaWasm(text);
    assert.deepEqual(
      normalizeModel(wasmModel),
      normalizeModel(tsModel),
      `${rel}: parsed MdpaModel must match TS oracle`
    );

    const tsOut = writeMdpaTs(tsModel);
    const wasmOut = writeMdpaWasm(wasmModel);
    assert.equal(wasmOut, tsOut, `${rel}: writeMdpa output must be byte-identical`);

    const tsOutWithSrc = writeMdpaTs(tsModel, { sourceText: text });
    const wasmOutWithSrc = writeMdpaWasm(wasmModel, { sourceText: text });
    assert.equal(
      wasmOutWithSrc,
      tsOutWithSrc,
      `${rel}: writeMdpa(sourceText) output must be byte-identical`
    );

    // Round-trip parity (also exercises default parseMdpa / writeMdpa entry points)
    // `writeMdpa` also completes parts that list cells but no nodes.
    const tsRound = parseMdpaTs(writeMdpaTs(withPartNodes(tsModel)));
    const wasmRound = parseMdpa(writeMdpa(wasmModel));
    assert.deepEqual(
      normalizeModel(wasmRound),
      normalizeModel(tsRound),
      `${rel}: round-trip MdpaModel must match TS oracle`
    );

    // Summary scanner parity
    const tsScanner = new MdpaSummaryScanner();
    for (const line of text.split(/\r?\n/)) tsScanner.feedLine(line);
    const tsScan = tsScanner.finish();
    const wasmScan = scanMdpaBytesWasm(Buffer.from(text, "utf8"));
    assert.deepEqual(wasmScan, tsScan, `${rel}: MdpaSummaryScanner must match TS oracle`);
  }
});

test("parseMdpaFile streaming parity across representative fixtures", async () => {
  const files = [
    path.join(REPO_ROOT, "example/MDPA/bunny_test_mesh.mdpa"),
    path.join(
      REPO_ROOT,
      "src/test/fixtures/kratos/tests/auxiliar_files_for_python_unittest/mdpa_files/test_model_part_io_read.mdpa"
    ),
    path.join(REPO_ROOT, "src/test/fixtures/applications/MetisApplication/tests/cube.mdpa"),
  ];

  for (const file of files) {
    const rel = path.relative(REPO_ROOT, file);
    const progressCalls: Array<{ bytesRead: number; totalBytes: number }> = [];
    const tsModel = await parseMdpaFileTs(file);
    const wasmModel = await parseMdpaFile(file, (_phase, bytesRead, totalBytes) => {
      progressCalls.push({ bytesRead, totalBytes });
    });
    assert.deepEqual(
      normalizeModel(wasmModel),
      normalizeModel(tsModel),
      `${rel}: streamed MdpaModel must match TS oracle`
    );
    assert.ok(progressCalls.length >= 1, `${rel}: progress callback fired`);
    const last = progressCalls[progressCalls.length - 1];
    assert.equal(last.bytesRead, last.totalBytes, `${rel}: final progress reaches 100%`);
  }
});

test("edge cases: diagnostics, Properties trap door, Constraints, ragged fields, __proto__", () => {
  const cases: { name: string; text: string }[] = [
    { name: "empty", text: "" },
    { name: "comments only", text: "// hello\n   // world\r\n" },
    {
      name: "diagnostics & unclosed blocks",
      text: [
        "1 0 0 0",
        "Begin",
        "End Something",
        "End Stray",
        "Begin UnknownBlock foo",
        "  ignored line",
        "End UnknownBlock",
        "Begin Nodes",
        "  1 0.0 0.0", // short node line
        "  2 1.0 2.0 3.0",
        "End Conditions", // mismatch
        "Begin SubModelPartNodes", // outside SubModelPart
        "  2",
        "End SubModelPartNodes",
        "Begin Nodes", // unclosed at EOF
      ].join("\n"),
    },
    {
      name: "Properties trap door, duplicate, bad id, vector/matrix, __proto__",
      text: [
        "Begin Properties",
        "  DENSITY 1000",
        "End Properties",
        "Begin Properties 1",
        "  DENSITY 3.4E-5 // scalar",
        "  IS_RESTARTED 1",
        "  COMPUTE_LUMPED_MASS_MATRIX False",
        "  __proto__ 42",
        "  CONSTITUTIVE_LAW LinearElastic3DLaw",
        "  VOLUME_ACCELERATION [3] (0.00, 0.00, -9.81)",
        "  BAD_VEC [3] (1.0, 2.0)",
        "  BROKEN_VEC [3] not_a_vec",
        "  LOCAL_INERTIA_TENSOR [3,3] ((0,0.27,0.27),(0.27,0,0.27),(0.27,0.27,0))",
        "  BAD_MAT [2,2] ((1,2,3))",
        "  Begin Table TEMPERATURE VISCOSITY",
        "    273.15 0.00179",
        "    373.15 0.00028",
        "  End Table",
        "  Begin SubModelPart MustNotLeak",
        "    Begin SubModelPartNodes",
        "      1",
        "    End SubModelPartNodes",
        "  End SubModelPart",
        "End Properties",
        "Begin Properties 1",
        "  DENSITY 9999",
        "End Properties",
      ].join("\r\n"),
    },
    {
      name: "Constraints linear, multi-master split, raw rows",
      text: [
        "Begin Nodes",
        "  1 0 0 0",
        "  2 1 0 0",
        "  3 0 1 0",
        "  4 1 1 0",
        "End Nodes",
        "Begin Constraints LinearMasterSlaveConstraint DISPLACEMENT_X",
        "  1 0.0 [1.0] 1 2",
        "  2 0.0 [0.5, 0.5] 3 1 2",
        "  bad_row_verbatim",
        "  3 0.0 [[1,0],[0,1]] 1 2",
        "End Constraints",
      ].join("\n"),
    },
    {
      name: "Fields: scalar, flag-only, vector, ragged, invalid rows",
      text: [
        "Begin Nodes",
        "  1 0.1 0.2 0.3",
        "  2 -1e-7 1e21 0",
        "End Nodes",
        "Begin NodalData BOUNDARY",
        "  1",
        "  bad_id 1 0.5",
        "  2 0 not_a_number",
        "End NodalData",
        "Begin NodalData DISPLACEMENT",
        "  1 1 [3] (0.1, -2.5, 3.14159265)",
        "  2 0 (4.0, 5.0)",
        "End NodalData",
        "Begin ElementalData STRESS",
        "  1 (100.5, -200.25, 0.000034)",
        "End ElementalData",
      ].join("\n"),
    },
  ];

  for (const c of cases) {
    const tsModel = parseMdpaTs(c.text);
    const wasmModel = parseMdpaWasm(c.text);
    assert.deepEqual(
      normalizeModel(wasmModel),
      normalizeModel(tsModel),
      `case "${c.name}": parsed model mismatch`
    );

    const tsOut = writeMdpaTs(tsModel, { sourceText: c.text });
    const wasmOut = writeMdpaWasm(wasmModel, { sourceText: c.text });
    assert.equal(wasmOut, tsOut, `case "${c.name}": writeMdpa output mismatch`);
  }
});

test("beam end releases preserve one- and two-index vectors on write", () => {
  const text = `Begin ElementalData LOCAL_AXIS_2
1 [3](0,0,-1)
End ElementalData
Begin ElementalData CONDENSED_DOF_LIST
1 [1](5)
End ElementalData
Begin ElementalData CONDENSED_DOF_LIST
2 [2](4,5)
End ElementalData
`;
  const ts = writeMdpaTs(parseMdpaTs(text));
  assert.match(ts, /1 \[3\]\(0,0,-1\)/);
  assert.match(ts, /1 \[1\]\(5\)/);
  assert.match(ts, /2 \[2\]\(4,5\)/);
  assert.deepEqual(parseMdpaTs(ts).fields.map(f => Array.from(f.values)), [[0, 0, -1], [5], [4, 5]]);
  if (isMdpaWasmAvailable()) assert.equal(writeMdpaWasm(parseMdpaWasm(text)), ts);
});

test("both parsers read 4-node shells, membranes and surfaces as quadrilaterals", () => {
  const cell = (name: string): string => `Begin Nodes\n1 0 0 0\n2 1 0 0\n3 1 1 0\n4 0 1 0\nEnd Nodes\nBegin Elements ${name}\n1 0 1 2 3 4\nEnd Elements\n`;
  for (const [name, type] of [["ShellThinElement3D4N", 9], ["MembraneElement3D4N", 9], ["SurfaceElement3D4N", 9], ["SmallDisplacementElement3D4N", 10]] as const) {
    for (const model of [parseMdpaTs(cell(name)), parseMdpaWasm(cell(name))]) assert.equal(model.blocks[0].vtkCellType, type, name);
  }
});

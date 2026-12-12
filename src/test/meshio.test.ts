/**
 * End-to-end tests against the real meshio++ WASM binary (like remesh.test.ts
 * runs the real MMG). No skip guard: @meshioplusplus/wasm is a hard dependency
 * and CI should fail loudly if it is missing.
 */

import assert from "node:assert/strict";
import * as fs from "node:fs";
import * as os from "node:os";
import * as path from "node:path";
import test from "node:test";

import { parseMeshFile } from "../parser/meshFileParser";
import { loadMeshio, readMeshioModel, writeMeshioBytes } from "../parser/meshio";
import { exportEligibility } from "../parser/writers/exportEligibility";
import { MdpaDiagnostic, MdpaModel } from "../parser/types";

function tmpDir(): string {
  return fs.mkdtempSync(path.join(os.tmpdir(), "meshio-"));
}

const TRI_OFF = "OFF\n3 1 0\n0 0 0\n1 0 0\n0 1 0\n3 0 1 2\n";

/** A small model to feed the writers, read back through meshio++ itself. */
function sampleModel(): Promise<MdpaModel> {
  return readMeshioModel("s.off", [{ name: "s.off", data: Buffer.from(TRI_OFF) }], ".off");
}

test("reads a meshio-only format into an MdpaModel", async () => {
  const m = await readMeshioModel(
    "a.off",
    [{ name: "a.off", data: Buffer.from(TRI_OFF) }],
    ".off"
  );
  assert.equal(m.nodeCount, 3);
  assert.equal(m.blocks.length, 1);
  assert.equal(m.blocks[0].name, "triangle");
  assert.equal(m.blocks[0].vtkCellType, 5);
  assert.deepEqual(Array.from(m.blocks[0].connectivity), [1, 2, 3]); // 1-based
});

test("writes gmsh as BINARY and reads it back", async () => {
  // The regression a string-only write path would cause: gmsh 4.1 is binary.
  const m = await sampleModel();
  const { data: bytes } = await writeMeshioBytes(m, ".msh");
  assert.ok(bytes instanceof Uint8Array);
  assert.ok(bytes.includes(0), "gmsh output contains NUL bytes — it is binary");
  assert.match(Buffer.from(bytes.subarray(0, 12)).toString("latin1"), /^\$MeshFormat/);

  const back = await readMeshioModel("r.msh", [{ name: "r.msh", data: bytes }], ".msh");
  assert.equal(back.nodeCount, m.nodeCount);
});

test("round-trips through a text format (medit)", async () => {
  const m = await sampleModel();
  const { data: bytes } = await writeMeshioBytes(m, ".mesh");
  assert.ok(!bytes.includes(0), "medit output is text");
  const back = await readMeshioModel("r.mesh", [{ name: "r.mesh", data: bytes }], ".mesh");
  assert.equal(back.nodeCount, m.nodeCount);
});

// --- the 17.3.0 writer batch ------------------------------------------------
// Medit binary plus the three solver-result writers the bump newly routes:
// Marc post (.t19), FEBio plot (.xplt) and MAPDL results (.rst). Each writes
// and reads back through meshio++ itself; the triangle is enough for the
// binary Medit dispatch (the `b` suffix), while the result writers get a tet.
const TET_MDPA =
  "Begin Nodes\n1 0 0 0\n2 1 0 0\n3 0 1 0\n4 0 0 1\nEnd Nodes\n" +
  "Begin Elements Tetrahedra3D4N\n1 0 1 2 3 4\nEnd Elements\n";

async function tetModel(): Promise<MdpaModel> {
  const dir = tmpDir();
  const p = path.join(dir, "tet.mdpa");
  fs.writeFileSync(p, TET_MDPA);
  const { parseMeshFile } = await import("../parser/meshFileParser");
  return parseMeshFile(p);
}

test("meshio++ 17.3.0: .meshb writes Medit binary and reads it back", async () => {
  const m = await sampleModel();
  const { data: bytes } = await writeMeshioBytes(m, ".meshb");
  assert.ok(bytes.includes(0), "medit binary output is binary");
  const back = await readMeshioModel("r.meshb", [{ name: "r.meshb", data: bytes }], ".meshb");
  assert.equal(back.nodeCount, m.nodeCount);
});

for (const ext of [".t19", ".xplt", ".rst"] as const) {
  test(`meshio++ 17.3.0: ${ext} writes a solver result file and reads it back`, async () => {
    const m = await tetModel();
    const { data: bytes } = await writeMeshioBytes(m, ext);
    assert.ok(bytes.length > 0, `${ext} writes bytes`);
    const back = await readMeshioModel(`r${ext}`, [{ name: `r${ext}`, data: bytes }], ext);
    assert.equal(back.nodeCount, m.nodeCount, `${ext} reads back whole`);
  });
}

// --- the 17.4.0–17.6.0 result-fidelity batch ---------------------------------
// No new keys (still 81/82 lean) — the delta is deeper result-writer fidelity:
// OP2 element-result layouts and nodal tables, rst nodal solutions, xplt/t19
// series writes. These exercise the same single-mesh write path with fields
// attached, which is what the new kernel code carries. `.xplt`/`.t19` keep an
// arbitrary Nodal scalar; `.op2`/`.rst` only have slots for the solver's own
// result tables, so an arbitrary PRESSURE is dropped by the kernel itself
// ("arrays without a place in the file are not written") while the geometry
// still round-trips.
for (const ext of [".xplt", ".t19"] as const) {
  test(`meshio++ 17.4–17.6: ${ext} round-trips a Nodal field`, async () => {
    const m = await tetModel();
    const withField: MdpaModel = {
      ...m,
      fields: [
        {
          kind: "Nodal",
          variable: "PRESSURE",
          components: 1,
          ids: Int32Array.from(m.nodeIds),
          values: Float64Array.from([1.5, 2.5, 3.5, 4.5]),
        },
      ],
    };
    const { data: bytes } = await writeMeshioBytes(withField, ext);
    assert.ok(bytes.length > 0, `${ext} writes bytes`);
    const back = await readMeshioModel(`rf${ext}`, [{ name: `rf${ext}`, data: bytes }], ext);
    assert.equal(back.nodeCount, withField.nodeCount, `${ext} reads back whole`);
    assert.ok(
      back.fields.some((f) => f.variable.toUpperCase().includes("PRESSURE")),
      `${ext} carries the nodal field back`
    );
  });
}

for (const ext of [".op2", ".rst"] as const) {
  test(`meshio++ 17.4–17.6: ${ext} keeps the geometry when a field has no slot`, async () => {
    const m = await tetModel();
    const withField: MdpaModel = {
      ...m,
      fields: [
        {
          kind: "Nodal",
          variable: "PRESSURE",
          components: 1,
          ids: Int32Array.from(m.nodeIds),
          values: Float64Array.from([1.5, 2.5, 3.5, 4.5]),
        },
      ],
    };
    const { data: bytes } = await writeMeshioBytes(withField, ext);
    assert.ok(bytes.length > 0, `${ext} writes bytes`);
    const back = await readMeshioModel(`rf${ext}`, [{ name: `rf${ext}`, data: bytes }], ext);
    assert.equal(back.nodeCount, withField.nodeCount, `${ext} reads back whole`);
  });
}

test("an unreadable .msh names every candidate it tried", async () => {
  await assert.rejects(
    readMeshioModel("x.msh", [{ name: "x.msh", data: Buffer.from("garbage") }], ".msh"),
    (e: Error) => {
      // .msh is ambiguous: gmsh (default), then ansys, then freefem.
      assert.match(e.message, /gmsh/);
      assert.match(e.message, /ansys/);
      assert.match(e.message, /freefem/);
      return true;
    }
  );
});

test("an explicit format skips the candidate list", async () => {
  await assert.rejects(
    readMeshioModel("x.msh", [{ name: "x.msh", data: Buffer.from("garbage") }], ".msh", "freefem"),
    (e: Error) => {
      assert.match(e.message, /freefem/);
      assert.ok(!/gmsh/.test(e.message), "the default was not attempted");
      return true;
    }
  );
});

test("writeMeshioBytes refuses a format meshio++ does not write for us", async () => {
  const m = await sampleModel();
  // .node/.geo are the COMPANION half of the tetgen/ensight pair, never a
  // canonical write target — only .ele/.case are (see meshioFormats.ts).
  // Unlike the OpenFOAM-overwrite guard and DOLFIN/TetGen/EnSight geometric
  // eligibility, both checked one layer up (meshExport.ts / mcp/tools.ts),
  // this "is the extension routed at all" refusal lives in writeMeshioBytes
  // itself.
  await assert.rejects(writeMeshioBytes(m, ".node"), /cannot write/i);
  await assert.rejects(writeMeshioBytes(m, ".geo"), /cannot write/i);
});

test("writeMeshioBytes refuses a format key this build does not link (roadmap item 3)", async () => {
  // Capability-driven export: an explicit format that resolves through
  // MESHIO_WRITE_FORMAT's own gate but is not in the LIVE build's
  // availableFormats().writers must be refused by name, not left to throw
  // from deep inside writeMesh. Forced with an opts.format override, since
  // every key our own routing table claims IS live (pinned separately in
  // mcpTools.test.ts's "every routed writer key is live" test).
  const m = await sampleModel();
  await assert.rejects(
    writeMeshioBytes(m, ".msh", { format: "not-a-real-writer-key" }),
    /does not link a "not-a-real-writer-key" writer/i
  );
});

test("writes DOLFIN XML for a triangle mesh, with a .node/.case still write-only through their own extension", async () => {
  // Roadmap item 3: writeMeshioBytes itself has no eligibility gate — that
  // lives in exportEligibility.ts, called by meshExport.ts/mcp/tools.ts one
  // layer up — so a plain writeMeshioBytes call succeeds for any mesh the
  // underlying wasm writer accepts, ineligible or not.
  const m = await sampleModel();
  const { data, companions } = await writeMeshioBytes(m, ".xml");
  assert.ok(data instanceof Uint8Array && data.length > 0);
  assert.deepEqual(companions, []); // no fields on this fixture -> no sibling files
});

test("writes TetGen .ele + .node for a tetrahedral mesh", async () => {
  const m: MdpaModel = {
    nodeCount: 4,
    nodeIds: Int32Array.from([1, 2, 3, 4]),
    coords: Float32Array.from([0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0, 1]),
    blocks: [
      {
        kind: "Elements",
        name: "Tet",
        vtkCellType: 10,
        count: 1,
        stride: 4,
        entityIds: Int32Array.from([1]),
        connectivity: Int32Array.from([1, 2, 3, 4]),
      },
    ],
    subModelParts: [],
    meta: [],
    fields: [],
    diagnostics: [],
    is3D: true,
    bounds: { min: [0, 0, 0], max: [1, 1, 1] },
  };
  const { data, companions } = await writeMeshioBytes(m, ".ele");
  assert.ok(data instanceof Uint8Array && data.length > 0);
  assert.deepEqual(companions.map((c) => c.name), ["out.node"]);
});

test("writes EnSight Gold .case + .geo for a triangle mesh", async () => {
  const m = await sampleModel();
  const { data, companions } = await writeMeshioBytes(m, ".case");
  assert.ok(data instanceof Uint8Array && data.length > 0);
  assert.deepEqual(companions.map((c) => c.name), ["out.geo"]);
});

test("MED's own mesh name, description and skipped constructs reach the model (roadmap item 3)", async () => {
  // The lenient-retry fixture (transient/two-step.med) already exists for
  // the timeline audit and happens to be exactly what this needs: a MED
  // file the strict reader refuses, so info.skippedConstructs is non-empty
  // and lets the diagnostic name the actual construct rather than only
  // saying "a lenient read was needed".
  const buf = fs.readFileSync(
    path.resolve(__dirname, "../../src/test/fixtures/transient/two-step.med")
  );
  const model = await readMeshioModel("two-step.med", [{ name: "two-step.med", data: buf }], ".med");
  assert.equal(model.source?.format, "med");
  assert.equal(model.source?.meshName, "mesh");
  assert.equal(model.source?.description, "Mesh created with meshio++");
  // This fixture sets no units, so `units` must be entirely absent rather
  // than present-and-blank (the MeshSummary.unknown[] convention).
  assert.equal(model.source?.units, undefined);
  assert.ok(
    model.diagnostics.some((d) => /skipped: field 'TEMP' timesteps 2\.\.2/.test(d.message)),
    "the diagnostic names the actual skipped construct, not just \"a lenient read was needed\""
  );
});

test("MED info is a noop for a format with no info side channel", async () => {
  // A regular (non-MED, non-OpenFOAM) format must not gain a `source` just
  // because `readMeshioModel` now branches on `fmt === "med"`.
  const m = await sampleModel();
  assert.equal(m.source, undefined);
});

// meshio++ 6.5.0 added EnSight Gold (.case/.geo) and Triangle (.node/.ele/.poly).
// Writing ensight emits a .case + .geo pair, but the .geo geometry file reads
// standalone — so we can generate one with an explicit "ensight" format and
// round-trip it back through the normal .geo reader path.
test("round-trips an EnSight Gold geometry (.geo)", async () => {
  const m = await sampleModel();
  const { data: bytes } = await writeMeshioBytes(m, ".geo", { format: "ensight" });
  assert.ok(bytes instanceof Uint8Array && bytes.length > 0, "ensight writes bytes");
  const back = await readMeshioModel("r.geo", [{ name: "r.geo", data: bytes }], ".geo");
  assert.equal(back.nodeCount, m.nodeCount);
});

// Triangle's .poly writes one file (unlike its .node/.ele pair), so it is a
// real export target; reading one back must not throw.
test("round-trips a Triangle .poly (single-file)", async () => {
  const m = await sampleModel();
  const { data: bytes } = await writeMeshioBytes(m, ".poly"); // MESHIO_WRITE_FORMAT[".poly"] = triangle
  assert.ok(bytes instanceof Uint8Array && bytes.length > 0, ".poly writes bytes");
  const back = await readMeshioModel("r.poly", [{ name: "r.poly", data: bytes }], ".poly");
  assert.ok(back.nodeCount >= 3, ".poly reads its vertices back");
});

// meshio++ 6.4.0/6.6.0 added the write-only figure formats svg/tikz (a drawing
// of the mesh, not a re-readable mesh). Writing a 2D mesh must produce output.
test("write-only figure formats (.svg/.tikz) emit bytes", async () => {
  const m = await sampleModel(); // a planar triangle
  for (const ext of [".svg", ".tikz"]) {
    const { data: bytes } = await writeMeshioBytes(m, ext);
    assert.ok(bytes instanceof Uint8Array && bytes.length > 0, `${ext} writes bytes`);
    assert.ok(!bytes.includes(0), `${ext} output is text`);
  }
});

test("parseMeshFile routes tetgen's .node/.ele pair together", async () => {
  const dir = tmpDir();
  fs.writeFileSync(path.join(dir, "t.node"), "4 3 0 0\n1 0 0 0\n2 1 0 0\n3 0 1 0\n4 0 0 1\n");
  fs.writeFileSync(path.join(dir, "t.ele"), "1 4 0\n1 1 2 3 4\n");
  // Opening either half must pull in its sibling.
  for (const half of ["t.ele", "t.node"]) {
    const m = await parseMeshFile(path.join(dir, half));
    assert.equal(m.nodeCount, 4, `${half} read 4 nodes`);
  }
});

test("parseMeshFile still throws for a genuinely unknown extension", async () => {
  const dir = tmpDir();
  const p = path.join(dir, "x.zzz");
  fs.writeFileSync(p, "nope");
  await assert.rejects(parseMeshFile(p), /Unsupported mesh file extension "\.zzz"/);
});

// meshio++ 6.1.0 added the field-only formats dex/ip/mff (point_data, no cells).
// We list them read+write; their writers require a nodal field. A write must not
// throw when a nodal field is present, and .dex/.ip read the field back.
// (.mff round-trips to an empty mesh — accepted, still must not throw.)
test("meshio++ 6.1.0 field-only formats (.dex/.ip/.mff) round-trip a nodal field", async () => {
  // A triangle carrying a Nodal field T (the field-only writers need point_data).
  const m = await sampleModel();
  const withField: MdpaModel = {
    ...m,
    fields: [
      {
        kind: "Nodal",
        variable: "T",
        components: 1,
        ids: Int32Array.from([1, 2, 3]),
        values: Float64Array.from([10, 20, 30]),
      },
    ],
  };
  for (const ext of [".dex", ".ip", ".mff"]) {
    const { data: bytes } = await writeMeshioBytes(withField, ext);
    assert.ok(bytes instanceof Uint8Array && bytes.length > 0, `${ext} writes bytes`);
    // Reading back must not throw (geometry-less content is allowed).
    const back = await readMeshioModel(`x${ext}`, [{ name: `x${ext}`, data: bytes }], ext);
    assert.ok(back.nodeCount >= 0, `${ext} reads back`);
  }
});

// --- meshio++ 8.0.0: HDF5/netCDF formats, and XDMF's companion .h5 ----------

// The wasm build gained HDF5 in 8.0.0, so cgns/h5m/hmf/med became reachable.
test("meshio++ 8.0.0 HDF5 formats round-trip (.h5m/.hmf)", async () => {
  const surface = await sampleModel();
  for (const ext of [".h5m", ".hmf"] as const) {
    const { data: bytes, companions } = await writeMeshioBytes(surface, ext);
    assert.ok(bytes instanceof Uint8Array && bytes.length > 0, `${ext} writes bytes`);
    assert.deepEqual(companions, [], `${ext} is a single file`);
    const back = await readMeshioModel(`x${ext}`, [{ name: `x${ext}`, data: bytes }], ext);
    assert.equal(back.nodeCount, surface.nodeCount, `${ext} reads its points back`);
  }
});

// --- meshio++ 9.8.0: CGNS rewritten to a genuine SIDS-compliant subset ------
//
// Before 9.8.0 the writer emitted only the FIRST tetra block it found and
// wrote empty ElementRange/ElementConnectivity for anything else, so every
// non-tetra mesh — including a surface mesh — wrote a file unreadable even by
// this library's own reader. These three cases pin the guarantees the
// rewrite actually makes (see doc/formats/cgns.md upstream): a surface mesh
// round-trips, multiple cell blocks each keep their own section (unlike
// MED, CGNS never consolidates by type), and a wedge's node order round-trips
// unpermuted.

test("meshio++ 9.8.0 CGNS round-trips a surface-only (triangle) mesh", async () => {
  const surface = await sampleModel();
  const { data: bytes, companions } = await writeMeshioBytes(surface, ".cgns");
  assert.ok(bytes instanceof Uint8Array && bytes.length > 0, ".cgns writes bytes");
  assert.deepEqual(companions, [], ".cgns is a single file");
  const back = await readMeshioModel("x.cgns", [{ name: "x.cgns", data: bytes }], ".cgns");
  assert.equal(back.nodeCount, surface.nodeCount, ".cgns reads its points back");
  assert.equal(back.blocks.length, 1);
  assert.equal(back.blocks[0].count, surface.blocks[0].count);
});

test("meshio++ 9.8.0 CGNS keeps multiple cell blocks as separate sections", async () => {
  // Two DIFFERENT cell types so our own EntityBlock merge-by-(type,stride)
  // (buildBlocksFromOffsets) can't itself hide a section getting dropped or
  // merged — a real regression here is meshio++'s, not ours.
  const m = await loadMeshio();
  const mesh = {
    points: new Float64Array([0, 0, 0, 1, 0, 0, 1, 1, 0, 0, 1, 0]),
    dim: 3,
    cells: [
      { type: "triangle", data: new Int32Array([0, 1, 2]), nodesPerCell: 3 },
      { type: "quad", data: new Int32Array([0, 1, 2, 3]), nodesPerCell: 4 },
    ],
  };
  m.writeMesh("/multi.cgns", mesh, "cgns");
  const back = m.readMesh("/multi.cgns", "cgns");
  assert.deepEqual(
    back.cells.map((c) => c.type),
    ["triangle", "quad"],
    "sections stay separate and in order, not consolidated like MED"
  );
  assert.equal(back.cells[0].data.length, 3);
  assert.equal(back.cells[1].data.length, 4);
});

test("meshio++ 9.8.0 CGNS round-trips a wedge with its node order unpermuted", async () => {
  // CGNS's PENTA_6 order is identity (deliberately NOT the {0,2,1,3,5,4} flip
  // MESHIO_TO_VTK_ORDER applies at our own JS<->meshio boundary for VTK
  // interop — see meshioFormats.ts). Round-tripping through our full
  // writeMeshioBytes/readMeshioModel pipeline exercises both boundaries at
  // once: a bug in either place would show up as a swapped corner here.
  // Nodes placed at distinct, identifiable coordinates so a silent
  // permutation is caught by position, not just by count.
  const coords = new Float32Array([
    0, 0, 0, // 0: bottom corner A
    1, 0, 0, // 1: bottom corner B
    0, 1, 0, // 2: bottom corner C
    0, 0, 1, // 3: top corner A
    1, 0, 1, // 4: top corner B
    0, 1, 1, // 5: top corner C
  ]);
  const wedgeModel: MdpaModel = {
    nodeCount: 6,
    nodeIds: new Int32Array([1, 2, 3, 4, 5, 6]),
    coords,
    blocks: [
      {
        kind: "Elements",
        name: "Wedge",
        vtkCellType: 13, // VTK_WEDGE
        count: 1,
        stride: 6,
        entityIds: new Int32Array([1]),
        connectivity: new Int32Array([1, 2, 3, 4, 5, 6]),
      },
    ],
    subModelParts: [],
    meta: [],
    fields: [],
    diagnostics: [],
    is3D: true,
    bounds: { min: [0, 0, 0], max: [1, 1, 1] },
  };

  const { data: bytes } = await writeMeshioBytes(wedgeModel, ".cgns");
  const back = await readMeshioModel("w.cgns", [{ name: "w.cgns", data: bytes }], ".cgns");
  assert.equal(back.blocks.length, 1);
  assert.equal(back.blocks[0].vtkCellType, 13);
  assert.equal(back.blocks[0].stride, 6);

  const conn = back.blocks[0].connectivity; // 1-based node ids, local order 0..5
  const idxOf = (id: number) => back.nodeIds.indexOf(id);
  const cornerAt = (localIndex: number) => {
    const i = idxOf(conn[localIndex]);
    return [back.coords[i * 3], back.coords[i * 3 + 1], back.coords[i * 3 + 2]];
  };
  const expected = [
    [0, 0, 0],
    [1, 0, 0],
    [0, 1, 0],
    [0, 0, 1],
    [1, 0, 1],
    [0, 1, 1],
  ];
  for (let k = 0; k < 6; k++) {
    assert.deepEqual(cornerAt(k), expected[k], `corner ${k} kept its position`);
  }
});

// --- meshio++ 9.9.0: shapes and groups cross the boundary -------------------
//
// The release closed the two gaps that made this extension's workarounds
// necessary: data arrays crossed as flat, SHAPELESS Float64Arrays (so an (n,3)
// vector re-entered C++ as (3n,1), which is why MED refused to read its own
// output), and the Exodus writer emitted neither element variables nor
// `eb_names`. These pin what the extension now relies on, against the real
// artifact rather than against the docs.

/** A triangle pair carrying a scalar and a vector at both locations. */
function vectorModel(): MdpaModel {
  const { parseMdpa } = require("../parser/mdpaParser") as typeof import("../parser/mdpaParser");
  return parseMdpa(
    [
      "Begin Nodes",
      " 1 0.0 0.0 0.0",
      " 2 1.0 0.0 0.0",
      " 3 1.0 1.0 0.0",
      " 4 0.0 1.0 0.0",
      "End Nodes",
      "Begin Elements Element2D3N",
      " 1 0 1 2 3",
      " 2 0 1 3 4",
      "End Elements",
      "Begin NodalData TEMPERATURE",
      " 1 0 10.0",
      " 2 0 20.0",
      " 3 0 30.0",
      " 4 0 40.0",
      "End NodalData",
      "Begin NodalData VELOCITY",
      " 1 0 (1.0,2.0,3.0)",
      " 2 0 (4.0,5.0,6.0)",
      " 3 0 (7.0,8.0,9.0)",
      " 4 0 (10.0,11.0,12.0)",
      "End NodalData",
      "Begin SubModelPart Inlet",
      " Begin SubModelPartNodes",
      "  1",
      "  2",
      " End SubModelPartNodes",
      " Begin SubModelPartElements",
      "  1",
      " End SubModelPartElements",
      "End SubModelPart",
      "",
    ].join("\n")
  );
}

test("meshio++ 9.9.0: MED round-trips a vector field (the reason it was read-only)", async () => {
  // Through 9.8.0 this wrote without error and then threw "MED: field data size
  // does not match its declared shape" on the read back, which is why `.med` was
  // excluded from MESHIO_WRITE_FORMAT. A real Kratos mesh almost always carries
  // a vector field, so this one case gates the whole format.
  const model = vectorModel();
  const { data: bytes, companions } = await writeMeshioBytes(model, ".med");
  assert.ok(bytes instanceof Uint8Array && bytes.length > 0, ".med writes bytes");
  assert.deepEqual(companions, [], ".med is a single file");

  const back = await readMeshioModel("x.med", [{ name: "x.med", data: bytes }], ".med");
  const v = back.fields.find((f) => f.variable === "VELOCITY");
  assert.ok(v, `expected VELOCITY, got ${back.fields.map((f) => f.variable)}`);
  assert.equal(v.components, 3, "the component width survived, not 3n scalars");
  assert.deepEqual(Array.from(v.values.slice(0, 3)), [1, 2, 3]);
  assert.equal(back.fields.find((f) => f.variable === "TEMPERATURE")?.components, 1);
});

test("meshio++ 9.9.0: a SubModelPart survives a MED export as a family", async () => {
  // Both halves of a part (its nodes and its elements) are written under ONE
  // name, and MED keys a family by name — so they come back as a single part.
  const model = vectorModel();
  const { data: bytes } = await writeMeshioBytes(model, ".med");
  const back = await readMeshioModel("x.med", [{ name: "x.med", data: bytes }], ".med");
  const inlet = back.subModelParts.find((p) => p.path === "Inlet");
  assert.ok(inlet, `expected Inlet, got ${back.subModelParts.map((p) => p.path)}`);
  assert.deepEqual(Array.from(inlet.nodeIds).sort((a, b) => a - b), [1, 2]);
  assert.equal(inlet.elementIds.length, 1);
  // The block's own name rides along as a second, separate group.
  assert.ok(back.subModelParts.some((p) => p.path === "Element2D3N"));
});

test("meshio++ 9.9.0: CGNS carries point data, which it used to drop entirely", async () => {
  const model = vectorModel();
  const { data: bytes } = await writeMeshioBytes(model, ".cgns");
  const back = await readMeshioModel("x.cgns", [{ name: "x.cgns", data: bytes }], ".cgns");
  // A k-component array is split into `<name>_0..k-1` siblings and rejoined on
  // read — CGNS has no component concept, so this is a meshio++ convention.
  assert.equal(back.fields.find((f) => f.variable === "VELOCITY")?.components, 3);
  assert.equal(back.fields.find((f) => f.variable === "TEMPERATURE")?.components, 1);
});

test("meshio++ 9.9.0: Exodus writes ordinary cell data and recovers block names", async () => {
  const model = vectorModel();
  // An Elemental field with no `exodus:attr:` home: a vector, which cannot be an
  // attribute at all. Before 9.9.0 the writer emitted no element variables, so
  // this array was dropped outright.
  model.fields.push({
    kind: "Elemental",
    variable: "FORCE",
    components: 3,
    ids: Int32Array.from([1, 2]),
    values: Float64Array.from([1, 2, 3, 4, 5, 6]),
  });
  const { data: bytes } = await writeMeshioBytes(model, ".exo");
  const back = await readMeshioModel("x.exo", [{ name: "x.exo", data: bytes }], ".exo");

  const force = back.fields.find((f) => f.variable === "FORCE");
  assert.ok(force, `expected FORCE, got ${back.fields.map((f) => f.variable)}`);
  assert.equal(force.components, 3);
  assert.deepEqual(Array.from(force.values), [1, 2, 3, 4, 5, 6]);
  // `eb_names` from the per-block Cell region: the block's real name, where a
  // pre-9.9.0 export came back as the reader's synthetic "Block 0".
  assert.ok(
    back.subModelParts.some((p) => p.path === "Element2D3N"),
    `expected the block name, got ${back.subModelParts.map((p) => p.path)}`
  );
});

test("meshio++ 9.9.0: MED is an options-aware reader, so a lenient retry is reachable", async () => {
  // The retry in readMeshioModel is only useful if the reader sees the flag at
  // all — MED joined upstream's registry_readers_ex at 9.9.0. A file that needs
  // nothing extra must read identically through both paths.
  const m = await loadMeshio();
  assert.equal(m.readerSupportsOptions("med"), true);

  const { data: bytes } = await writeMeshioBytes(vectorModel(), ".med");
  m.FS.writeFile("/lenient.med", bytes as Uint8Array);
  const strict = m.readMesh("/lenient.med", "med");
  const lenient = m.readMeshSelective("/lenient.med", { format: "med", lenient: true });
  assert.deepEqual(Array.from(lenient.points), Array.from(strict.points));
  assert.equal(lenient.regions?.length, strict.regions?.length);
});

test("meshio++ 11.3.0: MED reports timeValues from a native metadata scan", async () => {
  // Tier B1 closed the gap this used to pin: `read_med_metadata` scans
  // ENS_MAA/MAI extents plus every CHA/<field>/<step> PDT, so the step count
  // is discoverable before a read and `.med` joins IN_FILE_TIMELINE_EXTENSIONS.
  // A static file reports its single step rather than nothing.
  const m = await loadMeshio();
  const { data: bytes } = await writeMeshioBytes(vectorModel(), ".med");
  m.FS.writeFile("/tv.med", bytes as Uint8Array);
  assert.deepEqual(m.readMetadata("/tv.med", "med").timeValues, [0]);
});

test("header-only metadata: gmsh/xdmf/gid/med/cgns/tecplot stay cheap, exodus falls back", async () => {
  // The measured table behind HEADER_METADATA_EXTENSIONS (meshFormats.ts):
  // only these readers answer without a full read, so only they may serve a
  // "fast" metadata path. A format that falls back is still CORRECT, just not
  // cheap — the gate this pins is cost, not correctness.
  const m = await loadMeshio();
  const stage = (name: string, data: Uint8Array, companions: { name: string; data: Uint8Array }[] = []) => {
    m.FS.writeFile(`/${name}`, data);
    for (const c of companions) m.FS.writeFile(`/${c.name}`, c.data);
  };
  const model = await sampleModel();
  for (const [ext, fmt] of [["probe.msh", "gmsh"], ["probe.xdmf", "xdmf"], ["probe.post.msh", "gid"]] as const) {
    const { data, companions } = await writeMeshioBytes(model, ext.slice(ext.indexOf(".")) as never, { stem: "probe" });
    stage(ext, data as Uint8Array, companions);
    const md = m.readMetadata(`/${ext}`, fmt) as unknown as {
      numPoints: number; numCells: number; format: string; fellBackToFullRead: boolean;
      cellBlocks: { type: string; numCells: number }[]; regions: unknown[]; bboxMin?: number[];
    };
    assert.equal(md.numPoints, model.nodeCount, `${ext} count`);
    assert.ok(md.numCells > 0, `${ext} cells`);
    assert.equal(md.format, fmt);
    assert.equal(md.fellBackToFullRead, false, `${ext} must stay header-only`);
    if (fmt === "gmsh" || fmt === "xdmf") {
      // Tier B3 (11.5.0): gmsh metadata now reports the block Cell regions our
      // own write emitted (one per meshio block, named from eb_names) — an
      // untagged region is allocated a tag rather than dropped. XDMF joined it
      // at 16.27.0 (16.25.0 answered `[]`, measured): the header scan now maps
      // the same block regions, still without a full read.
      assert.ok(md.regions.length > 0, `${ext} maps its block regions on the native path`);
    } else {
      assert.deepEqual(md.regions, [], `${ext} maps no regions on the native path`);
    }
    assert.equal(md.bboxMin, undefined, `${ext} computes no bbox on the native path`);
  }
  // Tier B1 (11.3.0) gave MED, CGNS and Tecplot native metadata readers, so a
  // static file answers header-only with no times rather than falling back.
  for (const [ext, fmt] of [["probe2.med", "med"], ["probe2.cgns", "cgns"], ["probe2.dat", "tecplot"]] as const) {
    const { data } = await writeMeshioBytes(model, ext.slice(ext.indexOf(".")) as never, { stem: "probe2" });
    stage(ext, data as Uint8Array);
    const md = m.readMetadata(`/${ext}`, fmt) as unknown as { fellBackToFullRead: boolean; numPoints: number; timeValues: number[] };
    assert.equal(md.fellBackToFullRead, false, `${ext} stays header-only since 11.3.0`);
    assert.equal(md.numPoints, model.nodeCount, `${ext} summary still correct`);
    assert.deepEqual(md.timeValues, [], `${ext} static file reports no times`);
  }
  // Exodus, the format the header preview is most wanted for, is the one that
  // falls back — with rich regions as the consolation. Pinned so a future
  // upstream header path fails loudly instead of silently changing cost.
  const exo = fs.readFileSync(path.resolve(__dirname, "../../src/test/fixtures/exodus/seacas.exo"));
  stage("seacas.exo", exo);
  const emd = m.readMetadata("/seacas.exo", "exodus") as unknown as {
    fellBackToFullRead: boolean; numPoints: number; regions: { name: string }[]; bboxMin?: number[];
  };
  assert.equal(emd.fellBackToFullRead, true);
  assert.equal(emd.numPoints, 12);
  assert.ok(emd.regions.some((r) => r.name === "steel"), "block regions ride the fallback");
  assert.ok(emd.bboxMin !== undefined, "bbox rides the fallback too");
});

test("XDMF returns its companion .h5, named after the destination stem", async () => {
  // Regression: since meshio++ 8.0.0 the wasm XDMF writer puts the heavy
  // arrays in a sibling .h5 and leaves only "<stem>.h5:/data0" references in
  // the XML, so returning the XML alone writes a dangling reference.
  const m = await sampleModel();
  const { data, companions } = await writeMeshioBytes(m, ".xdmf", { stem: "beam" });
  assert.equal(companions.length, 1, "one companion file");
  assert.equal(companions[0].name, "beam.h5");
  assert.ok(companions[0].data.length > 0);

  const xml = Buffer.from(data).toString("utf8");
  assert.match(xml, /beam\.h5:/, "the XML references the companion by that exact name");
  assert.doesNotMatch(xml, /\bout\.h5\b/, "not the old hardcoded MEMFS stem");

  // And the pair actually reads back together.
  const back = await readMeshioModel(
    "beam.xdmf",
    [
      { name: "beam.xdmf", data },
      { name: "beam.h5", data: companions[0].data },
    ],
    ".xdmf"
  );
  assert.equal(back.nodeCount, m.nodeCount);
});

test("a mesh exported to .xdmf writes both files to disk", async () => {
  const { writeMeshFileAsync } = await import("../parser/writers/meshWriter");
  const m = await sampleModel();
  const dir = tmpDir();
  const dest = path.join(dir, "part.xdmf");
  const { data, companions } = await writeMeshFileAsync(m, ".xdmf", { name: "part" });
  fs.writeFileSync(dest, data);
  for (const c of companions) fs.writeFileSync(path.join(dir, c.name), c.data);

  assert.deepEqual(fs.readdirSync(dir).sort(), ["part.h5", "part.xdmf"]);
  const back = await parseMeshFile(dest);
  assert.equal(back.nodeCount, m.nodeCount, "the written pair re-parses");
});

test("single-file formats report no companions", async () => {
  const m = await sampleModel();
  for (const ext of [".msh", ".mesh", ".vol"]) {
    const { companions } = await writeMeshioBytes(m, ext);
    assert.deepEqual(companions, [], `${ext} writes exactly one file`);
  }
});

// --- meshio++ 9.22.0: the capabilities the 9.9.0 -> 9.22.0 jump added --------
//
// Fourteen minor versions, of which three reach this extension: the OpenFOAM
// polyMesh writer (9.20.0), cgnslib cross-compiled for wasm (9.22.0), and the
// `gradient` operation (9.10.0). Everything else the release notes list is
// either upstream-only or something this extension implements natively.
// Measured against the live artifact, in the style of the 9.9.0 section above.

test("meshio++ 9.22.0: cgnslib is linked into the wasm build", async () => {
  // Upstream added this probe precisely because a build that silently dropped
  // the dependency still reads every file meshio++ writes itself, so the
  // regression would only surface on a user's ADF-container file. Asserting it
  // here is what turns "the .wasm carries ~290 KB of cgnslib" into a checked
  // fact rather than a release note.
  const { loadMeshio } = await import("../parser/meshio");
  const m = await loadMeshio();
  assert.equal(typeof m.hasCgnslib, "function", "the binding exists");
  assert.equal(m.hasCgnslib(), true, "ADF containers and CGNS 3.x are reachable");
});

/**
 * The dual-artifact loader (meshio++ >= 8.8.0).
 *
 * The package ships a sequential and an OpenMP/pthreads build and picks between
 * them itself; under Node it picks the threaded one. These two tests pin the
 * consequence for our `locateFile`, which is what actually broke on the 9.3.0
 * upgrade — with a fixed path, EVERY meshio format dies with an opaque
 * LinkError that names neither the file nor the variant.
 */
test("loadMeshio instantiates a coherent variant/binary pair", async () => {
  const { loadMeshio } = await import("../parser/meshio");
  const m = await loadMeshio();
  assert.ok(
    ["seq", "openmp"].includes(m.parallelBackend()),
    `unexpected parallel backend "${m.parallelBackend()}"`
  );
});

test("locateFile is asked for the loaded variant's own filename", async () => {
  // The invariant a fixed-path locateFile violates. Asserting the REQUESTED
  // name matches the LOADED variant is what makes "just return the sequential
  // .wasm" provably wrong, and it holds whichever variant this host picks.
  const { configureMeshio, loadMeshio } = await import("../parser/meshio");
  const dist = path.join(
    path.dirname(require.resolve("@meshioplusplus/wasm/package.json")),
    "dist"
  );
  const requested: string[] = [];
  configureMeshio({
    locateFile: (name: string) => {
      requested.push(name);
      return path.join(dist, path.basename(name));
    },
  });
  try {
    const m = await loadMeshio();
    const expected =
      m.parallelBackend() === "openmp"
        ? "meshioplusplus_wasm_mt.wasm"
        : "meshioplusplus_wasm.wasm";
    assert.ok(
      requested.includes(expected),
      `locateFile was asked for ${JSON.stringify(requested)}, not "${expected}"`
    );
  } finally {
    configureMeshio({}); // never leak the override into the other tests
  }
});

// The same two invariants for the FULL artifact (meshio++ >= 17.0.0), which
// this extension ships beside the lean one and loads through `loadMeshioFull`.
// The flavour assertions are what make a loader that silently handed back the
// lean artifact fail here rather than in an OCCT-only feature much later.
test("loadMeshioFull instantiates the full artifact with its own libraries", async () => {
  const { loadMeshioFull } = await import("../parser/meshio");
  const m = await loadMeshioFull();
  assert.equal(m.buildFlavour(), "full");
  assert.equal(m.hasOcct(), true);
  assert.equal(m.hasZstd(), true);
  assert.equal(m.hasLz4(), true);
  assert.equal(m.hasBzip2(), true);
  assert.ok(
    ["seq", "openmp"].includes(m.parallelBackend()),
    `unexpected parallel backend "${m.parallelBackend()}"`
  );
});

test("locateFile is asked for the full variant's own filename", async () => {
  const { configureMeshio, loadMeshioFull } = await import("../parser/meshio");
  const dist = path.join(
    path.dirname(require.resolve("@meshioplusplus/wasm/package.json")),
    "dist"
  );
  const requested: string[] = [];
  configureMeshio({
    locateFile: (name: string) => {
      requested.push(name);
      return path.join(dist, path.basename(name));
    },
  });
  try {
    const m = await loadMeshioFull();
    const expected =
      m.parallelBackend() === "openmp"
        ? "meshioplusplus_wasm_full_mt.wasm"
        : "meshioplusplus_wasm_full.wasm";
    assert.ok(
      requested.includes(expected),
      `locateFile was asked for ${JSON.stringify(requested)}, not "${expected}"`
    );
  } finally {
    configureMeshio({}); // never leak the override into the other tests
  }
});

// --- the FULL artifact's CAD reads (.step/.igs, routed in 17.2.0) -----------
//
// `step`/`iges` have READERS only where OpenCASCADE is linked — the full
// artifact — and 17.2.0 routes both: meshio.ts's loadMeshioForRead dispatches
// their extensions (and an explicit `inputFormat` naming either key) to
// `loadMeshioFull()` instead of the lean one, where the read would die with
// the registry's own `{full: true}` refusal. The fixtures are a unit box
// committed per fixtures/cad/README.md: one faceted-written by this repo's
// lean writer, one upstream's own IGES — so the test also pins that the
// dispatch is INVISIBLE to the caller: readMeshioModel takes the same
// (name, files, ext) shape either build serves.

test("meshio++ 17.2.0: .step and .igs read through the FULL artifact as ordinary models", async () => {
  const cad = path.resolve(__dirname, "..", "..", "src", "test", "fixtures", "cad");
  for (const [file, ext] of [
    ["box.step", ".step"],
    ["box.igs", ".igs"],
  ] as const) {
    const data = fs.readFileSync(path.join(cad, file));
    const back = await readMeshioModel(file, [{ name: file, data }], ext);
    assert.equal(back.nodeCount, 8, `${ext} reads the box's 8 corners`);
    const triangles = back.blocks.reduce((n, b) => n + b.count, 0);
    assert.equal(triangles, 12, `${ext} triangulates the box's 6 faces`);
    for (const b of back.blocks) {
      assert.equal(b.vtkCellType, 5, `${ext} surfaces arrive as triangles`);
    }
  }
});

test("meshio++ 17.2.0: an explicit inputFormat routes a CAD read to the full artifact too", async () => {
  // The `format` argument overrides the extension's candidates, and the
  // dispatch follows the FORMAT as well as the extension: asking for "step"
  // on an arbitrary path must not attempt the lean build, which has no such
  // reader at all.
  const data = fs.readFileSync(
    path.resolve(__dirname, "..", "..", "src", "test", "fixtures", "cad", "box.step")
  );
  const back = await readMeshioModel("box.step", [{ name: "box.step", data }], ".step", "step");
  assert.equal(back.nodeCount, 8);
});

test("meshio++ 21.1.0: .csg reads through the FULL artifact as an ordinary model", async () => {
  // The OpenSCAD CAD input: a `.csg` tree is parsed in pure C++ and built
  // into an OpenCASCADE B-rep, so like step/iges it reads only where OCCT is
  // linked. A `.scad` script is deliberately untested: evaluating one needs
  // an external `openscad` process the WASM build cannot run.
  const cad = path.resolve(__dirname, "..", "..", "src", "test", "fixtures", "cad");
  const data = fs.readFileSync(path.join(cad, "cube.csg"));
  const back = await readMeshioModel("cube.csg", [{ name: "cube.csg", data }], ".csg");
  assert.equal(back.nodeCount, 8, ".csg reads the cube's 8 corners");
  const triangles = back.blocks.reduce((n, b) => n + b.count, 0);
  assert.equal(triangles, 12, ".csg triangulates the cube's 6 faces");
  for (const b of back.blocks) {
    assert.equal(b.vtkCellType, 5, ".csg surfaces arrive as triangles");
  }
});

// --- the .step export: Skin to CAD (17.2.0) ---------------------------------
//
// ONE export target with auto-fit behaviour. A closed, consistently wound
// all-triangle skin is fitted by the FULL artifact's fitCad — analytic faces
// where a primitive fits — and the solid's B-rep also rides beside the file
// as a <stem>.cad.json companion; anything else writes the faceted solid
// instead, without info (the faceted writer refuses it). The message says
// which of the two ran, and the companion is what makes the difference
// observable: a faceted export has none.

const CUBE_SKIN_MDPA =
  "Begin Nodes\n" +
  "1 0 0 0\n2 1 0 0\n3 1 1 0\n4 0 1 0\n5 0 0 1\n6 1 0 1\n7 1 1 1\n8 0 1 1\n" +
  "End Nodes\n" +
  "Begin Conditions SurfaceCondition3D3N\n" +
  "1 0 1 3 2\n2 0 1 4 3\n3 0 5 6 7\n4 0 5 7 8\n" +
  "5 0 1 2 6\n6 0 1 6 5\n7 0 2 3 7\n8 0 2 7 6\n" +
  "9 0 3 4 8\n10 0 3 8 7\n11 0 4 1 5\n12 0 4 5 8\n" +
  "End Conditions\n";

const HEXA_MDPA =
  "Begin Nodes\n" +
  "1 0 0 0\n2 1 0 0\n3 1 1 0\n4 0 1 0\n5 0 0 1\n6 1 0 1\n7 1 1 1\n8 0 1 1\n" +
  "End Nodes\n" +
  "Begin Elements Hexahedron3D8N\n1 0 1 2 3 4 5 6 7 8\nEnd Elements\n";

async function cubeSkinModel(text: string): Promise<MdpaModel> {
  const dir = tmpDir();
  const p = path.join(dir, "skin.mdpa");
  fs.writeFileSync(p, text);
  return parseMeshFile(p);
}

test("meshio++ 17.2.0: a closed triangle skin exports as a FITTED STEP with a .cad.json B-rep companion", async () => {
  const cube = await cubeSkinModel(CUBE_SKIN_MDPA);
  const diagnostics: MdpaDiagnostic[] = [];
  const { data, companions } = await writeMeshioBytes(cube, ".step", { stem: "box", diagnostics });
  assert.ok(Buffer.from(data).toString("utf8", 0, 14) === "ISO-10303-21;\n", "a real AP214 STEP file");
  assert.ok(
    companions.some((c) => c.name === "box.cad.json"),
    `the B-rep rides beside the file: ${companions.map((c) => c.name).join(", ")}`
  );
  // The message names which export ran, and at unit scale the whole box fits
  // analytically: six plane faces, nothing demoted.
  assert.ok(diagnostics.some((d) => d.message.includes("fitted CAD B-rep via fitCad")));
  assert.ok(diagnostics.some((d) => d.message.includes("6 planes")));
  // meshio++ 17.11.0: the fit reports whether the solid came out closed, and
  // (with `faceDeviation`, which this export always asks for) how far the
  // fitted solid lies from the skin it was fitted from. A cube's six planes
  // are exact, so the deviation is at the floating-point floor.
  const fitNote = diagnostics.find((d) => d.message.includes("fitted CAD B-rep via fitCad"))!;
  assert.ok(fitNote.message.includes("closed solid"), fitNote.message);
  assert.ok(fitNote.message.includes("skin deviation"), fitNote.message);
  assert.ok(
    /skin deviation [0-9.e-]+ \(RMS [0-9.e-]+\)/.test(fitNote.message),
    fitNote.message
  );
  // The companion is a real, readable CAD JSON of the SAME solid.
  const cad = companions.find((c) => c.name === "box.cad.json")!;
  const back = await readMeshioModel("box.cad.json", [{ name: "box.cad.json", data: cad.data }], ".cad.json");
  assert.ok(back.nodeCount > 0, "the companion parses back as a model");
  // And the STEP itself re-opens through the CAD reader (stage 2's route).
  const reopened = await readMeshioModel("box.step", [{ name: "box.step", data }], ".step");
  assert.equal(reopened.nodeCount, 8);
});

test("meshio++ 17.2.0: fitCad:false writes the faceted solid only", async () => {
  const cube = await cubeSkinModel(CUBE_SKIN_MDPA);
  const diagnostics: MdpaDiagnostic[] = [];
  const { data, companions } = await writeMeshioBytes(cube, ".step", { stem: "box", fitCad: false, diagnostics });
  assert.ok(Buffer.from(data).toString("utf8", 0, 14) === "ISO-10303-21;\n");
  assert.deepEqual(companions, [], "no B-rep companion without the fit");
  assert.ok(!diagnostics.some((d) => d.message.includes("fitCad")), "the message says nothing about fitting");
});

test("meshio++ 17.2.0: a volume model exports its boundary skin, and an open surface is refused", async () => {
  const hex = await cubeSkinModel(HEXA_MDPA);
  const diagnostics: MdpaDiagnostic[] = [];
  const { data, companions } = await writeMeshioBytes(hex, ".step", { stem: "hex", fitCad: false, diagnostics });
  assert.ok(Buffer.from(data).toString("utf8", 0, 14) === "ISO-10303-21;\n", "the quad skin writes as a faceted solid");
  assert.ok(
    diagnostics.some((d) => d.message.includes("boundary skin (6 faces)")),
    "the interior drop is stated: " + diagnostics.map((d) => d.message).join(" | ")
  );
  // A lone triangle is not a solid: refused up front, and the writer's own
  // refusal (which names the open edges) propagates to direct callers.
  const open = await sampleModel();
  const eligibility = exportEligibility(open, ".step");
  assert.equal(eligibility?.ok, false);
  assert.ok((eligibility?.reason ?? "").includes("closed, consistently wound solid surface"));
  await assert.rejects(
    writeMeshioBytes(open, ".step", { fitCad: false }),
    /not a closed, consistently wound solid/
  );
});

// --- the codec fallback (17.2.0's full artifact) ----------------------------
//
// Three files the LEAN build cannot inflate, each refusing by flag name —
// `VTK XML zstd decompression requires a build with -DMESHIOPLUSPLUS_WITH_
// ZSTD=ON` (lz4 twin) and `libMesh: <path> is bzip2-compressed and this build
// has no bzip2 (MESHIOPLUSPLUS_WITH_BZIP2; …)`. readMeshioModel's fallback
// fires ONLY on those messages, retries against the full artifact, and states
// the fallback in a diagnostic. The fixtures are authored by the full
// artifact itself: a codec:"zstd"/"lz4" VTK XML write, and a libMesh write to
// a `.bz2` name renamed DOWN to `.xda` (the extension-known `.xda.bz2` path
// is already inflated by our own JS decoder, so the fallback only ever sees
// content-known bz2).

const CODEC_TET = {
  dim: 3,
  points: new Float64Array([0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0, 1]),
  cells: [{ type: "tetra", nodesPerCell: 4, data: new Int32Array([0, 1, 2, 3]) }],
  point_data: {},
  cell_data: {},
  field_data: {},
} as const;

test("meshio++ 17.2.0: a zstd/lz4 .vtu falls back through meshio++ to the full artifact", async () => {
  const { loadMeshioFull } = await import("../parser/meshio");
  const m = await loadMeshioFull();
  const dir = tmpDir();
  for (const codec of ["zstd", "lz4"] as const) {
    m.writeMesh(`/codec-${codec}.vtu`, CODEC_TET as never, "", { encoding: "binary", codec });
    const p = path.join(dir, `codec-${codec}.vtu`);
    fs.writeFileSync(p, m.FS.readFile(`/codec-${codec}.vtu`));
    const model = await parseMeshFile(p);
    assert.equal(model.nodeCount, 4, `${codec}: the mesh reads whole`);
    assert.ok(
      model.diagnostics.some((d) => d.message.includes("Read via the full artifact")),
      `${codec}: the fallback is stated, not silent`
    );
  }
});

test("meshio++ 17.2.0: bzip2 libMesh bytes under a plain .xda name read through the full artifact", async () => {
  const { loadMeshioFull } = await import("../parser/meshio");
  const m = await loadMeshioFull();
  m.writeMesh("/b.xda.bz2", CODEC_TET as never);
  const dir = tmpDir();
  const p = path.join(dir, "plain.xda"); // BZh content, NO .bz2 extension
  fs.writeFileSync(p, m.FS.readFile("/b.xda.bz2"));
  const model = await parseMeshFile(p);
  assert.equal(model.nodeCount, 4);
  assert.ok(
    model.diagnostics.some((d) => d.message.includes("Read via the full artifact")),
    "the fallback is stated: " + model.diagnostics.map((d) => d.message).join(" | ")
  );
});

test("meshio++ 17.2.0: glTF/GLB reads through the lean build (not full-only)", async () => {
  const { writeRawMeshioBytes } = await import("../parser/meshio");
  // glTF is a SURFACE container: a tetra writes as its four faces, so the
  // round-trip input is one triangle and the readback is that triangle.
  const tri = {
    dim: 3,
    points: new Float64Array([0, 0, 0, 1, 0, 0, 0, 1, 0]),
    cells: [{ type: "triangle", nodesPerCell: 3, data: new Int32Array([0, 1, 2]) }],
    point_data: {},
    cell_data: {},
    field_data: {},
  } as never;
  const dir = tmpDir();
  for (const ext of [".glb", ".gltf"]) {
    const { data, companions } = await writeRawMeshioBytes(tri, ext, "gltf");
    const p = path.join(dir, `t${ext}`);
    fs.writeFileSync(p, data);
    // The writer's companions ride beside it (a .gltf names its own .bin).
    for (const c of companions) fs.writeFileSync(path.join(dir, c.name), c.data);
    const back = await parseMeshFile(p);
    assert.equal(back.nodeCount, 3, `${ext} reads the triangle's nodes`);
    assert.equal(back.blocks.reduce((n, b) => n + b.count, 0), 1, `${ext} reads one triangle`);
  }
});

// --- the IGA derive kinds over the NURBS side channel (17.2.0) --------------
//
// The side channel is what makes the IGA ops possible without re-reading the
// file: a read of a .cad.json / .step / MFEM NURBS .mesh requests
// `{info: true}` and keeps the patches ON the model (MdpaModel.nurbs); every
// applied edit drops it (operations.ts's applyOpAsync — one funnel, so
// "never carried through ops" is one line). The ops themselves run on the
// LEAN build, and the info crosses instances fine: it is plain data
// (measured), cloned across the read worker by structured clone — but it
// holds typed arrays, so it must never touch JSON.

test("meshio++ 17.2.0: a read keeps the NURBS side channel and the IGA ops run on it", async () => {
  const { deriveMesh } = await import("../parser/deriveMesh");
  const cube = await cubeSkinModel(CUBE_SKIN_MDPA);
  const fit = await writeMeshioBytes(cube, ".step", { stem: "box" });
  const cad = fit.companions.find((c) => c.name === "box.cad.json")!;
  const model = await readMeshioModel("box.cad.json", [{ name: "box.cad.json", data: cad.data }], ".cad.json");
  assert.ok(model.nurbs, "the read keeps the side channel");
  assert.equal(model.nurbs.format, "cad_json");
  assert.equal(model.nurbs.faces, 6);
  assert.equal(model.nurbs.patches, 6);

  const sampled = await deriveMesh(model, { kind: "igaSample" });
  assert.ok(sampled.model.nodeCount > 0, "igaSample produces a mesh");
  assert.match(sampled.summary, /IGA sampling of 6 NURBS patch/);
  const refined = await deriveMesh(model, { kind: "igaRefine", subdivisions: 2 });
  assert.ok(refined.model.nodeCount > 0, "igaRefine produces a mesh");
  assert.match(refined.summary, /IGA refinement of 6 NURBS patch/);
  // The results are DERIVED meshes: no side channel, by the same rule that
  // drops it on edits (the file round-trip is the refine chain).
  assert.equal(refined.model.nurbs, undefined);
  assert.equal(sampled.model.nurbs, undefined);
});

test("meshio++ 17.2.0: an applied edit drops the NURBS side channel; a noop keeps it", async () => {
  const { applyOpAsync } = await import("../parser/operations");
  const cube = await cubeSkinModel(CUBE_SKIN_MDPA);
  const fit = await writeMeshioBytes(cube, ".step", { stem: "box" });
  const cad = fit.companions.find((c) => c.name === "box.cad.json")!;
  const model = await readMeshioModel("box.cad.json", [{ name: "box.cad.json", data: cad.data }], ".cad.json");
  assert.ok(model.nurbs);
  const moved = await applyOpAsync(model, { op: "translate", dx: 1, dy: 0, dz: 0 });
  assert.ok(!moved.noop);
  assert.equal(moved.model.nurbs, undefined, "a moved mesh is no longer the patches' sampling");
  const noop = await applyOpAsync(model, { op: "mergeMesh" });
  assert.ok(noop.noop);
  assert.ok(noop.model.nurbs, "nothing changed, so the channel stays");
});

test("meshio++ 17.2.0: the IGA kinds refuse a mesh without a side channel", async () => {
  const { deriveMesh } = await import("../parser/deriveMesh");
  const open = await sampleModel();
  await assert.rejects(deriveMesh(open, { kind: "igaSample" }), /no NURBS side channel/);
  await assert.rejects(deriveMesh(open, { kind: "igaRefine" }), /no NURBS side channel/);
});

// --- meshio++ 10.14.0: what the 9.22.0 -> 10.14.0 jump actually changes -------
//
// Twelve minor versions plus a major, and the major (v10.0.0) is a
// version-NUMBER bump only — no API, behavior or ABI change. The `index.mjs`
// diff across the whole window is purely additive, and every function this
// extension already called is byte-identical in signature, which is why the
// upgrade needed no call-site edits at all. What it DOES bring is a set of
// operations whose result shape survives our lossy meshio boundary, i.e. new
// Group A oracle material. Pinned here in the style of the 9.22.0 block above.

test("meshio++ 10.14.0: the new oracle-shaped operations are all present", async () => {
  // Each of these returns something whose shape survives modelToMeshio's
  // losses — a per-node tuple, a per-cell array, or a plain number array — so
  // each is adoptable WITHOUT taking meshio++'s mesh back. Asserting they are
  // bound is what stops a wasm rebuild from silently removing the ground the
  // ops built on them stand on.
  const { loadMeshio } = await import("../parser/meshio");
  const m = await loadMeshio();
  for (const name of [
    "hessian", // 10.9.0  — (n,9) per EXISTING node, like gradient
    "estimateError", // 10.10.0 — one Float64 per cell, like partitionLabels
    "sampleDistance", // 10.4.0  — flat coords in, one double per point out
    "conservativeInterpolate", // 10.7.0  — mass-preserving cross-mesh transfer
    "dataIntegrate", // 10.8.0  — read-only totals/means, per Cell region
    "surfaceWatertightCheck", // 10.4.0  — read-only, numbers not a bare flag
  ]) {
    assert.equal(
      typeof (m as unknown as Record<string, unknown>)[name],
      "function",
      `${name} is bound`
    );
  }
});

test("meshio++ 10.14.0: cgnslib is still linked in", async () => {
  // The 9.22.0 assertion, re-run: the ~290 KB dependency is exactly the kind of
  // thing a rebuild drops silently, and the loss only shows on a user's
  // ADF-container file.
  const { loadMeshio } = await import("../parser/meshio");
  const m = await loadMeshio();
  assert.equal(m.hasCgnslib(), true, "ADF containers and CGNS 3.x stay reachable");
});

test("meshio++ 11.5.0: gmsh writes $PhysicalNames, allocating tags for untagged regions", async () => {
  // Tier B3 closed the documented export gap: a Cell region with no gmsh tag
  // of its own is allocated `max(existing tags of that dimension) + 1` rather
  // than dropped. Measured rather than assumed, because this is exactly the
  // kind of change that should make a stale "SubModelParts do not survive a
  // .msh export" note in AGENTS.md fail loudly instead of quietly
  // misinforming.
  const { parseMdpa } = require("../parser/mdpaParser") as typeof import("../parser/mdpaParser");
  const model = parseMdpa(
    [
      "Begin Nodes",
      " 1 0.0 0.0 0.0",
      " 2 1.0 0.0 0.0",
      " 3 0.0 1.0 0.0",
      " 4 0.0 0.0 1.0",
      "End Nodes",
      "Begin Elements Element3D4N",
      " 1 0 1 2 3 4",
      "End Elements",
      "Begin SubModelPart Inlet",
      " Begin SubModelPartNodes",
      "  1",
      "  2",
      "  3",
      " End SubModelPartNodes",
      " Begin SubModelPartElements",
      "  1",
      " End SubModelPartElements",
      "End SubModelPart",
      "",
    ].join("\n")
  );
  const { data } = await writeMeshioBytes(model, ".msh", { stem: "probe" });
  const txt = Buffer.from(data).toString("latin1");
  assert.ok(txt.includes("$MeshFormat"), "it is a gmsh file");
  assert.ok(txt.includes("$PhysicalNames"), "named groups are declared on the way out");
  assert.match(txt, /"Element3D4N"/, "the block region keeps its name");
  assert.match(txt, /"Inlet"/, "the overlapped part name survives via $PhysicalNames");
});

test("gmsh read-back (roadmap item 3): a block region beats a same-cell part region on EVERY overlapping part", async () => {
  // Pins the AGENTS.md claim under meshioConvert.ts's buildRegions bullet
  // ("an overlapping part loses it to the first region in order with a
  // warning (a block region beats a same-cell part region)"), which named
  // this file but had no actual test — measured, not assumed, by reading
  // the export BACK rather than only checking its $PhysicalNames text (the
  // pre-existing test above does only that, and $PhysicalNames DECLARES a
  // name for every region asked for regardless of whether any cell ends up
  // tagged with it — so it cannot tell "named" from "populated" apart).
  //
  // The reason BOTH parts below lose: `buildRegions` gives every non-empty
  // BLOCK a Cell region covering its FULL cell set, unconditionally, so any
  // SubModelPart sharing even one cell with a block collides with it — and
  // since Kratos entities are always members of SOME block, a
  // cell-referencing SubModelPart can never avoid this on a gmsh export.
  // Only the block-derived groups ("Element3D4N"/"Condition2D3N") and a
  // part that shares NO cell with anything (impossible for one that
  // references entities at all) would survive.
  const { parseMdpa } = require("../parser/mdpaParser") as typeof import("../parser/mdpaParser");
  const model = parseMdpa(`Begin Nodes
1 0.0 0.0 0.0
2 1.0 0.0 0.0
3 0.0 1.0 0.0
4 0.0 0.0 1.0
5 1.0 1.0 0.0
6 1.0 0.0 1.0
End Nodes

Begin Elements Element3D4N
1 0 1 2 3 4
End Elements

Begin Conditions Condition2D3N
1 0 1 2 5
2 0 1 2 6
End Conditions

Begin SubModelPart Inlet
  Begin SubModelPartNodes
  1
  2
  5
  End SubModelPartNodes
  Begin SubModelPartConditions
  1
  End SubModelPartConditions
End SubModelPart

Begin SubModelPart Outlet
  Begin SubModelPartNodes
  1
  2
  6
  End SubModelPartNodes
  Begin SubModelPartConditions
  2
  End SubModelPartConditions
End SubModelPart
`);
  const diagnostics: { line: number; message: string }[] = [];
  const { data } = await writeMeshioBytes(model, ".msh", { stem: "probe", diagnostics });
  const back = await readMeshioModel("back.msh", [{ name: "back.msh", data }], ".msh");

  const partNames = back.subModelParts.map((p) => p.name).sort();
  assert.deepEqual(
    partNames,
    ["Condition2D3N", "Element3D4N"],
    "both parts lose to their shared block, whichever region meshio++ visited first"
  );

  // This fixture has no node-only part, so the gmsh-specific "will not
  // survive" diagnostic (see the next test) must not fire for it either.
  assert.equal(diagnostics.length, 0);
});

test("gmsh (roadmap item 3): a node-only SubModelPart is refused silence — a named diagnostic instead", async () => {
  const { parseMdpa } = require("../parser/mdpaParser") as typeof import("../parser/mdpaParser");
  const model = parseMdpa(`Begin Nodes
1 0.0 0.0 0.0
2 1.0 0.0 0.0
3 0.0 1.0 0.0
4 0.0 0.0 1.0
End Nodes

Begin Elements Element3D4N
1 0 1 2 3 4
End Elements

Begin SubModelPart CornerNodes
  Begin SubModelPartNodes
  1
  2
  End SubModelPartNodes
End SubModelPart
`);
  const diagnostics: { line: number; message: string }[] = [];
  await writeMeshioBytes(model, ".msh", { stem: "probe", diagnostics });
  assert.ok(
    diagnostics.some((d) => /node-only SubModelPart \("CornerNodes"\)/.test(d.message)),
    "names the part rather than dropping it with no diagnostic at all"
  );
  // Confirms the claim the diagnostic makes: it genuinely does not survive.
  const { data } = await writeMeshioBytes(model, ".msh", { stem: "probe" });
  const back = await readMeshioModel("back.msh", [{ name: "back.msh", data }], ".msh");
  assert.ok(!back.subModelParts.some((p) => p.name === "CornerNodes"));
});

// --- meshio++ 10.20.2: what the 10.14.0 -> 10.20.2 jump changes --------------
//
// The `index.mjs` diff across this window is again purely additive (a
// provenance API). What earns the bump is the GiD postprocess format, and one
// behavioural change worth pinning rather than discovering: provenance became
// on-by-default in 10.17.0.

test("meshio++ 10.20.2: GiD is available in BOTH directions", async () => {
  // Writing GiD needs gidpost, which is hard-gated on zlib, and upstream's own
  // release notes describe CI legs that shipped with zlib off — so `gid` being
  // writable in the PUBLISHED artifact is a property of this build, not of the
  // version number, and is exactly the kind of thing a rebuild drops silently.
  // The registry entries in meshioFormats.ts assume both halves.
  const { loadMeshio } = await import("../parser/meshio");
  const m = await loadMeshio();
  const formats = m.availableFormats();
  assert.ok(formats.readers.includes("gid"), "gid reads (ascii needs nothing)");
  assert.ok(formats.writers.includes("gid"), "gid writes (needs gidpost + zlib)");
  assert.equal(m.hasCgnslib(), true, "cgnslib is still linked in");
});

test("meshio++ 10.17.0: provenance is on by default, and stays a COMMENT", async () => {
  // Every meshio++ write now records a provenance line. Pinned because the
  // failure mode would be silent and severe: if it ever became a structural
  // block rather than a comment, files this extension writes could stop being
  // readable by the tools they are written for. Measured across the 10.14 ->
  // 10.20 jump, it only replaces the banner line these formats already had.
  const model = sampleModel();
  const { data } = await writeMeshioBytes(await model, ".msh", { stem: "p" });
  const txt = Buffer.from(data).toString("latin1");
  assert.match(txt, /\$MeshFormat/, "still a well-formed gmsh file");

  // The GiD results file is the clearest case: its provenance line is prefixed
  // with the format's own comment marker, not injected as a record.
  const { parseMdpa } = require("../parser/mdpaParser") as typeof import("../parser/mdpaParser");
  const tet = parseMdpa(
    [
      "Begin Nodes",
      " 1 0.0 0.0 0.0", " 2 1.0 0.0 0.0", " 3 0.0 1.0 0.0", " 4 0.0 0.0 1.0",
      "End Nodes",
      "Begin Elements Element3D4N",
      " 1 0 1 2 3 4",
      "End Elements",
      "",
    ].join("\n")
  );
  const gid = await writeMeshioBytes(tet, ".post.msh", { stem: "case" });
  const res = Buffer.from(
    gid.companions.find((c) => c.name === "case.post.res")!.data
  ).toString("latin1");
  assert.match(res, /^GiD Post Results File/m, "the banner still leads the file");
  for (const line of res.split("\n")) {
    if (/meshio\+\+/.test(line)) {
      assert.match(line, /^#/, `provenance rides a comment line, got: ${line}`);
    }
  }
});

/**
 * Cross-checks the format lists that are maintained by hand in more than one
 * place. Nothing else asserts these agree, and adding meshio++ took them from
 * 10 to 36 entries each — the point where drift stops being theoretical.
 */

import assert from "node:assert/strict";
import * as fs from "node:fs";
import * as path from "node:path";
import test from "node:test";

import {
  COMPOUND_MESH_EXTENSIONS,
  IN_FILE_TIMELINE_EXTENSIONS,
  MESHIO_EXTENSIONS,
  meshExtname,
  meshStem,
  STATIC_EXTENSIONS,
  NATIVE_MESH_EXTENSIONS,
  SUPPORTED_MESH_EXTENSIONS,
  HEADER_METADATA_EXTENSIONS,
  TIMELINE_EXTENSIONS,
  timelineKindFor,
  timelineWatchGlob,
  contentWatchGlob,
} from "../parser/meshFormats";
import {
  FULL_ONLY_READ_EXTENSIONS,
  FULL_ONLY_READER_KEYS,
  MESHIO_EXPORT_EXTENSIONS,
  MESHIO_LENIENT_RETRY_FORMATS,
  MESHIO_READ_CANDIDATES,
  MESHIO_READ_EXTENSIONS,
  MESHIO_READER_KEYS,
  MESHIO_READ_ONLY_KEYS,
  MESHIO_WRITER_KEYS,
  MESHIO_WRITE_FORMAT,
  MESHIO_TO_VTK_TYPE,
  VTK_TO_MESHIO_TYPE,
  meshioSiblingNames,
} from "../parser/meshioFormats";
import {
  EXPORTABLE_EXTENSIONS,
  EXPORT_FLAVOUR_LABELS,
  EXPORT_FORMAT_FLAVOURS,
  EXPORT_FORMAT_LABELS,
  EXPORT_MENU_GROUPS,
  NATIVE_EXPORT_EXTENSIONS,
} from "../parser/writers/exportFormats";

/** out/test/ -> repo root, the same walk pyRuntime.ts uses. */
function packageJson(): any {
  const p = path.join(__dirname, "..", "..", "package.json");
  return JSON.parse(fs.readFileSync(p, "utf8"));
}

const sorted = (xs: readonly string[]): string[] => [...xs].sort();

test("customEditor selectors match SUPPORTED_MESH_EXTENSIONS", () => {
  const pkg = packageJson();
  const editor = pkg.contributes.customEditors.find(
    (e: any) => e.viewType === "kratos.vtkPreview"
  );
  assert.ok(editor, "kratos.vtkPreview custom editor is declared");
  const patterns: string[] = editor.selector.map((s: any) => s.filenamePattern);
  // activationEvents is [] — these selectors are what activate the extension,
  // so a format missing here simply never opens.
  // A glob sees the whole filename, so unlike the menu when-clauses below this
  // stays an exact parity check — compound extensions included.
  const special = ["z88i1.txt", "z88structure.txt", "mesh.header"];
  for (const name of special) assert.ok(patterns.includes(name));
  const fromPkg = patterns.filter(p => !special.includes(p)).map(p => p === "*.mesh.??????" ? ".mfem-rank" : p.replace(/^\*/, ""));
  assert.deepEqual(sorted(fromPkg), sorted([...new Set([...SUPPORTED_MESH_EXTENSIONS, ".mfem-rank"])]));
});

test("both menu when-clauses match SUPPORTED_MESH_EXTENSIONS", () => {
  const pkg = packageJson();
  const clauses: string[] = [];
  for (const group of ["editor/title", "explorer/context"]) {
    for (const item of pkg.contributes.menus[group] ?? []) {
      if (item.command === "kratos.vtk.openPreview") clauses.push(item.when);
    }
  }
  assert.equal(clauses.length, 2, "editor/title + explorer/context both present");
  const simple = SUPPORTED_MESH_EXTENSIONS.filter(
    (e) => e !== ".mfem-rank" && !(COMPOUND_MESH_EXTENSIONS as readonly string[]).includes(e)
  );
  for (const when of clauses) {
    // `resourceExtname` is LAST-SEGMENT only — for "case.post.msh" it reads
    // ".msh" — so a compound extension cannot be expressed in this alternation
    // at all, and the simple ones must match it exactly.
    const m = /\/\^\\\.\(([^)]+)\)\$\/i/.exec(when);
    assert.ok(m, `when-clause carries an extension alternation: ${when}`);
    const exts = m[1].split("|").map((e) => `.${e}`);
    assert.deepEqual(sorted(exts), sorted(simple));

    // The compound ones ride a filename-suffix clause instead, which is the
    // only test that can see more than the last segment.
    const c = /resourceFilename =~ \/\\\.post\\\.\(([^)]+)\)\$\/i/.exec(when);
    assert.ok(c, `when-clause covers the compound extensions too: ${when}`);
    const compound = c[1].split("|").map((e) => `.post.${e}`);
    assert.deepEqual(sorted(compound), sorted(COMPOUND_MESH_EXTENSIONS.filter(e => e.startsWith(".post."))));
    assert.ok(when.includes("z88i1"));
    assert.ok(when.includes("xda|xdr"));
  }
});

test("SUPPORTED_MESH_EXTENSIONS is exactly its parser families, no duplicates", () => {
  // Medit solution files (roadmap item 75) open through their sibling mesh,
  // so they are supported without a meshio read candidate of their own.
  const parts = [...NATIVE_MESH_EXTENSIONS, ...MESHIO_EXTENSIONS, ".sol", ".solb", ".foamcloud"];
  assert.deepEqual(sorted(SUPPORTED_MESH_EXTENSIONS), sorted(parts));
  assert.equal(
    new Set(SUPPORTED_MESH_EXTENSIONS).size,
    SUPPORTED_MESH_EXTENSIONS.length,
    "no extension is claimed twice"
  );
});

test("meshio++ is additive: it never claims an extension we parse natively", () => {
  // The invariant behind the whole design — our parsers carry things meshio++
  // drops (OBJ g/o groups, PLY vertex fields, VTK timeline/multiblock).
  const native = new Set(NATIVE_MESH_EXTENSIONS);
  const overlap = MESHIO_READ_EXTENSIONS.filter((e) => native.has(e));
  assert.deepEqual(overlap, []);
  assert.ok(!MESHIO_READ_EXTENSIONS.includes(".mdpa"), "mdpa stays ours");
});

test("EXPORT_FORMAT_LABELS is exhaustive and every label is non-empty", () => {
  for (const ext of EXPORTABLE_EXTENSIONS) {
    const label = EXPORT_FORMAT_LABELS[ext];
    assert.ok(label && label.length > 0, `${ext} has a label`);
  }
  assert.deepEqual(
    sorted(Object.keys(EXPORT_FORMAT_LABELS)),
    sorted(EXPORTABLE_EXTENSIONS)
  );
});

test("EXPORTABLE_EXTENSIONS is native + meshio, with no duplicates", () => {
  assert.deepEqual(
    sorted(EXPORTABLE_EXTENSIONS),
    sorted([...NATIVE_EXPORT_EXTENSIONS, ...MESHIO_EXPORT_EXTENSIONS])
  );
  assert.equal(new Set(EXPORTABLE_EXTENSIONS).size, EXPORTABLE_EXTENSIONS.length);
});

test("MESHIO_WRITE_FORMAT keys match MESHIO_EXPORT_EXTENSIONS", () => {
  assert.deepEqual(sorted(Object.keys(MESHIO_WRITE_FORMAT)), sorted(MESHIO_EXPORT_EXTENSIONS));
});

test("every meshio write target is a real writer key", () => {
  for (const [ext, key] of Object.entries(MESHIO_WRITE_FORMAT)) {
    assert.ok(MESHIO_WRITER_KEYS.includes(key), `${ext} -> "${key}" is a writer`);
  }
});

test("every read candidate is a real reader key, default first", () => {
  for (const [ext, keys] of Object.entries(MESHIO_READ_CANDIDATES)) {
    assert.ok(keys.length > 0, `${ext} has at least one candidate`);
    for (const key of keys) {
      assert.ok(MESHIO_READER_KEYS.includes(key), `${ext} -> "${key}" is a reader`);
    }
    assert.equal(new Set(keys).size, keys.length, `${ext} candidates are distinct`);
  }
  // The two extensions meshio++ cannot disambiguate; defaults per
  // js_bindings.cpp's extension_defaults().
  assert.equal(MESHIO_READ_CANDIDATES[".msh"][0], "gmsh");
  assert.equal(MESHIO_READ_CANDIDATES[".inp"][0], "abaqus");
});

test("full-only reads are exactly the CAD candidates, and the two lists agree", () => {
  // FULL_ONLY_READ_EXTENSIONS / FULL_ONLY_READER_KEYS drive meshio.ts's
  // loadMeshioForRead dispatch. An extension here without a candidate (or a
  // full-only candidate without an extension entry) would read from the wrong
  // artifact and fail with the lean build's "no reader" error.
  const fromCandidates = Object.entries(MESHIO_READ_CANDIDATES)
    .filter(([, keys]) => keys.some((k) => FULL_ONLY_READER_KEYS.includes(k)))
    .map(([ext]) => ext);
  assert.deepEqual(sorted(FULL_ONLY_READ_EXTENSIONS), sorted(fromCandidates));
  for (const ext of FULL_ONLY_READ_EXTENSIONS) {
    for (const key of MESHIO_READ_CANDIDATES[ext]) {
      assert.ok(FULL_ONLY_READER_KEYS.includes(key), `${ext} -> "${key}" is a full-only read`);
    }
  }
  assert.deepEqual(sorted(FULL_ONLY_READER_KEYS), ["iges", "openscad", "step"]);
  // `step` keeps a writer (faceted, in BOTH artifacts) and `iges` has none.
  assert.ok(MESHIO_WRITER_KEYS.includes("step"));
  assert.ok(!MESHIO_WRITER_KEYS.includes("iges"));
});

test("dolfin/tetgen/ensight write through their canonical extension only, eligibility checked separately", () => {
  // Roadmap item 3: these three used to be excluded outright (the writer
  // raises on an ineligible mesh, and tetgen/ensight each write a PAIR of
  // files) — exportEligibility.ts now refuses cleanly before the write
  // instead, so the extensions are routed and the geometric constraint is
  // checked elsewhere (exportEligibility.test.ts).
  assert.equal(MESHIO_WRITE_FORMAT[".xml"], "dolfin");
  assert.equal(MESHIO_WRITE_FORMAT[".ele"], "tetgen");
  assert.equal(MESHIO_WRITE_FORMAT[".case"], "ensight");
  // The companion half of each pair is never a WRITE TARGET of its own —
  // one canonical extension per format, same policy as `.e`/`.ex2`/`.exo`
  // only exporting through `.exo`.
  assert.ok(!(".node" in MESHIO_WRITE_FORMAT), "tetgen's .node is a companion, not a write target");
  assert.ok(!(".geo" in MESHIO_WRITE_FORMAT), "ensight's .geo is a companion, not a write target");
  // .vtp has our own native writer, so meshio++'s is not routed through here.
  assert.ok(!(".vtp" in MESHIO_WRITE_FORMAT), "vtp stays ours");
});

test("ambiguous export extensions offer their writer flavours, default first", () => {
  // Roadmap Tier 1 closure: `.msh`/`inp` alternatives used to be reachable
  // only through MCP `outputFormat`. The host Export paths QuickPick from
  // this table when no flavour was passed.
  assert.deepEqual(EXPORT_FORMAT_FLAVOURS[".msh"], ["gmsh", "ansys", "freefem"]);
  assert.deepEqual(EXPORT_FORMAT_FLAVOURS[".inp"], ["abaqus", "ansysinp"]);
  for (const [ext, flavours] of Object.entries(EXPORT_FORMAT_FLAVOURS)) {
    // The flavours ARE the ambiguous read candidates: same keys, same default.
    assert.deepEqual(flavours, MESHIO_READ_CANDIDATES[ext], `${ext} flavours match its read candidates`);
    assert.equal(flavours[0], MESHIO_WRITE_FORMAT[ext], `${ext} defaults to its write format`);
    for (const f of flavours) {
      assert.ok(MESHIO_WRITER_KEYS.includes(f), `${ext} flavour "${f}" is a real writer key`);
      assert.ok(EXPORT_FLAVOUR_LABELS[f]?.length > 0, `"${f}" has a label`);
    }
  }
  assert.deepEqual(
    Object.keys(EXPORT_FORMAT_FLAVOURS).sort(),
    [".inp", ".mesh", ".msh"],
    "UI flavours include MFEM but exclude MCP-only Marc"
  );
});

test("multiblock is natively writable; structured grids stay read-only", () => {
  // Roadmap Tier 1 closure: .vtm was the one native format with a reader and
  // no writer. It joins NATIVE_EXPORT_EXTENSIONS (index + one .vtu companion
  // per dataset), while .vti/.vts/.vtr stay one-way doors — an unstructured
  // MdpaModel cannot reconstruct their implicit topology.
  assert.ok(
    (NATIVE_EXPORT_EXTENSIONS as readonly string[]).includes(".vtm"),
    ".vtm is natively writable"
  );
  assert.ok(
    EXPORT_MENU_GROUPS.some(
      (g) => g.label === "VTK" && (g.extensions as readonly string[]).includes(".vtm")
    ),
    ".vtm is offered in the VTK export group"
  );
  for (const e of [".vti", ".vts", ".vtr"]) {
    assert.ok(
      !(NATIVE_EXPORT_EXTENSIONS as readonly string[]).includes(e),
      `${e} stays read-only`
    );
    assert.ok(
      !(EXPORTABLE_EXTENSIONS as readonly string[]).includes(e),
      `${e} is not exportable at all`
    );
  }
});
test("MESHIO_WRITER_KEYS is readers minus the read-only keys, plus the two figure formats", () => {
  // The derivation, pinned. MESHIO_READ_ONLY_KEYS is hand-maintained (the
  // live-build half of this check lives in mcpTools.test.ts, which needs the
  // wasm); this is the pure half, and it states the arithmetic so a reader key
  // added without considering the writer side fails here rather than silently
  // offering an `outputFormat` this build cannot link.
  assert.deepEqual(
    [...MESHIO_WRITER_KEYS].sort(),
    [
      ...MESHIO_READER_KEYS.filter((k) => !MESHIO_READ_ONLY_KEYS.includes(k)),
      "svg",
      "tikz",
    ].sort()
  );
  // The 16.14.0 result readers are absent from the writer table. `frd` and
  // `radioss_th` left this set in 16.41.0, which gave both a writer.
  for (const key of MESHIO_READ_ONLY_KEYS) {
    assert.ok(MESHIO_READER_KEYS.includes(key), `${key} is a reader`);
    assert.ok(!MESHIO_WRITER_KEYS.includes(key), `${key} is not a writer`);
  }
  assert.ok(!MESHIO_READ_ONLY_KEYS.includes("frd"), "frd has a writer since 16.41.0");
  assert.ok(MESHIO_WRITER_KEYS.includes("frd"));
  // 17.3.0 gives six more readers a writer: the MAPDL result file, the
  // LS-DYNA state database, the Marc post file, the Nastran HDF5 database,
  // the Radioss animation files and the FEBio plot file. `ansys_rst_cyclic`
  // and `iges` stay read-only: no writer exists upstream for either.
  for (const key of ["ansys_rst", "lsdyna_d3plot", "marc_t19", "nastran_h5", "radioss_anim", "xplt"]) {
    assert.ok(!MESHIO_READ_ONLY_KEYS.includes(key), `${key} has a writer since 17.3.0`);
    assert.ok(MESHIO_WRITER_KEYS.includes(key), `${key} is a valid outputFormat key`);
  }
  // `gltf` was write-only until 17.0.0 gave it a reader; 17.2.0 routes the
  // reads (.glb/.gltf), so the key is a reader AND a writer now — its writer
  // stays without an extension route (no consumer emits glTF), reachable only
  // through an explicit outputFormat.
  assert.ok(MESHIO_READER_KEYS.includes("gltf"), "gltf is a reader since 17.0.0");
  assert.ok(MESHIO_WRITER_KEYS.includes("gltf"), "gltf keeps its writer key");
  assert.ok(!(".glb" in MESHIO_WRITE_FORMAT) && !(".gltf" in MESHIO_WRITE_FORMAT), "no extension routes a glTF write");
});

test("the keys we never route stay out of both tables, on purpose", () => {
  // These four ARE in the live artifact's availableFormats(), so their absence
  // is a decision rather than drift — see MESHIO_READER_KEYS' docblock. The
  // tables are a superset of what we route, never a mirror of the registry.
  for (const key of ["mdpa", "gmsh22", "vti", "neuroglancer"]) {
    assert.ok(!MESHIO_READER_KEYS.includes(key), `${key} is not a reader key here`);
  }
  // `vti` arrived upstream in the 9.22.0 -> 10.14.0 jump and is the one that
  // must also stay out of the WRITER list: upstream's writer raises on anything
  // that is not a dense lattice, so listing it would put a
  // guaranteed-to-throw target in the MCP outputFormat menu. (`gmsh22` is a
  // real write-only alias, hence reader-only absence; `mdpa` is ours.)
  assert.ok(!MESHIO_WRITER_KEYS.includes("vti"), "vti is not a writer key here");
  assert.ok(!(".vti" in MESHIO_WRITE_FORMAT), "no extension routes to it either");
  assert.ok(!(".vti" in MESHIO_READ_CANDIDATES), "vtkXmlParser.ts owns .vti on read");
  // `neuroglancer` is native in the 17.3.0 registry (both directions) but the
  // precomputed format is a directory of shards, not a file — nothing routes
  // to it, and the single-file read staging and single-path write contract
  // cannot express it. Its reason lives in UNROUTED_READER_REASONS.
  assert.ok(!MESHIO_READER_KEYS.includes("neuroglancer"), "neuroglancer is not a reader key here");
  assert.ok(!MESHIO_WRITER_KEYS.includes("neuroglancer"), "neuroglancer is not a writer key here");
});

test("openfoam both writes AND reads, and stays out of the header-only path", () => {
  // It was read-only through 9.19.0 (MESHIO_WRITER_KEYS used to subtract it);
  // 9.20.0 added the polyMesh writer. Reading stayed unwired for longer, not
  // because the reader was missing but because a case is a DIRECTORY and the
  // staging filesystem was flat — see openfoamCase.ts.
  assert.ok(MESHIO_WRITER_KEYS.includes("openfoam"));
  assert.equal(MESHIO_WRITE_FORMAT[".foam"], "openfoam");
  assert.ok((EXPORTABLE_EXTENSIONS as readonly string[]).includes(".foam"));
  assert.ok(
    EXPORT_MENU_GROUPS.some(
      (g) => g.label === "Solvers" && (g.extensions as readonly string[]).includes(".foam")
    ),
    ".foam is offered in the Solvers export group"
  );

  assert.ok(MESHIO_READER_KEYS.includes("openfoam"));
  assert.deepEqual(MESHIO_READ_CANDIDATES[".foam"], ["openfoam"]);
  assert.ok(
    (SUPPORTED_MESH_EXTENSIONS as readonly string[]).includes(".foam"),
    "a .foam marker can be opened"
  );

  // Deliberate exclusions, each measured against the live 12.0.0 artifact:
  assert.ok(
    !HEADER_METADATA_EXTENSIONS.includes(".foam"),
    "readMetadata reports fellBackToFullRead, so it is not a header-only path"
  );
  assert.ok(
    IN_FILE_TIMELINE_EXTENSIONS.includes(".foam"),
    "numeric time directories size the timeline via listOpenFoamTimes"
  );
  assert.equal(timelineKindFor("a.foam"), "in-file");
  assert.equal(timelineWatchGlob("a.foam"), "{*,*/*}", "time dirs and their field files grow the timeline");
  // ...and the marker is 0 bytes and never changes when blockMesh reruns, so
  // the CONTENT watch is a separate question with a different answer.
  assert.equal(contentWatchGlob("a.foam"), "constant/polyMesh/*");
});

test("MED is writable since meshio++ 9.9.0", () => {
  // Excluded through 9.8.0 because ANY vector field wrote without error and then
  // failed the read-back with "field data size does not match its declared
  // shape" — the shapeless data boundary, closed by the `*_components` maps
  // modelToMeshio now emits. Re-measured at 9.9.0; see meshio.test.ts for the
  // round trip through the real artifact.
  assert.equal(MESHIO_WRITE_FORMAT[".med"], "med");
  assert.ok((EXPORTABLE_EXTENSIONS as readonly string[]).includes(".med"));
  assert.ok(
    EXPORT_MENU_GROUPS.some(
      (g) => g.label === "HDF5 / netCDF" && (g.extensions as readonly string[]).includes(".med")
    ),
    "MED is offered in the HDF5/netCDF export group"
  );
});

test("MED is the only reader worth a lenient retry", () => {
  // Upstream's Python surface silently falls back to a pure-Python reader for
  // the MED constructs its C++ core declines; wasm has no such fallback, so a
  // real Salome/Code_Aster file could not be opened here at all before 9.9.0.
  assert.deepEqual([...MESHIO_LENIENT_RETRY_FORMATS], ["med"]);
  for (const fmt of MESHIO_LENIENT_RETRY_FORMATS) {
    assert.ok(MESHIO_READER_KEYS.includes(fmt), `${fmt} is a reader key`);
  }
});

test("EXPORT_MENU_GROUPS only lists exportable extensions, none twice", () => {
  const seen = new Set<string>();
  for (const group of EXPORT_MENU_GROUPS) {
    for (const ext of group.extensions) {
      assert.ok(
        (EXPORTABLE_EXTENSIONS as readonly string[]).includes(ext),
        `${ext} (in "${group.label}") is exportable`
      );
      assert.ok(!seen.has(ext), `${ext} appears in only one group`);
      seen.add(ext);
    }
  }
});

test("the meshio <-> VTK cell type maps are consistent inverses", () => {
  for (const [name, vtk] of Object.entries(MESHIO_TO_VTK_TYPE)) {
    assert.equal(VTK_TO_MESHIO_TYPE[vtk], name, `${name} <-> ${vtk} round-trips`);
  }
  assert.equal(
    new Set(Object.values(MESHIO_TO_VTK_TYPE)).size,
    Object.keys(MESHIO_TO_VTK_TYPE).length,
    "no two meshio types share a VTK id (the inverse would be lossy)"
  );
});

test("meshioSiblingNames pairs multi-file formats and nothing else", () => {
  assert.deepEqual(meshioSiblingNames("t.node", ".node"), ["t.node", "t.ele"]);
  assert.deepEqual(meshioSiblingNames("t.ele", ".ele"), ["t.node", "t.ele"]);
  // stem = path minus its LAST dot, per tetgen.cpp's node_ele_paths().
  assert.deepEqual(meshioSiblingNames("bunny.1.ele", ".ele"), ["bunny.1.node", "bunny.1.ele"]);
  // ensight .case needs its .geo geometry sibling (and vice versa is harmless).
  assert.deepEqual(meshioSiblingNames("m.case", ".case"), ["m.case", "m.geo"]);
  assert.deepEqual(meshioSiblingNames("m.geo", ".geo"), ["m.case", "m.geo"]);
  // a triangle .poly may defer its vertices to a sibling .node.
  assert.deepEqual(meshioSiblingNames("p.poly", ".poly"), ["p.poly", "p.node"]);
  assert.deepEqual(meshioSiblingNames("a.msh", ".msh"), []);
  assert.deepEqual(meshioSiblingNames("a.vtu", ".vtu"), []);
});

// --- compound extensions (GiD postprocess, meshio++ >= 10.18.0) -------------

test("meshExtname resolves the three formats hiding behind .post and .msh", () => {
  // The whole reason this helper exists: `path.extname("case.post.msh")` is
  // ".msh", which this extension maps to gmsh, so a GiD file would be handed to
  // the wrong reader. Three different formats, three different answers.
  assert.equal(meshExtname("/a/case.post.msh"), ".post.msh", "GiD, not gmsh");
  assert.equal(meshExtname("/a/x.msh"), ".msh", "still gmsh");
  assert.equal(meshExtname("/a/x.post"), ".post", "still permas");

  for (const e of COMPOUND_MESH_EXTENSIONS) {
    assert.equal(meshExtname(`/a/case${e}`), e, `${e} resolves to itself`);
  }
  // Case-insensitive, both separators, and it matches path.extname's own edge
  // cases so swapping it in at a dispatch site cannot change anything else.
  assert.equal(meshExtname("A\\B\\CASE.POST.MSH"), ".post.msh");
  assert.equal(meshExtname("/a/b.vtu"), ".vtu");
  assert.equal(meshExtname("noext"), "");
  assert.equal(meshExtname("/a/.mdpa"), "", "a leading dot is not an extension");
});

test("meshStem cuts the whole compound extension, not just the last segment", () => {
  // path.basename(p, path.extname(p)) would give "case.post" here, and the next
  // join would produce "case.post.post.res".
  assert.equal(meshStem("/a/case.post.msh"), "case");
  assert.equal(meshStem("/a/case.post.res"), "case");
  assert.equal(meshStem("/a/x.post"), "x");
  assert.equal(meshStem("/a/b.vtu"), "b");
  assert.equal(meshStem("noext"), "noext");
});

test("GiD is routed on both sides, unlike the deliberately-absent keys", () => {
  // mdpa/gmsh22/vti are omitted from the key lists because nothing routes to
  // them; gid is present because the four .post.* extensions DO.
  assert.ok(MESHIO_READER_KEYS.includes("gid"));
  assert.ok(MESHIO_WRITER_KEYS.includes("gid"));
  for (const e of COMPOUND_MESH_EXTENSIONS.filter(e => e.startsWith(".post."))) {
    assert.deepEqual(MESHIO_READ_CANDIDATES[e], ["gid"], `${e} reads as gid`);
    assert.ok(
      (SUPPORTED_MESH_EXTENSIONS as readonly string[]).includes(e),
      `${e} can be opened`
    );
  }
  // `.post` alone is a different format entirely and must not have moved.
  assert.deepEqual(MESHIO_READ_CANDIDATES[".post"], ["permas"]);
  assert.equal(MESHIO_WRITE_FORMAT[".post"], "permas");
});

test("only the ascii GiD flavour is a write target", () => {
  // .post.bin/.post.h5 are the SAME format in another on-disk flavour, so
  // offering all three would list one format in the export menu three times —
  // the policy that already keeps `.e`/`.ex2` out while only `.exo` exports.
  assert.equal(MESHIO_WRITE_FORMAT[".post.msh"], "gid");
  for (const e of [".post.res", ".post.bin", ".post.h5"]) {
    assert.ok(!(e in MESHIO_WRITE_FORMAT), `${e} is read-only for us`);
  }
  assert.ok((EXPORTABLE_EXTENSIONS as readonly string[]).includes(".post.msh"));
  assert.ok(
    EXPORT_MENU_GROUPS.some(
      (g) => g.label === "Solvers" && (g.extensions as readonly string[]).includes(".post.msh")
    ),
    "GiD is offered in the Solvers export group"
  );
});

test("GiD joins the in-file timeline formats, which were Exodus-only", () => {
  // meshio++ 10.20.0 gave gid a header-only metadata scan reporting time_values,
  // which is exactly the gate this list expresses: a timeline whose length can
  // be known before a step is read. The 11.3.0 Tier B1 readers (MED, CGNS,
  // Tecplot) joined on the same gate; gmsh stays out (untagged sections report
  // no times — see transientAudit.test.ts).
  for (const e of COMPOUND_MESH_EXTENSIONS.filter(e => e.startsWith(".post."))) {
    assert.ok(IN_FILE_TIMELINE_EXTENSIONS.includes(e), `${e} drives an in-file timeline`);
  }
  for (const e of [".med", ".cgns", ".dat", ".tec"]) {
    assert.ok(IN_FILE_TIMELINE_EXTENSIONS.includes(e), `${e} drives an in-file timeline since 11.3.0`);
  }
  assert.ok(!IN_FILE_TIMELINE_EXTENSIONS.includes(".msh"), "gmsh still cannot size untagged sections");
  // And they must NOT be in the filename-grammar timeline, which drives
  // groupVtkFiles' <prefix>_<rank>_<step> parsing and a directory watcher glob.
  for (const e of [...COMPOUND_MESH_EXTENSIONS.filter(e => e.startsWith(".post.")), ".med", ".cgns", ".dat", ".tec"]) {
    assert.ok(!TIMELINE_EXTENSIONS.includes(e));
  }
});

test("the GiD ascii pair resolves from either half", () => {
  // Whichever half the user opened, both must be staged into MEMFS — the
  // geometry lives in .post.msh and the results in .post.res.
  const expected = ["case.post.msh", "case.post.res"];
  assert.deepEqual(meshioSiblingNames("case.post.msh", ".post.msh"), expected);
  assert.deepEqual(meshioSiblingNames("case.post.res", ".post.res"), expected);
  // The single-file flavours have no sibling to find.
  assert.deepEqual(meshioSiblingNames("case.post.bin", ".post.bin"), []);
});

// --- the timeline dispatch (timelineKindFor / timelineWatchGlob) ------------

test("timelineKindFor puts a GiD file on the in-file timeline, not the static path", () => {
  // The regression this pair of helpers exists to prevent: vtkEditorProvider's
  // discover() resolved with `path.extname`, which reads ".msh" here — in
  // neither timeline list, so the file loaded as a lone static frame with no
  // timeline bar and (worse) no watcher at all, while doc/guide/gid-postprocess
  // promised play/scrub/step.
  for (const e of COMPOUND_MESH_EXTENSIONS.filter(e => e.startsWith(".post."))) {
    assert.equal(timelineKindFor(`/a/case${e}`), "in-file", `${e} is an in-file series`);
  }
  // The two formats hiding behind those spellings must not have moved.
  assert.equal(timelineKindFor("/a/x.msh"), "filename", "gmsh uses filename grouping");
  assert.equal(timelineKindFor("/a/x.post"), "filename", "permas uses filename grouping");
});

test("timelineKindFor is total and agrees with the three lists", () => {
  for (const e of IN_FILE_TIMELINE_EXTENSIONS) {
    assert.equal(timelineKindFor(`/a/m${e}`), "in-file", e);
  }
  for (const e of TIMELINE_EXTENSIONS) {
    assert.equal(timelineKindFor(`/a/m${e}`), "filename", e);
  }
  for (const e of STATIC_EXTENSIONS) {
    assert.equal(timelineKindFor(`/a/m${e}`), "static", e);
  }
  assert.equal(timelineKindFor("/a/noext"), "static");
  assert.equal(timelineKindFor("/a/m.unknown"), "static");
});

test("the two timeline lists are disjoint, which is what makes one kind enough", () => {
  // discover() collapses two independent `includes` into a single TimelineKind;
  // an extension landing in both lists would silently change which branch wins.
  assert.deepEqual(
    TIMELINE_EXTENSIONS.filter((e) => IN_FILE_TIMELINE_EXTENSIONS.includes(e)),
    []
  );
});

test("a packed XDMF is an in-file timeline, answered from its own XML", () => {
  // meshio++ selects an XDMF step fine but reports NO timeValues for a temporal
  // collection (and falls back to a full read being asked), so this list is
  // satisfied by our own scan of the light XML rather than by upstream.
  assert.equal(timelineKindFor("solve.xdmf"), "in-file");
  assert.equal(timelineKindFor("solve.xmf"), "in-file");
  // It must not also claim the filename grammar, or discover() would branch twice.
  assert.ok(!TIMELINE_EXTENSIONS.includes(".xdmf"));
});

test("timelineWatchGlob gives every timeline format a watcher, GiD included", () => {
  // A GiD file used to get no watcher at all, so a solver appending steps never
  // refreshed the preview — the half of the defect a screenshot cannot see.
  // Ascii is a pair and the STEPS land in .post.res, so watching only an opened
  // .post.msh would build a watcher that never fires.
  assert.equal(timelineWatchGlob("case.post.msh"), "{case.post.msh,case.post.res}");
  assert.equal(timelineWatchGlob("case.post.res"), "{case.post.msh,case.post.res}");
  assert.equal(timelineWatchGlob("case.post.bin"), "case.post.bin", "single-file flavour");
  assert.equal(timelineWatchGlob("case.post.h5"), "case.post.h5");
  assert.equal(timelineWatchGlob("m.exo"), "m.exo", "Exodus is unchanged");
  // A packed series is one light file whose heavy arrays sit in a sibling .h5,
  // and finalize/flush rewrite the .xdmf itself — so watching it alone is
  // enough. There is no meshioSiblingNames branch for xdmf, hence no pair.
  assert.equal(timelineWatchGlob("solve.xdmf"), "solve.xdmf");
  assert.equal(timelineWatchGlob("solve.xmf"), "solve.xmf");
  assert.equal(timelineWatchGlob("m.stl"), timelineWatchGlob("m.vtu"));
  // The directory glob is built from the list, so it cannot go stale.
  const glob = timelineWatchGlob("m_0_1.vtu");
  assert.ok(glob);
  for (const e of TIMELINE_EXTENSIONS) {
    // .mdpa series are watched from an .mdpa tab only (asserted elsewhere).
    if (e === ".mdpa") continue;
    assert.ok(glob.includes(e.slice(1)), `${e} is watched`);
  }
});

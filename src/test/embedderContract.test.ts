import test from "node:test";
import assert from "node:assert/strict";
import {
  EMBEDDER_PANELS,
  EMBEDDER_PROTOCOL_VERSION,
  NAV_PRESETS,
  SELECTION_SAMPLE_LIMIT,
  buildCameraChangedPayload,
  buildCommandCatalogue,
  buildHistoryState,
  buildPanelFocusedPayload,
  buildSelectionChangedPayload,
  isNavPreset,
  resolveEmbedderCommandInvocation,
} from "../parser/embedderContract";
import { COMMANDS } from "../parser/commandSpec";
import { MENU_ACTION_COMMANDS } from "../webviewChrome";
import { OperationHistory } from "../parser/opHistoryCore";
import { parseMdpa } from "../parser/mdpaParser";

test("command catalogue exports every command the command line completes plus menu actions", () => {
  const cat = buildCommandCatalogue({ hasModel: true, canUndo: false, canRedo: false, isBusy: false }, MENU_ACTION_COMMANDS);
  const ids = new Set(cat.map((c) => c.id));
  for (const c of COMMANDS) {
    assert.ok(ids.has(c.name), `missing command ${c.name}`);
  }
  for (const cmdId of Object.values(MENU_ACTION_COMMANDS)) {
    assert.ok(
      cat.some((c) => c.commandId === cmdId || c.id === cmdId),
      `missing menu command ${cmdId}`
    );
  }
  const undo = cat.find((c) => c.id === "undo");
  assert.ok(undo && !undo.available && undo.unavailableReason);
  const cancel = cat.find((c) => c.id === "cancel");
  assert.ok(cancel && !cancel.available && cancel.unavailableReason);

  const busyCat = buildCommandCatalogue({ hasModel: true, isBusy: true }, MENU_ACTION_COMMANDS);
  assert.equal(busyCat.find((c) => c.id === "cancel")?.available, true);
  assert.equal(busyCat.find((c) => c.id === "translate")?.available, false);
});

test("resolveEmbedderCommandInvocation invokes commands by id and rejects unknown ones", () => {
  const tr = resolveEmbedderCommandInvocation("translate", { dx: 1.5, dy: 0, dz: 0 }, MENU_ACTION_COMMANDS);
  assert.equal(tr.ok, true);
  if (tr.ok && "action" in tr) {
    assert.equal(tr.action.kind, "op");
    if (tr.action.kind === "op") assert.equal(tr.action.message.dx, 1.5);
  }
  const vw = resolveEmbedderCommandInvocation("view", "top", MENU_ACTION_COMMANDS);
  assert.equal(vw.ok, true);
  if (vw.ok && "action" in vw) assert.equal(vw.action.kind, "view");

  const bad = resolveEmbedderCommandInvocation("nonexistent_cmd_xyz", undefined, MENU_ACTION_COMMANDS);
  assert.equal(bad.ok, false);
});

test("historyState flips when OperationHistory applies and undoes an operation", async () => {
  const model = parseMdpa("Begin Nodes\n1 0 0 0\n2 1 0 0\nEnd Nodes\n");
  const hist = new OperationHistory();
  hist.setBase(model);
  await hist.applyNew({ op: "translate", dx: 1, dy: 0, dz: 0 });
  const st1 = hist.state();
  const h1 = buildHistoryState({
    canUndo: st1.canUndo,
    canRedo: st1.canRedo,
    undoLabel: st1.canUndo ? st1.ops[st1.cursor - 1]?.label : undefined,
    redoLabel: st1.canRedo ? st1.ops[st1.cursor]?.label : undefined,
    appliedCount: st1.cursor,
    undoneCount: st1.ops.length - st1.cursor,
  });
  assert.equal(h1.version, EMBEDDER_PROTOCOL_VERSION);
  assert.equal(h1.canUndo, true);
  assert.equal(h1.canRedo, false);
  assert.equal(h1.undoLabel, "Translate");

  hist.undo();
  const st2 = hist.state();
  const h2 = buildHistoryState({
    canUndo: st2.canUndo,
    canRedo: st2.canRedo,
    undoLabel: st2.canUndo ? st2.ops[st2.cursor - 1]?.label : undefined,
    redoLabel: st2.canRedo ? st2.ops[st2.cursor]?.label : undefined,
    appliedCount: st2.cursor,
    undoneCount: st2.ops.length - st2.cursor,
  });
  assert.equal(h2.canUndo, false);
  assert.equal(h2.canRedo, true);
  assert.equal(h2.redoLabel, "Translate");
});

test("selectionChanged reports 10 nodes cleanly and caps sampleIds at SELECTION_SAMPLE_LIMIT", () => {
  const ten = buildSelectionChangedPayload({
    nodeIds: [1, 2, 3, 4, 5, 6, 7, 8, 9, 10],
    subModelParts: ["Inlet"],
  });
  assert.equal(ten.type, "selectionChanged");
  assert.equal(ten.totalCount, 10);
  assert.equal(ten.kinds.nodes, 10);
  assert.equal(ten.sampleIds.length, 10);
  assert.equal(ten.truncated, false);
  assert.deepEqual(ten.subModelParts, ["Inlet"]);

  const sixty = buildSelectionChangedPayload({
    nodeIds: Array.from({ length: 60 }, (_, i) => i + 1),
  });
  assert.equal(sixty.totalCount, 60);
  assert.equal(sixty.sampleIds.length, SELECTION_SAMPLE_LIMIT);
  assert.equal(sixty.truncated, true);
});

test("panelFocused returns stable panel id and guide page", () => {
  const field = buildPanelFocusedPayload("field");
  assert.equal(field.type, "panelFocused");
  assert.equal(field.panelId, "field");
  assert.equal(field.guidePage, EMBEDDER_PANELS.field.guidePage);
});

test("cameraChanged round-trips camera and NAV_PRESETS validates presets", () => {
  const cam = {
    position: [1, 2, 3] as [number, number, number],
    focalPoint: [0, 0, 0] as [number, number, number],
    viewUp: [0, 1, 0] as [number, number, number],
    parallelScale: 2.5,
  };
  const payload = buildCameraChangedPayload(cam);
  assert.equal(payload.type, "cameraChanged");
  assert.deepEqual(payload.camera, cam);
  for (const p of NAV_PRESETS) assert.equal(isNavPreset(p), true);
  assert.equal(isNavPreset("unknown"), false);
});

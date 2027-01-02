import { test } from "node:test";
import * as assert from "node:assert/strict";
import Module from "node:module";
import type { EditorMessageHost } from "../editorMessages";

type Loader = { _load: (name: string, parent: unknown, main: boolean) => unknown };

// The handler module is loaded once, so its `vscode` is shared by every test.
let calls: unknown[][] = [];
let saved: string[] = [];
const log = (name: string) => (...args: unknown[]): undefined => void calls.push([name, ...args]);
const vscode = {
  window: { showWarningMessage: log("warning") },
  workspace: { save: (uri: string) => void saved.push(uri), getConfiguration: () => ({ get: (_: string, d: unknown) => d }) },
  EventEmitter: class {},
};

/** The shared handler over a fake session that records every call made to it. */
async function withHandler(run: (handle: (msg: Record<string, unknown>) => boolean, calls: unknown[][], saved: string[]) => Promise<void> | void): Promise<void> {
  const loader = Module as unknown as Loader;
  const original = loader._load;
  calls = [];
  saved = [];
  loader._load = (name, parent, main) => (name === "vscode" ? vscode : original(name, parent, main));
  try {
    const { createEditorMessages, createMenuHandler } = await import("../editorMessages");
    let hasBase = true;
    const session = {
      disposed: false,
      lastModel: undefined,
      opRunner: { applyOperation: log("applyOp"), applyBatch: log("applyBatch"), cancel: log("opCancel") },
      history: { hasBase: () => hasBase, clear: log("clear"), revertTo: log("revertTo"), appliedCount: () => 0 },
      markDirty: log("markDirty"),
      doUndo: log("undo"),
      doRedo: log("redo"),
      handleLinkMessage: (m: { type: string }) => m.type.startsWith("link"),
      handleCompareMessage: (m: { type: string }) => m.type.startsWith("compare"),
    };
    const document = { uri: "file:mesh.vtu", saveRequested: false };
    const context = { globalState: { update: log("state") } };
    const messages = createEditorMessages({
      context,
      webview: { postMessage: log("post") },
      session,
      fsPath: "/case/mesh.vtu",
      handleMenu: createMenuHandler(context as never, session as never, document as never, () => undefined),
      viewSidecar: { save: log("sidecar") },
      viewTemplates: { handle: log("template") },
      scanInput: () => undefined,
      rerenderFromHistory: async () => log("rerender")(),
      replayHistory: async () => log("replay")(),
      reapply: async () => log("reapply")(),
    } as unknown as EditorMessageHost);
    await run((msg) => {
      if (msg.type === "test:noBase") hasBase = false;
      return messages.handle(msg);
    }, calls, saved);
    messages.dispose();
  } finally {
    loader._load = original;
  }
}

test("operation and history messages reach the session in the right order", () =>
  withHandler((handle, calls) => {
    for (const msg of [{ type: "applyOp", op: "smooth" }, { type: "opUndo" }, { type: "opRedo" }, { type: "opClear" }, { type: "opRevertTo", index: 2 }, { type: "opCancel" }]) {
      assert.equal(handle(msg), true, msg.type);
    }
    assert.deepEqual(calls, [
      ["applyOp", { type: "applyOp", op: "smooth" }],
      ["undo"],
      ["redo"],
      ["clear"], ["markDirty"], ["rerender"],
      ["revertTo", 2], ["markDirty"], ["rerender"],
      ["opCancel"],
    ]);
  }));

test("re-apply needs a loaded mesh", () =>
  withHandler((handle, calls) => {
    handle({ type: "opReapply" });
    assert.deepEqual(calls, [["reapply"]]);
    handle({ type: "test:noBase" });
    assert.equal(handle({ type: "opReapply" }), true);
    assert.deepEqual(calls, [["reapply"]]);
  }));

test("Save goes through VS Code, Import waits for the mesh, and an unknown theme is ignored", () =>
  withHandler((handle, calls, saved) => {
    assert.equal(handle({ type: "menuSave" }), true);
    assert.deepEqual(saved, ["file:mesh.vtu"]);
    assert.equal(handle({ type: "menuImport" }), true);
    assert.equal(calls[0][0], "warning");
    handle({ type: "setTheme", theme: "neon" });
    assert.equal(calls.length, 1);
    handle({ type: "setTheme", theme: "dark" });
    assert.deepEqual(calls[1], ["state", "sceneTheme", "dark"]);
  }));

test("sidecar, template, link and compare messages are routed, and others are left alone", () =>
  withHandler((handle, calls) => {
    assert.equal(handle({ type: "viewLayersSave", layers: [] }), true);
    assert.deepEqual(calls.pop(), ["sidecar", "/case/mesh.vtu", { type: "viewLayersSave", layers: [] }]);
    assert.equal(handle({ type: "viewTemplateSave" }), true);
    assert.equal(calls.pop()?.[0], "template");
    assert.equal(handle({ type: "linkCamera" }), true);
    assert.equal(handle({ type: "comparePick" }), true);
    for (const type of ["ready", "vtkRequestFrame", "screenshot", "constructor", undefined]) assert.equal(handle({ type }), false, String(type));
    assert.deepEqual(calls, []);
  }));

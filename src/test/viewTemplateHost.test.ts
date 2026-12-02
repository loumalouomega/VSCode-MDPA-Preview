import assert from "node:assert/strict";
import test from "node:test";
import * as fs from "node:fs";
import * as os from "node:os";
import * as path from "node:path";

import { defaultPaneClipState, defaultPaneFieldState } from "../parser/paneView";
import { emptyViewState } from "../parser/viewState";
import { toTemplate } from "../parser/viewTemplate";
import { ViewTemplateHost, isViewTemplateMessage } from "../viewTemplateHost";

function template(name: string) {
  const v = emptyViewState();
  const field = defaultPaneFieldState("Viridis");
  v.panes = [{ field: { ...field, modes: ["contour" as const] }, clip: defaultPaneClipState() }];
  return toTemplate(v, name);
}

function last<T>(a: T[]): T | undefined {
  return a[a.length - 1];
}

function setup() {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "vt-host-"));
  const sent: Record<string, unknown>[] = [];
  const host = new ViewTemplateHost({ postMessage: (m) => (sent.push(m as Record<string, unknown>), true) }, () => ({
    roots: [root],
    extraPaths: [".kratos/recipes"],
  }));
  return { root, sent, host };
}

test("message type guard", () => {
  assert.ok(isViewTemplateMessage("viewTemplateSave"));
  assert.ok(!isViewTemplateMessage("viewLayersSave"));
});

test("save, refuse overwrite, list, apply", () => {
  const { root, sent, host } = setup();
  host.handle({ type: "viewTemplateSave", template: template("Thermal") });
  assert.equal(last(sent)?.ok, true);
  assert.ok(fs.existsSync(path.join(root, ".kratos/recipes/views/Thermal.json")));
  host.handle({ type: "viewTemplateSave", template: template("Thermal") });
  assert.equal(last(sent)?.ok, false);
  assert.match(String(last(sent)?.message), /already exists/);
  host.handle({ type: "viewTemplateSave", template: template("Thermal"), overwrite: true });
  assert.equal(last(sent)?.ok, true);
  host.handle({ type: "viewTemplateList" });
  assert.deepEqual(last(sent)?.names, ["Thermal"]);
  host.handle({ type: "viewTemplateApply", name: "Thermal" });
  assert.equal(last(sent)?.ok, true);
  assert.equal((last(sent)?.template as { name: string }).name, "Thermal");
  assert.equal(last(sent)?.type, "viewTemplateResult");
});

test("missing and malformed", () => {
  const { sent, host } = setup();
  host.handle({ type: "viewTemplateApply", name: "Nope" });
  assert.equal(last(sent)?.ok, false);
  host.handle({ type: "viewTemplateSave", template: { name: "x" } });
  assert.equal(last(sent)?.ok, false);
  host.handle({ type: "viewTemplateSave", template: { name: "../bad", view: {} } });
  assert.equal(last(sent)?.ok, false);
});

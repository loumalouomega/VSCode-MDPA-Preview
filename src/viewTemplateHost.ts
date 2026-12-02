/**
 * The host half of view templates (roadmap item 65), shared by both preview
 * providers: answers `viewTemplateSave` / `viewTemplateList` /
 * `viewTemplateApply` from the webview. The webview owns the view state; this
 * only reads and writes template files under `kratos.recipes.extraPaths`.
 *
 * View-only: nothing here touches history, the dirty marker or a document
 * change event.
 */

import { DEFAULT_RECIPE_PRESET_PATHS } from "./recipePresetLibrary";
import { discoverViewTemplates, viewTemplateDirs, writeViewTemplate } from "./viewTemplatesIO";
import { isValidTemplateName, parseViewTemplate } from "./parser/viewTemplate";

/** The slice of `vscode.Webview` the handler needs, so tests can fake it. */
export interface TemplateWebview {
  postMessage(message: unknown): Thenable<boolean> | Promise<boolean> | boolean;
}

export interface TemplateEnv {
  roots: string[];
  extraPaths: string[];
}

export function defaultTemplateEnv(): TemplateEnv {
  // Lazy: the handler is unit-tested under plain Node, where "vscode" does not exist.
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const vscode = require("vscode") as typeof import("vscode");
  const roots = (vscode.workspace.workspaceFolders ?? []).map((f) => f.uri.fsPath);
  const extra = vscode.workspace.getConfiguration("kratos").get<string[]>("recipes.extraPaths", DEFAULT_RECIPE_PRESET_PATHS);
  return { roots, extraPaths: extra && extra.length > 0 ? extra : DEFAULT_RECIPE_PRESET_PATHS };
}

export const VIEW_TEMPLATE_MESSAGES = ["viewTemplateSave", "viewTemplateList", "viewTemplateApply"] as const;

export function isViewTemplateMessage(type: unknown): boolean {
  return typeof type === "string" && (VIEW_TEMPLATE_MESSAGES as readonly string[]).includes(type);
}

export class ViewTemplateHost {
  constructor(
    private readonly webview: TemplateWebview,
    private readonly env: () => TemplateEnv = defaultTemplateEnv
  ) {}

  private reply(message: Record<string, unknown>): void {
    void this.webview.postMessage({ ...message, type: "viewTemplateResult" });
  }

  handle(msg: { type?: unknown; [k: string]: unknown }): void {
    const { roots, extraPaths } = this.env();
    switch (msg.type) {
      case "viewTemplateSave": {
        const text = JSON.stringify(msg.template ?? null);
        const parsed = parseViewTemplate(text);
        if (!parsed.template || !isValidTemplateName(parsed.template.name)) {
          this.reply({ action: "save", ok: false, message: parsed.warnings.join(" ") || "Invalid template name." });
          return;
        }
        const dir = viewTemplateDirs(roots, extraPaths)[0];
        if (!dir) {
          this.reply({ action: "save", ok: false, message: "Open a workspace folder to save view templates." });
          return;
        }
        try {
          const file = writeViewTemplate(dir, parsed.template, msg.overwrite === true);
          this.reply({ action: "save", ok: true, message: `Saved view template "${parsed.template.name}" to ${file}.` });
        } catch (e) {
          this.reply({ action: "save", ok: false, message: e instanceof Error ? e.message : String(e) });
        }
        return;
      }
      case "viewTemplateList": {
        const found = discoverViewTemplates(roots, extraPaths);
        this.reply({
          action: "list",
          ok: true,
          names: found.templates.map((t) => t.name),
          message: found.templates.length === 0 ? "No view templates found." : found.templates.map((t) => t.name).join(", "),
        });
        return;
      }
      case "viewTemplateApply": {
        const name = String(msg.name ?? "");
        const found = discoverViewTemplates(roots, extraPaths);
        const t = found.templates.find((x) => x.name === name);
        if (!t) {
          this.reply({ action: "apply", ok: false, message: `No view template named "${name}".` });
          return;
        }
        this.reply({ action: "apply", ok: true, template: { version: t.version, name: t.name, description: t.description, view: t.view } });
        return;
      }
    }
  }
}

/**
 * The vscode-facing "apply an operation" runner shared by both preview
 * providers — the in-flight guard, the inline sidebar progress plumbing and
 * the post-apply rerender, which used to be duplicated byte-for-byte in
 * `mdpaEditorProvider.ts` and `vtkEditorProvider.ts`.
 *
 * `applyOperation` is that duplicated block, lifted verbatim (same guard,
 * same progress messages, same catch/finally shape — no behavior change).
 * `applyBatch` is new: it runs several operations in one sequence via
 * `OperationHistory.applyMany`, sharing the SAME `opInFlight`/`opAbort` guard
 * state as `applyOperation` (only one of a single op or a batch can run at a
 * time per panel), but its failure handling genuinely differs — a batch can
 * commit several steps before a later one throws, so unlike `applyOperation`
 * (which never needs to rerender on a throw, since a single op either fully
 * committed or nothing did) `applyBatch`'s catch block rerenders too.
 */

import * as vscode from "vscode";
import { MdpaModel } from "./parser/types";
import { OperationHistory } from "./parser/opHistoryCore";
import { opRecordFromMessage, isAsyncOp, OP_LABELS, MmgRunOptions, OpRecord } from "./parser/operations";
import { isRuleSeed, RuleSeed, summarizeRuleIds } from "./parser/ruleParts";
import { findSubModelPart } from "./parser/subModelPartExtract";
import { loadRuleParts, saveRuleParts } from "./rulePartsIO";
import { explainOpMessage } from "./parser/opExplain";
import { t } from "./parser/i18n/runtime";

export interface OpRunnerDeps {
  history: OperationHistory;
  webviewPanel: vscode.WebviewPanel;
  /** The provider's own `lastModel` — read fresh on every call, not captured. */
  getLastModel: () => MdpaModel | undefined;
  isDisposed: () => boolean;
  /** The provider's own re-render closure (owns `lastModel` + the webview post). */
  rerender: (opts?: MmgRunOptions) => Promise<void>;
   /**
   * Called whenever the op stack may have grown, so the provider can mark its
   * custom document dirty.
   *
   * The provider's own handler is the authority on whether that amounts to
   * unsaved work (it re-reads `appliedCount()`); the guards here only avoid
   * pointless calls, since `OperationHistory.applyNew` does NOT record a noop.
   * The batch failure path calls it too: a batch can commit several steps
   * before a later one throws, and those steps are real unsaved edits.
   */
  onHistoryChanged?: () => void;
  /**
   * The panel's mesh file. When set, a successful
   * `createSubModelPartFromSelection` carrying a predicate seed also persists
   * that seed as the new part's rule in the `<stem>.kratosrules.json` sidecar
   * (roadmap item 66), so the part re-derives after remeshing.
   */
  meshFsPath?: string;
}

export interface OpRunner {
  /** Read-only guard for verified disk-frame navigation. */
  busy(): boolean;
  applyOperation(msg: Record<string, unknown>): Promise<void>;
  applyBatch(msg: { ops?: unknown[] }): Promise<void>;
  /** Aborts whichever of applyOperation/applyBatch is currently in flight. */
  cancel(): void;
}

export function createOpRunner(deps: OpRunnerDeps): OpRunner {
  const { history, webviewPanel, getLastModel, isDisposed, rerender, onHistoryChanged } = deps;

  /**
   * Persists a predicate seed as its part's rule after a successful
   * seed-spelled `createSubModelPartFromSelection`. Returns the sentence the
   * success message gains, or undefined when there is nothing to keep (an
   * explicit pick has no rule) or the sidecar write failed (warned about).
   */
  const persistRulePartForRec = (rec: OpRecord): string | undefined => {
    if (rec.op !== "createSubModelPartFromSelection" || !rec.seed || !isRuleSeed(rec.seed)) return undefined;
    if (!deps.meshFsPath) return undefined;
    const seed: RuleSeed = rec.seed;
    try {
      const childPath = rec.parentPath ? `${rec.parentPath}/${rec.name}` : rec.name;
      const loaded = loadRuleParts(deps.meshFsPath);
      const kept = loaded.rules.filter((r) => r.path !== childPath);
      const model = getLastModel();
      const part = model ? findSubModelPart(model, childPath) : undefined;
      const saved = saveRuleParts(deps.meshFsPath, [
        ...kept,
        {
          path: childPath,
          seed,
          ...(part
            ? (() => {
                const { counts, ids } = summarizeRuleIds(part);
                return { lastEvaluation: { ...counts, empty: false as const, ids } };
              })()
            : {}),
        },
      ]);
      for (const w of [...loaded.warnings, ...saved.warnings]) {
        vscode.window.showWarningMessage(w);
      }
      return t("Kept as a rule part — it will re-derive after remeshing (roadmap item 66).");
    } catch (err) {
      vscode.window.showWarningMessage(
        t("The SubModelPart was created, but its rule could not be saved: {err}", { err: err instanceof Error ? err.message : String(err) })
      );
      return undefined;
    }
  };
  let opInFlight = false;
  let opAbort: AbortController | undefined;

  async function applyOperation(msg: Record<string, unknown>): Promise<void> {
    // A message typed into the command line carries a `cmdId`; its outcome is
    // answered with `commandResult` (the echo line), and the native toast that
    // would say the same thing is skipped. Form-driven ops carry none.
    const cmdId = typeof msg.cmdId === "string" || typeof msg.cmdId === "number" ? msg.cmdId : undefined;
    const reply = (ok: boolean, message?: string): void => {
      if (cmdId !== undefined && !isDisposed()) {
        webviewPanel.webview.postMessage({ type: "commandResult", cmdId, ok, message });
      }
    };
    const warn = (text: string): void => {
      if (cmdId === undefined) vscode.window.showWarningMessage(text);
      reply(false, text);
    };
    if (!history.hasBase() || !getLastModel()) {
      warn(t("The mesh is still loading; try again."));
      return;
    }
    if (opInFlight) {
      warn(t("An operation is already running; wait for it to finish."));
      return;
    }
    // The live model lets remesh's `expr` mode see the mesh's own existing
    // Nodal fields as sizing-formula variables (see opRecordFromMessage).
    const rec = opRecordFromMessage(msg, getLastModel());
    if (!rec) {
      warn(
        cmdId === undefined
          ? "Invalid operation parameters."
          : explainOpMessage(msg, getLastModel())
      );
      return;
    }
    const mmgOp = isAsyncOp(rec.op);
    const postProgress = (running: boolean, message?: string): void => {
      if (!isDisposed() && mmgOp) {
        webviewPanel.webview.postMessage({ type: "opProgress", running, op: rec.op, message });
      }
    };
    opInFlight = true;
    try {
      let outcome;
      if (mmgOp) {
        opAbort = new AbortController();
        postProgress(true, `${OP_LABELS[rec.op]}…`);
        outcome = await history.applyNew(rec, {
          onProgress: (message) => postProgress(true, message),
          signal: opAbort.signal,
        });
      } else {
        outcome = await history.applyNew(rec);
      }
      if (outcome.message && cmdId === undefined && outcome.noop) {
        // A noop (rejected/cancelled/no-effect op) changes nothing on screen,
        // so make its explanation stand out. A successful op's message is shown
        // with the rule note, after the re-render below.
        vscode.window.showWarningMessage(outcome.message);
      }
      if (!outcome.noop) {
        onHistoryChanged?.();
        await rerender();
        const ruleNote = persistRulePartForRec(rec);
        const message = ruleNote
          ? `${outcome.message ?? `${OP_LABELS[rec.op]} applied.`} ${ruleNote}`
          : (outcome.message ?? `${OP_LABELS[rec.op]} applied.`);
        if (cmdId === undefined && (outcome.message || ruleNote)) {
          vscode.window.showInformationMessage(message);
        }
        reply(true, message);
      } else if (!isDisposed()) {
        // No model is re-posted for a noop, so without this the webview hears
        // nothing at all: the Edit history is trivially current, but a
        // Variables row waiting on a field that will never arrive would read
        // "Computing…" forever. opState is idempotent UI state — re-posting
        // it here settles those rows (see settleVariableRows).
        webviewPanel.webview.postMessage({ type: "opState", ...history.state() });
        reply(false, outcome.message ?? `${OP_LABELS[rec.op]}: nothing to do.`);
      }
    } catch (err) {
      const text = `Operation failed: ${err instanceof Error ? err.message : String(err)}`;
      if (cmdId === undefined) vscode.window.showErrorMessage(text);
      reply(false, text);
    } finally {
      opInFlight = false;
      opAbort = undefined;
      postProgress(false);
    }
  }

  async function applyBatch(msg: { ops?: unknown[] }): Promise<void> {
    if (!history.hasBase() || !getLastModel()) {
      vscode.window.showWarningMessage(t("The mesh is still loading; try again."));
      return;
    }
    if (opInFlight) {
      vscode.window.showWarningMessage(t("An operation is already running; wait for it to finish."));
      return;
    }
    const raw = Array.isArray(msg.ops) ? msg.ops : [];
    const records: OpRecord[] = [];
    // Every record is built against the mesh as it stands BEFORE the batch
    // runs, not the rolling result of earlier steps — `applyMany` takes
    // already-built OpRecords and runs them via `applyNew` internally, with
    // no hook to re-derive a later record once an earlier one has committed.
    // So a remesh `expr` step queued after an sdfDistance step in the SAME
    // batch will not yet see that step's own output field as a variable
    // (`mesh_transform`, which builds+runs one record at a time in its own
    // loop, does not have this limitation — see mcp/tools.ts). The single-op
    // path (`applyOperation`, above) is unaffected either way, since each of
    // its calls already reads a fresh `getLastModel()`.
    const lastModel = getLastModel();
    for (const entry of raw) {
      const rec = opRecordFromMessage((entry ?? {}) as Record<string, unknown>, lastModel);
      if (rec) records.push(rec);
      else vscode.window.showWarningMessage(t("Skipped an invalid queued operation."));
    }
    if (records.length === 0) {
      vscode.window.showWarningMessage(t("Nothing valid to apply."));
      return;
    }
    const postProgress = (running: boolean, message?: string): void => {
      if (!isDisposed()) {
        webviewPanel.webview.postMessage({ type: "opProgress", running, op: "batch", message });
      }
    };
    opInFlight = true;
    opAbort = new AbortController();
    try {
      postProgress(true, t("Applying {n} queued step(s)…", { n: records.length }));
      const result = await history.applyMany(records, {
        signal: opAbort.signal,
        onProgress: (message) => postProgress(true, message),
        onStepProgress: (i, total, rec) => postProgress(true, t("Step {i}/{total}: {label}…", { i: i + 1, total, label: OP_LABELS[rec.op] })),
      });
      const summary =
        t("Applied {a}/{n} queued step(s)", { a: result.appliedCount, n: records.length }) +
        (result.noopCount > 0 ? t(" ({n} no-op)", { n: result.noopCount }) : "") +
        (result.stoppedEarly ? t(" — stopped early (cancelled).") : ".");
      if (result.appliedCount > 0) vscode.window.showInformationMessage(summary);
      else vscode.window.showWarningMessage(summary);
      if (result.appliedCount > 0) {
        onHistoryChanged?.();
        await rerender();
      } else if (!isDisposed()) {
        // Same noop-settle contract as applyOperation above: a batch that
        // applied nothing re-posts no model, so re-post opState for it.
        webviewPanel.webview.postMessage({ type: "opState", ...history.state() });
      }
    } catch (err) {
      vscode.window.showErrorMessage(
        t("Batch apply failed: {err}", { err: err instanceof Error ? err.message : String(err) })
      );
      // Earlier steps in the batch may have committed before the throw.
      onHistoryChanged?.();
      await rerender();
    } finally {
      opInFlight = false;
      opAbort = undefined;
      postProgress(false);
    }
  }

  return {
    applyOperation,
    applyBatch,
    busy: () => opInFlight,
    cancel: () => opAbort?.abort(),
  };
}

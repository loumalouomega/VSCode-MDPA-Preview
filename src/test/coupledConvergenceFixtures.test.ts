/** Real coupled-run convergence fixtures (roadmap item 16). */
import assert from "node:assert/strict";
import * as fs from "node:fs";
import * as path from "node:path";
import test from "node:test";

import { parseConvergenceJsonl, summarizeConvergence, convergenceRowText } from "../problemtype/convergence";

const fixture = (name: string): string =>
  fs.readFileSync(path.join(__dirname, "..", "..", "src", "test", "fixtures", "convergence", name), "utf8");

test("the real Mok FSI fixture records ten, five and three coupling iterations and converges", () => {
  const parsed = parseConvergenceJsonl(fixture("fsi_mok.jsonl"));
  const summary = summarizeConvergence(parsed, "finished");
  assert.equal(parsed.ended, true);
  assert.equal(summary.adapter, "kkss.fsi-convergence");
  assert.equal(summary.verdict, "converged");
  assert.equal(summary.steps, 3);
  assert.equal(parsed.steps[0].criterion, "fsi_interface_residual");
  assert.deepEqual(parsed.steps.map((s) => s.nonlinearIteration), [10, 5, 3]);
  assert.deepEqual(parsed.steps.map((s) => s.couplingResiduals?.length), [10, 5, 3]);
  assert.ok(parsed.steps.every((s) => s.converged === true && (s.residual ?? Infinity) < 1e-7));
  assert.match(convergenceRowText(summary), /step 3 .*3 coupling iterations · converged/);
});

test("the real CoSimulation weak fixture completes without claiming convergence", () => {
  const parsed = parseConvergenceJsonl(fixture("cosim_mok_weak.jsonl"));
  const summary = summarizeConvergence(parsed, "finished");
  assert.equal(parsed.ended, true);
  assert.equal(summary.adapter, "kkss.cosim-convergence");
  assert.equal(summary.verdict, "unavailable");
  assert.equal(summary.steps, 3);
  assert.equal(summary.last?.criterion, "none (weak coupling)");
  assert.ok(parsed.steps.every((s) => s.converged === null && s.couplingResiduals?.length === 0 && s.residualUnavailableReason));
  assert.match(summary.reason, /no step evaluated a convergence criterion/);
});

test("the real CoSimulation strong+ALE fixture records coupling residuals and converges", () => {
  const parsed = parseConvergenceJsonl(fixture("cosim_mok_strong.jsonl"));
  const summary = summarizeConvergence(parsed, "finished");
  assert.equal(parsed.ended, true);
  assert.equal(summary.adapter, "kkss.cosim-convergence");
  assert.equal(summary.verdict, "converged");
  assert.equal(summary.steps, 3);
  assert.equal(summary.last?.criterion, "relative_norm_previous_residual");
  assert.deepEqual(parsed.steps.map((s) => s.nonlinearIteration), [1, 3, 2]);
  assert.deepEqual(parsed.steps.map((s) => s.couplingResiduals?.length), [1, 3, 2]);
  assert.ok(parsed.steps.every((s) => s.converged === true && (s.residual ?? Infinity) < 1e-5));
  assert.match(convergenceRowText(summary), /step 3 .*2 coupling iterations · converged/);
});

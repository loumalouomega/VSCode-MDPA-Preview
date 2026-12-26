import assert from "node:assert/strict";
import test from "node:test";
import { loadShareOfLabel, loadShareReached, loadStepInfo } from "../problemtype/loadSteps";

const stepped = { solverType: "static", analysisType: "non_linear", loadSteps: 5 };
const step = (time: number, converged: boolean | null = true) => ({ time, converged });

test("the share reached is that of the last good step before the first failure", () => {
  assert.equal(loadShareReached(stepped, [step(0.2), step(0.4)]), 0.4);
  assert.equal(loadShareReached(stepped, [step(0.2), step(0.4, false), step(0.6)]), 0.2);
  assert.equal(loadShareReached(stepped, [step(0.2, false)]), 0);
  assert.equal(loadShareReached(stepped, [step(0.2), { time: 0.4, converged: null, error: "boom" }]), 0.2);
  assert.equal(loadShareReached({ ...stepped, startTime: 1, endTime: 3 }, [step(2)]), 0.5);
});

test("a case without load steps has no share", () => {
  assert.equal(loadShareReached({ ...stepped, loadSteps: 1 }, [step(1)]), undefined);
  assert.equal(loadShareReached({ ...stepped, analysisType: "linear" }, [step(1)]), undefined);
});

test("settings grouped by section, as a saved case keeps them, are read", () => {
  assert.equal(loadShareReached({ problem: stepped }, [step(0.2), step(0.4)]), 0.4);
});

test("a result label gives the load it carries, by step number or by time", () => {
  const byStep = loadStepInfo({ problem: stepped }, "step")!;
  assert.equal(loadShareOfLabel(byStep, "2"), 0.4);
  assert.equal(loadShareOfLabel(byStep, "9"), 1);
  assert.equal(loadShareOfLabel(byStep, ""), undefined);
  assert.equal(loadShareOfLabel(loadStepInfo(stepped, "time")!, "0.6"), 0.6);
  assert.equal(loadStepInfo({ problem: { ...stepped, loadSteps: 0 } }, "step"), undefined);
});

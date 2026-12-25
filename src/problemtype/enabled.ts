// A condition can be switched off without being deleted: its assignment stays in
// the case file with `enabled: false` and everything that builds or checks the
// case sees it as absent.

import type { CaseState } from "./types";

/** `state` without its switched-off assignments; the same object when there are none. */
export function enabledState<S extends Pick<CaseState, "assignments">>(state: S): S {
  return state.assignments.some((a) => a.enabled === false)
    ? { ...state, assignments: state.assignments.filter((a) => a.enabled !== false) }
    : state;
}

/** One line naming what is switched off, or undefined. */
export function switchedOffNote(state: Pick<CaseState, "assignments">): string | undefined {
  const off = state.assignments.filter((a) => a.enabled === false).map((a) => `${a.conditionId} on ${a.smpPath}`);
  return off.length > 0 ? `Switched off and left out of the case: ${off.join(", ")}.` : undefined;
}

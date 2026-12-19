# Convergence fixtures

All files are `kkss-convergence-v2.jsonl` streams from the generated structural / coupled drivers (or one JSON line per record, comments absent).

## Captured from Kratos 10.4.4 (OpenMP), 2026-12-19

- `kratos10.4.4_converged.jsonl` — a 4×2 plane-stress cantilever solved as a static non-linear case over 3 steps with `residual_criterion`; every step reported `converged: true` and the run finalized with an `end` record. Verdict: `converged`.
- `kratos10.4.4_not_converged.jsonl` — the same solve with `max_iteration: 1` and tolerances below the residual; all 3 steps reported `converged: false` and the solver still finalized. This is the real divergent (not-converged) capture. Verdict: `not-converged`.
- `kratos10.4.4_killed.jsonl` — a 100-step non-linear static variant started through `case_run` and killed externally with `SIGKILL` after 7 completed steps. The stream has no `end` record and is never upgraded to `converged`. Verdict with a cancelled/orphaned/failed run status: `incomplete`.
- `fsi_mok.jsonl`, `cosim_mok_weak.jsonl`, `cosim_mok_strong.jsonl` — the real coupled MOK runs captured for item 16 (`kkss.fsi-convergence` / `kkss.cosim-convergence`); see the coupled acceptance guide for their recorded iterations.
- `converged.jsonl`, `not_converged.jsonl`, `solver_error.jsonl`, `killed.jsonl`, `linear.jsonl`, `restarted.jsonl`, `v1.jsonl` — the original hand-written parser/verdict edge-case fixtures (kept for the malformed/tail/error/restart/version cases).

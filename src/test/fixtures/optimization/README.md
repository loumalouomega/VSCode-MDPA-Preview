# Optimization summary fixtures

The CSV summaries are written by Kratos OptimizationApplication's `optimization_problem_ascii_output_process`: `#`-comment header lines, an "Initial values" block, `# Headers:` followed by a `#  STEP, …` line, one row per step and `# End of file` once the process finalizes.

Solver-captured on 2026-12-19 with Kratos 10.4.4 (OpenMP) by `scripts/verify-optimization-rom/run.mjs --item 18`, one run per control:

- `material_control_summary.csv`: material control (`YOUNG_MODULUS`), 3 steepest-descent steps on a strain-energy objective (9.311305764e-3 → 9.187224437e-3).
- `thickness_control_summary.csv`: shell thickness control on a 4×2 MITC thick-shell strip, 3 steps on mass (39.25 → 39.00686546 kg).
- `shape_control_summary.csv`: vertex-morphing shape control on a 4×2 plane-stress strip, 3 steps on mass (3925 → 2540.049134 kg).
- `simp_control_summary.csv`: SIMP topology control on a 4×1×1 hexahedron box, 3 steps on strain energy (9.495399420e-8 → 9.418573410e-8).

Hand-written to the same format (kept for the legacy/malformed cases, not captured from a solver):

- `steepest_descent.csv`: an unconstrained steepest-descent run that finalized (ten steps of a strain-energy objective).
- `gradient_projection_cut.csv`: a constrained gradient-projection run that was killed mid-write (no end marker, last row cut short).

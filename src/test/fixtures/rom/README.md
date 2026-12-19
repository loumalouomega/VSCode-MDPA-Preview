# ROM result fixture

Captured on 2026-12-19 with Kratos 10.4.4 (OpenMP, `RomApplication`) from the structural ROM+HROM acceptance run of `scripts/verify-optimization-rom/run.mjs --item 18` (`romStructural`, 4 LHS training samples varying `material:Solid/YOUNG_MODULUS` over 1e11–3e11, Galerkin projection, linear decoder).

- `RomSamples.json`, `kkss-rom-progress.jsonl`, `kkss-rom-summary-v1.json`: the generated samples, driver progress log and final summary (`stopped: false`, `runs: 17`, `stagesToTrain: ["ROM","HROM"]`, `singularValues: true`, `hromElements: 1`, `hromConditions: 1`).
- `rom_data/`: the files `romResultsFile.ts` reads — `RomParameters.json`, `NodeIds.npy`, `RightBasisMatrix.npy`, `SingularValuesVector.npy` and the four HROM id/weight arrays. The transient `rom_database/` HDF5/NPY database files are runtime state and are not committed.

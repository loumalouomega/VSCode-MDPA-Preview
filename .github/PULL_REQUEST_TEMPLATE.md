# Pull Request

## What changed, and why

<!-- One or two sentences. If this closes an issue, write "Closes #NN". Reference roadmap items by their permanent ID (e.g. "roadmap item 2") when applicable. -->

## Type of change

- [ ] Bug fix
- [ ] New feature
- [ ] Documentation
- [ ] Refactoring / dependency / build maintenance
- [ ] Test harness only

## Verification

- [ ] `npm run typecheck` clean
- [ ] `npm run compile` clean
- [ ] `npm test` green
- [ ] MCP parity updated (`src/mcp/tools.ts`, `src/mcp/register.ts`, `src/test/mcpTools.test.ts`, and tool docs) for any new headless capability, or UI-only exemption noted below
- [ ] Packaged / staged checks run where touched (`npm run package`, `npm run check:staged`, `scripts/vscode-host/*.mjs`)
- [ ] UI / token / theme changes checked with `npm run check:ui-drift` and relevant `scripts/screenshots/` checks

## Docs kept in sync

- [ ] `CHANGELOG.md` updated for user-visible changes
- [ ] `doc/roadmap.md` updated when completing or re-scoping a roadmap item
- [ ] `AGENTS.md` updated only for invariants, traps, or architectural facts future changes could break
- [ ] Documentation site (`doc/`) built cleanly when docs changed (`cd doc && npm run docs:build`)

## Notes

<!-- State any remaining manual or host verification gaps plainly (e.g. desktop VS Code, Remote-SSH, Kratos solver run, or KKSS Electron). -->

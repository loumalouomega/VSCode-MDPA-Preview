---
name: release
description: Cut a release of the extension — fix CI, bump the version, move CHANGELOG entries under the new version, commit, push to master, tag, and push the tag.
---

# Release workflow

Routine release runbook: green CI, version bump, CHANGELOG, commit, push, annotated tag, push the tag. To verify the preview end-to-end at the real UI surface, see the `verify` skill.

## 1. Preflight

- Be on an up-to-date `master` with no unintended changes:
  ```bash
  git fetch origin && git switch master && git pull --ff-only
  git status --short
  ```
- CI on `master` must be green. If it is not, fix it before releasing:
  ```bash
  gh run list --branch master --limit 1
  gh run view <run-id> --log-failed
  ```
  Remember the Windows leg: a CRLF checkout can leak `\r` into generated text, so compare/generate with `/\r\n?/g` → `"\n"` normalization.
- Read the current version and latest tag; they must agree:
  ```bash
  node -p "require('./package.json').version"
  git tag --sort=-v:refname | head -1
  ```
- Optionally verify locally:
  ```bash
  npm run typecheck
  npm test
  npm run docs:reference   # must report `unchanged`
  ```
- Choose the bump (SemVer, this repo uses `major.minor.patch`):
  - `minor` — `[Unreleased]` contains `### Added` (the normal feature release).
  - `patch` — only `Changed` / `Fixed` / `Security` / `Deprecated` / `Removed` entries.
  - `major` — only when the user explicitly asks for a breaking release.
  - If the current version is already tagged but `[Unreleased]` has new work, still bump.
  - If the bump is ambiguous, ask before editing.

## 2. CHANGELOG.md

Keep a Changelog layout; newest version first.

1. Under `## [Unreleased]`, insert a new heading using today's date (`date +%F`):
   ```markdown
   ## [x.y.z] - YYYY-MM-DD
   ```
2. Move every entry out of `[Unreleased]` under that heading, keeping the existing `### Added` / `### Changed` / `### Fixed` / … categories and their order. Leave `[Unreleased]` present but empty (no stray bullets, no empty category headings).
3. Update the comparison footnotes at the bottom of the file:
   - Point `[Unreleased]` at the new tag:
     `[Unreleased]: https://github.com/loumalouomega/VSCode-MDPA-Preview/compare/vX.Y.Z...HEAD`
   - Add the new version above the previous one:
     `[x.y.z]: https://github.com/loumalouomega/VSCode-MDPA-Preview/compare/v<prev>...vX.Y.Z`
4. Confirm the new heading appears once and the moved content is intact:
   ```bash
   grep -n "## \[x.y.z\]" CHANGELOG.md
   git diff -- CHANGELOG.md
   ```

## 3. Version bump

Set the same version in both files:

- `package.json` → `"version": "x.y.z"`
- `package-lock.json` → the two `"version"` fields: the root one (line 3) and `packages[""].version` (line 9).

`npm version x.y.z --no-git-tag-version` updates both, but refuses on a dirty tree; either bump before editing the CHANGELOG or edit both fields by hand. Verify nothing else changed:

```bash
git diff -- package.json package-lock.json
node -p "require('./package.json').version"
```

## 4. Commit and push

Stage only the release files:

```bash
git add CHANGELOG.md package.json package-lock.json
git commit -m "release x.y.z"
git push origin master
```

Use the repository's existing commit style: lowercase `release x.y.z`. Do not bundle unrelated changes into this commit.

## 5. Tag and push the tag

```bash
git tag -a vX.Y.Z -m vX.Y.Z
git push origin vX.Y.Z
```

The tag push triggers `.github/workflows/package.yml`, which builds the `.vsix`, creates the GitHub Release, and publishes to the Marketplace.

## 6. Confirm the release

```bash
gh run list --workflow=package.yml --limit 1
gh run watch <run-id>
gh release view vX.Y.Z
```

Check that the tag matches `package.json` (`v` prefix) and that the workflow finished green.

## 7. Sync `kkss.dev`

As the final step of every release, merge `master` into `kkss.dev` and push:

```bash
git switch kkss.dev
git pull --ff-only
git merge --no-edit master
git push origin kkss.dev
git switch master
```

Keep `master` checked out when you finish, and never force-push `kkss.dev`.

## Safety

- Never force-push, move, or delete a published tag.
- If a release is wrong, fix the work and publish the next patch version instead of re-tagging.
- Never tag a commit whose `package.json` version differs from the tag.

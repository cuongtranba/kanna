---
title: Pull Requests
description: Targeting, branching, conventions.
---

## Target this repository

`origin` = `cuongtranba/kanna` is the only remote, and the only valid PR target.

`gh repo set-default` is not set, so `gh pr create` with no explicit target
prompts or guesses. Always pass:

```bash
gh pr create --repo cuongtranba/kanna ...
```

## Branch naming

- `feat/<topic>` — new features
- `fix/<topic>` — bug fixes
- `docs/<topic>` — docs-only changes
- `chore/<topic>` — refactors, cleanup

## Commit messages

Conventional Commits style. Short subject, body if non-obvious. The pull request
title is checked too; [Releasing](/guides/contributing/releasing/#commit-messages-decide-the-version)
explains what makes release-please drop a commit.

## CI gates

Every push to `main` and every PR runs the `test` job (lint, the architecture
budget, typecheck, the client build, the bundle check and the test suite), plus
gitleaks and semgrep as separate workflows. A PR also gets its commit messages
checked, its beacon binaries built and its screens compared with the visual baselines (`Visual`).
The Playwright specs (`E2E`) run only on `main`, after the merge, and block nothing. For everyone but the owner, GitHub refuses the merge
until `test` and `ksep-guard` are green; a failure anywhere else still has to be fixed first.

Run `bun run check` and the test files your change can break locally first; see
[Lint & Tests](/guides/contributing/lint-and-tests/) for the full list and what
each gate is for.

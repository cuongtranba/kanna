---
title: Secret Scanning
description: How gitleaks works, local setup, and the leak-response runbook.
---

Kanna scans every commit for secrets using [gitleaks](https://github.com/gitleaks/gitleaks) v8.30.1. The scan runs in CI on every push to `main` and every PR; it also runs locally as a pre-commit hook.

:::caution[The scan currently matches nothing]
`.gitleaks.toml` holds only an allowlist. Without an `[extend]` table with `useDefault = true`, gitleaks loads no rules from it, so the hook, `bun run scan:secrets` and the CI check all pass whatever the diff contains. Until the config extends the default rules, read your own diff for credentials before you push. The rest of this page describes the scan once the rules are loaded.
:::

## Local setup

Install gitleaks (macOS):

```bash
brew install gitleaks
```

Or pull the pinned Docker image:

```bash
docker pull zricethezav/gitleaks:v8.30.1
```

Wire the pre-commit hook:

```bash
bun run setup:hooks
```

This points git's `core.hooksPath` at `.githooks/`, which turns on the gitleaks `pre-commit` hook and the `commit-msg` hook that checks the [commit message](/guides/contributing/releasing/#commit-messages-decide-the-version). Without Docker or a native binary the `pre-commit` hook exits 0 with a warning — CI still runs the scan.

## Run a scan by hand

```bash
bun run scan:secrets
```

This runs `gitleaks dir --no-banner --redact`, which scans all files in the working tree. Equivalent manual invocation:

```bash
gitleaks dir --no-banner --redact
```

Or with Docker:

```bash
docker run --rm -v $PWD:/repo -w /repo zricethezav/gitleaks:v8.30.1 dir --no-banner --redact
```

To scan git history (all commits, not just staged files):

```bash
gitleaks git --no-banner --redact
```

## Reading a finding

A finding prints the rule that fired (`generic-api-key`, `aws-access-token`, …), the file and line, and a redacted excerpt. Every line is a distinct finding — one leaked key on one line is one finding.

## Two non-obvious v8.x facts

**`gitleaks protect` is hidden.** Older tutorials use it. v8.30.1 still accepts it but leaves it out of `gitleaks --help`. The staged-scan command is `gitleaks git --staged`.

**`gitleaks dir` does not respect `.gitignore`.** There is no flag to enable that. `.gitleaks.toml` allows known synthetic values through `regexes` and `stopwords`, never by path, so expect a local scan to read ignored files too.

## Adding a test fixture with a synthetic credential

Add one narrow `regexes` entry to `.gitleaks.toml` anchored to the literal fixture value in the same PR. A `paths` entry over `src/**` or `*.test.ts` is not acceptable — it silently suppresses all future leaks in those paths.

Short dummy values (anything under ~16 chars that gitleaks extracts as the secret) can go in `stopwords` instead, which matches against the extracted secret value rather than the whole source line.

## Bypassing deliberately

```bash
git commit --no-verify
```

This skips the local hook. CI still scans the commit, and a finding fails the pull request's gitleaks check however the commit was made. Do not merge over it.

Use `--no-verify` only when you are certain the finding is a false positive and you have already added the allowlist entry to `.gitleaks.toml`.

## Version policy

gitleaks upstream is effectively feature-complete and ships security patches only. The exact pin (`v8.30.1`) is intentional — do not float it. The intended successor is [Betterleaks](https://github.com/betterleaks/betterleaks); switching is a deliberate future decision.

## Leak-response runbook

### 1. Rotate the credential. First. Before opening any PR.

Assume the credential is compromised from the moment it was pushed. Public repositories are continuously scraped; GitHub's own push-protection telemetry shows credentials being exercised within minutes of a push. Everything below is cleanup — this step stops the bleeding.

### 2. Remove it from the working tree

Open a normal PR that deletes or replaces the credential in the source. Land it through the standard review process.

### 3. Decide on history

A rotated credential in history is **inert**. `git filter-repo` and BFG rewrite every SHA — breaking every open PR, every worktree, and every local clone. For this repo (over 1,900 commits, multiple active worktrees) that cost is real.

Rewrite history only when the credential **cannot** be rotated (e.g. a hard-coded internal key with no revocation path). Otherwise: document the finding and move on.

### 4. Suppress the finding so CI goes green

For a history finding, add the commit-pinned fingerprint to `.gitleaksignore` at the repo root (create the file if it does not exist):

```bash
gitleaks git --no-banner --report-format json --report-path /tmp/findings.json
```

Then copy the `Fingerprint` value from the JSON and add it to `.gitleaksignore`. Fingerprints for history findings are stable (commit SHA + rule + line); fingerprints for `dir` findings are line-bound and rot on the next edit.

### 5. Record it

Add one line to this page's finding log (below): what leaked, when it was pushed, when it was rotated.

---

## Finding log

| Date | What | Rotated |
| --- | --- | --- |

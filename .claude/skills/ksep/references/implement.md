# KSEP implementation run

Phase 2 and later only. One issue per fire, worked in its own worktree, ending in a
pull request the owner reviews. The run never merges.

## Preconditions (stop at the first failure)

1. The constitution's status line authorizes Phase 2 or later.
2. Every GitHub command runs as `ksep-gh implement <gh arguments>`; `git push`
   already authenticates as the implementation app. `ksep-gh implement api
   installation/repositories --jq '[.repositories[].full_name]'` must print only
   `cuongtranba/kanna`. The wrapper fetches the token inside the `gh` process:
   never call `ksep-gh-token` yourself and never put a token in a command, a
   variable or the transcript.
3. Fewer than three KSEP pull requests are open and unreviewed: count the pull
   requests that `ksep-gh implement pr list --repo cuongtranba/kanna --search
   "head:ksep/" --json number,latestReviews` lists with no review.

## Pick one issue

Leave out issues that are closed or carry `ksep:blocked`, `ksep:noop` or `wontfix`.
An open issue is eligible in one of two ways:

1. **Owner-ready:** it carries `ksep:ready`, and the most recent `labeled` event
   for `ksep:ready` in `ksep-gh implement api repos/cuongtranba/kanna/issues/<n>/timeline` was made
   by the repository owner. The label alone proves nothing.
2. **Low-risk research issue:** `ksep-gh implement issue view <n> --json author,labels,body`
   shows author `app/kanna-ksep-research`, the label `ksep:draft`, and a `## KSEP
   evidence` block whose `Risk:` line says `low`.

Skip issues carrying `ksep:claimed` with a claim comment younger than three hours,
or with an open pull request from branch `ksep/issue-<n>`. Take the oldest
owner-ready issue; if there is none, the oldest low-risk research issue. If
nothing is eligible, say so and stop: a fire with no work is a correct fire.

## Claim

Add `ksep:claimed` and a comment `ksep-claim run=<cron run id> base=<sha>
at=<ISO time>`. Re-read the comments; continue only if your claim is the newest
claim after the newest `ksep-release` comment. The claim is recoverable state for
one job on one host, not a lock: the cron overlap guard is what keeps two runs
apart.

## Work

1. `git fetch origin`, then `git worktree add -b ksep/issue-<n>
   ~/work/worktrees/ksep-issue-<n> origin/main` (reuse the branch if it exists),
   copy `.claude/settings.local.json` from `~/work/kanna` into it, and run
   `bun install --frozen-lockfile` there.
2. Reproduce the issue first. If the code at the base commit already behaves as
   the issue asks, comment the evidence, add `ksep:noop`, release the claim and
   stop.
3. Write the failing test through the public seam (`kanna-test` skill), then the
   smallest change that passes it. Follow `kanna-design` and the hard rules in
   `CLAUDE.md`. Run `/c3 change` if a boundary changed.
   For a low-risk research issue, if the change turns out to need a path in
   `.github/CODEOWNERS`, stop: comment why, add `ksep:blocked`, and leave it for the
   owner.
   A slack ratchet is not a blocker. When `check:arch` reports a population that
   "dropped to N", a module now under the threshold, or `lint:limits` reports a
   slack ceiling, lower that pin in the same pull request: set the `max:` value in
   `src/ops/architecture/budget.ts` to the reported N, delete the
   `MODULE_ALLOWANCES` entry, or lower the ceiling in both `lint.config.ts` and
   `LINT_LIMIT_PINS`. Change nothing else in those two files: `ksep-guard` allows
   a diff to them only when every changed line lowers a pin number or deletes a
   `MODULE_ALLOWANCES` entry. Never put back a mock, a cast or code to keep a
   count steady.
4. Run on the base commit and on your branch: `bun run check`, `bun run
   check:arch`, `bun run lint:limits`, `bun run lint:usestate`, `bun run test`,
   and the issue's acceptance commands. A test that fails the same way on base and
   branch is an environment failure, not yours; list it. For a performance claim, run the workload
   alternately on base and branch at least five times each after one warmup and
   report the median and spread; do not report a p99 from fewer than 100 samples.
5. Count production lines with the exclusions in `src/ops/architecture/budget.ts`
   (`PRODUCTION_EXCLUDES`).

## Pull request

Push `ksep/issue-<n>` and open the pull request with `Closes #<n>`, the base
commit, a table of every check with its result on base and branch, the
production-line delta, affected providers and which were verified live, and
anything left unverified. Then remove `ksep:claimed` and comment
`ksep-release run=<id>`.

## When blocked

Comment the exact blocker, add `ksep:blocked`, comment `ksep-release run=<id>`,
and stop. Do not retry in the same fire.

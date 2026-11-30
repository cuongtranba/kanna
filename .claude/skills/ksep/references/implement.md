# KSEP implementation run

Phase 2 and later only. One issue per fire, worked in its own worktree, ending in a
pull request the owner reviews. The run never merges.

## Preconditions (stop at the first failure)

1. The constitution's status line authorizes Phase 2 or later.
2. Every `gh` and `git` call acts as the implementation app, not the owner: run
   `export GH_TOKEN=$(ksep-gh-token implement)` first (inside the KSEP container
   this asks `ksep-tokens`; git pushes already use it), then
   `gh api installation/repositories --jq '[.repositories[].full_name]'` must print
   only `cuongtranba/kanna`. The token lasts one hour; mint a new one when it
   expires. Never print it.
3. No other KSEP pull request is open and unreviewed (`gh pr list --repo
   cuongtranba/kanna --search "head:ksep/"`).

## Pick one issue

An issue is eligible only when it is open, carries `ksep:ready`, and the most
recent `labeled` event for `ksep:ready` in
`gh api repos/cuongtranba/kanna/issues/<n>/timeline` was made by the repository
owner. The label alone proves nothing. Skip issues carrying `ksep:claimed` with a
claim comment younger than three hours, or with an open pull request from branch
`ksep/issue-<n>`. Take the oldest remaining issue.

## Claim

Add `ksep:claimed` and a comment `ksep-claim run=<cron run id> base=<sha>
at=<ISO time>`. Re-read the comments; continue only if your claim is the newest
claim after the newest `ksep-release` comment. The claim is recoverable state for
one job on one host, not a lock: the cron overlap guard is what keeps two runs
apart.

## Work

1. `git fetch origin`, then `git worktree add -b ksep/issue-<n>
   <worktrees-dir>/ksep-issue-<n> origin/main`. Reuse the branch if it exists.
2. Reproduce the issue first. If the code at the base commit already behaves as
   the issue asks, comment the evidence, add `ksep:noop`, release the claim and
   stop.
3. Write the failing test through the public seam (`kanna-test` skill), then the
   smallest change that passes it. Follow `kanna-design` and the hard rules in
   `CLAUDE.md`. Run `/c3 change` if a boundary changed.
4. Run on the base commit and on your branch: `bun run check`, `bun run
   check:arch`, `bun run lint:limits`, `bun run lint:usestate`, `bun run test`,
   and the issue's acceptance commands. For a performance claim, run the workload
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

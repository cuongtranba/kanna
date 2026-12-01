# KSEP research run

The research run looks for evidence-backed problems and opportunities in Kanna and
files them as GitHub issues through the `kanna-ksep-research` app (Phase 1b). It
never edits code, pushes, comments on pull requests or changes anything but the
issues it files.

## Preconditions

- The constitution's status line authorizes Phase 1b or later. If it says only
  Phase 1a, write the drafts in the final message and file nothing.
- `git fetch origin` succeeds; record `git rev-parse origin/main` as the base.
- Model and effort are pinned by the cron job; do not change them.
- Run every GitHub command as `ksep-gh research <gh arguments>`, for example
  `ksep-gh research issue list --repo cuongtranba/kanna`. The wrapper fetches the
  research app's token inside the `gh` process, so no token ever appears in a
  command, a variable or the transcript. Never call `ksep-gh-token` yourself and
  never put a token in a command. That identity can read the repository and write
  issues, nothing else.

## Sources, in this order

1. Internal: open issues labelled `performance` (the perf-alert workflow files
   them), red CI runs on `main` from the last day (`gh run list --repo
   cuongtranba/kanna --branch main --status failure`), and open `ksep:*` issues.
2. Upstream releases and documentation for what Kanna is built on: the Claude Agent
   SDK and Claude Code CLI, the Codex CLI, the Antigravity CLI (`agy`), OpenRouter,
   Bun, Vite+, React and the MCP specification.
3. Engineering discussion (Hacker News, Reddit, X) and competing open-source agent
   front ends, only as pointers to verify against 1 and 2 and the code.

## For each candidate

1. Confirm it applies to the code at the base commit: the owning C3 component
   (`c3x lookup <file>`), a `file:line`, and a reproduction or measurement.
2. Search for duplicates: `ksep-gh research issue list --repo cuongtranba/kanna --state all
   --search "<distinctive terms>"`, open and closed pull requests, and
   `rg -l "<terms>" .c3/adr`. A match ends the candidate; mention it instead.
3. Rank by value, strength of evidence, risk and cost. Prefer deleting redundant
   code, then adopting a native SDK capability, then reuse, then simplification,
   then extension. A new module comes last.
4. Decide the risk: list the files the fix will change, and match them against
   `.github/CODEOWNERS` at the base commit: `cat .github/CODEOWNERS | sed -e 's/#.*//' |
   awk 'NF { print $1 }' > /tmp/protected`, then pipe the paths, one per line, to
   `git -c core.excludesFile=/tmp/protected check-ignore --no-index --stdin`.
   Any match makes it `high`, as does a fix you cannot pin to files. Otherwise it is
   `low`. A low-risk issue is implemented without the owner choosing it, so be
   conservative.
5. Draft it with the `github-issue` skill's bug or feature template, then add the
   `## KSEP evidence` block below. The owner approved filing in Phase 1b, so skip
   that skill's step 6 (asking before filing).

## KSEP evidence block

```markdown
## KSEP evidence
- Sources: <URL, date seen, version>, one per line
- Base commit: <sha>
- Owner: <c3 id and title>; code: <file:line>
- Baseline: <command and the numbers it printed>
- Affected providers: <provider list from the registry, or none and why>
- Risk: <low or high>; files to change: <paths>; CODEOWNERS matches: <none or the paths>
- Acceptance: <exact commands and the result that proves it>
- Not in scope: <what this issue must not change>
- Rejected alternatives: <alternative and why>
- Duplicate search: <the queries run and what they returned>
<!-- ksep:fp=<sha256 of owner + file + mechanism> -->
```

## Output

File at most three issues, best first: `ksep-gh research issue create --repo cuongtranba/kanna
--title <title> --label ksep:draft --label <bug|enhancement|performance>
--body-file <file>`, with the body written to a file first. The final message lists
each issue's number, title and risk, the candidates dropped and why, and the
sources checked. A day with no issue is a valid result.

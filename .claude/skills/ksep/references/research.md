# KSEP research run

The research run looks for evidence-backed problems and opportunities in Kanna and
writes them as issue drafts. In Phase 1a it publishes nothing: the drafts are the
run's final message. Publishing (Phase 1b) needs the owner's separate approval and
the issues-only identity.

## Preconditions

- The constitution's status line authorizes Phase 1a or later.
- `git fetch origin` succeeds; record `git rev-parse origin/main` as the base.
- Model and effort are pinned by the cron job; do not change them.
- Phase 1b only: before `gh issue create`, run `export GH_TOKEN=$(ksep-gh-token research)`
  so the issue is filed by the research app. That identity can write issues and
  nothing else.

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
   (`c3x lookup <file>` where c3x is installed; inside the KSEP container read
   `.c3/code-map.yaml` instead), a `file:line`, and a reproduction or measurement.
2. Search for duplicates: `gh issue list --repo cuongtranba/kanna --state all
   --search "<distinctive terms>"`, open and closed pull requests, and
   `rg -l "<terms>" .c3/adr`. A match ends the candidate; mention it instead.
3. Rank by value, strength of evidence, risk and cost. Prefer deleting redundant
   code, then adopting a native SDK capability, then reuse, then simplification,
   then extension. A new module comes last.
4. Draft it with the `github-issue` skill's bug or feature template, then add the
   `## KSEP evidence` block below. Skip that skill's step 6 (asking to file):
   in Phase 1a nothing is filed.

## KSEP evidence block

```markdown
## KSEP evidence
- Sources: <URL, date seen, version>, one per line
- Base commit: <sha>
- Owner: <c3 id and title>; code: <file:line>
- Baseline: <command and the numbers it printed>
- Affected providers: <provider list from the registry, or none and why>
- Risk: <low or high; high when it touches a CODEOWNERS path>
- Acceptance: <exact commands and the result that proves it>
- Not in scope: <what this issue must not change>
- Rejected alternatives: <alternative and why>
- Duplicate search: <the queries run and what they returned>
<!-- ksep:fp=<sha256 of owner + file + mechanism> -->
```

## Output

At most three drafts, best first, each with its title, labels (`ksep:draft` plus
the github-issue skill's type label) and body. If nothing qualifies, say so and
list the sources checked. A day with no draft is a valid result.

# KSEP research run

The research run looks for evidence-backed problems and opportunities in Kanna and
files them as GitHub issues through the `kanna-ksep-research` app (Phase 1b). It
never edits code, pushes, comments on pull requests or changes anything but the
issues it files.

## Contents

- Preconditions
- Pass 1: survey every source before verifying anything
- Pass 2: rank, then verify the best candidates
- KSEP evidence block
- Output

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

## Pass 1: survey every source before verifying anything

Go through every source below, in order, before verifying any candidate. Look only at
what changed since Kanna's pinned version or in the last seven days. For each change
that might matter to Kanna, check its relevance with a quick `rg` at the base commit and
add one line to a shortlist: source, what changed, the Kanna file it may touch, and a
rough value. Do no reproduction, measurement or deep code reading in this pass.

| Group | Source | How |
| --- | --- | --- |
| Internal | Open `performance` issues, red CI runs on `main` from the last day, open `ksep:*` issues | `ksep-gh research issue list …`, `ksep-gh research run list --repo cuongtranba/kanna --branch main --status failure` |
| Claude | Agent SDK and Claude Code releases | `ksep-gh research api 'repos/<owner>/<repo>/releases?per_page=10'` for `anthropics/claude-agent-sdk-typescript` and `anthropics/claude-code`, newer than the `package.json` pins; docs on `docs.claude.com` |
| Codex | Codex CLI releases | the same releases API for `openai/codex`; `developers.openai.com` |
| Antigravity | `agy` release notes | no public repository is known; if no reachable page has them, record it as unreachable |
| OpenRouter | API changes | `openrouter.ai` docs and changelog |
| Runtime and build | Bun, Vite+, React, Node | the releases API for `oven-sh/bun`, `voidzero-dev/vite-plus`, `facebook/react`; `registry.npmjs.org` for versions |
| MCP | Specification changes | `modelcontextprotocol/modelcontextprotocol` releases; `modelcontextprotocol.io` |
| Discussion | Hacker News and Reddit threads about the above | `hn.algolia.com` search API; `old.reddit.com` search; X is not reachable from the container |
| Competing front ends | Open-source agent UIs | GitHub search for recently active agent UI repositories; only as pointers |

Use the releases API rather than `gh release`, which the deny rules block. A source
that fails twice is recorded as unreachable with the error; do not keep retrying it. Pass 1 is finished only when every row has either shortlist lines, a note
that nothing relevant changed, or an unreachable note.

## Pass 2: rank, then verify the best candidates

Rank the whole shortlist by value, strength of evidence, risk and cost. Prefer deleting
redundant code, then adopting a native SDK capability, then reuse, then simplification,
then extension; a new module comes last. Verify candidates in rank order until three
are filed or the shortlist is exhausted. Drop a candidate as soon as it needs a live
signed-in session, a credential you do not have, or more than about a third of the
run; record why and move to the next.

For each candidate you verify:

1. Confirm it applies to the code at the base commit: the owning C3 component
   (`c3x lookup <file>`), a `file:line`, and a reproduction or measurement.
2. Search for duplicates: `ksep-gh research issue list --repo cuongtranba/kanna --state all
   --search "<distinctive terms>"`, open and closed pull requests, and
   `rg -l "<terms>" .c3/adr`. A match ends the candidate; mention it instead.
3. Decide the risk: list the files the fix will change, and match them against
   `.github/CODEOWNERS` at the base commit: `cat .github/CODEOWNERS | sed -e 's/#.*//' |
   awk 'NF { print $1 }' > /tmp/protected`, then pipe the paths, one per line, to
   `git -c core.excludesFile=/tmp/protected check-ignore --no-index --stdin`.
   Any match makes it `high`, as does a fix you cannot pin to files. Otherwise it is
   `low`. A low-risk issue is implemented without the owner choosing it, so be
   conservative.
4. Draft it with the `github-issue` skill's bug or feature template, then add the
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
--body-file <file>`, with the body written to a file first. The final message has:

- the issues filed, each with number, title and risk;
- a coverage table with one row per Pass 1 source: checked, nothing relevant, or
  unreachable and why;
- the whole shortlist, each line marked filed, dropped (and why) or not reached.

A day with no issue is a valid result.

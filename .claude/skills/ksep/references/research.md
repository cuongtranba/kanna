# KSEP research run

The research run looks for evidence-backed problems and opportunities in Kanna and
files them as GitHub issues through the `kanna-ksep-research` app (Phase 1b). It
fires three times a day and files the two or three most valuable issues it can
verify each time. It never edits code, pushes, comments on pull requests or changes anything but the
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

Survey with the script, not by hand. It fetches every source below in parallel, tries
each one twice, and writes one digest in about ten seconds; fetching them one command at
a time took four to six minutes of the run. Check out the base and run the script from
it, so the script is the one on `origin/main`:

```sh
git worktree add --detach /tmp/ksep-base <base sha>
bash /tmp/ksep-base/.claude/skills/ksep/scripts/survey.sh /tmp/ksep-base
```

Read `/tmp/ksep-survey/survey.md` once. Its status table names each source as `ok` or
`unreachable` with the error; record an unreachable source as it is and do not fetch it
again. Fetch by hand only to read past a truncated release note (the digest gives its
URL) or to open a page a release note points to.

| Group | Source | What the digest holds |
| --- | --- | --- |
| Internal | Open `performance` and `agent-fix` issues, KSEP issues, red CI runs on `main` from the last day, recent pull requests | `ksep-gh research` issue, run and pull request lists |
| Claude | Agent SDK and Claude Code releases | releases of `anthropics/claude-agent-sdk-typescript` newer than the `package.json` pin, and of `anthropics/claude-code` |
| Codex | Codex CLI releases | releases of `openai/codex` |
| Antigravity | `agy` release notes | `antigravity.google/changelog`; no public repository is known |
| OpenRouter | API changes | dated entries of `openrouter.ai/docs/changelog.md` and models added to `/api/v1/models` |
| Runtime and build | Bun, Vite+, React, the MCP SDKs | releases of `oven-sh/bun`, `voidzero-dev/vite-plus`, `facebook/react`; pin against latest from `registry.npmjs.org` |
| MCP | Specification changes | releases of `modelcontextprotocol/modelcontextprotocol` |
| Discussion | Hacker News threads about the above | `hn.algolia.com` stories whose titles name a source; X is not reachable from the container |
| Discussion | Reddit threads about the above | not in the digest: search with the `mcp-reddit` tools, see below |
| Competing front ends | Open-source agent UIs | GitHub repository search, recently pushed; only as pointers |

Every list covers what changed since Kanna's pinned version or in the last seven days.
For a manual fetch, use the releases API rather than `gh release`, which the deny rules
block.

Reddit refuses requests that are not signed in, so the script cannot fetch it. Search it
with `mcp__mcp-reddit__reddit_search_posts`, once for `Claude Code subreddit:ClaudeAI` and
once for `Claude Agent SDK`, both calls in one message, and open a thread with
`mcp__mcp-reddit__reddit_get_post` only when its title names a change that might matter
to Kanna. These two tools read through the owner's logged-in Reddit session under a
read-only grant; the server's other tools are denied, so do not call them. If the tools
are missing or a call fails, record Reddit as unreachable with the error and go on.

From the digest, build the shortlist. For each change that might matter to Kanna, check
its relevance with a quick `rg` at the base commit, running all of these checks in one
message rather than one per turn, and add one line: source, what changed, the Kanna file
it may touch, and a rough value. Do no reproduction, measurement or deep code reading in
this pass. Pass 1 is finished only when every row of the status table, and Reddit, has either
shortlist lines, a note that nothing relevant changed, or an unreachable note.

## Pass 2: rank, then verify the best candidates

Rank the whole shortlist by value, strength of evidence, risk and cost. Prefer deleting
redundant code, then adopting a native SDK capability, then reuse, then simplification,
then extension; a new module comes last. Earlier fires today and the days before
already filed their best finds; they are in the digest's KSEP issue list, so leave
those out and rank what is left. Verify candidates in rank order until three are
filed or the shortlist is exhausted; aim for two or three, but never file a weak
candidate to reach a count. Drop a candidate as soon as it needs a live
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
   `low`. A ratchet pin the fix will make slack does not count: the implementation
   run lowers it. A low-risk issue is implemented without the owner choosing it, so be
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

A fire with no issue is a valid result.

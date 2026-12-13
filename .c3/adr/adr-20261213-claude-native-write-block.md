---
id: adr-20261213-claude-native-write-block
c3-seal: 65a2d7e7fef1f41f7dd56e050e4d6e63a9ebe12a92b123c77186d856f6f79872
title: claude-native-write-block
type: adr
goal: For a project with the Workspace harness boundary, confine Claude's file-tool writes with Claude Code's own `permissions.blockWritesOutsideWorkingDirectories` instead of Kanna's PreToolUse write check, so the files Claude Code keeps for the session (plan mode's plan file, the project's auto memory) stay writable while every other write outside the boundary is still refused.
status: proposed
date: "2026-12-13"
---

## Goal

For a project with the Workspace harness boundary, confine Claude's file-tool writes with Claude Code's own `permissions.blockWritesOutsideWorkingDirectories` instead of Kanna's PreToolUse write check, so the files Claude Code keeps for the session (plan mode's plan file, the project's auto memory) stay writable while every other write outside the boundary is still refused.

## Context

adr-20261209-harness-boundary-in-code confined Workspace writes with the SDK sandbox for commands and a PreToolUse hook in claude-boundary.ts that denied Edit, Write, MultiEdit and NotebookEdit outside the boundary's write roots. The hook knows nothing of Claude Code's own session files, so in a bounded project it denied the plan file under the Claude config folder, which plan mode names as the only file the model may edit, and every auto-memory write, each with a hint to widen the boundary. Claude Code 2.1.346, bundled by the pinned SDK 0.3.346, has a native setting that refuses file-tool writes outside the working directories in every permission mode and lets the session's own files through. The setting sits under `permissions` in Settings; at the top level Claude Code ignores it.

## Decision

claude-boundary.ts gains claudeWorkingDirectories(boundary, cwd, additionalDirectories, fs). For a workspace boundary it makes every write root other than the cwd an additionalDirectories entry and returns inline settings `permissions.blockWritesOutsideWorkingDirectories: true` with `permissions.workingDirectoriesAsGiven` set to the real paths of the cwd and those directories. claude-session-start.ts passes both through the existing initialize settings delivery. The PreToolUse hook stops judging file tools for a workspace boundary, so one guard owns each write, and keeps the WebFetch domain check. A path-confined (subagent) boundary is unchanged: its cwd can lie outside its allowed paths, so it keeps the hook. The settings are typed with the SDK Settings type, so a misplaced key fails the type check.

## Affected Topology

| Entity | Type | Why affected | Evidence | Governance review |
| --- | --- | --- | --- | --- |
| c3-0 | system | N.A - named only to complete the top-down descent | c3-0#n3@v1:sha256:c9f10a833b3e499d1329f9637c65ac8e7c7b9f78b6210e91ff3f44b8d31e38bc "${GOAL}" | none |
| c3-2 | container | N.A - named only to complete the top-down descent | c3-2#n12968@v1:sha256:87984e312939cc03eed326c220cafc5c1bc82c40e789678100477a162a4901ce "Run the local Bun backend: serve HTTP+WebSocket on localhost, coordinate Claude + Codex agent turns, persist events, and broadcast derived read models." | none |
| c3-210 | component | Session start applies the boundary; claude-boundary.ts now derives working directories and inline settings and its hook no longer judges workspace writes | c3-210#n13520@v1:sha256:ca6753652cc74facb772fe9c0b2c181c8ccf8285292b29d8bde2240ded58671b "Drive turn lifecycle across providers: start/cancel/resume Claude + Codex sessions, emit normalized transcript events." | ref-provider-adapter: the boundary is still one HarnessBoundary mapped per provider; Codex is untouched |

## Compliance Refs

| Ref | Why required | Evidence | Action |
| --- | --- | --- | --- |
| ref-provider-adapter | The boundary stays one HarnessBoundary that each provider maps; only the Claude mapping changes | ref-provider-adapter#n16406@v1:sha256:6c354267518fab769e6ba895dc71c3d27f8216ea10e1cb84a52a488e8ff7e972 "Normalize Claude Agent SDK and Codex App Server into one transcript + tool-call model so the UI never branches on provider." | comply |
| ref-colocated-bun-test | claude-boundary.ts gains its own colocated test | ref-colocated-bun-test#n16272@v1:sha256:21109196beee9320d022834bf1118ff1f09000f2d2b1009e74dd42bb16896135 "Tests sit next to the file under test, named *.test.ts(x), and run on Vitest through vp test inside the Bun runtime — no separate test directory, no second runn" | comply |
| ref-event-sourcing | c3-210 writes transcript events, so the change was checked against it: it appends no new event and changes no persisted shape | ref-event-sourcing#n16340@v1:sha256:1ff5f5fcbeeb85e1ccfe24b3e3e63babaec81436d2a50381b8e0b560132fd0aa "Every state mutation is first captured as an immutable event appended to a JSONL log; system state is derived by replay + periodic snapshot compaction." | review |
| ref-tool-hydration | A refused write now arrives as Claude Code's tool error instead of a hook denial, and both normalize as a failed tool result | ref-tool-hydration#n16510@v1:sha256:376e5fee261bd3b463633f19523020439854d9bd11ddc28ff5cffe12d8ed485e "Provider tool calls (Read, Edit, Bash, plan, diff, ...) are normalized into unified transcript entries by src/shared/tools.ts before rendering." | review |

## Compliance Rules

| Rule | Why required | Evidence | Action |
| --- | --- | --- | --- |
| rule-colocated-bun-test | The new claude-boundary.test.ts sits next to claude-boundary.ts and imports from vite-plus/test | rule-colocated-bun-test#n16609@v1:sha256:48dcb9602c7cfb6e2a8b3933fc13f87f51f51520d2d99aaa9ab9569233ccff2b "Every Kanna test must sit next to the file under test, share its basename" | comply |

## Alternatives Considered

| Alternative | Rejected because |
| --- | --- |
| Exempt the plans folder and the auto-memory folder in the hook | Copies Claude Code's private path rules into Kanna, and breaks when plansDirectory or repository settings move them |
| Point plansDirectory inside the project | Puts plan files in the user's repository and does not fix auto memory |
| Keep the hook beside the native setting | Two guards on the same write, and the hook would still refuse the session files |

## Risks

| Risk | Mitigation | Verification |
| --- | --- | --- |
| The refusal text is Claude Code's, which suggests /add-dir instead of the Harness boundary menu | The wiki harness profile page explains the boundary | Wiki page updated in the same change |
| Claude Code settings files inside the project become unwritable by file tools in a Workspace project | Documented on the harness profile page; Full access lifts it | Probe against the real CLI refused the write |
| A card worktree folder created after the session starts is not a working directory of that session | Sessions started later see it; the sandbox still bounds commands | Probe showed a missing additional directory does not stop startup |

## Verification

| Check | Result |
| --- | --- |
| bun run test src/server/claude-boundary.test.ts src/server/claude-session-start.test.ts | pass |
| Real Claude Code 2.1.346 against a scripted local Messages API: outside, .., symlinked-folder and dangling-link writes refused; project, stack folder, plan file and auto-memory writes allowed | pass |

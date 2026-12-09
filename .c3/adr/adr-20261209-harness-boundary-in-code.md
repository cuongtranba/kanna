---
id: adr-20261209-harness-boundary-in-code
c3-seal: 06ec2b6c63c7e2eba354d4c3f9eead8ddef2a94808a137de1c67dcb7cf16f1ff
title: harness-boundary-in-code
type: adr
goal: 'Make the boundary agents run inside a per-project setting that Kanna enforces in code: a project has a harness profile (boundary workspace or full, network, prompt sections, identity, new-chat defaults, unattended time budget), and a workspace boundary confines Claude and Codex writes to the project, its Kanna worktrees and its stack folders with a sandbox plus a deterministic file-tool guard, instead of trusting prompt text or the permission mode. A subagent limited to allowedPaths gets its tools back inside a sandbox of its own paths.'
status: proposed
date: "2026-12-09"
---

## Goal

Make the boundary agents run inside a per-project setting that Kanna enforces in code: a project has a harness profile (boundary workspace or full, network, prompt sections, identity, new-chat defaults, unattended time budget), and a workspace boundary confines Claude and Codex writes to the project, its Kanna worktrees and its stack folders with a sandbox plus a deterministic file-tool guard, instead of trusting prompt text or the permission mode. A subagent limited to allowedPaths gets its tools back inside a sandbox of its own paths.

## Context

Every project ran with the same boundary. Claude started in bypassPermissions for any non-root user and canUseTool allowed everything except AskUserQuestion and ExitPlanMode. Codex ran with approvalPolicy never and sandbox danger-full-access, and the thread's approval handler declined by default because nothing ever answered it. A path-confined subagent was confined by removing its Read, Edit, Write and Bash tools through a closed PATH\_CONFINED\_TOOLSET, so confinement was a property of what it could not do. The always-on prompt sections (Generative UI, Mermaid rules, the Workflow paragraph, the coding-agent identity line) and the model defaults were global. The Anthropic post on unhobbling agent harnesses says to keep structure that enforces a boundary and loosen the rest; Kanna's boundary was the loosest part.

## Decision

A project_harness_set event, next to project\_instructions\_set, holds the profile; src/shared/harness-profile.ts owns its vocabulary, defaults and helpers, and harness-profile.schema.ts owns its validation. A project with no profile event behaves exactly as before (boundary full, every section on, coding identity). A project created after this change gets a profile in the same append as project\_opened: full access unless the app setting workspaceBoundaryForNewProjects (off by default) is on and this machine can run the Claude sandbox, in which case workspace. claude-sandbox-support.adapter.ts checks that for real when the project is created (bubblewrap and socat on PATH on Linux, always on macOS, never on native Windows); newProjectHarness combines the two facts, and EventStore takes the result as a defaulted port that server.ts wires to the setting; reopening a hidden project keeps the profile it had. Existing projects are not migrated.

For a workspace boundary harness-boundary.ts derives one HarnessBoundary (write roots: project root, its .kanna-worktrees folder, the chat's checkout, stack roots; allowed domains or none). Claude maps it in claude-boundary.ts: the SDK sandbox with failIfUnavailable, autoAllowBashIfSandboxed and allowUnsandboxedCommands false, permissionMode acceptEdits with no skip-permissions opt-in, and a PreToolUse hook that denies Edit, Write, MultiEdit and NotebookEdit whose path, resolved through the deepest existing ancestor with realpath so .. and symlinks cannot escape, lies outside the roots. The hook is the gate because acceptEdits never consults canUseTool for an edit inside the working directories. With a network allowlist the sandbox gets strictAllowlist and the hook refuses WebFetch to other hosts. When the sandbox cannot run, CLAUDE\_CODE\_STARTUP\_FAILURE\_RESULTS makes the CLI return a result that the normalizer turns into a message telling the user to install the sandbox or switch the project to full access; there is no fallback to full access. Codex maps it in codex-boundary.ts: workspace-write, approvalPolicy on-request and a per-turn sandboxPolicy with the roots, and an approval request is shown to the user as an ask\_user\_question with Allow once, Allow for this session and Deny, waits for the answer, and declines anything else. Antigravity auto-approves every request itself and cannot be confined, so a boundary refuses to start it.

A path-confined subagent gets confinedBoundary: the sandbox confines its writes to its allowedPaths and keeps its commands from reading the home directory outside them, and the guard confines Read, Glob and Grep to them everywhere, whatever the project boundary is, it keeps the claude\_code preset minus LSP and Monitor, and it cannot delegate, so a child run cannot escape its paths. PATH\_CONFINED\_TOOLSET is deleted.

The project.setHarness command is excluded from the remote MCP surface, because it can lift the boundary. A session respawns when its profile or boundary changes (harnessSpawnKey), so an old session cannot keep wider access than the new setting.

## Affected Topology

| Entity | Type | Why affected | Evidence | Governance review |
| --- | --- | --- | --- | --- |
| c3-210 | component | Session start, spawner, subagent wiring and turn starter derive and apply the boundary; claude-boundary.ts and harness-boundary.ts are new | c3-210#n13406@v1:sha256:ca6753652cc74facb772fe9c0b2c181c8ccf8285292b29d8bde2240ded58671b "Drive turn lifecycle across providers: start/cancel/resume Claude + Codex sessions, emit normalized transcript events." | ref-provider-adapter: both providers map one HarnessBoundary, the UI never branches on provider |
| c3-211 | component | The Codex driver takes a boundary, sends workspace-write, on-request and a sandboxPolicy, and routes approvals to the user | c3-211#n13487@v1:sha256:4b18a555164c24e622a310d778b4c6c3cfced1867fabd8aa0b169ebd14a91753 "Drive the Codex App Server over JSON-RPC: boot, run turns, translate Codex events into coordinator-friendly shapes." | rule-strong-typing: CodexSandboxPolicy is a named type in the protocol file |
| c3-206 | component | EventStore gains project\_harness\_set, setProjectHarness and the creation-time profile; replay keeps a hidden project's profile | c3-206#n13179@v1:sha256:e04d56e73404382bba111d31d12fd30ce75cd0fa5acbb6ba5811a68709533460 "Append events to JSONL, replay on boot, compact to snapshot.json when the log exceeds 2 MB." | ref-event-sourcing: the profile is an event on the projects log with STORE\_VERSION and replays through the same fold |
| c3-301 | component | harness-profile.ts and its schema own the vocabulary once; the system prompt is split into named parts gated by it | c3-301#n15569@v1:sha256:f052cf0299d7d5dbfada18fbbf1a7e952442b4016787c6c30723382112309b38 "Declare core domain types (projects, chats, turns, transcript entries, provider catalog shape) shared by client and server." | ref-strong-typing: one as-const tuple per vocabulary, types and schema derived from it |
| c3-115 | component | The sidebar project menu gains Harness and a dialog that edits the profile | c3-115#n12296@v1:sha256:55ff85bd7e08123ceb990d355fef4d00d2c8d3638acd072d817d80d3383ef86f "Provide the composer and chat chrome: input dock, provider/model/effort pickers, attachment controls, queued message alignment." | rule-zustand-store: the dialog draft is a scoped store with named intent actions |

## Work Breakdown

| Area | Detail | Evidence |
| --- | --- | --- |
| Profile | harness-profile.ts, harness-profile.schema.ts, project\_harness\_set event, replay, creation-time profile, project.setHarness | event-store-harness.test.ts, commands.test.ts |
| Claude | claude-boundary.ts, harness-boundary.ts, session start options, spawner respawn key, subagent wiring | claude-session-start.test.ts, harness-boundary.test.ts, claude-subagent-wiring.test.ts |
| Codex | codex-boundary.ts, thread and turn policy, approval round trip | codex-app-server.test.ts |
| Prompt | kanna-system-prompt.ts parts, turn-end-guards.ts section switches | kanna-system-prompt.test.ts, turn-end-guards.test.ts |
| Defaults | project model and effort in resolveTurnProviderSettings and the new-chat composer, unattended budget for cron and loops | claude-send-command.test.ts, cron/fire.test.ts, claude-loop-commands.test.ts |
| UI and docs | HarnessDialog.tsx, wiki guide harness-profile.md, security and providers pages | HarnessDialog.test.tsx |

## Alternatives Considered

| Alternative | Rejected because |
| --- | --- |
| Enforce the boundary in canUseTool | acceptEdits never consults canUseTool for an Edit inside the working directories, and a PreToolUse hook runs before every call in every mode, which is how the loop guard already gates tools |
| Keep removing tools to confine subagents | A subagent confined by what it cannot do cannot read, edit or run anything, so every path-limited subagent was a text-only agent; the sandbox plus the guard confine what it can do |
| Migrate existing projects to workspace | It would change the behaviour of every project on upgrade and fail on machines without a sandbox; existing projects keep full access until their owner chooses |
| Approve Codex requests with a Kanna policy | The user is the only party that can say whether stepping outside the sandbox is wanted, and the ask\_user\_question UI already parks and resumes such a request |

## Risks

| Risk | Mitigation | Verification |
| --- | --- | --- |
| The sandbox is unavailable, for example native Windows or Linux without bubblewrap or socat | A new project gets workspace only when the opt-in setting is on and the sandbox is present, so the default never meets this; a project switched to workspace by hand still ends the session with an explanatory message through failIfUnavailable and never runs unconfined | claude-message-normalizer.test.ts, claude-sandbox-support.adapter.test.ts |
| An MCP server or a tool the guard cannot see writes outside the roots | The profile page states that custom MCP servers run unconfined; confined subagents lose LSP and Monitor | harness-profile.md |
| A boundary change leaves a warm session with the old access | harnessSpawnKey is part of the respawn test | claude-session-spawner.test.ts |

## Verification

| Check | Result |
| --- | --- |
| bun run test src/server/claude-session-start.test.ts src/server/codex-app-server.test.ts src/server/event-store-harness.test.ts src/server/harness-boundary.test.ts src/shared/kanna-system-prompt.test.ts | covers the workspace options, the guard, the Codex policy and approvals, replay and the prompt gates |
| bun run check:arch | no pin raised |

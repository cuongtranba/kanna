---
id: adr-20261231-cloud-session-prompts
c3-seal: b8040ccadd8e06e2a12c459582c3642db4853e517ca233a5380e2351129250ed
title: cloud-session-prompts
type: adr
goal: Answer the permission prompts and questions of a Claude cloud session from the Kanna chat that started it, so a cloud run no longer waits for an answer that can only be given on claude.ai.
status: done
date: "2026-12-31"
---

## Goal

Answer the permission prompts and questions of a Claude cloud session from the Kanna chat that started it, so a cloud run no longer waits for an answer that can only be given on claude.ai.

## Context

On 2026-12-31 the cloud session of chat 6e1c201e asked "Claude wants to delete a routine" at 03:36:25 UTC and waited until the owner answered on claude.ai at 03:40:07, while the chat in Kanna looked busy. The watch in c3-251 reads the pushed branch and the teleport events of the session. A permission prompt is in neither: it is a can_use_tool control request on the event stream of the session.

Claude's documentation says a cloud session runs in Accept edits, Plan or Auto and ignores bypass permissions from flags and settings, and this prompt is marked ask-only by policy, so no launch option removes it. The owner chose on 2026-12-31 that Kanna follows the rule it has for agents on this machine.

A throwaway session on 2026-12-31 confirmed the shapes against the live service: GET /v1/sessions/{id}/events pages with after_id and carries the control requests, their answers and cancellations; POST to the same path with a control_response answers a prompt, for allow and for deny; the AskUserQuestion tool arrives as the same kind of request under its own tool name.

## Decision

Every five seconds the watch also reads the new events of the session through CloudCli.readPrompts and keeps the prompts that have no answer. Where isBypassPermissionsAllowed says this machine runs agents without asking, a permission prompt is allowed by Kanna and named in the chat. Elsewhere it is parked in the pending tool slot as an AskUserQuestion with Allow and Deny, so the run gives its slot back while it waits. A prompt whose tool is AskUserQuestion or ExitPlanMode is never answered by Kanna: it is asked under the tool id the session gave it, and the answer is turned into a verdict by the function a local session uses. A cron run that would have to ask is denied with the reason that nobody watches.

While a card waits, the watch keeps reading the events. When the prompt is answered or cancelled elsewhere, the card is withdrawn through an abort signal on AskUser and no answer is sent. The open prompts are derived from the events on every start of the watch, so nothing about them is stored on the cloud run. A refusal to show the events ends the reading for that watch and leaves the run as it was before this change.

## Affected Topology

| Entity | Type | Why affected | Evidence | Governance review |
| --- | --- | --- | --- | --- |
| c3-251 | component | The watch of a cloud run reads a third source and writes an answer to Claude | c3-251#n16897@v1:sha256:5eee37e2f9ed5ed2bd79661178a08980871e43a46c020cdcee7778ec7f122004 | ref-side-effect-adapter: the read and the post live in cloud-cli.adapter.ts behind the CloudCli port; ref-provider-adapter: the coordinator still sees one HarnessTurn; ref-event-sourcing: no new event, the open prompts are derived |

## Alternatives Considered

| Alternative | Rejected because |
| --- | --- |
| Start the session in bypass permissions | Claude cloud does not offer that mode and ignores it from flags and settings |
| Start the session in Auto mode | A prompt that policy marks ask-only still asks, and the 2026-12-31 prompt was one |
| Only say in the chat that the session waits | The owner still has to open claude.ai, which is the reported problem |
| Read pending_actions of the session record | Its shape for a permission prompt was not observed, and the event stream also says when a prompt was answered elsewhere |
| A setting for always allow | The rule for agents on this machine already answers that question, and a second owner of it would drift |

## Risks

| Risk | Mitigation | Verification |
| --- | --- | --- |
| Claude changes or removes the undocumented events endpoint | A refusal ends the reading for that watch, a failed read is retried, and a failed answer is said in the chat with the advice to answer in Claude | bun run test src/server/cloud-runs |
| Kanna allows something the owner would have refused | It happens only where local agents already run without asking, every allowed prompt is named in the chat, and questions for the user are never answered | cloud-runs tests for both rules |
| A card stays open after the prompt was answered in Claude | The watch reads the events while the card waits and withdraws it | cloud-runs test for a prompt answered in Claude |

## Verification

| Check | Result |
| --- | --- |
| bun run test src/server/cloud-runs | 27 tests pass; the six new ones failed before the implementation |
| A throwaway live cloud session on 2026-12-31 | A question was answered and a permission prompt was denied through the endpoint, and the session went on |
| CloudCli.readPrompts against the two live sessions | Read the prompt of 03:36:25 and both prompts of the throwaway session, all settled |
| bun run lint, bun run typecheck, bun run check:arch | Pass |

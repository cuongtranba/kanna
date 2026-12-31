---
id: adr-20261231-cloud-session-two-way
c3-seal: 357d5433ae0d1f7504571d7388b5b21273b2c08100ffcf212211342f9a6deb78
title: cloud-session-two-way
type: adr
goal: 'Keep a Kanna chat and its Claude cloud session in step in both directions: a message typed or a question answered in the session on claude.ai reaches the chat, with what the session does next, without a message from Kanna.'
status: done
date: "2026-12-31"
---

## Goal

Keep a Kanna chat and its Claude cloud session in step in both directions: a message typed or a question answered in the session on claude.ai reaches the chat, with what the session does next, without a message from Kanna.

## Context

On 2026-12-31 the cloud session of chat 008220ba handed back with a question at 14:45. The owner answered by typing in Claude, the session worked for 8.5 minutes, and none of it reached Kanna until the owner typed a message there. Kanna to Claude already worked, because every Kanna message goes to the same session. Claude to Kanna had three holes in the watch of c3-251: the hand-back question was a bare wait that read nothing, nobody read the session of a chat whose run had ended, and every user text record was dropped, so a reply appeared without the message that caused it.

The live transcript of that session, read on 2026-12-31, shows a message typed on claude.ai as a user record with string content, the same shape as a prompt Kanna sent, and also shows user records the session writes to itself, such as a task notification in an XML-like tag.

## Decision

The cloud report module, which owns the prompt text, exports the one predicate that says a text was sent by Kanna. A user text record that Kanna did not send and that does not open with a tag becomes a user prompt entry with the new command origin claude\_cloud, which the existing origin chip shows as sent in Claude.

A run in which such a message appears is marked startedIn claude on the cloud run record. Such a run ends with a success result when the transcript says the session ended its turn and no prompt is open, after one more read of the branch, so a hand-back commit pushed just before still ends it with its report. A new Kanna message clears the mark.

The hand-back question waits the way a permission card does: it races the card against a transcript read every five seconds. A message typed in Claude withdraws the card, records Answered in Claude as its result and returns to the watch instead of ending the run. The question card is named after the hand-back commit, so a second question of the same run does not reuse the tool id of the first.

While the run of a chat has ended, run placement follows its session on a loop: every 15 seconds for ten minutes after the last activity, then every minute, for a day. When the session shows something the chat does not, a run with the same run id is recorded as working and started in Claude, and a turn is attached with the code that resumes a cloud turn after a restart. Any watch on the chat resets the follower, so a Kanna message starts it again, and a refusal from Claude stops it until then.

## Affected Topology

| Entity | Type | Why affected | Evidence | Governance review |
| --- | --- | --- | --- | --- |
| c3-251 | component | The cloud watch shows messages typed in Claude, gains a second way to end a turn and follows the session of an idle chat | c3-251#n16931@v1:sha256:dae942f9b83f254e033a4f2c587aec36b7febbc5ada500e496743a402a7c620d | ref-side-effect-adapter: no new IO, the reads go through the CloudCli port that exists; ref-provider-adapter: the coordinator still sees one HarnessTurn; ref-event-sourcing: the mark is a field of the cloud run record and the cursor of the follower is derived from the chat on every start; rule-strong-typing: the origin derives from its zod schema |

## Alternatives Considered

| Alternative | Rejected because |
| --- | --- |
| Tell the owner to send a message in Kanna to fetch the news | That is the reported problem |
| Keep one turn open for as long as the session exists | The chat would look busy for ever and hold a slot of the cloud environment |
| End a turn started in Claude only on a hand-back commit | A session the owner redirects in Claude often never writes that commit, so the turn would never end |
| A new run id for a turn started in Claude | The session still signs its hand-back commit with the id Kanna gave it, so its report and its question would be lost |
| Show every user text record | The prompts Kanna sent would appear twice, and the notices of the session would appear as the words of the owner |

## Risks

| Risk | Mitigation | Verification |
| --- | --- | --- |
| A turn started in Claude ends before its hand-back commit is read | The branch is read once more before the turn ends | bun run test src/server/cloud-runs |
| The follower and a Kanna message start two turns for one chat | The follower skips a busy chat before and after its read, and drops what it read when the run record changed meanwhile | bun run test src/server/cloud-runs |
| Reading idle sessions costs requests to Claude for ever | The cadence slows after ten minutes and stops after a day or on a refusal | Reading the code of turnStartedInClaude |
| A message the owner typed that opens with a tag is not shown | Accepted; the reply of the session is still shown | N.A - accepted |

## Verification

| Check | Result |
| --- | --- |
| bun run test src/server/cloud-runs src/server/run-scheduler | 59 tests pass; each of the three new ones fails with its fix removed |
| The live transcript of the session of chat 008220ba | Typed messages are user records with string content, and a task notification is one too |
| bun run check, bun run check:arch | Pass |

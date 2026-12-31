---
id: adr-20261230-cloud-run-questions
c3-seal: 1201b6f49f032b04990c20e61afca0c59cfc9f390161b8078533a3555000f7bc
title: cloud-run-questions
type: adr
goal: Show the messages, closing answer and questions of a Claude cloud run in every chat, also in a chat whose transcript is larger than one file read allows, and let the owner answer a question of the session in Kanna.
status: done
date: "2026-12-30"
---

## Goal

Show the messages, closing answer and questions of a Claude cloud run in every chat, also in a chat whose transcript is larger than one file read allows, and let the owner answer a question of the session in Kanna.

## Context

On 2026-12-30 a cloud run in a chat with a 2.5 GB transcript failed with ENOMEM while its session kept working. The watch in c3-251 read the whole transcript to learn which messages were already shown, and a single read of more than 2 GiB fails. The answer and the question of the session never reached the chat. Forking the same chat had failed the same way on 2026-12-29.

The live session showed three more gaps. The closing message was written ten seconds after the closing push, where the watch had stopped reading. Text and tool calls of one Claude message share its id, and the store keeps one entry per message id, so a tool call after a text was dropped. The hand-back prompt told every session not to ask, so a decision arrived only as text.

## Decision

The watch reads the chat backwards only to the first record of the cloud session (EventStore.getEntriesSince), because nothing older can come from that session. A fork copies the transcript file instead of loading it. Every entry from a cloud session carries its own id as message id. After the closing commit the watch keeps reading until the session's last message ends its turn, at most one minute.

A session that needs a decision adds a Kanna-Run-Question trailer with the input of AskUserQuestion. Kanna parks it in the existing pending tool slot, so it gives its run slot back, and sends the answer to the same session as a new run of the same turn. The cloud run stays working with awaitsAnswer set while the question is open, so a restart asks it again under the same tool id instead of repeating the report. Cron runs are still told that nobody watches.

## Affected Topology

| Entity | Type | Why affected | Evidence | Governance review |
| --- | --- | --- | --- | --- |
| c3-251 | component | A cloud run can ask a question and ends after the closing message instead of at the closing push | c3-251#n16874@v1:sha256:cff5ef7adec774290c8f343c768f462910aa0cc45c30b8ccfad02d3fb484890a | ref-provider-adapter: the coordinator still sees one HarnessTurn; ref-event-sourcing: awaitsAnswer is stored on the cloud run event |

## Alternatives Considered

| Alternative | Rejected because |
| --- | --- |
| Read the whole transcript in slices | It parses gigabytes on the server's only thread to find ids that can only be in the last part |
| Store the shown record ids on the cloud run | adr-20261230-cloud-session-transcript keeps the entry ids as the only owner of that fact |
| Show the WrapUp tool call of a cloud session as the question | Claude does not document that tool, and the hand-back commit is the channel Kanna already owns |

## Verification

| Check | Result |
| --- | --- |
| bun run test src/server/cloud-runs src/server/event-store.test.ts | Pass; each new test fails when its fix is removed |
| getEntriesSince on the 2.5 GB transcript | 5 ms, where the whole read fails with ENOMEM |

---
id: adr-20261230-cloud-session-transcript
c3-seal: f1171459411f9618c526c669b7f29ff382fea1965efbf35ced0441418f3e56eb
title: cloud-session-transcript
type: adr
goal: Show what a Claude cloud session says and which tools it runs in the Kanna chat while the run still works, by reading the session's transcript from Claude with the sign-in of the Claude CLI, in addition to the watched git branch that ends the turn.
status: done
date: "2026-12-30"
---

## Goal

Show what a Claude cloud session says and which tools it runs in the Kanna chat while the run still works, by reading the session's transcript from Claude with the sign-in of the Claude CLI, in addition to the watched git branch that ends the turn.

## Context

A cloud run in c3-251 is a turn whose only provider stream is a watched branch. claude --cloud starts the session and exits, and Kanna then polls the branch with git ls-remote. The chat therefore stays empty until the first push, while the same session in Claude shows every message and tool call. The owner reported this on 2026-12-30 and compared both screens.

adr-20261229-run-environments rejected reading progress from the session API because that needs the CLI's access token, and recorded on CloudRuns that no token is read. No documented claude command returns the messages of a cloud session: claude -p --cloud with a session id only queues a message. The owner was told on 2026-12-30 that the only live source is the endpoint the CLI itself uses for --teleport, that Claude does not document it, and that Kanna would have to read the CLI's sign-in; the owner chose that route. This ADR records the reversal.

## Decision

The watch of a cloud run reads two sources. The branch stays the only source that ends a turn. Every five seconds while the transcript is readable, CloudCli.readTranscript asks api.anthropic.com for the teleport events of the session and returns Claude session records, which the watch maps with the mapper that session import already uses. A record is added once: entry ids derive from the record uuid, so the entries already in the chat say what was shown, and nothing about the position is stored on the cloud run. The prompts Kanna sent are left out.

The sign-in is read in src/server/signed-in-claude.adapter.ts from the place the CLI stores it: the keychain on macOS, otherwise .credentials.json in the CLI's configuration folder. It is sent only to api.anthropic.com, is never stored by Kanna, never logged and never sent to a client. The OAuth token pool is still not used.

A refusal by Claude (no sign-in, an expired sign-in, an untrusted device, an unknown session) is not an error of the run. The chat says the reason once, the watch falls back to the branch cadence and asks again at that cadence, and the run still ends from its closing commit. Reading by teleport from a scratch folder was rejected because it checks out a branch and costs a model call per read.

## Affected Topology

| Entity | Type | Why affected | Evidence | Governance review |
| --- | --- | --- | --- | --- |
| c3-251 | component | The cloud run gains a second, optional source and its contract on tokens changes | c3-251#n16829@v1:sha256:54205a69fe3931460f93e53b7efce515923a366be759ac54c8fa139e63beb614 | ref-side-effect-adapter: the file, keychain and network reads live in adapter files behind the CloudCli port; ref-provider-adapter: the coordinator still sees one HarnessTurn |

## Alternatives Considered

| Alternative | Rejected because |
| --- | --- |
| Progress written into commit messages | One block of text per push and nothing between pushes; the owner wants what Claude shows |
| claude --teleport into a scratch folder on every read | It checks out the branch and starts a model call each time |
| Store a transcript cursor on the cloud run | The entry ids already say what was shown, so a stored cursor would be a second owner of the same fact |

## Risks

| Risk | Mitigation | Verification |
| --- | --- | --- |
| Claude changes or removes the undocumented endpoint | Any refusal or unreadable answer leaves the run on the branch watch, and the chat says why once | bun run test src/server/cloud-runs |
| The sign-in of the CLI leaves the machine | It is sent to one fixed host over HTTPS and appears in no log line, event or snapshot | Review of src/server/cloud-runs/cloud-cli.adapter.ts |
| The endpoint was not called against a live session before this change shipped | The request and answer shape were taken from the CLI source of version 2.1.112; the owner checks a real run | Owner check on a signed-in machine |

## Verification

| Check | Result |
| --- | --- |
| bun run test src/server/cloud-runs | 14 tests pass, among them messages shown once across a restart and a refusal said once |
| bun run lint and bun run typecheck | Pass |
| A run against a live cloud session | Not done: this change was written where no signed-in Claude CLI exists |

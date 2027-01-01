---
id: adr-20270101-two-part-notifications
c3-seal: 6559299d14c88ab4066a1d7301147c4ac0d9d886fe588f6b992f04eec0dbf1d4
title: two-part-notifications
type: adr
goal: Make every notification one event with two parts, the in-app notification and the device notification, decided by one catalogue, and make the device part arrive on a phone that was asleep, stay subscribed, and stay silent on a device that has Kanna in front.
status: done
date: "2027-01-01"
---

## Goal

Make every notification one event with two parts, the in-app notification and the device notification, decided by one catalogue, and make the device part arrive on a phone that was asleep, stay subscribed, and stay silent on a device that has Kanna in front.

## Context

The browser decided the in-app part in notices.ts and the server decided the device part in push-manager.ts, each with its own events, words and skip rules. Every push was sent with a lifetime of 60 seconds, so a sleeping phone never got it. An expired subscription was deleted and nothing subscribed again. A desktop with Kanna visible behind another window counted as looking, because only page visibility was checked, while a focused page got both a toast and a device notification for any other chat. Chats in starred projects were never passed to the push manager, background failures and updates never reached a device, and Finished was shown in Kanna while background work still ran.

## Decision

src/shared/notifications.ts holds one NOTIFICATIONS catalogue: each kind with its words, tone, whether it makes a toast, and the urgency and lifetime of its device part, with the silenced rule beside it. Both sides read it. The server sends the finished title, body and tag, so the service worker only shows them, and payload v stays 1 so a cached worker keeps working.

A page reports push.setPresence, true only while visible and focused, per connection with a 45 second lease renewed every 20 seconds, so a locked phone stops counting as in front without saying so. A device in front is skipped for every kind, because the in-app part covers it. Pushes carry a topic per tag, so a device that wakes gets the latest state and not a pile.

Attention items from the Inbox registry become background\_failure or problem notifications unless the chat already reports them. An available update is announced once per version, recorded as update\_announced in push.jsonl. On connect push.identifyDevice answers active, expired or removed; an expired device subscribes again by itself and a removed one is forgotten.

## Affected Topology

| Entity | Type | Why affected | Evidence | Governance review |
| --- | --- | --- | --- | --- |
| c3-244 | component | Owns the device part: presence, lifetimes, topics, background failures, updates and subscription state | c3-244#n16694@v1:sha256:220fe1bf915e830207723683dd3c368157ff97de271a6bdd533f53e1e3f43544 | ref-event-sourcing: update\_announced is one more push.jsonl event replayed at boot |
| c3-110 | component | Owns the in-app part and now reports presence and repairs the subscription of its device | c3-110#n13508@v1:sha256:8f62f1ae57c1a5d3a78c69f97f5e7e4a5cef12eb360764dba2aad865dff2ea88 | ref-cqrs-read-models: notices stay derived from the snapshots |

## Alternatives Considered

| Alternative | Rejected because |
| --- | --- |
| Show the device notification everywhere and drop the in-front rule | The user chose only the in-app part while Kanna is in front, and two notices for one event is the complaint |
| Let the page say when it stops being in front, with no lease | iOS freezes a page without running its handlers, so a locked phone would stay in front and lose notifications |
| Clear a phone notification when it is read on a desktop | iOS does not allow a silent push, so it cannot work there |

## Verification

| Check | Result |
| --- | --- |
| bun run test src/server/push src/server/inbox src/server/ws-router src/client/app | Pass |
| bun run typecheck, bun run check, bun run check:arch | Pass |
| bunx playwright test e2e/waiting-notifications.pw.ts | Pass |

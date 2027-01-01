---
id: c3-244
c3-seal: 8542722bc56b51052ec63d7711655148e2acd95ea4fca895a37dde9095b90270
title: push-notifications
type: component
category: feature
parent: c3-2
goal: Tell a user's subscribed browsers when a chat needs them, failed, or finished, when background work failed and when an update is ready, without notifying a device that already has Kanna in front or for work that is still running in the background.
uses:
    - ref-event-sourcing
    - ref-local-first-data
    - ref-side-effect-adapter
---

## Goal

Tell a user's subscribed browsers when a chat needs them, failed, or finished, when background work failed and when an update is ready, without notifying a device that already has Kanna in front or for work that is still running in the background.

## Parent Fit

| Field | Value |
| --- | --- |
| Container | c3-2 Server |
| Runtime | In-process. server.ts builds one PushManager after loading the VAPID keypair; it observes every chat status snapshot and is told each turn outcome through onTurnOutcome. |
| Consumers | c3-208 ws-router dispatches the push.\* commands through ws-router-push.ts; c3-247 inbox hands over threads, proposals and attention items; c3-116 settings-page renders ThisDeviceNotifications and AllDevicesNotifications; public/sw.js shows the notification in the browser. |
| Boundary | Owns subscriptions, project and chat mutes, in-front suppression, transition detection and Web Push delivery, the device part of a notification. The in-app part belongs to c3-110. Words, urgency and lifetime come from src/shared/notifications.ts, which both parts read. It does not own chat status; it reads the derived status the read models already compute. |

## Purpose

Owns the device part of a notification: the VAPID keypair in vapid.json (mode 0600), the push event log of subscriptions, mutes and announced updates, which devices have Kanna in front, and the kinds waiting_for_user, failed, completed, inbox, inbox_proposal, background_failure, problem and update. Chats of every project are observed, starred ones included. A completed turn is held while the chat still has background work and is released when that work ends; a turn the user stopped is never announced as done. Non-goals: it has no notification for a webhook delivery or a cron run that succeeded, it does not clear a notification on another device, and it does not retry a failed delivery.

## Governance

| Reference | Type | Governs | Precedence | Notes |
| --- | --- | --- | --- | --- |
| ref-event-sourcing | ref | Subscriptions, mutes and announced updates are push.jsonl events replayed at boot; dropUnmutedHistory prunes mutes whose latest state is unmuted | Mandatory | The log is rewritten only on load, when pruning drops records. |
| ref-side-effect-adapter | ref | vapid.adapter.ts is the only file that reads or writes the keypair; the Web Push send is injected as WebPushSender | Mandatory | Tests pass a fake sender, never the web-push module. |
| ref-local-first-data | ref | The VAPID private key stays on the machine in a file readable only by the owner | Mandatory | Keys are generated on first boot. |

## Contract

| Surface | Direction | Contract | Boundary | Evidence |
| --- | --- | --- | --- | --- |
| push.\* WS commands | IN | identifyDevice, subscribe, unsubscribe, test, setProjectMute, setChatMute and setPresence, each acknowledged on the command id; identifyDevice answers active, expired or removed with the VAPID public key | The browser client drops a subscription made with a different VAPID key before subscribing again (src/client/app/pushClient.ts), so a rotated key never strands a device; it subscribes again by itself when the answer is expired or the browser lost its subscription, and forgets its id when the answer is removed. | src/server/ws-router-push.ts |
| PushPayload | OUT | v 1 with kind, title, body, tag, project, chat id, chat title of at most 80 characters and chatUrl; urgency and lifetime come from the NOTIFICATIONS catalogue, and the topic is a hash of the tag so a sleeping device gets only the latest | Never sent to a device that has Kanna in front; repeats of the same chat and kind within 2 seconds are dropped. | src/server/push/push-manager.ts |
| Completed transition | OUT | Sent on running to idle only when the chat has no pending background work; held otherwise and released when the chat goes idle with none left | A cancelled turn clears the hold and sends nothing. | src/server/push/push-manager.ts |
| Background failure, problem and update kinds | OUT | notifyActivity sends an Inbox attention item that no chat reports; notifyUpdate sends an available version once, recorded as update\_announced in push.jsonl; startUpdateNotifier checks every 6 hours with no browser open | Silenced chats and projects send none; a turn failure or a permission request is left to the chat notification | src/server/push/update-notifier.ts |
| In front | IN | setPresence marks a device as in front for one connection, for a lease of 45 seconds that the page renews every 20 seconds while it is visible and focused; any connection in front counts for the device | A page that is frozen, closed or only visible behind another window stops counting, so a locked phone is notified | src/server/push/push-manager.ts |
| Inbox kind | OUT | notifyInbox sends kind inbox for a thread that entered needs\_you, with the thread id, the sender as the title and the source as the project title, deduped on inbox:threadId:lastMessageAt | Skipped for a device that has Kanna in front, where the in-app part shows it; skipped when the source handler disabled push | src/server/push/push-manager.ts |
| Inbox preview | OUT | A handler with pushPreview true puts the latest inbound preview, cut to 140 characters, in PushPayload.body; otherwise body is the headline of the kind and pushPreview defaults false | Message text leaves the machine only with pushPreview on | src/server/push/push-manager.ts |
| Inbox proposal kind | OUT | notifyInboxProposal sends kind inbox\_proposal when a proposal becomes an open approval card, with threadId, proposalId and a body of Agent wants to reply and the sender, or the proposal text cut to 140 characters when pushPreview is on; actions holds one Send action only when the source autonomy has sendFromNotification true; deduped on inbox-proposal:proposalId | Never carries a token or a password; a scheduled auto-send, a paused thread and a restart raise none; skipped when the source handler disabled push | src/server/push/push-manager.ts |
| Notification action | IN | The service worker POSTs the thread and proposal ids to /api/inbox/proposals/approve once with the session cookie; any non-2xx, network error or missing id opens the thread instead and never retries | The decisions live in public/sw-notifications.js so a test can run them | public/sw-notifications.js |
| vapid.json | IN/OUT | publicKey, privateKey and a valid mailto or https subject, written with mode 0600; an invalid stored subject is healed to the default | The contact subject in Settings overrides the stored one at send time. | src/server/push/vapid.adapter.ts |

## Derived Materials

| Material | Must derive from | Allowed variance | Evidence |
| --- | --- | --- | --- |
| public/sw.js and public/sw-notifications.js | c3-244 Contract | Wording is free; the Send action only for a payload with ids, one POST and no retry, and the open-thread fallback must survive | public/sw.js |
| wiki/src/content/docs/guides/user/push-notifications.md | c3-244 Contract | Wording is free; the table of events for both parts, the in-front rule, the background-work hold and the no-notification-after-stop rule must survive | wiki/src/content/docs/guides/user/push-notifications.md |

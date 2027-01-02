---
title: Glossary
description: The words Kanna uses, what each one means, its name in the code, and the words to avoid.
---

One word has one meaning here, in the app, in these docs and in the code. When you
add a feature or report a bug, use the word from the first column.

## Notifications

A **notification** always has two parts: the **in-app notification** and the **device
notification**. Saying only "notification" means both. If you mean one part, name it.

| Word | Meaning | In the code | Avoid |
| --- | --- | --- | --- |
| **Notification** | One thing Kanna tells you about, such as "Needs you: Fix the login". It has the two parts below | `NotificationKind` and `NOTIFICATIONS` in `src/shared/notifications.ts` | alert, message |
| **In-app notification** | The part inside Kanna: a row in the notification center, and for most kinds a toast and a sound | `AppNotice` in `src/client/app/notices.ts` | UI alert, popup |
| **Device notification** | The part your phone or computer shows, sent by web push, when Kanna is not in front there | `PushPayload`, `PushManager` in `src/server/push/` | push, browser notification, system alert |
| **Notification center** | The list behind the bell in the header | `NotificationCenter` | inbox, alerts panel |
| **Toast** | The small card that appears at the top right when a notification arrives | `useNoticeToasts`, `Toaster` | banner, snackbar |
| **In front** | A Kanna window that is visible and has focus on a device. That device gets only the in-app part | `push.setPresence` | active, open, online |
| **Silenced** | A chat or project whose notifications make no toast, no sound and no device notification. They stay in the notification center | `isSilenced`, `mutedChatIds`, `mutedProjectPaths` | disabled, blocked |
| **Device** | One browser, or one installed Kanna app, that turned device notifications on. One phone with two browsers is two devices | `PushSubscriptionRecord`, `pushDeviceId` | subscription, client |

### The kinds of notification

Both parts use the same words, from one list.

| Shown as | When | In the code |
| --- | --- | --- |
| **Needs you** | A chat asks a question or wants a plan approved, an Inbox thread needs you, or Kanna found a problem to look at | `waiting_for_user`, `inbox`, `problem` |
| **Agent wants to reply** | An approval card opens on an Inbox thread | `inbox_proposal` |
| **Failed** | A chat's turn failed, or background work failed | `failed`, `background_failure` |
| **Finished** | A chat ended its turn and has no background work left | `completed` |
| **Update** | A new Kanna version is available | `update` |

## Projects and work

| Word | Meaning | In the code | Avoid |
| --- | --- | --- | --- |
| **Project** | A folder you opened in Kanna, with its chats | `ProjectRecord` | repo, workspace |
| **Chat** | One conversation with an agent in a project. Lists in the app call it a **session** | `ChatRecord`, `chatId` | thread, conversation |
| **Turn** | One message to the agent and everything it does until it stops | `ActiveTurn` | request, step |
| **Run** | One piece of agent work that holds a slot in a [run environment](/features/run-environments/), whoever started it: you, a loop, a cron job or a webhook | `RunsSnapshot`, `runId` | job, process |
| **Subagent** | A helper agent that a chat hands a task to. It reports back to that chat | `Subagent`, `SubagentRunSnapshot` | worker, child chat |
| **Background work** | What a chat still has going after its turn ends: a background task, a subagent, a workflow or a loop | `chatHasPendingWork` | pending, async |
| **Loop** | A chat that keeps working until its check passes. See [Loops](/features/loops/) | `LoopState` | cron, repeat |
| **Cron job** | An instruction that runs on a clock until you stop it. See [Cron Jobs](/features/cron-jobs/) | `CronJobSnapshot` | loop, schedule |

## Inbox

| Word | Meaning | In the code | Avoid |
| --- | --- | --- | --- |
| **Inbox** | The page for messages from outside Kanna. It is not the notification center | `src/server/inbox/` | notifications |
| **Thread** | The messages of one outside conversation, stacked in one Inbox row | `InboxThread` | chat, ticket |
| **Source** | Where outside messages come from: an [MCP source](/guides/user/mcp-sources/) or a [webhook](/guides/user/webhooks/) | `McpSource`, `sourceName` | channel, integration |
| **Activity** | The record of everything that happened, shown in the Inbox **Activity** tab | `InboxActivityItem` | log, history |

## Changing a notification

Say what happens in **both** parts. Add or change the kind in
`src/shared/notifications.ts`, which holds its words, whether it makes a toast, and how
urgent and how long-lived the device notification is. Then update the table in
[Notifications](/guides/user/push-notifications/).

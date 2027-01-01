---
title: Notifications
description: Get told in Kanna, on your phone and on your computer when a chat finishes, fails, or needs an answer.
---

A notification in Kanna has two parts:

- the **in-app notification**, inside Kanna: the bell list, a toast and a sound;
- the **device notification**, which your phone or computer shows when Kanna is not in
  front there.

Both use the same events and the same words, so you can start a long job and walk away.

## What you are told about

| Notification | When | In Kanna | On your devices | Kept for a sleeping device |
| --- | --- | --- | --- | --- |
| **Needs you** | A chat asks a question or wants a plan approved, an Inbox thread needs you, or Kanna found a problem to look at | Bell, toast | Yes | 24 hours |
| **Agent wants to reply** | An approval card opens on an Inbox thread | Bell, toast | Yes | 24 hours |
| **Failed** | A chat's turn failed | Bell, toast | Yes | 24 hours |
| **Failed**, in the background | A cron job, a loop or a subagent failed | Bell, toast | Yes | 24 hours |
| **Finished** | A chat ended its turn | Bell, toast | Yes | 12 hours |
| **Update** | A new Kanna version is available | Bell | Yes, once per version | 24 hours |

**Finished** waits while the chat still has background work: a background task, a running
subagent or workflow, or an armed loop. You are told once that work ends. You are not told
after a turn you stopped yourself.

A chat can also play a sound; choose it under **In Kanna** in
**Settings → Notifications**.

## Which part you get

| On this device | You get |
| --- | --- |
| Kanna is in front: visible and focused | Only the in-app notification |
| Kanna is closed, hidden, or behind another window | The device notification |

Each device decides for itself: your phone still buzzes while your laptop has Kanna in
front. A locked phone stops counting as in front within 45 seconds.

A phone that was asleep or offline gets the notification when it wakes, and only the latest
one for each chat. Opening a chat or a thread removes its device notification on that device.
It stays on your other devices until you open or dismiss it there.

## Inbox notifications

An [MCP source](/guides/user/mcp-sources/) sends device notifications only when its **Send a
push notification for new messages** switch is on. A [webhook](/guides/user/webhooks/) has no
switch: a delivery that needs you always sends one. A thread whose agent is paused after you
replied raises no approval card, so it raises no notification.

Two switches on an MCP source change what they carry, both off by default:

- **Show a preview of the message in the notification** adds the latest message,
  or the proposed reply, cut to 140 characters. The text then passes through your
  browser vendor's push service and appears on your lock screen.
- **Add a Send button to the notification of an approval card**, in the source's
  **Autonomy** section, adds a **Send**
  action to the "Agent wants to reply" notification. It sends the proposed text
  with your signed-in browser session, with no password or token in the
  notification. If you are signed out, offline or the proposal is no longer
  waiting, it opens the thread instead and does not retry.

The Send button posts to `/api/inbox/proposals/approve`, which needs the same
session as the rest of the app and refuses a request that does not come from
Kanna's own origin. With no password set, anyone who can reach the server can
already use Kanna, and the endpoint follows that.

## Other marks that a chat needs you

- **The browser tab title.** With one chat waiting it reads
  `[N] Needs you: <chat title> · Kanna`; with several, `[N] 3 chats need you · Kanna`.
  `N` counts waiting chats, unread chats and unread Inbox items.
- **The workspace tab strip.** When a chat starts waiting and has no tab, Kanna opens
  one in the background without taking focus from what you are reading. A tab you close
  while the chat is still waiting stays closed.

## Turn on device notifications

Open **Settings → Notifications** and choose **Turn on for this device**. Your browser
asks for permission. Then choose **Send test** to confirm delivery before relying on it.

Each device turns them on for itself, and each appears in the **Devices** list, where you
can remove any device but the one you are on.

**On an iPhone or iPad**, Safari shows them only for an installed app: choose **Share**, then
**Add to Home Screen**, open Kanna from its icon and turn them on there.

:::caution[A phone needs HTTPS]
Browsers allow device notifications only over HTTPS, or on `localhost` on the same
computer. To reach Kanna from your phone, run `kanna --share` for a Cloudflare quick tunnel,
or put Kanna behind a domain with TLS, then turn them on from that URL.
:::

## Set the delivery contact

Push services require a contact address to sign notifications with: a
`mailto:` address or an `https:` URL on a routable domain (not `localhost`).
Set your own in the same settings. Leave it wrong and some push services
reject delivery outright, which looks like notifications silently not arriving.

## Silence what you do not care about

Clear a project under **All devices**, or choose **Silence notifications** in a chat's
**More actions**. A silenced chat or project makes no toast, no sound and no device
notification. It stays in the bell list, so you can still find it. An Inbox thread is not
part of a project; use its source's switch.

## If device notifications stop arriving

Browsers sometimes end a subscription. Kanna notices when you next open it on that device
and subscribes again by itself. If the browser refuses, Kanna shows **Notifications stopped
on this device** with **Turn on again**. A device you removed yourself is not added back.

- **Check the device is still listed** under **All devices**.
- **Check the chat or project is not silenced.**
- **Check the delivery contact is valid.** Push services reject an unroutable one, with
  nothing visible on Kanna's side.
- **Check that Kanna is not in front on that device.** Then only the in-app part shows.
- **Check the phone's own settings**, such as Focus or Do Not Disturb.

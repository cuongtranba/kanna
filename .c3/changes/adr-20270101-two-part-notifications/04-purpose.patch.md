---
target: c3-244
scope: block
base: c3-244#n16684@v1:sha256:d53e9eed74e7afc449e7a75599668a96d775dcbf64d11fa40e43183f24d1a7bd
---
Owns the device part of a notification: the VAPID keypair in vapid.json (mode 0600), the push event log of subscriptions, mutes and announced updates, which devices have Kanna in front, and the kinds waiting_for_user, failed, completed, inbox, inbox_proposal, background_failure, problem and update. Chats of every project are observed, starred ones included. A completed turn is held while the chat still has background work and is released when that work ends; a turn the user stopped is never announced as done. Non-goals: it has no notification for a webhook delivery or a cron run that succeeded, it does not clear a notification on another device, and it does not retry a failed delivery.

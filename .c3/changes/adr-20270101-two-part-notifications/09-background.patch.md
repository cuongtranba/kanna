---
target: c3-244
scope: insert
base: c3-244#n16696@v1:sha256:1d55cd5181eb79a92fa1a9a729744ddd112a78eaab62e732090151bb98d062ca
---
| Background failure, problem and update kinds | OUT | notifyActivity sends an Inbox attention item that no chat reports; notifyUpdate sends an available version once, recorded as update\_announced in push.jsonl; startUpdateNotifier checks every 6 hours with no browser open | Silenced chats and projects send none; a turn failure or a permission request is left to the chat notification | src/server/push/update-notifier.ts |

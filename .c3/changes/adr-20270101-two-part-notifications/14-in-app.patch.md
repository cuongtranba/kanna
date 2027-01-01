---
target: c3-110
scope: block
base: c3-110#n13508@v1:sha256:c2fbf4834189f4e6b03d1dc0d8e522da54fe8a059045e2e20f3078dd3a8c01d8
---
| Notifications | OUT | deriveNotices is the in-app part of every notification: a waiting session, a failed session, an unread finished session with no background work left, an inbox thread that raises a notification, an unread attention item no session already covers, and an available update, with what needs you first and with the words of src/shared/notifications.ts. The header bell opens that list as the notification center, a titled modal popover with an All and a Needs you filter; useNoticeToasts raises one toast for each notice that arrives after the first full snapshot, except an update, on the page that already shows it and for a silenced session or project, and the chat sound follows the same rule | c3-102, c3-126 | src/client/app/notices.ts |

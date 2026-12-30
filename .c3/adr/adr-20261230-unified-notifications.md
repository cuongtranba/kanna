---
id: adr-20261230-unified-notifications
c3-seal: 07528b484ad0865392e8ba1560a683b188ee017ab7e3ef7a8fc71414a1bf359a
title: unified-notifications
type: adr
goal: 'Give Kanna one notification surface. Everything the user should know is one notice, drawn by one Notice primitive in three places: a row in the notification center behind the header bell, a toast, and an inline block. The alert dialogs, the sonner toaster, the notice banner and the hand-drawn error boxes are removed.'
status: done
date: "2026-12-30"
---

## Goal

Give Kanna one notification surface. Everything the user should know is one notice, drawn by one Notice primitive in three places: a row in the notification center behind the header bell, a toast, and an inline block. The alert dialogs, the sonner toaster, the notice banner and the hand-drawn error boxes are removed.

## Context

Kanna told the user things in six unrelated ways. The header bell opened a dialog that listed only waiting sessions. Inbox threads raised sonner toasts through their own port and hook. Session import, git sync and update failures opened a modal alert that had to be dismissed. Command errors were three hand-drawn red boxes, the offline message was a fourth, and the harness dialog used a banner with its own colour vocabulary. Chat sounds and push sat in two different groups of General settings. A failed session, a finished session and an available update had no place to be seen at all once the user looked away, and a session silenced for push still played its sound.

## Decision

deriveNotices in src/client/app/notices.ts is the one list: waiting, failed and unread finished sessions, inbox threads that raise a notification, unread attention items no session covers, and an available update, with what needs you first. Its tone is StatusTone, so no second vocabulary exists. Notice in src/client/components/ui/notice.tsx draws a state mark, a title, a meta line and actions for every placement, so state is carried by shape and a word, never by colour alone.

The header bell opens the list as a titled modal popover with an All and a Needs you filter; the count sits beside the bell, never over it. noticeToastStore and Toaster replace sonner: the newest three toasts show, the rest are counted, a calm toast leaves after six seconds and one that needs you or failed stays. useNoticeToasts raises a toast for each notice that arrives after the first full snapshot, except on the page that already shows it and for a session or project muted in the push preferences; the chat sound follows the same mute. Failures that used to open an alert dialog are destructive toasts, so the alert mode of the app dialog is deleted. Settings gains a Notifications section that holds the chat sound rows and the push row.

## Affected Topology

| Entity | Type | Why affected | Evidence | Governance review |
| --- | --- | --- | --- | --- |
| c3-110 | component | Owns the notice list, the notification center behind the header bell and the arrival toasts | c3-110#n13335@v1:sha256:c2fbf4834189f4e6b03d1dc0d8e522da54fe8a059045e2e20f3078dd3a8c01d8 | ref-cqrs-read-models: notices are derived from the sidebar, inbox and update snapshots and nothing is stored on the client |
| c3-103 | component | Gains Notice and the Toaster and loses the notice banner and the alert mode of the app dialog | c3-103#n13204@v1:sha256:5cd9c72f4de9f12397f7067b23a2275269127b4ed73a0709151cbcb13dfd97e7 | N.A - no ref governs the primitives beyond the design tokens they already use |
| c3-116 | component | Gains the Notifications section, which takes the chat sound and push rows from General | c3-116#n13658@v1:sha256:fc595c60b9fd84bfbcc8a46a068ff4b28c0b238564969de676f1c113f5fd701e | ref-local-first-data: the rows still write through settings.writeAppSettingsPatch and the push commands |
| c3-126 | component | The needs-you toast hook and its port are gone; a thread that needs you is one notice the app shell raises | c3-126#n14073@v1:sha256:2c9c54ae81f96f6fcdad7198e4d422c5c84ed1e82dd493e3d2f0186eda838220 | ref-cqrs-read-models: the same raisesNotification rule as the server decides what is a notice |

## Alternatives Considered

| Alternative | Rejected because |
| --- | --- |
| Keep sonner and restyle it | Its toasts cannot carry the state mark or the sticky rule without overriding its markup, and it was a second owner of what a notification looks like |
| A non-modal popover for the center | The visual harness and the keyboard specs require the bell to open a titled, focus-trapped surface with the app behind it out of reach |
| Store read state for notices on the server | Every notice already follows a server fact (session status, unread, thread state), so a second read flag would be a second owner of the same decision |

## Verification

| Check | Result |
| --- | --- |
| bun run test src/client | Pass |
| bun run typecheck, bun run lint, bun run lint:comments, bun run lint:flex-overflow, bun run lint:usestate, bun run check:arch | Pass |
| bunx playwright test for the header, waiting, status contrast, changes sync, project lifecycle, settings, reconnect, shell preference and inbox specs | 54 passed |

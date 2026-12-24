---
id: adr-20261225-shared-session-composer
c3-seal: 3af03c64b6ff2bf251577fa12b1d9f35eb64c28024524ab56021c76eae790033
title: shared-session-composer
type: adr
goal: Give the chat and the surfaces that start a session (Home and a project page) one composer, so the editor, attachments, mentions, commands and every session setting exist once and behave the same in both places.
status: done
date: "2026-12-25"
---

## Goal

Give the chat and the surfaces that start a session (Home and a project page) one composer, so the editor, attachments, mentions, commands and every session setting exist once and behave the same in both places.

## Context

ChatInput owned a Lexical editor with attachments, typeahead menus, effort, context window and plan mode. SessionStartComposer was a separate textarea with only a model and an agent picker, so Home lacked most settings, could not take files, and resolved the model of an Auto start by a rule of its own (Auto agent, Auto model) that the composer did not show.

## Decision

Composer in src/client/components/chat-ui owns the card, the editor and its plugins, the attachment strip and preview, the attach button and the preference controls. ChatInput adds what only an open chat has (immediate uploads, held sends, stop, cron lock) and SessionStartComposer adds what only a start has (project picker, Auto routing, per-project drafts, unconfirmed starts). A start keeps its files in the browser with the draft and uploads them right before the send, on one path whether or not a project is chosen, because with Auto the project that owns the upload is unknown until the send. Auto agent and Auto model are gone: a start uses exactly the settings the composer shows.

## Affected Topology

| Entity | Type | Why affected | Evidence | Governance review |
| --- | --- | --- | --- | --- |
| c3-0 | system | N.A - named only to complete the top-down descent | c3-0#n3@v1:sha256:5a5a3f2537f84a7b219a0894ea28a714322ae36ef90bcf1963d8ff838d69c0c6 | none |
| c3-1 | container | N.A - named only to complete the top-down descent | c3-1#n12746@v1:sha256:e6ee951578f4d61705ac19fe636ff75594655216f900a12ae302ea0a1d8607a8 | none |
| c3-115 | component | The Composer contract gains a second consumer, the start surface | c3-115#n13320@v1:sha256:8efd0ac6f2b58c10e1e626decfd5bf938c84567100c8efa484802fbd1c15f60a | Contract row rewritten |
| c3-117 | component | Home and project pages start sessions through the shared Composer and hold files until the send | c3-117#n17394@v1:sha256:11f878b0dd9b44a8fe2ccb50b1d4360fad3f3cb315ba8928fe0a6809476e9570 | Contract row added |

## Alternatives Considered

| Alternative | Rejected because |
| --- | --- |
| Add the missing controls to the start textarea | It would copy the editor plugins, upload strip and preference wiring that ChatInput already had, and the two would drift again |
| Upload on attach when a project is chosen and hold only on Auto | Two upload paths, and switching the project after attaching would leave files in the wrong project |

## Verification

| Check | Result |
| --- | --- |
| bun run test src/client/app/newSessionStart.test.tsx src/client/app/SessionStartComposer.test.tsx src/client/components/chat-ui | Settings shown on Auto are the ones sent; a file attached on Auto uploads to the found project; a failed upload sends nothing and keeps the draft |
| bunx playwright test -c e2e/playwright.config.ts auto-project project-start-send | The attached file reaches the agent in the found project and in the project picked after Wrong project |

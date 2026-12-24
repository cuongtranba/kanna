---
id: adr-20261224-instant-tab-switch
c3-seal: d2fb0a6f2056327205767cc969c9fd444a81c62fdf52d4459d17a10845f6c44a
title: instant-tab-switch
type: adr
goal: Make switching between open workspace tabs show a session at once, without refetching its transcript or resubscribing the git and command feeds of the open projects.
status: done
date: "2026-12-24"
---

## Goal

Make switching between open workspace tabs show a session at once, without refetching its transcript or resubscribing the git and command feeds of the open projects.

## Context

A pane kept the active tab plus three others mounted. Page tabs and board tabs took slots although they render nothing while hidden, so a workspace with Home and seven sessions unmounted a session on every switch: the slice was released, the chat snapshot (up to 1 MB) was fetched again and the transcript was rebuilt. Measured in Chrome with six long sessions, a retained tab showed in about 30 ms and an evicted one in 500 to 1300 ms. Separately, useAppGlobalState tore down and recreated every project-git and project-commands subscription whenever the sidebar data or the selected project changed. One lap over seven sessions and Home sent 191 subscriptions.

The cap of three dates from before adr-20260810-byte-bounded-chat-page bounded a page to 1 MB and released a chat on its last subscription. Raising it alone moved the cost: with six sessions streaming, hidden transcripts re-rendered on every event and main-thread work rose from 4.4 s to 7.3 s in an 8 s window.

## Decision

Retain the active tab, every terminal, and up to eight more tabs by recency. Page and board tabs are unloaded while hidden and take no slot; paneRetention.ts is now the only owner of that rule. Of the tabs not visited since the page loaded, at most three are mounted ahead, so opening a large workspace fetches no more than before.

A chat tab that is not shown keeps receiving events into chatStateStore, but useChatSlice returns the slice it last showed, so the hidden transcript does not re-render; it reads the current slice in the render that shows it. Until its first snapshot arrives it follows the store, so a tab mounted ahead is built before it is opened. The resync nonce is read live, because a hidden tab must still resubscribe after a gap.

useWorkspaceTopics keeps one live subscription per project-git and project-commands topic and only opens or closes the ones whose tab or project came or went.

Keeping released snapshots in a cache and showing them while refetching was rejected: it still transfers and rebuilds every transcript, and loses the scroll position. React Activity was rejected because it runs effect cleanups while hidden, which drops the subscription, and hides with display:none, which the retention contract forbids.

## Affected Topology

| Entity | Type | Why affected | Evidence | Governance review |
| --- | --- | --- | --- | --- |
| c3-104 | component | The Tab retention contract gains the page and board rule, the preload bound and the higher cap | c3-104#n12777@v1:sha256:62d7fb8b6d074f4dc7e9b241d2b9b8f8a64449e6d780d3103696a01b954409df | ref-zustand-store: recency stays in the pane scoped store |
| c3-110 | component | The chat slice lifecycle gains the held view of a hidden tab, and project feeds move to useWorkspaceTopics | c3-110#n12820@v1:sha256:a21ee0dcc3d768d8b46e97ce3c9cb88d249ac87fc70fc90b946a2c2517dcb3ba | ref-ws-subscription: one subscription per topic, released when its tab or project goes |

## Verification

| Check | Result |
| --- | --- |
| e2e/tab-switch-reload.pw.ts | pass; the same spec on main records 191 subscriptions in one lap |
| bun run test src/client/components/panes/paneRetention.test.ts src/client/stores/chatStateStore.test.ts src/client/app/useWorkspaceTopics.test.tsx | pass |
| Chrome, six long sessions, 60 ms and 50 Mbps link, no session running | a switch to an evicted tab took 500 to 1300 ms; to a retained tab 10 to 90 ms, with no chat refetched |
| Same, six sessions streaming, main-thread work in an 8 s window on a loaded host | 4.4 s at the old cap, 7.3 s with only the cap raised, 1.3 s and 4.2 s in two runs with the held view; heap 92 MB before, 80 MB after |

---
id: adr-20261225-hidden-live-text
c3-seal: ad693921fe82b3fc2dc070fd242efef72766f57b0dbd9b28f010e3460da9c3b1
title: hidden-live-text
type: adr
goal: Let a chat tab that is not shown hold its live answer text instead of animating it, behind a setting that is off by default.
status: done
date: "2026-12-25"
---

## Goal

Let a chat tab that is not shown hold its live answer text instead of animating it, behind a setting that is off by default.

## Context

adr-20261224-instant-tab-switch keeps up to nine tabs mounted and holds the transcript of a tab that is not shown. The live answer text comes from a separate store, so its typewriter kept scheduling a frame and drawing Markdown in every hidden tab. In the rendering research (pull request 1855), eight hidden streaming tabs cost the page 18.0 ms of p95 main-thread time per frame, and 5.3 ms with the text held.

## Decision

The settings gain a `rendering` section with `holdHiddenLiveText`, off by default, so the change can be measured in daily use before it becomes the behaviour. When it is on, LiveTurnIndicator reads its block through `useHeldRead`, the reader extracted from useChatSlice, so a hidden tab keeps the block it last showed and schedules no frame. The store keeps receiving every delta; the render that shows the tab reads the current block and the typewriter catches up.

Pausing the subscription was rejected: a hidden tab would lose deltas and need a refetch. Pausing only the typewriter was rejected because the component would still render on every delta.

## Affected Topology

| Entity | Type | Why affected | Evidence | Governance review |
| --- | --- | --- | --- | --- |
| c3-110 | component | The held view of a hidden tab now covers the live answer text when the setting is on | c3-110#n13045@v1:sha256:8a8e77890100f350326f942c0c024125cd2c665ae908db3458b59d538dee86ea | ref-zustand-store: selectors stay reference stable |

## Verification

| Check | Result |
| --- | --- |
| bun run test src/client/components/messages/LiveTurnIndicator.test.tsx | pass; with the hold on a hidden tab schedules no frame and catches up when shown, with it off the tab keeps typing |

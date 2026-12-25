---
id: adr-20261225-terminal-webgl
c3-seal: 640beb28f0068a90364dcddfd5896d6abf2d8eca1790da4bbb158a4af422d41c
title: terminal-webgl
type: adr
goal: Let the terminal on screen be drawn with WebGL, behind a setting that is off by default, so heavy output and scrolling take less main-thread time.
status: done
date: "2026-12-25"
---

## Goal

Let the terminal on screen be drawn with WebGL, behind a setting that is off by default, so heavy output and scrolling take less main-thread time.

## Context

xterm draws rows as DOM elements. In the rendering research (pull request 1855) the WebGL addon took p95 main-thread time per frame from 9.1 ms to 2.9 ms for appended output and from 10.2 ms to 2.3 ms for scrolling, for about 50 MB of graphics memory. Kanna keeps every terminal tab mounted, and browsers cap live WebGL contexts (16 in WebKit), so a context per terminal would run out.

## Decision

terminalWebgl.ts loads the addon on first use and attaches it only while the terminal is the active tab of its pane. Hiding the tab disposes the addon, which returns the terminal to the DOM renderer with its buffer untouched. If WebGL is missing or the context is lost, the addon is disposed and the DOM renderer draws the same buffer.

WebGL cells are a little narrower than DOM cells, so the size is measured again after the addon attaches and after a context loss. It is not measured when the tab is hidden, so switching tabs does not resize the shell.

With the setting on, the theme background is the page background instead of `transparent`. xterm cannot parse a transparent colour and falls back to black; the DOM renderer hides that behind CSS and WebGL does not.

Kanna's own canvas renderer was rejected because it would replace selection, links and input handling that xterm already owns.

## Affected Topology

| Entity | Type | Why affected | Evidence | Governance review |
| --- | --- | --- | --- | --- |
| c3-118 | component | The shown terminal may be drawn by WebGL instead of the DOM | c3-118#n13518@v1:sha256:1bd3c4449a5ee61fb2b23c9beec53ad156b404c5f29afa3a6bd262a2c2299f49 | ref-zustand-store: the setting is read from the app settings store, no new state |

## Verification

| Check | Result |
| --- | --- |
| e2e/terminal-webgl.pw.ts | pass; the context exists only while the terminal is shown, text is readable on the page background, and after a context loss the text and keyboard still work |
| Chrome with WebGL disabled | the terminal is drawn by the DOM renderer and accepts input |
| Chrome at a real scale of 2, light and dark | text, colours and inverse text match the DOM renderer. Playwright's emulated scale draws a blank WebGL terminal because it does not scale devicePixelContentBox |

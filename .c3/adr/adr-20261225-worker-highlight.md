---
id: adr-20261225-worker-highlight
c3-seal: 82cc52289255357d8f4ee8826a777b5d2f8aa14c9245500b870a72e3593e6dbd
title: worker-highlight
type: adr
goal: Let code blocks be highlighted on a worker thread, behind a setting that is off by default, so long code in a streaming reply does not hold up scrolling and typing.
status: done
date: "2026-12-25"
---

## Goal

Let code blocks be highlighted on a worker thread, behind a setting that is off by default, so long code in a streaming reply does not hold up scrolling and typing.

## Context

Every change to a streaming code block runs Shiki on the main thread over the whole block. In the rendering research (pull request 1855) that cost 8.7 ms of p95 main-thread time per frame, and 2.7 ms with the highlighter in a worker and the finished lines left in place.

## Decision

codeHighlighter.ts owns one shared worker. Each block has at most one request running and one waiting, and the waiting one is always its newest text, so a fast stream cannot build a queue. A result is shown while its language and theme match and its source is still a prefix of the block; the text after it is shown plain until the next result. Finished lines are separate memoised elements, so a new result only touches the lines that changed. The 200 KB ceiling stays.

If the worker cannot start, fails to load or cannot highlight a block, the highlighter ends it and uses the main thread for that block and all later ones. The worker is built as ES modules so each grammar is still loaded only when it is used; the default format put all grammars in one 9.5 MB file. The worker has its own copies of some chunks, which adds about 6 MB on disk and nothing to the first load.

A pool of workers was rejected: one worker kept up in the research. Moving Markdown parsing to the worker as well was rejected because sending the tree back cost as much as it saved.

## Affected Topology

| Entity | Type | Why affected | Evidence | Governance review |
| --- | --- | --- | --- | --- |
| c3-114 | component | Shiki may run in a worker instead of on the main thread | c3-114#n13285@v1:sha256:c12e42e55f91c6736d067d71ebd306656d7213fa7b0a07f6e107b677be3de86f | ref-strong-typing: the request and reply are one typed protocol in highlightSource.ts |

## Verification

| Check | Result |
| --- | --- |
| bun run test src/client/components/messages/HighlightedCode.test.tsx | pass; newest text wins, the coloured prefix stays, three worker failures fall back, no worker with the setting off |
| e2e/code-highlight-worker.pw.ts | pass; a block in the served build is coloured by the worker |

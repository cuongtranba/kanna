# ADR proposal: keep chat in the DOM and move three costs off the main thread

Status: **proposed, not approved.** It lives here and not in `.c3/` because nothing has been decided.

## Context

Long streaming chats spend their time in main-thread JavaScript, not on the GPU (`REPORT.md`). Three costs stand out: live text drawn in
hidden tabs, whole code blocks highlighted again on every snapshot, and xterm's DOM renderer under heavy output.

## Decision

1. Chat, the editor and controls stay in the DOM. No Canvas, WebGL or WebGPU renderer is built for them, and no containment or layer
   promotion is applied to every row.
2. Make three independent changes, one pull request each, in this order:
   - **Hidden tabs hold their live text.** `LiveTurnIndicator` learns whether its tab is shown and keeps the last block it showed, the rule
     `useChatSlice` already follows. The store keeps receiving events, so state ownership does not change.
   - **Code is highlighted in a worker.** One worker behind the existing `HighlightedCode` interface. Text appears at once as plain code.
     Only the newest request for each block waits. A result is used while its language and theme match and its source is still
     the start of the block; the characters after it stay plain until the next result. Today's exact match would leave a fast stream
     uncoloured. The cost is that a token cut off by the last request can briefly have the wrong colour. The last request covers the
     whole block, so finished code is exact. The 200 KB ceiling stays.
   - **The shown terminal uses `@xterm/addon-webgl`.** Kanna keeps every terminal mounted and browsers cap WebGL contexts (WebKit at 16), so
     the addon is attached when a terminal is shown and disposed when it is hidden.

## Flag and rollback

Each change has its own boolean in a new `rendering` section of the app settings, off by default. Turning it off restores
today's code path with no data to migrate. After one release without regressions, the flag and the old path are removed; the main-thread
highlighter stays as the worker's fallback.

## Failure modes

| Failure | Behaviour |
| --- | --- |
| The worker cannot start, throws or is terminated | That block and later ones use the main-thread highlighter |
| Results arrive late or out of order | A result whose source is not the start of the block, or whose language or theme changed, is dropped |
| The WebGL context is lost or refused | The addon is disposed and xterm uses its DOM renderer |
| A hidden tab is shown during a stream | The typewriter continues from the text it last showed and catches up at its usual faster pace; nothing is skipped or rewound |

## Acceptance

- The existing chat visual, scroll and tab-switch specs pass with every flag on and off.
- New regression tests: a hidden tab does no live-text work, and when shown it continues from its last text and reaches the newest; a failed worker still colours code; losing
  the WebGL context keeps the terminal usable.
- On a quiet machine, or the RTX 5070 at 180 Hz, the frame targets are measured before any flag becomes the default.

## Alternatives

- **Highlight only after 250 ms without changes.** Less code and slightly less work than the worker, but code is plain while it streams.
  Choose this if keeping colours during streaming does not matter.
- **Text at 30 steps a second.** About 20% less main-thread work for mixed text, and visibly coarser.
- **A custom GPU log view, PixiJS or CanvasKit.** No gain over a virtualised DOM list, and selection, input and accessibility must be rebuilt.
- **No change.** Reasonable for people who run one chat at a time with little code: one mixed stream already costs about 3 ms a frame
  at p95 on this machine.

## Consequences

The client gains a worker, a second copy of Shiki loaded in it, and one dependency (`@xterm/addon-webgl`, today a development dependency of
the lab). The WebGL terminal uses about 50 MB more GPU memory. Twenty streams in view and chats with 100,000 loaded messages stay slow; neither is
addressed here.

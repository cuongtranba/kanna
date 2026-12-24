# GPU rendering and off-main-thread research: report

Status: research, not approved for production. Nothing under `src/` changed. Baseline: commit `0a0b31da` (v1.141.0).

## Outcome

**Do not build a GPU renderer for chat.** The time goes to JavaScript on the main thread. The GPU sat near idle in every
chat trial, and Chrome already rasterises and composites the page on it. Three changes are worth making, each small
and separate:

1. **Hidden tabs should stop drawing live text.** With eight hidden streaming tabs, main-thread CPU per frame at p95 falls
   from 18.0 to 5.3 ms.
2. **Highlight streaming code in a worker.** p95 falls from 8.7 to 2.7 ms, and code keeps its colours.
3. **Use xterm's own WebGL renderer for the terminal that is shown.** p95 falls from 9.1 to 2.9 ms while output streams
   and from 10.2 to 2.3 ms while it scrolls. This is the one place where the GPU helped.

The frame-rate targets (p95 of 16.67, 8.33 and 5.56 ms between frames) are **neither met nor missed here**. The empty control
page itself had a p95 interval of about 17 ms on the 120 Hz panel, so this host cannot judge them. What
follows is about CPU time.

## Where the time goes

```mermaid
flowchart LR
  A["Server: full-text snapshot every 100 ms"] --> B["Live block store"]
  B --> C["Typewriter: one React commit a frame"]
  C --> D["Markdown parse of the last paragraph"]
  C --> E["Shiki: whole code block, main thread"]
  B --> H["Hidden tabs: same work, never seen"]
  D --> F["Style, layout, paint"]
  E --> F
  H --> F
  F --> G["Raster and compositor: already on the GPU"]
```

The shipped client in a production build, 10,000 entries, Chrome 159 at 1440x900 and DPR 2, four trials a scenario, medians
over quiet and contended trials together:

| Scenario | Quiet trials | Main ms/s | Script | Style + layout | Paint + commit | Forced layout | Compositor | Raster and other pool threads | GPU-process CPU | CPU per frame p95 ms (lowest–highest) | Key to paint p95 ms |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| open | 2 of 4 | 107 | 67 | 11 | 3 | 9 | 12 | 82 | 30 | 58.6 (27.4–99.8) | – |
| idle | 1 of 4 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0.5 (0.5–0.5) | – |
| wheel-history | 2 of 4 | 110 | 57 | 24 | 15 | 17 | 23 | 33 | 34 | 12.4 (11.7–13.6) | – |
| stream-mixed | 1 of 4 | 136 | 49 | 29 | 39 | 2 | 32 | 21 | 41 | 5.1 (3.8–6.0) | – |
| stream-code | 2 of 4 | 158 | 71 | 28 | 36 | 1 | 28 | 32 | 42 | 8.9 (8.6–9.2) | – |
| type-while-streaming | 2 of 4 | 138 | 69 | 19 | 29 | 4 | 24 | 25 | 32 | 9.6 (7.8–11.1) | 146 |
| type-while-idle | 2 of 4 | 132 | 28 | 18 | 60 | 2 | 50 | 11 | 60 | 4.3 (4.0–4.7) | 50 |

- During streaming, script, style, layout and paint on the main thread are the largest cost. The GPU device read 0 to 4%.
- **Code blocks:** every server snapshot highlights the whole block again (`useShikiHtml.ts`), so the cost grows with
  the block. One pass takes 22 ms for 6,000 characters and 107 ms for 32,000.
- **Hidden tabs:** `LiveTurnIndicator` reads the live block store without knowing whether its tab is shown, so hidden
  tabs keep animating. The transcript itself already holds still when hidden (`adr-20261224-instant-tab-switch`).
- **Appending to a very long chat:** each settled message cost about 24 ms with 10,000 messages loaded and about 210 ms with
  100,000. `ChatTranscriptViewport` rebuilds the row list from every message. The cause is read from the source, not
  profiled. The client loads 200 entries first and 500 a page, so only a reader who scrolls very far back gets there.

## What was tried

Ratios are against the baseline, quiet trials only, as ratio of medians [lowest, highest trial]. Below 1 is less work.
"Separated" means at least four trials a side with ranges that do not touch. It describes these trials and is not a
significance test. All tables are in `results/bench-tables.md`.

### Chat

| Change | Workload | CPU per frame p95 | Main-thread time | What it gives up |
| --- | --- | --- | --- | --- |
| Hidden tabs hold live text | 8 hidden tabs | 0.30 [0.29, 0.30], 3 trials | 0.70 [0.57, 0.90] | A hidden tab catches up when shown |
| Highlight in a worker | code | 0.31 [0.29, 0.33], 3 trials | 0.73 [0.70, 0.77] | The newest characters are plain for a moment, and a token that was cut off can briefly have the wrong colour |
| Highlight 250 ms after the last change | code | 0.22 [0.20, 0.28] | 0.62 [0.59, 0.64] | Code is plain while it streams |
| Text at 30 steps a second | mixed | 0.80 [0.73, 0.91], separated | 0.80 [0.71, 0.88] | Visibly coarser text |
| Text at 30 steps a second | code | 0.99 [0.83, 1.12] | 1.11 [0.71, 1.17] | The same |
| Status label pulses by opacity | code | 0.83 [0.63, 0.93] | 0.93 [0.73, 1.01] | A slightly different dim colour |
| `contain` on every row | wheel | 0.96 [0.84, 0.98] | 0.98 [0.97, 1.00] | Clips overflow; text moves by under 1 px on a phone width |
| `will-change` on every row | wheel | 0.98 [0.87, 1.09] | 1.03 [0.96, 1.17] | A layer for every row |
| Hold, worker, 30 steps, opacity pulse | 8 hidden tabs | 0.19 [0.14, 0.25], separated | 0.46 [0.43, 0.58], separated | All of the above |
| The same four | code, CPU slowed 4x | 0.36 [0.31, 0.38], separated | 0.65 [0.65, 0.67] | All of the above |
| The same four | mixed, CPU slowed 4x | 1.07 [0.72, 2.09] | 0.50 [0.33, 0.70] | All of the above |
| The same four | 5 streams in view | 0.58 [0.50, 0.71], 3 trials | 0.92 [0.84, 0.95] | All of the above |
| The same four | 20 streams in view | 0.96 [0.67, 1.01] | 0.70 [0.44, 1.41] | All of the above |

- **The code baseline has only two quiet trials**, so no code ratio there can be called separated. The nine contended trials
  point the same way: worker 0.30 [0.26, 0.33] and delayed 0.22 [0.20, 0.34], both separated. Contention does not hit every variant
  equally, so they support the direction and rough size, not the exact ratio.
- **Plain text gains nothing from the highlight changes**, as expected.
- **Twenty streams in view stay slow** (p95 about 40 ms a frame) whatever was tried.
- **`content-visibility: auto` was rejected by a test, not by timing.** The scroll height came out 27% short (9,755 of 13,390
  px), which breaks the virtualised list and its scroll anchor.
- **Anchors held.** Streaming, prepending and settling while scrolled up moved the anchor row by 0 px, also with 100,000 messages.

### Off the main thread

| Work | Main CPU on the main thread | Main CPU with a worker | Round trip p50 |
| --- | --- | --- | --- |
| Highlight 6,000 characters | 22.2 ms | 1.0 ms | 42 ms |
| Highlight 32,000 characters | 107 ms | 2.6 ms | 113 ms |
| Markdown, 6,000 characters | 2.5 ms | 0.5 ms | 3.8 ms |
| Markdown, 32,000 characters | 9.0 ms | 1.3 ms | 14 ms |
| Log parsing, 32,000 characters | 1.1 ms | 1.5 ms | 1.0 ms |

- **Highlighting is worth moving.** The total work stays the same; it moves to another core.
- **Markdown is not, for now.** Chat re-parses only the last paragraph, and a worker would delay every step.
- **Log parsing costs more in a worker** than it saves, even with transferred buffers.
- **Backpressure is needed.** With 20 streams, sending every snapshot let 570 requests queue and results arrive up to 12 s late at
  p95. Keeping only the newest request per block held that to 20 requests and 0.5 s.

### Renderers

The same log of 10,000 lines in each renderer, with the accessible text mirror on. CPU per frame p95 in ms, quiet trials:

| Renderer | Append | Scroll | GPU shared images |
| --- | --- | --- | --- |
| DOM, only visible rows | 2.65 | 2.72 | 106 MB |
| Canvas 2D | 3.78 | 3.46 | 121 MB |
| OffscreenCanvas in a worker | 2.74 | 2.44 | 121 MB |
| WebGL | 2.82 | 3.07 | 148 MB |
| WebGPU | 3.29 | 2.79 | 147 MB |
| xterm, DOM renderer (shipped) | 9.10 | 10.2 | 96 MB |
| xterm, WebGL renderer | 2.88 | 2.30 | 150 MB |

- **A custom GPU log renderer does not beat a plain virtualised DOM list.** Each one also needs its own selection, clipboard, input method,
  link, mirror and fallback code. Those were built and tested in the lab, and they are most of its code.
- **xterm is different** because its DOM renderer rebuilds styled spans for every changed cell. Against it, WebGL measured 0.23
  [0.19, 0.23] while scrolling, separated, and 0.32 [0.25, 0.34] while appending, with three trials on the WebGL side.
- **Libraries, from their packages:** `@xterm/addon-webgl` 0.19.0 adds 36 KB gzip. PixiJS 8.24.0 is 257 KB gzip, and its bitmap text is
  weak for CJK and emoji. CanvasKit 0.42.0 is about 3 MB gzip and must ship its fonts. Neither replaces the selection, input or
  accessibility code.
- **Limits seen:** WebKit evicts the oldest WebGL context past 16, and the Firefox used here has no WebGPU adapter.

### Memory

One reading each, for scale only.

| Page | GPU shared images MB | Tile memory MB | V8 heap MB |
| --- | --- | --- | --- |
| chat baseline 1000 | 137 | 74 | 20 |
| chat contain 1000 | 148 | 84 | 21 |
| chat content-visibility 1000 | 169 | 106 | 21 |
| chat promote 1000 | 109 | 46 | 20 |
| chat worker-set 1000 | 148 | 84 | 23 |
| chat baseline 1000, 8 hidden tabs | 132 | 58 | 36 |
| chat baseline 100000 | 112 | 49 | 118 |
| log dom 10000 | 106 | 43 | 16 |
| log canvas2d 10000 | 121 | 31 | 16 |
| log offscreen 10000 | 121 | 38 | 17 |
| log webgl 10000 | 148 | 26 | 17 |
| log webgpu 10000 | 147 | 44 | 16 |
| log xterm-dom 10000 | 96 | 33 | 17 |
| log xterm-webgl 10000 | 150 | 7 | 17 |

## Decision matrix

| Option | Measured benefit | Complexity | Portability | Accessibility | Memory | Decision |
| --- | --- | --- | --- | --- | --- | --- |
| Hold hidden live text | Large with hidden streams | Low; extends an existing rule | All engines | No change | Not measured | **Propose first** |
| Highlight worker | Large for code | Medium: worker, newest-only queue, fallback | Same output in three engines | No change | About the same | **Propose second** |
| xterm WebGL, shown terminal only | Large for busy terminals | Low to medium: context loss, one context a terminal | Falls back to the DOM renderer | xterm's own | About +50 MB | **Propose third** |
| Delay highlighting | Largest for code | Lowest | All engines | No change | None | Alternative to the worker |
| 30 steps a second | Modest | Low | All engines | No change | None | No: visibly coarser |
| Opacity pulse | Small, not separated | Low | All engines | No change | None | No for now |
| Containment or layers on every row | None | Low | All engines | No change | None | No |
| `content-visibility` | Not timed | Low | All engines | No change | None | No: wrong scroll height |
| Custom GPU log view | None | High | Uneven | Must be rebuilt | +15 to 42 MB | No |
| Full GPU chat | Not built | Very high | Uneven | Must be rebuilt | Unknown | No: the GPU is not the limit |

Power was not measured.

## The proposed shape

```mermaid
flowchart LR
  A["Live block store"] --> B{"Is the tab shown?"}
  B -->|"no"| C["Hold the last text shown"]
  B -->|"yes"| D["Typewriter and Markdown, unchanged"]
  D --> E["Code block: plain text at once"]
  E --> F["Highlight worker, newest request only"]
  F --> G["Colours replace plain text"]
  F -.->|"worker fails"| H["Shiki on the main thread, as today"]
  H --> G
```

The details, flag and rollback are in `ADR-PROPOSAL.md`.

## Tests

| Suite | Result on the final code |
| --- | --- |
| Statistics, trace, workload and replay (Node) | 25 of 25 |
| Lab in Chromium, headless | 137 of 137 |
| Lab in Firefox, headless | 137 of 137 |
| Lab in WebKit, headless | 137 of 137 |

Earlier full runs on the busy host failed one test in Firefox twice (a different one each time) and two in WebKit. The causes were in the tests: they
counted React commits too soon after a change, or gave up on a fading WebKit scrollbar after ten screenshots. They now wait for the state they
check, with the same assertions. In the last full run Firefox failed one comparison for the same reason (code not yet coloured). That wait was
added and the whole chat file, 52 tests, passed again in all three engines; the other 85 browser tests had not changed.

They cover identical markup and pixels against the shipped client at 390x844, 1440x900 and 2560x1440, the exact end of the scroll
range, stable anchors, a page that goes quiet after streaming, worker output and ordering, and for the log
renderers selection, clipboard, links, keyboard, input method, context loss, device loss, fallback and disposal. Input method and
Canvas 2D context loss were simulated. Highlighting falls back to the main thread when the worker cannot start or fails on a job; that fallback was
added after the measurements, in answer to the second review, and adds one check to the path that was measured.

## Limits

- **The host was busy.** Other agents kept the load between about 30 and 135 on 18 cores. A probe that never looks at the page marked
  each trial quiet or contended, and contended ones were tried again up to two more times. Some conditions still have two or three quiet
  trials. Conditions that load the CPU more may also be marked more often: the code baseline was contended nine times out of 11.
- **The final matrix was cut** from about 830 trials to about 300 before it ran. `HANDOFF.md` lists what was dropped.
- **Pending:** RTX 5070 at 180 Hz; frame-rate targets on a quiet machine; phones; power; touch and scrollbar dragging. Slow-CPU results use
  Chrome's throttling, not a slow computer.
- **Firefox and WebKit** have no CPU numbers here. Firefox drew only about seven frames a second, even on the empty page, so its frame data
  says nothing. WebKit held 60 Hz equally with and without the changes.
- **"8 hidden tabs" is `background 9` in the raw data:** one tab in view, eight mounted and hidden, which is Kanna's cap, and a ninth
  background session that streams without being mounted.
- **The lab's log view scrolls from JavaScript**, so the DOM's native scrolling was not credited.
- **An earlier dataset was discarded** after an independent review found flaws in the method. It pointed the same way.

## Reproduce

Needs Node 22.18+, Bun 1.5 and Google Chrome. A run continues whatever rows it finds, so move the committed ones away first; it refuses rows
from another browser version or setup. From the repository root:

```bash
bun install
bunx playwright install chromium firefox webkit
bun run build:client            # needed by app-baseline.ts
mkdir -p /tmp/gpu-results && mv e2e/research/gpu-rendering/results/*.json* /tmp/gpu-results/
bunx vp build -c e2e/research/gpu-rendering/lab/vite.config.ts
bunx vp test run -c e2e/research/gpu-rendering/vitest.config.ts --project chromium
B=e2e/research/gpu-rendering/run
bun $B/bench.ts                 # resumes where it stopped
bun $B/bench-surfaces.ts        # log renderers and worker
bun $B/bench.ts --fill          # measures contended trials again on a quiet host
bun $B/app-baseline.ts 10000 4  # the real client, on port 3299
bun $B/memory.ts
bun $B/analyze.ts bench-        # writes results/bench-tables.md
```

Raw rows are in `results/*.jsonl` and `results/*.json`. Chrome traces are written to `results/traces`, which git ignores for its size.
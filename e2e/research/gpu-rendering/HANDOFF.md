# GPU-accelerated rendering and off-main-thread architecture: research handoff

Status: research in progress. Nothing here is integrated into production code.
Branch `research/gpu-rendering`, cut from `main` at `0a0b31da` (v1.141.0).

This file holds the task as given, the acceptance criteria and the decisions made on the way.
Results are in [REPORT.md](REPORT.md). Task status lives in the chat's native task list, not here.

## Goal

Reduce frame latency, main-thread CPU work and jank in long streaming chats. The goal is not to
maximise GPU use.

## Constraints

- Research and isolated prototypes only. No production integration and no merge without explicit approval.
- Do not touch the R14zl-v7 scroll research (branch `research/r14zl-transcript-list`), the Virtua work,
  or the current header and scroll fixes. They are read-only inputs here.
- Chat rich text, the editor and controls stay in the DOM by default. A full GPU UI is a feasibility
  question only.
- No blanket `will-change` or layer promotion, and no containment that breaks anchors.
- Compare the same functionality, never a stripped-down demo.
- Repository rules apply: no comments in TypeScript, subpath imports, no mocks, no sleeps in tests.

## Gates and acceptance criteria

| Gate | Done when |
| --- | --- |
| G0 baseline | The current stack and commit are named; real traces of the production client exist; time is split into script, style, layout, forced layout, paint, raster, compositor and GPU; React commits and memory are recorded; the bottleneck is stated as CPU or GPU with numbers |
| G1 GPU-friendly DOM | Containment, compositor-friendly transforms, frame-aligned batching, incremental invalidation, measurement cache and virtualization are each measured or excluded with a reason, with the anchor checked |
| G2 off-main-thread | Worker Markdown, highlighting and log processing are measured with transfer and serialization cost, ordering and backpressure |
| G3 renderer lab | Optimised DOM, Canvas2D, OffscreenCanvas, WebGL and WebGPU draw the same log surface; device loss, fallback, disposal, accessibility, selection, clipboard, IME, keyboard and links are covered |
| G4 benchmarks | Deterministic replay of 10k and 100k messages, 50 to 200 tokens/s, 1/5/10/20 streams active and background, scroll, resize, session switch, prepend, append, streaming while anchored; repeated trials with raw data and uncertainty; Chromium, Firefox and WebKit |
| G5 decision | Report, decision matrix, ADR proposal, diagrams, blockers; "no change" where evidence is insufficient |

## Targets (hypotheses, not results)

| Refresh rate | p95 frame interval | Dropped frames |
| --- | --- | --- |
| 60 Hz | at most 16.67 ms | under 1% |
| 120 Hz | at most 8.33 ms | under 1% |
| 180 Hz (stretch) | at most 5.56 ms | under 1% |

No anchor or visual regression, and bounded memory.

## Plan

```mermaid
flowchart LR
  A["G0a handoff"] --> B["G0b baseline traces"]
  A --> C["G4a lab harness"]
  B --> D["G1 DOM variants"]
  C --> D
  B --> E["G2 workers"]
  C --> E
  C --> F["G3 renderer lab"]
  D --> G["G4b matrix"]
  E --> G
  F --> G
  D --> H["G4c visual and anchor tests"]
  G --> I["G5 report and ADR"]
  H --> I
  I --> J["Codex review loop"]
  J --> K["Research gate: ask for approval"]
```

## Decisions made before measuring

- **Thread CPU time is the primary metric.** This host runs other agents, a VM and an ML job (load average
  54 on 18 cores when the work started), so wall-clock frame intervals measure the neighbours as much as
  the page. Chrome traces carry `tdur`, the CPU time of the thread, which preemption does not inflate.
  Frame intervals are still recorded, with the load average beside every trial.
- **Trials are interleaved.** Each repeat runs every variant once in a seeded random order, so drift in host
  load spreads over the variants instead of landing on one.
- **A trial needs a quiet host.** It waits until the one-minute load is below the core count (18) and the
  host has been at least 45% idle for a second, and records the idle share while it measures. It counts as contended when that share is
  below 30%, or when the main thread's tasks waited for a processor for more than 15% of the window (wall time
  less thread CPU time; not applied under CPU throttling, which pauses the thread itself) and for more than 25%
  of their own CPU time. The load gate and the 25% part were added after the `factors` block, when a busy spell
  showed that a page which fills the main thread by itself passes 15% on any host. They change the class of no
  `factors` trial. The `streams` rows taken in that spell (10 valid of 87, already seen
  in a table) were set aside and the block was run again from the start. A contended trial is
  repeated, at most twice, and the tables set it aside. The raw files keep every row. The rule was fixed after
  a one-repeat pilot (`quick-*` files, not used for results) and before any result was collected, because
  stalls merge several updates into one frame and so distort even CPU per frame.
- **One final run was thrown away, unread.** The first attempt at the `factors` block ended when the session
  that ran it was closed: 40 of 210 trials failed and 78 were contended. The host had gone quiet by the time
  work resumed (load average 4 instead of 57 to 106), so every block was run again from the start under the
  same rules instead of mixing two hosts' worth of noise.
- **Frame claims come from headed windows only.** Headless Chrome on this Mac draws at 60 Hz at best and an
  empty page already misses frames there; a headed window on the built-in panel reaches 120 Hz. Every block has
  an idle control, and a frame-interval target can only be judged where that control meets it. Headless runs
  are used for functional and picture tests.
- **180 Hz is a CPU budget here, not a measurement.** The share of frames above 5.56 ms of main-thread CPU says
  what could not reach 180 Hz; nothing here says what would.
- **Variants replace modules at build time inside the lab.** The lab bundles the real transcript and swaps
  one module for a variant, so production source stays untouched and the baseline is the shipped code.
- **Host:** Apple M5 Pro (18 CPU cores, 20 GPU cores), 48 GB, macOS 26.5; a 60 Hz 2560x1440 display and a
  120 Hz built-in panel.
- **RTX 5070 at 180 Hz: pending.** That hardware is not available here. No number in the report stands in for it.

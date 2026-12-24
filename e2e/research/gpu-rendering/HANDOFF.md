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
  Frame intervals are still recorded.
- **Trials are interleaved.** Each repeat runs every variant once in a seeded random order, so drift in host
  load spreads over the variants instead of landing on one.
- **A trial needs a quiet host, judged without looking at the page.** A probe thread in the runner spins for
  2.5 ms forty times a second and compares wall time with its own CPU time. A trial waits until the probe gets
  95% of a processor and the host is 45% idle for a second; only then does the page's workload start, so every
  trial measures the same stretch of the same replay. It counts as contended when the probe got under 90% or the
  host was under 30% idle while it measured. A first pass waits up to
  20 seconds and tries every condition once; `--fill` passes wait as long as it takes and measure again the ones
  that were contended. Raw files keep every row and the tables give the count per condition.
- **The matrix was cut before any final trial ran.** The first plan had about 830 trials, too many for this host.
  The one that ran keeps the comparisons that decide the recommendation, with four trials each. Not measured in
  the final data: token rates other than 100 a second, small-set beyond the factors block, content-visibility
  and parse-cache timing, the elapsed-time sweep, a 60 Hz Chromium block, and the log renderers without their
  accessible mirror or while resizing.
- **Contended trials support CPU ratios only.** Contention raises CPU per frame, and not evenly: in the
  factors block the p95 rose by 2% for highlight-worker, 8% for the code baseline and 57% for worker-set. So their
  tables are separate, say nothing about frame intervals, and only show whether a large ratio appears again.
- **What was collected before the first Codex review does not count.** The review found that the replay kept
  running while the runner waited for a quiet host, that the first validity rule (the main thread's own waiting)
  depended on the variant, and that hidden-hold lost its place on reopening. Everything was measured again after
  the fixes. Those earlier runs, one of them cut off when its session closed, had already been read in part.
- **No significance claims.** With four or five trials a condition, the tables give the ratio of medians and the
  range, and call two conditions separated when their ranges do not touch. If nothing had changed, that would
  still happen by chance about 1 time in 126 with five trials a side and 1 in 35 with four, for each comparison.
- **Frame claims come from headed windows only.** Headless Chrome on this Mac draws at 60 Hz at best and an
  empty page already misses frames there; a headed window on the built-in panel reaches 120 Hz. Every block has
  an idle control, and a frame-interval target can only be judged where that control meets it. Headless runs
  are used for functional and picture tests.
- **180 Hz is not measured.** CPU per observed frame interval is reported, but work seen in one 120 Hz interval
  could be spread over two shorter ones, so it neither proves nor rules out 180 Hz.
- **The GPU is judged by the device, not by a thread.** `CrGpuMain` is a CPU thread. macOS reports the
  utilisation of the GPU device for the whole machine once a second; it is an upper bound for the page.
- **Variants replace modules at build time inside the lab.** The lab bundles the real transcript and swaps
  one module for a variant, so production source stays untouched and the baseline is the shipped code.
- **Host:** Apple M5 Pro (18 CPU cores, 20 GPU cores), 48 GB, macOS 26.5; a 60 Hz 2560x1440 display and a
  120 Hz built-in panel.
- **RTX 5070 at 180 Hz: pending.** That hardware is not available here. No number in the report stands in for it.
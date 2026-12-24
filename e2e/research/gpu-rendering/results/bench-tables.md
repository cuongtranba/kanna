# Benchmark tables

Medians over trials. CPU is thread time from the Chrome trace; "GPU-process CPU" is a CPU thread, not the GPU. "Separated" means that at least four trials a side exist and their ranges do not touch; it is a description of these trials, not a significance test.

## What each chat variant gives up

| variant | gives up |
| --- | --- |
| baseline | nothing; this is the shipped code |
| contain | overflow outside a row is clipped |
| content-visibility | rows report a placeholder height until drawn, so the scroll range is wrong |
| promote | one compositor layer for every mounted row |
| composited-pulse | the status label pulses by opacity, so its dim state is a blend, not the muted colour token |
| no-animation | every animation; a probe of their cost, not a proposal |
| reveal-30 | text appears in 30 steps a second instead of one per frame |
| hidden-hold | a hidden tab stops drawing its live text and catches up when shown |
| highlight-deferred | a growing code block stays uncoloured until 250 ms after its last change |
| highlight-worker | the newest characters are plain for a moment, and a token cut off by the last request can briefly have the wrong colour |
| parse-cache | nothing visible; keeps parsed blocks in memory |
| small-set | reveal-30, hidden-hold, highlight-deferred and composited-pulse together |
| worker-set | reveal-30, hidden-hold, highlight-worker and composited-pulse together |

## bench-factors

chromium 159.0.8154.113, built_in_120hz. 57 trials here of 118 measured; 61 contended, 0 on a fallback back end, 0 execution failures, 0 page errors. Host idle 48.7–68.6 %.

| condition | n (contended) | CPU per frame interval p50 ms | p95 | p99 | >16.7 % | >8.3 % | >5.6 % | main ms/s | script | style+layout | paint | forced ms/s | worker CPU | thread-pool CPU | GPU-process CPU | GPU device % (whole Mac) | main blocked ms/s | commits/s | interval p50 | i p95 | i p99 | key→paint p95 | heap MB | dropped % | drift px |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| idle · baseline | 4 (2) | 0.21 | 0.32 | 0.37 | 0.00 | 0.00 | 0.00 | 21.3 | 4.68 | 0.01 | 1.88 | 0.00 | 0.00 | 0.00 | 0.01 | 0.00 | 4.49 | 0.00 | 9.45 | 17.4 | 20.6 | – | 10.2 | 26.6 | – |
| stream · baseline · code | 2 (9) | 0.94 | 8.70 | 11.7 | 0.00 | 6.11 | 12.6 | 164 | 76.4 | 20.6 | 44.5 | 2.08 | 0.00 | 34.7 | 58.1 | 0.00 | 194 | 18.9 | 8.79 | 32.2 | 54.5 | – | 11.7 | 35.1 | – |
| stream · baseline · mixed | 4 (3) | 1.98 | 3.10 | 4.54 | 0.00 | 0.00 | 0.28 | 171 | 67.5 | 30.1 | 48.9 | 2.62 | 0.00 | 33.3 | 57.3 | 0.50 | 199 | 74.1 | 8.64 | 30.8 | 60.4 | – | 11.4 | 31.9 | – |
| stream · composited-pulse · code | 4 (4) | 0.53 | 7.21 | 9.57 | 0.00 | 2.98 | 7.96 | 153 | 75.3 | 20.9 | 32.0 | 1.14 | 0.00 | 26.9 | 34.7 | 0.00 | 82.4 | 20.0 | 8.37 | 14.1 | 26.0 | – | 11.6 | 9.61 | – |
| stream · composited-pulse · mixed | 4 (3) | 1.96 | 3.12 | 3.83 | 0.00 | 0.00 | 0.19 | 143 | 58.8 | 25.0 | 38.5 | 2.50 | 0.00 | 28.3 | 48.7 | 0.00 | 117 | 65.7 | 8.82 | 42.6 | 63.1 | – | 11.5 | 45.6 | – |
| stream · highlight-deferred · code | 4 (4) | 0.79 | 1.92 | 2.59 | 0.00 | 0.00 | 0.23 | 101 | 18.8 | 13.4 | 47.0 | 1.00 | 0.00 | 14.3 | 63.2 | 0.00 | 23.7 | 9.98 | 8.37 | 19.1 | 26.3 | – | 11.2 | 15.6 | – |
| stream · highlight-deferred · mixed | 4 (4) | 1.99 | 2.78 | 3.35 | 0.00 | 0.00 | 0.36 | 227 | 84.6 | 46.5 | 64.3 | 2.97 | 0.00 | 33.3 | 76.2 | 0.00 | 24.9 | 112 | 8.34 | 13.0 | 23.8 | – | 11.3 | 7.30 | – |
| stream · highlight-worker · code | 3 (4) | 1.02 | 2.73 | 3.38 | 0.00 | 0.00 | 0.19 | 120 | 24.7 | 19.4 | 56.7 | 3.16 | 53.7 | 36.9 | 73.5 | 1.20 | 19.2 | 20.0 | 8.64 | 19.8 | 34.1 | – | 10.3 | 22.1 | – |
| stream · highlight-worker · mixed | 4 (3) | 1.90 | 2.86 | 4.08 | 0.00 | 0.00 | 0.24 | 174 | 68.5 | 30.8 | 49.9 | 2.54 | 0.00 | 34.2 | 58.8 | 0.00 | 141 | 77.7 | 8.78 | 27.6 | 40.0 | – | 9.62 | 28.9 | – |
| stream · reveal-30 · code | 4 (5) | 0.99 | 8.57 | 10.4 | 0.00 | 5.49 | 10.4 | 182 | 78.1 | 23.3 | 53.3 | 1.57 | 0.00 | 35.9 | 72.3 | 0.00 | 71.8 | 20.1 | 8.68 | 21.4 | 30.3 | – | 11.5 | 21.3 | – |
| stream · reveal-30 · mixed | 4 (4) | 1.30 | 2.48 | 3.38 | 0.00 | 0.00 | 0.25 | 136 | 41.3 | 19.5 | 52.5 | 0.90 | 0.00 | 23.0 | 60.3 | 0.00 | 82.2 | 35.8 | 8.45 | 24.8 | 33.6 | – | 11.2 | 20.9 | – |
| stream · small-set · code | 4 (5) | 0.49 | 1.56 | 2.27 | 0.00 | 0.00 | 0.00 | 78.2 | 18.3 | 11.4 | 26.6 | 0.77 | 0.00 | 5.90 | 31.0 | 0.00 | 10.1 | 9.99 | 8.32 | 11.4 | 19.9 | – | 10.8 | 4.36 | – |
| stream · small-set · mixed | 4 (3) | 1.10 | 2.06 | 3.04 | 0.00 | 0.00 | 0.21 | 121 | 42.7 | 18.5 | 36.1 | 0.70 | 0.00 | 17.5 | 38.5 | 0.00 | 39.4 | 36.2 | 8.39 | 18.9 | 29.9 | – | 11.1 | 12.8 | – |
| stream · worker-set · code | 4 (3) | 0.57 | 2.37 | 3.04 | 0.00 | 0.08 | 0.17 | 106 | 24.3 | 18.0 | 38.1 | 2.53 | 52.1 | 34.0 | 43.2 | 0.00 | 16.5 | 20.0 | 8.34 | 10.9 | 17.7 | – | 10.6 | 3.00 | – |
| stream · worker-set · mixed | 4 (5) | 1.00 | 1.81 | 2.33 | 0.00 | 0.00 | 0.17 | 110 | 37.8 | 16.6 | 33.4 | 0.61 | 0.00 | 19.6 | 34.4 | 0.00 | 17.1 | 36.8 | 8.34 | 10.8 | 16.4 | – | 9.63 | 3.81 | – |

| against the baseline (the shipped chat, the DOM log, or xterm's DOM renderer) | CPU per frame interval p95, ratio of medians [lowest, highest trial] | main ms/s, ratio of medians [lowest, highest trial] | GPU-process CPU ms/s, ratio of medians [lowest, highest trial] |
| --- | --- | --- | --- |
| stream · small-set · code | 0.18 [0.16, 0.25] | 0.48 [0.37, 0.53] | 0.53 [0.41, 0.59] |
| stream · worker-set · mixed | 0.58 [0.49, 0.59] **separated** | 0.65 [0.60, 0.71] **separated** | 0.60 [0.56, 0.69] **separated** |
| stream · highlight-deferred · code | 0.22 [0.20, 0.28] | 0.62 [0.59, 0.64] | 1.09 [0.98, 1.11] |
| stream · highlight-worker · mixed | 0.92 [0.89, 1.07] | 1.02 [0.94, 1.13] | 1.02 [0.94, 1.17] |
| stream · reveal-30 · code | 0.99 [0.83, 1.12] | 1.11 [0.71, 1.17] | 1.24 [0.52, 1.31] |
| stream · reveal-30 · mixed | 0.80 [0.73, 0.91] **separated** | 0.80 [0.71, 0.88] | 1.05 [0.84, 1.24] |
| stream · worker-set · code | 0.27 [0.26, 0.32] | 0.65 [0.60, 0.67] | 0.74 [0.67, 0.79] |
| stream · composited-pulse · mixed | 1.01 [0.91, 1.10] | 0.84 [0.77, 1.21] | 0.85 [0.77, 1.18] |
| stream · highlight-deferred · mixed | 0.90 [0.82, 0.96] **separated** | 1.33 [1.24, 1.37] | 1.33 [1.24, 1.42] |
| stream · composited-pulse · code | 0.83 [0.63, 0.93] | 0.93 [0.73, 1.01] | 0.60 [0.45, 0.68] |
| stream · highlight-worker · code | 0.31 [0.29, 0.33] | 0.73 [0.70, 0.77] | 1.26 [1.15, 1.35] |
| stream · small-set · mixed | 0.66 [0.57, 0.89] **separated** | 0.71 [0.59, 0.77] **separated** | 0.67 [0.58, 0.72] **separated** |

## bench-factors, contended trials (CPU ratios only; no frame claims)

chromium 159.0.8154.113, built_in_120hz. 61 trials here of 118 measured; 61 contended, 0 on a fallback back end, 0 execution failures, 0 page errors. Host idle 41.1–60.8 %.

| condition | n (contended) | CPU per frame interval p50 ms | p95 | p99 | >16.7 % | >8.3 % | >5.6 % | main ms/s | script | style+layout | paint | forced ms/s | worker CPU | thread-pool CPU | GPU-process CPU | GPU device % (whole Mac) | main blocked ms/s | commits/s | interval p50 | i p95 | i p99 | key→paint p95 | heap MB | dropped % | drift px |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| idle · baseline | 2 (2) | 0.19 | 0.24 | 0.54 | 0.00 | 0.12 | 0.12 | 18.2 | 3.98 | 0.02 | 1.66 | 0.00 | 0.00 | 2.22 | 0.11 | 0.00 | 5.69 | 0.00 | 9.73 | 17.0 | 18.5 | – | 10.2 | 28.4 | – |
| stream · baseline · code | 9 (9) | 1.63 | 9.40 | 11.7 | 0.00 | 8.78 | 18.2 | 147 | 79.0 | 19.7 | 26.6 | 4.03 | 0.00 | 32.2 | 36.9 | 0.00 | 560 | 18.7 | 9.46 | 75.8 | 107 | – | 11.6 | 63.1 | – |
| stream · baseline · mixed | 3 (3) | 1.94 | 3.26 | 4.86 | 0.00 | 0.00 | 0.47 | 98.4 | 39.0 | 16.8 | 28.9 | 2.30 | 0.00 | 22.2 | 33.5 | 0.00 | 495 | 42.0 | 8.72 | 84.2 | 174 | – | 11.5 | 59.6 | – |
| stream · composited-pulse · code | 4 (4) | 2.30 | 9.63 | 13.2 | 0.00 | 8.57 | 21.9 | 97.4 | 59.7 | 12.8 | 14.5 | 4.83 | 0.00 | 23.6 | 31.6 | 0.40 | 799 | 14.0 | 13.1 | 159 | 234 | – | 12.1 | 76.6 | – |
| stream · composited-pulse · mixed | 3 (3) | 1.99 | 3.28 | 4.72 | 0.00 | 0.00 | 0.66 | 124 | 51.5 | 19.6 | 32.5 | 2.36 | 0.00 | 33.1 | 43.5 | 0.00 | 406 | 50.7 | 9.10 | 56.7 | 126 | – | 11.7 | 52.8 | – |
| stream · highlight-deferred · code | 4 (4) | 0.84 | 2.08 | 2.69 | 0.00 | 0.09 | 0.10 | 93.1 | 19.2 | 12.3 | 43.1 | 1.09 | 0.00 | 13.7 | 56.3 | 0.00 | 73.8 | 9.96 | 8.40 | 28.8 | 56.7 | – | 11.6 | 23.4 | – |
| stream · highlight-deferred · mixed | 4 (4) | 2.07 | 3.32 | 4.30 | 0.00 | 0.00 | 0.27 | 146 | 58.6 | 26.3 | 40.6 | 2.45 | 0.00 | 31.0 | 48.2 | 0.00 | 232 | 63.8 | 9.04 | 42.2 | 63.7 | – | 11.6 | 42.3 | – |
| stream · highlight-worker · code | 4 (4) | 1.01 | 2.78 | 3.80 | 0.00 | 0.00 | 0.15 | 103 | 23.5 | 17.2 | 44.7 | 3.03 | 52.9 | 39.3 | 58.8 | 0.00 | 195 | 19.2 | 8.66 | 38.5 | 92.2 | – | 9.74 | 40.9 | – |
| stream · highlight-worker · mixed | 3 (3) | 1.88 | 3.06 | 4.56 | 0.00 | 0.00 | 0.63 | 107 | 42.6 | 17.8 | 31.1 | 2.29 | 0.00 | 20.4 | 35.9 | 0.00 | 606 | 44.1 | 8.81 | 64.8 | 126 | – | 9.86 | 53.0 | – |
| stream · reveal-30 · code | 5 (5) | 2.35 | 9.97 | 12.5 | 0.00 | 11.8 | 19.9 | 107 | 62.0 | 13.6 | 18.6 | 3.90 | 0.00 | 27.2 | 27.0 | 0.00 | 779 | 15.2 | 15.3 | 118 | 185 | – | 11.7 | 73.6 | – |
| stream · reveal-30 · mixed | 4 (4) | 1.42 | 2.83 | 3.94 | 0.00 | 0.00 | 0.10 | 105 | 34.7 | 14.7 | 37.9 | 1.24 | 0.00 | 20.4 | 43.9 | 0.00 | 200 | 29.2 | 8.71 | 51.1 | 99.8 | – | 11.5 | 43.2 | – |
| stream · small-set · code | 5 (5) | 0.55 | 1.72 | 2.27 | 0.00 | 0.00 | 0.00 | 76.8 | 19.2 | 11.3 | 26.4 | 0.88 | 0.00 | 10.2 | 28.5 | 1.00 | 63.5 | 10.00 | 8.40 | 15.7 | 27.7 | – | 11.4 | 12.3 | – |
| stream · small-set · mixed | 3 (3) | 1.24 | 2.30 | 3.90 | 0.00 | 0.00 | 0.21 | 103 | 37.0 | 14.1 | 28.7 | 0.95 | 0.00 | 22.2 | 31.8 | 0.00 | 212 | 32.6 | 8.61 | 34.2 | 74.1 | – | 11.5 | 31.8 | – |
| stream · worker-set · code | 3 (3) | 1.35 | 3.72 | 4.84 | 0.00 | 0.00 | 0.47 | 65.6 | 20.5 | 11.1 | 21.9 | 3.35 | 53.6 | 34.9 | 35.6 | 0.00 | 382 | 14.4 | 8.87 | 117 | 160 | – | 11.1 | 64.6 | – |
| stream · worker-set · mixed | 5 (5) | 1.29 | 2.52 | 3.72 | 0.00 | 0.00 | 0.00 | 91.4 | 35.8 | 12.2 | 25.6 | 1.03 | 0.00 | 19.7 | 31.4 | 0.00 | 185 | 31.2 | 8.82 | 42.2 | 99.2 | – | 9.62 | 41.6 | – |

| against the baseline (the shipped chat, the DOM log, or xterm's DOM renderer) | CPU per frame interval p95, ratio of medians [lowest, highest trial] | main ms/s, ratio of medians [lowest, highest trial] | GPU-process CPU ms/s, ratio of medians [lowest, highest trial] |
| --- | --- | --- | --- |
| stream · highlight-deferred · code | 0.22 [0.20, 0.34] **separated** | 0.63 [0.21, 0.79] | 1.53 [0.42, 1.95] |
| stream · reveal-30 · code | 1.06 [0.92, 1.34] | 0.73 [0.42, 1.04] | 0.73 [0.41, 1.27] |
| stream · highlight-worker · mixed | 0.94 [0.90, 1.08] | 1.09 [0.68, 1.25] | 1.07 [0.71, 1.32] |
| stream · composited-pulse · code | 1.02 [0.88, 1.34] | 0.66 [0.53, 1.07] | 0.86 [0.80, 0.97] |
| stream · small-set · code | 0.18 [0.15, 0.31] **separated** | 0.52 [0.39, 0.61] **separated** | 0.77 [0.71, 0.87] |
| stream · reveal-30 · mixed | 0.87 [0.63, 0.96] | 1.06 [0.81, 1.38] | 1.31 [0.94, 1.83] |
| stream · worker-set · mixed | 0.77 [0.71, 0.83] | 0.93 [0.76, 1.28] | 0.94 [0.81, 1.24] |
| stream · composited-pulse · mixed | 1.01 [0.94, 1.11] | 1.26 [0.80, 1.29] | 1.30 [1.04, 1.34] |
| stream · small-set · mixed | 0.71 [0.67, 1.05] | 1.04 [0.64, 1.08] | 0.95 [0.81, 1.00] |
| stream · highlight-deferred · mixed | 1.02 [0.93, 1.14] | 1.49 [0.83, 1.75] | 1.44 [0.81, 1.74] |
| stream · highlight-worker · code | 0.30 [0.26, 0.33] **separated** | 0.70 [0.64, 0.82] | 1.60 [1.45, 1.93] |
| stream · worker-set · code | 0.40 [0.30, 0.47] | 0.45 [0.30, 0.73] | 0.97 [0.73, 1.21] |

## bench-firefox

firefox 162.0.1, dell_60hz. 10 trials here of 15 measured; 5 contended, 0 on a fallback back end, 0 execution failures, 0 page errors. Host idle 57.3–61.5 %.

| condition | n (contended) | CPU per frame interval p50 ms | p95 | p99 | >16.7 % | >8.3 % | >5.6 % | main ms/s | script | style+layout | paint | forced ms/s | worker CPU | thread-pool CPU | GPU-process CPU | GPU device % (whole Mac) | main blocked ms/s | commits/s | interval p50 | i p95 | i p99 | key→paint p95 | heap MB | dropped % | drift px |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| idle · baseline | 3 (3) | – | – | – | – | – | – | – | – | – | – | – | – | – | – | 0.00 | – | 0.00 | 136 | 144 | 144 | – | – | 86.7 | – |
| stream · baseline · code | 4 (0) | – | – | – | – | – | – | – | – | – | – | – | – | – | – | 0.00 | – | 19.3 | 137 | 148 | 150 | – | – | 87.2 | – |
| stream · worker-set · code | 3 (2) | – | – | – | – | – | – | – | – | – | – | – | – | – | – | 0.00 | – | 19.6 | 136 | 145 | 145 | – | – | 87.5 | – |

| against the baseline (the shipped chat, the DOM log, or xterm's DOM renderer) | CPU per frame interval p95, ratio of medians [lowest, highest trial] | main ms/s, ratio of medians [lowest, highest trial] | GPU-process CPU ms/s, ratio of medians [lowest, highest trial] |
| --- | --- | --- | --- |
| stream · worker-set · code | – | – | – |

## bench-firefox, contended trials (CPU ratios only; no frame claims)

firefox 162.0.1, dell_60hz. 5 trials here of 15 measured; 5 contended, 0 on a fallback back end, 0 execution failures, 0 page errors. Host idle 58.8–60.8 %.

| condition | n (contended) | CPU per frame interval p50 ms | p95 | p99 | >16.7 % | >8.3 % | >5.6 % | main ms/s | script | style+layout | paint | forced ms/s | worker CPU | thread-pool CPU | GPU-process CPU | GPU device % (whole Mac) | main blocked ms/s | commits/s | interval p50 | i p95 | i p99 | key→paint p95 | heap MB | dropped % | drift px |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| idle · baseline | 3 (3) | – | – | – | – | – | – | – | – | – | – | – | – | – | – | 0.00 | – | 0.00 | 135 | 144 | 145 | – | – | 87.0 | – |
| stream · worker-set · code | 2 (2) | – | – | – | – | – | – | – | – | – | – | – | – | – | – | 0.00 | – | 19.5 | 138 | 147 | 150 | – | – | 87.5 | – |

| against the baseline (the shipped chat, the DOM log, or xterm's DOM renderer) | CPU per frame interval p95, ratio of medians [lowest, highest trial] | main ms/s, ratio of medians [lowest, highest trial] | GPU-process CPU ms/s, ratio of medians [lowest, highest trial] |
| --- | --- | --- | --- |

## bench-logs-chromium

chromium 159.0.8154.113, built_in_120hz. 56 trials here of 89 measured; 33 contended, 0 on a fallback back end, 0 execution failures, 0 page errors. Host idle 55.7–61.6 %.

| condition | n (contended) | CPU per frame interval p50 ms | p95 | p99 | >16.7 % | >8.3 % | >5.6 % | main ms/s | script | style+layout | paint | forced ms/s | worker CPU | thread-pool CPU | GPU-process CPU | GPU device % (whole Mac) | main blocked ms/s | commits/s | interval p50 | i p95 | i p99 | key→paint p95 | heap MB | dropped % | drift px |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| canvas2d · append · on | 4 (1) | 2.21 | 3.78 | 5.46 | 0.00 | 0.00 | 1.06 | 197 | 66.4 | 63.8 | 37.7 | 51.9 | 0.00 | 18.1 | 115 | 1.00 | 153 | 0.00 | 8.52 | 30.5 | 46.2 | – | 8.18 | 36.1 | – |
| canvas2d · scroll · on | 4 (0) | 1.92 | 3.46 | 5.84 | 0.00 | 0.00 | 1.58 | 162 | 54.4 | 50.1 | 32.4 | 43.5 | 0.00 | 15.1 | 97.6 | 1.63 | 220 | 0.00 | 8.52 | 38.3 | 68.6 | – | 7.35 | 33.1 | – |
| dom · append · on | 4 (2) | 1.77 | 2.65 | 5.23 | 0.00 | 0.12 | 1.16 | 177 | 44.4 | 69.5 | 43.0 | 57.3 | 0.00 | 60.6 | 161 | 0.00 | 122 | 0.00 | 8.53 | 22.1 | 42.0 | – | 8.15 | 23.6 | – |
| dom · idle · on | 4 (1) | 0.18 | 0.27 | 0.33 | 0.00 | 0.00 | 0.00 | 15.4 | 4.52 | 0.02 | 1.44 | 0.00 | 0.00 | 0.00 | 0.53 | 0.00 | 3.54 | 0.00 | 10.1 | 17.0 | 18.4 | – | 7.27 | 31.2 | – |
| dom · scroll · on | 3 (6) | 1.78 | 2.72 | 3.85 | 0.00 | 0.00 | 0.25 | 159 | 41.1 | 61.3 | 41.0 | 53.5 | 0.00 | 54.8 | 145 | 0.00 | 60.3 | 0.00 | 8.40 | 39.8 | 55.3 | – | 7.29 | 31.1 | – |
| offscreen · append · on | 4 (1) | 1.89 | 2.74 | 3.18 | 0.00 | 0.00 | 0.47 | 195 | 61.4 | 69.2 | 44.3 | 55.9 | 62.8 | 20.7 | 133 | 3.50 | 80.2 | 0.00 | 8.47 | 20.0 | 26.6 | – | 8.18 | 16.8 | – |
| offscreen · scroll · on | 4 (1) | 1.72 | 2.44 | 3.25 | 0.00 | 0.00 | 0.11 | 178 | 59.3 | 58.7 | 42.1 | 50.3 | 59.8 | 24.3 | 127 | 1.25 | 71.9 | 0.00 | 8.36 | 17.0 | 33.5 | – | 7.34 | 13.4 | – |
| webgl · append · on | 3 (6) | 1.97 | 2.82 | 4.00 | 0.00 | 0.00 | 0.88 | 204 | 65.5 | 70.8 | 45.7 | 56.3 | 0.00 | 25.3 | 128 | 0.00 | 17.1 | 0.00 | 8.36 | 12.1 | 19.7 | – | 8.27 | 5.81 | – |
| webgl · scroll · on | 4 (1) | 1.88 | 3.07 | 4.94 | 0.00 | 0.00 | 0.75 | 184 | 61.3 | 60.4 | 42.3 | 51.8 | 0.00 | 22.8 | 117 | 0.00 | 139 | 0.00 | 8.57 | 24.2 | 44.7 | – | 7.45 | 24.2 | – |
| webgpu · append · on | 4 (1) | 2.15 | 3.29 | 4.72 | 0.00 | 0.25 | 0.75 | 214 | 75.0 | 68.2 | 43.5 | 55.0 | 0.00 | 23.1 | 129 | 0.00 | 129 | 0.00 | 8.50 | 22.3 | 46.3 | – | 8.26 | 22.8 | – |
| webgpu · scroll · on | 3 (4) | 1.95 | 2.79 | 4.11 | 0.00 | 0.22 | 0.99 | 218 | 76.5 | 66.0 | 46.3 | 56.7 | 0.00 | 24.5 | 141 | 0.00 | 23.7 | 0.00 | 8.54 | 17.6 | 36.8 | – | 7.42 | 15.6 | – |
| xterm-dom · append · on | 4 (0) | 6.22 | 9.10 | 16.7 | 0.89 | 6.37 | 76.7 | 522 | 169 | 208 | 107 | 9.94 | 0.00 | 87.5 | 232 | 15.9 | 240 | 0.00 | 9.36 | 28.1 | 62.9 | – | 7.98 | 32.2 | – |
| xterm-dom · scroll · on | 4 (3) | 6.03 | 10.2 | 16.1 | 1.25 | 7.92 | 66.4 | 338 | 106 | 135 | 70.3 | 132 | 0.00 | 61.4 | 154 | 17.6 | 365 | 0.00 | 13.2 | 51.2 | 85.8 | – | 7.39 | 55.2 | – |
| xterm-webgl · append · on | 3 (4) | 2.03 | 2.88 | 6.14 | 0.00 | 0.43 | 1.09 | 228 | 152 | 27.8 | 23.2 | 5.81 | 0.00 | 10.2 | 84.5 | 0.00 | 83.5 | 0.00 | 8.34 | 10.5 | 28.1 | – | 8.41 | 7.45 | – |
| xterm-webgl · scroll · on | 4 (2) | 1.67 | 2.30 | 6.48 | 0.00 | 0.83 | 1.52 | 177 | 134 | 13.0 | 10.8 | 8.69 | 0.00 | 10.4 | 76.9 | 0.50 | 138 | 0.00 | 8.39 | 18.2 | 51.9 | – | 7.81 | 19.6 | – |

| against the baseline (the shipped chat, the DOM log, or xterm's DOM renderer) | CPU per frame interval p95, ratio of medians [lowest, highest trial] | main ms/s, ratio of medians [lowest, highest trial] | GPU-process CPU ms/s, ratio of medians [lowest, highest trial] |
| --- | --- | --- | --- |
| xterm-webgl · scroll · on | 0.23 [0.19, 0.23] **separated** | 0.52 [0.50, 0.57] **separated** | 0.50 [0.45, 0.55] **separated** |
| offscreen · append · on | 1.03 [0.83, 1.25] | 1.10 [0.97, 1.20] | 0.83 [0.72, 0.85] **separated** |
| canvas2d · append · on | 1.42 [1.02, 1.65] | 1.11 [0.89, 1.28] | 0.72 [0.54, 0.86] **separated** |
| webgpu · scroll · on | 1.03 [0.98, 1.76] | 1.37 [0.93, 1.48] | 0.97 [0.61, 1.06] |
| webgl · scroll · on | 1.13 [0.84, 1.26] | 1.16 [1.01, 1.25] | 0.81 [0.71, 0.93] |
| offscreen · scroll · on | 0.90 [0.69, 0.92] | 1.12 [1.00, 1.27] | 0.88 [0.78, 1.04] |
| canvas2d · scroll · on | 1.27 [1.15, 1.87] | 1.02 [0.95, 1.17] | 0.67 [0.64, 0.86] |
| xterm-webgl · append · on | 0.32 [0.25, 0.34] | 0.44 [0.36, 0.47] | 0.36 [0.29, 0.39] |
| xterm-dom · scroll · on | 3.76 [2.47, 4.68] | 2.12 [1.59, 2.99] | 1.06 [0.81, 1.59] |
| xterm-dom · append · on | 3.43 [3.36, 4.22] **separated** | 2.95 [0.97, 3.99] | 1.44 [0.44, 2.00] |
| webgpu · append · on | 1.24 [1.09, 1.36] | 1.21 [1.18, 1.24] **separated** | 0.80 [0.80, 0.81] **separated** |
| webgl · append · on | 1.06 [0.88, 1.73] | 1.15 [0.92, 1.36] | 0.79 [0.53, 0.95] |

## bench-logs-chromium, contended trials (CPU ratios only; no frame claims)

chromium 159.0.8154.113, built_in_120hz. 33 trials here of 89 measured; 33 contended, 0 on a fallback back end, 0 execution failures, 0 page errors. Host idle 55.0–61.0 %.

| condition | n (contended) | CPU per frame interval p50 ms | p95 | p99 | >16.7 % | >8.3 % | >5.6 % | main ms/s | script | style+layout | paint | forced ms/s | worker CPU | thread-pool CPU | GPU-process CPU | GPU device % (whole Mac) | main blocked ms/s | commits/s | interval p50 | i p95 | i p99 | key→paint p95 | heap MB | dropped % | drift px |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| canvas2d · append · on | 1 (1) | 2.12 | 3.50 | 6.14 | 0.00 | 0.00 | 1.73 | 168 | 55.9 | 55.5 | 32.8 | 45.2 | 0.00 | 14.8 | 96.4 | 0.00 | 387 | 0.00 | 8.78 | 33.4 | 116 | – | 8.19 | 40.7 | – |
| dom · append · on | 2 (2) | 1.71 | 3.08 | 6.72 | 0.00 | 0.19 | 1.96 | 138 | 33.8 | 55.0 | 33.6 | 45.9 | 0.00 | 45.2 | 123 | 0.00 | 287 | 0.00 | 8.66 | 37.8 | 83.9 | – | 8.16 | 40.4 | – |
| dom · idle · on | 1 (1) | 0.19 | 0.27 | 0.34 | 0.00 | 0.00 | 0.00 | 16.0 | 4.50 | 0.02 | 1.49 | 0.00 | 0.00 | 0.00 | 0.54 | 0.00 | 4.57 | 0.00 | 10.1 | 17.1 | 19.1 | – | 7.26 | 32.6 | – |
| dom · scroll · on | 6 (6) | 1.75 | 3.25 | 5.21 | 0.00 | 0.00 | 0.70 | 134 | 33.8 | 52.9 | 32.6 | 46.3 | 0.00 | 47.2 | 134 | 0.00 | 255 | 0.00 | 8.80 | 45.8 | 80.8 | – | 7.32 | 42.5 | – |
| offscreen · append · on | 1 (1) | 2.29 | 3.98 | 5.71 | 0.00 | 0.00 | 1.79 | 136 | 42.8 | 50.8 | 28.0 | 41.2 | 43.8 | 15.1 | 93.2 | 2.80 | 304 | 0.00 | 9.17 | 58.5 | 92.4 | – | 8.18 | 54.2 | – |
| offscreen · scroll · on | 1 (1) | 1.98 | 3.91 | 5.64 | 0.00 | 0.00 | 1.05 | 158 | 53.1 | 53.7 | 35.0 | 46.0 | 48.5 | 16.5 | 117 | 0.00 | 310 | 0.00 | 8.64 | 41.4 | 98.9 | – | 7.34 | 40.4 | – |
| webgl · append · on | 6 (6) | 2.16 | 5.44 | 6.78 | 0.00 | 0.00 | 4.93 | 118 | 42.6 | 40.6 | 22.7 | 34.0 | 0.00 | 14.9 | 59.5 | 0.00 | 506 | 0.00 | 9.39 | 88.1 | 140 | – | 8.29 | 63.3 | – |
| webgl · scroll · on | 1 (1) | 2.36 | 6.52 | 7.96 | 0.00 | 0.70 | 7.75 | 101 | 35.2 | 34.1 | 19.3 | 29.7 | 0.00 | 17.1 | 53.2 | 0.00 | 654 | 0.00 | 9.17 | 118 | 150 | – | 7.45 | 71.1 | – |
| webgpu · append · on | 1 (1) | 2.13 | 3.68 | 6.63 | 0.00 | 0.31 | 1.85 | 191 | 71.5 | 60.6 | 36.5 | 49.3 | 0.00 | 18.8 | 105 | 0.00 | 297 | 0.00 | 8.42 | 33.0 | 81.0 | – | 8.27 | 32.9 | – |
| webgpu · scroll · on | 4 (4) | 2.58 | 5.98 | 6.94 | 0.00 | 0.29 | 6.14 | 124 | 47.1 | 38.7 | 24.5 | 33.7 | 0.00 | 14.0 | 69.1 | 0.00 | 547 | 0.00 | 10.1 | 82.9 | 132 | – | 7.42 | 66.7 | – |
| xterm-dom · scroll · on | 3 (3) | 6.84 | 11.3 | 22.0 | 3.20 | 18.4 | 90.4 | 232 | 73.3 | 99.8 | 46.1 | 97.6 | 0.00 | 36.2 | 96.5 | 7.75 | 701 | 0.00 | 15.3 | 141 | 191 | – | 7.39 | 74.3 | – |
| xterm-webgl · append · on | 4 (4) | 2.28 | 3.79 | 10.2 | 0.00 | 1.52 | 3.31 | 146 | 92.9 | 22.7 | 14.9 | 8.67 | 0.00 | 11.1 | 50.6 | 0.00 | 500 | 0.00 | 8.68 | 59.7 | 138 | – | 8.37 | 53.9 | – |
| xterm-webgl · scroll · on | 2 (2) | 1.80 | 3.04 | 14.8 | 0.93 | 1.35 | 2.42 | 133 | 91.1 | 16.1 | 8.53 | 12.6 | 0.00 | 16.1 | 57.2 | 0.50 | 341 | 0.00 | 8.77 | 55.4 | 122 | – | 7.80 | 48.0 | – |

| against the baseline (the shipped chat, the DOM log, or xterm's DOM renderer) | CPU per frame interval p95, ratio of medians [lowest, highest trial] | main ms/s, ratio of medians [lowest, highest trial] | GPU-process CPU ms/s, ratio of medians [lowest, highest trial] |
| --- | --- | --- | --- |
| webgl · append · on | 1.77 [0.89, 2.31] | 0.85 [0.62, 1.20] | 0.49 [0.27, 0.83] |
| offscreen · scroll · on | 1.20 [1.20, 1.20] | 1.18 [1.18, 1.18] | 0.87 [0.87, 0.87] |
| canvas2d · append · on | 1.14 [1.14, 1.14] | 1.21 [1.21, 1.21] | 0.79 [0.79, 0.79] |
| xterm-dom · scroll · on | 3.46 [2.58, 4.27] | 1.73 [0.96, 3.01] | 0.72 [0.38, 1.40] |
| webgl · scroll · on | 2.01 [2.01, 2.01] | 0.75 [0.75, 0.75] | 0.40 [0.40, 0.40] |
| xterm-webgl · scroll · on | 0.27 [0.21, 0.33] | 0.58 [0.50, 0.65] | 0.59 [0.51, 0.67] |
| webgpu · scroll · on | 1.84 [1.24, 2.00] | 0.93 [0.71, 1.29] | 0.51 [0.36, 0.85] |
| offscreen · append · on | 1.29 [1.29, 1.29] | 0.98 [0.98, 0.98] | 0.76 [0.76, 0.76] |
| webgpu · append · on | 1.20 [1.20, 1.20] | 1.38 [1.38, 1.38] | 0.86 [0.86, 0.86] |

## bench-scroll

chromium 159.0.8154.113, built_in_120hz. 15 trials here of 20 measured; 5 contended, 0 on a fallback back end, 0 execution failures, 0 page errors. Host idle 60.0–60.8 %.

| condition | n (contended) | CPU per frame interval p50 ms | p95 | p99 | >16.7 % | >8.3 % | >5.6 % | main ms/s | script | style+layout | paint | forced ms/s | worker CPU | thread-pool CPU | GPU-process CPU | GPU device % (whole Mac) | main blocked ms/s | commits/s | interval p50 | i p95 | i p99 | key→paint p95 | heap MB | dropped % | drift px |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| idle · baseline | 4 (0) | 0.20 | 0.30 | 0.33 | 0.00 | 0.12 | 0.12 | 18.7 | 4.22 | 0.01 | 1.68 | 0.00 | 0.00 | 1.82 | 0.41 | 0.00 | 3.79 | 0.00 | 9.71 | 17.0 | 20.0 | – | 10.2 | 29.1 | – |
| wheel · baseline · messages 1000 | 4 (2) | 0.26 | 2.45 | 20.3 | 1.20 | 1.98 | 2.66 | 86.8 | 38.3 | 15.1 | 11.5 | 7.07 | 0.00 | 23.3 | 29.5 | 0.00 | 57.5 | 7.06 | 8.59 | 17.8 | 42.7 | – | 11.8 | 22.9 | – |
| wheel · contain · messages 1000 | 3 (2) | 0.27 | 2.35 | 18.0 | 1.29 | 2.02 | 2.34 | 85.2 | 37.5 | 15.0 | 11.1 | 6.57 | 0.00 | 23.2 | 27.3 | 0.00 | 55.5 | 6.94 | 8.63 | 17.6 | 33.5 | – | 11.8 | 17.3 | – |
| wheel · promote · messages 1000 | 4 (1) | 0.29 | 2.41 | 20.1 | 1.27 | 1.99 | 2.95 | 89.2 | 41.2 | 15.8 | 11.2 | 7.50 | 0.00 | 22.0 | 29.5 | 0.00 | 49.0 | 8.24 | 8.58 | 17.6 | 32.3 | – | 11.8 | 18.4 | – |

| against the baseline (the shipped chat, the DOM log, or xterm's DOM renderer) | CPU per frame interval p95, ratio of medians [lowest, highest trial] | main ms/s, ratio of medians [lowest, highest trial] | GPU-process CPU ms/s, ratio of medians [lowest, highest trial] |
| --- | --- | --- | --- |
| wheel · promote · messages 1000 | 0.98 [0.87, 1.09] | 1.03 [0.96, 1.17] | 1.00 [0.87, 1.03] |
| wheel · contain · messages 1000 | 0.96 [0.84, 0.98] | 0.98 [0.97, 1.00] | 0.92 [0.91, 0.94] |

## bench-scroll, contended trials (CPU ratios only; no frame claims)

chromium 159.0.8154.113, built_in_120hz. 5 trials here of 20 measured; 5 contended, 0 on a fallback back end, 0 execution failures, 0 page errors. Host idle 60.3–60.7 %.

| condition | n (contended) | CPU per frame interval p50 ms | p95 | p99 | >16.7 % | >8.3 % | >5.6 % | main ms/s | script | style+layout | paint | forced ms/s | worker CPU | thread-pool CPU | GPU-process CPU | GPU device % (whole Mac) | main blocked ms/s | commits/s | interval p50 | i p95 | i p99 | key→paint p95 | heap MB | dropped % | drift px |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| wheel · baseline · messages 1000 | 2 (2) | 0.27 | 2.67 | 20.1 | 1.37 | 2.19 | 3.11 | 81.0 | 37.4 | 13.9 | 10.7 | 6.60 | 0.00 | 21.1 | 27.0 | 0.00 | 162 | 6.57 | 8.71 | 23.4 | 58.3 | – | 11.8 | 29.6 | – |
| wheel · contain · messages 1000 | 2 (2) | 0.29 | 3.12 | 21.0 | 1.79 | 2.73 | 3.20 | 91.6 | 42.5 | 16.5 | 13.0 | 7.66 | 0.00 | 25.4 | 31.1 | 0.00 | 133 | 7.04 | 8.64 | 26.8 | 62.5 | – | 11.8 | 30.8 | – |
| wheel · promote · messages 1000 | 1 (1) | 0.27 | 3.62 | 18.2 | 1.70 | 2.65 | 3.21 | 86.9 | 42.2 | 14.5 | 10.2 | 7.61 | 0.00 | 23.5 | 26.4 | 0.00 | 195 | 8.03 | 8.64 | 24.8 | 83.7 | – | 11.8 | 29.0 | – |

| against the baseline (the shipped chat, the DOM log, or xterm's DOM renderer) | CPU per frame interval p95, ratio of medians [lowest, highest trial] | main ms/s, ratio of medians [lowest, highest trial] | GPU-process CPU ms/s, ratio of medians [lowest, highest trial] |
| --- | --- | --- | --- |
| wheel · contain · messages 1000 | 1.17 [1.14, 1.19] | 1.13 [1.06, 1.20] | 1.15 [1.15, 1.16] |
| wheel · promote · messages 1000 | 1.36 [1.36, 1.36] | 1.07 [1.07, 1.07] | 0.98 [0.98, 0.98] |

## bench-sizes

chromium 159.0.8154.113, built_in_120hz. 51 trials here of 102 measured; 51 contended, 0 on a fallback back end, 0 execution failures, 0 page errors. Host idle 55.4–66.4 %.

| condition | n (contended) | CPU per frame interval p50 ms | p95 | p99 | >16.7 % | >8.3 % | >5.6 % | main ms/s | script | style+layout | paint | forced ms/s | worker CPU | thread-pool CPU | GPU-process CPU | GPU device % (whole Mac) | main blocked ms/s | commits/s | interval p50 | i p95 | i p99 | key→paint p95 | heap MB | dropped % | drift px |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| anchored · baseline · messages 10000 · mixed · background 0 | 4 (4) | 1.98 | 2.83 | 3.55 | 0.00 | 0.17 | 0.37 | 219 | 75.0 | 48.9 | 63.3 | 0.00 | 0.00 | 24.0 | 18.4 | 0.00 | 18.9 | 116 | 8.34 | 10.4 | 18.0 | – | 21.5 | 3.97 | 0.00 |
| anchored · baseline · messages 100000 · mixed · background 0 | 4 (3) | 1.52 | 2.46 | 3.43 | 0.00 | 0.00 | 0.65 | 177 | 60.4 | 37.4 | 51.0 | 0.00 | 0.00 | 31.6 | 12.4 | 0.00 | 38.5 | 118 | 8.33 | 10.2 | 14.1 | – | 115 | 2.24 | 0.00 |
| append · baseline · messages 10000 · mixed · background 0 | 4 (4) | 0.21 | 2.94 | 13.1 | 0.34 | 2.79 | 3.43 | 81.8 | 49.4 | 8.70 | 8.38 | 4.12 | 0.00 | 29.7 | 16.3 | 0.00 | 36.0 | 11.8 | 8.36 | 16.4 | 20.2 | – | 21.9 | 9.65 | – |
| append · baseline · messages 100000 · mixed · background 0 | 4 (4) | 0.28 | 18.9 | 150 | 5.84 | 6.62 | 7.59 | 353 | 331 | 4.86 | 4.61 | 2.21 | 0.00 | 62.6 | 9.55 | 0.00 | 60.7 | 7.51 | 8.34 | 17.3 | 171 | – | 115 | 43.1 | – |
| idle · baseline | 4 (5) | 0.16 | 0.29 | 0.41 | 0.00 | 0.00 | 0.00 | 16.1 | 3.52 | 0.01 | 1.46 | 0.00 | 0.00 | 1.98 | 0.55 | 0.00 | 2.73 | 0.00 | 8.88 | 17.1 | 18.4 | – | 10.2 | 26.2 | – |
| prepend · baseline · messages 10000 · mixed · background 0 | 4 (4) | 0.20 | 0.39 | 16.4 | 0.89 | 1.24 | 1.30 | 40.0 | 19.9 | 0.84 | 2.76 | 0.65 | 0.00 | 24.7 | 10.8 | 0.00 | 8.92 | 2.91 | 9.50 | 17.6 | 21.8 | – | 22.3 | 28.8 | 0.00 |
| prepend · baseline · messages 100000 · mixed · background 0 | 4 (3) | 0.18 | 0.41 | 158 | 1.11 | 1.11 | 1.11 | 153 | 135 | 0.57 | 1.94 | 0.48 | 0.00 | 52.7 | 8.36 | 0.00 | 99.0 | 2.30 | 9.30 | 17.2 | 153 | – | 116 | 42.4 | 0.00 |
| resize · baseline · messages 10000 · mixed · background 0 | 4 (3) | 0.19 | 3.52 | 16.4 | 1.03 | 2.25 | 2.57 | 59.1 | 9.46 | 27.7 | 7.82 | 0.00 | 0.00 | 5.54 | 10.0 | 0.00 | 24.7 | 0.00 | 9.81 | 17.5 | 27.4 | – | 20.1 | 32.1 | – |
| resize · baseline · messages 100000 · mixed · background 0 | 4 (4) | 0.16 | 4.07 | 20.7 | 1.84 | 3.86 | 4.31 | 78.1 | 42.5 | 19.5 | 5.78 | 0.00 | 0.00 | 5.89 | 8.27 | 0.00 | 16.0 | 0.00 | 8.97 | 17.1 | 22.3 | – | 107 | 28.7 | – |
| switch · baseline · messages 10000 · mixed · background 1 | 4 (4) | 0.21 | 3.48 | 19.7 | 2.44 | 2.55 | 3.55 | 66.8 | 12.5 | 30.4 | 8.22 | 0.00 | 0.00 | 11.3 | 6.41 | 0.00 | 19.1 | 1.95 | 9.84 | 17.6 | 22.3 | – | 31.1 | 31.1 | – |
| switch · baseline · messages 100000 · mixed · background 1 | 4 (3) | 0.20 | 9.37 | 48.1 | 3.97 | 4.70 | 4.81 | 112 | 73.4 | 22.4 | 6.01 | 0.00 | 0.00 | 28.3 | 4.92 | 0.00 | 156 | 1.61 | 9.43 | 18.2 | 138 | – | 204 | 42.1 | – |
| wheel · baseline · messages 10000 · mixed · background 0 | 3 (6) | 0.20 | 2.20 | 10.2 | 0.31 | 1.41 | 2.19 | 67.2 | 26.2 | 15.8 | 9.53 | 5.49 | 0.00 | 21.7 | 23.0 | 0.00 | 7.61 | 9.55 | 8.34 | 10.2 | 16.9 | – | 20.9 | 3.90 | – |
| wheel · baseline · messages 100000 · mixed · background 0 | 4 (4) | 0.22 | 2.30 | 13.5 | 0.67 | 1.86 | 2.26 | 76.4 | 32.5 | 13.4 | 10.0 | 6.13 | 0.00 | 33.4 | 26.3 | 0.00 | 28.4 | 7.98 | 8.37 | 16.7 | 24.8 | – | 110 | 12.0 | – |

| against the baseline (the shipped chat, the DOM log, or xterm's DOM renderer) | CPU per frame interval p95, ratio of medians [lowest, highest trial] | main ms/s, ratio of medians [lowest, highest trial] | GPU-process CPU ms/s, ratio of medians [lowest, highest trial] |
| --- | --- | --- | --- |

## bench-sizes, contended trials (CPU ratios only; no frame claims)

chromium 159.0.8154.113, built_in_120hz. 51 trials here of 102 measured; 51 contended, 0 on a fallback back end, 0 execution failures, 0 page errors. Host idle 57.5–61.0 %.

| condition | n (contended) | CPU per frame interval p50 ms | p95 | p99 | >16.7 % | >8.3 % | >5.6 % | main ms/s | script | style+layout | paint | forced ms/s | worker CPU | thread-pool CPU | GPU-process CPU | GPU device % (whole Mac) | main blocked ms/s | commits/s | interval p50 | i p95 | i p99 | key→paint p95 | heap MB | dropped % | drift px |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| anchored · baseline · messages 10000 · mixed · background 0 | 4 (4) | 2.07 | 3.41 | 4.90 | 0.00 | 0.00 | 0.25 | 79.0 | 29.4 | 14.1 | 22.6 | 0.00 | 0.00 | 19.4 | 6.99 | 0.00 | 564 | 30.6 | 9.00 | 101 | 237 | – | 21.9 | 69.5 | 0.00 |
| anchored · baseline · messages 100000 · mixed · background 0 | 3 (3) | 2.10 | 3.40 | 4.57 | 0.00 | 0.00 | 0.00 | 91.1 | 33.8 | 16.6 | 26.6 | 0.00 | 0.00 | 15.8 | 8.15 | 0.00 | 503 | 34.0 | 9.39 | 92.2 | 195 | – | 116 | 65.6 | 0.00 |
| append · baseline · messages 10000 · mixed · background 0 | 4 (4) | 0.38 | 17.9 | 23.2 | 6.02 | 7.76 | 8.71 | 63.4 | 43.7 | 5.70 | 5.04 | 3.49 | 0.00 | 27.0 | 11.6 | 0.00 | 616 | 6.48 | 8.82 | 208 | 421 | – | 21.9 | 73.0 | – |
| append · baseline · messages 100000 · mixed · background 0 | 4 (4) | 0.34 | 105 | 210 | 10.7 | 11.1 | 11.5 | 206 | 194 | 2.37 | 2.20 | 1.38 | 0.00 | 40.8 | 5.19 | 0.01 | 656 | 2.84 | 8.64 | 302 | 1470 | – | 115 | 85.8 | – |
| idle · baseline | 5 (5) | 0.19 | 0.28 | 0.36 | 0.00 | 0.00 | 0.00 | 17.7 | 4.05 | 0.01 | 1.66 | 0.00 | 0.00 | 0.00 | 0.29 | 0.00 | 3.27 | 0.00 | 9.95 | 17.4 | 19.2 | – | 10.2 | 31.2 | – |
| prepend · baseline · messages 10000 · mixed · background 0 | 4 (4) | 0.20 | 0.48 | 22.6 | 1.38 | 1.38 | 1.53 | 36.7 | 19.9 | 0.84 | 2.08 | 0.64 | 0.00 | 32.6 | 8.14 | 0.00 | 268 | 2.30 | 9.56 | 29.4 | 262 | – | 22.3 | 53.9 | 0.00 |
| prepend · baseline · messages 100000 · mixed · background 0 | 3 (3) | 0.20 | 0.52 | 211 | 1.42 | 1.42 | 1.53 | 47.8 | 43.4 | 0.18 | 0.53 | 0.15 | 0.00 | 15.2 | 2.36 | 0.00 | 777 | 0.60 | 9.89 | 37.0 | 3824 | – | 116 | 88.3 | 0.00 |
| resize · baseline · messages 10000 · mixed · background 0 | 3 (3) | 0.20 | 2.91 | 17.2 | 1.32 | 2.44 | 2.93 | 53.4 | 7.66 | 25.5 | 8.19 | 0.00 | 0.00 | 5.16 | 8.67 | 0.00 | 137 | 0.00 | 9.96 | 21.9 | 77.0 | – | 20.0 | 41.5 | – |
| resize · baseline · messages 100000 · mixed · background 0 | 4 (4) | 0.22 | 20.3 | 35.0 | 6.98 | 11.7 | 12.6 | 72.9 | 37.3 | 22.0 | 6.18 | 0.00 | 0.00 | 17.1 | 9.02 | 0.00 | 613 | 0.00 | 15.0 | 217 | 337 | – | 107 | 77.5 | – |
| switch · baseline · messages 10000 · mixed · background 1 | 4 (4) | 0.25 | 5.90 | 22.0 | 3.84 | 3.84 | 5.45 | 58.5 | 9.91 | 30.9 | 7.69 | 0.00 | 0.00 | 6.82 | 6.02 | 0.00 | 290 | 1.92 | 13.3 | 53.3 | 187 | – | 31.1 | 55.0 | – |
| switch · baseline · messages 100000 · mixed · background 1 | 3 (3) | 0.23 | 21.8 | 51.5 | 9.01 | 9.01 | 9.01 | 83.9 | 54.3 | 19.0 | 4.50 | 0.00 | 0.00 | 21.6 | 4.21 | 0.00 | 601 | 1.18 | 14.6 | 109 | 777 | – | 204 | 78.1 | – |
| wheel · baseline · messages 10000 · mixed · background 0 | 6 (6) | 0.36 | 4.93 | 19.8 | 1.46 | 3.86 | 4.62 | 81.6 | 36.2 | 16.2 | 11.8 | 6.29 | 0.00 | 21.8 | 25.2 | 0.00 | 331 | 5.96 | 8.71 | 61.2 | 150 | – | 20.9 | 49.3 | – |
| wheel · baseline · messages 100000 · mixed · background 0 | 4 (4) | 0.29 | 3.58 | 19.9 | 1.43 | 2.83 | 3.76 | 82.2 | 38.2 | 13.6 | 10.9 | 6.97 | 0.00 | 29.5 | 27.3 | 0.00 | 245 | 7.51 | 8.66 | 31.9 | 112 | – | 109 | 37.5 | – |

| against the baseline (the shipped chat, the DOM log, or xterm's DOM renderer) | CPU per frame interval p95, ratio of medians [lowest, highest trial] | main ms/s, ratio of medians [lowest, highest trial] | GPU-process CPU ms/s, ratio of medians [lowest, highest trial] |
| --- | --- | --- | --- |

## bench-slow

chromium 159.0.8154.113, built_in_120hz. 19 trials here of 41 measured; 22 contended, 0 on a fallback back end, 0 execution failures, 0 page errors. Host idle 55.3–60.8 %.

| condition | n (contended) | CPU per frame interval p50 ms | p95 | p99 | >16.7 % | >8.3 % | >5.6 % | main ms/s | script | style+layout | paint | forced ms/s | worker CPU | thread-pool CPU | GPU-process CPU | GPU device % (whole Mac) | main blocked ms/s | commits/s | interval p50 | i p95 | i p99 | key→paint p95 | heap MB | dropped % | drift px |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| idle · baseline · cpuSlowdown 4 | 3 (5) | 0.20 | 1.54 | 4.19 | 0.25 | 0.25 | 0.25 | 37.5 | 7.60 | 0.01 | 2.93 | 0.00 | 0.00 | 4.46 | 0.61 | 0.00 | 38.0 | 0.00 | 9.95 | 17.3 | 26.7 | – | 10.2 | 33.3 | – |
| key · baseline · code · cpuSlowdown 4 | 4 (5) | 6.41 | 30.7 | 44.8 | 12.1 | 40.2 | 57.6 | 416 | 213 | 48.3 | 79.3 | 10.5 | 0.00 | 22.8 | 37.6 | 0.00 | 468 | 14.2 | 16.9 | 70.4 | 127 | 162 | 11.7 | 63.5 | – |
| key · baseline · mixed · cpuSlowdown 4 | 4 (3) | 5.49 | 10.9 | 14.3 | 0.54 | 15.5 | 47.2 | 504 | 185 | 64.1 | 158 | 5.14 | 0.00 | 27.9 | 54.9 | 0.00 | 267 | 68.0 | 8.53 | 37.4 | 66.5 | 92.5 | 11.5 | 27.7 | – |
| key · worker-set · code · cpuSlowdown 4 | 4 (3) | 3.12 | 11.1 | 14.8 | 0.62 | 12.5 | 27.7 | 272 | 70.2 | 37.4 | 88.1 | 7.94 | 52.2 | 29.7 | 43.5 | 0.00 | 354 | 17.7 | 9.12 | 37.4 | 90.4 | 123 | 10.1 | 41.2 | – |
| key · worker-set · mixed · cpuSlowdown 4 | 4 (6) | 4.25 | 11.7 | 17.2 | 0.92 | 14.6 | 30.9 | 253 | 91.4 | 25.8 | 63.4 | 2.26 | 0.00 | 11.6 | 30.6 | 0.00 | 474 | 25.0 | 9.63 | 59.4 | 96.0 | 118 | 9.68 | 54.9 | – |

| against the baseline (the shipped chat, the DOM log, or xterm's DOM renderer) | CPU per frame interval p95, ratio of medians [lowest, highest trial] | main ms/s, ratio of medians [lowest, highest trial] | GPU-process CPU ms/s, ratio of medians [lowest, highest trial] |
| --- | --- | --- | --- |
| key · worker-set · code · cpuSlowdown 4 | 0.36 [0.31, 0.38] **separated** | 0.65 [0.65, 0.67] | 1.16 [1.13, 1.18] |
| key · worker-set · mixed · cpuSlowdown 4 | 1.07 [0.72, 2.09] | 0.50 [0.33, 0.70] | 0.56 [0.42, 0.70] |

## bench-slow, contended trials (CPU ratios only; no frame claims)

chromium 159.0.8154.113, built_in_120hz. 22 trials here of 41 measured; 22 contended, 0 on a fallback back end, 0 execution failures, 0 page errors. Host idle 50.5–60.8 %.

| condition | n (contended) | CPU per frame interval p50 ms | p95 | p99 | >16.7 % | >8.3 % | >5.6 % | main ms/s | script | style+layout | paint | forced ms/s | worker CPU | thread-pool CPU | GPU-process CPU | GPU device % (whole Mac) | main blocked ms/s | commits/s | interval p50 | i p95 | i p99 | key→paint p95 | heap MB | dropped % | drift px |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| idle · baseline · cpuSlowdown 4 | 5 (5) | 0.25 | 3.21 | 4.73 | 0.00 | 0.00 | 0.00 | 25.9 | 5.52 | 0.01 | 2.38 | 0.00 | 0.00 | 0.00 | 0.07 | 0.00 | 276 | 0.00 | 15.1 | 131 | 286 | – | 10.2 | 72.1 | – |
| key · baseline · code · cpuSlowdown 4 | 5 (5) | 10.6 | 30.8 | 64.0 | 18.9 | 64.5 | 83.8 | 189 | 98.9 | 21.8 | 30.2 | 8.54 | 0.00 | 13.1 | 15.7 | 0.00 | 758 | 7.51 | 39.9 | 277 | 469 | 822 | 11.6 | 88.9 | – |
| key · baseline · mixed · cpuSlowdown 4 | 3 (3) | 10.2 | 20.1 | 27.0 | 13.7 | 62.1 | 89.5 | 145 | 61.4 | 16.3 | 31.0 | 6.44 | 0.00 | 8.56 | 13.3 | 0.00 | 805 | 9.24 | 51.0 | 200 | 275 | 432 | 11.5 | 89.2 | – |
| key · worker-set · code · cpuSlowdown 4 | 3 (3) | 10.5 | 21.5 | 27.1 | 14.4 | 63.2 | 83.8 | 122 | 41.1 | 15.1 | 29.1 | 7.71 | 24.1 | 17.6 | 29.2 | 0.00 | 869 | 6.15 | 83.5 | 267 | 483 | 701 | 10.3 | 91.9 | – |
| key · worker-set · mixed · cpuSlowdown 4 | 6 (6) | 4.90 | 14.5 | 20.0 | 2.65 | 25.0 | 43.2 | 181 | 73.1 | 16.5 | 37.9 | 3.00 | 0.29 | 9.27 | 26.8 | 0.00 | 693 | 15.4 | 14.9 | 158 | 221 | 436 | 10.4 | 75.7 | – |

| against the baseline (the shipped chat, the DOM log, or xterm's DOM renderer) | CPU per frame interval p95, ratio of medians [lowest, highest trial] | main ms/s, ratio of medians [lowest, highest trial] | GPU-process CPU ms/s, ratio of medians [lowest, highest trial] |
| --- | --- | --- | --- |
| key · worker-set · mixed · cpuSlowdown 4 | 0.72 [0.54, 1.07] | 1.24 [0.35, 1.90] | 2.01 [1.16, 2.57] |
| key · worker-set · code · cpuSlowdown 4 | 0.70 [0.69, 0.75] | 0.65 [0.29, 0.79] | 1.86 [1.19, 1.93] |

## bench-streams

chromium 159.0.8154.113, built_in_120hz. 29 trials here of 73 measured; 44 contended, 0 on a fallback back end, 0 execution failures, 0 page errors. Host idle 54.7–61.0 %.

| condition | n (contended) | CPU per frame interval p50 ms | p95 | p99 | >16.7 % | >8.3 % | >5.6 % | main ms/s | script | style+layout | paint | forced ms/s | worker CPU | thread-pool CPU | GPU-process CPU | GPU device % (whole Mac) | main blocked ms/s | commits/s | interval p50 | i p95 | i p99 | key→paint p95 | heap MB | dropped % | drift px |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| idle · baseline | 3 (6) | 0.23 | 0.33 | 0.37 | 0.00 | 0.00 | 0.00 | 21.5 | 5.07 | 0.01 | 1.92 | 0.00 | 0.00 | 0.00 | 0.54 | 0.00 | 3.09 | 0.00 | 9.67 | 17.5 | 22.8 | – | 10.2 | 25.5 | – |
| key · baseline · mixed · active 20 | 4 (6) | 23.0 | 42.0 | 55.4 | 68.4 | 93.3 | 98.9 | 395 | 219 | 62.4 | 83.1 | 51.7 | 0.00 | 56.7 | 126 | 0.00 | 588 | 113 | 42.0 | 175 | 246 | 621 | 27.6 | 86.2 | – |
| key · baseline · mixed · active 5 | 4 (5) | 6.64 | 12.5 | 17.5 | 0.98 | 26.1 | 69.9 | 340 | 147 | 50.9 | 106 | 30.9 | 0.00 | 46.6 | 92.2 | 0.00 | 524 | 78.4 | 15.9 | 58.2 | 89.0 | 98.6 | 15.9 | 59.1 | – |
| key · baseline · mixed · background 9 | 4 (3) | 8.87 | 18.0 | 23.1 | 8.24 | 55.4 | 81.9 | 371 | 221 | 73.6 | 40.2 | 50.0 | 0.00 | 38.8 | 29.8 | 0.00 | 596 | 107 | 18.5 | 73.1 | 137 | 140 | 22.0 | 67.8 | – |
| key · hidden-hold · mixed · background 9 | 3 (6) | 3.18 | 5.34 | 7.31 | 0.00 | 0.53 | 3.76 | 258 | 66.0 | 86.5 | 55.2 | 8.52 | 0.00 | 29.6 | 54.4 | 0.00 | 272 | 72.4 | 8.80 | 33.0 | 64.9 | 75.0 | 20.6 | 33.8 | – |
| key · worker-set · mixed · active 20 | 4 (5) | 22.2 | 40.4 | 62.2 | 67.6 | 91.2 | 98.1 | 279 | 130 | 58.5 | 66.0 | 47.6 | 93.3 | 58.1 | 154 | 1.41 | 708 | 76.9 | 60.9 | 253 | 344 | 1393 | 27.8 | 90.4 | – |
| key · worker-set · mixed · active 5 | 3 (7) | 3.51 | 7.29 | 10.8 | 0.00 | 3.59 | 14.9 | 311 | 109 | 41.2 | 118 | 17.5 | 27.1 | 42.7 | 81.4 | 0.00 | 287 | 73.8 | 8.58 | 30.3 | 57.2 | 112 | 15.0 | 35.6 | – |
| key · worker-set · mixed · background 9 | 4 (6) | 1.60 | 3.42 | 5.35 | 0.00 | 0.00 | 1.04 | 170 | 44.0 | 42.8 | 42.5 | 2.23 | 0.00 | 16.8 | 36.0 | 0.00 | 112 | 36.7 | 8.39 | 15.9 | 33.8 | 43.2 | 18.7 | 11.2 | – |

| against the baseline (the shipped chat, the DOM log, or xterm's DOM renderer) | CPU per frame interval p95, ratio of medians [lowest, highest trial] | main ms/s, ratio of medians [lowest, highest trial] | GPU-process CPU ms/s, ratio of medians [lowest, highest trial] |
| --- | --- | --- | --- |
| key · hidden-hold · mixed · background 9 | 0.30 [0.29, 0.30] | 0.70 [0.57, 0.90] | 1.83 [1.63, 2.31] |
| key · worker-set · mixed · active 20 | 0.96 [0.67, 1.01] | 0.70 [0.44, 1.41] | 1.22 [0.98, 1.74] |
| key · worker-set · mixed · background 9 | 0.19 [0.14, 0.25] **separated** | 0.46 [0.43, 0.58] **separated** | 1.21 [1.15, 1.54] |
| key · worker-set · mixed · active 5 | 0.58 [0.50, 0.71] | 0.92 [0.84, 0.95] | 0.88 [0.86, 0.89] |

## bench-streams, contended trials (CPU ratios only; no frame claims)

chromium 159.0.8154.113, built_in_120hz. 44 trials here of 73 measured; 44 contended, 0 on a fallback back end, 0 execution failures, 0 page errors. Host idle 51.1–60.9 %.

| condition | n (contended) | CPU per frame interval p50 ms | p95 | p99 | >16.7 % | >8.3 % | >5.6 % | main ms/s | script | style+layout | paint | forced ms/s | worker CPU | thread-pool CPU | GPU-process CPU | GPU device % (whole Mac) | main blocked ms/s | commits/s | interval p50 | i p95 | i p99 | key→paint p95 | heap MB | dropped % | drift px |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| idle · baseline | 6 (6) | 0.19 | 0.27 | 0.33 | 0.00 | 0.00 | 0.00 | 17.3 | 3.79 | 0.01 | 1.58 | 0.00 | 0.00 | 0.00 | 0.14 | 0.00 | 3.05 | 0.00 | 10.4 | 17.4 | 19.7 | – | 10.2 | 31.9 | – |
| key · baseline · mixed · active 20 | 6 (6) | 20.2 | 44.5 | 54.9 | 58.2 | 90.8 | 98.7 | 127 | 60.0 | 28.4 | 28.7 | 20.9 | 0.00 | 21.5 | 49.0 | 0.05 | 867 | 21.4 | 145 | 460 | 716 | 4902 | 29.6 | 95.3 | – |
| key · baseline · mixed · active 5 | 5 (5) | 7.19 | 15.1 | 19.9 | 2.97 | 38.3 | 75.7 | 187 | 88.1 | 26.0 | 53.3 | 18.8 | 0.00 | 30.1 | 48.4 | 0.43 | 738 | 51.1 | 25.8 | 125 | 175 | 226 | 15.9 | 79.9 | – |
| key · baseline · mixed · background 9 | 3 (3) | 9.45 | 20.0 | 23.2 | 7.32 | 55.6 | 70.1 | 168 | 101 | 30.1 | 20.3 | 19.4 | 0.00 | 22.0 | 16.1 | 0.00 | 799 | 51.8 | 31.5 | 159 | 200 | 413 | 22.3 | 84.9 | – |
| key · hidden-hold · mixed · background 9 | 6 (6) | 3.05 | 5.22 | 7.44 | 0.00 | 0.47 | 3.57 | 119 | 32.8 | 33.0 | 28.4 | 5.88 | 0.00 | 16.3 | 28.3 | 0.00 | 774 | 25.6 | 16.7 | 75.2 | 179 | 208 | 20.3 | 68.4 | – |
| key · worker-set · mixed · active 20 | 5 (5) | 21.2 | 38.8 | 51.5 | 58.5 | 88.3 | 95.7 | 120 | 52.0 | 27.8 | 28.0 | 21.7 | 30.5 | 25.5 | 80.5 | 0.00 | 863 | 21.0 | 158 | 516 | 624 | 7906 | 30.9 | 95.4 | – |
| key · worker-set · mixed · active 5 | 7 (7) | 6.47 | 12.8 | 15.9 | 0.97 | 26.6 | 66.0 | 126 | 61.8 | 15.5 | 35.5 | 12.1 | 15.7 | 27.7 | 60.0 | 0.00 | 857 | 33.6 | 41.1 | 151 | 234 | 252 | 14.8 | 85.6 | – |
| key · worker-set · mixed · background 9 | 6 (6) | 1.97 | 4.21 | 5.65 | 0.00 | 0.00 | 1.09 | 123 | 34.3 | 30.9 | 27.7 | 3.24 | 0.00 | 13.8 | 34.2 | 0.00 | 480 | 26.1 | 9.28 | 54.8 | 95.3 | 94.5 | 19.3 | 52.7 | – |

| against the baseline (the shipped chat, the DOM log, or xterm's DOM renderer) | CPU per frame interval p95, ratio of medians [lowest, highest trial] | main ms/s, ratio of medians [lowest, highest trial] | GPU-process CPU ms/s, ratio of medians [lowest, highest trial] |
| --- | --- | --- | --- |
| key · worker-set · mixed · background 9 | 0.21 [0.17, 0.26] | 0.74 [0.56, 1.08] | 2.12 [1.71, 2.42] |
| key · hidden-hold · mixed · background 9 | 0.26 [0.23, 0.29] | 0.71 [0.32, 1.20] | 1.75 [0.89, 2.76] |
| key · worker-set · mixed · active 20 | 0.87 [0.74, 1.04] | 0.94 [0.58, 2.29] | 1.64 [1.21, 3.08] |
| key · worker-set · mixed · active 5 | 0.85 [0.75, 0.94] | 0.68 [0.29, 1.13] | 1.24 [0.66, 1.47] |

## bench-webkit

webkit 27.2, dell_60hz. 10 trials here of 14 measured; 4 contended, 0 on a fallback back end, 0 execution failures, 0 page errors. Host idle 58.1–60.2 %.

| condition | n (contended) | CPU per frame interval p50 ms | p95 | p99 | >16.7 % | >8.3 % | >5.6 % | main ms/s | script | style+layout | paint | forced ms/s | worker CPU | thread-pool CPU | GPU-process CPU | GPU device % (whole Mac) | main blocked ms/s | commits/s | interval p50 | i p95 | i p99 | key→paint p95 | heap MB | dropped % | drift px |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| idle · baseline | 3 (2) | – | – | – | – | – | – | – | – | – | – | – | – | – | – | 0.00 | – | 0.00 | 16.7 | 23.6 | 36.3 | – | – | 4.82 | – |
| stream · baseline · code | 4 (0) | – | – | – | – | – | – | – | – | – | – | – | – | – | – | 0.00 | – | 19.2 | 16.6 | 21.7 | 32.6 | – | – | 4.25 | – |
| stream · worker-set · code | 3 (2) | – | – | – | – | – | – | – | – | – | – | – | – | – | – | 0.00 | – | 19.2 | 16.6 | 21.9 | 42.0 | – | – | 4.61 | – |

| against the baseline (the shipped chat, the DOM log, or xterm's DOM renderer) | CPU per frame interval p95, ratio of medians [lowest, highest trial] | main ms/s, ratio of medians [lowest, highest trial] | GPU-process CPU ms/s, ratio of medians [lowest, highest trial] |
| --- | --- | --- | --- |
| stream · worker-set · code | – | – | – |

## bench-webkit, contended trials (CPU ratios only; no frame claims)

webkit 27.2, dell_60hz. 4 trials here of 14 measured; 4 contended, 0 on a fallback back end, 0 execution failures, 0 page errors. Host idle 59.2–60.6 %.

| condition | n (contended) | CPU per frame interval p50 ms | p95 | p99 | >16.7 % | >8.3 % | >5.6 % | main ms/s | script | style+layout | paint | forced ms/s | worker CPU | thread-pool CPU | GPU-process CPU | GPU device % (whole Mac) | main blocked ms/s | commits/s | interval p50 | i p95 | i p99 | key→paint p95 | heap MB | dropped % | drift px |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| idle · baseline | 2 (2) | – | – | – | – | – | – | – | – | – | – | – | – | – | – | 0.00 | – | 0.00 | 16.7 | 26.2 | 34.4 | – | – | 4.56 | – |
| stream · worker-set · code | 2 (2) | – | – | – | – | – | – | – | – | – | – | – | – | – | – | 0.00 | – | 19.2 | 16.6 | 27.6 | 40.9 | – | – | 6.43 | – |

| against the baseline (the shipped chat, the DOM log, or xterm's DOM renderer) | CPU per frame interval p95, ratio of medians [lowest, highest trial] | main ms/s, ratio of medians [lowest, highest trial] | GPU-process CPU ms/s, ratio of medians [lowest, highest trial] |
| --- | --- | --- | --- |

## bench-worker-chromium

76 trials, 14 contended ones set aside. Main CPU per operation is trace thread time less the empty-operation control (0.24 ms), so it includes encoding, posting, deserialising and rebuilding.

| task · place · characters | n | main CPU ms/op | worker CPU ms/op | round trip p50 ms | p95 ms |
| --- | --- | --- | --- | --- | --- |
| highlight · main · chars 6000 | 4 | 22.2 | 0.00 | 69.2 | 122 |
| highlight · main · chars 32000 | 4 | 107 | 0.00 | 250 | 584 |
| highlight · worker · chars 6000 | 4 | 1.03 | 21.8 | 42.1 | 234 |
| highlight · worker · chars 32000 | 4 | 2.61 | 97.8 | 113 | 217 |
| log · main · chars 6000 | 4 | 0.28 | 0.00 | 0.06 | 0.09 |
| log · main · chars 32000 | 4 | 1.14 | 0.00 | 0.24 | 0.47 |
| log · worker · chars 6000 | 4 | 0.41 | 0.23 | 0.35 | 7.70 |
| log · worker · chars 32000 | 4 | 1.48 | 0.61 | 1.01 | 13.6 |
| log · worker-transfer · chars 6000 | 4 | 0.48 | 0.26 | 0.46 | 3.08 |
| log · worker-transfer · chars 32000 | 4 | 1.56 | 0.63 | 1.23 | 6.63 |
| markdown · main · chars 6000 | 4 | 2.53 | 0.00 | 2.41 | 3.91 |
| markdown · main · chars 32000 | 4 | 9.03 | 0.00 | 12.6 | 88.5 |
| markdown · worker · chars 6000 | 4 | 0.51 | 2.63 | 3.84 | 18.6 |
| markdown · worker · chars 32000 | 4 | 1.30 | 9.05 | 14.1 | 68.3 |
| none · main · chars 0 | 4 | 0.00 | 0.00 | 0.00 | 0.01 |

| policy · streams at 200 tokens/s | n | submitted | delivered | most pending | staleness p50 ms | p95 ms |
| --- | --- | --- | --- | --- | --- | --- |
| every · streams 5 | 4 | 285 | 285 | 88.0 | 27.7 | 2029 |
| every · streams 20 | 4 | 1140 | 1140 | 570 | 1367 | 11956 |
| latest · streams 5 | 4 | 283 | 281 | 5.00 | 24.5 | 252 |
| latest · streams 20 | 4 | 1140 | 757 | 20.0 | 100 | 541 |

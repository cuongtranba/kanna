---
target: ref-colocated-bun-test
scope: block
base: ref-colocated-bun-test#n17076@v1:sha256:66eb4f0e1889b48c03221d8ffec4a05a1b1a079a7771258e800c832b92f1ee29
---
Vitest 5 through Vite+ (`vp test`), executed by Bun (`bun --bun vp test run`), as the single runner for every colocated test under src/, scripts/ and wiki/scripts/. Playwright specs under e2e/ are outside this ref: the CI `browser` job runs all of them, and a local run names the affected specs. Test file naming: <module>.test.ts or <module>.test.tsx. Live integration tests end in .live.test.ts and are gated by env.

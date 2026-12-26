---
target: ref-colocated-bun-test
scope: block
base: ref-colocated-bun-test#n17092@v1:sha256:b94a5145bb5e07c3d2d4077dd956c4197fb67bc65385d2419006b3427a1b7cd9
---
Vitest 5 through Vite+ (`vp test`), executed by Bun (`bun --bun vp test run`), as the single runner for every colocated test under src/, scripts/ and wiki/scripts/. Playwright specs under e2e/ are outside this ref: the `E2E` workflow runs all of them after a merge to main, and a local run names the affected specs. Test file naming: <module>.test.ts or <module>.test.tsx. Live integration tests end in .live.test.ts and are gated by env.

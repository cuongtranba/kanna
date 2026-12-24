---
target: ref-colocated-bun-test
scope: block
base: ref-colocated-bun-test#n16716@v1:sha256:2d945da53a0cda798816739c560477c489132b80b73e2fa769466f06cd0741b0
---

Vitest 5 through Vite+ (`vp test`), executed by Bun (`bun --bun vp test run`), as the single runner for every colocated test under src/, scripts/ and wiki/scripts/. Playwright specs under e2e/ are outside this ref and run on demand through `bun run test:e2e`. Test file naming: <module>.test.ts or <module>.test.tsx. Live integration tests end in .live.test.ts and are gated by env.

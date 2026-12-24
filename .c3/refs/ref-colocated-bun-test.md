---
id: ref-colocated-bun-test
c3-version: 4
c3-seal: 51937211cf6a7b5f351104e67540c0c3ed88437e04f7f09e85486d1376202fa6
title: Colocated Test (Vitest under Bun)
type: ref
goal: Tests sit next to the file under test, named *.test.ts(x), and run on Vitest through vp test inside the Bun runtime — no separate test directory, no second runner.
---

# colocated-bun-test

## Goal

Tests sit next to the file under test, named *.test.ts(x), and run on Vitest through vp test inside the Bun runtime — no separate test directory, no second runner.

## Choice

Vitest 5 through Vite+ (`vp test`), executed by Bun (`bun --bun vp test run`), as the single runner for every colocated test under src/, scripts/ and wiki/scripts/. Playwright specs under e2e/ are outside this ref: the CI `browser` job runs all of them, and a local run names the affected specs. Test file naming: <module>.test.ts or <module>.test.tsx. Live integration tests end in .live.test.ts and are gated by env.

## Why

Keeps tests visible and close to behavior. Vitest shares vite.config.ts with the client build and isolates each file in its own worker, and running it under Bun keeps `bun:sqlite`, `Bun.serve`, `Bun.Terminal` and `Bun.spawn` available to server tests. Plain `bun test` was rejected: its single process let module mocks and leaked React roots affect unrelated files, and it cannot share the Vite config. Vitest under Node was rejected because Node does not provide those Bun APIs. The ref id keeps its historical `bun-test` spelling because many component facts cite it.

## How

| Guideline | Example |
| --- | --- |
| Test lives next to impl | src/server/auth.ts + auth.test.ts |
| Test API comes from vite-plus/test | import { describe, expect, test } from "vite-plus/test" |
| Live APIs gated by .live.test.ts and an env flag | title-generation.live.test.ts |
| Use bun run test <path> to scope runs | bun run test src/server/agent.test.ts |

---
title: Dev Workflow
description: Local setup, worktrees, fast iteration.
---

## Setup

```bash
git clone https://github.com/cuongtranba/kanna
cd kanna
bun install
```

## Run the dev server

```bash
bun run dev
```

This starts **two** processes: the Vite+ client (`vp dev`, which needs Node 22.18+ or 24.11+) on `:5174` and the server on
`:5175` (always the client port + 1). Open the **client** port —
[`localhost:5174`](http://localhost:5174) — for HMR. `--port` changes the client
port and the server follows.

`bun run dev` also sets `KANNA_RUNTIME_PROFILE=dev`, so it reads and writes
`~/.kanna-dev` instead of `~/.kanna`. Your real chats are never at risk from a
dev run.

Two other shapes worth knowing:

```bash
bun run build        # the client, then the native executable dist/server/kanna
bun run start        # run that executable as a single process on :3210
bun run install:dev  # build, then install this tree globally as the `kanna` CLI
```

Only `bun run dev` and the tests run the server from source. `bin/kanna` is a shell
launcher that starts `dist/server/kanna`, so build again after changing server code.

## Work in a git worktree

Long-running changes belong in a worktree, so they are isolated from the main
checkout and from every other in-flight change:

```bash
git worktree add -b feat/<topic> .worktrees/<topic> origin/main
cd .worktrees/<topic>
```

This repo routinely has a dozen or more live worktrees; that is why the
architecture budget caps module sizes with ceilings rather than exact line pins.

## Fast test iteration

```bash
bun run test src/server/<file>.test.ts
```

`bun run test` runs Vitest under Bun — see [Lint & Tests](/guides/contributing/lint-and-tests/).

## Before you push

```bash
bun run check   # vp check (lint + types) → lint:comments → lint:flex-overflow → build:client → check:bundle
bun run test src/server/<file>.test.ts   # the suites your change can break
```

CI runs the full unit suite and the visual comparison on the pull request, and the browser specs after the merge. The full gate list is in
[Lint & Tests](/guides/contributing/lint-and-tests/).

## C3 docs

Query `.c3/` before you code and update it in the same PR when a boundary moves.
See [Architecture](/guides/contributing/architecture/#c3-component-docs).

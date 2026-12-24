---
id: ref-side-effect-adapter
c3-seal: 724cf7567893c864210938414da6a58871caa4103153cf6b215c6fa8195eed88
title: side-effect-adapter
type: ref
goal: Keep every `node:fs`, `node:child_process`, `node:http`/`https`, `bun:sqlite`/`better-sqlite3`/`pg`, and `Bun.spawn`/`Bun.$`/`Bun.file`/`Bun.serve`/`Bun.Terminal` call site in a single, named, leaf-level wrapper file so the rest of `src/server/**` can stay pure and the seal is mechanically enforceable by Oxlint without per-file allow-lists.
---

## Goal

Keep every `node:fs`, `node:child_process`, `node:http`/`https`, `bun:sqlite`/`better-sqlite3`/`pg`, and `Bun.spawn`/`Bun.$`/`Bun.file`/`Bun.serve`/`Bun.Terminal` call site in a single, named, leaf-level wrapper file so the rest of `src/server/**` can stay pure and the seal is mechanically enforceable by Oxlint without per-file allow-lists.

## Choice

Two-shape adapter convention, both colocated next to the module that owns the port:

1. **Leaf-IO module** — a file whose only responsibility is the side effect itself. Suffix: `<name>.adapter.ts`. Examples on main: `src/server/storage/fs-storage.adapter.ts`, `src/server/terminal-manager-io.adapter.ts`, `src/server/machine-name.adapter.ts`, `src/server/home-dir.adapter.ts`.
2. **Mixed-concern module** — domain logic stays in `<name>.ts`; the IO it needs is extracted into a sibling `<name>-io.adapter.ts` and re-imported. Examples on main: `src/server/diff-store.ts` + `src/server/diff-store-io.adapter.ts`, `src/server/server.ts` + `src/server/server-io.adapter.ts`, `src/server/app-settings.ts` + `src/server/app-settings-io.adapter.ts`.

Files matching `src/server/**/*.adapter.ts` (or `src/server/adapters/**`, a glob kept for a directory that no longer exists) are the only exempt globs in the `no-restricted-imports` + `no-restricted-globals` override in `lint.config.ts`. Tests, `__fixtures__`, and `test-helpers` are also exempt.

## Why

A pure rename-the-file convention was picked over alternatives because:

- **Per-component allow-lists were tried and rejected** during the 90 → 0 ratchet burndown (PRs #283-#302). Each new component added meant another ESLint override block; the config grew unbounded.
- **Dependency injection alone is not sufficient** — leaf modules must eventually call the real `fs.readFile`, and forcing every leaf through a port interface just to satisfy lint pushed boilerplate into every consumer without adding test seams (consumers already mock through the leaf).
- **Filename is greppable, AST-checkable, and survives moves**. `*.adapter.ts` shows up in IDE search, in `c3x lookup`, in CODEOWNERS, and in PR diffs — no need to remember which globs are exempt.
- **The `-io` infix tells the next reader** that the parent module is a mixed-concern domain file, not a leaf wrapper, and that the IO calls were intentionally extracted (not yet refactored into a port). Without the infix, reviewers cannot distinguish "this file is allowed to call `fs` because it's an adapter" from "this file is allowed to call `fs` because someone forgot to extract".

This boundary is verified by `bun run lint` failing on any new side-effect import in a non-adapter file (final flip landed in PR #303; ratchet tooling deleted in the same PR).

## How

Two file templates, taken verbatim from main.

**Shape 1 — leaf-IO module.** Source: `src/server/machine-name.adapter.ts`. The whole file is the wrapper. No domain logic.

```ts
// src/server/machine-name.adapter.ts
import { hostname } from "node:os"
import process from "node:process"
import { spawnSync } from "node:child_process"

function runAndRead(command: string, args: string[]) {
  const result = spawnSync(command, args, { encoding: "utf8" })
  if (result.status !== 0) return null
  const value = result.stdout.trim()
  return value || null
}

export function getMachineDisplayName() {
  if (process.platform === "darwin") {
    const computerName = runAndRead("scutil", ["--get", "ComputerName"])
    if (computerName) {
      return computerName
    }
  }

  const rawHostname = hostname().trim()
  return rawHostname.replace(/\.local$|\.lan$/i, "") || "This Machine"
}
```

**Shape 2 — mixed-concern split.** Source: `src/server/server-io.adapter.ts` paired with `src/server/server.ts` and `src/server/http-api-routes.ts`.

```ts
// src/server/server-io.adapter.ts
import { realpath, stat } from "node:fs/promises"
import type { Stats } from "node:fs"
import type { JsonValue } from "#shared/json.ts"
import type { BunFile, Server } from "bun"

export type ServerFile = BunFile
export type ServerStats = Stats

export function getServerFile(p: string): ServerFile {
  return Bun.file(p)
}

export function realPathOrNull(p: string): Promise<string | null> {
  return realpath(p).catch(() => null)
}

export function statFile(p: string): Promise<Stats> {
  return stat(p)
}

export function serveHttp<T = JsonValue>(opts: Bun.Serve.Options<T>): Server<T> {
  return Bun.serve(opts)
}
```

```ts
// src/server/http-api-routes.ts
import { getServerFile, statFile, type ServerStats } from "#server/server-io.adapter.ts"

info = await statFile(filePath)
const file = getServerFile(filePath)

// src/server/server.ts
import { serveHttp } from "#server/server-io.adapter.ts"

server = serveHttp<SocketState>({
  port: actualPort,
  hostname,
  development,
  maxRequestBodySize: MAX_REQUEST_BODY_BYTES,
  fetch: fetchHandler,
  websocket: buildBeaconAwareWebsocket(router, beacon.connection),
})
```

REQUIRED:

- Filename suffix `.adapter.ts` for both shapes.
- Adapter wraps **one primitive surface** (fs, spawn, http, Bun global, …); do not stack unrelated IO into a single adapter just to satisfy lint.
- Adapter has no domain decisions: it normalizes shape (e.g. `statOrNull`) but does not interpret state.
- For Shape 2, the parent file imports through the sibling adapter only — no direct `node:fs` import survives.

OPTIONAL:

- Adapters MAY export typed helpers (`SpawnSyncResult`, `CapturedRun`) so consumers do not import `node:*` types either.
- Adapters MAY re-export node types (`export type { Stats } from "node:fs"`) to keep consumers off the restricted import list.

NOT THIS:

- Do not add `// eslint-disable-next-line no-restricted-imports` to a non-adapter file. The seal has no escape valve; adding a disable was rejected during the burndown as it defeats the audit value.
- Do not rename a mixed-concern file to `<name>.adapter.ts` just to silence the rule — that hides the fact that domain logic is still co-located with IO. Use the `-io.adapter.ts` sibling instead.
- Do not put adapters under arbitrary paths like `src/server/lib/io/`. The colocation rule (sibling-next-to-consumer) is what makes ownership obvious in PR diffs.

---
target: ref-side-effect-adapter
scope: block
base: ref-side-effect-adapter#n16900@v1:sha256:d424d3068f1b4f5fd72937bcefd7149fc60a1d723a49a0c8de2ae46ce84e4bdf
---

ts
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

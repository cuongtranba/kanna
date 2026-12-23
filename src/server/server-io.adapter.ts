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

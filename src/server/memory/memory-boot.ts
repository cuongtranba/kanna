import path from "node:path"
import { MEMORY_DISABLE_ENV, type MemorySettings } from "#shared/settings/memory.ts"
import { createMemoryAccess, type MemoryAccess } from "#server/memory/memory-access.ts"
import { createMemoryFiles } from "#server/memory/memory-files.adapter.ts"
import { MemoryStore, type MemoryFiles } from "#server/memory/memory-store.ts"

export interface MemoryBootArgs {
  appSettings: { getSnapshot(): { memory: MemorySettings } }
  dataDir: string
  env: Readonly<Record<string, string | undefined>>
  files?: MemoryFiles
}

export function startMemory(args: MemoryBootArgs): MemoryAccess {
  const settings = () => args.appSettings.getSnapshot().memory
  const root = () => settings().directory || path.join(args.dataDir, "memory")
  return createMemoryAccess(new MemoryStore(args.files ?? createMemoryFiles(root)), settings, args.env[MEMORY_DISABLE_ENV] === "1")
}

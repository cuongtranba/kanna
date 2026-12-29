import path from "node:path"
import { MEMORY_DISABLE_ENV, type MemorySettings } from "#shared/settings/memory.ts"
import type { TranscriptEntry } from "#shared/types.ts"
import { createMemoryAccess, type MemoryAccess } from "#server/memory/memory-access.ts"
import { createMemoryFiles } from "#server/memory/memory-files.adapter.ts"
import { createMemoryPasses, type MemoryModel, type MemoryPasses } from "#server/memory/memory-passes.ts"
import { MemoryStore, type MemoryFiles } from "#server/memory/memory-store.ts"
import type { OAuthTokenPool } from "#server/oauth-pool/oauth-token-pool.ts"
import { getQuickResponseWorkspace, QuickResponseAdapter } from "#server/quick-response.ts"

export interface MemoryBootArgs {
  appSettings: { getSnapshot(): { memory: MemorySettings } }
  store: {
    dataDir: string
    getChat(chatId: string): { projectId: string } | null | undefined
    getRecentRawEntries(chatId: string, limit: number): readonly TranscriptEntry[]
  }
  env: Readonly<Record<string, string | undefined>>
  oauthPool?: OAuthTokenPool | null
  files?: MemoryFiles
  model?: MemoryModel
}

export interface MemoryRuntime {
  access: MemoryAccess
  passes: MemoryPasses
  noteTurnOutcome(chatId: string, outcome: "finished" | "failed" | "cancelled"): void
}

function quickResponseModel(oauthPool: OAuthTokenPool | null): MemoryModel {
  const quickResponse = new QuickResponseAdapter({ oauthPool })
  return (request) => quickResponse.generateStructured({ ...request, cwd: getQuickResponseWorkspace() })
}

export function startMemory(args: MemoryBootArgs): MemoryRuntime {
  const settings = () => args.appSettings.getSnapshot().memory
  const root = () => settings().directory || path.join(args.store.dataDir, "memory")
  const access = createMemoryAccess(
    new MemoryStore(args.files ?? createMemoryFiles(root)),
    settings,
    args.env[MEMORY_DISABLE_ENV] === "1",
  )
  const passes = createMemoryPasses(access, args.model ?? quickResponseModel(args.oauthPool ?? null), {
    projectIdOf: (chatId) => args.store.getChat(chatId)?.projectId ?? null,
    recentEntries: (chatId, limit) => args.store.getRecentRawEntries(chatId, limit),
  })
  return {
    access,
    passes,
    noteTurnOutcome(chatId, outcome) {
      if (outcome === "finished") void passes.noteTurnFinished(chatId)
    },
  }
}

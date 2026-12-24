import type { z } from "zod"
import type { boardSyncStatusSchema } from "#shared/commands/results/board.ts"
import type { ProviderId, RemoteSourceRef } from "#shared/boards/types.ts"

export interface RemoteItem {
  externalId: string
  url: string
  title: string
  body: string | null
  state: "open" | "closed"
  labels: readonly string[]
  assignee: string | null
  updatedAt: number
}

export interface ProviderAuth {
  token: string
}

export interface RemoteSource {
  ref: RemoteSourceRef
  label: string
}

export interface PullInput {
  auth: ProviderAuth
  source: RemoteSourceRef
  cursor: string | null
  limit: number
}

export interface RateLimit {
  remaining: number
  resetAt: number
}

export interface PullResult {
  items: readonly RemoteItem[]
  cursor: string | null
  rateLimit: RateLimit | null
}

export interface PushChange {
  externalId: string | null
  title: string
  body: string | null
  state: "open" | "closed"
}

export interface PushInput {
  auth: ProviderAuth
  source: RemoteSourceRef
  changes: readonly PushChange[]
}

export type PushOutcome =
  | { ok: true; externalId: string; url: string; remoteUpdatedAt: number }
  | { ok: false; retryable: boolean; message: string }

export interface BoardSyncProvider {
  readonly id: ProviderId
  readonly capabilities: { push: boolean }
  discoverSources(auth: ProviderAuth): Promise<readonly RemoteSource[]>
  pull(input: PullInput): Promise<PullResult>
  push(input: PushInput): Promise<readonly PushOutcome[]>
}

export type SyncColumnRef = NonNullable<SyncColumnRouting["open"]>

export type SyncColumnRouting = BoardSyncStatus["routing"]

export type RepoSuggestion = BoardSyncStatus["suggestedRepos"][number]

export type RepoBoardOwner = NonNullable<RepoSuggestion["boundTo"]>

export type BoardSyncStatus = z.output<typeof boardSyncStatusSchema>

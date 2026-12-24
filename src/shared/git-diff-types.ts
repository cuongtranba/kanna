import type { z } from "zod"
import type {
  branchActionFailureSchema,
  branchActionSuccessSchema,
  chatBranchListEntrySchema,
  chatBranchListResultSchema,
  chatCreateBranchResultSchema,
  chatMergePreviewResultSchema,
  chatSyncResultSchema,
  diffCommitModeSchema,
  diffCommitResultSchema,
  gitHubPublishInfoSchema,
  gitHubRepoAvailabilityResultSchema,
  gitWorktreeSchema,
} from "#shared/git-diff-types.schema.ts"

export interface ChatDiffFile {
  path: string
  changeType: "added" | "deleted" | "modified" | "renamed"
  isUntracked: boolean
  additions: number
  deletions: number
  patchDigest: string
  mimeType?: string
  size?: number
}

export interface ChatBranchHistoryEntry {
  sha: string
  summary: string
  description: string
  authorName?: string
  authoredAt: string
  tags: string[]
  githubUrl?: string
}

export interface ChatBranchHistorySnapshot {
  entries: ChatBranchHistoryEntry[]
}

export type ChatBranchListEntryKind = ChatBranchListEntry["kind"]

export type ChatBranchListEntry = z.output<typeof chatBranchListEntrySchema>

export type ChatBranchListResult = z.output<typeof chatBranchListResultSchema>

export type GitHubPublishInfo = z.output<typeof gitHubPublishInfoSchema>

export type GitHubRepoAvailabilityResult = z.output<typeof gitHubRepoAvailabilityResultSchema>

export interface BranchMetadata {
  branchName?: string
  defaultBranchName?: string
  hasOriginRemote?: boolean
  originRepoSlug?: string
  hasUpstream?: boolean
}

export interface UpstreamStatus {
  aheadCount?: number
  behindCount?: number
  lastFetchedAt?: string
}

export interface ChatDiffSnapshot extends BranchMetadata, UpstreamStatus {
  status: "unknown" | "ready" | "no_repo"
  files: ChatDiffFile[]
  branchHistory?: ChatBranchHistorySnapshot
}

export type BranchActionSuccess = z.output<typeof branchActionSuccessSchema>

export type BranchActionFailure = z.output<typeof branchActionFailureSchema>

export const GIT_SYNC_ACTIONS = ["fetch", "pull", "push", "publish"] as const
export type GitSyncAction = (typeof GIT_SYNC_ACTIONS)[number]

export const GIT_REPO_VISIBILITIES = ["public", "private"] as const
export type GitRepoVisibility = (typeof GIT_REPO_VISIBILITIES)[number]

export type ChatSyncSuccess = Extract<ChatSyncResult, { ok: true }>

export type ChatSyncFailure = Extract<ChatSyncResult, { ok: false }>

export type ChatSyncResult = z.output<typeof chatSyncResultSchema>

export type DiffCommitMode = z.output<typeof diffCommitModeSchema>

export type ChatCheckoutBranchSuccess = BranchActionSuccess
export type ChatCheckoutBranchFailure = BranchActionFailure
export type ChatCheckoutBranchResult = ChatCheckoutBranchSuccess | ChatCheckoutBranchFailure

export type ChatCreateBranchSuccess = Extract<ChatCreateBranchResult, { ok: true }>
export type ChatCreateBranchFailure = BranchActionFailure
export type ChatCreateBranchResult = z.output<typeof chatCreateBranchResultSchema>

export type ChatMergePreviewStatus = ChatMergePreviewResult["status"]

export type ChatMergePreviewResult = z.output<typeof chatMergePreviewResultSchema>

export type ChatMergeBranchSuccess = BranchActionSuccess
export type ChatMergeBranchFailure = BranchActionFailure
export type ChatMergeBranchResult = ChatMergeBranchSuccess | ChatMergeBranchFailure

export type DiffCommitSuccess = Extract<DiffCommitResult, { ok: true }>

export type DiffCommitFailure = Extract<DiffCommitResult, { ok: false }>

export type DiffCommitResult = z.output<typeof diffCommitResultSchema>

export const DETACHED_BRANCH = "(detached)"

export type GitWorktree = z.output<typeof gitWorktreeSchema>

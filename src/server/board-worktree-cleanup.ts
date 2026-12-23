import { toError } from "#shared/errors.ts"
import type { WorktreeCleanupOutcome } from "#shared/commands/results/board.ts"

import { BoardStoreError } from "#server/board-store.ts"
import type { BoardRegistry } from "#server/board-registry.ts"
import { resolveStartWorkProjectId } from "#shared/boards/start-work.ts"
import {
  CLEANUP_DECLINED,
  discardBlockedReason,
  mergeBlockedReason,
  pendingCleanupWorktree,
  type CleanupDecision,
  type WorktreeCleanupView,
} from "#shared/boards/worktree-cleanup.ts"
import { DETACHED_BRANCH, type GitWorktree } from "#shared/types.ts"
import { cardBranchName, type StartWorkProject } from "#server/board-start-work.ts"

export interface MergePreview {
  commitCount: number
  hasConflicts: boolean
}

export interface WorktreeCleanupDeps {
  registry: BoardRegistry
  getProject(projectId: string): StartWorkProject | null
  listWorktrees(repoRoot: string): Promise<GitWorktree[]>
  isDirty(worktreePath: string): Promise<{ dirty: boolean; fileCount: number }>
  previewMerge(repoRoot: string, branch: string): Promise<MergePreview>
  mergeBranch(projectId: string, repoRoot: string, branch: string): Promise<{ ok: boolean; message: string }>
  removeWorktree(repoRoot: string, worktreePath: string, opts: { force: boolean }): Promise<void>
}

export type { WorktreeCleanupOutcome }

interface Resolved {
  worktreePath: string
  branch: string
  project: StartWorkProject
}

async function locate(deps: WorktreeCleanupDeps, cardId: string): Promise<Resolved | null> {
  const detail = deps.registry.cardDetail(cardId)
  if (!detail) throw new BoardStoreError("not_found", `card ${cardId} does not exist`)

  const board = deps.registry.getBoard(detail.card.boardId)
  if (!board) throw new BoardStoreError("not_found", `board ${detail.card.boardId} does not exist`)

  const projectId = resolveStartWorkProjectId(detail.card, board)
  if (!projectId) return null
  const project = deps.getProject(projectId)
  if (!project) return null

  const column = deps.registry.listColumns(board.id).find((entry) => entry.id === detail.card.columnId)
  const worktrees = await deps.listWorktrees(project.localPath).catch(toError)
  if (worktrees instanceof Error) return null
  const worktreePath = pendingCleanupWorktree({
    columnSemantic: column?.semantic ?? null,
    links: detail.links,
    existingWorktreePaths: new Set(worktrees.map((entry) => entry.path)),
  })
  if (!worktreePath) return null

  const branch = worktrees.find((entry) => entry.path === worktreePath)?.branch
  return {
    worktreePath,
    branch:
      branch && branch !== DETACHED_BRANCH
        ? branch
        : cardBranchName(detail.card.id, detail.card.title, detail.externalRef),
    project,
  }
}

async function price(deps: WorktreeCleanupDeps, found: Resolved): Promise<WorktreeCleanupView> {
  const [dirty, preview] = await Promise.all([
    deps.isDirty(found.worktreePath),
    deps.previewMerge(found.project.localPath, found.branch),
  ])
  return {
    worktreePath: found.worktreePath,
    branch: found.branch,
    dirtyFileCount: dirty.fileCount,
    unmergedCommitCount: preview.commitCount,
    hasConflicts: preview.hasConflicts,
  }
}

export async function worktreeCleanupView(
  deps: WorktreeCleanupDeps,
  cardId: string,
): Promise<WorktreeCleanupView | null> {
  const found = await locate(deps, cardId)
  return found ? await price(deps, found) : null
}

export async function resolveWorktreeCleanup(
  deps: WorktreeCleanupDeps,
  cardId: string,
  decision: CleanupDecision,
): Promise<WorktreeCleanupOutcome> {
  const found = await locate(deps, cardId)
  if (!found) throw new BoardStoreError("not_found", "That card has no worktree awaiting a decision.")
  const view = await price(deps, found)

  switch (decision) {
    case "leave": {
      deps.registry.addCardLink(cardId, CLEANUP_DECLINED, view.worktreePath)
      return { decision, worktreePath: view.worktreePath }
    }

    case "discard": {
      const blocked = discardBlockedReason(view)
      if (blocked) throw new BoardStoreError("conflict", blocked)
      await deps.removeWorktree(found.project.localPath, view.worktreePath, { force: false })
      deps.registry.removeCardLink(cardId, "worktree", view.worktreePath)
      return { decision, worktreePath: view.worktreePath }
    }

    case "merge": {
      const blocked = mergeBlockedReason(view)
      if (blocked) throw new BoardStoreError("conflict", blocked)
      const merged = await deps.mergeBranch(found.project.id, found.project.localPath, view.branch)
      if (!merged.ok) throw new BoardStoreError("conflict", merged.message)
      await deps.removeWorktree(found.project.localPath, view.worktreePath, { force: false }).catch(() => undefined)
      deps.registry.removeCardLink(cardId, "worktree", view.worktreePath)
      return { decision, worktreePath: view.worktreePath, message: merged.message }
    }
  }
}

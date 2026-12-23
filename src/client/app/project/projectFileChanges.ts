import type { ChatDiffFile, ChatDiffSnapshot } from "#shared/git-diff-types.ts"
import { fileNameOfPath } from "#client/lib/pathUtils.ts"
import type { SessionEntry } from "#client/lib/sessionIndex.ts"
import { gitSnapshotKey } from "#client/stores/kannaStateStore.ts"

export interface Checkout {
  readonly path: string
  readonly label: string
  readonly isMain: boolean
  readonly sessions: readonly SessionEntry[]
}

export function checkoutsOf(mainPath: string, sessions: readonly SessionEntry[]): Checkout[] {
  const byPath = new Map<string, SessionEntry[]>([[mainPath, []]])
  for (const entry of sessions) {
    const path = entry.row.checkoutPath ?? mainPath
    byPath.set(path, [...(byPath.get(path) ?? []), entry])
  }
  return [...byPath.entries()]
    .map(([path, entries]) => ({ path, label: path === mainPath ? "Main checkout" : fileNameOfPath(path), isMain: path === mainPath, sessions: entries }))
    .sort((left, right) => Number(right.isMain) - Number(left.isMain) || left.path.localeCompare(right.path))
}

export const FILE_CARDS_PER_SESSION = 8
const EXCERPT_LINE_LIMIT = 240

export interface DiffExcerpt {
  readonly removed: string | null
  readonly added: string | null
}

export type ExcerptRead =
  | { readonly status: "loading" }
  | { readonly status: "loaded"; readonly excerpt: DiffExcerpt | null }
  | { readonly status: "failed" }

export const EXCERPT_LOADING: ExcerptRead = { status: "loading" }

export interface ExcerptSlot {
  readonly read: ExcerptRead
  readonly generation: number
}

export interface SessionFileChange {
  readonly key: string
  readonly entry: SessionEntry
  readonly file: ChatDiffFile
  readonly excerpt: ExcerptRead
}

export interface SessionChangeOverflow {
  readonly entry: SessionEntry
  readonly hiddenCount: number
}

export interface ProjectFileChanges {
  readonly cards: readonly SessionFileChange[]
  readonly overflow: readonly SessionChangeOverflow[]
}

export const NO_FILE_CHANGES: ProjectFileChanges = { cards: [], overflow: [] }

export function attributedSessions(mainPath: string, sessions: readonly SessionEntry[]): SessionEntry[] {
  const owners = new Set(checkoutsOf(mainPath, sessions).flatMap((checkout) => (!checkout.isMain && checkout.sessions.length === 1 ? checkout.sessions : [])))
  return sessions.filter((entry) => owners.has(entry))
}

export function fileChangeKey(projectId: string, chatId: string, file: ChatDiffFile): string {
  return `${projectId}\u0000${chatId}\u0000${file.path}\u0000${file.patchDigest}`
}

export function diffExcerptOf(patch: string): DiffExcerpt | null {
  let inHunk = false
  let removed: string | null = null
  let added: string | null = null
  for (const line of patch.split("\n")) {
    if (line.startsWith("@@")) {
      inHunk = true
      continue
    }
    if (!inHunk) continue
    if (removed === null && line.startsWith("-")) removed = line.slice(1, EXCERPT_LINE_LIMIT + 1)
    else if (added === null && line.startsWith("+")) added = line.slice(1, EXCERPT_LINE_LIMIT + 1)
    if (removed !== null && added !== null) break
  }
  return removed === null && added === null ? null : { removed, added }
}

export function sessionFileChanges(
  projectId: string,
  owners: readonly SessionEntry[],
  diffs: Readonly<Record<string, ChatDiffSnapshot | null>>,
  slots: Readonly<Record<string, ExcerptSlot>>,
): ProjectFileChanges {
  const cards: SessionFileChange[] = []
  const overflow: SessionChangeOverflow[] = []
  for (const entry of owners) {
    const snapshot = diffs[gitSnapshotKey(projectId, entry.chatId)]
    if (!snapshot || snapshot.status !== "ready") continue
    for (const file of snapshot.files.slice(0, FILE_CARDS_PER_SESSION)) {
      const key = fileChangeKey(projectId, entry.chatId, file)
      cards.push({ key, entry, file, excerpt: slots[key]?.read ?? EXCERPT_LOADING })
    }
    if (snapshot.files.length > FILE_CARDS_PER_SESSION) overflow.push({ entry, hiddenCount: snapshot.files.length - FILE_CARDS_PER_SESSION })
  }
  return cards.length === 0 ? NO_FILE_CHANGES : { cards, overflow }
}

import type { ChatRuntime, ChatSnapshot } from "#shared/types.ts"
import type { ChatBranchHistorySnapshot, ChatDiffFile, ChatDiffSnapshot } from "#shared/git-diff-types.ts"

export type EqualityMap<T> = { [K in keyof Required<T>]: (a: T[K], b: T[K]) => boolean }

function strictEqual<T>(a: T, b: T): boolean {
  return a === b
}

function isPlainFieldRecord<V>(value: V): value is V & object {
  return typeof value === "object" && value !== null && !Array.isArray(value)
}

function sameFieldValue<V>(left: V, right: V): boolean {
  if (Object.is(left, right)) return true
  if (Array.isArray(left) && Array.isArray(right)) {
    return left.length === right.length && left.every((item, index) => sameFieldValue(item, right[index]))
  }
  if (isPlainFieldRecord(left) && isPlainFieldRecord(right)) return sameFields(left, right)
  return false
}

export function sameFields<T extends object>(left: T, right: T, ignoredKeys: readonly string[] = []): boolean {
  if (left === right) return true
  let leftCount = 0
  for (const key in left) {
    if (ignoredKeys.includes(key)) continue
    leftCount += 1
    if (!(key in right) || !sameFieldValue(left[key], right[key])) return false
  }
  let rightCount = 0
  for (const key in right) {
    if (!ignoredKeys.includes(key)) rightCount += 1
  }
  return leftCount === rightCount
}

function sameByMap<T extends object>(map: EqualityMap<T>, a: T, b: T): boolean {
  for (const key in map) {
    if (!map[key](a[key], b[key])) return false
  }
  return true
}

function sameDiffFiles(a: ChatDiffFile[], b: ChatDiffFile[]): boolean {
  if (a === b) return true
  if (a.length !== b.length) return false
  return a.every((file, index) => {
    const other = b[index]
    return Boolean(other)
      && file.path === other!.path
      && file.changeType === other!.changeType
      && file.isUntracked === other!.isUntracked
      && file.additions === other!.additions
      && file.deletions === other!.deletions
      && file.patchDigest === other!.patchDigest
      && file.mimeType === other!.mimeType
      && file.size === other!.size
  })
}

function sameBranchHistory(
  a: ChatBranchHistorySnapshot | undefined,
  b: ChatBranchHistorySnapshot | undefined,
): boolean {
  const leftHistory = a?.entries ?? []
  const rightHistory = b?.entries ?? []
  if (leftHistory.length !== rightHistory.length) return false
  return leftHistory.every((entry, index) => {
    const other = rightHistory[index]
    return Boolean(other)
      && entry.sha === other!.sha
      && entry.summary === other!.summary
      && entry.description === other!.description
      && entry.authorName === other!.authorName
      && entry.authoredAt === other!.authoredAt
      && entry.githubUrl === other!.githubUrl
      && entry.tags.length === other!.tags.length
      && entry.tags.every((tag, tagIndex) => tag === other!.tags[tagIndex])
  })
}

export const CHAT_DIFF_SNAPSHOT_EQUALITY: EqualityMap<ChatDiffSnapshot> = {
  status: strictEqual,
  files: sameDiffFiles,
  branchHistory: sameBranchHistory,
  branchName: strictEqual,
  defaultBranchName: strictEqual,
  hasOriginRemote: strictEqual,
  originRepoSlug: strictEqual,
  hasUpstream: strictEqual,
  aheadCount: strictEqual,
  behindCount: strictEqual,
  lastFetchedAt: strictEqual,
}

export function sameDiffs(
  a: ChatDiffSnapshot | null | undefined,
  b: ChatDiffSnapshot | null | undefined,
): boolean {
  if (a === b) return true
  if (!a || !b) return false
  return sameByMap(CHAT_DIFF_SNAPSHOT_EQUALITY, a, b)
}

const FIELDS_NOT_COMPARED_WITH_CORE: readonly (keyof ChatSnapshot)[] = ["seq", "runtime"]
const VOLATILE_RUNTIME_FIELDS: readonly (keyof ChatRuntime)[] = ["timings"]

export function sameChatSnapshotCore(left: ChatSnapshot | null, right: ChatSnapshot | null) {
  if (left === right) return true
  if (!left || !right) return false
  return sameFields(left.runtime, right.runtime, VOLATILE_RUNTIME_FIELDS)
    && sameFields(left, right, FIELDS_NOT_COMPARED_WITH_CORE)
}

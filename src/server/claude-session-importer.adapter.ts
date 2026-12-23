import { statSync } from "node:fs"
import { homedir } from "node:os"
import type { EventStore } from "#server/event-store.ts"
import type { ChatRecord } from "#server/events.ts"
import { mapClaudeRecordsToEntries, sourceUuidsOfEntries } from "#server/claude-session-mapper.ts"
import { foldTitleSources, importedChatTitle, importedTitleBackfill } from "#server/claude-session-title.ts"
import { log } from "#shared/log.ts"
import { scanClaudeSessions, locateClaudeSessionFile } from "#server/claude-session-scanner.adapter.ts"
import { parseClaudeSessionFile } from "#server/claude-session-parser.adapter.ts"
import { extractSessionId } from "#shared/claude-session-id.ts"
import type { ImportSessionsByIdsResult, SingleImportResultRow } from "#shared/protocol.ts"
import type { ImportClaudeSessionsResult } from "#shared/commands/results/project.ts"
import type { ParsedClaudeSession } from "#server/claude-session-types.ts"

export type { ImportClaudeSessionsResult }

export interface ImportClaudeSessionsArgs {
  store: EventStore
  homeDir?: string
  onProgress?: (update: { scanned: number; imported: number }) => void
}

function cwdExists(cwd: string): boolean {
  if (!cwd) return false
  try {
    return statSync(cwd).isDirectory()
  } catch {
    return false
  }
}

async function backfillImportedChatTitle(
  store: EventStore,
  chat: ChatRecord,
  session: ParsedClaudeSession,
): Promise<boolean> {
  const title = importedTitleBackfill(chat.title, foldTitleSources(session.records))
  if (!title) return false
  await store.renameChat(chat.id, title)
  return true
}

async function applyDelta(
  store: EventStore,
  chatId: string,
  session: ParsedClaudeSession,
): Promise<number> {
  const seen = sourceUuidsOfEntries(store.getMessages(chatId))
  const newRecords = session.records.filter(
    (record) => !record.uuid || !seen.has(record.uuid),
  )
  if (newRecords.length === 0) return 0

  const entries = mapClaudeRecordsToEntries(newRecords)
  for (const entry of entries) {
    await store.appendMessage(chatId, entry)
  }
  return entries.length
}

export type ImportOutcome =
  | { status: "created"; chatId: string; newProject: boolean }
  | { status: "updated"; chatId: string }
  | { status: "skipped"; chatId?: string }
  | { status: "failed"; reason: "cwd_missing" | "store_error" }

export async function importOneSession(
  store: EventStore,
  session: ParsedClaudeSession,
): Promise<ImportOutcome> {
  let existingChat: ChatRecord | undefined
  for (const chat of store.state.chatsById.values()) {
    if (!chat.deletedAt && (chat.importedSessionId === session.sessionId || chat.sessionTokensByProvider.claude === session.sessionId)) {
      existingChat = chat
      break
    }
  }

  if (existingChat) {
    try {
      const titleBackfilled = await backfillImportedChatTitle(store, existingChat, session)

      if (existingChat.sourceHash === session.sourceHash) {
        return titleBackfilled
          ? { status: "updated", chatId: existingChat.id }
          : { status: "skipped", chatId: existingChat.id }
      }

      const appended = await applyDelta(store, existingChat.id, session)
      const outcome: ImportOutcome = appended > 0 || titleBackfilled
        ? { status: "updated", chatId: existingChat.id }
        : { status: "skipped", chatId: existingChat.id }
      await store.setSourceHash(existingChat.id, session.sourceHash, session.sessionId)
      return outcome
    } catch (error) {
      log.error("[kanna/import] failed to update session", session.filePath, String(error))
      return { status: "failed", reason: "store_error" }
    }
  }

  if (!cwdExists(session.cwd)) {
    return { status: "failed", reason: "cwd_missing" }
  }

  const entries = mapClaudeRecordsToEntries(session.records)
  if (entries.length === 0) {
    return { status: "skipped" }
  }

  try {
    const projectBefore = store.state.projectIdsByPath.get(session.cwd)
    const project = await store.openProject(session.cwd)
    const newProject = !projectBefore

    const chat = await store.createChat(project.id)
    await store.setChatProvider(chat.id, "claude")
    await store.renameChat(chat.id, importedChatTitle(foldTitleSources(session.records)))

    for (const entry of entries) {
      await store.appendMessage(chat.id, entry)
    }

    await store.setSessionTokenForProvider(chat.id, "claude", session.sessionId)
    await store.setSourceHash(chat.id, session.sourceHash, session.sessionId)
    return { status: "created", chatId: chat.id, newProject }
  } catch (error) {
    log.error("[kanna/import] failed to import session", session.filePath, String(error))
    return { status: "failed", reason: "store_error" }
  }
}

export async function importClaudeSessions(
  args: ImportClaudeSessionsArgs,
): Promise<ImportClaudeSessionsResult> {
  const { store, homeDir = homedir(), onProgress } = args
  const sessions = scanClaudeSessions(homeDir)

  let imported = 0
  let updated = 0
  let skipped = 0
  let failed = 0
  let newProjects = 0

  let scanned = 0
  for (const session of sessions) {
    scanned += 1
    if (onProgress) onProgress({ scanned, imported })

    const outcome = await importOneSession(store, session)
    switch (outcome.status) {
      case "created":
        imported += 1
        if (outcome.newProject) newProjects += 1
        if (onProgress) onProgress({ scanned, imported })
        break
      case "updated":
        updated += 1
        break
      case "skipped":
        skipped += 1
        break
      case "failed":
        failed += 1
        break
    }
  }

  return { imported, updated, skipped, failed, newProjects }
}

export interface SessionImportedInfo {
  chatId: string
  sessionId: string
  sourcePath: string
  sourceMtimeMs: number
}

export interface ImportSessionsByIdsArgs {
  store: EventStore
  sessionIds: string[]
  homeDir?: string
  onSessionImported?: (info: SessionImportedInfo) => void
}

export async function importSessionsByIds(args: ImportSessionsByIdsArgs): Promise<ImportSessionsByIdsResult> {
  const { store, sessionIds, homeDir = homedir(), onSessionImported } = args
  const results: SingleImportResultRow[] = []
  let newProjects = 0
  for (const raw of sessionIds) {
    const sessionId = extractSessionId(raw)
    if (!sessionId) {
      results.push({ sessionId: raw, status: "failed", error: "invalid_id" })
      continue
    }
    const filePath = locateClaudeSessionFile(homeDir, sessionId)
    if (!filePath) {
      results.push({ sessionId, status: "failed", error: "not_found" })
      continue
    }
    const session = parseClaudeSessionFile(filePath)
    if (!session) {
      results.push({ sessionId, status: "failed", error: "parse_failed" })
      continue
    }
    const outcome = await importOneSession(store, session)
    if (outcome.status === "failed") {
      results.push({ sessionId, status: "failed", error: outcome.reason })
      continue
    }
    if (outcome.status === "created" && outcome.newProject) newProjects += 1
    const chatId = outcome.chatId
    const title = chatId ? store.state.chatsById.get(chatId)?.title : undefined
    results.push({ sessionId, status: outcome.status, chatId, title })
    if (chatId && onSessionImported) {
      try {
        onSessionImported({ chatId, sessionId, sourcePath: filePath, sourceMtimeMs: statSync(filePath).mtimeMs })
      } catch {
      }
    }
  }
  return { results, newProjects }
}

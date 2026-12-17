import { useMemo } from "react"
import type { ChatDiffFile, ChatDiffSnapshot } from "../../../../shared/git-diff-types"
import { Button } from "../../../components/ui/button"
import { WorkspaceIcon } from "../../../components/workspace/WorkspaceIcon"
import { shortenHomePath } from "../../../lib/pathUtils"
import { cn } from "../../../lib/utils"
import { DiffExcerptLines } from "../../project/ProjectChanges"
import { EXCERPT_LOADING, FILE_CARDS_PER_SESSION, fileChangeKey } from "../../project/projectFileChanges"
import { useDiffExcerptReads, useDiffExcerptStore } from "../../project/useProjectFileChanges"
import { useChatTabState } from "../ChatTabRoot"
import { CARD_BOX, CARD_GHOST_ACTION } from "./cardActions"
import { useOpenInspectorSection } from "./useOpenInspectorSection"

const NO_FILES: readonly ChatDiffFile[] = []

function placeOf(checkoutPath: string | null, homeDir: string | undefined): string | null {
  if (!checkoutPath) return null
  return homeDir ? shortenHomePath(checkoutPath, homeDir) : checkoutPath
}

function filesOf(snapshot: ChatDiffSnapshot | null): readonly ChatDiffFile[] {
  return snapshot?.status === "ready" ? snapshot.files : NO_FILES
}

function ChangesBody({ snapshot, projectId, chatId }: { readonly snapshot: ChatDiffSnapshot | null; readonly projectId: string; readonly chatId: string }) {
  const slots = useDiffExcerptStore((store) => store.slots)
  const files = filesOf(snapshot)
  if (snapshot === null || snapshot.status === "unknown") {
    return <p aria-busy className="text-15 leading-[1.65] text-muted-foreground">Checking this checkout for changes…</p>
  }
  if (snapshot.status === "no_repo") {
    return <p className="text-15 leading-[1.65] text-muted-foreground">This folder is not a Git repository, so there are no file changes to show.</p>
  }
  if (files.length === 0) return <p className="text-15 leading-[1.65] text-muted-foreground">No file changes yet.</p>
  const hidden = files.length - FILE_CARDS_PER_SESSION
  return (
    <>
      <ul>
        {files.slice(0, FILE_CARDS_PER_SESSION).map((file) => {
          const key = fileChangeKey(projectId, chatId, file)
          return (
            <li key={key} data-session-file-change={file.path} className={cn(CARD_BOX, "[overflow-wrap:anywhere]")}>
              <div className="mb-3 flex min-w-0 items-center gap-[9px]">
                <strong className="min-w-0 break-all text-sm leading-[1.45] font-semibold text-foreground">{file.path}</strong>
                <span className="ml-auto shrink-0 font-mono text-13 tabular-nums">
                  <span className="text-diff-add">+{file.additions}</span> <span className="text-diff-del">−{file.deletions}</span>
                </span>
              </div>
              <DiffExcerptLines change={{ key, file, excerpt: slots[key]?.read ?? EXCERPT_LOADING }} />
            </li>
          )
        })}
      </ul>
      {hidden > 0 ? <p className="text-15 leading-[1.65] text-muted-foreground tabular-nums">{hidden} more changed files are listed in the Inspector.</p> : null}
    </>
  )
}

export function SessionChanges({ onAnswer }: { readonly onAnswer: () => void }) {
  const state = useChatTabState()
  const projectId = state.activeProjectId
  const chatId = state.activeChatId
  const snapshot = state.chatDiffSnapshot
  const files = filesOf(snapshot)
  const openInspectorSection = useOpenInspectorSection()
  const targets = useMemo(
    () => (projectId && chatId ? files.slice(0, FILE_CARDS_PER_SESSION).map((file) => ({ key: fileChangeKey(projectId, chatId, file), chatId, path: file.path })) : []),
    [chatId, files, projectId],
  )
  useDiffExcerptReads(state.socket, projectId ?? "", targets, projectId !== null && chatId !== null)
  if (!projectId || !chatId) return null

  const checkoutPath = state.runtime?.localPath ?? null
  const homeDir = state.localProjects?.machine.homeDir
  const place = placeOf(checkoutPath, homeDir)
  const branch = snapshot?.status === "ready" ? snapshot.branchName ?? null : null
  const waiting = state.runtime?.status === "waiting_for_user"

  return (
    <section aria-label="Session changes" className="pb-6">
      <div className="flex min-w-0 flex-wrap items-center gap-x-[9px] gap-y-1">
        <p className="min-w-0 flex-1 truncate text-13 text-muted-foreground">
          {branch ? <span className="font-medium text-foreground">{branch}</span> : null}
          {branch && place ? " · " : null}
          {place}
        </p>
        <Button variant="none" size="none" onClick={() => openInspectorSection("changes")} className={cn(CARD_GHOST_ACTION, "shrink-0")}>
          <WorkspaceIcon name="code" />
          Open in Inspector
        </Button>
      </div>
      <ChangesBody snapshot={snapshot} projectId={projectId} chatId={chatId} />
      {waiting ? (
        <div className={cn(CARD_BOX, "flex flex-wrap items-center gap-x-3 gap-y-2")}>
          <p className="min-w-0 flex-1 text-15 leading-[1.65] text-foreground">This session is waiting for your decision.</p>
          <Button variant="none" size="none" onClick={onAnswer} className={cn(CARD_GHOST_ACTION, "shrink-0")}>
            Answer in conversation
          </Button>
        </div>
      ) : null}
    </section>
  )
}

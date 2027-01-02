import { useMemo } from "react"
import type { ChatDiffFile, ChatDiffSnapshot } from "#shared/git-diff-types.ts"
import { cn } from "#client/lib/utils.ts"
import { DiffExcerptLines } from "#client/app/project/ProjectChanges.tsx"
import { EXCERPT_LOADING, FILE_CARDS_PER_SESSION, fileChangeKey } from "#client/app/project/projectFileChanges.ts"
import { useDiffExcerptReads, useDiffExcerptStore } from "#client/app/project/useProjectFileChanges.ts"
import { useChatTabStateStore } from "#client/app/ChatPage/ChatTabRoot.tsx"
import { CARD_BOX } from "#client/app/ChatPage/detail/cardActions.ts"
import { WaitingForDecision } from "#client/app/ChatPage/detail/WaitingForDecision.tsx"

const NO_FILES: readonly ChatDiffFile[] = []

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
              <div className="mb-[14px] flex min-w-0 items-center gap-[9px]">
                <strong className="min-w-0 wrap-anywhere text-sm leading-[1.45] font-semibold text-foreground">{file.path}</strong>
                <span className="ml-auto shrink-0 font-mono text-13 tabular-nums">
                  <span className="text-diff-add">+{file.additions}</span> <span className="text-diff-del">−{file.deletions}</span>
                </span>
              </div>
              <DiffExcerptLines look="patch" change={{ key, file, excerpt: slots[key]?.read ?? EXCERPT_LOADING }} />
            </li>
          )
        })}
      </ul>
      {hidden > 0 ? <p className="text-15 leading-[1.65] text-muted-foreground tabular-nums">{hidden} more changed files are listed in the Inspector.</p> : null}
    </>
  )
}

export function SessionChanges({ onOpenRequest }: { readonly onOpenRequest: () => void }) {
  const projectId = useChatTabStateStore((state) => state.activeProjectId)
  const chatId = useChatTabStateStore((state) => state.activeChatId)
  const snapshot = useChatTabStateStore((state) => state.chatDiffSnapshot)
  const socket = useChatTabStateStore((state) => state.socket)
  const waiting = useChatTabStateStore((state) => state.runtime?.status === "waiting_for_user")
  const files = filesOf(snapshot)
  const targets = useMemo(
    () => (projectId && chatId ? files.slice(0, FILE_CARDS_PER_SESSION).map((file) => ({ key: fileChangeKey(projectId, chatId, file), chatId, path: file.path })) : []),
    [chatId, files, projectId],
  )
  useDiffExcerptReads(socket, projectId ?? "", targets, projectId !== null && chatId !== null)
  if (!projectId || !chatId) return null


  return (
    <section aria-label="Session changes" className="pb-[14px]">
      <ChangesBody snapshot={snapshot} projectId={projectId} chatId={chatId} />
      {waiting ? <WaitingForDecision onOpenRequest={onOpenRequest} /> : null}
    </section>
  )
}

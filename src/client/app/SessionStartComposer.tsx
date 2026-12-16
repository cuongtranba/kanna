import { useEffect, useRef, type KeyboardEvent } from "react"
import { Folder, Plus } from "lucide-react"
import { Button } from "../components/ui/button"
import type { ProjectOption } from "../lib/sessionIndex"
import { toError } from "../../shared/errors"
import { DEFAULT_SCOPE_VIEW, EMPTY_START_DRAFT, UNASSIGNED_OWNER, useSessionScopeStore } from "../stores/sessionScopeStore"
import { runPendingAction, usePendingAction } from "../stores/pendingActionsStore"

export interface SessionStartComposerProps {
  scope: string
  projects: readonly ProjectOption[]
  fixedProjectId?: string
  autoFocus?: boolean
  onStart: (projectId: string, content: string) => Promise<string>
  onOpen: (projectId: string, chatId: string) => void
  offline?: boolean
}

export function startSessionKey(projectId: string): string {
  return `session-start:${projectId}`
}

function startHint(label: string | null, hasDraft: boolean, offline: boolean): string {
  if (offline) return "Kanna is reconnecting. Your text stays here until you can start the session."
  if (!label) return "Choose the project the session works in. Kanna never picks one for you."
  return hasDraft ? `Sends this as the first message in ${label}.` : `Opens an empty session in ${label}. Nothing runs until you send a message.`
}

function useShownOwner(owner: string) {
  const shown = useRef<string | null>(owner)
  useEffect(() => {
    shown.current = owner
    return () => {
      shown.current = null
    }
  }, [owner])
  return shown
}

export function SessionStartComposer({ scope, projects, fixedProjectId, autoFocus = false, onStart, onOpen, offline = false }: SessionStartComposerProps) {
  const view = useSessionScopeStore((state) => state.views[scope] ?? DEFAULT_SCOPE_VIEW)
  const projectId = fixedProjectId ?? view.projectId
  const chosen = projects.find((project) => project.projectId === projectId) ?? null
  const owner = chosen?.projectId ?? UNASSIGNED_OWNER
  const draft = useSessionScopeStore((state) => state.drafts[owner] ?? EMPTY_START_DRAFT)
  const editDraft = useSessionScopeStore((state) => state.editDraft)
  const chooseProject = useSessionScopeStore((state) => state.chooseProject)
  const pending = usePendingAction(startSessionKey(owner))
  const shownOwner = useShownOwner(owner)
  const hasDraft = draft.text.trim().length > 0

  const submit = () => {
    if (!chosen || offline) return
    const target = chosen.projectId
    runPendingAction(startSessionKey(target), async () => {
      const store = useSessionScopeStore.getState()
      const submitted = store.drafts[target] ?? EMPTY_START_DRAFT
      try {
        const chatId = await onStart(target, submitted.text.trim())
        if (shownOwner.current !== target) {
          store.settleStart(target, submitted.revision, { kind: "started", chatId })
          return
        }
        store.settleStart(target, submitted.revision, { kind: "opened" })
        onOpen(target, chatId)
      } catch (error) {
        store.settleStart(target, submitted.revision, { kind: "failed", message: toError(error).message })
      }
    })
  }

  const openStarted = () => {
    if (!chosen || draft.startedChatId === null) return
    useSessionScopeStore.getState().forgetStarted(chosen.projectId)
    onOpen(chosen.projectId, draft.startedChatId)
  }

  const handleKeyDown = (event: KeyboardEvent<HTMLTextAreaElement>) => {
    if (event.key !== "Enter" || event.nativeEvent.isComposing) return
    if (!event.metaKey && !event.ctrlKey) return
    event.preventDefault()
    submit()
  }

  return (
    <section aria-label="Start a session" className="rounded-2xl border border-border bg-card p-3">
      <textarea
        aria-label="What should the session do?"
        placeholder={chosen ? `What should the session in ${chosen.label} do?` : "What should the session do?"}
        rows={3}
        autoFocus={autoFocus && chosen !== null}
        value={draft.text}
        onChange={(event) => editDraft(owner, event.target.value)}
        onKeyDown={handleKeyDown}
        className="block min-h-20 w-full resize-y bg-transparent px-1 py-1 text-base text-foreground outline-none placeholder:text-muted-foreground md:text-sm"
      />
      <div className="mt-2 flex flex-col gap-2 sm:flex-row sm:items-center">
        {fixedProjectId === undefined ? (
          <label className="flex min-w-0 flex-1 items-center gap-2 rounded-lg border border-border bg-background px-3">
            <Folder aria-hidden className="size-4 shrink-0 text-muted-foreground" />
            <select
              aria-label="Project for the new session"
              autoFocus={autoFocus && chosen === null}
              value={chosen?.projectId ?? ""}
              onChange={(event) => chooseProject(scope, event.target.value === "" ? null : event.target.value)}
              className="min-h-10 min-w-0 flex-1 truncate bg-transparent text-sm text-foreground outline-none"
            >
              <option value="">Choose a project</option>
              {projects.map((project) => (
                <option key={project.projectId} value={project.projectId}>{project.label}</option>
              ))}
            </select>
          </label>
        ) : <p className="min-w-0 flex-1 truncate text-xs text-muted-foreground">{startHint(chosen?.label ?? null, hasDraft, offline)}</p>}
        <Button className="gap-1.5 shrink-0" disabled={!chosen || offline} pending={pending} onClick={submit}>
          <Plus aria-hidden className="size-4" />New session
        </Button>
      </div>
      {fixedProjectId === undefined ? <p className="mt-2 text-xs text-muted-foreground">{startHint(chosen?.label ?? null, hasDraft, offline)}</p> : null}
      {draft.error ? <p role="alert" className="mt-2 text-xs text-destructive-text">{draft.error}{hasDraft ? " Your text is still here." : ""}</p> : null}
      {chosen && draft.startedChatId ? (
        <p role="status" className="mt-2 flex flex-wrap items-center gap-x-2 text-xs text-muted-foreground">
          <span className="min-w-0 break-words">A session started in {chosen.label} while you were elsewhere.</span>
          <button type="button" className="shrink-0 font-medium text-foreground underline underline-offset-2" onClick={openStarted}>Open session</button>
        </p>
      ) : null}
    </section>
  )
}

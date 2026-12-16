import type { KeyboardEvent } from "react"
import { Folder, Plus } from "lucide-react"
import { Button } from "../components/ui/button"
import type { ProjectOption } from "../lib/sessionIndex"
import { toError } from "../../shared/errors"
import { DEFAULT_SCOPE_VIEW, useSessionScopeStore } from "../stores/sessionScopeStore"
import { runPendingAction, usePendingAction } from "../stores/pendingActionsStore"

export interface SessionStartComposerProps {
  scope: string
  projects: readonly ProjectOption[]
  fixedProjectId?: string
  autoFocus?: boolean
  onStart: (projectId: string, content: string) => Promise<void>
  onCreateChat: (projectId: string) => Promise<void>
}

export function startSessionKey(scope: string): string {
  return `session-start:${scope}`
}

function startHint(label: string | null, hasDraft: boolean): string {
  if (!label) return "Choose the project the session works in. Kanna never picks one for you."
  return hasDraft ? `Sends this as the first message in ${label}.` : `Opens an empty session in ${label}. Nothing runs until you send a message.`
}

export function SessionStartComposer({ scope, projects, fixedProjectId, autoFocus = false, onStart, onCreateChat }: SessionStartComposerProps) {
  const view = useSessionScopeStore((state) => state.views[scope] ?? DEFAULT_SCOPE_VIEW)
  const setDraft = useSessionScopeStore((state) => state.setDraft)
  const chooseProject = useSessionScopeStore((state) => state.chooseProject)
  const pending = usePendingAction(startSessionKey(scope))
  const projectId = fixedProjectId ?? view.projectId
  const chosen = projects.find((project) => project.projectId === projectId) ?? null
  const hasDraft = view.draft.trim().length > 0

  const submit = () => {
    if (!chosen) return
    const targetId = chosen.projectId
    runPendingAction(startSessionKey(scope), async () => {
      const store = useSessionScopeStore.getState()
      const content = (store.views[scope] ?? DEFAULT_SCOPE_VIEW).draft.trim()
      if (content.length === 0) {
        await onCreateChat(targetId)
        return
      }
      try {
        await onStart(targetId, content)
        store.setDraft(scope, "")
      } catch (error) {
        store.failStart(scope, toError(error).message)
      }
    })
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
        value={view.draft}
        onChange={(event) => setDraft(scope, event.target.value)}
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
        ) : <p className="min-w-0 flex-1 truncate text-xs text-muted-foreground">{startHint(chosen?.label ?? null, hasDraft)}</p>}
        <Button className="gap-1.5 shrink-0" disabled={!chosen} pending={pending} onClick={submit}>
          <Plus aria-hidden className="size-4" />New session
        </Button>
      </div>
      {fixedProjectId === undefined ? <p className="mt-2 text-xs text-muted-foreground">{startHint(chosen?.label ?? null, hasDraft)}</p> : null}
      {view.startError ? <p role="alert" className="mt-2 text-xs text-destructive-text">{view.startError} Your text is still here.</p> : null}
    </section>
  )
}

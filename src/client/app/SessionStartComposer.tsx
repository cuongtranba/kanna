import { useEffect, useId, useRef, type FocusEvent, type KeyboardEvent } from "react"
import { Folder, Plus } from "lucide-react"
import { Button } from "../components/ui/button"
import type { ProjectOption } from "../lib/sessionIndex"
import { isProjectFolderUnavailable, toError } from "../../shared/errors"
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
  if (label === null) return "Choose the project the session works in. Kanna never picks one for you."
  return hasDraft
    ? `Starts a session in ${label} (main checkout) and sends this as its first message.`
    : `Opens an empty session in ${label} (main checkout). Nothing runs until you send a message.`
}

function unavailableNotice(chosen: ProjectOption | null, unlisted: boolean, canChooseAnother: boolean): string | null {
  const alternative = canChooseAnother ? ", or choose another project" : ""
  if (unlisted) return `This project is hidden or no longer saved. Your text is kept. Reopen its folder from Projects${alternative}.`
  if (!chosen?.folderMissing) return null
  return `${chosen.displayPath} is missing or is not a folder. Your text is kept. Restore the folder and try again${alternative}.`
}


function useIntentGeneration(owner: string) {
  const generation = useRef(0)
  const shownOwner = useRef(owner)
  useEffect(() => {
    if (shownOwner.current === owner) return
    shownOwner.current = owner
    generation.current += 1
  }, [owner])
  useEffect(() => () => {
    generation.current += 1
  }, [])
  return generation
}

export function SessionStartComposer({ scope, projects, fixedProjectId, autoFocus = false, onStart, onOpen, offline = false }: SessionStartComposerProps) {
  const view = useSessionScopeStore((state) => state.views[scope] ?? DEFAULT_SCOPE_VIEW)
  const projectId = fixedProjectId ?? view.projectId
  const chosen = projects.find((project) => project.projectId === projectId) ?? null
  const owner = projectId ?? UNASSIGNED_OWNER
  const unlisted = projectId !== null && chosen === null
  const notice = unavailableNotice(chosen, unlisted, fixedProjectId === undefined)
  const draft = useSessionScopeStore((state) => state.drafts[owner] ?? EMPTY_START_DRAFT)
  const editDraft = useSessionScopeStore((state) => state.editDraft)
  const chooseProject = useSessionScopeStore((state) => state.chooseProject)
  const pending = usePendingAction(startSessionKey(owner))
  const generationRef = useIntentGeneration(owner)
  const hasDraft = draft.text.trim().length > 0
  const hint = notice === null ? startHint(chosen?.label ?? null, hasDraft, offline) : null
  const hintId = useId()
  const fieldRef = useRef<HTMLTextAreaElement>(null)
  const focusRequested = useSessionScopeStore((state) => fixedProjectId !== undefined && state.composerFocusOwner === fixedProjectId)
  const settleComposerFocus = useSessionScopeStore((state) => state.settleComposerFocus)

  useEffect(() => {
    if (!focusRequested || fixedProjectId === undefined) return
    fieldRef.current?.focus()
    settleComposerFocus(fixedProjectId)
  }, [focusRequested, fixedProjectId, settleComposerFocus])

  const submit = () => {
    if (!chosen || offline) return
    const target = chosen.projectId
    const submittedGeneration = generationRef.current
    runPendingAction(startSessionKey(target), async () => {
      const store = useSessionScopeStore.getState()
      const submitted = store.drafts[target] ?? EMPTY_START_DRAFT
      try {
        const chatId = await onStart(target, submitted.text.trim())
        const current = useSessionScopeStore.getState().drafts[target] ?? EMPTY_START_DRAFT
        const stillWanted = generationRef.current === submittedGeneration && current.revision === submitted.revision
        if (!stillWanted) {
          store.settleStart(target, submitted.revision, { kind: "started", chatId })
          return
        }
        store.settleStart(target, submitted.revision, { kind: "opened" })
        onOpen(target, chatId)
      } catch (failure) {
        const error = toError(failure)
        store.settleStart(target, submitted.revision, isProjectFolderUnavailable(error) ? { kind: "unavailable" } : { kind: "failed", message: error.message })
      }
    })
  }

  const openStarted = () => {
    if (!chosen || draft.startedChatId === null) return
    useSessionScopeStore.getState().forgetStarted(chosen.projectId)
    onOpen(chosen.projectId, draft.startedChatId)
  }

  const handleBlur = (event: FocusEvent<HTMLElement>) => {
    const next = event.relatedTarget
    if (next instanceof Node && event.currentTarget.contains(next)) return
    if (next instanceof Node) generationRef.current += 1
  }

  const handleKeyDown = (event: KeyboardEvent<HTMLTextAreaElement>) => {
    if (event.key !== "Enter" || event.nativeEvent.isComposing) return
    if (!event.metaKey && !event.ctrlKey) return
    event.preventDefault()
    submit()
  }

  return (
    <section aria-label="Start a session" className="rounded-2xl border border-border bg-card p-3 transition-colors focus-within:border-ring/60 focus-within:ring-2 focus-within:ring-ring/30" onBlur={handleBlur}>
      <textarea
        ref={fieldRef}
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
              value={projectId ?? ""}
              onChange={(event) => chooseProject(scope, event.target.value === "" ? null : event.target.value)}
              className="min-h-10 min-w-0 flex-1 truncate bg-transparent text-sm text-foreground outline-none"
            >
              <option value="">Choose a project</option>
              {unlisted ? <option value={projectId}>Hidden project</option> : null}
              {projects.map((project) => (
                <option key={project.projectId} value={project.projectId}>{project.folderMissing ? `${project.label} (folder missing)` : project.label}</option>
              ))}
            </select>
          </label>
        ) : <p id={hintId} className="min-w-0 flex-1 break-words text-xs text-muted-foreground">{hint}</p>}
        <Button className="gap-1.5 shrink-0" disabled={!chosen || offline} pending={pending} aria-describedby={hint ? hintId : undefined} onClick={submit}>
          <Plus aria-hidden className="size-4" />{hasDraft ? "Start and send" : "Create empty session"}
        </Button>
      </div>
      {fixedProjectId === undefined && hint ? <p id={hintId} className="mt-2 break-words text-xs text-muted-foreground">{hint}</p> : null}
      {notice ? <p role="status" className="mt-2 break-words text-xs text-warning-text">{notice}</p> : null}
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

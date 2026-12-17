import { useEffect, useId, useMemo, useRef, type FocusEvent, type KeyboardEvent } from "react"
import { PROVIDER_ICON_NAME } from "../components/chat-ui/ChatPreferenceControls"
import { Spinner } from "../components/ui/spinner"
import { HoverHint } from "../components/ui/truncated-text"
import { WorkspaceIcon } from "../components/workspace/WorkspaceIcon"
import type { ProjectOption } from "../lib/sessionIndex"
import { isProjectFolderUnavailable, toError } from "../../shared/errors"
import { allProjectGroups } from "../../shared/sidebar-data"
import { isAgentProvider, type SidebarChatRow, type SidebarData } from "../../shared/types"
import { newSessionComposerId, useChatPreferencesStore } from "../stores/chatPreferencesStore"
import { useKannaStateStore } from "../stores/kannaStateStore"
import { DEFAULT_SCOPE_VIEW, EMPTY_START_DRAFT, UNASSIGNED_OWNER, useSessionScopeStore, type SentStart } from "../stores/sessionScopeStore"
import { runPendingAction, usePendingAction } from "../stores/pendingActionsStore"
import { catalogWithProvider, useProviderCatalog } from "./useProviderCatalog"

export interface SessionStartComposerProps {
  scope: string
  projects: readonly ProjectOption[]
  fixedProjectId?: string
  autoFocus?: boolean
  onStart: (projectId: string, content: string) => Promise<string>
  onOpen: (projectId: string, chatId: string) => void
  onAddProject?: () => void
  offline?: boolean
}

export function startSessionKey(projectId: string): string {
  return `session-start:${projectId}`
}

interface StartHint {
  lead: string
  subject: string | null
  tail: string | null
}

function startHint(label: string | null, hasDraft: boolean, offline: boolean): StartHint {
  if (offline) return { lead: "Kanna is reconnecting. Your text stays here.", subject: null, tail: null }
  if (label === null) return { lead: "Choose a project. Kanna never picks one for you.", subject: null, tail: null }
  return hasDraft
    ? { lead: "Starts in", subject: label, tail: "and sends this message." }
    : { lead: "Empty session in", subject: `${label}.`, tail: "Nothing runs until you send." }
}

function unavailableNotice(chosen: ProjectOption | null, unlisted: boolean, canChooseAnother: boolean): string | null {
  const alternative = canChooseAnother ? ", or choose another project" : ""
  if (unlisted) return `This project is hidden or no longer saved. Your text is kept. Reopen its folder from Projects${alternative}.`
  if (!chosen?.folderMissing) return null
  return `${chosen.displayPath} is missing or is not a folder. Your text is kept. Restore the folder and try again${alternative}.`
}


const FOOTER_LABEL = "flex min-w-0 items-center gap-1.5 rounded-[9px] px-[9px] py-[7px] text-sm leading-[1.45] text-footer-text max-md:min-h-11 max-md:py-0 max-roomy:px-1.5 max-roomy:text-13"

const FOOTER_CHIP = `${FOOTER_LABEL} bg-secondary`

const AGENT_LABEL = `${FOOTER_LABEL} ml-auto has-disabled:opacity-60`

const PROJECT_SELECT = "max-w-[135px] cursor-pointer appearance-none truncate border-0 bg-transparent pr-[17px] text-footer-text outline-none [background-image:linear-gradient(45deg,transparent_50%,var(--chevron)_50%),linear-gradient(135deg,var(--chevron)_50%,transparent_50%)] [background-position:right_5px_center,right_0_center] [background-repeat:no-repeat] [background-size:5px_5px] focus-visible:outline-2 focus-visible:outline-brand disabled:cursor-not-allowed max-md:self-stretch max-roomy:max-w-[97px]"

function AgentPicker({ projectId }: { projectId: string | null }) {
  const catalog = useProviderCatalog()
  const provider = useChatPreferencesStore((state) => projectId === null ? null : state.getComposerState(newSessionComposerId(projectId)).provider)
  const resetChatComposerFromProvider = useChatPreferencesStore((state) => state.resetChatComposerFromProvider)
  const reasonId = useId()
  const chooseAgent = (next: string) => {
    if (projectId === null || !isAgentProvider(next)) return
    resetChatComposerFromProvider(newSessionComposerId(projectId), next)
  }

  return (
    <label className={AGENT_LABEL}>
      {provider === null ? null : <WorkspaceIcon name={PROVIDER_ICON_NAME[provider]} className="text-claude max-roomy:hidden" />}
      <select
        aria-label="Agent"
        aria-describedby={provider === null ? reasonId : undefined}
        disabled={provider === null}
        value={provider ?? ""}
        onChange={(event) => chooseAgent(event.target.value)}
        className={PROJECT_SELECT}
      >
        {provider === null
          ? <option value="">Agent</option>
          : catalogWithProvider(catalog, provider).map((entry) => <option key={entry.id} value={entry.id}>{entry.label}</option>)}
      </select>
      {provider === null ? <span id={reasonId} className="sr-only">Choose a project first. Each project keeps its own agent.</span> : null}
    </label>
  )
}

function projectChats(sidebarData: SidebarData, projectId: string): SidebarChatRow[] {
  const group = allProjectGroups(sidebarData).find((candidate) => candidate.groupKey === projectId)
  return group ? [...group.chats, ...group.previewChats, ...group.olderChats] : []
}

function newestOf(chats: readonly SidebarChatRow[]): SidebarChatRow | null {
  return chats.reduce<SidebarChatRow | null>((newest, chat) => (newest === null || chat._creationTime > newest._creationTime ? chat : newest), null)
}

function newestChatAt(projectId: string): number | null {
  return newestOf(projectChats(useKannaStateStore.getState().sidebarData, projectId))?._creationTime ?? null
}

function useSessionStartedSince(projectId: string | null, sent: SentStart | null): SidebarChatRow | null {
  const sidebarData = useKannaStateStore((state) => state.sidebarData)
  return useMemo(() => {
    if (projectId === null || sent === null) return null
    const after = sent.newestChatAt
    return newestOf(projectChats(sidebarData, projectId).filter((chat) => after === null || chat._creationTime > after))
  }, [projectId, sent, sidebarData])
}

interface UnconfirmedStartProps {
  id: string
  label: string
  candidate: SidebarChatRow | null
  onOpen: (chatId: string) => void
  onKeep: () => void
  onDiscard: () => void
}

const NOTICE_ACTION = "inline-flex min-h-11 shrink-0 items-center rounded-sm font-medium text-foreground underline underline-offset-2 focus-visible:outline-2 focus-visible:outline-brand md:min-h-0"

function UnconfirmedStart({ id, label, candidate, onOpen, onKeep, onDiscard }: UnconfirmedStartProps) {
  return (
    <div id={id} role="status" className="mt-2 flex flex-wrap items-center gap-x-3 px-1.5 text-xs text-warning-text">
      <p className="w-full min-w-0 break-words">
        {candidate
          ? `The page reloaded before Kanna confirmed this start. “${candidate.title}” started in ${label} around then and may be it.`
          : `The page reloaded before Kanna confirmed this start. No new session has appeared in ${label}; check before you send it again.`}
      </p>
      {candidate ? <button type="button" className={NOTICE_ACTION} onClick={() => onOpen(candidate.chatId)}>Open that session</button> : null}
      <button type="button" className={NOTICE_ACTION} onClick={onKeep}>Keep as a new draft</button>
      <button type="button" className={NOTICE_ACTION} onClick={onDiscard}>Discard this copy</button>
    </div>
  )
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

export function SessionStartComposer({ scope, projects, fixedProjectId, autoFocus = false, onStart, onOpen, onAddProject, offline = false }: SessionStartComposerProps) {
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
  const draftsUnsaved = useSessionScopeStore((state) => state.draftsUnsaved)
  const keepUnconfirmed = useSessionScopeStore((state) => state.keepUnconfirmed)
  const discardUnconfirmed = useSessionScopeStore((state) => state.discardUnconfirmed)
  const startedSince = useSessionStartedSince(projectId, draft.unconfirmed)
  const unconfirmedId = useId()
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
      if (submitted.unconfirmed) return
      store.markSent(target, submitted.revision, newestChatAt(target))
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

  const startLabel = hasDraft ? "Start and send" : "Create empty session"
  const hintDescription = hint ? hintId : undefined
  const startDescription = draft.unconfirmed && chosen ? unconfirmedId : hintDescription

  return (
    <section aria-label="Start a session" onBlur={handleBlur} className="relative">
      <div className="relative rounded-[20px] border border-compose-border bg-card p-3.5 shadow-compose transition-colors focus-within:border-compose-focus motion-reduce:transition-none max-roomy:p-2.5">
        <textarea
          ref={fieldRef}
          aria-label="What should the session do?"
          placeholder={chosen ? `What should the session in ${chosen.label} do?` : "What would you like to work on?"}
          autoFocus={autoFocus && chosen !== null}
          value={draft.text}
          onChange={(event) => editDraft(owner, event.target.value)}
          onKeyDown={handleKeyDown}
          className="block h-[69px] w-full resize-none max-md:h-[61.8px] border-0 bg-transparent px-1.5 py-[5px] text-16 leading-[1.45] text-foreground outline-none placeholder:text-placeholder"
        />
        <div className="mt-[4.5px] flex items-center gap-[5px] max-roomy:flex-wrap max-roomy:gap-0.5">
          {onAddProject ? (
            <HoverHint label="Add project">
              <button type="button" aria-label="Add project" onClick={onAddProject} className="grid h-8 w-9 shrink-0 max-md:size-11 place-items-center rounded-[9px] bg-secondary text-footer-text focus-visible:outline-2 focus-visible:outline-brand">
                <WorkspaceIcon name="plus" />
              </button>
            </HoverHint>
          ) : null}
          {fixedProjectId === undefined ? (
            <label className={FOOTER_CHIP}>
              <WorkspaceIcon name="folder" className="max-roomy:hidden" />
              <select
                aria-label="Project for the new session"
                autoFocus={autoFocus && chosen === null}
                value={projectId ?? ""}
                onChange={(event) => chooseProject(scope, event.target.value === "" ? null : event.target.value)}
                className={PROJECT_SELECT}
              >
                <option value="">Choose a project</option>
                {unlisted ? <option value={projectId}>Hidden project</option> : null}
                {projects.map((project) => (
                  <option key={project.projectId} value={project.projectId}>{project.folderMissing ? `${project.label} (folder missing)` : project.label}</option>
                ))}
              </select>
            </label>
          ) : (
            <span className={FOOTER_CHIP}>
              <WorkspaceIcon name="folder" className="max-roomy:hidden" />
              <span className="truncate">{chosen?.label ?? "Hidden project"}</span>
            </span>
          )}
          <AgentPicker projectId={projectId} />
          <button
            type="button"
            disabled={!chosen || offline || pending || draft.unconfirmed !== null}
            aria-busy={pending || undefined}
            aria-describedby={startDescription}
            onClick={submit}
            className="grid size-9 shrink-0 place-items-center rounded-full bg-primary text-primary-foreground transition-colors hover:bg-primary-hover focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand disabled:cursor-not-allowed disabled:bg-primary/50 motion-reduce:transition-none max-md:size-11"
          >
            {pending ? <Spinner className="size-[18px]" /> : <WorkspaceIcon name="send" />}
            <span className="sr-only">{startLabel}</span>
          </button>
        </div>
      </div>
      {chosen && draft.unconfirmed ? (
        <UnconfirmedStart
          id={unconfirmedId}
          label={chosen.label}
          candidate={startedSince}
          onOpen={(chatId) => onOpen(chosen.projectId, chatId)}
          onKeep={() => keepUnconfirmed(chosen.projectId)}
          onDiscard={() => discardUnconfirmed(chosen.projectId)}
        />
      ) : null}
      {draftsUnsaved && hasDraft ? <p role="status" className="mt-2 break-words px-1.5 text-xs text-warning-text">This browser would not save the draft, so a reload here would lose it. Copy it somewhere safe.</p> : null}
      {notice ? <p role="status" className="mt-2 break-words px-1.5 text-xs text-warning-text">{notice}</p> : null}
      {draft.error ? <p role="alert" className="mt-2 break-words px-1.5 text-xs text-destructive-text">{draft.error}{hasDraft ? " Your text is still here." : ""}</p> : null}
      {chosen && draft.startedChatId ? (
        <p role="status" className="mt-2 flex flex-wrap items-center gap-x-2 px-1.5 text-xs text-muted-foreground">
          <span className="min-w-0 break-words">A session started in {chosen.label} while you were elsewhere.</span>
          <button type="button" className="shrink-0 rounded-sm font-medium text-foreground underline underline-offset-2 focus-visible:outline-2 focus-visible:outline-brand" onClick={openStarted}>Open session</button>
        </p>
      ) : null}
      {hint ? (
        <p id={hintId} className="pointer-events-none absolute inset-x-0 top-full mt-1 flex gap-x-1 overflow-hidden whitespace-nowrap px-1.5 text-xs leading-4 text-muted-foreground">
          <span className="min-w-0 truncate">{hint.lead}</span>
          {hint.subject === null ? null : <>{" "}<span className="min-w-0 shrink-[100] truncate">{hint.subject}</span></>}
          {hint.tail === null ? null : <>{" "}<span className="min-w-0 truncate">{hint.tail}</span></>}
        </p>
      ) : null}
    </section>
  )
}

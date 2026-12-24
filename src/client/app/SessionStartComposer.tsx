import { useEffect, useId, useMemo, useRef, type FocusEvent, type KeyboardEvent, type ReactNode } from "react"
import { PICKER_CHEVRON_CLASS, SearchableModelPopover } from "#client/components/chat-ui/ChatPreferenceControls.tsx"
import { Spinner } from "#client/components/ui/spinner.tsx"
import { HoverHint } from "#client/components/ui/truncated-text.tsx"
import { ProviderIcon } from "#client/components/workspace/ProviderIcon.tsx"
import { WorkspaceIcon } from "#client/components/workspace/WorkspaceIcon.tsx"
import type { ProjectOption } from "#client/lib/sessionIndex.ts"
import { isCommandOutcomeUnknown, isProjectFolderUnavailable, toError } from "#shared/errors.ts"
import { projectGroupIn } from "#shared/sidebar-data.ts"
import { isAgentProvider, type AgentProvider, type ProviderCatalogEntry, type SidebarChatRow, type SidebarData } from "#shared/types.ts"
import { useKannaStateStore } from "#client/stores/kannaStateStore.ts"
import { DEFAULT_SCOPE_VIEW, EMPTY_START_DRAFT, UNASSIGNED_OWNER, useSessionScopeStore, type SentStart, type StartDraft, type StartOutcome, type UnconfirmedChoice } from "#client/stores/sessionScopeStore.ts"
import type { ProjectRoute } from "#shared/commands/results/project.ts"
import { UNSAVED_DRAFT_NOTICE } from "#client/stores/chatInputStore.ts"
import { TOUCH_HIT_AREA } from "#client/app/ChatPage/detail/cardActions.ts"
import { pendingActionKey, runPendingAction, usePendingAction } from "#client/stores/pendingActionsStore.ts"
import { copyWithFeedback, useCopied } from "#client/stores/copyFeedbackStore.ts"
import { clipboardAdapter } from "#client/adapters/clipboard.adapter.ts"
import { domAdapter } from "#client/adapters/dom.adapter.ts"
import type { DomPort } from "#client/ports/domPort.ts"
import { enterSends, isCommittedEnter } from "#client/lib/enterKey.ts"
import { withCommandFeedback } from "#client/lib/commandFeedback.ts"
import { cn, generateUUID } from "#client/lib/utils.ts"
import { useNewSessionComposer } from "#client/app/newSessionComposer.ts"
import { catalogWithProvider, useLiveProviderCatalog, useProviderCatalog } from "#client/app/useProviderCatalog.ts"
import type { SessionStarter } from "#client/app/useSessionStarter.ts"

export interface SessionStartComposerProps {
  scope: string
  projects: readonly ProjectOption[]
  fixedProjectId?: string
  autoFocus?: boolean
  stayAfterSend?: boolean
  onRoute?: (message: string) => Promise<ProjectRoute>
  onStart: SessionStarter["start"]
  onOpen: (projectId: string, chatId: string) => void
  onAddProject?: () => void
  offline?: boolean
  dom?: DomPort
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
  if (label === null) return { lead: hasDraft ? "Kanna finds the project and starts there." : "Type a message and Kanna finds its project, or choose one.", subject: null, tail: null }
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


const FOOTER_LABEL = "flex min-w-0 items-center gap-1.5 px-[9px] py-[7px] text-sm leading-[1.45] text-footer-text has-focus-visible:outline-2 has-focus-visible:outline-brand max-roomy:min-w-11 max-roomy:px-[5px] max-roomy:py-1.5 max-roomy:text-13"

const FOOTER_CHIP = `${FOOTER_LABEL} rounded-[9px] bg-secondary max-roomy:shrink-0`

const FOOTER_SELECT = cn(
  "max-w-[135px] cursor-pointer appearance-none border-0 bg-transparent text-sm leading-[1.45] text-footer-text outline-none disabled:cursor-not-allowed max-md:-my-[11.85px] max-md:h-11 max-md:text-16 max-md:leading-[20.3px]",
  PICKER_CHEVRON_CLASS,
  "max-roomy:absolute max-roomy:inset-x-0 max-roomy:top-1/2 max-roomy:my-0 max-roomy:w-full max-roomy:max-w-none max-roomy:-translate-y-1/2 max-roomy:opacity-0",
)

interface FooterOption {
  value: string
  label: string
}

interface FooterPickerProps {
  name: string
  value: string
  options: readonly FooterOption[]
  onChange: (value: string) => void
  className: string
  icon: ReactNode
  description?: string
}

function FooterPicker({ name, value, options, onChange, className, icon, description }: FooterPickerProps) {
  const descriptionId = useId()
  return (
    <label className={cn(className, "relative")}>
      {icon}
      <span aria-hidden="true" className={cn("min-w-0 max-w-[min(97px,26vw)] truncate roomy:hidden", PICKER_CHEVRON_CLASS, "pr-3.5")}>{options.find((option) => option.value === value)?.label}</span>
      <select
        aria-label={name}
        aria-describedby={description === undefined ? undefined : descriptionId}
        value={value}
        onChange={(event) => onChange(event.target.value)}
        className={FOOTER_SELECT}
      >
        {options.map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}
      </select>
      {description === undefined ? null : <span id={descriptionId} className="sr-only">{description}</span>}
    </label>
  )
}

function projectOptions(projects: readonly ProjectOption[], hiddenProjectId: string | null): FooterOption[] {
  return [
    { value: "", label: "Auto" },
    ...(hiddenProjectId === null ? [] : [{ value: hiddenProjectId, label: "Hidden project" }]),
    ...projects.map((project) => ({ value: project.projectId, label: project.folderMissing ? `${project.label} (folder missing)` : project.label })),
  ]
}

interface ModelChoice {
  id: string
  label: string
  description: string
  provider: AgentProvider
  model: string
}

function modelChoiceId(provider: AgentProvider, model: string): string {
  return `${provider}:${model}`
}

function modelChoicesOf(entry: ProviderCatalogEntry): ModelChoice[] {
  return entry.models.map(({ id: model, label, requirementHint }) => ({
    id: modelChoiceId(entry.id, model),
    label,
    description: requirementHint === undefined ? entry.label : `${entry.label} · ${requirementHint}`,
    provider: entry.id,
    model,
  }))
}

function AgentAndModelPickers({ owner }: { owner: string }) {
  const catalog = useLiveProviderCatalog(useProviderCatalog())
  const { composer, chooseAgent, chooseModel } = useNewSessionComposer(owner)
  const unassigned = owner === UNASSIGNED_OWNER
  const provider = composer?.provider ?? null
  const agents = useMemo(() => (provider === null ? catalog : catalogWithProvider(catalog, provider)), [catalog, provider])
  const models = useMemo(
    () => agents.filter((entry) => provider === null || entry.id === provider).flatMap(modelChoicesOf),
    [agents, provider],
  )
  const selectedModel = composer === null ? "" : modelChoiceId(composer.provider, composer.model)
  const modelLabel = composer === null ? "Auto model" : models.find((choice) => choice.id === selectedModel)?.label ?? composer.model
  const pickModel = (id: string) => {
    const choice = models.find((candidate) => candidate.id === id)
    if (choice) chooseModel(choice.provider, choice.model)
  }

  return (
    <div className="ml-auto flex min-w-0 items-center gap-[5px] max-roomy:gap-x-0.5">
      <SearchableModelPopover
        models={models}
        selectedModel={selectedModel}
        triggerLabel={modelLabel}
        triggerClassName={cn(TOUCH_HIT_AREA, "max-md:text-16 max-roomy:min-w-11 max-roomy:px-[5px] max-roomy:py-1.5 max-roomy:text-13 max-roomy:[&>svg]:hidden")}
        onSelect={pickModel}
        emptyMessage="No models for this agent. Check its setup in Settings → Providers."
      />
      <FooterPicker
        name="Agent"
        value={provider ?? ""}
        options={[...(unassigned ? [{ value: "", label: "Auto agent" }] : []), ...agents.map((entry) => ({ value: entry.id, label: entry.label }))]}
        onChange={(value) => chooseAgent(isAgentProvider(value) ? value : null)}
        className={FOOTER_LABEL}
        icon={provider === null ? null : <ProviderIcon provider={provider} className="max-roomy:hidden" />}
        description={unassigned ? "Auto uses the agent and model of the project Kanna finds." : undefined}
      />
    </div>
  )
}

function projectChats(sidebarData: SidebarData, projectId: string): SidebarChatRow[] {
  const group = projectGroupIn(sidebarData, projectId)
  if (!group) return []
  return [...new Map([...group.chats, ...group.previewChats, ...group.olderChats].map((chat) => [chat.chatId, chat])).values()]
}

function newestOf(chats: readonly SidebarChatRow[]): SidebarChatRow | null {
  return chats.reduce<SidebarChatRow | null>((newest, chat) => (newest === null || chat._creationTime > newest._creationTime ? chat : newest), null)
}

function newestChatAt(projectId: string): number | null {
  return newestOf(projectChats(useKannaStateStore.getState().sidebarData, projectId))?._creationTime ?? null
}

const CANDIDATE_ID_LENGTH = 8

function sessionsStartedSince(sidebarData: SidebarData, sent: SentStart): SidebarChatRow[] {
  const after = sent.newestChatAt
  return projectChats(sidebarData, sent.projectId)
    .filter((chat) => after === null || chat._creationTime > after)
    .sort((left, right) => right._creationTime - left._creationTime)
}

function useSessionsStartedSince(sent: SentStart | null): SidebarChatRow[] {
  const sidebarData = useKannaStateStore((state) => state.sidebarData)
  return useMemo(() => (sent === null ? [] : sessionsStartedSince(sidebarData, sent)), [sent, sidebarData])
}

function stillOffered(owner: string, sendId: string, chatId: string): string | null {
  const sent = useSessionScopeStore.getState().drafts[owner]?.unconfirmed ?? null
  if (sent === null || sent.sendId !== sendId) return null
  return sessionsStartedSince(useKannaStateStore.getState().sidebarData, sent).some((chat) => chat.chatId === chatId) ? sent.projectId : null
}

function candidateTags(candidates: readonly SidebarChatRow[]): ReadonlyMap<string, string> {
  const compact = candidates.map((chat) => [chat.chatId, chat.chatId.replaceAll("-", "")] as const)
  const longest = Math.max(CANDIDATE_ID_LENGTH, ...compact.map(([, id]) => id.length))
  let length = CANDIDATE_ID_LENGTH
  while (length < longest && new Set(compact.map(([, id]) => id.slice(0, length))).size < compact.length) length += 1
  return new Map(compact.map(([chatId, id]) => [chatId, `#${id.slice(0, length)}`]))
}

interface UnconfirmedStartProps {
  id: string
  label: string
  sent: SentStart
  fieldText: string
  candidates: readonly SidebarChatRow[]
  onOpen: (sendId: string, chatId: string) => void
  onResolve: (sendId: string, choice: UnconfirmedChoice) => void
}

const NOTICE_ACTION = "inline-flex min-h-11 shrink-0 items-center rounded-sm font-medium text-foreground underline underline-offset-2 focus-visible:outline-2 focus-visible:outline-brand md:min-h-0"

function SentTextCopy({ sendId, text }: { sendId: string; text: string }) {
  const key = pendingActionKey("session-start.copy-sent", sendId)
  const copying = usePendingAction(key)
  const copied = useCopied(key)
  const copy = () => runPendingAction(key, () => withCommandFeedback(() => copyWithFeedback(key, () => clipboardAdapter.writeText(text))))
  return (
    <div className="w-full min-w-0">
      <p className="text-muted-foreground">Text that was sent:</p>
      <blockquote className="mt-1 max-h-24 overflow-y-auto whitespace-pre-wrap break-words rounded-sm bg-secondary px-2 py-1 text-foreground">{text}</blockquote>
      <button type="button" className={NOTICE_ACTION} aria-busy={copying || undefined} disabled={copying} onClick={copy}>{copied ? "Copied the sent text" : "Copy the sent text"}</button>
    </div>
  )
}

function resolveLabels(sent: SentStart, fieldText: string): { keep: string | null; discard: string } {
  if (sent.text === null) return { keep: null, discard: "Dismiss this notice" }
  if (fieldText.trim().length === 0) return { keep: "Put the sent text back", discard: "Discard the sent copy" }
  if (fieldText === sent.text) return { keep: "Keep as a new draft", discard: "Discard this copy" }
  return { keep: null, discard: "Dismiss the sent copy, keep my edit" }
}

function UnconfirmedStart({ id, label, sent, fieldText, candidates, onOpen, onResolve }: UnconfirmedStartProps) {
  const labels = resolveLabels(sent, fieldText)
  const listed = candidates
  const tags = candidateTags(listed)
  const lost = sent.text === null ? " This browser no longer has the text of that send; the field holds what was typed after it." : ""
  return (
    <div id={id} role="group" aria-label="Unconfirmed start" className="mt-2 flex flex-wrap items-center gap-x-3 px-1.5 text-xs text-warning-text">
      <p role="status" className="w-full min-w-0 break-words">
        {listed.length > 0
          ? `Kanna did not confirm this start before the page reloaded or lost its connection. Sessions that appeared in ${label} since then are listed below; Kanna cannot tell which one, if any, holds this message, so check before you send it again.${lost}`
          : `Kanna did not confirm this start before the page reloaded or lost its connection. No new session has appeared in ${label} yet; check before you send it again.${lost}`}
      </p>
      {listed.length > 0 ? (
        <ul aria-label={`New sessions in ${label}`} className="max-h-48 w-full min-w-0 overflow-y-auto">
          {listed.map((chat) => (
            <li key={chat.chatId} className="flex min-w-0 items-center">
              <button type="button" className={`${NOTICE_ACTION} min-w-0 shrink gap-x-2`} onClick={() => onOpen(sent.sendId, chat.chatId)}>
                <span className="min-w-0 truncate">Open “{chat.title}”</span>{" "}
                <span className="shrink-0 font-mono text-muted-foreground">{tags.get(chat.chatId)}</span>
              </button>
            </li>
          ))}
        </ul>
      ) : null}
      {labels.keep === null && sent.text !== null ? <SentTextCopy sendId={sent.sendId} text={sent.text} /> : null}
      {labels.keep === null ? null : <button type="button" className={NOTICE_ACTION} onClick={() => onResolve(sent.sendId, "keep")}>{labels.keep}</button>}
      <button type="button" className={NOTICE_ACTION} onClick={() => onResolve(sent.sendId, "discard")}>{labels.discard}</button>
    </div>
  )
}

interface StartTarget {
  projectId: string
  otherProjectIds: readonly string[]
}

const NO_USABLE_PROJECT = "Kanna found no project folder it can use. Choose a project, or add one."

interface ProjectChoicesProps {
  projects: readonly ProjectOption[]
  disabled: boolean
  onChoose: (projectId: string) => void
}

function ProjectChoices({ projects, disabled, onChoose }: ProjectChoicesProps) {
  const headingId = useId()
  return (
    <div role="group" aria-labelledby={headingId} className="mt-2 px-1.5 text-sm">
      <p id={headingId} role="status" className="text-foreground">Which project is this for?</p>
      <ul className="mt-1 flex flex-col gap-[5px]">
        {projects.map((project) => (
          <li key={project.projectId} className="min-w-0">
            <button
              type="button"
              disabled={disabled}
              onClick={() => onChoose(project.projectId)}
              className="flex min-h-11 w-full min-w-0 items-center gap-2 rounded-[9px] bg-secondary px-[9px] py-[7px] text-left text-footer-text transition-colors hover:bg-hover focus-visible:outline-2 focus-visible:outline-brand disabled:cursor-not-allowed disabled:opacity-50 motion-reduce:transition-none md:min-h-0"
            >
              <span className="max-w-[60%] shrink-0 truncate font-medium text-foreground">{project.label}</span>
              <span className="min-w-0 truncate text-xs text-muted-foreground">{project.displayPath}</span>
            </button>
          </li>
        ))}
      </ul>
      <p className="mt-1 text-xs text-muted-foreground">One click starts the session there. For another project, use the project picker.</p>
    </div>
  )
}

function startFailure(error: Error, projectShown: boolean): StartOutcome {
  if (isCommandOutcomeUnknown(error)) return { kind: "unknown" }
  if (projectShown && isProjectFolderUnavailable(error)) return { kind: "unavailable" }
  return { kind: "failed", message: error.message }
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

export function SessionStartComposer({ scope, projects, fixedProjectId, autoFocus = false, stayAfterSend = false, onRoute, onStart, onOpen, onAddProject, offline = false, dom = domAdapter }: SessionStartComposerProps) {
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
  const resolveUnconfirmed = useSessionScopeStore((state) => state.resolveUnconfirmed)
  const startedSince = useSessionsStartedSince(draft.unconfirmed)
  const unconfirmedId = useId()
  const generationRef = useIntentGeneration(owner)
  const hasDraft = draft.text.trim().length > 0
  const automatic = projectId === null && onRoute !== undefined
  const offered = draft.offeredProjectIds.flatMap((id) => projects.find((project) => project.projectId === id) ?? [])
  const labelOf = (id: string) => projects.find((project) => project.projectId === id)?.label ?? "a hidden project"
  const finding = automatic && pending && draft.pending === null
  const hint = notice === null && offered.length === 0 ? startHint(chosen?.label ?? null, hasDraft, offline) : null
  const hintId = useId()
  const fieldRef = useRef<HTMLTextAreaElement>(null)
  const focusRequested = useSessionScopeStore((state) => fixedProjectId !== undefined && state.composerFocusOwner === fixedProjectId)
  const settleComposerFocus = useSessionScopeStore((state) => state.settleComposerFocus)

  useEffect(() => {
    if (!focusRequested || fixedProjectId === undefined) return
    fieldRef.current?.focus()
    settleComposerFocus(fixedProjectId)
  }, [focusRequested, fixedProjectId, settleComposerFocus])

  const start = async ({ projectId: target, otherProjectIds }: StartTarget, submitted: StartDraft, submittedGeneration: number) => {
    const store = useSessionScopeStore.getState()
    const sendId = generateUUID()
    if (!store.markSent(owner, { sendId, projectId: target, revision: submitted.revision, newestChatAt: newestChatAt(target) })) return
    try {
      const text = submitted.text.trim()
      const chatId = await onStart(target, text, owner)
      if (otherProjectIds.length > 0) store.noteAutoStart(chatId, { text, otherProjectIds })
      const current = useSessionScopeStore.getState().drafts[owner] ?? EMPTY_START_DRAFT
      const stillWanted = generationRef.current === submittedGeneration && current.revision === submitted.revision
      const staysHere = stayAfterSend && text.length > 0
      if (staysHere || !stillWanted) {
        store.settleStart(owner, sendId, { kind: "started", chatId })
        return
      }
      store.settleStart(owner, sendId, { kind: "opened" })
      onOpen(target, chatId)
    } catch (failure) {
      store.settleStart(owner, sendId, startFailure(toError(failure), projectId !== null))
    }
  }

  const findProject = async ({ text, revision }: StartDraft): Promise<StartTarget | null> => {
    if (onRoute === undefined) return null
    const { offerProjects } = useSessionScopeStore.getState()
    try {
      const route = await onRoute(text.trim())
      const { drafts, views } = useSessionScopeStore.getState()
      const stillAutomatic = (views[scope]?.projectId ?? null) === null && drafts[owner]?.revision === revision
      if (!stillAutomatic) return null
      const [best, ...otherProjectIds] = route.projectIds
      if (route.sure && best !== undefined) return { projectId: best, otherProjectIds }
      offerProjects(revision, route.projectIds, best === undefined ? NO_USABLE_PROJECT : null)
    } catch (failure) {
      offerProjects(revision, [], `Kanna could not look for the project: ${toError(failure).message}`)
    }
    return null
  }

  const launch = (targetFor: (submitted: StartDraft) => Promise<StartTarget | null>) => {
    if (offline) return
    const submittedGeneration = generationRef.current
    runPendingAction(startSessionKey(owner), async () => {
      const submitted = useSessionScopeStore.getState().drafts[owner] ?? EMPTY_START_DRAFT
      if (submitted.unconfirmed !== null) return
      const target = await targetFor(submitted)
      if (target !== null) await start(target, submitted, submittedGeneration)
    })
  }

  const startIn = (target: string) => launch(async () => ({ projectId: target, otherProjectIds: [] }))

  const submit = () => {
    if (chosen) startIn(chosen.projectId)
    else if (automatic && hasDraft) launch(findProject)
  }

  const openStarted = () => {
    if (draft.started === null) return
    useSessionScopeStore.getState().forgetStarted(owner)
    onOpen(draft.started.projectId, draft.started.chatId)
  }

  const handleBlur = (event: FocusEvent<HTMLElement>) => {
    const next = event.relatedTarget
    if (next instanceof Node && event.currentTarget.contains(next)) return
    if (next instanceof Node) generationRef.current += 1
  }

  const handleKeyDown = (event: KeyboardEvent<HTMLTextAreaElement>) => {
    const shortcut = (event.metaKey || event.ctrlKey) && isCommittedEnter(event.nativeEvent)
    if (!shortcut && !(hasDraft && enterSends(event.nativeEvent, dom))) return
    event.preventDefault()
    submit()
  }

  const startLabel = hasDraft ? "Start and send" : "Create empty session"
  const hintDescription = hint ? hintId : undefined
  const startDescription = draft.unconfirmed ? unconfirmedId : hintDescription

  return (
    <section aria-label="Start a session" onBlur={handleBlur} className="relative">
      <div className="relative rounded-[20px] border border-compose-border bg-card p-3.5 text-sm leading-[1.45] shadow-compose transition-colors focus-within:border-compose-focus motion-reduce:transition-none max-roomy:p-2.5">
        <textarea
          ref={fieldRef}
          aria-label="What should the session do?"
          placeholder="What would you like to work on?"
          autoFocus={autoFocus}
          value={draft.text}
          onChange={(event) => editDraft(owner, event.target.value)}
          onKeyDown={handleKeyDown}
          className="inline-block h-[69px] w-full resize-none border-0 bg-transparent px-1.5 py-[5px] text-16 leading-[1.45] text-foreground outline-none placeholder:text-placeholder"
        />
        <div className="flex items-center gap-[5px] max-roomy:gap-x-0.5">
          {onAddProject ? (
            <HoverHint label="Add project">
              <button type="button" aria-label="Add project" onClick={onAddProject} className={cn(TOUCH_HIT_AREA, "flex h-8 w-9 shrink-0 items-center justify-center gap-1.5 px-[9px] py-[7px] text-sm leading-[1.45] rounded-[9px] bg-secondary text-footer-text focus-visible:outline-2 focus-visible:outline-brand max-md:after:left-auto max-md:after:right-0 max-md:after:translate-x-0")}>
                <WorkspaceIcon name="plus" />
              </button>
            </HoverHint>
          ) : null}
          {fixedProjectId === undefined ? (
            <FooterPicker
              name="Project for the new session"
              value={projectId ?? ""}
              options={projectOptions(projects, unlisted ? projectId : null)}
              onChange={(value) => chooseProject(scope, value === "" ? null : value)}
              className={FOOTER_CHIP}
              icon={<WorkspaceIcon name="folder" className="max-roomy:hidden" />}
            />
          ) : (
            <span className={FOOTER_CHIP}>
              <WorkspaceIcon name="folder" className="max-roomy:hidden" />
              <span className="truncate max-roomy:max-w-[min(130px,35vw)]">{chosen?.label ?? "Hidden project"}</span>
            </span>
          )}
          <AgentAndModelPickers owner={owner} />
          <button
            type="button"
            disabled={!(chosen || (automatic && hasDraft)) || offline || pending || draft.unconfirmed !== null}
            aria-busy={pending || undefined}
            aria-describedby={startDescription}
            onClick={submit}
            className={cn(TOUCH_HIT_AREA, "flex size-9 shrink-0 items-center justify-center gap-1.5 px-[9px] py-[7px] text-sm leading-[1.45] rounded-full bg-primary text-primary-foreground transition-colors hover:bg-primary-hover focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand disabled:cursor-not-allowed disabled:bg-primary/50 motion-reduce:transition-none max-md:after:left-0 max-md:after:translate-x-0")}
          >
            {pending ? <Spinner className="size-[18px]" /> : <WorkspaceIcon name="send" />}
            <span className="sr-only">{startLabel}</span>
          </button>
        </div>
      </div>
      {draft.unconfirmed && !unlisted ? (
        <UnconfirmedStart
          id={unconfirmedId}
          label={labelOf(draft.unconfirmed.projectId)}
          sent={draft.unconfirmed}
          fieldText={draft.text}
          candidates={startedSince}
          onOpen={(sendId, chatId) => {
            const target = stillOffered(owner, sendId, chatId)
            if (target !== null) onOpen(target, chatId)
          }}
          onResolve={(sendId, choice) => resolveUnconfirmed(owner, sendId, choice)}
        />
      ) : null}
      {draftsUnsaved && (hasDraft || draft.unconfirmed !== null) ? <p role="status" className="mt-2 break-words px-1.5 text-xs text-warning-text">{UNSAVED_DRAFT_NOTICE}</p> : null}
      {notice ? <p role="status" className="mt-2 break-words px-1.5 text-xs text-warning-text">{notice}</p> : null}
      {draft.error ? <p role="alert" className="mt-2 break-words px-1.5 text-xs text-destructive-text">{draft.error}{hasDraft ? " Your text is still here." : ""}</p> : null}
      {draft.started && !unlisted ? (
        <p role="status" className="mt-2 flex flex-wrap items-center gap-x-2 px-1.5 text-xs text-muted-foreground">
          <span className="min-w-0 break-words">A session started in {labelOf(draft.started.projectId)}.</span>
          <button type="button" className="shrink-0 rounded-sm font-medium text-foreground underline underline-offset-2 focus-visible:outline-2 focus-visible:outline-brand" onClick={openStarted}>Open session</button>
        </p>
      ) : null}
      {offered.length > 0 && draft.unconfirmed === null ? <ProjectChoices projects={offered} disabled={pending || offline} onChoose={startIn} /> : null}
      {finding ? <p role="status" className="sr-only">Finding the project for this message</p> : null}
      {hint ? (
        <p id={hintId} className="pointer-events-none absolute inset-x-0 top-full mt-1 flex gap-x-1 overflow-hidden whitespace-nowrap px-1.5 text-xs leading-4 text-muted-foreground">
          <span className="min-w-0 truncate">{finding ? "Finding the project for this message…" : hint.lead}</span>
          {hint.subject === null ? null : <>{" "}<span className="min-w-0 shrink-[100] truncate">{hint.subject}</span></>}
          {hint.tail === null ? null : <>{" "}<span className="min-w-0 truncate">{hint.tail}</span></>}
        </p>
      ) : null}
    </section>
  )
}

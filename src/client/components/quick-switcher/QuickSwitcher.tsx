import { useCallback, useEffect, useMemo, useRef } from "react"
import { stackPath } from "../../lib/paneTree"
import { Archive, CornerDownLeft, Folder, Layers, Plus, Search, Star, Zap } from "lucide-react"
import { Dialog, DialogContent, DialogTitle } from "../ui/dialog"
import { Kbd, KbdGroup } from "../ui/kbd"
import { StateMark } from "../ui/state-mark"
import { useKannaStateStore } from "../../stores/kannaStateStore"
import { useQuickSwitcherStore, type QuickSwitcherStep } from "../../stores/quickSwitcherStore"
import { useComposerFocusStore } from "../../stores/composerFocusStore"
import { useNow } from "../../hooks/useNow"
import { statusLabel, statusTone, statusToneClass } from "../../lib/statusLabel"
import { formatSidebarAgeLabel } from "../../lib/formatters"
import { cn } from "../../lib/utils"
import { shortenHomePath } from "../../lib/pathUtils"
import { formatBindingKeys, getBindingsForAction, pickPlatformBinding } from "../../lib/keybindings"
import { sessionIndexOf, type SessionEntry } from "../../lib/sessionIndex"
import {
  buildSwitcherResults,
  filterSessions,
  isMacUserAgent,
  resolveHighlight,
  searchArchivedSessions,
  toQuickSwitcherProjects,
  toQuickSwitcherSessions,
  type QuickSwitcherCommand,
  type QuickSwitcherProject,
  type QuickSwitcherResult,
  type QuickSwitcherSession,
  type QuickSwitcherStack,
} from "../../lib/quickSwitcher"
import type { DomPort } from "../../ports/domPort"
import { domAdapter } from "../../adapters/dom.adapter"
import type { KeybindingsSnapshot, LocalProjectSummary } from "../../../shared/types"

const LIST_ID = "quick-switcher-list"
const NEW_CHAT_ROW = "new-chat"
const EMPTY_COMMANDS: readonly QuickSwitcherCommand[] = []

export interface QuickSwitcherProps {
  homeDir: string
  localProjects: readonly LocalProjectSummary[]
  commands?: readonly QuickSwitcherCommand[]
  keybindings?: KeybindingsSnapshot | null
  onOpenChat: (chatId: string) => void
  onOpenArchivedChat?: (chatId: string) => void
  onCreateChat: (projectId: string) => void
  onOpenProjectPath: (localPath: string) => void
  onNavigate?: (path: string) => void
  ports?: { dom?: DomPort }
}

export function QuickSwitcher({
  homeDir,
  localProjects,
  commands = EMPTY_COMMANDS,
  keybindings = null,
  onOpenChat,
  onOpenArchivedChat,
  onCreateChat,
  onOpenProjectPath,
  onNavigate,
  ports,
}: QuickSwitcherProps) {
  const dom = ports?.dom ?? domAdapter
  const open = useQuickSwitcherStore((state) => state.open)
  const step = useQuickSwitcherStore((state) => state.step)
  const scope = useQuickSwitcherStore((state) => state.scope)
  const query = useQuickSwitcherStore((state) => state.query)
  const highlightKey = useQuickSwitcherStore((state) => state.highlightKey)
  const projectId = useQuickSwitcherStore((state) => state.projectId)
  const projectName = useQuickSwitcherStore((state) => state.projectName)
  const closeSwitcher = useQuickSwitcherStore((state) => state.closeSwitcher)
  const setQuery = useQuickSwitcherStore((state) => state.setQuery)
  const setHighlight = useQuickSwitcherStore((state) => state.setHighlight)
  const moveHighlight = useQuickSwitcherStore((state) => state.moveHighlight)
  const pinHighlight = useQuickSwitcherStore((state) => state.pinHighlight)
  const drillIntoProject = useQuickSwitcherStore((state) => state.drillIntoProject)
  const backToProjects = useQuickSwitcherStore((state) => state.backToProjects)
  const toggleArchivedScope = useQuickSwitcherStore((state) => state.toggleArchivedScope)

  const sidebarData = useKannaStateStore((state) => state.sidebarData)
  const sessionIndex = useKannaStateStore((state) => sessionIndexOf(state.sidebarData))
  const nowMs = useNow(30_000)
  const listRef = useRef<HTMLUListElement | null>(null)
  const inputRef = useRef<HTMLInputElement | null>(null)
  const returnFocusRef = useRef<HTMLElement | null>(null)
  const dismissedRef = useRef(false)
  const isMac = isMacUserAgent(dom.getUserAgent())

  const projects = useMemo(() => toQuickSwitcherProjects(sidebarData, localProjects), [sidebarData, localProjects])
  const stacks = useMemo<QuickSwitcherStack[]>(
    () => sidebarData.stacks.map((stack) => ({ stackId: stack.id, title: stack.title, memberCount: stack.memberCount })),
    [sidebarData.stacks],
  )
  const results = useMemo<QuickSwitcherResult[]>(() => {
    if (step !== "projects") return []
    if (scope === "archived") return searchArchivedSessions(sessionIndex.archived, query)
    return buildSwitcherResults({ sessions: sessionIndex.sessions, projects, stacks, commands, query })
  }, [commands, projects, query, scope, sessionIndex, stacks, step])
  const sessions = useMemo(() => {
    if (step !== "sessions" || projectId === null) return []
    return filterSessions(toQuickSwitcherSessions(sidebarData, projectId), query)
  }, [sidebarData, projectId, query, step])

  const rowKeys = useMemo(() => rowKeysOf(step, results, sessions, projectId), [projectId, results, sessions, step])
  const rowCount = rowKeys.length
  const activeIndex = resolveHighlight(rowKeys, highlightKey)
  const highlightAt = useCallback((index: number) => {
    const key = rowKeys[index]
    if (key !== undefined) setHighlight(key, index)
  }, [rowKeys, setHighlight])

  useEffect(() => {
    const first = rowKeys[0]
    if (highlightKey === null && first !== undefined) pinHighlight(first)
  }, [highlightKey, pinHighlight, rowKeys])

  const handleOpenChange = useCallback((next: boolean) => {
    if (next) return
    dismissedRef.current = true
    closeSwitcher()
  }, [closeSwitcher])

  const handleOpenAutoFocus = useCallback((event: Event) => {
    const active = dom.getActiveElement()
    returnFocusRef.current = active instanceof HTMLElement ? active : null
    dismissedRef.current = false
    event.preventDefault()
    inputRef.current?.focus()
  }, [dom])

  const handleCloseAutoFocus = useCallback((event: Event) => {
    event.preventDefault()
    const target = returnFocusRef.current
    returnFocusRef.current = null
    if (dismissedRef.current && target?.isConnected) target.focus()
    dismissedRef.current = false
  }, [])

  const startNewChat = useCallback((targetProjectId: string) => {
    closeSwitcher()
    onCreateChat(targetProjectId)
  }, [closeSwitcher, onCreateChat])

  const openSession = useCallback((chatId: string) => {
    closeSwitcher()
    useComposerFocusStore.getState().requestComposerFocus(chatId)
    onOpenChat(chatId)
  }, [closeSwitcher, onOpenChat])

  const openArchivedSession = useCallback((chatId: string) => {
    closeSwitcher()
    if (onOpenArchivedChat) onOpenArchivedChat(chatId)
    else onOpenChat(chatId)
  }, [closeSwitcher, onOpenArchivedChat, onOpenChat])

  const startProjectChat = useCallback((project: QuickSwitcherProject) => {
    closeSwitcher()
    if (project.projectId === null) {
      onOpenProjectPath(project.localPath)
      return
    }
    onCreateChat(project.projectId)
  }, [closeSwitcher, onCreateChat, onOpenProjectPath])

  const commitProject = useCallback((project: QuickSwitcherProject) => {
    if (project.sessionCount === 0 || project.projectId === null) {
      startProjectChat(project)
      return
    }
    drillIntoProject(project.projectId, project.name)
  }, [drillIntoProject, startProjectChat])

  const navigateTo = useCallback((path: string) => {
    closeSwitcher()
    onNavigate?.(path)
  }, [closeSwitcher, onNavigate])

  const runCommand = useCallback((command: QuickSwitcherCommand) => {
    if (command.target === null || command.unavailableReason !== null) return
    if (command.target.kind === "new-session") {
      startNewChat(command.target.projectId)
      return
    }
    navigateTo(command.target.path)
  }, [navigateTo, startNewChat])

  const commitResult = useCallback((result: QuickSwitcherResult, newSession: boolean) => {
    switch (result.kind) {
      case "session":
        if (result.entry.archived) openArchivedSession(result.entry.chatId)
        else openSession(result.entry.chatId)
        return
      case "project":
        if (newSession) startProjectChat(result.project)
        else commitProject(result.project)
        return
      case "stack":
        navigateTo(stackPath(result.stack.stackId))
        return
      case "command":
        runCommand(result.command)
    }
  }, [commitProject, navigateTo, openArchivedSession, openSession, runCommand, startProjectChat])

  const activeId = activeOptionId(step, activeIndex, results, sessions)

  useEffect(() => {
    const list = listRef.current
    if (!list) return
    const active = list.querySelector('[data-quick-switcher-active="true"]')
    if (active instanceof HTMLElement) active.scrollIntoView({ block: "nearest" })
  }, [activeId, rowKeys])

  const handleKeyDown = useCallback((event: React.KeyboardEvent<HTMLInputElement>) => {
    if (event.nativeEvent.isComposing) return
    if (event.key === "ArrowDown") {
      event.preventDefault()
      moveHighlight(1, rowKeys)
      return
    }
    if (event.key === "ArrowUp") {
      event.preventDefault()
      moveHighlight(-1, rowKeys)
      return
    }
    if (event.key === "Escape" && step === "sessions") {
      event.preventDefault()
      event.stopPropagation()
      backToProjects()
      return
    }
    if (event.key === "Backspace" && query === "" && step === "sessions") {
      event.preventDefault()
      backToProjects()
      return
    }
    if (event.key !== "Enter") return

    event.preventDefault()
    if (step === "projects") {
      const result = results[activeIndex]
      if (result) commitResult(result, event.metaKey || event.ctrlKey)
      return
    }

    if (projectId === null) return
    if (event.metaKey || event.ctrlKey || rowKeys[activeIndex] === NEW_CHAT_ROW) {
      startNewChat(projectId)
      return
    }
    const session = sessions[activeIndex]
    if (session) openSession(session.chatId)
  }, [activeIndex, backToProjects, commitResult, moveHighlight, openSession, projectId, query, results, rowKeys, sessions, startNewChat, step])

  const handleQueryChange = useCallback((event: React.ChangeEvent<HTMLInputElement>) => {
    setQuery(event.target.value)
  }, [setQuery])

  const searchLabel = scope === "archived" ? "Search archived sessions" : "Search sessions, projects and commands"
  const placeholder = scope === "archived" ? "Search archived sessions…" : "Search sessions, projects, commands…"

  return (
    <Dialog open={open} onOpenChange={handleOpenChange}>
      <DialogContent
        aria-describedby={undefined}
        className="max-w-[640px] gap-0 p-0 md:top-[12vh] md:translate-y-0"
        onOpenAutoFocus={handleOpenAutoFocus}
        onCloseAutoFocus={handleCloseAutoFocus}
      >
        <DialogTitle className="sr-only">
          {step === "projects" ? "Search" : `Sessions in ${projectName}`}
        </DialogTitle>

        <div className="flex items-center gap-2.5 border-b border-border px-4 py-3 pr-12">
          <Search aria-hidden className="size-4 shrink-0 text-muted-foreground" />
          <input
            ref={inputRef}
            role="combobox"
            aria-expanded
            aria-controls={LIST_ID}
            aria-activedescendant={activeId}
            aria-autocomplete="list"
            aria-label={step === "projects" ? searchLabel : `Search sessions in ${projectName}`}
            autoComplete="off"
            spellCheck={false}
            value={query}
            onChange={handleQueryChange}
            onKeyDown={handleKeyDown}
            placeholder={step === "projects" ? placeholder : `Search sessions in ${projectName}…`}
            className="min-w-0 flex-1 bg-transparent text-base outline-none placeholder:text-muted-foreground md:text-sm"
          />
          {step === "projects" ? (
            <button
              type="button"
              aria-pressed={scope === "archived"}
              onClick={toggleArchivedScope}
              className="inline-flex shrink-0 items-center gap-1.5 rounded-full border border-border/60 px-2.5 py-1 text-xs font-medium text-muted-foreground hover:border-border hover:text-foreground aria-pressed:border-border aria-pressed:bg-muted aria-pressed:text-foreground focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
            >
              <Archive aria-hidden className="size-3.5" />
              Archived
            </button>
          ) : null}
        </div>

        {step === "sessions" ? (
          <div className="flex items-center gap-2 border-b border-border px-4 py-2 text-xs text-muted-foreground">
            <span className="truncate font-medium text-foreground">{projectName}</span>
            <span aria-hidden className="shrink-0">·</span>
            <span className="shrink-0 tabular-nums">{sessions.length} {sessions.length === 1 ? "session" : "sessions"}</span>
          </div>
        ) : null}

        <ul
          ref={listRef}
          id={LIST_ID}
          role="listbox"
          aria-label={step === "projects" ? "Results" : `Sessions in ${projectName}`}
          className="max-h-[min(26rem,55vh)] min-h-0 flex-1 overflow-y-auto overscroll-contain py-1"
        >
          {step === "projects" ? results.map((result, index) => (
            <ResultOption
              key={result.key}
              result={result}
              homeDir={homeDir}
              nowMs={nowMs}
              isMac={isMac}
              keybindings={keybindings}
              active={index === activeIndex}
              index={index}
              onHighlight={highlightAt}
              onCommit={commitResult}
            />
          )) : null}

          {step === "sessions" ? sessions.map((session, index) => (
            <SessionOption
              key={session.chatId}
              session={session}
              nowMs={nowMs}
              active={index === activeIndex}
              index={index}
              onHighlight={highlightAt}
              onCommit={openSession}
            />
          )) : null}

          {step === "sessions" && projectId !== null ? (
            <NewChatOption
              projectId={projectId}
              projectName={projectName}
              active={rowKeys[activeIndex] === NEW_CHAT_ROW}
              index={sessions.length}
              separated={sessions.length > 0}
              onHighlight={highlightAt}
              onCommit={startNewChat}
            />
          ) : null}
        </ul>

        {rowCount === 0 ? (
          <p className="px-4 py-8 text-center text-sm text-muted-foreground">
            {emptyMessage(scope, query)}
          </p>
        ) : null}

        <p aria-live="polite" className="sr-only">
          {rowCount} {rowCount === 1 ? "result" : "results"}
        </p>

        <FooterHints isMac={isMac} step={step} />
      </DialogContent>
    </Dialog>
  )
}

function emptyMessage(scope: "active" | "archived", query: string): string {
  if (scope === "archived") return query === "" ? "No archived sessions." : `No archived session matches “${query}”.`
  return query === "" ? "No sessions or projects yet." : `Nothing matches “${query}”.`
}

function rowKeysOf(
  step: QuickSwitcherStep,
  results: readonly QuickSwitcherResult[],
  sessions: readonly QuickSwitcherSession[],
  projectId: string | null,
): readonly string[] {
  if (step === "projects") return results.map((result) => result.key)
  const sessionKeys = sessions.map((session) => `session:${session.chatId}`)
  return projectId === null ? sessionKeys : [...sessionKeys, NEW_CHAT_ROW]
}

function activeOptionId(
  step: QuickSwitcherStep,
  activeIndex: number,
  results: readonly QuickSwitcherResult[],
  sessions: readonly QuickSwitcherSession[],
): string | undefined {
  if (activeIndex < 0) return undefined
  if (step === "projects") {
    const result = results[activeIndex]
    return result ? resultOptionId(result) : undefined
  }
  if (activeIndex >= sessions.length) return "quick-switcher-new-chat"
  const session = sessions[activeIndex]
  return session ? `quick-switcher-session-${session.chatId}` : undefined
}

function resultOptionId(result: QuickSwitcherResult): string {
  return `quick-switcher-${result.key}`
}

const OPTION_CLASS = "flex w-full cursor-pointer items-center gap-3 px-4 py-2 text-left"

function ResultOption({ result, homeDir, nowMs, isMac, keybindings, active, index, onHighlight, onCommit }: {
  result: QuickSwitcherResult
  homeDir: string
  nowMs: number
  isMac: boolean
  keybindings: KeybindingsSnapshot | null
  active: boolean
  index: number
  onHighlight: (index: number) => void
  onCommit: (result: QuickSwitcherResult, newSession: boolean) => void
}) {
  const handleEnter = useCallback(() => onHighlight(index), [index, onHighlight])
  const handleClick = useCallback((event: React.MouseEvent) => onCommit(result, event.metaKey || event.ctrlKey), [onCommit, result])
  const disabled = result.kind === "command" && result.command.unavailableReason !== null

  return (
    <li
      id={resultOptionId(result)}
      role="option"
      aria-selected={active}
      aria-disabled={disabled || undefined}
      data-quick-switcher-active={active}
      data-result-kind={result.kind}
      onMouseEnter={handleEnter}
      onClick={handleClick}
      className={cn(OPTION_CLASS, active ? "bg-muted" : "hover:bg-muted/40")}
    >
      {result.kind === "session" ? <SessionResultBody entry={result.entry} nowMs={nowMs} active={active} /> : null}
      {result.kind === "project" ? <ProjectResultBody project={result.project} homeDir={homeDir} active={active} /> : null}
      {result.kind === "stack" ? <StackResultBody stack={result.stack} active={active} /> : null}
      {result.kind === "command" ? <CommandResultBody command={result.command} isMac={isMac} keybindings={keybindings} active={active} /> : null}
    </li>
  )
}

function SessionResultBody({ entry, nowMs, active }: { entry: SessionEntry; nowMs: number; active: boolean }) {
  const tone = statusTone(entry.status)
  const age = formatSidebarAgeLabel(entry.activityAt, nowMs)
  const OwnerIcon = entry.owner.kind === "stack" ? Layers : Folder
  return (
    <>
      <StateMark tone={tone} className={cn("shrink-0", statusToneClass(tone))} />
      <span className="grid min-w-0 flex-1 gap-0.5">
        <span className={cn("truncate text-sm", active ? "font-semibold" : "font-medium")}>{entry.title}</span>
        <span className="flex min-w-0 items-center gap-1.5 text-xs text-muted-foreground">
          <OwnerIcon aria-hidden className="size-3 shrink-0" />
          <span className="truncate">{entry.owner.label}</span>
          <span aria-hidden className="shrink-0">·</span>
          <span className={cn("shrink-0", statusToneClass(tone))}>{entry.archived ? "Archived" : statusLabel(entry.status)}</span>
        </span>
      </span>
      {age ? <span className="shrink-0 text-xs tabular-nums text-muted-foreground">{age}</span> : null}
    </>
  )
}

function ProjectResultBody({ project, homeDir, active }: { project: QuickSwitcherProject; homeDir: string; active: boolean }) {
  return (
    <>
      <Folder aria-hidden className="size-4 shrink-0 text-muted-foreground" />
      <span className="grid min-w-0 flex-1 gap-0.5">
        <span className="flex min-w-0 items-center gap-1.5">
          <span className={cn("truncate text-sm", active ? "font-semibold" : "font-medium")}>{project.name}</span>
          {project.starred ? <Star aria-label="Starred" className="size-3 shrink-0 fill-current text-muted-foreground" /> : null}
          {project.projectId === null ? <span className="shrink-0 text-xs text-muted-foreground">Not opened yet</span> : null}
        </span>
        <span className="truncate font-mono text-xs text-muted-foreground">{shortenHomePath(project.localPath, homeDir)}</span>
      </span>
      {project.sessionCount > 0 ? (
        <span className="shrink-0 text-xs tabular-nums text-muted-foreground">{project.sessionCount}</span>
      ) : null}
    </>
  )
}

function StackResultBody({ stack, active }: { stack: QuickSwitcherStack; active: boolean }) {
  return (
    <>
      <Layers aria-hidden className="size-4 shrink-0 text-muted-foreground" />
      <span className="grid min-w-0 flex-1 gap-0.5">
        <span className={cn("truncate text-sm", active ? "font-semibold" : "font-medium")}>{stack.title}</span>
        <span className="truncate text-xs text-muted-foreground">Stack · {stack.memberCount} {stack.memberCount === 1 ? "project" : "projects"}</span>
      </span>
    </>
  )
}

function CommandResultBody({ command, isMac, keybindings, active }: {
  command: QuickSwitcherCommand
  isMac: boolean
  keybindings: KeybindingsSnapshot | null
  active: boolean
}) {
  const binding = command.keybindingAction
    ? pickPlatformBinding(getBindingsForAction(keybindings, command.keybindingAction), isMac)
    : null
  return (
    <>
      <Zap aria-hidden className="size-4 shrink-0 text-muted-foreground" />
      <span className="grid min-w-0 flex-1 gap-0.5">
        <span className={cn("truncate text-sm", active ? "font-semibold" : "font-medium", command.unavailableReason ? "text-muted-foreground" : "")}>
          {command.label}
        </span>
        {command.unavailableReason ? (
          <span className="truncate text-xs text-muted-foreground">{command.unavailableReason}</span>
        ) : null}
      </span>
      {binding ? (
        <KbdGroup className="shrink-0">
          {formatBindingKeys(binding, isMac).map((key) => <Kbd key={key}>{key}</Kbd>)}
        </KbdGroup>
      ) : null}
    </>
  )
}

function SessionOption({ session, nowMs, active, index, onHighlight, onCommit }: {
  session: QuickSwitcherSession
  nowMs: number
  active: boolean
  index: number
  onHighlight: (index: number) => void
  onCommit: (chatId: string) => void
}) {
  const handleEnter = useCallback(() => onHighlight(index), [index, onHighlight])
  const handleClick = useCallback(() => onCommit(session.chatId), [onCommit, session.chatId])
  const tone = statusTone(session.status)
  const age = formatSidebarAgeLabel(session.lastMessageAt, nowMs)

  return (
    <li
      id={`quick-switcher-session-${session.chatId}`}
      role="option"
      aria-selected={active}
      data-quick-switcher-active={active}
      onMouseEnter={handleEnter}
      onClick={handleClick}
      className={cn(OPTION_CLASS, active ? "bg-muted" : "hover:bg-muted/40")}
    >
      <StateMark tone={tone} className={cn("shrink-0", statusToneClass(tone))} />
      <span className="grid min-w-0 flex-1 gap-0.5">
        <span className={cn("truncate text-sm", active ? "font-semibold" : "font-medium")}>
          {session.title}
        </span>
        <span className={cn("truncate text-xs", statusToneClass(tone))}>
          {statusLabel(session.status)}
        </span>
      </span>
      {age ? <span className="shrink-0 text-xs tabular-nums text-muted-foreground">{age}</span> : null}
    </li>
  )
}

function NewChatOption({ projectId, projectName, active, index, separated, onHighlight, onCommit }: {
  projectId: string
  projectName: string
  active: boolean
  index: number
  separated: boolean
  onHighlight: (index: number) => void
  onCommit: (projectId: string) => void
}) {
  const handleEnter = useCallback(() => onHighlight(index), [index, onHighlight])
  const handleClick = useCallback(() => onCommit(projectId), [onCommit, projectId])

  return (
    <li
      id="quick-switcher-new-chat"
      role="option"
      aria-selected={active}
      data-quick-switcher-active={active}
      onMouseEnter={handleEnter}
      onClick={handleClick}
      className={cn(
        OPTION_CLASS,
        separated ? "mt-1 border-t border-border pt-2.5" : "",
        active ? "bg-muted" : "hover:bg-muted/40",
      )}
    >
      <Plus aria-hidden className="size-4 shrink-0 text-muted-foreground" />
      <span className="min-w-0 flex-1 truncate text-sm font-medium">
        New session in {projectName}
      </span>
    </li>
  )
}

function FooterHints({ isMac, step }: { isMac: boolean; step: QuickSwitcherStep }) {
  const modifier = isMac ? "⌘" : "Ctrl"
  return (
    <div className="flex shrink-0 flex-wrap items-center gap-x-4 gap-y-1 border-t border-border px-4 py-2 text-xs text-muted-foreground">
      <Hint keys={["↑", "↓"]}>Navigate</Hint>
      <Hint keys={[<CornerDownLeft key="enter" aria-hidden className="size-3" />]}>Open</Hint>
      <Hint keys={[modifier, <CornerDownLeft key="enter" aria-hidden className="size-3" />]}>New session in project</Hint>
      <Hint keys={["Esc"]}>{step === "projects" ? "Close" : "Back"}</Hint>
    </div>
  )
}

function Hint({ keys, children }: { keys: React.ReactNode[]; children: React.ReactNode }) {
  return (
    <span className="flex items-center gap-1.5">
      <KbdGroup>
        {keys.map((key, index) => <Kbd key={index}>{key}</Kbd>)}
      </KbdGroup>
      <span>{children}</span>
    </span>
  )
}

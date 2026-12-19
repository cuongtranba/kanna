import { useCallback, useEffect, useMemo, useRef } from "react"
import { stackPath } from "../../lib/paneTree"
import { Dialog, DialogContent, DialogTitle, DialogTitleRow } from "../ui/dialog"
import { Input } from "../ui/input"
import { useKannaStateStore } from "../../stores/kannaStateStore"
import { useQuickSwitcherStore, type QuickSwitcherStep } from "../../stores/quickSwitcherStore"
import { useComposerFocusStore } from "../../stores/composerFocusStore"
import { useNow } from "../../hooks/useNow"
import { sessionIndexOf } from "../../lib/sessionIndex"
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
import {
  ArchivedScopeToggle,
  FooterHints,
  NEW_CHAT_OPTION_ID,
  NewChatOption,
  ResultOption,
  SessionOption,
  resultOptionId,
  sessionOptionId,
} from "./QuickSwitcherOptions"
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
  const placeholder = scope === "archived" ? "Search archived sessions" : "Search by session, project or command"

  return (
    <Dialog open={open} onOpenChange={handleOpenChange}>
      <DialogContent
        aria-describedby={undefined}
        backdropBlur="dim-layer"
        className="gap-0"
        onOpenAutoFocus={handleOpenAutoFocus}
        onCloseAutoFocus={handleCloseAutoFocus}
      >
        <DialogTitleRow className="pr-[47px]">
          <DialogTitle className="mr-auto max-w-full truncate">
            {step === "projects" ? "Search sessions" : `Sessions in ${projectName}`}
          </DialogTitle>
          {step === "projects" ? (
            <ArchivedScopeToggle pressed={scope === "archived"} onToggle={toggleArchivedScope} />
          ) : null}
        </DialogTitleRow>

        <Input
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
          placeholder={step === "projects" ? placeholder : `Search sessions in ${projectName}`}
          className="my-3 shrink-0 max-md:py-[9.55px] max-md:text-base"
        />

        {step === "sessions" ? (
          <p className="-mt-1 mb-2 flex min-w-0 items-center gap-1.5 px-[10px] text-13 text-muted-foreground">
            <span className="truncate">{projectName}</span>
            <span aria-hidden className="shrink-0">·</span>
            <span className="shrink-0 tabular-nums">{sessions.length} {sessions.length === 1 ? "session" : "sessions"}</span>
          </p>
        ) : null}

        <ul
          ref={listRef}
          id={LIST_ID}
          role="listbox"
          aria-label={step === "projects" ? "Results" : `Sessions in ${projectName}`}
          className="-mx-[18px] max-h-[min(358px,55vh)] max-md:max-h-[min(386px,55vh)] min-h-0 flex-1 overflow-y-auto overscroll-contain px-[18px]"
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
          <p className="px-[10px] py-2 text-sm text-muted-foreground">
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
  if (activeIndex >= sessions.length) return NEW_CHAT_OPTION_ID
  const session = sessions[activeIndex]
  return session ? sessionOptionId(session.chatId) : undefined
}

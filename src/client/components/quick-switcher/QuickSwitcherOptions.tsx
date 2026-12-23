import { useCallback } from "react"
import { Archive, CornerDownLeft, Star } from "lucide-react"
import { Kbd, KbdGroup } from "#client/components/ui/kbd.tsx"
import { WorkspaceIcon } from "#client/components/workspace/WorkspaceIcon.tsx"
import { SessionStatus } from "#client/app/project/SessionStatus.tsx"
import { formatSidebarAgeLabel } from "#client/lib/formatters.ts"
import { cn } from "#client/lib/utils.ts"
import { shortenHomePath } from "#client/lib/pathUtils.ts"
import { formatBindingKeys, getBindingsForAction, pickPlatformBinding } from "#client/lib/keybindings.ts"
import type { SessionEntry } from "#client/lib/sessionIndex.ts"
import type {
  QuickSwitcherCommand,
  QuickSwitcherProject,
  QuickSwitcherResult,
  QuickSwitcherSession,
  QuickSwitcherStack,
} from "#client/lib/quickSwitcher.ts"
import type { QuickSwitcherStep } from "#client/stores/quickSwitcherStore.ts"
import type { KeybindingsSnapshot } from "#shared/types.ts"

export const NEW_CHAT_OPTION_ID = "quick-switcher-new-chat"

export function resultOptionId(result: QuickSwitcherResult): string {
  return `quick-switcher-${result.key}`
}

export function sessionOptionId(chatId: string): string {
  return `quick-switcher-session-${chatId}`
}

const OPTION_CLASS = "relative flex w-full cursor-pointer items-center gap-[9px] rounded-[9px] px-[10px] py-2 text-left text-sm leading-[1.45] transition-colors duration-150"
const KIND_ICON_CLASS = "size-4 text-muted-foreground"

function optionTone(active: boolean): string {
  return active
    ? "hover:bg-hover hover:status-on-hover before:absolute before:left-[3px] before:top-1/2 before:h-4 before:w-[2px] before:-translate-y-1/2 before:rounded-full before:bg-brand"
    : "hover:bg-hover hover:status-on-hover"
}

function OptionText({ title, detail, muted = false }: { title: React.ReactNode; detail?: React.ReactNode; muted?: boolean }) {
  return (
    <span className="grid min-w-0 flex-1">
      <span className={cn("truncate", muted ? "text-muted-foreground" : "")}>{title}</span>
      {detail ? <small className="truncate text-13 text-muted-foreground">{detail}</small> : null}
    </span>
  )
}

export function ArchivedScopeToggle({ pressed, onToggle }: { pressed: boolean; onToggle: () => void }) {
  return (
    <button
      type="button"
      aria-pressed={pressed}
      onClick={onToggle}
      className="flex h-[34px] shrink-0 cursor-pointer items-center gap-1.5 rounded-[9px] px-[10px] text-13 text-muted-foreground max-md:-my-[5px] max-md:h-11 transition-colors duration-150 hover:bg-hover hover:text-foreground aria-pressed:bg-selected aria-pressed:text-foreground focus-visible:outline-2 focus-visible:outline-brand"
    >
      <Archive aria-hidden className="size-4 shrink-0" />
      Archived
    </button>
  )
}

export function ResultOption({ result, homeDir, nowMs, isMac, keybindings, active, index, onHighlight, onCommit }: {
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
      className={cn(OPTION_CLASS, optionTone(active))}
    >
      {result.kind === "session" ? <SessionResultBody entry={result.entry} nowMs={nowMs} /> : null}
      {result.kind === "project" ? <ProjectResultBody project={result.project} homeDir={homeDir} /> : null}
      {result.kind === "stack" ? <StackResultBody stack={result.stack} /> : null}
      {result.kind === "command" ? <CommandResultBody command={result.command} isMac={isMac} keybindings={keybindings} /> : null}
    </li>
  )
}

function SessionResultBody({ entry, nowMs }: { entry: SessionEntry; nowMs: number }) {
  const age = formatSidebarAgeLabel(entry.activityAt, nowMs)
  return (
    <>
      <OptionText title={entry.title} detail={age ? `${entry.owner.label} · ${age}` : entry.owner.label} />
      <SessionStatus status={entry.status} label={entry.archived ? "Archived" : undefined} />
    </>
  )
}

function ProjectResultBody({ project, homeDir }: { project: QuickSwitcherProject; homeDir: string }) {
  return (
    <>
      <WorkspaceIcon name="folder" className={KIND_ICON_CLASS} />
      <span className="grid min-w-0 flex-1">
        <span className="flex min-w-0 items-center gap-1.5">
          <span className="truncate">{project.name}</span>
          {project.starred ? <Star aria-label="Starred" className="size-3 shrink-0 fill-current text-muted-foreground" /> : null}
          {project.projectId === null ? <span className="shrink-0 text-xs text-muted-foreground">Not opened yet</span> : null}
        </span>
        <small className="truncate text-13 text-muted-foreground">{shortenHomePath(project.localPath, homeDir)}</small>
      </span>
      {project.sessionCount > 0 ? (
        <span className="shrink-0 text-13 tabular-nums text-muted-foreground">{project.sessionCount}</span>
      ) : null}
    </>
  )
}

function StackResultBody({ stack }: { stack: QuickSwitcherStack }) {
  return (
    <>
      <WorkspaceIcon name="layers" className={KIND_ICON_CLASS} />
      <OptionText title={stack.title} detail={`Stack · ${stack.memberCount} ${stack.memberCount === 1 ? "project" : "projects"}`} />
    </>
  )
}

function CommandResultBody({ command, isMac, keybindings }: {
  command: QuickSwitcherCommand
  isMac: boolean
  keybindings: KeybindingsSnapshot | null
}) {
  const binding = command.keybindingAction
    ? pickPlatformBinding(getBindingsForAction(keybindings, command.keybindingAction), isMac)
    : null
  return (
    <>
      <WorkspaceIcon name="bolt" className={KIND_ICON_CLASS} />
      <OptionText title={command.label} detail={command.unavailableReason} muted={command.unavailableReason !== null} />
      {binding ? (
        <KbdGroup className="shrink-0">
          {formatBindingKeys(binding, isMac).map((key) => <Kbd key={key}>{key}</Kbd>)}
        </KbdGroup>
      ) : null}
    </>
  )
}

export function SessionOption({ session, nowMs, active, index, onHighlight, onCommit }: {
  session: QuickSwitcherSession
  nowMs: number
  active: boolean
  index: number
  onHighlight: (index: number) => void
  onCommit: (chatId: string) => void
}) {
  const handleEnter = useCallback(() => onHighlight(index), [index, onHighlight])
  const handleClick = useCallback(() => onCommit(session.chatId), [onCommit, session.chatId])
  const age = formatSidebarAgeLabel(session.lastMessageAt, nowMs)

  return (
    <li
      id={sessionOptionId(session.chatId)}
      role="option"
      aria-selected={active}
      data-quick-switcher-active={active}
      onMouseEnter={handleEnter}
      onClick={handleClick}
      className={cn(OPTION_CLASS, optionTone(active))}
    >
      <OptionText title={session.title} detail={age} />
      <SessionStatus status={session.status} />
    </li>
  )
}

export function NewChatOption({ projectId, projectName, active, index, separated, onHighlight, onCommit }: {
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
      id={NEW_CHAT_OPTION_ID}
      role="option"
      aria-selected={active}
      data-quick-switcher-active={active}
      onMouseEnter={handleEnter}
      onClick={handleClick}
      className={cn(OPTION_CLASS, separated ? "mt-2" : "", optionTone(active))}
    >
      <WorkspaceIcon name="plus" className={KIND_ICON_CLASS} />
      <span className="min-w-0 flex-1 truncate">New session in {projectName}</span>
    </li>
  )
}

export function FooterHints({ isMac, step }: { isMac: boolean; step: QuickSwitcherStep }) {
  const modifier = isMac ? "⌘" : "Ctrl"
  return (
    <div className="flex shrink-0 flex-wrap items-center gap-x-4 gap-y-1 px-[10px] pt-3 text-xs text-muted-foreground max-md:hidden">
      <Hint keys={["↑", "↓"]}>Navigate</Hint>
      <Hint keys={[<CornerDownLeft key="enter" aria-hidden className="size-3" />]}>Open</Hint>
      <Hint keys={[modifier, <CornerDownLeft key="enter" aria-hidden className="size-3" />]}>New session in project</Hint>
      <Hint keys={["Esc"]}>{step === "projects" ? "Close" : "Back"}</Hint>
    </div>
  )
}

function Hint({ keys, children }: { keys: React.ReactNode[]; children: React.ReactNode }) {
  return (
    <span className="flex shrink-0 items-center gap-1.5">
      <KbdGroup>
        {keys.map((key, index) => <Kbd key={index}>{key}</Kbd>)}
      </KbdGroup>
      <span>{children}</span>
    </span>
  )
}

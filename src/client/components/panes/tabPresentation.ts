import {
  Blocks,
  CalendarClock,
  FolderOpen,
  PanelRight,
  House,
  Layers,
  Inbox,
  MessageSquare,
  Settings,
  SquareKanban,
  SquareTerminal,
  Webhook,
  Workflow,
  Zap,
  type LucideIcon,
} from "lucide-react"
import type { ClaudeSessionLifecycleStatus, KannaStatus } from "#shared/types.ts"
import {
  chatStatusIndicator,
  sessionStateBadge,
  type ChatStatusIndicator,
  type SessionStateBadge,
} from "#client/lib/chatStatusIndicator.ts"
import { shallow } from "zustand/shallow"
import { resolvePageRoute, type PageKind, type PageTabTarget, type PaneTabTarget } from "#client/lib/paneTree/index.ts"


export interface ChatTabStatus {
  status: KannaStatus
  unread: boolean
  sessionState?: ClaudeSessionLifecycleStatus
}

export interface TabPresentationContext {
  terminalTitles?: Record<string, string>
  liveTerminalIds?: ReadonlySet<string>
  chatTitles?: Record<string, string>
  chatStatuses?: Readonly<Record<string, ChatTabStatus>>
  boardTitles?: Record<string, string>
  pluginPageTitles?: Record<string, string>
  projectTitles?: Record<string, string>
  stackTitles?: Record<string, string>
}

export interface TabPresentation {
  label: string
  icon: LucideIcon
  pinned: boolean
  closable: boolean
  indicator: ChatStatusIndicator | null
  sessionBadge: SessionStateBadge | null
}

const PAGE_PRESENTATION: Readonly<Record<PageKind, { label: string; icon: LucideIcon }>> = {
  projects: { label: "Home", icon: House },
  directory: { label: "Projects", icon: FolderOpen },
  project: { label: "Project", icon: FolderOpen },
  stack: { label: "Stack", icon: Layers },
  automations: { label: "Automations", icon: Zap },
  settings: { label: "Settings", icon: Settings },
  cron: { label: "Cron jobs", icon: CalendarClock },
  webhooks: { label: "Webhooks", icon: Webhook },
  inbox: { label: "Inbox", icon: Inbox },
  workflows: { label: "Workflows", icon: Workflow },
  boards: { label: "Boards", icon: SquareKanban },
  plugin: { label: "Plugin", icon: Blocks },
}

function pageTitleOverride(target: PageTabTarget, context: TabPresentationContext): { label: string } | Record<string, never> {
  const params = resolvePageRoute(target.path)?.params ?? {}
  let label: string | undefined
  if (target.page === "plugin") label = context.pluginPageTitles?.[target.path]
  if (target.page === "project" && params.projectId) label = context.projectTitles?.[params.projectId]
  if (target.page === "stack" && params.stackId) label = context.stackTitles?.[params.stackId]
  return label ? { label } : {}
}

export function describeTab(
  target: PaneTabTarget,
  context: TabPresentationContext,
): TabPresentation {
  switch (target.kind) {
    case "chat": {
      const chat = context.chatStatuses?.[target.chatId]
      return {
        label: context.chatTitles?.[target.chatId] ?? "Chat",
        icon: MessageSquare,
        pinned: chat?.status === "running" || chat?.status === "starting",
        closable: true,
        indicator: chat ? chatStatusIndicator(chat) : null,
        sessionBadge: sessionStateBadge(chat?.sessionState),
      }
    }

    case "page":
      return {
        ...PAGE_PRESENTATION[target.page],
        ...pageTitleOverride(target, context),
        pinned: false,
        closable: true,
        indicator: null,
        sessionBadge: null,
      }

    case "board":
      return {
        label: context.boardTitles?.[target.boardId] ?? "Board",
        icon: SquareKanban,
        pinned: false,
        closable: true,
        indicator: null,
        sessionBadge: null,
      }

    case "changes":
      return {
        label: "Inspector",
        icon: PanelRight,
        pinned: false,
        closable: true,
        indicator: null,
        sessionBadge: null,
      }

    case "terminal":
      return {
        label: context.terminalTitles?.[target.terminalId] ?? "Terminal",
        icon: SquareTerminal,
        pinned: context.liveTerminalIds?.has(target.terminalId) ?? false,
        closable: true,
        indicator: null,
        sessionBadge: null,
      }
  }
}

function samePresentation(a: TabPresentation, b: TabPresentation): boolean {
  return shallow({ ...a, indicator: null, sessionBadge: null }, { ...b, indicator: null, sessionBadge: null })
    && shallow(a.indicator, b.indicator)
    && shallow(a.sessionBadge, b.sessionBadge)
}

export function sameTabPresentation(
  prev: TabPresentationContext,
  next: TabPresentationContext,
  targets: readonly PaneTabTarget[],
): boolean {
  return prev === next || targets.every((target) => samePresentation(describeTab(target, prev), describeTab(target, next)))
}

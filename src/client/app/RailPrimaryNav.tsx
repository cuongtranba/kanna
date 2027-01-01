import type { ReactNode } from "react"
import { Inbox } from "lucide-react"
import { useLocation, useNavigate } from "react-router-dom"
import type { KeybindingAction, KeybindingsSnapshot } from "#shared/types.ts"
import { Kbd } from "#client/components/ui/kbd.tsx"
import { HoverHint } from "#client/components/ui/truncated-text.tsx"
import { WorkspaceIcon } from "#client/components/workspace/WorkspaceIcon.tsx"
import { formatUnreadBadge } from "#client/lib/inboxPresentation.ts"
import { formatBindingKeys, getBindingsForAction, pickPlatformBinding } from "#client/lib/keybindings.ts"
import { isMacUserAgent } from "#client/lib/quickSwitcher.ts"
import { AUTOMATIONS_PATH, AUTOMATION_PATH_PREFIXES, HOME_PATH, PROJECTS_PATH, pluginPagePath } from "#client/lib/paneTree/index.ts"
import { cn } from "#client/lib/utils.ts"
import { selectInboxUnreadCount, useInboxStore } from "#client/stores/inboxStore.ts"
import { useQuickSwitcherStore } from "#client/stores/quickSwitcherStore.ts"
import { useSessionScopeStore } from "#client/stores/sessionScopeStore.ts"
import { runPendingAction } from "#client/stores/pendingActionsStore.ts"
import { createChatKey } from "#client/components/chat-ui/sidebar/sidebarPendingActions.ts"
import type { PluginSidebarItem } from "#client/plugins/contributionRegistry.ts"
import type { DomPort } from "#client/ports/domPort.ts"
import { PluginSidebarItems } from "#client/app/PluginSidebarItems.tsx"
import { RAIL_ACTION_TONE, RAIL_BUTTON_CLASS, railButtonTone } from "#client/app/rail/railButton.ts"

const INBOX_PREFIX = "/inbox"
const PLUGINS_PREFIX = "/plugins/"

interface RailNavButtonProps {
  icon: ReactNode
  label: string
  active?: boolean
  detail?: string
  action?: boolean
  trailing?: ReactNode
  hint?: string
  onClick: () => void
}

function RailNavButton({ icon, label, active = false, detail, action = false, trailing, hint, onClick }: RailNavButtonProps) {
  const button = (
    <button
      type="button"
      aria-current={active ? "page" : undefined}
      onClick={onClick}
      className={cn(RAIL_BUTTON_CLASS, action ? RAIL_ACTION_TONE : railButtonTone(active))}
    >
      {icon}
      <span className="min-w-0 flex-1 truncate">{label}{detail ? <span className="sr-only">{detail}</span> : null}</span>
      {trailing}
    </button>
  )
  return hint ? <HoverHint label={hint} side="right">{button}</HoverHint> : button
}

function BindingHint({ keybindings, action, isMac }: { keybindings: KeybindingsSnapshot | null; action: KeybindingAction; isMac: boolean }) {
  const binding = pickPlatformBinding(getBindingsForAction(keybindings, action), isMac)
  if (!binding) return null
  return (
    <Kbd className="ml-auto shrink-0 whitespace-nowrap leading-[1.45]">
      {formatBindingKeys(binding, isMac).join(" ")}
    </Kbd>
  )
}

function selectedPluginKey(pathname: string, items: readonly PluginSidebarItem[]): string | null {
  if (!pathname.startsWith(PLUGINS_PREFIX)) return null
  const match = items.find((item) => pluginPagePath(item.pluginId, item.surface) === pathname)
  return match ? `${match.pluginId}:${match.id}` : null
}

export interface RailPrimaryNavProps {
  readonly keybindings: KeybindingsSnapshot | null
  readonly pluginItems: readonly PluginSidebarItem[]
  readonly currentProject: { readonly id: string; readonly label: string } | null
  readonly onCreateChat: (projectId: string) => Promise<void>
  readonly onClose: () => void
  readonly dom: DomPort
}

export function RailPrimaryNav({ keybindings, pluginItems, currentProject, onCreateChat, onClose, dom }: RailPrimaryNavProps) {
  const navigate = useNavigate()
  const { pathname } = useLocation()
  const inboxUnread = useInboxStore(selectInboxUnreadCount)
  const openSwitcher = useQuickSwitcherStore((state) => state.openSwitcher)
  const isMac = isMacUserAgent(dom.getUserAgent())
  const inboxOpen = pathname.startsWith(INBOX_PREFIX)

  const go = (path: string) => () => {
    navigate(path)
    onClose()
  }

  const newSession = () => {
    onClose()
    if (currentProject) {
      runPendingAction(createChatKey(currentProject.id), () => onCreateChat(currentProject.id))
      return
    }
    useSessionScopeStore.getState().requestStart()
    navigate(HOME_PATH)
  }

  const openSearch = () => {
    onClose()
    openSwitcher()
  }

  return (
    <nav aria-label="Workspace" className="flex shrink-0 flex-col gap-[3px]">
      <RailNavButton
        icon={<WorkspaceIcon name="plus" />}
        label="New session"
        detail={currentProject ? ` in ${currentProject.label}` : ", choose a project"}
        hint={currentProject ? `Creates an empty session in ${currentProject.label}. Nothing runs until you send.` : undefined}
        action
        onClick={newSession}
        trailing={<BindingHint keybindings={keybindings} action="createChatInCurrentProject" isMac={isMac} />}
      />
      <RailNavButton
        icon={<WorkspaceIcon name="search" />}
        label="Search"
        onClick={openSearch}
        trailing={<BindingHint keybindings={keybindings} action="openProjectSwitcher" isMac={isMac} />}
      />
      <RailNavButton icon={<WorkspaceIcon name="home" />} label="Home" active={pathname === HOME_PATH} onClick={go(HOME_PATH)} />
      <RailNavButton
        icon={<Inbox aria-hidden strokeWidth={1.7} className="size-[18px] shrink-0" />}
        label="Inbox"
        detail={inboxUnread > 0 ? `, ${String(inboxUnread)} unread` : undefined}
        active={inboxOpen}
        onClick={go(INBOX_PREFIX)}
        trailing={inboxUnread > 0 ? (
          <span aria-hidden className="ml-auto min-w-5 shrink-0 rounded-full bg-primary px-1.5 text-center text-xs leading-5 tabular-nums text-primary-foreground">{formatUnreadBadge(inboxUnread)}</span>
        ) : null}
      />
      <RailNavButton icon={<WorkspaceIcon name="folder" />} label="Projects" active={pathname.startsWith(PROJECTS_PATH)} onClick={go(PROJECTS_PATH)} />
      <RailNavButton
        icon={<WorkspaceIcon name="bolt" />}
        label="Automations"
        active={AUTOMATION_PATH_PREFIXES.some((prefix) => pathname.startsWith(prefix))}
        onClick={go(AUTOMATIONS_PATH)}
      />
      <PluginSidebarItems
        items={pluginItems}
        selectedKey={selectedPluginKey(pathname, pluginItems)}
        onSelect={(item) => go(pluginPagePath(item.pluginId, item.surface))()}
      />
    </nav>
  )
}

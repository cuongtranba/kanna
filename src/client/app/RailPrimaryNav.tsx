import type { ReactNode } from "react"
import { Inbox } from "lucide-react"
import { useLocation, useNavigate } from "react-router-dom"
import type { KeybindingAction, KeybindingsSnapshot } from "../../shared/types"
import { Kbd } from "../components/ui/kbd"
import { WorkspaceIcon } from "../components/workspace/WorkspaceIcon"
import { formatUnreadBadge } from "../lib/inboxPresentation"
import { formatBindingKeys, getBindingsForAction, pickPlatformBinding } from "../lib/keybindings"
import { isMacUserAgent } from "../lib/quickSwitcher"
import { AUTOMATION_PATH_PREFIXES, AUTOMATIONS_PATH, HOME_PATH, PROJECTS_PATH, STACKS_PATH, pluginPagePath } from "../lib/paneTree"
import { cn } from "../lib/utils"
import { selectInboxUnreadCount, useInboxStore } from "../stores/inboxStore"
import { useQuickSwitcherStore } from "../stores/quickSwitcherStore"
import { useSessionScopeStore } from "../stores/sessionScopeStore"
import { runPendingAction } from "../stores/pendingActionsStore"
import { createChatKey } from "../components/chat-ui/sidebar/sidebarPendingActions"
import type { PluginSidebarItem } from "../plugins/contributionRegistry"
import type { DomPort } from "../ports/domPort"
import { PluginSidebarItems } from "./PluginSidebarItems"
import { RAIL_BUTTON_CLASS, RAIL_PRIMARY_TONE, railButtonTone } from "./rail/railButton"

const INBOX_PREFIX = "/inbox"
const PLUGINS_PREFIX = "/plugins/"

interface RailNavButtonProps {
  icon: ReactNode
  label: string
  active?: boolean
  detail?: string
  primary?: boolean
  trailing?: ReactNode
  onClick: () => void
}

function RailNavButton({ icon, label, active = false, detail, primary = false, trailing, onClick }: RailNavButtonProps) {
  return (
    <button
      type="button"
      aria-current={active ? "page" : undefined}
      onClick={onClick}
      className={cn(RAIL_BUTTON_CLASS, primary ? RAIL_PRIMARY_TONE : railButtonTone(active))}
    >
      {icon}
      <span className="min-w-0 flex-1 truncate">{label}{detail ? <span className="sr-only">{detail}</span> : null}</span>
      {trailing}
    </button>
  )
}

function BindingHint({ keybindings, action, isMac, onPrimary = false }: { keybindings: KeybindingsSnapshot | null; action: KeybindingAction; isMac: boolean; onPrimary?: boolean }) {
  const binding = pickPlatformBinding(getBindingsForAction(keybindings, action), isMac)
  if (!binding) return null
  return (
    <Kbd className={cn("ml-auto shrink-0 whitespace-nowrap", onPrimary && "text-primary-foreground/80")}>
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
        label={currentProject ? "Create empty session" : "New session"}
        detail={currentProject ? ` in ${currentProject.label}` : ", choose a project"}
        primary
        onClick={newSession}
        trailing={<BindingHint keybindings={keybindings} action="createChatInCurrentProject" isMac={isMac} onPrimary />}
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
        active={pathname.startsWith(INBOX_PREFIX)}
        detail={inboxUnread > 0 ? `, ${String(inboxUnread)} unread` : undefined}
        onClick={go(INBOX_PREFIX)}
        trailing={inboxUnread > 0 ? (
          <span className="ml-auto shrink-0 text-xs tabular-nums text-muted-foreground">{formatUnreadBadge(inboxUnread)}</span>
        ) : null}
      />
      <RailNavButton icon={<WorkspaceIcon name="folder" />} label="Projects" active={pathname.startsWith(PROJECTS_PATH) || pathname.startsWith(STACKS_PATH)} onClick={go(PROJECTS_PATH)} />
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

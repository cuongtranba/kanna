import type { ReactNode } from "react"
import { FolderOpen, House, Inbox, Search, SquarePen, Zap, type LucideIcon } from "lucide-react"
import { useLocation, useNavigate } from "react-router-dom"
import type { KeybindingAction, KeybindingsSnapshot } from "../../shared/types"
import { Kbd, KbdGroup } from "../components/ui/kbd"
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

const INBOX_PREFIX = "/inbox"
const PLUGINS_PREFIX = "/plugins/"

interface RailNavButtonProps {
  icon: LucideIcon
  label: string
  active?: boolean
  detail?: string
  emphasis?: boolean
  trailing?: ReactNode
  onClick: () => void
}

function RailNavButton({ icon: Icon, label, active = false, detail, emphasis = false, trailing, onClick }: RailNavButtonProps) {
  return (
    <button
      type="button"
      aria-current={active ? "page" : undefined}
      onClick={onClick}
      className={cn(
        "flex min-h-9 w-full items-center gap-2.5 rounded-md px-2.5 py-1.5 text-left text-sm transition-colors duration-[var(--motion-quick)] motion-reduce:transition-none",
        "focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-ring",
        active ? "bg-muted font-medium text-foreground" : "text-foreground/85 hover:bg-muted/50",
        emphasis && !active ? "text-foreground" : "",
      )}
    >
      <Icon aria-hidden className={cn("size-4 shrink-0", emphasis ? "text-logo" : "text-muted-foreground")} />
      <span className="min-w-0 flex-1 truncate">{label}{detail ? <span className="sr-only">{detail}</span> : null}</span>
      {trailing}
    </button>
  )
}

function BindingHint({ keybindings, action, isMac }: { keybindings: KeybindingsSnapshot | null; action: KeybindingAction; isMac: boolean }) {
  const binding = pickPlatformBinding(getBindingsForAction(keybindings, action), isMac)
  if (!binding) return null
  return (
    <KbdGroup className="hidden shrink-0 md:inline-flex">
      {formatBindingKeys(binding, isMac).map((key) => (
        <Kbd key={key} className="h-4 min-w-4 rounded-sm border-border/50 bg-transparent px-1 text-xs text-muted-foreground">{key}</Kbd>
      ))}
    </KbdGroup>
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
    <nav aria-label="Workspace" className="flex shrink-0 flex-col gap-0.5 px-[7px] pb-1 pt-2">
      <RailNavButton
        icon={SquarePen}
        label={currentProject ? "Create empty session" : "New session"}
        detail={currentProject ? ` in ${currentProject.label}` : ", choose a project"}
        emphasis
        onClick={newSession}
        trailing={<BindingHint keybindings={keybindings} action="createChatInCurrentProject" isMac={isMac} />}
      />
      <RailNavButton
        icon={Search}
        label="Search"
        onClick={openSearch}
        trailing={<BindingHint keybindings={keybindings} action="openProjectSwitcher" isMac={isMac} />}
      />
      <RailNavButton icon={House} label="Home" active={pathname === HOME_PATH} onClick={go(HOME_PATH)} />
      <RailNavButton
        icon={Inbox}
        label="Inbox"
        active={pathname.startsWith(INBOX_PREFIX)}
        detail={inboxUnread > 0 ? `, ${String(inboxUnread)} unread` : undefined}
        onClick={go(INBOX_PREFIX)}
        trailing={inboxUnread > 0 ? (
          <span className="shrink-0 font-mono text-xs tabular-nums text-foreground">{formatUnreadBadge(inboxUnread)}</span>
        ) : null}
      />
      <RailNavButton icon={FolderOpen} label="Projects" active={pathname.startsWith(PROJECTS_PATH) || pathname.startsWith(STACKS_PATH)} onClick={go(PROJECTS_PATH)} />
      <RailNavButton
        icon={Zap}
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

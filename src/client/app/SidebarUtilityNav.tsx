import { UserRound } from "lucide-react"
import { useLocation, useNavigate } from "react-router-dom"
import { cn } from "#client/lib/utils.ts"
import { AUTOMATION_PATH_PREFIXES, HOME_PATH, PROJECTS_PATH, STACKS_PATH } from "#client/lib/paneTree/index.ts"
import { WorkspaceIcon } from "#client/components/workspace/WorkspaceIcon.tsx"
import { railButtonClass } from "#client/app/rail/railButton.ts"
import type { SocketStatus } from "#client/app/socket.ts"

const INBOX_PREFIX = "/inbox"
const SETTINGS_PREFIX = "/settings"
const PLUGINS_PREFIX = "/plugins/"

const UTILITY_PREFIXES = [...AUTOMATION_PATH_PREFIXES, PROJECTS_PATH, STACKS_PATH, INBOX_PREFIX, SETTINGS_PREFIX, PLUGINS_PREFIX]

export function isUtilityRoute(pathname: string): boolean {
  return pathname === HOME_PATH || UTILITY_PREFIXES.some((prefix) => pathname.startsWith(prefix))
}

function connectionIndicator(status: SocketStatus): { dotClass: string; label: string } {
  if (status === "connecting") return { dotClass: "bg-warning", label: "Connecting" }
  if (status === "connected") return { dotClass: "bg-success", label: "Connected" }
  return { dotClass: "bg-warning", label: "Disconnected" }
}

export interface SidebarUtilityNavProps {
  readonly onClose: () => void
  readonly connectionStatus: SocketStatus
}

export function SidebarUtilityNav({ onClose, connectionStatus }: SidebarUtilityNavProps) {
  const navigate = useNavigate()
  const { pathname } = useLocation()
  const indicator = connectionIndicator(connectionStatus)
  const active = pathname.startsWith(SETTINGS_PREFIX)
  const connected = connectionStatus === "connected"

  return (
    <div className="flex shrink-0 items-center gap-[3px]">
      <button
        type="button"
        aria-current={active ? "page" : undefined}
        onClick={() => {
          navigate(`${SETTINGS_PREFIX}/general`)
          onClose()
        }}
        className={railButtonClass(active, "min-w-0 flex-1")}
      >
        <span aria-hidden className="relative grid size-[30px] shrink-0 place-items-center rounded-full bg-avatar-bg text-xs font-semibold text-avatar-fg">
          <UserRound strokeWidth={1.7} className="size-4" />
          <span className={cn("absolute -bottom-px -right-px size-2.5 rounded-full ring-2 ring-shell", indicator.dotClass)} />
        </span>
        <span className="min-w-0 flex-1 truncate">Settings</span>
        <WorkspaceIcon name="gear" className="ml-auto" />
      </button>
      <span
        role="status"
        aria-label={`Server ${indicator.label.toLowerCase()}`}
        className={connected ? "sr-only" : "shrink-0 whitespace-nowrap px-1 text-xs tabular-nums text-muted-foreground"}
      >
        {indicator.label}
      </span>
    </div>
  )
}

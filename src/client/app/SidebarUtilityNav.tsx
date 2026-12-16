import { Settings } from "lucide-react"
import { useLocation, useNavigate } from "react-router-dom"
import { cn } from "../lib/utils"
import { AUTOMATION_PATH_PREFIXES, HOME_PATH, PROJECTS_PATH, STACKS_PATH } from "../lib/paneTree"
import type { SocketStatus } from "./socket"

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

  return (
    <div className="flex items-center gap-2 border-t border-border px-[7px] py-1.5">
      <button
        type="button"
        aria-current={active ? "page" : undefined}
        onClick={() => {
          navigate(`${SETTINGS_PREFIX}/general`)
          onClose()
        }}
        className={cn(
          "flex min-h-9 min-w-0 flex-1 items-center gap-2.5 rounded-md px-2.5 py-1.5 text-left text-sm transition-colors duration-[var(--motion-quick)] motion-reduce:transition-none",
          "focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-ring",
          active ? "bg-muted font-medium text-foreground" : "text-foreground/85 hover:bg-muted/50",
        )}
      >
        <Settings aria-hidden className="size-4 shrink-0 text-muted-foreground" />
        <span className="min-w-0 flex-1 truncate">Settings</span>
      </button>
      <span className="flex shrink-0 items-center gap-1.5 pr-2" role="status" aria-label={`Server ${indicator.label.toLowerCase()}`}>
        <span className={cn("h-1.5 w-1.5 shrink-0 rounded-full", indicator.dotClass)} aria-hidden />
        <span className="text-xs tabular-nums text-muted-foreground">{indicator.label}</span>
      </span>
    </div>
  )
}

import type { AgentProvider } from "#shared/types.ts"
import { cn } from "#client/lib/utils.ts"
import { WorkspaceIcon, type WorkspaceIconName } from "#client/components/workspace/WorkspaceIcon.tsx"

const PROVIDER_ICON_NAME: Record<AgentProvider, WorkspaceIconName> = {
  claude: "star",
  codex: "code",
  antigravity: "code",
  openrouter: "code",
  custom: "code",
}

export function ProviderIcon({ provider, className }: { readonly provider: AgentProvider; readonly className?: string }) {
  return <WorkspaceIcon name={PROVIDER_ICON_NAME[provider]} className={cn("text-claude", className)} />
}

import { useCallback, type ChangeEvent } from "react"
import { CircleAlert, RefreshCw } from "lucide-react"
import { Button } from "#client/components/ui/button.tsx"
import { Spinner } from "#client/components/ui/spinner.tsx"
import { HoverHint, TruncatedText } from "#client/components/ui/truncated-text.tsx"
import { SettingsRowActions } from "#client/components/settings/SettingsList.tsx"
import { cn } from "#client/lib/utils.ts"
import { pendingActionKey, runPendingAction, usePendingAction } from "#client/stores/pendingActionsStore.ts"
import type { McpOAuthState, McpServerConfig, McpServerTestResult, McpServerTransport } from "#shared/types.ts"
import type { DomPort } from "#client/ports/domPort.ts"
import { domAdapter } from "#client/adapters/dom.adapter.ts"

export interface McpRowHandlers {
  onDelete: (id: string) => Promise<void>
  onSetEnabled: (id: string, enabled: boolean) => Promise<void>
  onSetSkills: (id: string, skills: boolean) => Promise<void>
  onTest: (id: string) => Promise<void>
}

export function McpRow({
  server,
  handlers,
  onEdit,
  dom = domAdapter,
}: {
  server: McpServerConfig
  handlers: McpRowHandlers
  onEdit: () => void
  dom?: DomPort
}) {
  const deleteKey = pendingActionKey("mcpServers.delete", server.id)
  const deletePending = usePendingAction(deleteKey)
  const setEnabledKey = pendingActionKey("mcpServers.setEnabled", server.id)
  const setEnabledPending = usePendingAction(setEnabledKey)
  const setSkillsKey = pendingActionKey("mcpServers.setSkills", server.id)
  const setSkillsPending = usePendingAction(setSkillsKey)
  const testKey = pendingActionKey("settings.testMcpServer", server.id)
  const testing = usePendingAction(testKey)

  const onDelete = useCallback(() => {
    if (dom.confirmDialog(`Delete MCP server "${server.name}"?`)) {
      runPendingAction(deleteKey, () => handlers.onDelete(server.id))
    }
  }, [deleteKey, dom, handlers, server.id, server.name])

  const onToggleEnabled = useCallback((e: ChangeEvent<HTMLInputElement>) => {
    const enabled = e.target.checked
    runPendingAction(setEnabledKey, () => handlers.onSetEnabled(server.id, enabled))
  }, [handlers, server.id, setEnabledKey])

  const onToggleSkills = useCallback((e: ChangeEvent<HTMLInputElement>) => {
    const skills = e.target.checked
    runPendingAction(setSkillsKey, () => handlers.onSetSkills(server.id, skills))
  }, [handlers, server.id, setSkillsKey])

  const onTestClick = useCallback(() => {
    runPendingAction(testKey, () => handlers.onTest(server.id))
  }, [handlers, server.id, testKey])

  const target = server.transport === "stdio" ? server.command : server.url

  return (
    <li className="flex items-center gap-3 px-4 py-3" aria-busy={deletePending || undefined}>
      <div className="flex min-w-0 flex-1 flex-col">
        <span className="truncate font-medium">{server.name}</span>
        <span className="flex min-w-0 items-center gap-2 text-xs text-muted-foreground">
          <TransportBadge transport={server.transport} />
          <TruncatedText inline tooltip={target} className="min-w-0">
            {target}
          </TruncatedText>
        </span>
      </div>
      <div className="flex shrink-0 items-center gap-2 whitespace-nowrap">
        <TestPill result={server.lastTest} pending={testing} />
        {server.transport !== "stdio" && <OAuthPill oauth={server.oauth} />}
        <label className="inline-flex cursor-pointer items-center gap-1 text-xs text-muted-foreground">
          {setEnabledPending ? <Spinner /> : null}
          <input
            type="checkbox"
            checked={server.enabled}
            disabled={setEnabledPending}
            aria-busy={setEnabledPending || undefined}
            onChange={onToggleEnabled}
            aria-label="Enabled"
          />
          <span>On</span>
        </label>
        <label className="inline-flex cursor-pointer items-center gap-1 text-xs text-muted-foreground">
          {setSkillsPending ? <Spinner /> : null}
          <input
            type="checkbox"
            checked={server.skills !== false}
            disabled={setSkillsPending}
            aria-busy={setSkillsPending || undefined}
            onChange={onToggleSkills}
            aria-label="Skills"
          />
          <span>Skills</span>
        </label>
        <Button
          variant="ghost"
          size="sm"
          onClick={onTestClick}
          disabled={testing}
          aria-busy={testing || undefined}
          title="Test connection"
        >
          <RefreshCw className={cn("h-4 w-4", testing && "animate-spin")} />
        </Button>
        <SettingsRowActions label={server.name} onEdit={onEdit} onDelete={onDelete} deletePending={deletePending} />
      </div>
    </li>
  )
}

function TransportBadge({ transport }: { transport: McpServerTransport }) {
  return (
    <span className="shrink-0 rounded bg-muted px-1.5 py-0.5 text-xs">{transport}</span>
  )
}

function ErrorPill({ label, detail }: { label: string; detail: string | undefined }) {
  return (
    <HoverHint
      label={detail || "No error details were recorded."}
      contentClassName="max-w-sm whitespace-pre-wrap break-words"
    >
      <span tabIndex={0} className="inline-flex cursor-help items-center gap-1 text-xs text-destructive-text">
        <CircleAlert className="h-3.5 w-3.5" aria-hidden="true" />
        {label}
      </span>
    </HoverHint>
  )
}

function TestPill({ result, pending }: { result: McpServerTestResult; pending: boolean }) {
  if (pending || result.status === "pending") {
    return <span className="text-xs text-muted-foreground">Testing…</span>
  }
  switch (result.status) {
    case "ok":
      return (
        <span className="text-xs text-green-600">
          OK · {result.toolCount} tools
        </span>
      )
    case "error":
      return (
        <ErrorPill label="Failed" detail={result.message} />
      )
    case "untested":
    default:
      return <span className="text-xs text-muted-foreground">Untested</span>
  }
}

export function OAuthPill({ oauth }: { oauth: McpOAuthState | undefined }) {
  if (!oauth?.enabled) return null
  switch (oauth.status) {
    case "authenticated":
      return <span className="text-xs text-green-600">OAuth ✓</span>
    case "error":
      return (
        <ErrorPill label="OAuth error" detail={oauth.errorMessage} />
      )
    default:
      return <span className="text-xs text-muted-foreground">OAuth: unauth</span>
  }
}

import { useCallback } from "react"
import { Check, Copy, TriangleAlert } from "lucide-react"
import { Button } from "#client/components/ui/button.tsx"
import { Input } from "#client/components/ui/input.tsx"
import { SettingsRow } from "#client/components/settings/SettingsList.tsx"
import { PendingSegmentedControl } from "#client/app/PendingSegmentedControl.tsx"
import type { KannaState } from "#client/app/useKannaState.ts"
import { clipboardAdapter } from "#client/adapters/clipboard.adapter.ts"
import { domAdapter } from "#client/adapters/dom.adapter.ts"
import type { DomPort } from "#client/ports/domPort.ts"
import { runDetached } from "#client/lib/runDetached.ts"
import { selectRemoteMcpSettings, useAppSettingsStore } from "#client/stores/appSettingsStore.ts"
import { pendingActionKey, runPendingAction, usePendingAction } from "#client/stores/pendingActionsStore.ts"
import { useRemoteMcpSectionStore } from "#client/stores/remoteMcpSectionStore.ts"
import { copyWithFeedback, useCopied } from "#client/stores/copyFeedbackStore.ts"
import { useAuthStatusStore } from "#client/stores/authStatusStore.ts"
import { errorMessage } from "#shared/errors.ts"
import { buildRemoteMcpSetupSnippets, type RemoteMcpSetupSnippet } from "#shared/remote-mcp/setup-snippets.ts"
import { normalizeRemoteMcpPublicUrl, suggestRemoteMcpPublicUrl } from "#shared/settings/remote-mcp.ts"

const ENABLED_KEY = pendingActionKey("settings.remoteMcp", "enabled")
const PUBLIC_URL_KEY = pendingActionKey("settings.remoteMcp", "publicUrl")

const ENABLED_OPTIONS = [
  { value: "enabled" as const, label: "Enabled" },
  { value: "disabled" as const, label: "Disabled" },
]

function originOf(href: string): string {
  try {
    return new URL(href).origin
  } catch {
    return ""
  }
}

function SnippetCard({ snippet }: { snippet: RemoteMcpSetupSnippet }) {
  const copyKey = pendingActionKey("remoteMcp.copySnippet", snippet.id)
  const copied = useCopied(copyKey)
  const copy = useCallback(
    () => copyWithFeedback(copyKey, () => clipboardAdapter.writeText(snippet.snippet)),
    [copyKey, snippet.snippet],
  )

  return (
    <div className="flex min-w-0 flex-col gap-2 rounded-lg border border-border bg-card/30 p-3">
      <div className="flex items-center justify-between gap-2">
        <div className="text-sm font-medium text-foreground">{snippet.title}</div>
        <Button
          type="button"
          variant="ghost"
          size="icon-mobile"
          aria-label={copied ? `Copied ${snippet.title} setup` : `Copy ${snippet.title} setup`}
          className="text-muted-foreground hover:text-foreground"
          onClick={() => runDetached("copy remote MCP setup", copy())}
        >
          {copied ? <Check className="h-4 w-4 text-success-text" /> : <Copy className="h-4 w-4" />}
        </Button>
      </div>
      <p className="text-13 text-muted-foreground">{snippet.instructions}</p>
      <pre className="max-h-64 overflow-auto whitespace-pre-wrap break-all rounded-md border border-border bg-muted p-2 font-mono text-xs text-foreground">
        {snippet.snippet}
      </pre>
    </div>
  )
}

export function RemoteMcpSection({ state, dom = domAdapter }: { state: Pick<KannaState, "handleWriteAppSettings">; dom?: DomPort }) {
  const settings = useAppSettingsStore(selectRemoteMcpSettings)
  const authEnabled = useAuthStatusStore((s) => s.authEnabled)
  const draft = useRemoteMcpSectionStore((s) => s.publicUrlDraft)
  const setDraft = useRemoteMcpSectionStore((s) => s.setPublicUrlDraft)
  const error = useRemoteMcpSectionStore((s) => s.error)
  const setError = useRemoteMcpSectionStore((s) => s.setError)
  const saving = usePendingAction(PUBLIC_URL_KEY)

  const draftValue = draft ?? settings.publicUrl ?? ""
  const trimmed = draftValue.trim()
  const invalid = trimmed !== "" && normalizeRemoteMcpPublicUrl(trimmed) === null
  const dirty = trimmed !== (settings.publicUrl ?? "")
  const origin = settings.publicUrl ?? normalizeRemoteMcpPublicUrl(originOf(dom.getHref()))
  const suggestedUrl = suggestRemoteMcpPublicUrl(settings.publicUrl, dom.getHref())
  const snippets = buildRemoteMcpSetupSnippets({ publicOrigin: origin, passwordConfigured: authEnabled })

  const setEnabled = useCallback(
    (value: "enabled" | "disabled") => state.handleWriteAppSettings({ remoteMcp: { enabled: value === "enabled" } }),
    [state],
  )

  const writePublicUrl = useCallback(async (publicUrl: string | null) => {
    setError(null)
    try {
      await state.handleWriteAppSettings({ remoteMcp: { publicUrl } })
      setDraft(null)
    } catch (caught) {
      setError(errorMessage(caught))
    }
  }, [state, setDraft, setError])

  const savePublicUrl = useCallback(() => writePublicUrl(trimmed === "" ? null : trimmed), [writePublicUrl, trimmed])
  const adoptSuggestedUrl = useCallback(() => writePublicUrl(suggestedUrl), [writePublicUrl, suggestedUrl])

  return (
    <div className="flex flex-col gap-2">
      <div className="flex flex-col gap-1 pb-2">
        <h2 className="text-base font-medium">Remote MCP</h2>
        <p className="max-w-[65ch] text-sm text-muted-foreground">
          Let other agents and apps drive Kanna over the Model Context Protocol: Claude Code, Codex, Claude Desktop and ChatGPT can list projects, run chats, move board cards and more.
        </p>
      </div>

      {authEnabled ? null : (
        <div className="rounded-lg border border-border bg-card/30 px-4 py-3 text-sm text-muted-foreground">
          Set --password when starting Kanna to enable the remote MCP server
        </div>
      )}

      <div className="border-b border-border">
        <SettingsRow title="Remote MCP server" description="Serves the /mcp endpoint and the OAuth sign-in pages. Turn it off to answer 404 on all of them.">
          <PendingSegmentedControl
            pendingKey={ENABLED_KEY}
            value={settings.enabled ? "enabled" : "disabled"}
            onValueChange={setEnabled}
            options={ENABLED_OPTIONS}
            size="sm"
          />
        </SettingsRow>
        <SettingsRow
          title="Public URL"
          description="https URL, or http on localhost; the OAuth issuer and resource are derived from it. Leave empty to use this machine's loopback address."
          alignStart
        >
          <div className="flex w-full flex-col gap-2 md:w-[420px]">
            <Input
              value={draftValue}
              onChange={(event) => setDraft(event.target.value)}
              placeholder="https://kanna.example.com"
              aria-label="Public URL"
              aria-invalid={invalid || undefined}
              spellCheck={false}
            />
            <div className="flex items-center justify-between gap-2 text-xs">
              <span className={invalid ? "text-destructive-text" : "text-muted-foreground"}>
                {invalid ? "Enter an https URL, or an http URL on localhost" : "Path, query and trailing slash are dropped"}
              </span>
              <Button
                type="button"
                size="sm"
                disabled={!dirty || invalid}
                onClick={() => runPendingAction(PUBLIC_URL_KEY, savePublicUrl)}
                pending={saving}
              >
                Save
              </Button>
            </div>
            {suggestedUrl ? (
              <div className="flex flex-col gap-2 rounded-md border border-border bg-warning/[0.06] p-3">
                <div className="flex items-start gap-2">
                  <TriangleAlert className="mt-0.5 size-4 shrink-0 text-warning-text" aria-hidden="true" />
                  <p className="min-w-0 break-words text-xs text-foreground">
                    No public URL is set, so Kanna tells remote clients to sign in at its loopback address (127.0.0.1), which only
                    works on this machine. You are reaching Kanna at {suggestedUrl}; the setup commands below use that address, but
                    the sign-in step would still point at loopback.
                  </p>
                </div>
                <Button
                  type="button"
                  size="sm"
                  className="max-w-full self-start"
                  onClick={() => runPendingAction(PUBLIC_URL_KEY, adoptSuggestedUrl)}
                  pending={saving}
                >
                  <span className="truncate">Use {suggestedUrl}</span>
                </Button>
              </div>
            ) : null}
            {error ? <div className="text-xs text-destructive-text">{error}</div> : null}
          </div>
        </SettingsRow>
        <SettingsRow
          title="Endpoint"
          description="Give this URL to your MCP client."
          bordered
        >
          {origin ? (
            <code className="break-all rounded-md border border-border bg-muted px-2 py-1 font-mono text-xs">{origin}/mcp</code>
          ) : (
            <span className="text-13 text-muted-foreground">Set a public URL to see the endpoint</span>
          )}
        </SettingsRow>
      </div>

      <div className="flex flex-col gap-3 pt-4">
        <div className="text-sm font-medium text-foreground">Connect a client</div>
        <div className="grid gap-3 md:grid-cols-2">
          {snippets.map((snippet) => (
            <SnippetCard key={snippet.id} snippet={snippet} />
          ))}
        </div>
      </div>
    </div>
  )
}

import { useCallback, useEffect, useId, useMemo, useRef, type ChangeEvent } from "react"
import { Plug, Plus, KeyRound } from "lucide-react"
import { Button } from "#client/components/ui/button.tsx"
import { Input } from "#client/components/ui/input.tsx"
import { Spinner } from "#client/components/ui/spinner.tsx"
import { Textarea } from "#client/components/ui/textarea.tsx"
import { SettingsList } from "#client/components/settings/SettingsList.tsx"
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "#client/components/ui/select.tsx"
import { useAppSettingsStore, selectCustomMcpServers } from "#client/stores/appSettingsStore.ts"
import { pendingActionKey, runPendingAction, usePendingAction } from "#client/stores/pendingActionsStore.ts"
import { copyWithFeedback, useCopied } from "#client/stores/copyFeedbackStore.ts"
import {
  useMcpServersSectionStore,
} from "#client/stores/mcpServersSectionStore.ts"
import { MCP_OAUTH_DEFAULT_CALLBACK_PORT } from "#shared/types.ts"
import type { McpServerConfig, McpServerInput, McpServerPatch, McpServerTransport } from "#shared/types.ts"
import type { McpOAuthCompleteResult, McpOAuthStartResult } from "#shared/mcp-types.schema.ts"
import { maskedSecretLines, mcpOAuthFromDraft, mcpOAuthRedirectUriFromDraft, mcpServerInputFromDraft, type SecretLinesField } from "#client/lib/mcpServerDraft.ts"
import { mcpServerNameIssue } from "#shared/settings/validation.ts"
import { failureResult } from "#shared/errors.ts"
import { withCommandFeedback } from "#client/lib/commandFeedback.ts"
import type { KannaState } from "#client/app/useKannaState.ts"
import type { SectionEditing } from "#client/lib/sectionEditing.ts"
import {
  useAppSettingsCrudHandlers,
  useAppSettingsSetEnabled,
  useAppSettingsSetMcpSkills,
  type AppSettingsCrudHandlers,
} from "#client/app/appSettingsCrud.ts"
import { editorSubmitLabel, submitEditorForm } from "#client/app/settingsEditorForm.ts"
import type { ClipboardPort } from "#client/ports/clipboardPort.ts"
import { clipboardAdapter } from "#client/adapters/clipboard.adapter.ts"
import type { DomPort } from "#client/ports/domPort.ts"
import { McpRow, OAuthPill } from "#client/app/McpServerRow.tsx"
import { McpOAuthSignInPanel, McpOAuthSignInResult, mcpOAuthSignInStage, mcpOAuthStartLabel } from "#client/app/McpOAuthSignInPanel.tsx"

const MCP_TRANSPORT_SET = new Set<string>(["stdio", "http", "sse", "ws"])
function isMcpServerTransport(v: string): v is McpServerTransport {
  return MCP_TRANSPORT_SET.has(v)
}

interface McpServersSectionHandlers
  extends AppSettingsCrudHandlers<McpServerInput, McpServerPatch> {
  onSetEnabled: (id: string, enabled: boolean) => Promise<void>
  onSetSkills: (id: string, skills: boolean) => Promise<void>
  onTest: (id: string) => Promise<void>
  onStartMcpOAuth: (id: string) => Promise<McpOAuthStartResult>
  onCompleteMcpOAuth: (id: string, callbackUrl: string) => Promise<McpOAuthCompleteResult>
}

const NEW_SERVER_ID = "new"

interface McpServersSectionProps {
  servers: readonly McpServerConfig[]
  editing: SectionEditing
  onSelect: (id: string) => void
  onStartCreate: () => void
  onCancelEditing: () => void
  handlers: McpServersSectionHandlers
  dom?: DomPort
}

export function McpServersSection(props: McpServersSectionProps) {
  if (props.editing.kind !== "list") {
    return (
      <McpServerEditor
        initial={
          props.editing.kind === "edit"
            ? (props.servers.find((s) => props.editing.kind === "edit" && s.id === props.editing.id) ?? null)
            : null
        }
        existingNames={props.servers.map((s) => ({ id: s.id, name: s.name }))}
        onCancel={props.onCancelEditing}
        handlers={props.handlers}
      />
    )
  }

  if (props.servers.length === 0) {
    return (
      <div className="flex flex-col items-center justify-center px-6 py-16 text-center">
        <Plug className="mb-4 h-10 w-10 text-muted-foreground" aria-hidden />
        <h2 className="text-lg font-medium">No custom MCP servers</h2>
        <p className="mt-2 max-w-md text-sm text-muted-foreground">
          Install MCP servers to extend the model&apos;s tool surface. Supports stdio, http, sse,
          and ws transports.
        </p>
        <Button className="mt-6" onClick={props.onStartCreate}>
          <Plus className="mr-1 h-4 w-4" />
          Add server
        </Button>
      </div>
    )
  }

  return (
    <div className="flex flex-col gap-3 px-6 py-6">
      <div className="flex items-center justify-between">
        <h2 className="text-base font-medium">Custom MCP servers</h2>
        <Button size="sm" onClick={props.onStartCreate}>
          <Plus className="mr-1 h-4 w-4" />
          Add server
        </Button>
      </div>
      <SettingsList>
        {props.servers.map((s) => (
          <McpRow
            key={s.id}
            server={s}
            handlers={props.handlers}
            onEdit={() => props.onSelect(s.id)}
            dom={props.dom}
          />
        ))}
      </SettingsList>
    </div>
  )
}

function SecretLinesInput({ field, label, value, saved, disabled, onChange }: {
  field: SecretLinesField
  label: string
  value: string
  saved: Record<string, string>
  disabled?: boolean
  onChange: (event: ChangeEvent<HTMLTextAreaElement>) => void
}) {
  const revealed = useMcpServersSectionStore((s) => s.editorForm.revealed[field])
  const revealSecretLines = useMcpServersSectionStore((s) => s.revealSecretLines)
  const toggleRevealed = useCallback(() => revealSecretLines(field, !revealed), [field, revealSecretLines, revealed])
  const masked = !revealed && value.length > 0
  const fieldId = useId()
  return (
    <div className="grid gap-1.5">
      <div className="flex min-w-0 items-center gap-2">
        <label htmlFor={masked ? undefined : fieldId} className="min-w-0 flex-1 truncate text-xs font-medium text-foreground">{label}</label>
        {value.length > 0 ? (
          <Button type="button" variant="ghost" size="sm" className="shrink-0" aria-pressed={revealed} onClick={toggleRevealed}>
            {revealed ? "Hide values" : "Show values"}
          </Button>
        ) : null}
      </div>
      {masked ? (
        <ul aria-label={`${label}, values hidden`} className="grid min-h-[78px] content-start gap-1 rounded-[9px] border border-input bg-background p-[11px] font-mono text-sm text-foreground">
          {maskedSecretLines(value, field, saved).map((line, index) => (
            <li key={`${index}:${line}`} className="min-w-0 break-all">{line}</li>
          ))}
        </ul>
      ) : (
        <Textarea id={fieldId} value={value} onChange={onChange} rows={3} className="font-mono text-sm" disabled={disabled} />
      )}
    </div>
  )
}

function McpServerEditor({
  initial,
  existingNames,
  onCancel,
  handlers,
  clipboard = clipboardAdapter,
}: {
  initial: McpServerConfig | null
  existingNames: Array<{ id: string; name: string }>
  onCancel: () => void
  handlers: McpServersSectionHandlers
  clipboard?: ClipboardPort
}) {
  const editorForm = useMcpServersSectionStore((s) => s.editorForm)
  const resetEditorForm = useMcpServersSectionStore((s) => s.resetEditorForm)
  const patchEditorForm = useMcpServersSectionStore((s) => s.patchEditorForm)
  const handleTransportChange = useCallback((v: string) => {
    if (isMcpServerTransport(v)) patchEditorForm({ transport: v })
  }, [patchEditorForm])

  const {
    name,
    transport,
    command,
    argsText,
    envText,
    cwd,
    url,
    headersText,
    oauthClientId,
    oauthClientSecret,
    oauthCallbackPort,
    error,
    oauthEnabled,
    authFlowUrl,
    callbackListening,
    showCallbackPaste,
    callbackInput,
    oauthError,
    authenticating,
    completing,
  } = editorForm

  const initialRef = useRef(initial)
  useEffect(() => {
    resetEditorForm(initialRef.current)
  }, [resetEditorForm])

  const currentOauth = initial !== null && initial.transport !== "stdio" ? initial.oauth : undefined
  const serverKeyId = initial?.id ?? NEW_SERVER_ID
  const saveKey = pendingActionKey("mcpServers.save", serverKeyId)
  const submitting = usePendingAction(saveKey)
  const toggleOAuthKey = pendingActionKey("mcpServers.toggleOAuth", serverKeyId)
  const toggleOAuthPending = usePendingAction(toggleOAuthKey)
  const copyAuthUrlKey = pendingActionKey("mcpServers.copyAuthUrl", serverKeyId)
  const copyAuthUrlPending = usePendingAction(copyAuthUrlKey)
  const authUrlCopied = useCopied(copyAuthUrlKey)

  const toggleOAuth = useCallback(
    async (enabled: boolean) => {
      patchEditorForm(
        enabled
          ? { oauthEnabled: true }
          : { oauthEnabled: false, authFlowUrl: null, callbackListening: false, showCallbackPaste: false, callbackInput: "", oauthError: null },
      )
      if (initial) {
        await handlers.onUpdate(initial.id, {
          oauth: { ...(currentOauth ?? { status: "unauthenticated" as const }), enabled },
        })
      }
    },
    [initial, currentOauth, handlers, patchEditorForm],
  )

  const startAuth = useCallback(async () => {
    if (!initial) return
    patchEditorForm({ authenticating: true, oauthError: null })
    try {
      const result = await handlers.onStartMcpOAuth(initial.id)
      if (!result.ok) {
        patchEditorForm({ oauthError: result.error })
      } else {
        patchEditorForm("authorizationUrl" in result
          ? { authFlowUrl: result.authorizationUrl, callbackListening: result.callbackListening, showCallbackPaste: false, callbackInput: "" }
          : { authFlowUrl: null })
      }
    } finally {
      patchEditorForm({ authenticating: false })
    }
  }, [initial, handlers, patchEditorForm])

  const completeAuth = useCallback(async () => {
    if (!initial) return
    patchEditorForm({ completing: true, oauthError: null })
    try {
      const result = await handlers.onCompleteMcpOAuth(initial.id, callbackInput)
      if (result.ok) {
        patchEditorForm({ callbackInput: "" })
      } else {
        patchEditorForm({ oauthError: result.error })
      }
    } finally {
      patchEditorForm({ completing: false })
    }
  }, [initial, callbackInput, handlers, patchEditorForm])

  const onOAuthCheckboxChange = useCallback((e: ChangeEvent<HTMLInputElement>) => {
    const enabled = e.target.checked
    runPendingAction(toggleOAuthKey, () => toggleOAuth(enabled))
  }, [toggleOAuth, toggleOAuthKey])

  const onStartAuthClick = useCallback(() => {
    runPendingAction(pendingActionKey("settings.startMcpOAuth", serverKeyId), startAuth)
  }, [serverKeyId, startAuth])

  const onCompleteAuthClick = useCallback(() => {
    runPendingAction(pendingActionKey("settings.completeMcpOAuth", serverKeyId), completeAuth)
  }, [completeAuth, serverKeyId])

  const onShowCallbackPaste = useCallback(() => {
    patchEditorForm({ showCallbackPaste: true })
  }, [patchEditorForm])

  const onCallbackInputChange = useCallback((value: string) => {
    patchEditorForm({ callbackInput: value })
  }, [patchEditorForm])

  const onCopyAuthUrlClick = useCallback(() => {
    if (!authFlowUrl) return
    runPendingAction(copyAuthUrlKey, () => copyWithFeedback(copyAuthUrlKey, () => clipboard.writeText(authFlowUrl)))
  }, [authFlowUrl, clipboard, copyAuthUrlKey])

  const nameError = useMemo(() => {
    if (name.length === 0) return null
    const issue = mcpServerNameIssue(name)
    if (issue === "INVALID_NAME") {
      return "Name must start with a letter and contain only letters, digits, '_' or '-' (max 32 chars)."
    }
    if (issue === "RESERVED_NAME") return `'${name}' is reserved.`
    const dup = existingNames.find((e) => e.name === name && e.id !== initial?.id)
    if (dup) return "Name already taken."
    return null
  }, [name, existingNames, initial?.id])

  const submit = useCallback(async () => {
    if (nameError) return
    await submitEditorForm({
      patch: patchEditorForm,
      save: async () => {
        const input = mcpServerInputFromDraft(editorForm, mcpOAuthFromDraft(editorForm, oauthEnabled, currentOauth))
        if (initial) {
          await handlers.onUpdate(initial.id, input)
        } else {
          await handlers.onCreate(input)
        }
      },
      onDone: onCancel,
    })
  }, [
    currentOauth,
    editorForm,
    handlers,
    initial,
    nameError,
    oauthEnabled,
    onCancel,
    patchEditorForm,
  ])

  const redirectUri = mcpOAuthRedirectUriFromDraft(editorForm)
  const signInStage = mcpOAuthSignInStage(authFlowUrl, currentOauth)

  const onSubmitClick = useCallback(() => {
    runPendingAction(saveKey, submit)
  }, [saveKey, submit])

  const submitLabel = editorSubmitLabel({
    submitting,
    isEdit: initial !== null,
    addLabel: "Add server",
  })

  return (
    <div className="flex flex-col gap-4 px-6 py-6 max-w-2xl">
      <h2 className="text-base font-medium">
        {initial ? "Edit MCP server" : "Add MCP server"}
      </h2>

      <div className="grid gap-1.5">
        <span className="text-xs font-medium text-foreground">Name</span>
        <Input
          value={name}
          onChange={(e) => patchEditorForm({ name: e.target.value })}
          placeholder="fs"
        />
        {nameError && <p className="text-xs text-red-600">{nameError}</p>}
      </div>

      <div className="grid gap-1.5">
        <span className="text-xs font-medium text-foreground">Transport</span>
        <Select
          value={transport}
          onValueChange={handleTransportChange}
        >
          <SelectTrigger>
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="stdio">stdio (spawn local command)</SelectItem>
            <SelectItem value="http">http (Streamable HTTP)</SelectItem>
            <SelectItem value="sse">sse (Server-Sent Events)</SelectItem>
            <SelectItem value="ws">ws (WebSocket)</SelectItem>
          </SelectContent>
        </Select>
      </div>

      {transport === "stdio" ? (
        <>
          <div className="grid gap-1.5">
            <span className="text-xs font-medium text-foreground">Command</span>
            <Input
              value={command}
              onChange={(e) => patchEditorForm({ command: e.target.value })}
              placeholder="/usr/local/bin/mcp-filesystem"
            />
          </div>
          <div className="grid gap-1.5">
            <span className="text-xs font-medium text-foreground">
              Args (one per line)
            </span>
            <Textarea
              value={argsText}
              onChange={(e) => patchEditorForm({ argsText: e.target.value })}
              rows={3}
              className="font-mono text-sm"
            />
          </div>
          <SecretLinesInput
            field="envText"
            label="Env (KEY=value, one per line)"
            value={envText}
            saved={editorForm.savedEnv}
            onChange={(e) => patchEditorForm({ envText: e.target.value })}
          />
          <div className="grid gap-1.5">
            <span className="text-xs font-medium text-foreground">
              cwd (optional)
            </span>
            <Input
              value={cwd}
              onChange={(e) => patchEditorForm({ cwd: e.target.value })}
              placeholder="/optional/working/dir"
            />
          </div>
        </>
      ) : (
        <>
          <div className="grid gap-1.5">
            <span className="text-xs font-medium text-foreground">URL</span>
            <Input
              value={url}
              onChange={(e) => patchEditorForm({ url: e.target.value })}
              placeholder={
                transport === "ws"
                  ? "wss://example.com/mcp"
                  : "https://example.com/mcp"
              }
            />
          </div>
          {transport === "ws" ? (
            <p className="text-xs text-muted-foreground">
              Headers are not supported on the ws transport.
            </p>
          ) : (
            <div className="grid gap-1.5">
              <SecretLinesInput
                field="headersText"
                label="Headers (Key: value, one per line)"
                value={headersText}
                saved={editorForm.savedHeaders}
                onChange={(e) => patchEditorForm({ headersText: e.target.value })}
                disabled={oauthEnabled}
              />
              {oauthEnabled && (
                <p className="text-xs text-muted-foreground">
                  Authorization header is managed by OAuth when enabled.
                </p>
              )}
            </div>
          )}
          {(transport === "http" || transport === "sse") && (
            <div className="flex flex-col gap-3 rounded-md border p-3">
              <div className="flex items-center gap-2">
                <KeyRound className="h-4 w-4 text-muted-foreground" aria-hidden />
                <span className="text-xs font-medium">OAuth 2.1</span>
                <label className="ml-auto flex cursor-pointer items-center gap-1 text-xs text-muted-foreground">
                  {toggleOAuthPending ? <Spinner /> : null}
                  <input
                    type="checkbox"
                    checked={oauthEnabled}
                    disabled={toggleOAuthPending}
                    aria-busy={toggleOAuthPending || undefined}
                    onChange={onOAuthCheckboxChange}
                    aria-label="Enable OAuth"
                  />
                  <span>Enable</span>
                </label>
              </div>
              {oauthEnabled && (
                <div className="grid gap-2">
                  <div className="grid gap-1">
                    <span className="text-xs font-medium text-foreground">Client ID (optional)</span>
                    <Input
                      value={oauthClientId}
                      onChange={(e) => patchEditorForm({ oauthClientId: e.target.value })}
                      className="font-mono text-xs"
                      notLoginCredential
                    />
                  </div>
                  <div className="grid gap-1">
                    <span className="text-xs font-medium text-foreground">Client secret (optional)</span>
                    <Input
                      type="password"
                      value={oauthClientSecret}
                      onChange={(e) => patchEditorForm({ oauthClientSecret: e.target.value })}
                      className="font-mono text-xs"
                      notLoginCredential
                    />
                  </div>
                  <div className="grid gap-1">
                    <span className="text-xs font-medium text-foreground">Callback port (optional)</span>
                    <Input
                      type="number"
                      min={1}
                      max={65535}
                      value={oauthCallbackPort}
                      onChange={(e) => patchEditorForm({ oauthCallbackPort: e.target.value })}
                      placeholder={String(MCP_OAUTH_DEFAULT_CALLBACK_PORT)}
                      className="w-32 font-mono text-xs"
                    />
                  </div>
                  <p className="text-xs text-muted-foreground">
                    Required when the provider does not support dynamic client registration (e.g. Slack). Register this redirect URL in the provider app: {redirectUri}
                  </p>
                </div>
              )}
              {oauthEnabled && !initial && (
                <p className="text-xs text-muted-foreground">
                  Save the server first, then authenticate.
                </p>
              )}
              {oauthEnabled && initial && (
                <>
                  <div className="flex items-center gap-2">
                    <OAuthPill oauth={currentOauth} />
                    {currentOauth?.status === "authenticated" && signInStage !== "waiting" && (
                      <Button
                        variant="ghost"
                        size="sm"
                        onClick={onStartAuthClick}
                        pending={authenticating}
                      >
                        Re-authenticate
                      </Button>
                    )}
                  </div>
                  {signInStage === "waiting" && authFlowUrl ? (
                    <McpOAuthSignInPanel
                      authFlowUrl={authFlowUrl}
                      redirectUri={redirectUri}
                      callbackListening={callbackListening}
                      showCallbackPaste={showCallbackPaste}
                      callbackInput={callbackInput}
                      completing={completing}
                      copyPending={copyAuthUrlPending}
                      copied={authUrlCopied}
                      onCopyUrl={onCopyAuthUrlClick}
                      onShowPaste={onShowCallbackPaste}
                      onCallbackInputChange={onCallbackInputChange}
                      onComplete={onCompleteAuthClick}
                    />
                  ) : (
                    <>
                      <McpOAuthSignInResult stage={signInStage} errorMessage={currentOauth?.errorMessage} />
                      {currentOauth?.status !== "authenticated" && (
                        <Button
                          variant="outline"
                          size="sm"
                          className="w-fit"
                          onClick={onStartAuthClick}
                          pending={authenticating}
                        >
                          {mcpOAuthStartLabel(authenticating, signInStage)}
                        </Button>
                      )}
                    </>
                  )}
                  {oauthError && <p className="text-xs text-destructive-text">{oauthError}</p>}
                </>
              )}
            </div>
          )}
        </>
      )}

      {error && <p role="alert" className="text-xs text-red-600">{error}</p>}

      <div className="flex justify-end gap-2 pt-2">
        <Button variant="ghost" onClick={onCancel} disabled={submitting}>
          Cancel
        </Button>
        <Button
          onClick={onSubmitClick}
          pending={submitting}
          disabled={Boolean(nameError) || name.length === 0}
        >
          {submitLabel}
        </Button>
      </div>
    </div>
  )
}


export function McpServersSettingsBranch(props: {
  state: Pick<KannaState, "handleWriteAppSettings" | "socket">
}) {
  const servers = useAppSettingsStore(selectCustomMcpServers)
  const editing = useMcpServersSectionStore((s) => s.editing)
  const setEditing = useMcpServersSectionStore((s) => s.setEditing)

  const { socket } = props.state
  const crud = useAppSettingsCrudHandlers("customMcpServers", props.state)
  const onSetEnabled = useAppSettingsSetEnabled("customMcpServers", props.state)
  const onSetSkills = useAppSettingsSetMcpSkills(props.state)

  const handlers = useMemo<McpServersSectionHandlers>(
    () => ({
      ...crud,
      onDelete: async (id) => {
        await crud.onDelete(id)
        setEditing({ kind: "list" })
      },
      onSetEnabled,
      onSetSkills,
      onTest: async (id) => {
        await withCommandFeedback(() => socket.command({ type: "settings.testMcpServer", id }))
      },
      onStartMcpOAuth: (id) => withCommandFeedback(() => socket.command({ type: "settings.startMcpOAuth", id })).catch(failureResult),
      onCompleteMcpOAuth: (id, callbackUrl) => withCommandFeedback(() => socket.command({ type: "settings.completeMcpOAuth", id, callbackUrl })).catch(failureResult),
    }),
    [crud, onSetEnabled, onSetSkills, setEditing, socket],
  )

  return (
    <McpServersSection
      servers={servers}
      editing={editing}
      onSelect={(id) => setEditing({ kind: "edit", id })}
      onStartCreate={() => setEditing({ kind: "create" })}
      onCancelEditing={() => setEditing({ kind: "list" })}
      handlers={handlers}
    />
  )
}

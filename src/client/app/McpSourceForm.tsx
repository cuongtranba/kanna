import { useCallback, useMemo, type ChangeEvent } from "react"
import { MCP_SOURCE_PRESET_IDS, MCP_SOURCE_PRESETS, type McpSourcePresetId } from "#shared/mcp-sources/presets.ts"
import type { McpSource, McpSourceMode } from "#shared/mcp-sources/types.ts"
import type { McpServerConfig, SidebarData } from "#shared/types.ts"
import { Button } from "#client/components/ui/button.tsx"
import { Input } from "#client/components/ui/input.tsx"
import { SearchableSelect, type SearchableOption } from "#client/components/ui/searchable-select.tsx"
import { SegmentedControl, type SegmentedOption } from "#client/components/ui/segmented-control.tsx"
import { Textarea } from "#client/components/ui/textarea.tsx"
import { parseMcpReplyArgs } from "#shared/mcp-sources/validate.ts"
import { mcpSourceInputFromDraft, mcpSourcePatchFromInput, type McpSourceDraft } from "#client/lib/mcpSourceDraft.ts"
import { surfaceErrorIn } from "#client/lib/commandFeedback.ts"
import { mcpSourceIntervalHint, mcpSourceModeConsequence, mcpSourceModeLabel } from "#client/lib/mcpSourcePresentation.ts"
import { listInboundModelOptions, listInboundTargets } from "#client/lib/webhookTargets.ts"
import { pendingActionKey, runPendingAction, usePendingAction } from "#client/stores/pendingActionsStore.ts"
import { useMcpSourcesSectionStore } from "#client/stores/mcpSourcesSectionStore.ts"
import { InboundHandlerFields } from "#client/app/InboundHandlerFields.tsx"
import { McpSourceAutonomyFields } from "#client/app/McpSourceAutonomyFields.tsx"
import { Field } from "#client/app/McpSourceFormField.tsx"
import { useProviderCatalog } from "#client/app/useProviderCatalog.ts"
import type { McpSourcesSectionHandlers } from "#client/app/McpSourcesSection.tsx"

const MODE_OPTIONS: SegmentedOption<McpSourceMode>[] = (["subscribe", "poll"] as const).map((mode) => ({
  value: mode,
  label: mcpSourceModeLabel(mode),
}))

function serverOptions(servers: readonly McpServerConfig[], selectedId: string): SearchableOption[] {
  const usable = servers.filter((server) => server.transport !== "ws" && (server.enabled || server.id === selectedId))
  const network = usable.filter((server) => server.transport !== "stdio")
  const local = usable.filter((server) => server.transport === "stdio")
  return [...network, ...local].map((server) => ({ value: server.id, label: server.name, hint: server.transport }))
}

function SubscribeFields({ draft, onChange }: { draft: McpSourceDraft; onChange: (patch: Partial<McpSourceDraft>) => void }) {
  return (
    <div className="space-y-4">
      <Field id="mcp-source-uris" label="Resource URIs" hint="One URI per line. Kanna subscribes to each and reads it whenever the server says it changed.">
        <Textarea
          id="mcp-source-uris"
          rows={3}
          className="font-mono"
          value={draft.resourceUris}
          onChange={(event) => onChange({ resourceUris: event.target.value })}
        />
      </Field>
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <Field id="mcp-source-sub-items-path" label="Items path" hint="Optional. Where the array of messages sits in the resource. Leave empty to deliver the whole resource as one message.">
          <Input id="mcp-source-sub-items-path" className="font-mono" value={draft.subscribeItemsPath} onChange={(event) => onChange({ subscribeItemsPath: event.target.value })} />
        </Field>
        <Field id="mcp-source-sub-item-key" label="Item key path" hint="Optional. A field that is unique per message. Leave empty to hash the whole item.">
          <Input id="mcp-source-sub-item-key" className="font-mono" value={draft.subscribeItemKeyPath} onChange={(event) => onChange({ subscribeItemKeyPath: event.target.value })} />
        </Field>
        <Field id="mcp-source-resync" label="Resync every (seconds)" hint={`Optional. Re-reads the resources on a timer to catch missed notifications. ${mcpSourceIntervalHint()}`}>
          <Input id="mcp-source-resync" inputMode="numeric" className="tabular-nums" value={draft.resyncSeconds} onChange={(event) => onChange({ resyncSeconds: event.target.value })} />
        </Field>
      </div>
    </div>
  )
}

function PollFields({ draft, onChange }: { draft: McpSourceDraft; onChange: (patch: Partial<McpSourceDraft>) => void }) {
  return (
    <div className="space-y-4">
      <Field id="mcp-source-tool" label="List tool" hint="The tool Kanna calls on every poll.">
        <Input id="mcp-source-tool" className="font-mono" value={draft.tool} onChange={(event) => onChange({ tool: event.target.value })} />
      </Field>
      <Field id="mcp-source-args" label="Arguments" hint="A JSON object sent with every call. The cursor is added under the cursor argument.">
        <Textarea id="mcp-source-args" rows={3} className="font-mono" value={draft.argsText} onChange={(event) => onChange({ argsText: event.target.value })} />
      </Field>
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <Field id="mcp-source-cursor-arg" label="Cursor argument">
          <Input id="mcp-source-cursor-arg" className="font-mono" value={draft.cursorArg} onChange={(event) => onChange({ cursorArg: event.target.value })} />
        </Field>
        <Field id="mcp-source-cursor-path" label="Cursor path" hint="Where the next cursor sits in the result.">
          <Input id="mcp-source-cursor-path" className="font-mono" value={draft.cursorPath} onChange={(event) => onChange({ cursorPath: event.target.value })} />
        </Field>
        <Field id="mcp-source-items-path" label="Items path" hint="Where the array of messages sits in the result.">
          <Input id="mcp-source-items-path" className="font-mono" value={draft.itemsPath} onChange={(event) => onChange({ itemsPath: event.target.value })} />
        </Field>
        <Field id="mcp-source-item-key" label="Item key path" hint="A field that is unique per message. Leave empty to hash the whole item.">
          <Input id="mcp-source-item-key" className="font-mono" value={draft.itemKeyPath} onChange={(event) => onChange({ itemKeyPath: event.target.value })} />
        </Field>
        <Field id="mcp-source-interval" label="Interval (seconds)" hint={mcpSourceIntervalHint()}>
          <Input id="mcp-source-interval" inputMode="numeric" className="tabular-nums" value={draft.intervalSeconds} onChange={(event) => onChange({ intervalSeconds: event.target.value })} />
        </Field>
      </div>
    </div>
  )
}

function ReplyFields({ draft, onChange }: { draft: McpSourceDraft; onChange: (patch: Partial<McpSourceDraft>) => void }) {
  const argsError = useMemo(() => {
    if (draft.replyTool.trim().length === 0) return null
    const parsed = parseMcpReplyArgs(draft.replyArgsText)
    return "error" in parsed ? parsed.error : null
  }, [draft.replyArgsText, draft.replyTool])
  return (
    <section aria-label="Reply tool" className="space-y-4">
      <div className="space-y-1">
        <h3 className="text-sm font-medium text-foreground">Reply tool</h3>
        <p className="text-xs text-muted-foreground">
          Optional. When set, Send in the Inbox calls this tool on the server itself, with no agent, in every handler mode. Leave the tool name empty to reply through the handler session instead.
        </p>
      </div>
      <Field id="mcp-source-reply-tool" label="Tool name">
        <Input id="mcp-source-reply-tool" className="font-mono" value={draft.replyTool} onChange={(event) => onChange({ replyTool: event.target.value })} />
      </Field>
      <Field
        id="mcp-source-reply-args"
        label="Arguments"
        hint={<>
          A JSON object. Use <code className="font-mono">{"{{message.<field>}}"}</code> for a field of the latest message and <code className="font-mono">{"{{reply.text}}"}</code> for your reply. A value that is exactly one placeholder keeps its type. Turn a value into another with <code className="font-mono">{'{"from": "message.threadType", "map": {"dm": 0, "group": 1}}'}</code>; add <code className="font-mono">default</code> for unmatched values.
        </>}
      >
        <Textarea id="mcp-source-reply-args" rows={6} className="font-mono" value={draft.replyArgsText} onChange={(event) => onChange({ replyArgsText: event.target.value })} />
      </Field>
      {argsError ? <p className="text-xs text-destructive-text">{argsError}</p> : null}
      <Field id="mcp-source-reply-result-id" label="Result id path" hint="Optional. Where the sent message's id sits in the tool result, so Kanna does not ingest its own message when it comes back.">
        <Input id="mcp-source-reply-result-id" className="font-mono" value={draft.replyResultIdPath} onChange={(event) => onChange({ replyResultIdPath: event.target.value })} />
      </Field>
    </section>
  )
}

function PresetButton({ presetId, onApply }: { presetId: McpSourcePresetId; onApply: (presetId: McpSourcePresetId) => void }) {
  const handleClick = useCallback(() => onApply(presetId), [onApply, presetId])
  return <Button variant="secondary" size="sm" onClick={handleClick}>{MCP_SOURCE_PRESETS[presetId].label} preset</Button>
}

interface FormProps {
  editing: McpSource | null
  servers: readonly McpServerConfig[]
  sidebarData: SidebarData
  handlers: McpSourcesSectionHandlers
}

export function McpSourceForm({ editing, servers, sidebarData, handlers }: FormProps) {
  const catalog = useProviderCatalog()
  const draft = useMcpSourcesSectionStore((state) => state.draft)
  const error = useMcpSourcesSectionStore((state) => state.error)
  const patchDraft = useMcpSourcesSectionStore((state) => state.patchDraft)
  const applyPreset = useMcpSourcesSectionStore((state) => state.applyPreset)
  const closeEditor = useMcpSourcesSectionStore((state) => state.closeEditor)
  const setError = useMcpSourcesSectionStore((state) => state.setError)
  const saveKey = pendingActionKey("mcpSources.save", editing?.id ?? "new")
  const saving = usePendingAction(saveKey)
  const targets = useMemo(() => listInboundTargets(sidebarData), [sidebarData])
  const modelOptions = useMemo(() => listInboundModelOptions(catalog), [catalog])
  const options = useMemo(() => serverOptions(servers, draft.serverId), [servers, draft.serverId])
  const result = useMemo(() => mcpSourceInputFromDraft(draft), [draft])
  const startsTurn = draft.handlerMode !== "notify"

  const handleNameChange = useCallback((event: ChangeEvent<HTMLInputElement>) => patchDraft({ name: event.target.value }), [patchDraft])
  const handleSave = useCallback(() => {
    if (!result.ok) return
    runPendingAction(saveKey, () => surfaceErrorIn(setError, async () => {
      if (editing) await handlers.onUpdate(editing.id, mcpSourcePatchFromInput(result.input))
      else await handlers.onCreate(result.input)
      closeEditor()
    }))
  }, [closeEditor, editing, handlers, result, saveKey, setError])

  return (
    <div className="flex flex-col gap-5 px-6 py-6">
      <div className="flex items-start justify-between gap-4">
        <h2 className="text-base font-medium">{editing ? "Edit MCP source" : "Add MCP source"}</h2>
        <div className="flex flex-wrap justify-end gap-2">
          {MCP_SOURCE_PRESET_IDS.map((presetId) => <PresetButton key={presetId} presetId={presetId} onApply={applyPreset} />)}
        </div>
      </div>

      <Field id="mcp-source-name" label="Name">
        <Input id="mcp-source-name" value={draft.name} onChange={handleNameChange} placeholder="Zalo" autoFocus />
      </Field>

      <Field
        id="mcp-source-server"
        label="MCP server"
        hint="A stdio server started here is a separate process from the one your sessions use — prefer http or sse."
      >
        <SearchableSelect
          id="mcp-source-server"
          value={draft.serverId}
          options={options}
          placeholder="Choose an MCP server"
          searchPlaceholder="Search servers..."
          emptyMessage="Add an MCP server first"
          onValueChange={(serverId) => patchDraft({ serverId })}
        />
      </Field>

      <div className="space-y-1.5">
        <span className="block text-sm font-medium text-foreground">How messages arrive</span>
        <SegmentedControl value={draft.mode} onValueChange={(mode) => patchDraft({ mode })} options={MODE_OPTIONS} size="sm" />
        <p className="text-xs text-muted-foreground">{mcpSourceModeConsequence(draft.mode)}</p>
      </div>

      {draft.mode === "subscribe" ? <SubscribeFields draft={draft} onChange={patchDraft} /> : <PollFields draft={draft} onChange={patchDraft} />}

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <Field id="mcp-source-thread-key" label="Thread key path" hint="Messages with the same value share one Inbox thread.">
          <Input id="mcp-source-thread-key" className="font-mono" value={draft.threadKeyPath} onChange={(event) => patchDraft({ threadKeyPath: event.target.value })} />
        </Field>
        <Field id="mcp-source-sender" label="Sender path" hint="Shown as the sender of the thread.">
          <Input id="mcp-source-sender" className="font-mono" value={draft.senderPath} onChange={(event) => patchDraft({ senderPath: event.target.value })} />
        </Field>
        <Field id="mcp-source-text" label="Text path" hint="Optional. The field holding the message text, shown as the Inbox preview. Leave empty to show the raw item.">
          <Input id="mcp-source-text" className="font-mono" value={draft.textPath} onChange={(event) => patchDraft({ textPath: event.target.value })} />
        </Field>
      </div>

      <InboundHandlerFields
        idPrefix="mcp-source"
        mode={draft.handlerMode}
        chatId={draft.chatId}
        projectId={draft.projectId}
        modelValue={draft.modelValue}
        targets={targets}
        modelOptions={modelOptions}
        modelHint="The model the turn started by each message runs with."
        startsTurn={startsTurn}
        onModeChange={(handlerMode) => patchDraft({ handlerMode })}
        onChatChange={(chatId) => patchDraft({ chatId })}
        onProjectChange={(projectId) => patchDraft({ projectId })}
        onModelChange={(modelValue) => patchDraft({ modelValue })}
      />

      <Field id="mcp-source-template" label="Instruction template" hint={<>Insert fields from the message with <code className="font-mono">{"{{senderName}}"}</code>. The message is appended as untrusted data.</>}>
        <Textarea id="mcp-source-template" rows={4} value={draft.template} onChange={(event) => patchDraft({ template: event.target.value })} />
      </Field>

      <ReplyFields draft={draft} onChange={patchDraft} />

      <McpSourceAutonomyFields draft={draft} onChange={patchDraft} />

      <Field id="mcp-source-reply-hint" label="Reply hint" hint="Used only when there is no reply tool: tells the agent how to send a reply through the server's tools when you answer from the Inbox.">
        <Textarea id="mcp-source-reply-hint" rows={3} value={draft.replyHint} onChange={(event) => patchDraft({ replyHint: event.target.value })} />
      </Field>

      <label className="flex cursor-pointer items-center gap-3 text-sm">
        <input
          type="checkbox"
          checked={draft.pushEnabled}
          onChange={(event) => patchDraft({ pushEnabled: event.target.checked })}
          className="h-4 w-4 shrink-0 rounded border-border accent-foreground"
        />
        Send a push notification for new messages
      </label>

      <label className="flex cursor-pointer items-start gap-3 text-sm">
        <input
          type="checkbox"
          checked={draft.pushPreview}
          disabled={!draft.pushEnabled}
          onChange={(event) => patchDraft({ pushPreview: event.target.checked })}
          className="mt-0.5 h-4 w-4 shrink-0 rounded border-border accent-foreground"
        />
        <span>
          Show a preview of the message in the notification
          <span className="block text-xs text-muted-foreground">Off by default. The preview passes through your push service and appears on your lock screen.</span>
        </span>
      </label>

      {!result.ok && draft.name.length > 0 ? <p className="text-xs text-destructive-text">{result.errors[0]}</p> : null}
      {error ? <p className="text-xs text-destructive-text">{error}</p> : null}

      <div className="flex items-center gap-2">
        <Button onClick={handleSave} pending={saving} disabled={!result.ok}>{editing ? "Save changes" : "Add source"}</Button>
        <Button variant="ghost" onClick={closeEditor} disabled={saving}>Cancel</Button>
      </div>
    </div>
  )
}

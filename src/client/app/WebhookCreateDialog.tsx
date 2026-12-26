import { useCallback, useMemo, type ChangeEvent } from "react"
import type { InboundHandling } from "#shared/inbound/handler.ts"
import type { SidebarData } from "#shared/types.ts"
import type { WebhookInput, WebhookMode, WebhookSummary } from "#shared/webhooks/types.ts"
import { Button } from "#client/components/ui/button.tsx"
import { Dialog, DialogBody, DialogContent, DialogDescription, DialogFooter, DialogTitle } from "#client/components/ui/dialog.tsx"
import { Input } from "#client/components/ui/input.tsx"
import { SegmentedControl, type SegmentedOption } from "#client/components/ui/segmented-control.tsx"
import { Textarea } from "#client/components/ui/textarea.tsx"
import {
  buildWebhookInput,
  buildWebhookPatch,
  validateWebhookDraft,
  webhookDraftStartsTurn,
} from "#client/lib/webhookDraft.ts"
import {
  webhookHandlingConsequence,
  webhookHandlingLabel,
} from "#client/lib/webhookPresentation.ts"
import { listInboundModelOptions, listInboundTargets } from "#client/lib/webhookTargets.ts"
import { pendingActionKey, runPendingAction, usePendingAction } from "#client/stores/pendingActionsStore.ts"
import { useWebhooksStore } from "#client/stores/webhooksStore.ts"
import { useOptionalKannaSocket } from "#client/app/KannaSocketProvider.tsx"
import { useProviderCatalog } from "#client/app/useProviderCatalog.ts"
import { sendCommandWithFeedback } from "#client/lib/commandFeedback.ts"
import { WebhookCreateStore } from "#client/app/WebhookCreateDialog.store.ts"
import { InboundHandlerFields } from "#client/app/InboundHandlerFields.tsx"
import { WebhookGenericFields } from "#client/app/WebhookGenericFields.tsx"

interface Props {
  sidebarData: SidebarData
  onCreate: (input: WebhookInput) => Promise<void>
}

interface FormProps extends Props {
  editing: WebhookSummary | undefined
}

const CREATE_KEY = pendingActionKey("webhooks.create")

const DESCRIPTION = "An outside system POSTs to the webhook url and Kanna reacts."

const HANDLING_OPTIONS: SegmentedOption<InboundHandling>[] = (["triage", "task"] as const).map((handling) => ({
  value: handling,
  label: webhookHandlingLabel(handling),
}))

function WebhookEditorForm({ sidebarData, onCreate, editing }: FormProps) {
  const socket = useOptionalKannaSocket()
  const catalog = useProviderCatalog()
  const submitKey = editing ? pendingActionKey("webhooks.update", editing.id) : CREATE_KEY
  const pending = usePendingAction(submitKey)
  const closeEditor = useWebhooksStore((state) => state.closeEditor)
  const draft = WebhookCreateStore.useScopedStore((state) => state.draft)
  const patchDraft = WebhookCreateStore.useScopedStore((state) => state.patchDraft)
  const targets = useMemo(() => listInboundTargets(sidebarData), [sidebarData])
  const modelOptions = useMemo(() => listInboundModelOptions(catalog), [catalog])
  const startsTurn = webhookDraftStartsTurn(draft)

  const input = useMemo(() => buildWebhookInput(draft), [draft])
  const errors = useMemo(() => validateWebhookDraft(input, catalog), [catalog, input])

  const handleOpenChange = useCallback((open: boolean) => {
    if (!open) closeEditor()
  }, [closeEditor])
  const handleCancel = useCallback(() => closeEditor(), [closeEditor])
  const handleNameChange = useCallback(
    (event: ChangeEvent<HTMLInputElement>) => patchDraft({ name: event.target.value }),
    [patchDraft],
  )
  const handleTemplateChange = useCallback(
    (event: ChangeEvent<HTMLTextAreaElement>) => patchDraft({ template: event.target.value }),
    [patchDraft],
  )
  const handleModeChange = useCallback((value: WebhookMode) => patchDraft({ mode: value }), [patchDraft])
  const handleHandlingChange = useCallback((value: InboundHandling) => patchDraft({ handling: value }), [patchDraft])
  const handleChatChange = useCallback((chatId: string) => patchDraft({ chatId }), [patchDraft])
  const handleProjectChange = useCallback((projectId: string) => patchDraft({ projectId }), [patchDraft])
  const handleModelChange = useCallback((modelValue: string) => patchDraft({ modelValue }), [patchDraft])
  const handleSubmit = useCallback(() => {
    if (errors.length > 0) return
    runPendingAction(submitKey, async () => {
      if (editing) {
        await sendCommandWithFeedback(socket, { type: "webhooks.update", id: editing.id, patch: buildWebhookPatch(input) })
      } else {
        await onCreate(input)
      }
      closeEditor()
    })
  }, [closeEditor, editing, errors.length, input, onCreate, socket, submitKey])

  return (
    <Dialog open onOpenChange={handleOpenChange}>
      <DialogContent size="lg">
        <DialogBody className="space-y-4">
          <DialogTitle>{editing ? "Edit webhook" : "New webhook"}</DialogTitle>
          <DialogDescription>{DESCRIPTION}</DialogDescription>

          <div className="space-y-1.5">
            <label htmlFor="webhook-name" className="text-sm font-medium text-foreground">Name</label>
            <Input
              id="webhook-name"
              value={draft.name}
              onChange={handleNameChange}
              placeholder="GitHub CI failures"
            />
          </div>

          <InboundHandlerFields
            idPrefix="webhook"
            mode={draft.mode}
            chatId={draft.chatId}
            projectId={draft.projectId}
            modelValue={draft.modelValue}
            targets={targets}
            modelOptions={modelOptions}
            modelHint="The model the turn started by this webhook runs with."
            startsTurn={startsTurn}
            beforeModel={
              startsTurn ? (
                <div className="space-y-1.5">
                  <span className="block text-sm font-medium text-foreground">Handling</span>
                  <SegmentedControl value={draft.handling} onValueChange={handleHandlingChange} options={HANDLING_OPTIONS} size="sm" />
                  <p className="text-xs text-muted-foreground">{webhookHandlingConsequence(draft.handling)}</p>
                </div>
              ) : null
            }
            onModeChange={handleModeChange}
            onChatChange={handleChatChange}
            onProjectChange={handleProjectChange}
            onModelChange={handleModelChange}
          />

          <div className="space-y-1.5">
            <label htmlFor="webhook-template" className="text-sm font-medium text-foreground">Instruction template</label>
            <Textarea id="webhook-template" rows={4} value={draft.template} onChange={handleTemplateChange} />
            <p className="text-xs text-muted-foreground">
              Insert fields from the JSON body with <code className="font-mono">{"{{repo.name}}"}</code>. The body is
              appended to the prompt as untrusted data.
            </p>
          </div>

          <WebhookGenericFields />

          {errors.length > 0 && draft.name.length > 0 ? <p className="text-xs text-destructive-text">{errors[0]}</p> : null}
        </DialogBody>
        <DialogFooter>
          <Button variant="ghost" size="sm" onClick={handleCancel}>Cancel</Button>
          <Button size="sm" onClick={handleSubmit} disabled={errors.length > 0} pending={pending}>{editing ? "Save" : "Create"}</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

export function WebhookCreateDialog(props: Props) {
  const editor = useWebhooksStore((state) => state.editor)
  const hooks = useWebhooksStore((state) => state.hooks)
  if (!editor) return null
  const editing = editor.mode === "edit" ? hooks.find((hook) => hook.id === editor.hookId) : undefined
  if (editor.mode === "edit" && !editing) return null
  return (
    <WebhookCreateStore.Provider init={editing}>
      <WebhookEditorForm {...props} editing={editing} />
    </WebhookCreateStore.Provider>
  )
}

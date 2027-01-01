import {
  forwardRef,
  memo,
  useCallback,
  useEffect,
  useImperativeHandle,
  useLayoutEffect,
  useMemo,
  useRef,
  type KeyboardEvent,
} from "react"
import type { SerializedEditorState } from "lexical"
import { ArrowDown } from "lucide-react"
import { WorkspaceIcon } from "#client/components/workspace/WorkspaceIcon.tsx"
import {
  type AgentProvider,
  type ChatAttachment,
  type ModelOptions,
  type ProviderCatalogEntry,
  resolveClaudeContextWindowTokens,
} from "#shared/types.ts"
import { Button } from "#client/components/ui/button.tsx"
import { Spinner } from "#client/components/ui/spinner.tsx"
import { Kbd } from "#client/components/ui/kbd.tsx"
import { cn } from "#client/lib/utils.ts"
import { useIsStandalone } from "#client/hooks/useIsStandalone.ts"
import { UNSAVED_DRAFT_NOTICE, heldSendsOf, useChatInputStore } from "#client/stores/chatInputStore.ts"
import { ChatTabScopedStore } from "#client/stores/chatTabScopedStore.ts"
import { NEW_CHAT_COMPOSER_ID, useChatPreferencesStore } from "#client/stores/chatPreferencesStore.ts"
import { Composer, type ComposerFiles } from "#client/components/chat-ui/Composer.tsx"
import type { ComposerEditorHandle } from "#client/components/chat-ui/ComposerEditorPlugins.tsx"
import { composerProvider, type ComposerPreferences } from "#client/components/chat-ui/ComposerPreferences.tsx"
import { useChatEnvironmentChoice } from "#client/components/chat-ui/EnvironmentPicker.tsx"
import { useComposerArrival } from "#client/components/chat-ui/ComposerArrival.tsx"
import { useComposerUploads } from "#client/components/chat-ui/useComposerUploads.ts"
import { HeldSends } from "#client/components/chat-ui/HeldSends.tsx"
import { TOUCH_HIT_AREA } from "#client/app/ChatPage/detail/cardActions.ts"
import { TRANSCRIPT_COLUMN_CLASS } from "#client/app/ChatPage/transcriptViewport.ts"
import { toSendOptions } from "#client/lib/composerSendOptions.ts"
import type { HarnessProfile } from "#shared/harness-profile.ts"
import type { ChatModelSelection } from "#shared/provider-model-types.ts"
import { useComposerState } from "#client/components/chat-ui/useComposerState.ts"
import type { ModelLock } from "#client/components/chat-ui/ChatPreferenceControls.tsx"
import { ContextWindowMeter } from "#client/components/chat-ui/ContextWindowMeter.tsx"
import { SessionTokenPill } from "#client/components/chat-ui/SessionTokenPill.tsx"
import {
  overrideContextWindowMaxTokens,
  type ContextWindowSnapshot,
  type SessionTotals,
} from "#client/lib/contextWindow.ts"
import { useAppSettingsStore, selectCustomModels } from "#client/stores/appSettingsStore.ts"
import { selectLiveModels, useLiveModelsStore } from "#client/stores/liveModelsStore.ts"
import type { SubmitPayload } from "#client/components/lexical/plugins/index.ts"
import { useInlineUploadsPending } from "#client/components/lexical/plugins/inlineUploadPending.ts"
import { log } from "#shared/log.ts"
import { isCommandOutcomeUnknown, toError } from "#shared/errors.ts"
import { pendingActionKey, runPendingAction, usePendingAction } from "#client/stores/pendingActionsStore.ts"
import type { DomPort } from "#client/ports/domPort.ts"
import type { CommandPort } from "#client/ports/commandPort.ts"
import { domAdapter } from "#client/adapters/dom.adapter.ts"
import { useOptionalKannaSocket } from "#client/app/KannaSocketProvider.tsx"

export function isStopAffordance(canCancel: boolean, hasTextToSend: boolean): boolean {
  return canCancel && !hasTextToSend
}

const CRON_MODEL_LOCK: ModelLock = {
  reason: "Model is locked while a cron job is running — pause or remove the cron job to change it",
}

export interface ChatInputPorts {
  dom?: DomPort
  commands?: CommandPort
}

interface Props {
  onSubmit: (
    value: string,
    options?: {
      provider?: AgentProvider
      model?: string
      modelOptions?: ModelOptions
      planMode?: boolean
      attachments?: ChatAttachment[]
      clientSendId?: string
    },
  ) => Promise<void>
  onLayoutChange?: () => void
  onCancel?: () => void
  disabled: boolean
  canCancel?: boolean
  chatId?: string | null
  projectId?: string | null
  harness?: HarnessProfile
  inputElementRef?: React.Ref<HTMLTextAreaElement>
  autoFocus?: boolean
  activeProvider: AgentProvider | null
  chatModel?: ChatModelSelection | null
  environmentId?: string | null
  availableProviders: ProviderCatalogEntry[]
  contextWindowSnapshot?: ContextWindowSnapshot | null
  sessionTotals?: SessionTotals | null
  previousPrompt?: string | null
  ports?: ChatInputPorts
  hasUnpausedCronJob?: boolean
  onScrollToLatest?: (() => void) | null
}

export interface ChatInputHandle {
  enqueueFiles: (files: File[]) => void
  focus: () => void
}

const ChatInputInner = forwardRef<ChatInputHandle, Props>((
  {
    onSubmit,
    onLayoutChange,
    onCancel,
    disabled,
    canCancel,
    chatId,
    projectId,
    harness,
    inputElementRef: _inputElementRef,
    autoFocus = true,
    activeProvider,
    chatModel = null,
    environmentId = null,
    availableProviders,
    contextWindowSnapshot = null,
    sessionTotals = null,
    previousPrompt = null,
    ports,
    hasUnpausedCronJob = false,
    onScrollToLatest = null,
  },
  forwardedRef,
) => {
  const dom = ports?.dom ?? domAdapter
  const socket = useOptionalKannaSocket()
  const commands = ports?.commands ?? socket
  const getDraft = useChatInputStore((state) => state.getDraft)
  const setDraft = useChatInputStore((state) => state.setDraft)
  const clearDraft = useChatInputStore((state) => state.clearDraft)
  const noteComposerText = useChatInputStore((state) => state.noteComposerText)
  const draftsUnsaved = useChatInputStore((state) => state.draftsUnsaved)
  const holdsHeldSends = useChatInputStore((state) => heldSendsOf(state, chatId ?? NEW_CHAT_COMPOSER_ID).length > 0)
  const initializeComposerForChat = useChatPreferencesStore((state) => state.initializeComposerForChat)
  const followChatModel = useChatPreferencesStore((state) => state.followChatModel)
  const liveModels = useLiveModelsStore(selectLiveModels)

  const composerChatId = chatId ?? NEW_CHAT_COMPOSER_ID
  const placeholder = chatId ? "Ask a follow-up or give feedback…" : "What would you like to work on?"
  const composerArrival = useComposerArrival(chatId ?? null)
  const { composerState, chooseModel } = useComposerState(chatId, harness)
  const isStandalone = useIsStandalone()

  const currentText = ChatTabScopedStore.useScopedStore((state) => state.currentText)
  const setCurrentText = ChatTabScopedStore.useScopedStore((state) => state.setCurrentText)

  const uploads = useComposerUploads({ projectId: projectId ?? null, chatId: chatId ?? null, commands })
  const {
    attachments,
    uploadError,
    enqueue: enqueueFiles,
    remove: removeFile,
    beginSubmit,
  } = uploads

  const bridgeRef = useRef<ComposerEditorHandle | null>(null)

  const providerPrefs = composerState
  const customModels = useAppSettingsStore(selectCustomModels)

  const environment = useChatEnvironmentChoice(commands, chatId ?? null, environmentId)
  const preferences = useMemo<ComposerPreferences>(
    () => ({ state: composerState, availableProviders, chooseModel, modelLock: hasUnpausedCronJob ? CRON_MODEL_LOCK : null, environment }),
    [composerState, availableProviders, chooseModel, hasUnpausedCronJob, environment],
  )
  const showPlanMode = composerProvider(preferences)?.supportsPlanMode ?? false

  const activeContextWindow = useMemo(() => {
    if (providerPrefs.provider !== "claude") {
      return contextWindowSnapshot
    }
    return overrideContextWindowMaxTokens(
      contextWindowSnapshot,
      resolveClaudeContextWindowTokens(providerPrefs.model, providerPrefs.modelOptions.contextWindow, customModels),
    )
  }, [
    contextWindowSnapshot,
    customModels,
    providerPrefs,
  ])

  const inlineUploadsPending = useInlineUploadsPending(composerChatId)
  const hasPendingUploads = inlineUploadsPending || uploads.isUploading
  const noteComposerAttachments = useChatInputStore((state) => state.noteComposerAttachments)
  const files = useMemo<ComposerFiles>(
    () => ({ items: attachments, add: enqueueFiles, remove: removeFile }),
    [attachments, enqueueFiles, removeFile],
  )
  const composerFileCount = attachments.length + (hasPendingUploads ? 1 : 0)
  useEffect(() => {
    noteComposerAttachments(composerChatId, composerFileCount)
    return () => noteComposerAttachments(composerChatId, 0)
  }, [composerChatId, composerFileCount, noteComposerAttachments])
  const submitActionKey = pendingActionKey("chat.send", composerChatId)
  const submitPending = usePendingAction(submitActionKey)
  const cancelPending = usePendingAction(pendingActionKey("chat.cancel", chatId ?? ""))
  const hasTextToSend = currentText.trim().length > 0
  const canSubmit = currentText.trim().length > 0 || uploads.hasUploadedAttachments

  useImperativeHandle(
    forwardedRef,
    () => ({ enqueueFiles, focus: () => bridgeRef.current?.focusEditor() }),
    [enqueueFiles],
  )

  const buildSubmitOptions = useCallback(
    () => toSendOptions(providerPrefs, showPlanMode),
    [providerPrefs, showPlanMode],
  )

  const doSubmit = useCallback(
    async (text: string, pluginAttachments: ChatAttachment[]) => {
      const lexicalState = bridgeRef.current?.readEditorState()
      const submission = beginSubmit()
      const sends = useChatInputStore.getState()
      const sendId = sends.beginSend(composerChatId, { text, lexicalState, attachments: submission.drafts, projectId: projectId ?? null })
      bridgeRef.current?.clearEditor()
      setCurrentText("")

      try {
        await onSubmit(text, { ...buildSubmitOptions(), attachments: [...submission.attachments, ...pluginAttachments], clientSendId: sendId })
        sends.settleSend(composerChatId, sendId, { kind: "sent" })
      } catch (failure) {
        const error = toError(failure)
        log.error("[ChatInput] Submit failed:", error.message)
        sends.settleSend(composerChatId, sendId, isCommandOutcomeUnknown(error) ? { kind: "unknown" } : { kind: "failed", message: error.message })
      }
    },
    [beginSubmit, buildSubmitOptions, composerChatId, onSubmit, projectId, setCurrentText],
  )

  const handlePluginSubmit = useCallback(
    (payload: SubmitPayload) => {
      if (!canSubmit || hasPendingUploads) return
      runPendingAction(submitActionKey, () => doSubmit(payload.text, payload.attachments))
    },
    [canSubmit, hasPendingUploads, doSubmit, submitActionKey],
  )

  const handleManualSubmit = useCallback(() => {
    if (!canSubmit || hasPendingUploads) return
    const payload = bridgeRef.current?.readCurrentPayload() ?? { text: currentText, attachments: [] }
    runPendingAction(submitActionKey, () => doSubmit(payload.text, payload.attachments))
  }, [canSubmit, hasPendingUploads, currentText, doSubmit, submitActionKey])

  function sendOrStop() {
    if (!disabled && hasTextToSend && !hasPendingUploads) {
      handleManualSubmit()
    } else if (canCancel) {
      onCancel?.()
    } else if (!disabled && canSubmit && !hasPendingUploads) {
      handleManualSubmit()
    }
  }

  const handleDraftChange = useCallback(
    (state: SerializedEditorState, text: string) => {
      noteComposerText(composerChatId, text)
      if (chatId) {
        setDraft(chatId, state, text)
      }
    },
    [chatId, composerChatId, noteComposerText, setDraft],
  )

  const restoration = useChatInputStore((state) => state.restorations[composerChatId] ?? 0)
  const shownRestorationRef = useRef(restoration)
  useEffect(() => {
    if (shownRestorationRef.current === restoration) return
    shownRestorationRef.current = restoration
    const draft = getDraft(composerChatId)
    bridgeRef.current?.hydrateFromDraft(draft?.lexicalState ?? null, draft?.text ?? null)
    if (!chatId) clearDraft(composerChatId)
    bridgeRef.current?.focusEditor()
  }, [chatId, clearDraft, composerChatId, getDraft, restoration])

  useEffect(() => {
    initializeComposerForChat(composerChatId, { providerHint: activeProvider })
  }, [composerChatId, initializeComposerForChat, activeProvider])

  useEffect(() => {
    if (chatId && chatModel) followChatModel(chatId, chatModel)
  }, [chatId, chatModel, followChatModel, liveModels, customModels])

  useEffect(() => {
    if (!chatId) {
      bridgeRef.current?.clearEditor()
    } else {
      const draft = getDraft(chatId)
      if (draft) {
        bridgeRef.current?.hydrateFromDraft(draft.lexicalState ?? null, draft.text)
      } else {
        bridgeRef.current?.clearEditor()
      }
    }
    if (autoFocus) bridgeRef.current?.focusEditor()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [chatId])

  useLayoutEffect(() => {
    onLayoutChange?.()
  }, [onLayoutChange, attachments.length, uploadError, currentText])

  useEffect(() => {
    const handleResize = () => {
      onLayoutChange?.()
    }
    return dom.addWindowListener("resize", handleResize)
  }, [dom, onLayoutChange])

  function handleKeyDown(event: KeyboardEvent) {
    if (event.key === "Escape" && canCancel) {
      event.preventDefault()
      onCancel?.()
      return
    }

    if (
      event.key === "ArrowUp" &&
      !event.shiftKey &&
      !event.altKey &&
      !event.ctrlKey &&
      !event.metaKey &&
      currentText.length === 0 &&
      previousPrompt
    ) {
      event.preventDefault()
      bridgeRef.current?.hydrateFromDraft(null, previousPrompt)
      setCurrentText(previousPrompt)
      if (chatId) setDraft(chatId, previousPrompt)
    }
  }

  const stops = isStopAffordance(Boolean(canCancel), hasTextToSend)

  return (
    <div className={cn("pb-4 max-roomy:pb-3", isStandalone && "pb-5 max-roomy:pb-4")}>
      <div className={TRANSCRIPT_COLUMN_CLASS}>
        <Composer
          composerId={composerChatId}
          projectId={projectId ?? null}
          editorRef={bridgeRef}
          label="Session input"
          placeholder={placeholder}
          placeholderHint={previousPrompt ? (
            <span className="hidden shrink-0 items-center gap-1 text-xs md:@md/composer:inline-flex">
              <Kbd>↑</Kbd>
              Edit last message
            </span>
          ) : null}
          editorCorner={onScrollToLatest ? (
            <Button
              type="button"
              variant="none"
              size="none"
              aria-label="Scroll to latest message"
              onPointerDown={(event) => event.preventDefault()}
              onClick={onScrollToLatest}
              className={cn(TOUCH_HIT_AREA, "absolute top-0 right-0 size-9 rounded-full border border-border bg-card text-foreground hover:bg-hover")}
            >
              <ArrowDown aria-hidden className="size-[18px]" />
            </Button>
          ) : null}
          preferences={preferences}
          files={files}
          disabled={disabled}
          submitDisabled={disabled || hasPendingUploads || submitPending}
          onSubmit={handlePluginSubmit}
          onDraftChange={handleDraftChange}
          onKeyDown={handleKeyDown}
          footerStart={(sessionTotals ?? activeContextWindow) ? (
            <div className="flex shrink-0 items-center gap-2 max-md:contents">
              {sessionTotals ? <SessionTokenPill totals={sessionTotals} /> : null}
              {activeContextWindow ? <ContextWindowMeter usage={activeContextWindow} /> : null}
            </div>
          ) : null}
          submitButton={
            <Button
              type="button"
              variant="none"
              size="none"
              onPointerDown={(event) => event.preventDefault()}
              onClick={(event) => {
                sendOrStop()
                if (event.detail === 0) bridgeRef.current?.focusEditor()
              }}
              disabled={disabled || (!canCancel && !canSubmit) || hasPendingUploads}
              pending={submitPending || cancelPending}
              aria-label={stops ? "Stop" : "Send message"}
              className="ml-auto size-9 shrink-0 gap-1.5 px-[9px] py-[7px] leading-[1.45] rounded-full bg-primary text-primary-foreground hover:bg-primary-hover disabled:opacity-50"
            >
              {stops ? <span aria-hidden className="size-3 rounded-[2px] bg-current" /> : <WorkspaceIcon name="send" />}
            </Button>
          }
          decoration={composerArrival.sweep}
          className={composerArrival.className}
          dom={dom}
        />

        {inlineUploadsPending ? (
          <div role="status" className="mt-2 flex items-center gap-1.5 px-1 text-sm text-muted-foreground">
            <Spinner />
            Uploading attachment…
          </div>
        ) : null}

        <HeldSends owner={composerChatId} projectId={projectId ?? null} />

        {draftsUnsaved && (hasTextToSend || attachments.length > 0 || holdsHeldSends) ? (
          <p role="status" className="mt-2 break-words px-1 text-xs text-warning-text">{UNSAVED_DRAFT_NOTICE}</p>
        ) : null}

        {uploadError ? (
          <div className="mt-2 px-1 text-sm text-destructive">
            {uploadError}
          </div>
        ) : null}

      </div>

    </div>
  )
})

export const ChatInput = memo(ChatInputInner)

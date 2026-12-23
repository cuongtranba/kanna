import {
  forwardRef,
  memo,
  useCallback,
  useEffect,
  useImperativeHandle,
  useLayoutEffect,
  useMemo,
  useRef,
  type RefObject,
} from "react"
import type { SerializedEditorState } from "lexical"
import {
  $createParagraphNode,
  $createTextNode,
  $getRoot,
} from "lexical"
import { LexicalComposer } from "@lexical/react/LexicalComposer"
import { LexicalErrorBoundary } from "@lexical/react/LexicalErrorBoundary"
import { RichTextPlugin } from "@lexical/react/LexicalRichTextPlugin"
import { ContentEditable } from "@lexical/react/LexicalContentEditable"
import { HistoryPlugin } from "@lexical/react/LexicalHistoryPlugin"
import { useLexicalComposerContext } from "@lexical/react/LexicalComposerContext"
import { ArrowDown, Bot, Radio } from "lucide-react"
import { WorkspaceIcon } from "#client/components/workspace/WorkspaceIcon.tsx"

import {
  type AgentProvider,
  type ChatAttachment,
  type ClaudeContextWindow,
  type CustomModelEntry,
  type ModelOptions,
  type ProviderCatalogEntry,
  type Subagent,
  normalizeClaudeContextWindow,
  resolveClaudeContextWindowTokens,
} from "#shared/types.ts"
import { Button } from "#client/components/ui/button.tsx"
import { Spinner } from "#client/components/ui/spinner.tsx"
import { Dialog, DialogBody, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "#client/components/ui/dialog.tsx"
import { Kbd } from "#client/components/ui/kbd.tsx"
import { cn } from "#client/lib/utils.ts"
import { useIsStandalone } from "#client/hooks/useIsStandalone.ts"
import { UNSAVED_DRAFT_NOTICE, heldSendsOf, useChatInputStore } from "#client/stores/chatInputStore.ts"
import {
  ChatTabScopedStore,
  type ComposerAttachment as StoreComposerAttachment,
} from "#client/stores/chatTabScopedStore.ts"
import {
  NEW_CHAT_COMPOSER_ID,
  type ComposerState,
  useChatPreferencesStore,
  withComposerReasoningEffort,
} from "#client/stores/chatPreferencesStore.ts"
import { useComposerArrival } from "#client/components/chat-ui/ComposerArrival.tsx"
import { useComposerUploads } from "#client/components/chat-ui/useComposerUploads.ts"
import { HeldSends } from "#client/components/chat-ui/HeldSends.tsx"
import { CHAT_INPUT_ATTRIBUTE } from "#client/app/chatFocusPolicy.ts"
import { TOUCH_HIT_AREA } from "#client/app/ChatPage/detail/cardActions.ts"
import { TRANSCRIPT_COLUMN_CLASS } from "#client/app/ChatPage/transcriptViewport.ts"
import { toSendOptions } from "#client/lib/composerSendOptions.ts"
import type { HarnessProfile } from "#shared/harness-profile.ts"
import { useComposerState } from "#client/components/chat-ui/useComposerState.ts"
import { ChatPreferenceControls, PROVIDER_ICON_NAME, ProviderLabel, type ModelLock } from "#client/components/chat-ui/ChatPreferenceControls.tsx"
import { ContextWindowMeter } from "#client/components/chat-ui/ContextWindowMeter.tsx"
import { SessionTokenPill } from "#client/components/chat-ui/SessionTokenPill.tsx"
import { ComposerAttachmentStrip } from "#client/components/chat-ui/ComposerAttachmentStrip.tsx"
import { FilePreviewSheet } from "#client/components/messages/file-preview/FilePreviewSheet.tsx"
import { toPreviewSourceFromAttachment } from "#client/components/messages/file-preview/types.ts"
import { classifyAttachmentPreview } from "#client/components/messages/attachmentPreview.ts"
import {
  overrideContextWindowMaxTokens,
  type ContextWindowSnapshot,
  type SessionTotals,
} from "#client/lib/contextWindow.ts"
import { useAppSettingsStore, selectCustomBeacons, selectCustomModels, selectTextSnippets } from "#client/stores/appSettingsStore.ts"
import { createAgentMentionRegex } from "#shared/mention-pattern.ts"

import { buildKannaEditorConfig } from "#client/components/lexical/config.ts"
import { KANNA_COMPOSER_NODES } from "#client/components/lexical/nodes/index.ts"
import {
  MentionTypeaheadPlugin,
  SlashCommandTypeaheadPlugin,
  PasteImagePlugin,
  DropAttachmentPlugin,
  SubmitPlugin,
  DraftPersistencePlugin,
  SnippetExpandPlugin,
  type SubmitPayload,
} from "#client/components/lexical/plugins/index.ts"
import { useInlineUploadsPending } from "#client/components/lexical/plugins/inlineUploadPending.ts"
import { serializeEditorToWire } from "#client/components/lexical/serialize/editorToWireString.ts"
import { log } from "#shared/log.ts"
import { isCommandOutcomeUnknown, toError } from "#shared/errors.ts"
import { beaconMentionChips } from "#client/lib/beaconMentionChips.ts"
import { pendingActionKey, runPendingAction, usePendingAction } from "#client/stores/pendingActionsStore.ts"
import type { DomPort } from "#client/ports/domPort.ts"
import type { CommandPort } from "#client/ports/commandPort.ts"
import { domAdapter } from "#client/adapters/dom.adapter.ts"
import { useOptionalKannaSocket } from "#client/app/KannaSocketProvider.tsx"


export function isStopAffordance(canCancel: boolean, hasTextToSend: boolean): boolean {
  return canCancel && !hasTextToSend
}

const EMPTY_SUBAGENTS: Subagent[] = []
const FOOTER_CONTROLS_CLASS = "flex-wrap justify-end md:justify-end"
const CRON_MODEL_LOCK: ModelLock = {
  reason: "Model is locked while a cron job is running — pause or remove the cron job to change it",
}


type ComposerAttachment = StoreComposerAttachment


type MentionChip =
  | { kind: "ok"; family: "agent" | "beacon"; label: string; id: string }
  | { kind: "missing"; family: "agent" | "beacon"; label: string }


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


function withNormalizedContextWindow(
  state: ComposerState,
  model: string,
  customModels?: readonly CustomModelEntry[],
): ComposerState {
  if (state.provider !== "claude") return { ...state, model }
  return {
    ...state,
    model,
    modelOptions: {
      ...state.modelOptions,
      contextWindow: normalizeClaudeContextWindow(model, state.modelOptions.contextWindow, customModels),
    },
  }
}

interface LexicalEditorBridgeHandle {
  clearEditor: () => void
  readEditorState: () => SerializedEditorState
  hydrateFromDraft: (lexicalState: SerializedEditorState | null, text: string | null) => void
  readCurrentPayload: () => SubmitPayload
  focusEditor: () => void
}

function LexicalEditorBridgePlugin({
  bridgeRef,
}: {
  bridgeRef: RefObject<LexicalEditorBridgeHandle | null>
}): null {
  const [editor] = useLexicalComposerContext()

  useEffect(() => {
    bridgeRef.current = {
      clearEditor: () => {
        editor.update(() => {
          const root = $getRoot()
          root.clear()
          root.append($createParagraphNode())
        })
      },

      hydrateFromDraft: (lexicalState: SerializedEditorState | null, text: string | null) => {
        if (lexicalState) {
          try {
            const parsed = editor.parseEditorState(lexicalState)
            editor.setEditorState(parsed)
            return
          } catch (error) {
            log.error("[ChatInput] Draft restore failed, falling back to plain text:", String(error))
          }
        }
        if (text) {
          editor.update(() => {
            const root = $getRoot()
            root.clear()
            const para = $createParagraphNode()
            para.append($createTextNode(text))
            root.append(para)
          })
        } else {
          editor.update(() => {
            const root = $getRoot()
            root.clear()
            root.append($createParagraphNode())
          })
        }
      },

      readCurrentPayload: () => serializeEditorToWire(editor),

      readEditorState: () => editor.getEditorState().toJSON(),

      focusEditor: () => {
        editor.focus()
      },
    }

    return () => {
      bridgeRef.current = null
    }
  }, [editor, bridgeRef])

  return null
}


function EditorEditabilityPlugin({ isDisabled }: { isDisabled: boolean }): null {
  const [editor] = useLexicalComposerContext()

  useEffect(() => {
    editor.setEditable(!isDisabled)
  }, [editor, isDisabled])

  return null
}


function EditorTextTracker({
  onTextChange,
}: {
  onTextChange: (text: string) => void
}): null {
  const [editor] = useLexicalComposerContext()

  useEffect(() => {
    const initial = serializeEditorToWire(editor)
    onTextChange(initial.text)

    return editor.registerUpdateListener(() => {
      const payload = serializeEditorToWire(editor)
      onTextChange(payload.text)
    })
  }, [editor, onTextChange])

  return null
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
  const {
    initializeComposerForChat,
    setChatComposerPlanMode,
    resetChatComposerFromProvider,
  } = useChatPreferencesStore()

  const composerChatId = chatId ?? NEW_CHAT_COMPOSER_ID
  const placeholder = chatId ? "Ask a follow-up or give feedback…" : "What would you like to work on?"
  const composerArrival = useComposerArrival(chatId ?? null)
  const { composerState, chooseModel } = useComposerState(chatId, harness)
  const isStandalone = useIsStandalone()

  const currentText = ChatTabScopedStore.useScopedStore((state) => state.currentText)
  const setCurrentText = ChatTabScopedStore.useScopedStore((state) => state.setCurrentText)
  const chatSettingsOpen = ChatTabScopedStore.useScopedStore((state) => state.chatSettingsOpen)
  const setChatSettingsOpen = ChatTabScopedStore.useScopedStore((state) => state.setChatSettingsOpen)

  const uploads = useComposerUploads({ projectId: projectId ?? null, chatId: chatId ?? null, commands })
  const {
    attachments,
    uploadError,
    setUploadError,
    selectedAttachment,
    selectAttachment,
    enqueue: enqueueFiles,
    beginSubmit,
  } = uploads
  const chatSettingsTriggerRef = useRef<HTMLButtonElement>(null)

  const bridgeRef = useRef<LexicalEditorBridgeHandle | null>(null)

  const providerPrefs = composerState
  const selectedProvider = composerState.provider
  const customModels = useAppSettingsStore(selectCustomModels)
  const textSnippets = useAppSettingsStore(selectTextSnippets)

  const fileInputRef = useRef<HTMLInputElement>(null)

  const providerConfig =
    availableProviders.find((provider) => provider.id === selectedProvider) ?? availableProviders[0]
  const showPlanMode = providerConfig?.supportsPlanMode ?? false

  const activeContextWindow = useMemo(() => {
    if (providerPrefs.provider !== "claude") {
      return contextWindowSnapshot
    }
    const { modelOptions: claudeModelOptions } = providerPrefs
    const stagedMaxTokens = resolveClaudeContextWindowTokens(
      normalizeClaudeContextWindow(providerPrefs.model, claudeModelOptions.contextWindow, customModels),
    )
    return overrideContextWindowMaxTokens(contextWindowSnapshot, stagedMaxTokens)
  }, [
    contextWindowSnapshot,
    customModels,
    providerPrefs,
  ])

  const inlineUploadsPending = useInlineUploadsPending(composerChatId)
  const hasPendingUploads = inlineUploadsPending || uploads.isUploading
  const noteComposerAttachments = useChatInputStore((state) => state.noteComposerAttachments)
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
  const subagentsForChips = useAppSettingsStore(
    (state) => state.settings?.subagents ?? EMPTY_SUBAGENTS,
  )
  const beaconsForChips = useAppSettingsStore(selectCustomBeacons)
  const mentionChips = useMemo<MentionChip[]>(() => {
    const byNameLower = new Map(
      subagentsForChips.map((subagent) => [subagent.name.toLowerCase(), subagent]),
    )
    const matches = [...currentText.matchAll(createAgentMentionRegex())]
    const chips: MentionChip[] = []
    for (const match of matches) {
      const name = match[2]
      if (!name) continue
      const hit = byNameLower.get(name.toLowerCase())
      chips.push(
        hit
          ? { kind: "ok", family: "agent", label: hit.name, id: hit.id }
          : { kind: "missing", family: "agent", label: name },
      )
    }
    for (const chip of beaconMentionChips(currentText, beaconsForChips)) {
      chips.push({ ...chip, family: "beacon" })
    }
    return chips
  }, [currentText, subagentsForChips, beaconsForChips])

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

  function updateComposerState(transform: (state: ComposerState) => ComposerState) {
    useChatPreferencesStore.getState().setComposerState(composerChatId, transform(providerPrefs))
  }

  function setReasoningEffort(reasoningEffort: string) {
    updateComposerState((state) => withComposerReasoningEffort(state, reasoningEffort))
  }

  function setClaudeContextWindow(contextWindow: ClaudeContextWindow) {
    updateComposerState((state) =>
      state.provider !== "claude"
        ? state
        : withNormalizedContextWindow(
            { ...state, modelOptions: { ...state.modelOptions, contextWindow } },
            state.model,
            customModels,
          ),
    )
  }

  function setEffectivePlanMode(planMode: boolean) {
    setChatComposerPlanMode(composerChatId, planMode)
  }

  function toggleEffectivePlanMode() {
    setEffectivePlanMode(!providerPrefs.planMode)
  }

  function handleAttachmentPreview(attachment: ComposerAttachment) {
    const target = classifyAttachmentPreview(attachment)
    if (target.openInNewTab) {
      dom.openWindow(
        new URL(attachment.contentUrl, dom.getOrigin()).toString(),
        "_blank",
        "noopener,noreferrer",
      )
      return
    }
    selectAttachment(attachment.id)
  }

  function handleKeyDown(event: React.KeyboardEvent) {
    if (event.nativeEvent.isComposing) return

    if (event.key === "Tab" && event.shiftKey && showPlanMode) {
      event.preventDefault()
      toggleEffectivePlanMode()
      return
    }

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

  const handleUploadError = useCallback((msg: string) => {
    setUploadError(msg)
  }, [setUploadError])

  const editorConfig = useMemo(
    () =>
      buildKannaEditorConfig({
        namespace: `kanna-composer-${composerChatId}`,
        nodes: [...KANNA_COMPOSER_NODES],
        editable: !disabled,
      }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [composerChatId],
  )

  function renderPreferenceControls(className: string) {
    return (
      <ChatPreferenceControls
        availableProviders={availableProviders}
        selectedProvider={selectedProvider}
        model={providerPrefs.model}
        modelOptions={providerPrefs.modelOptions}
        onProviderChange={(provider) => resetChatComposerFromProvider(composerChatId, provider)}
        onModelChange={(_, model) => chooseModel(model)}
        modelLock={hasUnpausedCronJob ? CRON_MODEL_LOCK : null}
        onModelOptionChange={(change) => {
          switch (change.type) {
            case "claudeReasoningEffort":
            case "codexReasoningEffort":
            case "antigravityReasoningEffort":
              setReasoningEffort(change.effort)
              break
            case "contextWindow":
              setClaudeContextWindow(change.contextWindow)
              break
            case "fastMode":
              updateComposerState((state) => state.provider === "codex"
                ? { ...state, modelOptions: { ...state.modelOptions, fastMode: change.fastMode } }
                : state)
              break
          }
        }}
        planMode={providerPrefs.planMode}
        onPlanModeChange={setEffectivePlanMode}
        includePlanMode={showPlanMode}
        className={className}
      />
    )
  }

  return (
    <div className={cn("pb-9", isStandalone && "pb-5 max-roomy:pb-4")}>
      <div className={TRANSCRIPT_COLUMN_CLASS}>
        <div
          className={cn("@container/composer relative rounded-[20px] border border-compose-border bg-background p-[14px] shadow-compose transition-colors focus-within:border-compose-focus has-[[role=textbox]:focus-visible]:outline-2 has-[[role=textbox]:focus-visible]:outline-brand max-roomy:p-2.5 dark:bg-card", composerArrival.className)}
          onKeyDown={handleKeyDown}
        >
          {composerArrival.sweep}
          {mentionChips.length > 0 ? (
            <div className="mb-[5px] flex flex-wrap gap-1">
              {mentionChips.map((chip, i) => (
                <span
                  key={`${chip.family}:${chip.kind}:${chip.label}:${i}`}
                  className={cn(
                    "inline-flex items-center gap-1 rounded-[9px] px-2 py-1 text-xs",
                    chip.kind === "ok"
                      ? "bg-brand-tint text-brand"
                      : "bg-destructive/15 text-destructive",
                  )}
                >
                  {chip.family === "beacon" ? <Radio aria-hidden className="h-3 w-3" /> : <Bot aria-hidden className="h-3 w-3" />}
                  {chip.family}/{chip.label}
                  {chip.kind === "missing" && (
                    <span className="ml-1 font-medium">unknown</span>
                  )}
                </span>
              ))}
            </div>
          ) : null}
          <ComposerAttachmentStrip attachments={attachments} onPreview={handleAttachmentPreview} onRemove={uploads.remove} />
          <input
            ref={fileInputRef}
            type="file"
            multiple
            disabled={disabled}
            tabIndex={-1}
            aria-hidden="true"
            className="sr-only"
            onChange={(event) => {
              const files = [...(event.target.files ?? [])]
              if (files.length > 0) {
                enqueueFiles(files)
              }
              event.target.value = ""
            }}
          />

          <LexicalComposer initialConfig={editorConfig}>
            <div
              {...{ [CHAT_INPUT_ATTRIBUTE]: "" }}
              className="relative mb-[5.3px] min-w-0"
            >
              <RichTextPlugin
                contentEditable={
                  <ContentEditable
                    placeholder={
                      <div className={cn("pointer-events-none absolute top-[5px] left-1.5 flex items-center gap-2 text-16 text-placeholder select-none", onScrollToLatest ? "right-11" : "right-1.5")}>
                        <span className="min-w-0 truncate">{placeholder}</span>
                        {previousPrompt ? (
                          <span className="hidden shrink-0 items-center gap-1 text-xs md:@md/composer:inline-flex">
                            <Kbd>↑</Kbd>
                            Edit last message
                          </span>
                        ) : null}
                      </div>
                    }
                    className={cn("min-h-[69px] max-h-[200px] w-full overflow-auto border-0 bg-transparent px-1.5 py-[5px] text-16 leading-[1.45] shadow-none outline-none focus:outline-none focus-visible:outline-none focus-visible:ring-0", onScrollToLatest && "pr-11")}
                    aria-label="Chat input"
                    aria-placeholder={placeholder}
                    aria-multiline="true"
                    role="textbox"
                  />
                }
                ErrorBoundary={LexicalErrorBoundary}
              />
              {onScrollToLatest ? (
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
              <HistoryPlugin />
              <MentionTypeaheadPlugin projectId={projectId ?? null} />
              <SlashCommandTypeaheadPlugin projectId={projectId ?? null} provider={selectedProvider} />
              <PasteImagePlugin projectId={projectId ?? null} uploadOwnerId={composerChatId} onUploadError={handleUploadError} />
              <DropAttachmentPlugin projectId={projectId ?? null} uploadOwnerId={composerChatId} onUploadError={handleUploadError} />
              <SnippetExpandPlugin snippets={textSnippets} />
              <SubmitPlugin onSubmit={handlePluginSubmit} disabled={disabled || hasPendingUploads || submitPending} />
              <DraftPersistencePlugin onChange={handleDraftChange} />
              <LexicalEditorBridgePlugin bridgeRef={bridgeRef} />
              <EditorEditabilityPlugin isDisabled={disabled} />
              <EditorTextTracker onTextChange={setCurrentText} />
            </div>
          </LexicalComposer>

          <div className="flex items-center gap-[5px] max-md:flex-wrap max-roomy:gap-0.5">
            <Button
              type="button"
              variant="none"
              size="none"
              aria-label="Add attachment"
              disabled={disabled}
              onPointerDown={(event) => event.preventDefault()}
              onClick={() => fileInputRef.current?.click()}
              className="h-8 w-9 shrink-0 gap-1.5 rounded-[9px] bg-secondary px-[9px] py-[7px] leading-[1.45] text-footer-text hover:bg-hover disabled:opacity-50"
            >
              <WorkspaceIcon name="plus" />
            </Button>
            {(sessionTotals ?? activeContextWindow) ? (
              <div className="flex shrink-0 items-center gap-2 max-md:contents">
                {sessionTotals ? <SessionTokenPill totals={sessionTotals} /> : null}
                {activeContextWindow ? <ContextWindowMeter usage={activeContextWindow} /> : null}
              </div>
            ) : null}
            <div className="min-w-0 flex-1 @max-xl/composer:flex @max-xl/composer:justify-end">
              <div className="hidden @xl/composer:block">{renderPreferenceControls(FOOTER_CONTROLS_CLASS)}</div>
              <Dialog open={chatSettingsOpen} onOpenChange={setChatSettingsOpen}>
                <Button
                  ref={chatSettingsTriggerRef}
                  variant="none"
                  size="none"
                  className={cn(TOUCH_HIT_AREA, "min-w-0 gap-1.5 rounded-[9px] bg-secondary px-[9px] py-[7px] text-sm leading-[1.45] font-normal text-footer-text hover:bg-hover @xl/composer:hidden max-roomy:px-1.5 max-roomy:py-1.5 max-roomy:text-13")}
                  onClick={() => setChatSettingsOpen(true)}
                  aria-haspopup="dialog"
                >
                  <span className="flex shrink-0 text-claude"><WorkspaceIcon name={PROVIDER_ICON_NAME[providerConfig?.id ?? selectedProvider]} className="max-roomy:hidden" /></span>
                  <ProviderLabel current={providerConfig?.label ?? selectedProvider} labels={availableProviders.map((provider) => provider.label)} chevron />
                  <span className="sr-only">, chat settings</span>
                </Button>
                <DialogContent
                  size="sm"
                  onCloseAutoFocus={(event) => {
                    event.preventDefault()
                    chatSettingsTriggerRef.current?.focus({ preventScroll: true })
                  }}
                >
                  <DialogHeader>
                    <DialogTitle>Chat settings</DialogTitle>
                    <DialogDescription>Choose the provider, model, reasoning, context, and permission mode for this chat.</DialogDescription>
                  </DialogHeader>
                  <DialogBody>{renderPreferenceControls("flex-wrap justify-start gap-2")}</DialogBody>
                </DialogContent>
              </Dialog>
            </div>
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
              aria-label={isStopAffordance(Boolean(canCancel), hasTextToSend) ? "Stop" : "Send message"}
              className="ml-auto size-9 shrink-0 gap-1.5 px-[9px] py-[7px] leading-[1.45] rounded-full bg-primary text-primary-foreground hover:bg-primary-hover disabled:opacity-50"
            >
              {isStopAffordance(Boolean(canCancel), hasTextToSend) ? (
                <span aria-hidden className="size-3 rounded-[2px] bg-current" />
              ) : (
                <WorkspaceIcon name="send" />
              )}
            </Button>
          </div>
        </div>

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

      <FilePreviewSheet
        source={
          selectedAttachment
            ? toPreviewSourceFromAttachment(selectedAttachment, "user_attachment")
            : null
        }
        open={selectedAttachment !== null}
        onOpenChange={(open) => !open && selectAttachment(null)}
      />
    </div>
  )
})

export const ChatInput = memo(ChatInputInner)

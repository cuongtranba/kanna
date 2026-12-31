import { useCallback, useMemo, useRef, type KeyboardEvent, type ReactNode, type RefObject } from "react"
import type { SerializedEditorState } from "lexical"
import { LexicalComposer } from "@lexical/react/LexicalComposer"
import { LexicalErrorBoundary } from "@lexical/react/LexicalErrorBoundary"
import { RichTextPlugin } from "@lexical/react/LexicalRichTextPlugin"
import { ContentEditable } from "@lexical/react/LexicalContentEditable"
import { HistoryPlugin } from "@lexical/react/LexicalHistoryPlugin"
import { domAdapter } from "#client/adapters/dom.adapter.ts"
import { TOUCH_HIT_AREA } from "#client/app/ChatPage/detail/cardActions.ts"
import { CHAT_INPUT_ATTRIBUTE } from "#client/app/chatFocusPolicy.ts"
import { ComposerAttachmentStrip } from "#client/components/chat-ui/ComposerAttachmentStrip.tsx"
import { EditorEditabilityPlugin, EditorHandlePlugin, EditorTextTracker, type ComposerEditorHandle } from "#client/components/chat-ui/ComposerEditorPlugins.tsx"
import { ComposerMentionChips } from "#client/components/chat-ui/ComposerMentionChips.tsx"
import { VoiceInputButton, VoiceInputStatus } from "#client/components/chat-ui/VoiceInput.tsx"
import { ComposerPreferencesRow, composerProvider, type ComposerPreferences } from "#client/components/chat-ui/ComposerPreferences.tsx"
import { buildKannaEditorConfig } from "#client/components/lexical/config.ts"
import { KANNA_COMPOSER_NODES } from "#client/components/lexical/nodes/index.ts"
import {
  DraftPersistencePlugin,
  DropAttachmentPlugin,
  MentionTypeaheadPlugin,
  PasteImagePlugin,
  SlashCommandTypeaheadPlugin,
  SnippetExpandPlugin,
  SubmitPlugin,
  type SubmitPayload,
} from "#client/components/lexical/plugins/index.ts"
import { classifyAttachmentPreview } from "#client/components/messages/attachmentPreview.ts"
import { FilePreviewSheet } from "#client/components/messages/file-preview/FilePreviewSheet.tsx"
import { toPreviewSourceFromAttachment } from "#client/components/messages/file-preview/types.ts"
import { Button } from "#client/components/ui/button.tsx"
import { WorkspaceIcon } from "#client/components/workspace/WorkspaceIcon.tsx"
import { cn } from "#client/lib/utils.ts"
import type { DomPort } from "#client/ports/domPort.ts"
import { selectTextSnippets, useAppSettingsStore } from "#client/stores/appSettingsStore.ts"
import { useChatPreferencesStore } from "#client/stores/chatPreferencesStore.ts"
import { ChatTabScopedStore, type ComposerAttachment } from "#client/stores/chatTabScopedStore.ts"

export interface ComposerFiles {
  items: readonly ComposerAttachment[]
  add: (files: File[]) => void
  remove: (attachment: ComposerAttachment) => void
}

export interface ComposerProps {
  composerId: string
  projectId: string | null
  editorRef: RefObject<ComposerEditorHandle | null>
  label: string
  placeholder: string
  placeholderHint?: ReactNode
  editorCorner?: ReactNode
  preferences: ComposerPreferences
  files: ComposerFiles
  startsSession?: boolean
  disabled?: boolean
  submitDisabled?: boolean
  onSubmit: (payload: SubmitPayload) => void
  onSubmitShortcut?: () => void
  onDraftChange: (state: SerializedEditorState, text: string) => void
  onKeyDown?: (event: KeyboardEvent) => void
  footerStart?: ReactNode
  submitButton: ReactNode
  decoration?: ReactNode
  className?: string
  dom?: DomPort
}

export function Composer({
  composerId,
  projectId,
  editorRef,
  label,
  placeholder,
  placeholderHint,
  editorCorner,
  preferences,
  files,
  startsSession = false,
  disabled = false,
  submitDisabled = false,
  onSubmit,
  onSubmitShortcut,
  onDraftChange,
  onKeyDown,
  footerStart,
  submitButton,
  decoration,
  className,
  dom = domAdapter,
}: ComposerProps) {
  const currentText = ChatTabScopedStore.useScopedStore((state) => state.currentText)
  const setCurrentText = ChatTabScopedStore.useScopedStore((state) => state.setCurrentText)
  const setUploadError = ChatTabScopedStore.useScopedStore((state) => state.setUploadError)
  const selectedAttachmentId = ChatTabScopedStore.useScopedStore((state) => state.selectedAttachmentId)
  const selectAttachment = ChatTabScopedStore.useScopedStore((state) => state.setSelectedAttachmentId)
  const selectedAttachment = files.items.find((attachment) => attachment.id === selectedAttachmentId) ?? null
  const textSnippets = useAppSettingsStore(selectTextSnippets)
  const fileInputRef = useRef<HTMLInputElement>(null)
  const takeFiles = startsSession ? files.add : undefined

  const handleUploadError = useCallback((message: string) => setUploadError(message), [setUploadError])

  const editorConfig = useMemo(
    () =>
      buildKannaEditorConfig({
        namespace: `kanna-composer-${composerId}`,
        nodes: [...KANNA_COMPOSER_NODES],
        editable: !disabled,
      }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [composerId],
  )

  function handleKeyDown(event: KeyboardEvent) {
    if (event.nativeEvent.isComposing) return
    if (event.key === "Tab" && event.shiftKey && composerProvider(preferences)?.supportsPlanMode) {
      event.preventDefault()
      useChatPreferencesStore.getState().setChatComposerPlanMode(composerId, !preferences.state.planMode)
      return
    }
    onKeyDown?.(event)
  }

  function previewAttachment(attachment: ComposerAttachment) {
    if (!classifyAttachmentPreview(attachment).openInNewTab) {
      selectAttachment(attachment.id)
      return
    }
    dom.openWindow(new URL(attachment.contentUrl, dom.getOrigin()).toString(), "_blank", "noopener,noreferrer")
  }

  return (
    <>
      <div
        className={cn("@container/composer relative rounded-[20px] border border-compose-border bg-background p-[14px] shadow-compose transition-colors focus-within:border-compose-focus has-[[role=textbox]:focus-visible]:outline-2 has-[[role=textbox]:focus-visible]:outline-brand max-roomy:p-2.5 dark:bg-card", className)}
        onKeyDown={handleKeyDown}
      >
        {decoration}
        <ComposerMentionChips text={currentText} />
        <ComposerAttachmentStrip attachments={files.items} onPreview={previewAttachment} onRemove={files.remove} />
        <input
          ref={fileInputRef}
          type="file"
          multiple
          disabled={disabled}
          tabIndex={-1}
          aria-hidden="true"
          className="sr-only"
          onChange={(event) => {
            const chosen = [...(event.target.files ?? [])]
            if (chosen.length > 0) files.add(chosen)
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
                    <div className={cn("pointer-events-none absolute top-[5px] left-1.5 flex items-center gap-2 text-16 text-placeholder select-none", editorCorner ? "right-11" : "right-1.5")}>
                      <span className="min-w-0 truncate">{placeholder}</span>
                      {placeholderHint}
                    </div>
                  }
                  className={cn(startsSession ? "min-h-[69px]" : "min-h-[33px]", "max-h-[200px] w-full overflow-auto border-0 bg-transparent px-1.5 py-[5px] text-16 leading-[1.45] shadow-none outline-none focus:outline-none focus-visible:outline-none focus-visible:ring-0", editorCorner && "pr-11")}
                  aria-label={label}
                  aria-placeholder={placeholder}
                  aria-multiline="true"
                  role="textbox"
                />
              }
              ErrorBoundary={LexicalErrorBoundary}
            />
            {editorCorner}
            <HistoryPlugin />
            <MentionTypeaheadPlugin projectId={projectId} />
            <SlashCommandTypeaheadPlugin projectId={projectId} provider={preferences.state.provider} />
            <PasteImagePlugin projectId={projectId} uploadOwnerId={composerId} onFiles={takeFiles} onUploadError={handleUploadError} />
            <DropAttachmentPlugin projectId={projectId} uploadOwnerId={composerId} onFiles={takeFiles} onUploadError={handleUploadError} />
            <SnippetExpandPlugin snippets={textSnippets} />
            <SubmitPlugin onSubmit={onSubmit} onShortcut={onSubmitShortcut} keepsText={startsSession} disabled={submitDisabled} dom={dom} />
            <DraftPersistencePlugin onChange={onDraftChange} />
            <EditorHandlePlugin editorRef={editorRef} />
            <EditorEditabilityPlugin isDisabled={disabled} />
            <EditorTextTracker onTextChange={setCurrentText} />
          </div>
        </LexicalComposer>

        <VoiceInputStatus composerId={composerId} />

        <div className={cn("flex items-center gap-[5px] max-roomy:gap-0.5", !startsSession && "max-md:flex-wrap")}>
          <Button
            type="button"
            variant="none"
            size="none"
            aria-label="Add attachment"
            disabled={disabled}
            onPointerDown={(event) => event.preventDefault()}
            onClick={() => fileInputRef.current?.click()}
            className={cn(TOUCH_HIT_AREA, "h-8 w-9 shrink-0 gap-1.5 rounded-[9px] bg-secondary px-[9px] py-[7px] leading-[1.45] text-footer-text hover:bg-hover disabled:opacity-50 max-md:after:left-auto max-md:after:right-0 max-md:after:translate-x-0")}
          >
            <WorkspaceIcon name="plus" />
          </Button>
          {footerStart}
          <ComposerPreferencesRow composerId={composerId} preferences={preferences} foldsEarly={startsSession} />
          <div className="ml-auto flex shrink-0 items-center gap-[5px] max-roomy:gap-1 max-roomy:pl-0.5">
            <VoiceInputButton composerId={composerId} editorRef={editorRef} disabled={disabled} />
            {submitButton}
          </div>
        </div>
      </div>

      <FilePreviewSheet
        source={selectedAttachment ? toPreviewSourceFromAttachment(selectedAttachment, "user_attachment") : null}
        open={selectedAttachment !== null}
        onOpenChange={(open) => !open && selectAttachment(null)}
      />
    </>
  )
}

import { useCallback, useEffect, type RefObject } from "react"
import { TOUCH_HIT_AREA } from "#client/app/ChatPage/detail/cardActions.ts"
import type { ComposerEditorHandle } from "#client/components/chat-ui/ComposerEditorPlugins.tsx"
import { Button } from "#client/components/ui/button.tsx"
import { WorkspaceIcon } from "#client/components/workspace/WorkspaceIcon.tsx"
import { cn } from "#client/lib/utils.ts"
import { speechLanguage } from "#client/lib/voice/speechModels.ts"
import { voiceConsentText, voiceStatusLabel } from "#client/lib/voice/voiceStatus.ts"
import { pendingActionKey, runPendingAction, usePendingAction } from "#client/stores/pendingActionsStore.ts"
import { useVoiceInputStore } from "#client/stores/voiceInputStore.ts"

interface VoiceInputButtonProps {
  composerId: string
  editorRef: RefObject<ComposerEditorHandle | null>
  disabled: boolean
}

function VoiceGlyph({ listening }: { listening: boolean }) {
  if (listening) return <span aria-hidden className="size-3 rounded-[2px] bg-current" />
  return <WorkspaceIcon name="mic" />
}

export function VoiceInputButton({ composerId, editorRef, disabled }: VoiceInputButtonProps) {
  const available = useVoiceInputStore((state) => state.available)
  const listening = useVoiceInputStore((state) => state.owner === composerId && state.phase === "listening")
  const busyElsewhere = useVoiceInputStore((state) => state.phase !== "idle" && state.owner !== composerId)
  const toggleKey = pendingActionKey("voice.toggle", composerId)
  const pending = usePendingAction(toggleKey)

  const insert = useCallback((text: string) => editorRef.current?.insertText(text), [editorRef])
  const toggle = useCallback(
    () => runPendingAction(toggleKey, () => useVoiceInputStore.getState().toggle(composerId, insert)),
    [composerId, insert, toggleKey],
  )
  useEffect(
    () => () => runPendingAction(pendingActionKey("voice.release", composerId), () => useVoiceInputStore.getState().release(composerId)),
    [composerId],
  )

  if (!available) return null

  return (
    <Button
      type="button"
      variant="none"
      size="none"
      aria-label={listening ? "Stop dictation" : "Dictate"}
      aria-pressed={listening}
      disabled={disabled || busyElsewhere}
      pending={pending}
      onPointerDown={(event) => event.preventDefault()}
      onClick={toggle}
      className={cn(
        TOUCH_HIT_AREA,
        "size-9 shrink-0 rounded-full leading-[1.45] disabled:opacity-50",
        listening ? "bg-destructive-filled text-destructive-filled-foreground" : "bg-secondary text-footer-text hover:bg-hover",
      )}
    >
      {pending ? null : <VoiceGlyph listening={listening} />}
    </Button>
  )
}

export function VoiceInputStatus({ composerId }: { composerId: string }) {
  const owns = useVoiceInputStore((state) => state.owner === composerId)
  const phase = useVoiceInputStore((state) => state.phase)
  const progress = useVoiceInputStore((state) => state.progress)
  const partial = useVoiceInputStore((state) => state.partial)
  const error = useVoiceInputStore((state) => state.error)
  const language = useVoiceInputStore((state) => state.language)
  const switchKey = pendingActionKey("voice.language", composerId)
  const switching = usePendingAction(switchKey)
  const switchLanguage = useCallback(
    () => runPendingAction(switchKey, () => useVoiceInputStore.getState().switchLanguage()),
    [switchKey],
  )

  if (!owns || (phase === "idle" && error === null)) return null
  if (phase === "consent") return <VoiceDownloadConsent composerId={composerId} />

  return (
    <div role="status" className="mb-1.5 flex min-w-0 items-center gap-2 px-1.5 text-sm">
      <span className={cn("min-w-0 flex-1 truncate", error === null ? "text-muted-foreground" : "text-destructive-text")}>
        {voiceStatusLabel({ phase, progress, partial, error })}
      </span>
      <Button
        type="button"
        variant="ghost"
        size="none"
        aria-label="Switch dictation language"
        disabled={phase === "preparing" || phase === "finishing"}
        pending={switching}
        onPointerDown={(event) => event.preventDefault()}
        onClick={switchLanguage}
        className="shrink-0 rounded-[9px] px-2 py-0.5 text-xs text-footer-text"
      >
        {speechLanguage(language).label}
      </Button>
    </div>
  )
}

function VoiceDownloadConsent({ composerId }: { composerId: string }) {
  const language = useVoiceInputStore((state) => state.language)
  const acceptKey = pendingActionKey("voice.toggle", composerId)
  const accepting = usePendingAction(acceptKey)
  const accept = useCallback(
    () => runPendingAction(acceptKey, () => useVoiceInputStore.getState().acceptDownload()),
    [acceptKey],
  )
  const decline = useCallback(() => useVoiceInputStore.getState().declineDownload(), [])

  return (
    <div role="group" aria-label="Speech model download" className="mb-1.5 flex flex-wrap items-center gap-x-3 gap-y-1.5 px-1.5 text-sm">
      <p className="min-w-0 flex-1 basis-64 break-words text-muted-foreground">{voiceConsentText(language)}</p>
      <div className="flex shrink-0 items-center gap-1.5">
        <Button type="button" variant="ghost" size="sm" onClick={decline}>Not now</Button>
        <Button type="button" size="sm" pending={accepting} onClick={accept}>Download</Button>
      </div>
    </div>
  )
}

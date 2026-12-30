import { useCallback, useEffect, type RefObject } from "react"
import { TOUCH_HIT_AREA } from "#client/app/ChatPage/detail/cardActions.ts"
import type { ComposerEditorHandle } from "#client/components/chat-ui/ComposerEditorPlugins.tsx"
import { Button } from "#client/components/ui/button.tsx"
import { WorkspaceIcon } from "#client/components/workspace/WorkspaceIcon.tsx"
import { cn } from "#client/lib/utils.ts"
import { speechLanguage } from "#client/lib/voice/speechModels.ts"
import {
  VOICE_CHOICE_EXPLANATION,
  VOICE_CHOICE_QUESTION,
  voiceButtonLabel,
  voiceChoiceLabel,
  voiceStatusLabel,
  type VoiceLanguageChoice,
} from "#client/lib/voice/voiceStatus.ts"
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
  const language = useVoiceInputStore((state) => state.language)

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
      aria-label={voiceButtonLabel(listening, language)}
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
  const changeKey = pendingActionKey("voice.language", composerId)
  const changing = usePendingAction(changeKey)
  const changeLanguage = useCallback(
    () => runPendingAction(changeKey, () => useVoiceInputStore.getState().changeLanguage()),
    [changeKey],
  )

  if (!owns || (phase === "idle" && error === null)) return null
  if (phase === "choosing") return <VoiceLanguageChoices composerId={composerId} />
  if (language === null) return null

  return (
    <div role="status" className="mb-1.5 flex min-w-0 items-center gap-2 px-1.5 text-sm">
      <span className={cn("min-w-0 flex-1 truncate", error === null ? "text-muted-foreground" : "text-destructive-text")}>
        {voiceStatusLabel({ phase, progress, partial, error }, language)}
      </span>
      <Button
        type="button"
        variant="ghost"
        size="none"
        disabled={phase === "preparing" || phase === "finishing"}
        pending={changing}
        onPointerDown={(event) => event.preventDefault()}
        onClick={changeLanguage}
        className="shrink-0 rounded-[9px] px-2 py-0.5 text-xs text-footer-text"
      >
        {speechLanguage(language).label} · Change language
      </Button>
    </div>
  )
}

function VoiceLanguageChoices({ composerId }: { composerId: string }) {
  const choices = useVoiceInputStore((state) => state.choices)
  const current = useVoiceInputStore((state) => state.language)
  const dismiss = useCallback(() => useVoiceInputStore.getState().dismissChoice(), [])

  return (
    <div role="group" aria-label={VOICE_CHOICE_QUESTION} className="mb-1.5 flex flex-col gap-1.5 px-1.5 text-sm">
      <p className="break-words font-medium text-foreground">{VOICE_CHOICE_QUESTION}</p>
      <p className="break-words text-muted-foreground">{VOICE_CHOICE_EXPLANATION}</p>
      <div className="flex flex-wrap items-center gap-1.5">
        {choices.map((choice) => (
          <VoiceLanguageChoiceButton key={choice.code} composerId={composerId} choice={choice} current={choice.code === current} />
        ))}
        <Button type="button" variant="ghost" size="sm" onClick={dismiss}>Not now</Button>
      </div>
    </div>
  )
}

function VoiceLanguageChoiceButton({ composerId, choice, current }: { composerId: string; choice: VoiceLanguageChoice; current: boolean }) {
  const chooseKey = pendingActionKey("voice.choose", `${composerId}:${choice.code}`)
  const choosing = usePendingAction(chooseKey)
  const choose = useCallback(
    () => runPendingAction(chooseKey, () => useVoiceInputStore.getState().chooseLanguage(choice.code)),
    [chooseKey, choice.code],
  )

  return (
    <Button type="button" size="sm" variant={current ? "default" : "outline"} aria-pressed={current} pending={choosing} onClick={choose}>
      {voiceChoiceLabel(choice)}
    </Button>
  )
}

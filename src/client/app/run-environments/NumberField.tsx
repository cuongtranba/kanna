import { useId, type ReactNode } from "react"
import type { NumericRange } from "#shared/numeric.ts"
import { Input } from "#client/components/ui/input.tsx"
import { createFieldStore } from "#client/lib/createFieldStore.ts"
import { withScopedStore } from "#client/lib/createScopedStore.tsx"
import { resolveNumberCommit } from "#client/lib/numberDraft.ts"
import { handleTextInputKeyDown } from "#client/lib/settings-input.ts"
import { cn } from "#client/lib/utils.ts"
import { runPendingAction, usePendingAction } from "#client/stores/pendingActionsStore.ts"

interface NumberFieldDraft {
  readonly draft: string | null
  readonly invalid: boolean
}

const SETTLED: NumberFieldDraft = { draft: null, invalid: false }

const NumberFieldStore = createFieldStore<undefined, NumberFieldDraft>("NumberField", () => SETTLED)

export interface StepLabels {
  readonly less: string
  readonly more: string
}

interface NumberFieldProps {
  readonly label: string
  readonly value: number
  readonly range: NumericRange
  readonly pendingKey: string
  readonly onCommit: (value: number) => Promise<void>
  readonly steps?: StepLabels
  readonly unit?: string
  readonly hint?: ReactNode
  readonly inputClassName: string
}

function rangeText({ min, max }: NumericRange): string {
  if (!Number.isFinite(max)) return `Enter ${min} or more.`
  return min === max ? `Only ${min} is possible.` : `Enter a number from ${min} to ${max}.`
}

const STEP_BUTTON_CLASS = "inline-flex size-[38px] shrink-0 items-center justify-center rounded-[9px] border border-border hover:bg-hover focus-visible:outline-2 focus-visible:outline-brand disabled:cursor-not-allowed disabled:opacity-50 max-md:size-11"

export const NumberField = withScopedStore(NumberFieldStore, NumberFieldContent)

function NumberFieldContent({ label, value, range, pendingKey, onCommit, steps, unit, hint, inputClassName }: NumberFieldProps) {
  const messageId = useId()
  const draft = NumberFieldStore.useScopedStore((state) => state.draft)
  const invalid = NumberFieldStore.useScopedStore((state) => state.invalid)
  const patch = NumberFieldStore.useScopedStore((state) => state.patch)
  const pending = usePendingAction(pendingKey)

  function save(next: number) {
    patch({ draft: String(next), invalid: false })
    runPendingAction(pendingKey, () => onCommit(next).finally(() => patch(SETTLED)))
  }

  function commitDraft() {
    if (draft === null) return
    const result = draft.trim() === "" ? { kind: "invalid" as const } : resolveNumberCommit(draft, value, range)
    if (result.kind === "invalid") patch({ invalid: true })
    else if (result.kind === "unchanged") patch(SETTLED)
    else save(result.value)
  }

  const step = (by: number, name: string, mark: string) => (
    <button
      type="button"
      aria-label={name}
      className={STEP_BUTTON_CLASS}
      disabled={value + by < range.min || value + by > range.max}
      onClick={() => save(value + by)}
    >
      {mark}
    </button>
  )

  const message = invalid ? rangeText(range) : hint
  return (
    <div className="flex flex-col items-start gap-2 md:items-end" aria-busy={pending || undefined}>
      <div className={cn("flex items-center gap-1.5", pending && "opacity-60")}>
        {steps ? step(-1, steps.less, "\u2212") : null}
        <Input
          type="number"
          inputMode="numeric"
          aria-label={label}
          aria-invalid={invalid || undefined}
          aria-describedby={message ? messageId : undefined}
          min={range.min}
          max={Number.isFinite(range.max) ? range.max : undefined}
          value={draft ?? String(value)}
          onChange={(event) => patch({ draft: event.target.value, invalid: false })}
          onBlur={commitDraft}
          onKeyDown={(event) => handleTextInputKeyDown(event, commitDraft)}
          className={cn("hide-number-steppers font-mono tabular-nums", invalid && "border-destructive", inputClassName)}
        />
        {steps ? step(1, steps.more, "+") : null}
        {unit ? <span className="text-sm text-muted-foreground">{unit}</span> : null}
      </div>
      {message ? (
        <div id={messageId} role={invalid ? "alert" : undefined} className={cn("text-xs tabular-nums", invalid ? "text-destructive-text" : "text-muted-foreground")}>
          {message}
        </div>
      ) : null}
    </div>
  )
}

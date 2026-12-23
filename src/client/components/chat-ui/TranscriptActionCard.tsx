import { useCallback, type ReactNode } from "react"
import { Button } from "#client/components/ui/button.tsx"
import { cn } from "#client/lib/utils.ts"
import { log } from "#shared/log.ts"
import { errorMessage as describeError, onRejected } from "#shared/errors.ts"
import { TranscriptActionCardStore } from "#client/components/chat-ui/TranscriptActionCard.store.ts"

export type CardActionVariant = "primary" | "secondary" | "ghost" | "destructive"

export interface CardAction {
  id: string
  label: string
  icon?: ReactNode
  onClick: () => void | Promise<void>
  variant?: CardActionVariant
  disabled?: boolean
  pending?: boolean
}

export type CardTone = "neutral" | "muted" | "success" | "error"

export interface TranscriptActionCardProps {
  title: string
  description?: ReactNode
  body?: ReactNode
  errorMessage?: string
  tone?: CardTone
  actions?: CardAction[]
}

const TONE_CLASS: Record<CardTone, string> = {
  neutral: "border-card-border bg-card",
  muted: "border-card-border bg-card opacity-75",
  success: "border-card-border bg-diff-add-bg",
  error: "border-destructive/40 bg-destructive/5",
}

const VARIANT_TO_BUTTON: Record<CardActionVariant, "default" | "secondary" | "ghost" | "destructive"> = {
  primary: "default",
  secondary: "secondary",
  ghost: "ghost",
  destructive: "destructive",
}

export function TranscriptActionCard(props: TranscriptActionCardProps) {
  return (
    <TranscriptActionCardStore.Provider init={undefined}>
      <TranscriptActionCardContent {...props} />
    </TranscriptActionCardStore.Provider>
  )
}

function TranscriptActionCardContent({
  title,
  description,
  body,
  errorMessage,
  tone = "neutral",
  actions = [],
}: TranscriptActionCardProps) {
  const busyId = TranscriptActionCardStore.useScopedStore((state) => state.busyId)
  const actionError = TranscriptActionCardStore.useScopedStore((state) => state.actionError)
  const storeApi = TranscriptActionCardStore.useScopedStoreApi()

  const handleClick = useCallback(
    (action: CardAction) => {
      const state = storeApi.getState()
      if (state.busyId) return
      state.setActionError(null)
      let result: void | Promise<void>
      try {
        result = action.onClick()
      } catch (error) {
        log.error("[transcript-action-card] sync click threw", String(error))
        storeApi.getState().setActionError(describeError(error))
        return
      }
      if (!(result instanceof Promise)) return
      state.setBusyId(action.id)
      result.then(
        () => storeApi.getState().setBusyId(null),
        onRejected((error) => {
          log.error("[transcript-action-card] async click rejected", error.message)
          storeApi.getState().setActionError(error.message)
          storeApi.getState().setBusyId(null)
        }),
      )
    },
    [storeApi],
  )

  const isBusy = busyId !== null

  return (
    <div
      data-focus-fallback-ignore
      className={cn(
        "rounded-[14px] border p-[17px] text-sm space-y-2 transition-colors",
        TONE_CLASS[tone],
      )}
    >
      <div className="flex items-start justify-between gap-3">
        <div className="space-y-1 min-w-0 flex-1">
          <div className="font-[550] leading-snug">{title}</div>
          {description ? (
            <div className="text-muted-foreground text-13 leading-snug">{description}</div>
          ) : null}
        </div>
      </div>

      {body ? <div className="text-13 leading-snug">{body}</div> : null}

      {errorMessage ? (
        <div className="text-destructive-text text-13 leading-snug">{errorMessage}</div>
      ) : null}

      {actionError ? (
        <div className="text-destructive-text text-13 leading-snug" role="alert">{actionError}</div>
      ) : null}

      {actions.length > 0 ? (
        <div className="flex flex-wrap gap-2 pt-1">
          {actions.map((action) => {
            const isThisBusy = busyId === action.id
            return (
              <Button
                key={action.id}
                type="button"
                size="sm"
                variant={VARIANT_TO_BUTTON[action.variant ?? "ghost"]}
                disabled={action.disabled || (isBusy && !isThisBusy)}
                pending={isThisBusy || action.pending === true}
                onClick={() => handleClick(action)}
                className="gap-1.5"
              >
                {action.icon}
                {action.label}
              </Button>
            )
          })}
        </div>
      ) : null}
    </div>
  )
}

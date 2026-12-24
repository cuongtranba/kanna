import { useMemo } from "react"
import type { AutoContinueSchedule } from "#shared/types.ts"
import { AUTO_CONTINUE_TIME_FORMAT_HINT, formatLocal, parseLocal } from "#client/lib/autoContinueTime.ts"
import { Input } from "#client/components/ui/input.tsx"
import { TranscriptActionCard, type CardAction } from "#client/components/chat-ui/TranscriptActionCard.tsx"
import { AutoContinueCardStore } from "#client/components/chat-ui/AutoContinueCard.store.ts"
import { withScopedStoreInit } from "#client/lib/createScopedStore.tsx"

export interface AutoContinueCardProps {
  schedule: AutoContinueSchedule
  onAccept: (scheduledAtMs: number) => Promise<void>
  onReschedule: (scheduledAtMs: number) => Promise<void>
  onCancel: () => Promise<void>
}

function ScheduleTimeInput({
  draft,
  onDraftChange,
  error,
}: {
  draft: string
  onDraftChange: (draft: string) => void
  error: string | null
}) {
  return (
    <div className="space-y-1">
      <Input
        value={draft}
        onChange={(event) => onDraftChange(event.target.value)}
        placeholder={AUTO_CONTINUE_TIME_FORMAT_HINT}
      />
      {error && <div className="text-destructive text-xs">{error}</div>}
    </div>
  )
}

function AutoContinueCardContent({ schedule, onAccept, onReschedule, onCancel }: AutoContinueCardProps) {
  const draft = AutoContinueCardStore.useScopedStore((state) => state.draft)
  const editing = AutoContinueCardStore.useScopedStore((state) => state.editing)
  const patch = AutoContinueCardStore.useScopedStore((state) => state.patch)

  const effectiveAt = schedule.scheduledAt ?? schedule.resetAt
  const parsed = useMemo(() => parseLocal(draft, schedule.tz), [draft, schedule.tz])
  // eslint-disable-next-line react-hooks/purity
  const isFuture = parsed !== null && parsed > Date.now()
  let inputInvalid: string | null
  if (parsed === null) {
    inputInvalid = `Use format ${AUTO_CONTINUE_TIME_FORMAT_HINT}`
  } else if (!isFuture) {
    inputInvalid = "Time must be in the future"
  } else {
    inputInvalid = null
  }

  if (schedule.state === "fired") {
    const at = formatLocal(effectiveAt, schedule.tz)
    return <TranscriptActionCard title={`Auto-continued at ${at}`} tone="success" />
  }

  if (schedule.state === "cancelled") {
    return <TranscriptActionCard title="Auto-continue cancelled" tone="muted" />
  }

  if (schedule.state === "proposed") {
    // eslint-disable-next-line react-hooks/purity
    const passed = schedule.resetAt <= Date.now()
    const actions: CardAction[] = [
      {
        id: "schedule",
        label: "Schedule",
        variant: "primary",
        disabled: !isFuture,
        onClick: async () => {
          if (parsed !== null) await onAccept(parsed)
        },
      },
      {
        id: "dismiss",
        label: "Dismiss",
        variant: "ghost",
        onClick: onCancel,
      },
    ]
    return (
      <TranscriptActionCard
        title="Rate limit hit — schedule auto-continue?"
        description={passed ? "Reset time has passed — accept to continue now." : undefined}
        body={<ScheduleTimeInput draft={draft} onDraftChange={(next) => patch({ draft: next })} error={inputInvalid} />}
        actions={actions}
      />
    )
  }

  const displayAt = formatLocal(effectiveAt, schedule.tz)
  const tzLabel = schedule.tz === "system" ? "local" : schedule.tz

  if (!editing) {
    const actions: CardAction[] = [
      {
        id: "change",
        label: "Change time",
        variant: "secondary",
        onClick: () => patch({ editing: true }),
      },
      {
        id: "cancel",
        label: "Cancel",
        variant: "ghost",
        onClick: onCancel,
      },
    ]
    return (
      <TranscriptActionCard
        title={`Auto-continue at ${displayAt} (${tzLabel})`}
        actions={actions}
      />
    )
  }

  const editActions: CardAction[] = [
    {
      id: "save",
      label: "Save",
      variant: "primary",
      disabled: !isFuture,
      onClick: async () => {
        if (parsed === null) return
        await onReschedule(parsed)
        patch({ editing: false })
      },
    },
    {
      id: "back",
      label: "Back",
      variant: "ghost",
      onClick: () => patch({ editing: false }),
    },
  ]
  return (
    <TranscriptActionCard
      title={`Auto-continue at ${displayAt} (${tzLabel})`}
      body={<ScheduleTimeInput draft={draft} onDraftChange={(next) => patch({ draft: next })} error={inputInvalid} />}
      actions={editActions}
    />
  )
}

export const AutoContinueCard = withScopedStoreInit(
  AutoContinueCardStore,
  AutoContinueCardContent,
  ({ schedule }) => formatLocal(schedule.scheduledAt ?? schedule.resetAt, schedule.tz),
)

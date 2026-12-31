import { useCallback, type KeyboardEvent, type ReactNode } from "react"
import { Pause, Pencil, Play, X } from "lucide-react"
import { cronJobRunProvider, hasActiveRun, type CronJobPatch, type CronJobSnapshot } from "#shared/cron/types.ts"
import { splitClaudeApiModelId } from "#shared/provider-model-types.ts"
import { modelLabelOf } from "#client/components/chat-ui/ChatPreferenceControls.tsx"
import { ENVIRONMENT_ICONS, useRunEnvironmentOffer } from "#client/components/chat-ui/EnvironmentPicker.tsx"
import { ProviderIcon } from "#client/components/workspace/ProviderIcon.tsx"
import { useProviderCatalog } from "#client/app/useProviderCatalog.ts"
import { humanizeSchedule } from "#shared/cron/humanize.ts"
import { CronPausedPill, CronRunStatusPill } from "#client/components/messages/CronRunMessage.tsx"
import { Spinner } from "#client/components/ui/spinner.tsx"
import { HoverHint } from "#client/components/ui/truncated-text.tsx"
import { formatCompactDuration, formatLiveDuration } from "#client/lib/formatDuration.ts"
import { useNow } from "#client/hooks/useNow.ts"
import { cn } from "#client/lib/utils.ts"
import { pendingActionKey, runPendingAction, usePendingAction } from "#client/stores/pendingActionsStore.ts"
import { sendCommandWithFeedback } from "#client/lib/commandFeedback.ts"
import { CronJobEditDialog } from "#client/app/CronJobEditDialog.tsx"
import { CronJobRowStore } from "#client/app/CronJobRow.store.ts"
import { useOptionalKannaSocket } from "#client/app/KannaSocketProvider.tsx"
import { withScopedStore } from "#client/lib/createScopedStore.tsx"

interface Props {
  job: CronJobSnapshot
  chatId: string
  trailing?: ReactNode
  divider: boolean
}

type CronJobActionType = "cron.pause" | "cron.resume" | "cron.remove"

const ICON_BUTTON_CLASS = "grid size-8 shrink-0 place-items-center rounded-[9px] text-muted-foreground transition-colors hover:bg-hover hover:text-foreground focus-visible:outline-2 focus-visible:outline-brand disabled:opacity-60 pointer-coarse:size-11"

const CONFIRM_REMOVE_BUTTON_CLASS = "inline-flex h-8 shrink-0 items-center rounded-[9px] bg-destructive-filled px-2.5 text-13 font-medium text-destructive-filled-foreground transition-colors hover:bg-destructive-filled/90 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand disabled:opacity-60 pointer-coarse:h-11"

const EDIT_HINT = "Edit cron job"
const EDIT_HINT_RUN_IN_FLIGHT = "Edit cron job — changes apply from the next run"

const RUNS_ON_CLASS = "inline-flex items-center gap-1"
const RUNS_ON_ICON_CLASS = "size-3.5"

function CronJobModel({ job }: { job: CronJobSnapshot }) {
  const providers = useProviderCatalog()
  if (job.model === undefined) return null
  const provider = cronJobRunProvider(job, null)
  const modelId = splitClaudeApiModelId(job.model)?.modelId ?? job.model
  return (
    <span className={RUNS_ON_CLASS}>
      <ProviderIcon provider={provider} className={RUNS_ON_ICON_CLASS} />
      {modelLabelOf(providers.find((entry) => entry.id === provider), modelId)}
    </span>
  )
}

function CronJobEnvironment({ job }: { job: CronJobSnapshot }) {
  const offer = useRunEnvironmentOffer(job.environmentId)
  if (!offer) return null
  const Icon = ENVIRONMENT_ICONS[offer.current.kind]
  return (
    <span className={RUNS_ON_CLASS}>
      <Icon strokeWidth={1.7} className={RUNS_ON_ICON_CLASS} aria-hidden="true" />
      {offer.current.name}
    </span>
  )
}

function CronJobRowContent({ job, chatId, trailing, divider }: Props) {
  const now = useNow(1_000)
  const socket = useOptionalKannaSocket()
  const editing = CronJobRowStore.useScopedStore((state) => state.editing)
  const openEditor = CronJobRowStore.useScopedStore((state) => state.openEditor)
  const setEditing = CronJobRowStore.useScopedStore((state) => state.setEditing)
  const confirmingRemove = CronJobRowStore.useScopedStore((state) => state.confirmingRemove)
  const askToRemove = CronJobRowStore.useScopedStore((state) => state.askToRemove)
  const stopAskingToRemove = CronJobRowStore.useScopedStore((state) => state.stopAskingToRemove)

  const pauseKey = pendingActionKey("cron.pause", chatId, job.jobId)
  const resumeKey = pendingActionKey("cron.resume", chatId, job.jobId)
  const removeKey = pendingActionKey("cron.remove", chatId, job.jobId)
  const pausePending = usePendingAction(pauseKey)
  const resumePending = usePendingAction(resumeKey)
  const removePending = usePendingAction(removeKey)

  const send = useCallback(
    (command: { type: CronJobActionType; chatId: string; jobId: string }) => {
      runPendingAction(pendingActionKey(command.type, command.chatId, command.jobId), () => sendCommandWithFeedback(socket, command))
    },
    [socket],
  )

  const handlePause = useCallback(() => {
    send({ type: "cron.pause", chatId, jobId: job.jobId })
  }, [chatId, job.jobId, send])

  const handleResume = useCallback(() => {
    send({ type: "cron.resume", chatId, jobId: job.jobId })
  }, [chatId, job.jobId, send])

  const handleRemove = useCallback(() => {
    if (!confirmingRemove) {
      askToRemove()
      return
    }
    stopAskingToRemove()
    send({ type: "cron.remove", chatId, jobId: job.jobId })
  }, [askToRemove, chatId, confirmingRemove, job.jobId, send, stopAskingToRemove])

  const handleRemoveKeyDown = useCallback((event: KeyboardEvent<HTMLButtonElement>) => {
    if (event.key === "Escape") stopAskingToRemove()
  }, [stopAskingToRemove])

  const handleEdit = useCallback(() => {
    openEditor()
  }, [openEditor])

  const handleSave = useCallback(
    async (patch: CronJobPatch) => {
      await sendCommandWithFeedback(socket, { type: "cron.update", chatId, jobId: job.jobId, patch })
    },
    [chatId, job.jobId, socket],
  )

  const elapsedMs = now - job.armedAt
  const activeRun = job.lastRun?.status === "running" ? job.lastRun : null
  const runInFlight = hasActiveRun(job)
  let removeGlyph: ReactNode = <X className="size-4" aria-hidden="true" />
  if (confirmingRemove) removeGlyph = "Remove"
  if (removePending) removeGlyph = <Spinner />

  return (
    <div className={cn("flex items-center gap-3 bg-background px-4 py-2.5 max-gallery:flex-col max-gallery:items-stretch max-gallery:gap-1", divider && "border-b border-border")}>
      <div className="min-w-0 flex-1">
        <div className="flex items-center gap-2">
          <span className="truncate text-sm text-foreground">{job.instruction}</span>
          {job.paused ? <CronPausedPill /> : null}
          {!job.paused && job.lastRun ? <CronRunStatusPill status={job.lastRun.status} /> : null}
        </div>
        <div className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-muted-foreground">
          <span className="font-mono">{job.jobId}</span>
          <span>{humanizeSchedule(job.schedule, job.scheduleText)}</span>
          <span>· {job.mode}</span>
          <CronJobModel job={job} />
          <CronJobEnvironment job={job} />
          <HoverHint label={new Date(job.armedAt).toLocaleString()} side="top">
            <span className="tabular-nums">created {formatCompactDuration(elapsedMs)} ago</span>
          </HoverHint>
          {activeRun ? (
            <span className="tabular-nums">running for {formatLiveDuration(now - activeRun.firedAt)}</span>
          ) : null}
          {job.paused && job.lastRun ? (
            <span className="tabular-nums">
              Last run: <CronRunStatusPill status={job.lastRun.status} />
            </span>
          ) : null}
          {!job.paused && job.nextFireAt !== null ? (
            <span className="tabular-nums">next in {formatLiveDuration(Math.max(0, job.nextFireAt - now))}</span>
          ) : null}
          {trailing}
        </div>
      </div>
      <span className="flex shrink-0 items-center gap-1 max-gallery:justify-end">
        <HoverHint label={runInFlight ? EDIT_HINT_RUN_IN_FLIGHT : EDIT_HINT} side="top">
          <button
            type="button"
            aria-label={`Edit cron job ${job.jobId}`}
            className={ICON_BUTTON_CLASS}
            onClick={handleEdit}
          >
            <Pencil className="size-4" aria-hidden="true" />
          </button>
        </HoverHint>
        {job.paused ? (
          <HoverHint label="Resume cron job" side="top">
            <button
              type="button"
              aria-label={`Resume cron job ${job.jobId}`}
              className={ICON_BUTTON_CLASS}
              disabled={resumePending}
              aria-busy={resumePending || undefined}
              onClick={handleResume}
            >
              {resumePending ? <Spinner /> : <Play className="size-4" aria-hidden="true" />}
            </button>
          </HoverHint>
        ) : (
          <HoverHint label="Pause cron job" side="top">
            <button
              type="button"
              aria-label={`Pause cron job ${job.jobId}`}
              className={ICON_BUTTON_CLASS}
              disabled={pausePending}
              aria-busy={pausePending || undefined}
              onClick={handlePause}
            >
              {pausePending ? <Spinner /> : <Pause className="size-4" aria-hidden="true" />}
            </button>
          </HoverHint>
        )}
        <HoverHint label={confirmingRemove ? "Press again to remove this cron job" : "Remove cron job"} side="top">
          <button
            type="button"
            aria-label={confirmingRemove ? `Confirm: remove cron job ${job.jobId}` : `Remove cron job ${job.jobId}`}
            className={confirmingRemove ? CONFIRM_REMOVE_BUTTON_CLASS : cn(ICON_BUTTON_CLASS, "hover:text-destructive-text")}
            disabled={removePending}
            aria-busy={removePending || undefined}
            onClick={handleRemove}
            onBlur={stopAskingToRemove}
            onKeyDown={handleRemoveKeyDown}
          >
            {removeGlyph}
          </button>
        </HoverHint>
      </span>
      {editing ? (
        <CronJobEditDialog
          key={`${job.jobId} ${String(job.armedAt)}`}
          job={job}
          open
          onOpenChange={setEditing}
          onSave={handleSave}
        />
      ) : null}
    </div>
  )
}

export const CronJobRow = withScopedStore(CronJobRowStore, CronJobRowContent)

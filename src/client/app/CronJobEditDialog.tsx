import { useCallback, useMemo } from "react"
import type { CronJobPatch, CronJobSnapshot, CronMode } from "#shared/cron/types.ts"
import { cronModeConsequence } from "#shared/cron/arm-summary.ts"
import { humanizeSchedule } from "#shared/cron/humanize.ts"
import { parseSchedule } from "#shared/cron/parse-schedule.ts"
import { Button } from "#client/components/ui/button.tsx"
import { Dialog, DialogBody, DialogContent, DialogDescription, DialogFooter, DialogTitle } from "#client/components/ui/dialog.tsx"
import { Input } from "#client/components/ui/input.tsx"
import { SegmentedControl, type SegmentedOption } from "#client/components/ui/segmented-control.tsx"
import { Textarea } from "#client/components/ui/textarea.tsx"
import { ChatPreferenceControls } from "#client/components/chat-ui/ChatPreferenceControls.tsx"
import { EnvironmentPicker, type EnvironmentChoice } from "#client/components/chat-ui/EnvironmentPicker.tsx"
import { selectCustomModels, useAppSettingsStore } from "#client/stores/appSettingsStore.ts"
import { useChatPreferencesStore } from "#client/stores/chatPreferencesStore.ts"
import { pendingActionKey, runPendingAction, usePendingAction } from "#client/stores/pendingActionsStore.ts"
import { CronJobEditStore, cronModelPatch, parseTimeBudgetDraft } from "#client/app/CronJobEditDialog.store.ts"
import { useProviderCatalog } from "#client/app/useProviderCatalog.ts"

interface Props {
  job: CronJobSnapshot
  open: boolean
  onOpenChange: (open: boolean) => void
  onSave: (patch: CronJobPatch) => Promise<void>
}

const MODE_OPTIONS: SegmentedOption<CronMode>[] = [
  { value: "inline", label: "inline" },
  { value: "spawn", label: "spawn" },
]

function CronJobEditForm({ job, open, onOpenChange, onSave }: Props) {
  const saveKey = pendingActionKey("cron.update", job.jobId)
  const savePending = usePendingAction(saveKey)
  const instruction = CronJobEditStore.useScopedStore((state) => state.instruction)
  const scheduleText = CronJobEditStore.useScopedStore((state) => state.scheduleText)
  const mode = CronJobEditStore.useScopedStore((state) => state.mode)
  const setInstruction = CronJobEditStore.useScopedStore((state) => state.setInstruction)
  const setScheduleText = CronJobEditStore.useScopedStore((state) => state.setScheduleText)
  const setMode = CronJobEditStore.useScopedStore((state) => state.setMode)
  const timeBudgetText = CronJobEditStore.useScopedStore((state) => state.timeBudgetText)
  const setTimeBudgetText = CronJobEditStore.useScopedStore((state) => state.setTimeBudgetText)
  const modelDraft = CronJobEditStore.useScopedStore((state) => state.modelDraft)
  const initialModelDraft = CronJobEditStore.useScopedStore((state) => state.initialModelDraft)
  const setModel = CronJobEditStore.useScopedStore((state) => state.setModel)
  const applyModelOptionChange = CronJobEditStore.useScopedStore((state) => state.applyModelOptionChange)
  const environmentId = CronJobEditStore.useScopedStore((state) => state.environmentId)
  const setEnvironmentId = CronJobEditStore.useScopedStore((state) => state.setEnvironmentId)
  const environment = useMemo<EnvironmentChoice>(
    () => ({ environmentId, pending: false, choose: setEnvironmentId }),
    [environmentId, setEnvironmentId],
  )
  const availableProviders = useProviderCatalog()

  const parsed = useMemo(() => parseSchedule(scheduleText.trim()), [scheduleText])
  const timeBudget = useMemo(() => parseTimeBudgetDraft(timeBudgetText), [timeBudgetText])

  const patch = useMemo<CronJobPatch>(() => {
    const next: CronJobPatch = {}
    const trimmedInstruction = instruction.trim()
    if (trimmedInstruction && trimmedInstruction !== job.instruction) next.instruction = trimmedInstruction
    if (mode !== job.mode) next.mode = mode
    const trimmedSchedule = scheduleText.trim()
    if (parsed.ok && trimmedSchedule !== job.scheduleText) {
      next.schedule = parsed.schedule
      next.scheduleText = trimmedSchedule
    }
    if (timeBudget.ok && timeBudget.minutes !== (job.timeBudgetMinutes ?? null)) next.timeBudgetMinutes = timeBudget.minutes
    if (environmentId !== null && environmentId !== job.environmentId) next.environmentId = environmentId
    return { ...next, ...cronModelPatch(modelDraft, initialModelDraft) }
  }, [environmentId, initialModelDraft, instruction, job.environmentId, job.instruction, job.mode, job.scheduleText, job.timeBudgetMinutes, mode, modelDraft, parsed, scheduleText, timeBudget])

  const instructionEmpty = instruction.trim().length === 0
  const canSave = !instructionEmpty && parsed.ok && timeBudget.ok && Object.keys(patch).length > 0

  const applySuggestion = useCallback(() => {
    if (parsed.ok || parsed.correctedSchedule === undefined) return
    setScheduleText(parsed.correctedSchedule)
  }, [parsed, setScheduleText])

  const handleSave = useCallback(() => {
    if (!canSave) return
    runPendingAction(saveKey, async () => {
      await onSave(patch)
      onOpenChange(false)
    })
  }, [canSave, onOpenChange, onSave, patch, saveKey])

  const handleCancel = useCallback(() => {
    onOpenChange(false)
  }, [onOpenChange])

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent size="lg">
        <DialogBody className="space-y-4">
          <DialogTitle>Edit cron job</DialogTitle>
          <DialogDescription>
            <span className="font-mono">{job.jobId}</span> — changes apply from the next run; a run already in progress
            finishes as it started.
          </DialogDescription>

          <div className="space-y-1.5">
            <label htmlFor="cron-edit-instruction" className="text-sm font-medium text-foreground">
              Instruction
            </label>
            <Textarea
              id="cron-edit-instruction"
              rows={4}
              value={instruction}
              onChange={(event) => setInstruction(event.target.value)}
            />
            {instructionEmpty ? <p className="text-xs text-destructive-text">An instruction is required.</p> : null}
          </div>

          <div className="space-y-1.5">
            <label htmlFor="cron-edit-schedule" className="text-sm font-medium text-foreground">
              Schedule
            </label>
            <Input
              id="cron-edit-schedule"
              value={scheduleText}
              onChange={(event) => setScheduleText(event.target.value)}
              placeholder="0 9 * * 1, @daily, or every 5m"
              className="font-mono"
            />
            {parsed.ok ? (
              <p className="text-xs text-muted-foreground">{humanizeSchedule(parsed.schedule, scheduleText.trim())}</p>
            ) : (
              <p className="text-xs text-destructive-text">{parsed.message}</p>
            )}
            {!parsed.ok && parsed.correctedSchedule !== undefined ? (
              <Button variant="secondary" size="sm" onClick={applySuggestion}>
                Use <span className="ml-1 font-mono">{parsed.correctedSchedule}</span>
              </Button>
            ) : null}
          </div>

          <div className="space-y-1.5">
            <span className="block text-sm font-medium text-foreground">Mode</span>
            <SegmentedControl value={mode} onValueChange={setMode} options={MODE_OPTIONS} size="sm" />
            <p className="text-xs text-muted-foreground">{cronModeConsequence(mode)}</p>
          </div>

          <div className="space-y-1.5">
            <label htmlFor="cron-edit-time-budget" className="text-sm font-medium text-foreground">
              Time budget (minutes)
            </label>
            <Input
              id="cron-edit-time-budget"
              inputMode="numeric"
              value={timeBudgetText}
              onChange={(event) => setTimeBudgetText(event.target.value)}
              placeholder="No limit"
              className="font-mono"
            />
            {timeBudget.ok ? (
              <p className="text-xs text-muted-foreground">
                Each run is told its budget and is cancelled when it is spent. Leave empty for no limit.
              </p>
            ) : (
              <p className="text-xs text-destructive-text">{timeBudget.message}</p>
            )}
          </div>

          <div className="space-y-1.5">
            <span className="block text-sm font-medium text-foreground">Model</span>
            <ChatPreferenceControls
              availableProviders={availableProviders}
              selectedProvider={modelDraft.provider}
              model={modelDraft.model}
              modelOptions={modelDraft.modelOptions}
              onModelChange={(_, model) => setModel(model)}
              onModelOptionChange={applyModelOptionChange}
              includePlanMode={false}
              className="flex-wrap justify-start md:justify-start"
            >
              <EnvironmentPicker choice={environment} provider={modelDraft.provider} />
            </ChatPreferenceControls>
            <p className="text-xs text-muted-foreground">
              {job.model === undefined
                ? "Follows the session's model until you choose one."
                : "Every run uses this model and effort."}
            </p>
          </div>
        </DialogBody>
        <DialogFooter>
          <Button variant="ghost" size="sm" onClick={handleCancel}>
            Cancel
          </Button>
          <Button size="sm" onClick={handleSave} disabled={!canSave} pending={savePending}>
            Save
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

export function CronJobEditDialog(props: Props) {
  const defaults = useChatPreferencesStore((state) => state.providerDefaults)
  const customModels = useAppSettingsStore(selectCustomModels)
  const providers = useProviderCatalog()
  return (
    <CronJobEditStore.Provider init={{ job: props.job, defaults, customModels, providers }}>
      <CronJobEditForm {...props} />
    </CronJobEditStore.Provider>
  )
}

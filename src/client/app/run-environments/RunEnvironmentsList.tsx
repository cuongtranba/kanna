import { useCallback } from "react"
import { MessageCircle } from "lucide-react"
import { useNavigate } from "react-router-dom"
import { HARNESS_TRAITS, PROVIDER_RUN_TRAITS } from "#shared/run-environments/provider-traits.ts"
import type { RunningRunRow, WaitingRunRow } from "#shared/run-environments/runs-snapshot.ts"
import type { RunEnvironmentPublic } from "#shared/run-environments/settings.ts"
import type { RunEnvironmentsState } from "#client/app/run-environments/useRunQuotas.ts"
import { Button } from "#client/components/ui/button.tsx"
import { ProviderIcon } from "#client/components/workspace/ProviderIcon.tsx"
import { useNow } from "#client/hooks/useNow.ts"
import { formatTurnDuration } from "#client/lib/formatDuration.ts"
import { chatPath } from "#client/lib/paneTree/index.ts"
import { canStartText, environmentDescription, slotOverview, type SlotOverview } from "#client/lib/runPresentation.ts"
import { selectRunEnvironments, useAppSettingsStore } from "#client/stores/appSettingsStore.ts"
import { useRunEnvironmentsSectionStore } from "#client/stores/runEnvironmentsSectionStore.ts"
import { useRunsStore } from "#client/stores/runsStore.ts"
import { ProviderQuotaTable } from "#client/app/run-environments/ProviderQuotaTable.tsx"
import { RunInCloudButton } from "#client/app/run-environments/RunInCloudButton.tsx"
import { useRunQuotas } from "#client/app/run-environments/useRunQuotas.ts"
import { useWaitingLine } from "#client/app/run-environments/useWaitingLine.ts"

const TILE_CLASS = "min-w-0 rounded-[9px] border px-3 py-[11px] text-left"
const BADGE_CLASS = "shrink-0 rounded-full border border-border px-[7px] py-px text-xs text-muted-foreground"
const FREE_TILE_CLASS = `${TILE_CLASS} border-dashed border-input text-muted-foreground`
const WAITING_ON_USER: WaitingRunRow["reason"]["kind"] = "needs_answer"

const tileKeys = (kind: string, count: number) => Array.from({ length: count }, (_, index) => `${kind}-${index}`)

function RunningTile({ run, now, onOpen }: { run: RunningRunRow; now: number; onOpen: (chatId: string) => void }) {
  const provider = HARNESS_TRAITS[PROVIDER_RUN_TRAITS[run.provider].harness].label
  return (
    <button type="button" onClick={() => onOpen(run.chatId)} className={`${TILE_CLASS} border-card-border bg-field hover:bg-hover focus-visible:outline-2 focus-visible:outline-brand`}>
      <span className="flex min-w-0 items-center gap-2">
        <ProviderIcon provider={run.provider} className="size-4" />
        <span className="truncate text-sm">{run.title}</span>
      </span>
      <span className="mt-1 block truncate text-13 tabular-nums text-muted-foreground">
        {run.startedAt === null ? provider : `${provider}, ${formatTurnDuration(Math.max(0, now - run.startedAt))}`}
      </span>
    </button>
  )
}

function SlotTiles({ environment, overview, onOpen }: { environment: RunEnvironmentPublic; overview: SlotOverview; onOpen: (chatId: string) => void }) {
  const now = useNow()
  return (
    <div className="mt-3.5 grid grid-cols-[repeat(auto-fit,minmax(200px,1fr))] gap-[9px]">
      {overview.inUse.map((run) => <RunningTile key={run.runId} run={run} now={now} onOpen={onOpen} />)}
      {tileKeys("shared", overview.freeShared).map((key) => (
        <div key={key} className={FREE_TILE_CLASS}>
          <div className="text-sm">Free slot</div>
          <div className="mt-1 text-13">{canStartText(environment)}</div>
        </div>
      ))}
      {tileKeys("kept", overview.freeKept).map((key) => (
        <div key={key} className={FREE_TILE_CLASS}>
          <div className="flex min-w-0 items-center gap-2">
            <MessageCircle aria-hidden strokeWidth={1.7} className="size-4 shrink-0" />
            <span className="truncate text-sm">Kept for your sessions</span>
          </div>
          <div className="mt-1 text-13">{environment.kind === "cloud" ? "Free" : "Free, any provider"}</div>
        </div>
      ))}
      {overview.hiddenFree > 0 ? (
        <div className={FREE_TILE_CLASS}>
          <div className="text-sm tabular-nums">{overview.hiddenFree} more free</div>
        </div>
      ) : null}
    </div>
  )
}

function EnvironmentCard({ environment, onOpen }: { environment: RunEnvironmentPublic; onOpen: (chatId: string) => void }) {
  const running = useRunsStore((store) => store.running)
  const openEnvironment = useRunEnvironmentsSectionStore((store) => store.openEnvironment)
  const overview = slotOverview(environment, running)
  const showsTiles = overview.inUse.length > 0 || (environment.enabled && environment.kind === "local")
  return (
    <section aria-label={environment.name} className="rounded-[14px] border border-card-border px-[18px] pb-[18px] pt-4">
      <div className="flex flex-wrap items-center gap-x-3.5 gap-y-2.5">
        <div className="min-w-0 flex-[1_1_240px]">
          <div className="flex min-w-0 items-center gap-2">
            <h2 className="truncate text-sm font-medium">{environment.name}</h2>
            {environment.isDefault ? <span className={BADGE_CLASS}>Default</span> : null}
            {environment.enabled ? null : <span className={BADGE_CLASS}>Off</span>}
          </div>
          <p className="mt-0.5 text-13 text-muted-foreground">{environmentDescription(environment)}</p>
        </div>
        <span className="shrink-0 text-13 tabular-nums text-muted-foreground">{overview.inUse.length} of {environment.slots} {environment.slots === 1 ? "slot" : "slots"} in use</span>
        <Button variant="outline" size="sm" aria-label={`Configure ${environment.name}`} onClick={() => openEnvironment(environment.id)}>Configure</Button>
      </div>
      {showsTiles ? <SlotTiles environment={environment} overview={overview} onOpen={onOpen} /> : null}
    </section>
  )
}

function WaitingRow({ run, onOpen }: { run: WaitingRunRow; onOpen: (chatId: string) => void }) {
  const line = useWaitingLine(run)
  const onUser = run.reason.kind === WAITING_ON_USER
  return (
    <li className="flex flex-wrap items-center gap-x-3.5 gap-y-2 px-[18px] py-3">
      <div className="min-w-0 flex-[1_1_280px]">
        <div className="truncate text-sm">{run.title}</div>
        <div className={onUser ? "text-13 text-status-waiting" : "text-13 text-muted-foreground"}>{line}</div>
      </div>
      {onUser ? <Button variant="outline" size="sm" onClick={() => onOpen(run.chatId)}>Review</Button> : <RunInCloudButton run={run} />}
    </li>
  )
}

export function RunEnvironmentsList({ state }: { state: RunEnvironmentsState }) {
  const environments = useAppSettingsStore(selectRunEnvironments)
  const waiting = useRunsStore((store) => store.waiting)
  const quotas = useRunQuotas(state)
  const navigate = useNavigate()
  const openChat = useCallback((chatId: string) => { navigate(chatPath(chatId)) }, [navigate])
  return (
    <>
      <div className="flex flex-col gap-3.5">
        {environments.map((environment) => <EnvironmentCard key={environment.id} environment={environment} onOpen={openChat} />)}
      </div>

      <h2 className="mb-2.5 mt-[34px] text-base font-medium">Waiting</h2>
      {waiting.length === 0 ? (
        <p className="text-13 text-muted-foreground">Nothing is waiting for a slot.</p>
      ) : (
        <ul className="flex flex-col divide-y rounded-[14px] border border-card-border">
          {waiting.map((run) => <WaitingRow key={run.runId} run={run} onOpen={openChat} />)}
        </ul>
      )}

      <h2 className="mb-0.5 mt-[34px] text-base font-medium">Provider quota</h2>
      <p className="mb-2.5 text-13 text-muted-foreground">Shared by every environment. Loops, scheduled runs and subagents pause at the limit; sessions you type in keep going.</p>
      <ProviderQuotaTable state={state} quotas={quotas} />
    </>
  )
}

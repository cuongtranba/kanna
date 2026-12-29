import { HARNESS_TRAITS, RUN_HARNESSES, type RunHarness } from "#shared/run-environments/provider-traits.ts"
import type { RunQuotasSnapshot } from "#shared/run-environments/runs-snapshot.ts"
import { RUN_QUOTA_PAUSE_BOUND, RUN_QUOTA_PAUSE_DEFAULTS, type RunQuotaPause } from "#shared/run-environments/settings.ts"
import { QUOTA_WINDOWS, type QuotaWindowId } from "#shared/run-environments/wait-reason.ts"
import type { KannaState } from "#client/app/useKannaState.ts"
import { withCommandFeedback } from "#client/lib/commandFeedback.ts"
import { momentLabel } from "#client/lib/runPresentation.ts"
import { useNow } from "#client/hooks/useNow.ts"
import { useAppSettingsStore } from "#client/stores/appSettingsStore.ts"
import { pendingActionKey } from "#client/stores/pendingActionsStore.ts"
import { EnvironmentTable, EnvironmentTableName } from "#client/app/run-environments/EnvironmentTable.tsx"
import { NumberField } from "#client/app/run-environments/NumberField.tsx"

const COLUMNS = [
  { label: "Provider", width: "w-[24%]" },
  { label: "5-hour window", width: "w-[23%]" },
  { label: "Weekly window", width: "w-[23%]" },
  { label: "Pause automatic runs at", width: "w-[30%]", end: true },
] as const

const MINUTE_MS = 60_000

const isPausable = (harness: RunHarness): harness is keyof RunQuotaPause => harness in RUN_QUOTA_PAUSE_DEFAULTS

function QuotaCell({ harness, windowId, quotas, now }: { harness: RunHarness; windowId: QuotaWindowId; quotas: RunQuotasSnapshot | null; now: number }) {
  const windows = quotas?.[harness]
  const reading = HARNESS_TRAITS[harness].quotaReadable && !windows
  const figure = windows?.find((candidate) => candidate.id === windowId)
  if (!figure) return <td className="p-3 text-muted-foreground">{reading ? "Reading\u2026" : "Not reported"}</td>
  return (
    <td className="p-3 tabular-nums">
      {Math.round(figure.usedPercent)}% used
      {figure.resetsAt === null ? null : <div className="text-13 text-muted-foreground">Resets {momentLabel(figure.resetsAt, now)}</div>}
    </td>
  )
}

export function ProviderQuotaTable({ state, quotas }: { state: Pick<KannaState, "handleWriteAppSettings">; quotas: RunQuotasSnapshot | null }) {
  const pause = useAppSettingsStore((store) => store.settings?.runQuotaPause) ?? RUN_QUOTA_PAUSE_DEFAULTS
  const now = useNow(MINUTE_MS)
  return (
    <EnvironmentTable label="Provider quota" minWidth="min-w-[620px]" columns={COLUMNS}>
      {RUN_HARNESSES.map((harness) => (
        <tr key={harness}>
          <EnvironmentTableName>{HARNESS_TRAITS[harness].label}</EnvironmentTableName>
          {QUOTA_WINDOWS.map((windowId) => <QuotaCell key={windowId} harness={harness} windowId={windowId} quotas={quotas} now={now} />)}
          <td className="py-3 pl-3 pr-[18px] text-right text-muted-foreground">
            {isPausable(harness) ? (
              <div className="flex justify-end">
                <NumberField
                  label={`Pause ${HARNESS_TRAITS[harness].label} automatic runs at percent`}
                  value={pause[harness]}
                  range={RUN_QUOTA_PAUSE_BOUND}
                  pendingKey={pendingActionKey("settings.runQuotaPause", harness)}
                  onCommit={(percent) => withCommandFeedback(() => state.handleWriteAppSettings({ runQuotaPause: { [harness]: percent } }))}
                  unit="%"
                  inputClassName="w-[68px] px-2.5 py-[7px] text-right"
                />
              </div>
            ) : "Slots only"}
          </td>
        </tr>
      ))}
    </EnvironmentTable>
  )
}
